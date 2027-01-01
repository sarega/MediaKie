import { editorCatalog, type ShortcutMap } from './editorShortcuts';
import { displayShortcut, makeCatalog, type BindingMap, type KeyEvent } from './shortcutCatalog';

export const cameraGroups = [
  {label:'Camera tools', commands:[
    ['head','Pan / Tilt','1'],
    ['zoom','Zoom','2'],
    ['slide','Truck / Pedestal','3'],
    ['orbit','Orbit','4'],
    ['dolly','Dolly','5'],
    ['roll','Roll','6'],
    ['focus','Focus','7'],
  ]},
  {label:'Camera framing', commands:[
    ['aim','Aim at selection','C'],
    ['lock','Lock / unlock subject','L'],
    ['left','Lock on the left third'],
    ['center','Lock in the center'],
    ['right','Lock on the right third'],
    ['ground','Ground'],['eye','Eye level'],['high','High angle'],['overhead','Overhead'],
  ]},
  {label:'Camera preview', commands:[
    ['expand','Expand / restore viewport','F'],
    ['clean','Show / hide controls','H'],
    ['play','Play / Pause','Space'],
    ['previousFrame','Previous frame','ArrowLeft'],
    ['nextFrame','Next frame','ArrowRight'],
  ]},
  {label:'Shot keyframes', commands:[
    ['key','Add keyframe','K'],
    ['undo','Undo','Mod+Z'],
    ['remove','Remove selected object in Objects','Delete','Backspace'],
  ]},
] as const;
export const agentGroups = [
  {label:'Agent', commands:[
    ['toggle','Show / hide Agent window','Mod+Shift+K'],
    ['mediakie','Open MediaKie Agent'],
    ['codex','Open Codex CLI'],
    ['claude','Open Claude Code CLI'],
  ]},
] as const;

export type CameraCommand=typeof cameraGroups[number]['commands'][number][0];
export type AgentCommand=typeof agentGroups[number]['commands'][number][0];
export type CameraKeys=BindingMap<CameraCommand>;
export type AgentKeys=BindingMap<AgentCommand>;
export const cameraCatalog=makeCatalog<CameraCommand>('mediakie-camera-shortcuts-v1',cameraGroups);
export const agentCatalog=makeCatalog<AgentCommand>('mediakie-agent-shortcuts-v1',agentGroups,{requireCombo:true});
export const profiles={editor:editorCatalog,camera:cameraCatalog,agent:agentCatalog};
export type ShortcutArea=keyof typeof profiles;
export type Profiles={editor:ShortcutMap;camera:CameraKeys;agent:AgentKeys};
export const areaNames={editor:'Video Editor',camera:'Camera Lab',agent:'Agent'} as const;

export const defaultProfiles:Profiles={editor:editorCatalog.defaults,camera:cameraCatalog.defaults,agent:agentCatalog.defaults};

export function cameraCommand(event:KeyEvent,keys=cameraCatalog.defaults){
  // The physical keypad belongs to view navigation. Tool shortcuts stay
  // on the main row. With Num Lock off, respect the focused input.
  if(/^Numpad(?:[0-9]|Decimal|Add|Subtract)$/.test(event.code))return;
  return cameraCatalog.match(event,keys);
}

// The two workspaces may reuse a key. A global Agent binding must not mask
// a local one, including an override made before the Agent category existed.
export function shortcutConflict(all:Profiles,area:ShortcutArea,key:string){
  if(area!=='agent'){
    const id=agentCatalog.owner(all.agent,key);
    if(id)return agentCatalog.label(id);
  }else{
    const editor=editorCatalog.owner(all.editor,key);
    if(editor)return editorCatalog.label(editor);
    const camera=cameraCatalog.owner(all.camera,key);
    if(camera)return cameraCatalog.label(camera);
  }
}
export function loadProfiles(get:(key:string)=>string|null):Profiles{
  const all={
    editor:editorCatalog.read(get(editorCatalog.storageKey)),
    camera:cameraCatalog.read(get(cameraCatalog.storageKey)),
    agent:{...agentCatalog.read(get(agentCatalog.storageKey))},
  };
  for(const [id] of agentGroups[0].commands)
    all.agent[id]=all.agent[id].filter(k=>!shortcutConflict(all,'agent',k));
  return all;
}
export function profileChanges(all:Profiles){
  return {editor:editorCatalog.changes(all.editor),camera:cameraCatalog.changes(all.camera),agent:agentCatalog.changes(all.agent)};
}

export const shortcutTitles={editor:'Video Editor shortcuts',camera:'Camera Lab shortcuts',agent:'Agent shortcuts'};
export const fixedCameraKeys=[
  ['Object move / rotate / resize','G / R / S'],['Choose an axis, type a value, apply','X / Y / Z · Enter'],
  ['Snap turn to 15°','Ctrl / ⌘'],['Fine adjustment','Shift'],
  ['World / Camera','0 / Num 0'],['Front / Right / Top','Num 1 / 3 / 7'],
  ['Opposite view','Num 9'],['Perspective / Orthographic','Num 5'],
  ['Orbit / Pan','MMB / Shift + MMB'],['Frame selection in World','Num .'],
  ['Frame all','Home'],['Align camera to view',displayShortcut('Mod+Alt+Num 0')],
  ['Aim from Plan','Enter'],['Select in Plan','Space'],['Close menu or restore preview','Esc'],
  ['Step 10 frames on the keyframe ruler','Shift + ← / →'],['Retime a focused keyframe','Alt + ← / →'],
  ['Go to first or last frame on the ruler','Home / End'],['Remove an interior keyframe','Delete / Backspace'],
  ['Adjust the selected curve point','↑ / ↓'],['Resize a focused panel divider','← / → / ↑ / ↓'],
];
