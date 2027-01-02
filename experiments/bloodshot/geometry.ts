import {Box3, Euler, Matrix4, PerspectiveCamera, Vector3} from 'three';
import {clearLoaded, parseProp} from '../../src/components/workshop/props.js';
import type {CameraScene} from '../../src/models/cameraLab';
import {centreAt, objectAngles} from '../../src/models/stageMotion';
import {bake} from '../../src/components/workshop/camera';
import {airframeScale,sha256} from './shot';

// Limit before parsing. Reuse Camera Lab's actual validator, not a more tolerant loader.
export async function checkMesh(input:Uint8Array) {
  if(input.byteLength>16*1024*1024)throw Error('GLB exceeds Camera Lab’s 16 MiB limit.');
  const bytes=Uint8Array.from(input);
  const shape=await parseProp(bytes);
  try {
    shape.pivot.updateMatrixWorld(true);
    const base=new Box3().setFromObject(shape.pivot,true);
    if (Math.abs(base.min.y)>1e-5 || Math.abs(base.max.x+base.min.x)>1e-5 ||
        Math.abs(base.max.z+base.min.z)>1e-5) throw Error('Unexpected Camera Lab pivot.');
    const jsonLength=new DataView(bytes.buffer).getUint32(12,true);
    const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonLength)));
    const meta={bytes:bytes.length,sha256:sha256(bytes),sizeM:shape.sz.toArray(),
      nodes:doc.nodes.length,materials:doc.materials?.length??0,meshes:doc.meshes.length,
      textures:doc.textures?.length??0,animations:doc.animations?.length??0};
    if(meta.meshes!==5 || meta.nodes!==5 || meta.animations!==0 || !meta.materials)
      throw Error('Unexpected aircraft GLB.');
    return meta;
  } finally {clearLoaded(shape);}
}

// These are our own unanimated exports, before Camera Lab's bottom pivot.
// The fifth submesh is the rotating propeller in the audited template.
async function vertices(mesh:Uint8Array) {
  const shape=await parseProp(Uint8Array.from(mesh));
  try {
    const fixed:Vector3[]=[],rotor:Vector3[]=[];
    shape.root.removeFromParent();
    shape.root.updateMatrixWorld(true);
    shape.root.traverse(part=>{
      if(!part.isMesh)return;
      const points=part.name==='part_4'?rotor:fixed;
      const position=part.geometry.getAttribute('position');
      for(let i=0;i<position.count;i++)
        points.push(new Vector3().fromBufferAttribute(position,i).applyMatrix4(part.matrixWorld));
    });
    if(!fixed.length||!rotor.length)throw Error('Missing airframe or rotor.');
    return {fixed,rotor};
  } finally {clearLoaded(shape);}
}

// Check shutter-open projections for both meshes, separate from viewing rendered frames.
export async function checkFraming(scene:CameraScene,lead:Uint8Array,chaser:Uint8Array) {
  const parts=await Promise.all([vertices(lead),vertices(chaser)]);
  const scale=[0,1].map(i=>{
    const [x,y,z]=airframeScale(scene,i);
    const transform=new Matrix4().makeScale(x,y,z);
    return {transform,undo:transform.clone().invert()};
  });
  const sample=bake(scene).cuts[0].samples;
  const camera=new PerspectiveCamera(45,16/9,0.01,500);
  const local=new Matrix4(),mvp=new Matrix4(),point=new Vector3();
  const rotor=new Matrix4(),rotated=new Matrix4();
  let worst=1,frame=-1,aircraft=-1;
  function project(points:Vector3[],matrix:Matrix4,f:number,i:number){
    for(const v of points){
      point.copy(v).applyMatrix4(matrix);
      if(!(Math.abs(point.z)<1))throw Error('Aircraft outside camera depth range.');
      const gap=(1-Math.max(Math.abs(point.x),Math.abs(point.y)))/2;
      if(gap<worst){worst=gap;frame=f;aircraft=i;}
    }
  }
  for(const f of sample){
    camera.fov=f.fovY;
    camera.position.fromArray(f.positionM);
    camera.quaternion.fromArray(f.quaternion).normalize();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const t=f.frame/(sample.length-1);
    rotor.makeRotationZ(f.frame/scene.fps*114.4);
    for(let i=0;i<2;i++){
      const [x,y,z]=objectAngles(scene,i,t,f.positionM).map(d=>d*Math.PI/180);
      local.makeRotationFromEuler(new Euler(x,y,z,'YXZ')).setPosition(...centreAt(scene,i,t));
      mvp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(local);
      project(parts[i].fixed,mvp,f.frame,i);
      // The neutral GLB already contains S. The shutter pose composes S * R.
      rotated.multiplyMatrices(mvp,scale[i].transform).multiply(rotor).multiply(scale[i].undo);
      project(parts[i].rotor,rotated,f.frame,i);
    }
  }
  if (!Number.isFinite(worst)||worst<0) throw Error('An aircraft clips the frame. Review the framing before rendering.');
  return {frames:sample.length,pointsPerPlane:parts[0].fixed.length+parts[0].rotor.length,margin:worst,frame,aircraft};
}
