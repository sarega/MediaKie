// Offline exercise of the exact sample loop used by the native source node.
#import "../../src-tauri/native/timeline-mixer.m"
#include <assert.h>
int main(void){
    @autoreleasepool {
        NSString *fixture=NSProcessInfo.processInfo.environment[@"MK_CURVE_FIXTURE"];
        if(fixture){
            NSArray *spec=[NSJSONSerialization JSONObjectWithData:[NSData dataWithContentsOfFile:fixture] options:0 error:NULL];
            assert(spec.count==7);
            for(NSDictionary *row in spec){
                NSArray *keys=@[@{@"time":@0,@"value":@0,@"curve":row[@"curve"]},@{@"time":@1,@"value":@1}];
                NSDictionary *style=@{@"lanes":@{@"opacity":keys}};
                Curve curve={0};assert(loadCurve(&curve,keys,0,1));
                for(int i=0;i<5;i++){
                    double expected=[row[@"samples"][i] doubleValue];
                    assert(fabs(curveAt(&curve,12000*i,0)-expected)<1e-6);
                    assert(fabs(mkLane(style,@"opacity",i*.25,0)-expected)<1e-6);
                }
            }
            printf("Native video and audio automation match 35 TypeScript samples.\n");
        }
        static int16_t samples[48000*2];
        static float left[48000],right[48000];
        for(int i=0;i<96000;i++)samples[i]=8192;
        current=calloc(1,sizeof(Mix)+2*sizeof(Stem));current->count=2;
        for(int k=0;k<2;k++){
            current->stems[k].pcm=samples;
            current->stems[k].count=48000;
            current->stems[k].bus=k+1;
        }
        assert(mkSetMix(@{@"values":@[@[@1,@(-100)],@[@1,@100]],@"duck":@YES}));
        renderMix(current,0,12000,left,right);
        assert(left[11999]<.08 && right[11999]>.24);
        assert(mkSetMix(@{@"values":@[@[@1,@(-100)],@[@0,@100]],@"duck":@YES}));
        renderMix(current,12000,36000,left+12000,right+12000);
        assert(left[47999]>.24 && right[47999]<.000001);
        printf("Music during voice %.4f, after mute %.4f. Voice %.4f then %.4f\n",left[11999],left[47999],right[11999],right[47999]);
        assert(validPCM([NSData dataWithBytes:samples length:sizeof(samples)],1));
        assert(!validPCM([NSData dataWithBytes:samples length:sizeof(samples)-4],1));
        assert(!validPCM(nil,1));
        // Seek from the end of one clip into a gap and then into a stem
        // 30 minutes down the sample clock. A stale envelope must not leak.
        int64_t late=1800LL*48000;
        current->stems[0].start=late;
        current->stems[0].in=4800;
        memset(left,0,sizeof(left));memset(right,0,sizeof(right));
        current->envelope=.8f;
        renderMix(current,late-257,1024,left,right);
        assert(current->cursor==late+767 && current->envelope==0);
        for(int i=0;i<=257;i++)assert(left[i]==0&&right[i]==0);
        assert(fabs(left[737]-.025f)<.0001f);
        memset(left,0,sizeof(left));memset(right,0,sizeof(right));
        renderMix(current,late+12000,511,left,right);
        assert(fabs(left[510]-.25f)<.0001f && right[510]==0);
        current->stems[0].out=4800;
        memset(left,0,sizeof(left));memset(right,0,sizeof(right));
        renderMix(current,late+43200,4800,left,right);
        assert(fabs(left[2400]-.125f)<.0001f && left[4799]<.0001f);
        assert(mkSetMix(@{@"values":@[@[@0,@0],@[@0,@0]],@"duck":@NO}));
        memset(left,0,sizeof(left));memset(right,0,sizeof(right));
        renderMix(current,late+12511,512,left,right);
        assert(left[511]<.000001f);
        Stem *test=&current->stems[0];
        *test=(Stem){.pcm=samples,.count=48000};
        current->count=1;
        assert(loadCurve(&test->volume,@[@{@"time":@0,@"value":@0},@{@"time":@1,@"value":@1}],0,2));
        assert(loadCurve(&test->pan,@[@{@"time":@0,@"value":@(-100)},@{@"time":@1,@"value":@100}],-100,100));
        assert(mkSetMix(@{@"values":@[@[@1,@0]]}));
        memset(left,0,sizeof(left));memset(right,0,sizeof(right));
        renderMix(current,0,48000,left,right);
        assert(fabs(left[24000]-.125)<.001&&fabs(right[24000]-.125)<.001);
        assert(fabs(right[47999]-.25)<.001&&left[47999]<.001);
        printf("Volume and stereo pan automation passed at 48 kHz.\n");
        free(current);current=NULL;
        mkStopMix();
        assert(!mkSetMix(@{}));
        printf("Truncated buffers, 30-minute seek, gap, fade, mute and stop passed.\n");
    }
}
