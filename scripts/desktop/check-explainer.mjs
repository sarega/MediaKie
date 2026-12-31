// Run the real sample in a disposable copy of the signed Mac app. The normal
// production app, preferences and user's project directory are never used.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {cp,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';

async function exercise(pass,knownProject){
  const report=text=>{document.title='MK_TEST '+text;};
  const check=(value,name)=>{if(!value)throw Error(name);};
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  const get=s=>document.querySelector(s);
  const test=id=>'[data-testid="'+id+'"]';
  async function until(predicate,description,timeout=25000){
    const end=Date.now()+timeout;
    do{
      const warning=get('.ex-dialog [role="alert"]');
      if(warning)throw Error(warning.innerText);
      const result=await predicate();
      if(result)return result;
      await wait(95);
    }while(Date.now()<end);
    throw Error('Waiting for '+description+' · '+location.hash+' · '+document.body.innerText.slice(-180));
  }
  async function click(s){
    (await until(()=>get(s)&&!get(s).disabled&&get(s),s)).click();
    await wait(160);
  }
  async function request(url,body){
    const r=await fetch(url,body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!r.ok)throw Error(url+' · '+r.status+' · '+(await r.text()).slice(0,170));
    return r.json();
  }
  try{
    check(window.__MEDIAKIE_DESKTOP__&&window.__MK_AV__,'Expected the Mac app');
    // The packaged host enforces its navigation policy on every WKWebView
    // frame. Check that a sandboxed, opaque document can start before we
    // spend time importing the sample or waiting on a renderer timeout.
    if(!knownProject&&!sessionStorage.getItem('smoke-explainer')){
      if(!sessionStorage.getItem('empty-cut')){
        sessionStorage.setItem('empty-cut','1');
        location.hash='workspace=Video%20Editor';
        location.reload();
        return;
      }
      const testFrame=document.createElement('iframe');
      testFrame.hidden=true;
      testFrame.setAttribute('sandbox','allow-scripts');
      let received=false;
      const probe=e=>{
        if(e.source===testFrame.contentWindow&&e.data==='motion-ready'&&e.origin==='null')received=true;
      };
      window.addEventListener('message',probe);
      testFrame.srcdoc='<script>parent.postMessage("motion-ready","*")</script>';
      document.body.appendChild(testFrame);
      try{await until(()=>received,'sandboxed srcdoc',5000);}
      finally{window.removeEventListener('message',probe);testFrame.remove();}
      const tool=await until(()=>get(test('open-explainer')),'Entry on an empty edit');
      const rect=tool.getBoundingClientRect(),bounds=get(test('timeline-tools-scroll')).getBoundingClientRect();
      check(rect.width>=30&&rect.left>=bounds.left-1&&rect.right<=bounds.right+1,'Explainer outside the toolbar');
      await click(test('open-explainer'));
      const input=await until(()=>get(test('ex-script')),'Blank script');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'เกริ่นนำ\nภาพประกอบ');
      input.dispatchEvent(new Event('input',{bubbles:true}));
      await click('[data-seed="write"]');
      await until(()=>get('[data-ex-row="1"]'),'Second shot');
      const setField=(el,value)=>{
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);
        el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
      };
      setField(get(test('ex-picture')),'animation');
      await click(test('edit-scene-source'));
      const js=await until(()=>get(test('scene-js')),'Isolated JS editor');
      setField(js,'art.circle(w*(.2+.6*p),h*.5,h*.15,"#63f4d3");');
      await click(test('apply-source'));
      await until(()=>!get(test('scene-js')),'WebKit animation worker');
      await click(test('ex-play'));await wait(500);
      check(!get('.ex-dialog [role="alert"]'),'Animation failed in WKWebView');
      await click(test('ex-play'));
      await click(test('ex-cancel'));
      const empty=await request('/api/projects/default/production');
      check(!empty.studio?.sequence?.explainer,'Cancelling a draft created a sequence');
    }
    let id=knownProject||sessionStorage.getItem('smoke-explainer');
    if(!id){
      const sample=await fetch('/explainer-sample.zip');
      const zip=await sample.arrayBuffer();
      check(sample.ok&&zip.byteLength>1000000,'Missing sample archive');
      const restore=await fetch('/api/project-archives/import?mode=new',{
        method:'POST',headers:{'Content-Type':'application/zip'},body:zip});
      if(!restore.ok)throw Error((await restore.text()).slice(0,170));
      id=(await restore.json()).project.id;
      sessionStorage.setItem('smoke-explainer',id);
    }
    if(sessionStorage.getItem('explainer-pass')!==String(pass)){
      sessionStorage.setItem('explainer-pass',String(pass));
      localStorage.setItem('kie_current_project_id',id);
      location.hash='workspace=Video%20Editor';
      location.reload();
      return;
    }
    const base='/api/projects/'+id;
    const read=()=>request(base+'/production');
    const current=await read(),q=current.studio.sequence;
    check(q.explainer?.completed.length===6&&q.audio.length===3,'Expected the restored project');
    const graphs=sequence=>sequence.overlays.find(o=>o.motionSource?.cues[0].kind==='bars');
    const chart=graphs(q),value=pass===1?48:72;
    check(chart.motionSource.cues[0].data.rows[1].value===value,'Chart persistence');
    await click(test('open-explainer'));
    await click('[data-ex-row="1"]');
    await until(()=>get(test('explainer-stage'))?.dataset.ready==='true','3D stage',40000);
    await click(test('ex-motion'));
    await click(test('motion-track-tab'));
    await until(()=>get(test('motion-anchor'))?.value==='Left reel','Reel anchor');
    await click('[data-ex-row="2"]');
    const cell=await until(()=>get('[data-row-value="1"]'),'Bar data');
    check(+cell.value===value,'Unexpected chart in WebView');
    if(pass===1){
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(cell,'72');
      cell.dispatchEvent(new Event('input',{bubbles:true}));
      await wait(260);
      check((await read()).revision===current.revision,'Preview changed the project');
      await click(test('ex-create'));
      await until(()=>!get(test('explainer')),'Save a separate cut',210000);
      const after=await read(),updated=after.studio.sequence;
      check(after.assets.length===current.assets.length+1,'Re-rendered unaffected media');
      const prior=after.studio.savedSequences.find(entry=>entry.id===current.studio.activeSequence.id);
      check(JSON.stringify(prior.sequence)===JSON.stringify(q),'Previous cut changed');
      check(graphs(updated).assetId!==chart.assetId,'Expected a new graph');
      check(updated.clips.every(c=>q.clips.some(p=>p.id===c.id&&p.assetId===c.assetId)),'V1 media changed');
    }else{
      await click(test('ex-create'));
      await until(()=>!get(test('explainer')),'Close review');
      const job=await request(base+'/sequence/export',{revision:(await read()).revision});
      const done=await until(async()=>{
        const result=await request(base+'/sequence/export/'+job.id);
        if(result.status!=='rendering')return result;
      },'Local MP4 export',150000);
      check(done.status==='completed',done.error||'Export failed');
      const file=await fetch(done.url);
      check(file.ok&&(await file.arrayBuffer()).byteLength>100000,'Empty MP4');
    }
    report('DONE EXPLAINER '+pass+' '+id+' '+(pass===1?'blank cut, animation worker, ZIP, reel, revision, one new render':'restart, saved graph, bundled MP4 export'));
  }catch(e){report('FAIL EXPLAINER '+pass+' '+String(e).slice(0,420));}
}

