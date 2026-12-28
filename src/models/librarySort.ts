import type {ProductionAsset, SharedAsset} from './assets';
import type {GenerationLog} from '../types';

export type LibrarySort = 'newest' | 'oldest' | 'model' | 'type';
export const librarySortOptions: [LibrarySort, string][] = [
  ['newest','Newest first'], ['oldest','Oldest first'], ['model','By model · newest first'], ['type','By media type · newest first'],
];

// The time the output became available, not when a long-running job entered the queue.
export function generationDate(log:Pick<GenerationLog,'timestamp'|'completedAt'|'durationMs'>):string {
  if (log.completedAt && Number.isFinite(Date.parse(log.completedAt))) return log.completedAt;
  if (typeof log.durationMs === 'number' && log.durationMs > 0) {
    const completed = new Date(Date.parse(log.timestamp) + log.durationMs);
    if (Number.isFinite(completed.getTime())) return completed.toISOString();
  }
  return log.timestamp;
}

export function assetDate(asset:ProductionAsset, log?:GenerationLog) {
  return log && asset.source === 'generated' ? generationDate(log) || asset.createdAt : asset.createdAt;
}

export function sortLibrary<T>(items: readonly T[], sort: LibrarySort, describe: (item:T) => {date:string; model?:string; type:string; id?:string; output?:number}): T[] {
  return items.map(item => {
    const fields=describe(item);
    return {item,...fields,time:Date.parse(fields.date)};
  }).sort((a,b) => {
    const group = sort === 'model' ? (a.model || 'ZZZ (Not generated)').localeCompare(b.model || 'ZZZ (Not generated)')
      : sort === 'type' ? a.type.localeCompare(b.type) : 0;
    const missing = Number(!Number.isFinite(a.time))-Number(!Number.isFinite(b.time));
    return group || missing || (sort === 'oldest' ? a.time-b.time : b.time-a.time)
      || (a.output??0)-(b.output??0) || (a.id||'').localeCompare(b.id||'');
  }).map(({item}) => item);
}

export function libraryDateLabel(date:string) {
  return Number.isFinite(Date.parse(date)) ? new Date(date).toLocaleString() : 'Date unavailable';
}

export function assetFilename(asset:ProductionAsset) {
  if (asset.url.startsWith('data:'))return asset.name;
  const name=asset.url.split(/[?#]/)[0].split('/').at(-1) || asset.name;
  try {return decodeURIComponent(name);} catch {return name;}
}

export function sortAssets<T extends ProductionAsset>(items:readonly T[], sort:LibrarySort|'filename'='newest', logs?:Map<string, GenerationLog>):T[] {
  if (sort==='filename') return [...items].sort((a,b)=>assetFilename(a).localeCompare(assetFilename(b),undefined,{numeric:true}));
  return sortLibrary(items,sort,asset=>{
    const log=logs?.get(asset.generationLogId||'');
    return {date:assetDate(asset, log),model:asset.modelName||log?.modelName,type:asset.kind,
      id:('originAssetId' in asset ? String(asset.originAssetId) : asset.id),output:asset.outputIndex};
  });
}

export function matchesAsset(asset:ProductionAsset, query:string, log?:GenerationLog) {
  const search=query.trim().toLowerCase();
  if(!search)return true;
  return [asset.name,assetFilename(asset),asset.modelName,asset.kind,asset.source,asset.role,...asset.tags,
    'originProjectName' in asset ? asset.originProjectName : '',asset.generationPrompt?.original,
    asset.generationPrompt?.submitted,log?.prompt,log?.enhancedPrompt,log?.modelName]
    .join(' ').toLowerCase().includes(search);
}

export function inProject(asset:SharedAsset, projectId:string, ids:ReadonlySet<string>) {
  return ids.has(asset.id) || (asset.originProjectId===projectId && ids.has(asset.originAssetId));
}
