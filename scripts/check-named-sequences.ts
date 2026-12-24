import assert from 'node:assert/strict';
import {emptyStudio,studioAssetIds,type ProductionAsset} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
import {
  MASTER_SEQUENCE_ID,
  assembleMasterCut,
  createSceneAndSequence,
  listStudioSequences,
  newSequence,
  openSceneSequence,
  renameSceneWithSequence,
  sceneSequenceId,
  sequenceIdentity,
  switchSequence,
} from '../src/models/namedSequences';
const asset:ProductionAsset={id:'a',name:'still',kind:'image',role:'other',tags:[],url:'/library/test.png',source:'imported',createdAt:'',metadata:{}};
const old=emptyStudio();
old.sequence.clips.push({id:'c',assetId:'a',start:0,end:4,volume:1});
const fresh=newSequence(old,'second','Teaser');
assert.equal(sequenceIdentity(fresh).name,'Teaser');
assert.equal(fresh.sequence.clips.length,0);
assert.equal(fresh.savedSequences?.[0].sequence.clips.length,1);
assert.deepEqual(studioAssetIds(fresh),['a'],'Inactive edits protect their assets');
validateStudio(fresh,[asset]);
assert.throws(()=>validateStudio(fresh,[]));
const again=switchSequence(fresh,'main');
assert.deepEqual(again.sequence,old.sequence);
assert.equal(again.savedSequences?.[0].name,'Teaser');
assert.deepEqual(switchSequence(again,'second'),fresh);
assert.throws(()=>validateStudio({...fresh,savedSequences:[...fresh.savedSequences!,fresh.savedSequences![0]]},[asset]));

// Scene <-> Timeline linking & Master Cut assembly
let s = createSceneAndSequence(emptyStudio(), 's1', 'Opening Alley');
assert.equal(s.scenes.length, 1);
assert.equal(sequenceIdentity(s).id, sceneSequenceId('s1'));
assert.equal(sequenceIdentity(s).name, 'Opening Alley');
s = { ...s, sequence: { ...s.sequence, clips: [{ id: 'c1', assetId: 'a', start: 0, end: 3, volume: 1 }] } };

s = createSceneAndSequence(s, 's2', 'Rooftop Chase');
assert.equal(s.scenes.length, 2);
assert.equal(sequenceIdentity(s).id, sceneSequenceId('s2'));
s = { ...s, sequence: { ...s.sequence, clips: [{ id: 'c2', assetId: 'a', start: 0, end: 5, volume: 1 }] } };

// Renaming a scene syncs its linked sequence name
s = renameSceneWithSequence(s, 's1', 'Opening Rain Alley');
const listed = listStudioSequences(s);
assert.equal(listed.find((e) => e.id === sceneSequenceId('s1'))?.name, 'Opening Rain Alley');
assert.equal(listed.find((e) => e.id === sceneSequenceId('s1'))?.kind, 'scene');

// Opening an existing scene switches to it with its clips intact
s = openSceneSequence(s, 's1');
assert.equal(sequenceIdentity(s).id, sceneSequenceId('s1'));
assert.equal(s.sequence.clips.length, 1);

// Assemble Master Cut combines both scenes non-destructively with boundary markers
const assembled = assembleMasterCut(s, [sceneSequenceId('s1'), sceneSequenceId('s2')], 'Master Cut');
assert.equal(assembled.assembledCount, 2);
assert.equal(assembled.totalDurationSec, 8);
assert.equal(sequenceIdentity(assembled.studio).id, MASTER_SEQUENCE_ID);
assert.equal(assembled.studio.sequence.clips.length, 2);
assert.equal(assembled.studio.sequence.clips[0].offset, 0);
assert.equal(assembled.studio.sequence.clips[1].offset, 3);
assert.equal(assembled.studio.sequence.markers?.length, 2);
assert.equal(assembled.studio.sequence.markers?.[0].label, 'Opening Rain Alley');
assert.equal(assembled.studio.sequence.markers?.[1].label, 'Rooftop Chase');
validateStudio(assembled.studio, [asset]);

console.log('Named sequence isolation, Scene-Timeline linking, and Master Cut assembly passed');
