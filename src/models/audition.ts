import {cameraWindow} from './audioEdit';
import {fpsExact} from './timebase';
import type {ProductionAsset, ProductionSequence, SequenceClip, SequenceOverlay} from './assets';
import type {ShootingTakeStore} from './shootingTakes';
import {activeComp,availableFrames,crossesTakeCut,swipe,takeNumbers,type Stack} from './takeStack';
import {editSpan,sourceClock} from './editing';
import {clipSpeed,isTrackLocked,videoTrackKey,overlayTrackIndex} from './sequence';
import {newBundle} from './sessionCommands';
import {createLocalId} from '../lib/localId';
import {pictureClips} from './productionSession';

export function stackRows(stack: Stack, store: ShootingTakeStore, assets: ProductionAsset[]) {
  const numbers = takeNumbers(store);
  const outputs = new Map(store.jobs.map((j) => [j.snapshotId, j.outputAssetIds[0]]));
  const catalog = new Map(assets.map((a) => [a.id, a]));
  const generated=store.snapshots
    .filter((s) => (s.shotId ?? s.snapshotId) === stack.shotId && s.target !== 'Storyboard')
    .reverse()
    .flatMap((s) => {
      const asset = catalog.get(outputs.get(s.snapshotId) ?? '');
      return asset?.kind === 'video' && asset.metadata.duration
        ? [
            {
              id: s.snapshotId,
              number: numbers.get(s.snapshotId) ?? 1,
              asset,
              prompt: s.directionText,
              frames: availableFrames(stack, asset.metadata.duration),
            },
          ]
        : [];
    });
  const imported=(stack.imports??[]).flatMap((item,i)=>{
    const asset=catalog.get(item.assetId);
    return asset?.kind==='video'&&asset.metadata.duration?[{id:item.id,number:i+1,asset,
      prompt:asset.generationPrompt?.original??'',frames:availableFrames(stack,asset.metadata.duration)}]:[];
  });
  const rows=[...imported,...generated.map(r=>({...r,number:r.number+imported.length}))];
  // Older archives can have an intact Comp and no corresponding Shooting log.
  for(const comp of stack.comps)for(const part of comp.segments){
    if(rows.some(r=>r.id===part.takeId))continue;
    const asset=catalog.get(part.assetId);
    if(asset?.kind==='video'&&asset.metadata.duration)rows.push({id:part.takeId,asset,number:Math.max(0,...rows.map(r=>r.number))+1,
      prompt:asset.generationPrompt?.original??'',frames:availableFrames(stack,asset.metadata.duration)});
  }
  return rows;
}


