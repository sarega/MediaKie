import assert from 'node:assert/strict';
import {access, mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {zipSync} from 'three/addons/libs/fflate.module.js';

// Work from rendered colours so CSS variables, translucency and inherited
// foregrounds are all resolved. Exclude photos and video from this check.
function textContrast() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const cache=new Map();
  const color=value=>{
    if(!cache.has(value)){
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle=value;
      ctx.fillRect(0,0,1,1);
      cache.set(value,Array.from(ctx.getImageData(0,0,1,1).data));
    }
    return cache.get(value);
  };
  const luminance=rgb=>rgb.slice(0,3).reduce((sum,c,i)=>{
    const s=c/255;
    return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
  },0);
  const findings=new Map();
  for(const node of document.querySelectorAll('button, select, input, textarea, span, p, h1, h2, h3, label, small, strong, summary, b, output, div')){
    const label=node instanceof HTMLSelectElement ? node.selectedOptions[0]?.textContent :
      node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value :
      Array.from(node.childNodes).find(child=>child.nodeType===3&&child.textContent.trim())?.textContent;
    if(!label?.trim() || node.closest('.sr-only,:disabled,[hidden]') || node.type==='password') continue;
    const rect=node.getBoundingClientRect();
    if(rect.width<3||rect.height<3||rect.x>=innerWidth||rect.y>=innerHeight||rect.bottom<=0||rect.right<=0) continue;
    const style=getComputedStyle(node);
    if(style.visibility!=='visible'||!parseFloat(style.fontSize)) continue;
    const layers=[];
    for(let e=node;e;e=e.parentElement){
      const computed=getComputedStyle(e);
      if(+computed.opacity<.9) {layers.length=0;break;}
      const bg=color(computed.backgroundColor);
      layers.push(bg);
      if(bg[3]===255)break;
    }
    if(!layers.length || layers.at(-1)[3]!==255) continue;
    const mix=(base,over)=>base.map((v,i)=>v+(over[i]-v)*over[3]/255);
    const bg=layers.reverse().reduce(mix);
    const fg=mix(bg,color(style.color));
    const a=luminance(fg)+.05,b=luminance(bg)+.05;
    const ratio=Math.max(a/b,b/a);
    if(ratio<4.5) {
      const key=[fg,bg].map(c=>c.slice(0,3).map(Math.round)).join('/');
      const field=node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;
      findings.set(key,[+ratio.toFixed(2),field ? node.localName : label.trim().slice(0,24),key]);
    }
  }
  return [...findings.values()];
}

