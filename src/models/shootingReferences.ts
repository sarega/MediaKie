import type {ProductionSequence, ProductionStudio, SequenceClip} from './assets';
import type {ReferenceTrack, ShootingPlan} from './shooting';
import {sequenceLayout} from './sequence';
import {activeComp} from './takeStack';
import {findGuide} from './guideData';

export function workshopVideos(q:ProductionSequence,studio?:ProductionStudio) {
  const sequences=[q,...(studio?.savedSequences??[]).map(row=>row.sequence)];
  return new Set(sequences.flatMap(seq=>seq.animatic?.renders.flatMap(r=>r.guides.map(g=>g.video))??[]));
}

export function addsGuidePicture(q:ProductionSequence, next:ProductionSequence, guides:ReadonlySet<string>) {
  if (!guides.size || next.clips===q.clips && next.overlays===q.overlays) return false;
  const existing=new Map([...q.clips,...(q.overlays??[])].map(c=>[c.id,c.assetId]));
  return [...next.clips,...(next.overlays??[])].some(c=>guides.has(c.assetId) && existing.get(c.id)!==c.assetId);
}

// Snapshots are evidence of what was actually sent. Normalize only the live
// board or a working copy opened from a snapshot. Never change its manifest.
export function shootingReferencePlan(q:ProductionSequence, plan:ShootingPlan) {
  const guides=q.animatic?.renders.flatMap(r=>r.guides)??[];
  const videos=new Set(guides.map(g=>g.video));
  const endpoints=new Set(guides.flatMap(g=>[g.start,g.end]));
  const legacy=q.session?.script?.source?.projectId==='mediakie:camera-lab';
  let changed=false;
  const tracks:ReferenceTrack[]=[];
  for(const t of plan.tracks){
    const regions:typeof t.regions=[];
    let edited=false;
    for(const r of t.regions){
      if(r.kind==='media' && r.assetIds.length===1){
        const id=r.assetIds[0];
        const auto=/^(lab-[12]-|v[12]-guide-)/.test(r.id);
        if(auto && r.usage==='preview' && !r.previewOnly && (endpoints.has(id) || (!guides.length && legacy && /^lab-track-[12]$/.test(t.id)))){
          changed=edited=true;
          continue;
        }
        if(r.usage==='preview' && !r.previewOnly && (videos.has(id)||legacy&&t.id==='lab-track-0')){
          regions.push({...r,usage:'reference'});
          changed=edited=true;
          continue;
        }
      }
      regions.push(r);
    }
    if(regions.length||!edited)tracks.push(edited?{...t,regions}:t);
  }
  return changed?{...plan,tracks}:plan;
}

// In Final Video → Reference every active media region is an input. The
// exceptional opt-out is explicit and separate from the old preview default.
// A local voice and a restricted guide are checked again before submission.
export function videoReferencePlan(plan:ShootingPlan, local:ReadonlySet<string>=new Set()) {
  let changed=false;
  const tracks=plan.tracks.map(t=>{
    const regions=t.regions.map(r=>{
      if(r.kind!=='media')return r;
      const legacyVoice=t.role==='Dialogue' && t.label==='Voice guide' && r.usage==='preview';
      const usage=r.previewOnly||legacyVoice||r.assetIds.some(id=>local.has(id))?'preview' as const:'reference' as const;
      if(usage===r.usage)return r;
      changed=true;
      return {...r,usage};
    });
    return {...t,regions};
  });
  return changed?{...plan,tracks}:plan;
}

