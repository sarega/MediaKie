// Invoked only on AppKit's main thread. The view is a sibling above WKWebView.
// Composition construction runs off-thread and never transfers decoded pixels to JS.
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <QuartzCore/QuartzCore.h>
#import <stdatomic.h>

@interface MKMonitorView : NSView
@end
@implementation MKMonitorView
- (NSView *)hitTest:(NSPoint)p { return nil; }
@end

static AVPlayer *player;
static AVPlayerLayer *surface;
static AVPlayerItemVideoOutput *output;
static MKMonitorView *monitor;
static double target,lead;
static NSArray *recipe;
static BOOL playing, failed, seeking, refreshed;
static atomic_uint_fast64_t generation;
static uint64_t seekID;
static double completedAt;
static dispatch_queue_t work;

// Local assets do not always produce an access log. Do not report missing
// telemetry as zero dropped frames.
long long mk_dropped_frames(void) {
    if(!NSThread.isMainThread)return -1;
    NSArray *events=player.currentItem.accessLog.events;
    if(!events.count)return -1;
    long long count=0;
    for(AVPlayerItemAccessLogEvent *event in events) {
        if(event.numberOfDroppedVideoFrames<0)return -1;
        count+=event.numberOfDroppedVideoFrames;
    }
    return count;
}

static void reset(void) {
    generation++;
    seekID++;
    [player pause];
    [player replaceCurrentItemWithPlayerItem:nil];
    [monitor removeFromSuperview];
    [surface removeFromSuperlayer];
    player=nil; surface=nil; output=nil; monitor=nil;
    recipe=nil;lead=0;target=0; playing=NO; failed=NO; seeking=NO;
}

static CMTime at(double seconds) { return CMTimeMakeWithSeconds(seconds,60000); }

static void seek(void) {
    if (!player.currentItem) return;
    [player pause];
    seeking=YES;refreshed=NO;
    uint64_t key=++seekID;
    [player seekToTime:at(target+lead+.001) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL ok){
        if (key!=seekID) return;
        seeking=NO;
        completedAt=CACurrentMediaTime();
        if (!ok) { failed=YES; return; }
        if (playing && player.rate==0) [player playImmediatelyAtRate:1];
    }];
}

static AVComposition *compose(NSArray *clips) {
    AVMutableComposition *q=[AVMutableComposition composition];
    AVMutableCompositionTrack *video=[q addMutableTrackWithMediaType:AVMediaTypeVideo preferredTrackID:kCMPersistentTrackID_Invalid];
    AVMutableCompositionTrack *audio=[q addMutableTrackWithMediaType:AVMediaTypeAudio preferredTrackID:kCMPersistentTrackID_Invalid];
    NSMutableDictionary *assets=[NSMutableDictionary dictionary];
    for(NSDictionary *clip in clips){
        NSString *file=clip[@"file"];
        AVURLAsset *asset=assets[file];
        if(!asset) {
            asset=[AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:file] options:@{AVURLAssetPreferPreciseDurationAndTimingKey:@YES}];
            assets[file]=asset;
        }
        CMTimeRange range=CMTimeRangeMake(at([clip[@"start"] doubleValue]),at([clip[@"duration"] doubleValue]));
        CMTime offset=at([clip[@"offset"] doubleValue]);
        AVAssetTrack *v=[asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
        AVAssetTrack *a=[asset tracksWithMediaType:AVMediaTypeAudio].firstObject;
        if(!v || !CGAffineTransformIsIdentity(v.preferredTransform) ||
           ![video insertTimeRange:range ofTrack:v atTime:offset error:NULL])return nil;
        if(a && [clip[@"audible"] boolValue] && ![audio insertTimeRange:range ofTrack:a atTime:offset error:NULL])return nil;
    }
    return [q copy];
}

extern AVPlayerItem *mkMixedItem(NSArray *clips);
static BOOL inspect;
static AVPlayerItemVideoOutput *newOutput(void){
    NSDictionary *format=inspect?@{(NSString *)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA)}:nil;
    return [[AVPlayerItemVideoOutput alloc]initWithPixelBufferAttributes:format];
}

