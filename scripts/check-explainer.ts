import assert from 'node:assert/strict';
import {emptyStudio,studioAssetIds,type ProductionAsset} from '../src/models/assets';
import {applyMotion,defaultCue,motionContext,motionTarget,validCues,validMotionRequest,validMotionSource} from '../src/models/motion';
import {exampleData,parseMotionRows} from '../src/models/motionData';
import {localMotion,mergeMotionProposal,motionForAgent,parseMotion} from '../src/models/motionAgent';
import {validateStudio} from '../src/models/production';

const media=(id:string,kind:ProductionAsset['kind']):ProductionAsset=>({
  id,name:id,kind,role:'other',metadata:{duration:30},url:'/library/'+id,createdAt:'2026-12-31T00:00:00Z',source:'imported',tags:[],
});
const footage=media('plate','video'),alpha=media('graphics','video'),photo=media('sprite','image');
const studio=emptyStudio();
studio.sequence.clips=[{id:'one',assetId:footage.id,start:0,end:2,volume:1}];
const context=motionContext(studio.sequence,'one',0),request=context.request;
const source=exampleData('bars');
const data=parseMotionRows('Mon\t0\tkg\r\nTue\t-8.25\tkg\nWed\t42\tkg\n','bars',source);
assert.equal(data.unit,'kg');
assert.deepEqual(data.rows.map(r=>r.value),[0,-8.25,42]);
for(const bad of ['a\t1\tkg\nb\t1\tm','a\t1\nb\t','a\t0\nb\t.111111','a\t0\nb\t1x','a\t0','a\t1\n\t2'])
  assert.throws(()=>parseMotionRows(bad,'bars',source));
const cue={...defaultCue('bars',48,'Data'),data,image:{assetId:photo.id,name:'Photo'}};
for(const patch of [{rows:[]},{unit:''},{source:''},{url:'private'},{rows:[{label:'a',value:1},{label:'b',value:NaN}]}])
  assert.ok(!validCues([{...cue,data:{...data,...patch}}],48));
assert.ok(validCues([cue],48));
const remote=motionForAgent({...request,cues:[cue]});
assert.ok(validMotionRequest(remote));
assert.ok(!validMotionRequest({...request,cues:[cue]}));
assert.ok(!JSON.stringify(remote).includes(photo.id));
assert.throws(()=>parseMotion(JSON.stringify({answer:'ok',cues:[cue]}),request));
const proposal=localMotion('สีฟ้า',remote);
assert.deepEqual(mergeMotionProposal({...request,cues:[cue]},proposal)[0],{...cue,color:'#62b8ff'});
const thai=localMotion('กราฟ “เวลา” “นาที”\nมกราคม,3\nกุมภาพันธ์,0',request);
const reply=JSON.stringify({answer:'ok',cues:thai});
assert.throws(()=>parseMotion(reply,request,'make a graph'));
assert.throws(()=>parseMotion(reply,request,'กราฟ “เวลา” “นาที”\nมกราคม,0\nกุมภาพันธ์,3'));
assert.throws(()=>parseMotion(reply,request,'กราฟ “เวลา” “นาที”\nมกราคม,30\nกุมภาพันธ์,0'));
assert.deepEqual(parseMotion(reply,request,'นาที มกราคม 3 กุมภาพันธ์ 0').motion,thai);
assert.deepEqual(parseMotion(reply,request,'กราฟ “เวลา” “นาที”\nมกราคม,๓\nกุมภาพันธ์,0').motion,thai);
const recolor=JSON.stringify({answer:'ok',cues:proposal});
assert.deepEqual(parseMotion(recolor,remote,'blue').motion,proposal);
assert.throws(()=>parseMotion(recolor.replace('-8.25','18.25'),remote,'blue'));
assert.equal(thai[0].data.unit,'นาที');assert.equal(thai[0].data.rows[0].value,3);
assert.equal(localMotion('กราฟ “เวลา”',request),undefined,'No invented values');
assert.deepEqual(localMotion('steps “Setup”\nCamera\nFocus',request)[0].data.rows.map(r=>r.label),['Camera','Focus']);
const applied=applyMotion(studio.sequence,motionTarget(context),[cue],alpha.id,'over');
const current={...studio,sequence:applied.sequence};
assert.ok(studioAssetIds(current).includes(photo.id));
assert.ok(!validMotionSource({...applied.clip.motionSource,version:1}));
validateStudio(current,[footage,alpha,photo]);
assert.throws(()=>validateStudio(current,[footage,alpha]));
assert.throws(()=>validateStudio(current,[footage,alpha,{...photo,kind:'video'}]));
const revised=applyMotion(current.sequence,motionTarget(motionContext(current.sequence,'over',0)),
  [defaultCue('text',48,'New')],alpha.id,'none');
