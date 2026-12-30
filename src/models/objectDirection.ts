import { startAt, timelineAt, validateCameraScene, type CameraScene } from './cameraLab';
import { ACTOR, MAIN_PROP, POSTER, controlOf, faceEye, followCamera, personAt, poseAt, poses,
  putControlKey, showObject, visibleObject, sizeObject, sizeOf, validRotation, validSize, type BodyPose } from './objectTransform';
import { baseAt, groundObject, objectAngles, putBase, stageLimit, validXYZ, verticalAction, type XYZ } from './stageMotion';
import { kitKinds } from './setPresets';

// The provider never receives an object ID, user-entered name, mesh, path,
// script or arbitrary scene. Selection and eye position stay with the editor.
export type ObjectContext = {
  kind: string; human:boolean; frame:number; end:number; shot:number; first:number; last:number;
  up:'Y'|'Z'; at:XYZ; rotation:XYZ; size:XYZ; pose:BodyPose; following:boolean; visible:boolean; group:number;
};
export type ObjectMark = {frame:number; at?:XYZ|null; rotation?:XYZ|null; pose?:BodyPose|null};
export type ObjectPlan = {
  visible?:boolean|null;
  size?:XYZ|null;
  facing?:'once'|'camera'|'manual'|null;
  action?:{kind:'floor'|'jump'|'fall';frame?:number|null;height:number;duration:number}|null;
  marks:ObjectMark[];
};
export function selectedObject(s: CameraScene,index:number,frame:number,eye:number[],up:'Y'|'Z'):ObjectContext {
  if(index==null||!Number.isInteger(index)||index<POSTER||index>=s.extras.length||
      (index===POSTER&&s.set!=='cinema'))return;
  const end=startAt(s)-1,u=frame/end,{i,first,last}=timelineAt(s,frame);
  const item=s.extras[index];
  return {kind:index===ACTOR?'actor':index===MAIN_PROP?s.prop.type:index===POSTER?'poster':item.kit??
      ['box','cylinder','sphere','cone','panel'][item.shape],
    human:personAt(s,index),frame,end,shot:i+1,first,last,up,at:baseAt(s,index,u),rotation:objectAngles(s,index,u,eye),
    visible:visibleObject(s,index),size:sizeOf(s,index),pose:poseAt(s,index,u),following:!!controlOf(s,index)?.faceCamera,
    group:item?.group?s.extras.filter(p=>p.group===item.group).length:1};
}
const fields=(v:unknown,allowed:string)=>!!v && typeof v==='object' && Object.getPrototypeOf(v)===Object.prototype
  && Object.keys(v).every(k=>allowed.split(' ').includes(k));
const frameIn=(v:number,a:number,b:number)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const validBase=(v:XYZ)=>validXYZ(v,stageLimit)&&v[1]>=0;
export function validObjectContext(c:ObjectContext,fps:number) {
  return fields(c,'kind human frame end shot first last up at rotation size pose following visible group') &&
    ['actor','poster','ball','projector','case','bench',...kitKinds].includes(c.kind)&&
    c.human===['actor','man','woman','child','figure','gnm'].includes(c.kind)&&
    frameIn(c.end,1,14400*fps)&&frameIn(c.shot,1,500)&&frameIn(c.group,1,48)&&
    frameIn(c.first,0,c.end-1)&&frameIn(c.last,c.first+1,c.end)&&frameIn(c.frame,c.first,c.last)&&
    (c.up==='Y'||c.up==='Z')&&validBase(c.at)&&validRotation(c.rotation)&&validXYZ(c.size,100)&&
    c.size.every(n=>n>0)&&poses.includes(c.pose)&&typeof c.following==='boolean'&&typeof c.visible==='boolean';
}
export function validObjectPlan(p:ObjectPlan,c:Pick<ObjectContext,'frame'|'end'|'human'>,draft=false) {
  if(!fields(p,'size facing action marks visible') || !Array.isArray(p.marks)||p.marks.length>64 ||
    (!p.marks.length && p.visible==null && p.size==null && p.facing==null && p.action==null))return false;
  if(p.visible!=null && typeof p.visible!=='boolean')return false;
  if(p.size!=null&&!validSize(p.size))return false;
  if(p.facing!=null&&(!['once','camera','manual'].includes(p.facing)||draft&&p.facing==='once'))return false;
  const a=p.action;
  const start=a?.frame??c.frame;
  if(a!=null&&(!fields(a,'kind frame height duration')||!['floor','jump','fall'].includes(a.kind)||
    !frameIn(start,0,c.end)||!Number.isFinite(a.height)||a.height<0||a.height>stageLimit||
    !frameIn(a.duration,a.kind==='floor'?0:a.kind==='jump'?2:1,c.end-start)||
    (a.kind==='floor'?(a.height!==0||a.duration!==0):a.height===0)))return false;
  return p.marks.every((k,i)=>fields(k,'frame at rotation pose') && frameIn(k.frame,0,c.end)&&
    (!i||k.frame>p.marks[i-1].frame)&&(k.at!=null||k.rotation!=null||k.pose!=null)&&
    (k.at==null||validBase(k.at))&&(k.rotation==null||validRotation(k.rotation))&&
    (k.pose==null||c.human&&poses.includes(k.pose)));
}
export function applyObjectPlan(s:CameraScene,index:number,frame:number,plan:ObjectPlan,
    camera?:(scene:CameraScene)=>number[]) {
  const end=startAt(s)-1, u=frame/end;
  const fail=()=>{throw Error('Invalid object direction.');};
  if(!Number.isInteger(index)||index<POSTER||index>=s.extras.length||index===POSTER&&s.set!=='cinema'||
    !frameIn(frame,0,end)||!validObjectPlan(plan,{frame,end,human:personAt(s,index)},!camera))fail();
  let next=s;
  const set=(value:CameraScene)=>{
    if(value===next)fail();
    next=value;
  };
  if(plan.visible!=null)set(showObject(next,index,plan.visible));
  if(plan.size)set(sizeObject(next,index,plan.size));
  if(plan.facing)set(followCamera(next,index,plan.facing==='camera'));
  for(const k of plan.marks) {
    if(k.pose)set(putControlKey(next,index,k.frame,'pose',k.pose));
    if(k.rotation)set(putControlKey(next,index,k.frame,'rotation',k.rotation));
    if(k.at)set(putBase(next,index,k.frame,k.at,true));
  }
  const a=plan.action;
  if(a){
    const start=a.frame??frame;
    set(a.kind==='floor'?groundObject(next,index,start):verticalAction(next,index,start,a.kind,a.height,a.duration));
  }
  if(plan.facing==='once'||(plan.facing==='manual'&&controlOf(s,index)?.faceCamera&&!plan.marks.some(k=>k.rotation))){
    if(!camera)fail();
    const eye=camera(next);
    const r=faceEye(objectAngles(next,index,u,eye),baseAt(next,index,u),eye);
    set(putControlKey(next,index,frame,'rotation',r));
  }
  validateCameraScene(next);
  return next;
}
