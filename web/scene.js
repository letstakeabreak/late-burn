import * as T from 'three';
import {createSky,reflections,sunDir} from './space.js';
import {createTerrain} from './terrain.js';
import {vehicle} from './vehicle.js';
import {createPad} from './deck.js';
import {dustCloud} from './effects.js';

const V=T.Vector3;
const {clamp,degToRad:rad,smoothstep:smooth,lerp}=T.MathUtils;

export async function makeScene(canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.01;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.32,16000);
  const sky=createSky(scene);
  const craft=await vehicle();
  scene.environment=reflections(renderer);
  scene.environmentIntensity=.53;
  const sun=new T.DirectionalLight(0xffefd9,4.62);
  sun.castShadow=true;
  const small=matchMedia('(pointer:coarse)').matches;
  const mapSize=small?1536:3072;sun.shadow.mapSize.setScalar(mapSize);
  Object.assign(sun.shadow.camera,{left:-105,right:105,bottom:-105,top:105,near:.3,far:820});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.000048;sun.shadow.normalBias=.029;sun.shadow.radius=1.18;
  scene.add(sun,sun.target);
  const hemi=new T.HemisphereLight(0xaacbff,0xb6abb0,.24);
  scene.add(hemi);
  const terrain=createTerrain(), deck=createPad(),dust=dustCloud(scene);
  terrain.traverse(node=>{
    if(!node.isMesh)return;
    node.material.envMapIntensity=.075;
    node.material.color.setRGB(.73,.79,.90);
  });
  deck.traverse(node=>{if(node.isMesh)node.material.envMapIntensity=.17;});
  const vehicleGroup=new T.Group();vehicleGroup.add(craft.ship);scene.add(terrain,deck,vehicleGroup);
  let w=0,h=0,ratio=1;
  const aim=new V(),offset=new V(),shadowLoc=new V();
  let lastMode='',surface=0;
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    if(!h||!w)return;
    ratio=Math.max(.75,Math.min(devicePixelRatio,small?1.65:1.9,Math.sqrt(3150000/(w*h))));
    renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  function draw(s,ctx){
    if(w!==canvas.clientWidth||h!==canvas.clientHeight)resize();
    const {mode,t,orbit,elevation,zoom,dt,age,inspectY}=ctx;
    const inspect=mode==='inspect',menu=mode==='menu'||inspect;
    const ended=mode==='result',replaying=mode==='replay';
    const moving=!matchMedia('(prefers-reduced-motion:reduce)').matches;
    const narrow=w/h<.90, landscape=h<540&&w/h>1.39;
    const entered=lastMode!==mode;
    if(entered&&mode!=='pause'&&lastMode!=='pause'&&mode!=='result'){
      dust.reset();surface=0;
    }
    if(entered&&ended&&s.status===2&&Math.abs(s.x)>25){
      const ray=new T.Raycaster(new V(s.x,1300,0),new V(0,-1,0));
      surface=ray.intersectObject(terrain.children[0],false)[0]?.point.y??-.5;
    }
    const hard=ended&&s.status>1&&s.status<6;
    const settle=ended?(moving?1-Math.exp(-age*4):1):0;
    const contact=ended&&s.status<6;
    const x=menu?0:s.x;
    const y=inspect?270:menu?0:s.y+surface*settle;
    // The recorded state ends at first contact. Rebound and the shortened
    // struts are a visual response only, never fed back to the verifier.
    const impact=contact?clamp((-s.vy-1)/16,0,1):0;
    const shock=contact?(hard?.18+.56*impact:.042)+(moving?(.18+.38*impact)*Math.sin(age*13)*Math.exp(-age*7):0):0;
    const compression=clamp(shock,0,.91);
    const showAngle=menu?0:(s.angle*(1-settle)+((hard?1:.11)*s.angle*settle));
    const footLift=Math.abs(Math.sin(showAngle))*(7.72+compression)*(1-smooth(s.y,0,4));
    vehicleGroup.position.set(x,y+footLift-compression,0);
    vehicleGroup.rotation.z=-showAngle;
    craft.ship.rotation.y=menu?0:-.21;
    craft.update(s,t,menu,compression,inspect);
    if(mode!=='pause')dust.step(s,dt,entered&&hard);
    let shiftX=0,shiftY=0;
    let normalDistance;
    if(menu){
      const az=rad(17)+orbit+(moving&&!inspect?.040*Math.sin(t*.18):0);
      const pitch=inspect?elevation:(narrow?rad(-4):rad(-5.3));
      const height=inspect?inspectY:20.4;
      const distance=(inspect?zoom:(narrow?130:88))*(landscape?1.06:1);
      camera.fov=inspect?32:35;
      aim.set(0,height+y,0);
      offset.set(Math.sin(az)*Math.cos(pitch),Math.sin(pitch),Math.cos(az)*Math.cos(pitch)).multiplyScalar(distance);
      if(!inspect)offset.y=Math.max(-height+1.04,offset.y);
      if(!inspect){shiftX=narrow?.132:.183;shiftY=narrow?-.123:-.008;}
      else{shiftY=narrow?-.026:0;shiftX=narrow?0:.045;}
      normalDistance=distance;
    }else{
      const marginV=narrow?(h<725?.504:.555):landscape?.693:.678;
      const full=Math.max(0,y)+42;
      const needH=(Math.max(0,Math.abs(x))+(narrow?47:80))/(camera.aspect*(narrow?.89:.70));
      const visible=Math.max(full/marginV,needH,narrow?110:85);
      camera.fov=narrow?39:33;
      const distance=visible/(2*Math.tan(rad(camera.fov/2)));
      const pitch=rad(3.1+smooth(y,0,175)*.75+settle*1.65);
      const goalHeight=full*.49+(surface<0?surface*.5:0);
      const turn=(s.status===1?.364:.22)*settle;
      const nearX=x*(.51+.49*settle);
      aim.set(nearX,lerp(goalHeight,21+surface,contact?settle:0),0);
      let d=lerp(distance,(narrow?184:92)*(landscape?1.22:1),contact?settle:0);
      if(ended&&s.status===6)d=distance;
      offset.set(Math.sin(turn)*Math.cos(pitch),Math.sin(pitch),Math.cos(turn)*Math.cos(pitch)).multiplyScalar(d);
      normalDistance=d;
      shiftY=narrow?-.036:.0;
      if(ended){shiftX=narrow?.013*settle:.205*settle;shiftY=narrow?-.052-.16*settle:-.02;}
      if(replaying)shiftY=narrow?-.031:-.03;
      if(moving&&mode==='play'&&s.thrust>0)offset.x+=.026*Math.sin(t*60)*s.thrust;
    }
    camera.position.copy(aim).add(offset);camera.lookAt(aim);
    camera.setViewOffset(w,h,-w*shiftX,-h*shiftY,w,h);
    camera.updateMatrixWorld();
    sky.sky.position.copy(camera.position);
    // The planet is a distant landmark, stationary as the inspection camera turns.
    sky.earth.scale.setScalar(narrow?.57:1);
    if(narrow&&mode==='menu'){
      sky.earth.position.set(-.141*camera.aspect,.16,-1).normalize().applyQuaternion(camera.quaternion).multiplyScalar(6590);
    }else sky.earth.position.set(-.552,.288,-1).setLength(6590);
    const shadowSpan=inspect?34:menu||ended?84:Math.min(340,Math.max(100,s.y*.67+84));
    shadowLoc.set(menu?0:lerp(x,0,smooth(s.y,80,420)*.65),inspect?y+21:menu?10:s.y*.34+12,0);
    sun.position.copy(shadowLoc).addScaledVector(sunDir,455);
    sun.target.position.copy(shadowLoc);
    const c=sun.shadow.camera;
    if(c.right!==shadowSpan){c.left=c.bottom=-shadowSpan;c.top=c.right=shadowSpan;c.updateProjectionMatrix();}
    sun.shadow.normalBias=.022+.00012*shadowSpan;
    const close=inspect&&normalDistance<39;
    renderer.toneMappingExposure=close?1.09:1.01;
    // The live orbit changes the camera only, so the static inspection
    // and menu views can reuse the same light-space depth map.
    renderer.shadowMap.autoUpdate=!menu;
    if(entered)renderer.shadowMap.needsUpdate=true;
    renderer.render(scene,camera);
    lastMode=mode;
  }
  resize();
  return {draw,resize,camera,renderer,scene};
}
