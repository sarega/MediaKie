import assert from 'node:assert/strict';
import {editorShortcut,editorShortcutHelp} from '../src/models/editorShortcuts';
const match=(key:string,options:Partial<Parameters<typeof editorShortcut>[0]>={})=>editorShortcut({
 key,code:'',metaKey:false,ctrlKey:false,altKey:false,shiftKey:false,isComposing:false,...options,
});
assert.equal(match(' '),'play');
assert.equal(match('Unidentified',{code:'Space'}),'play');
assert.equal(match('z',{metaKey:true}),'undo');
assert.equal(match('Z',{metaKey:true,shiftKey:true}),'redo');
assert.equal(match('z',{ctrlKey:true}),'undo');
assert.equal(match('Z',{ctrlKey:true,shiftKey:true}),'redo');
assert.equal(match('y',{ctrlKey:true}),'redo');
assert.equal(match('s'),'split');
assert.equal(match('m'),'marker');
assert.equal(match('ท',{code:'KeyM'}),'marker');
assert.equal(match('b',{metaKey:true}),'split');
assert.equal(match('b',{ctrlKey:true}),'split');
for(const [key,command] of [['c','copy'],['v','paste'],['x','cut']] as const){
 assert.equal(match(key,{metaKey:true}),command);
 assert.equal(match(key,{ctrlKey:true}),command);
}
assert.equal(match('ห',{code:'KeyS'}),'split');
assert.equal(match('ผ',{code:'KeyZ',metaKey:true}),'undo');
assert.equal(match('Backspace'),'remove');
assert.equal(match('Delete'),'remove');
assert.equal(match('ArrowLeft'),'previousFrame');
assert.equal(match('ArrowRight'),'nextFrame');
for(const [key,opts] of [['z',{altKey:true,metaKey:true}],[' ',{isComposing:true}],[' ',{ctrlKey:true}],['S',{shiftKey:true}],['ArrowLeft',{metaKey:true,shiftKey:true}],['constructor',{}],['r',{metaKey:true}]] as const)
 assert.equal(match(key,opts),undefined);
assert.equal(match('f'),'fullscreen');
assert.equal(match('ด',{code:'KeyF'}),'fullscreen');
for(const modifier of [{metaKey:true},{ctrlKey:true}]){
 assert.equal(match('ArrowLeft',modifier),'zoomOut');
 assert.equal(match('ArrowRight',modifier),'zoomIn');
}
// Pro-NLE J/K/L, Q/W, I/O, Opt+X, Shift+Arrows (including Thai keyboard fallback)
assert.equal(match('j'),'shuttleBack');
assert.equal(match('่',{code:'KeyJ'}),'shuttleBack');
assert.equal(match('k'),'shuttlePause');
assert.equal(match('l'),'shuttleForward');
assert.equal(match('q'),'rippleTrimHead');
assert.equal(match('ๆ',{code:'KeyQ'}),'rippleTrimHead');
assert.equal(match('w'),'rippleTrimTail');
assert.equal(match('i'),'markIn');
assert.equal(match('o'),'markOut');
assert.equal(match('x',{altKey:true}),'clearInOut');
assert.equal(match('ArrowLeft',{shiftKey:true}),'previousTenFrames');
assert.equal(match('ArrowRight',{shiftKey:true}),'nextTenFrames');
assert.equal(match('v'),'toggleClip');
assert.equal(match('อ',{code:'KeyV'}),'toggleClip');
assert.equal(match('ArrowUp'),'previousCut');
assert.equal(match('ArrowDown'),'nextCut');
assert.equal(match('ม',{code:'Comma'}),'nudgeBack');
assert.equal(match('ใ',{code:'Period',shiftKey:true}),'nudgeForward');
assert.equal(match('ผ',{code:'KeyZ',shiftKey:true}),'fitTimeline');
assert.equal(match('ด',{code:'KeyF',shiftKey:true}),'matchFrame');
assert.equal(editorShortcutHelp.length,17);
console.log('Video Editor shortcut bindings: Mac/Windows, Thai keyboard fallback, J/K/L, Q/W, I/O, native modifiers and IME guards passed.');
