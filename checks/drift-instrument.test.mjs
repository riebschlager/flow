import assert from 'node:assert/strict';
import {home} from '../public/drift/effects.js';
import {mount,steer,edge,recede} from '../public/drift/instrument.js';
import {createCurrent} from '../public/drift/tunnel.js';
import {settingsKey} from '../public/drift/settings.js';
import {createPage,createEngine,listeners} from './drift-dom.mjs';
import * as dom from './drift-dom.mjs';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function open(options={},pageOptions={}){
 const page=createPage(pageOptions),engine=createEngine(page,options);
 if(options.saved)page.storage.setItem(settingsKey,JSON.stringify(options.saved));
 const drift=mount({doc:page.doc,win:page.win,storage:page.storage,engine,timer:page.timer,makeCurrent:(c,o)=>createCurrent(null,o)});
 const run=async(seconds,ms=16.667)=>{for(let t=0;t<seconds*1000-1e-6;t+=ms){page.tick(ms);page.runTimers();await settle();}};
 const key=(type,key,target=page.doc,extra={})=>target.dispatch(type,{key,code:key===' '?'Space':key,...extra});
 return {page,engine,drift,run,key,receded:()=>page.doc.body.classList.contains('receded')};
}
const near=(a,b,e,m)=>assert.ok(Math.abs(a-b)<=e,`${m}: ${a} vs ${b}`);

// ── Keyboard travel: frame-rate independent, diagonals at the same speed, clamped ──
{
 const travel=(ms,keys)=>{const v={vx:0,vy:0};let x=0,y=0;
  for(let t=0;t<1000;t+=ms){const [dx,dy]=steer(v,...keys,ms/1000,600);x+=dx;y+=dy;}
  for(let t=0;t<500;t+=ms){const [dx,dy]=steer(v,0,0,ms/1000,600);x+=dx;y+=dy;}
  return [x,y,v];};
 const [a]=travel(1000/30,[1,0]),[b]=travel(1000/60,[1,0]),[c]=travel(1000/144,[1,0]);
 near(a,b,b*.02,'30 vs 60 Hz');near(c,b,b*.02,'144 vs 60 Hz');
 assert.ok(b>260&&b<380,`one second of travel crosses roughly half the field: ${b}`);
 const [dx,dy,v]=travel(1000/60,[1,1]);
 near(Math.hypot(dx,dy),b,b*.01,'diagonal speed');assert.deepEqual([v.vx,v.vy],[0,0],'comes to rest');
}
{
 const {page,drift,run,key}=open();
 await run(.2);
 const x0=drift.state.x;
 key('keydown','ArrowRight');await run(1);key('keyup','ArrowRight');await run(.5);
 assert.ok(drift.state.x-x0>.25,'arrow keys move the field');
 key('keydown','ArrowLeft');key('keydown','ArrowUp');await run(6);
 assert.ok(drift.state.x>=.02&&drift.state.y>=.02,'the field stays inside the playable area');
 key('keyup','ArrowLeft');key('keyup','ArrowUp');
 // Shift gathers. Releasing returns the field to its ordinary size.
 key('keydown','Shift');await run(1);near(parseFloat(page.field.style.width),180,.5,'held field');
 key('keyup','Shift');await run(1);near(parseFloat(page.field.style.width),84,.5,'released field');
 // Focused controls keep their keys.
 const before=drift.state.x;
 const event=key('keydown','ArrowRight',page.inputs.bpm);await run(.5);
 assert.equal(drift.state.x,before);assert.equal(event.defaultPrevented,false);
 key('keyup','ArrowRight',page.inputs.bpm);
 key('keydown',' ',page.listen);await settle();assert.equal(drift.audio.state,'idle','a focused button handles its own Space');
 key('keydown','Shift',page.inputs.volume);await run(.5);near(parseFloat(page.field.style.width),84,.5,'Shift inside a control never gathers');
 key('keyup','Shift',page.inputs.volume);
 const space=key('keydown',' ');await settle();await settle();
 assert.ok(space.defaultPrevented);assert.equal(drift.audio.state,'playing','Space starts outside controls');
 key('keydown',' ',page.doc,{repeat:true});await settle();assert.equal(drift.audio.state,'playing','auto-repeat never toggles');
 key('keydown',' ');await settle();assert.equal(drift.audio.state,'paused');
 // Held keys are released when focus leaves the window.
 key('keydown','ArrowDown');key('keydown','Shift');page.win.dispatch('blur');
 assert.deepEqual([drift.state.shift],[false]);const y=drift.state.y;await run(1);
 assert.ok(drift.state.y-y<.05,'blur stops keyboard travel');
 drift.destroy();
}

