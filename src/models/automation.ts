import type {SequenceClip,TransformKeyframe} from './assets';

export const axes=['scale','x','y'] as const;
export const extraLanes=['rotation','opacity','anchorX','anchorY','cropLeft','cropTop','cropRight','cropBottom'] as const;
export const visualLanes=[...axes,...extraLanes] as const;
export const lanes=[...visualLanes,'volume','audioPan'] as const;
export type Axis=typeof axes[number];
export type ExtraLane=typeof extraLanes[number];
export type Lane=typeof lanes[number];
export const laneNames:Record<Lane,string>={scale:'Scale',x:'Position X',y:'Position Y',volume:'Volume',audioPan:'Audio pan',
  opacity:'Opacity',rotation:'Rotation',anchorX:'Anchor X',anchorY:'Anchor Y',cropLeft:'Crop left',cropTop:'Crop top',cropRight:'Crop right',cropBottom:'Crop bottom'};
export const laneBounds:Record<Lane,[number,number]>={scale:[.25,3],x:[-100,100],y:[-100,100],volume:[0,2],audioPan:[-100,100],
  opacity:[0,1],rotation:[-3600,3600],anchorX:[-50,50],anchorY:[-50,50],cropLeft:[0,100],cropTop:[0,100],cropRight:[0,100],cropBottom:[0,100]};
export const presets=['Linear','Ease In','Ease Out','Ease In-Out','Hold'] as const;
export type Bezier=[number,number,number,number];
export type Curve=typeof presets[number]|Bezier;
export type Point={time:number;value:number;curve?:Curve};
export const validCurve=(c:Curve)=>c===undefined||Array.isArray(c)&&c.length===4&&c.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&c[0]<=c[2]&&c[1]<=c[3]||
  !Array.isArray(c)&&presets.includes(c);
