import assert from 'node:assert/strict';
import {
  liftForGap,moveV1ClipToOverlay,
  insertGapAtPlayhead,
  rippleCloseGap,
  rippleTrimClipAtPlayhead,
  selectClipsFromTime,
  sequenceGaps,
  sequenceLayout,
} from '../src/models/sequence';
import { emptyPlan } from '../src/models/shooting';
import type { ProductionSequence } from '../src/models/assets';

const plan = emptyPlan(30);
plan.tracks.push({
  id: 'ref-1',
  label: 'Hero Ref',
  role: 'Character',
  color: '#2dd4bf',
  mute: false,
  solo: false,
  locked: false,
  regions: [{ id: 'reg-1', inFrame: 120, outFrame: 240, kind: 'text', text: 'Hero walks' }],
});

const seq: ProductionSequence = {
  fps: 30,
  ratio: '16:9',
  resolution: '1080p',
  clips: [
    { id: 'v1-a', assetId: 'a', start: 0, end: 6, volume: 1 },
    { id: 'v1-b', assetId: 'b', start: 0, end: 4, volume: 1 },
  ],
  overlays: [{ id: 'ov-1', assetId: 'logo', start: 0, end: 3, volume: 0, offset: 5, opacity: 1, track: 0 }],
  titles: [{ id: 't-1', text: 'Scene 2', offset: 6, duration: 2, style: 'lower-third' }],
  audio: [
    { id: 'vo-1', assetId: 'vo', start: 0, end: 6, volume: 1, muted: false, offset: 1, track: 0 }, // A1 unlocked
    { id: 'bgm-1', assetId: 'bgm', start: 0, end: 20, volume: 0.6, muted: false, offset: 0, track: 1 }, // A2 LOCKED!
  ],
  markers: [{ id: 'm-1', time: 6, label: 'Beat' }],
  trackStates: {
    A2: { locked: true },
  },
  shooting: plan,
};

// 1. Insert +5s gap at t=3.0s (mid-clip on V1 and A1, while A2 BGM is locked)
const inserted = insertGapAtPlayhead(seq, 3, 5, true);
assert.equal(inserted.gapStart, 3);
assert.equal(inserted.gapEnd, 8);
assert.equal(inserted.gapSeconds, 5);
assert.ok(inserted.skippedLockedCount >= 1, 'Locked BGM track must be skipped');

const v1Layout = sequenceLayout(inserted.sequence.clips, 30);
assert.equal(v1Layout.length, 3, 'V1 clip crossing 3s should split into 2 + downstream clip');
assert.equal(v1Layout[0].offset, 0);
assert.equal(v1Layout[0].duration, 3);
assert.equal(v1Layout[1].offset, 8);
assert.equal(v1Layout[1].duration, 3);
assert.equal(v1Layout[2].offset, 11);

// Gap detected cleanly at [3, 8]
const gaps = sequenceGaps(inserted.sequence.clips, 30);
assert.equal(gaps.length, 1);
assert.equal(gaps[0].start, 3);
assert.equal(gaps[0].end, 8);
assert.equal(gaps[0].duration, 5);

// Overlay, Title, Marker, and Shooting Region shifted by exact +5s
assert.equal(inserted.sequence.overlays?.[0].offset, 10);
assert.equal(inserted.sequence.titles?.[0].offset, 11);
assert.equal(inserted.sequence.markers?.[0].time, 11);
assert.equal(inserted.sequence.shooting?.tracks[0].regions[0].inFrame, 120 + 150);
assert.equal(inserted.sequence.shooting?.tracks[0].regions[0].outFrame, 240 + 150);

// Unlocked A1 voice split at 3s and right half shifted to 8s
const a1 = inserted.sequence.audio.filter((a) => (a.track ?? 0) === 0);
assert.equal(a1.length, 2);
assert.equal(a1[0].offset, 1);
assert.equal(a1[0].end, 2);
assert.equal(a1[1].offset, 8);
assert.equal(a1[1].start, 2);
assert.equal(a1[1].end, 6);

// LOCKED A2 BGM stays 100% intact and unsplit!
const a2 = inserted.sequence.audio.filter((a) => a.track === 1);
assert.equal(a2.length, 1);
assert.equal(a2[0].id, 'bgm-1');
assert.equal(a2[0].offset, 0);
assert.equal(a2[0].start, 0);
assert.equal(a2[0].end, 20);

