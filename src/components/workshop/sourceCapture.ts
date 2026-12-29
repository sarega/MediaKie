import {ui} from '../../i18n';
import type {ProductionAsset} from '../../models/assets';
import {validSample,type SampleRequest,type SourceSpan} from '../../models/workshopSources';

export type PreviewPart={type:'head'|'tail'|'audio'|'movie';file:File};
export type Capture={parts:PreviewPart[];sample:SampleRequest;sourceIds:string[];revision:number};
export const localMedia=(a:ProductionAsset)=>a&&/^\/(?:library|projects\/[^/]+\/library|shared-library)\/[^/?#]+(?:\?[^#]*)?$/.test(a.url);
export const mediaIssue='Check the reference source and choose a range up to two minutes.';

export async function captureSource(projectId:string,revision:number,sample:SampleRequest,signal:AbortSignal):Promise<Capture>{
  if(!validSample(sample))throw Error(ui(mediaIssue));
  const sourceIds=new Set<string>(),parts:PreviewPart[]=[];
  const requested:PreviewPart['type'][]=sample.mode==='sound'?['audio']:sample.mode==='frame'?['head']:
    sample.mode==='pair'?['head','tail']:sample.camera?['movie','audio']:['movie'];
  for(const part of requested){
    const res=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/sequence/workshop-source',{
      method:'POST',signal,headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json'},
      body:JSON.stringify({revision,sample,part}),
    });
    if(!res.ok)throw Error(ui((await res.json().catch(()=>null))?.error||mediaIssue));
    const ids=res.headers.get('X-Workshop-Sources')?.split(',');
    if(!ids?.length||ids.some(id=>!id))throw Error(ui(mediaIssue));
    ids.forEach(id=>sourceIds.add(id));
    const blob=await res.blob();
    const ext=part==='audio'?'wav':part==='movie'?'mp4':'png';
    const name=part==='head'||part==='tail'?'Frame '+(part==='head'?sample.from:sample.to-1):
      'Range '+sample.from+'-'+sample.to;
    parts.push({type:part,file:new File([blob],name+'.'+ext,{type:blob.type})});
  }
  return {sourceIds:[...sourceIds],parts,sample,revision};
}
export function capturedSpan(preview:Capture,ids:string[]):SourceSpan{
  if(preview.parts.length!==ids.length||!ids.every(Boolean))throw Error(ui(mediaIssue));
  const span:SourceSpan={...preview.sample,sourceIds:preview.sourceIds,frames:[]};
  preview.parts.forEach((part,index)=>{
    if(part.type==='movie')span.movieId=ids[index];
    else if(part.type==='audio')span.audioId=ids[index];
    else span.frames.push(ids[index]);
  });
  return span;
}
