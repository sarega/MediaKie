// The portable review lives in a fresh private Studio server and is exported
// through the same API as Projects > Export. Never point this at a user's app.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomInt} from 'node:crypto';
import {once} from 'node:events';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import {emptyStudio,type ProductionLibrary} from '../../src/models/assets';
import {validateStudio} from '../../src/models/production';
import {timelineTotalDuration} from '../../src/models/sequence';
import {withModels} from './sample';
import {fromCamera,sha256} from './shot';
import {checkMesh} from './geometry';
import {checkFilm} from './media';

export async function privateStudio<T>(dist:string,work:(host:string,cookie:string)=>Promise<T>) {
  const scratch=await mkdtemp(join(tmpdir(),'island-run-'));
  const port=randomInt(37000,51000);
  const host='http://127.0.0.1:'+port;
  try {
    await cp(dist,join(scratch,'dist'),{recursive:true});
    await cp(join(dist,'server.cjs'),join(scratch,'server.cjs'));
    const server=spawn(process.execPath,[join(scratch,'server.cjs')],{
      cwd:scratch,env:{PATH:'/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
        NODE_PATH:resolve('node_modules'),PORT:String(port),HOST:'127.0.0.1',HOME:scratch,TMPDIR:scratch,
        MEDIAKIE_DESKTOP:'1',NODE_ENV:'production'},stdio:['pipe','pipe','pipe']
    });
    const exit=once(server,'exit');
    try {
      const nonce=await new Promise<string>((ok,fail)=>{
        const timeout=setTimeout(()=>fail(Error('Studio startup timed out.')),15000);
        let stdout='';
        server.stdout.on('data',b=>{
          stdout=(stdout+b).slice(-1024);
          const id=stdout.match(/MK_READY ([a-f0-9]{64})/)?.[1];
          if(id){clearTimeout(timeout);ok(id);}
        });
        server.stderr.resume();
        server.once('exit',()=>{clearTimeout(timeout);fail(Error('Studio stopped before launch.'));});
      });
      const start=await fetch(host+'/launch/'+nonce,{redirect:'manual'});
      assert.equal(start.status,303);
      const cookie=start.headers.get('set-cookie')!.split(';')[0];
      assert.ok(/^mk_desktop=[a-f0-9]{64}$/.test(cookie),'Missing Studio session.');
      return await work(host,cookie);
    } finally {
      server.stdin.end();
      await Promise.race([exit,wait(5000,undefined,{ref:false})]);
      if(server.exitCode===null && server.signalCode===null){server.kill();await exit;}
    }
  } finally {await rm(scratch,{recursive:true,force:true});}
}

