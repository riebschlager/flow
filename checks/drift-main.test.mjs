import assert from 'node:assert/strict';
import {DriftAudio} from '../public/drift/audio.js?rev=drift-104';
import {createCurrent} from '../public/drift/tunnel.js?rev=drift-104';
const nodes=new Map(),node=id=>{
 if(!nodes.has(id))nodes.set(id,{style:{},classList:{add(){},remove(){},toggle(){}},add(){}});
 return nodes.get(id);
};
let frame,clock;
const notes=[];
Object.assign(globalThis,{document:{getElementById:node,querySelector:id=>id==='canvas'?null:node(id)},Option:class{},innerWidth:1000,innerHeight:600,devicePixelRatio:2,matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>frame=t=>{if(clock)clock.currentTime=t/1000;fn(t)},addEventListener(){}});
DriftAudio.prototype.start=function(){clock=this.engine.ctx={currentTime:0};this.origin=0;this.setState('playing');};
DriftAudio.prototype.contact=function(x,color){assert.ok(x>0&&x<1);notes.push(color);};
await import('../public/drift/main.js');
const path=createCurrent();path.resize(innerWidth,innerHeight);
frame(1);path.frame(0,0,0,false);assert.deepEqual(notes,[]);
node('listen').onclick();path.welcome();
let motes;
for(let i=1;i<=192;i++){frame(1+i*16);motes=path.frame(.016,0,0,false);}
assert.deepEqual(notes,[0]);
const target=motes.find(m=>m.visible&&m.depth>3.5&&m.depth<8&&m.voice!==0&&motes.every(other=>other===m||Math.hypot(m.x-other.x,m.y-other.y)>90));
const move=()=>node('main').onpointermove({clientX:target.x,clientY:target.y});
for(let i=193;i<=230;i++){
 move();frame(1+i*16);
 path.frame(.016,target.x/500-1,target.y/300-1,false);
}
assert.deepEqual(notes,[0,target.voice],'following a light must not retrigger it');
node('listen').onclick();node('main').onpointermove({clientX:0,clientY:0});frame(4100);move();frame(4200);
assert.equal(notes.length,2);
console.log('Drift field passed');
