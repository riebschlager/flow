import assert from 'node:assert/strict';
import {layout,sector} from '../public/drift/radial.js';
import {mount} from '../public/drift/instrument.js';
import {createPage,createEngine} from './drift-dom.mjs';

for(const [w,h] of [[320,568],[390,844],[844,390],[1280,800]]){
 for(const px of [0,w/2,w])for(const py of [0,h/2,h]){
  const {x,y,r}=layout(px,py,w,h,w<1000);
  assert.ok(x-r>=40&&x+r<=w-40&&y-r>=20&&y+r<=h-20);
 }
}
const at=(a,d,slot=null)=>sector(d*Math.sin(a*Math.PI/180),-d*Math.cos(a*Math.PI/180),100,slot);
for(let i=0;i<4;i++){
 const a=i*90;
 assert.equal(at(a,34),null);
 assert.equal(at(a,35),i);
 assert.equal(at(a,22,i),i);
 assert.equal(at(a,21,i),null);
 assert.equal(at(a+45,65),null);
 assert.equal(at(a+53,65,i),i);
 assert.equal(at(a+54,65,i),(i+1)%4);
 assert.equal(at(a-54,65,i),(i+3)%4);
 assert.equal(at(a+180,65,i),(i+2)%4);
}

const page=createPage(),{doc,main,tick,win}=page,engine=createEngine(page);
const motes=[],world={welcome(){},resize(){},dispose(){},interrupt(){},frame(){return motes;}};
const d=mount({...page,engine,makeCurrent:()=>world}),a=d.audio,h=a.harmony;
const key=(type,key,repeat=false)=>doc.dispatch(type,{key,repeat});
const open=()=>key('keydown','h'),close=()=>key('keyup','h');
const point=(type,id,x=500,y=300,target=main)=>target.dispatch(type,{
 pointerId:id,pointerType:id===1?'mouse':'touch',isPrimary:id<=2,button:0,clientX:x,clientY:y});
const move=(x,y,id=1)=>point('pointermove',id,x,y);
const pads=doc.getElementById('pads');
open();assert.equal(d.state.radial,null);
await a.start();a.configure({bpm:60});move(500,300);open();open();
assert.equal(d.state.radial,'mouse');
move(500,275);assert.equal(engine.notes.length,0);
move(500,225);assert.equal(h.slot,0);assert.ok(h.held);
for(let i=0;i<100;i++)move(575+i%6,225);
assert.equal(engine.notes.length,5);
move(595,248);assert.equal(h.slot,1);
move(410,300);assert.equal(h.slot,3);
move(500,300);assert.ok(!h.held);
move(410,300);assert.equal(engine.notes.length,20);
tick(9000);assert.ok(h.held);assert.equal(h.slot,3);
move(270,300);assert.equal(h.register,1);
move(290,300);assert.equal(engine.notes.length,27);
assert.equal(d.state.x,.5);
close();assert.ok(!h.held);assert.equal(h.until,10);
move(291,300);assert.equal(d.state.x,.5);
motes.push({stage:'eligible',id:1,visible:true,x:375,y:300,depth:4,voice:0});
move(265,300);tick(20);assert.equal(motes.pop().stage,'eligible','no sweep on handoff');
tick(981);assert.equal(h.slot,0);

// One replaceable quantized tap, even after release. A cancellation in
// the lookahead must discard prepared audio as well as the visual cue.
a.configure({timing:'quantized'});move(500,300);open();move(600,300);move(500,390);
assert.equal(h.pending.slot,2);move(500,300);close();
assert.ok(!h.pending.held);tick(1000);assert.equal(h.slot,2);assert.ok(!h.held);
point('pointerdown',2,120,250);point('pointerdown',3);point('pointerdown',4);
move(520,400,4);move(600,300,3);assert.equal(h.pending.slot,1);
move(240,300,2);assert.equal(d.state.x,.24);assert.equal(d.state.held,2);
point('pointerdown',5,800,300,pads);key('keydown','4');key('keyup','4');assert.equal(h.pending.slot,1);
tick(955);const prepared=h.pending.group;assert.ok(prepared);
point('lostpointercapture',3);assert.ok(prepared.run.signal.aborted);assert.equal(h.pending,null);
assert.equal(d.state.held,2);assert.equal(d.state.radial,null);
point('pointerup',4);
a.configure({timing:'free'});
point('pointerdown',6,800,300,pads);assert.equal(h.slot,3);
point('pointerdown',7);move(610,300,7);assert.equal(h.slot,3);
point('pointerup',6,800,300,pads);move(500,180,7);assert.ok(!h.held);
point('pointerup',7);
point('pointerdown',8);move(500,190,8);point('pointerup',2);
assert.ok(h.held);assert.equal(d.state.held,null);
move(600,300,8);assert.equal(h.slot,1);assert.equal(d.state.x,.24);
point('pointercancel',8);assert.ok(!h.held);
key('keydown','3');assert.equal(h.slot,2);key('keyup','3');

move(1,1);open();move(4,6);move(160,155);assert.ok(!h.held);
move(197,177);move(197,95);assert.ok(h.held);close();
for(const cancel of [()=>win.dispatch('blur'),()=>win.dispatch('orientationchange'),
 ()=>page.settings.dispatch('click'),()=>a.pause()]){
 move(500,300);open();move(600,300);assert.ok(h.held);
 cancel();assert.ok(!h.held);assert.equal(d.state.radial,null);
 if(!page.panel.hidden)key('keydown','Escape');
}
await a.start();move(500,300);open();move(500,190);
doc.hidden=true;doc.dispatch('visibilitychange');assert.equal(a.state,'suspended');
assert.equal(d.state.radial,null);assert.ok(!h.held);
d.destroy();
console.log('Drift radial geometry, hysteresis, intent, ownership, timing, cancellation and handoff passed');
