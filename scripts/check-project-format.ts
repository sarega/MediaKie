import assert from 'node:assert/strict';
import {emptyStudio} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {ADVANCED_RATIOS,DCI_RASTERS,projectDimensions,projectFormatError,ratioFromDimensions,parseProjectRatio,previewDimensions,frameSizeError} from '../src/models/projectFormat';
import {generationRatioChoice} from '../src/models/generationRatio';
import {SUPPORTED_MODELS} from '../src/types';
import {buildTimelineGenInput} from '../src/models/timelineGenerate';
import {newSequence} from '../src/models/namedSequences';

const q=emptyStudio().sequence;
assert.equal(q.ratio,'16:9');
assert.deepEqual(projectDimensions(q),{width:1280,height:720});
assert.deepEqual(projectDimensions({...q,ratio:'4:3',resolution:'1080p'}),{width:1440,height:1080});
assert.equal(parseProjectRatio('2.39:1'),'239:100');
assert.equal(parseProjectRatio('48:9'),'16:3');
for(const s of ['0:1','1:0','17:1','NaN:9','16:9:3','-1:1','  ','99999999:1'])assert.equal(parseProjectRatio(s),null,s);
for(const p of ADVANCED_RATIOS){
  // All format presets work at the default resolution.
  assert.equal(projectFormatError({...q,ratio:p.ratio}),null,p.label);
  const dims=previewDimensions(p.ratio,720);
  assert.ok(Math.max(dims.width,dims.height)<=1920);
}
for(const p of [...DCI_RASTERS,{width:5760,height:1080},{width:3840,height:1024}]){
  const frameSize={width:p.width,height:p.height};
  const sequence={...q,frameSize,ratio:ratioFromDimensions(p.width,p.height)};
  assert.equal(projectFormatError(sequence),null);
  assert.deepEqual(projectDimensions(sequence),frameSize);
  const studio={...emptyStudio(),sequence};
  validateStudio(JSON.parse(JSON.stringify(studio)),[]);
  const next=newSequence(studio,'second','Second');
  assert.deepEqual(next.sequence.frameSize,frameSize,'new sequence must preserve exact frame size');
}
for(const f of [{width:101,height:100},{width:32768,height:1080},{width:16384,height:16384},{width:64,height:2048}])assert.ok(frameSizeError(f));
assert.ok(projectFormatError({...q,frameSize:{width:3840,height:1024}}),'reject mismatching ratio');
assert.throws(()=>validateStudio({...emptyStudio(),sequence:{...q,ratio:'arbitrary'}},[]));
const wan=SUPPORTED_MODELS.find(m=>m.id==='wan/3-0-video'&&m.category==='image-to-video')!;
const veo=SUPPORTED_MODELS.find(m=>m.id==='veo-3.1'&&m.category==='image-to-video')!;
for(const model of [wan,veo]){
  assert.ok(model);
  const choice=generationRatioChoice(model.params,'16:3',true)!;
  assert.ok(choice&&!choice.matchesProject);
  const params=buildTimelineGenInput(model,'start-frame',{startFrameUrl:'https://example.invalid/frame.png',aspectRatio:'16:3'});
  assert.equal(params[choice.key],choice.value);
  assert.ok(model.params.find(p=>p.key===choice.key)?.options?.some(o=>o.value===params[choice.key]));
}
assert.equal(generationRatioChoice(veo.params,'32:18',true)?.value,'16:9');
assert.equal(generationRatioChoice(veo.params,'16:9',true,'9:16')?.value,'9:16');
assert.equal(generationRatioChoice(veo.params,'16:3',false)?.value,'16:9');
console.log('Project format: legacy 16:9, 4:3, cinema and DCI rasters, event panorama, exact-size persistence, validation, model-safe choices passed.');
