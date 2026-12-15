import {useEffect,useState} from 'react';
import {MODEL_REGISTRY,resolveModel} from './registry';
import type {AIModel} from '../types';
import {jsonRequest} from '../generation/client';
export type ModelChange={logicalId:string;enabled:boolean};
type Snapshot={disabledIds:string[];loaded:boolean;error:string};
let snapshot:Snapshot={disabledIds:[],loaded:false,error:''};
let request:Promise<void>|undefined;
const subscribers=new Set<(s:Snapshot)=>void>();
function publish(s:Snapshot){snapshot=s;for(const fn of subscribers)fn(s);}
function ids(data:any):string[]{
 if(!Array.isArray(data?.disabledIds)||data.disabledIds.some((id:unknown)=>typeof id!=='string'))throw new Error('Model Manager requires the latest local server.');
 return [...new Set<string>(data.disabledIds)];
}
export function refreshModelManager(){
 if(!request)request=jsonRequest('/api/model-manager').then(data=>publish({disabledIds:ids(data),loaded:true,error:''})).catch(e=>publish({...snapshot,error:e.message})).finally(()=>{request=undefined;});
 return request;
}
export async function changeModelAvailability(changes:ModelChange[]){
 const data=await jsonRequest('/api/model-manager',{changes});
 publish({disabledIds:ids(data),loaded:true,error:''});
}
export function modelIsEnabled(model:AIModel,disabledIds:readonly string[]){
 const registered=resolveModel(model);
 return !!registered&&!registered.unavailableReason&&!disabledIds.includes(registered.logicalId);
}
export function useModelManager(){
 const [state,setState]=useState(snapshot);
 useEffect(()=>{subscribers.add(setState);setState(snapshot);if(!snapshot.loaded&&!request)void refreshModelManager();return()=>{subscribers.delete(setState);};},[]);
 return state;
}
export const enabledModels=(disabledIds:readonly string[])=>MODEL_REGISTRY.filter(m=>modelIsEnabled(m,disabledIds));
