// AVFoundation owns the decode and render buffers. Only timing and edit commands
// cross the WebView bridge. Core Image submits the layered image graph to Metal.
#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <Metal/Metal.h>
#import <stdatomic.h>
#import <objc/runtime.h>

@interface MKInstruction : NSObject <AVVideoCompositionInstruction>
@property(nonatomic) CMTimeRange timeRange;
@property(copy) NSArray<NSDictionary *> *layers;
@property(nonatomic,strong) NSArray<NSValue *> *requiredSourceTrackIDs;
@end
@implementation MKInstruction
- (BOOL)enablePostProcessing { return NO; }
- (BOOL)containsTweening { return YES; }
- (CMPersistentTrackID)passthroughTrackID { return kCMPersistentTrackID_Invalid; }
@end

static double mkFraction(double t,double duration){
    return duration<=0 ? 1 : fmin(1,fmax(0,t/duration));
}

// Measured xfade fadeblack envelopes. Outgoing falls within the first
// fifth. Incoming smooths over the first four fifths.
static double smooth(double t) {
    t=fmax(0,fmin(1,t));
    return t*t*(3-2*t);
}
// Guide tiles share the same AVPlayerItem and audio clock, with independent
// aspect-fit images clipped to their assigned slot in the video composition.
static CIImage *guideTile(CIImage *canvas,CVPixelBufferRef src,NSDictionary *style,CGRect frame) {
    NSUInteger count=[style[@"guideTiles"] unsignedIntegerValue],slot=[style[@"guideTile"] unsignedIntegerValue];
    NSUInteger cols=(NSUInteger)ceil(sqrt((double)count)),rows=(count+cols-1)/cols;
    CGFloat w=frame.size.width/cols,h=frame.size.height/rows;
    CGRect tile=CGRectMake((slot%cols)*w,frame.size.height-(slot/cols+1)*h,w,h);
    CIImage *im=[CIImage imageWithCVPixelBuffer:src];
    CGRect extent=im.extent;
    CGFloat k=fmin(w/extent.size.width,h/extent.size.height);
    CGAffineTransform transform=CGAffineTransformMake(k,0,0,k,
        CGRectGetMidX(tile)-CGRectGetMidX(extent)*k,CGRectGetMidY(tile)-CGRectGetMidY(extent)*k);
    return [[[im imageByApplyingTransform:transform] imageByCroppingToRect:tile] imageByCompositingOverImage:canvas];
}

static CIImage *blend(CIImage *canvas,CVPixelBufferRef src,NSDictionary *clip,double elapsed,CGRect frame) {
    NSDictionary *s=clip[@"style"];
    if([s[@"guideTiles"] unsignedIntegerValue]>1)return guideTile(canvas,src,s,frame);
    CIImage *im=[CIImage imageWithCVPixelBuffer:src];
    double w=frame.size.width,h=frame.size.height;
    double sw=im.extent.size.width,sh=im.extent.size.height;
    double k=fmin(w/sw,h/sh)*[s[@"scale"] doubleValue];
    double kx=[s[@"flipX"] boolValue]?-k:k;
    double ky=[s[@"flipY"] boolValue]?-k:k;
    CGAffineTransform transform=CGAffineTransformMake(kx,0,0,ky,
        w*(.5+[s[@"x"] doubleValue]/100)-sw*kx/2,
        h*(.5-[s[@"y"] doubleValue]/100)-sh*ky/2);
    im=[im imageByApplyingTransform:transform];
    double exposure=[s[@"exposure"] doubleValue],contrast=[s[@"contrast"] doubleValue];
    double saturation=[s[@"saturation"] doubleValue],blur=[s[@"blur"] doubleValue];
    if(exposure||contrast||saturation){
        im=[im imageByApplyingFilter:@"CIColorControls" withInputParameters:@{
            kCIInputBrightnessKey:@(exposure*.0035),kCIInputContrastKey:@(1+contrast*.008),
            kCIInputSaturationKey:@(1+saturation*.01)}];
    }
    if(blur>0)im=[[im imageByClampingToExtent] imageByApplyingGaussianBlurWithSigma:blur];
    CIImage *black=[[CIImage imageWithColor:CIColor.blackColor] imageByCroppingToRect:frame];
    im=[[im imageByCroppingToRect:frame] imageByCompositingOverImage:black];
    double remaining=[clip[@"duration"] doubleValue]-elapsed;
    double incoming=mkFraction(elapsed,[s[@"incoming"] doubleValue]);
    double outgoing=mkFraction(remaining,[s[@"outgoing"] doubleValue]);
    double fade=mkFraction(elapsed,[s[@"fadeIn"] doubleValue])*mkFraction(remaining,[s[@"fadeOut"] doubleValue]);
    double alpha=[s[@"opacity"] doubleValue]*fade;
    if([s[@"transition"] isEqual:@"wipeleft"]){
        if(incoming<=0)return canvas;
        im=[im imageByCroppingToRect:CGRectMake(w*(1-incoming),0,w*incoming,h)];
    }else if([s[@"transition"] isEqual:@"fadeblack"]){
        alpha*=incoming*smooth(incoming/.8);
    }else alpha*=incoming;
    if([s[@"outType"] isEqual:@"fadeblack"])alpha*=outgoing*smooth((outgoing-.8)/.2);
    if(alpha<=0)return canvas;
    if(alpha<1)im=[im imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
        @"inputAVector":[CIVector vectorWithX:0 Y:0 Z:0 W:alpha]}];
    CIImage *result=[im imageByCompositingOverImage:canvas];
    if([s[@"transition"] isEqual:@"fadeblack"]&&incoming<1){
        // xfade uses Y=0 for black. Studio-range RGB zero corresponds to Y=16.
        double total=incoming*smooth(incoming/.8)+(1-incoming)*smooth((.2-incoming)/.2);
        double bias=(total-1)*16./219.;
        result=[result imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
            @"inputBiasVector":[CIVector vectorWithX:bias Y:bias Z:bias W:0]}];
    }
    return result;
}

