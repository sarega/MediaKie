import {useEffect,useState} from 'react';
import {defaultShortcuts,readShortcuts,shortcutChanges,shortcutStorageKey,type ShortcutMap} from '../models/editorShortcuts';

function load(){
  try{return readShortcuts(localStorage.getItem(shortcutStorageKey));}
  catch{return defaultShortcuts;}
}

export function saveEditorShortcuts(map:ShortcutMap){
  const changes=shortcutChanges(map);
  if(Object.keys(changes).length)localStorage.setItem(shortcutStorageKey,JSON.stringify(changes));
  else localStorage.removeItem(shortcutStorageKey);
  window.dispatchEvent(new Event(shortcutStorageKey));
}

export function useEditorShortcuts(){
  const [map,setMap]=useState(load);
  useEffect(()=>{
    const refresh=()=>setMap(load());
    const changed=(e:StorageEvent)=>{if(e.key===null||e.key===shortcutStorageKey)refresh();};
    window.addEventListener(shortcutStorageKey,refresh);
    window.addEventListener('storage',changed);
    return ()=>{
      window.removeEventListener(shortcutStorageKey,refresh);
      window.removeEventListener('storage',changed);
    };
  },[]);
  return map;
}