export function curveHandles(curve:Curve):Bezier{
  if(Array.isArray(curve))return curve;
  if(curve==='Ease In')return [1/3,0,2/3,1/3];
  if(curve==='Ease Out')return [1/3,2/3,2/3,1];
  if(curve==='Ease In-Out')return [1/3,0,2/3,1];
  return [1/3,1/3,2/3,2/3];
}
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
function cubic(t:number,a:number,b:number){
  const r=1-t;
  return t*(3*r*r*a+t*(3*r*b+t));
}
function parameter(x:number,a:number,b:number){
  if(x===0||x===1)return x;
  let lo=0,hi=1;
  for(let i=0;i<30;i++){
    const mid=(lo+hi)/2;
    if(cubic(mid,a,b)<x)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}
export function ease(curve:Curve|undefined,x:number){
  if(x<=0)return 0;
  if(x>=1)return 1;
  if(curve==='Hold')return 0;
  if(curve==='Ease In')return x*x;
  if(curve==='Ease Out')return x*(2-x);
  if(curve==='Ease In-Out')return x*x*(3-2*x);
  if(Array.isArray(curve))return cubic(parameter(x,curve[0],curve[2]),curve[1],curve[3]);
  return x;
}
// de Casteljau subdivision on the time axis. Each half keeps its original tangent.
function divide(curve:Curve,x:number):[Curve,Curve]{
  if(!curve||curve==='Linear'||curve==='Hold')return [curve,curve];
  const [x1,y1,x2,y2]=curveHandles(curve),u=parameter(x,x1,x2);
  const mix=(a:number,b:number)=>a+(b-a)*u;
  const split=(a:number,b:number)=>{
    const l=mix(0,a),m=mix(a,b),r=mix(b,1),ll=mix(l,m),rr=mix(m,r),p=mix(ll,rr);
    const ratio=(v:number,d:number)=>d>1e-12?clamp(v/d):0;
    return [ratio(l,p),ratio(ll,p),ratio(rr-p,1-p),ratio(r-p,1-p)];
  };
  const a=split(x1,x2),b=split(y1,y2);
  return [[a[0],b[0],a[1],b[1]],[a[2],b[2],a[3],b[3]]];
}
export function points(c:SequenceClip,lane:Lane):Point[]{
  if(lane==='volume')return c.volumeKeys??[];
  if(lane==='audioPan')return c.panKeys??[];
  if(isExtra(lane))return c.visualKeys?.[lane]??[];
  return (c.keyframes??[]).filter(k=>!k.channels||k.channels.includes(lane))
    .map(k=>({time:k.time,value:k[lane],...(k.curves?.[lane]?{curve:k.curves[lane]}:{})})).sort((a,b)=>a.time-b.time);
}
function isExtra(lane:Lane):lane is ExtraLane{return extraLanes.includes(lane as ExtraLane);}
export function sampleLane(keys:Point[]|undefined,time:number,base:number){
  if(!keys?.length)return base;
  const i=keys.findIndex(p=>p.time>=time-1e-9);
  if(i<0)return keys.at(-1)!.value;
  if(!i||Math.abs(keys[i].time-time)<1e-9)return keys[i].value;
  const a=keys[i-1],b=keys[i];
  return a.value+(b.value-a.value)*ease(a.curve,(time-a.time)/(b.time-a.time));
}
export function valueAt(c:SequenceClip,lane:Lane,time:number){
  return sampleLane(points(c,lane),time,c[lane]??(lane==='scale'||lane==='opacity'?1:0));
}
export function validPoints(keys:Point[]|undefined,[min,max]:[number,number]){
  return keys===undefined||Array.isArray(keys)&&keys.length<=100&&keys.every((k,i)=>
    Number.isFinite(k?.time)&&k.time>=0&&k.time<=14400&&(!i||k.time>keys[i-1].time)&&
    Number.isFinite(k.value)&&k.value>=min&&k.value<=max&&validCurve(k.curve));
}
export function validAudioKeys(c:SequenceClip){
  return validPoints(c.volumeKeys,laneBounds.volume)&&validPoints(c.panKeys,laneBounds.audioPan);
}
export function validVisual(c:SequenceClip,audio=false){
  if(c.visualKeys!==undefined&&(audio||!c.visualKeys||typeof c.visualKeys!=='object'||Array.isArray(c.visualKeys)||
    Object.keys(c.visualKeys).some(k=>!isExtra(k as Lane))))return false;
  return extraLanes.every(k=>{
    const [lo,hi]=laneBounds[k],v=c[k];
    return (v===undefined||!audio&&Number.isFinite(v)&&v>=lo&&v<=hi)&&validPoints(c.visualKeys?.[k],laneBounds[k]);
  });
}
export const allMarkers=(c:SequenceClip)=>[...new Set([...(c.keyframes??[]),...(c.volumeKeys??[]),...(c.panKeys??[]),
  ...Object.values(c.visualKeys??{}).flat()].map(k=>k.time))].sort((a,b)=>a-b);

function union(c:SequenceClip,tracks:Point[][]){
  const times=[...new Set(tracks.flat().map(k=>k.time))].sort((a,b)=>a-b);
  const keyframes:TransformKeyframe[]=times.map(t=>{
    const channels=axes.filter((_,i)=>tracks[i].some(k=>k.time===t));
    const at=(i:number)=>sampleLane(tracks[i],t,c[axes[i]]??(i===0?1:0));
    const curves:TransformKeyframe['curves']={};
    axes.forEach((axis,i)=>{const p=tracks[i].find(k=>k.time===t);if(p?.curve)curves[axis]=p.curve;});
    return {time:t,scale:at(0),x:at(1),y:at(2),...(channels.length===3?{}:{channels}),...(Object.keys(curves).length?{curves}:{})};
  });
  return keyframes.length?keyframes:undefined;
}

export function replacePoints(c:SequenceClip,lane:Lane,next:Point[],fallback=valueAt(c,lane,0)):Partial<SequenceClip>{
  const base=next.length?{}:{[lane]:fallback};
  if(lane==='volume'||lane==='audioPan')
    return {...base,[lane==='volume'?'volumeKeys':'panKeys']:next.length?next:undefined};
  if(isExtra(lane)){
    const visualKeys={...c.visualKeys};
    if(next.length)visualKeys[lane]=next;else delete visualKeys[lane];
    return {...base,visualKeys:Object.keys(visualKeys).length?visualKeys:undefined};
  }
  return {...base,keyframes:union({...c,...base},axes.map(axis=>axis===lane?next:points(c,axis)))};
}
export function editLane(c:SequenceClip,lane:Lane,time:number,fps:number,action:'toggle'|'clear'|number):Partial<SequenceClip>{
  const old=points(c,lane),current=valueAt(c,lane,time);
  const match=old.find(k=>Math.abs(k.time-time)<=.5/fps);
  const next=action==='clear'?[]:old.filter(k=>k!==match);
  if(typeof action==='number'||action==='toggle'&&!match)
    next.push({...match,time,value:typeof action==='number'?action:current});
  return replacePoints(c,lane,next.sort((a,b)=>a.time-b.time),current);
}
// A move or paste intentionally replaces the destination key on this lane only.
export function writeKey(c:SequenceClip,lane:Lane,key:Point,fps:number,moveFrom?:number){
  const time=Math.max(0,Math.round(key.time*fps)/fps);
  const next=points(c,lane).filter(k=>Math.abs(k.time-time)>.5/fps&&(moveFrom===undefined||Math.abs(k.time-moveFrom)>.5/fps));
  next.push({...key,time});
  return replacePoints(c,lane,next.sort((a,b)=>a.time-b.time));
}
export function slicePoints(keys:Point[],from:number,to=Infinity):Point[]{
  if(!keys.length)return [];
  const keep=keys.filter(p=>p.time>from+1e-9&&p.time<to-1e-9).map(p=>({...p,time:p.time-from}));
  const left=keys.filter(p=>p.time<=from+1e-9).at(-1);
  if(left){
    const next=keys[keys.indexOf(left)+1];
    const first:Point={time:0,value:sampleLane(keys,from,0)};
    if(next&&left.curve)first.curve=from<=left.time+1e-9?left.curve:divide(left.curve,(from-left.time)/(next.time-left.time))[1];
    keep.unshift(first);
  }
  if(to<=keys.at(-1)!.time+1e-9&&to>from){
    const last=keep.at(-1),end=keys.find(p=>p.time>=to-1e-9)!;
    if(last?.curve&&end.time>to+1e-9)last.curve=divide(last.curve,(to-from-last.time)/(end.time-from-last.time))[0];
    keep.push({time:to-from,value:sampleLane(keys,to,0)});
  }
  return keep;
}
export function audioSlice(c:SequenceClip,from:number,to=Infinity):Partial<SequenceClip>{
  return {...(c.mixRamps?.length?{mixRamps:c.mixRamps.map(r=>({...r,at:r.at-Math.round(from*48000)}))}:{}),
    ...(c.volumeKeys?.length?{volumeKeys:slicePoints(c.volumeKeys,from,to)}:{}),
    ...(c.panKeys?.length?{panKeys:slicePoints(c.panKeys,from,to)}:{})};
}
export function automationSlice(c:SequenceClip,from:number,to=Infinity):Partial<SequenceClip>{
  const patch=audioSlice(c,from,to);
  if(c.keyframes?.length)patch.keyframes=union(c,axes.map(k=>slicePoints(points(c,k),from,to)));
  if(c.visualKeys)patch.visualKeys=Object.fromEntries(Object.entries(c.visualKeys).map(([k,v])=>[k,slicePoints(v,from,to)]));
  return patch;
}
