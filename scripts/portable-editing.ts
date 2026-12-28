import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {installArchives} from '../providers/project-archive';
import {emptyStudio,type ProductionAsset,type ProductionLibrary,type ProductionSequence} from '../src/models/assets';
import {validateStudio} from '../src/models/production';

// Always receives the ephemeral directory created by the render fixture.
async function api(dir:string){
  await fs.mkdir(path.join(dir,'projects'),{recursive:true});
  const app=express();
  const forbid=async()=>{throw Error('Unexpected desktop or external project access');};
  installArchives(app,{dataDir:dir,lock:async(_id,run)=>run(),busy:()=>false,reconcile:async()=>{},
    resolve:()=>null,resetDefault:forbid,hide:forbid,reveal:forbid});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  return {call:async(url:string,body?:Buffer)=>{
    const res=await fetch(base+url,body?{method:'POST',headers:{'Content-Type':'application/zip'},body:new Uint8Array(body)}:undefined);
    if(!res.ok)throw Error(url+' '+await res.text());
    return res;
  },close:()=>{server.closeAllConnections();server.close();}};
}
export async function transferEditing(root:string,sequence:ProductionSequence,assets:ProductionAsset[],saved:{name:string;sequence:ProductionSequence}[]){
  const src=path.join(root,'outbox'),dst=path.join(root,'inbox'),project=path.join(src,'projects','default');
  const studio={...emptyStudio(),sequence,activeSequence:{id:'main',name:'E4 · Picture 3 + Sound 5'},
    savedSequences:saved.map((entry,i)=>({id:'seq'+i,...entry}))};
  validateStudio(studio,assets);
  await fs.writeFile(path.join(project,'project.json'),JSON.stringify({id:'default',name:'Editing E1–E5 · Calibration tones'}));
  await fs.writeFile(path.join(project,'history.json'),JSON.stringify({logs:[]}));
  await fs.writeFile(path.join(project,'production.json'),JSON.stringify({schemaVersion:1,revision:7,assets,studio}));
  let bytes:Buffer;
  const source=await api(src);
  try{bytes=Buffer.from(await (await source.call('/api/projects/default/export')).arrayBuffer());}
  finally{source.close();}
  await fs.rename(src,path.join(root,'offline'));
  const target=await api(dst);
  try{
    const info=await (await target.call('/api/project-archives/inspect',bytes)).json();
    assert.ok(info.hasChecksum);assert.deepEqual(info.missingMedia,[]);
    assert.equal(info.shooting.takes,0,'Library Take sources have no generation setup');
    assert.equal(info.editing.currentSources,5,'Show the same five Take sources as Audition');
    assert.equal(info.editing.takeSources,5,'Do not double-count sources across sequences or camera Comps');
    assert.equal(info.editing.bundleVersions,1);
    assert.equal(info.editing.takeDrafts,1);
    assert.equal(info.editing.bundlePrompts,4);
    assert.equal(info.editing.comps,4,'Count different Picture 2 and Audio 2 Comps separately.');
    const result=await (await target.call('/api/project-archives/import?mode=new',bytes)).json();
    assert.equal(result.replaced,false);assert.notEqual(result.project.id,'default');
    const dest=path.join(dst,'projects',result.project.id);
    const copy:ProductionLibrary=JSON.parse(await fs.readFile(path.join(dest,'production.json'),'utf8'));
    validateStudio(copy.studio,copy.assets);
    assert.deepEqual(copy.studio,JSON.parse(JSON.stringify(studio)));
    for(const asset of copy.assets){
      assert.ok(asset.url.startsWith('/projects/'+result.project.id+'/library/'));
      assert.equal(asset.generationPrompt?.original,assets.find(a=>a.id===asset.id)!.generationPrompt?.original);
      assert.ok((await fs.stat(path.join(dest,'library',path.basename(asset.url)))).size>0);
    }
    console.log('Portable editing • exported ZIP, took source offline, inspected, imported as new and revalidated',copy.assets.length,'files.');
    return {library:path.join(dest,'library'),copy,bytes};
  }finally{target.close();}
}
