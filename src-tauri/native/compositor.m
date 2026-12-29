#import "automation.h"
// AVFoundation owns the decode and render buffers. Only timing and edit commands
// cross the WebView bridge. Core Image submits the layered image graph to Metal.
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <Metal/Metal.h>
#import <os/lock.h>
#import <stdatomic.h>
#import <objc/runtime.h>

@interface MKLiveState : NSObject {
    os_unfair_lock _lock;
    NSArray<NSDictionary *> *_styles;
    NSArray<NSDictionary *> *_titles;
}
- (instancetype)initWithStyles:(NSArray<NSDictionary *> *)styles titles:(NSArray<NSDictionary *> *)titles;
- (void)updateStyles:(NSArray<NSDictionary *> *)styles titles:(NSArray<NSDictionary *> *)titles;
- (NSDictionary *)styleAtIndex:(NSUInteger)index fallback:(NSDictionary *)fallback;
- (NSArray<NSDictionary *> *)snapshotTitles;
@end

@implementation MKLiveState
- (instancetype)initWithStyles:(NSArray<NSDictionary *> *)styles titles:(NSArray<NSDictionary *> *)titles {
    if ((self = [super init])) {
        _lock = OS_UNFAIR_LOCK_INIT;
        _styles = [styles copy];
        _titles = [titles copy];
    }
    return self;
}
- (void)updateStyles:(NSArray<NSDictionary *> *)styles titles:(NSArray<NSDictionary *> *)titles {
    os_unfair_lock_lock(&_lock);
    if (styles) _styles = [styles copy];
    if (titles) _titles = [titles copy];
    os_unfair_lock_unlock(&_lock);
}
- (NSDictionary *)styleAtIndex:(NSUInteger)index fallback:(NSDictionary *)fallback {
    os_unfair_lock_lock(&_lock);
    NSDictionary *result = (index < _styles.count && [_styles[index] isKindOfClass:NSDictionary.class]) ? _styles[index] : fallback;
    os_unfair_lock_unlock(&_lock);
    return result;
}
- (NSArray<NSDictionary *> *)snapshotTitles {
    os_unfair_lock_lock(&_lock);
    NSArray<NSDictionary *> *result = _titles;
    os_unfair_lock_unlock(&_lock);
    return result;
}
@end

@interface MKInstruction : NSObject <AVVideoCompositionInstruction>
@property(nonatomic) CMTimeRange timeRange;
@property(nonatomic) int fpsNum;
@property(nonatomic) int fpsDen;
@property(copy) NSArray<NSDictionary *> *layers;
@property(nonatomic,strong) MKLiveState *liveState;
@property(nonatomic,strong) NSArray<NSValue *> *requiredSourceTrackIDs;
@end
@implementation MKInstruction
- (BOOL)enablePostProcessing { return NO; }
- (BOOL)containsTweening { return YES; }
- (CMPersistentTrackID)passthroughTrackID { return kCMPersistentTrackID_Invalid; }
@end

static double mkFraction(double t, double duration) {
    return duration <= 0 ? 1 : fmin(1, fmax(0, t / duration));
}

// Measured xfade fadeblack envelopes. Outgoing falls within the first
// fifth. Incoming smooths over the first four fifths.
static double smooth(double t) {
    t = fmax(0, fmin(1, t));
    return t * t * (3 - 2 * t);
}

static NSColor *mkHexColor(NSString *hex, CGFloat alpha) {
    NSString *clean = [[hex isKindOfClass:NSString.class] ? hex : @"#ffffff"
        stringByReplacingOccurrencesOfString:@"#" withString:@""];
    if (clean.length == 3) {
        clean = [NSString stringWithFormat:@"%C%C%C%C%C%C",
            [clean characterAtIndex:0], [clean characterAtIndex:0],
            [clean characterAtIndex:1], [clean characterAtIndex:1],
            [clean characterAtIndex:2], [clean characterAtIndex:2]];
    }
    unsigned int rgb = 0xffffff;
    if (clean.length >= 6) {
        [[NSScanner scannerWithString:[clean substringToIndex:6]] scanHexInt:&rgb];
    }
    CGFloat r = ((rgb >> 16) & 0xff) / 255.0;
    CGFloat g = ((rgb >> 8) & 0xff) / 255.0;
    CGFloat b = (rgb & 0xff) / 255.0;
    return [NSColor colorWithCalibratedRed:r green:g blue:b alpha:alpha];
}

