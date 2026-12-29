import { ui } from '../../i18n';
import type { AgentImage, AgentJob } from '../../models/workshopAgent';
import type { DesignVersion } from '../../models/workshopDesign';
import { fullArtwork, paintDesignBase, type ImageLoader } from './designRender';

export type JobSummary=Omit<AgentJob,'source'>;
export type AgentClient=<T>(path:string,body?:unknown)=>Promise<T>;
export function agentClient(projectId:string):AgentClient {
  const root='/api/projects/'+encodeURIComponent(projectId)+'/workshop-agent';
  return async <T>(path:string,body?:unknown):Promise<T>=>{
    const res=await fetch(root+path,{
      method:body===undefined?'GET':'POST',headers:{'X-MediaKie-Workshop':'1','Content-Type':'application/json'},
      ...(body!==undefined ? {body:JSON.stringify(body)}:{}),
    });
    const value=await res.json().catch(()=>undefined);
    if(!res.ok||!value)throw Error(ui(value?.error||'Cannot reach the Workshop assistant. Check the local app.'));
    return value as T;
  };
}
export const paperKey=':paper';
export async function attachment(key:string,v:DesignVersion,load:ImageLoader):Promise<AgentImage> {
  const paper=key===paperKey;
  if(!paper&&!v.sources.some(s=>s.enabled&&s.assetId===key))throw Error(ui('Select this picture in Sources first.'));
  // Only the reviewed crop of a locked version may be shared as its canvas.
  const source=paper ? v.approval ? await load(v.approval.assetId)
    : fullArtwork(await paintDesignBase(v,load),v.strokes,v.moon) : await load(key);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,768/Math.max(source.width,source.height));
  canvas.width=Math.max(1,Math.round(source.width*scale));
  canvas.height=Math.max(1,Math.round(source.height*scale));
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);
  const jpeg=canvas.toDataURL('image/jpeg',.8);
  return paper ? {source:'canvas',jpeg} : {source:'image',assetId:key,jpeg};
}
