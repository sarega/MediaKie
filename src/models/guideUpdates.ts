import type { ProductionAsset, ProductionSequence, ProductionStudio, SequenceClip } from './assets';
import { createLocalId } from '../lib/localId';
import { startAt, type CameraPass, type CameraScene, type CameraShot } from './cameraLab';
import { sequenceIdentity, switchSequence } from './namedSequences';
import { pictureClips, pictureLocation } from './productionSession';
import { activeComp, swipe } from './takeStack';
import { secondsToFrame } from './timebase';
import { activeGuide, referenceLocation, describeGuide, findGuide, newBook, renderSnapshot, type Guide, type GuideSlot, type RenderMedia } from './guideData';
import type { ReferenceRegion, ReferenceTrack } from './shooting';

export type GuideTarget = {
  sequenceId:string; clipId:string; track:string; from:number; frames:number;
  previous:string; sourceIn:number; trim:boolean; picture:boolean;
};
export function guideLocations(s:ProductionStudio,scene:CameraScene,k:CameraShot) {
  const timelines=[{...sequenceIdentity(s),sequence:s.sequence},...(s.savedSequences??[])];
  return timelines.flatMap(({id,name,sequence:q})=>{
    const source=q.session?.script?.source;
    if(!q.animatic&&!(source?.projectId==='mediakie:camera-lab'&&source.documentId==='camera-'+scene.id))return [];
    const known=q.animatic?.renders.filter(r=>r.scene.id===scene.id).flatMap(r=>r.guides.filter(g=>g.cameraId===k.id))??[];
    const references=(q.animatic?.slots??[]).flatMap(slot=>{
      if(slot.track!=='Reference')return [];
      const guide=known.find(g=>g.id===slot.guideId);
      if(!guide)return [];
      const loc=referenceLocation(q,slot.clipId);
      if(!loc)return [];
      const c=loc.clip,from=loc.region.inFrame,frames=loc.region.outFrame-from;
      const target:GuideTarget={sequenceId:id,clipId:c.id,from,frames,track:'Reference',
        sourceIn:Math.round(c.start*q.fps),previous:guide.id,picture:false,trim:false};
      const reason=q.fps!==scene.fps?'The timeline frame rate differs. Create a new timeline.':
        c.locked?'A guide reference track is locked.':'';
      return [{name,q,c,target,reason,refId:slot.refId,isolated:false,needsChoice:false,isGuide:false,guide}];
    });
    if(references.length)return references;
    const clips=pictureClips(q).filter(c=>{
      const record=activeGuide(q,c.id);
      if(record)return record.render.scene.id===scene.id&&record.guide.cameraId===k.id;
      // A split can share a script binding or bundle origin, never rely on
      // the clip name, row or local camera ID alone across scenes.
      const script=c.bundle?.draft.script;
      return script?.shotId===k.id&&script.document===q.session?.script?.id&&
        source?.projectId==='mediakie:camera-lab'&&source.documentId==='camera-'+scene.id||
        known.some(g=>g.video===c.assetId&&c.takeStack?.shotId===g.bundleId);
    });
    return clips.map(c=>{
      const loc=pictureLocation(q,c.id);
      const from=Math.round(loc.offset*q.fps),frames=Math.round(loc.duration*q.fps);
      const registered=activeGuide(q,c.id);
      const related=known.find(g=>g.video===c.assetId);
      const guide=registered?.guide??related;
      const slot=registered?.slot;
      const refId=slot?.refId??'lab-'+k.id;
      const refs=q.shooting?.tracks.filter(t=>t.regions.some(r=>r.refBundle?.id===refId))??[];
      const legacyRef=refs.find(t=>t.id==='lab-track-0')?.regions.find(r=>r.refBundle?.id===refId);
      const prev=guide?.video??(legacyRef?.kind==='media'?legacyRef.assetIds[0]:undefined);
      const available=c.takeStack?activeComp(c.takeStack).segments.filter(p=>
        p.endFrame>secondsToFrame(c.start,q.fps)&&p.startFrame<secondsToFrame(c.end,q.fps)):[];
      const isGuide=!!c.takeStack&&!!prev&&(available.length?available.every(p=>p.assetId===prev||known.some(g=>g.video===p.assetId)):c.assetId===prev);
      const sourceIn=slot&&slot.frames===frames?slot.sourceIn:secondsToFrame(c.start,q.fps);
      const altered=!!slot&&(slot.frames!==frames||slot.from!==from||slot.track!==loc.track);
      const original=refs.length===6;
      const standalone=refs.length===1&&refs[0].regions.some(r=>r.id==='v0-'+refId);
      const isolated=altered||!slot&&clips.length>1||(!original&&!standalone)||refs.some(t=>t.regions.some(r=>r.refBundle?.id===refId&&
        (r.inFrame!==from||r.outFrame!==from+frames||r.kind==='media'&&r.usage!==(original?'preview':'reference'))));
      const reason=q.fps!==scene.fps?'The timeline frame rate differs. Create a new timeline.':
        c.locked||q.trackStates?.[loc.track]?.locked?'The destination clip or video track is locked.':
        refs.some(t=>t.locked)?'A guide reference track is locked.':
        c.speed&&c.speed!==1||c.takeStack&&c.takeStack.fps!==q.fps?'The picture has been retimed. Use a new timeline.':
        q.animatic?.decisions.some(d=>d.clipId===c.id&&d.active)&&loc.track!=='V1'?'The selected take is protected.':'';
      const target:GuideTarget={sequenceId:id,clipId:c.id,from,frames,track:loc.track,sourceIn,trim:false,
        previous:guide?.id??prev??c.assetId,picture:isGuide};
      return {name,q,c,target,reason,refId,isolated,needsChoice:clips.length>1||altered,isGuide,guide};
    });
  });
}
export function inspectUpdate(s:ProductionStudio,scene:CameraScene,k:CameraShot,target:GuideTarget) {
  if(!target)throw Error('Choose one destination clip.');
  const dest=guideLocations(s,scene,k).find(d=>d.target.sequenceId===target.sequenceId&&d.target.clipId===target.clipId);
  if(!dest||dest.target.from!==target.from||dest.target.frames!==target.frames||
    dest.target.track!==target.track||dest.target.previous!==target.previous)
    throw Error('The destination changed. Review the clip and time range again.');
  if(dest.reason)throw Error(dest.reason);
  if(typeof target.picture!=='boolean'||typeof target.trim!=='boolean'||!Number.isSafeInteger(target.sourceIn)||
    target.sourceIn<0||target.sourceIn+target.frames>k.frameCount)
    throw Error('Not enough guide frames. Keep the existing cut or adjust camera timing.');
  if(k.frameCount!==target.frames&&!target.trim)throw Error('Confirm which part of the guide to trim.');
  if(target.picture&&!dest.isGuide)throw Error('This clip already uses a take. Update references only.');
  return dest;
}

