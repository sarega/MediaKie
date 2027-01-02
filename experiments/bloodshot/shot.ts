// Camera Lab and the Workshop Agent own the edit. This optional adapter takes
// a snapshot. Never splice a brief, project path, label or model code into Blood.
import {createHash} from 'node:crypto';
import {Color, Euler, Quaternion} from 'three';
import {parseBlockout, type BlockoutPlan} from '../../src/models/blockout';
import {localBlockout} from '../../src/models/blockoutLocal';
import {makeCameraScene, validateCameraScene, type CameraScene} from '../../src/models/cameraLab';
import {ACTOR, MAIN_PROP, poseSize, visibleObject} from '../../src/models/objectTransform';
import {centreAt, objectAngles} from '../../src/models/stageMotion';
import {blockoutContext,prepareBlockout} from '../../src/components/workshop/blockoutCamera';
import {bake, readSceneFile} from '../../src/components/workshop/camera';

export const example = 'เครื่องบินสองลำบินไล่กัน 1 ช็อต 4 วินาที';
export const request = {kind:'blockout', fps:24, ratio:'16:9'} as const;
export const engine = {
  id:'bloodshot', version:'0.1.2', commit:'51d990d40acee1a1f05b49c5e3b9806cad23548a',
  compiler:'0.0.23', contract:1, template:'coast'
} as const;
export const templateDigest='81d9e8c5228bd2be49f237b88b1b15cc67e7c7df55aa5376edc2579bbb3be23b';
export const sha256 = (input:Uint8Array|string) => createHash('sha256').update(input).digest('hex');

export function devicePlan(brief=example): BlockoutPlan {
  if (!brief.trim() || brief.length>500) throw Error('Enter a brief of 1–500 characters.');
  const proposal=localBlockout(brief,request,'th');
  if (proposal?.kind!=='blockout') throw Error('The on-device Agent did not propose a scene.');
  return proposal.plan;
}

// Same validation and camera solve as Draft Scene. Also accepts a reviewed plan
// from another Harness route. No call to a model, ledger, or project filesystem.
export function fromPlan(plan:unknown): CameraScene {
  const proposal=parseBlockout(JSON.stringify(plan),request);
  const base=makeCameraScene({...request,resolution:'1080p'});
  return prepareBlockout(base,0,proposal).scene;
}
export function reframe(scene:CameraScene,note:string,extraWidth=0):CameraScene {
  if(!Number.isFinite(extraWidth) || extraWidth<0 || extraWidth>.3) throw Error('Allow 0–30% additional frame width.');
  const {selected}=blockoutContext(scene,0,1);
  const proposal=localBlockout(note,{...request,kind:'reframe',selected},'th');
  if (proposal?.kind!=='reframe') throw Error('No on-device reframe proposal for this note.');
  // Explicit framing note reviewed *before* baking. Both passes use the same edit.
  for (const end of [proposal.camera.from,proposal.camera.to]) if(end) end.width*=1+extraWidth;
  return prepareBlockout(scene,0,proposal).scene;
}
// Receipt of a reviewed JSON response follows the same parser and solve as Agent review.
export function reframeRequest(scene:CameraScene){
  return {...request,kind:'reframe',selected:blockoutContext(scene,0,1).selected} as const;
}
export function fromAgentCamera(scene:CameraScene,json:string):CameraScene{
  const proposal=parseBlockout(json,reframeRequest(scene));
  if(proposal.kind!=='reframe')throw Error('Expected a camera proposal.');
  return prepareBlockout(scene,0,proposal).scene;
}

export function fromCamera(data:unknown): CameraScene {
  if (data && typeof data==='object' && ('sceneGLB' in data || 'objectsGLB' in data)) throw Error('Embedded models are outside this pilot.');
  return readSceneFile(data);
}

const decimal=(v:number)=>{
  if (!Number.isFinite(v) || Math.abs(v)>500) throw Error('Invalid or out-of-range shot sample.');
  return v.toFixed(8);
};
const nums=(v:number[])=>v.map(decimal).join(', ');
const vec=(v:number[])=>'v('+nums(v)+')';
function pose(p:number[],q:number[]){
  return 'pose('+vec(p)+', '+vec(q.slice(0,3))+', '+decimal(q[3])+')';
}
function body(scene:CameraScene,index:number,t:number,eye:number[]){
  const [x,y,z]=objectAngles(scene,index,t,eye).map(a=>a*Math.PI/180);
  const q=new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'));
  return pose(centreAt(scene,index,t),q.toArray());
}

export function airframeScale(scene:CameraScene,index:number) {
  const size=poseSize(scene,index,0).map((d,j)=>d/[3.65,.87,4.35][j]);
  if(!size.every(d=>d>=.35 && d<=2)) throw Error('Aircraft scale is outside the trial limits.');
  return size;
}
export function shotSource(scene:CameraScene,template:string) {
  if(sha256(template)!==templateDigest)throw Error('Review changes to the Coast template before use.');
  validateCameraScene(scene);
  if(scene.fps!==24 || scene.ratio!=='16:9' || scene.shots.length!==1 ||
     scene.shots[0].frameCount<24 || scene.shots[0].frameCount>144)
    throw Error('Coast pilot accepts one 1–6 second shot at 24 fps, 16:9.');
  if(scene.set!=='empty' || scene.night || scene.extras.length!==2 ||
     visibleObject(scene,ACTOR)||visibleObject(scene,MAIN_PROP)||
     !scene.extras.every((p,i)=>p.kit==='plane' && visibleObject(scene,i)))
    throw Error('Coast pilot requires two visible planes on the empty daylight stage, without actors or other props.');
  const camera=bake(scene);
  if(camera.width*9!==camera.height*16)throw Error('Unsupported camera dimensions.');
  const shots=camera.cuts[0].samples;
  const frames=shots.length;
  const lines=shots.map(({frame,positionM,quaternion,fovY,focusM,fStop})=>{
    const t=frame/(frames-1);
    const rig=pose(positionM,quaternion);
    const a=body(scene,0,t,positionM),b=body(scene,1,t,positionM);
    const key='Key { eye: '+rig+', leader: '+a+', chaser: '+b+
      ', fov: '+decimal(fovY)+', focus: '+decimal(focusM)+', stop: '+decimal(fStop)+' }';
    return '    '+(frame===frames-1?key:'if i == '+frame+'u64 { return '+key+' }');
  });
  const settings=scene.extras.map((p,i)=>{
    const size=airframeScale(scene,i);
    return 'priv fn airframe_'+i+'() -> Finish { Finish { tint: '+vec(new Color(p.color).toArray())+
      ', scale: '+vec(size)+' } }';
  });
  const data=[
    'priv const FRAMES: u64 = '+frames+'u64',
    'priv const SENSOR_M: f32 = '+decimal(camera.sensor.heightMm/1000),
    ...settings, 'priv fn key(i: u64) -> Key {', ...lines, '}',
  ].join('\n');
  if(template.split('// MEDIAKIE_FLIGHT_DATA').length!==2) throw Error('Wrong film template.');
  const source=template.replace('// MEDIAKIE_FLIGHT_DATA',data);
  return {source, camera, frames, sourceHash:sha256(source)};
}
