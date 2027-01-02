import {presetFromPrompt,defaultPreset,validPresetSpec} from './productionScene';
import type {ProductionLibrary} from './assets';
import {validProductionMediaProposal,type ProductionMediaProposal} from './productionTools';

// This adapter renders exactly the audited, precompiled Island Run preset.
// Prompts are selectors, never interpreted as shader/scene code or CLI args.
export const bloodshotPreset=Object.freeze({
  id:'bloodshot-coast-v012',
  title:'Bloodshot · Island Run',
  prompt:'Bloodshot Coast',
  description:'Two aircraft over a coastal island, fixed camera and animation.',
  seconds:4,width:960,height:540,fps:24,frames:96,spp:2,
} as const);
const selectors=new Set([
  'bloodshot coast','bloodshot island run','island run','bloodshot เครื่องบินสองลำบินไล่กัน',
]);
export function isBloodshotPresetPrompt(prompt:unknown):boolean{
  return typeof prompt==='string'&&selectors.has(prompt.trim().replace(/\s+/g,' ').toLowerCase());
}
export type ProductionBloodshotDraft=Readonly<{proposal:ProductionMediaProposal;preset:typeof bloodshotPreset}>;
export function isBloodshotPresetProposal(value:unknown):value is ProductionMediaProposal{
  return validProductionMediaProposal(value)&&value.mediaKind==='3d'&&isBloodshotPresetPrompt(value.prompt)&&!value.scenePlan&&
    value.assetIds.length===0&&value.shotId===undefined&&value.modelId===undefined&&value.duration===undefined;
}
export function prepareBloodshotDraft(value:unknown,projectId:string,library:ProductionLibrary):ProductionBloodshotDraft|null{
  if(!isBloodshotPresetProposal(value)||value.projectId!==projectId||
      library.schemaVersion!==1||library.revision!==value.baseRevision)return null;
  return {proposal:value,preset:bloodshotPreset};
}

// A separate proposal path keeps fixed Coast receipts narrowly scoped.
export function prepareStudy(value:unknown,projectId:string,library:ProductionLibrary){
  if(!validProductionMediaProposal(value)||value.projectId!==projectId||value.baseRevision!==library.revision||
    library.schemaVersion!==1||value.mediaKind!=='3d'||value.assetIds.length||value.shotId||value.modelId||value.duration!==undefined)return;
  const preset=presetFromPrompt(value.prompt);
  if(!preset)return;
  const spec=value.scenePlan??defaultPreset(preset);
  return validPresetSpec(spec)&&spec.preset===preset?spec:undefined;
}
