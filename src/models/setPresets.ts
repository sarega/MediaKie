import { createLocalId } from '../lib/localId';
import type { CameraScene, CameraShot, Primitive, Workshop } from './cameraLab';
import type { ProductionAsset, ProductionStudio } from './assets';
import { designApprovals } from './workshopDesign';

export const kitKinds = [
  'man','woman','child','figure','gnm','chair','table','desk','bed','sofa',
  'door','window','house','car','road','plane','box','cylinder','sphere','cone','panel','glb',
] as const;
export type KitKind = typeof kitKinds[number];
export type KitGroup = 'people'|'interior'|'set'|'transport'|'shapes'|'saved';
export type Casting = {
  id?:string;
  name?:string;
  tags?:string[];
  kit?:KitKind;
  shoulders?:number;
  legs?:number;
  itemId?:string;
  versionId?:string;
  modelUrl?:string;
};
export type SetPreset = {
  id:string; name:string; tags:string[]; group:KitGroup;
  kind:KitKind; size:[number,number,number]; color:number;
  shoulders?:number; legs?:number; modelUrl?:string;
};
const make=(kind:KitKind,group:KitGroup,name:string,w:number,h:number,d:number,color:number,...tags:string[]):SetPreset=>
  ({id:'kit-'+kind,name,kind,group,size:[w,h,d],color,tags});