// Mirror providers/title-renderer.ts using AppKit/CoreGraphics for exact
// Thai font shaping, wrapping, shadow, and style parity with Export.
static CIImage *mkRenderTitleImage(NSDictionary *cfg, CGSize size) {
    NSInteger w = (NSInteger)llround(size.width);
    NSInteger h = (NSInteger)llround(size.height);
    if (w <= 0 || h <= 0) return nil;
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc]
        initWithBitmapDataPlanes:NULL pixelsWide:w pixelsHigh:h
        bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO
        colorSpaceName:NSCalibratedRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    if (!rep) return nil;
    NSGraphicsContext *ctx = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    if (!ctx) return nil;
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:ctx];
    [NSColor.clearColor set];
    NSRectFill(NSMakeRect(0, 0, w, h));

    CGFloat scale = (CGFloat)h / 720.0;
    NSString *styleName = [cfg[@"style"] isKindOfClass:NSString.class] ? cfg[@"style"] : @"center-title";
    double rawFont = [cfg[@"fontSize"] doubleValue];
    CGFloat fontPx = fmax(12.0, llround((rawFont > 0 ? rawFont : 36.0) * scale));
    NSFont *font = [styleName isEqualToString:@"minimal"]
        ? [NSFont systemFontOfSize:fontPx weight:NSFontWeightMedium]
        : [NSFont boldSystemFontOfSize:fontPx];

    NSMutableParagraphStyle *para = [NSMutableParagraphStyle new];
    para.alignment = [styleName isEqualToString:@"lower-third"] ? NSTextAlignmentLeft : NSTextAlignmentCenter;
    para.lineBreakMode = NSLineBreakByWordWrapping;

    NSShadow *shadow = [NSShadow new];
    shadow.shadowColor = [NSColor colorWithCalibratedRed:0 green:0 blue:0 alpha:0.72];
    shadow.shadowOffset = NSMakeSize(0, -2.0 * scale);
    shadow.shadowBlurRadius = 6.0 * scale;

    NSDictionary *attrs = @{
        NSFontAttributeName: font,
        NSForegroundColorAttributeName: mkHexColor(cfg[@"color"], 1.0),
        NSParagraphStyleAttributeName: para,
        NSShadowAttributeName: shadow,
    };

    NSString *text = [cfg[@"text"] isKindOfClass:NSString.class] ? cfg[@"text"] : @"";
    CGFloat maxTextW = fmax(100.0, w * 0.84);
    NSStringDrawingContext *drawCtx = [NSStringDrawingContext new];
    NSRect measured = [text boundingRectWithSize:NSMakeSize(maxTextW, h * 0.8)
        options:(NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingUsesFontLeading)
        attributes:attrs context:drawCtx];
    CGFloat tw = ceil(measured.size.width) + 4.0;
    CGFloat th = ceil(measured.size.height) + 4.0;

    CGFloat padX = llround(22.0 * scale);
    CGFloat padY = llround(12.0 * scale);
    CGFloat bw = tw + padX * 2.0;
    CGFloat bh = th + padY * 2.0;

    double px = [cfg[@"x"] doubleValue];
    double py = [cfg[@"y"] doubleValue];
    CGFloat cx = w / 2.0 + (px / 100.0) * w;
    CGFloat cy = h * 0.5 - (py / 100.0) * h;
    if ([styleName isEqualToString:@"lower-third"]) {
        cx = w * 0.08 + bw / 2.0 + (px / 100.0) * w;
        cy = h * 0.16 - (py / 100.0) * h;
    } else if ([styleName isEqualToString:@"lyric-pill"]) {
        cy = h * 0.13 - (py / 100.0) * h;
    }

    CGFloat bx = fmax(8.0 * scale, fmin(w - bw - 8.0 * scale, cx - bw / 2.0));
    CGFloat by = fmax(8.0 * scale, fmin(h - bh - 8.0 * scale, cy - bh / 2.0));

    double rawBgAlpha = cfg[@"bgOpacity"] ? [cfg[@"bgOpacity"] doubleValue] : 0.65;
    double bgAlpha = [styleName isEqualToString:@"minimal"] ? 0.0 : fmax(0.0, fmin(1.0, rawBgAlpha));
    if (bgAlpha > 0.01) {
        [mkHexColor(cfg[@"bgColor"] ?: @"#000000", bgAlpha) set];
        CGFloat radius = [styleName isEqualToString:@"lyric-pill"] ? fmin(bh / 2.0, 24.0 * scale) : 12.0 * scale;
        NSBezierPath *path = [NSBezierPath bezierPathWithRoundedRect:NSMakeRect(bx, by, bw, bh) xRadius:radius yRadius:radius];
        [path fill];
    }

    if ([styleName isEqualToString:@"lower-third"] && bgAlpha > 0.01) {
        [mkHexColor(@"#8b5cf6", 0.95) set];
        NSRectFill(NSMakeRect(bx, by + 6.0 * scale, fmax(3.0, 5.0 * scale), fmax(8.0, bh - 12.0 * scale)));
    }

    [text drawWithRect:NSMakeRect(bx + padX, by + padY, tw, th)
        options:(NSStringDrawingUsesLineFragmentOrigin | NSStringDrawingUsesFontLeading)
        attributes:attrs context:drawCtx];

    [NSGraphicsContext restoreGraphicsState];
    return [[CIImage alloc] initWithBitmapImageRep:rep];
}

// Guide tiles share the same AVPlayerItem and audio clock, with independent
// aspect-fit images clipped to their assigned slot in the video composition.
static CIImage *guideTile(CIImage *canvas, CIImage *im, NSDictionary *style, CGRect frame) {
    NSUInteger count = [style[@"guideTiles"] unsignedIntegerValue], slot = [style[@"guideTile"] unsignedIntegerValue];
    NSUInteger cols = (NSUInteger)ceil(sqrt((double)count)), rows = (count + cols - 1) / cols;
    CGFloat w = frame.size.width / cols, h = frame.size.height / rows;
    CGRect tile = CGRectMake((slot % cols) * w, frame.size.height - (slot / cols + 1) * h, w, h);
    CGRect extent = im.extent;
    CGFloat k = fmin(w / extent.size.width, h / extent.size.height);
    CGAffineTransform transform = CGAffineTransformMake(k, 0, 0, k,
        CGRectGetMidX(tile) - CGRectGetMidX(extent) * k, CGRectGetMidY(tile) - CGRectGetMidY(extent) * k);
    return [[[im imageByApplyingTransform:transform] imageByCroppingToRect:tile] imageByCompositingOverImage:canvas];
}

// Legacy linear keyframe fallback. Authored channels below can have independent easing.
static void evaluateTransform(NSDictionary *s, double elapsed, double duration, double *outScale, double *outX, double *outY) {
    double scale = [s[@"scale"] doubleValue];
    double x = [s[@"x"] doubleValue];
    double y = [s[@"y"] doubleValue];
    NSArray *kfs = s[@"keyframes"];
    if ([kfs isKindOfClass:NSArray.class] && kfs.count > 0) {
        if (kfs.count == 1 || elapsed <= [kfs.firstObject[@"time"] doubleValue]) {
            NSDictionary *k = kfs.firstObject;
            scale = [k[@"scale"] doubleValue];
            x = [k[@"x"] doubleValue];
            y = [k[@"y"] doubleValue];
        } else if (elapsed >= [kfs.lastObject[@"time"] doubleValue]) {
            NSDictionary *k = kfs.lastObject;
            scale = [k[@"scale"] doubleValue];
            x = [k[@"x"] doubleValue];
            y = [k[@"y"] doubleValue];
        } else {
            for (NSUInteger i = 0; i + 1 < kfs.count; i++) {
                NSDictionary *a = kfs[i], *b = kfs[i + 1];
                double ta = [a[@"time"] doubleValue], tb = [b[@"time"] doubleValue];
                if (elapsed <= tb) {
                    double frac = tb > ta ? fmax(0, fmin(1, (elapsed - ta) / (tb - ta))) : 1.0;
                    scale = [a[@"scale"] doubleValue] + ([b[@"scale"] doubleValue] - [a[@"scale"] doubleValue]) * frac;
                    x = [a[@"x"] doubleValue] + ([b[@"x"] doubleValue] - [a[@"x"] doubleValue]) * frac;
                    y = [a[@"y"] doubleValue] + ([b[@"y"] doubleValue] - [a[@"y"] doubleValue]) * frac;
                    break;
                }
            }
        }
    } else {
        NSString *motion = s[@"motion"];
        if ([motion isKindOfClass:NSString.class] && ![motion isEqualToString:@"none"]) {
            double frac = mkFraction(elapsed, fmax(0.1, duration));
            if ([motion isEqualToString:@"zoom-in"]) {
                scale *= fmin(1.18, 1.0 + 0.18 * frac);
            } else if ([motion isEqualToString:@"zoom-out"]) {
                scale *= fmax(1.0, 1.18 - 0.18 * frac);
            } else if ([motion isEqualToString:@"pan-left"]) {
                scale *= 1.16;
                x += (-8.0 + 16.0 * frac);
            } else if ([motion isEqualToString:@"pan-right"]) {
                scale *= 1.16;
                x += (8.0 - 16.0 * frac);
            }
        }
    }
    *outScale = fmax(0.25, fmin(3.0, scale));
    *outX = x;
    *outY = y;
}

