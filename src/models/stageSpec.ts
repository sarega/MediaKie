import {fields,integer} from './motionData';
import {gates} from './cameraLab';
import {SUPPORTED_FPS,type SequenceFps} from './timebase';

// Right handed metres, Y up. Pose is position followed by the Camera Lab
// quaternion (x,y,z,w). Clock is local to the selected shot, [0,frames).
export type Triple=[number,number,number];
export type StagePose=[number,number,number,number,number,number,number];
export type LensSample={pose:StagePose;mm:number;focus:number;stop:number};
export type StagePart={shape:0|1|2|3;color:number;size:Triple;pose:StagePose};
export type StageObject={id:string;poses:StagePose[];scale:Triple;parts:StagePart[];assetId?:string;assetDigest?:string};
export type StageLook={keyX:number;keyY:number;energy:number;roughness:number;metallic:number;seed:number};
export type StageSpec={
  version:1;preset:'camera';sceneId:string;shotId:string;frames:number;fps:SequenceFps;
  sensorMm:number;night:boolean;camera:LensSample[];objects:StageObject[];look:StageLook;
};
export const defaultLook:StageLook={keyX:-2.7,keyY:4.2,energy:90,roughness:.44,metallic:0,seed:937};
export const stageLimitMessage='Use a 16:9 shot with 2–180 frames, up to 16 objects and 180 parts.';
export const unsupportedModel='Select a validated static GLB from this project.';
export const stagePlanError='Check the camera, objects, materials and lights.';
export const stageAssets=(s:StageSpec)=>[...new Set(s.objects.flatMap(o=>o.assetId?[o.assetId]:[]))];
const between=(n:unknown,lo:number,hi:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=lo&&n<=hi;
const size=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(n=>between(n,.0001,100));
const identifier=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
function pose(p:any){
  return Array.isArray(p)&&p.length===7&&p.slice(0,3).every(n=>between(n,-150,150))&&
    p.slice(3).every(n=>between(n,-1,1))&&Math.abs(Math.hypot(...p.slice(3))-1)<.0001;
}
export function validStageSpec(s:any):s is StageSpec{
  if(!fields(s,['version','preset','sceneId','shotId','frames','fps','sensorMm','night','camera','objects','look'])||
    s.version!==1||s.preset!=='camera'||!identifier(s.sceneId)||!identifier(s.shotId)||!integer(s.frames,2,180)||
    !SUPPORTED_FPS.includes(s.fps)||!gates.includes(s.sensorMm)||typeof s.night!=='boolean'||
    !Array.isArray(s.camera)||s.camera.length!==s.frames||!s.camera.every(k=>fields(k,['pose','mm','focus','stop'])&&
      pose(k.pose)&&between(k.mm,8,300)&&between(k.focus,.01,200)&&between(k.stop,.5,64)))return false;
  const l=s.look;
  if(!fields(l,['keyX','keyY','energy','roughness','metallic','seed'])||!between(l.keyX,-10,10)||!between(l.keyY,1,12)||
    !between(l.energy,1,400)||!between(l.roughness,.05,1)||!between(l.metallic,0,1)||!integer(l.seed,1,999999))return false;
  if(!Array.isArray(s.objects)||!integer(s.objects.length,1,16))return false;
  const ids=new Set<string>();
  let total=0,models=0;
  return s.objects.every(o=>{
    if(!fields(o,['id','poses','scale','parts',...(o?.assetId===undefined?[]:['assetId','assetDigest'])])||
      !identifier(o.id)||ids.has(o.id)||!size(o.scale)||!Array.isArray(o.poses)||
      ![1,s.frames].includes(o.poses.length)||!o.poses.every(pose)||!Array.isArray(o.parts))return false;
    ids.add(o.id);
    total+=o.parts.length;
    if(o.assetId!==undefined)return identifier(o.assetId)&&typeof o.assetDigest==='string'&&/^[a-f0-9]{64}$/.test(o.assetDigest)&&
      !o.parts.length&&++models<=4;
    return o.parts.length>0&&total<=180&&o.parts.every(p=>fields(p,['shape','color','size','pose'])&&
      integer(p.shape,0,3)&&integer(p.color,0,0xffffff)&&size(p.size)&&pose(p.pose));
  });
}
