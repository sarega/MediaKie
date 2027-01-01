// Local acceptance for the design library, input authorization and editorial decisions.
// All media and provider callbacks are fixtures. This suite must never contact a service.
import assert from 'node:assert/strict';
import {emptyStudio,studioAssetIds,type ProductionAsset,type ProductionStudio} from '../src/models/assets';
import {addArt,addCharacter,addLook,affectedLooks,currentGrants,emptyHybrid,latestEditions,lookBoundaries,
  resolveLook,stampHybrid,type CharacterBuild,type HybridShot,type Trial} from '../src/models/hybridData';
import {buildBatch,buildModels,buildPart,canRequest,durationExample,forecastVideo,hybridParams,recheckShot,shotPlan,submitHybrid,turnModels,
  type HybridPlan,type HybridSubmit} from '../src/models/hybridPlans';
import {newShot,pickSource,saveShot,selectModel,shotPrice,sourceChoices} from '../src/models/hybridShot';
import {cueValid,hybridProvenance,makeDecision,modelOutcomes,pictureCuts,placeDecision,saveSongCue,takesFor} from '../src/models/hybridStory';
import {validHybrid} from '../src/models/hybridValidation';
import {validateStudio} from '../src/models/production';
import {reconcileTakeJobs,type ShootingTakeStore} from '../src/models/shootingTakes';
import {deliverTakes} from '../src/models/takeDelivery';
import {emptyPlan,type ReferenceTrack} from '../src/models/shooting';
import {SUPPORTED_FPS} from '../src/models/timebase';
import type {GenerationLog} from '../src/types';

globalThis.fetch=async()=>{throw Error('This suite must not use the network.');};
const now=new Date().toISOString(),sequenceId='main',fps=24;
const asset=(id:string):ProductionAsset=>{
  const image=id.startsWith('i-'),audio=id.startsWith('a-');
  const ext=image?'png':audio?'wav':'mp4';
  return {id,name:id,kind:image?'image':audio?'audio':'video',role:image?'character':audio?'voice':'video',
    createdAt:now,source:'imported',tags:[],url:'/library/'+id+'.'+ext,
    metadata:{bytes:500000,width:1280,height:720,mimeType:image?'image/png':audio?'audio/wav':'video/mp4',
      ...(!image?{duration:15,fps}:{})}};
};
const assets=['i-source','i-face','i-body','i-outfit','i-set','i-board','i-actor','i-portrait','i-trial','i-alt','i-prop',
  'v-live','v-output','v-replace','v-turn','v-ai','v-ref','a-master','a-ref'].map(asset);
const byId=(id:string)=>assets.find(a=>a.id===id);
const q=emptyStudio().sequence;
q.audio=[{id:'master',assetId:'a-master',start:0,end:15,offset:0,volume:1,muted:false}];
const base:CharacterBuild={...stampHybrid(),...buildModels[0],turnModel:'veo-3.1',series:'char',baseId:'i-source',
  name:'Ari',description:'A blue coat'};
const allowed=(p:HybridPlan)=>{
  assert.ok(canRequest(p),p.plan.capability.logicalId+' '+JSON.stringify([p.blockers,p.plan.issues]));
  return hybridParams(p.plan,'test-job');
};
for(const model of buildModels){
  for(const turnModel of turnModels){
    const b={...base,...model,turnModel};
    const batch=buildBatch(b,assets,sequenceId,fps);
    assert.deepEqual(batch.map(p=>p.ticket.kind==='build'&&p.ticket.part),['face','body','outfit','turn']);
    for(const p of batch){
      allowed(p);
      assert.equal(p.plan.manifest.length,1);
      assert.equal(p.plan.manifest[0].assetId,base.baseId);
      assert.equal(p.plan.manifest[0].status,'included');
      assert.ok(Number.isFinite(p.plan.costEstimate.credits));
    }
    assert.match(batch[2].direction,/No head/);assert.match(batch[3].direction,/360 degree/);
    const text=buildBatch({...b,baseId:undefined},assets,sequenceId,fps);
    assert.equal(text.length,5);
    assert.equal(text[0].plan.manifest.length,0);
    for(const p of text)allowed(p);
    assert.equal(buildPart(b,'face','i-alt',assets,sequenceId,fps).plan.manifest[0].assetId,'i-alt');
    assert.ok(!canRequest(buildPart(b,'turn','v-ai',assets,sequenceId,fps)));
  }
}
const actor={kind:'actor' as const,name:'Performer',note:'Private grant',files:{base:'i-actor'},generated:[],
  grants:{image:true,performance:true,voice:false}};
