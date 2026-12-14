import {createHands} from './hands.js?rev=1';

// Weave bowed strands through the joints. All strands converge at the actual tip.
function strand(ctx,nodes,width,bow){
 const p=nodes.map((node,i)=>{
  const a=nodes[i-1]??node,b=nodes[i+1]??node;
  const offset=bow*[0,.8,1,-.34,0][i]/(Math.hypot(b.x-a.x,b.y-a.y)||1);
  return {x:node.x+(a.y-b.y)*offset,y:node.y+(b.x-a.x)*offset};
 });
 ctx.beginPath();
 ctx.moveTo(p[0].x,p[0].y);
 for(let i=1;i<p.length;i++){
  const a=p[i-1],b=p[i],prev=p[i-2]??a,next=p[i+1]??b;
  ctx.bezierCurveTo(a.x+(b.x-prev.x)/6,a.y+(b.y-prev.y)/6,
   b.x-(next.x-a.x)/6,b.y-(next.y-a.y)/6,b.x,b.y);
 }
 ctx.lineWidth=width;
 ctx.stroke();
}

function draw(ctx,{points,tips,opacity},flashes,now){
 const base=points[0];
 const axis={x:points[17].x-points[5].x,y:points[17].y-points[5].y};
 ctx.globalAlpha=opacity;
 for(const [i,tip] of tips.entries()){
  const {x,y,r}=tip;
  const spread=(i-2)*.105;
  const wrist={x:base.x+spread*axis.x,y:base.y+spread*axis.y};
  const nodes=[wrist,...points.slice(4*i+1,4*i+4),tip];
  const silk=ctx.createLinearGradient(wrist.x,wrist.y,x,y);
  silk.addColorStop(0,'#9799ff00');
  silk.addColorStop(.38,'#a1bfff83');
  silk.addColorStop(.78,'#86f6eea6');
  silk.addColorStop(1,'#dbfffdcf');
  ctx.strokeStyle=silk;
  const bend=(i-2)*r*.16;
  ctx.globalAlpha=opacity*.16;
  strand(ctx,nodes,r*.76,bend);
  ctx.globalAlpha=opacity*.42;
  strand(ctx,nodes,Math.max(.65,r*.055),bend+r*.52);
  strand(ctx,nodes,Math.max(.65,r*.055),bend-r*.52);
  ctx.globalAlpha=opacity;
  strand(ctx,nodes,Math.max(1,r*.105),bend);

  const pearl=ctx.createRadialGradient(x,y,0,x,y,2.35*r);
  for(const [stop,color] of [[0,'#ffffff'],[.09,'#edffff'],[.2,'#adfff9ce'],[.32,'#77ecff87'],[.41,'#a6fff582'],[.53,'#78ddff3c'],[.7,'#739bff21'],[1,'#6564ff00']]){
   pearl.addColorStop(stop,color);
  }
  ctx.fillStyle=pearl;
  ctx.fillRect(x-2.35*r,y-2.35*r,4.7*r,4.7*r);
  const flash=flashes.get(tip.id);
  if(flash&&flash.path===tip.path&&tip.active){
   const age=Math.max(0,now-flash.at)/320;
   ctx.globalAlpha=opacity*flash.light*(1-age)**2;
   const wash=ctx.createRadialGradient(x,y,0,x,y,2*r);
   wash.addColorStop(0,'#fffef0');
   wash.addColorStop(.32,'#ffe4b5ae');
   wash.addColorStop(.65,'#a3ffe357');
   wash.addColorStop(1,'#86efff00');
   ctx.fillStyle=wash;
   ctx.fillRect(x-2*r,y-2*r,4*r,4*r);
   const thread=ctx.createLinearGradient(nodes[3].x,nodes[3].y,x,y);
   thread.addColorStop(0,'#90ffef00');
   thread.addColorStop(1,'#ffe8ae');
   ctx.strokeStyle=thread;
   strand(ctx,[nodes[3],tip],r*.24,0);
   ctx.globalAlpha=opacity;
  }
  // A crescent facing the current along the finger, with no closed outline.
  const angle=Math.atan2(y-nodes[3].y,x-nodes[3].x);
  ctx.beginPath();
  ctx.ellipse(x,y,r*.96,r*.9,angle,-1.4,.85);
  ctx.strokeStyle='#cefffda6';
  ctx.lineWidth=Math.max(.85,r*.08);
  ctx.stroke();
 }
}

export function createHandLight(main,win){
 const hands=createHands(),canvas=main.ownerDocument.createElement('canvas');
 canvas.setAttribute('aria-hidden','true');
 const ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('Canvas unavailable');
 main.querySelector('canvas').after(canvas);
 const flashes=new Map();
 function flash({tip,path,strength},at){
  flashes.set(tip,{path,at,light:.58+.42*strength});
 }
 let dirty=false;
 function clear(){
  if(dirty)ctx.clearRect(0,0,canvas.width,canvas.height);
  dirty=false;
 }
 function frame(now,{width,height}){
  for(const [id,f] of flashes)if(now-f.at>=320)flashes.delete(id);
  const visible=hands.visible(now);
  if(!visible.length){clear();return visible;}
  const scale=Math.min(win.devicePixelRatio||1,2,Math.sqrt(2200000/(width*height)));
  const w=Math.round(width*scale),h=Math.round(height*scale);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.setTransform(1,0,0,1,0,0);
  clear();
  ctx.setTransform(w/width,0,0,h/height,0,0);
  ctx.globalCompositeOperation='screen';
  for(const hand of visible)draw(ctx,hand,flashes,now);
  dirty=true;
  return visible;
 }
 return {update:hands.update,frame,flash,reset(time){flashes.clear();hands.reset(time);clear();},dispose(){canvas.remove();}};
}
