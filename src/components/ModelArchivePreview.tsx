import {ui} from '../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Download,RotateCcw} from 'lucide-react';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

export function ModelArchivePreview({url,format,storageError,localReview}:{url:string;format?:string;storageError?:string;localReview?:boolean}){
 const mount=useRef<HTMLDivElement>(null);
 const reset=useRef<()=>void>(()=>{});
 const [state,setState]=useState<'loading'|'ready'|'unavailable'>('loading');
 const [message,setMessage]=useState('');
 const linked=/^\/api\/projects\/[\w-]+\/pool\/links\/[\w-]+\/media\/[\w-]+\?version=[\w-]+$/.test(url);
 const blob=localReview&&url.startsWith('blob:'+window.location.origin+'/');
 const local=blob||linked||/^\/(?:library\/|projects\/|shared-library\/)/.test(url);
 const standalone=blob||linked||local&&/\.glb(?:$|\?)/i.test(url);
 const glb=!format||format==='glb';
 const modelUrl=standalone?url:'/api/seed3d/preview?url='+encodeURIComponent(url);
 useEffect(()=>{
  setState('loading');setMessage('');
  if(!local||!glb){setState('unavailable');setMessage(!local?ui('The ZIP is not saved locally yet. Download it now or reload to check storage.'):ui('Interactive preview is available for GLB. Download the ZIP for this format.'));return;}
  const element=mount.current!;
  let renderer:THREE.WebGLRenderer|undefined,controls:OrbitControls|undefined,scene:THREE.Scene|undefined,observer:ResizeObserver|undefined,disposed=false;
  const abort=new AbortController();
  const cleanModel=(root:THREE.Object3D)=>root.traverse(object=>{
   if(object instanceof THREE.Mesh){object.geometry?.dispose();for(const material of Array.isArray(object.material)?object.material:[object.material]){
    for(const value of Object.values(material))if(value instanceof THREE.Texture)value.dispose();material.dispose();
   }}
  });
  const start=async()=>{
   try{
    const response=await fetch(modelUrl,{signal:abort.signal});
    if(standalone&&Number(response.headers.get('Content-Length'))>256*1024**2){
      await response.body?.cancel();
      throw Error(ui('This model exceeds the 256 MB preview limit. Download it to open locally.'));
    }
    if(!response.ok){const detail=await response.json().catch(()=>({}));throw Error(detail.error||'The ZIP could not be opened.');}
    const buffer=await response.arrayBuffer();if(disposed)return;
    const manager=new THREE.LoadingManager();
    manager.setURLModifier(value=>{if(/^(blob:|data:)/.test(value))return value;throw Error('External model resources are not supported.');});
    const model=await new GLTFLoader(manager).parseAsync(buffer,'');
    if(disposed){cleanModel(model.scene);return;}
    scene=new THREE.Scene();scene.background=new THREE.Color(0x171717);
    scene.add(model.scene,new THREE.HemisphereLight(0xf3f5ff,0x64606b,2.2));
    const key=new THREE.DirectionalLight(0xffffff,3);key.position.set(3,6,4);scene.add(key);
    const fill=new THREE.DirectionalLight(0xe9dcff,1.7);fill.position.set(-4,2,-3);scene.add(fill);
    const bounds=new THREE.Box3().setFromObject(model.scene);
    if(bounds.isEmpty())throw Error('No visible mesh in the GLB.');
    const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
    const radius=Math.max(size.x,size.y,size.z)/2;if(!Number.isFinite(radius)||radius<=0)throw Error('Invalid model dimensions.');
    model.scene.position.sub(center);
    const camera=new THREE.PerspectiveCamera(45,1,Math.max(radius/1000,.00001),radius*100);
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.domElement.style.touchAction='none';renderer.domElement.setAttribute('aria-label','Interactive 3D model');element.appendChild(renderer.domElement);
    controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=radius*.4;controls.maxDistance=radius*20;
    reset.current=()=>{camera.position.set(radius*2.4,radius*1.5,radius*2.8);controls!.target.set(0,0,0);controls!.update();};
    reset.current();
    const resize=()=>{const w=element.clientWidth,h=element.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer!.setSize(w,h);};
    observer=new ResizeObserver(resize);observer.observe(element);resize();
    renderer.setAnimationLoop(()=>{controls!.update();renderer!.render(scene!,camera);});
    setState('ready');
   }catch(error:any){if(!disposed){setState('unavailable');setMessage(error?.message||ui('3D preview unavailable on this device.'));}}
  };
  void start();
  return ()=>{disposed=true;abort.abort();observer?.disconnect();controls?.dispose();renderer?.setAnimationLoop(null);renderer?.dispose();renderer?.domElement.remove();if(scene)cleanModel(scene);reset.current=()=>{};};
 },[url,local,glb,modelUrl,standalone]);
 return <div className="flex h-full min-h-0 w-full flex-col gap-2 rounded-xl border border-neutral-700 bg-neutral-900 p-2" data-testid="seed3d-result">
  <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="inline-flex items-center gap-2 font-semibold"><Box size={18}/>{ui('3D model ·')} {format?.toUpperCase()||'GLB / ZIP'}</span><button type="button" disabled={state!=='ready'} onClick={()=>reset.current()} className="rounded border border-neutral-700 px-3 py-2 disabled:opacity-40"><RotateCcw className="inline h-4 w-4"/> {ui('Reset view')}</button></div>
  {storageError&&<p role="alert" className="text-xs text-amber-300">{ui(storageError)}</p>}
  <div className="relative min-h-[180px] flex-1 overflow-hidden rounded-lg bg-neutral-950">
   <div ref={mount} className="absolute inset-0"/>
   {state!=='ready'&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-sm text-neutral-300" role="status"><Box className="h-10 w-10 text-violet-400"/>{state==='loading'?ui('Loading 3D model…'):message}</div>}
  </div>
  {state==='ready'&&<p className="text-xs text-neutral-400">{ui('Drag to orbit · Pinch or scroll to zoom · Two fingers to pan')}</p>}
  <div className="flex flex-wrap gap-2">
   {!standalone&&<a className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2.5 text-sm font-medium text-white" href={'/api/download?url='+encodeURIComponent(url)+'&filename=seed3d-model.zip'}><Download size={16}/> {ui('Download ZIP')}</a>}
   {!blob&&local&&glb&&(standalone||state==='ready')&&<a className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-neutral-700 px-3 py-2.5 text-sm" download="model.glb" href={standalone?modelUrl:modelUrl+'&download=1'}><Download size={16}/> {ui('Download GLB')}</a>}
  </div>
 </div>;
}