export type TakeRow=ReturnType<typeof stackRows>[number];
export type Mark='Favorite'|'Reject';
export type TakePick='Keep'|'Follow'|`take:${string}`|`comp:${string}`;
export type Choice={picture:TakePick;sound:TakePick};
export const keep:Choice={picture:'Keep',sound:'Keep'};
export function markTake(stack:Stack,id:string,mark:Mark):Stack{
  const ratings=stack.ratings??[];
  const next=ratings.filter(r=>r.id!==id);
  if(!ratings.some(r=>r.id===id&&r.mark===mark))next.push({id,mark});
  return {...stack,ratings:next.length?next:undefined};
}
function check(value:unknown,reason:string):asserts value{
  if(!value)throw Error(reason);
}
export function swapPicture(q:ProductionSequence,clip:SequenceClip){
  const update=<T extends SequenceClip>(c:T)=>c.id===clip.id?{...c,...clip}:c;
  return {...q,clips:q.clips.map(update),overlays:q.overlays?.map(update)};
}
export function takeWindow(stack:Stack,row:TakeRow){
  return stack.imports?.find(t=>t.id===row.id)?.window??
    {startFrame:0,endFrame:Math.min(stack.frames,row.frames),sourceInFrame:0};
}
export function paintTake(stack:Stack,row:TakeRow,lo:number,hi:number){
  const w=takeWindow(stack,row);
  const start=Math.max(w.startFrame,Math.round(lo)),end=Math.min(w.endFrame,Math.round(hi));
  if(start>=end)return stack;
  return swipe(stack,row.id,row.asset.id,row.frames,start,end,w.sourceInFrame+start-w.startFrame);
}
export function coverage(c:SequenceClip,row:TakeRow){
  const stack=c.takeStack!,window=takeWindow(stack,row);
  const first=Math.max(0,Math.floor(c.start*fpsExact(stack.fps)+1e-6)),last=Math.min(stack.frames,Math.ceil(c.end*fpsExact(stack.fps)-1e-6));
  const start=Math.max(first,window.startFrame),end=Math.min(last,window.endFrame);
  return {start,end,available:Math.max(0,end-start),partial:start>first||end<last};
}
function useTake(c:SequenceClip,pick:TakePick,rows:TakeRow[]){
  const stack=c.takeStack!;
  if(pick==='Keep'||pick==='Follow')return stack;
  const id=pick.slice(5);
  if(pick.startsWith('comp:')){
    check(stack.comps.some(comp=>comp.id===id),'The Comp is no longer available.');
    return {...stack,active:id};
  }
  const row=rows.find(r=>r.id===id);
  check(row,'Take media unavailable.');
  const {start,end,available}=coverage(c,row);
  check(available,'This Take has no frames inside the visible trim.');
  // A new cut is a separate Comp. Reuse an identical one when comparing repeatedly.
  const chosen=activeComp(paintTake(stack,row,start,end));
  const found=stack.comps.find(comp=>JSON.stringify(comp.segments)===JSON.stringify(chosen.segments));
  if(found)return {...stack,active:found.id};
  let i=stack.comps.length+1;
  while(stack.comps.some(c=>c.id===String(i)))i++;
  return {...stack,active:String(i),comps:[...stack.comps,{...chosen,id:String(i)}]};
}
export function chooseTakes(q:ProductionSequence,id:string,pick:Choice,rows:TakeRow[]){
  const {clip:c,track,locked}=editSpan(q,id);
  check(c.takeStack&&!track.startsWith('A'),'Select a video Take Stack.');
  check(!locked,'Unlock the clip and track first.');
  const takeStack=useTake(c,pick.picture,rows);
  let cameraAudio=c.cameraAudio;
  if(pick.sound==='Follow')cameraAudio=undefined;
  else if(pick.sound!=='Keep'||(!cameraAudio&&pick.picture!=='Keep')){
    const stack=useTake(c,pick.sound,rows);
    cameraAudio={...sourceClock(c,c.start),assetId:c.assetId,takeStack:stack};
  }
  const next=swapPicture(q,{...c,takeStack,cameraAudio});
  check(!crossesTakeCut(next),'Shorten the transition before using this portion.');
  return next;
}
// Shooting's Use Take is an explicit choice of picture at the existing
// trim, not permission to replace every split or a separately edited soundtrack.
export function activateShootingTake(
  q: ProductionSequence, store: ShootingTakeStore, assets: ProductionAsset[], sequenceId: string, takeId: string,
) {
  const snap = store.snapshots.find(s => s.snapshotId === takeId);
  if (!snap || snap.sequenceId !== sequenceId || snap.target === 'Storyboard' || snap.guideDeliveryId) return q;
  const job = store.jobs.find(j => j.snapshotId === takeId);
  if (!job?.outputAssetIds.length || !['inserted','ready'].includes(job.status)) return q;
  const clips = [...q.clips,...(q.overlays ?? [])].filter(c => c.takeStack?.shotId === (snap.shotId ?? takeId));
  if (!clips.length) return q;
  check(clips.length === 1, 'Select the clip in Editing to switch a split take.');
  const clip = clips[0];
  const rows = stackRows(clip.takeStack!, store, assets);
  const row = rows.find(r => r.id === takeId);
  check(row && !coverage(clip,row).partial, 'Use Editing to select a shorter take.');
  return chooseTakes(q, clip.id, {picture: `take:${takeId}`, sound: clip.cameraAudio ? 'Keep' : 'Follow'}, rows);
}

