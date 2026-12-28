import assert from 'node:assert/strict';
import {editingFixture,fiveTakes} from './editing-fixture';
import {emptyStudio,studioAssetIds,type ProductionSequence,type SequenceOverlay} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {editSpan,replaceClip,attributes} from '../src/models/editing';
import {chooseTakes,coverage,stackRows,stackSelection,stackTracks,unstackTracks} from '../src/models/audition';
import {activeComp,compSequence} from '../src/models/takeStack';
import {keepImportedPrompt,keepSessionPlan,sessionShooting} from '../src/models/sessionShooting';
import {promptText} from '../src/models/productionSession';
import {pictureSequence} from '../src/models/realtimeMix';
import {previewRecipe} from '../src/models/sequencePreview';

const store={snapshots:[],jobs:[]};
for(const fps of [24,30,29.97] as const){
  const {q,assets,time}=editingFixture(fps);
  const {options,chosen,rows}=fiveTakes(q,assets);
  const check=(seq:ProductionSequence)=>{
    const saved=JSON.parse(JSON.stringify(seq));
    validateStudio({...emptyStudio(),sequence:saved},assets);
    validateStudio({...emptyStudio(),sequence:compSequence(saved)},assets);
    assert.equal(editSpan(saved,'C').lo,120);
    return saved as ProductionSequence;
  };
  assert.equal(rows.length,5);
  for(const row of rows){
    const alt=check(chooseTakes(options,'B',{picture:`take:${row.id}`,sound:'Follow'},rows));
    assert.equal(compSequence(alt).clips[1].assetId,row.asset.id);
    assert.equal(editSpan(alt,'B').lo,72);
    assert.equal(editSpan(alt,'B').length,48);
  }
  const after=check(chosen),clip=after.clips[1];
  assert.equal(clip.takeStack!.ratings![1].mark,'Reject');
  assert.equal(clip.takeStack!.imports!.length,5);
  assert.equal(clip.takeStack!.comps.length,2);
  assert.deepEqual(clip.takeStack!.comps[0],options.clips[1].takeStack!.comps[0]);
  assert.equal(compSequence(after).clips[1].assetId,'B4');
  assert.equal(compSequence(after).audio.find(a=>a.audioPart?.embedded)?.assetId,'B6');
  assert.deepEqual(compSequence(compSequence(after)),compSequence(after));
  const original=check(chooseTakes(after,'B',{picture:'comp:1',sound:'Follow'},rows));
  assert.equal(compSequence(original).clips[1].assetId,'B');
  assert.ok(!compSequence(original).audio.some(a=>a.audioPart?.embedded));
  const audio=chooseTakes(options,'B',{picture:'Keep',sound:`take:${rows[4].id}`},rows);
  assert.deepEqual(previewRecipe(pictureSequence(compSequence(audio))),previewRecipe(pictureSequence(compSequence(options))));
  const missing=assets.map(a=>a.id==='B4'?{...a,generationPrompt:undefined}:a);
  const session=sessionShooting(after,'B',missing,store,rows[2].id);
  assert.equal(session.shot.bundle.draft.prompts.length,0);
  assert.equal(session.plan.directorState?.directionText,'');
  const updated=check(keepSessionPlan(keepImportedPrompt(after,session.shot,'Take 3 local direction'),session.shot,session.plan));
  assert.equal(sessionShooting(updated,'B',missing,store,rows[2].id).plan.directorState?.directionText,'Take 3 local direction');
  assert.equal(promptText(updated.clips[1].bundle!.draft.prompts[0]),'Shot B');
  assert.equal(sessionShooting(updated,'B',assets,store,rows[4].id).plan.directorState?.directionText,'Shot B6');
  const tooShort=replaceClip(options,'B',assets[4],assets,{mode:'Add as Take',keep:attributes}).sequence;
  const shortRows=stackRows(tooShort.clips[1].takeStack!,store,assets);
  const shortChoice=check(chooseTakes(tooShort,'B',{picture:`take:${shortRows[5].id}`,sound:'Follow'},shortRows));
  assert.deepEqual(compSequence(shortChoice).clips.slice(1,3).map(c=>[c.assetId,c.takePart?.frames]),[['B3',24],['B',24]]);
  const layer=(id:string,assetId:string,track:number,offset:number,n:number):SequenceOverlay=>({
    id,assetId,track,offset:time(offset),start:time(12),end:time(12+n),volume:.84,opacity:.55,disabled:track===1,x:3,
  });
  const staged={...q,overlayTrackCount:2,overlays:[layer('p1','B4',0,84,24),layer('p2','B5',1,68,48)]};
  const ids=['p2','B','p1'];
  const selection=stackSelection(staged,ids,assets);
  assert.deepEqual([selection.base.track,selection.start,selection.end],['V1',84,108]);
  for(const mode of ['Overlap','Align starts'] as const){
    const stacked=check(stackTracks(staged,ids,assets,mode,store));
    const c=stacked.clips[1],stack=c.takeStack!,r=stackRows(stack,store,assets);
    assert.equal(stacked.overlays?.length,0);
    const row=r.find(t=>t.asset.id==='B4')!;
    const coverageAt=coverage(c,row);
    assert.equal(coverageAt.start,mode==='Overlap'?36:24);
    assert.equal(coverageAt.available,24);
    const candidate=check(chooseTakes(stacked,'B',{picture:`take:${row.id}`,sound:'Follow'},r));
    const edited=activeComp(candidate.clips[1].takeStack!).segments.find(s=>s.takeId===row.id)!;
    assert.equal(edited.sourceInFrame,12);
    assert.equal(edited.startFrame,coverageAt.start);
    assert.deepEqual(check(unstackTracks(candidate,'B')),JSON.parse(JSON.stringify(staged)));
    const retained=unstackTracks(candidate,'B',true);
    assert.equal(retained.clips[1].takeStack?.active,'2');
    assert.ok(studioAssetIds({...emptyStudio(),sequence:candidate}).includes('B4'));
    assert.throws(()=>unstackTracks({...candidate,trackStates:{V2:{locked:true}}},'B'),/Unlock/);
    assert.throws(()=>unstackTracks({...candidate,overlays:[layer('new','B4',0,84,24)]},'B'),/occupied/);
    const invalid=structuredClone(candidate);
    invalid.clips[1].stackOrigin!.layers[0].clip.stackOrigin=structuredClone(c.stackOrigin);
    assert.throws(()=>check(invalid),/Invalid studio/);
  }
  assert.throws(()=>stackTracks({...staged,trackStates:{V3:{locked:true}}},ids,assets,'Overlap'),/Unlock/);
}
console.log('Audition passed • 5 Takes, Picture 3 and Audio 5, Comp recovery, prompt isolation, overlap timing, Reject, unstack and collision guards.');
