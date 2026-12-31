import type {SceneSettings} from './animationVm';

// No worker or WASM download for ordinary Motion templates.
export function sceneRunner(settings:SceneSettings){
  const worker=new Worker(new URL('./animation.worker.ts',import.meta.url),{type:'module'});
  const pending=new Map<number,{done:(commands:any[])=>void;fail:(e:Error)=>void}>();
  let sequence=0,closed=false;
  const error=()=>Error('Animation worker unavailable. Reopen the shot to retry.');
  function close(){
    if(closed)return;
    closed=true;
    worker.terminate();
    for(const job of pending.values())job.fail(error());
  }
  worker.onerror=close;
  worker.onmessageerror=close;
  worker.onmessage=({data:{id,error,commands}})=>{
    const job=pending.get(id);
    if(error)job?.fail(Error(error));else job?.done(commands);
  };
  return {close,paint(frame:number){
    return new Promise<any[]>((resolve,reject)=>{
      if(closed){reject(error());return;}
      const id=++sequence;
      const timer=setTimeout(close,id===1?8000:3000);
      const finish=()=>{clearTimeout(timer);pending.delete(id);};
      pending.set(id,{done:value=>{finish();resolve(value);},fail:e=>{finish();reject(e);}});
      worker.postMessage({id,frame,...(id===1&&{settings})});
    });
  }};
}
export const staticSceneWarning='No movement detected in the sampled frames.';
export async function checkScene(settings:SceneSettings,signal?:AbortSignal){
  signal?.throwIfAborted();
  const runner=sceneRunner(settings);
  signal?.addEventListener('abort',runner.close,{once:true});
  try{
    // A loop can return to its first frame. Sample interior frames at
    // non-uniform intervals so the endpoints alone never decide this warning.
    const frames=new Set([0,.23,.5,.79,1].map(f=>Math.round(f*(settings.frames-1))));
    let first:string,changed=false;
    for(const f of frames){
      const commands=await runner.paint(f);
      if(changed)continue;
      const data=JSON.stringify(commands);
      if(first===undefined)first=data;else changed=first!==data;
    }
    return changed;
  }finally{signal?.removeEventListener('abort',runner.close);runner.close();}
}
