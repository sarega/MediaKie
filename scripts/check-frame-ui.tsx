import React from 'react';
import { createRoot } from 'react-dom/client';
import { SequenceEditor } from '../src/components/SequenceEditor';
import { AssetPreviewModal } from '../src/components/AssetPreviewModal';
import { emptyStudio, type ProductionAsset, type ProductionStudio } from '../src/models/assets';
import { sequenceLayout } from '../src/models/sequence';
import { validateStudio } from '../src/models/production';
import { sequencePreviewProtocol } from '../src/models/sequencePreview';
import { media } from './production-session-fixture';

declare const SEQUENCE_PREVIEW_URL: string;
const host = document.createElement('div');
host.className = 'flex flex-col bg-neutral-950 text-white';
host.style.height = '96vh';
document.body.replaceChildren(host);
const root = createRoot(host);
const canvas = document.createElement('canvas');
canvas.width = 160;
canvas.height = 90;
const ctx = canvas.getContext('2d')!;
function photo(color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 160, 90);
  return canvas.toDataURL();
}
const still = { ...media('Door', 'image'), url: photo('#6e8597') };
const source = { ...media('Lounge', 'video', 5), url: SEQUENCE_PREVIEW_URL };
let assets = [source, still, media('VO', 'audio', 5)];
let studio: ProductionStudio = {
  ...emptyStudio(),
  brief: 'Coming home after a long journey',
  look: 'dusk',
  sequence: {
    ...emptyStudio().sequence,
    resolution: '1080p',
    clips: [
      { id: 'one', assetId: 'Lounge', start: 1, end: 4, scale: 1.2, volume: 1 },
      { id: 'two', assetId: 'Door', start: 0, end: 4, offset: 5, volume: 1 },
    ],
    audio: [{ id: 'sync', assetId: 'VO', start: 0, end: 3, offset: 0, muted: false, volume: 1 }],
    markers: [{ id: 'end', time: 3, label: 'Cut' }],
    audioTrackCount: 6,
  },
};
let logs: any[] = [],
  failure = '',
  revision = 0;
const requests: any[] = [],
  frames: any[] = [],
  saves: Blob[] = [],
  generation: { prompt: string; params: Record<string, any> }[] = [];
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
window.addEventListener('error', (e) => {
  failure = e.error?.stack || e.message;
});
window.addEventListener('unhandledrejection', (e) => {
  failure = String(e.reason);
});
globalThis.fetch = async (url, init) => {
  const path = String(url);
  if (path.endsWith('/prompt-enhancer/config'))
    return Response.json({
      engine: 'kie-gemini',
      kieGeminiModel: 'gemini-test',
      kieDeepseekModel: 'deepseek-test',
      localModel: 'local-test',
    });
  if (path.endsWith('/prompt-enhancer/frame')) {
    requests.push(JSON.parse(String(init.body)));
    return Response.json({ ok: true, prompt: 'The man opens the door at dusk.', model: 'Mock vision' });
  }
  if (path.endsWith('/gap-frame')) {
    const frame = JSON.parse(String(init.body));
    frames.push(frame);
    photo(frame.time > 2 ? '#aa344a' : '#4f9181');
    return new Response(await new Promise<Blob>((resolve) => canvas.toBlob(resolve)), {
      headers: { 'Content-Type': 'image/png' },
    });
  }
  if (path.endsWith('/generation-reference')) {
    saves.push(init.body as Blob);
    return Response.json({ url: '/projects/test/edge-' + saves.length + '.png' });
  }
  if (path.endsWith('/preview-capabilities')) return Response.json({ previewProtocol: sequencePreviewProtocol });
  if (path.endsWith('/production')) return Response.json({ schemaVersion: 1, revision, studio, assets });
  if (path.endsWith('/api/shared-library')) return Response.json({ assets: [], warnings: [] });
  return new Response(null, { status: 404 });
};
const get = (s: string, parent: ParentNode = document) => parent.querySelector<HTMLElement>(s);
const test = (id: string) => get('[data-testid="' + id + '"]');
const input = (name: string) => get('[aria-label="' + name + '"]') as HTMLInputElement;
const btn = (name: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll('button')].find(
    (b) => !b.disabled && (b.getAttribute('aria-label') === name || b.textContent.trim() === name),
  );