// ── Settings panel: keyboard focus, Escape, outside presses, no accidental notes ──
{
 const {page,drift,run,key}=open();
 page.settings.dispatch('click',{detail:0});
 assert.equal(page.panel.hidden,false);assert.equal(page.doc.activeElement,page.inputs.soundscape,'keyboard opening moves focus in');
 assert.equal(page.settings.getAttribute('aria-expanded'),'true');
 key('keydown','Escape',page.inputs.soundscape);
 assert.equal(page.panel.hidden,true);assert.equal(page.doc.activeElement,page.settings,'focus returns to Settings');
 page.listen.dispatch('click');await settle();
 // Opening during a held gesture releases it.
 page.main.dispatch('pointerdown',{pointerId:1,pointerType:'mouse',button:0,isPrimary:true,clientX:500,clientY:300});
 assert.equal(drift.state.held,1);
 page.settings.dispatch('click',{detail:1});assert.equal(drift.state.held,null);
 assert.notEqual(page.doc.activeElement,page.inputs.soundscape,'a pointer opening leaves focus on the button');
 // An outside press only closes. It never moves, holds or plays.
 const x=drift.state.x;
 page.main.dispatch('pointerdown',{pointerId:2,pointerType:'touch',button:0,isPrimary:true,clientX:100,clientY:100});
 assert.equal(page.panel.hidden,true);assert.equal(drift.state.held,null);
 page.main.dispatch('pointermove',{pointerId:2,pointerType:'touch',isPrimary:true,clientX:120,clientY:120});
 assert.equal(drift.state.x,x);
 page.main.dispatch('pointerup',{pointerId:2,pointerType:'touch'});
 page.main.dispatch('pointermove',{pointerId:3,pointerType:'mouse',isPrimary:true,clientX:250,clientY:300});
 assert.equal(drift.state.x,.25,'the next ordinary movement plays again');
 // Pressing another control closes it too, without focus moving.
 page.settings.dispatch('click',{detail:1});page.listen.dispatch('pointerdown',{pointerId:4,pointerType:'touch'});
 assert.equal(page.panel.hidden,true);
 // Tabbing out of the panel closes it.
 page.settings.dispatch('click',{detail:0});page.listen.focus();assert.equal(page.panel.hidden,true);
 drift.destroy();
}

// ── Pointer and touch: capture, cancellation, extra fingers and no sweep on a new touch ──
{
 const {page,engine,drift,run}=open();
 page.listen.dispatch('click');await settle();await run(.1);
 const down=(id,x,y,type='touch',primary=true)=>page.main.dispatch('pointerdown',{pointerId:id,pointerType:type,button:0,isPrimary:primary,clientX:x,clientY:y});
 down(5,300,300);assert.equal(drift.state.held,5);assert.equal(page.main.captured,5);
 down(6,800,100,'touch',false);assert.equal(drift.state.x,.3,'a second finger is ignored');
 page.main.dispatch('pointercancel',{pointerId:5,pointerType:'touch'});assert.equal(drift.state.held,null);
 down(7,300,300);page.main.dispatch('lostpointercapture',{pointerId:7});assert.equal(drift.state.held,null);
 page.main.dispatch('pointermove',{pointerId:7,pointerType:'touch',isPrimary:true,clientX:600,clientY:300});
 assert.equal(drift.state.x,.3,'touch moves only while the finger is down');
 page.main.dispatch('contextmenu').defaultPrevented||assert.fail('long press must not open a menu');
 // Find a light, then lift on one side and land on the other. Nothing between may sound.
 await run(3);
 const pick=()=>drift.current.motes.find(m=>m.visible&&m.stage==='eligible'&&m.x>260&&m.x<740&&m.depth<7&&drift.current.motes.every(o=>o===m||!o.visible||Math.abs(o.y-m.y)>70));
 let m=pick();for(let i=0;!m&&i<40;i++){await run(.25);m=pick();}
 assert.ok(m,'a light to cross');
 const untouched=m=>{const id=m.id;return ()=>m.id===id&&m.stage==='eligible';};
 let still=untouched(m);
 down(8,m.x-220,m.y);page.main.dispatch('pointerup',{pointerId:8});await run(1/60);
 down(9,m.x+220,m.y);page.main.dispatch('pointerup',{pointerId:9});await run(.2);
 assert.ok(still(),'a new touch starts a new path');
 // The same jump made by a hovering mouse is a real sweep.
 await run(1);m=pick();for(let i=0;!m&&i<40;i++){await run(.25);m=pick();}
 still=untouched(m);
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,clientX:m.x-220,clientY:m.y});await run(1/60);
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,clientX:m.x+220,clientY:m.y});await run(.2);
 assert.ok(!still(),'a fast mouse sweep still plays');
 // Switching from keyboard to pointer never sweeps between the two positions.
 await run(1);m=pick();for(let i=0;!m&&i<40;i++){await run(.25);m=pick();}
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,clientX:m.x-220,clientY:m.y});await run(1/60);
 page.doc.dispatch('keydown',{key:'ArrowUp'});await run(1/60);page.doc.dispatch('keyup',{key:'ArrowUp'});await run(.3);
 still=untouched(m);
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,clientX:m.x+220,clientY:m.y});await run(.2);
 assert.ok(still(),'changing input method starts a new path');
 drift.destroy();
}

