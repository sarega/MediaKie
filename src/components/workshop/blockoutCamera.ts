import {compileBlockout,reviseBlockout,type BlockoutContext,type BlockoutProposal} from '../../models/blockout';
import {round,startAt,timelineAt,MAX_WORKSHOP_SCENES,type CameraScene} from '../../models/cameraLab';
import {targetIndex} from '../../models/setPresets';
import {cameraAt} from './camera';

export function blockoutContext(s:CameraScene,frame:number,count:number):BlockoutContext {
  const {i,k,first,last}=timelineAt(s,frame);
  const aim=k.aimLock??k;
  const subject=aim.subject==='moving'?s.extras[targetIndex(s,aim)]?.kit??'moving':
    aim.subject==='prop'?s.prop.type:aim.subject;
  const sample=(t:number)=>{
    const v=cameraAt(s,k,t);
    return {mm:round(v.focal,4),width:round(v.frameWidth,4),height:round(v.at[1],4),
      orbit:round(v.orbit,4),pivot:round((v.lockPoint??v.target)[1],4)};
  };
  return {canAdd:count<MAX_WORKSHOP_SCENES,fps:s.fps,ratio:s.ratio,
    selected:{gate:s.gate,shot:i+1,frame,first,last,subject,anchor:k.aimLock?.anchor??'center',
      start:sample(0),end:sample(1)}};
}

export function prepareBlockout(base:CameraScene,frame:number,proposal:BlockoutProposal) {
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
