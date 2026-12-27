import React from 'react';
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
data.studio.sequence.clips = [{ id: 'scene-shot', assetId: 'camera', start: 0, end: 4, volume: 1 }];
for (const a of data.assets) {
  if (a.kind === 'video') a.url = SEQUENCE_PREVIEW_URL;
  else if (a.kind === 'image')
    a.url =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="teal"/></svg>';
}
let key = 0,
  error = '',
  monitors: string[] = [],
  calls = 0,
  phase = 'init';
window.addEventListener('error', (e) => (error = e.message));
window.addEventListener('unhandledrejection', (e) => (error = String(e.reason)));
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith('/production')) return Response.json(data);
  if (String(url).endsWith('/studio')) {
    const payload = JSON.parse(String(init.body));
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
    const a = media('bounce', 'audio', ((init.body as Blob).size - 44) / 192000);
    data.assets.unshift(a);
    data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
const wait = (ms = 40) => new Promise((r) => setTimeout(r, ms));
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
        projectId="session-ui"
        logs={logs}
        onGenerate={async (prompt, _, __, params) => {
          const id = params.__layerRequestId;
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
  get('bundle-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  await until(() => label('Role of still'), 'Drop failed');
  await change('Role of still', 'Guide');
  await change('Bundle asset', 'angle');
  await click('Add picture take');
  await click('Original audio');
  await click('Prompts');
  await change('New prompt', 'มองประตู');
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
  check(!calls, 'Unexpected automatic generation');
  await until(
    () => get('shooting-generate-btn') && !get('shooting-generate-btn').matches(':disabled'),
    'Cannot make a new take',
  );
  get('shooting-generate-btn').click();
  await until(() => calls === 1, 'Mock take missing');
  await until(() => host.innerText.includes('In stack'), 'Generated take did not join existing shot');
  await click('Back to Bundle');
  await click('Save project');
  await until(() => data.studio.sequence.clips[0].bundle?.draft.media.some((m) => m.range), 'Draft not persisted');
  const q = data.studio.sequence;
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
  root.unmount();
}
void run().then(
  () => (document.body.textContent = 'SESSION_UI_PASS'),
  (e) =>
    (document.body.textContent =
      'SESSION_UI_FAIL ' + phase + ' ' + String(e.stack) + ' ' + pane()?.innerText?.slice(0, 450)),
);
