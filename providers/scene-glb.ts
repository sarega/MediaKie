import {Box3,Matrix4,Quaternion,Vector3} from 'three';
import {integer} from '../src/models/motionData';
import {glbByteLimit,staticModelError,validSceneModel,type SceneModel} from '../src/models/sceneModel';
import {failure} from './engine-worker';

// A strict subset shared by the versioned native importer and Camera Lab.
// Resolve the actual accessor ranges and world-space vertices. Never trust a
// declared bounding box, triangle count, MIME type or file extension.
const check=(ok:unknown)=>{if(!ok)throw failure(staticModelError);};
const range=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const array=(v:unknown,max:number,min=0)=>Array.isArray(v)&&integer(v.length,min,max);
const vec=(v:any,n:number,min=-1000,max=1000)=>array(v,n,n)&&v.every(x=>range(x,min,max));
const keys=(o:any,names:string[])=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).every(k=>names.includes(k))&&(o.name===undefined||typeof o.name==='string'&&o.name.length<=256);
const coat='KHR_materials_clearcoat';

function material(m:any){
  check(keys(m,['name','pbrMetallicRoughness','doubleSided','extensions','alphaMode','emissiveFactor'])&&
    (m.doubleSided===undefined||typeof m.doubleSided==='boolean')&&(m.alphaMode===undefined||m.alphaMode==='OPAQUE')&&
    (m.emissiveFactor===undefined||vec(m.emissiveFactor,3,0,0)));
  const p=m.pbrMetallicRoughness;
  if(p!==undefined){
    check(keys(p,['baseColorFactor','metallicFactor','roughnessFactor']));
    if(p.baseColorFactor!==undefined)check(vec(p.baseColorFactor,4,0,1)&&p.baseColorFactor[3]===1);
    for(const k of ['metallicFactor','roughnessFactor'])if(p[k]!==undefined)check(range(p[k],0,1));
  }
  if(m.extensions!==undefined){
    check(keys(m.extensions,[coat]));
    const ext=m.extensions[coat];
    check(keys(ext,['clearcoatFactor','clearcoatRoughnessFactor'])&&Object.values(ext).every(v=>range(v,0,1)));
  }
}

function localTransform(n:any){
  check(keys(n,['name','mesh','matrix','translation','scale','rotation','children']));
  if(n.matrix!==undefined){
    const a=n.matrix;
    check(!('translation' in n||'rotation' in n||'scale' in n)&&vec(a,16)&&
      a[3]===0&&a[7]===0&&a[11]===0&&a[15]===1);
    return new Matrix4().fromArray(a);
  }
  const p=n.translation===undefined?[0,0,0]:n.translation;
  const q=n.rotation===undefined?[0,0,0,1]:n.rotation;
  const s=n.scale===undefined?[1,1,1]:n.scale;
  check(vec(p,3)&&vec(q,4,-1,1)&&Math.abs(Math.hypot(...q)-1)<.0001&&vec(s,3,.00001,1000));
  return new Matrix4().compose(new Vector3().fromArray(p),new Quaternion().fromArray(q),new Vector3().fromArray(s));
}

