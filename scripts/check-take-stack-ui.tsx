import React from 'react';
import { createRoot } from 'react-dom/client';
import { ProductionStudio } from '../src/components/ProductionStudio';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';
import { emptyPlan } from '../src/models/shooting';
import { validateStudio } from '../src/models/production';
import { activeComp } from '../src/models/takeStack';
import type { GenerationLog } from '../src/types';

declare const SEQUENCE_PREVIEW_URL: string;
const host = document.createElement('div');
host.style.height = '95vh';
document.body.append(host);
const root = createRoot(host);
const studio = emptyStudio();
studio.sequence.trackStates = { V2: { locked: true } };
const direction = 'A bell rings at sunset';
studio.sequence.shooting = {
  ...emptyPlan(24),
  directorState: {
    directionText: direction,
    spanSec: 10,
    modality: 'video',
    modelId: 'happywan/video-prime',
    resolution: '720P',
  },
  tracks: [
    {
      id: 'cast',
      role: 'Character',
      label: 'Anna',
      color: '#abcdef',
      mute: false,
      solo: false,
      locked: false,
      regions: [
        { id: 'anna', kind: 'media', assetIds: ['a'], sourceIn: 0, inFrame: 0, outFrame: 240, usage: 'reference' },
      ],
    },
  ],
};
const data: ProductionLibrary = {
  schemaVersion: 1,
  revision: 1,
  studio,
  assets: [
    {
      id: 'a',
      name: 'Anna',
      source: 'imported',
      role: 'character',
      kind: 'image',
      tags: [],
      createdAt: '',
      metadata: {},
      url: '/library/a.png',
    },
  ],
};
let logs: GenerationLog[] = [];
let submissions = 0;
let key = 1;
let error = '';
let failSave = false;
globalThis.fetch = async (url, options) => {
  if (String(url).startsWith('/api/media/frame?')) return new Response(new Blob(['snapshot'],{type:'image/png'}));
  if (String(url).endsWith('/assets/import')) {
    data.assets.push({...data.assets.find(a=>a.kind==='image')!,id:'snapshot',name:'Captured still',url:'/library/snapshot.png'});
    data.revision++;
    return Response.json(data);
  }
  if (String(url).endsWith('/production')) return Response.json(data);
  if (String(url).endsWith('/studio')) {
    if (failSave) return Response.json({ error: 'Test disk full' }, { status: 507 });
    const body = JSON.parse(String(options?.body));
    try {
      validateStudio(body.studio, data.assets);
    } catch (e) {
      error = 'Project validation failed ' + e;
      throw e;
    }
    data.studio = body.studio;
    data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
const delay = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));
const query = (name: string) => host.querySelector<HTMLElement>('[data-testid="' + name + '"]');
const button = (name: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
  );
