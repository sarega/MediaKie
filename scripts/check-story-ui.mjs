import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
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
  const media=await fetch(endpoint+'/assets/import',{method:'POST',headers:{'X-File-Name':'Clock.wav','Content-Type':'audio/wav',
    'X-Library-Revision':String((await read()).revision)},body:clockWav()});
  assert.ok(media.ok,await media.text().then(s=>s.slice(0,170)));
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
  if(process.env.STORY_SAMPLE){
    await writeFile(join(process.env.STORY_SAMPLE,'story.json'),JSON.stringify(await read(),null,2));
  }
}
