import {advise} from './guidance.js';
import './style.css';
import {makeScene} from './scene.js';
import {begin,advance,recording,verify,samples,pack} from './engine.js';
import {setSound,throttle,tone} from './sound.js';

const $=id=>document.getElementById(id);
const $$=q=>Array.from(document.querySelectorAll(q));
const write=(id,text)=>{const el=$(id);if(el.textContent!==String(text))el.textContent=String(text);};
const on=(id,fn)=>$(id).addEventListener('click',fn);
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const pad=n=>String(n).padStart(2,'0');
const rad=a=>a*Math.PI/180;
const fixed=(x,n=1)=>(Math.abs(x)<.5*10**(-n)?0:x).toFixed(n);
const names=['Tranquility','Ocean of Storms','Shackleton'];
const titles=['Guided','Drift','Precision'];
const instructions=['Coast until the burn cue. Touch down below 4.5 m/s.','Tilt left as you brake. Keep drift under 2 m/s.','Burn right early. Save fuel for a 2.2 m/s landing.'];
const reasons=['In flight','Landed','Off the pad','Hard landing','Too much drift','Too much tilt','Out of range'];
const tips=['','', 'Keep the centre of the ship within 17 m of the pad marker.','Start braking sooner. Release thrust as the descent rate nears zero.','Tilt against the drift and burn briefly. Release steering to level out.','Let go of the steering controls sooner so the ship has time to level out.','Stay near the pad. Save the long burn for your final approach.'];
const keys={KeyA:2,ArrowLeft:2,KeyD:4,ArrowRight:4,Space:1,KeyW:1,ArrowUp:1};
const pressed=new Set(),touches=new Map(),pointers=new Map();
const saved=k=>{try{return localStorage.getItem('lateburn:'+k)}catch{return null}};
const saveValue=(k,v)=>{try{localStorage.setItem('lateburn:'+k,String(v))}catch{/* A private window can still play and save a file. */}};
let sound=saved('sound')!=='off',mission=0,world,s=begin(0);
let mode='load',age=0,last=0,t=0,acc=0,dirty=true,clock=0,trackIndex=0,rate=1;
let selected,selectedName='',returnTo='menu',returnState=null,pausedReplay=false;
let lastRun=saved('last'),noticeTimeout;
let orbit=0,elevation=0,zoom=92,inspectY=21;
let cameraTarget=null,lastPinch=0,priorCue='',newBest=false;
const reduce=matchMedia('(prefers-reduced-motion:reduce)');
function notice(info){
  clearTimeout(noticeTimeout);write('note',info);$('note').hidden=false;
  noticeTimeout=setTimeout(()=>$('note').hidden=true,2600);
}
function inputMask(){
  let value=0;
  for(const code of pressed)value|=keys[code]||0;
  for(const bit of touches.values())value|=bit;
  return value;
}
function lightControls(mask){
  for(const el of $$('[data-bit]')){
    const active=!!(mask&Number(el.dataset.bit));el.classList.toggle('active',active);
    if(el.getAttribute('aria-pressed')!==String(active))el.setAttribute('aria-pressed',String(active));
  }
}
function clear(){
  pressed.clear();touches.clear();pointers.clear();lastPinch=0;
  lightControls(0);throttle(0);
}
function resetMode(next){
  clear();mode=next;age=0;acc=0;last=performance.now();dirty=true;
  document.activeElement?.blur?.();
  $('ui').dataset.mode=mode;
  const flying=mode==='play'||mode==='replay';
  for(const id of ['menu','result','lab','load'])$(id).hidden=mode!==id;
  $('viewer').hidden=mode!=='inspect';$('inspect').hidden=mode!=='menu';
  $('flight').hidden=!flying;$('controls').hidden=mode!=='play';$('transport').hidden=mode!=='replay';
  $('head').hidden=['pause','lab','load'].includes(mode);
  $('home').hidden=flying||mode==='inspect';
  $('records').hidden=mode!=='menu';$('screen').hidden=!document.fullscreenEnabled||flying;
  $('pause').hidden=mode!=='play';$('paused').hidden=mode!=='pause';
  $('head').classList.toggle('flightHead',flying||mode==='inspect');
  $('view').style.cursor=mode==='inspect'?'grab':'default';
  if(mode!=='inspect')cameraTarget=null;
  if(next==='pause')$('resume').focus({preventScroll:true});
  if(next==='lab')$('closeLab').focus({preventScroll:true});
  if(flying)telemetry();
}
function choose(m){
  mission=(m+3)%3;
  const best=Number(saved('best'+mission))||0;
  write('tag','Mission '+pad(mission+1)+' / '+titles[mission]);
  write('best',best?'Best '+best:'');
  write('site',names[mission]);write('missionInfo',instructions[mission]);
  $$('#track i').forEach((el,j)=>el.classList.toggle('selected',j===mission));
  if(mode==='menu')s=begin(mission);
  dirty=true;
}
function menu(){
  orbit=0;zoom=92;elevation=0;inspectY=21;
  resetMode('menu');choose(mission);
}
function launch(){
  if(mode==='load')return;
  setSound(sound);tone('ready');s=begin(mission);priorCue='';newBest=false;
  orbit=0;resetMode('play');
}
function pause(){
  if(mode!=='play')return;
  write('pauseTip',instructions[mission]+' Hold thrust to slow down. Release steering to level out.');
  resetMode('pause');
}
function resume(){if(mode==='pause'){setSound(sound);resetMode('play');}}
function entry(key,value,kind=''){
  const item=document.createElement('div');item.className='entry';
  const el=document.createElement('span');el.textContent=key;
  const num=document.createElement('b');num.textContent=value;num.className=kind;
  item.append(el,num);return item;
}
function result(fromLive=true){
  const good=s.status===1;
  if(fromLive){
    lastRun=recording();saveValue('last',lastRun);
    newBest=good&&s.score>Number(saved('best'+mission)||0);
    if(newBest)saveValue('best'+mission,s.score);
    tone(good?'pass':'fail');
  }
  resetMode('result');
  write('summarySite',names[mission]+' / '+fixed(s.tick/50,2)+' s');
  write('verdict',reasons[s.status]);$('verdict').className=good?'safe':'';
  write('why',good?(newBest?'New personal best. ':'')+fixed(s.fuel,0)+'% fuel left. '+(mission===2?'Final approach complete.':'Try the next approach.') :tips[s.status]);
  const angle=Math.abs(s.angle*180/Math.PI);
  const a=s.status===6?'Last descent':'Descent';
  const rows=[
    entry(good?'Score':a,good?s.score+' / 1000':fixed(-s.vy,2)+' m/s',good?'safe':s.status===3?'warn':''),
    entry(good?a:'Safe descent',fixed(good?-s.vy:s.downMax,2)+' m/s'),
    entry('Drift',fixed(Math.abs(s.vx),2)+' m/s',Math.abs(s.vx)>s.driftMax?'warn':''),
    entry(s.status===5?'Tilt':'Pad offset',s.status===5?fixed(angle)+'°':fixed(Math.abs(s.x))+' m',s.status===5||Math.abs(s.x)>s.zone?'warn':'')
  ];
  $('outcomeData').replaceChildren(...rows);
  write('retry',good&&mission<2?'Next mission':good?'Fly again':'Retry flight');
  $('redo').hidden=!good||mission===2;
}
function progress(){
  if(s.tick===0)return '00.00';
  return fixed(s.tick/50,2).padStart(5,'0');
}
function guide(){
  if(mode==='replay'&&s.status)return [reasons[s.status],'Tick '+s.tick+' / '+s.tick+'   Score '+s.score];
  if(mode==='replay')return [pausedReplay?'Replay paused':'Replay', 'Tick '+s.tick+' / '+selected.last.tick+(s.mask&1?'   Thrust':'   Coast')];
  return advise(s);
}
function telemetry(){
  const modeReplay=mode==='replay';
  write('flightSite',(modeReplay?'Replay':pad(s.mission+1))+' / '+names[s.mission]);
  write('elapsed','T+ '+progress()+' s');
  write('altitude',fixed(s.y,s.y<20?1:0));write('down',fixed(-s.vy,1));write('fuel',Math.ceil(s.fuel));
  write('drift',fixed(s.vx,1));write('tilt',fixed(s.angle*180/Math.PI,0));write('offset',fixed(s.x,1));
  write('downLimit','Max '+s.downMax+' m/s');write('driftLimit','Max '+s.driftMax+' m/s');
  const flagged=(el,val)=>$(el).className=val?'warn':'safe';
  flagged('vertical',-s.vy>s.downMax);flagged('position',Math.abs(s.x)>s.zone);flagged('horizontal',Math.abs(s.vx)>s.driftMax);flagged('attitude',Math.abs(s.angle)>rad(s.tiltMax));
  $('gauge').style.width=s.fuel+'%';
  const [msg,hint,urgent]=guide();
  if(priorCue!==msg&&urgent&&!$('guide').classList.contains('active')&&!modeReplay)tone('warn');
  priorCue=msg;write('cue',msg);write('hint',hint);
  $('guide').classList.toggle('active',!!urgent);
  $('burn').classList.toggle('call',!!urgent);
  if(modeReplay)$('timeline').value=s.tick;
}
function setRecord(name,raw){
  selected=verify(raw);
  selectedName=name;
  const end=selected.last;
  const paired=name==='edge'||name==='late';
  $('burnDelta').hidden=!paired;
  if(paired){
    const gap=end.downMax+end.vy;
    write('deltaLabel',fixed(Math.abs(gap),3)+' m/s '+(gap>=0?'below':'above')+' the '+fixed(end.downMax)+' m/s limit');
    $('deltaLabel').className=gap>=0?'safe':'warn';
    $('burnDelta').style.setProperty('--where',clamp(50-76*gap,1,99)+'%');
  }
  $('readout').replaceChildren(
    entry(names[end.mission],reasons[end.status],end.status===1?'safe':'warn'),
    entry('First burn',selected.firstBurn?'Tick '+selected.firstBurn:'None'),
    entry(end.status===6?'Last descent':'Descent',fixed(-end.vy,3)+' m/s',end.status===3?'warn':''),
    entry('Final hash',end.hash));
  $$('.samples button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.record===name)));
  $('labStatus').className='';
  write('labStatus','All '+end.tick+' ticks matched the flight engine.');
  write('cmd','qcc -Vgcc_ntox86_64 -std=c11 -D_QNX_SOURCE -O2 late-burn.c -o replay-qnx');
  for(const id of ['save','source','watch'])$(id).disabled=false;
}
function lab(origin=mode){
  returnTo=origin;
  returnState=s;
  resetMode('lab');
  $('latest').disabled=!lastRun;
  $('developer').open=false;$('lab').scrollTop=0;
  try{setRecord(lastRun?'last':'edge',lastRun||samples.edge);}
  catch{lastRun=null;$('latest').disabled=true;setRecord('edge',samples.edge);}
}
function returnFromLab(){
  s=returnState;
  if(returnTo==='result')result(false);
  else menu();
}
function playRecord(record,origin){
  setSound(sound);
  selected=record;
  if(origin==='result'){returnTo='result';returnState=s;}
  s=selected.states[0];trackIndex=0;rate=1;pausedReplay=false;
  $('timeline').max=selected.last.tick;write('playPause','Pause');write('speed','1×');
  resetMode('replay');
}
function finishReplay(){
  if(selectedName==='instant'){returnFromLab();return;}
  s=returnState;resetMode('lab');
}
function toggleReplay(){
  if(trackIndex===selected.last.tick){trackIndex=0;s=selected.states[0];}
  pausedReplay=!pausedReplay;
  if(pausedReplay)throttle(0);
  write('playPause',pausedReplay?'Play':'Pause');telemetry();dirty=true;
}
function download(filename,body){
  const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),6000);
}
function preset(index){
  const portrait=innerWidth/innerHeight<.9;
  const [turn,pitch,distance,height]=[[7,1,95,20.8],[4,-6,28,32.8],[-63,1,30,22],[8,-55,19,2.5]][index];
  const target=rad(turn);
  cameraTarget={orbit:orbit+Math.atan2(Math.sin(target-orbit),Math.cos(target-orbit)),elevation:rad(pitch),zoom:distance*(portrait?index===0?1.22:1.41:1),inspectY:height};
  $$('.presets button').forEach((e,i)=>e.setAttribute('aria-pressed',String(index===i)));
  dirty=true;
}
function inspect(){
  resetMode('inspect');orbit=0;elevation=rad(-5);zoom=innerWidth/innerHeight<.9?130:88;inspectY=20.4;preset(0);
}
function manualView(){
  cameraTarget=null;$$('.presets button').forEach(e=>e.setAttribute('aria-pressed','false'));dirty=true;
}
function scaleView(by){
  manualView();zoom=clamp(zoom*by,9,170);
}
function showSound(){
  $('sound').setAttribute('aria-pressed',String(sound));
  $('sound').setAttribute('aria-label',sound?'Sound on':'Sound off');
}
function toggleSound(){
  sound=!sound;saveValue('sound',sound?'on':'off');setSound(sound);showSound();if(sound)tone('button');
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.fullscreenEnabled)await document.documentElement.requestFullscreen();
    else notice('Use your browser’s full-screen control.');
  }catch{notice('Full screen is unavailable in this window.');}
}
function connect(){
  showSound();
  on('sound',toggleSound);on('screen',fullscreen);
  on('prev',()=>choose(mission-1));on('next',()=>choose(mission+1));
  on('start',launch);on('pause',pause);on('resume',resume);on('again',launch);
  on('home',menu);on('quit',menu);on('missions',menu);on('redo',launch);
  on('retry',()=>{if(s.status===1&&mission<2)choose(mission+1);launch();});
  on('review',()=>{selectedName='instant';playRecord(verify(lastRun),'result');});
  for(const id of ['records','labResult'])on(id,()=>lab());
  on('closeLab',returnFromLab);
  for(const el of $$('.samples button'))el.addEventListener('click',()=>{
    const name=el.dataset.record;setRecord(name,name==='last'?lastRun:samples[name]);
  });
  $('developer').addEventListener('toggle',()=>{
    if(mode==='lab'&&$('developer').open)$('developer').scrollIntoView({block:'nearest'});
  });
  on('watch',()=>playRecord(selected,'lab'));
  on('reference',()=>{setRecord('guide',samples.guides[mission]);playRecord(selected,'lab');});
  on('playPause',toggleReplay);on('endReplay',finishReplay);
  on('speed',()=>{rate=rate===1?.25:rate===.25?.5:rate===.5?2:1;write('speed',rate+'×');});
  $('timeline').addEventListener('input',e=>{
    trackIndex=Number(e.target.value);s=selected.states[trackIndex];dirty=true;
    pausedReplay=true;throttle(0);write('playPause','Play');telemetry();
  });
  on('source',()=>download('late-burn.c',pack(selected)));
  on('save',()=>download('flight-'+selected.last.hash+'.lbr',selected.data.join('\n')+'\n'));
  on('upload',()=>$('file').click());
  $('file').addEventListener('change',async event=>{
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    try{
      if(file.size>49506)throw new Error('Choose a recording no larger than 49,506 bytes.');
      const text=await file.text();setRecord('loaded',text);
    }catch(err){
      write('labStatus',err instanceof Error&&err.name==='Error'?err.message:'Could not read this file. Choose a different recording.');
      $('labStatus').className='error';
      $('burnDelta').hidden=true;
      $('readout').replaceChildren(entry('Record','Rejected','warn'));
      $$('.samples button').forEach(el=>el.setAttribute('aria-pressed','false'));
      for(const id of ['save','source','watch'])$(id).disabled=true;
    }
  });
  on('inspect',inspect);on('viewBack',menu);
  on('closer',()=>scaleView(.83));on('farther',()=>scaleView(1.18));
  $$('.presets button').forEach((el,i)=>el.addEventListener('click',()=>preset(i)));
  for(const el of $$('[data-bit]')){
    el.addEventListener('pointerdown',event=>{
      if(mode!=='play'||event.button!==0)return;
      event.preventDefault();el.setPointerCapture(event.pointerId);
      touches.set(event.pointerId,Number(el.dataset.bit));lightControls(inputMask());
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,event=>{
      touches.delete(event.pointerId);lightControls(inputMask());
    });
    el.addEventListener('contextmenu',event=>event.preventDefault());
  }
  const view=$('view');
  view.addEventListener('pointerdown',e=>{
    if(mode!=='inspect'||e.button!==0)return;
    view.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);view.style.cursor='grabbing';
  });
  view.addEventListener('pointermove',e=>{
    if(mode!=='inspect'||!pointers.has(e.pointerId))return;
    const [x,y]=pointers.get(e.pointerId);
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    manualView();
    if(pointers.size===2){
      const [a,b]=Array.from(pointers.values());const gap=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(lastPinch&&gap>2)scaleView(lastPinch/gap);lastPinch=gap;
    }else{
      orbit-=(e.clientX-x)*.008;elevation=clamp(elevation+(e.clientY-y)*.006,-1.51,1.32);
    }
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(name,e=>{
    pointers.delete(e.pointerId);lastPinch=0;if(mode==='inspect')view.style.cursor='grab';
  });
  view.addEventListener('wheel',e=>{
    if(mode==='inspect'){e.preventDefault();scaleView(Math.exp(clamp(e.deltaY*.0013,-.4,.4)));}
  },{passive:false});
  window.addEventListener('keydown',e=>{
    const k=e.code;
    if(e.altKey||e.metaKey||e.ctrlKey||mode==='load')return;
    if(mode==='play'&&keys[k]){
      e.preventDefault();pressed.add(k);lightControls(inputMask());return;
    }
    if(e.repeat&&mode!=='inspect')return;
    if(k==='Escape'){
      if(mode==='play')pause();
      else if(mode==='pause')resume();
      else if(mode==='replay')finishReplay();
      else if(mode==='lab')returnFromLab();
      else if(mode!=='menu')menu();
      return;
    }
    if(k==='KeyM'){toggleSound();return;}
    if(k==='KeyF'){fullscreen();return;}
    if((k==='Enter'||k==='Space')&&e.target.closest?.('button,summary,input'))return;
    if(mode==='menu'){
      if(k==='KeyI')inspect();
      if(k==='ArrowLeft'||k==='KeyA')choose(mission-1);
      if(k==='ArrowRight'||k==='KeyD')choose(mission+1);
      if(k==='Enter'){e.preventDefault();launch();}
    }else if(mode==='play'){
      if(k==='KeyP')pause();else if(k==='KeyR')launch();
    }else if(mode==='pause'&&k==='KeyP')resume();
    else if(mode==='result'){
      if(k==='Enter')$('retry').click();
      if(k==='KeyR')launch();
    }else if(mode==='replay'&&k==='Space'){
      e.preventDefault();toggleReplay();
    }else if(mode==='inspect'){
      if(k==='ArrowLeft'||k==='ArrowRight'){manualView();orbit+=k==='ArrowLeft'?-.14:.14;}
      if(k==='ArrowUp'||k==='ArrowDown'){manualView();elevation=clamp(elevation+(k==='ArrowUp'?.08:-.08),-1.51,1.32);}
      if(k==='Equal'||k==='Minus')scaleView(k==='Equal'?.88:1.14);
    }
  });
  window.addEventListener('keyup',e=>{pressed.delete(e.code);if(mode==='play')lightControls(inputMask());});
  function forgotten(){
    clear();if(mode==='play')pause();
    if(mode==='replay'&&!pausedReplay)toggleReplay();
  }
  window.addEventListener('blur',forgotten);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)forgotten();else{last=performance.now();dirty=true;}});
  document.addEventListener('fullscreenchange',()=>{
    $('screen').setAttribute('aria-label',document.fullscreenElement?'Exit full screen':'Full screen');dirty=true;
  });
  window.addEventListener('resize',()=>{world.resize();dirty=true;});
  view.addEventListener('webglcontextlost',e=>{e.preventDefault();forgotten();notice('Graphics paused. Restore this tab or reload to resume.');});
  view.addEventListener('webglcontextrestored',()=>{dirty=true;});
}
function frame(now){
  requestAnimationFrame(frame);
  const dt=Math.max(0,Math.min(.12,(now-last)/1000||0));last=now;
  if(document.hidden)return;
  t+=dt;age+=dt;
  const motion=mode==='play'||mode==='replay'&&!pausedReplay||mode==='result'&&age<2.62;
  if(mode==='play'){
    // A short training window only scales wall time. Every LB1 tick still
    // runs one 20 ms update; the pilot remains in charge of each input.
    const margin=s.y-s.stop;
    const guided=mission===0&&s.vy<-5&&margin<13&&margin>-3&&s.thrust<.8;
    const finish=mission===0&&s.y<10&&s.vy<0&&s.thrust>.5;
    acc+=dt*(guided?.42:finish?.72:1);
    const mask=inputMask();
    while(acc>=.02&&mode==='play'){
      acc-=.02;s=advance(mask);if(s.status){result();break;}
    }
    if(mode==='play'){telemetry();throttle(s.thrust);}
  }
  if(mode==='replay'&&!pausedReplay){
    acc+=dt*rate;
    while(acc>=.02&&trackIndex<selected.last.tick){
      acc-=.02;s=selected.states[++trackIndex];
    }
    if(trackIndex===selected.last.tick){
      pausedReplay=true;write('playPause','Play');throttle(0);telemetry();
    }else{telemetry();throttle(s.thrust);}
  }
  if(mode==='inspect'&&cameraTarget){
    const k=reduce.matches?1:1-Math.exp(-dt*9);
    orbit+=(cameraTarget.orbit-orbit)*k;elevation+=(cameraTarget.elevation-elevation)*k;
    inspectY+=(cameraTarget.inspectY-inspectY)*k;zoom+=(cameraTarget.zoom-zoom)*k;
    if(Math.abs(zoom-cameraTarget.zoom)+Math.abs(orbit-cameraTarget.orbit)+Math.abs(inspectY-cameraTarget.inspectY)+Math.abs(elevation-cameraTarget.elevation)<.001)cameraTarget=null;
    dirty=true;
  }
  if(!dirty&&!motion&&(mode!=='menu'||reduce.matches||now-clock<42))return;
  const visibleMode=mode==='lab'?(returnTo==='menu'?'menu':'result'):mode;
  world.draw(s,{mode:visibleMode,t,dt,age:mode==='lab'?3:age,orbit,zoom,elevation,inspectY});
  dirty=false;clock=now;
}
async function main(){
  world=await makeScene($('view'));connect();menu();requestAnimationFrame(frame);
}
main().catch(error=>{
  console.error(error);$('load').hidden=false;
  write('load','The 3D scene could not start. Enable WebGL 2 in your browser, then reload.');
});
