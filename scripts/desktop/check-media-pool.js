// Injected into a disposable copy by check-media-pool.mjs only.
(async()=>{
  const report=text=>document.title='MK_TEST '+text;
  const now=()=>performance.now();
  const frame=()=>new Promise(done=>requestAnimationFrame(done));
  const wait=async(test,message)=>{
    const start=now();
    while(!test()){
      if(now()-start>60000)throw Error(message);
      await frame();
    }
    return Math.round(now()-start);
  };
  const query=s=>document.querySelector(s);
  const card=i=>query('[data-pool-item="clip'+i+'"]');
  const surface=()=>query('[data-pool-surface]');
  const count=()=>document.querySelectorAll('[data-pool-item]').length;
  const button=name=>Array.from(document.querySelectorAll('button')).find(el=>
    !el.disabled&&el.getClientRects().length&&(el.getAttribute('aria-label')===name||el.textContent.trim()===name));
  const matches=n=>button('Select all ('+n+')');
  const selected=n=>query('[data-testid="library-manage-assets"]')?.textContent.includes('('+n+')');
  const select=(i,keys={})=>card(i).dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,...keys}));
  const key=(name,keys={})=>surface().dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:name,...keys}));
  const search=value=>{
    const el=query('[aria-label="Search production library"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const measure=async(action,until,label)=>{
    const start=now();action();await wait(until,label);await frame();
    return Math.round(now()-start);
  };
  const contextActions=async()=>{
    const menu=()=>query('[data-testid="asset-context-menu"]');
    const openMenu=async i=>{
      card(i).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:innerWidth-1,clientY:innerHeight-1}));
      await wait(menu,'asset context menu');
      const items=menu().querySelectorAll('[role=menuitem]');
      const rect=menu().getBoundingClientRect();
      if(rect.right>innerWidth||rect.bottom>innerHeight||items.length!==2||
        items[0].textContent!=='Reveal in Finder'||items[1].textContent!=='Delete')throw Error('Wrong contextual actions');
      return items;
    };
    const originalFetch=window.fetch;
    let reveal;
    // Exercise the packaged UI without opening an actual Finder window.
    window.fetch=async(input,options)=>{
      if(String(input).endsWith('/api/reveal-file')){
        reveal=JSON.parse(options.body);
        return new Response('{}');
      }
      return originalFetch(input,options);
    };
    try{
      (await openMenu(2))[0].click();
      await wait(()=>!menu()&&reveal,'Finder request');
      if(reveal.projectId!=='default'||reveal.url!=='/library/clip2.wav')throw Error('Wrong Finder item');
    }finally{window.fetch=originalFetch;}
    (await openMenu(2))[1].click();
    await wait(()=>matches(999)&&!card(2)&&card(0),'trash only clicked item');
    button('Trash').click();
    const row=()=>query('[data-pool-surface="recovery"] [data-pool-item]');
    await wait(row,'trash entry');
    if(!row().textContent.includes('Take 2.wav'))throw Error('Wrong entry in Trash');
    row().dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
    await wait(()=>button('Restore original location'),'restore clicked asset');
    button('Restore original location').click();
    await wait(()=>!row()&&matches(1000),'restore updated the library');
    query('dialog[open] button[aria-label="Close"]').click();
    await wait(()=>card(2)&&!query('dialog[open]'),'close Trash');
    return 'Reveal, single delete and original restore';
  };
  // Use the packaged service for setup. Exercise the actual review and
  // confirmation controls for the second transfer, including offscreen rows.
  const exchange=async()=>{
    const api=async(path,body)=>{
      const r=await fetch('/api/projects'+path,body===undefined?{}:{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!r.ok)throw Error('Exchange setup '+r.status);
      return r.json();
    };
    const target=(await api('',{name:'Editorial B'})).project.id;
    const source=await api('/default/production');
    const first=source.assets.filter(a=>a.generationPrompt.original.includes('เรือใบ')).slice(0,50);
    await api('/default/assets/transfer',{action:'copy',assetIds:first.map(a=>a.id),revision:source.revision,
      targetProjectId:target,targetRevision:(await api('/'+target+'/production')).revision});
    const test=id=>query('[data-testid="'+id+'"]');
    button('This project').click();
    await wait(()=>matches(1000),'exchange pool');
    button('Filters').click();
    const field=()=>query('[aria-label="Prompt"]');
    await wait(field,'prompt field');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field(),'เรือใบ');
    field().dispatchEvent(new Event('input',{bubbles:true}));
    await wait(()=>matches(250),'prompt filter');
    key('a',{metaKey:true});
    await wait(()=>selected(250),'select 250');
    test('library-manage-assets').click();
    await wait(()=>test('manager-target')?.value===target&&test('manager-copy')&&!test('manager-copy').disabled,'copy to Editorial B');
    test('manager-copy').click();
    const confirm=()=>test('manager-confirm');
    await wait(()=>confirm()?.textContent.includes('(200)')&&!confirm().disabled,'expected 200 new and 50 present');
    confirm().click();
    await wait(()=>!confirm()&&test('manager-status')?.textContent.includes('200'),'transfer complete');
    return target;
  };
  const n=sampleSize,stats={n};
  try{
    stats.open=await measure(()=>location.hash='#workspace=Library',()=>matches(n)&&card(0),'project');
    const request=performance.getEntriesByType('resource').filter(r=>
      new URL(r.name).pathname==='/api/projects/default/production').at(-1);
    if(request) stats.catalogRequest=Math.round(request.duration);
    stats.mounted=count();
    if(!count()||count()>160)throw Error('Not virtualized');
    report('STEP open '+stats.open);
    if(n===1000)stats.context=await contextActions();
    select(0);
    await wait(()=>selected(1),'pick');
    stats.scroll=await measure(()=>surface().scrollTop=surface().scrollHeight,()=>card(n-1),'scroll');
    stats.range=await measure(()=>select(n-1,{shiftKey:true}),()=>selected(n),'range');
    key('Escape');
    await wait(()=>matches(n),'clear');
    const samples=[];
    for(let i=0;i<20;i++){
      const text=i%2?'เรือใบ':'Studio';
      samples.push(await measure(()=>search(text),()=>matches(i%2?n/4:n*3/4),'filter '+i));
    }
    stats.searchP95=samples.sort((a,b)=>a-b)[18];
    stats.filteredSelectAll=await measure(()=>key('a',{metaKey:true}),()=>selected(n/4),'filtered selection');
    key('Escape');await wait(()=>matches(n/4),'clear filtered');
    search('');await wait(()=>matches(n),'clear search');
    report('STEP search '+JSON.stringify(stats));
    stats.list=await measure(()=>button('List').click(),()=>button('List')?.getAttribute('aria-pressed')==='true','list');
    const allReady=()=>button('Select visible')&&surface()&&document.body.innerText.includes(n+' assets');
    stats.allFirst=await measure(()=>button('All projects').click(),allReady,'all projects');
    report('STEP all '+stats.allFirst);
    stats.allMounted=count();
    if(!count()||count()>200)throw Error('All projects not virtualized');
    stats.projectReturn=await measure(()=>button('This project').click(),()=>matches(n),'return');
    stats.allReturn=await measure(()=>button('All projects').click(),allReady,'all projects warm');
    if(n===1000) stats.editorial=await exchange();
    report('DONE POOL '+JSON.stringify(stats));
  }catch(e){report('FAIL '+e.message+' '+location.hash+' '+document.body.innerText.slice(-220).replace(/\s+/g,' '));}
})();
