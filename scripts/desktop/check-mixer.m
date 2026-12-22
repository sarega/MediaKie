// Offline exercise of the exact sample loop used by the native source node.
#import "../../src-tauri/native/timeline-mixer.m"
#include <assert.h>
int main(void){
    @autoreleasepool {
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
        free(current);
    }
}
