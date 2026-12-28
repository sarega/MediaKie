import {changeAnchor,nativeLanes} from '../src/models/geometry';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {audioGain} from '../providers/timeline-audio';
import {ffmpeg} from '../providers/thumbnails';
import {ease,editLane,writeKey,points,presets,valueAt,automationSlice,validCurve,type Curve} from '../src/models/automation';
import {splitSequence,clipTransformAt} from '../src/models/sequence';
import type {SequenceClip} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {editingFixture} from './editing-fixture';
import {emptyStudio} from '../src/models/assets';

const {q,assets}=editingFixture();
const curves:Curve[]=[...presets,[.1,.65,.35,.9],[.75,.05,.95,.4]];
const binary=await ffmpeg();
const fixture=[];
for(const curve of curves){
  const clip:SequenceClip={...q.clips[0]};
  for(const lane of ['scale','volume','audioPan','rotation','cropRight','anchorY','opacity'] as const){
    const [a,b]=lane==='scale'?[1,2]:lane==='audioPan'?[-80,80]:lane==='rotation'?[0,90]:
      lane==='cropRight'||lane==='anchorY'?[0,30]:[0,1];
    Object.assign(clip,writeKey(clip,lane,{time:0,value:a,curve},24));
    Object.assign(clip,editLane(clip,lane,1,24,b));
  }
  const before=points(clip,'scale');
  Object.assign(clip,editLane(clip,'x',.25,24,15));
  assert.deepEqual(points(clip,'scale'),before);
  const pcm=execFileSync(binary,['-v','error','-f','lavfi','-i','aevalsrc=0.25|0.25:s=48000:d=1.01','-af',audioGain(clip,1),'-f','f32le','pipe:1']);
  const [left,right]=splitSequence([clip],.375,24);
  const segment={...clip,...automationSlice(clip,.375,.875)};
  const samples=[0,.25,.5,.75,1].map(t=>ease(curve,t));
  fixture.push({curve,samples});
  if(curve==='Ease In')assert.equal(samples[1],.0625);
  if(curve==='Ease Out')assert.equal(samples[3],.9375);
  if(curve==='Hold')assert.deepEqual(samples,[0,0,0,0,1]);
  if(Array.isArray(curve))assert.ok(curve[0]<.5?samples[2]>.7:samples[2]<.3);
  for(const item of [clip,left,right,segment])validateStudio({...emptyStudio(),sequence:{...q,clips:[item]}},assets);
  for(let n=0;n<=48000;n+=100){
    const t=n/48000,expected=ease(curve,t);
    assert.ok(Math.abs(clipTransformAt(clip,t,3).scale-(1+expected))<1e-7);
    for(const lane of ['scale','volume','audioPan','rotation','cropRight','anchorY','opacity'] as const){
      const actual=valueAt(t<.375?left:right,lane,t<.375?t:t-.375);
      assert.ok(Math.abs(valueAt(clip,lane,t)-actual)<1e-5,'split '+curve+' '+lane+' '+t);
      if(t>=.375&&t<=.875)assert.ok(Math.abs(valueAt(clip,lane,t)-valueAt(segment,lane,t-.375))<1e-5);
    }
    const pan=-.8+1.6*expected;
    assert.ok(Math.abs(pcm.readFloatLE(n*8)-.25*expected*(1-Math.max(0,pan)))<1e-5,'left '+curve+' '+t);
    assert.ok(Math.abs(pcm.readFloatLE(n*8+4)-.25*expected*(1+Math.min(0,pan)))<1e-5,'right '+curve+' '+t);
  }
  const moved={...clip,...writeKey(clip,'scale',{time:1,value:1.25,curve},24,0)};
  assert.equal(points(moved,'scale').length,1);
  assert.deepEqual(points(moved,'x'),points(clip,'x'));
}
const base={...q.clips[1],x:0,y:0,scale:1.5,rotation:90};
const movedAnchor=changeAnchor(base,q,'anchorX',0,10);
assert.ok(Math.abs(movedAnchor.x+10)<1e-6&&Math.abs(movedAnchor.y-1.5*10*16/9)<1e-6);
assert.equal(nativeLanes({...base,...movedAnchor}).lanes.anchorX[0].value,10);
assert.equal(validCurve([1,0,0,1]),false);
if(process.env.MK_CURVE_FIXTURE){
  const {writeFile}=await import('node:fs/promises');
  await writeFile(process.env.MK_CURVE_FIXTURE,JSON.stringify(fixture));
}
console.log('Curve parity • 5 presets, asymmetric Béziers, independent lanes, split and window, collision, 48 kHz stereo FFmpeg vs TS passed.');
