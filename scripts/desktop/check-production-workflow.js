// Injected into a disposable WKWebView bundle only. The parent replaces public
// uploads, estimates, generation, polling and billing with local responses.
window.mkOfflineStory=true;
window.mkHybrid=async({step,project,originals,current,projectLibrary,wait,assert,put,wire,urls})=>{
  const test=id=>document.querySelector('[data-testid="'+id+'"]');
  const tick=ms=>new Promise(done=>setTimeout(done,ms));
  const status=()=>{
    const error=test('hy-error')?.innerText;
    if(error)throw Error(error);
  };
  const press=async id=>{
    if(test(id)?.disabled&&id.startsWith('hy-create-'))throw Error('Request blocked '+id+' '+document.querySelector('.hy-performance .hy-plan')?.innerText);
    const el=await wait(()=>{status();const e=test(id);return e?.getClientRects().length&&!e.matches(':disabled')&&e;},id);
    el.click();await tick(120);
  };
  const type=async(id,value)=>{
    const el=await wait(()=>test(id),id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));await tick(100);
  };
  const submit=async(id,count)=>{
    await press(id);await wait(()=>test('hybrid-confirm'),'cost review');
    assert(document.querySelectorAll('.hy-confirm [data-testid="hybrid-plan"]').length===count,'quote count');
    const start=wire.length;
    await press('hybrid-send');
    const done=await wait(async()=>{
      status();
      const doc=await projectLibrary();
      const store=doc.studio.shootingTakes;
      const failed=store?.jobs.find(j=>j.status==='failed'||j.status==='unknown');
      if(failed)throw Error('job '+failed.status+' '+failed.errorMessage);
      return wire.length===start+count&&store.jobs.length===wire.length&&
        store.jobs.every(j=>j.status==='ready'&&j.outputAssetIds.length===1)&&doc;
    },'simulated outputs '+id);
    assert(done.studio.sequence.clips.length===0,'The edit changed on receipt');
    await tick(220);
    return done;
  };
  if(step===1)await put(project+'/studio',{revision:originals.revision,
    studio:{brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],
      sequence:{fps:24,ratio:'16:9',resolution:'720p',audio:[],clips:[],binAssetIds:[current.id]}}});
  location.hash='#workspace=Studio';
  await wait(()=>document.querySelector('[data-workspace="Production"]:not([hidden])'),'Studio');
  location.hash='#workspace=Video%20Editor';
  await press('open-hybrid');
  await wait(()=>test('hy-character-name'),'Character Studio');
  if(step===2){
    const {sequence,hybrid:h,shootingTakes:store}=originals.studio;
    assert(h.art.length===3&&h.builds.length===1&&h.shots.length===1&&h.trials.length===1,'Missing approved design');
    assert(store.snapshots.length===7&&store.jobs.every(j=>j.status==='ready'),'Job history lost');
    assert(sequence.clips.length===1&&sequence.clips[0].hybridDecisionId===h.decisions[0].id,'Missing decision');
    assert(sequence.clips[0].muted&&sequence.clips[0].end===5,'Edit changed');
    assert(h.decisions[0].requestId===store.snapshots[0].requestId,'Missing lineage');
    await press('hy-tab-story');await wait(()=>test('hy-cut'),'Reopening cut');
    await press('hy-cut');await wait(()=>test('timeline-clip'),'Selected cut');
    if(window.mkDemo){
      const body=await (await fetch('/hybrid-demo.zip')).blob();
      const post=async action=>{
        const result=await fetch('/api/project-archives/'+action,{method:'POST',headers:{'Content-Type':'application/zip'},body});
        const json=await result.json();
        assert(result.ok,'Package '+action+' '+json.error);
        return json;
      };
      const preview=await post('inspect');
      assert(preview.hasChecksum&&!preview.existingMatch&&preview.shooting.hybrid.shots===3,'Invalid project preview');
      const imported=await post('import?mode=new');
      const id=imported.project.id;
      assert(id!=='default'&&!imported.replaced&&!imported.missingMedia.length,'Import did not create independent media');
      const copy=await (await fetch('/api/projects/'+id+'/production')).json();
      const q=copy.studio.sequence;
      assert(q.clips.length===3&&q.audio.length===1&&copy.studio.hybrid.cues.length===2,'Demo edit incomplete');
      for(const clip of [...q.clips,...q.audio]){
        const file=copy.assets.find(a=>a.id===clip.assetId);
        const player=document.createElement(file.kind);
        player.muted=true;player.preload='auto';player.src=file.url;
        await wait(()=>player.readyState>=2||player.error,'Demo media decode');
        assert(!player.error&&player.duration>=clip.end-.02,'Demo media missing or too short');
        player.removeAttribute('src');player.load();
      }
      assert((await projectLibrary()).studio.hybrid.shots.length===1,'Demo changed original');
    }
    assert(!wire.length&&!urls.length,'Reopen repeated a request');
    return;
  }
  await press('hy-character-text');await type('hy-character-name','Ari');await type('hy-character-note','Blue coat');
  await press('hy-build');await press('hybrid-cancel');
  assert(!wire.length&&!urls.length,'Cancelled request transferred data');
  await submit('hy-build',5);
  assert(wire.at(-1).input.generationType==='REFERENCE_2_VIDEO','Expected image to turntable');
  assert(urls.length===4,'Missing full-body inputs '+urls.length);
  await press('hy-approve-character');await press('hy-tab-art');
  await type('hy-art-name','Test performer');
  test('hy-rights-image').querySelector('button').click();
  await tick(80);
  test('hy-rights-performance').querySelector('button').click();
  await tick(80);
  await press('hy-art-save');
  const h=(await projectLibrary()).studio.hybrid;
  const art=k=>h.art.find(a=>a.kind===k);
  assert(art('actor').grants.image&&art('actor').grants.performance,'Actor grants not recorded');
  assert(Object.keys(art('character').files).length===5,'Missing generated views');
  assert(art('wardrobe').files.outfit===art('character').files.outfit,'Incorrect costume');
  await press('hy-tab-performance');await type('hy-shot-name','Test shot');
  await type('hy-source',current.id);await type('hy-range-length',120);await type('hy-source-in',1);
  await type('hy-shot-actor',art('actor').id);await type('hy-shot-wardrobe',art('wardrobe').id);
  await press('hy-save-shot');await wait(()=>test('hy-stage-video'),'Frame gate');
  await press('hy-stage-video');
  assert(test('hy-create-video').disabled,'Missing trial did not block clip');
  await press('hy-stage-frame');
  await submit('hy-create-frame',1);
  await press('hy-approve-frame');
  const result=await submit('hy-create-video',1);
  const snap=result.studio.shootingTakes.snapshots[0];
  assert(snap.hybrid.kind==='clip'&&snap.hybrid.trialId===result.studio.hybrid.trials[0].id,'Incorrect approved frame');
  const input=wire.at(-1).input;
  assert(input.reference_task_type==='edit'&&input.reference_video_urls?.length===1&&input.reference_image_urls?.length===2,'Incomplete Edit inputs');
  assert(Math.abs(input.__sourceVideoMetadata?.[0].duration-5)<.06&&!input.reference_audio_urls?.length,'Wrong video range or audio');
  await press('hy-to-story');await wait(()=>test('hy-compare-source'),'Compare');
  await press('hy-check-0');await press('hy-place');await wait(()=>test('hy-cut'),'First cut');
  await wait(()=>test('hy-model-results'),'Costs by model');
  assert(test('hy-model-results').querySelectorAll('section').length===1,'Character or trial jobs counted as video attempts');
  await press('hy-close');
  assert(wire.length===7,'Unexpected billable route');
};
