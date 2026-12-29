// One catalog drives the keyboard handler, the Settings editor and the on-screen hints.
// Mod is Command on macOS and Control on other keyboards. Accept both at runtime.
export const shortcutGroups = [
  {label:'Playback', commands:[
    ['play','Play / Pause','Space'],
    ['shuttleBack','Shuttle reverse','J'],
    ['shuttlePause','Stop shuttle','K'],
    ['shuttleForward','Shuttle forward','L'],
    ['previousFrame','Previous frame','ArrowLeft'],
    ['nextFrame','Next frame','ArrowRight'],
    ['previousTenFrames','Back 10 frames','Shift+ArrowLeft'],
    ['nextTenFrames','Forward 10 frames','Shift+ArrowRight'],
    ['previousCut','Previous cut','ArrowUp'],
    ['nextCut','Next cut','ArrowDown'],
    ['fullscreen','Full screen preview','F'],
  ]},
  {label:'Editing', commands:[
    ['split','Split at playhead','S','Mod+B'],
    ['toggleClip','Disable / enable selected clips','V'],
    ['remove','Remove clip','Delete','Backspace'],
    ['link','Link selected clips','Mod+G'],
    ['unlink','Unlink clips','Mod+Shift+G'],
    ['rippleTrimHead','Ripple trim head to playhead','Q'],
    ['rippleTrimTail','Ripple trim tail to playhead','W'],
    ['nudgeBack','Nudge left 1 frame','Comma'],
    ['nudgeForward','Nudge right 1 frame','Period'],
    ['nudgeBackTen','Nudge left 10 frames','Shift+Comma'],
    ['nudgeForwardTen','Nudge right 10 frames','Shift+Period'],
    ['matchFrame','Match frame','Shift+F'],
  ]},
  {label:'Clipboard & history', commands:[
    ['undo','Undo','Mod+Z'],
    ['redo','Redo','Mod+Shift+Z','Mod+Y'],
    ['copy','Copy','Mod+C'],
    ['cut','Cut','Mod+X'],
    ['paste','Paste','Mod+V'],
    ['duplicateRegion','Duplicate Shooting region','Mod+D'],
  ]},
  {label:'Timeline', commands:[
    ['marker','Add marker at playhead','M'],
    ['markIn','Mark In','I'],
    ['markOut','Mark Out','O'],
    ['clearInOut','Clear In / Out','Alt+X'],
    ['fitTimeline','Fit timeline','Shift+Z'],
    ['zoomIn','Zoom timeline in','Mod+ArrowRight'],
    ['zoomOut','Zoom timeline out','Mod+ArrowLeft'],
  ]},
] as const;

type Entry=typeof shortcutGroups[number]['commands'][number];
export type EditorCommand=Entry[0];
export type ShortcutMap=Record<EditorCommand,readonly string[]>;
type KeyEvent=Pick<KeyboardEvent,'key'|'code'|'metaKey'|'ctrlKey'|'altKey'|'shiftKey'|'isComposing'>;
const commands:readonly Entry[]=shortcutGroups.flatMap(group=>group.commands as readonly Entry[]);
export const defaultShortcuts=commands.reduce((map,[id,,...keys])=>{
  map[id]=keys;
  return map;
},{} as ShortcutMap);
export const commandLabel=(command:EditorCommand)=>commands.find(([id])=>command===id)![1];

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
export function shortcutOwner(map:ShortcutMap,binding:string):EditorCommand|undefined{
  return commands.find(([id])=>map[id].includes(binding))?.[0];
}
export function editorShortcut(event:KeyEvent,map=defaultShortcuts):EditorCommand|undefined{
  const key=bindingFromEvent(event);
  return key?shortcutOwner(map,key):undefined;
}

export function updateShortcut(map:ShortcutMap,id:EditorCommand,keys:readonly string[],conflict?:(label:string)=>string):ShortcutMap{
  if(keys.length>2||new Set(keys).size!==keys.length)throw Error('This command already uses that shortcut.');
  for(const key of keys){
    const base=key.replace(/^(Mod\+)?(Alt\+)?(Shift\+)?/,'');
    if(!namedKeys.includes(base)&&!/^([A-Z0-9]|F([1-9]|1\d|2[0-4]))$/.test(base))throw Error('Choose a different key.');
    if(isReserved(key))throw Error('This shortcut is reserved by the app or system.');
    const owner=shortcutOwner(map,key);
    if(owner&&owner!==id)throw Error(conflict?.(commandLabel(owner))??'Already assigned to “'+commandLabel(owner)+'”. Clear it there first.');
  }
  return {...map,[id]:[...keys]};
}

export const shortcutStorageKey='mediakie-editor-shortcuts-v1';
export function shortcutChanges(map:ShortcutMap){
  return Object.fromEntries(commands.filter(([id])=>map[id].join(' ')!==defaultShortcuts[id].join(' ')).map(([id])=>[id,map[id]]));
}
export function readShortcuts(serialized:string|null):ShortcutMap{
  if(!serialized)return defaultShortcuts;
  try{
    const changes=JSON.parse(serialized);
    if(!changes||Array.isArray(changes)||typeof changes!=='object')return defaultShortcuts;
    const modified=commands.filter(([id])=>Object.hasOwn(changes,id));
    // Clear modified slots together first, so swapping two keys survives a reload.
    let map={...defaultShortcuts};
    for(const [id] of modified)map[id]=[];
    for(const [id] of modified){
      if(!Array.isArray(changes[id]))return defaultShortcuts;
      map=updateShortcut(map,id,changes[id]);
    }
    return map;
  }catch{return defaultShortcuts;}
}
