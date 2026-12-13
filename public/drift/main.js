import {DriftAudio,names,settingsKey} from './audio.js?rev=drift-101';

const $=id=>document.getElementById(id),main=document.querySelector('main'),field=$('field'),mote=$('mote');
const hint=document.querySelector('p'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let saved;
try{saved=JSON.parse(localStorage.getItem(settingsKey));}catch{}
const audio=new DriftAudio(saved,state=>{
 $('listen').textContent={loading:'Loading sounds · Cancel',playing:'Pause',paused:'Resume',error:'Retry'}[state];
 hint.textContent=state==='error'?'Sound could not load. Try again.':'Move through the light to play.';
 main.classList.toggle('playing',audio.playing);
 if(audio.playing&&!started){started=true;x=y=.5;place(field,x,y);inside=false;}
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

// A still wash of folded light until the Phase 2 scene replaces the backdrop.
function wash(){
 const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d'),scale=Math.min(devicePixelRatio,2);
 canvas.width=innerWidth*scale;canvas.height=innerHeight*scale;
 ctx.scale(canvas.width/1000,canvas.height/1000);ctx.globalCompositeOperation='lighter';
 for(const flip of [false,true]){
  ctx.save();
  if(flip){ctx.translate(1000,1000);ctx.rotate(Math.PI);}
  const tint=flip?'147,113,245':'46,205,216';
  for(let i=0;i<650;i++){
   const u=i/650,light=.015+.065*Math.pow(Math.cos(11*u+1),12)+.14*Math.pow(Math.cos(27*u),120);
   ctx.strokeStyle='rgba('+tint+','+light+')';ctx.lineWidth=1.5;
   ctx.beginPath();
   ctx.moveTo(-10,240+u*650);
   ctx.bezierCurveTo(130+150*u,1030-510*u,330,510+650*u,670+u*380,1060);
   ctx.stroke();
  }
  ctx.restore();
 }
}
wash();addEventListener('resize',wash);
let x=.5,y=.5,phase=-Math.PI/2,last=0,started=false,inside=false;
function place(el,x,y){el.style.left=x*100+'%';el.style.top=y*100+'%';}
place(field,x,y);
function move(e){
 if(e.isPrimary===false)return;
 x=e.clientX/innerWidth;y=e.clientY/innerHeight;place(field,x,y);
}
main.onpointermove=move;
main.onpointerdown=e=>{document.querySelector('details').open=false;main.setPointerCapture(e.pointerId);move(e);};
function frame(now){
 const dt=Math.min(.1,(now-last)/1000);last=now;
 if(!started)phase=-Math.PI/2+.32*Math.sin(now*.0007);
 else if(audio.playing)phase+=dt*(motion.matches ? .36 : .62);
 const mx=.5+.295*Math.sin(phase),my=.5+.095*Math.sin(phase*2);
 place(mote,mx,my);
 const hit=Math.hypot((mx-x)*innerWidth,(my-y)*innerHeight)<=.07*Math.min(innerWidth,innerHeight);
 if(audio.playing&&hit&&!inside){
  field.classList.remove('hit');void field.offsetWidth;field.classList.add('hit');
  audio.contact(mx,0);
 }
 inside=hit;
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener('pagehide',()=>audio.pause());
