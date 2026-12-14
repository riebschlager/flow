import {delaySeconds,echoDivisions} from '../timing.js?rev=gestures-32-echo52';
import {soundscapes} from '../music.js?rev=chaos-86';

const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,Number.isFinite(v)?v:lo));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};

// Flow's own divisions and labels, from a sixteenth to a dotted half.
export const divisions=echoDivisions.filter(d=>[.25,1/3,.375,.5,2/3,.75,1,4/3,1.5,2,3].includes(d.beats));
export const division=.75,feedback=50;
// Loop gain ceiling. The tone filter's 1 dB shoulder keeps the whole loop below .86.
export const ceiling=.76;
// Above this point the pad leaves Flow's own range: a longer room, darker and
// longer echoes, a little less dry. Every soundscape's home lies below it.
export const beyond=.82;

// Pad position to Flow's wet units (wet = reverb × .9, echo = delay × .7).
// Exponents spend most of the travel on audible, delicate changes.
export const delayLevel=x=>1.15*clamp(x)**1.3;
export const reverbLevel=y=>1.25*clamp(y)**1.5;
export const delayPosition=d=>clamp((Math.max(0,d)/1.15)**(1/1.3));
export const reverbPosition=r=>clamp((Math.max(0,r)/1.25)**(1/1.5));
const percent=v=>Math.round(clamp(v,0,100)*1000)/1000;
export const feedbackGain=p=>.12+.48*clamp(p/100);

// The soundscape's intended mix, exactly as Flow defines it.
export function home(scene){
 const preset=soundscapes[scene]??soundscapes.stillwater;
 return {delay:percent(delayPosition(preset.delay/100)*100),reverb:percent(reverbPosition(preset.reverb/100)*100),division,feedback};
}
export function normalizeSpace(raw,scene){
 const base=home(scene);
 if(!raw||typeof raw!=='object')return base;
 const value=(v,fallback)=>Number.isFinite(v)?percent(v):fallback;
 return {delay:value(raw.delay,base.delay),reverb:value(raw.reverb,base.reverb),
  division:divisions.some(d=>d.beats===raw.division)?raw.division:division,feedback:value(raw.feedback,feedback)};
}

// Everything the room does at one pad position. Below `beyond` only the wet
// levels move, so each soundscape sounds exactly as it does in Flow.
export function mix(x,y,amount=feedback){
 x=clamp(x);y=clamp(y);
 const ex=smooth((x-beyond)/(1-beyond)),ey=smooth((y-beyond)/(1-beyond)),base=feedbackGain(amount);
 // Echoes already feed the reverb. At the far corner trim both returns a little
 // so the room grows longer and wider rather than simply louder.
 const both=ex*ey;
 return {delay:delayLevel(x)*(1-.12*both),reverb:reverbLevel(y)*(1-.16*both),room:.3*ey,dry:.7*(1-.2*ey-.12*ex),
  feedback:Math.min(ceiling,base+(ceiling-base)*.9*ex),tone:3100-900*ex,low:30+180*ey,echoLow:30+160*ex,bed:1-.75*ex};
}

// Seconds for a line's repeats to fall 60 dB.
const same=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6;
export const ringTime=(time,gain)=>time*Math.log(.001)/Math.log(clamp(gain,.05,.95));

// Return and rise times. Post-effect levels fall slowly so tails dissolve
// instead of ducking. Pre-effect sends carry the difference immediately.
const fall={delay:1.1,reverb:1.3,room:1.6,feedback:.45},rise={delay:.05,reverb:.06,room:.08,feedback:.12};
const even={dry:.15,tone:.2,low:.2,echoLow:.2,bed:.2};
export const spring=.3;

export class Space{
 constructor(audio){
  this.audio=audio;this.at=null;this.velocity={x:0,y:0};this.owner=null;this.editing=false;
  this.follow=null;this.applied={};this.graph=null;this.lines=null;this.active=0;this.pending=null;this.draft=null;
 }
 get engine(){return this.audio.engine;}
 get settings(){return this.audio.settings.space;}
 get saved(){const s=this.settings;return {x:s.delay/100,y:s.reverb/100};}
 position(){return this.at??this.saved;}
 get swelling(){return this.owner!==null;}
 get returning(){const a=this.at,s=this.saved;return !!a&&this.owner===null&&!this.editing&&(a.x!==s.x||a.y!==s.y);}

