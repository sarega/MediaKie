import {extraLanes} from './automation';
import type {ProductionAsset,ProductionSequence,SequenceClip,SequenceOverlay,SequenceAudio,SourceClock} from './assets';
import {audioTrackIndex,clipDuration,clipSpeed,isTrackLocked,overlayTrackIndex,sequenceLayout,trimClip,videoTrackKey} from './sequence';
import {newBundle} from './sessionCommands';
import type {ShootingTakeStore} from './shootingTakes';
import {createLocalId} from '../lib/localId';
import {frameToSeconds,secondsToFrame,fpsExact} from './timebase';
import {activeComp,crossesTakeCut,newImport} from './takeStack';

type Q=ProductionSequence;
type Clip=SequenceClip;
export type Attribute='Transform'|'Color'|'Animation'|'Audio';
export const attributes:Attribute[]=['Transform','Color','Animation','Audio'];
export const replaceModes=['From Start','From End','Fit','Original Duration','Add as Take'] as const;
export type ReplaceMode=typeof replaceModes[number];
export type ReplaceOptions={mode:ReplaceMode;keep:Attribute[];ripple?:boolean;pictureOnly?:boolean};

function requireEdit(test:unknown,message:string):asserts test{
  if(!test)throw Error(message);
}
function spans(q:Q){
  const span=(clip:Clip,offset:number,track:string)=>({
    clip,track,lo:secondsToFrame(offset,q.fps),length:secondsToFrame(clipDuration(clip,q.fps),q.fps),
    locked:!!clip.locked||isTrackLocked(track,q.trackStates),
  });
  return [...sequenceLayout(q.clips,q.fps).map(x=>span(x.clip,x.offset,'V1')),
    ...(q.overlays??[]).map(c=>span(c,c.offset,videoTrackKey(overlayTrackIndex(c)))),
    ...q.audio.map(c=>span(c,c.offset,'A'+(audioTrackIndex(c)+1)))];
}
export function editSpan(q:Q,id:string){
  const slot=spans(q).find(s=>s.clip.id===id);
  requireEdit(slot,'Select an available timeline clip.');
  return slot;
}
function edited(q:Q,changes:Map<string,Clip>){
  const replace=<T extends Clip>(c:T):T=>(changes.get(c.id)??c) as T;
  const next={...q,clips:q.clips.map(replace),overlays:q.overlays?.map(replace),audio:q.audio.map(replace)};
  requireEdit(!crossesTakeCut(next),'A transition would cross a Take cut.');
  return next;
}
function copyFields(source:Clip,target:Clip,fields:Attribute[],fps:number,stretch:boolean,onlyAudio=false){
  const result={...target} as SequenceOverlay & SequenceAudio;
  const from=source as SequenceOverlay & SequenceAudio;
  const ratio=stretch?clipDuration(target,fps)/clipDuration(source,fps):1;
  const retime=<T extends {time:number}>(keys?:T[])=>keys?.map(k=>({...k,time:k.time*ratio}));
  if(fields.includes('Transform')&&!onlyAudio){
    const {scale,x,y,flipX,flipY}=source;
    Object.assign(result,{scale,x,y,flipX,flipY});
    for(const k of extraLanes)result[k]=from[k];
  }
  if(fields.includes('Color')&&!onlyAudio)result.color=source.color;
  if(fields.includes('Animation')&&!onlyAudio){
    result.keyframes=retime(source.keyframes);
    result.motion=source.motion;
    result.visualKeys=source.visualKeys&&Object.fromEntries(Object.entries(source.visualKeys).map(([k,v])=>[k,retime(v)]));
  }
  if(fields.includes('Audio')){
    const {volume,muted,audioPan,pitchSemitones,fadeIn,fadeOut}=source;
    Object.assign(result,{volume,clipGainDb:source.clipGainDb,muted:onlyAudio?!!muted:muted,audioPan,pitchSemitones,fadeIn,fadeOut,
      volumeKeys:retime(source.volumeKeys),panKeys:retime(source.panKeys)});
    if(onlyAudio)result.eqPreset=from.eqPreset;
  }
  return result;
}

export function pasteAttributes(q:Q,source:Clip,ids:Iterable<string>,fields:Attribute[],stretch:boolean,sourceAudio=false){
  const selected=new Set(ids),changes=new Map<string,Clip>();
  let locked=0,skipped=0;
  for(const slot of spans(q)){
    if(!selected.has(slot.clip.id))continue;
    if(slot.locked){locked++;continue;}
    const audio=slot.track.startsWith('A');
    if((audio||sourceAudio)&&!fields.includes('Audio')){skipped++;continue;}
    const next=copyFields(source,slot.clip,sourceAudio?['Audio']:fields,q.fps,stretch,audio);
    if(JSON.stringify(next)!==JSON.stringify(slot.clip))changes.set(slot.clip.id,next);
  }
  return {sequence:edited(q,changes),locked,skipped,count:changes.size};
}

