import {ui} from '../i18n';
import React,{useRef,useState} from 'react';
import {Aperture,Bot,Clapperboard,Plus,RotateCcw,Search,X} from 'lucide-react';
import {shortcutGroups,type EditorCommand,type ShortcutMap} from '../models/editorShortcuts';
import {bindingFromEvent,displayShortcut,shortcutText,type BindingMap,type ShortcutCatalog} from '../models/shortcutCatalog';
import {profiles,areaNames,shortcutTitles as titles,fixedCameraKeys,profileChanges,shortcutConflict,type Profiles,type ShortcutArea} from '../models/workspaceShortcuts';

const sections={editor:Clapperboard,camera:Aperture,agent:Bot};
const normalize=(s:string)=>s.toLowerCase().replace(/\s+/g,'');
type Props={value:Profiles;onChange:(maps:Profiles)=>void;initial?:ShortcutArea};
export function ShortcutSettings({value,onChange,initial='editor'}:Props){
  const [area,select]=useState<ShortcutArea>(initial);
  const nav=useRef<HTMLDivElement>(null);
  const changes=profileChanges(value);
  const buttons=<div role="group" aria-label={ui('Shortcut categories')} className="shortcut-areas" ref={nav}>
    {(Object.keys(sections) as ShortcutArea[]).map(id=>{
      const Icon=sections[id], n=Object.keys(changes[id]).length;
      return <button key={id} type="button" aria-pressed={area===id} data-shortcut-area={id}
        aria-label={ui(areaNames[id])} onClick={()=>{
          select(id);
          const pane=nav.current?.closest('.settings-pane');
          if(pane)pane.scrollTop=0;
        }}><Icon size={15}/>{ui(areaNames[id])}{n>0&&<small>· {n}</small>}</button>;
    })}
  </div>;
  const panel=<T extends string,>(catalog:ShortcutCatalog<T>,map:BindingMap<T>)=>
    <ShortcutTable key={area} area={area} catalog={catalog} value={map} nav={buttons}
      conflict={key=>shortcutConflict(value,area,key)}
      onChange={next=>onChange({...value,[area]:next})}/>;
  if(area==='camera')return panel(profiles.camera,value.camera);
  if(area==='agent')return panel(profiles.agent,value.agent);
  return panel(profiles.editor,value.editor);
}

