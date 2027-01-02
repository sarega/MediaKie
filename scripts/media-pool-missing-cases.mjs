import assert from 'node:assert/strict';
import {lstat,readFile,realpath,rename,symlink,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';

// All files and records belong to check-media-pool's disposable workspace.
export async function checkMissing({base,root:workspace,json,api,catalog,create,edit,pool,stage,png,poster}){
  const root=await realpath(workspace);
  const src=await create('Original'),dst=await create('Linked project');
  const manager=id=>json(api(id)+'/assets/manager');
  const shared=async key=>(await json('/api/shared-library')).assets.find(a=>a.id===key);
  const file=a=>path.join(root,a.url);
  const masterFile=a=>path.join(root,'shared-library','media',path.basename(a.url));
  const trash=async(id,a,status=200,options={})=>pool(id,'trash',{
    revision:(await catalog(id)).revision,scope:'project',assetIds:[a.id],...options
  },status);
  const confirm={confirmMissing:true};
  const restore=async(id,item)=>{
    const {rows,version}=await pool(id,'recovery');
    const row=rows.find(e=>e.recovery.sourceId===id&&e.recovery.masterId===item.globalAssetId);
    assert.ok(row&&!row.recovery.missing);
    await pool(id,'restore',{version,revision:(await catalog(id)).revision,receiptIds:[row.id],destination:'original'});
    const restored=(await catalog(id)).assets.find(a=>a.id===item.id);
    assert.deepEqual(await readFile(file(restored)),png);
    return restored;
  };
  const tokens=await Promise.all(['hero.png','background.png'].map(name=>stage(src,name)));
  await pool(src,'import',{revision:(await catalog(src)).revision,items:tokens.map(token=>({token})),skipDuplicates:false});
  const source=await catalog(src);
  await json(api(src)+'/assets/transfer',{action:'copy',revision:source.revision,targetProjectId:dst,
    targetRevision:(await catalog(dst)).revision,assetIds:source.assets.map(a=>a.id)});
  const [one,two]=(await catalog(dst)).assets;
  const master=await shared(one.globalAssetId);
  await poster(one.url,'png');
  const reveal=async(asset,expected)=>{
    if(process.platform!=='darwin')return;
    await json('/api/reveal-file',{projectId:dst,url:asset.url});
    const args=await readFile(path.join(root,'..','finder-args'),'utf8');
    assert.deepEqual(args.trimEnd().split('\n'),expected);
  };
  await reveal(one,['-R',file(one)]);
  await reveal(master,['-R',masterFile(master)]);
  await unlink(file(one));
  await reveal(one,[path.dirname(file(one))]);
  await trash(dst,one,409,confirm); // There is a master, so bypassing Trash is forbidden.
  await trash(dst,one,409,{revision:0});
  await edit(dst,(await catalog(dst)).revision,{action:'keep',assetIds:[one.id],value:true});
  await trash(dst,one,409);
  await edit(dst,(await catalog(dst)).revision,{action:'keep',assetIds:[one.id],value:false});
  await trash(dst,one);
  assert.deepEqual((await catalog(dst)).assets.map(a=>a.id),[two.id]);
  assert.deepEqual(await readFile(masterFile(master)),png);
  assert.deepEqual(await readFile(file(two)),png);
  await restore(dst,one);
  for(const a of source.assets)assert.deepEqual(await readFile(file(a)),png);

  // Old references can have both a missing project link and a removed master.
  const other=await shared(two.globalAssetId);
  await unlink(file(two));
  await rename(masterFile(other),masterFile(other)+'.offline');
  await trash(dst,two,410);
  await trash(dst,other,409,{scope:'shared',...confirm}); // still assigned
  await trash(dst,two,400,{...confirm,assetIds:[one.id,two.id]});
  await writeFile(file(two),'returned before confirmation');
  await trash(dst,two,409,confirm);
  assert.equal(await readFile(file(two),'utf8'),'returned before confirmation');
  await unlink(file(two));
  if(process.platform!=='win32'){
    await symlink(file(two)+'.absent',file(two));
    await trash(dst,two,409,confirm);
    assert.ok((await lstat(file(two))).isSymbolicLink());
    await unlink(file(two));
  }
  const index=path.join(root,'shared-library','index',two.globalAssetId+'.json');
  await rename(index,index+'.removed');
  await trash(dst,two,410);
  assert.equal((await catalog(dst)).assets.length,2);
  assert.equal((await trash(dst,two,200,confirm)).removed,1);
  assert.ok(!(await catalog(dst)).assets.some(a=>a.id===two.id));
  assert.deepEqual(await readFile(masterFile(other)+'.offline'),png);
  for(const a of source.assets)assert.deepEqual(await readFile(file(a)),png);

  // Grouped context deletion is one operation even with an offline master.
  // Do not discard other rows when cancelled, protected or out of date.
  const batch=await create('Mixed selection');
  const uploads=await Promise.all(['regular','linked','gone','unselected','shared-live','shared-gone'].map(name=>stage(batch,name+'.png')));
  await pool(batch,'import',{revision:(await catalog(batch)).revision,items:uploads.map(token=>({token})),skipDuplicates:false});
  const [live,linked,gone,unselected,free,offline]=(await manager(batch)).assets;
  const group={assetIds:[live.id,linked.id,gone.id]};
  const approval={...group,confirmMissingIds:[gone.id]};
  const goneMaster=masterFile(await shared(gone.globalAssetId));
  const receipts=async()=> (await pool(batch,'recovery')).rows.filter(row=>row.recovery.sourceId===batch);
  await unlink(file(linked));
  await unlink(file(gone));
  await rename(goneMaster,goneMaster+'.offline');
  await edit(batch,(await catalog(batch)).revision,{action:'keep',assetIds:[live.id],value:true});
  await trash(batch,live,409,group);
  await edit(batch,(await catalog(batch)).revision,{action:'keep',assetIds:[live.id],value:false});
  assert.deepEqual((await trash(batch,live,410,group)).missingAssetIds,[gone.id]);
  await trash(batch,live,400,{...group,confirmMissingIds:[unselected.id]});
  await trash(batch,live,409,{...group,confirmMissingIds:[linked.id]});
  await rename(goneMaster+'.offline',goneMaster);
  await trash(batch,live,409,approval);
  assert.equal((await catalog(batch)).assets.length,6);
  assert.deepEqual(await receipts(),[]);
  assert.deepEqual(await readFile(file(live)),png);
  await rename(goneMaster,goneMaster+'.offline');
  const removed=await trash(batch,live,200,approval);
  assert.equal(removed.removed,3);
  assert.equal(removed.missingCount,1);
  assert.equal((await catalog(batch)).assets.length,3);
  assert.deepEqual(await readFile(file(unselected)),png);
  assert.deepEqual(await readFile(goneMaster+'.offline'),png);
  assert.equal((await receipts()).length,2);
  await restore(batch,live);
  await restore(batch,linked);

  // Shared groups have the same confirmation rules, without modifying the
  // live master or creating an unrestorable Trash entry for the other one.
  await json(api(batch)+'/assets/transfer',{action:'remove',revision:(await catalog(batch)).revision,assetIds:[free.id,offline.id]});
  const available=await shared(free.globalAssetId),lost=await shared(offline.globalAssetId);
  const unassigned={scope:'shared',assetIds:[available.id,lost.id]};
  await rename(masterFile(lost),masterFile(lost)+'.offline');
  assert.deepEqual((await trash(batch,available,410,unassigned)).missingAssetIds,[lost.id]);
  await trash(batch,available,409,{...unassigned,confirmMissingIds:[available.id]});
  assert.ok(await shared(lost.id));
  const sharedRemoved=await trash(batch,available,200,{...unassigned,confirmMissingIds:[lost.id]});
  assert.equal(sharedRemoved.removed,2);
  assert.equal(sharedRemoved.missingCount,1);
  assert.equal(await shared(lost.id),undefined);
  const sharedRows=(await pool(batch,'recovery')).rows.filter(row=>unassigned.assetIds.includes(row.recovery.masterId));
  assert.deepEqual(sharedRows.map(row=>row.recovery.masterId),[available.id]);
  assert.deepEqual(await readFile(masterFile(available)),png);
  assert.deepEqual(await readFile(masterFile(lost)+'.offline'),png);
  console.log('PASS grouped Trash, exact missing confirmations, stale or protected selections, restore and shared groups.');

  // A poster or a successful generation log must never recreate a removed row.
  const id=await create('Generated'),url='/projects/'+id+'/library/output.png';
  const log={id:'missing-test',timestamp:new Date().toISOString(),modelId:'fixture',modelName:'Fixture',
    provider:'fixture',prompt:'local test',status:'success',type:'image',mediaUrl:url,mediaUrls:[url]};
  await writeFile(path.join(root,url),png);
  assert.equal((await fetch(base+api(id)+'/history/'+log.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({log})})).status,200);
  const [generated]=(await manager(id)).assets;
  const record=await shared(generated.globalAssetId);
  await unlink(file(generated));
  await trash(id,generated);
  assert.equal((await catalog(id)).assets.length,0);
  assert.equal((await restore(id,generated)).url,url);
  await unlink(file(generated));
  await rename(masterFile(record),masterFile(record)+'.offline');
  await trash(id,generated,410);
  await trash(id,generated,200,confirm);
  assert.equal((await catalog(id)).assets.length,0);
  assert.equal((await manager(id)).assets.length,0);
  assert.deepEqual((await json(api(id)+'/history')).logs[0].mediaUrls,[url]);
  await trash(id,record,410,{scope:'shared'});
  await rename(masterFile(record)+'.offline',masterFile(record));
  await trash(id,record,409,{scope:'shared',...confirm});
  assert.deepEqual(await readFile(masterFile(record)),png);
  await rename(masterFile(record),masterFile(record)+'.offline');
  assert.equal((await trash(id,record,200,{scope:'shared',...confirm})).removed,1);
  assert.equal(await shared(record.id),undefined);
  assert.deepEqual(await readFile(masterFile(record)+'.offline'),png);
  await json('/api/reveal-file',{projectId:id,url:'/etc/passwd'},400);
  console.log('PASS single Trash from cached missing assets, restore, protection, late return, no master, generated receipts and shared orphans.');
}
