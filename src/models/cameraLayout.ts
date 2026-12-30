export const cameraLayoutKey = 'mediakie-camera-layout-v1';
export type CameraPanel = 'keys' | 'animatic' | 'inspector';
type Size = CameraPanel | 'curves' | 'inspectorHeight';
export interface CameraLayout {
  hidden: Partial<Record<CameraPanel, boolean>>;
  sizes: Partial<Record<Size, number>>;
}

export function readCameraLayout(value?: unknown): CameraLayout {
  const input = value as Partial<CameraLayout>;
  const hidden: CameraLayout['hidden'] = {}, sizes: CameraLayout['sizes'] = {};
  for (const name of ['keys', 'animatic', 'inspector'] as const) {
    if (input?.hidden?.[name] === true) hidden[name] = true;
  }
  for (const name of ['keys', 'animatic', 'inspector', 'curves', 'inspectorHeight'] as const) {
    const n = input?.sizes?.[name];
    if (Number.isFinite(n) && n > 0) sizes[name] = Math.round(n);
  }
  return { hidden, sizes };
}

export interface LabBounds {
  width: number;
  height: number;
  stacked: boolean;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)));
export const panelGap = 10;

// Only preferences are persisted. Fit them to the current content box on each
// resize, so a narrow window or a temporary preview never overwrites a layout.
export function resolveCameraLayout(
  { width, height, stacked }: LabBounds, prefs: CameraLayout,
  graph: boolean, expanded: boolean, clean: boolean,
) {
  const { hidden, sizes } = prefs;
  const keys = !clean && !hidden.keys;
  const animatic = !expanded && !clean && !hidden.animatic;
  const inspector = !expanded && !clean && !hidden.inspector;
  const curves = keys && graph;
  const keySize = curves ? 'curves' : 'keys';
  const sideSize = stacked ? 'inspectorHeight' : 'inspector';
  const sideMin = stacked ? 240 : 324;
  const sideMax = stacked ? 1200 : Math.max(sideMin, Math.min(width - 480 - panelGap, Math.floor(width * .5), 880));
  const sideDefault = stacked ? 540 : width <= 1084 ? 338 : clamp(width * .29, 344, 420);
  const side = clamp(sizes[sideSize] ?? sideDefault, sideMin, sideMax);

  // On small screens the inspector sits below a vertically split editing area.
  const shortSide = stacked && !expanded && !clean;
  const editorHeight = shortSide ? clamp(width * .68, 368, 540) + 195 + (curves ? 132 : 0) : height;
  const minKeys = curves ? 161 : 78;
  const minBoard = shortSide ? 146 : 64;
  const seams = (Number(keys) + Number(animatic)) * panelGap;
  const minimum = seams + (keys ? minKeys : 0) + (animatic ? minBoard : 0);
  // Keep the camera toolbar, transport and a usable picture visible together.
  const budget = Math.max(minimum, editorHeight - 80 - clamp(editorHeight * .37, 136, 250));
  const maxKeys = curves ? 600 : 160;
  const defaultKeys = curves ? clamp(editorHeight * .28, 182, 238) : 84;
  const keyHeight = keys ? clamp(sizes[keySize] ?? defaultKeys, minKeys,
    Math.min(maxKeys, budget - seams - (animatic ? minBoard : 0))) : 0;
  const boardMax = Math.max(minBoard, Math.min(520, budget - seams - keyHeight));
  const defaultBoard = shortSide ? 185 : curves && editorHeight < 800 ? 72 : clamp(editorHeight * .26, 132, 230);
  const boardHeight = animatic ? clamp(sizes.animatic ?? defaultBoard, minBoard, boardMax) : 0;
  const keyMax = Math.max(minKeys, Math.min(maxKeys, budget - seams - boardHeight));

  return {
    editorHeight,
    minHeight: minimum + 75 + 120,
    inspector: { visible: inspector, size: sideSize, value: side, min: sideMin, max: sideMax },
    keys: { visible: keys, size: keySize, value: keyHeight, min: minKeys, max: keyMax },
    animatic: { visible: animatic, size: 'animatic', value: boardHeight, min: minBoard, max: boardMax },
  } as const;
}
