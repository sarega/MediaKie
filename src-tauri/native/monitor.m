// Invoked only on AppKit's main thread. The view is a sibling above WKWebView.
// Composition construction runs off-thread and never transfers decoded pixels to JS.
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <QuartzCore/QuartzCore.h>
#import <stdatomic.h>
#import "reverse-scrub.h"

@interface MKMonitorView : NSView
@end
@implementation MKMonitorView
- (NSView *)hitTest:(NSPoint)p { return nil; }
@end

extern BOOL mkStartMix(AVPlayerItem *,NSArray *,NSDictionary *,double);
extern BOOL mkSetMix(NSDictionary *);
extern void mkStopMix(void);
extern void mkMixClock(double);
static double pictureEnd,timelineEnd,tailOrigin;
static BOOL audioClock;
static id pictureEndObserver;
static double hostSeconds(void){return CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock()));}
extern void mkMuteMix(BOOL);
extern BOOL mkMixAvailable(void);
static NSDictionary *controls;
static NSArray *stems;
static AVPlayer *player;
static AVPlayerLayer *surface;
static AVPlayerItemVideoOutput *output;
static MKMonitorView *monitor;
static double target,lead;
static double timelineFPS, queuedTime, scrubPTS;
static BOOL scrubQueued;
static double waitForReaderUntil;
static MKReverseScrub *reverseScrub;
static CALayer *scrubLayer;
static NSArray *recipe,*pendingGains,*pendingStyles,*pendingTitles;
extern BOOL mkApplyGains(AVPlayerItem *,NSArray *);
extern BOOL mkUpdateStyles(AVPlayerItem *,NSArray *,NSArray *);
extern AVPlayerItem *mkMixedItemWithConfig(NSArray *clips,NSArray *titles,double pictureDuration,double defaultFps,int reqFpsNum,int reqFpsDen,NSString *defaultRatio,NSString *quality);
static BOOL monitorMuted;
static BOOL playing, failed, seeking, refreshed, renderedPreview;
static char lastError[512] = "";
static void setLastError(const char *msg) {
    if (!msg) { lastError[0] = '\0'; return; }
    snprintf(lastError, sizeof(lastError), "%s", msg);
}
const char *mk_last_error(void) { return lastError; }
static atomic_uint_fast64_t generation;
static uint64_t seekID;
static double completedAt;
static double seekBegan,playBegan,firstStale;
static int staleLabel;
static dispatch_queue_t work;

// Snapshot the native clock at the observation. Never subtract a browser
// timestamp from CACurrentMediaTime. Called only for smoke measurements.
void mk_profile(double *values) {
    double now=CACurrentMediaTime();
    values[0]=completedAt>=seekBegan?(completedAt-seekBegan)*1000:-1;
    values[1]=(now-completedAt)*1000;
    values[2]=playBegan>0?(now-playBegan)*1000:-1;
    values[3]=refreshed;
    values[4]=firstStale;
    values[5]=staleLabel;
}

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

int mk_is_muted(void) { return NSThread.isMainThread && player.muted; }

static void hideScrubFrame(void) {
    [scrubLayer removeFromSuperlayer];
    scrubLayer = nil;
}

static void finishScrub(void) {
    if (scrubQueued) target = queuedTime;
    scrubQueued = NO;
    waitForReaderUntil = 0;
    [reverseScrub cancel];
    reverseScrub = nil;
}

static void reset(void) {
    finishScrub();
    hideScrubFrame();
    if(pictureEndObserver){
        [NSNotificationCenter.defaultCenter removeObserver:pictureEndObserver];
        pictureEndObserver=nil;
    }
    mkStopMix();mkMixClock(NAN);controls=nil;stems=nil;audioClock=NO;pictureEnd=timelineEnd=0;
    generation++;
    seekID++;
    [player pause];
    [player replaceCurrentItemWithPlayerItem:nil];
    [monitor removeFromSuperview];
    [surface removeFromSuperlayer];
    player=nil; surface=nil; output=nil; monitor=nil;
    recipe=nil;pendingGains=nil;pendingStyles=nil;pendingTitles=nil;lead=0;target=0; playing=NO; failed=NO; seeking=NO; setLastError(NULL);
}

static CMTime at(double seconds) { return CMTimeMakeWithSeconds(seconds,60000); }

