import assert from 'node:assert/strict';
import { promisify } from 'node:util';
import { execFile, execFileSync } from 'node:child_process';
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export async function checkObjectsWebKit(host,dir) {
  assert.equal(process.platform,'darwin');
  const exe=join(dir,'object-webkit'), exec=promisify(execFile);
  await exec('xcrun',['clang','-fobjc-arc','-framework','Cocoa','-framework','WebKit',
    'scripts/desktop/check-library-keys.m','-o',exe]);
  const child=exec(exe,['scripts/desktop/check-objects.js'],{timeout:155000,env:{...process.env,MK_WEBKIT_ANIMATION:'1'}});
  child.child.stdin.end(host+'/#workspace=Workshop');
  const {stdout}=await child.catch(e=>{throw Error([e.stdout||e.message,e.stderr?.slice(-500)].join('\n'));});
  assert.match(stdout,/^PASS/);
  console.log(stdout.trim());
}

// Count distinct playhead positions observed at animation-frame boundaries.
// This measures preview cadence, not a hardware presentation counter.
async function playback({ run, set, get, canvas }) {
  await set('.camera-lab .scrub', 0);
  return run(`new Promise(resolve => {
    const range=${get('.camera-lab .scrub')}, canvas=${get(canvas)}, gl=canvas.getContext('webgl2');
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer=ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    const seen=new Set([0]), start=performance.now();
    ${get('.transport [aria-label="Play scene"]')}.click();
    function next(){
      seen.add(+range.value);
      if (range.value===range.max || performance.now()-start>13000)
        resolve({renderer,buffer:[canvas.width,canvas.height],observed:seen.size,frames: +range.max+1,previewMs:Math.round(performance.now()-start)});
      else requestAnimationFrame(next);
    }
    requestAnimationFrame(next);
  })`);
}

async function sample(api) {
  const {cmd,click,get,all,until,wait,snap,dir,run,canvas}=api;
  const output=resolve(process.env.OBJECT_SAMPLE_DIR || 'build/Object-Control');
  await mkdir(output,{recursive:true});
  const results=[];
  const comparison=process.env.OBJECT_COMPARE_SCENE;
  const tests=comparison?[['1','First'],['2','Second'],['3','Third']]:[['air','Air'],['cars','Cars'],['runners','Runners']];
  let preview;
  if(comparison) {
    const {root}=await cmd('DOM.getDocument');
    const {nodeId}=await cmd('DOM.querySelector',{nodeId:root.nodeId,selector:'[aria-label="Camera Lab scene file"]'});
    await cmd('DOM.setFileInputFiles',{nodeId,files:[resolve(comparison)]});
  }
  for(const [id,name] of tests) {
    const download=join(dir,'renders',id);
    await mkdir(download,{recursive:true});
    await cmd('Page.setDownloadBehavior',{behavior:'allow', downloadPath:download});
    if(!comparison) {
      await click('[aria-label="New scene"]');
      await click('[data-template='+id+']');
    }
    await until(get(canvas)+'?.dataset.setReady==="true" && '+all('.camera-lab .card')+'.length===3');
    await wait(750);
    await snap('sample-'+id);
    const save=async (key,file,timeout=20000)=>{
      await click('[aria-label="Export files"]');
      const start=performance.now();
      await click('[data-export='+key+']');
      const path=join(download,file);
      while (performance.now()-start<timeout) {
        if(await access(path).then(()=>true,()=>false))return {path,ms:Math.round(performance.now()-start)};
        await wait(60);
      }
      throw Error('Export failed '+file+' '+await run('document.body.innerText.slice(-400)'));
    };
    const source=await save('scene','Camera-Lab.previs.json');
    const scene=JSON.parse(await readFile(source.path,'utf8'));
    if (!comparison)assert.equal(scene.version,5);
    assert.equal(scene.scene.shots.length,3);
    if (!comparison||!preview)preview=await playback(api);
    console.log(name,preview);
    await wait(350);
    const movie=await save('movie','Animatic-guide.mp4',240000);
    const {streams:[video]}=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0',
      '-show_entries','stream=width,height,duration,nb_frames,r_frame_rate','-of','json',movie.path],{encoding:'utf8'}));
    assert.equal(+video.nb_frames,preview.frames);
    const duration=preview.frames*scene.fps[1]/scene.fps[0];
    assert.ok(Math.abs(+video.duration-duration)<.002);
    await copyFile(source.path,join(output,name+'.previs.json'));
    await copyFile(movie.path,join(output,name+'.mp4'));
    results.push({name,...preview,exportMs:movie.ms,video});
    console.log('MP4',movie.ms,video);
    await writeFile(join(output,'Benchmark.json'),JSON.stringify(results,null,2)+'\n');
  }
}

