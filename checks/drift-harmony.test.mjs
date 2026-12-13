import assert from 'node:assert/strict';
import {DriftAudio,voicing} from '../public/drift/audio.js';
import {arrange,palettes} from '../public/drift/voices.js';
import {mount} from '../public/drift/instrument.js';
import {createPage,createEngine} from './drift-dom.mjs';
import {pitchForPosition,soundscapes,progressions,parseChord} from '../public/music.js';

for(const [scene,preset] of Object.entries(soundscapes))assert.ok(preset.voices.includes(palettes[scene][0]));
for(const symbol of progressions.weightless){
 const tones=parseChord(symbol);
 let mean=0;
 for(const r of [-1,0,1]){
  const notes=arrange(symbol,r);
  assert.equal(notes[0],tones[0]-12);
  assert.deepEqual(new Set(notes.map(n=>n%12)),new Set(tones.map(n=>n%12)));
  assert.ok(notes.every((n,i)=>!i||n>notes[i-1]));
  const total=notes.reduce((a,b)=>a+b);
  assert.ok(total>mean);mean=total;
 }
}
const page=createPage(),engine=createEngine(page),a=new DriftAudio({bpm:60},()=>{},engine,page.timer);
const h=a.harmony,notes=engine.notes;
h.press(1);assert.equal(notes.length,0);
await a.start();
page.tick(500);h.press(2);assert.equal(a.chord(),'Bm7');assert.equal(h.until,4.5);
assert.deepEqual(notes.map(n=>n.pitch),arrange('Bm7'));
assert.ok(notes[0].levelScale<notes[1].levelScale);
assert.ok(notes.every((n,i)=>!i||n.when>notes[i-1].when&&n.when<.6));
page.tick(4900);h.tick();assert.equal(a.chord(),'Bm7');
h.release();assert.equal(h.until,6);
page.tick(600);h.tick();assert.equal(a.chord(),'Gmaj7');assert.deepEqual(notes.slice(5).map(n=>n.voice),['strings','strings']);
h.press(3);h.release();h.press(3);h.release();assert.equal(notes.length,17);
a.configure({auto:false});page.tick(12000);h.tick();assert.equal(a.chord(),'Gmaj7');
a.configure({auto:true,timing:'quantized'});
page.tick(3900);h.press(1);h.release();page.tick(50);h.tick();
const old=notes.at(-1).signal;
h.press(2);h.release();assert.ok(old.aborted);
assert.equal(notes.at(-5).when,22);
assert.equal(h.slot,3);
page.tick(40);await a.contact(.5,0);assert.equal(notes.at(-1).pitch,pitchForPosition('Gmaj7',.5,0));
page.tick(4);await a.contact(.5,0);assert.equal(notes.at(-1).pitch,pitchForPosition('Bm7',.5,0));
await a.contact(.5,2,.7,{rare:true});assert.deepEqual(notes.slice(-3).map(n=>n.pitch),voicing('Bm7'));
page.tick(6);h.tick();assert.equal(h.slot,2);assert.equal(h.held,false);assert.equal(h.until,26);
h.press(1);page.tick(500);a.configure({bpm:120});page.tick(200);h.tick();
assert.equal(notes.at(-5).when,22.75);page.tick(50);h.tick();assert.equal(a.chord(),'A');
h.press(3);a.pause();assert.equal(h.pending,null);assert.equal(h.held,false);a.destroy();

const ui=createPage(),synth=createEngine(ui),world={welcome(){},resize(){},dispose(){},interrupt(){},frame(){return [];}};
const d=mount({...ui,engine:synth,makeCurrent:()=>world}),harmony=d.audio.harmony;
const get=id=>ui.doc.getElementById(id),key=(type,key,extra={})=>ui.doc.dispatch(type,{key,...extra});
await d.audio.start();key('keydown','1');key('keydown','1',{repeat:true});assert.equal(synth.notes.length,5);
key('keydown',']');assert.equal(harmony.register,1);key('keyup','1');
get('pin').dispatch('click');ui.tick(6000);assert.ok(d.state.receded);assert.ok(get('ribbon').classList.contains('pinned'));
const point=(type,x,y)=>get('pads').dispatch(type,{button:0,pointerId:5,clientX:x,clientY:y,pointerType:'touch'});
point('pointerdown',100,310);
ui.main.dispatch('pointerdown',{button:0,pointerId:6,isPrimary:false,pointerType:'touch',clientX:500,clientY:240});
assert.equal(d.state.held,6);
point('pointermove',300,310);assert.equal(harmony.slot,1);
point('pointermove',300,20);assert.equal(harmony.register,1);
const n=synth.notes.length;point('pointermove',320,180);assert.equal(synth.notes.length,n);
point('pointercancel',300,20);assert.equal(harmony.held,false);assert.equal(d.state.held,6);
get('timing').dispatch('click');key('keydown','2');key('keyup','2');assert.equal(harmony.pending.slot,1);
ui.win.dispatch('blur');assert.equal(harmony.pending,null);assert.equal(d.state.held,null);
d.destroy();
console.log('Drift chord voicing, beat scheduling, intervention, projected contacts, keyboard and independent touch passed');
