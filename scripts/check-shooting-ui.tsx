import React from 'react';
import { createRoot } from 'react-dom/client';
import { ProductionStudio } from '../src/components/ProductionStudio';
import { emptyStudio, type ProductionLibrary } from '../src/models/assets';
declare const SEQUENCE_PREVIEW_URL: string;
const host = document.createElement('div');
document.body.append(host);
host.style.height = '92vh';
const root = createRoot(host);
const data: ProductionLibrary = {
  schemaVersion: 1,
  revision: 1,
  studio: emptyStudio(),
  assets: [
    {
      id: 'a',
      name: 'Anna',
      kind: 'image',
      role: 'character',
      tags: [],
      source: 'imported',
      createdAt: '',
      metadata: {},
      url: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="100"%3E%3C/svg%3E',
    },
    {
      id: 'm',
      name: 'Motion',
      kind: 'video',
      role: 'video',
      tags: [],
      source: 'imported',
      createdAt: '',
      metadata: { duration: 5 },
      url: SEQUENCE_PREVIEW_URL,
    },
  ],
};
globalThis.fetch = async (url, opts) => {
  if (String(url).endsWith('/production')) return Response.json(data);
  if (String(url).endsWith('/studio')) {
    data.studio = JSON.parse(String(opts!.body)).studio;
    data.revision++;
    return Response.json(data);
  }
  return Response.json({});
};
const query = (id: string) => host.querySelector<HTMLElement>('[data-testid="' + id + '"]');
const button = (name: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
  );
const count = () => host.querySelectorAll('[data-testid="reference-region"]').length;
async function until(test: () => unknown, message: string) {
  for (let i = 0; i < 180; i++) {
    if (test()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw Error(message);
}
async function click(name: string) {
  await until(() => button(name) && !button(name)!.matches(':disabled'), 'Missing ' + name);
  button(name)!.click();
  await new Promise((r) => setTimeout(r, 32));
}
async function run() {
  localStorage.setItem('mediakie-background-preview', '0');
  const render = (key: string) =>
    root.render(
      <div style={{ height: '100%' }} key={key}>
        <ProductionStudio
          onGenerate={async () => {
            throw Error('Unexpected generation');
          }}
          active
          editOnly
          projectId="guide"
          logs={[]}
        />
      </div>,
    );
  render('first');
  await click('Shooting');
  await click('Add at playhead');
  await until(() => query('active-references')?.textContent?.includes('Anna'), 'Anna missing on empty sequence');
  const tile = query('reference-region')!;
  const zoom = Number.parseFloat(tile.style.width) / 5;
  const drag = (element: HTMLElement, seconds: number) => {
    // Synthetic events do not create a browser pointer capture.
    tile.setPointerCapture = () => {};
    tile.hasPointerCapture = () => true;
    for (const [type, offset] of [
      ['pointerdown', 0],
      ['pointermove', seconds * zoom],
      ['pointerup', seconds * zoom],
    ] as const) {
      element.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: 10 + offset }));
    }
  };
  drag(tile, 2);
  await until(() => Number.parseFloat(tile.style.left) === 2 * zoom, 'Move failed');
  drag(tile.querySelector<HTMLElement>('[data-edge="right"]')!, 3);
  await until(() => Number.parseFloat(tile.style.width) === 8 * zoom, 'Resize failed');
  drag(tile.querySelector<HTMLElement>('[data-edge="left"]')!, -2);
  await until(() => Number.parseFloat(tile.style.left) === 0, 'Start trim failed');
  await click('To session end');
  await click('Mute reference');
  await until(() => query('active-references')?.textContent === '', 'Mute failed');
  await click('Mute reference');
  const transfer = new DataTransfer();
  transfer.setData('application/x-mediakie-asset', 'm');
  const drop = query('reference-drop')!;
  drop.dispatchEvent(
    new DragEvent('drop', {
      dataTransfer: transfer,
      bubbles: true,
      cancelable: true,
      clientX: drop.getBoundingClientRect().left,
    }),
  );
  await until(() => count() === 2 && query('shooting-monitor')?.querySelector('video'), 'Video drop failed');
  const details = query('shooting-inspector')!.querySelector('details')!;
  details.open = true;
  await until(() => details.textContent?.includes('Motion'), 'Range context missing');
  await click('Play timeline');
  await until(
    () => Number(host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')?.value) > 0.2,
    'No movement',
  );
  await click('Pause timeline');
  await click('Split at playhead');
  await until(() => count() === 3, 'No split');
  await click('Undo');
  await until(() => count() === 2, 'No undo');
  await click('Redo');
  await until(() => count() === 3, 'No redo');
  await click('Lock reference track');
  if (!button('Remove')?.matches(':disabled')) throw Error('Lock failed');
  await until(() => data.studio?.sequence.shooting?.tracks[1]?.locked, 'Autosave failed');
  const head = () => host.querySelector<HTMLInputElement>('[aria-label="Timeline playhead"]')!.value;
  const at = head();
  await click('Editing');
  if (query('reference-lane') || data.studio?.sequence.clips.length) throw Error('References leaked into Editing');
  await click('Shooting');
  if (head() !== at) throw Error('Mode switch lost playhead');
  const oldButton = button('Shooting');
  render('reload');
  await until(() => !oldButton?.isConnected, 'Reset');
  await click('Shooting');
  await until(() => count() === 3 && query('active-references')?.textContent?.includes('Anna'), 'Restore failed');
  root.unmount();
}
void run().then(
  () => {
    document.body.textContent = 'SHOOTING_PASS';
  },
  (error) => {
    document.body.textContent = 'SHOOTING_FAIL ' + String(error);
  },
);