function check(ok: unknown, msg: string) {
  if (!ok) throw Error(msg);
}
async function until(f: () => unknown, msg: string) {
  for (let i = 0; i < 150; i++) {
    if (failure) throw Error(failure);
    if (f()) return;
    await tick(20);
  }
  throw Error(msg + ' · ' + document.body.innerText.slice(-710));
}
async function click(label: string, scope: ParentNode = document) {
  await until(() => btn(label, scope), label);
  btn(label, scope).click();
  await tick(25);
}
async function set(label: string, value: string) {
  const field = input(label);
  check(field, 'Missing input ' + label);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
  field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  await tick(25);
}
const draw = () =>
  root.render(
    <SequenceEditor
      projectId="test"
      studio={studio}
      assets={assets}
      sequence={studio.sequence}
      logs={logs}
      revision={revision}
      shortcutsActive
      onChange={(sequence) => {
        studio = { ...studio, sequence };
        draw();
      }}
      onChangeStudio={(value) => {
        studio = value;
        draw();
      }}
      onGenerate={async (prompt, _i, _v, params) => {
        generation.push({ prompt, params });
        logs = [...logs, { id: params.__layerRequestId, status: 'generating', prompt }];
        draw();
      }}
    />,
  );
const complete = async (asset: ProductionAsset) => {
  const id = generation.at(-1).params.__layerRequestId;
  assets = [...assets, { ...asset, source: 'generated', generationLogId: id }];
  revision++;
  logs = logs.map((l) => (l.id === id ? { ...l, status: 'success', mediaUrl: asset.url } : l));
  draw();
  await tick(60);
};
async function dragCheck() {
  for (const label of ['Previous marker', 'Add marker', 'Next marker']) {
    const b = input(label);
    check(b && !b.textContent.trim() && b.title && b.querySelector('svg'), 'Marker label/icon ' + label);
  }
  await set('Timeline zoom', '100');
  const canvas = test('timeline-canvas'),
    track = canvas.parentElement,
    ruler = test('timeline-ruler');
  const pin = test('timeline-playhead-handle'),
    stem = test('timeline-playhead-line');
  const zoom = parseFloat(input('Timeline zoom').getAttribute('aria-valuetext'));
  check(zoom >= 1000 && track.scrollWidth > track.clientWidth * 3, 'Need scrollable timeline');
  const mid = (e: HTMLElement) => {
    const r = e.getBoundingClientRect();
    return r.x + r.width / 2;
  };
  const pointer = (el: HTMLElement, type: string, x: number) => {
    el.setPointerCapture = () => {};
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 27,
        button: 0,
        clientX: x,
        buttons: type === 'pointerup' ? 0 : 1,
      }),
    );
  };
  for (const [index, target] of [pin, stem, pin].entries()) {
    track.scrollLeft = [3120, track.scrollWidth, 0][index];
    test('timeline-track-viewport').scrollTop = index % 2 ? 110 : 0;
    await tick(55);
    const x = track.getBoundingClientRect().left;
    pointer(target, 'pointerdown', x + 190);
    for (const delta of [480, 285, 135, 331]) {
      pointer(target, 'pointermove', x + delta);
      await tick(40);
      const expected = canvas.getBoundingClientRect().x + Number(input('Timeline playhead').value) * zoom;
      check(Math.abs(mid(pin) - mid(stem)) < 0.1, 'Separated head and line');
      check(
        Math.abs(ruler.getBoundingClientRect().x - canvas.getBoundingClientRect().x) < 1,
        'Ruler scroll drift',
      );
      check(Math.abs(mid(pin) - expected) < 1, 'Playhead and content drift ' + mid(pin) + ' vs ' + expected);
    }
    pointer(target, 'pointerup', x + 331);
    await tick(30);
  }
  await set('Timeline playhead', '0');
  await set('Timeline zoom', '35');
}
async function run() {
  localStorage.removeItem('mediakie:ai-gen-resolution');
  draw();
  await until(() => test('timeline-clip'), 'Editor startup');
  await dragCheck();
  test('timeline-clip').click();
  await until(() => test('frame-to-prompt'), 'Details action');
  await set('Timeline playhead', '0.5');
  await click('Frame to Prompt');
  await until(() => get('dialog img[alt="Frame for analysis"]'), 'Frame snapshot');
  check(!requests.length && !generation.length, 'Automatic paid action');
  check(
    frames.at(-1).scale === 1.2 && frames.at(-1).time === 1.5,
    'Wrong edited playhead frame ' + JSON.stringify(frames.at(-1)),
  );
  check(input('Vision model').value === 'kie-gemini', 'Ignored Settings');
  await set('Shot direction', 'before');
  await set('Director’s notes', 'เปิดประตูก่อนเข้าบ้าน');
  await click('Analyze frame');
  check(
    requests[0].direction === 'เปิดประตูก่อนเข้าบ้าน' &&
      requests[0].context.includes('Coming home') &&
      requests[0].context.includes('Next shot'),
    'Direction/context missing',
  );
  check(requests[0].image.startsWith('data:image/jpeg;base64,'), 'Missing JPEG');
  await set('Editable frame prompt', 'The man opens the front door.');
  await click('Save prompt');
  check(studio.promptAssets?.length === 1, 'Prompt shelf missing');
  await click('Use in AI Gen');
  await until(() => test('adjacent-shot') && get('img[alt="Anchor frame"]'), 'Before mode from Details');
  check(input('Earlier image prompt').value === 'The man opens the front door.', 'Lost edited draft');
  check(frames.at(-1).time === 1 && frames.at(-1).scale === 1.2, 'Anchor must be first edited frame');
  await set('Resolution', '480p');
  check(studio.sequence.resolution === '1080p', 'Project resolution changed');
  test('generate-earlier-image').click();
  await until(() => generation.length === 1, 'Earlier image submission');
  const img = generation[0].params;
  check(
    img.__referenceFrameKey === 'image_input' &&
      img.image_input?.[0] === '/projects/test/edge-1.png' &&
      img.__studioModel.includes('nano-banana-2-1'),
    'Incorrect still reference ' + JSON.stringify(img),
  );
  check(!test('timeline-gen-placeholder'), 'Preview job created a timeline placeholder');
  const opening = { ...media('Opening', 'image'), url: photo('#3270aa') };
  await complete(opening);
  await click('Use as first frame');
  check(
    studio.sequence.clips.length === 2 && studio.sequence.audio[0].offset === 0,
    'Auto-inserted earlier still',
  );
  await set('Timeline generation prompt', 'Walk into the room.');
  test('timeline-gen-submit').click();
  await until(() => generation.length === 2, 'Before video submission');
  const inputVideo = generation[1].params;
  check(
    inputVideo.first_frame_url === opening.url &&
      inputVideo.last_frame_url === '/projects/test/edge-2.png' &&
      inputVideo.__gapFrameKeys?.length === 2,
    'Frame order or keys changed',
  );
  check(
    inputVideo.resolution === '480p' && generation[1].prompt.includes('Walk into the room.'),
    'Wrong video resolution or prompt',
  );
  check(
    saves.every((s) => s.type === 'image/png' && s.size > 50),
    'Missing PNG',
  );
  await complete(media('Earlier result', 'video', 5));
  check(
    studio.sequence.clips.length === 2 && studio.sequence.audio[0].offset === 0,
    'Auto-inserted earlier movie',
  );
  const card = test('timeline-gen-job-card');
  await click('Preview', card);
  const modal = get('[aria-label="Asset details"]');
  check(modal?.textContent.includes('Earlier result'), 'Cannot review before insertion');
  await click('Insert Before', modal);
  await until(() => studio.sequence.clips.length === 3, 'No Insert Before');
  check(
    studio.sequence.audio[0].offset === 5 && sequenceLayout(studio.sequence.clips, 24)[1].offset === 5,
    'A/V insertion mismatch',
  );
  validateStudio(studio, assets);
  await click('Undo');
  check(studio.sequence.clips.length === 2 && studio.sequence.audio[0].offset === 0, 'A/V undo incomplete');

  await click('Toggle AI Generate panel');
  await until(() => input('Resolution'), 'Reopened resolution');
  check(input('Resolution').value === '480p', 'Preferred resolution lost on reopen');
  check(btn('Insert Before', test('timeline-gen-job-card')), 'Undo must offer insertion again');
  const original = studio;
  studio = {
    ...studio,
    sequence: {
      ...studio.sequence,
      clips: studio.sequence.clips.map((c) => (c.id === 'one' ? { ...c, start: 1.5 } : c)),
    },
  };
  draw();
  await tick(50);
  check(
    !btn('Insert Before', test('timeline-gen-job-card')) &&
      test('timeline-gen-job-card').textContent.includes('changed'),
    'Outdated anchor was accepted',
  );
  studio = original;
  draw();
  await tick(50);
  await click('Fill Gap');
  check(input('Resolution').value === '480p', 'Preferred resolution lost in Fill Gap');
  await click('Ref Img');
  check(input('Resolution').value !== '480p', 'Allowed unsupported resolution');
  const model = input('AI generation model') as unknown as HTMLSelectElement;
  const happy = [...model.options].find((o) => /HappyWan/i.test(o.text));
  if (happy) {
    await set('AI generation model', happy.value);
    check(input('Resolution').value.toLowerCase() === '480p', 'Uppercase 480P not applied');
  }
  await click('After');
  await set('Anchor shot', 'one');
  await until(() => get('img[alt="Anchor frame"]'), 'After anchor');
  check(Math.abs(frames.at(-1).time - (4 - 1 / 24)) < 0.0001, 'Wrong last frame');
  await click('Frame to Prompt', test('timeline-ai-gen-panel'));
  await until(() => btn('Analyze frame'), 'After analysis availability');
  await click('Include story and timeline');
  await set('Vision model', 'local');
  await click('Analyze frame');
  check(
    requests[1].intent === 'after' && !requests[1].context && requests[1].engine === 'local',
    'Context opt out or local selection ignored',
  );
  await click('Use prompt');
  test('timeline-gen-submit').click();
  await until(() => generation.length === 3, 'After video submission');
  const after = generation[2].params;
  check(
    after.__referenceFrameKey === 'first_frame_url' &&
      after.first_frame_url === '/projects/test/edge-3.png' &&
      !after.last_frame_url &&
      after.resolution.toLowerCase() === '480p',
    'After sent stale media or resolution ' + JSON.stringify(after),
  );
  await complete(media('After result', 'video', 4));
  check(studio.sequence.clips.length === 2, 'After auto insert');
  await click('Insert After', test('timeline-gen-job-card'));
  check(sequenceLayout(studio.sequence.clips, 24)[2].offset === 7, 'After failed to use existing gap');
  await click('Undo');
  await click('Preview Lounge');
  const vid = get('[data-testid="library-source-preview"] video') as HTMLVideoElement;
  vid.currentTime = 0.75;
  await until(() => vid.readyState >= 2 && !vid.seeking, 'Library movie');
  await click('Frame to Prompt', get('[aria-label="Source details"]'));
  await until(() => btn('Analyze frame'), 'Library video analysis');
  await click('Analyze frame');
  check(requests[2].intent === 'describe' && vid.paused, 'Video must pause');
  await click('Close Frame to Prompt');
  await click('Insert Before', get('[aria-label="Source details"]'));
  check(studio.sequence.clips.length === 3, 'Library Insert Before unavailable');

  root.render(<AssetPreviewModal asset={still} projectId="test" onClose={() => {}} />);
  await click('Image to Prompt');
  await until(() => btn('Analyze frame'), 'Library image analysis');
  await click('Analyze frame');
  check(requests[3].image.startsWith('data:image/jpeg;base64,'), 'Image not normalized');
  check(generation.length === 3, 'Unexpected generation request');
  root.unmount();
}
run()
  .then(() => {
    document.body.innerText = 'FRAME_UI_PASS';
  })
  .catch((e) => {
    document.body.innerText = 'FRAME_UI_FAIL ' + e.stack;
  });
