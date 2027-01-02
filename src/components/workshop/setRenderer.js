import * as T from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { makeActor } from './forms.js';
import { buildShape, clearLoaded, parseProp } from './props.js';
import { labelCanvas, paper, poster } from './art.js';
import { centreAt } from '../../models/stageMotion';
import { MAIN_PROP, poseAt, restHeight, sizeOf, visibleObject } from '../../models/objectTransform';
import { fitModel, placeRoot } from './objectPlacement';
import { modelDigest } from '../../models/setPresets';
import { glbByteLimit } from '../../models/sceneModel';

export const modelURLs = s=>[...new Set(s.extras.map(p=>p.modelUrl).filter(Boolean))];
// Use Fetch integrity so a replaced library file cannot silently enter the
// preview or a portable scene. Works on LAN origins without SubtleCrypto.
export async function fetchModelBytes(url,digest,signal) {
  if(digest!=null&&!/^[a-f0-9]{64}$/.test(digest))throw Error('Source media changed.');
  const integrity=digest?'sha256-'+btoa(String.fromCharCode(...digest.match(/../g).map(pair=>parseInt(pair,16)))):'';
  let response;
  try {
    response=await fetch(url,{signal,integrity,redirect:'error'});
  } catch {
    signal?.throwIfAborted();
    throw Error('Could not load the project GLB.');
  }
  if(!response.ok)throw Error(digest?'Could not load the project GLB.':'This archive needs a GLB model for Camera Lab.');
  if(Number(response.headers.get('content-length'))>glbByteLimit)throw Error('The GLB file must be 16 MB or smaller.');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length>glbByteLimit)throw Error('The GLB file must be 16 MB or smaller.');
  return bytes;
}
export async function readModel(url,projectId,signal) {
  const root=projectId==='default'?'/library/':'/projects/'+projectId+'/library/';
  const digest=modelDigest(url);
  if(!digest||!url.startsWith(root))throw Error('GLB is outside this project.');
  return fetchModelBytes(url,digest,signal);
}
export function setRenderer() {
  const models=new Map(), pictures=new Map(), copies=new Map(), names=new Map();
  let figure, assigned={}, previousArt;
  function dropCopy(key) {
    const copy=copies.get(key);
    if(!copy)return;
    copy.root.removeFromParent();
    for(const m of copy.materials)m.dispose();
    copies.delete(key);
  }
  function dropName(key) {
    const label=names.get(key);
    if(!label)return;
    label.node.removeFromParent();
    label.node.material.map.dispose();
    label.node.material.dispose();
    names.delete(key);
  }
  function resetPhoto(url) {
    const pic=pictures.get(url);
    pic?.material.map.dispose();
    pic?.material.dispose();
    pictures.delete(url);
  }
  async function prepare(scene,posters,projectId,signal) {
    // Primary and secondary placements can share one immutable mesh. Keep
    // modelURLs() scoped to extras for the separate portable scene records.
    const urls=modelURLs(scene), wanted=new Set(Object.values(posters));
    if(scene.glbUrl&&!urls.includes(scene.glbUrl))urls.push(scene.glbUrl);
    const check=()=>signal.throwIfAborted();
    for(const [id,copy] of copies)if(copy.url&&!urls.includes(copy.url))dropCopy(id);
    for(const [url,model] of models)if(!urls.includes(url)){clearLoaded(model);models.delete(url);}
    for(const key of pictures.keys())if(!wanted.has(key))resetPhoto(key);
    for(const url of wanted)if(!pictures.has(url)){
      if(!/^\/(?:library|projects\/[\w-]+\/library|shared-library)\/[^/?#]+(?:\?[^#]*)?$/.test(url))
        throw Error('This image needs a local copy in the Library.');
      const img=new Image();
      img.src=url;
      await img.decode();check();
      const surface=paper(900,600);
      poster(surface,{base:'image'},img);
      const map=new T.CanvasTexture(surface);map.colorSpace=T.SRGBColorSpace;
      pictures.set(url,{img,material:new T.MeshBasicMaterial({map})});
    }
    for(const url of urls) if(!models.has(url)) {
      const bytes=await readModel(url,projectId,signal);check();
      const shape=await parseProp(bytes);
      if(signal.aborted){clearLoaded(shape);check();}
      models.set(url,shape);
    }
    check();assigned=posters;previousArt=undefined;
  }
  function figureModel(){
    if(!figure) {
      const parent=new T.Group();
      const actor=makeActor(parent);
      figure=buildShape({root:actor.root});
    }
    return figure;
  }
  function addObject(parent,o,index) {
    if(o.kit!=='gnm'&&o.kit!=='glb')return;
    const source=o.kit==='gnm'?figureModel():models.get(o.modelUrl);
    if(!source)return;
    const key=o.id??index;
    let copy=copies.get(key);
    const stamp=[o.kit,o.modelUrl,o.color].join(':');
    if(copy?.stamp!==stamp) {
      dropCopy(key);
      const root=cloneRig(source.pivot);
      const materials=new Set();
      root.traverse(node=>{
        if(!node.isMesh)return;
        const tint=m=>{
          if(o.kit==='gnm'&&[0xf0a744,0xbb622e].includes(m.color?.getHex())){
            const result=m.clone();materials.add(result);
            result.color.setHex(o.color).multiplyScalar(m.color.getHex()===0xbb622e?.69:1);
            return result;
          }
          return m;
        };
        node.material=Array.isArray(node.material)?node.material.map(tint):tint(node.material);
      });
      copies.set(key,copy={stamp,root,materials,url:o.modelUrl});
    }
    const {root}=copy;
    // Fit the normalized mesh in the object's existing box without moving
    // the base pivot, motion path or target of any camera.
    fitModel(root,source,[o.w,o.h,o.d]);
    parent.add(root);
    return root;
  }
  function addLabel(parent,p,index) {
    const name=p.name?.trim();
    if(!name)return;
    const key=p.id??index;
    let label=names.get(key);
    if(label?.name!==name){
      dropName(key);
      const map=new T.CanvasTexture(labelCanvas(name,'#fcfcf2','#10222c',576,116,600));
      map.colorSpace=T.SRGBColorSpace;
      const node=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:false}));
      node.renderOrder=500;node.scale.set(.84,.17,1);
      names.set(key,label={node,name});
    }
    parent.add(label.node);
    return label.node;
  }
  const active=new Map();
  function setup(scene,parent,pass,u) {
    const keys=new Set(scene.extras.map((p,i)=>p.id??i));
    const main=scene.prop.type==='glb'&&scene.glbUrl&&visibleObject(scene,MAIN_PROP)&&pass==='guide';
    if(main)keys.add(MAIN_PROP);
    for(const key of copies.keys())if(!keys.has(key))dropCopy(key);
    for(const key of names.keys())if(!keys.has(key))dropName(key);
    active.clear();
    scene.extras.forEach((p,i)=>active.set(i,{
      root:!p.control?.hidden&&['guide','look'].includes(pass)&&poseAt(scene,i,u)==='stand'?addObject(parent,p,i):undefined,
      label:!p.control?.hidden&&scene.guideLabels&&pass==='guide'?addLabel(parent,p,i):undefined,
    }));
    if(main){
      const [w,h,d]=sizeOf(scene,MAIN_PROP);
      const root=addObject(parent,{kit:'glb',modelUrl:scene.glbUrl,w,h,d},MAIN_PROP);
      if(root)active.set(MAIN_PROP,{root});
    }
  }
  function update(scene,u,eye) {
    for(const [i,{root,label}] of active) {
      if(!root&&!label)continue;
      if(root)placeRoot(root,scene,i,u,eye);
      if(label){
        const [x,y,z]=centreAt(scene,i,u);
        label.position.set(x,y+restHeight(scene,i,u)+.16,z);
      }
    }
  }
  function picture(k) {return Object.hasOwn(assigned,k.id)?pictures.get(assigned[k.id]):undefined;}
  function art(k,stage){
    const p=picture(k);
    if(p!==previousArt) {
      stage.changeArt({base:p?'image':'demo'},p?.img);
      previousArt=p;
    }
  }
  return {prepare,setup,update,art,picture,model:url=>models.get(url),detailed:i=>!!active.get(i)?.root,
    subjects:()=>Array.from(active).flatMap(([index,{root}])=>root?[{root,index}]:[]),
    dispose(){
      for(const id of copies.keys()) dropCopy(id);
      for(const id of names.keys()) dropName(id);
      for(const url of pictures.keys())resetPhoto(url);
      for(const model of models.values())clearLoaded(model);
      if(figure)figure.root.traverse(o=>o.geometry?.dispose());
      models.clear();
    }};
}
