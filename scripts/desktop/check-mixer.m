// Offline exercise of the exact sample loop used by the native source node.
#import "../../src-tauri/native/timeline-mixer.m"
#include <assert.h>
int main(void){
    @autoreleasepool {
        NSString *pcm=NSProcessInfo.processInfo.environment[@"MK_PCM_FIXTURE"];
        if(pcm){
            NSDictionary *spec=[NSJSONSerialization JSONObjectWithData:[NSData dataWithContentsOfFile:pcm] options:0 error:NULL];
            assert(spec && prepareMix(spec[@"entries"],spec[@"controls"]));
            const int total=[spec[@"count"] intValue];
            assert(total>0&&total<48000*10);
            float *raw=calloc(2*total,sizeof(float));
            for(int pos=0;pos<total;pos+=461){
                float l[461]={0},r[461]={0};
                int n=MIN(total-pos,461);
                renderMix(current,pos,n,l,r);
                for(int j=0;j<n;j++){raw[2*(pos+j)]=l[j];raw[2*(pos+j)+1]=r[j];}
            }
            assert(fwrite(raw,sizeof(float),2*total,stdout)==2*total);
            free(raw);
            mkStopMix();
            return 0;
        }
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
        // Reference for .25 hard left bed and .25 hard right sidechain
        // measured at 11999 using FFmpeg's average-linked RMS compressor.
        assert(fabs(left[11999]-.09673085)<.00001 && right[11999]>.24);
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
        static int16_t inverted[48000*2];
        for(int i=0;i<96000;i++)inverted[i]=-8192;
        float meters[MKStrips];
        mkReadStrips(true,meters,MKStrips);
        current->count=2;
        for(unsigned power=0;power<2;power++){
            for(unsigned phase=0;phase<2;phase++){
                for(unsigned i=0;i<2;i++){
                    Stem *s=&current->stems[i];
                    *s=(Stem){.pcm=i&&phase?inverted:samples,.count=48000,.meter=11,.left=1,.right=1,.lastL=1,.lastR=1,.rampCount=1};
                    s->ramps[0]=(AudioRamp){18000,12000,i==0,power};
                }
                memset(left,0,sizeof(left));memset(right,0,sizeof(right));
                current->cursor=24000;
                renderMix(current,24000,1,left,right);
                float target=phase?0:(power?sqrtf(2)*.25f:.25f);
                assert(fabs(left[0]-target)<.00001f&&fabs(right[0]-target)<.00001f);
                mkReadStrips(true,meters,MKStrips);assert(fabs(meters[11]-target)<.00001f);
            }
        }
        current->count=1;
        current->stems[0]=(Stem){.pcm=samples,.start=132000,.count=48000,.meter=0,.left=1,.right=1,.lastL=1,.lastR=1};
        memset(left,0,sizeof(left));memset(right,0,sizeof(right));
        renderMix(current,131999,12002,left,right);
        assert(left[0]==0&&left[1]==.25f&&left[12001]==.25f);
        mkReadStrips(true,meters,MKStrips);assert(meters[0]==.25f);
        current->stems[0].meter=MKStrips-1;
        renderMix(current,132000,512,left,right);
        mkReadStrips(false,meters,MKStrips);
        assert(meters[MKStrips-1]==.25f&&meters[0]==0&&meters[(MKStrips-1)%32]==0);
        printf("J at sample 132000, 12000 before picture. Linear, equal power, phase and strip peak passed.\n");
        free(current);current=NULL;
        mkStopMix();
        assert(!mkSetMix(@{}));
        printf("Truncated buffers, 30-minute seek, gap, fade, mute and stop passed.\n");
    }
}
