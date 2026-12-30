import {ui,uiDate} from '../i18n';
import {Maximize2,Search,X} from 'lucide-react';
import {AssetPreviewModal} from './AssetPreviewModal';
import {assetFilename, matchesAsset, sortAssets, inProject} from '../models/librarySort';
import {notifyLibraryChanged, useLibraryRevision} from '../lib/libraryEvents';
import React, {useEffect, useRef, useState} from 'react';
import type {AIModel} from '../types';
import type {AssetKind, ProductionAsset, ProductionLibrary, SharedLibrary, SharedAsset} from '../models/assets';
import {IMAGE_INPUT_LABELS, imageDestination, lastFrameTime, type ImageInputRole} from '../models/imageInputs';
import {MediaThumbnail} from './MediaThumbnail';
import {resolveModel} from '../models/registry';

const button = 'rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-40';
const dialogStyle = 'fixed inset-0 m-auto flex max-h-[90dvh] w-[calc(100%-24px)] max-w-3xl flex-col overflow-hidden rounded-xl border border-neutral-700 bg-neutral-950 p-4 text-neutral-100 shadow-2xl backdrop:bg-black/80';
export type VideoFrameSource = {url: string; time: number};
type PickerSource = {id?:string; url:string};

type PickerProps = {
  projectId: string | null; title: string; kind?: AssetKind|'timeline'; initialVideo?: VideoFrameSource;
  onChoose: (url:string, asset?:ProductionAsset) => void; onClose: () => void;
  multiple?:boolean; maxSelection?:number; excludedUrls?:string[]; onChooseMany?:(urls:string[])=>void;
};

export function MediaSourcePicker(props: PickerProps) {
  // A changed project (or input type) must not reuse the previous selection or frame.
  return <React.Fragment key={JSON.stringify([props.projectId, props.kind])}><MediaPicker {...props} /></React.Fragment>;
}

