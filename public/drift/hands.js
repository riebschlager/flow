// Capture timestamps and animation frames share the document's monotonic clock.
const stale=160,fade=180,forget=480;
const fingers=['thumb','index','middle','ring','pinky'];
const palm=[0,5,9,13,17];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Centered cover crop. Leave offscreen points outside instead of pinning fingers to edges.
export function projection(source,{width,height}){
 const scale=Math.max(width/source.width,height/source.height);
 return ({x,y})=>({x:width/2+(.5-x)*source.width*scale,y:height/2+(y-.5)*source.height*scale});
}

function measure(hand,project){
 const points=hand.landmarks.map(project);
 if(points.length!==21||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
 const center={x:0,y:0};
 for(const i of palm){
  center.x+=points[i].x/palm.length;
  center.y+=points[i].y/palm.length;
 }
 const span=Math.max(distance(points[0],points[9]),distance(points[5],points[17]));
 if(span<2)return null;
 // MediaPipe's category score describes handedness, not landmark reliability.
 const side=hand.handedness;
 return {points,center,span,label:side?.score>=.8?side.categoryName:null};
}

function cost(track,sample,time,size){
 const dt=Math.min(90,time-track.time);
 const predicted={x:track.center.x+track.vx*dt,y:track.center.y+track.vy*dt};
 const mismatch=track.label&&sample.label&&track.label!==sample.label;
 return distance(predicted,sample.center)+.25*Math.abs(track.span-sample.span)
  +(mismatch ? .055*size : 0)+(track.lost!=null ? .04*size : 0);
}

// Compare both complete assignments, including when only one detection survives.
function associate(tracks,samples,time,size){
 const overlap=samples.length===2&&distance(samples[0].center,samples[1].center)<.32*Math.min(samples[0].span,samples[1].span);
 if(!tracks.length||!samples.length)return {ambiguous:overlap};
 // When both return, the last known position of an absent hand is a weak
 // hint. Give the continuously visible partner priority over that old position.
 const score=(a,b)=>{
  const weight=samples.length===2&&tracks[a].lost!=null&&tracks[1-a]?.lost===null ? .25 : 1;
  return weight*cost(tracks[a],samples[b],time,size);
 };
 if(tracks.length===1&&samples.length===1)return {ambiguous:false};
 const pair=tracks.length===2&&samples.length===2;
 const direct=score(0,0)+(pair?score(1,1):0);
 const swapped=(tracks.length===2?score(1,0):0)+(samples.length===2?score(0,1):0);
 if(swapped<direct){
  if(samples.length===2)samples.reverse();
  else tracks.reverse();
 }
 return {ambiguous:overlap||Math.abs(swapped-direct)<.04*size};
}

function smooth(point,previous,dt,size){
 const speed=distance(point,previous)/size*1000/dt;
 // Settle small tremors, then shed most of the smoothing during a strike.
 // Time constants in ms, speed in short canvas sides per second.
 const tau=5+78/(1+(speed/.26)**3);
 const retain=Math.exp(-dt/tau);
 return {x:point.x+(previous.x-point.x)*retain,y:point.y+(previous.y-point.y)*retain};
}

export function createHands(){
 let tracks=[],last=-Infinity,layout='',serial=0,path=0;
 function reset(time){
  tracks=[];last=time;layout='';
 }
 function lose(track,time){
  track.lost??=time;
  for(const tip of track.tips){tip.active=false;tip.confidence=0;}
 }
 function expire(now){
  for(const t of tracks)if(now-t.time>=stale)lose(t,t.time+stale);
  tracks=tracks.filter(t=>t.lost==null||now-t.lost<forget);
 }
 function update(frame,{width,height},now){
  const time=frame.timestamp;
  if(!Number.isFinite(time)||time<=last||now-time>=stale)return;
  last=time;
  const key=[width,height,frame.width,frame.height].join('/');
  if(key!==layout){layout=key;tracks=[];}
  if(Math.min(width,height,frame.width,frame.height)<=0)return;
  expire(now);
  const size=Math.min(width,height),project=projection(frame,{width,height});
  const samples=frame.hands.slice(0,2).map(hand=>measure(hand,project)).filter(Boolean);
  const {ambiguous}=associate(tracks,samples,time,size);
  if(ambiguous){
   for(const track of tracks)lose(track,now);
   return;
  }
  for(let i=samples.length;i<tracks.length;i++)lose(tracks[i],now);
  for(const [i,s] of samples.entries()){
   const old=tracks[i],dt=old?time-old.time:0;
   const jump=old&&distance(old.center,s.center)>.32*size;
   const fresh=!old||old.lost!=null||dt>=stale||jump;
   const id=old?.id??++serial;
   const points=fresh?s.points:s.points.map((p,j)=>smooth(p,old.points[j],dt,size));
   const tips=fingers.map((name,j)=>{
    const index=4*(j+1),point=points[index],prior=old?.tips[j];
    // A smoothed tip can trail the measured point across the crop boundary.
    const raw=s.points[index];
    const active=raw.x>=0&&raw.x<=width&&raw.y>=0&&raw.y<=height
     &&point.x>=0&&point.x<=width&&point.y>=0&&point.y<=height;
    const continuous=active&&!fresh&&prior.active&&distance(point,prior)<.36*size;
    return {...point,id:id+'-'+name,r:.02*size,active,confidence:active?1:0,path:continuous?prior.path:++path};
   });
   tracks[i]={id,points,tips,time,center:s.center,span:s.span,label:s.label??old?.label,
    vx:fresh?0:(s.center.x-old.center.x)/dt,vy:fresh?0:(s.center.y-old.center.y)/dt,
    lost:null};
  }
 }
 function visible(now){
  expire(now);
  for(const t of tracks)t.opacity=t.lost==null?1:Math.max(0,1-(now-t.lost)/fade)**2;
  return tracks.filter(t=>t.opacity>0);
 }
 return {update,visible,reset};
}
