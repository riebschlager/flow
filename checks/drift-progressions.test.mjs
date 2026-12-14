import assert from 'node:assert/strict';
import {createPage,createEngine} from './drift-dom.mjs';
import {DriftAudio,voicing} from '../public/drift/audio.js';
import {saveSettings,loadSettings} from '../public/drift/settings.js';
import {title,qualities,roots,sequence,symbols,valid} from '../public/drift/progressions.js';
import {colors,leading} from '../public/drift/undercurrent.js';
import {arrange} from '../public/drift/voices.js';
import {mood,breathe} from '../public/drift/memory.js';
import {parseChord,progressions,soundscapes,pitchForPosition} from '../public/music.js';

const pcs=notes=>new Set(notes.map(n=>n%12));
assert.deepEqual(Object.keys(colors),Object.keys(soundscapes));
for(const [id,original] of Object.entries(progressions)){
 assert.ok(title(id));assert.equal(original.length,4);
 for(let transpose=-11;transpose<=11;transpose++){
  const shifted=symbols(sequence({progression:id,transpose}));
  if(!transpose)assert.deepEqual(shifted,original);
  shifted.forEach((symbol,i)=>{
   assert.deepEqual(pcs(parseChord(symbol)),pcs(parseChord(original[i]).map(n=>n+transpose)));
   assert.ok(mood(symbol).every(Number.isFinite));
  });
 }
}
for(const root of roots){
 for(const suffix of [...qualities.map(([q])=>q),'°','°7','sus']){
  const symbol=root+suffix;
  assert.ok(valid(symbol));
  const expected=pcs(parseChord(symbol));
  for(const notes of [leading(symbol),...[-1,0,1].map(r=>arrange(symbol,r))]){
   assert.deepEqual(pcs(notes),expected);assert.ok(notes.every((n,i)=>!i||n>notes[i-1]));
  }
 }
}
const custom=['Dbmaj9','Dbmaj9','A°7','Fsus'];
assert.deepEqual(sequence({progression:'custom',custom}).custom,custom);
for(const bad of [undefined,'','Bb13','hello','Am7x',null,3]){
 assert.equal(valid(bad),false);
 assert.equal(sequence({progression:'custom',custom:['A','A','A',bad]}).progression,'weightless');
}
for(const bad of [custom.slice(1),[...custom,'G'],Array(4)])assert.equal(sequence({progression:'custom',custom:bad}).progression,'weightless');

const page=createPage(),engine=createEngine(page),a=new DriftAudio({bpm:60,timing:'quantized'},()=>{},engine,page.timer);
const h=a.harmony,bed=h.bed;
a.onSequence=()=>saveSettings(a.settings,page.storage);
await a.start();
const advance=ms=>{page.tick(ms);h.tick();};
advance(3950);
assert.equal(bed.live.size,0);assert.equal(engine.notes.length,0);
h.choose({...a.settings,progression:'bluehour'});
const pending=engine.notes[0];
h.choose({...a.settings,progression:'custom',custom,transpose:1});
assert.ok(pending.signal.aborted);
assert.equal(a.settings.progression,'weightless');assert.equal(h.outlook().next,'Dmaj9');
assert.equal(page.storage.data.size,0);assert.equal(engine.notes.at(-6).when,4);
advance(40);
await a.contact(.5,0);
assert.equal(engine.notes.at(-1).pitch,pitchForPosition('Dmaj7',.5,0));
advance(4);
await a.contact(.5,0);await a.contact(.5,1,.7,{rare:true});
assert.equal(engine.notes.at(-4).pitch,pitchForPosition('Dmaj9',.5,0));
assert.deepEqual(engine.notes.slice(-3).map(n=>n.pitch),voicing('Dmaj9'));
assert.equal(a.chord(),'Dmaj7');
advance(6);
assert.equal(h.slot,0);assert.equal(a.chord(),'Dmaj9');assert.deepEqual(loadSettings(page.storage),a.settings);
advance(4000);assert.equal(h.slot,1);assert.equal(a.chord(),'Dmaj9');
h.choose({...a.settings,progression:'daydream'});h.press(3);h.release();advance(1000);
assert.equal(h.slot,3);assert.equal(a.chord(),'F#sus');assert.equal(a.settings.progression,'custom');
a.configure({timing:'free'});
for(const id of Object.keys(progressions)){
 h.choose({...a.settings,progression:id,transpose:0});assert.equal(h.slot,0);
 assert.deepEqual(h.chords,progressions[id]);assert.deepEqual(a.settings.custom,custom);
 for(const symbol of progressions[id]){assert.equal(a.chord(),symbol);advance(4000);}
}
const param=()=>({cancelScheduledValues(){},setTargetAtTime(v){this.target=v;}});
let started=0;
const node=()=>({gain:param(),pan:param(),connect(){},disconnect(){}});
Object.assign(engine.ctx,{createGain:node,createStereoPanner:node,createPeriodicWave:()=>({}),
 createOscillator:()=>({...node(),frequency:param(),detune:param(),setPeriodicWave(){},start(){started++;},stop(t){this.stopAt=t;}})});
function settle(ms){
 advance(ms);
 for(const part of bed.tails)if(part.end<=engine.ctx.currentTime)part.sources[0].onended();
}
h.choose({...a.settings,progression:'weightless'});a.configure({undercurrent:85});h.tick();
const first=new Map(bed.live),count=started;
h.press(0);advance(60000);assert.equal(started,count);assert.equal(h.outlook().held,true);
h.release();advance(1000);
assert.equal(a.chord(),'A');assert.equal(first.get(61),bed.live.get(61));assert.ok(bed.live.has(61));
assert.ok(bed.tails.size);settle(3000);assert.equal(bed.tails.size,0);
for(const scene of Object.keys(soundscapes)){
 await a.select(scene);
 for(let i=0;i<80;i++){
  h.press(i%4);settle(50);h.release();
  assert.ok(bed.live.size<=6&&bed.live.size+bed.tails.size<=18);
 }
 settle(3500);assert.equal(bed.tails.size,0);assert.equal(bed.scene,scene);
}
a.configure({undercurrent:0});h.tick();settle(500);assert.equal(bed.live.size+bed.tails.size,0);
a.configure({undercurrent:70,timing:'quantized'});h.tick();h.choose({...a.settings,progression:'bluehour'});
a.pause();assert.equal(h.pending,null);assert.equal(bed.live.size,0);assert.equal(a.settings.progression,'weightless');
await a.start();settle(800);assert.ok(bed.live.size);assert.equal(engine.contexts,1);
a.destroy();assert.equal(bed.live.size,0);
const held={x:0,y:1,z:0},free={...held};
breathe(held,1,1,'Fm9',0,true);breathe(free,1,1,'Fm9',0);assert.ok(held.x>free.x);
const still=held.x;breathe(held,1,1,'C',1,true);assert.equal(held.x,still);
console.log('Drift presets, qualities, transposition, beat commits, common tones, holds, release, pressure and silence passed');