function MediaPicker({projectId, title, kind = 'image', initialVideo, onChoose, onClose, multiple=false, maxSelection=Infinity, excludedUrls=[], onChooseMany}: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [assets, setAssets] = useState<ProductionAsset[]>([]);
  const [shared,setShared]=useState<SharedAsset[]>([]);

  const [sort,setSort]=useState<'newest'|'oldest'|'filename'>('newest');
  const [media,setMedia]=useState<'all'|'image'|'video'|'audio'>('all');
  const [previewId,setPreviewId]=useState('');
  const grid=useRef<HTMLDivElement>(null);
  const lastPreview=useRef<HTMLButtonElement>(null);
  const [scope,setScope]=useState<'project'|'all'>('project');
  const revision=useLibraryRevision(scope==='project'?projectId??undefined:undefined);
  const [attaching,setAttaching]=useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  // A captured PNG has its own data URL. Its source clip determines which library it belongs to.
  const [selection, setSelection] = useState<{url:string;source:PickerSource}[]>([]);
  const selected=selection.map(entry=>entry.url);
  const retainVisible=(visible:ProductionAsset[])=>{
    const urlsById=new Map(visible.map(asset=>[asset.id,asset.url]));
    setSelection(current=>current.filter(({source})=>source.id
      ? urlsById.get(source.id)===source.url
      : visible.some(asset=>asset.url===source.url)));
  };
  const toggle = (url:string,source:PickerSource) => {
    if (excludedUrls.includes(url)) return;
    if (selected.includes(url)) {setSelection(current=>current.filter(entry=>entry.url!==url));return;}
    if (selected.length>=maxSelection) {setError(ui('Reference limit reached. Deselect an item or add the selected files.'));return;}
    setError('');
    setSelection(current=>[...current,{url,source}]);
  };
  const [clip, setClip] = useState<(VideoFrameSource & PickerSource) | undefined>(kind === 'image' ? initialVideo : undefined);
  const [time, setTime] = useState(initialVideo?.time || 0);
  const [duration, setDuration] = useState(0);
  const [ready, setReady] = useState(false);
  const [seeking, setSeeking] = useState(false);
  useEffect(() => {dialog.current?.showModal();}, []);
  useEffect(() => {
    const controller = new AbortController();
    const compatible=(a:ProductionAsset)=>kind==='timeline'?a.kind!=='archive':a.kind===kind||kind==='image'&&a.kind==='video';
    if (!projectId) {setLoading(false);return;}
    setError('');
    setLoading(true);
    const load=async()=>{
      const response=await fetch(`/api/projects/${encodeURIComponent(projectId)}/production`, {signal:controller.signal});
      const body=await response.json();
      if(!response.ok)throw new Error(body.error || 'Unable to load library');
      if(controller.signal.aborted)return;
      const local=(body as ProductionLibrary).assets.filter(compatible);
      let others: SharedAsset[]=[];
      if(scope==='all'){
        const localIds=new Set(local.map(a=>a.globalAssetId||a.id));
        try {
          const response=await fetch('/api/shared-library',{signal:controller.signal});
          const catalog:SharedLibrary=await response.json();
          if(!response.ok)throw new Error('Unable to load shared library');
          others=catalog.assets.filter(a=>a.available&&compatible(a)&&!inProject(a,projectId,localIds));
        }catch(error:any){
          if(!controller.signal.aborted)setError(error.message+ui('; current project files are still available.'));
        }
      }
      if(controller.signal.aborted)return;
      setAssets(local);
      setShared(others);
      retainVisible([...local,...others]);
    };
    load().catch(error=>{
      if(controller.signal.aborted)return;
      setAssets([]);
      setShared([]);
      setSelection([]);
      setError(error.message);
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return () => controller.abort();
  }, [projectId,kind,revision,scope]);
  const changeScope=(next:typeof scope)=>{
    if(next===scope||attaching)return;
    setPreviewId('');
    if(next==='project'){
      retainVisible(assets);
      setShared([]);
    }
    setScope(next);
  };
  const chooseUrls=async(urls:string[])=>{
    if(attaching||!projectId)return;
    const masters=shared.filter(a=>urls.includes(a.url));
    if(!masters.length){if(multiple)onChooseMany?.(urls);else onChoose(urls[0]);return;}
    setAttaching(true);setError('');
    try {
      const res=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/assets/attach-shared',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetIds:masters.map(a=>a.id)})});
      const next=await res.json();
      if(!res.ok)throw new Error(next.error||'Unable to attach shared media');
      const mapping=new Map<string,string|undefined>(masters.map(a=>[a.url,next.assets.find((v:ProductionAsset)=>v.id===next.attached[a.id])?.url] as [string,string|undefined]));
      const chosen=urls.map(url=>mapping.has(url)?mapping.get(url):url);
      if(chosen.some(v=>!v))throw new Error('Attached media could not be resolved');
      notifyLibraryChanged(projectId);
      if(!dialog.current?.open)return;
      if(multiple)onChooseMany?.(chosen as string[]);else onChoose(chosen[0]!);
    }catch(error:any){setError(error.message);}finally{setAttaching(false);}
  };
  const choices=React.useMemo(()=>sortAssets((scope==='project'?assets:[...assets,...shared]).filter(
    asset=>(media==='all'||asset.kind===media)&&matchesAsset(asset,search)),sort),[scope,assets,shared,media,search,sort]);
  const preview=choices.find(a=>a.id===previewId);
  const origin=(asset:ProductionAsset)=>'originProjectName' in asset?String(asset.originProjectName):ui('This project');
  const frame=(asset:ProductionAsset)=>kind==='image'&&asset.kind==='video';
  const blocked=(asset:ProductionAsset)=>attaching||multiple&&excludedUrls.includes(asset.url);
  const closePreview=()=>{
    setPreviewId('');
    lastPreview.current?.focus({preventScroll:true});
  };
  const choose=(asset:ProductionAsset,time=0)=>{
    if(blocked(asset))return;
    if(kind==='timeline'){onChoose(asset.url,asset);return;}
    if(frame(asset)){
      setPreviewId('');setReady(false);setSeeking(false);setTime(time);setDuration(0);setError('');
      setClip({id:asset.id,url:asset.url,time});
    }else if(multiple){
      toggle(asset.url,asset);
    }else void chooseUrls([asset.url]);
  };
  const actionText=(asset:ProductionAsset)=>kind==='timeline'?'Add to timeline':frame(asset)?'Pick a video frame':multiple?
    excludedUrls.includes(asset.url)?'Already added':selected.includes(asset.url)?'Selected #'+(selected.indexOf(asset.url)+1):'Select':'Use '+asset.kind;
  useEffect(()=>{if(grid.current)grid.current.scrollTop=0;},[sort,scope,media,search,choices[0]?.id]);
  const segment=(pressed:boolean)=>'min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium '+(pressed?'border-violet-400/60 bg-violet-500/20 text-violet-100':'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800');

  const seek = (next: number) => {
    if (!video.current) return;
    video.current.pause();
    video.current.currentTime = Math.max(0, Math.min(next, lastFrameTime(duration)));
  };
  const capture = () => {
    const source = video.current;
    if (!clip || !source || source.seeking || source.readyState < 2) return;
    source.pause();
    try {
      const canvas = document.createElement('canvas');
      canvas.width = source.videoWidth; canvas.height = source.videoHeight;
      const context = canvas.getContext('2d');
      if (!context || !canvas.width || !canvas.height) throw new Error('This video frame is not ready. Try another position.');
      context.drawImage(source, 0, 0);
      const url=canvas.toDataURL('image/png');
      if(multiple){toggle(url,clip);setClip(undefined);}else onChoose(url);
    } catch {setError(ui('Unable to read this frame. For remote videos, download and import the clip into Library first.'));}
  };
  return <dialog ref={dialog} className="fixed inset-0 m-auto flex h-[92dvh] w-[96vw] max-w-[1380px] flex-col overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-950 p-3 text-neutral-100 shadow-2xl backdrop:bg-black/80 sm:p-5" aria-modal="true" aria-label={title} onCancel={e => {e.preventDefault(); onClose();}}>
    <div className="mb-3 flex shrink-0 items-center justify-between gap-3"><h2 className="min-w-0 truncate font-semibold" title={title}>{title}</h2><button autoFocus className={button} onClick={onClose}>{ui('Cancel')}</button></div>
    {error && <p role="alert" className="mb-3 text-sm text-red-300">{ui(error)}</p>}
    {clip ? <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-2"><button className={button} onClick={() => {setClip(undefined); setError('');}}>{ui('← Library')}</button><span className="text-xs text-neutral-400">{ui('Pause at the frame you want, then use it below.')}</span></div>
      <video key={clip.url} ref={video} src={clip.url} crossOrigin="anonymous" controls playsInline preload="auto" className="min-h-0 w-full max-h-[62dvh] rounded-lg bg-black object-contain"
        onLoadedMetadata={e => {const v = e.currentTarget; const length = Number.isFinite(v.duration) ? v.duration : 0; setDuration(length); if (clip.time > 0) v.currentTime = Math.min(clip.time, lastFrameTime(length));}}
        onLoadedData={() => setReady(true)} onSeeking={() => setSeeking(true)} onSeeked={() => {setSeeking(false); setReady(true);}}
        onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onError={() => {setReady(false); setError(ui('Unable to load this video. Try an imported local clip.'));}}/>
      <div className="flex items-center gap-3"><input aria-label={ui('Frame time')} type="range" min={0} max={lastFrameTime(duration)} step={0.001} value={Math.min(time, lastFrameTime(duration))} onChange={e => seek(Number(e.target.value))} className="min-w-0 flex-1 accent-violet-500"/><span className="text-xs tabular-nums">{time.toFixed(3)} / {duration.toFixed(3)}{ui('s')}</span></div>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={!ready} onClick={() => seek(0)}>{ui('Start of clip')}</button><button className={button} disabled={!ready} onClick={() => seek(lastFrameTime(duration))}>{ui('End of clip')}</button><button className={`${button} ml-auto border-violet-500 text-violet-200`} disabled={!ready || seeking} onClick={capture}>{ui('Use this frame')}</button></div>
    </div> : <>
      <div className="mb-3 flex max-h-[40dvh] shrink-0 flex-wrap items-center gap-2 overflow-y-auto">
        <div role="group" aria-label={ui('Source library scope')} className="flex gap-1">
          <button type="button" disabled={attaching} aria-pressed={scope==='project'} className={segment(scope==='project')} onClick={()=>changeScope('project')}>{ui('This project')}</button>
          <button type="button" disabled={attaching} aria-pressed={scope==='all'} className={segment(scope==='all')} onClick={()=>changeScope('all')}>{ui('All projects')}</button>
        </div>
        {(kind==='image'||kind==='timeline')&&<div role="group" aria-label={ui('Source media type')} className="flex flex-wrap gap-1 sm:ml-2">
          {(['all','image','video','audio'] as const).filter(type=>type!=='audio'||kind==='timeline').map(type=><button key={type} type="button" aria-pressed={type===media} className={segment(type===media)}
            onClick={()=>setMedia(type)}>{type==='all'?ui('All media'):type==='video'?ui('Videos'):type==='audio'?ui('Audio'):ui('Images')}</button>)}
        </div>}
        <div className="relative min-w-[min(100%,220px)] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-3 text-neutral-400"/>
          <input type="search" aria-label={ui('Search source library')} placeholder={ui('Name, prompt, file, tag or project…')} value={search} onChange={e=>setSearch(e.target.value)}
            className="h-10 w-full rounded-lg border border-neutral-700 bg-neutral-900 py-2 pl-9 pr-2 text-sm"/>
        </div>
        <select aria-label={ui('Sort source library')} value={sort} onChange={e=>setSort(e.target.value as typeof sort)} className={button}>
          <option value="newest">{ui('Newest first')}</option><option value="oldest">{ui('Oldest first')}</option><option value="filename">{ui('Filename A–Z')}</option>
        </select>
      </div>
      <div className="mb-2 flex shrink-0 gap-3 text-xs text-neutral-400">
        <span className="shrink-0 tabular-nums" role="status">{choices.length} {ui('results')}</span>
        <span className="hidden sm:inline">{ui('Click a preview to compare details')}{kind==='image'?' ' + ui('or pick a frame from video.'):'.'}</span>
      </div>
      <div ref={grid} className="studio-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
        {loading?<p>{ui('Loading library…')}</p>:<div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,310px),1fr))] gap-4">
          {choices.map(asset=>{
            const picked=multiple&&selected.includes(asset.url);
            return <article key={asset.id} className={'min-w-0 overflow-hidden rounded-xl border bg-neutral-900 '+(picked?'border-violet-400 ring-1 ring-violet-400/40':'border-neutral-800 hover:border-neutral-600')}>
              <button type="button" aria-label={ui('Preview') + ' '+asset.name} className="group relative block w-full text-left" onClick={e=>{lastPreview.current=e.currentTarget;setPreviewId(asset.id);}}>
                <MediaThumbnail url={asset.url} type={asset.kind} duration={asset.metadata?.duration} alt={asset.name} className="aspect-video w-full [&_img]:object-contain [&_video]:object-contain"/>
                <span className="absolute left-2 top-2 rounded-md bg-black/80 px-2 py-1 text-[11px] font-medium capitalize text-white">{asset.kind}</span>
                <span className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-black/75 px-2 py-1 text-xs text-white group-hover:bg-violet-700"><Maximize2 size={12}/> {ui('Preview')}</span>
              </button>
              <div className="space-y-2 p-3">
                <p className="truncate text-sm font-medium" title={asset.name+' · '+assetFilename(asset)}>{asset.name}</p>
                <p className="truncate text-xs tabular-nums text-neutral-400" title={origin(asset)}>{uiDate(asset.createdAt)} · {origin(asset)}</p>
                <button type="button" disabled={blocked(asset)} aria-pressed={multiple&&!frame(asset)?picked:undefined}
                  aria-label={kind==='timeline'?ui('Add to timeline ·') + ' '+asset.name:(frame(asset)?ui('Pick frame from'):ui('Use') + ' '+asset.kind)+' '+asset.name}
                  onClick={()=>choose(asset)}
                  className={'w-full rounded-lg py-2 text-sm font-medium disabled:opacity-40 '+(picked?'bg-violet-600 text-white':'bg-violet-500/15 text-violet-200 hover:bg-violet-500/25')}>
                  {actionText(asset)}
                </button>
              </div>
            </article>;
          })}
        </div>}
        {!loading&&!choices.length&&<p className="rounded-xl border border-dashed border-neutral-700 p-6 text-center text-sm text-neutral-400">
          {search||media!=='all'?ui('No matching media. Try another filter or search.'):ui('No compatible media here. Import files in Library or upload them in the input slot.')}
          {(search||media!=='all')&&<button type="button" className="ml-2 text-violet-300 underline" onClick={()=>{setSearch('');setMedia('all');}}>{ui('Clear filters')}</button>}
        </p>}
      </div>
      {preview&&<AssetPreviewModal projectId={projectId||undefined} asset={preview} assets={choices} busy={attaching} error={error} originLabel={origin(preview)}
        onSelectAsset={asset=>setPreviewId(asset.id)} onClose={closePreview}
        onUseVideoFrame={frame(preview)?(_,time)=>choose(preview,time):undefined}
        renderActions={({videoEl})=> <button type="button" className={button+' border-violet-400 bg-violet-600'} disabled={blocked(preview)}
          onClick={()=>choose(preview,videoEl?.currentTime||0)}>{actionText(preview)}</button>}/>}
    </>}
    {multiple && <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2 border-t border-neutral-800 pt-3">
      <span className="text-sm text-neutral-300">{selected.length} {ui('selected')}{Number.isFinite(maxSelection)?' / '+maxSelection+' ' + ui('available'):''}</span>
      <button className={button} onClick={()=>setSelection([])} disabled={!selected.length}>{ui('Clear selection')}</button>
      <button className={button+' ml-auto border-violet-500 text-violet-200'} disabled={!selected.length||attaching||loading} onClick={()=>void chooseUrls(selected)}>{ui('Add')} {selected.length} {ui('selected')}</button>
    </div>}
  </dialog>;
}

