import {mockUndercurrent} from './drift-dom.mjs';
import assert from 'node:assert/strict';
import {DriftAudio,normalizeSettings,release} from '../public/drift/audio.js';
import {soundscapes,pitchForPosition} from '../public/music.js';
import {home} from '../public/drift/effects.js';
const notes=[],loads=[],ctx={addEventListener(){},currentTime:100,state:'running',suspended:0,async suspend(){this.suspended++;},async resume(){}};
let unblock,pendingTimer=null;
const timer={setTimeout(fn,ms){pendingTimer={fn,ms};return pendingTimer;},clearTimeout(t){if(t===pendingTimer)pendingTimer=null;}};
const flush=()=>{const t=pendingTimer;pendingTimer=null;t?.fn();};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const engine={ctx,cancels:0,initialize:async()=>{},update(){},setPlaying(on){this.playing=on;if(!on)this.cancels++;},load(key){loads.push(key);},note(...args){notes.push(args);}};
mockUndercurrent(engine);
engine.output={guard:{},makeup:{gain:{setTargetAtTime(){}}}};
const audio=new DriftAudio(null,()=>{},engine,timer);
assert.deepEqual(normalizeSettings({soundscape:'constructor',volume:null,bpm:'bad'}),{soundscape:'stillwater',volume:70,bpm:64,density:1,travel:1,motion:'system',auto:true,timing:'free',pinned:false,progression:'weightless',custom:['Dmaj7','A','Bm7','Gmaj7'],transpose:0,undercurrent:30,space:home('stillwater'),spacePinned:false});
await audio.contact(.5,0);assert.equal(notes.length,0);
await audio.start();
const curve=engine.output.guard.curve;
assert.equal(curve.length,4097);
for(let i=0;i<curve.length;i++){
 const x=i/2048-1;
 if(Math.abs(x)<=.55)assert.equal(curve[i],x);
 assert.ok(Math.abs(curve[i])<=.71&&curve[i]===-curve[4096-i]);
 if(i)assert.ok(curve[i]>=curve[i-1]);
}

assert.deepEqual(loads,soundscapes.stillwater.voices);
assert.equal(engine.volume,.7);
// The saved mix maps back to Flow's preset within a hundredth of a decibel.
assert.ok(Math.abs(engine.reverb-.65)<1e-4&&Math.abs(engine.delay-.35)<1e-4);
ctx.currentTime=103.749;assert.equal(audio.chord(),'Dmaj7');
ctx.currentTime=103.75;assert.equal(audio.chord(),'A');
await audio.contact(2,1,4);
assert.equal(notes[0][0],'vibes');assert.equal(notes[0][1],pitchForPosition('A',1,1));assert.equal(notes[0][3].levelScale,.85);
ctx.currentTime+=1.875;audio.configure({...audio.settings,bpm:120});
ctx.currentTime+=.99;assert.equal(audio.chord(),'A');
ctx.currentTime+=.01;assert.equal(audio.chord(),'Bm7');
// Density, travel and motion are visual. They must never touch the clock or the mix.
const before=[audio.position(),engine.bpm,engine.reverb,engine.delay];
audio.configure({density:1.5,travel:.5,motion:'reduce'});
assert.deepEqual([audio.position(),engine.bpm,engine.reverb,engine.delay],before);
assert.deepEqual([audio.settings.density,audio.settings.travel,audio.settings.motion],[1.5,.5,'reduce']);

// A pause fades the master first and only then clears the queue.
const cancels=engine.cancels;
audio.pause();assert.ok(notes[0][3].signal.aborted);
assert.equal(engine.playing,false);assert.equal(engine.cancels,cancels,'no hard cut while the master is still audible');
assert.equal(pendingTimer.ms,release*1000);flush();assert.equal(engine.cancels,cancels+1);
assert.equal(ctx.suspended,0,'a manual pause keeps the context for a quick return');
ctx.currentTime+=10;await audio.start();assert.equal(audio.chord(),'Bm7');
// Resuming inside the fade must not let the stale timer cut the new sound.
audio.pause();await audio.start();flush();assert.equal(engine.cancels,cancels+1);assert.ok(engine.playing);

