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
export function breathe(v,dt,t,chord,calm,held=false){
 const [width,light,warm]=mood(chord);
 const k=1-Math.exp(-dt/1.65),opening=(.5+.5*Math.sin(.054*t-1.4))**4;
 // Reserve the original 3.34-unit sight corridor even in the deepest trough.
 v.x+=k*(1-calm)*(Math.max(-.13,width+(held?.34:0)+.14*Math.sin(.097*t)+.76*opening)-v.x);
 v.y+=k*(1+light+.105*Math.sin(.074*t)+.055*Math.sin(.033*t)-v.y);
 v.z+=k*(warm+.22*Math.sin(.041*t)-v.z);
}
export function speed(t){
 return 1.29+.15*Math.sin(.145*t)+.08*Math.sin(.31*t)+.095*Math.sin(.061*t)-.16*(.5+.5*Math.sin(.054*t-1.4))**6;
}

export function memory(){
 const events=Array.from({length:capacity},()=>({end:-Infinity}));
 const fronts=new Float32Array(capacity*4),colors=new Float32Array(capacity*4);
 let cursor=0;
 function add(hit,note,engine){
  const e=events[cursor++%capacity],{at,curve}=note;
  const duration=curve.at(-1).time,spacing=engine.echoTimeValue??delaySeconds(engine.bpm);
  const tail=Math.max(.55+engine.reverb*1.55,engine.delay?2*spacing+.6:0);
  const {s,angle,voice,id,strength,rare}=hit;
  Object.assign(e,{s,angle,voice,id,strength,rare,at,curve,spacing,duration,end:at+duration+tail,close:at+duration+tail,cut:Infinity,wet:engine.reverb,
   echo:engine.delay*.7,feedback:engine.feedback?.gain.value??.36,amplitude:0});
  return e;
 }
 // Transport stopped the sound. Let its light go with it instead of resurfacing later.
 const hush=.5;
 function interrupt(now){
  for(const e of events)if(e.end>now){e.cut=Math.min(e.cut,now);e.end=Math.min(e.end,now+hush);}
 }
 function clear(){for(const e of events){e.end=-Infinity;e.amplitude=0;}}
 function update(now,calm=0){
  calm=+calm;
  let n=0;
  for(const e of events){
   if(now>=e.end){e.amplitude=0;continue;}
   const age=now-e.at;
   if(age<0){e.amplitude=0;continue;}
   const i=n++*4,level=envelopeLevel(e.curve,age);
   const tail=ease((e.close-now)/(e.close-e.at-e.duration));
   const power=(.22+.78*e.strength)*(e.rare?1.27:1);
   const swell=ease(age/.18)*tail;
   // Give short sample cutoffs a soft optical release.
   const release=ease((e.duration-age)/.35);
   const cut=now>e.cut?ease(1-(now-e.cut)/hush):1;
   e.amplitude=swell*cut*(.81*level*release+.19*e.wet);
   let echo=0;
   for(let j=1;j<=2;j++){
    const a=age-j*e.spacing;
    if(a>0)echo+=e.echo*(j===1?1:e.feedback)*ease(a/.16)*Math.exp(-a*2.3);
   }
   echo*=cut;
   const rgb=hues[e.voice],gain=power*(e.amplitude/(1+.26*age)+echo*tail*.52)*(1+.18*calm);
   fronts[i]=e.angle;fronts[i+1]=e.s;
   // A held camera reads a stationary glow. Light and color carry the envelope instead of travel.
   fronts[i+2]=1.1*calm+(1-calm)*(Math.sqrt(age+.04)*(1.95+.58*e.strength+.14*Math.sin(e.id))-.36);
   fronts[i+3]=power*echo*tail*.52/Math.max(.001,gain);
   colors[i]=gain*rgb[0];colors[i+1]=gain*rgb[1];colors[i+2]=gain*rgb[2];colors[i+3]=e.rare?1:0;
  }
  return n;
 }
 return {fronts,colors,add,update,interrupt,clear,events};
}
