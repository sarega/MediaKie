import {type KieCatalogCheck,type KieCatalogModel} from './kieCatalog';
import {engineManifest} from './productionEngines';
import {OPENCODE_PIN,openCodePackages,type OpenCodeFeed} from './openCodeUpdates';

export const pins={HyperFrames:engineManifest.motion.sdk,Bloodshot:engineManifest.preset.bloodshot};
export type EngineName=keyof typeof pins;
export const engineNames=Object.keys(pins) as EngineName[];
export type Release={version?:string;checkedAt:string;partial?:boolean;components?:Record<string,string|undefined>;failedAt?:string};
export type Releases=Record<EngineName,Release>;
export function newer(next:string,base:string){
  const parts=next.split('.').map(Number),old=base.split('.').map(Number);
  for(let i=0;i<Math.max(parts.length,old.length);i++){
    const delta=(parts[i]??0)-(old[i]??0);
    if(delta)return delta>0;
  }
  return false;
}
export type Review={
  catalog?:KieCatalogCheck;
  added:string[];
  changed:string[];
  skipped:string[];
  newChat?:string[];
  changedChat?:string[];
  skippedChat?:string[];
  seen?:Record<string,string>;
  releases?:Releases;
  openCode?:OpenCodeFeed;
  reviewed?:string[];
  installed?:Partial<Record<EngineName,string>>;
};
export const emptyReview=():Review=>({added:[],changed:[],skipped:[]});
export function openCodeAlerts(state:Review){
  // The CLI, native executable, SDK and plugin can be published at different
  // times. Count each OpenCode release once, even as packages catch up.
  const versions=[...new Set(openCodePackages.map(id=>state.openCode?.[id]?.version)
    .filter((v):v is string=>!!v&&newer(v,OPENCODE_PIN)))].sort((a,b)=>newer(a,b)?-1:newer(b,a)?1:0);
  const keys=versions.map(version=>'OpenCode:'+version);
  const pendingVersion=versions.find((_,i)=>!state.reviewed?.includes(keys[i]));
  const cached=!!pendingVersion&&!openCodePackages.some(id=>{
    const release=state.openCode?.[id];
    return release?.version===pendingVersion&&!release.failedAt;
  });
  return {keys,pendingVersion,cached,pending:!!pendingVersion,acknowledged:keys.length>0&&!pendingVersion};
}
export function engineAlerts(state:Review,name:EngineName){
  const report=state.releases?.[name],installed=state.installed?.[name];
  const newerVersions=[report?.version,...Object.values(report?.components??{})].filter((v):v is string=>!!v&&newer(v,pins[name]));
  const latest=newerVersions.sort((a,b)=>newer(a,b)?-1:newer(b,a)?1:0)[0];
  const approved=!!installed&&newer(pins[name],installed);
  // Keep upstream and install acknowledgements independent. A newer app
  // approval is a fresh action even if the release was previously seen.
  const keys=[...(latest?[name+latest]:[]),...(approved?['install:'+name+pins[name]]:[])];
  return {latest,approved,keys,acknowledged:keys.length>0&&keys.every(key=>state.reviewed?.includes(key))};
}
const difference=(before:KieCatalogModel,after:KieCatalogModel)=>before.title!==after.title||
  before.pricing!==after.pricing||before.tasks.join('|')!==after.tasks.join('|');

