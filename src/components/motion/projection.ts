import * as T from 'three';
import type {CameraScene} from '../../models/cameraLab';
import {startAt} from '../../models/cameraLab';
import type {ProductionSequence,SequenceClip} from '../../models/assets';
import {ACTOR,MAIN_PROP,POSTER,poseAt,visibleObject} from '../../models/objectTransform';
import {clipDuration,clipSpeed,clipTransformAt,sequenceLayout} from '../../models/sequence';
import {geometryAt} from '../../models/geometry';
import {projectDimensions} from '../../models/projectFormat';
import {fpsExact,frameToSeconds} from '../../models/timebase';
import type {MotionContext} from '../../models/motion';
import {percent,type ObjectLink,type ScreenSample} from '../../models/motionTrack';
import {cameraAt,setCamera} from '../workshop/camera';
import {blockGeometries,blockOwner,blockOrigin} from '../workshop/blockGeometry';
import {blocks} from '../workshop/blocks';
import {placeRoot,sizeRoot} from '../workshop/objectPlacement';

export const lostTarget='Choose a Camera Lab shot and object again.';
export function stageSubjects(s:CameraScene){
  const items=[
    {index:MAIN_PROP,id:'prop',title:'Prop'},
    {index:ACTOR,id:'actor',title:s.actor||'Actor'},
    ...(s.set==='cinema'?[{index:POSTER,id:'poster',title:'Poster'}]:[]),
    ...s.extras.map((p,index)=>({
      // Scenes predating object IDs must not silently retarget by array index.
      id:p.id?'item:'+p.id:'legacy:'+JSON.stringify([p.kit,p.shape,p.color,p.name?.slice(0,32),p.x,p.y,p.z]),
      index,title:p.name||p.kit||'#'+(index+1),
    })),
  ];
  return items.filter(o=>visibleObject(s,o.index)&&items.filter(v=>v.id===o.id).length===1);
}

// Same fitted frame, crop, anchor, flip and clockwise rotation as frameStyle.
// Project forward through the plate, then invert the edited overlay's transform.
export function mapFrame(c:SequenceClip,t:number,duration:number,aspect:number,x:number,y:number,inverse=false){
  const g=geometryAt(c,t);
  const tr=clipTransformAt(c,t,duration);
  const sx=tr.scale*(c.flipX?-1:1),sy=tr.scale*(c.flipY?-1:1);
  const ax=50+g.anchorX,ay=50+g.anchorY;
  const angle=g.rotation*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const inside=(x:number,y:number)=>x>=g.cropLeft&&x<=100-g.cropRight&&y>=g.cropTop&&y<=100-g.cropBottom;
  if(inverse){
    const dx=(x-ax-tr.x)*aspect,dy=y-ay-tr.y;
    const a=ax+(dx*cos+dy*sin)/(aspect*sx),b=ay+(-dx*sin+dy*cos)/sy;
    return {x:a,y:b,visible:inside(a,b)};
  }
  const dx=(x-ax)*sx*aspect,dy=(y-ay)*sy;
  return {x:ax+tr.x+(dx*cos-dy*sin)/aspect,y:ay+tr.y+dx*sin+dy*cos,visible:inside(x,y)};
}

export function projectionPlate(source:ProductionSequence,context:MotionContext){
  const rows=sequenceLayout(source.clips,source.fps);
  if(!context.edit)return rows.find(r=>r.clip.id===context.clipId);
  return rows.find(r=>Math.round(r.offset*source.fps)<=context.offsetFrame&&
    context.offsetFrame<Math.round((r.offset+r.duration)*source.fps));
}

