// Run the production server on isolated data with no Kie credentials.
// The completed job and model are fixtures; no generation is created.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
const directory=await mkdtemp(join(tmpdir(),'mediakie-seed3d-http-'));
const port=35000+Math.floor(Math.random()*1000),base='http://127.0.0.1:'+port;
let server;
try{
 const library=join(directory,'data','projects','default','library');await mkdir(library,{recursive:true});
 const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{}]})),padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]),header=Buffer.alloc(20);
 header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+padded.length,8);header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const glb=Buffer.concat([header,padded]);await writeFile(join(directory,'model.glb'),glb);
 const filename='seed3d-fixture.zip';await promisify(execFile)('zip',['-q',join(library,filename),'model.glb'],{cwd:directory});
 const originalZip=await readFile(join(library,filename));
 const ts=new Date().toISOString(),modelId='bytedance/seed3d-3-0-image-to-3d',url='/library/'+filename;
 await writeFile(join(directory,'data','generation-jobs.json'),JSON.stringify([{id:'fixture',historyId:'fixture-history',projectId:'default',logicalModel:modelId+':image-to-3d',provider:'kie',mapping:{provider:'kie',modelId},settings:{file_format:'glb'},status:'completed',taskId:'fixture-provider',prompt:'',outputs:[url],createdAt:ts,updatedAt:ts,estimatedCost:{usd:.4536,credits:90.72,source:'Mock',kind:'estimate'}}]));
 server=spawn(process.execPath,[resolve('dist/server.cjs')],{cwd:directory,env:{...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),KIE_API_KEY:'',HF_CREDENTIALS:'',HF_API_KEY_ID:'',HF_API_KEY_SECRET:''},stdio:['ignore','pipe','pipe']});
 await new Promise((res,rej)=>{let output='';const timer=setTimeout(()=>rej(Error('Fixture server startup failed '+output)),10000);const onData=b=>{output+=b;if(output.includes('Server running on '+base)){clearTimeout(timer);res();}};server.stdout.on('data',onData);server.stderr.on('data',onData);server.once('exit',code=>{clearTimeout(timer);rej(Error('Fixture server exited '+code+' '+output));});});
 const preview='/api/seed3d/preview?url='+encodeURIComponent(url);
 let r=await fetch(base+preview);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/model\/gltf-binary/);assert.deepEqual(Buffer.from(await r.arrayBuffer()),glb);
 r=await fetch(base+preview+'&download=1');assert.equal(r.status,200);assert.match(r.headers.get('content-disposition'),/model\.glb/);
 r=await fetch(base+'/api/download?url='+encodeURIComponent(url)+'&filename=seed3d.zip');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/application\/zip/);assert.deepEqual(Buffer.from(await r.arrayBuffer()),originalZip);
 assert.equal((await fetch(base+'/api/seed3d/preview?url='+encodeURIComponent('http://127.0.0.1/private.zip'))).status,400);
 let history;
 for(let i=0;i<30;i++){history=(await (await fetch(base+'/api/projects/default/history')).json()).logs.find(log=>log.id==='fixture-history');if(history)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(history.status,'success');assert.equal(history.providerTaskId,'fixture-provider');assert.equal(history.mediaUrl,url);
 // Stale browser state must not overwrite the authoritative completed task.
 await fetch(base+'/api/projects/default/history/fixture-history',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({log:{...history,status:'generating',mediaUrl:undefined}})});
 const restored=(await (await fetch(base+'/api/projects/default/history')).json()).logs.find(log=>log.id==='fixture-history');assert.equal(restored.status,'success');assert.equal(restored.mediaUrl,url);
 const assets=(await (await fetch(base+'/api/projects/default/production')).json()).assets;
 assert.ok(assets.some(a=>a.kind==='archive'&&a.url===url),'Completed ZIP must appear in production library');
 console.log('Seed3D production HTTP: GLB preview/download, ZIP MIME/download, unsafe URL rejection, persisted history and Library reconciliation passed.');
}finally{
 if(server?.exitCode===null){server.kill();await new Promise(r=>server.once('exit',r));}
 await rm(directory,{recursive:true,force:true});
}
