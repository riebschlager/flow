import assert from 'node:assert/strict';
import {Space,mix,home,normalizeSpace,divisions,delayLevel,reverbLevel,ceiling,beyond,ringTime,feedbackGain} from '../public/drift/effects.js';
import {normalizeSettings,settingsKey} from '../public/drift/settings.js';
import {DriftAudio} from '../public/drift/audio.js';
import {soundscapes} from '../public/music.js';
import {delaySeconds} from '../public/timing.js';
import {mount} from '../public/drift/instrument.js';
import {createPage,createEngine} from './drift-dom.mjs';

const near=(a,b,e,m)=>assert.ok(Math.abs(a-b)<=e,`${m}: ${a} vs ${b}`);

// ── Mapping ──
// Every soundscape's home is exactly Flow's own mix, inside the range below `beyond`.
for(const [key,preset] of Object.entries(soundscapes)){
 const h=home(key),m=mix(h.delay/100,h.reverb/100,h.feedback);
 near(m.delay,preset.delay/100,1e-4,key+' delay');near(m.reverb,preset.reverb/100,1e-4,key+' reverb');
 assert.ok(h.delay/100<beyond&&h.reverb/100<beyond,key+' home lies inside Flow range');
 assert.deepEqual([m.dry,m.feedback,m.room,m.tone,m.bed,m.low,m.echoLow],[.7,.36,0,3100,1,30,30],key+' unchanged room');
 assert.equal(h.division,.75);assert.equal(h.feedback,50);
}
// Perceptual curves: delicate near zero, monotonic, dramatic only at the top.
assert.equal(delayLevel(0),0);assert.equal(reverbLevel(0),0);
assert.ok(delayLevel(.1)<.06&&reverbLevel(.1)<.05,'small moves near dry stay delicate');
let previous=null;
for(let i=0;i<=100;i++){
 const v=mix(i/100,i/100,100);
 if(previous){assert.ok(v.delay>=previous.delay-1e-9&&v.reverb>=previous.reverb-1e-9||i/100>beyond,'monotonic below beyond');assert.ok(v.room>=previous.room&&v.feedback>=previous.feedback-1e-12);}
 previous=v;
}
// Feedback is bounded everywhere. With the tone filter's 1 dB shoulder the loop stays under .86.
for(let x=0;x<=1;x+=.05)for(let f=0;f<=100;f+=10){const m=mix(x,1,f);assert.ok(m.feedback<=ceiling+1e-12&&m.feedback*1.122<.86);}
assert.equal(feedbackGain(50),.36);assert.equal(feedbackGain(100),.6);assert.equal(feedbackGain(-5),.12);
const corner=mix(1,1,100);
assert.ok(corner.room>.25&&corner.dry>.45&&corner.dry<.7&&corner.tone<3100,'the far corner opens a longer, darker room');
assert.ok(ringTime(.7,.36)<5&&ringTime(.7,.745)<20,'tails end');
// Settings.
assert.deepEqual(normalizeSpace(null,'glasshouse'),home('glasshouse'));
assert.deepEqual(normalizeSpace({delay:'5',reverb:140,division:.7,feedback:-3},'stillwater'),{...home('stillwater'),reverb:100,feedback:0});
assert.equal(normalizeSpace({division:1/3},'stillwater').division,1/3);
assert.deepEqual(divisions.map(d=>d.beats),[.25,1/3,.375,.5,2/3,.75,1,4/3,1.5,2,3]);
assert.ok(divisions.some(d=>/Dotted/.test(d.label))&&divisions.some(d=>/triplet/.test(d.label)));
assert.deepEqual(normalizeSettings({soundscape:'nightgarden'}).space,home('nightgarden'),'older saves adopt their soundscape mix');
assert.equal(normalizeSettings({spacePinned:'yes'}).spacePinned,false);

