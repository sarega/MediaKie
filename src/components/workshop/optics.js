import * as T from 'three';

// Single-pass preview only. Thin-lens blur diameter on the sensor is
// f² |z-s| / (N z (s-f)). Cap the sample radius to keep interactive renders bounded.
export function optics(renderer) {
  const buffer = new T.WebGLRenderTarget(1280, 720, {
    samples: 4,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
  buffer.depthTexture = new T.DepthTexture(1280, 720, T.UnsignedIntType);
  const quad = new T.Scene(),
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const u = {
    colorTex: { value: buffer.texture },
    depthTex: { value: buffer.depthTexture },
    px: { value: new T.Vector2() },
    focus: { value: 1 },
    factor: { value: 0 },
    nearFar: { value: new T.Vector2() },
  };
  const shader = new T.ShaderMaterial({
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 tc; void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
  uniform sampler2D colorTex,depthTex;
  uniform vec2 px,nearFar;
  uniform float focus,factor;
  varying vec2 tc;
  float zAt(vec2 p){
    float d=texture2D(depthTex,p).x;
    return nearFar.x*nearFar.y / (nearFar.y-d*(nearFar.y-nearFar.x));
  }
  void main(){
   vec3 base=texture2D(colorTex,tc).rgb;
   float z=zAt(tc);
   float r=min(13.,factor*abs(1.-focus/z));
   float weight=1.;
   vec3 total=base;
   if(r>.38){
    vec2 ray=vec2(1.,0.);
    for(int i=0;i<20;i++){
     vec2 pos=tc+ray*px*r*sqrt((float(i)+.5)/20.);
     float v=zAt(pos);
     float w=step(z*.94,v);
     total+=texture2D(colorTex,pos).rgb*w;
     weight+=w;
     ray=mat2(-.737369,.67549,-.67549,-.737369)*ray;
    }
   }
   gl_FragColor=vec4(mix(base,total/weight,smoothstep(.38,1.,r)),1.);
   #include <colorspace_fragment>
  }`,
  });
  quad.add(new T.Mesh(new T.PlaneGeometry(2, 2), shader));
  const draw = (scene, cam, c) => {
    const w = renderer.domElement.width,
      h = renderer.domElement.height;
    if (buffer.width !== w || buffer.height !== h) buffer.setSize(w, h);
    u.px.value.set(1 / w, 1 / h);
    u.focus.value = c.focus;
    u.nearFar.value.set(cam.near, cam.far);
    u.factor.value = ((((c.focal * c.focal) / (c.fstop * (1000 * c.focus - c.focal))) * w) / c.gate) * 0.5;
    renderer.setRenderTarget(buffer);
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.render(quad, lens);
  };
  draw.dispose = () => {
    buffer.dispose();
    quad.children[0].geometry.dispose();
    shader.dispose();
  };
  return draw;
}
