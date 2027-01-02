import React,{useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {PresetSpec} from '../../models/productionScene';
import {ui} from '../../i18n';
import {Play,Pause} from 'lucide-react';

// Lightweight blocking view of the two Bloodshot studies. The lens and subject
// controls follow previs.blood. Only the reviewed engine renders the final movie.
function build(canvas:HTMLCanvasElement,s:PresetSpec){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setSize(960,540,false);renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),hero=new T.Group();
  scene.add(hero);hero.position.x=s.x;hero.rotation.y=s.turn*Math.PI/180;hero.scale.x=s.width;
  const room=s.preset==='room';
  scene.background=new T.Color(room?'#eed6ab':'#9bc3d7');
  const mat=(color:string,metalness=0)=>new T.MeshStandardMaterial({color,roughness:.42,metalness});
  const paint=mat(s.color),gold=mat('#f3c47c',.5),glass=mat('#173948',.4),dark=mat('#292225');
  function box(group:T.Object3D,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,r=0){
    const mesh=new T.Mesh(r?new RoundedBoxGeometry(w,h,d,3,r):new T.BoxGeometry(w,h,d),m);
    mesh.position.set(x,y,z);group.add(mesh);mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }
  box(scene,mat(room?'#aa7753':'#344354'),16,.12,16,0,-.06,0);
  if(room){
    box(hero,paint,1.57,.32,.83,0,.43,0,.13);
    box(hero,paint,1.6,.82,.24,0,.79,-.38,.11).rotation.x=-.125;
    box(hero,glass,.41,.4,.147,.38,.795,-.14,.065).rotation.x=-.19;
    box(hero,dark,1.66,.113,.85,0,.26,0,.04);
    for(const side of [-1,1]){
      box(hero,paint,.21,.52,.94,.86*side,.499,-.046,.08);
      for(const z of [-.34,.32])box(hero,dark,.085,.26,.085,.742*side,.146,z,.03);
    }
    const wall=mat('#ecd5ae');
    box(scene,wall,11,6,.15,0,2.99,-2.4);
    for(let i=0;i<15;i++)box(scene,gold,.075,3.9,.07,-3.19+i*.163,1.95,-2.29);
    box(scene,gold,1.65,1.21,.069,.45,1.97,-2.25);
    box(scene,wall,1.55,1.11,.069,.45,1.97,-2.205);
    box(scene,paint,.53,.6,.02,.45,1.97,-2.15);
  }else{
    box(hero,paint,3.49,.69,1.6,0,.6,0,.21);
    box(hero,glass,2.22,.82,1.43,-.18,1.07,0,.29);
    box(hero,paint,1.93,.105,1.28,-.18,1.48,0,.047);
    box(hero,dark,3.28,.15,1.6,0,.29,0,.071);
    box(hero,glass,.075,.25,1.27,1.736,.695,0,.025);
    for(const side of [-1,1]){
      box(hero,paint,.076,.56,.05,-.18,1.18,side*.72,.012);
      box(hero,gold,.076,.11,.31,1.77,.713,side*.44,.032);
      for(const x of [-1.12,1.09]){
        for(const [radius,depth,z,m] of [[.33,.245,.771,dark],[.208,.021,.896,gold],[.115,.014,.912,glass],[.063,.016,.923,paint]] as const){
          const wheel=new T.Mesh(new T.CylinderGeometry(radius,radius,depth,36),m);
          wheel.rotation.x=Math.PI/2;wheel.position.set(x,.331,side*z);wheel.castShadow=true;hero.add(wheel);
        }
      }
    }
    const towers=mat('#346273');
    for(let i=0;i<18;i++){
      const h=1.2+.41*(i%4);
      box(scene,towers,.72,h,.63,i*1.23-9.6,h/2,-4.4,.05);
      box(scene,gold,1.12,.01,.059,i*1.85-15,.002,1.78);
    }
  }
  const light=new T.DirectionalLight('#fff0d9',2.5);
  light.position.set(s.key,3.51,2.47);light.castShadow=true;light.shadow.mapSize.set(1024,1024);
  scene.add(light,new T.HemisphereLight('#e5eeff','#ae927c',1.65));
  const camera=new T.PerspectiveCamera(s.fov,16/9,.05,40);
  return {
    draw(frame:number){
      const t=frame/24;
      camera.position.set((t*.5-.5)*s.truck,s.height,(room?4.64:5.92)-.26*t);
      camera.lookAt(0,.77,0);renderer.render(scene,camera);
    },
    dispose(){
      scene.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose();}});
      light.shadow.dispose();renderer.dispose();
    }
  };
}

export function ScenePreview({spec,active}:{spec:PresetSpec;active:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null),view=useRef<ReturnType<typeof build>>();
  const [frame,seek]=useState(24),[playing,play]=useState(false),[failed,fail]=useState(false);
  useEffect(()=>{
    if(!active){play(false);return;}
    try{view.current=build(canvas.current,spec);fail(false);}
    catch{fail(true);}
    return ()=>{view.current?.dispose();view.current=undefined;};
  },[spec,active]);
  useEffect(()=>view.current?.draw(frame),[spec,active,frame]);
  useEffect(()=>{
    if(!playing)return;
    const start=performance.now();
    let raf:number;
    const tick=(now:number)=>{
      const f=Math.floor((now-start)*.024);
      seek(Math.min(f,47));
      if(f<47)raf=requestAnimationFrame(tick);else play(false);
    };
    raf=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(raf);
  },[playing]);
  return <>
    <canvas ref={canvas} data-testid="scene-canvas" aria-label={ui('3D preview')}/>
    {failed&&<span role="alert">{ui('Camera preview unavailable.')}</span>}
    <div className="vc-line"><button disabled={failed} aria-label={ui(playing?'Pause':'Play')} onClick={()=>play(!playing)}>
      {playing?<Pause/>:<Play/>}</button>
      <input type="range" aria-label={ui('Frame')} min="0" max="47" value={frame} onChange={e=>{play(false);seek(+e.target.value);}}/>
      <small>{ui('3D preview')} · {'2s'}</small></div>
  </>;
}
