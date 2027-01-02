import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {driver,popup} from './check-agent-window-ui.mjs';
import {start} from './check-engine-desktop.mjs';

const t=id=>'[data-testid="'+id+'"]',get=s=>'document.querySelector('+JSON.stringify(s)+')';
export async function checkUpdateUI(browser){
  if(process.argv.includes('--online'))return checkOnlineUpdates(browser);
  await checkUpdateScreen(browser,false);
  await checkUpdateScreen(browser,true);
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
async function checkUpdateScreen(browser,onlyOpenCode){
  const root=await fs.mkdtemp(join(tmpdir(),'mk-update-center-'));
  try{
    await fs.cp('dist',join(root,'dist'),{recursive:true});
    await fs.copyFile('dist/server.cjs',join(root,'server.cjs'));
    await writeUpdateFixture(root,onlyOpenCode);
    await start(root,async({host,launch})=>{
      const res=await fetch(launch,{redirect:'manual'});assert.equal(res.status,303);
      const cookie=res.headers.get('set-cookie').match(/mk_desktop=([a-f0-9]+)/)[1];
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
        await snap('media');
        await click(row(' button:last-child','qwen3-5/text-to-image'));
        await until(get(badge)+'.innerText==="'+(total-1)+'"');
        await click(filter('older'));
        await until(get(row('','wan/2-2-a14b-image-to-video-turbo'))+'.innerText.includes("wan/2-7-image-to-video")');
        await snap('older');
        await click(filter('soon'));
        await until(get(row('','magi-2-5/image-to-video')));
        await click(tab('chat'));
        await click(chat+' button[aria-pressed=false]');
        await click(t('save-agent-models'));
        await until(get(t('save-agent-models'))+'.disabled && '+get(tab('chat'))+'.innerText.includes("3 /")');
        await snap('chat');
        await click(tab('opencode'));
        await until(get(t('opencode-local'))+'.innerText.includes("Not installed")');
        await until(get(t('opencode-local'))+'.innerText.includes("sending paused")');
        await until(get(t('opencode-updates'))+'.innerText.includes("different versions")');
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
    },resolve('scripts/fixtures/update-transport.cjs'));
    assert(!(await fs.stat(join(root,'unexpected-provider-post')).catch(()=>null)));
  }finally{await fs.rm(root,{force:true,recursive:true,maxRetries:5});}
}

export async function writeUpdateFixture(root,onlyOpenCode=false){
  const fixture=process.env.MK_UPDATE_FIXTURE?JSON.parse(await fs.readFile(process.env.MK_UPDATE_FIXTURE,'utf8')):{
    rows:['qwen3-5/text-to-image','wan/2-2-a14b-image-to-video-turbo','magi-2-5/image-to-video','other/video',
      'claude-opus-5-6','deepseek-v4-1-flash','gemini-3-8-flash'].map((model,i)=>({model,title:model,taskType:[i>=4?'Chat':i===0?'Text to Image':'Image to Video']})),
    menu:'<a href="/qwen-image-3-5">Qwen<span>New</span></a><a href="/magi-2-5">MAGI (Coming Soon)New</a><a href="/claude-opus-5-6">Claude New</a>',
  };
  await fs.mkdir(join(root,'data'));
  if(!onlyOpenCode)await fs.writeFile(join(root,'data/providers.json'),JSON.stringify({keys:{kie:'fixture-only'}}));
  await fs.writeFile(join(root,'update-fixture.json'),JSON.stringify({...fixture,onlyOpenCode}));
}