assert.ok(studioAssetIds({...studio,sequence:revised.sequence}).includes(photo.id),'Retain photos used only by history');
assert.equal(revised.clip.motionSource.version,2);
console.log('M2 data OK · paste, missing values, unit mismatch, agent privacy, migration, versioned image references');

import {linkedTiming,matchTranscript,readTranscript,syncIssues,syncRange,timingSources,validSync,voiceSample,wordRange} from '../src/models/motionSync';
import {SUPPORTED_FPS,frameToAudioSample,frameToSeconds} from '../src/models/timebase';
const words=readTranscript(JSON.stringify({words:[{start:.25,end:1.5,word:'first'},{start:1.5,end:2.5,word:'through'},
  {start:2.7,end:3.1,word:'last'}]}));
assert.deepEqual(matchTranscript(words,'First through.'),[0,1]);
assert.equal(matchTranscript([...words,...words],'through'),undefined);
assert.equal(matchTranscript(words,'missing'),undefined);
assert.deepEqual(matchTranscript([{from:0,to:100,text:'ม้วน'},{from:100,to:200,text:'ฟิล์ม'}],'ม้วนฟิล์ม'),[0,1]);
assert.deepEqual(words[1],{from:72000,to:120000,text:'through'});
assert.deepEqual(readTranscript('WEBVTT\n\n00:00.250 --> 00:01.500\nfirst'),words.slice(0,1));
assert.deepEqual(readTranscript('1\r\n00:00:00,250 --> 00:00:01,500\r\nfirst'),words.slice(0,1));
assert.deepEqual(readTranscript(JSON.stringify(words)),words);
for(const raw of ['','just text','[{"word":"x"}]','[{"from":0,"to":0,"text":"x"}]',
  '00:00.000 --> 00:99.000\nNo','00:01.500 --> 00:01.000\nNo'])
  assert.throws(()=>readTranscript(raw));
const voiceA=media('take-a','audio'),voiceB=media('take-b','audio'),voiceC=media('take-c','audio');
const voices=[footage,voiceA,voiceB,voiceC];
const ref={assetId:voiceA.id,from:0,to:192000,zero:0,rate:1,key:'v'};
for(const fps of SUPPORTED_FPS){
  const cut=frameToAudioSample(48,fps);
  const overlap={from:frameToAudioSample(38,fps),to:frameToAudioSample(63,fps)};
  assert.deepEqual(syncRange(overlap,ref,48,fps),{start:38,duration:10});
  assert.deepEqual(syncRange(overlap,{...ref,zero:cut},48,fps),{start:0,duration:15});
  assert.equal(syncRange({from:0,to:cut},{...ref,zero:cut},48,fps),undefined);
  assert.equal(syncRange({from:cut,to:cut+2},ref,48,fps),undefined);
  assert.equal(voiceSample(ref,48,fps),cut);
  assert.ok(Math.abs(cut/48000-frameToSeconds(48,fps))<=.5/48000+.0000001);
}
const scene=emptyStudio();
scene.scenes=[{id:'s',title:'Scene',notes:''}];
scene.shots=['a','b'].map(id=>({id,sceneId:'s',title:id,action:'',camera:'',lighting:'',dialogue:'Hello '+id,
  duration:2,referenceAssetIds:[],modelId:'',category:'',settings:{}}));