// ── The interface recedes while playing and returns only on intent ──
{
 const {page,drift,run,key,receded}=open();
 await run(8);assert.equal(receded(),false,'nothing recedes before the first note');
 page.listen.dispatch('click');await settle();
 await run(recede.first-.5);assert.equal(receded(),false);
 await run(1);assert.ok(receded(),'controls recede after the first moments');
 // Minutes of ordinary play in the middle never bring them back, even near the edges.
 for(let i=0;i<600;i++){
  const t=i/60;
  page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,buttons:i%120<60?1:0,clientX:500+420*Math.sin(t),clientY:300+230*Math.sin(t*1.7)});
  if(i%120===0)page.main.dispatch('pointerdown',{pointerId:1,pointerType:'mouse',button:0,isPrimary:true,clientX:500,clientY:300});
  if(i%120===60)page.main.dispatch('pointerup',{pointerId:1,pointerType:'mouse'});
  await run(1/60);
 }
 assert.ok(receded(),'ordinary play keeps the tunnel to itself');
 // Holding at an edge is still play. Resting the pointer there asks for the controls.
 page.main.dispatch('pointerdown',{pointerId:1,pointerType:'mouse',button:0,isPrimary:true,clientX:500,clientY:20});
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,buttons:1,clientX:500,clientY:20});
 await run(1);assert.ok(receded(),'a held gesture at the edge never reveals');
 page.main.dispatch('pointerup',{pointerId:1,pointerType:'mouse'});
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,buttons:0,clientX:500,clientY:20});
 await run(edge.dwell-.15);assert.ok(receded(),'a brief pass along the edge does not reveal');
 await run(.3);assert.equal(receded(),false,'resting at the top edge reveals');
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,buttons:0,clientX:500,clientY:300});
 await run(recede.again+.2);assert.ok(receded(),'returning to play lets them recede again');
 page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,buttons:0,clientX:500,clientY:590});
 await run(edge.dwell+.15);assert.equal(receded(),false,'the bottom edge works too');
 await run(.1);page.main.dispatch('pointermove',{pointerId:1,pointerType:'mouse',isPrimary:true,clientX:500,clientY:300});
 await run(recede.again+.2);assert.ok(receded());
 page.reveal.dispatch('click');assert.equal(receded(),false,'the persistent handle reveals on touch');
 await run(recede.again+.2);assert.ok(receded());
 key('keydown','Escape');assert.equal(receded(),false,'Escape returns the controls');
 await run(recede.again+.2);
 page.doc.keyboard=true;page.back.focus();assert.equal(receded(),false,'keyboard focus reveals');
 await run(recede.again*3);assert.equal(receded(),false,'and they stay while focused');
 page.listen.focus();page.doc.keyboard=false;page.doc.activeElement=page.doc.body;
 page.settings.dispatch('click',{detail:1});await run(recede.again*3);assert.equal(receded(),false,'an open panel stays');
 page.panel.hidden=true;page.settings.setAttribute('aria-expanded','false');
 page.header.dispatch('pointerenter',{pointerType:'mouse'});await run(recede.again*2);assert.equal(receded(),false,'hovering the controls keeps them');
 page.header.dispatch('pointerleave',{pointerType:'mouse'});await run(recede.again+.2);assert.ok(receded());
 key('keydown',' ');await settle();assert.equal(receded(),false,'pausing always shows the way back');
 await run(recede.again*2);assert.equal(receded(),false);
 drift.destroy();
}

