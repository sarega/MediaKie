import React,{useEffect,useRef,useState} from 'react';
import {Bot,Check,LoaderCircle,Mic,Play} from 'lucide-react';
import {ui} from '../../i18n';
import type {GenerationLog} from '../../types';
import type {ProductionAsset,ProductionLibrary} from '../../models/assets';
import type {SequenceFps} from '../../models/timebase';
import type {ExplainerRow} from '../../models/explainer';
import {narratedRow,speechItem,unvoiced,type SpeechItem} from '../../models/explainerSpeech';
import {availableNarrator,localSpeech,narratorName,type SpeechModel,type Narrator} from '../../models/narration';
import {ToggleSwitch} from '../../ui/ToggleSwitch';
import {ExplainerSheet} from './ExplainerSheet';
import {NarratorPicker} from './NarratorPicker';
import {macSpeech,kieSpeech,pendingSpeech,type GenerateSpeech} from './generateSpeech';

type Props={
  projectId:string;profile:Narrator;models:SpeechModel[];rows:ExplainerRow[];index:number;fps:SequenceFps;
  logs:GenerationLog[];generate:GenerateSpeech;flush:()=>Promise<ProductionLibrary>;close:()=>void;
  apply:(profile:Narrator)=>void;ask?:(profile:Narrator,script:string)=>void;
  done:(row:ExplainerRow,asset:ProductionAsset,profile:Narrator)=>void;
};
export function ExplainerNarration({projectId,profile,models,rows,index,fps,logs,generate,flush,close,apply,ask,done}:Props){
  const [n,choose]=useState(profile);
  const [batch,all]=useState(true);
  const [allowed,allow]=useState(false);
  const [busy,stage]=useState('');
  const [total,setTotal]=useState(0);
  const [count,step]=useState(0);
  const [issue,warn]=useState('');
  const active=useRef<AbortController>();
  const history=useRef(logs);history.current=logs;
  const audio=useRef<HTMLAudioElement>();
  const stop=()=>{
    active.current?.abort();
    if(audio.current){audio.current.pause();URL.revokeObjectURL(audio.current.src);audio.current=undefined;}
  };
  useEffect(()=>stop,[]);
  const selected=rows[index];
  const script=rows.filter(r=>r.included).map(r=>r.narration?.trim()||r.title).join('\n');
  const ready=availableNarrator(n,models);
  const local=n.modelId===localSpeech;
  const list:SpeechItem[]=[];
  let error='';
  if(ready&&n.mode==='manual'){
    try{
      const targets=batch?unvoiced(rows,n):[selected];
      for(const r of targets){
        const item=speechItem(r,n);
        if(item)list.push(item);
      }
    }catch(e){error=e.message;}
  }
  const fresh=local?list:list.filter(item=>!pendingSpeech(logs,item));
  const variable=fresh.some(i=>!Number.isFinite(i.credits));
  const credits=Number(fresh.reduce((total,item)=>total+(item.credits||0),0).toFixed(4));
  const cost=local?ui('On this Mac'):!fresh.length?ui('From Activity'):variable?ui('Kie · Usage based'):'Kie · ~'+credits+' cr';
  function change(p:Narrator){stop();allow(false);choose(p);warn('');}
  async function listen(){
    if(busy)return;
    stop();stage('preview');warn('');
    const controller=active.current=new AbortController();
    try{
      const text=selected.narration?.trim()||script.split('\n')[0];
      const res=await macSpeech(projectId,n.voice,text,controller.signal,true);
      const blob=await res.blob();controller.signal.throwIfAborted();
      const a=audio.current=new Audio(URL.createObjectURL(blob));
      await a.play();
    }catch(e){if(!controller.signal.aborted)warn(e.message);}
    finally{stage('');}
  }
  async function narrate(){
    if(busy||!ready||!list.length||!!error||variable&&!allowed)return;
    stop();warn('');stage('render');
    const controller=active.current=new AbortController(),{signal}=controller;
    const items=list.slice();setTotal(items.length);step(1);
    try{
      await flush();
      for(const [i,item] of items.entries()){
        signal.throwIfAborted();step(i+1);
        const asset:ProductionAsset=local?await (await macSpeech(projectId,n.voice,item.text,signal,false)).json():
          await kieSpeech(item,n,()=>history.current,generate,flush,signal);
        signal.throwIfAborted();
        const updated=narratedRow(item,asset,fps);
        done(updated,asset,n);
      }
      apply(n);
    }catch(e){
      if(!signal.aborted)warn(e.message);
    }finally{stage('');step(0);allow(false);}
  }
  const running=busy==='render';
  const automatic=n.mode==='agent';
  return <ExplainerSheet title={ui('Narration')} testId="film-speech" close={running?undefined:close}>
    <NarratorPicker manualOnly={!ask} models={models} profile={n} change={change} disabled={!!busy}/>
    {running?<div className="mt-row" role="status"><LoaderCircle className="animate-spin"/>
      {ui('Recording {0} of {1}',count,total)}
      <div className="mt-space"/><button type="button" onClick={stop}>{ui('Stop batch')}</button>
    </div>:<>
      {n.mode==='manual'&&ready&&<>
        <div className="mt-row ex-wrap">
          <button type="button" aria-pressed={batch} disabled={!!busy} onClick={()=>{all(true);allow(false);}}>{ui('New and changed lines')}</button>
          <button type="button" data-testid="speech-one" aria-pressed={!batch} disabled={!!busy}
            onClick={()=>{all(false);allow(false);}}>{ui('This shot')}</button>
          <div className="mt-space"/>
          {local&&<button type="button" disabled={!!busy||!script} onClick={listen} data-testid="speech-sample">
            <Play/>{ui('Sample')}</button>}
        </div>
        {list.length?<details className="ex-lines">
          <summary>{ui('{0} lines',list.length)} · {narratorName(n,models)} · {cost}</summary>
          <ol>{list.map(i=><li key={i.row.id}><b>{i.row.title}</b><p>{i.text}</p></li>)}</ol>
        </details>:<p>{ui(batch?'No new narration lines.':'Add narration to this shot first.')}</p>}
        {!batch&&selected.voice&&!!list.length&&<p>{ui('This replaces the recording in this draft.')}</p>}
        {variable&&<div className="mt-row">
          <ToggleSwitch label={ui('Allow usage-based billing')} checked={allowed} onChange={allow} disabled={!!busy}/>
          <span>{ui('Allow usage-based billing')} · {ui('Final cost is set by Kie.')}</span>
        </div>}
      </>}
      <div className="mt-row ex-wrap">
        <button type="button" disabled={!!busy||!ready} onClick={()=>apply(n)}><Check/>{ui('Use settings')}</button>
        <div className="mt-space"/>
        {automatic?<button type="button" className="mt-apply" data-testid="agent-choose-voice" disabled={!!busy||!ready||!models.length||!script}
          onClick={()=>ask(n,script)}><Bot/>{ui('Choose narrator')}</button>:
          n.mode==='manual'&&<button type="button" className="mt-apply" data-testid="generate-narration"
            disabled={!!busy||!list.length||!!error||!ready||variable&&!allowed||(!local&&!generate)} onClick={narrate}>
            <Mic/>{ui('Generate speech')}{!!list.length&&' · '+list.length}</button>}
      </div>
    </>}
    {(issue||error)&&<span role="alert">{ui(issue||error)}</span>}
  </ExplainerSheet>;
}
