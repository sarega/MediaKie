import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {driver,popup} from './check-agent-window-ui.mjs';
import {start} from './check-engine-desktop.mjs';
import {copyFixtureTree} from './engine-test-copy.mjs';

const t=id=>'[data-testid="'+id+'"]',get=s=>'document.querySelector('+JSON.stringify(s)+')';
export async function checkUpdateUI(browser){
  if(process.argv.includes('--muse'))return checkUpdateScreen(browser,false,true);
  if(process.argv.includes('--online'))return checkOnlineUpdates(browser);
  if(process.argv.includes('--ready'))return checkApprovedUpdate(browser);
  await checkUpdateScreen(browser,false);
  await checkUpdateScreen(browser,true);
}
// A real update from the approved older pack coexists with an unapproved,
// simulated upstream release. Never use the user's engine folders.
async function checkApprovedUpdate(browser){
  const root=await fs.mkdtemp(join(tmpdir(),'mk-update-ready-'));
  const runtime=process.env.MK_UPDATES_APP?resolve(process.env.MK_UPDATES_APP,'Contents/Resources/runtime'):undefined;
  const endpoint='/api/desktop/production-engines';
  try{
    if(!runtime){
      await fs.cp('dist',join(root,'dist'),{recursive:true});
      await fs.copyFile('dist/server.cjs',join(root,'server.cjs'));
    }
    await writeUpdateFixture(root);
    const earlier='hyperframes-0.10.82',approved='hyperframes-0.10.87';
    await copyFixtureTree(resolve('build/ProductionEngines',earlier),join(root,'data/engine-inbox',earlier));
    await copyFixtureTree(resolve('build/ProductionEngines',approved),join(root,approved));
    const firstInstall='bloodshot-0.1.2-v1',pack=resolve('build/ProductionEngines',firstInstall);
    const withBloodshot=await fs.stat(pack).then(s=>s.isDirectory(),()=>false);
    if(withBloodshot)await copyFixtureTree(pack,join(root,'data/engine-inbox',firstInstall));
    await start(root,async({host,launch})=>{
      const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
      const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
      const headers={cookie:'mk_desktop='+cookie,'X-MediaKie-Workshop':'1','Content-Type':'application/json'};
      const current=async()=>(await (await fetch(host+endpoint,{headers})).json()).items.find(i=>i.id==='hyperframes');
      const older=(await current()).restoreRelease;
      assert.equal(older.version,'0.10.82');
      const restored=await fetch(host+endpoint,{headers,method:'POST',
        body:JSON.stringify({id:'hyperframes',action:'restore',review:older.review,confirm:true})});
      assert.equal(restored.status,200);
      assert.equal((await current()).installed,older.version);
      await browser(host,async api=>{
        const {click,until,run,snap}=driver(api);
        const card='[data-release="HyperFrames"]',update=t('review-update-hyperframes');
        const ready=card+' [data-availability="Ready to update"]';
        const future=card+' [data-availability^="Cannot update"]';
        const changes=()=>api.requests.filter(r=>r.method==='POST'&&r.url.endsWith(endpoint));
        await run("localStorage.setItem('kie_interface_language','th')");
        await api.cmd('Page.reload',{ignoreCache:true});await api.wait(1100);
        await api.size(1440,970);
        await click(t('open-updates'));await click('[data-update-tab="media"]');
        await until(get('[data-model="qwen3-5/text-to-image"] [data-availability^="Not available"]')+'?.innerText.includes("ยังใช้ไม่ได้")');
        await snap('ready-media');
        await click('[data-update-tab="chat"]');
        await until(get('[data-model="claude-opus-5-6"] [data-availability="Ready to add"]')+'?.innerText.includes("เพิ่มเข้า Agent ได้")');
        await snap('ready-llm');
        await click('[data-update-tab="engines"]');
        await until(get(card+' [data-availability="Download and test first"]'));
        await click(t('review-download-hyperframes'));
        await until(get('[data-engine-review="download"]')+'?.innerText.includes("registry.npmjs.org")');
        await click('[data-engine-review="download"] button:first-child');
        if(withBloodshot){
          await until(get('[data-release="Bloodshot"] [data-availability="Ready to install"]')+'?.innerText.includes("พร้อมติดตั้ง")');
          await click(t('review-install-bloodshot'));
          await until(get('[data-engine-review="install"]')+'?.innerText.includes("Bloodshot")');
          await click('[data-engine-review="install"] button:first-child');
        }
        assert.equal(changes().length,0);
        assert(!await run('!!'+get(update)));
        await fs.rename(join(root,approved),join(root,'data/engine-inbox',approved));
        await click(t('update-center')+' > div:first-child button');
        await until(get(ready)+'?.innerText.includes("พร้อมอัปเดต") && '+get(ready)+'.innerText.includes("0.10.87")');
        await until(get(future)+'?.innerText.includes("ยังอัปเดตไม่ได้") && '+get(future)+'.innerText.includes("0.10.88")');
        await run(get(t('update-center'))+'.scrollIntoView({block:"start"})');
        await api.wait(180);
        await snap('ready-before');
        await click(update);
        await until(get('[data-engine-review="update"]')+'?.innerText.includes("0.10.87")');
        assert.equal(changes().length,0);
        await click('[data-engine-review="update"] button:first-child');
        await until('!'+get(t('engine-confirm')));
        assert.equal((await current()).installed,older.version);
        await click(update);await click(t('engine-confirm'));
        await until(get(card+' [data-availability="App version installed"]')+'?.innerText.includes("0.10.87")',120000);
        assert.equal((await current()).installed,'0.10.87');
        assert.equal(changes().length,1);
        assert(await run('!'+get(update)+' && !!'+get(future)));
        if(withBloodshot){
          // Keep the real pack intact. Simulate a partial copy in this test's inbox.
          const inbox=join(root,'data/engine-inbox',firstInstall);
          await fs.rename(inbox,join(root,firstInstall));
          await fs.mkdir(inbox);
          const local=async()=>(await (await fetch(host+endpoint,{headers})).json()).items.find(i=>i.id==='bloodshot');
          const test=await fetch(host+endpoint,{headers,method:'POST',
            body:JSON.stringify({id:'bloodshot',action:'test',review:(await local()).review,confirm:true})});
          assert(!test.ok);
          assert.equal((await local()).test.passed,false);
          await click(t('update-center')+' > div:first-child button');
          await until(get('[data-release="Bloodshot"] [data-availability="Compatibility test failed"]'));
          assert(!await run('!!'+get(t('review-install-bloodshot'))));
          assert(await run(get(t('bloodshot-install'))+'.disabled && !'+get(t('bloodshot-test'))+'.disabled'));
          assert(!(await local()).installed);
          console.log('PASS failed compatibility test disables install but allows another test.');
        }
        assert.deepEqual(api.issues,[]);
        console.log('PASS approved upgrade, separate unapproved release, cancel without mutation, one confirmation and refreshed state.');
      },cookie);
    },resolve('scripts/fixtures/update-transport.cjs'),runtime);
  }finally{await fs.rm(root,{recursive:true,force:true,maxRetries:5});}
}
// Optional read-only registry check against a packaged app in an empty home.
async function checkOnlineUpdates(browser){
  const root=await fs.mkdtemp(join(tmpdir(),'mk-updates-online-'));
  const runtime=resolve(process.env.MK_UPDATES_APP??'src-tauri/target/release/bundle/macos/Kai Media Studio.app','Contents/Resources/runtime');
  try{
    const {arch}=JSON.parse(await fs.readFile(join(runtime,'runtime.json'),'utf8'));
    await start(root,async({host,launch})=>{
      const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
      const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
      await browser(host,async api=>{
        const {click,until,run,snap}=driver(api);
        const saved='JSON.parse(localStorage.getItem("mediakie_update_review_v1")||"{}")';
        await until(saved+'.openCode?.cli?.version',18000);
        const feed=await run(saved+'.openCode');
        assert(feed.sdk?.version&&feed.plugin?.version&&feed['cli-darwin-'+arch]?.version);
        await run("localStorage.setItem('kie_interface_language','th')");
        await api.cmd('Page.reload',{ignoreCache:true});await api.wait(1100);
        await api.size(1440,970);await click(t('open-updates'));await click('[data-update-tab="opencode"]');
        await until(get(t('opencode-local'))+'?.innerText.includes("ยังส่งงานไม่ได้")');
        for(const [name,release] of Object.entries(feed)){
          await until(get('[data-opencode-package="'+name+'"]')+'?.innerText.includes('+JSON.stringify(release.version)+')');
        }
        assert(!api.requests.some(r=>r.method==='POST'&&r.url.includes('/api/providers/opencode')));
        assert.deepEqual(api.issues,[]);
        await snap('OpenCode-TH');
        console.log('PASS Thai packaged OpenCode UI matches live registry',Object.values(feed).map(r=>r.version).join(' / '));
      },cookie);
    },undefined,runtime);
  }finally{await fs.rm(root,{force:true,recursive:true,maxRetries:5});}
}
async function checkUpdateScreen(browser,onlyOpenCode,muse=false){
  const root=await fs.mkdtemp(join(tmpdir(),'mk-update-center-'));
  const runtime=process.env.MK_UPDATES_APP?resolve(process.env.MK_UPDATES_APP,'Contents/Resources/runtime'):undefined;
  try{
    if(!runtime){
      await fs.cp('dist',join(root,'dist'),{recursive:true});
      await fs.copyFile('dist/server.cjs',join(root,'server.cjs'));
    }
    await writeUpdateFixture(root,onlyOpenCode,muse);
    await start(root,async({host,launch})=>{
      const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
      const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
      if(muse){
        const {checkMuseVideoUI}=await import('./check-muse-video-ui.mjs');
        await browser(host+'/#workspace=Video',checkMuseVideoUI,cookie);
        assert.equal(await fs.readFile(join(root,'muse-png-tested'),'utf8'),'1');
        const submitted=JSON.parse(await fs.readFile(join(root,'muse-request.json'),'utf8'));
        assert.equal(submitted.model,'muse/video-2-0');
        assert.deepEqual(submitted.input.reference_images,['https://example.com/muse-frame.png']);
        assert.match(submitted.input.prompt,/@Image1/);
        assert(!('reference_image_urls' in submitted.input));
        console.log('PASS Muse I2V PNG and reference_images through the packaged server with a simulated Kie transport.');
        return;
      }
      await browser(host,async api=>{
        const {click,until,run,snap,cmd,size,wait}= {...api,...driver(api)};
        const nav=t('open-updates'),badge=nav+' .studio-pending';
        const tab=name=>'[data-update-tab="'+name+'"]';
        const filter=name=>'[data-filter="'+name+'"]';
        const row=(name,model)=>'[data-testid=update-center] [data-model="'+model+'"]'+name;
        const chat=t('agent-library')+' [data-model="claude-opus-5-6"]';
        const checkWidth=async()=>assert(await run('Array.from(document.querySelectorAll(".settings-pane:not([hidden]), [data-testid=update-center]")).every(e=>e.scrollWidth<=e.clientWidth+2)'));
        const saved='JSON.parse(localStorage.getItem("mediakie_update_review_v1")||"{}")';
        await until(get(badge)+' && '+saved+'.openCode?.cli?.version==="2.8.1" && '+saved+'.releases?.HyperFrames?.version');
        if(onlyOpenCode){
          await until(get(badge)+'.innerText==="1"');
          await click(nav);
          await until(get(tab('opencode'))+'?.getAttribute("aria-pressed")==="true"');
          await until(get(t('opencode-local'))+'?.innerText.includes("Not installed")');
          assert(!(await run(saved+'.catalog')));
          assert(!(await run('!!'+get(t('update-center')+' > [role=alert]'))));
          await checkWidth();await snap('opencode-alone');
          await size(390,844);await checkWidth();await snap('opencode-narrow');
          await size(1380,874);
          await click(t('opencode-ack'));
          await until('!'+get(badge));
          await cmd('Page.reload',{ignoreCache:true});await wait(1000);
          await until(get(nav)+' && !'+get(badge));
          await click(nav);await click(tab('opencode'));
          await until(get(t('opencode-ack'))+'.getAttribute("aria-pressed")==="true"');
          const refresh=t('update-center')+' > div:first-child button';
          const notice=get(t('opencode-updates'))+'.innerText.includes("Last known")';
          await cmd('Network.setBlockedURLs',{urls:['https://*','*/api/providers/opencode-updates*']});
          await click(refresh);
          await until(notice+' && !'+get(refresh)+'.disabled');
          await click(t('opencode-prepare'));
          await until(get(t('opencode-updates')+' textarea')+'.value.includes("(cached)")');
          await click(t('opencode-prepare'));
          await snap('opencode-offline');
          await cmd('Network.setBlockedURLs',{urls:['https://*']});
          await click(refresh);
          await until('!'+notice+' && !'+get(refresh)+'.disabled');
          await until('!'+get(badge)+' && '+get(t('opencode-ack'))+'.getAttribute("aria-pressed")==="true"');
          assert.deepEqual(api.issues,[]);
          console.log('PASS OpenCode-only alert without Kie credentials, direct tab, narrow layout, offline review, refresh and zero count on restart.');
          return;
        }
        await until(saved+'.catalog');
        await until('Number('+get(badge)+'.innerText)>=4');
        const total=Number(await run(get(badge)+'.innerText'));
        assert(total>=3);
        await click(nav);await until(get(t('update-center')));
        await until(get(tab('opencode'))+'.innerText.includes("2.8.1")');
        await until(get(row('','qwen3-5/text-to-image')));
        await until(get(row(' [data-availability^="Not available"]','qwen3-5/text-to-image')));
        assert(!await run(get(t('update-center'))+'.textContent.toLowerCase().includes("pending review")'));
        await snap('media');
        await click(row(' button:last-child','qwen3-5/text-to-image'));
        await until(get(badge)+'.innerText==="'+(total-1)+'"');
        await click(filter('older'));
        await until(get(row('','wan/2-2-a14b-image-to-video-turbo'))+'.innerText.includes("wan/2-7-image-to-video")');
        await snap('older');
        await click(filter('soon'));
        await until(get(row('','magi-2-5/image-to-video')));
        await until(get(row(' [data-availability="Coming soon"]','magi-2-5/image-to-video')));
        await click(tab('chat'));
        await until(get(chat+' [data-availability="Ready to add"]'));
        if(!process.env.MK_UPDATE_FIXTURE){
          await until(get(row(' [data-availability^="Cannot add yet"]','fixture-unapproved-chat')));
          assert(await run(get(row(' button[aria-pressed]','fixture-unapproved-chat'))+'.disabled'));
        }
        await click('[data-agent-filter="ready"]');
        assert(!await run('!!'+get(row('','fixture-unapproved-chat'))));
        await snap('ready-agent');
        await click(chat+' button[aria-pressed=false]');
        await until(get(chat+' [data-availability="Save to add"]'));
        await click('[data-agent-filter="all"]');
        await click(t('save-agent-models'));
        await until(get(chat+' [data-availability="In Agent"]'));
        await until(get(t('save-agent-models'))+'.disabled && '+get(tab('chat'))+'.innerText.includes("3 /")');
        await snap('chat');
        await click(tab('opencode'));
        await until(get(t('opencode-local'))+'.innerText.includes("Not installed")');
        await until(get(t('opencode-local'))+'.innerText.includes("sending paused")');
        await until(get(t('opencode-updates'))+'.innerText.includes("different versions")');
        await until(get(t('opencode-updates')+' [data-availability^="Cannot update"]'));
        await checkWidth();await snap('opencode');
        await click(t('opencode-prepare'));
        await until(get(t('opencode-updates')+' textarea')+'.value.includes("@opencode/sdk 2.8.1")');
        await click(t('opencode-prepare'));
        await click(t('opencode-recheck'));
        await click(t('opencode-ack'));
        await until(get(badge)+'.innerText==="'+(total-3)+'"');
        await click(t('opencode-ack'));
        await until(get(badge)+'.innerText==="'+(total-2)+'"');
        await click(t('opencode-ack'));
        await until(get(badge)+'.innerText==="'+(total-3)+'"');
        await until(get(tab('chat'))+'.innerText.includes("3 /")');
        await click(tab('engines'));
        await until(get(t('hyperframes-download')));
        await until(get('[data-release="HyperFrames"] [data-availability="Download and test first"]'));
        assert(!await run('!!'+get(t('review-update-hyperframes'))));
        await click(t('prepare-HyperFrames'));
        await until(get('[data-testid=update-center] textarea[aria-label="Compatibility review"]')+'.value.includes("0.10.88")');
        await click(t('prepare-HyperFrames'));
        await click(t('hyperframes-download'));
        await until(get(t('updates-engine-manager'))+'.innerText.includes("registry.npmjs.org")');
        await snap('engines');
        await checkWidth();
        await size(900,680);await checkWidth();
        await size(1380,874);
        await run("localStorage.setItem('kie_interface_language','th')");
        await cmd('Page.reload',{ignoreCache:true});await wait(1200);
        await until(get(badge)+'.innerText==="'+(total-3)+'"');
        await click(nav);
        await click(tab('media'));await click(filter('skipped'));
        await until(get(row('','qwen3-5/text-to-image')));
        await until(get(t('update-center'))+'.innerText.includes("อัปเดต")');
        await snap('thai');
        await click(tab('opencode'));
        await until(get(t('opencode-ack'))+'.getAttribute("aria-pressed")==="true"');
        await until(get(t('opencode-local'))+'.innerText.includes("ยังส่งงานไม่ได้")');
        await checkWidth();await snap('thai-opencode');
        await size(900,680);await checkWidth();await size(1380,874);
        await click(tab('chat'));
        await until(get(chat+' button[aria-pressed=true]'));
        await click('.settings-close');
        await click(t('open-agent-window'));
        const child=await popup(api.port,host,api.issues);
        try{
          const agent=driver(child);
          await agent.until(get(t('workspace-engine')+' option[value="kie:claude-opus-5-6"]'));
          await agent.set(t('workspace-engine'),'kie:claude-opus-5-6');
          await agent.until('document.body.innerText.includes("api.kie.ai")');
          await agent.snap('agent-selected');
          await agent.set(t('workspace-message'),'ช่วยตรวจรายการอัปเดต');
          await agent.click(t('workspace-preview'));
          await agent.until(get(t('agent-review'))+'?.innerText.includes("claude-opus-5-6")');
          await agent.until(get(t('agent-allow-uncapped'))+' && '+get(t('agent-send'))+'?.disabled');
          await agent.snap('agent-review');
          await agent.click(t('agent-review-back'));
        }finally{child.close();}
        assert.deepEqual(api.issues,[]);
        console.log('PASS one-click notification, old/soon/skip, Thai restart, three saved IDs, Agent popup and credit review, OpenCode version and file review, download review, desktop layout.');
      },cookie);
    },resolve('scripts/fixtures/update-transport.cjs'),runtime);
    assert(!(await fs.stat(join(root,'unexpected-provider-post')).catch(()=>null)));
  }finally{await fs.rm(root,{force:true,recursive:true,maxRetries:5});}
}

