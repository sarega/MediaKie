import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import {popup,driver} from './check-agent-window-ui.mjs';

const ff=(...args)=>execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error',...args],{maxBuffer:16*1024*1024});
const t=id=>'[data-testid="'+id+'"]';
const el=selector=>'document.querySelector('+JSON.stringify(selector)+')';
export {ff,t,el,json,movie};
export async function motionArchive(project){
  // Reopening a timeline can start the editor's background preview. Respect
  // the archive lock while that job finishes and surface every other error.
  const deadline=Date.now()+45000;
  for(;;){
    const response=await fetch(project+'/export');
    if(response.ok)return Buffer.from(await response.arrayBuffer());
    const detail=await response.json();
    if(response.status!==400||detail.error!=='Finish generation and export jobs first'||Date.now()>=deadline)
      throw Error(detail.error);
    await wait(350);
  }
}
async function json(url,body,method=body?'POST':'GET',expected=200){
  const response=await fetch(url,{method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  const text=await response.text();
  assert.equal(response.status,expected,url+' '+text.slice(0,300));
  return JSON.parse(text);
}
async function movie(project,host,dir,revision,name){
  let job=await json(project+'/sequence/export',{revision},'POST',202);
  for(let i=0;i<300&&job.status==='rendering';i++){
    await wait(120);job=await json(project+'/sequence/export/'+job.id);
  }
  assert.equal(job.status,'completed',job.error);
  const file=join(dir,name+'.mp4');
  await writeFile(file,Buffer.from(await (await fetch(host+job.url)).arrayBuffer()));
  return file;
}
export async function prepareMotion(host,dir){
  const project=host+'/api/projects/default';
  const read=()=>json(project+'/production');
  const path=join(dir,'plate.mp4');
  ff('-f','lavfi','-i','color=c=0x23364b:size=640x360:rate=30000/1001','-f','lavfi','-i','sine=frequency=410:sample_rate=48000',
    '-vf','drawgrid=width=80:height=60:thickness=1:color=white@0.10,drawbox=x=310:y=142:w=85:h=100:color=0xaa5941:t=fill',
    '-c:v','libx264','-pix_fmt','yuv420p','-t','2.002','-c:a','aac',path);
  const upload=await fetch(project+'/assets/import',{method:'POST',body:await readFile(path),
    headers:{'Content-Type':'video/mp4','x-file-name':'Plate.mp4','x-library-revision':String((await read()).revision)}});
  assert.ok(upload.ok,await upload.clone().text());
  const {assets,revision}=await upload.json();
  const base={id:'clip-one',assetId:assets[0].id,start:0,end:1.001,volume:1,muted:false};
  const sequence={fps:29.97,ratio:'16:9',resolution:'720p',audio:[],clips:[base,{...base,id:'clip-two',start:1.001,end:2.002}]};
  const first=await json(project+'/studio',{revision,studio:{brief:'private story',look:'',scenes:[],shots:[],defaultReferenceAssetIds:[],sequence}},'PUT');
  const original=await movie(project,host,dir,first.revision,'before');
  return {host,project,dir,read,sequence,original};
}

export async function checkMotionWebKit(host,dir){
  assert.equal(process.platform,'darwin');
  const probe=join(dir,'motion-webkit');
  const exec=promisify(execFile);
  await exec('xcrun',['clang','-fobjc-arc','-framework','Cocoa','-framework','WebKit',
    'scripts/desktop/check-library-keys.m','-o',probe]);
  const project=host+'/api/projects/default';
  const {studio,revision}=await json(project+'/production');
  const orbit=JSON.parse(await readFile('docs/virtual-production/v3/Orbit.previs.json','utf8')).scene;
  const workshop={version:1,activeId:orbit.id,scenes:[orbit]};
  const promptAssets=[{id:'thai',active:'v1',role:'Source',revisions:[{id:'v1',text:'ม้วนฟิล์มซ้าย'}]}];
  await json(project+'/studio',{revision,studio:{...studio,workshop,promptAssets}},'PUT');
  const source=process.argv.includes('--source');
  const run=async()=>{
    const result=exec(probe,[source?'scripts/desktop/check-motion-source.js':'scripts/desktop/check-motion.js'],{timeout:145000});
    result.child.stdin.end(host+'/#workspace=Video%20Editor');
    const {stdout}=await result.catch(e=>{throw Error([e.stdout||e.message,e.stderr?.slice(-900)].join('\n'));});
    assert.match(stdout,/^PASS/);
    console.log(stdout.trim());
  };
  await run();
  if(source){
    await run();
    const lib=await json(project+'/production');
    const asset=lib.assets.find(a=>a.id===lib.studio.sequence.overlays[0].assetId);
    const file=join(dir,'h1.mov');
    await writeFile(file,Buffer.from(await (await fetch(host+asset.url)).arrayBuffer()));
    const stream=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',file])).streams[0];
    assert.equal(stream.nb_frames,'30');assert.equal(stream.avg_frame_rate,'30000/1001');
    assert.equal(stream.width,1280);assert.equal(stream.height,720);
    assert.equal(stream.codec_name,'prores');assert.match(stream.pix_fmt,/^yuva444/);
    const sample=n=>ff('-i',file,'-vf','select=eq(n\\,'+n+'),scale=320:180,format=rgba','-frames:v','1','-f','rawvideo','-');
    const mid=sample(14);
    assert.deepEqual(mid,sample(14));
    assert.notDeepEqual(mid,sample(26));
    assert.ok(mid.some((b,i)=>i%4===3&&b>100)&&mid.some((b,i)=>i%4===3&&!b));
    console.log('PASS 1280x720, 30 frames at 30000/1001, decoded alpha MOV, distinct intro/outro pixels.');
  }
}

async function checkAborts({project,dir,read}){
  const before=await read();
  const prefix=project+'/motion';
  const cue={...before.studio.sequence.overlays[0].motionSource.cues[0],start:0,duration:1};
  const body={revision:before.revision,sequenceId:'main',target:{edit:false,clipId:'clip-one',offsetFrame:29},cues:[cue]};
  const open=async()=>prefix+'/'+(await json(prefix,body)).token;
  await json(prefix,{...body,sequenceId:'other'},'POST',409);
  await json(prefix,{...body,target:{...body.target,clipId:'deleted'}},'POST',422);
  await json(prefix,{...body,cues:[{...cue,path:'ignored'}]},'POST',422);
  const image=ff('-f','lavfi','-i','color=c=red@0.6:size=1280x720,format=rgba','-frames:v','1','-c:v','png','-f','image2pipe','-');
  const header=Buffer.alloc(4);header.writeUInt32BE(image.length);
  const packet=Buffer.concat([header,image]);
  const send=(url,buffer,index=0)=>fetch(url+'/frames/'+index,{
    method:'POST',headers:{'content-type':'application/octet-stream'},body:buffer,
  });
  const badSize=Buffer.from(packet);badSize.writeUInt32BE(100000,20);
  for(const bad of [packet.subarray(0,8),badSize,Buffer.concat([packet,packet])]){
    const url=await open();
    assert.equal((await send(url,bad)).status,400);
    await json(url+'/apply',{},'POST',404);
  }
  assert.equal((await send(await open(),packet,1)).status,409);
  const cancelled=await open();
  assert.equal((await send(cancelled,packet)).status,200);
  await json(cancelled,{},'DELETE');
  await json(cancelled+'/encode',{},'POST',404);
  assert.deepEqual(await read(),before);
  const stale=await open();
  assert.equal((await send(stale,packet)).status,200);
  await json(stale+'/encode',{});
  const newer=await json(project+'/studio',{revision:before.revision,studio:{...before.studio,brief:'updated in another window'}},'PUT');
  await json(stale+'/apply',{},'POST',409);
  assert.deepEqual(await read(),newer);
  assert.deepEqual((await readdir(dir)).filter(n=>n.startsWith('kai-motion-')),[]);
  console.log('Motion server OK · cancelled, malformed, wrong target and stale jobs left no media or timeline changes');
}

export async function checkMotionUI(api,{host,project,dir,read,sequence,original}){
  const {until,click,set,run,snap}=driver(api);
  const editor=t('motion-editor');
  const ready=()=>until(el(editor)+' && !'+el(t('motion-play'))+'.disabled');
  const apply=async()=>{
    await run('(()=>{const v='+el(editor+' video')+';window.plateSeeks=0;if(v)v.addEventListener("seeking",()=>window.plateSeeks++);})()');
    await click(t('motion-apply'));
    await until('!'+el(editor)+' || '+el(editor+' [role=alert]'),60000);
    const warning=await run(el(editor+' [role=alert]')+'?.textContent');
    assert.equal(warning,undefined,warning);
    assert.ok(await run('window.plateSeeks <= 1'),'Capturing an overlay must not scrub the underlying video');
  };
  const open=async()=>{await click(t('open-motion'));await ready();};
  const closed=()=>until('!'+el(editor));
  const before=await read();
  try{
    await open();
    for(const kind of ['text','title','lower-third','arrow','callout']){
      await click('[data-motion-kind="'+kind+'"]');
      await set(t('motion-text'),'ม้วนฟิล์ม');
    }
    await snap('motion-dark');
    await set(t('motion-playhead'),12);
    await click(t('motion-play'));
    await wait(135);
    await click(t('motion-play'));
    assert.ok(await run('Number('+el(t('motion-playhead'))+'.value)>12'),'Play from the parked frame');
    await run('document.documentElement.dataset.theme="light"');
    await api.size(910,640);
    await snap('motion-light');
    await api.size(390,780);
    await snap('motion-narrow');
    assert.ok(await run(el(editor)+'.scrollWidth<='+el(editor)+'.clientWidth+1'));
    await api.size(1380,874);
    await click(t('motion-cancel'));await closed();
    assert.deepEqual(await read(),before,'Inspecting must leave the whole project untouched');
    await open();
    await click(t('motion-agent'));
    const peer=await popup(api.port,host,api.issues);
    try{
      const agent=driver(peer);
      await agent.until(el(t('workspace-message')));
      await agent.set(t('workspace-message'),'ป้าย “เลนส์” สีเหลือง');
      await agent.click(t('workspace-preview'));
      await until(el(t('motion-text'))+'.value==="เลนส์"');
      await agent.set(t('workspace-message'),'ลดขนาด 20% สีฟ้า');
      await agent.click(t('workspace-preview'));
      await until(el(editor+' output:last-child')+' && '+el(editor)+'.textContent.includes("80%")');
      await snap('motion-agent-preview');
      await agent.set(t('workspace-message'),'เพิ่มป้าย “ม้วนฟิล์ม” สีเหลือง');
      await agent.click(t('workspace-preview'));
      await until(el(t('motion-text'))+'.value==="ม้วนฟิล์ม"');
      await agent.set(t('workspace-message'),'ลดขนาด 30%');
      await agent.click(t('workspace-preview'));
      await until(el(editor)+'.textContent.includes("70%")');
      await click(editor+' [aria-label="Remove cue"]');
      await until(el(t('motion-text'))+'.value==="เลนส์" && '+el(editor)+'.textContent.includes("80%")');
      await agent.click(t('agent-window-close'));
    }finally{peer.close();}
    assert.deepEqual(await read(),before,'No automatic acceptance of a proposal');
    await set(editor+' input[aria-label="Duration"]',24);
    await set(editor+' input[aria-label="Start frame"]',3);
    assert.equal(await run(el(t('motion-playhead'))+'.value'),'14','Preview the new time immediately');
    await run(el('[data-motion-handle="tip"]')+'.focus()');
    await driver(api).key('ArrowRight','ArrowRight');
    await apply();
    await until(el('[data-motion-version="1"]'));
    const placed=await read(),q=placed.studio.sequence;
    assert.equal(q.overlays.length,1);
    const clip=q.overlays[0],cue=clip.motionSource.cues[0];
    assert.equal(cue.kind,'callout');
    assert.equal(cue.toX,61);assert.equal(cue.size,80);
    assert.deepEqual([cue.start,cue.duration],[3,24]);
    assert.deepEqual(q.clips,sequence.clips);assert.deepEqual(q.audio,sequence.audio);
    assert.equal(clip.track,0);assert.equal(clip.offset,0);
    assert.equal(clip.motionSource.frames,30);
    const a=placed.assets.find(a=>a.id===clip.assetId);
    assert.equal(a.metadata.codec,'prores');
    await snap('motion-applied');
    const undo='[aria-label="Video editing workspace"] [aria-label="Undo"]';
    await click(undo);await until('!'+el('[data-motion-version]'));
    await click(undo.replace('Undo','Redo'));await until(el('[data-motion-version="1"]'));
    await wait(1850);
    await run('window.waitingForReload=true');
    await api.cmd('Page.reload');
    await until('!window.waitingForReload');
    await until(el('[data-motion-version="1"]'));
    await run(el('[data-motion-version="1"]')+'.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
    await ready();
    assert.equal(await run(el(t('motion-text'))+'.value'),'เลนส์');
    await set(t('motion-text'),'Lens');
    await apply();
    const latest=await read();
    const next=latest.studio.sequence.overlays;
    assert.equal(next.length,1);assert.equal(next[0].id,clip.id);assert.notEqual(next[0].assetId,clip.assetId);
    assert.equal(next[0].motionSource.history[0].cues[0].text,'เลนส์');
    assert.equal(next[0].motionSource.cues[0].text,'Lens');
    assert.deepEqual(latest.studio.sequence.clips,sequence.clips);
    await open();await set(editor+' select[aria-label="Motion versions"]','1');
    assert.equal(await run(el(t('motion-text'))+'.value'),'เลนส์');
    await click(t('motion-cancel'));
    const archive=await motionArchive(project);
    const restore=await fetch(host+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},body:archive});
    assert.equal(restore.status,200,await restore.clone().text());
    const copyProject=host+'/api/projects/'+(await restore.json()).project.id;
    const copy=await json(copyProject+'/production');
    assert.deepEqual(copy.studio.sequence.overlays,next);
    const asset=copy.assets.find(a=>a.id===next[0].assetId);
    assert.ok((await fetch(host+asset.url)).ok);
    const after=await movie(project,host,dir,latest.revision,'after');
    const audio=file=>ff('-i',file,'-map','0:a','-f','s16le','-');
    assert.ok(audio(original).length>20000&&audio(original).equals(audio(after)),'Unchanged audio');
    const pixels=file=>ff('-i',file,'-vf','scale=320:180','-pix_fmt','rgb24','-f','rawvideo','-');
    const p=pixels(original),out=pixels(after),stride=320*180*3;
    assert.equal(p.length,60*stride);assert.equal(out.length,p.length);
    const delta=(frame)=>out.subarray(frame*stride,(frame+1)*stride).reduce((sum,b,i)=>sum+Number(Math.abs(b-p[frame*stride+i])>40),0);
    // Check the actual label and tip, not just the number of changed pixels.
    const region=(x,y,radius)=>{
      let changed=0;
      for(let j=y-radius;j<=y+radius;j++)for(let i=x-radius;i<=x+radius;i++){
        const pos=15*stride+3*(j*320+i);
        if(Math.abs(out[pos+2]-p[pos+2])>40)changed++;
      }
      return changed;
    };
    if(process.env.WORKSHOP_SNAPSHOTS)ff('-y','-i',after,'-vf','select=eq(n\\,15)','-frames:v','1',join(process.env.WORKSHOP_SNAPSHOTS,'motion-export.png'));
    assert.ok(delta(15)>100&&delta(15)<stride*.2,'Visible graphic with transparent background');
    assert.ok(region(77,52,12)>25&&region(195,97,6)>4,'Label and pointer present at expected positions');
    assert.equal(region(245,130,30),0,'Footage visible outside the graphic');
    assert.ok(delta(1)<20&&delta(28)<20,'Outside the cue interval');
    assert.ok(delta(31)<20&&delta(58)<20,'Second shot unchanged');
    // The regular clip inspector can add a camera move to a Motion clip.
    // Verify the transformed MOV still composites alpha through the export.
    const transformed=await json(copyProject+'/studio',{revision:copy.revision,studio:{...copy.studio,
      sequence:{...copy.studio.sequence,overlays:[{...next[0],motion:'zoom-in'}]}}},'PUT');
    const zoom=pixels(await movie(copyProject,host,dir,transformed.revision,'zoom'));
    assert.equal(zoom.length,out.length);
    const zoomRow=zoom.subarray(15*stride,16*stride);
    const countDiff=base=>zoomRow.reduce((s,b,i)=>s+Number(Math.abs(b-base[15*stride+i])>40),0);
    assert.ok(countDiff(p)<stride*.2&&countDiff(p)>100&&countDiff(out)>50,'Zoom preserves alpha and moves the graphic');
    assert.ok(!api.requests.some(r=>/^https:/.test(r.url)&&/hyperframes|jsdelivr/.test(r.url)));
    await checkAborts({project,dir,read});
    const saved=await read();
    const trimmed={...next[0],start:.2002,end:.8008,scale:1.5,flipX:true,speed:1.5};
    await json(project+'/studio',{revision:saved.revision,studio:{...saved.studio,
      sequence:{...saved.studio.sequence,overlays:[trimmed]}}},'PUT');
    await run('window.waitingForReload=true');
    await api.cmd('Page.reload');
    await until('!window.waitingForReload');
    await until(el('[data-motion-version="2"]'));
    await run(el('[data-motion-version="2"]')+'.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
    await ready();
    const scrub=el(t('motion-playhead'));
    assert.deepEqual(await run('['+scrub+'.min,'+scrub+'.max]'),['6','23']);
    const [x,y,dx]=await run('(()=>{const r='+el('[data-motion-handle=tip]')+'.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,'+el(t('motion-stage'))+'.clientWidth*.075]})()');
    for(const [type,px,buttons] of [['mouseMoved',x,0],['mousePressed',x,1],['mouseMoved',x+dx,1],['mouseReleased',x+dx,0]]){
      await api.cmd('Input.dispatchMouseEvent',{type,x:px,y,button:'left',buttons,clickCount:1});
      await wait(50);
    }
    await apply();
    const updated=(await read()).studio.sequence.overlays[0];
    assert.equal(updated.motionSource.frames,30,'Regenerate full source including trimmed handles');
    assert.equal(updated.motionSource.cues[0].toX,56,'Screen delta transformed into the flipped clip');
    for(const k of ['id','offset','start','end','scale','flipX','speed'])assert.equal(updated[k],trimmed[k],k);
    console.log('Motion UI OK · agent preview, Thai, versions, Undo, 29.97 MOV, MP4 audio, ZIP');
  }catch(e){
    await snap('motion-error');
    console.log(await run('document.querySelector(".mt-dialog")?.innerText||document.body.innerText.slice(-700)'));
    throw e;
  }
}
