import {
  clamp, round, setCameraMode, putCameraKey, startAt,
  type AimLock, type CameraKey, type CameraScene, type CameraShot,
} from '../../models/cameraLab';
import { targetIndex } from '../../models/setPresets';
import { cameraAt, focusPoint, unlockPose } from './camera';
import { ACTOR, MAIN_PROP, POSTER, centerOn, focusAt } from './cameraPicking';

type View = ReturnType<typeof cameraAt>;
export type CameraHeight = 'ground' | 'eye' | 'high' | 'overhead';

export function aimIndex(s: CameraScene, target: Pick<AimLock, 'subject' | 'targetIndex' | 'targetId'>) {
  if (target.subject === 'moving') return targetIndex(s, target);
  if (target.subject === 'actor') return ACTOR;
  if (target.subject === 'sign') return POSTER;
  return MAIN_PROP;
}

export function lockFor(s: CameraScene, index: number, anchor: AimLock['anchor']): AimLock {
  if (index === ACTOR) return { subject: 'actor', anchor };
  if (index === MAIN_PROP) return { subject: 'prop', anchor };
  if (index === POSTER && s.set === 'cinema') return { subject: 'sign', anchor };
  const item = s.extras[index];
  if (!item) return;
  return { subject: 'moving', targetIndex: index, ...(item.id && { targetId: item.id }), anchor };
}

export function aimPoint(s: CameraScene, frame: number, index: number) {
  const ref = lockFor(s, index, 'center');
  if (ref) return focusPoint(s, ref.subject, frame / (startAt(s) - 1), index);
}

// Converting a world point back to rail coordinates lets a locked head move
// around a different subject without moving the original pivot for every key.
export function cameraPosition(v: View, position: number[]): Partial<CameraKey> {
  const [x,y,z] = position.map((n,i) => n - v.target[i]);
  const radius = Math.hypot(x,z);
  // When the pedestal alone cannot supply the height, reserve enough
  // of the 20 m boom for the vertical component. Truck supplies the rest.
  const lift = clamp(Math.abs(y) - 20, 0, 20);
  const horizontal = Math.min(radius, Math.sqrt(400 - lift * lift));
  const truck = Math.min(20, Math.sqrt(Math.max(0, radius ** 2 - horizontal ** 2)));
  const angle = radius < 1e-6 ? v.orbit : (Math.atan2(x,z) - Math.atan2(truck,horizontal)) * 180 / Math.PI;
  const nearest = angle + 360 * Math.round((v.orbit - angle) / 360);
  // Near a pole, use the pedestal for the remaining rise instead of
  // letting the 89° elevation limit push the camera sideways.
  const maxAngle = 89 * Math.PI / 180;
  const reach = Math.min(Math.hypot(horizontal, y), horizontal / Math.cos(maxAngle));
  const d = clamp(Math.max(lift / Math.sin(maxAngle), reach), .4, 20);
  const elevation = Math.min(89, Math.acos(clamp(horizontal / d, 0, 1)) * 180 / Math.PI) * (y < 0 ? -1 : 1);
  return {
    orbit: round(Math.abs(nearest) <= 360 ? nearest : angle, 5),
    elevation: round(elevation, 5), d: round(d, 5), truck: round(truck, 5),
    pedestal: round(clamp(y - d * Math.sin(elevation * Math.PI / 180), -20, 20), 5),
    ...(v.key.railDepth!==undefined&&{railDepth:0}),
  };
}

export function setWorldHeight(v: View, height: number): Partial<CameraKey> {
  const pedestal = (v.key.pedestal ?? 0) + height - v.at[1];
  if (Math.abs(pedestal) <= 20) return { pedestal: round(pedestal, 5) };
  return cameraPosition(v, [v.at[0],height,v.at[2]]);
}

export function heightShot(s: CameraScene, shot: CameraShot, frame: number, point: number[], height: CameraHeight | number) {
  const t = frame / (shot.frameCount - 1);
  const v = cameraAt(s,shot,t);
  const y = typeof height === 'number' ? height : height === 'ground' ? .1 : height === 'eye' ? 1.6 :
    height === 'high' ? Math.max(4.5, point[1] + 3) : point[1] + 5;
  // A tiny horizontal separation gives the overhead view a stable up direction.
  const yaw = v.orbit * Math.PI / 180;
  const change = height === 'overhead' ? cameraPosition(v, [
    point[0] + .09 * Math.sin(yaw), y, point[2] + .09 * Math.cos(yaw),
  ]) : setWorldHeight(v, y);
  const placed = putCameraKey(setCameraMode(shot,'manual'),frame,{ ...v.key, ...change });
  if (shot.aimLock) return placed;
  const next = cameraAt(s,placed,t);
  return putCameraKey(placed,frame,{ ...next.key, ...centerOn(next,point) });
}

// Keep this frame's picture on release. Other keys retain the manual head
// settings that were present before the constraint was applied.
export function releaseAim(s: CameraScene, shot: CameraShot, frame: number) {
  if (!shot.aimLock) return shot;
  const t = frame / (shot.frameCount - 1);
  const v = cameraAt(s,shot,t);
  const { aimLock, ...free } = shot;
  if(shot.subject==='moving')free.fixedPivot=v.target;
  return putCameraKey(free,frame,{
    ...v.key, ...unlockPose(s,shot,t), ...(v.key.focus === 'target' ? focusAt(v.focus) : {}),
  });
}
