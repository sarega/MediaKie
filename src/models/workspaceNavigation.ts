import {useEffect,useRef,useState} from 'react';
import type {StudioSection} from './preferences';

export const workspacePages=['Home','Image','Image Editor','Video','Explainer Video','3D Video','Video Editor','Audio','Music','3D','Layers','Workshop','Studio','Library','Projects'] as const;
export type WorkspacePage=typeof workspacePages[number];
export const creationSection=(page:string):StudioSection|undefined=>page==='Image'?'image':page==='Video'?'video':page==='Audio'?'audio':page==='Music'?'music':page==='3D'?'3d':undefined;
export const workspacePage=(section:StudioSection):WorkspacePage=>section==='image'?'Image':section==='video'?'Video':section==='3d'?'3D':section==='music'?'Music':'Audio';
export const pageFromHash=(hash:string):WorkspacePage=>{
 try{const page=decodeURIComponent(hash.replace(/^#workspace=/,''));return workspacePages.includes(page as WorkspacePage)?page as WorkspacePage:'Home';}catch{return 'Home';}
};
const pageHash=(page:WorkspacePage)=>'#workspace='+encodeURIComponent(page);

export function isDeleteKey(event:KeyboardEvent) {
 return ['Backspace','Delete'].includes(event.key) || ['Backspace','Delete'].includes(event.code) ||
   ((!event.key || event.key==='Unidentified') && (event.keyCode===8 || event.keyCode===46));
}

export function isWritableText(target:EventTarget|null) {
 if(!(target instanceof HTMLElement))return false;
 if(target.isContentEditable)return true;
 if(target instanceof HTMLTextAreaElement)return !target.disabled&&!target.readOnly;
 if(target instanceof HTMLInputElement)return !target.disabled&&!target.readOnly&&
   !['button','submit','reset','checkbox','radio','range','file','color','image'].includes(target.type);
 return !!target.closest('[role="textbox"]:not([aria-readonly="true"]):not([aria-disabled="true"])');
}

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
