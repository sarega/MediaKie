import {happyWanMedia} from './happywan';
import {pixverse7Media} from './pixverse7';
import {wan30Media} from './wan30';
import {videoWirePreview} from './shootingWire';
import {isPerformanceSource,isKlingMotion,performanceImageTypes} from './performanceVideo';
import type {ProjectRatio} from './projectFormat';
import {boardSlots,type BoardSettings} from './shootingImages';
// B2: Deterministic Shooting Plan Compiler (ResolvedContext -> GenerationPlan).
// Pure function: zero LLM calls, zero silent media drops, explicit manifest & warnings.
import type { ProductionAsset, SequenceResolution } from './assets';
import { indexPlan, mediaBindings, type ReferenceRole, type ShootingPlan } from './shooting';
import {
  buildShootingSubmitParams,
  buildVerifiedShootingPayload,
  getShootingCapability,
  resolveShootingRegistryModel,
  type ShootingModelCapability,
} from './shootingModels';
import { estimateCost,validateParameters } from './registry';
import { formatCinemaTechnicalPrompt } from './cinemaPresets';
import {
  composeSceneRuleLines,
  resolveTrackMentions,
  type SceneRules,
} from './sceneRules';

export {compileContinuation} from './continuity';
export {planSound,buildSoundPayload} from './soundPlan';

export type PlanStatus = 'blocked' | 'review' | 'ready';

export interface PlanIssue {
  code: string;
  severity: 'blocker' | 'warning';
  message: string;
  suggestion?: string;
  display?: [string, ...(string|number)[]];
}

export interface MediaManifestEntry {
  slotId: string;
  tag: string;
  assetId: string;
  assetName: string;
  url: string;
  kind: 'image' | 'video' | 'audio';
  roleSlot: 'reference' | 'first' | 'last';
  roles: ReferenceRole[];
  trackLabels: string[];
  sourceIn: number;
  sourceOut: number;
  clipDurationSec: number;
  status: 'included' | 'preview-only' | 'excluded' | 'omitted';
  reason?: string;
}

export interface CompiledSegmentSummary {
  startFrame: number;
  endFrame: number;
  offsetSec: number;
  durationSec: number;
  people: string[];
  locations: string[];
  settings: Record<string, string | number | boolean>;
  texts: Array<{ role: ReferenceRole; label: string; text: string }>;
}

export interface GenerationPlan {
  planId: string;
  compilerVersion: 'shooting-v1';
  sequenceId: string;
  fps: number;
  requestRange: [number, number];
  durationSec: number;
  capability: ShootingModelCapability;
  status: PlanStatus;
  segments: CompiledSegmentSummary[];
  manifest: MediaManifestEntry[];
  issues: PlanIssue[];
  warnings: string[];
  compiledPrompt: string;
  costEstimate: {
    credits: number | null;
    unknown: boolean;
    breakdown: string;
  };
  payload: Record<string, unknown>;
}

export interface CompileShootingInput {
  plan: ShootingPlan;
  assets: ProductionAsset[];
  sequenceId: string;
  ratio: ProjectRatio;
  resolution: string;
  requestRange: [number, number];
  modelId: string;
  directionText?: string;
  durationSec?: number;
  firstFrameAssetId?: string;
  lastFrameAssetId?: string;
  excludedAssetIds?: string[];
  boardSettings?:BoardSettings;
  overrideSettings?: Record<string, string | number | boolean>;
  sceneRules?: SceneRules;
}

