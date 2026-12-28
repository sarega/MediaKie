import type {SequenceClip,ProductionSequence} from './assets';
import {clipFlipTransform,clipTransformAt,clipDuration} from './sequence';
import {extraLanes,visualLanes,points,valueAt,editLane,type ExtraLane,type Axis} from './automation';

export type FrameGeometry=Record<ExtraLane,number>;
export const needsGeometry=(clip:SequenceClip)=>!!clip.visualKeys||extraLanes.some(k=>clip[k]!==undefined&&clip[k]!== (k==='opacity'?1:0));
export const geometryRecipe=(c:SequenceClip)=>needsGeometry(c)?{...Object.fromEntries(extraLanes.filter(k=>c[k]!==undefined).map(k=>[k,c[k]])),visualKeys:c.visualKeys}:{};
export function nativeLanes(c:SequenceClip){
  const entries=visualLanes.flatMap(k=>{
    const keys=points(c,k);
    return keys.length?[[k,keys]]:extraLanes.includes(k as ExtraLane)&&c[k]!==undefined?[[k,[{time:0,value:c[k]}]]]:[];
  });
  return entries.length?{lanes:Object.fromEntries(entries)}:{};
}
export function geometryAt(c:SequenceClip,t:number):FrameGeometry{
  return Object.fromEntries(extraLanes.map(k=>[k,valueAt(c,k,t)])) as FrameGeometry;
}
// The origin is the centre of the fitted canvas. Crop in canvas percent first,
// then flip/scale/rotate clockwise around the anchor, then translate.
export function frameStyle(c:SequenceClip,t:number){
  const g=geometryAt(c,t);
  let transform=clipFlipTransform(c);
  if(g.rotation)transform=transform.replace('scale(','rotate('+g.rotation+'deg) scale(');
  return {transform,transformOrigin:(50+g.anchorX)+'% '+(50+g.anchorY)+'%',
    clipPath:'inset('+[g.cropTop,g.cropRight,g.cropBottom,g.cropLeft].join('% ')+'%)'};
}
export function changeAnchor(c:SequenceClip,q:ProductionSequence,lane:'anchorX'|'anchorY',t:number,value:number){
  const [w,h]=q.ratio.split(':').map(Number);
  const delta=value-valueAt(c,lane,t);
  const dx=lane==='anchorX'?delta*w:0,dy=lane==='anchorY'?delta*h:0;
  const {scale,x,y}=clipTransformAt(c,t,clipDuration(c,q.fps));
  const angle=valueAt(c,'rotation',t)*Math.PI/180;
  const sx=scale*(c.flipX?-1:1),sy=scale*(c.flipY?-1:1);
  const nx=x+(dx*sx*Math.cos(angle)-dy*sy*Math.sin(angle)-dx)/w;
  const ny=y+(dx*sx*Math.sin(angle)+dy*sy*Math.cos(angle)-dy)/h;
  if(Math.abs(nx)>100||Math.abs(ny)>100)throw Error('Anchor compensation exceeds the position range.');
  const patch:Partial<SequenceClip>={};
  function set(k:Axis|ExtraLane,v:number){
    const current={...c,...patch};
    if(points(current,k).length)Object.assign(patch,editLane(current,k,t,q.fps,v));
    else patch[k]=v;
  }
  set(lane,value);set('x',nx);set('y',ny);
  return patch;
}
