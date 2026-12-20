import {emptyStudio,type ProductionStudio} from './assets';

export const sequenceIdentity = (studio:ProductionStudio) => studio.activeSequence || {id:'main',name:'Main edit'};
export function switchSequence(studio:ProductionStudio,id:string):ProductionStudio {
  const active=sequenceIdentity(studio);
  if(active.id===id)return studio;
  const target=studio.savedSequences?.find(item=>item.id===id);
  if(!target)return studio;
  return {...studio,activeSequence:{id:target.id,name:target.name},sequence:target.sequence,savedSequences:[...(studio.savedSequences||[]).filter(item=>item.id!==id),{...active,sequence:studio.sequence}]};
}
export function newSequence(studio:ProductionStudio,id:string,name:string):ProductionStudio {
  const active=sequenceIdentity(studio);
  if(!name.trim()||!id||id===active.id||studio.savedSequences?.some(v=>v.id===id)||(studio.savedSequences?.length||0)>=99)return studio;
  const {ratio,resolution,fps}=studio.sequence;
  return {...studio,activeSequence:{id,name:name.trim().slice(0,200)},sequence:{...emptyStudio().sequence,binAssetIds:[],ratio,resolution,fps},savedSequences:[...(studio.savedSequences||[]),{...active,sequence:studio.sequence}]};
}
