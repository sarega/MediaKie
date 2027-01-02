import {Color} from 'three';
import {validStageSpec,stagePlanError,type StagePose,type StageSpec,type LensSample} from '../src/models/stageSpec';
import {fpsRational} from '../src/models/timebase';
import {sha256} from './engine-files';
import {failure} from './engine-worker';

const num=(n:number)=>{
  if(!Number.isFinite(n)||Math.abs(n)>10000)throw failure(stagePlanError);
  return n.toFixed(8);
};
const xyz=(v:number[])=>'v('+v.slice(0,3).map(num).join(',')+')';
const pose=(p:StagePose)=>'pose('+xyz(p)+','+xyz(p.slice(3))+','+num(p[6])+')';
const transform=(p:StagePose,scale:number[])=>'fixed('+pose(p)+').scaled('+scale.map(num).join(',')+')';
export const verticalFov=(sensorMm:number,mm:number)=>360/Math.PI*Math.atan(sensorMm*9/32/mm);
const camera=(s:StageSpec,k:LensSample)=>'Camera { eye:'+pose(k.pose)+',fov:'+num(verticalFov(s.sensorMm,k.mm))+
  ',focus:'+num(k.focus)+',stop:'+num(k.stop)+' }';
const sample=(name:string,type:string,rows:string[])=>'priv fn '+name+'(i:u64) -> '+type+' {\n'+
  rows.map((line,i)=>'    '+(i===rows.length-1?line:'if i=='+i+'u64 { return '+line+' }')).join('\n')+'\n}';