function ShortcutTable<T extends string>({area,catalog,value,onChange,nav,conflict}:{
  key?:string;area:ShortcutArea;catalog:ShortcutCatalog<T>;value:BindingMap<T>;onChange:(map:BindingMap<T>)=>void;
  nav:React.ReactNode;conflict:(key:string)=>string|undefined;
}){
  const {groups:shortcutGroups,changes:shortcutChanges,defaults:defaultShortcuts,label:commandLabel,update:updateShortcut}=catalog;
  type Recording={id:T;index:number};
  const [query,search]=useState('');
  const [custom,filter]=useState(false);
  const [recording,record]=useState<Recording|null>(null);
  const [error,report]=useState<{id:T;message:string}|null>(null);
  const [feedback,announce]=useState('');
  const changes=shortcutChanges(value);
  const count=Object.keys(changes).length;
  const needle=normalize(query);
  const fixed=area==='camera'&&!custom?fixedCameraKeys.filter(([label,key])=>
    [label,ui(label),key].some(s=>normalize(s).includes(needle))):[];
  const groups=shortcutGroups.map(({label,commands})=>({
    label,commands:commands.filter(([id,name])=>(!custom||changes[id])&&
      [label,name,ui(label),ui(name),shortcutText(value[id]),...value[id]].some(s=>s.toLowerCase().replace(/\s+/g,'').includes(needle))),
  })).filter(group=>group.commands.length);
  function cancel(){
    record(null);
    report(null);
  }
  const conflictMessage=(owner:string)=>ui('Already assigned to “{0}”. Clear it there first.',ui(owner));
  function update(id:T,keys:readonly string[]){
    try{
      const clash=keys.map(conflict).find(Boolean);
      if(clash)throw Error(conflictMessage(clash));
      const next=updateShortcut(value,id,keys,conflictMessage);
      onChange(next);
      cancel();
      announce(ui(commandLabel(id))+' · '+(shortcutText(keys)||ui('Unassigned')));
    }catch(e){report({id,message:ui((e as Error).message)});}
  }
  function capture(e:React.KeyboardEvent<HTMLButtonElement>,id:T,index:number){
    if(recording?.id!==id||recording.index!==index)return;
    e.stopPropagation();
    if(e.key==='Tab'){cancel();return;}
    e.preventDefault();
    if(e.key==='Escape'){cancel();return;}
    if(e.repeat||e.nativeEvent.isComposing||e.keyCode===229||['Meta','Control','Alt','Shift','CapsLock'].includes(e.key))return;
    const key=bindingFromEvent(e.nativeEvent);
    if(!key){report({id,message:ui('Use a letter, number, arrow, function key or punctuation.')});return;}
    const keys=[...value[id]];
    keys[index]=key;
    update(id,keys);
  }
  return <section aria-label={ui(titles[area])} className="shortcut-panel" data-shortcut-table={area}>
    <div className="shortcut-filter">
      {nav}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{ui(titles[area])}</h3>
        <button type="button" className="settings-plain" disabled={!count} onClick={()=>{
          cancel();filter(false);
          const restored={...defaultShortcuts};
          for(const {commands} of shortcutGroups)for(const [id] of commands)restored[id]=defaultShortcuts[id].filter(key=>!conflict(key));
          onChange(restored);announce(ui('Default shortcuts restored. Save to apply.'));
        }}><RotateCcw size={14}/>{ui('Reset all')}</button>
      </div>
      <p className="mb-3 text-xs leading-5 text-neutral-400">{area==='agent'?ui('Open a separate Agent window from any workspace. Assign a key to go directly to an assistant. Nothing is sent when it opens.'):
          area==='camera'?ui('Select a key to change it. Pick a tool, then drag the picture. With a locked subject, Pan / Tilt orbits the target.'):
          ui('Select a key, then press a new combination. Esc cancels. Shortcuts apply to all projects on this device.')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-[1_1_11rem] items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 focus-within:border-violet-400">
          <Search size={15} className="shrink-0 text-neutral-400"/>
          <input type="search" aria-label={ui('Search shortcuts')} placeholder={ui('Search commands or keys')} value={query}
            className="h-9 min-w-0 flex-1 bg-transparent text-[13px] outline-none" onChange={e=>{cancel();search(e.target.value);}}/>
        </label>
        <div className="flex items-center rounded-lg border border-neutral-800 bg-neutral-950 p-0.5" role="group" aria-label={ui('Filter shortcuts')}>
          {(['All','Modified'] as const).map((label,i)=><button type="button" key={label} aria-pressed={custom===!!i} onClick={()=>{cancel();filter(!!i);}}
            className="rounded-md px-3 py-1.5 text-xs font-medium text-neutral-400 hover:text-neutral-100 aria-pressed:bg-neutral-800 aria-pressed:text-neutral-100">
            {ui(label)}{i===1?' · '+count:''}</button>)}
        </div>
      </div>
    </div>
    <span role="status" className="sr-only">{feedback}</span>
    {!groups.length&&!fixed.length&&<p className="py-10 text-center text-sm text-neutral-400">{custom&&!count?ui('All shortcuts use their defaults.'):ui('No matching commands.')}</p>}
    {groups.map(group=><section key={group.label} aria-label={ui(group.label)}>
      <h4 className="mt-4 border-b border-neutral-800 pb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{ui(group.label)}</h4>
      {group.commands.map(([id,label])=>{
        const keys=value[id];
        const modified=!!changes[id];
        return <div key={id} className="shortcut-row group" data-command={id}>
          <div className="flex min-w-0 items-center gap-2">
            <span>{ui(label)}</span>
            {modified&&<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" title={ui('Modified')}><span className="sr-only">{ui('Modified')}</span></span>}
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            {[0,1].map(index=>{
              const key=keys[index],active=recording?.id===id&&recording.index===index;
              if(index>keys.length||(!key&&index===1&&active===false&&recording?.id===id))return null;
              const name=index?ui('alternate shortcut for {0}',ui(label)):ui('shortcut for {0}',ui(label));
              const add=!key&&index===1;
              return <div key={index} className={'shortcut-key '+(active?'is-recording':add?'shortcut-add':'')}>
                <button type="button" aria-label={(key?ui('Edit') + ' ':ui('Add') + ' ')+name} aria-pressed={active}
                  title={active?ui('Press a shortcut or Esc to cancel'):(key?ui('Change') + ' ':ui('Add') + ' ')+name}
                  onClick={e=>{
                    if(active){cancel();return;}
                    e.currentTarget.focus();
                    record({id,index});report(null);
                  }}
                  onBlur={()=>{if(active)cancel();}}
                  onKeyDown={e=>capture(e,id,index)}>
                  {active?ui('Press keys…'):key?<kbd>{displayShortcut(key)}</kbd>:add?<Plus size={14}/>:ui('Assign')}
                </button>
                {key&&!active&&<button type="button" className="shortcut-remove" title={ui('Remove') + ' '+name} aria-label={ui('Remove') + ' '+name} onClick={()=>update(id,keys.filter((_,i)=>i!==index))}><X size={12}/></button>}
              </div>;
            })}
            {modified&&<button type="button" className="shortcut-reset" title={ui('Restore') + ' '+shortcutText(defaultShortcuts[id])} aria-label={ui('Reset') + ' '+ui(label)}
              onClick={()=>update(id,defaultShortcuts[id])}><RotateCcw size={14}/></button>}
          </div>
          {error?.id===id&&<span role="alert" className="shortcut-error">{error.message}</span>}
        </div>;
      })}
    </section>)}
    {!!fixed.length&&<section>
      <h4 className="mt-4 text-xs font-semibold text-neutral-400">{ui('Focused controls · Fixed keys')}</h4>
      {fixed.map(([name,keys])=><div key={name} className="shortcut-row"><span>{ui(name)}</span><kbd className="text-right text-xs text-neutral-300">{keys}</kbd></div>)}
    </section>}
    {area==='agent'&&<p className="mt-3 text-xs leading-5 text-neutral-400">{ui('Agent shortcuts work across workspaces. Use Command or Ctrl with another key, or a function key. Timeline Co-Pilot has its own shortcut in Video Editor.')}</p>}
  </section>;
}

export function ShortcutGuide({value}:{value:ShortcutMap}){
  return <div className="studio-scroll min-h-0 overflow-y-auto pr-1 text-xs">
    {shortcutGroups.map(group=><section key={group.label} className="mb-3">
      <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{ui(group.label)}</h4>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
        {group.commands.map(([id,label]:readonly [EditorCommand,string,...string[]])=><React.Fragment key={id}>
          <dt className="text-neutral-300">{ui(label)}</dt>
          <dd className="max-w-40 text-right font-mono text-[11px] text-violet-300">{shortcutText(value[id])||'—'}</dd>
        </React.Fragment>)}
      </dl>
    </section>)}
    <p className="border-t border-neutral-800 pt-2 text-[11px] leading-5 text-neutral-400">{ui('Esc exits full screen. Option / Alt + scroll zooms under the pointer.')}</p>
  </div>;
}
