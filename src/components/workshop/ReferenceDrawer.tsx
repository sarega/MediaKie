import React,{useEffect,useRef,useState} from 'react';
import {Check,FileText,Link2,Paperclip,Trash2,Video,X} from 'lucide-react';
import {ui} from '../../i18n';
import {createLocalId} from '../../lib/localId';
import {MAX_SOURCES,designVersion,type DesignItem} from '../../models/workshopDesign';
import {linkAllowed,MAX_EXCERPT,MAX_REFERENCES,sourceRoles,validReferences,type ReferenceRole,type DesignReference} from '../../models/workshopSources';
import type {ProductionAsset,ProductionSequence} from '../../models/assets';
import {SavedRange,SourceMedia} from './SourceMedia';
import {capturedSpan,type Capture} from './sourceCapture';

type Page='media'|'document'|'link';
type Props={
  incoming?:import('../../models/workshopSources').SampleRequest;
  item:DesignItem;projectId:string;assets:ProductionAsset[];q:ProductionSequence;
  storeFiles:(files:File[])=>Promise<{ids:string[];assets:ProductionAsset[]}>;
  prepare:(item:DesignItem)=>Promise<number>;
  onSave:(references:DesignReference[],frames:string[])=>void;
};
const roles=()=>({composition:ui('Composition'),performance:ui('Performance'),timing:ui('Timing'),dialogue:ui('Dialogue'),research:ui('Research')});
const pages=()=>({media:ui('Video & sound'),document:ui('Document'),link:ui('Link')});
const entryPage=(r:DesignReference):Page=>r?.kind==='link'?'link':r?.kind==='document'?'document':'media';
function icon(page:Page){return page==='media'?<Video size={16}/>:page==='document'?<FileText size={16}/>:<Link2 size={16}/>;}

