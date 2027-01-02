import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {bake} from '../../src/components/workshop/camera';
import {swapItem} from '../../src/models/setPresets';
import {validateCameraScene,type CameraScene} from '../../src/models/cameraLab';
import {fromPlan,devicePlan,example,reframe,sha256,shotSource} from './shot';

export const templatePath=fileURLToPath(new URL('./coast.blood',import.meta.url));
export const sampleNote='เข้าใกล้ 35 มม.';
export const extraWidth=.12;

export function exampleTake() {
  const plan=devicePlan(example);
  const scene=reframe(fromPlan(plan),sampleNote,extraWidth);
  scene.title='Island Run · Camera';
  return {plan,scene};
}

export async function sampleSource(){
  const {plan,scene}=exampleTake();
  return {plan,scene,...shotSource(scene,await readFile(templatePath,'utf8'))};
}

// Keep the original objects editable. Explicitly swap meshes on an independent copy.
export function withModels(scene:CameraScene,urls:string[]) {
  const result=structuredClone(scene);
  result.id=crypto.randomUUID();
  result.title='Island Run · Aircraft GLB';
  result.extras=result.extras.map((p,i)=>swapItem(p,'glb',urls[i]));
  validateCameraScene(result);
  return result;
}
export function portableModels(scene:CameraScene,glbs:Buffer[]){
  const copy=withModels(scene,glbs.map(bytes=>'/library/reference-'+sha256(bytes)+'.glb'));
  return {
    ...bake(copy),
    objectsGLB:glbs.map((b,i)=>({ids:[copy.extras[i].id],data:'data:model/gltf-binary;base64,'+b.toString('base64')}))
  };
}
