// Injected into a disposable app by check-frame-workflow.mjs --references.
// The shared fixture intercepts uploads, model calls and polling. Everything up to that point is local WebKit + FFmpeg.
window.mkReferences = async ({ step, project, originals, still, current, projectLibrary, wait, assert, btn, click, put, set, wire, urls }) => {
  const tick = (ms = 100) => new Promise(resolve => setTimeout(resolve, ms));
  const test = id => document.querySelector('[data-testid="' + id + '"]');
  const ref = id => document.querySelector('[data-region-id="' + id + '"]');
  const field = name => document.querySelector('[aria-label="' + name + '"]');
  const saved = async (condition, label) => wait(async () => condition((await projectLibrary()).studio.sequence), 'save ' + label);
  const tap = async (el, shiftKey = false) => {
    assert(el, 'Missing tap target');
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey }));
    await tick();
  };
  const key = async code => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: code, code, bubbles: true, cancelable: true }));
    await tick();
  };
  const track = (label, regions) => ({
    id: label, label, role:'Other', locked:false, mute:false, solo:false, color:'#5eead4', regions,
  });
  const group = q => q.shooting.tracks[0].regions[0].refBundle;
  if (step === 1) {
    const studio = {
      brief:'', look:'', defaultReferenceAssetIds:[], scenes:[], shots:[],
      sequence:{ fps:24,ratio:'16:9',resolution:'720p',audio:[],
        clips:[{id:'base',assetId:current.id,volume:1,start:0,end:2,scale:1.2}],
        shooting:{version:1,fps:24,durationFrames:480,tracks:[
          track('Location',[{id:'a',kind:'media',assetIds:[still.id],sourceIn:0,usage:'reference',inFrame:0,outFrame:72}]),
          track('Action',[{id:'b',kind:'text',text:'เดินช้า ๆ',inFrame:12,outFrame:84}]),
          track('Unused',[]),
        ]},
      },
    };
    await put(project+'/studio',{revision:originals.revision,studio});
  } else {
    const q = originals.studio.sequence;
    assert(q.shooting.tracks.length === 2 && group(q).id === q.shooting.tracks[1].regions[0].refBundle.id, 'Reopened bundle lost members');
    assert(q.shooting.tracks[0].regions.length === 2 && group(q).id !== q.shooting.tracks[0].regions[1].refBundle.id, 'Reopened duplicate linked to first bundle');
    assert(q.clips.length === 1 && q.clips[0].id === 'base' && q.clips[0].end === 2, 'Base edit changed');
    assert(q.overlays?.length === 1 && q.overlays[0].track === 1 && q.overlays[0].offset === 0.25 && q.overlays[0].end === 2, 'V3 lost timing');
  }
  location.hash = '#workspace=Studio';
  await wait(() => document.querySelector('[data-workspace="Production"]:not([hidden])'), 'Studio');
  location.hash = '#workspace=Video%20Editor';
  await wait(() => btn('Browse timeline assets'), 'Editor');
  await wait(() => test('timeline-clip'), 'Main video');
  await click('Shooting');
  await wait(() => ref('a') && ref('b'), 'Two references');
  if (step === 1) {
    await click('Select reference track Unused');
    await key('Backspace');
    await saved(q => q.shooting.tracks.length === 2, 'track deletion');
    await tap(ref('a'));
    await tap(ref('b'),true);
    await click('Bundle',test('reference-actions'));
    await saved(q => !!group(q) && group(q).id === q.shooting.tracks[1].regions[0].refBundle?.id,'two members');
    await click('Collapse Bundle 1');
    assert(test('reference-bundle') && !ref('a') && !ref('b'), 'Did not fold into one');
    await click('Duplicate selected references');
    await saved(q => q.shooting.tracks[0].regions[1]?.inFrame === 84 && q.shooting.tracks[1].regions[1]?.inFrame === 96,'staggered duplicate');
    await click('Undo');
    await saved(q => q.shooting.tracks[0].regions.length === 1,'undo');
    await click('Redo');
    await saved(q => q.shooting.tracks[0].regions.length === 2,'redo');
    await set('Timeline playhead','0.25');
    await click('Final Video');
    await click('Start + End');
    await wait(() => test('ai-gen-start-end-box'), 'Start + End');
    await click('V3',test('shooting-fit-gap-panel'));
    const anchor = test('ai-gen-anchor-time').textContent;
    await click('Capture start frame at playhead');
    await wait(() => test('pair-start').querySelector('img'), 'Opening frame');
    await set('Timeline playhead','1.5');
    await click('Capture end frame at playhead');
    await wait(() => test('pair-end').querySelector('img'), 'Closing frame');
    assert(test('ai-gen-anchor-time').textContent === anchor, 'Playhead moved anchor');
    assert(!wire.length && !urls.length, 'Generation before explicit request');
    await set('Duration','4');
    await set('Timeline generation prompt','Pan along the river as the boat drifts past.');
    const generate = test('timeline-gen-submit');
    assert(!generate.disabled && generate.textContent.includes('V3'),'Not ready to generate on V3');
    generate.click();
    await wait(() => wire.length === 1 || test('timeline-gen-job-card')?.textContent.includes('Failed'), 'Frame request');
    assert(wire.length === 1, test('timeline-gen-job-card')?.textContent);
    assert(urls.length === 2 && urls[0] !== urls[1], 'Need two different full resolution PNGs');
    const input = wire[0].input;
    assert(input.first_frame_url === 'https://mock.invalid/1.png' && input.last_frame_url === 'https://mock.invalid/2.png' &&
      Number(input.duration) === 4, 'Wrong order, missing end frame or gap duration');
    await saved(q => q.overlays?.[0]?.track === 1,'V3');
  } else {
    await click('Delete reference track Action');
    const dialog = await wait(() => document.querySelector('dialog[open]'), 'WebKit delete dialog');
    await click('Delete track',dialog);
    await saved(q => q.shooting.tracks.length === 1 && !group(q),'track and group cleanup');
    await click('Undo');
    await saved(q => q.shooting.tracks.length === 2 && !!group(q),'track restore');
    await click('Collapse all bundles');
    assert(!ref('a') && document.querySelectorAll('[data-testid="reference-bundle"]').length === 2,'Compact shot list');
    await click('Expand all bundles');
    await tap(ref('b'));
    await key('Delete');
    await saved(q => q.shooting.tracks.every(t => t.regions.length === 1) && q.overlays.length === 1 && q.clips.length === 1,'delete only first bundle');
    await click('Undo');
    await saved(q => q.shooting.tracks.every(t => t.regions.length === 2), 'bundle restore');
  }
};
