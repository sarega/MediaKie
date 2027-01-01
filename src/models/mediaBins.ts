import type {ProductionAsset,ProductionLibrary} from './assets';

export interface MediaBin {id:string; name:string; parentId:string; createdAt:string}
export interface MediaCollection {id:string; name:string; assetIds:string[]}
export type PoolEdit =
  | {action:'newBin';name:string;parentId:string}
  | {action:'editBin';binId:string;name:string;parentId:string}
  | {action:'removeBin';binId:string}
  | {action:'move';assetIds:string[];binId:string}
  | {action:'keep';assetIds:string[];value:boolean}
  | {action:'order';assetIds:string[];before:string}
  | {action:'collection';assetIds:string[];name:string}
  | {action:'removeCollection';collectionId:string};

export const binNameKey=(name:string)=>name.normalize('NFC').toLowerCase();
export function cleanBinName(raw:unknown) {
  if (typeof raw!=='string' || !raw.trim() || raw.trim().length>200 || /[/\\\u0000-\u001f]/.test(raw) || /^\.\.?$/.test(raw.trim()))
    throw Error('Choose a valid folder name.');
  return raw.trim().normalize('NFC');
}

// The empty ID is the project root. No UI-supplied name ever becomes a library path.
export function binIndex(bins:readonly MediaBin[]=[]) {
  const byId=new Map<string,MediaBin>();
  const byParent=new Map<string,Map<string,MediaBin>>();
  function add(bin:MediaBin){
    if(!bin || typeof bin.id!=='string'||!bin.id||byId.has(bin.id)||typeof bin.parentId!=='string'||
      !Number.isFinite(Date.parse(bin.createdAt))||cleanBinName(bin.name)!==bin.name)throw Error('Invalid media folder.');
    const siblings=byParent.get(bin.parentId)??new Map();
    const key=binNameKey(bin.name);
    if(siblings.has(key))throw Error('A folder with that name already exists.');
    siblings.set(key,bin);
    byParent.set(bin.parentId,siblings);
    byId.set(bin.id,bin);
  }
  for(const bin of bins)add(bin);
  const paths=new Map<string,MediaBin[]>([['',[]]]);
  function path(id:string) {
    if(paths.has(id))return paths.get(id)!;
    const parts:MediaBin[]=[];
    let current=id;
    while(current!==''){
      const bin=byId.get(current);
      if(!bin)throw Error('Folder not found. Refresh the library.');
      if(parts.length>=64)throw Error('A folder cannot contain itself or exceed 64 levels.');
      parts.unshift(bin);
      current=bin.parentId;
    }
    paths.set(id,parts);
    return parts;
  }
  for(const bin of bins)path(bin.id);
  function ensure(parentId:string,names:string[],makeId:()=>string) {
    if(!Array.isArray(names)||path(parentId).length+names.length>64)throw Error('Invalid folder depth.');
    let id=parentId;
    for(const raw of names){
      const name=cleanBinName(raw);
      let bin=byParent.get(id)?.get(binNameKey(name));
      if(!bin){
        bin={id:makeId(),name,parentId:id,createdAt:new Date().toISOString()};
        add(bin);
      }
      id=bin.id;
    }
    return id;
  }
  return {byId,byParent,path,ensure,label:(id:string)=>path(id).map(b=>b.name).join(' / ')};
}

export function validateBins(data:ProductionLibrary){
  const bins=binIndex(data.bins);
  for(const a of data.assets){
    if(a.binId!==undefined)bins.path(a.binId);
    if(a.keep!==undefined && typeof a.keep!=='boolean')throw Error('Invalid media protection.');
  }
  if(data.linkedFolders!==undefined){
    if(!Array.isArray(data.linkedFolders))throw Error('Invalid external folder.');
    const seen=new Set<string>();
    for(const folder of data.linkedFolders){
      if(!folder||typeof folder.id!=='string'||typeof folder.version!=='string'||!/^([a-f0-9-]{36})$/.test(folder.id)||
        !/^[a-f0-9-]{36}$/.test(folder.version)||seen.has(folder.id)||cleanBinName(folder.name)!==folder.name||
        !Number.isSafeInteger(folder.count)||folder.count<0)throw Error('Invalid external folder.');
      seen.add(folder.id);bins.path(folder.binId);
    }
  }
  if(data.collections!==undefined){
    if(!Array.isArray(data.collections))throw Error('Invalid collections.');
    const seen=new Set();
    for(const c of data.collections){
      if(!c||!c.id||typeof c.id!=='string'||seen.has(c.id)||cleanBinName(c.name)!==c.name||
        !Array.isArray(c.assetIds)||c.assetIds.some(id=>typeof id!=='string'))throw Error('Invalid collection.');
      seen.add(c.id);
    }
  }
}

