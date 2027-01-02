import assert from 'node:assert/strict';
import {driver} from './check-agent-window-ui.mjs';
import {setTimeout as wait} from 'node:timers/promises';
const t=id=>'[data-testid="'+id+'"]';
const get=s=>'document.querySelector('+JSON.stringify(s)+')';
const sel=s=>get(t(s));
const name=text=>'[aria-label="'+text+'"]';
async function loaded({until,run}){
  await until(get('[data-workshop-view="camera"]'));
  await run(get('[data-workshop-view="camera"]')+'.click()');
  await until('document.querySelector(".camera-lab .thumbnail img")',20000);
}
export async function approveEngine(api,id,timeout=50000){
  const {click,until,run}=driver(api);
  const toggle='[data-engine="'+id+'"] [role=switch]';
  if(id==='blood')await until(sel('compiler-space')+'?.innerText.includes("1578.0 MiB")');
  const ready=get(toggle)+'?.getAttribute("aria-checked")';
  const alert=get(t('engine-manager')+' [role=alert]');
  async function state(value,ms){
    await until(ready+'==="'+value+'" || '+alert,ms);
    const message=await run(alert+'?.innerText');
    if(message)throw Error(id+' install or activation failed · '+message);
  }
  await click(t(id+'-install'));await click(t('engine-confirm'));
  try{
    await state('false',timeout);
    await click(toggle);await click(t('engine-confirm'));
    await state('true',timeout);
    await until('!'+get(t('engine-manager')+' [role=status]'));
  }catch(e){console.log(await run(sel('engine-manager')+'.innerText.slice(-1600)'));throw e;}
}
async function saved(read,fn){
  let data;
  for(let i=0;i<80;i++){
    data=await read();
    if(fn(data))return data;
    await wait(110);
  }
  throw Error('Save not observed '+JSON.stringify(data.studio?.workshop?.scenes[0]?.extras).slice(-440));
}
async function cameraUI(api,read,full){
  const ui=driver(api),{run,click,until,set,snap}=ui;
  await loaded(ui);
  const ready=sel('camera-lab-monitor')+'?.dataset.setReady==="true"';
  // Inspect the actual camera buffer. The main car fills this crop and
  // hides the extra model. A solid orange proxy has no dark wheels/windows.
  const inspectCar=async label=>{
    await until(ready);
    const pixels=await run(`(()=>{
      const frame=document.createElement('canvas');frame.width=320;frame.height=180;
      const ctx=frame.getContext('2d');ctx.drawImage(${sel('camera-lab-monitor')},0,0,320,180);
      const rgb=ctx.getImageData(133,80,112,60).data;
      let dark=0,body=0;
      for(let i=0;i<rgb.length;i+=4){
        const [r,g,b]=[rgb[i],rgb[i+1],rgb[i+2]];
        if(r<70&&g<88&&b<116&&rgb[i+3]>0)dark++;
        if(r>100&&r>g*1.4&&r>b*1.4)body++;
      }
      return {dark,body};
    })()`);
    await snap(label);
    assert.ok(pixels.dark>200&&pixels.body>200,'Expected the primary vehicle mesh '+JSON.stringify(pixels));
    console.log('PASS Blockout vehicle body and dark details',label,pixels);
  };
  const before=await read();
  const open=async()=>{await click(name('Export files'));await click(t('camera-bloodshot'));await until(sel('scene-preset'));};
  await open();
  assert.equal(await run(sel('scene-preset')+'.value'),'camera');
  if(!full)await until(sel('stage-render')+'?.innerText.includes("Engine Manager")');
  await set(t('scene-preset'),'runabout');
  await set('[data-control=turn]','-35');
  await click(t('engine-render'));
  await until(sel('engine-preview')+'?.querySelector("img")?.naturalWidth===960',40000);
  await set('[data-control=truck]','1.5');
  assert.equal(await run(sel('engine-save')+'.disabled'),true);
  await set(t('scene-profile'),'glb');
  await click(t('engine-render'));
  await until(sel('engine-preview')+'?.querySelector("canvas")',40000);
  assert.equal(await run('!!document.querySelector(".mk-compare figure:first-child img")'),true);
  assert.deepEqual(await read(),before);
  await run(sel('engine-preview')+'.scrollIntoView({block:"nearest"})');
  await wait(400);
  await snap('camera-glb-preview');
  await click(t('engine-save'));
  const library=await saved(read,l=>l.assets.some(a=>a.sceneModel));
  assert.deepEqual(library.studio,before.studio);
  const model=library.assets.find(a=>a.sceneModel);
  assert.equal(model.sceneModel.triangles,9436);
  assert.equal(library.sceneSources[0].spec.turn,-35);
  await until('!'+sel('engine-save'));
  await click(t('scene-dialog')+' '+name('Close'));
  console.log('PASS B1 study, compare actual GLB, explicit save, prior timeline unchanged');
  const objects=async()=>{
    await until('[...document.querySelectorAll(".camera-lab button")].some(b=>b.innerText.trim()==="Objects")');
    await run('[...document.querySelectorAll(".camera-lab button")].find(b=>b.innerText.trim()==="Objects").click()');
  };
  await objects();
  await click(t('object-library'));
  const preset='archive:'+model.id;
  await click('[data-preset="'+preset+'"]');
  const first=await saved(read,l=>l.studio.workshop?.scenes[0].extras.length===1);
  const placed=first.studio.workshop.scenes[0].extras[0];
  assert.equal(placed.kit,'glb');assert.ok(placed.modelUrl.includes(model.contentDigest));
  await click('details:has([aria-label="Travel X"]) > summary');
  await set(name('Travel X'),'1.5');
  const move=await saved(read,l=>l.studio.workshop.scenes[0].extras[0].dx===1.5);
  assert.equal(move.studio.workshop.scenes[0].extras[0].id,placed.id);
  await set(name('Select object'),'-1');
  await set(t('replace-project-model'),preset);
  const main=await saved(read,l=>l.studio.workshop.scenes[0].prop.type==='glb');
  assert.equal(main.studio.workshop.scenes[0].glbUrl,placed.modelUrl);
  await open();
  await set(t('scene-sources'),model.sceneRender.source.id+'/1');
  assert.equal(await run(get('[data-control=turn]')+'.value'),'-35');
  await set('[data-control=width]','1.2');
  await set(t('scene-profile'),'glb');
  await click(t('engine-render'));
  await until(sel('engine-preview')+'?.querySelector("canvas")',40000);
  await click(t('engine-save'));
  const revised=await saved(read,l=>l.sceneSources.length===2);
  await until('!'+sel('engine-save'));
  const replacement=revised.assets.find(a=>a.sceneRender?.source?.revision===2);
  assert.ok(replacement&&replacement.contentDigest!==model.contentDigest);
  assert.equal(replacement.sceneRender.source.id,model.sceneRender.source.id);
  assert.deepEqual(revised.studio,main.studio);
  await click(t('scene-dialog')+' '+name('Close'));
  await set(name('Select object'),'0');
  await until(get(t('replace-project-model')+' option[value="archive:'+replacement.id+'"]'));
  await set(t('replace-project-model'),'archive:'+replacement.id);
  const changed=await saved(read,l=>l.studio.workshop.scenes[0].extras[0].modelUrl.includes(replacement.contentDigest));
  const extra=changed.studio.workshop.scenes[0].extras[0];
  assert.equal(extra.dx,1.5);assert.equal(extra.id,placed.id);
  assert.equal(changed.studio.workshop.scenes[0].glbUrl,placed.modelUrl);
  await inspectCar('camera-glb-placed');
  const undo='[aria-label="Undo"]';
  if(await run('!!'+get('.camera-lab '+undo))){
    await click('.camera-lab '+undo);
    await saved(read,l=>l.studio.workshop.scenes[0].extras[0].modelUrl===placed.modelUrl);
  }
  console.log('PASS Library GLB on main prop and extra, derivative v2, explicit replace, independent IDs and motion');
  if(full){
    const independent=before.assets.find(a=>a.name==='Independent.glb');
    await set(name('Select object'),'0');
    await set(t('replace-project-model'),'archive:'+independent.id);
    const rotated=await saved(read,l=>l.studio.workshop.scenes[0].extras[0].modelUrl.includes(independent.contentDigest));
    assert.equal(rotated.studio.workshop.scenes[0].extras[0].id,placed.id);
    await inspectCar('stage-blockout');
    await open();
    await set('[data-control=energy]','72');
    await set(t('scene-profile'),'still');
    await click(t('engine-render'));await click(t('scene-minimize'));
    await until(sel('scene-resume'));
    assert.equal(await run('document.querySelector(".mk-scene").open'),false);
    await until(sel('scene-resume')+'.innerText.includes("Open")',430000);
    await click(t('scene-resume'));
    await until(sel('engine-preview')+'?.querySelector("img")?.naturalWidth===960');
    await run(sel('engine-preview')+'.scrollIntoView({block:"nearest"})');
    await snap('stage-render');
    await click(t('engine-save'));
    const stage=await saved(read,l=>l.sceneSources.some(s=>s.spec.preset==='camera'));
    const spec=stage.sceneSources.at(-1).spec;
    assert.equal(spec.look.energy,72);
    assert.equal(spec.objects.filter(o=>o.assetId).length,2);
    assert.ok(spec.objects.some(o=>o.assetId===independent.id&&o.assetDigest===independent.contentDigest));
    await until('!'+sel('engine-save'));
    // Reuse the compiled camera film, preserving both editable imported
    // models as well as the exact shot that produced the new static model.
    const source=stage.sceneSources.at(-1);
    await set(t('scene-profile'),'glb');await click(t('engine-render'));
    await until(sel('engine-preview')+'?.querySelector("canvas")',40000);
    await click(t('engine-save'));
    const exported=await saved(read,l=>l.assets.some(a=>a.sceneModel&&a.sceneRender.source.id===source.id));
    const snapshot=exported.assets.find(a=>a.sceneModel&&a.sceneRender.source.id===source.id);
    assert.deepEqual(exported.sceneSources,stage.sceneSources);
    assert.deepEqual(exported.studio,stage.studio);
    assert.ok(snapshot.sceneModel.triangles>model.sceneModel.triangles);
    await until('!'+sel('engine-save'));
    await click(t('scene-dialog')+' '+name('Close'));
    await click(t('object-library'));
    await click('[data-preset="archive:'+snapshot.id+'"]');
    const placedShot=await saved(read,l=>l.studio.workshop.scenes[0].extras.some(e=>e.modelUrl?.includes(snapshot.contentDigest)));
    assert.deepEqual(placedShot.sceneSources,stage.sceneSources);
    assert.equal(placedShot.studio.workshop.scenes[0].extras.length,2);
    console.log('PASS desktop Camera Lab background compile, approved Metal still, static GLB from the same source, and reimport',snapshot.sceneModel);
  }
  assert.deepEqual((await read()).studio.sequence,before.studio.sequence);
  assert.ok(!api.requests.some(r=>r.method==='POST'&&/\/generate(?:$|\/)/.test(r.url)));
}
export async function checkSceneDesktop(api,read,full){
  try{await cameraUI(api,read,full);}
  catch(e){
    console.error(await api.run('document.body.innerText.slice(-900)').catch(()=>'Camera Lab was unavailable for diagnostics.'));
    throw e;
  }
}
export async function checkCinemaUI(api,read,mode){
  const ui=driver(api),{run,click,until,set}=ui;
  try{
    await loaded(ui);
    const initial=await read(),model=initial.assets.find(a=>a.sceneRender?.role==='model'&&a.sceneRender.source.revision===2);
    await click(name('Export files'));await click(t('camera-bloodshot'));
    await set(t('scene-sources'),model.sceneRender.source.id+'/2');
    if(mode==='reference'){
      await set(t('scene-profile'),'previs');await click(t('engine-render'));
      await until(sel('engine-preview')+'?.querySelector("video")?.readyState>=2',90000);
      assert.deepEqual(await read(),initial);await click(t('engine-save'));
    }
    await until(sel('scene-cinema'));
    const turn=await run(get('[data-control=turn]')+'.value');
    await set('[data-control=turn]','19');
    assert.equal(await run('!!'+sel('scene-cinema')),false);
    await set('[data-control=turn]',turn);
    await click(t('scene-cinema')+' summary');
    await click(t('cinema-'+mode));
    const before=await read(),clip=before.assets.find(a=>a.sceneRender?.role==='previs');
    assert.equal(clip.sceneRender.source.id,model.sceneRender.source.id);
    assert.equal(clip.sceneRender.source.revision,2);
    const prompt='Follow the small car and keep the original camera move.';
    await set(t('cinema-prompt'),prompt);
    const choice=await run(sel('cinema-model')+'?.value');assert.ok(choice);
    await run(sel('cinema-open')+'.scrollIntoView({block:"center"})');
    await ui.snap('cinema-'+mode);
    await click(t('cinema-open'));
    const area='[data-workspace=Video] ';
    await until(get(area+name('Prompt'))+'?.value==='+JSON.stringify(prompt),25000);
    await until('document.querySelectorAll('+JSON.stringify(area+'[data-remove-input]')+').length==='+(mode==='frames'?2:1));
    assert.deepEqual(await read(),before);
    assert.ok(api.requests.some(r=>r.url.endsWith('/production/scene-reference')));
    assert.ok(!api.requests.some(r=>r.method==='POST'&&r.url.includes('/api/generation/jobs')));
    console.log('PASS Cinema draft',choice,mode,'exact prompt and local input count. No generation.');
  }catch(e){console.error(await run('document.body.innerText.slice(-1100)'));throw e;}
}
