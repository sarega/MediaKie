import {createHash} from 'node:crypto';

// History saves can arrive after deletion (another tab, a queued autosave,
// or a provider update). Keep only digests, never the deleted prompt or URL.
export type RemovedOutput = {id:string; url?:string};
function key(id:string, url?:string) {
  return createHash('sha256').update(JSON.stringify([id,url])).digest('hex');
}

type HistoryFile = {logs?:any[]; removedOutputs?:string[]};
function outputUrls(log:any):string[] {
  return [...new Set<string>([log?.mediaUrl,...(Array.isArray(log?.mediaUrls)?log.mediaUrls:[])].filter(url=>typeof url==='string'&&url))];
}

export function historyAfterRemovals(logs:any[], previous:HistoryFile, removed:RemovedOutput[] = []) {
  const blocked = new Set(previous.removedOutputs);
  for (const {id,url} of removed) blocked.add(key(id,url));
  if (!blocked.size) return {logs};
  const retained = logs.flatMap(log => {
    if (!log?.id) return [log];
    if (blocked.has(key(log.id))) return [];
    const outputs = outputUrls(log);
    const urls = outputs.filter(url=>!blocked.has(key(log.id,url)));
    if (urls.length===outputs.length) return [log];
    // A stale per-output update may contain only the deleted file. Keep the
    // saved prompt and surviving siblings even when absent from that update.
    const saved=previous.logs?.find(item=>item?.id===log.id);
    const remaining=outputUrls(saved).filter(url=>!blocked.has(key(log.id,url)));
    if(!urls.length&&remaining.length)return [{...saved,mediaUrl:remaining[0],mediaUrls:remaining}];
    const combined=[...new Set([...urls,...remaining])];
    return combined.length ? [{...log,mediaUrl:combined[0],mediaUrls:combined}] : [];
  });
  return {logs:retained,removedOutputs:[...blocked]};
}
