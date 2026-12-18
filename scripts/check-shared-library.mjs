import assert from 'node:assert/strict';
import {cp,mkdtemp,rm,writeFile,stat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root=process.cwd(),directory=await mkdtemp(path.join(os.tmpdir(),'shared-library-check-'));
await cp(path.join(root,'dist'),path.join(directory,'dist'),{recursive:true});
const port=35000+Math.floor(Math.random()*1000),base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,[path.join(root,'dist/server.cjs')],{cwd:directory,env:{...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),KIE_API_KEY:'',HF_CREDENTIALS:'',HF_API_KEY_ID:'',HF_API_KEY_SECRET:''},stdio:['ignore','pipe','pipe']});
const ready=new Promise((resolve,reject)=>{
  let output='';
  const timer=setTimeout(()=>reject(new Error(output||'Server startup timeout')),10000);
  const chunk=buf=>{output+=buf.toString();if(output.includes('Server running on '+base)){clearTimeout(timer);resolve();}};
  server.stdout.on('data',chunk);server.stderr.on('data',chunk);
  server.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited '+code+output));});
});
const request=async(route,body,method='POST')=>{
  const res=await fetch(base+route,body===undefined?{}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await res.json();
  assert.ok(res.ok,route+': '+JSON.stringify(result));return result;
};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
try{
  await ready;
  const a=(await request('/api/projects',{name:'Source'})).project;
  const b=(await request('/api/projects',{name:'New edit'})).project;
  const api=id=>'/api/projects/'+id;
  // Existing generated media: lazy reconciliation migrates it into the global pool.
  const url='/projects/'+a.id+'/library/generated.png';
  await writeFile(path.join(directory,'data','projects',a.id,'library','generated.png'),png);
  await request(api(a.id)+'/history/log1',{log:{id:'log1',timestamp:new Date().toISOString(),modelName:'Fixture',modelId:'fixture',type:'image',status:'success',mediaUrl:url,mediaUrls:[url],prompt:'fixture'}},'PUT');
  let list=await request('/api/shared-library');
  assert.equal(list.assets.length,1);
  let master=list.assets[0];
  assert.equal(master.originProjectName,'Source');
  assert.equal(master.available,true);
  assert.deepEqual(Buffer.from(await (await fetch(base+master.url)).arrayBuffer()),png);
  await request('/api/shared-library/'+master.id,{name:'Hero sheet',role:'character',tags:['front']},'PATCH');
  list=await request('/api/shared-library');master=list.assets[0];
  assert.equal(master.name,'Hero sheet');assert.equal(master.role,'character');
  let fresh=await request(api(b.id)+'/production');assert.equal(fresh.assets.length,0);
  let attached=await request(api(b.id)+'/assets/attach-shared',{assetIds:[master.id]});
  assert.equal(attached.assets.length,1);assert.equal(attached.assets[0].globalAssetId,master.id);
  assert.equal(attached.assets[0].name,'Hero sheet');
  const ref=attached.assets[0];
  assert.deepEqual(Buffer.from(await (await fetch(base+ref.url)).arrayBuffer()),png);
  let repeated=await request(api(b.id)+'/assets/attach-shared',{assetIds:[master.id]});
  assert.equal(repeated.revision,attached.revision);assert.equal(repeated.assets.length,1);
  const disk=p=>path.join(directory,'data',p);
  const orig=await stat(disk('projects/'+a.id+'/library/generated.png'));
  const link=await stat(disk(ref.url.slice(1)));
  assert.equal(orig.ino,link.ino,'same-volume hardlink does not duplicate video bytes');
  // Clear origin log; master and attached assets remain.
  const cleared=await fetch(base+api(a.id)+'/history/log1',{method:'DELETE'});
  assert.ok(cleared.ok,await cleared.text());
  assert.deepEqual(Buffer.from(await (await fetch(base+master.url)).arrayBuffer()),png);
  assert.deepEqual(Buffer.from(await (await fetch(base+ref.url)).arrayBuffer()),png);
  assert.equal((await request('/api/shared-library')).assets.length,1,'attach does not duplicate master catalog entry');
  const empty={clips:[],audio:[],ratio:'16:9',resolution:'720p',fps:24};
  const studio={brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],sequence:empty,activeSequence:{id:'second',name:'Second edit'},savedSequences:[{id:'main',name:'Main edit',sequence:{...empty,clips:[{id:'clip',assetId:ref.id,start:0,end:3,volume:1}]}}]};
  let saved=await request(api(b.id)+'/studio',{revision:repeated.revision,studio},'PUT');
  assert.deepEqual(saved.studio,studio);
  const remove=await fetch(base+api(b.id)+'/assets/delete-many',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:saved.revision,assetIds:[ref.id]})});
  assert.equal(remove.status,409,'asset used by inactive sequence cannot be deleted');
  console.log('Shared asset migration, metadata, attachment, hardlink, deletion independence and multi-edit persistence passed');
}finally{
  if(server.exitCode===null){const exited=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await exited;}
  await rm(directory,{recursive:true,force:true});
}
