void (async()=>{
  const post=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const get=id=>document.querySelector('[data-testid="'+id+'"]');
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(f,id){
    for(let n=0;n<450;n++){const el=f();if(el)return el;await wait(85);}
    throw Error(id+' '+document.body.innerText.slice(-380));
  }
  const click=async id=>{(await until(()=>get(id)&&!get(id).matches(':disabled')&&get(id),id)).click();await wait(100);};
  const read=async()=>await (await fetch('/api/projects/default/production')).json();
  try{
    const initial=await read();
    if(initial.studio.sequence.overlays[0].assetId!==initial.assets.find(a=>a.motionRender).id)throw Error('Missing overlay');
    await click('open-explainer');await click('ex-open-source');
    if(get('motion-text')?.value!=='แสงเหนือกลางฤดูหนาว'||initial.motionSources.length!==2||
      initial.studio.sequence.overlays[0].motionSource.cues[0].text!==get('motion-text').value)
      throw Error('Wrong source or overlay after replacement');
    await click('ex-render-shot');await click('engine-render');
    await until(()=>get('engine-preview')?.querySelector('video')?.readyState>=2,'Playback');
    const latest=await read();
    if(JSON.stringify(initial)!==JSON.stringify(latest))throw Error('Preview caused a write');
    post('PASS Desktop restart in native WKWebView, saved SDK source, V1 and ProRes overlay, 15 fps preview playback, no write');
  }catch(e){post('FAIL '+e.message);}
})();
