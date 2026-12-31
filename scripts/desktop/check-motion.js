void (async()=>{
  const post=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  const get=s=>document.querySelector(s);
  async function until(s,timeout=16000){
    for(let i=0;i<timeout/80;i++){
      const node=get(s);
      if(node&&!node.matches(':disabled'))return node;
      if(get('.mt-dialog [role="alert"]'))throw Error(get('.mt-dialog [role="alert"]').innerText);
      await wait(80);
    }
    throw Error('Waiting for '+s+' '+document.body.innerText.slice(-230));
  }
  async function click(s){
    (await until(s)).click();await wait(120);
  }
  async function set(s,value){
    const el=await until(s);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,String(value));
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
    await wait(125);
  }
  const read=async()=>await (await fetch('/api/projects/default/production')).json();
  try{
    post('STEP Open Motion');
    await click('[data-testid="open-motion"]');
    await until('[data-testid="motion-play"]');
    post('STEP Preview Thai lower third');
    await click('[data-motion-kind="lower-third"]');
    const title=get('[data-testid="motion-text"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(title,'ห้องฉาย');
    title.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(250);
    if((await read()).studio.sequence.overlays?.length)throw Error('Unexpected early write');
    post('STEP Encode RGBA and publish MOV');
    await click('[data-testid="motion-apply"]');
    await until('[data-motion-version="1"]',45000);
    const lib=await read();
    const clip=lib.studio.sequence.overlays?.[0];
    if(clip?.motionSource?.cues[0]?.text!=='ห้องฉาย'||clip.track!==0||
       lib.assets.find(a=>a.id===clip.assetId)?.metadata?.codec!=='prores')throw Error('Wrong saved cue or codec');
    await click('[data-testid="open-motion"]');
    await until('[data-testid="motion-play"]');
    if(get('[data-testid="motion-text"]').value!=='ห้องฉาย')throw Error('Reopen');
    await click('[data-testid="motion-cancel"]');
    post('STEP Review chart, prompt cue and 3D attachment');
    await click('[data-testid="open-explainer"]');
    await set('[data-testid="ex-script"]','กราฟ “จำนวนเฟรม” “เฟรม”\nเริ่ม,24\nจบ,96\n\nม้วนฟิล์ม');
    await click('[data-seed="write"]');
    await set('[data-testid="ex-frames"]',12);
    await click('[data-ex-row="1"]');
    await set('[data-testid="ex-picture"]','c:0');
    await set('[data-testid="ex-frames"]',12);
    await until('[data-testid="explainer-stage"][data-ready=true]',30000);
    await click('[data-testid="ex-motion"]');
    await click('[data-motion-kind="callout"]');
    await click('[data-testid="motion-time-tab"]');
    await set('[data-testid="motion-script"]','prompt:thai:0');
    await click('[data-testid="motion-bind"]');
    await click('[data-testid="motion-track-tab"]');
    await set('[data-testid="motion-follow"]','3d');
    await set('[data-testid="motion-object"]','prop');
    await set('[data-testid="motion-anchor"]','Left reel');
    post('STEP Publish separate V1 and V2 clips');
    await click('[data-testid="ex-create"]');
    for(let n=0;get('[data-testid="explainer"]')&&n<660;n++){
      const alert=get('.ex-dialog [role=alert]');
      if(alert)throw Error(alert.innerText);
      await wait(110);
    }
    const final=await read(),q=final.studio.sequence;
    if(q.explainer?.completed.length!==4||q.clips.length!==2||q.overlays?.length!==2||
       q.overlays[0].motionSource.cues[0].data?.rows[1].value!==96||
       q.overlays[1].motionSource.cues[0].text!=='ม้วนฟิล์มซ้าย'||
       q.overlays[1].motionSource.cues[0].follow?.samples.length!==12||
       q.overlays[1].motionSource.cues[0].sync?.line?.revision!=='v1'||
       !final.studio.savedSequences?.some(s=>s.sequence.overlays?.[0]?.assetId===clip.assetId))
      throw Error('Invalid Explainer in WebKit');
    await click('[data-testid="open-explainer"]');
    await until('[data-testid="ex-create"]');
    await click('[data-testid="ex-create"]');
    if(get('[data-testid="explainer"]'))throw Error('A completed plan should reopen without work');
    post('PASS Motion in isolated WKWebView · Thai, HyperFrames, 29.97, ProRes, chart, prompt cue, Camera Lab, named timeline and reopen');
  }catch(e){post('FAIL '+e.message);}
})();
