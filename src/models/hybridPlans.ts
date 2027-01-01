import type {ProductionAsset,ProductionSequence} from './assets';
import {type CharacterBuild,type CharacterPart,type HybridProduction,type HybridShot,type HybridTicket,
  type Trial,currentGrants,resolveArt} from './hybridData';
import {type ReferenceRole,type ReferenceTrack,type ShootingPlan,emptyPlan} from './shooting';
import {type GenerationPlan,compileShootingPlan} from './shootingCompiler';
import {buildShootingSubmitParams,getShootingCapability,resolveShootingRegistryModel} from './shootingModels';
import {videoTask} from './shootingVideoRoutes';
import {videoWirePreview} from './shootingWire';
import {restrictedAudio} from './soundPlan';
import {clipSpeed} from './sequence';
import {createTakeFromPlan,transitionTakeJob,failSubmission,type ShootingTakeStore} from './shootingTakes';
import {prepareTakeMedia} from './shootingMedia';
import {createLocalId} from '../lib/localId';
import {cueMatches,takeIssue} from './hybridShot';
import {estimateCost} from './registry';

export const buildModels=[
  {label:'Nano Banana Pro',imageModel:'nano-banana-pro-i2i-image-to-image:image-to-image',textModel:'nano-banana-pro-text-to-image:text-to-image'},
  {label:'Nano Banana 3',imageModel:'nano-banana-3-edit:image-to-image',textModel:'nano-banana-3:text-to-image'},
  {label:'Seedream 4.5',imageModel:'seedream-4-5-edit:image-edit',textModel:'seedream-4-5:text-to-image'},
];
export const turnModels=['veo-3.1','happywan/video','happywan/video-prime'];
export type InputRef={id:string;role:ReferenceRole;name:string;sourceIn?:number;duration?:number};
export type HybridPlan={plan:GenerationPlan;ticket:HybridTicket;direction:string;blockers:string[]};
type Compile={
  ticket:HybridTicket;sequenceId:string;fps:number;ratio:ProductionSequence['ratio'];range:[number,number];
  model:string;resolution?:string;refs:InputRef[];direction:string;assets:ProductionAsset[];
  tracks?:ReferenceTrack[];problems?:string[];
};
export function referenceTracks(refs:InputRef[],range:[number,number],assets:ProductionAsset[],fps:number):ReferenceTrack[]{
  return refs.map((ref,i)=>{
    const asset=assets.find(a=>a.id===ref.id),timed=asset?.kind==='audio'||asset?.kind==='video';
    const id='hybrid-'+String(i)+'-'+ref.id.slice(0,55);
    return {id,role:ref.role,label:ref.name.slice(0,80),mute:false,solo:false,locked:false,color:'#2dd4bf',
      regions:[{id:id+'-region',kind:'media',usage:'reference',assetIds:[ref.id],inFrame:range[0],
        outFrame:ref.duration===undefined?range[1]:Math.min(range[1],range[0]+Math.max(1,Math.round(ref.duration*fps))),
        sourceIn:ref.sourceIn??0,...(timed?{sourceDuration:asset.metadata.duration}:{})}]};
  });
}
function compile(input:Compile):HybridPlan{
  const {refs,range,assets,fps,ratio,sequenceId,model,direction,ticket}=input;
  const found=getShootingCapability(model);
  // Removed catalog entries must never be submitted under a replacement ID.
  // Still render the files in a blocked preview so an old shot can be edited.
  const cap=found??getShootingCapability(ticket.kind==='clip'?'veo-3.1':buildModels[0].imageModel);
  const tracks=input.tracks??[];
  const extra=referenceTracks(refs,range,assets,fps);
  if(tracks.some(t=>t.solo))extra.forEach(t=>t.solo=true);
  const plan:ShootingPlan={...emptyPlan(fps),durationFrames:range[1],tracks:[...extra,...tracks]};
  const result=compileShootingPlan({plan,assets,sequenceId,ratio,resolution:input.resolution??cap.defaultResolution,
    requestRange:range,modelId:cap.logicalId,directionText:direction});
  const blockers=[...(input.problems??[])];
  if(!found)blockers.push('Shooting model unavailable.');
  if(refs.some(ref=>!result.manifest.some(m=>m.assetId===ref.id&&m.status==='included'))||
    result.manifest.some(m=>m.status==='omitted'||m.status==='excluded'))
    blockers.push('Some selected references cannot be sent. Change the model or the selection.');
  if(result.status!=='blocked'){
    try{hybridParams(result,'preview');}catch(e){blockers.push(e.message);}
  }
  return {plan:result,blockers,ticket,direction};
}
export function hybridParams(plan:GenerationPlan,requestId:string){
  const {capability,payload,manifest,compiledPrompt}=plan;
  const params=buildShootingSubmitParams({capability,payload,requestId,noMusic:true});
  if(capability.modality==='video')videoWirePreview(capability,resolveShootingRegistryModel(capability,payload),manifest,params,compiledPrompt);
  return params;
}
// "Auto" length remains -1 on the wire. A clearly labelled local example
// gives the director a budget reference, never a guaranteed spend.
export function durationExample(plan:GenerationPlan){
  const {capability:cap,payload}=plan;
  if(!plan.costEstimate.unknown||cap.durationPolicy!=='auto'||plan.status==='blocked')return;
  const refs=plan.manifest.filter(m=>m.kind==='video'&&m.status==='included');
  if(refs.length!==1)return;
  const duration=Math.round(refs[0].clipDurationSec);
  try{
    const model=resolveShootingRegistryModel(cap,payload);
    const params=hybridParams(plan,'preview');
    if(Number(params.duration)!==-1)return;
    const result=estimateCost(model,model.mappings[0].provider,
      {...params,duration,__sourceVideoMetadata:[{duration:refs[0].clipDurationSec}]},'video',refs[0].clipDurationSec);
    if(Number.isFinite(result.credits))return {seconds:duration,credits:result.credits};
  }catch{return;}
}
const instructions:Record<CharacterPart,string>={
  base:'Create one original character design. Full body facing forward, head through shoes visible, neutral standing pose, plain gray studio background.',
  face:'Create one casting reference sheet of this exact person. Three aligned head and shoulder portraits, straight front, three-quarter and true profile. Preserve bone structure, skin texture, expression and hair. Equal scale.',
  body:'One full body turnaround sheet showing the same person head to toe in three panels: front, side and back. Preserve proportions, face, hair, palette and exact costume details. Neutral pose and equal scale.',
  outfit:'Wardrobe reference only. Show the exact complete outfit in three equal views: front, side and back on invisible dress forms. Clothing, footwear and accessories only. No head, face, visible body, skin, hands, model or mannequin. Preserve seams, fastenings, materials and colors.',
  turn:'Make one continuous full 360 degree character turnaround. Fixed camera, level horizon, fixed distance and focal length, full figure including shoes always visible. The subject stands still on a slowly rotating turntable, returns precisely to the initial pose and angle. Preserve identity, body proportions, clothing, colors and light. No zoom, cuts, speech or music.',
};
export function buildPart(b:CharacterBuild,part:CharacterPart,baseId:string|undefined,assets:ProductionAsset[],
  sequenceId:string,fps:number):HybridPlan{
  const input=part!=='base';
  const model=part==='turn'?b.turnModel:input?b.imageModel:b.textModel;
  const direction=[instructions[part],b.description.trim(),part==='turn'?'Plain studio background.':'Neutral, even studio lighting. No text, labels, borders or watermark.'].filter(Boolean).join(' ');
  const source=assets.find(a=>a.id===baseId);
  return compile({ticket:{kind:'build',owner:b.id,part},model,sequenceId,fps,
    range:[0,Math.round(8*fps)],ratio:part==='turn'||!input?'9:16':'16:9',assets,direction,
    refs:input&&source?[{id:baseId,name:b.name,role:'Character'}]:[],
    problems:input&&source?.kind!=='image'?['Choose a full-body image first.']:[]});
}
export function buildBatch(b:CharacterBuild,assets:ProductionAsset[],sequenceId:string,fps:number,baseId=b.baseId,parts?:CharacterPart[]){
  // Text-only builds have a reserved future source for quoting. A real
  // asset, fresh limits and the same model are required before submission.
  const placeholder:ProductionAsset={id:'expected-'+b.id,kind:'image',name:b.name,role:'character',source:'imported',
    url:'',tags:[],metadata:{width:768,height:1360,mimeType:'image/jpeg'},createdAt:b.createdAt};
  const list:CharacterPart[]=parts??[...(!baseId?['base' as const]:[]),'face','body','outfit','turn'];
  const sources=baseId?assets:[...assets,{...placeholder,url:'/library/expected.jpg'}];
  return list.map(part=>buildPart(b,part,baseId??placeholder.id,sources,sequenceId,fps));
}
export function artRefs(h:HybridProduction,s:HybridShot,video=false){
  const refs:InputRef[]=[];
  const add=(id:string,name:string,role:ReferenceRole)=>{
    if(id&&!refs.some(r=>r.id===id))refs.push({id,name,role});
  };
  if(s.compositionId)add(s.compositionId,'Composition','Composition');
  for(const a of resolveArt(h,s)){
    if(!a||a.kind==='actor')continue;
    const {base,face,body,outfit}=a.files;
    if(a.kind==='character'){
      if(s.characterView)add(a.files[s.characterView],a.name,'Character');
      else {add(face||base,a.name,'Character');add(body,a.name,'Appearance');}
      if(video&&s.includeTurn)add(a.files.turn,a.name+' 360°','Character');
    }else if(a.kind==='wardrobe')add(outfit||base,a.name,'Wardrobe');
    else if(a.kind==='environment')add(a.angles?.includes(s.environmentView)?s.environmentView:base,a.name,'Location');
    else add(base,a.name,'Object');
  }
  for(const id of s.look.images)add(id,'Art direction','Style');
  return refs;
}
export function directionFor(h:HybridProduction,s:HybridShot){
  const intent={keep:'Keep the exact original actor, face, expressions, hand gestures and performance timing.',
    replace:'Replace only the specified performer with the approved character. Transfer the original timing, gaze, expression, body language, hand gestures and contact points.',
    ai:'Create a new shot following the approved art direction.',
    location:'An empty environment. Preserve spatial continuity and camera movement. Do not introduce people.'}[s.intent];
  return [intent,s.task==='extend'?'Continue naturally from the final frame of the supplied clip.':'',
    s.subject?'Target performer: '+s.subject:'',s.protect?'Keep unchanged: '+s.protect:'',
    ...resolveArt(h,s).filter(a=>a&&a.kind!=='actor').map(a=>a.kind+' — '+a.name+(a.note?' · '+a.note:'')),
    ...Object.entries(s.look.values).map(([k,v])=>k+' — '+v),
    ...Object.entries(s.performance).filter(([,v])=>v).map(([k,v])=>k+' — '+v),
    s.direction.trim(),'No added music.'].filter(Boolean).join('\n');
}
export function rightsIssues(h:HybridProduction,s:HybridShot,clip:boolean){
  const issues:string[]=[];
  if(s.intent==='replace'&&!s.character)issues.push('Choose a replacement character.');
  if(s.intent!=='ai'&&!s.source)issues.push('Choose a performance or location take.');
  if(s.source&&s.intent!=='location'){
    const grant=currentGrants(h,s.actor);
    if(!grant?.image||clip&&!grant.performance)issues.push('Check permission for the actor’s image and performance.');
    if(clip&&s.audioId&&!grant?.voice)issues.push('Check permission to send this voice.');
    if(s.crowd&&(!s.subject.trim()||!s.protect.trim()))issues.push('Identify the target and the people to keep.');
    if(s.occlusion&&(!s.reidentified||!s.subject.trim()))issues.push('Identify the performer again after the obstruction.');
  }
  return issues;
}
export function shotPlan(h:HybridProduction,s:HybridShot,q:ProductionSequence,assets:ProductionAsset[],
  options:{frameModel?:string;stillId?:string;trial?:Trial}):HybridPlan{
  const frame=!!options.frameModel;
  const trial=options.trial;
  const model=options.frameModel??s.model;
  const issues=rightsIssues(h,s,!frame);
  const cap=getShootingCapability(model);
  if(s.fps!==q.fps)issues.push('Sequence format changed. Review the shot again.');
  if(!cueMatches(q,s.source))issues.push('The guide changed. Choose its start again or select a free take.');
  if(!frame&&(!cap||cap.modality!=='video'||videoTask(cap)!==s.task))issues.push('The selected video task changed. Review the shot.');
  if((s.intent==='keep'||s.intent==='location')&&['replace','motion'].includes(s.task))
    issues.push('This task changes the performer. Choose Edit to keep the actor.');
  const issue=takeIssue(s,assets);
  if(issue)issues.push(issue);
  if(!frame&&(!trial||trial.shot!==s.id||!assets.some(a=>a.id===trial.approvedId&&a.kind==='image')))
    issues.push('Approve a test frame for this shot first.');
  if(frame&&s.source&&!options.stillId)issues.push('Capture a frame from this take first.');
  const refs:InputRef[]=[];
  if(frame&&options.stillId)refs.push({id:options.stillId,role:'Composition',name:'Source frame'});
  if(!frame&&s.source){
    const src=s.source;
    const asset=assets.find(a=>a.id===src.assetId);
    const span=(s.range[1]-s.range[0])/s.fps;
    if(!asset||asset.kind!=='video'||src.sourceIn+span>asset.metadata.duration+0.001||span>src.duration+0.001)
      issues.push('The source does not cover this range. Adjust In, Out or the phone alignment.');
    refs.push({id:src.assetId,role:'Motion',name:'Performance',sourceIn:src.sourceIn,duration:span});
  }
  if(!frame&&trial)refs.push({id:trial.approvedId,name:'Approved frame',role:'Character'});
  if(frame||!s.frameOnly)refs.push(...artRefs(h,s,!frame));
  if(!frame&&s.frameOnly&&s.includeTurn)issues.push('Choose separate design references to include the turntable.');
  if(!frame&&s.audioId){
    const clip=q.audio.find(a=>a.id===s.audioId);
    const duration=(s.range[1]-s.range[0])/s.fps;
    const at=s.range[0]/s.fps;
    if(!clip||clipSpeed(clip)!==1||at+1e-6<clip.offset||clip.start+at-clip.offset+duration>clip.end+0.001)
      issues.push('Choose an unretimed audio clip covering the entire shot.');
    else refs.push({id:clip.assetId,role:'Sound',name:'Audio reference',sourceIn:Math.max(0,clip.start+at-clip.offset),duration});
  }
  const imageOnly=frame&&!refs.length;
  const result=compile({ticket:frame?{kind:'frame',owner:s.id,stillId:options.stillId}:{kind:'clip',owner:s.id,trialId:trial?.id},
    model:imageOnly?buildModels.find(v=>v.imageModel===model)?.textModel??model:model,assets,sequenceId:s.sequenceId,
    fps:s.fps,ratio:q.ratio,range:s.range,resolution:frame?undefined:s.resolution,problems:issues,refs,
    tracks:!frame&&s.useTracks?q.shooting?.tracks:undefined,
    direction:(frame?'Produce one still test frame. Preserve framing, performance and spatial relationships.\n':'')+directionFor(h,s)});
  const included=result.plan.manifest.filter(m=>m.status==='included');
  if(!frame&&s.intent==='ai'&&s.task!=='reference')result.blockers.push('Choose Reference for a new AI shot.');
  if(included.some(m=>m.kind==='audio'&&restrictedAudio(q,m.assetId)))result.blockers.push('Local voice guide. Return it to Preview before submitting.');
  if(s.actor&&!currentGrants(h,s.actor)?.voice&&included.some(m=>m.kind==='audio'))result.blockers.push('Check permission to send this voice.');
  if(!frame&&(s.crowd||s.occlusion)&&cap?.mediaOnly)result.blockers.push('Choose a model that can receive the instructions for this group.');
  return result;
}

