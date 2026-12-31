import type {ProductionSequence, SequenceAudio, SequenceClip, SequenceOverlay, TrackState} from './assets';
import {soundSlots} from './audioEdit';
import {audioTrackCountFor, audioTrackIndex, overlayTrackCountFor, overlayTrackIndex, underlayTrackCountFor, videoTrackKey} from './sequence';

export type TrackAction = 'clear'|'remove'|'up'|'down'|'empty'|'rename';
export type TrackRow = {
  key:string;
  state:TrackState;
  clips:SequenceClip[];
  fixed:boolean;
  assigned:boolean;
  pending:boolean;
  outsideEditor?:boolean;
};
const audioKey=(a:SequenceAudio)=>'A'+(audioTrackIndex(a)+1);
const overlayKey=(o:SequenceOverlay)=>videoTrackKey(overlayTrackIndex(o));
const videoIndex=(key:string)=>key[0]==='V'?Number(key.slice(1))-2:-Number(key.slice(1));
const numbers=(n:number,fn:(i:number)=>string)=>Array.from({length:n},(_,i)=>fn(i));

// Groups stay on their side of the primary cut. Indices increase outward
// from V1, while the V tracks are drawn in the opposite order on screen.
export function timelineTracks(q:ProductionSequence,pending:ReadonlySet<string>=new Set()){
  const groups=[
    numbers(overlayTrackCountFor(q),videoTrackKey),
    ['V1'],
    numbers(underlayTrackCountFor(q),i=>videoTrackKey(-1-i)),
    numbers(audioTrackCountFor(q),i=>'A'+(i+1)),
  ];
  const rows=new Map<string,TrackRow>();
  const voices=new Set(q.session?.voices.map(v=>'A'+(v.track+1)));
  for(const key of groups.flat()){
    const state=q.trackStates?.[key]??{};
    rows.set(key,{key,state,clips:[],fixed:!!state.locked,assigned:voices.has(key),pending:pending.has(key)});
  }
  function add(key:string,clip:SequenceClip){
    const row=rows.get(key);
    if(row){
      row.clips.push(clip);
      row.fixed ||= !!clip.locked;
    }
  }
  for(const c of q.clips)add('V1',c);
  for(const c of q.overlays??[]){
    const id=overlayKey(c);
    add(id,c);
    // Older projects can carry layers outside the visible V2–V5 range.
    // Never merge or discard such a layer through its clamped display row.
    if((c.track??0)>3){
      const last=rows.get(id)!;
      last.outsideEditor=true;
      last.fixed=true;
    }
  }
  for(const a of q.audio)add(audioKey(a),a);

  const adjacent=(key:string,direction:'up'|'down')=>{
    const keys=groups.find(g=>g.includes(key));
    if(!keys)return;
    const i=keys.indexOf(key)+((direction==='up')===key.startsWith('V')?1:-1);
    return keys[i];
  };
  // Removing a row also renumbers every row after it. A protected row
  // must retain its original address, even when it currently has no clips.
  const empty:string[]=[];
  for(const group of groups)for(const key of [...group].reverse()){
    const r=rows.get(key)!;
    if(key==='V1'||r.fixed||r.pending)break;
    const s=r.state;
    if(!r.clips.length&&!r.assigned&&!s.label&&!s.department&&!s.muted&&!s.solo&&
      (s.fader??1)===1&&!s.pan)empty.push(key);
  }
  function reason(key:string,action:TrackAction){
    const row=rows.get(key);
    if(!row)return 'Track unavailable.';
    if(action==='empty')return empty.length?'':'No unused tracks.';
    if(action==='rename')return row.state.locked?'Unlock this track first.':'';
    if(action==='remove'&&key==='V1')return 'V1 is the primary track.';
    if(action==='remove'&&row.assigned)return 'This track is assigned to a voice.';
    const group=groups.find(g=>g.includes(key))!;
    const keys=action==='remove'?group.slice(group.indexOf(key)):
      action==='clear'?[key]:[key,adjacent(key,action)];
    for(const id of keys){
      const r=id&&rows.get(id);
      if(!r)return 'Track boundary.';
      if(r.pending)return 'A take is pending on this track.';
      if(r.outsideEditor)return 'This project has layers above V5.';
      if(r.fixed)return 'Unlock the affected tracks and clips first.';
    }
    if(action==='clear'&&!row.clips.length)return 'Track is empty.';
    return '';
  }
  return {groups,rows,adjacent,empty,reason};
}