// A comparison must evaluate precisely the same active regions as Generate.
// Index a long scene and its library only once per comparison.
function resolveInputs(input:CompileShootingInput){
  return {
    byId:new Map(input.assets.map(a=>[a.id,a])),
    rawSegments:indexPlan(input.plan).resolveRange(...input.requestRange,{override:input.overrideSettings}),
  };
}
export function shotCompiler(input:CompileShootingInput){
  const context=resolveInputs(input);
  return (modelId:string,resolution:string)=>compileResolved({...input,modelId,resolution},context);
}
export function compileShootingPlan(input:CompileShootingInput):GenerationPlan {
  return compileResolved(input,resolveInputs(input));
}
function compileResolved(input:CompileShootingInput,{byId,rawSegments}:ReturnType<typeof resolveInputs>):GenerationPlan {

  const {
    plan,
    sequenceId,
    ratio,
    resolution,
    requestRange,
    modelId,
    directionText = '',
    firstFrameAssetId,
    lastFrameAssetId,
    excludedAssetIds = [],
    sceneRules,
  } = input;

  const capability = getShootingCapability(modelId);
  if (!capability) {
    throw new Error(`Unknown shooting model capability: ${modelId}`);
  }

  const [startFrame, endFrame] = requestRange;
  const rawDurationSec = Math.max(0, (endFrame - startFrame) / plan.fps);
  let requestedDuration =
    capability.modality === 'video'
      ? input.durationSec ??
        (capability.durationRange
          ? Math.max(capability.durationRange.min, Math.min(capability.durationRange.max, Math.round(rawDurationSec)))
          : capability.supportedDurations?.find((d) => d >= rawDurationSec - 1e-6) ??
            capability.supportedDurations?.at(-1) ??
            Math.max(1, Math.round(rawDurationSec)))
      : undefined;

  const excludedSet = new Set(excludedAssetIds);

  const issues: PlanIssue[] = [];
  const warningCodes = new Set<string>();

  // 1. Build segment summaries & detect mid-range changes (SUBJECT / LOCATION / LENS)
  const segments: CompiledSegmentSummary[] = rawSegments.map((seg) => {
    const people = new Set<string>();
    const locations = new Set<string>();
    const texts: Array<{ role: ReferenceRole; label: string; text: string }> = [];
    for (const b of seg.bindings) {
      if (b.track.role === 'Character') people.add(b.track.subjectId || b.track.label);
      if (b.track.role === 'Location') locations.add(b.track.subjectId || b.track.label);
      if (b.region.kind === 'text' && b.region.text.trim()) {
        texts.push({ role: b.track.role, label: b.track.label, text: b.region.text.trim() });
      }
    }
    for (const conflict of seg.conflicts) {
      issues.push({
        code: 'SETTING_CONFLICT',
        severity: 'blocker',
        message: `Conflicting setting "${conflict}" at frame ${seg.start}. Resolve before generating.`,
      });
    }
    return {
      startFrame: seg.start,
      endFrame: seg.end,
      offsetSec: +((seg.start - startFrame) / plan.fps).toFixed(3),
      durationSec: +((seg.end - seg.start) / plan.fps).toFixed(3),
      people: [...people],
      locations: [...locations],
      settings: seg.settings,
      texts,
    };
  });

  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1];
    const cur = segments[i];
    if (prev.people.join('|') !== cur.people.join('|')) {
      warningCodes.add('SUBJECT_CHANGE');
      issues.push({
        code: 'SUBJECT_CHANGE',
        severity: 'warning',
        message: `Characters change at +${cur.offsetSec.toFixed(1)}s (${prev.people.join(', ') || 'none'} -> ${cur.people.join(', ') || 'none'}).`,
        suggestion: 'Review timed prompt or split into two ranges.',
      });
    }
    if (prev.locations.join('|') !== cur.locations.join('|')) {
      warningCodes.add('LOCATION_CHANGE');
      issues.push({
        code: 'LOCATION_CHANGE',
        severity: 'warning',
        message: `Location changes at +${cur.offsetSec.toFixed(1)}s.`,
      });
    }
    if (prev.settings.lensMm !== cur.settings.lensMm || prev.settings.lens !== cur.settings.lens) {
      warningCodes.add('LENS_CHANGE');
      issues.push({
        code: 'LENS_CHANGE',
        severity: 'warning',
        message: `Lens changes at +${cur.offsetSec.toFixed(1)}s.`,
      });
    }
  }

  // 2. Collect & deduplicate Media Manifest entries (never silently drop!)
  const manifestMap = new Map<string, MediaManifestEntry>();
  const allManifest: MediaManifestEntry[] = [];

  const addEntry = (
    asset: ProductionAsset | undefined,
    assetId: string,
    roleSlot: 'reference' | 'first' | 'last',
    role: ReferenceRole,
    trackLabel: string,
    sourceIn: number,
    sourceOut: number,
    usage: 'preview' | 'reference',
  ) => {
    if (!asset) {
      issues.push({
        code: 'MISSING_SOURCE',
        display:['Missing media on {0}',trackLabel],
        severity: 'blocker',
        message: `Missing asset "${assetId}" referenced on track "${trackLabel}".`,
      });
      return;
    }
    if (asset.kind === 'archive') {
      issues.push({code:'INVALID_REFERENCE',severity:'blocker',message:`Unsupported media on ${trackLabel}.`});
      return;
    }
    const key = [roleSlot, asset.id, usage, ...(asset.kind === 'image' ? [] :
      [sourceIn.toFixed(3), sourceOut.toFixed(3)])].join('|');
    const existing = manifestMap.get(key);
    if (existing) {
      if (!existing.roles.includes(role)) existing.roles.push(role);
      if (!existing.trackLabels.includes(trackLabel)) existing.trackLabels.push(trackLabel);
      return;
    }
    const rawClipDur = Math.max(0, sourceOut - sourceIn);
    const clipDurationSec =
      asset.kind === 'image'
        ? 0
        : +(rawClipDur > 0 ? rawClipDur : Math.max(0, Number(asset.metadata?.duration) || 0)).toFixed(3);
    let status: MediaManifestEntry['status'] = 'included';
    let reason: string | undefined;
    if (usage === 'preview') {
      status = 'preview-only';
      reason = 'Preview only (not sent to provider)';
    } else if (roleSlot==='reference'&&excludedSet.has(asset.id)) {
      status = 'excluded';
      reason = 'Excluded for this take';
    } else if (asset.kind === 'video' && capability.maxVideos === 0) {
      status = 'omitted';
      reason = `${capability.name} does not accept video references`;
    } else if (asset.kind === 'audio' && capability.maxAudio === 0) {
      status = 'omitted';
      reason = `${capability.name} does not accept audio references`;
    } else if (
      roleSlot === 'reference' &&
      asset.kind === 'image' &&
      capability.maxImages === 0
    ) {
      status = 'omitted';
      reason = `${capability.name} does not accept reference image arrays`;
    }

    const entry: MediaManifestEntry = {
      slotId: '',
      tag: '',
      assetId: asset.id,
      assetName: asset.name,
      url: asset.url,
      kind: asset.kind,
      roleSlot,
      roles: [role],
      trackLabels: [trackLabel],
      // Keep edit boundaries at timeline precision for FFmpeg. Rounding to
      // milliseconds can move a cut by a video frame or many audio samples.
      sourceIn,
      sourceOut,
      clipDurationSec,
      status,
      reason,
    };
    manifestMap.set(key, entry);
    allManifest.push(entry);
  };

  if (firstFrameAssetId) {
    addEntry(byId.get(firstFrameAssetId), firstFrameAssetId, 'first', 'Storyboard', 'First Frame', 0, 0, 'reference');
  }
  if (lastFrameAssetId) {
    addEntry(byId.get(lastFrameAssetId), lastFrameAssetId, 'last', 'Storyboard', 'Last Frame', 0, 0, 'reference');
  }

  for (const b of mediaBindings(rawSegments)) {
    if (b.region.kind !== 'media') continue;
    for (const id of b.region.assetIds) {
      addEntry(byId.get(id), id, 'reference', b.track.role, b.track.label, b.sourceIn, b.sourceOut, b.region.usage);
    }
  }

  // Assign deterministic tags AFTER final ordering.
  let imgIdx = 0, vidIdx = 0, audIdx = 0;
  for (const entry of allManifest) {
    if (entry.status !== 'included') continue;
    if (entry.roleSlot === 'first') {
      entry.slotId = 'first_frame';
      entry.tag = 'FirstFrame';
    } else if (entry.roleSlot === 'last') {
      entry.slotId = 'last_frame';
      entry.tag = 'LastFrame';
    } else if (entry.kind === 'image') {
      imgIdx++;
      entry.slotId = `image_${imgIdx}`;
      entry.tag = `${capability.tagPrefix}${capability.tagNames.image}${imgIdx}`;
    } else if (entry.kind === 'video') {
      vidIdx++;
      entry.slotId = `video_${vidIdx}`;
      entry.tag = `${capability.tagPrefix}${capability.tagNames.video}${vidIdx}`;
    } else {
      audIdx++;
      entry.slotId = `audio_${audIdx}`;
      entry.tag = `${capability.tagPrefix}${capability.tagNames.audio}${audIdx}`;
    }
  }

  // 3. Validate capability constraints (never drop silently — surface blockers!)
  const includedRefs = allManifest.filter((m) => m.status === 'included' && m.roleSlot === 'reference');
  const includedFirstLast = allManifest.filter((m) => m.status === 'included' && m.roleSlot !== 'reference');
  const incImages = includedRefs.filter((m) => m.kind === 'image');
  const incVideos = includedRefs.filter((m) => m.kind === 'video');
  const incAudios = includedRefs.filter((m) => m.kind === 'audio');

  // A timeline selection is not always the provider's output duration.
  // Do this after exclusions and source trims, before pricing and warnings.
  if (capability.registryModelId==='veo-3.1' && incImages.length) requestedDuration=8;
  if (capability.durationPolicy==='source'||capability.durationPolicy==='auto') {
    requestedDuration=incVideos[0]?.clipDurationSec || rawDurationSec;
  }
  if (
    capability.modality === 'video' &&
    requestedDuration !== undefined &&
    capability.durationPolicy !== 'auto' && Math.abs(requestedDuration - rawDurationSec) > 0.001
  ) {
    warningCodes.add('duration_clamped');
    issues.push({
      severity: 'warning',
      code: 'duration_clamped',
      display:['Selected {0}s · model output {1}s', +rawDurationSec.toFixed(3), requestedDuration],
      message: `${capability.name} will generate ${requestedDuration}s (your span is ${+rawDurationSec.toFixed(1)}s${capability.durationRange ? `; model supports ${capability.durationRange.min}–${capability.durationRange.max}s` : capability.supportedDurations ? `; model supports ${capability.supportedDurations.join('/')}s` : ''}).`,
    });
  }

  if (capability.modality==='video') {
    const id=capability.registryModelId;
    if (incVideos.length<(capability.minVideos??0))
      issues.push({code:'SOURCE_VIDEO_REQUIRED',severity:'blocker',message:'Choose one source video.'});
    if (incImages.length<(capability.minImages??0))
      issues.push({code:'SUBJECT_IMAGE_REQUIRED',severity:'blocker',message:'Choose one subject image.'});
    if (capability.durationPolicy==='auto'&&incVideos.length)
      issues.push({code:'AUTO_OUTPUT',severity:'warning',message:'The provider chooses the edit length and bills the actual output plus the source.'});
    if (capability.supportedResolutions?.length && !capability.supportedResolutions.some(r=>r.toLowerCase()===resolution.toLowerCase()))
      issues.push({code:'INVALID_RESOLUTION',severity:'blocker',message:'Choose a supported output resolution.'});
    for (const m of [...includedRefs,...includedFirstLast]) {
      const asset=byId.get(m.assetId)!;
      const {width:w,height:h,mimeType,fps}=asset.metadata;
      const imageType=mimeType?.split(';')[0].trim().toLowerCase().replace('image/jpg','image/jpeg');
      const file=[...new Set([...m.trackLabels,m.assetName])].join(' · ');
      const sizeIssue=(limit:string)=>issues.push({code:'MEDIA_SIZE',severity:'blocker',message:file+' · '+limit});
      if(!asset.url?.trim())issues.push({code:'MISSING_SOURCE',severity:'blocker',message:file+' · Missing media.',display:['Missing media on {0}',file]});
      if(m.kind==='image'&&imageType){
        const types=isPerformanceSource(id)?performanceImageTypes(id):
          id.startsWith('wan/3-0-video')?Object.values(wan30Media.image.mimes):
          id.startsWith('pixverse-v7/')?Object.values(pixverse7Media.image.mimes):
          id.startsWith('happywan/')?Object.values(happyWanMedia.image.mimes):undefined;
        if(types&&!types.includes(imageType))issues.push({code:'IMAGE_FORMAT',severity:'blocker',
          message:file+' · '+types.join(', '),display:['{0} · Supported formats: {1}',file,[...new Set(types)].map(t=>t.slice(6).toUpperCase()).join(', ')]});
      }
      if (m.kind==='video'&&capability.maxVideoBytes&&asset.metadata.bytes>capability.maxVideoBytes)
        issues.push({code:'PREPARE_COPY',severity:'warning',message:'Prepare a smaller copy of '+m.assetName,
          display:['{0} · A local copy will be prepared for the {1} MB limit. The original stays unchanged.',m.assetName,capability.maxVideoBytes/1e6]});
      if (m.kind==='video'&&id==='happyhorse/video-edit'&&fps&&fps<=8)
        issues.push({code:'VIDEO_FPS',severity:'blocker',message:file+' · > 8 fps'});
      if(!w||!h||m.kind==='audio')continue;
      const lo=Math.min(w,h),hi=Math.max(w,h);
      if (id==='happyhorse/video-edit'){
        if (m.kind==='image'&&(lo<300||hi/lo>2.5))sizeIssue('≥ 300 px · ≤ 2.5:1');
        if (m.kind==='video'&&(lo<320||hi>2160||hi/lo>2.5))sizeIssue('320–2160 px · ≤ 2.5:1');
      } else if(isKlingMotion(id)){
        const min=id.startsWith('kling-3')?340:300;
        if((m.kind==='image'||min===340)&&(lo<=min||hi/lo>2.5))sizeIssue('> '+min+' px · ≤ 2.5:1');
      } else if (id.startsWith('happywan/') && m.kind==='image' && (lo<240||hi>8000||hi/lo>8))sizeIssue('240–8000 px · ≤ 8:1');
      else if (id==='pixverse-v7/reference-to-video'&&m.kind==='video'&&hi>1920)sizeIssue('≤ 1920 px');
    }
    for (const m of allManifest.filter(m=>m.status==='omitted'))
      issues.push({code:'UNSUPPORTED_REFERENCE',severity:'blocker',
        display:[m.kind==='video'?'{0} · Video references unsupported':m.kind==='audio'?'{0} · Audio references unsupported':'{0} · Image references unsupported',[...new Set([...m.trackLabels,m.assetName])].join(' · ')],message:`${m.trackLabels.join(', ')} · ${m.reason}`,
        suggestion:'Switch models or exclude this reference.'});
    if (includedFirstLast.length && !capability.supportsFirstLast)
      issues.push({code:'UNSUPPORTED_FRAMES',severity:'blocker',display:['This model does not support start and end frames.'],message:`${capability.name} does not support Start + End.`});
    if (lastFrameAssetId && !firstFrameAssetId)
      issues.push({code:'MISSING_FIRST_FRAME',severity:'blocker',message:'Select a first frame.'});
    if (includedFirstLast.some(m=>m.kind!=='image'))
      issues.push({code:'INVALID_FRAME',severity:'blocker',message:'Start and end frames must be images.'});
  }
  if (includedFirstLast.length > 0 && includedRefs.length > 0) {
    issues.push({
      code: 'FIRST_LAST_CONFLICT',
      severity: 'blocker',
      message: 'Start + End cannot be combined with Reference.',
      suggestion: 'Choose either First/Last frames or reference media.',
    });
  }
  if (
    capability.supportsFirstLast &&
    capability.maxImages === 0 &&
    capability.maxVideos === 0 &&
    !includedFirstLast.some((m) => m.roleSlot === 'first')
  ) {
    issues.push({
      code: 'MISSING_FIRST_FRAME',
      display:['Select a first frame.'],
      severity: 'blocker',
      message: `${capability.name} requires a First Frame image.`,
      suggestion: 'Use Start + End or choose a reference model.',
    });
  }
  if (capability.logicalId === 'pixverse/v7-fusion' && incImages.length + incVideos.length === 0) {
    issues.push({
      code: 'MISSING_MEDIA_REF',
      display:['Add at least one reference image or video.'],
      severity: 'blocker',
      message: `${capability.name} requires at least one reference image or video.`,
      suggestion: 'Add an image or video Reference Track covering this span, or switch to a text-to-video model.',
    });
  }
  if(capability.modality==='image'&&capability.logicalId!=='nano-banana-2.1'){
    const model=resolveShootingRegistryModel(capability);
    const slots=boardSlots(model);
    if(incImages.length<slots.length)issues.push({code:'BOARD_SOURCE',severity:'blocker',
      message:'Add image references in this order: '+slots.join(' → ')+'.'});
    if(!slots.length&&allManifest.some(m=>m.kind==='image'&&m.status==='omitted'))
      issues.push({code:'TEXT_ONLY',severity:'warning',message:'Text only. No reference images will be sent. Choose Image → Image to use the captured frame.'});
    if(model.id.endsWith('/segment-edit')&&(!input.boardSettings?.task_id||String(input.boardSettings.mask_indexs??'').trim()===''))
      issues.push({code:'SEGMENT_SOURCE',severity:'blocker',message:'Enter the source task ID and segment index in Model settings.'});
  }
  if (incImages.length > capability.maxImages) {
    issues.push({
      code: 'MAX_IMAGES_EXCEEDED',
      display:['{0} images selected · limit {1}',incImages.length,capability.maxImages],
      severity: 'blocker',
      message: `${incImages.length} reference images exceed ${capability.name} limit (${capability.maxImages}).`,
      suggestion: `Exclude ${incImages.length - capability.maxImages} image(s) for this take or switch route.`,
    });
  }
  if (incVideos.length > capability.maxVideos) {
    issues.push({
      code: 'MAX_VIDEOS_EXCEEDED',
      display:['{0} video clips selected · limit {1}',incVideos.length,capability.maxVideos],
      severity: 'blocker',
      message: `${incVideos.length} reference videos exceed ${capability.name} limit (${capability.maxVideos}).`,
    });
  }
  if (incAudios.length > capability.maxAudio) {
    issues.push({
      code: 'MAX_AUDIO_EXCEEDED',
      display:['{0} audio clips selected · limit {1}',incAudios.length,capability.maxAudio],
      severity: 'blocker',
      message: `${incAudios.length} reference audio clips exceed ${capability.name} limit (${capability.maxAudio}).`,
    });
  }

  let totalVideoSec = 0;
  let totalAudioSec = 0;
  for (const m of [...incVideos, ...incAudios]) {
    const duration = byId.get(m.assetId)?.metadata?.duration;
    if (!(m.sourceOut>m.sourceIn && m.sourceIn>=0 && m.clipDurationSec>0) ||
        (duration && m.sourceOut>duration+0.001))
      issues.push({code:'REFERENCE_RANGE',severity:'blocker',display:['Check the source range for {0}.',m.assetName],message:`Check the source range for ${m.assetName}.`});
    if (capability.minClipSec !== undefined && m.clipDurationSec < capability.minClipSec) {
      issues.push({
        code: 'CLIP_TOO_SHORT',
        display:['{0} · {1}s · minimum {2}s',m.assetName,m.clipDurationSec,capability.minClipSec],
        severity: 'blocker',
        message: `${m.assetName} (${m.clipDurationSec.toFixed(1)}s) is shorter than ${capability.name} minimum (${capability.minClipSec}s).`,
        suggestion: `Extend source range to at least ${capability.minClipSec}s or exclude for this take.`,
      });
    }
    if (capability.maxClipSec !== undefined && m.clipDurationSec > capability.maxClipSec) {
      issues.push({
        code: 'CLIP_TOO_LONG',
        display:['{0} · {1}s · maximum {2}s',m.assetName,m.clipDurationSec,capability.maxClipSec],
        severity: 'blocker',
        message: `${m.assetName} (${m.clipDurationSec.toFixed(1)}s) exceeds ${capability.name} max clip length (${capability.maxClipSec}s).`,
      });
    }
    if (m.kind === 'video') totalVideoSec += m.clipDurationSec;
    if (m.kind === 'audio') totalAudioSec += m.clipDurationSec;
  }
  if (capability.maxTotalVideoSec !== undefined && totalVideoSec > capability.maxTotalVideoSec + 1e-6) {
    issues.push({
      code: 'TOTAL_VIDEO_EXCEEDED',
      display:['Video references total {0}s · limit {1}s',+totalVideoSec.toFixed(3),capability.maxTotalVideoSec],
      severity: 'blocker',
      message: `Total reference video (${totalVideoSec.toFixed(1)}s) exceeds ${capability.maxTotalVideoSec}s limit.`,
    });
  }
  if (capability.maxTotalAudioSec !== undefined && totalAudioSec > capability.maxTotalAudioSec + 1e-6) {
    issues.push({
      code: 'TOTAL_AUDIO_EXCEEDED',
      display:['Audio references total {0}s · limit {1}s',+totalAudioSec.toFixed(3),capability.maxTotalAudioSec],
      severity: 'blocker',
      message: `Total reference audio (${totalAudioSec.toFixed(1)}s) exceeds ${capability.maxTotalAudioSec}s limit.`,
    });
  }
  if (
    capability.maxTotalInOutVideoSec !== undefined &&
    requestedDuration !== undefined &&
    totalVideoSec + requestedDuration > capability.maxTotalInOutVideoSec + 1e-6
  ) {
    issues.push({
      code: 'TOTAL_IN_OUT_VIDEO_EXCEEDED',
      display:['Source {0}s + output {1}s exceeds {2}s',+totalVideoSec.toFixed(3),requestedDuration,capability.maxTotalInOutVideoSec],
      severity: 'blocker',
      message: `Input (${totalVideoSec.toFixed(1)}s) + output (${requestedDuration}s) exceeds ${capability.maxTotalInOutVideoSec}s limit.`,
    });
  }
  if (capability.registryModelId.startsWith('wan/3-0-video')) {
    for (const m of [...incImages,...incVideos,...includedFirstLast]) {
      const {width, height, bytes}=byId.get(m.assetId)?.metadata??{};
      const max = m.kind==='video'?4096:8000;
      if (width && height && (Math.min(width,height)<240 || Math.max(width,height)>max ||
          Math.max(width/height,height/width)>8))
        issues.push({code:'WAN_SIZE',severity:'blocker',display:['{0} · 240–{1} px · ≤ 8:1',m.assetName,max],message:`${m.assetName} · Wan 3.0 requires 240–${max} px per side, up to 8:1.`});
      if (m.kind==='image' && bytes>20_000_000)
        issues.push({code:'IMAGE_BYTES_EXCEEDED',severity:'blocker',display:['{0} exceeds {1} MB',m.assetName,20],message:`${m.assetName} exceeds 20 MB.`});
    }
  }
  if (capability.maxImageBytes) {
    for (const m of [...incImages,...includedFirstLast]) {
      const bytes = byId.get(m.assetId)?.metadata?.bytes;
      if (bytes && bytes > capability.maxImageBytes) {
        issues.push({
          code: 'IMAGE_BYTES_EXCEEDED',
          display:['{0} exceeds {1} MB',m.assetName,capability.maxImageBytes/1e6],
          severity: 'blocker',
          message: `${m.assetName} exceeds ${(capability.maxImageBytes / 1e6).toFixed(0)} MB limit.`,
        });
      }
    }
  }

  // 4. Deterministic Compiled Prompt (3-layer order: Scene Rules -> Look & Lighting -> Track/Tag References -> Shot Action (with @TrackName resolution) -> Cinema Technical -> Audio/Dialogue -> No Music Audio Guard)
  const promptParts: string[] = [];
  const { prefixLines: scenePrefixLines, audioLine: noMusicAudioLine } = composeSceneRuleLines(sceneRules);
  if (scenePrefixLines.length) {
    promptParts.push(resolveTrackMentions(scenePrefixLines.join(' '), allManifest));
  }

  const firstSettings = segments[0]?.settings ?? {};
  const formattedCinema = formatCinemaTechnicalPrompt(firstSettings);
  if (formattedCinema.lookLine) promptParts.push(formattedCinema.lookLine);

  const tagRefs = allManifest
    .filter((m) => m.status === 'included' && m.roleSlot === 'reference')
    .map((m) => `${m.tag} = ${m.trackLabels.join(', ')} (${m.roles.join('/')})`);
  if (tagRefs.length) promptParts.push(`References: ${tagRefs.join('; ')}.`);

  const trimmedDirection = directionText.trim();
  const trackTextMatchesDirection = segments.some((seg) =>
    seg.texts.some((t) => t.role === 'Direction' && t.text.trim() === trimmedDirection),
  );
  if (trimmedDirection && !trackTextMatchesDirection) {
    promptParts.push(resolveTrackMentions(trimmedDirection, allManifest));
  }

  // A reference edge alone must not repeat the whole camera note or direction.
  // Preserve deliberately repeated text on distinct regions and timed changes.
  const textRegions = rawSegments.map(s => s.bindings.filter(b => b.region.kind === 'text').map(b => b.region));
  const textSegments = segments.filter((_, i) => !i || textRegions[i].length !== textRegions[i-1].length ||
    textRegions[i].some((r, j) => r !== textRegions[i-1][j]));
  for (const seg of textSegments) {
    const segTexts = seg.texts.filter((t) => t.role !== 'Dialogue' && t.role !== 'Sound');
    if (segTexts.length) {
      const prefix = textSegments.length > 1 ? `[+${seg.offsetSec.toFixed(1)}s] ` : '';
      promptParts.push(
        resolveTrackMentions(
          `${prefix}${segTexts.map((t) => (t.label === 'Prompt' ? t.text : `${t.label}: ${t.text}`)).join(' ')}`,
          allManifest,
        ),
      );
    }
  }

  if (formattedCinema.cameraLine) promptParts.push(formattedCinema.cameraLine);
  if (formattedCinema.customTechLine) promptParts.push(formattedCinema.customTechLine);

  const soundTexts = textSegments.flatMap((s) =>
    s.texts.filter((t) => t.role === 'Dialogue' || t.role === 'Sound').map((t) => `${t.label}: ${t.text}`),
  );
  if (soundTexts.length) promptParts.push(`Audio/Dialogue: ${soundTexts.join(' | ')}`);
  if (noMusicAudioLine) promptParts.push(noMusicAudioLine);

  const compiledPrompt = capability.mediaOnly ? '' : promptParts.join('\n').trim() || 'Generate shot following active timeline references.';
  if (compiledPrompt.length > capability.maxPromptChars) {
    issues.push({
      code: 'PROMPT_TOO_LONG',
      display:['Prompt length {0} · limit {1} characters',compiledPrompt.length,capability.maxPromptChars],
      severity: 'blocker',
      message: `Compiled prompt (${compiledPrompt.length} chars) exceeds ${capability.maxPromptChars} char limit.`,
    });
  }

  // 5. Build & verify golden payload first so cost uses exact submit params
  const includedSlots = allManifest
    .filter((m) => m.status === 'included')
    .map((m) => ({ slotId: m.slotId, kind: m.kind, roleSlot: m.roleSlot, url: m.url }));
  const verified = buildVerifiedShootingPayload({
    capability,
    prompt: compiledPrompt,
    ratio,
    resolution,
    durationSec: requestedDuration,
    slots: includedSlots,
  });

  if(capability.modality==='image'&&input.boardSettings)verified.body.boardSettings=input.boardSettings;
  // 6. Cost Estimate — single source of truth via MODEL_REGISTRY + estimateCost()
  // (matches Video Gen / Image Gen mode 100%, including resolution tiers and input video billing)
  let credits: number | null = null;
  let breakdown = 'Unknown pricing';
  try {
    const regModel = resolveShootingRegistryModel(capability, verified.body);
    const submitParams = buildShootingSubmitParams({
      capability,
      payload: verified.body,
      requestId: 'cost-preview',
      noMusic: sceneRules?.noMusic,
    });
    try{validateParameters(regModel,submitParams);}
    catch(e){issues.push({code:capability.modality==='image'?'BOARD_SETTINGS':'VIDEO_SETTINGS',severity:'blocker',message:e.message});}
    if(capability.modality==='video'&&!issues.some(i=>i.severity==='blocker'))
      videoWirePreview(capability,regModel,allManifest,submitParams,compiledPrompt);
    const hasVideoRef = incVideos.length > 0;
    const costParams = hasVideoRef
      ? { ...submitParams, __sourceVideoMetadata: incVideos.map((v) => ({ duration: v.clipDurationSec })) }
      : submitParams;
    const est = estimateCost(
      regModel,
      regModel.mappings[0].provider,
      costParams,
      hasVideoRef ? 'video' : undefined,
      hasVideoRef ? totalVideoSec : undefined,
    );
    if (est.credits !== null && est.credits !== undefined) {
      credits = +est.credits.toFixed(2);
      const usdPart = est.usd != null ? ` ($${est.usd.toFixed(2)})` : '';
      const resPart = String(submitParams.resolution || submitParams.quality || submitParams.mode || resolution || '');
      if (capability.modality === 'video' && requestedDuration !== undefined) {
        const durPart = isPerformanceSource(regModel.id)&&regModel.id!=='happyhorse/video-edit'?requestedDuration+'s':hasVideoRef && totalVideoSec > 0
          ? `${requestedDuration}s out + ${totalVideoSec.toFixed(1)}s ref video`
          : `${requestedDuration}s`;
        breakdown = `${credits} cr${usdPart} · ${durPart}${resPart ? ` · ${resPart}` : ''}`;
      } else {
        breakdown = `${credits} cr${usdPart}${resPart ? ` · ${resPart}` : ''}`;
      }
    } else {
      breakdown = est.usd!=null?'Estimated $'+est.usd.toFixed(4):est.source || 'Unknown pricing';
    }
  } catch (e) {
    if (capability.modality==='video' && !issues.some(i=>i.severity==='blocker'))
      issues.push({code:'VIDEO_SETTINGS',severity:'blocker',message:e.message});
    if (capability.fixedCredits !== undefined) {
      credits = capability.fixedCredits;
      breakdown = `${credits} cr (fixed)`;
    }
  }

  if (!verified.ok&&!issues.some(i=>i.severity==='blocker'))
    issues.push({code:'SLOT_MISMATCH',severity:'blocker',message:verified.mismatches.join(' · ')});
  const hasBlocker = issues.some((i) => i.severity === 'blocker') || !verified.ok;
  const status: PlanStatus = hasBlocker ? 'blocked' : issues.length > 0 || credits === null ? 'review' : 'ready';

  return {
    planId: `plan-${sequenceId}-${startFrame}-${endFrame}-${capability.logicalId}`,
    compilerVersion: 'shooting-v1',
    sequenceId,
    fps: plan.fps,
    requestRange,
    durationSec: requestedDuration ?? +rawDurationSec.toFixed(3),
    capability,
    status,
    segments,
    manifest: allManifest,
    issues,
    warnings: [...warningCodes],
    compiledPrompt,
    costEstimate: {
      credits,
      unknown: credits === null,
      breakdown,
    },
    payload: verified.body,
  };
}
