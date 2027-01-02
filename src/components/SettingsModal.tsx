import {NarratorPicker,narrationSettings,useNarrationSettings} from './motion/NarratorPicker';
import type {Narrator} from '../models/narration';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronRight,HardDrive,Keyboard,Layers,Moon,Settings2,SlidersHorizontal,Sun,X} from 'lucide-react';
import {appVersion} from '../models/appVersion';
import {profileChanges,type Profiles,type ShortcutArea} from '../models/workspaceShortcuts';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import type {AppTheme} from '../types';
import {jsonRequest} from '../generation/client';
import {ModelManager} from './ModelManager';
import {StorageSettingsPanel} from './StorageSettingsPanel';
import {ShortcutSettings} from './EditorShortcutsPanel';
import {saveShortcutProfiles,useShortcutProfiles} from './useEditorShortcuts';
import {ui,languages,previewLanguage,saveLanguage,useLanguage,type Language} from '../i18n';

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
  shortcutArea?:ShortcutArea;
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
  const status=ui(pending?'Checking running server…':!server?'Could not verify server version. The server may need updating.':
    match?'App and server versions match.':'Version mismatch. Refresh the app or restart the updated server.');
  return <section aria-label={ui('Application version')} className="settings-version" title={status}>
    <span className="tabular-nums"><span className="sr-only">{ui('App version')} </span>v{appVersion}</span>
    <span aria-hidden className="settings-divider"/>
    <span className={'version-dot '+(pending?'bg-neutral-500':match?'bg-emerald-400':'bg-amber-400')}/>
    <span className="server-version">{ui('Server')} <span className="sr-only">{ui('version')} </span>{pending?ui('Checking…'):server?'v'+server:ui('Unavailable')}</span>
    <span role="status" className={match||pending?'sr-only':'settings-warning'}>
      {match||pending?status:<><span className="sr-only">{status}</span><span aria-hidden>{server?ui('Version mismatch'):ui('Check server')}</span></>}
    </span>
  </section>;
}

