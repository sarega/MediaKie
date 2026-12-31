import type {GenerationLog} from '../../types';
import type {ProductionAsset,ProductionLibrary} from '../../models/assets';
import type {Narrator} from '../../models/narration';
import type {SpeechItem} from '../../models/explainerSpeech';
import {createLocalId} from '../../lib/localId';

export type GenerateSpeech=(prompt:string,image?:string,video?:string,params?:Record<string,any>)=>Promise<void>;

export async function macSpeech(projectId:string,voice:string,text:string,signal:AbortSignal,preview:boolean){
  const res=await fetch('/api/projects/'+encodeURIComponent(projectId)+'/sequence/narration',{
    method:'POST',headers:{'Content-Type':'application/json','X-MediaKie-Workshop':'1'},signal,
    body:JSON.stringify({voice,text,requestId:createLocalId(),preview})});
  if(!res.ok)throw Error((await res.json().catch(()=>null))?.error||'Check the narration and selected voice.');
  return res;
}
export function pendingSpeech(logs:GenerationLog[],item:SpeechItem){
  return logs.find(l=>{
    const tag=l.settingsSnapshot?.__voiceCue;
    return l.type==='audio'&&tag?.explainerRow===item.row.id&&tag?.stamp===item.stamp&&
      (l.status==='generating'||l.status==='success'&&item.row.voice?.stamp!==item.stamp);
  });
}
export async function kieSpeech(item:SpeechItem,n:Narrator,logs:()=>GenerationLog[],generate:GenerateSpeech,
    flush:()=>Promise<ProductionLibrary>,signal:AbortSignal):Promise<ProductionAsset>{
  const existing=pendingSpeech(logs(),item);
  const id=existing?.id||createLocalId();
  const {prompt,...params}=item.input;
  signal.throwIfAborted();
  if(!existing)await generate(prompt,undefined,undefined,{...params,__layerRequestId:id,
    __studioModel:n.modelId,__policy:'manual',__provider:'kie',__voiceCue:{explainerRow:item.row.id,stamp:item.stamp}});
  // A cancelled batch stops before the next line. Any already submitted job
  // remains visible in Activity and can be reattached without resubmission.
  const deadline=Date.now()+10*60*1000;
  while(Date.now()<deadline){
    signal.throwIfAborted();
    const log=logs().find(l=>l.id===id);
    if(log?.status==='failed'||log?.pollingState==='timed-out'||log?.resultStorageError)
      throw Error(log.error||log.resultStorageError||'Check the narration job in Activity before trying again.');
    if(log?.status==='success'){
      const library=await flush();
      const asset=library.assets.find(a=>a.generationLogId===id&&a.kind==='audio'&&a.metadata.duration>0);
      if(asset)return asset;
    }
    await new Promise(resolve=>setTimeout(resolve,850));
  }
  throw Error('Check the narration job in Activity before trying again.');
}
