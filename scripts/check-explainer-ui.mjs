import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {driver,popup} from './check-agent-window-ui.mjs';
import {el,t,ff,json,motionArchive,movie} from './check-motion-ui.mjs';

async function upload({project,read},filename,type,bytes){
  const revision=(await read()).revision;
  const response=await fetch(project+'/assets/import',{method:'POST',body:bytes,
    headers:{'Content-Type':type,'x-file-name':filename,'x-library-revision':String(revision)}});
  assert.ok(response.ok,await response.clone().text());
  return (await response.json()).assets.find(a=>a.name===filename).id;
}
async function copied({host,project}){
  const zip=await motionArchive(project);
  const result=await fetch(host+'/api/project-archives/import?mode=new',
    {method:'POST',headers:{'Content-Type':'application/zip'},body:zip});
  assert.equal(result.status,200,await result.clone().text());
  const id=(await result.json()).project.id;
  return {zip,id,copy:await json(host+'/api/projects/'+id+'/production')};
}

export async function checkExplainerUI(host,fixture,browser){
  const {read}=fixture;
  const photo=await upload(fixture,'Focus.png','image/png',ff('-f','lavfi','-i',
    'color=c=0x37e0bd:s=160x160,drawbox=x=8:y=12:w=52:h=52:c=0xd47a20:t=fill','-frames:v','1','-f','image2pipe','-vcodec','png','-'));
  const sound=await upload(fixture,'Speech.wav','audio/wav',ff('-f','lavfi','-i',
    'sine=frequency=300:sample_rate=48000','-t','4','-f','wav','-'));
  const orbit=JSON.parse(await readFile('docs/virtual-production/v3/Orbit.previs.json','utf8')).scene;
  const workshop={version:1,activeId:orbit.id,scenes:[orbit]};
  const before=await read();
  const promptAssets=[{id:'prompt1',active:'r1',role:'Source',revisions:[{id:'r1',text:'Narrator. Second line.'}]}];
  await json(fixture.project+'/studio',{revision:before.revision,studio:{...before.studio,promptAssets,workshop}},'PUT');
  await browser(host+'/#workspace=Video%20Editor',async api=>{
    const {until,click,run,set,snap}=driver(api);
    const ready=()=>until(el(t('motion-play'))+' && !'+el(t('motion-play'))+'.matches(":disabled")');
    const open=async()=>{await click(t('open-motion'));await ready();};
    const apply=async()=>{
      if(process.env.MOTION_PROFILE)await run(`(()=>{
        const t=performance.now(),stages=[];
        const observer=new MutationObserver(()=>{
          const state=document.querySelector('.mt-dialog footer')?.innerText.split('\\n').join(' ').trim();
          if(stages.at(-1)?.[1]!==state)stages.push([Math.round(performance.now()-t),state]);
        });
        observer.observe(document.querySelector('.mt-dialog footer'),{childList:true,subtree:true,characterData:true});
        window.finishProfile=()=>{observer.disconnect();return {stages,requests:performance.getEntriesByType('resource')
          .filter(r=>r.startTime>=t&&r.name.includes('/motion')).map(r=>[Math.round(r.startTime-t),Math.round(r.duration),r.name.split('/').at(-1)])}};
      })()`);
      const started=performance.now();
      await click(t('motion-apply'));
      await until('!'+el(t('motion-editor'))+'||'+el('.mt-dialog [role=alert]'),60000);
      assert.equal(await run(el('.mt-dialog [role=alert]')+'?.textContent'),undefined);
      if(process.env.MOTION_PROFILE)console.log(JSON.stringify(await run('window.finishProfile()')));
      console.log('Motion published in',Math.round(performance.now()-started),'ms');
    };
    const reload=async()=>{
      await run('window.loadingNow=true');
      await api.cmd('Page.reload');
      await until('!window.loadingNow && '+el(t('open-motion')));
    };
    const edit=async n=>{
      const clip=el('[data-motion-version="'+n+'"]');
      await until(clip);
      await run(clip+'.dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
      await ready();
    };
    try{
      // Do not scroll or invoke a programmatic click before this check. The
      // main entry points must be visible at the smallest Mac window too.
      for(const [width,height] of [[960,640],[1370,875]]){
        await api.size(width,height);
        await until(el(t('open-explainer')));
        await wait(115);
        const visible=await run(`(()=>{
          const viewport=document.querySelector('[data-testid="timeline-tools-scroll"]');
          const bounds=viewport.getBoundingClientRect();
          return ['open-motion','open-explainer'].map(id=>{
            const node=document.querySelector('[data-testid="'+id+'"]');
            const rect=node.getBoundingClientRect();
            return viewport.scrollLeft===0&&rect.width>=30&&rect.left>=bounds.left-1&&rect.right<=bounds.right+1;
          });
        })()`);
        assert.deepEqual(visible,[true,true],'HyperFrames is visible at '+width+'px without scrolling');
        await snap('motion-tools-'+width);
      }
      if(!process.env.EXPLAINER_ONLY){
      await open();
      for(const kind of ['steps','diagram','bars']){
        await click('[data-motion-kind="'+kind+'"]');
        await until(el('[data-row-label="1"]'));
        await snap('motion-'+kind);
      }
      await set(t('motion-text'),'ผู้เข้าชม');
      await set('[aria-label="Unit"]','คน');
      await set('[aria-label="Data source"]','ข้อมูลตัวอย่าง');
      await set('[data-row-value="1"]','');
      assert.ok(await run(el(t('motion-apply'))+'.disabled'),'No silent zero for empty cells');
      await set('[data-row-value="1"]','-7');
      await set('[data-row-value="0"]','0');
      await set('[data-row-label="2"]','ข้อความที่ยาวเกินขนาดของช่องที่กำหนดแน่นอน');
      assert.ok(await run(el(t('motion-apply'))+'.disabled'),'Prevent text overflow');
      await set('[data-row-label="2"]','ธันวาคม');
      await set('[aria-label="Chart image"]',photo);
      await until(el('.mt-swatches button'));
      await click('.mt-swatches button');await ready();
      await snap('motion-chart');
      await api.size(390,780);
      await snap('motion-chart-small');
      assert.ok(await run(el('.mt-dialog')+'.scrollWidth<='+el('.mt-dialog')+'.clientWidth+1'));
      await api.size(1370,875);
      await apply();
      const chart=(await read()).studio.sequence.overlays[0];
      assert.equal(chart.motionSource.version,2);
      assert.equal(chart.motionSource.cues[0].image.assetId,photo);
      assert.deepEqual(chart.motionSource.cues[0].data.rows.map(r=>r.value),[0,-7,38]);
      await reload();await edit(1);
      await set('[data-row-value="1"]','72');
      await apply();
      const {copy}=await copied(fixture);
      const saved=copy.studio.sequence.overlays[0];
      assert.equal(saved.id,chart.id);
      assert.equal(saved.motionSource.cues[0].data.rows[1].value,72);
      assert.deepEqual(saved.motionSource.history[0].cues,chart.motionSource.cues);
      const image=copy.assets.find(a=>a.id===photo);
      assert.ok((await fetch(host+image.url)).ok);
      await edit(2);
      await set('[aria-label="Motion versions"]','1');
      assert.equal(await run(el('[data-row-value="1"]')+'.value'),'-7');
      await click(t('motion-cancel'));
      await edit(2);
      await click(t('motion-time-tab'));
      await set(t('motion-script'),'prompt:prompt1:0');
      await set(t('motion-voice'),'media:'+sound);
      const timing=[{start:.1,end:.4,word:'Test'},{start:.4,end:.8,word:'cue'},{start:1.5,end:1.9,word:'another'}];
      await run('(()=>{const f='+el(t('motion-transcript'))+';const d=new DataTransfer();d.items.add(new File(['+
        JSON.stringify(JSON.stringify(timing))+'],"speech.json"));f.files=d.files;f.dispatchEvent(new Event("change",{bubbles:true}));})()');
      await until(el(t('motion-word-start')));
      assert.equal(await run(el(t('motion-word-start'))+'.options.length'),2,'Ignore words outside shot');
      await set(t('motion-word-end'),'1');
      await click('[aria-label="Audition cue"]');
      await until(el(t('motion-voice-preview'))+'.currentTime > 0.12');
      await click(t('motion-bind'));
      await click('[aria-label="Lock cue timing"]');
      assert.ok(await run(el('.mt-timing input')+'.matches(":disabled")'));
      await snap('motion-time');
      await apply();
      const after=await read();
      const timed=after.studio.sequence.overlays[0].motionSource.cues[0];
      assert.equal(timed.sync.voice.assetId,sound);
      assert.equal(timed.sync.words.length,2);
      assert.equal(timed.sync.transcript.name,'speech.json');
      assert.ok(timed.sync.transcript.revision);
      assert.equal(timed.sync.line.revision,'r1');
      assert.ok(timed.sync.locked);
      assert.equal(timed.text,'Test cue');
      assert.deepEqual([timed.start,timed.duration],[3,21]);
      assert.deepEqual(after.studio.sequence.audio,before.studio.sequence.audio);
      await reload();await edit(3);await click(t('motion-time-tab'));
      assert.equal(await run(el(t('motion-word-end'))+'.value'),'1','Reopen the approved word range');
      assert.equal(await run(el('[aria-label="Lock cue timing"]')+'.getAttribute("aria-checked")'),'true');
      await click(t('motion-cancel'));
      console.log('M3 UI passed · selected prompt revision, local word times, audition, lock and reopen');
      await edit(3);
      await click('[data-motion-kind="callout"]');
      await click(t('motion-track-tab'));
      await set(t('motion-follow'),'2d');
      await set(t('motion-playhead'),22);
      await run(el('[data-motion-handle=tip]')+'.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",shiftKey:true,bubbles:true}))');
      await until(el(t('motion-tip'))+'.innerText.includes("55.0%")');
      await set(t('motion-playhead'),13);
      assert.ok(await run(el(t('motion-tip'))+'.innerText.includes("60.0%")'));
      await set(t('motion-follow'),'3d');
      await until(el(t('motion-object')));
      await set(t('motion-object'),'prop');
      await snap('motion-follow');
      await apply();
      const placed=await read();
      const overlay=placed.studio.sequence.overlays[0];
      const {follow}=overlay.motionSource.cues[0];
      assert.equal(follow.link.objectId,'prop');
      assert.equal(follow.samples.length,30);
      const mov=placed.assets.find(a=>a.id===overlay.assetId);
      const filename=join(fixture.dir,'track.mov');
      await writeFile(filename,Buffer.from(await (await fetch(host+mov.url)).arrayBuffer()));
      for(const frame of [3,12,23]){
        const [x,y]=follow.samples[frame];
        const crop='crop=14:14:'+Math.round(x*12.8-7)+':'+Math.round(y*7.2-7);
        const pixels=ff('-i',filename,'-vf','select=eq(n\\,'+frame+'),alphaextract,'+crop,
          '-frames:v','1','-pix_fmt','gray','-f','rawvideo','-');
        assert.ok(pixels.filter(n=>n>65).length>15,'The exported alpha follows the projected point at '+frame);
      }
      await edit(4);await click(t('motion-track-tab'));
      await set(t('motion-follow'),'fixed');
      await until(el('[data-motion-handle=tip]'));
      await click(t('motion-cancel'));
      console.log('M4 UI passed · 2D keys, object selection, 3D projection, MOV alpha follows at 3 frames, detach');
      console.log('M2 UI passed · data, photos, palette, overflow, regenerated one clip, history and ZIP');
      }
      if(!process.env.MOTION_SECTIONS_ONLY)await checkPlan(api,fixture,sound,reload);
    }catch(e){
      await snap('motion-plus-error');
      console.log(await run('document.querySelector(".mt-dialog")?.innerText||document.body.innerText.slice(-500)'));
      throw e;
    }
  });
}

async function checkPlan(api,fixture,sound,reload){
  const {host,dir,read}=fixture;
  const {until,click,run,set,snap}=driver(api);
  const before=await read();
  const open=async()=>{await click(t('open-explainer'));await until(el(t('explainer')));};
  const done=async()=>{
    await until('!'+el(t('explainer'))+'||'+el('.ex-dialog footer [role=alert]'),180000);
    assert.equal(await run(el('.ex-dialog footer [role=alert]')+'?.textContent'),undefined);
  };
  await open();
  await snap('explainer-start');
  await click('[data-seed="timeline"]');
  assert.equal(await run('document.querySelectorAll("[data-ex-row]").length'),2);
  await click(t('ex-agent'));
  const peer=await popup(api.port,host,api.issues);
  try{
    const agent=driver(peer);
    await agent.set(t('workspace-message'),'กราฟ “จำนวนภาพ” “เฟรม”\nเริ่ม,24\nกลาง,48\nจบ,96');
    await agent.click(t('workspace-preview'));
    await until(el('[data-row-value="1"]')+'?.value==="48"');
    await agent.set(t('workspace-message'),'ลดขนาด 10% สีฟ้า');
    await agent.click(t('workspace-preview'));
    await until(el('[aria-label="Graphic size"]')+'?.value==="90"');
    assert.equal(await run(el('[data-row-value="2"]')+'.value'),'96');
    await agent.click(t('agent-window-close'));
  }finally{peer.close();}
  await click(t('ex-cancel'));
  assert.deepEqual((await read()).studio,before.studio,'Agent previews did not change the saved timeline');
  await open();
  await set(t('ex-script'),'Footage\nOmit\nChart\nCamera');
  await click('[data-seed="write"]');
  await set('[aria-label="Timeline name"]','How it works');
  await set(t('ex-picture'),'m:'+before.studio.sequence.clips[0].assetId);
  await set(t('ex-frames'),24);
  await set(t('ex-audio'),sound);
  await click('[aria-label="Include shot 2"]');
  await click(t('ex-motion'));await click(t('motion-time-tab'));
  assert.ok(await run(el(t('motion-voice'))+'.value.startsWith("clip:exa_")'));
  await click('[aria-label="Audition cue"]');
  await until(el('.ex-fields audio')+'?.currentTime>.04');
  await click(t('ex-shot'));
  await click('[data-ex-row="2"]');
  await set(t('ex-frames'),24);
  await click(t('ex-motion'));
  await click('[data-motion-kind="bars"]');
  await set('[data-row-value="1"]','25');
  await snap('explainer-bars');
  await click('[data-ex-row="3"]');
  await click(t('ex-shot'));await set(t('ex-picture'),'c:0');
  await set(t('ex-frames'),24);
  await click('[data-ex-row="0"]');
  await click('[aria-label="Continue narration across selected shots"]');
  await click('[data-ex-row="3"]');
  await until(el(t('explainer-stage'))+'?.dataset.ready==="true"',20000);
  await click(t('ex-motion'));await click('[data-motion-kind="callout"]');
  await click(t('motion-track-tab'));await set(t('motion-follow'),'3d');
  await set(t('motion-object'),'prop');
  await set(t('motion-anchor'),'Left reel');await wait(360);
  await snap('explainer-look');
  assert.equal(await run('document.querySelectorAll(".ex-dialog .mt-viewer").length'),1);
  await api.size(390,780);
  await until('(()=>{const b=document.querySelector(".ex-list").getBoundingClientRect(),r=document.querySelector(".ex-row[data-current=true]").getBoundingClientRect();return r.x>=b.x&&r.right<=b.right;})()');
  await snap('explainer-small');
  assert.ok(await run(el(t('explainer'))+'.scrollWidth<='+el(t('explainer'))+'.clientWidth+1'));
  await api.size(1370,875);
  await click(t('ex-play-all'));
  await until(el('[data-ex-row="0"]')+'.ariaCurrent==="true"');
  await until(el('[data-ex-row="2"]')+'.ariaCurrent==="true"');
  await until(el('[data-ex-row="3"]')+'.ariaCurrent==="true"');
  await until(el(t('ex-play'))+'.getAttribute("aria-label")==="Play"',15000);
  assert.equal(await run(el('.ex-dialog [aria-label="Motion playhead"]')+'.value'),'23');
  assert.deepEqual((await read()).studio,before.studio,'Watching the whole plan does not start jobs');
  await click(t('ex-create'));
  const progress=el(t('ex-progress'));
  await until(progress+'?.textContent.includes("2 / 5")||'+el('.ex-dialog footer [role=alert]'),55000);
  assert.equal(await run(el('.ex-dialog footer [role=alert]')+'?.textContent'),undefined);
  await click(t('ex-cancel'));
  await until('!'+progress);
  const paused=await read();
  const p=paused.studio.sequence.explainer;
  assert.ok(p.completed.length>1&&p.completed.length<6);
  assert.equal(p.name,'How it works');
  assert.equal(p.rows[1].included,false);
  const first=paused.studio.sequence.overlays[0];
  const next='exv_'+p.rows[2].id;
  const request={revision:paused.revision,sequenceId:paused.studio.activeSequence.id,actionId:next};
  for(const invalid of [{actionId:p.completed[0]},{actionId:'exv_'+p.rows[3].id},{cues:[]},{offset:0},{path:'ignored'}])
    await json(fixture.project+'/motion',{...request,...invalid},'POST',422);
  assert.deepEqual((await read()).studio.sequence,paused.studio.sequence);
  await snap('explainer-pause');
  await click(t('ex-cancel'));
  const {id,copy}=await copied(fixture);
  assert.deepEqual(copy.studio.sequence.explainer,p);
  const project=host+'/api/projects/'+id;
  const restored=()=>json(project+'/production');
  await run('localStorage.setItem("kie_current_project_id",'+JSON.stringify(id)+')');
  await reload();await open();
  assert.match(await run(el(t('ex-create'))+'.textContent'),/Resume/);
  console.log('M5 UI · plan, omit, review, pause, import interrupted Project ZIP into a new project');
  await click(t('ex-create'));await done();
  const saved=await restored();
  const q=saved.studio.sequence;
  assert.equal(q.explainer.completed.length,6);
  assert.equal(q.clips.length,3);
  assert.equal(q.overlays.length,3);
  assert.deepEqual(q.audio.map(a=>[a.assetId,Math.round(a.start*48000)]),[0,24,48].map(f=>
    [sound,Math.round(f*48000*1001/30000)]));
  assert.equal(q.clips[0].assetId,before.studio.sequence.clips[0].assetId);
  assert.equal(q.audio[0].assetId,sound);
  assert.equal(q.overlays[0].assetId,first.assetId);
  assert.equal(q.overlays[2].motionSource.cues[0].follow.samples.length,24);
  assert.deepEqual(q.overlays[2].motionSource.cues[0].follow.link.anchor,[25,88,77]);
  assert.deepEqual(q.clips.map(c=>Math.round(c.offset*q.fps)),[0,24,48]);
  assert.deepEqual(q.overlays.map(c=>Math.round(c.offset*q.fps)),[0,24,48]);
  assert.deepEqual(q.markers.map(m=>m.label),['Footage','Chart','Camera']);
  assert.deepEqual(saved.studio.savedSequences.find(s=>s.id===p.sourceId).sequence,before.studio.sequence);
  assert.deepEqual((await read()).studio.sequence,paused.studio.sequence);
  await snap('explainer-timeline');
  const movieFile=await movie(project,host,dir,saved.revision,'explainer');
  const last=ff('-i',movieFile,'-vf','select=eq(n\\,62),scale=320:180','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-');
  assert.equal(last.length,320*180*3);
  assert.ok(new Set(last).size>65);
  const exported=await restored();
  assert.deepEqual(exported.studio,saved.studio);
  await open();await click('[data-ex-row="2"]');await click(t('ex-motion'));
  await set('[data-row-value="1"]','92');
  assert.match(await run(el(t('ex-create'))+'.textContent'),/New version/);
  await click(t('ex-create'));await done();
  const second=await restored();
  const updated=second.studio.sequence;
  assert.equal(second.assets.length,exported.assets.length+1);
  // New renders are appended after reused media. Verify identity and position,
  // independent of the order of the serialised overlay array.
  const matching=q.overlays.map(c=>updated.overlays.find(u=>u.id===c.id));
  assert.equal(updated.overlays.length,matching.length);
  assert.deepEqual(matching.map(c=>c.offset),q.overlays.map(c=>c.offset));
  assert.equal(matching[1].motionSource.cues[0].data.rows[1].value,92);
  assert.notEqual(matching[1].assetId,q.overlays[1].assetId);
  for(const n of [0,2])assert.equal(matching[n].assetId,q.overlays[n].assetId);
  assert.deepEqual(updated.clips,q.clips);
  assert.deepEqual(updated.audio,q.audio);
  assert.equal(second.studio.savedSequences.find(s=>s.name===p.name).sequence.overlays[1].motionSource.cues[0].data.rows[1].value,25);
  const result=await copied({host,project});
  assert.deepEqual(result.copy.studio.sequence,updated);
  console.log('M5 UI passed · restored on a new project, original timeline intact, video + audio + 3D + chart in MP4, one cell rendered once, ZIP');
}
