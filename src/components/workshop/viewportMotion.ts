import { cameraChannels, channelLocked } from '../../models/cameraMotion';
import { clamp, round, type CameraKey, type CameraShot } from '../../models/cameraLab';
import type { cameraAt } from './camera';
import { focusAt } from './cameraPicking';

export type ViewportTool = 'head' | 'zoom' | 'slide' | 'orbit' | 'dolly' | 'roll' | 'focus';
type View = ReturnType<typeof cameraAt>;

export function toolLocked(shot: CameraShot, frame: number, tool: ViewportTool) {
  switch (tool) {
    case 'zoom': return channelLocked(shot, frame, 'mm');
    case 'dolly': return channelLocked(shot, frame, 'd');
    case 'slide': return channelLocked(shot, frame, 'truck');
    case 'orbit': return channelLocked(shot, frame, 'orbit');
    default: return false;
  }
}

export function zoomLens(start: number, amount: number) {
  const { min, max } = cameraChannels.mm;
  return round(clamp(start * Math.exp(amount), min, max), 1);
}

// All deltas are fractions of the picture, measured once from pointer-down.
// Never compound rounding error or apply a new focal length midway through a drag.
export function dragCamera(mode: ViewportTool, view: View, x: number, y: number): Partial<CameraKey> {
  const adjusted = (key: keyof typeof cameraChannels, delta: number) => {
    const { min, max, step } = cameraChannels[key];
    return round(clamp((view.key[key] ?? 0) + delta, min, max), step >= 0.1 ? 1 : 2);
  };
  switch (mode) {
    case 'head': return { pan: adjusted('pan', x * view.hfov), tilt: adjusted('tilt', -y * view.vfov) };
    case 'slide': return { truck: adjusted('truck', x * view.frameWidth),
      pedestal: adjusted('pedestal', -y * view.frameWidth / view.aspect) };
    case 'orbit': return { orbit: adjusted('orbit', x * 180), elevation: adjusted('elevation', -y * 90) };
    case 'roll': return { roll: adjusted('roll', x * 180) };
    case 'zoom': return { mm: zoomLens(view.focal, -y * 2) };
    case 'dolly': return { d: adjusted('d', y * view.d) };
    case 'focus': return focusAt(view.focus * Math.exp(-y * 2));
  }
}
