// Executed only in the disposable, offline test copy. The parent fixture
// blocks external requests and intercepts uploads, submission and polling.
window.mkHybrid=async({step,project,originals,still,current,projectLibrary,wait,assert,btn,click,put,set,wire,urls})=>{
  const test=id=>document.querySelector('[data-testid="'+id+'"]');
  const model=()=>document.querySelector('[aria-label="Shooting model"]');
  const generate=()=>test('shooting-generate-btn');
  const tick=ms=>new Promise(done=>setTimeout(done,ms));
  const imageTrack={id:'subject',label:'Subject',role:'Character',mute:false,solo:false,locked:false,color:'#5eead4',
    regions:[{id:'photo',kind:'media',assetIds:[still.id],sourceIn:0,usage:'reference',inFrame:0,outFrame:120}]};
  const motionTrack={...imageTrack,id:'acting',label:'Acting',role:'Motion',
    regions:[{id:'actor',kind:'media',assetIds:[current.id],sourceIn:1,sourceDuration:8,usage:'reference',inFrame:0,outFrame:120}]};
  const tasks=['happyhorse/video-edit','happywan/video-prime/edit','happywan/video/extend','kling-3.0/motion-control','wan/2-2-animate-replace','veo-3.1'];
  if(step===1){
    const studio={brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],
      sequence:{fps:24,ratio:'16:9',resolution:'720p',audio:[],clips:[{id:'base',assetId:current.id,volume:1,start:0,end:8}],
        shooting:{version:1,fps:24,durationFrames:480,tracks:[imageTrack,motionTrack]}}};
    await put(project+'/studio',{revision:originals.revision,studio});
  }else{
    const {sequence,shootingTakes}=originals.studio;
    assert(sequence.clips.length===1&&sequence.clips[0].id==='base'&&!sequence.overlays?.length,'Source edit changed');
    assert(shootingTakes.snapshots.length===tasks.length,'Missing saved take');
    for(const id of tasks){
      const snap=shootingTakes.snapshots.find(s=>s.modelId===id);
      assert(snap&&!snap.autoPlace,'Saved take was lost or auto-placed');
      const ref=snap.manifest.find(m=>m.kind==='video');
      assert(ref.assetId===current.id&&ref.sourceIn===1&&ref.sourceOut===6&&!ref.url,'Missing source range on reopen');
      assert(snap.bundle.director.modelId===id,'Wrong model on reopen');
      assert(ref.status===(id==='veo-3.1'?'excluded':'included'),'Exclusion lost on reopen');
    }
  }
  location.hash='#workspace=Studio';
  await wait(()=>document.querySelector('[data-workspace="Production"]:not([hidden])'),'Studio');
  location.hash='#workspace=Video%20Editor';
  await wait(()=>btn('Browse timeline assets')&&test('timeline-clip'),'Editor');
  await click('Shooting');
  await click('Final Video');
  await wait(()=>model()&&test('model-comparison'),'hybrid menu');
  if(step===2){
    assert(!wire.length&&!urls.length,'Reopening repeated a request');
    return;
  }
  await set('Shooting model','veo-3.1');
  assert(generate().disabled&&document.body.textContent.includes('Video references unsupported'),'Veo should reject the motion track');
  generate().click();
  assert(!wire.length&&!urls.length,'Blocked shot uploaded media');
  for(const id of tasks){
    await set('Shooting model',id);
    if(id==='veo-3.1'){
      assert(generate().disabled,'Veo enabled before opting out of the clip');
      test('shooting-inputs').click();
      const dialog=await wait(()=>document.querySelector('dialog[open][aria-label="Model inputs"]'),'Input review');
      await click('Exclude',dialog);
      await wait(()=>dialog.querySelector('[data-status="excluded"]'),'Explicit exclusion');
      dialog.close();
    }
    await set('Video take target','off');
    const n=wire.length, count=urls.length;
    assert(model().value===id&&generate()&&!generate().disabled,'Not ready '+id+' '+test('shooting-plan-status')?.textContent+' '+document.querySelector('[role="alert"]')?.textContent);
    generate().click();
    await wait(async()=>{
      const data=await projectLibrary();
      const job=data.studio.shootingTakes?.jobs[0];
      if(job?.status==='failed')throw Error(id+' '+job.errorMessage);
      return wire.length===n+1;
    },'mocked submission '+id);
    const input=wire[n].input;
    if(id==='veo-3.1'){
      assert(urls.length===count+1&&input.veo_reference_image_urls.length===1&&input.generationType==='REFERENCE_2_VIDEO'&&
        Number(input.duration)===8&&!input.__sourceVideoMetadata&&!JSON.stringify(input).includes('.mp4'),'Invalid Veo reference');
      const state=await projectLibrary();
      assert(state.studio.sequence.shooting.tracks.some(t=>t.id==='acting'&&t.regions.length===1),'Excluded track was removed');
    }else{
      assert(urls.length===count+2,'Wrong number of source uploads '+id+' '+urls.length);
      assert(Math.abs(input.__sourceVideoMetadata?.[0]?.duration-5)<0.01,'Wrong clip length '+JSON.stringify(input.__sourceVideoMetadata));
      assert(JSON.stringify(input).includes('.mp4')&&JSON.stringify(input).includes('.png'),'Missing reference '+id);
    }
    if(id.includes('happywan'))assert(input.reference_task_type===id.split('/').pop(),'Wrong HappyWan task');
    if(id.includes('animate'))assert(!input.prompt&&input.image_url&&input.video_url,'Wrong replace fields');
    if(id.includes('kling'))assert(input.input_urls.length===1&&input.video_urls.length===1,'Wrong Motion Control fields');
    if(id.includes('happyhorse'))assert(input.reference_image.length===1&&input.video_url,'Wrong Edit fields');
    await wait(async()=>{
      const data=await projectLibrary();
      const snap=data.studio.shootingTakes?.snapshots.find(s=>s.modelId===id);
      const job=snap&&data.studio.shootingTakes.jobs.find(j=>j.snapshotId===snap.snapshotId);
      if(job?.status==='failed')throw Error(job.errorMessage);
      return job?.outputAssetIds?.length;
    },'offline result '+id);
    await tick(220);
  }
};
