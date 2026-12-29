import {ui} from '../../i18n';
import React, { useState } from 'react';
import { pictureLocation, sample, sceneEnd, type Span } from '../../models/productionSession';
import { sceneReference } from '../../models/sessionCommands';
import { btn, card, ClockInput, hint, primary, RangeFields, row, time, useSession } from './controls';

export function ShotReference({ clipId, initial }: { key?: string; clipId: string; initial?: Span }) {
  const { sequence: q, importAudio, listen, run, notice, playhead } = useSession();
  const loc = pictureLocation(q, clipId);
  const shot = { from: sample(loc.offset), to: Math.min(sceneEnd(q), sample(loc.offset + loc.duration)) };
  const [range, choose] = useState(initial ?? shot);
  const [before, setBefore] = useState(0),
    [after, setAfter] = useState(0),
    [busy, setBusy] = useState(false);
  let info: ReturnType<typeof sceneReference>,
    reason = '';
  try {
    info = sceneReference(q, range, before, after);
  } catch (e) {
    reason = e.message;
  }
  async function bounce() {
    if (!info || busy) return;
    setBusy(true);
    try {
      const blob = await listen({ from: range.from - before, to: range.to + after }, 'dialogue');
      const asset = await importAudio(blob, 'Scene DX ' + time(range.from) + ' – ' + time(range.to) + '.wav');
      if (run({ op: 'media.range', clipId, assetId: asset.id, range, before, after }, [asset]))
        notice(
          'Added a frozen ' + (info.localOnly ? 'local guide' : 'audio reference') + '. Scene audio still plays once.',
        );
    } catch (e) {
      if (e.name !== 'AbortError') notice(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={card}>
      <h4 className="font-semibold">{ui('Scene dialogue → shot')}</h4>
      <p className={hint}>
        {ui('Render the audible Dialogue and Voice comps into one WAV. Handles are included in the file. Mute unwanted voices first.')}
      </p>
      <RangeFields prefix="Guide" value={range} change={choose} />
      <div className={row}>
        <button className={btn} onClick={() => choose(shot)}>
          {ui('Fit picture')}
        </button>
        <button className={btn} onClick={() => choose({ ...range, from: sample(playhead) })}>
          {ui('In here')}
        </button>
        <button className={btn} onClick={() => choose({ ...range, to: sample(playhead) })}>
          {ui('Out here')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <ClockInput label={ui('Pre-roll')} value={before} change={setBefore} />
        <ClockInput label={ui('Post-roll')} value={after} change={setAfter} />
      </div>
      <p className={hint}>
        {info
          ? info.cueIds.length +
            ' ' + ui('cues ·') + ' ' +
            time(range.to - range.from + before + after) +
            (info.localOnly
              ? ' ' + ui('· Local guide only. Set permission for each speaker before bouncing a provider reference.')
              : ' ' + ui('· Eligible for reference. No upload on bounce.'))
          : reason}
      </p>
      <button className={primary} disabled={busy || !info} onClick={bounce}>
        {busy ? ui('Rendering…') : ui('Bounce to Bundle')}
      </button>
    </div>
  );
}
