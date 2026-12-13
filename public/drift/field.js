const clamp=x=>Math.max(0,Math.min(1,x));
const spacing=.066,lifetime=.25;
const smooth=x=>x*x*(3-2*x);

export function gather(amount,held,dt){
 const phase=clamp(amount+(held?dt/.8:-dt/.52));
 return {phase,radius:.07+.08*smooth(phase)};
}

// Relative endpoints in CSS pixels. Minimize distance² - radius² for a
// linearly changing radius. Only the observed segment can authorize a note.
export function crossing(ax,ay,bx,by,r0,r1,dt,depth){
 const dx=bx-ax,dy=by-ay,dr=r1-r0,speed=dx*dx+dy*dy;
 const a=speed-dr*dr,b=ax*dx+ay*dy-r0*dr,c=ax*ax+ay*ay-r0*r0;
 const end=bx*bx+by*by-r1*r1;
 if(c>0&&end>0&&(a<=0||b>=0||-b>=a||b*b<a*c))return null;
 const entry=c<=0?0:c/(Math.sqrt(Math.max(0,b*b-a*c))-b);
 const closest=speed?-(ax*dx+ay*dy)/speed:1;
 const at=clamp(closest),future=Math.max(1,Math.min(closest,1+(dt>0 ? .05/dt : 0)));
 const distance=Math.min(Math.hypot(ax+at*dx,ay+at*dy)/(r0+at*dr),Math.hypot(ax+future*dx,ay+future*dy)/r1);
 const strength=clamp(1-distance);
 return {entry,strength,level:.2+.65*strength*(1-.32*smooth(clamp((depth-3)/5.7)))};
}

export function createField(play){
 let previous=null,phase=0,last=-Infinity;
 const pending=[],hits=[],recent=[];
 function discard(){
  const {m}=pending.shift();
  m.waiting=false;m.stage='dissolving';m.strength=0;
 }
 function reset(){
  while(pending.length)discard();
  previous=null;phase=0;
 }
 function update(motes,field,dt,now){
  hits.length=0;
  while(recent.length&&now-recent[0]>=2)recent.shift();
  for(const m of motes){
   if(m.stage!=='eligible'||!m.visible){m.sample=null;continue;}
   const x=m.x-field.x,y=m.y-field.y,old=previous&&m.sample?.id===m.id?m.sample:null;
   const hit=crossing(old?.x??x,old?.y??y,x,y,old?previous.r:field.r,field.r,dt,m.depth);
   m.sample={x,y,id:m.id};
   if(hit)hits.push({...hit,m,x:m.x/field.width,voice:m.voice,at:now,id:m.id,rare:m.rare,cost:m.rare?3:1,s:m.wallS,angle:m.angle});
  }
  previous=field;
  while(pending.length&&now-pending[0].at>lifetime)discard();
  for(const hit of hits.sort((a,b)=>a.entry-b.entry)){
   const m=hit.m;
   m.age=0;
   // Latch before dispatch. Four slots including the immediate onset.
   const reserved=pending.reduce((sum,h)=>sum+h.cost,0)+hit.cost;
   if(recent.length+reserved<=8&&reserved<=4&&Math.max(0,last+spacing-now)+pending.length*spacing<=lifetime){
    m.stage='sounding';m.waiting=true;m.strength=hit.strength;pending.push(hit);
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
