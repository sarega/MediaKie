// Real guarded Production Agent -> Bloodshot viewer -> explicit Library import.
// Requires the already provisioned fixed Coast pilot, never a model/API call.
import assert from 'node:assert/strict';
const t=id=>'[data-testid="'+id+'"]';
const get=s=>'document.querySelector('+JSON.stringify(s)+')';
const dialog='dialog[aria-label="Bloodshot Previs"]';
const button=text=>'Array.from(document.querySelectorAll('+JSON.stringify(dialog+' button')+')).find(e=>e.textContent.trim()==='+JSON.stringify(text)+')';

export async function checkProductionBloodshotHandoffUI({agent,main,command,read,requests}){
  const before=await read(),toggle=get(t('production-scope')+' [role=switch]');
  await agent.until(toggle);
  if(await agent.run(toggle+'?.getAttribute("aria-checked")')==='true')
    await agent.click(t('production-scope')+' [role=switch]');
  await agent.click(t('production-scope')+' [role=switch]');
  await agent.until(get('[data-media-kind="3d"][data-capability-state="review-only"]'));
  await command('3d: Bloodshot Coast');
  await agent.until(get(t('review-production-context')));
  assert.equal(await agent.run('!!'+get(t('production-proposal'))),false);
  await agent.click(t('agent-send'));
  await agent.until(get(t('production-proposal'))+'?.textContent.includes("Bloodshot Coast")');
  assert.equal(await agent.text(t('production-review-create')),'Review in Bloodshot');
  await agent.click(t('production-review-create'));
  await main.until(get(dialog)+'?.open');
  await main.until(button('Render Previs')+' && !'+button('Render Previs')+'.disabled');
  assert.match(await main.text(dialog),/fixed experimental preset/);
  assert.equal(await main.run('!!'+button('Save to Library')),false);
  assert.deepEqual(await read(),before,'Opening reviewed preset must not write project');
  const renderPost=()=>requests().filter(r=>r.method==='POST'&&r.url.endsWith('/production/bloodshot/render'));
  const importPost=()=>requests().filter(r=>r.method==='POST'&&r.url.endsWith('/assets/import'));
  const renderCount=renderPost().length,importCount=importPost().length;
  await main.run(button('Render Previs')+'.click()');
  await main.until(get(dialog+' video')+'?.readyState>=1',180000);
  assert.equal(await main.run(get(dialog+' video')+'.duration'),4);
  assert.equal(await main.run(get(dialog+' video')+'.videoWidth'),960);
  assert.equal(await main.run(get(dialog+' video')+'.videoHeight'),540);
  assert.ok(await main.run(button('Save to Library')+' && !'+button('Save to Library')+'.disabled'));
  assert.equal(renderPost().length,renderCount+1);
  assert.equal(importPost().length,importCount);
  assert.deepEqual(await read(),before,'Render alone must never write project');
  await main.run(button('Save to Library')+'.click()');
  await main.until(get(dialog)+'?.textContent.includes("Saved to Library")',30000);
  assert.equal(importPost().length,importCount+1);
  const after=await read();
  assert.equal(after.revision,before.revision+1);
  const asset=after.assets.find(a=>!before.assets.some(b=>a.id===b.id));
  assert.ok(asset);
  assert.equal(asset.name,'Bloodshot - Island Run - Previs.mp4');
  assert.equal(asset.kind,'video');
  assert.deepEqual([asset.metadata.width,asset.metadata.height,asset.metadata.duration,asset.metadata.fps],[960,540,4,24]);
  assert.equal(asset.metadata.codec,'h264');
  assert.deepEqual(after.studio,before.studio);
  const movie=await main.run(`fetch(${JSON.stringify(asset.url)}).then(async r=>{const b=new Uint8Array(await r.arrayBuffer());return {status:r.status,bytes:b.length,magic:String.fromCharCode(...b.slice(4,8))};})`);
  assert.deepEqual(movie,{status:200,bytes:asset.metadata.bytes,magic:'ftyp'});
  assert.ok(!requests().some(r=>r.method==='POST'&&r.url.includes('/api/generation/jobs')));
  await main.run(button('Close')+'.click()');
  await main.until('!'+get(dialog));
  console.log('Production Agent Bloodshot browser fixture: real local Metal preview after explicit click, decoded 540p/4s video, separate Library save and unchanged timeline. No paid media or LLM requests.');
}
