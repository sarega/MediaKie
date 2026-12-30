import { cameraCommand, cameraGroups, type CameraKeys } from '../../models/workspaceShortcuts';
import type { KeyEvent } from '../../models/shortcutCatalog';
import { cameraChannels, channelLocked } from '../../models/cameraMotion';
import { clamp, round, type CameraKey, type CameraShot } from '../../models/cameraLab';
import type { cameraAt } from './camera';
import { cameraPosition } from './cameraAim';
import { focusAt } from './cameraPicking';

// The menu and keyboard share one stable order, independent of translation.
export const viewportTools = cameraGroups[0].commands.map(([id])=>id);
export type ViewportTool = typeof viewportTools[number];
type View = ReturnType<typeof cameraAt>;

export function shortcutTool(e: Pick<KeyboardEvent, 'code'|'key'> & Partial<KeyEvent>,keys?:CameraKeys) {
  const command=cameraCommand(e as KeyEvent,keys);
  return viewportTools.find(id=>id===command);
}

export function toolLocked(shot: CameraShot, frame: number, tool: ViewportTool) {
  switch (tool) {
    // A pinned head uses the same free-key placement as dragging in Plan.
    case 'head': return false;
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
export function dragCamera(mode: ViewportTool, view: View, x: number, y: number, free = true): Partial<CameraKey> {
  const adjusted = (key: keyof typeof cameraChannels, delta: number) => {
    const { min, max, step } = cameraChannels[key];
    return round(clamp((view.key[key] ?? 0) + delta, min, max), step >= 0.1 ? 1 : 2);
  };
  // With a pinned subject a head-only turn would do nothing. Move the
  // camera around the pin instead. Keep Dolly on a restricted rail when set.
  if (view.lockPoint && (mode === 'head' || mode === 'orbit' || (mode === 'dolly' && free) || mode === 'slide')) {
    const p = view.lockPoint;
    const [rx,ry,rz] = view.at.map((n,i) => n-p[i]);
    const distance = Math.max(.01,Math.hypot(rx,ry,rz));
    const yaw = Math.atan2(rx,rz);
    if (mode === 'slide') {
      const width = distance * view.gate / view.focal;
      return cameraPosition(view, [view.at[0]+x*width*Math.cos(yaw), Math.max(.1,view.at[1]-y*width/view.aspect),
        view.at[2]-x*width*Math.sin(yaw)]);
    }
    const orbit = yaw + x * (mode === 'head' ? view.hfov : mode === 'orbit' ? 180 : 0) * Math.PI / 180;
    const rise = Math.atan2(ry,Math.hypot(rx,rz)) * 180 / Math.PI;
    const elevation = clamp(rise - y * (mode === 'head' ? view.vfov : mode === 'orbit' ? 90 : 0), -89.9, 89.9) * Math.PI / 180;
    const range = mode === 'dolly' ? clamp(distance * Math.exp(y), .4, 40) : distance;
    return cameraPosition(view, [p[0] + range*Math.cos(elevation)*Math.sin(orbit), Math.max(.1,p[1]+range*Math.sin(elevation)),
      p[2]+range*Math.cos(elevation)*Math.cos(orbit)]);
  }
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
