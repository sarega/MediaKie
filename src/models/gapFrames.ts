import {geometryAt, type FrameGeometry} from './geometry';
import type {ProductionSequence,ProductionAsset,ClipColor,SequenceClip} from './assets';
import {clipTransformAt,clipDuration,clipSourceTime,sequenceLayout} from './sequence';
import {mergeClipColors,activeAdjustmentsAt} from './colorPresets';
import {compSequence} from './takeStack';
import {shotSequence} from './soundPlan';

export interface GapFrame extends Partial<FrameGeometry> {
  url:string; time:number; scale:number; x:number; y:number; flipX:boolean; flipY:boolean;
  ratio:ProductionSequence['ratio'];resolution:ProductionSequence['resolution'];frameSize?:ProductionSequence['frameSize'];color?:ClipColor;
}
export type LiveScales=Record<string,number>;

// Evaluate the visible V1 take on the edit grid, including splits inside a comp.
export function gapFrame(q:ProductionSequence,assets:ProductionAsset[],clip:SequenceClip,offset:number,tail:boolean,scales:LiveScales={}):GapFrame {
  return editedFrameAt(q,assets,clip,offset,tail?clipDuration(clip,q.fps):0,scales);
}

export function editedFrameAt(q:ProductionSequence,assets:ProductionAsset[],clip:SequenceClip,offset:number,seconds:number,scales:LiveScales={}):GapFrame {
  const last=Math.max(0,Math.round(clipDuration(clip,q.fps)*q.fps)-1);
  const rel=Math.min(last,Math.max(0,Math.floor(seconds*q.fps+1e-6)))/q.fps;
  const parts=sequenceLayout(compSequence(shotSequence(q,clip)).clips,q.fps);
  const item=parts.find(p=>rel>=p.offset-1e-6&&rel<p.offset+p.duration-1e-6);
  if(!item)throw Error('Missing frame in picture comp');
  const c=item.clip,asset=assets.find(a=>a.id===c.assetId);
  if(!asset)throw Error('Missing picture asset');
  const t=Math.max(0,rel-item.offset);
  const {scale,x,y}=clipTransformAt(c,t,item.duration);
  return {...geometryAt(c,t),url:asset.url,time:asset.kind==='image'?0:clipSourceTime(c,t,q.fps),
    scale:Math.min(3,Math.max(.25,scale*(c.keyframes?.length?1:scales[c.id]??1))),
    x,y,flipX:!!c.flipX,flipY:!!c.flipY,ratio:q.ratio,resolution:q.resolution,frameSize:q.frameSize,
    color:mergeClipColors(c.color,activeAdjustmentsAt(q.adjustments,offset+rel))};
}


type Fit={confidence?:number;scale:number;x:number;y:number;status:'matched'|'unchanged'|'uncertain'|'needs-crop'};
export function bridgeCorrection(clip:SequenceClip,fps:number,start:Fit,end:Fit){
  const duration=clipDuration(clip,fps),tail=duration-1/fps;
  if(clip.locked||tail<.5/fps||clip.motion&&clip.motion!=='none'||clip.keyframes?.length>98)return null;
  if(start.status!=='matched'&&end.status!=='matched')return null;
  const points=new Set([0,tail,...(clip.keyframes??[]).map(k=>k.time)]);
  const keyframes=[...points].sort((a,b)=>a-b).map(time=>{
    const t=Math.min(time/tail,1);
    const interpolate=(k:'scale'|'x'|'y',fallback:number)=>
      (start.status==='matched'?start[k]:fallback)*(1-t)+(end.status==='matched'?end[k]:fallback)*t;
    const scale=interpolate('scale',1),base=clipTransformAt(clip,time,duration);
    const existing=clip.keyframes?.find(k=>k.time===time);
    return {...existing,...(time===0||time===tail?{channels:undefined}:{}),time,scale:base.scale*scale,x:base.x*scale+interpolate('x',0),y:base.y*scale+interpolate('y',0)};
  });
  if(keyframes.some(k=>![k.scale,k.x,k.y].every(Number.isFinite)||k.scale>3||k.scale<.25||Math.abs(k.x)>100||Math.abs(k.y)>100))return null;
  return {...clip,keyframes,matchPrevious:false,gapBridge:true};
}

export async function matchBridge(project:string,q:ProductionSequence,assets:ProductionAsset[],id:string,scales:LiveScales){
  const layout=sequenceLayout(q.clips,q.fps),i=layout.findIndex(p=>p.clip.id===id);
  const a=layout[i-1],b=layout[i],c=layout[i+1];
  if(!a||!b||!c||Math.abs(a.offset+a.duration-b.offset)>.001||Math.abs(b.offset+b.duration-c.offset)>.001)
    throw Error('Select a bridge between two adjoining cuts.');
  if(b.clip.locked)throw Error('Unlock the bridge first.');
  const edges=[gapFrame(q,assets,a.clip,a.offset,true,scales),gapFrame(q,assets,b.clip,b.offset,false),
    gapFrame(q,assets,c.clip,c.offset,false),gapFrame(q,assets,b.clip,b.offset,true)];
  const res=await fetch('/api/projects/'+encodeURIComponent(project)+'/gap-frame',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({edges})});
  if(!res.ok)throw Error('Cannot read cut frames. Check the project media.');
  const {start,end}:{start:Fit;end:Fit}=await res.json();
  for(const fit of [start,end])if(fit.status==='matched'&&fit.confidence!==undefined&&fit.confidence<50)fit.status='uncertain';
  const corrected=bridgeCorrection(b.clip,q.fps,start,end);
  if(!corrected&&(start.status==='matched'||end.status==='matched'))
    throw Error('Cannot add keyframes safely. Check motion, duration and transform limits.');
  const label=(p:Fit)=>p.status==='uncertain'?'review manually':p.status==='needs-crop'?'needs extra image area':
    p.status==='matched'?Math.round(p.scale*1000)/10+'%':'unchanged';
  return {corrected,note:'Start '+label(start)+' · End '+label(end)};
}
