import assert from 'node:assert/strict';
import {createHands} from '../public/drift/hands.js';
import {activeTips,createField} from '../public/drift/field.js';
import {createCurrent} from '../public/drift/tunnel.js';
import {DriftAudio,voicing} from '../public/drift/audio.js';
import {pitchForPosition} from '../public/music.js';

const bounds={width:1000,height:600};
const mote=(id,x,y=200)=>({id,x,y,depth:3,visible:true,voice:id%4,stage:'eligible'});
// Five tips spaced 50 CSS pixels apart, centers 26 px clear between halos.
function pose(x,y=200){
 return {landmarks:Array.from({length:21},(_,i)=>({
  x:1-(x+(i?Math.floor((i-1)/4)-2:0)*50)/1000,
  y:(y+(i?(4-(i-1)%4-1)*35:185))/600
 }))};
}
function rig(fps){
 const hands=createHands(),notes=[],flashes=[],dt=1/fps;
 const field=createField((x,v,l,h)=>notes.push({...h,l,v,time}),h=>flashes.push(h.tip));
 let time=0;
 function step(ms,motes,poses,source=bounds,layout=bounds){
  time=ms/1000;
  if(poses)hands.update({...source,timestamp:ms,hands:poses},layout,ms);
  const tips=activeTips(hands.visible(ms));
  field.update(motes,{tips,width:layout.width},dt,time);
  return tips;
 }
 return {notes,flashes,step,hands};
}
for(const fps of [30,60]){
 const frame=1000/fps;
 for(const interval of [67,100,133]){
  for(const [offset,count] of [[0,1],[11.99,1],[12.01,0],[25,0]]){
   const {notes,step}=rig(fps),ms=[mote(1,300,200+offset)];
   step(0,ms,[pose(160)]);
   for(let i=1;i*frame<interval;i++)step(i*frame,ms);
   step(interval,ms,[pose(230)]);
   assert.equal(notes.length,count);
   if(count)assert.equal(notes[0].tip,'1-pinky');
   if(offset===0)assert(notes[0].l>.849);
   if(offset===11.99)assert(notes[0].l<.202);
  }
 }
 // Irregular, slower observations with a skipped sample. The stationary
 // thumb catches a fast moving light even between observations.
 {
  const {notes,step}=rig(fps),m=mote(1,120);
  let next=0;
  for(let i=0;i<=fps;i++){
   const now=i*frame;
   m.x=120+now*.95;
   const poses=now>=next?[pose(300)]:null;
   if(poses)next=now+[56,100,67,45][i%4];
   step(now,[m],poses);
  }
  assert.deepEqual(notes.map(n=>n.tip),['1-thumb']);
 }
 {
  const {notes,step}=rig(fps),group=[mote(3,460),mote(2,430),mote(1,400)];
  step(0,group,[pose(270)]);
  for(const m of group)m.x-=8;
  step(100,group,[pose(380)]);
  for(let i=1;i<10;i++)step(100+frame*i,group,[pose(380)]);
  assert.deepEqual(notes.map(n=>n.id),[1,2,3]);
  assert(notes.every(n=>n.tip==='1-pinky'&&n.time-n.at<.16));
 }
 {
  // A later tip in array order enters first. Two hands converge on one mote.
  const {notes,step,flashes}=rig(fps),m=mote(3,500);
  step(0,[m],[pose(340),pose(630)]);
  step(90,[m],[pose(420),pose(550)]);
  assert.deepEqual(flashes,['2-thumb']);
  assert.equal(notes.length,1);
 }
 {
  const {notes,step}=rig(fps);
  const palm=[mote(1,300,335),mote(2,350,270),mote(3,325,200),{...mote(4,300),stage:'distant'},{...mote(5,300),visible:false}];
  step(0,palm,[pose(300)]);
  step(80,palm,[pose(300,180)]);
  assert.equal(notes.length,0);
 }
 for(const gap of ['lost','cross','stale','resize','source','jump','edge','rotation']){
  const {step,notes,hands}=rig(fps);
  const m=mote(1,gap==='edge'?25:500);
  step(0,[m],[pose(gap==='edge'?152:350)]);
  if(gap==='lost')step(30,[m],[]);
  if(gap==='cross')assert.equal(step(30,[m],[pose(496),pose(504)]).length,0);
  if(gap==='rotation')hands.reset(35);
  if(gap==='edge')step(30,[m],[pose(90)]);
  const source=gap==='source'?{width:1250,height:750}:bounds;
  const layout=gap==='resize'?{width:1020,height:600}:bounds;
  step(gap==='stale'?190:75,[m],[pose(gap==='edge'?105:gap==='jump'?780:640)],source,layout);
  assert.equal(notes.length,0,gap);
 }
 {
  const {notes,step,flashes}=rig(fps),poses=[pose(250),pose(750)];
  const tips=step(0,[],poses);
  assert.equal(tips.length,10);
  // Each tip can be the sole contact, including both thumbs.
  for(const t of tips){
   const single=rig(fps);
   single.step(0,[mote(1,t.x)],poses);
   assert.deepEqual(single.flashes,[t.id]);
  }
  const cluster=tips.map((t,i)=>mote(i,t.x));
  step(50,cluster,poses);
  assert.equal(flashes.length,4);
  assert.equal(cluster.filter(m=>m.stage==='dissolving').length,6);
  for(let i=1;i<=fps;i++)step(50+i*frame,cluster,poses);
  assert.equal(new Set(notes.map(n=>n.id)).size,4);
  assert.equal(notes.length,4);
  assert(notes.every((h,i)=>h.time-h.at<=.25&&(!i||h.time-notes[i-1].time>=.066)));
 }
 for(const lost of [true,false]){
  const {notes,step}=rig(fps),poses=[pose(250)],ms=[mote(1,250),mote(2,250)];
  step(0,ms,poses);
  step(lost?30:300,ms,lost?[]:poses);
  step(350,ms,poses);
  assert.equal(notes.length,1);
  assert.equal(ms[1].waiting,false);
 }
}
// Per-capture dynamics for an unhurried brush agree across display rates.
function brush(fps){
 const {notes,step}=rig(fps),m=mote(1,300);
 step(0,[m],[pose(186)]);
 for(let i=1;i<=fps/10;i++)step(i*1000/fps,[m],i===fps/10?[pose(189)]:null);
 return notes[0].l;
}
assert(Math.abs(brush(30)-brush(60))<1e-6&&brush(60)<.34);

