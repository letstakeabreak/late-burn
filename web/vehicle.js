import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import model from '../public/lander.glb';

const UP=new T.Vector3(0,1,0);
const ease=T.MathUtils.smoothstep;
const V=T.Vector3;
const rad=T.MathUtils.degToRad;
export async function vehicle(){
  const gltf=await new GLTFLoader().parseAsync(model.buffer,'');
  const ship=gltf.scene;
  const legs=[];
  ship.traverse(node=>{
    if(!node.isMesh)return;
    node.castShadow=node.receiveShadow=true;
    node.material.shadowSide=T.DoubleSide;
    if(node.material.metalness<.5)node.material.envMapIntensity=.16;
    if(node.material.name.startsWith('P16'))node.material.roughness=.81;
    if(node.material.name.startsWith('P01'))node.material.envMapIntensity=1.27;
    if(node.material.map)node.material.map.anisotropy=4;
    if(node.material.normalMap)node.material.normalMap.anisotropy=4;
  });
  for(let i=0;i<4;i++){
    const part=type=>ship.getObjectByName(type+'_0'+i);
    const yoke=part('Yoke'),foot=part('Foot'),ram=part('Ram');
    const axis=new V().crossVectors(UP,yoke.position).normalize().negate();
    const pivot=foot.position.clone().sub(yoke.position);
    const rest=foot.position.clone().sub(ram.position);
    const local=new T.Quaternion().setFromUnitVectors(UP,rest.clone().normalize());
    // Scale a telescoping piston along its own shaft, not the world axis.
    ram.traverse(n=>{
      if(n.isMesh)n.geometry.applyQuaternion(local.clone().invert());
    });
    ram.quaternion.copy(local);
    legs.push({yoke,foot,ram,pivot,axis,restLength:rest.length(),rotation:local});
  }
  const delta=new V(),newAxis=new V();
  let deployed=-1,deflection=0;
  function gear(value,compression=0){
    if(deployed===value&&deflection===compression)return;
    deployed=value;deflection=compression;
    for(const {yoke,foot,ram,pivot,axis,restLength} of legs){
      const length=pivot.length();
      const shock= Math.acos((-pivot.y-compression)/length)-Math.acos(-pivot.y/length);
      yoke.quaternion.setFromAxisAngle(axis,rad(144)*(1-value)+shock);
      delta.copy(pivot).applyQuaternion(yoke.quaternion);
      foot.position.copy(yoke.position).add(delta);
      foot.quaternion.setFromAxisAngle(axis,rad(86)*(1-value));
      newAxis.copy(foot.position).sub(ram.position);
      ram.scale.y=newAxis.length()/restLength;
      ram.quaternion.setFromUnitVectors(UP,newAxis.normalize());
    }
  }
  gear(1);
  const exhaust=new T.Group();ship.add(exhaust);
  const clock={value:0},power={value:0};
  // Expansion in vacuum is deliberately broad. The core and transparent
  // outer cone share the nozzle's transform and are clipped at the ground.
  const plume=new T.ShaderMaterial({
    uniforms:{clock,power},transparent:true,side:T.DoubleSide,
    depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
    varying vec2 q;varying float y;uniform float power;uniform float clock;
    void main(){
      q=uv;vec3 p=position;float d=1.-uv.y;
      p.xz*=.73+.27*power+.018*sin(uv.x*37.699+clock*42.+d*6.);
      p.y*=.35+.65*power;
      vec4 w=modelMatrix*vec4(p,1.);y=w.y;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
    fragmentShader:`
      varying vec2 q; varying float y; uniform float clock;uniform float power;
      void main(){
        if(y<.015)discard;
        float d=1.-q.y;
        float flicker=.91+.05*sin(clock*39.+q.x*31.)+.04*cos(d*15.-clock*30.);
        float gas=.73+.27*pow(.5+.5*cos(6.2831853*q.x*13.+.09*clock+d*5.),2.);
        vec3 c=mix(vec3(.28,.52,1.),vec3(1.,.45,.13),smoothstep(.02,.43,d));
        c=mix(vec3(.91,.91,1.),c,smoothstep(.0,.16,d));
        float a=(.386*pow(1.-d,5.)+.105*pow(1.-d,1.75))*power*flicker*gas;
        a*=.72+.28*cos(20.*d-clock*15.+sin(q.x*62.83)*.8);
        gl_FragColor=vec4(c,a);
      }`
  });
  const core=new T.MeshBasicMaterial({color:0xffe1b4,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  for(let i=0;i<5;i++){
    const a=i*Math.PI/2,r=i?2.24:0,h=i?1.32:1.12;
    const geo=new T.CylinderGeometry(.91,5.13,23,30,9,true);
    geo.translate(0,-11.50,0);
    const shell=new T.Mesh(geo,plume);shell.position.set(Math.sin(a)*r,h,Math.cos(a)*r);
    shell.renderOrder=4;exhaust.add(shell);
    const throat=new T.Mesh(new T.CircleGeometry(.94,24),core);throat.position.copy(shell.position);
    throat.rotation.x=Math.PI/2;exhaust.add(throat);
  }
  const burnLight=new T.PointLight(0xffb66a,0,53,1.75);
  burnLight.position.y=-.2;ship.add(burnLight);
  const down=new T.PointLight(0xafcfee,0,21,1.86);down.position.set(0,2,2);ship.add(down);
  function update(state,time,menu,compression=0,inspect=false){
    const t=state.thrust;
    gear(menu?1:1-ease(state.y,31,79),compression);
    exhaust.visible=t>.001;
    power.value=t;clock.value=time;core.opacity=t;
    burnLight.position.y=Math.max(-4,-state.y+.84);
    burnLight.intensity=t*(1+.08*Math.sin(time*53))*(150+Math.min(510,state.y*13));
    down.intensity=inspect?44:menu?4:(1-ease(state.y,0,28))*9;
    down.position.set(0,inspect?-5:2,inspect?3.4:2);
  }
  return {ship,update,gear};
}
