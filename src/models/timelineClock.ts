import type {ProductionAsset,ProductionSequence} from './assets';
import {clipDuration} from './sequence';
import {SUPPORTED_FPS, fpsFfmpegString} from './timebase';

export const timelineRates = SUPPORTED_FPS;
export function needsConform(rate:number|undefined,target:number){
  return !!rate && Number.isFinite(rate) && rate>0 && Math.abs(rate-target)>.001;
}

// Duration-weighted advice only. Missing metadata must never silently retime an edit.
export function inspectCadence(q:ProductionSequence,assets:ProductionAsset[]){
  const media=new Map(assets.map(a=>[a.id,a]));
  const weights=new Map<number,number>();
  let unknown=0,conforming=0;
  for(const c of [...q.clips,...q.overlays??[]]){
    const source=media.get(c.assetId);
    if(source?.kind!=='video')continue;
    const fps=source.metadata?.fps;
    if(!fps||fps<=0||!Number.isFinite(fps)){unknown++;continue;}
    const rate=Math.round(fps*1000)/1000;
    weights.set(rate,(weights.get(rate)??0)+clipDuration(c,q.fps));
    if(needsConform(rate,q.fps))conforming++;
  }
  const ranked=[...weights].sort((a,b)=>b[1]-a[1]);
  const dominant=ranked[0]?.[0];
  const suggested=!unknown && ranked.length && ranked[0][1]>(ranked[1]?.[1]??0)
    ?timelineRates
      .map(rate=>({rate,diff:Math.abs(rate-dominant)}))
      .filter(item=>item.diff<.05)
      .sort((a,b)=>a.diff-b.diff)[0]?.rate
    :undefined;
  return {rates:ranked.map(([fps])=>fps),unknown,conforming,suggested};
}

// Sample by presentation timestamp, including VFR. Never reinterpret source
// frames as target frames. The output -t bounds the final held frame.
export function conformFilter(target:ProductionSequence['fps'],speed:number){
  return `setpts=(PTS-STARTPTS)/${speed},fps=${fpsFfmpegString(target)}:round=up:eof_action=pass,tpad=stop_mode=clone:stop_duration=1`;
}
