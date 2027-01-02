import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUp,Clapperboard,History,Plus,Settings,Box,Download,RotateCcw,X} from 'lucide-react';
import {ui,useLanguage} from '../../i18n';
import {emptyStudio,type ProductionLibrary,type ProductionAsset} from '../../models/assets';
import {filmFromTimeline,type CanvasKind,type TakeDraft,type TakeInfo,type VideoTake} from '../../models/videoTake';
import {listStudioSequences} from '../../models/namedSequences';
import {sceneProfiles,type SceneProfile} from '../../models/productionScene';
import {defaultNarrator,type Narrator} from '../../models/narration';
import {MAX_MESSAGE,type AgentStatus} from '../../models/workshopAgent';
import {notifyLibraryChanged} from '../../lib/libraryEvents';
import type {GenerationLog} from '../../types';
import {agentClient} from '../workshop/agentClient';
import {directCodex} from '../workshop/codexSend';
import {VoiceDirection} from '../workshop/VoiceDirection';
import {useAgentTools} from '../agent/agentBridge';
import {EngineRender,engineRequest} from '../engines/EngineRender';
import {ExplainerStage,type Playback} from '../motion/ExplainerStage';
import {useNarrationSettings} from '../motion/NarratorPicker';
import {ExplainerNarration} from '../motion/ExplainerNarration';
import type {GenerateSpeech} from '../motion/generateSpeech';
import {takeStore} from './takes';
import {direct} from './direct';
import {exportFilm} from './exportFilm';
import '../motion/motion.css';
import './canvas.css';
const ScenePreview=React.lazy(()=>import('./ScenePreview').then(m=>({default:m.ScenePreview})));