export const kit:SetPreset[]=[
  make('man','people','Man',.59,1.79,.36,0x5294dc,'actor','คน','ชาย'),
  make('woman','people','Woman',.51,1.65,.33,0xffbc4c,'actor','คน','หญิง'),
  make('child','people','Child',.42,1.18,.29,0x62cfad,'actor','คน','เด็ก'),
  make('figure','people','Mannequin',.55,1.72,.32,0xabbfd8,'actor','หุ่น','คน'),
  make('gnm','people','GNM figure',.57,1.72,.43,0xec9940,'actor','Google','หุ่น','คน'),
  make('table','interior','Table',1.4,.76,.85,0xca9260,'furniture','โต๊ะ'),
  make('chair','interior','Chair',.49,.9,.54,0x68a6c0,'seat','เก้าอี้'),
  make('desk','interior','Desk',1.45,.76,.74,0xd39162,'work','โต๊ะทำงาน'),
  make('bed','interior','Bed',1.75,.98,2.17,0x719acd,'sleep','เตียง'),
  make('sofa','interior','Sofa',2.12,.88,.89,0x5c9891,'seat','โซฟา'),
  make('door','set','Door',1.02,2.18,.16,0xb37352,'entrance','ประตู'),
  make('window','set','Window',1.55,1.34,.13,0x92bbd5,'view','หน้าต่าง'),
  make('house','set','House',5.15,4.04,5.5,0xdd9764,'exterior','บ้าน'),
  make('car','transport','Car',1.84,1.52,4.3,0xd86450,'auto','รถยนต์'),
  make('road','transport','Road',6.4,.065,8,0x525863,'street','ถนน'),
  make('plane','transport','Airplane',4.8,1.14,5.6,0x498bd8,'aircraft','plane','jet','เครื่องบิน'),
  make('box','shapes','Box',1,.8,.75,0x50c5ae,'กล่อง'),
  make('cylinder','shapes','Cylinder',.54,1.2,.54,0xf69048,'ทรงกระบอก'),
  make('sphere','shapes','Sphere',.5,.5,.5,0xffc063,'ทรงกลม'),
  make('cone','shapes','Cone',.61,.9,.61,0x7e99ff,'กรวย'),
  make('panel','shapes','Panel',1.85,2.1,.09,0x718eb3,'ผนัง'),
];
export const human=(k:KitKind)=>['man','woman','child','figure','gnm'].includes(k);
const shape=(k:KitKind)=>Math.max(0,['box','cylinder','sphere','cone','panel'].indexOf(k));
export const objectName=(p:Primitive,n:number)=>p?.name?.trim()||String(n+1).padStart(2,'0');
export const modelDigest=(s:string)=>typeof s==='string'?/^\/(?:projects\/[\w-]+\/)?library\/reference-([0-9a-f]{64})\.glb$/.exec(s)?.[1]:undefined;
export const modelPath=(s:string)=>!!modelDigest(s);
const limit=(v:number,a:number,z:number)=>Math.max(a,Math.min(z,v));
export function placeItem(p:SetPreset,name:string,n:number,point?:{x:number;y?:number;z:number}):Primitive {
  const [w,h,d]=p.size;
  return {
    id:createLocalId(),kit:p.kind,name:name.slice(0,80),tags:[...p.tags],shape:shape(p.kind),color:p.color,
    x:limit(point?.x??(1.1-(n%5)*.78),-10,10),
    y:point?.y == null ? (p.kind==='plane'?2:0) : limit(point.y-h/2,0,6),
    z:limit(point?.z??(2.1+Math.floor(n/5)%3),-5,14),
    w,h,d,yaw:0,dx:0,dy:0,dz:0,...(p.modelUrl?{modelUrl:p.modelUrl}:{}),
    ...(human(p.kind)?{shoulders:p.shoulders??1,legs:p.legs??1}:{}),
  };
}
export function saveItem(p:Primitive,name:string):SetPreset {
  return {id:createLocalId(),group:'saved',kind:p.kit??(['box','cylinder','sphere','cone','panel'] as const)[p.shape],
    name:name.trim().slice(0,80),tags:[...(p.tags??[])],size:[p.w,p.h,p.d],color:p.color,
    ...(p.modelUrl?{modelUrl:p.modelUrl}:{}),...(p.shoulders?{shoulders:p.shoulders,legs:p.legs}:{}),
  };
}
// Swap only the mesh. A kit entry never carries an actor's identity, approval,
// stage coordinates, path, group, camera targets or previous upload consent.
export function swapItem(p:Primitive,kit:KitKind,modelUrl?:string):Primitive {
  const actor=human(kit);
  return {...p,id:p.id??createLocalId(),kit,shape:shape(kit),modelUrl:kit==='glb'?modelUrl:undefined,
    ...(p.control?.pose&&!actor&&{control:{...p.control,pose:undefined}}),
    shoulders:actor?p.shoulders??1:undefined,legs:actor?p.legs??1:undefined};
}
export function targetIndex(s:CameraScene,k:Pick<CameraShot,'targetId'|'targetIndex'>) {
  return k.targetId ? s.extras.findIndex(o=>o.id===k.targetId) : k.targetIndex??0;
}
export function validateCasting(v:Casting,portable=false) {
  const id=(s:string)=>typeof s==='string'&&/^[\w-]{1,100}$/.test(s);
  const title=(s:string,n:number)=>typeof s==='string'&&s.length<=n&&!/[\r\n\0]/.test(s);
  return [v.id,v.itemId,v.versionId].every(x=>x===undefined||id(x))&&
    (v.name===undefined||title(v.name,80))&&
    (v.tags===undefined||Array.isArray(v.tags)&&v.tags.length<=12&&v.tags.every(t=>title(t,32)))&&
    (v.kit===undefined||kitKinds.includes(v.kit))&&
    (v.kit==='glb'?portable||modelPath(v.modelUrl):v.modelUrl===undefined)&&
    [v.shoulders,v.legs].every(x=>x===undefined||Number.isFinite(x)&&x>=.65&&x<=1.35);
}
export function validateSavedPresets(w:Workshop) {
  const entries=w.presets;
  if(entries===undefined)return;
  if(!Array.isArray(entries)||entries.length>250||new Set(entries.map(e=>e.id)).size!==entries.length||
    entries.some(p=>!p.id||!p.name?.trim()||p.group!=='saved'||!kitKinds.includes(p.kind)||
      !Array.isArray(p.tags)||!Array.isArray(p.size)||p.size.length!==3||
      !p.size.every(n=>Number.isFinite(n)&&n>=.01&&n<=8)||
      !Number.isInteger(p.color)||p.color<0||p.color>0xffffff||!validateCasting({...p,kit:p.kind})))
    throw Error('Invalid saved object preset.');
}
export function validateSetLinks(s:ProductionStudio) {
  if(!s.workshop)return;
  const items=new Map(s.development?.items.map(item=>[item.id,item]));
  for(const scene of s.workshop.scenes) {
    if(scene.posterItemId&&!items.has(scene.posterItemId))throw Error('Review the linked Workshop design.');
    for(const obj of scene.extras) {
      if(obj.itemId&&!items.has(obj.itemId)||obj.versionId&&!items.get(obj.itemId)?.versions.some(v=>v.id===obj.versionId))
        throw Error('Review the linked Workshop design.');
    }
  }
}
export function sceneArt(s:ProductionStudio,camera:CameraScene,assets:ProductionAsset[]) {
  const index=designApprovals(s.development);
  const links=s?.storyboard?.scenes.flatMap(b=>b.cameras.filter(l=>l.sceneId===camera.id))??[];
  const byId=new Map(assets.map(a=>[a.id,a]));
  const posters:Record<string,string>={};
  if(camera.posterItemId)for(const l of links) {
    const shot=s.shots.find(p=>p.id===l.shotId);
    const pin=shot?.workshopUses?.map(u=>index.get(u.approvalId)).find(r=>r?.item.id===camera.posterItemId&&
      (camera.posterRole?r.approval.role===camera.posterRole:['surface','design'].includes(r.approval.role)));
    if(pin) posters[l.cameraId]=byId.get(pin.approval.assetId)?.url??'';
  }
  return posters;
}
