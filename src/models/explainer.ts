import {withTiming} from './motionKeys';
import type {ProductionAsset,ProductionSequence,ProductionStudio,SequenceClip} from './assets';
import {validNarrator,type Narrator} from './narration';
import {validAnimation,type AnimationPicture} from './animationScene';
import type {CameraScene} from './cameraLab';
import {createLocalId} from '../lib/localId';
import {fields,identifier,integer,line,validMotionMedia} from './motionData';
import {applyMotion,defaultCue,MAX_MOTION_SECONDS,motionContext,motionTarget,resolveMotion,validCues,type MotionCue} from './motion';
import {validClipParameter,clipSpeedRange} from './clipControls';
import {newSequence,sequenceIdentity} from './namedSequences';
import {clipSpeed,sequenceLayout} from './sequence';
import {sequenceContentHash,registerHierarchyNode} from './storyHierarchy';
import {fpsExact,frameToAudioSample,frameToSeconds,secondsToFrame,SUPPORTED_FPS,type SequenceFps} from './timebase';
import {projectDimensions} from './projectFormat';
import {stableHash} from './sessionAgent';
import {localMotion} from './motionAgent';
import {motionScript,scriptLines,timingSources} from './motionSync';
import {workshopVideos} from './shootingReferences';
import {validProductionDirector,type ProductionDirectorBrief} from './productionDirector';

export type Picture=
  |AnimationPicture
  |{kind:'media';assetId:string;inFrame:number;speed?:number;muted?:boolean}
  |{kind:'matte';color:string}
  |{kind:'camera';sceneId:string;shotId:string;stamp:string;inFrame?:number};
type Origin={sceneId:string;shotId:string;revision:string;panelOffset?:number};
export type ExplainerRow={
  id:string;included:boolean;title:string;frames:number;picture:Picture;cues:MotionCue[];
  narration?:string;
  origin?:Origin;voice?:{assetId:string;sample:number;stamp?:string};
};
export type ExplainerPlan={
  takeId?:string;
  motionRef?:import("./motionDocument").MotionRef;
  narrator?:Narrator;
  director?:ProductionDirectorBrief;
  version:1;name:string;fps:SequenceFps;width:number;height:number;sourceId:string;sourceRevision:number;
  sourceHash:string;rows:ExplainerRow[];completed:string[];
};
export type ExplainerAction={id:string;row:ExplainerRow;offsetFrame:number;plate:boolean};
export type SeedMode='brief'|'story'|'script'|'timeline'|'prompts'|'write';
export const maxSections=100;
export const matte=():Picture=>({kind:'matte',color:'#122333'});
const pictureId=(r:ExplainerRow)=>'exv_'+r.id;
const graphicId=(r:ExplainerRow)=>'exm_'+r.id;
const withOptional=(v:any,key:string)=>v?.[key]===undefined?[]:[key];
const title=(s:string,n=100)=>line(s,n)&&!!s.trim();
const clean=(s:string)=>s.replace(/\s+/g,' ').trim().slice(0,100);
const clampFrames=(n:number,fps:SequenceFps)=>Math.min(Math.max(2,n),secondsToFrame(MAX_MOTION_SECONDS,fps));
// Template overlays use the existing twelve-second cue clock. Standalone
// procedural plates can stretch further when the delivered line runs long.
export const sectionMax=(row:ExplainerRow,fps:SequenceFps)=>secondsToFrame(
  row?.picture?.kind==='animation'&&row?.cues?.length===0?45:MAX_MOTION_SECONDS,fps);
