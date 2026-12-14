import assert from 'node:assert/strict';
import {createCamera} from '../public/drift/camera.js';
import {mount} from '../public/drift/instrument.js';
import {createCurrent} from '../public/drift/tunnel.js';
import {createPage,createEngine} from './drift-dom.mjs';

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const page=createPage(),{doc,win,timer}=page;
const requests=[],workers=[],videos=[],states=[];
let capture;
Object.assign(win,timer,{
 navigator:{mediaDevices:{getUserMedia(options){
  assert.equal(options.audio,false);
  assert.equal(options.video.facingMode,'user');
  return new Promise((resolve,reject)=>requests.push({resolve,reject}));
 }}},
 Worker:class{
  constructor(){workers.push(this);}
  terminate(){this.closed=true;}
  postMessage(data){this.frame=data;}
  send(data){this.onmessage({data});}
 },
 OffscreenCanvas:class{},
 createImageBitmap:()=>new Promise(resolve=>{capture=resolve;})
});
doc.createElement=tag=>{
 assert.equal(tag,'video');
 const video={readyState:4,currentTime:1,play(){},pause(){this.paused=true;}};
 videos.push(video);
 return video;
};
function grant(){
 const track=Object.assign(new EventTarget(),{stop(){this.stops=(this.stops??0)+1;}});
 const stream=Object.assign(new EventTarget(),{getVideoTracks:()=>[track],getTracks:()=>[track]});
 requests.shift().resolve(stream);
 return track;
}
const camera=createCamera({doc,win,notify:(...args)=>states.push(args)});
assert.equal(requests.length,0);
for(const [name,reason] of [['NotAllowedError',/denied/],['NotFoundError',/No camera/],['NotReadableError',/busy/]]){
 const pending=camera.start();
 assert.equal(states.at(-1)[0],'permission');
 requests.shift().reject({name});
 await pending;
 assert.match(states.at(-1)[1],reason);
}
assert.equal(workers.length,0);
camera.start();camera.stop();camera.start();
const late=grant(),active=grant();
await flush();
assert.equal(late.stops,1);
assert.equal(workers.length,1);
const worker=workers[0];
assert.equal(states.at(-1)[0],'loading');
worker.send({ready:true});
page.tick();
capture({});
await flush();
assert(worker.frame);
assert.equal(page.frames.size,0,'no backlog during inference');
const points=Array.from({length:21},(_,x)=>({x,y:0,z:0}));
const result=n=>({timestamp:10,width:640,height:480,landmarks:[points,points].slice(0,n),worldLandmarks:[points,points],handedness:[[{categoryName:'Left'}],[{categoryName:'Right'}]]});
worker.send(result(2));
assert.equal(camera.latest.hands.length,2);
assert.deepEqual(Object.values(camera.latest.hands[1].fingertips).map(p=>p.x),[4,8,12,16,20]);
assert.equal(camera.latest.hands[1].handedness.categoryName,'Right');
assert.equal(states.at(-1)[0],'tracking');
videos[0].currentTime++;
page.tick();capture({});await flush();
worker.send(result(0));
assert.equal(states.at(-1)[0],'looking');
assert.deepEqual(camera.latest.hands,[]);
videos[0].currentTime++;
page.tick();
camera.stop();camera.stop();
let closed=false;
capture({close(){closed=true;}});
await flush();
assert(closed&&worker.closed&&videos[0].paused);
assert.equal(videos[0].srcObject,null);
assert.equal(active.stops,1);
worker.send(result(1));
assert.equal(camera.latest,null);
assert.equal(page.frames.size,0);
for(const failure of ['disconnect','worker','timeout']){
 camera.start();const track=grant();await flush();
 if(failure==='disconnect')track.dispatchEvent(new Event('ended'));
 if(failure==='worker')workers.at(-1).onerror();
 if(failure==='timeout'){page.clock+=46000;page.runTimers();}
 assert.equal(track.stops,1);
 assert.equal(states.at(-1)[0],'error');
 assert(workers.at(-1).closed);
}

