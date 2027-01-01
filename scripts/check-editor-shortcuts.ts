import assert from 'node:assert/strict';
import {editorShortcut,bindingFromEvent,defaultShortcuts,readShortcuts,shortcutChanges,shortcutHint,shortcutOwner,updateShortcut,type EditorCommand} from '../src/models/editorShortcuts';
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
for(const [key,thai,action] of [['G','ฌ','aiGen'],['E','ฎ','switchMode'],['B','ฺ','toggleLibrary']] as const){
  assert.equal(match(key,{shiftKey:true}),action);
  assert.equal(match(thai,{shiftKey:true,code:'Key'+key}),action);
  assert.equal(match(key,{shiftKey:true,isComposing:true}),undefined);
}
assert.equal(match('G',{shiftKey:true,metaKey:true}),'unlink');
const beforeActions=readShortcuts('{"marker":["Shift+G","Shift+B"]}');
assert.deepEqual(beforeActions.marker,['Shift+G','Shift+B']);
assert.deepEqual(beforeActions.aiGen,[]);
assert.deepEqual(beforeActions.toggleLibrary,[]);
assert.deepEqual(beforeActions.switchMode,['Shift+E']);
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
assert.equal(match('ใ',{code:'Period',shiftKey:true}),'nudgeForwardTen');
assert.equal(match('ผ',{code:'KeyZ',shiftKey:true}),'fitTimeline');
assert.equal(match('ด',{code:'KeyF',shiftKey:true}),'matchFrame');
assert.equal(match('g',{metaKey:true}),'link');
assert.equal(match('g',{ctrlKey:true,shiftKey:true}),'unlink');
assert.equal(match('d',{metaKey:true}),'duplicateRegion');
assert.equal(match('ม',{code:'Comma',shiftKey:true}),'nudgeBackTen');

for(const [id,bindings] of Object.entries(defaultShortcuts)){
 assert.ok(bindings.length>0);
 for(const binding of bindings)assert.equal(shortcutOwner(defaultShortcuts,binding),id);
 assert.deepEqual(updateShortcut(defaultShortcuts,id as EditorCommand,bindings),defaultShortcuts);
}
const assigned=updateShortcut(defaultShortcuts,'marker',['Shift+R','Alt+F8']);
assert.deepEqual(defaultShortcuts.marker,['M']);
assert.deepEqual(shortcutChanges(assigned),{marker:['Shift+R','Alt+F8']});
const restored=readShortcuts(JSON.stringify(shortcutChanges(assigned)));
const typed={key:'พ',code:'KeyR',metaKey:false,ctrlKey:false,altKey:false,shiftKey:true,isComposing:false};
assert.equal(bindingFromEvent(typed),'Shift+R');
assert.equal(editorShortcut(typed,restored),'marker');
assert.equal(editorShortcut({...typed,key:'m',code:'KeyM',shiftKey:false},restored),undefined);
assert.equal(editorShortcut({...typed,key:'F8',code:'F8',shiftKey:false,altKey:true},restored),'marker');
assert.equal(editorShortcut({...typed,key:'Dead'},restored),undefined);
assert.equal(editorShortcut({...typed,key:'Process'},restored),undefined);
assert.equal(editorShortcut({...typed,isComposing:true},restored),undefined);
assert.equal(editorShortcut({...typed,metaKey:true,ctrlKey:true},restored),undefined);
assert.deepEqual(shortcutHint(['Mod+Shift+R','Alt+Comma'],'Action')['aria-keyshortcuts'],'Meta+Shift+R Control+Shift+R Alt+,');
assert.deepEqual(shortcutHint([],'Action'),{title:'Action','aria-keyshortcuts':undefined});
assert.throws(()=>updateShortcut(assigned,'play',['Shift+R']),/Add marker/);
assert.throws(()=>updateShortcut(assigned,'marker',['S']),/Split/);
assert.throws(()=>updateShortcut(assigned,'marker',['R','R']),/already uses/);
assert.throws(()=>updateShortcut(assigned,'marker',['R','E','U']));
for(const binding of ['Mod+R','Mod+Backslash','Mod+W','F11','Alt+F4'])
 assert.throws(()=>updateShortcut(assigned,'marker',[binding]),/reserved/);
for(const data of [null,'','oops','[]','{"marker":true}','{"marker":[null]}','{"marker":["Shift+"]}','{"marker":["S"]}','{"marker":["Mod+R"]}','{"__proto__":["R"]}'])
 assert.deepEqual(readShortcuts(data),defaultShortcuts);
let swapped=updateShortcut(defaultShortcuts,'split',[]);
swapped=updateShortcut(swapped,'marker',['S']);
swapped=updateShortcut(swapped,'split',['M']);
assert.deepEqual(readShortcuts(JSON.stringify(shortcutChanges(swapped))),swapped);
const cleared=updateShortcut(defaultShortcuts,'remove',[]);
assert.deepEqual(readShortcuts(JSON.stringify(shortcutChanges(cleared))).remove,[]);
console.log('Video Editor shortcut bindings: Mac/Windows, Thai keyboard fallback, J/K/L, Q/W, I/O, native modifiers and IME guards passed.');
