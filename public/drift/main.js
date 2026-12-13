import {createCurrent} from './tunnel.js?rev=drift-103';
import {DriftAudio,names,settingsKey} from './audio.js?rev=drift-101';

const $=id=>document.getElementById(id),main=document.querySelector('main'),field=$('field');
const hint=document.querySelector('p'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let saved;
try{saved=JSON.parse(localStorage.getItem(settingsKey));}catch{}
const audio=new DriftAudio(saved,state=>{
 $('listen').textContent={loading:'Loading sounds · Cancel',playing:'Pause',paused:'Resume',error:'Retry'}[state];
 hint.textContent=state==='error'?'Sound could not load. Try again.':'Move through the lights to play.';
 main.classList.toggle('playing',audio.playing);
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
 x=e.clientX/innerWidth;y=e.clientY/innerHeight;place(field,x,y);
}
main.onpointermove=move;
main.onpointerdown=e=>{document.querySelector('details').open=false;main.setPointerCapture(e.pointerId);move(e);};
function frame(now){
 const dt=last?Math.min(.1,(now-last)/1000):0;last=now;
 const motes=current.frame(started&&!audio.playing?0:dt,2*x-1,2*y-1,motion.matches);
 if(audio.playing)for(const m of motes){
  if(!m.visible||m.depth>8.7||m.hit||Math.hypot(m.x-x*innerWidth,m.y-y*innerHeight)>.07*Math.min(innerWidth,innerHeight))continue;
  m.hit=true;
  field.classList.remove('hit');void field.offsetWidth;field.classList.add('hit');
  audio.contact(m.x/innerWidth,m.voice);
 }
 requestAnimationFrame(frame);
}
try{
 current=createCurrent(document.querySelector('canvas'));
 const resize=()=>current.resize(innerWidth,innerHeight);
 resize();addEventListener('resize',resize);
 requestAnimationFrame(frame);
}catch(error){
 console.error(error);$('listen').hidden=true;field.hidden=true;
 hint.textContent='Drift needs WebGL 2. Enable hardware acceleration or try another browser.';
}
addEventListener('pagehide',()=>audio.pause());