// ── A fake graph with Flow's echo and reverb ──
function context(){
 const c={currentTime:0,made:[]};
 class Param{constructor(v){this.value=v;this.events=[];}
  setTargetAtTime(v,t,tau){this.events.push(['target',v,t,tau]);this.value=v;}
  setValueAtTime(v,t){this.events.push(['set',v,t]);this.value=v;}
  cancelScheduledValues(t){this.events.push(['cancel',t]);}}
 class Node{constructor(kind){this.kind=kind;this.out=new Set();c.made.push(this);}connect(n){this.out.add(n);return n;}disconnect(n){if(n)this.out.delete(n);else this.out.clear();}}
 c.createGain=()=>Object.assign(new Node('gain'),{gain:new Param(1)});
 c.createDelay=max=>Object.assign(new Node('delay'),{delayTime:new Param(0),max});
 c.createBiquadFilter=()=>Object.assign(new Node('filter'),{frequency:new Param(350),Q:new Param(1),type:'lowpass'});
 c.createConvolver=()=>new Node('convolver');
 return c;
}
function flow(c){
 const e={ctx:c,bpm:64,performance:{space:0},filter:c.createBiquadFilter(),verb:c.createConvolver(),wet:c.createGain(),dry:c.createGain(),
  echo:c.createDelay(32),echoTone:c.createBiquadFilter(),feedback:c.createGain(),echoWet:c.createGain(),
  setPerformance(p){this.performance=p;this.rooms=(this.rooms??0)+1;},update(){this.syncDelayTime();},syncDelayTime(){this.glided=true;}};
 e.echoTone.frequency.value=3100;e.feedback.gain.value=.36;e.dry.gain.value=.7;
 e.filter.connect(e.verb);e.filter.connect(e.echo);e.filter.connect(e.dry);e.echo.connect(e.echoTone);e.echoTone.connect(e.feedback);
 e.feedback.connect(e.echo);e.echo.connect(e.echoWet);e.echoWet.connect(e.verb);e.verb.connect(e.wet);
 return e;
}
const c=context(),engine=flow(c),base=c.made.length,audio={engine,playing:true,settings:normalizeSettings({})},space=new Space(audio);
const step=(seconds,dt=1/60)=>{for(let t=0;t<seconds;t+=dt){c.currentTime+=dt;space.tick(dt);}};
space.attach();
const built=c.made.length;
space.attach();assert.equal(c.made.length,built,'one graph per context');
assert.equal(built-base,13,'two sends, two high-passes, two Undercurrent gains, two gates, two outputs and a twin delay, tone and feedback');
assert.ok(!engine.filter.out.has(engine.verb)&&!engine.filter.out.has(engine.echo)&&!engine.echo.out.has(engine.echoWet),'Flow sends reroute through Drift');
assert.ok(engine.echo.out.has(engine.echoTone)&&engine.echoTone.out.has(engine.feedback),'Flow echo loop intact');
assert.ok(engine.bed&&engine.bed.out.has(engine.dry),'Undercurrent bus');
const [A,B]=space.lines;
const time=delaySeconds(64,1,.75);
assert.equal(A.time,time);assert.equal(B.time,time);assert.equal(engine.echoTimeValue,time);
space.tick(0);
near(engine.wet.gain.value,.65*.9,1e-4,'wet return');near(engine.echoWet.gain.value,.35*.7,1e-4,'echo return');
assert.equal(engine.dry.gain.value,.7);

// Opening is quick. Closing is slow on the returns, and the sends carry the new
// mix at once so tails dissolve instead of ducking.
space.edit({x:1,y:1});step(.3);
assert.ok(space.follow.reverb>reverbLevel(1)*.84*.97&&space.follow.delay>delayLevel(1)*.88*.97,'opens within a few hundred ms');
space.revert();step(.4);
const s0=space.follow.reverb,send=space.graph.verbSend.gain.value;
assert.ok(s0>.9,'the reverb return still holds the tail');
near(send*s0,space.target.reverb,.02,'new sound already hears the saved mix');
step(7);near(space.follow.reverb,.65,.01,'settles');near(space.graph.verbSend.gain.value,1,.01);
// Every gain move is an exponential approach. Nothing jumps.
for(const node of [engine.wet,engine.echoWet,engine.dry,space.graph.verbSend,space.graph.echoSend])
 assert.ok(node.gain.events.every(([kind])=>kind==='target'),'no steps on gain');
assert.ok(engine.rooms>1&&engine.performance.space<.01,'Flow performance room carries the far reverb and returns');

