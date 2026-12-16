import {useEffect,useRef,useState} from 'react';
import type {StudioSection} from './preferences';

export const workspacePages=['Home','Image','Image Editor','Video','Video Editor','Audio','Layers','Studio','Library','Projects'] as const;
export type WorkspacePage=typeof workspacePages[number];
export const creationSection=(page:string):StudioSection|undefined=>page==='Image'?'image':page==='Video'?'video':page==='Audio'?'audio':undefined;
export const workspacePage=(section:StudioSection):WorkspacePage=>section==='image'?'Image':section==='video'?'Video':'Audio';
export const pageFromHash=(hash:string):WorkspacePage=>{
 try{const page=decodeURIComponent(hash.replace(/^#workspace=/,''));return workspacePages.includes(page as WorkspacePage)?page as WorkspacePage:'Home';}catch{return 'Home';}
};
const pageHash=(page:WorkspacePage)=>'#workspace='+encodeURIComponent(page);

// History contains only page identity, never private prompts or uploaded media.
export function useWorkspaceNavigation(){
 const [page,setCurrentPage]=useState<WorkspacePage>(()=>pageFromHash(window.location.hash));
 const [visited,setVisited]=useState<Set<WorkspacePage>>(()=>new Set([page]));
 const current=useRef(page);
 const activate=(next:WorkspacePage)=>{
   current.current=next;setCurrentPage(next);
   setVisited(previous=>previous.has(next)?previous:new Set([...previous,next]));
 };
 useEffect(()=>{
   if(!window.location.hash.startsWith('#workspace='))window.history.replaceState(null,'',pageHash(current.current));
   const restore=()=>activate(pageFromHash(window.location.hash));
   window.addEventListener('popstate',restore);
   window.addEventListener('hashchange',restore);
   return()=>{window.removeEventListener('popstate',restore);window.removeEventListener('hashchange',restore);};
 },[]);
 const navigate=(next:WorkspacePage)=>{
   if(current.current!==next){window.history.pushState(null,'',pageHash(next));activate(next);}
 };
 return {page,visited,navigate};
}
