import { Box3, Vector3 } from 'three';
import { ACTOR, POSTER, controlOf, naturalSize, poseAt, poseSize, sizeOf } from '../../models/objectTransform';
import { baseAt, centreAt, objectAngles } from '../../models/stageMotion';

const rad = Math.PI/180;
const lowered = new WeakMap();
const box = new Box3();
const pivot = new Vector3();
export function sizeRoot(root,s,index) {
  const from=naturalSize(s,index);
  root.scale.fromArray(sizeOf(s,index).map((v,i)=>v/from[i]));
}
// Model pivots are normalized to bottom centre before placement. Use the
// same per-axis fit for the viewport and the geometry sampled for Bloodshot.
export function fitModel(root,source,[w,h,d]) {
  root.scale.set(w/Math.max(.0001,source.sz.x),h/source.sz.y,d/Math.max(.0001,source.sz.z));
}

// Every pass, including detailed GLBs, uses this transform. The position
// channel measures the gap below the object, independently of its orientation.
// For a banked model measure the bottom vertex, not a corner of its empty box.
export function placeRoot(root,s,index,u,eye,localPivot) {
  const [pitch,yaw,roll]=objectAngles(s,index,u,eye);
  const centre=centreAt(s,index,u);
  const pose=poseAt(s,index,u);
  root.rotation.set(pitch*rad,yaw*rad,roll*rad,'YXZ');
  if (localPivot) pivot.copy(localPivot).multiply(root.scale);
  else pivot.set(0,index===POSTER?0:poseSize(s,index,u)[1]/2,0);
  root.position.fromArray(centre).sub(pivot.applyQuaternion(root.quaternion));
  // Heading and translation don't change the support height. Avoid scanning
  // static models on every frame of a track or a camera orbit.
  if (pitch || roll || pose!=='stand' || (index===ACTOR && controlOf(s,index)?.size)) {
    let cached=lowered.get(root);
    if (!cached || cached.pitch!==pitch || cached.roll!==roll || cached.scene!==s || cached.pose!==pose) {
      root.updateWorldMatrix(true,true);
      box.setFromObject(root,true);
      const min=box.isEmpty()?0:box.min.y-root.position.y;
      cached={scene:s,pitch,roll,min,pose};
      lowered.set(root,cached);
    }
    root.position.y=baseAt(s,index,u)[1]-cached.min;
  }
  return yaw*rad;
}
