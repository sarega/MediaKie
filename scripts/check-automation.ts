import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {audioGain} from '../providers/timeline-audio';
import {ffmpeg} from '../providers/thumbnails';
import {editLane,valueAt,points} from '../src/models/automation';
import {clipTransformAt,splitSequence,trimClip} from '../src/models/sequence';
import {emptyStudio,type SequenceClip} from '../src/models/assets';
import {pictureSequence,realtimeMix} from '../src/models/realtimeMix';
import {previewRecipe} from '../src/models/sequencePreview';

const base:SequenceClip={id:'a',assetId:'a',volume:0,start:0,end:2};
const clip={...base};
for(const [lane,start,end] of [['scale',1,1.6],['volume',0,1],['audioPan',-100,100]] as const){
  Object.assign(clip,editLane(clip,lane,0,24,start));
  Object.assign(clip,editLane(clip,lane,1,24,end));
}
Object.assign(clip,editLane(clip,'x',.5,24,-5));
Object.assign(clip,editLane(clip,'scale',1,24,2));
assert.deepEqual(clipTransformAt(clip,.5,2),{scale:1.5,x:-5,y:0});
assert.equal(points(clip,'scale').length,2);
assert.equal(valueAt(clip,'volume',.5),.5);
assert.equal(valueAt(clip,'audioPan',.5),0);
const [,right]=splitSequence([clip],.25,24);
for(const item of [right,trimClip(clip,'start',.25,2,24)]){
  assert.equal(valueAt(item,'volume',.25),.5);
  assert.equal(clipTransformAt(item,.25,1.75).scale,1.5);
}
const q={...emptyStudio().sequence,clips:[clip]};
const neutral={...q,clips:[{...clip,volumeKeys:undefined,panKeys:undefined}]};
assert.deepEqual(previewRecipe(pictureSequence(q)),previewRecipe(pictureSequence(neutral)));
assert.notDeepEqual(previewRecipe(q),previewRecipe(neutral));
const mixer=realtimeMix(q,[{id:'a',url:'a.mp4',kind:'video'} as any]);
assert.equal(JSON.parse(mixer.stems)[0].panKeys[1].value,100);
assert.deepEqual(JSON.parse(mixer.controls).values,[[1,0]]);
const pcm=execFileSync(await ffmpeg(),['-v','error','-f','lavfi','-i','aevalsrc=0.25|0.25:s=48000:d=1','-af',audioGain(clip,1),'-f','f32le','pipe:1']);
for(const n of [0,12000,24000,36000,47999]){
 const t=n/48000,vol=valueAt(clip,'volume',t),pan=valueAt(clip,'audioPan',t)/100;
 assert(Math.abs(pcm.readFloatLE(n*8)-.25*vol*(1-Math.max(pan,0)))<1e-5);
 assert(Math.abs(pcm.readFloatLE(n*8+4)-.25*vol*(1+Math.min(pan,0)))<1e-5);
}
console.log('Independent keyframe lanes, trim/split, picture cache isolation and FFmpeg stereo sample parity passed');