export function observe(state:Review,catalog:KieCatalogCheck):Review{
  const previous=state.catalog;
  if(previous&&previous.checkedAt>=catalog.checkedAt)return state;
  const seen:Record<string,string>={...state.seen};
  const supported=new Set(catalog.supportedIds);
  function track(models:KieCatalogModel[],prior:KieCatalogModel[]|undefined,added:string[],changed:string[],chat=false){
    const old=new Map(prior?.map(m=>[m.id,m]));
    const fresh=new Set(added),modified=new Set(changed);
    const result=models.map(m=>{
      const before=old.get(m.id);
      const id=(chat?'chat:':'media:')+m.id;
      if(before&&!catalog.badgesAvailable&&before.badge)m={...m,badge:before.badge};
      const detected=!!prior&&!before&&!seen[id]&&!seen['base:'+id];
      if(!prior||before&&!seen[id])seen['base:'+id]??=previous?.checkedAt??catalog.checkedAt;
      const announced=m.badge==='new'&&before?.badge!=='new'&&!seen['badge:'+id];
      const released=before?.badge==='soon'&&catalog.badgesAvailable&&m.badge!=='soon';
      if(m.badge==='new')seen['badge:'+id]??=catalog.checkedAt;
      if(detected)seen[id]=catalog.checkedAt;
      if(detected||announced||released){
        fresh.add(m.id);
      }else if(before&&difference(before,m))modified.add(m.id);
      if(m.badge==='soon'||!chat&&supported.has(m.id))fresh.delete(m.id);
      if(fresh.has(m.id)||m.badge==='soon')modified.delete(m.id);
      return m;
    });
    const ids=result.map(m=>m.id);
    return {models:result,added:ids.filter(id=>fresh.has(id)),changed:ids.filter(id=>modified.has(id))};
  }
  const media=track(catalog.models,previous?.models,state.added,state.changed);
  const chat=track(catalog.chatModels??[],previous?.chatModels,state.newChat??[],state.changedChat??[],true);
  return {...state,seen,catalog:{...catalog,models:media.models,chatModels:chat.models},
    added:media.added,changed:media.changed,newChat:chat.added,changedChat:chat.changed,
    skipped:state.skipped.filter(id=>!supported.has(id))};
}

// Explicit family successors when Kie changed the endpoint naming scheme.
// These labels are for triage only and never substitute one API for another.
const successors:Record<string,string[]>={
  '4o-image-api':['gpt-image-2-6/flare-image-to-image','gpt-image-2-image-to-image'],
  'wan/2-2-a14b-image-to-video-turbo':['wan/2-7-image-to-video','wan/2-6-image-to-video'],
  'wan/2-2-a14b-text-to-video-turbo':['wan/2-7-text-to-video','wan/2-6-text-to-video'],
  'kling/v2-1-pro':['kling-4.5-preview/image-to-video','kling-2.6/image-to-video'],
  'kling/v2-1-standard':['kling-4.5-preview/image-to-video','kling-2.6/image-to-video'],
  'kling-3.0-omni/reference-to-video':['kling-4.5-preview/reference-to-video','kling-4.0/reference-to-video'],
};
export function successor(id:string,supported:Set<string>){
  const known=Object.hasOwn(successors,id)&&successors[id].find(ref=>supported.has(ref));
  if(known)return known;
  // Compare the same task and variant only. Do not treat resolutions, days,
  // asset counts, or arbitrary numbers as releases.
  const version=/^([a-z][a-z0-9_-]*?[/_-]v?|qwen)(\d{1,2}(?:[.-]\d{1,2}){0,2})([/_-][a-z].*|)$/i;
  const match=id.match(version);
  if(!match)return;
  const [,prefix,current,suffix]=match;
  let best=current.replaceAll('-','.'),chosen:string|undefined;
  for(const candidate of supported){
    const other=candidate.match(version);
    if(!other||other[1]!==prefix||other[3]!==suffix)continue;
    const v=other[2].replaceAll('-','.');
    if(newer(v,best)){best=v;chosen=candidate;}
  }
  return chosen;
}
export function classify(state:Review){
  const all=state.catalog?.models??[],supported=new Set(state.catalog?.supportedIds);
  const unmapped=all.filter(m=>!supported.has(m.id));
  const skipped=unmapped.filter(m=>state.skipped.includes(m.id));
  const older=new Map<string,string>();
  for(const m of unmapped){
    const replacement=successor(m.id,supported);
    if(replacement)older.set(m.id,replacement);
  }
  const pending=all.filter(m=>!state.skipped.includes(m.id)&&!older.has(m.id)&&m.badge!=='soon'&&
    (state.added.includes(m.id)||state.changed.includes(m.id)));
  const pendingChat=(state.catalog?.chatModels??[]).filter(m=>m.badge!=='soon'&&!state.skippedChat?.includes(m.id)&&
    (state.newChat?.includes(m.id)||state.changedChat?.includes(m.id)));
  const engines=engineNames.filter(key=>{
    const {keys,acknowledged}=engineAlerts(state,key);
    return keys.length>0&&!acknowledged;
  });
  const openCode=openCodeAlerts(state);
  return {pending,pendingChat,older,skipped,unmapped,engines,openCode,
    count:pending.length+engines.length+pendingChat.length+Number(openCode.pending)};
}