static CIImage *blendImage(CIImage *canvas, CIImage *im, NSDictionary *clip, NSDictionary *s, double elapsed, double timelineTime, CGRect frame) {
    if ([s[@"guideTiles"] unsignedIntegerValue] > 1) return guideTile(canvas, im, s, frame);

    // Apply track preferredTransform (portrait / rotated video) in Y-up Core Image space.
    NSValue *ptVal = clip[@"preferredTransform"];
    if (ptVal) {
        CGAffineTransform pt = CGAffineTransformIdentity;
        [ptVal getValue:&pt];
        if (!CGAffineTransformIsIdentity(pt)) {
            CGAffineTransform ciPt = CGAffineTransformMake(pt.a, -pt.b, -pt.c, pt.d, 0, 0);
            im = [im imageByApplyingTransform:ciPt];
            CGRect ex = im.extent;
            if (ex.origin.x != 0 || ex.origin.y != 0) {
                im = [im imageByApplyingTransform:CGAffineTransformMakeTranslation(-ex.origin.x, -ex.origin.y)];
            }
        }
    }

    double w = frame.size.width, h = frame.size.height;
    double sw = im.extent.size.width, sh = im.extent.size.height;
    if (sw <= 0 || sh <= 0) return canvas;

    double duration = [clip[@"duration"] doubleValue];
    double scaleVal = 1.0, xPct = 0.0, yPct = 0.0;
    evaluateTransform(s, elapsed, duration, &scaleVal, &xPct, &yPct);

    scaleVal=mkLane(s,@"scale",elapsed,scaleVal);
    xPct=mkLane(s,@"x",elapsed,xPct);
    yPct=mkLane(s,@"y",elapsed,yPct);
    // User coordinates are Y down. Core Image uses Y up. Crop after fit, before flip and rotation.
    double fit=fmin(w/sw,h/sh);
    double ax=w*mkLane(s,@"anchorX",elapsed,0)/100, ay=-h*mkLane(s,@"anchorY",elapsed,0)/100;
    double left=mkLane(s,@"cropLeft",elapsed,0),right=mkLane(s,@"cropRight",elapsed,0);
    double top=mkLane(s,@"cropTop",elapsed,0),bottom=mkLane(s,@"cropBottom",elapsed,0);
    if(left+right>=100||top+bottom>=100)return canvas;
    if(left+right+top+bottom>0){
        CGRect crop=CGRectMake(sw/2+w*(left/100-.5)/fit,sh/2+h*(bottom/100-.5)/fit,
            w*(1-(left+right)/100)/fit,h*(1-(top+bottom)/100)/fit);
        im=[im imageByCroppingToRect:crop];
    }
    double angle=-mkLane(s,@"rotation",elapsed,0)*M_PI/180;
    double kx=fit*scaleVal*([s[@"flipX"] boolValue]?-1:1);
    double ky=fit*scaleVal*([s[@"flipY"] boolValue]?-1:1);
    CGAffineTransform transform=CGAffineTransformMakeTranslation(w*(.5+xPct/100)+ax,h*(.5-yPct/100)+ay);
    transform=CGAffineTransformRotate(transform,angle);
    transform=CGAffineTransformScale(transform,kx,ky);
    transform=CGAffineTransformTranslate(transform,-sw/2-ax/fit,-sh/2-ay/fit);
    im = [im imageByApplyingTransform:transform];

    // Full color grading pipeline on Metal GPU matching src/models/colorPresets.ts
    double exposure = [s[@"exposure"] doubleValue], contrast = [s[@"contrast"] doubleValue];
    double saturation = [s[@"saturation"] doubleValue], blur = [s[@"blur"] doubleValue];
    double temperature = [s[@"temperature"] doubleValue], tint = [s[@"tint"] doubleValue];
    double hue = [s[@"hue"] doubleValue], sharpen = [s[@"sharpen"] doubleValue];
    double vignette = [s[@"vignette"] doubleValue], grain = [s[@"grain"] doubleValue];

    if (exposure || contrast || saturation) {
        im = [im imageByApplyingFilter:@"CIColorControls" withInputParameters:@{
            kCIInputBrightnessKey: @(exposure * 0.0035),
            kCIInputContrastKey: @(1.0 + contrast * 0.008),
            kCIInputSaturationKey: @(fmax(0.0, 1.0 + saturation * 0.01))
        }];
    }
    if (temperature || tint) {
        double temp = (temperature / 100.0) * 0.35;
        double ti = (tint / 100.0) * 0.30;
        double r = fmax(-1.0, fmin(1.0, temp + ti * 0.5));
        double g = fmax(-1.0, fmin(1.0, -ti));
        double b = fmax(-1.0, fmin(1.0, -temp + ti * 0.5));
        im = [im imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
            @"inputRVector": [CIVector vectorWithX:1.0 + r * 0.5 Y:0 Z:0 W:0],
            @"inputGVector": [CIVector vectorWithX:0 Y:1.0 + g * 0.5 Z:0 W:0],
            @"inputBVector": [CIVector vectorWithX:0 Y:0 Z:1.0 + b * 0.5 W:0],
            @"inputBiasVector": [CIVector vectorWithX:r * 0.15 Y:g * 0.15 Z:b * 0.15 W:0],
        }];
    }
    if (hue) {
        im = [im imageByApplyingFilter:@"CIHueAdjust" withInputParameters:@{
            kCIInputAngleKey: @(hue * M_PI / 180.0)
        }];
    }
    if (blur > 0) {
        CGRect preBlurExtent = CGRectIsInfinite(im.extent) ? frame : CGRectIntersection(im.extent, frame);
        if (CGRectIsEmpty(preBlurExtent)) preBlurExtent = frame;
        im = [[[im imageByClampingToExtent] imageByApplyingGaussianBlurWithSigma:blur] imageByCroppingToRect:preBlurExtent];
    }
    if (sharpen > 0) {
        im = [im imageByApplyingFilter:@"CISharpenLuminance" withInputParameters:@{
            kCIInputSharpnessKey: @((sharpen / 100.0) * 1.2)
        }];
    }
    if (vignette > 0) {
        im = [im imageByApplyingFilter:@"CIVignette" withInputParameters:@{
            kCIInputIntensityKey: @((vignette / 100.0) * 1.8),
            kCIInputRadiusKey: @(1.5)
        }];
    }
    if (grain > 0) {
        int fps = [s[@"fps"] intValue] ?: 24;
        CGFloat shift = (CGFloat)((long long)llround(timelineTime * fps) % 997) * 17.0;
        CIImage *noise = [[CIFilter filterWithName:@"CIRandomGenerator"].outputImage
            imageByApplyingTransform:CGAffineTransformMakeTranslation(shift, shift * 0.5)];
        double strength = (grain / 100.0) * 0.14;
        noise = [[noise imageByCroppingToRect:frame] imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
            @"inputRVector": [CIVector vectorWithX:0.33 Y:0.33 Z:0.33 W:0],
            @"inputGVector": [CIVector vectorWithX:0.33 Y:0.33 Z:0.33 W:0],
            @"inputBVector": [CIVector vectorWithX:0.33 Y:0.33 Z:0.33 W:0],
            @"inputAVector": [CIVector vectorWithX:0 Y:0 Z:0 W:strength],
            @"inputBiasVector": [CIVector vectorWithX:0 Y:0 Z:0 W:0],
        }];
        im = [noise imageByCompositingOverImage:[im imageByCroppingToRect:frame]];
    }

    // Dissolves blend straight over the lower video track, including cropped
    // and transformed areas. Other transition effects use the opaque V1 frame.
    double z = [s[@"z"] doubleValue];
    BOOL isImage = [s[@"image"] boolValue];
    double remaining = duration - elapsed;
    double incoming = mkFraction(elapsed, [s[@"incoming"] doubleValue]);
    double outgoing = mkFraction(remaining, [s[@"outgoing"] doubleValue]);
    double fade = mkFraction(elapsed, [s[@"fadeIn"] doubleValue]) * mkFraction(remaining, [s[@"fadeOut"] doubleValue]);
    double alpha = mkLane(s,@"opacity",elapsed,[s[@"opacity"] doubleValue]) * fade;

    im = [im imageByCroppingToRect:frame];
    if (z == 0 && !isImage &&
        (([s[@"incoming"] doubleValue] > 0 && ![s[@"transition"] isEqual:@"crossfade"]) ||
         ([s[@"outgoing"] doubleValue] > 0 && ![s[@"outType"] isEqual:@"crossfade"]))) {
        CIImage *black = [[CIImage imageWithColor:CIColor.blackColor] imageByCroppingToRect:frame];
        im = [im imageByCompositingOverImage:black];
    }

    if ([s[@"transition"] isEqual:@"wipeleft"]) {
        if (incoming <= 0) return canvas;
        im = [im imageByCroppingToRect:CGRectMake(w * (1 - incoming), 0, w * incoming, h)];
    } else if ([s[@"transition"] isEqual:@"slideleft"]) {
        if (incoming <= 0) return canvas;
        double e = smooth(incoming);
        im = [[im imageByApplyingTransform:CGAffineTransformMakeTranslation(w * (1 - e), 0)] imageByCroppingToRect:frame];
    } else if ([s[@"transition"] isEqual:@"slideright"]) {
        if (incoming <= 0) return canvas;
        double e = smooth(incoming);
        im = [[im imageByApplyingTransform:CGAffineTransformMakeTranslation(-w * (1 - e), 0)] imageByCroppingToRect:frame];
    } else if ([s[@"transition"] isEqual:@"zoomblur"]) {
        if (incoming <= 0) return canvas;
        double e = smooth(incoming);
        double zScale = 1.0 + (1.0 - e) * 0.28;
        CGAffineTransform zt = CGAffineTransformIdentity;
        zt = CGAffineTransformTranslate(zt, w / 2.0, h / 2.0);
        zt = CGAffineTransformScale(zt, zScale, zScale);
        zt = CGAffineTransformTranslate(zt, -w / 2.0, -h / 2.0);
        im = [[im imageByApplyingTransform:zt] imageByCroppingToRect:frame];
        double zBlur = sin(incoming * M_PI) * 10.0;
        if (zBlur > 0.25) {
            im = [[[im imageByClampingToExtent] imageByApplyingFilter:@"CIGaussianBlur" withInputParameters:@{@"inputRadius": @(zBlur)}] imageByCroppingToRect:frame];
        }
        alpha *= e;
    } else if ([s[@"transition"] isEqual:@"fadewhite"]) {
        alpha *= incoming * smooth(incoming / 0.8);
    } else if ([s[@"transition"] isEqual:@"fadeblack"]) {
        alpha *= incoming * smooth(incoming / 0.8);
    } else {
        alpha *= incoming;
    }
    if ([s[@"outType"] isEqual:@"fadeblack"] || [s[@"outType"] isEqual:@"fadewhite"]) alpha *= outgoing * smooth((outgoing - 0.8) / 0.2);
    if (alpha <= 0) return canvas;
    if (alpha < 1) {
        im = [im imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
            @"inputAVector": [CIVector vectorWithX:0 Y:0 Z:0 W:alpha]
        }];
    }
    CIImage *result = [im imageByCompositingOverImage:canvas];
    if ([s[@"transition"] isEqual:@"fadewhite"] && incoming < 1) {
        double flash = sin(incoming * M_PI);
        if (flash > 0.01) {
            CIImage *white = [[CIImage imageWithColor:[CIColor colorWithRed:1 green:1 blue:1 alpha:flash]] imageByCroppingToRect:frame];
            result = [white imageByCompositingOverImage:result];
        }
    }
    if ([s[@"transition"] isEqual:@"fadeblack"] && incoming < 1) {
        // xfade uses Y=0 for black. Studio-range RGB zero corresponds to Y=16.
        double total = incoming * smooth(incoming / 0.8) + (1 - incoming) * smooth((0.2 - incoming) / 0.2);
        double bias = (total - 1) * 16.0 / 219.0;
        result = [result imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
            @"inputBiasVector": [CIVector vectorWithX:bias Y:bias Z:bias W:0]
        }];
    }
    return result;
}

