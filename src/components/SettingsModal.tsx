import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronRight,HardDrive,Keyboard,Layers,Settings2,SlidersHorizontal,X} from 'lucide-react';
import {appVersion} from '../models/appVersion';
import {shortcutChanges,type ShortcutMap} from '../models/editorShortcuts';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import type {AppTheme} from '../types';
import {jsonRequest} from '../generation/client';
import {ModelManager} from './ModelManager';
import {StorageSettingsPanel} from './StorageSettingsPanel';
import {EditorShortcutsPanel} from './EditorShortcutsPanel';
import {saveEditorShortcuts,useEditorShortcuts} from './useEditorShortcuts';

const sections=[
  {id:'general',label:'General & Providers',short:'General',icon:SlidersHorizontal},
  {id:'storage',label:'Storage & Paths',short:'Storage',icon:HardDrive},
  {id:'models',label:'Model Manager',short:'Models',icon:Layers},
  {id:'shortcuts',label:'Shortcuts',short:'Shortcuts',icon:Keyboard},
] as const;
type Tab=typeof sections[number]['id'];
interface Props {
  isOpen:boolean;
  initialTab?:Tab;
  autoplayVideos:boolean;
  theme:AppTheme;
  onClose:()=>void;
  onSaveSettings:(autoplay:boolean,theme:AppTheme)=>void;
}
type ProviderConfig={
  providers:{id:string;configured:boolean}[];
  soundKeys?:{openai:boolean;elevenlabs:boolean};
  savedSoundKeys?:{openai:boolean;elevenlabs:boolean};
  limits:Record<string,number>;
  policy:string;
  priority:string[];
  maxConcurrent:number;
  spendCap?:number|null;
};

export function SettingsModal(props:Props){
  return props.isOpen?<SettingsDialog {...props}/>:null;
}

function VersionStatus(){
  const [server,setServer]=useState<string|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/app-version',{cache:'no-store',signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error('Unavailable');
      const data=await response.json();
      if(!controller.signal.aborted)setServer(typeof data.version==='string'?data.version:'');
    }).catch(()=>{if(!controller.signal.aborted)setServer('');});
    return ()=>controller.abort();
  },[]);
  const match=server===appVersion;
  const pending=server===null;
  const status=pending?'Checking running server…':!server?'Could not verify server version. The server may need updating.':
    match?'App and server versions match.':'Version mismatch. Refresh the app or restart the updated server.';
  return <section aria-label="Application version" className="settings-version" title={status}>
    <span className="tabular-nums"><span className="sr-only">App version </span>v{appVersion}</span>
    <span aria-hidden className="settings-divider"/>
    <span className={'version-dot '+(pending?'bg-neutral-500':match?'bg-emerald-400':'bg-amber-400')}/>
    <span className="server-version">Server <span className="sr-only">version </span>{pending?'Checking…':server?'v'+server:'Unavailable'}</span>
    <span role="status" className={match||pending?'sr-only':'settings-warning'}>
      {match||pending?status:<><span className="sr-only">{status}</span><span aria-hidden>{server?'Version mismatch':'Check server'}</span></>}
    </span>
  </section>;
}

