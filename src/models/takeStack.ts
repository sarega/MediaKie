import {fpsExact} from './timebase';
import {audioSlice,automationSlice} from './automation';
import type { ProductionAsset, ProductionSequence, SequenceClip } from './assets';
import {isPictureTrack, isShootingTarget, maxPrimaryClips, maxOverlayClips, maxVideoTracks, type ShootingTarget} from './videoTracks';
import { projectTrackVisibility, isTrackVisible, overlayTrackCountFor, overlayTrackIndex, videoTrackKey, clipDuration, clipSpeed, clipTransformAt, sequenceLayout, upsertTransformKeyframe } from './sequence';
import {projectSession} from './sessionPlayback';
import {cameraWindow,editedSound,soundTiming,type SoundSlot} from './audioEdit';
import { createLocalId } from '../lib/localId';
import {projectDimensions} from './projectFormat';
import type { ShootingTakeStore, TakeSnapshot } from './shootingTakes';

export interface Segment {
  startFrame: number;
  endFrame: number;
  sourceInFrame: number;
  sourceFrames: number;
  takeId: string;
  assetId: string;
}
export interface Comp {
  id: string;
  segments: Segment[];
}
export interface Stack {
  imports?:{id:string;assetId:string;window?:Pick<Segment,'startFrame'|'endFrame'|'sourceInFrame'>}[];
  ratings?:{id:string;mark:'Favorite'|'Reject'}[];
  shotId: string;
  fps: number;
  frames: number;
  duration?: number;
  active: string;
  comps: Comp[];
}
// Keep the original (unrounded) end of a shot. A short alternative can only
// own full source intervals, including after a speed or project fps change.
export function availableFrames(stack: Stack, seconds: number) {
  if (seconds + 1e-6 >= (stack.duration ?? stack.frames / fpsExact(stack.fps)))
    return Math.max(stack.frames, Math.round(seconds * fpsExact(stack.fps)));
  return Math.max(0, Math.min(stack.frames - 1, Math.floor(seconds * fpsExact(stack.fps) + 1e-6)));
}
// If an imported file ends before the existing trim, offer its available
// frames at the visible head. Leave historical imports and full takes untouched.
export function newImport(stack:Stack,clip:SequenceClip,asset:ProductionAsset,id:string){
  const frames=availableFrames(stack,asset.metadata.duration??0);
  const startFrame=Math.round(clip.start*fpsExact(stack.fps));
  const window=frames>0&&startFrame>=frames&&startFrame<stack.frames?
    {startFrame,endFrame:Math.min(stack.frames,startFrame+frames),sourceInFrame:0}:undefined;
  return {id,assetId:asset.id,...(window?{window}:{})};
}
// Number by submission order per shot. Failed and pending requests keep their
// place so delayed results never renumber a take already used in a comp.
export function takeNumbers(store: ShootingTakeStore) {
  const counts = new Map<string, number>();
  const numbers = new Map<string, number>();
  for (let i = store.snapshots.length - 1; i >= 0; i--) {
    const snap = store.snapshots[i];
    if (!snap.shotId || snap.target === 'Storyboard') continue;
    const n = (counts.get(snap.shotId) ?? 0) + 1;
    counts.set(snap.shotId, n);
    numbers.set(snap.snapshotId, n);
  }
  return numbers;
}
export function activeComp(stack: Stack) {
  return stack.comps.find((c) => c.id === stack.active)!;
}
export function swipe(
  stack: Stack,
  takeId: string,
  assetId: string,
  available: number,
  start: number,
  end: number,
  sourceIn = Math.max(0,Math.round(start)),
): Stack {
  const lo = Math.max(0, Math.round(start)),
    hi = Math.min(stack.frames, lo + Math.floor(available) - sourceIn, Math.round(end));
  if (!(hi > lo)) return stack;
  const parts: Segment[] = [];
  for (const s of activeComp(stack).segments) {
    if (s.endFrame <= lo || s.startFrame >= hi) {
      parts.push(s);
      continue;
    }
    if (s.startFrame < lo) parts.push({ ...s, endFrame: lo });
    if (s.endFrame > hi) parts.push({ ...s, startFrame: hi, sourceInFrame: s.sourceInFrame + hi - s.startFrame });
  }
  parts.push({ takeId, assetId, startFrame: lo, endFrame: hi, sourceInFrame: sourceIn, sourceFrames: Math.floor(available) });
  parts.sort((a, b) => a.startFrame - b.startFrame);
  const segments: Segment[] = [];
  for (const s of parts) {
    const prev = segments.at(-1);
    if (
      prev &&
      prev.takeId === s.takeId &&
      prev.assetId === s.assetId &&
      prev.endFrame === s.startFrame &&
      prev.sourceInFrame + prev.endFrame - prev.startFrame === s.sourceInFrame
    )
      segments[segments.length - 1] = { ...prev, endFrame: s.endFrame };
    else segments.push(s);
  }
  return { ...stack, comps: stack.comps.map((c) => (c.id === stack.active ? { ...c, segments } : c)) };
}

