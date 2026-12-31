import React,{useLayoutEffect,useRef,useState} from 'react';
import {Eye,EyeOff,Volume2,VolumeX,ArrowDown,ArrowUp,CheckCheck,Eraser,Lock,LockOpen,MoreHorizontal,Pencil,RotateCcw,Trash2} from 'lucide-react';
import {ui} from '../i18n';
import {timelineTracks,type TrackAction} from '../models/timelineTracks';
import {TimelineToolbarPopover} from './TimelineToolbar';

type Props={
  key?:string;
  id:string; height:number; layout:ReturnType<typeof timelineTracks>;
  select:(id:string)=>void; toggle:(id:string,key:'hidden'|'muted'|'solo'|'locked')=>void;
  edit:(id:string,action:TrackAction|'resetName')=>void;
};

export function TimelineTrackHeader({id,height,layout,select,toggle,edit}:Props){
  const row=layout.rows.get(id)!;
  const {state}=row;
  const [open,setOpen]=useState(false);
  const button=useRef<HTMLButtonElement>(null);
  const tools=useRef<HTMLDivElement>(null);
  const audio=id.startsWith('A');
  const label=state.label||(audio?state.department||ui('Auto'):id==='V1'?ui('Video'):id==='V2'?ui('B-Roll'):id[0]==='B'?ui('Below'):ui('Overlay'));
  const menuTitle=ui('Track options · {0}',id);
  useLayoutEffect(()=>{
    if(!open)return;
    // The portal is positioned by the popover's layout effect first.
    tools.current?.querySelector('button:enabled')?.focus({preventScroll:true});
  },[open]);
  function finish(action:()=>void){
    setOpen(false);
    button.current?.focus({preventScroll:true});
    action();
  }
  const command=(action:TrackAction|'resetName',title:string,icon:React.ReactNode)=>{
    const reason=layout.reason(id,action==='resetName'?'rename':action);
    return <button type="button" data-track-action={action} title={reason?ui(reason):title}
      disabled={!!reason} onClick={()=>finish(()=>edit(id,action))}>{icon}{title}</button>;
  };
  const control=(field:'hidden'|'muted'|'solo'|'locked',title:string,icon:React.ReactNode)=>
    <button type="button" aria-label={title} title={title} aria-pressed={!!state[field]} data-track-toggle={field}
      onClick={()=>toggle(id,field)}>{icon}</button>;
  return <div className="ed-lane-heading" data-row-height="editing" data-overview={height===28} data-compact={height<54} data-audio={audio} data-testid={'track-header-'+id}
    style={{height}} title={label+' · '+ui('Double-click to select all clips on {0}',id)}
    onDoubleClick={e=>{if(!(e.target as Element).closest('button'))select(id);}}
    onContextMenu={e=>{e.preventDefault();e.stopPropagation();setOpen(true);}}>
    <div className="ed-lane-name">
      <b>{id}</b><span title={label}>{label}</span>
      <button type="button" aria-label={menuTitle} title={menuTitle} ref={button} aria-expanded={open} aria-haspopup="dialog"
        onClick={()=>setOpen(v=>!v)}><MoreHorizontal size={16}/></button>
    </div>
    <div className="ed-lane-tools">
      {!audio&&control('hidden',state.hidden?ui('Show {0} video',id):ui('Hide {0} video',id),
        state.hidden?<EyeOff size={15}/>:<Eye size={15}/>)}
      {control('muted',state.muted?ui('Unmute {0} audio',id):ui('Mute {0} audio',id),
        state.muted?<VolumeX size={15}/>:<Volume2 size={15}/>)}
      {control('solo',ui('Solo {0} audio',id),'S')}
      {control('locked',audio?(state.locked?ui('Unlock track {0}',id):ui('Lock track {0}',id)):(state.locked?ui('Unlock {0} track',id):ui('Lock {0} track',id)),state.locked?<Lock size={13}/>:<LockOpen size={13}/>)}
    </div>
    {open&&<TimelineToolbarPopover anchor={button} label={menuTitle} testId="timeline-track-menu" onClose={()=>setOpen(false)}>
      <div className="ed-lane-menu" ref={tools} onKeyDown={e=>{
        if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
        const items=[...e.currentTarget.querySelectorAll('button:enabled')] as HTMLButtonElement[];
        if(!items.length)return;
        e.preventDefault();e.stopPropagation();
        const next=items.indexOf(document.activeElement as HTMLButtonElement)+(e.key==='ArrowUp'?-1:1);
        items[e.key==='Home'?0:e.key==='End'?items.length-1:(next+items.length)%items.length].focus();
      }} onBlur={e=>{if(e.relatedTarget&&e.relatedTarget!==button.current&&!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}>
        <strong>{id} · {label}</strong>
        <button type="button" disabled={!row.clips.length} onClick={()=>finish(()=>select(id))}><CheckCheck/>{ui('Select clips')}</button>
        {command('rename',ui('Rename track'),<Pencil/>)}
        {state.label&&command('resetName',ui('Reset name'),<RotateCcw/>)}
        {layout.adjacent(id,'up')&&command('up',ui('Move track up'),<ArrowUp/>)}
        {layout.adjacent(id,'down')&&command('down',ui('Move track down'),<ArrowDown/>)}
        <hr/>
        {command('clear',ui('Clear clips'),<Eraser/>)}
        {command('empty',ui('Remove empty tracks'),<Trash2/>)}
        {id!=='V1'&&command('remove',ui('Delete track'),<Trash2/>)}
      </div>
    </TimelineToolbarPopover>}
  </div>;
}
