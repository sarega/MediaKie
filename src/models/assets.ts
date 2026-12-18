export const ASSET_ROLES = ['character', 'location', 'object', 'style', 'storyboard', 'video', 'voice', 'music', 'other'] as const;
export type AssetRole = typeof ASSET_ROLES[number];
export type AssetKind = 'image' | 'video' | 'audio' | 'archive';
export interface ProductionAsset {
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
export interface SharedLibrary {assets: SharedAsset[]; warnings: string[];}
export interface ProductionLibrary {
  schemaVersion: 1;
  revision: number;
  assets: ProductionAsset[];
  studio?: ProductionStudio;
}
export interface ProductionScene {id: string; title: string; notes: string;}
export const SHEET_KINDS=['character','location','object','style'] as const;
export type SheetKind=typeof SHEET_KINDS[number];
export interface ReferenceSheet {id:string;name:string;kind:SheetKind;notes:string;assetIds:string[];}
export interface ProductionShot {
  id: string; sceneId: string; title: string; action: string; camera: string; lighting: string; dialogue: string;
  duration: number; referenceAssetIds: string[]; storyboardAssetId?: string; approvedAssetId?: string;
  modelId: string; category: string; settings: Record<string, unknown>;
  referenceSheetIds?: string[];
  inheritReferences?: boolean; takeNotes?: Record<string,string>;
}
export interface SequenceClip {id: string; assetId: string; start: number; end: number; volume: number; shotId?: string; locked?: boolean; matchPrevious?: boolean; speed?: number; flipX?: boolean; flipY?: boolean;}
export interface SequenceAudio extends SequenceClip {offset: number; muted: boolean;}
export type ProductionSequence = {clips: SequenceClip[]; audio: SequenceAudio[]; ratio: '16:9'|'9:16'|'1:1'; resolution: '720p'|'1080p'; fps: 24|25|30;};
export interface NamedSequence {id: string; name: string; sequence: ProductionSequence;}
export interface ProductionStudio {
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
  return studio ? [...studio.defaultReferenceAssetIds, ...(studio.referenceSheets||[]).flatMap(s=>s.assetIds), ...studio.shots.flatMap(s => [...s.referenceAssetIds, ...Object.keys(s.takeNotes||{}), s.storyboardAssetId, s.approvedAssetId].filter(Boolean) as string[]), ...[studio.sequence, ...(studio.savedSequences || []).map(s=>s.sequence)].flatMap(q=>[...q.clips, ...q.audio].map(c=>c.assetId))] : [];
}
export function localMediaUrls(value: unknown): string[] {
  if (typeof value === 'string') return value.startsWith('/library/') || value.startsWith('/projects/') ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(localMediaUrls);
  return value && typeof value === 'object' ? Object.values(value).flatMap(localMediaUrls) : [];
}
