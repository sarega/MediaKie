import {BoxGeometry} from 'three';

// Independent modelling fixture. No Bloodshot exporter, network or texture
// data. A parent offset exercises transforms and Camera Lab's floor pivot.
export function testGlb(edit?:(doc:any,bytes:Buffer)=>void){
  const shape=new BoxGeometry(1,2,.5);
  const p=shape.attributes.position,n=shape.attributes.normal;
  const pos=Buffer.from(p.array.buffer),norm=Buffer.from(n.array.buffer),idx=Buffer.from(shape.index.array.buffer);
  const bytes=Buffer.concat([pos,norm,idx]);
  const doc={
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{children:[1],translation:[1,1,2]},{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[.12,.62,.26,1],roughnessFactor:.5,metallicFactor:.04}}],
    buffers:[{byteLength:bytes.length}],
    bufferViews:[{buffer:0,byteLength:pos.length},{buffer:0,byteLength:norm.length,byteOffset:pos.length},
      {buffer:0,byteLength:idx.length,byteOffset:pos.length+norm.length}],
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:p.count,min:[-.5,-1,-.25],max:[.5,1,.25]},
      {bufferView:1,componentType:5126,type:'VEC3',count:n.count},
      {bufferView:2,componentType:5123,type:'SCALAR',count:shape.index.count}]
  };
  shape.dispose();edit?.(doc,bytes);
  const json=Buffer.from(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4;
  const out=Buffer.alloc(size+bytes.length+28,32);
  [0x46546c67,2,out.length,size,0x4e4f534a].forEach((n,i)=>out.writeUInt32LE(n,4*i));
  json.copy(out,20);out.writeUInt32LE(bytes.length,20+size);out.writeUInt32LE(0x004e4942,24+size);
  bytes.copy(out,28+size);
  return out;
}
