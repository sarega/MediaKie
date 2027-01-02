import {agentClient} from '../workshop/agentClient';
import type {CanvasKind,TakeDraft,TakeInfo,VideoTake} from '../../models/videoTake';

export function takeStore(projectId:string,kind:CanvasKind){
  const client=agentClient(projectId);
  return {
    async list(){return (await client<TakeInfo[]>('/takes')).filter(i=>i.kind===kind);},
    async read(id:string){
      const value=await client<VideoTake>('/takes/'+encodeURIComponent(id));
      if(value.kind!==kind)throw Error('Take not found.');
      return value;
    },
    async add(draft:TakeDraft,parent?:string){
      const info=await client<TakeInfo>('/takes',{draft,parent});
      return {...draft,...info};
    }
  };
}
