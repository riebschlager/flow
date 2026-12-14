// Only the latest observation lives here. Coordinates are unmirrored source
// coordinates. Neither array order nor handedness is a persistent identity.
const tips={thumb:4,index:8,middle:12,ring:16,pinky:20};
export function observation({timestamp,width,height,landmarks,handedness,worldLandmarks}){
 return {timestamp,width,height,hands:landmarks.slice(0,2).map((points,i)=>({
  landmarks:points,worldLandmarks:worldLandmarks[i],handedness:handedness[i]?.[0],
  fingertips:Object.fromEntries(Object.entries(tips).map(([name,index])=>[name,points[index]]))
 }))};
}

function stopTracks(stream){stream?.getTracks().forEach(track=>track.stop());}
const errors={
 NotAllowedError:'Access denied',SecurityError:'Camera blocked',
 NotFoundError:'No camera found',NotReadableError:'Camera busy',
 OverconstrainedError:'Camera unavailable'
};

export function createCamera({win,doc,notify,load,ready,observe}){
 let session=null,latest=null;
 function stop(message){
  const s=session;
  if(!s)return;
  session=null;
  latest=null;
  s.life.abort();
  win.clearTimeout(s.timeout);
  stopTracks(s.stream);
  s.worker?.terminate();
  if(s.video){
   if(s.video.requestVideoFrameCallback)s.video.cancelVideoFrameCallback(s.callback);
   else win.cancelAnimationFrame(s.callback);
   s.video.pause();
   s.video.srcObject=null;
  }
  notify(message?'error':'off',message);
 }

 async function start(){
  if(session||doc.hidden)return;
  const s=session={life:new AbortController()};
  const live=()=>session===s;
  const fail=message=>{if(live())stop(message);};
  const watch=ms=>{
   win.clearTimeout(s.timeout);
   s.timeout=win.setTimeout(()=>fail('Tracking timed out'),ms);
  };
  notify('permission','Allow camera access');
  if(!win.navigator?.mediaDevices?.getUserMedia)return fail('Camera unavailable');
  if(!win.Worker||!win.createImageBitmap||!win.OffscreenCanvas)return fail('No tracking support');
  try{
   const stream=await win.navigator.mediaDevices.getUserMedia({
    audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}}
   });
   if(!live())return stopTracks(stream);
   s.stream=stream;
   const track=stream.getVideoTracks()[0];
   if(!track||track.readyState==='ended')return fail('Camera lost');
   const lost=()=>fail('Camera lost');
   track.addEventListener('ended',lost,{signal:s.life.signal});
   stream.addEventListener('inactive',lost,{signal:s.life.signal});
   notify('loading','Loading hand tracker');
   watch(45000);
   const video=s.video=doc.createElement('video');
   video.muted=video.playsInline=true;
   video.srcObject=stream;
   const worker=s.worker=new win.Worker('/drift/hand-worker.js?rev=1');
   worker.onerror=worker.onmessageerror=()=>fail('Tracker failed');
   let previous=-1,count=-1;
   // Schedule only after the previous inference returns. Never queue frames.
   function schedule(){
    if(!live())return;
    s.callback=video.requestVideoFrameCallback
     ?video.requestVideoFrameCallback(frame):win.requestAnimationFrame(frame);
   }
   async function frame(timestamp){
    if(!live())return;
    if(video.readyState<2||video.currentTime===previous)return schedule();
    previous=video.currentTime;
    let bitmap;
    try{
     bitmap=await win.createImageBitmap(video);
     if(!live())return bitmap.close();
     worker.postMessage({bitmap,timestamp},[bitmap]);
    }catch{
     bitmap?.close();
     fail('Camera frame failed');
    }
   }
   worker.onmessage=async({data})=>{
    if(!live())return;
    if(data.error)return fail(data.error);
    if(data.ready){
     try{
      if(load){
       const create=await load();
       if(!live())return;
       ready(create);
      }
     }catch{return fail('Hand display failed');}
     watch(10000);
     return schedule();
    }
    latest=observation(data);
    observe?.(latest);
    watch(5000);
    if(count!==latest.hands.length){
     count=latest.hands.length;
     notify(count?'tracking':'looking',count?'Tracking '+count+(count===1?' hand':' hands'):'Looking for hands');
    }
    schedule();
   };
   await video.play();
  }catch(error){
   fail(s.stream?'Tracker start failed':errors[error.name]??'Camera start failed');
  }
 }
 return {start,stop:()=>stop(),get latest(){return latest;}};
}