export function cutBounds(stack: Stack, index: number) {
  const comp = activeComp(stack);
  const left = comp.segments[index - 1],
    right = comp.segments[index];
  if (!left || !right) return;
  const min = Math.max(left.startFrame + 1, right.startFrame - right.sourceInFrame);
  const max = Math.min(right.endFrame - 1, left.startFrame + left.sourceFrames - left.sourceInFrame);
  return { min, max };
}

// Slide the shared edge, maintaining each take's source alignment.
export function moveCut(stack: Stack, index: number, frame: number): Stack {
  const bounds = cutBounds(stack, index);
  if (!bounds || !Number.isFinite(frame)) return stack;
  const { min, max } = bounds;
  const comp = activeComp(stack);
  const left = comp.segments[index - 1],
    right = comp.segments[index];
  const cut = Math.max(min, Math.min(max, Math.round(frame)));
  if (cut === right.startFrame) return stack;
  const segments = comp.segments.slice();
  segments[index - 1] = { ...left, endFrame: cut };
  segments[index] = { ...right, startFrame: cut, sourceInFrame: right.sourceInFrame + cut - right.startFrame };
  return { ...stack, comps: stack.comps.map((c) => (c.id === stack.active ? { ...c, segments } : c)) };
}

// Resolve only a playback copy. Sample frame i at clip.start + i * speed / fps.
// Quantize absolute cut points, not the individual source durations: rounding
// each piece separately makes the next shot drift on a retimed clip.
function expand<T extends SequenceClip>(clip: T, fps: number, overlay: boolean): T[] {
  const stack = clip.takeStack;
  if (!stack) return [clip];
  const sourceRate=fpsExact(stack.fps),rate=fpsExact(fps);
  const speed = clipSpeed(clip),
    total = Math.round(clipDuration(clip, fps) * fps);
  let cursor = 0;
  const out: T[] = [];
  for (const s of activeComp(stack).segments) {
    const until =
      s.endFrame === stack.frames
        ? total
        : Math.min(total, Math.ceil(((s.endFrame / sourceRate - clip.start) * rate) / speed - 1e-6));
    if (until <= cursor) continue;
    const start = Math.max(0, clip.start + (cursor * speed) / rate + (s.sourceInFrame - s.startFrame) / sourceRate);
    const untilSource = s.endFrame === stack.frames ? clip.end : Math.min(clip.end, s.endFrame / sourceRate);
    const end = Math.min(
      untilSource + (s.sourceInFrame - s.startFrame) / sourceRate,
      start + ((until - cursor) * speed) / rate,
    );
    const from = cursor / rate,
      to = until / rate;
    const sliced=(cursor||until<total)?automationSlice(clip,from,to):{};
    let keyframes=sliced.keyframes??clip.keyframes;
    if ((cursor || until < total) && !keyframes?.length && clip.motion && clip.motion!=='none') {
      const cutKeys = (keyframes ?? [])
        .filter((k) => k.time > from && k.time < to)
        .map((k) => ({ ...k, time: k.time - from }));
      const at = (t: number) => ({ time: t - from, ...clipTransformAt(clip, t, total / fps) });
      keyframes = upsertTransformKeyframe(upsertTransformKeyframe(cutKeys, at(from), fps), at(to), fps);
    }
    const assetId =
      clip.upscale?.status === 'approved' && clip.upscale.originalAssetId === s.assetId ? clip.assetId : s.assetId;
    out.push({
      ...clip,
      ...sliced,
      takeStack: undefined,
      stackOrigin:undefined,takeDrafts:undefined,
      takePart: { clipId: clip.id, frames: until - cursor, fullFrames: total },
      id: cursor ? clip.id.slice(0, 80) + '-seg-' + cursor : clip.id,
      assetId,
      start,
      end,
      keyframes,
      transitionIn: cursor ? undefined : clip.transitionIn,
      matchPrevious: cursor ? false : clip.matchPrevious,
      fadeIn: cursor ? undefined : clip.fadeIn,
      fadeOut: until === total ? clip.fadeOut : undefined,
      offset: overlay ? (clip.offset ?? 0) + from : cursor ? undefined : clip.offset,
    } as T);
    cursor = until;
    if (cursor === total) break;
  }
  return out;
}
// Keep the active edge Take when J/L cuts extend beyond a trimmed Comp. Audio
// boundaries are in samples (including half-frame centres of odd crossfades).
export function cameraParts(c:SequenceClip,offset:number,window?:SoundSlot){
  const base=cameraWindow(c),rate=clipSpeed(base);
  const timed=window?soundTiming(base,window):{...base,offset};
  const stack=base.takeStack;
  const sources=stack?activeComp(stack).segments.filter(part=>
    part.endFrame>base.start*fpsExact(stack.fps)+1e-6&&part.startFrame<base.end*fpsExact(stack.fps)-1e-6):[undefined];
  return sources.flatMap((s,i)=>{
    const fps=stack?fpsExact(stack.fps):1;
    const delta=s?(s.sourceInFrame-s.startFrame)/fps:0;
    const start=Math.max(timed.start,-delta,i&&s?s.startFrame/fps:0);
    const end=Math.min(timed.end,i+1<sources.length&&s?s.endFrame/fps:Infinity);
    if(end<=start)return [];
    const from=(start-timed.start)/rate,to=(end-timed.start)/rate;
    return [{...timed,...(from>0||end<timed.end?audioSlice(timed,from,to):{}),
      assetId:s?.assetId??timed.assetId,offset:timed.offset+from,start:start+delta,end:end+delta,
      fadeIn:from>0?undefined:timed.fadeIn,fadeOut:end<timed.end?undefined:timed.fadeOut}];
  });
}
export function compSequence(input: ProductionSequence, monitor:'final'|'radio'='final'): ProductionSequence {
  const windows=editedSound(input);
  let q = projectTrackVisibility(projectSession(input,monitor,windows));
  // Explicit audio choices resolve independently of the active picture Comp.
  if(windows.size||q.clips.some(c=>c.cameraAudio)||q.overlays?.some(c=>c.cameraAudio)){
    const audio=q.audio.slice();
    const ids=new Set(audio.map(a=>a.id));
    const project=<T extends SequenceClip>(c:T,offset:number,track:string):T=>{
      const window=windows.get(c.id);
      if(!c.cameraAudio&&!window)return c;
      if(!c.disabled){
        for(const part of cameraParts(c,offset,window)){
          let id='camera-'+part.id.slice(0,80);
          let serial=0;
          while(ids.has(id))id='camera-'+(++serial)+'-'+part.id.slice(0,80);
          ids.add(id);
          const {start,end,speed,clipGainDb,submix,mixRamps,volume,volumeKeys,panKeys,audioPan,pitchSemitones,fadeIn,fadeOut,assetId}=part;
          audio.push({id,assetId,start,end,speed,clipGainDb,submix,mixRamps,volume,volumeKeys,panKeys,audioPan,pitchSemitones,fadeIn,fadeOut,
            ...('auditionVolume' in part?{auditionVolume:part.auditionVolume}:{}),
            offset:part.offset,muted:!!part.muted,audioPart:{clipId:c.id,ownerTrack:track,embedded:true,department:'Dialogue'}});
        }
      }
      return {...c,muted:true,cameraAudio:undefined,audioEdges:undefined,audioJoin:undefined};
    };
    q={...q,clips:sequenceLayout(q.clips,q.fps).map(x=>project(x.clip,x.offset,'V1')),
      overlays:q.overlays?.map(c=>project(c,c.offset,videoTrackKey(overlayTrackIndex(c)))),audio};
  }
  if (![...q.clips, ...(q.overlays ?? [])].some((c) => c.takeStack)) return q;
  return {
    ...q,
    clips: q.clips.flatMap((c) => expand(c, q.fps, false)),
    overlays: q.overlays?.flatMap((c) => expand(c, q.fps, true)),
  };
}
// A transition crossing a comp cut needs a multi-source blend. Reject that
// edit explicitly instead of shortening the overlap and moving later shots.
export function crossesTakeCut(q: ProductionSequence) {
  if (!q.clips.some((c) => c.transitionIn) || !q.clips.some((c) => c.takeStack || c.takePart)) return false;
  const layout = sequenceLayout(compSequence(q).clips, q.fps);
  return layout.some((x, i) => i > 0 && x.transitionInDuration > Math.min(x.duration, layout[i - 1].duration) + 1e-6);
}
export function occupied(q: ProductionSequence, target: string, start: number, end: number) {
  const spans =
    target === 'V1'
      ? sequenceLayout(q.clips, q.fps)
      : (q.overlays ?? []).filter((o) => videoTrackKey(overlayTrackIndex(o)) === target).map((o) => ({ offset: o.offset, duration: clipDuration(o, q.fps) }));
  return spans.some((x) => x.offset < end - 1e-6 && x.offset + x.duration > start + 1e-6);
}
// Only actual edits occupy picture tracks. The requested track is stable
// even if an unrelated layer is free or a guide overlaps the request.
export function takePlacement(q: ProductionSequence, target: ShootingTarget, range: [number,number], fps: number = q.fps) {
  const [first, last] = range.map(f => Math.round(f / fps * q.fps));
  const offset = first / q.fps, end = last / q.fps;
  const available = !q.trackStates?.[target]?.locked && isTrackVisible(target, q.trackStates) &&
    !occupied(q, target, offset, end);
  return {offset, target, available, duration:(last-first)/q.fps};
}

