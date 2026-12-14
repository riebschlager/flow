import assert from 'node:assert/strict';
import {memory,capacity,breathe,speed} from '../public/drift/memory.js';
import {tube,step,rings,createCurrent,rarePass} from '../public/drift/tunnel.js';
import {createField} from '../public/drift/field.js';
import {DriftAudio,voicing} from '../public/drift/audio.js';
import {progressions,parseChord} from '../public/music.js';

const curve=[{time:0,volume:0},{time:.5,volume:1},{time:4,volume:.7},{time:6,volume:0}];
const note={at:2,curve},engine={delay:.5,reverb:.8,bpm:60};
const traces=memory(),hit={s:54.75,angle:-.125,id:99,voice:0,strength:1};
const e=traces.add(hit,note,engine);
assert.equal(traces.update(1,false),0);
assert.equal(traces.update(2,false),1);
assert.equal(traces.fronts[3],0);
traces.update(2.5,false);
const bright=traces.fronts[3]*traces.colors[0],radius=traces.fronts[2];
assert.ok(bright>.65);
assert.equal(traces.echoes[1],0,'no echo ring before the first repeat');
traces.update(2.95,false);
assert.ok(traces.echoes[1]>0&&traces.fronts[2]>radius&&traces.echoes[0]<traces.fronts[2],'the first repeat leaves the origin behind the front');
traces.update(3,true);
const fixed=traces.fronts[2];
traces.update(4,true);
assert.equal(traces.fronts[2],fixed);
assert.equal(traces.update(8,false),1);
assert.ok(e.amplitude>0&&e.amplitude<.2);
assert.equal(traces.update(e.end,false),0);
assert.equal(e.amplitude,0);
const quiet=memory();
quiet.add({...hit,strength:0},note,engine);
quiet.update(2.5,false);
assert.ok(quiet.fronts[3]*quiet.colors[0]<bright*.3);
for(let id=0;id<capacity*3;id++)quiet.add({...hit,id},note,engine);
assert.equal(quiet.update(3,false),capacity);
assert.equal(quiet.update(15,false),0);

// The same absolute row and transported radial direction straddle the index wrap.
const path=tube(),q=createCurrent().camera.quaternion.clone();
path.update(48);
const orientation=path.orientation(hit.s,q).clone();
for(let i=128;i<=rings+6;i++){
 path.update(i*step);
 traces.update(2+(i-128)*.2,false);
 assert.equal(traces.fronts[1],hit.s);
 assert.equal(traces.fronts[0],hit.angle);
 assert.ok(path.orientation(hit.s,q).angleTo(orientation)<1e-7);
}
path.update(108);
assert.equal(traces.update(48,false),0);