static void resumePlayback(void) {
    if (renderedPreview) [player play];
    else [player playImmediatelyAtRate:1];
}

// Empty sequences and audio beyond the last picture have no video PTS.
// Run those intervals on the same host clock used by the audio source.
static void runAudioClock(double position){
    finishScrub();
    hideScrubFrame();
    [player pause];
    ++seekID;seeking=NO;
    audioClock=YES;target=position;surface.hidden=YES;
    tailOrigin=hostSeconds()-position;
    mkMixClock(playing?tailOrigin:INFINITY);
}
static void seek(void) {
    scrubQueued = NO;
    waitForReaderUntil = 0;
    if(stems&&timelineEnd>pictureEnd&&target>=pictureEnd){runAudioClock(target);return;}
    audioClock=NO;surface.hidden=NO;mkMixClock(NAN);
    if (!player.currentItem) return;
    [player pause];
    seeking=YES;refreshed=NO;
    double nowSeek=CACurrentMediaTime();
    BOOL rapidScrub=(nowSeek-seekBegan)<0.18;
    seekBegan=nowSeek;playBegan=0;firstStale=-1;staleLabel=-1;
    if(!renderedPreview && player.currentItem){
        player.currentItem.preferredForwardBufferDuration=rapidScrub?0.05:0.35;
    }
    uint64_t key=++seekID;
    [player.currentItem cancelPendingSeeks];
    [player seekToTime:at(target+lead+.001) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL ok){
        dispatch_async(dispatch_get_main_queue(), ^{
            if (key!=seekID) return;
            seeking=NO;
            hideScrubFrame();
            completedAt=CACurrentMediaTime();
            if (!ok) {
                if (player.status==AVPlayerStatusFailed || player.currentItem.status==AVPlayerItemStatusFailed) {
                    NSString *desc = player.currentItem.error.localizedDescription ?: player.error.localizedDescription ?: @"Seek failed";
                    setLastError(desc.UTF8String);
                    failed=YES;
                }
                if (failed || !scrubQueued) return;
            }
            if (ok && !playing && reverseScrub)
                [reverseScrub remember:output itemTime:player.currentTime target:target];
            if (playing && player.rate==0) resumePlayback();
            // Give AVPlayerLayer a chance to present the completed frame.
            // An explicit seek, a cache hit or a new item supersedes this job.
            if (scrubQueued) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                if (key == seekID && scrubQueued) {
                    target = queuedTime;
                    seek();
                }
            });
        });
    }];
}

// Never restart a slow GOP decode for each pointer event. Keep one seek
// running and one replaceable destination. Release, keyboard and transport
// commands always request the exact frame from AVPlayer.
static void scrub(double next) {
    double previous = scrubQueued ? queuedTime : target;
    if (audioClock || !player.currentItem || (stems && next >= pictureEnd)) {
        target = next;
        seek();
        return;
    }
    if (!reverseScrub && timelineFPS > 0 && timelineFPS <= 240) {
        // Metal can otherwise report completion while still showing the
        // preceding frame, especially if Play follows pointer-up immediately.
        if (player.currentItem.videoComposition) player.currentItem.seekingWaitsForVideoCompositionRendering = YES;
        reverseScrub = [[MKReverseScrub alloc] initWithItem:player.currentItem fps:timelineFPS origin:lead];
    }
    id image = [reverseScrub imageAt:next previous:previous pts:&scrubPTS];
    if (image) {
        waitForReaderUntil = 0;
        ++seekID;
        if (seeking) {
            [player.currentItem cancelPendingSeeks];
            seeking = NO;
        }
        scrubQueued = NO;
        target = next;
        [CATransaction begin];
        [CATransaction setDisableActions:YES];
        if (!scrubLayer) {
            scrubLayer = [CALayer layer];
            scrubLayer.contentsGravity = kCAGravityResizeAspect;
            scrubLayer.backgroundColor = NSColor.blackColor.CGColor;
            scrubLayer.frame = monitor.bounds;
            [monitor.layer addSublayer:scrubLayer];
        }
        scrubLayer.contents = image;
        [CATransaction commit];
    } else if (seeking) {
        queuedTime = next;
        scrubQueued = next != target;
        return;
    } else if (reverseScrub.readingReverse && (!waitForReaderUntil || CACurrentMediaTime() < waitForReaderUntil)) {
        // On UHD a second concurrent decode of the same GOP halves throughput.
        // Give the reader a bounded head start while the pointer keeps moving.
        if (!waitForReaderUntil) waitForReaderUntil = CACurrentMediaTime() + .4;
        queuedTime = next;
        scrubQueued = YES;
        ++seekID;
    } else {
        target = next;
        seek();
        return;
    }
    // A stationary pointer should show full detail even before mouse-up.
    uint64_t key = seekID;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 120 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        if (key != seekID || !reverseScrub || playing) return;
        if (scrubQueued) target = queuedTime;
        seek();
    });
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
        if(!v || !CGAffineTransformIsIdentity(v.preferredTransform))return nil;
        CMTimeRange vRange=CMTimeRangeGetIntersection(range,v.timeRange);
        if(CMTIMERANGE_IS_EMPTY(vRange)||CMTimeGetSeconds(vRange.duration)<=0.001)return nil;
        if(![video insertTimeRange:vRange ofTrack:v atTime:offset error:NULL])return nil;
        if(a && [clip[@"audible"] boolValue]){
            CMTimeRange aRange=CMTimeRangeGetIntersection(range,a.timeRange);
            if(!CMTIMERANGE_IS_EMPTY(aRange)&&CMTimeGetSeconds(aRange.duration)>0.001){
                [audio insertTimeRange:aRange ofTrack:a atTime:offset error:NULL];
            }
        }
    }
    return [q copy];
}

