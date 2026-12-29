import {ui} from '../i18n';
import React, { useMemo, useState } from 'react';
import { Camera, Images, ArrowLeftRight } from 'lucide-react';
import type { ProductionAsset, ProductionSequence } from '../models/assets';
import { editedFrameAt, type LiveScales } from '../models/gapFrames';
import { overlayTrackIndex, clipDuration, sequenceLayout, timelineTimecode, videoTrackKey } from '../models/sequence';
import type { CapturedRefFrame } from '../models/timelineGenerate';
import { createLocalId } from '../lib/localId';
import { useGapFrame } from './useGapFrame';
import { MediaSourcePicker } from './MediaSourcePicker';

type Slot = 'start' | 'end';
export type FramePair = Partial<Record<Slot, CapturedRefFrame & { digest?: string }>>;
type Props = {
  projectId: string;
  sequence: ProductionSequence;
  assets: ProductionAsset[];
  scales?: LiveScales;
  referenceImages?: ProductionAsset[];
  playhead: number;
  pair: FramePair;
  change: (value: FramePair) => void;
  busy: boolean;
  capturing: (value: boolean) => void;
  error: (message: string) => void;
};
const button = 'inline-flex min-h-8 items-center justify-center gap-1 rounded-md border border-neutral-700 px-1.5 text-[11px] hover:border-violet-400 disabled:opacity-40';
export function StartEndFrames({ projectId, sequence, assets, scales, playhead, referenceImages, pair, change, busy, capturing, error }: Props) {
  const [picker, pick] = useState<Slot>();
  const [source, setSource] = useState('');
  const q = sequence;
  const frames = useMemo(() => {
    const v1 = sequenceLayout(q.clips, q.fps).map(({clip, offset, duration}) => ({clip, offset, duration, key:'V1'}));
    const overlays = (q.overlays ?? []).map(clip => ({clip, offset:clip.offset, duration:clipDuration(clip,q.fps), key:videoTrackKey(overlayTrackIndex(clip))}));
    return [...v1, ...overlays].filter(x => !x.clip.disabled && playhead >= x.offset - 1e-6 && playhead < x.offset + x.duration - 1e-6);
  }, [q.clips, q.overlays, q.fps, playhead]);
  const at = frames.find(x => x.clip.id === source) ?? frames[0];
  const frame = useMemo(() => {
    if (!at) return null;
    try { return editedFrameAt(q, assets, at.clip, at.offset, playhead - at.offset, scales); }
    catch { return null; }
  }, [at, playhead, q, assets, scales]);
  const preview = useGapFrame(projectId, frame);
  const addImage = (slot: Slot, url: string, name = 'Library image') => {
    error('');
    change({ ...pair, [slot]: { id: createLocalId(), url, previewUrl: url, label: name } });
  };
  async function capture(slot: Slot) {
    if (!at || !preview.url || busy) return;
    capturing(true);
    error('');
    try {
      const saved = await preview.save();
      change({ ...pair, [slot]: { ...saved, id: createLocalId(), timelineTime: playhead, label: at.key + ' · ' + timelineTimecode(playhead, q.fps) } });
    } catch (e) { error((e as Error).message); }
    finally { capturing(false); }
  }
  return <section data-testid="ai-gen-start-end-box" className="space-y-2 rounded-lg border border-violet-500/40 bg-neutral-950/70 p-2">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <strong className="text-violet-200">{ui('Both frames required')}</strong>
      <button type="button" className={button} disabled={busy || !pair.start && !pair.end}
        onClick={() => change({ start: pair.end, end: pair.start })}><ArrowLeftRight size={13}/>{ui('Swap')}</button>
    </div>
    <div className="grid grid-cols-2 gap-2">
      {(['start','end'] as const).map(slot => {
        const image = pair[slot], name = slot === 'start' ? ui('Start') : ui('End');
        return <div key={slot} data-testid={'pair-' + slot} className="min-w-0 space-y-1"
          onDragOver={e => { if (!busy && e.dataTransfer.types.includes('application/x-mediakie-asset')) e.preventDefault(); }}
          onDrop={e => {
            const id = e.dataTransfer.getData('application/x-mediakie-asset');
            if (!id || busy) return;
            e.preventDefault();
            e.stopPropagation();
            const a = assets.find(a => a.id === id);
            if (a?.kind === 'image') addImage(slot, a.url, a.name);
            else error(ui('Drop an image or capture a video frame at the playhead.'));
          }}>
          <button type="button" disabled={busy} onClick={() => pick(slot)} aria-label={slot==='start'?ui('Pick start frame from Library'):ui('Pick end frame from Library')}
            className={'flex w-full flex-col items-center rounded-md border bg-black text-[11px] hover:border-violet-300 ' +
              (image ? 'border-violet-400' : 'border-dashed border-neutral-600')}>
            <span className="flex w-full items-center justify-between gap-1 rounded-t-md bg-neutral-900 p-1.5">
              <strong>{name}</strong><span className="inline-flex items-center gap-1 text-violet-200"><Images size={12}/>{ui('Library')}</span>
            </span>
            {image ? <img src={image.previewUrl} alt={slot==='start'?ui('Start frame'):ui('End frame')} className="h-16 w-full object-contain"/>
              : <span className="grid h-16 place-items-center px-1 text-neutral-400">{ui('+ Pick or drop image')}</span>}
            {image && <span className="w-full truncate px-1 py-1 text-neutral-300" title={image.label}>{image.label}</span>}
          </button>
          {!!referenceImages?.length && <select aria-label={slot==='start'?ui('Use reference image for start'):ui('Use reference image for end')} disabled={busy}
            className="min-h-8 w-full rounded-md border border-teal-700 bg-neutral-900 px-1 text-[11px] text-teal-200"
            value={referenceImages.find(a => a.url === image?.url)?.id ?? ''}
            onChange={e => {
              const asset = referenceImages.find(a => a.id === e.target.value);
              if (asset) addImage(slot, asset.url, asset.name);
            }}>
            <option disabled value="">{ui('From refs…')}</option>
            {referenceImages.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>}
          <div className="flex flex-wrap gap-1">
            <button className={button + ' flex-1'} type="button" disabled={busy || !preview.url}
              aria-label={slot==='start'?ui('Capture start frame at playhead'):ui('Capture end frame at playhead')} onClick={() => void capture(slot)}><Camera size={12}/>{ui('Capture')}</button>
            {image && <button type="button" className={button} disabled={busy} aria-label={slot==='start'?ui('Clear start frame'):ui('Clear end frame')}
              onClick={() => change({ ...pair, [slot]: undefined })}>{ui('Clear')}</button>}
          </div>
        </div>;
      })}
    </div>
    {!!at && <div className="flex items-center gap-2 rounded-md bg-neutral-900 p-1.5">
      {preview.url && <img className="h-11 w-16 rounded object-contain" src={preview.url} alt={ui('Source at playhead')}/>}
      <div className="min-w-0 flex-1 text-[11px]">
        <label>{ui('Capture from')}
          <select aria-label={ui('Frame source at playhead')} className="ml-1 min-h-7 rounded bg-neutral-800 px-1.5"
            value={at.clip.id} disabled={busy} onChange={e => setSource(e.target.value)}>
            {frames.map(x => <option key={x.clip.id} value={x.clip.id}>{x.key}</option>)}
          </select>
        </label>
        <p className="mt-0.5 text-neutral-400">{preview.url ? timelineTimecode(playhead, q.fps) : preview.error || (frame ? ui('Rendering…') : ui('Missing media'))}</p>
      </div>
    </div>}
    <p className="text-[11px] text-neutral-400">{ui('Choose images or capture the playhead. The video uses your anchor and duration.')}</p>
    {picker && <MediaSourcePicker projectId={projectId} title={picker==='start'?ui('Pick start frame image'):ui('Pick end frame image')} kind="image" onClose={() => pick(undefined)}
      onChoose={url => { addImage(picker, url, assets.find(a => a.url === url)?.name); pick(undefined); }}/>}
  </section>;
}