// 2. selectClipsFromTime skips locked A2 BGM track
const forwardIds = selectClipsFromTime(inserted.sequence, 8);
assert.ok(forwardIds.includes(v1Layout[1].clip.id));
assert.ok(forwardIds.includes('ov-1'));
assert.ok(forwardIds.includes('t-1'));
assert.ok(forwardIds.includes(a1[1].id));
assert.ok(!forwardIds.includes('bgm-1'), 'Locked BGM must not be included in Select Forward');

// 3. Ripple Close Gap [3, 8] pulls everything unlocked back by exact -5s
const closed = rippleCloseGap(inserted.sequence, 3, 8);
assert.equal(closed.gapSeconds, 5);
const closedLayout = sequenceLayout(closed.sequence.clips, 30);
assert.equal(closedLayout[1].offset, 3);
assert.equal(closedLayout[2].offset, 6);
assert.equal(closed.sequence.overlays?.[0].offset, 5);
assert.equal(closed.sequence.titles?.[0].offset, 6);
assert.equal(closed.sequence.markers?.[0].time, 6);
assert.equal(closed.sequence.shooting?.tracks[0].regions[0].inFrame, 120);
// Locked BGM still untouched
const closedA2 = closed.sequence.audio.filter((a) => a.track === 1);
assert.equal(closedA2[0].offset, 0);
assert.equal(closedA2[0].end, 20);

// 4. Q / W Ripple Trim Head & Tail at Playhead (respects Locked BGM)
const trimHead = rippleTrimClipAtPlayhead(seq, 2, 'head');
assert.equal(trimHead.ok, true);
assert.equal(trimHead.trimmedSec, 2);
assert.equal(trimHead.newPlayhead, 0);
const headLayout = sequenceLayout(trimHead.sequence.clips, 30);
assert.equal(headLayout[0].clip.start, 2);
assert.equal(headLayout[0].duration, 4);
assert.equal(headLayout[1].offset, 4); // shifted left by -2s
assert.equal(trimHead.sequence.titles?.[0].offset, 4); // Title at 6s shifted to 4s
assert.equal(trimHead.sequence.audio.find((a) => a.id === 'bgm-1')?.offset, 0); // Locked BGM untouched

const trimTail = rippleTrimClipAtPlayhead(seq, 4, 'tail');
assert.equal(trimTail.ok, true);
assert.equal(trimTail.trimmedSec, 2);
assert.equal(trimTail.newPlayhead, 4);
const tailLayout = sequenceLayout(trimTail.sequence.clips, 30);
assert.equal(tailLayout[0].clip.end, 4);
assert.equal(tailLayout[1].offset, 4); // shifted left by -2s
assert.equal(trimTail.sequence.titles?.[0].offset, 4);
assert.equal(trimTail.sequence.audio.find((a) => a.id === 'bgm-1')?.offset, 0); // Locked BGM untouched

console.log('Pro-NLE Ripple Insert Gap, Ripple Close Gap, Q/W Ripple Trim, Track Lock isolation, and Select Forward passed.');

{
  const q:ProductionSequence={fps:30,resolution:'720p',ratio:'16:9',audio:[],
    clips:['a','b','c','d'].map(id=>({id,assetId:id,start:2,end:5,volume:1}))};
  q.clips[1].speed=1.5;
  const offsets=(sequence:ProductionSequence)=>sequenceLayout(sequence.clips,30).map(l=>l.offset);
  assert.deepEqual(offsets(moveV1ClipToOverlay(q,'b',9,1)),[0,3,6]);
  const kept=moveV1ClipToOverlay(q,'b',9,1,true);
  assert.deepEqual(offsets(kept),[0,5,8]);
  assert.equal(kept.overlays[0].offset,9);
  assert.equal(kept.overlays[0].track,1);
  const lifted=liftForGap(q,'b');
  assert.equal(lifted.gap.duration,2);
  assert.equal(lifted.sequence.overlays[0].disabled,true);
  assert.equal(liftForGap({...q,overlays:lifted.sequence.overlays},'b').track,'B2');
  assert(liftForGap({...q,trackStates:{B1:{locked:true},B2:{locked:true}}},'b').error);
  assert(liftForGap(q,'a').error);
  assert.deepEqual(offsets(q),[0,3,5,8]);
}
