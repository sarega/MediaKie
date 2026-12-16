import assert from 'node:assert/strict';
import {creationSection,pageFromHash,workspacePage} from '../src/models/workspaceNavigation';
import {readWorkspaceDraft,writeWorkspaceDraft} from '../src/models/workspaceDraft';

const memory=new Map<string,string>();
Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
 getItem:(key:string)=>memory.get(key)||null,
 setItem:(key:string,value:string)=>memory.set(key,value),
 removeItem:(key:string)=>memory.delete(key),
}});
assert.equal(pageFromHash('#workspace=Image%20Editor'),'Image Editor');
assert.equal(pageFromHash('#workspace=Video'),'Video');
assert.equal(pageFromHash('#workspace=bad'),'Home');
assert.equal(pageFromHash('#workspace=%E0%A4%A'),'Home');
assert.equal(creationSection('Video Editor'),undefined);
assert.equal(workspacePage('audio'),'Audio');
writeWorkspaceDraft('p1','image','text','image prompt');
writeWorkspaceDraft('p1','video','text','video prompt');
writeWorkspaceDraft('p1','video','job','task-id');
writeWorkspaceDraft('p2','image','text','other project');
assert.equal(readWorkspaceDraft('p1','image','text'),'image prompt');
assert.equal(readWorkspaceDraft('p1','video','text'),'video prompt');
assert.equal(readWorkspaceDraft('p2','image','text'),'other project');
writeWorkspaceDraft('p1','image','text','');
assert.equal(readWorkspaceDraft('p1','image','text'),'');
assert.equal(readWorkspaceDraft('p1','video','job'),'task-id');
assert.equal(readWorkspaceDraft('p2','image','text'),'other project');
console.log('Workspace routes, isolated project/area drafts and retained job identity passed.');