function SettingsDialog({initialTab='general',shortcutArea,autoplayVideos,theme,onClose,onSaveSettings}:Props){
  const language=useLanguage();
  const originalLanguage=useRef(language);
  const languageDirty=language!==originalLanguage.current;
  useLayoutEffect(()=>()=>previewLanguage(originalLanguage.current),[]);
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
  const [themeDraft,setThemeDraft]=useState<AppTheme|null>(null);
  const appearance=themeDraft??theme;
  // A settings preview is local to this window. Save is the only action
  // that persists the change and sends it to other open windows.
  useLayoutEffect(()=>{
    if(!themeDraft)return;
    document.documentElement.dataset.theme=themeDraft;
    return ()=>{document.documentElement.dataset.theme=theme;};
  },[themeDraft,theme]);
  const [groups,setGroups]=useState<Record<string,boolean>>({});
  function groupProps(id:string){
    return {
      className:'settings-fold',
      open:!!groups[id],
      onToggle:(e:React.SyntheticEvent<HTMLDetailsElement>)=>{
        const open=e.currentTarget.open;
        setGroups(previous=>previous[id]===open?previous:{...previous,[id]:open});
      },
    };
  }
  const [generalDirty,setGeneralDirty]=useState(false);
  const savedKeys=useShortcutProfiles();
  const [draft,setDraft]=useState<Profiles|null>(null);
  const keys=draft??savedKeys;
  const keysDirty=!!draft&&JSON.stringify(profileChanges(keys))!==JSON.stringify(profileChanges(savedKeys));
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
  const narration=useNarrationSettings(needsConfig&&groups.narration===true);
  const [narrator,chooseNarrator]=useState<Narrator>();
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
  const showSave=languageDirty||generalDirty||keysDirty||tab==='general'||tab==='shortcuts';
  const saveGeneral=generalDirty||(tab==='general'&&!keysDirty&&!languageDirty);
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
        if(narrator)await narrationSettings(narrator);
        localStorage.removeItem('kie_client_api_key');
        localStorage.setItem('kie_autoplay_videos',String(autoplay));
        localStorage.setItem('kie_theme',appearance);
        setKie('');setHfId('');setHfSecret('');setSoundKeys({openai:'',elevenlabs:''});setGeneralDirty(false);
        window.dispatchEvent(new Event('studio-providers-changed'));
        onSaveSettings(autoplay,appearance);
      }
      if(keysDirty)saveShortcutProfiles(keys,savedKeys);
      if(languageDirty){
        await saveLanguage(language);
        originalLanguage.current=language;
      }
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
  return <dialog ref={dialog} role="dialog" aria-modal="true" aria-label={ui('Settings')} className="settings-dialog"
    onCancel={e=>{e.preventDefault();if(!saving)onClose();}}
    onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(!saving)onClose();}}}>
    <div className="settings-frame" data-testid="settings-frame">
      <header className="settings-heading">
        <h2><Settings2 size={18} aria-hidden/>{ui('Settings')}</h2>
        <VersionStatus/>
        <button type="button" aria-label={ui('Close settings')} className="settings-close" disabled={saving} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="settings-body">
        <nav className="settings-sections studio-scroll" role="group" aria-label={ui('Settings sections')}
          onKeyDown={e=>{
            const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'];
            if(!keys.includes(e.key))return;
            e.preventDefault();
            const next=e.key==='Home'?0:e.key==='End'?sections.length-1:
              (sections.findIndex(t=>t.id===tab)+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+sections.length)%sections.length;
            e.currentTarget.querySelectorAll('button')[next].focus();
            go(sections[next].id);
          }}>
          {sections.map(({id,label,short,icon:Icon})=><button key={id} type="button" aria-label={ui(label)} aria-pressed={tab===id}
            aria-controls={visited.has(id)?'settings-'+id:undefined} onClick={e=>{e.currentTarget.focus({preventScroll:true});go(id);}}>
            <Icon size={16} aria-hidden/>
            <span data-short={ui(short)}>{ui(label)}</span>
            {(id==='general'&&(languageDirty||generalDirty)||id==='shortcuts'&&keysDirty)&&<i title={ui('Unsaved changes')}/>}
          </button>)}
        </nav>
        <div className="settings-panels">
          {visited.has('general')&&<div ref={generalPane} className="settings-pane studio-scroll" id="settings-general" hidden={tab!=='general'}
            aria-label={ui('General settings')} role="region" onChange={event=>{if(!(event.target as HTMLElement).closest('[data-language]'))setGeneralDirty(true);}}>
            {tab==='general'&&<section className="settings-section settings-quick">
              <div data-language>
                <label htmlFor="interface-language">{ui('Interface language')}</label>
                <select id="interface-language" aria-label={ui('Interface language')} className={field} value={language}
                  data-tip={ui('Names, scripts and prompts stay as written.')}
                  disabled={saving} onChange={e=>previewLanguage(e.target.value as Language)}>
                  {languages.map(({id,name})=><option key={id} lang={id} value={id}>{name}</option>)}
                </select>
              </div>
              {config&&<>
                <div role="group" aria-label={ui('Theme')}>
                  <span>{ui('Theme')}</span>
                  <div className="settings-theme">
                    {([['light','Light',Sun],['dark','Dark',Moon]] as const).map(([value,label,Icon])=>
                      <button key={value} type="button" aria-pressed={appearance===value} disabled={saving}
                        onClick={()=>{if(value!==appearance){setThemeDraft(value);setGeneralDirty(true);}}}>
                        <Icon size={16} aria-hidden/>{ui(label)}
                      </button>)}
                  </div>
                </div>
                <div>
                  <span>{ui('Autoplay video results')}</span>
                  <ToggleSwitch label={ui('Autoplay video results')} checked={autoplay} onChange={v=>{setAutoplay(v);setGeneralDirty(true);}}/>
                </div>
              </>}
            </section>}
            {tab==='general'&&(loadError?<p role="alert" className="settings-warning">{ui(loadError)}</p>:!config?
              <p className="text-sm text-neutral-400">{ui('Loading provider settings…')}</p>:<>
              <section className="settings-section">
                <h3>{ui('Providers')}</h3>
                <p>{ui('Keys stay on this computer’s server. Leave the fields blank to keep saved credentials.')}</p>
                <div className="provider-grid">
                  {(['kie','higgsfield'] as const).map(id=>{
                    const configured=config.providers.find(p=>p.id===id)?.configured;
                    const name=id==='kie'?'Kie.ai':'Higgsfield';
                    return <div key={id} className="provider-card">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <h4 className="font-semibold text-neutral-100">{name}</h4>
                        <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400">
                          <span className={'version-dot '+(configured?'bg-emerald-400':'bg-neutral-500')}/>
                          {configured?ui('Configured'):ui('Not configured')}
                        </span>
                      </div>
                      {id==='kie'?<label>{ui('API key')}<input type="password" autoComplete="new-password" className={field} value={kie} onChange={e=>setKie(e.target.value)}/></label>:
                        <div className="grid grid-cols-2 gap-2">
                          <label>{ui('Key ID')}<input type="password" autoComplete="new-password" className={field} value={hfId} onChange={e=>setHfId(e.target.value)}/></label>
                          <label>{ui('Key secret')}<input type="password" autoComplete="new-password" className={field} value={hfSecret} onChange={e=>setHfSecret(e.target.value)}/></label>
                        </div>}
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <label className="flex items-center gap-2">{ui('Concurrent jobs')}
                          <input type="number" min="1" max="20" aria-label={name+' ' + ui('concurrent jobs')} className={field} value={config.limits[id]}
                            onChange={e=>setConfig({...config,limits:{...config.limits,[id]:Number(e.target.value)}})}/>
                        </label>
                        <button type="button" className="settings-link" aria-label={ui('Check saved connection for') + ' '+name} onClick={()=>void checkConnection(id)}>
                          {ui('Check saved key')}<ChevronRight size={13}/>
                        </button>
                      </div>
                      {checks[id]&&<p role="status" className="break-words text-xs text-neutral-400">{ui(checks[id])}</p>}
                    </div>;
                  })}
                </div>
              </section>
              {config.soundKeys&&<details {...groupProps('sound')}>
                <summary><ChevronRight size={16}/>{ui('Sound Studio')}<span>{ui('OpenAI · ElevenLabs')}</span></summary>
                <div className="settings-section">
                  <p>{ui('The Codex draft uses your desktop account. The optional API keys below are stored by this computer’s server and billed separately. Kie uses the key above for stills and Seed.')}</p>
                  <div className="provider-grid">
                    {(['openai','elevenlabs'] as const).map(id=><div key={id} className="provider-card">
                      <span>{id==='openai'?ui('OpenAI · Astra video'):ui('ElevenLabs · Foley & voice')}</span>
                      <input type="password" className={field} autoComplete="new-password"
                        aria-label={id==='openai'?ui('OpenAI API key'):ui('ElevenLabs API key')}
                        placeholder={soundKeys[id]===null?ui('Remove on save'):config.soundKeys[id]?ui('Configured · leave blank to keep'):ui('API key')}
                        value={soundKeys[id]??''} disabled={soundKeys[id]===null}
                        onChange={e=>setSoundKeys({...soundKeys,[id]:e.target.value})}/>
                      {config.savedSoundKeys?.[id] && <button type="button" className="settings-link min-h-8"
                        aria-label={(soundKeys[id]===null?ui('Keep saved') + ' ':ui('Remove saved') + ' ')+id+' ' + ui('key')}
                        onClick={()=>{setSoundKeys({...soundKeys,[id]:soundKeys[id]===null?'':null});setGeneralDirty(true);}}>
                        {soundKeys[id]===null?ui('Keep saved key'):ui('Remove saved key')}
                      </button>}
                      {config.soundKeys[id] && config.savedSoundKeys && !config.savedSoundKeys[id] &&
                        <span className="text-xs text-neutral-400">{ui('Configured by server environment')}</span>}
                    </div>)}
                  </div>
                </div>
              </details>}
              <details {...groupProps('narration')}>
                <summary><ChevronRight size={16}/>{ui('Explainer narration')}<span>{ui('Default voice')}</span></summary>
                <div className="settings-section">
                  {narration.data?<NarratorPicker profile={narrator??narration.data.profile} models={narration.data.models} disabled={saving}
                    change={n=>{chooseNarrator(n);setGeneralDirty(true);}}/>:
                    <p>{ui(narration.issue||'Loading…')}</p>}
                </div>
              </details>
              <details {...groupProps('defaults')}>
                <summary><ChevronRight size={16}/>{ui('Generation defaults')}<span>{config.spendCap==null?ui('No cap'):'$'+config.spendCap}</span></summary>
                <div className="settings-section">
                  <div className="defaults-grid generation-grid">
                    <label>{ui('Provider selection')}<select className={field} value={config.policy} onChange={e=>setConfig({...config,policy:e.target.value})}>
                      <option value="auto">{ui('Auto')}</option><option value="manual">{ui('Manual')}</option><option value="lowest-cost">{ui('Lowest cost')}</option>
                      <option value="preferred">{ui('Preferred')}</option><option value="fastest">{ui('Fastest / preferred')}</option>
                    </select></label>
                    <label>{ui('Preferred provider')}<select className={field} value={config.priority[0]} onChange={e=>setConfig({...config,priority:e.target.value==='kie'?['kie','higgsfield']:['higgsfield','kie']})}>
                      <option value="kie">Kie.ai</option><option value="higgsfield">Higgsfield</option>
                    </select></label>
                    <label>{ui('Max concurrent jobs')}<input aria-label={ui('Maximum concurrent jobs')} className={field} type="number" min="1" max="20" value={config.maxConcurrent} onChange={e=>setConfig({...config,maxConcurrent:Number(e.target.value)})}/></label>
                    <label>{ui('Est. spend cap (USD)')}<input aria-label={ui('Local estimated spend cap (USD)')} className={field} type="number" min="0.01" step="0.01" placeholder={ui('No cap')} value={config.spendCap??''} onChange={e=>setConfig({...config,spendCap:e.target.value===''?null:Number(e.target.value)})}/></label>
                  </div>
                  <p>{ui('Fastest uses priority until latency data is available. The local cap reserves estimated costs and blocks unknown prices. Provider billing limits still apply.')}</p>
                </div>
              </details>
              <details {...groupProps('prompts')}>
                <summary data-tip={ui('Refine prompts with your Kie API key or a local model running in Ollama or LM Studio.')}>
                  <ChevronRight size={16}/>{ui('Prompt Enhancer')}<span>{ui('Shooting Mode')}</span>
                </summary>
                <div className="settings-section">
                  <div className="enhancer-options" data-local={llmConfig.engine==='local'}>
                    <div role="group" aria-label={ui('Prompt enhancer engine')}>
                      <div className="mb-1.5 text-xs">{ui('Engine')}</div>
                      <div className="flex flex-wrap gap-2">
                        {([['kie-deepseek','Kie · DeepSeek'],['kie-gemini','Kie · Gemini Flash'],['local','Local (Ollama / Gemma)']] as const).map(([id,label])=>
                          <button key={id} type="button" aria-pressed={llmConfig.engine===id}
                            onClick={()=>{setGeneralDirty(true);setLlmConfig({...llmConfig,engine:id});}}
                            className="settings-choice">{ui(label)}</button>)}
                      </div>
                    </div>
                    {llmConfig.engine==='kie-deepseek'&&<label>{ui('DeepSeek model ID')}<input className={field} value={llmConfig.kieDeepseekModel} onChange={e=>setLlmConfig({...llmConfig,kieDeepseekModel:e.target.value})}/></label>}
                    {llmConfig.engine==='kie-gemini'&&<label>{ui('Gemini model ID')}<input className={field} value={llmConfig.kieGeminiModel} onChange={e=>setLlmConfig({...llmConfig,kieGeminiModel:e.target.value})}/></label>}
                    {llmConfig.engine==='local'&&<div className="defaults-grid">
                      <label>{ui('Local OpenAI-compatible URL')}<input className={field} value={llmConfig.localBaseUrl} onChange={e=>setLlmConfig({...llmConfig,localBaseUrl:e.target.value})} placeholder="http://127.0.0.1:11434/v1"/></label>
                      <label>{ui('Local model (e.g. gemma3, qwen2.5)')}<input className={field} value={llmConfig.localModel} onChange={e=>setLlmConfig({...llmConfig,localModel:e.target.value})}/></label>
                    </div>}
                  </div>
                </div>
              </details>
            </>)}
          </div>}
          {visited.has('storage')&&<div hidden={tab!=='storage'} id="settings-storage" className="settings-pane studio-scroll"><StorageSettingsPanel/></div>}
          {visited.has('models')&&<div hidden={tab!=='models'} id="settings-models" className="settings-pane studio-scroll"><ModelManager initialUpdates={initialTab==='models'}/></div>}
          {visited.has('shortcuts')&&<div hidden={tab!=='shortcuts'} id="settings-shortcuts" className="settings-pane studio-scroll">
            <ShortcutSettings initial={shortcutArea} value={keys} onChange={setDraft}/>
          </div>}
        </div>
      </div>
      <footer className="settings-footer">
        {error&&<p role="alert" className="settings-warning">{ui(error)}</p>}
        <button className="settings-plain" type="button" disabled={saving} onClick={onClose}>{showSave?ui('Cancel'):ui('Close')}</button>
        {showSave&&<button type="button" className="settings-save" onClick={()=>void save()}
          disabled={saving||(saveGeneral?!config:!keysDirty&&!languageDirty)}>
          {saving?ui('Saving…'):saveGeneral||languageDirty?ui('Save settings'):ui('Save shortcuts')}
        </button>}
      </footer>
    </div>
  </dialog>;
}
