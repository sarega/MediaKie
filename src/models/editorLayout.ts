export type EditorLayoutPreferences={libraryWidth:number;inspectorWidth:number;upperFraction:number};
export const defaultEditorLayout:EditorLayoutPreferences={libraryWidth:280,inspectorWidth:250,upperFraction:0.62};
export const editorLayoutKey='mediakie-editor-panel-layout-v1';
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
export function readEditorLayout(value:unknown):EditorLayoutPreferences{
  const p=(value&&typeof value==='object'?value:{}) as Partial<EditorLayoutPreferences>;
  const valid=(n:unknown,fallback:number,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)?clamp(n,min,max):fallback;
  return {
    libraryWidth:valid(p.libraryWidth,defaultEditorLayout.libraryWidth,180,800),
    inspectorWidth:valid(p.inspectorWidth,defaultEditorLayout.inspectorWidth,190,800),
    upperFraction:valid(p.upperFraction,defaultEditorLayout.upperFraction,0,1),
  };
}
export const editorPanelGap=8;
export const editorPreviewMin=260;
export const editorLibraryMin=180;
export const editorInspectorMin=190;
export const editorUpperMin=160;
export const editorTrackMin=144;
export function resolveEditorLayout(width:number,height:number,toolbarHeight:number,timelineHeaderHeight:number,prefs:EditorLayoutPreferences,library:boolean,inspector:boolean){
  const sideCount=Number(library)+Number(inspector);
  const minimum=editorPreviewMin+(library?editorLibraryMin:0)+(inspector?editorInspectorMin:0)+sideCount*editorPanelGap;
  const stacked=width<minimum;
  const sideBudget=Math.max(0,width-editorPreviewMin-sideCount*editorPanelGap);
  let libraryWidth=library?Math.max(editorLibraryMin,prefs.libraryWidth):0;
  let inspectorWidth=inspector?Math.max(editorInspectorMin,prefs.inspectorWidth):0;
  // Preserve the central preview and shrink side panels proportionately on smaller displays.
  const excess=libraryWidth+inspectorWidth-sideBudget;
  if(excess>0&&!stacked){
    const libraryFlex=library?libraryWidth-editorLibraryMin:0,inspectorFlex=inspector?inspectorWidth-editorInspectorMin:0;
    const flex=libraryFlex+inspectorFlex;
    if(flex>0){libraryWidth-=excess*libraryFlex/flex;inspectorWidth-=excess*inspectorFlex/flex;}
  }
  const verticalBudget=Math.max(editorUpperMin+editorTrackMin,height-toolbarHeight-timelineHeaderHeight-34);
  const maxUpper=verticalBudget-editorTrackMin;
  const upperHeight=clamp(Math.round(verticalBudget*prefs.upperFraction),editorUpperMin,maxUpper);
  return {
    stacked,libraryWidth:Math.round(libraryWidth),inspectorWidth:Math.round(inspectorWidth),
    maxLibrary:Math.max(editorLibraryMin,Math.min(800,sideBudget-inspectorWidth)),
    maxInspector:Math.max(editorInspectorMin,Math.min(800,sideBudget-libraryWidth)),
    upperHeight,trackHeight:verticalBudget-upperHeight,verticalBudget,maxUpper,
  };
}
