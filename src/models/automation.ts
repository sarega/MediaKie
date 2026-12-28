import type {SequenceClip,TransformKeyframe} from './assets';

export const axes=['scale','x','y'] as const;
export type Axis=typeof axes[number];
export type Lane=Axis|'volume'|'audioPan';
export type Point={time:number;value:number};
export function points(c:SequenceClip,lane:Lane):Point[]{
  if(lane==='volume')return c.volumeKeys??[];
  if(lane==='audioPan')return c.panKeys??[];
  return (c.keyframes??[]).filter(k=>!k.channels||k.channels.includes(lane))
    .map(k=>({time:k.time,value:k[lane]})).sort((a,b)=>a.time-b.time);
}
export function sampleLane(keys:Point[]|undefined,time:number,base:number){
  if(!keys?.length)return base;
  const i=keys.findIndex(p=>p.time>=time);
  if(i<0)return keys.at(-1)!.value;
  if(!i)return keys[0].value;
  const a=keys[i-1],b=keys[i];
  return a.value+(b.value-a.value)*((time-a.time)/(b.time-a.time));
}
export function valueAt(c:SequenceClip,lane:Lane,time:number){
  return sampleLane(points(c,lane),time,c[lane]??(lane==='scale'?1:0));
}
export function validAudioKeys(c:SequenceClip){
  const valid=(keys:Point[]|undefined,min:number,max:number)=>keys===undefined||
    Array.isArray(keys)&&keys.length<=100&&keys.every((k,i)=>
      Number.isFinite(k?.time)&&k.time>=0&&k.time<=14400&&(!i||k.time>keys[i-1].time)&&
      Number.isFinite(k.value)&&k.value>=min&&k.value<=max);
  return valid(c.volumeKeys,0,2)&&valid(c.panKeys,-100,100);
}
export const allMarkers=(c:SequenceClip)=>[...new Set([...(c.keyframes??[]),...(c.volumeKeys??[]),...(c.panKeys??[])].map(k=>k.time))].sort((a,b)=>a-b);

// Materialize the union for existing renderers. Only authored channels act as anchors on subsequent edits.
export function editLane(c:SequenceClip,lane:Lane,time:number,fps:number,action:'toggle'|'clear'|number):Partial<SequenceClip>{
  const old=points(c,lane), current=valueAt(c,lane,time);
  const next=action==='clear'?[]:old.filter(k=>Math.abs(k.time-time)>.5/fps);
  if(typeof action==='number'||action==='toggle'&&old.length===next.length)
    next.push({time,value:typeof action==='number'?action:current});
  next.sort((a,b)=>a.time-b.time);
  const base=next.length?{}:{[lane]:current};
  if(lane==='volume'||lane==='audioPan')
    return {...base,[lane==='volume'?'volumeKeys':'panKeys']:next.length?next:undefined};
  const curves=axes.map(axis=>axis===lane?next:points(c,axis));
  const times=[...new Set(curves.flat().map(k=>k.time))].sort((a,b)=>a-b);
  const keyframes:TransformKeyframe[]=times.map(t=>{
    const channels=axes.filter((_,i)=>curves[i].some(k=>k.time===t));
    const at=(i:number)=>sampleLane(curves[i],t,axes[i]===lane?current:c[axes[i]]??(i===0?1:0));
    return {time:t,scale:at(0),x:at(1),y:at(2),...(channels.length===3?{}:{channels})};
  });
  return {...base,keyframes:keyframes.length?keyframes:undefined};
}
export function audioSlice(c:SequenceClip,from:number,to=Infinity):Partial<SequenceClip>{
  function slice(keys:Point[]){
    const keep=keys.filter(p=>p.time>=from&&p.time<=to).map(p=>({...p,time:p.time-from}));
    if(keys[0].time<from&&keep[0]?.time!==0)keep.unshift({time:0,value:sampleLane(keys,from,0)});
    if(keys.at(-1)!.time>to&&keep.at(-1)?.time!==to-from)keep.push({time:to-from,value:sampleLane(keys,to,0)});
    return keep;
  }
  return {...(c.volumeKeys?.length?{volumeKeys:slice(c.volumeKeys)}:{}),...(c.panKeys?.length?{panKeys:slice(c.panKeys)}:{})};
}