scene.sequence.clips=scene.shots.map(s=>({...studio.sequence.clips[0],id:s.id,shotId:s.id}));
scene.sequence.audio=[voiceA,voiceB].map((v,i)=>({id:'a'+i,assetId:v.id,offset:i*2,start:0,end:2,volume:1,muted:false}));
scene.promptAssets=[{id:'p',role:'Source',active:'v1',revisions:[{id:'v1',text:'New prompt'}]}];
scene.storyboard={version:1,decisions:[],scenes:[{sceneId:'s',active:'A',fps:24,links:[],cameras:[],
  cuts:{A:scene.shots.map(s=>({shotId:s.id,frames:48})),B:[]},
  beats:[{id:'beat',from:72000,to:120000,title:'through',shotIds:['a','b']}],
  master:{assetId:voiceA.id,startSample:12000}}]};
const original=structuredClone(scene);
const sources=(id:string)=>timingSources(scene,scene.sequence,scene.sequence,voices,motionContext(scene.sequence,id,0));
const a=sources('a'),b=sources('b');
assert.deepEqual(a.lines[1].range,{start:36,duration:12});
assert.deepEqual(b.lines[1].range,{start:0,duration:12});
assert.equal(b.voices[0].ref.zero,108000);
const linked=[a,b].map(opt=>linkedTiming(defaultCue('text',48,'a'),opt.lines[0].ref,
  opt.voices.find(v=>v.group==='Timeline').ref,words.slice(0,1),wordRange(words.slice(0,1),ref,48,24),true));
assert.equal(linked[1].text,'first');
assert.ok(validSync(linked[1].sync));
assert.deepEqual(scene,original);
assert.ok(!syncIssues(linked[1],b).length);
scene.sequence.audio[1].assetId=voiceC.id;
assert.deepEqual(syncIssues(linked[1],sources('b')),['Voice or timing changed']);
assert.deepEqual(syncIssues(linked[0],sources('a')),[]);
scene.shots[1].dialogue='revised';
assert.deepEqual(syncIssues(linked[1],sources('b')),['Script changed','Voice or timing changed']);
assert.deepEqual(scene.storyboard.scenes[0].master,original.storyboard.scenes[0].master);
const locked={...linked[1],sync:{...linked[1].sync,locked:true}};
const result=linkedTiming(locked,undefined,ref,words.slice(1,2),{start:22,duration:9},true);
assert.equal(result.start,locked.start);
assert.equal(result.text,'through');
assert.deepEqual(mergeMotionProposal({...request,cues:[locked]},[defaultCue('text',48,'Changed')])[0],
  {...locked,text:'Changed'});
const publicCue=motionForAgent({...request,cues:[locked]});
assert.ok(validMotionRequest(publicCue));
assert.ok(!('sync' in publicCue.cues[0]));
assert.ok(!validSync({...locked.sync,script:'oops'}));
assert.ok(!validSync({...locked.sync,words:[{from:1,to:1,text:'same'}]}));
assert.equal(syncRange({from:0,to:1},ref,48,24).duration,1);
console.log('M3 timing OK · transcripts, fractional cuts, voice takes, script changes, locked retiming and unchanged master');