function SettingsDialog({initialTab='general',autoplayVideos,theme,onClose,onSaveSettings}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const generalPane=useRef<HTMLDivElement>(null);
  const generalScroll=useRef(0);
  const [tab,setTab]=useState<Tab>(initialTab);
  const [visited,setVisited]=useState<Set<Tab>>(()=>new Set([initialTab]));
  const [config,setConfig]=useState<ProviderConfig|null>(null);
  const [kie,setKie]=useState('');
  const [soundKeys,setSoundKeys]=useState<Record<'openai'|'elevenlabs',string|null>>({openai:'',elevenlabs:''});
  const [hfId,setHfId]=useState('');
  const [hfSecret,setHfSecret]=useState('');
  const [loadError,setLoadError]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [checks,setChecks]=useState<Record<string,string>>({});
  const [autoplay,setAutoplay]=useState(autoplayVideos);
  const [appearance,setAppearance]=useState(theme);
  const [generalDirty,setGeneralDirty]=useState(false);
  const savedKeys=useEditorShortcuts();
  const [draft,setDraft]=useState<ShortcutMap|null>(null);
  const keys=draft??savedKeys;
  const keysDirty=!!draft&&JSON.stringify(shortcutChanges(keys))!==JSON.stringify(shortcutChanges(savedKeys));
  const [llmConfig,setLlmConfig]=useState({
    engine:'kie-deepseek',kieDeepseekModel:'deepseek-v4-1-flash',kieGeminiModel:'gemini-3-8-flash',
    localBaseUrl:'http://127.0.0.1:11434/v1',localModel:'gemma3',
  });

  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    el.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({preventScroll:true});
    return ()=>el.close();
  },[]);
  // Keep edited values in React while the credentials form is unmounted.
  useLayoutEffect(()=>{
    if(tab==='general'&&generalPane.current)generalPane.current.scrollTop=generalScroll.current;
  },[tab]);
  const needsConfig=visited.has('general');
  useEffect(()=>{
    if(!needsConfig)return;
    let alive=true;
    jsonRequest('/api/providers').then(data=>{if(alive)setConfig(data);}).catch(e=>{if(alive)setLoadError(e.message);});
    jsonRequest('/api/prompt-enhancer/config').then(data=>{
      if(alive&&data)setLlmConfig(prev=>({...prev,...data}));
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[needsConfig]);

  function go(id:Tab){
    if(tab==='general'&&generalPane.current)generalScroll.current=generalPane.current.scrollTop;
    setTab(id);
    setVisited(before=>before.has(id)?before:new Set([...before,id]));
  }
  const showSave=generalDirty||keysDirty||tab==='general'||tab==='shortcuts';
  const saveGeneral=generalDirty||(tab==='general'&&!keysDirty);
  async function save(){
    setSaving(true);
    setError('');
    try{
      if(saveGeneral){
        if(!config)throw Error('Wait for provider settings to load.');
        if(Boolean(hfId)!==Boolean(hfSecret))throw Error('Enter both Higgsfield key ID and secret');
        const response=await fetch('/api/providers',{method:'PUT',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...config,keys:{kie,...soundKeys,...(hfId&&hfSecret?{higgsfield:hfId+':'+hfSecret}:{})}})});
        const data=await response.json();
        if(!response.ok)throw Error(data.error||'Could not save settings.');
        await fetch('/api/prompt-enhancer/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(llmConfig)}).catch(()=>{});
        localStorage.removeItem('kie_client_api_key');
        localStorage.setItem('kie_autoplay_videos',String(autoplay));
        localStorage.setItem('kie_theme',appearance);
        setKie('');setHfId('');setHfSecret('');setSoundKeys({openai:'',elevenlabs:''});setGeneralDirty(false);
        window.dispatchEvent(new Event('studio-providers-changed'));
        onSaveSettings(autoplay,appearance);
      }
      if(keysDirty)saveEditorShortcuts(keys);
      onClose();
    }catch(e){setError((e as Error).message);}
    finally{setSaving(false);}
  }
  const field='settings-field';
  const checkConnection=async(id:string)=>{
    try{
      const result=await jsonRequest('/api/providers/'+id+'/check',{});
      setChecks(c=>({...c,[id]:result.message}));
    }catch(e){setChecks(c=>({...c,[id]:(e as Error).message}));}
  };
  return <dialog ref={dialog} role="dialog" aria-modal="true" aria-label="Settings" className="settings-dialog"
    onCancel={e=>{e.preventDefault();if(!saving)onClose();}}
    onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(!saving)onClose();}}}>
    <div className="settings-frame" data-testid="settings-frame">
      <header className="settings-heading">
        <h2><Settings2 size={18} aria-hidden/>Settings</h2>
        <VersionStatus/>
        <button type="button" aria-label="Close settings" className="settings-close" disabled={saving} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="settings-body">
        <nav className="settings-sections studio-scroll" role="group" aria-label="Settings sections"
          onKeyDown={e=>{
            const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'];
            if(!keys.includes(e.key))return;
            e.preventDefault();
            const next=e.key==='Home'?0:e.key==='End'?sections.length-1:
              (sections.findIndex(t=>t.id===tab)+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+sections.length)%sections.length;
            e.currentTarget.querySelectorAll('button')[next].focus();
            go(sections[next].id);
          }}>
          {sections.map(({id,label,short,icon:Icon})=><button key={id} type="button" aria-label={label} aria-pressed={tab===id}
            aria-controls={visited.has(id)?'settings-'+id:undefined} onClick={e=>{e.currentTarget.focus({preventScroll:true});go(id);}}>
            <Icon size={16} aria-hidden/>
            <span data-short={short}>{label}</span>
            {(id==='general'&&generalDirty||id==='shortcuts'&&keysDirty)&&<i title="Unsaved changes"/>}
          </button>)}
        </nav>
        <div className="settings-panels">
          {visited.has('general')&&<div ref={generalPane} className="settings-pane studio-scroll" id="settings-general" hidden={tab!=='general'}
            aria-label="General settings" role="region" onChange={()=>setGeneralDirty(true)}>
            {tab==='general'&&(loadError?<p role="alert" className="settings-warning">{loadError}</p>:!config?
              <p className="text-sm text-neutral-400">Loading provider settings…</p>:<>
              <section className="settings-section">
                <h3>Appearance & playback</h3>
                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
                  <label className="flex items-center gap-3">Theme
                    <select className={field} value={appearance} onChange={e=>setAppearance(e.target.value as AppTheme)}>
                      <option value="dark">Dark</option><option value="light">Light</option>
                    </select>
                  </label>
                  <div className="flex items-center gap-3">Autoplay video results
                    <ToggleSwitch label="Autoplay video results" checked={autoplay} onChange={v=>{setAutoplay(v);setGeneralDirty(true);}}/>
                  </div>
                </div>
              </section>
              <section className="settings-section">
                <h3>Providers</h3>
                <p>Keys stay on this computer’s server. Leave the fields blank to keep saved credentials.</p>
                <div className="provider-grid">
                  {(['kie','higgsfield'] as const).map(id=>{
                    const configured=config.providers.find(p=>p.id===id)?.configured;
                    const name=id==='kie'?'Kie.ai':'Higgsfield';
                    return <div key={id} className="provider-card">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <h4 className="font-semibold text-neutral-100">{name}</h4>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-400">
                          <span className={'version-dot '+(configured?'bg-emerald-400':'bg-neutral-500')}/>
                          {configured?'Configured':'Not configured'}
                        </span>
                      </div>
                      {id==='kie'?<label>API key<input type="password" autoComplete="new-password" className={field} value={kie} onChange={e=>setKie(e.target.value)}/></label>:
                        <div className="grid grid-cols-2 gap-2">
                          <label>Key ID<input type="password" autoComplete="new-password" className={field} value={hfId} onChange={e=>setHfId(e.target.value)}/></label>
                          <label>Key secret<input type="password" autoComplete="new-password" className={field} value={hfSecret} onChange={e=>setHfSecret(e.target.value)}/></label>
                        </div>}
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <label className="flex items-center gap-2">Concurrent jobs
                          <input type="number" min="1" max="20" aria-label={name+' concurrent jobs'} className={field} value={config.limits[id]}
                            onChange={e=>setConfig({...config,limits:{...config.limits,[id]:Number(e.target.value)}})}/>
                        </label>
                        <button type="button" className="settings-link" aria-label={'Check saved connection for '+name} onClick={()=>void checkConnection(id)}>
                          Check saved key<ChevronRight size={13}/>
                        </button>
                      </div>
                      {checks[id]&&<p role="status" className="break-words text-xs text-neutral-400">{checks[id]}</p>}
                    </div>;
                  })}
                </div>
                {config.soundKeys && <>
                  <h4 className="mt-3 font-semibold">Sound Studio</h4>
                  <p>The Codex draft uses your desktop account. The optional API keys below are stored by this computer’s server and billed separately. Kie uses the key above for stills and Seed.</p>
                  <div className="provider-grid">
                    {(['openai','elevenlabs'] as const).map(id=><div key={id} className="provider-card">
                      <span>{id==='openai'?'OpenAI · Astra video':'ElevenLabs · Foley & voice'}</span>
                      <input type="password" className={field} autoComplete="new-password"
                        aria-label={id==='openai'?'OpenAI API key':'ElevenLabs API key'}
                        placeholder={soundKeys[id]===null?'Remove on save':config.soundKeys[id]?'Configured · leave blank to keep':'API key'}
                        value={soundKeys[id]??''} disabled={soundKeys[id]===null}
                        onChange={e=>setSoundKeys({...soundKeys,[id]:e.target.value})}/>
                      {config.savedSoundKeys?.[id] && <button type="button" className="settings-link min-h-8"
                        aria-label={(soundKeys[id]===null?'Keep saved ':'Remove saved ')+id+' key'}
                        onClick={()=>{setSoundKeys({...soundKeys,[id]:soundKeys[id]===null?'':null});setGeneralDirty(true);}}>
                        {soundKeys[id]===null?'Keep saved key':'Remove saved key'}
                      </button>}
                      {config.soundKeys[id] && config.savedSoundKeys && !config.savedSoundKeys[id] &&
                        <span className="text-xs text-neutral-400">Configured by server environment</span>}
                    </div>)}
                  </div>
                </>}
              </section>
              <section className="settings-section">
                <h3>Generation defaults</h3>
                <div className="defaults-grid generation-grid">
                  <label>Provider selection<select className={field} value={config.policy} onChange={e=>setConfig({...config,policy:e.target.value})}>
                    <option value="auto">Auto</option><option value="manual">Manual</option><option value="lowest-cost">Lowest cost</option>
                    <option value="preferred">Preferred</option><option value="fastest">Fastest / preferred</option>
                  </select></label>
                  <label>Preferred provider<select className={field} value={config.priority[0]} onChange={e=>setConfig({...config,priority:e.target.value==='kie'?['kie','higgsfield']:['higgsfield','kie']})}>
                    <option value="kie">Kie.ai</option><option value="higgsfield">Higgsfield</option>
                  </select></label>
                  <label>Max concurrent jobs<input aria-label="Maximum concurrent jobs" className={field} type="number" min="1" max="20" value={config.maxConcurrent} onChange={e=>setConfig({...config,maxConcurrent:Number(e.target.value)})}/></label>
                  <label>Est. spend cap (USD)<input aria-label="Local estimated spend cap (USD)" className={field} type="number" min="0.01" step="0.01" placeholder="No cap" value={config.spendCap??''} onChange={e=>setConfig({...config,spendCap:e.target.value===''?null:Number(e.target.value)})}/></label>
                </div>
                <p>Fastest uses priority until latency data is available. The local cap reserves estimated costs and blocks unknown prices. Provider billing limits still apply.</p>
              </section>
              <section className="settings-section">
                <h3>Prompt Enhancer <span className="ml-1 text-xs font-normal text-neutral-400">Shooting Mode</span></h3>
                <p>Refine prompts with your Kie API key or a local model running in Ollama or LM Studio.</p>
                <div className="enhancer-options" data-local={llmConfig.engine==='local'}>
                  <div role="group" aria-label="Prompt enhancer engine">
                    <div className="mb-1.5 text-xs">Engine</div>
                    <div className="flex flex-wrap gap-2">
                      {([['kie-deepseek','Kie · DeepSeek'],['kie-gemini','Kie · Gemini Flash'],['local','Local (Ollama / Gemma)']] as const).map(([id,label])=>
                        <button key={id} type="button" aria-pressed={llmConfig.engine===id}
                          onClick={()=>{setGeneralDirty(true);setLlmConfig({...llmConfig,engine:id});}}
                          className="settings-choice">{label}</button>)}
                    </div>
                  </div>
                  {llmConfig.engine==='kie-deepseek'&&<label>DeepSeek model ID<input className={field} value={llmConfig.kieDeepseekModel} onChange={e=>setLlmConfig({...llmConfig,kieDeepseekModel:e.target.value})}/></label>}
                  {llmConfig.engine==='kie-gemini'&&<label>Gemini model ID<input className={field} value={llmConfig.kieGeminiModel} onChange={e=>setLlmConfig({...llmConfig,kieGeminiModel:e.target.value})}/></label>}
                  {llmConfig.engine==='local'&&<div className="defaults-grid">
                    <label>Local OpenAI-compatible URL<input className={field} value={llmConfig.localBaseUrl} onChange={e=>setLlmConfig({...llmConfig,localBaseUrl:e.target.value})} placeholder="http://127.0.0.1:11434/v1"/></label>
                    <label>Local model (e.g. gemma3, qwen2.5)<input className={field} value={llmConfig.localModel} onChange={e=>setLlmConfig({...llmConfig,localModel:e.target.value})}/></label>
                  </div>}
                </div>
              </section>
            </>)}
          </div>}
          {visited.has('storage')&&<div hidden={tab!=='storage'} id="settings-storage" className="settings-pane studio-scroll"><StorageSettingsPanel/></div>}
          {visited.has('models')&&<div hidden={tab!=='models'} id="settings-models" className="settings-pane studio-scroll"><ModelManager/></div>}
          {visited.has('shortcuts')&&<div hidden={tab!=='shortcuts'} id="settings-shortcuts" className="settings-pane studio-scroll">
            <EditorShortcutsPanel value={keys} onChange={setDraft}/>
          </div>}
        </div>
      </div>
      <footer className="settings-footer">
        {error&&<p role="alert" className="settings-warning">{error}</p>}
        <button className="settings-plain" type="button" disabled={saving} onClick={onClose}>{showSave?'Cancel':'Close'}</button>
        {showSave&&<button type="button" className="settings-save" onClick={()=>void save()}
          disabled={saving||(saveGeneral?!config:!keysDirty)}>
          {saving?'Saving…':saveGeneral?'Save settings':'Save shortcuts'}
        </button>}
      </footer>
    </div>
  </dialog>;
}
