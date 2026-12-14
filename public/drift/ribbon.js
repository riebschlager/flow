import {createBrowser} from './browser.js?rev=drift-124';
// A single performing hand on the ribbon, independent of the gathering hand.
export function createRibbon({audio,$,on,doc,show,persist,blocked}){
 const h=audio.harmony,root=$('ribbon'),pads=$('pads'),timing=$('timing'),pin=$('pin'),advance=$('advance');
 const browser=$('harmony')&&createBrowser({audio,$,doc,on,show,persist});
 const buttons=h.chords.map((_,i)=>$('pad'+i));
 // A pointer ID, a keyboard token or the radial hand's register callback.
 // A single owner prevents an unrelated lift from releasing a newer chord.
 let owner=null,slot=null,register=0,keyboard=0,over=false,last='';
 function sync(){
  const s=audio.settings;
  browser?.sync();
  root.hidden=!audio.playing;
  root.classList.toggle('pinned',s.pinned);
  pin.setAttribute('aria-pressed',s.pinned);
  advance.setAttribute('aria-pressed',s.auto);
  timing.textContent=s.timing==='free'?'Free':'Quantized';
  timing.setAttribute('aria-label','Timing: '+timing.textContent+'. Change timing');
 }
 function change(value){
  audio.configure(value);persist();sync();show();
 }
 on(pin,'click',()=>change({pinned:!audio.settings.pinned}));
 on(advance,'click',()=>change({auto:!h.auto}));
 on(timing,'click',()=>change({timing:audio.settings.timing==='free'?'quantized':'free'}));
 on(pads,'contextmenu',e=>e.preventDefault());
 on(root,'pointerenter',e=>{if(e.pointerType==='mouse')over=true;});
 on(root,'pointerleave',()=>{over=false;});
 on(root,'focusin',show);
 function draw(){
  const state=[...h.chords,h.pending?.sequence?.progression,h.pending?.sequence?.transpose,h.slot,h.pending?.slot,h.held,register,slot].join('/');
  if(last!==state){
   last=state;browser?.sync();
   buttons.forEach((button,i)=>{
    const queued=h.pending?.slot===i;
    const label=button.querySelector?.('span');
    if(label&&label.textContent!==h.chords[i])label.textContent=h.chords[i];
    button.setAttribute('aria-current',i===h.slot);
    button.setAttribute('aria-label',h.chords[i]+(queued?', queued '+h.pending.chords[i]:''));
    button.classList.toggle('queued',queued);
    button.classList.toggle('down',i===slot);
    button.style.setProperty('--height',i===slot?(50-register*42)+'%':'80%');
   });
  }
  if(h.pending)buttons[h.pending.slot].style.setProperty('--cue',Math.max(0,h.pending.beat-audio.position()).toFixed(3));
  const remaining=h.auto?Math.max(0,Math.min(1,(h.until-audio.position())/4)):1;
  buttons[h.slot].style.setProperty('--left',(remaining*100).toFixed(1)+'%');
 }
 function strike(id,i,r){
  if(!audio.playing||blocked())return;
  owner=id;slot=i;register=r;
  if(!audio.settings.pinned)show();
  h.press(i,r);draw();
 }
 function lift(cancel=false){
  owner=slot=null;h.release(cancel);
 }
 function bend(r){
  if(r===register)return;
  register=r;h.bend(r);draw();
 }
 function point(e,start){
  const rect=pads.getBoundingClientRect(),y=(e.clientY-rect.top)/rect.height;
  const i=Math.min(3,Math.max(0,Math.floor(4*(e.clientX-rect.left)/rect.width)));
  // Hysteresis at the edges of the neutral band.
  const top=start ? .3 : register===1 ? .38 : .26;
  const bottom=start ? .7 : register===-1 ? .62 : .74;
  const r=y<top?1:y>bottom?-1:0;
  if(start||slot!==i)strike(e.pointerId,i,r);
  else bend(r);
 }
 on(pads,'pointerdown',e=>{
  if(e.button!==0||owner!==null||!audio.playing)return;
  e.preventDefault();pads.setPointerCapture(e.pointerId);point(e,true);
 });
 on(pads,'pointermove',e=>{if(e.pointerId===owner)point(e,false);});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(pads,type,e=>{
  if(e.pointerId===owner)lift(type!=='pointerup');
 });
 buttons.forEach((b,i)=>{
  on(b,'click',e=>{if(e.detail===0&&owner===null){strike('click',i,keyboard);lift();}});
  on(b,'blur',()=>{if(owner==='button')lift();});
 });
 const digit=e=>/^Digit[1-4]$/.test(e.code)?e.code.slice(-1):e.key;
 on(doc,'keydown',e=>{
  if(!audio.playing||blocked()||e.metaKey||e.altKey||e.ctrlKey||e.target?.closest?.('input,select,textarea,a,[contenteditable]'))return;
  const key=digit(e),i=buttons.indexOf(e.target);
  if(key==='['||key===']'){
   e.preventDefault();
   if(!e.repeat){
    keyboard=Math.max(-1,Math.min(1,keyboard+(key===']'?1:-1)));
    if(typeof owner==='string')bend(keyboard);
    if(typeof owner==='function')owner(keyboard);
   }
  }else if(/^[1-4]$/.test(key)||i>=0&&(key===' '||key==='Enter')){
   e.preventDefault();
   if(e.repeat||owner!==null&&typeof owner!=='string')return;
   if(/^[1-4]$/.test(key))strike(key,+key-1,keyboard);
   else strike('button',i,keyboard);
  }
 });
 on(doc,'keyup',e=>{
  if(owner===digit(e)||owner==='button'&&(e.key===' '||e.key==='Enter'))lift();
 });
 return {sync,draw,browser,
  top:()=>root.getBoundingClientRect().top||Infinity,
  reserve(onBend){
   if(owner!==null||browser?.open)return false;
   owner=onBend;return true;
  },
  unreserve(){if(typeof owner==='function')owner=null;},
  get register(){return keyboard;},
  cancel(){lift(true);over=false;},get touching(){return typeof owner==='number';},
  engaged:()=>browser?.open||!audio.settings.pinned&&(owner!==null&&typeof owner!=='function'||over||root.contains(doc.activeElement)&&doc.activeElement.matches(':focus-visible'))};
}
