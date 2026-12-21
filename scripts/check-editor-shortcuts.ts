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
assert.equal(editorShortcutHelp.length,12);
console.log('Video Editor shortcut bindings: Mac/Windows, Thai keyboard fallback, native modifiers and IME guards passed.');
