import { placeCompound } from '../src/models/storyHierarchy';
import React from 'react';
import example from '../docs/virtual-production/production-package.example.json' with { type: 'json' };
import { createRoot } from 'react-dom/client';
import { ProductionStudio } from '../src/components/ProductionStudio';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';
import { validateStudio } from '../src/models/production';
import { compSequence } from '../src/models/takeStack';
import { pilotAssets, media } from './production-session-fixture';
declare const SEQUENCE_PREVIEW_URL: string;
const host = document.createElement('div');
host.style.height = '95vh';
document.body.append(host);
const root = createRoot(host);
const data: ProductionLibrary = {
  schemaVersion: 1,
  revision: 1,
  assets: structuredClone(pilotAssets),
  studio: emptyStudio(),
};
data.assets.find(a=>a.id==='still').generationPrompt={original:'มองประตู',submitted:'Look at the door'};
data.studio.sequence.clips = [{ id: 'scene-shot', assetId: 'camera', start: 0, end: 4, volume: 1 }];
for (const a of data.assets) {
  if (a.kind === 'video') a.url = SEQUENCE_PREVIEW_URL;
  else if (a.kind === 'image')
    a.url =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="teal"/></svg>';
}
let guides = 0,
  bridges = 0;
const frames: string[] = [];
let key = 0,
  error = '',
  monitors: string[] = [],
  calls = 0,
  phase = 'init';