export type HybridSubmit={
  project:string;assets:ProductionAsset[];generate:(prompt:string,image?:string,video?:string,params?:Record<string,any>)=>Promise<void>;
  update:(fn:(state:ShootingTakeStore)=>ShootingTakeStore,flush?:boolean)=>Promise<void>;
  prepare:(snapshotId:string,slotId:string)=>Promise<string>;active:()=>boolean;
};
export function canRequest(p:HybridPlan){return p.plan.status!=='blocked'&&!p.blockers.length;}
// The confirmation is for these files, cuts, permissions and cost only.
// A delayed project refresh must not silently change the provider request.
export function recheckShot(p:HybridPlan,h:HybridProduction,q:ProductionSequence,assets:ProductionAsset[]){
  const {ticket}=p;
  if(ticket.kind==='build')return;
  const s=h?.shots.find(v=>v.id===ticket.owner);
  const message='The shot or its inputs changed. Review the request again.';
  if(!s)throw Error(message);
  const actual=shotPlan(h,s,q,assets,ticket.kind==='clip'?
    {trial:h.trials.find(t=>t.shot===s.id)}:{frameModel:p.plan.capability.logicalId,stillId:s.stillId});
  if(!canRequest(actual)||JSON.stringify(actual.ticket)!==JSON.stringify(ticket)||
      JSON.stringify(actual.plan)!==JSON.stringify(p.plan))throw Error(actual.blockers[0]||message);
}
// For a compatibility estimate before the test image exists, reserve a
// single image slot. Never expose a submittable payload from this function.
export function forecastVideo(h:HybridProduction,s:HybridShot,q:ProductionSequence,assets:ProductionAsset[]){
  const expected:ProductionAsset={id:'future-'+s.id,name:'Test frame',source:'imported',kind:'image',role:'storyboard',
    createdAt:s.createdAt,tags:[],url:'/library/expected.png',metadata:{mimeType:'image/png'}};
  const trial:Trial={id:'forecast',createdAt:s.createdAt,shot:s.id,approvedId:expected.id};
  const {plan,blockers}=shotPlan(h,s,q,[...assets,expected],{trial});
  const problems=plan.issues.filter(i=>i.severity==='blocker');
  let registry:ReturnType<typeof resolveShootingRegistryModel>;
  try{registry=resolveShootingRegistryModel(plan.capability,plan.payload);}catch{}
  return {problems,blockers,registry,credits:plan.costEstimate.credits,sample:durationExample(plan)};
}
export async function submitHybrid(p:HybridPlan,d:HybridSubmit){
  if(!d.active()||!canRequest(p)||p.plan.manifest.some(m=>m.status==='included'&&
    (!d.assets.some(a=>a.id===m.assetId&&a.url===m.url&&a.kind===m.kind)||!m.url)))
    throw Error('Check the references before generating.');
  const requestId='shoot-'+createLocalId();
  const params=hybridParams(p.plan,requestId);
  const clip=p.ticket.kind==='clip';
  const {snapshot,job}=createTakeFromPlan({plan:p.plan,projectId:d.project,requestId,
    target:clip?'V1':'Storyboard',directionText:p.direction});
  snapshot.shotId=p.ticket.owner;snapshot.hybrid=p.ticket;snapshot.autoPlace=false;
  await d.update(current=>{
    if(current.jobs.some(j=>['submitting','pending','unknown'].includes(j.status)&&current.snapshots.some(s=>
      s.snapshotId===j.snapshotId&&s.hybrid?.owner===p.ticket.owner&&s.hybrid.kind===p.ticket.kind&&
      (s.hybrid.kind!=='build'||p.ticket.kind==='build'&&s.hybrid.part===p.ticket.part))))
      throw Error('An earlier submission is still pending. Check Activity before retrying.');
    return {...current,snapshots:[snapshot,...current.snapshots],jobs:[transitionTakeJob(job,'submitting'),...current.jobs]};
  },true);
  try{
    const prepared=await prepareTakeMedia(snapshot,d.assets,params,slot=>d.prepare(snapshot.snapshotId,slot));
    if(!d.active())throw Error('Project closed before submission.');
    await d.generate(p.plan.compiledPrompt,undefined,undefined,prepared);
    return requestId;
  }catch(e){
    const message=String(e?.message||'Submit failed').replace(/https?:\/\/\S+/g,'[URL]');
    await d.update(current=>failSubmission(current,requestId,message),true);
    throw Error(message);
  }
}
