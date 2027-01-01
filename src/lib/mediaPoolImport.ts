import {poolMime as types} from '../models/poolFormats';

export const mediaAccept = Object.keys(types).map(extension=>'.'+extension).join(',');

export function isMediaDrop(transfer: DataTransfer) {
  return Array.from(transfer.types).includes('Files') || transfer.files.length > 0 ||
    Array.from(transfer.items || []).some(item=>item.kind==='file');
}

// Snapshot during drop. The webview may clear the drag data after the event.
export function droppedMedia(transfer: DataTransfer) {
  const items = Array.from(transfer.items || []).filter(item=>item.kind==='file');
  if (items.some(item=>item.webkitGetAsEntry?.()?.isDirectory)) return [];
  if (transfer.files.length) return Array.from(transfer.files);
  return items.map(item=>item.getAsFile()).filter((file):file is File=>!!file);
}

export function mediaContentType(file:Pick<File,'name'|'type'>) {
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  return (Object.hasOwn(types,extension)&&types[extension]) || file.type || 'application/octet-stream';
}

type FinderMedia=Pick<File,'name'|'size'|'type'>&{native:string};
export interface PoolFile {file:File|FinderMedia;path:string[];sidecar?:File;companion?:boolean}
export interface PoolInput {files:PoolFile[];folders:string[][];unreadable:string[]}
// Match before flattening folders. A same-named file in another bin cannot
// take the other file's prompt.
function pairSidecars(input:PoolInput){
  const rows=new Map<string,PoolFile|null>();
  const key=(row:PoolFile)=>[...row.path,row.file.name].join('/').normalize('NFC');
  for(const row of input.files){
    const id=key(row);
    rows.set(id,rows.has(id)?null:row);
  }
  input.files=input.files.filter(row=>{
    if('native' in row.file||!row.file.name.endsWith('.json'))return true;
    const match=rows.get(key(row).slice(0,-5));
    if(!match||!rows.get(key(row))||!Object.hasOwn(types,match.file.name.split('.').pop()?.toLowerCase()??''))return true;
    match.sidecar=row.file;
    return false;
  });
  return input;
}
export function pickedMedia(files:File[]):PoolInput{
  const input:PoolInput={files:[],folders:[],unreadable:[]};
  const folders=new Set<string>();
  for(const file of files){
    const parts=(file.webkitRelativePath||file.name).split('/');
    if(parts.some(part=>part.startsWith('.')))continue;
    const path=parts.slice(0,-1);
    input.files.push({file,path});
    for(let i=1;i<=path.length;i++){
      const parts=path.slice(0,i),key=parts.join('/');
      if(!folders.has(key)){folders.add(key);input.folders.push(parts);}
    }
  }
  return pairSidecars(input);
}

// Capture the top-level entries synchronously. Chromium returns directory entries
// in pages, including a final empty page. WebKit may only return a FileList.
export async function readMediaDrop(transfer:DataTransfer):Promise<PoolInput>{
  const items=Array.from(transfer.items||[]).filter(item=>item.kind==='file');
  const entries=items.map(item=>item.webkitGetAsEntry?.());
  if(!entries.some(entry=>entry?.isDirectory))return pickedMedia(droppedMedia(transfer));
  const input:PoolInput={files:[],folders:[],unreadable:[]};
  const fallback=items.map(item=>item.getAsFile());
  const walk=async(entry:FileSystemEntry,path:string[])=>{
    if(entry.name.startsWith('.'))return;
    try{
      if(entry.isFile){
        const file=await new Promise<File>((resolve,reject)=>(entry as FileSystemFileEntry).file(resolve,reject));
        input.files.push({file,path});
      }else if(entry.isDirectory){
        if(path.length>=64)throw Error('Invalid folder depth.');
        const folder=[...path,entry.name];
        input.folders.push(folder);
        const reader=(entry as FileSystemDirectoryEntry).createReader();
        for(;;){
          const page=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));
          if(!page.length)break;
          for(const child of page)await walk(child,folder);
        }
      }
    }catch{input.unreadable.push([...path,entry.name].join('/'));}
  };
  for(const [index,entry] of entries.entries()){
    if(entry)await walk(entry,[]);
    else if(fallback[index])input.files.push({file:fallback[index]!,path:[]});
    else input.unreadable.push('?');
  }
  return pairSidecars(input);
}
