// Runs only inside the disposable nonpersistent WKWebView on localhost.
void (async()=>{
  const post=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  const get=s=>document.querySelector(s);
  const read=async()=>await (await fetch('/api/projects/default/production')).json();
  const check=(p,msg)=>{if(!p)throw Error(msg);};
  const until=async(fn,what,timeout=20000)=>{
    const deadline=performance.now()+timeout;
    while(performance.now()<deadline){
      const node=fn();
      if(node)return node;
      await wait(80);
    }
    throw Error(what+' '+document.body.innerText.slice(-220));
  };
  const click=async selector=>{
    const el=await until(()=>get(selector)&&!get(selector).matches(':disabled')&&get(selector),selector);
    el.click();
    await wait(160);
  };
  const set=async(selector,n)=>{
    const el=await until(()=>get(selector),selector);
    el.focus();
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,String(n));
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
    el.blur();
    await wait(150);
  };
  try{
    post('STEP Workshop');
    await click('[data-tab=Workshop]');
    await click('[data-workshop-view=camera]');
    const screen='[data-testid=camera-lab-monitor]';
    const ready=()=>until(()=>get(screen)?.dataset.setReady==='true'&&get('.camera-lab .thumbnail img'),'WebGL');
    await ready();
    const gpu=get(screen).getContext('webgl2');
    check(gpu&&!gpu.isContextLost(),'WebGL2 unavailable');
    await click('.camera-lab aside .tabs button:nth-child(2)');
    await set('.object-plan-picker select',-2);
    await click('.obj-controls [data-object-tool=rotation]');
    await set('[data-object-value=X]',28);
    await click('.obj-controls [data-object-tool=pose]');
    await click('[data-pose=run]');
    await click('.obj-controls [data-object-tool=position]');
    await click('[data-object-action=jump]');
    await set('.camera-lab .scrub',10);
    const vertical=get('[data-object-up]').dataset.objectUp;
    check(get('[data-object-value='+vertical+']').valueAsNumber===.9,'Jump apex');
    await click('[aria-label="Save project"]');
    await until(()=>!get('[aria-label="Save project"]').classList.contains('bg-violet-600'),'Save');
    await wait(300);
    const library=(await read()).studio.workshop;
    const actor=library.scenes.find(s=>s.id===library.activeId).actorControl;
    check(actor.rotation[0].value[0]===28&&actor.pose[0].value==='run','Key persistence');
    // Duplicate two moving proxies across six lanes to exercise the limit
    // of 48 extras and the v5 portable importer. Keep the actual camera targets.
    const crowd=async()=>{
      await click('[aria-label="Save project"]');
      await until(()=>!get('[aria-label="Save project"]').classList.contains('bg-violet-600'),'Save runners');
      const w=(await read()).studio.workshop;
      const scene=w.scenes.find(s=>s.id===w.activeId);
      check(scene.extras[0].kit==='woman','Runner source');
      scene.title='Crowd 48';
      scene.extras.length=2;
      for(let row=-3;row<=2;row++)for(let slot=-4;slot<4;slot++){
        if(row===0&&slot===0 || row===-1&&slot===-2)continue;
        const donor=(row+slot)&1;
        const item=structuredClone(scene.extras[donor]);
        item.name='Extra '+(scene.extras.length+1);
        item.id='crowd-'+scene.extras.length;
        item.color=[0x5486b3,0xa96939,0x520570,0x258772,0xb04435,0xebc75b][row+3];
        for(const key of item.motion){
          key.offset[0]+=slot*1.35+donor*2.7;
          key.offset[2]+=row*.94+donor*.94;
        }
        scene.extras.push(item);
      }
      check(scene.extras.length===48,'Crowd count');
      const transfer=new DataTransfer();
      transfer.items.add(new File([JSON.stringify({format:'MediaKie.CameraLab',version:5,scene})],
        'Crowd.previs.json',{type:'application/json'}));
      const input=get('[aria-label="Camera Lab scene file"]');
      input.files=transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await until(()=>get('[aria-label="Choose scene"]')?.selectedOptions[0]?.textContent.includes('Crowd 48'),'Import crowd');
    };
    const stats=[];
    for(const kind of ['cars','runners','crowd','air']){
      post('STEP '+kind);
      if(kind==='crowd')await crowd();
      else {
        await click('[aria-label="New scene"]');
        await click('[data-template='+kind+']');
      }
      await ready();
      await wait(900);
      const range=get('.camera-lab .scrub'), seen=new Set([0]);
      const start=performance.now();
      get('.transport button:nth-child(2)').click();
      const observe=()=>{
        seen.add(+range.value);
        if(range.value!==range.max&&performance.now()-start<16000)requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
      await wait(900);
      post('STEP WK '+document.visibilityState+' frame '+range.value+'/'+range.max+' samples '+seen.size);
      check(document.visibilityState==='visible','WebKit suspended the preview');
      await until(()=>range.value===range.max,'Playback '+kind);
      check(+range.max===143&&seen.size>1,'Expected full 144-frame clip');
      stats.push([kind,seen.size,Math.round(performance.now()-start)]);
    }
    post('STEP Air pursuit to Animatic');
    await click('.lab-head button.primary');
    const at=performance.now();
    await click('[data-send=editing]');
    await until(()=>location.hash==='#workspace=Video%20Editor','Send',70000);
    const elapsed=Math.round(performance.now()-at);
    const studio=(await read()).studio;
    const clips=studio.sequence.clips;
    check(clips.length===3 && clips.every(c=>Math.round(c.end*studio.sequence.fps)===48),'Cut lengths');
    check(!gpu.isContextLost(),'Context lost');
    post('PASS WKWebView object transforms, jump, poses, persistence, 144-frame animatic. Preview playhead samples and ms '+JSON.stringify(stats)+' · send '+elapsed+' ms');
  }catch(e){post('FAIL '+e.message+' '+String(e.stack).slice(0,280));}
})();