 // ── Committed mix (the pad) ──
 // Dragging moves only what is heard. Commit writes settings. A swell and an
 // edit never share the room: whichever hand arrived first keeps it.
 edit({x,y,feedback}={}){
  if(this.owner!==null)return false;
  const p=this.position();
  this.editing=true;this.at={x:clamp(x??p.x),y:clamp(y??p.y)};this.velocity={x:0,y:0};
  if(Number.isFinite(feedback))this.draft={feedback:percent(feedback)};
  return true;
 }
 commit(){
  if(!this.editing)return false;
  const p=this.at,s=this.settings;
  this.editing=false;
  this.audio.settings={...this.audio.settings,space:{...s,delay:percent(p.x*100),reverb:percent(p.y*100),feedback:this.draft?.feedback??s.feedback}};
  this.draft=null;this.at=null;
  return true;
 }
 // A cancelled drag leaves the saved mix untouched and eases back to it.
 revert(){if(this.editing){this.editing=false;this.draft=null;this.velocity={x:0,y:0};}}
 // Keyboard steps and expanded controls. Committed immediately.
 set(value,glide=false){
  const before=this.position(),next={...this.settings,...value};
  this.audio.settings={...this.audio.settings,space:normalizeSpace(next,this.audio.settings.soundscape)};
  if(this.owner===null&&!this.editing){this.at=glide?{...before}:null;this.velocity={x:0,y:0};}
  this.retime();
 }
 // Reset and soundscape changes glide back to the intended mix.
 reset(scene=this.audio.settings.soundscape){this.set(home(scene),true);}

 // ── Temporary swell ──
 // Starts from whatever is heard right now, including a return in progress.
 begin(owner){
  // One hand at a time edits the room: the pad or a swell, never both.
  if(this.owner!==null||this.editing||!this.audio.playing)return false;
  this.owner=owner;this.at={...this.position()};this.velocity={x:0,y:0};
  return true;
 }
 // Relative and integrated. Reversing at a limit responds at once.
 nudge(dx,dy){
  if(this.owner===null)return;
  const p=this.at;
  this.at={x:clamp(p.x+dx),y:clamp(p.y+dy)};
 }
 end(owner=this.owner,immediate=false){
  if(owner===null||owner!==this.owner)return false;
  this.owner=null;this.velocity={x:0,y:0};
  if(immediate)this.at=null;
  return true;
 }
 // Every interruption. Snap only when nothing can hear the jump.
 cancel(immediate=false){
  this.end(this.owner,immediate);this.revert();
  if(immediate){this.at=null;this.settle();}
 }