export async function writeUpdateFixture(root,onlyOpenCode=false,museTest=false){
  const fixture=process.env.MK_UPDATE_FIXTURE?JSON.parse(await fs.readFile(process.env.MK_UPDATE_FIXTURE,'utf8')):{
    rows:[...['qwen3-5/text-to-image','wan/2-2-a14b-image-to-video-turbo','magi-2-5/image-to-video','other/video',
      'claude-opus-5-6','deepseek-v4-1-flash','gemini-3-8-flash','fixture-unapproved-chat'].map((model,i)=>({model,title:model,taskType:[i>=4?'Chat':i===0?'Text to Image':'Image to Video']})),
      {model:'muse/video-2-0',title:'Muse Video 2.0',taskType:['Text to Video','Image to Video','Video to Video']}],
    menu:'<a href="/qwen-image-3-5">Qwen<span>New</span></a><a href="/magi-2-5">MAGI (Coming Soon)New</a><a href="/claude-opus-5-6">Claude New</a>',
  };
  await fs.mkdir(join(root,'data'));
  if(!onlyOpenCode)await fs.writeFile(join(root,'data/providers.json'),JSON.stringify({keys:{kie:'fixture-only'}}));
  await fs.writeFile(join(root,'update-fixture.json'),JSON.stringify({...fixture,onlyOpenCode,museTest}));
}
