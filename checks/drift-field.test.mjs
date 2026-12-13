import assert from 'node:assert/strict';
import {createField,crossing,gather} from '../public/drift/field.js';
import {createCurrent,project,inView} from '../public/drift/tunnel.js';
import {DriftAudio} from '../public/drift/audio.js';
import {pitchForPosition} from '../public/music.js';

const close=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,`${a} vs ${b}`);
const mote=(id,x=500,y=300)=>({id,x,y,depth:3,visible:true,voice:id%4,stage:'eligible'});
const hand={x:500,y:300,r:42,width:1000};
for(const fps of [30,60]){
 const dt=1/fps,pass=(from,to,y=0,d=3)=>crossing(from,y,to,y,42,42,dt,d);
 assert.equal(pass(-120,-44),null,'forecast is never a trigger');
 assert.equal(pass(-120,120,42.001),null);
 close(pass(-120,120,42).level,.2);
 close(pass(-120,120,21).level,.525);
 close(pass(-120,120).level,.85);
 close(pass(-120,120).entry,78/240);
 close(pass(-42-900*dt,-42).level,.85);
 assert.ok(pass(-42-160*dt,-42).level<.34);
 assert.ok(pass(-120,120,0,8).level<.68);
 let phase=0;
 for(let i=0;i<fps*.8;i++)phase=gather(phase,true,dt).phase;
 close(gather(phase,true,0).radius,.15);
 close(gather(phase,false,.52).radius,.07);
 let time=0;
 const notes=[],field=createField((x,v,l)=>notes.push({x,v,l,time}));
 const tick=(arr,at=hand)=>{field.update(arr,at,dt,time);time+=dt;};
 const m=mote(1,565);
 for(let i=0;i<fps;i++)tick([m],field.position(.5,.5,1000,600,true,dt));
 assert.equal(notes.length,1);assert.equal(m.stage,'sounding');
 for(let i=0;i<fps;i++)tick([m],field.position(.5,.5,1000,600,false,dt));
 assert.equal(notes.length,1);
 // Both bodies move. The second segment crosses three in reverse slot order.
 const group=[mote(3,650),mote(2,550),mote(1,450)];
 tick(group,{...hand,x:300});
 group.forEach(m=>m.x-=50);
 tick(group,{...hand,x:750});
 for(let i=0;i<fps/2;i++)tick(group);
 assert.deepEqual(notes.slice(1).map(n=>n.v),[1,2,3]);
 notes.slice(1).forEach(n=>assert.ok(n.l<=.850001&&n.l>.5));
 const hidden={...mote(6),visible:false},far={...mote(7),stage:'distant'};
 tick([hidden,far]);assert.equal(notes.length,4);
 const recycled=mote(8,410);tick([recycled]);
 recycled.x=590;recycled.id++;tick([recycled]);assert.equal(notes.length,4);
 // Fixed analytic paths, independent of decorative dust.
 const run=createCurrent(),rest=[],path=createField((x,v,l)=>rest.push({x,v,l,time}));
 run.resize(1000,600);run.welcome();
 let original;
 for(let i=0;i<fps*12;i++){
  time=i*dt;
  const lights=run.frame(dt,0,0,false,hand);
  path.update(lights,hand,dt,time);
  const lead=lights[6];
  if(i===0)original=lead.id;
  if(i===fps*2)assert.equal(lead.stage,'dissolving');
  if(i===fps*5){assert.notEqual(lead.id,original);assert.equal(lead.stage,'distant');}
 }
 assert.ok(rest.length>=2);close(rest[0].time,1.8,.06);
 assert.equal(rest[0].v,0);assert.ok(rest[1].time>6);
 const phrases=createCurrent();phrases.resize(1360,850);
 for(let i=0;i<7*fps;i++){
  const motes=phrases.frame(dt,0,0,false);
  for(const m of motes)assert.equal(m.stage,m.extra?'vacant':m.depth<=8.7?'eligible':'distant');
  const group=i===2*fps?1:i===6*fps?2:0;
  if(!group)continue;
  const trio=motes.filter(m=>m.group===group&&m.index<3).sort((a,b)=>a.index-b.index);
  assert.ok(trio.every(m=>m.stage==='eligible'&&m.visible));
  const [a,b,c]=trio.map(m=>pitchForPosition('Dmaj7',(m.x/1360-.04)/.92,m.voice));
  assert.ok(group===1?a>b&&b>c:a<b&&b<c);
 }
 const dense=[],budget=createField(()=>dense.push(time));
 for(let i=0;i<fps*5;i++){
  time=i*dt;
  const cluster=Array.from({length:12},(_,k)=>mote(i*12+k));
  budget.update(cluster,hand,dt,time);
  if(!i)assert.equal(cluster.filter(m=>m.stage==='dissolving').length,8);
 }
 assert.equal(dense.length,24);
 for(const [i,t] of dense.entries()){
  if(i)assert.ok(t-dense[i-1]>.065);
  if(i>=4)assert.ok(t-dense[i-4]>=.25);
  if(i>=8)assert.ok(t-dense[i-8]>=2-1e-8);
 }
}
const run=createCurrent();run.resize(390,844);
const lights=run.frame(0,0,0,false),cam=run.camera;
const m=lights.find(m=>m.visible);
const ndc=m.point.clone().project(cam);
close(m.x,(1+ndc.x)*195);close(m.y,(1-ndc.y)*422);
const point=m.point.clone();
for(const ratio of [1,2,3]){
 globalThis.devicePixelRatio=ratio;
 project(m,cam,390,844,0);close(m.x,(1+ndc.x)*195);
}
m.point.copy(cam.position).add(point.clone().sub(cam.position).negate());
project(m,cam,390,844,0);assert.equal(m.visible,false);
assert.equal(inView(cam,point.set(3,0,-47),0,47),false);
const events=[],engine={ctx:{currentTime:0},async initialize(){},load(){},setPlaying(){},note(...args){events.push(args);}};
const audio=new DriftAudio(null,()=>{},engine);await audio.start();
const queue=createField((...args)=>audio.contact(...args));
const advance=(t,ms=[])=>{engine.ctx.currentTime=t;queue.update(ms,hand,1/60,t);};
advance(3.68,[mote(0),mote(4),mote(8),mote(12)]);
advance(3.747);
assert.equal(events[0][1],pitchForPosition('Dmaj7',.5,0));
assert.equal(events[1][1],pitchForPosition('A',.5,0));
close(events[1][3].when,3.755);
advance(4.1);assert.equal(events.length,2,'no catch-up after stall');
advance(5,[mote(1),mote(2)]);queue.reset();advance(5.1);assert.equal(events.length,3);
console.log('Drift dynamics, projection, lifecycle, relative sweeps, hold, clock and density passed at 30 and 60 Hz');
