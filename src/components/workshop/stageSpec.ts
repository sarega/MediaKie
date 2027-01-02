import {Euler,Group,Mesh,Quaternion,type Vector3} from 'three';
import type {ProductionAsset} from '../../models/assets';
import {startAt,validateCameraScene,type CameraScene} from '../../models/cameraLab';
import {MAIN_PROP,controlOf,poseAt,sizeOf,visibleObject} from '../../models/objectTransform';
import {projectDimensions} from '../../models/projectFormat';
import {validStageSpec,defaultLook,stageLimitMessage,stagePlanError,unsupportedModel,
  type StageObject,type StagePose,type StageSpec,type Triple} from '../../models/stageSpec';
import {modelDigest} from '../../models/setPresets';
import {cameraAt} from './camera';
import {blocks} from './blocks';
import {blockGeometries,blockOrigin,blockOwner} from './blockGeometry';
import {fitModel,placeRoot,sizeRoot} from './objectPlacement';

export type StageModelLookup=(url:string)=>{pivot:Group;sz:Vector3}|undefined;
const rounded=(n:number)=>Number(n.toFixed(7));
const identity:StagePose=[0,0,0,0,0,0,1];
function pose(position:number[],rotation:number[]):StagePose{
  return [...position,...rotation].map(rounded) as StagePose;
}
// Use the viewport's actual block geometry, support-height calculation, shot
// clock and physical lens path. Guides and the grid are editor overlays.
export function stageSpec(s:CameraScene,shotId:string,assets:ProductionAsset[],modelFor?:StageModelLookup):StageSpec{
  validateCameraScene(s);
  const index=s.shots.findIndex(k=>k.id===shotId),k=s.shots[index];
  const {width,height}=projectDimensions(s);
  if(!k||width*9!==height*16||k.frameCount<2||k.frameCount>180)throw Error(stageLimitMessage);
  const first=startAt(s,index),last=startAt(s)-1;
  const spec:StageSpec={version:1,preset:'camera',sceneId:s.id,shotId,frames:k.frameCount,fps:s.fps,
    sensorMm:s.gate,night:s.night,camera:[],objects:[],look:{...defaultLook}};
  const geometries=blockGeometries(),roots=new Map<number,{group:Group;item:StageObject}>();
  try{
    const u0=first/last;
    for(const b of blocks(s,u0,true)){
      const owner:number=blockOwner(b);
      if(owner!==undefined&&!visibleObject(s,owner)||b.role===0&&b.size[1]<.01)continue;
      if(b.kind>3)throw Error('This object needs a supported static mesh.');
      let record=roots.get(owner);
      if(!record){
        const main=owner===MAIN_PROP,extra=owner>=0?s.extras[owner]:undefined;
        const id=owner===undefined?'set':main?'prop':owner===-2?'actor':owner===-3?'poster':extra.id??'object_'+owner;
        const item:StageObject={id,poses:[],scale:[1,1,1],parts:[]};
        let group=new Group();
        if(owner!==undefined){
          sizeRoot(group,s,owner);item.scale=group.scale.toArray().map(rounded) as Triple;
          if(main&&s.prop.type==='glb'||extra?.kit==='glb'){
            const url=main?s.glbUrl:extra.modelUrl;
            const digest=modelDigest(url);
            const asset=digest&&assets.find(a=>a.kind==='archive'&&a.contentDigest===digest&&a.url.endsWith('.glb'));
            if(!asset)throw Error(unsupportedModel);
            item.assetId=asset.id;item.assetDigest=digest;
            item.scale=sizeOf(s,owner).map(rounded) as Triple;
            // Heading alone preserves the support height. Pitch/roll need the
            // actual bottom vertex, which may be far above a box corner.
            const tilted=controlOf(s,owner)?.rotation?.some(key=>key.value[0]||key.value[2]);
            const model=modelFor?.(url);
            if(!model&&(tilted||modelFor))throw Error('Wait for the GLB to load.');
            if(tilted){
              group=model.pivot.clone();
              fitModel(group,model,sizeOf(s,owner));
            }
          }
        }
        record={group,item};roots.set(owner,record);spec.objects.push(item);
      }
      const {item,group}=record;
      if(item.assetId)continue;
      const zero=owner===undefined?[0,0,0]:blockOrigin(s,owner);
      const pos=b.p.map((n,i)=>n-zero[i]);
      const rotation=new Quaternion().setFromEuler(new Euler(b.rot[0],b.rot[1],b.rot[2],'YXZ'));
      item.parts.push({shape:b.kind,color:b.color,size:b.size.map(rounded) as Triple,pose:pose(pos,rotation.toArray())});
      if(owner!==undefined){
        const mesh=new Mesh(geometries[b.kind]);
        mesh.position.fromArray(pos);mesh.scale.fromArray(b.size);mesh.quaternion.copy(rotation);group.add(mesh);
      }
    }
    for(let frame=0;frame<spec.frames;frame++){
      const v=cameraAt(s,k,frame/(spec.frames-1)),u=(first+frame)/last;
      spec.camera.push({pose:pose(v.at,v.rot),mm:rounded(v.focal),focus:rounded(v.focus),stop:rounded(v.fstop)});
      for(const [owner,{group,item}] of roots){
        if(owner===undefined){if(!frame)item.poses.push(identity);continue;}
        if(poseAt(s,owner,u)!==poseAt(s,owner,u0))throw Error('Use one body pose per Bloodshot shot.');
        placeRoot(group,s,owner,u,v.at,undefined);
        item.poses.push(pose(group.position.toArray(),group.quaternion.toArray()));
      }
    }
    for(const obj of spec.objects){
      if(obj.poses.every(p=>p.every((v,i)=>v===obj.poses[0][i])))obj.poses.length=1;
    }
    if(spec.objects.length>16||spec.objects.reduce((n,o)=>n+o.parts.length,0)>180)throw Error(stageLimitMessage);
    if(!validStageSpec(spec))throw Error(stagePlanError);
    return spec;
  }finally{
    geometries.forEach(g=>g.dispose());
    // Imported material and geometry are owned by the live model cache.
    roots.forEach(({group,item})=>{if(!item.assetId)group.children.forEach((m:any)=>m.material.dispose());});
  }
}
