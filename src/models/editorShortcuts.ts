import { makeCatalog, type BindingMap } from './shortcutCatalog';
export {bindingFromEvent, displayShortcut, isReserved, shortcutHint, shortcutText} from './shortcutCatalog';

// One catalog drives the keyboard handler, the Settings editor and the on-screen hints.
// Mod is Command on macOS and Control on other keyboards. Accept both at runtime.
export const shortcutGroups = [
  {label:'Actions', commands:[
    ['aiGen','Show / hide AI Gen','Shift+G'],
    ['switchMode','Switch Shooting / Editing','Shift+E'],
    ['toggleLibrary','Show / hide Project Library','Shift+B'],
  ]},
  {label:'Playback', commands:[
    ['play','Play / Pause','Space'],
    ['shuttleBack','Shuttle reverse','J'],
    ['shuttlePause','Stop shuttle','K'],
    ['shuttleForward','Shuttle forward','L'],
    ['previousFrame','Previous frame','ArrowLeft'],
    ['nextFrame','Next frame','ArrowRight'],
    ['previousTenFrames','Back 10 frames','Shift+ArrowLeft'],
    ['nextTenFrames','Forward 10 frames','Shift+ArrowRight'],
    ['previousCut','Previous cut','ArrowUp'],
    ['nextCut','Next cut','ArrowDown'],
    ['fullscreen','Full screen preview','F'],
  ]},
  {label:'Editing', commands:[
    ['split','Split at playhead','S','Mod+B'],
    ['toggleClip','Disable / enable selected clips','V'],
    ['remove','Remove clip','Delete','Backspace'],
    ['link','Link selected clips','Mod+G'],
    ['unlink','Unlink clips','Mod+Shift+G'],
    ['rippleTrimHead','Ripple trim head to playhead','Q'],
    ['rippleTrimTail','Ripple trim tail to playhead','W'],
    ['nudgeBack','Nudge left 1 frame','Comma'],
    ['nudgeForward','Nudge right 1 frame','Period'],
    ['nudgeBackTen','Nudge left 10 frames','Shift+Comma'],
    ['nudgeForwardTen','Nudge right 10 frames','Shift+Period'],
    ['matchFrame','Match frame','Shift+F'],
  ]},
  {label:'Clipboard & history', commands:[
    ['undo','Undo','Mod+Z'],
    ['redo','Redo','Mod+Shift+Z','Mod+Y'],
    ['copy','Copy','Mod+C'],
    ['cut','Cut','Mod+X'],
    ['paste','Paste','Mod+V'],
    ['duplicateRegion','Duplicate Shooting region','Mod+D'],
  ]},
  {label:'Timeline', commands:[
    ['marker','Add marker at playhead','M'],
    ['markIn','Mark In','I'],
    ['markOut','Mark Out','O'],
    ['clearInOut','Clear In / Out','Alt+X'],
    ['timelineAgent','AI Timeline Co-Pilot','Shift+P'],
    ['fitTimeline','Fit timeline','Shift+Z'],
    ['zoomIn','Zoom timeline in','Mod+ArrowRight'],
    ['zoomOut','Zoom timeline out','Mod+ArrowLeft'],
    ['tallerTracks','Increase track height','Mod+ArrowUp'],
    ['shorterTracks','Decrease track height','Mod+ArrowDown'],
  ]},
] as const;

export type EditorCommand=typeof shortcutGroups[number]['commands'][number][0];
export type ShortcutMap=BindingMap<EditorCommand>;
export const shortcutStorageKey='mediakie-editor-shortcuts-v1';
export const editorCatalog=makeCatalog<EditorCommand>(shortcutStorageKey, shortcutGroups, {
  added:['timelineAgent','tallerTracks','shorterTracks','aiGen','switchMode','toggleLibrary'],
});
export const { defaults:defaultShortcuts, label:commandLabel, owner:shortcutOwner, match:editorShortcut,
  update:updateShortcut, changes:shortcutChanges, read:readShortcuts } = editorCatalog;
