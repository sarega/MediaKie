import {ui} from '../i18n';
import React,{useState} from 'react';
import {createLocalId} from '../lib/localId';
import type {ProductionAsset} from '../models/assets';
import {enabledModels,useModelManager} from '../models/modelManager';
import type {ShootingPlan} from '../models/shooting';
import {timelineTimecode} from '../models/sequence';
import {addBoardMedia,defaultVoice,dialogueId,isVoiceModel,voiceInput} from '../models/voiceStudio';
import {readWorkspaceDraft,writeWorkspaceDraft} from '../models/workspaceDraft';
import {estimateModelCredits,type GenerationLog} from '../types';
import {VoiceControls,VoiceModelSelect,voiceField} from './VoiceControls';

const button='rounded-lg border border-neutral-600 bg-neutral-800 px-2 py-2 font-medium hover:bg-neutral-700 disabled:opacity-40';
const primary='w-full rounded-lg bg-teal-300 px-2 py-2 font-semibold text-neutral-950 disabled:opacity-40';
export function ShootingVoice({projectId,sequenceId,plan,frame,assets,logs,save,seek,generate,video}:{
  key?:string;projectId:string;sequenceId:string;plan:ShootingPlan;frame:number;assets:ProductionAsset[];logs:GenerationLog[];
  save:(p:ShootingPlan)=>void;seek:(t:number)=>void;generate?:(p:string,i?:string,v?:string,params?:Record<string,any>)=>Promise<void>;
  video:(id:string,start:number,seconds:number)=>void;
}){
  const {disabledIds}=useModelManager();
  const models=enabledModels(disabledIds).filter(isVoiceModel);
  const scope='animatic-'+sequenceId;
  type Script={text:string;cast:string[]};
  const [drafts,edit]=useState<Record<string,Script>>({});
  const [selected,select]=useState(()=>readWorkspaceDraft(projectId,scope,'model')||dialogueId);
  const model=models.find(m=>m.id===selected)??models[0];
  const [picked,pick]=useState(()=>readWorkspaceDraft(projectId,scope,'voice-'+selected));
  const voice=model&&(model.id===selected&&picked||defaultVoice(model));
  const [style,setStyle]=useState('');
  const [seconds,setSeconds]=useState(4);
  const [image,setImage]=useState('');
  const [audio,setAudio]=useState('');
  const [error,report]=useState('');
  const [busy,submit]=useState(false);
  const [job,remember]=useState<{id:string;start:number}>();
  const images=assets.filter(a=>a.kind==='image');
  const still=images.find(a=>a.id===image)??images[0];
  const board=plan.tracks.filter(t=>t.role==='Storyboard'&&!t.mute).flatMap(t=>t.regions.flatMap(r=>{
    if(r.kind!=='media')return [];
    const asset=images.find(a=>a.id===r.assetIds[0]);
    return asset?[{r,asset}]:[];
  })).sort((a,b)=>a.r.inFrame-b.r.inFrame);
  const current=board.find(({r})=>r.inFrame<=frame&&frame<r.outFrame);
  const slot=current?.r.id??'free';
  const script=React.useMemo<Script>(()=>{
    if(drafts[slot])return drafts[slot];
    try{
      const saved=JSON.parse(readWorkspaceDraft(projectId,scope,slot)||'null');
      if(typeof saved?.text==='string'&&Array.isArray(saved.cast))return saved;
    }catch{}
    return {text:'',cast:[]};
  },[drafts,slot,projectId,scope]);
  const {text,cast}=script;
  function updateScript(change:Partial<Script>){
    const next={...script,...change};
    edit(all=>({...all,[slot]:next}));
    writeWorkspaceDraft(projectId,scope,slot,JSON.stringify(next));
  }
  const fps=plan.fps;
  const time=(f:number)=>timelineTimecode(f/fps,fps);
  const params=model&&voiceInput(model,text,voice,cast,{style});
  const cost=model&&estimateModelCredits(model,{prompt:text.trim(),...params});
  const history=logs.filter(l=>l.type==='audio'&&(l.id===job?.id||l.settingsSnapshot?.__voiceCue?.sequenceId===sequenceId));
  const last=history[0];
  const sounds=assets.filter(a=>a.kind==='audio');
  const sound=sounds.find(a=>a.id===audio)??sounds.find(a=>last&&a.generationLogId===last.id);
  const cue=history.find(l=>l.id===sound?.generationLogId);
  const binding=cue?.settingsSnapshot?.__voiceCue;
  const origin=binding?.stillId?board.find(b=>b.r.id===binding.stillId)?.r.inFrame/fps:binding?.time??(cue&&cue.id===job?.id?job.start/fps:undefined);
  function place(asset:ProductionAsset,start:number,usage:'preview'|'reference'='preview'){
    try{
      const next=addBoardMedia(plan,assets,asset,start,seconds,usage);
      save(next);report('');seek(start/fps);
    }catch(e){report(e.message)}
  }
  async function create(){
    if(!model||!generate||!voice||!text.trim()||busy)return;
    const id=createLocalId();
    const start=current?.r.inFrame??frame;
    report('');submit(true);remember({id,start});setAudio('');
    try{
      await generate(text.trim(),undefined,undefined,{...params,__studioModel:model.logicalId,__layerRequestId:id,
        __voiceCue:{sequenceId,time:start/fps,stillId:current?.r.id},__policy:'manual',__provider:'kie'});
    }catch(e){report(e.message)}
    finally{submit(false)}
  }
  return <div className="space-y-3 text-xs" data-testid="shooting-voice">
    <div className="space-y-2 rounded-xl border border-teal-800/70 bg-teal-950/20 p-2">
      <div className="flex justify-between"><strong>{ui('Storyboard')}</strong><span className="font-mono text-teal-200">{time(frame)}</span></div>
      {board.length>0&&<button type="button" className={button+' w-full'} onClick={()=>seek(board[0].r.inFrame/fps)}>{ui('Go to board start')}</button>}
      <div className="flex gap-1 overflow-x-auto">{board.map(({r,asset},i)=><button type="button" key={r.id} aria-label={ui('Go to still') + ' '+(i+1)} aria-pressed={current?.r.id===r.id}
        className="w-20 shrink-0 rounded-md border border-neutral-700 p-1 aria-pressed:border-teal-300 aria-pressed:bg-teal-900" onClick={()=>seek(r.inFrame/fps)}>
        <img className="h-10 w-full object-contain" src={asset.url} alt={asset.name}/>{i+1} · {+((r.outFrame-r.inFrame)/fps).toFixed(2)}{ui('s')}</button>)}</div>
      {still?<><div className="flex gap-2"><img src={still.url} alt="" className="h-10 w-14 object-contain"/>
        <select aria-label={ui('Storyboard still')} className={voiceField} value={still.id} onChange={e=>setImage(e.target.value)}>{images.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
        <div className="flex items-end gap-2"><label className="w-20">{ui('Seconds')}<input className={voiceField} type="number" min={0.1} max={45} step={0.1} value={seconds||''} onChange={e=>setSeconds(Number(e.target.value))}/></label>
        <button type="button" className={button+' flex-1'} disabled={seconds<0.1||seconds>45} onClick={()=>place(still,board.at(-1)?.r.outFrame??frame)}>{board.length?ui('Append still'):ui('Add still at playhead')}</button></div></>
        :<p>{ui('Add images from the Library to start a board.')}</p>}
      {current&&<button type="button" className={button+' w-full text-teal-200'} onClick={()=>video(current.asset.id,current.r.inFrame,(current.r.outFrame-current.r.inFrame)/fps)}>{ui('Use still as video start frame →')}</button>}
    </div>
    <VoiceModelSelect model={model} choose={m=>{select(m.id);writeWorkspaceDraft(projectId,scope,'model',m.id);pick(readWorkspaceDraft(projectId,scope,'voice-'+m.id))}}/>
    {model&&<>
      <label className="block">{ui('Script ·')} {current?ui('Still') + ' '+(board.indexOf(current)+1):ui('Playhead')}<textarea className={voiceField} rows={4} aria-label={ui('Shooting script')} value={text} placeholder={ui('Enter dialogue or narration…')} onChange={e=>updateScript({text:e.target.value})}/></label>
      <VoiceControls key={model.id} model={model} text={text} voice={voice} choose={v=>{pick(v);writeWorkspaceDraft(projectId,scope,'voice-'+model.id,v)}} cast={cast} setCast={c=>updateScript({cast:c})}/>
      {model.familyId==='google-gemini-tts'&&<label>{ui('Speaking style')}<input className={voiceField} value={style} onChange={e=>setStyle(e.target.value)}/></label>}
      <button type="button" className={primary} disabled={!generate||busy||!text.trim()||!voice} onClick={create}>{busy?ui('Submitting…'):ui('Generate speech')}{cost!=null?' · ~'+cost+' ' + ui('cr'):' ' + ui('· variable cost')}</button>
    </>}
    {last&&<p role="status" className="break-words">{last.modelName} · {last.error||last.status}</p>}
    <label className="block">{ui('Voice take')}<select aria-label={ui('Voice take')} className={voiceField} value={sound?.id??''} onChange={e=>setAudio(e.target.value)}>
      <option value="">{ui('Latest result')}</option>{sounds.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    {sound&&<><audio controls className="w-full" preload="metadata" src={sound.url}/>
      <div className="flex flex-wrap gap-1">{Number.isFinite(origin)&&<button type="button" className={button} onClick={()=>place(sound,Math.round(origin*fps))}>{ui('Place at')} {time(Math.round(origin*fps))}</button>}
      <button type="button" className={button} onClick={()=>place(sound,frame)}>{ui('Place at playhead')}</button><button type="button" className={button} onClick={()=>place(sound,frame,'reference')}>{ui('Use as audio Ref')}</button></div></>}
    {error&&<p role="alert" className="text-amber-300">{ui(error)}</p>}
    <p className="text-neutral-400">{ui('Press Play to review stills with dialogue. Board and voice guides are preview-only. Audio Ref can be sent to compatible video models. Drag their edges on the timeline to adjust timing.')}</p>
  </div>
}
