import React,{useEffect,useMemo,useRef,useState} from 'react';
import {FolderPlus,RefreshCw,X} from 'lucide-react';
import type {ProductionLibrary} from '../../models/assets';
import type {LinkedClip,LinkReport} from '../../models/poolLinks';
import {filterPool,formatPoolBytes,indexAsset} from '../../models/mediaPoolView';
import {binIndex} from '../../models/mediaBins';
import {choosePoolDirectory,poolDesktop} from '../../lib/mediaPoolDesktop';
import {poolPost,poolRequest} from '../../lib/mediaPoolQueue';
import {useVisibleAssetSelection} from '../../lib/useVisibleAssetSelection';
import {notifyLibraryChanged} from '../../lib/libraryEvents';
import {workspaceDialog} from '../../ui/workspaceDialog';
import {ui} from '../../i18n';
import {poolButton,poolField,rootLabel} from './PoolBins';
import {PoolControls,usePoolView} from './PoolControls';
import {PoolSurface} from './PoolSurface';
import {AssetPreviewModal} from '../AssetPreviewModal';

const storageKey='mediakie:pool:external';
const pathOf=(clip:LinkedClip)=>clip.relative.slice(0,-1).join('/');
const online=(clip:LinkedClip)=>clip.state==='linked';
const caption=(clip:LinkedClip)=>clip.state==='offline'?ui('Offline'):clip.state==='changed'?ui('File changed'):pathOf(clip)||ui('Linked');
export function PoolLinks({projectId,data,binId,reload,close}:{
  projectId:string;data:ProductionLibrary;binId:string;reload:()=>Promise<void>;close:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const base='/api/projects/'+encodeURIComponent(projectId);
  const [chosen,choose]=useState('');
  const links=data.linkedFolders??[];
  const ref=links.find(l=>l.id===chosen)??links[0];
  const [report,setReport]=useState<LinkReport>();
  const [pending,setPending]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [refresh,tick]=useState(0);
  const [preview,open]=useState<LinkedClip>();
  const tree=useMemo(()=>binIndex(data.bins),[data.bins]);
  const [destination,setDestination]=useState<string>();
  const bin=destination??ref?.binId??binId;
  const target=tree.byId.has(bin)?bin:'';
  const [folder,setFolder]=useState('');
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState('');
  const [view,setView]=usePoolView(storageKey,136);
  const desktop=poolDesktop();
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    setReport(undefined);
    if(!ref||!desktop)return;
    const controller=new AbortController();
    setError('');setPending(true);
    poolRequest(base,'links/'+ref.id,{signal:controller.signal}).then(next=>{
      if(!controller.signal.aborted)setReport(next);
    }).catch(e=>{if(!controller.signal.aborted)setError(ui(e.message));})
      .finally(()=>{if(!controller.signal.aborted)setPending(false);});
    return ()=>controller.abort();
  },[base,ref?.id,ref?.version,refresh,desktop]);
  const current=ref&&report?.link.version===ref.version?report:undefined;
  const indexed=useMemo(()=>current?.clips.map(a=>indexAsset(a,{folder:pathOf(a),usage:online(a)?'linked':'missing'}))??[],[current]);
  const {matches,groupNames}=useMemo(()=>filterPool<LinkedClip>(indexed,query,view,a=>
    (!kind||a.kind===kind)&&(!folder||pathOf(a)===folder||pathOf(a).startsWith(folder+'/'))),[indexed,query,view,folder,kind]);
  const available=useMemo(()=>matches.filter(online),[matches]);
  const [selected,select,selectedIds]=useVisibleAssetSelection(available);
  const bytes=available.reduce((sum,a)=>sum+(selectedIds.has(a.id)?a.metadata.bytes??0:0),0);
  const missing=current?.clips.filter(a=>!online(a)).length??0;
  const change=async(action:'link'|'rescan'|'relink'|'disconnect'|'import')=>{
    if(busy||!desktop)return;
    setBusy(true);setError('');setStatus('');
    try{
      if(action==='disconnect'&&!await workspaceDialog(ui('Disconnect “{0}”?',ref.name),
        'Original files and imported copies will stay in place.','Disconnect'))return;
      if(action==='import'&&!await workspaceDialog('Copy to project',
        ui('Copy {0} files ({1}) into {2}?',selected.length,formatPoolBytes(bytes),(tree.label(target)||rootLabel())+' / '+ref.name),
        'Copy to project'))return;
      const ticket=action==='link'||action==='relink'?await choosePoolDirectory(action):undefined;
      if(ticket===null)return;
      setStatus(action==='import'?ui('Importing…'):action==='disconnect'?'':ui('Checking original files…'));
      const result=await poolPost(base,'links',{action,revision:data.revision,linkId:ref?.id,ticket,
        binId:action==='link'?binId:target,clipIds:action==='import'?selected:undefined});
      notifyLibraryChanged(projectId);
      await reload();
      if(action==='link'||action==='disconnect'){setFolder('');setQuery('');setKind('');setDestination(undefined);}
      if(result.link)choose(result.link.id);
      select([]);
      setStatus(action==='import'?ui('Imported {0} · Skipped {1}',result.imported,result.skipped):'');
    }catch(e:any){
      setStatus('');setError(ui(e.message??String(e)));
      if(e.status===409)await reload();
    }finally{setBusy(false);}
  };
  return <dialog ref={dialog} className="studio-scroll m-auto max-h-[94dvh] w-[min(96vw,1200px)] overflow-auto rounded-2xl border border-neutral-700 bg-neutral-950 p-4 text-sm text-neutral-100 backdrop:bg-black/80"
    aria-label={ui('External folders')} onCancel={e=>{e.preventDefault();if(!busy)preview?open(undefined):close();}}>
    <div inert={!!preview} className="space-y-3">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">{ui('External folders')}</h2>
        <button type="button" className={poolButton+' bg-violet-600'} disabled={!desktop||busy} onClick={()=>void change('link')}><FolderPlus size={16}/>{ui('Link external folder')}</button>
        <button type="button" aria-label={ui('Close')} className={poolButton} disabled={busy} onClick={close}><X size={16}/></button>
      </header>
      <p className="text-xs text-neutral-300">{desktop?ui('Read-only originals. Copy clips into the project to edit. Portable archives include all linked files.'):ui('Manage linked folders in the desktop app.')}</p>
      {ref&&<div className="flex flex-wrap items-center gap-2">
        <select aria-label={ui('External folder')} value={ref.id} disabled={busy} className={poolField+' max-w-xs flex-1'} onChange={e=>{
          choose(e.target.value);setFolder('');select([]);setDestination(undefined);setStatus('');
        }}>{links.map(l=><option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}</select>
        <button type="button" className={poolButton} disabled={!desktop||busy} onClick={()=>void change('rescan')}><RefreshCw size={14}/>{ui('Rescan')}</button>
        <button type="button" className={poolButton} disabled={!desktop||busy} onClick={()=>void change('relink')}>{ui('Relink folder')}</button>
        <button type="button" className={poolButton} disabled={!desktop||busy} onClick={()=>void change('disconnect')}>{ui('Disconnect')}</button>
      </div>}
      {error&&<p role="alert" className="text-amber-200">{error}</p>}
      {(pending||status)&&<p role="status" className="text-violet-200">{pending?ui('Checking original files…'):status}</p>}
      {current&&<>
        {(!!missing||current.offline||!!current.skipped)&&<p className="text-xs text-amber-200">
          {current.offline&&ui('Offline')+' · '}{ui('{0} unavailable · {1} skipped during scan',missing,current.skipped)}
        </p>}
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label={ui('Search media')} placeholder={ui('Search media')} value={query} onChange={e=>setQuery(e.target.value)} className={poolField+' flex-1'}/>
          <select aria-label={ui('Folder')} value={folder} onChange={e=>setFolder(e.target.value)} className={poolField+' max-w-xs'}>
            <option value="">{ui('All folders')}</option>
            {current.folders.map(parts=>{const name=parts.join('/');return <option key={name} value={name}>{name}</option>;})}
          </select>
          <select aria-label={ui('Media type')} className={poolField} value={kind} onChange={e=>setKind(e.target.value)}>
            <option value="">{ui('All types')}</option><option value="image">{ui('Images')}</option><option value="video">{ui('Video')}</option><option value="audio">{ui('Audio')}</option>
          </select>
        </div>
        <PoolControls compact external view={view} set={setView} query={query} storageKey={storageKey} scope={{folder,kind}}
          restore={(q,s)=>{setQuery(q);setFolder(current.folders.some(path=>path.join('/')===s.folder)?s.folder:'');setKind(s.kind||'');}}/>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-auto">{ui('{0} assets · {1} selected',matches.length,selected.length)}</span>
          <button type="button" className={poolButton} disabled={!available.length||busy} onClick={()=>select(available.map(a=>a.id))}>{ui('Select all ({0})',available.length)}</button>
          <button type="button" className={poolButton} disabled={!selected.length||busy} onClick={()=>select([])}>{ui('Clear')}</button>
          <select aria-label={ui('Destination bin')} value={target} className={poolField+' max-w-60'} disabled={busy} onChange={e=>setDestination(e.target.value)}>
            <option value="">{rootLabel()}</option>
            {[...tree.byId.keys()].map(id=><option key={id} value={id}>{tree.label(id)}</option>)}
          </select>
          <button type="button" className={poolButton+' bg-violet-600'} disabled={busy||!selected.length} onClick={()=>void change('import')}>{ui('Copy to project')} ({selected.length})</button>
        </div>
        <PoolSurface setView={setView} compact scope={ref.id} prefix="linked-" items={matches} view={view} groups={groupNames}
          sortKey={JSON.stringify([ref.version,folder,query,kind,view])} selected={selectedIds} setSelected={select}
          active={!preview&&!busy} busy={busy} open={a=>{if(online(a))open(a);}} canChoose={online} location={pathOf} badge={caption}/>
      </>}
    </div>
    {preview&&<AssetPreviewModal asset={preview} assets={available} onSelectAsset={a=>open(a as LinkedClip)} onClose={()=>open(undefined)}
      originLabel={ref.name} technicalText={preview.relative.join(' / ')}/>}
  </dialog>;
}