export function guideText(scene:CameraScene,k:CameraShot,guide:Guide) {
  const names=scene.extras.map(o=>o.name).filter(Boolean);
  return [guide.camera,[scene.prop.type,...names].join(' · ').slice(0,10000),k.action.trim()||k.name||'Camera Lab'];
}
export function guideRegions(guide:Guide,scene:CameraScene,k:CameraShot,slot:GuideSlot,
  title:string,id:(n:number)=>string):ReferenceRegion[] {
  const base=(n:number)=>({id:id(n),inFrame:slot.from,outFrame:slot.from+slot.frames,refBundle:{id:slot.refId,name:title}});
  return [{...base(0),kind:'media',assetIds:[guide.video],usage:'reference',sourceIn:slot.sourceIn/scene.fps,
    sourceDuration:k.frameCount/scene.fps}];
}
export const guideRoles=['Storyboard'] as const;
export const guideColors=['#2dd4bf'];
export const guideTitles=['Animatic'];
export function tracksFor(regions:ReferenceRegion[]):ReferenceTrack[]{
  return regions.map((r,i)=>({id:createLocalId(),role:guideRoles[i],label:guideTitles[i],color:guideColors[i],
    locked:false,mute:false,solo:false,regions:[r]}));
}
function replaceReferences(q:ProductionSequence,guide:Guide,scene:CameraScene,k:CameraShot,slot:GuideSlot,isolated:boolean) {
  const plan=q.shooting;
  const ref=referenceLocation(q,slot.clipId);
  if(ref){
    const tracks=plan.tracks.map(track=>track!==ref.referenceTrack?track:{...track,
      regions:track.regions.map(r=>r!==ref.region?r:{...ref.region,assetIds:[guide.video],sourceIn:slot.sourceIn/scene.fps,
        sourceDuration:k.frameCount/scene.fps})});
    return {...plan,tracks};
  }
  const old=plan?.tracks.flatMap(t=>t.regions).filter(r=>r.refBundle?.id===slot.refId)??[];
  const records=guideRegions(guide,scene,k,slot,old[0]?.refBundle.name??(k.name.trim()||'Guide'),()=>createLocalId());
  const standard=records.map((_,i)=>slot.refId==='lab-'+k.id?'lab-'+i+'-'+k.id:'v'+i+'-'+slot.refId);
  const useOriginal=!isolated&&standard.every(id=>old.some(r=>r.id===id));
  let tracks:ReferenceTrack[];
  if(useOriginal) {
    tracks=plan.tracks.map(t=>({...t,regions:t.regions.map(r=>{
      const j=standard.indexOf(r.id);
      return j>=0&&r.refBundle?.id===slot.refId?{...records[j],id:r.id}:r;
    })}));
  } else {
    // Do not silently change a previously split/moved reference or reuse a
    // director's custom track. This new set belongs only to the chosen range.
    slot.refId='guide-'+createLocalId();
    tracks=[...(plan?.tracks??[]),...tracksFor(records.map((r,i)=>({...r,id:'v'+i+'-'+slot.refId,refBundle:{...r.refBundle,id:slot.refId}})))];
  }
  return {...plan,version:1 as const,fps:q.fps,durationFrames:Math.max(plan?.durationFrames??0,slot.from+slot.frames),tracks};
}

