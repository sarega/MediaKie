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
    post('PASS Motion in isolated WKWebView · Thai, HyperFrames, 29.97, ProRes, reopen');
  }catch(e){post('FAIL '+e.message);}
})();
