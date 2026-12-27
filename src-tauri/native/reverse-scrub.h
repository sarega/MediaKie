#import <AVFoundation/AVFoundation.h>

// One paused drag on one immutable picture recipe. Main-thread API.
// A miss always falls back to the monitor's ordinary AVPlayer seek.
@interface MKReverseScrub : NSObject
- (instancetype)initWithItem:(AVPlayerItem *)item fps:(double)fps origin:(double)origin;
- (id)imageAt:(double)time previous:(double)previous pts:(double *)pts;
- (void)remember:(AVPlayerItemVideoOutput *)output itemTime:(CMTime)itemTime target:(double)time;
// True only when a large reverse decode is competing with AVPlayer.
@property(nonatomic, readonly) BOOL readingReverse;
- (void)cancel;
@end
