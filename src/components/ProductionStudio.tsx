import {createLocalId} from '../lib/localId';
import {SharedLibraryPicker} from './SharedLibraryPicker';
import {sequenceIdentity,switchSequence,newSequence} from '../models/namedSequences';
import {ToggleSwitch,SelectionToggle} from '../ui/ToggleSwitch';
import {decompositionModelId} from '../models/december';
import React, {useEffect, useRef, useState} from 'react';
import {emptyStudio, SHEET_KINDS, type ReferenceSheet, type SheetKind, type ProductionLibrary, type ProductionAsset, type ProductionShot, type ProductionStudio as StudioData} from '../models/assets';
import {useModelManager,enabledModels,modelIsEnabled} from '../models/modelManager';
import {MODEL_REGISTRY, defaultsFor, estimateCost} from '../models/registry';
import {shotRequest,batchEstimate} from '../models/production';
import {jsonRequest} from '../generation/client';
import type {GenerationLog} from '../types';
import {SequenceEditor} from './SequenceEditor';
import {MediaThumbnail} from './MediaThumbnail';

const field = 'w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm';
const button = 'rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-40';
type Props = {active?:boolean;editOnly?:boolean; projectId:string; logs:GenerationLog[]; onGenerate:(prompt:string, image?:string, video?:string, params?:Record<string,any>) => Promise<void>};