// A late display module cannot attach a canvas to a cancelled session.
let finish,attached=false;
const lazy=createCamera({doc,win,notify:(...args)=>states.push(args),
 load:()=>new Promise(resolve=>{finish=resolve;}),ready:()=>{attached=true;}});
lazy.start();
const pendingTrack=grant();await flush();
workers.at(-1).send({ready:true});
lazy.stop();finish();await flush();
assert(!attached&&pendingTrack.stops===1&&workers.at(-1).closed);
assert.equal(page.frames.size,0);

const engine=createEngine(page);
const drift=mount({doc,win,engine,timer,storage:page.storage,makeCurrent:(_,s)=>createCurrent(null,s)});
const click=id=>doc.getElementById(id).dispatch('click');
click('cameraEnable');
doc.hidden=true;doc.dispatch('visibilitychange');
const hidden=grant();await flush();
assert.equal(hidden.stops,1);
doc.hidden=false;doc.dispatch('visibilitychange');
assert.equal(requests.length,0);
for(const event of ['off','pause','pagehide','destroy']){
 click('cameraEnable');const track=grant();await flush();
 if(event==='off')click('cameraAction');
 if(event==='pause'){assert.equal(engine.contexts,0);await drift.audio.start();drift.audio.pause();}
 if(event==='pagehide'){win.dispatch('pagehide',{persisted:true});win.dispatch('pageshow',{persisted:true});}
 if(event==='destroy')drift.destroy();
 assert.equal(track.stops,1,event);
 assert(workers.at(-1).closed);
 assert.equal(requests.length,0);
}
assert(!JSON.stringify([...page.storage.data]).includes('camera'));
console.log('Drift camera lifecycle, frame ownership and two-hand observations passed');

// Drive the mounted input handoff through the real lazy display module.
const {main,field,canvas}=page;
main.ownerDocument=doc;
main.querySelector=()=>canvas;
let layers=0;
canvas.after=()=>layers++;
const videoElement=doc.createElement;
doc.createElement=tag=>tag!=='canvas'?videoElement(tag):{
 setAttribute(){},getContext(){return {};},remove(){layers--;}
};
const music=createEngine(page),m={id:1,stage:'eligible',visible:true,depth:4,x:500,y:300,voice:0};
let input;
const instrument=mount({doc,win,engine:music,timer,storage:page.storage,makeCurrent:()=>({
 frame(dt,x,y,reduced,hand){input=hand;return [m];},resize(){},welcome(){},dispose(){},interrupt(){},remember(){}
})});
for(const failure of [false,true]){
 click('cameraEnable');const track=grant();await flush();
 main.dispatch('pointerdown',{pointerType:'touch',pointerId:71,button:0,clientX:500,clientY:300});
 main.dispatch('keydown',{key:'Shift'});
 assert.equal(instrument.state.held,71);
 const tracker=workers.at(-1);
 await tracker.onmessage({data:{ready:true}});
 assert.equal(field.hidden,true);
 assert.equal(instrument.state.held,null);
 assert.equal(instrument.state.shift,false);
 main.dispatch('pointerup',{pointerId:71});
 if(!failure){
  page.tick();assert.equal(music.contexts,0);
  await instrument.audio.start();
 }
 const n=music.notes.length;
 m.stage='eligible';m.id++;m.x=500;
 main.dispatch('pointermove',{pointerType:'mouse',pointerId:1,clientX:900,clientY:300});
 for(let i=0;i<20;i++)page.tick();
 assert.deepEqual(input.tips,[]);
 assert.equal(music.notes.length,n);
 if(failure)tracker.onerror();else click('cameraAction');
 assert.equal(layers,0);
 assert.equal(track.stops,1);
 assert.equal(field.hidden,false);
 page.tick();page.tick();
 assert.equal(music.notes.length,n,'no attack on restoring an occupied field');
 m.x=580;page.tick();m.x=500;page.tick();
 assert.equal(music.notes.length,n+1);
}
instrument.destroy();
console.log('Drift camera readiness, silence and ordinary field restoration passed');
