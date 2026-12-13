import {AmbientAudio,progressions,soundscapes,pitchForPosition} from '../music.js?rev=chaos-86';
import {DEFAULT_MASTER_VOLUME} from '../output.js?rev=levels-38';

export const settingsKey='chromaflow-drift-v1';
export const names={stillwater:'Stillwater',glasshouse:'Glass house',nightgarden:'Night garden',softhorizon:'Soft horizon',breathingroom:'Breathing room',glassorganisms:'Glass organisms',submergedcinema:'Submerged cinema',strangeattractor:'Strange attractor',orbitalrelay:'Orbital relay'};
const bound=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export function normalizeSettings(value){
 const key=value?.soundscape;
 return {soundscape:typeof key==='string'&&Object.hasOwn(names,key)?key:'stillwater',bpm:bound(value?.bpm,40,120,64),volume:bound(value?.volume,0,100,DEFAULT_MASTER_VOLUME)};
}

export class DriftAudio{
 constructor(settings,onChange,engine=new AmbientAudio()){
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
 async contact(x,color,level=.72){
  if(!this.playing)return;
  const {signal}=this.run,voice=soundscapes[this.settings.soundscape].voices[color];
  const ahead=.008,when=this.engine.ctx.currentTime+ahead;
  const pitch=pitchForPosition(this.chord(ahead),bound((x-.04)/.92,0,1,.5),color);
  try{await this.engine.note(voice,pitch,null,{signal,when,levelScale:bound(level,.2,.85,.72)});}
  catch{if(!signal.aborted)this.pause('error');}
 }
}
