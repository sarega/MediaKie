import {ui} from '../../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { clipSpeedRange, validClipParameter } from '../../models/clipControls';
import { sample, type Span } from '../../models/productionSession';
import { sequenceDuration } from '../../models/sequence';
import type { SessionCommand } from '../../models/sessionCommands';
import { btn, hint, primary, row, Switch, time, useSession } from './controls';

type Placement = Extract<SessionCommand, { op: 'sound.place' | 'sound.attach' }>;

export function SoundPlacement({ command, range, duration, guide = false }: {
  key?: string;
  command: Placement;
  range: Span;
  duration: number;
  guide?: boolean;
}) {
  const { sequence, run, notice, compareKey, compareSound } = useSession();
  const [replace, setReplace] = useState(false);
  const [stretch, setStretch] = useState(false);
  const length = range.to - range.from;
  const delta = sample(duration) - length;
  const rate = duration * 48000 / length;
  const canFit = delta !== 0 && validClipParameter(rate, clipSpeedRange);
  const fit = canFit && stretch;
  const choice = { ...command, replaceCamera: !guide && replace, fit };
  const key = JSON.stringify([choice, range]);
  const listening = compareKey === key + 'A' || compareKey === key + 'B';
  const control = useRef({ compareSound, compareKey });
  control.current = { compareSound, compareKey };
  useEffect(() => () => {
    const current = control.current;
    if (current.compareKey === key + 'A' || current.compareKey === key + 'B') current.compareSound?.();
  }, [key]);
  function audition(which: 'A' | 'B') {
    try {
      notice('');
      const tail = sample(sequenceDuration(sequence.clips, sequence.fps));
      compareSound?.({
        key: key + which,
        range: {
          from: Math.max(0, range.from - sample(.5)),
          to: Math.max(range.to, Math.min(tail, range.to + sample(.5))),
        },
        command: which === 'B' ? choice : undefined,
      });
    } catch (e) {
      notice(e.message);
    }
  }
  return (
    <div className="space-y-2" data-testid="sound-placement">
      <p className={hint}>
        {time(range.from)}–{time(range.to)} · {time(length)}
        {fit ? ' ' + ui('· full take at') + ' ' + rate.toFixed(3) + '×' : delta > 0 ? ' ' + ui('· trim') + ' ' + time(delta) + ' ' + ui('from tail') : delta < 0 ? ' ' + ui('· ends') + ' ' + time(-delta) + ' ' + ui('early') : ''}
      </p>
      {canFit && <Switch label={ui('Fit full take to range')} value={fit} change={setStretch} />}
      {fit && (rate > 1.2 || rate < .8) && <p className={hint}>{ui('A large tempo change can affect the performance.')}</p>}
      {!guide && <Switch label={ui('Replace V1 sound')} value={replace} change={setReplace} />}
      {replace && (
        <p className="text-xs text-amber-200">
          {ui('Fade out all camera sound in this interval, including background and other voices.')}
          {!fit && delta < 0 && ' ' + ui('The rest of the interval will have no camera sound.')}
        </p>
      )}
      {compareSound && (
        <>
          <div className={row} role="group" aria-label={ui('Loop on picture')}>
            <button className={btn} aria-pressed={compareKey === key + 'A'} onClick={() => audition('A')}>{ui('A · Original')}</button>
            <button className={btn} aria-pressed={compareKey === key + 'B'} onClick={() => audition('B')}>{ui('B · Preview')}</button>
            {listening && <button className={btn} onClick={() => compareSound()}>{ui('Stop loop')}</button>}
          </div>
          <p className={hint}>{ui('Loop with up to 0.5s on each side. Check speech against lip movement.')}</p>
        </>
      )}
      <button className={primary} onClick={() => {
        if (listening) compareSound?.();
        if (run(choice)) notice('Placed at ' + time(range.from) + '. Undo restores the previous mix.');
      }}>
        {guide ? ui('Add as guide') : replace ? ui('Place and replace V1 sound') : ui('Add lane')} · {time(range.from)}
      </button>
    </div>
  );
}
