import * as T from 'three';
import { randomSeed } from './space.js';

// Particles follow short ballistic paths. They originate on the deck under
// the moving plume; a finished burst drains instead of following the craft.
export function dustCloud(scene) {
  const N=1300, r=randomSeed(503), g=new T.BufferGeometry();
  const position=new Float32Array(N*3),velocity=new Float32Array(N*3);
  const life=new Float32Array(N),span=new Float32Array(N),size=new Float32Array(N),shade=new Float32Array(N);
  for(const [key,a,d] of [['position',position,3],['size',size,1],['shade',shade,1]])g.setAttribute(key,new T.BufferAttribute(a,d).setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{screen:{value:900}},
    vertexShader:`
    attribute float size;attribute float shade;varying float amp;uniform float screen;
    void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;
      gl_PointSize=clamp(size*screen/max(1.,-v.z),1.,105.);amp=shade;}`,
    fragmentShader:`
    varying float amp;
    void main(){
      float b=length(gl_PointCoord-.5)*2.;if(b>1.)discard;
      vec3 dust=vec3(.72,.71,.681),sparks=vec3(1.,.53,.20);
      gl_FragColor=vec4(amp<0.?sparks:dust,abs(amp)*(1.-smoothstep(.01,.97,b)));}`
  });
  const group=new T.Points(g,mat);group.frustumCulled=false;group.renderOrder=5;scene.add(group);
  const flash=new T.PointLight(0xff7125,0,45);scene.add(flash);
  let next=0;
  function reset(){life.fill(0);shade.fill(0);next=0;flash.intensity=0;group.visible=false;}
  function emit(x,hit){
    const i=next++%N,j=i*3;
    const a=r()*Math.PI*2,speed=(.18+r())*(hit?31:18),rad=1+r()*3;
    position[j]=x+Math.cos(a)*rad;position[j+1]=.06+r()*.17;position[j+2]=Math.sin(a)*rad;
    velocity[j]=Math.cos(a)*speed;velocity[j+1]=r()**2*(hit?9:3.3)+.13;velocity[j+2]=Math.sin(a)*speed;
    span[i]=life[i]=.45+r()*(hit?1.55:1.22);
    size[i]=hit&&r()<.15?-.15-r()*.23:.21+r()**3*(hit?4:2.45);
  }
  function step(s,dt,burst){
    const kick=(1-T.MathUtils.smoothstep(s.y,1,36))*s.thrust;
    if(burst){
      for(let j=0;j<680;j++)emit(s.x,true);
      flash.position.set(s.x,1.8,2);flash.intensity=1800;
    }
    flash.intensity*=Math.exp(-dt*7);
    const count=kick*dt*680;
    for(let j=0;j<Math.floor(count+r());j++)emit(s.x-s.y*Math.tan(s.angle),false);
    let live=0;
    for(let i=0;i<N;i++)if(life[i]>0){
      const j=i*3;life[i]-=dt;
      if(life[i]<=0){shade[i]=0;continue;}
      position[j]+=velocity[j]*dt;position[j+1]+=velocity[j+1]*dt;position[j+2]+=velocity[j+2]*dt;
      velocity[j+1]-=1.62*dt;
      if(position[j+1]<0){life[i]=0;shade[i]=0;continue;}
      const f=life[i]/span[i];
      shade[i]=size[i]<0?-f:f*(size[i]>.8?.13:.54);
      live++;
    }
    mat.uniforms.screen.value=innerHeight*Math.min(devicePixelRatio,1.7)*1.2;
    group.visible=live>0;
    if(live)for(const a of Object.values(g.attributes))a.needsUpdate=true;
  }
  return {step,reset};
}
