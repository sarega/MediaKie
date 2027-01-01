// Test a temporary, re-signed copy. Neither the installed app nor the user's
// project space is used. --native presses menu items on this copy's PID only.
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';
import {createServer} from 'node:net';

const exec = promisify(execFile);
const source=path.resolve(process.env.MK_MANUAL_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
const native=process.argv.includes('--native');
const examples=process.argv.includes('--examples');
const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const contents=await read('manual/contents.json');
const files=Object.values(await read('manual/examples.json')).flat().map(s=>path.basename(s.file));
const thai=await read('src/i18n/th.json');
const tmp=await fs.mkdtemp(path.join(tmpdir(),'mk-ui-manual-'));
const home=await fs.mkdtemp(path.join(tmpdir(),'mk-ui-manual-test-'));
const bundle=path.join(tmp,'Manual Test.app');
const dist=path.join(bundle,'Contents/Resources/runtime/dist');
// The same loopback origin is required to check persistence across launches.
const server=createServer();
await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve));
const port=String(server.address().port);
await new Promise(resolve=>server.close(resolve));

async function check({native,examples,contents,files,pass}){
  const report=m=>document.title='MK_TEST '+m;
  const q=s=>document.querySelector(s);
  const all=s=>Array.from(document.querySelectorAll(s));
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const test=(ok,msg)=>{if(!ok)throw Error(msg);};
  const until=async (fn,what,ms=12000)=>{
    const end=Date.now()+ms;
    while(Date.now()<end){
      const r=fn();
      if(r)return r;
      await pause(40);
    }
    throw Error(what+' · '+document.body.innerText.slice(-165));
  };
  const click=async sel=>{
    (await until(()=>{const el=q(sel);return el&&!el.disabled&&el.getClientRects().length&&el;},sel)).click();
    await pause(55);
  };
  const type=(el,value)=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const command=async id=>{report('STEP MENU '+id);await pause(190);};
  const article=()=>q('.manual-reading article');
  const opened=()=>q('dialog.manual-dialog[open]');
  const open=async()=>{
    if(native)await command('manual');
    else await click('[data-workspace-page=Help]');
    await until(article,'manual reader');
  };
  const close=async()=>{
    await click('.manual-dialog > header button');
    await until(()=>!opened(),'close manual');
    await pause(120);
  };
  const select=async id=>{
    await click('[data-guide="'+id+'"]');
    await until(()=>article()?.dataset.chapter===id,id);
  };
  const projects=async()=> (await (await fetch('/api/projects')).json()).projects;
  const nativeReady=()=>q('[data-testid=app-shell][data-native-menu=true]');
  try {
    const original=window.fetch.bind(window);
    window.fetch=async (url,init)=>{
      const u=new URL(url instanceof Request?url.url:url,location.href);
      if(u.protocol==='ipc:'||u.protocol==='blob:')return original(url,init);
      test(u.origin===location.origin,'external request');
      test(!/\/api\/(?:generate|upload-temp|generation\/jobs)/.test(u.pathname)||!init?.method||init.method==='GET','generation');
      if (u.pathname==='/api/project-archives/import') test(u.search==='?mode=new','replace mode');
      return original(url,init);
    };
    await until(nativeReady,'native menu handshake');
    test(!q('.studio-topbar [aria-label="Open settings"]'),'duplicated settings');
    const originalId=await until(()=>localStorage.getItem('kie_current_project_id'),'loaded project');
    const hash=location.hash;
    const before=await projects();
    const expected=files.filter(n=>n.endsWith('.zip')).length;
    if(pass===2){
      test(before.length===(examples?expected+1:1),'reopened project count '+before.length);
      test(new Set(before.map(p=>p.id)).size===before.length,'project IDs');
      await open();
      await until(()=>article().dataset.chapter==='hyperframes','resume saved topic');
      test(article().scrollTop>20,'resume reading position '+article().scrollTop);
      test(article().lang==='th','Thai guide follows the application');
      await close();
      if(native){
        await command('goEditing');
        const editor=await until(()=>q('[data-editor=editing]'),'enter editor');
        await command('goShooting');
        await until(()=>q('[data-editor=shooting]'),'switch active editor to Shooting');
        await command('goEditing');
        await until(()=>q('[data-editor=editing]'),'return to Editing');
        test(editor===q('[data-editor=editing]'),'menu remounted the editor');
        test(localStorage.getItem('kie_current_project_id')===originalId,'workspace changed project');
      }
      return report('DONE MANUAL reopened '+before.length+' projects and guide');
    }
    test(before.length===1,'disposable profile');
    await open();
    test(article().dataset.chapter==='start','first chapter');
    await click('.manual-language');
    await until(()=>article().lang==='th'&&document.documentElement.lang==='en','separate guide language');
    await click('.manual-language');
    await until(()=>article().lang==='en','English edition');
    test(q('.manual-copy h1')?.textContent.includes('Kai Media Studio'),'guide heading');
    test(q('.manual-copy .manual-link'),'missing internal links');
    await click('.manual-copy .manual-link');
    await until(()=>article()?.dataset.chapter==='hyperframes','internal link');
    await click('.manual-tools button:nth-child(2)');
    await until(()=>article()?.dataset.chapter==='start','back');
    await click('.manual-picture');
    const picture=await until(()=>q('.manual-zoom[open] .studio-scroll img'),'enlarged image');
    await picture.decode();
    await click('.manual-zoom[open] button[aria-pressed=false]');
    await until(()=>q('.manual-zoom[open] button[aria-pressed=true]')&&picture.clientWidth===picture.naturalWidth,'zoom to actual size');
    await click('.manual-zoom[open] button[aria-pressed=true]');
    await until(()=>q('.manual-zoom[open] button[aria-pressed=false]'),'fit image');
    await click('.manual-zoom > header button');
    if(native) {
      await command('searchManual');
      await until(()=>document.activeElement===q('.manual-search input'),'menu → search');
    }
    const search=q('.manual-search input');
    type(search,'เรือใบ');
    await until(()=>q('[data-guide=morning-river] mark'),'bilingual text search');
    await select('morning-river');
    test(q('.manual-copy mark')||document.documentElement.lang==='en','search highlight');
    type(search,'not-a-match-123abc');
    await until(()=>!q('[data-guide]'),'empty results');
    type(search,'');
    const found=[];
    for(const project of [false,true]){
      if(project&&native){
        await command('projectGuides');
        await until(()=>q('.manual-tabs button:last-child[aria-pressed=true]'),'project guides');
      } else await click('.manual-tabs button:'+(project?'last':'first')+'-child');
      for(const [section,ids] of Object.entries(contents)){
        if((section==='Project Guides')!==project)continue;
        for(const id of ids){
          await select(id);
          test(q('.manual-copy h1')?.textContent.trim(),id+' title');
          test(article().scrollWidth<=article().clientWidth+1,id+' overflow');
          const imgs=all('.manual-picture img');
          for(const img of imgs){img.loading='eager';await img.decode();test(img.naturalWidth>0,id+' missing screenshot');}
          if(!examples||!project)continue;
          for(const player of all('.manual-examples video')){
            player.preload='metadata';
            player.load();
            await until(()=>player.duration>0,id+' movie metadata');
            found.push(decodeURIComponent(new URL(player.src).pathname.split('/').pop()));
          }
          for(const btn of all('[data-manual-import]')){
            const name=btn.dataset.manualImport;
            report('STEP package '+name);
            const confirm='body > dialog[open] form button:last-child';
            if(!found.some(n=>n.endsWith('.zip'))){
              btn.click();
              await click('body > dialog[open] form button:first-child');
              test((await projects()).length===1,'cancel must keep project list');
            }
            const count=(await projects()).length;
            btn.click();
            await click(confirm);
            await until(()=>q('.manual-examples [role=status] button:not(:disabled)'),name+' import',30000);
            test((await projects()).length===count+1,name+' count');
            test(localStorage.getItem('kie_current_project_id')===originalId,name+' changed open project');
            found.push(name);
          }
        }
      }
    }
    if(examples)test(found.sort().join(',')===files.sort().join(','),'sample count '+found.length);
    await close();
    test(location.hash===hash,'guide changed workspace');
    if(native){
      await command('settings');
      await click('.settings-dialog .settings-close');
      await until(()=>!q('.settings-dialog'),'close settings');
      await command('newProject');
      await until(()=>q('form input[placeholder="Untitled Project"]'),'new project dialog');
      await click('form button[title="Close"]');
      await until(()=>!q('form input[placeholder="Untitled Project"]'),'dismiss new project dialog');
      await command('appearance');
      await until(()=>document.documentElement.dataset.theme==='light','theme');
      await command('shortcuts');
      await until(()=>q('#settings-shortcuts:not([hidden])'),'keyboard shortcuts');
      await click('.settings-dialog .settings-close');
      await until(()=>!q('.settings-dialog'),'close shortcuts');
      await command('goLibrary');
      await until(()=>q('[data-collection=Library]'),'File → Library');
      await command('goVideo');
      await until(()=>q('[data-workspace-page=Video][aria-current=page]'),'Create → Video');
      await command('goEditing');
      await until(()=>q('[data-testid=production-toolbar][data-mode=editor]'),'editing');
      test(!q('.production-actions .studio-theme'),'extra theme button');
    }
    await open();
    if(!q('[data-guide=hyperframes]'))await click('.manual-tabs button:last-child');
    await select('hyperframes');
    article().dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,code:'Space',key:' ',cancelable:true}));
    test(!!opened()&&article().dataset.chapter==='hyperframes','workspace stole space');
    article().scrollTop=320;
    await pause(120);
    await close();
    if(native)test(q('[data-testid=production-toolbar][data-mode=editor]'),'lost editor');
    report('DONE MANUAL '+Object.values(contents).flat().length+' guides, '+found.length+' examples, profile preserved');
  }catch(e){report('FAIL MANUAL '+String(e).slice(0,315)+' '+String(e.stack).slice(0,165));}
}

