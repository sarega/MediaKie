import assert from 'node:assert/strict';
import {emptyStudio} from '../src/models/assets';
import {previewRecipe,previewRecipeSignature,sequencePreviewProtocol,previewContractError,previewDurationMatches,previewRestartMessage} from '../src/models/sequencePreview';
import {sequenceDuration} from '../src/models/sequence';

const clip={id:'clip',assetId:'asset',start:0,end:10,volume:1};
const normal={...emptyStudio().sequence,clips:[clip]};
const slow={...normal,clips:[{...clip,speed:0.5}]};
const fast={...normal,clips:[{...clip,speed:2}]};
assert.notEqual(previewRecipeSignature(slow),previewRecipeSignature(normal));
assert.notEqual(previewRecipeSignature(fast),previewRecipeSignature(slow));
const duration=sequenceDuration(slow.clips,slow.fps);
assert.equal(duration,20);
const job={status:'completed',url:'/preview.mp4',recipeSignature:previewRecipeSignature(slow),previewProtocol:sequencePreviewProtocol,renderedDuration:20};
assert.equal(previewContractError(job,slow,duration),null);
assert.equal(previewContractError({...job,previewProtocol:undefined},slow,duration),previewRestartMessage);
assert.equal(previewContractError({...job,previewProtocol:sequencePreviewProtocol-1},slow,duration),previewRestartMessage);
assert.ok(previewContractError({...job,recipeSignature:previewRecipeSignature(normal)},slow,duration));
assert.ok(previewContractError({...job,renderedDuration:10},slow,duration));
assert.ok(previewContractError({...job,renderedDuration:NaN},slow,duration));
assert.equal(previewContractError({...job,status:'rendering',url:undefined,renderedDuration:undefined},slow,duration),null);
assert.equal(previewDurationMatches(20.021,20,24),true,'Allow small AAC/container padding');
assert.equal(previewDurationMatches(10,20,24),false);
assert.equal(previewDurationMatches('20',20,24),false);
console.log('Preview protocol, retimed recipe identity, duration verification and stale-server rejection passed.');

import {inspectCadence} from '../src/models/timelineClock';
import {nativeLiveSegments} from '../src/models/macMonitor';
import {directPlaybackPlan} from '../src/models/directPlayback';
import type {ProductionAsset} from '../src/models/assets';
const sources=[{id:'asset',kind:'video',url:'/library/source.mp4',metadata:{fps:30}},
  {id:'bed',kind:'audio',url:'/library/bed.wav',metadata:{}}] as ProductionAsset[];
assert.equal(inspectCadence(normal,sources).suggested,30);
const missing=[{...sources[0],metadata:{}}];
assert.equal(inspectCadence(normal,missing).suggested,undefined);
const renderPlan=(q:typeof normal)=>nativeLiveSegments(directPlaybackPlan(q,sources).layers,q.fps,q.ratio);
assert.ok(renderPlan(normal)?.every(x=>'style' in x && x.style.fps===24));
const sameRate={...normal,fps:30 as const};
assert.ok(renderPlan(sameRate)?.every(x=>!('style' in x)));
const bed={id:'a',assetId:'bed',start:0,end:4,offset:2,muted:false,track:0,volume:0.4};
const live=renderPlan({...sameRate,audio:[bed]});
assert.ok(live?.some(x=>'style' in x&&x.style.audio&&x.style.gain===0.4));
assert.equal(renderPlan({...sameRate,audio:[{...bed,offset:9}]}),null);
assert.equal(directPlaybackPlan({...sameRate,audio:[bed],audioMix:{normalizeLoudness:true}},sources).fallback,'Master mix');
console.log('Source cadence, native frame grid, live audio gain and offline mix routing passed.');

import {pictureSequence,realtimeMix} from '../src/models/realtimeMix';
const complex={...sameRate,audio:[{...bed,eqPreset:'voice' as const}],audioMix:{duckMusicUnderVoice:true},
  titles:[{id:'t',offset:0,duration:2,text:'Title',style:'center-title' as const}]};
const adjusted={...complex,clips:[{...clip,volume:2,audioPan:-75}],audio:[{...complex.audio[0],muted:true,audioPan:100}]};
assert.equal(previewRecipeSignature(pictureSequence(complex)),previewRecipeSignature(pictureSequence(adjusted)));
assert.notEqual(previewRecipeSignature(complex),previewRecipeSignature(adjusted));
assert.equal(realtimeMix(complex,sources).stems,realtimeMix(adjusted,sources).stems);
assert.deepEqual(JSON.parse(realtimeMix(adjusted,sources).controls),{values:[[2,-75],[0,100]],duck:true});
console.log('Title, EQ and ducking keep a stable native picture and stem identity during mixer edits.');
const moved={...complex,audio:[{...bed,start:0.1,end:0.5,offset:0.25,track:1,fadeIn:0.1}]};
const silentPicture={...complex,audio:[]};
assert.equal(previewRecipeSignature(pictureSequence(moved)),previewRecipeSignature(pictureSequence(silentPicture)));
assert.notEqual(realtimeMix(moved,sources).stems,realtimeMix(complex,sources).stems);
const tail={...moved,audio:[{...moved.audio[0],offset:120}]};
assert.equal(previewRecipeSignature(pictureSequence(tail)),previewRecipeSignature(pictureSequence(silentPicture)));
assert.deepEqual(previewRecipe(pictureSequence(tail)).audio,[]);

const split={...complex,audio:[{...bed,end:1},{...bed,id:'split',offset:3,start:1,track:1}]};
const paste={...split,audio:[...split.audio,{...bed,id:'paste',offset:60,assetId:'new'}]};
for(const edit of [moved,split,paste,tail,silentPicture,{...paste,audioMix:{normalizeLoudness:true}}]){
  assert.equal(previewRecipeSignature(pictureSequence(edit)),previewRecipeSignature(pictureSequence(complex)));
  assert.notEqual(previewRecipeSignature(edit),previewRecipeSignature(complex));
}
console.log('Cut, move, paste, delete, change tracks and extend audio beyond picture without changing the video job.');
