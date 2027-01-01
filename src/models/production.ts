import {isProjectRatio,projectFormatError} from './projectFormat';
import {validExplainer} from './explainer';
import {motionRevisions,validMotionMedia} from './motionData';
import {validMotionSource} from './motion';
import {validateWorkshop} from './cameraLab';
import {validateGuides} from './guideData';
import {validateSetLinks} from './setPresets';
import {validateBoard} from './storyBoard';
import {shotDesigns, validateDevelopment, withdrawn} from './workshopDesign';
import {validSound,routes,validateSoundSlots,soundSlots} from './audioEdit';
import {emptyStudio,type SequenceAudio} from './assets';
import {validAudioKeys,validVisual,validCurve} from './automation';
import {validSession,validPrompts} from './sessionValidation';
import {validateStoryGraph} from './storyHierarchy';
import {SUPPORTED_FPS,fpsExact} from './timebase';
import {isPictureTrack,maxOverlayClips,maxPrimaryClips,maxOverlayTracks,maxVideoTracks} from './videoTracks';
import {isShootingTarget,validPlan} from './shooting';
import {type ProductionStudio, type ProductionAsset, AUDIO_EQ_PRESETS, CLIP_MOTIONS, CLIP_TRANSITIONS, MARKER_COLORS, SHEET_KINDS, TITLE_STYLES, studioAssetIds} from './assets';
import {MODEL_REGISTRY, defaultsFor, validateParameters, estimateCost, type ProviderId, type Cost} from './registry';
import {clipBlurRange,clipColorBipolarRange,clipColorPositiveRange,clipFadeRange,clipHueRange,clipPanRange,clipScaleRange,clipSpeedRange,clipVolumeRange,validClipParameter} from './clipControls';
import {prepareKieInput} from '../../providers/kie-input';
import {validHybrid,validHybridTicket} from './hybridValidation';

const validTakeId = (id: unknown) => typeof id === 'string' && id.length > 0 && id.length <= 200;
const validFrame = (n: number) => Number.isSafeInteger(n) && n >= 0;

function validTakeStore(store: NonNullable<ProductionStudio['shootingTakes']>, assets: ProductionAsset[]) {
  if (
    !store ||
    !Array.isArray(store.snapshots) ||
    !Array.isArray(store.jobs) ||
    (store.versions !== undefined && !Array.isArray(store.versions))
  )
    return false;
  const byTake = new Map<string, string>();
  for (const s of store.snapshots) {
    if (
      !s ||
      !validTakeId(s.snapshotId) ||
      (s.hybrid!==undefined&&(!validHybridTicket(s.hybrid)||s.shotId!==s.hybrid.owner||s.autoPlace!==false||
        s.target!==(s.hybrid.kind==='clip'?'V1':'Storyboard'))) ||
      !validTakeId(s.requestId) ||
      (s.framePair!==undefined && (!s.framePair||s.framePair.fps!==s.fps||s.framePair.sequenceId!==s.sequenceId||
        !isProjectRatio(s.framePair.ratio)||s.framePair.frameSize!==undefined&&!validTakeId(s.framePair.frameSize))) ||
      (s.newTrack!==undefined&&typeof s.newTrack!=='boolean') ||
      (s.autoPlace!==undefined&&typeof s.autoPlace!=='boolean') ||
      (s.guideDeliveryId!==undefined&&(!validTakeId(s.guideDeliveryId)||s.autoPlace)) ||
      !validTakeId(s.sequenceId) ||
      byTake.has(s.snapshotId) ||
      (s.target !== 'Storyboard' && !isShootingTarget(s.target)) ||
      !(SUPPORTED_FPS as readonly number[]).includes(s.fps) ||
      !Array.isArray(s.requestRange) ||
      !validFrame(s.anchorFrame) ||
      s.anchorFrame !== s.requestRange[0] ||
      !validFrame(s.requestRange[1]) ||
      s.requestRange[1] <= s.anchorFrame ||
      !Array.isArray(s.manifest) ||
      s.manifest.some((m) => !m || !validTakeId(m.assetId) || 'url' in m) ||
      typeof s.compiledPrompt !== 'string' ||
      typeof s.directionText !== 'string'
    )
      return false;
    if (
      s.bundle !== undefined &&
      (!s.bundle ||
        !validTakeId(s.shotId) ||
        !isProjectRatio(s.bundle.ratio) ||
        (s.bundle.sharedAssetIds !== undefined &&
          (!Array.isArray(s.bundle.sharedAssetIds) || !s.bundle.sharedAssetIds.every(validTakeId))) ||
        !validPlan(s.bundle.plan, s.fps, assets, true) ||
        !s.bundle.director ||
        s.bundle.plan.durationFrames < s.requestRange[1])
    )
      return false;
    if(s.bundle?.session!==undefined){
      const session=s.bundle.session;
      if(!session||session.shotId!==s.shotId||session.versions?.length!==0||
        !validSession({clips:[{id:'frozen',assetId:'snapshot',volume:1,start:0,end:1,bundle:session}],audio:[],fps:24,resolution:'720p',ratio:'16:9'},new Map(assets.map(a=>[a.id,a])),validStack))return false;
    }
    byTake.set(s.snapshotId, s.requestId);
  }
  const seen = new Set<string>();
  for (const j of store.jobs) {
    if (
      !j ||
      !validTakeId(j.requestId) ||
      (j.binAdded!==undefined&&typeof j.binAdded!=='boolean') ||
      seen.has(j.requestId) ||
      byTake.get(j.snapshotId) !== j.requestId ||
      !['prepared', 'submitting', 'pending', 'ready', 'inserted', 'failed', 'unknown'].includes(j.status) ||
      !Array.isArray(j.outputAssetIds) ||
      !j.outputAssetIds.every(validTakeId) ||
      !Array.isArray(j.insertedClipIds) ||
      !j.insertedClipIds.every(validTakeId)
    )
      return false;
    seen.add(j.requestId);
  }
  const ids = new Set<string>();
  for (const v of store.versions ?? []) {
    if (
      !v ||
      !validTakeId(v.id) ||
      ids.has(v.id) ||
      !byTake.has(v.parentTakeId) ||
      !validTakeId(v.shotId) ||
      !validTakeId(v.sequenceId) ||
      !validFrame(v.anchorFrame) ||
      !v.plan ||
      !(SUPPORTED_FPS as readonly number[]).includes(v.plan.fps) ||
      !validPlan(v.plan, v.plan.fps, assets, true)
    )
      return false;
    ids.add(v.id);
  }
  return true;
}