// Resolve against the edit at completion, not a snapshot of the entire timeline.
// The requested span and the actual clip must both fit. A higher visible layer
// covering this time would hide a lower take even if its target were empty.
export function videoDestination(
  q:ProductionSequence, target:ShootingTarget, offset:number, span:number, newTrack=false,
):ShootingTarget | undefined {
  if (!isShootingTarget(target) || !(span>0) || !Number.isFinite(offset) || offset<0) return;
  const end=offset+span;
  let lowest=newTrack ? overlayTrackCountFor(q)+2 : Number(target.slice(1));
  for(const c of q.overlays??[]){
    const track=overlayTrackIndex(c);
    if(track<0 || c.offset>=end-1e-6 || c.offset+clipDuration(c,q.fps)<=offset+1e-6)continue;
    if(!c.disabled && isTrackVisible(videoTrackKey(track),q.trackStates)) lowest=Math.max(lowest,track+3);
  }
  for(let n=lowest;n<=maxVideoTracks;n++){
    if(n===1 && q.clips.length>=maxPrimaryClips)continue;
    if(n>1 && (q.overlays?.length??0)>=maxOverlayClips)break;
    const key:ShootingTarget=`V${n}`;
    if(!q.trackStates?.[key]?.locked && isTrackVisible(key,q.trackStates) && !occupied(q,key,offset,end))return key;
  }
}

