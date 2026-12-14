import {sequence,symbols} from './progressions.js?rev=drift-124';
import {Undercurrent} from './undercurrent.js?rev=drift-124';
import {ChordVoices} from './voices.js?rev=drift-124';

const nextBeat=beat=>Math.floor(beat)+1;
const length=4;

// Time is always the transport's continuous beat. Only tick commits changes.
// Projection lets a mote look past the next frame without moving the chamber early.
export class Harmony{
 constructor(audio){
  this.bed=new Undercurrent(audio.engine);
  this.audio=audio;this.chords=symbols(audio.settings);this.slot=0;this.until=length;this.held=false;
  this.voices=new ChordVoices(audio.engine,error=>{
   if(audio.playing){audio.notice=error.message;audio.pause('error');}
  });
 }
 get auto(){return this.audio.settings.auto;}
 get now(){return this.audio.engine.ctx.currentTime;}
 symbol(beat){
  const q=this.pending;
  return (q&&beat>=q.beat?q.chords:this.chords)[this.index(beat)];
 }
 outlook(){
  const q=this.pending;
  if(q)return {next:q.chords[q.slot],amount:1,held:false};
  const ahead=this.auto&&!this.held?Math.max(0,1-(this.until-this.audio.position())/1.6):0;
  return {next:this.chords[(this.slot+1)%4],amount:ahead,held:this.held};
 }
 index(beat){
  const q=this.pending;
  if(q&&beat>=q.beat)return q.slot;
  if(!this.auto||this.held||beat<this.until)return this.slot;
  return (this.slot+1+Math.floor((beat-this.until)/length))%this.chords.length;
 }
 tick(){
  const beat=this.audio.position(),q=this.pending,now=this.now;
  if(q){
   const seconds=(q.beat-beat)*60/this.audio.settings.bpm;
   if(!q.group&&seconds<.06){
    this.clearWake();
    q.group=this.voices.prepare(q.chords[q.slot],this.audio.settings.soundscape,q.register,now+Math.max(.006,seconds));
   }else if(!q.group&&this.wake==null){
    // Wake inside the lookahead even on a slow display. Only the audio clock
    // decides when a queued choice becomes current.
    this.wake=this.audio.timer.setTimeout(()=>{this.wake=null;if(this.audio.playing)this.tick();},(seconds-.045)*1000);
   }
   if(beat>=q.beat){
    if(q.sequence){
     this.chords=q.chords;
     Object.assign(this.audio.settings,q.sequence);
     this.audio.onSequence?.();
    }
    this.pending=null;this.slot=q.slot;this.until=q.beat+length;
    this.held=q.held;this.register=q.register;
    this.voices.play(q.group,q.held);
   }
  }
  if(this.auto&&!this.held&&beat>=this.until){
   this.slot=this.index(beat);this.until+=length*(1+Math.floor((beat-this.until)/length));
  }
  this.voices.sustain(now);
  this.bed.update(this.chords[this.slot],this.audio.settings,this.held);
 }
 clearWake(){
  if(this.wake!=null)this.audio.timer.clearTimeout(this.wake);
  this.wake=null;
 }
 reschedule(){
  this.clearWake();
  if(this.pending){this.voices.discard(this.pending.group);this.pending.group=null;}
 }
 choose(value,slot=0){
  this.press(slot,0,sequence(value));
 }
 press(slot,register=0,choice=null){
  if(!this.audio.playing)return;
  this.tick();this.release(false,.21);this.reschedule();
  const beat=this.audio.position();
  this.pending={slot,register,sequence:choice,chords:choice?symbols(choice):this.chords,held:!choice,beat:this.audio.settings.timing==='free'?beat:nextBeat(beat)};
  this.tick();
 }
 bend(register){
  if(this.pending){
   if(register!==this.pending.register){this.reschedule();this.pending.register=register;this.tick();}
  }else if(this.held&&register!==this.register){
   this.register=register;
   this.voices.play(this.voices.prepare(this.chords[this.slot],this.audio.settings.soundscape,register,this.now+.006,true),true);
  }
 }
 release(cancel=false,tail){
  if(this.pending){
   if(cancel){this.reschedule();this.pending=null;}
   else this.pending.held=false;
  }
  if(!this.held)return;
  this.held=false;this.voices.release(tail);
  const beat=this.audio.position();
  if(beat>=this.until)this.until=nextBeat(beat);
 }
}