export function ProductionStudio({projectId,logs,onGenerate,editOnly=false,active=true}:Props) {
  const {disabledIds}=useModelManager();
  const [data,setData] = useState<ProductionLibrary>();
  const [studio,setStudio] = useState<StudioData>(emptyStudio);
  const [tab,setTab] = useState(editOnly ? 'Edit' : 'Board');
  useEffect(()=>{if(editOnly)setTab('Edit');},[editOnly]);
  const [sharedOpen,setSharedOpen]=useState(false);
  const [sheetKind,setSheetKind]=useState<SheetKind>('character');
  const [sheetSearch,setSheetSearch]=useState('');
  const [currentSheet,setCurrentSheet]=useState('');
  const sheets=studio.referenceSheets||[];
  const sheet=sheets.find(v=>v.id===currentSheet);
  const [selected,setSelected] = useState('');
  const [checked,setChecked] = useState<string[]>([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [status,setStatus] = useState('');
  const [exportJob,setExportJob] = useState<any>(()=>{try{return JSON.parse(sessionStorage.getItem(`mediakie-render:${projectId}`)||'null');}catch{return null;}});
  const dirtyRef = useRef(false);
  const editCounter=useRef(0);
  const alive = useRef(true);
  const running = useRef(false);
  const loadCounter = useRef(0);
  const base = `/api/projects/${encodeURIComponent(projectId)}`;
  const draftKey = `mediakie-studio-draft:${projectId}`;
  const request = async (route:string, body?:unknown) => {
    const res = await fetch(base + route,body === undefined ? undefined : {method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result = await res.json(); if (!res.ok) throw new Error(result.error || 'Studio request failed'); return result;
  };
  const load = async () => {
    const token = ++loadCounter.current;
    try {const next = await request('/production'); if(alive.current && token === loadCounter.current){
      let draft:any;try{draft=JSON.parse(sessionStorage.getItem(draftKey)||'null');}catch{}
      const conflict = draft?.studio && draft.revision!==next.revision &&
        JSON.stringify(draft.savedStudio)!==JSON.stringify(next.studio ?? null);
      setData(conflict ? {...next,revision:draft.revision,studio:draft.savedStudio ?? undefined} : next);
      setStudio(draft?.studio||next.studio||emptyStudio());setDirty(!!draft?.studio);dirtyRef.current=!!draft?.studio;
      setError(conflict?'Restored unsaved draft; project changed. Copy your edits before reloading.':'');setStatus(draft?.studio?'Unsaved draft restored':next.studio?'Saved project loaded':'');
    }}
    catch(e:any){if(alive.current && token === loadCounter.current)setError(e.message);}
  };
  useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[]);
  const logSignature=JSON.stringify(logs.map(l=>[l.id,l.status,l.mediaUrl,l.mediaUrls]));
  useEffect(()=>{
    if(!data || running.current)return;
    const token=++loadCounter.current;
    void request('/production').then(next=>{
      if(!alive.current || token!==loadCounter.current)return;
      if(!dirtyRef.current){
        setData(next);setStudio(next.studio||emptyStudio());
      }else if(JSON.stringify(next.studio)===JSON.stringify(data.studio)){
        setData(next);
      }else{
        setData({...data,assets:next.assets});
        setError('The saved studio changed while editing. Copy your edits before reloading.');
      }
    }).catch(e=>{if(alive.current && token===loadCounter.current)setError(e.message);});
  },[logSignature,active]);
  useEffect(()=>{
    dirtyRef.current=dirty;
    if(dirty&&data){try{sessionStorage.setItem(draftKey,JSON.stringify({revision:data.revision,savedStudio:data.studio??null,studio}));}catch{setError('Browser draft storage unavailable. Save before navigating away.');}}
  },[dirty,studio,data?.revision]);
  useEffect(()=>{try{if(exportJob)sessionStorage.setItem(`mediakie-render:${projectId}`,JSON.stringify(exportJob));}catch{}},[exportJob]);
  useEffect(()=>{
    if(exportJob?.status!=='rendering')return;
    let active=true;let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try {
        const res=await fetch(`${base}/sequence/export/${exportJob.id}`);
        const next=await res.json();if(!res.ok)throw new Error(next.error);
        const current=next.status==='completed'?await request('/production'):null;
        if(!active)return;
        if(current){if(!dirtyRef.current)setData(current);else setError('Export completed while editing. Save may conflict; retain your edits before reloading.');setStatus('Export saved in Library');}
        setExportJob(next);
        if(next.status==='rendering')timer=setTimeout(poll,1000);
        else if(next.status!=='completed')setError(next.error||'Export stopped');
      }catch(e:any){if(active){setError(e.message);setExportJob({...exportJob,status:'failed'});}}
    };
    timer=setTimeout(poll,1000);return()=>{active=false;clearTimeout(timer);};
  },[exportJob?.id,exportJob?.status]);
  useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);},[dirty]);
  const change = (next:StudioData) => {++editCounter.current;dirtyRef.current=true;setStudio(next);setDirty(true);setStatus('Unsaved changes');};
  const save = async () => {
    if(!data)throw new Error('Load a project first');
    const edit=editCounter.current;
    setStatus('Saving…');
    const next = await request('/studio',{revision:data.revision,studio});
    if(alive.current){
      setData(next);
      if(edit===editCounter.current){setDirty(false);dirtyRef.current=false;try{sessionStorage.removeItem(draftKey);}catch{}setStatus('Saved to project');}
    }
    return next as ProductionLibrary;
  };
  const act = async (task:()=>Promise<unknown>) => {
    if(running.current)return;running.current=true;++loadCounter.current;setBusy(true);setError('');
    try{await task();}catch(e:any){if(alive.current){setError(e.message);if(dirtyRef.current)setStatus('Not saved · draft retained');}}finally{running.current=false;if(alive.current)setBusy(false);}
  };
  useEffect(()=>{
    if(!editOnly||!dirty||!data||error)return;
    const timer=setTimeout(()=>void act(save),1500);
    return()=>clearTimeout(timer);
  },[editOnly,dirty,studio,data?.revision,error]);
  const exportSequence = async (delivery=false,profile='standard') => {
    const saved=await save();
    const response=await fetch(base+(delivery?'/sequence/delivery':'/sequence/export'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:saved.revision,profile})});
    if(!response.ok){const body=await response.json();throw new Error(body.error||'Export failed');}
    if(delivery){const blob=await response.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='production-delivery.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setStatus('Delivery ZIP downloaded');}
    else setExportJob(await response.json());
  };
  const assets = data?.assets || [];
  const activeSequence=sequenceIdentity(studio);
  const setSequenceName=()=>{
    const name=window.prompt('Rename current edit',activeSequence.name)?.trim();
    if(name)change({...studio,activeSequence:{...activeSequence,name:name.slice(0,200)}});
  };
  const createSequence=()=>{
    const name=window.prompt('New empty edit', 'Edit '+((studio.savedSequences?.length||0)+2))?.trim();
    if(name)change(newSequence(studio,createLocalId(),name));
  };
  const addSheet=()=>{
    if(sheets.length>=200)return;
    const item:ReferenceSheet={id:createLocalId(),kind:sheetKind,name:sheetKind+' '+(sheets.filter(v=>v.kind===sheetKind).length+1),notes:'',assetIds:[]};
    change({...studio,referenceSheets:[...sheets,item]});setCurrentSheet(item.id);
  };
  const updateSheet=(patch:Partial<ReferenceSheet>)=>{if(sheet)change({...studio,referenceSheets:sheets.map(v=>v.id===sheet.id?{...v,...patch}:v)});};
  const removeSheet=()=>{if(sheet&&window.confirm('Remove this reference group? Its media files will remain in the Library.')){
    change({...studio,referenceSheets:sheets.filter(v=>v.id!==sheet.id),defaultReferenceSheetIds:(studio.defaultReferenceSheetIds||[]).filter(id=>id!==sheet.id),shots:studio.shots.map(s=>({...s,referenceSheetIds:(s.referenceSheetIds||[]).filter(id=>id!==sheet.id)}))});setCurrentSheet('');
  }};
  const sheetPicker=(ids:string[],onChange:(ids:string[])=>void)=><div className="space-y-2">{sheets.map(v=><div key={v.id} className="flex items-center gap-2 text-sm"><SelectionToggle label={'Select '+v.name+' reference sheet'} checked={ids.includes(v.id)} onChange={next=>onChange(next?[...ids,v.id]:ids.filter(id=>id!==v.id))}/><span>{v.name} · {v.kind} <span className="text-neutral-500">({v.assetIds.length})</span></span></div>)}{!sheets.length&&<p className="text-xs text-neutral-500">Create reference groups in the References tab.</p>}</div>;
  const onSharedAttached=(next:ProductionLibrary)=>{
    ++loadCounter.current;
    if(!data)return;
    if(JSON.stringify(next.studio??null)!==JSON.stringify(data.studio??null)){
      setError('Saved studio changed in another tab. Reload before saving; draft retained.');
      setData({...data,assets:next.assets});
    }else{setData(next);setStatus('Shared media added to project');}
  };
  const orderedShots = studio.scenes.flatMap(scene=>studio.shots.filter(s=>s.sceneId===scene.id));
  const shot = studio.shots.find(s=>s.id===selected);
  const updateShot = (patch:Partial<ProductionShot>) => shot && change({...studio,shots:studio.shots.map(s=>s.id===shot.id?{...s,...patch}:s)});
  const models = enabledModels(disabledIds).filter(m=>m.id!==decompositionModelId && !m.unavailableReason && ['text-to-image','image-to-image','text-to-video','image-to-video','video-to-video'].includes(m.category));
  const model = shot && MODEL_REGISTRY.find(m=>m.id===shot.modelId && m.category===shot.category);
  const addScene = () => change({...studio,scenes:[...studio.scenes,{id:createLocalId(),title:`Scene ${studio.scenes.length+1}`,notes:''}]});
  const addShot = (sceneId:string) => {
    const m=models.find(m=>m.id==='minimax-h3/text-to-video') || models[0];
    if(!m){setError('Enable a model in Settings → Model Manager before adding a shot.');return;}
    const s:ProductionShot={id:createLocalId(),sceneId,title:`Shot ${studio.shots.filter(s=>s.sceneId===sceneId).length+1}`,action:'',camera:'',lighting:'',dialogue:'',duration:6,referenceAssetIds:[],modelId:m.id,category:m.category,settings:{...defaultsFor(m),duration:6}};
    change({...studio,shots:[...studio.shots,s]});setSelected(s.id);
  };
  const move = <T extends {id:string;sceneId?:string}>(list:T[],id:string,delta:number) => {const next=[...list];const index=next.findIndex(v=>v.id===id);if(index<0)return next;const siblings=next.map((v,i)=>({v,i})).filter(({v})=>!next[index].sceneId||v.sceneId===next[index].sceneId);const position=siblings.findIndex(({i})=>i===index);const target=siblings[position+delta]?.i;if(target!==undefined)[next[index],next[target]]=[next[target],next[index]];return next;};
  const state = (s:ProductionShot) => s.approvedAssetId?'Approved':logs.some(l=>l.productionShotId===s.id&&l.status==='generating')?'Generating':logs.some(l=>l.productionShotId===s.id&&l.status==='success')?'Needs review':s.action.trim()?'Ready':'Draft';
  const generate = async (ids:string[]) => {
    const targets=orderedShots.filter(s=>ids.includes(s.id));
    if(!targets.length)throw new Error('Select shots to generate');
    const requests=targets.map(s=>({shot:s,...shotRequest(studio,s,assets)}));
    if(requests.some(p=>!modelIsEnabled(p.model,disabledIds)))throw new Error('A selected shot uses a disabled model. Enable it or choose another model.');
    const plans=await Promise.all(requests.map(async p=>({...p,...await jsonRequest('/api/generation/estimate',{logicalModel:p.model.logicalId,input:p.input,sourceType:p.sourceType,sourceDuration:p.sourceDuration})})));
    if(!alive.current)return;
    const summary=batchEstimate(plans);
    if(!window.confirm(`Generate ${plans.length} shot(s)?\n${summary}\nExisting approved takes remain unchanged. This may spend provider credits.`))return;
    await save();
    for(const p of plans){if(!alive.current)break;await onGenerate(p.input.prompt,p.input.__sourceImage,p.input.__sourceVideo,{...p.input,__studioModel:p.model.logicalId,__studioShotId:p.shot.id,__sourceDuration:p.sourceDuration,__sourceType:p.sourceType,__policy:'manual',__provider:p.provider});}
    if(alive.current){setStatus('Submitted. Review results in Takes / Activity.');const next=await request('/production');setData(next);}
  };
  const addApproved = () => {
    if(orderedShots.some(s=>s.approvedAssetId&&!assets.some(a=>a.id===s.approvedAssetId))){setError('An approved take is unavailable. Reassign it before adding clips.');return;}
    const clips=orderedShots.filter(s=>s.approvedAssetId).map(s=>{const a=assets.find(a=>a.id===s.approvedAssetId)!;return{id:createLocalId(),assetId:a.id,shotId:s.id,start:0,end:a.metadata.duration || s.duration,volume:1};});
    if(!clips.length){setError('Approve image or video takes first');return;}
    if(!window.confirm('Append approved takes to the saved sequence? Later approvals will not change these clips.'))return;
    change({...studio,sequence:{...studio.sequence,clips:[...studio.sequence.clips,...clips]}});
  };
  let preview:any;let previewError='';
  if(shot){try{const p=shotRequest(studio,shot,assets);preview={model:p.model.logicalId,input:p.input,sourceDuration:p.sourceDuration,sourceType:p.sourceType};}catch(e:any){previewError=e.message;}}
  const referencePicker = (selectedIds:string[],onChange:(ids:string[])=>void) => <div className="max-h-44 overflow-y-auto space-y-2 rounded-lg border border-neutral-800 p-3">{assets.map(a=><div key={a.id} className="flex items-center gap-2 text-sm"><SelectionToggle label={`Select reference ${a.name}`} checked={selectedIds.includes(a.id)} onChange={next=>onChange(next?[...selectedIds,a.id]:selectedIds.filter(id=>id!==a.id))}/><span>{a.name} <span className="text-neutral-500">{a.kind} · {a.role}</span></span></div>)}{!assets.length&&<p className="text-sm text-neutral-500">Import references in Library first.</p>}</div>;
  const exportButtons=<>{[['standard','Export MP4 + audio'],['high','Export MP4 High Quality'],['prores-lt','Export ProRes LT (.mov)']].map(([profile,label])=><button key={profile} className={button} disabled={busy||!data||!studio.sequence.clips.length||exportJob?.status==='rendering'} onClick={()=>void act(()=>exportSequence(false,profile))}>{label}</button>)}</>;
  const projectActions=<><button className={button} disabled={busy||!data} onClick={()=>void act(save)}>Save project</button><button className={button} disabled={busy} onClick={()=>{if(!dirty||window.confirm('Discard unsaved studio edits and reload?')){sessionStorage.removeItem(draftKey);void load();}}}>Reload</button>{editOnly&&<>{exportButtons}<button className={button} disabled={busy||!data||!studio.sequence.clips.length} onClick={()=>void act(()=>exportSequence(true))}>Delivery ZIP</button></>}</>;
  return <section className="flex min-h-0 flex-col gap-2">
    <header className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-lg font-semibold">{editOnly ? 'Video Editor' : 'Production studio'}</h2><span className="text-xs text-neutral-400" role="status">{status}</span>{editOnly?<details className="relative" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary className="cursor-pointer rounded border border-neutral-700 px-3 py-1 text-xs">Project ⋯</summary><div className="absolute right-0 top-full z-20 mt-1 grid w-52 gap-1 rounded-lg border border-neutral-700 bg-neutral-900 p-2 shadow-xl">{projectActions}</div></details>:projectActions}</header>
    <div className="flex flex-wrap items-center gap-2"><button className={button} disabled={!data||busy} onClick={()=>setSharedOpen(true)}>Browse Shared Library</button>{tab==='Edit'&&data&&<><label className="text-xs text-neutral-400">Editing timeline <select aria-label="Editing timeline" className={button+' ml-2 bg-neutral-900'} value={activeSequence.id} disabled={busy||exportJob?.status==='rendering'} onChange={e=>change(switchSequence(studio,e.target.value))}><option value={activeSequence.id}>{activeSequence.name}</option>{studio.savedSequences?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className={button} disabled={busy||exportJob?.status==='rendering'||(studio.savedSequences?.length||0)>=99} onClick={createSequence}>+ New edit</button><button className={button} disabled={busy||exportJob?.status==='rendering'} onClick={setSequenceName}>Rename edit</button></>}</div>
    {sharedOpen&&<SharedLibraryPicker projectId={projectId} onAttached={onSharedAttached} onClose={()=>setSharedOpen(false)}/>}
    {!editOnly && <nav className="flex gap-2" aria-label="Project workspace">{['Overview','References','Board','Edit'].map(t=><button key={t} className={`${button} ${tab===t?'bg-violet-500/20 text-violet-200':''}`} onClick={()=>setTab(t)}>{t}</button>)}</nav>}
    {error&&<p role="alert" className="rounded-lg border border-red-500/30 p-3 text-sm text-red-300">{error}</p>}
    {tab==='Edit'&&<div className="flex flex-wrap items-center gap-2">{!editOnly&&<>{exportButtons}<button className={button} disabled={busy||!data||!studio.sequence.clips.length} onClick={()=>void act(()=>exportSequence(true))}>Delivery ZIP</button></>}{exportJob&&<span className="text-xs" role="status">{exportJob.status==='completed'&&exportJob.url?exportJob.profile==='prores-lt'?'ProRes LT saved to Project Library':'MP4 saved to Project Library':`${exportJob.status} · ${exportJob.progress}%`}</span>}{exportJob?.status==='rendering'&&<button className={button} onClick={()=>void act(async()=>{const res=await fetch(`${base}/sequence/export/${exportJob.id}/cancel`,{method:'POST'});if(!res.ok)throw new Error('Cancel failed');})}>Cancel render</button>}{exportJob?.status==='completed'&&exportJob.url&&<><RevealInFinder url={exportJob.url} projectId={projectId} className={button}/><a href={exportJob.url} download className="text-xs text-neutral-400 underline">Download a copy</a></>}</div>}
    {!data?<p>Loading studio…</p>:<fieldset disabled={busy} className="min-w-0 space-y-4">
    {tab==='Overview'&&<><label className="block">Project brief<textarea className={field} rows={4} value={studio.brief} onChange={e=>change({...studio,brief:e.target.value})}/></label><label className="block text-sm">Visual style preset<select className={field} value="" onChange={e=>{if(e.target.value)change({...studio,look:e.target.value});}}><option value="">Choose a starting style…</option>{['Cinematic realistic','Editorial music video','Hand-painted animation','Stylized 3D animation','Black and white noir','Documentary natural light','Retro analog film'].map(style=><option key={style}>{style}</option>)}</select></label><label className="block">Visual direction<textarea className={field} rows={3} value={studio.look} onChange={e=>change({...studio,look:e.target.value})}/></label><h3>Default reference sheets</h3>{sheetPicker(studio.defaultReferenceSheetIds||[],ids=>change({...studio,defaultReferenceSheetIds:ids}))}<h3>Default references</h3>{referencePicker(studio.defaultReferenceAssetIds,ids=>change({...studio,defaultReferenceAssetIds:ids}))}</>}
    {tab==='References'&&<div className="grid gap-4 md:grid-cols-[250px_minmax(0,1fr)]"><aside className="space-y-2 rounded-lg border border-neutral-800 p-3"><h3 className="font-semibold">Reference sheets</h3><div className="flex gap-2"><select aria-label="Reference sheet type" className={field} value={sheetKind} onChange={e=>setSheetKind(e.target.value as SheetKind)}>{SHEET_KINDS.map(kind=><option key={kind}>{kind}</option>)}</select><button className={button} onClick={addSheet} disabled={sheets.length>=200}>+ Add</button></div>{SHEET_KINDS.map(kind=><div key={kind}><p className="mt-2 text-xs uppercase text-neutral-500">{kind}</p>{sheets.filter(v=>v.kind===kind).map(v=><button key={v.id} className={'block w-full rounded p-2 text-left text-sm '+(v.id===currentSheet?'bg-violet-500/20':'hover:bg-neutral-900')} onClick={()=>setCurrentSheet(v.id)}>{v.name} · {v.assetIds.length}</button>)}</div>)}</aside>
    {sheet?<div className="space-y-3 rounded-lg border border-neutral-800 p-3"><label className="block text-sm">Name<input className={field} value={sheet.name} onChange={e=>updateSheet({name:e.target.value})}/></label><label className="block text-sm">Continuity notes / view descriptions<textarea className={field} rows={3} value={sheet.notes} onChange={e=>updateSheet({notes:e.target.value})}/></label><div className="flex flex-wrap gap-2"><button className={button} onClick={()=>setSharedOpen(true)}>Add images from Shared Library</button><button className={button} onClick={removeSheet}>Remove sheet</button></div><input className={field} value={sheetSearch} onChange={e=>setSheetSearch(e.target.value)} placeholder="Search working-bin images…" aria-label="Search reference images"/><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{assets.filter(a=>a.kind==='image'&&[a.name,a.role,...a.tags].join(' ').toLowerCase().includes(sheetSearch.toLowerCase())).map(a=><article key={a.id} className={'relative overflow-hidden rounded-lg border '+(sheet.assetIds.includes(a.id)?'border-violet-400':'border-neutral-800')}><SelectionToggle className="absolute left-2 top-2 z-10" checked={sheet.assetIds.includes(a.id)} label={'Include '+a.name} onChange={next=>updateSheet({assetIds:next?[...sheet.assetIds,a.id]:sheet.assetIds.filter(id=>id!==a.id)})}/><MediaThumbnail url={a.url} type={a.kind} alt={a.name}/><p className="p-2 truncate text-xs">{a.name}</p></article>)}</div><p className="text-xs text-neutral-400">{sheet.assetIds.length} images selected. Choose this sheet as a project default or on individual shots.</p></div>:<p className="text-sm text-neutral-400">Create a character, location, object or style sheet to organize consistent references.</p>}
    </div>}
    {tab==='Board'&&<><div className="flex flex-wrap gap-2"><button className={button} onClick={addScene}>+ Scene</button><button className={button} onClick={()=>void act(()=>generate(checked))}>Generate selected ({checked.length})</button><button className={button} onClick={()=>void act(()=>generate(studio.shots.filter(s=>!s.approvedAssetId&&!logs.some(l=>l.productionShotId===s.id&&['generating','success'].includes(l.status))).map(s=>s.id)))}>Generate missing takes</button></div><div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
    <div className="space-y-6">{studio.scenes.map(scene=><section key={scene.id} className="rounded-xl border border-neutral-800 p-4"><div className="flex flex-wrap gap-2"><input aria-label="Scene title" className={`${field} flex-1 min-w-32`} value={scene.title} onChange={e=>change({...studio,scenes:studio.scenes.map(s=>s.id===scene.id?{...s,title:e.target.value}:s)})}/><button className={button} onClick={()=>change({...studio,scenes:move(studio.scenes,scene.id,-1)})} aria-label="Move scene up">↑</button><button className={button} onClick={()=>change({...studio,scenes:move(studio.scenes,scene.id,1)})} aria-label="Move scene down">↓</button><button className={button} onClick={()=>addShot(scene.id)}>+ Shot</button><button className={button} onClick={()=>{if(window.confirm('Remove scene and its shots? Media and saved timeline clips are retained.'))change({...studio,scenes:studio.scenes.filter(s=>s.id!==scene.id),shots:studio.shots.filter(s=>s.sceneId!==scene.id)});}}>Remove</button></div><textarea aria-label="Scene notes" className={`${field} mt-2`} rows={1} placeholder="Scene notes" value={scene.notes} onChange={e=>change({...studio,scenes:studio.scenes.map(s=>s.id===scene.id?{...s,notes:e.target.value}:s)})}/><div className="mt-4 grid gap-3 sm:grid-cols-2">{studio.shots.filter(s=>s.sceneId===scene.id).map(s=>{const a=assets.find(a=>a.id===(s.approvedAssetId||s.storyboardAssetId));return<article key={s.id} className={`rounded-lg border p-3 ${selected===s.id?'border-violet-500':'border-neutral-700'}`}><div className="flex items-center gap-2"><SelectionToggle label={`Select ${s.title}`} checked={checked.includes(s.id)} onChange={next=>setChecked(next?[...checked,s.id]:checked.filter(id=>id!==s.id))}/><button className="flex-1 text-left" onClick={()=>setSelected(s.id)}>{s.title}</button><span className="text-xs text-violet-300">{state(s)}</span></div><button className="mt-2 block w-full text-left" onClick={()=>setSelected(s.id)}>{a?<MediaThumbnail alt={a.name} url={a.url} type={a.kind} className="aspect-video w-full rounded object-cover"/>:<div className="flex aspect-video items-center justify-center rounded bg-neutral-900 text-sm text-neutral-500">Storyboard</div>}<p className="mt-2 truncate text-sm text-neutral-400">{s.action||'Add shot direction'}</p></button><div className="mt-2 flex gap-2"><button className={button} aria-label={`Move ${s.title} up`} onClick={()=>change({...studio,shots:move(studio.shots,s.id,-1)})}>↑</button><button className={button} aria-label={`Move ${s.title} down`} onClick={()=>change({...studio,shots:move(studio.shots,s.id,1)})}>↓</button></div></article>;})}</div></section>)}{!studio.scenes.length&&<p className="text-neutral-400">Create a scene, then add shots. Library originals remain separate from Board edits.</p>}</div>
    {shot&&<aside className="space-y-3 rounded-xl border border-neutral-800 bg-neutral-900/40 p-4"><label className="block text-sm">Shot title<input className={field} value={shot.title} onChange={e=>updateShot({title:e.target.value})}/></label>{(['action','camera','lighting','dialogue'] as const).map(key=><label className="block text-sm capitalize" key={key}>{key}<textarea rows={key==='action'?3:2} className={field} value={shot[key]} onChange={e=>updateShot({[key]:e.target.value})}/></label>)}<label className="block text-sm">Camera preset (prompt only)<select className={field} value="" onChange={e=>updateShot({camera:e.target.value})}><option value="">Choose preset…</option>{['Wide establishing shot, static camera','Close-up, shallow depth of field','Slow dolly in','Tracking shot','Over-the-shoulder shot'].map(v=><option key={v}>{v}</option>)}</select></label><label className="block text-sm">Model<select className={field} value={model?.logicalId||''} onChange={e=>{const m=models.find(m=>m.logicalId===e.target.value)!;updateShot({modelId:m.id,category:m.category,settings:defaultsFor(m)});}}>{model&&!modelIsEnabled(model,disabledIds)&&<option value={model.logicalId} disabled>{model.name} (disabled)</option>}{!model&&<option value="" disabled>Choose an enabled model</option>}{models.map(m=><option key={m.logicalId} value={m.logicalId}>{m.name} · {m.category}</option>)}</select></label>
    <details open><summary className="cursor-pointer text-sm">Parameters</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{model?.params?.filter(p=>p.type!=='file').map(p=><label className="text-xs" key={p.key}>{p.name}{p.options?<select className={field} multiple={p.multiple} value={p.multiple?(Array.isArray(shot.settings[p.key])?shot.settings[p.key] as string[]:[]):String(shot.settings[p.key]??p.defaultValue??'')} onChange={e=>updateShot({settings:{...shot.settings,[p.key]:p.multiple?Array.from(e.target.selectedOptions,(o:HTMLOptionElement)=>p.options!.find(v=>String(v.value)===o.value)!.value):p.options!.find(o=>String(o.value)===e.target.value)!.value}})}>{p.options.map(o=><option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}</select>:p.type==='boolean'?<ToggleSwitch className="ml-2" label={p.name} checked={Boolean(shot.settings[p.key]??p.defaultValue)} onChange={next=>updateShot({settings:{...shot.settings,[p.key]:next}})}/>:<input className={field} type={['number','slider'].includes(p.type)?'number':'text'} min={p.min} max={p.max} step={p.step} value={String(shot.settings[p.key]??p.defaultValue??'')} onChange={e=>updateShot({settings:{...shot.settings,[p.key]:['number','slider'].includes(p.type)&&e.target.value!==''?Number(e.target.value):e.target.value}})}/>}</label>)}</div></details>
    <details><summary className="cursor-pointer text-sm">References</summary><div className="flex items-center gap-2 text-xs py-2"><ToggleSwitch label="Use project references" checked={shot.inheritReferences!==false} onChange={inheritReferences=>updateShot({inheritReferences})}/> Use project references</div><h4 className="mb-2 text-xs text-neutral-400">Reference sheets</h4>{sheetPicker(shot.referenceSheetIds||[],ids=>updateShot({referenceSheetIds:ids}))}<h4 className="mt-2 text-xs text-neutral-400">Individual references</h4>{referencePicker(shot.referenceAssetIds,ids=>updateShot({referenceAssetIds:ids}))}<label className="block text-sm">Storyboard<select className={field} value={shot.storyboardAssetId||''} onChange={e=>updateShot({storyboardAssetId:e.target.value||undefined})}><option value="">None</option>{assets.filter(a=>a.kind==='image').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></details>
    <details><summary className="cursor-pointer text-sm">Request JSON</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs text-neutral-400">{previewError||JSON.stringify(preview,null,2)}</pre><p className="text-xs text-neutral-500">Local references are uploaded before submission. The saved take keeps final provider settings.</p></details>
    {previewError&&<p className="text-xs text-amber-300">{previewError}</p>}<button className={`${button} w-full bg-violet-600`} disabled={!!previewError} onClick={()=>void act(()=>generate([shot.id]))}>Generate take · {preview?(()=>{const c=estimateCost(model!,model!.mappings[0].provider,preview.input,preview.sourceType,preview.sourceDuration);return c.credits?`${c.credits} cr`:c.usd!==null?`~$${c.usd.toFixed(3)}`:'Price unknown';})():'Unavailable'}</button>
    <details open><summary>Takes</summary><div className="mt-2 space-y-3">{assets.filter(a=>a.generationLogId&&logs.some(l=>l.id===a.generationLogId&&l.productionShotId===shot.id)).map(a=><article key={a.id} className="rounded border border-neutral-700 p-2">{a.kind==='image'?<img alt={a.name} src={a.url} className="max-h-36 w-full object-contain"/>:a.kind==='video'?<video src={a.url} controls className="max-h-40 w-full"/>:<audio src={a.url} controls/>}<p className="text-xs">{a.name}</p><label className="block text-xs">Take notes<textarea className={field} rows={2} value={shot.takeNotes?.[a.id]||""} onChange={e=>updateShot({takeNotes:Object.fromEntries(Object.entries({...shot.takeNotes,[a.id]:String(e.target.value)}).filter(([,v])=>v)) as Record<string,string>})}/></label><details><summary className="text-xs">Prompt / settings</summary><pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(logs.find(l=>l.id===a.generationLogId)?.settingsSnapshot,null,2)}</pre></details><button className={button} onClick={()=>updateShot({approvedAssetId:a.id})}>{shot.approvedAssetId===a.id?'Approved':'Approve take'}</button></article>)}{logs.filter(l=>l.productionShotId===shot.id&&l.status!=='success').map(l=><p className="text-xs" key={l.id}>{l.status}: {l.error||l.modelName}</p>)}<label className="block text-xs">Assign existing library take<select className={field} value={shot.approvedAssetId||''} onChange={e=>updateShot({approvedAssetId:e.target.value||undefined})}><option value="">Not approved</option>{assets.filter(a=>a.kind!=='audio').map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></div></details><button className={button} onClick={()=>{if(window.confirm('Remove this shot? Takes and saved sequence clips remain in Library.')){change({...studio,shots:studio.shots.filter(s=>s.id!==shot.id)});setSelected('');}}}>Remove shot</button></aside>}
    </div></>}
    {tab==='Edit' && <div key={activeSequence.id}><SequenceEditor shortcutsActive={active&&!busy} exporting={exportJob?.status==='rendering'} projectId={projectId} revision={data.revision} assets={assets} sequence={studio.sequence}
      onChange={sequence=>change({...studio,sequence})}
      onAppendApproved={orderedShots.some(s=>s.approvedAssetId) ? addApproved : undefined}/></div>}
    </fieldset>}
  </section>;
}
import {RevealInFinder} from './RevealInFinder';