static _Atomic double lastGpuFrameMs = 0.0;
double mk_gpu_frame_ms(void) { return atomic_load(&lastGpuFrameMs); }

@interface MKCompositor : NSObject <AVVideoCompositing> {
    CIContext *context;
    dispatch_queue_t queue;
    atomic_uint epoch;
    NSMutableDictionary<NSString *, CIImage *> *imageCache;
    NSMutableDictionary<NSString *, CIImage *> *titleCache;
    NSUInteger cacheBytes;
}
@end
@implementation MKCompositor
- (instancetype)init {
    if ((self = [super init])) {
        queue = dispatch_queue_create("studio.mediakie.metal", DISPATCH_QUEUE_SERIAL);
        atomic_init(&epoch, 0);
        imageCache = [NSMutableDictionary dictionary];
        titleCache = [NSMutableDictionary dictionary];
        cacheBytes = 0;
        id<MTLDevice> device = MTLCreateSystemDefaultDevice();
        if (device) context = [CIContext contextWithMTLDevice:device options:@{kCIContextCacheIntermediates: @NO, kCIContextWorkingColorSpace: NSNull.null}];
    }
    return self;
}
- (NSDictionary *)sourcePixelBufferAttributes {
    return @{(NSString *)kCVPixelBufferPixelFormatTypeKey: @[@(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange), @(kCVPixelFormatType_420YpCbCr8BiPlanarFullRange), @(kCVPixelFormatType_32BGRA)],
             (NSString *)kCVPixelBufferMetalCompatibilityKey: @YES};
}
- (NSDictionary *)requiredPixelBufferAttributesForRenderContext {
    return @{(NSString *)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA),
             (NSString *)kCVPixelBufferMetalCompatibilityKey: @YES};
}
- (void)renderContextChanged:(AVVideoCompositionRenderContext *)change {}
- (void)cancelAllPendingVideoCompositionRequests {
    // Increment atomic epoch without blocking the AVFoundation/main thread;
    // queued blocks observe the stale epoch and call finishCancelledRequest immediately.
    atomic_fetch_add(&epoch, 1);
}
- (CIImage *)cachedStillImage:(NSString *)file {
    if (!file) return nil;
    CIImage *cached = imageCache[file];
    if (cached) return cached;
    CIImage *loaded = [CIImage imageWithContentsOfURL:[NSURL fileURLWithPath:file]
        options:@{kCIImageApplyOrientationProperty: @YES}];
    if (!loaded) return nil;
    if (loaded.extent.origin.x != 0 || loaded.extent.origin.y != 0) {
        loaded = [loaded imageByApplyingTransform:CGAffineTransformMakeTranslation(-loaded.extent.origin.x, -loaded.extent.origin.y)];
    }
    NSUInteger bytes = (NSUInteger)(loaded.extent.size.width * loaded.extent.size.height * 4.0);
    if (imageCache.count >= 64 || cacheBytes + bytes > 128u * 1024u * 1024u) {
        [imageCache removeAllObjects];
        [titleCache removeAllObjects];
        cacheBytes = 0;
    }
    imageCache[file] = loaded;
    cacheBytes += bytes;
    return loaded;
}
- (CIImage *)cachedTitleImage:(NSDictionary *)title size:(CGSize)size {
    NSString *key = [NSString stringWithFormat:@"%@|%@|%@|%@|%@|%@|%@|%@|%.0fx%.0f",
        title[@"text"] ?: @"", title[@"style"] ?: @"center-title",
        title[@"fontSize"] ?: @36, title[@"color"] ?: @"#ffffff",
        title[@"bgColor"] ?: @"#000000", title[@"bgOpacity"] ?: @0.65,
        title[@"x"] ?: @0, title[@"y"] ?: @0, size.width, size.height];
    CIImage *cached = titleCache[key];
    if (cached) return cached;
    CIImage *rendered = mkRenderTitleImage(title, size);
    if (!rendered) return nil;
    NSUInteger bytes = (NSUInteger)(size.width * size.height * 4.0);
    if (titleCache.count >= 64 || cacheBytes + bytes > 128u * 1024u * 1024u) {
        [imageCache removeAllObjects];
        [titleCache removeAllObjects];
        cacheBytes = 0;
    }
    titleCache[key] = rendered;
    cacheBytes += bytes;
    return rendered;
}
- (void)startVideoCompositionRequest:(AVAsynchronousVideoCompositionRequest *)request {
    unsigned key = atomic_load(&epoch);
    dispatch_async(queue, ^{ @autoreleasepool {
        if (key != atomic_load(&self->epoch)) { [request finishCancelledRequest]; return; }
        double t0 = CFAbsoluteTimeGetCurrent();
        MKInstruction *inst = (MKInstruction *)request.videoCompositionInstruction;
        // A seek lands just inside the requested frame. Evaluate effects at
        // the exact rational frame boundary so seek bias cannot advance a wipe or fade.
        double fps = (inst.fpsNum > 0 && inst.fpsDen > 0) ? ((double)inst.fpsNum / (double)inst.fpsDen) : [inst.layers.firstObject[@"style"][@"fps"] doubleValue];
        double t = CMTimeGetSeconds(request.compositionTime);
        if (fps > 0) t = floor(t * fps + 1e-6) / fps;
        CGRect frame = {CGPointZero, request.renderContext.size};
        CIImage *canvas = [[CIImage imageWithColor:CIColor.blackColor] imageByCroppingToRect:frame];

        for (NSDictionary *clip in inst.layers) {
            double elapsed = t - [clip[@"offset"] doubleValue];
            if (elapsed < -0.00001 || elapsed >= [clip[@"duration"] doubleValue] - 0.00001) continue;
            NSUInteger idx = [clip[@"index"] unsignedIntegerValue];
            NSDictionary *s = inst.liveState ? [inst.liveState styleAtIndex:idx fallback:clip[@"style"]] : clip[@"style"];
            CIImage *im = nil;
            if ([s[@"image"] boolValue]) {
                im = [self cachedStillImage:clip[@"file"]];
                if (!im) continue;
            } else {
                CVPixelBufferRef source = [request sourceFrameByTrackID:[clip[@"track"] intValue]];
                if (!source) {
                    if (key != atomic_load(&self->epoch)) { [request finishCancelledRequest]; return; }
                    // At an exact cut boundary where the outgoing track ended 1 frame early,
                    // fall back to an adjacent clip on the same z-lane that already has a decoded frame.
                    double clipZ = [s[@"z"] doubleValue];
                    double frameTol = fps > 0 ? (1.5 / fps) : 0.08;
                    for (NSDictionary *alt in inst.layers) {
                        if (alt == clip || [alt[@"style"][@"image"] boolValue]) continue;
                        if (fabs([alt[@"style"][@"z"] doubleValue] - clipZ) > 0.01) continue;
                        double altStart = [alt[@"offset"] doubleValue];
                        double altEnd = altStart + [alt[@"duration"] doubleValue];
                        if (t >= altStart - frameTol && t <= altEnd + frameTol) {
                            source = [request sourceFrameByTrackID:[alt[@"track"] intValue]];
                            if (source) break;
                        }
                    }
                    if (!source) continue;
                }
                im = [CIImage imageWithCVPixelBuffer:source];
            }
            canvas = blendImage(canvas, im, clip, s, fmax(0, elapsed), t, frame);
        }

        // Composite active Thai Titles on top of all video/overlay layers.
        NSArray<NSDictionary *> *titles = inst.liveState ? [inst.liveState snapshotTitles] : nil;
        for (NSDictionary *title in titles) {
            double offset = [title[@"offset"] doubleValue];
            double duration = [title[@"duration"] doubleValue];
            double elapsed = t - offset;
            if (elapsed < -0.00001 || elapsed >= duration - 0.00001) continue;
            CIImage *titleImg = [self cachedTitleImage:title size:frame.size];
            if (!titleImg) continue;
            double remaining = duration - fmax(0, elapsed);
            double alpha = mkFraction(fmax(0, elapsed), [title[@"fadeIn"] doubleValue])
                         * mkFraction(remaining, [title[@"fadeOut"] doubleValue]);
            if (alpha <= 0) continue;
            if (alpha < 1) {
                titleImg = [titleImg imageByApplyingFilter:@"CIColorMatrix" withInputParameters:@{
                    @"inputAVector": [CIVector vectorWithX:0 Y:0 Z:0 W:alpha]
                }];
            }
            canvas = [titleImg imageByCompositingOverImage:canvas];
        }

        CVPixelBufferRef output = self->context ? [request.renderContext newPixelBuffer] : NULL;
        if (!output) {
            [request finishWithError:[NSError errorWithDomain:@"MediaKie.Metal" code:1 userInfo:nil]];
            return;
        }
        [self->context render:canvas toCVPixelBuffer:output];
        atomic_store(&lastGpuFrameMs, (CFAbsoluteTimeGetCurrent() - t0) * 1000.0);
        if (key == atomic_load(&self->epoch)) [request finishWithComposedVideoFrame:output];
        else [request finishCancelledRequest];
        CVPixelBufferRelease(output);
    }});
}
@end

