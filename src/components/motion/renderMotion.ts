import type {ProductionLibrary,ProductionSequence} from '../../models/assets';
import {motionTarget,type MotionContext,type MotionCue} from '../../models/motion';
import {sequenceIdentity} from '../../models/namedSequences';
import type {MotionPlayer} from './hyperframes';

export type MotionResult={clipId:string;library:ProductionLibrary};
export type Progress={stage:'drawing'|'encoding'|'saving';frame:number};
type Options={
  projectId:string;sequenceId:string;source:ProductionSequence;saved:ProductionLibrary;
  context:MotionContext;cues:MotionCue[];renderer:MotionPlayer;width:number;height:number;
  signal:AbortSignal;progress:(p:Progress)=>void;
};
async function request(url:string,signal:AbortSignal,body:object={}){
  const binary=body instanceof Blob;
  const res=await fetch(url,{method:'POST',signal,
    headers:{'X-MediaKie-Workshop':'1','Content-Type':binary?'application/octet-stream':'application/json'},
    body:binary?body:JSON.stringify(body)});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Error(data?.error||'Motion render failed.');
  return data;
}

export function renderMotion(options:Options){
  const {context,cues,renderer}=options;
  return renderFrames({...options,frames:context.request.frames,
    body:{target:motionTarget(context),cues},draw:frame=>renderer.draw(frame,cues,true)});
}

type FrameOptions=Omit<Options,'renderer'|'cues'|'context'>&{
  frames:number;body:{canvas:{title:string;width:number;height:number;fps:number;shots:{frames:number;voice?:string;offset?:number}[]}}|{actionId:string}|{target:ReturnType<typeof motionTarget>;cues:MotionCue[]};
  draw:(frame:number)=>Promise<Blob>;
};
export async function renderFrames({projectId,sequenceId,source,saved,frames,body,draw,width,height,signal,progress}:FrameOptions):Promise<MotionResult>{
  const stale='The edit changed. Reopen Motion and try again.';
  const standalone='canvas' in body;
  if(!standalone&&(!saved?.studio||sequenceIdentity(saved.studio).id!==sequenceId||
    JSON.stringify(saved.studio.sequence)!==JSON.stringify(source)))throw Error(stale);
  const root='/api/projects/'+encodeURIComponent(projectId)+'/motion';
  const job=await request(root,signal,{revision:saved.revision,...(!standalone&&{sequenceId}),...body});
  const url=root+'/'+encodeURIComponent(job.token);
  let applied=false;
  try{
    const {fps}=source;
    if(job.width!==width||job.height!==height||job.frames!==frames||job.fps!==fps)throw Error(stale);
    let start=0;
    while(start<frames){
      const parts:BlobPart[]=[];
      let size=0,count=0;
      while(count<12&&start+count<frames&&size<7*1024*1024){
        signal.throwIfAborted();
        const frame=start+count;
        const png=await draw(frame);
        const length=new ArrayBuffer(4);
        new DataView(length).setUint32(0,png.size);
        parts.push(length,png);
        size+=4+png.size;
        count++;
        progress({stage:'drawing',frame});
      }
      const batch=await request(url+'/frames/'+start,signal,new Blob(parts));
      start+=count;
      if(batch.received!==start)throw Error('Motion frame order changed.');
    }
    progress({stage:'encoding',frame:frames-1});
    await request(url+'/encode',signal);
    signal.throwIfAborted();
    // The final short commit is atomic. Do not tell the director it can still
    // be cancelled once the server has started writing the catalog.
    progress({stage:'saving',frame:frames-1});
    const result=await request(url+'/apply',undefined);
    applied=true;
    return result;
  }finally{
    if(!applied)await fetch(url,{method:'DELETE',signal:AbortSignal.timeout(5000)}).catch(()=>{});
  }
}
