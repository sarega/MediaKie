import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { importWorkspace } from '../../providers/desktop-import';
import { emptyStudio } from '../../src/models/assets';
import { directPlaybackPlan } from '../../src/models/directPlayback';
import { nativeLiveSegments } from '../../src/models/macMonitor';
import { writeArchive, readModel } from '../../providers/portable-zip';
async function check() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'mk-copy-'));
  try {
    const source = path.join(temp, 'web'),
      dest = path.join(temp, 'data');
    const project = path.join(source, 'projects', 'default');
    await fs.mkdir(path.join(project, 'library'), { recursive: true });
    await fs.mkdir(path.join(source, 'archives'));
    await fs.writeFile(path.join(source, 'archives', 'saved-project.zip'), 'archived project bytes');
    await fs.writeFile(path.join(source, '.default-archived'), '1');
    await fs.writeFile(path.join(project, 'project.json'), JSON.stringify({ id: 'default' }));
    const studio = emptyStudio();
    studio.sequence.shooting = { version: 1, fps: 24, durationFrames: 7200, tracks: [] };
    studio.activeSequence = { id: 'one', name: 'First' };
    studio.savedSequences = [{ id: 'two', name: 'Second', sequence: emptyStudio().sequence }];
    const metadata = JSON.stringify({ schemaVersion: 1, revision: 42, studio, assets: [] });
    const file = path.join(project, 'production.json');
    await fs.writeFile(file, metadata);
    const link = path.join(project, 'library', 'alias');
    if (process.platform !== 'win32') {
      await fs.symlink(file, link);
      await assert.rejects(importWorkspace(source, dest), /regular files/);
      await fs.unlink(link);
    }
    await fs.writeFile(
      file,
      JSON.stringify({ schemaVersion: 1, revision: 42, assets: [{ kind: 'video', url: '/library/gone.mp4' }] }),
    );
    await assert.rejects(importWorkspace(source, dest), /Missing media/);
    await fs.writeFile(file, metadata);
    assert.equal((await importWorkspace(source, dest)).projects, 1);
    assert.equal(await fs.readFile(path.join(dest, 'projects/default/production.json'), 'utf8'), metadata);
    assert.equal(await fs.readFile(path.join(dest, 'archives/saved-project.zip'), 'utf8'), 'archived project bytes');
    assert.equal(await fs.readFile(path.join(dest, '.default-archived'), 'utf8'), '1');
    await assert.rejects(importWorkspace(source, dest), /already exists/);
    await fs.writeFile(path.join(dest, 'projects/default/production.json'), 'edited');
    assert.equal(await fs.readFile(file, 'utf8'), metadata);
    const clip = { assetId: 'media', id: 'one', start: 1, end: 3, volume: 1 };
    const asset = { id: 'media', kind: 'video', url: '/library/file.mp4' } as const;
    const plan = (patch = {}) =>
      directPlaybackPlan({ ...studio.sequence, clips: [clip, { ...clip, id: 'two', offset: 4, speed: 2 }], ...patch }, [
        asset as any,
      ]);
    assert.deepEqual(
      plan().layers.map((l) => [l.at, l.end]),
      [
        [0, 2],
        [4, 5],
      ],
    );
    assert.equal(plan({ titles: [{}] }).fallback, 'Titles');
    assert.equal(plan({ clips: [{ ...clip, volume: 2 }] }).fallback, 'Audio boost');
    const straight = directPlaybackPlan({...studio.sequence, clips:[clip,{...clip,id:'two'}]}, [asset as any]);
    assert.equal(nativeLiveSegments(straight.layers,studio.sequence.fps)?.length,2);
    assert.equal(nativeLiveSegments(plan().layers,studio.sequence.fps),null);
    assert.equal(nativeLiveSegments(straight.layers.map((layer,i)=>i===1?{...layer,match:true}:layer),studio.sequence.fps),null);
    assert.equal(nativeLiveSegments(straight.layers.map((layer,i)=>i===1?{...layer,clip:{...layer.clip,flipX:true}}:layer),studio.sequence.fps),null);
    assert.equal(nativeLiveSegments([...straight.layers,{...straight.layers[0],id:'A1-audio',source:{...asset,kind:'audio'} as any}],studio.sequence.fps),null);
    const model = path.join(project, 'model.glb'),
      zip = path.join(temp, 'test.zip');
    await fs.writeFile(model, 'data');
    await writeArchive(zip, [model, path.join(project, 'library')]);
    assert.equal((await readModel(zip, 100)).toString(), 'data');
    await assert.rejects(readModel(zip, 1), /oversized/);
    console.log('Migration, shooting revision, independent rollback, archive, trim, gap, speed and fallback passed');
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}
void check();
