import type { CameraScene } from '../../models/cameraLab';
import { clamp, round, startAt } from '../../models/cameraLab';
import { baseAt, objectAngles, putBase, stageLimit, type XYZ } from '../../models/stageMotion';
import { angleLimit, followCamera, putControlKey, scaleObject, sizeObject, sizeOf } from '../../models/objectTransform';
import { axisMove, worldHandle } from './worldView';

export type ObjectTool = 'position'|'rotation'|'size';
type Handle = ReturnType<typeof worldHandle>;

// Change just the specified Euler channel. A heading edit takes over from
// Face camera, while edits to pitch or bank keep a live heading intact.
export function adjustObject(s: CameraScene,index: number,frame: number,eye:number[],tool:ObjectTool,
  axis:number|undefined,amount:number) {
  if (!Number.isFinite(amount)) return s;
  const u=frame/(startAt(s)-1);
  if(tool==='size') {
    if(amount<=0||amount===1)return s;
    if(axis==null)return scaleObject(s,index,amount);
    const dims=sizeOf(s,index).slice() as XYZ;
    const j=axis===2&&[1,2,3].includes(s.extras[index]?.shape)?0:axis;
    dims[j]=clamp(dims[j]*amount,.01,8);
    return sizeObject(s,index,dims);
  }
  if(amount===0)return s;
  if(tool==='rotation'){
    const angles=objectAngles(s,index,u,eye);
    const j=axis??1;
    angles[j]=clamp(round(angles[j]+amount,3),-angleLimit,angleLimit);
    return putControlKey(j===1?followCamera(s,index,false):s,index,frame,'rotation',angles);
  }
  if(axis==null)return s;
  const base=baseAt(s,index,u);
  base[axis]=clamp(base[axis]+amount,axis===1?0:-stageLimit,stageLimit);
  return putBase(s,index,frame,base);
}
export function alongAxis(point:XYZ,axis:number,handle:Handle,dx:number,dy:number) {
  const v=handle.axes[axis];
  if(Math.hypot(v.x,v.y)<handle.unit*.08) {
    const p:XYZ=[...point];
    p[axis]+=(dx-dy)/handle.unit;
    return p;
  }
  return axisMove(point,axis,v,dx,dy);
}

// Orthographic, fixed-pixel projection of an axis ring. Recover angles
// through its 2D basis so dragging an ellipse also turns at a constant rate.
export function ringBasis(handle:Handle,index:number) {
  const a=handle.axes[(index+1)%3], b=handle.axes[(index+2)%3];
  const unit=Math.max(handle.unit,Math.hypot(a.x,a.y),Math.hypot(b.x,b.y));
  const x=a.x/unit,y=a.y/unit,z=b.x/unit,w=b.y/unit;
  const determinant=x*w-z*y;
  return {x,y,z,w,determinant};
}
export function ringAngle(handle:Handle,index:number,x:number,y:number) {
  const m=ringBasis(handle,index);
  if (Math.abs(m.determinant)<.13||Math.hypot(x,y)<6)return null;
  return Math.atan2((y*m.x-x*m.y)/m.determinant,(x*m.w-y*m.z)/m.determinant);
}
export function ringPath(handle:Handle,index:number,radius:number) {
  const m=ringBasis(handle,index);
  const points=Array.from({length:64},(_,i)=>{
    const a=i*Math.PI/32,c=radius*Math.cos(a),s=radius*Math.sin(a);
    return [round(c*m.x+s*m.z,2),round(c*m.y+s*m.w,2)];
  });
  return {d:'M'+points.map(p=>p.join(' ')).join('L')+' Z',points};
}
