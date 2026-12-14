import {divisions,home} from './effects.js?rev=drift-124';
import {echoReadout} from '../timing.js?rev=gestures-32-echo52';
import {names} from './settings.js?rev=drift-124';

const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
const fract=v=>v-Math.floor(v);
// CSS pixels for a full sweep of either axis during a swell. A thumb travels less.
export const reachFor=(kind,width,height)=>kind==='touch'?clamp(Math.min(width,height)*.42,150,240):kind==='mouse'?260:clamp(Math.min(width,height)*.5,180,320);
// Travel before a press on the handle becomes a swell. Shorter is a tap.
export const arming={touch:10,mouse:6};
export const tap={time:.32,distance:24};
// Ring spacing for an echo time, in lens radii: wider for longer divisions.
export const gapFor=seconds=>.3+.5*clamp(Math.log2(Math.max(.05,seconds)/.125)/5);

// The effects pad, its expanded controls, the Effects handle and the swell lens.
// The handle and the pad own their own pointers. Main never sees them.
export function createSpace({audio,$,on,doc,win=globalThis,body,show,persist,bounds,reduced,others}){
 const fx=audio.space,root=$('space'),pad=$('spacePad'),canvas=pad?.querySelector?.('canvas'),handle=$('fxHandle');
 const sheet=$('spaceSheet'),more=$('spaceMore'),pin=$('spacePin'),lens=$('swell'),status=$('spaceStatus'),title=$('spaceName');
 const inputs={delay:$('spaceDelay'),reverb:$('spaceReverb'),feedback:$('spaceFeedback'),division:$('spaceDivision')};
 const context=canvas?.getContext?.('2d');
 if(inputs.division&&!inputs.division.options.length)for(const d of divisions)inputs.division.add(new win.Option(d.label,String(d.beats)));
 const now=()=>(win.performance?.now?.()??Date.now())/1000;

 // ── Announcements ──
 function announce(text){if(status)status.textContent=text;}
 const describe=s=>`Delay ${Math.round(s.delay)}%, reverb ${Math.round(s.reverb)}%`;

 // ── Swell: the handle or E ──
 // owner is a pointer ID (handle), 'mouse' (E with the pointer) or 'key' (E with arrows).
 let owner=null,kind=null,start=null,last=null,origin=null,armed=false,reach=200,offset={x:0,y:0};
 const light={x:0,y:0,r:66,opacity:0,gap:.5,phase:0};
 function local(e){const b=bounds();return {x:e.clientX-b.left,y:e.clientY-b.top};}
 function begin(id,type,p){
  if(owner!==null||!fx.begin(id))return false;
  owner=id;kind=type;origin=last={...p};offset={x:0,y:0};armed=true;
  const b=bounds();reach=reachFor(kind,b.width,b.height);
  body.classList.add('swelling');handle?.classList.add('held');
  place();announce('Shaping the space. Release to return.');
  return true;
 }
 function place(){
  light.x=origin.x+offset.x;light.y=origin.y+offset.y;
  if(!lens)return;
  lens.style.left=origin.x+'px';lens.style.top=origin.y+'px';
  lens.style.setProperty('--reach',reach+'px');
  lens.lastElementChild.style.transform=`translate(${offset.x}px,${offset.y}px)`;
  // Name the two directions once, inside the viewport and clear of the header.
  const b=bounds(),[echo,air]=lens.children;
  if(echo){echo.style.left=clamp(reach*.5,-origin.x+24,b.width-origin.x-72)+'px';echo.style.top='0px';}
  if(air){air.style.left='0px';air.style.bottom=clamp(reach*.5,-(b.height-origin.y)+24,Math.max(12,origin.y-96))+'px';air.style.transform=origin.x<60?'translateX(-12px)':'translateX(-50%)';}
  lens.classList.toggle('touch',kind==='touch');
 }
 // Relative and integrated: reversing at a limit responds at once.
 function nudge(dx,dy){
  if(owner===null)return;
  const before=fx.position();
  fx.nudge(dx/reach,-dy/reach);
  const after=fx.position();
  // The visible hand follows what moved, so it rests at a wall when the mix does.
  offset.x+=(after.x-before.x)*reach;offset.y-=(after.y-before.y)*reach;
  place();
 }
 function finish(cancel=false){
  if(owner===null)return;
  const was=owner,swelled=armed;
  owner=kind=null;armed=false;
  body.classList.remove('swelling');handle?.classList.remove('held');
  if(swelled){fx.end(was);announce(cancel?'Space returning.':'Space returning to '+describe(audio.settings.space)+'.');}
 }
 on(handle,'pointerdown',e=>{
  if(e.button!==0||owner!==null||!audio.playing)return;
  e.preventDefault();
  try{handle.setPointerCapture(e.pointerId);}catch{}
  owner=e.pointerId;kind=e.pointerType==='mouse'?'mouse':'touch';start=last=local(e);armed=false;
  handle.classList.add('held');
 });
 on(handle,'pointermove',e=>{
  if(e.pointerId!==owner)return;
  const p=local(e);
  if(!armed){
   if(Math.hypot(p.x-start.x,p.y-start.y)<arming[kind])return;
   const type=kind;owner=null;
   // Begin where the finger is now. Nothing has changed yet, so nothing jumps.
   if(!begin(e.pointerId,type,p)){handle.classList.remove('held');return;}
   return;
  }
  nudge(p.x-last.x,p.y-last.y);last=p;
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(handle,type,e=>{
  if(e.pointerId!==owner)return;
  const tapped=!armed&&type==='pointerup';
  finish(type!=='pointerup');
  if(owner===null&&!armed)handle?.classList.remove('held');
  // A tap brings the controls and the pad into view.
  if(tapped){show();root?.classList.add('called');}
 });
 on(handle,'contextmenu',e=>e.preventDefault());

 // ── Pad: the mix to keep ──
 let padOwner=null,padStart=null,moved=false,lastTap=null,rect=null;
 function position(e){
  const inset=8,w=Math.max(1,rect.width-2*inset),h=Math.max(1,rect.height-2*inset);
  return {x:clamp((e.clientX-rect.left-inset)/w),y:clamp(1-(e.clientY-rect.top-inset)/h)};
 }
 on(pad,'pointerdown',e=>{
  if(e.button!==0||padOwner!==null||!audio.playing)return;
  e.preventDefault();
  try{pad.setPointerCapture(e.pointerId);}catch{}
  padOwner=e.pointerId;padStart={x:e.clientX,y:e.clientY};moved=false;rect=pad.getBoundingClientRect();
 });
 on(pad,'pointermove',e=>{
  if(e.pointerId!==padOwner)return;
  if(!moved){
   if(Math.hypot(e.clientX-padStart.x,e.clientY-padStart.y)<4)return;
   if(!fx.edit(position(e))){padOwner=null;return;}
   moved=true;root.classList.add('editing');
  }
  fx.edit(position(e));
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(pad,type,e=>{
  if(e.pointerId!==padOwner)return;
  padOwner=null;root?.classList.remove('editing');
  if(moved){
   if(type==='pointerup'&&fx.commit()){persist();sync();announce(describe(audio.settings.space)+'.');}
   else fx.revert();
   return;
  }
  if(type!=='pointerup')return;
  // Double-tap restores the soundscape's own mix.
  const t=(e.timeStamp??now()*1000)/1000;
  if(lastTap&&t-lastTap.t<tap.time&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<tap.distance){lastTap=null;reset();}
  else lastTap={t,x:e.clientX,y:e.clientY};
 });
 on(pad,'contextmenu',e=>e.preventDefault());
 on(pad,'keydown',e=>{
  const step=e.shiftKey?10:2;
  const moves={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step],PageUp:[0,10],PageDown:[0,-10],Home:[-10,0],End:[10,0]}[e.key];
  if(!moves||!audio.playing)return;
  e.preventDefault();
  if(fx.swelling||fx.editing)return;
  const s=audio.settings.space;
  fx.set({delay:clamp(s.delay+moves[0],0,100),reverb:clamp(s.reverb+moves[1],0,100)});
  persist();sync();
 });
 function reset(){
  if(fx.editing)fx.revert();
  fx.reset();persist();sync();root?.classList.add('called');
  announce(names[audio.settings.soundscape]+' mix restored. '+describe(audio.settings.space)+'.');
 }

 // ── Expanded controls ──
 function openSheet(focus){
  others?.();sheet.hidden=false;more.setAttribute('aria-expanded','true');show();sync(true);
  if(focus)inputs.delay.focus();
 }
 function closeSheet(restore=false){
  if(!sheet||sheet.hidden)return;
  sheet.hidden=true;more.setAttribute('aria-expanded','false');
  if(restore)more.focus();
 }
 on(more,'click',e=>sheet.hidden?openSheet(e.detail===0):closeSheet());
 on($('spaceClose'),'click',()=>closeSheet(true));
 on(doc,'keydown',e=>{if(e.key==='Escape'&&sheet&&!sheet.hidden){e.preventDefault();closeSheet(true);}});
 on(doc,'focusin',e=>{if(sheet&&!sheet.hidden&&!root.contains(e.target))closeSheet();});
 for(const [key,axis] of [['delay','x'],['reverb','y'],['feedback','feedback']]){
  on(inputs[key],'input',()=>{
   const v=+inputs[key].value;
   if(!fx.edit(axis==='feedback'?{feedback:v}:{[axis]:v/100}))return sync(true);
   values(true);
  });
  on(inputs[key],'change',()=>{if(fx.commit()){persist();sync();announce(describe(audio.settings.space)+'.');}});
 }
 on(inputs.division,'change',()=>{fx.set({division:+inputs.division.value});persist();sync();});
 on($('spaceReset'),'click',reset);
 on(pin,'click',()=>{audio.configure({spacePinned:!audio.settings.spacePinned});persist();sync();show();});
 on(root,'pointerenter',e=>{if(e.pointerType==='mouse')hover=true;});
 on(root,'pointerleave',()=>{hover=false;});
 on(root,'focusin',show);
 let hover=false;

 // Show what is heard while editing, otherwise what is kept.
 function values(live=false){
  const s=audio.settings.space,p=fx.position(),shown=live||fx.editing?{...s,delay:p.x*100,reverb:p.y*100,feedback:fx.draft?.feedback??s.feedback}:s;
  const text={spaceDelayOut:Math.round(shown.delay)+'%',spaceReverbOut:Math.round(shown.reverb)+'%',spaceFeedbackOut:Math.round(shown.feedback)+'%',
   spaceDivisionOut:echoReadout(audio.settings.bpm,1,s.division)};
  for(const [id,value] of Object.entries(text)){const out=$(id);if(out)out.value=out.textContent=value;}
  pad?.setAttribute('aria-valuenow',Math.round(shown.delay));
  pad?.setAttribute('aria-valuetext',describe(shown));
  inputs.delay?.setAttribute('aria-valuetext',Math.round(shown.delay)+'% delay');
  inputs.reverb?.setAttribute('aria-valuetext',Math.round(shown.reverb)+'% reverb');
  inputs.feedback?.setAttribute('aria-valuetext',Math.round(shown.feedback)+'% feedback');
 }
 function sync(force=false){
  const s=audio.settings,playing=audio.playing;
  if(root){
   root.hidden=!playing;
   root.classList.toggle('pinned',s.spacePinned);
  }
  if(!playing){closeSheet();finish(true);}
  if(handle)handle.hidden=!playing;
  pin?.setAttribute('aria-pressed',s.spacePinned);
  for(const key of ['delay','reverb','feedback']){
   const input=inputs[key];
   if(input&&(force||doc.activeElement!==input||!fx.editing))input.value=String(Math.round(s.space[key]*10)/10);
  }
  if(inputs.division)inputs.division.value=String(s.space.division);
  const reset=$('spaceReset');
  if(reset){
   const base=home(s.soundscape),same=['delay','reverb','division','feedback'].every(k=>Math.abs(base[k]-s.space[k])<.01);
   reset.textContent='Reset to '+names[s.soundscape];reset.disabled=same;
  }
  values();
 }

 // ── Drawing ──
 let width=0,height=0,ratio=1,settling=false;
 function resize(){
  if(!canvas)return;
  width=canvas.clientWidth||0;height=canvas.clientHeight||0;ratio=Math.min(2,win.devicePixelRatio||1);
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
 }
 function visible(){return root&&!root.hidden&&(!body.classList.contains('receded')||audio.settings.spacePinned)&&!body.classList.contains('tuning');}
 // The echo grid follows the musical clock, so ripples leave on the division.
 function phase(){return fract(audio.position()/audio.settings.space.division);}
 function draw(dt){
  const v=fx.view(),calm=reduced(),live=owner!==null&&armed;
  light.opacity+=((live?1:0)-light.opacity)*(1-Math.exp(-dt/(live?.09:.55)));
  if(light.opacity<.004)light.opacity=0;
  light.gap=gapFor(v.spacing);light.phase=calm?.35:audio.playing?phase():0;
  // While shaping, the title reads the mix on two short lines.
  if(title){const d=Math.round(v.x*100),r=Math.round(v.y*100);title.textContent=fx.editing||live?`Delay ${d}\nReverb ${r}`:'Space';}
  if(fx.editing||live)values(true);
  else if(v.returning||settling){values();settling=v.returning;}
  if(context&&visible()){
   if(!width)resize();
   if(width)paint(context,v,calm);
  }
  root?.classList.remove('called');
  return {...v,lens:light.opacity?light:null};
 }
 function paint(c,v,calm){
  const w=width,h=height,inset=8,X=t=>inset+t*(w-2*inset),Y=t=>h-inset-t*(h-2*inset);
  const px=X(v.x),py=Y(v.y),wet=clamp((v.reverb*.9+v.room)/1.1),echo=clamp(v.echo/.8),fb=v.feedback;
  c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
  // A translucent layer of water, thicker as the room opens.
  let g=c.createLinearGradient(0,h,0,0);
  g.addColorStop(0,`rgba(110,205,225,${.035+.08*wet})`);g.addColorStop(1,`rgba(165,140,255,${.012+.075*wet*wet})`);
  c.fillStyle=g;c.fillRect(0,0,w,h);
  // Reverb: haze that hangs around the light.
  const hr=10+Math.min(w,h)*.62*wet;
  g=c.createRadialGradient(px,py,0,px,py,hr);
  g.addColorStop(0,`rgba(214,222,255,${.1+.38*wet})`);g.addColorStop(.45,`rgba(176,190,255,${.04+.18*wet})`);g.addColorStop(1,'rgba(170,190,255,0)');
  c.fillStyle=g;c.beginPath();c.arc(px,py,hr,0,2*Math.PI);c.fill();
  // Delay: reflections leave the light at the echo cadence. Longer divisions
  // separate them, feedback keeps more of them, the wet level brightens them.
  const gap=6+15*clamp(Math.log2(Math.max(.05,v.spacing)/.125)/5),pulse=calm?.82+.18*Math.cos(2*Math.PI*phase()):1;
  c.lineWidth=1.1;
  for(let k=0;k<12;k++){
   const r=(k+light.phase)*gap+3,a=echo*fb**k*pulse*(1-clamp(r/(Math.max(w,h)*.9)));
   if(a<.025)break;
   c.strokeStyle=`rgba(191,255,246,${Math.min(.8,a*1.15)})`;
   c.beginPath();c.ellipse(px,py,r,r*.64,0,0,2*Math.PI);c.stroke();
  }
  // Where the room returns to.
  const sx=X(v.savedX),sy=Y(v.savedY);
  if(Math.hypot(sx-px,sy-py)>1.5){
   g=c.createLinearGradient(sx,sy,px,py);g.addColorStop(0,'rgba(220,240,255,.28)');g.addColorStop(1,'rgba(220,240,255,0)');
   c.strokeStyle=g;c.beginPath();c.moveTo(sx,sy);c.lineTo(px,py);c.stroke();
   c.strokeStyle='rgba(225,240,255,.6)';c.beginPath();c.arc(sx,sy,4.2,0,2*Math.PI);c.stroke();
  }
  g=c.createRadialGradient(px,py,0,px,py,9);
  g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.3,'rgba(205,250,255,.55)');g.addColorStop(1,'rgba(160,230,255,0)');
  c.fillStyle=g;c.beginPath();c.arc(px,py,9,0,2*Math.PI);c.fill();
 }

 // ── Instrument hooks: E with the mouse or the arrows ──
 function open(id,p){
  // The arrows have no hand in the scene: their light rises beside the handle,
  // clear of the field and of radial harmony.
  if(id!=='mouse'&&handle?.getBoundingClientRect){const r=handle.getBoundingClientRect();if(r.width)p={x:r.left+r.width/2+36,y:r.top+r.height/2};}
  return begin(id,id==='mouse'?'mouse':'key',p);
 }
 function move(x,y){
  if(owner!=='mouse')return;
  nudge(x-last.x,y-last.y);last={x,y};
 }
 function steer(dx,dy){if(owner==='mouse'||owner==='key')nudge(dx,dy);}
 function close(cancel=false){if(owner==='mouse'||owner==='key')finish(cancel);}
 function cancel(){
  finish(true);
  if(padOwner!==null){padOwner=null;root?.classList.remove('editing');}
  fx.revert();
 }
 sync();
 return {sync,draw,resize,open,move,steer,close,cancel,closeSheet,reset,
  get owner(){return owner;},get armed(){return armed;},get sheet(){return !!sheet&&!sheet.hidden;},
  get touching(){return typeof owner==='number'||typeof padOwner==='number';},
  engaged:()=>!!sheet&&!sheet.hidden||padOwner!==null||!audio.settings.spacePinned&&(hover||root?.contains(doc.activeElement)&&doc.activeElement.matches?.(':focus-visible'))};
}
