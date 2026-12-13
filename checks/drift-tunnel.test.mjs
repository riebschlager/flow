import assert from 'node:assert/strict';
import {createCurrent,tube,rings,sides,step} from '../public/drift/tunnel.js';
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
console.log('Drift ring continuity, transport, camera limits and projections passed');