function validStack(stack: import('./takeStack').Stack, media: Map<string, ProductionAsset>) {
  if (
    !stack ||
    !validTakeId(stack.shotId) ||
    (stack.imports !== undefined && (!Array.isArray(stack.imports) || stack.imports.length>600 ||
      stack.imports.some(t=>!t||!validTakeId(t.id)||media.get(t.assetId)?.kind!=='video') ||
      new Set(stack.imports.map(t=>t.id)).size!==stack.imports.length)) ||
    (stack.ratings!==undefined&&(!Array.isArray(stack.ratings)||stack.ratings.length>1200||
      stack.ratings.some(r=>!r||!validTakeId(r.id)||!['Favorite','Reject'].includes(r.mark))||
      new Set(stack.ratings.map(r=>r.id)).size!==stack.ratings.length))||
    !(SUPPORTED_FPS as readonly number[]).includes(stack.fps) ||
    (stack.duration !== undefined &&
      (!Number.isFinite(stack.duration) ||
        (Math.max(1,Math.round(stack.duration*fpsExact(stack.fps)))!==stack.frames &&
         Math.max(1, Math.round(stack.duration * stack.fps)) !== stack.frames) ||
        stack.duration <= 0)) ||
    !validFrame(stack.frames) ||
    !stack.frames ||
    !Array.isArray(stack.comps)
  )
    return false;
  for(const item of stack.imports??[]){
    if(item.window===undefined)continue;
    const w=item.window;
    if(!w||!validFrame(w.startFrame)||!validFrame(w.endFrame)||!validFrame(w.sourceInFrame)||
      w.startFrame>=w.endFrame||w.endFrame>stack.frames||
      w.sourceInFrame+w.endFrame-w.startFrame>Math.round((media.get(item.assetId)?.metadata.duration??0)*fpsExact(stack.fps)))return false;
  }
  const ids = new Set<string>();
  for (const comp of stack.comps) {
    if (!comp || !validTakeId(comp.id) || ids.has(comp.id) || !Array.isArray(comp.segments)) return false;
    ids.add(comp.id);
    let cursor = 0;
    for (const part of comp.segments) {
      const asset = media.get(part?.assetId);
      if (
        !part ||
        !validTakeId(part.takeId) ||
        asset?.kind !== 'video' ||
        part.startFrame !== cursor ||
        !validFrame(part.endFrame) ||
        part.endFrame <= cursor ||
        !validFrame(part.sourceInFrame) ||
        !validFrame(part.sourceFrames) ||
        part.sourceInFrame + part.endFrame - cursor > part.sourceFrames ||
        (asset.metadata.duration && part.sourceFrames > Math.round(asset.metadata.duration * Math.max(stack.fps,fpsExact(stack.fps))))
      )
        return false;
      cursor = part.endFrame;
    }
    if (cursor !== stack.frames) return false;
  }
  return ids.has(stack.active);
}

