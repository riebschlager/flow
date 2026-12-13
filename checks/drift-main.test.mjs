import assert from 'node:assert/strict';
import {DriftAudio} from '../public/drift/audio.js?rev=drift-101';
const nodes=new Map(),node=id=>{
 if(!nodes.has(id))nodes.set(id,{style:{},classList:{add(){},remove(){},toggle(){}},add(){},getContext:()=>new Proxy({},{get:()=>()=>{}})});
 return nodes.get(id);
};
let frame,notes=0;
Object.assign(globalThis,{document:{getElementById:node,querySelector:node},Option:class{},innerWidth:1000,innerHeight:600,devicePixelRatio:2,matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>frame=fn,addEventListener(){}});
DriftAudio.prototype.start=function(){this.engine.ctx={currentTime:0};this.origin=0;this.setState('playing');};
DriftAudio.prototype.contact=function(x,color){assert.equal(color,0);assert.ok(x>0&&x<1);notes++;};
await import('../public/drift/main.js');
frame(0);assert.equal(notes,0);
node('listen').onclick();
for(let t=16;t<=3100;t+=16)frame(t);
assert.equal(notes,1);
const move=()=>node('main').onpointermove({clientX:parseFloat(node('mote').style.left)*10,clientY:parseFloat(node('mote').style.top)*6});
for(let t=3120;t<4000;t+=16){move();frame(t);}
assert.equal(notes,2,'following the light must not retrigger');
node('listen').onclick();node('main').onpointermove({clientX:0,clientY:0});frame(4100);move();frame(4200);
assert.equal(notes,2);
console.log('Drift field passed');