window.addEventListener('error', (e) => (error = e.message));
window.addEventListener('unhandledrejection', (e) => (error = String(e.reason)));
globalThis.fetch = async (url, init) => {
  if(String(url).endsWith('/gap-frame')){
    const {edges}=JSON.parse(String(init.body));
    if(edges){
      check(edges.length===4&&edges[0].scale===1.4,'Match did not use edited outgoing frame');
      return Response.json({start:{status:'matched',scale:1.2,x:1,y:0},end:{status:'matched',scale:1.1,x:0,y:0}});
    }
    return new Response(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X7Z0AAAAASUVORK5CYII='),v=>v.charCodeAt(0)),{headers:{'Content-Type':'image/png'}});
  }
  if (String(url).endsWith('/production')) return Response.json(data);
  if (String(url).endsWith('/studio')) {
    const payload = JSON.parse(String(init.body));
    if (payload.revision !== data.revision) return Response.json({ error: 'Revision changed' }, { status: 409 });
    try {
      validateStudio(payload.studio, data.assets);
    } catch (e) {
      error = 'Save failed ' + e;
      throw e;
    }
    data.studio = payload.studio;
    data.revision++;
    return Response.json(data);
  }
  if (String(url).endsWith('/sequence/sound-options'))
    return Response.json({ voices: [{ name: 'Kanya', locale: 'th_TH' }], direct: false });
  if (String(url).endsWith('/sequence/shot-source')) {
    const { material, revision } = JSON.parse(String(init.body));
    check(revision === data.revision, 'Stale frame revision');
    frames.push(material);
    const png = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X7Z0AAAAASUVORK5CYII='),
      (v) => v.charCodeAt(0),
    );
    return new Response(png, { headers: { 'Content-Type': 'image/png' } });
  }
  if (String(url).endsWith('/sequence/sound')) {
    const { revision, requestId } = JSON.parse(String(init.body));
    const req = data.studio.sequence.session.soundRequests.find((x) => x.id === requestId);
    check(
      revision === data.revision && req?.mode === 'guide' && req.text === 'กลับมาหรือยัง',
      'Unverified or unsaved guide',
    );
    data.assets.unshift(media('sound_' + requestId, 'audio', 2));
    data.revision++;
    guides++;
    return Response.json(data);
  }
  if (String(url).endsWith('/sequence/radio-play')) {
    const body = JSON.parse(String(init.body));
    monitors.push(body.monitor);
    const length = (body.to - body.from) * 4;
    const buffer = new ArrayBuffer(length + 44);
    const view = new DataView(buffer);
    const tag = (n: number, s: string) => [...s].forEach((c, i) => view.setUint8(n + i, c.charCodeAt(0)));
    tag(0, 'RIFF');
    view.setUint32(4, length + 36, true);
    tag(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, 48000, true);
    view.setUint32(28, 192000, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, length, true);
    return new Response(buffer, { headers: { 'Content-Type': 'audio/wav' } });
  }
  if (String(url).endsWith('/assets/import')) {
    if (new Headers(init.headers).get('X-Library-Revision') !== String(data.revision))
      return Response.json({ error: 'Stale library revision' }, { status: 409 });
    const a =
      (init.body as Blob).type === 'image/png'
        ? media('frame-' + data.revision, 'image')
        : media('bounce', 'audio', ((init.body as Blob).size - 44) / 192000);
    data.assets.unshift(a);
    data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
const wait = (ms = 40) => {
  host.dataset.testPhase=phase;
  return new Promise((r) => setTimeout(r, ms));
};
const get = (test: string) => host.querySelector<HTMLElement>('[data-testid="' + test + '"]');
const pane = () => get('production-session');
const label = (s: string) => host.querySelector<HTMLInputElement>('[aria-label="' + s + '"]');
const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name || b.ariaLabel === name);
function check(ok: unknown, msg: string) {
  if (!ok) throw Error(msg);
}
async function until(fn: () => unknown, msg: string) {
  for (let n = 0; n < 110; n++) {
    if (error) throw Error(error);
    if (fn()) return;
    await wait(25);
  }
  throw Error(msg + ' · ' + (pane()?.innerText ?? host.innerText.slice(-500)));
}
async function click(s: string) {
  phase = 'click ' + s;
  await until(() => button(s) && !button(s).disabled, 'Missing ' + s);
  button(s).click();
  await wait();
}
async function change(name: string, text: string) {
  phase = 'change ' + name;
  await until(() => label(name), 'Missing input ' + name);
  const e = label(name);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, text);
  e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  await wait();
}
let logs: import('../src/types').GenerationLog[] = [];
function render(reload = true) {
  if (reload) key++;
  root.render(
    <div key={key} style={{ height: '100%' }}>
      <ProductionStudio
        active
        editOnly
        projectId={data.studio.activeSequence?.id==='gap_test'?'session-gap-ui':data.studio.story?'session-story-ui':'session-ui'}
        logs={logs}
        onGenerate={async (prompt, _, __, params) => {
          const id = params.__layerRequestId;
          const bridge = data.studio.sequence.session?.continuity?.find((r) => r.id === id);
          if (bridge) {
            check(bridge.frameIds.length === 2 && prompt === bridge.prompt, 'Bridge not saved before submission');
            check(
              params.first_frame_url === data.assets.find((a) => a.id === bridge.frameIds[0]).url &&
                params.last_frame_url === data.assets.find((a) => a.id === bridge.frameIds[1]).url,
              'Submitted wrong images',
            );
            check(data.studio.pendingGapFills?.some(t=>t.requestId===id),'Gap destination was not saved');
            bridges++;
            data.assets.push({
              ...media('generated-bridge', 'video', 5),
              url: SEQUENCE_PREVIEW_URL,
              generationLogId: id,
              source: 'generated',
            });
            logs = [
              {
                id,
                status: 'success',
                mediaUrl: SEQUENCE_PREVIEW_URL,
                type: 'video',
              } as import('../src/types').GenerationLog,
            ];
            render(true); // Reopen the project with only its persisted gap destination.
            return;
          }
          const take = data.studio.shootingTakes?.snapshots.find((s) => s.requestId === id);
          if (
            !take?.bundle?.session ||
            take.shotId !== data.studio.sequence.clips[0].bundle.shotId ||
            take.compiledPrompt !== prompt ||
            take.bundle.session.draft.audio[0]?.assetId !== 'fx' ||
            take.bundle.session.draft.prompts[0]?.revisions.length !== 2 ||
            take.manifest.some((m) => m.assetId === 'bounce' && m.status === 'included')
          ) {
            error = 'Session missing or private guide included at submission';
            throw Error(error);
          }
          calls++;
          data.assets.push({
            ...media('retake', 'video', 5),
            source: 'generated',
            url: SEQUENCE_PREVIEW_URL,
            generationLogId: id,
          });
          logs = [
            {
              id,
              mediaUrl: SEQUENCE_PREVIEW_URL,
              status: 'success',
              type: 'video',
            } as import('../src/types').GenerationLog,
          ];
          render(false);
        }}
      />
    </div>,
  );
}
function noOverflow() {
  const aside = pane();
  check(aside.offsetHeight > 80 && aside.clientWidth > 160, 'Collapsed session panel');
  check(
    aside.scrollWidth <= aside.clientWidth + 2,
    'Session panel horizontal overflow ' + aside.clientWidth + ' / ' + aside.scrollWidth,
  );
  check(!aside.querySelector('input[type=checkbox]'), 'Unexpected checkbox');
}
async function run() {
  localStorage.setItem('mediakie-background-preview', '0');
  render();
  await click('Project ('+data.assets.length+')');
  await click('Preview still');
  check(label('Original prompt')?.value==='มองประตู' && label('Submitted prompt')?.value==='Look at the door','Missing image prompt');
  await click('Extract prompt');
  await click('Back to timeline');
  await click('Radio Play');
  await click('Voices');
  await change('Character name', 'มะลิ');
  await click('Add voice track');
  await until(() => pane().innerText.includes('มะลิ'), 'Missing profile');
  check(get('track-header-A2').innerText.includes('มะลิ'), 'Voice track label missing');
  const viewport = get('timeline-track-viewport').getBoundingClientRect(),
    track = get('audio-track-1').getBoundingClientRect();
  check(track.top >= viewport.top - 1 && track.bottom <= viewport.bottom + 1, 'Voice track out of view');
  await click('Cues');
  const speaker = (label('Speaker') as unknown as HTMLSelectElement).options[1].value;
  await change('Speaker', speaker);
  await change('Choose audio', 'A');
  await change('New cue text', 'พรุ่งนี้');
  await click('Add cue');
  await until(() => get('audio-comp'), 'Missing cue editor');
  await click('+0.5s');
  await click('Save cue');
  await until(() => label('Scene offset')?.value === '0.5', 'Move lost');
  await change('Alternate audio', 'word');
  await click('Add audio take');
  await click('Duplicate comp');
  await change('Comp in', '1');
  await change('Comp out', '1.5');
  await click('From zero');
  await click('Use audio range');
  noOverflow();
  await click('Play scene');
  await until(() => monitors.includes('radio'), 'No radio request');
  await click('Beats');
  await change('Scene in', '4');
  await change('Scene out', '8');
  await change('Beat title', 'Reaction');
  await click('Add beat');
  await change('Storyboard picture', 'still');
  await click('Place shot');
  await until(() => host.querySelectorAll('[data-testid=timeline-clip]').length === 2, 'No animatic');
  await click('Close session inspector');
  get('timeline-clip').click();
  await click('Bundle');
  await click('Make Bundle');
  const transfer = new DataTransfer();
  transfer.setData('application/x-mediakie-asset', 'still');
  get('bundle-drop').dispatchEvent(
    new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
  );
  await until(() => label('Role of still'), 'Drop failed');
  await change('Role of still', 'Guide');
  await change('Bundle asset', 'angle');
  await click('Add picture take');
  await click('Original audio');
  await click('Prompts');
  const choices=label('Project prompts') as unknown as HTMLSelectElement;
  await change('Project prompts',choices.options[1].value);
  check(label('New prompt').value==='มองประตู','Extracted prompt unavailable');
  await click('Add prompt');
  await change('Prompt text', 'เดินออก');
  await click('Save revision');
  await click('Versions');
  await click('Save Bundle version');
  await until(() => pane().innerText.includes('Version 1'), 'No saved version');
  await click('Audio');
  await change('Audio department', 'SFX');
  await change('Choose audio', 'fx');
  await click('Add sound');
  await click('‹ Lanes');
  await click('Bounce to Bundle');
  await until(() => pane().innerText.includes('frozen local guide'), 'Missing dialogue guide');
  noOverflow();
  await click('To Shooting ↗');
  await until(() => get('session-shooting'), 'Shooting not bound');
  await until(() => host.innerText.includes('bounce'), 'WAV not visible in Shooting');
  await click('Project ('+data.assets.length+')');
  await click('Preview still');
  check(label('Original prompt')?.value==='มองประตู','Shooting preview lost original prompt');
  await click('Back to timeline');
  const countRefs=()=>host.querySelectorAll('[data-testid="reference-lane"]').length;
  const beforeRefs=countRefs();
  await click('+ Reference track');
  await until(()=>countRefs()===beforeRefs+1,'Shot draft did not add a track');
  await click('Undo');
  await until(()=>countRefs()===beforeRefs,'Shot draft reference undo failed');
  await click('Redo');
  await until(()=>countRefs()===beforeRefs+1,'Shot draft reference redo failed');
  await click('Undo');
  await click('Rename still');
  const rename=get('ref-track-rename-input') as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(rename,'Edited reference');
  rename.dispatchEvent(new Event('input',{bubbles:true}));
  await wait();
  rename.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  await until(()=>host.innerText.includes('Edited reference'),'Track edit failed');
  check(!calls, 'Unexpected automatic generation');
  await until(
    () => get('shooting-generate-btn') && !get('shooting-generate-btn').matches(':disabled'),
    'Cannot make a new take',
  );
  get('shooting-generate-btn').click();
  await until(() => calls === 1, 'Mock take missing');
  await until(() => host.innerText.includes('In Timeline · V2'), 'Generated take not placed on a new video layer');
  await click('Back to Bundle');
  await click('Save project');
  await until(() => data.studio.sequence.clips[0].bundle?.draft.media.some((m) => m.range), 'Draft not persisted');
  const q = data.studio.sequence;
  check(q.clips[0].bundle.draft.shootingDraft?.plan.tracks.some(t=>t.label==='Edited reference'),'Shooting edits not saved');
  check(data.studio.promptAssets?.[0].revisions[0].text==='มองประตู','Original prompt mutated by shot edits');
  check(q.session.beats.length === 1 && q.session.voices.length === 1, 'Scene state missing');
  check(q.audio[0].offset === 0.5 && q.audio[0].cue.text === 'พรุ่งนี้', 'Cue state lost');
  check(q.clips[0].bundle.draft.prompts[0].revisions.length === 2, 'Prompt history lost');
  check(q.clips[0].bundle.draft.muteOriginal, 'Original audio toggle lost');
  const resolved = compSequence(q);
  check(
    resolved.audio.map((a) => a.assetId).join(',') === 'A,word,A,fx',
    'Comp or guide routing incorrect ' + resolved.audio.map((a) => a.assetId),
  );
  const oldClip = get('timeline-clip');
  render();
  await until(() => get('timeline-clip') && !oldClip.isConnected, 'Failed to reload');
  get('timeline-clip').click();
  await click('Bundle');
  await click('Prompts');
  check(label('Prompt text')?.value === 'เดินออก', 'Wrong prompt after reopening');
  await click('To Shooting ↗');
  await until(()=>button('Rename Edited reference'),'Reopening lost the edited reference');
  await click('Back to Bundle');
  await click('Audio');
  pane().querySelector('summary').click();
  await click('Unpack sound');
  await until(() => !pane().innerText.includes('Unpack sound'), 'Unpack failed');
  await click('Undo');
  await until(() => pane()?.textContent.includes('Unpack sound'), 'Undo failed');
  await click('Redo');
  await until(() => !pane().textContent.includes('Unpack sound'), 'Redo failed');
  await click('Save project');
  check(calls === 1 && data.studio.sequence.clips.length === 2, 'Extra submission or timeline insertion');
  check(
    data.studio.shootingTakes.snapshots[0].bundle.session.draft.audio[0].assetId === 'fx',
    'Unpack changed frozen take',
  );
  await click('Script');
  await click('Manual');
  await change('Manual script', 'มายา | กลับมาหรือยัง | มองออกไปนอกหน้าต่าง');
  await click('Inspect script');
  noOverflow();
  await click('Accept script revision');
  await until(() => label('Script shot'), 'Missing script');
  get('sound-studio').querySelector('summary').click();
  await until(() => label('Mac voice')?.value === 'Kanya', 'Missing Thai voice');
  check(label('Sound script').value === 'กลับมาหรือยัง', 'Script line not passed to sound');
  await click('Review sound request');
  noOverflow();
  await click('Make guide');
  await until(() => guides === 1, 'No saved guide');
  const prefix = (s: string) => [...pane().querySelectorAll('button')].find((b) => b.textContent.startsWith(s));
  await until(() => prefix('Add as guide'), 'No guide returned');
  prefix('Add as guide').click();
  await wait();
  await click('Save project');
  await until(
    () => data.studio.sequence.audio.some((a) => a.cue?.guide && a.assetId.startsWith('sound_')),
    'Guide was not placed',
  );
  check(
    !compSequence(data.studio.sequence).audio.some((a) => a.assetId.startsWith('sound_')),
    'Guide leaked to final',
  );
  await change('Script shot in', '12');
  await change('Script shot out', '16');
  await click('Create Beat at range');
  await change('Storyboard or video', 'camera');
  await click('Place new Bundle');
  await until(() => pane().innerText.includes('Current'), 'No linked Bundle');
  await click('Save project');
  await until(() => data.studio.sequence.clips.length === 3, 'Storyboard not saved');
  await click('Close session inspector');
  (host.querySelectorAll('[data-testid=timeline-clip]')[1] as HTMLElement).click();
  await click('Bundle');
  await click('Continue Shot / Fit the Gap');
  await until(() => button('Fit the Gap')?.ariaPressed === 'true', 'No open gap');
  await change('Next shot direction', 'Bridge the two looks');
  await click('Review frames & prompt');
  await until(() => button('Generate shot'), 'Frame previews missing');
  check(
    frames.join(',') === 'last,first' && !bridges && button('Generate shot').disabled,
    'Unconfirmed provider or wrong edges',
  );
  noOverflow();
  await click('Allow frames and charges');
  await click('Generate shot');
  await until(() => bridges === 1, 'Missing bridge job');
  await until(() => data.studio.sequence.clips.length === 4, 'Bridge not placed automatically after remount');
  check(!data.studio.pendingGapFills?.length,'Placed bridge still queued');
  check(
    data.studio.sequence.clips[3].offset === 12 && data.studio.sequence.clips[2].bundle.draft.muteOriginal,
    'Bridge changed neighboring shot',
  );
  const oldScript=get('open-script');
  data.studio = emptyStudio();
  render();
  await until(() => get('open-script') && get('open-script')!==oldScript && !pane(), 'Fresh project unavailable');
  await click('Script');
  const loadPackage = async () => {
    const t = new DataTransfer();
    t.items.add(new File([JSON.stringify(example)], 'test.json', { type: 'application/json' }));
    const f = label('Production package file');
    f.files = t.files;
    f.dispatchEvent(new Event('change', { bubbles: true }));
    await wait();
  };
  await loadPackage();
  await until(() => get('package-preview')?.innerText.includes('2 scenes'), 'Package preview missing');
  noOverflow();
  await click('Accept script revision');
  await change('Relink ' + example.assets[0].name, 'A');
  await click('Save project');
  await until(() => data.studio.sequence.session?.script?.links[0]?.assetId === 'A', 'No relink');
  await loadPackage();
  await until(
    () => get('package-preview')?.textContent.includes('Already imported'),
    'Repeated package duplicated',
  );
  check(calls === 1 && guides === 1 && bridges === 1, 'Unexpected submissions');
  await change('Relink ' + example.assets[0].name, 'B');
  data.studio = structuredClone(data.studio);
  data.studio.sequence.session.context.lighting = 'second editor';
  data.revision++;
  await click('Save project');
  await until(() => host.innerText.includes('saved scene changed'), 'Conflicting server edit was not detected');
  check(
    data.studio.sequence.session.script.links[0]?.assetId === 'A' &&
      data.studio.sequence.session.context.lighting === 'second editor',
    'Conflicting server edit was overwritten',
  );
  await click('Story');
  await until(() => get('story-assembly'), 'Story Assembly panel did not open from main editor');
  check(pane().querySelectorAll('input[type=checkbox]').length === 0, 'Small square checkbox forbidden in StoryAssembly');
  noOverflow();
  await click('Delivery');
  await until(() => get('post-delivery-panel'), 'Post Delivery panel did not open from main editor');
  check(
    pane().innerText.includes('DX (Dialogue)') &&
      pane().innerText.includes('FX (Foley/SFX)') &&
      pane().innerText.includes('MX (Music)'),
    'Post Delivery stem routing missing',
  );
  check(pane().querySelectorAll('input[type=checkbox]').length === 0, 'Small square checkbox forbidden in PostDeliveryPanel');
  noOverflow();
  phase='nested story navigation';
  (window as any).__MEDIAKIE_DESKTOP__=true;
  const nested=emptyStudio();
  nested.activeSequence={id:'story_test',name:'Test Story'};
  nested.savedSequences=[{id:'scene_test',name:'Child',sequence:{
    ...emptyStudio().sequence,clips:[{id:'shot_test',assetId:'camera',start:0,end:4,volume:1,muted:true}]
  }}];
  data.studio=placeCompound(nested,{parentSequenceId:'story_test',childSequenceId:'scene_test',offsetFrames:0}).studio;
  data.revision++;
  render();
  await until(()=>get('timeline-compound'),'Missing nested placement');
  check(!button('Play timeline')?.disabled && Number(label('Timeline playhead').max)===4,'Story playback unavailable');
  await until(()=>get('direct-player'),'No active compound player');
  await click('Play timeline');
  await until(()=>Number(label('Timeline playhead').value)>.08 && !!get('direct-monitor'),'Compound did not play');
  await click('Pause timeline');
  await change('Timeline playhead','2');
  await until(()=>Math.abs((get('direct-player') as HTMLVideoElement)?.currentTime-2)<.02,'Compound scrub did not seek child');
  await click('Story');
  await click('Open Shot Bundle');
  await until(()=>button('Make Bundle'),'Did not select the shot after switching sequences');
  await click('Story');
  await click('Back up');
  await until(()=>get('timeline-compound') && Number(label('Timeline playhead').value)===2,'Return lost story position');
  await until(()=>data.studio.activeSequence?.id==='story_test' && data.studio.story?.breadcrumb?.length===1,'Story navigation not saved');
  render();
  await until(()=>get('timeline-compound'),'Story lost on reload');
  phase='Fit the Gap monitor';
  data.studio=emptyStudio();
  data.assets.find(a=>a.id==='camera').generationPrompt={original:'Follow the camera'};
  data.studio.activeSequence={id:'gap_test',name:'Gap'};
  data.studio.sequence.clips=[
    {id:'left',assetId:'camera',start:1,end:4,volume:1,muted:true},
    {id:'right',assetId:'camera',start:1,end:3,offset:5,volume:1,muted:true},
  ];
  data.revision++;
  render();
  await until(()=>get('timeline-gap')&&get('direct-monitor'),'Missing gap in Editing');
  const visibleVideo=()=>host.querySelector<HTMLVideoElement>('video[data-testid="direct-player"][style*="visibility: visible"]');
  get('timeline-gap')!.click();
  await until(()=>Math.abs((visibleVideo()?.currentTime??0)-(4-1/data.studio.sequence.fps))<.01,'Missing outgoing frame');
  await until(()=>button('Inspect Start frame')&&button('Inspect End frame'),'Missing edited gap previews');
  await click('Inspect Start frame');
  await until(()=>host.querySelector('dialog[open] img'),'Missing full size gap preview');
  host.querySelector<HTMLDialogElement>('dialog[open]').close();
  check(Number(label('Timeline playhead').value)===3,'Gap start moved');
  check(button('Fill Gap with AI')&&button('Close Gap (Ripple)'),'Gap actions hidden behind outgoing frame');
  await change('Timeline playhead','4');
  await until(()=>!visibleVideo(),'Held frame extended into the gap');
  await change('Timeline playhead','5');
  await until(()=>Math.abs((visibleVideo()?.currentTime??0)-1)<.01,'Missing incoming frame');
  get('timeline-clip').click();
  await until(()=>label('Original prompt')?.value==='Follow the camera','Gap did not switch to clip prompt');
  const zoomed=(v:string)=>get('timeline-scrub-preview')?.querySelector('video')?.style.transform.includes(v);
  label('Clip scale value').focus();
  await change('Clip scale value','120');
  await until(()=>zoomed('1.2'),'No live numeric zoom');
  label('Clip scale value').blur();
  await until(()=>data.studio.sequence.clips[0].scale===1.2,'Numeric scale did not save');
  const slider=label('Clip scale');
  slider.setPointerCapture=()=>{};
  slider.dispatchEvent(new PointerEvent('pointerdown',{pointerId:10,bubbles:true}));
  await change('Clip scale','1.4');
  await until(()=>zoomed('1.4'),'No live slider zoom');
  check(data.studio.sequence.clips[0].scale===1.2,'Slider committed before release');
  slider.dispatchEvent(new PointerEvent('pointerup',{pointerId:10,bubbles:true}));
  await until(()=>data.studio.sequence.clips[0].scale===1.4,'Slider did not save');
  phase='Match both cuts';
  delete data.studio.sequence.clips[1].offset;
  data.studio.sequence.clips.splice(1,0,{id:'bridge',assetId:'camera',start:0,end:2,volume:1,muted:true});
  data.revision++;
  render();
  await until(()=>host.querySelectorAll('[data-testid=timeline-clip]').length===3,'Missing bridge');
  host.querySelectorAll<HTMLElement>('[data-testid=timeline-clip]')[1].click();
  await click('Match both cuts');
  await until(()=>button('B · Matched'),'Missing staged correction');
  check(!data.studio.sequence.clips[1].keyframes,'Match applied before confirmation');
  await click('B · Matched');
  await click('A · Original');
  await click('B · Matched');
  await click('Accept match');
  await until(()=>data.studio.sequence.clips[1].keyframes?.[1]?.scale===1.1,'Missing match keyframes');
  check(data.studio.sequence.clips[0].scale===1.4&&!data.studio.sequence.clips[2].scale,'Match changed neighbors');
  for(const [i,name] of ['Prev tail','Start','End','Next head'].entries()){
    await click('Compare '+name);
    const t=(i<2?3:5)-(i%2?0:1/data.studio.sequence.fps);
    check(Math.abs(Number(label('Timeline playhead').value)-t)<.001,'Wrong seam time '+name);
  }
  phase='Independent keyframes';
  host.querySelectorAll<HTMLElement>('[data-testid=timeline-clip]')[0].click();
  await change('Timeline playhead','0');
  await click('Toggle Scale keyframe');
  await click('Toggle Volume keyframe');
  await change('Timeline playhead','2');
  await change('Clip scale','1.8');
  await change('Clip volume','0.2');
  await change('Timeline playhead','1');
  await until(()=>label('Clip scale value')?.value==='160'&&label('Clip volume value')?.value==='60','Incorrect midpoint');
  await click('Toggle Position X keyframe');
  await change('Position X','-12');
  await click('Next Scale keyframe');
  await until(()=>Number(label('Timeline playhead').value)===2,'Wrong next scale key');
  await change('Clip scale','2');
  await click('Previous Position X keyframe');
  await until(()=>label('Clip scale value')?.value==='170'&&label('Position X').value==='-12','Pan pinned zoom');
  await until(()=>data.studio.sequence.clips[0].volumeKeys?.length===2,'Audio keys not saved');
  await click('Toggle Position X keyframe');
  await until(()=>data.studio.sequence.clips[0].keyframes?.length===2,'Removing X lost scale keys');
  phase='Keep Gap when dragging V1 to V2';
  await click('Add video track');
  await until(()=>get('track-header-V3'),'V3 not added');
  await click('Keep Gap');
  const middle=()=>host.querySelector<HTMLElement>('[data-testid=timeline-clip][data-clip-id=bridge]');
  const drag=middle();
  drag.setPointerCapture=drag.releasePointerCapture=()=>{};
  drag.hasPointerCapture=()=>true;
  const movePointer=async(type:string,el:HTMLElement)=>{
    const r=el.getBoundingClientRect();
    drag.dispatchEvent(new PointerEvent(type,{pointerId:31,bubbles:true,clientX:200,clientY:r.top+r.height/2}));
    await wait();
  };
  const v2=host.querySelector<HTMLElement>('[data-video-track-key=V2]');
  await movePointer('pointerdown',drag);
  await movePointer('pointermove',v2);
  check(drag.style.transform.includes('translateY'),'Dragged clip did not follow pointer vertically');
  await movePointer('pointerup',v2);
  await until(()=>get('timeline-gap')&&data.studio.sequence.clips[1].offset===5,'V2 drag moved the next clip');
  const tilesOn=(lane:string)=>Array.from(host.querySelectorAll<HTMLElement>(
    '[data-video-track-key="'+lane+'"] [data-testid="timeline-filmstrip"] [data-frame-time]'));
  const loaded=(lane:string)=>tilesOn(lane).some(tile=>{
    const image=tile.querySelector('img');
    return image?.naturalWidth>0&&image.getBoundingClientRect().height>0;
  });
  await until(()=>loaded('V2'),'Missing decoded V2 strip after drag');
  const first=tilesOn('V2')[0];
  check(Number(first.dataset.frameTime)===3&&Number(first.dataset.sourceTime)===0,'V2 used the wrong time after moving');
  first.click();
  await until(()=>Number(label('Timeline playhead').value)===3,'Click on V2 frame did not seek');
  const toggleVideo=()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'v',code:'KeyV',bubbles:true,cancelable:true}));
  get('timeline-overlay-clip').click();
  await wait();
  toggleVideo();
  await until(()=>get('timeline-overlay-clip').dataset.disabled==='true'&&data.studio.sequence.overlays[0].disabled,'V did not disable V2');
  toggleVideo();
  await until(()=>get('timeline-overlay-clip').dataset.disabled==='false'&&!data.studio.sequence.overlays[0].disabled,'V did not restore V2');
  await click('Undo');
  await click('Undo');
  await click('Undo');
  await until(()=>middle()&&!get('timeline-gap'),'Undo did not restore V1');
  middle().click();
  await click('Lift & Fit Gap');
  await until(()=>get('timeline-gap')&&button('Inspect Start frame')&&button('Inspect End frame'),'Lift failed to open gap frames');
  await until(()=>data.studio.sequence.overlays?.some(o=>o.id==='bridge'&&o.offset===3&&o.track===-1&&o.disabled&&o.keyframes.length===2),'Missing parked clip');
  check(data.studio.sequence.clips[1].offset===5&&Number(label('Timeline playhead').value)===3,'Wrong refit range');
  await until(()=>loaded('B1'),'Disabled B1 clip lost its thumbnails');
  phase='Video track thumbnails';
  data.studio.sequence.overlays=[
    {id:'v2',assetId:'camera',start:1,end:4,speed:1.5,offset:0,track:0,opacity:1,volume:1},
    {id:'v3',assetId:'still',start:0,end:2,offset:0,track:1,opacity:1,volume:1},
    {id:'b2',assetId:'camera',start:2,end:4,offset:0,track:-2,opacity:1,volume:1}
  ];
  data.revision++;
  render();
  await until(()=>loaded('V2')&&loaded('V3')&&loaded('B2')&&tilesOn('V2').length>1,'Missing stacked filmstrip');
  const [head,next]=tilesOn('V2');
  check(Number(head.dataset.sourceTime)===1&&Math.abs(Number(next.dataset.sourceTime)-1-Number(next.dataset.frameTime)*1.5)<1e-6,'V2 lost trim or speed');
  check(tilesOn('V3')[0].dataset.frameAsset==='still'&&Number(tilesOn('B2')[0].dataset.sourceTime)===2,'Overlapping tracks shared a source');
  phase='Library drop directly onto V1 gap';
  const dropData=new DataTransfer();
  dropData.setData('application/x-mediakie-asset','camera');
  const gapBox=get('timeline-gap').getBoundingClientRect();
  get('timeline-gap').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dropData,clientX:gapBox.left+gapBox.width/2}));
  await until(()=>!get('timeline-gap')&&data.studio.sequence.clips.length===3,'Library drop missed V1 gap');
  check(data.studio.sequence.clips[1].offset===3&&data.studio.sequence.clips[2].offset===5,'Library drop shifted next clip');
  root.unmount();
}
void run().then(
  () => (document.body.textContent = 'SESSION_UI_PASS'),
  (e) =>
    (document.body.textContent =
      'SESSION_UI_FAIL ' + phase + ' ' + String(e.stack) + ' ' + pane()?.innerText?.slice(0, 450)),
);
