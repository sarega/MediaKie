// Send input only to a test WKWebView. Never post events to other apps or the OS.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static WKWebView *editor;
static NSWindow *testWindow;
static NSString *checks;

@interface KeyHarness : NSObject <WKNavigationDelegate, WKScriptMessageHandler>
@end
@implementation KeyHarness
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)nav {
    if (![view.URL.host isEqualToString:@"127.0.0.1"]) exit(5);
    [view evaluateJavaScript:checks completionHandler:^(id value, NSError *error) {
        if (error) {
            fprintf(stderr, "WebKit setup failed: %s\n", error.description.UTF8String);
            exit(6);
        }
    }];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)event {
    if (!event.frameInfo.mainFrame || ![event.frameInfo.request.URL.host isEqualToString:@"127.0.0.1"]) exit(9);
    NSString *type = event.body;
    if ([type hasPrefix:@"STEP "]) {
        fprintf(stderr, "%s\n", type.UTF8String);
        return;
    }
    if ([type hasPrefix:@"PASS"] || [type hasPrefix:@"FAIL"]) {
        printf("%s\n", type.UTF8String);
        exit([type hasPrefix:@"PASS"] ? 0 : 1);
    }
    if ([type hasPrefix:@"Click "] || [type hasPrefix:@"RightClick "]) {
        NSArray *values = [type componentsSeparatedByString:@" "];
        if (values.count != 3) exit(7);
        NSPoint point = NSMakePoint([values[1] doubleValue], [values[2] doubleValue]);
        if (!NSPointInRect(point, editor.bounds)) exit(8);
        if (!editor.flipped) point.y = NSHeight(editor.bounds) - point.y;
        BOOL right = [type hasPrefix:@"RightClick "];
        for (int i = 0; i < 2; i++) {
            NSEventType mouseType = right ? (i ? NSEventTypeRightMouseUp : NSEventTypeRightMouseDown)
                                          : (i ? NSEventTypeLeftMouseUp : NSEventTypeLeftMouseDown);
            NSEvent *event = [NSEvent mouseEventWithType:mouseType location:[editor convertPoint:point toView:nil]
                modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:testWindow.windowNumber
                context:nil eventNumber:i+1 clickCount:1 pressure:i ? 0 : 1];
            if (right) {
                if (i) [editor rightMouseUp:event]; else [editor rightMouseDown:event];
            } else {
                if (i) [editor mouseUp:event]; else [editor mouseDown:event];
            }
        }
        return;
    }
    BOOL forward = [type isEqualToString:@"Delete"];
    if (!forward && ![type isEqualToString:@"Backspace"]) exit(7);
    NSString *characters = forward ? @"\uF728" : [NSString stringWithFormat:@"%c", 0x7f];
    for (int i = 0; i < 2; i++) {
        NSEvent *key = [NSEvent keyEventWithType:i ? NSEventTypeKeyUp : NSEventTypeKeyDown
            location:NSZeroPoint modifierFlags:forward ? NSEventModifierFlagFunction : 0
            timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:testWindow.windowNumber context:nil
            characters:characters charactersIgnoringModifiers:characters isARepeat:NO keyCode:forward ? 117 : 51];
        if (i) [editor keyUp:key];
        else [editor keyDown:key];
    }
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 2) return 3;
        NSData *data = [NSFileHandle.fileHandleWithStandardInput readDataToEndOfFile];
        NSURL *url = [NSURL URLWithString:[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]];
        if (![url.host isEqualToString:@"127.0.0.1"]) return 5;
        checks = [NSString stringWithContentsOfFile:[NSString stringWithUTF8String:argv[1]]
            encoding:NSUTF8StringEncoding error:nil];
        if (!checks) return 4;
        [NSApplication sharedApplication];
        BOOL playback = getenv("MK_WEBKIT_ANIMATION") != NULL;
        [NSApp setActivationPolicy:playback ? NSApplicationActivationPolicyAccessory : NSApplicationActivationPolicyProhibited];
        [NSApp finishLaunching];
        KeyHarness *fixture = [KeyHarness new];
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        // The harness never shows a window. Keep its JavaScript timers running
        // while switching from a playing source to an empty Shooting timeline.
        if (@available(macOS 14.0, *)) {
            config.preferences.inactiveSchedulingPolicy = WKInactiveSchedulingPolicyNone;
        }
        [config.userContentController addScriptMessageHandler:fixture name:@"qa"];
        testWindow = [[NSWindow alloc] initWithContentRect:NSMakeRect(-8000, -8000, 1440, 900)
            styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        editor = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 1440, 900) configuration:config];
        editor.navigationDelegate = fixture;
        testWindow.contentView = editor;
        // A hidden or entirely offscreen WKWebView suspends animation frames.
        // The opt-in playback test uses a temporary, non-key preview window.
        if (playback) {
            [testWindow setContentSize:NSMakeSize(1050,700)];
            [testWindow center];
            [testWindow orderFrontRegardless];
        }
        [testWindow makeFirstResponder:editor];
        [editor loadRequest:[NSURLRequest requestWithURL:url]];
        [NSApp run];
    }
}
