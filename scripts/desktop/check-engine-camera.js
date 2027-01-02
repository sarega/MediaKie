// Runs in a fresh native web view against the disposable desktop test server.
void (async()=>{
  const post=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const read=async()=>await (await fetch('/api/projects/default/production',{cache:'no-store'})).json();
  const find=s=>document.querySelector(s);
  const t=id=>'[data-testid="'+id+'"]';
  const check=(value,label)=>{if(!value)throw Error(label);};
  async function wait(test,label){
    for(let i=0;i<250;i++){
      const result=await test();if(result)return result;
      await pause(90);
    }
    throw Error(label+' '+document.body.innerText.slice(-300));
  }
  async function field(s,value){
    const el=await wait(()=>find(s),s);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,String(value));
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
    await pause(120);
  }
  async function click(s){(await wait(()=>find(s),s)).click();await pause(120);}
  try{
    const initial=await read(),shot=initial.sceneSources.find(s=>s.spec.preset==='camera');
    const model=initial.assets.find(a=>a.sceneModel&&a.sceneRender.source.id===shot.id);
    const scene=initial.studio.workshop.scenes[0];
    const index=scene.extras.findIndex(o=>o.modelUrl?.includes(model.contentDigest));
    check(index===1&&scene.prop.type==='glb','Missing custom model');
    await click('[data-workshop-view="camera"]');
    await wait(()=>find('.camera-lab .thumbnail img'),'Camera Lab');
    await wait(()=>find(t('camera-lab-monitor'))?.dataset.setReady==='true','Loading main and extra GLBs');
    (await wait(()=>Array.from(document.querySelectorAll('.camera-lab button')).find(b=>b.innerText.trim()==='Objects'),'Objects')).click();
    await pause(100);await field('[aria-label="Select object"]',index);
    const input='[aria-label="Travel X"]';
    const control=await wait(()=>find(input),input);control.closest('details').open=true;
    await field(input,'-1.2');
    const saved=await wait(async()=>{
      const l=await read();
      return l.studio.workshop.scenes[0].extras[index].dx===-1.2&&l;
    },'Save object movement');
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    check(same(initial.sceneSources,saved.sceneSources)&&same(saved.assets,initial.assets)&&
      same(initial.studio.sequence,saved.studio.sequence),'Changed source, assets or timeline');
    await click('[aria-label="Export files"]');await click(t('camera-bloodshot'));
    await field(t('scene-sources'),shot.id+'/'+shot.revision);
    await wait(()=>find('[data-control="energy"]')?.value==='72','Original lighting');
    check(same((await read()).sceneSources,saved.sceneSources),'Opening source wrote a revision');
    post('PASS Native WebKit after relaunch, edit reimported custom GLB, reopen original shot and lighting without changing source or Timeline');
  }catch(e){post('FAIL '+e.message);}
})();
