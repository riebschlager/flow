const clamp=x=>Math.max(0,Math.min(1,x));
const spacing=.066,lifetime=.25;
const smooth=x=>x*x*(3-2*x);

export function gather(amount,held,dt){
 const phase=clamp(amount+(held?dt/.8:-dt/.52));
 return {phase,radius:.07+.08*smooth(phase)};
}

// Relative endpoints in CSS pixels. Minimize distance² - radius² for a
// linearly changing radius. Only the observed segment can authorize a note.
export function crossing(ax,ay,bx,by,r0,r1,dt,depth,vx=bx-ax,vy=by-ay){
 const dx=bx-ax,dy=by-ay,dr=r1-r0,speed=dx*dx+dy*dy;
 const a=speed-dr*dr,b=ax*dx+ay*dy-r0*dr,c=ax*ax+ay*ay-r0*r0;
 const end=bx*bx+by*by-r1*r1;
 if(c>0&&end>0&&(a<=0||b>=0||-b>=a||b*b<a*c))return null;
 const entry=c<=0?0:c/(Math.sqrt(Math.max(0,b*b-a*c))-b);
 const closest=speed?-(ax*dx+ay*dy)/speed:1;
 const at=clamp(closest),rate=vx*vx+vy*vy;
 const future=dt>0&&rate?Math.max(0,Math.min(-(bx*vx+by*vy)/rate,.05/dt)):0;
 const distance=Math.min(Math.hypot(ax+at*dx,ay+at*dy)/(r0+at*dr),Math.hypot(bx+future*vx,by+future*vy)/r1);
 const strength=clamp(1-distance);
 return {entry,strength,level:.2+.65*strength*(1-.32*smooth(clamp((depth-3)/5.7)))};
}

export function activeTips(hands){
 return hands.flatMap(h=>h.tips.filter(t=>t.active&&t.confidence===1).map(t=>({...t,time:h.time})));
}

export function createField(play,illuminate){
 let previous=null,restoring=false,phase=0,last=-Infinity;
 const pending=[],hits=[],recent=[];
 function discard(index=0){
  const [{m}]=pending.splice(index,1);
  m.waiting=false;m.stage='dissolving';m.strength=0;
 }
 function reset(restore=false){
  restoring=restore;
  while(pending.length)discard();
  previous=null;phase=0;
 }
 function update(motes,field,dt,now){
  hits.length=0;
  // An empty array means camera ready, even when every strand is fading.
  const targets=field.tips??[field];
  const paths=new Map(targets.map(t=>[t.id,t]));
  for(let i=pending.length-1;i>=0;i--){
   const h=pending[i];
   if(h.tip!==undefined&&paths.get(h.tip)?.path!==h.path)discard(i);
  }
  while(recent.length&&now-recent[0]>=2)recent.shift();
  for(const m of motes){
   if(m.stage!=='eligible'||!m.visible){m.sample=null;continue;}
   const old=previous&&m.sample?.id===m.id?m.sample:null;
   let hit=null,blocked=false;
   for(const t of targets){
    const x=m.x-t.x,y=m.y-t.y;
    // A light already under the restored field must leave before re-entry.
    if(!field.tips&&(restoring||old?.blocked)){
     blocked=x*x+y*y<=t.r*t.r;
     continue;
    }
    const prior=old&&previous.get(t.id);
    const sweep=prior&&prior.path===t.path;
    // The rendered segment decides entry. For dynamics only, spread the
    // finger's motion over its capture interval, even on a faster display.
    const scale=sweep&&t.time>prior.time?dt*1000/(t.time-prior.time):1;
    const contact=sweep
     ?crossing(old.x-prior.x,old.y-prior.y,x,y,prior.r,t.r,dt,m.depth,
       m.x-old.x-(t.x-prior.x)*scale,m.y-old.y-(t.y-prior.y)*scale)
     :crossing(x,y,x,y,t.r,t.r,dt,m.depth);
    if(!contact)continue;
    if(!sweep)contact.entry=1;
    if(!hit||contact.entry<hit.entry)hit={...contact,tip:t.id,path:t.path};
   }
   m.sample={x:m.x,y:m.y,id:m.id,blocked};
   if(hit)hits.push({...hit,m,x:m.x/field.width,voice:m.voice,at:now,id:m.id,rare:m.rare,cost:m.rare?3:1,s:m.wallS,angle:m.angle});
  }
  // Phase 7.2 replaces tip records on each observation. Keep only this frame.
  previous=paths;
  restoring=false;
  while(pending.length&&now-pending[0].at>lifetime)discard();
  for(const hit of hits.sort((a,b)=>a.entry-b.entry)){
   const m=hit.m;
   m.age=0;
   // Latch before dispatch. Four slots including the immediate onset.
   const reserved=pending.reduce((sum,h)=>sum+h.cost,0)+hit.cost;
   if(recent.length+reserved<=8&&reserved<=4&&Math.max(0,last+spacing-now)+pending.length*spacing<=lifetime){
    m.stage='sounding';m.waiting=true;m.strength=hit.strength;pending.push(hit);
    if(hit.tip!==undefined)illuminate?.(hit);
   }else{
    m.stage='dissolving';m.strength=0;
   }
  }
  // Never catch up after a stall. Even at 30 Hz five starts span >=264 ms.
  if(pending.length&&now-last>=spacing-1e-9){
   // Chord tones start together. Never split a voicing across a harmony boundary.
   if(recent.filter(at=>now-at<lifetime).length+pending[0].cost>4)return;
   const hit=pending.shift();
   hit.m.waiting=false;
   const neighbors=recent.filter(at=>now-at<.45).length;
   for(let j=0;j<hit.cost;j++)recent.push(now);
   last=now;
   play(hit.x,hit.voice,.2+(hit.level-.2)/Math.sqrt(1+.62*neighbors),hit);
  }
 }
 function position(x,y,width,height,held,dt){
  const next=gather(phase,held,dt);phase=next.phase;
  return {x:x*width,y:y*height,width,r:next.radius*Math.min(width,height)};
 }
 return {position,update,reset,relocate(){previous=null;}};
}
