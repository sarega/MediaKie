import assert from 'node:assert/strict';
import {emptyStudio,type ProductionSequence,type ProductionAsset,type SequenceOverlay} from '../src/models/assets';
import {applyMotion,defaultCue,MAX_CUES,motionContext,motionDimensions,motionKinds,motionTarget,resolveMotion,
  validCues,validMotionRequest,validMotionSource,type MotionRequest} from '../src/models/motion';
import {localMotion,parseMotion} from '../src/models/motionAgent';
import {agentSchema} from '../providers/workshop-agent-prompt';
import {cliArgs} from '../providers/workshop-agent-cli';
import {validateStudio} from '../src/models/production';
import {directPlaybackPlan} from '../src/models/directPlayback';
import {replaceClip} from '../src/models/editing';
import {frameToSeconds,SUPPORTED_FPS} from '../src/models/timebase';
import {overlayFramesAt} from '../src/models/sequence';

const asset=(id:string):ProductionAsset=>({id,name:id,kind:'video',role:'video',tags:[],url:'/library/'+id+'.mov',
  source:'imported',createdAt:'2026-12-30T06:00:00Z',metadata:{duration:25}});
const assets=['video','alpha'].map(asset);
const base={id:'cut',assetId:'video',start:1,end:5,volume:1};
const q:ProductionSequence={...emptyStudio().sequence,clips:[base,{...base,id:'cut2',offset:6}],binAssetIds:['video']};
assert.equal(motionContext(q,undefined,4),undefined,'gap');
assert.equal(motionContext(q,'cut2',0).offsetFrame,144,'selection outside playhead');
assert.equal(motionContext(q,undefined,6).clipId,'cut2');
assert.equal(motionContext({...q,clips:[{...base,disabled:true}]},'cut',0),undefined);
assert.equal(motionContext({...q,clips:[{...base,end:61}]},undefined,0).request.frames,288);
const current=motionContext(q,'cut',1);
const request=current.request;
assert.equal(request.frames,72);
assert.ok(validMotionRequest(request));
assert.ok(!validMotionRequest({...request,url:'bad'}));
const target=motionTarget(current);
const cue=defaultCue('callout',72,'เลนส์');
for(const kind of motionKinds){
  const item=defaultCue(kind,72,cue.text);
  assert.ok(validCues([item],72));
  assert.deepEqual(parseMotion(JSON.stringify({answer:'ok',cues:[item]}),request).motion,[item]);
}
for(const invalid of [
  {kind:'html'},{text:''},{text:'a'.repeat(101)},{detail:'a\n'},{color:'red'},{size:2},{start:1},{start:-1},{duration:0},
  {duration:72.2},{x:-1},{y:101},{toX:1.25},{x:cue.toX,y:cue.toY},{code:'arbitrary'},{path:'./file'},
]){
  assert.throws(()=>parseMotion(JSON.stringify({answer:'ok',cues:[{...cue,...invalid}]}),request));
}
assert.throws(()=>parseMotion(JSON.stringify({answer:'ok',cues:[cue],commands:['save']}),request));
assert.ok(!validCues([],72)&&!validCues(Array(MAX_CUES+1).fill(cue),72));
assert.ok(!validCues([{...cue,toY:NaN}],72));
assert.equal(agentSchema('motion').additionalProperties,false);
assert.ok(cliArgs('codex','motion','',0).includes('--output-schema'));
assert.ok(cliArgs('claude','motion','',0).includes('--json-schema'));
const thai=localMotion('ทำป้าย “ม้วนฟิล์ม” สีเหลือง ๒ วินาที',request);
assert.equal(thai[0].kind,'callout');assert.equal(thai[0].duration,48);
const old:MotionRequest={...request,cues:thai};
assert.deepEqual(localMotion('ลดขนาดลง 20% ช้าลงอีก 12 เฟรม',old),[{...thai[0],size:80,start:12}]);
assert.equal(localMotion('Lower third "Alice" "Engineer"',request)[0].detail,'Engineer');
const label=localMotion('ป้ายชื่อด้านล่าง “ลูกศรสีแดง ๒ วินาที” “Blue”',request)[0];
assert.equal(label.kind,'lower-third');assert.equal(label.color,cue.color);
assert.equal(label.text,'ลูกศรสีแดง ๒ วินาที');assert.equal(label.duration,72);
assert.equal(localMotion('arrow',old)[0].text,'');
assert.equal(localMotion('text “broken',old),undefined);
const two=localMotion('เพิ่มป้าย “เลนส์” สีฟ้า',old);
assert.equal(two.length,2);assert.equal(two[1].start,48);assert.equal(two[1].duration,24);
const active={...request,cues:two,selectedCue:1};
assert.ok(validMotionRequest(active));
assert.ok(!validMotionRequest({...active,selectedCue:2}));
const smaller=localMotion('ลดขนาด 20% เริ่มที่ 30 เฟรม',active);
assert.deepEqual(smaller[0],thai[0]);assert.equal(smaller[1].size,80);assert.equal(smaller[1].start,30);
assert.equal(localMotion('delete everything',request),undefined);
assert.equal(localMotion('arrow',request)[0].text,'');
assert.equal(localMotion('callout "Label" in yellow for 3 seconds',request)[0].duration,72);
const state=structuredClone(q);
for(const fps of SUPPORTED_FPS){
  const edit={...q,fps};
  const ctx=motionContext(edit,'cut',frameToSeconds(11,fps));
  const {sequence,clip}=applyMotion(edit,motionTarget(ctx),[defaultCue('title',ctx.request.frames,'Title')],'alpha','layer');
  assert.equal(clip.offset,11/fps);
  assert.equal(clip.end,frameToSeconds(ctx.request.frames,fps));
  assert.deepEqual(sequence.clips,q.clips);assert.deepEqual(sequence.audio,q.audio);
  assert.deepEqual(sequence.binAssetIds,['video','alpha']);
  assert.ok(validMotionSource(clip.motionSource));
  assert.equal(overlayFramesAt(sequence.overlays,10/fps,fps).length,0);
  assert.equal(overlayFramesAt(sequence.overlays,11/fps,fps).length,1);
  assert.equal(overlayFramesAt(sequence.overlays,(11+ctx.request.frames)/fps,fps).length,0);
  validateStudio({...emptyStudio(),sequence},assets);
  for(const ratio of ['16:9','9:16','1:1','64:9'] as const){
    const {width,height}=motionDimensions({...sequence,ratio,resolution:'2160p'});
    assert.ok(Math.max(width,height)<=1920&&width*height<=1920*1080);
    assert.equal(width%2+height%2,0);
  }
}
assert.deepEqual(q,state);
const occupied:SequenceOverlay={...base,id:'old',offset:0,track:0};
const others={...q,overlays:[occupied],trackStates:{V3:{locked:true},V4:{muted:true}}};
assert.equal(resolveMotion(others,target,[cue]).track,2,'Muted audio permits picture');
const invisible={...others,trackStates:{...others.trackStates,V4:{hidden:true}}};
assert.equal(resolveMotion(invisible,target,[cue]).track,3,'A hidden layer cannot display Motion');
assert.equal(resolveMotion({...invisible,trackStates:{...invisible.trackStates,V5:{locked:true}}},target,[cue]).track,4);
assert.throws(()=>resolveMotion({...q,trackStates:Object.fromEntries(Array.from({length:31},(_,i)=>['V'+(i+2),{locked:true}]))},target,[cue]));
assert.equal(resolveMotion({...q,overlays:[{...occupied,end:2}]},target,[cue]).track,0,'adjacent is free');
assert.throws(()=>resolveMotion(q,{...target,offsetFrame:97},[cue]));
assert.throws(()=>resolveMotion(q,{...target,clipId:'missing'},[cue]));
assert.throws(()=>resolveMotion(q,{...target,edit:true},[cue]));
let {sequence,clip}=applyMotion(q,target,[cue],'alpha','layer');
const editable=motionTarget(motionContext(sequence,clip.id,0));
assert.throws(()=>resolveMotion({...sequence,trackStates:{V2:{locked:true}}},editable,[cue]));
assert.throws(()=>resolveMotion({...sequence,overlays:[{...clip,locked:true}]},editable,[cue]));
assert.throws(()=>validateStudio({...emptyStudio(),sequence:{...sequence,overlays:[{...clip,motionSource:{version:9}}]}},assets));
sequence.overlays=[{...clip,start:.5,end:2,x:10,opacity:.75}];
for(let i=2;i<=9;i++){
  const next=applyMotion(sequence,editable,[{...cue,text:'v'+i}],'alpha','must-not-create');
  assert.equal(next.sequence.overlays.length,1);
  assert.equal(next.clip.id,'layer');assert.equal(next.clip.start,.5);assert.equal(next.clip.end,2);
  assert.equal(next.clip.opacity,.75);assert.equal(next.clip.x,10);
  assert.equal(next.clip.motionSource.revision,i);
  validateStudio({...emptyStudio(),sequence:next.sequence},assets);
  sequence=next.sequence;
}
const src=sequence.overlays[0].motionSource;
assert.deepEqual(src.history.map(h=>h.revision),[4,5,6,7,8]);
assert.ok(!validMotionSource({...src,history:[{revision:2,cues:[cue]}]}));
assert.equal(directPlaybackPlan(sequence,assets,true).layers.filter(l=>l.clip.motionSource).length,1);
assert.equal(directPlaybackPlan(sequence,assets,true).fallback,'');
assert.equal(directPlaybackPlan(sequence,assets,false).fallback,'Motion');
const replacement=replaceClip(sequence,'layer',assets[0],assets,{mode:'From Start',keep:[]});
assert.equal(replacement.sequence.overlays[0].motionSource,undefined);
assert.equal(sequence.overlays[0].motionSource.revision,9);
console.log('Motion model OK · rates, bounds, eight templates, locked tracks, trims, history, local commands and CLI schemas');