extern AVPlayerItem *mkMixedItem(NSArray *clips);
static BOOL inspect,lumaProbe;
static AVPlayerItemVideoOutput *newOutput(void){
    OSType formatType=lumaProbe?kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange:kCVPixelFormatType_32BGRA;
    NSDictionary *format=inspect?@{(NSString *)kCVPixelBufferPixelFormatTypeKey:@(formatType)}:nil;
    return [[AVPlayerItemVideoOutput alloc]initWithPixelBufferAttributes:format];
}

static void load(NSView *host,NSArray *clips,NSArray *titles,double picDuration,double fps,int fpsNum,int fpsDen,NSString *ratio,NSString *quality) {
    // Keep the trimmed head as handles. Adjust only the presentation origin
    // when trimming/restoring the first in-point on an otherwise identical edit.
    BOOL mixed=[clips.firstObject[@"style"] isKindOfClass:NSDictionary.class] || titles.count>0 || [quality isEqualToString:@"half"] || [quality isEqualToString:@"quarter"];
    BOOL rendered=clips.count==1&&[clips.firstObject[@"renderedPreview"] boolValue]&&!titles.count;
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
    if(!failed&&!pendingGains&&!stems&&!titles.count&&[recipe isEqual:normalized]){
        playing=NO;
        [player pause];
        lead=handle;
        target=0;
        return;
    }
    // Keep the existing monitor view, layer, and player alive when updating a
    // live timeline so cuts, trims, and moves swap seamlessly with zero black flash.
    BOOL reuseSurface = monitor && surface && player && monitor.superview == host && (clips.count > 0 || titles.count > 0);
    if (reuseSurface) {
        if (pictureEndObserver) {
            [NSNotificationCenter.defaultCenter removeObserver:pictureEndObserver];
            pictureEndObserver = nil;
        }
        mkStopMix(); mkMixClock(NAN); controls = nil; stems = nil; audioClock = NO;
        generation++;
        seekID++;
        [player pause];
        pendingGains = nil; pendingStyles = nil; pendingTitles = nil;
        playing = NO; failed = NO; seeking = NO;
    } else {
        reset();
        monitor=[[MKMonitorView alloc]initWithFrame:NSZeroRect];
        monitor.wantsLayer=YES;
        monitor.layer.masksToBounds=YES;
        [host addSubview:monitor positioned:NSWindowAbove relativeTo:nil];
        player=[AVPlayer playerWithPlayerItem:nil];
        surface=[AVPlayerLayer playerLayerWithPlayer:player];
        surface.videoGravity=AVLayerVideoGravityResizeAspect;
        surface.backgroundColor=NSColor.blackColor.CGColor;
        [monitor.layer addSublayer:surface];
    }
    recipe=[normalized copy];
    clips=recipe;
    lead=handle;
    renderedPreview=rendered;
    player.automaticallyWaitsToMinimizeStalling=rendered;
    if(!clips.count && !titles.count)return;
    uint64_t key=generation;
    NSArray *titlesCopy=[titles copy];
    NSString *ratioCopy=[ratio copy];
    NSString *qualityCopy=[quality copy];
    if(!work)work=dispatch_queue_create("studio.mediakie.composition",DISPATCH_QUEUE_SERIAL);
    dispatch_async(work, ^{ @autoreleasepool {
        if(key!=generation)return;
        AVComposition *composition=(!mixed&&!rendered)?compose(clips):nil;
        AVPlayerItem *prepared=nil;
        if(rendered){
            AVURLAsset *asset=[AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:clips.firstObject[@"file"]]
                                                 options:@{AVURLAssetPreferPreciseDurationAndTimingKey:@YES}];
            prepared=[AVPlayerItem playerItemWithAsset:asset];
        }else if(mixed){
            prepared=mkMixedItemWithConfig(clips,titlesCopy,picDuration,fps,fpsNum,fpsDen,ratioCopy,qualityCopy);
        }else if(!composition){
            // Straight-cut fast path declined (e.g. rotated preferredTransform or track mismatch).
            // Automatically upgrade to the Metal compositor which supports transforms and mixed tracks.
            NSMutableArray *upgraded=[NSMutableArray arrayWithCapacity:clips.count];
            for(NSDictionary *c in clips){
                NSMutableDictionary *e=[c mutableCopy];
                e[@"style"]=@{
                    @"fps":@(fps>0?fps:24.0),@"ratio":ratioCopy?:@"16:9",@"audio":@NO,@"image":@NO,
                    @"gain":@([c[@"audible"] boolValue]?1.0:0.0),@"rate":@1.0,@"z":@0.0,@"opacity":@1.0,
                    @"scale":@1.0,@"x":@0.0,@"y":@0.0,@"flipX":@NO,@"flipY":@NO,
                    @"fadeIn":@0.0,@"fadeOut":@0.0,@"incoming":@0.0,@"outgoing":@0.0,
                    @"transition":@"none",@"outType":@"none",
                    @"exposure":@0.0,@"contrast":@0.0,@"saturation":@0.0,@"blur":@0.0,@"motion":@"none"
                };
                [upgraded addObject:e];
            }
            prepared=mkMixedItemWithConfig(upgraded,titlesCopy,picDuration,fps,fpsNum,fpsDen,ratioCopy,qualityCopy);
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            if(key!=generation)return;
            if(!prepared&&!composition){setLastError("AVFoundation could not build composition for one or more clips");failed=YES;return;}
            AVPlayerItem *item=prepared?:[AVPlayerItem playerItemWithAsset:composition];
            // This surface admits only normal speed. Avoid lookahead for pitch correction.
            item.audioTimePitchAlgorithm=mixed?AVAudioTimePitchAlgorithmTimeDomain:AVAudioTimePitchAlgorithmVarispeed;
            item.preferredForwardBufferDuration=rendered?0:.25;
            if(!mixed || item.videoComposition){
                output=newOutput();
                [item addOutput:output];
            }
            if(pendingGains&&!mkApplyGains(item,pendingGains)){setLastError("Failed to apply audio gains");failed=YES;return;}
            if((pendingStyles||pendingTitles)&&!mkUpdateStyles(item,pendingStyles,pendingTitles)){setLastError("Failed to apply live styles");failed=YES;return;}
            // During an async edit swap, the old surface can remain visible.
            // Never carry its samples into the replacement composition.
            finishScrub();
            hideScrubFrame();
            [player replaceCurrentItemWithPlayerItem:item];
            // Do not wait for the next UI poll to continue into an audio tail.
            pictureEndObserver=[NSNotificationCenter.defaultCenter
                addObserverForName:AVPlayerItemDidPlayToEndTimeNotification object:item
                queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *event){
                    (void)event;
                    if(key==generation&&playing&&!seeking&&!audioClock&&stems&&timelineEnd>pictureEnd)
                        runAudioClock(pictureEnd);
                }];
            if(stems&&!mkStartMix(item,stems,controls,lead)){setLastError("Live audio mixer could not start (check macOS audio output device)");failed=YES;return;}
            if(stems)mkMuteMix(monitorMuted);
            seek();
        });
    }});
}

