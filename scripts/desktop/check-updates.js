void (async()=>{
  const post=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const get=s=>document.querySelector(s);
  const test=id=>'[data-testid="'+id+'"]';
  const tab=id=>'[data-update-tab="'+id+'"]';
  const filter=id=>'[data-filter="'+id+'"]';
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(f,label){
    for(let n=0;n<250;n++){const item=f();if(item)return item;await wait(80);}
    throw Error(label);
  }
  const click=async selector=>{
    const item=await until(()=>{const el=get(selector);return el&&!el.disabled&&el.offsetWidth&&el;},selector);
    item.click();await wait(100);
  };
  const badge=()=>Number(get(test('open-updates')+' .studio-pending')?.innerText??0);
  const qwen='[data-model="qwen3-5/text-to-image"]';
  const claude=test('agent-library')+' [data-model="claude-opus-5-6"] button[aria-pressed]';
  try{
    const after=sessionStorage.getItem('after-update-review');
    if(after){
      await until(()=>get(test('open-updates')),'bell after reload');
      await click(test('open-updates'));await click(tab('media'));await click(filter('skipped'));
      await until(()=>get(qwen)&&get(test('update-center')).innerText.includes('อัปเดต'),'Thai reviews after reload');
      await click(tab('chat'));
      await until(()=>get(claude)?.getAttribute('aria-pressed')==='true'&&get(tab('chat')).innerText.includes('3 /'),'selected model after reload');
      await click(tab('opencode'));
      await until(()=>get(test('opencode-ack'))?.getAttribute('aria-pressed')==='true'&&get(test('opencode-local')).innerText.includes('ยังส่งงานไม่ได้'),'OpenCode review and local status');
      await click(tab('engines'));
      await until(()=>get(test('hyperframes-download')),'engine controls');
      if(badge()!==Number(after))throw Error('acknowledged count changed after reload');
      if(get(test('update-center')).scrollWidth>get(test('update-center')).clientWidth+2)throw Error('horizontal overflow');
      await click('.settings-close');
      location.hash='workspace=Video';
      const form='[data-ui-role="generation-input"]';
      const flow=await until(()=>get(form+' select[aria-label="ขั้นตอนการสร้าง"]'),'Thai workflow menu');
      flow.value='image-to-video';
      flow.dispatchEvent(new Event('change',{bubbles:true}));
      await until(()=>flow.value==='image-to-video','I2V selected');
      await click(form+' button[aria-label^="เลือกโมเดล "]');
      const muse=await until(()=>Array.from(document.querySelectorAll('[aria-label="เลือกโมเดลด่วน"] [aria-label="Meta"] button'))
        .find(b=>b.textContent.includes('Muse Video 2.0')),'Muse in the Meta I2V menu');
      muse.click();
      await until(()=>get(test('muse-input-help'))?.innerText.includes('@Image1')&&
        get(form+' [data-input-key="reference_image_urls"] input[type="file"]')&&flow.value==='image-to-video','inline Muse I2V uploader');
      post('PASS bundled WebKit, bell, bulk skip and restore, Agent 3 saved, engine and OpenCode acknowledgement, Thai reload and Muse I2V picker with inline image input');
      return;
    }
    const count=await until(()=>{
      const saved=JSON.parse(localStorage.getItem('mediakie_update_review_v1')||'{}');
      return saved.catalog&&saved.releases?.HyperFrames?.version&&saved.openCode?.cli?.version&&badge()>=4&&badge();
    },'initial updates');
    await click(test('open-updates'));await click(qwen+' button[aria-pressed]');
    await click(test('skip-selected'));await until(()=>badge()===count-1,'skip count');
    await click(filter('skipped'));await click(qwen+' button:last-child');await until(()=>badge()===count,'restore count');
    await click(filter('pending'));await click(qwen+' button:last-child');await until(()=>badge()===count-1,'single skip');
    await click(tab('chat'));await click(claude);await click(test('save-agent-models'));
    await until(()=>badge()===count-2,'Agent count');
    await click(tab('engines'));await click('[data-release=HyperFrames] button[aria-pressed]');
    await until(()=>badge()===count-3,'engine acknowledgement');
    await click(tab('opencode'));
    await until(()=>get(test('opencode-local'))?.innerText.includes('Not installed'),'OpenCode is not secretly installed');
    await click(test('opencode-ack'));
    await until(()=>badge()===count-4,'OpenCode acknowledgement');
    sessionStorage.setItem('after-update-review',String(count-4));
    localStorage.setItem('kie_interface_language','th');
    location.reload();
  }catch(e){post('FAIL '+e.message);}
})();
