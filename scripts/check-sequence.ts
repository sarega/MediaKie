import assert from 'node:assert/strict';
import {activeTitlesAt,audioTrackCountFor,clipDuration,clipFlipTransform,clipMotionTransformAt,clipOpacityAt,clipSourceTime,clipTransformAt,effectiveTransitionDuration,expandLinkedSelection,exportTitlesToSrt,findSnapTime,insertClipAtPlayhead,insertClipIntoGap,isTrackAudible,linkClips,moveSelectedClips,moveV1ClipOffset,overlayFrameAt,overlayFramesAt,overlayTrackCountFor,removeTransformKeyframeAt,selectClipsFromTime,timelineFilmstrip,parkedGapPreviewTime,sequenceGaps,sequenceSceneMarkers,sequenceLayout,sequenceFrameAt,sequenceTransitionAt,splitSequence,timelineTotalDuration,trimClip,timelineTimecode,timelineRuler,preservesLockedClips,underlayTrackCountFor,unlinkClips,upsertTransformKeyframe,videoTrackKey} from '../src/models/sequence';
import {autoPickTimelineFrames,buildTimelineGenInput,resolveGapFrames,resolveTimelineFrameAt,timelineGenModels} from '../src/models/timelineGenerate';
import {MODEL_REGISTRY} from '../src/models/registry';
import {COLOR_PRESETS,clipColorCssFilter,clipColorFfmpegFilter,clipVignetteCss,hasClipColor,normalizeClipColor} from '../src/models/colorPresets';
import {emptyStudio} from '../src/models/assets';
import {validateStudio} from '../src/models/production';
assert.equal(timelineTimecode(61.5,24),'01:01:12');
assert.equal(timelineTimecode(-1,24),'00:00:00');
assert.equal(timelineTimecode(120),'02:00');
assert.ok(timelineRuler(36000,30).ticks.length<=401);
assert.ok(timelineRuler(60,30).step*30>=72);
assert.deepEqual(timelineRuler(0,30).ticks,[0]);
const clips=[{id:'a',assetId:'red',start:1,end:3,volume:1},{id:'b',assetId:'blue',start:0,end:2,volume:1}];
const locked=[clips[0],{...clips[1],locked:true}];
assert.equal(preservesLockedClips(locked,[locked[1]]),false,'Ripple delete cannot move a locked clip');
assert.equal(preservesLockedClips(locked,[{...clips[0],end:2},locked[1]]),false,'Trim cannot shift a locked clip');
assert.equal(preservesLockedClips(locked,[...locked,clips[0]]),true,'Appending does not move locked clips');
assert.equal(preservesLockedClips(locked,[clips[0],{...clips[1],locked:false}]),true,'Unlock remains possible');
assert.equal(splitSequence(locked,3,24),locked,'Locked clips cannot split');
assert.deepEqual(sequenceLayout(clips).map(x=>x.offset),[0,2]);
assert.equal(sequenceFrameAt(clips,1,24)?.sourceTime,2);
assert.equal(sequenceFrameAt(clips,2,24)?.clip.id,'b','Cut belongs to the next clip');
assert.equal(sequenceFrameAt([{...clips[0],start:0,end:10.041667},clips[1]],241/24,24)?.clip.id,'b','Rounded metadata must not leave the playhead on the preceding clip');
assert.equal(sequenceFrameAt(clips,3,24)?.sourceTime,1);
assert.equal(sequenceFrameAt(clips,999,24)?.sourceTime,2-1/24);
assert.equal(sequenceFrameAt([],0,24),null);
const many=Array.from({length:30},(_,i)=>({...clips[0],id:String(i),start:5,end:7}));
assert.equal(sequenceFrameAt(many,47,24)?.clip.id,'23');assert.equal(sequenceFrameAt(many,47,24)?.sourceTime,6);
assert.equal(trimClip(clips[0],'start',9,4,24).start,3-1/24);
assert.equal(trimClip(clips[0],'end',99,4,24).end,4);
assert.equal(trimClip(clips[0],'start',NaN,4,24),clips[0]);
const split=splitSequence(clips,3,24);
assert.deepEqual(split.map(c=>[c.assetId,c.start,c.end]),[['red',1,3],['blue',0,1],['blue',1,2]]);
assert.equal(splitSequence(clips,2,24),clips,'Do not create zero-length clips at a cut');
assert.equal(sequenceLayout(split).at(-1)!.offset+1,4,'Split preserves total duration');
console.log('Sequence offsets, bounded frame trims, non-zero splits and duration passed.');