export function editPool(data:ProductionLibrary,edit:PoolEdit,makeId:()=>string):ProductionLibrary{
  const bins=binIndex(data.bins);
  const next={...data,revision:data.revision+1};
  if(!edit||typeof edit!=='object')throw Error('Invalid library operation.');
  const selected=(ids:string[])=>{
    if(!Array.isArray(ids)||!ids.length)throw Error('Select media first.');
    const chosen=new Set(ids);
    if(data.assets.filter(a=>chosen.has(a.id)).length!==chosen.size)throw Error('Selection has changed. Refresh the library.');
    return chosen;
  };
  const now=new Date().toISOString();
  switch(edit.action){
    case 'newBin': {
      next.bins=[...bins.byId.values(),{id:makeId(),parentId:edit.parentId,name:cleanBinName(edit.name),createdAt:now}];
      break;
    }
    case 'editBin':
    case 'removeBin': {
      const old=bins.byId.get(edit.binId);
      if(!old)throw Error('Folder not found. Refresh the library.');
      if(edit.action==='editBin'){
        next.bins=data.bins!.map(b=>b===old?{...b,name:cleanBinName(edit.name),parentId:edit.parentId}:b);
      }else{
        next.bins=data.bins!.filter(b=>b!==old).map(b=>b.parentId===old.id?{...b,parentId:old.parentId}:b);
        if(data.linkedFolders)next.linkedFolders=data.linkedFolders.map(folder=>folder.binId===old.id?{...folder,binId:old.parentId}:folder);
        next.assets=data.assets.map(a=>a.binId===old.id?{...a,binId:old.parentId,modifiedAt:now}:a);
      }
      break;
    }
    case 'keep':
    case 'move': {
      const ids=selected(edit.assetIds);
      if(edit.action==='move')bins.path(edit.binId);
      else if(typeof edit.value!=='boolean')throw Error('Invalid media protection.');
      next.assets=data.assets.map(a=>ids.has(a.id)?{...a,modifiedAt:now,...(edit.action==='move'?{binId:edit.binId}:{keep:edit.value})}:a);
      break;
    }
    case 'order': {
      const ids=selected(edit.assetIds);
      const sorted=[...data.assets].sort((a,b)=>(a.poolOrder??Infinity)-(b.poolOrder??Infinity));
      const rest=sorted.filter(a=>!ids.has(a.id));
      const i=edit.before?rest.findIndex(a=>a.id===edit.before):rest.length;
      if(i<0)throw Error('Select a different position.');
      rest.splice(i,0,...sorted.filter(a=>ids.has(a.id)));
      const order=new Map(rest.map((a,i)=>[a.id,i]));
      next.assets=data.assets.map(a=>({...a,poolOrder:order.get(a.id)}));
      break;
    }
    case 'collection': {
      const ids=selected(edit.assetIds);
      const name=cleanBinName(edit.name);
      const current=data.collections?.find(c=>binNameKey(c.name)===binNameKey(name));
      const collection={name,id:current?.id??makeId(),assetIds:[...new Set([...(current?.assetIds??[]),...ids])]};
      next.collections=[...(data.collections??[]).filter(c=>c!==current),collection];
      break;
    }
    case 'removeCollection': {
      next.collections=(data.collections??[]).filter(c=>c.id!==edit.collectionId);
      break;
    }
    default: throw Error('Invalid library operation.');
  }
  validateBins(next);
  return next;
}

// Project-specific fields must not leak to the shared master or another project.
export function portableAssetFields(asset:ProductionAsset){
  // Camera slate IDs, cue and sequence anchors belong only to the original
  // membership. A project archive and an in-place restore retain the slate.
  const {binId,poolOrder,keep,addedAt,modifiedAt,cameraTake,...fields}=asset;
  return fields;
}
