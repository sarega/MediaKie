import type { GuideTarget } from '../../models/guideUpdates';
import { guideDimensions, type CameraScene, type CameraShot, type CameraPass } from '../../models/cameraLab';
import type { ProductionLibrary } from '../../models/assets';
import type { CameraOutput } from '../../models/workshopAnimatic';

type Progress = { current: number; total: number; index: number; finishing: boolean };
type Input = {
  projectId: string;
  scene: CameraScene;
  selected: CameraShot;
  pass: CameraPass;
  target: CameraOutput;
  placement?:GuideTarget;
  includeSound?:boolean;
  render: (scene: CameraScene, k: CameraShot, at: number, pass: CameraPass) => void;
  canvas: HTMLCanvasElement;
  signal: AbortSignal;
  report: (p: Progress) => void;
  prepare: () => Promise<ProductionLibrary>;
};
const frameBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) =>
    canvas.toBlob(
      (b) => (b?.type === 'image/jpeg' ? ok(b) : no(Error('Could not capture a camera frame.'))),
      'image/jpeg',
      0.94,
    ),
  );

export function saveFile(data: BlobPart, name: string, type = 'application/octet-stream') {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data], { type }));
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export async function publishCamera({
  projectId,
  scene,
  selected,
  pass,
  target,
  placement,
  includeSound,
  canvas,
  render,
  signal,
  report,
  prepare,
}: Input) {
  const base = '/api/projects/' + encodeURIComponent(projectId) + '/workshop/animatics';
  const route = async (path: string, init: RequestInit) => {
    const response = await fetch(path, { ...init, signal });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw Error(error?.error || 'Unable to render this animatic. Check the MediaKie server.');
    }
    return response;
  };
  const indices = scene.shots.flatMap((k, i) => ((placement||target === 'shot') && selected.id !== k.id ? [] : [i]));
  const total = indices.reduce((sum, i) => sum + scene.shots[i].frameCount, 0);
  report({ current: 0, total, index: indices[0], finishing: false });
  const saved = await prepare();
  signal.throwIfAborted();
  if (JSON.stringify(saved.studio?.workshop?.scenes.find((v) => v.id === scene.id)) !== JSON.stringify(scene))
    throw Error('Camera scene changed. Review your edits before sending.');
  const { width, height } = guideDimensions(scene);
  if (canvas.width !== width || canvas.height !== height) throw Error('Check the size of the camera canvas.');
  const response = await route(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      target,
      placement,
      includeSound,
      pass,
      shotId: selected.id,
      sceneId: scene.id,
      revision: saved.revision,
    }),
  });
  const endpoint = base + '/' + (await response.json()).id;
  try {
    let current = 0;
    for (const [part, index] of indices.entries()) {
      const k = scene.shots[index];
      for (let offset = 0; offset < k.frameCount; ) {
        const batch: BlobPart[] = [];
        const first = offset;
        const last = Math.min(first + 10, k.frameCount);
        while (offset < last) {
          // toBlob snapshots at call time. Bound the in-flight RGBA copies
          // to five 720p frames. Promise.all preserves frame order even if
          // the browser finishes compressing a later JPEG first.
          const pending = Array.from({ length: Math.min(5, last - offset) }, async (_, n) => {
            signal.throwIfAborted();
            render(scene, k, (offset + n) / (k.frameCount - 1), pass);
            return frameBlob(canvas);
          });
          const frames = await Promise.all(pending);
          signal.throwIfAborted();
          for (const b of frames) {
            const size = new ArrayBuffer(4);
            new DataView(size).setUint32(0, b.size);
            batch.push(size, b);
          }
          current += frames.length;
          offset += frames.length;
          report({ current, total, index, finishing: false });
        }
        await route(endpoint + '/frames?part=' + part + '&offset=' + first, {
          method: 'PUT',
          body: new Blob(batch, { type: 'application/octet-stream' }),
        });
      }
    }
    report({ current, total, index: indices.at(-1), finishing: true });
    const result = await route(endpoint + '/finish', { method: 'POST' });
    if (target === 'shot' || target === 'movie') {
      const name = target === 'shot' ? 'Shot-' + String(indices[0] + 1).padStart(2, '0') : 'Animatic';
      saveFile(await result.blob(), name + '-' + pass + '.mp4', 'video/mp4');
      return;
    }
    return (await result.json()) as ProductionLibrary;
  } catch (e) {
    await fetch(endpoint, { method: 'DELETE' }).catch(() => {});
    throw e;
  }
}