// Older Workshop exports placed an explicitly marked rehearsal master on
// A2. Ordinary production audio, including a final master, stays untouched.
function moveRehearsal(q:ProductionSequence):ProductionSequence {
  const plan=q.shooting;
  if(!plan || !q.animatic || plan.tracks.some(t=>t.id==='lab-master') ||
      q.trackStates?.A2?.label!=='Master · Dialogue') return q;
  const a=q.audio.find(c=>c.track===1 && c.cue?.guide && !c.offset && (c.speed??1)===1);
  if(!a) return q;
  const frames=Math.round((a.end-a.start)*q.fps);
  if(frames<1 || frames>plan.durationFrames || !Number.isFinite(frames))return q;
  const master:ReferenceTrack={
    id:'lab-master',label:'Master',role:'Dialogue',color:'#c4b5fd',
    mute:!!(a.muted||q.trackStates.A2.muted),solo:false,locked:!!(a.locked||q.trackStates.A2.locked),
    regions:[{id:'lab-rehearsal-'+a.id,kind:'media',assetIds:[a.assetId],usage:'reference',
      sourceIn:a.start,sourceDuration:Math.max(a.end,a.start+frames/q.fps),inFrame:0,outFrame:frames}],
  };
  const audio=q.audio.filter(c=>c!==a);
  const trackStates={...q.trackStates};
  if(!audio.some(c=>c.track===1))delete trackStates.A2;
  return {...q,trackStates,audio,shooting:{...plan,tracks:[...plan.tracks,master]}};
}

function withoutGuidePictures(input:ProductionSequence) {
  const q=moveRehearsal(input);
  const book=q.animatic;
  const legacy=q.session?.script?.source?.projectId==='mediakie:camera-lab';
  const plan=q.shooting&&videoReferencePlan(shootingReferencePlan(q,q.shooting));
  if(!book&&!legacy)return plan===q.shooting?q:{...q,shooting:plan};
  const videos=new Set(book?.renders.flatMap(r=>r.guides.map(g=>g.video))??[]);
  if(!book&&legacy)for(const r of plan?.tracks.find(t=>t.id==='lab-track-0')?.regions??[])
    if(r.kind==='media'&&r.id.startsWith('lab-0-'))for(const id of r.assetIds)videos.add(id);
  const auto=(c:SequenceClip)=>{
    if(!videos.has(c.assetId))return false;
    // Keep a real cut, including a composite whose base file is the guide.
    return !c.takeStack || activeComp(c.takeStack).segments.every(s=>videos.has(s.assetId));
  };
  const removed=new Set([...q.clips,...(q.overlays??[])].filter(auto).map(c=>c.id));
  const slots=book?.slots.map(s=>{
    if(s.track==='Reference'||!removed.has(s.clipId)&&s.picture)return s;
    const g=findGuide(q,s.guideId)?.guide;
    if(!g||!plan?.tracks.some(t=>t.regions.some(r=>r.kind==='media'&&r.assetIds.includes(g.video))))return s;
    return {...s,track:'Reference',picture:false};
  });
  const updateBook=slots?.some((s,i)=>s!==book.slots[i]);
  if(!removed.size&&plan===q.shooting&&!updateBook)return q;
  const next={...q,...(plan?{shooting:plan}:{}),...(updateBook?{animatic:{...book,slots}}:{})};
  if(!removed.size)return next;
  // Freeze offsets before removing a guide: a following clip may have been
  // attached to its predecessor rather than positioned absolutely.
  next.clips=sequenceLayout(q.clips,q.fps).flatMap(({clip,offset},i)=>{
    if(removed.has(clip.id))return [];
    if(!i||!removed.has(q.clips[i-1].id))return [clip];
    const {transitionIn,...rest}=clip;
    return [{...rest,offset}];
  });
  if(q.overlays)next.overlays=q.overlays.filter(c=>!removed.has(c.id));
  if(book?.decisions.some(d=>d.active&&removed.has(d.overlayId)))next.animatic={...next.animatic,
    decisions:book.decisions.map(d=>removed.has(d.overlayId)?{...d,active:false}:d)};
  return next;
}

export function shootingBoards(studio:ProductionStudio):ProductionStudio {
  const sequence=withoutGuidePictures(studio.sequence);
  const savedSequences=studio.savedSequences?.map(row=>{
    const sequence=withoutGuidePictures(row.sequence);
    return sequence===row.sequence?row:{...row,sequence};
  });
  return sequence===studio.sequence&&!savedSequences?.some((r,i)=>r!==studio.savedSequences[i])?studio:
    {...studio,sequence,...(savedSequences?{savedSequences}:{})};
}
