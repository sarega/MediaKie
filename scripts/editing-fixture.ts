import {emptyStudio,type ProductionAsset,type ProductionSequence,type SequenceClip} from '../src/models/assets';
import {applySession,planSession,type SessionCommand} from '../src/models/sessionCommands';
import {frameToSeconds,type SequenceFps} from '../src/models/timebase';
import {media} from './production-session-fixture';

export function editingFixture(fps:SequenceFps=24){
  const time=(frames:number)=>frameToSeconds(frames,fps);
  const assets:ProductionAsset[]=['A','B','C','B2','B3','B4','B5','B6'].map((id,i)=>({
    ...media(id,'video',time([144,120,192,72,24,144,144,144][i])),
    generationPrompt:{original:'Shot '+id}
  }));
  assets.push(media('ref','image'),media('dx','audio',time(120)),media('click','audio',time(6)));
  const clip=(id:string,n:number):SequenceClip=>({id,assetId:id,start:time(24),end:time(24+n),volume:1});
  let q:ProductionSequence={...emptyStudio().sequence,fps,resolution:'720p',
    clips:[clip('A',72),clip('B',48),clip('C',120)],
    audio:[{id:'sync',assetId:'click',start:0,end:time(6),volume:1,muted:false,offset:time(120)}]};
  function run(command:SessionCommand){q=applySession(q,planSession(q,assets,command));}
  run({op:'bundle.make',clipId:'B'});
  run({op:'media.add',clipId:'B',assetId:'ref',role:'Reference'});
  run({op:'prompt.save',clipId:'B',text:'B reference direction'});
  run({op:'audio.add',clipId:'B',department:'Dialogue',assetId:'dx',offset:0});
  return {q,assets,time};
}

import {replaceClip,attributes} from '../src/models/editing';
import {chooseTakes,markTake,stackRows} from '../src/models/audition';
export function fiveTakes(q:ProductionSequence,assets:ProductionAsset[]){
  let options=q;
  for(const id of ['B2','B4','B5','B6']){
    options=replaceClip(options,'B',assets.find(a=>a.id===id)!,assets,{mode:'Add as Take',keep:attributes}).sequence;
  }
  const b=options.clips[1],rows=stackRows(b.takeStack!,{snapshots:[],jobs:[]},assets);
  b.takeStack=markTake(markTake(b.takeStack!,rows[2].id,'Favorite'),rows[3].id,'Reject');
  const chosen=chooseTakes(options,'B',{picture:`take:${rows[2].id}`,sound:`take:${rows[4].id}`},rows);
  return {options,rows,chosen};
}