export function sourceClock(c:Clip,anchor:number):SourceClock{
  return {start:c.start,end:c.end,speed:clipSpeed(c),anchor};
}
function reanchor<T extends SourceClock>(clock:T,c:Clip,anchor:number){
  return {...clock,start:Math.max(0,clock.start+(c.start-clock.anchor)*clock.speed/clipSpeed(c)),anchor};
}
function replacementSource(c:Clip,asset:ProductionAsset,oldAsset:ProductionAsset,q:Q,start:number,end:number,speed:number,
  opts:ReplaceOptions,store?:ShootingTakeStore):Clip{
  const snapshot=(id:string)=>{
    const job=store?.jobs.find(j=>j.outputAssetIds.includes(id));
    return job&&store?.snapshots.find(s=>s.snapshotId===job.snapshotId);
  };
  const old=c.bundle||c.takeStack||opts.mode==='Add as Take'?newBundle(c,oldAsset,q.fps,snapshot(c.assetId)):undefined;
  const prior=c.bundle??old?.bundle;
  const stack=c.takeStack??old?.takeStack;
  if(opts.mode==='Add as Take'){
    requireEdit(stack&&asset.kind==='video','Add as Take needs two videos with known durations.');
    requireEdit(!stack.imports?.some(t=>t.assetId===asset.id)&&!stack.comps.some(comp=>comp.segments.some(s=>s.assetId===asset.id)),
      'This video is already a Take.');
    const take=snapshot(asset.id);
    requireEdit(!take||(take.shotId??take.snapshotId)!==stack.shotId,'This generated Take is already in the stack.');
    requireEdit((stack.imports?.length??0)<600,'Take limit reached.');
    return {...c,bundle:prior,takeStack:{...stack,imports:[...(stack.imports??[]),newImport(stack,c,asset,take?.snapshotId??createLocalId())]}};
  }
  const seed:Clip={...c,start,end,speed,assetId:asset.id,takeStack:undefined,upscale:undefined,bundle:undefined,
    cameraAudio:undefined,bundleClock:undefined};
  // A replacement asset is independent of the graphic that produced the old MOV.
  if(c.assetId!==asset.id)delete seed.motionSource;
  const next=copyFields({id:c.id,assetId:asset.id,start,end,volume:1},seed,attributes.filter(a=>!opts.keep.includes(a)),q.fps,false);
  if(!opts.keep.includes('Transform')&&'opacity' in c)next.opacity=1;
  const take=snapshot(asset.id);
  if(prior||take){
    const prepared=newBundle(next,asset,q.fps,take);
    next.takeStack=prepared.takeStack;
    next.bundle=prepared.bundle;
    if(prior){
      requireEdit(prior.versions.length<100,'Save a new Bundle before replacing this shot. Version limit reached.');
      const fresh=prepared.bundle.draft;
      // Freeze the old source and its prompt. Keep shot references and local performances in their original clock.
      const media=prior.draft.media.filter(m=>m.assetId!==c.assetId||!['Source','Output'].includes(m.role));
      next.bundle={...prior,parentTakeId:take?.snapshotId,
        draft:{...prior.draft,prompts:fresh.prompts,media:[...media,...fresh.media.filter(m=>!media.some(x=>x.assetId===m.assetId&&x.role===m.role))]},
        versions:[...prior.versions,{id:createLocalId(),content:prior.draft,pictureId:c.assetId,picture:stack}]};
      if(next.takeStack&&!take)next.takeStack={...next.takeStack,shotId:prior.shotId};
      next.bundleClock=c.bundleClock?reanchor(c.bundleClock,c,start):sourceClock(c,start);
    }
  }
  if(opts.pictureOnly){
    Object.assign(next,copyFields(c,next,['Audio'],q.fps,false));
    if(c.cameraAudio)next.cameraAudio=reanchor(c.cameraAudio,c,start);
    else if(oldAsset.kind==='video')next.cameraAudio={...sourceClock(c,start),assetId:c.assetId,takeStack:c.takeStack};
    else next.muted=true;
  }
  return next;
}

