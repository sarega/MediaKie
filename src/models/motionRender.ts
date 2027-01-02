import type {MotionRef} from './motionDocument';
import type {ProductionAsset,ProductionSequence} from './assets';
import {motionContext} from './motion';
import {sequenceLayout} from './sequence';
import {fpsExact,fpsRational,type SequenceFps} from './timebase';
export const motionProfiles=['preview','draft','movie','alpha','webm'] as const;
export type MotionProfile=typeof motionProfiles[number];
export type MotionIntent=MotionRef&{rowId:string;profile:MotionProfile};
export type MotionRender=MotionIntent&{
  version:1;engine:string;stamp:string;digest:string;jobId:string;frames:number;
  fps:{num:number;den:number};baseRevision:number;inputs:{id:string;digest:string}[];
};
export function motionOutput(size:{width:number;height:number},frames:number,fps:SequenceFps,profile:MotionProfile){
  const preview=profile==='preview'||profile==='draft';
  const scale=preview?Math.min(1,640/Math.max(size.width,size.height)):1;
  const rate=preview?{num:profile==='preview'?15:24,den:1}:fpsRational(fps);
  return {width:2*Math.round(size.width*scale/2),height:2*Math.round(size.height*scale/2),
    rate:{num:rate.num,den:rate.den},frames:preview?Math.max(1,Math.round(frames*rate.num/fpsExact(fps))):frames};
}

// Use the same frame boundaries in the picker and at publication.
export function motionShots(q:ProductionSequence,frames:number){
  if(q.trackStates?.V1?.locked)return [];
  return sequenceLayout(q.clips,q.fps).filter(s=>!s.clip.disabled&&!s.clip.locked&&
    Math.round((s.offset+s.duration)*q.fps)-Math.round(s.offset*q.fps)>=frames);
}

// Replacement is opt-in and restricted to a matching shot in the same
// source lineage. motionContext also checks the clip and track locks.
export function replaceableOverlays(q:ProductionSequence,assets:ProductionAsset[],assetId:string){
  const media=new Map(assets.map(a=>[a.id,a]));
  const render=media.get(assetId)?.motionRender;
  if(render?.profile!=='alpha')return [];
  return (q.overlays??[]).filter(clip=>{
    const old=media.get(clip.assetId)?.motionRender;
    return clip.assetId!==assetId&&old?.profile==='alpha'&&old.id===render.id&&old.rowId===render.rowId&&
      old.frames===render.frames&&clip.motionSource?.frames===render.frames&&motionContext(q,clip.id,0)?.edit===true;
  });
}
