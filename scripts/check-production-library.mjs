import assert from 'node:assert/strict';
import {access, cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn, execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {request as httpRequest} from 'node:http';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = await mkdtemp(path.join(os.tmpdir(), 'studio-library-check-'));
await cp(path.join(root, 'dist'), path.join(directory, 'dist'), {recursive: true});
const port = 34000 + Math.floor(Math.random() * 1000);
const base = `http://127.0.0.1:${port}`;
let server;
let ffmpegOverride;
const start = async () => {
  server = spawn(process.execPath, [path.join(root, 'dist/server.cjs')], {cwd: directory, env: {...process.env, TMPDIR:directory,TMP:directory,TEMP:directory,FFMPEG_PATH:ffmpegOverride||process.env.FFMPEG_PATH||'',NODE_ENV:'production', HOST:'127.0.0.1', PORT:String(port), KIE_API_KEY:'', OPENAI_API_KEY:'', MEDIAKIE_OPENAI_API_KEY:'', MEDIAKIE_ELEVENLABS_API_KEY:'', HF_CREDENTIALS:'', HF_API_KEY_ID:'', HF_API_KEY_SECRET:''}, stdio:['ignore','pipe','pipe']});
  await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error(`Server startup failed: ${output}`)), 10000);
    const chunk = value => {output += value.toString(); if(output.includes(`Server running on ${base}`)) {clearTimeout(timeout); resolve();}};
    server.stdout.on('data', chunk); server.stderr.on('data', chunk);
    server.once('error', e => {clearTimeout(timeout); reject(e);});
    server.once('exit', code => {clearTimeout(timeout); reject(new Error(`Server exited ${code}: ${output}`));});
  });
};
const stop = async () => {if(server && server.exitCode === null) {const exited = new Promise(resolve => server.once('exit', resolve)); server.kill('SIGTERM'); await exited;}};
const request = async (route, body, method = 'POST') => {
  const response = await fetch(base + route, body === undefined ? {} : {method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
  return {status:response.status, body:await response.json()};
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64');
const makeLog = (id, urls, extra = {}) => ({id, timestamp:new Date().toISOString(), modelId:'fixture', modelName:'Fixture', provider:'fixture', prompt:'no paid calls', status:'success', type:'image', mediaUrl:urls[0], mediaUrls:urls, ...extra});

try {
  await start();
  const setSoundKeys=async keys=>{
    const result=await request('/api/providers',{keys},'PUT');
    assert.equal(result.status,200);
    assert(!JSON.stringify(result.body).includes('fixture-secret'));
    const cfg=(await request('/api/providers')).body;
    assert(!JSON.stringify(cfg).includes('fixture-secret'));
    return cfg;
  };
  const configured=await setSoundKeys({openai:'fixture-secret-ai',elevenlabs:'fixture-secret-fx'});
  assert.deepEqual(configured.soundKeys,{openai:true,elevenlabs:true});
  assert.deepEqual(configured.savedSoundKeys,configured.soundKeys);
  assert.deepEqual((await setSoundKeys({openai:'',elevenlabs:'  '})).soundKeys,configured.soundKeys);
  assert.deepEqual((await setSoundKeys({openai:null,elevenlabs:null})).soundKeys,{openai:false,elevenlabs:false});
  // Mixed queue order, combined trash from either side, and stale writes after restart.
  const left=(await request('/api/projects',{name:'Current edit'})).body.project;
  const right=(await request('/api/projects',{name:'Independent edit'})).body.project;
  const here='/api/projects/'+left.id, elsewhere='/api/projects/'+right.id;
  const writeLog=async (base,log)=>assert.equal((await request(base+'/history/'+log.id,{log},'PUT')).status,200);
  const catalog=async base=>(await request(base+'/production')).body;
  const masters=async ()=>(await request('/api/shared-library')).body.assets;
  const url=filename=>'/projects/'+left.id+'/library/'+filename+'.png';
  for(const name of ['one','two','three'])await writeFile(path.join(directory,'data','projects',left.id,'library',name+'.png'),png);
  const late=makeLog('slow-video',[url('one')],{type:'video',timestamp:'2025-05-31T22:10:00Z',completedAt:'2025-05-31T22:21:00Z'});
  const fast=makeLog('fast-image',[url('two'),url('three')],{timestamp:'2025-06-01T05:20:00+07:00',durationMs:12000});
  await writeLog(here,late);await writeLog(here,fast);
  const group=await masters();
  assert.equal(group[0].kind,'video','Newest uses the completion instant across time zones');
  assert.equal(group[1].createdAt,'2025-05-31T22:20:12.000Z');
  const video=group[0],image=group.find(m=>m.outputIndex===0&&m.kind==='image');
  const copy=(await request(elsewhere+'/assets/attach-shared',{assetIds:[video.id,image.id]})).body;
  const snapshot=await catalog(here);
  await writeLog(elsewhere,makeLog('in-use',[],{sourceMediaUrls:[url('one')]}));
  const trash=(payload)=>request(here+'/assets/trash',{scope:'both',revision:snapshot.revision,...payload});
  assert.equal((await trash({sharedAssetIds:[image.id,video.id]})).status,409,'Preflight the entire selection before removing any file');
  assert.deepEqual(await masters(),group);
  assert.deepEqual(await catalog(here),snapshot);
  assert.equal((await request(elsewhere+'/history/in-use',{},'DELETE')).status,200);
  assert.equal((await trash({sharedAssetIds:[video.id]})).status,409,'A legacy both action cannot purge a file in a project');
  const deleted=await trash({scope:'project',assetIds:[video.originAssetId]});
  assert.equal(deleted.status,200,JSON.stringify(deleted.body.error));
  assert.equal(deleted.body.removedCount,1);assert.equal(deleted.body.sharedRemovedCount,0);
  assert.equal((await trash({assetIds:[image.originAssetId]})).status,409,'Stale project revision must not remove either copy');
  const single=await trash({scope:'project',revision:deleted.body.revision,assetIds:[image.originAssetId]});
  assert.equal(single.status,200);assert.equal(single.body.sharedRemovedCount,0);
  await assert.rejects(access(path.join(directory,'data','projects',left.id,'library','one.png')));
  await access(path.join(directory,'data','shared-library','media',path.basename(video.url)));
  assert.equal((await fetch(base+url('one'))).status,404);
  assert.equal((await fetch(base+video.url)).status,200);
  await stop();await start();
  await writeLog(here,late);await writeLog(here,fast);
  assert.deepEqual((await catalog(here)).assets.map(a=>a.url),[url('three')]);
  assert.deepEqual((await masters()).map(a=>a.originAssetId),group.map(a=>a.originAssetId));
  assert.deepEqual((await request(here+'/history')).body.logs.map(l=>l.mediaUrls),[[url('three')]]);
  await writeLog(here,makeLog(fast.id,[url('two')]));
  assert.deepEqual((await request(here+'/history')).body.logs.map(l=>l.mediaUrls),[[url('three')]],'A late update of only the deleted output must not discard its surviving sibling');
  assert.deepEqual((await catalog(elsewhere)).assets,copy.assets);
  for(const item of copy.assets)assert.deepEqual(Buffer.from(await (await fetch(base+item.url)).arrayBuffer()),png);
  const only=await request(elsewhere+'/assets/trash',{revision:copy.revision,scope:'both',sharedAssetIds:[group[2].id]});
  assert.equal(only.status,409);
  assert.equal((await catalog(here)).assets.length,1,'Removing a master never deletes a different project’s original');
  assert.equal((await masters()).length,3);
  const detach=await request(elsewhere+'/assets/transfer',{action:'remove',revision:copy.revision,assetIds:copy.assets.map(a=>a.id)});
  assert.equal(detach.body.removed,2);
  const purge=await trash({scope:'shared',revision:single.body.revision,sharedAssetIds:[video.id,image.id]});
  assert.equal(purge.status,200);
  assert.equal(purge.body.sharedRemovedCount,2);
  assert.equal((await fetch(base+video.url)).status,404);
  assert.equal((await masters()).length,1);

  // Protect masters while assigned. Project-only removal keeps the media accessible.
  for(const name of ['shared-only','project-only']){
    await writeFile(path.join(directory,'data','projects',left.id,'library',name+'.png'),png);
    await writeLog(here,makeLog(name,[url(name)]));
  }
  const originals=await catalog(here);
  const linked=await masters();
  const sharedOnly=linked.find(a=>a.generationLogId==='shared-only');
  const projectOnly=linked.find(a=>a.generationLogId==='project-only');
  const masterResult=await trash({scope:'shared',revision:originals.revision,sharedAssetIds:[sharedOnly.id]});
  assert.equal(masterResult.status,409);
  const localResult=await trash({scope:'project',revision:originals.revision,assetIds:[projectOnly.originAssetId]});
  assert.equal(localResult.status,200);
  assert.equal(localResult.body.sharedRemovedCount,0);
  await stop();await start();
  assert.deepEqual(new Set((await masters()).map(a=>a.id)),new Set([group[2].id,projectOnly.id,sharedOnly.id]));
  assert.deepEqual((await catalog(here)).assets.map(a=>a.url).sort(),[url('shared-only'),url('three')]);
  assert.equal((await fetch(base+url('shared-only'))).status,200);
  assert.equal((await fetch(base+projectOnly.url)).status,200);
  assert.equal((await fetch(base+url('project-only'))).status,404);
  assert.equal((await fetch(base+sharedOnly.url)).status,200);
  console.log('Completion order, project and shared delete, atomic guards, surviving copies and stale history after restart passed.');

  const project = (await request('/api/projects', {name:'Production library fixture'})).body.project;
  const api = `/api/projects/${project.id}`;
  const libraryFile = path.join(directory, 'data','projects',project.id,'production.json');
  let data = (await request(api + '/production')).body;
  assert.equal(data.schemaVersion, 1); assert.equal(data.revision, 0); assert.deepEqual(data.assets, []);
  const archiveInput = async (buffer,mime='image/png')=>{
    const response=await fetch(base+api+'/generation-reference',{method:'POST',headers:{'Content-Type':mime},body:buffer});
    return {status:response.status,body:await response.json()};
  };
  assert.equal((await archiveInput(Buffer.from('invalid'))).status,400);
  const archived=await archiveInput(png);
  assert.equal(archived.status,200);
  assert.equal((await archiveInput(png)).body.url,archived.body.url);
  assert.deepEqual(Buffer.from(await (await fetch(base+archived.body.url)).arrayBuffer()),png);
  assert.deepEqual((await request(api+'/production')).body.assets,[],'Archived reference does not clutter visible results');
  assert.equal((await request(api+'/generation-reference-url',{url:'http://127.0.0.1/private.png',type:'image'})).status,500);
  const importMedia = async (buffer, mime, revision = data.revision, name = 'reference.png') => {
    const response = await fetch(base + api + '/assets/import', {method:'POST', headers:{'Content-Type':mime, 'X-File-Name':encodeURIComponent(name),'X-Library-Revision':String(revision)}, body:buffer});
    return {status:response.status, body:await response.json()};
  };
  assert.equal((await importMedia(Buffer.from('<svg/>'),'image/svg+xml')).status, 400);
  assert.equal((await importMedia(Buffer.from('not png'),'image/png')).status, 400);
  const tooLarge = await new Promise((resolve, reject) => {
    const req = httpRequest(base + api + '/assets/import', {method:'POST',headers:{'Content-Type':'image/png','Content-Length':String(250 * 1024 * 1024 + 1)}}, res => {
      let raw=''; res.on('data', chunk => {raw += chunk;}); res.on('end', () => resolve({status:res.statusCode,body:raw}));
    });
    req.setTimeout(5000, () => req.destroy(new Error('Timed out checking oversized upload')));
    req.on('error',reject); req.end();
  });
  assert.equal(tooLarge.status,413); assert.match(tooLarge.body,/250 MB/);
  assert.equal((await request('/api/projects/missing/production')).status, 404);
  const missingAsset = await request(api + '/assets/%2Fetc%2Fpasswd',{revision:0,name:'Bad',role:'other',tags:[]},'PATCH');
  assert.ok([400,404].includes(missingAsset.status));
  assert.equal((await request('/api/projects/bad%2Fid/production')).status,400);
  const imported = await importMedia(png,'image/png');
  assert.equal(imported.status, 200); data = imported.body;
  const reference = data.assets[0];
  assert.equal(reference.source, 'imported'); assert.equal(reference.metadata.bytes, png.length);
  assert.deepEqual(Buffer.from(await (await fetch(base + reference.url)).arrayBuffer()), png);
  assert.equal((await importMedia(png,'image/png',0)).status, 409);
  const rename = (asset, revision, name) => request(api + `/assets/${asset.id}`, {revision,name,role:'character',tags:['hero','Thai']}, 'PATCH');
  const competing = await Promise.all([rename(reference,data.revision,'Hero A'), rename(reference,data.revision,'Hero B')]);
  assert.deepEqual(competing.map(r => r.status).sort(), [200,409]);
  data = (await request(api + '/production')).body;
  assert.deepEqual(data.assets[0].tags, ['hero','Thai']);
  assert.equal((await request(api + `/assets/${reference.id}`, {revision:data.revision,name:'',role:'bad',tags:[]},'PATCH')).status,400);

  const library = path.join(directory, 'data','projects',project.id,'library');
  await writeFile(path.join(library,'a.png'),png); await writeFile(path.join(library,'b.png'),png);
  const urlA = `/projects/${project.id}/library/a.png`, urlB = `/projects/${project.id}/library/b.png`;
  const generated = makeLog('multi-output',[urlA,urlB]);
  assert.equal((await request(api + '/history/multi-output',{log:generated},'PUT')).status,200);
  data = (await request(api + '/production')).body;
  const generatedAssets = data.assets.filter(a => a.generationLogId === generated.id);
  assert.equal(generatedAssets.length,2);
  assert.equal((await request(api + '/production')).body.revision,data.revision,'Idempotent migration');
  const secondId = generatedAssets.find(a => a.url === urlB).id;
  const remove = ids => request(api + '/assets/delete-many',{revision:data.revision,assetIds:ids});
  const removedOne = await remove([generatedAssets.find(a => a.url === urlA).id]);
  assert.equal(removedOne.status,200); data = removedOne.body;
  await assert.rejects(access(path.join(library,'a.png')));
  assert.equal(data.logs.find(l => l.id === generated.id).mediaUrl,urlB);
  data = (await request(api + '/production')).body;
  assert.equal(data.assets.find(a => a.url === urlB).id,secondId,'Retained output identity must not shift');
  await writeFile(path.join(library,'c.png'),png);
  const urlC = `/projects/${project.id}/library/c.png`;
  await request(api + '/history/multi-output',{log:makeLog(generated.id,[urlB,urlC])},'PUT');
  data = (await request(api + '/production')).body;
  assert.equal(data.assets.find(a => a.id === secondId).url,urlB,'A new output must not overwrite a retained take ID');
  assert.notEqual(data.assets.find(a => a.url === urlC).id,secondId);
  const removedNew = await remove([data.assets.find(a => a.url === urlC).id]);
  assert.equal(removedNew.status,200); data = removedNew.body;
  data = (await rename(data.assets.find(a => a.id === secondId),data.revision,'Selected result')).body;
  const layerSource = await request(api+'/layers/image',{url:reference.url});
  assert.equal(layerSource.status,200);
  assert.notEqual(layerSource.body.url,reference.url);
  const layerState = {doc:{id:'test-document',original:layerSource.body.url,originalWidth:1,originalHeight:1,width:1,height:1,
    layers:[{id:'fixture-layer',name:'Fixture',url:layerSource.body.url,originalUrl:layerSource.body.url,x:0,y:0,width:1,height:1,
      scale:1,opacity:1,visible:true,revisions:[]}]},undo:[],redo:[],pending:null,candidate:null};
  assert.equal((await request(api+'/layers',layerState)).status,200);
  assert.equal((await request(api+'/layers/image',{url:'data:image/png;base64,'+png.toString('base64')})).body.url,layerSource.body.url);
  assert.notEqual((await request('/api/projects/default/layers')).body?.doc?.id,'test-document');
  await stop(); await start();
  assert.deepEqual((await request(api+'/layers')).body,layerState,'Layer document survived server restart');
  assert.deepEqual(Buffer.from(await (await fetch(base+layerSource.body.url)).arrayBuffer()),png,'Source pixels survived restart');
  data = (await request(api + '/production')).body;
  assert.equal(data.assets.find(a => a.id === secondId).name,'Selected result');

  const consumer = makeLog('consumer',[],{sourceMediaUrls:[reference.url,urlB]});
  await request(api + '/history/consumer',{log:consumer},'PUT');
  assert.equal((await remove([reference.id])).status,409);
  assert.equal((await remove([secondId])).status,409);
  assert.equal((await request(api + '/history/multi-output',{},'DELETE')).status,409);
  assert.equal((await request(api + '/history/delete-many',{logIds:['multi-output']})).status,409);
  await access(path.join(library,'b.png'));
  assert.equal((await request(api + '/history/consumer',{},'DELETE')).status,200);
  data = (await request(api + '/production')).body;
  const otherProject = (await request('/api/projects',{name:'Cross-project reference fixture'})).body.project;
  const otherApi = `/api/projects/${otherProject.id}`;
  await request(otherApi + '/history/external-consumer',{log:makeLog('external-consumer',[],{sourceMediaUrls:[reference.url,urlB]})},'PUT');
  assert.equal((await remove([reference.id])).status,409,'References in another project must retain the file');
  assert.equal((await request(api + '/history',{},'DELETE')).status,409,'Project clearing must honor cross-project references');
  await request(otherApi + '/history/external-consumer',{},'DELETE');

  const wav = Buffer.alloc(60);
  wav.write('RIFF'); wav.writeUInt32LE(52,4); wav.write('WAVE',8); wav.write('fmt ',12); wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(16,40);
  const audioResponse = await fetch(base + otherApi + '/assets/import',{method:'POST',headers:{'Content-Type':'audio/wav','X-Library-Revision':'0','X-File-Name':'voice.wav'},body:wav});
  assert.equal(audioResponse.status,200); assert.equal((await audioResponse.json()).assets[0].kind,'audio');
  try {
    await access('/opt/homebrew/bin/ffmpeg');
    const video = path.join(directory,'fixture.mp4');
    await run('/opt/homebrew/bin/ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=purple:s=160x90:d=0.5','-pix_fmt','yuv420p','-y',video]);
    // A success record can be visible before the last MP4 bytes are on disk.
    // Re-reading the production catalog should fill in duration in place.
    const lateProject=(await request('/api/projects',{name:'Late take metadata'})).body.project;
    const lateApi='/api/projects/'+lateProject.id;
    const requestId='shoot-wait-for-file',snapshotId='snap-'+requestId,now=new Date().toISOString();
    const pending={brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],
      sequence:{clips:[],audio:[],ratio:'16:9',resolution:'720p',fps:24,binAssetIds:[]},
      shootingTakes:{migrated:true,snapshots:[{snapshotId,requestId,sequenceId:'main',projectId:lateProject.id,
        directionText:'Late take',compiledPrompt:'Fixture',target:'V1',fps:24,anchorFrame:12,requestRange:[12,24],
        modelId:'fixture',provider:'fixture',endpoint:'fixture',compilerVersion:'shooting-v1',manifest:[],
        createdAt:now,estimatedCredits:null,autoPlace:true}],jobs:[{snapshotId,requestId,status:'pending',
        outputAssetIds:[],insertedClipIds:[],binAdded:false,updatedAt:now}]}};
    const initial=await catalog(lateApi);
    assert.equal((await request(lateApi+'/studio',{revision:initial.revision,studio:pending},'PUT')).status,200);
    const resultFile=path.join(directory,'data','projects',lateProject.id,'library','delayed.mp4');
    await writeFile(resultFile,(await readFile(video)).subarray(0,20));
    await writeLog(lateApi,makeLog(requestId,['/projects/'+lateProject.id+'/library/delayed.mp4'],{type:'video'}));
    const early=await catalog(lateApi);
    assert.equal(early.assets.length,1);
    assert(!early.assets[0].metadata.duration);
    const sharedTake=async()=>(await masters()).find(a=>a.originProjectId===lateProject.id);
    assert(!await sharedTake(),'Incomplete bytes must not be linked as the immutable shared copy');
    await cp(video,resultFile);
    const afterWrite=await request(lateApi+'/production');
    assert.equal(afterWrite.status,200,afterWrite.body.error);
    const complete=afterWrite.body;
    assert.equal(complete.assets.length,1);
    assert.equal(complete.assets[0].id,early.assets[0].id);
    assert(complete.assets[0].metadata.duration>=.5);
    const master=await sharedTake();
    assert.equal(master?.originAssetId,complete.assets[0].id);
    assert.equal(master?.metadata?.bytes,(await readFile(video)).length);
    assert.equal((await catalog(lateApi)).revision,complete.revision,'A completed probe must not keep writing new revisions');
    console.log('Delayed MP4 delivery recovered the same asset and stable revision.');
    const revision = (await request(otherApi + '/production')).body.revision;
    const videoResponse = await fetch(base + otherApi + '/assets/import',{method:'POST',headers:{'Content-Type':'video/mp4','X-Library-Revision':String(revision),'X-File-Name':'clip.mp4'},body:await readFile(video)});
    assert.equal(videoResponse.status,200);
    assert.equal((await videoResponse.json()).assets[0].kind,'video');
  } catch (error) {if(error.code !== 'ENOENT') throw error; console.log('Synthetic video import skipped: ffmpeg unavailable.');}

  const archiveResponse = await fetch(base + api + '/export');
  assert.equal(archiveResponse.status,200);
  const archive = path.join(directory,'backup.zip');
  await writeFile(archive,Buffer.from(await archiveResponse.arrayBuffer()));
  const listing = (await run('unzip',['-Z1',archive])).stdout;
  assert.match(listing,/layers\.json/);
  assert.ok(listing.includes('library/'+layerSource.body.url.split('/').at(-1)));
  assert.deepEqual(JSON.parse((await run('unzip',['-p',archive,'layers.json'])).stdout),layerState);
  assert.match(listing,/production.json/); assert.match(listing,/history.json/);
  assert.ok(listing.includes(reference.url.split('/').pop())); assert.match(listing,/library\/b.png/);
  const selection = await fetch(base + api + '/assets/export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({assetIds:[reference.id,secondId]})});
  assert.equal(selection.status,200);
  const selectionZip = path.join(directory,'selection.zip');
  await writeFile(selectionZip,Buffer.from(await selection.arrayBuffer()));
  assert.match((await run('unzip',['-Z1',selectionZip])).stdout,/assets.json/);
  assert.equal((await request(api + '/history',{},'DELETE')).status,200);
  data = (await request(api + '/production')).body;
  assert.equal(data.assets.length,1,'Clear generation history retains imported assets');
  assert.equal(data.assets[0].id,reference.id);
  assert.equal((await remove([reference.id])).status,200);
  await assert.rejects(access(path.join(library,reference.url.split('/').pop())));

  const storyboard=(await importMedia(png,'image/png',(await request(api+'/production')).body.revision,'Storyboard.png')).body.assets[0];
  data=(await request(api+'/production')).body;
  const studio={brief:'Fixture short film',look:'Natural light',defaultReferenceAssetIds:[],scenes:[{id:'scene-a',title:'Arrival',notes:''},{id:'scene-b',title:'Encounter',notes:''}],shots:Array.from({length:8},(_,i)=>({id:`shot-${i}`,sceneId:i<4?'scene-a':'scene-b',title:`Shot ${i+1}`,action:'A traveler walks',camera:'Wide shot',lighting:'Natural',dialogue:'',duration:2,referenceAssetIds:[],storyboardAssetId:i===0?storyboard.id:undefined,approvedAssetId:i===0?storyboard.id:undefined,modelId:'minimax-h3/text-to-video',category:'text-to-video',settings:{duration:6,resolution:'768P'}})),sequence:{clips:[],audio:[],ratio:'16:9',resolution:'720p',fps:24}};
  const studioSave=()=>request(api+'/studio',{revision:data.revision,studio},'PUT');
  const saved=await studioSave();assert.equal(saved.status,200);data=saved.body;
  assert.equal((await request(api+'/studio',{revision:0,studio},'PUT')).status,409);
  assert.equal((await request(api+'/studio',{revision:data.revision,studio:{...studio,shots:[{...studio.shots[0],sceneId:'missing'}]}},'PUT')).status,400);
  assert.equal((await remove([storyboard.id])).status,409,'Storyboard and approval protect media');
  await stop();await start();data=(await request(api+'/production')).body;assert.equal(data.studio.shots.length,8);assert.equal(data.studio.shots[0].approvedAssetId,storyboard.id);
  const lateLog=makeLog('late-take',[storyboard.url],{productionShotId:'shot-0'});
  await request(api+'/history/late-take',{log:lateLog},'PUT');data=(await request(api+'/production')).body;
  assert.equal(data.studio.shots[0].approvedAssetId,storyboard.id,'New take never replaces approval');
  studio.shots[0].approvedAssetId=data.assets.find(a=>a.generationLogId==='late-take').id;
  data=(await studioSave()).body;
  assert.equal((await request(api+'/history/late-take',{},'DELETE')).status,409,'Legacy single deletion protects approved generated takes');
  assert.equal((await request(api+'/history/delete-many',{logIds:['late-take']})).status,409,'Legacy bulk deletion protects approved takes');
  assert.equal((await request(api+'/history',{},'DELETE')).status,409,'Clear history protects approved takes');
  studio.shots[0].approvedAssetId=storyboard.id;data=(await studioSave()).body;
  const guideId=data.assets.find(a=>a.generationLogId==='late-take').id;
  studio.sequence.shooting={version:1,fps:24,durationFrames:7200,tracks:[{
    id:'actor',label:'Character',role:'Character',color:'#2dd4bf',mute:false,solo:false,locked:true,
    regions:[{id:'guide',kind:'media',assetIds:[guideId],usage:'reference',sourceIn:0,inFrame:0,outFrame:7200}]
  }]};
  const priorRevision=data.revision;
  const guideSave=await studioSave();assert.equal(guideSave.status,200);data=guideSave.body;
  assert.equal((await remove([guideId])).status,409,'Reference track protects its asset');
  const snapshots=Array.from({length:124},(_,i)=>({
    snapshotId:'take-'+i,requestId:'request-'+i,projectId:'project',sequenceId:'main',shotId:'one-shot',
    target:'Storyboard',fps:24,anchorFrame:0,requestRange:[0,120],compiledPrompt:'Frame '+i,directionText:'Frame '+i,
    manifest:[{assetId:guideId}],bundle:{plan:studio.sequence.shooting,director:{},compiled:'Frame '+i,ratio:'16:9',parameters:{}},
  }));
  studio.shootingTakes={migrated:true,snapshots,jobs:snapshots.map(({snapshotId,requestId})=>({
    snapshotId,requestId,status:'ready',outputAssetIds:[storyboard.id],insertedClipIds:[],
  }))};
  const takesSave=await studioSave();assert.equal(takesSave.status,200);data=takesSave.body;
  await stop();await start();data=(await request(api+'/production')).body;
  assert.deepEqual(data.studio.sequence.shooting,studio.sequence.shooting);
  assert.deepEqual(data.studio.shootingTakes,studio.shootingTakes,'All 124 takes survive a server restart');
  const prior=JSON.parse(await readFile(path.join(path.dirname(libraryFile),'production.before-shooting.json'),'utf8'));
  assert.equal(prior.revision,priorRevision);
  assert.equal(prior.studio.sequence.shooting,undefined);
  const exportedBackup=await fetch(base+api+'/export');assert.equal(exportedBackup.status,200);
  const backupFile=path.join(directory,'studio-backup.zip');await writeFile(backupFile,Buffer.from(await exportedBackup.arrayBuffer()));
  assert.match((await run('unzip',['-p',backupFile,'production.json'])).stdout,/shot-7/);

  assert.deepEqual(JSON.parse((await run('unzip',['-p',backupFile,'production.json'])).stdout).studio.sequence.shooting,studio.sequence.shooting);
  assert.deepEqual(JSON.parse((await run('unzip',['-p',backupFile,'production.json'])).stdout).studio.shootingTakes,studio.shootingTakes);
  delete studio.sequence.shooting;
  data=(await studioSave()).body;
  assert.equal((await request(api+'/history/late-take',{},'DELETE')).status,409,'Frozen bundles protect media after removing live tracks');
  assert.equal((await request(api+'/history',{},'DELETE')).status,409,'Clearing history protects frozen references');
  delete studio.shootingTakes;
  data=(await studioSave()).body;
  try {
    await access('/opt/homebrew/bin/ffmpeg');
    const videoFile=path.join(directory,'render-fixture.mp4');const blueFile=path.join(directory,'blue-fixture.mp4');const audioFile=path.join(directory,'voice-fixture.wav');
    await run('/opt/homebrew/bin/ffmpeg',['-y','-v','error','-f','lavfi','-i','color=red:s=160x90:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-c:a','aac','-shortest',videoFile]);
    await run('/opt/homebrew/bin/ffmpeg',['-y','-v','error','-f','lavfi','-i','sine=frequency=880:duration=2',audioFile]);
    await run('/opt/homebrew/bin/ffmpeg',['-y','-v','error','-f','lavfi','-i','color=blue:s=160x90:d=2','-c:v','libx264',blueFile]);
    data=(await importMedia(await readFile(videoFile),'video/mp4',data.revision,'Red take.mp4')).body;const video=data.assets[0];
    data=(await importMedia(await readFile(audioFile),'audio/wav',data.revision,'Narration.wav')).body;const audio=data.assets[0];
    data=(await importMedia(await readFile(blueFile),'video/mp4',data.revision,'Blue take.mp4')).body;const blue=data.assets[0];
    studio.sequence.clips=[{id:'clip1',assetId:video.id,start:0,end:1,volume:0.5,shotId:'shot-0'},{id:'clip2',assetId:blue.id,start:1,end:2,volume:0.5,shotId:'shot-1'}];
    studio.sequence.audio=[{id:'audio1',assetId:audio.id,start:0,end:1,offset:0.5,volume:0.25,muted:false}];
    data=(await studioSave()).body;assert.equal((await remove([video.id])).status,409,'Saved sequence protects source media');
    const savedTimeline=structuredClone(data.studio.sequence);
    {
      const {tsImport}=await import('tsx/esm/api');
      const {applySession,planSession}=await tsImport('../src/models/sessionCommands.ts',import.meta.url);
      const apply=cmd=>studio.sequence=applySession(studio.sequence,planSession(studio.sequence,data.assets,cmd));
      const clipId='clip1';
      apply({op:'bundle.make',clipId});
      apply({op:'prompt.save',clipId,text:'ฟังเสียงกุญแจ'});
      apply({op:'audio.adopt',audioId:'audio1',department:'Dialogue',text:'พรุ่งนี้'});
      const reply=await fetch(base+api+'/sequence/radio-play',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({revision:data.revision,sequence:studio.sequence,from:24000,to:48000,monitor:'dialogue'})});
      assert.equal(reply.status,200);
      const wav=Buffer.from(await reply.arrayBuffer());
      assert.equal(wav.length-wav.indexOf('data')-8,24000*4);
      const imported=await importMedia(wav,'audio/wav',data.revision,'Cue reference.wav');
      assert.equal(imported.status,200);data=imported.body;
      const ref=data.assets[0];
      apply({op:'media.range',clipId,assetId:ref.id,range:{from:24000,to:48000},before:0,after:0});
      apply({op:'bundle.version',clipId});
      apply({op:'media.remove',clipId,id:studio.sequence.clips[0].bundle.draft.media.at(-1).id});
      const pack=JSON.parse(await readFile(new URL('../docs/virtual-production/production-package.example.json',import.meta.url),'utf8'));
      apply({op:'script.import',input:{pack}});
      const audioRef=await importMedia(wav,'audio/wav',data.revision,'Linked script.wav');
      assert.equal(audioRef.status,200); data=audioRef.body;
      const linked=data.assets[0];
      apply({op:'script.relink',refId:pack.assets[0].id,assetId:linked.id});
      apply({op:'script.bind',slot:studio.sequence.session.script.slots[1].id,clipId,direction:true});
      const {planSound}=await tsImport('../src/models/soundPlan.ts',import.meta.url);
      const {voices}= (await request(api+'/sequence/sound-options')).body;
      const voice=voices.find(v=>v.locale==='th_TH')??voices[0];
      let guide;
      if(voice){
        guide=planSound(studio.sequence,data.assets,{mode:'guide',text:voice.locale==='th_TH'?'เสียงฝน':'Rain',voice:voice.name,offset:0,duration:0,department:'Voice'});
        apply({op:'sound.request',request:guide});
      }
      const sessionSave=await studioSave();
      assert.equal(sessionSave.status,200);data=sessionSave.body;
      if(guide){
        const sound=revision=>request(api+'/sequence/sound',{revision,requestId:guide.id});
        assert.notEqual((await sound(data.revision-1)).status,200,'Stale guide request must fail');
        const made=await sound(data.revision);
        assert.equal(made.status,200,made.body.error);data=made.body;
        const output=data.assets.find(a=>a.id==='sound_'+guide.id);
        assert(output?.metadata.duration>0);
        apply({op:'sound.place',id:guide.id,assetId:output.id,department:'Voice',asTake:false});
        const saved=await studioSave();assert.equal(saved.status,200,saved.body.error);data=saved.body;
      }
      assert.equal((await remove([ref.id])).status,409,'A reference only used by a saved bundle version must survive deletion');
      await stop();await start();data=(await request(api+'/production')).body;
      assert.deepEqual(data.studio.sequence,studio.sequence,'Real restart lost the session, package or cue');
      if(guide){
        const kept=data.assets.filter(a=>a.id==='sound_'+guide.id);
        assert.equal(kept.length,1);
        const actual=Buffer.from(await (await fetch(base+kept[0].url)).arrayBuffer());
        assert.equal(actual.subarray(0,4).toString(),'RIFF');
        assert.equal((await remove([kept[0].id])).status,409,'A guide linked to a cue must survive deletion');
        assert.notEqual((await request(api+'/sequence/sound',{revision:data.revision,requestId:guide.id})).status,200,'Repeated guide must not create a duplicate');
        assert.equal((await request(api+'/production')).body.revision,data.revision);
        console.log('HTTP guide verified after restart:',voice.name,actual.length,'bytes, duplicate rejected');
      }
      assert.equal((await remove([linked.id])).status,409,'A media link used only by the script must protect the asset after restart');
      apply({op:'script.import',input:{pack}});
      assert.deepEqual(studio.sequence,data.studio.sequence,'Replaying the same package after restart must be a no-op');
      assert.deepEqual(JSON.parse(await readFile(path.join(path.dirname(libraryFile),'production.before-sessions.json'),'utf8')).studio.sequence,savedTimeline);
      studio.sequence=structuredClone(savedTimeline);
      data=(await studioSave()).body;
      assert.equal((await remove([ref.id,linked.id,...(guide?['sound_'+guide.id]:[])])).status,200);
      data=(await request(api+'/production')).body;
      console.log('Shot sessions: HTTP range WAV, version-only reference, PromptPrim links, guard, restart and pre-session backup passed.');
    }
    await stop();await start();
    data=(await request(api+'/production')).body;
    assert.deepEqual(data.studio.sequence,savedTimeline,'Timeline saved through the autosave API survives server restart');
    const render=await request(api+'/sequence/export',{revision:data.revision});assert.equal(render.status,202);
    let rendered;
    for(let i=0;i<300;i++){rendered=(await request(api+`/sequence/export/${render.body.id}`)).body;if(rendered.status!=='rendering')break;await new Promise(r=>setTimeout(r,100));}
    assert.equal(rendered.status,'completed',JSON.stringify(rendered));assert.equal(rendered.progress,100);
    const output=path.join(directory,'exported.mp4');await writeFile(output,Buffer.from(await (await fetch(base+rendered.url)).arrayBuffer()));
    const probe=JSON.parse((await run('/opt/homebrew/bin/ffprobe',['-v','error','-show_streams','-show_format','-of','json',output])).stdout);
    assert.ok(Math.abs(Number(probe.format.duration)-2)<0.25);assert.equal(probe.streams.find(s=>s.codec_type==='video').width,1280);assert.ok(probe.streams.some(s=>s.codec_type==='audio'));
    const pixel=async at=>(await run('/opt/homebrew/bin/ffmpeg',['-v','error','-ss',String(at),'-i',output,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer'})).stdout;
    const first=await pixel(0.25),second=await pixel(1.25);assert.ok(first[0]>first[2]*2,'First clip is red');assert.ok(second[2]>second[0]*2,'Second clip is blue');
    const rms=async at=>{const {stdout}=await run('/opt/homebrew/bin/ffmpeg',['-v','error','-ss',String(at),'-i',output,'-t','0.15','-vn','-af','bandpass=f=880:t=h:w=80','-ac','1','-ar','48000','-f','f32le','pipe:1'],{encoding:'buffer'});let energy=0;for(let i=0;i+4<=stdout.length;i+=4)energy+=stdout.readFloatLE(i)**2;return Math.sqrt(energy/(stdout.length/4));};
    assert.ok(await rms(0.75)>await rms(0.15)*3,'Voice track begins after configured 0.5 second offset');
    data=(await request(api+'/production')).body;assert.ok(data.assets.some(a=>a.id===rendered.assetId));
    const draftSequence=structuredClone(studio.sequence);draftSequence.clips[0].start=0.25;draftSequence.clips[0].end=0.75;
    const proxy=await request(api+'/sequence/preview',{revision:data.revision,sequence:draftSequence});assert.equal(proxy.status,202);
    let preview;
    for(let i=0;i<300;i++){preview=(await request(api+`/sequence/export/${proxy.body.id}`)).body;if(preview.status!=='rendering')break;await new Promise(r=>setTimeout(r,100));}
    assert.equal(preview.status,'completed',JSON.stringify(preview));assert.equal(preview.assetId,undefined);
    assert.equal(preview.previewDir,undefined,'Never disclose a server filesystem path');
    const proxyFile=path.join(directory,'preview.mp4');await writeFile(proxyFile,Buffer.from(await(await fetch(base+preview.url)).arrayBuffer()));
    const proxyInfo=JSON.parse((await run('/opt/homebrew/bin/ffprobe',['-v','error','-show_streams','-show_format','-of','json',proxyFile])).stdout);
    assert.ok(Math.abs(Number(proxyInfo.format.duration)-1.5)<0.1,'Preview applies unsaved trims');
    assert.equal(proxyInfo.streams.find(s=>s.codec_type==='video').width,640);assert.ok(proxyInfo.streams.some(s=>s.codec_type==='audio'));
    const ranged=await fetch(base+preview.url,{headers:{Range:'bytes=0-63'}});assert.equal(ranged.status,206,'Preview supports browser seeking/range requests');
    assert.equal((await request(api+'/sequence/preview',{revision:data.revision,sequence:draftSequence})).body.id,proxy.body.id,'Reuse identical preview');
    const afterPreview=(await request(api+'/production')).body;
    assert.equal(afterPreview.revision,data.revision,'Preview does not mutate saved project or Library');
    assert.deepEqual(afterPreview.studio.sequence,studio.sequence,'Draft preview never overwrites saved timeline');
    assert.equal((await request(api+'/sequence/preview',{revision:data.revision,sequence:{...draftSequence,clips:[{...draftSequence.clips[0],start:-1}]}})).status,400);
    console.log('Draft preview: frame trims, mixed audio, 640px proxy, HTTP range seek, cache reuse and no catalog mutations passed.');
    const delivery=await fetch(base+api+'/sequence/delivery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:data.revision})});assert.equal(delivery.status,200);
    const deliveryFile=path.join(directory,'delivery.zip');await writeFile(deliveryFile,Buffer.from(await delivery.arrayBuffer()));
    const manifest=JSON.parse((await run('unzip',['-p',deliveryFile,'manifest.json'])).stdout);assert.equal(manifest.files.length,3);assert.equal(manifest.studio.sequence.audio[0].offset,0.5);
    const canceled=await request(api+'/sequence/export',{revision:data.revision});assert.equal(canceled.status,202);
    await request(api+`/sequence/export/${canceled.body.id}/cancel`,{});
    for(let i=0;i<100;i++){const j=(await request(api+`/sequence/export/${canceled.body.id}`)).body;if(j.status!=='rendering'){assert.equal(j.status,'canceled');break;}await new Promise(r=>setTimeout(r,50));}
    ffmpegOverride=path.join(directory,'missing-ffmpeg');await stop();await start();
    const restoredPreview=await request(api+'/sequence/preview',{revision:data.revision,sequence:draftSequence});
    assert.equal(restoredPreview.status,200,'Unchanged preview is restored after a real server restart without FFmpeg');
    assert.equal(restoredPreview.body.status,'completed');
    assert.deepEqual(Buffer.from(await(await fetch(base+restoredPreview.body.url)).arrayBuffer()),await readFile(proxyFile),'Restored media is byte-identical to the original preview');
    const missing=await request(api+'/sequence/export',{revision:data.revision});assert.equal(missing.status,202);
    for(let i=0;i<100;i++){const j=(await request(api+`/sequence/export/${missing.body.id}`)).body;if(j.status!=='rendering'){assert.equal(j.status,'failed');assert.match(j.error,/unavailable/);break;}await new Promise(r=>setTimeout(r,50));}
    assert.equal((await request(api+'/production')).body.assets.length,data.assets.length,'No partial output after failed render');
    ffmpegOverride=undefined;await stop();await start();assert.equal((await request(api+`/sequence/export/${missing.body.id}`)).status,404,'Render tracking explicitly does not survive restart');
    for(const [profile,extension,videoCodec,audioCodec] of [['high','mp4','h264','aac'],['prores-lt','mov','prores','pcm_s24le']]){
      const {revision}=(await request(api+'/production')).body;
      const start=await request(api+'/sequence/export',{revision,profile});assert.equal(start.status,202);
      let outputJob;
      for(let i=0;i<300;i++){outputJob=(await request(api+`/sequence/export/${start.body.id}`)).body;if(outputJob.status!=='rendering')break;await new Promise(r=>setTimeout(r,100));}
      assert.equal(outputJob.status,'completed',JSON.stringify(outputJob));
      assert.ok(outputJob.url.endsWith('.'+extension));
      const file=path.join(directory,`quality-${profile}.${extension}`);
      const media=await fetch(base+outputJob.url);assert.equal(media.status,200);
      await writeFile(file,Buffer.from(await media.arrayBuffer()));
      const {stdout}=await run('/opt/homebrew/bin/ffprobe',['-v','error','-show_entries','stream=codec_name,profile','-of','json',file]);
      const streams=JSON.parse(stdout).streams;
      assert.ok(streams.some(s=>s.codec_name===videoCodec&&(profile!=='prores-lt'||s.profile==='LT')));
      assert.ok(streams.some(s=>s.codec_name===audioCodec));
    }
    console.log('Studio: standard MP4, high quality MP4 and ProRes LT render checks passed.');
  }catch(e){if(e.code==='ENOENT')console.log('Studio render skipped: FFmpeg unavailable');else throw e;}

  const before = await readFile(libraryFile,'utf8');
  await writeFile(libraryFile,'{broken');
  assert.equal((await request(api + '/production')).status,500);
  assert.equal((await request(api + '/history',{},'DELETE')).status,500);
  assert.equal(await readFile(libraryFile,'utf8'),'{broken','Corrupt metadata must never be replaced with an empty library');
  await writeFile(libraryFile,before);
  assert.equal((await request(api + '/production')).status,200);
  if (process.argv.includes('--preview')) {
    data = (await importMedia(png,'image/png',(await request(api + '/production')).body.revision,'Hero reference.png')).body;
    console.log(`Preview fixture: ${base} (project ${project.id}); upload fixture: ${path.join(library,data.assets[0].url.split('/').pop())}; Ctrl-C to stop.`);
    await new Promise(resolve => process.once('SIGINT',resolve));
  }
  console.log('Production library: import validation, migration, independent outputs, optimistic conflicts, restart, references, deletion and ZIP backups passed (isolated fixtures; no paid calls).');
} finally {await stop(); await rm(directory,{recursive:true,force:true});}