// ── Hidden pages suspend sound and rendering, then return without a jump or catch-up ──
{
 const {page,engine,drift,run}=open();
 page.listen.dispatch('click');await settle();await run(4);
 page.main.dispatch('pointerdown',{pointerId:1,pointerType:'touch',button:0,isPrimary:true,clientX:500,clientY:300});
 page.doc.dispatch('keydown',{key:'ArrowLeft'});
 const notes=engine.notes.length,time=drift.current.state().time,beat=drift.audio.position();
 page.doc.hidden=true;page.doc.dispatch('visibilitychange');
 assert.equal(drift.audio.state,'suspended');assert.equal(drift.state.held,null);assert.equal(drift.state.raf,0);
 assert.equal(page.tick(),0,'no frames while hidden');
 page.clock+=1000;page.runTimers();assert.equal(engine.ctx.state,'suspended');assert.equal(engine.playing,false);
 page.clock+=60000;
 page.doc.hidden=false;page.doc.dispatch('visibilitychange');await settle();await settle();
 assert.equal(drift.audio.state,'playing','an automatic suspension resumes on return');
 near(drift.audio.position(),beat,1e-6,'musical time continues from the same beat');
 page.tick(16.667);page.tick(16.667);await settle();
 assert.ok(drift.current.state().time-time<.05,'the world takes no large step on return');
 assert.equal(engine.notes.length,notes,'no queued or catch-up notes');
 assert.ok(Math.abs(drift.state.x-.5)<.01,'held keys were released while away');
 // A manual pause survives leaving and returning.
 page.listen.dispatch('click');page.doc.hidden=true;page.doc.dispatch('visibilitychange');
 page.doc.hidden=false;page.doc.dispatch('visibilitychange');await settle();
 assert.equal(drift.audio.state,'paused');
 // An interrupted context waits for the listener when the browser asks for a gesture.
 page.listen.dispatch('click');await settle();
 engine.refuse=true;page.doc.hidden=true;page.doc.dispatch('visibilitychange');page.doc.hidden=false;page.doc.dispatch('visibilitychange');
 await settle();await settle();
 assert.equal(drift.audio.state,'paused');assert.equal(page.listen.textContent,'Resume');assert.match(page.hint.textContent,/Resume/);
 engine.refuse=false;
 // bfcache: leaving suspends, returning resumes. Leaving for good tears everything down.
 page.listen.dispatch('click');await settle();
 page.win.dispatch('pagehide',{persisted:true});assert.equal(drift.audio.state,'suspended');
 page.win.dispatch('pageshow',{persisted:true});await settle();await settle();assert.equal(drift.audio.state,'playing');
 page.win.dispatch('pagehide',{persisted:false});assert.ok(drift.state.destroyed);assert.ok(engine.closed);
}

// ── Repeated entry and exit leaves nothing behind ──
{
 const baseline=dom.listeners;
 for(let i=0;i<12;i++){
  const {page,engine,drift,run}=open();
  page.listen.dispatch('click');await settle();await run(.3);
  assert.equal(engine.contexts,1);assert.equal(page.frames.size,1,'one animation loop');
  page.doc.hidden=true;page.doc.dispatch('visibilitychange');page.doc.hidden=false;page.doc.dispatch('visibilitychange');await settle();
  assert.equal(page.frames.size,1,'returning never starts a second loop');
  drift.destroy();drift.destroy();
  assert.equal(page.frames.size,0);assert.ok(engine.closed);assert.equal(dom.listeners,baseline,'every listener removed');
 }
}

// ── Graphics fallback ──
{
 const page=createPage(),engine=createEngine(page),error=console.error;console.error=()=>{};
 const drift=mount({doc:page.doc,win:page.win,storage:page.storage,engine,timer:page.timer});
 console.error=error;
 assert.ok(page.doc.body.classList.contains('unsupported'));assert.equal(page.listen.hidden,true);
 assert.equal(page.back.hidden,false);assert.match(page.hint.textContent,/WebGL 2.*return to Flow/);
 assert.equal(page.frames.size,0);drift.destroy();
}

