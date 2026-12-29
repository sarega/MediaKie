import type {ProductionAsset,ProductionSequence} from './assets';
import {cueSpan} from './productionSession';
import {sequenceLayout} from './sequence';
import {migrateSequenceFps,secondsToFrame} from './timebase';
import type {SampleRequest} from './workshopSources';

// Keep navigation separate from production data. No asset is created or shared
// just because the director opened a timeline reference.
export function editorReference(q:ProductionSequence,assets:ProductionAsset[],selected:string|undefined,
  time:number,inPoint:number|null,outPoint:number|null):SampleRequest|undefined {
  const marked=inPoint!==null&&outPoint!==null&&inPoint<outPoint;
  const audio=q.audio.find(a=>a.id===selected);
  if(audio){
    const bounds=cueSpan(audio);
    const from=marked?Math.max(bounds.from,Math.round(inPoint*48000)):bounds.from;
    const to=marked?Math.min(bounds.to,Math.round(outPoint*48000)):bounds.to;
    if(to<=from)return;
    return {origin:'cue',id:audio.id,mode:'sound',from,to,camera:false};
  }
  const overlay=q.overlays?.find(a=>a.id===selected);
  if(overlay){
    const asset=assets.find(a=>a.id===overlay.assetId);
    if(asset?.kind!=='video')return;
    const fps=asset.metadata.fps?migrateSequenceFps(asset.metadata.fps):q.fps;
    const first=secondsToFrame(overlay.start,fps),last=secondsToFrame(overlay.end,fps);
    const tick=(t:number)=>secondsToFrame(overlay.start+(t-overlay.offset)*(overlay.speed||1),fps);
    const from=marked?Math.max(first,tick(inPoint)):Math.min(last-1,Math.max(first,tick(time)));
    const to=marked?Math.min(last,tick(outPoint)):from+1;
    if(to<=from||from<first)return;
    return {origin:'library',id:asset.id,mode:to===from+1?'frame':'clip',from,to,fps,camera:false};
  }
  if(!q.clips.length)return;
  const fps=q.fps;
  // The editor's positions are on the same grid used by sequenceLayout.
  const frame=Math.max(0,Math.round(time*fps));
  const spans=sequenceLayout(q.clips,fps).map(({clip,offset,duration})=>({
    id:clip.id,from:Math.round(offset*fps),to:Math.round((offset+duration)*fps),
  }));
  if(marked){
    const from=Math.round(inPoint*fps),to=Math.round(outPoint*fps);
    if(from>=0&&from<to)return {origin:'v1',mode:to===from+1?'frame':'clip',fps,from,to,camera:false};
  }
  const match=spans.find(x=>x.id===selected)??spans.find(x=>x.from<=frame&&frame<x.to);
  if(!match)return;
  if(selected===match.id&&match.to-match.from>1){
    return {origin:'v1',mode:'pair',fps,from:match.from,to:match.to,camera:false};
  }
  return {origin:'v1',mode:'frame',fps,from:match.from===match.to-1?match.from:frame,to:match.from===match.to-1?match.to:frame+1,camera:false};
}