// Actual projection and attraction. A second fingertip cannot double the pull.
function pull(count,gap){
 const scene=createCurrent();scene.resize(1000,600);
 const empty={tips:[]};
 const m=scene.frame(0,0,0,false,empty).find(m=>m.visible&&m.depth>5&&m.stage==='eligible');
 const plain=createCurrent();plain.resize(1000,600);plain.frame(0,0,0,false,empty);
 for(let i=0;i<12;i++){
  const ref=plain.frame(1/60,0,0,false,empty).find(n=>n.id===m.id);
  const tips=Array.from({length:count},(_,j)=>({x:ref.x+(j?-1:1)*(gap+j),y:ref.y,r:12}));
  scene.frame(1/60,0,0,false,{tips});
  assert(tips[0].x-m.x>12);
 }
 return m.pullX;
}
assert(pull(1,14)>0);
assert.equal(pull(1,14),pull(10,14));
assert(pull(1,12.01)<.005);

const calls=[],engine={ctx:{currentTime:0},async initialize(){},load(){},setPlaying(){},note(...args){calls.push(args);}};
const audio=new DriftAudio(null,()=>{},engine);await audio.start();
const queue=createField((...args)=>audio.contact(...args));
const hand={width:1000,tips:[{x:500,y:200,r:12,id:'1-index',path:1}]};
const advance=(at,ms=[])=>{engine.ctx.currentTime=at;queue.update(ms,hand,1/60,at);};
advance(3.68,[mote(0,500),{...mote(2,500),rare:true}]);
advance(3.747);
assert.equal(calls[0][1],pitchForPosition('Dmaj7',.5,0));
assert.equal(calls.length,4);
assert.deepEqual(calls.slice(1).map(c=>c[1]),voicing('A'));
assert(calls.slice(1).every(c=>Math.abs(c[3].when-3.755)<1e-6&&c[3].noteEnvelope));
audio.harmony.voices.active=()=>38;
advance(4.2,[{...mote(6,500),rare:true}]);
assert.equal(calls.length,4);
console.log('Drift fingertip phrases, continuity, attraction and budgets passed at 30 and 60 Hz');
