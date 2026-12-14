import {parseChord} from '../music.js?rev=chaos-86';

// Relative partials above the fundamental, inner level, swell time constant,
// stereo spread and register offset. A soft continuous foil to each attack.
export const colors={
 stillwater:       [[.39,.18,.07,.04,.018],.058,.40,.38,0], // brushed strings
 glasshouse:       [[.16,.31,.04,.09],     .051,.53,.49,-2], // hollow wood
 nightgarden:      [[.53,.11,.10,.025],    .061,.46,.43,1], // mellow brass
 softhorizon:      [[.14,.08,.045,.023],   .049,.56,.51,2], // flute
 breathingroom:    [[.38,.28,.12,.06,.03], .058,.42,.32,-2], // viola
 glassorganisms:   [[.32,.07,.17,.02,.06], .050,.48,.48,-1], // muted reed
 submergedcinema:  [[.29,.13,.05,.08,.05], .053,.57,.55,3], // high choir
 strangeattractor: [[.12,.37,.03,.13,.03], .046,.37,.46,0], // soft clarinet
 orbitalrelay:     [[.46,.06,.05,.02],     .049,.49,.35,-1] // rounded organ
};

// One quiet foundation, then one voice per pitch class. Search only on changes.
// Match by absolute pitch, independent of the order of parts in an inversion.
export function leading(symbol,previous=[],offset=0){
 const tones=parseChord(symbol),bass=38+(tones[0]-38)%12;
 const targets={3:[55,62,68],4:[54,59,64,70],5:[53,58,63,68,73]}[tones.length];
 let cost=Infinity,best;
 function visit(i,notes){
  if(i<tones.length){
   for(let n=48+tones[i]%12;n<=77;n+=12)if(n>=Math.max(50,bass+7))visit(i+1,[...notes,n]);
   return;
  }
  notes.sort((a,b)=>a-b);
  let score=0;
  notes.forEach((n,j)=>{
   const gap=n-notes[j-1];
   score+=(n-targets[j]-offset)**2+(gap<(n<61?4:2)?80:0)+(gap>11?18:0);
   if(previous.includes(n))score-=58;
   else if(previous.length)score+=.65*Math.min(...previous.map(p=>(p-n)**2));
  });
  if(score<cost){cost=score;best=notes;}
 }
 visit(0,[]);
 return [bass,...best];
}

// Live parts and outgoing tails share a hard cap. No timers, sample restarts or
// independent sequencer. The two slightly separated partial banks beat slowly.
export class Undercurrent{
 constructor(engine){
  this.engine=engine;this.live=new Map();this.tails=new Set();
 }
 start(n,i,now){
  const c=this.engine.ctx,[,,rise]=colors[this.scene];
  const gain=c.createGain(),pan=c.createStereoPanner();
  pan.pan.value=0;
  gain.gain.value=0;gain.connect(pan);pan.connect(this.engine.bed??this.engine.bus);
  const wave=i?this.wave:this.low;
  // An unequal pair keeps the fundamental present even at the deepest beat.
  const shimmer=i?c.createGain():null;
  if(shimmer){shimmer.gain.value=.39;shimmer.connect(gain);}
  const sources=(i?[0,n%2?1:-1]:[0]).map(side=>{
   const o=c.createOscillator();
   o.setPeriodicWave(wave);
   o.frequency.value=440*2**((n-69)/12);
   o.detune.value=side*(2.2+.46*(n%6));
   o.connect(side?shimmer:gain);o.start(now);return o;
  });
  const part={sources,gain,pan,born:now,rise:rise+i*.025};
  sources[0].onended=()=>{
   for(const o of sources)o.disconnect();
   shimmer?.disconnect();gain.disconnect();pan.disconnect();this.tails.delete(part);
  };
  this.live.set(n,part);
 }
 fade(part,now,time){
  const param=part.gain.gain;
  param.cancelScheduledValues(now);param.setTargetAtTime(0,now,time);
  part.end=now+time*7;
  for(const o of part.sources)o.stop(part.end);
  this.tails.add(part);
 }
 silence(){
  if(!this.engine.ctx)return;
  const now=this.engine.ctx.currentTime;
  for(const part of this.live.values())this.fade(part,now,.065);
  for(const part of this.tails)if(part.end>now+.46)this.fade(part,now,.065);
  this.live.clear();this.symbol=null;this.notes=null;
 }
 update(symbol,{soundscape,undercurrent},held){
  if(!undercurrent){if(this.live.size)this.silence();return;}
  const c=this.engine.ctx,now=c.currentTime,swap=this.scene!==soundscape;
  const changed=swap||symbol!==this.symbol;
  if(changed){
   this.symbol=symbol;this.scene=soundscape;
   const [partials,,,,offset]=colors[soundscape];
   this.notes=leading(symbol,this.notes?.slice(1),offset);
   if(swap){
    const wave=amps=>c.createPeriodicWave(new Float32Array(amps.length+2),new Float32Array([0,1,...amps]));
    this.wave=wave(partials);this.low=wave([.24,.075]);
   }
   for(const [n,part] of this.live)if(swap||!this.notes.includes(n)){
    this.live.delete(n);this.fade(part,now,swap?.44:.32);
   }
   // Give the last harmony room, shorten earlier trails during fast playing.
   for(const part of [...this.tails].slice(0,-6))if(part.end>now+.15)this.fade(part,now,.021);
  }
  const level=(undercurrent/100)**1.25*(held?.78:1);
  if(!changed&&this.level===level&&now<this.next)return;
  this.level=level;this.next=now+.24;
  this.notes.forEach((n,i)=>{
   if(!this.live.has(n)){
    if(this.live.size+this.tails.size>=18){this.next=now;return;}
    this.start(n,i,now);
   }
   const part=this.live.get(n);
   const [,volume,,width]=colors[this.scene],count=this.notes.length;
   if(changed||now===part.born){
    part.pan.pan.setTargetAtTime(i?width*(2*(i-1)/(count-2)-1):0,now,.38);
    part.strength=volume*(i?.64*2**((61-n)/38):.75)*Math.sqrt(5/count);
   }
   const breath=1+.105*Math.sin(now*(.21+.013*(n%9))+n*2.1);
   const param=part.gain.gain;
   param.setTargetAtTime(level*part.strength*breath,now,now-part.born<1?part.rise:.19);
  });
 }
}
