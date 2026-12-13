import {AmbientAudio,progressions,soundscapes,parseChord,pitchForPosition} from '../music.js?rev=chaos-86';
import {DEFAULT_MASTER_VOLUME} from '../output.js?rev=levels-38';

export const settingsKey='chromaflow-drift-v1';
export const names={stillwater:'Stillwater',glasshouse:'Glass house',nightgarden:'Night garden',softhorizon:'Soft horizon',breathingroom:'Breathing room',glassorganisms:'Glass organisms',submergedcinema:'Submerged cinema',strangeattractor:'Strange attractor',orbitalrelay:'Orbital relay'};
const bound=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export function normalizeSettings(value){
 const key=value?.soundscape;
 return {soundscape:typeof key==='string'&&Object.hasOwn(names,key)?key:'stillwater',bpm:bound(value?.bpm,40,120,64),volume:bound(value?.volume,0,100,DEFAULT_MASTER_VOLUME)};
}

// Open the third above the fifth or seventh, keeping the root in the middle register.
export function voicing(chord){
 const tones=parseChord(chord);
 return [tones[0],tones.at(-1),tones[1]+12];
}

export class DriftAudio{
 constructor(settings,onChange,engine=new AmbientAudio()){
  // Opt into WebAudioFont visual curves. Read them from the matching returned envelope.
  engine.onVisualNote??=()=>{};
  this.engine=engine;this.settings=normalizeSettings(settings);this.onChange=onChange;
  this.state='idle';this.beats=0;
 }
 setState(state){this.state=state;this.onChange(state);}
 get playing(){return this.state==='playing';}
 get active(){return this.playing||this.state==='loading';}
 position(){return this.beats+(this.playing?(this.engine.ctx.currentTime-this.origin)*this.settings.bpm/60:0);}
 chord(ahead=0){const chords=progressions.weightless;return chords[Math.floor((this.position()+ahead*this.settings.bpm/60)/4)%chords.length];}
 pause(state='paused'){
  this.beats=this.position();this.run?.abort();this.engine.setPlaying(false);this.setState(state);
 }
 configure(value){
  const next=normalizeSettings(value),swap=this.active&&next.soundscape!==this.settings.soundscape;
  if(swap)this.pause();
  if(this.playing){this.beats=this.position();this.origin=this.engine.ctx.currentTime;}
  this.settings=next;
  this.engine.bpm=next.bpm;this.engine.volume=next.volume/100;this.engine.update();
  if(swap)return this.start();
 }
 async start(){
  if(this.active)return;
  const audio=this.engine,run=this.run=new AbortController(),preset=soundscapes[this.settings.soundscape];
  this.setState('loading');
  try{
   // A second gesture during startup must share the unfinished graph.
   this.initializing??=audio.initialize().finally(()=>{this.initializing=null;});
   await this.initializing;
   if(run.signal.aborted)return;
   await Promise.all(preset.voices.map(key=>audio.load(key)));
   if(run.signal.aborted)return;
   Object.assign(audio,{bpm:this.settings.bpm,volume:this.settings.volume/100,reverb:preset.reverb/100,delay:preset.delay/100});
   audio.setPlaying(true);this.origin=audio.ctx.currentTime;this.setState('playing');
  }catch{if(!run.signal.aborted)this.pause('error');}
 }
 async contact(x,color,level=.72,hit,emit){
  if(!this.playing)return;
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
  catch{if(!signal.aborted)this.pause('error');}
 }
}