function parse(bytes:Buffer){
  check(Buffer.isBuffer(bytes)&&integer(bytes.length,32,glbByteLimit)&&bytes.readUInt32LE(0)===0x46546c67&&
    bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length&&bytes.readUInt32LE(16)===0x4e4f534a);
  const length=bytes.readUInt32LE(12),pos=20+length;
  check(integer(length,4,4000000)&&length%4===0&&pos+8<=bytes.length&&bytes.readUInt32LE(pos+4)===0x004e4942);
  const bin=bytes.subarray(pos+8);
  check(bin.length===bytes.readUInt32LE(pos)&&bin.length%4===0);
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,pos)));
  check(keys(doc,['asset','extensionsUsed','extensionsRequired','scene','scenes','nodes','meshes','materials','accessors','bufferViews','buffers']));
  check(keys(doc.asset,['version','generator','copyright','minVersion'])&&doc.asset.version==='2.0'&&
    (doc.asset.minVersion===undefined||doc.asset.minVersion==='2.0'));
  for(const key of ['generator','copyright'])if(doc.asset[key]!==undefined)check(typeof doc.asset[key]==='string'&&doc.asset[key].length<=512);
  for(const k of ['extensionsRequired','extensionsUsed'])if(doc[k]!==undefined)check(array(doc[k],1)&&doc[k].every(v=>v===coat));
  const {scenes,nodes,meshes,accessors,bufferViews:views,buffers,materials=[]}=doc;
  check(array(scenes,1,1)&&keys(scenes[0],['name','nodes'])&&array(scenes[0].nodes,1200,1)&&
    (doc.scene===undefined||doc.scene===0)&&array(nodes,1200,1)&&array(meshes,1200,1)&&array(materials,512)&&
    array(accessors,8192,1)&&array(views,8192,1)&&array(buffers,1,1)&&keys(buffers[0],['name','byteLength'])&&
    integer(buffers[0].byteLength,Math.max(1,bin.length-3),bin.length));
  materials.forEach(material);
  for(const v of views)check(keys(v,['name','buffer','byteLength','byteOffset','byteStride','target'])&&v.buffer===0&&
    integer(v.byteLength,1,bin.length)&&integer(v.byteOffset===undefined?0:v.byteOffset,0,buffers[0].byteLength-v.byteLength)&&
    (v.byteStride===undefined||integer(v.byteStride,4,252)&&v.byteStride%4===0)&&
    (v.target===undefined||v.target===34962||v.target===34963));
  let values=0;
  const readers=accessors.map(a=>{
    check(keys(a,['name','bufferView','byteOffset','componentType','count','type','min','max','normalized'])&&
      (a.normalized===undefined||a.normalized===false)&&integer(a.bufferView,0,views.length-1)&&integer(a.count,1,750000));
    values+=a.count;
    check(values<=5200000);
    const view=views[a.bufferView],kind=a.componentType;
    const components=a.type==='SCALAR'?1:a.type==='VEC3'?3:a.type==='VEC2'?2:0;
    check(components&&(components===1?[5121,5123,5125].includes(kind)&&view.byteStride===undefined:kind===5126));
    const width=kind===5121?1:kind===5123?2:4,offset=a.byteOffset===undefined?0:a.byteOffset;
    const stride=view.byteStride??width*components;
    check(integer(offset,0,view.byteLength)&&stride>=width*components&&offset%width===0&&(view.byteOffset??0)%width===0&&
      offset+(a.count-1)*stride+components*width<=view.byteLength);
    const start=offset+(view.byteOffset??0);
    if(a.min!==undefined)check(vec(a.min,components,-1e8,1e8));
    if(a.max!==undefined)check(vec(a.max,components,-1e8,1e8));
    const read=(i:number,k=0)=>kind===5126?bin.readFloatLE(start+i*stride+k*4):bin.readUIntLE(start+i*stride,width);
    return {read,count:a.count,components,min:a.min,max:a.max};
  });
  const used=new Set<number>();
  const accessor=(id:number,n:number)=>{
    check(integer(id,0,readers.length-1)&&readers[id].components===n);
    used.add(id);
    return readers[id];
  };
  let work=0;
  const parts=meshes.map(mesh=>{
    check(keys(mesh,['name','primitives'])&&array(mesh.primitives,256,1));
    return mesh.primitives.map(p=>{
      check(keys(p,['mode','indices','attributes','material'])&&(p.mode===undefined||p.mode===4)&&
        (p.material===undefined||integer(p.material,0,materials.length-1))&&keys(p.attributes,['POSITION','NORMAL','TEXCOORD_0']));
      const attr=p.attributes,positions=accessor(attr.POSITION,3),index=accessor(p.indices,1);
      check(positions.count>=3&&index.count%3===0&&positions.min&&positions.max);
      work+=positions.count*3+index.count;
      check(work<=5200000);
      for(let i=0;i<index.count;i++)check(index.read(i)<positions.count);
      for(const channel of Object.keys(attr)){
        const dim=channel==='TEXCOORD_0'?2:3;
        const a=accessor(attr[channel],dim);
        check(a.count===positions.count);
        const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
        for(let i=0;i<a.count;i++){
          for(let k=0;k<dim;k++){
            const n=a.read(i,k);
            check(range(n,-1000,1000));
            min[k]=Math.min(min[k],n);max[k]=Math.max(max[k],n);
          }
        }
        if(channel==='POSITION')for(let k=0;k<dim;k++)check(Math.abs(min[k]-a.min[k])<.001&&Math.abs(max[k]-a.max[k])<.001);
      }
      return {positions,triangles:index.count/3};
    });
  });
  check(used.size===accessors.length);
  const seen=new Set<number>(),attached=new Set<number>(),bounds=new Box3(),pt=new Vector3();
  let triangles=0,vertices=0;
  function visit(id:number,parent:Matrix4,depth:number){
    check(depth<=32&&integer(id,0,nodes.length-1)&&!seen.has(id));
    seen.add(id);
    const n=nodes[id],world=localTransform(n).premultiply(parent);
    check(vec(world.elements,16,-1000,1000)&&world.determinant()>1e-12);
    if(n.mesh!==undefined){
      check(integer(n.mesh,0,parts.length-1));
      attached.add(n.mesh);
      for(const {positions,triangles:count} of parts[n.mesh]){
        triangles+=count;vertices+=positions.count;
        check(triangles<=250000&&vertices<=1000000);
        for(let i=0;i<positions.count;i++){
          const {read}=positions;
          pt.set(read(i,0),read(i,1),read(i,2)).applyMatrix4(world);
          bounds.expandByPoint(pt);
        }
      }
    }
    if(n.children!==undefined){
      check(array(n.children,1200));
      for(const child of n.children)visit(child,world,depth+1);
    }
  }
  for(const id of scenes[0].nodes)visit(id,new Matrix4(),0);
  check(seen.size===nodes.length&&attached.size===parts.length);
  const model:SceneModel={version:1,units:'m',up:'Y',placement:'bottom-center',min:bounds.min.toArray(),max:bounds.max.toArray(),
    nodes:nodes.length,meshes:meshes.length,triangles,materials:materials.length,textures:0};
  check(validSceneModel(model));
  // Re-serialize the accepted structure before passing it to a second JSON
  // parser. Dropping duplicate keys here prevents inconsistent decoding.
  const json=Buffer.from(JSON.stringify(doc)),len=Math.ceil(json.length/4)*4;
  check(len<=4000000&&len+28+bin.length<=glbByteLimit);
  const clean=Buffer.alloc(len+28+bin.length,32);
  bytes.copy(clean,0,0,20);clean.writeUInt32LE(clean.length,8);clean.writeUInt32LE(len,12);
  json.copy(clean,20);bytes.copy(clean,20+len,pos);
  return {model,clean};
}
export function validateStaticGlb(bytes:Buffer){
  try{return parse(bytes);}catch{throw failure(staticModelError);}
}