export function ReferenceDrawer(props:Props){
  const {item,projectId,incoming,q,assets,prepare,onSave,storeFiles}=props;
  const v=designVersion(item);
  const readOnly=!!v.approval;
  const refs=v.references??[];
  const [open,toggle]=useState(!!incoming&&!readOnly);
  const [page,tab]=useState<Page>('media');
  const [active,choose]=useState<DesignReference>();
  const [label,name]=useState('');
  const [credit,by]=useState('');
  const [locator,at]=useState('');
  const [role,scope]=useState<ReferenceRole>('composition');
  const [url,address]=useState('');
  const [excerpt,write]=useState('');
  const [documentText,load]=useState('');
  const [preview,show]=useState<Capture>();
  const [busy,lock]=useState(false);
  const [error,warn]=useState('');
  const [audio,sound]=useState(false);
  const box=useRef<HTMLDialogElement>(null),paper=useRef<HTMLTextAreaElement>(null);
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    if(!open)return;
    const node=box.current;
    node.showModal();
    return ()=>node.close();
  },[open]);
  function reset(p:Page,entry?:DesignReference){
    tab(p);choose(entry);name(entry?.label??'');by(entry?.credit??'');at(entry?.locator??'');
    scope(entry?.role??(p==='media'?'composition':'research'));address(entry?.url??'');write(entry?.excerpt??'');
    sound(entry?.kind==='audio');load('');show(undefined);warn('');
  }
  const close=()=>{toggle(false);reset('media');};
  const start=(entry?:DesignReference)=>{reset(entryPage(entry),entry);toggle(true);};
  async function readDocument(file?:File){
    if(!file)return;
    lock(true);warn('');load('');write('');
    try{
      if(!/\.(txt|md|srt|vtt|csv|json)$/i.test(file.name)||file.size>1_000_000)throw Error();
      const value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(!value.trim()||value.includes('\0'))throw Error();
      if(mounted.current){load(value);name(file.name.slice(0,160));}
    }catch{if(mounted.current)warn('Select a UTF-8 text file up to 1 MB or paste a passage.');}
    finally{if(mounted.current)lock(false);}
  }
  function takeSelection(){
    const area=paper.current;
    const value=area.value.slice(area.selectionStart,area.selectionEnd).trim();
    if(!value||value.length>MAX_EXCERPT){warn('Highlight up to 1,600 characters in the document first.');return;}
    write(value);warn('');
  }
  const importFile=async(file:File)=>{
    const mime=({'audio/x-wav':'audio/wav','audio/x-m4a':'audio/mp4','audio/wave':'audio/wav'} as Record<string,string>)[file.type]||file.type;
    if(!/^video\/(mp4|quicktime|webm)$|^audio\/(mpeg|mp4|wav|ogg|flac)$/.test(mime)||file.size>250*1024*1024)
      throw Error(ui('Choose a supported audio or video file up to 250 MB.'));
    const result=await storeFiles([file.type===mime?file:new File([file],file.name,{type:mime})]);
    return result.assets.find(a=>a.id===result.ids[0]);
  };
  useEffect(()=>{if(preview&&box.current)box.current.scrollTop=0;},[preview]);
  const valid=!readOnly&&label.trim()&&(page==='document'?excerpt.trim():page==='link'?linkAllowed(url.trim()):preview||active?.span);
  async function add(){
    if(!valid||busy)return;
    warn('');lock(true);
    try{
      let span=active?.span,library=assets;
      if(preview){
        const count=preview.parts.filter(p=>p.type==='head'||p.type==='tail').length;
        if(count+v.sources.length>MAX_SOURCES)throw Error('Choose up to 12 source images.');
        const revision=await prepare(item);
        if(revision!==preview.revision){show(undefined);throw Error('Project changed. Review the range.');}
        if(!mounted.current)return;
        const result=await storeFiles(preview.parts.map(p=>p.file));
        span=capturedSpan(preview,result.ids);library=result.assets;
      }
      if(!mounted.current)return;
      const ref:DesignReference={
        id:active?.id??createLocalId(),kind:page==='media'?audio?'audio':'video':page,
        label:label.trim(),role,credit:credit.trim(),locator:locator.trim(),excerpt:excerpt.trim(),
        ...(page==='link'?{url:url.trim()}:{}),...(span?{span}:{}),
      };
      const entries=active?refs.map(r=>r.id===ref.id?ref:r):[...refs,ref];
      if(!validReferences(entries,new Map(library.map(a=>[a.id,a.kind]))))throw Error('Check these reference details and selected media.');
      onSave(entries,preview?span.frames:[]);
      close();
    }catch(e){if(mounted.current)warn(e.message);}
    finally{if(mounted.current)lock(false);}
  }
  return <>
    {!readOnly&&<button type="button" data-testid="add-reference" data-tip="" aria-label={ui('Clip, sound, text or link')} disabled={refs.length>=MAX_REFERENCES} onClick={()=>start()}>
      <Paperclip size={18}/><span>{ui('Attach')}</span></button>}
    {!!refs.length&&<div className="wr-list" data-testid="reference-list">
      <small>{ui('Reference notes & ranges')} · {refs.length}</small>
      {refs.map(r=><div key={r.id}>
        <button type="button" data-reference-id={r.id} title={r.label} onClick={()=>start(r)}>
          {icon(entryPage(r))}<span>{r.label}<small>{roles()[r.role]}{r.span?' · '+r.span.from+'–'+r.span.to:''}</small></span>
        </button>
        {!readOnly&&<button type="button" className="dw-quiet" title={ui('Detach note or range. Imported files stay in Library.')}
          aria-label={ui('Detach reference {0}',r.label)} data-reference-remove={r.id} onClick={()=>onSave(refs.filter(x=>x.id!==r.id),[])}>
          <Trash2 size={15}/></button>}
      </div>)}
    </div>}
    {open&&<dialog ref={box} className="dw-dialog wr-dialog" aria-label={ui('Workshop reference')} data-testid="reference-dialog"
      onCancel={e=>{e.preventDefault();if(!busy)close();}} onDrop={e=>{e.preventDefault();e.stopPropagation();}} onDragOver={e=>{e.preventDefault();e.stopPropagation();}}>
      <div className="dw-heading"><h3><Paperclip size={17}/>{ui('Workshop reference')} · {item.name} · v{v.number}</h3>
        <button type="button" disabled={busy} aria-label={ui('Close')} onClick={close}><X size={16}/></button>
      </div>
      {!active&&<div className="wr-tabs" role="group" aria-label={ui('Reference type')}>
        {(['media','document','link'] as const).map(p=><button type="button" key={p} disabled={busy} aria-pressed={p===page}
          data-reference-tab={p} onClick={()=>{if(page!==p)reset(p);}}>{icon(p)}{pages()[p]}</button>)}
      </div>}
      <div className="wr-columns">
        <section>
          {page==='media'&&(active?<SavedRange span={active.span} assets={assets}/>:
            <SourceMedia q={q} incoming={incoming} projectId={projectId} assets={assets} prepare={()=>prepare(item)} importFile={importFile}
              preview={preview} onPreview={show} onKind={(isAudio,title)=>{
                sound(isAudio);name(title.slice(0,160));scope(isAudio?'performance':'composition');write('');
              }} onExcerpt={s=>write(s.slice(0,MAX_EXCERPT))} disabled={busy} onBusy={lock} error={warn}/>)}
          {page==='link'&&<>
            <label>{ui('Source URL')}<input type="url" data-testid="reference-url" maxLength={1200} value={url} disabled={readOnly||busy}
              placeholder={ui('https://…')} onChange={e=>address(e.target.value)}/></label>
            <p className="dw-help">{ui('Unopened link. This records the address only. Paste any passage you want to use.')}</p>
            {url&&!linkAllowed(url.trim())&&<small className="dw-warning">{ui('Use HTTP or HTTPS without a username or password.')}</small>}
            <small>{ui('Remove private access tokens before sharing a link.')}</small>
          </>}
          {page==='document'&&<>
            {!readOnly&&<label>{ui('Local text file · optional')}<input type="file" accept=".txt,.md,.srt,.vtt,.csv,.json" data-testid="reference-document"
              disabled={busy} onChange={e=>{void readDocument(e.target.files[0]);e.target.value='';}}/></label>}
            <p className="dw-help">{ui('Only the excerpt and source details are saved. Paste text from a script, notes or a PDF.')}</p>
            {!!documentText&&<>
              <textarea ref={paper} data-testid="document-text" rows={8} readOnly value={documentText} aria-label={ui('Select a passage')}/>
              <button type="button" data-testid="take-selection" onClick={takeSelection}>{ui('Use highlighted passage')}</button>
            </>}
          </>}
        </section>
        <section>
          <label>{ui('Local label')}<input disabled={readOnly||busy} maxLength={160} value={label} data-testid="reference-label"
            onChange={e=>name(e.target.value)}/></label>
          <label>{ui('Reference role')}<select disabled={readOnly||busy} value={role} onChange={e=>scope(e.target.value as ReferenceRole)}>
            {sourceRoles.map(t=><option value={t} key={t}>{roles()[t]}</option>)}
          </select></label>
          <label>{page==='media'?ui('Transcript or observation'):ui('Selected excerpt')}
            <textarea rows={4} maxLength={MAX_EXCERPT} disabled={readOnly||busy} value={excerpt} data-testid="reference-excerpt" onChange={e=>write(e.target.value)}/>
          </label>
          <div className="wr-bounds">
            <label>{ui('Page or section')}<input value={locator} disabled={readOnly||busy} maxLength={120} onChange={e=>at(e.target.value)}/></label>
            <label>{ui('Credit')}<input value={credit} disabled={readOnly||busy} maxLength={240} data-testid="reference-credit" onChange={e=>by(e.target.value)}/></label>
          </div>
        </section>
      </div>
      <small>{ui('These details stay in the project. Choose time, words, origin or pictures separately in Agent → Context.')}</small>
      {error&&<p className="dw-error" role="alert">{ui(error)}</p>}
      <div className="dw-row wr-confirm">
        <button type="button" disabled={busy} onClick={close}>{readOnly?ui('Close'):ui('Cancel')}</button>
        {page==='media'&&!active&&!preview&&<button type="button" className="dw-quiet" disabled={busy}
          onClick={()=>{const target=box.current.querySelector('[data-testid="prepare-reference"]')||box.current.querySelector('select');
            target?.scrollIntoView({block:'center'});target?.focus();}}>{ui('Select and preview first')}</button>}
        {!readOnly&&<button className="dw-primary" type="button" disabled={!valid||busy} data-testid="reference-save" onClick={add}>
          <Check size={15}/>{active?ui('Save changes'):ui('Add reference')}
        </button>}
      </div>
    </dialog>}
  </>;
}
