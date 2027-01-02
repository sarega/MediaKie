import React,{useEffect,useState} from 'react';
import {ui} from '../../i18n';
import {kiePlanner,type KieSelection} from '../../models/kieAgentModels';
import {agentAvailability} from '../../models/updateAvailability';
import {saveReview,useUpdates} from '../../models/updateStore';
import {kieLibrary} from '../../components/agent/KieAgentOptions';
import {UpdateBadge} from '../UpdateBadge';
import {SelectionToggle} from '../ToggleSwitch';

const button='min-h-9 rounded-lg border border-neutral-700 px-3 py-2 text-xs disabled:opacity-50';
export function AgentModelLibrary({library,onSaved}:{library?:KieSelection;onSaved:(value:KieSelection)=>void}){
  const {state,pendingChat}=useUpdates();
  const {catalog,newChat=[],skippedChat=[],changedChat=[]}=state;
  const [query,search]=useState(''),[filter,choose]=useState('all');
  const [busy,wait]=useState(false),[error,warn]=useState('');
  const [draft,edit]=useState<KieSelection>();
  const ids=draft?.ids??library?.ids??[];
  const chat=catalog?.chatModels??[];
  // Keep newly selected rows in this filter until the selection is saved.
  const ready=new Set(chat.filter(m=>!library?.ids.includes(m.id)&&!skippedChat.includes(m.id)&&
    agentAvailability(m,true,!!library,false,false)==='Ready to add').map(m=>m.id));
  const rows=[...chat,...(library?.ids??[]).filter(id=>!chat.some(m=>m.id===id)).map(id=>({id,title:id,pricing:'',tasks:['Chat'],badge:undefined}))];
  const visible=rows.filter(m=>[m.id,m.title].join(' ').toLowerCase().includes(query.trim().toLowerCase())&&(
    filter==='all'||filter==='ready'&&ready.has(m.id)||filter==='saved'&&ids.includes(m.id)||filter==='pending'&&pendingChat.some(p=>p.id===m.id)||
    filter==='skipped'&&skippedChat.includes(m.id)));
  const pending=(id:string)=>pendingChat.some(m=>m.id===id);
  const priority=(id:string)=>pending(id)?0:library?.ids.includes(id)?1:skippedChat.includes(id)?3:2;
  visible.sort((a,b)=>priority(a.id)-priority(b.id));
  useEffect(()=>{if(!library)void load();},[]);
  async function load(){
    wait(true);warn('');
    try{onSaved(await kieLibrary());edit(undefined);}
    catch(e){warn(e.message);}
    finally{wait(false);}
  }
  function acknowledge(list:string[]){
    saveReview({newChat:newChat.filter(id=>!list.includes(id)),changedChat:changedChat.filter(id=>!list.includes(id))});
  }
  async function save(){
    if(!library||busy||!draft)return;
    wait(true);warn('');
    try{
      const result=await kieLibrary(draft);
      onSaved(result);edit(undefined);
      const added=result.ids.filter(id=>!library.ids.includes(id));
      saveReview({skippedChat:state.skippedChat?.filter(id=>!added.includes(id))});
      acknowledge(added);
    }catch(e){warn(e.message);}
    finally{wait(false);}
  }
  return <section className="space-y-3 text-xs" data-testid="agent-library">
    <p className="text-neutral-400">{ui('Save models here, then choose one in Agent. Prompt Enhancer keeps its own settings. Saving sends no prompt.')}</p>
    <div className="flex flex-wrap gap-2">
      {([['all','Live catalog',chat.length],['pending','Notifications',pendingChat.length],['ready','Ready to add',ready.size],
         ['saved','Selected',ids.length],['skipped','Skipped',chat.filter(m=>skippedChat.includes(m.id)).length]] as const).map(([id,label,count])=>
        <button key={id} type="button" data-agent-filter={id} aria-pressed={filter===id} className={button+(filter===id?' bg-violet-500/20 text-violet-200':id==='ready'&&ready.size?' text-emerald-300':'')} onClick={()=>choose(id)}>
          {ui(label)} · {id==='all'&&!catalog?'—':count}
        </button>)}
    </div>
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg bg-neutral-900 py-2">
      <input aria-label={ui('Search Agent models')} value={query} onChange={e=>search(e.target.value)}
        className="min-w-32 flex-1 rounded-lg border border-neutral-700 bg-neutral-950 p-2" placeholder={ui('Search Agent models')}/>
      {!!draft&&<button type="button" disabled={busy} className={button} onClick={()=>edit(undefined)}>{ui('Cancel')}</button>}
      <button className={button+' bg-violet-600 text-white'} type="button" data-testid="save-agent-models" disabled={!library||!draft||busy} onClick={()=>void save()}>
        {ui('Save selection')} · {ids.length}
      </button>
    </div>
    {error&&<p className="text-amber-300" role="alert">{ui(error)} <button type="button" className={button} onClick={()=>void load()}>{ui('Reload')}</button></p>}
    <div className="flex flex-wrap items-center justify-between gap-2 text-neutral-400">
      <span role="status">{draft?ui('Unsaved selection'):ui('In Agent')} · {draft?ids.length:library?.ids.length??'—'}</span>
      {!!pendingChat.length&&<button type="button" className={button} disabled={!visible.some(m=>pending(m.id))} onClick={()=>acknowledge(visible.filter(m=>pending(m.id)).map(m=>m.id))}>{ui('Dismiss visible alerts')}</button>}
    </div>
    <div className="divide-y divide-neutral-800 rounded-lg border border-neutral-800">
      {visible.map(m=>{
        const planner=kiePlanner(m.id),selected=ids.includes(m.id),skipped=skippedChat.includes(m.id);
        const listed=chat.some(item=>item.id===m.id);
        const status=agentAvailability(m,listed,!!library,!!library?.ids.includes(m.id),selected);
        const canSelect=status==='Ready to add'||status==='Save to remove';
        return <article key={m.id} data-model={m.id} className="flex flex-wrap items-center gap-2 p-2">
          <SelectionToggle label={ui('Select')+' '+m.id} checked={selected} disabled={busy||!library||!selected&&!canSelect}
            onChange={next=>edit({ids:next?[...ids,m.id]:ids.filter(id=>id!==m.id),revision:draft?.revision??library!.revision})}/>
          <div className="min-w-36 flex-1 break-words">
            <strong className={selected?'text-violet-300':''}>{m.id}</strong>
            {m.badge==='new'&&<span className="ml-2 text-sky-300">{ui('New on Kie')}</span>}
            {pending(m.id)&&(!newChat.includes(m.id)||state.seen?.['chat:'+m.id])&&
              <span className="ml-2 text-sky-300">{ui(!newChat.includes(m.id)?'Changed':'Newly detected')}</span>}
            {planner&&<p className="text-neutral-400">{ui(planner.images?'Text and images':'Text only')} · {ui('Estimate per 1M tokens · input {0} / output {1} cr',planner.input,planner.output)}</p>}
          </div>
          <UpdateBadge status={busy&&!library?'Checking…':status}/>
          {!selected&&<button type="button" className={button} disabled={busy} onClick={()=>saveReview({skippedChat:skipped?skippedChat.filter(id=>id!==m.id):[...skippedChat,m.id]})}>{ui(skipped?'Restore':'Skip')}</button>}
        </article>;
      })}
      {!visible.length&&<p className="p-3 text-neutral-400">{ui('No matching endpoints.')}</p>}
    </div>
    <p className="text-neutral-400">{ui('Counts are API IDs. Estimates exclude discounts and may include cache writes. Availability and final charges depend on Kie.')}</p>
  </section>;
}