const fast={...clips[0],speed:2,flipX:true,flipY:true};
const slow={...clips[1],speed:0.5};
assert.equal(clipDuration(fast,24),1);
assert.equal(clipDuration(slow,24),4);
assert.equal(sequenceLayout([fast,slow],24)[1].offset,1);
assert.equal(sequenceFrameAt([fast,slow],0.5,24)?.sourceTime,2);
assert.equal(sequenceFrameAt([fast,slow],2,24)?.sourceTime,0.5);
assert.ok(Math.abs(clipSourceTime(fast,1,24)-(3-2/24))<1e-9);
assert.equal(clipDuration({...fast,start:0,end:241/24},24),121/24);
const fastSplit=splitSequence([fast,slow],0.5,24);
assert.deepEqual(fastSplit.slice(0,2).map(c=>[c.start,c.end,c.speed,c.flipX,c.flipY]),[[1,2,2,true,true],[2,3,2,true,true]]);
assert.equal(sequenceLayout(fastSplit,24)[2].offset,1);
assert.equal(trimClip(fast,'end',2.5,4,24).end,2.5);
assert.equal(preservesLockedClips([fast,{...slow,locked:true}],[{...fast,speed:1},{...slow,locked:true}],24),false);
assert.equal(timelineFilmstrip(fast,0,1920,24,{left:0,width:640})[1].sourceTime,1+2/24);
assert.equal(sequenceSceneMarkers([fast,slow],{red:[2],blue:[1]},24)[0].time,0.5);
assert.equal(sequenceSceneMarkers([fast,slow],{red:[2],blue:[1]},24)[1].time,3);
console.log('Speed-aware clip duration, split, trim, lock, filmstrip and cut-marker mapping passed.');

// Phase 1 MV & NLE core checks
const baseSeq={clips:[{id:'v1',assetId:'red',start:0,end:2,volume:1}],audio:[{id:'a1',assetId:'song',start:0,end:5,offset:1,volume:1,muted:false,track:2}],ratio:'16:9' as const,resolution:'720p' as const,fps:24 as const};
assert.equal(timelineTotalDuration(baseSeq),6,'Timeline extends to audio end');
assert.equal(timelineTotalDuration({...baseSeq,clips:[]}),6,'Audio-only timeline still has total duration');
assert.equal(audioTrackCountFor(baseSeq),3,'Audio track count follows highest track index + 1');
assert.equal(audioTrackCountFor({...baseSeq,audioTrackCount:5}),5,'Explicit audioTrackCount honored');
assert.equal(isTrackAudible('A1',{A1:{muted:true}}),false);
assert.equal(isTrackAudible('A2',{A1:{solo:true}}),false,'Non-solo track muted when another track is solo');
assert.equal(isTrackAudible('A1',{A1:{solo:true}}),true);
assert.equal(isTrackAudible('A1',{A1:{solo:true,muted:true}}),false,'Explicit mute overrides solo');
const faded={id:'f',assetId:'red',start:0,end:4,volume:1,fadeIn:1,fadeOut:1,scale:1.5,x:20,y:-10,muted:true};
assert.equal(clipOpacityAt(faded,0,4),0);
assert.equal(clipOpacityAt(faded,0.5,4),0.5);
assert.equal(clipOpacityAt(faded,2,4),1);
assert.equal(clipOpacityAt(faded,3.5,4),0.5);
assert.equal(clipFlipTransform({id:'d',assetId:'r',start:0,end:1,volume:1}),'scale(1, 1)');
assert.equal(clipFlipTransform({id:'d',assetId:'r',start:0,end:1,volume:1,flipX:true,flipY:true}),'scale(-1, -1)');
assert.ok(clipFlipTransform(faded).includes('translate(20%, -10%)'));
const splitFaded=splitSequence([faded],2,24);
assert.deepEqual(splitFaded.map(c=>[c.fadeIn,c.fadeOut,c.scale,c.x,c.muted]),[[1,undefined,1.5,20,true],[undefined,1,1.5,20,true]]);
console.log('Phase 1 MV duration, M/S track routing, fade opacity, pan/scale transform and split preservation passed.');