export function replaceClip(q:Q,id:string,asset:ProductionAsset,assets:ProductionAsset[],opts:ReplaceOptions,store?:ShootingTakeStore){
  const {clip:c,lo,length,track,locked}=editSpan(q,id);
  const old=assets.find(a=>a.id===c.assetId);
  requireEdit(!locked,'Unlock this clip and its track first.');
  requireEdit(old&&!track.startsWith('A')&&['video','image'].includes(asset.kind),'Choose a video or still image for this picture.');
  const time=(n:number)=>frameToSeconds(n,q.fps);
  const available=asset.kind==='image'?time(length):asset.metadata.duration;
  requireEdit(available&&available>0&&available<=14400,'Source duration is not available.');
  const frames=secondsToFrame(available,q.fps);
  requireEdit(frames>0,'The asset has no complete frames.');
  const fit=opts.mode==='Fit',original=opts.mode==='Original Duration',add=opts.mode==='Add as Take';
  requireEdit(fit||original||add||frames>=length,'Source too short. Choose Fit, Original Duration or Cancel.');
  const speed=fit?available/time(length):1;
  requireEdit(speed>=.1&&speed<=8,'Fit needs a speed between 0.1× and 8×.');
  const start=opts.mode==='From End'?Math.max(0,available-time(length)):0;
  const end=fit||original||add||opts.mode==='From End'?available:Math.min(available,time(length));
  const delta=original?frames-length:0,oldEnd=lo+length;
  const candidate=replacementSource(c,asset,old,q,start,end,speed,opts,store);
  const changes=new Map<string,Clip>([[id,candidate]]);
  const shift=!!delta&&opts.ripple;
  const moved=new Set<string>();
  const move=<T extends {offset:number;locked?:boolean;id:string}>(item:T,key:string):T=>{
    if(!shift||secondsToFrame(item.offset,q.fps)<oldEnd)return item;
    requireEdit(!item.locked&&!isTrackLocked(key,q.trackStates),'Ripple would move a locked clip or track.');
    moved.add(item.id);
    return {...item,offset:item.offset+time(delta)};
  };
  const slots=spans(q);
  for(const s of slots){
    if(s.clip.id===id)continue;
    if(s.track===track&&s.lo>=oldEnd&&s.lo<oldEnd+delta&&!shift)
      throw Error('Not enough gap. Turn on Ripple or choose Fit.');
    if(s.lo<oldEnd)continue;
    if(shift){
      requireEdit(!s.locked,'Ripple would move a locked clip or track.');
      moved.add(s.clip.id);
      if(s.track!=='V1'||s.clip.offset!==undefined||track!=='V1')
        changes.set(s.clip.id,{...s.clip,offset:time(s.lo+delta)});
    }else if(delta&&s.track==='V1'&&s.track===track&&s.lo===oldEnd){
      requireEdit(!s.locked||s.clip.offset!==undefined,'A locked clip would need a new gap anchor.');
      if(s.clip.offset===undefined)changes.set(s.clip.id,{...s.clip,offset:time(oldEnd)});
    }
  }
  const next=edited(q,changes);
  if(shift){
    next.titles=q.titles?.map(c=>move(c,'T1'));
    next.adjustments=q.adjustments?.map(c=>move(c,'ADJ'));
    const all=[...slots.map(s=>s.clip),...(q.titles??[]),...(q.adjustments??[])];
    const groups=new Set(all.filter(c=>moved.has(c.id)&&c.groupId).map(c=>c.groupId));
    requireEdit(!all.some(c=>c.groupId&&groups.has(c.groupId)&&!moved.has(c.id)),'Ripple would split a linked group. Unlink first.');
  }
  const after=spans(next);
  requireEdit(after.every((s,i)=>s.lo===slots[i].lo+(moved.has(s.clip.id)?delta:0)),
    'This edit would change a transition or move another cut. Use Fit.');
  return {sequence:next,start,end,speed,delta,lo,length:length+delta,moved:moved.size};
}

