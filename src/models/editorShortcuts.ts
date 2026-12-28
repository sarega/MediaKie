export type EditorCommand=
  |'nudgeBack'|'nudgeForward'|'previousCut'|'nextCut'|'fitTimeline'|'matchFrame'
  |'toggleClip'|'play'|'undo'|'redo'|'copy'|'cut'|'paste'|'split'|'remove'
  |'previousFrame'|'nextFrame'|'previousTenFrames'|'nextTenFrames'
  |'marker'|'fullscreen'|'zoomIn'|'zoomOut'
  |'shuttleBack'|'shuttlePause'|'shuttleForward'
  |'rippleTrimHead'|'rippleTrimTail'
  |'markIn'|'markOut'|'clearInOut';
type KeyEvent=Pick<KeyboardEvent,'key'|'code'|'metaKey'|'ctrlKey'|'altKey'|'shiftKey'|'isComposing'>;

// Accept the standard logical keys plus physical keys under non-Latin keyboard layouts.
export function editorShortcut(event:KeyEvent):EditorCommand|undefined{
  if(event.isComposing)return;
  const key=event.key.toLowerCase();
  const letter=/^[a-z]$/.test(key)?key:/^Key[A-Z]$/.test(event.code)?event.code.slice(3).toLowerCase():key;
  if(event.altKey){
    if(!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&letter==='x')return 'clearInOut';
    return;
  }
  if(event.metaKey||event.ctrlKey){
    if(letter==='z')return event.shiftKey?'redo':'undo';
    if(letter==='y'&&!event.shiftKey)return 'redo';
    if(event.shiftKey)return;
    if(key==='arrowleft')return 'zoomOut';
    if(key==='arrowright')return 'zoomIn';
    switch(letter){case 'c':return 'copy';case 'x':return 'cut';case 'v':return 'paste';case 'b':return 'split';}
    return;
  }
  if(event.code==='Comma'||key===',')return 'nudgeBack';
  if(event.code==='Period'||key==='.')return 'nudgeForward';
  if(event.shiftKey){
    if(letter==='z')return 'fitTimeline';
    if(letter==='f')return 'matchFrame';
    if(key==='arrowleft')return 'previousTenFrames';
    if(key==='arrowright')return 'nextTenFrames';
    return;
  }
  if(key===' '||key==='spacebar'||event.code==='Space')return 'play';
  if(key==='arrowleft')return 'previousFrame';
  if(key==='arrowright')return 'nextFrame';
  if(key==='arrowup')return 'previousCut';
  if(key==='arrowdown')return 'nextCut';
  if(key==='delete'||key==='backspace')return 'remove';
  switch(letter){
    case 'v':return 'toggleClip';
    case 'f':return 'fullscreen';
    case 's':return 'split';
    case 'm':return 'marker';
    case 'j':return 'shuttleBack';
    case 'k':return 'shuttlePause';
    case 'l':return 'shuttleForward';
    case 'q':return 'rippleTrimHead';
    case 'w':return 'rippleTrimTail';
    case 'i':return 'markIn';
    case 'o':return 'markOut';
  }
}

export const editorShortcutHelp=[
  ['↑ / ↓','Previous / next cut'],
  [', / . (Shift ±10f)','Nudge selection or step playhead'],
  ['Shift + Z / F','Fit timeline / Match Frame'],
  ['V','Disable / enable selected clips (picture and audio)'],
  ['Space','Play / Pause'],
  ['J / K / L','Shuttle reverse / pause / forward (1×–4×)'],
  ['Q / W','Ripple trim head / tail to playhead'],
  ['I / O (Opt+X)','Mark In / Out loop range (Clear)'],
  ['⌘ / Ctrl + Z','Undo'],
  ['⌘ / Ctrl + Shift + Z or Ctrl + Y','Redo'],
  ['S or ⌘ / Ctrl + B','Split at playhead'],
  ['M','Add marker at playhead'],
  ['⌘ / Ctrl + X / C / V','Cut / Copy / Paste clip'],
  ['Delete / Backspace','Remove clip'],
  ['← / → (Shift ±10f)','Previous / Next frame'],
  ['F / Esc','Full screen preview / Exit'],
  ['⌘/Ctrl + ←/→ or Opt+Scroll','Zoom timeline (under cursor)'],
] as const;
