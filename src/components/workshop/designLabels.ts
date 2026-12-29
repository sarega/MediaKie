import { ui } from '../../i18n';
import type { DesignRole, DesignKind, DesignSource, DesignVersion, StudyKind } from '../../models/workshopDesign';

export const kindLabel = (kind: DesignKind) => ({
  character: ui('Character'), wardrobe: ui('Wardrobe'), place: ui('Place'),
  map: ui('Map'), prop: ui('Prop'), other: ui('Other'),
})[kind];
export const roleLabel = (role: DesignRole) => ({
  design: ui('Whole design'), face: ui('Face'), wardrobe: ui('Wardrobe'),
  profile: ui('Side view'), surface: ui('Surface / pattern'), plan: ui('Floor plan'),
})[role];
export const sourceLabel = (role: DesignSource['role']) => ({
  picture: ui('On canvas'), palette: ui('Color sample'), reference: ui('View only'),
})[role];
export const lookLabel = (look: DesignVersion['look']) => ({
  natural: ui('Original colors'), pencil: ui('Pencil sketch'), warm: ui('Warm light'), cool: ui('Cool light'),
})[look];
export const layoutLabel = (layout: DesignVersion['layout']) => ({
  single: ui('First picture'), grid: ui('Grid'), inset: ui('Main + details'),
})[layout];
export const studyLabel = (kind: StudyKind) => ({
  layout: ui('Grid / main + details'), light: ui('Warm / cool light'), drawing: ui('Pencil / color'),
  moon: ui('Moon on left / right'),
})[kind];
export const versionLabel = (v: DesignVersion) =>
  ui('Version {0}', v.number) + (v.proposal ? ' · '+v.proposal.variant : '');
