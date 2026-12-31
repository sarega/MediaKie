export const maxPrimaryClips = 2000;
export const maxOverlayClips = 500;
// Keep this limit in sync with the native mixer strip table in monitor.rs.
export const maxVideoTracks = 32;
export const maxOverlayTracks = maxVideoTracks - 1;
export type ShootingTarget = `V${number}`;
export const shootingTargets = Array.from({length:maxVideoTracks}, (_,i):ShootingTarget => `V${i+1}`);
export function isShootingTarget(value:unknown):value is ShootingTarget {
  return typeof value === 'string' && shootingTargets.includes(value as ShootingTarget);
}
export function isPictureTrack(value:unknown) {
  return value === 'B1' || value === 'B2' || isShootingTarget(value);
}