// Phase 2 checks: Transitions, V2 Overlays, Split transition cleanup
const trClip1={id:'t1',assetId:'red',start:0,end:2,volume:1};
const trClip2={id:'t2',assetId:'blue',start:0,end:2,volume:1,transitionIn:{type:'crossfade' as const,duration:0.5}};
assert.equal(effectiveTransitionDuration(trClip1,trClip2,24),0.5);
const trLayout=sequenceLayout([trClip1,trClip2],24);
assert.equal(trLayout[0].offset,0);
assert.equal(trLayout[1].offset,1.5,'Second clip overlaps outgoing clip by 0.5s');
assert.equal(trLayout[1].transitionInDuration,0.5);
const activeTrans=sequenceTransitionAt([trClip1,trClip2],1.75,24);
assert.ok(activeTrans&&activeTrans.type==='crossfade'&&Math.abs(activeTrans.progress-0.5)<1e-6,'Midpoint transition progress is 0.5');
assert.equal(sequenceTransitionAt([trClip1,trClip2],2.2,24),null);
const splitTrans=splitSequence([trClip1,trClip2],2.5,24);
assert.equal(splitTrans[1].transitionIn?.type,'crossfade','Left split half retains transitionIn');
assert.equal(splitTrans[2].transitionIn,undefined,'Right split half clears transitionIn');
const ov1={id:'ov1',assetId:'blue',start:0,end:2,offset:4,volume:1,opacity:0.75};
const ovSeq={clips:[trClip1],audio:[],overlays:[ov1],ratio:'16:9' as const,resolution:'720p' as const,fps:24 as const};
assert.equal(timelineTotalDuration(ovSeq),6,'Timeline duration extends to trailing V2 overlay');
assert.equal(overlayFrameAt([ov1],5,24)?.sourceTime,1);
assert.equal(overlayFrameAt([ov1],2,24),null);
console.log('Phase 2 crossfade layout, transition interpolation, split cleanup and V2 overlay checks passed.');

// Phase 3 checks: Color Grading Presets, CSS & FFmpeg filter mapping, split color preservation
assert.equal(COLOR_PRESETS.length,8,'8 look presets defined');
assert.equal(hasClipColor(undefined),false);
assert.equal(hasClipColor({exposure:0,saturation:0}),false);
assert.equal(hasClipColor({exposure:15}),true);
assert.equal(normalizeClipColor({exposure:999,blur:-5}).exposure,100);
assert.equal(normalizeClipColor({exposure:999,blur:-5}).blur,0);
assert.equal(clipColorCssFilter(undefined),undefined);
assert.ok(clipColorCssFilter({exposure:20,contrast:10,blur:2})?.includes('blur('));
assert.ok(clipVignetteCss({vignette:50})?.includes('radial-gradient'));
assert.equal(clipColorFfmpegFilter(undefined),'');
const cineFfmpeg=clipColorFfmpegFilter(COLOR_PRESETS.find(p=>p.id==='cinematic')!.values);
assert.ok(cineFfmpeg.includes('eq=')&&cineFfmpeg.includes('colorbalance=')&&cineFfmpeg.includes('unsharp=')&&cineFfmpeg.includes('vignette='));
const coloredClip={id:'col1',assetId:'red',start:0,end:4,volume:1,color:{exposure:20,saturation:-50}};
const splitColored=splitSequence([coloredClip],2,24);
assert.equal(splitColored[0].color?.saturation,-50);
assert.equal(splitColored[1].color?.exposure,20);
console.log('Phase 3 color presets, CSS/FFmpeg filter builders and split color preservation passed.');

