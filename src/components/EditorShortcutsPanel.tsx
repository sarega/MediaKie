import React,{useState} from 'react';
import {Plus,RotateCcw,Search,X} from 'lucide-react';
import {bindingFromEvent,commandLabel,defaultShortcuts,displayShortcut,shortcutChanges,shortcutGroups,shortcutText,
  updateShortcut,type EditorCommand,type ShortcutMap} from '../models/editorShortcuts';

type Props={value:ShortcutMap;onChange:(map:ShortcutMap)=>void};
type Recording={id:EditorCommand;index:number};

export function EditorShortcutsPanel({value,onChange}:Props){
  const [query,search]=useState('');
  const [custom,filter]=useState(false);
  const [recording,record]=useState<Recording|null>(null);
  const [error,report]=useState<{id:EditorCommand;message:string}|null>(null);
  const [feedback,announce]=useState('');
  const changes=shortcutChanges(value);
  const count=Object.keys(changes).length;
  const needle=query.trim().toLowerCase().replace(/\s+/g,'');
  const groups=shortcutGroups.map(({label,commands})=>({
    label,commands:commands.filter(([id,name])=>(!custom||changes[id])&&
      [label,name,shortcutText(value[id]),...value[id]].some(s=>s.toLowerCase().replace(/\s+/g,'').includes(needle))),
  })).filter(group=>group.commands.length);
  function cancel(){
    record(null);
    report(null);
  }
  function update(id:EditorCommand,keys:readonly string[]){
    try{
      const next=updateShortcut(value,id,keys);
      onChange(next);
      cancel();
      announce(commandLabel(id)+' · '+(shortcutText(keys)||'Unassigned'));
    }catch(e){report({id,message:(e as Error).message});}
  }
  function capture(e:React.KeyboardEvent<HTMLButtonElement>,id:EditorCommand,index:number){
    if(recording?.id!==id||recording.index!==index)return;
    e.stopPropagation();
    if(e.key==='Tab'){cancel();return;}
    e.preventDefault();
    if(e.key==='Escape'){cancel();return;}
    if(e.repeat||e.nativeEvent.isComposing||e.keyCode===229||['Meta','Control','Alt','Shift','CapsLock'].includes(e.key))return;
    const key=bindingFromEvent(e.nativeEvent);
    if(!key){report({id,message:'Use a letter, number, arrow, function key or punctuation.'});return;}
    const keys=[...value[id]];
    keys[index]=key;
    update(id,keys);
  }
  return <section aria-label="Editor shortcuts" className="shortcut-panel">
    <div className="shortcut-filter">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Video Editor shortcuts</h3>
        <button type="button" className="settings-plain" disabled={!count} onClick={()=>{
          cancel();filter(false);onChange(defaultShortcuts);announce('Default shortcuts restored. Save to apply.');
        }}><RotateCcw size={14}/>Reset all</button>
      </div>
      <p className="mb-3 text-xs leading-5 text-neutral-400">Select a key, then press a new combination. Esc cancels. Shortcuts apply to all projects on this device.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-[1_1_11rem] items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 focus-within:border-violet-400">
          <Search size={15} className="shrink-0 text-neutral-400"/>
          <input type="search" aria-label="Search shortcuts" placeholder="Search commands or keys" value={query}
            className="h-9 min-w-0 flex-1 bg-transparent text-[13px] outline-none" onChange={e=>{cancel();search(e.target.value);}}/>
        </label>
        <div className="flex items-center rounded-lg border border-neutral-800 bg-neutral-950 p-0.5" role="group" aria-label="Filter shortcuts">
          {(['All','Modified'] as const).map((label,i)=><button type="button" key={label} aria-pressed={custom===!!i} onClick={()=>{cancel();filter(!!i);}}
            className="rounded-md px-3 py-1.5 text-xs font-medium text-neutral-400 hover:text-neutral-100 aria-pressed:bg-neutral-800 aria-pressed:text-neutral-100">
            {label}{i===1?' · '+count:''}</button>)}
        </div>
      </div>
    </div>
    <span role="status" className="sr-only">{feedback}</span>
    {!groups.length&&<p className="py-10 text-center text-sm text-neutral-400">{custom&&!count?'All shortcuts use their defaults.':'No matching commands.'}</p>}
    {groups.map(group=><section key={group.label} aria-label={group.label}>
      <h4 className="mt-4 border-b border-neutral-800 pb-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{group.label}</h4>
      {group.commands.map(([id,label])=>{
        const keys=value[id];
        const modified=!!changes[id];
        return <div key={id} className="shortcut-row group" data-command={id}>
          <div className="flex min-w-0 items-center gap-2">
            <span>{label}</span>
            {modified&&<span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" title="Modified"><span className="sr-only">Modified</span></span>}
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            {[0,1].map(index=>{
              const key=keys[index],active=recording?.id===id&&recording.index===index;
              if(index>keys.length||(!key&&index===1&&active===false&&recording?.id===id))return null;
              const name=(index?'alternate shortcut for ':'shortcut for ')+label;
              const add=!key&&index===1;
              return <div key={index} className={'shortcut-key '+(active?'is-recording':add?'shortcut-add':'')}>
                <button type="button" aria-label={(key?'Edit ':'Add ')+name} aria-pressed={active}
                  title={active?'Press a shortcut or Esc to cancel':(key?'Change ':'Add ')+name}
                  onClick={e=>{
                    if(active){cancel();return;}
                    e.currentTarget.focus();
                    record({id,index});report(null);
                  }}
                  onBlur={()=>{if(active)cancel();}}
                  onKeyDown={e=>capture(e,id,index)}>
                  {active?'Press keys…':key?<kbd>{displayShortcut(key)}</kbd>:add?<Plus size={14}/>:'Assign'}
                </button>
                {key&&!active&&<button type="button" className="shortcut-remove" title={'Remove '+name} aria-label={'Remove '+name} onClick={()=>update(id,keys.filter((_,i)=>i!==index))}><X size={12}/></button>}
              </div>;
            })}
            {modified&&<button type="button" className="shortcut-reset" title={'Restore '+shortcutText(defaultShortcuts[id])} aria-label={'Reset '+label}
              onClick={()=>update(id,defaultShortcuts[id])}><RotateCcw size={14}/></button>}
          </div>
          {error?.id===id&&<span role="alert" className="shortcut-error">{error.message}</span>}
        </div>;
      })}
    </section>)}
  </section>;
}

export function ShortcutGuide({value}:{value:ShortcutMap}){
  return <div className="studio-scroll min-h-0 overflow-y-auto pr-1 text-xs">
    {shortcutGroups.map(group=><section key={group.label} className="mb-3">
      <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{group.label}</h4>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
        {group.commands.map(([id,label]:readonly [EditorCommand,string,...string[]])=><React.Fragment key={id}>
          <dt className="text-neutral-300">{label}</dt>
          <dd className="max-w-40 text-right font-mono text-[11px] text-violet-300">{shortcutText(value[id])||'—'}</dd>
        </React.Fragment>)}
      </dl>
    </section>)}
    <p className="border-t border-neutral-800 pt-2 text-[11px] leading-5 text-neutral-400">Esc exits full screen. Option / Alt + scroll zooms under the pointer.</p>
  </div>;
}
