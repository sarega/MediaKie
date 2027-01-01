import {createContext,useContext,useLayoutEffect,useRef} from 'react';
import type {EditorCommand} from '../models/editorShortcuts';

type ActionId = Extract<EditorCommand, 'aiGen' | 'switchMode' | 'toggleLibrary' | 'timelineAgent' | 'fitTimeline' | 'fullscreen'>;
export type EditorActions = Partial<Record<ActionId,{label?:string;run:()=>void}>>;
type Publish = (value:EditorActions|undefined)=>void;
export const NavigationOverlayContext = createContext(false);
export const EditorMenuContext = createContext<Publish|null>(null);

// Only publish changes visible in the menu. A moving playhead must not render
// the entire app, but each invocation must still use the current selection.
export function useEditorMenu(actions:EditorActions|undefined) {
  const publish=useContext(EditorMenuContext);
  const latest=useRef(actions);
  useLayoutEffect(()=>{latest.current=actions;});
  const signature=publish&&actions?JSON.stringify(actions):'';
  useLayoutEffect(()=>{
    if(!publish||!signature)return;
    const menu:EditorActions={};
    for(const id of Object.keys(latest.current!) as ActionId[]){
      menu[id]={label:latest.current![id]?.label,run:()=>latest.current?.[id]?.run()};
    }
    publish(menu);
    return ()=>publish(undefined);
  },[publish,signature]);
}
