// Offline diagnostic, built only by scripts/desktop/sync.ts. Exercise the
// same AVComposition and AVAudioMix as the live monitor without playing sound.
#import <AVFoundation/AVFoundation.h>

extern AVPlayerItem *mkMixedItem(NSArray *clips);
int main(int argc,const char **argv) {
    @autoreleasepool {
        if(argc!=3)return 1;
        NSData *data=[NSData dataWithContentsOfFile:@(argv[1])];
        NSArray *clips=[NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
        if(!clips.count)return 2;
        AVPlayerItem *item=mkMixedItem(clips);
        if(!item)return 3;
        AVAssetReader *reader=[[AVAssetReader alloc]initWithAsset:item.asset error:NULL];
        AVAssetReaderAudioMixOutput *out=[[AVAssetReaderAudioMixOutput alloc]
            initWithAudioTracks:[item.asset tracksWithMediaType:AVMediaTypeAudio] audioSettings:@{
                AVFormatIDKey:@(kAudioFormatLinearPCM), AVSampleRateKey:@48000, AVNumberOfChannelsKey:@1,
                AVLinearPCMBitDepthKey:@16, AVLinearPCMIsFloatKey:@NO, AVLinearPCMIsBigEndianKey:@NO,
                AVLinearPCMIsNonInterleaved:@NO}];
        out.audioTimePitchAlgorithm=AVAudioTimePitchAlgorithmTimeDomain;
        out.audioMix=item.audioMix;
        if(![reader canAddOutput:out])return 4;
        [reader addOutput:out];
        if(![reader startReading])return 5;
        FILE *file=fopen(argv[2],"wb");
        if(!file)return 6;
        CMSampleBufferRef block;
        while((block=[out copyNextSampleBuffer])) {
            @autoreleasepool {
                CMTime stamp=CMSampleBufferGetPresentationTimeStamp(block);
                CMBlockBufferRef bytes=CMSampleBufferGetDataBuffer(block);
                if(!bytes||!CMTIME_IS_NUMERIC(stamp))return 7;
                int64_t index=CMTimeConvertScale(stamp,48000,kCMTimeRoundingMethod_Default).value;
                size_t length=CMBlockBufferGetDataLength(bytes);
                NSMutableData *pcm=[NSMutableData dataWithLength:length];
                if(index<0||CMBlockBufferCopyDataBytes(bytes,0,length,pcm.mutableBytes)||
                    fseeko(file,index*2,SEEK_SET)||fwrite(pcm.bytes,1,length,file)!=length)return 8;
                CFRelease(block);
            }
        }
        fclose(file);
        if(reader.status!=AVAssetReaderStatusCompleted){
            NSLog(@"Audio reader failed %@",reader.error);
            return 9;
        }
    }
    return 0;
}
