import type {ProductionCapability,ProductionMediaProposal} from './productionTools';

/** Exact bounded, sanitized tool output reviewed before a model sees it.
 * No URI, file content, filesystem handle, provider key or executable callback. */
export type ProductionReviewContext={
  revision:number;
  project:{brief:string;look:string;sceneCount:number;shotCount:number;mediaCount:number;
    scenes:{id:string;title:string;notes:string}[];
    shots:{id:string;sceneId?:string;title:string;action:string;camera:string;duration?:number}[];
    sequence:{name:string;clips:number;audio:number;ratio?:string;fps?:number}};
  assets:{id:string;name:string;kind:string;role?:string}[];
  assetMatches?:number;
  focusShot?:{id:string;title:string;action:string;camera:string;lighting?:string;dialogue?:string;duration?:number;referenceAssetIds:string[]};
  capabilities:ProductionCapability[];
  truncated:boolean;
};
export type {ProductionMediaProposal};
/** Production runs only through MediaKie's own direct transport. External
 * developer CLIs and uncertified OpenCode runtime are intentionally excluded. */
export const productionEngines=['device','local','kie-deepseek','kie-gemini','kie-library'] as const;
export function isProductionEngine(engine:unknown):engine is typeof productionEngines[number]{
  return typeof engine==='string'&&(productionEngines as readonly string[]).includes(engine);
}
