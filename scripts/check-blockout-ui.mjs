// Real editor, detached Agent, real desktop server & WebGL. Only model outputs
// are simulated. The server runs in an isolated home, without a real account.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {driver,popup} from './check-agent-window-ui.mjs';
const t=id=>'[data-testid="'+id+'"]';
const q=s=>'document.querySelector('+JSON.stringify(s)+')';
const sample='ผู้หญิงรอหน้าโรงหนัง กระเป๋า รถสีแดงแล่นผ่าน 4 ช็อต 10 วินาที';
const fixture={
  blockout:{title:'รถเที่ยวสุดท้าย',idea:'คืนก่อนโรงหนังปิด',stage:'cinema',night:false,
    lead:{name:'มะลิ',x:-1.05,z:2.55},prop:{kind:'case',x:-.48,z:3.24,height:.64,yaw:-15},
    objects:[{id:'car',name:'รถสีแดง',kind:'car',at:[-3.65,.035,5.95],end:[6.35,.035,5.95],yaw:90,size:null,color:'#ee4737'}],
    shots:[
      {name:'หน้าโรงหนัง',beat:'ยืนรอ',subject:'lead',seconds:2,mm:28,from:{width:12,orbit:-5,height:4.25,anchor:'left'},to:null},
      {name:'ตามรถ',beat:'รถแล่นผ่านไป',subject:'car',seconds:2.75,mm:35,from:{width:7.5,orbit:16,height:3.25,anchor:'center'},to:{width:6.6,orbit:4,height:2.98}},
      {name:'สายตา',beat:'เหลียวมอง',subject:'lead',seconds:2.25,mm:65,from:{width:1.5,orbit:24,height:1.6,anchor:'left'},to:null},
      {name:'ถอยออก',beat:'รอในความเงียบ',subject:'lead',seconds:3,mm:36,from:{width:6.55,orbit:-2,height:2.62,anchor:'left'},to:{width:8.4,orbit:-9,height:3.5}},
    ]},
  object:{size:[.6,1.86,.36],facing:'camera',visible:null,action:null,
    marks:[{frame:84,at:[5,7,6],rotation:[12,90,-22],pose:'run'},
      {frame:145,at:[0,0,4],rotation:[0,180,0],pose:'stand'}]},
  reframe:{mm:24,from:{width:6.5,orbit:60,height:.36,anchor:'center'},to:{width:6.25,orbit:32,height:.54}},
};
export async function checkAgentWindow(api,{read,calls,home,host}) {
  await writeFile(join(home,'blockout-fixture.json'),JSON.stringify(fixture));
  const main=driver(api);
  const current=async()=>{const w=(await read()).studio?.workshop;return w?.scenes.find(s=>s.id===w.activeId)};
  const saved=async fn=>{
    for(let i=0;i<100;i++){const s=await current();if(fn(s))return s;await wait(120);}
    throw Error('Timed out waiting for workshop autosave');
  };
  await main.until(q('[data-workshop-view=camera]'));
  await main.click('[data-testid=production-toolbar] [aria-label="Open settings"]');
  await main.set('#interface-language','th');
  await main.click('.settings-save');
  await main.until('document.documentElement.lang==="th" && !'+q('.settings-dialog'));
  await main.click('[data-workshop-view=camera]');
  await main.until(q(t('camera-lab-monitor'))+'?.dataset.setReady==="true"',25000);
  const original=await current();
  await main.click(t('open-blockout'));
  const child=await popup(api.port,host,api.issues);
  const agent=driver(child);
  const review=t('blockout-review'),accept=t('blockout-accept'),back=t('blockout-back');
  const mode=k=>'[data-direct-mode='+k+']';
  const compose=t('workspace-message'),preview=t('workspace-preview');
  const ready=()=>main.until(q(review)+'?.dataset.ready==="true"',24000);
  const submit=async message=>{
    await agent.set(compose,message);
    await agent.click(preview);
  };
  const send=async(tool,message)=>{
    await agent.set(t('workspace-assistant'),tool);
    await agent.until(q(t('agent-status'))+'?.dataset.tool==="'+tool+'"');
    await submit(message);
    await agent.until(q(t('agent-send'))+'?.disabled');
    await agent.snap('blockout-approve-'+tool);
    await agent.click('.wa-review [role=switch]');
    await agent.click(t('agent-send'));
  };
  const fits=async(api,selector)=>assert.ok(await api.run('(e=>e.scrollWidth<=e.clientWidth+2)('+q(selector)+')'),selector+' overflowed');
  try{
    await agent.until(q(mode('blockout'))+'?.ariaPressed==="true"');
    await child.size(420,700);
    await agent.until('document.documentElement.lang==="th"');
    await agent.snap('blockout-local');
    await agent.click('.aw-direct-row button');
    assert.match(await agent.run(q(compose)+'.value'),/โรงหนัง.*4 ช็อต 10 วินาที/);
    await agent.snap('blockout-example');
    await agent.click(preview);
    await ready();
    assert.equal(await main.run('document.querySelectorAll("[data-preview-shot]").length'),4);
    assert.deepEqual(await current(),original);
    await main.snap('blockout-first');
    await main.key('Space',' ');
    await main.until('Number('+q(review)+'.dataset.frame)>0');
    await main.key('Space',' ');
    await main.click('[data-preview-shot="1"]');
    const start=Number(await main.run(q(review)+'.dataset.frame'));
    await main.click(t('blockout-play'));await wait(460);await main.click(t('blockout-play'));
    assert.ok(Number(await main.run(q(review)+'.dataset.frame'))>start,'Preview playback did not advance');
    await api.size(960,620);await fits(main,review);
    await main.snap('blockout-small');
    await api.size(1380,874);
    await main.click(back);await main.until('!'+q(review));
    assert.deepEqual(await current(),original);
    assert.equal((await calls()).length,0);
    console.log('Local 3D draft, playback, shot seek, cancel and no writes OK');
    await main.click('.studio-theme');
    await agent.until('!'+q(preview)+'.disabled');
    await main.snap('blockout-toolbar');
    await child.size(335,670);await fits(agent,'.aw-main');await agent.snap('blockout-narrow');
    await child.size(420,700);
    await writeFile(join(home,'release'),'1');
    await send('codex',sample);
    await ready();
    await main.snap('blockout-draft');
    assert.deepEqual(await current(),original);
    assert.deepEqual(Object.keys((await calls())[0].send).sort(),['context','direction']);
    await main.click(accept);
    await main.until('!'+q(review));
    const initial=await saved(s=>s?.title===fixture.blockout.title);
    assert.equal(initial.shots.length,4);
    assert.equal(initial.shots[1].aimLock.targetId,initial.extras[0].id);
    assert.equal(initial.shots[1].start.mm,35);
    const frame=Math.round(initial.fps*3.5);
    await main.set('.camera-lab .scrub',String(frame));
    await agent.click(mode('reframe'));
    await agent.until(q('.aw-direct-row')+'?.innerText.includes("F'+frame+'")');
    await send('claude','ลดกล้องลงระดับล้อ ตามรถไป');
    await ready();
    await main.until(q(review)+'.dataset.kind==="reframe"');
    assert.equal(Number(await main.run(q(review)+'.dataset.frame')),frame);
    const log=await calls();
    assert.equal(log.length,2);
    assert.equal(log[1].send.context.selected.frame,frame);
    assert.equal(log[1].send.context.selected.shot,2);
    assert.equal(log[1].send.context.selected.subject,'car');
    assert.doesNotMatch(JSON.stringify(log[1]),/มะลิ|รถสีแดง|รถเที่ยวสุดท้าย|รถแล่นผ่านไป|หน้าโรงหนัง|คืนก่อนโรงหนังปิด|library|versionId|projectId/);
    assert.deepEqual(await current(),initial);
    await main.snap('blockout-revised');
    await main.click('[data-blockout-view=before]');
    assert.equal(await main.run(q(accept)+'.disabled'),true);
    await main.snap('blockout-before');
    await main.click('[data-blockout-view=after]');await main.click(accept);
    const after=await saved(s=>s?.shots[1]?.start.mm===24);
    assert.equal(after.id,initial.id);
    assert.deepEqual(after.extras,initial.extras);
    assert.deepEqual(after.shots.map(k=>[k.id,k.frameCount]),initial.shots.map(k=>[k.id,k.frameCount]));
    for(const i of [0,2,3])assert.deepEqual(after.shots[i],initial.shots[i]);
    await main.click('.camera-lab .lab-head [aria-label="ย้อนกลับ"]');
    const restored=await saved(s=>s?.shots[1]?.start.mm===35);
    assert.deepEqual(restored,initial);
    // Target an actor while the camera tracks the car. The selected actor
    // moves outside that frame, so inspect it without moving the shot rig.
    await main.click('.camera-lab aside .tabs button:nth-child(2)');
    await main.set('.object-plan-picker select','-2');
    await main.click(t('open-object-agent'));
    await agent.until(q(mode('object'))+'?.ariaPressed==="true"');
    await agent.until(q('.aw-direct-row')+'?.innerText.includes("F'+frame+'")');
    await agent.set(t('workspace-assistant'),'mediakie');
    await submit('ทำท่าวิ่ง หันหากล้อง');
    await ready();
    await main.until(q(review)+'.dataset.kind==="object"');
    await main.snap('object-local');
    await main.click(back);
    await main.until('!'+q(review));
    assert.equal((await calls()).length,2);
    assert.deepEqual(await current(),initial);
    await send('codex','ให้ตัวที่เลือกวิ่งกระโดดแล้วหยุด หันตามกล้อง');
    await ready();
    const third=(await calls())[2].send;
    assert.equal(third.context.kind,'object');
    assert.equal(third.context.selected.kind,'actor');
    assert.equal(third.context.selected.frame,frame);
    assert.doesNotMatch(JSON.stringify(third),/มะลิ|รถสีแดง|รถเที่ยวสุดท้าย|หน้าโรงหนัง|library|projectId|targetId|itemId/);
    assert.deepEqual(await current(),initial);
    await main.click('[data-inspect=object]');
    await main.until(q('[data-inspect=object]')+'.ariaPressed==="true"');
    await main.snap('object-inspect');
    await main.click('[data-blockout-view=before]');
    assert.equal(await main.run(q(accept)+'.disabled'),true);
    await main.click('[data-blockout-view=after]');
    await main.click(accept);
    const animated=await saved(s=>s?.actorControl?.faceCamera);
    assert.equal(animated.actorControl.pose[1].value,'run');
    assert.ok(Math.abs(animated.actorMotion[1].offset[1]-7)<1e-7);
    assert.deepEqual(animated.shots,initial.shots);
    assert.deepEqual(animated.extras,initial.extras);
    await main.click('.camera-lab .lab-head [aria-label="ย้อนกลับ"]');
    assert.deepEqual(await saved(s=>s&&!s.actorControl),initial);
    await agent.click(t('agent-window-close'));
    assert.equal(api.issues.length,0);
    assert.ok(!child.requests.some(({url})=>url.startsWith('https:')||url.includes('/generate')));
    console.log('CLI fixtures, consent, review, apply, privacy, unchanged adjacent shots, persisted Undo OK');
  }catch(e){
    await main.snap('blockout-failure');await child.snap('blockout-agent-failure').catch(()=>{});
    console.error('Agent:',await agent.run('document.body.innerText.slice(0,500)').catch(()=>'closed'));throw e;
  }finally{child.close();}
}
