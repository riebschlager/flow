import {createCamera} from './camera.js?rev=2';
import {createRadial} from './radial.js?rev=drift-124';
import {createSpace} from './space.js?rev=drift-124';
import {createRibbon} from './ribbon.js?rev=drift-124';
import {activeTips,createField} from './field.js?rev=drift-127';
import {createCurrent} from './tunnel.js?rev=drift-127';
import {DriftAudio} from './audio.js?rev=drift-124';
import {names,loadSettings,saveSettings,multiplier} from './settings.js?rev=drift-124';

const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
const controls='a,button,input,select,textarea,summary,label,[contenteditable],#panel,#spacePad';
export const edge={top:64,bottom:92,dwell:.42},recede={first:5.2,again:3.2};
const qualities=[1,.85,.72,.6];

// Keyboard travel in CSS pixels. Ease in over ~160 ms and settle over ~100 ms.
// Diagonals keep the same speed. Frame-rate independent up to integration error.
export function steer(v,ix,iy,dt,size){
 const len=Math.hypot(ix,iy),top=.62*size,tx=len?ix/len*top:0,ty=len?iy/len*top:0;
 const k=1-Math.exp(-dt/(len?.16:.1)),vx=v.vx,vy=v.vy;
 v.vx+=(tx-v.vx)*k;v.vy+=(ty-v.vy)*k;
 if(!len&&Math.hypot(v.vx,v.vy)<4){v.vx=v.vy=0;}
 return [(vx+v.vx)*dt/2,(vy+v.vy)*dt/2];
}

