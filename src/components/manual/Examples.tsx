import React,{useRef,useState} from 'react';
import {ArrowRight,FolderPlus} from 'lucide-react';
import {ui} from '../../i18n';
import {workspaceDialog} from '../../ui/workspaceDialog';
import {filename,samplePath,type Chapter} from './catalog';
import type {ManualProps} from './ManualDialog';

type Props=Pick<ManualProps,'onImported'|'onProjects'>&{
  chapter:Chapter; available:Set<string>; busy:boolean; setBusy:(busy:boolean)=>void;
};
export function Examples({chapter,available,busy,setBusy,onImported,onProjects}:Props) {
  const [message,setMessage]=useState('');
  const [done,setDone]=useState(false);
  const inProgress=useRef(false);
  const files=chapter.samples.filter(s=>available.has(filename(s.file)));
  if (!chapter.samples.length) return null;
  async function add(sample:Chapter['samples'][number]) {
    if (inProgress.current) return;
    inProgress.current=true;
    const name=filename(sample.file);
    try {
      if(!await workspaceDialog('Import sample as a new project?',
        ui('“{0}” will be added to Projects. Your current project will stay open and existing work will be kept.',name),
        'Import as new project'))return;
      setDone(false);
      setBusy(true);
      setMessage(ui('Checking project package…'));
      const response=await fetch(samplePath(sample.file));
      if(!response.ok)throw Error();
      const zip=await response.blob();
      if(zip.size!==sample.bytes)throw Error();
      if(crypto.subtle) {
        const hash=await crypto.subtle.digest('SHA-256',await zip.arrayBuffer());
        const digest=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
        if(digest!==sample.sha256)throw Error();
      }
      setMessage(ui('Importing project package…'));
      // Use the existing archive validator. No replace mode, target ID, project
      // switch, provider call or automatic timeline edit is permitted here.
      const result=await fetch('/api/project-archives/import?mode=new',{
        method:'POST',headers:{'Content-Type':'application/zip'},body:zip,
      });
      if(!result.ok)throw Error();
      const payload=await result.json();
      if(!payload.project?.id||payload.replaced!==false)throw Error();
      setMessage(ui('Added “{0}” to Projects.', payload.project.name));
      setDone(true);
      try {await onImported();}
      catch {setMessage(ui('Project imported. Reopen the app to refresh the project list.'));}
    } catch {
      setMessage(ui('Could not import the example. Check the package and free space, then try again.'));
    } finally {inProgress.current=false;setBusy(false);}
  }
  return <section aria-label={ui('Example files')} className="manual-examples">
    {files.filter(s=>s.file.endsWith('.mp4')).map(({file})=><figure key={file}>
      <video controls playsInline preload="metadata" src={samplePath(file)+'#t=0.1'}
        aria-label={ui('Video preview · {0}',filename(file))}/>
      {files.filter(s=>s.file.endsWith('.mp4')).length>1&&<figcaption>{filename(file)}</figcaption>}
    </figure>)}
    {files.filter(s=>s.file.endsWith('.zip')).map(s=><button key={s.file} type="button"
      data-manual-import={filename(s.file)} onClick={()=>void add(s)} disabled={busy}>
      <FolderPlus size={18}/><span><strong>{ui('Import as new project')}</strong>
      <small>{filename(s.file)} · {ui('{0} MB',(s.bytes/1048576).toFixed(1))}</small></span>
    </button>)}
    {!files.length&&<p>{ui('Example files are optional. If you have the project ZIP, use Projects → Import Project.')}</p>}
    {message&&<div role="status">{message} {done&&<button type="button" disabled={busy}
      onClick={onProjects}>{ui('Go to Projects')} <ArrowRight size={16}/></button>}</div>}
  </section>;
}