// Only the isolated smoke process may request a frame label. The benchmark
// embeds 10 white bits in synthetic media. Never lock a production pixel buffer.
static int fixtureLabel(CVPixelBufferRef frame,int *rgb,uint8_t *grid,size_t capacity) {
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
        // Compare every decoded pixel via normalized 64 x 36 tile means in smoke tests only.
        if(capacity==64*36*3) {
            size_t w=CVPixelBufferGetWidth(frame),h=CVPixelBufferGetHeight(frame);
            for(size_t y=0;y<36;y++)for(size_t x=0;x<64;x++) {
                size_t x0=x*w/64,x1=(x+1)*w/64,y0=y*h/36,y1=(y+1)*h/36;
                size_t sum[3]={0},n=(x1-x0)*(y1-y0);
                for(size_t j=y0;j<y1;j++)for(size_t i=x0;i<x1;i++)
                    for(int c=0;c<3;c++)sum[c]+=pixels[j*stride+4*i+2-c];
                for(int c=0;c<3;c++)grid[(y*64+x)*3+c]=(sum[c]+n/2)/n;
            }
        }
        if (capacity>=10 && capacity<=40 && capacity%5==0) {
            size_t count=capacity/5,cols=(size_t)ceil(sqrt((double)count)),rows=(count+cols-1)/cols;
            size_t w=CVPixelBufferGetWidth(frame),h=CVPixelBufferGetHeight(frame);
            double tw=(double)w/cols,th=(double)h/rows;
            // The diagnostic fixtures are 16:9. Transform their marker positions
            // through the same aspect-fit geometry as the native guide tiles.
            double k=fmin(tw/1920.,th/1080.);
            for(size_t slot=0;slot<count;slot++) {
                double cx=(slot%cols+.5)*tw,cy=(slot/cols+.5)*th;
                size_t x=(size_t)cx,y=(size_t)cy;
                for(int c=0;c<3;c++)grid[slot*5+c]=pixels[y*stride+x*4+2-c];
                unsigned frameLabel=0;
                y=(size_t)(cy+(50-540)*k);
                for(int bit=0;bit<10;bit++) {
                    x=(size_t)(cx+(50+48*bit-960)*k);
                    if(pixels[y*stride+x*4+1]>180)frameLabel|=1u<<bit;
                }
                grid[slot*5+3]=frameLabel&255;
                grid[slot*5+4]=frameLabel>>8;
            }
        }
        uint8_t *center=pixels+CVPixelBufferGetHeight(frame)/2*stride+CVPixelBufferGetWidth(frame)/2*4;
        for(int c=0;c<3;c++)rgb[c]=center[2-c];
    }
    CVPixelBufferUnlockBaseAddress(frame,kCVPixelBufferLock_ReadOnly);
    return label;
}

