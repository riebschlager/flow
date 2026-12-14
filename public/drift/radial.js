// Distances are CSS pixels. Leave the labels beyond a comfortable playing
// stroke, and space for a long accidental/quality at both sides of the glass.
export function layout(x,y,width,height,touch,top=0,bottom=height){
 const r=Math.max(52,Math.min(touch?106:155,width*.5-43,(bottom-top)*.5-22,Math.min(width,height)*.28));
 const inset=(p,size,pad)=>Math.max(pad,Math.min(size-pad,p));
 return {x:inset(x,width,r+42),y:top+inset(y-top,bottom-top,r+22),r};
}

// The inner and outer thresholds differ. Keep the old quadrant through
// a diagonal until the next axis clearly wins. Never interpolate strikes.
export function sector(dx,dy,r,slot){
 const distance=Math.hypot(dx,dy);
 if(distance<r*.215)return null;
 if(distance<r*.345)return slot;
 const axes=[-dy,dx,dy,-dx],best=axes.indexOf(Math.max(...axes));
 const lead=axes[best]-Math.max(axes[(best+1)%4],axes[(best+3)%4]);
 if(lead<distance*(slot===null?.105:.21))return slot;
 return best;
}

export function createRadial({audio,ribbon,root,body,back,settings,listen}){
 const h=audio.harmony,labels=root?[...root.children].slice(0,4):[];
 let owner=null,slot=null,origin,armed=false,initial=null,choice=null,register=0;
 const light={x:0,y:0,r:1,opacity:0,energy:[0,0,0,0],cue:[0,0,0,0]};
 function open(id,x,y,width,height){
  if(owner!==null||!audio.playing||!ribbon.reserve(bend))return false;
  owner=id;register=ribbon.register;slot=choice=null;
  // Measure once, never under a moving hand. Avoid visible controls
  // without narrowing the playing area after they recede.
  const touch=id!=='mouse',center=layout(x,y,width,height,touch).x;
  let top=0,bottom=audio.settings.pinned?Math.min(height,ribbon.top()):height;
  if(!body.classList.contains('receded')){
   for(const control of [back,settings,listen]){
    const rect=control.getBoundingClientRect();
    if(center<rect.left-42||center>rect.right+42||!rect.bottom)continue;
    if(control===listen)bottom=Math.min(bottom,rect.top);
    else top=Math.max(top,rect.bottom);
   }
  }
  origin=layout(x,y,width,height,touch,top,bottom);
  Object.assign(light,origin);
  const dx=x-origin.x,dy=y-origin.y;
  initial=[-dy,dx,dy,-dx];
  armed=Math.hypot(dx,dy)<origin.r*.215;
  if(root){
   root.style.left=origin.x+'px';root.style.top=origin.y+'px';
   root.style.setProperty('--reach',origin.r+'px');
   root.classList.toggle('touch',id!=='mouse');
   cursor(dx,dy);
  }
  body.classList.add('performing');
  return true;
 }
 function cursor(dx,dy){
  if(root)root.lastElementChild.style.transform='translate('+dx+'px,'+dy+'px)';
 }
 function bend(value){
  if(slot===null||value===register)return;
  register=value;h.bend(value);
 }
 function move(x,y){
  const dx=x-origin.x,dy=y-origin.y,r=origin.r,d=Math.hypot(dx,dy);
  cursor(dx,dy);
  const next=sector(dx,dy,r,slot);
  // At an edge the anchor moves inland. Approaching it must stay silent.
  if(!armed){
   if(d<r*.215)armed=true;
   else if(next===null||[-dy,dx,dy,-dx][next]-initial[next]<r*.25)return;
   else armed=true;
  }
  if(next!==slot){
   slot=next;
   if(slot===null)h.release();
   else{
    register=d>r*1.32?1:ribbon.register;
    h.press(slot,register);choice=h.pending;
   }
  }else if(slot!==null){
   // Reach past the lettering for air. A neutral circular stroke stays
   // in one register. Bend via the same soft crossfade as the pads.
   const value=d>r*1.32?1:d<r*1.12&&d>r*.62?ribbon.register:register;
   bend(value);
  }
 }
 function close(cancel=false){
  if(owner===null)return;
  if(slot!==null||cancel&&choice&&choice===h.pending)h.release(cancel);
  owner=slot=choice=null;ribbon.unreserve();body.classList.remove('performing');
 }
 function draw(dt,calm){
  const visible=owner!==null;
  if(!visible&&!light.opacity)return null;
  const ease=1-Math.exp(-dt/(visible?.064:.18));
  light.opacity+=((visible?1:0)-light.opacity)*ease;
  if(!visible&&light.opacity<.004){light.opacity=0;return null;}
  light.calm=calm;
  for(let i=0;i<4;i++){
   const current=h.slot===i,held=current&&h.held,queued=h.pending?.slot===i;
   const power=held?1:current?.38:0;
   light.energy[i]+=(power-light.energy[i])*(1-Math.exp(-dt/.09));
   light.cue[i]=queued?1-Math.max(0,h.pending.beat-audio.position())*.58:0;
   const label=labels[i];
   if(!label)continue;
   if(label.textContent!==h.chords[i])label.textContent=h.chords[i];
   label.classList.toggle('current',current);
   label.classList.toggle('sounding',held);
   label.classList.toggle('waiting',queued);
   if(queued)label.style.setProperty('--cue',Math.max(0,h.pending.beat-audio.position()).toFixed(3));
  }
  return light;
 }
 return {open,move,close,draw,get owner(){return owner;}};
}
