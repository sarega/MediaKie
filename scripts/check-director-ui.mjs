import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {copyFile,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {driver} from './check-agent-window-ui.mjs';
import {ff,t,el,json,movie,motionArchive} from './check-motion-ui.mjs';
import {article,response} from './fixtures/explainer-sky.mjs';

export async function checkDirectorUI(host,{project,dir,read},browser){
  const requests=[];
  const server=createServer(async(req,res)=>{
    const parts=[];for await(const part of req)parts.push(part);
    const body=JSON.parse(Buffer.concat(parts).toString());
    const input=JSON.parse(body.messages.at(-1).content);
    requests.push({url:req.url,input});
    const film=response(input.kind,input.voicePreference.mode==='agent');
    if(input.kind==='shot'){
      const fixing=input.instruction.includes('Repair this animation');
      film.shots[0]={...film.shots[0],narration:input.article,html:input.previous.html,
        js:fixing?'art.circle(w*(.2+.5*p),h*.5,h*.12,"#fff");':'art.circle(w*.2,h*.5,h*.12,"#fff");'};
    }
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{message:{role:'assistant',content:JSON.stringify(film)},finish_reason:'stop'}]}));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const settings=async()=>{
    const res=await fetch(host+'/api/narration',{headers:{'X-MediaKie-Workshop':'1'}});
    assert.equal(res.status,200);return res.json();
  };
  try{
    const before=await read();
    const mac=(await settings()).models.some(m=>m.id==='macos'&&m.voices.some(v=>v.value==='Kanya'));
    await json(host+'/api/prompt-enhancer/config',{engine:'local',localModel:'local-fixture',localBaseUrl:'http://127.0.0.1:'+server.address().port+'/v1'},'PUT');
    await browser(host+'/#workspace=Video%20Editor',async api=>{
      const {click,set,run,until,snap}=driver(api);
      const waitFor=id=>until(el(t(id)));
      const ok=async()=>{
        const text=await run('[...document.querySelectorAll(".ex-dialog [role=alert]")].map(e=>e.textContent)');
        assert.deepEqual(text,[]);
      };
      const done=async()=>{
        await until('!'+el(t('explainer'))+'||'+el('.ex-dialog footer [role=alert]'),180000);
        await ok();
      };
      const open=async()=>{await click(t('open-explainer'));await waitFor('explainer');};
      const direct=async(keepInstruction=false)=>{
        await click(t('film-settings'));
        await set(t('film-engine'),'local');
        await click(t('film-settings'));
        if(await run('!!'+el(t('film-count')))){
          await set(t('film-count'),'3');
          await set(t('film-duration'),'45');
        }
        if(!keepInstruction)await set(t('film-instruction'),'เน้นจุดที่เราอยู่ ใช้โทนสีน้ำเงิน'+(mac?' เสียงไทย Kanya':''));
        await click(t('review-film'));await waitFor('agent-review');
        if(!requests.length)await snap('film-request');
        await click(t('agent-send'));await waitFor('film-proposal');await ok();
        if(requests.at(-1).input.kind==='article'){
          await waitFor('film-duration-review');
          assert.match(await run(el(t('film-duration-review'))+'.textContent'),/45/);
        }
        await snap('film-proposal-'+requests.at(-1).input.kind);
        await click(t('accept-film'));
      };
      try{
        await waitFor('open-explainer');
        await click('[aria-label="Open settings"]');
        await waitFor('settings-frame');
        await until('Array.from(document.querySelectorAll(".settings-fold summary")).some(s=>s.textContent.includes("Explainer"))');
        await run('Array.from(document.querySelectorAll(".settings-fold summary")).find(s=>s.textContent.includes("Explainer")).click()');
        await waitFor('narrator-mode');
        await set(t('narrator-language'),'ไทย');
        await run(el(t('narrator-language'))+'.scrollIntoView({block:"center"})');
        await snap('film-settings');
        await click('.settings-save');
        await until('!'+el(t('settings-frame')));
        assert.equal((await settings()).profile.language,'ไทย');
        await open();
        await set(t('ex-script'),'ก'.repeat(24001));
        assert.equal(await run(el(t('ex-script'))+'.value.length'),24001);
        assert.equal(await run(el(t('direct-article'))+'.disabled'),true);
        await set(t('ex-script'),article);await snap('film-article');
        await click(t('direct-article'));await waitFor('film-engine');
        if(!mac){
          await click(t('film-settings'));await set(t('narrator-mode'),'off');await click(t('film-settings'));
        }
        assert.equal(await run(el(t('narrator-language'))+'?.value'),'ไทย');
        assert.equal(requests.length,0);
        await direct();
        assert.equal(requests.length,1);
        const {input,url}=requests[0];
        assert.equal(url,'/v1/chat/completions');assert.equal(input.article,article);assert.equal(input.shotCount,3);
        assert.match(input.instruction,/45 seconds total/);
        assert.ok(!JSON.stringify(input).includes('private story'));
        assert.equal(input.inventory.some(m=>m.modelId==='macos'),mac);
        await waitFor('edit-scene-source');
        assert.equal(await run('document.querySelectorAll("[data-ex-row]").length'),3);
        await click(t('ex-regenerate'));await waitFor('film-engine');
        assert.equal(await run(el(t('film-duration'))+'.value'),'45');
        await set(t('narrator-language'),'English');
        await click('[data-testid="film-agent"] header button');
        assert.equal(requests.length,1);
        assert.equal(await run('document.querySelectorAll("[data-ex-row]").length'),3);
        await api.wait(550);await ok();await snap('film-preview');
        await click(t('ex-play-all'));await api.wait(1100);await click(t('ex-play-all'));await ok();
        await run('document.documentElement.dataset.theme="light"');
        await api.size(960,640);await api.wait(300);
        await snap('film-light');
        assert.ok(await run(el(t('explainer'))+'.scrollWidth<='+el(t('explainer'))+'.clientWidth+1'));
        await api.size(1380,874);
        await click(t('edit-scene-source'));await waitFor('scene-js');
        const js=await run(el(t('scene-js'))+'.value');
        await set(t('scene-js'),'const x=1;\nart.circle(missing,h*.2,20,"red")');
        await click(t('apply-source'));
        await until(el(t('animation-source')+' [role=alert]')+'?.textContent.includes("L2")');
        await until(el(t('scene-js'))+'.selectionStart===11');
        await set(t('scene-js'),'while(true){}');await click(t('apply-source'));
        await until(el(t('animation-source')+' [role=alert]'));
        await set(t('scene-js'),js);await click(t('apply-source'));
        await until('!'+el(t('scene-js')));await ok();
        await run('document.documentElement.dataset.theme="dark"');
        if(mac){
          await click(t('film-voice'));await waitFor('film-speech');
          assert.equal(await run(el(t('narrator-voice'))+'.value'),'Kanya');
          assert.equal(await run(el(t('narrator-mode'))+'.value'),'manual');
          await set(t('narrator-mode'),'agent');await click(t('agent-choose-voice'));
          await direct();assert.equal(requests[1].input.kind,'voice');
          await waitFor('film-speech');await snap('film-narration');
          await click(t('speech-sample'));await api.wait(1200);await ok();
          assert.equal((await read()).assets.length,before.assets.length);
          await click(t('generate-narration'));
          await until('!'+el(t('film-speech'))+'||'+el(t('film-speech')+' [role=alert]'),60000);
          await ok();
          assert.equal((await read()).assets.filter(a=>a.tags.includes('Narration')).length,3);
        }
        await click(t('ex-create'));await done();
        const result=await read(),q=result.studio.sequence;
        assert.equal(q.clips.length,3);
        assert.equal(q.audio.length,mac?3:0);
        assert.equal(q.explainer.completed.length,3);
        assert.ok(q.explainer.takeId,'Published timeline must refer to a saved take');
        const savedTake=async id=>(await fetch(project+'/workshop-agent/takes/'+id,{headers:{'X-MediaKie-Workshop':'1'}})).json();
        const initialTake=await savedTake(q.explainer.takeId);
        assert.deepEqual(initialTake.film.rows,q.explainer.rows);
        console.log('Timeline take ID, editable animation and linked narration passed.');
        assert.equal(q.explainer.director.version,1);
        assert.equal(q.explainer.director.article,article);
        assert.equal(q.explainer.director.targetSeconds,45);
        assert.equal(q.explainer.director.shotCount,3);
        assert.deepEqual(result.studio.savedSequences.find(s=>s.id===q.explainer.sourceId).sequence,before.studio.sequence);
        for(const [i,r] of q.explainer.rows.entries()){
          assert.equal(r.picture.kind,'animation');
          assert.equal(r.narration,response('article').shots[i].narration);
          if(mac){
            assert.equal(q.audio[i].assetId,r.voice.assetId);
            assert.equal(q.audio[i].offset,q.clips[i].offset);
            assert.ok(q.audio[i].end<=q.clips[i].end+.0005);
          }
        }
        const out=await movie(project,host,dir,result.revision,'day-night');
        const pixels=ff('-i',out,'-vf','fps=2,scale=160:90','-pix_fmt','rgb24','-f','rawvideo','-');
        const frame=160*90*3;
        assert.ok(pixels.length>=frame*6);
        assert.ok(new Set(pixels.subarray(0,frame)).size>100);
        const delta=pixels.subarray(0,frame).reduce((total,v,i)=>total+Math.abs(v-pixels[pixels.length-frame+i]),0);
        assert.ok(delta/frame>2);
        if(mac){
          const pcm=ff('-i',out,'-vn','-ac','1','-ar','8000','-f','s16le','-');
          for(const a of q.audio){
            const range=pcm.subarray(Math.round(a.offset*8000)*2,Math.round((a.offset+a.end)*8000)*2);
            assert.ok(range.some(v=>v>16));
          }
        }
        if(process.env.WORKSHOP_SNAPSHOTS){
          const folder=process.env.WORKSHOP_SNAPSHOTS;
          await copyFile(out,join(folder,'day-night.mp4'));
          await writeFile(join(folder,'director-plan.json'),JSON.stringify(q.explainer,null,2));
        }
        await snap('film-timeline');
        const zip=await motionArchive(project);
        const imported=await fetch(host+'/api/project-archives/import?mode=new',
          {method:'POST',headers:{'Content-Type':'application/zip'},body:zip});
        assert.equal(imported.status,200,await imported.clone().text());
        const copy=await json(host+'/api/projects/'+(await imported.json()).project.id+'/production');
        assert.deepEqual(copy.studio.sequence.explainer,q.explainer);
        if(process.env.WORKSHOP_SNAPSHOTS)await writeFile(join(process.env.WORKSHOP_SNAPSHOTS,'day-night.kaiproject.zip'),zip);
        await open();await click('[data-ex-row="1"]');
        await click(t('edit-scene-source'));
        await set(t('scene-html'),(await run(el(t('scene-html'))+'.value')).replace('กลางวัน','กลางวัน ☀'));
        await click(t('apply-source'));await until('!'+el(t('scene-js')));
        await click(t('ex-create'));await done();
        const next=(await read()).studio.sequence;
        assert.equal(next.clips[0].assetId,q.clips[0].assetId);
        assert.notEqual(next.clips[1].assetId,q.clips[1].assetId);
        assert.equal(next.clips[2].assetId,q.clips[2].assetId);
        assert.deepEqual(next.audio,q.audio);
        assert.deepEqual(next.explainer.director,q.explainer.director);
        // The test-only transport in this disposable server refuses all nonlocal
        // traffic and supplies a short WAV for a single paid-model simulation.
        await json(host+'/api/providers',{keys:{kie:'director-ui-fixture'}},'PUT');
        const enabled=(await settings()).models;
        const gemini=enabled.find(m=>m.name==='Gemini 2.5 Pro TTS');
        const eleven=enabled.find(m=>m.name==='ElevenLabs Turbo 2.5');
        assert.ok(gemini&&eleven);
        await json(host+'/api/model-manager',{changes:[{logicalId:eleven.id,enabled:false}]});
        assert.ok(!(await settings()).models.some(m=>m.id===eleven.id));
        await open();await click(t('film-voice'));await until(el(t('narrator-mode')));
        await set(t('narrator-mode'),'manual');
        await set(t('narrator-model'),gemini.id);
        await set(t('narrator-voice'),'Zephyr');
        await set(t('narrator-style'),'เล่าเรื่องแบบสารคดี');
        await click(t('speech-one'));
        assert.ok(await run(el(t('generate-narration'))+'.disabled'));
        await click(t('film-speech')+' [role=switch]');
        await snap('film-billing');await click(t('generate-narration'));
        await until('!'+el(t('film-speech'))+'||'+el(t('film-speech')+' [role=alert]'),50000);
        await ok();
        const tasks=(await readFile(join(dir,'tts.jsonl'),'utf8')).trim().split('\n').map(s=>JSON.parse(s));
        assert.equal(tasks.length,1);
        const payload=tasks[0].payload.input;
        assert.equal(payload.dialogue_turns[0].text,next.explainer.rows[0].narration);
        assert.equal(payload.speakers[0].voice_name,'Zephyr');
        assert.equal(payload.sample_context,'เล่าเรื่องแบบสารคดี');
        assert.ok(!JSON.stringify(payload).includes('<canvas'));
        await click(t('ex-create'));
        if(mac)await click(t('keep-current-sound'));
        await done();
        const voiced=(await read()).studio.sequence;
        assert.equal(voiced.explainer.narrator.modelId,gemini.id);
        assert.ok(Math.abs(voiced.audio[0].end-1.42)<.01);
        assert.notEqual(voiced.audio[0].assetId,next.audio[0]?.assetId);
        assert.equal(voiced.clips[1].assetId,next.clips[1].assetId);
        await open();await click(t('direct-shot'));await waitFor('film-engine');
        await direct();
        const retake=requests.at(-1).input;
        assert.equal(retake.kind,'shot');
        assert.equal(retake.article,voiced.explainer.rows[0].narration);
        assert.deepEqual(retake.previous,voiced.explainer.rows[0].picture);
        assert.equal(retake.inventory.length,0);
        await until(el(t('direct-shot'))+'.textContent.includes("Fix animation")');
        await snap('film-static');
        await click(t('direct-shot'));await waitFor('film-engine');
        await direct(true);
        assert.ok(requests.at(-1).input.instruction.includes('No movement detected'));
        await until(el(t('direct-shot'))+'.textContent.includes("Direct shot")');
        await click(t('ex-create'));
        if(mac)await click(t('keep-current-sound'));
        await done();
        const repaired=(await read()).studio.sequence;
        assert.deepEqual(repaired.audio,voiced.audio);
        const finalTake=await savedTake(repaired.explainer.takeId);
        assert.equal(finalTake.session,initialTake.session);
        assert.ok(finalTake.number>initialTake.number);
        assert.deepEqual((await savedTake(initialTake.id)).film,initialTake.film);
        assert.notEqual(repaired.clips[0].assetId,voiced.clips[0].assetId);
        assert.deepEqual(repaired.clips.slice(1),voiced.clips.slice(1));
        assert.equal((await readFile(join(dir,'tts.jsonl'),'utf8')).trim().split('\n').length,1);
        console.log('Shot redirection passed · static warning, explicit repair, current audio and sibling shots kept');
        console.log('Paid TTS fixture passed · disabled model hidden, explicit variable price consent, single job and real WAV on A1');
        console.log('Director UI passed · local agent fixture, animation worker, editable source, '+(mac?'macOS Kanya on 3 synchronized clips':'silent mode')+', MP4, ZIP and single-shot rerender');
      }catch(e){
        await snap('film-failure');
        console.log(await run('document.querySelector(".ex-dialog")?.innerText.slice(-800)||document.body.innerText.slice(-480)'));
        throw e;
      }
    });
  }finally{server.close();}
}