import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {cameraAt,setCamera} from '../src/components/workshop/camera';
import type {CameraScene} from '../src/models/cameraLab';
import {mapFrame,projectObject} from '../src/components/motion/projection';
import {followAt,putPoint,freezeTarget,frameCues,validTrackData,type ObjectLink,type FollowTrack} from '../src/models/motionTrack';
import {addShape} from '../src/components/workshop/blocks.js';
const orbit:CameraScene=JSON.parse(readFileSync('docs/virtual-production/v3/Orbit.previs.json','utf8')).scene;
const plate={...studio.sequence.clips[0],end:4};
const base={...studio.sequence,clips:[plate]};
const full=motionContext(base,plate.id,0);
const link:ObjectLink={sceneId:orbit.id,shotId:orbit.shots[0].id,objectId:'prop',anchor:[50,50,50],shift:0};
const samples=projectObject(orbit,link,base,full);
assert.equal(samples.length,96);
assert.ok(samples.every(p=>p[2]===0));
assert.ok(Math.abs(samples[0][0]-84.25)<.15&&Math.abs(samples[95][0]-63.37)<.15);
const callout=defaultCue('callout',96,'Projector');
const tracked={...callout,follow:{mode:'3d',link,lost:'hide',keys:[],samples} as FollowTrack};
assert.ok(validCues([tracked],96));
assert.ok(!validCues([{...tracked,kind:'title'}],96));
assert.ok(!validCues([tracked],96,'agent'));
assert.ok(!validTrackData({...tracked.follow,samples:samples.slice(1)},96));
assert.ok(!validTrackData({...tracked.follow,link:{...link,objectId:'',url:'bad'}},96));
assert.ok(!validTrackData({mode:'2d',keys:[[0,0,1],[0,22,22]]},96));
assert.deepEqual(followAt(tracked,65),samples[65]);
const move=structuredClone(orbit);move.shots[0].start.pan+=6;
const moved=projectObject(move,link,base,full);
assert.notDeepEqual(moved[0],samples[0]);assert.deepEqual(moved[95],samples[95]);
assert.deepEqual(projectObject(orbit,link,base,full),samples,'Frame-for-frame reproducible');
const exposure={...base,clips:[{...plate,start:.5,speed:2}]};
const shifted=projectObject(orbit,link,exposure,motionContext(exposure,plate.id,.25));
assert.deepEqual(shifted[0],samples[24]);assert.deepEqual(shifted[6],samples[36]);
const portrait=projectObject(orbit,link,{...base,ratio:'9:16'},full);
assert.equal(portrait[0][0],samples[0][0]);
assert.ok(Math.abs(portrait[0][1]-50-(samples[0][1]-50)*81/256)<.002);
const cropped=projectObject(orbit,link,{...base,clips:[{...plate,cropRight:23}]},full);
assert.equal(cropped[0][2],1);assert.equal(cropped.at(-1)[2],0);
const transform={...plate,scale:1.15,rotation:25,anchorX:7,anchorY:-1,x:12,y:5,flipX:true};
const transformed=mapFrame(transform,0,4,16/9,34,56);
const undone=mapFrame(transform,0,4,16/9,transformed.x,transformed.y,true);
assert.ok(Math.abs(undone.x-34)+Math.abs(undone.y-56)<1e-8);
const camera=new THREE.PerspectiveCamera(45,16/9,.035,120);
setCamera(camera,cameraAt(orbit,orbit.shots[0],0));
const ray=new THREE.Raycaster();
ray.setFromCamera(new THREE.Vector2(samples[0][0]/50-1,1-samples[0][1]/50),camera);
const spot=ray.ray.at(1.2,new THREE.Vector3());
const shape={...addShape(0),id:'near',x:spot.x,y:spot.y-.2,z:spot.z,w:.4,h:.4,d:.4};
const block={...orbit,extras:[shape]};
assert.equal(projectObject(block,link,base,full)[0][2],2,'A closer block covers target');
const pin={...link,objectId:'item:near'};
const focus=projectObject(block,pin,base,full);
assert.ok(Math.abs(focus[0][0]-samples[0][0])<.01);
assert.equal(focus[0][2],0);
const other={...shape,id:'other',x:10};
assert.deepEqual(projectObject({...orbit,extras:[other,shape]},pin,base,full),focus);
assert.throws(()=>projectObject({...orbit,extras:[other]},pin,base,full),/again/);
const lost=structuredClone(tracked);
if(lost.follow.mode==='3d'){
  lost.follow.samples[8][2]=1;
  assert.equal(followAt(lost,8),undefined);
  assert.equal(frameCues([lost],8).length,0);
  lost.follow.lost='hold';
  assert.deepEqual(followAt(lost,8),samples[7]);
  lost.follow.lost='manual';lost.follow.keys=[[1,20,50],[15,80,70]];
  assert.deepEqual(followAt(lost,8),[50,60,0]);
  assert.deepEqual(followAt(lost,9),samples[9]);
}
const manual={...callout,follow:putPoint({mode:'2d',keys:[[0,11,33]]},10,51,73)};
assert.deepEqual(followAt(manual,5),[31,53,0]);
assert.deepEqual(freezeTarget(manual,5),{follow:undefined,toX:31,toY:53});
const baked=frameCues([tracked],3)[0];
assert.ok(!('follow' in baked));assert.equal(baked.toX,samples[3][0]);
console.log('M4 tracking OK · Orbit 96 frames, lens edits, clip speed, crop, flip, portrait, occlusion, deleted ID and 2D keys');

