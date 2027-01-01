import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile,readFile,rename,symlink,readdir,realpath} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

// Independent desktop session on disposable storage. Stand in for the native
// picker by creating single-use grants in that session's private directory.
export async function checkLinks(temp,png){
  const home=path.join(temp,'desktop');
  const grants=path.join(home,'.pool-grants');
  await mkdir(grants,{recursive:true});
  const probe=createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port=probe.address().port;
  probe.close();
  await once(probe,'close');
  const base='http://127.0.0.1:'+port;
  const server=spawn(process.execPath,[path.join(temp,'server.cjs')],{cwd:home,env:{
    NODE_ENV:'production',PATH:process.env.PATH,HOME:home,TMPDIR:home,PORT:String(port),MEDIAKIE_DESKTOP:'1'
  }});
  try{
    const token=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Desktop session failed to start')),15000);
      server.stdout.on('data',chunk=>{
        const ready=/MK_READY ([a-f0-9]+)/.exec(chunk.toString());
        if(ready){clearTimeout(timer);resolve(ready[1]);}
      });
      server.stderr.on('data',chunk=>process.stderr.write(chunk));
      server.once('exit',()=>{clearTimeout(timer);reject(Error('Desktop session exited'));});
    });
    const launch=await fetch(base+'/launch/'+token,{redirect:'manual'});
    assert.equal(launch.status,303);
    const cookie=launch.headers.get('set-cookie').split(';')[0];
    const request=(url,headers={},options={})=>fetch(base+url,{headers:{cookie,...headers},...options});
    const json=async(url,body,status=200)=>{
      const response=await request(url,{'Content-Type':'application/json'},body?{method:'POST',body:JSON.stringify(body)}:{});
      const raw=await response.text();
      assert.equal(response.status,status,url+' '+raw.slice(0,100));
      assert(!raw.includes(temp)&&!raw.includes(await realpath(home)),'Private directory leaked');
      return JSON.parse(raw);
    };
    const project=(await json('/api/projects',{name:'SSD · เทก'})).project.id;
    const api='/api/projects/'+project,links=api+'/pool/links';
    let revision=(await json(api+'/production')).revision;
    const post=async(action,payload={},status=200)=>{
      const next=await json(links,{revision,action,...payload},status);
      if(status===200)revision=next.revision;
      return next;
    };
    const grant=async(dir,purpose='link')=>{
      const ticket=randomUUID().replaceAll('-','');
      const receipt=purpose==='import'?{paths:dir,purpose}:{path:dir,purpose};
      await writeFile(path.join(grants,ticket),JSON.stringify(receipt),{flag:'wx',mode:0o600});
      return ticket;
    };
    const volume=path.join(temp,'เทก 01'),offline=path.join(temp,'SSD B'),wrong=path.join(temp,'wrong');
    for(const dir of [volume,wrong]){
      await mkdir(path.join(dir,'b','empty'),{recursive:true});
      await writeFile(path.join(dir,'a.png'),dir===wrong?Buffer.concat([png,Buffer.from('wrong')]):png);
      await writeFile(path.join(dir,'b','a.png'),png);
      await writeFile(path.join(dir,'bad.jpg'),'not media');
      await writeFile(path.join(dir,'.hidden.png'),png);
      await symlink(path.join(dir,'a.png'),path.join(dir,'symlink.png'));
    }
    const finderProject=(await json('/api/projects',{name:'Finder'})).project.id;
    const target='/api/projects/'+finderProject+'/pool';
    const loose=path.join(temp,'นำเข้า.png');
    await writeFile(loose,png);
    await writeFile(loose+'.json',JSON.stringify({format:'mediakie-media',version:1,sha256:createHash('sha256').update(png).digest('hex'),
      name:'Sunday',role:'other',tags:['Day 1'],createdAt:new Date().toISOString(),prompt:{original:'กลางทะเล'}}));
    const selection=await grant([volume,loose,loose+'.json',loose,path.join(home,'data')],'import');
    await json(target+'/finder',{paths:[volume]},403);
    await json(target+'/finder',{ticket:await grant(volume,'link')},403);
    const scan=await json(target+'/finder',{ticket:selection});
    await json(target+'/finder',{ticket:selection},403);
    assert.equal(scan.files.length,4);
    assert.equal(scan.folders.length,3);
    assert.equal(scan.unreadable.length,2);
    const entry=scan.files.find(row=>row.file.name==='นำเข้า.png');
    assert.ok(entry.companion&&entry.file.native);
    const choose={ticket:entry.file.native};
    await json(api+'/pool/finder-stage',choose,409);
    const staged=await json(target+'/finder-stage',choose);
    const bad=scan.files.find(row=>row.file.name==='bad.jpg');
    await json(target+'/finder-stage',{ticket:bad.file.native},422);
    await json(target+'/import',{items:[{token:staged.token,path:['Native']}],folders:scan.folders,
      revision:(await json('/api/projects/'+finderProject+'/production')).revision});
    const copied=(await json('/api/projects/'+finderProject+'/production')).assets[0];
    assert.equal(copied.generationPrompt.original,'กลางทะเล');
    assert.equal(copied.name,'Sunday');
    assert.deepEqual(await readFile(loose),png);
    await writeFile(loose,Buffer.from('changed after review'));
    await json(target+'/finder-stage',choose,422);
    await json(target+'/finder-release',{tickets:scan.files.map(row=>row.file.native)});
    await json(target+'/finder-stage',choose,409);
    console.log('PASS Finder grants, mixed sources, nested empty folders, sidecars, symlink rejection, wrong project, replacement and release.');
    await post('link',{path:volume},403);
    await post('link',{ticket:await grant(path.join(home,'data'))},403);
    await post('link',{ticket:await grant(volume,'export')},403);
    const ticket=await grant(volume);
    const {link}=await post('link',{ticket});
    await post('link',{ticket},403);
    await post('link',{ticket:await grant(volume)},409);
    const linkId=link.id,report=()=>json(links+'/'+linkId);
    let view=await report();
    assert.equal(view.skipped,2);
    assert.equal(view.clips.length,2);
    assert.equal(view.folders.length,2);
    assert.equal((await json(api+'/production')).assets.length,0);
    const [clip]=view.clips;
    const media=await request(clip.url,{Range:'bytes=0-7'});
    assert.equal(media.status,206);
    assert.deepEqual(Buffer.from(await media.arrayBuffer()),png.subarray(0,8));
    const poster=await request(clip.url+'&pool=192');
    assert.equal(poster.status,200);
    await poster.arrayBuffer();
    await post('import',{linkId,clipIds:[clip.id],revision:revision-1},409);
    const single=await post('import',{linkId,clipIds:[clip.id]});
    assert.equal(single.imported,1);
    assert.equal((await post('import',{linkId,clipIds:[clip.id]})).skipped,1);
    const archive=await json(api+'/archive',{});
    await rename(volume,offline);
    assert.equal((await report()).offline,true);
    await json(clip.url,undefined,409);
    await post('import',{linkId,clipIds:[clip.id]},409);
    await json(api+'/archive',{},400);
    await json('/api/project-archives/'+archive.file+'/remove-original',{projectId:project},400);
    const restored=await json('/api/project-archives/'+archive.file+'/restore',{});
    const copy=await json('/api/projects/'+restored.project.id+'/production');
    assert.equal(copy.linkedFolders,undefined);
    assert.equal(copy.assets.length,2);
    assert(copy.bins.some(b=>b.name==='empty'));
    for(const asset of copy.assets)assert.deepEqual(Buffer.from(await (await request(asset.url)).arrayBuffer()),png);
    await post('relink',{linkId,ticket:await grant(wrong,'relink')},409);
    await post('relink',{linkId,ticket:await grant(offline,'relink')});
    view=await report();
    assert.equal(view.clips[0].id,clip.id);
    await json(clip.url,undefined,409);
    const extra=path.join(offline,'new.png');
    await writeFile(extra,png);
    execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=160x90:d=1',
      '-c:v','libx264','-pix_fmt','yuv420p','-metadata','prompt=เรือใบ Moonlight','-movflags','use_metadata_tags',path.join(offline,'take.mp4')]);
    await post('rescan',{linkId});
    view=await report();
    assert.equal(view.clips.length,4);
    const take=view.clips.find(a=>a.kind==='video');
    assert.equal(take.generationPrompt.original,'เรือใบ Moonlight');
    assert.equal(take.metadata.width,160);
    assert.equal(take.metadata.duration,1);
    await writeFile(extra,Buffer.concat([png,Buffer.from('changed')]));
    await post('rescan',{linkId});
    assert((await report()).clips.some(a=>a.state==='changed'));
    assert.equal((await report()).clips.find(a=>a.id===take.id).generationPrompt.original,'เรือใบ Moonlight');
    await json(api+'/archive',{},400);
    await post('import',{linkId,clipIds:view.clips.map(c=>c.id)},409);
    assert.equal((await json(api+'/production')).assets.length,1);
    await post('disconnect',{linkId});
    await json(links+'/'+linkId,undefined,409);
    assert.deepEqual(await readFile(path.join(offline,'a.png')),png);
    assert.equal((await readdir(path.join(home,'.pool-links'))).length,0);
    const managed=await json(api+'/production');
    const exportDir=path.join(temp,'export');
    await mkdir(exportDir);
    const output=await json(api+'/pool/export-folder',{revision,ticket:await grant(exportDir,'export'),assetIds:managed.assets.map(a=>a.id),
      preserveFolders:true,includePrompt:true,collision:'rename'});
    assert.equal(output.exported,1);
    assert.deepEqual(await readFile(path.join(exportDir,'เทก 01','a.png')),png);
    console.log('PASS desktop grants, links, offline/relink, verified portable restore, read-only sources and folder export.');
  }finally{
    if(server.exitCode===null){server.stdin.end();await once(server,'exit');}
  }
}