export function ImageDestinationDialog({url, models, selectedModel, initialRole = 'first', onChoose, onClose}: {
  initialRole?: ImageInputRole;
  url: string; models: AIModel[]; selectedModel: AIModel;
  onChoose: (model: AIModel, role: ImageInputRole) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [role, setRole] = useState<ImageInputRole>(initialRole);
  const [modelKey, setModelKey] = useState(`${selectedModel.category}:${selectedModel.id}`);
  useEffect(() => {dialog.current?.showModal();}, []);
  const candidates = models.filter(m => !resolveModel(m)?.unavailableReason && imageDestination(m, role));
  const model = candidates.find(m => `${m.category}:${m.id}` === modelKey) || candidates[0];
  return <dialog ref={dialog} className={dialogStyle + ' studio-destination'} aria-label={ui('Send image to model')}
    onCancel={e => {e.preventDefault(); onClose();}}>
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="font-semibold">{ui('Send image to model')}</h2>
      <button type="button" autoFocus data-tip="" aria-label={ui('Cancel')} className="rounded-lg p-2 hover:bg-neutral-800" onClick={onClose}><X size={17}/></button>
    </div>
    <img src={url} alt={ui('Selected source frame')} className="mb-4 max-h-[35dvh] min-h-20 w-full rounded-lg object-contain"/>
    <div className="flex flex-wrap gap-2" role="group" aria-label={ui('Image destination')}>
      {(Object.keys(IMAGE_INPUT_LABELS) as ImageInputRole[]).map(value => <button type="button" key={value}
        className="flex-1 rounded-lg border border-neutral-700 px-2 py-2 text-sm whitespace-nowrap"
        data-destination={value} aria-pressed={role === value}
        onClick={() => {if (model) setModelKey(`${model.category}:${model.id}`); setRole(value);}}>
        {ui(IMAGE_INPUT_LABELS[value])}
      </button>)}
    </div>
    <label className="mt-4 text-xs text-neutral-400">{ui('Destination model')}
      <select aria-label={ui('Destination model')} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 p-2 text-sm text-neutral-100"
        disabled={!model} value={model ? `${model.category}:${model.id}` : ''} onChange={e => setModelKey(e.target.value)}>
        {!model && <option value="">{ui('No compatible model enabled')}</option>}
        {candidates.map(m => <option key={`${m.category}:${m.id}`} value={`${m.category}:${m.id}`}>{m.name} · {m.provider}</option>)}
      </select>
    </label>
    <button type="button" data-testid="use-source-image" className="mt-4 rounded-lg bg-violet-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40"
      data-tip={ui('Generation starts only when you press Generate.')} disabled={!model} onClick={() => model && onChoose(model, role)}>
      {ui('Use image')}
    </button>
  </dialog>;
}
