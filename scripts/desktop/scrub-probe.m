// Exercise the production AppKit monitor offscreen. Both the native player
// and the temporary scrub layer must show the binary label in the pixels.
#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <QuartzCore/QuartzCore.h>

extern double mk_monitor(void *, const char *, double *, int *, uint8_t *, size_t);
extern const char *mk_last_error(void);

static NSView *host;
static double pts, fps = 30, width = 1920;
static int label[4];
static BOOL cached, cuts, vfr, fractional;
static NSMutableArray *results;

static double now(void) { return CACurrentMediaTime(); }
static void pump(double until) {
    do { @autoreleasepool {
        [NSRunLoop.currentRunLoop runMode:NSDefaultRunLoopMode
            beforeDate:[NSDate dateWithTimeIntervalSinceNow:.001]];
    }} while (now() < until);
}
static void check(BOOL ok, NSString *what) {
    if (ok) return;
    fprintf(stderr, "%s (label %d, pts %.5f, cached %d)\n", what.UTF8String, label[0], pts, cached);
    exit(1);
}

// Read the top-left marker from the smaller image in actual layer contents.
// Production never maps a pixel buffer or copies a frame to JavaScript.
static int layerLabel(CGImageRef image) {
    uint8_t pixels[12 * 64 * 4] = {0};
    CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx = CGBitmapContextCreate(pixels, 64, 12, 8, 64 * 4, rgb, kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(rgb);
    double height = width * 9 / 16;
    CGContextTranslateCTM(ctx, 0, height / 10);
    CGContextScaleCTM(ctx, 1, -1);
    CGContextDrawImage(ctx, CGRectMake(0, 0, width / 10, height / 10), image);
    CGContextRelease(ctx);
    int result = 0;
    for (int bit = 0; bit < 10; bit++) {
        int x = (50 + 48 * bit) / 10;
        if (pixels[(5 * 64 + x) * 4 + 1] > 180) result |= 1 << bit;
    }
    return result;
}

static double command(NSDictionary *message) {
    pts = -1;
    label[0] = -1;
    NSData *data = [NSJSONSerialization dataWithJSONObject:message options:0 error:NULL];
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    double clock = mk_monitor((__bridge void *)host, json.UTF8String, &pts, label, NULL, 0);
    check(clock != -3, [NSString stringWithUTF8String:mk_last_error()]);
    CALayer *layer = host.subviews.lastObject.layer.sublayers.lastObject;
    cached = layer.contents && ![layer isKindOfClass:AVPlayerLayer.class];
    if (pts >= 0 && cached) label[0] = layerLabel((__bridge CGImageRef)layer.contents);
    return clock;
}
static void move(int frame, BOOL drag) {
    command(@{@"op":@"seek", @"time":@(frame / fps), @"scrubbing":@(drag)});
}
static void observe(void) {
    pump(now() + .001);
    command(@{@"op":@"status", @"fixture":@YES});
}
static int source(int frame) {
    if (cuts) return frame + (frame < 120 ? 45 : 90);
    if (fractional) return frame % 240;
    return vfr && frame % 5 == 2 ? frame - 1 : frame;
}
static double settle(int frame) {
    double start = now();
    move(frame, NO);
    do {
        observe();
        if (!cached && pts >= 0 && label[0] == source(frame)) return (now() - start) * 1000;
    } while (now() - start < 4);
    check(NO, [NSString stringWithFormat:@"Failed exact release at frame %d", frame]);
    return -1;
}
static void measure(int start, int step, int hz, int count, BOOL turnaround) {
    if (!turnaround || step > 0) settle(start);
    pump(now() + .06);
    double began = now(), lastSeen = began, worst = 0;
    int last = start, seen = 0, hits = 0;
    for (int i = 1; i <= count; ++i) @autoreleasepool {
        int target = start + i * step;
        move(target, YES);
        do {
            observe();
            if (pts < 0 || label[0] < 0) continue;
            int shown = (int)llround(pts * fps);
            check(source(shown) == label[0], @"Scrub pixels do not match the sample time");
            if (shown == last) continue;
            // The forward leg of a continuous UHD drag can still be catching
            // up as the pointer turns. Only score samples within this leg.
            if (turnaround && step < 0 && !seen && shown < target) continue;
            check((shown - last) * step > 0, @"Scrub went in the wrong direction");
            last = shown;
            seen++;
            if (cached) hits++;
            worst = fmax(worst, now() - lastSeen);
            lastSeen = now();
        } while (now() < began + i / (double)hz);
    }
    worst = fmax(worst, now() - lastSeen);
    BOOL holding = turnaround && step > 0;
    NSNumber *release = holding ? nil : @(lround(settle(start + count * step)));
    NSDictionary *row = @{@"step":@(step), @"hz":@(hz), @"requests":@(count), @"frames":@(seen),
        @"cached":@(hits), @"maxGapMs":@(lround(worst * 1000)), @"releaseMs":release ?: NSNull.null,
        @"start":@(start), @"continuousDrag":@(turnaround)};
    [results addObject:row];
    check(seen >= count / 3 && worst < .85, [NSString stringWithFormat:@"Scrub stalled %@", row]);
    if (step < 0) check(hits > 0, @"No frame was presented from the reverse cache");
}

// Let the pointer rest over a cached frame without releasing. AVPlayer
// must replace the temporary layer with the exact same full-quality frame.
static void checkStationaryDrag(void) {
    settle(60);
    for (int f = 61; f <= 75; f++) {
        move(f, YES);
        pump(now() + .033);
    }
    for (int f = 74; f >= 61; f--) {
        move(f, YES);
        observe();
        if (!cached) continue;
        check(label[0] == source(f), @"Incorrect turnaround sample");
        double start = now();
        do { observe(); } while ((cached || pts < 0) && now() - start < 3);
        check(!cached && label[0] == source(f), @"Stationary scrub did not restore the full frame");
        settle(f);
        return;
    }
    check(NO, @"No forward history for stationary scrub");
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 3) return 2;
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(-3000, -3000, 640, 360)
            styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        window.releasedWhenClosed = NO;
        host = window.contentView;
        host.wantsLayer = YES;
        [window orderBack:nil];
        NSString *file = [NSString stringWithUTF8String:argv[1]];
        NSString *mode = [NSString stringWithUTF8String:argv[2]];
        BOOL uhd = [mode isEqual:@"uhd"], mixed = [mode isEqual:@"mixed"];
        cuts = [mode isEqual:@"cuts"];
        vfr = [mode isEqual:@"vfr"];
        width = uhd ? 3840 : mixed ? 1280 : 1920;
        fractional = [mode isEqual:@"fractional"];
        int num = fractional ? 24000 : 30, den = fractional ? 1001 : 1;
        fps = fractional ? 23.976 : 30;
        results = [NSMutableArray array];
        NSMutableDictionary *clip = [@{@"file":file, @"url":@"/library/fixture.mp4", @"start":@0,
            @"duration":@12, @"offset":@0, @"audible":@NO, @"renderedPreview":@([mode isEqual:@"proxy"])} mutableCopy];
        if (mixed) clip[@"style"] = @{@"fps":@30, @"ratio":@"16:9", @"audio":@NO, @"image":@NO,
            @"gain":@0, @"rate":@1, @"z":@0, @"opacity":@1, @"scale":@1, @"exposure":@0.08,
            @"transition":@"none", @"outType":@"none", @"motion":@"none"};
        NSArray *clips = @[clip];
        if (fractional) {
            // Use the decimal timeline grid and rational source rate after
            // 110 s, where a fixed 0.1 ms alignment tolerance would miss.
            NSMutableArray *repeats = [NSMutableArray array];
            for (int i = 0; i < 12; i++) {
                clip[@"duration"] = @10.01;
                clip[@"offset"] = @(i * 10.01);
                [repeats addObject:[clip copy]];
            }
            clips = repeats;
        }
        if (cuts) {
            clip[@"start"] = @1.5;
            clip[@"duration"] = @4;
            NSMutableDictionary *second = [clip mutableCopy];
            second[@"start"] = @7;
            second[@"offset"] = @4;
            clips = @[clip, second];
        }
        command(@{@"op":@"open", @"clips":clips, @"fps":@(fps), @"fpsNum":@(num), @"fpsDen":@(den),
            @"ratio":@"16:9", @"inspect":@YES, @"lumaProbe":@YES});
        command(@{@"op":@"rect", @"viewport":@640, @"viewportHeight":@360, @"x":@0, @"y":@0, @"w":@640, @"h":@360});
        command(@{@"op":@"mute", @"muted":@YES});
        settle(30);
        if (uhd) {
            measure(330, -2, 60, 120, NO);
            measure(240, 1, 30, 90, YES);
            measure(330, -1, 30, 90, YES);
            measure(90, 2, 60, 120, YES);
            measure(330, -2, 60, 120, YES);
        } else if ([mode isEqual:@"direct"]) {
            measure(29, 1, 30, 90, NO);
            measure(119, -1, 30, 90, NO);
            measure(64, 2, 60, 120, NO);
            measure(304, -2, 60, 120, NO);
            measure(90, 2, 60, 120, YES);
            measure(330, -2, 60, 120, YES);
            checkStationaryDrag();
        } else {
            measure(fractional ? 11 * 240 + 165 : 165, -1, 30, 90, NO);
            if (cuts) { settle(120); settle(119); }
            if (vfr) settle(77);
        }

        // A play command can arrive before the last full-quality seek finishes.
        move(86, YES);
        move(64, YES);
        move(60, NO);
        command(@{@"op":@"play"});
        double began = now();
        do { observe(); } while ((pts < 61 / fps || cached) && now() - began < 4);
        check(!cached && pts >= 61 / fps && pts < 75 / fps, @"Play did not resume from the release");
        command(@{@"op":@"pause"});
        move(50, YES);
        command(@{@"op":@"close"});
        pump(now() + .1);
        check(!host.subviews.count, @"Scrub layer survived close");
        [window close];
        NSData *report = [NSJSONSerialization dataWithJSONObject:results options:0 error:NULL];
        puts([[[NSString alloc] initWithData:report encoding:NSUTF8StringEncoding] UTF8String]);
    }
    return 0;
}
