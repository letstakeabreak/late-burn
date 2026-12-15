// Cockpit feedback from a local audio graph. No music or remote samples.
let ctx,master,roar,filter,enabled=true;
const gain=(node,v,t=.034)=>node?.gain.setTargetAtTime(v,ctx.currentTime,t);
export function setSound(on){
  enabled=on;
  if(on&&!ctx){
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    ctx=new AC();master=ctx.createGain();master.connect(ctx.destination);
    const data=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const dest=data.getChannelData(0);
    for(let i=0;i<dest.length;i++)dest[i]=Math.random()*2-1;
    const noise=ctx.createBufferSource();noise.buffer=data;noise.loop=true;
    filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=330;
    roar=ctx.createGain();roar.gain.value=0;noise.connect(filter).connect(roar).connect(master);noise.start();
    for(const pitch of [43,60.4]){
      const osc=ctx.createOscillator();osc.type='triangle';osc.frequency.value=pitch;
      const mix=ctx.createGain();mix.gain.value=.072;osc.connect(mix).connect(roar);osc.start();
    }
  }
  if(ctx&&on&&ctx.state==='suspended')ctx.resume().catch(()=>{});
  gain(master,on?.54:0);
}
export function throttle(level){
  if(!ctx)return;
  gain(roar,level*.95);
  filter.frequency.setTargetAtTime(190+level*520,ctx.currentTime,.06);
}
export function tone(name){
  if(!enabled||!ctx)return;
  const notes={ready:[494,660],pass:[392,494,587,784],fail:[196,147,98],warn:[520,520],button:[740],gear:[195,248]}[name]||[];
  notes.forEach((pitch,i)=>{
    const osc=ctx.createOscillator(),env=ctx.createGain(),t=ctx.currentTime+i*.105;
    osc.frequency.value=pitch;
    osc.type=name==='fail'?'triangle':'sine';
    env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(.147,t+.013);
    env.gain.exponentialRampToValueAtTime(.0001,t+(name==='pass'?.45:.192));
    osc.connect(env).connect(master);osc.start(t);osc.stop(t+.52);
  });
}