// A V1 insertion can still be refused if it would change a transition.
// Retry on an upper layer, without splitting or moving the surrounding edit.
export function insertFinalVideo(q:ProductionSequence, target:ShootingTarget, clip:SequenceClip, requested=0, newTrack=false) {
  const offset=clip.offset??0;
  const span=Math.max(clipDuration(clip,q.fps),requested);
  let destination=videoDestination(q,target,offset,span,newTrack);
  let sequence=destination ? placeFreeVideo(q,destination,clip,span) : q;
  if(sequence===q && destination==='V1'){
    destination=videoDestination(q,'V2',offset,span);
    if(destination)sequence=placeFreeVideo(q,destination,clip,span);
  }
  return {sequence, destination:sequence===q?undefined:destination};
}

// A reopened shot can already have a generated take, including a clip
// restored manually from the Library. Never attach to an unrelated edit.
export function referenceStackAt(
  q: ProductionSequence, store: ShootingTakeStore, sequenceId: string, videoIds: string[],
  start: number, end: number, target: ShootingTarget,
) {
  if (!videoIds.length) return;
  const candidates = [
    ...sequenceLayout(q.clips, q.fps).map(({clip, offset}) => ({clip, offset, track:'V1'})),
    ...(q.overlays??[]).map(clip => ({clip, offset:clip.offset, track:videoTrackKey(overlayTrackIndex(clip))})),
  ].filter(({clip,offset,track}) => clip.takeStack && !clip.disabled && Math.round(offset*q.fps) === start &&
    (track === target || target === 'V1' && !occupied(q,target,start/q.fps,end/q.fps)));
  if (candidates.length !== 1) return;
  const id = candidates[0].clip.takeStack!.shotId;
  if (store.snapshots.some(s => s.sequenceId === sequenceId && s.shotId === id &&
      s.target !== 'Storyboard' && !s.guideDeliveryId && s.fps === q.fps &&
      s.anchorFrame === start && s.requestRange[1] === end &&
      s.manifest.some(m => m.kind === 'video' && videoIds.includes(m.assetId)))) return id;
}

