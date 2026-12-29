import {useEffect, useMemo, useRef, useState} from 'react';
import type {ProductionAsset, ProductionStudio} from '../../models/assets';
import {guideDimensions} from '../../models/cameraLab';
import type {SceneBoard} from '../../models/storyBoard';
import {sceneArt} from '../../models/setPresets';
import {fullArtwork, loadDesignImage, paintDesignBase} from './designRender';
import {player} from './view';

// All camera cards share one renderer. No playhead dependency, media writes
// or export work. Both cuts can use the same calculated views of a camera.
export function useStoryPictures(projectId:string, s:ProductionStudio, b:SceneBoard, assets:ProductionAsset[]) {
  const renderer=useRef<ReturnType<typeof player>>();
  const [pictures,setPictures]=useState<Map<string,string>>(new Map());
  const scenes=s.workshop?.scenes;
  const links=b.cameras.length?b.cameras:undefined;
  const drafts=JSON.stringify([...new Set([...b.cuts.A,...b.cuts.B].map(r=>r.draftId).filter(Boolean))].sort());
  const art=useMemo(()=>JSON.stringify((scenes??[]).filter(c=>links?.some(l=>l.sceneId===c.id))
    .map(c=>[c.id,sceneArt(s,c,assets)])),[links,scenes,s.shots,s.storyboard,s.development,assets]);
  const source=s.development?.items;
  useEffect(()=>()=>{renderer.current?.dispose();renderer.current=undefined;},[projectId]);
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const photos:Map<string,Record<string,string>>=new Map(JSON.parse(art));
    const next=new Map<string,string>();
    const yieldFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    setPictures(current=>current.size?new Map():current);
    async function draw(){
      for(const id of JSON.parse(drafts) as string[]){
        if(signal.aborted)return;
        const version=source?.flatMap(item=>item.versions).find(v=>v.id===id);
        if(!version)continue;
        try {
          const base=await paintDesignBase(version,key=>loadDesignImage(assets.find(a=>a.id===key)));
          if(signal.aborted)return;
          const card=document.createElement('canvas');card.width=240;card.height=160;
          card.getContext('2d').drawImage(fullArtwork(base,version.strokes,version.moon),0,0,240,160);
          next.set('draft/'+id,card.toDataURL('image/jpeg',.88));
          setPictures(new Map(next));
          await yieldFrame();
        }catch{ /* The main monitor reports missing media. */ }
      }
      if(!links||!scenes||signal.aborted)return;
      let g:ReturnType<typeof player>;
      try{g=renderer.current??=player(document.createElement('canvas'));}catch{return;}
      for(const scene of scenes) {
        const bound=links.filter(l=>l.sceneId===scene.id);
        if(!bound.length)continue;
        if(signal.aborted)return;
        try{
          await g.prepareSet(scene,photos.get(scene.id)??{},projectId,signal);
          if(signal.aborted)return;
          g.resize(guideDimensions(scene,240));
          for(let i=0;i<bound.length;i++){
            if(signal.aborted||g.lost())return;
            const link=bound[i],shot=scene.shots.find(k=>k.id===link.cameraId);
            if(shot){
              g.render(scene,shot,.5,'guide');
              next.set('camera/'+link.shotId,g.frame());
            }
            if(i%3===2||i===bound.length-1){
              setPictures(new Map(next));
              await yieldFrame();
            }
          }
        }catch{ /* Keep other scenes and any fallback artwork available. */ }
      }
    }
    const timer=window.setTimeout(()=>void draw(),70);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[projectId,links,scenes,art,drafts,source,assets]);
  return pictures;
}
