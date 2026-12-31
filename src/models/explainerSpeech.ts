import {newSection,resizeSection,sectionMax,type ExplainerRow} from './explainer';
import {stableHash} from './sessionAgent';
import {fpsExact,secondsToFrame,type SequenceFps} from './timebase';
import type {DirectedShot} from './explainerDirector';
import type {ProductionAsset} from './assets';
import type {Narrator} from './narration';
import {speechInput,localSpeech} from './narration';
import {estimateCost,findModel} from './registry';

export function directedRow(shot:DirectedShot,fps:SequenceFps,previous?:ExplainerRow):ExplainerRow{
  const base=newSection(shot.title,fps,secondsToFrame(shot.seconds,fps));
  // A redirection changes the base illustration. Keep the user's captions,
  // active recording and shot ID. Changed lines are reviewed before a retake.
  const row=previous?(previous.voice?previous:resizeSection(previous,base.frames,fps)):{...base,cues:[]};
  return {...row,title:base.title,narration:shot.narration.trim(),picture:{kind:'animation',html:shot.html,js:shot.js}};
}

export type SpeechItem={row:ExplainerRow;text:string;stamp:string;input:Record<string,any>;credits?:number};
export function speechItem(row:ExplainerRow,n:Narrator):SpeechItem{
  const text=row.narration?.trim();
  if(!text||n.mode!=='manual')return;
  const local=n.modelId===localSpeech;
  const m=local?undefined:findModel(n.modelId);
  if(!local&&!m)throw Error('Check the narration and selected voice.');
  const input=local?{voice:n.voice,prompt:text}:speechInput(m,n,text);
  const stamp=stableHash(JSON.stringify([n.modelId,input]));
  const credits=local?0:estimateCost(m,'kie',input).credits;
  return {row,text,stamp,input,credits};
}
export function unvoiced(rows:ExplainerRow[],n:Narrator){
  return rows.filter(r=>r.included&&r.narration?.trim()&&(!r.voice||
    (r.voice.stamp&&r.voice.stamp!==speechItem(r,n)?.stamp)));
}
export function narratedRow(item:SpeechItem,asset:ProductionAsset,fps:SequenceFps){
  const {row,stamp}=item;
  const duration=asset?.metadata?.duration;
  if(asset?.kind!=='audio'||!Number.isFinite(duration)||duration<=0)throw Error('Check the downloaded recording in the Library.');
  const fit=Math.ceil(duration*fpsExact(fps));
  const max=sectionMax(row,fps);
  if(fit>max)throw Error('Recording saved in the Library. Shorten this line or split the shot.');
  // Keep consonants at the end, with a small natural gap before the next line.
  // An existing video or camera pass keeps its cut unless it needs more room.
  const frames=row.picture.kind==='animation'||row.picture.kind==='matte'?
    Math.min(max,fit+secondsToFrame(.15,fps)):Math.max(row.frames,fit);
  return {...resizeSection(row,frames,fps),voice:{assetId:asset.id,sample:0,stamp}};
}
