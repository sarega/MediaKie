#import <AppKit/AppKit.h>

// An additional, strictly local destination for large Finder selections.
// WKWebView continues to own the regular grid, bin and timeline drags.
static NSArray<NSString *> *MKSelectedPaths(NSArray<NSURL *> *urls) {
    NSMutableOrderedSet *paths = [NSMutableOrderedSet orderedSet];
    for (NSURL *url in urls) {
        if (!url.isFileURL) continue;
        NSString *path = url.filePathURL.path;
        if (path.isAbsolutePath) [paths addObject:path];
    }
    return paths.array;
}

static NSArray<NSString *> *MKFinderPaths(NSPasteboard *board) {
    NSArray *urls = [board readObjectsForClasses:@[NSURL.class]
                                         options:@{NSPasteboardURLReadingFileURLsOnlyKey:@YES}];
    return MKSelectedPaths(urls);
}

@interface MKMediaDrop : NSView
@property(nonatomic,copy) NSArray<NSString *> *paths;
@property(nonatomic) BOOL active;
@end

@implementation MKMediaDrop
- (instancetype)initWithFrame:(NSRect)rect {
    if ((self = [super initWithFrame:rect])) {
        [self registerForDraggedTypes:@[NSPasteboardTypeFileURL, NSFilenamesPboardType]];
        self.wantsLayer = YES;
        self.layer.cornerRadius = 12;
        self.layer.borderWidth = 2;
        self.active = NO;
    }
    return self;
}
- (void)setActive:(BOOL)active {
    _active = active;
    NSColor *accent = NSColor.systemPurpleColor;
    self.layer.borderColor = (active ? accent : NSColor.gridColor).CGColor;
    self.layer.backgroundColor = [accent colorWithAlphaComponent:active ? 0.3 : 0.08].CGColor;
}
- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
    self.active = !!(sender.draggingSourceOperationMask & NSDragOperationCopy);
    return self.active ? NSDragOperationCopy : NSDragOperationNone;
}
- (void)draggingExited:(id<NSDraggingInfo>)sender { self.active = NO; }
- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
    self.active = NO;
    if (NSApp.modalWindow != self.window) return NO;
    self.paths = MKFinderPaths(sender.draggingPasteboard);
    if (!self.paths.count) return NO;
    // Complete the system drop before dismissing the receiving window.
    dispatch_async(dispatch_get_main_queue(), ^{
        if (NSApp.modalWindow == self.window) [NSApp stopModalWithCode:NSModalResponseOK];
    });
    return YES;
}
@end

char *mk_pool_import(const char *labelsJSON) {
    if (![NSThread isMainThread] || NSApp.modalWindow) return NULL;
    @autoreleasepool {
        NSData *data = [NSData dataWithBytes:labelsJSON length:strlen(labelsJSON)];
        NSArray *labels = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        if (labels.count != 7) return NULL;
        NSAlert *alert = [NSAlert new];
        alert.messageText = labels[6];
        alert.informativeText = labels[1];
        [alert addButtonWithTitle:labels[2]];
        [alert addButtonWithTitle:labels[3]];
        [alert addButtonWithTitle:labels[4]].keyEquivalent = @"\e";
        MKMediaDrop *zone = [[MKMediaDrop alloc] initWithFrame:NSMakeRect(0,0,380,130)];
        NSTextField *caption = [NSTextField labelWithString:labels[0]];
        caption.frame = NSMakeRect(8,50,364,26);
        caption.alignment = NSTextAlignmentCenter;
        caption.font = [NSFont boldSystemFontOfSize:14];
        [zone addSubview:caption];
        alert.accessoryView = zone;
        alert.window.level = NSFloatingWindowLevel;
        NSModalResponse response = [alert runModal];
        NSArray *paths = zone.paths;
        if (response == NSAlertFirstButtonReturn) {
            NSOpenPanel *picker = NSOpenPanel.openPanel;
            picker.allowsMultipleSelection = YES;
            picker.canChooseDirectories = YES;
            picker.canChooseFiles = YES;
            picker.resolvesAliases = NO;
            if (picker.runModal == NSModalResponseOK) paths = MKSelectedPaths(picker.URLs);
        } else if (response == NSAlertSecondButtonReturn) {
            // Never inspect the general clipboard without this explicit action.
            paths = MKFinderPaths(NSPasteboard.generalPasteboard);
            if (!paths.count) {
                NSAlert *empty = [NSAlert new];
                empty.messageText = labels[5];
                [empty runModal];
            }
        }
        if (!paths.count) return NULL;
        NSData *json = [NSJSONSerialization dataWithJSONObject:paths options:0 error:nil];
        NSString *value = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        return value ? strdup(value.UTF8String) : NULL;
    }
}
void mk_pool_import_free(char *value) { free(value); }
