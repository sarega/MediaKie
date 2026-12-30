import {useAgentTools,appendText,adjacent} from './agent/agentBridge';
import {ui} from '../i18n';
import {createLocalId} from '../lib/localId';
import {useWorkspaceText} from '../models/workspaceDraft';
import {ToggleSwitch} from '../ui/ToggleSwitch';
import React, {useEffect,useRef,useState} from 'react';
import {Images, ImagePlus, Redo2, Undo2} from 'lucide-react';
import {MediaSourcePicker} from './MediaSourcePicker';
import {jsonRequest} from '../generation/client';
import {banana3Rates,decompositionModelId} from '../models/december';
import {useModelManager,modelIsEnabled} from '../models/modelManager';
import {MODEL_REGISTRY} from '../models/registry';
import type {GenerationLog} from '../types';
import {applyCandidate,composeDecomposition,drawLayers,moveLayer,newLayer,patchLayer,
  type LayerCandidate,type LayerDocument,type LayerProject,type LayerRequest} from '../models/layers';

const loadImage = (url:string) => new Promise<HTMLImageElement>((resolve,reject) => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('Unable to read image.'));
  image.src = url;
});
const readFile = (file:File) => new Promise<string>((resolve,reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});
const imageMap = async (doc:LayerDocument, cache:Map<string,Promise<HTMLImageElement>>) =>
  new Map<string,CanvasImageSource>(await Promise.all(
    [...new Set(doc.layers.filter(layer => layer.visible).map(layer => layer.url))].map(async url => {
      let image = cache.get(url);
      if (!image) {
        image = loadImage(url).catch(error => {cache.delete(url);throw error;});
        cache.set(url,image);
      }
      return [url,await image] as const;
    })));
const transparent = (image:HTMLImageElement) => {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = Math.min(image.naturalHeight,64);
  const ctx = canvas.getContext('2d',{willReadFrequently:true})!;
  for (let y = 0; y < image.naturalHeight; y += canvas.height) {
    const height = Math.min(canvas.height,image.naturalHeight-y);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,-y);
    const pixels = ctx.getImageData(0,0,canvas.width,height).data;
    for (let offset = 3; offset < pixels.length; offset += 4) if (pixels[offset] < 255) return true;
  }
  return false;
};

const empty:LayerProject = {doc:null,undo:[],redo:[],pending:null,candidate:null};
const writes = new Map<string,Promise<unknown>>();
const button = 'rounded border border-neutral-600 px-3 py-2 text-sm disabled:opacity-40';
const field = 'rounded bg-neutral-800 p-2 text-sm';
const checker = {background:'repeating-conic-gradient(#666 0% 25%, #999 0% 50%) 50% / 20px 20px'};
const layerLabel = (key:string)=>key==='scale'?ui('Scale'):key==='opacity'?ui('Opacity'):key.toUpperCase();
const editable = ['x','y','scale','opacity'] as const;

type Props = {
  key?:string;
  preserveDraft?:boolean;
  projectId: string;
  logs: GenerationLog[];
  onGenerate: (prompt:string,image?:string,video?:string,params?:Record<string,any>) => Promise<void>;
  isSubmitting: boolean;
};

