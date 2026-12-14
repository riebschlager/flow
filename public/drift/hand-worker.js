// Classic worker so the MediaPipe loader can use importScripts for WASM.
// Termination discards the entire graph, including an in-progress model load.
(async()=>{
 const root=self.location.origin+'/drift/vision-0.10.32';
 const {FilesetResolver,HandLandmarker}=await import(root+'/vision_bundle.mjs');
 const files=await FilesetResolver.forVisionTasks(root);
 const tracker=await HandLandmarker.createFromOptions(files,{
  baseOptions:{modelAssetPath:root+'/hand.task',delegate:'CPU'},
  runningMode:'VIDEO',numHands:2
 });
 self.onmessage=({data:{bitmap,timestamp}})=>{
  try{
   const {width,height}=bitmap;
   const {landmarks,worldLandmarks,handedness}=tracker.detectForVideo(bitmap,timestamp);
   self.postMessage({timestamp,width,height,landmarks,worldLandmarks,handedness});
  }catch{
   self.postMessage({error:'Tracking stopped'});
  }finally{bitmap.close();}
 };
 self.postMessage({ready:true});
})().catch(()=>self.postMessage({error:'Tracker failed to load'}));