const digest=(s:string)=>typeof s==='string'&&/^[a-f0-9]{16}_[a-f0-9]{1,12}$/.test(s);
const isPicture=(a:ProductionAsset)=>a?.kind==='image'||a?.kind==='video';
// Workshop guide renders are inputs to Shooting. Only freshly approved
// Camera Lab Look passes and user-selected media belong on this new V1.
export function explainerPictures(studio:ProductionStudio,assets:ProductionAsset[]){
  const guides=workshopVideos(studio.sequence,studio);
  return assets.filter(a=>isPicture(a)&&!guides.has(a.id)&&!a.tags?.includes('Motion'));
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

// Render short sections independently, keeping the full source clock even if
// cutting on a 12-second boundary would otherwise leave a single frame.
export function sectionParts(frames:number,fps:SequenceFps){
  const maximum=secondsToFrame(MAX_MOTION_SECONDS,fps);
  const parts:{first:number;length:number}[]=[];
  if(!Number.isSafeInteger(frames)||frames>maximum*maxSections)throw Error('Use up to 100 shots in one plan.');
  const n=Math.max(2,frames);
  for(let first=0;first<n;){
    const remaining=n-first;
    const length=remaining===maximum+1?maximum-1:Math.min(remaining,maximum);
    parts.push({first,length});first+=length;
  }
  return parts;
}
export function cameraPicture(scene:CameraScene,shotId:string,inFrame=0):Picture{
  // A Project ZIP rewrites local media roots. Preserve the dependency
  // identity across that move while accounting for geometry and camera keys.
  const stamp=stableHash(JSON.stringify(scene,(key,v)=>['glbUrl','modelUrl'].includes(key)&&typeof v==='string'?v.split('/').at(-1):v));
  return {kind:'camera',sceneId:scene.id,shotId,stamp,...(inFrame&&{inFrame})};
}
export function stageFor(studio:ProductionStudio,picture:Picture){
  if(picture.kind!=='camera')return;
  const scene=studio.workshop?.scenes.find(s=>s.id===picture.sceneId);
  const shot=scene?.shots.find(k=>k.id===picture.shotId);
  if(!shot)return;
  return {scene,shot};
}
export function validPicture(p:any,media:Map<string,ProductionAsset>){
  if(p?.kind==='animation')return validAnimation(p);
  if(p?.kind==='media')return fields(p,['kind','assetId','inFrame',...withOptional(p,'speed'),...withOptional(p,'muted')])&&
    identifier(p.assetId)&&isPicture(media.get(p.assetId))&&Number.isFinite(p.inFrame)&&p.inFrame>=0&&p.inFrame<=864000&&
    (p.speed===undefined||validClipParameter(p.speed,clipSpeedRange))&&(p.muted===undefined||typeof p.muted==='boolean');
  if(p?.kind==='matte')return fields(p,['kind','color'])&&typeof p.color==='string'&&/^#[\da-f]{6}$/i.test(p.color);
  return p?.kind==='camera'&&fields(p,['kind','sceneId','shotId','stamp',...withOptional(p,'inFrame')])&&
    (p.inFrame===undefined||integer(p.inFrame,0,864000))&&
    identifier(p.sceneId)&&identifier(p.shotId)&&digest(p.stamp);
}
export function validExplainer(v:any,media:Map<string,ProductionAsset>):v is ExplainerPlan{
  if(!fields(v,['version','name','fps','width','height','sourceId','sourceRevision','sourceHash','rows','completed',...withOptional(v,'narrator'),...withOptional(v,'director'),...withOptional(v,'motionRef'),...withOptional(v,'takeId')])||
     (v.takeId!==undefined&&(typeof v.takeId!=='string'||!/^[a-f0-9-]{36}$/.test(v.takeId)))||
     v.motionRef!==undefined&&(!fields(v.motionRef,['id','revision'])||typeof v.motionRef.id!=='string'||
       !/^motion_[a-f0-9-]{36}$/.test(v.motionRef.id)||!integer(v.motionRef.revision,1,Number.MAX_SAFE_INTEGER))||
     (v.director!==undefined&&!validProductionDirector(v.director))||
     (v.narrator!==undefined&&!validNarrator(v.narrator))||
     v.version!==1||!title(v.name,200)||!SUPPORTED_FPS.includes(v.fps)||!identifier(v.sourceId)||
     !integer(v.width,1,32768)||!integer(v.height,1,32768)||!integer(v.sourceRevision,1,Number.MAX_SAFE_INTEGER)||
     !digest(v.sourceHash)||!Array.isArray(v.rows)||!v.rows.length||v.rows.length>maxSections||
     !Array.isArray(v.completed)||v.completed.length>v.rows.length*2||new Set(v.completed).size!==v.completed.length)return false;
  return validExplainerRows(v,media);
}
export function validExplainerRows(v:{rows:ExplainerRow[];fps:SequenceFps;completed:string[]},media:Map<string,ProductionAsset>){
  if(!Array.isArray(v.rows)||!v.rows.length||v.rows.length>maxSections)return false;
  const jobs=new Set<string>();
  const ids=new Set<string>();
  for(const r of v.rows){
    if(!fields(r,['id','included','title','frames','picture','cues',...withOptional(r,'origin'),...withOptional(r,'voice'),...withOptional(r,'narration')])||
      (r.narration!==undefined&&!line(r.narration,500))||
      typeof r.id!=='string'||!/^[\w-]{1,80}$/.test(r.id)||ids.has(r.id)||typeof r.included!=='boolean'||
      !title(r.title)||!integer(r.frames,2,sectionMax(r,v.fps))||
      !validPicture(r.picture,media)||!Array.isArray(r.cues)||
      r.cues.length&&(!validCues(r.cues,r.frames)||!validMotionMedia(r.cues,media)))return false;
    ids.add(r.id);
    if(r.voice!==undefined&&(!fields(r.voice,['assetId','sample',...withOptional(r.voice,'stamp')])||
      r.voice.stamp!==undefined&&!digest(r.voice.stamp)||!identifier(r.voice.assetId)||
      media.get(r.voice.assetId)?.kind!=='audio'||!integer(r.voice.sample,0,4147200000)))return false;
    if(r.origin!==undefined&&(!fields(r.origin,['sceneId','shotId','revision',...withOptional(r.origin,'panelOffset')])||
      r.origin.panelOffset!==undefined&&!integer(r.origin.panelOffset,0,864000)||
      ![r.origin.sceneId,r.origin.shotId,r.origin.revision].every(identifier)))return false;
    if(r.included){
      jobs.add(pictureId(r));
      if(r.cues.length)jobs.add(graphicId(r));
    }
  }
  return jobs.size>0&&v.completed.every(id=>jobs.has(id));
}

export function newSection(text:string,fps:SequenceFps,frames=secondsToFrame(4,fps)):ExplainerRow{
  const title=clean(text)||'Title';
  frames=clampFrames(frames,fps);
  return {id:createLocalId(),title,frames,included:true,picture:matte(),cues:[defaultCue('title',frames,title)]};
}

export function resizeSection(row:ExplainerRow,frames:number,fps:SequenceFps){
  const n=Math.min(sectionMax(row,fps),Math.max(2,Math.round(frames)));
  return {...row,frames:n,cues:row.cues.map(c=>{
    const start=Math.min(n-1,Math.round(n*c.start/row.frames));
    const end=Math.min(n,Math.round(n*(c.start+c.duration)/row.frames));
    const duration=Math.max(1,end-start);
    if(c.sync?.locked&&(c.start!==start||c.duration!==duration))throw Error('Unlock cue timing before resizing.');
    if(c.follow&&n!==row.frames)throw Error('Detach the pointer before resizing.');
    return withTiming(c,{start,duration});
  })};
}

export function seedSections(studio:ProductionStudio,assets:ProductionAsset[],mode:SeedMode,input=''){
  const q=studio.sequence,{fps}=q;
  const media=new Map(assets.map(a=>[a.id,a]));
  const available=new Set(explainerPictures(studio,assets).map(a=>a.id));
  const rows:ExplainerRow[]=[];
  const make=(text:string,frames?:number)=>newSection(text,fps,frames);
  const attach=(r:ExplainerRow,id:string,inFrame=0)=>{
    const a=media.get(id);
    if(!available.has(id))return r;
    r.picture={kind:'media',assetId:id,inFrame};
    if(a.kind==='video'&&a.metadata.duration){
      const remaining=secondsToFrame(a.metadata.duration,fps)-inFrame;
      if(remaining<r.frames)return resizeSection(r,remaining,fps);
    }
    return r;
  };
  if(mode==='story'){
    for(const scene of studio.scenes){
      const board=studio.storyboard?.scenes.find(b=>b.sceneId===scene.id);
      const panels=board?.cuts[board.active]??[];
      const shots=studio.shots.filter(s=>s.sceneId===scene.id);
      const cut=panels.length?panels:shots.map(s=>({shotId:s.id,frames:secondsToFrame(s.duration,fps),stillId:''}));
      let panelFrame=0;
      for(const panel of cut){
        const panelStart=panelFrame;
        panelFrame+=panel.frames;
        const shot=shots.find(s=>s.id===panel.shotId);
        if(!shot)continue;
        const count=panels.length?secondsToFrame(frameToSeconds(panelFrame,board.fps),fps)-
          secondsToFrame(frameToSeconds(panelStart,board.fps),fps):panel.frames;
        const text=shot.title||shot.dialogue||shot.action;
        const camera=board?.cameras.find(l=>l.shotId===shot.id);
        const stage=studio.workshop?.scenes.find(s=>s.id===camera?.sceneId);
        const preferred=[shot.approvedAssetId,panel.stillId].find(id=>id&&available.has(id));
        const take=stage?.shots.find(k=>k.id===camera.cameraId);
        const src=media.get(preferred);
        const limit=src?.kind==='video'&&src.metadata.duration?secondsToFrame(src.metadata.duration,fps):
          !preferred&&take?secondsToFrame(frameToSeconds(take.frameCount,stage.fps),fps):count;
        const revision=stableHash(JSON.stringify([shot,panel]));
        for(const {first,length} of sectionParts(Math.min(count,limit),fps)){
          const r=make(text,length);
          r.origin={sceneId:scene.id,shotId:shot.id,revision,...(first&&{panelOffset:first})};
          const excerpt=scriptLines(shot.dialogue)[0];
          if(excerpt)r.cues[0].sync={locked:false,line:{key:'dialogue:'+scene.id+':'+shot.id+':0',revision:'shot',excerpt}};
          if(board?.master&&!board.master.guide){
            const {assetId,startSample}=board.master;
            const a=media.get(assetId);
            const sample=startSample+frameToAudioSample(panelStart,panels.length?board.fps:fps)+frameToAudioSample(first,fps);
            if(a?.kind==='audio'&&(!a.metadata.duration||sample<Math.round(a.metadata.duration*48000)))
              r.voice={assetId,sample};
          }
          if(preferred)rows.push(attach(r,preferred,src?.kind==='video'?first:0));
          else if(take)rows.push({...r,picture:cameraPicture(stage,take.id,first)});
          else rows.push(attach(r,shot.storyboardAssetId||shot.referenceAssetIds.find(id=>media.get(id)?.kind==='image')));
        }
      }
    }
  }else if(mode==='script'){
    const doc=motionScript(studio,q);
    for(const scene of doc?.source.scenes??[])for(const shot of scene.shots){
      const slot=doc.slots.find(item=>item.shotId===shot.shotId);
      const revision=String(slot?.version??doc.revision);
      const spoken=shot.narration||shot.dialogue;
      const still=shot.referenceAssets.map(ref=>doc.links.find(l=>l.refId===ref.assetId)?.assetId)
        .find(id=>media.get(id)?.kind==='image'&&available.has(id));
      const duration=secondsToFrame(shot.duration||4,fps);
      for(const {first,length} of sectionParts(duration,fps)){
        const r=make(spoken||shot.action||shot.description||shot.visualPrompt,length);
        r.origin={sceneId:scene.sceneId,shotId:shot.shotId,revision,...(first&&{panelOffset:first})};
        const excerpt=scriptLines(spoken)[0];
        if(excerpt)r.cues[0].sync={locked:false,line:{revision,excerpt,key:
          (shot.narration?'narration:':'script:')+doc.id+':'+(slot?.id??shot.shotId)+':0'}};
        rows.push(attach(r,still));
      }
    }
  }else if(mode==='timeline'){
    for(const {clip,duration} of sequenceLayout(q.clips,fps)){
      if(clip.disabled||!available.has(clip.assetId))continue;
      const prompt=clip.bundle?.draft.prompts[0];
      const text=prompt?.revisions.find(r=>r.id===prompt.active)?.text;
      const title=text||studio.shots.find(s=>s.id===clip.shotId)?.title||media.get(clip.assetId).name;
      const speed=clipSpeed(clip);
      const revision=prompt?.active||stableHash(JSON.stringify(clip));
      for(const {first,length} of sectionParts(Math.round(duration*fps),fps)){
        const r=make(title,length);
        r.origin={sceneId:sequenceIdentity(studio).id,shotId:clip.shotId||clip.id,revision,...(first&&{panelOffset:first})};
        r.picture={kind:'media',assetId:clip.assetId,inFrame:clip.start*fpsExact(fps)+first*speed,
          ...(speed!==1&&{speed}),...(clip.muted&&{muted:true})};
        rows.push(r);
      }
    }
  }else if(mode==='prompts'){
    for(const p of studio.promptAssets??[]){
      const text=p.revisions.find(r=>r.id===p.active)?.text;
      if(!text?.trim())continue;
      const r=make(text);
      r.cues[0].sync={locked:false,line:{key:'prompt:'+p.id+':0',revision:p.active,excerpt:scriptLines(text)[0]}};
      rows.push(r);
    }
  }else{
    const brief=mode==='brief'?studio.brief:input;
    for(const paragraph of brief.trim().split(/\n\s*\n+/)){
      const request={ratio:q.ratio,fps,frames:secondsToFrame(4,fps),cues:[]};
      const directive=/^(?:bars?|bar chart|steps?|diagram|flow|title|lower.third|call\s*out|text|กราฟ|ขั้นตอน|แผนภาพ|ป้าย|ข้อความ|ไตเติล)\s*["“]/i.test(paragraph);
      const command=directive?localMotion(paragraph,request):undefined;
      if(directive&&!command)throw Error('Check the Motion command and its data rows.');
      if(command?.length){
        const r=make(command[0].text);r.cues=command;rows.push(r);
      }else for(const sentence of scriptLines(paragraph))rows.push(make(sentence));
    }
  }
  if(rows.length>maxSections)throw Error('Use up to 100 shots in one plan.');
  return rows;
}

export function sectionLayout(rows:ExplainerRow[]){
  let cursor=0;
  return rows.filter(r=>r.included).map(row=>{
    const offsetFrame=cursor;
    cursor+=row.frames;
    return {row,offsetFrame};
  });
}
export function continueVoice(rows:ExplainerRow[],start:number,recording:ProductionAsset,fps:SequenceFps){
  const first=rows[start]?.voice;
  if(!first||recording?.id!==first.assetId||recording.kind!=='audio')throw Error('Select a voice recording.');
  let frame=0;
  return rows.map((row,i)=>{
    if(i<start||!row.included)return row;
    const sample=first.sample+frameToAudioSample(frame,fps);
    if(recording.metadata.duration&&sample>=Math.round(recording.metadata.duration*48000))
      throw Error('The recording ends before the last shot.');
    frame+=row.frames;
    return {...row,voice:{assetId:recording.id,sample}};
  });
}
export function pendingActions(plan:ExplainerPlan):ExplainerAction[]{
  const done=new Set(plan.completed);
  const result:ExplainerAction[]=[];
  for(const item of sectionLayout(plan.rows)){
    const v=pictureId(item.row),m=graphicId(item.row);
    if(!done.has(v))result.push({...item,id:v,plate:true});
    if(item.row.cues.length&&!done.has(m))result.push({...item,id:m,plate:false});
  }
  return result;
}

export function pictureProblem(studio:ProductionStudio,row:ExplainerRow,media:Map<string,ProductionAsset>,fps:SequenceFps){
  const pic=row.picture;
  if(!validPicture(pic,media))return 'Select a picture or a background.';
  if(pic.kind==='camera'){
    const stage=stageFor(studio,pic);
    if(!stage)return 'Choose a Camera Lab shot and object again.';
    if(!same(cameraPicture(stage.scene,stage.shot.id,pic.inFrame),pic))return 'Camera changed. Refresh the shot.';
    const max=secondsToFrame(frameToSeconds(stage.shot.frameCount,stage.scene.fps),fps);
    if((pic.inFrame??0)+row.frames>max)return 'Shorten the shot or change its source.';
  }
  if(pic.kind==='media'){
    const a=media.get(pic.assetId);
    if(workshopVideos(studio.sequence,studio).has(a.id)||a.tags?.includes('Motion'))return 'Select a picture or a background.';
    if(a.kind==='video'&&a.metadata.duration&&row.frames>Math.round((a.metadata.duration*fpsExact(fps)-pic.inFrame)/(pic.speed??1)))
      return 'Shorten the shot or change its source.';
  }
  if(row.voice){
    const a=media.get(row.voice.assetId);
    if(a?.kind!=='audio'||a.metadata.duration&&row.voice.sample>=Math.round(a.metadata.duration*48000))
      return 'Select a voice recording.';
  }
  return '';
}

function baseClip(row:ExplainerRow,assetId:string,offsetFrame:number,fps:SequenceFps):SequenceClip{
  const pic=row.picture.kind==='media'?row.picture:undefined;
  const head=pic?.inFrame??0,speed=pic?.speed??1;
  return {id:pictureId(row),assetId,offset:offsetFrame/fps,start:frameToSeconds(head,fps),...(speed!==1&&{speed}),
    end:frameToSeconds(head+row.frames*speed,fps),volume:1,muted:!!row.voice||!!pic?.muted,...(row.origin&&{shotId:row.origin.shotId})};
}

function sectionVoice(row:ExplainerRow,media:ProductionAsset|undefined,offset:number,fps:SequenceFps){
  if(!row.voice||!media)return;
  const {assetId,sample}=row.voice;
  const start=sample/48000;
  const end=Math.min(media.metadata.duration??Infinity,start+frameToSeconds(row.frames,fps));
  if(end-start<.001)return;
  return {id:'exa_'+row.id,assetId,offset,start,end,volume:1,track:0,muted:false};
}

// Use the very same IDs and source samples for audition as for the eventual
// V1/A1 clips. Changing an earlier shot must not move a word within this shot.
export function sectionTiming(studio:ProductionStudio,assets:ProductionAsset[],row:ExplainerRow){
  const q=studio.sequence,{fps}=q;
  const clip=baseClip(row,row.picture.kind==='media'?row.picture.assetId:row.id,0,fps);
  const voice=sectionVoice(row,assets.find(a=>a.id===row.voice?.assetId),0,fps);
  const picture={...q,clips:[clip],overlays:[],audio:voice?[voice]:[]};
  return timingSources(studio,picture,picture,assets,motionContext(picture,clip.id,0),row.origin?.panelOffset??0);
}

// When work is reopened, honor edits made by double-clicking a published
// overlay. The previous timeline stays editable even when a new cut is made.
export function editableRows(q:ProductionSequence){
  return q.explainer?.rows.map(r=>{
    const overlay=q.overlays?.find(o=>o.id===graphicId(r));
    const src=overlay?.motionSource;
    return src&&src.frames===r.frames?{...r,cues:src.cues}:r;
  })??[];
}

export function sameExplainerFormat(q:ProductionSequence){
  const plan=q.explainer,format=projectDimensions(q);
  return !!plan&&plan.fps===q.fps&&plan.width===format.width&&plan.height===format.height;
}

// The review and the saved queue use the same decisions. A different cut
// position alone never invalidates a graphic rendered in shot-local frames.
export function explainerWork(q:ProductionSequence,rows:ExplainerRow[]){
  const {fps,explainer:plan}=q;
  const reusable=sameExplainerFormat(q);
  return sectionLayout(rows).map(({row,offsetFrame})=>{
    const prior=reusable&&plan.rows.find(r=>r.id===row.id&&r.frames===row.frames);
    const was=prior&&q.clips.find(c=>c.id===pictureId(row));
    const previousPlate=was&&same(prior.picture,row.picture)&&was.start===0&&clipSpeed(was)===1&&!was.disabled&&
      secondsToFrame(was.end,fps)===row.frames;
    const assetId=row.picture.kind==='media'?row.picture.assetId:previousPlate?was.assetId:undefined;
    const prev=prior&&q.overlays?.find(o=>o.id===graphicId(row));
    const graphic=row.cues.length&&prev?.motionSource&&prev.motionSource.fps===fps&&prev.motionSource.frames===row.frames&&
      same(prev.motionSource.cues,row.cues)&&!prev.disabled&&prev.start===0&&clipSpeed(prev)===1&&
      secondsToFrame(prev.end,fps)===row.frames?prev:undefined;
    const renders=Number(!assetId)+Number(!!row.cues.length&&!graphic);
    return {row,offsetFrame,assetId,graphic,renders};
  });
}

export function createExplainer(studio:ProductionStudio,assets:ProductionAsset[],rows:ExplainerRow[],name:string,
  id=createLocalId(),narrator?:Narrator,director?:ProductionDirectorBrief):ProductionStudio{
  const from=sequenceIdentity(studio);
  const old=studio.sequence;
  const media=new Map(assets.map(a=>[a.id,a]));
  const next=newSequence(studio,id,name);
  if(next===studio)throw Error('Choose a new timeline name or free a timeline slot.');
  const {fps}=old;
  const format=projectDimensions(old);
  const sourceHash=sequenceContentHash(old);
  const existing=studio.story?.nodes?.[from.id];
  const plan:ExplainerPlan={version:1,name:name.trim(),sourceId:from.id,
    sourceRevision:existing?existing.revision+Number(existing.contentHash!==sourceHash):1,
    sourceHash,fps,...format,rows,completed:[],...(narrator&&{narrator}),...(director&&{director:structuredClone(director)})};
  if(!validExplainer(plan,media))throw Error('Review the selected shots and data.');
  const q=next.sequence;
  q.explainer=plan;
  if(old.dropFrame!==undefined)q.dropFrame=old.dropFrame;
  q.overlays=[];q.markers=[];
  const bin=new Set<string>();
  for(const {row,offsetFrame,assetId,graphic} of explainerWork(old,rows)){
    const problem=pictureProblem(studio,row,media,fps);
    if(problem)throw Error(problem);
    const offset=offsetFrame/fps;
    if(assetId){
      bin.add(assetId);q.clips.push(baseClip(row,assetId,offsetFrame,fps));
      plan.completed.push(pictureId(row));
    }
    if(graphic){
      q.overlays.push({...graphic,offset,track:0});
      q.overlayTrackCount=1;bin.add(graphic.assetId);plan.completed.push(graphicId(row));
    }
    q.markers.push({id:'mark_'+row.id,time:offset,label:row.title,color:'sky'});
    if(row.voice){
      const voice=sectionVoice(row,media.get(row.voice.assetId),offset,fps);
      if(!voice)throw Error('Select a voice recording.');
      q.audio.push(voice);bin.add(voice.assetId);
    }
  }
  q.binAssetIds=[...bin];
  const registered=registerHierarchyNode(next,id,'scene');
  registered.story.nodes[id].forkedFrom=from.id;
  return registered;
}

export const staleExplainer='The timeline changed. Review the plan in a new version.';
export function resolveExplainer(studio:ProductionStudio,actionId:string){
  const q=studio.sequence,plan=q.explainer;
  const task=plan&&pendingActions(plan)[0];
  const {width,height}=projectDimensions(q);
  if(!task||task.id!==actionId||q.fps!==plan.fps||plan.width!==width||plan.height!==height||
     [...q.clips,...q.audio,...q.overlays??[]].some(c=>c.id===actionId))throw Error(staleExplainer);
  const {row,offsetFrame}=task;
  if(task.plate){
    if(row.picture.kind==='media'||q.trackStates?.V1?.locked||q.trackStates?.V1?.hidden||
       sequenceLayout(q.clips,q.fps).some(r=>Math.round(r.offset*q.fps)<offsetFrame+row.frames&&
         Math.round((r.offset+r.duration)*q.fps)>offsetFrame))throw Error(staleExplainer);
    if(row.picture.kind==='camera'){
      const stage=stageFor(studio,row.picture);
      if(!stage||!same(row.picture,cameraPicture(stage.scene,stage.shot.id,row.picture.inFrame)))throw Error('Camera changed. Refresh the shot.');
    }
    return {task,context:undefined};
  }
  const ctx=motionContext(q,pictureId(row),offsetFrame/q.fps);
  if(!ctx||ctx.clipId!==pictureId(row)||ctx.offsetFrame!==offsetFrame||ctx.request.frames!==row.frames)throw Error(staleExplainer);
  resolveMotion(q,motionTarget(ctx),row.cues);
  return {task,context:ctx};
}

// The asset, its one clip and the job receipt enter production.json together.
// After interruption the first absent receipt is the sole permissible job.
export function completeExplainer(studio:ProductionStudio,actionId:string,assetId:string){
  const {task,context}=resolveExplainer(studio,actionId);
  const q=studio.sequence;
  const {row,offsetFrame}=task;
  let sequence:ProductionSequence;
  if(task.plate){
    const clip=baseClip(row,assetId,offsetFrame,q.fps);
    const clips=[...q.clips,clip].sort((a,b)=>(a.offset??0)-(b.offset??0));
    sequence={...q,clips,binAssetIds:[...new Set([...q.binAssetIds??[],assetId])]};
  }else sequence=applyMotion(q,motionTarget(context),row.cues,assetId,task.id).sequence;
  sequence={...sequence,explainer:{...q.explainer,completed:[...q.explainer.completed,task.id]}};
  const id=sequenceIdentity(studio).id;
  return registerHierarchyNode({...studio,sequence},id,studio.story?.nodes?.[id]?.level??'scene');
}