 // ── Audio graph ──
 // Built once per context on the engine Drift already owns. Flow's reverb,
 // echo, tone filter, feedback and wet returns stay where they are. Drift adds
 // pre-effect sends, a twin echo line for division changes and a bus for Undercurrent.
 attach(){
  const e=this.engine,c=e.ctx;
  if(!c?.createDelay||!e.echo||!e.verb||this.graph?.ctx===c)return;
  const gain=v=>{const g=c.createGain();g.gain.value=v;return g;};
  const highpass=()=>{const f=c.createBiquadFilter();f.type='highpass';f.frequency.value=30;f.Q.value=-3;return f;};
  const verbSend=gain(1),verbLow=highpass(),echoSend=gain(1),echoLow=highpass(),bed=gain(1),bedEcho=gain(1);
  e.filter.disconnect(e.verb);e.echoWet.disconnect(e.verb);
  e.filter.connect(verbSend);e.echoWet.connect(verbSend);verbSend.connect(verbLow);verbLow.connect(e.verb);
  const lines=[{delay:e.echo,tone:e.echoTone,feedback:e.feedback,gate:gain(1),out:gain(1),time:null,closed:-Infinity},
   {delay:c.createDelay(5),tone:c.createBiquadFilter(),feedback:gain(e.feedback.gain.value),gate:gain(0),out:gain(1),time:null,closed:-Infinity}];
  e.filter.disconnect(e.echo);e.echo.disconnect(e.echoWet);
  e.filter.connect(echoSend);echoSend.connect(echoLow);
  const twin=lines[1];
  twin.tone.type='lowpass';twin.tone.frequency.value=e.echoTone.frequency.value;twin.tone.Q.value=e.echoTone.Q.value;
  twin.delay.connect(twin.tone);twin.tone.connect(twin.feedback);twin.feedback.connect(twin.delay);
  for(const line of lines){echoLow.connect(line.gate);line.gate.connect(line.delay);line.delay.connect(line.out);line.out.connect(e.echoWet);}
  bed.connect(e.dry);bed.connect(verbSend);bed.connect(bedEcho);bedEcho.connect(echoSend);
  e.bed=bed;
  this.graph={ctx:c,verbSend,verbLow,echoSend,echoLow,bed,bedEcho};
  this.lines=lines;this.active=0;this.pending=null;this.applied={};
  // Flow glides its single echo line on tempo changes. Drift hands off between two lines instead.
  e.syncDelayTime=()=>this.retime();
  this.retime();this.settle();
 }
 // Tempo and division changes never glide a line that holds sound. New material
 // moves to the idle line at the new time; existing echoes keep the spacing they
 // were played with and dissolve on their own.
 retime(){
  const lines=this.lines,e=this.engine;
  if(!lines||!e.ctx)return;
  const now=e.ctx.currentTime,want=delaySeconds(e.bpm,1,this.settings.division),current=lines[this.active];
  for(const line of lines)if(line.time===null){line.delay.delayTime.setValueAtTime(want,now);line.time=want;}
  const pending=this.pending;
  if(same(current.time,want)){
   if(pending){
    // Back to the time already sounding. Let the idle line ring again.
    this.pending=null;
    if(pending.flushed)this.restore(lines[1-this.active],now);
   }
  }else if(pending?.flushed)pending.time=want; // Keep emptying. The latest choice wins.
  else if(!same(pending?.time,want))this.switch(want,now);
  e.echoTimeValue=lines[this.active].time;
 }
 // If the idle line still rings with other timing, fade it, stop its
 // recirculation and wait one old period for it to empty.
 switch(time,now){
  const idle=this.lines[1-this.active],follow=this.follow?.feedback??this.engine.feedback.gain.value;
  let ready=now;
  if(!same(idle.time,time)&&now<idle.closed+ringTime(idle.time,follow)){
   idle.out.gain.cancelScheduledValues(now);idle.out.gain.setTargetAtTime(0,now,.018);
   idle.feedback.gain.cancelScheduledValues(now);idle.feedback.gain.setTargetAtTime(0,now,.018);
   ready=now+Math.max(.12,idle.time+.06);
  }
  this.pending={time,ready,flushed:ready>now};
  if(ready===now)this.flip();
 }
 restore(line,now){
  line.out.gain.cancelScheduledValues(now);line.out.gain.setTargetAtTime(1,now,.012);
  line.feedback.gain.cancelScheduledValues(now);line.feedback.gain.setTargetAtTime(this.follow?.feedback??.36,now,.02);
 }
 flip(){
  const {time,flushed}=this.pending,e=this.engine,now=e.ctx.currentTime;
  const current=this.lines[this.active],idle=this.lines[1-this.active];
  this.pending=null;
  if(!same(idle.time,time)){
   idle.time=time;
   idle.delay.delayTime.cancelScheduledValues(now);idle.delay.delayTime.setValueAtTime(time,now);
  }
  if(flushed)this.restore(idle,now);
  // A short input crossfade. Each line keeps the echoes it already holds.
  current.gate.gain.cancelScheduledValues(now);current.gate.gain.setTargetAtTime(0,now,.015);
  idle.gate.gain.cancelScheduledValues(now);idle.gate.gain.setTargetAtTime(1,now,.015);
  current.closed=now;this.active=1-this.active;e.echoTimeValue=idle.time;
 }

