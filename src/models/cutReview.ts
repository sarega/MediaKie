import type {ProductionSequence,ProductionAsset} from './assets';
import {sequenceLayout} from './sequence';
import {frameToSeconds,frameToTimecode,secondsToFrame} from './timebase';
import {gapFrame,type LiveScales} from './gapFrames';

export type Side='In'|'Out';
export type ReviewTarget={id:string;side:Side};
export function cutPair(q:ProductionSequence,target:ReviewTarget){
  const layout=sequenceLayout(q.clips,q.fps);
  const index=layout.findIndex(x=>x.clip.id===target.id);
  const at=index+(target.side==='Out'?1:0);
  if(index<0||at<=0||at>=layout.length)return;
  const left=layout[at-1],right=layout[at];
  const leftFrame=secondsToFrame(left.offset+left.duration,q.fps)-1;
  const rightFrame=secondsToFrame(right.offset,q.fps);
  const tc=(frame:number)=>frameToTimecode(frame,q.fps,q.dropFrame);
  return {left,right,leftFrame,rightFrame,leftLabel:tc(leftFrame),rightLabel:tc(rightFrame),
    distance:rightFrame-leftFrame-1,cut:target.side==='In'?rightFrame:leftFrame+1};
}
export function reviewImages(q:ProductionSequence,target:ReviewTarget,assets:ProductionAsset[],scales:LiveScales){
  const pair=cutPair(q,target);
  if(!pair)return;
  const {left,right}=pair;
  return {pair,
    a:left.clip.disabled?null:gapFrame(q,assets,left.clip,left.offset,true,scales),
    b:right.clip.disabled?null:gapFrame(q,assets,right.clip,right.offset,false,scales)};
}
export function around(cut:number,pre:number,post:number,duration:number,fps:number){
  const lo=Math.max(0,cut-secondsToFrame(pre,fps)),hi=Math.min(cut+secondsToFrame(post,fps),secondsToFrame(duration,fps));
  return {start:frameToSeconds(lo,fps),end:frameToSeconds(hi,fps)};
}
export const modes=['Two-up','Onion Skin','Wipe','Difference','Blink A/B'] as const;
export type CompareMode=typeof modes[number];