static CMTime mkTime(double sec) { return CMTimeMakeWithSeconds(sec, 60000); }

// A pool lane may be reused after its previous segment ends. For video cuts,
// alternate A/B lanes so consecutive clips never force a single VTDecompressionSession
// to switch formats right on a cut boundary (which can freeze or drop Clip 2 frames).
static AVMutableCompositionTrack *lane(AVMutableComposition *q, NSMutableArray *pool, AVMediaType kind, CMTime offset, AVMutableCompositionTrack *avoid) {
    AVMutableCompositionTrack *fallback = nil;
    for (AVMutableCompositionTrack *track in pool) {
        if (CMTimeCompare(CMTimeRangeGetEnd(track.timeRange), offset) <= 0) {
            if (!avoid || track != avoid) return track;
            if (!fallback) fallback = track;
        }
    }
    if (pool.count < 8) {
        AVMutableCompositionTrack *track = [q addMutableTrackWithMediaType:kind preferredTrackID:kCMPersistentTrackID_Invalid];
        if (track) {
            [pool addObject:track];
            return track;
        }
    }
    return fallback;
}

// Keep the lane mapping and live visual state with the player item. Updating
// gains, styles, or titles never reopens media or replaces the player.
static char mixRows;
static char liveStateKey;

BOOL mkUpdateStyles(AVPlayerItem *item, NSArray *styles, NSArray *titles) {
    MKLiveState *state = objc_getAssociatedObject(item, &liveStateKey);
    if (!state) return NO;
    [state updateStyles:styles titles:titles];
    return YES;
}

