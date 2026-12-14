import {OUTPUT_MAKEUP} from '../output.js?rev=levels-38';
import {parseChord} from '../music.js?rev=chaos-86';

// Already loaded with each scene. Keep the most percussive and spectral colors for the motes.
// Voice, level per inner part, attack in seconds.
export const palettes={
 stillwater:['piano',.34,.022],glasshouse:['vibes',.29,.045],nightgarden:['rhodes',.215,.032],
 softhorizon:['pad',.28,.115],breathingroom:['oohs',.47,.14],glassorganisms:['bowedpad',.70,.11],
 submergedcinema:['choirpad',.39,.14],strangeattractor:['synthstrings',.15,.115],orbitalrelay:['oohs',.37,.125]
};

// Search inversions and octave placements together. Keep a separate root under the
// moving voices. Penalize crowded low intervals and reward stationary common tones.
export function arrange(symbol,register=0,previous=[]){
 const tones=parseChord(symbol),bass=tones[0]-12;
 const targets=[ [51,56,60,64],[54,60,65,70],[57,64,71,78] ][register+1];
 const parts=tones.length===3?[...tones,tones[0]]:tones;
 let best,score=Infinity;
 function visit(i,notes){
  if(i<parts.length){
   for(let n=parts[i]%12+48;n<=81;n+=12){
    if(n>=bass+7&&!notes.includes(n))visit(i+1,[...notes,n]);
   }
   return;
  }
  notes.sort((a,b)=>a-b);
  let cost=0;
  notes.forEach((n,j)=>{
   const target=targets[j]??targets.at(-1)+4;
   const gap=n-notes[j-1];
   cost+=(n-target)**2+(gap<(n<59?4:2)?32:0);
   if(previous[j]!=null)cost+=.55*(n-previous[j])**2-(previous.includes(n)?8:0);
  });
  if(cost<score){best=notes;score=cost;}
 }
 visit(0,[]);
 return [bass,...best];
}

// Each strike owns only its own sources, even after WebAudioFont reuses an envelope.
export class ChordVoices{
 constructor(engine,fail){this.engine=engine;this.fail=fail;this.tails=[];}
 active(){
  const {ctx,player}=this.engine;
  let count=0;
  for(const e of player?.envelopes??[])if(e.when+e.duration>ctx.currentTime)count++;
  return count;
 }
 prepare(symbol,scene,register,when,soft=false){
  const pressure=this.active();
  if(pressure>=46){
   // Drop the oldest releases before the shared engine has to steal a note.
   for(const group of this.tails.splice(0,Math.max(0,this.tails.length-1))){
    for(const part of group.parts)this.trim(part,this.engine.ctx.currentTime);
   }
  }
  const pitches=arrange(symbol,register,register===this.previousRegister?this.previous:[]);
  const [key,level,attack]=palettes[scene],rise=soft?.19:attack;
  const group={pitches,register,parts:[],when,scene,run:new AbortController()};
  pitches.forEach((pitch,i)=>{
   const at=when+[0,.014,.033,.049,.072,.09][i];
   const weight=i===0?.59-register*.14:i===pitches.length-1?.87:1;
   const scale=(pressure>=36?.76:1)*level*weight*(1-.11*register);
   this.start(group,key,pitch,at,rise,scale,i?(i-2.5)*.095:0,4700+register*1400);
  });
  return group;
 }
 start(group,key,pitch,at,rise,scale,pan,cutoff){
   const expression={pan,cutoff,velocity:Math.min(1,scale/.1)};
   const noteEnvelope=[{duration:0,volume:0},{duration:rise,volume:1},{duration:.86,volume:.58},{duration:7,volume:.58}];
   const options={when:at,signal:group.run.signal,noteEnvelope,levelScale:Math.max(.1,scale)};
   Promise.resolve(this.engine.note(key,pitch,expression,options)).then(env=>{
    const source=env?.audioBufferSourceNode;
    if(!source||group.run.signal.aborted)return;
    // These FluidR3 zones loop. Keep the plateau and extend the stop in bounded steps.
    env.gain.cancelScheduledValues(env.when+rise+1);
    const part={env,source,peak:env.when+rise};
    group.parts.push(part);
    if(group.end)this.fade(part,...group.end);
   }).catch(error=>{if(!group.run.signal.aborted)this.fail(error);});
 }
 discard(group){
  if(!group)return;
  group.run.abort();
  for(const {env,source} of group.parts)if(env.audioBufferSourceNode===source)env.duration=0;
 }
 fade({env,source,peak},now,time){
  if(env.audioBufferSourceNode!==source)return;
  const at=Math.max(now,Math.min(peak+.035,env.when+.24)),stop=at+time*6;
  // Don't cancel the attack on a fast tap. Preserve the instantaneous gain mid-decay.
  if(env.gain.cancelAndHoldAtTime)env.gain.cancelAndHoldAtTime(at);
  else{
   const value=env.gain.value;
   env.gain.cancelScheduledValues(at);
   if(at===now)env.gain.setValueAtTime(value,at);
  }
  env.gain.setTargetAtTime(.00001,at,time);
  source.stop(stop);env.duration=stop-env.when;
 }
 trim({env,source},now){
  if(env.audioBufferSourceNode!==source||env.when+env.duration<now+.06)return;
  if(env.when>now){source.stop(now);env.duration=0;return;}
  if(env.gain.cancelAndHoldAtTime)env.gain.cancelAndHoldAtTime(now);
  else env.gain.cancelScheduledValues(now);
  env.gain.setTargetAtTime(.00001,now,.009);
  source.stop(now+.055);env.duration=now+.055-env.when;
 }
 release(time=.36){
  if(!this.live)return;
  const now=this.engine.ctx.currentTime,group=this.live;
  this.live=null;group.end=[now,time];
  for(const part of group.parts)this.fade(part,now,time);
  this.tails.push(group);
  if(this.tails.length>3){
   const oldest=this.tails.shift();
   for(const part of oldest.parts)this.trim(part,now);
  }
 }
 play(group,held){
  this.release(.21);this.live=group;this.previous=group.pitches.slice(1);this.previousRegister=group.register;
  if(!held)this.release();
 }
 sustain(now){
  // Reserve output headroom before overlapping attacks reach the final guard.
  // Leave normal playback at Flow's fixed gain, recover slowly after a burst.
  const makeup=this.engine.output?.makeup.gain;
  if(makeup){
   const load=this.active(),target=load>=28?.52:load>=17?.76:1;
   if(target!==this.headroom){
    makeup.setTargetAtTime(OUTPUT_MAKEUP*target,now,target<(this.headroom??1)?.018:.75);
    this.headroom=target;
   }
  }
  if(!this.live)return;
  // The piano loop alone is nearly silent after its hammer fades. Let two
  // middle voices blossom under longer holds, leaving short taps entirely piano.
  const group=this.live;
  if(group.scene==='stillwater'&&!group.bloom&&now-group.when>.24){
   group.bloom=true;
   this.start(group,'strings',group.pitches[2],now+.008,.65,.16,-.15,3100);
   this.start(group,'strings',group.pitches[3],now+.03,.72,.14,.15,3100);
  }
  for(const {env,source} of group.parts){
   if(env.audioBufferSourceNode===source&&env.when+env.duration<now+3){
    source.stop(now+9);env.duration=now+9-env.when;
   }
  }
 }
}