export function sourceLabel(clip:SequenceClip,rows:TakeRow[],sound=false){
  const source=sound?cameraWindow(clip):clip;
  const stack=source.takeStack;
  if(!stack)return rows.find(r=>r.asset.id===source.assetId)?.asset.name??source.assetId;
  const sourceStart=source.start,sourceEnd=source.end;
  const parts=activeComp(stack).segments.filter(s=>s.endFrame>sourceStart*fpsExact(stack.fps)+1e-6&&s.startFrame<sourceEnd*fpsExact(stack.fps)-1e-6);
  return [...new Set(parts.map(s=>{
    const row=rows.find(r=>r.id===s.takeId);
    return row?'Take '+row.number+' · '+row.asset.name:s.assetId;
  }))].join(' → ');
}

export type Timing='Overlap'|'Align starts';
export interface StackOrigin {
  base:SequenceClip;
  track:string;
  offset:number;
  length:number;
  fps:ProductionSequence['fps'];
  mode:Timing;
  layers:{takeId:string;index:number;clip:SequenceOverlay}[];
}
export function stackSelection(q:ProductionSequence,ids:string[],assets:ProductionAsset[]){
  const selected=[...new Set(ids)].map(id=>editSpan(q,id));
  check(selected.length>=2,'Select at least two overlapping video clips.');
  check(new Set(selected.map(s=>s.track)).size===selected.length,'Choose one video per track.');
  const base=selected.find(s=>s.track==='V1')??selected[0];
  const others=selected.filter(s=>s!==base);
  for(const slot of selected){
    const {clip,track,locked}=slot;
    const asset=assets.find(a=>a.id===clip.assetId);
    check(!locked,'Unlock '+track+' and its clip before stacking.');
    check(!clip.groupId,'Ungroup linked clips before parking tracks as Takes.');
    check(!clip.stackOrigin,'Unstack this clip before creating another track stack.');
    check(!track.startsWith('A')&&asset?.kind==='video'&&asset.metadata.duration,'Select video clips with known duration.');
    check(clipSpeed(clip)===clipSpeed(base.clip),'Match the clip speeds before stacking them.');
    if(slot!==base)check(!clip.takeStack||activeComp(clip.takeStack).segments.length===1,
        'Render or choose a single source Take for an alternate with multiple Comp cuts.');
  }
  const start=Math.max(...selected.map(s=>s.lo)),end=Math.min(...selected.map(s=>s.lo+s.length));
  check(start<end,'The selected clips have no common overlap.');
  return {base,others,start,end,different:others.some(s=>s.lo!==base.lo||s.length!==base.length)};
}
export function stackTracks(q:ProductionSequence,ids:string[],assets:ProductionAsset[],mode:Timing,store?:ShootingTakeStore){
  const {base,others,different}=stackSelection(q,ids,assets);
  check(mode==='Overlap'||mode==='Align starts',different?'Choose how to align the clips.':'Select a time mapping.');
  const c=base.clip;
  const source=assets.find(a=>a.id===c.assetId)!;
  const take=store?.snapshots.find(s=>store.jobs.some(j=>j.snapshotId===s.snapshotId&&j.outputAssetIds.includes(c.assetId)));
  const initial=newBundle(c,source,q.fps,take);
  const stack=c.takeStack??initial.takeStack!;
  const imports=[...(stack.imports??[])];
  check(imports.length+others.length<=600,'Too many Takes in this shot.');
  const origin:StackOrigin={base:structuredClone(c),track:base.track,offset:base.lo,length:base.length,fps:q.fps,mode,layers:[]};
  const drafts=[...(c.takeDrafts??[])];
  for(const slot of others){
    const alternate=slot.clip as SequenceOverlay;
    const part=alternate.takeStack&&activeComp(alternate.takeStack).segments[0];
    const assetId=part?.assetId??alternate.assetId;
    const asset=assets.find(a=>a.id===assetId);
    check(asset?.metadata.duration,'Missing Take media.');
    const delta=mode==='Overlap'?slot.lo-base.lo:0;
    const shift=part?(part.sourceInFrame-part.startFrame)/fpsExact(alternate.takeStack!.fps):0;
    const sourceInFrame=Math.round((alternate.start+shift+Math.max(0,-delta)*clipSpeed(alternate)/fpsExact(q.fps))*fpsExact(stack.fps));
    const startFrame=Math.round((c.start+Math.max(0,delta)*clipSpeed(c)/fpsExact(q.fps))*fpsExact(stack.fps));
    const frames=Math.min(base.length-Math.max(0,delta),slot.length-Math.max(0,-delta));
    const endFrame=Math.min(stack.frames,startFrame+Math.round(frames*clipSpeed(c)*fpsExact(stack.fps)/fpsExact(q.fps)),
      startFrame+availableFrames(stack,asset.metadata.duration)-sourceInFrame);
    check(endFrame>startFrame&&sourceInFrame>=0,'No complete source frames in '+slot.track+'.');
    const id=createLocalId();
    imports.push({id,assetId,window:{startFrame,endFrame,sourceInFrame}});
    origin.layers.push({takeId:id,index:q.overlays!.indexOf(alternate),clip:structuredClone(alternate)});
    if(alternate.bundle&&assetId===alternate.assetId)drafts.push({takeId:id,content:structuredClone(alternate.bundle.draft)});
  }
  const next=swapPicture(q,{...c,stackOrigin:origin,bundle:c.bundle??initial.bundle,
    takeDrafts:drafts.length?drafts:undefined,takeStack:{...stack,imports}});
  const parked=new Set(others.map(s=>s.clip.id));
  return {...next,overlays:next.overlays?.filter(c=>!parked.has(c.id))};
}
export function unstackTracks(q:ProductionSequence,id:string,keepComp=false){
  const slot=editSpan(q,id),original=slot.clip.stackOrigin;
  check(original,'No parked tracks in this Stack.');
  check(!slot.locked,'Unlock the clip and track before restoring.');
  check(keepComp||slot.clip.id===original.base.id&&slot.track===original.track&&
    q.fps===original.fps&&slot.lo===original.offset&&slot.length===original.length,
    'The shot moved or was trimmed. Keep the current Comp to restore only the parked tracks.');
  const ids=new Set([...pictureClips(q),...q.audio,...(q.titles??[])].map(c=>c.id));
  const ordered=[...original.layers].sort((a,b)=>a.index-b.index);
  const layers=ordered.map(l=>l.clip);
  const overlays=[...(q.overlays??[])];
  for(const clip of layers){
    const track=videoTrackKey(overlayTrackIndex(clip));
    check(!isTrackLocked(track,q.trackStates),'Unlock '+track+' before restoring.');
    check(!ids.has(clip.id),'A parked clip already exists on the timeline.');
    const next=editSpan({...q,overlays:[...overlays,clip]},clip.id);
    for(const c of overlays){
      if(videoTrackKey(overlayTrackIndex(c))!==track)continue;
      const prev=editSpan({...q,overlays},c.id);
      check(next.lo>=prev.lo+prev.length||prev.lo>=next.lo+next.length,
        track+' is occupied. Move that clip before restoring this Stack.');
    }
    ids.add(clip.id);overlays.splice(ordered.find(l=>l.clip===clip)!.index,0,clip);
  }
  const saved=keepComp?{...slot.clip,stackOrigin:undefined}:original.base;
  const next={...q,clips:q.clips.map(c=>c.id===id?saved:c),
    overlays:overlays.map(c=>c.id===id?saved as SequenceOverlay:c)};
  for(const c of layers){
    const index=overlayTrackIndex(c);
    if(index>=0&&index>=(q.overlayTrackCount??1))next.overlayTrackCount=index+1;
    if(index<0&&-index>(q.underlayTrackCount??0))next.underlayTrackCount=-index;
  }
  check(!crossesTakeCut(next),'A transition overlaps the restored Take cut.');
  return next;
}