let h=addArt({...emptyHybrid(),builds:[base]},actor,'performer');
const performer=h.art[0].id;
h=addCharacter(h,{name:base.name,note:'Continuity',files:{base:'i-source',face:'i-face',body:'i-body',outfit:'i-outfit',turn:'v-turn'},
  generated:['face','body','outfit','turn'],buildId:base.id},base.series,true);
const wardrobe=h.art[0].id,character=h.art[1].id;
assert.equal(h.art[0].kind,'wardrobe');assert.deepEqual(Object.keys(h.art[0].files),['outfit']);
h=addArt(h,{kind:'environment',name:'Room',note:'Day 1',files:{base:'i-set'},angles:['i-alt'],generated:[]});
const environment=h.art[0].id;
h=addArt(h,{kind:'prop',name:'Table',note:'Walnut',files:{base:'i-prop'},generated:[]});
const prop=h.art[0].id;
h=addLook(h,{name:'Day',scope:{kind:'project'},images:['i-board'],values:{palette:'#abcdee',lighting:'Sun',lens:'30 mm'}});
h=addLook(h,{name:'Courtyard',scope:{kind:'sequence',sequenceId},values:{materials:'Wood',atmosphere:'Fog'}});
h=addLook(h,{name:'Scene',scope:{kind:'scene',sequenceId,sceneId:'sc'},values:{lens:'50 mm'}});
h=addLook(h,{name:'Shot',scope:{kind:'shot',sequenceId,shotId:'sh'},values:{direction:'Contrast'}});
h=addLook(h,{name:'Night',scope:{kind:'range',sequenceId,range:[0,120],fps},values:{lighting:'Moon'}});
const source=sourceChoices(q,sequenceId,assets).find(a=>a.id==='v-live');
const draft=pickSource(newShot(h,q,sequenceId,0),source);
const keep=saveShot(h,{...draft,name:'Keep',sceneId:'sc',shotId:'sh',actor:performer,range:[0,120],frameAt:45,stillId:'i-portrait',
  source:{...draft.source,sourceIn:2,duration:13},performance:{expression:'Smile'},environment,environmentView:'i-alt',prop,wardrobe});