// Swapping soundscapes keeps the current voices playable until the new set has loaded.
const slow=new Promise(resolve=>unblock=resolve);
engine.load=key=>key==='musicbox'?slow:null;
const old=audio.configure({soundscape:'glasshouse'});
await settle();
assert.equal(audio.state,'playing');assert.equal(audio.target,'glasshouse');assert.equal(audio.settings.soundscape,'stillwater');
const count=notes.length;
await audio.contact(.5,0);assert.equal(notes.length,count+1);assert.equal(notes.at(-1)[0],soundscapes.stillwater.voices[0]);
// The most recent choice wins over a slower, older one.
await audio.configure({soundscape:'nightgarden'});
assert.equal(audio.settings.soundscape,'nightgarden');assert.equal(engine.delay,soundscapes.nightgarden.delay/100);
unblock();await old;assert.equal(audio.settings.soundscape,'nightgarden');assert.equal(engine.delay,.28);
// Returning to the current soundscape cancels a pending swap.
const late=[];engine.load=key=>new Promise(resolve=>late.push(resolve));
const abandoned=audio.configure({soundscape:'softhorizon'});await settle();
audio.configure({soundscape:'nightgarden'});assert.equal(audio.target,null);
late.forEach(f=>f());await abandoned;assert.equal(audio.settings.soundscape,'nightgarden');
// A failed swap leaves the previous set playing and reports it. Retry succeeds.
engine.load=async key=>{if(soundscapes.orbitalrelay.voices.includes(key)&&!soundscapes.nightgarden.voices.includes(key))throw Error('blocked');};
await audio.configure({soundscape:'orbitalrelay'});
assert.equal(audio.state,'playing');assert.equal(audio.settings.soundscape,'nightgarden');assert.equal(audio.failed.key,'orbitalrelay');
assert.match(audio.failed.message,/Orbital relay could not load/);
await audio.contact(.5,1);assert.equal(notes.at(-1)[0],soundscapes.nightgarden.voices[1]);
engine.load=async()=>{};await audio.retry();assert.equal(audio.settings.soundscape,'orbitalrelay');assert.equal(audio.failed,null);
// Pausing during a swap still honors the choice, without starting playback.
const gate=[];engine.load=()=>new Promise(resolve=>gate.push(resolve));
const paused=audio.configure({soundscape:'breathingroom'});await settle();audio.pause();flush();
gate.forEach(f=>f());await paused;assert.equal(audio.settings.soundscape,'breathingroom');assert.equal(audio.state,'paused');assert.equal(engine.playing,false);
engine.load=async()=>{};

// Automatic suspension is distinct from a pause, and only it resumes on its own.
await audio.start();ctx.currentTime+=2;const beat=audio.position();
audio.suspend();assert.equal(audio.state,'suspended');flush();assert.equal(ctx.suspended,1);
ctx.currentTime+=30;await audio.resume();assert.equal(audio.state,'playing');assert.ok(Math.abs(audio.position()-beat)<1e-9,'no time jump on return');
audio.pause();flush();audio.suspend();assert.equal(audio.state,'paused');await audio.resume();assert.equal(audio.state,'paused','a deliberate pause is never undone');
// A browser that refuses to restart without a gesture waits for one.
await audio.start();audio.suspend();flush();
engine.initialize=async({autoplay})=>{if(autoplay)throw new DOMException('Press Play to listen.','NotAllowedError');};
await audio.resume();assert.equal(audio.state,'paused');assert.match(audio.notice,/Resume/);
engine.initialize=async()=>{};

audio.pause();const pending=audio.start();audio.pause();await pending;assert.equal(engine.playing,false);
engine.load=async()=>{throw Error('Could not load Glass. Try again.');};await audio.start();assert.equal(audio.state,'error');assert.match(audio.notice,/Could not load/);
engine.load=async()=>{};await audio.start();assert.ok(audio.playing);
// Interrupted contexts (calls, other apps) suspend rather than pause.
const listeners=[];ctx.addEventListener=(type,fn)=>listeners.push(fn);audio.watched=null;audio.watch();
ctx.state='interrupted';listeners.forEach(fn=>fn());assert.equal(audio.state,'suspended');ctx.state='running';
// Teardown closes the one context and abandons stale work.
ctx.close=async()=>{ctx.closed=true;};audio.destroy();assert.ok(ctx.closed);assert.equal(engine.ctx,null);
console.log('Drift audio passed');
