import assert from 'node:assert/strict';
import {centeredSliderPosition,centeredSliderValue,clipSpeedRange,clipVolumeRange,normalizeClipParameter,validClipParameter} from '../src/models/clipControls';
import {clipDuration,sequenceFrameAt} from '../src/models/sequence';
const clip={id:'clip',assetId:'asset',start:0,end:2,volume:1};
assert.equal(clipSpeedRange.min,0.1);assert.equal(clipSpeedRange.max,8);
assert.equal(normalizeClipParameter(1.374,clipSpeedRange),1.37);
assert.equal(normalizeClipParameter(1.376,clipSpeedRange),1.38);
assert.equal(normalizeClipParameter(-10,clipSpeedRange),0.1);
assert.equal(normalizeClipParameter(100,clipSpeedRange),8);
assert.equal(normalizeClipParameter(NaN,clipSpeedRange),1);
assert.equal(normalizeClipParameter(0.373,clipVolumeRange),0.37);
assert.equal(normalizeClipParameter(-1,clipVolumeRange),0);
assert.equal(normalizeClipParameter(9,clipVolumeRange),2);
assert.ok(validClipParameter(1.3715,clipSpeedRange),'Backend retains numeric values for future interpolation');
assert.ok(validClipParameter(0.3724,clipVolumeRange));
assert.ok(!validClipParameter('1',clipSpeedRange));
assert.ok(!validClipParameter(0,clipSpeedRange));
assert.ok(!validClipParameter(8.001,clipSpeedRange));
assert.ok(!validClipParameter(Infinity,clipVolumeRange));
assert.equal(clipDuration({...clip,speed:0.1},24),20);
assert.equal(clipDuration({...clip,speed:8},24),0.25);
assert.ok(Math.abs(sequenceFrameAt([{...clip,speed:1.37}],0.5,24)!.sourceTime-0.685)<1e-9);
console.log('Continuous numeric speed and gain, supported ranges, normalization, and speed-aware timeline mapping passed.');

assert.equal(centeredSliderPosition(0.1,clipSpeedRange),0);
assert.equal(centeredSliderPosition(1,clipSpeedRange),50);
assert.equal(centeredSliderPosition(8,clipSpeedRange),100);
assert.equal(centeredSliderValue(25,clipSpeedRange),0.55);
assert.equal(centeredSliderValue(75,clipSpeedRange),4.5);
assert.ok(centeredSliderPosition(0.5,clipSpeedRange)>20,'Slow speeds have useful track space');
assert.equal(centeredSliderValue(50,clipSpeedRange),1);
for(let i=10;i<=800;i++){
 const speed=i/100;
 const domPosition=Number(centeredSliderPosition(speed,clipSpeedRange).toFixed(2));
 assert.equal(centeredSliderValue(domPosition,clipSpeedRange),speed,'Every 0.01x speed survives slider position round-trip');
}
console.log('Centered speed slider: equal slow/fast travel, exact normal midpoint and all 791 fine-grained speeds passed.');