assert.equal(keep.look.ids.length,5);
assert.deepEqual(keep.look.values,{palette:'#abcdee',lighting:'Moon',lens:'50 mm',materials:'Wood',atmosphere:'Fog',direction:'Contrast'});
assert.equal(resolveLook(h.looks,keep,120).values.lighting,'Sun');
assert.equal(resolveLook(h.looks,{...keep,sequenceId:'different'}).values.lens,'30 mm');
assert.deepEqual(lookBoundaries(h.looks,{...keep,range:[30,200]}),[120]);
const changed=addLook(h,{name:'Dusk',scope:h.looks[0].scope,values:{lighting:'Orange'},images:[]});
assert.equal(affectedLooks(h,changed,[keep]).length,1);
assert.equal(keep.look.values.lighting,'Moon');assert.equal(keep.look.images[0],'i-board');
assert.deepEqual(resolveLook(changed.looks,keep).images,[]);
assert.equal(latestEditions(changed.looks)[0].version,2);
const restore=addLook(changed,h.looks[0]);
assert.deepEqual(resolveLook(restore.looks,keep).values,keep.look.values);
assert.equal(restore.looks[0].version,3);
const manual={...keep,shotId:undefined};
const localLook=addLook(h,{name:'No board',scope:{kind:'shot',sequenceId,shotId:manual.series},values:{lens:'105 mm'}});
assert.equal(resolveLook(localLook.looks,manual).values.lens,'105 mm');
assert.equal(resolveLook(localLook.looks,{...manual,series:'other-shot'}).values.lens,'50 mm');
assert.equal(resolveLook(localLook.looks,keep).values.lens,keep.look.values.lens);
const trialFor=(shot:HybridShot):Trial=>({...stampHybrid(),shot:shot.id,approvedId:'i-trial',stillId:shot.stillId});
const trial=trialFor(keep);
const final=(s:HybridShot,state=h,sequence=q)=>shotPlan(state,s,sequence,assets,{trial:{...trial,shot:s.id}});
const frame=shotPlan(h,keep,q,assets,{frameModel:base.imageModel,stillId:keep.stillId});
allowed(frame);assert.equal(frame.plan.manifest[0].assetId,keep.stillId);
const held=shotPlan(h,keep,q,assets,{});
assert.ok(!canRequest(held));assert.ok(held.blockers.some(v=>v.includes('Approve')));
const edit=final(keep);
assert.equal(allowed(edit).reference_task_type,'edit');
const forecast=forecastVideo(h,keep,q,assets);
assert.ok(forecast.registry&&!forecast.problems.length&&!forecast.blockers.length);
assert.ok(!('payload' in forecast));
assert.equal(allowed(edit).duration,-1);
assert.ok(durationExample(edit.plan)?.credits>0);
assert.equal(durationExample(edit.plan).seconds,5);
assert.equal(edit.plan.costEstimate.credits,null);
assert.ok(!JSON.stringify(edit).includes('Private grant'));assert.ok(!JSON.stringify(edit).includes('i-actor'));
assert.ok(edit.plan.manifest.some(m=>m.assetId==='i-alt'));
assert.ok(edit.plan.manifest.some(m=>m.assetId==='i-outfit'));
assert.ok(edit.plan.manifest.some(m=>m.assetId==='i-prop'));
assert.ok(!edit.plan.manifest.some(m=>m.assetId==='i-set'));
assert.match(edit.direction,/Smile/);
assert.ok(!edit.plan.manifest.some(m=>m.kind==='audio'));
const extend={...keep,...selectModel('happywan/video-prime/extend')};
assert.equal(allowed(final(extend)).reference_task_type,'extend');
const actorSwap=saveShot({...h,shots:[keep]},{...keep,...selectModel('wan/2-2-animate-replace'),range:[120,240],name:'Recast',intent:'replace',character,frameOnly:true});
assert.equal(actorSwap.version,2);
const swap=final(actorSwap);
assert.equal(forecastVideo(h,actorSwap,q,assets).problems.length,0);
assert.equal(allowed(swap).image_url,byId('i-trial').url);
assert.equal(swap.plan.manifest.length,2);
assert.ok(!canRequest(final({...actorSwap,frameOnly:false})));
assert.ok(!canRequest(final({...actorSwap,character:undefined})));
assert.ok(!canRequest(final({...actorSwap,crowd:true,subject:'left',protect:'right'})));
const motion={...actorSwap,...selectModel('kling-3.0/motion-control')};
allowed(final(motion));
assert.ok(!canRequest(final({...keep,...selectModel(motion.model)})));
const blocked=final({...keep,...selectModel('veo-3.1')});
assert.ok(forecastVideo(h,{...keep,...selectModel('veo-3.1')},q,assets).problems.length);
assert.ok(!canRequest(blocked));assert.ok(blocked.plan.manifest.some(v=>v.kind==='video'&&v.status!=='included'));
assert.ok(!canRequest(final({...keep,model:'no-longer-available'})));
assert.ok(!canRequest(final({...keep,actor:undefined})));
assert.ok(!canRequest(final({...keep,crowd:true,subject:'A'})));
assert.ok(!canRequest(final({...keep,occlusion:true,subject:'A'})));
allowed(final({...keep,crowd:true,subject:'A',protect:'B',occlusion:true,reidentified:true}));
const revoked=addArt(h,{...actor,grants:{...actor.grants,performance:false}},'performer');
assert.equal(currentGrants(revoked,performer).performance,false);
assert.ok(!canRequest(final(keep,revoked)));
assert.ok(!canRequest(final({...keep,audioId:'master'})));
const authorized=addArt(h,{...actor,grants:{...actor.grants,voice:true}},'performer');
const audio=final({...keep,audioId:'master'},authorized);
allowed(audio);assert.equal(audio.plan.manifest.filter(m=>m.kind==='audio').length,1);
const independent=saveShot(h,{...newShot(h,q,sequenceId,10),name:'AI cutaway',intent:'ai',environment,
  ...selectModel('veo-3.1'),frameOnly:true});
assert.equal(allowed(final(independent)).generationType,'REFERENCE_2_VIDEO');
const turn=final({...independent,...selectModel('happywan/video-prime'),frameOnly:false,includeTurn:true,character,
  characterView:'body'});
