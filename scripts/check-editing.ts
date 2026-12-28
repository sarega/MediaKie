import {around,cutPair,reviewImages} from '../src/models/cutReview';
import assert from 'node:assert/strict';
import {editingFixture} from './editing-fixture';
import {emptyStudio,type ProductionSequence} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {activeComp,compSequence,swipe} from '../src/models/takeStack';
import {attributes,editSpan,matchSource,nudgeClips,pasteAttributes,precisionEdit,replaceClip,type ReplaceMode} from '../src/models/editing';
import {sample,promptText} from '../src/models/productionSession';
import {frameToAudioSample} from '../src/models/timebase';
import {realtimeMix} from '../src/models/realtimeMix';
import {planPostMix} from '../src/models/postDelivery';

for(const fps of [24,30,29.97] as const){
  const {q,assets,time}=editingFixture(fps);
  const before=JSON.stringify(q);
  const incoming={id:'B',side:'In'} as const,outgoing={id:'B',side:'Out'} as const;
  for(const [target,frame,tail] of [[incoming,72,95],[outgoing,120,71]] as const){
    const {pair,a,b}=reviewImages(q,target,assets,{})!;
    assert.deepEqual([pair.leftFrame,pair.rightFrame,pair.cut,pair.distance],[frame-1,frame,frame,0]);
    assert.ok(Math.abs(a!.time-time(tail))<1e-5&&Math.abs(b!.time-time(24))<1e-5);
    assert.deepEqual(around(pair.cut,1,2,time(240),fps),{start:time(frame-Math.round(fps)),end:time(frame+Math.round(2*fps))});
  }
  assert.equal(reviewImages({...q,clips:q.clips.map(c=>({...c,disabled:true}))},incoming,assets,{})!.a,null);
  assert.equal(cutPair(q,{...incoming,id:'A'}),undefined);
  assert.equal(cutPair(q,{...outgoing,id:'C'}),undefined);
  assert.equal(around(3,1,2,time(24),fps).start,0);
  assert.equal(around(3,1,2,time(24),fps).end,time(24));
  const check=(sequence:ProductionSequence,at=120)=>{
    validateStudio({...emptyStudio(),sequence:JSON.parse(JSON.stringify(sequence))},assets);
    const flat=compSequence(sequence);
    validateStudio({...emptyStudio(),sequence:flat},assets);
    assert.equal(editSpan(flat,'C').lo,at);
  };
  const replace=(mode:ReplaceMode,asset='B2',sequence=q,ripple=false,pictureOnly=false)=>
    replaceClip(sequence,'B',assets.find(a=>a.id===asset)!,assets,{mode,ripple,keep:attributes,pictureOnly});
  assert.equal(sample(q.audio[0].offset),frameToAudioSample(120,fps));
  if(fps===24)assert.equal(sample(q.audio[0].offset),240000);
  for(const [mode,start,end,speed] of [['From Start',0,48,1],['From End',24,72,1],['Fit',0,72,1.5]] as const){
    const r=replace(mode);
    check(r.sequence);
    assert.ok(Math.abs(r.start-time(start))<.00001&&Math.abs(r.end-time(end))<.00001);
    assert.ok(Math.abs(r.speed-speed)<.00001);
    const b=r.sequence.clips[1].bundle!;
    assert.equal(promptText(b.draft.prompts[0]),'Shot B2');
    assert.equal(promptText(b.versions[0].content.prompts[0]),'Shot B');
    assert.ok(b.draft.media.some(m=>m.assetId==='ref'));
    const flat=compSequence(replace(mode,'B2',q,false,true).sequence);
    const mix=JSON.parse(realtimeMix(flat,assets).stems);
    assert.ok(mix.some(s=>s.url.includes('/B.mp4')&&s.start===time(24)));
    assert.equal(flat.clips[1].muted,true);
    assert.equal(flat.audio.find(a=>a.assetId==='dx')!.start,sample(time(24))/48000);
    assert.ok(planPostMix(flat,assets).dx.some(a=>a.assetId==='B'));
  }
  assert.throws(()=>replace('From Start','B3'),/short/);
  assert.throws(()=>replace('Original Duration'),/Ripple/);
  check(replace('Fit','B3').sequence);
  check(replace('Original Duration','B3').sequence);
  const ripple=replace('Original Duration','B2',q,true);
  check(ripple.sequence,144);
  assert.equal(ripple.delta,24);
  assert.equal(editSpan(ripple.sequence,'sync').lo,144);
  assert.throws(()=>replace('Original Duration','B2',{...q,trackStates:{A1:{locked:true}}},true),/locked/);
  const add=replace('Add as Take').sequence;
  check(add);
  const b=add.clips[1],st=b.takeStack!;
  assert.equal(st.imports!.length,2);
  assert.deepEqual(b.bundle,q.clips[1].bundle);
  const swiped={...b,takeStack:swipe(st,st.imports![1].id,'B2',72,24,72,0)};
  const comp={...q,clips:[q.clips[0],swiped,q.clips[2]]};
  assert.equal(matchSource(comp,'B',time(96)).assetId,'B2');
  assert.ok(Math.abs(matchSource(comp,'B',time(96)).time-time(24))<.0001);
  for(const [tool,n,start,end] of [['Slip',6,72,120],['Roll Out',4,72,124],['Roll In',4,76,120],['Slide',4,76,124]] as const){
    const next=precisionEdit(q,'B',assets,tool,n);
    const slot=editSpan(next,'B');
    assert.equal(slot.lo,start);assert.equal(start+slot.length,end);
    check(next,end);
    if(tool==='Slip')assert.ok(Math.abs(slot.clip.start-time(30))<.0001);
    assert.equal(editSpan(next,'C').lo+editSpan(next,'C').length,240);
  }
  const src={...q.clips[1],scale:2,volumeKeys:[{time:0,value:0},{time:time(48),value:1}]};
  const dest={...q,clips:q.clips.map(c=>c.id==='C'?{...c,locked:true}:c)};
  const paste=pasteAttributes(dest,src,['A','C'],attributes,true);
  assert.equal(paste.locked,1);assert.equal(paste.count,1);
  assert.equal(paste.sequence.clips[0].assetId,'A');
  assert.ok(!paste.sequence.clips[0].bundle);
  assert.ok(Math.abs(paste.sequence.clips[0].volumeKeys![1].time-time(72))<.0001);
  assert.throws(()=>nudgeClips(q,['B'],1),/space/);
  assert.equal(editSpan(nudgeClips(q,['C'],10),'C').lo,130);
  assert.equal(before,JSON.stringify(q));
}
console.log('Editing passed • A/B/C at 24, 30 and 30000/1001. Replace, independent camera & Bundle, locks, Comp, Slip, Roll, Slide, Match, Nudge and paste.');
