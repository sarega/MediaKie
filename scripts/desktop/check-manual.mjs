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
  let serial=0;
  // Repeated clicks on the same item still need distinct WebView titles.
  const command=async id=>{report('STEP MENU '+id+' '+(++serial));await pause(190);};
  const press=(key,code,modifiers={})=>{
    const event=new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key,code,...modifiers});
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  };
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
    if(location.hash.startsWith('#agent/')){
      await until(()=>q('[data-testid=workspace-message]'),'Agent composer');
      const port=new BroadcastChannel('manual-check-agent');
      port.postMessage('connected');
      port.close();
      return;
    }
    await until(nativeReady,'native menu handshake');
    test(!q('.studio-topbar [aria-label="Open settings"]'),'duplicated settings');
    const originalId=await until(()=>localStorage.getItem('kie_current_project_id'),'loaded project');
    const hash=location.hash;
    const before=await projects();
    const expected=files.filter(n=>n.endsWith('.zip')).length;
    if(pass===2){
      test(before.length===(examples?expected+1:1),'reopened project count '+before.length);
      test(new Set(before.map(p=>p.id)).size===before.length,'project IDs');
      if(examples){
        const sample=before.find(p=>p.name==='Electric Runabout');
        test(sample&&sample.id!==originalId,'new Runabout project after restart');
        const response=await fetch('/api/projects/'+encodeURIComponent(sample.id)+'/production');
        test(response.ok,'read imported sources');
        const {studio,motionSources,sceneSources,assets}=await response.json();
        test(motionSources.map(s=>s.revision).join(',')==='1,2','Motion revisions');
        test(sceneSources.map(s=>s.spec.preset).join(',')==='runabout,runabout,camera','saved scene versions');
        const {clips,audio,overlays}=studio.sequence;
        test(clips.length===3&&audio.length===1&&overlays.length===2,'three cuts, sound and titles');
        test(overlays[0].id!==overlays[1].id&&overlays[0].assetId===overlays[1].assetId,'separate title instances');
        for(const item of [...clips,...audio,...overlays]){
          const asset=assets.find(a=>a.id===item.assetId);
          test(asset&&asset.url.startsWith('/projects/'+sample.id+'/library/'),'sample references');
          test((await fetch(asset.url,{method:'HEAD'})).ok,'missing media '+asset.name);
        }
      }
      await open();
      await until(()=>article().dataset.chapter==='hyperframes','resume saved topic');
      test(article().scrollTop>20,'resume reading position '+article().scrollTop);
      test(article().lang==='th','Thai guide follows the application');
      await close();
      if(native){
        await command('goEditing');
        const editor=await until(()=>q('[data-editor=editing]'),'enter editor');
        const overlay=()=>q('.studio-nav[data-overlay=true]');
        const gen=()=>q('[data-testid=timeline-ai-gen-panel]')?.getClientRects().length;
        const bin=()=>q('[data-editor-panel=library]')?.getAttribute('aria-expanded')==='true';
        await command('sidebar');
        await until(overlay,'floating Main Menu');
        test(!press('E','KeyE',{shiftKey:true})&&q('[data-editor=editing]'),'shortcut behind Main Menu');
        press('Escape','Escape');
        await until(()=>!overlay(),'dismiss Main Menu');
        test(press('ฃ','Backslash',{metaKey:true}),'Thai Main Menu shortcut');
        await until(overlay,'reopen Main Menu');
        await command('sidebar');
        await until(()=>!overlay(),'hide Main Menu');
        await command('showAi');
        await until(gen,'open AI Gen in Editing');
        await command('hideAi');
        await until(()=>!gen(),'hide AI Gen in Editing');
        const wasOpen=bin();
        await command(wasOpen?'hideLibrary':'showLibrary');
        await until(()=>wasOpen!==bin(),'toggle project library');
        test(press('B','KeyB',{shiftKey:true}),'library shortcut');
        await until(()=>wasOpen===bin(),'restore project library');
        const storageKey='mediakie-editor-shortcuts-v1';
        localStorage.setItem(storageKey,JSON.stringify({aiGen:['Shift+U']}));
        window.dispatchEvent(new Event(storageKey));
        await until(()=>q('[data-testid=toggle-ai-gen-panel]')?.getAttribute('aria-keyshortcuts')==='Shift+U','custom AI Gen hint');
        test(!press('G','KeyG',{shiftKey:true}),'old shortcut still active');
        await command('customAi');
        await until(gen,'open AI Gen with remapped menu hint');
        test(press('U','KeyU',{shiftKey:true}),'custom AI Gen shortcut');
        await until(()=>!gen(),'custom AI Gen shortcut did not hide panel');
        localStorage.removeItem(storageKey);
        window.dispatchEvent(new Event(storageKey));
        await command('fitTimeline');
        await command('toShooting');
        await until(()=>q('[data-editor=shooting]'),'Actions to Shooting');
        const director=()=>q('[data-testid=editor-inspector-panel]')?.getClientRects().length;
        await command('hideAi');
        await until(()=>!director(),'hide AI Gen in Shooting');
        await command('showAi');
        await until(director,'open AI Gen in Shooting');
        await command('toEditing');
        await until(()=>q('[data-editor=editing]'),'Actions to Editing');
        await command('goShooting');
        await until(()=>q('[data-editor=shooting]'),'switch active editor to Shooting');
        await command('goEditing');
        await until(()=>q('[data-editor=editing]'),'return to Editing');
        await command('goLibrary');
        await until(()=>q('[data-collection=Library]'),'leave the mounted editor');
        test(!press('E','KeyE',{shiftKey:true})&&!press('G','KeyG',{shiftKey:true}),'inactive timeline received shortcuts');
        await command('returnEditor');
        await until(()=>q('[data-editor=editing]')?.getClientRects().length,'reopen the existing timeline');
        test(editor===q('[data-editor=editing]'),'menu remounted the editor');
        const port=new BroadcastChannel('manual-check-agent');
        let connected=false;
        port.onmessage=({data})=>{connected=data==='connected';};
        await command('agent');
        await until(()=>connected,'open Agent with Actions');
        port.close();
        await command('agent');
        await pause(500);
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
    await click('[data-guide-link=motion-source]');
    await until(()=>article()?.dataset.chapter==='motion-source','creative brief link');
    test(article().textContent.includes('Save source'),'independent source instructions');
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
    returnEditor:['Workspace','Editing'],settings:['Kai Media Studio','Settings…'],goLibrary:['File','Library'],goVideo:['Create','Video'],
    newProject:['File','New project…'],goShooting:['Workspace','Shooting'],
    agent:['Actions','Agent window'],sidebar:['Actions','Main Menu'],customAi:['Actions','Show AI Gen'],showAi:['Actions','Show AI Gen'],hideAi:['Actions','Hide AI Gen'],
    showLibrary:['Actions','Show Project Library'],hideLibrary:['Actions','Hide Project Library'],
    fitTimeline:['Actions','Fit timeline'],toShooting:['Actions','Switch to Shooting'],toEditing:['Actions','Switch to Editing'],
    shortcuts:['Help','Keyboard shortcuts…'],appearance:['View','Switch to light theme'],goEditing:['Workspace','Editing']};
  let ok=false,checkedHome=false,agentHidden=false,stderr='',error;
  const timer=setTimeout(()=>child.kill(),140000);
  child.stderr.on('data',s=>stderr=(stderr+s.toString()).slice(-420));
  const exit=new Promise(r=>child.once('exit',r));
  try{
    for await(const line of createInterface({input:child.stdout})){
      if(/^DONE MANUAL /.test(line))ok=true;
      if(line==='AGENT_VISIBLE false')agentHidden=true;
      if(/^(FAIL|STEP|WINDOW|DONE)/.test(line))console.log(line);
      if(native&&line.startsWith('STEP MENU ')){
        const id=line.slice('STEP MENU '.length).split(' ')[0];
        const [group,item]=actions[id].map(translate);
        if(id==='manual'){
          const labels=await os('get name of menu bar items of menu bar 1');
          console.log(labels);
          for (const key of ['File','Create','Workspace','View','Actions','Window','Help','Edit'])assert(labels.includes(translate(key)),key);
          if(pass===1){
            const edit=await os('get name of menu items of menu 1 of menu bar item "Edit" of menu bar 1');
            assert(edit.includes('Copy')&&edit.includes('Paste')&&edit.includes('Undo'),edit);
            if(!checkedHome){
              const menu='menu 1 of menu bar item "Actions" of menu bar 1';
              const inactive=(await os('get name of menu items of '+menu)).split(', ').find(n=>n.endsWith('⇧G'));
              assert(inactive,'missing AI Gen');
              assert.equal(await os('get enabled of menu item "'+inactive+'" of '+menu),'false','inactive editor');
              checkedHome=true;
            }
          }
        }
        if(id==='returnEditor'){
          const menu='menu 1 of menu bar item "'+translate('Actions')+'" of menu bar 1';
          const inactive=(await os('get name of menu items of '+menu)).split(', ').find(n=>n.endsWith('⇧G'));
          assert(inactive&&inactive.startsWith(translate('AI Gen')),'stale editor label');
          assert.equal(await os('get enabled of menu item "'+inactive+'" of '+menu),'false','hidden editor');
        }
        const sub='menu 1 of menu bar item "'+group+'" of menu bar 1';
        let label=item;
        if(group===translate('Actions')){
          const names=(await os('get name of menu items of '+sub)).split(', ');
          const withKey=(name,key)=>names.find(n=>n.startsWith(translate(name))&&n.endsWith(key));
          const key={agent:'⇧⌘K',sidebar:'⌘\\',hideAi:'⇧G',showAi:'⇧G',customAi:'⇧U',toShooting:'⇧E',toEditing:'⇧E',
            hideLibrary:'⇧B',showLibrary:'⇧B',fitTimeline:'⇧Z'}[id];
          label=withKey(actions[id][1],key);
          assert(label,id+' '+names.join(' | '));
          assert(withKey('Agent window','⇧⌘K')&&withKey('Full screen preview','F'),'missing shortcut hints');
          const pilot=withKey('AI Timeline Co-Pilot','⇧P');
          if(id==='toShooting'||id==='toEditing'){
            const active=await os('get enabled of menu item "'+pilot+'" of '+sub);
            assert.equal(active,id==='toShooting'?'true':'false','Editing-only Co-Pilot');
          }
        }
        const target='menu item '+JSON.stringify(label)+' of '+sub;
        assert.equal(await os('get enabled of '+target),'true',id);
        await os('click '+target);
      }
    }
  }catch(e){error=e;child.kill();}
  const code=await exit;
  clearTimeout(timer);
  if(error)throw error;
  assert.ok(ok&&code===0,'Mac manual test exited '+code+' '+stderr);
  if(native&&pass===2)assert(agentHidden,'hide Agent with Actions');
}
try{
  await exec('codesign',['--verify','--strict','--deep',source]);
  await fs.cp(source,bundle,{recursive:true,verbatimSymlinks:true});
  await launch(1);
  await launch(2);
}finally{
  await Promise.all([tmp,home].map(p=>fs.rm(p,{recursive:true,force:true})));
}
