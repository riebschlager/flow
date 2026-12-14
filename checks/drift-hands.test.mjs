import assert from 'node:assert/strict';
import {createHands,projection} from '../public/drift/hands.js';

const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const source={width:640,height:480};
const desktop={width:1280,height:800},portrait={width:390,height:844},landscape={width:844,height:390};
for(const bounds of [desktop,portrait,landscape]){
 for(const camera of [source,{width:480,height:640},{width:1920,height:1080}]){
  const project=projection(camera,bounds),{width,height}=bounds;
  assert.deepEqual(project({x:.5,y:.5}),{x:width/2,y:height/2});
  const dx=width/2-project({x:.5+1/camera.width,y:.5}).x;
  const dy=project({x:.5,y:.5+1/camera.height}).y-height/2;
  near(dx,dy);
  assert(dx>0);
  for(const x of [0,width])for(const y of [0,height]){
   const u=.5+(width/2-x)/(dx*camera.width),v=.5+(y-height/2)/(dy*camera.height);
   assert(u>=-1e-8&&u<=1+1e-8&&v>=-1e-8&&v<=1+1e-8);
   near(project({x:u,y:v}).x,x);
   near(project({x:u,y:v}).y,y);
  }
 }
}

function hand(x,label){
 return {landmarks:Array.from({length:21},(_,i)=>({
  x:1-x+(i?Math.floor((i-1)/4)-2:0)*.025,y:i?.5-((i-1)%4)*.04:.62
 })),handedness:{categoryName:label,score:.95}};
}
const tracker=createHands();
function sample(timestamp,hands,bounds=desktop,camera=source,now=timestamp){
 tracker.update({...camera,hands,timestamp},bounds,now);
 return tracker.visible(now);
}
const [a,b]=sample(0,[hand(.2,'Left'),hand(.8,'Right')]);
assert.equal(new Set([a,b].flatMap(t=>t.tips.map(f=>f.id))).size,10);
for(const t of [a,b])for(const [i,f] of t.tips.entries()){
 assert.equal(f.r,16);
 assert(f.active&&f.confidence===1);
 assert.deepEqual(t.points[4*i+4],{x:f.x,y:f.y});
}
const tip=t=>t.tips[2];
const reordered=sample(33,[hand(.7,'Left'),hand(.3,'Right')]);
assert.equal(tip(reordered[0]).id,tip(a).id);
assert.equal(tip(reordered[0]).path,tip(a).path);
near(Math.round(tip(reordered[0]).x),384);
sample(66,[hand(.4),hand(.6)]);
const overlap=sample(99,[hand(.5),hand(.5)]);
assert(overlap.every(t=>t.tips.every(f=>!f.active&&!f.confidence)));
const crossed=sample(132,[hand(.4),hand(.6)]);
assert.equal(crossed[0].id,a.id);
near(tip(crossed[0]).x,768);
assert.notEqual(tip(crossed[0]).path,tip(a).path);
const partial=sample(165,[hand(.3)]);
assert.equal(partial[0].id,b.id);
assert.equal(tip(partial[0]).path,tip(crossed[1]).path);
assert(!tip(partial[1]).active);
assert(tracker.visible(240)[1].opacity<.5);
assert.equal(tracker.visible(346).length,1); // both lost or stale, first still fading
const [back]=sample(370,[hand(.12)]);
assert(tip(back).active);
near(tip(back).x,153.6);
assert.notEqual(tip(back).path,tip(partial[0]).path);
const [jitter]=sample(403,[hand(.121)]);
assert(tip(jitter).x>153.6&&tip(jitter).x<154.4);
assert.equal(tip(jitter).x,tip(tracker.visible(415)[0]).x);
const [fast]=sample(436,[hand(.31)]);
assert(Math.abs(tip(fast).x-.31*1280)<1);
assert.equal(sample(420,[],desktop,source,450)[0],fast);
assert(!tip(tracker.visible(596)[0]).active);
assert.equal(sample(480,[hand(.7)],desktop,source,790).length,0);
const [again]=sample(801,[hand(.8)]);
near(tip(again).x,1024);
assert.notEqual(tip(again).path,tip(fast).path);
const [rotated]=sample(834,[hand(.5)],portrait);
near(tip(rotated).x,195);
near(tip(rotated).r,7.8);
assert.notEqual(tip(rotated).path,tip(again).path);
const [wide]=sample(867,[hand(.51)],portrait,{width:1280,height:720});
near(tip(wide).x,195+.01*844*16/9);
assert.notEqual(tip(wide).path,tip(rotated).path);
tracker.reset(900);
assert.deepEqual(sample(890,[hand(.5)],landscape,source,910),[]);
const [edge]=sample(920,[hand(.02)],landscape);
assert(edge.tips.some(t=>!t.active)&&edge.tips.some(t=>t.active));
const [outside]=sample(953,[hand(.2)],portrait);
assert(outside.tips.every(f=>!f.active));
const invalid=hand(.5);invalid.landmarks[8].x=NaN;
assert(sample(986,[invalid],portrait).every(t=>!tip(t).active));
assert.deepEqual(tracker.visible(1600),[]);
assert.deepEqual(sample(1650,[hand(.5),hand(.5)]),[]);
// The missing hand can reappear beyond its stationary partner. A summed
// distance tie must not break the partner's uninterrupted path.
const [lost,steady]=sample(1700,[hand(.2),hand(.6)]);
sample(1733,[hand(.6)]);
const returned=sample(1766,[hand(.8),hand(.6)]);
const partner=returned.find(t=>t.id===steady.id),other=returned.find(t=>t.id===lost.id);
assert(tip(partner).active&&tip(other).active);
assert.equal(tip(partner).path,tip(steady).path);
assert.notEqual(tip(other).path,tip(lost).path);
near(tip(other).x,1024);
console.log('Drift hand projection, paths, loss, crossing, response and rotation passed');

for(const hz of [30,60]){
 const filter=createHands(),dt=1000/hz;
 let noise=0,lag=0;
 for(let i=0;i<=hz*2;i++){
  const timestamp=i*dt,target=320+(i<hz?(i%2?2:-2):(i-hz)*600/hz);
  filter.update({...source,timestamp,hands:[hand(target/1280)]},desktop,timestamp);
  const x=tip(filter.visible(timestamp)[0]).x;
  if(i>hz/2&&i<hz)noise=Math.max(noise,Math.abs(x-320));
  if(i>hz)lag=Math.max(lag,Math.abs(x-target));
 }
 assert(noise<(hz===30?.5:.3)&&lag<3);
 console.log(hz+' Hz, ±2 px jitter residual and 600 px/s max lag (px)',noise.toFixed(2),lag.toFixed(2));
}

// The filter can still be inside when the measured tip leaves the crop.
const border=createHands();
function edgeTip(timestamp,x){
 border.update({...source,timestamp,hands:[hand(x/1280)]},desktop,timestamp);
 return tip(border.visible(timestamp)[0]);
}
const inside=edgeTip(0,2),leaving=edgeTip(33,-1),returning=edgeTip(66,3);
assert(inside.active&&leaving.x>0&&!leaving.active);
assert(returning.active&&returning.path!==inside.path);
