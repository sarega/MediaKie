import {gapDigest} from './gapFrameBinding';
import type { ProductionLibrary, ProductionSequence } from './assets';
import { soundModels } from './shootingModels';
import { buildSoundPayload, planSound } from './shootingCompiler';
import { soundRangePicture, type SoundRequest } from './soundPlan';
import type { Span } from './productionSession';
import { jsonRequest } from '../generation/client';

export async function renderShotSource(
  project: string,
  revision: number,
  sequence: ProductionSequence,
  clipId: string,
  material: 'first' | 'last' | 'video' | 'audio',
  signal?: AbortSignal,
  range?: Span,
) {
  const res = await fetch('/api/projects/' + encodeURIComponent(project) + '/sequence/shot-source', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision, sequence, clipId, material, range }),
    signal,
  });
  if (!res.ok) throw Error((await res.json()).error || 'Shot render failed.');
  return res.blob();
}
export async function submitSound(input: {
  project: string;
  request: SoundRequest;
  confirmed: boolean;
  save: () => Promise<ProductionLibrary>;
  current: () => ProductionSequence;
  generate?: (prompt: string, image?: string, video?: string, params?: Record<string, any>) => Promise<void>;
  refresh: (data: ProductionLibrary) => void;
}) {
  const { project, request: r, confirmed, save, current, generate, refresh } = input;
  const model = soundModels[r.mode];
  if (model.provider !== 'Mac' && !confirmed)
    throw Error('Confirm the provider, cost and permission before submitting.');
  const saved = await save();
  const check = () => {
    const sequence = current();
    if (
      !saved?.studio?.sequence ||
      !sequence ||
      JSON.stringify(saved.studio.sequence) !== JSON.stringify(sequence) ||
      !sequence.session?.soundRequests?.some((x) => x.id === r.id && JSON.stringify(x) === JSON.stringify(r)) ||
      JSON.stringify(planSound(sequence, saved.assets, r, r.id)) !== JSON.stringify(r)
    )
      throw Error('Scene changed or request not saved. Review again.');
    return sequence;
  };
  const sequence = check();
  if (model.provider !== 'Kie') {
    const data = await jsonRequest('/api/projects/' + encodeURIComponent(project) + '/sequence/sound', {
      revision: saved.revision,
      requestId: r.id,
      confirm: confirmed ? r.id : undefined,
    });
    refresh(data);
    return;
  }
  if (!generate) throw Error('No generation handler available.');
  const source = saved.assets.find((a) => a.id === r.sourceId);
  let audio = source?.url,
    video: string,
    blobUrl: string;
  if (source && !/^\/(library|projects|shared-library)\//.test(audio))
    throw Error('Import the source in your Library first.');
  try {
    if (audio?.startsWith('/shared-library/')) {
      const res = await fetch(audio);
      if (!res.ok) throw Error('Shared recording unavailable.');
      audio = blobUrl = URL.createObjectURL(await res.blob());
    }
    let shotUrl: string;
    try {
      if (r.picture) {
        const material = r.mode === 'stems' ? 'audio' : 'video';
        const clipId = r.range && material === 'video' ? soundRangePicture(sequence, r.range)?.clip.id : r.clipId;
        if (!clipId && !(r.range && material === 'audio')) throw Error('The selected picture is no longer available.');
        const blob = await renderShotSource(project, saved.revision, sequence, clipId, material, undefined, r.range);
        shotUrl = URL.createObjectURL(blob);
        if (material === 'video') video = shotUrl;
        else audio = shotUrl;
      }
      check();
      const payload = buildSoundPayload(r, { audio, video });
      await generate(payload.prompt, undefined, undefined, payload.params);
    } finally {
      if (shotUrl) URL.revokeObjectURL(shotUrl);
    }
  } finally {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }
}

// The previews the director approved become immutable project assets. Bind the
// same files to the wire request and the saved plan, never temporary blob URLs.
export async function submitContinuation(input: {
  project: string;
  request: import('./continuity').Continuation;
  frames: Blob[];
  sequence: ProductionSequence;
  current: () => ProductionSequence;
  save: () => Promise<ProductionLibrary>;
  refresh: (lib: ProductionLibrary) => void;
  record: (r: import('./continuity').Continuation, assets: ProductionLibrary['assets']) => ProductionSequence;
  generate: (p: string, i?: string, v?: string, params?: Record<string, any>) => Promise<void>;
}) {
  const { request, frames, sequence, save, current, project, record, refresh, generate } = input;
  const same = (q: ProductionSequence) => {
    if (JSON.stringify(q) !== JSON.stringify(current())) throw Error('Scene changed. Review the frames again.');
  };
  if (frames.length !== (request.bridge ? 2 : 1) || frames.length !== request.edges.length || frames.some((f) => f.type !== 'image/png'))
    throw Error('Review the required frame previews.');
  same(sequence);
  let data = await save();
  const refs: ProductionLibrary['assets'] = [];
  for (const [i, frame] of frames.entries()) {
    same(sequence);
    const res = await fetch('/api/projects/' + encodeURIComponent(project) + '/assets/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'image/png',
        'X-Library-Revision': String(data.revision),
        'X-File-Name': encodeURIComponent((i ? 'Last' : 'First') + ' frame · ' + request.id.slice(0, 8) + '.png'),
        'X-Asset-Tags': encodeURIComponent('["continuity"]'),
      },
      body: frame,
    });
    const next = await res.json();
    if (!res.ok) throw Error(next.error || 'Could not save the reference.');
    data = next;
    refresh(data);
    const ref=data.assets[0];
    if(ref?.kind!=='image'||!ref.url||refs.some(a=>a.id===ref.id||a.url===ref.url))throw Error('Could not verify the saved frame. Review the frames again.');
    refs.push(ref);
  }
  same(sequence);
  const frozen = { ...request, frameIds: refs.map((a) => a.id) };
  const updated = record(frozen, refs);
  const saved = await save();
  same(updated);
  if (!updated || JSON.stringify(updated) !== JSON.stringify(saved?.studio?.sequence))
    throw Error('Save the shot plan before retrying.');
  await generate(request.prompt, undefined, undefined, {
    ...request.params,
    ...(request.bridge ? {__gapFrameKeys:['first_frame_url','last_frame_url'],__gapDigests:await Promise.all(frames.map(gapDigest))} : {}),
    first_frame_url: refs[0].url,
    ...(refs[1] ? { last_frame_url: refs[1].url } : {}),
    __layerRequestId: request.id,
    __studioModel: request.modelId,
    __policy: 'manual',
    __provider: 'kie',
  });
}