// Phase 4 checks: Camera motion, T1 titles & fades, SRT export, audioMix/titles validation
const mot={id:'m1',assetId:'red',start:0,end:2,volume:1,motion:'zoom-in' as const};
assert.equal(clipMotionTransformAt(mot,0,2).scale,1);
assert.ok(clipMotionTransformAt(mot,2,2).scale>1.15,'zoom-in interpolates scale up to ~1.16');
assert.ok(clipMotionTransformAt({...mot,motion:'pan-left'},2,2).x>5,'pan-left moves camera left (image shifts +x, matching Native Metal & FFmpeg Export)');
const titlesFixture=[
  {id:'t1',text:'สวัสดี MV',offset:1,duration:3,style:'lyric-pill' as const,fadeIn:0.5,fadeOut:0.5},
  {id:'t0',text:'Opening',offset:0,duration:1,style:'center-title' as const},
];
assert.equal(activeTitlesAt(titlesFixture,1.25)[0].opacity,0.5,'Title fadeIn computes half opacity');
assert.equal(activeTitlesAt(titlesFixture,5).length,0);
assert.equal(timelineTotalDuration({clips:[],audio:[],titles:titlesFixture,fps:24}),4,'Timeline extends to title end');
const srtOut=exportTitlesToSrt(titlesFixture);
assert.ok(srtOut.startsWith('1\n00:00:00,000 --> 00:00:01,000\nOpening\n\n2\n00:00:01,000 --> 00:00:04,000\nสวัสดี MV'));
const st4=emptyStudio();
st4.sequence.clips=[{id:'vc1',assetId:'red',start:0,end:2,volume:1,motion:'zoom-out'}];
st4.sequence.audio=[{id:'ac1',assetId:'music',start:0,end:2,offset:0,volume:1,muted:false,eqPreset:'voice'}];
st4.sequence.titles=titlesFixture;
st4.sequence.audioMix={duckMusicUnderVoice:true,normalizeLoudness:true};
validateStudio(st4,[
  {id:'red',name:'Red',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/red.mp4',metadata:{duration:2}},
  {id:'music',name:'Music',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'',url:'/library/music.wav',metadata:{duration:2}},
]);
assert.throws(()=>validateStudio({...st4,sequence:{...st4.sequence,titles:[{id:'bad',text:' ',offset:0,duration:1,style:'lyric-pill'}]}},[{id:'red',name:'Red',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/red.mp4',metadata:{duration:2}},{id:'music',name:'Music',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'',url:'/library/music.wav',metadata:{duration:2}}]));
console.log('Phase 4 camera motion, active titles, SRT export and Phase 4 studio validation passed.');

// Keyframe transform interpolation, upsert/remove, split & validation
const kfClip={id:'kf1',assetId:'red',start:0,end:4,volume:1,keyframes:[{time:0,scale:1,x:0,y:0},{time:2,scale:2,x:20,y:-10}]};
assert.equal(clipTransformAt(kfClip,1,4).scale,1.5,'Midpoint linearly interpolates scale');
assert.equal(clipTransformAt(kfClip,1,4).x,10,'Midpoint linearly interpolates x');
assert.equal(clipTransformAt(kfClip,3,4).scale,2,'Clamps to last keyframe after final time');
const kfsUp=upsertTransformKeyframe(kfClip.keyframes,{time:1,scale:1.25,x:5,y:5},24);
assert.equal(kfsUp.length,3);
assert.equal(removeTransformKeyframeAt(kfsUp,1,24)?.length,2);
const splitKf=splitSequence([kfClip],1,24);
assert.equal(splitKf[0].keyframes?.at(-1)?.scale,1.5,'Left split preserves interpolated boundary keyframe');
assert.equal(splitKf[1].keyframes?.[0]?.scale,1.5,'Right split starts with interpolated keyframe at time 0');
assert.equal(splitKf[1].keyframes?.[1]?.time,1,'Right split shifts remaining keyframes by -splitRel');
const stKf={...st4,sequence:{...st4.sequence,clips:[{id:'vc1',assetId:'red',start:0,end:2,volume:1,keyframes:[{time:0,scale:1,x:0,y:0},{time:2,scale:1.5,x:10,y:-10}]}]}};
validateStudio(stKf,[
  {id:'red',name:'Red',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/red.mp4',metadata:{duration:2}},
  {id:'music',name:'Music',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'',url:'/library/music.wav',metadata:{duration:2}},
]);

// Generate at Playhead helpers: insertClipAtPlayhead (V1 end / mid-split / V2 overlay) & frame resolution
{
  const redAsset={id:'red',name:'Red',kind:'video' as const,role:'video' as const,source:'imported' as const,tags:[],createdAt:'',url:'/library/red.mp4',metadata:{duration:4}};
  const genAsset={id:'gen1',name:'Gen Clip',kind:'video' as const,role:'video' as const,source:'generated' as const,tags:[],createdAt:'',url:'/library/gen1.mp4',metadata:{duration:3}};
  const baseSeq={...st4.sequence,clips:[{id:'c1',assetId:'red',start:1,end:4,volume:1,speed:2}]}; // duration 1.5s
  const resolvedBefore=resolveTimelineFrameAt(baseSeq,[redAsset],1.5,'before');
  assert.ok(resolvedBefore&&resolvedBefore.sourceTime>3.8,'Start frame before end resolves trimmed+speed-scaled source time (~3.96s)');
  const picks=autoPickTimelineFrames(baseSeq,[redAsset],1.5,3);
  assert.equal(picks.length,2,'Auto-pick selects end and midpoint from single clip without duplicates');
  const appended=insertClipAtPlayhead(baseSeq,genAsset,1.5,'V1');
  assert.deepEqual(appended.sequence.clips.map(c=>c.assetId),['red','gen1'],'Append at end of V1');
  const fullSeq={...st4.sequence,clips:[{id:'c1',assetId:'red',start:0,end:4,volume:1}]};
  const midInserted=insertClipAtPlayhead(fullSeq,genAsset,2,'V1');
  assert.deepEqual(midInserted.sequence.clips.map(c=>c.assetId),['red','gen1','red'],'Mid-clip V1 insert splits and splices cleanly');
  const v2Inserted=insertClipAtPlayhead(fullSeq,genAsset,1.25,'V2');
  assert.equal(v2Inserted.sequence.overlays?.length,1,'V2 insert places clip on B-Roll overlay without modifying V1');
  assert.equal(v2Inserted.sequence.overlays?.[0].offset,1.25);
  console.log('Generate at Playhead insertClipAtPlayhead, resolveTimelineFrameAt and autoPickTimelineFrames passed.');
}
assert.throws(()=>validateStudio({...stKf,sequence:{...stKf.sequence,clips:[{id:'vc1',assetId:'red',start:0,end:2,volume:1,keyframes:[{time:0,scale:9,x:0,y:0}]}]}},[{id:'red',name:'Red',kind:'video',role:'video',source:'imported',tags:[],createdAt:'',url:'/library/red.mp4',metadata:{duration:2}},{id:'music',name:'Music',kind:'audio',role:'music',source:'imported',tags:[],createdAt:'',url:'/library/music.wav',metadata:{duration:2}}]));
console.log('Transform keyframes: interpolation, upsert/remove, split preservation and studio validation passed.');

// V1 Gaps, Snap toggle / Playhead snapping, Fill Gap (Start + End Frame) & Multi-track Above/Below Video
{
  const assetA={id:'a1',name:'Opening',kind:'video' as const,role:'video' as const,source:'imported' as const,tags:[],createdAt:'',url:'/library/a1.mp4',metadata:{duration:5}};
  const assetB={id:'b1',name:'Ending',kind:'video' as const,role:'video' as const,source:'imported' as const,tags:[],createdAt:'',url:'/library/b1.mp4',metadata:{duration:5}};
  const assetFill={id:'f1',name:'AI Bridge',kind:'video' as const,role:'video' as const,source:'generated' as const,tags:[],createdAt:'',url:'/library/f1.mp4',metadata:{duration:3}};
  const gapClips=[
    {id:'c1',assetId:'a1',start:0,end:4,volume:1},
    {id:'c2',assetId:'b1',start:1,end:5,volume:0.6},
  ];
  // Pull c2 right from 4s to 7s to create a 3s gap
  const spread=moveV1ClipOffset(gapClips,'c2',7,24);
  assert.equal(spread[1].offset,7,'Dragging trailing V1 clip right sets explicit offset');
  const gaps=sequenceGaps(spread,24);
  assert.equal(gaps.length,1,'Detects single 3s gap between c1 and c2');
  assert.equal(gaps[0].start,4);
  assert.equal(gaps[0].end,7);
  assert.equal(gaps[0].duration,3);
  assert.equal(sequenceFrameAt(spread,4,24),null,'Playback starts the gap at its real in-point');
  assert.equal(sequenceFrameAt(spread,parkedGapPreviewTime(gaps,4,24),24)?.sourceTime,95/24);
  assert.equal(parkedGapPreviewTime(gaps,4+1/24,24),4+1/24);
  assert.equal(parkedGapPreviewTime(gaps,7,24),7);
  assert.equal(parkedGapPreviewTime([],4,24),4);
  const ntsc=30000/1001;
  const single=sequenceGaps([{...gapClips[0],end:60/ntsc,speed:2},{...gapClips[1],offset:31/ntsc}],ntsc);
  assert.equal(parkedGapPreviewTime(single,30/ntsc,ntsc),29/ntsc);
  assert.equal(parkedGapPreviewTime(single,31/ntsc,ntsc),31/ntsc);
  assert.equal(sequenceFrameAt(spread,5.5,24),null,'sequenceFrameAt returns null inside a V1 gap');
  assert.equal(sequenceFrameAt(spread,7.5,24)?.clip.id,'c2','sequenceFrameAt resumes on c2 after gap');

  // Resolve Start Frame (last frame of c1) + End Frame (first frame of c2)
  const gapSeq={...emptyStudio().sequence,clips:spread};
  const resolvedGap=resolveGapFrames(gapSeq,[assetA,assetB],5.5,gaps[0]);
  assert.ok(resolvedGap.startFrame&&Math.abs(resolvedGap.startFrame.sourceTime-(4-1/24))<0.01,'Start frame is last frame of preceding clip');
  assert.ok(resolvedGap.endFrame&&Math.abs(resolvedGap.endFrame.sourceTime-1)<0.01,'End frame is first frame of following clip');
  const fillModels=timelineGenModels('fill-gap',MODEL_REGISTRY);
  assert.ok(fillModels.length>0,'Fill Gap mode exposes end-frame-capable video models');
  const fillParams=buildTimelineGenInput(fillModels[0],'fill-gap',{startFrameUrl:'/start.png',endFrameUrl:'/end.png',duration:3,aspectRatio:'16:9'});
  assert.ok(Object.values(fillParams).includes('/start.png')&&Object.values(fillParams).includes('/end.png'),'Fill Gap builds both start and end frame inputs');

  // Insert generated bridge clip into the gap
  const filled=insertClipIntoGap(gapSeq,assetFill,gaps[0].start,gaps[0].end);
  assert.deepEqual(filled.sequence.clips.map(c=>c.assetId),['a1','f1','b1'],'Fill clip splices cleanly between c1 and c2');
  assert.equal(sequenceGaps(filled.sequence.clips,24).length,0,'Exact-length fill clip closes the gap completely');

  // Playhead & clip snapping with Snap ON vs OFF
  const targets=[0,2.5,4,7,11];
  const snappedOn=findSnapTime(2.53,targets,100,24,true);
  assert.equal(snappedOn.time,2.5,'Snap ON snaps playhead to nearby marker/edge');
  assert.equal(snappedOn.snappedTo,2.5);
  const snappedOff=findSnapTime(2.53,targets,100,24,false);
  assert.notEqual(snappedOff.time,2.5,'Snap OFF allows free positioning without snapping');
  assert.equal(snappedOff.snappedTo,null);

  // Multi-track video (Above V2/V3 + Below B1/B2) & z-order validation
  const multiSeq={
    ...emptyStudio().sequence,
    clips:spread,
    overlayTrackCount:2,
    underlayTrackCount:1,
    overlays:[
      {id:'ovTop',assetId:'a1',start:0,end:3,offset:4,volume:1,track:1,opacity:1},
      {id:'ovBelow',assetId:'b1',start:0,end:3,offset:4,volume:1,track:-1,opacity:1},
    ],
  };
  assert.equal(overlayTrackCountFor(multiSeq),2);
  assert.equal(underlayTrackCountFor(multiSeq),1);
  assert.equal(videoTrackKey(1),'V3');
  assert.equal(videoTrackKey(-1),'B1');
  const zFrames=overlayFramesAt(multiSeq.overlays,5,24);
  assert.deepEqual(zFrames.map(f=>f.track),[-1,1],'Active video layers sort bottom-to-top (B1 -> V3)');
  const multiStudio={...emptyStudio(),sequence:multiSeq};
  validateStudio(multiStudio,[assetA,assetB]);
  console.log('V1 gaps, Snap ON/OFF, Fill Gap (Start+End Frame) and multi-track Above/Below video passed.');

  // Multi-select, Select Forward, Link/Unlink & synchronized multi-clip move (V1 + Overlay + Audio)
  const audioAsset={id:'au1',name:'Voice',kind:'audio' as const,role:'voice' as const,source:'imported' as const,tags:[],createdAt:'',url:'/library/au1.m4a',metadata:{duration:6}};
  const syncSeq={
    ...emptyStudio().sequence,
    clips:[
      {id:'v1',assetId:'a1',start:0,end:4,volume:1},
      {id:'v2',assetId:'b1',start:0,end:4,volume:1},
      {id:'v3',assetId:'a1',start:0,end:3,volume:1},
    ],
    overlays:[{id:'ov1',assetId:'b1',start:0,end:3,offset:4,volume:1,track:0,opacity:1}],
    audio:[
      {id:'a_early',assetId:'au1',start:0,end:3,offset:0,volume:1,muted:false,track:0},
      {id:'a_sync',assetId:'au1',start:0,end:4,offset:4,volume:1,muted:false,track:1},
    ],
  };
  // Link v2 and a_sync together
  const linked=linkClips(syncSeq,['v2','a_sync']);
  assert.ok(linked.clips[1].groupId&&linked.clips[1].groupId===linked.audio[1].groupId,'linkClips assigns shared groupId across video and audio');
  assert.deepEqual(new Set(expandLinkedSelection(linked,['v2'])),new Set(['v2','a_sync']),'Selecting one linked clip expands to its linked audio partner');
  // Select forward from playhead t=4s selects v2, v3, ov1, a_sync (NOT v1 or a_early)
  const fwd=selectClipsFromTime(linked,4);
  assert.deepEqual(new Set(fwd),new Set(['v2','v3','ov1','a_sync']),'Select forward grabs all video, overlay and audio clips from playhead onward');
  // Move selected forward clips right by +3s in sync
  const shifted=moveSelectedClips(linked,fwd,3);
  const shiftedLayout=sequenceLayout(shifted.clips,24);
  assert.equal(shiftedLayout[0].offset,0,'Unselected v1 stays at 0s');
  assert.equal(shiftedLayout[1].offset,7,'Selected v2 shifts from 4s to 7s');
  assert.equal(shiftedLayout[2].offset,11,'Selected v3 shifts from 8s to 11s');
  assert.equal(shifted.overlays?.[0].offset,7,'Selected overlay shifts in sync to 7s');
  assert.equal(shifted.audio[0].offset,0,'Unselected early audio stays at 0s');
  assert.equal(shifted.audio[1].offset,7,'Selected audio shifts in sync to 7s');
  validateStudio({...emptyStudio(),sequence:shifted},[assetA,assetB,audioAsset]);
  // Unlink clears groupId
  const unlinked=unlinkClips(shifted,['v2']);
  assert.equal(unlinked.clips[1].groupId,undefined);
  assert.equal(unlinked.audio[1].groupId,undefined);
  console.log('Multi-select, Select Forward, Link/Unlink and synchronized multi-clip move passed.');
}
