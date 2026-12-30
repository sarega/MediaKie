import * as T from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { makeActor } from './forms.js';
import { buildShape, clearLoaded, parseProp } from './props.js';
import { labelCanvas, paper, poster } from './art.js';
import { centreAt } from '../../models/stageMotion';
import { poseAt, restHeight } from '../../models/objectTransform';
import { placeRoot } from './objectPlacement';
import { modelPath } from '../../models/setPresets';

export const modelURLs = s=>[...new Set(s.extras.map(p=>p.modelUrl).filter(Boolean))];
export async function readModel(url,projectId,signal) {
  const root=projectId==='default'?'/library/':'/projects/'+projectId+'/library/';
  if(!modelPath(url)||!url.startsWith(root))throw Error('GLB is outside this project.');
  const r=await fetch(url,{signal});
  if(!r.ok)throw Error('Could not load the project GLB.');
  return new Uint8Array(await r.arrayBuffer());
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
    const urls=modelURLs(scene), wanted=new Set(Object.values(posters));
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
    root.scale.set(o.w/Math.max(.0001,source.sz.x),o.h/source.sz.y,o.d/Math.max(.0001,source.sz.z));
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
  let active=[];
  function setup(scene,parent,pass,u) {
    const keys=new Set(scene.extras.map((p,i)=>p.id??i));
    for(const key of copies.keys())if(!keys.has(key))dropCopy(key);
    for(const key of names.keys())if(!keys.has(key))dropName(key);
    active=scene.extras.map((p,i)=>({
      i,root:!p.control?.hidden&&['guide','look'].includes(pass)&&poseAt(scene,i,u)==='stand'?addObject(parent,p,i):undefined,
      label:!p.control?.hidden&&scene.guideLabels&&pass==='guide'?addLabel(parent,p,i):undefined,
    }));
  }
  function update(scene,u,eye) {
    for(const {i,root,label} of active) {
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
  return {prepare,setup,update,art,picture, detailed:i=>!!active[i]?.root,
    subjects:()=>active.flatMap(({root},index)=>root?[{root,index}]:[]),
    dispose(){
      for(const id of copies.keys()) dropCopy(id);
      for(const id of names.keys()) dropName(id);
      for(const url of pictures.keys())resetPhoto(url);
      for(const model of models.values())clearLoaded(model);
      if(figure)figure.root.traverse(o=>o.geometry?.dispose());
      models.clear();
    }};
}
