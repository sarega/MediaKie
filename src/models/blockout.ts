import { createLocalId } from '../lib/localId';
import { applyObjectPlan, validObjectContext, validObjectPlan, type ObjectContext, type ObjectPlan } from './objectDirection';
import { ACTOR, MAIN_PROP, POSTER } from './stageMotion';
import { kit, placeItem, targetIndex } from './setPresets';
import { fpsExact, SUPPORTED_FPS, type SequenceFps } from './timebase';
import { isProjectRatio, type ProjectRatio } from './projectFormat';
import { focusPoint, gates, makeCameraScene, startAt, timelineAt, validateCameraScene,
  type CameraFormat, type CameraScene, type CameraShot, type CameraKey, type AimLock } from './cameraLab';

// The model can describe a shot. Scene, item and camera identities always
// belong to the editor. No model output can refer to a file or saved asset.
type XYZ = [number,number,number];
type Aim = Pick<CameraShot,'subject'|'targetId'|'targetIndex'>;
export type View = { width:number; orbit:number; height:number; anchor?:AimLock['anchor'] };
export type LensPlan = { mm:number; from:View; to?:View|null };
type Take = LensPlan & { name:string; beat:string; seconds:number; subject:string };
export const propKinds=['case','projector','bench','box','cone','cylinder','ball'] as const;
export const availableKit=kit.filter(k=>k.kind!=='glb'&&k.kind!=='gnm');
export type BlockoutPlan = {
  title:string; idea:string; stage:'cinema'|'empty'; night:boolean;
  lead:{name:string;x:number;z:number};
  prop:{kind:typeof propKinds[number];x:number;z:number;yaw:number;height:number};
  objects:{id:string;kind:string;name:string;at:XYZ;end?:XYZ|null;size?:XYZ|null;color?:string|null;yaw?:number}[];
  shots:Take[];
  staging?:{subject:string;direction:ObjectPlan}[]|null;
};
export type BlockoutProposal = {kind:'blockout';plan:BlockoutPlan} | {kind:'reframe';camera:LensPlan} |
  {kind:'object';direction:ObjectPlan};
type Format = {fps:SequenceFps;ratio:ProjectRatio};
type Framing = {mm:number; width:number; height:number; orbit:number; pivot:number};
// This is the entire camera context shared for a note. No names, project IDs,
// URLs, shot text, source images or other shots are passed to the provider.
export type ShotContext = {gate:number;shot:number;frame:number;first:number;last:number;
  subject:string;anchor:AimLock['anchor'];start:Framing;end:Framing};
export type BlockoutContext = Format & {canAdd:boolean; selected:ShotContext;object?:ObjectContext};
export type BlockoutRequest = Format & ({kind:'blockout'}|{kind:'reframe';selected:ShotContext}|{kind:'object';selected:ObjectContext});
export const invalidBlockout='The assistant returned an invalid 3D plan. The scene is unchanged.';
function check(ok:unknown):asserts ok { if(!ok)throw Error(invalidBlockout); }
function exact(obj:unknown,keys:string){
  check(!!obj&&Object.getPrototypeOf(obj)===Object.prototype);
  const allowed=keys.split(' ');
  check(Object.keys(obj).every(k=>allowed.includes(k)));
}
const within=(v:number,a:number,b:number)=>Number.isFinite(v)&&v>=a&&v<=b;
function line(s:string,n:number){
  check(typeof s==='string'&&!!s.trim()&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s));
}
function xyz(v:XYZ){
  check(Array.isArray(v)&&v.length===3&&v.every(Number.isFinite));
}

