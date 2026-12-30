import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { checkCameraAimUI } from './check-camera-aim-ui.mjs';
import { checkPlanUI } from './check-plan-ui.mjs';
import { checkWorldUI } from './check-world-ui.mjs';

export async function checkViewportUI(host, { cmd, run, size, snap, wait, issues }, dir) {
  const endpoint = host + '/api/projects/default';
  const read = async () => (await fetch(endpoint + '/production')).json();
  const get = sel => 'document.querySelector(' + JSON.stringify(sel) + ')';
  const all = sel => '[...document.querySelectorAll(' + JSON.stringify(sel) + ')]';
  const until = async (expr, ms=11000) => {
    for (const end=Date.now()+ms; Date.now()<end;) {
      if (issues.length) throw Error(issues[0].slice(0,400));
      if (await run('!!(' + expr + ')')) return;
      await wait(110);
    }
    await snap('vp-failed');
    throw Error('Timeout ' + expr + ' · ' + await run('document.body.innerText.slice(-510)'));
  };
  const click = async sel => {
    const el = get(sel);
    await until(el+' && !'+el+'.disabled');
    await run(el+'.click()');
    await wait(145);
  };
  const set = async (sel, value) => {
    await until(get(sel));
    await run('(() => {const el='+get(sel)+'; el.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+
      JSON.stringify(String(value))+'); el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true})); el.blur(); })()');
    await wait(150);
  };
  const box = sel => run('(() => {const {x,y,width:w,height:h}='+get(sel)+'.getBoundingClientRect();return {x,y,w,h};})()');
  const back = async () => {
    const previous = await run('performance.timeOrigin');
    await cmd('Page.reload',{ignoreCache:true});
    await wait(850);
    await until('performance.timeOrigin !== '+previous+' && '+get('[data-tab=Overview]'));
  };
  async function importReference(file, mime, bytes) {
    const response=await fetch(endpoint+'/assets/import',{method:'POST',headers:{
      'X-Library-Revision':String((await read()).revision),'Content-Type':mime,'X-File-Name':file
    },body:bytes});
    assert.equal(response.status,200);
  }
  // Use distinctive borders and a mix of portrait, square and landscape media.
  async function seedCards(count) {
    for (let i=0; i<count; i++) {
      const encoded = await run('('+function card(n) {
        const c=document.createElement('canvas');
        c.width=[162,288,192][n%3]; c.height=[288,162,192][n%3];
        const g=c.getContext('2d');
        const fill=g.createLinearGradient(0,0,c.width,c.height);
        fill.addColorStop(0,['#4f3770','#2d5670','#356151'][n%3]);fill.addColorStop(1,'#182331');
        g.fillStyle=fill;g.fillRect(0,0,c.width,c.height);
        g.fillStyle='#ffd779';g.beginPath();g.arc(c.width*.6,c.height*.35,28,0,Math.PI*2);g.fill();
        g.fillStyle='#14243c';g.beginPath();g.moveTo(0,c.height*.5);g.lineTo(c.width*.55,c.height*.7);
        g.lineTo(c.width,c.height*.45);g.lineTo(c.width,c.height);g.lineTo(0,c.height);g.fill();
        g.strokeStyle='#9de7e0';g.lineWidth=6;g.strokeRect(3,3,c.width-6,c.height-6);
        g.fillStyle='#fff';g.font='bold 18px sans-serif';g.fillText('REF  '+String(n+1).padStart(2,'0'),15,c.height-15);
        return c.toDataURL('image/png').split(',')[1];
      }.toString()+')('+i+')');
      await importReference('Look-'+String(i+1).padStart(2,'0')+'.png','image/png',Buffer.from(encoded,'base64'));
    }
    await back();
  }
  const press = async (code,key,modifiers=0) => {
    for(const type of ['keyDown','keyUp']) await cmd('Input.dispatchKeyEvent',{type,code,key,modifiers,...(code==='Escape'?{windowsVirtualKeyCode:27}:{})});
    await wait(110);
  };
  const lang = async code => {
    await run('localStorage.setItem("kie_interface_language","'+code+'")');
    await back();
  };
  const fit = async selector => {
    const bad = await run(all(selector)+'.map(e=>[e.className,e.scrollWidth-e.clientWidth]).filter(v=>v[1]>2)');
    assert.deepEqual(bad,[],'Horizontal overflow '+JSON.stringify(bad));
  };
  async function story() {
    const storyPage = '[data-tab=Overview]', refPage = '[data-tab=References]';
    const widths = [[1440,960],[1920,1080],[1076,681],[860,650],[768,640],[390,844],[320,675]];
    await click(storyPage);
    await until(get('.story-writing'));
    await snap('story-empty');
    await seedCards(13);
    await click(storyPage);
    const bio='คืนสุดท้ายที่โรงหนัง · Scene 03';
    await set('.story-writing textarea',bio);
    await set('.story-writing label:last-child textarea','Cool shadows and fine grain.');
    await until(get('.story-gallery img')+'?.naturalWidth');
    const row='.story-gallery article';
    await click(row+' button[aria-pressed]');
    await click(row+' button:first-child');
    await until(get('dialog.reference-full[open] img')+'?.naturalWidth');
    await snap('story-preview');
    await press('Escape','Escape');
    await until('!'+get('.reference-full'));
    assert.equal(await run(get(row+' button[aria-pressed]')+'.ariaPressed'),'true');
    for (const [w,h] of widths) {
      await size(w,h);
      await snap('story-'+w);
      await fit('.production-pages,.story-layout,.story-writing,.story-defaults,.project-ref-grid');
      const body=await box('.production-pages');
      const look=await box('.story-writing label:last-child textarea');
      const refs=await box('.story-gallery .project-ref-grid');
      if(w>768) {
        assert.ok(body.y+body.h-look.y-look.h<65,'Text did not grow at '+w);
        assert.ok(Math.abs(refs.y+refs.h-look.y-look.h)<4,'Both columns must fill the panel');
        assert.ok(refs.h>body.h*.48,'Gallery still clipped at '+w);
      }
      assert.ok(await run(all('.story-gallery img')+'.every(e=>getComputedStyle(e).objectFit==="contain")'));
    }
    await size(1076,681);
    const panel = await box('.story-gallery .project-ref-grid');
    await cmd('Input.dispatchMouseEvent',{type:'mouseWheel',x:panel.x+80,y:panel.y+100,deltaX:0,deltaY:280});
    await until(get('.story-gallery .project-ref-grid')+'.scrollTop>100');
    assert.equal(await run(get('.production-pages')+'.scrollTop'),0,'Gallery must scroll independently');
    await run(get('.story-gallery .project-ref-grid')+'.scrollTop=100000');
    await until(get(row+':last-child img')+'?.naturalWidth');
    const last=await box(row+':last-child'), root=await box('.story-gallery .project-ref-grid');
    assert.ok(last.y+last.h<=root.y+root.h,'Last reference clipped');
    // A small screen stacks the panels. The last image must be reachable
    // even with the mobile bottom navigation fixed in place.
    const endOfList=async grid=>{
      await run(get(grid)+'.scrollTop=100000;'+get('.production-pages')+'.scrollTop=100000');
      await wait(450);
      const node=get(grid+' article:last-child button[aria-pressed]');
      await until(node);
      const reachable=await run('(()=>{const el='+node+',r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()');
      if (!reachable) await snap('vp-end-failed');
      assert.ok(reachable,'Last reference hidden in '+grid);
    };
    await size(390,844);
    await endOfList('.story-gallery .project-ref-grid');
    await snap('story-mobile-end');
    await size(1076,681);
    await click(refPage);
    await snap('sheets-empty');
    await click('.sheet-list button');
    await until(get('.sheet-gallery'));
    await click('.sheet-gallery article [aria-pressed]');
    await set('.sheet-gallery input','Look-09');
    assert.equal(await run(all('.sheet-gallery article')+'.length'),1);
    await wait(150);
    const solo=await box('.sheet-gallery article'), gallery=await box('.sheet-gallery .project-ref-grid');
    assert.ok(gallery.w-solo.w<=38 && gallery.h-solo.h<=23,'Single result must use the gallery');
    await set('.sheet-gallery input','');
    for (const [w,h] of widths) {
      await size(w,h);
      await snap('sheets-'+w);
      await fit('.production-pages,.sheets-layout,.sheet-list,.sheet-details,.project-ref-grid');
    }
    await endOfList('.sheet-gallery .project-ref-grid');
    await snap('sheets-mobile-end');
    await size(1280,720);
    for(let i=0;i<10;i++)await click('.sheet-list button');
    const current=await box('.sheet-groups [aria-pressed=true]'), groups=await box('.sheet-groups');
    assert.ok(current.y>=groups.y-1 && current.y+current.h<=groups.y+groups.h+1,'New sheet outside of list');
    await click(storyPage);
    await until(all('.story-sheets button')+'.length===11');
    const listBox=await box('.story-sheets > div');
    const firstSheet=await box('.story-sheets > div > div');
    assert.ok(Math.abs((listBox.h+6)%(firstSheet.h+6))<1,'Partial default sheet');
    await run(get('.story-sheets > div')+'.scrollTop=100000');
    await click('.story-sheets > div > div:last-child button');
    await until(get('.story-sheets > div > div:last-child button')+'.ariaPressed==="true"');
    await click('[aria-label="Save project"]');
    await until('!'+get('[aria-label="Save project"]')+'.disabled && !'+get('[aria-label="Save project"]')+'.classList.contains("bg-violet-600")');
    const saved=(await read()).studio;
    assert.equal(saved.brief,bio);assert.equal(saved.look,'Cool shadows and fine grain.');
    assert.equal(saved.defaultReferenceSheetIds.length,1);
    assert.equal(saved.defaultReferenceAssetIds.length,1);
    assert.equal(saved.referenceSheets[0].assetIds.length,1);
    await lang('th');
    await click(storyPage);
    await until(get('.story-writing textarea')+'.value==='+JSON.stringify(bio));
    await snap('story-thai');
    await fit('.production-pages,.story-layout,.story-writing,.story-defaults,.project-ref-grid');
    await click(refPage);
    await until(get('.sheet-groups button')+'.ariaPressed==="true" && '+get('.sheet-gallery'));
    await snap('sheets-thai');
    const videoPath=join(dir,'portrait.mp4');
    execFileSync(process.env.FFMPEG_PATH||'ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=180x320:rate=12',
      '-frames:v','8','-c:v','libx264','-pix_fmt','yuv420p','-an',videoPath]);
    await importReference('Portrait.mp4','video/mp4',await readFile(videoPath));
    await lang('en');
    await click(storyPage);
    await click('.story-gallery [aria-label="Preview Portrait.mp4"]');
    const video=get('.reference-full video');
    await until(video+'?.videoHeight===320 && '+video+'.videoWidth===180');
    assert.equal(await run('getComputedStyle('+video+').objectFit'),'contain');
    await press('Escape','Escape');
    assert.equal((await read()).studio.defaultReferenceAssetIds.length,1);
    console.log('Story and References passed · fill, scroll, full images, portrait video, preview, search, 11 sheets, EN/TH and reopen.');
  }
  const aimOnly = process.env.VIEWPORT_AIM_ONLY === '1';
  const planOnly = process.argv.includes('--plan');
  const worldOnly=process.argv.includes('--world');
  const objectOnly=process.argv.includes('--objects');
  if (!aimOnly && !planOnly && !worldOnly && !objectOnly && !process.env.VIEWPORT_CAMERA_ONLY) await story();

  async function camera() {
    const canvas='[data-testid=camera-lab-monitor]', marker='.camera-lab .vp-box', root='.camera-lab';
    const vp=id=>'[data-vp='+id+']';
    const tools=['head','zoom','slide','orbit','dolly','roll','focus'];
    const active=()=>run(get(vp('tool'))+'.dataset.activeTool');
    const chooseTool=async(id)=>{
      const key=String(tools.indexOf(id)+1);
      await press('Digit'+key,key);
      assert.equal(await active(),id,'Camera tool '+key);
    };
    const control=key=>'.camera-lab aside [aria-label="'+key+'"]';
    const value=key=>run(get(control(key))+'.value');
    const openCamera=async()=>{
      await click('[data-tab=Workshop]');
      await click('[data-workshop-view=camera]');
      await until(get(canvas)+'?.dataset.setReady==="true" && '+get('.camera-lab .thumbnail img'),22000);
      await wait(350);
    };
    const mouse=(type,at,options={})=>cmd('Input.dispatchMouseEvent',{type,...at,...options});
    const point=async(u,v)=>{
      const {x,y,w,h}=await box(canvas);
      return {x:x+w*u,y:y+h*v};
    };
    const tap=async(u,v,times=1)=>{
      const at=await point(u,v);
      for(let n=1;n<=times;n++){
        await mouse('mousePressed',at,{button:'left',buttons:1,clickCount:n});
        await mouse('mouseReleased',at,{button:'left',buttons:0,clickCount:n});
      }
      await wait(150);
    };
    const drag=async(x,y,dx,dy)=>{
      await mouse('mousePressed',await point(x,y),{button:'left',buttons:1,clickCount:1});
      for(const n of [.3,.6,1]) {
        await mouse('mouseMoved',await point(x+dx*n,y+dy*n),{button:'left',buttons:1});
        await wait(55);
      }
      await mouse('mouseReleased',await point(x+dx,y+dy),{button:'left',buttons:0,clickCount:1});
      await wait(130);
    };
    const selection=async(index,u,v)=>{
      const actual=await run('('+get(marker)+'.hidden?null:'+get(marker)+'.dataset.index)');
      if (actual!==index) await snap('vp-selection-failed');
      assert.equal(actual,index,'Expected '+index+' at '+[u,v]);
      if (index!=null && u!=null) {
        const hit=await point(u,v), b=await box(marker);
        assert.ok(hit.x>=b.x-1 && hit.x<=b.x+b.w+1 && hit.y>=b.y-1 && hit.y<=b.y+b.h+1,'Selection frame misses the hit');
      }
    };
    const pick=async(u,v,index,n=1)=>{await tap(u,v,n);await selection(index,u,v);};
    const picture=()=>run('(() => {const el='+get(canvas)+';const c=document.createElement("canvas");c.width=el.width;c.height=el.height;c.getContext("2d").drawImage(el,0,0,c.width,c.height);return c.toDataURL("image/jpeg",0.96).split(",")[1]})()');
    const sizeCheck=async (w,h)=>{
      await size(w,h);
      const r=await box(canvas), slot=await box('.camera-lab .viewport');
      assert.ok(r.w>100 && r.h>50,'Tiny preview at '+[w,h]);
      assert.ok(Math.abs(r.w/r.h-await run(get(canvas)+'.width/'+get(canvas)+'.height'))<.005,'Wrong aspect ratio '+[w,h]);
      assert.ok(r.w<=slot.w+1 && r.h<=slot.h+1);
      await snap('viewport-'+w);
      await fit('.vp-strip,.camera-lab .player');
    };
    const checkPanels=async()=>{
      const panels={inspector:'aside',animatic:'.board',keys:'.lab-time'};
      const toggle=id=>'[data-lab-toggle='+id+']', divider=id=>'[data-lab-resize='+id+']';
      const extent=async id=>(await box(root+' '+panels[id]))[id==='inspector'?'w':'h'];
      const near=async(id,expected)=>{
        const actual=await extent(id);
        assert.ok(Math.abs(actual-expected)<2,id+' size '+actual+'px, expected '+expected+'px');
      };
      const fold=async(id,visible)=>{
        await click(toggle(id));
        assert.equal(await run(get(toggle(id))+'.getAttribute("aria-expanded")'),String(visible));
        assert.equal(await extent(id)>0,visible,id+' visibility');
      };
      const resize=async(id,delta)=>{
        const r=await box(divider(id));
        assert.ok(r.w>0 && r.h>0 && await run(get(divider(id))+'.matches("[role=separator]")'),id+' divider');
        const from={x:r.x+r.w/2,y:r.y+r.h/2};
        const to=id==='inspector'?{x:from.x-delta,y:from.y}:{x:from.x,y:from.y-delta};
        await mouse('mousePressed',from,{button:'left',buttons:1,clickCount:1});
        await mouse('mouseMoved',to,{button:'left',buttons:1});
        await mouse('mouseReleased',to,{button:'left',buttons:0,clickCount:1});
        await wait(120);
      };
      const start={}, resized={};
      const viewport=root+' .viewport', before=await box(viewport);
      for(const id of Object.keys(panels)) start[id]=await extent(id);
      for(const id of Object.keys(panels)){
        await resize(id,id==='inspector'?76:36);
        resized[id]=await extent(id);
        assert.ok(resized[id]>start[id]+20,id+' size did not follow the divider');
      }
      const smaller=await box(viewport);
      assert.ok(smaller.w<before.w-30 && smaller.h<before.h-30,'Camera must share space with resized panels');
      await run(get(divider('inspector'))+'.focus()');
      await press('ArrowLeft','ArrowLeft');
      assert.ok(await extent('inspector')>resized.inspector,'Keyboard should move the focused divider');
      await press('ArrowRight','ArrowRight');
      await near('inspector',resized.inspector);
      assert.equal(await run(get('.camera-lab .scrub')+'.value'),'0','Resizing must not scrub the shot');
      await run('document.activeElement.blur()');
      await snap('vp-panel-sizes');
      await fold('inspector',false);
      await fold('animatic',false);
      await fold('keys',false);
      const larger=await box(viewport);
      assert.ok(larger.w>before.w && larger.h>before.h,'Folding must release space to the camera');
      await snap('vp-panels-folded');
      await fold('keys',true);
      await fold('animatic',true);
      await back();
      await openCamera();
      await near('inspector',0);
      await fold('inspector',true);
      for(const id of Object.keys(panels)) await near(id,resized[id]);
      await press('KeyF','f');
      await near('inspector',0);
      await near('animatic',0);
      await fold('keys',false);
      await fold('keys',true);
      await press('KeyH','h');
      await near('keys',0);
      await press('Escape','Escape');
      await press('KeyF','f');
      for(const id of Object.keys(panels)) await near(id,resized[id]);
      await size(768,650);
      const handle=get(divider('inspector'));
      const side=root+' aside', stacked=(await box(side)).h;
      assert.equal(await run(handle+'.getAttribute("aria-orientation")'),'horizontal');
      await run(handle+'.focus({preventScroll:true})');
      await press('ArrowDown','ArrowDown');
      assert.ok((await box(side)).h>stacked,'ArrowDown must enlarge the stacked inspector');
      await press('ArrowUp','ArrowUp');
      assert.equal((await box(side)).h,stacked);
      await run('document.activeElement.blur()');
      await size(1440,900);
      await near('inspector',resized.inspector);
      const b=await box(divider('inspector'));
      const center={x:b.x+b.w/2,y:b.y+b.h/2};
      for(const clickCount of [1,2]){
        await mouse('mousePressed',center,{button:'left',buttons:1,clickCount});
        await mouse('mouseReleased',center,{button:'left',buttons:0,clickCount});
      }
      await wait(130);
      await near('inspector',start.inspector);
      await near('animatic',resized.animatic);
      await click('[data-lab-reset]');
      for(const id of Object.keys(panels)) await near(id,start[id]);
      const graph='[data-testid=camera-graph-toggle]';
      await click(graph);
      const plot='.camera-lab .graph-plot';
      const initialGraph=(await box(plot)).h;
      await resize('keys',54);
      assert.ok((await box(plot)).h>initialGraph+45,'The curves must fill the resized panel');
      await snap('vp-graph-resized');
      await click(graph);
      await near('keys',start.keys);
      await click(graph);
      assert.ok((await box(plot)).h>initialGraph+45,'Remember ruler and curve heights independently');
      await size(900,600);
      await fit('.camera-lab .editor,.camera-lab .transport,.camera-lab .vp-strip,.camera-lab aside,.camera-lab .lab-time');
      assert.ok((await box(viewport)).h>120 && (await box(plot)).h>34,'Protect the monitor and graph in short windows');
      await snap('vp-graph-short');
      await size(1440,900);
      await click(graph);
      await click('[data-lab-reset]');
      assert.ok(!(await read()).studio?.workshop,'Changing panels must not create a scene');
      console.log('Panel drag, keyboard, folding, layout restore, stacked mode and reset passed');
    };
    await size(1440,900);
    await openCamera();
    if (objectOnly) {
      const { checkObjectsUI } = await import('./check-objects-ui.mjs');
      return checkObjectsUI({cmd,read,get,all,run,click,press,set,until,wait,box,size,snap,
        back,openCamera,mouse,drag,canvas,marker,picture,lang,fit,dir});
    }
    const checkAim=()=>checkCameraAimUI({
      read,get,all,run,click,press,set,until,wait,box,size,snap,back,openCamera,mouse,drag,canvas,marker,control,value,
    });
    if (worldOnly) return checkWorldUI({
      read,get,all,run,click,press,set,until,wait,box,size,snap,back,openCamera,mouse,drag,canvas,marker,picture,lang,fit,cmd,
    });
    if (planOnly) return checkPlanUI({
      read,get,all,run,click,press,set,until,wait,box,size,snap,back,openCamera,mouse,drag,canvas,marker,
      picture,lang,fit,
    });
    if (aimOnly) return checkAim();
    await checkPanels();
    await size(1440,940);
    await snap('vp-base');
    const original=await picture();
    await until(get(canvas)+'.clientWidth>100');
    await selection(null);
    await pick(.57,.58,'-1');
    await snap('vp-box');
    await pick(.367,.44,'-2');
    await snap('vp-actor');
    assert.equal(await run(get('.camera-lab .tabs button:first-child')+'.ariaPressed'),'true');
    assert.ok(await picture()===original,'A pick must not change the canvas');
    await pick(.88,.18,null);
    await pick(.367,.44,'-2');
    for(const [w,h] of [[1440,940],[1076,681],[866,667],[768,650],[390,844],[320,675]]) {
      await sizeCheck(w,h);
      await selection('-2',.367,.44);
    }
    await size(1320,850);
    assert.ok(!(await read()).studio?.workshop,'Selecting an object must not edit the project');
    await click(vp('tool'));
    await until('document.activeElement.matches("[data-tool=head]")');
    assert.deepEqual(await run(all('.vp-choices [data-tool]')+'.map(b=>[b.dataset.tool,b.getAttribute("aria-keyshortcuts"),b.querySelector("kbd")?.innerText])'),
      tools.map((id,i)=>[id,String(i+1),String(i+1)]),'Show each tool’s key in its menu');
    assert.ok(await run(all('.vp-choices kbd')+'.every(k=>k.offsetWidth && k.offsetHeight)'));
    await fit('.vp-choices button');
    await press('Escape','Escape');
    assert.equal(await run('document.activeElement.dataset.vp'),'tool');
    await click(vp('tool'));
    await chooseTool('slide');
    assert.ok(!await run('!!'+get('.vp-pop')),'A digit choice must dismiss the tool menu');
    await press('Numpad1','1');
    await until(get('.world-canvas')+'.dataset.side==="front"');
    await press('Numpad0','0');
    assert.equal(await active(),'slide','View navigation should not change the camera tool');
    await chooseTool('head');
    for (const modifier of [1,2,4,8]) await press('Digit2','2',modifier);
    assert.equal(await active(),'head','Modified digits must not select a camera tool');
    assert.ok(!(await read()).studio?.workshop,'Changing the drag tool must not create a scene');

    const undo=()=>click('.camera-lab .lab-head [aria-label=Undo]');
    const points=()=>run(all('.camera-lab [data-point]')+'.map(b=>+b.dataset.point)');
    const same=async expected=>assert.equal(await run(get(root)+'.dataset.clean'),String(expected));
    const downloads=join(dir,'viewport-frames');
    await mkdir(downloads,{recursive:true});
    await cmd('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
    await click(vp('save'));
    const target=join(downloads,'Frame-0.jpg');
    let saved;
    for(let i=0;i<45&&!saved;i++){
      saved=await readFile(target).catch(()=>null);
      if(!saved) await wait(120);
    }
    assert.ok(saved && saved.toString('base64')===original,'The saved JPEG should equal the unmarked monitor pixels');
    if (process.env.WORKSHOP_SNAPSHOTS) await writeFile(resolve(process.env.WORKSHOP_SNAPSHOTS,'camera-frame.jpg'),saved);
    await click(vp('expand'));
    await snap('vp-expanded');
    assert.equal((await box('.camera-lab aside')).w,0);
    await press('KeyH','h');
    await same(true);
    await snap('vp-clean');
    await selection(null);
    assert.ok((await box(canvas)).w>1150);
    assert.equal((await box('.vp-strip')).w,0);
    assert.ok(await picture()===original);
    await press('Digit2','2');
    assert.equal(await active(),'head','H must isolate the clean view from tool shortcuts');
    await press('Escape','Escape');
    await same(false);
    assert.equal(await run(get(root)+'.dataset.expanded'),'true');
    await chooseTool('zoom');
    const lens=await value('Lens');
    await drag(.44,.60,0,-.13);
    assert.ok(+await value('Lens')>+lens,'Expanded view must still accept camera drags');
    await click(vp('undo'));
    assert.equal(await value('Lens'),lens);
    await chooseTool('head');
    await press('KeyF','f');
    await selection('-2',.367,.44);
    await click(vp('clean'));
    await tap(.57,.58);
    await same(false);
    await selection('-2',.367,.44);
    await press('Escape','Escape');
    await selection(null);
    console.log('Selection, clear, H, F, Escape and saved JPEG pixels passed');
    await press('KeyH','h');
    await same(true);
    await press('KeyF','f');
    await same(false);
    assert.equal(await run(get(root)+'.dataset.expanded'),'true','F from H must restore interactive controls');
    await set('.vp-shot select','add');
    assert.equal(await run(get('.vp-shot select')+'.value'),'1');
    await click(vp('undo'));
    assert.equal(await run(get('.vp-shot select')+'.value'),'0');
    await click(vp('expand'));

    // Use the actual gate on a narrow display. A double tap must set only one focus key.
    await size(390,844);
    await cmd('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    const at=await point(.57,.58);
    for(let n=0;n<2;n++){
      await cmd('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...at,id:1}]});
      await cmd('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await wait(70);
    }
    await selection('-1',.57,.58);
    assert.equal(await value('Focus'),'manual');
    await undo();
    assert.equal(await value('Focus'),'target');
    await cmd('Emulation.setTouchEmulationEnabled',{enabled:false});
    await size(1320,850);
    await run(get(control('Shot name'))+'.focus()');
    await press('KeyH','h');
    await press('Digit3','3');
    await same(false);
    assert.equal(await active(),'head','Typing in a shot name must not select a camera tool');
    await run('document.activeElement.blur()');
    console.log('Touch double tap, one undo and keyboard focus guard passed');
    const pan=await value('Pan'),tilt=await value('Tilt');
    await pick(.57,.58,'-1',2);
    await snap('vp-focus-box');
    assert.equal(await value('Focus'),'manual');
    assert.ok(+await value('Focus distance')>4 && +await value('Focus distance')<5.8);
    assert.equal(await value('Pan'),pan);
    assert.equal(await value('Tilt'),tilt);
    const depth=+await value('Focus distance');
    await pick(.367,.44,'-2',2);
    assert.ok(+await value('Focus distance')>depth);
    await click(vp('focus'));
    await snap('vp-focus-menu');
    await click(vp('center'));
    const centered=await box(marker), center=await point(.5,.5);
    assert.ok(centered.x<=center.x && center.x<=centered.x+centered.w && centered.y<=center.y && center.y<=centered.y+centered.h);
    await snap('vp-centered');
    await undo();
    assert.equal(await value('Pan'),pan);
    await undo();
    assert.equal(+await value('Focus distance'),depth);
    await undo();
    assert.equal(await value('Focus'),'target');

    await set('.camera-lab .scrub',24);
    assert.deepEqual(await points(),[0,71]);
    await drag(.47,.47,.09,-.06);
    assert.ok(+await value('Pan')>+pan && +await value('Tilt')>+tilt);
    assert.deepEqual(await points(),[0,24,71]);
    await undo();
    assert.deepEqual(await points(),[0,71]);
    const wheel=async()=>mouse('mouseWheel', await point(.50,.50), {deltaX:0,deltaY:-63});
    await wheel(); await wheel(); await wait(300);
    await snap('vp-zoom');
    assert.ok(+await value('Lens')>40);
    await undo();
    assert.deepEqual(await points(),[0,71]);
    await click(vp('tool'));
    await snap('vp-moves');
    await click('[data-tool=slide]');
    await drag(.55,.6,-.2,.12);
    assert.ok(+await value('Truck')<0 && +await value('Pedestal')<0);
    await undo();
    for(const [id,channel] of [['roll','Roll'],['dolly','Distance to aim'],['orbit','Orbit'],['zoom','Lens'],['focus','Focus']]) {
      const prev=await value(channel);
      await chooseTool(id);
      await drag(.45,.55,.11,-.14);
      assert.notEqual(await value(channel),prev,id+' tool');
      await undo();
      assert.equal(await value(channel),prev);
    }
    await chooseTool('head');
    console.log('Lens depth, centering, seven drag tools, wheel, expanded view, 1–7, keypad, camera keys and undo passed');
    await pick(.367,.44,'-2',2);
    assert.deepEqual(await points(),[0,24,71]);
    await click(vp('increase'));
    assert.equal(await value('Frame count'),'96');
    assert.deepEqual(await points(),[0,32,95]);
    await click(vp('decrease'));
    assert.deepEqual(await points(),[0,24,71]);
    await click(vp('duration'));
    await snap('vp-duration');
    await press('Digit5','5');
    assert.equal(await active(),'head','Number entry in a popover switched tools');
    await set('.vp-duration [aria-label=Frames]',144);
    assert.equal(await value('Frame count'),'144');
    await press('Escape','Escape');
    assert.deepEqual(await points(),[0,48,143]);
    await click(vp('lens'));
    await snap('vp-lens');
    await click('.vp-lens [aria-label="50 mm"]');
    await press('Escape','Escape');
    await click('[aria-label="Save project"]');
    await until('!'+get('[aria-label="Save project"]')+'.classList.contains("bg-violet-600")');
    const scene=(await read()).studio.workshop.scenes[0];
    assert.equal(scene.shots[0].frameCount,144);
    const key=scene.shots[0].keys[0];
    assert.equal(key.frame,48);assert.equal(key.key.focus,'manual');assert.equal(key.key.mm,50);
    await lang('th');
    await openCamera();
    await pick(.367,.44,'-2');
    await snap('vp-thai');
    await click(vp('tool'));
    await snap('vp-thai-moves');
    await fit('.vp-strip,.vp-pop,.vp-choices button');
    await press('Escape','Escape');
    await press('Digit2','/');
    assert.equal(await active(),'zoom','Thai layout must use the same physical keys');
    await chooseTool('head');
    assert.deepEqual(await points(),[0,48,143]);
    console.log('Viewport timing, preset lens, TH and reopen passed');

    await lang('en');
    await openCamera();
    await click('.camera-lab .tabs button:nth-child(2)');
    await click('[data-preset=kit-gnm]');
    await until(get(marker)+'.dataset.index==="0" && !'+get(marker)+'.hidden');
    const hitCenter=async(index)=>{
      const b=await box(marker),c=await box(canvas);
      const x=(b.x+b.w*.5-c.x)/c.w,y=(b.y+b.h*.38-c.y)/c.h;
      await pick(.90,.05,null);
      await pick(x,y,index);
    };
    await snap('vp-gnm');
    await hitCenter('0');
    await set(control('Travel X'),.6);
    const initial=await box(marker);
    await set('.camera-lab .scrub',143);
    const shifted=await box(marker);
    assert.ok(shifted.x>initial.x+8,'Moving object must carry its selection frame');
    await undo();
    assert.ok(Math.abs((await box(marker)).x-initial.x)<2,'Undo must move the frame back');
    await click('.camera-lab .tabs button:first-child');
    await click(vp('focus'));
    await set('.vp-focus select','-2');
    await click(vp('focus-selected'));
    assert.equal(await value('Focus'),'manual');
    await undo();
    await click('.camera-lab .tabs button:nth-child(2)');
    await set(control('Select object'),'0');
    const numObjects=()=>run(all(control('Select object')+' option')+'.length');
    const before=await numObjects();
    await pick(.15,.1,null);
    await press('Delete','Delete');
    assert.equal(await numObjects(),before,'Delete with no selection touched the first object');
    await set(control('Select object'),'0');
    await press('Delete','Delete');
    assert.equal(await numObjects(),before-1);
    await undo();
    assert.equal(await numObjects(),before);
    console.log('GNM picking, focus menu, empty selection, Delete and undo passed');

    await click('.camera-lab .lab-head > button:not(.ic):not(.primary)');
    await click('[data-template=camera]');
    await until(get('.vp-shot select'));
    await set('.vp-shot select','1');
    await set('.camera-lab .scrub',84);
    assert.equal(await value('Camera rig'),'dolly');
    assert.deepEqual(await points(),[0,71]);
    const lastTool=await active();
    await press('Digit2','2');
    assert.equal(await active(),lastTool,'A locked lens must not activate zoom');
    assert.equal(await value('Camera rig'),'dolly');
    assert.deepEqual(await points(),[0,71]);
    await wheel();await wait(220);
    await until(get('.vp-lens'));
    assert.ok(await run(get('.vp-lens [aria-label="50 mm"]')+'.disabled'));
    assert.deepEqual(await points(),[0,71]);
    await click(vp('free'));
    await click('.vp-lens [aria-label="50 mm"]');
    await press('Escape','Escape');
    assert.equal(await value('Camera rig'),'manual');
    assert.equal(+await value('Lens'),50);
    await undo();await undo();
    assert.equal(await value('Camera rig'),'dolly');
    await set('.vp-shot select','0');
    await click('.camera-lab nav button:nth-child(6)');
    await wait(600);
    await snap('vp-look');
    await click(vp('focus'));
    await set('.vp-focus select','-2');
    await press('Escape','Escape');
    await snap('vp-look-actor');
    await hitCenter('-2');
    await click(vp('expand'));
    await snap('vp-look-expanded');
    await click(vp('expand'));
    await click(vp('focus'));
    await set('.vp-focus select','-3');
    await press('Escape','Escape');
    await snap('vp-look-poster');
    await hitCenter('-3');
    await click('.camera-lab nav button:nth-child(4)');
    await selection('-3');
    await click('.camera-lab nav button:nth-child(5)');
    await selection(null);
    await click('.camera-lab nav button:nth-child(1)');
    await selection('-3');
    await click('[aria-label="Play scene"]');
    await selection(null);
    await click('.camera-lab .transport button:nth-child(2)');
    await selection('-3');
    console.log('Shot switcher, locked rig, Look actor and poster, IDs, Clean set and playback passed');
    await checkAim();
  }
  await camera();
}
