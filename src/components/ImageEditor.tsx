import {createLocalId} from '../lib/localId';
import {useWorkspaceText} from '../models/workspaceDraft';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import React,{useEffect,useRef,useState} from 'react';
import {MediaSourcePicker} from './MediaSourcePicker';
import {useModelManager,modelIsEnabled} from '../models/modelManager';
import {MODEL_REGISTRY,estimateCost} from '../models/registry';
import type {GenerationLog} from '../types';
import {editMethods,methodLabel,makeCanvas,paintSelection,selectionBounds,maskPng,boxPayload,exactBoxes,coordinateTags,coordinateEditPrompt,selectionTools,editInput,editAspect,sameImageAspect,compositeSelection,type EditMethod,type Point,type Stroke} from '../models/localImageEdit';

const button='rounded-lg border border-neutral-700 px-3 py-2 text-xs hover:bg-neutral-800 disabled:opacity-40';
const input='rounded-lg border border-neutral-700 bg-neutral-950 p-2 text-sm';
const models=MODEL_REGISTRY.filter(m=>!m.unavailableReason&&editMethods(m).length);
const load=(url:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('Cannot read image. Import it into Library or choose a local file.'));i.src=url;});
const fileUrl=(f:File)=>new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(r.error);r.readAsDataURL(f);});
function download(url:string,name:string){const a=document.createElement('a');a.href=url;a.download=name;a.click();}
type Segment={index:number;maskUrl:string;name?:string};
function parseSegments(raw:string):Segment[]{try{let v=JSON.parse(raw);if(typeof v==='string')v=JSON.parse(v);const a=v.resultObject?.segments||v.segments||v.data?.resultObject?.segments||[];return a.filter((x:any)=>Number.isInteger(x.index)&&typeof x.maskUrl==='string'&&/^https?:\/\//.test(x.maskUrl));}catch{return [];}}
export function ImageEditor({projectId,logs,onGenerate,isSubmitting,initialSource,preserveDraft=false}:{preserveDraft?:boolean;projectId:string;logs:GenerationLog[];onGenerate:(p:string,i?:string,v?:string,params?:Record<string,any>)=>Promise<void>;isSubmitting:boolean;initialSource?:string|null}){
 const {disabledIds}=useModelManager();
 const [characterRef,setCharacterRef]=useState<string|null>(null);
 const [source,setSource]=useState<string|null>(null),[dims,setDims]=useState({w:0,h:0}),[modelId,setModelId]=useState((models.find(m=>m.id==='qwen2-1/image-to-image'&&modelIsEnabled(m,disabledIds))||models.find(m=>modelIsEnabled(m,disabledIds))||models[0]).logicalId);
 const model=models.find(m=>m.logicalId===modelId)!;
 const methods=editMethods(model);
 const modelEnabled=modelIsEnabled(model,disabledIds);
 const segmentMapEnabled=MODEL_REGISTRY.some(m=>m.id==='grok-imagine-image-2-0/segment-map'&&modelIsEnabled(m,disabledIds));
 const [method,setMethod]=useState<EditMethod>(methods[0]),[resolution,setResolution]=useState(String(model.params?.find(p=>p.key==='resolution'||p.key==='size')?.defaultValue||'1K'));
 const [tool,setTool]=useState<Stroke['tool']>(selectionTools(method)[0]||'brush'),[size,setSize]=useState(64),[zoom,setZoom]=useState(1);
 const [prompt,setPrompt]=useWorkspaceText(preserveDraft?projectId:null,'image-editor');
 const [strokes,setStrokes]=useState<Stroke[]>([]),[redo,setRedo]=useState<Stroke[]>([]),[draft,setDraft]=useState<Stroke|null>(null);
 const [library,setLibrary]=useState<'source'|'character'|false>(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[requestId,setRequestId]=useState(''),[mapId,setMapId]=useState('');
 const [selectedSegments,setSelectedSegments]=useState<number[]>([]),[compare,setCompare]=useState(false),[composite,setComposite]=useState<string|null>(null);
 const canvas=useRef<HTMLCanvasElement>(null),viewport=useRef<HTMLDivElement>(null),baseImage=useRef<HTMLImageElement|null>(null),active=useRef<Stroke|null>(null),loadToken=useRef(0),submitted=useRef<Stroke[]>([]),submittedMethod=useRef<EditMethod>('white-mask');
 const [viewWidth,setViewWidth]=useState(720);
 const [resultDims,setResultDims]=useState<{w:number;h:number}|null>(null);
 const [allowCoordinates,setAllowCoordinates]=useState(false);
 const [selectionNotice,setSelectionNotice]=useState('');
 const job=logs.find(l=>l.id===requestId),mapJob=logs.find(l=>l.id===mapId);
 const pending=busy||job?.status==='generating'||mapJob?.status==='generating';
 const result=job?.status==='success'?job.mediaUrl:undefined;
 const segments=mapJob?.status==='success'?parseSegments(mapJob.textResult||''):[];
 const resolutionOptions=model.params?.find(p=>p.key==='resolution'||p.key==='size')?.options||[];
 const aspect=editAspect(model,method,dims);
 const tools=selectionTools(method);
 const boxMode=method==='box'||method==='coordinates';
 let tags='';if(method==='coordinates'&&strokes.length&&dims.w){try{tags=coordinateTags(exactBoxes(strokes,dims),dims);}catch{/* Invalid selections cannot submit. */}}
 const aspectMismatch=!!resultDims&&!sameImageAspect(dims,resultDims);
 useEffect(()=>{setResultDims(null);if(!result)return;let live=true;void load(result).then(i=>{if(live)setResultDims({w:i.naturalWidth,h:i.naturalHeight});}).catch(()=>{});return()=>{live=false;};},[result]);
 useEffect(()=>{const e=viewport.current;if(!e)return;const obs=new ResizeObserver(()=>setViewWidth(e.clientWidth));obs.observe(e);return()=>obs.disconnect();},[]);
 useEffect(()=>{if(initialSource)void open(initialSource);},[initialSource]);
 useEffect(()=>{if(canvas.current&&dims.w)paintSelection(canvas.current,draft?[...strokes,draft]:strokes);},[dims,strokes,draft]);
 function chooseMethod(next:EditMethod){
  setMethod(next);setAllowCoordinates(false);setError('');setSelectionNotice('');
  const allowed=selectionTools(next);
  if(allowed.length&&!allowed.includes(tool))setTool(allowed[0]);
  if(strokes.some(s=>!allowed.includes(s.tool))||(next==='box'&&strokes.length>2)){
   setStrokes([]);setRedo([]);setDraft(null);active.current=null;setSelectionNotice('Previous selection is incompatible with this model. Draw a new selection.');
  }else setRedo([]);
 }
 function chooseModel(id:string){const m=models.find(x=>x.logicalId===id)!;setModelId(id);chooseMethod(editMethods(m)[0]);const p=m.params?.find(x=>x.key==='resolution'||x.key==='size');setResolution(String(p?.defaultValue||'1K'));}

 async function open(url:string){const token=++loadToken.current;setError('');try{const image=await load(url);if(token!==loadToken.current)return;if(image.naturalWidth*image.naturalHeight>34000000)throw new Error('Image exceeds 34 megapixels. Resize before editing.');baseImage.current=image;setAllowCoordinates(false);setSelectionNotice('');setSource(url);setCharacterRef(null);setDims({w:image.naturalWidth,h:image.naturalHeight});setStrokes([]);setRedo([]);setDraft(null);active.current=null;setRequestId('');setMapId('');setSelectedSegments([]);setComposite(null);setCompare(false);setZoom(1);}catch(e:any){setError(e.message);}}
 async function read(f?:File){if(!f)return;try{if(!f.type.startsWith('image/'))throw new Error('Choose an image file.');await open(await fileUrl(f));}catch(e:any){setError(e.message);}}
 const point=(e:React.PointerEvent<HTMLCanvasElement>):Point=>{const r=e.currentTarget.getBoundingClientRect();return {x:Math.max(0,Math.min(dims.w,(e.clientX-r.left)*dims.w/r.width)),y:Math.max(0,Math.min(dims.h,(e.clientY-r.top)*dims.h/r.height))};};
 function down(e:React.PointerEvent<HTMLCanvasElement>){if(pending||compare||!tools.includes(tool)||e.button!==0)return;if(method==='box'&&strokes.length>=2){setError('Wan supports up to two boxes. Undo or clear a box first.');return;}setError('');setSelectionNotice('');e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);const s:Stroke={tool,points:[point(e)],size};active.current=s;setDraft(s);}
 function move(e:React.PointerEvent<HTMLCanvasElement>){const s=active.current;if(!s)return;const p=point(e);const next={...s,points:s.tool==='rectangle'?[s.points[0],p]:[...s.points,p]};active.current=next;setDraft(next);}
 function up(e:React.PointerEvent<HTMLCanvasElement>){if(!active.current)return;move(e);const s=active.current;active.current=null;setDraft(null);if(s){if(s.tool==='rectangle'&&(Math.abs(s.points[0].x-s.points.at(-1)!.x)<1||Math.abs(s.points[0].y-s.points.at(-1)!.y)<1))return;setStrokes(old=>[...old,s]);setRedo([]);}}
 function undo(){if(!strokes.length)return;setRedo(r=>[...r,strokes.at(-1)!]);setStrokes(s=>s.slice(0,-1));}
 function redoOne(){if(!redo.length)return;setStrokes(s=>[...s,redo.at(-1)!]);setRedo(r=>r.slice(0,-1));}
 function selection(){return paintSelection(makeCanvas(dims.w,dims.h),strokes);}
 async function segmentMap(){if(!segmentMapEnabled||!source||pending||isSubmitting)return;setBusy(true);setError('');const id=createLocalId();setMapId(id);setSelectedSegments([]);try{const m=MODEL_REGISTRY.find(m=>m.id==='grok-imagine-image-2-0/segment-map')!;await onGenerate('',undefined,undefined,{__studioModel:m.logicalId,__layerRequestId:id,__policy:'manual',__provider:'kie',image_url:source});}catch(e:any){setMapId('');setError(e.message);}finally{setBusy(false);}}
 async function generate(){if(!modelEnabled||!source||!prompt.trim()||pending||isSubmitting||aspect.unsupported||(method==='coordinates'&&(!allowCoordinates||!tags)))return;setBusy(true);setError('');setComposite(null);setCompare(false);try{
  let params:Record<string,any>,instruction=prompt.trim();
  if(method==='segments'){if(!mapJob?.providerTaskId||!selectedSegments.length)throw new Error('Analyze objects and select one or more segments first.');params={task_id:mapJob.providerTaskId,mask_indexs:selectedSegments};}
  else {
   let encoded:string|ReturnType<typeof boxPayload>;
   if(boxMode){
    encoded=exactBoxes(strokes,dims,method==='box'?2:Infinity);
    if(method==='coordinates')instruction=coordinateEditPrompt(instruction,encoded,dims);
   }else{
    const selected=selection();
    if(!selectionBounds(selected))throw new Error('Paint or select a region before generating.');
    if(method==='white-mask'||method==='black-mask')encoded=maskPng(selected,method==='white-mask');
    else {encoded=selected.toDataURL('image/png');instruction+=' Edit the marked region only; do not render the marking.';}
   }
   if(method==='box'&&(dims.w<240||dims.h<240))throw new Error('Wan requires both source dimensions to be at least 240 px.');
   params=editInput(model,method,source,encoded,resolution,dims);
   if(model.id==='ideogram/character-edit')params.reference_image_urls=[characterRef||source];
  }
  const id=createLocalId();submitted.current=strokes;submittedMethod.current=method;setRequestId(id);
  await onGenerate(instruction,undefined,undefined,{...params,__studioModel:model.logicalId,__layerRequestId:id,__policy:'manual',__provider:'kie',__workflow:'image-edit'});
 }catch(e:any){setError(e.message);setRequestId('');}finally{setBusy(false);}}
 async function preserve(){if(!result||!baseImage.current)return;try{const image=await load(result);const c=paintSelection(makeCanvas(dims.w,dims.h),submitted.current);setComposite(compositeSelection(baseImage.current,image,c));setCompare(true);}catch(e:any){setError(e.message);}}
 const cost=estimateCost(model,'kie',{...Object.fromEntries((model.params||[]).map(p=>[p.key,p.defaultValue])),resolution,size:resolution,n:1,[model.imageInputKey||'image_urls']:[source]});
 const preview=composite||result;
 return <section className="flex h-full min-h-0 flex-col bg-neutral-950" onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!pending)void read(e.dataTransfer.files[0]);}}>
  <header className="flex flex-wrap items-center gap-2 border-b border-neutral-800 p-3"><h1 className="mr-3 text-lg font-semibold">Image Editor</h1>
   <label className={button+' cursor-pointer'}>Open from Finder<input type="file" aria-label="Open image from Finder" accept="image/*" className="sr-only" disabled={!!pending} onChange={e=>{const f=e.target.files?.[0];e.target.value='';void read(f);}}/></label>
   <button className={button} disabled={!!pending} onClick={()=>setLibrary('source')}>Browse Library</button>
   <select aria-label="Edit model" className={input} value={modelId} disabled={!!pending} onChange={e=>chooseModel(e.target.value)}>{!modelEnabled&&<option value={modelId} disabled>{model.name} (disabled)</option>}{models.filter(m=>modelIsEnabled(m,disabledIds)).map(m=><option key={m.logicalId} value={m.logicalId}>{m.name} · {methodLabel[editMethods(m)[0]]}</option>)}</select>
   {methods.length>1&&<select aria-label="Edit method" value={method} className={input} disabled={!!pending} onChange={e=>chooseMethod(e.target.value as EditMethod)}>{methods.map(m=><option key={m} value={m}>{methodLabel[m]}</option>)}</select>}
   <span className="text-xs text-neutral-400">{dims.w?dims.w+' × '+dims.h+' px':'Open an image'}</span>
  </header>
  <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
   <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="flex flex-wrap gap-2 p-2 border-b border-neutral-800">
    {tools.map(t=><button key={t} className={button+(tool===t?' border-violet-400 text-violet-200':'')} aria-pressed={tool===t} disabled={!!pending||method==='segments'} onClick={()=>{setTool(t);setCompare(false);}}>{t==='rectangle'?'Box':t[0].toUpperCase()+t.slice(1)}</button>)}
    {tools.includes('brush')&&<label className="flex items-center gap-2 text-xs">Brush {size}px<input aria-label="Brush size" type="range" min="4" max="400" value={size} onChange={e=>setSize(Number(e.target.value))}/></label>}
    <button className={button} disabled={!strokes.length||!!pending} onClick={undo}>Undo</button><button className={button} disabled={!redo.length||!!pending} onClick={redoOne}>Redo</button><button className={button} disabled={!!pending||!strokes.length} onClick={()=>{setStrokes([]);setRedo([]);}}>Clear selection</button>
    <label className="flex items-center gap-1 text-xs">Zoom <input aria-label="Zoom" type="range" min="0.5" max="3" step=".1" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
    <button className={button} onClick={()=>setZoom(1)}>Fit width</button>
    </div>
    <div ref={viewport} className="flex-1 overflow-auto p-3 bg-neutral-900">
      {source?<div className="relative mx-auto" style={{width:Math.max(1,Math.min(dims.w,viewWidth-32)*zoom),aspectRatio:dims.w+'/'+dims.h}}>
       <img src={compare&&preview?preview:source} alt={compare?'Edited result':'Original source'} draggable={false} className="absolute inset-0 h-full w-full object-contain"/>
       <canvas aria-label="Selection canvas" ref={canvas} width={dims.w} height={dims.h} className="absolute inset-0 h-full w-full cursor-crosshair touch-none" style={{opacity:compare||method==='segments'?0:.45,pointerEvents:compare||method==='segments'?'none':'auto'}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{active.current=null;setDraft(null);}}/>
      </div>:<div className="grid h-full min-h-48 place-items-center text-sm text-neutral-400">Drop an image here or browse your Library</div>}
    </div>
   </div>
   <aside className="w-full shrink-0 overflow-y-auto border-l border-neutral-800 p-3 lg:w-80 space-y-3">
    <p className="text-sm font-medium text-violet-200">{methodLabel[method]}</p>
    <p className="text-xs text-neutral-400">{method==='box'?'Wan receives up to two exact pixel rectangles. Draw a box, not a brush mask.':method==='coordinates'?'Draw rectangular regions. Seedream receives the original image and normalized coordinate tags (0–999), not a mask.':method==='segments'?'Analyze objects, then select the segment thumbnails.':'Paint the area to change. The adapter exports the appropriate original-size PNG.'}</p>
    {method==='segments'&&<><button className={button} disabled={!segmentMapEnabled||!source||!!pending||isSubmitting} onClick={()=>void segmentMap()}>Analyze objects</button>{mapJob?.status==='failed'&&<p className="text-xs text-red-300">{mapJob.error}</p>}{mapJob?.status==='success'&&!segments.length&&<p className="text-xs text-amber-300">No readable segments returned. See Activity for the provider result.</p>}<div className="grid grid-cols-3 gap-2">{segments.map(s=><button key={s.index} aria-pressed={selectedSegments.includes(s.index)} className={button+(selectedSegments.includes(s.index)?' border-violet-400':'')} disabled={!!pending} onClick={()=>setSelectedSegments(old=>old.includes(s.index)?old.filter(v=>v!==s.index):[...old,s.index])}><img src={s.maskUrl} className="aspect-square w-full object-contain" alt={'Segment '+s.index}/>{s.name||s.index}</button>)}</div></>}
    {model.id==='ideogram/character-edit'&&<div className="space-y-2 rounded-lg border border-neutral-700 p-2 text-xs"><p>Character reference: {characterRef?'custom':'source image (default)'}</p>{characterRef&&<img src={characterRef} alt="Character reference" className="h-16 object-contain"/>}<div className="flex flex-wrap gap-2"><button className={button} disabled={!!pending} onClick={()=>setLibrary('character')}>Choose reference</button><label className={button+' cursor-pointer'}>Finder<input aria-label="Character reference file" type="file" accept="image/*" className="sr-only" disabled={!!pending} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void fileUrl(f).then(setCharacterRef).catch(x=>setError(String(x)));}}/></label>{characterRef&&<button className={button} onClick={()=>setCharacterRef(null)}>Use source</button>}</div></div>}
    <label className="block text-xs">Edit prompt<textarea aria-label="Edit prompt" className={input+' mt-1 w-full'} rows={4} placeholder="What should change in the selected region?" value={prompt} onChange={e=>setPrompt(e.target.value)}/></label>
    {!!resolutionOptions.length&&<label className="flex items-center gap-2 text-xs">Resolution<select aria-label="Edit resolution" className={input} value={resolution} onChange={e=>setResolution(e.target.value)}>{resolutionOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
    {source&&<div className="rounded-lg border border-neutral-700 p-2 text-xs space-y-1" aria-label="Output aspect ratio"><p>Source: {dims.w} × {dims.h} px</p><p className={aspect.unsupported?'text-amber-300':'text-neutral-300'}>Output ratio: {aspect.label}</p>{aspect.unsupported&&<p className="text-amber-300">Generation blocked to avoid silently cropping or changing the source proportions.</p>}</div>}
    {method==='coordinates'&&<><p className="text-xs text-neutral-400 break-all" aria-label="Selection coordinates">{tags||'Draw a box to see the coordinates.'}</p><div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 p-2 text-xs text-amber-200"><ToggleSwitch label="Accept coordinate editing limitations" checked={allowCoordinates} onChange={setAllowCoordinates} disabled={!!pending}/><span className="flex-1 min-w-32">Coordinate editing is documented by ByteDance but not live-verified via Kie. Results may vary; charges apply.</span></div></>}
    <p className="text-xs text-neutral-400">{cost.credits==null?'Price varies; check provider billing.': 'Estimated '+cost.credits+' credits'}</p>
    {!modelEnabled&&<p className="text-xs text-amber-300">This model is disabled. Choose another model or enable it in Settings → Model Manager.</p>}
    {selectionNotice&&<p className="text-xs text-amber-300">{selectionNotice}</p>}
    {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
    <button className="w-full rounded-lg bg-violet-600 px-4 py-3 text-sm disabled:opacity-40" disabled={!modelEnabled||!source||!prompt.trim()||!!pending||isSubmitting||aspect.unsupported||(method==='coordinates'&&(!allowCoordinates||!tags))||!(method==='segments'?selectedSegments.length:strokes.length)} onClick={()=>void generate()}>{pending?'Processing…':'Generate selected edit'}</button>
    {job?.status==='failed'&&<p role="alert" className="text-sm text-red-300">{job.error}</p>}
    {source&&strokes.length>0&&!boxMode&&method!=='segments'&&<button className={button} disabled={!!pending} onClick={()=>download(maskPng(selection(),method!=='black-mask'),'selection-mask.png')}>Export mask PNG</button>}
    {result&&<div className="space-y-2 border-t border-neutral-800 pt-3"><img src={preview} alt="Generated candidate" className="max-h-48 w-full object-contain"/>{resultDims&&<p className="text-xs text-neutral-400">Provider output: {resultDims.w} × {resultDims.h} px</p>}{aspectMismatch&&<p role="alert" className="text-xs text-amber-300">The provider returned a different aspect ratio. Local compositing is disabled; the raw result is available without stretching.</p>}<div className="flex flex-wrap gap-2">
    <button className={button} onClick={()=>setCompare(v=>!v)}>{compare?'Show original':'Show result'}</button>
    {submittedMethod.current!=='segments'&&<button className={button} disabled={aspectMismatch||!resultDims} onClick={()=>void preserve()}>Preserve outside selection</button>}
    <button className={button} onClick={()=>void open(preview!)}>Use result as new source</button>
    {composite?<button className={button} onClick={()=>download(composite,'local-edit.png')}>Export composite PNG</button>:<a className={button} href={'/api/download?url='+encodeURIComponent(result)+'&filename=image-edit.png'}>Download result</a>}
    </div></div>}
   </aside>
  </div>
  {library&&<MediaSourcePicker projectId={projectId} title={library==='character'?'Choose character reference':'Choose source image'} kind="image" onClose={()=>setLibrary(false)} onChoose={url=>{if(library==='character')setCharacterRef(url);else void open(url);setLibrary(false);}}/>}
 </section>;
}