export function validBlockoutRequest(r:BlockoutRequest){
  try{
    check(r&&(r.kind==='blockout'||r.kind==='reframe'||r.kind==='object')&&SUPPORTED_FPS.includes(r.fps)&&isProjectRatio(r.ratio));
    if(r.kind==='blockout')exact(r,'kind fps ratio');
    else if(r.kind==='object'){
      exact(r,'kind fps ratio selected');
      check(validObjectContext(r.selected,r.fps));
    }
    else{
      exact(r,'kind fps ratio selected');
      const k=r.selected;
      exact(k,'gate shot frame first last subject anchor start end');
      check(gates.includes(k.gate)&&['left','center','right'].includes(k.anchor));
      check([k.shot,k.first,k.frame,k.last].every(Number.isSafeInteger)&&within(k.shot,1,500)&&
        k.first>=0&&k.last>k.first&&k.last<14400*r.fps&&within(k.frame,k.first,k.last));
      check(['actor','prop','sign','moving','glb',...kit.map(v=>v.kind),...propKinds].includes(k.subject));
      for(const p of [k.start,k.end]){
        exact(p,'mm width orbit height pivot');
        check(within(p.mm,14,135)&&within(p.width,.01,60)&&within(p.orbit,-360,360)&&
          within(p.height,-50,60)&&within(p.pivot,0,20));
      }
    }
    return true;
  }catch{return false;}
}
function keyFor(mm:number,frame:View,pivot:number,gate:number):CameraKey {
  exact(frame,'width height orbit anchor');
  check(within(mm,14,135)&&within(frame.width,.05,60)&&within(frame.height,.09,30)&&within(frame.orbit,-360,360));
  check(frame.anchor===undefined||['left','center','right'].includes(frame.anchor));
  const distance=mm*frame.width/gate;
  const sine=(frame.height-pivot)/distance;
  check(within(distance,.4,20)&&Math.abs(sine)<.9998);
  return {mm,d:distance,orbit:frame.orbit,elevation:Math.asin(sine)*180/Math.PI,
    pan:0,tilt:0,roll:0,focus:'target',focusM:distance,fstop:8,curve:'smooth'};
}
function framing(p:LensPlan,y0:number,y1:number,gate:number,defaultAnchor:AimLock['anchor']='center'){
  const start=keyFor(p.mm,p.from,y0,gate);
  const end=keyFor(p.mm,p.to??p.from,y1,gate);
  const anchor=p.from.anchor??defaultAnchor;
  check((!p.to?.anchor||p.to.anchor===anchor)&&Math.abs(start.orbit-end.orbit)<=135);
  return {start,end,anchor};
}
function rig(scene:CameraScene,aim:Aim,p:LensPlan,first:number,last:number,total:number,anchor?:AimLock['anchor']){
  const y=(frame:number)=>focusPoint(scene,aim.subject,frame/(total-1),targetIndex(scene,aim))[1];
  const f=framing(p,y(first),y(last),scene.gate,anchor);
  return {...aim,aimLock:{...aim,anchor:f.anchor},start:f.start,end:f.end,mode:'manual' as const,smooth:'ease' as const};
}

