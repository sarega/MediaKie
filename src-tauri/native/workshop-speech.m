#import <Foundation/Foundation.h>
#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>

// At most one live direction. Only the main thread owns the session. The audio
// callback hands buffers directly to Speech, never to a file or the webview.
API_AVAILABLE(macos(10.15))
@interface MKDirection : NSObject
@property(nonatomic, copy) NSString *token, *state, *transcript, *issue;
@property(nonatomic) BOOL network, tapped;
@property(nonatomic) NSTimeInterval heartbeat;
@property(nonatomic, strong) AVAudioEngine *engine;
@property(nonatomic, strong) SFSpeechRecognizer *speech;
@property(nonatomic, strong) SFSpeechAudioBufferRecognitionRequest *request;
@property(nonatomic, strong) SFSpeechRecognitionTask *task;
- (void)discard;
- (void)stop;
- (void)begin;
@end

static MKDirection *active API_AVAILABLE(macos(10.15));

static void later(double seconds, void (^block)(void)) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(seconds * NSEC_PER_SEC)),
                   dispatch_get_main_queue(), block);
}

@implementation MKDirection
- (BOOL)is:(NSString *)phase {
    return active == self && [self.state isEqualToString:phase];
}
- (void)disconnect {
    if (self.tapped) {
        self.tapped = NO;
        @try { [self.engine.inputNode removeTapOnBus:0]; } @catch (NSException *error) {}
    }
    [self.engine stop];
    self.engine = nil;
}
- (void)discard {
    [self disconnect];
    [self.task cancel];
    self.task = nil;
    self.request = nil;
    self.speech = nil;
    self.transcript = nil;
    if (active == self) active = nil;
}
- (void)finish:(NSString *)issue {
    if (active != self || [self is:@"ready"]) return;
    self.state = @"ready";
    self.issue = issue;
    [self disconnect];
    [self.task cancel];
    self.task = nil;
    self.request = nil;
    self.speech = nil;
    __weak MKDirection *weak = self;
    later(10, ^{ [weak discard]; });
}
- (void)stop {
    if ([self is:@"permission"]) {
        [self finish:@"cancelled"];
    } else if ([self is:@"listening"]) {
        self.state = @"finishing";
        [self disconnect];
        [self.request endAudio];
        __weak MKDirection *weak = self;
        later(4, ^{
            MKDirection *session = weak;
            if ([session is:@"finishing"]) [session finish:session.transcript.length ? nil : @"empty"];
        });
    }
}
- (void)watch {
    if (![self is:@"listening"] && ![self is:@"permission"]) return;
    if (NSProcessInfo.processInfo.systemUptime - self.heartbeat > 4.0) {
        [self discard];
        return;
    }
    __weak MKDirection *weak = self;
    later(1, ^{ [weak watch]; });
}
- (void)listen {
    if (![self is:@"permission"]) return;
    if (!self.speech.available) { [self finish:@"unavailable"]; return; }
    @try {
        AVAudioEngine *engine = [[AVAudioEngine alloc] init];
        self.engine = engine;
        AVAudioInputNode *input = engine.inputNode;
        AVAudioFormat *format = [input outputFormatForBus:0];
        if (!format.channelCount || !format.sampleRate) { [self finish:@"input"]; return; }
        SFSpeechAudioBufferRecognitionRequest *request = [[SFSpeechAudioBufferRecognitionRequest alloc] init];
        request.shouldReportPartialResults = YES;
        request.taskHint = SFSpeechRecognitionTaskHintDictation;
        if (@available(macOS 10.15, *)) {
            request.requiresOnDeviceRecognition = !self.network;
        } else if (!self.network) { [self finish:@"offline"]; return; }
        self.request = request;
        [input installTapOnBus:0 bufferSize:1024 format:format block:^(AVAudioPCMBuffer *buffer, AVAudioTime *time) {
            (void)time;
            [request appendAudioPCMBuffer:buffer];
        }];
        self.tapped = YES;
        __weak MKDirection *weak = self;
        self.state = @"listening";
        self.task = [self.speech recognitionTaskWithRequest:request resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                MKDirection *session = weak;
                if (![session is:@"listening"] && ![session is:@"finishing"]) return;
                NSString *words = result.bestTranscription.formattedString;
                if (words.length) session.transcript = words;
                if (result.final || error) {
                    [session finish:session.transcript.length ? nil : (error ? @"unavailable" : @"empty")];
                }
            });
        }];
        [engine prepare];
        NSError *error = nil;
        if (!self.task || ![engine startAndReturnError:&error]) { [self finish:@"input"]; return; }
        later(40, ^{ [weak stop]; });
    } @catch (NSException *error) {
        [self finish:@"input"];
    }
}
- (void)begin {
    self.state = @"permission";
    self.heartbeat = NSProcessInfo.processInfo.systemUptime;
    [self watch];
    if (!self.speech) { [self finish:@"language"]; return; }
    if (!self.network) {
        if (@available(macOS 10.15, *)) {
            if (!self.speech.supportsOnDeviceRecognition) { [self finish:@"offline"]; return; }
        } else { [self finish:@"offline"]; return; }
    }
    __weak MKDirection *weak = self;
    later(60, ^{ if ([weak is:@"permission"]) [weak finish:@"cancelled"]; });
    [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus auth) {
        dispatch_async(dispatch_get_main_queue(), ^{
            MKDirection *session = weak;
            if (![session is:@"permission"]) return;
            if (auth != SFSpeechRecognizerAuthorizationStatusAuthorized) { [session finish:@"speechDenied"]; return; }
            [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (![weak is:@"permission"]) return;
                    if (granted) [weak listen];
                    else [weak finish:@"micDenied"];
                });
            }];
        });
    }];
}
@end

API_AVAILABLE(macos(10.15))
static NSDictionary *handleVoice(NSString *op, NSString *token, NSString *locale, BOOL network) {
    if ([op isEqualToString:@"probe"]) {
        // Deliberately no device enumeration, recognizer creation or consent dialog.
        return @{@"state": @"idle", @"busy": @(active != nil)};
    }
    if ([op isEqualToString:@"start"]) {
        [active discard];
        active = [MKDirection new];
        active.token = token;
        active.network = network;
        active.speech = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:locale]];
        [active begin];
    } else if (![active.token isEqualToString:token]) {
        return @{@"state": @"ready", @"issue": @"cancelled"};
    } else if ([op isEqualToString:@"cancel"]) {
        [active discard];
        return @{@"state": @"idle"};
    } else if ([op isEqualToString:@"stop"]) {
        [active stop];
    }
    active.heartbeat = NSProcessInfo.processInfo.systemUptime;
    return @{@"state": active.state ?: @"ready", @"text": active.transcript ?: @"", @"issue": active.issue ?: @""};
}

char *mk_workshop_voice(const char *op, const char *token, const char *locale, int network) {
    __block char *output = NULL;
    void (^perform)(void) = ^{
        @autoreleasepool {
            @try {
                NSDictionary *response;
                if (@available(macOS 10.15, *)) {
                    response = handleVoice(@(op), @(token), @(locale), network != 0);
                } else {
                    response = @{@"state": @"ready", @"issue": @"unavailable"};
                }
                NSData *data = [NSJSONSerialization dataWithJSONObject:response options:0 error:nil];
                if (data) output = strdup([[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] UTF8String]);
            } @catch (NSException *error) {
                if (@available(macOS 10.15, *)) [active discard];
            }
        }
    };
    if (NSThread.isMainThread) perform();
    else dispatch_sync(dispatch_get_main_queue(), perform);
    return output;
}

void mk_workshop_voice_free(char *result) { free(result); }
