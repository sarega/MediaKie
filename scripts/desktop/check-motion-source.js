// The runner starts a fresh nonpersistent WKWebView for each half.
void (async()=>{
  const post=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  const get=s=>s==='scrub'?document.querySelector('.ex-dialog .mt-transport input[type=range]'):document.querySelector('[data-testid="'+s+'"]');
  async function until(test,label,timeout=30000){
    const untilTime=Date.now()+timeout;
    while(Date.now()<untilTime){
      const found=test();
      if(found)return found;
      const err=document.querySelector('.ex-dialog [role=alert]');
      if(err)throw Error(label+' '+err.innerText);
      await wait(75);
    }
    throw Error(label+' '+document.body.innerText.slice(-280));
  }
  const active=id=>until(()=>get(id)&&!get(id).matches(':disabled')&&get(id),id);
  async function click(id){(await active(id)).click();await wait(90);}
  async function set(id,value){
    const el=await active(id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,String(value));
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
    await wait(115);
  }
  const check=(b,msg)=>{if(!b)throw Error(msg);};
  const read=async()=>await (await fetch('/api/projects/default/production',{cache:'no-store'})).json();
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const brief='เปิดตัว “แสงเหนือ” แถบชื่อ “เชียงใหม่” ปิดท้าย “พบกันอีกครั้ง” โทนสีน้ำเงิน เลื่อนจากซ้าย';
  async function save(){
    await click('ex-save-source');
    await until(()=>get('ex-save-source')?.disabled&&!get('ex-progress'),'save source');
    return read();
  }
  try{
    await active('open-explainer');
    const before=await read();
    await click('open-explainer');
    if(!before.motionSources?.length){
      post('STEP Compose Thai creative brief with video, position and opacity');
      await set('ex-script',brief);
      await click('ex-brief-layers');
      await click('ex-shot');
      await set('ex-frames',30);
      await set('ex-picture','m:'+before.assets[0].id);
      await click('ex-motion');
      await set('scrub',14);
      await click('layer-add-key');
      await set('layer-x',66);await set('layer-alpha',65);
      await click('ex-undo');
      check(get('layer-alpha').value==='100','undo opacity');
      await click('ex-redo');
      check(get('layer-alpha').value==='65','redo opacity');
      check(same(await read(),before),'Preview wrote to Library');
      const saved=await save(),doc=saved.motionSources[0].document;
      const r=doc.rows[0],c=r.cues[0];
      check(saved.revision===before.revision+1&&same(before.studio,saved.studio)&&same(before.assets,saved.assets),'Source changed the timeline');
      check(doc.brief.article===brief&&r.picture.assetId===before.assets[0].id&&r.cues.length===3&&
        c.text==='แสงเหนือ'&&c.keys[0].x===66&&c.keys[0].alpha===65&&r.cues[2].text==='พบกันอีกครั้ง','Missing source data');
      post('PASS Native brief, SDK, 3 layers, video, keyframes, undo/redo, independent save');
    }else{
      post('STEP Open independently stored Motion source in a new process');
      await click('ex-open-source');
      check((await active('motion-text')).value==='แสงเหนือ','Title not restored');
      await set('motion-text','แสงเหนือในฤดูหนาว');
      const revised=await save(),latest=revised.motionSources.at(-1);
      check(latest.revision===2&&latest.id===before.motionSources[0].id&&same(before.motionSources[0],revised.motionSources[0]),'Old revision overwritten');
      check(same(before.studio,revised.studio)&&same(before.assets,revised.assets),'Edit applied prematurely');
      check(same(latest.document.rows[0].cues.slice(1),before.motionSources[0].document.rows[0].cues.slice(1)),'Sibling changes');
      await click('ex-source');
      await until(()=>!get('ex-source')&&!get('ex-create').disabled,'timeline approval');
      const pending=await read();
      check(pending.studio.sequence.explainer.motionRef.revision===2&&same(pending.assets,before.assets),'Timeline approval rendered');
      await click('ex-create');
      await until(()=>!get('explainer'),'render',90000);
      const rendered=await read(),q=rendered.studio.sequence;
      check(q.overlays[0].motionSource.cues[0].text==='แสงเหนือในฤดูหนาว'&&same(rendered.motionSources,revised.motionSources),'Wrong output revision');
      check(rendered.assets.length===before.assets.length+1&&q.clips[0].assetId===before.assets[0].id,'Re-rendered plate');
      post('PASS Native reopen, versioned single-layer edit, explicit timeline and render');
    }
  }catch(e){post('FAIL '+e.message+' '+e.stack?.slice(0,320));}
})();