allowed(turn);assert.ok(turn.plan.manifest.some(m=>m.assetId==='v-turn'));
assert.ok(!turn.plan.manifest.some(m=>m.assetId==='i-face'));
const track:ReferenceTrack={id:'motion',role:'Motion',label:'Motion 2',mute:false,solo:false,locked:false,color:'#ffffff',
  regions:[{id:'r',kind:'media',usage:'reference',assetIds:['v-ref'],inFrame:240,outFrame:360,sourceIn:1,sourceDuration:15}]};
const mixed={...q,shooting:{...emptyPlan(fps),durationFrames:360,tracks:[track]}};
assert.ok(!canRequest(final(independent,h,mixed)));
allowed(final({...independent,useTracks:false},h,mixed));
assert.equal(mixed.shooting.tracks.length,1);
console.log('Build, approval, look inheritance, permissions, casting, Edit, Motion, Replace, Extend, AI and mixed Shooting input checks passed.');

h={...h,shots:[independent,actorSwap,keep],trials:[trial,trialFor(actorSwap),trialFor(independent)]};
recheckShot(edit,h,q,assets);recheckShot(frame,h,q,assets);
assert.throws(()=>recheckShot(edit,{...h,art:revoked.art},q,assets),/permission/);
assert.throws(()=>recheckShot(edit,{...h,trials:[{...trial,id:'replaced',approvedId:'i-alt'}]},q,assets),/changed/);
assert.throws(()=>recheckShot(edit,h,q,assets.map(a=>a.id==='v-live'?{...a,url:'/different-source.mp4'}:a)),/changed/);
assert.ok(validHybrid(h,assets));
assert.ok(!validHybrid({...h,art:[...h.art,h.art[0]]},assets));
assert.ok(!validHybrid({...h,shots:[{...keep,range:[20,20]}]},assets));
assert.ok(!validHybrid({...h,shots:[{...keep,frameAt:120}]},assets));
assert.ok(!validHybrid({...h,trials:[{...trial,approvedId:'v-live'}]},assets));
assert.ok(!validHybrid({...h,art:[{...h.art[0],files:{turn:'i-body'}}]},assets));
const studio:ProductionStudio={...emptyStudio(),hybrid:h,sequence:{...q,binAssetIds:[]}};
validateStudio(studio,assets);
for(const id of ['i-face','i-portrait','i-trial','v-turn','v-live','i-prop','i-actor','i-set','i-alt'])
  assert.ok(studioAssetIds(studio).includes(id));
