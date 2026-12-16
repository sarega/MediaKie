import {useState} from 'react';

const key=(projectId:string,area:string,field:string)=>'mediakie:workspace:'+JSON.stringify([projectId,area,field]);
export function readWorkspaceDraft(projectId:string|null|undefined,area:string,field:string):string{
 if(!projectId)return '';
 try{return sessionStorage.getItem(key(projectId,area,field))||'';}catch{return '';}
}
export function writeWorkspaceDraft(projectId:string|null|undefined,area:string,field:string,value:string){
 if(!projectId)return;
 try{if(value)sessionStorage.setItem(key(projectId,area,field),value);else sessionStorage.removeItem(key(projectId,area,field));}catch{/* In-memory workspace remains available if storage is blocked. */}
}
// Workspace components are keyed by project and explicit New revision.
export function useWorkspaceText(projectId:string|null|undefined,area:string){
 const [text,setText]=useState(()=>readWorkspaceDraft(projectId,area,'text'));
 return [text,(value:string)=>{setText(value);writeWorkspaceDraft(projectId,area,'text',value);}] as const;
}
