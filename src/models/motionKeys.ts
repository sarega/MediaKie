import type {MotionCue} from './motion';
import {fields,integer} from './motionData';

export type MotionEnd={x:number;y:number;ease:'linear'|'out';alpha?:number};
export type LayerKey=MotionEnd&{frame:number};
export const maxLayerKeys=16;
const point=(v:any,at=false)=>fields(v,['x','y','ease',...(at?['frame']:[]),...(v?.alpha===undefined?[]:['alpha'])])&&
  integer(v.x,0,100)&&integer(v.y,0,100)&&(v.alpha===undefined||integer(v.alpha,0,100))&&
  (v.ease==='linear'||v.ease==='out');
export function validLayerKeys(c:any){
  return (c.alpha===undefined||integer(c.alpha,0,100))&&(c.end===undefined||point(c.end))&&
    (c.keys===undefined||c.end&&Array.isArray(c.keys)&&c.keys.length>0&&c.keys.length<=maxLayerKeys&&
      c.keys.every((v:any,i:number)=>point(v,true)&&integer(v.frame,1,c.duration-2)&&(!i||v.frame>c.keys[i-1].frame)));
}

// Intermediate keys are relative integer frames. The cue endpoints remain
// compatible with the original two-point Motion source.
export function layerAt(c:MotionCue,frame:number){
  const f=Math.max(0,Math.min(c.duration-1,frame-c.start));
  let left={frame:0,x:c.x,y:c.y,alpha:c.alpha??100};
  if(!c.end||f===0)return {x:left.x,y:left.y,alpha:left.alpha};
  for(const right of [...c.keys??[],{...c.end,frame:c.duration-1}]){
    const alpha=right.alpha??c.alpha??100;
    if(f<=right.frame){
      const t=(f-left.frame)/(right.frame-left.frame);
      const k=right.ease==='out'?1-(1-t)**3:t;
      return {x:left.x+(right.x-left.x)*k,y:left.y+(right.y-left.y)*k,alpha:left.alpha+(alpha-left.alpha)*k};
    }
    left={...right,alpha};
  }
  return {x:c.x,y:c.y,alpha:c.alpha??100};
}
export function changePosition(c:MotionCue,frame:number,change:Partial<MotionEnd>):Partial<MotionCue>{
  const f=frame-c.start;
  if(f<=0||!c.end){
    const {ease,...position}=change;
    return position;
  }
  if(f>=c.duration-1)return {end:{...c.end,...change}};
  const keys=c.keys??[];
  const prior=keys.find(k=>k.frame===f);
  if(!prior&&keys.length>=maxLayerKeys)return {};
  const at=layerAt(c,frame);
  const key:LayerKey={frame:f,x:Math.round(at.x),y:Math.round(at.y),alpha:Math.round(at.alpha),ease:'linear',...prior,...change};
  return {keys:[...keys.filter(k=>k.frame!==f),key].sort((a,b)=>a.frame-b.frame)};
}
export function withTiming(c:MotionCue,edit:Partial<MotionCue>):MotionCue{
  const next={...c,...edit};
  for(const key of Object.keys(edit))if(next[key]===undefined)delete next[key];
  if(c.keys&&c.duration!==next.duration&&next.keys===c.keys){
    // Clamp after rounding, always preserving the order and uniqueness of keys.
    if(next.duration<c.keys.length+2)throw Error('Remove intermediate keyframes before shortening this layer.');
    let last=0;
    next.keys=c.keys.map((key,i)=>{
      const scaled=Math.round(key.frame*(next.duration-1)/(c.duration-1));
      last=Math.min(next.duration-c.keys.length+i-1,Math.max(last+1,scaled));
      return {...key,frame:last};
    });
  }
  return next;
}
