import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkDesignUI(host,{cmd,run,wait,snap,size,issues,requests},projectId) {
  const endpoint = host+'/api/projects/'+projectId;
  const read = async ()=>(await fetch(endpoint+'/production')).json();
  const get = selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const all = selector=>'[...document.querySelectorAll('+JSON.stringify(selector)+')]';
  const test = name=>'[data-testid="'+name+'"]';
  const until = async (expression,timeout=10000)=>{
    for (const end=Date.now()+timeout;Date.now()<end;){
      if (issues.length) throw Error(issues[0]?.slice(0,400));
      if (await run('!!('+expression+')')) return;
      await wait(100);
    }
    await snap('drawing-failure');
    throw Error('Timeout '+expression+' '+await run('document.body.innerText.slice(-830)'));
  };
  const click = async selector=>{
    const el = get(selector);
    await until(el+' && !'+el+'.matches(":disabled")');
    await run(el+'.click()');
    await wait(125);
  };
  const set = async (selector,value)=>{
    const el = get(selector);
    await until(el);
    await run('(()=>{const el='+el+';Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+
      JSON.stringify(String(value))+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}))})()');
    await wait(120);
  };
  const ready = ()=>until(get('[data-testid=sketch-canvas][data-ready=true]'));
  const project = '[aria-label="Current project"]';
  const chooseProject = async ()=>{
    await until(get(project));
    if (await run(get(project)+'.value')!==projectId) await set(project,projectId);
    await until(get(project)+'.value==='+JSON.stringify(projectId));
    await until(get('[data-workshop-view="draft"]'));
    if (await run(get('[data-workshop-view="draft"]')+'.ariaPressed!=="true"'))await click('[data-workshop-view="draft"]');
    await ready();
  };
  const save = async ()=>{
    const button = '[aria-label="Save project"]';
    if (await run('!'+get(button)+'.matches(":disabled")')) await click(button);
    await until('!'+get(button)+'.matches(":disabled") && '+get('.production-status')+'.textContent==="Saved to project"');
    await wait(250);
  };
  const drag = async (a,b,c,d)=>{
    const rect = await run('(()=>{const e='+get(test('sketch-canvas'))+';e.scrollIntoView({block:"center"});return e.getBoundingClientRect().toJSON()})()');
    const point = async(type,x,y)=>cmd('Input.dispatchMouseEvent',{type,
      x:rect.x+x*rect.width/1200,y:rect.y+y*rect.height/800,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    await point('mousePressed',a,b);
    for(let i=1;i<=8;i++)await point('mouseMoved',a+(c-a)*i/8,b+(d-b)*i/8);
    await point('mouseReleased',c,d);
    await wait(180);
  };
  const geometry = async ()=>{
    const widths = await run('[document.documentElement,...document.querySelectorAll(".draft-workshop,.dw-head,.dw-body,.dw-center,.dw-left,.dw-right,.dw-source,.dw-viewport,.dw-section")].map(e=>[e.className,e.clientWidth,e.scrollWidth]).filter(a=>a[2]>a[1]+3)');
    assert.deepEqual(widths,[]);
    const area = await run(get('.dw-paper canvas')+'.getBoundingClientRect().toJSON()');
    assert.ok(area.width>238 && Math.abs(area.width/area.height-1.5)<.02,JSON.stringify(area));
    assert.ok(await run('(()=>{const rail=document.querySelector(".dw-right"); rail.scrollTop=rail.scrollHeight; return rail.scrollTop+rail.clientHeight>=rail.scrollHeight-2})()'));
    await run('document.querySelector(".dw-right").scrollTop=0');
  };
  await chooseProject();
  await size(1280,800);
  const visible = selector=>run(get(selector)+'.getClientRects().length>0');
  assert.ok(await visible(test('sketch-note')));
  assert.equal(await visible('.dw-right'),false);
  await snap('drawing-idea');
  await click('[data-step=sketch]');
  assert.ok(await visible(test('sketch-canvas')));
  assert.equal(await visible('.dw-left'),false);
  await snap('drawing-empty');
  await click('[data-step=review]');
  assert.ok(await visible(test('local-study')));

  await click(test('all-tools'));
  await geometry();
  assert.equal((await read()).studio?.development,undefined,'Visiting a blank drawing must not save it.');
  await click(test('sketch-example'));
  await until(all('[data-source]')+'.length===2');
  await ready();
  await set(test('design-name'),'โปสเตอร์โรงหนังแสงดาว');
  await set(test('sketch-note'),'ค่ำคืนสุดท้ายก่อนโรงหนังปิด');
  await set(test('sketch-direction'),'เก็บเส้นเรือไว้ ลองวางดวงจันทร์สองตำแหน่ง');
  await save();
  await geometry();
  await snap('drawing-sample');
  await click('[data-step=review]');
  await snap('drawing-review');
  assert.ok(await visible(test('approve-design')));
  await click(test('all-tools'));
  const sample = await read();
  assert.equal(sample.assets.length,2);
  assert.equal(sample.studio.development.items[0].versions[0].sources[1].role,'palette');
  assert.equal(await run(get(test('local-treatment'))+'.value'),'moon');
  await click(test('local-study'));
  await until(get('[data-version="3"]'));
  await click('[data-version="3"]');
  await ready();
  await click('[data-tool=moon]');
  await drag(890,192,780,235);
  await click(test('compare-design'));
  await until(get('.dw-compare'));
  await snap('drawing-compare');
  await click(test('compare-design'));
  await click('[data-tool=draw]');
  await set('.dw-tools input[type=color]','#17354c');
  await set('.dw-range input','7');
  await drag(360,676,712,676);
  await click('[data-tool=crop]');
  await drag(120,65,1080,735);
  await until(get('.dw-crop'));
  const cropHeight = get('.dw-crop label:nth-child(4) input');
  await run(cropHeight+'.focus()');
  for (const digit of '670') await cmd('Input.insertText',{text:digit});
  await run(cropHeight+'.blur()');
  assert.equal(await run(cropHeight+'.value'),'670');
  await set(test('approval-role'),'surface');
  await snap('drawing-marked');
  await save();
  const pending=await read();
  const item=pending.studio.development.items[0];
  assert.equal(item.versions.length,3);
  const [base,a,b]=item.versions;
  assert.equal(a.parentId,base.id);
  assert.equal(b.parentId,base.id);
  assert.equal(a.proposal.requestId,b.proposal.requestId);
  assert.equal(a.moon.x,310);
  assert.ok(Math.abs(b.moon.x-780)<6);
  assert.equal(b.strokes.length,base.strokes.length+1);
  assert.equal(b.approval,undefined);
  assert.equal(pending.assets.length,2,'Draft A/B must not create Library assets.');
  assert.ok(Math.abs(b.crop.width-960)<6 && Math.abs(b.crop.height-670)<6);
  await click(test('approve-design'));
  await until(get(test('approved-sketch'))+'?.naturalWidth');
  const sampleY = b.strokes.at(-1).points[1]-b.crop.y;
  const raster = await run('(()=>{const img='+get(test('approved-sketch'))+';const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const g=canvas.getContext("2d");g.drawImage(img,0,0);return [canvas.width,canvas.height,...g.getImageData(canvas.width/2,'+sampleY+',1,1).data]})()');
  assert.deepEqual(raster,[b.crop.width,b.crop.height,23,53,76,255]);
  await click(test('new-board-shot'));
  await click(test('new-board-shot'));
  await click(test('pin-design'));
  await until(all('[data-linked="true"]')+'.length===2');
  await save();
  await snap('drawing-approved');
  const pinned=await read();
  const approval=pinned.studio.development.items[0].versions[2].approval;
  assert.equal(approval.role,'surface');
  assert.equal(pinned.assets.length,3);
  assert.equal(pinned.assets[0].id,approval.assetId);
  assert.match(pinned.assets[0].name,/โปสเตอร์โรงหนังแสงดาว/);
  for(const shot of pinned.studio.shots)assert.deepEqual(shot.workshopUses,[{approvalId:approval.id,send:false}]);
  if (process.env.WORKSHOP_SNAPSHOTS) {
    const example = await fetch(endpoint+'/export');
    assert.ok(example.ok);
    const zip = Buffer.from(await example.arrayBuffer());
    const check = await fetch(host+'/api/project-archives/inspect',{
      method:'POST',headers:{'Content-Type':'application/zip'},body:zip,
    });
    assert.ok(check.ok && (await check.json()).hasChecksum);
    await writeFile(join(process.env.WORKSHOP_SNAPSHOTS,'Workshop-Cinema-Poster.kaiproject.zip'),zip);
  }
  console.log('Local A/B, editable moon, approval raster and two Board links passed');

  const saveCatalog = async(path,body,method='POST')=>fetch(endpoint+path,{
    method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  for (const asset of pinned.assets){
    const result=await saveCatalog('/assets/delete-many',{revision:pinned.revision,assetIds:[asset.id]});
    assert.equal(result.status,409);
    assert.match((await result.json()).error,/Workshop/);
  }
  const forged=structuredClone(pinned.studio);
  forged.development.items[0].versions[2].crop.width--;
  const altered=await saveCatalog('/studio',{revision:pinned.revision,studio:forged},'PUT');
  assert.equal(altered.status,400);
  const png=Buffer.from(await (await fetch(host+pinned.assets[0].url)).arrayBuffer());
  const sendApproval=async(revision,versionId)=>fetch(endpoint+'/assets/import',{
    method:'POST',body:png,headers:{'Content-Type':'image/png','X-Library-Revision':String(revision),
      'X-Workshop-Version':versionId,'X-Workshop-Role':'design','X-File-Name':'again.png'},
  });
  assert.equal((await sendApproval(pending.revision,b.id)).status,409);
  assert.equal((await sendApproval(pinned.revision,b.id)).status,409);
  assert.deepEqual(await read(),pinned);
  await click(test('sketch-undo'));
  await until(all('[data-linked=true]')+'.length===0');
  await click(test('sketch-redo'));
  await until(all('[data-linked=true]')+'.length===2');
  await click('[data-unlink-shot]');
  await until(all('[data-linked=true]')+'.length===1');
  await click(test('sketch-undo'));
  await until(all('[data-linked=true]')+'.length===2');
  await click('[data-open-shot]');
  await until(get(test('shot-workshop-uses')));
  const consent=test('shot-workshop-uses')+' [role=switch]';
  assert.equal(await run(get(consent)+'.ariaChecked'),'false');
  await click(consent);
  assert.equal(await run(get(consent)+'.ariaChecked'),'true');
  await save();
  await snap('drawing-board');
  await click(test('shot-workshop-uses')+' button[title="Open in Workshop"]');
  await until(get(test('fork-approval')));
  await click(test('fork-approval'));
  await ready();
  await until(get('[data-version="4"][aria-pressed=true]'));
  await drag(120,180,240,320);
  await save();
  const forked=await read();
  const fresh=forked.studio.development.items[0].versions[3];
  assert.equal(fresh.parentId,b.id);
  assert.equal(fresh.approval,undefined);
  assert.deepEqual(forked.studio.development.items[0].versions[2],pinned.studio.development.items[0].versions[2]);
  assert.equal(fresh.strokes.length,b.strokes.length+1);
  assert.equal(forked.studio.shots[0].workshopUses[0].send,true);
  assert.equal(forked.studio.shots[1].workshopUses[0].send,false);
  const wrongArea=await fetch(endpoint+'/assets/import',{
    method:'POST',body:Buffer.from(await (await fetch(host+pinned.assets[1].url)).arrayBuffer()),
    headers:{'Content-Type':'image/png','X-Library-Revision':String(forked.revision),
      'X-Workshop-Version':fresh.id,'X-Workshop-Role':'wardrobe','X-File-Name':'bad-area.png'},
  });
  assert.equal(wrongArea.status,400);
  assert.deepEqual(await read(),forked);
  await cmd('Page.reload',{ignoreCache:true});
  await wait(1150);
  await chooseProject();
  await click(test('all-tools'));
  await until(get('[data-version="4"][aria-pressed=true]'));
  const keyboard = async (key,code,modifiers=0)=>{
    await cmd('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code,modifiers});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key,code,modifiers});
    await wait(180);
  };
  await keyboard('z','KeyZ',2);
  await save();
  assert.equal((await read()).studio.development.items[0].versions[3].strokes.length,b.strokes.length);
  await keyboard('z','KeyZ',10);
  await save();
  assert.deepEqual((await read()).studio,forked.studio);
  const archive=await fetch(endpoint+'/export');
  assert.equal(archive.status,200);
  const imported=await fetch(host+'/api/project-archives/import?mode=new',{
    method:'POST',headers:{'Content-Type':'application/zip'},body:Buffer.from(await archive.arrayBuffer()),
  });
  assert.equal(imported.status,200,await imported.clone().text());
  const copy=(await imported.json()).project.id;
  const restored=await (await fetch(host+'/api/projects/'+copy+'/production')).json();
  assert.deepEqual(restored.studio.development,forked.studio.development);
  assert.deepEqual(restored.studio.shots,forked.studio.shots);
  assert.ok(restored.assets.every(a=>a.url.startsWith('/projects/'+copy+'/library/')));
  assert.deepEqual(Buffer.from(await (await fetch(host+restored.assets[0].url)).arrayBuffer()),png);
  console.log('Frozen version, protected files, per-shot permission, reload, keyboard undo/redo and portable archive passed');

  await click('[data-workshop-view=camera]');
  await until(get('.camera-lab .thumbnail img'),18000);
  await click('[data-workshop-view=draft]');
  await ready();
  await click(test('add-design'));
  await set(test('design-name'),'ภาพที่ 2');
  await set(test('sketch-note'),'A quiet room, golden hour');
  await click(test('sketch-library'));
  await until(all('.dw-pictures button')+'.length===3');
  await click('.dw-pictures button:nth-child(2)');
  await click('.dw-pictures button:nth-child(3)');
  await click(test('add-library-images'));
  await until(all('[data-source]')+'.length===2');
  await click(test('clear-sources'));
  assert.equal(await run(all('[data-source][aria-pressed=true]')+'.length'),0);
  assert.equal(await run(get(test('local-study'))+'.matches(":disabled")'),true);
  await click('.dw-source:nth-child(1) [data-source]');
  await click('.dw-source:nth-child(2) [data-source]');
  await set(test('sketch-direction'),'จัดวางภาพ');
  assert.equal(await run(get(test('local-treatment'))+'.value'),'layout');
  await click(test('local-study'));
  await click('[data-version="3"]');
  await ready();
  await save();
  const second=await read();
  assert.equal(second.studio.development.items[1].versions[2].layout,'inset');
  assert.equal(second.studio.development.items[1].versions[2].proposal.note,'A quiet room, golden hour');
  assert.deepEqual(second.studio.shots,forked.studio.shots);
  await click('.production-bar button[aria-label="Open settings"]');
  await set('[aria-label="Interface language"]','th');
  await click('.settings-save');
  await until('document.documentElement.lang==="th" && !document.querySelector(".settings-dialog")');
  await size(1280,720);
  await geometry();
  await snap('drawing-thai');
  await set(test('design-list'),pinned.studio.development.items[0].id);
  await click('[data-version-tab=approved]');
  await until(get(test('approved-sketch'))+'?.naturalWidth');
  await size(1440,900);
  await click('[aria-label="บันทึกโปรเจกต์"]');
  await until(get('.production-status')+'.textContent==="บันทึกในโปรเจกต์แล้ว"');
  await snap('drawing-approved-thai');
  await set(test('design-list'),second.studio.development.items[1].id);
  await ready();
  assert.equal(await run(get(test('design-name'))+'.value'),'ภาพที่ 2');
  assert.ok(await run(get(test('local-study'))+'.innerText.includes("แบบร่าง")'));
  for(const panel of ['sources','review'])await click('[data-panel='+panel+']');
  assert.equal(await run(all('.dw-body aside')+'.length'),0);
  for(const panel of ['review','sources'])await click('[data-panel='+panel+']');
  await size(1024,700);
  await geometry();
  await snap('drawing-small');
  await size(390,844);
  await geometry();
  await snap('drawing-narrow');
  await size(1440,900);
  await click('.production-bar button[aria-label="เปิดการตั้งค่า"]');
  await set('[aria-label="ภาษาหน้าจอ"]','en');
  await click('.settings-save');
  await until('document.documentElement.lang==="en" && !document.querySelector(".settings-dialog")');
  await click('[aria-label="Toggle navigation sidebar"]');
  await click('[data-workspace-page="Library"]');
  const here='Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="This project")';
  await until(here);
  await run(here+'.click()');
  await click('article [aria-label="Select Coastline.png"]');
  await click('article [aria-label="Select Cinema colors.png"]');
  await click(test('library-sketch'));
  await ready();
  await until(all('[data-source]')+'.length===2');
  await save();
  const launched=await read();
  assert.equal(launched.studio.development.items.length,3);
  assert.deepEqual(launched.studio.development.items[2].versions[0].sources.map(s=>s.assetId),[pinned.assets[2].id,pinned.assets[1].id]);
  assert.equal(launched.assets.length,3);
  console.log('Camera switch, two images and note, deselection, EN/TH, compact panels and direct Library entry passed');
  await click(test('add-design'));
  const addImages = async (type,colors)=>{
    const data = JSON.stringify(colors);
    await run('(async()=>{const dt=new DataTransfer(); for(const color of '+data+'){'+
      'const c=document.createElement("canvas"); c.width=120;c.height=80;const g=c.getContext("2d");'+
      'g.fillStyle=color;g.fillRect(0,0,c.width,c.height);const b=await new Promise(r=>c.toBlob(r));'+
      'dt.items.add(new File([b],color+".png",{type:"image/png"}));}'+
      (type==='drop' ? get(test('sketch-canvas'))+'.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}))'
        : type==='paste' ? 'window.dispatchEvent(new ClipboardEvent("paste",{cancelable:true,clipboardData:dt}))'
        : 'const i='+get(test('sketch-files'))+';i.files=dt.files;i.dispatchEvent(new Event("change",{bubbles:true}))')+
      '})()');
    await until('!'+get(test('sketch-files'))+'.matches(":disabled")');
  };
  await addImages('drop',['red','blue']);
  await until(all('[data-source]')+'.length===2');
  await addImages('paste',['green']);
  await until(all('[data-source]')+'.length===3');
  await addImages('picker',['gold']);
  await until(all('[data-source]')+'.length===4');
  await ready();
  await set('.dw-source:nth-child(4) select','reference');
  await click('.dw-source:nth-child(3) [data-source]');
  await set(test('sketch-note'),'Keep red on the left');
  await set(test('sketch-direction'),'warm/cool light');
  await drag(200,200,500,200);
  await click('[data-tool=erase]');
  await drag(315,200,315,200);
  await click('[data-tool=draw]');
  await drag(200,200,550,200);
  await click(test('local-study'));
  await ready();
  await save();
  const files=await read();
  const latest=files.studio.development.items.at(-1);
  assert.equal(latest.versions[0].strokes.length,1);
  assert.equal(latest.versions[2].proposal.sources.length,3);
  assert.ok(latest.versions[2].proposal.sources.every(s=>s.enabled));
  assert.deepEqual(latest.versions.map(v=>v.look),['natural','warm','cool']);
  await click('[data-version="3"]');
  await click(test('approve-design'));
  await until(get(test('approved-sketch'))+'?.naturalWidth===1200');
  assert.equal(await run(get(test('approved-sketch'))+'.naturalHeight'),800);
  await click(test('fork-approval'));
  await ready();
  await set(test('design-name'),'Unsaved while another view changes');
  const snapshot=await read();
  const changed=await saveCatalog('/studio',{
    revision:snapshot.revision,studio:{...snapshot.studio,brief:'Saved by another editor'},
  },'PUT');
  assert.equal(changed.status,200);
  await click(test('approve-design'));
  await until('document.body.innerText.includes("saved scene changed in another editor")');
  const guarded=await read();
  assert.equal(guarded.studio.brief,'Saved by another editor');
  assert.equal(guarded.assets.length,snapshot.assets.length);
  assert.equal(await run(get(test('design-name'))+'.value'),'Unsaved while another view changes');
  // Startup and reload may read the local job history. Never enqueue, price
  // a generation or contact another origin, even for interface fonts.
  assert.deepEqual(requests.filter(r=>!r.url.startsWith(host+'/') ||
    (/\/api\/(?:generate|generation\/(?:jobs|estimate)|upload-temp|agent\/run)/.test(r.url)
      && !(r.method==='GET' && r.url===host+'/api/generation/jobs'))),[]);
  console.log('Drop/paste/files, erasing ink, full approval, stale editor guard and local-only requests passed');
}
