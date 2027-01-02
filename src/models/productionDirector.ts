import {fields,integer} from './motionData';
import {maxArticleLength,maxDirectedShots} from './explainerDirector';
import {frameToSeconds,type SequenceFps} from './timebase';
import type {ExplainerRow} from './explainer';

// A project-local, versioned production brief; no provider state or credentials.
// One copy travels with the timeline edition in production.json / Project ZIP.
export const durationPresets=[0,15,30,45,60,90,120] as const;
export type DurationPreset=typeof durationPresets[number];
export type ProductionDirectorBrief={
  version:1;article:string;direction:string;targetSeconds:DurationPreset;shotCount:number;
};
const text=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
export function validProductionDirector(v:any):v is ProductionDirectorBrief{
  return fields(v,['version','article','direction','targetSeconds','shotCount'])&&v.version===1&&
    text(v.article,maxArticleLength)&&!!v.article.trim()&&text(v.direction,2000)&&
    durationPresets.includes(v.targetSeconds)&&integer(v.shotCount,0,maxDirectedShots);
}

// A duration preset guides the existing reviewed Agent prompt; it never forces
// retiming, trims narration, overrides a shot count or initiates a second call.
export function directorInstruction(direction:string,target:DurationPreset){
  const hint=target?' Target approximately '+target+' seconds total across the shots (including narration), within the requested shot count and supported shot duration; estimate only.':'';
  const instruction=direction.trim()+hint;
  if(!text(instruction,2000))throw Error('Shorten the direction to fit the duration preset.');
  return instruction;
}
export function directorDuration(rows:Pick<ExplainerRow,'included'|'frames'>[],fps:SequenceFps,target:DurationPreset){
  const plannedSeconds=frameToSeconds(rows.reduce((sum,row)=>sum+(row.included?row.frames:0),0),fps);
  return {plannedSeconds,targetSeconds:target,deltaSeconds:target?plannedSeconds-target:0};
}

// A read-only interchange manifest derived from the existing non-destructive
// plan. This describes local capabilities, not a new remote render engine.
export function directorShotManifest(rows:ExplainerRow[],completed:readonly string[]){
  const done=new Set(completed);
  return rows.map(row=>({
    id:row.id,title:row.title,frames:row.frames,included:row.included,
    plate:{source:row.picture.kind==='animation'?'hyperframes':row.picture.kind==='camera'?'camera-lab':row.picture.kind,
      status:!row.included?'omitted':done.has('exv_'+row.id)||row.picture.kind==='media'?'ready':'pending',
      ...(row.picture.kind==='media'&&{assetId:row.picture.assetId}),
      ...(row.picture.kind==='camera'&&{sceneId:row.picture.sceneId,shotId:row.picture.shotId})},
    motionOverlay:{status:!row.included||!row.cues.length?'omitted':done.has('exm_'+row.id)?'ready':'pending'},
    ...(row.voice&&{voiceAssetId:row.voice.assetId}),
  }));
}
