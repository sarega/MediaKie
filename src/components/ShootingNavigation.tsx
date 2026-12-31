import {BookOpen, Layers, BetweenHorizontalStart} from 'lucide-react';
import {ui} from '../i18n';
import React,{useState} from 'react';

export type ShootingPage='image'|'motion'|'voice'|'final'|'start-end'|'fit-gap'|'prompts'|'tracks';
export function ShootingNavigation({page,go,gaps,historyButton}:{
  page:ShootingPage;go:(p:ShootingPage)=>void;gaps:number;historyButton?:React.ReactNode;
}){
  const draft=['image','motion','voice'].includes(page);
  const final=page==='final'||page==='start-end'||page==='fit-gap';
  const tab=(id:ShootingPage,label:string,active=page===id,icon?:React.ReactNode,short?:string)=>(
    <button key={id} type="button" role="tab" aria-selected={active} title={ui(label)} aria-label={ui(label)}
      data-testid={'shooting-tab-'+(label==='Draft'?'draft':label==='Final Video'?'timeline':id)}
      onClick={()=>go(id)}>{icon}<span className={icon?'sr-only':short?'ed-long':''}>{ui(label)}</span>
      {short&&<span className="ed-short">{short}</span>}
    </button>
  );
  return <div className="ed-shooting-nav">
    <div className="ed-main-tabs">
      <div role="tablist" aria-label={ui('Shooting workspace')}>
        {tab('image','Draft',draft)}{tab('final','Final Video',final)}
        {tab('prompts','Prompts',page==='prompts',<BookOpen size={16}/>)}
        {tab('tracks','Tracks',page==='tracks',<Layers size={16}/>)}
      </div>
      {historyButton}
    </div>
    {draft&&<div className="ed-sub-tabs" role="tablist" aria-label={ui('Draft media')}>
      {tab('image','Image / Board',page==='image',undefined,ui('Image'))}{tab('motion','Video Ref')}{tab('voice','Voice')}
    </div>}
    {final&&<div className="ed-sub-tabs">
      <div className="flex items-center gap-3" role="tablist" aria-label={ui('Timeline video')}>
        {tab('final','Reference')}{tab('start-end','Start + End')}
      </div>
      <button type="button" className="ml-auto" aria-label={ui('Fit Gap / Continue')} title={ui('Fit Gap / Continue')}
        data-testid="shooting-tab-fit-gap" aria-pressed={page==='fit-gap'} onClick={()=>go('fit-gap')}>
        <BetweenHorizontalStart size={16}/>{gaps>0&&<span>{gaps}</span>}
      </button>
    </div>}
  </div>;
}

export function PromptShelf({prompts,current,save,use}:{prompts:string[];current:string;save?:(s:string)=>void;use:(text:string)=>void}){
  const [text,write]=useState(current);
  const [query,search]=useState('');
  const matches=prompts.filter(p=>p.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-3">
    <strong className="text-teal-200">{ui('Project prompts ·')} {prompts.length}</strong>
    <textarea aria-label={ui('Prompt asset')} rows={5} className="w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2" maxLength={20000}
      placeholder={ui('Write a reusable direction or paste a prompt')} value={text} onChange={e=>write(e.target.value)}/>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded-lg bg-teal-300 px-3 py-2 font-semibold text-neutral-950 disabled:opacity-40" disabled={!save||!text.trim()||prompts.includes(text.trim())} onClick={()=>save(text.trim())}>{ui('Save prompt')}</button>
      <button type="button" className="rounded-lg border border-neutral-600 px-2 py-2 disabled:opacity-40" disabled={!text.trim()||text.length>10000} onClick={()=>use(text)}>{ui('Use on Prompt Track')}</button>
    </div>
    {text.length>10000&&<p>{ui('Shorten to 10,000 characters to use on the track.')}</p>}
    <input aria-label={ui('Search project prompts')} className="w-full rounded-lg border border-neutral-700 bg-neutral-950 p-2" value={query} placeholder={ui('Search saved prompts')} onChange={e=>search(e.target.value)}/>
    {matches.map((p,i)=><button type="button" key={i} onClick={()=>write(p)} aria-pressed={p===text} className="block w-full whitespace-pre-wrap break-words rounded-lg border border-neutral-700 p-2 text-left aria-pressed:border-teal-400"><span className="line-clamp-4">{p}</span></button>)}
  </div>
}
