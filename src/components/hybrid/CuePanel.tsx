import React,{useState} from 'react';
import {Music,Trash2} from 'lucide-react';
import {ui} from '../../i18n';
import {audioTrackKey} from '../../models/sessionPlayback';
import {clipDuration,isTrackLocked} from '../../models/sequence';
import {saveSongCue,cueValid,type CueInput} from '../../models/hybridStory';
import {type Work,NumberField,Switch} from './shared';

const parts={solo:'Solo',duet:'Duet',dialogue:'Dialogue',instrumental:'Instrumental'};
export function CuePanel({w,range}:{w:Work;range?:[number,number]}){
  const {sequenceId,q,h}=w;
  const [id,choose]=useState('');
  const clip=q.audio.find(c=>c.id===id)??q.audio[0];
  const start=Math.ceil((clip?.offset??0)*q.fps-1e-6);
  const end=clip?Math.floor((clip.offset+clipDuration(clip,q.fps))*q.fps+1e-5):0;
  const [span,edit]=useState<[number,number]>();
  const bounds=range&&range[1]>start&&range[0]<end?[Math.max(start,range[0]),Math.min(end,range[1])]:[start,end];
  const [from,to]=span??bounds;
  const [part,partOf]=useState<CueInput['part']>('solo');
  const [singer,sing]=useState(''),[character,role]=useState('');
  const [offscreen,off]=useState(false),[lock,setLock]=useState(false);
  const locked=clip&&isTrackLocked(audioTrackKey(clip),q.trackStates);
  const cues=h.cues.filter(c=>c.sequenceId===sequenceId).sort((a,b)=>a.from-b.from);
  const add=()=>void w.act(async()=>{
    const input={sequenceId,audioId:clip.id,part,singer:part==='instrumental'?'':singer.trim(),character:character.trim(),
      offscreen:part!=='instrumental'&&offscreen,from,to};
    await w.editStudio(prev=>saveSongCue(prev,input,lock));
    setLock(false);
  },ui('Cue saved. No audio was added or moved.'));
  return <details className="hy-cues" data-testid="hy-cues">
    <summary><Music size={15}/>{ui('Song and dialogue cues')} · {cues.length}</summary>
    <p>{ui('Optional. Mark overlapping voices on the existing mix. The recording stays on this Mac.')}</p>
    {!!clip?<><label>{ui('Master or stem')}<select data-testid="hy-cue-track" value={clip.id} onChange={e=>{choose(e.target.value);edit(undefined);setLock(false);}}>
      {q.audio.map(c=><option key={c.id} value={c.id}>{w.assets.find(v=>v.id===c.assetId)?.name} · {c.offset.toFixed(2)}s</option>)}
    </select></label>
    <div className="hy-inline">
      <NumberField test="hy-cue-in" label={ui('In (frames)')} value={from} min={start} max={end-1} change={v=>edit([v,to])}/>
      <NumberField test="hy-cue-out" label={ui('Out (frames)')} value={to} min={start+1} max={end} change={v=>edit([from,v])}/>
    </div>
    <label>{ui('Part')}<select data-testid="hy-cue-part" value={part} onChange={e=>partOf(e.target.value as CueInput['part'])}>
      {Object.entries(parts).map(([key,label])=><option key={key} value={key}>{ui(label)}</option>)}
    </select></label>
    {part!=='instrumental'&&<><label>{ui('Singer or speaker')}<input data-testid="hy-singer" maxLength={180} value={singer} onChange={e=>sing(e.target.value)}/></label>
      <Switch label={ui('Voice off screen')} value={offscreen} change={off}/></>}
    <label>{ui('Character on screen')}<input data-testid="hy-role" maxLength={180} value={character} onChange={e=>role(e.target.value)}/></label>
    <Switch label={ui('Lock this audio track')} value={locked||lock} disabled={locked} change={setLock}/>
    <button type="button" data-testid="hy-cue-add" className="hy-btn" disabled={from>=to||from<start||to>end} onClick={add}>{ui('Add cue')}</button>
    </>:<p>{ui('Place an audio clip in Editing to add a cue.')}</p>}
    {cues.map(c=><div className="hy-row" key={c.id} data-testid="hy-cue">
      <p className="hy-wide">{c.from}–{c.to}f · {ui(parts[c.part])} · {w.assets.find(a=>a.id===c.anchor.cueAssetId)?.name}
        <br/>{c.singer} {c.offscreen&&ui('Voice off screen')} · {c.character}</p>
      {!cueValid(q,c)&&<p className="hy-warn">{ui('The guide changed. Choose its start again or select a free take.')}</p>}
      <button type="button" className="hy-btn" aria-label={ui('Remove cue')} title={ui('Remove cue')} onClick={()=>void w.act(()=>
        w.update(prev=>({...prev,cues:prev.cues.filter(item=>item.id!==c.id)})))}><Trash2 size={16}/></button>
    </div>)}
  </details>;
}