export function mount({doc=document,win=window,storage=globalThis.localStorage,engine,timer=globalThis,makeCurrent=createCurrent}={}){
 const $=id=>doc.getElementById(id),main=doc.querySelector('main'),field=$('field'),body=doc.body;
 const hint=$('hint'),listen=$('listen'),panel=$('panel'),settingsButton=$('settings'),reveal=$('reveal');
 const system=win.matchMedia?.('(prefers-reduced-motion: reduce)')??{matches:false};
 const life=new AbortController(),on=(target,type,fn,options={})=>target?.addEventListener(type,fn,{...options,signal:life.signal});
 const settings=loadSettings(storage);
 let x=.5,y=.5,last=0,started=false,current=null,bounds={left:0,top:0,width:win.innerWidth,height:win.innerHeight};
 let raf=0,flow=1,settled=false,destroyed=false,held=null,shift=false,source=null,hover=false,edgeSince=null,pointer=null,hideAt=0,wasPlaying=false;
 const pressed=new Set(),velocity={vx:0,vy:0},perf={frames:0,sum:0,level:0,good:0,hold:0};

 const gesture=createField((px,voice,level,hit)=>{
  if(!light)field.animate?.([{borderColor:'#fff4dcaa',boxShadow:'0 0 44px #ffa67744,inset 0 0 34px #ffce9844'},{}],{duration:1200,easing:'ease-out'});
  audio.contact(px,voice,level,hit,note=>current?.remember(hit,note,audio.engine));
 },hit=>light?.flash(hit,win.performance.now()));
 const audio=new DriftAudio(settings,changed,engine,timer);
 audio.onSequence=persist;
 const ribbon=createRibbon({audio,$,on,doc,show,persist,blocked:()=>!panel.hidden});
 const radial=createRadial({audio,ribbon,root:$('radial'),body,back:$('back'),settings:settingsButton,listen});
 // Effects: a pad for the mix to keep, a handle and E for a temporary swell.
 const space=createSpace({audio,$,on,doc,win,body,show,persist,bounds:()=>bounds,reduced:()=>reduced(),others:()=>{ribbon.browser?.close();closePanel(false);}});
 const reduced=()=>audio.settings.motion==='reduce'||audio.settings.motion==='system'&&system.matches;
 const now=()=>audio.engine.ctx?.currentTime??0;

 // Camera status stays outside the fading header and the saved settings.
 const bar=$('cameraBar'),action=$('cameraAction'),cameraDismiss=$('cameraDismiss');
 let light=null;
 let cameraError=false,previousState=audio.state;
 const ordinaryHint='Move through the lights. Hold to gather.';
 const fingerHint='Brush the lights with your fingertips.';
 function cameraMode(next){
  light?.dispose();
  light=next;
  field.hidden=!!light;
  gesture.reset(!light&&audio.playing);
  if(held!==null)roles.set(held,'ignored');
  held=fieldType=source=null;
  shift=false;pressed.clear();velocity.vx=velocity.vy=0;
  if(audio.state==='idle'||audio.state==='loading'||audio.playing)hint.textContent=light?fingerHint:ordinaryHint;
  main.setAttribute('aria-describedby',light?'handKeys':'keys');
  body.classList.toggle('fingerplay',!!light);
 }
 function cameraState(state,message){
  cameraError=state==='error';
  if(light&&(cameraError||state==='off'))cameraMode(null);
  bar.hidden=state==='off';
  body.classList.toggle('camera-visible',!bar.hidden);
  $('cameraInvite').hidden=!bar.hidden;
  cameraDismiss.hidden=!cameraError;
  action.textContent=cameraError?'Retry camera':'Turn camera off';
  $('cameraStatus').textContent=message??'';
 }
 const camera=createCamera({win,doc,notify:cameraState,
  load:async()=> (await import('./hand-light.js?rev=2')).createHandLight,
  ready:create=>{cameraMode(create(main,win));},
  observe:sample=>light.update(sample,bounds,win.performance.now())
 });
 function enableCamera(){
  closePanel(false);
  camera.start();
  action.focus();
 }
 on($('cameraEnable'),'click',enableCamera);
 on(action,'click',()=>{
  if(cameraError)return enableCamera();
  camera.stop();
  main.focus();
 });
 on(cameraDismiss,'click',()=>{cameraState('off');main.focus();});

 // ── Transport ──
 const labels={idle:'Begin listening',loading:'Loading sounds · Cancel',playing:'Pause',paused:'Resume',suspended:'Resume',error:'Try again'};
 function changed(state){
  if(previousState!==state&&(state==='paused'||state==='suspended'))camera.stop();
  previousState=state;
  ribbon.sync();space.sync();
  listen.textContent=labels[state];
  listen.classList.toggle('quiet',state==='playing'||state==='loading'&&started);
  hint.textContent=state==='error'?audio.notice||'Sound could not load. Try again.':state==='paused'&&audio.notice?audio.notice
   :state==='paused'?'Paused. The current waits.':state==='suspended'?'Paused while you were away.':light?fingerHint:ordinaryHint;
  body.classList.toggle('playing',audio.playing);
  body.classList.toggle('started',started||audio.playing);
  if(wasPlaying&&!audio.playing){
   // Any interruption: forget queued contacts, release the hand and let light fade with the sound.
   release();gesture.reset();current?.interrupt(now());
  }
  if(audio.playing&&!started){started=true;x=y=.5;place();current?.welcome();}
  if(audio.playing&&!wasPlaying){if(doc.activeElement===listen)main.focus();schedule(settled?recede.again:recede.first);settled=true;}
  if(!audio.playing)show();
  wasPlaying=audio.playing;
  showSettings();persist();
 }
 // Store only what is committed. A soundscape still loading or one that failed is never saved.
 let saved=JSON.stringify(audio.settings);
 function persist(){const next=JSON.stringify(audio.settings);if(next!==saved&&saveSettings(audio.settings,storage))saved=next;}
 const toggle=()=>audio.active?audio.pause():audio.start();
 on(listen,'click',toggle);

 // ── Interface: recede while playing, return on intent ──
 function show(){body.classList.remove('receded');if(audio.playing)schedule(recede.again);}
 function schedule(delay){hideAt=timerNow()+delay;}
 function timerNow(){return (win.performance?.now?.()??Date.now())/1000;}
 function engaged(){
  const active=doc.activeElement,ui=active&&active!==body&&active!==main&&active.closest?.('header,footer');
  return ribbon.engaged()||space.engaged()||!panel.hidden||hover||edgeSince!==null||ui&&active.matches?.(':focus-visible');
 }
 function conceal(){
  if(!audio.playing||body.classList.contains('receded'))return;
  if(engaged()){schedule(recede.again);return;}
  body.classList.add('receded');
 }
 on(reveal,'click',e=>{e.stopPropagation();show();});
 for(const part of [doc.querySelector('header'),doc.querySelector('footer')]){
  on(part,'focusin',show);
  on(part,'pointerenter',e=>{if(e.pointerType==='mouse'&&!body.classList.contains('receded'))hover=true;});
  on(part,'pointerleave',()=>{hover=false;});
 }

 // ── Settings ──
 const fields={soundscape:$('soundscape'),bpm:$('bpm'),density:$('density'),travel:$('travel'),volume:$('volume'),motion:$('motion')};
 for(const [key,name] of Object.entries(names))fields.soundscape.add(new win.Option(name,key));
 function showSettings(){
  const s=audio.settings,shown={...s,soundscape:audio.target??s.soundscape,density:Math.round(s.density*100),travel:Math.round(s.travel*100)};
  for(const [key,input] of Object.entries(fields))if(input&&doc.activeElement!==input||key==='soundscape')input.value=shown[key];
  const text={tempo:s.bpm+' BPM',level:s.volume+'%',crowd:multiplier(s.density),pace:multiplier(s.travel)};
  for(const [id,value] of Object.entries(text))$(id).value=$(id).textContent=value;
  fields.density.setAttribute('aria-valuetext',multiplier(s.density)+' density');
  fields.travel.setAttribute('aria-valuetext',multiplier(s.travel)+' travel speed');
  fields.motion.options[0].textContent=`Match device (${system.matches?'on':'off'})`;
  const status=$('soundStatus'),retry=$('retry');
  status.textContent=audio.target?`Gathering ${names[audio.target]}…`:audio.failed?audio.failed.message:'';
  retry.hidden=!audio.failed;
  body.classList.toggle('swapping',!!audio.target);
 }
 on(panel,'input',e=>{
  const key=Object.keys(fields).find(k=>fields[k]===e.target);
  if(!key)return;
  const raw=e.target.value,value=key==='soundscape'||key==='motion'?raw:key==='density'||key==='travel'?raw/100:+raw;
  audio.configure({[key]:value});
  current?.tune(audio.settings);
  showSettings();persist();
 });
 on($('retry'),'click',()=>{audio.retry();showSettings();});
 function openPanel(focus){
  ribbon.browser?.close();space.closeSheet();panel.hidden=false;settingsButton.setAttribute('aria-expanded','true');body.classList.add('tuning');
  release();show();
  if(focus)fields.soundscape.focus();
 }
 function closePanel(restore){
  if(panel.hidden)return;
  panel.hidden=true;settingsButton.setAttribute('aria-expanded','false');body.classList.remove('tuning');
  if(restore)settingsButton.focus();
  schedule(recede.again);
 }
 on(settingsButton,'click',e=>panel.hidden?openPanel(e.detail===0):closePanel(false));
 // Pressing another control also closes the panel. Touch browsers do not always move focus.
 on(doc,'pointerdown',e=>{if(!panel.hidden&&!e.target?.closest?.('.tune')&&!main.contains(e.target))closePanel(false);},{capture:true});
 on(doc.querySelector('header'),'focusout',e=>{
  if(!panel.hidden&&e.relatedTarget&&!panel.contains(e.relatedTarget)&&e.relatedTarget!==settingsButton)closePanel(false);
 });

 // ── Field input ──
 function place(){field.style.left=x*100+'%';field.style.top=y*100+'%';}
 place();
 // Capture locks the role selected on down. Controls (including future
 // effects handles) own their own presses outside main.
 const roles=new Map();
 let fieldType=null,mouse=null,pickup=null;
 function capture(e,role){
  roles.set(e.pointerId,role);
  try{main.setPointerCapture?.(e.pointerId);}catch{}
 }
 function dismiss(cancel){
  if(radial.owner==='mouse'){
   pickup=mouse;pointer=edgeSince=null;
  }
  if(typeof radial.owner==='number')roles.set(radial.owner,'ignored');
  radial.close(cancel);
 }
 function release(){
  dismiss(true);ribbon.cancel();
  if(space.owner==='mouse')pickup=mouse;
  space.cancel();roles.clear();held=fieldType=null;
  pointer=edgeSince=null;shift=false;pressed.clear();velocity.vx=velocity.vy=0;
  gesture.relocate();
 }
 function switchTo(kind){if(source!==kind){source=kind;gesture.relocate();}}
 function move(e){
  x=Math.min(1,Math.max(0,(e.clientX-bounds.left)/bounds.width));y=Math.min(1,Math.max(0,(e.clientY-bounds.top)/bounds.height));place();
 }
 function local(e){return {x:e.clientX-bounds.left,y:e.clientY-bounds.top};}
 on(main,'pointermove',e=>{
  hover=false;
  const id=e.pointerId,role=roles.get(id),p=local(e);
  if(e.pointerType==='mouse')mouse=p;
  if(role==='ignored')return;
  if(id===radial.owner||e.pointerType==='mouse'&&radial.owner==='mouse'){
   radial.move(p.x,p.y);return;
  }
  if(e.pointerType==='mouse'&&space.owner==='mouse'){space.move(p.x,p.y);return;}
  if(light){pointer=e.pointerType==='mouse'&&!e.buttons?p:null;return;}
  if(role!=='field'){
   if(held!==null||e.pointerType==='touch'||e.buttons||e.isPrimary===false)return;
   if(pickup){
    if(Math.hypot(p.x-pickup.x,p.y-pickup.y)<8)return;
    gesture.relocate();pickup=null;
   }
  }
  switchTo('pointer');move(e);
  pointer=e.pointerType==='mouse'&&!e.buttons?p:null;
 });
 on(main,'pointerenter',e=>{if(!light&&e.pointerType==='mouse'&&held===null)gesture.relocate();});
 on(main,'pointerleave',e=>{
  if(e.pointerType==='mouse'){pointer=edgeSince=null;if(!e.relatedTarget&&radial.owner==='mouse')dismiss(true);}
 });
 // Hover has no pointer capture. Keep H continuous over visible controls,
 // but let an actual press there end performance before the control acts.
 on(doc,'pointermove',e=>{
  if(e.pointerType!=='mouse'||main.contains(e.target)||e.buttons)return;
  mouse=local(e);
  if(radial.owner==='mouse')radial.move(mouse.x,mouse.y);
  if(space.owner==='mouse')space.move(mouse.x,mouse.y);
 });
 on(doc,'pointerdown',e=>{
  if(e.pointerType==='mouse'&&!main.contains(e.target)&&radial.owner==='mouse')dismiss(false);
  if(e.pointerType==='mouse'&&!main.contains(e.target)&&space.owner==='mouse'){pickup=mouse;space.close();}
 },{capture:true});
 on(main,'pointerdown',e=>{
  if(e.button!==0||roles.has(e.pointerId))return;
  const id=e.pointerId,p=local(e);
  if(ribbon.browser?.open||space.sheet||!panel.hidden){
   capture(e,'ignored');ribbon.browser?.close();space.closeSheet();closePanel(false);gesture.relocate();return;
  }
  if(e.pointerType==='mouse'){
   mouse=p;
   if(radial.owner==='mouse'){capture(e,'harmony');return;}
   // A press while E shapes the room never starts a gather.
   if(space.owner==='mouse'){capture(e,'effects');return;}
  }
  if(light){
   const play=e.pointerType==='touch'&&[...roles.values()].includes('anchor')&&!body.classList.contains('lost')&&radial.open(id,p.x,p.y,bounds.width,bounds.height);
   capture(e,play?'harmony':e.pointerType==='touch'?'anchor':'ignored');return;
  }
  if(held!==null){
   const play=e.pointerType==='touch'&&fieldType==='touch'&&!body.classList.contains('lost')&&radial.open(id,p.x,p.y,bounds.width,bounds.height);
   capture(e,play?'harmony':'ignored');return;
  }
  // A finger already on the ribbon, the pad or the Effects handle leaves the scene free to gather.
  if(e.isPrimary===false&&!ribbon.touching&&!space.touching&&radial.owner===null){capture(e,'ignored');return;}
  if(e.pointerType!=='mouse'||pickup||source!=='pointer')gesture.relocate();
  pickup=pointer=edgeSince=null;source='pointer';held=id;fieldType=e.pointerType;
  capture(e,'field');move(e);
 });
 function lift(e){
  const id=e.pointerId,role=roles.get(id);
  if(!role)return;
  const cancel=e.type!=='pointerup';
  if(id===radial.owner||role==='harmony'&&radial.owner==='mouse'&&cancel)dismiss(cancel);
  if(id===held){held=fieldType=null;if(cancel)gesture.relocate();}
  if(role==='ignored'&&held===null)gesture.relocate();
  roles.delete(id);
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(doc,type,lift);
 on(main,'contextmenu',e=>e.preventDefault());
 on($('browse'),'click',()=>dismiss(true),{capture:true});
 // ── Keyboard ──
 on(doc,'keydown',e=>{
  if(e.key==='Escape'){
   if(radial.owner!==null){e.preventDefault();dismiss(true);}
   else if(space.owner!==null){e.preventDefault();if(space.owner==='mouse')pickup=mouse;if(typeof space.owner==='number')space.cancel();else space.close(true);}
   else if(!panel.hidden){e.preventDefault();closePanel(true);}
   else if(body.classList.contains('receded')){e.preventDefault();show();}
   return;
  }
  if(e.metaKey||e.ctrlKey||e.altKey||e.target?.closest?.(controls))return;
  if(e.key==='h'||e.key==='H'){
   if(e.repeat||!panel.hidden||fieldType==='mouse'||space.owner==='mouse'||[...roles.values()].includes('harmony')||body.classList.contains('lost'))return;
   const p=mouse??{x:x*bounds.width,y:y*bounds.height};
   if(radial.open('mouse',p.x,p.y,bounds.width,bounds.height)){
    pointer=edgeSince=null;e.preventDefault();
   }
  }
  else if(e.key==='e'||e.key==='E'){
   if(e.repeat||!panel.hidden||space.owner!==null||body.classList.contains('lost')||!audio.playing)return;
   // The mouse belongs to whichever hold took it first. A mouse already gathering
   // or playing H leaves E to the arrow keys.
   const free=mouse&&radial.owner!=='mouse'&&fieldType!=='mouse';
   if(space.open(free?'mouse':'key',free?mouse:{x:x*bounds.width,y:y*bounds.height})){
    e.preventDefault();pointer=edgeSince=null;
    if(!free)velocity.vx=velocity.vy=0;
   }
  }
  else if(arrows[e.key]&&(!light||space.owner!==null)){e.preventDefault();pressed.add(e.key);if(space.owner!=='mouse'&&space.owner!=='key')switchTo('key');}
  else if(e.key==='Shift'&&!light&&panel.hidden)shift=true;
  else if(e.key===' '||e.code==='Space'){e.preventDefault();if(!e.repeat)toggle();}
 });
 on(doc,'keyup',e=>{if((e.key==='h'||e.key==='H'||e.code==='KeyH')&&radial.owner==='mouse')dismiss(false);
  if((e.key==='e'||e.key==='E'||e.code==='KeyE')&&(space.owner==='mouse'||space.owner==='key')){if(space.owner==='mouse')pickup=mouse;space.close();}pressed.delete(e.key);if(e.key==='Shift')shift=false;});
 // Never leave a gesture held while the window or the tab is elsewhere.
 on(win,'blur',release);

 // ── Lifecycle ──
 function loop(){if(!raf&&!destroyed&&!doc.hidden){last=0;raf=win.requestAnimationFrame(frame);}}
 function stop(){if(raf)win.cancelAnimationFrame(raf);raf=0;}
 function away(){camera.stop();stop();release();gesture.reset();audio.suspend();}
 function back(){if(destroyed)return;loop();if(audio.state==='suspended')audio.resume();}
 on(doc,'visibilitychange',()=>doc.hidden?away():back());
 on(win,'pagehide',e=>e.persisted?away():destroy());
 on(win,'pageshow',e=>{if(e.persisted)back();});
 function resize(e){
  const previous=bounds;
  bounds=main.getBoundingClientRect?.()??{left:0,top:0,width:win.innerWidth,height:win.innerHeight};
  if(e?.type==='orientationchange'||bounds.width!==previous.width||bounds.height!==previous.height){
   release();mouse=null;light?.reset(win.performance.now());
  }
  // Coordinates changed under the hand. Start a fresh path instead of sweeping across.
  gesture.relocate();current?.resize(bounds.width,bounds.height);space.resize();
 }
 on(win,'resize',resize);on(win.visualViewport,'resize',resize);on(win,'orientationchange',resize);
 let density=null;
 function watchDensity(){
  density=win.matchMedia?.(`(resolution: ${win.devicePixelRatio||1}dppx)`);
  on(density,'change',()=>{resize();watchDensity();},{once:true});
 }
 watchDensity();

 // Hold resolution first when a device falls behind. Hit testing never changes with it.
 function govern(dt,stamp){
  if(!(dt>0))return;
  perf.sum+=dt;
  if(++perf.frames<120)return;
  const mean=perf.sum/perf.frames;perf.frames=perf.sum=0;
  if(mean>1/42&&perf.level<qualities.length-1){perf.level++;perf.good=0;perf.hold=stamp+30;current.scale(qualities[perf.level]);}
  else if(mean<1/56&&perf.level&&stamp>perf.hold&&++perf.good>=3){perf.level--;perf.good=0;current.scale(qualities[perf.level]);}
 }
 function frame(stamp){
  raf=0;
  if(destroyed||doc.hidden)return;
  raf=win.requestAnimationFrame(frame);
  const dt=last?Math.min(.1,(stamp-last)/1000):0;last=stamp;
  const {width,height}=bounds;
  // While E is held the arrows shape the room and the field stays where it is.
  const shaping=space.owner==='mouse'||space.owner==='key';
  if(pressed.size||velocity.vx||velocity.vy){
   let ix=0,iy=0;
   for(const key of pressed){ix+=arrows[key][0];iy+=arrows[key][1];}
   const [dx,dy]=steer(velocity,ix,iy,dt,Math.min(width,height));
   if(shaping)space.steer(dx,dy);
   else if(!light){x=Math.min(.98,Math.max(.02,x+dx/width));y=Math.min(.98,Math.max(.02,y+dy/height));place();}
  }
  // Dwell at the top or bottom edge, never while holding, to ask for the controls.
  const atEdge=pointer&&held===null&&space.owner===null&&(pointer.y<edge.top||pointer.y>height-edge.bottom);
  if(!atEdge)edgeSince=null;
  else if(edgeSince===null)edgeSince=stamp/1000;
  else if(stamp/1000-edgeSince>edge.dwell&&body.classList.contains('receded'))show();
  if(audio.playing&&hideAt&&timerNow()>=hideAt){hideAt=0;conceal();}
  const gathering=(held!==null||shift)&&panel.hidden;
  field.classList.toggle('resting',(radial.owner==='mouse'||space.owner==='mouse')&&!gathering&&!pressed.size);
  const hand=gesture.position(x,y,width,height,gathering,dt);
  field.style.width=field.style.height=2*hand.r+'px';
  // Before the first note the current runs freely. Pause lets it come gently to rest.
  const goal=audio.playing||!started?1:0;
  flow+=(goal-flow)*(1-Math.exp(-dt/.35));
  if(!goal&&flow<.003)flow=0;
  if(audio.playing){audio.harmony.tick();ribbon.draw();}
  hand.radial=radial.draw(dt,reduced());
  if(audio.engine.ctx)audio.space.tick(dt);
  const room=audio.engine.ctx?space.draw(dt):null;
  if(light)hand.tips=activeTips(light.frame(stamp,bounds));
  const motes=current.frame(dt*flow,2*x-1,2*y-1,reduced(),hand,audio.playing?audio.chord():null,now(),audio.playing?audio.harmony.outlook():null,audio.playing?audio.settings.undercurrent/100:0,room);
  if(audio.playing)gesture.update(motes,hand,dt,now());
  if(flow)govern(dt,stamp/1000);
 }
 function destroy(){
  if(destroyed)return;
  destroyed=true;camera.stop();stop();life.abort();release();gesture.reset();audio.destroy();current?.dispose();
 }

 changed('idle');wasPlaying=false;
 try{
  current=makeCurrent(doc.querySelector('canvas'),audio.settings);
  on(doc.querySelector('canvas'),'webglcontextlost',e=>{e.preventDefault();release();body.classList.add('lost');});
  on(doc.querySelector('canvas'),'webglcontextrestored',()=>body.classList.remove('lost'));
  resize();loop();
 }catch(error){
  console.error(error);current=null;listen.hidden=true;field.hidden=true;reveal.hidden=true;body.classList.add('unsupported');
  hint.textContent='Drift needs WebGL 2 to draw the current. Turn on hardware acceleration, try another browser, or return to Flow.';
 }
 return {audio,get current(){return current;},destroy,
  space,get state(){return {radial:radial.owner,effects:space.owner,x,y,held,shift,source,flow,raf,started,receded:body.classList.contains('receded'),panel:!panel.hidden,quality:qualities[perf.level],destroyed};}};
}
