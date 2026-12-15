import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {advise} from '../web/guidance.js';
const api = new WebAssembly.Instance(new WebAssembly.Module(readFileSync('public/flight.wasm'))).exports;
const get=api.flight_get;
function read(){
  return {tick:get(0),x:get(1)/1000,y:get(2)/1000,vx:get(3)/1000,vy:get(4)/1000,
    fuel:get(6)/10,status:get(7),downMax:get(10)/1000,driftMax:get(11)/1000,
    thrust:get(13)/1000,stop:get(14)/1000,mission:get(15)};
}
const commands={'Burn now':1,'Hold thrust':1,'Tap thrust':1,'Brake left':3,'Brake right':5,'Burn right':5};
export function run(mission,lag,trace=false){
  api.flight_reset(mission);
  let s=read(),previous='',mask=0,pending=[];
  while(!s.status){
    const [cue]=advise(s);
    if(cue!==previous){
      if(trace)console.log(s.tick/50,cue,s.y,s.vy,s.vx,s.x,Math.round(100*(s.y-s.stop))/100);
      pending.push([s.tick+lag,commands[cue]||0]);
      previous=cue;
    }
    if(pending.length&&pending[0][0]===s.tick)mask=pending.shift()[1];
    api.flight_step(mask);s=read();
  }
  return s;
}
if(process.argv.includes('--trace')){
  for(let m=0;m<3;m++){
    console.log('Mission',m+1);
    const r=run(m,5,true);console.log('Result',r.status,r.vy,r.vx,r.x);
    console.log('lag 0 to 14 ticks',Array.from({length:15},(_,i)=>run(m,i).status).join(' '));
  }
}else{
  for(let i=0;i<3;i++)for(let lag=4;lag<=8;lag++){
    assert.equal(run(i,lag).status,1,'Cue-following landing '+(i+1)+' with '+lag+' ticks of delay');
  }
  api.flight_reset(0);
  for(let i=0;i<565;i++)api.flight_step(i<474?0:1);
  assert.equal(advise(read())[0],'Hold thrust','Never return to a ready cue in the middle of braking');
  console.log('PASS 15 cue-following approaches and the continuous braking regression.');
}