// Straight cuts can reuse the same file and source sample in multiple places.
// Map the actual display PTS back through the two edits. Accept only an exact
// match (within two 60 kHz ticks) to the requested sample in the second edit.
// Never apply this to a mix, a neighbouring frame or an unrelated file.
static double repeatedSample(double display,double requested) {
    NSDictionary *origin=nil,*destination=nil;
    const double epsilon=2./60000.;
    for(NSDictionary *clip in recipe){
        double begin=[clip[@"offset"] doubleValue];
        double end=begin+[clip[@"duration"] doubleValue];
        if(display>=begin-epsilon && display<end-epsilon)origin=clip;
        if(requested>=begin-epsilon && requested<end-epsilon)destination=clip;
    }
    if(!origin || !destination || origin==destination || ![origin[@"file"] isEqual:destination[@"file"]])
        return NAN;
    double sample=display-[origin[@"offset"] doubleValue]+[origin[@"start"] doubleValue];
    double mapped=sample-[destination[@"start"] doubleValue]+[destination[@"offset"] doubleValue];
    return fabs(mapped-requested)<=epsilon?mapped:NAN;
}

// Negative values indicate unavailable, pending, or failure. Presentation time is
// observed from AVPlayerItemVideoOutput independently of the player's clock.
double mk_monitor(void *raw, const char *json, double *pts, int *label, uint8_t *grid, size_t capacity) {
    @autoreleasepool {
        if(!NSThread.isMainThread)return -3;
        NSView *host=(__bridge NSView *)raw;
        NSDictionary *m=[NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:json length:strlen(json)] options:0 error:NULL];
        NSString *op=m[@"op"];
        if([op isEqual:@"close"]){reset();return -1;}
        if([op isEqual:@"open"]){
            inspect=[m[@"inspect"] boolValue];
            lumaProbe=inspect&&[m[@"lumaProbe"] boolValue];
            NSArray *titles=[m[@"titles"] isKindOfClass:NSArray.class]?m[@"titles"]:nil;
            double picDuration=[m[@"pictureDuration"] doubleValue];
            double fps=[m[@"fps"] doubleValue];
            int fpsNum=[m[@"fpsNum"] intValue];
            int fpsDen=[m[@"fpsDen"] intValue];
            NSString *ratio=[m[@"ratio"] isKindOfClass:NSString.class]?m[@"ratio"]:nil;
            NSString *quality=[m[@"quality"] isKindOfClass:NSString.class]?m[@"quality"]:@"full";
            finishScrub();
            hideScrubFrame();
            // Pointer targets use the editor's frame grid (for example
            // 23.976). Video composition still uses the exact 24000/1001.
            timelineFPS = fps > 0 ? fps : (fpsDen > 0 ? (double)fpsNum / fpsDen : 0);
            load(host,m[@"clips"],titles,picDuration,fps,fpsNum,fpsDen,ratio,quality);
            monitorMuted=NO;
            stems=m[@"stems"];controls=m[@"controls"];
            player.muted=stems!=nil;
            timelineEnd=[m[@"timelineDuration"] doubleValue];
            pictureEnd=picDuration;
            for(NSDictionary *clip in m[@"clips"])pictureEnd=fmax(pictureEnd,[clip[@"offset"] doubleValue]+[clip[@"duration"] doubleValue]);
            for(NSDictionary *title in titles)pictureEnd=fmax(pictureEnd,[title[@"offset"] doubleValue]+[title[@"duration"] doubleValue]);
            if(!pictureEnd&&stems){
                runAudioClock(0);
                if(!mkStartMix(nil,stems,controls,0))return -3;
            }
        }
        if(!monitor)return -1;
        if([op isEqual:@"rect"]){
            // CSS starts below the title bar. The Tauri host can extend under it.
            NSRect content=[host convertRect:host.window.contentLayoutRect fromView:nil];
            CGFloat sx=NSWidth(content)/[m[@"viewport"] doubleValue];
            CGFloat y=[m[@"y"] doubleValue]*sx,h=[m[@"h"] doubleValue]*sx;
            [CATransaction begin];[CATransaction setDisableActions:YES];
            monitor.frame=NSMakeRect(NSMinX(content)+[m[@"x"] doubleValue]*sx,
                host.isFlipped?NSMinY(content)+y:NSMaxY(content)-y-h,[m[@"w"] doubleValue]*sx,h);
            surface.frame=monitor.bounds;
            scrubLayer.frame=monitor.bounds;
            if([m[@"traceLayout"] boolValue]) NSLog(@"monitor host %@ content %@ actual %@ viewport %@x%@",
                NSStringFromRect(host.bounds),NSStringFromRect(content),NSStringFromRect([monitor convertRect:monitor.bounds toView:nil]),m[@"viewport"],m[@"viewportHeight"]);
            [CATransaction commit];
        }
        if([op isEqual:@"restem"]){
            stems=m[@"stems"];controls=m[@"controls"];
            timelineEnd=[m[@"timelineDuration"] doubleValue];
            player.muted=YES;
            if((player.currentItem||!pictureEnd)&&!mkStartMix(player.currentItem,stems,controls,lead))return -3;
            if(audioClock&&timelineEnd<=pictureEnd){target=fmax(0,pictureEnd-.002);seek();}
            return 0;
        }
        if([op isEqual:@"mix"]){
            controls=m[@"controls"];
            if((player.currentItem||!pictureEnd)&&!mkSetMix(controls))return -3;
            return 0;
        }
        if([op isEqual:@"gains"]){
            if([m[@"values"] count]!=recipe.count)return -3;
            pendingGains=[m[@"values"] copy];
            if(player.currentItem&&!mkApplyGains(player.currentItem,pendingGains))return -3;
            return 0;
        }
        if([op isEqual:@"style"]){
            NSArray *styles=[m[@"styles"] isKindOfClass:NSArray.class]?m[@"styles"]:nil;
            NSArray *titles=[m[@"titles"] isKindOfClass:NSArray.class]?m[@"titles"]:nil;
            if(styles && styles.count!=recipe.count)return -3;
            if(styles)pendingStyles=[styles copy];
            if(titles)pendingTitles=[titles copy];
            BOOL wasScrubbing = reverseScrub != nil || scrubQueued;
            finishScrub();
            hideScrubFrame();
            if(player.currentItem){
                if(!mkUpdateStyles(player.currentItem,styles,titles))return -3;
                if(wasScrubbing && !playing && !audioClock) seek();
                else if(!playing&&!seeking&&!audioClock){
                    uint64_t key=++seekID;
                    [player seekToTime:at(target+lead+.001) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(BOOL ok){
                        dispatch_async(dispatch_get_main_queue(), ^{
                            if(key==seekID&&!ok&&(player.status==AVPlayerStatusFailed||player.currentItem.status==AVPlayerItemStatusFailed)){
                                NSString *desc = player.currentItem.error.localizedDescription ?: player.error.localizedDescription ?: @"Style seek failed";
                                setLastError(desc.UTF8String);
                                failed=YES;
                            }
                        });
                    }];
                }
            }
            return 0;
        }
        if([op isEqual:@"mute"]){
            monitorMuted=[m[@"muted"] boolValue];
            player.muted=stems!=nil||monitorMuted;
            if(stems)mkMuteMix(monitorMuted);
        }else if([op isEqual:@"seek"]){
            double next = [m[@"time"] doubleValue];
            if (!playing && [m[@"scrubbing"] boolValue]) scrub(next);
            else {
                BOOL inFlight = reverseScrub && seeking && target == next;
                finishScrub();
                target = next;
                if (!inFlight) seek();
            }
        }else if([op isEqual:@"play"]){
            BOOL needsSeek = scrubQueued || (scrubLayer && !seeking);
            finishScrub();
            if (needsSeek) seek();
            playBegan=CACurrentMediaTime();
            playing=YES;
            if(audioClock)runAudioClock(target);
            else if(player.currentItem && !seeking)resumePlayback();
        }else if([op isEqual:@"pause"]){
            if(audioClock&&playing){target=hostSeconds()-tailOrigin;mkMixClock(INFINITY);}
            else if(!audioClock&&player.currentItem){
                double cur=CMTimeGetSeconds(player.currentTime);
                if(isfinite(cur))target=fmax(0.0,cur-lead);
            }
            playing=NO;[player pause];
        }
        if(stems&&playing&&!mkMixAvailable()){setLastError("Live audio engine stopped");return -3;}
        if(failed||player.status==AVPlayerStatusFailed||player.currentItem.status==AVPlayerItemStatusFailed){
            if(!lastError[0]){
                NSString *desc = player.currentItem.error.localizedDescription ?: player.error.localizedDescription ?: @"AVPlayerItem failed";
                setLastError(desc.UTF8String);
            }
            return -3;
        }
        if(!audioClock&&playing&&!seeking&&stems&&timelineEnd>pictureEnd&&player.currentItem&&
           CMTimeGetSeconds(player.currentTime)-lead>=pictureEnd-.001)runAudioClock(pictureEnd);
        if(audioClock){
            double position=playing?hostSeconds()-tailOrigin:target;
            *pts=position;
            return position;
        }
        if (scrubLayer && !seeking) {
            *pts = scrubPTS;
            return target;
        }
        if(seeking||(output&&!surface.readyForDisplay)||player.currentItem.status!=AVPlayerItemStatusReadyToPlay)return -2;
        CMTime time=player.currentTime,display=kCMTimeInvalid;
        if(playing && [op isEqual:@"status"] && [m[@"clockOnly"] boolValue]) {
            return CMTIME_IS_NUMERIC(time)?MAX(0,CMTimeGetSeconds(time)-lead):-2;
        }
        CVPixelBufferRef frame=[output copyPixelBufferForItemTime:time itemTimeForDisplay:&display];
        if(frame){
            if(label&&inspect)*label=fixtureLabel(frame,label+1,grid,capacity);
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
                    if(firstStale==-1) {
                        firstStale=CMTimeGetSeconds(display)-lead;
                        if(label&&inspect)staleLabel=*label;
                    }
                    if(!composed) {
                        double mapped=repeatedSample(CMTimeGetSeconds(display),target+lead);
                        if(isfinite(mapped)){
                            *pts=mapped-lead;
                            return MAX(0,CMTimeGetSeconds(time)-lead);
                        }
                    }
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