BOOL mkApplyGains(AVPlayerItem *item, NSArray *gains) {
    NSArray *rows = objc_getAssociatedObject(item, &mixRows);
    if (!rows) return NO;
    NSMutableDictionary *params = [NSMutableDictionary dictionary];
    for (NSDictionary *row in rows) {
        AVCompositionTrack *track = row[@"track"];
        NSDictionary *clip = row[@"clip"], *s = clip[@"style"];
        CMTime offset = mkTime([clip[@"offset"] doubleValue]);
        double span = [clip[@"duration"] doubleValue];
        if (gains && [row[@"index"] unsignedIntegerValue] >= gains.count) return NO;
        AVMutableAudioMixInputParameters *p = params[@(track.trackID)];
        if (!p) {
            p = [AVMutableAudioMixInputParameters audioMixInputParametersWithTrack:track];
            params[@(track.trackID)] = p;
        }
        double in = fmax([s[@"fadeIn"] doubleValue], [s[@"incoming"] doubleValue]);
        double out = fmax([s[@"fadeOut"] doubleValue], [s[@"outgoing"] doubleValue]);
        float gain = gains ? [gains[[row[@"index"] unsignedIntegerValue]] floatValue] : [s[@"gain"] floatValue];
        if (in + out > span && in + out > 0) {
            double k = span / (in + out);
            in *= k;
            out *= k;
        }
        if (in > 0) [p setVolumeRampFromStartVolume:0 toEndVolume:gain timeRange:CMTimeRangeMake(offset, mkTime(in))];
        else [p setVolume:gain atTime:offset];
        if (out > 0) [p setVolumeRampFromStartVolume:gain toEndVolume:0 timeRange:CMTimeRangeMake(CMTimeAdd(offset, mkTime(span - out)), mkTime(out))];
    }
    if (params.count) {
        AVMutableAudioMix *audioMix = [AVMutableAudioMix audioMix];
        audioMix.inputParameters = params.allValues;
        item.audioMix = audioMix;
    }
    return YES;
}