export function compileBlockout(plan:BlockoutPlan,format:CameraFormat):CameraScene {
  exact(plan,'title idea stage night lead prop objects shots staging');
  exact(plan.lead,'name x z');exact(plan.prop,'kind x z yaw height');
  check(['cinema','empty'].includes(plan.stage)&&typeof plan.night==='boolean');
  line(plan.title,100);line(plan.idea,500);line(plan.lead.name,60);
  check(propKinds.includes(plan.prop.kind)&&Array.isArray(plan.objects)&&plan.objects.length<=48);
  check(Array.isArray(plan.shots)&&plan.shots.length>=1&&plan.shots.length<=24);
  let scene=makeCameraScene(format);
  const template=scene.shots[0];
  const {kind,...prop}=plan.prop;
  Object.assign(scene,{title:plan.title,idea:plan.idea,set:plan.stage,night:plan.night,actor:plan.lead.name,
    ax:plan.lead.x,az:plan.lead.z,prop:{...prop,type:kind},shots:[],guideLabels:false});
  const targets=new Map<string,Aim>([['lead',{subject:'actor'}],['prop',{subject:'prop'}]]);
  if(plan.stage==='cinema')targets.set('poster',{subject:'sign'});
  for(const obj of plan.objects){
    exact(obj,'id kind name at end size color yaw');
    check(typeof obj.id==='string'&&/^[a-zA-Z][\w-]{0,31}$/.test(obj.id)&&obj.id!=='poster'&&!targets.has(obj.id));
    line(obj.name,80);
    const preset=availableKit.find(v=>v.kind===obj.kind);
    check(preset);
    xyz(obj.at);if(obj.end!=null)xyz(obj.end);if(obj.size!=null)xyz(obj.size);
    if(obj.yaw!==undefined)check(within(obj.yaw,-180,180));
    if(obj.color!=null)check(typeof obj.color==='string'&&/^#[\da-f]{6}$/i.test(obj.color));
    const [x,y,z]=obj.at,[ex,ey,ez]=obj.end??obj.at,[w,h,d]=obj.size??preset.size;
    check(within(ex,-10,10)&&within(ey,0,6)&&within(ez,-5,14));
    const item=placeItem(preset,obj.name,scene.extras.length);
    scene.extras.push({...item,x,y,z,w,h,d,yaw:obj.yaw??0,
      color:obj.color?parseInt(obj.color.slice(1),16):preset.color,dx:ex-x,dy:ey-y,dz:ez-z});
    targets.set(obj.id,{subject:'moving',targetId:item.id});
  }
  // Round cumulative cut positions once, including rational project rates.
  let seconds=0;
  const ends=plan.shots.map(take=>{
    exact(take,'name beat seconds subject mm from to');
    line(take.name,80);line(take.beat,300);
    check(within(take.seconds,.25,60));
    seconds+=take.seconds;
    return Math.round(seconds*fpsExact(scene.fps));
  });
  check(seconds<=60.000001);
  // The duration is needed for absolute object keys. Solve the lens only
  // after staging so a high flying target has its true pivot at each cut.
  scene.shots=ends.map((n,i)=>({...template,id:createLocalId(),frameCount:n-(ends[i-1]??0)}));
  validateCameraScene(scene);
  if(plan.staging!=null){
    check(Array.isArray(plan.staging)&&plan.staging.length<=51);
    const assigned=new Set<string>();
    for(const note of plan.staging){
      exact(note,'subject direction');
      const aim=targets.get(note.subject);
      check(aim&&!assigned.has(note.subject));
      assigned.add(note.subject);
      const index=aim.subject==='actor'?ACTOR:aim.subject==='prop'?MAIN_PROP:aim.subject==='sign'?POSTER:targetIndex(scene,aim);
      scene=applyObjectPlan(scene,index,0,note.direction);
    }
  }
  scene.shots=plan.shots.map((take,i)=>{
    const aim=targets.get(take.subject);
    check(aim);
    const first=ends[i-1]??0;
    return {id:scene.shots[i].id,name:take.name,action:take.beat,frameCount:ends[i]-first,
      ...rig(scene,aim,take,first,ends[i]-1,ends.at(-1))};
  });
  validateCameraScene(scene);
  return scene;
}

export function reviseBlockout(scene:CameraScene,frame:number,camera:LensPlan):CameraScene {
  exact(camera,'mm from to');
  check(Number.isInteger(frame)&&within(frame,0,startAt(scene)-1));
  const {i,k,first,last}=timelineAt(scene,frame);
  const {subject,targetId,targetIndex}=k.aimLock??k;
  const aim:Aim={subject,...(targetId!==undefined&&{targetId}),...(targetIndex!==undefined&&{targetIndex})};
  // A note replaces the selected camera path only. The existing shot binding,
  // duration, text and staging survive, as do all other shots and keys.
  const next:CameraShot={id:k.id,name:k.name,action:k.action,frameCount:k.frameCount,
    ...rig(scene,aim,camera,first,last,startAt(scene),k.aimLock?.anchor)};
  const result={...scene,shots:scene.shots.map((shot,j)=>j===i?next:shot)};
  validateCameraScene(result);
  return result;
}

export function parseBlockout(raw:string,req:BlockoutRequest):BlockoutProposal {
  try{
    check(raw.length<=100000&&validBlockoutRequest(req));
    const data=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'').trim());
    if(req.kind==='blockout'){
      // The Studio applies its actual raster locally. Use a valid bounded
      // format here only to verify the proposed geometry and shot timing.
      compileBlockout(data,{ratio:'16:9',resolution:'720p',fps:req.fps});
      return {kind:req.kind,plan:data};
    }
    if(req.kind==='object'){
      check(validObjectPlan(data,req.selected));
      return {kind:'object',direction:data};
    }
    exact(data,'mm from to');
    const {start,end,gate,anchor}=req.selected;
    framing(data,start.pivot,end.pivot,gate,anchor);
    return {kind:req.kind,camera:data};
  }catch{throw Error(invalidBlockout);}
}