assert.equal(process.platform,'darwin','A macOS package is required');
const exec=promisify(execFile);
const source=resolve(process.env.MK_EXPLAINER_APP||'src-tauri/target/release/bundle/macos/Kai Media Studio.app');
const temp=await mkdtemp(join(tmpdir(),'mk-ui-explainer-'));
const app=join(temp,'Kai Media Studio.app'),dist=join(app,'Contents/Resources/runtime/dist');
try{
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(done=>server.close(done));
  await cp(source,app,{recursive:true,verbatimSymlinks:true});
  await exec('codesign',['--verify','--deep','--strict',app]);
  await cp('build/HyperFrames/Explainer.kaiproject.zip',join(dist,'explainer-sample.zip'));
  let project=null;
  for(const pass of [1,2]){
    await writeFile(join(dist,'benchmark.js'),'('+exercise.toString()+')('+pass+','+JSON.stringify(project)+');');
    await exec('codesign',['--force','--sign','-',app]);
    const {stdout}=await exec(join(app,'Contents/MacOS/mediakie'),
      ['--smoke-test','--smoke-home',temp,'--smoke-port',String(port)],{
        cwd:temp,timeout:280000,env:{...process.env,PATH:'/usr/bin:/bin',KIE_API_KEY:'',HF_CREDENTIALS:'',
          HF_API_KEY_ID:'',HF_API_KEY_SECRET:''},
      });
    const result=stdout.match(/DONE EXPLAINER (\d) (p_[a-z0-9_-]+) (.*)/i);
    assert.ok(result&&+result[1]===pass,stdout.slice(-400));
    if(project)assert.equal(project,result[2]);
    project=result[2];
    console.log('Packaged Mac app · '+result[3]);
  }
}catch(e){
  console.error(e.stdout?.slice(-1000)||e.message);
  if(e.stderr)console.error(e.stderr.slice(-400));
  process.exitCode=1;
}finally{
  await rm(temp,{recursive:true,force:true,maxRetries:4});
}