export async function assemble(dir:string,host:string,cookie:string,previsOnly=false) {
  const http=async(path:string,method='GET',data?:any,type='application/json',name?:string,revision?:number)=>{
    const response=await fetch(host+path,{method,redirect:'error',
      headers:{cookie,'Content-Type':type,...(name?{'x-library-revision':String(revision),'x-file-name':encodeURIComponent(name),
        'x-asset-tags':encodeURIComponent(JSON.stringify(['Bloodshot','Island Run',name.includes('Final')?'Final':'Previs']))}:{})},
      body:data===undefined?undefined:type==='application/json'?JSON.stringify(data):data});
    if(!response.ok)throw Error(method+' '+path+' '+response.status+' '+(await response.text()).slice(0,330));
    return response;
  };
  const file=(name:string)=>readFile(join(dir,name));
  const scene=fromCamera(JSON.parse((await file('Island-Run.previs.json')).toString()));
  const build=JSON.parse((await file('Build.json')).toString());
  const digest=sha256(await file('Island-Run.blood'));
  assert.equal(build.sourceHash,digest);
  const title='Island Run · Bloodshot';
  const {project}=await (await http('/api/projects','POST',{name:title})).json();
  const path='/api/projects/'+project.id;
  const urls:string[]=[];
  for(const [i,name] of ['Lead.glb','Chaser.glb'].entries()){
    const bytes=await file(name);
    const metadata=await checkMesh(bytes);
    assert.equal(metadata.sha256,build.glb[i].sha256);
    const response=await http(path+'/generation-reference','POST',bytes,'model/gltf-binary');
    urls.push((await response.json()).url);
  }
  const clips=[];
  const hashes:string[]=[];
  const end=scene.shots[0].frameCount/scene.fps;
  const files=['Island-Run-Previs-540p.mp4',...(!previsOnly?['Island-Run-Final-1080p.mp4']:[])];
  let revision=(await (await http(path+'/production')).json()).revision;
  for(const [i,name] of files.entries()){
    const info=await checkFilm(join(dir,name),i===0?'Previs':'Final',build.frames);
    const data=await file(name);
    assert.equal(sha256(data),info.sha256);
    const lib:ProductionLibrary=await (await http(path+'/assets/import','POST',data,'video/mp4',name,revision)).json();
    revision=lib.revision;
    const asset=lib.assets.find(a=>a.contentDigest===sha256(data));
    assert.ok(asset);
    hashes.push(sha256(data));
    clips.push({id:'island-'+i,assetId:asset.id,start:0,end,volume:1});
  }
  const studio=emptyStudio();
  studio.brief=scene.idea+' · '+build.note+' · Camera width +12%';
  studio.look='Island Run · Bloodshot '+build.engine.version+' · '+digest.slice(0,12)+
    ' · V1 Previs · V2 Final · Hide V2 to view the guide.';
  studio.sequence={...studio.sequence,resolution:'1080p',clips:[clips[0]],
    overlays:clips[1]?[{...clips[1],track:0,offset:0}]:[],overlayTrackCount:1,
    shooting:{version:1,fps:scene.fps,durationFrames:build.frames,
      defaults:{lensMm:35,lighting:'Daylight over a tropical bay'},
      tracks:[{id:'coast-motion',label:'Island Run · Previs',role:'Motion',color:'#2dd4bf',
        mute:false,solo:false,locked:false,regions:[{id:'previs-guide',inFrame:0,outFrame:build.frames,
          kind:'media',assetIds:[clips[0].assetId],sourceIn:0,sourceDuration:end,usage:'reference'}]}]},
    trackStates:{V1:{label:'Previs 540p'},V2:{label:'Final 1080p'}},
    markers:[{id:'island-bank',time:end/2,label:'Bank'}]};
  const detailed=withModels(scene,urls);
  studio.workshop={version:1,activeId:detailed.id,scenes:[scene,detailed]};
  const current:ProductionLibrary=await (await http(path+'/production')).json();
  validateStudio(studio,current.assets);
  await http(path+'/studio','PUT',{studio,revision:current.revision});
  const zip=Buffer.from(await (await http(path+'/export')).arrayBuffer());
  const report=await (await http('/api/project-archives/inspect','POST',zip,'application/zip')).json();
  assert.deepEqual(report.missingMedia,[]);
  assert.deepEqual(report.warnings,[]);
  const restored=await (await http('/api/project-archives/import?mode=new','POST',zip,'application/zip')).json();
  const id=restored.project.id;
  assert.notEqual(id,project.id);
  const copy:ProductionLibrary=await (await http('/api/projects/'+id+'/production')).json();
  validateStudio(copy.studio,copy.assets);
  assert.equal(timelineTotalDuration(copy.studio!.sequence),end);
  assert.deepEqual(copy.studio!.sequence,studio.sequence);
  assert.equal(copy.studio!.workshop!.scenes.length,2);
  const [base,detailedCopy]=copy.studio!.workshop!.scenes;
  assert.deepEqual(base.shots,detailedCopy.shots);
  for(const [i,url] of detailedCopy.extras.map(p=>p.modelUrl!).entries()){
    assert.ok(url.startsWith('/projects/'+id+'/library/'));
    assert.equal(sha256(new Uint8Array(await (await http(url)).arrayBuffer())),build.glb[i].sha256);
    assert.deepEqual(detailedCopy.extras[i].motion,base.extras[i].motion);
    assert.deepEqual(detailedCopy.extras[i].control,base.extras[i].control);
  }
  for(const [i,clip] of clips.entries()){
    const url=copy.assets.find(a=>a.id===clip.assetId)!.url;
    assert.ok(url.startsWith('/projects/'+id+'/library/'));
    assert.equal(sha256(new Uint8Array(await (await http(url)).arrayBuffer())),hashes[i]);
  }
  if(!previsOnly)await writeFile(join(dir,'Island-Run.kaiproject.zip'),zip,{flag:'wx'});
  console.log('Studio export and import verified', {bytes:zip.length,media:files.length,seconds:end,sceneCount:2});
  return id as string;
}