static void load(NSView *host,NSArray *clips) {
    // Keep the trimmed head as handles. Adjust only the presentation origin
    // when trimming/restoring the first in-point on an otherwise identical edit.
    BOOL mixed=[clips.firstObject[@"style"] isKindOfClass:NSDictionary.class];
    double handle=mixed?0:[clips.firstObject[@"start"] doubleValue];
    NSMutableArray *normalized=[NSMutableArray array];
    for(NSDictionary *item in clips){
        NSMutableDictionary *entry=[item mutableCopy];
        if(mixed){[normalized addObject:item];continue;}
        if(normalized.count==0){
            entry[@"start"]=@0;
            entry[@"duration"]=@(llround(([item[@"duration"] doubleValue]+handle)*60000)/60000.);
        }else{
            entry[@"offset"]=@(llround(([item[@"offset"] doubleValue]+handle)*60000)/60000.);
        }
        [normalized addObject:entry];
    }
    if(!failed&&[recipe isEqual:normalized]){
        playing=NO;
        [player pause];
        lead=handle;
        target=0;
        return;
    }
    reset();
    recipe=[normalized copy];
    clips=recipe;
    lead=handle;
    monitor=[[MKMonitorView alloc]initWithFrame:NSZeroRect];
    monitor.wantsLayer=YES;
    [host addSubview:monitor positioned:NSWindowAbove relativeTo:nil];
    player=[AVPlayer playerWithPlayerItem:nil];
    player.automaticallyWaitsToMinimizeStalling=NO;
    surface=[AVPlayerLayer playerLayerWithPlayer:player];
    surface.videoGravity=AVLayerVideoGravityResizeAspect;
    surface.backgroundColor=NSColor.blackColor.CGColor;
    [monitor.layer addSublayer:surface];
    uint64_t key=generation;
    if(!work)work=dispatch_queue_create("studio.mediakie.composition",DISPATCH_QUEUE_SERIAL);
    dispatch_async(work, ^{ @autoreleasepool {
        if(key!=generation)return;
        AVComposition *q=mixed?nil:compose(clips);
        AVPlayerItem *mixedItem=mixed?mkMixedItem(clips):nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            if(key!=generation)return;
            if(!q&&!mixedItem){failed=YES;return;}
            AVPlayerItem *item=mixedItem?:[AVPlayerItem playerItemWithAsset:q];
            // This surface admits only normal speed. Avoid lookahead for pitch correction.
            item.audioTimePitchAlgorithm=mixed?AVAudioTimePitchAlgorithmTimeDomain:AVAudioTimePitchAlgorithmVarispeed;
            item.preferredForwardBufferDuration=.25;
            output=newOutput();
            [item addOutput:output];
            [player replaceCurrentItemWithPlayerItem:item];
            seek();
        });
    }});
}

// Only the isolated smoke process may request a frame label. The benchmark
// embeds 10 white bits in synthetic media. Never lock a production pixel buffer.
static int fixtureLabel(CVPixelBufferRef frame,int *rgb) {
    if(CVPixelBufferGetWidth(frame)<512 || CVPixelBufferGetHeight(frame)<96)return -1;
    OSType format=CVPixelBufferGetPixelFormatType(frame);
    BOOL luma=format==kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange ||
              format==kCVPixelFormatType_420YpCbCr8BiPlanarFullRange;
    if(!luma && format!=kCVPixelFormatType_32BGRA)return -2;
    if(CVPixelBufferLockBaseAddress(frame,kCVPixelBufferLock_ReadOnly))return -3;
    uint8_t *pixels=luma?CVPixelBufferGetBaseAddressOfPlane(frame,0):CVPixelBufferGetBaseAddress(frame);
    size_t stride=luma?CVPixelBufferGetBytesPerRowOfPlane(frame,0):CVPixelBufferGetBytesPerRow(frame);
    int label=0;
    for(int bit=0;bit<10;bit++){
        int x=50+48*bit;
        if(pixels[50*stride+(luma?x:4*x+1)]>180)label|=1<<bit;
    }
    if(!luma){
        uint8_t *center=pixels+CVPixelBufferGetHeight(frame)/2*stride+CVPixelBufferGetWidth(frame)/2*4;
        for(int c=0;c<3;c++)rgb[c]=center[2-c];
    }
    CVPixelBufferUnlockBaseAddress(frame,kCVPixelBufferLock_ReadOnly);
    return label;
}

