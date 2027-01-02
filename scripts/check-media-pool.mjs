import {checkFormats} from './media-pool-format-cases.mjs';
import {checkPoolArchive} from './media-pool-archive-cases.mjs';
import {checkAgent} from './media-pool-agent-cases.mjs';
import {checkCameraPool} from './media-pool-camera-cases.mjs';
import {checkEmbedded} from './media-pool-metadata-cases.mjs';
import {checkLinks} from './media-pool-links-cases.mjs';
import {checkRecovery} from './media-pool-recovery-cases.mjs';
import {checkMissing} from './media-pool-missing-cases.mjs';
// Test the current checkout without replacing dist, a running desktop build or a real catalog.
import {build} from 'esbuild';
import {tsImport} from 'tsx/esm/api';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdtemp,rm,readFile,writeFile,truncate,appendFile,readdir,rename,mkdir,stat,symlink,link} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

await checkAgent();
const temp=await mkdtemp(path.join(tmpdir(),'mk-pool-acceptance-'));
const root=path.join(temp,'data');
const portProbe=createServer().listen(0,'127.0.0.1');
await once(portProbe,'listening');
const port=portProbe.address().port;
portProbe.close();
await once(portProbe,'close');
const base='http://127.0.0.1:'+port;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=','base64');
const api=id=>'/api/projects/'+id;
async function json(url,body,status=200){
  const r=await fetch(base+url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const text=await r.text();
  assert.equal(r.status,status,url+' '+text.slice(0,160));
  return JSON.parse(text);
}
async function stage(id,name,body=png,mime='image/png',status=200){
  const stream=typeof body==='string';
  const r=await fetch(base+api(id)+'/pool/stage',{method:'POST',headers:{'Content-Type':mime,'X-File-Name':encodeURIComponent(name),
    'Content-Length':String(stream?(await stat(body)).size:body.length)},body:stream?createReadStream(body):body,duplex:'half'});
  const result=await r.json();
  assert.equal(r.status,status,result.error);
  return result.token;
}
const catalog=id=>json(api(id)+'/production');
const pool=(id,route,body,status)=>json(api(id)+'/pool/'+route,body,status);
const edit=(id,rev,body,status)=>pool(id,'edit',{revision:rev,...body},status);
const create=async name=>(await json('/api/projects',{name})).project.id;
let server;
try{
  await build({entryPoints:['server.ts'],platform:'node',target:'node22',format:'cjs',bundle:true,
    define:{'process.env.NODE_ENV':'"production"'},outfile:path.join(temp,'server.cjs')});
  // Record the exact Finder arguments without opening a user's Finder window.
  if(process.platform==='darwin')await writeFile(path.join(temp,'open'),'#!/bin/sh\nprintf "%s\\n" "$@" > "$HOME/finder-args"\n',{mode:0o700});
  server=spawn(process.execPath,['server.cjs'],{cwd:temp,env:{NODE_ENV:'production',PATH:temp+path.delimiter+process.env.PATH,HOME:temp,TMPDIR:temp,HOST:'127.0.0.1',PORT:String(port)}});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Pool server startup timed out')),15000);
    server.stdout.on('data',chunk=>{if(chunk.toString().includes('Server running')){clearTimeout(timer);resolve();}});
    server.stderr.on('data',chunk=>process.stderr.write(chunk));
    server.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code));});
  });
  const a=await create('A'), b=await create('B');
  await pool(a,'links',{action:'link'},403);
  await pool(a,'finder',{ticket:'invalid'},403);
  await checkLinks(temp,png);
  await checkEmbedded({create,catalog,stage,pool,png});
  await checkFormats({create,catalog,stage,pool,base,json,api,temp});
  await checkPoolArchive({create,catalog,stage,pool,base,json,api,root,edit});
  await checkCameraPool({create,catalog,stage,pool,base,temp,json,api,root});
  let lib=await catalog(a);
  const initial=lib.revision;
  lib=await edit(a,initial,{action:'newBin',name:'เทก',parentId:''});
  const top=lib.bins[0].id;
  await edit(a,initial,{action:'newBin',name:'stale',parentId:''},409);
  await edit(a,lib.revision,{action:'editBin',binId:top,parentId:top,name:'cycle'},400);
  await edit(a,lib.revision,{action:'newBin',name:'..',parentId:''},400);
  await stage(a,'bad.png',Buffer.from('broken'),'image/png',422);
  await stage(a,'truncated.png',png.subarray(0,30),'image/png',422);
  const items=[];
  for(const camera of ['A','B','A'])items.push({token:await stage(a,'ฉาก 01.png'),path:['Day 1',camera]});
  const batch={revision:lib.revision,binId:top,items,folders:[['Day 1','Empty']]};
  await pool(b,'import',{revision:(await catalog(b)).revision,items},409);
  await pool(a,'import',{...batch,revision:initial},409);
  const result=await pool(a,'import',batch);
  assert.equal(result.added,2);
  assert.equal(result.skipped,1);
  lib=await catalog(a);
  assert.equal(lib.bins.length,5);
  const [one,two]=lib.assets;
  assert.notEqual(one.binId,two.binId);
  assert.notEqual(one.url,two.url);
  assert.equal(one.contentDigest,two.contentDigest);
  assert.equal(one.name,'ฉาก 01.png');
  await pool(a,'import',{...batch,revision:lib.revision},409);
  lib=await edit(a,lib.revision,{action:'collection',assetIds:[one.id],name:'Favorites'});
  lib=await edit(a,lib.revision,{action:'keep',assetIds:[one.id],value:true});
  await json(api(a)+'/assets/transfer',{action:'remove',revision:lib.revision,assetIds:[one.id]},409);
  const dest=await edit(b,(await catalog(b)).revision,{action:'newBin',name:'Film',parentId:''});
  await json(api(a)+'/assets/transfer',{action:'copy',revision:lib.revision,targetProjectId:b,targetRevision:dest.revision,targetBinId:dest.bins[0].id,assetIds:[one.id]});
  const copy=await catalog(b);
  assert.deepEqual(copy.bins.map(x=>x.name),['Film','เทก','Day 1','A']);
  assert.equal(copy.assets[0].binId,copy.bins.at(-1).id);
  assert.equal(copy.assets[0].keep,undefined);
  lib=await edit(a,lib.revision,{action:'move',assetIds:[two.id],binId:top});
  assert.equal(lib.assets[1].url,two.url);
  lib=await edit(a,lib.revision,{action:'removeBin',binId:top});
  assert.equal(lib.assets[1].binId,'');
  assert.equal(lib.bins[0].parentId,'');
  const archive=await fetch(base+api(a)+'/export');
  assert.equal(archive.status,200);
  const restored=await fetch(base+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},body:await archive.arrayBuffer()});
  const unpacked=await restored.json();
  assert.equal(restored.status,200,unpacked.error);
  const roundtrip=await catalog(unpacked.project.id);
  assert.deepEqual(roundtrip.bins,lib.bins);
  assert.deepEqual(roundtrip.collections,lib.collections);
  assert.equal(roundtrip.assets[0].keep,true);
  assert.equal(roundtrip.assets[0].binId,one.binId);
  assert.deepEqual(Buffer.from(await (await fetch(base+roundtrip.assets[0].url)).arrayBuffer()),png);
  console.log('PASS bins, empty directories, Thai names, invalid/cycle guards, staged uploads, stale revisions, duplicates, Keep, Exchange and portable archive.');
  const {exportFolder,selectedDirectory}=await tsImport('../providers/pool-folders.ts',import.meta.url);
  const {binIndex}=await tsImport('../src/models/mediaBins.ts',import.meta.url);
  const out=path.join(temp,'exports');
  await mkdir(out);
  const grant='a'.repeat(32);
  await mkdir(path.join(temp,'.pool-grants'));
  const receipt=path.join(temp,'.pool-grants',grant);
  await writeFile(receipt,JSON.stringify({purpose:'export',path:out}));
  assert.equal(await selectedDirectory(temp,grant,'export'),await import('node:fs/promises').then(fs=>fs.realpath(out)));
  await assert.rejects(selectedDirectory(temp,grant,'export'));
  await writeFile(receipt,JSON.stringify({purpose:'export',path:root}));
  await assert.rejects(selectedDirectory(temp,grant,'export'));
  const settings={collision:'rename',includePrompt:false,preserveFolders:false};
  const exportAs=opts=>exportFolder(out,lib.assets,binIndex(lib.bins),asset=>path.join(root,asset.url),{...settings,...opts});
  await writeFile(path.join(out,one.name),'do not overwrite');
  assert.equal((await exportAs({})).exported,2);
  assert.equal((await readdir(out)).length,3);
  assert.equal((await exportAs({collision:'skip'})).skipped,2);
  assert.equal(await readFile(path.join(out,one.name),'utf8'),'do not overwrite');
  await symlink(root,path.join(out,'Day 1'));
  assert.deepEqual((await exportAs({preserveFolders:true})).failed,[one.name]);
  await rm(path.join(out,'Day 1'));
  assert.equal((await exportAs({preserveFolders:true,includePrompt:true})).exported,2);
  assert.equal(JSON.parse(await readFile(path.join(out,'Day 1','A',one.name+'.json'),'utf8')).name,one.name);
  const zip=await json(api(a)+'/assets/export',{revision:lib.revision,prepare:true,assetIds:lib.assets.map(a=>a.id)});
  const download='/pool/download/'+zip.ticket;
  assert.equal((await fetch(base+api(b)+download)).status,404);
  assert.ok((await (await fetch(base+api(a)+download)).arrayBuffer()).byteLength>100);
  assert.equal((await fetch(base+api(a)+download)).status,404);
  console.log('PASS Export to Folder, one-use access, collision and symlink safeguards, optional sidecars and streamed ZIP.');
  const poster=async (url,kind)=>{
    const keys=[];
    for(const pool of [192,480,192]){
      const response=await fetch(base+'/api/media/thumbnail?pool='+pool+'&url='+encodeURIComponent(url));
      assert.equal(response.status,200);
      assert.equal(response.headers.get('content-type'),'image/'+kind);
      assert.ok((await response.arrayBuffer()).byteLength>30);
      keys.push(response.headers.get('etag'));
    }
    assert.ok(keys[0]&&keys[0]===keys[2]);
  };
  await poster(one.url,'png');
  const beforeDupe=await catalog(a);
  const independent=await pool(a,'duplicate',{assetIds:[one.id],binId:'',revision:beforeDupe.revision});
  const duplicated=independent.assets[0];
  assert.notEqual(duplicated.id,one.id);
  assert.equal(duplicated.globalAssetId,undefined);
  assert.notEqual((await stat(path.join(root,one.url))).ino,(await stat(path.join(root,duplicated.url))).ino);
  assert.equal(duplicated.contentDigest,one.contentDigest);
  await pool(a,'duplicate',{assetIds:[one.id],binId:'',revision:beforeDupe.revision},409);
  await checkRecovery({base,root,json,api,catalog,create,edit,pool,stage,png});
  await checkMissing({base,root,json,api,catalog,create,edit,pool,stage,png,poster});
  if(process.argv.includes('--bulk')){
    const n=1200;
    const src=await create('Bulk A'),dst=await create('Bulk B');
    const empty=await catalog(src);
    const target=await catalog(dst);
    const folder=path.join(root,'projects',src);
    const rows=[];
    for(let i=0;i<n;i++){
      const name='test-'+i+'.png';
      const url='/projects/'+src+'/library/'+name;
      await link(path.join(root,one.url),path.join(root,url));
      rows.push({...one,id:'a_'+randomUUID(),binId:'',name,url,keep:i>=1150,generationPrompt:{original:'เรือ '+i,submitted:'Boat '+i,direction:'Wide'}});
    }
    await writeFile(path.join(folder,'production.json'),JSON.stringify({...empty,assets:rows}));
    const start=performance.now();
    const first=await json(api(src)+'/assets/manager');
    const cold=Math.round(performance.now()-start);
    const repeat=performance.now();
    const second=await json(api(src)+'/assets/manager');
    const warm=Math.round(performance.now()-repeat);
    assert.equal(first.assets.length,n);
    assert.equal(second.assets.filter(a=>a.usedBy.includes('Protected')).length,50);
    let current=first.projects.find(p=>p.id===src).revision;
    let other=target.revision;
    let total=0;
    const part=async (action,batch,expected=200)=>{
      const result=await json(api(src)+'/assets/transfer',{action,revision:current,targetProjectId:dst,targetRevision:other,assetIds:batch.map(a=>a.id)},expected);
      if(expected===200){current=result.revision;other=result.targetRevision;total+=result.added;}
      return result;
    };
    await part('copy',rows.slice(0,501),400);
    await part('move',rows.slice(-2),409);
    await part('copy',rows.slice(0,500));
    assert.equal(total,500);
    await json(api(src)+'/assets/transfer',{action:'move',revision:current,targetProjectId:dst,targetRevision:target.revision,assetIds:[rows[0].id]},409);
    const recovered=await json(api(src)+'/assets/manager');
    const pending=recovered.assets.filter(a=>!a.projectIds.includes(dst));
    assert.equal(pending.length,700);
    await part('copy',pending.slice(0,500));await part('copy',pending.slice(500));
    assert.equal(total,n);
    assert.equal((await part('move',rows.slice(0,30))).alreadyPresent,30);
    const targetRows=(await catalog(dst)).assets;
    assert.equal(targetRows.length,n);
    assert.equal(targetRows.find(a=>a.name===rows[11].name).generationPrompt.direction,'Wide');
    const back=await json(api(dst)+'/assets/transfer',{action:'move',revision:other,targetProjectId:src,targetRevision:current,
      assetIds:targetRows.filter(a=>rows.slice(0,30).some(r=>r.name===a.name)).map(a=>a.id)});
    assert.equal(back.added,30);
    assert.equal((await catalog(src)).assets.length,n);
    assert.equal((await catalog(dst)).assets.length,n-30);
    assert.ok((await json('/api/shared-library')).assets.length>=n);
    console.log('PASS real catalogs and hard links, 1,200 items. Managed scan in ms',{cold,warm},'copy, stale revision, resume, Move both ways and protected entries.');
  }
  if(process.argv.includes('--large')){
    const file=path.join(temp,'large.mp4');
    execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=320x180:d=1','-c:v','libx264','-pix_fmt','yuv420p',file]);
    const size=251*1024**2;
    const padding=Buffer.alloc(8);
    padding.writeUInt32BE(size-(await stat(file)).size);
    padding.write('free',4);
    await appendFile(file,padding);
    await truncate(file,size);
    const token=await stage(b,'large.mp4',file,'video/mp4');
    await pool(b,'import',{items:[{token}],revision:copy.revision});
    const large=(await catalog(b)).assets[0];
    assert.equal(large.metadata.bytes,size);
    assert.equal(large.metadata.duration,1);
    await poster(large.url,'jpeg');
    const range=await fetch(base+large.url,{headers:{Range:'bytes=-12'}});
    assert.equal(range.status,206);
    assert.equal((await range.arrayBuffer()).byteLength,12);
    console.log('PASS streamed a 251 MiB playable MP4 and read the final range.');
  }
}finally{
  if(server&&server.exitCode===null){server.kill();await once(server,'exit');}
  await rm(temp,{recursive:true,force:true});
}