let store:ShootingTakeStore={snapshots:[],jobs:[]};
const sent:Record<string,unknown>[]=[],prepared:string[]=[];
const fake:HybridSubmit={
  project:'fixture',assets,active:()=>true,
  update:async(fn,save)=>{
    assert.ok(save);store=fn(store);
    validateStudio({...studio,shootingTakes:store},assets);
  },
  prepare:async(snapshot,slot)=>{
    assert.equal(store.snapshots[0].snapshotId,snapshot);
    const media=store.snapshots[0].manifest.find(m=>m.slotId===slot);
    assert.ok(media&&media.kind!=='image');prepared.push(media.assetId);
    return '/library/prepared-'+media.assetId+(media.kind==='video'?'.mp4':'.wav');
  },
  generate:async(prompt,image,video,parameters)=>{
    assert.equal(store.jobs[0].status,'submitting');
    assert.ok(!JSON.stringify(store.snapshots).includes('/library/'));
    assert.ok(parameters.__studioModel);
    assert.equal(image,undefined);assert.equal(video,undefined);
    sent.push(parameters);
  },
};
const reject=(plan:HybridPlan,overrides:Partial<HybridSubmit>={})=>assert.rejects(()=>submitHybrid(plan,{...fake,...overrides}),/Check the references/);
await reject(blocked);await reject(held);await reject(edit,{active:()=>false});
await reject(edit,{assets:assets.filter(v=>v.id!=='v-live')});
await reject(edit,{assets:assets.map(a=>a.id==='v-live'?{...a,url:'/changed.mp4'}:a)});
await reject(buildBatch({...base,baseId:undefined},assets,sequenceId,fps)[1]);
assert.equal(sent.length,0);assert.equal(store.jobs.length,0);
const play=async(p:HybridPlan,file:string,credits:number)=>{
  const id=await submitHybrid(p,fake);
  assert.equal(store.snapshots[0].autoPlace,false);
  assert.deepEqual(store.snapshots[0].hybrid,p.ticket);
  await assert.rejects(()=>submitHybrid(p,fake),/still pending/);
  const unknown=reconcileTakeJobs(store.jobs,[],assets);
  assert.equal(unknown[0].status,'unknown');
  store={...store,jobs:unknown};await assert.rejects(()=>submitHybrid(p,fake),/still pending/);
  const log:GenerationLog={id,timestamp:now,type:p.plan.capability.modality,durationMs:12345,modelId:p.plan.capability.logicalId,modelName:'Offline',provider:'fixture',prompt:p.direction,
    status:'success',mediaUrl:byId(file).url,finalCost:{usd:null,credits,kind:'fixture',source:'fixture'}};
  const output=byId(file);
  output.generationLogId=id;
  const jobs=reconcileTakeJobs(store.jobs,[log],assets);
  assert.equal(jobs[0].status,'ready');
  assert.equal(jobs[0].outputAssetIds[0],file);assert.equal(jobs[0].actualCredits,credits);
  // Try the same completion twice, also after a simulated project reload.
  const refreshed=deliverTakes(studio,{...store,jobs},assets,'fixture');
  store=JSON.parse(JSON.stringify(refreshed.shootingTakes));
  const replay=deliverTakes(refreshed,store,assets,'fixture');
  assert.equal(replay.sequence.clips.length,0);assert.deepEqual(replay.sequence.binAssetIds,[file]);
  validateStudio(replay,assets);return id;
};
for(const [n,p] of buildBatch(base,assets,sequenceId,fps).entries()){
  await play(p,['i-face','i-body','i-outfit','v-turn'][n],2);
}
await play(frame,'i-trial',3);
const editId=await play(edit,'v-output',8);
assert.deepEqual(prepared,['v-live']);
assert.deepEqual(sent.at(-1).reference_video_urls,['/library/prepared-v-live.mp4']);
assert.equal(store.snapshots[0].manifest.find(m=>m.kind==='video').sourceIn,2);
assert.equal(store.snapshots[0].manifest.find(m=>m.kind==='video').sourceOut,7);
assert.equal(takesFor(store,keep.id)[0].assetId,'v-output');
assert.equal(shotPrice(store,keep.id).actual,11);
assert.equal(shotPrice(store,keep.id).reported,2);
assert.equal(shotPrice(store,keep.id).quoted,null);
assert.throws(()=>validateStudio({...studio,shootingTakes:{...store,snapshots:store.snapshots.map(s=>({...s,autoPlace:true}))}},assets));
assert.equal(store.jobs[1].durationMs,12345);
const live=byId('v-live'),out=byId('v-output'),ai=byId('v-ai');
const input={note:'Continuity checked',checks:['Hands','Gaze'],sourceIn:0,status:'selected' as const};
const accept=makeDecision(keep,out,store,input);
assert.equal(accept.requestId,editId);assert.equal(accept.trialId,trial.id);
{
  const history={...h,decisions:[accept,{...accept,status:'rejected' as const,note:'older review'}]};
  const [summary]=modelOutcomes(history,store,sequenceId);
  assert.deepEqual([summary.total,summary.selected,summary.rejected,summary.costPerSelected,summary.secondsPerSelected],
    [1,1,0,8,12.345]);
  assert.deepEqual(modelOutcomes(history,store,'another'),[]);
  const failedSnap={...store.snapshots[0],requestId:'failed',snapshotId:'failed-snap'};
  const [failed]=reconcileTakeJobs([{...store.jobs[0],snapshotId:failedSnap.snapshotId,
    requestId:failedSnap.requestId,status:'pending',outputAssetIds:[],actualCredits:undefined,durationMs:undefined}],
    [{id:'failed',status:'failed',durationMs:1200,error:'Fixture failed https://example.invalid/token',
      finalCost:{credits:2,usd:null,kind:'fixture',source:'fixture'}} as GenerationLog],assets);
  const combined={snapshots:[failedSnap,...store.snapshots],jobs:[failed,...store.jobs]};
  const [all]=modelOutcomes(history,combined,sequenceId);
  assert.deepEqual([all.failed,all.reported,all.costPerSelected,all.secondsPerSelected],[1,2,10,13.545]);
  assert.equal(all.issues[0].message,'Fixture failed [URL]');
  const [unknown]=modelOutcomes(history,{...combined,jobs:[{...failed,actualCredits:undefined},...store.jobs]},sequenceId);
  assert.equal(unknown.costPerSelected,null);
  const [rejected]=modelOutcomes({...history,decisions:[...history.decisions].reverse()},store,sequenceId);
  assert.equal(rejected.rejected,1);assert.equal(rejected.issues[0].message,'older review');
  assert.equal(rejected.costPerSelected,null);
}
assert.equal(makeDecision(keep,live,store,input).requestId,undefined);
const song={sequenceId,audioId:'master',part:'duet' as const,from:0,to:240,singer:'A',character:'Ari',offscreen:false};
const marked=saveSongCue(saveSongCue({...studio,shootingTakes:store},song,true),{...song,from:120,singer:'B',offscreen:true},false);
assert.equal(marked.hybrid.cues.length,2);
assert.ok(marked.sequence.trackStates.A1.locked);
assert.throws(()=>saveSongCue(marked,{...song,to:361},false),/cue must fit/);
const muted={sound:false,allowShort:false};
const liveD=makeDecision(keep,live,store,input);
const original=placeDecision(marked,liveD,live,{...muted,replaceId:''});
assert.ok(original.clipId);validateStudio(original.studio,assets);
assert.throws(()=>placeDecision(original.studio,liveD,live,muted),/already/);
const replace={...muted,replaceId:original.clipId};
const alt=placeDecision(original.studio,accept,out,muted);
assert.equal(alt.destination,'V2');
assert.equal(alt.studio.sequence.clips[0].assetId,live.id);
const locked={...original.studio,sequence:{...original.studio.sequence,trackStates:{V1:{locked:true}}}};
assert.throws(()=>placeDecision(locked,accept,out,replace),/locked/);
const swapped=placeDecision(original.studio,accept,out,replace);
assert.equal(swapped.clipId,original.clipId);
assert.equal(swapped.studio.sequence.clips.length,1);
assert.equal(swapped.studio.sequence.clips[0].assetId,out.id);
assert.deepEqual(swapped.studio.sequence.audio,q.audio);
const moved={...q,audio:q.audio.map(c=>({...c,offset:1}))};
assert.ok(!cueValid(moved,marked.hybrid.cues[0]));
assert.throws(()=>placeDecision({...marked,sequence:moved},liveD,live,muted),/guide changed/);
assert.throws(()=>placeDecision(studio,accept,{...out,metadata:{duration:3}},muted),/does not cover/);
const short=placeDecision(studio,accept,{...out,metadata:{duration:3}},{...muted,allowShort:true});
assert.equal(short.studio.sequence.clips[0].end,3);
const receipt=hybridProvenance(swapped.studio,assets);
assert.equal(receipt.cuts[0].generation.reported,8);
assert.ok(receipt.cuts[0].shot.art.some(v=>v.kind==='wardrobe'));
assert.ok(!JSON.stringify(receipt).includes('/library/'));
const next=placeDecision(original.studio,makeDecision(actorSwap,out,store,input),out,muted);
const third=placeDecision(next.studio,makeDecision(independent,ai,store,input),ai,muted);
const reload:ProductionStudio=JSON.parse(JSON.stringify(third.studio));
validateStudio(reload,assets);assert.deepEqual(reload.sequence.audio,q.audio);
assert.deepEqual(pictureCuts(reload.sequence).map(c=>[c.from,c.to]),[[0,120],[120,240],[240,360]]);
assert.deepEqual(hybridProvenance(reload,assets).cuts.map(c=>c.origin),['live','converted','ai']);
for(const fps of SUPPORTED_FPS){
  const q2={...q,fps},cut=saveShot(h,{...newShot(h,q2,sequenceId,0),name:'New',intent:'ai',...selectModel('veo-3.1')});
  const data={...studio,sequence:q2,hybrid:{...h,shots:[cut,...h.shots]}};
  const result=placeDecision(data,makeDecision(cut,ai,store,input),ai,muted);
  assert.equal(pictureCuts(result.studio.sequence)[0].to,cut.range[1]);
  validateStudio(result.studio,assets);
}
console.log('Offline delivery, costs, duplicate/unknown recovery, cue drift, V1/V2, replacement, fps, reopen and source records passed.');