// Negative values indicate unavailable, pending, or failure. Presentation time is
// observed from AVPlayerItemVideoOutput independently of the player's clock.
double mk_monitor(void *raw, const char *json, double *pts, int *label) {
    @autoreleasepool {
        if(!NSThread.isMainThread)return -3;
        NSView *host=(__bridge NSView *)raw;
        NSDictionary *m=[NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:json length:strlen(json)] options:0 error:NULL];
        NSString *op=m[@"op"];
        if([op isEqual:@"close"]){reset();return -1;}
        if([op isEqual:@"open"]){inspect=[m[@"inspect"] boolValue];load(host,m[@"clips"]);}
        if(!monitor)return -1;
        if([op isEqual:@"rect"]){
            CGFloat sx=host.bounds.size.width/[m[@"viewport"] doubleValue];
            CGFloat y=[m[@"y"] doubleValue]*sx,h=[m[@"h"] doubleValue]*sx;
            [CATransaction begin];[CATransaction setDisableActions:YES];
            monitor.frame=NSMakeRect([m[@"x"] doubleValue]*sx,host.isFlipped?y:host.bounds.size.height-y-h,[m[@"w"] doubleValue]*sx,h);
            surface.frame=monitor.bounds;
            [CATransaction commit];
        }
        if([op isEqual:@"seek"]){
            target=[m[@"time"] doubleValue];seek();
        }else if([op isEqual:@"play"]){
            playing=YES;
            if(player.currentItem)[player playImmediatelyAtRate:1];
        }else if([op isEqual:@"pause"]){
            playing=NO;[player pause];
        }
        if(failed||player.status==AVPlayerStatusFailed||player.currentItem.status==AVPlayerItemStatusFailed)return -3;
        if(seeking||!surface.readyForDisplay||player.currentItem.status!=AVPlayerItemStatusReadyToPlay)return -2;
        CMTime time=player.currentTime,display=kCMTimeInvalid;
        CVPixelBufferRef frame=[output copyPixelBufferForItemTime:time itemTimeForDisplay:&display];
        if(frame){
            if(label&&inspect)*label=fixtureLabel(frame,label+1);
            CVPixelBufferRelease(frame);
            if(CMTIME_IS_NUMERIC(display)){
                double delay=CMTimeGetSeconds(CMTimeSubtract(time,display));
                // A reused source frame can carry its old composition timestamp across a cut.
                // Discard stale observation and reacquire the output before acknowledging the seek.
                // The compositor renders a fixed frame grid. Decode-only media can
                // legitimately hold a VFR frame longer than a timeline frame.
                BOOL composed=player.currentItem.videoComposition!=nil;
                double limit=composed?CMTimeGetSeconds(player.currentItem.videoComposition.frameDuration)-.0002:.25;
                if(!playing && (delay>limit || delay<-.002)){
                    if(CACurrentMediaTime()-completedAt<.025)return -2;
                    if(!refreshed){
                        refreshed=YES;
                        [player.currentItem removeOutput:output];
                        output=newOutput();
                        [player.currentItem addOutput:output];
                    }
                    return -2;
                }
                *pts=CMTimeGetSeconds(display)-lead;
            }
        }
        return CMTIME_IS_NUMERIC(time)?MAX(0,CMTimeGetSeconds(time)-lead):-2;
    }
}
