// Standalone Metal GPU verification harness for src-tauri/native/compositor.m.
// Renders requested composition times through MKCompositor and writes raw RGBA
// samples + JSON pixel probes so check-p4-compositor.ts can assert z-order,
// alpha, gaps, rotation, keyframes, full color, Thai titles, and live updates.
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <CoreVideo/CoreVideo.h>

extern AVPlayerItem *mkMixedItemWithConfig(NSArray *clips, NSArray *titles, double pictureDuration, double defaultFps, int reqFpsNum, int reqFpsDen, NSString *defaultRatio, NSString *quality);
extern BOOL mkUpdateStyles(AVPlayerItem *item, NSArray *styles, NSArray *titles);
extern double mk_gpu_frame_ms(void);

static NSDictionary *samplePixel(CGImageRef img, double nx, double ny) {
    size_t w = CGImageGetWidth(img), h = CGImageGetHeight(img);
    size_t px = MIN(w - 1, (size_t)llround(nx * (double)(w - 1)));
    size_t py = MIN(h - 1, (size_t)llround(ny * (double)(h - 1)));
    uint8_t rgba[4] = {0, 0, 0, 0};
    CGColorSpaceRef cs = CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx = CGBitmapContextCreate(rgba, 1, 1, 8, 4, cs, kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
    CGContextDrawImage(ctx, CGRectMake(-(CGFloat)px, -(CGFloat)(h - 1 - py), (CGFloat)w, (CGFloat)h), img);
    CGContextRelease(ctx);
    CGColorSpaceRelease(cs);
    return @{@"r": @(rgba[0]), @"g": @(rgba[1]), @"b": @(rgba[2]), @"a": @(rgba[3])};
}

static BOOL writePng(CGImageRef img, NSString *path) {
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:img];
    NSData *png = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
    return [png writeToFile:path atomically:YES];
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc < 3) {
            fprintf(stderr, "Usage: p4-probe <spec.json> <out.json>\n");
            return 2;
        }
        NSData *raw = [NSData dataWithContentsOfFile:@(argv[1])];
        if (!raw) { fprintf(stderr, "Missing spec\n"); return 2; }
        NSDictionary *spec = [NSJSONSerialization JSONObjectWithData:raw options:0 error:NULL];
        NSArray *clips = spec[@"clips"] ?: @[];
        NSArray *titles = spec[@"titles"] ?: @[];
        double pictureDuration = [spec[@"pictureDuration"] doubleValue];
        double fps = [spec[@"fps"] doubleValue] > 0 ? [spec[@"fps"] doubleValue] : 24.0;
        int fpsNum = [spec[@"fpsNum"] intValue];
        int fpsDen = [spec[@"fpsDen"] intValue];
        NSString *ratio = spec[@"ratio"] ?: @"16:9";
        NSString *quality = spec[@"quality"] ?: @"full";

        AVPlayerItem *item = mkMixedItemWithConfig(clips, titles, pictureDuration, fps, fpsNum, fpsDen, ratio, quality);
        if (!item || !item.videoComposition) {
            fprintf(stderr, "mkMixedItemWithTitles returned nil\n");
            return 1;
        }

        AVAssetImageGenerator *gen = [AVAssetImageGenerator assetImageGeneratorWithAsset:item.asset];
        gen.videoComposition = item.videoComposition;
        gen.requestedTimeToleranceBefore = kCMTimeZero;
        gen.requestedTimeToleranceAfter = kCMTimeZero;
        gen.appliesPreferredTrackTransform = NO;

        NSMutableArray *results = [NSMutableArray array];
        for (NSDictionary *probe in spec[@"probes"]) {
            if (probe[@"updateStyles"] || probe[@"updateTitles"]) {
                if (!mkUpdateStyles(item, probe[@"updateStyles"], probe[@"updateTitles"])) {
                    fprintf(stderr, "mkUpdateStyles failed\n");
                    return 1;
                }
            }
            double t = [probe[@"time"] doubleValue];
            CMTime req = CMTimeMakeWithSeconds(t, 60000);
            NSError *err = nil;
            CGImageRef img = [gen copyCGImageAtTime:req actualTime:NULL error:&err];
            if (!img) {
                fprintf(stderr, "Failed frame at %.3f: %s\n", t, err.localizedDescription.UTF8String);
                return 1;
            }
            NSMutableArray *samples = [NSMutableArray array];
            for (NSArray *pt in probe[@"points"]) {
                [samples addObject:samplePixel(img, [pt[0] doubleValue], [pt[1] doubleValue])];
            }
            if ([probe[@"outPng"] isKindOfClass:NSString.class]) {
                writePng(img, probe[@"outPng"]);
            }
            [results addObject:@{
                @"name": probe[@"name"] ?: @"",
                @"width": @(CGImageGetWidth(img)),
                @"height": @(CGImageGetHeight(img)),
                @"samples": samples,
            }];
            CGImageRelease(img);
        }
        CMTime fd = item.videoComposition.frameDuration;
        NSData *out = [NSJSONSerialization dataWithJSONObject:@{
            @"ok": @YES,
            @"frameDurationNum": @(fd.value),
            @"frameDurationDen": @(fd.timescale),
            @"gpuFrameMs": @(mk_gpu_frame_ms()),
            @"results": results
        } options:NSJSONWritingPrettyPrinted error:NULL];
        [out writeToFile:@(argv[2]) atomically:YES];
        return 0;
    }
}
