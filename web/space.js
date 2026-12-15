import * as T from 'three';
const PI = Math.PI;
export const sunDir = new T.Vector3(-.85,.5,.33).normalize();
export function randomSeed(value) {
  return () => { value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296; };
}

// An independent reflection field keeps bright lunar bounce on brushed metal
// without putting bright terrestrial clouds or a studio in the visible sky.
export function reflections(renderer) {
  const w=512,h=256,pixels=new Uint16Array(4*w*h);
  for(let j=0;j<h;j++) for(let i=0;i<w;i++){
    const u=(i/w-.5)*2*PI, v=(j/h-.5)*PI;
    const x=Math.cos(v)*Math.cos(u),z=Math.cos(v)*Math.sin(u), y=Math.sin(v);
    const band=(a,width)=>Math.exp(-(1-Math.cos(u-a))/(width*width));
    const phase=Math.max(0,x*sunDir.x+y*sunDir.y+z*sunDir.z);
    const key=phase**2100*145 + phase**62*2.1;
    const moon=(y<0?.46:.015)+.34*Math.exp(-Math.abs(y)*9);
    const strip=(band(2.62,.18)*2.55+band(2.22,.034)*2.7+band(1.03,.19)*.77+
                 band(.15,.073)*3.7+band(-1.55,.25)*1.9+band(-2.7,.12)*.75) *
                 (Math.exp(-v*v*2.1)*.93+.07);
    const k=(j*w+i)*4, half=T.DataUtils.toHalfFloat;
    pixels[k]=half(key+moon*.86+strip*.82);
    pixels[k+1]=half(key*.956+moon*.93+strip*.93);
    pixels[k+2]=half(key*.86+moon*1.045+strip*1.1);
    pixels[k+3]=half(1);
  }
  const texture=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.HalfFloatType);
  texture.mapping=T.EquirectangularReflectionMapping;
  texture.needsUpdate=true;
  const pmrem=new T.PMREMGenerator(renderer);
  const map=pmrem.fromEquirectangular(texture).texture;
  pmrem.dispose();texture.dispose();return map;
}

const hashNoise=`
float hash21(vec2 p) {
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
 q+=dot(q,q.yzx+19.19);
 return fract((q.x+q.y)*q.z);
}
float value2(vec2 p) {
 vec2 u=floor(p); vec2 f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash21(u),hash21(u+vec2(1.,0.)),f.x),
  mix(hash21(u+vec2(0.,1.)),hash21(u+1.),f.x),f.y);
}
float fractal(vec2 p){
 float v=0.,a=.55;
 for(int i=0;i<6;i++){
   v+=value2(p)*a;p=mat2(1.57,1.33,-1.33,1.57)*p+1.829;a*=.5;
 }
 return v;
}`;

export function createSky(scene) {
  const sky=new T.Group();scene.add(sky);
  const field=new T.Mesh(new T.SphereGeometry(9700,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 d;void main(){
      vec3 n=normalize(d);
      float rise=1.-smoothstep(-.14,.64,n.y);
      gl_FragColor=vec4(mix(vec3(.006,.010,.023),vec3(.037,.054,.086),rise*rise),1.);
    }`
  }));field.renderOrder=-10;sky.add(field);
  const g=new T.BufferGeometry(), pts=[], mag=[], colors=[], r=randomSeed(772);
  for(let i=0;i<28500;i++){
    let u=r()*PI*2, y=(r()*1.4)-.38;
    if(i>20200)y=.41*Math.sin(u*1.7)+.47+(r()+r()+r()-1.5)*.18;
    if(y>1||y<-.3)continue;
    let radius=Math.sqrt(1-y*y);
    pts.push(8800*radius*Math.cos(u),y*8800,8800*radius*Math.sin(u));
    const s=Math.pow(r(),9),warm=r();
    mag.push(.44+.66*r()+s*1.4);
    const f=.26+.65*s;
    colors.push(f*(.83+warm*.31),f*(.89+warm*.09),f*(1.26-warm*.36));
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('magnitude',new T.Float32BufferAttribute(mag,1));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const stars=new T.Points(g,new T.ShaderMaterial({
    uniforms:{ratio:{value:Math.min(1.6,devicePixelRatio)}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec3 color;attribute float magnitude;uniform float ratio;varying vec3 c;
       void main(){c=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=max(1.,magnitude*ratio*1.3);}`,
    fragmentShader:`varying vec3 c;void main(){
        float a=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c,1.-smoothstep(.1,1.,a));}`
  }));
  stars.renderOrder=-9;stars.frustumCulled=false;sky.add(stars);
  // Blue planet drawn on a disk with a reconstructed sphere normal. Oceans,
  // continental patches and curled clouds are procedural, with no image assets.
  const earth=new T.Mesh(new T.PlaneGeometry(653,653),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 coord;void main(){coord=(uv-.5)*2.42;vec4 pos=modelViewMatrix*vec4(0.,0.,0.,1.);pos.xy+=position.xy;gl_Position=projectionMatrix*pos;}`,
    fragmentShader:hashNoise+`
    varying vec2 coord;
    void main(){
      float r=length(coord);
      if(r>1.209)discard;
      vec3 n=normalize(vec3(coord,sqrt(max(.0,1.-r*r))));
      vec3 sun=normalize(vec3(-.73,.49,-.28));
      float d=dot(n,sun),light=smoothstep(-.12,.77,d);
      float atm=pow(1.-n.z,2.8);
      if(r>1.){
        float h=(r-1.);
        gl_FragColor=vec4(vec3(.25,.56,1.),smoothstep(-.21,.35,d)*(.42*exp(-h*28.)+.54*exp(-h*118.)));
        return;
      }
      vec2 uv=vec2(atan(n.x,n.z),asin(n.y));
      float shelf=fractal(uv*3.2+13.);
      vec3 land=mix(vec3(.16,.255,.22),vec3(.52,.43,.25),smoothstep(.68,.88,shelf));
      vec3 sea=mix(vec3(.021,.108,.28),vec3(.05,.33,.48),smoothstep(.53,.657,shelf));
      vec3 surface=mix(sea,land,smoothstep(.637,.684,shelf));
      vec2 p=uv*8.;
      p+=vec2(fractal(p*.41)*2.,fractal(p*.6+.136));
      p.x+=sin(p.y*1.1)*1.55+sin(p.y*.31)*2.3;
      p+=.92*vec2(fractal(p+.31),fractal(p-.5));
      float cloud=smoothstep(.38,.76,fractal(p*vec2(1.05,1.74))*.91+fractal(p*5.)*.21);
      vec3 base=mix(surface,vec3(.96,.991,1.),cloud);
      base=mix(base,vec3(.19,.54,1.),atm*.78);
      vec3 col=vec3(.009,.022,.046)+base*light*.97;
      col+=vec3(.31,.64,.98)*pow(1.-n.z,4.6)*smoothstep(-.19,.52,d);
      col+=vec3(.033,.07,.135)*smoothstep(-.155,.07,d);
      gl_FragColor=vec4(col,1.);
    }`
  }));
  earth.position.set(-3790,1670,-5600).setLength(6800);
  earth.renderOrder=-8;earth.frustumCulled=false;sky.add(earth);
  return {sky,earth};
}
