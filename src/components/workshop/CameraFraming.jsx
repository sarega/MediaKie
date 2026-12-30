import React from 'react';
import { Crosshair, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { shortcutHint, shortcutText } from '../../models/shortcutCatalog';
import { ui } from '../../i18n';
import { ObjectPicker, Range, objectLabel } from './controls';

export function anchorLabel(anchor) {
  return anchor === 'left' ? ui('Left third') : anchor === 'right' ? ui('Right third') : ui('Center');
}

export function CameraFraming({ s, k, v, keys, index, lockedIndex, choose, aimAt, lockAt, release, height }) {
  const lock = k.aimLock;
  const other = lock && lockedIndex !== index;
  const subject = objectLabel(s, index);
  return (
    <section className="lab-framing" aria-label={ui('Camera framing')} data-testid="camera-framing">
      <div className="lab-aim-target">
        <ObjectPicker s={s} selection={index} choose={choose} label={ui('Camera target')} />
        <button type="button" data-aim="once" onClick={() => aimAt(index)}
          {...shortcutHint(keys.aim,lock ? ui('Aim the locked camera here') : ui('Aim at this frame'))}>
          <Crosshair size={15}/>{ui('Aim')} {!!keys.aim.length&&<kbd>{shortcutText(keys.aim.slice(0,1))}</kbd>}
        </button>
      </div>
      {lock && <small className="lab-lock-name">{ui('Locked on {0}', objectLabel(s, lockedIndex))}</small>}
      <div className="lab-anchors" role="group" aria-label={ui('Lock framing for this shot')}>
        <button type="button" className="lab-aim-lock" data-aim="lock" {...shortcutHint(keys.lock,lock ? ui('Unlock camera') : ui('Lock framing for this shot'))}
          onClick={() => lock ? release() : lockAt(index, 'center')}>
          {lock ? <LockKeyholeOpen size={14}/> : <LockKeyhole size={14}/>}
          {lock ? ui('Unlock') : ui('Lock')} {!!keys.lock.length&&<kbd>{shortcutText(keys.lock.slice(0,1))}</kbd>}
        </button>
        {['left','center','right'].map(anchor => (
          <button type="button" key={anchor} data-aim-anchor={anchor} aria-pressed={!other && lock?.anchor === anchor}
            {...shortcutHint(keys[anchor],ui('Lock {0} for this shot', subject) + ' · ' + anchorLabel(anchor))}
            onClick={() => lockAt(index, anchor)}>
            {anchor === 'left' ? ui('Left') : anchor === 'center' ? ui('Center') : ui('Right')}
          </button>
        ))}
      </div>
      <Range label={ui('Camera height')} unit="m" min={.1} max={Math.max(10,Math.ceil(v.at[1]))} step={.01}
        value={v.at[1]} onChange={height}/>
      <div className="lab-heights">
        {[['ground', ui('Ground')], ['eye', ui('Eye level')], ['high', ui('High angle')], ['overhead', ui('Overhead')]].map(([id,name]) =>
          <button type="button" key={id} data-camera-height={id} {...shortcutHint(keys[id],name)} onClick={() => height(id)}>{name}</button>)}
      </div>
    </section>
  );
}