// ── Divisions and tempo hand off between lines. A line holding sound is never retimed. ──
const quiet=line=>line.delay.delayTime.events.length;
space.set({division:.5});
assert.equal(space.active,1);near(B.time,delaySeconds(64,1,.5),1e-9);
assert.deepEqual(B.delay.delayTime.events.at(-1).slice(0,2),['set',B.time],'idle line set while silent');
assert.ok(A.gate.gain.value===0&&B.gate.gain.value===1,'input crossfade');
const aEvents=quiet(A);
step(.3);
space.set({division:1.5});
assert.equal(space.active,1,'old line still rings: wait');assert.ok(space.pending.flushed);
assert.equal(A.out.gain.value,0);assert.equal(A.feedback.gain.value,0);
space.set({division:2});assert.equal(space.pending.time,delaySeconds(64,1,2),'latest wins');
assert.equal(quiet(A),aEvents,'no retime while emptying');
step(delaySeconds(64,1,.75)+.1);
assert.equal(space.active,0);near(A.time,delaySeconds(64,1,2),1e-9);assert.equal(A.out.gain.value,1);
assert.equal(engine.echoTimeValue,A.time);
// Back to the sounding time cancels a wait and lets the idle line ring again.
step(.2);space.set({division:3});assert.ok(space.pending?.flushed);
space.set({division:2});assert.equal(space.pending,null);assert.equal(B.out.gain.value,1);
// Tempo: hand off too. No delay time is ever glided.
engine.glided=false;engine.bpm=80;engine.update();
assert.ok(!engine.glided,'Flow glide replaced');
step(6);assert.equal(engine.echoTimeValue,delaySeconds(80,1,2));
for(const line of space.lines)assert.ok(line.delay.delayTime.events.every(([kind])=>kind!=='target'),'no pitch glides');
const made=c.made.length;
for(let i=0;i<40;i++){space.set({division:divisions[i%11].beats});step(.05);engine.bpm=60+i;engine.update();}
assert.equal(c.made.length,made,'changes never build nodes');

// ── Temporary swell ──
space.reset();step(4);
const saved={...space.saved};
assert.ok(space.begin('a'));assert.ok(!space.begin('b'),'one swell at a time');assert.ok(!space.edit({x:0}),'no edit during a swell');
near(space.position().x,saved.x,1e-9,'no jump on activation');
space.nudge(.3,.2);near(space.position().x,saved.x+.3,1e-9,'relative');
space.nudge(2,2);assert.deepEqual(space.position(),{x:1,y:1});
space.nudge(-.1,0);near(space.position().x,.9,1e-9,'reversing at a limit responds at once');
assert.deepEqual(audio.settings.space,{...home('stillwater')},'a swell never changes saved settings');
assert.ok(space.end('a'));
let last=space.position(),overshoot=false,t=0;
while(space.returning&&t<5){step(1/60);t+=1/60;const p=space.position();if(p.x<saved.x-1e-6||p.y<saved.y-1e-6)overshoot=true;last=p;}
assert.ok(!overshoot,'critically damped return');assert.ok(t>.8&&t<3.5,'a graceful return: '+t.toFixed(2)+' s');
assert.deepEqual(space.position(),saved);
// Interrupted return: a new swell starts from what is heard.
space.begin('a');space.nudge(.5,.3);space.end('a');step(.25);
const mid=space.position();assert.ok(mid.x>saved.x+.05);
space.begin('b');assert.deepEqual(space.position(),mid,'re-entry keeps the current sound');
space.cancel(true);assert.deepEqual(space.position(),saved,'snap only when silent');
// Pad edit and commit.
assert.ok(space.edit({x:.2,y:.9}));assert.ok(!space.begin('c'),'no swell during an edit');
assert.deepEqual(audio.settings.space,home('stillwater'),'nothing saved mid-drag');
space.commit();assert.equal(audio.settings.space.delay,20);assert.equal(audio.settings.space.reverb,90);
space.edit({feedback:80});space.revert();assert.equal(audio.settings.space.feedback,50,'cancelled drag reverts');
space.edit({feedback:80});space.commit();assert.equal(audio.settings.space.feedback,80);

