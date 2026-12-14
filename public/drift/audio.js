import {AmbientAudio,soundscapes,parseChord,pitchForPosition} from '../music.js?rev=chaos-86';
import {normalizeSettings,names,settingsKey} from './settings.js?rev=drift-124';

import {Harmony} from './harmony.js?rev=drift-124';
import {Space,home} from './effects.js?rev=drift-124';

export {normalizeSettings,names,settingsKey};
const bound=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
// Let the master settle (time constant 80 ms) before WebAudioFont silences queued envelopes.
export const release=.6;

// Preserve small signals exactly. Round the loudest stereo peaks on this
// instance's existing output guard, leaving room for reconstruction/encoding.
function driftGuard(){
 const size=4097;
 return Float32Array.from({length:size},(_,i)=>{
  const x=2*i/(size-1)-1,magnitude=Math.abs(x);
  return magnitude<=.55?x:Math.sign(x)*(.55+.16*Math.tanh((magnitude-.55)/.16));
 });
}

// Open the third above the fifth or seventh, keeping the root in the middle register.
export function voicing(chord){
 const tones=parseChord(chord);
 return [tones[0],tones.at(-1),tones[1]+12];
}

// States: idle → loading → playing ⇄ paused (the listener) or suspended (the page or the system).
// Only suspended may resume without a new gesture. Musical time stays in beats while either holds.
export class DriftAudio{
 constructor(settings,onChange,engine=new AmbientAudio(),timer=globalThis){
  // Opt into WebAudioFont visual curves. Read them from the matching returned envelope.
  engine.onVisualNote??=()=>{};
  this.engine=engine;this.settings=normalizeSettings(settings);this.onChange=onChange;this.timer=timer;
  this.harmony=new Harmony(this);this.space=new Space(this);
  this.state='idle';this.beats=0;this.choice=0;this.target=null;this.failed=null;this.notice='';
 }
 setState(state){this.state=state;this.onChange(state);}
 notify(){this.onChange(this.state);}
 get playing(){return this.state==='playing';}
 get active(){return this.playing||this.state==='loading';}
 position(){return this.beats+(this.playing?(this.engine.ctx.currentTime-this.origin)*this.settings.bpm/60:0);}
 chord(ahead=0){const h=this.harmony;return h.symbol(this.position()+ahead*this.settings.bpm/60);}
 // Fade the master, then clear the queue. Never cut ringing envelopes at full level.
 quiet(suspend){
  const engine=this.engine;
  this.timer.clearTimeout(this.fade);
  if(!engine.ctx){engine.setPlaying(false);return;}
  engine.playing=false;engine.update();
  this.fade=this.timer.setTimeout(()=>{
   this.fade=null;
   if(this.active)return;
   engine.setPlaying(false);
   if(suspend&&this.state==='suspended')engine.ctx?.suspend?.().catch(()=>{});
  },release*1000);
 }
 pause(state='paused'){
  if(this.playing){this.harmony.release(true);this.harmony.bed.silence();this.beats=this.position();}
  this.space.cancel(true);
  this.run?.abort();this.quiet(state==='suspended');this.setState(state);
 }
 // Hidden pages and interrupted contexts. A deliberate pause is never overridden.
 suspend(){if(this.active)this.pause('suspended');}
 resume(){if(this.state==='suspended')return this.start({auto:true});}
 configure(value){
  if(this.playing)this.harmony.tick();
  const next=normalizeSettings({...this.settings,...value}),engine=this.engine;
  if(this.playing){
   if(next.bpm!==this.settings.bpm)this.harmony.reschedule();
   this.beats=this.position();this.origin=engine.ctx.currentTime;
  }
  if(next.auto&&!this.settings.auto)this.harmony.until=this.beats+4;
  const key=next.soundscape;
  next.soundscape=this.settings.soundscape;this.settings=next;
  engine.bpm=next.bpm;engine.volume=next.volume/100;engine.update();
  if(value&&'soundscape' in value&&key!==(this.target??this.settings.soundscape))return this.select(key);
 }
 // Keep the current voices playable until every replacement sample is ready.
 async select(key){
  if(!Object.hasOwn(names,key))return;
  const token=++this.choice;this.failed=null;
  if(key===this.settings.soundscape){this.target=null;return this.notify();}
  if(!this.engine.ctx||this.state==='loading'){
   this.target=null;this.settings={...this.settings,soundscape:key};
   if(this.state!=='loading')return this.notify();
   this.run?.abort();this.state='idle';return this.start();
  }
  this.target=key;this.notify();
  try{await Promise.all(soundscapes[key].voices.map(voice=>this.engine.load(voice)));}
  catch(error){
   if(token!==this.choice)return;
   this.target=null;this.failed={key,message:`${names[key]} could not load.`};
   return this.notify();
  }
  if(token!==this.choice)return;
  this.target=null;this.commit(key);
 }
 retry(){if(this.failed)return this.select(this.failed.key);}
 commit(key){
  const preset=soundscapes[key],engine=this.engine;
  this.harmony.reschedule();
  this.settings={...this.settings,soundscape:key};
  // Adopt the new set's intended mix. A swell in progress returns to it on release.
  this.space.set(home(key),true);
  if(!this.space.graph){engine.reverb=preset.reverb/100;engine.delay=preset.delay/100;}
  engine.update();
  this.notify();
 }
 async start({auto=false}={}){
  if(this.active)return;
  const audio=this.engine,run=this.run=new AbortController(),preset=soundscapes[this.settings.soundscape];
  this.timer.clearTimeout(this.fade);this.notice='';
  this.setState('loading');
  try{
   // A second gesture during startup must share the unfinished graph.
   this.initializing??=audio.initialize({autoplay:auto}).finally(()=>{this.initializing=null;});
   await this.initializing;
   if(run.signal.aborted)return;
   this.watch();
   await Promise.all(preset.voices.map(key=>audio.load(key)));
   if(run.signal.aborted)return;
   Object.assign(audio,{bpm:this.settings.bpm,volume:this.settings.volume/100});
   // The saved mix, heard from the first note. No glide from Flow's defaults.
   this.space.attach();this.space.settle();this.space.tick(0);
   audio.setPlaying(true);this.origin=audio.ctx.currentTime;this.setState('playing');
  }catch(error){
   if(run.signal.aborted)return;
   // Browsers may refuse to restart sound without a fresh gesture. Wait for one.
   if(auto){this.notice='Press Resume to keep listening.';return this.pause('paused');}
   this.notice=error?.message||'Sound could not load.';this.pause('error');
  }
 }
 watch(){
  const ctx=this.engine.ctx;
  if(!ctx?.addEventListener||this.watched===ctx)return;
  this.watched=ctx;
  if(this.engine.output?.guard)this.engine.output.guard.curve=driftGuard();
  ctx.addEventListener('statechange',()=>{if(this.playing&&ctx.state!=='running')this.pause('suspended');});
 }
 async contact(x,color,level=.72,hit,emit){
  if(!this.playing)return;
  // Leave room for a hand, a prepared strike and its release. Never start
  // just part of a rare encounter when the shared sample pool is busy.
  if(this.harmony.voices.active()+(hit?.rare?3:1)>40)return;
  const {signal}=this.run,voice=soundscapes[this.settings.soundscape].voices[color];
  const ahead=.008,when=this.engine.ctx.currentTime+ahead;
  const chord=this.chord(ahead),gain=bound(level,.2,.85,.72);
  try{
   let envelope;
   if(hit?.rare){
    const pitches=voicing(chord);
    const noteEnvelope=[{duration:0,volume:0},{duration:.48,volume:1},{duration:2.25,volume:.64},{duration:1.85,volume:0}];
    // The engine floors levelScale at .1. Carry the rest of a graze in velocity.
    const share=gain/pitches.length,levelScale=Math.max(.1,share);
    const expression={velocity:share/levelScale};
    const voices=await Promise.all(pitches.map(pitch=>this.engine.note(voice,pitch,expression,{signal,when,noteEnvelope,levelScale})));
    envelope=voices.find(v=>v?.visualCurve);
   }else{
    const pitch=pitchForPosition(chord,bound((x-.04)/.92,0,1,.5),color);
    envelope=await this.engine.note(voice,pitch,null,{signal,when,levelScale:gain});
   }
   if(envelope?.visualCurve&&!signal.aborted)emit?.({at:envelope.when,curve:envelope.visualCurve});
  }
  catch(error){if(!signal.aborted){this.notice=error?.message||'Sound could not load.';this.pause('error');}}
 }
 destroy(){
  this.harmony.release(true);this.harmony.bed.silence();this.choice++;this.run?.abort();this.timer.clearTimeout(this.fade);
  if(this.engine.ctx){this.engine.setPlaying(false);this.engine.ctx.close?.().catch(()=>{});this.engine.ctx=null;}
  this.state='idle';
 }
}