export async function checkObjectsUI(api) {
  try {
    if (process.argv.includes('--sample-objects')) return await sample(api);
    await inspect(api);
  } catch(e) {
    await api.snap('objects-failed');
    throw e;
  }
}

async function inspect({cmd,read,run,get,all,set,click,until,wait,press,snap,box,mouse,size,fit,lang,openCamera,picture}) {
  const tab='.camera-lab aside .tabs button:nth-child(2)';
  const picker='.object-plan-picker select';
  const obj=n=>set(picker,n);
  const field=axis=>'[data-object-value='+axis+']';
  const value=axis=>run(get(field(axis))+'.valueAsNumber');
  const tool=name=>click('.obj-controls [data-object-tool='+name+']');
  const action=id=>click('[data-object-action='+id+']');
  const seek=f=>set('.camera-lab .scrub',f);
  const undo=()=>click('.lab-head [aria-label=Undo]');
  const keys=()=>run(all('.obj-timeline [data-plan-frame]')+'.map(el=>+el.dataset.planFrame)');
  const scene=async()=>{
    const w=(await read()).studio.workshop;
    return w.scenes.find(s=>s.id===w.activeId);
  };
  const save=async()=>{
    const label='[aria-label="Save project"]';
    await click(label);
    await until('!'+get(label)+'.classList.contains("bg-violet-600")');
    await wait(250);
    return scene();
  };
  async function pull(sel,dx,dy) {
    await until(get(sel));
    const {x,y,w,h}=await box(sel);
    const p={x:x+w/2,y:y+h/2};
    assert.ok(await run(get(sel)+'.contains(document.elementFromPoint('+p.x+','+p.y+'))'),'Covered handle '+sel);
    await mouse('mousePressed',p,{button:'left',buttons:1,clickCount:1});
    for(const n of [.2,.5,.8,1]){
      await mouse('mouseMoved',{x:p.x+dx*n,y:p.y+dy*n},{button:'left',buttons:1});
      await wait(60);
    }
    await mouse('mouseReleased',{x:p.x+dx,y:p.y+dy},{button:'left',buttons:0,clickCount:1});
    await wait(210);
  }

  await cmd('Page.bringToFront');
  await cmd('Emulation.setFocusEmulationEnabled',{enabled:true});
  await click('[aria-label="New scene"]');
  await click('[data-template=air]');
  await until(all('.camera-lab .card')+'.length===3');
  await click(tab);
  await obj(1);
  await tool('rotation');
  const wing=await value('Y');
  await set('.vp-shot select',1);
  assert.equal(await run(get(picker)+'.value'),'1','Switching shots replaced the selected object');
  await seek(120);
  assert.equal(await run(get(picker)+'.value'),'1');
  assert.notEqual(await value('Y'),wing,'Aircraft bank stayed static across shots');
  await snap('objects-cross-cut');
  await click('[aria-label="New scene"]');
  await click('[data-template=motion]');
  await wait(500);
  await click(tab);
  await obj(-2);
  await until(get('.obj-controls'));
  await snap('objects-move');
  assert.equal(await run(get('[data-object-up]')+'.dataset.objectUp'),'Z');
  await pull('[data-world-axis=Z]',0,-32);
  assert.ok(await value('Z')>.01,'Camera-view handle did not lift actor');
  await undo();
  assert.equal(await value('Z'),0);
  const before=await picture();
  await set(field('Z'),1.4);
  assert.equal(await value('Z'),1.4);
  assert.deepEqual(await keys(),[0]);
  assert.notEqual(before,await picture());
  await action('ground');
  assert.equal(await value('Z'),0);
  const baseline=await save();
  await action('jump');
  assert.deepEqual(await keys(),[0,10,19]);
  await seek(10);
  assert.equal(await value('Z'),.9);
  await seek(19);
  assert.equal(await value('Z'),0);
  await seek(24);
  await set(field('Z'),1.8);
  await action('fall');
  await seek(43);
  assert.equal(await value('Z'),0);
  await seek(0);
  await tool('rotation');
  await set(field('X'),12);
  await set(field('Y'),-15);
  await set(field('Z'),90);
  await seek(36);
  await set(field('Z'),450);
  await seek(18);
  assert.equal(await value('Z'),270,'A full revolution was lost');
  await seek(0);
  await until(get('[data-rotate-axis=X]'));
  await snap('objects-rotate');
  await pull('[data-rotate-axis=X]',30,20);
  assert.notEqual(await value('X'),12);
  assert.equal(await value('Y'),-15);
  await undo();
  assert.equal(await value('X'),12);
  await action('face');
  assert.notEqual(await value('Z'),90);
  const follow='[role=switch][aria-label="Follow camera"]';
  await click(follow);
  const h=await value('Z');
  await seek(83);
  assert.equal(await run(get(follow)+'.getAttribute("aria-checked")'),'true');
  assert.notEqual(await value('Z'),h);
  await seek(0);
  await tool('pose');
  for(const pose of ['sit','lie','run']){
    await click('[data-pose='+pose+']');
    await snap('objects-'+pose);
    assert.equal(await run(get('[data-pose='+pose+']')+'.getAttribute("aria-pressed")'),'true');
  }
  await seek(45);
  await click('[data-pose=stand]');
  assert.deepEqual(await keys(),[0,45]);
  await seek(0);
  await tool('size');
  await set(field('h'),1.8);
  assert.equal(await value('h'),1.8);
  assert.ok(await value('w')>.59);
  const linked='[role=switch][aria-label="Keep proportions"]';
  await click(linked);
  const width=await value('w');
  await set(field('h'),1.9);
  assert.equal(await value('w'),width);
  await click(linked);
  await click('[data-testid=object-library]');
  await click('[data-preset=kit-man]');
  assert.equal(await run(get('[data-object-library]')+'.open'),false);
  await tool('size');
  await set('[data-testid=match-height]',-2);
  assert.equal(await value('h'),1.9);
  await snap('objects-size');
  const id=await run(get(picker)+'.value');
  const visible='[role=switch][aria-label="Show in scene"]';
  await click(visible);
  assert.equal(await run(get(visible)+'.getAttribute("aria-checked")'),'false');
  await click(visible);
  console.log('Floor, jump, fall, unwrapped turn, rotation drag, facing, held poses and matched height passed');
  await press('KeyR','r');
  await press('KeyX','x');
  await until(get('[data-object-axis=X]'));
  await press('Digit3','3');
  await press('Backspace','Backspace');
  await press('Digit4','4');
  await press('Digit5','5');
  await press('Enter','Enter');
  assert.equal(await run(get(picker)+'.value'),id);
  assert.equal(await value('X'),45);
  await seek(82);
  await press('KeyG','g');
  await press('KeyZ','z');
  await press('Digit2','2');
  await press('Enter','Enter');
  assert.equal(await value('Z'),2);
  await seek(0);
  await click('[data-world=toggle]');
  await until(get('[data-world-axis=Z]'));
  await pull('[data-world-axis=Z]',0,-36);
  assert.ok(await value('Z')>.01);
  await snap('objects-world');
  await undo();
  await press('KeyS','s');
  await until(get(field('h')));
  await click('[data-scale="2"]');
  assert.equal(await value('h'),3.8);
  await undo();
  const saved=await save();
  assert.deepEqual(saved.shots,baseline.shots,'Object changes touched the camera');
  assert.equal(saved.actorControl.faceCamera,true);
  assert.equal(saved.actorControl.pose[0].value,'run');
  assert.equal(saved.extras[+id].control.rotation[0].value[0],45);
  await click('[data-world=toggle]');
  await fit('.obj-controls, .obj-timeline, .obj-fields, .obj-modes, .object-plan-picker');
  await run('localStorage.setItem("kie_theme","light")');
  await lang('th');
  await openCamera();
  await click(tab);
  await obj(id);
  await tool('rotation');
  assert.equal(await value('X'),45);
  await click('[data-object-up]');
  await tool('position');
  await seek(82);
  assert.equal(await value('Y'),2);
  for(const [w,h] of [[1350,820],[1024,710],[850,680]]){
    await size(w,h);
    await snap('objects-light-'+w);
    await fit('.obj-controls,.obj-timeline,.obj-fields,.obj-modes,.object-plan-picker,.obj-tools-title');
  }
  console.log('G/R/S, typing, Backspace, Camera and World drags, shot switching, save/reload, Thai/light and axis remapping passed');
}