import {createExplainer,editableRows,seedSections,pendingActions,resolveExplainer,completeExplainer,
  cameraPicture,validExplainer,newSection,resizeSection,continueVoice,explainerWork} from '../src/models/explainer';
import {sequenceIdentity,switchSequence} from '../src/models/namedSequences';
const originalEdit=structuredClone(studio);
originalEdit.workshop={version:1,activeId:orbit.id,scenes:[orbit]};
const assets=[footage,alpha,photo,voiceA];
const cards=seedSections(originalEdit,assets,'timeline');
assert.equal(cards[0].picture.kind,'media');
cards[0].voice={assetId:voiceA.id,sample:1200};
const chart=newSection('Change',24,48);
chart.cues=[cue];
const cameraShot={...newSection('Camera',24,96),picture:cameraPicture(orbit,orbit.shots[0].id),cues:[tracked]};
const skip={...newSection('Omit',24),included:false};
const rows=[...cards,skip,chart,cameraShot];
for(const fps of SUPPORTED_FPS){
  const distributed=continueVoice(rows,0,voiceA,fps);
  assert.deepEqual(distributed.map(r=>r.voice?.sample),
    [1200,undefined,1200+frameToAudioSample(48,fps),1200+frameToAudioSample(96,fps)]);
  assert.equal(distributed[1],skip);
  assert.equal(chart.voice,undefined);
  assert.throws(()=>continueVoice(rows,0,{...voiceA,metadata:{duration:.5}},fps));
}
let cut=createExplainer(originalEdit,assets,rows,'Example','demo');
const q=cut.sequence;
validateStudio(cut,assets);
assert.equal(q.explainer.completed.length,1);
assert.equal(q.markers.length,3);
assert.equal(q.audio[0].start,.025);
assert.equal(q.clips[0].muted,true);
assert.equal(sequenceIdentity(cut).id,'demo');
assert.deepEqual(switchSequence(cut,'main').sequence,originalEdit.sequence);
const actions=pendingActions(q.explainer);
assert.deepEqual(actions.map(a=>a.offsetFrame),[0,48,48,96,96]);
assert.throws(()=>resolveExplainer(cut,actions[1].id));
assert.throws(()=>resolveExplainer({...cut,sequence:{...q,fps:30}},actions[0].id));
assert.throws(()=>createExplainer(originalEdit,assets,[skip],'Nothing'));
assert.ok(!validExplainer({...q.explainer,completed:['not-a-job']},new Map(assets.map(a=>[a.id,a]))));
for(const [i,job] of actions.entries()){
  const restored=JSON.parse(JSON.stringify(cut));
  const output=media('out'+i,'video');assets.push(output);
  cut=completeExplainer(restored,job.id,output.id);
  assert.throws(()=>completeExplainer(cut,job.id,output.id),'Never publish a retry twice');
  validateStudio(cut,assets);
  assert.equal(pendingActions(cut.sequence.explainer).length,actions.length-i-1);
}
assert.deepEqual(cut.sequence.clips.map(c=>c.offset),[0,2,4]);
assert.deepEqual(cut.sequence.overlays.map(c=>c.offset),[0,2,4]);
assert.ok(!cut.sequence.markers.some(m=>m.label==='Omit'));
assert.equal(cut.story.nodes.demo.revision,6);
const updatedRows=structuredClone(editableRows(cut.sequence));
updatedRows[2].cues[0].data.rows[1].value=80;
assert.deepEqual(explainerWork(cut.sequence,updatedRows).map(s=>s.renders),[0,1,0]);
const version=createExplainer(cut,assets,updatedRows,'Example (v2)','demo2');
const remaining=pendingActions(version.sequence.explainer);
assert.equal(remaining.length,1);
assert.equal(remaining[0].plate,false);
assert.equal(remaining[0].row.title,'Change');
assert.equal(version.sequence.clips.length,3);
assert.equal(version.sequence.overlays.length,2);
assert.deepEqual(switchSequence(version,'demo').sequence,cut.sequence);
validateStudio(version,assets);
assert.throws(()=>resizeSection(cameraShot,48,24));
assert.equal(seedSections(originalEdit,assets,'write','First. Next.\nFinish').length,3);
assert.equal(seedSections(originalEdit,assets,'write','กราฟ “คน” “คน”\nA,20\nB,30')[0].cues[0].data.rows[1].value,30);
console.log('M5 plan OK · partial selection, one task at a time, rejection, resume, audio and reuse on one-cell revision');