export function usesTake(clip: SequenceClip, takeId: string) {
  const stack = clip.takeStack;
  if (!stack) return false;
  const fps = fpsExact(stack.fps);
  return activeComp(stack).segments.some(s => s.takeId === takeId &&
    s.endFrame > clip.start * fps + 1e-6 && s.startFrame < clip.end * fps - 1e-6);
}

// Keep the submitted anchor, actual media duration and existing edits on every layer.
// A failed placement leaves the job ready for review. Never split a clip or conform to a gap here.
export function placeFreeVideo(q: ProductionSequence, target: string, clip: SequenceClip, requested = 0): ProductionSequence {
  const offset = clip.offset ?? 0;
  const duration = clipDuration(clip, q.fps);
  if (!isPictureTrack(target) || q.trackStates?.[target]?.locked || !isTrackVisible(target,q.trackStates) ||
    !Number.isFinite(offset) || offset < 0 || !(clip.end > clip.start) || !(duration > 0) ||
    occupied(q, target, offset, offset + Math.max(duration, requested))) return q;
  if (target !== 'V1') {
    const track = target[0] === 'V' ? Number(target.slice(1)) - 2 : -Number(target.slice(1));
    return {
      ...q,
      overlays: [...(q.overlays ?? []), { ...clip, offset, track, opacity: 1 }],
      ...(track >= 0 ? { overlayTrackCount: Math.max(track + 1, q.overlayTrackCount ?? 0) }
        : { underlayTrackCount: Math.max(-track, q.underlayTrackCount ?? 0) }),
    };
  }
  const before = sequenceLayout(q.clips, q.fps);
  const i = before.findIndex(x => x.offset > offset);
  if (i >= 0 && before[i].clip.transitionIn) return q;
  const clips = [...q.clips];
  const insertAt = i < 0 ? clips.length : i;
  clips.splice(insertAt, 0, { ...clip, offset });
  const after = sequenceLayout(clips, q.fps);
  if (Math.abs(after[insertAt].offset - offset) > 1e-6 ||
    before.some((x, n) => Math.abs(after[n >= insertAt ? n + 1 : n].offset - x.offset) > 1e-6)) return q;
  return { ...q, clips };
}