@interface MKCompositor : NSObject <AVVideoCompositing>{
    CIContext *context;
    dispatch_queue_t queue;
    atomic_uint epoch;
}
@end
@implementation MKCompositor
- (instancetype)init{
    if((self=[super init])){
        queue=dispatch_queue_create("studio.mediakie.metal",DISPATCH_QUEUE_SERIAL);
        atomic_init(&epoch,0);
        id<MTLDevice> device=MTLCreateSystemDefaultDevice();
        if(device)context=[CIContext contextWithMTLDevice:device options:@{kCIContextCacheIntermediates:@NO,kCIContextWorkingColorSpace:NSNull.null}];
    }
    return self;
}
- (NSDictionary *)sourcePixelBufferAttributes{
    return @{(NSString *)kCVPixelBufferPixelFormatTypeKey:@[@(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange),@(kCVPixelFormatType_420YpCbCr8BiPlanarFullRange),@(kCVPixelFormatType_32BGRA)],
             (NSString *)kCVPixelBufferMetalCompatibilityKey:@YES};
}
- (NSDictionary *)requiredPixelBufferAttributesForRenderContext{
    return @{(NSString *)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA),
             (NSString *)kCVPixelBufferMetalCompatibilityKey:@YES};
}
- (void)renderContextChanged:(AVVideoCompositionRenderContext *)change{}
- (void)cancelAllPendingVideoCompositionRequests{
    atomic_fetch_add(&epoch,1);
    dispatch_sync(queue,^{});
}
- (void)startVideoCompositionRequest:(AVAsynchronousVideoCompositionRequest *)request{
    unsigned key=atomic_load(&epoch);
    dispatch_async(queue, ^{ @autoreleasepool{
        if(key!=atomic_load(&self->epoch)){[request finishCancelledRequest];return;}
        MKInstruction *inst=(MKInstruction *)request.videoCompositionInstruction;
        // A seek lands just inside the requested frame. Evaluate effects at
        // the frame boundary so the seek bias cannot advance a wipe or fade.
        int fps=[inst.layers.firstObject[@"style"][@"fps"] intValue];
        double t=CMTimeGetSeconds(request.compositionTime);
        if(fps>0)t=floor(t*fps+1e-6)/fps;
        CGRect frame={CGPointZero,request.renderContext.size};
        CIImage *canvas=[[CIImage imageWithColor:CIColor.blackColor] imageByCroppingToRect:frame];
        for(NSDictionary *clip in inst.layers){
            double elapsed=t-[clip[@"offset"] doubleValue];
            if(elapsed<-.00001 || elapsed>=[clip[@"duration"] doubleValue]-.00001)continue;
            CVPixelBufferRef source=[request sourceFrameByTrackID:[clip[@"track"] intValue]];
            if(!source){
                [request finishWithError:[NSError errorWithDomain:@"MediaKie.MissingFrame" code:1 userInfo:nil]];
                return;
            }
            canvas=blend(canvas,source,clip,fmax(0,elapsed),frame);
        }
        CVPixelBufferRef output=self->context?[request.renderContext newPixelBuffer]:NULL;
        if(!output){
            [request finishWithError:[NSError errorWithDomain:@"MediaKie.Metal" code:1 userInfo:nil]];
            return;
        }
        [self->context render:canvas toCVPixelBuffer:output];
        if(key==atomic_load(&self->epoch))[request finishWithComposedVideoFrame:output];
        else [request finishCancelledRequest];
        CVPixelBufferRelease(output);
    }});
}
@end