export function editTimelineTrack(q:ProductionSequence,key:string,action:TrackAction,
  pending?:ReadonlySet<string>,name=''):ProductionSequence {
  const layout=timelineTracks(q,pending);
  const issue=layout.reason(key,action);
  if(issue)throw Error(issue);
  const row=layout.rows.get(key)!;
  const states={...q.trackStates};
  if(action==='rename'){
    const label=name.trim().slice(0,100);
    if(label===(row.state.label??''))return q;
    states[key]={...row.state};
    if(label)states[key].label=label;
    else delete states[key].label;
    return {...q,trackStates:states};
  }
  const removed=new Set(action==='empty'?layout.empty:action==='remove'?[key]:[]);
  const swap=action==='up'||action==='down'?layout.adjacent(key,action):undefined;
  const next={...q};
  const moved=new Map<string,string>();
  for(const [n,group] of layout.groups.entries()){
    const keep=group.filter(k=>!removed.has(k));
    // A legacy or imported project can infer its row count from clips.
    // Clearing or swapping its last populated row must keep that row.
    if(keep.length!==group.length||((action==='clear'||swap)&&group.includes(key))){
      if(n===0)next.overlayTrackCount=keep.length;
      if(n===2)next.underlayTrackCount=keep.length;
      if(n===3)next.audioTrackCount=keep.length;
    }
    if(swap&&group.includes(key)){
      const a=keep.indexOf(key),b=keep.indexOf(swap);
      [keep[a],keep[b]]=[keep[b],keep[a]];
    }
    keep.forEach((old,i)=>{if(old!==group[i])moved.set(old,group[i]);});
  }
  for(const k of [...removed,...moved.keys()])delete states[k];
  for(const [from,to] of moved)if(q.trackStates?.[from])states[to]=q.trackStates[from];
  if(q.trackStates)next.trackStates=states;

  const drop=(k:string)=>removed.has(k)||action==='clear'&&k===key;
  if(drop('V1'))next.clips=[];
  const affected=(k:string)=>drop(k)||moved.has(k);
  if(q.overlays?.some(c=>affected(overlayKey(c))))next.overlays=q.overlays.flatMap(clip=>{
    const track=overlayKey(clip);
    if(drop(track))return [];
    const to=moved.get(track);
    return [to?{...clip,track:videoIndex(to)}:clip];
  });
  if(q.audio.some(a=>affected(audioKey(a))||moved.has(a.audioPart?.ownerTrack)))next.audio=q.audio.flatMap(clip=>{
    const from=audioKey(clip);
    if(drop(from))return [];
    const to=moved.get(from);
    const owner=moved.get(clip.audioPart?.ownerTrack);
    if(owner)clip={...clip,audioPart:{...clip.audioPart!,ownerTrack:owner}};
    if(!to)return [clip];
    const track=Number(to.slice(1))-1;
    // Unassigned clips normally use A1 as music and A2+ as voice. Keep
    // their original ducking bus when deletion changes that convention.
    if((from==='A1'||to==='A1')&&!clip.submix?.department&&!clip.cue&&!clip.audioPart&&!q.trackStates?.[from]?.department)
      return [{...clip,track,submix:{fader:1,pan:0,...clip.submix,department:from==='A1'?'Music' as const:'Dialogue' as const}}];
    return [{...clip,track}];
  });
  if(q.session?.voices.some(v=>moved.has('A'+(v.track+1)))){
    next.session={...q.session,voices:q.session.voices.map(v=>{
      const to=moved.get('A'+(v.track+1));
      return to?{...v,track:Number(to.slice(1))-1}:v;
    })};
  }
  // Follow the live shooting destination, never rewrite frozen requests.
  const dir=q.shooting?.directorState;
  if(dir?.target&&(moved.has(dir.target)||removed.has(dir.target))){
    next.shooting={...q.shooting!,directorState:{...dir,target:(moved.get(dir.target)??'V1') as typeof dir.target}};
  }
  if(q.animatic&&(next.overlays!==q.overlays||next.clips!==q.clips)){
    const pictures=new Map([...next.clips,...(next.overlays??[])].map(c=>[c.id,c]));
    const old=new Map([...q.clips,...(q.overlays??[])].map(c=>[c.id,c]));
    next.animatic={...q.animatic,
      slots:q.animatic.slots.map(s=>{
        const prior=old.get(s.clipId),current=pictures.get(s.clipId);
        const target=moved.get(s.track);
        return s.picture&&target&&prior&&current&&prior!==current&&overlayKey(prior as SequenceOverlay)===s.track?
          {...s,track:target}:s;
      }),
      decisions:q.animatic.decisions.map(d=>{
        if(!d.active||!old.has(d.overlayId))return d;
        const clip=pictures.get(d.overlayId);
        if(!clip)return {...d,active:false};
        return old.get(d.overlayId)!==clip&&d.overlayKey===JSON.stringify(old.get(d.overlayId))?
          {...d,overlayKey:JSON.stringify(clip)}:d;
      })};
  }
  return next;
}

// Audio can share a lane with earlier or later material. Consider extended
// J/L cuts and fades as occupied, along with the visible clip body.
export function freeAudioTrack(q:ProductionSequence,offset:number,duration:number){
  const start=Math.round(offset*48000),end=start+Math.round(duration*48000);
  const busy=new Set(q.session?.voices.map(v=>'A'+(v.track+1)));
  for(const s of soundSlots(q)){
    if(s.audio&&Math.max(s.end,s.hi)>start&&Math.min(s.start,s.lo)<end)busy.add(s.track);
  }
  for(let n=0;n<16;n++){
    const id='A'+(n+1);
    const state=q.trackStates?.[id];
    if(!busy.has(id)&&!state?.locked&&!state?.muted)return n;
  }
  return -1;
}