function render() {
  root.render(
    <div key={key} style={{ height: '100%' }}>
      <ProductionStudio
        projectId="stack-ui"
        active
        editOnly
        logs={logs}
        onGenerate={async (prompt, _i, _v, params) => {
          const id = params?.__layerRequestId;
          const frozen = data.studio!.shootingTakes?.snapshots.find((s) => s.requestId === id);
          if (!frozen?.bundle || frozen.compiledPrompt !== prompt) {
            error = 'Provider called before saving the exact bundle';
            throw Error(error);
          }
          submissions++;
          const board = frozen.target === 'Storyboard' && !frozen.bundle?.director.draftVideo;
          const url = board ? '/library/board.png' : SEQUENCE_PREVIEW_URL;
          data.assets.push({
            id: 'take-' + submissions,
            generationLogId: id,
            metadata: board ? {} : { duration: 10, fps: 24 },
            createdAt: '',
            kind: board ? 'image' : 'video',
            role: board ? 'other' : 'video',
            name: 'Take ' + submissions,
            source: 'generated',
            tags: [],
            url,
          });
          logs = [{ id, mediaUrl: url, status: 'success', type: board ? 'image' : 'video' } as GenerationLog, ...logs];
          render();
        }}
      />
    </div>,
  );
}
async function until(test: () => unknown, msg: string) {
  for (let i = 0; i < 150; i++) {
    if (error) throw Error(error);
    if (test()) return;
    await delay(20);
  }
  throw Error(msg + ' ' + host.innerText.slice(-650));
}
async function click(label: string) {
  await until(() => button(label) && !button(label)!.disabled, 'Missing ' + label);
  button(label)!.click();
  await delay();
}
function note() {
  return host.querySelector<HTMLTextAreaElement>('[aria-label="Director note for take"]')!;
}
async function generate(n: number) {
  await until(
    () => query('shooting-generate-btn') && !query('shooting-generate-btn')!.matches(':disabled'),
    'Generate disabled',
  );
  query('shooting-generate-btn')!.click();
  query('shooting-generate-btn')!.click();
  await until(() => submissions === n, 'Expected one paid callback ' + n);
  await until(() => n===4?button('Use as next Ref'):n===5?button('Use as video guide'):n===3?query('shooting-place-above'):button('In Timeline · '+(n===1?'V1':'V3')), 'Take not linked');
  await delay(130);
}
async function run() {
  localStorage.setItem('mediakie-background-preview', '0');
  render();
  await click('Shooting');
  await generate(1);
  await generate(2);
  await click('Editing');
  await until(() => query('timeline-clip'), 'No stack');
  if (host.querySelectorAll('[data-testid="timeline-clip"]').length !== 1)
    throw Error('Generated a second base clip');
  await click('Save project');
  const layer=data.studio!.sequence.overlays;
  if (layer?.length!==1 || layer[0].assetId!=='take-2' || layer[0].track!==1 || layer[0].offset!==0)
    throw Error('Retake did not skip locked V2 and land on V3 at the original frame');
  query('timeline-clip')!.click();
  await until(() => query('expand-takes')?.textContent?.includes('(2)'), 'Stack missing second take');
  query('expand-takes')!.click();
  await until(() => query('take-track-2'), 'No timeline lane');
  const lane = query('take-lane-2')!;
  lane.setPointerCapture = () => {};
  const rect = lane.getBoundingClientRect();
  for (const [type, ratio] of [
    ['pointerdown', 0.25],
    ['pointermove', 0.75],
    ['pointerup', 0.75],
  ] as const) {
    lane.dispatchEvent(
      new PointerEvent(type, { bubbles: true, clientX: rect.left + rect.width * ratio, pointerId: 2, button: 0 }),
    );
    await delay();
  }
  await until(() => button('Open segment 3 in Shooting'), 'Swipe did not split');
  await click('Undo');
  await until(() => !button('Open segment 2 in Shooting'), 'Undo did not restore comp');
  await click('Redo');
  await click('Duplicate Comp');
  const cut = button('Cut 1 at frame 60')!;
  cut.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await until(() => button('Cut 1 at frame 61'), 'Keyboard cut failed');
  await click('Save project');
  await until(() => data.studio?.sequence.clips[0]?.takeStack?.active === '2', 'Comp 2 not saved');
  const clip = data.studio!.sequence.clips[0];
  if (activeComp(clip.takeStack!).segments[1]?.assetId !== 'take-2') throw Error('Wrong segment media');
  if (
    clip.takeStack!.comps[0].segments[1].startFrame !== 60 ||
    activeComp(clip.takeStack!).segments[1].startFrame !== 61
  )
    throw Error('Duplicate changed original comp');
  const original = JSON.stringify(data.studio!.shootingTakes!.snapshots);
  // Simulate a new session with a trimmed instance and different live tracks.
  clip.start = 1;
  clip.end = 4;
  data.studio!.sequence.shooting = emptyPlan(24);
  key++;
  render();
  await until(() => !query('take-lane-2') && query('timeline-clip'), 'Reload failed');
  query('timeline-clip')!.click();
  await click('Open in Shooting');
  await until(
    () =>
      query('open-bundle')?.textContent?.includes('0–240f') &&
      note()?.value === direction &&
      query('active-references')?.textContent?.includes('Anna'),
    'Original bundle not restored',
  );
  await click('New Bundle');
  await until(() => query('open-bundle')?.textContent?.includes('Bundle v1'), 'No independent version');
  const laneCount=()=>host.querySelectorAll('[data-testid="reference-lane"]').length;
  const savedTrackCount=laneCount();
  await click('+ Reference track');
  await until(()=>laneCount()===savedTrackCount+1,'Take version did not add a track');
  await click('Undo');
  await until(()=>laneCount()===savedTrackCount,'Take version reference undo affected the scene');
  await click('Redo');
  await until(()=>laneCount()===savedTrackCount+1,'Take version reference redo');
  await click('Undo');
  if (data.studio.sequence.shooting.tracks.length) throw Error('Take version edits leaked into scene');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note(), 'A different bell');
  note().dispatchEvent(new Event('input', { bubbles: true }));
  await delay(300);
  await click('Save project');
  await until(
    () => data.studio!.shootingTakes!.versions?.[0]?.plan.directorState?.directionText === 'A different bell',
    'Version not saved',
  );
  if (
    JSON.stringify(data.studio!.shootingTakes!.snapshots) !== original ||
    data.studio!.sequence.shooting?.tracks.length
  )
    throw Error('Version changed source setup');
  const destination = query('video-take-target') as HTMLSelectElement;
  destination.value='off';
  destination.dispatchEvent(new Event('change',{bubbles:true}));
  await until(()=>query('take-destination')?.textContent==='In stack','Takes only not selected');
  await generate(3);
  await click('Editing');
  await until(() => query('expand-takes')?.textContent?.includes('(3)'), 'Retake in wrong stack');
  await click('Save project');
  if (data.studio!.sequence.clips[0].end !== 4 || data.studio!.sequence.clips[0].takeStack?.active !== '2')
    throw Error('Retake replaced active comp or trim');
  if (JSON.stringify(data.studio!.sequence.overlays)!==JSON.stringify(layer))
    throw Error('Takes only changed the overlay tracks');
  const pictures=()=>JSON.stringify([data.studio!.sequence.clips,data.studio!.sequence.overlays]);
  const savedClips=pictures();
  query('expand-takes')!.click();
  await click('Open segment 2 in Shooting');
  await until(() => query('open-bundle')?.textContent?.startsWith('T2 ·'), 'Wrong take opened from segment');
  await click('Draft');
  const chooser=host.querySelector<HTMLSelectElement>('select[aria-label="Shooting model"]')!;
  if(chooser.options.length<40)throw Error('Missing image models');
  await generate(4);
  await until(
    () => button('Use as Board') && button('Use as Reference') && button('Use as First Frame'),
    'Board output missing',
  );
  await click('Use as next Ref');
  await until(()=>button('Include all refs'),'Previous inputs not excluded');
  await click('Video Ref');
  await generate(5);
  await click('Use as video guide');
  await click('Image / Board');
  await click('Use as First Frame');
  await until(
    () => Array.from(host.querySelectorAll('select')).some((s) => s.value === 'take-4'),
    'First frame missing',
  );
  await click('Save project');
  if (pictures() !== savedClips)
    throw Error('Board changed the timeline');
  data.assets = data.assets.filter((a) => a.id !== 'a');
  key++;
  render();
  await until(() => query('timeline-clip') && !query('open-bundle'), 'Missing input reload failed');
  query('timeline-clip')!.click();
  await click('Open in Shooting');
  await click('New Bundle');
  const relink = host.querySelector<HTMLSelectElement>('select[aria-label="Relink a"]');
  if (!relink || !query('shooting-generate-btn')!.matches(':disabled'))
    throw Error('Missing reference silently replaced');
  relink.value = 'take-4';
  relink.dispatchEvent(new Event('change', { bubbles: true }));
  await until(
    () =>
      !host.querySelector('select[aria-label="Relink a"]') &&
      query('active-references')?.textContent?.includes('Take 4'),
    'Relink failed',
  );
  await click('Save project');
  await until(
    () => JSON.stringify(data.studio!.shootingTakes!.versions?.at(-1)?.plan).includes('take-4'),
    'Relinked version did not persist',
  );
  if (JSON.stringify(data.studio!.shootingTakes!.snapshots.slice(-2)) !== original)
    throw Error('Relink overwrote original inputs');
  failSave = true;
  await until(() => !query('shooting-generate-btn')!.matches(':disabled'), 'Relink did not unlock generation');
  query('shooting-generate-btn')!.click();
  await until(() => host.innerText.includes('Test disk full'), 'Save failure was not shown');
  if (submissions !== 5 || data.studio!.shootingTakes!.snapshots.length !== 5)
    throw Error('Generation escaped failed pre-save');
  failSave=false;
  await until(()=>query('capture-to-ref-track-btn'),'Capture button missing');
  query('capture-to-ref-track-btn')!.click();
  await until(()=>host.querySelector('[data-testid="shooting-tab-image"][aria-selected="true"]')&&
    host.querySelector('select[aria-label="Shooting model"] option:checked')?.parentElement?.getAttribute('label')?.startsWith('Image → Image'),
    'Capture did not open an image reference model');
  await until(()=>host.innerText.includes('Captured still'),'Missing captured source');
  await click('Save project');
  root.unmount();
}
void run().then(
  () => (document.body.textContent = 'TAKE_STACK_PASS'),
  (e) => (document.body.textContent = 'TAKE_STACK_FAIL ' + String(e)),
);
