import {envelopeLevel} from '../visible-sound.js?rev=fluid-feedback-82';
import {delaySeconds} from '../timing.js?rev=gestures-32-echo52';

export const capacity=36;
const hues=[[1,.49,.21],[1,.79,.29],[.17,.91,1],[.69,.48,1]];
const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x);};

// Weightless. Both major sevenths open out, with a warmer resolution on G.
const moods={Dmaj7:[.21,.035,.38],A:[.05,.012,.12],Bm7:[-.09,-.087,-.88],Gmaj7:[.32,.074,.74]};
const neutral=[0,0,0];
export function breathe(v,dt,t,chord,reduced){
 const [width,light,warm]=moods[chord]??neutral;
 const k=1-Math.exp(-dt/1.65),opening=(.5+.5*Math.sin(.054*t-1.4))**4;
 // Reserve the original 3.34-unit sight corridor even in the deepest trough.
 if(!reduced)v.x+=k*(Math.max(-.13,width+.14*Math.sin(.097*t)+.76*opening)-v.x);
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
  Object.assign(e,{s,angle,voice,id,strength,rare,at,curve,spacing,duration,end:at+duration+tail,wet:engine.reverb,
   echo:engine.delay*.7,feedback:engine.feedback?.gain.value??.36,amplitude:0});
  return e;
 }
 function update(now,reduced){
  let n=0;
  for(const e of events){
   if(now>=e.end){e.amplitude=0;continue;}
   const age=now-e.at;
   if(age<0){e.amplitude=0;continue;}
   const i=n++*4,level=envelopeLevel(e.curve,age);
   const tail=ease((e.end-now)/(e.end-e.at-e.duration));
   const power=(.22+.78*e.strength)*(e.rare?1.27:1);
   const swell=ease(age/.18)*tail;
   // Give short sample cutoffs a soft optical release.
   const release=ease((e.duration-age)/.35);
   e.amplitude=swell*(.81*level*release+.19*e.wet);
   let echo=0;
   for(let j=1;j<=2;j++){
    const a=age-j*e.spacing;
    if(a>0)echo+=e.echo*(j===1?1:e.feedback)*ease(a/.16)*Math.exp(-a*2.3);
   }
   const rgb=hues[e.voice],gain=power*(e.amplitude/(1+.26*age)+echo*tail*.52);
   fronts[i]=e.angle;fronts[i+1]=e.s;
   fronts[i+2]=reduced?1.1:Math.sqrt(age+.04)*(1.95+.58*e.strength+.14*Math.sin(e.id))-.36;
   fronts[i+3]=power*echo*tail*.52/Math.max(.001,gain);
   colors[i]=gain*rgb[0];colors[i+1]=gain*rgb[1];colors[i+2]=gain*rgb[2];colors[i+3]=e.rare?1:0;
  }
  return n;
 }
 return {fronts,colors,add,update};
}
