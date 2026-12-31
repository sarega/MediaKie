#import "automation.h"
#import <AVFoundation/AVFoundation.h>
#import <stdatomic.h>
#import <math.h>

// The source node renders at 48 kHz. Convert its host presentation timestamp
// into item time so buffering, play/pause and seeks use the video clock.
// Prepared off the render thread and immutable for the lifetime of a mix.
typedef struct { int count; double time[100]; float value[100]; MKEasing easing[100]; } Curve;
static BOOL loadCurve(Curve *curve,NSArray *keys,double low,double high){
    if(!keys)return YES;
    if(![keys isKindOfClass:NSArray.class]||keys.count>100)return NO;
    for(NSDictionary *key in keys){
        if(![key isKindOfClass:NSDictionary.class]||![key[@"time"] isKindOfClass:NSNumber.class]||![key[@"value"] isKindOfClass:NSNumber.class])return NO;
        double t=[key[@"time"] doubleValue]*48000,v=[key[@"value"] doubleValue];
        int i=curve->count;
        if(!isfinite(t)||t<0||(i&&t<=curve->time[i-1])||!isfinite(v)||v<low||v>high)return NO;
        if(!mkReadEasing(key[@"curve"],&curve->easing[i]))return NO;
        curve->time[i]=t;curve->value[i]=v;curve->count++;
    }
    return YES;
}
static inline float curveAt(const Curve *c,int64_t t,float fallback){
    if(!c->count)return fallback;
    int lo=0,hi=c->count-1;
    if(t<=c->time[0])return c->value[0];
    if(t>=c->time[hi])return c->value[hi];
    while(hi-lo>1){
        int mid=(lo+hi)/2;
        if(t<c->time[mid])hi=mid;else lo=mid;
    }
    return c->value[lo]+(c->value[hi]-c->value[lo])*mkEase(c->easing[lo],(t-c->time[lo])/(c->time[hi]-c->time[lo]));
}
// One row per V1..V9, B1..B2, A1..A16, V10..V32. Allocate scratch buffers on open,
// never in the audio callback. Track peaks are after pan, before bus ducking.
enum { MKStrips=32+2+16 };
_Static_assert(MKStrips<=64,"Meter mask is 64 bits");
static _Atomic float stripPeak[MKStrips];
static _Atomic bool measureStrips;
void mkReadStrips(bool enabled,float *levels,size_t capacity){
    measureStrips=enabled;
    if(levels)for(size_t i=0;i<MKStrips && i<capacity;i++)levels[i]=atomic_exchange(&stripPeak[i],0);
}
typedef struct { int64_t at,count; bool outgoing,power; } AudioRamp;
static inline float rampAt(AudioRamp r,int64_t t){
    float x=fminf(1,fmaxf(0,(float)(t-r.at)/r.count));
    if(r.outgoing)x=1-x;
    return r.power?sinf((float)M_PI_2*x):x;
}
typedef struct {
    Curve volume,pan;
    AudioRamp ramps[2];
    unsigned rampCount,meter;
    const int16_t *pcm;
    int64_t start,count,in,out,crossIn,crossOut;
    int bus;
    _Atomic float left,right;
    _Atomic bool audition;
    float lastL,lastR;
} Stem;
typedef struct {
    size_t count;
    _Atomic bool duck;
    float envelope;
    int64_t cursor;
    float strip[MKStrips][2][512];
    Stem stems[];
} Mix;
static AVAudioEngine *engine;
static Mix *current;
static NSDictionary *storage,*retired;
// Only the audio callback reads published. Pin its snapshot through one
// callback so releasing old mappings never blocks the realtime thread.
static _Atomic(Mix *) published,reading;
// NaN follows AVPlayer, infinity holds, a host origin runs sound without video.
static _Atomic double audioOrigin=NAN;
void mkMixClock(double origin){audioOrigin=origin;}
static _Atomic float peakL,peakR;
static _Atomic bool muted;
void mkMuteMix(BOOL value){muted=value;}
BOOL mkMixAvailable(void){
    if(!engine)return YES;
    if(engine.isRunning)return YES;
    NSError *err=nil;
    return [engine startAndReturnError:&err];
}
static BOOL validPCM(NSData *data,double duration){
    return duration>0 && duration<=86400 && data.length>0 && data.length==(NSUInteger)(4*llround(duration*48000));
}
float mkMixPeak(int channel){return channel?peakR:peakL;}
static inline float ramp(int64_t sample,int64_t span){
    return span>0?fminf(1,(float)sample/span):1;
}
// Match the pre-master FFmpeg sidechain. Link the stereo envelope before
// RMS detection. A hard-panned line has half the linked level of a centred
// one. The compressor time constants cover four exponential time units.
static inline float duckGain(float energy){
    const float kneeLog=1.03972077f; // log(sqrt(8))
    if(energy<=.0016f/2.82842712f)return 1;
    if(energy>=.0016f*2.82842712f)return powf(.0016f/energy,5.f/12);
    const float x=.5f*(logf(energy/.0016f)+kneeLog);
    return expf((-5.f/6)*x*x/(2*kneeLog));
}
static void renderMix(Mix *m,int64_t pos,uint32_t n,float *left,float *right){
    if(llabs(pos-m->cursor)>96){m->cursor=pos;m->envelope=0;}
    pos=m->cursor;
    m->cursor+=n;
    for(unsigned base=0;base<n;base+=512){
        float music[2][512]={0},voice[2][512]={0};
        unsigned size=MIN(512,n-base);
        int64_t first=pos+base;
        bool metering=measureStrips;
        uint64_t used=0;
        for(size_t k=0;k<m->count;k++){
            Stem *s=&m->stems[k];
            int64_t begin=MAX(0,s->start-first),end=MIN((int64_t)size,s->start+s->count-first);
            if(!s->pcm||end<=begin)continue;
            float *l=s->bus==1?music[0]:s->bus==2?voice[0]:left+base;
            float *r=s->bus==1?music[1]:s->bus==2?voice[1]:right+base;
            bool meter=metering&&s->meter<MKStrips;
            if(meter&&!(used&(1ull<<s->meter))){
                memset(m->strip[s->meter],0,sizeof(m->strip[0]));
                used|=1ull<<s->meter;
            }
            float gl=s->left,gr=s->right;
            bool audition=s->audition;
            for(int64_t i=begin;i<end;i++){
                int64_t t=first+i-s->start,remaining=s->count-t;
                float f=ramp(t,s->in)*ramp(remaining,s->out)*ramp(t,s->crossIn)*ramp(remaining,s->crossOut)/32768.f;
                s->lastL+=(gl-s->lastL)*.025f;
                s->lastR+=(gr-s->lastR)*.025f;
                float pan=curveAt(&s->pan,t,0)/100.f;
                if(!audition)f*=curveAt(&s->volume,t,1);
                for(unsigned j=0;j<s->rampCount;j++)f*=rampAt(s->ramps[j],t);
                float a=s->pcm[t*2]*f*s->lastL*(1-fmaxf(0,pan));
                float b=s->pcm[t*2+1]*f*s->lastR*(1+fminf(0,pan));
                l[i]+=a;r[i]+=b;
                if(meter){m->strip[s->meter][0][i]+=a;m->strip[s->meter][1][i]+=b;}
            }
        }
        if(used)for(unsigned k=0;k<MKStrips;k++)if(used&(1ull<<k)){
            float peak=0;
            for(unsigned i=0;i<size;i++)peak=fmaxf(peak,fmaxf(fabsf(m->strip[k][0][i]),fabsf(m->strip[k][1][i])));
            if(peak>stripPeak[k])stripPeak[k]=peak;
        }
        bool duck=m->duck;
        for(unsigned i=0;i<size;i++){
            float link=(fabsf(voice[0][i])+fabsf(voice[1][i]))*.5f;
            float energy=link*link;
            m->envelope+=(energy-m->envelope)*(energy>m->envelope?1.f/480:1.f/4200);
            float gain=duck?duckGain(m->envelope):1;
            left[base+i]=fminf(.95f,fmaxf(-.95f,left[base+i]+voice[0][i]+gain*music[0][i]));
            right[base+i]=fminf(.95f,fmaxf(-.95f,right[base+i]+voice[1][i]+gain*music[1][i]));
        }
    }
}
void mkStopMix(void){
    measureStrips=false;for(int i=0;i<MKStrips;i++)stripPeak[i]=0;
    [engine stop];engine=nil;published=NULL;reading=NULL;current=NULL;retired=nil;storage=nil;peakL=0;peakR=0;muted=false;
}
BOOL mkSetMix(NSDictionary *controls){
    NSArray *values=controls[@"values"];
    if(!current||values.count!=current->count)return NO;
    current->duck=[controls[@"duck"] boolValue];
    for(NSUInteger i=0;i<values.count;i++){
        float volume=[values[i][0] floatValue],pan=[values[i][1] floatValue]/100.f;
        current->stems[i].audition=[values[i] count]>2&&[values[i][2] isEqual:@1];
        current->stems[i].left=volume*(1-fmaxf(0,pan));
        current->stems[i].right=volume*(1+fminf(0,pan));
    }
    return YES;
}
static BOOL prepareMix(NSArray *entries,NSDictionary *controls){
    NSMutableData *memory=[NSMutableData dataWithLength:sizeof(Mix)+entries.count*sizeof(Stem)];
    Mix *mix=memory.mutableBytes;
    mix->count=entries.count;
    NSMutableDictionary *buffers=[NSMutableDictionary dictionaryWithObject:memory forKey:@"mix"];
    for(NSUInteger i=0;i<entries.count;i++){
        NSDictionary *e=entries[i];
        if(!e[@"pcm"])continue;
        NSData *data=buffers[e[@"pcm"]]?:storage[e[@"pcm"]]?:[NSData dataWithContentsOfFile:e[@"pcm"] options:NSDataReadingMappedAlways error:nil];
        int64_t skip=[e[@"skip"] longLongValue],frames=[e[@"frames"] longLongValue];
        int64_t count=llround([e[@"duration"] doubleValue]*48000);
        if(!validPCM(data,frames/48000.)||skip<0||count<=0||skip>frames-count)return NO;
        buffers[e[@"pcm"]]=data;
        Stem *s=&mix->stems[i];s->pcm=(const int16_t *)data.bytes+2*skip;
        if(!loadCurve(&s->volume,e[@"volumeKeys"],0,2)||!loadCurve(&s->pan,e[@"panKeys"],-100,100))return NO;
        s->meter=e[@"meter"]?[e[@"meter"] unsignedIntValue]:MKStrips;
        for(NSDictionary *r in e[@"mixRamps"]){
            if(s->rampCount==2||[r[@"count"] longLongValue]<=0)return NO;
            s->ramps[s->rampCount++]=(AudioRamp){[r[@"at"] longLongValue],[r[@"count"] longLongValue],
                [r[@"out"] boolValue],[r[@"curve"] isEqual:@"Equal Power"]};
        }
        s->count=count;s->bus=[e[@"bus"] intValue];
        s->start=llround([e[@"offset"] doubleValue]*48000);
        s->in=llround([e[@"fadeIn"] doubleValue]*48000);
        s->out=llround([e[@"fadeOut"] doubleValue]*48000);
        s->crossIn=llround([e[@"incoming"] doubleValue]*48000);
        s->crossOut=llround([e[@"outgoing"] doubleValue]*48000);
    }
    Mix *old=current;
    current=mix;
    if(!mkSetMix(controls)){current=old;return NO;}
    // A split does not introduce a fade from zero at the new boundary.
    for(size_t i=0;i<mix->count;i++){
        mix->stems[i].lastL=mix->stems[i].left;
        mix->stems[i].lastR=mix->stems[i].right;
    }
    published=mix;
    Mix *inUse=reading;
    if(inUse==old)retired=storage;
    else if(!inUse)retired=nil;
    storage=buffers;
    return YES;
}
BOOL mkStartMix(AVPlayerItem *item,NSArray *entries,NSDictionary *controls,double lead){
    if(!prepareMix(entries,controls))return NO;
    if(engine){
        if(engine.isRunning)return YES;
        NSError *err=nil;
        if([engine startAndReturnError:&err])return YES;
        // Audio route changed (e.g. AirPods / Bluetooth / sleep-wake); rebuild the engine.
        [engine stop];
        engine=nil;
    }
    if(storage.count==1)return YES;
    if(@available(macOS 10.15,*)){}else{mkStopMix();return NO;}
    AVAudioFormat *format=[[AVAudioFormat alloc] initStandardFormatWithSampleRate:48000 channels:2];
    // Duck detector history belongs to playback, not to a particular edit.
    __block float envelope=0;
    __block int64_t cursor=0;
    AVAudioSourceNode *node=[[AVAudioSourceNode alloc] initWithFormat:format renderBlock:
        ^OSStatus(BOOL *silence,const AudioTimeStamp *ts,AVAudioFrameCount n,AudioBufferList *out){
            for(unsigned i=0;i<out->mNumberBuffers;i++)memset(out->mBuffers[i].mData,0,out->mBuffers[i].mDataByteSize);
            const double origin=audioOrigin;
            CMTime host=CMClockMakeHostTimeFromSystemUnits(ts->mHostTime);
            double seconds=CMTimeGetSeconds(host)-origin;
            if(isnan(origin)){
                CMTimebaseRef clock=item.timebase;
                seconds=clock&&CMTimebaseGetEffectiveRate(clock)>0?
                    CMTimeGetSeconds(CMSyncConvertTime(host,CMClockGetHostTimeClock(),clock))-lead:NAN;
            }
            if(muted||!isfinite(seconds)||out->mNumberBuffers!=2){peakL=peakR=0;*silence=YES;return noErr;}
            *silence=NO;
            float *l=out->mBuffers[0].mData,*r=out->mBuffers[1].mData;
            Mix *snapshot;
            do {snapshot=published;reading=snapshot;} while(snapshot!=published);
            if(snapshot){
                snapshot->cursor=cursor;snapshot->envelope=envelope;
                renderMix(snapshot,llround(seconds*48000),n,l,r);
                cursor=snapshot->cursor;envelope=snapshot->envelope;
            }
            reading=NULL;
            float a=0,b=0;
            for(unsigned j=0;j<n;j++){a=fmaxf(a,fabsf(l[j]));b=fmaxf(b,fabsf(r[j]));}
            peakL=a;peakR=b;
            return noErr;
        }];
    engine=[AVAudioEngine new];
    if([engine.outputNode outputFormatForBus:0].channelCount==0){mkStopMix();return NO;}
    [engine attachNode:node];
    [engine connect:node to:engine.mainMixerNode format:format];
    NSError *error=nil;
    if(![engine startAndReturnError:&error]){mkStopMix();return NO;}
    return YES;
}