export function placementKey(q: ProductionSequence) {
  return JSON.stringify([
    q.fps,
    q.ratio,
    ...[...q.clips, ...(q.overlays ?? [])].map((c) => [
      c.id,
      c.assetId,
      c.start,
      c.end,
      c.speed,
      c.offset,
      (c as any).track,
      c.transitionIn,
      // A comp switch can change the entire picture without changing the
      // base asset ID. Hold late work if the picture was replaced or hidden.
      ...(c.disabled ? ['disabled'] : []),
      ...(c.takeStack && (c.takeStack.comps.length > 1 || activeComp(c.takeStack).segments.some(s => s.assetId !== c.assetId))
        ? [activeComp(c.takeStack)] : []),
    ]),
  ]);
}
function firstStack(snapshot: TakeSnapshot, asset: ProductionAsset, fps: number): Stack {
  const frames = Math.max(1, Math.round((asset.metadata.duration ?? 0) * fpsExact(fps)));
  const segment: Segment = {
    takeId: snapshot.snapshotId,
    assetId: asset.id,
    startFrame: 0,
    endFrame: frames,
    sourceInFrame: 0,
    sourceFrames: frames,
  };
  return {
    shotId: snapshot.shotId ?? snapshot.snapshotId,
    fps,
    frames,
    duration: asset.metadata.duration,
    active: '1',
    comps: [{ id: '1', segments: [segment] }],
  };
}

