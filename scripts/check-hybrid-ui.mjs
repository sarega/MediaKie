// Use the same air-gapped project and browser as the camera acceptance test.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join,basename} from 'node:path';
export async function production(t){
  const {host,click,find,see,choose,until,tick,library}=t;
  const type=async(id,value)=>{
    await see(id);
    await host.run('(()=>{const s='+find(id)+';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(s),"value").set.call(s,'+JSON.stringify(value)+');s.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await tick(80);
  };
  const h=async()=> (await library()).studio.hybrid;
  const saved=async fn=>until(async()=>{
    const error=await host.run(find('hy-error')+'?.innerText');
    if(error)throw Error(error);
    return fn(await h());
  },'Hybrid studio save');
  await click('camera-close');
  assert.match(await host.run(find('open-hybrid')+'.innerText'),/Hybrid/);
  await click('open-hybrid');await see('hybrid-studio');
  await host.snap('character-empty');
  await type('hy-character-note','Keep the blue jacket');
  await host.run(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=960;
    const c=canvas.getContext('2d');c.fillStyle='#1e323c';c.fillRect(0,0,512,960);
    c.fillStyle='#44cdab';c.fillRect(56,65,400,830);c.fillStyle='#26374a';c.fillRect(98,106,316,748);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    const picker=${find('hy-base-file')};const dt=new DataTransfer();
    dt.items.add(new File([blob],'Studio source.png',{type:'image/png'}));picker.files=dt.files;
    picker.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await host.wait(find('hy-base')+'?.value');
  const assetId=await host.run(find('hy-base')+'.value');
  assert.equal(await host.run(find('hy-character-name')+'.value'),'');
  assert.ok(await host.run(find('hy-character-name')+'.placeholder.length'));
  await click('hy-build');await see('hybrid-confirm');
  assert.equal(await host.run('document.querySelectorAll("[data-testid=hybrid-plan]").length'),4);
  await host.wait('!'+find('hybrid-send')+'.matches(":disabled")');
  await host.snap('character-cost');
  await click('hybrid-cancel');
  await type('hy-character-name','Ari');
  assert.equal((await library()).studio.shootingTakes?.jobs.length??0,0);
  await click('hy-view-outfit');
  await choose('hy-file-outfit',assetId);await host.snap('character-wardrobe');
  await click('hy-approve-character');await saved(s=>s?.art.length===2);
  assert.equal((await h()).art[0].kind,'wardrobe');
  await click('hy-tab-art');
  await type('hy-art-name','Performer 1');await type('hy-art-note','Permission for this project');
  await host.click('[data-testid=hy-rights-image] button');await host.click('[data-testid=hy-rights-performance] button');
  await click('hy-art-save');await saved(s=>s.art.length===3);
  assert.deepEqual((await h()).art[0].grants,{image:true,voice:false,performance:true});
  await click('hy-art-environment');await type('hy-art-name','Wide studio');
  await choose('hy-art-image',assetId);await click('hy-art-save');await saved(s=>s.art.length===4);
  await host.snap('sets');
  await click('hy-tab-look');
  await type('hy-look-name','Blue day');await type('hy-look-lighting','Soft sun');await type('hy-look-materials','Brushed metal');
  await click('hy-add-color');await choose('hy-look-image',assetId);await click('hy-look-save');
  await saved(s=>s.looks.length===1);
  await click('hy-look-new');await choose('hy-look-scope','range');
  await type('hy-look-name','Night');await type('hy-look-lighting','Moonlight');await click('hy-look-save');
  await saved(s=>s.looks.length===2);
  await type('hy-look-lighting','Lamp');await click('hy-look-save');
  await saved(s=>s.looks.length===3);
  const old=(await h()).looks[1];
  await choose('hy-look-history',old.id);
  assert.equal(await host.run(find('hy-look-lighting')+'.value'),'Moonlight');
  await click('hy-look-save');await saved(s=>s.looks.length===4);
  assert.equal((await h()).looks[0].version,3);
  const summary=await host.run(find('hy-resolved-look')+'.innerText');
  assert.match(summary,/Moonlight/);assert.match(summary,/Brushed metal/);
  await host.snap('moodboard');
  await click('hy-close');await click('open-hybrid');await click('hy-view-outfit');
  assert.equal(await host.run(find('hy-file-outfit')+'.value'),assetId);
  await click('hy-tab-look');
  assert.equal(await host.run('document.querySelectorAll("[data-testid=hy-look-entry]").length'),2);
  assert.equal((await library()).studio.shootingTakes?.jobs.length??0,0);
  console.log('Character source, four-job review/cancel, independent wardrobe, actor grants, set and moodboard inheritance/restore passed.');
  await story(t,{type,h,saved,assetId});
}

async function story(t,{type,h,saved,assetId}){
  const {host,click,find,see,choose,numberField,tick,library,editor}=t;
  const initial=await library(),guide=initial.studio.sequence.audio;
  const video=name=>initial.assets.find(a=>a.url==='/library/'+name+'.mp4').id;
  const raw=video('test'),converted=video('take'),ai=video('insert');
  const art=kind=>initial.studio.hybrid.art.find(a=>a.kind===kind).id;
  const blocked=()=>host.run('document.querySelector(".hy-performance [data-testid=hybrid-plan]")?.dataset.status==="blocked"');
  const disabled=id=>host.run(find(id)+'.matches(":disabled")');
  const scope=async id=>host.run(find(id)+'.scrollIntoView({block:"center"})');
  const cancel=async id=>{
    await click(id);await see('hybrid-confirm');
    await host.wait('!'+find('hybrid-send')+'.matches(":disabled")');
    await host.snap(id+'-quote');await click('hybrid-cancel');
  };
  await click('hy-tab-performance');await type('hy-shot-name','Original');
  await choose('hy-source',raw);
  await choose('hy-shot-actor',art('actor'));
  await choose('hy-shot-wardrobe',art('wardrobe'));
  await choose('hy-shot-environment',art('environment'));
  await choose('hy-video-model','veo-3.1');
  assert(await blocked());
  await see('hy-model-issue');
  await host.click('[data-testid=hy-comparison] summary');
  const modelSelector=model=>'[data-testid="hy-comparison"] [data-model="'+model+'"]';
  const modelQuery=model=>'document.querySelector('+JSON.stringify(modelSelector(model))+')';
  await host.wait(modelQuery('veo-3.1')+'?.dataset.blocked==="true"');
  assert.equal(await host.run(modelQuery('happywan/video-prime/edit')+'.dataset.blocked'),'false');
  await scope('hy-comparison');await host.snap('model-comparison');
  assert.equal(await host.run(find('hy-source')+'.value'),raw);
  await scope('hy-model-issue');await host.snap('blocked-veo');
  await host.click(modelSelector('happywan/video-prime/edit'));
  assert.equal(await host.run(find('hy-video-model')+'.value'),'happywan/video-prime/edit');
  await host.click('[data-testid=hy-comparison] summary');
  await type('hy-direction','Keep the timing and change the studio lights.');
  await host.snap('performance');await click('hy-save-shot');await saved(s=>s.shots.length===1);
  const original=(await h()).shots[0];
  await click('hy-tab-look');await click('hy-look-new');await choose('hy-look-scope','shot');
  await choose('hy-look-shot',original.series);
  assert.equal(await host.run(find('hy-shot-id')+'.value'),original.series);
  await click('hy-tab-performance');
  assert.ok(original.stillId);
  assert.equal(original.look.values.lighting,'Moonlight');
  assert.equal(original.look.values.materials,'Brushed metal');
  assert.equal(original.source.assetId,raw);
  await click('hy-stage-video');assert(await disabled('hy-create-video'));
  await click('hy-stage-frame');
  await cancel('hy-create-frame');
  await choose('hy-trial-image',assetId);await scope('hy-approve-frame');
  await host.snap('test-frame');await click('hy-approve-frame');await saved(s=>s.trials.length===1);
  await cancel('hy-create-video');
  await click('hy-to-story');await see('hy-place');
  await host.click('[data-testid=hy-cues] summary');
  await choose('hy-cue-part','duet');
  await type('hy-singer','Singer A');await type('hy-role','Ari');
  await host.click('.hy-cues [role=switch]');
  await host.run('Array.from(document.querySelectorAll(".hy-cues [role=switch]")).at(-1).click()');
  await click('hy-cue-add');await saved(s=>s.cues.length===1);
  await type('hy-singer','Singer B');await type('hy-role','Second');
  await click('hy-cue-add');await saved(s=>s.cues.length===2);
  assert.ok((await h()).cues[0].offscreen);assert.equal((await library()).studio.sequence.trackStates.A1.locked,true);
  await scope('hy-cue-add');await host.snap('cue');
  await click('hy-check-1');await type('hy-review-note','Keep the timing.');
  await click('hy-place');await saved(s=>s.placements.length===1);
  await click('hy-tab-performance');await click('hy-repeat-shot');
  await click('hy-intent-replace');await type('hy-shot-name','Recast');await numberField('hy-range-start',120);
  await choose('hy-shot-character',art('character'));
  await click('hy-save-shot');await saved(s=>s.shots.length===2);
  await choose('hy-trial-image',assetId);await click('hy-approve-frame');await saved(s=>s.trials.length===2);
  await cancel('hy-create-video');await click('hy-to-story');
  await choose('hy-story-file',converted);
  await host.wait(find('hy-compare-source')+'?.videoWidth>0 && '+find('hy-compare-take')+'?.videoWidth>0');
  await click('hy-compare-play');await tick(440);await click('hy-compare-play');await tick(180);
  const times=await host.run('['+find('hy-compare-source')+'.currentTime,'+find('hy-compare-take')+'.currentTime]');
  assert(times[0]>0&&Math.abs(times[0]-times[1])<0.14,times);
  await click('hy-compare-next');await tick(180);await scope('hy-compare-play');
  await host.snap('takes');await type('hy-review-note','Hand continuity');await click('hy-reject');
  await saved(s=>s.decisions.length===2);
  assert.equal((await library()).studio.sequence.clips.length,1);
  await choose('hy-story-file',converted);await click('hy-check-3');await click('hy-place');await saved(s=>s.placements.length===2);
  await click('hy-tab-performance');await click('hy-new-shot');await click('hy-intent-ai');
  await type('hy-shot-name','Cutaway');await numberField('hy-range-start',240);
  await choose('hy-composition',assetId);
  await choose('hy-shot-environment',art('environment'));await type('hy-direction','Same set, cutaway');
  await click('hy-save-shot');await saved(s=>s.shots.length===3);
  assert.equal((await h()).shots[0].compositionId,assetId);
  await choose('hy-trial-image',assetId);await click('hy-approve-frame');await saved(s=>s.trials.length===3);
  await cancel('hy-create-video');await click('hy-to-story');
  await choose('hy-story-file',ai);await click('hy-check-7');await click('hy-place');await saved(s=>s.placements.length===3);
  const state=await library(),seq=state.studio.sequence;
  assert.deepEqual(seq.audio,guide);
  assert.deepEqual(seq.clips.map(c=>[c.assetId,c.offset??0,c.muted]),[[raw,0,true],[converted,5,true],[ai,10,true]]);
  assert.equal(state.studio.shootingTakes?.jobs.length??0,0);
  console.log('Veo with video blocked. Frame, Edit, Replace and AI quote/cancel, frame approval, shared set, two players, overlapping singers and rejection passed.');
  await click('hy-cut');await host.wait('!'+find('hybrid-studio'));await tick(550);await host.snap('placed');
  await host.send('Page.navigate',{url:'about:blank'});await tick(180);await editor();
  await click('camera-close');await click('open-hybrid');await click('hy-tab-story');
  await host.wait('document.querySelectorAll("[data-testid=hy-cut]").length===3');
  await host.snap('reopened');await click('hy-close');
  const reopened=await library();
  assert.deepEqual(reopened.studio.hybrid,state.studio.hybrid);
  await checkExport(t,reopened,guide);
  const restored=await roundTrip(t,reopened);
  await directFromCamera(t,{h,saved,guide});
  await replaceFromDemo(t,restored);
}

async function roundTrip({origin,library,dir},state){
  const zip=await fetch(origin+'/api/projects/default/export');
  if(!zip.ok)throw Error('Portable snapshot: '+await zip.text());
  const body=Buffer.from(await zip.arrayBuffer());
  const post=async route=>{
    const res=await fetch(origin+'/api/project-archives/'+route,{method:'POST',headers:{'Content-Type':'application/zip'},body});
    const result=await res.json();
    assert.ok(res.ok,result.error);
    return result;
  };
  const info=await post('inspect');
  assert.equal(info.originProjectId,'hybrid-studio-demo-v1');
  assert.ok(info.hasChecksum&&!info.missingMedia.length&&!info.warnings.length,JSON.stringify(info.warnings));
  assert.deepEqual(info.shooting.hybrid,{shots:3,designs:4,looks:4,cues:2});
  const {project,replaced}=await post('import?mode=new');
  assert.equal(replaced,false);assert.notEqual(project.id,'default');
  const restored=await (await fetch(origin+'/api/projects/'+project.id+'/production')).json();
  assert.deepEqual(restored.studio.hybrid,state.studio.hybrid);
  assert.deepEqual(restored.studio.sequence.clips,state.studio.sequence.clips);
  assert.deepEqual(restored.studio.sequence.audio,state.studio.sequence.audio);
  assert.deepEqual((await library()).studio.hybrid,state.studio.hybrid);
  assert.equal(restored.studio.shootingTakes?.jobs.length??0,0);
  for(const id of new Set([...restored.studio.sequence.clips,...restored.studio.sequence.audio].map(c=>c.assetId))){
    const url=restored.assets.find(a=>a.id===id).url;
    assert.ok(url.includes(project.id));
    assert.ok((await fetch(origin+url,{method:'HEAD'})).ok);
  }
  if(process.env.HYBRID_DEMO==='1'){
    const out=join('build','guide');
    await mkdir(out,{recursive:true});
    await writeFile(join(out,'Hybrid-Studio-15s.kaiproject.zip'),body);
    const file=(await library()).assets.find(a=>a.tags.includes('sequence-export'));
    await writeFile(join(out,'Preview.mp4'),await readFile(join(dir,'library',basename(file.url))));
  }
  console.log('Verified portable Hybrid export, inspect, import as new and playback sources.',body.length,'bytes');
  return project.id;
}

// Follow the exercise in Start.html on the imported project, including
// the optional exact package delivered next to the Mac application.
async function replaceFromDemo({origin,host,click,find,choose,see,editor,until,tick,library},id){
  if(process.env.MK_DEMO_ZIP){
    const result=await fetch(origin+'/api/project-archives/import?mode=new',{method:'POST',
      headers:{'Content-Type':'application/zip'},body:await readFile(process.env.MK_DEMO_ZIP)});
    const imported=await result.json();
    assert.ok(result.ok&&!imported.replaced&&!imported.missingMedia.length,imported.error);
    id=imported.project.id;
  }
  assert.notEqual(id,'default');
  const before=await library();
  const read=async()=>(await (await fetch(origin+'/api/projects/'+id+'/production')).json()).studio;
  const baseline=await read(),q=baseline.sequence;
  const shot=baseline.hybrid.shots.find(s=>s.range[0]===120);
  const cut=q.clips[1],source=shot.source.assetId;
  assert.notEqual(source,cut.assetId);
  await host.run('localStorage.setItem("kie_current_project_id",'+JSON.stringify(id)+')');
  await host.send('Page.navigate',{url:'about:blank'});await tick(200);await editor();
  await click('camera-close');await click('open-hybrid');await click('hy-tab-story');
  await choose('hy-story-shot',shot.id);await see('hy-original');
  let placements=baseline.hybrid.placements.length;
  for(const wanted of [source,cut.assetId]){
    if(wanted===source)await click('hy-original');
    else await choose('hy-story-file',wanted);
    await see('hy-replace');
    assert.equal(await host.run(find('hy-replace')+'.value'),'','Must not preselect an overwrite');
    await choose('hy-replace',cut.id);
    assert.equal(await host.run(find('hy-replace')+'.value'),cut.id);
    await host.run(find('hy-place')+'.scrollIntoView({block:"center"})');
    if(wanted===source)await host.snap('restore-cut');
    await click('hy-place');
    placements++;
    const saved=await until(async()=>{
      const message=await host.run(find('hy-error')+'?.innerText');
      if(message)throw Error(message);
      const state=await read();
      return state.hybrid.placements.length===placements&&state;
    },'Replace the Recast picture');
    assert.deepEqual(saved.sequence.audio,q.audio);
    assert.deepEqual(saved.hybrid.cues,baseline.hybrid.cues);
    assert.deepEqual(saved.sequence.trackStates,q.trackStates);
    assert.deepEqual(saved.sequence.clips,[q.clips[0],{...cut,assetId:wanted,
      hybridDecisionId:saved.hybrid.decisions[0].id},q.clips[2]]);
    assert.equal(saved.shootingTakes?.jobs.length??0,0);
  }
  assert.deepEqual((await library()).studio,before.studio);
  console.log('Imported Recast to original and back at 120f. A1, cues, other cuts and initial project unchanged.');
}

async function directFromCamera({host,click,see,find,numberField,library},{h,saved,guide}){
  await click('connect-camera');await click('camera-mode-import');
  await host.run('(async()=>{const input='+find('camera-import')+';const dt=new DataTransfer();dt.items.add(new File(['+
    'await (await fetch("/library/test.mp4")).blob()],"Second unit.mp4",{type:"video/mp4"}));input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await see('camera-saved');await see('camera-in');
  await host.wait(find('camera-playback')+'?.videoWidth>0 && !'+find('camera-in')+'.matches(":disabled")');
  const take=(await library()).assets.find(a=>a.cameraTake);
  await numberField('camera-in',12);await numberField('camera-out',96);
  await host.wait(find('camera-take')+'?.innerText.includes("3.50s")');
  await host.run(find('camera-replace')+'.scrollIntoView({block:"center"})');
  await host.snap('camera-to-shot');
  for(const [action,intent] of [['camera-replace','replace'],['camera-keep','keep'],['camera-location-shot','location']]){
    if(intent!=='replace'){await click('connect-camera');await click('camera-take');}
    await click(action);await see('hy-source');
    const persisted=(await library()).assets.find(a=>a.id===take.id).cameraTake.edit;
    assert.deepEqual([persisted?.inFrame,persisted?.outFrame],[12,96],action);
    assert.equal(await host.run(find('hy-intent-'+intent)+'.getAttribute("aria-pressed")'),'true');
    assert.equal(await host.run(find('hy-source')+'.value'),take.id);
    assert.equal(await host.run(find('hy-range-length')+'.valueAsNumber'),84);
    assert.equal(await host.run(find('hy-source-in')+'.valueAsNumber'),0.5);
    if(intent==='replace'){
      assert.equal(await host.run(find('hy-video-model')+'.value'),'wan/2-2-animate-replace');
      await host.snap('camera-recast');
    }
    if(intent==='location'){
      await numberField('hy-range-start',0);
      await click('hy-save-shot');await saved(s=>s.shots.length===4);
      await click('hy-save-environment');await saved(s=>s.art.length===5);
      const latest=await h();
      assert.equal(latest.art[0].kind,'environment');
      assert.equal(latest.art[0].files.base,latest.shots[0].stillId);
      assert.equal(latest.shots[0].source.takeId,take.cameraTake.id);
    }
    await click('hy-close');
  }
  assert.deepEqual((await library()).studio.sequence.audio,guide);
  assert.equal((await library()).studio.shootingTakes?.jobs.length??0,0);
  console.log('Trimmed camera take to Keep, Replace and a reusable location, with no generation and intact master.');
}

async function checkExport({origin,dir,tick,library},state,guide){
  const exec=promisify(execFile);
  const url=origin+'/api/projects/default/sequence/export';
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:state.revision})});
  let job=await res.json();assert.equal(res.status,202,JSON.stringify(job).slice(0,200));
  for(let n=0;n<800&&job.status==='rendering';n++){
    await tick(125);job=await (await fetch(url+'/'+job.id)).json();
  }
  assert.equal(job.status,'completed',job.error);
  const file=join(dir,'library',basename(job.url));
  const receipt=JSON.parse(await readFile(join(dir,'library','sequence-'+job.id+'.json'),'utf8'));
  const {cuts,cues}=receipt.hybridProvenance;
  assert.deepEqual(cuts.map(c=>[c.from,c.to,c.origin,c.silent]),[[0,120,'live',true],[120,240,'converted',true],[240,360,'ai',true]]);
  assert.ok(cuts[1].shot.art.some(a=>a.kind==='character'));
  assert.equal(cuts[1].shot.art.find(a=>a.kind==='environment').id,cuts[2].shot.art.find(a=>a.kind==='environment').id);
  assert.equal(cues.length,2);assert.ok(cues.every(c=>c.aligned));
  assert.deepEqual((await library()).studio.sequence.audio,guide);
  const inspect=await exec('ffprobe',['-v','error','-show_entries','stream=codec_type,nb_frames,duration','-of','json',file]);
  const streams=JSON.parse(inspect.stdout).streams;
  assert.equal(streams.filter(s=>s.codec_type==='audio').length,1);
  assert.equal(+streams.find(s=>s.codec_type==='video').nb_frames,360);
  const pixel=(await exec('ffmpeg',['-v','error','-i',file,'-vf','select=eq(n\\,144)+eq(n\\,264),scale=1:1','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{encoding:'buffer'})).stdout;
  assert.equal(pixel.length,6);
  assert(pixel[0]>195&&pixel[2]<50&&pixel[3]<50&&pixel[5]>195,pixel);
  const samples=(await exec('ffmpeg',['-v','error','-i',file,'-map','0:a','-ar','48000','-ac','1','-f','s16le','pipe:1'],
    {encoding:'buffer',maxBuffer:4e6})).stdout;
  const beats=[];let last=-10000,noise=0;
  for(let i=0;i<samples.length/2;i++){
    const v=Math.abs(samples.readInt16LE(2*i));
    if(v>2800&&i-last>8000){last=i;beats.push(Math.round(i*24/48000));}
    if(i%240000>40000)noise=Math.max(noise,v);
  }
  assert.deepEqual(beats,[12,132,252]);assert(noise<200,'unexpected embedded audio '+noise);
  console.log('Reopen and FFmpeg export passed, 360 frames, live / red / blue, clock pulses',beats,'peak between pulses',noise,'and three source records.');
}