export type PrecisionTool='Slip'|'Roll In'|'Roll Out'|'Slide';
export function precisionLimits(q:Q,id:string,assets:ProductionAsset[],tool:PrecisionTool){
  const slot=editSpan(q,id);
  const lane=spans(q).filter(s=>s.track===slot.track).sort((a,b)=>a.lo-b.lo);
  const i=lane.findIndex(s=>s.clip.id===id);
  const first=tool==='Slip'?undefined:tool==='Roll Out'?slot:lane[i-1];
  const last=tool==='Slip'?undefined:tool==='Roll In'?slot:lane[i+1];
  requireEdit(tool==='Slip'||first&&last&&
    first.lo+first.length===(tool==='Slide'?slot.lo:last.lo)&&
    (tool!=='Slide'||slot.lo+slot.length===last.lo),'Choose a shared cut without a gap or transition.');
  for(const s of new Set([slot,first,last])){
    if(!s)continue;
    requireEdit(!s.locked,'Unlock both sides of the edit.');
    requireEdit(!s.clip.groupId,'Unlink this group before changing its sync.');
    requireEdit(!(s.clip as SequenceAudio).cue,'Trim this audio performance in its Bundle.');
  }
  function handles(c:Clip){
    const asset=assets.find(a=>a.id===c.assetId);
    const duration=c.takeStack?.duration??(asset?.kind==='image'?14400:asset?.metadata.duration);
    requireEdit(duration&&duration>=c.end-0.05,'Source handles unavailable.');
    const step=clipSpeed(c)*frameToSeconds(1,q.fps);
    return {head:Math.floor(c.start/step+1e-5),tail:Math.max(0,Math.floor((duration-c.end)/step+1e-5)),duration,step};
  }
  if(!first||!last){
    const h=handles(slot.clip);
    return {min:-h.head,max:h.tail,slot,first,last,handles};
  }
  return {min:-Math.min(first.length-1,handles(last.clip).head),
    max:Math.min(last.length-1,handles(first.clip).tail),slot,first,last,handles};
}
export function precisionEdit(q:Q,id:string,assets:ProductionAsset[],tool:PrecisionTool,frames:number){
  const {min,max,slot,first,last,handles}=precisionLimits(q,id,assets,tool);
  requireEdit(Number.isInteger(frames)&&frames>=min&&frames<=max,'Edit exceeds available source frames.');
  if(!frames)return q;
  const changes=new Map<string,Clip>();
  const c=slot.clip;
  if(!first||!last){
    const delta=frames*handles(c).step;
    changes.set(c.id,{...c,start:Math.max(0,c.start+delta),end:c.end+delta});
  }else{
    const left=first.clip,right=last.clip;
    const shift=(s:typeof slot)=>s.track==='V1'?undefined:frameToSeconds(s.lo+frames,q.fps);
    changes.set(left.id,{...left,end:left.end+frames*handles(left).step});
    changes.set(right.id,{...trimClip(right,'start',right.start+frames*clipSpeed(right)/q.fps,handles(right).duration,q.fps),offset:shift(last)});
    if(tool==='Slide')changes.set(c.id,{...c,offset:shift(slot)});
  }
  const next=edited(q,changes);
  const original=spans(q);
  requireEdit(spans(next).every(({clip,lo,length},i)=>{
    const moving=clip.id===last?.clip.id||tool==='Slide'&&clip.id===id;
    return lo===original[i].lo+(moving?frames:0)&&length===original[i].length+
      (clip.id===first?.clip.id?frames:clip.id===last?.clip.id?-frames:0);
  }),'Shorten the adjoining transition before moving this cut.');
  return next;
}

export function nudgeClips(q:Q,ids:Iterable<string>,delta:number){
  const slots=spans(q),selected=new Set(ids);
  const move=new Map<string,Clip>();
  const groups=new Set(slots.filter(s=>selected.has(s.clip.id)&&s.clip.groupId).map(s=>s.clip.groupId));
  requireEdit(!(q.titles??[]).some(t=>groups.has(t.groupId)&&t.groupId),'Unlink the title before moving these clips.');
  for(const {clip,lo,locked} of slots){
    if(!selected.has(clip.id)&&!(clip.groupId&&groups.has(clip.groupId)))continue;
    requireEdit(!locked&&lo+delta>=0,'Move blocked by a lock or the sequence start.');
    move.set(clip.id,{...clip,offset:frameToSeconds(lo+delta,q.fps)});
  }
  const changes=new Map(move);
  for(const [i,s] of slots.entries()){
    if(s.track==='V1'&&!move.has(s.clip.id)&&i&&move.has(slots[i-1].clip.id)&&delta<0){
      requireEdit(!s.locked||s.clip.offset!==undefined,'Unlock the following cut to anchor the gap.');
      if(s.clip.offset===undefined)changes.set(s.clip.id,{...s.clip,offset:frameToSeconds(s.lo,q.fps)});
    }
  }
  const next=edited(q,changes);
  requireEdit(spans(next).every((s,i)=>s.lo===slots[i].lo+(move.has(s.clip.id)?delta:0)),
    'No space for that move. Use Slide or Roll to adjust the shared cut.');
  return next;
}

export function adjacentCut(q:Q,playhead:number,direction:1|-1){
  const at=secondsToFrame(playhead,q.fps);
  const cuts=spans(q).flatMap(s=>[s.lo,s.lo+s.length]);
  const next=cuts.filter(n=>(n-at)*direction>0).sort((a,b)=>(a-b)*direction)[0];
  return next===undefined?playhead:frameToSeconds(next,q.fps);
}
export function matchSource(q:Q,id:string,playhead:number){
  const {lo,clip:c,length}=editSpan(q,id);
  const relative=Math.max(0,Math.min(length-1,secondsToFrame(playhead,q.fps)-lo));
  const time=c.start+frameToSeconds(relative,q.fps)*clipSpeed(c);
  const stack=c.takeStack;
  if(stack){
    const frame=Math.floor(time*fpsExact(stack.fps)+1e-6);
    const part=activeComp(stack).segments.find(s=>frame>=s.startFrame&&frame<s.endFrame);
    if(part)return {assetId:part.assetId,time:time+frameToSeconds(part.sourceInFrame-part.startFrame,stack.fps)};
  }
  return {assetId:c.assetId,time};
}
