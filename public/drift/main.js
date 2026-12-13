import {createField} from './field.js?rev=drift-105';
import {createCurrent} from './tunnel.js?rev=drift-105';
import {DriftAudio,names,settingsKey} from './audio.js?rev=drift-105';

const $=id=>document.getElementById(id),main=document.querySelector('main'),field=$('field');
const hint=document.querySelector('p'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let saved;
try{saved=JSON.parse(localStorage.getItem(settingsKey));}catch{}
let held=null;
const gesture=createField((x,voice,level,hit)=>{
 field.animate?.([{borderColor:'#fff4dcaa',boxShadow:'0 0 44px #ffa67744,inset 0 0 34px #ffce9844'},{}],{duration:1200,easing:'ease-out'});
 audio.contact(x,voice,level,hit,note=>current.remember(hit,note,audio.engine));
});
const audio=new DriftAudio(saved,state=>{
 $('listen').textContent={loading:'Loading sounds · Cancel',playing:'Pause',paused:'Resume',error:'Retry'}[state];
 hint.textContent=state==='error'?'Sound could not load. Try again.':'Move through the lights. Hold to gather.';
 main.classList.toggle('playing',audio.playing);
 if(!audio.playing){held=null;gesture.reset();}
 if(audio.playing&&!started){started=true;x=y=.5;place(field,x,y);current.welcome();}
});
$('listen').onclick=()=>audio.active?audio.pause():audio.start();
for(const [key,name] of Object.entries(names))$('soundscape').add(new Option(name,key));
function showSettings(){
 for(const [key,value] of Object.entries(audio.settings))$(key).value=value;
 $('tempo').value=audio.settings.bpm+' BPM';$('level').value=audio.settings.volume+'%';
}
showSettings();
document.querySelector('section').oninput=()=>{
 audio.configure({soundscape:$('soundscape').value,bpm:+$('bpm').value,volume:+$('volume').value});
 showSettings();
 try{localStorage.setItem(settingsKey,JSON.stringify(audio.settings));}catch{}
};

let x=.5,y=.5,last=0,started=false,current;
function place(el,x,y){el.style.left=x*100+'%';el.style.top=y*100+'%';}
place(field,x,y);
function move(e){
 if(e.isPrimary===false)return;
 x=(e.clientX-bounds.left)/bounds.width;y=(e.clientY-bounds.top)/bounds.height;place(field,x,y);
}
main.onpointermove=move;
main.onpointerdown=e=>{
 if(e.isPrimary===false||e.button!==0)return;
 document.querySelector('details').open=false;
 if(e.pointerType==='touch')gesture.relocate();
 held=e.pointerId;main.setPointerCapture(held);move(e);
};
main.onpointerup=main.onpointercancel=main.onlostpointercapture=e=>{if(held===e.pointerId)held=null;};
addEventListener('blur',()=>held=null);
document.querySelector('details').ontoggle=e=>{if(e.target.open)held=null;};
let bounds;
function frame(now){
 const dt=last?Math.min(.1,(now-last)/1000):0;last=now;
 const hand=gesture.position(x,y,bounds.width,bounds.height,held!==null,dt);
 field.style.width=field.style.height=2*hand.r+'px';
 const motes=current.frame(started&&!audio.playing?0:dt,2*x-1,2*y-1,motion.matches,hand,audio.playing?audio.chord():null,audio.engine.ctx?.currentTime);
 if(audio.playing)gesture.update(motes,hand,dt,audio.engine.ctx.currentTime);
 requestAnimationFrame(frame);
}
try{
 current=createCurrent(document.querySelector('canvas'));
 const resize=()=>{
  bounds=main.getBoundingClientRect?.()??{left:0,top:0,width:innerWidth,height:innerHeight};
  gesture.reset();current.resize(bounds.width,bounds.height);
 };
 resize();addEventListener('resize',resize);
 requestAnimationFrame(frame);
}catch(error){
 console.error(error);$('listen').hidden=true;field.hidden=true;
 hint.textContent='Drift needs WebGL 2. Enable hardware acceleration or try another browser.';
}
addEventListener('pagehide',()=>audio.pause());
