import * as T from 'three';
import {ACTOR,MAIN_PROP,POSTER} from '../../models/objectTransform';

// One tapered prism per wing. Unit dimensions let the ordinary proxy
// transform, shadows, wireframe and ID paths use the very same mesh.
function sweptWing(side) {
  const geometry=new T.BoxGeometry();
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const tip=.5+p.getX(i)*side;
    p.setY(i,p.getY(i)*(1-.38*tip)+.76*tip);
    p.setZ(i,p.getZ(i)*(1-.73*tip)-.57*tip);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function blockGeometries(){
  return [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.5, 0.5, 1, 16),
    new T.SphereGeometry(0.5, 16, 8),
    new T.ConeGeometry(0.5, 1, 16),
    sweptWing(-1), sweptWing(1),
  ];
}
export const blockOwner=b=>b.sign?POSTER:b.role===4?ACTOR:b.role===2?MAIN_PROP:b.extra;
export function blockOrigin(s,index){
  if(index===POSTER)return [s.px,1.565,.533];
  if(index===ACTOR)return [s.ax,0,s.az];
  if(index===MAIN_PROP)return [s.prop.x,0,s.prop.z];
  const p=s.extras[index];
  return [p.x,p.y,p.z];
}