export async function checkAppearance({cmd,run,snap,size,wait,issues}, host, dir) {
  const el = selector=>'document.querySelector('+JSON.stringify(selector)+')';
  const until = async condition=>{
    for(let i=0;i<100;i++){
      if(issues.length)throw Error(issues[0]);
      if(await run('!!('+condition+')'))return;
      await wait(90);
    }
    await snap('layout-failure');
    throw Error('Missing '+condition+' '+await run('document.body.innerText.slice(0,280)'));
  };
  const click=async selector=>{
    await until(el(selector)+'?.getClientRects().length && !'+el(selector)+'.matches(":disabled")');
    await run(el(selector)+'.click()');
    await wait(260);
  };
  const errors=[];
  async function layout(name){
    const overflow=await run(`[...document.querySelectorAll('.studio-nav,.studio-nav nav,.studio-destination,.settings-pane,.settings-quick,.settings-fold,.production-bar,.studio-topbar,.dw-head,.dw-section,.dw-body,.dw-steps,.home-create,.sb-body,.camera-lab,.gp-empty,[data-testid="collection-page"],[data-testid="generation-input-scroll"]')]
      .filter(e=>e.getClientRects().length && e.scrollWidth > e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth])`);
    if(overflow.length)errors.push([name,overflow]);
    const blank=await run(`[...document.querySelectorAll('.workshop-views button')]
      .filter(b=>b.getClientRects().length && ![...b.children].some(c=>c.getBoundingClientRect().width>1))
      .map(b=>b.getAttribute('aria-label'))`);
    if(blank.length)errors.push([name,'Workshop button with no visible icon or label',blank]);
    const missing=await run(`[...document.querySelectorAll('button[data-tip]')].filter(b=>
      b.getClientRects().length && (!b.dataset.tip && !b.ariaLabel || !b.ariaLabel && !b.textContent.trim() && !b.hasAttribute('aria-labelledby')))
      .map(b=>b.outerHTML.slice(0,130))`);
    if(missing.length)errors.push([name,'Missing tooltip or button name',missing]);
    if(name.endsWith('light')||name.endsWith('dark')){
      const low=await run('('+textContrast+')()');
      if(low.length)errors.push([name, 'Text contrast below 4.5', low]);
    }
    await snap(name);
  }
  const both = async name=>{
    const surface = ()=>run(`getComputedStyle(document.querySelector('.draft-workshop,.camera-lab,.studio-nav') || document.querySelector('.production-bar')).backgroundColor`);
    const light=await surface();
    await layout(name+'-light');
    await click('.studio-theme');
    assert.equal(await run('document.documentElement.dataset.theme'),'dark');
    if(light===await surface()) errors.push([name,'Unchanged surface',light]);
    await layout(name+'-dark');
    await click('.studio-theme');
    assert.equal(await run('document.documentElement.dataset.theme'),'light');
  };
  const phone = async name=>{
    await size(390,780);
    for(const mode of ['light','dark']){
      assert.equal(await run('document.documentElement.dataset.theme'),mode);
      await layout(name+'-mobile-'+mode);
      await click('.mobile-bottomnav button[aria-haspopup=dialog]');
      await click('.mobile-menu-sheet .studio-theme');
      await click('.mobile-menu-sheet .mobile-icon-button');
      await until('!'+el('.mobile-menu-sheet'));
    }
    await size(1280,800);
  };
  await size(1280,800);
  await run("localStorage.setItem('kie_interface_language','th');localStorage.setItem('kie_theme','light')");
  await cmd('Page.reload',{ignoreCache:true});
  await wait(800);
  await until(el('[data-step=idea]'));
  await both('idea');
  await phone('idea');
  const tablet=el('[data-testid=pair-tablet]');
  const point=await run('(()=>{const r='+tablet+'.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()');
  for(const mode of ['light','dark']){
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await until(el('.studio-tip'));
    assert.equal(await run(el('.studio-tip')+'.textContent'), await run(tablet+'.ariaLabel'));
    await layout('idea-tooltip-'+mode);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await until('!'+el('.studio-tip'));
    await click('.studio-theme');
  }
  await click('[data-step=sketch]');
  await both('sketch');
  for(const view of ['story','camera','production','draft']){
    await click('[data-workshop-view='+view+']');
    await until(el('[data-workshop-view='+view+'][aria-pressed=true]'));
    await wait(400);
    if(view!=='draft')await both(view);
  }
  await click('[data-step=idea]');
  for(const width of [1050,900,800,601,600,570,541,320]){
    await size(width,780);
    await layout('idea-'+width);
  }
  await size(1280,800);
  await click('[data-testid=sketch-example]');
  await until(el('[data-source]'));
  await click('.dw-next');
  await until(el('.dw-continue'));
  await both('sketch-ready');
  await click('.dw-continue');
  await until(el('[data-step=review][aria-current=step]'));
  await both('review');
  await phone('review');
  await click('[data-bar-action=save]');
  await until('!'+el('[data-bar-action=save]')+'.matches(".bg-violet-600,:disabled")');
  for(const tab of ['Overview','References','Board','Edit']){
    await click('[data-tab='+tab+']');
    await until(el('[data-tab='+tab+'][aria-pressed=true]'));
    await wait(450);
    await both(tab);
  }
  await click('[data-testid=timeline-primary-toolbar] > div:first-child button:nth-child(2)');
  await until(el('[data-testid=shooting-tab-draft]'));
  await both('shooting');
  await click('.production-project > button');
  await click('[data-workspace-page=Home]');
  await both('home');
  await click('[data-testid=toggle-sidebar]');
  await until(el('.studio-nav[data-rail=true]'));
  const image=el('[data-workspace-page=Image]');
  for(const mode of ['light','dark']){
    await run(image+'.focus()');
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    await cmd('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    await until(el('.studio-tip'));
    assert.equal(await run(el('.studio-tip')+'.textContent'),await run('document.activeElement.textContent.trim()'));
    await layout('keyboard-'+mode);
    await cmd('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await until('!'+el('.studio-tip'));
    await click('.studio-theme');
  }
  await click('[data-testid=toggle-sidebar]');
  await run('document.activeElement.blur()');
  for(const item of ['Image','Video','Audio','Music','3D','Projects','Library']){
    await click('[data-workspace-page="'+item+'"]');
    await both(item);
  }
  // Use an approved local raster in the existing 3D composer. Never submit it.
  await click('[data-workspace-page=Workshop]');
  await click('[data-workshop-view=draft]');
  await click('[data-step=review]');
  await click('[data-testid=approve-design]');
  await until(el('[data-testid=approved-sketch]')+'?.naturalWidth');
  const raster=await run(el('[data-testid=approved-sketch]')+'.src');
  await both('approved');
  for(const mode of ['light','dark']){
    await click('[data-testid=approved-to-3d]');
    await until(el('.studio-destination [data-destination="3d"][aria-pressed=true]'));
    assert.equal(await run(el('.studio-destination img')+'.src'),raster);
    await layout('destination-'+mode);
    if(mode==='light'){
      await click('.studio-destination button');
      await until('!'+el('.studio-destination'));
      await click('.studio-theme');
    }
  }
  await click('[data-testid=use-source-image]');
  const front=el('[data-workspace="3D"]:not([hidden]) [data-input-key=front_image_url] img');
  await until(front+'?.naturalWidth');
  assert.equal(await run(front+'.src'),raster);
  assert.equal(await run(el('[data-testid=seed-source-preview]')+'.src'),raster);
  await click('.studio-theme');
  await both('front');
  const extra=el('[data-testid=extra-3d-views]');
  assert.equal(await run(extra+'.open'),false);
  await click('[data-testid=extra-3d-views] summary');
  assert.equal(await run(extra+'.querySelectorAll("input[type=file]").length'),5);
  await click('[data-testid=extra-3d-views] summary');
  assert.equal(await run(front+'.src'),raster);
  console.log('Approved draft → 3D front image, cancel and five optional camera angles passed');
  await click('[data-workspace-page=Home]');
  await phone('home');
  for (const mode of ['light','dark']) {
    await click('[data-workspace-page=Settings]');
    await until(el('.settings-dialog[open]'));
    await until(el('.settings-theme button'));
    await layout('settings-'+mode);
    const close=el('.settings-close');
    const center=await run(`(()=>{const r=${close}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',...center});
    await until(el('.settings-dialog .studio-tip'));
    assert.equal(await run(el('.studio-tip')+'.textContent'),await run(close+'.ariaLabel'));
    await cmd('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await until('!'+el('.studio-tip'));
    await size(390,780);
    await layout('settings-mobile-'+mode);
    await size(320,700);
    await click('.settings-fold summary');
    await layout('settings-320-'+mode);
    await size(1280,800);
    await click('.settings-theme button[aria-pressed=false]');
    assert.notEqual(await run('document.documentElement.dataset.theme'),mode);
    assert.equal(await run("localStorage.getItem('kie_theme')"),mode);
    await click('.settings-close');
    assert.equal(await run('document.documentElement.dataset.theme'),mode);
    await click('[data-ui-role=open-activity-drawer]');
    await until(el('[data-testid=activity-drawer]'));
    await layout('activity-'+mode);
    await click('[aria-label="ปิดแผงกิจกรรม"]');
    await click('.studio-theme');
  }
  await click('[data-workspace-page="Image Editor"]');
  const edit='[data-workspace="Image Editor"]:not([hidden]) ';
  await until(el(edit+'.studio-import textarea'));
  await both('retouch');
  await run(`(()=>{const t=${el(edit+'.studio-import textarea')};
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'เพิ่มแสงอาทิตย์');
    t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click(edit+'.studio-import button:last-child');
  await until(el(edit+'[data-testid=mode-inpaint]'));
  assert.equal(await run(el(edit+'textarea')+'.value'),'เพิ่มแสงอาทิตย์');
  await click(edit+'header button:first-child');
  await click(edit+'.studio-import button:first-of-type');
  await click('dialog[open] article > div > button');
  await until(el(edit+'canvas[data-ui-role=selection-canvas]'));
  assert.equal(await run(el(edit+'textarea')+'.value'),'เพิ่มแสงอาทิตย์');
  await both('image-tools');
  await click('[data-workspace-page=Layers]');
  await both('layers');
  await click('[data-workspace=Layers] .studio-import button');
  await click('dialog[open] article > div > button');
  await until(el('[data-workspace=Layers] canvas'));
  await both('layer-tools');
  await click('[data-workspace-page=Home]');
  await click('.studio-theme');
  await run("localStorage.setItem('kie_interface_language','en')");
  await cmd('Page.reload',{ignoreCache:true});
  await wait(1000);
  await until(el('.home-create'));
  assert.equal(await run('document.documentElement.dataset.theme'),'dark');
  await click('[data-workspace-page=Workshop]');
  await until(el('[data-testid=production-toolbar]'));
  for(const width of [1280,1080,980,820,768,390,320]){
    await size(width,800);
    await layout('toolbar-'+width);
  }
  // Round-trip a local Camera Lab export through the same ZIP route as
  // generated 3D assets. All files and history live in the throwaway server.
  await size(1280,800);
  await click('[data-workshop-view=camera]');
  await until(el('[data-set-ready=true]'));
  await cmd('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
  await click('.camera-lab [aria-label="Export files"]');
  await click('[data-export=mesh]');
  const file=join(dir,'Proxy.glb');
  for(let i=0;i<100;i++){
    if(await access(file).then(()=>true,()=>false))break;
    await wait(100);
  }
  const folder=join(dir,'data','projects','default','library');
  await mkdir(folder,{recursive:true});
  const zip=zipSync({'model.glb':await readFile(file)});
  await writeFile(join(folder,'prototype.zip'),zip);
  const endpoint=host+'/api/projects/default';
  const log={id:'studio-appearance',type:'archive',projectId:'default',status:'success',timestamp:new Date().toISOString(),
    modelId:'bytedance/seed3d-3-0-image-to-3d',modelName:'Seed3D',prompt:'Prototype',mediaUrl:'/library/prototype.zip'};
  const saved=await fetch(endpoint+'/history/'+log.id,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({log})});
  assert.equal(saved.status,200);
  const production=async()=> (await (await fetch(endpoint+'/production')).json());
  assert.ok((await production()).assets.some(a=>a.kind==='archive'&&a.url===log.mediaUrl));
  await run("localStorage.setItem('kie_interface_language','th');localStorage.setItem('kie_theme','light')");
  const openModels=async()=>{
    await cmd('Page.reload',{ignoreCache:true});
    await wait(800);
    await click('[data-workshop-view=camera]');
    await until(el('[data-set-ready=true]'));
    await click('.camera-lab aside .tabs button:nth-child(2)');
    await until(el('[data-preset^="archive:"]'));
  };
  await openModels();
  const place=async()=>{
    await click('[data-preset^="archive:"]');
    await until(el('[data-testid=swap-model]')+'?.value==="glb"');
    await until(el('[data-set-ready=true]'));
  };
  await place();
  await click('.lab-head [aria-label="ย้อนกลับ"]');
  await until(el('[data-testid=swap-model]')+'?.value!=="glb"');
  await place();
  await click('[data-bar-action=save]');
  await until('!'+el('[data-bar-action=save]')+'.matches(".bg-violet-600,:disabled")');
  const scene=async()=> (await production()).studio.workshop.scenes[0];
  const {extras}=await scene();
  assert.equal(extras.length,1);
  assert.match(extras[0].modelUrl,/^\/library\/reference-[a-f0-9]{64}\.glb$/);
  assert.ok(Math.abs(Math.max(extras[0].w,extras[0].h,extras[0].d)-1.6)<.001);
  await openModels();
  assert.deepEqual((await scene()).extras,extras);
  await both('blocking');
  console.log('Project ZIP → GLB object, undo, placement and project reload passed');
  assert.deepEqual(errors,[]);
  console.log('Light/dark switching, Thai navigation, workshop layouts and keyboard tooltips passed');
}
