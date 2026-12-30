import {compileBlockout,reviseBlockout,type BlockoutContext,type BlockoutProposal} from '../../models/blockout';
import {round,startAt,timelineAt,MAX_WORKSHOP_SCENES,type CameraScene} from '../../models/cameraLab';
import {targetIndex} from '../../models/setPresets';
import {cameraAt} from './camera';
import {centreAt} from '../../models/stageMotion';
import {poseSize} from '../../models/objectTransform';
import { applyObjectPlan, selectedObject } from '../../models/objectDirection';

export function blockoutContext(s:CameraScene,frame:number,count:number,index?:number,up:'Y'|'Z'='Y'):BlockoutContext {
  const {i,k,first,last}=timelineAt(s,frame);
  const aim=k.aimLock??k;
  const subject=aim.subject==='moving'?s.extras[targetIndex(s,aim)]?.kit??'moving':
    aim.subject==='prop'?s.prop.type:aim.subject;
  const sample=(t:number)=>{
    const v=cameraAt(s,k,t);
    return {mm:round(v.focal,4),width:round(v.frameWidth,4),height:round(v.at[1],4),
      orbit:round(v.orbit,4),pivot:round((v.lockPoint??v.target)[1],4)};
  };
  const object=index!=null&&selectedObject(s,index,frame,cameraAt(s,k,(frame-first)/(last-first)).at,up);
  return {canAdd:count<MAX_WORKSHOP_SCENES,fps:s.fps,ratio:s.ratio,...(object&&{object}),
    selected:{gate:s.gate,shot:i+1,frame,first,last,subject,anchor:k.aimLock?.anchor??'center',
      start:sample(0),end:sample(1)}};
}

export function prepareBlockout(base:CameraScene,frame:number,proposal:BlockoutProposal,selection?:number) {
  if(proposal.kind==='object') {
    const current=timelineAt(base,frame);
    const scene=applyObjectPlan(base,selection,frame,proposal.direction,
      s=>cameraAt(s,s.shots[current.i],current.t).at);
    const {marks,action,facing,size,visible}=proposal.direction;
    const previewAt=action?.frame??(action||facing||size||visible!=null||!marks.length||marks.some(m=>m.frame===frame)
      ? frame : marks[0].frame);
    return {base,scene,revision:true,object:selection,first:0,last:startAt(base)-1,frame,previewAt};
  }
  const revision=proposal.kind==='reframe';
  const scene=revision?reviseBlockout(base,frame,proposal.camera):compileBlockout(proposal.plan,base);
  const current=timelineAt(base,frame);
  const first=revision?current.first:0;
  const last=revision?current.last:startAt(scene)-1;
  // Inspect the actual interpolated path, including motion between the keys.
  // All arithmetic and project writes are owned by Studio, never the assistant.
  for(const shot of revision?[scene.shots[current.i]]:scene.shots){
    for(let f=0;f<shot.frameCount;f++){
      const pose=cameraAt(scene,shot,f/(shot.frameCount-1));
      if(!pose.at.every(Number.isFinite)||pose.subjectDepth<=.08||pose.warnings.length)throw Error('Camera out of bounds');
    }
  }
  return {base,scene,revision,first,last,frame:revision?frame:0};
}
export type BlockoutPreview=ReturnType<typeof prepareBlockout>;

// The before/after comparison uses a common framing. Its lens is temporary,
// and the real shot eye still drives Follow camera in both renders.
export function objectReviewFrame(draft:BlockoutPreview,frame:number) {
  const {base,scene,object:index,last}=draft;
  if(index==null)return;
  const u=frame/last, a=centreAt(base,index,u), b=centreAt(scene,index,u);
  const radius=(s:CameraScene)=>Math.hypot(...poseSize(s,index,u))/2;
  const view=timelineAt(base,frame);
  return {
    centre:a.map((v,i)=>(v+b[i])/2),
    radius:Math.max(radius(base),radius(scene))+Math.hypot(...a.map((v,i)=>v-b[i]))/2,
    rotation:cameraAt(base,view.k,view.t).rot,
  };
}
