import assert from 'node:assert/strict';
import {createCurrent,tube,rings,sides,step,present,slots} from '../public/drift/tunnel.js';
const path=tube(),g=path.geometry,{uv,radial,position}=g.attributes;
for(let i=0;i<=rings*3;i++){
 path.update(i*step);
 assert.equal(g.drawRange.count,6*sides*(rings-1));
 for(let j=0;j<rings-1;j++){
  const k=g.drawRange.start+j*sides*6,a=g.index.getX(k),b=g.index.getX(k+1);
  assert.equal(uv.getY(a),(i+j-8)*step);
  assert.equal(uv.getY(b),uv.getY(a)+step);
  assert.equal(position.getZ(a),-uv.getY(a));
  let dot=0;
  for(let c=0;c<3;c++){
   assert.equal(radial.getComponent(a,c),radial.getComponent(a+sides,c));
   dot+=radial.getComponent(a,c)*radial.getComponent(b,c);
  }
  assert.ok(dot>.998);
 }
}
for(const [w,h] of [[1280,800],[390,844]]){
 const run=createCurrent(),neutral=createCurrent();
 run.resize(w,h);neutral.resize(w,h);
 const last=run.camera.quaternion.clone(),ids=new Set();
 for(let i=0;i<1000;i++){
  const x=i%100<50?1:-1;
  const motes=run.frame(.1,x,1,false),base=neutral.frame(.1,0,0,false);
  assert.ok(run.camera.position.distanceTo(neutral.camera.position)<.2);
  assert.ok(run.camera.quaternion.angleTo(neutral.camera.quaternion)<Math.PI/120);
  if(i)assert.ok(last.angleTo(run.camera.quaternion)<.025);
  last.copy(run.camera.quaternion);
  const visible=motes.filter(m=>m.visible);
  assert.ok(visible.length>=8&&visible.length<=14);
  assert.equal(new Set(motes.map(m=>m.id)).size,motes.length);
  for(const m of visible){
   assert.ok(m.x>0&&m.x<w&&m.y>0&&m.y<h&&m.depth>1.45);
   ids.add(m.id);
  }
  assert.deepEqual(base.map(m=>m.id),motes.map(m=>m.id));
 }
 assert.ok(ids.size>140);
}
// Recycling stays seamless when the current moves several rows per frame.
for(const stride of [.37,1.4,2.7]){
 const fast=tube(),f=fast.geometry;
 for(let d=0;d<rings*step*2;d+=stride*step){
  fast.update(d);
  const start=f.drawRange.start;
  for(let j=0;j<rings-1;j+=7){
   const a=f.index.getX(start+j*sides*6),b=f.index.getX(start+j*sides*6+1);
   assert.equal(f.attributes.uv.getY(b),f.attributes.uv.getY(a)+step);
  }
 }
}

// Density is chosen once per pass. Visible lights never pop in or out and IDs stay unique.
{
 const run=createCurrent();run.resize(1280,800);
 const seen=new Map(),rare=[new Set(),new Set()];
 for(let i=0;i<2400;i++){
  if(i===300)run.tune({density:1.5});
  if(i===1200)run.tune({density:.5});
  const motes=run.frame(1/30,.3*Math.sin(i/40),0,false);
  assert.equal(motes.length,slots);assert.equal(new Set(motes.map(m=>m.id)).size,slots);
  for(const m of motes){
   if(m.stage==='vacant')assert.equal(m.visible,false);
   if(m.extra)assert.equal(m.rare,false,'extra lights are never rare');
   const vacant=m.stage==='vacant';
   if(!seen.has(m.id)){
    // Every new pass begins beyond the fog, fully transparent.
    if(i)assert.ok(m.depth>12.8,`new pass at depth ${m.depth}`);
    seen.set(m.id,vacant);
   }else assert.equal(seen.get(m.id),vacant,'a pass never changes presence during its life');
  }
 }
 const counts=[...seen.values()];
 assert.ok(counts.filter(v=>!v).length>counts.filter(v=>v).length/3);
 // Rarity is per pass, not per light. A busier current does not add chord motes.
 for(const [k,density] of [[0,1],[1,1.5]]){
  const c=createCurrent(null,{density});c.resize(1280,800);
  for(let i=0;i<9000;i++)for(const m of c.frame(1/30,0,0,false))if(m.rare&&m.stage!=='vacant')rare[k].add(m.id);
 }
 assert.deepEqual([...rare[1]],[...rare[0]]);
 assert.ok(rare[0].size>=1);
 // Low density keeps whole phrases or none, and always keeps rare passes.
 for(let id=0;id<2000;id++){
  if(id%7<3)assert.equal(present(id,.5),present(id-id%7,.5));
  assert.equal(present(id,1),true);assert.equal(present(id,1.5),true);
 }
 assert.equal(present(1e6+3,1,true),false,'extra slots are empty at 1×');
}

// Travel speed eases toward its setting. The camera never jumps and tempo has no say in it.
{
 const run=createCurrent(),still=createCurrent();run.resize(1280,800);still.resize(1280,800);
 const q=run.camera.quaternion.clone();
 let last=0,rate=0,jerk=0;
 for(let i=0;i<1200;i++){
  if(i===120)run.tune({travel:1.5});
  if(i===600)run.tune({travel:.5});
  run.frame(1/60,0,0,false,null,i%240<120?'Dmaj7':'A',i/60);still.frame(1/60,0,0,false);
  const d=run.state().distance,step=d-last;
  if(i>1)jerk=Math.max(jerk,Math.abs(step-rate));
  rate=step;last=d;
  if(i)assert.ok(q.angleTo(run.camera.quaternion)<.02);
  q.copy(run.camera.quaternion);
 }
 assert.ok(jerk<6e-4,`speed changes are gradual: ${jerk}`);
 assert.ok(Math.abs(run.state().pace-.5)<.01);
 run.dispose();
}
console.log('Drift ring continuity, transport, camera limits, projections, density, travel and recycling at speed passed');
