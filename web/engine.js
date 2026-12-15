import binary from '../public/flight.wasm';
import template from '../build/replay-template.c';
import edge from '../missions/edge.lbr';
import late from '../missions/late.lbr';
import approach1 from '../missions/01.lbr';
import approach2 from '../missions/02.lbr';
import approach3 from '../missions/03.lbr';

const wasm=new WebAssembly.Module(binary);
function engine() {
  const {flight_get:get, flight_step:step, flight_reset:reset,flight_hash:hash}=new WebAssembly.Instance(wasm).exports;
  const state=()=>({
    tick:get(0),x:get(1)/1000,y:get(2)/1000,vx:get(3)/1000,vy:get(4)/1000,
    angle:get(5)*Math.PI/180000,fuel:get(6)/10,status:get(7),score:get(8),
    zone:get(9)/1000,downMax:get(10)/1000,driftMax:get(11)/1000,tiltMax:get(12)/1000,
    thrust:get(13)/1000,stop:get(14)/1000,mission:get(15),
    hash:(hash()>>>0).toString(16).padStart(8,'0')
  });
  return {state,step,reset};
}
const live=engine(),check=engine();
let rows=[];
export function begin(mission){
  live.reset(mission);rows=['LB1 '+mission];return live.state();
}
export function advance(mask){
  const result=live.step(mask);
  if(result===-1)throw new Error('Bad control mask');
  const current=live.state();
  rows.push(mask+' '+current.hash);
  return current;
}
export const recording=()=>rows.join('\n')+'\n';
export const samples={edge,late,guides:[approach1,approach2,approach3]};
export function verify(source){
  if(typeof source!=='string'||source.length>49506)throw new Error('Choose a flight with up to 4,500 ticks.');
  const data=source.replace(/\n$/,'').split('\n');
  if(!/^LB1 [0-2]$/.test(data[0])||data.length<2||data.length>4501)throw new Error('Choose a complete Late Burn .lbr recording.');
  check.reset(Number(data[0][4]));
  const states=[check.state()];
  let firstBurn=0;
  for(let i=1;i<data.length;i++){
    if(!/^[0-7] [0-9a-f]{8}$/.test(data[i]))throw new Error('Invalid record at tick '+i+'.');
    if(states[i-1].status)throw new Error('Extra data after the end of the flight.');
    const mask=Number(data[i][0]);
    if(!firstBurn&&(mask&1))firstBurn=i;
    check.step(mask);
    const s=check.state();
    if(s.hash!==data[i].slice(2))throw new Error('First mismatch at tick '+i+'. Expected '+data[i].slice(2)+', got '+s.hash+'.');
    states.push({...s,mask});
  }
  const last=states.at(-1);
  if(!last.status)throw new Error('This flight is incomplete. Record the whole landing.');
  return {states,firstBurn,last,data};
}
export function pack(record){
  // Only validated masks and state hashes enter the generated translation unit.
  const valid=verify(record.data.join('\n'));
  return template.replace('/*LATE_BURN_LB1*/',valid.data.map(s=>JSON.stringify(s)+',').join('\n'));
}
