// Dispatch genuine AppKit mouse events in a private WKWebView. A programmatic
// button.click() skips WebKit's pointer → blur → click ordering.
void (async()=>{
  const send=s=>window.webkit.messageHandlers.qa.postMessage(s);
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const q=s=>document.querySelector(s);
  const trace=[];
  const wait=async(fn,label)=>{
    const end=Date.now()+6500;
    while(Date.now()<end){
      if(fn())return;
      await delay(60);
    }
    throw Error(label+' · '+trace.slice(-14).join(' '));
  };
  const hit=(el,right=false)=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    const cx=Math.round(x+width/2),cy=Math.round(y+height/2);
    if(!el.contains(document.elementFromPoint(cx,cy)))throw Error('Not clickable');
    send((right?'RightClick ':'Click ')+cx+' '+cy);
  };
  for(const type of ['pointerdown','mousedown','blur','focusin','click','contextmenu','mouseup']){
    window.addEventListener(type,e=>trace.push(type+'@'+(e.target.tagName||'window')+(e.isTrusted?'':'!')),true);
  }
  try{
    location.hash='#workspace=Library';
    const rows=()=>[...document.querySelectorAll('[data-pool-item]')];
    await wait(()=>rows().length===2,'Library');
    const menu=()=>q('[data-testid="asset-context-menu"]');
    const fetchReal=window.fetch;
    const realFinder=window.testLibraryFinder===true;
    let reveal;
    window.fetch=async(input,init)=>{
      if(String(input).endsWith('/api/reveal-file')){
        const response=realFinder?await fetchReal(input,init):new Response('{}');
        if(!response.ok)throw Error('Reveal response '+response.status);
        reveal=JSON.parse(init.body);
        return response;
      }
      return fetchReal(input,init);
    };
    hit(rows()[0],true);
    await wait(menu,'right click');
    hit(menu().querySelector('button'));
    await wait(()=>!!reveal&&!menu(),'Reveal must receive the click');
    if(reveal.projectId!=='default'||reveal.url!=='/library/take.mp4')throw Error('Wrong project or file '+reveal.url);
    if(realFinder){send('PASS WebKit sent the native Finder request');return;}
    const surface=q('[data-pool-surface]');
    surface.focus();
    surface.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,metaKey:true,key:'a'}));
    await wait(()=>q('[data-testid="library-manage-assets"]').textContent.includes('(2)'),'Select two');
    hit(rows()[1],true);
    await wait(menu,'right click on a selected asset');
    const remove=menu().querySelector('button:last-child');
    if(remove.textContent!=='Delete (2)')throw Error('Wrong delete count '+remove.textContent);
    hit(remove);
    await wait(()=>!menu()&&rows().length===0,'Delete the selection');
    const recovery=await (await fetchReal('/api/projects/default/pool/recovery')).json();
    if(recovery.rows.length!==2||recovery.rows.some(row=>row.recovery.missing))throw Error('Expected two restorable items');
    send('PASS WebKit native pointer Reveal, Delete (2) and two recoverable records');
  }catch(e){send('FAIL '+e.message);}
})();
