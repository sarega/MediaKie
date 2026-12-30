import {useEffect,useState} from 'react';
import {shortcutStorageKey, type ShortcutMap} from '../models/editorShortcuts';
import {defaultProfiles, loadProfiles, profiles, profileChanges, type Profiles, type ShortcutArea} from '../models/workspaceShortcuts';

const areas = Object.keys(profiles) as ShortcutArea[];
function load(){
  try{return loadProfiles(key=>localStorage.getItem(key));}
  catch{return defaultProfiles;}
}
export function saveShortcutProfiles(next:Profiles,previous:Profiles){
  const before=profileChanges(previous),after=profileChanges(next);
  for(const id of areas){
    if(JSON.stringify(before[id])===JSON.stringify(after[id]))continue;
    const key=profiles[id].storageKey;
    if(Object.keys(after[id]).length)localStorage.setItem(key,JSON.stringify(after[id]));
    else localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event(shortcutStorageKey));
}
export function saveEditorShortcuts(map:ShortcutMap){
  const current=load();
  saveShortcutProfiles({...current,editor:map},current);
}

export function useShortcutProfiles(){
  const [map,setMap]=useState(load);
  useEffect(()=>{
    const refresh=()=>setMap(load());
    const changed=(e:StorageEvent)=>{if(e.key===null||areas.some(id=>profiles[id].storageKey===e.key))refresh();};
    window.addEventListener(shortcutStorageKey,refresh);
    window.addEventListener('storage',changed);
    return ()=>{
      window.removeEventListener(shortcutStorageKey,refresh);
      window.removeEventListener('storage',changed);
    };
  },[]);
  return map;
}
export function useEditorShortcuts(){return useShortcutProfiles().editor;}
export function useCameraShortcuts(){return useShortcutProfiles().camera;}
