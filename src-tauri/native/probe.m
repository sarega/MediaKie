// Hardware verification uses VideoToolbox's reported property, not codec availability.
#import <AVFoundation/AVFoundation.h>
#import <Metal/Metal.h>
#import <VideoToolbox/VideoToolbox.h>
#import <QuartzCore/QuartzCore.h>
#import <CoreImage/CoreImage.h>

static int run(NSURL *source, BOOL requestHardware) {
    NSError *error=nil;
    AVURLAsset *asset=[AVURLAsset URLAssetWithURL:source options:nil];
    AVAssetTrack *track=[asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
    if(!track) return 2;
    id<MTLDevice> device=MTLCreateSystemDefaultDevice();
    if(!device) {fprintf(stderr,"Metal unavailable\n");return 3;}
    CIContext *context=[CIContext contextWithMTLDevice:device];
    id<MTLCommandQueue> queue=[device newCommandQueue];
    MTLTextureDescriptor *desc=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm width:640 height:360 mipmapped:NO];
    desc.storageMode=MTLStorageModePrivate;
    desc.usage=MTLTextureUsageShaderRead|MTLTextureUsageShaderWrite|MTLTextureUsageRenderTarget;
    id<MTLTexture> texture=[device newTextureWithDescriptor:desc];
    CGColorSpaceRef space=CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    NSDictionary *spec=@{(__bridge NSString*)kVTVideoDecoderSpecification_EnableHardwareAcceleratedVideoDecoder:@(requestHardware),
                         (__bridge NSString*)kVTVideoDecoderSpecification_RequireHardwareAcceleratedVideoDecoder:@(requestHardware)};
    NSDictionary *attrs=@{(NSString*)kCVPixelBufferMetalCompatibilityKey:@YES,(NSString*)kCVPixelBufferIOSurfacePropertiesKey:@{}};
    VTDecompressionSessionRef session=NULL;
    OSStatus rc=VTDecompressionSessionCreate(NULL,(__bridge CMFormatDescriptionRef)track.formatDescriptions.firstObject,(__bridge CFDictionaryRef)spec,(__bridge CFDictionaryRef)attrs,NULL,&session);
    if(rc){fprintf(stderr,"VT create: %d\n",rc);return 4;}
    NSMutableArray *times=[NSMutableArray array];
    for(int trial=0;trial<21;trial++) @autoreleasepool{
        double begin=CACurrentMediaTime();
        AVAssetReader *reader=[[AVAssetReader alloc] initWithAsset:asset error:&error];
        AVAssetReaderTrackOutput *output=[AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:track outputSettings:nil];
        output.alwaysCopiesSampleData=NO;
        [reader addOutput:output];
        if(![reader startReading])return 5;
        __block BOOL ready=NO;
        __block OSStatus failure=0;
        CMTime target=CMTimeMake(12+MAX(0,trial-1),30);
        while(!ready&&!failure){
            CMSampleBufferRef sample=[output copyNextSampleBuffer];
            if(!sample)break;
            if(!CMSampleBufferGetNumSamples(sample)||!CMSampleBufferGetDataBuffer(sample)){CFRelease(sample);continue;}
            rc=VTDecompressionSessionDecodeFrameWithOutputHandler(session,sample,0,NULL,^(OSStatus status,VTDecodeInfoFlags flags,CVImageBufferRef image,CMTime pts,CMTime duration){
                if(status){failure=status;return;}
                if(!image||CMTimeCompare(pts,target)!=0)return;
                CIImage *frame=[CIImage imageWithCVPixelBuffer:image];
                frame=[frame imageByApplyingTransform:CGAffineTransformMakeScale(640/frame.extent.size.width,360/frame.extent.size.height)];
                id<MTLCommandBuffer> cmd=[queue commandBuffer];
                [context render:frame toMTLTexture:texture commandBuffer:cmd bounds:frame.extent colorSpace:space];
                [cmd commit];[cmd waitUntilCompleted];
                ready=cmd.status==MTLCommandBufferStatusCompleted;
            });
            CFRelease(sample);
            if(rc){fprintf(stderr,"trial %d rc %d\n",trial,rc);failure=rc;}
        }
        if(!ready){fprintf(stderr,"Decode failure: %d\n",failure);return 6;}
        [times addObject:@((CACurrentMediaTime()-begin)*1000)];
        [reader cancelReading];
        VTDecompressionSessionFinishDelayedFrames(session);
        VTDecompressionSessionWaitForAsynchronousFrames(session);
    }
    CFTypeRef property=NULL;
    rc=VTSessionCopyProperty(session,kVTDecompressionPropertyKey_UsingHardwareAcceleratedVideoDecoder,NULL,&property);
    if(requestHardware&&(rc||!property))return 7;
    BOOL known=!rc&&property;
    BOOL hw=known&&CFBooleanGetValue(property);
    if(property)CFRelease(property);
    CGColorSpaceRelease(space);
    VTDecompressionSessionInvalidate(session);CFRelease(session);
    NSDictionary *result=@{@"metal":device.name,@"requestedHardware":@(requestHardware),@"hardware":known?@(hw):[NSNull null],@"firstMs":times.firstObject,@"trimToTextureMs":[times subarrayWithRange:NSMakeRange(1,20)]};
    NSData *data=[NSJSONSerialization dataWithJSONObject:result options:0 error:nil];
    fwrite(data.bytes,1,data.length,stdout);puts("");
    return hw==requestHardware?0:8;
}
int main(int argc,char **argv){@autoreleasepool{
    if(argc!=3)return 1;
    return run([NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]],strcmp(argv[2],"hardware")==0);
}}
