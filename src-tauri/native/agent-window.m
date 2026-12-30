#import <AppKit/AppKit.h>

// Called by Tauri on AppKit's main thread, before the first show. Even when
// the user prefers tabs system-wide, the assistant needs its own window. It
// can accompany a full-screen Studio without following unrelated Spaces.
int mk_agent_window_configure(void *native) {
    NSWindow *window = (__bridge NSWindow *)native;
    if (!window || ![NSThread isMainThread]) return 0;
    window.tabbingMode = NSWindowTabbingModeDisallowed;
    NSWindowCollectionBehavior behavior = window.collectionBehavior;
    behavior &= ~(NSWindowCollectionBehaviorFullScreenPrimary |
                  NSWindowCollectionBehaviorFullScreenNone |
                  NSWindowCollectionBehaviorCanJoinAllSpaces);
    window.collectionBehavior = behavior | NSWindowCollectionBehaviorFullScreenAuxiliary |
        NSWindowCollectionBehaviorMoveToActiveSpace;
    return window.tabbingMode == NSWindowTabbingModeDisallowed &&
        (window.collectionBehavior & NSWindowCollectionBehaviorFullScreenAuxiliary) != 0;
}
