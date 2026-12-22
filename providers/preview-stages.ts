import {createHash} from 'node:crypto';
import type {ProductionSequence} from '../src/models/assets';
import {previewRecipe,sequencePreviewProtocol} from '../src/models/sequencePreview';
import {timelineTotalDuration} from '../src/models/sequence';

// The base contains V1 picture AND embedded audio. The composite contains
// picture only. External audio changes matter here only if they move the end.
export function previewStageKeys(project:string,q:ProductionSequence,inputs:Record<string,string>,height:number,scales:number[]){
  const recipe=previewRecipe(q);
  const digest=(fields:unknown[])=>createHash('sha256').update(JSON.stringify(fields)).digest('hex');
  const geometry=[sequencePreviewProtocol,project,height,q.ratio,q.fps,timelineTotalDuration(q),scales];
  const base=recipe.clips.map(c=>[c,inputs[c.assetId]]);
  const picture=(clips:typeof recipe.clips | NonNullable<typeof recipe.overlays>)=>
    clips.map(({volume,audioPan,...clip})=>[clip,inputs[clip.assetId]]);
  return {
    joined:digest(['base-v1',...geometry,base]),
    composite:digest(['composite-v1',...geometry,picture(recipe.clips),picture(recipe.overlays??[]),recipe.titles]),
  };
}