function guidePicture(clip:SequenceClip,g:Guide,slot:GuideSlot,q:ProductionSequence):SequenceClip {
  let takeStack=clip.takeStack;
  const start=secondsToFrame(clip.start,q.fps),end=start+slot.frames;
  if(!takeStack||end>takeStack.frames)throw Error('The guide clip has changed. Update references only.');
  const take=takeStack.imports?.find(i=>i.assetId===g.video)??{id:createLocalId(),assetId:g.video};
  if(!takeStack.imports?.includes(take))takeStack={...takeStack,imports:[...(takeStack.imports??[]),take]};
  const changed=swipe(takeStack,take.id,g.video,g.frames,start,end,slot.sourceIn);
  if(changed===takeStack)throw Error('The guide clip has changed. Update references only.');
  const full=start===0&&end===takeStack.frames&&slot.sourceIn===0;
  const bundle=clip.bundle;
  const draft=bundle?.draft;
  const old=activeGuide(q,clip.id);
  return {...clip,assetId:full?g.video:clip.assetId,takeStack:changed,...(draft?{bundle:{...bundle,draft:{
    ...draft,context:{...draft.context,...(!draft.lockedContext?.includes('camera')&&
      (!old||draft.context.camera===old.guide.camera)?{camera:g.camera}:{})},
    media:draft.media.map(m=>m.assetId===(old?.guide.video??clip.assetId)&&m.role==='Source'?{...m,assetId:g.video}:m),
  }}}:{})};
}
function applyGuide(studio:ProductionStudio,scene:CameraScene,k:CameraShot,target:GuideTarget,
  guide:Guide,pass:CameraPass,add:boolean) {
  const dest=inspectUpdate(studio,scene,k,target);
  if(guide.head!==target.sourceIn||guide.length!==target.frames)
    throw Error('The guide has different start or end frames. Render this range again.');
  const next=switchSequence(studio,target.sequenceId),q=next.sequence;
  const book=q.animatic??newBook();
  const slot:GuideSlot={clipId:target.clipId,guideId:guide.id,refId:dest.refId,from:target.from,
    sourceIn:target.sourceIn,frames:target.frames,track:target.track,picture:target.picture};
  const shooting=replaceReferences(q,guide,scene,k,slot,dest.isolated);
  const replacement=target.picture?guidePicture(dest.c,guide,slot,q):dest.c;
  const animatic={...book,slots:[...book.slots.filter(p=>p.clipId!==slot.clipId),slot],
    renders:add?[...book.renders,renderSnapshot(scene,pass,[guide])]:book.renders};
  const sequence={...q,animatic,shooting,
    binAssetIds:[...new Set([...(q.binAssetIds??[]),guide.video])],
    clips:q.clips.map(c=>c===dest.c?replacement:c),
    ...(q.overlays?{overlays:q.overlays.map(c=>c===dest.c?{...c,...replacement}:c)}:{}),
  };
  return {...next,sequence};
}
export function updateGuide(s:ProductionStudio,assets:ProductionAsset[],scene:CameraScene,pass:CameraPass,
  media:RenderMedia,target:GuideTarget) {
  const k=scene.shots.find(o=>o.id===media.shotId);
  if(!k||media.clip.kind!=='video'||media.start.kind!=='image'||media.end.kind!=='image')
    throw Error('Incomplete Camera Lab render.');
  const {c}=inspectUpdate(s,scene,k,target);
  const guide=describeGuide(s,scene,k,media,c.id,c.takeStack?.shotId??c.bundle?.shotId??c.id,startAt(scene,scene.shots.indexOf(k)));
  guide.head=target.sourceIn;
  guide.length=target.frames;
  return {studio:applyGuide(s,scene,k,target,guide,pass,true),assets:[media.clip,media.start,media.end,...assets]};
}
export function recallGuide(s:ProductionStudio,target:GuideTarget,guideId:string) {
  const q=switchSequence(s,target.sequenceId).sequence;
  const old=findGuide(q,guideId);
  if(!old||old.guide.clipId!==target.clipId)throw Error('Choose a guide from this clip.');
  return applyGuide(s,old.render.scene,old.camera,target,old.guide,old.render.pass,false);
}
