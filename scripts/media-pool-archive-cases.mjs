import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {ZipFile} from 'yazl';
import {buffer} from 'node:stream/consumers';

export async function checkPoolArchive({create,catalog,stage,pool,base,json,api,root,edit}){
  const a=await create('Original A'),b=await create('Edited B');
  await pool(a,'import',{revision:(await catalog(a)).revision,items:[{token:await stage(a,'Scene.png'),path:['Scene','20']}]});
  const src=await catalog(a);
  await json(api(a)+'/assets/transfer',{revision:src.revision,assetIds:[src.assets[0].id],action:'copy',
    targetProjectId:b,targetRevision:(await catalog(b)).revision});
  const item=(await catalog(b)).assets[0];
  assert.ok(item.globalAssetId);
  let state=await edit(b,(await catalog(b)).revision,{action:'collection',assetIds:[item.id],name:'วันแรก'});
  state=await edit(b,state.revision,{action:'keep',assetIds:[item.id],value:true});
  const prepared=await json(api(b)+'/export?prepare=1');
  assert.ok(prepared.ticket&&prepared.bytes>0&&prepared.filename.endsWith('.kaiproject.zip'));
  assert.equal((await fetch(base+api(a)+'/export/'+prepared.ticket)).status,404);
  const url=base+api(b)+'/export/'+prepared.ticket;
  const zip=await fetch(url);
  assert.equal(zip.status,200);
  assert.match(zip.headers.get('content-disposition'),/attachment/);
  const bytes=Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.length,prepared.bytes);
  assert.equal((await fetch(url)).status,404);
  const post=async(route,status=200)=>{
    const response=await fetch(base+'/api/project-archives/'+route,{method:'POST',headers:{'Content-Type':'application/zip'},body:bytes});
    const data=await response.json();
    assert.equal(response.status,status,data.error);
    return data;
  };
  const info=await post('inspect');
  assert.deepEqual(info.pool,{bins:2,collections:1,protected:1,prompts:0,cameraTakes:0});
  assert.equal(info.existingMatch.id,b);
  // An old ZIP may have no digest manifest. Validate metadata before any
  // catalog can be installed and indexed by the prompt / asset search UI.
  for(const bad of [{generationPrompt:{original:[]}}, {tags:[{}]}, {metadata:{duration:'bad'}}]){
    const zip=new ZipFile();
    for(const name of ['project','history','production']){
      const src=JSON.parse(await readFile(path.join(root,'projects',b,name+'.json')));
      if(name==='production')Object.assign(src.assets[0],bad);
      zip.addBuffer(Buffer.from(JSON.stringify(src)),name+'.json');
    }
    zip.end();
    const response=await fetch(base+'/api/project-archives/inspect',{method:'POST',headers:{'content-type':'application/zip'},body:await buffer(zip.outputStream)});
    assert.equal(response.status,400);
    assert.match((await response.json()).error,/Invalid project asset/);
  }
  const update=(inspected,status=200)=>post('import?mode=replace&targetProjectId='+b+'&reviewVersion='+inspected.existingMatch.reviewVersion,status);
  state=await edit(b,state.revision,{action:'newBin',parentId:'',name:'After inspection'});
  assert.match((await update(info,400)).error,/changed after review/);
  assert.deepEqual((await catalog(b)).bins,state.bins);
  const latest=await post('inspect');
  assert.notEqual(latest.existingMatch.reviewVersion,info.existingMatch.reviewVersion);
  // A legacy project may still reference another project's local path.
  // Neither Archive/Remove nor Update Existing may strand that reference.
  const legacy=await create('Legacy observer');
  const doc=path.join(root,'projects',legacy,'history.json');
  const original=await readFile(doc);
  await writeFile(doc,JSON.stringify({...JSON.parse(original),legacy:item.url}));
  assert.match((await update(latest,400)).error,/Consolidate/);
  await writeFile(doc,original);
  const edited=await update(latest);
  assert.equal(edited.project.id,b);
  assert.ok(edited.replaced&&edited.backup.beforeUpdate);
  const live=await catalog(b);
  assert.ok(live.revision>state.revision);
  assert.equal(live.assets[0].globalAssetId,item.globalAssetId);
  assert.equal(live.bins.length,2);
  const snapshots=await json('/api/project-archives');
  assert.ok(snapshots.items.some(r=>r.file===edited.backup.file&&r.beforeUpdate));
  const previous=await json('/api/project-archives/'+edited.backup.file+'/restore',{});
  assert.notEqual(previous.project.id,b);
  const prior=await catalog(previous.project.id);
  assert.deepEqual(prior.bins,state.bins);
  assert.deepEqual(prior.collections,state.collections);
  assert.ok(prior.assets[0].keep&&!prior.assets[0].globalAssetId);
  assert.equal((await fetch(base+prior.assets[0].url)).status,200);
  const active=await edit(b,live.revision,{action:'keep',assetIds:[item.id],value:false});
  await pool(b,'trash',{scope:'project',revision:active.revision,assetIds:[item.id]});
  const review=await post('inspect');
  assert.match((await update(review,400)).error,/conflict with Trash/);
  assert.equal((await catalog(b)).assets.length,0);
  const independent=await post('import?mode=new');
  assert.notEqual(independent.project.id,b);
  assert.equal((await catalog(independent.project.id)).assets[0].id,item.id);
  const rights=await json(api(b)+'/pool/recovery');
  const row=rights.rows.find(r=>r.recovery.sourceId===b);
  await pool(b,'restore',{destination:'original',receiptIds:[row.id],version:rights.version,revision:(await catalog(b)).revision});
  assert.equal((await catalog(b)).assets[0].globalAssetId,item.globalAssetId);
  console.log('PASS streamed project ZIP, bin counts, stale review, legacy references, Exchange identity and a recoverable pre-update archive.');
}
