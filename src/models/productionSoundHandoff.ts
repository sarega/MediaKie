/** An explicitly accepted Production Agent proposal opens an editable sound
 * effects draft only. No provider, network, filesystem or timeline mutation
 * lives here; Sound Studio continues to plan, review and submit its own job. */
import {emptyStudio,type ProductionLibrary,type ProductionSequence} from './assets';
import {sequenceIdentity} from './namedSequences';
import {sequenceLayout} from './sequence';
import {validProductionMediaProposal} from './productionTools';

export type ProductionSoundDraft=Readonly<{
  id:string;projectId:string;baseRevision:number;sequenceId:string;
  text:string;duration:number;department:'Foley';
  shotId?:string;clipId?:string;offset?:number;
}>;
const invalid='Review the production proposal again.';
const stale='The project changed. Review the production proposal again.';
const refs='The proposal references unavailable or unsupported project media.';
export const soundHandoffBounds='Sound effects need 0.5–30s and up to 450 characters.';
const safeId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const pathLike=/(?:[a-z][a-z0-9+.-]*:\/\/|\b(?:file|data):|(?:^|[\s"'(<>=:,])(?:(?:~|\.{1,2})?[\\/](?=\S)|[a-z]:[\\/](?=\S))|\\\\)/i;
const validText=(value:unknown):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=450&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)&&!pathLike.test(value);
const validDuration=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=.5&&value<=30;
function shotTarget(q:ProductionSequence,shotId:string){
  const matches=sequenceLayout(q.clips,q.fps).filter(({clip})=>!clip.disabled&&clip.shotId===shotId);
  if(matches.length!==1)return;
  const {clip,offset,duration}=matches[0];
  if(!safeId(clip.id)||!Number.isFinite(offset)||offset<0||offset>14400||!Number.isFinite(duration)||duration<.5)return;
  return {clipId:clip.id,offset,duration};
}
export function prepareProductionSoundHandoff(value:unknown,projectId:string,library:ProductionLibrary):ProductionSoundDraft{
  if(!validProductionMediaProposal(value)||value.mediaKind!=='sound')throw Error(invalid);
  // ElevenLabs effects accepts plain sound description and duration, not
  // arbitrary audio/image refs, provider parameters or agent model selection.
  if(value.assetIds.length||value.modelId!==undefined)throw Error(refs);
  if(value.projectId!==projectId||!library||library.schemaVersion!==1||library.revision!==value.baseRevision)throw Error(stale);
  if(!validText(value.prompt.trim())||(value.duration!==undefined&&!validDuration(value.duration)))throw Error(soundHandoffBounds);
  const studio=library.studio??emptyStudio(), sequenceId=sequenceIdentity(studio).id;
  if(!safeId(sequenceId))throw Error(stale);
  let duration=value.duration??4;
  let target:Pick<ProductionSoundDraft,'shotId'|'clipId'|'offset'>={};
  if(value.shotId){
    if(!studio.shots.some(s=>s.id===value.shotId))throw Error(stale);
    const selected=shotTarget(studio.sequence,value.shotId);
    if(!selected||value.duration!==undefined&&duration>selected.duration+1e-6)throw Error(stale);
    if(value.duration===undefined)duration=Math.min(duration,selected.duration);
    target={shotId:value.shotId,clipId:selected.clipId,offset:selected.offset};
  }
  return Object.freeze({id:value.id,projectId,baseRevision:value.baseRevision,sequenceId,
    text:value.prompt.trim(),duration,department:'Foley',...target});
}
/** Recheck immediately before opening a timeline or consuming a draft. This
 * catches switches and unsaved clip placement changes after the API read. */
export function validProductionSoundDraft(
 value:unknown,projectId:string,revision:number,sequenceId:string,sequence:ProductionSequence,
):value is ProductionSoundDraft{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return false;
  const d=value as ProductionSoundDraft;
  if(Object.keys(d).some(k=>!['id','projectId','baseRevision','sequenceId','text','duration','department','shotId','clipId','offset'].includes(k))||
     typeof d.id!=='string'||!/^proposal-[0-9a-f]{64}$/.test(d.id)||!safeId(d.projectId)||d.projectId!==projectId||
     !Number.isSafeInteger(d.baseRevision)||d.baseRevision<0||d.baseRevision!==revision||!safeId(d.sequenceId)||d.sequenceId!==sequenceId||
     d.department!=='Foley'||!validText(d.text)||!validDuration(d.duration))return false;
  if(d.shotId===undefined)return d.clipId===undefined&&d.offset===undefined;
  if(!safeId(d.shotId)||!safeId(d.clipId)||typeof d.offset!=='number'||!Number.isFinite(d.offset))return false;
  const target=shotTarget(sequence,d.shotId);
  return !!target&&target.clipId===d.clipId&&Math.abs(target.offset-d.offset)<1e-6&&d.duration<=target.duration+1e-6;
}
