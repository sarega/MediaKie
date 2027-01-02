// Actual Agent and Sound Studio UI on the disposable Chromium fixture.
// Only the provider availability response is simulated; no provider call.
import assert from 'node:assert/strict';

const t=id=>'[data-testid="'+id+'"]';
const get=s=>'document.querySelector('+JSON.stringify(s)+')';
const sound=t('sound-studio');
const commandButton=(text)=>'Array.from(document.querySelectorAll('+JSON.stringify(sound+' button')+')).find(e=>e.textContent.trim()==='+JSON.stringify(text)+')';

export async function checkProductionSoundHandoffUI({main,agent,command,scope,requests}){
  const prompt='Original Foley: dry leaves gently rustling in a quiet imaginary garden.';
  const toggle=t('production-scope')+' [role=switch]';
  await agent.until(get(toggle));
  // Reset the last proposal before opening another reviewed request.
  if(await agent.run(get(toggle)+'.getAttribute("aria-checked")==="true"'))await agent.click(toggle);
  await agent.click(toggle);
  await agent.until(get(t('production-tools-list')));
  await command('sound: '+prompt);
  await agent.until(get(t('review-production-context')));
  assert.ok(!(await agent.run('!!'+get(t('production-proposal')))));
  await agent.click(t('agent-send'));
  await agent.until(get(t('production-proposal')));
  assert.ok((await agent.text(t('production-proposal'))).includes(prompt));
  assert.equal(await agent.text(t('production-review-create')),'Review in Sound Studio');
  assert.ok(!(await main.run('!!'+get(sound+' [aria-label="Sound script"]'))));
  await agent.click(t('production-review-create'));
  await main.until(get(sound+' [aria-label="Sound script"]')+'?.value==='+JSON.stringify(prompt));
  assert.equal(await main.run(get(sound+' [aria-label="Sound operation"]')+'.value'),'effects');
  assert.equal(await main.run(get(sound+' input[type=number]')+'.valueAsNumber'),4);
  assert.equal(await main.run(get(sound+' [aria-label="Sound script"]')+'.readOnly'),false);
  assert.ok(!(await main.run('!!'+commandButton('Submit once'))));
  // Actual fixture has no provider secret. Verify the truthful setup notice:
  await main.until(get(sound)+'?.textContent.includes("Add an ElevenLabs key in Settings")');
  assert.ok(!(await main.run('!!'+commandButton('Review sound request'))));
  // Simulate only the GET availability flag to exercise the real editor's
  // independent review/charges prompt. Never substitute any actual sound result.
  await main.run(`(()=>{const original=window.fetch;window.__soundFixtureRestore=()=>{window.fetch=original;delete window.__soundFixtureRestore;};
    window.fetch=async(...args)=>{const r=await original(...args);const input=args[0];
      const url=new URL(typeof input==='string'?input:input.url,location.href);
      if(url.origin===location.origin&&/^\\/api\\/projects\\/[^/]+\\/sequence\\/sound-options$/.test(url.pathname)&&r.ok){
        const body=await r.json();body.direct=true;return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
      }return r;};
    window.dispatchEvent(new Event('studio-providers-changed'));})()`);
  try {
    await main.until(commandButton('Review sound request'));
    const textarea=sound+' [aria-label="Sound script"]';
    const edited=prompt+' A small original branch creaks.';
    await main.set(textarea,edited);
    await main.set(sound+' input[type=number]','2.5');
    assert.equal(await main.run(get(textarea)+'.value'),edited);
    await main.run(commandButton('Review sound request')+'.click()');
    await main.until(commandButton('Submit once'));
    assert.ok(await main.run(get(sound)+'?.textContent.includes('+JSON.stringify(edited)+')'));
    const consent=sound+' [role=switch][aria-label="Allow provider and charges"]';
    await main.until(get(consent));
    assert.equal(await main.run(get(consent)+'.getAttribute("aria-checked")'),'false');
    assert.equal(await main.run(commandButton('Submit once')+'.disabled'),true);
    // Merely reviewing never opts in; even changing the text after review
    // discards approval and returns to an unsubmitted editable form.
    await main.click(consent);
    assert.equal(await main.run(commandButton('Submit once')+'.disabled'),false);
    await main.set(textarea,'Original soft breeze.');
    await main.until('!'+commandButton('Submit once'));
    await main.run(commandButton('Review sound request')+'.click()');
    await main.until(commandButton('Submit once'));
    assert.equal(await main.run(commandButton('Submit once')+'.disabled'),true);
  } finally {
    await main.run('window.__soundFixtureRestore?.();window.dispatchEvent(new Event("studio-providers-changed"));');
  }
  assert.ok(!requests().some(({url,method})=>method==='POST'&&(/\/sequence\/sound(?:\?|$)/.test(url)||url.includes('/api/generation/jobs'))));
  await main.click(t('production-session')+' [aria-label="Close session inspector"]');
  console.log('Production Sound browser fixture: reviewed device proposal opened editable Sound Studio SFX; missing-key notice, independent review and charge consent, reset on editing, no sound or generation POST.');
}