// Long inputs keep their source clock, playback rate, mute and master offsets.
// There is no one-frame tail and no 12-second silent truncation.
import {sectionParts,sectionTiming,sectionLayout,pictureProblem,explainerPictures} from '../src/models/explainer';
for(const fps of SUPPORTED_FPS){
  const full=Math.round(fps*12);
  for(const n of [2,full-1,full,full+1,full+2,full*2+1,full*3]){
    const parts=sectionParts(n,fps);
    assert.equal(parts.reduce((v,p)=>v+p.length,0),n);
    assert.ok(parts.every((p,i)=>p.length>=2&&p.length<=full&&
      (!i||parts[i-1].first+parts[i-1].length===p.first)));
  }
}
const long=structuredClone(studio);
long.sequence.clips[0]={...long.sequence.clips[0],start:1.25,end:19.25,speed:.75,muted:true};
const scenes=seedSections(long,[footage],'timeline');
assert.deepEqual(scenes.map(s=>s.frames),[288,288]);
const longCut=createExplainer(long,[footage],scenes,'24 seconds');
assert.deepEqual(longCut.sequence.clips.map(c=>[c.start,c.end,c.speed,c.muted]),[[1.25,10.25,.75,true],[10.25,19.25,.75,true]]);
validateStudio(longCut,[footage]);
const boardLong=structuredClone(original),board=boardLong.storyboard.scenes[0];
board.cuts.A[0].frames=300;
boardLong.shots[0].approvedAssetId=footage.id;
const inputShots=seedSections(boardLong,voices,'story');
assert.deepEqual(sectionLayout(inputShots).map(({row,offsetFrame})=>[row.frames,offsetFrame,row.voice.sample]),
  [[288,0,12000],[12,288,588000],[48,300,612000]]);
