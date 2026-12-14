import {parseChord} from '../music.js?rev=chaos-86';
import {envelopeLevel} from '../visible-sound.js?rev=fluid-feedback-82';
import {delaySeconds} from '../timing.js?rev=gestures-32-echo52';

export const capacity=36;
const hues=[[1,.49,.21],[1,.79,.29],[.17,.91,1],[.69,.48,1]];
const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x);};

// Weightless. Both major sevenths open out, with a warmer resolution on G.
const moods={Dmaj7:[.21,.035,.38],A:[.05,.012,.12],Bm7:[-.09,-.087,-.88],Gmaj7:[.32,.074,.74]};
const neutral=[0,0,0];
export function mood(symbol){
 if(!symbol)return neutral;
 if(!moods[symbol]){
  const notes=parseChord(symbol),root=notes[0],third=notes[1]-root;
  const hue=Math.sin((root-48)*Math.PI/6);
  const warmth=notes[2]-root===6?-.84:third===3?-.48:third===4?.43:.06;
  moods[symbol]=[.07+.14*warmth+.06*(notes.length-3),.075*warmth+.025*hue,warmth+.27*hue];
 }
 return moods[symbol];
}
// calm runs from 0 (full motion) to 1 (reduced). Booleans still work.
// open: the walls breathe outward as the room grows (Phase 6.4 effects).
export function breathe(v,dt,t,chord,calm,held=false,open=0){
 const [width,light,warm]=mood(chord);
 const k=1-Math.exp(-dt/1.65),opening=(.5+.5*Math.sin(.054*t-1.4))**4;
 // Reserve the original 3.34-unit sight corridor even in the deepest trough.
 v.x+=k*(1-calm)*(Math.max(-.13,width+(held?.34:0)+.14*Math.sin(.097*t)+.76*opening+open)-v.x);
 v.y+=k*(1+light+.105*Math.sin(.074*t)+.055*Math.sin(.033*t)-v.y);
 v.z+=k*(warm+.22*Math.sin(.041*t)-v.z);
}
export function speed(t){
 return 1.29+.15*Math.sin(.145*t)+.08*Math.sin(.31*t)+.095*Math.sin(.061*t)-.16*(.5+.5*Math.sin(.054*t-1.4))**6;
}

// Light follows the room actually heard. Pass the live returns (fx) each frame;
// without them an impression keeps the mix captured at its onset.
export function ringCadence(spacing){return Math.max(1,Math.ceil(.35/Math.max(.02,spacing)))*spacing;}
export function memory(){
 const events=Array.from({length:capacity},()=>({end:-Infinity,glow:0,done:true}));
 const fronts=new Float32Array(capacity*4),colors=new Float32Array(capacity*4),echoes=new Float32Array(capacity*4);
 // A finished slot first, then the faintest light. Never the newest.
 function slot(now){
  let pick=null;
  for(const e of events){
   if(e.done||now>=e.end)return e;
   if(!pick||e.glow<pick.glow||e.glow===pick.glow&&e.at<pick.at)pick=e;
  }
  return pick;
 }
 function add(hit,note,engine){
  const {at,curve}=note,e=slot(engine.ctx?.currentTime??at);
  const duration=curve.at(-1).time,spacing=engine.echoTimeValue??delaySeconds(engine.bpm);
  const {s,angle,voice,id,strength,rare}=hit;
  Object.assign(e,{s,angle,voice,id,strength,rare,at,curve,spacing,duration,cut:Infinity,done:false,wet:engine.reverb,
   echo:engine.delay*.7,feedback:engine.feedback?.gain.value??.36,room:0,amplitude:0,glow:1});
  reach(e,{});
  return e;
 }
 // How long a note's light lingers: its reverb, and its echoes while audible.
 function reach(e,fx){
  if(e.cut<Infinity)return;
  const wet=fx.reverb??e.wet,echo=fx.echo??e.echo,fb=Math.min(.95,fx.feedback??e.feedback),room=fx.room??e.room;
  e.close=e.at+e.duration+.55+wet*1.55+room*2.4;
  const repeats=echo>.004?Math.min(24,1+Math.floor(Math.log(.02/echo)/Math.log(Math.max(.05,fb)))):0;
  e.end=Math.max(e.close,repeats?e.at+e.spacing*repeats+1.2:0);
 }
 // Transport stopped the sound. Let its light go with it instead of resurfacing later.
 const hush=.5;
 function interrupt(now){
  for(const e of events)if(e.end>now){e.cut=Math.min(e.cut,now);e.end=Math.min(e.end,now+hush);}
 }
 function clear(){for(const e of events){e.end=-Infinity;e.amplitude=0;e.glow=0;e.done=true;}}
 const state={energy:0};
 function update(now,calm=0,fx={}){
  calm=+calm;
  let n=0,energy=0;
  for(const e of events){
   // A finished impression stays finished, even if the room later grows.
   if(e.done)continue;
   reach(e,fx);
   if(now>=e.end){e.done=true;e.amplitude=e.glow=0;continue;}
   const age=now-e.at;
   if(age<0){e.amplitude=0;continue;}
   const i=n++*4,level=envelopeLevel(e.curve,age),wet=fx.reverb??e.wet;
   const tail=ease((e.close-now)/(e.close-e.at-e.duration));
   const power=(.22+.78*e.strength)*(e.rare?1.27:1);
   const swell=ease(age/.18)*tail;
   // Give short sample cutoffs a soft optical release.
   const release=ease((e.duration-age)/.35);
   const cut=now>e.cut?ease(1-(now-e.cut)/hush):1;
   e.amplitude=swell*cut*(.81*level*release+.19*wet);
   const scale=power*(1+.18*calm),gain=scale*e.amplitude/(1+.26*age);
   const spread=1.95+.58*e.strength+.14*Math.sin(e.id),still=1.1*calm;
   // A held camera reads a stationary glow. Light and color carry the envelope instead of travel.
   fronts[i]=e.angle;fronts[i+1]=e.s;fronts[i+2]=still+(1-calm)*(Math.sqrt(age+.04)*spread-.36);fronts[i+3]=gain;
   // Each repeat leaves the note's origin as its own ring, at the line's spacing. Very
   // short divisions draw every few repeats, so the wall never strobes.
   const echo=fx.echo??e.echo,fb=Math.min(.95,fx.feedback??e.feedback);
   const cadence=ringCadence(e.spacing),group=Math.round(cadence/e.spacing),latest=Math.floor(age/cadence);
   const decay=Math.max(1.25,2.6/cadence);
   let glow=gain;
   for(let r=0;r<2;r++){
    const k=latest-r,a=age-k*cadence;
    let g=0,w=0;
    if(k>=1){
     g=scale*.58*echo*fb**((k-1)*group)*ease(a/.12)*Math.exp(-a*decay)*cut;
     w=still+(1-calm)*(Math.sqrt(a+.04)*spread*.92-.36);
    }
    echoes[i+2*r]=w;echoes[i+2*r+1]=g;glow+=g;
   }
   e.glow=glow;energy+=power*e.amplitude*cut;
   const rgb=hues[e.voice];
   colors[i]=rgb[0];colors[i+1]=rgb[1];colors[i+2]=rgb[2];colors[i+3]=e.rare?1:0;
  }
  state.energy=energy;
  return n;
 }
 return {fronts,colors,echoes,add,update,interrupt,clear,events,state};
}