export type ImportedMesh={slot:number;min:number[];max:number[];digest:string};
// Every interpolated literal is an app-owned identifier, validated integer,
// or finite decimal. No labels, project IDs, paths or arbitrary strings are
// passed to the compiler. The input GLBs occupy numbered, private slots.
export function bloodSource(spec:StageSpec,models:Map<string,ImportedMesh>=new Map()){
  if(!validStageSpec(spec))throw failure(stagePlanError);
  const {look}=spec,clock=fpsRational(spec.fps).nominal;
  const arrays=[sample('camera','Camera',spec.camera.map(k=>camera(spec,k)))];
  const commands:string[]=[],fields:string[]=[],meshes:string[]=[];
  const mat=',roughness:'+num(look.roughness)+',metallic:'+num(look.metallic);
  const shapes=['box','tube','sphere','cone'];
  for(const [index,object] of spec.objects.entries()){
    if(object.id==='set')commands.push('if !r.exporting {');
    const scale=object.scale.map(num).join(',');
    const root='body_'+index;
    if(object.poses.length===1)commands.push('let '+root+' = '+transform(object.poses[0],object.scale));
    else{
      const key='key_'+index;
      arrays.push(sample(key,'Pose',object.poses.map(pose)));
      commands.push('let '+root+' = fixed('+key+'(i)).scaled('+scale+')',
        'let '+root+'_end = place('+key+'(i),'+key+'(i+1),blur).scaled('+scale+')');
    }
    const emit=(mesh:string,local:string,material:string)=>{
      const open=root+'.compose('+local+')';
      commands.push(object.poses.length===1?'s.instance('+mesh+','+open+','+material+')':
        's.moving_instance('+mesh+','+open+','+root+'_end.compose('+local+'),'+material+')');
    };
    if(object.assetId){
      const model=models.get(object.assetId);
      if(!model||object.assetDigest!==model.digest||!Number.isSafeInteger(model.slot)||model.slot<0||model.slot>3)throw failure('Unverified model.');
      const {min,max}=model;
      const size=max.map((n,i)=>n-min[i]);
      const shift=[-(min[0]+max[0])/2,-min[1],-(min[2]+max[2])/2];
      const name='model_'+index;
      fields.push('priv '+name+':Vec<bloodshot.GlbInstance3D>');
      meshes.push(name+':read_model(mut g,"asset'+model.slot+'.glb")?');
      commands.push('let fit_'+index+' = bloodshot.Transform3D {}.scaled('+size.map(n=>num(1/n)).join(',')+
        ').compose(bloodshot.Transform3D.at('+xyz(shift)+'))','for piece in r.'+name+' {');
      emit('piece.part.mesh','fit_'+index+'.compose(piece.world)','piece.part.material');
      commands.push('}');
    }
    for(const part of object.parts){
      const color=new Color(part.color).toArray();
      emit('r.'+shapes[part.shape],transform(part.pose,part.size),'bloodshot.Material3D { albedo:'+xyz(color)+mat+' }');
    }
    if(object.id==='set')commands.push('}');
  }
  const source=`/// MediaKie StageSpec v1. Generated numeric geometry and lens samples only.
namespace bloodshot.mediakie
priv fn v(x:f32,y:f32,z:f32) -> bloodshot.V3 { bloodshot.v3(x,y,z) }
@derive(Copy)
priv struct Pose { priv origin:bloodshot.V3, priv xyz:bloodshot.V3, priv w:f32 }
priv fn pose(origin:bloodshot.V3,xyz:bloodshot.V3,w:f32) -> Pose { Pose {origin,xyz,w} }
priv fn fixed(p:Pose) -> bloodshot.Transform3D {
    bloodshot.Transform3D {origin:p.origin,..bloodshot.Transform3D.quaternion(p.xyz,p.w)}
}
priv fn place(a:Pose,b:Pose,u:f32) -> bloodshot.Transform3D {
    let sign = if a.xyz.dot(b.xyz)+a.w*b.w < 0.0 { -1.0f32 } else { 1.0f32 }
    fixed(pose(a.origin.lerp(b.origin,u),a.xyz.lerp(b.xyz.mul(sign),u),a.w+u*(sign*b.w-a.w)))
}
@derive(Copy)
priv struct Camera {priv eye:Pose,priv fov:f32,priv focus:f32,priv stop:f32}
priv fn lens(a:Camera,b:Camera,u:f32) -> bloodshot.Camera3D {
    let cam = bloodshot.Camera3D.from_basis(place(a.eye,b.eye,u),a.fov+u*(b.fov-a.fov),a.focus+u*(b.focus-a.focus))
    cam.f_stop(${num(spec.sensorMm/1000*9/16)},a.stop+u*(b.stop-a.stop))
}
${arrays.join('\n')}
priv struct Rig {
    priv exporting:bool
    priv box:bloodshot.MeshId
    priv tube:bloodshot.MeshId
    priv sphere:bloodshot.MeshId
    priv cone:bloodshot.MeshId
    priv card:bloodshot.MeshId
    ${fields.join('\n    ')}
}
${meshes.length?`priv fn read_model(mut g:bloodshot.Geometry3D,file:str) -> Vec<bloodshot.GlbInstance3D> needs { std.sys.Fs } fails { bloodshot.Error } {
    let bytes = try { std.sys.Fs.read(file)? } catch {
        std.sys.IoError { .. } => fail bloodshot.err(bloodshot.ErrorKind.Io,"Missing model")
    }
    g.glb_scene(bytes.view_of())?
}`:''}
priv fn stage_scene(r:Rig,mut s:bloodshot.Scene3D,i:u64,blur:f32) {
    let a = camera(i)
    let b = camera(i+1)
    s.begin_shutter(lens(a,b,0.0),lens(a,b,blur),bloodshot.Trace3D {
        spp:8u32,bounces:3u32,sample_key:.Some(${look.seed}u64),denoise_passes:2u32,
        coverage_filter:0.65,exposure:1.08,environment:${spec.night?'v(0.015,0.02,0.051)':'v(0.24,0.31,0.39)'},
        zenith:${spec.night?'v(0.02,0.019,0.067)':'v(0.17,0.32,0.53)'}
    })
    ${commands.join('\n    ')}
    if r.exporting { return }
    let aim = v(0.0,0.83,2.4)
    let up = v(0.0,1.0,0.0)
    s.area_light(r.card,v(${num(look.keyX)},${num(look.keyY)},5.4),aim,up,3.42,2.1,${xyz([look.energy,look.energy*.84,look.energy*.72])})
    s.area_light(r.card,v(3.9,3.57,0.61),aim,up,1.41,2.31,v(30.0,43.0,64.0))
}
impl bloodshot.Painter for Rig {
    fn draw(r:Rig,sample:bloodshot.Sample,mut stage:bloodshot.Stage,mut view:ui.View<bloodshot.PreviewMsg>) {
        view.stack("Stage",ui.Box { w:ui.Sizing.Fill,h:ui.Sizing.Fill }) { mut _cell =>
            let f = (sample.t_ns*${clock}u64+500000000u64)/1000000000u64
            stage_scene(r,mut stage.scene3d,f,ui.clamp01(stage.shutter_s*${num(clock)}))
        }
    }
}
priv fn export_mode(args:Vec<str>) -> bool {
    for arg in args { if arg == "--export-glb" { return true } }
    false
}
priv fn film(exporting:bool) -> bloodshot.Scene<Rig> needs {std.sys.Fs} fails {bloodshot.Error} {
    let g = bloodshot.Geometry3D {}
    let tip = bloodshot.Mesh3D {}
    tip.push_tube(v(0.0,-0.5,0.0),v(0.0,0.5,0.0),bloodshot.TubeOptions {r0:0.5,r1:0.0,segments:32})
    let r = Rig {
        exporting,
        box:g.add(bloodshot.Mesh3D.slab(v(1.0,1.0,1.0),0.012)),
        tube:g.add(bloodshot.Mesh3D.cylinder(0.5,1.0,32,true)),
        sphere:g.add(bloodshot.Mesh3D.sphere(0.5,2)),cone:g.add(move tip),
        card:g.add(bloodshot.Mesh3D.panel())${meshes.length?',\n        '+meshes.join(',\n        '):''}
    }
    let clock = bloodshot.Seq.new()
    let _ = clock.beat("Shot")
    let end = (${spec.frames}u64*1000000000u64)/${clock}u64
    clock.seek(end)
    bloodshot.Scene<Rig> {
        title:"Camera Lab",duration_ns:end,rig:move r,geometry:move g,
        spec:bloodshot.CanvasSpec {fps:bloodshot.Fps(${clock}u32),deep:true,..bloodshot.CanvasSpec.hd1080p60()}
        tl:clock.compile_timeline()?,audio:[]
    }
}
pub fn main() -> u8 {
    provide {bloodshot.FilmHost} {
        try { bloodshot.run_cli(film(export_mode(std.os.args()))?) } catch { e => { std.sys.Stdio.eprintln(e.detail); 1u8 } }
    }
}
`;
  if(Buffer.byteLength(source)>600000)throw failure('Reduce the number of objects or frames.');
  return {source,codeDigest:sha256(source)};
}
