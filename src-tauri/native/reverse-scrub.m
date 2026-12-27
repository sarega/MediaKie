#import "reverse-scrub.h"
#import <CoreImage/CoreImage.h>
#import <stdatomic.h>

// Read forward once through each short window instead of decoding from a
// keyframe for every backwards pointer event. Retain at most two windows.
// A short history bridges the first reverse decode after a forward drag.
// UHD decode takes longer, so retain more (smaller) samples in the same RAM.
static const NSUInteger historyCapacity = 128;
static const size_t windowBytes = 32 * 1024 * 1024;

@interface MKScrubSample : NSObject
@property(nonatomic, strong) id image;
@property(nonatomic) double pts;
@end
@implementation MKScrubSample
@end
typedef NSDictionary<NSNumber *, MKScrubSample *> MKWindow;

static dispatch_queue_t imageQueue(void) {
    static dispatch_queue_t queue;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        queue = dispatch_queue_create("studio.mediakie.reverse-scrub", DISPATCH_QUEUE_SERIAL);
    });
    return queue;
}

static MKScrubSample *thumbnail(CVPixelBufferRef pixels, double pts, size_t budget) {
    static CIContext *context;
    if (!context) context = [CIContext contextWithOptions:@{ kCIContextCacheIntermediates: @NO }];
    CIImage *image = [CIImage imageWithCVPixelBuffer:pixels];
    CGSize size = image.extent.size;
    // Leave room for rounding and row alignment. Enforce the byte limit on
    // the finished image as well, including wide-gamut pixel formats.
    CGFloat scale = fmin(1, sqrt(.92 * budget / (4 * size.width * size.height)));
    image = [image imageByApplyingTransform:CGAffineTransformMakeScale(scale, scale)];
    CGImageRef thumb = [context createCGImage:image fromRect:image.extent];
    if (!thumb) return nil;
    MKScrubSample *frame = nil;
    if (CGImageGetBytesPerRow(thumb) * CGImageGetHeight(thumb) <= budget) {
        frame = [MKScrubSample new];
        frame.image = (__bridge id)thumb;
        frame.pts = pts;
    }
    CGImageRelease(thumb);
    return frame;
}

@implementation MKReverseScrub {
    AVAsset *asset;
    AVVideoComposition *composition;
    double rate, lead;
    MKWindow *current, *later;
    NSInteger first, limit, windowFrames;
    BOOL reading, large, forward, saving;
    NSUInteger maxHistory;
    NSMutableArray<MKScrubSample *> *history;
    atomic_long wanted;
    atomic_bool cancelled;
}

- (instancetype)initWithItem:(AVPlayerItem *)item fps:(double)fps origin:(double)origin {
    if ((self = [super init])) {
        asset = item.asset;
        composition = item.videoComposition;
        rate = fps;
        lead = origin;
        CGSize size = item.presentationSize;
        large = size.width * size.height > 2560. * 1440.;
        windowFrames = large ? 120 : 32;
        maxHistory = large ? historyCapacity : 24;
        history = [NSMutableArray array];
        atomic_init(&wanted, 0);
        atomic_init(&cancelled, false);
    }
    return self;
}

- (BOOL)readingReverse { return large && !forward && reading; }

- (void)cancel {
    atomic_store(&cancelled, true);
    current = later = nil;
    history = nil;
}

// Capture at most one pixel buffer at a time. Under load, let forward
// playback win rather than queuing work or pinning decoder surfaces.
- (void)remember:(AVPlayerItemVideoOutput *)output itemTime:(CMTime)itemTime target:(double)time {
    if (!forward || reading || saving || !output) return;
    CMTime display = kCMTimeInvalid;
    CVPixelBufferRef pixels = [output copyPixelBufferForItemTime:itemTime itemTimeForDisplay:&display];
    if (!pixels) return;
    double pts = CMTimeGetSeconds(display) - lead;
    if (!isfinite(pts) || fabs(pts - time) > .002) {
        CVPixelBufferRelease(pixels);
        return;
    }
    saving = YES;
    dispatch_async(imageQueue(), ^{ @autoreleasepool {
        MKScrubSample *sample = atomic_load(&self->cancelled) ? nil : thumbnail(pixels, pts, windowBytes / MAX(32, self->maxHistory));
        CVPixelBufferRelease(pixels);
        dispatch_async(dispatch_get_main_queue(), ^{
            self->saving = NO;
            if (!sample || atomic_load(&self->cancelled)) return;
            if (self->history.count == self->maxHistory) [self->history removeObjectAtIndex:0];
            [self->history addObject:sample];
        });
    }});
}