// CPU-only proxy scene. Build geometry once per pose, animate roots for every
// source frame and ray-test the target against the other visible stage solids.
export function projectObject(scene:CameraScene,link:ObjectLink,source:ProductionSequence,context:MotionContext){
  const shotIndex=scene?.shots.findIndex(k=>k.id===link.shotId);
  const subject=scene&&stageSubjects(scene).find(o=>o.id===link.objectId);
  if(!subject||scene.id!==link.sceneId||shotIndex<0)throw Error(lostTarget);
  const shot=scene.shots[shotIndex],first=startAt(scene,shotIndex),total=startAt(scene);
  const row=projectionPlate(source,context);
  if(!row||row.clip.disabled)throw Error('Choose a source clip for tracking.');
  const {fps}=source,{width,height}=projectDimensions(source),aspect=width/height;
  const overlay=context.edit?source.overlays?.find(c=>c.id===context.clipId):undefined;
  const speed=overlay?clipSpeed(overlay):1;
  // A split Camera Lab plate starts at zero in its own MP4, but the linked
  // shot may start many seconds earlier. Restore the original camera clock.
  const plate=source.explainer?.rows.find(r=>'exv_'+r.id===row.clip.id)?.picture;
  const cameraHead=plate?.kind==='camera'&&plate.sceneId===scene.id&&plate.shotId===shot.id?
    frameToSeconds(plate.inFrame??0,source.explainer.fps):0;
  const head=frameToSeconds(context.offsetFrame-Math.round(row.offset*fps),fps);
  const camera=new T.PerspectiveCamera(45,aspect,.035,120),ray=new T.Raycaster();
  const geometry=blockGeometries(),material=new T.MeshBasicMaterial({side:T.DoubleSide});
  const roots=new Map<number,T.Group>();
  const blockers:T.Mesh[]=[];
  const bounds=new T.Box3(),point=new T.Vector3();
  let lastPose='';
  const actors=[ACTOR,...scene.extras.map((_,i)=>i)];
  function setup(u:number){
    const pose=actors.map(i=>poseAt(scene,i,u)).join('/');
    if(pose===lastPose)return;
    lastPose=pose;
    roots.clear();blockers.length=0;bounds.makeEmpty();
    for(const b of blocks(scene,u,true)){
      if(!b.role)continue;
      const index=blockOwner(b);
      if(index!=null&&!visibleObject(scene,index))continue;
      const mesh=new T.Mesh(geometry[b.kind],material);
      mesh.scale.fromArray(b.size);
      mesh.rotation.set(b.rot[0],b.rot[1],b.rot[2],'YXZ');
      mesh.position.fromArray(b.p);
      if(index==null)mesh.updateMatrixWorld();
      else{
        let root=roots.get(index);
        if(!root){root=new T.Group();sizeRoot(root,scene,index);roots.set(index,root);}
        mesh.position.sub(new T.Vector3().fromArray(blockOrigin(scene,index)));
        root.add(mesh);
        if(index===subject.index){
          mesh.updateMatrix();
          if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
          bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix));
        }
      }
      if(index!==subject.index)blockers.push(mesh);
    }
    if(bounds.isEmpty())throw Error(lostTarget);
  }
  const hidden:ScreenSample=[0,0,1];
  function sample(f:number):ScreenSample{
    const overlayTime=(frameToSeconds(f,fps)-(overlay?.start??0))/speed;
    const time=head+overlayTime;
    const frame=Math.round((cameraHead+row.clip.start+time*clipSpeed(row.clip))*fpsExact(scene.fps))+link.shift;
    if(frame<0||frame>=shot.frameCount||time<-.5/fps||time>=row.duration-.1/fps)return hidden;
    const u=(first+frame)/(total-1);
    const view=cameraAt(scene,shot,frame/(shot.frameCount-1));
    setCamera(camera,view);
    setup(u);
    for(const [index,root] of roots){
      placeRoot(root,scene,index,u,view.at,undefined);
      root.updateMatrixWorld(true);
    }
    point.copy(bounds.max).sub(bounds.min);
    point.x*=link.anchor[0]/100;point.y*=link.anchor[1]/100;point.z*=link.anchor[2]/100;
    point.add(bounds.min).applyMatrix4(roots.get(subject.index).matrixWorld);
    const p=point.clone().project(camera);
    if(![p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=1))return hidden;
    const x=50+50*p.x*Math.min(1,view.aspect/aspect);
    const y=50-50*p.y*Math.min(1,aspect/view.aspect);
    const screen=mapFrame(row.clip,time,row.duration,aspect,x,y);
    if(!screen.visible||screen.x<0||screen.x>100||screen.y<0||screen.y>100)return hidden;
    const local=overlay?mapFrame(overlay,Math.max(0,overlayTime),clipDuration(overlay,fps),aspect,screen.x,screen.y,true):screen;
    if(!local.visible)return hidden;
    ray.setFromCamera(new T.Vector2(p.x,p.y),camera);
    ray.near=camera.near;ray.far=camera.position.distanceTo(point)-.0001;
    const blocked=blockers.some(mesh=>ray.intersectObject(mesh,false).length>0);
    return [percent(local.x),percent(local.y),blocked?2:0];
  }
  try{return Array.from({length:context.request.frames},(_,f)=>sample(f));}
  finally{geometry.forEach(g=>g.dispose());material.dispose();}
}