// A generated video can also enter the edit via the bin (e.g. after a
// collision). Only bind new instances, never reinterpret an existing edit.
export function linkTakeClips(
  previous: ProductionSequence,
  next: ProductionSequence,
  store: ShootingTakeStore,
  assets: ProductionAsset[],
) {
  const oldIds = new Set([...previous.clips, ...(previous.overlays ?? [])].map((c) => c.id));
  const added = (c: SequenceClip) => !c.takeStack && !oldIds.has(c.id);
  if (!store.jobs.length || ![...next.clips, ...(next.overlays ?? [])].some(added)) return next;
  const byId = new Map(store.snapshots.map((s) => [s.snapshotId, s]));
  const bindings = new Map(
    store.jobs.filter((j) => j.outputAssetIds.length).map((j) => [j.outputAssetIds[0], byId.get(j.snapshotId)]),
  );
  const link = <T extends SequenceClip>(clip: T): T => {
    if (!added(clip)) return clip;
    const source = bindings.get(clip.assetId);
    const asset = assets.find((a) => a.id === clip.assetId);
    if ((!source?.bundle && !source?.framePair) || asset?.kind !== 'video' || !asset.metadata.duration) return clip;
    return { ...clip, takeStack: firstStack(source, asset, next.fps) };
  };
  return { ...next, clips: next.clips.map(link), overlays: next.overlays?.map(link) };
}
export function placeTakes(
  q: ProductionSequence,
  store: ShootingTakeStore,
  assets: ProductionAsset[],
  seqId: string,
  manual?: string,
  newTrack = false,
  projectId?:string,
) {
  let next = q;
  if (!manual && !store.jobs.some(j => j.status === 'ready' && j.outputAssetIds.length && !j.held))
    return { sequence: q, store };
  const jobs = store.jobs.slice();
  const indices = new Map(jobs.map((j, i) => [j.snapshotId, i]));
  for (const snapshot of [...store.snapshots].reverse()) {
    const i = indices.get(snapshot.snapshotId) ?? -1, job = jobs[i];
    if (!job || (projectId && snapshot.projectId!==projectId) || snapshot.sequenceId !== seqId || snapshot.target === 'Storyboard' || snapshot.guideDeliveryId) continue;
    if (manual ? manual !== snapshot.snapshotId || !['ready','inserted'].includes(job.status)
               : job.status !== 'ready' || job.held || !snapshot.autoPlace) continue;
    const asset = assets.find(a => a.id === job.outputAssetIds[0]);
    const seconds = Number(asset?.metadata.duration);
    if (!asset || asset.kind !== 'video' || !Number.isFinite(seconds) || !(seconds>0)) continue;
    const frame=snapshot.framePair;
    if(frame && (frame.sequenceId!==seqId||frame.fps!==q.fps||frame.ratio!==q.ratio||
        (frame.frameSize!==undefined && frame.frameSize!==JSON.stringify(projectDimensions(q))))){
      jobs[i]={...job,held:true,errorMessage:'Sequence format changed. Review the frame pair before placing this result.'};
      continue;
    }
    const clips = [...next.clips, ...(next.overlays ?? [])];
    // A shot can have many takes. Only the requested take in a live comp
    // (or the same manually imported output) proves this job was placed.
    const existing = clips.filter(c => c.takeStack ? usesTake(c,snapshot.snapshotId) : c.assetId === asset.id);
    if (existing.length) {
      jobs[i] = { ...job, held: undefined, status: 'inserted', insertedClipIds: existing.map(c => c.id) };
      continue;
    }
    // Use Take explicitly switches an existing comp. The separate + Track
    // action and every automatic delivery always preserve the other takes.
    if (manual && !newTrack && clips.some(c => c.takeStack?.shotId === (snapshot.shotId ?? snapshot.snapshotId))) continue;
    const {offset, duration} = takePlacement(next, snapshot.target, snapshot.requestRange, snapshot.fps);
    if (Math.round(seconds * q.fps) < 1 || !(duration>0)) {
      jobs[i] = { ...job, held:true };
      continue;
    }
    const clip: SequenceClip = {
      id: createLocalId(), assetId: asset.id, start: 0,
      // Wan can return a few extra frames. Trim the timeline instance only.
      end: snapshot.manifest.some(m => m.kind === 'video' && m.status === 'included')
        ? Math.min(seconds, duration) : seconds,
      offset, volume: 1, takeStack: firstStack(snapshot, asset, q.fps),
    };
    const placed = insertFinalVideo(next, snapshot.target, clip, duration, manual ? newTrack : snapshot.newTrack);
    if (!placed.destination) {
      if (!job.held) jobs[i] = { ...job, held: true };
      continue;
    }
    next = placed.sequence;
    jobs[i] = { ...job, held: undefined, status: 'inserted', insertedClipIds: [clip.id] };
  }
  return { sequence: next, store: jobs.some((j, i) => j !== store.jobs[i]) ? { ...store, jobs } : store };
}
export function migrateTakes(
  current: ShootingTakeStore | undefined,
  legacy: ShootingTakeStore,
  projectId: string,
): ShootingTakeStore {
  if (current?.migrated) return current;
  const ids = new Set(current?.snapshots.map((s) => s.snapshotId));
  const snapshots = legacy.snapshots
    .filter((s) => {
      if (
        !s?.snapshotId ||
        !s.requestId ||
        s.projectId !== projectId ||
        !Array.isArray(s.manifest) ||
        !Array.isArray(s.requestRange) ||
        ids.has(s.snapshotId)
      )
        return false;
      ids.add(s.snapshotId);
      return true;
    })
    .map((s) => ({
      ...s,
      autoPlace: false,
      manifest: s.manifest.map((m) => {
        const { url, ...safe } = m as typeof m & { url?: string };
        return safe;
      }),
    }));
  return {
    ...current,
    migrated: true,
    snapshots: [...(current?.snapshots ?? []), ...snapshots],
    jobs: [
      ...(current?.jobs ?? []),
      ...legacy.jobs.filter((j) => snapshots.some((s) => s.snapshotId === j?.snapshotId)),
    ],
  };
}
