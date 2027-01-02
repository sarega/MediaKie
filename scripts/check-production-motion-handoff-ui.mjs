// Real Production Agent → editable Motion → HyperFrames render/Library fixture.
// Only the checked-in typed overlay engine and the disposable fixture project are used.
import assert from 'node:assert/strict';
const t=id=>'[data-testid="'+id+'"]';
const get=s=>'document.querySelector('+JSON.stringify(s)+')';

export async function checkProductionMotionHandoffUI({agent,main,command,read,requests}){
  const before=await read();
  const toggle=get(t('production-scope')+' [role=switch]');
  await agent.until(toggle);
  if(await agent.run(toggle+'?.getAttribute("aria-checked")')==='true')
    await agent.click(t('production-scope')+' [role=switch]');
  await agent.click(t('production-scope')+' [role=switch]');
  await agent.until(get(t('production-tools-list')));
  const title='Motion handoff fixture',prompt='title "'+title+'" blue';
  await command('motion: '+prompt);
  await agent.until(get(t('review-production-context')));
  await agent.click(t('agent-send'));
  await agent.until(get(t('production-proposal'))+'?.textContent.includes('+JSON.stringify(prompt)+')');
  await agent.click(t('production-review-create'));
  await main.until(get(t('motion-handoff-origin')));
  await main.until(get('[data-ex-row="0"]'));
  assert.equal(await main.run(get(t('motion-handoff-origin'))+'.title'),prompt);
  assert.match(await main.text('[data-ex-row="0"]'),/Motion handoff fixture/);
  await main.click(t('ex-compose'));
  await main.until('!'+get(t('ex-undo'))+'.disabled',15000);
  await main.click(t('ex-undo'));
  await main.until(get(t('ex-compose')));
  await main.click(t('ex-redo'));
  await main.until('!'+get(t('ex-compose')));
  await main.click(t('ex-shot'));
  await main.set(t('ex-frames'),24);
  assert.equal(await main.run(get(t('ex-frames'))+'.valueAsNumber'),24);
  assert.ok(await main.run(get(t('ex-create'))+' && !'+get(t('ex-create'))+'.matches(":disabled")'));
  const review=await read();
  assert.equal(review.revision,before.revision,'Opening review must not save');
  assert.deepEqual(review.assets,before.assets,'Opening review must not render');
  assert.deepEqual(review.studio,before.studio,'Opening review must not edit timeline');
  await main.click(t('ex-save-source'));
  await main.until(get(t('ex-save-source'))+'?.disabled && !'+get(t('ex-progress')),15000);
  const savedSource=await read();
  assert.deepEqual(savedSource.studio,before.studio);
  assert.deepEqual(savedSource.assets,before.assets);
  assert.ok(savedSource.motionSources.at(-1).origin.jobId);
  assert.equal(savedSource.motionSources.at(-1).document.brief.article,prompt);
  // This explicit click is the approval to save a new editable named sequence
  // and render its two free local jobs (matte and typed HyperFrames overlay).
  await main.click(t('ex-source'));
  await main.until('!'+get(t('ex-source'))+' && !'+get(t('ex-create'))+'.disabled',15000);
  const staged=await read();
  assert.equal(staged.assets.length,before.assets.length);
  assert.equal(staged.studio.sequence.explainer.rows[0].cues.length,2);
  assert.equal(staged.studio.sequence.explainer.motionRef.id,savedSource.motionSources.at(-1).id);
  await main.click(t('ex-create'));
  const error=get('.ex-dialog footer [role=alert]');
  await main.until('!'+get(t('explainer'))+'||'+error,180000);
  assert.equal(await main.run(error+'?.textContent'),undefined);
  const after=await read(),plan=after.studio.sequence.explainer;
  assert.ok(after.revision>before.revision);
  assert.equal(plan.rows[0].title,title);
  assert.equal(plan.rows[0].frames,24);
  assert.equal(plan.rows[0].cues[0].kind,'title');
  assert.equal(plan.rows[0].cues[0].text,title);
  assert.equal(plan.rows[0].cues[0].end.ease,'out');
  assert.equal(plan.rows[0].cues[1].kind,'lower-third');
  assert.equal(plan.completed.length,2);
  assert.equal(plan.narrator.mode,'off');
  const overlay=after.studio.sequence.overlays.find(x=>x.id==='exm_'+plan.rows[0].id);
  const asset=after.assets.find(x=>x.id===overlay?.assetId);
  assert.ok(asset,'Expected persisted HyperFrames overlay in the project Library.');
  assert.equal(asset.kind,'video');
  assert.ok(asset.tags.includes('Motion'));
  assert.ok(!before.assets.some(x=>x.id===asset.id));
  // The disposable desktop server protects media routes with its session
  // cookie; retrieve the output as the actual signed-in browser, not Node.
  const movie=await main.run(`fetch(${JSON.stringify(asset.url)}).then(async response=>{
    const bytes=new Uint8Array(await response.arrayBuffer());
    return {status:response.status,size:bytes.length,magic:String.fromCharCode(...bytes.slice(4,8))};
  })`);
  assert.equal(movie.status,200,'Rendered local movie must be retrievable in the desktop project');
  assert.equal(asset.metadata.mimeType,'video/quicktime');
  assert.equal(asset.metadata.codec,'prores');
  assert.equal(movie.size,asset.metadata.bytes,'Served video must match saved Library byte count');
  assert.ok(movie.size>32&&['ftyp','moov','mdat','wide','free'].includes(movie.magic),
    'Returned movie must contain encoded QuickTime bytes');
  await main.until(get(t('open-explainer')));
  await main.click(t('open-explainer'));
  await main.until(get(t('ex-motion')));
  await main.click(t('ex-motion'));
  await main.until(get(t('motion-text')));
  assert.equal(await main.run(get(t('motion-text'))+'.value'),title);
  await main.set(t('motion-text'),'Updated title');
  await main.click(t('ex-create'));
  await main.until('!'+get(t('explainer'))+'||'+error,180000);
  assert.equal(await main.run(error+'?.textContent'),undefined);
  const revised=await read();
  assert.equal(revised.studio.sequence.explainer.rows[0].cues[0].text,'Updated title');
  assert.deepEqual(revised.studio.sequence.explainer.rows[0].cues[1],plan.rows[0].cues[1]);
  assert.equal(revised.studio.sequence.clips[0].assetId,after.studio.sequence.clips[0].assetId);
  assert.notEqual(revised.studio.sequence.overlays[0].assetId,asset.id);
  assert.ok(revised.assets.some(a=>a.id===asset.id));
  assert.ok(!requests().some(({url,method})=>method==='POST'&&url.includes('/api/generation/jobs')));
  console.log('Production Agent Motion browser fixture passed: no writes during review; explicit local HyperFrames render, persisted editable cues, new Library movie and retrievable video bytes.');
}
