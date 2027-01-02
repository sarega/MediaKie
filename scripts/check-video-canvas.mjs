import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {driver} from './check-agent-window-ui.mjs';
import {ff,t,el} from './check-motion-ui.mjs';

export async function checkVideoCanvas(host,{project,read,dir},browser){
  const original=await read();
  const headers={'X-MediaKie-Workshop':'1'};
  const takes=()=>fetch(project+'/workshop-agent/takes',{headers}).then(r=>r.json());
  const page=host+'/#workspace=Explainer%20Video';
  await browser(page,async api=>{
    const {run,click,set,until,snap}=driver(api);
    await until(el(t('vc-message')));
    await run('localStorage.setItem("vc-device","yes");true');
    await click('.vc-chat header button:last-child');
    await set(t('vc-model'),'device');
    await click('.vc-chat header button:last-child');
    const send=async(text,n)=>{
      await set(t('vc-message'),text);await click(t('vc-send'));
      await until(el(t('vc-takes'))+'?.options.length==='+n);
    };
    await send('Sunlight\nElectricity',1);
    const first=(await takes())[0];
    await send('แสงอาทิตย์',2);
    await set(t('vc-takes'),first.id);
    await until(el(t('vc-takes'))+'.value==="'+first.id+'"');
    await send('Solar energy',3);
    const list=await takes();
    assert.equal(list[0].parent,first.id);
    assert.equal(list[0].session,first.id);
    await until('document.querySelector(".vc-turn .vc-message")?.textContent.includes("Sunlight")');
    assert.equal(await run('document.querySelector(".vc-scroll").textContent.includes("แสงอาทิตย์")'),false);
    await snap('explainer-canvas');
    await click(t('vc-export'));
    await until(el(t('vc-movie')),60000);
    const next=await read();
    assert.deepEqual(next.studio,original.studio);
    assert.equal(next.assets[0].metadata.codec,'h264');
    assert.ok(Math.abs(next.assets[0].metadata.duration-8)<.05);
    console.log('Three takes, branching, 8 second MP4 and unchanged timeline passed.');
    await click('[data-workspace-page="3D Video"]');
    const scope='[data-workspace="3D Video"] ';
    await set(scope+t('vc-message'),'รถสีฟ้า มุมต่ำ');
    await click(scope+t('vc-send'));
    await until(el(scope+t('scene-canvas')));
    await snap('scene-canvas');
    assert.equal((await takes())[0].number,1);
  });
  await browser(page,async api=>{
    const {click,until,run,set,snap}=driver(api);
    await click(t('vc-resume'));
    await until(el(t('vc-takes'))+'?.options.length===3');
    assert.match(await run('document.body.innerText'),/Solar energy/);
    await api.wait(1200);await click('.vc-art header button:first-of-type');
    await until(el(t('film-speech')));
    if(process.platform==='darwin'){
      await until(el(t('narrator-model'))+'?.value==="macos"');
      await click(t('generate-narration'));
      await until(el(t('vc-takes'))+'?.options.length===4',60000);
      await click(t('vc-export'));await until(el(t('vc-movie')),60000);
      const voiced=await read();
      assert.deepEqual(voiced.studio,original.studio);
      const clip=join(dir,'canvas-audio.mp4');
      await writeFile(clip,Buffer.from(await (await fetch(host+voiced.assets[0].url)).arrayBuffer()));
      const samples=ff('-i',clip,'-vn','-ac','1','-ar','8000','-f','s16le','-');
      assert.ok(samples.length>8000&&samples.some(x=>x!==0));
      await snap('canvas-narration');
      console.log('Take 4 with narration, MP4 and unchanged timeline passed.');
    }
    console.log('Fresh browser restored session and isolated 3D scene.');
    await click('[data-workspace-page="Video Editor"]');
    await click(t('open-explainer'));
    await until(el(t('ex-takes')));
    const parent=(await takes()).find(t=>t.number===3);
    await set(t('ex-takes'),parent.id);
    await until(el('[data-ex-row="0"]')+'?.textContent.includes("Solar energy")');
    assert.deepEqual((await read()).studio,original.studio);
    console.log('Editor reopened the exact editable canvas take without applying it.');
  });
}