static void resolveRationalFps(double rawFps, int reqNum, int reqDen, int *outNum, int *outDen) {
    if (reqNum > 0 && reqDen > 0) { *outNum = reqNum; *outDen = reqDen; return; }
    if (fabs(rawFps - 23.976) < 0.02) { *outNum = 24000; *outDen = 1001; return; }
    if (fabs(rawFps - 29.97) < 0.02) { *outNum = 30000; *outDen = 1001; return; }
    if (fabs(rawFps - 59.94) < 0.03) { *outNum = 60000; *outDen = 1001; return; }
    int rounded = (int)llround(rawFps);
    if (rounded <= 0) rounded = 24;
    *outNum = rounded;
    *outDen = 1;
}

AVPlayerItem *mkMixedItemWithConfig(NSArray *clips, NSArray *titles, double pictureDuration, double defaultFps, int reqFpsNum, int reqFpsDen, NSString *defaultRatio, NSString *quality) {
    if (!MTLCreateSystemDefaultDevice()) return nil;
    AVMutableComposition *q = [AVMutableComposition composition];
    NSMutableArray *videos = [NSMutableArray array], *audios = [NSMutableArray array];
    NSMutableDictionary *sources = [NSMutableDictionary dictionary];
    NSMutableArray *rows = [NSMutableArray array];
    NSMutableArray *layers = [NSMutableArray array];
    NSMutableArray *initialStyles = [NSMutableArray arrayWithCapacity:clips.count];
    for (NSDictionary *clip in clips) {
        [initialStyles addObject:(clip[@"style"] ?: @{})];
    }

    // Preserve original index before sorting by offset.
    NSMutableArray *indexed = [NSMutableArray arrayWithCapacity:clips.count];
    for (NSUInteger i = 0; i < clips.count; i++) {
        NSMutableDictionary *entry = [clips[i] mutableCopy];
        entry[@"index"] = @(i);
        [indexed addObject:entry];
    }
    NSArray *byTime = [indexed sortedArrayUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"offset" ascending:YES]]];

    double maxVisualEnd = pictureDuration;
    AVMutableCompositionTrack *lastVideoTrack = nil;
    for (NSDictionary *clip in byTime) {
        NSString *file = clip[@"file"];
        NSDictionary *s = clip[@"style"];
        CMTime offset = mkTime([clip[@"offset"] doubleValue]);
        double span = [clip[@"duration"] doubleValue], rate = [s[@"rate"] doubleValue];
        if (rate <= 0) rate = 1.0;

        if ([s[@"image"] boolValue]) {
            maxVisualEnd = fmax(maxVisualEnd, [clip[@"offset"] doubleValue] + span);
            [layers addObject:[clip mutableCopy]];
            continue;
        }

        AVURLAsset *asset = sources[file];
        if (!asset) {
            asset = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:file] options:@{AVURLAssetPreferPreciseDurationAndTimingKey: @YES}];
            sources[file] = asset;
        }
        CMTimeRange range = CMTimeRangeMake(mkTime([clip[@"start"] doubleValue]), mkTime(span * rate));
        if (![s[@"audio"] boolValue]) {
            AVAssetTrack *src = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
            if (!src) return nil;
            CMTimeRange vRange = CMTimeRangeGetIntersection(range, src.timeRange);
            if (CMTIMERANGE_IS_EMPTY(vRange) || CMTimeGetSeconds(vRange.duration) <= 0.001) return nil;
            CMTimeRange vInserted = CMTimeRangeMake(offset, vRange.duration);
            AVMutableCompositionTrack *track = lane(q, videos, AVMediaTypeVideo, offset, lastVideoTrack);
            if (!track || ![track insertTimeRange:vRange ofTrack:src atTime:offset error:NULL]) return nil;
            if (rate != 1) {
                [track scaleTimeRange:vInserted toDuration:mkTime(span)];
            } else {
                // If the source MP4 video track is 1-2 frames shorter than the rounded clip span,
                // hold the final decoded frame across the tiny tail so scrubbing across the cut
                // never flashes a 1-frame black gap.
                CMTime targetDur = mkTime(span);
                CMTime deficit = CMTimeSubtract(targetDur, vRange.duration);
                double deficitSec = CMTimeGetSeconds(deficit);
                if (deficitSec > 0.001 && deficitSec < 0.25) {
                    CMTime sliceDur = CMTimeMinimum(vRange.duration, mkTime(1.0 / 30.0));
                    CMTime tailStart = CMTimeSubtract(CMTimeRangeGetEnd(vRange), sliceDur);
                    CMTime tailInsertAt = CMTimeAdd(offset, vRange.duration);
                    if (CMTimeGetSeconds(sliceDur) > 0.001 &&
                        [track insertTimeRange:CMTimeRangeMake(tailStart, sliceDur) ofTrack:src atTime:tailInsertAt error:NULL]) {
                        [track scaleTimeRange:CMTimeRangeMake(tailInsertAt, sliceDur) toDuration:deficit];
                    }
                }
            }
            lastVideoTrack = track;
            NSMutableDictionary *entry = [clip mutableCopy];
            entry[@"track"] = @(track.trackID);
            if (!CGAffineTransformIsIdentity(src.preferredTransform)) {
                CGAffineTransform pt = src.preferredTransform;
                entry[@"preferredTransform"] = [NSValue valueWithBytes:&pt objCType:@encode(CGAffineTransform)];
            }
            maxVisualEnd = fmax(maxVisualEnd, [clip[@"offset"] doubleValue] + span);
            [layers addObject:entry];
        }
        if (![clip[@"audible"] boolValue]) continue;
        NSString *audioFile = clip[@"audioFile"];
        if ([audioFile isKindOfClass:NSString.class]) {
            if (!sources[audioFile]) sources[audioFile] = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:audioFile] options:nil];
            asset = sources[audioFile];
            range = CMTimeRangeMake(kCMTimeZero, mkTime(span));
            rate = 1;
        }
        AVAssetTrack *src = [asset tracksWithMediaType:AVMediaTypeAudio].firstObject;
        if (!src) { if ([s[@"audio"] boolValue] || [audioFile isKindOfClass:NSString.class]) return nil; continue; }
        CMTimeRange aRange = CMTimeRangeGetIntersection(range, src.timeRange);
        if (CMTIMERANGE_IS_EMPTY(aRange) || CMTimeGetSeconds(aRange.duration) <= 0.001) continue;
        CMTimeRange aInserted = CMTimeRangeMake(offset, aRange.duration);
        AVMutableCompositionTrack *track = lane(q, audios, AVMediaTypeAudio, offset, nil);
        if (!track || ![track insertTimeRange:aRange ofTrack:src atTime:offset error:NULL]) return nil;
        if (rate != 1) [track scaleTimeRange:aInserted toDuration:mkTime(span)];
        [rows addObject:@{@"track": track, @"clip": clip, @"index": clip[@"index"]}];
    }

    for (NSDictionary *title in titles) {
        maxVisualEnd = fmax(maxVisualEnd, [title[@"offset"] doubleValue] + [title[@"duration"] doubleValue]);
    }

    NSDictionary *config = clips.firstObject[@"style"];
    BOOL hasVisual = layers.count > 0 || titles.count > 0;
    if (!hasVisual && (![config[@"guide"] boolValue] || !rows.count)) return nil;

    // Ensure composition duration covers trailing still images, gaps, or titles.
    if (hasVisual && maxVisualEnd > CMTimeGetSeconds(q.duration) + 0.0001) {
        AVMutableCompositionTrack *padTrack = videos.firstObject
            ?: [q addMutableTrackWithMediaType:AVMediaTypeVideo preferredTrackID:kCMPersistentTrackID_Invalid];
        if (padTrack) {
            CMTime curEnd = CMTimeRangeGetEnd(padTrack.timeRange);
            CMTime targetEnd = mkTime(maxVisualEnd);
            if (CMTimeCompare(targetEnd, curEnd) > 0) {
                [padTrack insertEmptyTimeRange:CMTimeRangeMake(curEnd, CMTimeSubtract(targetEnd, curEnd))];
            }
        }
    }

    AVPlayerItem *item = [AVPlayerItem playerItemWithAsset:[q copy]];
    objc_setAssociatedObject(item, &mixRows, rows, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    MKLiveState *liveState = [[MKLiveState alloc] initWithStyles:initialStyles titles:titles ?: @[]];
    objc_setAssociatedObject(item, &liveStateKey, liveState, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    if (!mkApplyGains(item, nil)) return nil;
    if (!hasVisual) return item;

    double rawFps = [config[@"fps"] doubleValue] > 0 ? [config[@"fps"] doubleValue] : (defaultFps > 0 ? defaultFps : 24.0);
    int fpsNum = 24, fpsDen = 1;
    resolveRationalFps(rawFps, reqFpsNum, reqFpsDen, &fpsNum, &fpsDen);
    NSString *ratio = [config[@"ratio"] isKindOfClass:NSString.class] ? config[@"ratio"] : (defaultRatio ?: @"16:9");

    MKInstruction *inst = [MKInstruction new];
    inst.timeRange = CMTimeRangeMake(kCMTimeZero, q.duration);
    inst.fpsNum = fpsNum;
    inst.fpsDen = fpsDen;
    inst.liveState = liveState;
    inst.layers = [layers sortedArrayUsingDescriptors:@[
        [NSSortDescriptor sortDescriptorWithKey:@"style.z" ascending:YES],
        [NSSortDescriptor sortDescriptorWithKey:@"offset" ascending:YES]
    ]];
    inst.requiredSourceTrackIDs = [videos valueForKey:@"trackID"];

    AVMutableVideoComposition *mix = [AVMutableVideoComposition videoComposition];
    mix.customVideoCompositorClass = MKCompositor.class;
    NSArray<NSString *> *parts = [ratio componentsSeparatedByString:@":"];
    double ar = parts.count == 2 ? parts[0].doubleValue / parts[1].doubleValue : 16.0 / 9.0;
    if (!isfinite(ar) || ar < 1.0 / 16.0 || ar > 16.0) ar = 16.0 / 9.0;
    double w = ar >= 1.0 ? 720.0 * ar : 720.0, h = ar >= 1.0 ? 720.0 : 720.0 / ar;
    double qScale = [quality isEqualToString:@"quarter"] ? 0.25 : [quality isEqualToString:@"half"] ? 0.5 : 1.0;
    double factor = fmin(1.0, 1920.0 / fmax(w, h)) * qScale;
    CGSize renderSize = CGSizeMake(fmax(2, 2 * llround(w * factor / 2.0)),
                                   fmax(2, 2 * llround(h * factor / 2.0)));
    NSUInteger tileCount = 0;
    for (NSDictionary *clip in layers) tileCount = MAX(tileCount, [clip[@"style"][@"guideTiles"] unsignedIntegerValue]);
    if (tileCount > 1) {
        NSUInteger cols = (NSUInteger)ceil(sqrt((double)tileCount)), rowCount = (tileCount + cols - 1) / cols;
        renderSize = CGSizeMake(2 * floor(renderSize.width / (2 * cols)) * cols,
                                2 * floor(renderSize.height / (2 * rowCount)) * rowCount);
    }
    mix.renderSize = renderSize;
    mix.frameDuration = CMTimeMake(fpsDen, fpsNum);
    mix.instructions = @[inst];
    item.videoComposition = mix;
    return item;
}

AVPlayerItem *mkMixedItemWithTitles(NSArray *clips, NSArray *titles, double pictureDuration, int defaultFps, NSString *defaultRatio) {
    return mkMixedItemWithConfig(clips, titles, pictureDuration, (double)defaultFps, 0, 0, defaultRatio, @"full");
}

AVPlayerItem *mkMixedItem(NSArray *clips) {
    return mkMixedItemWithConfig(clips, nil, 0, 24.0, 0, 0, @"16:9", @"full");
}
