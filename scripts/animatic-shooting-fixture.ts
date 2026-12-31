import {emptyStudio, type ProductionAsset} from '../src/models/assets';
import {makeCameraScene, retimeCameraShot} from '../src/models/cameraLab';
import {appendAnimatic} from '../src/models/workshopAnimatic';

export const note = 'Use @Animatic for camera motion and @Character for the actor.';
export const modelId = 'wan/3-0-video';
export function animaticCut(){
  const initial=emptyStudio();
  const scene=makeCameraScene({...initial.sequence,fps:24,ratio:'16:9'});
  const shot=retimeCameraShot(scene.shots[0],92);
  scene.shots=[shot];
  const media=(id:string,duration?:number):ProductionAsset=>({
    id,name:id,source:'imported',url:'/library/'+id+(duration?'.mp4':'.jpg'),kind:duration?'video':'image',
    role:duration?'video':'storyboard',createdAt:'2026-01-01T00:00:00Z',tags:[],
    metadata:duration?{duration,fps:24,width:1280,height:720}:{width:1024,height:1024},
  });
  const {studio,assets}=appendAnimatic(initial,[media('actor')],scene,'guide',[
    {shotId:shot.id,clip:media('blockout',92/24),start:media('start'),end:media('end')},
  ],'cut');
  const plan=studio.sequence.shooting!;
  const track={color:'#5eead4',mute:false,solo:false,locked:false};
  plan.directorState={modality:'video',modelId,resolution:'480p',spanSec:5,directionText:note,target:'V1'};
  plan.tracks.unshift({...track,id:'prompt',label:'Prompt',role:'Direction',regions:[
    {kind:'text',text:note,id:'direction',inFrame:0,outFrame:92}
  ]});
  // A still on the last frame splits the resolved timeline, not the guide file.
  plan.tracks.push({...track,id:'actor-track',label:'Character',role:'Character',regions:[
    {kind:'media',assetIds:['actor'],sourceIn:0,usage:'reference',id:'still',inFrame:91,outFrame:92}
  ]});
  return {studio,assets,plan,media};
}
