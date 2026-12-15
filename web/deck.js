import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { randomSeed } from './space.js';

export function createPad(){
  const root=new T.Group(), r=randomSeed(50385);
  root.name='Landing site 07';
  const plate=document.createElement('canvas');plate.width=plate.height=2048;
  const c=plate.getContext('2d');
  c.translate(1024,1024);
  const circle=(rad,width,color,a=0,b=2*Math.PI)=>{
    c.beginPath();c.arc(0,0,rad,a,b);c.lineWidth=width;c.strokeStyle=color;c.stroke();
  };
  c.fillStyle='#4b4e51';c.fillRect(-1024,-1024,2048,2048);
  for(let i=0;i<11;i++){
    const count=i===0?4:i*6;
    for(let j=0;j<count;j++){
      const q=62+Math.floor(r()*15);
      c.beginPath(); c.arc(0,0,i*96+96,j*2*Math.PI/count,(j+1)*2*Math.PI/count);
      c.arc(0,0,i*96,(j+1)*2*Math.PI/count,j*2*Math.PI/count,true);
      c.closePath();c.fillStyle='rgb('+q+','+(q+3)+','+(q+7)+')';c.fill();
      c.lineWidth=2.3;c.strokeStyle='#21262a';c.stroke();
      c.save();c.rotate(j*2*Math.PI/count);
      for(let k=0;k<3;k++){
        c.fillStyle='#1d2024';c.fillRect(i*96+12+k*36,6,4,4);
        c.fillStyle='#74777a';c.fillRect(i*96+12+k*36,6,4,1);
      }
      c.restore();
    }
  }
  // The broken paint and wear marks belong to the deck, including underfoot.
  circle(875,17,'#d2cec2');circle(906,32,'#d96721');circle(976,24,'#222831');
  circle(663,8,'#d1d0be');circle(335,10,'#deddd1');
  for(let j=0;j<60;j++){
    c.save();c.rotate(j*Math.PI/30);
    c.fillStyle=j%5===0?'#ed7024':'#d6d1c6';
    c.fillRect(704,-6,j%5===0?110:35,12);
    c.restore();
  }
  for(let k=0;k<4;k++){
    c.rotate(Math.PI/2);c.fillStyle='#ddd9cc';c.fillRect(235,-13,225,26);
    c.fillStyle='#f17525'; c.beginPath();c.moveTo(528,0);c.lineTo(623,39);c.lineTo(591,0);c.lineTo(623,-39);c.fill();
    c.fillStyle='#1f2327';c.fillRect(920,-70,114,140);
    for(let j=-1;j<=1;j++){c.fillStyle='#d79c49';c.fillRect(939,j*35-8,83,16);}
  }
  c.font='bold 235px monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#d7d5c9';c.fillText('07',0,8);
  for(let j=0;j<52000;j++){
    const a=r()*Math.PI*2,rad=r()**.8*1024;
    c.fillStyle=r()<.35?'rgba(232,228,211,.11)':'rgba(10,9,12,.20)';
    c.fillRect(Math.cos(a)*rad,Math.sin(a)*rad,.6+4*r(),.4+1.9*r());
  }
  for(let j=0;j<1100;j++){
    const u=r()*Math.PI*2;
    c.save();c.rotate(u);c.fillStyle='rgba(30,25,21,.055)';c.fillRect(32+r()*530,r()*24-12,22+r()*450,r()*5.5);c.restore();
  }
  const map=new T.CanvasTexture(plate);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  const metal=new T.MeshStandardMaterial({map,roughness:.77,metalness:.16,bumpMap:map,bumpScale:.046});
  const surface=new T.Mesh(new T.CircleGeometry(25,144),metal);surface.rotation.x=-Math.PI/2;
  surface.receiveShadow=true;root.add(surface);
  const grouped=new Map();
  const part=(geo,mat,x,y,z,yaw=0)=>{
    geo.rotateY(yaw);geo.translate(x,y,z);
    if(!grouped.has(mat))grouped.set(mat,[]);
    grouped.get(mat).push(geo);
  };
  const base=new T.MeshStandardMaterial({color:0x33383f,roughness:.66,metalness:.49});
  const seam=new T.MeshStandardMaterial({color:0x898886,roughness:.46,metalness:1});
  const orange=new T.MeshStandardMaterial({color:0xd96321,roughness:.56});
  const guide=new T.MeshStandardMaterial({color:0xffbb74,emissive:0xff7226,emissiveIntensity:2.2});
  const light=new T.MeshStandardMaterial({color:0xcfeaff,emissive:0xd5ebff,emissiveIntensity:2.45});
  part(new T.CylinderGeometry(25,25.2,.64,144,1,true),base,0,-.32,0);
  part(new T.CylinderGeometry(25.1,25.11,.085,144,1,true),seam,0,-.18,0);
  for(let j=0;j<64;j++){
    const a=(j+.5)*Math.PI/32,s=Math.sin(a),z=Math.cos(a);
    function unit(w,h,d,dist,y,mat){part(new T.BoxGeometry(w,h,d),mat,s*dist,y,z*dist,a);}
    unit(1.84,.44,.29,25.12,-.24,base);
    unit(1.53,.092,.305,25.14,-.115,j%4===0?light:guide);
    unit(.94,.044,.18,24.42,.018,j%4===0?light:guide);
    if(j%8===1 || j%8===6){
      unit(.65,.26,.6,25.6,-.15,seam);
      unit(.219,.91,.21,25.6,.357,base);unit(.31,.145,.274,25.6,.59,orange);
      unit(.22,.123,.204,25.6,.874,guide);
    }
  }
  for(const [mat,geos] of grouped){
    const o=new T.Mesh(mergeGeometries(geos),mat);o.castShadow=o.receiveShadow=true;root.add(o);
    geos.forEach(g=>g.dispose());
  }
  return root;
}