// Called on the serial reader queue. Do not retain full-resolution decoder
// surfaces or move pixels through the WebView.
- (MKWindow *)readFrom:(NSInteger)from until:(NSInteger)end {
    NSArray<AVAssetTrack *> *tracks = [asset tracksWithMediaType:AVMediaTypeVideo];
    if (!tracks.count || atomic_load(&cancelled)) return nil;
    AVAssetReader *reader = [AVAssetReader assetReaderWithAsset:asset error:NULL];
    if (!reader) return nil;
    CMTime start = CMTimeMakeWithSeconds(lead + from / rate, 60000);
    // Some H.264 decoders omit sample durations. Include a lookahead
    // sample so its timestamp bounds the preceding frame, including VFR.
    CMTime stop = CMTimeMinimum(asset.duration, CMTimeMakeWithSeconds(lead + (end + 1) / rate, 60000));
    if (!CMTIME_IS_NUMERIC(stop) || CMTimeCompare(stop, start) <= 0) return nil;
    reader.timeRange = CMTimeRangeFromTimeToTime(start, stop);
    NSDictionary *settings = @{
        (id)kCVPixelBufferPixelFormatTypeKey: @(composition ? kCVPixelFormatType_32BGRA : kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange),
        (id)kCVPixelBufferIOSurfacePropertiesKey: @{},
        (id)kCVPixelBufferMetalCompatibilityKey: @YES
    };
    AVAssetReaderOutput *output;
    if (composition) {
        // Reuse the actual graph, including speed, transforms, titles and cuts.
        AVAssetReaderVideoCompositionOutput *mixed = [AVAssetReaderVideoCompositionOutput
            assetReaderVideoCompositionOutputWithVideoTracks:tracks videoSettings:settings];
        mixed.videoComposition = composition;
        output = mixed;
    } else {
        if (tracks.count != 1 || !CGAffineTransformIsIdentity(tracks.firstObject.preferredTransform)) return nil;
        output = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:tracks.firstObject outputSettings:settings];
    }
    if (!output || ![reader canAddOutput:output]) return nil;
    output.alwaysCopiesSampleData = NO;
    [reader addOutput:output];
    if (![reader startReading]) return nil;

    NSMutableDictionary *frames = [NSMutableDictionary dictionary];
    size_t budget = windowBytes / MAX(32, end - from);
    CMSampleBufferRef sample = [output copyNextSampleBuffer];
    while (sample && !atomic_load(&cancelled)) @autoreleasepool {
        CMSampleBufferRef next = [output copyNextSampleBuffer];
        CVPixelBufferRef pixels = CMSampleBufferGetImageBuffer(sample);
        double pts = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample)) - lead;
        double duration = CMTimeGetSeconds(CMSampleBufferGetDuration(sample));
        double nextPTS = next ? CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(next)) - lead : NAN;
        double until = isfinite(duration) && duration > 0 ? pts + duration : nextPTS;
        if (isfinite(nextPTS)) until = fmin(until, nextPTS);
        if (pixels && isfinite(pts) && isfinite(until) && until > pts && !atomic_load(&cancelled)) {
            // Match only samples covering the same in-frame instant as the
            // player. A VFR frame can cover several positions or none at all.
            NSInteger lo = MAX(from, ceil((pts - .001) * rate));
            NSInteger hi = MIN(end, ceil((until - .001) * rate));
            if (hi > lo) {
                MKScrubSample *frame = thumbnail(pixels, pts, budget);
                if (frame) for (NSInteger i = lo; i < hi; i++) frames[@(i)] = frame;
            }
        }
        CFRelease(sample);
        sample = next;
        // The reader and a fast-moving pointer meet partway through the
        // window. Publish then, without finishing frames already passed.
        if (pts * rate >= atomic_load(&wanted) + 1) break;
    }
    if (sample) CFRelease(sample);
    if (reader.status == AVAssetReaderStatusReading) [reader cancelReading];
    return frames;
}

- (id)imageAt:(double)time previous:(double)previous pts:(double *)pts {
    NSInteger frame = llround(time * rate);
    if (fabs(frame / rate - time) > .0001) return nil;
    atomic_store(&wanted, frame);
    forward = time > previous;
    MKScrubSample *hit = current[@(frame)] ?: later[@(frame)];
    if (!hit && !forward) {
        for (MKScrubSample *sample in history) {
            if (fabs(sample.pts - time) < .002) { hit = sample; break; }
        }
    }
    if (hit) *pts = hit.pts;
    if (!reading && time < previous) {
        BOOL outside = frame < first || frame >= limit;
        // Start the adjacent window while there are still frames to show.
        BOOL missedWindow = !limit || frame < first || frame >= limit + windowFrames;
        if (missedWindow || (!outside && first > 0 && frame - first < windowFrames - 8)) {
            limit = outside ? frame + 1 : first;
            first = large ? ((limit - 1) / windowFrames) * windowFrames : MAX(0, limit - windowFrames);
            if (large && first && limit - first <= 8) {
                limit = first;
                first -= windowFrames;
            }
            later = current;
            current = nil;
            reading = YES;
            NSInteger from = first, end = limit;
            dispatch_async(imageQueue(), ^{ @autoreleasepool {
                if (atomic_load(&self->cancelled)) return;
                MKWindow *window = [self readFrom:from until:end];
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (atomic_load(&self->cancelled)) return;
                    self->current = window;
                    self->reading = NO;
                });
            }});
        }
    }
    return hit.image;
}
@end
