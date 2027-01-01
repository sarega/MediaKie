// Mod is Command on macOS and Control elsewhere. Use the same bindings for
// recording, dispatch, accessible names and per-workspace preferences.
export type KeyEvent=Pick<KeyboardEvent,'key'|'code'|'metaKey'|'ctrlKey'|'altKey'|'shiftKey'|'isComposing'>;
export type BindingMap<T extends string> = Record<T,readonly string[]>;
export type ShortcutEntry<T extends string> = readonly [T,string,...string[]];
export type ShortcutGroup<T extends string> = {label:string;commands:readonly ShortcutEntry<T>[]};

const symbols:Record<string,string>={
  Comma:',',Period:'.',Slash:'/',Semicolon:';',Quote:"'",BracketLeft:'[',BracketRight:']',
  Minus:'-',Equal:'=',Backquote:'`',Backslash:'\\',
};
const arrows:Record<string,string>={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'};
const namedKeys=['Space','Delete','Backspace','Home','End','PageUp','PageDown',...Object.keys(arrows),...Object.keys(symbols)];
const apple=typeof navigator!=='undefined'&&/Mac|iPad|iPhone/.test(navigator.platform);

export function displayShortcut(binding:string){
  return binding.split('+').map(k=>k==='Mod'?(apple?'⌘':'Ctrl'):k==='Alt'?(apple?'Option':'Alt'):arrows[k]??symbols[k]??k).join(' + ');
}
export function shortcutText(keys:readonly string[]){
  return keys.map(displayShortcut).join(' / ');
}
// Display shortcuts here while the focused workspace handles the keys.
// Registering Shift+letter globally would intercept ordinary typing.
export function menuShortcutText(keys:readonly string[]){
  return keys.map(key=>{
    if(!apple)return displayShortcut(key).replaceAll(' + ','+');
    const parts=key.split('+');
    const base=parts.pop()!;
    return (parts.includes('Alt')?'⌥':'')+(parts.includes('Shift')?'⇧':'')+
      (parts.includes('Mod')?'⌘':'')+(arrows[base]??symbols[base]??base);
  }).join(' / ');
}
export function shortcutHint(keys:readonly string[],label:string){
  const text=shortcutText(keys);
  const aria=keys.flatMap(binding=>{
    const k=binding.split('+').map(key=>symbols[key]??key).join('+');
    return k.startsWith('Mod+')?[k.replace('Mod+','Meta+'),k.replace('Mod+','Control+')]:[k];
  }).join(' ');
  return {title:text?label+' ('+text+')':label,'aria-keyshortcuts':aria||undefined};
}

// Letters follow the logical key. On Thai keyboards and with macOS Option,
// fall back to the same physical key as on a US keyboard.
export function bindingFromEvent(event:KeyEvent):string|undefined{
  if(event.isComposing||event.key==='Process'||event.key==='Dead'||(event.metaKey&&event.ctrlKey))return;
  const {key,code}=event;
  let base:string|undefined;
  if(/^[a-z0-9]$/i.test(key))base=key.toUpperCase();
  else if(/^Key[A-Z]$/.test(code))base=code.slice(3);
  else if(/^Digit\d$/.test(code))base=code.slice(5);
  else if(key===' '||key==='Spacebar'||code==='Space')base='Space';
  else if(/^F([1-9]|1\d|2[0-4])$/.test(key))base=key;
  else base=namedKeys.find(k=>k===code||k===key||symbols[k]===key);
  if(!base)return;
  return [event.metaKey||event.ctrlKey?'Mod':'',event.altKey?'Alt':'',event.shiftKey?'Shift':'',base].filter(Boolean).join('+');
}

// Leave app navigation, system/browser commands and focus traversal available.
const reserved=new Set(['Mod+Backslash','Mod+Q','Mod+W','Mod+R','Mod+T','Mod+N','Mod+L','Mod+Shift+W',
  'Mod+Shift+T','Mod+Shift+N','Mod+Shift+R','Mod+Space','Mod+Comma','Alt+F4','F5','F11','F12']);
export function isReserved(binding:string){
  return reserved.has(binding);
}

export function makeCatalog<T extends string>(storageKey:string, groups:readonly ShortcutGroup<T>[],
  options:{requireCombo?:boolean;added?:T[]}={}) {
  type Map = BindingMap<T>;
  const entries = groups.flatMap(group=>group.commands);
  const defaults = entries.reduce((map,[id,,...keys])=>{map[id]=keys;return map;},{} as Map);
  const label=(id:T)=>entries.find(([key])=>key===id)![1];
  const owner=(map:Map,key:string):T|undefined=>entries.find(([id])=>map[id].includes(key))?.[0];
  const match=(event:KeyEvent,map=defaults)=>{
    const key=bindingFromEvent(event);
    return key ? owner(map,key) : undefined;
  };
  function update(map:Map,id:T,keys:readonly string[],conflict?:(label:string)=>string):Map{
    if(keys.length>2||new Set(keys).size!==keys.length)throw Error('This command already uses that shortcut.');
    for(const key of keys){
      if(typeof key!=='string')throw Error('Choose a different key.');
      const base=key.replace(/^(Mod\+)?(Alt\+)?(Shift\+)?/,'');
      if(!namedKeys.includes(base)&&!/^([A-Z0-9]|F([1-9]|1\d|2[0-4]))$/.test(base))throw Error('Choose a different key.');
      if(isReserved(key))throw Error('This shortcut is reserved by the app or system.');
      if(options.requireCombo && !key.startsWith('Mod+') && !/^F\d+$/.test(key))
        throw Error('Use Command or Ctrl with a key, or choose a function key.');
      if(options.requireCombo && ['Mod+Z','Mod+Shift+Z','Mod+Y','Mod+C','Mod+X','Mod+V','Mod+A','Mod+S'].includes(key))
        throw Error('This shortcut is reserved by the app or system.');
      const previous=owner(map,key);
      if(previous&&previous!==id)throw Error(conflict?.(label(previous))??'Already assigned to “'+label(previous)+'”. Clear it there first.');
    }
    return {...map,[id]:[...keys]};
  }
  const changes=(map:Map)=>Object.fromEntries(entries.filter(([id])=>map[id].join(' ')!==defaults[id].join(' ')).map(([id])=>[id,map[id]]));
  function read(serialized:string|null):Map{
    if(!serialized)return defaults;
    try{
      const changes=JSON.parse(serialized);
      if(!changes||Array.isArray(changes)||typeof changes!=='object')return defaults;
      const modified=entries.filter(([id])=>Object.hasOwn(changes,id));
      // Clear modified slots together so swapping two keys survives a reload.
      let map={...defaults};
      for(const [id] of modified)map[id]=[];
      // An existing custom key takes priority over a newly introduced default.
      for(const id of options.added??[])map[id]=map[id].filter(k=>!modified.some(([other])=>changes[other]?.includes(k)));
      for(const [id] of modified){
        if(!Array.isArray(changes[id]))return defaults;
        map=update(map,id,changes[id]);
      }
      return map;
    }catch{return defaults;}
  }
  return {storageKey, groups, defaults, label, owner, match, update, changes, read};
}
export type ShortcutCatalog<T extends string> = ReturnType<typeof makeCatalog<T>>;
