import type {ProductionStudio} from './assets';
type Sequence=ProductionStudio['sequence'];
// Only fields that affect the low-resolution preview. Project saves, selection,
// clip identity and locking do not invalidate rendered pixels or sound.
export function previewRecipe(sequence:Sequence){
 return {
  ratio:sequence.ratio,fps:sequence.fps,
  clips:sequence.clips.map(c=>({assetId:c.assetId,start:c.start,end:c.end,volume:c.volume,matchPrevious:c.matchPrevious!==false,speed:c.speed??1,flipX:!!c.flipX,flipY:!!c.flipY})),
  audio:sequence.audio.filter(c=>!c.muted).map(c=>({assetId:c.assetId,start:c.start,end:c.end,volume:c.volume,offset:c.offset})),
 };
}

// Explicit client/server contract: stale dev servers must not deliver a normal-speed
// preview under a retimed timeline signature.
export const sequencePreviewProtocol=4;
export const previewRecipeSignature=(sequence:Sequence)=>JSON.stringify(previewRecipe(sequence));
export const previewRestartMessage='The running Preview server is out of date. Restart MediaKie (stop the server, then npm run dev) and try again.';
export function previewDurationMatches(actual:unknown,expected:number,fps:number){
  return typeof actual==='number'&&Number.isFinite(actual)&&Math.abs(actual-expected)<=1/fps+0.005;
}
export function previewContractError(job:any,sequence:Sequence,expectedDuration:number):string|null{
  if(job?.previewProtocol!==sequencePreviewProtocol)return previewRestartMessage;
  if(job.recipeSignature!==previewRecipeSignature(sequence))return 'Preview does not match the current timeline. Rebuild the preview.';
  if(job.status==='completed'&&(!job.url||!previewDurationMatches(job.renderedDuration,expectedDuration,sequence.fps)))return 'Preview duration does not match the current timeline. Rebuild the preview.';
  return null;
}