 // ── Automation ──
 settle(){this.follow=null;}
 // Follow the effective position. Called once per frame.
 tick(dt){
  const goal=this.saved;
  if(this.at&&this.owner===null&&!this.editing){
   // Critically damped: no jolt on departure, no overshoot on arrival.
   const w=1/spring,v=this.velocity,p=this.at,h=Math.min(dt,.05);
   for(const k of ['x','y']){
    const a=-2*w*v[k]-w*w*(p[k]-goal[k]);
    v[k]+=a*h;p[k]=clamp(p[k]+v[k]*h);
   }
   if(Math.abs(p.x-goal.x)+Math.abs(p.y-goal.y)<.0015&&Math.abs(v.x)+Math.abs(v.y)<.01)this.at=null;
  }
  if(this.pending&&this.engine.ctx&&this.engine.ctx.currentTime>=this.pending.ready)this.flip();
  const p=this.position(),target=mix(p.x,p.y,this.draft?.feedback??this.settings.feedback);
  this.target=target;
  const f=this.follow;
  if(!f||!(dt>0))this.follow={...target};
  else{
   for(const key of Object.keys(fall)){
    const tau=target[key]>f[key]?rise[key]:fall[key];
    f[key]+=(target[key]-f[key])*(1-Math.exp(-dt/tau));
   }
   for(const [key,tau] of Object.entries(even))f[key]+=(target[key]-f[key])*(1-Math.exp(-dt/tau));
  }
  this.apply();
 }
 apply(){
  const e=this.engine,f=this.follow,t=this.target;
  // Flow's update() writes these same returns. Keep it in step.
  e.reverb=f.reverb;e.delay=f.delay;
  const g=this.graph;
  if(!g||!e.ctx)return;
  const now=e.ctx.currentTime,last=this.applied;
  const set=(key,param,value,epsilon,tau=.025)=>{
   if(param&&(last[key]===undefined||Math.abs(last[key]-value)>epsilon)){param.setTargetAtTime(value,now,tau);last[key]=value;}
  };
  set('wet',e.wet?.gain,f.reverb*.9,.0005);
  set('echo',e.echoWet?.gain,f.delay*.7,.0005);
  // Sends deliver the current mix to new sound while returns ease.
  set('verbSend',g.verbSend.gain,f.reverb>1e-4?Math.min(1,t.reverb/f.reverb):1,.0005);
  set('echoSend',g.echoSend.gain,f.delay>1e-4?Math.min(1,t.delay/f.delay):1,.0005);
  set('dry',e.dry?.gain,f.dry,.0003);
  set('low',g.verbLow.frequency,f.low,.5);
  set('echoLow',g.echoLow.frequency,f.echoLow,.5);
  set('bed',g.bedEcho.gain,f.bed,.001);
  this.lines.forEach((line,i)=>{
   // A flushing line keeps its recirculation stopped until it flips.
   if(!(this.pending?.flushed&&i!==this.active))set('feedback'+i,line.feedback.gain,f.feedback,.0005);
   set('tone'+i,line.tone.frequency,f.tone,1);
  });
  if(e.setPerformance&&(last.room===undefined||Math.abs(last.room-f.room)>.002)){
   last.room=f.room;e.setPerformance({...e.performance,space:f.room});
  }
 }
 // What the tunnel and pad draw. Levels are the returns actually applied.
 view(){
  const p=this.position(),f=this.follow??mix(p.x,p.y,this.draft?.feedback??this.settings.feedback),s=this.saved;
  return {x:p.x,y:p.y,savedX:s.x,savedY:s.y,swelling:this.owner!==null,editing:this.editing,returning:this.returning,
   echo:f.delay*.7,feedback:f.feedback,reverb:f.reverb,room:f.room,
   spacing:this.lines?this.lines[this.active].time:delaySeconds(this.engine.bpm,1,this.settings.division),beats:this.settings.division};
 }
}