for(const fps of [30,60]){
 const v={x:0,y:1,z:0};
 let min=1,max=0;
 for(let i=0;i<fps*310;i++){
  const t=i/fps,prev={...v};
  breathe(v,1/fps,t,progressions.weightless[Math.floor(t/3.75)%4],false);
  for(const k in v)assert.ok(Math.abs(v[k]-prev[k])<1.3/fps);
  min=Math.min(min,v.x);max=Math.max(max,v.x);
  assert.ok(speed(t)>.79&&speed(t)<1.63);
 }
 assert.ok(min<0&&max>.9);
 const width=v.x;breathe(v,.1,0,'Bm7',true);assert.equal(v.x,width);
}
const ids=Array.from({length:1610},(_,i)=>i).filter(rarePass);
assert.equal(ids.length,10);
assert.ok(ids.every((id,i)=>id%7>=3&&(!i||id-ids[i-1]>85)));
assert.deepEqual(voicing('Dmaj7'),[50,61,66]);
for(const symbol of progressions.weightless){
 const tones=voicing(symbol);
 assert.equal(new Set(tones).size,3);
 assert.ok(tones.every(p=>parseChord(symbol).some(n=>(p-n)%12===0)));
}
const calls=[],ctx={currentTime:0};
const synth={ctx,async initialize(){},load(){},setPlaying(){},note(key,pitch,expression,options){
 calls.push({key,pitch,expression,...options});return {when:options.when,visualCurve:curve};
}};
const audio=new DriftAudio({soundscape:'submergedcinema'},()=>{},synth);
await audio.start();
const hand={x:200,y:200,r:45,width:400};
const mote=(id,rare=false)=>({id,rare,x:200,y:200,visible:true,depth:5,voice:2,stage:'eligible',wallS:11,angle:.25});
const events=[],queue=createField((x,v,l,h)=>audio.contact(x,v,l,h,n=>events.push([h,n])));
const tick=(t,ms)=>{ctx.currentTime=t;queue.update(ms,hand,1/60,t);};
const missed=mote(90,true);missed.x=310;tick(1,[missed]);tick(2,[]);
assert.equal(calls.length,0);
const bell=mote(89,true);
tick(3.68,[mote(1),bell]);tick(3.747,[bell]);tick(3.85,[bell]);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(calls.length,4);
assert.deepEqual(calls.slice(1).map(c=>c.pitch),voicing('A'));
assert.ok(calls.slice(1).every(c=>c.key==='choirpad'&&c.when===3.755&&c.noteEnvelope.at(-1).duration>1));
assert.ok(calls.slice(1).reduce((sum,c)=>sum+c.levelScale,0)<=.85);
assert.equal(events.length,2);
assert.equal(events[1][1].at,3.755);
for(let i=0;i<720;i++)tick(6+i/60,Array.from({length:12},(_,j)=>mote(100+i*12+j,j===0&&i%8===0)));
for(let i=4;i<calls.length;i++){
 assert.ok(calls[i].when-calls[i-4].when>=.25-1e-8);
 if(i>=8)assert.ok(calls[i].when-calls[i-8].when>=2-1e-8);
}

// Copy the final projected contact before the same sprite gets a different ID.
const world=createCurrent(),pool=memory();
world.resize(1000,600);
const lights=world.frame(.01,0,0,false);
const target=lights.find(m=>m.visible&&m.stage==='eligible'&&m.depth>6);
let anchor;
const direct=createField((x,v,l,h)=>{anchor=pool.add(h,note,engine);});
direct.update([target],{...hand,x:target.x,y:target.y},1/60,2);
const original={id:target.id,s:target.wallS,angle:target.angle};
for(let i=0;i<65;i++)world.frame(.1,.3,-.4,false);
assert.notEqual(target.id,original.id);
assert.equal(anchor.id,original.id);
assert.equal(anchor.angle,original.angle);
assert.equal(anchor.s,original.s);
assert.equal(pool.update(8.5,false),1);
assert.ok(Math.abs(pool.fronts[1]-original.s)<1e-5);

ctx.currentTime=25;
await audio.contact(.5,2,.2,{rare:true});
const sum=calls.slice(-3).reduce((s,c)=>s+c.expression.velocity*c.levelScale,0);
assert.ok(Math.abs(sum-.2)<1e-8);
// Transport interruptions let light fade with the sound instead of resurfacing later.
{
 const hushed=memory(),later=memory();
 hushed.add(hit,note,engine);later.add(hit,note,engine);
 hushed.update(2.5,0);const lit=hushed.fronts[3];
 hushed.interrupt(2.5);
 hushed.update(2.5,0);assert.equal(hushed.fronts[3],lit,'no flash at the moment of interruption');
 hushed.update(2.75,0);later.update(2.75,0);assert.ok(hushed.fronts[3]<later.fronts[3]*.6);
 assert.equal(hushed.update(3.01,0),0,'gone within half a second');
 assert.equal(later.update(3.01,0),1);
 assert.equal(hushed.update(40,0),0,'never resurfaces');
 // A held camera keeps the ring in place and lets brightness carry the envelope.
 const still=memory();still.add(hit,note,engine);still.update(2.5,1);
 assert.ok(Math.abs(still.fronts[2]-1.1)<1e-6);assert.ok(still.fronts[3]>lit);
 const half=memory();half.add(hit,note,engine);half.update(2.5,.5);
 assert.ok(half.fronts[2]>1.1&&half.fronts[2]<radius,'changing preference blends instead of jumping');
 hushed.clear();assert.equal(hushed.update(2.5,0),0);
}
console.log('Drift impressions, wraps, chamber easing, rare voicing, interruption and combined onset budget passed');
