import assert from 'node:assert/strict';
import {mount} from '../public/drift/instrument.js?rev=drift-120';
import {createCurrent} from '../public/drift/tunnel.js?rev=drift-120';
import {soundscapes} from '../public/music.js';
import {createPage,createEngine} from './drift-dom.mjs';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const page=createPage(),engine=createEngine(page);
const drift=mount({doc:page.doc,win:page.win,storage:page.storage,engine,timer:page.timer,makeCurrent:(c,o)=>createCurrent(null,o)});
const voices=soundscapes.stillwater.voices,played=()=>engine.notes.map(n=>voices.indexOf(n.voice));
for(let i=0;i<60;i++)page.tick();
assert.equal(engine.ctx,null,'no audio context before activation');
assert.deepEqual(engine.notes,[]);
page.listen.dispatch('click');await settle();
assert.equal(drift.audio.state,'playing');
for(let i=0;i<192;i++){page.tick();await settle();}
assert.equal(played().length,1,'the welcome arc reaches the resting field');
assert.equal(drift.audio.settings.undercurrent,30);
assert.ok(drift.audio.harmony.bed.live.size>0);
const first=played()[0];
const motes=drift.current.motes,{width,height}={width:1000,height:600};
const target=motes.find(m=>m.visible&&m.depth>3.5&&m.depth<8&&motes.every(other=>other===m||!other.visible||Math.hypot(m.x-other.x,m.y-other.y)>90));
assert.ok(target,'a separated light to follow');
const id=target.id;
for(let i=0;i<38;i++){
 page.main.dispatch('pointermove',{clientX:target.x,clientY:target.y,pointerType:'mouse',isPrimary:true,buttons:0});
 page.tick();await settle();
}
assert.deepEqual(played(),[first,target.voice],'following a light must not retrigger it');
assert.notEqual(target.id===id&&target.stage,'eligible');
page.listen.dispatch('click');
page.main.dispatch('pointermove',{clientX:0,clientY:0,pointerType:'mouse',isPrimary:true});
for(let i=0;i<150;i++){page.tick();await settle();}
assert.equal(engine.notes.length,2,'paused field stays silent');
assert.ok(drift.state.flow<.01,'the current comes gently to rest while paused');
drift.destroy();
console.log('Drift field passed');
