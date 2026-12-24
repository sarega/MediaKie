// Scene Bin category classification for Shooting Mode (Cast / Location / Props / Ref Media)
import type { ProductionAsset } from './assets';
import type { ReferenceRole } from './shooting';

export type SceneBinCategory = 'all' | 'character' | 'location' | 'prop' | 'ref-media';

export const SCENE_BIN_CATEGORIES: Array<{
  id: SceneBinCategory;
  label: string;
  tag?: string;
  trackRole: ReferenceRole;
}> = [
  { id: 'all', label: 'All', trackRole: 'Other' },
  { id: 'character', label: 'Cast', tag: 'scene:character', trackRole: 'Character' },
  { id: 'location', label: 'Location', tag: 'scene:location', trackRole: 'Location' },
  { id: 'prop', label: 'Props', tag: 'scene:prop', trackRole: 'Object' },
  { id: 'ref-media', label: 'Ref V/A', tag: 'scene:ref-media', trackRole: 'Motion' },
];

export function assetMatchesSceneCategory(asset: ProductionAsset, category: SceneBinCategory): boolean {
  if (category === 'all') return true;
  const tags = (asset.tags || []).map((t) => t.toLowerCase());
  const role = String(asset.role || '').toLowerCase();
  if (category === 'character') {
    return role === 'character' || tags.some((t) => t === 'scene:character' || t === 'character' || t === 'cast');
  }
  if (category === 'location') {
    return role === 'location' || tags.some((t) => t === 'scene:location' || t === 'location' || t === 'set');
  }
  if (category === 'prop') {
    return (
      role === 'style' ||
      role === 'storyboard' ||
      tags.some((t) => t === 'scene:prop' || t === 'prop' || t === 'props' || t === 'object' || t === 'wardrobe')
    );
  }
  if (category === 'ref-media') {
    return asset.kind === 'video' || asset.kind === 'audio' || tags.includes('scene:ref-media');
  }
  return true;
}

export function tagForSceneCategory(category: SceneBinCategory): string | null {
  return SCENE_BIN_CATEGORIES.find((c) => c.id === category)?.tag ?? null;
}
