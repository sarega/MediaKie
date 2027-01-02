import type {ProductionAsset} from './assets';
import {primaryWorkflow,supportsWorkflow} from './workflows';
import type {RegistryModel} from './registry';
import {freshDraft} from './creationDraft';
import {getShootingCapability} from './shootingModels';
import {isHappyWan} from './happywan';
import {fpsExact,SUPPORTED_FPS} from './timebase';
import {sceneProfiles} from './productionScene';
import type {ProductionHandoff} from './productionToolDispatch';

export type CinemaMode='reference'|'frames';
export const invalidPrevis='Select a saved Bloodshot video in this project.';
export const noCinemaModel='Enable a compatible reference video model or use start and end frames.';
export function localSceneVideo(a:ProductionAsset,projectId:string){
  const r=a?.sceneRender,m=a?.metadata;
  const root=projectId==='default'?'/library/':'/projects/'+projectId+'/library/';
  const preset=r&&sceneProfiles[r.profile];
  return !!r&&r.version===1&&preset?.ext==='mp4'&&r.role===(r.profile==='final'?'final':'previs')&&
    r.frame===0&&Number.isInteger(r.frames)&&r.frames>0&&r.frames<=180&&SUPPORTED_FPS.some(f=>f===r.fps)&&
    a.kind==='video'&&typeof a.url==='string'&&a.url.startsWith(root)&&
    /^[\w-]+\.mp4$/.test(a.url.slice(root.length))&&/^[a-f0-9]{64}$/.test(a.contentDigest)&&
    m?.codec==='h264'&&m.mimeType==='video/mp4'&&m.width===preset.width&&m.height===preset.height&&
    Number.isSafeInteger(m.bytes)&&m.bytes>0&&m.bytes<=250*1024*1024&&m.duration>0&&
    m.fps===fpsExact(r.fps)&&m.duration===r.frames/m.fps;
}
export function cinemaModels(models:readonly RegistryModel[],a:ProductionAsset,mode:CinemaMode){
  const m=a.metadata;
  return models.filter(model=>{
    if(model.unavailableReason||!model.mappings?.length||primaryWorkflow(model)!=='text-to-video'||!supportsWorkflow(model,mode)||
      !isHappyWan(model.id)&&!['wan/3-0-video','wan/3-0-video-prime'].includes(model.id))return false;
    const cap=getShootingCapability(model.id);
    if(!cap)return false;
    const file=(key:string,kind:string)=>model.params?.some(p=>p.key===key&&p.type==='file'&&p.accept?.includes(kind));
    return mode==='frames'?cap.supportsFirstLast&&file('first_frame_url','image')&&file('last_frame_url','image'):
      cap.maxVideos>0&&file('reference_video_urls','video')&&m.bytes<=cap.maxVideoBytes&&
      m.duration>=cap.minClipSec&&m.duration<=cap.maxClipSec;
  });
}
export function sceneCinemaDraft(projectId:string,asset:ProductionAsset,model:RegistryModel,mode:CinemaMode,
  prompt:string,draftId:string,frames?:string[],duration?:number):ProductionHandoff{
  if(!localSceneVideo(asset,projectId)||typeof prompt!=='string'||!prompt.trim()||prompt.length>2000)throw Error(invalidPrevis);
  if(!['reference','frames'].includes(mode)||!cinemaModels([model],asset,mode).length)throw Error(noCinemaModel);
  const settings:Record<string,any>={...freshDraft(model,mode),__workflow:mode,__recipeVersion:1,audio:false};
  const root=projectId==='default'?'/library/':'/projects/'+projectId+'/library/';
  if(mode==='frames'){
    if(!Array.isArray(frames)||frames.length!==2||!frames.every(url=>typeof url==='string'&&url.startsWith(root)&&/^reference-[a-f0-9]{64}\.png$/.test(url.slice(root.length))))
      throw Error(invalidPrevis);
    [settings.first_frame_url,settings.last_frame_url]=frames;
  }else settings.reference_video_urls=[asset.url];
  const sec=duration??Math.max(2,Math.ceil(asset.metadata.duration));
  const cap=getShootingCapability(model.id);
  if(!cap?.durationRange||!Number.isInteger(sec)||sec<cap.durationRange.min||sec>cap.durationRange.max||
    mode==='reference'&&sec+asset.metadata.duration>cap.maxTotalInOutVideoSec)throw Error(noCinemaModel);
  settings.duration=sec;
  return {area:'video',model,workflow:mode,remix:{id:draftId,prompt:prompt.trim(),settings}};
}