export function LayerEditor({projectId,logs,onGenerate,isSubmitting,preserveDraft=false}:Props) {
  const {disabledIds}=useModelManager();
  const allowed=(id:string)=>MODEL_REGISTRY.some(m=>m.id===id&&m.category==='image-to-image'&&modelIsEnabled(m,disabledIds));
  const [state,setState] = useState<LayerProject>(empty);
  const latest = useRef(empty);
  const [ready,setReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [saveError,setSaveError] = useState('');
  const [selected,setSelected] = useState('');
  const [prompt,setPrompt] = useWorkspaceText(preserveDraft?projectId:null,'layers');
  const [resolution,setResolution] = useState('1K');
  const [library,setLibrary] = useState(false);
  const [zoom,setZoom] = useState(1);
  const [fit,setFit] = useState(1);
  const [compare,setCompare] = useState(false);
  const [preview,setPreview] = useState(false);
  const [edgeZoom,setEdgeZoom] = useState(1);
  const [dragging,setDragging] = useState<{x:number;y:number}|null>(null);
  const decoded = useRef(new Map<string,Promise<HTMLImageElement>>());
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const drag = useRef<{clientX:number;clientY:number;x:number;y:number;scale:number;pan:boolean}|null>(null);
  const endpoint = '/api/projects/'+encodeURIComponent(projectId)+'/layers';
  const {doc,undo,redo,pending,candidate} = state;
  const layer = doc?.layers.find(item => item.id === selected);
  const unit = banana3Rates[resolution];

  function save(next:LayerProject) {
    latest.current = next;
    if (mounted.current) setState(next);
    const task = (writes.get(endpoint) ?? Promise.resolve()).catch(() => {}).then(() => jsonRequest(endpoint,next));
    writes.set(endpoint,task);
    task.then(() => {
      if (mounted.current && latest.current === next) setSaveError('');
    }, error => {
      if (mounted.current && latest.current === next) setSaveError(error.message);
    }).finally(() => {if (writes.get(endpoint) === task) writes.delete(endpoint);});
    return task;
  }

  useEffect(() => {
    mounted.current = true;
    let live = true;
    void (writes.get(endpoint) ?? Promise.resolve()).catch(() => {}).then(() => jsonRequest(endpoint)).then(saved => {
      if (!live) return;
      latest.current = saved || empty;
      setState(latest.current);
      setSelected(latest.current.doc?.layers.at(-1)?.id || '');
      setReady(true);
    }).catch(error => {if (live) setError(error.message);});
    return () => {live = false; mounted.current = false;};
  }, [endpoint]);

  function commit(next:LayerDocument, changes:Partial<LayerProject> = {}) {
    const current = latest.current;
    void save({...current,...changes,doc:next,undo:current.doc ? [...current.undo.slice(-39),current.doc] : [],redo:[]});
  }

  function patch(values:Parameters<typeof patchLayer>[2]) {
    if (doc && layer) commit(patchLayer(doc,layer.id,values));
  }

  async function ingest(url:string) {
    const local = await jsonRequest(endpoint+'/image',{url});
    const image = await loadImage(local.url);
    decoded.current.set(local.url,Promise.resolve(image));
    return {url:local.url as string,format:local.format as string,image,width:image.naturalWidth,height:image.naturalHeight};
  }

  async function open(url:Promise<string>|string) {
    if (busy || pending || (doc && !window.confirm(ui('Replace this composition with a different original?')))) return;
    setError('');
    setBusy(true);
    try {
      const {url:original,width,height} = await ingest(await url);
      if (!mounted.current) return;
      const source = decoded.current.get(original);
      decoded.current.clear();
      if (source) decoded.current.set(original,source);
      const first = newLayer(original,0,width,height);
      await save({...empty,doc:{id:createLocalId(),original,width,height,originalWidth:width,originalHeight:height,layers:[first]}});
      setSelected(first.id);
      setZoom(1);
      setCompare(false);
    } catch (error) {setError(String(error));}
    finally {setBusy(false);}
  }

  const displayed = doc && candidate && preview ? applyCandidate(doc,candidate,false) || doc : doc;
  useEffect(() => {
    if (!displayed || compare) return;
    let live = true;
    const current = canvas.current;
    const rendered = dragging && selected ? patchLayer(displayed,selected,dragging) : displayed;
    imageMap(rendered,decoded.current).then(images => {
      const ctx = current?.getContext('2d');
      if (live && ctx) drawLayers(ctx,rendered,images);
    }).catch(error => {if (live) setError(String(error));});
    return () => {live = false;};
  }, [displayed,compare,dragging,selected]);

  useEffect(() => {
    const element = viewport.current;
    if (!element || !doc) return;
    const observer = new ResizeObserver(() => {
      setFit(Math.min(1,element.clientWidth/(compare?doc.originalWidth:doc.width),
        Math.max(240,window.innerHeight*0.65)/(compare?doc.originalHeight:doc.height)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [doc?.width,doc?.height,doc?.originalWidth,doc?.originalHeight,compare]);

  const result = pending && logs.find(log => log.id === pending.historyId &&
    (!pending.jobId || pending.jobId === log.generationJobId));
  useEffect(() => {
    if (!pending || !result || result.status === 'generating') return;
    const request = pending;
    const log = result;
    let live = true;
    const finish = async () => {
      if (log.status === 'failed') throw new Error(log.error || 'AI task failed.');
      if (!log.generationJobId) throw new Error('Generation job could not be verified.');
      const urls = log.mediaUrls?.length ? log.mediaUrls : log.mediaUrl ? [log.mediaUrl] : [];
      if (!urls.length) throw new Error('The AI task returned no images.');
      const images = await Promise.all(urls.map(ingest));
      if (!live || latest.current.pending?.historyId !== request.historyId) return;
      const current = latest.current.doc;
      if (!current || current.id !== request.documentId) return;
      if (request.kind === 'split') {
        const outcome = composeDecomposition(current,images.map(item => ({...item,transparent:transparent(item.image)})),
          request.unitCredits,log.finalCost?.credits);
        commit(outcome.doc,{pending:null});
        setSelected(outcome.doc.layers.at(-1)?.id || '');
        setError(outcome.warning || '');
      } else {
        const target = request.target!;
        const [{url,image,width,height}] = images;
        await save({...latest.current,pending:null,candidate:{
          documentId:current.id,targetId:target.id,baseLayer:target,url,width,height,
          x:target.x,y:target.y,scale:target.scale,hasTransparency:transparent(image),
          jobId:log.generationJobId,prompt:request.prompt,estimatedCredits:request.unitCredits,
          chargedCredits:log.finalCost?.credits,
        }});
        setPreview(false);
      }
    };
    void finish().catch(error => {if (live) setError(String(error));});
    return () => {live = false;};
  }, [result,pending]);

  async function run(kind:LayerRequest['kind']) {
    if (!ready || busy || !doc || pending || isSubmitting) return;
    if (kind === 'edit' && (!layer || !prompt.trim())) return;
    const model = MODEL_REGISTRY.find(model => model.category === 'image-to-image' &&
      model.id === (kind === 'split'?decompositionModelId:'nano-banana-3'));
    if (!model||!modelIsEnabled(model,disabledIds)) {setError(ui('Enable this AI model in Settings → Model Manager.'));return;}
    const summary = kind === 'split' ? `${unit} credits per returned image, including the background. Total unknown.`
      : `Estimated ${unit} credits to edit ${layer!.name}.`;
    if (!window.confirm(summary+' ' + ui('Submit to Kie?'))) return;
    const instruction = kind === 'edit' ? `${prompt.trim()}\nPreserve the subject and its placement unless the edit explicitly requests a change. Preserve transparency around the subject.` : '';
    const request:LayerRequest = {historyId:createLocalId(),kind,documentId:doc.id,
      target:kind === 'edit' && layer ? {...layer,revisions:[]} : undefined,prompt:instruction,unitCredits:unit};
    setError('');
    setBusy(true);
    try {
      await save({...latest.current,pending:request});
      if (!mounted.current) return;
      await onGenerate(instruction,kind === 'split'?doc.original:layer!.url,undefined,{
        __layerRequestId:request.historyId,__studioModel:model.logicalId,__policy:'manual',__provider:'kie',resolution,
        ...(kind === 'edit' ? {background:'transparent',aspect_ratio:'auto',output_format:'png'} : {}),
        __onJobCreated:(jobId:string) => {
          if (mounted.current && latest.current.pending?.historyId === request.historyId)
            void save({...latest.current,pending:{...request,jobId}});
        },
      });
    } catch (error) {
      if (mounted.current) {
        setError(String(error));
        void save({...latest.current,pending:null});
      }
    } finally {setBusy(false);}
  }

  async function exportPng() {
    if (!doc) return;
    try {
      const output = document.createElement('canvas');
      output.width = doc.width;
      output.height = doc.height;
      drawLayers(output.getContext('2d')!,doc,await imageMap(doc,decoded.current));
      const blob = await new Promise<Blob|null>(resolve => output.toBlob(resolve,'image/png'));
      if (!blob) throw new Error('PNG export failed.');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'layers.png';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    } catch (error) {setError(String(error));}
  }

  const updateCandidate = (values:Partial<LayerCandidate>) => {
    if (candidate) void save({...latest.current,candidate:{...candidate,...values}});
  };
  const allowLocalEdits = ready && !busy && pending?.kind !== 'split';
  const dimensions = {width:(doc ? (compare?doc.originalWidth:doc.width) : 0)*fit*zoom,
    height:(doc ? (compare?doc.originalHeight:doc.height) : 0)*fit*zoom};
  const imageHistory = logs.filter(log => log.type === 'image' && log.status === 'success')
    .flatMap(log => (log.mediaUrls?.length ? log.mediaUrls : log.mediaUrl ? [log.mediaUrl] : [])
      .map((url,index) => ({url,id:log.id+'-'+index,name:log.prompt || log.modelName})));

  const undoLayer=()=>{
    if(doc&&undo.length)void save({...state,doc:undo.at(-1)!,undo:undo.slice(0,-1),redo:[...redo,doc]});
  };
  useAgentTools({
    label:layer?.name,summary:layer?.name,revision:[state,selected,prompt,zoom],blocked:busy,
    actions:doc?{
      zoomFit:()=>{setZoom(1);viewport.current?.scrollTo(0,0);},
      zoomIn:()=>setZoom(z=>Math.min(8,z+.25)),zoomOut:()=>setZoom(z=>Math.max(.25,z-.25)),
      ...(allowLocalEdits&&{
        ...adjacent(doc.layers,selected,setSelected),
        ...(layer&&{appendPrompt:value=>setPrompt(appendText(prompt,value))}),
        ...(undo.length>0&&{undo:undoLayer}),
      }),
    }:{},
  });
  return <div className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
    <div className={!doc?'studio-import':''}>
      <div>
        {!doc && <h1>{ui('Layer Editor')}</h1>}
        <div className="studio-import-actions">
          <label data-tip={ui('Import image')}><ImagePlus size={17}/>{ui('File')}<input className="sr-only" type="file" aria-label={ui('Import image')} accept="image/png,image/jpeg,image/webp"
            disabled={!ready||busy||!!pending} onChange={e => {const file = e.currentTarget.files?.[0]; if (file) void open(readFile(file)); e.currentTarget.value = '';}}/></label>
          <button type="button" disabled={!ready||busy||!!pending} onClick={() => setLibrary(true)}><Images size={17}/>{ui('Project library')}</button>
          {!!imageHistory.length && <select className={field} aria-label={ui('Generated image history')} disabled={!ready||busy||!!pending} value=""
            onChange={e => {const image = imageHistory.find(item => item.id === e.target.value); if (image) void open(image.url);}}>
            <option value="">{ui('Generated image history')}</option>{imageHistory.map(image => <option value={image.id} key={image.id}>{image.name}</option>)}
          </select>}
          {doc && <>
          <label className="text-sm">{ui('AI resolution')} <select className={field} value={resolution} onChange={e => setResolution(e.target.value)}>
            {Object.keys(banana3Rates).map(value => <option key={value}>{value}</option>)}</select></label>
          <button className={button} disabled={!allowed(decompositionModelId)||!doc||busy||!!pending||isSubmitting} title={!allowed(decompositionModelId)?ui('Enable in Settings → Model Manager'):undefined} onClick={() => void run('split')}>{ui('AI Decompose')}</button>
          <button data-tip={ui('Undo')} disabled={!allowLocalEdits||!undo.length} onClick={undoLayer}><Undo2 size={16}/><span className="sr-only">{ui('Undo')}</span></button>
          <button data-tip={ui('Redo')} disabled={!allowLocalEdits||!redo.length} onClick={() => {
            if (doc) void save({...state,doc:redo.at(-1)!,redo:redo.slice(0,-1),undo:[...undo.slice(-39),doc]});
          }}><Redo2 size={16}/><span className="sr-only">{ui('Redo')}</span></button>
          <button className={button} disabled={!doc} onClick={() => void exportPng()}>{ui('Export PNG')}</button>
          </>}
        </div>
        {doc && <p className="mt-2 text-xs text-neutral-400" tabIndex={0}
          data-tip={ui('Decomposition costs')+' '+unit+' '+ui('credits per returned image, including the background. The total depends on the number of layers. A lower AI resolution can reduce detail.')}>
          {ui('{0} credits per layer, including the background',unit)}
        </p>}
        {error && <p role="alert" className="text-red-300">{ui(error)}</p>}
        {saveError && <p role="alert" className="text-red-300">{ui('Project save failed.')} {ui(saveError)} <button className={button} onClick={() => void save(latest.current)}>{ui('Retry save')}</button></p>}
      </div>
    </div>
    {pending && <p className="text-sm">{ui('Tracking AI')} {pending.kind === 'split'?ui('decomposition'):ui('edit')}.
      {(!result || result.status !== 'generating') && <button className={button} disabled={busy} onClick={() => void save({...state,pending:null})}>{ui('Stop tracking')}</button>}
    </p>}
    {doc && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{doc.width} × {doc.height} {ui('canvas ·')} {doc.originalWidth} × {doc.originalHeight} {ui('original')}</span>
          <button className={button} onClick={() => {setZoom(1);viewport.current?.scrollTo(0,0);}}>{ui('Fit')}</button>
          <label className="text-sm">{ui('Zoom')} <input type="range" min=".25" max="8" step=".25" value={zoom} onChange={e => setZoom(Number(e.target.value))}/> {Math.round(zoom*100)}%</label>
          <button className={button} aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare?ui('Show composition'):ui('Show original')}</button>
        </div>
        <div ref={viewport} className="max-h-[65vh] overflow-auto rounded bg-neutral-900"
          aria-description={ui('Drag the selected layer to move it. Hold Shift while dragging to pan.')}
          onPointerDown={e => {
            if (e.button !== 0) return;
            const pan = e.shiftKey || compare || !layer || !allowLocalEdits || preview;
            drag.current = {clientX:e.clientX,clientY:e.clientY,x:pan?e.currentTarget.scrollLeft:layer.x,
              y:pan?e.currentTarget.scrollTop:layer.y,scale:fit*zoom,pan};
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            const start = drag.current;
            if (!start) return;
            const dx = e.clientX-start.clientX,dy = e.clientY-start.clientY;
            if (start.pan) e.currentTarget.scrollTo(start.x-dx,start.y-dy);
            else setDragging({x:Math.round(start.x+dx/start.scale),y:Math.round(start.y+dy/start.scale)});
          }}
          onPointerCancel={() => {drag.current = null;setDragging(null);}}
          onPointerUp={() => {if (dragging) patch(dragging);drag.current = null;setDragging(null);}}>
          {compare ? <img draggable={false} src={doc.original} alt={ui('Original image')} className="max-w-none" style={{...checker,...dimensions}}/>
            : <canvas aria-label={ui('Layer composition')} ref={canvas} width={doc.width} height={doc.height} className="block max-w-none touch-none" style={{...checker,...dimensions}}/>}
        </div>
        {doc.decomposition && <details>
          <summary className="text-sm">{doc.decomposition.urls.length} {ui('decomposition images ·')} {doc.decomposition.urls.length*doc.decomposition.unitCredits} {ui('calculated credits')}
            {doc.decomposition.chargedCredits != null && ' ' + ui('· {0} charged credits', doc.decomposition.chargedCredits)}</summary>
          <div className="flex flex-wrap gap-2 pt-2">{doc.decomposition.urls.map((url,index) =>
            <a href={url} download key={index}><img src={url} alt={ui('Download returned image {0}', index+1)} className="h-20 w-20 object-contain" style={checker}/></a>)}</div>
        </details>}
      </div>
      <aside className="space-y-3">
        {[...doc.layers].reverse().map(item => <div key={item.id} className={`flex items-center gap-2 rounded border p-2 ${selected===item.id?'border-violet-400':'border-neutral-700'}`}>
          <ToggleSwitch label={ui('Show {0}', item.name)} checked={item.visible} disabled={!allowLocalEdits} onChange={visible=>commit(patchLayer(doc,item.id,{visible}))}/>
          <button className="flex-1 truncate text-left" aria-pressed={selected===item.id} onClick={() => setSelected(item.id)}>{item.name || ui('Untitled layer')}</button>
        </div>)}
        {layer && <fieldset className="space-y-2" disabled={!allowLocalEdits}>
          <input aria-label={ui('Layer name')} className={`${field} w-full`} value={layer.name} onChange={e => patch({name:e.target.value})}/>
          {editable.map(key => <label key={key} className="flex items-center justify-between text-sm">{layerLabel(key)}<input type="number" className={`${field} w-24`}
            value={layer[key]} step={key==='scale'||key==='opacity'?.05:1}
            min={key==='scale'?.01:key==='opacity'?0:undefined} max={key==='opacity'?1:undefined}
            onChange={e => {const value = e.target.valueAsNumber;if (Number.isFinite(value) && e.target.validity.valid) patch({[key]:value});}}/></label>)}
          <div className="flex gap-2"><button className={button} onClick={() => commit(moveLayer(doc,layer.id,1))}>{ui('Move up')}</button>
            <button className={button} onClick={() => commit(moveLayer(doc,layer.id,-1))}>{ui('Move down')}</button></div>
          <textarea aria-label={ui('AI edit instructions')} className={`${field} w-full`} placeholder={ui('Describe the change to this layer')} value={prompt} onChange={e => setPrompt(e.target.value)}/>
          <button className={button} disabled={!allowed('nano-banana-3')||!!pending||isSubmitting||!prompt.trim()} title={!allowed('nano-banana-3')?ui('Enable in Settings → Model Manager'):undefined} onClick={() => void run('edit')}>{ui('AI Edit Selected Layer ·')} {unit} {ui('credits')}</button>
        </fieldset>}
        {candidate && <section className="space-y-2 rounded border border-neutral-600 p-2">
          <h2 className="font-medium">{ui('Review AI candidate')}</h2>
          <p className="text-xs">{candidate.width} × {candidate.height} · {candidate.estimatedCredits} {ui('estimated credits')}
            {candidate.chargedCredits != null && ' ' + ui('· {0} charged credits', candidate.chargedCredits)}</p>
          {!candidate.hasTransparency && <p role="alert" className="text-amber-300">{ui('No transparent pixels found in the candidate.')}</p>}
          {(candidate.width !== candidate.baseLayer.width || candidate.height !== candidate.baseLayer.height) &&
            <p className="text-amber-300">{ui('The candidate has different dimensions. Check placement and scale before confirming.')}</p>}
          <div className="grid grid-cols-2 gap-2">
            {[['Original layer',candidate.baseLayer.url],['Candidate',candidate.url]].map(([label,url]) =>
              <figure key={label} className="overflow-auto"><figcaption className="text-xs">{ui(label)}</figcaption>
                <img src={url} alt={ui(label)} className="max-w-none" style={{...checker,width:`${edgeZoom*100}%`}}/></figure>)}
          </div>
          <label className="text-sm">{ui('Edge zoom')} <input type="range" min="1" max="8" step=".5" value={edgeZoom} onChange={e => setEdgeZoom(Number(e.target.value))}/></label>
          {editable.filter(key => key !== 'opacity').map(key => <label className="flex justify-between text-sm" key={key}>{key}
            <input type="number" className={`${field} w-24`} step={key === 'scale'?.05:1} min={key === 'scale'?.01:undefined}
              value={candidate[key]} onChange={e => {if (Number.isFinite(e.target.valueAsNumber) && e.target.validity.valid) updateCandidate({[key]:e.target.valueAsNumber});}}/></label>)}
          <div className="flex items-center gap-2 text-sm"><ToggleSwitch label={ui('Preview in composition')} checked={preview} onChange={setPreview}/> {ui('Preview in composition')}</div>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={!!pending} onClick={() => {
              const updated = applyCandidate(doc,candidate,true);
              if (!updated) {setError(ui('The target layer changed after submission. Restore it or create a new candidate.'));return;}
              commit(updated,{candidate:null});setPreview(false);
            }}>{ui('Confirm replacement')}</button>
            <button className={button} disabled={!!pending} onClick={() => {void save({...state,candidate:null});setPreview(false);}}>{ui('Discard')}</button>
            <button className={button} disabled={!!pending} onClick={() => {setSelected(candidate.targetId);setPrompt(candidate.prompt.split('\nPreserve the subject')[0]);setPreview(false);}}>{ui('Revise instructions')}</button>
          </div>
        </section>}
      </aside>
    </div>}
    {library && <MediaSourcePicker projectId={projectId} title={ui('Import an image from the project library')}
      onClose={() => setLibrary(false)} onChoose={url => {setLibrary(false);void open(url);}}/>}
  </div>;
}
