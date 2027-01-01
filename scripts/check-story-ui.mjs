import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFile,readFile,access} from 'node:fs/promises';
import {join} from 'node:path';

// Non-musical calibration signal. Each alternating impulse identifies a
// different time on the 48 kHz source, including the two B/C cut positions.
export function clockWav() {
  const wav=Buffer.alloc(44+48000*11*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  for(let i=0;i<48000*11;i++)wav.writeInt16LE(i%12000===0?12000:((i*7919)%113)-56,44+i*2);
  return wav;
}
export async function checkStoryUI(host,api,projectId,dir){
  const {cmd,run,wait,snap,size,issues}=api;
  const endpoint=host+'/api/projects/'+projectId;
  const read=async()=>(await fetch(endpoint+'/production')).json();
  const get=sel=>'document.querySelector('+JSON.stringify(sel)+')';
  const all=sel=>'[...document.querySelectorAll('+JSON.stringify(sel)+')]';
  const test=name=>'[data-testid="'+name+'"]';
  const until=async(exp,ms=18000)=>{
    for(const end=Date.now()+ms;Date.now()<end;){
      if(issues.length)throw Error(issues[0].slice(0,500));
      if(await run('!!('+exp+')'))return;
      await wait(100);
    }
    await snap('story-failure');
    throw Error('Timeout '+exp+' '+await run('document.body.innerText.slice(-1250)'));
  };
  const click=async sel=>{
    const el=get(sel);await until(el+'&&!'+el+'.matches(":disabled")');await run(el+'.click()');await wait(120);
  };
  const set=async(sel,value)=>{
    const el=get(sel);await until(el);
    await run('(()=>{const el='+el+';el.focus();Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+
      JSON.stringify(String(value))+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}))})()');
    await wait(115);await run(el+'?.blur()');await wait(120);
  };
  const save=async()=>{
    const button='[aria-label="Save project"]';
    if(await run('!'+get(button)+'.matches(":disabled")')) await click(button);
    await until('!'+get(button)+'.matches(":disabled")&&'+get('.production-status')+'.textContent==="Saved to project"');
    await wait(200);return read();
  };
  const choose=async()=>{
    const project='[aria-label="Current project"]';
    await until(get(project));
    if(await run(get(project)+'.value')!==projectId) await set(project,projectId);
    await until(get(project)+'.value==='+JSON.stringify(projectId));
    await until(get('[data-workshop-view=draft]'));
  };
  function assertFit(sel) {
    return run(all(sel)+'.map(el=>[el.className,el.scrollWidth-el.clientWidth]).filter(x=>x[1]>3)').then(a=>assert.deepEqual(a,[]));
  }
  const media=await fetch(endpoint+'/assets/import',{method:'POST',headers:{'X-File-Name':process.env.STORY_MASTER?'Mali-dialogue.wav':'Clock.wav','Content-Type':'audio/wav',
    'X-Library-Revision':String((await read()).revision)},body:process.env.STORY_MASTER?await readFile(process.env.STORY_MASTER):clockWav()});
  assert.ok(media.ok,await media.text().then(s=>s.slice(0,170)));
  // Review an independent picture. A Camera Lab guide cannot become a take.
  const movie=execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-v','error','-f','lavfi','-i',
    'testsrc2=size=320x240:rate=24:duration=4','-c:v','libx264','-pix_fmt','yuv420p','-f','mp4','-movflags','frag_keyframe+empty_moov','-']);
  const film=await fetch(endpoint+'/assets/import',{method:'POST',headers:{'X-File-Name':'Independent.mp4','Content-Type':'video/mp4',
    'X-Library-Revision':String((await read()).revision)},body:movie});
  assert.equal(film.status,200);
  const take=(await film.json()).assets[0].id;
  await cmd('Page.reload',{ignoreCache:true});await wait(1150);
  await choose();
  await size(1280,800);
  await click('[data-workshop-view=story]');
  await until(get(test('story-example')));
  await snap('story-empty');
  assert.equal((await read()).studio?.storyboard,undefined);
  await click('[data-workshop-view=draft]');
  await click(test('sketch-example'));
  await until(all('[data-source]')+'.length===2');
  await set(test('design-name'),'โปสเตอร์โรงหนังแสงดาว');
  await set(test('approval-role'),'surface');
  await click(test('approve-design'));
  await until(get(test('approved-sketch'))+'?.naturalWidth');
  const first=(await read()).studio.development.items[0].versions[0].approval;
  await click(test('fork-approval'));
  await until(get('[data-testid=sketch-canvas][data-ready=true]'));
  await set(test('sketch-direction'),'Moon on the left');
  await set(test('local-treatment'),'moon');
  await click(test('local-study'));
  await click('[data-version="4"]');
  await until(get('[data-testid=sketch-canvas][data-ready=true]'));
  await set(test('approval-role'),'surface');
  await click(test('approve-design'));
  await until(get(test('approved-sketch'))+'?.naturalWidth');
  const second=(await read()).studio.development.items[0].versions.at(-1).approval;
  await click('[data-workshop-view=story]');
  await set(test('example-poster'),first.id);
  await click(test('story-example'));
  await until(get(test('continuity')));
  const sound=(await read()).assets.find(a=>a.kind==='audio');
  await set(test('story-master'),sound.id);
  await click('[data-story-panel="2"]');
  await set(test('design-compare'),second.id);
  await until(all('[data-dependency]')+'.length===2');
  await until(all(test('panel-camera'))+'.length===3');
  assert.equal(await run('new Set('+all('.sb-contact img')+'.map(p=>p.src)).size'),3,'each shot shows its own camera view');
  await snap('story-versions');
  await assertFit('html,.dw-head,.sb-body,.sb-center,.sb-side');
  await click('[data-impact=position]');
  assert.equal(await run(all('[data-dependency]')+'.length'),3);
  assert.equal(await run(all('[data-dependency=eyeline]')+'.length'),1);
  await click('[data-impact=appearance]');
  const old=(await save()).studio;
  assert.equal(old.shots[0].workshopUses[0].approvalId,first.id);
  await click(test('apply-design'));
  const fresh=(await save()).studio;
  assert.deepEqual(fresh.shots.slice(0,2),old.shots.slice(0,2));
  assert.equal(fresh.shots[2].workshopUses[0].approvalId,second.id);
  assert.equal(fresh.shots[2].workshopUses[0].send,false);
  await click(test('story-undo'));
  assert.deepEqual((await save()).studio,old);
  await click('[aria-label="Redo"]');
  await click('[data-story-panel="1"]');
  await click('.sb-right .sb-flex button:first-child');
  await cmd('Page.bringToFront');await cmd('Emulation.setFocusEmulationEnabled',{enabled:true});
  await run(get(test('roll-cut'))+'.focus()');
  await cmd('Input.insertText',{text:'156'});
  await wait(150);
  await cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter'});
  await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter'});
  await wait(180);
  const updated=(await save()).studio;
  assert.deepEqual(updated.storyboard.scenes[0].cuts.A.map(p=>p.frames),[96,60,84]);
  assert.deepEqual(updated.storyboard.scenes[0].beats,old.storyboard.scenes[0].beats);
  await click(test('story-undo'));
  const restored=(await save()).studio;
  assert.deepEqual(restored,fresh);
  await click('[data-story-panel="0"]');
  await run('window.__master=document.querySelector(".sb-center audio");window.__seeks=0;__master.addEventListener("seeking",()=>window.__seeks++)');
  await click(test('board-play'));
  await until('__master.currentTime>0.15');
  await run('window.__before=[__master.currentTime,__seeks]');
  await click('[data-story-cut=B]');
  await until('__master.currentTime>__before[0]+0.15');
  assert.ok(await run('__master===document.querySelector(".sb-center audio")&&__seeks===__before[1]&&!__master.paused'));
  await click(test('board-play'));
  await click('[data-story-cut=A]');
  await click('[data-story-panel="2"]');
  await click(test('board-camera-preview'));
  await until(get('.sb-monitor canvas')+'?.width===720');
  await snap('story-camera');
  await save();
  await cmd('Page.reload',{ignoreCache:true});await wait(1100);await choose();
  await click('[data-workshop-view=story]');
  await until(get(test('continuity')));
  assert.deepEqual((await read()).studio,restored);
  console.log('Story Board passed · cinema, approvals, continuity, C only, undo/redo, 48 kHz master, A/B without seek, 3D and reload.');
  const labTab=n=>'.camera-lab aside .tabs button:nth-child('+n+')';
  const label=name=>'[aria-label="'+name+'"]';
  const pickCamera=async()=>{
    await click('[data-workshop-view=camera]');
    await until(get('[data-set-ready=true]'));
    await until(get('.thumbnail img'));
  };
  const labButton=async task=>{
    const exp=all('.camera-lab button')+'.find(b=>b.innerText.trim()==='+JSON.stringify(task)+')';
    await until(exp+'&& !'+exp+'.disabled');await run(exp+'.click()');await wait(140);
  };
  const drop=async(id,where,x,y)=>{
    await run('(()=>{const item='+get('[data-preset="kit-'+id+'"]')+',target='+get(where)+';const dt=new DataTransfer();'+
      'const dispatch=(el,evt,props={})=>el.dispatchEvent(new DragEvent(evt,{bubbles:true,cancelable:true,dataTransfer:dt,...props}));'+
      'dispatch(item,"dragstart");const rect=target.getBoundingClientRect();dispatch(target,"dragover");dispatch(target,"drop",{clientX:rect.x+rect.width*'+x+',clientY:rect.y+rect.height*'+y+'});dispatch(item,"dragend")})()');
    await wait(270);
  };
  const upload=async(name,file)=>{
    const {root}=await cmd('DOM.getDocument');
    const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:label(name)});
    await cmd('DOM.setFileInputFiles',{files:[file],nodeId});
    await wait(470);
  };
  const download=async(type,name)=>{
    await cmd('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
    await click(label('Export files'));await click('[data-export='+type+']');
    for(let i=0;i<200;i++){
      if(await access(join(dir,name)).then(()=>true,()=>false))return join(dir,name);
      await wait(100);
    }
    throw Error('Missing file '+name+' '+await run('document.body.innerText.slice(-300)'));
  };
  await pickCamera();
  await click('[data-shot-id="mali-C"]');await wait(490);
  await snap('story-project');
  await labButton('New scene');await click('[data-template=copy]');
  await click(labTab(2));
  await until(get('[data-preset=kit-woman]'));
  await snap('presets');
  await drop('woman',test('camera-lab-monitor'),.33,.86);
  await set(test('object-name'),'มะลิ');
  await set(test('object-tags'),'daughter, โรงหนัง');
  await set(label('Object color'),'#ffce22');
  await click(test('track-object'));
  await click(test('save-preset'));
  const copy=(await save()).studio.workshop;
  assert.equal(copy.scenes.length,2);
  const item=copy.scenes[1].extras[0];
  assert.equal(item.name,'มะลิ');assert.equal(item.color,0xffce22);
  assert.equal(copy.scenes[1].shots[0].targetId,item.id);
  assert.deepEqual(copy.presets[0].tags,['daughter','โรงหนัง']);
  await click(labTab(3));
  await drop('woman','.camera-lab .floor',.62,.50);
  for (const plane of ['top','front','side']) {
    await until(all('[data-plane='+plane+'] [data-plan-index]:not([data-plan-index^="-"])')+'.length===2');
  }
  await snap('kit-plan');
  await click(labTab(2));await set(test('object-name'),'พ่อ');await set(test('swap-model'),'man');
  await set(label('Object color'),'#48ade9');
  await set(label('Select object'),'0');await set(test('swap-model'),'gnm');
  await wait(450);
  const edited=(await save()).studio.workshop.scenes[1];
  assert.equal(edited.extras[0].kit,'gnm');
  assert.equal(edited.extras[1].kit,'man');
  assert.notEqual(edited.extras[1].id,item.id);
  assert.equal(edited.extras[0].color,item.color);
  assert.equal(edited.shots[0].targetId,item.id);
  assert.equal(edited.extras[0].x,item.x);
  assert.equal(edited.extras[0].y,item.y);
  assert.deepEqual(edited.shots,copy.scenes[1].shots);
  await assertFit('.camera-lab, .camera-lab aside, .kit-detail, .kit-list, .lab-head');
  await snap('kit-gnm');
  const glb=await download('mesh','Proxy.glb');
  await upload('GLB object file',glb);
  await until(get(test('swap-model'))+'?.value==="glb"');
  await until(get('[data-set-ready=true]'));
  const replaced=(await save()).studio.workshop.scenes[1];
  assert.equal(replaced.extras[0].id,item.id);
  assert.ok(replaced.extras[0].modelUrl.includes('/library/reference-'));
  assert.deepEqual(replaced.shots,edited.shots);
  const file=await download('scene','Camera-Lab.previs.json');
  const portable=JSON.parse(await readFile(file,'utf8'));
  assert.equal(portable.scene.extras[0].modelUrl,undefined);
  assert.equal(portable.objectsGLB.length,1);
  await upload('Camera Lab scene file',file);
  await until(get(label('Choose scene'))+'.options.length===3');
  await until(get('[data-set-ready=true]'));
  await save();
  await cmd('Page.reload',{ignoreCache:true});await wait(1150);await choose();await pickCamera();
  await click(labTab(2));
  await set(label('Search presets'),'daughter');
  await until(all('[data-preset]')+'.length===1');
  await click('[data-preset]');
  const again=(await save()).studio.workshop.scenes[2];
  assert.equal(again.extras.length,3);
  assert.equal(again.extras[0].modelUrl,replaced.extras[0].modelUrl);
  assert.equal(again.extras[2].name,item.name+' 2','avoid two identical object labels on the plan');
  assert.equal(again.extras[2].color,item.color);assert.deepEqual(again.extras[2].tags,item.tags);
  assert.notEqual(again.extras[2].id,item.id);
  assert.equal(again.extras[2].kit,'woman');
  await set(label('Choose scene'),copy.scenes[0].id);
  await until(get('[data-set-ready=true]'));
  await save();
  console.log('3D kit passed · drop on camera and plan, independent names/colors, saved preset, GNM and GLB swap, tracked target, portable file and reopen.');
  const pcm=async(data,sequence=data.studio.sequence)=>{
    const response=await fetch(endpoint+'/sequence/radio-play',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({revision:data.revision,sequence,monitor:'dialogue',from:0,to:480000})});
    if(!response.ok)throw Error(await response.text());
    const wav=Buffer.from(await response.arrayBuffer()),start=wav.indexOf('data')+8;
    const data16=wav.subarray(start);
    assert.equal(data16.length,480000*4);
    assert(data16.some(n=>n!==0));
    return data16;
  };
  const waitEditor=async()=>{
    await until('!'+get('.camera-lab'),180000);
    await until(get(label('Playhead time')));
    await wait(500);
    return read();
  };
  await labButton('Send to Animatic');
  await click('[data-send=shooting]');
  const initial=await waitEditor(),beforeQ=initial.studio.sequence;
  assert.deepEqual(beforeQ.animatic.slots.map(p=>p.frames),[96,72,72]);
  assert.equal(beforeQ.animatic.renders[0].guides[2].pins[0].approvalId,second.id);
  assert.equal(beforeQ.animatic.renders[0].guides[0].pins[0].approvalId,first.id);
  assert.equal(beforeQ.audio.length,1);
  assert.equal(beforeQ.audio[0].assetId,sound.id);
  const audio=await pcm(initial);
  const transferSample=async(name)=>{
    const download=await fetch(endpoint+'/export');
    assert.equal(download.status,200);
    const file=Buffer.from(await download.arrayBuffer());
    await writeFile(join(process.env.STORY_SAMPLE,name+'.kaiproject.zip'),file);
    const restored=await fetch(host+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},body:file});
    assert.equal(restored.status,200);
    const imported=host+'/api/projects/'+(await restored.json()).project.id;
    const fresh=await(await fetch(imported+'/production')).json();
    assert.deepEqual(fresh.studio.sequence.animatic,(await read()).studio.sequence.animatic);
  };
  if(process.env.STORY_SAMPLE)await transferSample('Mali-Start');
  await run('location.hash="workspace=Workshop"');
  await pickCamera();
  await click('[data-shot-id="mali-C"]');
  await click(labTab(1));await click(label('85 mm'));
  await wait(490);await save();
  await labButton('Send to Animatic');
  await click(test('update-existing'));
  await snap('guide-update');
  await click(test('update-guide'));
  const after=await waitEditor(),q=after.studio.sequence;
  assert.equal(after.studio.activeSequence.id,initial.studio.activeSequence.id);
  assert.deepEqual(q.clips,[]);
  assert.equal(q.shooting.tracks.length,1);
  const videos=state=>state.shooting.tracks[0].regions.map(r=>r.assetIds[0]);
  assert.deepEqual(videos(q).slice(0,2),videos(beforeQ).slice(0,2));
  assert.notEqual(videos(q)[2],videos(beforeQ)[2]);
  assert.deepEqual(q.audio,beforeQ.audio);
  assert.equal(q.animatic.renders.length,2);
  assert.equal(q.animatic.renders[1].guides.length,1);
  assert.equal(after.assets.length,initial.assets.length+3);
  assert.equal(q.animatic.renders[1].guides[0].cameraId,'mali-C');
  assert.ok(audio.equals(await pcm(after)),'the entire 48 kHz dialogue must be bit identical');
  console.log('Animatic passed · three camera shots with 480,000 stereo samples, re-render C only with same cut and unchanged master.');
  await run('location.hash="workspace=Workshop"');
  await click('[data-workshop-view=production]');
  await click('[data-review-camera="mali-C"]');
  await until(get(test('compare-guide'))+'?.readyState>=2');
  await snap('production-guide');
  await assertFit('.gp-side,.gp-center,.gp-left,.gp-tabs,.gp-body,.dw-head');
  await set('[data-intent=vary]','Cooler light from the lobby');
  await click(test('approve-guide'));
  await until(get(test('prepare-guide')));
  await click('[data-guide-mode=video]');
  const deliveryModel=test('delivery-model');
  const initialModel=await run(get(deliveryModel)+'.value');
  const option=id=>get(deliveryModel+' option[value="'+id+'"]')+'?.textContent';
  assert.ok(await run(option('veo-3.1')+'.includes("⚠")'),'Video guide must flag Veo');
  await set(deliveryModel,'veo-3.1');
  assert.equal(await run(get(test('prepare-guide'))+'.disabled'),true);
  await set(deliveryModel,'kling-3.0/motion-control');
  await until(get('.gp-side')+'.textContent.includes("Choose one subject image.")');
  const pin='[data-delivery-pin]';
  if(await run('!!'+get(pin))){
    await click(pin);
    await set(deliveryModel,'happywan/video/extend');
    await click('[data-guide-mode=refs]');
    assert.equal(await run(get(pin)+'.getAttribute("aria-pressed")'),'true');
    await click('[data-guide-mode=video]');
    assert.equal(await run(get(pin)+'.getAttribute("aria-pressed")'),'true');
    await click(pin);
  }
  await set(deliveryModel,'happywan/video-prime/edit');
  await set(test('credit-limit'),'500');
  await until(get('.gp-side')+'.textContent.includes("Price unavailable")');
  await set(test('credit-limit'),'0');
  await set(deliveryModel,initialModel);
  await click('[data-guide-mode=ends]');
  await snap('production-plan');
  await click(test('prepare-guide'));
  const ready=await save();
  const rq=ready.studio.sequence,d=rq.animatic.deliveries[0];
  assert.equal(rq.animatic.approvals[0].vary,'Cooler light from the lobby');
  assert.equal(d.maxCredits,0);assert.equal(d.target,'V1');assert.equal(d.mode,'ends');
  const currentGuide=rq.animatic.renders[1].guides[0];
  assert.deepEqual(d.send,[currentGuide.start,currentGuide.end]);
  assert.deepEqual(rq.clips,q.clips);
  await click(test('open-shooting-guide'));
  await until(get(test('guide-shooting')));
  await until(get(test('guide-shooting'))+'.textContent.includes("168–239")');
  await wait(450);
  await snap('production-shooting');
  await click(test('back-production'));
  await until(get(test('review-take')));
  const mixed=await save();
  assert.equal(mixed.studio.shootingTakes?.jobs?.length??0,0);
  assert.deepEqual(mixed.studio.sequence.shooting,rq.shooting);
  for(const r of rq.animatic.renders)for(const g of r.guides)
    assert.equal(await run(all(test('review-take')+' option')+'.some(o=>o.value==='+JSON.stringify(g.video)+')'),false);
  await set(test('review-take'),take);
  await until(get(test('compare-take'))+'?.readyState>=2');
  await click(test('comparison-sound'));
  await until(get('.gp-player audio')+'?.readyState>=2');
  await click('[data-compare-frame="36"]');
  await until(all('.gp-screen video')+'.every(v=>Math.abs(v.currentTime-1.5)<.04)');
  await snap('production-comparison');
  await click('[data-compare-frame="71"]');
  await until(all('.gp-screen video')+'.every(v=>Math.abs(v.currentTime-71/24)<.04)');
  await click('[data-compare-frame="0"]');
  await click(test('compare-play'));
  await until(get('.gp-player audio')+'.currentTime>.18');
  await until(all('.gp-screen video')+'.every(v=>v.currentTime>.14)');
  await click(test('compare-play'));
  await click(test('accept-picture'));
  const result=await save();
  const accepted=result.studio.sequence;
  assert.equal(accepted.clips.length,1);
  assert.equal(accepted.clips[0].offset,7);assert.equal(accepted.clips[0].end,3);
  assert.equal(accepted.clips[0].muted,true);assert.deepEqual(accepted.overlays,q.overlays);
  assert.deepEqual(accepted.audio,q.audio);assert.ok(audio.equals(await pcm(result)));
  await click(test('guide-undo'));
  assert.equal((await save()).studio.sequence.clips.length,0);
  await click(test('guide-undo'));
  assert.equal((await save()).studio.sequence.clips.length,1);
  await cmd('Page.reload',{ignoreCache:true});await wait(1200);await choose();
  await click('[data-workshop-view=production]');
  await click('[data-review-camera="mali-C"]');
  await click(test('review-edit'));
  await until(get(label('Playhead time')));
  await click('[data-ui-role=export-video]');
  const exportBtn=all('button')+'.find(b=>b.innerText.trim()==="Export MP4 + audio")';
  await until(exportBtn+'&&!'+exportBtn+'.disabled');await run(exportBtn+'.click()');
  await until(get(test('guide-export-check')));
  await snap('production-export');
  await click('[data-export-guide=true]');
  await wait(350);
  if(await run('!!'+get(test('export-keep-original-btn'))))await click(test('export-keep-original-btn'));
  let final;
  for(let i=0;i<240;i++){
    final=(await read()).assets.find(a=>a.tags.includes('animatic-guide'));
    if(final)break;
    await wait(500);
  }
  assert.ok(final,await run('document.body.innerText.slice(0,620)'));
  assert.match(final.name,/Guide/);
  assert.ok(Math.abs(final.metadata.duration-10)<.15);
  const manifest=await(await fetch(host+final.sequenceManifestUrl)).json();
  assert.equal(manifest.purpose,'guide');
  if(process.env.STORY_SAMPLE){
    const guideMovie=Buffer.from(await(await fetch(host+final.url)).arrayBuffer());
    await writeFile(join(process.env.STORY_SAMPLE,'Mali-Animatic-Guide.mp4'),guideMovie);
  }
  console.log('Guide export passed · warning, explicit review purpose in Library and manifest, project archive round trip with GLB, history and bundle.');
  await run('location.hash="workspace=Workshop"');
  await choose();
  await click('[data-workshop-view=production]');
  await click('[data-review-camera="mali-C"]');
  await click(test('restore-picture'));
  const restoredQ=(await save()).studio.sequence;
  assert.deepEqual(restoredQ.overlays,q.overlays);assert.deepEqual(restoredQ.clips,q.clips);
  assert.equal(restoredQ.animatic.decisions[0].active,false);
  await click(test('review-camera'));
  await until(get('[data-set-ready=true]'));
  await until(get('[data-shot-id="mali-C"][aria-pressed=true]'));
  await snap('production-return');
  await click('[data-workshop-view=production]');
  await click('[data-review-camera="mali-C"]');
  const sourceData=await read();
  const archive=await fetch(endpoint+'/export');
  assert.equal(archive.status,200);
  const zip=Buffer.from(await archive.arrayBuffer());
  const transferred=await fetch(host+'/api/project-archives/import?mode=new',{method:'POST',headers:{'Content-Type':'application/zip'},body:zip});
  assert.equal(transferred.status,200,await transferred.clone().text());
  const id=(await transferred.json()).project.id;
  const check=(await (await fetch(host+'/api/projects/'+id+'/production')).json());
  assert.deepEqual(check.studio.sequence.animatic,sourceData.studio.sequence.animatic);
  assert.ok(check.studio.workshop.scenes[1].extras[0].modelUrl.startsWith('/projects/'+id+'/library/'));
  assert.ok(check.assets.every(a=>a.url.startsWith('/projects/'+id+'/library/')));
  if(process.env.STORY_SAMPLE){
    await writeFile(join(process.env.STORY_SAMPLE,'Mali-Workshop.kaiproject.zip'),zip);
  }
  await click(test('review-edit'));
  await until(get(label('Playhead time')));
  console.log('Production passed · C only, start + end, no paid request, synchronized comparison at 0 / 36 / 71, 48 kHz audio, V1 only, undo, redo and restore after reload.');
  if(process.env.STORY_SAMPLE){
    await writeFile(join(process.env.STORY_SAMPLE,'verification','story.json'),JSON.stringify(sourceData,null,2));
  }
  // Roll B/C and publish a distinct retimed cut. Compare the actual PCM from
  // both 240-frame edits, including a spoken cue that straddles either cut.
  await run('location.hash="workspace=Workshop"');
  await choose();
  await click('[data-workshop-view=story]');
  await click('[data-story-panel="1"]');
  if(!await run('!!'+get(test('roll-cut'))))await click('.sb-right .sb-flex button:first-child');
  await until(get(test('roll-cut')));
  await run(get(test('roll-cut'))+'.focus()');
  await cmd('Input.insertText',{text:'156'});await wait(130);
  await cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter'});
  await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter'});
  await until(get(test('retime-camera-copy')));
  await save();
  await snap('story-roll');
  // Keep the sample audible in Editing. In a test run, mark the retimed
  // master for rehearsal only and verify the independent export choice.
  const temporary=!process.env.STORY_SAMPLE;
  if(temporary)await click(test('story-guide-only')+' [role=switch]');
  await click(test('retime-camera-copy'));
  await until(get('[data-set-ready=true]'));
  const copied=await save();
  assert.deepEqual(copied.studio.workshop.scenes[0],sourceData.studio.workshop.scenes[0]);
  assert.deepEqual(copied.studio.workshop.scenes.at(-1).shots.map(s=>s.frameCount),[96,60,84]);
  await labButton('Send to Animatic');
  await click('[data-send=shooting]');
  const moved=await waitEditor(),cut=moved.studio.sequence;
  assert.deepEqual(cut.animatic.slots.map(p=>p.frames),[96,60,84]);
  assert.deepEqual(cut.animatic.slots.map(p=>p.from),[0,96,156]);
  assert.equal((beforeQ.animatic.slots[2].from-cut.animatic.slots[2].from)*48000/cut.fps,24000);
  assert.equal(cut.clips.length,0);
  const retained=moved.studio.savedSequences.find(v=>v.id===initial.studio.activeSequence.id);
  assert.deepEqual(retained.sequence.animatic,restoredQ.animatic);
  assert.equal(retained.sequence.audio[0].cue.guide,false);
  if(temporary){
    assert.deepEqual(cut.audio,[]);
    const master=cut.shooting.tracks.find(t=>t.id==='lab-master').regions[0];
    assert.deepEqual(master.assetIds,[sound.id]);
    assert.equal(master.inFrame,0);
    assert.equal(master.outFrame,240);
    assert.equal(master.usage,'reference');
    assert.equal(master.sourceIn,retained.sequence.audio[0].start);
    assert.equal(await run('!!'+get(test('guide-mix'))),false);
    console.log('Rehearsal master stays on a Shooting track only. The earlier edit retains its separate final master.');
  }else{
    assert.equal(cut.audio.length,1);assert.equal(cut.audio[0].assetId,sound.id);
    const secondPcm=await pcm(moved);
    assert.ok(audio.equals(secondPcm),'a visual roll must not shift, split, filter or retrigger dialogue');
    await transferSample('Mali-Cut-156');
  }
  console.log('Roll passed · actual second animatic, B/C 168 → 156, retimed camera copy, original timeline retained, master start and 240-frame span preserved.');
}
