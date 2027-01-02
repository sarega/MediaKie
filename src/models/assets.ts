import type {FolderLink} from './poolLinks';
import type {MediaBin,MediaCollection} from './mediaBins';
import {motionAssetIds,explainerAssetIds} from './motionData';
import {hybridMedia,type HybridProduction} from './hybridData';
import {guideMedia, type GuideBook} from './guideData';
import {storyMedia, type StoryBoard} from './storyBoard';
import {designAssetIds, type Development, type WorkshopUse} from './workshopDesign';
import type {ProjectRatio,FrameSize} from './projectFormat';
import type {Axis,Curve,ExtraLane,Point} from './automation';
import {referenceIds, type ShootingPlan} from './shooting';
import {contentIds, sessionAssetIds, type SceneSession, type ShotBundle, type AudioCue, type Department} from './productionSession';
import type {SequenceFps} from './timebase';
export const ASSET_ROLES = ['character', 'location', 'object', 'style', 'storyboard', 'video', 'voice', 'music', 'other'] as const;
export type AssetRole = typeof ASSET_ROLES[number];
export type AssetKind = 'image' | 'video' | 'audio' | 'archive';
export interface ProductionAsset {
  sceneModel?:import('./sceneModel').SceneModel;
  sceneRender?:import('./productionScene').SceneOutput;
  motionRender?:import('./motionRender').MotionRender;
  cameraTake?:import('./cameraTake').CameraTake;
  binId?:string;
  addedAt?:string;
  modifiedAt?:string;
  originalFilename?:string;
  contentDigest?:string;
  poolOrder?:number;
  keep?:boolean;
  id: string;
  name: string;
  kind: AssetKind;
  role: AssetRole;
  tags: string[];
  url: string;
  source: 'imported' | 'generated';
  createdAt: string;
  globalAssetId?: string;
  generationLogId?: string;
  generationPrompt?: {original:string; submitted?:string; direction?:string};
  customName?: boolean;
  modelName?: string;
  outputIndex?: number;
  sequenceManifestUrl?: string;
  metadata: {mimeType?: string; bytes?: number; width?: number; height?: number; duration?: number; fps?: number; codec?: string};
}
export interface SharedAsset extends ProductionAsset {
  originProjectId: string;
  originProjectName: string;
  originAssetId: string;
  available: boolean;
  catalogOverride?: boolean;
}
export interface MediaLocation {
  projectId:string;assetId?:string;name:string;filename?:string;path:string;folderDate?:string;
  addedAt?:string;modifiedAt?:string;keep?:boolean;poolOrder?:number;
}
export interface SharedLibrary {
  locations?:Record<string,MediaLocation[]>;
  assets: SharedAsset[];
  warnings: string[];
  usageIncomplete?: boolean;
  projects?: {id:string;name:string}[];
  memberships?: Record<string,string[]>;
}
export interface ProductionLibrary {
  sceneSources?:import('./productionScene').SceneSource[];
  motionSources?: import('./motionDocument').MotionRevision[];
  linkedFolders?:FolderLink[];
  bins?:MediaBin[];
  collections?:MediaCollection[];
  schemaVersion: 1;
  revision: number;
  assets: ProductionAsset[];
  studio?: ProductionStudio;
  /** Outputs kept in history but explicitly moved out of this project bin. */
  detachedOutputs?: {logId:string;url:string}[];
}
export interface ProductionScene {id: string; title: string; notes: string;}
export const SHEET_KINDS=['character','location','object','style'] as const;
export type SheetKind=typeof SHEET_KINDS[number];
export interface ReferenceSheet {id:string;name:string;kind:SheetKind;notes:string;assetIds:string[];}
export interface ProductionShot {
  lockDesigns?: boolean;
  workshopUses?: WorkshopUse[];
  id: string; sceneId: string; title: string; action: string; camera: string; lighting: string; dialogue: string;
  duration: number; referenceAssetIds: string[]; storyboardAssetId?: string; approvedAssetId?: string;
  modelId: string; category: string; settings: Record<string, unknown>;
  referenceSheetIds?: string[];
  inheritReferences?: boolean; takeNotes?: Record<string,string>;
}
export const MARKER_COLORS=['violet','amber','emerald','rose','sky'] as const;
export type MarkerColor=typeof MARKER_COLORS[number];
export interface TimelineMarker {id: string; time: number; label: string; color?: MarkerColor;}
export type CrossCurve='Linear'|'Equal Power';
export interface AudioJoin {from:string;frames:number;curve:CrossCurve}
export interface AudioEdges {head:number;tail:number;headPeer?:string;tailPeer?:string}
export interface MixRamp {at:number;count:number;out:boolean;curve:CrossCurve}
export type AudioRoute='Dialogue'|'SFX'|'Ambience'|'Music';
export interface TrackState {hidden?:boolean;fader?:number;pan?:number;department?:AudioRoute;muted?: boolean; solo?: boolean; locked?: boolean; label?: string;}
export const CLIP_TRANSITIONS = ['none', 'crossfade', 'fadeblack', 'fadewhite', 'wipeleft', 'slideleft', 'slideright', 'zoomblur'] as const;
export type ClipTransitionType = typeof CLIP_TRANSITIONS[number];
export interface ClipTransition {type: Exclude<ClipTransitionType, 'none'>; duration: number;}
export interface ClipColor {
  exposure?: number;
  contrast?: number;
  saturation?: number;
  temperature?: number;
  tint?: number;
  hue?: number;
  vignette?: number;
  blur?: number;
  sharpen?: number;
  grain?: number;
  preset?: string;
  lutName?: string;
  lutIntensity?: number;
}
export interface SequenceAdjustmentLayer {
  id: string;
  name: string;
  offset: number;
  duration: number;
  color: ClipColor;
  opacity?: number;
  locked?: boolean;
  groupId?: string;
}
export const CLIP_MOTIONS = ['none', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right'] as const;
export type ClipMotionType = typeof CLIP_MOTIONS[number];
export const AUDIO_EQ_PRESETS = ['flat', 'voice', 'bass', 'radio'] as const;
export type AudioEqPreset = typeof AUDIO_EQ_PRESETS[number];
export const TITLE_STYLES = ['lower-third', 'center-title', 'lyric-pill', 'minimal'] as const;
export type TitleStyle = typeof TITLE_STYLES[number];
export interface SequenceTitle {
  id: string;
  text: string;
  offset: number;
  duration: number;
  style: TitleStyle;
  fontSize?: number;
  color?: string;
  bgColor?: string;
  bgOpacity?: number;
  x?: number;
  y?: number;
  fadeIn?: number;
  fadeOut?: number;
  locked?: boolean;
  groupId?: string;
}
export interface SequenceAudioMix {
  duckMusicUnderVoice?: boolean;
  duckAmountDb?: number;
  normalizeLoudness?: boolean;
}
export interface TransformKeyframe {
  curves?: Partial<Record<Axis,Curve>>;
  channels?: ('scale'|'x'|'y')[];
  time: number;
  scale: number;
  x: number;
  y: number;
}
export type SequenceResolution = '720p' | '1080p' | '1440p' | '2160p';
export interface ClipUpscaleInfo {
  originalAssetId: string;
  upscaledAssetId: string;
  model: string;
  resolution: '1080p' | '1440p' | '2160p';
  status: 'pending' | 'approved' | 'reverted';
  approvedAt?: string;
}
/** Map source seconds onto a new shot without changing the original Bundle or Comp. */
export interface SourceClock {start:number; end:number; speed:number; anchor:number}
export interface SequenceClip extends Partial<Record<ExtraLane,number>> {
  /** Local editorial decision. Splits keep the origin even with a new clip id. */
  hybridDecisionId?:string;
  motionSource?:import('./motion').MotionSource;
  visualKeys?:Partial<Record<ExtraLane,Point[]>>;
  clipGainDb?:number;
  /** Local strip retained when a child scene is flattened or unpacked. */
  submix?:Pick<TrackState,'pan'|'fader'|'department'>;
  audioEdges?:AudioEdges;
  audioJoin?:AudioJoin;
  /** Playback only. Sample offsets are local to a projected 48 kHz source. */
  mixRamps?:MixRamp[];
  cameraAudio?:SourceClock & {assetId:string; takeStack?:import('./takeStack').Stack};
  bundleClock?:SourceClock;
  /** One level of reversible timeline parking. Playback never traverses these copies. */
  stackOrigin?:import('./audition').StackOrigin;
  takeDrafts?:{takeId:string;content:import('./productionSession').BundleContent}[];
  bundle?:ShotBundle;
  takeStack?:import('./takeStack').Stack;
  /** Playback copy only. Duration after mapping cuts onto the output frame grid. */
  takePart?:{clipId:string;frames:number;fullFrames:number};
  disabled?:boolean;
  volumeKeys?:Point[];
  panKeys?:Point[];
  audioPan?:number; pitchSemitones?:number; id: string; assetId: string; start: number; end: number; offset?: number; volume: number; shotId?: string; locked?: boolean; groupId?: string; matchPrevious?: boolean; gapBridge?: boolean; speed?: number; flipX?: boolean; flipY?: boolean; muted?: boolean; scale?: number; x?: number; y?: number; fadeIn?: number; fadeOut?: number; transitionIn?: ClipTransition; color?: ClipColor; motion?: ClipMotionType; keyframes?: TransformKeyframe[]; upscale?: ClipUpscaleInfo;}
export interface SequenceOverlay extends SequenceClip {offset: number; track?: number; opacity?: number;}
export interface SequenceAudio extends SequenceClip {
  cue?:AudioCue;
  /** Resolved stem only. Keeps sub-frame audio boundaries and original mix bus. */
  audioPart?:{clipId:string; department:Department; ownerTrack?:string; embedded?:boolean};
  offset: number; muted: boolean; track?: number; eqPreset?: AudioEqPreset;}
export type ProductionSequence = {explainer?:import('./explainer').ExplainerPlan;animatic?:GuideBook;session?:SceneSession; binAssetIds?:string[]; shooting?: ShootingPlan; clips: SequenceClip[]; audio: SequenceAudio[]; overlays?: SequenceOverlay[]; titles?: SequenceTitle[]; adjustments?: SequenceAdjustmentLayer[]; audioMix?: SequenceAudioMix; ratio: ProjectRatio; frameSize?: FrameSize; resolution: SequenceResolution; fps: SequenceFps; dropFrame?: boolean; markers?: TimelineMarker[]; audioTrackCount?: number; overlayTrackCount?: number; underlayTrackCount?: number; trackStates?: Record<string, TrackState>;};
export interface NamedSequence {id: string; name: string; sequence: ProductionSequence;}
export interface ProductionStudio {
  storyboard?: StoryBoard;
  development?: Development;
  hybrid?: HybridProduction;
  workshop?: import('./cameraLab').Workshop;
  pendingGapFills?: import('./gapPlacement').GapTarget[];
  promptAssets?: import('./productionSession').PromptAsset[];
  shootingTakes?:import("./shootingTakes").ShootingTakeStore;
  story?:import("./storyHierarchy").StoryGraph;
  brief: string; look: string; defaultReferenceAssetIds: string[];
  scenes: ProductionScene[]; shots: ProductionShot[];
  sequence: ProductionSequence;
  referenceSheets?: ReferenceSheet[];
  defaultReferenceSheetIds?: string[];
  activeSequence?: {id: string; name: string};
  savedSequences?: NamedSequence[];
}
export const emptyStudio = (): ProductionStudio => ({brief:'', look:'', defaultReferenceAssetIds:[], scenes:[], shots:[], sequence:{clips:[],audio:[],ratio:'16:9',resolution:'720p',fps:24}});
export function studioAssetIds(studio?: ProductionStudio): string[] {
  return studio ? [...hybridMedia(studio.hybrid),...storyMedia(studio.storyboard), ...designAssetIds(studio.development), ...studio.defaultReferenceAssetIds, ...(studio.referenceSheets||[]).flatMap(s=>s.assetIds), ...(studio.story?.placements||[]).map(p=>p.renderInPlace?.assetId).filter(Boolean) as string[], ...studio.shots.flatMap(s => [...s.referenceAssetIds, ...Object.keys(s.takeNotes||{}), s.storyboardAssetId, s.approvedAssetId].filter(Boolean) as string[]), ...[studio.sequence, ...(studio.savedSequences || []).map(s=>s.sequence)].flatMap(q=>[...explainerAssetIds(q.explainer),...guideMedia(q),...sessionAssetIds(q), ...referenceIds(q.shooting), ...[...q.clips, ...q.audio, ...(q.overlays||[])].flatMap(c=>[c.assetId,...motionAssetIds(c.motionSource),...(c.takeStack?.comps??[]).flatMap(comp=>comp.segments.map(s=>s.assetId)), c.upscale?.originalAssetId, c.upscale?.upscaledAssetId].filter(Boolean) as string[])])] : [];
}
export function localMediaUrls(value: unknown): string[] {
  if (typeof value === 'string') return value.startsWith('/library/') || value.startsWith('/projects/') ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(localMediaUrls);
  return value && typeof value === 'object' ? Object.values(value).flatMap(localMediaUrls) : [];
}

export function bundleAssetIds(studio?:ProductionStudio){
  const store=studio?.shootingTakes;
  return new Set([...(studio?[studio.sequence,...(studio.savedSequences??[]).map(s=>s.sequence)].flatMap(sessionAssetIds):[]),...(store?.versions??[]).flatMap(v=>referenceIds(v.plan)),...(store?.jobs??[]).flatMap(j=>j.outputAssetIds),...(store?.snapshots??[]).flatMap(s=>[...(s.bundle?.session?contentIds(s.bundle.session.draft):[]),...s.manifest.map(m=>m.assetId),...referenceIds(s.bundle?.plan)])]);
}