export function validateStudio(value: unknown, assets: ProductionAsset[]): asserts value is ProductionStudio {
  const s = value as ProductionStudio;
  const fail = () => {throw new Error('Invalid studio data. Reload before saving.');};
  const text = (v: unknown, max = 10000) => typeof v === 'string' && v.length <= max;
  const ids = (v: unknown) => Array.isArray(v) && v.length <= 100 && v.every(i => text(i, 100));
  if (!s || !text(s.brief) || !text(s.look) || !ids(s.defaultReferenceAssetIds) || !Array.isArray(s.scenes) || s.scenes.length > 100 || !Array.isArray(s.shots) || s.shots.length > 1000) fail();
  if (s.scenes.some(c => !c || !text(c.id,100) || !c.id || !text(c.title,200) || !text(c.notes)) || new Set(s.scenes.map(c => c.id)).size !== s.scenes.length) fail();
  if (s.shots.some(c => !c || !text(c.id,100) || !c.id || !s.scenes.some(scene => scene.id === c.sceneId) || !text(c.title,200) || ![c.action,c.camera,c.lighting,c.dialogue].every(v => text(v)) || !Number.isFinite(c.duration) || c.duration <= 0 || c.duration > 300 || !ids(c.referenceAssetIds) || !text(c.modelId,200) || !text(c.category,100) || !c.settings || typeof c.settings !== 'object' || Array.isArray(c.settings) || JSON.stringify(c.settings).length > 100000) || new Set(s.shots.map(c => c.id)).size !== s.shots.length) fail();
  if(s.referenceSheets!==undefined&&(!Array.isArray(s.referenceSheets)||s.referenceSheets.length>200||s.referenceSheets.some(sheet=>!sheet||!text(sheet.id,100)||!sheet.id||!text(sheet.name,200)||!sheet.name.trim()||!SHEET_KINDS.includes(sheet.kind)||!text(sheet.notes)||!ids(sheet.assetIds)||new Set(sheet.assetIds).size!==sheet.assetIds.length||sheet.assetIds.some(id=>assets.find(a=>a.id===id)?.kind!=='image'))||new Set(s.referenceSheets.map(sheet=>sheet.id)).size!==s.referenceSheets.length))fail();
  const validSheetIds=(value:unknown)=>ids(value)&&(value as string[]).every(id=>s.referenceSheets?.some(sheet=>sheet.id===id));
  if(s.defaultReferenceSheetIds!==undefined&&!validSheetIds(s.defaultReferenceSheetIds))fail();
  if(s.shots.some(shot=>shot.referenceSheetIds!==undefined&&!validSheetIds(shot.referenceSheetIds)))fail();
  if (s.activeSequence !== undefined && (!s.activeSequence || !text(s.activeSequence.id,100) || !s.activeSequence.id || !text(s.activeSequence.name,200) || !s.activeSequence.name.trim())) fail();
  if (s.savedSequences !== undefined && (!s.activeSequence || !Array.isArray(s.savedSequences) || s.savedSequences.length > 99 || s.savedSequences.some(v=>!v || !text(v.id,100) || !v.id || !text(v.name,200) || !v.name.trim()) || new Set([s.activeSequence?.id,...s.savedSequences.map(v=>v.id)]).size!==s.savedSequences.length+1)) fail();
  if(s.promptAssets!==undefined&&!validPrompts(s.promptAssets))fail();
  if(s.workshop!==undefined)validateWorkshop(s.workshop);
  validateDevelopment(s, assets);
  validateBoard(s, assets);
  validateSetLinks(s);
  if(s.shootingTakes!==undefined&&!validTakeStore(s.shootingTakes,assets))fail();
  if(s.hybrid!==undefined&&!validHybrid(s.hybrid,assets))fail();
  const media=new Map(assets.map(a=>[a.id,a]));
  for (const q of [s.sequence,...(s.savedSequences||[]).map(v=>v.sequence)]) {
  if (!q || projectFormatError(q) || !(SUPPORTED_FPS as readonly number[]).includes(q.fps) || (q.dropFrame!==undefined&&typeof q.dropFrame!=='boolean') || !Array.isArray(q.clips) || !Array.isArray(q.audio) || q.clips.length > maxPrimaryClips || q.audio.length > 600) fail();
  if(q.explainer!==undefined&&!validExplainer(q.explainer,media))fail();
  validateGuides(q,media);
  if(q.binAssetIds!==undefined&&(!Array.isArray(q.binAssetIds)||q.binAssetIds.some(id=>!text(id,200))||new Set(q.binAssetIds).size!==q.binAssetIds.length))fail();
  if(q.shooting!==undefined&&!validPlan(q.shooting,q.fps,assets))fail();
  for (const [clips, audio, overlay] of [[q.clips,false,false],[q.audio,true,false],[(q.overlays||[]),false,true]] as const) {
    if (overlay && q.overlays !== undefined && (!Array.isArray(q.overlays) || q.overlays.length > maxOverlayClips)) fail();
    if (new Set(clips.map(c => c.id)).size !== clips.length) fail();
    for (const c of clips) {
      if(!c||!validSound(c))fail();
      if(c.hybridDecisionId!==undefined&&(audio||!text(c.hybridDecisionId,200)||!c.hybridDecisionId))fail();
      if(c.motionSource!==undefined&&(audio||!validMotionSource(c.motionSource)||!validMotionMedia(motionRevisions(c.motionSource),media)))fail();
      if(c?.takePart!==undefined&&(!c.takePart||audio||c.takeStack||!validTakeId(c.takePart.clipId)||!validFrame(c.takePart.frames)||!c.takePart.frames||
        !validFrame(c.takePart.fullFrames)||c.takePart.fullFrames<c.takePart.frames||c.takePart.fullFrames>14400*q.fps/clipSpeedRange.min||
        Math.abs((c.end-c.start)*q.fps/(c.speed??1)-c.takePart.frames)>1.01))fail();
      for(const clock of [c?.cameraAudio,c?.bundleClock]){
        if(clock!==undefined&&(audio||!clock||![clock.start,clock.end,clock.anchor].every(n=>Number.isFinite(n)&&n>=0&&n<=14400)
          ||clock.end<=clock.start||!validClipParameter(clock.speed,clipSpeedRange)))fail();
      }
      if(c?.cameraAudio){
        const source=media.get(c.cameraAudio.assetId);
        if(source?.kind!=='video'||c.cameraAudio.end>(source.metadata.duration??14400)+.05||
          c.cameraAudio.takeStack!==undefined&&!validStack(c.cameraAudio.takeStack,media))fail();
      }
      if(c?.takeStack!==undefined&&(audio||!validStack(c.takeStack,media)))fail();
      if(c?.stackOrigin!==undefined){
        const o=c.stackOrigin;
        if(audio||!o||!o.base||!Array.isArray(o.layers)||!o.layers.length||o.layers.length>10||
          !['Overlap','Align starts'].includes(o.mode)||!isPictureTrack(o.track)||
          !validFrame(o.offset)||!validFrame(o.length)||!(SUPPORTED_FPS as readonly number[]).includes(o.fps)||
          o.layers.some(l=>!l?.clip||!validFrame(l.index)||l.index>499||!validTakeId(l.takeId))||
          [o.base,...o.layers.map(l=>l.clip)].some(part=>part.stackOrigin!==undefined||part.takePart!==undefined))fail();
        const originals=emptyStudio();
        originals.sequence.fps=q.fps;
        if(o.track==='V1')originals.sequence.clips=[o.base];
        originals.sequence.overlays=[...(o.track==='V1'?[]:[o.base as import('./assets').SequenceOverlay]),...o.layers.map(l=>l.clip)];
        validateStudio(originals,assets);
      }
      if(audio&&c?.takeDrafts!==undefined)fail();
      if(c?.locked!==undefined&&typeof c.locked!=='boolean')fail();
      if(c?.audioPan!==undefined&&!validClipParameter(c.audioPan,clipColorBipolarRange))fail();
      if(c?.pitchSemitones!==undefined&&(!Number.isFinite(c.pitchSemitones)||c.pitchSemitones<-12||c.pitchSemitones>12))fail();
      if(c?.groupId!==undefined&&!text(c.groupId,100))fail();
      if(c?.disabled!==undefined&&typeof c.disabled!=='boolean')fail();
      if(c?.gapBridge!==undefined&&typeof c.gapBridge!=='boolean')fail();
      if(c?.matchPrevious!==undefined&&typeof c.matchPrevious!=='boolean')fail();
      if(c?.speed!==undefined&&!validClipParameter(c.speed,clipSpeedRange))fail();
      if(c?.flipX!==undefined&&(typeof c.flipX!=='boolean'||audio))fail();
      if(c?.flipY!==undefined&&(typeof c.flipY!=='boolean'||audio))fail();
      if(!audio&&c?.muted!==undefined&&typeof c.muted!=='boolean')fail();
      if(c?.scale!==undefined&&(!validClipParameter(c.scale,clipScaleRange)||audio))fail();
      if(c?.x!==undefined&&(!validClipParameter(c.x,clipPanRange)||audio))fail();
      if(c?.y!==undefined&&(!validClipParameter(c.y,clipPanRange)||audio))fail();
      if(c?.fadeIn!==undefined&&!validClipParameter(c.fadeIn,clipFadeRange))fail();
      if(c?.fadeOut!==undefined&&!validClipParameter(c.fadeOut,clipFadeRange))fail();
      if(c?.motion!==undefined&&(audio||!CLIP_MOTIONS.includes(c.motion)))fail();
      if(!c||!validAudioKeys(c)||!validVisual(c,audio))fail();
      if(c?.keyframes!==undefined){
        if(audio||!Array.isArray(c.keyframes)||c.keyframes.length>100)fail();
        for(const kf of c.keyframes){
          if(kf?.curves!==undefined&&(!kf.curves||Array.isArray(kf.curves)||typeof kf.curves!=='object'||
            Object.keys(kf.curves).some(k=>!['scale','x','y'].includes(k))||!Object.values(kf.curves).every(validCurve)))fail();
          if(kf?.channels!==undefined&&(!Array.isArray(kf.channels)||!kf.channels.length||kf.channels.length>3||kf.channels.some((key:string)=>!['scale','x','y'].includes(key))))fail();
          if(!kf||typeof kf!=='object'||Array.isArray(kf)||!Number.isFinite(kf.time)||kf.time<0||kf.time>14400||!validClipParameter(kf.scale,clipScaleRange)||!validClipParameter(kf.x,clipPanRange)||!validClipParameter(kf.y,clipPanRange))fail();
        }
      }
      if((c as any)?.eqPreset!==undefined&&(!audio||!AUDIO_EQ_PRESETS.includes((c as any).eqPreset)))fail();
      if(c?.color!==undefined){
        const col=c.color;
        if(audio||!col||typeof col!=='object'||Array.isArray(col))fail();
        if(col.preset!==undefined&&(!text(col.preset,40)))fail();
        if(col.lutName!==undefined&&(!text(col.lutName,120)))fail();
        if(col.lutIntensity!==undefined&&!validClipParameter(col.lutIntensity,clipColorPositiveRange))fail();
        for(const k of ['exposure','contrast','saturation','temperature','tint'] as const)if(col[k]!==undefined&&!validClipParameter(col[k],clipColorBipolarRange))fail();
        if(col.hue!==undefined&&!validClipParameter(col.hue,clipHueRange))fail();
        for(const k of ['vignette','sharpen','grain'] as const)if(col[k]!==undefined&&!validClipParameter(col[k],clipColorPositiveRange))fail();
        if(col.blur!==undefined&&!validClipParameter(col.blur,clipBlurRange))fail();
      }
      if(c?.transitionIn!==undefined&&(audio||overlay||!c.transitionIn||typeof c.transitionIn!=='object'||!CLIP_TRANSITIONS.includes(c.transitionIn.type)||(c.transitionIn.type as string)==='none'||!Number.isFinite(c.transitionIn.duration)||c.transitionIn.duration<0.05||c.transitionIn.duration>5))fail();
      if(c?.upscale!==undefined){
        const u=c.upscale;
        if(audio||!u||typeof u!=='object'||Array.isArray(u)||!text(u.originalAssetId,100)||!u.originalAssetId||!text(u.upscaledAssetId,100)||!u.upscaledAssetId||!text(u.model,100)||!u.model||!['1080p','1440p','2160p'].includes(u.resolution)||!['pending','approved','reverted'].includes(u.status)||(u.approvedAt!==undefined&&!text(u.approvedAt,60)))fail();
      }
      const asset = assets.find(a => a.id === c.assetId);
      if (!c || !text(c.id,100) || !c.id || !asset || (audio ? asset.kind !== ((c as SequenceAudio).audioPart?.embedded?'video':'audio') : !['image','video'].includes(asset.kind)) || !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end <= c.start || c.end > 14400 || !validClipParameter(c.volume,clipVolumeRange)) fail();
      if (asset?.metadata.duration && c.end > asset.metadata.duration + 0.05) fail();
      if (!audio && !overlay && c.offset !== undefined && (!Number.isFinite(c.offset) || c.offset < 0 || c.offset > 14400)) fail();
      if ((audio || overlay) && (!Number.isFinite((c as any).offset) || (c as any).offset < 0 || (c as any).offset > 14400)) fail();
      if (audio && typeof (c as any).muted !== 'boolean') fail();
      if (audio && (c as any).track!==undefined && (!Number.isInteger((c as any).track) || (c as any).track<0 || (c as any).track>15)) fail();
      if (overlay && (c as any).track!==undefined && (!Number.isInteger((c as any).track) || (c as any).track<-2 || (c as any).track>=maxOverlayTracks)) fail();
      if (overlay && (c as any).opacity!==undefined && (!Number.isFinite((c as any).opacity) || (c as any).opacity<0 || (c as any).opacity>1)) fail();
    }
  }
  if(!validSession(q,media,validStack))fail();
  if(q.audioTrackCount!==undefined&&(!Number.isInteger(q.audioTrackCount)||q.audioTrackCount<0||q.audioTrackCount>16))fail();
  if(q.overlayTrackCount!==undefined&&(!Number.isInteger(q.overlayTrackCount)||q.overlayTrackCount<0||q.overlayTrackCount>maxOverlayTracks))fail();
  if(q.underlayTrackCount!==undefined&&(!Number.isInteger(q.underlayTrackCount)||q.underlayTrackCount<0||q.underlayTrackCount>2))fail();
  if(q.markers!==undefined&&(!Array.isArray(q.markers)||q.markers.length>500||q.markers.some(m=>!m||!text(m.id,100)||!m.id||!Number.isFinite(m.time)||m.time<0||m.time>14400||!text(m.label,200)||(m.color!==undefined&&!MARKER_COLORS.includes(m.color)))||new Set(q.markers.map(m=>m.id)).size!==q.markers.length))fail();
  if(q.adjustments!==undefined){
    if(!Array.isArray(q.adjustments)||q.adjustments.length>100)fail();
    const adjIds=new Set<string>();
    for(const a of q.adjustments){
      if(!a||typeof a!=='object'||Array.isArray(a)||!text(a.id,100)||!a.id||adjIds.has(a.id)||!text(a.name,120)||!Number.isFinite(a.offset)||a.offset<0||a.offset>14400||!Number.isFinite(a.duration)||a.duration<0.1||a.duration>14400||(a.opacity!==undefined&&(!Number.isFinite(a.opacity)||a.opacity<0||a.opacity>1))||(a.locked!==undefined&&typeof a.locked!=='boolean')||!a.color||typeof a.color!=='object'||Array.isArray(a.color))fail();
      adjIds.add(a.id);
    }
  }
  if(q.trackStates!==undefined&&(!q.trackStates||typeof q.trackStates!=='object'||Array.isArray(q.trackStates)||Object.keys(q.trackStates).length>maxVideoTracks+18||Object.entries(q.trackStates).some(([k,v])=>!text(k,20)||!v||typeof v!=='object'||Array.isArray(v)||(v.muted!==undefined&&typeof v.muted!=='boolean')||(v.solo!==undefined&&typeof v.solo!=='boolean')||(v.locked!==undefined&&typeof v.locked!=='boolean')||(v.label!==undefined&&!text(v.label,100)))))fail();
  for(const [key,v] of Object.entries(q.trackStates??{})){
    if(v.hidden!==undefined&&(!isPictureTrack(key)||typeof v.hidden!=='boolean'))fail();
    if((v.fader!==undefined&&(!Number.isFinite(v.fader)||v.fader<0||v.fader>2))||
      (v.pan!==undefined&&(!Number.isFinite(v.pan)||Math.abs(v.pan)>100))||
      (v.department!==undefined&&(!/^A[1-9][0-9]?$/.test(key)||!routes.includes(v.department))))fail();
  }
  if([...q.clips,...(q.overlays??[]),...q.audio].some(c=>c.audioEdges||c.audioJoin))validateSoundSlots(soundSlots(q),assets);
  if(q.titles!==undefined){
    const hex=/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
    if(!Array.isArray(q.titles)||q.titles.length>300||new Set(q.titles.map(t=>t?.id)).size!==q.titles.length)fail();
    for(const t of q.titles){
      if(!t||!text(t.id,100)||!t.id||!text(t.text,500)||!t.text.trim()||!Number.isFinite(t.offset)||t.offset<0||t.offset>14400||!Number.isFinite(t.duration)||t.duration<0.1||t.duration>600||!TITLE_STYLES.includes(t.style))fail();
      if(t.fontSize!==undefined&&(!Number.isFinite(t.fontSize)||t.fontSize<16||t.fontSize>120))fail();
      if(t.color!==undefined&&(typeof t.color!=='string'||!hex.test(t.color)))fail();
      if(t.bgColor!==undefined&&(typeof t.bgColor!=='string'||!hex.test(t.bgColor)))fail();
      if(t.bgOpacity!==undefined&&(!Number.isFinite(t.bgOpacity)||t.bgOpacity<0||t.bgOpacity>1))fail();
      if(t.x!==undefined&&(!Number.isFinite(t.x)||t.x<-50||t.x>50))fail();
      if(t.y!==undefined&&(!Number.isFinite(t.y)||t.y<-50||t.y>50))fail();
      if(t.fadeIn!==undefined&&(!Number.isFinite(t.fadeIn)||t.fadeIn<0||t.fadeIn>5))fail();
      if(t.fadeOut!==undefined&&(!Number.isFinite(t.fadeOut)||t.fadeOut<0||t.fadeOut>5))fail();
      if(t.locked!==undefined&&typeof t.locked!=='boolean')fail();
      if(t.groupId!==undefined&&!text(t.groupId,100))fail();
    }
  }
  if(q.audioMix!==undefined){
    const m=q.audioMix;
    if(!m||typeof m!=='object'||Array.isArray(m)||(m.duckMusicUnderVoice!==undefined&&typeof m.duckMusicUnderVoice!=='boolean')||(m.normalizeLoudness!==undefined&&typeof m.normalizeLoudness!=='boolean')||(m.duckAmountDb!==undefined&&(!Number.isFinite(m.duckAmountDb)||m.duckAmountDb<-24||m.duckAmountDb>-3)))fail();
  }
  }
  if (studioAssetIds(s).some(id => !media.has(id))) fail();
  if (s.shots.some(shot => shot.storyboardAssetId && assets.find(a => a.id === shot.storyboardAssetId)?.kind !== 'image')) fail();
  if (s.shots.some(shot => shot.approvedAssetId && assets.find(a => a.id === shot.approvedAssetId)?.kind === 'audio')) fail();
  if (s.shots.some(shot => shot.inheritReferences!==undefined&&typeof shot.inheritReferences!=='boolean' || shot.takeNotes && (typeof shot.takeNotes!=='object'||Array.isArray(shot.takeNotes)||Object.keys(shot.takeNotes).length>1000||Object.entries(shot.takeNotes).some(([id,note])=>!assets.some(a=>a.id===id)||!text(note,2000))))) fail();
  if (s.story !== undefined) validateStoryGraph(s, assets);
}

