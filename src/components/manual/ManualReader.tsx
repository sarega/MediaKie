import React,{useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import Markdown,{RuleType} from 'markdown-to-jsx/react';
import {ArrowLeft,ArrowRight,BookOpen,Check,ChevronLeft,ChevronRight,Clapperboard,Copy,List,Maximize2,Search,X} from 'lucide-react';
import {ui,useLanguage,type Language} from '../../i18n';
import {chapters,findChapter,picture,projectSection,searchChapters,type Chapter} from './catalog';
import {Examples} from './Examples';
import type {ManualProps} from './ManualDialog';

type Props=ManualProps & {busy:boolean;setBusy:(busy:boolean)=>void};
type Place={id:string;top:number};
type Illustration={src:string;alt:string};
const positionKey='studio-manual-position-v1';

function lastPlace():Place {
  try {
    const saved=JSON.parse(localStorage.getItem(positionKey) || 'null');
    if(saved && findChapter(saved.id) && Number.isFinite(saved.top) && saved.top>=0)return saved;
  } catch { /* Private browsing can disable storage. */ }
  return {id:'start',top:0};
}
function Zoom({image,close}:{image:Illustration;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [actual,setActual]=useState(false);
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  return <dialog className="manual-zoom" ref={dialog} role="dialog" aria-label={image.alt} aria-modal="true"
    onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}>
    <header><strong>{image.alt}</strong>
      <button type="button" aria-label={ui('Close image')} onClick={close}><X size={20}/></button>
    </header>
    <div className="studio-scroll">
      <button type="button" aria-label={actual?ui('Fit image'):ui('Actual size')} aria-pressed={actual}
        onClick={()=>setActual(!actual)}><img {...image}/></button>
    </div>
  </dialog>;
}
function Highlight({text,terms}:{text:string;terms:string[]}){
  if(!terms.length)return text;
  const pattern=terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  return text.split(new RegExp('('+pattern+')','ig')).map((part,i)=>i%2?<mark key={i}>{part}</mark>:part);
}

const promptLabels=new Map([
  ['prompt-blockout','Draft scene'],['prompt-reframe','Reframe'],['prompt-object','Object'],
  ['prompt-bloodshot','Production Agent'],['prompt-image','Image'],['prompt-video','Video'],['prompt-brief','Brief'],
]);

function PromptExample({label,text,terms}:{label:string;text:string;terms:string[]}){
  const id=React.useId();
  const code=useRef<HTMLElement>(null);
  const [status,setStatus]=useState<'copied'|'manual'>();
  useEffect(()=>{
    if(status!=='copied')return;
    const timer=window.setTimeout(()=>setStatus(undefined),2200);
    return ()=>window.clearTimeout(timer);
  },[status]);
  async function copy(){
    try{
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    }catch{
      // Clipboard permissions vary between desktop WebKit and mobile browsers.
      if(code.current)window.getSelection()?.selectAllChildren(code.current);
      setStatus('manual');
    }
  }
  return <div className="manual-prompt" data-brief={label==='Brief'}>
    <div className="manual-prompt-bar">
      <strong>{ui(label)}</strong>
      <button type="button" aria-describedby={id} onClick={copy}>
        {status==='copied'?<Check size={16}/>:<Copy size={16}/>}
        <span aria-live="polite">{status==='copied'?ui('Copied'):ui('Copy')}</span>
      </button>
    </div>
    <code id={id} ref={code}><Highlight text={text} terms={terms}/></code>
    {status==='manual'&&<small role="status">{ui('Select the text above and copy it manually.')}</small>}
  </div>;
}

export default function ManualReader({request,busy,setBusy,onImported,onProjects}:Props) {
  const appLanguage=useLanguage();
  const [lang,setLang]=useState<Language>(appLanguage);
  const [place,setPlace]=useState(lastPlace);
  const current=findChapter(place.id)!;
  const [projects,setProjects]=useState(current.section===projectSection);
  const [listOpen,setListOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [terms,setTerms]=useState<string[]>([]);
  const [zoom,setZoom]=useState<Illustration>();
  const [available,setAvailable]=useState<Set<string>>(new Set());
  const [large,setLarge]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const text=useRef<HTMLElement>(null);
  const scrollTop=useRef(place.top);
  const list=useRef<HTMLElement>(null);
  const back=useRef<Place[]>([]);
  const [hasBack,setHasBack]=useState(false);
  const filter=query.trim();
  const results=useMemo(()=>filter?searchChapters(filter,lang):[],[filter,lang,appLanguage]);
  const topics=chapters.filter(c=>projects===(c.section===projectSection));
  const index=chapters.indexOf(current);
  const doc=current[lang];
  const introEnd=doc.body.indexOf('\n\n');

  useEffect(()=>{
    // A web-only build still contains every guide. Only packaged builds with
    // verified local examples advertise videos and project copies.
    const controller=new AbortController();
    fetch('/manual/examples.json',{signal:controller.signal}).then(async r=>{
      if(r.ok&&r.headers.get('content-type')?.includes('application/json')){
        const files=await r.json();
        if(Array.isArray(files)&&!controller.signal.aborted)setAvailable(new Set(files));
      }
    }).catch(()=>{});
    return ()=>controller.abort();
  },[]);

  const show=useCallback((chapter:Chapter,match='',previous?:Place)=>{
    if(busy)return;
    if(!previous&&chapter!==current)back.current=[...back.current.slice(-39),{id:current.id,top:scrollTop.current}];
    setHasBack(back.current.length>0);
    setPlace(previous??{id:chapter.id,top:0});
    setProjects(chapter.section===projectSection);
    setListOpen(false);
    setTerms(match?match.split(/\s+/):[]);
    setQuery('');
    setZoom(undefined);
  },[busy,current]);
  const [searchRequest,focusSearch]=useState(0);
  function search() {
    if(busy)return;
    setListOpen(true);
    focusSearch(n=>n+1);
  }
  // A native menu can activate the reader before WebKit resumes painting.
  // Focus as soon as the search field is visible in the committed layout.
  useLayoutEffect(()=>{
    if(!searchRequest)return;
    input.current?.focus();
    input.current?.select();
  },[searchRequest]);
  useEffect(()=>{
    if(busy)return;
    setZoom(undefined);
    if(request.topic==='searchManual')search();
    if(request.topic==='projectGuides'){
      show(chapters.find(c=>c.section===projectSection)!);
      setListOpen(true);
    }
  },[request]);
  useLayoutEffect(()=>{
    const node=text.current!;
    // Closing the parent dialog resets scrollTop in WebKit before the reader
    // unmounts. Keep the last visible position and flush it on close or quit.
    scrollTop.current=place.top;
    const save=()=>{
      try{localStorage.setItem(positionKey,JSON.stringify({id:place.id,top:scrollTop.current}));}catch{}
    };
    let timer:number;
    const remember=()=>{
      if(!node.clientHeight)return;
      scrollTop.current=node.scrollTop;
      clearTimeout(timer);
      timer=window.setTimeout(save,200);
    };
    node.addEventListener('scroll',remember);
    window.addEventListener('pagehide',save);
    node.scrollTop=place.top;
    if(terms.length)node.querySelector('mark')?.scrollIntoView({block:'center'});
    if(node.clientHeight)scrollTop.current=node.scrollTop;
    node.focus({preventScroll:true});
    return ()=>{
      clearTimeout(timer);
      node.removeEventListener('scroll',remember);
      window.removeEventListener('pagehide',save);
      save();
    };
  },[place]);
  useLayoutEffect(()=>{
    if(!list.current)return;
    const selected=list.current.querySelector('[aria-current]');
    if(selected)selected.scrollIntoView({block:'nearest'});
    else list.current.scrollTop=0;
  },[place,projects,filter,listOpen]);
  useLayoutEffect(()=>{
    // Keep the location even when a narrow screen swaps the article for its contents.
    if(!listOpen&&text.current)text.current.scrollTop=scrollTop.current;
  },[listOpen]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.code==='KeyF'&&!zoom){
        e.preventDefault();e.stopPropagation();search();
      }
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[busy,zoom]);
  const options=useMemo<React.ComponentProps<typeof Markdown>['options']>(()=>({
    forceBlock:true,disableParsingRawHTML:true,disableAutoLink:true,
    overrides:{
      a:({href,children}:React.PropsWithChildren<{href?:string}>)=>{
        const target=href?.endsWith('.md')&&findChapter(href.slice(0,-3));
        return target?<button className="manual-link" type="button" data-guide-link={target.id} disabled={busy} onClick={()=>show(target)}>{children}</button>:<>{children}</>;
      },
      img:({src,alt}:{src:string;alt:string})=>{
        const url=picture(src);
        return url?<button className="manual-picture" type="button" aria-label={ui('Enlarge · {0}',alt)}
          onClick={()=>setZoom({src:url,alt})}><img src={url} alt={alt} loading="lazy"/><Maximize2 size={17}/><span>{alt}</span></button>:<span>{alt}</span>;
      },
    },
    renderRule(next,node,_,state) {
      if(node.type===RuleType.codeBlock&&node.lang){
        const label=promptLabels.get(node.lang);
        if(label)return <React.Fragment key={state.key+':'+node.text}>
          <PromptExample label={label} text={node.text} terms={terms}/>
        </React.Fragment>;
      }
      if(node.type===RuleType.text&&terms.length)return <React.Fragment key={state.key}><Highlight text={node.text} terms={terms}/></React.Fragment>;
      return next();
    },
  }),[busy,show,terms,appLanguage]);
  return <div className="manual-body" data-contents={listOpen}>
    <aside aria-label={ui('Guide contents')}>
      <div className="manual-search"><Search size={16}/>
        <input ref={input} value={query} maxLength={100} disabled={busy}
          aria-label={ui('Search guides…')} placeholder={ui('Search guides…')} onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return;
            if(e.key==='Enter'&&results[0])show(results[0].chapter,filter);
            if(e.key==='Escape'&&query){e.preventDefault();setQuery('');}
          }}/>
        {query&&<button type="button" aria-label={ui('Clear search')} onClick={()=>{setQuery('');input.current?.focus();}}><X size={15}/></button>}
      </div>
      {!filter?<div className="manual-tabs">
        <button type="button" disabled={busy} aria-pressed={!projects} onClick={()=>setProjects(false)}><BookOpen size={14}/>{ui('Guides')}</button>
        <button type="button" disabled={busy} aria-pressed={projects} onClick={()=>setProjects(true)}><Clapperboard size={14}/>{ui('Project Guides')}</button>
      </div>:<p role="status">{ui('{0} matching guides',results.length)}</p>}
      <nav ref={list} className="studio-scroll" aria-label={ui('Guide topics')}>
        {filter?<>{results.map(({chapter:c,snippet})=><button key={c.id} type="button" disabled={busy}
          data-guide={c.id} onClick={()=>show(c,filter)}>
          <strong><Highlight text={c[lang].title} terms={filter.split(/\s+/)}/></strong>
          <small><Highlight text={snippet} terms={filter.split(/\s+/)}/></small>
        </button>)}
        {!results.length&&<p>{ui('Try a button name, a project or a shorter phrase.')}</p>}</>
        :topics.map((c,i)=><React.Fragment key={c.id}>
          {topics[i-1]?.section!==c.section&&<h3>{ui(c.section)}</h3>}
          <button type="button" aria-current={current===c?'page':undefined} data-guide={c.id} disabled={busy}
            onClick={()=>show(c)}>{c[lang].title}</button>
        </React.Fragment>)}
      </nav>
    </aside>
    <section className="manual-reading">
      <div className="manual-tools">
        <button type="button" className="manual-contents" title={ui('Guide contents')} aria-label={ui('Guide contents')}
          disabled={busy} onClick={()=>setListOpen(!listOpen)} aria-expanded={listOpen}><List size={19}/></button>
        <button type="button" title={ui('Back')} aria-label={ui('Back')} disabled={busy||!hasBack} onClick={()=>{
          const previous=back.current.pop();
          if(previous)show(findChapter(previous.id)!,'',previous);
        }}><ArrowLeft size={17}/></button>
        <span>{ui(current.section)}</span>
        <button type="button" className="manual-language" aria-label={lang==='th'?ui('Read in English'):ui('Read in Thai')}
          onClick={()=>setLang(lang==='th'?'en':'th')}>{lang==='th'?'EN':'ไทย'}</button>
        <button type="button" title={ui('Larger text')} aria-label={ui('Larger text')} aria-pressed={large} onClick={()=>setLarge(!large)}>{ui('Aa')}</button>
        <button type="button" title={ui('Previous guide')} aria-label={ui('Previous guide')} disabled={busy||!index}
          onClick={()=>show(chapters[index-1])}><ChevronLeft size={18}/></button>
        <button type="button" title={ui('Next guide')} aria-label={ui('Next guide')} disabled={busy||index===chapters.length-1}
          onClick={()=>show(chapters[index+1])}><ChevronRight size={18}/></button>
      </div>
      <article tabIndex={-1} lang={lang} className="studio-scroll" aria-label={doc.title} data-large={large} data-chapter={current.id} ref={text}>
        <div className="manual-copy">
          <h1><Highlight text={doc.title} terms={terms}/></h1>
          <div className="manual-intro"><Markdown options={options}>{introEnd<0?doc.body:doc.body.slice(0,introEnd)}</Markdown></div>
          {current.samples.length>0&&<React.Fragment key={current.id}><Examples chapter={current} available={available}
            busy={busy} setBusy={setBusy} onImported={onImported} onProjects={onProjects}/></React.Fragment>}
          {introEnd>=0&&<Markdown options={options}>{doc.body.slice(introEnd).trim()}</Markdown>}
          {index+1<chapters.length&&<button className="manual-next" type="button"
            disabled={busy} onClick={()=>show(chapters[index+1])}>
            <span>{ui('Next guide')} <strong>{chapters[index+1][lang].title}</strong></span><ArrowRight size={17}/>
          </button>}
        </div>
      </article>
    </section>
    {zoom&&<Zoom image={zoom} close={()=>setZoom(undefined)}/>}
  </div>;
}
