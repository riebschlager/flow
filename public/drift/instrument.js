import {createRibbon} from './ribbon.js?rev=drift-122';
import {createField} from './field.js?rev=drift-122';
import {createCurrent} from './tunnel.js?rev=drift-122';
import {DriftAudio} from './audio.js?rev=drift-122';
import {names,loadSettings,saveSettings,multiplier} from './settings.js?rev=drift-122';

const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
const controls='a,button,input,select,textarea,summary,label,[contenteditable],#panel';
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
 let raf=0,flow=1,settled=false,destroyed=false,held=null,swallow=null,shift=false,source=null,hover=false,edgeSince=null,pointer=null,hideAt=0,wasPlaying=false;
 const pressed=new Set(),velocity={vx:0,vy:0},perf={frames:0,sum:0,level:0,good:0,hold:0};

 const gesture=createField((px,voice,level,hit)=>{
  field.animate?.([{borderColor:'#fff4dcaa',boxShadow:'0 0 44px #ffa67744,inset 0 0 34px #ffce9844'},{}],{duration:1200,easing:'ease-out'});
  audio.contact(px,voice,level,hit,note=>current?.remember(hit,note,audio.engine));
 });
 const audio=new DriftAudio(settings,changed,engine,timer);
 audio.onSequence=persist;
 const ribbon=createRibbon({audio,$,on,doc,show,persist,blocked:()=>!panel.hidden});
 const reduced=()=>audio.settings.motion==='reduce'||audio.settings.motion==='system'&&system.matches;
 const now=()=>audio.engine.ctx?.currentTime??0;

 // ── Transport ──
 const labels={idle:'Begin listening',loading:'Loading sounds · Cancel',playing:'Pause',paused:'Resume',suspended:'Resume',error:'Try again'};
 function changed(state){
  ribbon.sync();
  listen.textContent=labels[state];
  listen.classList.toggle('quiet',state==='playing'||state==='loading'&&started);
  hint.textContent=state==='error'?audio.notice||'Sound could not load. Try again.':state==='paused'&&audio.notice?audio.notice
   :state==='paused'?'Paused. The current waits.':state==='suspended'?'Paused while you were away.':'Move through the lights. Hold to gather.';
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
  return ribbon.engaged()||!panel.hidden||hover||edgeSince!==null||ui&&active.matches?.(':focus-visible');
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
  ribbon.browser?.close();panel.hidden=false;settingsButton.setAttribute('aria-expanded','true');body.classList.add('tuning');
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
 function release(){ribbon.cancel();held=null;shift=false;pressed.clear();velocity.vx=velocity.vy=0;}
 function switchTo(kind){if(source!==kind){source=kind;gesture.relocate();}}
 function move(e){
  x=Math.min(1,Math.max(0,(e.clientX-bounds.left)/bounds.width));y=Math.min(1,Math.max(0,(e.clientY-bounds.top)/bounds.height));place();
 }
 on(main,'pointermove',e=>{
  hover=false;
  if((e.isPrimary===false&&held!==e.pointerId)||swallow===e.pointerId)return;
  if(e.pointerType==='touch'&&held!==e.pointerId)return;
  switchTo('pointer');move(e);
  pointer=e.pointerType==='mouse'&&!e.buttons?{x:e.clientX-bounds.left,y:e.clientY-bounds.top}:null;
 });
 on(main,'pointerenter',e=>{if(e.pointerType==='mouse')gesture.relocate();});
 on(main,'pointerleave',()=>{pointer=null;edgeSince=null;});
 on(main,'pointerdown',e=>{
  if(e.isPrimary===false&&(!ribbon.touching||held!==null))return;
  // An outside press closes the panel. It never also plays, moves or gathers.
  if(ribbon.browser?.open){swallow=e.pointerId;ribbon.browser.close();gesture.relocate();return;}
  if(!panel.hidden){swallow=e.pointerId;closePanel(false);gesture.relocate();return;}
  if(e.button!==0)return;
  if(e.pointerType!=='mouse')gesture.relocate();
  source='pointer';held=e.pointerId;
  try{main.setPointerCapture?.(held);}catch{}
  move(e);
 });
 const lift=e=>{
  if(swallow===e.pointerId){swallow=null;gesture.relocate();}
  if(held===e.pointerId)held=null;
  if(e.type==='pointercancel')gesture.relocate();
 };
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(main,type,lift);
 on(main,'contextmenu',e=>e.preventDefault());

 // ── Keyboard ──
 on(doc,'keydown',e=>{
  if(e.key==='Escape'){
   if(!panel.hidden){e.preventDefault();closePanel(true);}
   else if(body.classList.contains('receded')){e.preventDefault();show();}
   return;
  }
  if(e.metaKey||e.ctrlKey||e.altKey||e.target?.closest?.(controls))return;
  if(arrows[e.key]){e.preventDefault();pressed.add(e.key);switchTo('key');}
  else if(e.key==='Shift'&&panel.hidden)shift=true;
  else if(e.key===' '||e.code==='Space'){e.preventDefault();if(!e.repeat)toggle();}
 });
 on(doc,'keyup',e=>{pressed.delete(e.key);if(e.key==='Shift')shift=false;});
 // Never leave a gesture held while the window or the tab is elsewhere.
 on(win,'blur',()=>{release();gesture.relocate();});

 // ── Lifecycle ──
 function loop(){if(!raf&&!destroyed&&!doc.hidden){last=0;raf=win.requestAnimationFrame(frame);}}
 function stop(){if(raf)win.cancelAnimationFrame(raf);raf=0;}
 function away(){stop();release();gesture.reset();audio.suspend();}
 function back(){if(destroyed)return;loop();if(audio.state==='suspended')audio.resume();}
 on(doc,'visibilitychange',()=>doc.hidden?away():back());
 on(win,'pagehide',e=>e.persisted?away():destroy());
 on(win,'pageshow',e=>{if(e.persisted)back();});
 function resize(){
  bounds=main.getBoundingClientRect?.()??{left:0,top:0,width:win.innerWidth,height:win.innerHeight};
  // Coordinates changed under the hand. Start a fresh path instead of sweeping across.
  gesture.relocate();current?.resize(bounds.width,bounds.height);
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
  if(pressed.size){
   let ix=0,iy=0;
   for(const key of pressed){ix+=arrows[key][0];iy+=arrows[key][1];}
   const [dx,dy]=steer(velocity,ix,iy,dt,Math.min(width,height));
   x=Math.min(.98,Math.max(.02,x+dx/width));y=Math.min(.98,Math.max(.02,y+dy/height));place();
  }else if(velocity.vx||velocity.vy){
   const [dx,dy]=steer(velocity,0,0,dt,Math.min(width,height));
   x=Math.min(.98,Math.max(.02,x+dx/width));y=Math.min(.98,Math.max(.02,y+dy/height));place();
  }
  // Dwell at the top or bottom edge, never while holding, to ask for the controls.
  const atEdge=pointer&&held===null&&(pointer.y<edge.top||pointer.y>height-edge.bottom);
  if(!atEdge)edgeSince=null;
  else if(edgeSince===null)edgeSince=stamp/1000;
  else if(stamp/1000-edgeSince>edge.dwell&&body.classList.contains('receded'))show();
  if(audio.playing&&hideAt&&timerNow()>=hideAt){hideAt=0;conceal();}
  const gathering=(held!==null||shift)&&panel.hidden;
  const hand=gesture.position(x,y,width,height,gathering,dt);
  field.style.width=field.style.height=2*hand.r+'px';
  // Before the first note the current runs freely. Pause lets it come gently to rest.
  const goal=audio.playing||!started?1:0;
  flow+=(goal-flow)*(1-Math.exp(-dt/.35));
  if(!goal&&flow<.003)flow=0;
  if(audio.playing){audio.harmony.tick();ribbon.draw();}
  const motes=current.frame(dt*flow,2*x-1,2*y-1,reduced(),hand,audio.playing?audio.chord():null,now(),audio.playing?audio.harmony.outlook():null,audio.playing?audio.settings.undercurrent/100:0);
  if(audio.playing)gesture.update(motes,hand,dt,now());
  if(flow)govern(dt,stamp/1000);
 }
 function destroy(){
  if(destroyed)return;
  destroyed=true;stop();life.abort();release();gesture.reset();audio.destroy();current?.dispose();
 }

 changed('idle');wasPlaying=false;
 try{
  current=makeCurrent(doc.querySelector('canvas'),audio.settings);
  on(doc.querySelector('canvas'),'webglcontextlost',e=>{e.preventDefault();body.classList.add('lost');});
  on(doc.querySelector('canvas'),'webglcontextrestored',()=>body.classList.remove('lost'));
  resize();loop();
 }catch(error){
  console.error(error);current=null;listen.hidden=true;field.hidden=true;reveal.hidden=true;body.classList.add('unsupported');
  hint.textContent='Drift needs WebGL 2 to draw the current. Turn on hardware acceleration, try another browser, or return to Flow.';
 }
 return {audio,get current(){return current;},destroy,
  get state(){return {x,y,held,shift,source,flow,raf,started,receded:body.classList.contains('receded'),panel:!panel.hidden,quality:qualities[perf.level],destroyed};}};
}
