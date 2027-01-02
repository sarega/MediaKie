import {AgentButton} from '../../components/agent/agentBridge';
import {ui} from '../../i18n';
import React,{useEffect,useRef,useState} from 'react';
import {Activity,Bell,Aperture,BookOpen,Box,Clapperboard,FolderOpen,House,Image,Layers,Menu,Mic,Music2,Palette,Settings,Video,Wallet,X} from 'lucide-react';
import type {WorkspacePage} from '../../models/workspaceNavigation';

const primary=[['Home',House],['Image',Image],['Video',Video],['Library',FolderOpen]] as const;
const more=[['Explainer Video',Clapperboard],['3D Video',Video],['Audio',Mic],['Music',Music2],['3D',Box],['Image Editor',Palette],['Video Editor',Clapperboard],['Layers',Layers],['Workshop',Aperture],['Studio',Clapperboard],['Projects',FolderOpen]] as const;
type Props={themeButton:React.ReactNode;page:WorkspacePage;projectName:string;version:string;credits:string;activeJobs:number;onNavigate:(page:WorkspacePage)=>void;onSettings:()=>void;updates:number;onUpdates:()=>void;onHelp:()=>void;onActivity:()=>void;onRefreshCredits:()=>void};
export function MobileNavigation({themeButton,page,projectName,version,credits,activeJobs,onNavigate,onSettings,updates,onUpdates,onHelp,onActivity,onRefreshCredits}:Props){
 const [open,setOpen]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const moreButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
 useEffect(()=>{setOpen(false);},[page]);
 const close=()=>{setOpen(false);moreButton.current?.focus();};
 const go=(next:WorkspacePage)=>{setOpen(false);onNavigate(next);};
 const extraActive=more.some(([name])=>name===page);
 return <>
   <header className="mobile-topbar shrink-0" aria-label={ui('Mobile workspace header')}>
     <div className="min-w-0 flex-1">
       <p className="truncate text-[11px] font-medium text-neutral-400" title={projectName}>{projectName}</p>
       <h1 className="truncate text-base font-semibold text-neutral-100">{page==='Home'?'Kai Media Studio':ui(page)}</h1>
     </div>
     <AgentButton className="mobile-icon-button"/>
     <button type="button" aria-label={ui('Refresh Kie credit balance')} title={credits+' ' + ui('cr')} className="mobile-credit flex w-24 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-700 px-2 text-xs font-medium text-violet-200" onClick={onRefreshCredits}><Wallet className="h-4 w-4 shrink-0"/><span className="flex-1 truncate text-right tabular-nums">{credits}</span></button>
     <button type="button" aria-label={activeJobs?ui('Activity,') + ' '+activeJobs+' ' + ui('running'):ui('Activity')} className="relative grid shrink-0 place-items-center rounded-lg border border-neutral-700 text-neutral-200 mobile-icon-button" onClick={onActivity}><Activity className="h-5 w-5"/>{activeJobs>0&&<span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-amber-400 px-1 text-[10px] font-bold text-neutral-950">{activeJobs}</span>}</button>
   </header>
   <nav aria-label={ui('Mobile workspaces')} className="mobile-bottomnav order-last grid shrink-0 grid-cols-5 border-t border-neutral-800 bg-neutral-900">
     {primary.map(([label,Icon])=><button key={label} aria-current={page===label?'page':undefined} type="button" onClick={()=>go(label)} className={'mobile-nav-button '+(page===label?'mobile-nav-active':'')}><Icon aria-hidden="true" className="h-5 w-5"/><span>{ui(label)}</span></button>)}
     <button ref={moreButton} type="button" aria-expanded={open} aria-haspopup="dialog" aria-label={ui('More workspaces')} onClick={()=>setOpen(true)} className={'mobile-nav-button relative '+(extraActive?'mobile-nav-active':'')}> {!!updates&&<span aria-hidden="true" className="absolute top-1 right-2 rounded-full bg-amber-400 px-1.5 text-[10px] text-neutral-950">{updates}</span>}<Menu aria-hidden="true"  className="h-5 w-5"/><span>{ui('More')}</span></button>
   </nav>
   {open&&<dialog ref={dialog} aria-label={ui('All workspaces')} className="mobile-menu-sheet" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===dialog.current&&e.clientY<dialog.current!.getBoundingClientRect().top)close();}}>
     <div className="flex items-center justify-between gap-3 border-b border-neutral-800 pb-3"><h2 className="mr-auto text-base font-semibold">{ui('Workspaces')}</h2>{themeButton}<button type="button" autoFocus aria-label={ui('Close workspace menu')} className="mobile-icon-button grid place-items-center rounded-lg border border-neutral-700" onClick={close}><X className="h-5 w-5"/></button></div>
     <button type="button" className="mt-3 flex w-full items-center gap-2 rounded-xl border border-neutral-700 p-3 text-sm" onClick={()=>{setOpen(false);onUpdates();}}>
       <Bell size={18}/>{ui('Model & engine updates')} {!!updates&&<strong className="ml-auto text-amber-300">{updates}</strong>}
     </button>
     <div className="mt-3 grid grid-cols-2 gap-2">{[...primary,...more].map(([label,Icon])=><button key={label} type="button" aria-current={page===label?'page':undefined} className={'flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm '+(page===label?'border-violet-400/60 bg-violet-500/15 text-violet-200':'border-neutral-700 bg-neutral-950/30 text-neutral-200')} onClick={()=>go(label)}><Icon aria-hidden="true" className="h-5 w-5 shrink-0"/><span>{ui(label)}</span></button>)}</div>
     <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" className="flex items-center gap-2 rounded-xl border border-neutral-700 px-3 py-3 text-left text-sm" onClick={()=>{setOpen(false);onSettings();}}><Settings className="h-5 w-5"/>{ui('Settings')}</button><button type="button" className="flex items-center gap-2 rounded-xl border border-neutral-700 px-3 py-3 text-left text-sm" onClick={()=>{setOpen(false);onActivity();}}><Activity className="h-5 w-5"/>{ui('Activity')}</button></div>
     <button type="button" className="mt-2 flex w-full items-center gap-2 rounded-xl border border-neutral-700 px-3 py-3 text-sm" onClick={()=>{setOpen(false);onHelp();}}><BookOpen className="h-5 w-5"/>{ui('Help')}</button>
     <button type="button" aria-label={ui('Application version')} onClick={()=>{setOpen(false);onSettings();}} className="mt-3 text-xs text-neutral-400">Kai Media Studio v{version}</button>
   </dialog>}
 </>;
}
