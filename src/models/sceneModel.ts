import {fields,integer} from './motionData';
import type {Triple} from './stageSpec';

export const glbByteLimit=16*1024*1024;
export const staticModelError='Use a self-contained static GLB with opaque materials and indexed triangles, up to 16 MB.';
export type SceneModel={
  version:1;units:'m';up:'Y';placement:'bottom-center';min:Triple;max:Triple;
  nodes:number;meshes:number;triangles:number;materials:number;textures:0;
};
export function validSceneModel(v:any):v is SceneModel{
  const vector=(a:any)=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<=1000);
  if(!fields(v,['version','units','up','placement','min','max','nodes','meshes','triangles','materials','textures'])||
    v.version!==1||v.units!=='m'||v.up!=='Y'||v.placement!=='bottom-center'||!vector(v.min)||!vector(v.max)||
    !integer(v.nodes,1,1200)||!integer(v.meshes,1,1200)||!integer(v.triangles,1,250000)||
    !integer(v.materials,0,512)||v.textures!==0)return false;
  const size=v.max.map((n,i)=>n-v.min[i]);
  return size.every(n=>n>=.0001&&n<=100)&&Math.hypot(...size)/size[1]<=28;
}