async function launch(pass){
  const lang=pass===1?'en':'th';
  await fs.writeFile(path.join(home,'interface-language.txt'),lang);
  await fs.writeFile(path.join(dist,'benchmark.js'),'('+check.toString()+')('+JSON.stringify({native,examples,contents,files,pass})+');');
  await exec('codesign',['--force','--sign','-',bundle]);
  const child=spawn(path.join(bundle,'Contents/MacOS/mediakie'),['--smoke-test','--smoke-home',home,'--smoke-window','--smoke-port',port],{cwd:home});
  const os=async what=>(await exec('osascript',['-e','tell application "System Events" to tell (first application process whose unix id is '+child.pid+') to '+what],{timeout:6000})).stdout.trim();
  const translate=name=>lang==='th'?thai[name]:name;
  const actions={manual:['Help','Kai Media Studio Guide'],searchManual:['Help','Search guides…'],projectGuides:['Help','Project Guides'],
    settings:['Kai Media Studio','Settings…'],goLibrary:['File','Library'],goVideo:['Create','Video'],
    newProject:['File','New project…'],goShooting:['Workspace','Shooting'],
    shortcuts:['Help','Keyboard shortcuts…'],appearance:['View','Switch to light theme'],goEditing:['Workspace','Editing']};
  let ok=false,stderr='',error;
  const timer=setTimeout(()=>child.kill(),140000);
  child.stderr.on('data',s=>stderr=(stderr+s.toString()).slice(-420));
  const exit=new Promise(r=>child.once('exit',r));
  try{
    for await(const line of createInterface({input:child.stdout})){
      if(/^DONE MANUAL /.test(line))ok=true;
      if(/^(FAIL|STEP|WINDOW|DONE)/.test(line))console.log(line);
      if(native&&line.startsWith('STEP MENU ')){
        const id=line.slice('STEP MENU '.length);
        const [group,item]=actions[id].map(translate);
        if(id==='manual'){
          const labels=await os('get name of menu bar items of menu bar 1');
          console.log(labels);
          for (const key of ['File','Create','Workspace','View','Window','Help','Edit'])assert(labels.includes(translate(key)),key);
          if(pass===1){
            const edit=await os('get name of menu items of menu 1 of menu bar item "Edit" of menu bar 1');
            assert(edit.includes('Copy')&&edit.includes('Paste')&&edit.includes('Undo'),edit);
          }
        }
        const target='menu item "'+item+'" of menu 1 of menu bar item "'+group+'" of menu bar 1';
        assert.equal(await os('get enabled of '+target),'true',id);
        await os('click '+target);
      }
    }
  }catch(e){error=e;child.kill();}
  const code=await exit;
  clearTimeout(timer);
  if(error)throw error;
  assert.ok(ok&&code===0,'Mac manual test exited '+code+' '+stderr);
}
try{
  await exec('codesign',['--verify','--strict','--deep',source]);
  await fs.cp(source,bundle,{recursive:true,verbatimSymlinks:true});
  await launch(1);
  await launch(2);
}finally{
  await Promise.all([tmp,home].map(p=>fs.rm(p,{recursive:true,force:true})));
}