// ── Settings: compatibility, persistence, isolation ──
{
 const {page,drift,run}=open({saved:{soundscape:'glasshouse',bpm:65,volume:50}});
 assert.deepEqual(drift.audio.settings,{soundscape:'glasshouse',bpm:65,volume:50,density:1,travel:1,motion:'system',auto:true,timing:'free',pinned:false,progression:'weightless',custom:['Dmaj7','A','Bm7','Gmaj7'],transpose:0,undercurrent:30,space:home('glasshouse'),spacePinned:false});
 assert.equal(page.inputs.soundscape.value,'glasshouse');assert.equal(page.inputs.density.value,100);
 page.storage.setItem('chromaflow-workspace-v1','{"flow":true}');
 page.inputs.density.value='150';page.inputs.density.dispatch('input');
 page.inputs.travel.value='50';page.inputs.travel.dispatch('input');
 page.inputs.motion.value='reduce';page.inputs.motion.dispatch('input');
 assert.deepEqual(JSON.parse(page.storage.getItem(settingsKey)),{soundscape:'glasshouse',bpm:65,volume:50,density:1.5,travel:.5,motion:'reduce',auto:true,timing:'free',pinned:false,progression:'weightless',custom:['Dmaj7','A','Bm7','Gmaj7'],transpose:0,undercurrent:30,space:home('glasshouse'),spacePinned:false});
 assert.equal(page.storage.getItem('chromaflow-workspace-v1'),'{"flow":true}','Flow storage is untouched');
 assert.equal(page.inputs.density.getAttribute('aria-valuetext'),'1.5× density');
 assert.equal(page.doc.getElementById('crowd').textContent,'1.5×');
 drift.destroy();
 const broken=open();broken.page.storage.getItem=()=>{throw Error('denied');};
 broken.drift.destroy();
}
{
 // A failing soundscape is never stored and the display returns to what plays.
 const {page,engine,drift,run}=open({fail:new Set(['flute'])});
 page.listen.dispatch('click');await settle();
 const key='breathingroom';
 {
  page.inputs.soundscape.value=key;page.inputs.soundscape.dispatch('input');await settle();await settle();
  assert.equal(page.inputs.soundscape.value,'stillwater');assert.match(page.doc.getElementById('soundStatus').textContent,/could not load/);
  assert.equal(page.doc.getElementById('retry').hidden,false);assert.equal(drift.audio.state,'playing');
  assert.equal(JSON.parse(page.storage.getItem(settingsKey)??'{"soundscape":"stillwater"}').soundscape,'stillwater');
 }
 drift.destroy();
}

// ── Reduced motion: system preference, explicit override, live changes without a jump ──
{
 const {page,drift,run}=open({},{reduced:true});
 await run(3);const s=drift.current.state(),d=s.distance;await run(2);
 near(drift.current.state().distance,d,1e-9,'the camera holds still under the system preference');
 page.inputs.motion.value='full';page.inputs.motion.dispatch('input');
 let previous=drift.current.state().distance,step=0,maxJump=0;
 for(let i=0;i<300;i++){await run(1/60);const now=drift.current.state().distance;maxJump=Math.max(maxJump,Math.abs(now-previous-step));step=now-previous;previous=now;}
 assert.ok(step>.015,'full motion travels');assert.ok(maxJump<.0012,`travel eases in: ${maxJump}`);
 page.inputs.motion.value='system';page.inputs.motion.dispatch('input');page.media.matches=false;await run(.1);
 page.media.matches=true;await run(6);const held=drift.current.state().distance;await run(1);
 near(drift.current.state().distance,held,1e-4,'a live system change is honored');
 drift.destroy();
}

// ── Travel speed and tempo stay independent ──
{
 const {page,drift,run}=open();
 page.listen.dispatch('click');await settle();await run(2);
 const pace=()=>drift.current.state().pace,beat=drift.audio.position(),clock=drift.audio.engine.ctx.currentTime;
 page.inputs.travel.value='150';page.inputs.travel.dispatch('input');
 near(drift.audio.position(),beat,1e-9,'travel never moves the beat');assert.equal(drift.audio.settings.bpm,64);
 await run(.1);assert.ok(pace()<1.1,'speed changes gradually');await run(8);near(pace(),1.5,.01,'and settles');
 const before=pace(),from=drift.audio.position(),at=drift.audio.engine.ctx.currentTime;
 page.inputs.bpm.value='120';page.inputs.bpm.dispatch('input');
 near(drift.audio.position(),from,1e-9,'a tempo edit keeps the current beat');
 await run(.5);
 near(pace(),1.5-(1.5-before)*Math.exp(-.5/1.4),1e-3,'tempo never accelerates the camera');
 near((drift.audio.position()-from)/(drift.audio.engine.ctx.currentTime-at),2,1e-6,'the new tempo runs from its edit');
 drift.destroy();
}
console.log('Drift instrument: keyboard, focus, panel, touch, receding controls, lifecycle, teardown, fallback, settings and motion passed');