export function selectedReferenceSheets(studio:ProductionStudio,shot:ProductionStudio['shots'][number]){
  const ids=new Set([...(shot.inheritReferences===false?[]:studio.defaultReferenceSheetIds||[]),...(shot.referenceSheetIds||[])]);
  return (studio.referenceSheets||[]).filter(sheet=>ids.has(sheet.id));
}
export function directionPrompt(studio: ProductionStudio, shot: ProductionStudio['shots'][number]) {
  return [studio.look && `Visual style: ${studio.look}`, shot.action, shot.camera && `Camera: ${shot.camera}`, shot.lighting && `Lighting: ${shot.lighting}`, shot.dialogue && `Dialogue: ${shot.dialogue}`,...selectedReferenceSheets(studio,shot).map(sheet=>`Reference ${sheet.kind}: ${sheet.name}${sheet.notes?' — '+sheet.notes:''}`)].filter(Boolean).join('\n');
}
export function shotRequest(studio: ProductionStudio, shot: ProductionStudio['shots'][number], assets: ProductionAsset[]) {
  const model = MODEL_REGISTRY.find(m => m.id === shot.modelId && m.category === shot.category);
  if (!model || model.unavailableReason) throw new Error('Choose an available model');
  const input: Record<string, any> = {...defaultsFor(model), ...shot.settings, prompt:directionPrompt(studio,shot)};
  if (!input.prompt.trim() && !model.allowsPromptlessGeneration) throw new Error('Enter shot action before generating');
  const ids = [...new Set([...(shot.inheritReferences===false?[]:studio.defaultReferenceAssetIds), ...shot.referenceAssetIds,...selectedReferenceSheets(studio,shot).flatMap(sheet=>sheet.assetIds)])];
  if (shot.storyboardAssetId && !ids.includes(shot.storyboardAssetId)) ids.unshift(shot.storyboardAssetId);
  // Keep existing numbered references in their original slots. A Workshop
  // guide goes last, and only once if it was already selected separately.
  for (const {send,approval} of shotDesigns(studio,shot)) {
    if (withdrawn(studio, approval.id) && (send || ids.includes(approval.assetId))) throw Error('Review the withdrawn approval before using it again.');
    if (send && !ids.includes(approval.assetId)) ids.push(approval.assetId);
  }
  if (studio.storyboard?.decisions.length) for (const item of studio.development?.items??[]) {
    for (const {approval} of item.versions) {
      if(approval&&ids.includes(approval.assetId)&&withdrawn(studio,approval.id))
        throw Error('Review the withdrawn approval before using it again.');
    }
  }
  const refs = ids.map(id => assets.find(a => a.id === id)!);
  if (refs.some(a => !a)) throw new Error('A shot reference is unavailable. Reload the Library and reassign it.');
  for (const kind of ['image','video','audio'] as const) {
    const matching = refs.filter(a => a?.kind === kind);
    if (!matching.length) continue;
    const declared = kind==='image'?model.imageInputKey:kind==='video'?model.videoInputKey:undefined;
    const parameter = declared ? model.params?.find(p=>p.type==='file'&&p.key===declared) : model.params?.find(p => p.type === 'file' && p.accept?.includes(kind) && !/last_frame|tail_image|mask/.test(p.key));
    const key = declared || parameter?.key || (kind === 'image' && model.supportsImageUpload ? '__sourceImage' : kind === 'video' && model.supportsVideoUpload ? '__sourceVideo' : undefined);
    if (!key) throw new Error(`${model.name} does not accept ${kind} references. Remove them or choose another model.`);
    const multiple = key.startsWith('__source') ? false : parameter?.multiple ?? (kind === 'image' ? model.imageInputMode !== 'single' : model.videoInputMode === 'array');
    const max = parameter?.maxFiles || parameter?.maxItems || (multiple ? 100 : 1);
    if (matching.length > max) throw new Error(`${model.name} accepts at most ${max} ${kind} reference(s)`);
    input[key] = multiple ? matching.map(a => a.url) : matching[0].url;
  }
  const hasInput = (kind:string) => refs.some(a=>a.kind===kind) || (model.params||[]).some(p=>p.type==='file'&&p.accept?.includes(kind)&&Boolean(input[p.key])&&(!Array.isArray(input[p.key])||input[p.key].length));
  if ((model.requiresImageInput || ['image-to-image','image-to-video'].includes(model.category)&&!/reference|transition/.test(model.id))&&!hasInput('image')) throw new Error('This workflow needs an image. Attach a storyboard/reference or choose a text workflow.');
  if (model.requiresVideoInput&&!hasInput('video')) throw new Error('This workflow needs a source video. Attach a video reference first.');
  validateParameters(model,input);
  if (model.mappings.some(m=>m.provider==='kie')) prepareKieInput(model,input);
  const videos = refs.filter(a => a?.kind === 'video');
  if (videos.length && model.creditEstimator?.billsSourceVideoDuration && videos.some(a => !Number.isFinite(a.metadata.duration))) throw new Error('Source video duration is unavailable. Re-import with ffprobe installed before estimating this model.');
  const sourceDuration = videos.reduce((sum,a) => sum + (a.metadata.duration || 0),0);
  return {model,input,sourceDuration,sourceType:videos.length?'video' as const:refs.some(a=>a.kind==='image')?'image' as const:undefined};
}
export function batchEstimate(plans:(ReturnType<typeof shotRequest> & {provider?:ProviderId;cost?:Cost})[]) {
  const totals=new Map<string,{usd:number;credits:number;unknown:boolean}>();
  for(const p of plans){const provider=p.provider||p.model.mappings[0].provider;const cost=p.cost||estimateCost(p.model,provider,p.input,p.sourceType,p.sourceDuration);const total=totals.get(provider)||{usd:0,credits:0,unknown:false};total.usd+=cost.usd||0;total.credits+=cost.credits||0;total.unknown ||= cost.usd===null;totals.set(provider,total);}
  return [...totals].map(([provider,c])=>`${provider}: ${c.unknown?'pricing includes unknown costs':`~$${c.usd.toFixed(3)}`}${c.credits?` (${c.credits} credits)`:''}`).join('\n');
}
