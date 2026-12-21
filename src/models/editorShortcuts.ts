export type EditorCommand='play'|'undo'|'redo'|'copy'|'cut'|'paste'|'split'|'remove'|'previousFrame'|'nextFrame'|'marker'|'fullscreen'|'zoomIn'|'zoomOut';
type KeyEvent=Pick<KeyboardEvent,'key'|'code'|'metaKey'|'ctrlKey'|'altKey'|'shiftKey'|'isComposing'>;

// Accept the standard logical keys plus physical keys under non-Latin keyboard layouts.
export function editorShortcut(event:KeyEvent):EditorCommand|undefined{
  if(event.isComposing||event.altKey)return;
  const key=event.key.toLowerCase();
  const letter=/^[a-z]$/.test(key)?key:/^Key[A-Z]$/.test(event.code)?event.code.slice(3).toLowerCase():key;
  if(event.metaKey||event.ctrlKey){
    if(letter==='z')return event.shiftKey?'redo':'undo';
    if(letter==='y'&&!event.shiftKey)return 'redo';
    if(event.shiftKey)return;
    if(key==='arrowleft')return 'zoomOut';
    if(key==='arrowright')return 'zoomIn';
    switch(letter){case 'c':return 'copy';case 'x':return 'cut';case 'v':return 'paste';case 'b':return 'split';}
    return;
  }
  if(event.shiftKey)return;
  if(key===' '||key==='spacebar'||event.code==='Space')return 'play';
  if(key==='arrowleft')return 'previousFrame';
  if(key==='arrowright')return 'nextFrame';
  if(key==='delete'||key==='backspace')return 'remove';
  if(letter==='f')return 'fullscreen';
  if(letter==='s')return 'split';
  if(letter==='m')return 'marker';
}

export const editorShortcutHelp=[
  ['Space','Play / Pause'],
  ['⌘ / Ctrl + Z','Undo'],
  ['⌘ / Ctrl + Shift + Z or Ctrl + Y','Redo'],
  ['S or ⌘ / Ctrl + B','Split at playhead'],
  ['M','Add marker at playhead'],
  ['⌘ / Ctrl + X','Cut clip'],
  ['⌘ / Ctrl + C','Copy clip'],
  ['⌘ / Ctrl + V','Paste clip'],
  ['Delete / Backspace','Remove clip'],
  ['← / →','Previous / Next frame'],
  ['F / Esc','Full screen preview / Exit'],
  ['⌘ / Ctrl + ← / →','Zoom timeline out / in'],
] as const;
