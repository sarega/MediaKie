import {layerAt} from './motionKeys';
import type {MotionCue} from './motion';
import {fields,identifier,integer} from './motionData';

export type PointKey=[frame:number,x:number,y:number];
// Status is 0 for a visible target, 1 for off screen, 2 for occluded.
export type ScreenSample=[x:number,y:number,status:0|1|2];
export type ObjectLink={
  sceneId:string;shotId:string;objectId:string;anchor:[number,number,number];shift:number;
};
export type FollowPolicy='hide'|'hold'|'manual';
export type FollowTrack={mode:'2d';keys:PointKey[]}|{
  mode:'3d';link:ObjectLink;samples:ScreenSample[];lost:FollowPolicy;keys:PointKey[];
};
const coord=(n:number)=>Number.isFinite(n)&&n>=0&&n<=100;
export const percent=(n:number)=>Math.min(100,Math.max(0,Math.round(n*1000)/1000));
export function validLink(link:any):link is ObjectLink{
  return fields(link,['sceneId','shotId','objectId','anchor','shift'])&&
    [link.sceneId,link.shotId,link.objectId].every(identifier)&&integer(link.shift,-864000,864000)&&
    Array.isArray(link.anchor)&&link.anchor.length===3&&link.anchor.every(coord);
}
export function validTrackData(track:any,frames:number):track is FollowTrack{
  if(!Array.isArray(track?.keys)||track.keys.length>frames||
     !track.keys.every((p,i)=>Array.isArray(p)&&p.length===3&&integer(p[0],0,frames-1)&&
       (!i||p[0]>track.keys[i-1][0])&&coord(p[1])&&coord(p[2])))return false;
  if(track.mode==='2d')return fields(track,['mode','keys'])&&track.keys.length>0;
  return track.mode==='3d'&&fields(track,['mode','link','keys','lost','samples'])&&validLink(track.link)&&
    ['hide','hold','manual'].includes(track.lost)&&Array.isArray(track.samples)&&track.samples.length===frames&&
    track.samples.every(p=>Array.isArray(p)&&p.length===3&&coord(p[0])&&coord(p[1])&&integer(p[2],0,2));
}
export function putPoint(track:FollowTrack,frame:number,x:number,y:number):FollowTrack{
  const key:PointKey=[frame,percent(x),percent(y)];
  return {...track,keys:[...track.keys.filter(k=>k[0]!==frame),key].sort((a,b)=>a[0]-b[0])};
}
export function pointAt(keys:PointKey[],frame:number):ScreenSample|undefined{
  if(!keys.length)return;
  const i=keys.findIndex(k=>k[0]>=frame);
  const b=keys[i<0?keys.length-1:i];
  if(i<=0||b[0]===frame)return [b[1],b[2],0];
  const a=keys[i-1],t=(frame-a[0])/(b[0]-a[0]);
  return [percent(a[1]+(b[1]-a[1])*t),percent(a[2]+(b[2]-a[2])*t),0];
}
export function followAt(cue:MotionCue,frame:number):ScreenSample|undefined{
  const t=cue.follow;
  if(!t)return [cue.toX,cue.toY,0];
  if(t.mode==='2d')return pointAt(t.keys,frame);
  const p=t.samples[frame];
  if(p?.[2]===0)return p;
  if(t.lost==='manual')return pointAt(t.keys,frame);
  if(t.lost==='hold'){
    for(let i=frame-1;i>=0;i--)if(t.samples[i]?.[2]===0)return t.samples[i];
  }
}
export function freezeTarget(c:MotionCue,frame:number):Partial<MotionCue>{
  const point=followAt(c,frame);
  const [x,y]=point??[c.toX,c.toY];
  return {follow:undefined,toX:Math.round(x),toY:Math.round(y)};
}

// The iframe only needs a single resolved point. In particular it never
// receives the stage, script, audio binding or an entire set of baked keys.
export function frameCues(cues:MotionCue[],frame:number){
  return cues.flatMap(original=>{
    const {sync,follow,end,keys,...cue}=original;
    if(end)Object.assign(cue,layerAt(original,frame));
    if(!follow)return [cue];
    const p=followAt({...cue,follow},frame);
    return p?[{...cue,toX:p[0],toY:p[1],attached:true}]:[];
  });
}