const also=sectionTiming(boardLong,voices,inputShots[1]);
assert.equal(also.voices.find(v=>v.group==='Master').ref.zero,588000);
assert.equal(also.voices.find(v=>v.group==='Timeline').ref.zero,588000);
assert.equal(inputShots[1].picture.kind==='media'&&inputShots[1].picture.inFrame,288);
const sourceCopy=structuredClone(boardLong);
const assembled=createExplainer(boardLong,voices,inputShots,'Full storyboard');
assert.deepEqual(assembled.sequence.audio.map(c=>c.start),[.25,12.25,12.75]);
assert.deepEqual(boardLong,sourceCopy);
validateStudio(assembled,voices);
board.master.guide=true;
assert.ok(seedSections(boardLong,voices,'story').every(r=>!r.voice));
const guideBook={renders:[{guides:[{video:footage.id}]}]} as any;
long.sequence.animatic=guideBook;
assert.ok(!explainerPictures(long,[footage]).length);
assert.equal(seedSections(long,[footage],'timeline').length,0);
assert.throws(()=>createExplainer(long,[footage],scenes,'Do not copy a shooting guide'));
const cold=structuredClone(orbit);
cold.shots[0].frameCount=480;
const wide=structuredClone(studio);
wide.workshop={version:1,activeId:cold.id,scenes:[cold]};
const later={...newSection('Camera at 12s',24,192),picture:cameraPicture(cold,cold.shots[0].id,288)};
assert.equal(pictureProblem(wide,later,new Map(),24),'');
const tested=structuredClone(wide);
tested.sequence.clips=[{...plate,start:12,end:20}];
const early=projectObject(cold,link,tested.sequence,motionContext(tested.sequence,plate.id,0));
const nextCamera=createExplainer(wide,[footage],[later],'Second part');
const nextPlate=completeExplainer(nextCamera,pendingActions(nextCamera.sequence.explainer)[0].id,footage.id);
const nextId=nextPlate.sequence.clips[0].id;
assert.deepEqual(projectObject(cold,link,nextPlate.sequence,motionContext(nextPlate.sequence,nextId,0)),early);
console.log('Long takes OK · 8 rates, source in, split camera projection, narration offsets, muted source and Shooting guide exclusion');

// Import through the real script package and link APIs. A derived sequence
// can follow the script across versions without copying the whole session.
import {planSession,applySession} from '../src/models/sessionCommands';
import {manualPackage} from '../src/models/productionPackage';
const screenplay=emptyStudio();
screenplay.brief='ตั้งกล้อง\nตรวจเฟรม';
assert.equal(seedSections(screenplay,assets,'brief').length,2);
const pack=manualPackage('นิด | ตั้งกล้องตรงนี้ | กล้องอยู่ข้างประตู\nตรวจเฟรม');
const refId='localStill';
pack.assets.push({id:refId,type:'image',name:'Reference.png',mimeType:'image/png',sizeBytes:500,checksum:''});
pack.scenes[0].shots[0].referenceAssets=[{assetId:refId,role:'image'}];
for(const command of [{op:'script.import',input:{pack}},{op:'script.relink',refId,assetId:photo.id}] as const)
  screenplay.sequence=applySession(screenplay.sequence,planSession(screenplay.sequence,assets,command));
const scriptRows=seedSections(screenplay,assets,'script');
assert.equal(scriptRows.length,2);
assert.deepEqual(scriptRows[0].picture,{kind:'media',assetId:photo.id,inFrame:0});
const spoken=scriptRows[0].cues[0].sync.line;
assert.equal(spoken.excerpt,'ตั้งกล้องตรงนี้');
const firstPass=createExplainer(screenplay,assets,scriptRows,'Read through');
const secondPass=createExplainer(firstPass,assets,scriptRows,'Read through v2');
assert.equal(secondPass.sequence.session,undefined);
assert.equal(seedSections(secondPass,assets,'script')[0].picture.kind,'media');
assert.ok(sectionTiming(secondPass,assets,scriptRows[0]).lines.some(r=>r.ref.key===spoken.key&&r.ref.revision===spoken.revision));
validateStudio(secondPass,assets);
console.log('Explainer sources OK · brief, imported script, linked still, revision across versions and continuous narration');