type Props={projectId:string;kind:CanvasKind;active:boolean;logs:GenerationLog[];generate:GenerateSpeech};
export default function VideoCanvas({projectId,kind,active,logs,generate}:Props){
  const filmPage=kind==='Explainer Video';
  const language=useLanguage()==='th'?'th':'en';
  const store=useMemo(()=>takeStore(projectId,kind),[projectId,kind]);
  const [library,load]=useState<ProductionLibrary>();
  const [takes,list]=useState<TakeInfo[]>([]);
  const [take,setTake]=useState<VideoTake>();
  const [ancestors,trace]=useState<Pick<VideoTake,'id'|'prompt'|'answer'|'number'>[]>([]);
  const transcript=useRef<HTMLDivElement>(null);
  const [history,browse]=useState(false),[settings,configure]=useState(false);
  const [text,write]=useState(''),[error,warn]=useState(''),[busy,work]=useState('');
  const [status,connect]=useState<AgentStatus|null>();
  const [offline,useOffline]=useState(()=>localStorage.getItem('vc-device')==='yes');
  const [output,setOutput]=useState('');
  const [recording,record]=useState(false),[speaking,speak]=useState(false);
  const [rendering,render]=useState(false);
  const [profile,quality]=useState<SceneProfile>('previs');
  const [index,select]=useState(0),[frame,seek]=useState(0);
  const [playback,setPlay]=useState<Playback>();
  const [movie,show]=useState<ProductionAsset>();
  const controller=useRef<AbortController>();
  const input=useRef<HTMLTextAreaElement>(null);
  const voices=useNarrationSettings(filmPage).data?.models??[];
  const film=take?.film,scene=take?.scene,rows=film?.rows??[],row=rows[index];
  const studio=useMemo(()=>{
    const base=library?.studio??emptyStudio();
    return {...base,sequence:{...emptyStudio().sequence,...film?.format}};
  },[library,film]);
  const locked=!!busy||recording||speaking||rendering;
  const codex=!offline&&directCodex(status,{});
  // A branch can skip takes. Show only the prompts that led to the selected version.
  useEffect(()=>{
    let live=true;
    trace([]);
    async function loadParents(){
      let id=take?.parent;
      const turns:typeof ancestors=[];
      while(id&&live&&turns.length<12){
        const t=await store.read(id);
        if(t.session!==take.session||!live)return;
        turns.unshift({id:t.id,prompt:t.prompt,answer:t.answer,number:t.number});
        id=t.parent;
      }
      if(live)trace(turns);
    }
    if(take?.parent)void loadParents().catch(()=>{if(live)warn('Check the source media for this take.');});
    return ()=>{live=false;};
  },[take,store]);
  useEffect(()=>{
    const el=transcript.current;
    if(el)el.scrollTop=el.scrollHeight;
  },[take,ancestors,settings,history]);
  const latest=Array.from(new Map<string,TakeInfo>(takes.slice().reverse().map(t=>[t.session,t])).values()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const session=takes.filter(t=>t.session===take?.session);
  const timelines=filmPage&&library?.studio?listStudioSequences(library.studio).filter(t=>t.sequence.explainer):[];
  const savedScenes=filmPage?[]:(library?.sceneSources??[]).filter(t=>t.spec.preset!=='camera');
  const getLibrary=():Promise<ProductionLibrary>=>engineRequest('/api/projects/'+encodeURIComponent(projectId)+'/production');
  const draftRef=useRef<VideoTake>();
  const selectTake=(t?:VideoTake)=>{
    setTake(t);draftRef.current=t;setOutput(t?.film?.narrator?.language??'');
    select(0);seek(Math.floor((t?.film?.rows[0]?.frames??0)/2));setPlay(undefined);
    browse(false);configure(false);show(undefined);warn('');write('');
  };
  useEffect(()=>()=>controller.current?.abort(),[]);
  useEffect(()=>{
    if(!active){setPlay(undefined);return;}
    let alive=true;
    Promise.all([getLibrary(),store.list()]).then(([data,items])=>{
      if(!alive)return;
      load(data);list(items);
    }).catch(e=>{if(alive)warn(e.message);});
    agentClient(projectId)<AgentStatus>('/status',{agent:'codex'}).then(s=>{if(alive)connect(s);},()=>{if(alive)connect(null);});
    return ()=>{alive=false;};
  },[active,projectId,store]);
  async function run(task:(signal:AbortSignal)=>Promise<void>,label='Loading…'){
    if(controller.current||rendering||recording)return;
    const ref=controller.current=new AbortController();
    work(ui(label));warn('');setPlay(undefined);
    try{await task(ref.signal);}
    catch(e){if(!ref.signal.aborted)warn(e.message);}
    finally{work('');controller.current=undefined;}
  }
  async function commit(draft:TakeDraft,parent:string|null=take?.id){
    const next=await store.add(draft,parent??undefined);
    list(prev=>[next,...prev]);selectTake(next);
  }
  const reopen=(id:string)=>run(async()=>selectTake(await store.read(id)));
  function send(){
    const prompt=text.trim();
    if(!prompt||!library||!offline&&status===undefined||locked||prompt.length>MAX_MESSAGE)return;
    void run(async signal=>{
      const {fps,ratio,resolution,frameSize}=library.studio?.sequence??emptyStudio().sequence;
      const next=await direct({kind,projectId,initial:{fps,ratio,resolution,frameSize},current:take,index,prompt,output,language,signal,status:codex?status:undefined});
      signal.throwIfAborted();
      await commit(next);
      if(next.film&&next.film.rows[index]?.id===row?.id)focus(index);
    },'Creating preview…');
  }
  function focus(i:number){
    select(i);seek(0);setPlay(undefined);
  }
  function play(mode?:Playback['mode']){
    if(!mode)return setPlay(undefined);
    const i=mode==='all'?rows.findIndex(r=>r.included):index;
    select(i);seek(0);setPlay({mode,start:0,end:rows[i].frames});
  }
  function advance(){
    const i=rows.findIndex((r,i)=>i>index&&r.included);
    if(playback?.mode==='all'&&i>=0){select(i);seek(0);setPlay({mode:'all',start:0,end:rows[i].frames});}
    else{seek(row.frames-1);setPlay(undefined);}
  }
  const summary=take?JSON.stringify({title:take.title,take:take.number,scene,selected:row&&index+1,
    narration:row?.narration,shots:rows.map(r=>r.title),direction:take.prompt}).slice(0,2000):'';
  useAgentTools({area:kind,label:take?take.title+' · Take '+take.number:ui(kind),summary,
    revision:[take,index,text,locked],blocked:locked,actions:{
      appendPrompt:value=>write(old=>[old,String(value)].filter(Boolean).join('\n').slice(0,MAX_MESSAGE)),
      ...(row&&{play:()=>play(playback?undefined:'shot')}),
      ...(index>0&&{prevShot:()=>focus(index-1)}),
      ...(index<rows.length-1&&{nextShot:()=>focus(index+1)})
    }});
  const saveMovie=()=>run(async signal=>{
    const items=rows.filter(r=>r.included);
    const count=items.reduce((n,r)=>n+r.frames,0);
    const result=await exportFilm(projectId,await getLibrary(),take.title+' · Take '+take.number,items,film.format,signal,
      p=>work(p.stage==='drawing'?Math.round(100*(p.frame+1)/count)+'%':ui('Saving…')));
    load(result.library);show(result.library.assets.find(a=>a.id===result.clipId));notifyLibraryChanged(projectId);
  },'Rendering');
  const model=voices.find(v=>v.id==='macos')??voices[0];
  const locale=/^(?:english|en|อังกฤษ)/i.test(output)?'en':/ไทย|thai|^th$/i.test(output)?'th':language;
  const preferred=model?.voices.find(v=>v.label.includes(' · '+locale+'-'))?.value??model?.defaultVoice;
  const voice:Narrator=film?.narrator?.mode==='manual'?film.narrator:model?
    {...defaultNarrator,language:output,mode:'manual',modelId:model.id,voice:preferred}:{...defaultNarrator,mode:'off'};
  async function finishVoice(n:Narrator){
    speak(false);
    const revised=draftRef.current;
    if(!revised)return;
    await run(async()=>{
      const next={...revised.film,narrator:n};
      if(n.mode==='off')next.rows=next.rows.map(({voice,...rest})=>rest);
      if(JSON.stringify(take.film)!==JSON.stringify(next)){
        await commit({kind,title:take.title,film:next,prompt:ui('Narration'),answer:n.voice});
      }
    });
  }
  const hint=filmPage?(codex?ui('What would you like to explain?'):ui('Write one shot per line')):ui('Try a blue car or a reading room');
  return <section className="vc-page" data-testid="video-canvas">
    <aside className="vc-chat">
      <header className="vc-line">
        <button disabled={locked} aria-label={ui('Take history')} title={ui('Take history')} data-testid="vc-history"
          onClick={()=>{configure(false);browse(!history);}}><History/></button>
        <strong>{ui(history?'Take history':settings?'Agent settings':kind)}</strong>
        <button disabled={locked} aria-label={ui('New chat')} title={ui('New chat')} onClick={()=>selectTake()}><Plus/></button>
        <button disabled={locked} aria-label={ui('Agent settings')} title={ui('Agent settings')} onClick={()=>{browse(false);configure(!settings);}}>
          {settings?<X/>:<Settings/>}</button>
      </header>
      {history?<div className="vc-scroll">
        {latest.map(t=><button key={t.id} data-take={t.id} disabled={locked} aria-pressed={t.session===take?.session} onClick={()=>void reopen(t.id)}>
          <b>{t.title} · {ui('Take {0}',t.number)}</b><small>{new Date(t.createdAt).toLocaleString()}</small></button>)}
        {timelines.length>0&&<h4>{ui('Timelines')}</h4>}
        {timelines.map(t=><button key={t.id} disabled={locked} onClick={()=>void run(async()=>{
          const film=filmFromTimeline(t.sequence),link=t.sequence.explainer.takeId;
          const base=takes.find(item=>item.id===link);
          if(base){
            const original=await store.read(base.id);
            if(JSON.stringify(original.film)===JSON.stringify(film)){selectTake(original);return;}
          }
          await commit({kind,title:t.name,film,prompt:film.brief?.article??t.name,answer:film.brief?.direction??''},base?.id??null);
        })}>{t.name}</button>)}
        {!!savedScenes.length&&<h4>{ui('Saved scene sources')}</h4>}
        {savedScenes.slice().reverse().map(s=><button key={s.id+s.revision} disabled={locked} onClick={()=>void run(async()=>{
          if(s.spec.preset==='camera')return;
          const title=ui(s.spec.preset==='room'?'Reading room':'Electric runabout');
          await commit({kind,title,scene:s.spec,prompt:title,answer:ui('Saved scene sources')+' · v'+s.revision},null);
        })}>{ui(s.spec.preset==='room'?'Reading room':'Electric runabout')} · v{s.revision}</button>)}
        {!takes.length&&!timelines.length&&!savedScenes.length&&<small>{ui('No takes yet.')}</small>}
      </div>:settings?<div className="vc-scroll">
        <label>{ui('Agent')}<select value={codex?'codex':'device'} data-testid="vc-model" onChange={e=>{
          const device=e.target.value==='device';useOffline(device);localStorage.setItem('vc-device',device?'yes':'no');
        }}><option value="codex" disabled={!directCodex(status,{})}>{'Codex CLI'}</option><option value="device">{ui('Local templates')}</option></select></label>
        {status?.issue&&<small>{ui(status.issue)}</small>}
        {codex&&status?.globalInstructions&&<small>{ui('Codex also loads your global AGENTS.md instructions.')}</small>}
        {filmPage?<label>{ui('Video language')}<input value={output} onChange={e=>setOutput(e.target.value)} maxLength={50} placeholder={ui('Same as article')}/></label>:
        <label>{ui('Quality')}<select value={profile} onChange={e=>quality(e.target.value as SceneProfile)}>
          {(['previs','quality','final'] as const).map(p=><option key={p} value={p}>{sceneProfiles[p].height}p</option>)}</select></label>}
      </div>:<>
        <div className="vc-scroll" ref={transcript}>
          {!take&&!!takes.length&&<button data-testid="vc-resume" disabled={locked} onClick={()=>void reopen(takes[0].id)}>
            <small>{ui('Resume')}</small>{takes[0].title} · {ui('Take {0}',takes[0].number)}</button>}
          {take&&<>
            {ancestors.map(t=><div className="vc-turn" key={t.id}>
              <p className="vc-message">{t.prompt}</p>
              <p>{t.answer}</p>
              <button disabled={locked} onClick={()=>void reopen(t.id)}><small>↶ {ui('Take {0}',t.number)}</small></button>
            </div>)}
            <p className="vc-message">{take.prompt}</p>
            <p>{take.answer||take.title}</p>
            <button disabled={locked} onClick={()=>{write(take.prompt.slice(0,MAX_MESSAGE));input.current?.focus();}}><RotateCcw/>{ui('Edit prompt')}</button>
          </>}
        </div>
        <div className="vc-compose">
          <textarea ref={input} aria-label={ui('Message')} data-testid="vc-message" value={text} rows={3} maxLength={MAX_MESSAGE}
            placeholder={take?(codex?ui('What should change in the next take?'):filmPage?ui('Rewrite this shot'):hint):hint}
            disabled={!!busy||rendering} readOnly={recording} onChange={e=>write(e.target.value)}
            onKeyDown={e=>{if(!e.nativeEvent.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!e.repeat)send();}}}/>
          <div className="vc-line">
            <VoiceDirection inline={active} disabled={!!busy||rendering} message={text} onInsert={write} onActive={record}/>
            <small>{codex?'Codex CLI':ui(!offline&&status===undefined?'Checking connection…':'Local templates')}</small>
            <button className="vc-primary" disabled={locked||!text.trim()||!library||!offline&&status===undefined} onClick={send} data-testid="vc-send" aria-label={ui('Send')}><ArrowUp/></button>
          </div>
        </div>
      </>}
      {busy&&<div className="vc-line" role="status">{busy}<button onClick={()=>controller.current?.abort()}>{ui('Cancel')}</button></div>}
      {error&&<p role="alert">{ui(error)}</p>}
    </aside>
    <main className="vc-art">
      {!take?<div className="vc-empty">{filmPage?<Clapperboard/>:<Box/>}
        <h2>{ui(kind)}</h2>
        <button disabled={locked} onClick={()=>{configure(false);browse(false);write(filmPage?ui('How sunlight becomes electricity'):ui('Blue car, low angle'));}}>
          {ui('Try an example')}</button></div>:<>
        <header className="vc-line">
          <strong>{take.title}</strong>
          <select value={take.id} aria-label={ui('Take history')} disabled={locked} data-testid="vc-takes" onChange={e=>void reopen(e.target.value)}>
            {session.map(t=><option key={t.id} value={t.id}>{ui('Take {0}',t.number)}</option>)}</select>
          {film&&<button disabled={locked} onClick={()=>{setPlay(undefined);speak(true);}}>{ui('Narration')}</button>}
          {film&&<button className="vc-primary" disabled={locked} onClick={()=>void saveMovie()} data-testid="vc-export">{ui('Save MP4')}</button>}
        </header>
        {row&&<>
          <ExplainerStage key={take.id+row.id} row={row} studio={studio} assets={library.assets} projectId={projectId}
            frame={frame} seek={seek} disabled={locked||!active} selected={-1} update={()=>{}} showAll={rows.length>1}
            playback={playback} play={play} advance={advance}/>
          <div className="vc-shots">{rows.map((r,i)=><button key={r.id} disabled={locked} aria-pressed={i===index}
            onClick={()=>focus(i)}>{i+1} · {r.title}</button>)}</div>
          <p>{row.narration}</p>
        </>}
        {scene&&<>
          <React.Suspense fallback={<span>{ui('Loading…')}</span>}><ScenePreview spec={scene} active={active}/></React.Suspense>
          <div key={take.id}><EngineRender projectId={projectId} name="scene-render" revision={library.revision}
            intent={{spec:scene,source:null,profile,frame:0,confirmed:true}} disabled={!!busy||recording} onBusy={render}
            onSaved={(data,asset)=>{load(data);show(asset);notifyLibraryChanged(projectId);}}/></div>
        </>}
        {movie&&<a href={movie.url} download={movie.name+'.mp4'} data-testid="vc-movie"><Download/>{movie.name}</a>}
      </>}
    </main>
    {speaking&&<ExplainerNarration projectId={projectId} profile={voice} models={voices} rows={rows} index={index} fps={film.format.fps}
      logs={logs} generate={generate} flush={getLibrary} close={()=>{if(take===draftRef.current)speak(false);else void finishVoice(draftRef.current.film.narrator);}} apply={n=>void finishVoice(n)}
      done={(next,asset,n)=>{
        const old=draftRef.current;
        draftRef.current={...old,film:{...old.film,narrator:n,rows:old.film.rows.map(r=>r.id===next.id?next:r)}};
        load(data=>({...data,assets:[asset,...data.assets]}));notifyLibraryChanged(projectId);
      }}/>}
  </section>;
}
