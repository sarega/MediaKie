import {useAgentTools,appendText} from './agent/agentBridge';
import {ui} from '../i18n';
import {VoiceControls,VoiceModelSelect} from './VoiceControls';
import {defaultVoice,voiceInput,supportsTuning,dialogueId} from '../models/voiceStudio';
import {MobilePanelTabs,type MobilePanel} from '../ui/mobile/MobilePanelTabs';
import {useWorkspaceText} from '../models/workspaceDraft';
import {useModelManager,modelIsEnabled} from '../models/modelManager';
import React, {useEffect, useState} from 'react';
import {Download, Loader2, Mic2, PanelLeftOpen, PanelRightOpen, Sparkles} from 'lucide-react';
import {estimateModelCredits,type AIModel,type GenerationLog} from '../types';
import {speechId,speechVersions} from '../models/dec17';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import {creditShortfall} from '../models/creditBalance';

export function AudioWorkspace({onChooseModel,phoneLayout=false,remix,projectId,model, creditBalance, latestLog, isSubmitting, onGenerate, onOpenModelPane, onOpenActivityPane, onStartNew}:{
  onChooseModel?:(m:AIModel)=>void; phoneLayout?:boolean; remix?:{id:string;prompt:string;settings:Record<string,any>}|null; projectId?:string|null; model:AIModel; creditBalance?:number|string|null; latestLog?:GenerationLog; isSubmitting:boolean;
  onGenerate:(text:string, image?:string, video?:string, params?:Record<string,any>)=>void;
  onOpenModelPane:()=>void; onOpenActivityPane:()=>void; onStartNew:()=>void;
}) {
  const {disabledIds}=useModelManager();
  const modelEnabled=modelIsEnabled(model,disabledIds);
  const [mobilePanel,setMobilePanel]=useState<MobilePanel>('create');
  useEffect(()=>{if(latestLog?.status==='generating')setMobilePanel('results');},[latestLog?.id]);
  const [text,setText]=useWorkspaceText(projectId,'audio');
  const [style,setStyle]=useState('Warm, natural and clear.');
  const [voice,setVoice]=useState('Zephyr');
  const [temperature,setTemperature]=useState(1);
  const [stability,setStability]=useState(.5);
  const [similarity,setSimilarity]=useState(.75);
  const [elevenStyle,setElevenStyle]=useState(0);
  const [speed,setSpeed]=useState(1);
  const isGemini=model.id.startsWith('google/gemini');
  const isSpeech=model.id===speechId;
  const [customMode,setCustomMode]=useState(false);
  const [speechVersion,setSpeechVersion]=useState('V6_MINI');
  const [tone,setTone]=useState('');
  const [variety,setVariety]=useState('');
  const [gender,setGender]=useState('');
  const [background,setBackground]=useState(false);
  const speechValid=text.trim().length>0&&text.trim().length<=(customMode?5000:3000)&&(!customMode||tone.trim().length<=1000);
  const [cast,setCast]=useState<string[]>([]);
  useEffect(()=>{setVoice(defaultVoice(model));setCast([]);},[model.id]);
  useEffect(()=>{
    if(!remix)return;
    setMobilePanel('create');
    const s=remix.settings;setText(remix.prompt);
    if(isSpeech){setCustomMode(s.customMode===true);setSpeechVersion(speechVersions.includes(s.model)?s.model:'V6_MINI');setTone(typeof s.tone==='string'?s.tone:'');setVariety(s.variety==null?'':String(s.variety));setGender(['f','m'].includes(s.vocalGender)?s.vocalGender:'');setBackground(s.backgroundMusic===true);}
    if(typeof s.voice_name==='string'||typeof s.voice==='string')setVoice(s.voice_name||s.voice);
    if(model.id===dialogueId&&s.dialogue){
      try{const turns=typeof s.dialogue==='string'?JSON.parse(s.dialogue):s.dialogue;
        if(Array.isArray(turns)){setCast(turns.map(t=>t.voice));setText(turns.map(t=>t.text).join('\n'));}
      }catch{setCast([]);}
    }
    if(typeof s.style==='string')setStyle(s.style);
    if(typeof s.style==='number')setElevenStyle(s.style);
    if(typeof s.temperature==='number')setTemperature(s.temperature);
    if(typeof s.stability==='number')setStability(s.stability);
    if(typeof s.similarity_boost==='number')setSimilarity(s.similarity_boost);
    if(typeof s.speed==='number')setSpeed(s.speed);
  },[remix?.id]);
  const speechParams=voiceInput(model,text,voice,cast,{style,temperature,stability,similarity,expression:elevenStyle,speed});
  const estimated = estimateModelCredits(model,{prompt:text.trim(),...speechParams});
  const shortfall = creditShortfall('kie',estimated,creditBalance);
  const generating=latestLog?.status==='generating';
  const create=()=>{if(modelEnabled&&text.trim()&&(!isSpeech||speechValid))onGenerate(text,undefined,undefined,isSpeech?{customMode,model:speechVersion,...(customMode?{tone:tone.trim(),...(variety!==''?{variety:Number(variety)}:{}),...(gender?{vocalGender:gender}:{}),backgroundMusic:background}:{}),__policy:'manual',__provider:'kie'}:{...speechParams,__policy:'manual',__provider:'kie'});};
  useAgentTools({
    label:model.name,summary:[model.name,text].filter(Boolean).join('\n'),revision:[model.id,text,customMode],
    actions:{appendSpeech:value=>{
      const next=appendText(text,value);
      if(isSpeech&&next.length>(customMode?5000:3000))throw Error('Speech too long');
      setMobilePanel('create');setText(next);
    }},
  });
  return <div className="flex min-h-0 flex-1 flex-col">
    {phoneLayout?<MobilePanelTabs panel={mobilePanel} onChange={setMobilePanel} onModels={onOpenModelPane} onNew={onStartNew} status={latestLog?.status}/>:<header className="flex items-center justify-between border-b border-neutral-800 px-4 py-3 sm:px-6">
      <div className="flex items-center gap-3"><button onClick={onOpenModelPane} aria-label={ui('Open model pane')}><PanelLeftOpen className="h-4 w-4"/></button><div><h1 className="font-semibold">{model.name}</h1><p className="text-xs text-neutral-500">{ui('Powered by')} {model.provider} {ui('· text to speech')}</p></div></div>
      <button onClick={onOpenActivityPane} className="flex items-center gap-2 text-sm text-neutral-400"><PanelRightOpen className="h-4 w-4"/> {ui('Activity')}</button>
    </header>}
    {!modelEnabled&&<p className="px-4 py-2 text-xs text-amber-300">{ui('This model is disabled. Choose an enabled model or open Settings → Model Manager.')}</p>}
    <main className={"flex min-h-0 flex-1 flex-col overflow-hidden "+(phoneLayout?"":"min-[850px]:flex-row")}>
      <div aria-label={ui('Audio preview')} hidden={phoneLayout&&mobilePanel!=='results'} className={"flex min-h-0 min-w-0 flex-1 flex-col justify-center overflow-y-auto p-3 "+(phoneLayout?(mobilePanel==='results'?"w-full":"!hidden"):"order-first min-[850px]:order-last min-[850px]:p-6")}>
        {model.description&&<p className="mb-4 text-xs text-neutral-500">{ui(model.description)}</p>}
        {generating ? <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-2xl border border-neutral-800 bg-neutral-900/50"><Loader2 className="h-8 w-8 animate-spin text-violet-400"/><p>{ui('Creating your voice…')}</p><p className="text-xs text-neutral-500">{ui('Using')} {latestLog.modelName}</p></div>
        : latestLog?.status==='success'&&latestLog.mediaUrl ? <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-500/10 to-neutral-900 p-6 sm:p-10"><div className="mb-6 flex items-center gap-3"><div className="rounded-full bg-violet-500/20 p-3"><Mic2 className="h-6 w-6 text-violet-300"/></div><div><h2 className="font-medium">{ui('Speech ready')}</h2><p className="text-xs text-neutral-500">{latestLog.modelName}</p></div></div>{(latestLog.mediaUrls?.length?latestLog.mediaUrls:[latestLog.mediaUrl]).map((url,index)=><div key={url} className="mb-3"><audio controls className="w-full" src={url}/>{latestLog.mediaUrls?.length>1&&<a className="text-xs text-violet-200" href={`/api/download?url=${encodeURIComponent(url)}&filename=${latestLog.id}-${index+1}.mp3`}>{ui('Download take')} {index+1}</a>}</div>)}<div className="mt-6 flex gap-3"><button onClick={onStartNew} className="rounded-lg border border-neutral-700 px-4 py-2 text-sm">{ui('New speech')}</button><a href={`/api/download?url=${encodeURIComponent(latestLog.mediaUrl)}&filename=${latestLog.id}.mp3`} className="flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-sm text-white"><Download className="h-4 w-4"/>{ui('Download')}</a></div></div>
        : latestLog?.status==='failed' ? <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-8 text-center"><p>{ui('Speech generation failed')}</p><p className="mt-2 text-sm text-neutral-500">{latestLog.error}</p><button onClick={onStartNew} className="mt-5 rounded-lg border border-neutral-700 px-4 py-2 text-sm">{ui('Try again')}</button></div>
        : <div className="py-12 text-center"><div className="mx-auto mb-4 w-fit rounded-full bg-violet-500/15 p-4"><Mic2 className="h-8 w-8 text-violet-300"/></div><h2 className="text-xl font-medium">{ui('Turn writing into a voice')}</h2><p className="mt-2 text-sm text-neutral-500">{ui('Write the script and direct how it should sound.')}</p></div>}
      </div>
      <div data-ui-role="audio-input" aria-label={ui('Audio input')} hidden={phoneLayout&&mobilePanel!=='create'} className={"min-h-0 w-full overflow-y-auto bg-neutral-900/65 p-3 "+(phoneLayout?(mobilePanel==='create'?"flex-1":"!hidden"):"shrink-0 border-t border-neutral-800 min-[850px]:order-first min-[850px]:w-[clamp(300px,35%,440px)] min-[850px]:border-r min-[850px]:border-t-0 max-h-[56%] min-[850px]:max-h-none")}>
        <div className="mb-3 space-y-1"><VoiceModelSelect model={model} choose={onChooseModel||onOpenModelPane}/>
          <button type="button" onClick={onOpenModelPane} className="py-1 text-xs text-violet-300">{ui('Browse all audio models →')}</button></div>
        <label className="text-xs font-medium text-neutral-300">{isSpeech?(customMode?ui('Script to speak'):ui('Scene / idea prompt')):ui('Text to speak')}<textarea aria-label={ui('Speech prompt')} maxLength={isSpeech?(customMode?5000:3000):undefined} value={text} onChange={e=>setText(e.target.value)} rows={5} placeholder={isSpeech&&!customMode?ui('Describe the scene; the model writes the script…'):ui('Write what you want the voice to say…')} className="mt-2 w-full resize-y rounded-xl border border-neutral-700 bg-neutral-950 p-4 text-sm outline-none focus:border-violet-500"/></label>
        {isSpeech?<div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-2"><span className="text-xs text-neutral-300">{ui('Advanced script mode')}</span><ToggleSwitch label={ui('Advanced script mode')} checked={customMode} onChange={setCustomMode}/></div>
          <label className="block text-xs text-neutral-400">{ui('Model')}<select value={speechVersion} onChange={e=>setSpeechVersion(e.target.value)} className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-sm">{speechVersions.map(v=><option key={v}>{v}</option>)}</select></label>
          {customMode&&<><label className="block text-xs text-neutral-400">{ui('Tone / style')}<textarea rows={2} maxLength={1000} value={tone} onChange={e=>setTone(e.target.value)} className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-sm"/></label>
          <label className="block text-xs text-neutral-400">{ui('Variety')}<select value={variety} onChange={e=>setVariety(e.target.value)} className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-sm"><option value="">{ui('Provider default')}</option>{[0,1,2,3,4].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
          <label className="block text-xs text-neutral-400">{ui('Vocal gender')}<select value={gender} onChange={e=>setGender(e.target.value)} className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-sm"><option value="">{ui('Provider default')}</option><option value="f">{ui('Female')}</option><option value="m">{ui('Male')}</option></select></label>
          <ToggleSwitch label={ui('Background music')} checked={background} onChange={setBackground}/></>}
          <p className="text-xs text-neutral-500">{text.length}/{customMode?5000:3000} {ui('characters · 12 credits per request')}</p>
        </div>:<div className={`mt-4 grid gap-3 ${isGemini?'sm:grid-cols-[1fr_2fr]':'sm:grid-cols-2'}`}>
          <div className={isGemini?'':'col-span-full'}><VoiceControls key={model.id} model={model} text={text} voice={voice} choose={setVoice} cast={cast} setCast={setCast}/></div>
          {isGemini&&<label className="text-xs text-neutral-400">{ui('Speaking style')}<input value={style} onChange={e=>setStyle(e.target.value)} placeholder={ui('Calm, intimate, slow, with gentle pauses…')} className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-950 p-3 text-sm text-neutral-100"/></label>}
        </div>}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap gap-5">{isSpeech?null:isGemini?<Range label={ui('Creativity')} value={temperature} min={0} max={2} step={.1} onChange={setTemperature}/>:<><Range label={ui('Stability')} value={stability} onChange={setStability}/>{supportsTuning(model)&&<><Range label={ui('Similarity')} value={similarity} onChange={setSimilarity}/><Range label={ui('Style')} value={elevenStyle} onChange={setElevenStyle}/><Range label={ui('Speed')} value={speed} min={.7} max={1.2} step={.05} onChange={setSpeed}/></>}</>}</div>
          <button onClick={create} disabled={!modelEnabled||!text.trim()||isSubmitting||generating||isSpeech&&!speechValid} className="flex items-center gap-2 rounded-xl bg-violet-500 px-6 py-3 font-medium text-white disabled:opacity-40"><Sparkles className="h-4 w-4"/>{generating?ui('Generating…'):isSubmitting?ui('Submitting…'):<>{estimated != null && <span className={shortfall !== null?'font-semibold text-red-950':undefined}>{estimated} {ui('cr')}</span>}{ui('Generate speech')}</>}</button>
        </div>
        {shortfall !== null && <p role="status" className="mt-2 text-right text-xs font-medium text-red-300">{ui('Short by')} {shortfall} {ui('Kie credits. Top up or shorten the text.')}</p>}
      </div>
    </main>
  </div>;
}

function Range({label,value,onChange,min=0,max=1,step=.05}:{label:string;value:number;onChange:(value:number)=>void;min?:number;max?:number;step?:number}) {
  return <label className="text-xs text-neutral-400">{label} · {value.toFixed(2)}<input type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(Number(e.target.value))} className="mt-2 block w-32 accent-violet-500"/></label>;
}
