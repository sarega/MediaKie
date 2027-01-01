import type {GenerationLog} from '../types';
import type {ProductionAsset} from './assets';
import type {ShootingTakeStore} from './shootingTakes';

const value=(text:unknown)=>typeof text==='string' && text.trim()?text:'';

// Copy only text. Settings can include private paths, URLs and provider parameters.
export function generationPrompt(log:GenerationLog):ProductionAsset['generationPrompt'] {
  const submitted=value(log.enhancedPrompt);
  const original=value(log.prompt)||value(log.settingsSnapshot?.prompt)||submitted;
  return original?{original,...(submitted&&submitted!==original?{submitted}:{})}:undefined;
}

export function assetPrompts(asset:ProductionAsset,logs:GenerationLog[],takes?:ShootingTakeStore) {
  const local=!('originProjectId' in asset);
  const log=local && logs.find(l=>l.id===asset.generationLogId);
  const saved=asset.generationPrompt||(log?generationPrompt(log):undefined);
  const job=local && takes?.jobs.find(j=>j.outputAssetIds.includes(asset.id));
  const take=job && takes?.snapshots.find(s=>s.snapshotId===job.snapshotId);
  const rows:{label:string;text:string}[]=[];
  function add(label:string,text:unknown){
    if(value(text)&&!rows.some(r=>r.text===text))rows.push({label,text:value(text)});
  }
  add('Shot direction',take?.directionText||saved?.direction);
  add('Original prompt',saved?.original);
  add('Submitted prompt',take?.compiledPrompt||saved?.submitted);
  return rows;
}