// ── Soundscape changes through DriftAudio ──
{
 const page=createPage(),eng=createEngine(page,{fail:new Set(['bells'])}),a=new DriftAudio({space:{delay:12,reverb:34}},()=>{},eng,page.timer);
 await a.start();
 assert.equal(a.settings.space.delay,12,'saved mix restored on load');
 await a.select('nightgarden');
 assert.deepEqual(a.settings.space,home('nightgarden'),'a successful change adopts its mix');
 a.space.set({delay:5});
 await a.select('glasshouse');
 assert.equal(a.settings.soundscape,'nightgarden');assert.equal(a.settings.space.delay,5,'a failed change keeps the playable mix');
 a.space.begin('x');a.pause();assert.equal(a.space.owner,null,'pause ends a swell');
}

// ── Instrument: ownership, cancellation, persistence ──
const page=createPage(),{doc,main,win,handle,pad}=page,eng=createEngine(page);
const motes=[],world={welcome(){},resize(){},dispose(){},interrupt(){},frame(){return motes;}};
const d=mount({...page,engine:eng,makeCurrent:()=>world}),a=d.audio,fx=a.space;
const ev=(target,type,id,x,y,extra={})=>target.dispatch(type,{pointerId:id,pointerType:extra.type??(id===1?'mouse':'touch'),isPrimary:extra.primary??id<=2,button:0,clientX:x,clientY:y,...extra});
const key=(type,k,extra={})=>doc.dispatch(type,{key:k,...extra});
const stored=()=>JSON.parse(page.storage.getItem(settingsKey)??'{}');const savedSpace=()=>stored().space??home('stillwater');
ev(handle,'pointerdown',5,30,300);ev(handle,'pointermove',5,90,250);assert.equal(fx.owner,null,'nothing before playing');ev(handle,'pointerup',5,90,250);
await a.start();page.tick();
// A tap on the handle reveals the controls without changing the room.
doc.body.classList.add('receded');
ev(handle,'pointerdown',3,30,300);ev(handle,'pointermove',3,36,302);ev(handle,'pointerup',3,36,302);
assert.ok(!doc.body.classList.contains('receded'));assert.equal(fx.owner,null);
// One hand gathers, the other swells. Crossing controls never changes either role.
ev(main,'pointerdown',2,600,300);assert.equal(d.state.held,2);
const x0=d.state.x;
ev(handle,'pointerdown',3,30,300,{primary:false});
ev(handle,'pointermove',3,38,300,{primary:false});assert.equal(fx.owner,null,'below the arming distance');
ev(handle,'pointermove',3,50,300,{primary:false});assert.equal(fx.owner,3,'armed');
const start=fx.position();
ev(handle,'pointermove',3,130,240,{primary:false});
assert.ok(fx.position().x>start.x&&fx.position().y>start.y,'right adds delay, up adds reverb');
assert.equal(d.state.x,x0,'the field stays with its own finger');
ev(main,'pointermove',2,620,320);assert.equal(d.state.x,.62,'gathering continues');assert.equal(d.state.effects,3);
ev(handle,'pointerup',3,130,240);assert.ok(fx.returning,'returns on release');assert.equal(d.state.held,2);
ev(main,'pointerup',2,620,320);
for(let i=0;i<180;i++)page.tick();
assert.deepEqual(fx.position(),fx.saved,'back to the saved mix');
assert.deepEqual(savedSpace(),home('stillwater'),'swells are never stored');
// The handle first, then a scene touch still gathers.
ev(handle,'pointerdown',7,30,300,{primary:true});ev(handle,'pointermove',7,60,300,{primary:true});ev(handle,'pointermove',7,110,260,{primary:true});
ev(main,'pointerdown',8,500,300,{primary:false});assert.equal(d.state.held,8,'a second finger in the scene gathers');
// A third finger in the scene performs harmony as in 6.3.
ev(main,'pointerdown',9,700,300,{primary:false});assert.equal(d.state.radial,9);
ev(main,'pointermove',9,700,200,{primary:false});assert.ok(a.harmony.held,'harmony with gather and swell together');
ev(main,'pointerup',9,700,200);ev(main,'pointerup',8,500,300);
ev(handle,'lostpointercapture',7,60,300);assert.equal(fx.owner,null,'capture loss ends a swell');assert.ok(fx.returning);
// Every interruption returns the room.
for(const cancel of [()=>win.dispatch('blur'),()=>win.dispatch('orientationchange'),()=>page.settings.dispatch('click'),()=>key('keydown','Escape')]){
 ev(handle,'pointerdown',11,30,300);ev(handle,'pointermove',11,80,260);assert.equal(fx.owner,11);
 cancel();assert.equal(fx.owner,null,'interruption '+cancel);
 if(!page.panel.hidden)key('keydown','Escape');
 ev(handle,'pointerup',11,80,260);
}
// E with the mouse: the field holds still and the next path does not sweep.
ev(main,'pointermove',1,400,300);const fieldX=d.state.x;
key('keydown','e');assert.equal(fx.owner,'mouse');
ev(main,'pointermove',1,520,220);assert.equal(d.state.x,fieldX);assert.ok(fx.position().x>fx.saved.x);
ev(main,'pointerdown',1,520,220);assert.equal(d.state.held,null,'a press while E never gathers');ev(main,'pointerup',1,520,220);
key('keydown','h');assert.equal(d.state.radial,null,'the mouse already shapes the room');
key('keyup','e');assert.equal(fx.owner,null);
ev(main,'pointermove',1,524,222);assert.equal(d.state.x,fieldX,'incidental movement after E is ignored');
for(let i=0;i<240;i++)page.tick();
// E while H plays harmony with the mouse: the arrows shape the room.
key('keydown','h');assert.equal(d.state.radial,'mouse');
key('keydown','e');assert.equal(fx.owner,'key');
const before=fx.position().x;key('keydown','ArrowRight');for(let i=0;i<20;i++)page.tick();key('keyup','ArrowRight');
assert.ok(fx.position().x>before,'arrows shape the room');assert.equal(d.state.x,fieldX,'and leave the field');
key('keyup','e');key('keyup','h');
// E never fires from a control, and repeats are ignored.
page.inputs.bpm.dispatch('keydown',{key:'e'});assert.equal(fx.owner,null);
// Pad: drag commits on release, cancel reverts, double-tap restores the soundscape mix.
ev(pad,'pointerdown',4,90,475);ev(pad,'pointermove',4,92,476);assert.ok(!fx.editing,'small wobble does nothing');
ev(pad,'pointermove',4,150,450);assert.ok(fx.editing);
assert.deepEqual(savedSpace(),home('stillwater'),'nothing saved during a drag');
ev(pad,'pointerup',4,150,450);
const kept=savedSpace();assert.ok(kept.delay>90&&kept.reverb>70,'committed and stored');
ev(pad,'pointerdown',4,40,500);ev(pad,'pointermove',4,60,470);ev(pad,'pointercancel',4,60,470);
assert.deepEqual(savedSpace(),kept);assert.deepEqual(a.settings.space,kept,'cancel reverts');
ev(pad,'pointerdown',6,60,470,{timeStamp:1000});ev(pad,'pointerup',6,60,470,{timeStamp:1080});
ev(pad,'pointerdown',6,62,471,{timeStamp:1250});ev(pad,'pointerup',6,62,471,{timeStamp:1300});
assert.deepEqual(savedSpace(),home('stillwater'),'double-tap resets and stores');
// Keyboard on the focused pad. The arrows change the mix, not the field.
pad.dispatch('keydown',{key:'ArrowUp',shiftKey:true});
assert.equal(savedSpace().reverb,home('stillwater').reverb+10);assert.equal(d.state.x,fieldX);
// Pinning is independent of the ribbon.
doc.getElementById('spacePin').dispatch('click');assert.equal(stored().spacePinned,true);assert.notEqual(stored().pinned,true);
assert.equal(doc.getElementById('spacePad').getAttribute('aria-valuetext').startsWith('Delay'),true);
// Hidden pages end the swell and suspend.
ev(handle,'pointerdown',12,30,300);ev(handle,'pointermove',12,80,260);
doc.hidden=true;doc.dispatch('visibilitychange');assert.equal(a.state,'suspended');assert.equal(fx.owner,null);
assert.deepEqual(fx.position(),fx.saved,'no lingering override');
d.destroy();
console.log('Drift effects mapping, smoothing, divisions, feedback, swells, ownership, cancellation, soundscapes, reset and persistence passed');