static CMTime mkTime(double sec){return CMTimeMakeWithSeconds(sec,60000);}

// A pool lane may be reused after its previous segment ends. Video and its
// embedded audio use the same edit range, including rate changes.
static AVMutableCompositionTrack *lane(AVMutableComposition *q,NSMutableArray *pool,AVMediaType kind,CMTime offset) {
    for(AVMutableCompositionTrack *track in pool)
        if(CMTimeCompare(CMTimeRangeGetEnd(track.timeRange),offset)<=0)return track;
    if(pool.count>=8)return nil;
    AVMutableCompositionTrack *track=[q addMutableTrackWithMediaType:kind preferredTrackID:kCMPersistentTrackID_Invalid];
    if(track)[pool addObject:track];
    return track;
}

// Keep the lane mapping with its player item. Updating the mix never
// reopens media, replaces the player, or seeks the presentation clock.
static char mixRows;
BOOL mkApplyGains(AVPlayerItem *item,NSArray *gains){
    NSArray *rows=objc_getAssociatedObject(item,&mixRows);
    if(!rows)return NO;
    NSMutableDictionary *params=[NSMutableDictionary dictionary];
    for(NSDictionary *row in rows){
        AVCompositionTrack *track=row[@"track"];
        NSDictionary *clip=row[@"clip"],*s=clip[@"style"];
        CMTime offset=mkTime([clip[@"offset"] doubleValue]);
        double span=[clip[@"duration"] doubleValue];
        if(gains&&[row[@"index"] unsignedIntegerValue]>=gains.count)return NO;
        AVMutableAudioMixInputParameters *p=params[@(track.trackID)];
        if(!p){
            p=[AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
            params[@(track.trackID)]=p;
        }
        double in=fmax([s[@"fadeIn"] doubleValue],[s[@"incoming"] doubleValue]);
        double out=fmax([s[@"fadeOut"] doubleValue],[s[@"outgoing"] doubleValue]);
        float gain=gains?[gains[[row[@"index"] unsignedIntegerValue]] floatValue]:[s[@"gain"] floatValue];
        if(in+out>span+.00001)return NO;
        if(in>0)[p setVolumeRampFromStartVolume:0 toEndVolume:gain timeRange:CMTimeRangeMake(offset,mkTime(in))];
        else [p setVolume:gain atTime:offset];
        if(out>0)[p setVolumeRampFromStartVolume:gain toEndVolume:0 timeRange:CMTimeRangeMake(CMTimeAdd(offset,mkTime(span-out)),mkTime(out))];
    }
    if(params.count){
        AVMutableAudioMix *audioMix=[AVMutableAudioMix audioMix];
        audioMix.inputParameters=params.allValues;
        item.audioMix=audioMix;
    }
    return YES;
}

AVPlayerItem *mkMixedItem(NSArray *clips){
    if(!MTLCreateSystemDefaultDevice())return nil;
    AVMutableComposition *q=[AVMutableComposition composition];
    NSMutableArray *videos=[NSMutableArray array],*audios=[NSMutableArray array];
    NSMutableDictionary *sources=[NSMutableDictionary dictionary];
    NSMutableArray *rows=[NSMutableArray array];
    NSMutableArray *layers=[NSMutableArray array];
    NSArray *byTime=[clips sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"offset" ascending:YES]]];
    for(NSDictionary *clip in byTime){
        NSString *file=clip[@"file"];
        AVURLAsset *asset=sources[file];
        if(!asset){
            asset=[AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:file] options:@{AVURLAssetPreferPreciseDurationAndTimingKey:@YES}];
            sources[file]=asset;
        }
        NSDictionary *s=clip[@"style"];
        CMTime offset=mkTime([clip[@"offset"] doubleValue]);
        double span=[clip[@"duration"] doubleValue],rate=[s[@"rate"] doubleValue];
        CMTimeRange range=CMTimeRangeMake(mkTime([clip[@"start"] doubleValue]),mkTime(span*rate));
        CMTimeRange inserted=CMTimeRangeMake(offset,range.duration);
        if(![s[@"audio"] boolValue]){
            AVAssetTrack *src=[asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
            if(!src||!CGAffineTransformIsIdentity(src.preferredTransform))return nil;
            AVMutableCompositionTrack *track=lane(q,videos,AVMediaTypeVideo,offset);
            if(![track insertTimeRange:range ofTrack:src atTime:offset error:NULL])return nil;
            if(rate!=1)[track scaleTimeRange:inserted toDuration:mkTime(span)];
            NSMutableDictionary *entry=[clip mutableCopy];
            entry[@"track"]=@(track.trackID);
            [layers addObject:entry];
        }
        if(![clip[@"audible"] boolValue])continue;
        NSString *audioFile=clip[@"audioFile"];
        if([audioFile isKindOfClass:NSString.class]){
            if(!sources[audioFile])sources[audioFile]=[AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:audioFile] options:nil];
            asset=sources[audioFile];
            range=CMTimeRangeMake(kCMTimeZero,mkTime(span));
            rate=1;
        }
        AVAssetTrack *src=[asset tracksWithMediaType:AVMediaTypeAudio].firstObject;
        if(!src){if([s[@"audio"] boolValue]||[audioFile isKindOfClass:NSString.class])return nil;continue;}
        AVMutableCompositionTrack *track=lane(q,audios,AVMediaTypeAudio,offset);
        if(![track insertTimeRange:range ofTrack:src atTime:offset error:NULL])return nil;
        if(rate!=1)[track scaleTimeRange:inserted toDuration:mkTime(span)];
        [rows addObject:@{@"track":track,@"clip":clip,@"index":@([clips indexOfObjectIdenticalTo:clip])}];
    }
    NSDictionary *config=clips.firstObject[@"style"];
    if(!videos.count && (![config[@"guide"] boolValue] || !rows.count))return nil;
    AVPlayerItem *item=[AVPlayerItem playerItemWithAsset:[q copy]];
    objc_setAssociatedObject(item,&mixRows,rows,OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    if(!mkApplyGains(item,nil))return nil;
    if(!videos.count)return item;
    MKInstruction *inst=[MKInstruction new];
    inst.timeRange=CMTimeRangeMake(kCMTimeZero,q.duration);
    inst.layers=[layers sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"style.z" ascending:YES],
                                                      [NSSortDescriptor sortDescriptorWithKey:@"offset" ascending:YES]]];
    inst.requiredSourceTrackIDs=[videos valueForKey:@"trackID"];
    NSString *ratio=config[@"ratio"];
    AVMutableVideoComposition *mix=[AVMutableVideoComposition videoComposition];
    mix.customVideoCompositorClass=MKCompositor.class;
    CGSize renderSize=[ratio isEqual:@"9:16"]?CGSizeMake(720,1280):[ratio isEqual:@"1:1"]?CGSizeMake(720,720):CGSizeMake(1280,720);
    NSUInteger tileCount=0;
    for(NSDictionary *clip in layers)tileCount=MAX(tileCount,[clip[@"style"][@"guideTiles"] unsignedIntegerValue]);
    if(tileCount>1) {
        NSUInteger cols=(NSUInteger)ceil(sqrt((double)tileCount)),rows=(tileCount+cols-1)/cols;
        renderSize=CGSizeMake(2*floor(renderSize.width/(2*cols))*cols,
                              2*floor(renderSize.height/(2*cols))*rows);
    }
    mix.renderSize=renderSize;
    mix.frameDuration=CMTimeMake(1,[config[@"fps"] intValue]);
    mix.instructions=@[inst];
    item.videoComposition=mix;
    return item;
}
