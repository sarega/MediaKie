import React,{useMemo,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {ui} from '../../i18n';
import {mediaContentType,type PoolInput} from '../../lib/mediaPoolImport';
import {poolFormats} from '../../models/poolFormats';
import {formatPoolBytes} from '../../models/mediaPoolView';
import {poolButton,poolField} from './PoolBins';

const kinds=[['','All'],['video','Video'],['image','Images'],['audio','Audio'],['archive','3D']] as const;
const norm=(s:string)=>s.normalize('NFC').toLowerCase();
const pageSize=40;

// Filter just the source manifest. No thumbnail, local path or file content
// is needed until the user approves the copy.
export function useImportChoices(input:PoolInput){
  const [expanded,expand]=useState(false);
  const [query,search]=useState('');
  const [kind,filter]=useState('');
  const [page,turn]=useState(0);
  const [ids,select]=useState<Set<number>>();
  const anchor=useRef<number>();
  const {rows,other}=useMemo(()=>{
    const rows=[],other:string[]=[];
    for(const [id,row] of input.files.entries()){
      const type=mediaContentType(row.file);
      const filename=[...row.path,row.file.name].join('/');
      if(!Object.hasOwn(poolFormats,type)||!row.file.size){other.push(filename);continue;}
      rows.push({id,row,filename,text:norm(filename),kind:poolFormats[type].kind});
    }
    return {rows,other};
  },[input]);
  const visible=useMemo(()=>{
    const term=norm(query).trim();
    return rows.filter(r=>(!kind||r.kind===kind)&&r.text.includes(term));
  },[rows,kind,query]);
  const chosen=useMemo(()=>ids?visible.filter(r=>ids.has(r.id)):visible,[ids,visible]);
  // With no manual picks the filter itself determines what will be imported.
  // After the first click, changing the filter may only shrink a manual set.
  if(ids&&chosen.length!==ids.size)select(new Set(chosen.map(r=>r.id)));
  const subset=useMemo<PoolInput>(()=>{
    const files=chosen.map(r=>r.row);
    if(files.length===rows.length&&!kind&&!query.trim())return {...input,files};
    const keep=new Set<string>();
    for(const file of files)for(let i=1;i<=file.path.length;i++)keep.add(file.path.slice(0,i).join('/'));
    return {...input,files,folders:input.folders.filter(path=>keep.has(path.join('/')))};
  },[chosen,rows,input,kind,query]);
  const resetPage=()=>{turn(0);anchor.current=undefined;};
  const first=page*pageSize;
  const pages=Math.ceil(visible.length/pageSize);
  const toggle=(i:number,shift:boolean)=>{
    const next=new Set(chosen.map(r=>r.id));
    const start=shift&&anchor.current!=null?anchor.current:i;
    const add=!next.has(visible[i].id);
    for(let j=Math.min(i,start);j<=Math.max(i,start);j++){
      const id=visible[j].id;
      if(add)next.add(id);else next.delete(id);
    }
    select(next);
    if(!shift)anchor.current=i;
  };
  const controls=<>
    {!!other.length&&<p className="break-all text-xs text-amber-200">{ui('Unsupported or empty files skipped ({0})',other.length)} · {other.slice(0,3).join(', ')}</p>}
    {rows.length>1&&<div className="space-y-2">
      <button type="button" aria-expanded={expanded} className={poolButton} onClick={()=>expand(!expanded)}>
        {expanded?ui('Hide file list'):ui('Choose files')} · {chosen.length} / {rows.length}
      </button>
      {expanded&&<div className="space-y-2 rounded-xl bg-neutral-950 p-2" onKeyDown={e=>{
        if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'&&!(e.target instanceof HTMLInputElement)){
          e.preventDefault();select(new Set(visible.map(r=>r.id)));
        }
      }}>
        <div className="flex gap-2">
          <input className={poolField+' flex-1'} type="search" aria-label={ui('File or folder name')} placeholder={ui('File or folder name')}
            value={query} onChange={e=>{search(e.target.value);resetPage();}}/>
          <select aria-label={ui('Import media type')} className={poolField} value={kind} onChange={e=>{filter(e.target.value);resetPage();}}>
            {kinds.map(([key,label])=><option key={key} value={key}>{ui(label)}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className={poolButton} disabled={!visible.length} onClick={()=>select(new Set(visible.map(r=>r.id)))}>{ui('Select all ({0})',visible.length)}</button>
          <button type="button" className={poolButton} disabled={!chosen.length} onClick={()=>{select(new Set());anchor.current=undefined;}}>{ui('Clear')}</button>
          <button type="button" className={poolButton} onClick={()=>{select(undefined);search('');filter('');resetPage();}}>{ui('Reset')}</button>
          {pages>1&&<>
            <button type="button" className={poolButton+' ml-auto'} disabled={!page} aria-label={ui('Previous page')} onClick={()=>turn(page-1)}>‹</button>
            <span className="text-xs">{page+1} / {pages}</span>
            <button type="button" className={poolButton} disabled={page+1>=pages} aria-label={ui('Next page')} onClick={()=>turn(page+1)}>›</button>
          </>}
        </div>
        <div key={page+'-'+kind+'-'+query} className="studio-scroll max-h-44 space-y-1 overflow-auto">
          {!visible.length&&<p className="py-2 text-xs text-neutral-300">{ui('No matching files')}</p>}
          {visible.slice(first,first+pageSize).map(({id,row,filename},i)=>{
            const active=!ids||ids.has(id);
            return <button type="button" key={id} aria-label={filename} title={filename} aria-pressed={active}
              className={poolButton+' w-full '+(active?'border-violet-400 bg-violet-950 text-violet-100':'text-neutral-300')}
              onClick={e=>toggle(first+i,e.shiftKey)}>
              <Check className={'shrink-0 '+(active?'':'invisible')} size={15}/><span className="min-w-0 flex-1 truncate text-left">{filename}</span>
              <span className="shrink-0">{formatPoolBytes(row.file.size)}</span>
            </button>;
          })}
        </div>
      </div>}
    </div>}
  </>;
  return {subset,controls};
}
