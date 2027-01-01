// Loaded only in an isolated app copy with a throwaway project and profile.
// No real camera or mic permission prompt, no work on the installed app.
window.mkCamera=async({step,project,originals,current,projectLibrary,wait,assert,btn,click,put})=>{
  const test=id=>document.querySelector('[data-testid="'+id+'"]');
  const press=async id=>{
    (await wait(()=>test(id)&&!test(id).matches(':disabled')&&test(id),id)).click();
    await new Promise(r=>setTimeout(r,120));
  };
  const takes=data=>data.assets.filter(a=>a.cameraTake);
  const count=window.mkSendCamera?3:2;
  const tick=ms=>new Promise(r=>setTimeout(r,ms));
  const issue=()=>test('camera-error')?.textContent;
  if(step===1){
    const studio={brief:'',look:'',defaultReferenceAssetIds:[],scenes:[],shots:[],
      sequence:{fps:24,ratio:'16:9',resolution:'720p',audio:[],binAssetIds:[current.id],
        clips:[{id:'background',assetId:current.id,start:0,end:2,volume:1}]}};
    await put(project+'/studio',{revision:originals.revision,studio});
  }else{
    const {clips,overlays,binAssetIds}=originals.studio.sequence;
    assert(clips.length===1&&clips[0].id==='background','Original edit was replaced');
    assert(takes(originals).length===count&&takes(originals).every(a=>binAssetIds.includes(a.id)),'Bin lost a take on relaunch');
    assert(overlays.length===1&&overlays[0].offset===0&&overlays[0].assetId===takes(originals)[0].id,'Wrong saved placement');
  }
  location.hash='#workspace=Studio';
  await wait(()=>document.querySelector('[data-workspace="Production"]:not([hidden])'),'Studio');
  location.hash='#workspace=Video%20Editor';
  await wait(()=>btn('Browse timeline assets')&&test('timeline-clip'),'Editor');
  if(!test('connect-camera'))await click('Shooting');
  await press('connect-camera');
  assert(window.isSecureContext&&navigator.mediaDevices?.getUserMedia,'getUserMedia unavailable on this Mac');
  assert(window.RTCPeerConnection&&window.MediaRecorder,'WebRTC / MediaRecorder unavailable');
  if(step===2){
    await press('camera-take');
    await wait(()=>test('camera-playback')?.videoWidth>0,'reopened video');
    assert(test('camera-use-original').disabled,'Duplicate placement allowed');
    await press('camera-use-motion');
    await wait(()=>!test('camera-desk')||issue(),'motion placement');
    assert(!issue(),issue());
    const library=await projectLibrary(),q=library.studio.sequence;
    assert(q.shooting.tracks.some(t=>t.role==='Motion'&&t.regions[0]?.assetIds[0]===takes(originals)[0].id),'No motion reference');
    return 'restart, playback, duplicate guard, motion reference';
  }

  await press('camera-mode-phone');
  const network=await wait(()=>test('camera-network')?.options.length&&test('camera-network'),'loopback menu');
  network.value='127.0.0.1';network.dispatchEvent(new Event('change',{bubbles:true}));
  await tick(80);await press('camera-pair');
  await wait(()=>test('camera-qr')||document.querySelector('.cd-pair [role="alert"]'),'pairing');
  assert(test('camera-local-link')?.textContent.startsWith('http://127.0.0.1:'),'No local QR '+document.querySelector('.cd-pair')?.textContent);
  if(window.mkSendCamera){
    await press('camera-hybrid');
    const start=await window.mkSendCamera({method:'POST',credentials:'omit',body:test('camera-local-link').textContent});
    assert(start.ok,'Sender setup failed');
    await press('camera-approve');
    try{
      await wait(()=>test('camera-signal')?.textContent.includes('REC')||issue(),'WebRTC start');
      await wait(()=>test('camera-saved')||issue(),'WebRTC save');
    }catch(err){
      throw Error(err.message+' '+document.querySelector('.camera-desk')?.textContent.slice(0,350));
    }
    assert(!issue(),issue());
    try{
      await wait(()=>test('camera-match-panel')||issue(),'verified phone original');
    }catch(e){
      const info=takes(await projectLibrary()).map(a=>[a.cameraTake.source,!!a.cameraTake.hybrid,a.cameraTake.master?.bytes]);
      throw Error('Missing phone receipt '+JSON.stringify(info)+' '+test('camera-transfer')?.innerText+' '+
        document.querySelector('.cd-pair [role="alert"]')?.innerText);
    }
    const live=takes(await projectLibrary())[0];
    assert(live.cameraTake.master?.bytes>0&&live.cameraTake.master.phone?.frames>5,'Phone file not verified');
    await press('camera-master');
    await wait(()=>test('camera-playback')?.videoWidth>0,'original playback');
    await press('camera-proxy');
    assert(live.cameraTake.audio&&live.cameraTake.source==='phone'&&live.metadata.duration>1,'Missing remote video or audio');
    await wait(()=>test('camera-playback')?.videoWidth>0,'remote video playback');
    await tick(500);
    await press('camera-return');
  }else await press('camera-unpair');
  await press('camera-mode-camera');
  const devices=navigator.mediaDevices;
  let opened=0;
  const deny=async()=>{opened++;throw new DOMException('Denied for test','NotAllowedError');};
  Object.defineProperty(devices,'getUserMedia',{value:deny,configurable:true});
  assert(navigator.mediaDevices.getUserMedia===deny,'Camera stub missing');
  await press('camera-enable');
  await wait(()=>issue()?.includes('denied'),'denial');
  assert(opened===1&&test('camera-record').disabled,'Record after permission refusal');
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;
  const ctx=canvas.getContext('2d');
  let frame=0;
  const ticker=setInterval(()=>{
    ctx.fillStyle='#153b4c';ctx.fillRect(0,0,640,360);
    ctx.fillStyle='#15dbb9';ctx.fillRect((frame++*6)%640,80,48,140);
  },40);
  try{
    const synthetic=async()=>canvas.captureStream(25);
    Object.defineProperty(devices,'getUserMedia',{value:synthetic,configurable:true});
    assert(navigator.mediaDevices.getUserMedia===synthetic,'Synthetic source missing');
    await press('camera-enable');
    await wait(()=>!test('camera-record').disabled||issue(),'preview ready');
    assert(!issue(),issue());
    await press('camera-record');
    await wait(()=>test('camera-signal')?.textContent.includes('REC')||issue(),'record start');
    assert(!issue(),issue());
    await tick(1700);await press('camera-record');
    await wait(()=>test('camera-saved')||issue(),'record save');assert(!issue(),issue());
    await wait(()=>test('camera-playback')?.videoWidth===640,'recording playback');
    await press('camera-return');await press('camera-disconnect');
  }finally{clearInterval(ticker);}
  await press('camera-mode-import');
  const input=test('camera-import'),files=new DataTransfer();
  const blob=await (await fetch(current.url)).blob();
  files.items.add(new File([blob],'Day 1.mov',{type:'video/quicktime'}));
  input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  await wait(()=>test('camera-saved')||issue(),'import save');assert(!issue(),issue());
  await wait(()=>test('camera-playback')?.videoWidth>0,'import playback');
  const data=await projectLibrary(),list=takes(data);
  assert(list.length===count&&list[0].cameraTake.source==='import'&&list[1].cameraTake.source==='camera','Unexpected takes');
  assert(list[0].metadata.bytes===blob.size,'Master changed');
  assert(!data.studio.sequence.overlays?.length,'Take was auto-placed');
  await press('camera-use-original');
  await wait(()=>document.querySelector('[data-editor="editing"]')||issue(),'Editing');
  assert(!issue(),issue());
  return 'QR, denied, synthetic recording, import, review, original';
};
