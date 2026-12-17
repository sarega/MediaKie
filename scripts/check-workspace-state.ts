import {rememberSelection,savedSelection,sectionForModel,modelKey} from '../src/models/preferences';
import {MODEL_REGISTRY} from '../src/models/registry';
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

assert.equal(pageFromHash('#workspace=3D'),'3D');
assert.equal(creationSection('3D'),'3d');
assert.equal(workspacePage('3d'),'3D');
const seed=MODEL_REGISTRY.filter(m=>m.id.startsWith('bytedance/seed3d-3-0-'));
assert.equal(seed.length,2);
assert.ok(seed.every(m=>sectionForModel(m)==='3d'));
const image=MODEL_REGISTRY.find(m=>m.category==='text-to-image')!;
const legacy={modelKey:modelKey(seed.find(m=>m.id.endsWith('mesh-to-texture'))!),workflow:'mesh-to-texture' as const};
rememberSelection(sessionStorage,'p1','image',legacy);
assert.deepEqual(savedSelection(sessionStorage,'p1','3d'),legacy);
assert.equal(savedSelection(sessionStorage,'p1','image'),undefined);
rememberSelection(sessionStorage,'p1','image',{modelKey:modelKey(image),workflow:'text-to-image'});
assert.deepEqual(savedSelection(sessionStorage,'p1','3d'),legacy);
assert.equal(savedSelection(sessionStorage,'p1','image')?.modelKey,modelKey(image));
assert.equal(savedSelection(sessionStorage,'p2','3d'),undefined);
console.log('Dedicated 3D routes and legacy preference migration passed.');
