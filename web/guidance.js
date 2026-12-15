// Predict free fall from the current vertical velocity. Guidance changes the
// prompt only. The craft always responds exclusively to the recorded masks.
export function advise(s){
  const down=-s.vy,margin=s.y-s.stop;
  const impact=Math.hypot(down,Math.sqrt(3.24*s.y));
  if(s.fuel<=0)return ['Fuel empty','No thrust available'];
  if(s.mission===2&&s.tick<243&&s.vx<-2.34&&s.y>95){
    if(s.tick<143)return ['Drifting left','At 3 s, tilt right and thrust'];
    return ['Burn right','Release both near 5 s',true];
  }
  if(impact<s.downMax-.025&&(s.thrust===0||down<1.15)){
    if(s.thrust>0)return ['Cut thrust','Coast to touchdown'];
    return ['Coast','Clear for touchdown'];
  }
  if(s.thrust>0&&(down<.95||margin>Math.max(8,down*.56)))return ['Cut thrust','Coast to the burn cue'];
  if(down<.95)return ['Coast','Wait for the next cue'];
  const timeToBurn=(margin-.4)/Math.max(.32,down*1.29);
  const critical=margin<Math.max(.46,down*(s.mission===0?.275:.357));
  if(critical||s.thrust>0){
    if(s.mission===1&&s.vx>1.97&&s.y>9)return ['Brake left','Hold left and thrust',true];
    if(s.mission===2&&s.vx<-1.1&&s.y>12)return ['Brake right','Hold right and thrust',true];
    if(s.thrust>0)return ['Hold thrust',s.mission?'Release steering to level':'Release near 1 m/s',true];
    if(s.y<7)return ['Tap thrust','Keep descent below '+s.downMax+' m/s',true];
    return ['Burn now','Hold thrust to slow down',true];
  }
  if(s.y<10)return ['Coast','Watch for a short final burn'];
  if(timeToBurn<=1.45)return ['Get ready',s.mission===0?'Wait for “Burn now”':s.mission===1?'Prepare to brake left':'Prepare to brake right'];
  return ['Coast',s.mission===0?'Wait for the burn cue':'Watch your drift'];
}
