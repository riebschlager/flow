import * as T from './three-0.180.0.js?rev=drift-102';

const {sin,cos,PI,min,max}=Math,turn=2*PI,V=T.Vector3;
export const step=.375,rings=144,sides=112;
const stride=sides+1,forward=new V(0,0,-1);
const fade=x=>{x=min(1,max(0,x));return x*x*(3-2*x);};
function center(s,v){
 return v.set(4.2*cos(.132*s)+2.6*sin(.071*s),3.1*sin(.111*s+.55)+1.25*cos(.173*s),-s);
}
function tangent(s,v){
 return v.set(-.5544*sin(.132*s)+.1846*cos(.071*s),.3441*cos(.111*s+.55)-.21625*sin(.173*s),-1).normalize();
}
const attribute=(geometry,name,count,size)=>geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(count*size),size)).attributes[name];

// A doubled strip index lets the draw range wrap without ever joining the two open ends.
export function tube(){
 const geometry=new T.BufferGeometry(),pos=attribute(geometry,'position',rings*stride,3),radial=attribute(geometry,'radial',rings*stride,3);
 const along=attribute(geometry,'along',rings*stride,3),uv=attribute(geometry,'uv',rings*stride,2),indices=[],frames=[];
 for(let i=0;i<rings;i++){
  frames.push(new T.Quaternion());
  for(let j=0;j<sides;j++){
   const a=i*stride+j,b=((i+1)%rings)*stride+j;
   indices.push(a,b,a+1,b,b+1,a+1);
  }
 }
 geometry.setIndex(indices.concat(indices));
 const p=new V(),dir=new V(),prev=forward.clone(),rot=new T.Quaternion(),transport=new T.Quaternion(),normal=new V();
 let end=-9;
 function update(distance){
  const start=Math.floor(distance/step)-8;
  if(start+rings-1===end)return;
  const partial=end>=0;
  while(end<start+rings-1){
   const i=++end,s=i*step,k=(i+rings)%rings;
   center(s,p);tangent(s,dir);
   rot.setFromUnitVectors(prev,dir);transport.premultiply(rot).normalize();prev.copy(dir);
   frames[k].copy(transport);
   if(partial)for(const attr of [pos,radial,uv,along])attr.addUpdateRange(k*stride*attr.itemSize,stride*attr.itemSize);
   for(let j=0;j<=sides;j++){
    const a=turn*(j%sides)/sides,n=k*stride+j;
    normal.set(cos(a),sin(a),0).applyQuaternion(transport);
    along.setXYZ(n,dir.x,dir.y,dir.z);pos.setXYZ(n,p.x,p.y,p.z);radial.setXYZ(n,normal.x,normal.y,normal.z);uv.setXY(n,j/sides,s);
   }
  }
  for(const attr of [pos,radial,uv,along])attr.needsUpdate=true;
  geometry.setDrawRange((start+rings)%rings*sides*6,(rings-1)*sides*6);
 }
 function orientation(s,q){
  const i=Math.floor(s/step),k=(i+rings)%rings;
  return q.copy(frames[k]).slerp(frames[(k+1)%rings],s/step-i);
 }
 return {geometry,update,orientation};
}

// A seamless, mipmapped pair of noise fields shared by the vertex and fragment stages.
function noiseMap(){
 const size=256,data=new Uint8Array(size*size*4);
 let seed=34;
 for(let c=0;c<2;c++){
  const grid=Array.from({length:64},()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const sample=(x,y)=>grid[(x&7)+8*(y&7)];
  for(let i=0;i<size*size;i++){
   const x=i%size/32,y=(i>>8)/32,u=x|0,v=y|0,a=fade(x-u),b=fade(y-v);
   data[i*4+c]=255*((1-b)*((1-a)*sample(u,v)+a*sample(u+1,v))+b*((1-a)*sample(u,v+1)+a*sample(u+1,v+1)));
  }
 }
 const map=new T.DataTexture(data,size,size);
 map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
 map.generateMipmaps=map.needsUpdate=true;
 return map;
}
const common=`
uniform float t;
uniform sampler2D flow;
varying vec3 eye,surface;
varying vec2 st;
vec2 noise2d(vec2 p){return texture2D(flow,p).rg-.5;}
`;
function walls(geometry,time,lens){
 const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
  uniforms:{t:time,lens,flow:{value:noiseMap()}},side:T.DoubleSide,
  vertexShader:common+`
   attribute vec3 radial;
   attribute vec3 along;
   vec2 domain(vec2 coord){
    float s=coord.y;
    return vec2(coord.x+.037*sin(.23*s+.08*t)+.009*s,s*.023);
   }
   float radius(vec2 st,float s){
    vec2 swell=noise2d(st+vec2(.006*t,-.004*t));
    vec2 fold=noise2d(st*vec2(2.,1.72)+swell*.17-vec2(.005*t,.011*t));
    return 5.+1.65*swell.x+.83*fold.y+.26*sin(s*.37+t*.24);
   }
   void main(){
    st=domain(uv);
    float r=radius(st,uv.y);
    vec2 h=vec2(.006,0.),v=vec2(0.,.18);
    float da=(radius(domain(uv+h),uv.y)-radius(domain(uv-h),uv.y))/(.012*6.283*r);
    float ds=(radius(domain(uv+v),uv.y+.18)-radius(domain(uv-v),uv.y-.18))/.36;
    surface=normalMatrix*(radial-cross(radial,along)*da-along*ds);
    vec4 view=modelViewMatrix*vec4(position+r*radial,1.);
    eye=-view.xyz;
    gl_Position=projectionMatrix*view;
   }`,
  fragmentShader:common+`
   uniform vec3 lens;
   float silk(float x,float w){return w/(w+x*x);}
   void main(){
    float d=length(eye);
    vec3 n=normalize(surface);
    float rim=pow(1.-abs(dot(n,normalize(eye))),2.);
    vec2 p=st+vec2(.004*t,-.005*t);
    vec2 hand=(gl_FragCoord.xy-lens.xy)/lens.z;
    float wake=1.-smoothstep(.04,2.56,dot(hand,hand));
    p+=.008*wake*(hand+.29*vec2(-hand.y,hand.x));
    vec2 a=noise2d(p);
    vec2 b=noise2d(p*vec2(3.,1.65)+.31*a-vec2(.015*t,.003*t));
    vec2 c=noise2d(p*vec2(8.,4.3)+.58*b+.39*a+.009*t);
    vec2 ripple=noise2d(p*vec2(19.,8.)+c*.62+b*.47-.014*t);
    vec2 warp=.29*a+.092*b+.024*c+.004*ripple;
    vec2 glass=noise2d(p*vec2(2.,1.)+warp+vec2(.012*t,.03));
    vec2 under=noise2d(p*vec2(4.,2.)+warp*1.8+.15*glass-.007*t);
    float h=glass.x+.28*under.y+.06*c.x;
    float f=under.x+.19*b.x+.09*c.y;
    float tint=.5+.5*sin(6.283*st.x+st.y*3.+2.6*a.x+1.4*b.x);
    float l=st.x+.075*a.x+.044*b.y+.009*c.x+.002*ripple.x+.003*t;
    float thread=sin(119.38052*l+.6*glass.x);
    float secondary=sin(119.38052*l+.78+1.8*under.y);
    float veil=(.42*silk(thread,.016)+.21*silk(secondary,.007)+.25*silk(thread,.25));
    veil*=smoothstep(-.24,.34,b.x-a.y*.56)*(1.-smoothstep(.16,.75,fwidth(thread)));
    vec3 hue=mix(vec3(.41,.31,.86),vec3(.045,.79,.84),smoothstep(.14,.85,tint));
    float soft=.085+.18*a.y+.14*b.y+.14*glass.y+.038*c.x;
    float strands=silk(h,.000045)+.48*silk(h-.041,.000014)+.27*silk(h+.022,.000006);
    float glint=(.45*strands+.19*silk(f,.00007))*(.52+b.x)*(.7+rim);
    glint*=1.-smoothstep(.009,.06,fwidth(h));
    glint+=veil*(.36+rim);
    float lace=sin(6.2831853*(47.*l+.6*c.x+.22*ripple.y));
    glint+=.13*silk(lace,.036)*smoothstep(.04,.32,a.x-b.x)*(1.-smoothstep(.15,.9,fwidth(lace)));
    float light=soft+.21*silk(h,.006)+.105*silk(f,.003)+rim*(.45+.48*b.y);
    vec3 color=vec3(.009,.018,.062)+hue*max(.0,light)*(.66+.62*a.x)+mix(hue,vec3(.82,1.,1.),.4)*glint;
    color+=vec3(.26,.35,.39)*rim*rim*(.58+glass.x);
    color+=vec3(.23,.098,.106)*smoothstep(.23,.52,a.y+.38*b.y)*(.55+light);
    float air=smoothstep(6.,19.,d);
    color*=1.-.43*air;
    color+=vec3(.056,.163,.18)*smoothstep(13.,31.,d);
    vec3 mist=vec3(.069,.27,.38)+vec3(.035,.077,.09)*sin(st.y*5.+.03*t);
    color=mix(color,mist,smoothstep(8.,33.,d)*.94);
    color=mix(color,vec3(.055,.176,.255),smoothstep(21.,45.,d));
    color*=.76+.24*smoothstep(.48,.93,eye.z/d);
    gl_FragColor=vec4(color,1.);
   }`
 }));
 mesh.frustumCulled=false;
 return mesh;
}

const dustCount=1100,count=15,spacing=.84,grains=20;
function lights(time){
 const geo=new T.BufferGeometry(),total=dustCount+count*(1+grains);
 const positions=attribute(geo,'position',total,3),style=attribute(geo,'style',total,3);
 const focus=attribute(geo,'focus',total,1),scale={value:1};
 const points=new T.Points(geo,new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{t:time,scale},
  vertexShader:`
   uniform float scale;
   attribute float focus;
   attribute vec3 style;
   varying vec3 v;
   varying float clarity;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*p;
    gl_PointSize=scale*style.x;
    v=style;clarity=focus;
   }`,
  fragmentShader:`
   uniform float t;
   varying vec3 v;
   varying float clarity;
   void main(){
    vec2 p=gl_PointCoord*2.-1.;
    float r=length(p);
    if(v.z<0.){
     gl_FragColor=vec4(vec3(.59,.85,1.),v.y*exp(-4.8*r*r));
     return;
    }
    float i=v.z;
    vec3 hue=i<.5?vec3(1.,.49,.21):i<1.5?vec3(1.,.79,.29):i<2.5?vec3(.17,.91,1.):vec3(.69,.48,1.);
    if(clarity<0.){
     gl_FragColor=vec4(mix(hue,vec3(1.),.36),v.y*exp(-5.*r*r));
     return;
    }
    float a=.6*sin(t*.48+i)+i*1.9;
    vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
    float core=i<.5?r:i<1.5?length(q*vec2(.72,1.29)):i<2.5?(.79*abs(q.x)+.92*abs(q.y)):length(vec2(abs(q.x)-.038,q.y)*vec2(1.5,1.));
    // Overlapping petals keep the glow centered as the current turns.
    float theta=atan(q.y,q.x+1.e-6);
    float petal=cos(4.*theta+.73*sin(t*.56+i)+.62*sin(3.*theta));
    float fold=sin(3.*theta-.51*t+i);
    float inner=r-.173-.032*petal-.014*fold;
    float outer=r-.225+.043*fold-.022*petal;
    float corona=(.33+.16*fold)*exp(-65.*abs(inner))
                +(.17+.13*petal)*exp(-49.*abs(outer));
    vec3 light=hue*(.49*exp(-3.98*r)+(.52+.78*clarity)*exp(-15.*r)+corona);
    light+=vec3(1.,.98,.93)*clarity*(1.-smoothstep(.073,.115,core));
    gl_FragColor=vec4(light,v.y*(1.-smoothstep(.73,1.,r)));
   }`
 }));
 points.frustumCulled=false;
 return {points,positions,style,focus,scale};
}

// Conservative sight corridor. Even at the deepest trough the wall radius
// exceeds 3.49. Test the chord to the eye against the curved centerline.
const sight=new V(),spine=new V();
export function inView(camera,point,start,d){
 for(let j=1;j<=6;j++){
  const u=j/6;
  sight.lerpVectors(camera.position,point,u);
  if(sight.distanceToSquared(center(start+d*u,spine))>3.34**2)return false;
 }
 return true;
}

export function project(m,camera,w,h,start){
 const ndc=sight.copy(m.point).project(camera);
 m.x=(1+ndc.x)*w*.5;m.y=(1-ndc.y)*h*.5;
 m.visible=m.depth>1.99&&m.depth<11.04&&Math.abs(ndc.z)<1&&Math.abs(ndc.x)<1&&Math.abs(ndc.y)<1&&inView(camera,m.point,start,m.depth);
}

function spawn(m,id,s){
 const group=Math.floor(id/7),index=id%7;
 Object.assign(m,{id,s,voice:index<3?[2,0,1][group%2?2-index:index]:(id+2)%4,group,index,
  stage:'distant',waiting:false,cloud:null,sample:null,age:0,strength:0,pullX:0,pullY:0,glow:0});
 return m;
}

export function createCurrent(canvas){
 const renderer=canvas&&new T.WebGLRenderer({canvas,alpha:false,antialias:true});
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(74,1,.1,62),path=tube(),time={value:0},wallTime={value:0};
 const swarm=lights(time),{positions,style,focus}=swarm,lens={value:new V(0,0,1)};
 if(renderer){
  renderer.setClearColor(0x0e2d41);
  scene.add(walls(path.geometry,wallTime,lens),swarm.points);
 }
 const q=new T.Quaternion(),p=new V(),offset=new V(),axis=new V(),origin=new V(),aim=new V(),rotation=new T.Quaternion();
 const motes=Array.from({length:count},(_,i)=>spawn({point:new V()},i,2+i*spacing));
 const dust=Array.from({length:dustCount},()=>[Math.random()*26,Math.random()*turn,Math.sqrt(Math.random())*4.6,Math.random()]);
 let dirty=true,drift=0,distance=0,next=count,width,height,px=0,py=0,initialized=false,lead=null,restAt=Infinity,restX=0,restY=0,still=0;
 function resize(w,h){
  dirty=true;width=w;height=h;camera.aspect=w/h;
  camera.fov=74+max(0,1-w/h)*33;camera.updateProjectionMatrix();
  if(renderer){
   const ratio=min(devicePixelRatio,1.65,Math.sqrt(2200000/(w*h)));
   renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);swarm.scale.value=ratio;
  }
 }
 function welcome(x=0,y=0){
  restX=x;restY=y;
  restAt=time.value+9+2.6*sin(next*3.7);
  lead=null;
  for(const m of motes){
   if(m.stage!=='eligible'&&m.stage!=='distant')continue;
   if(!lead||Math.abs(m.s-drift-6.7)<Math.abs(lead.s-drift-6.7))lead=m;
  }
  if(!lead)return;
  lead.start=time.value;lead.targetX=x;lead.targetY=y;
 }
 function locate(s,x,y){
  path.orientation(s,q);
  return center(s,p).add(offset.set(x,y,0).applyQuaternion(q));
 }
 // A released cloud lives independently of the slot that launched it.
 const clouds=Array.from({length:count},()=>({origin:new V(),end:0}));
 let cloud=0;
 function release(m,t){
  const c=clouds[cloud++%count];
  m.cloud=c;c.origin.copy(m.point);c.start=t;c.end=t+1.5+1.9*m.strength;
  c.voice=m.voice;c.power=m.strength;c.seed=m.id;
 }
 function scatter(t,reduced){
  let k=dustCount+count;
  for(const c of clouds){
   if(t>=c.end)continue;
   const age=t-c.start,u=age/(c.end-c.start);
   for(let j=0;j<grains;j++){
    const a=j*2.4+c.seed+.6*age,r=(.03+.04*(j%5))*Math.sqrt(age)*(.8+c.power);
    const lift=reduced?0:age*(.08+.04*sin(j));
    positions.setXYZ(k,c.origin.x+r*cos(a),c.origin.y+r*sin(a)+lift,c.origin.z-age*(.66+.23*cos(j)));
    style.setXYZ(k,3+j%5,(.5+.38*c.power)*fade(age/.09)*fade(1-u),c.voice);
    focus.setX(k++,-1);
   }
  }
  swarm.points.geometry.setDrawRange(0,k);
 }
 function frame(dt,x,y,reduced,hand){
  if(!dirty&&!dt)return motes;
  dirty=false;
  const t=time.value+=dt;
  wallTime.value+=reduced?0:dt;
  const travel=dt*(1.29+.15*sin(.145*t)+.08*sin(.31*t));
  if(!reduced)distance+=travel;
  drift+=reduced?dt*.55:travel;
  path.update(distance);
  const ease=1-Math.exp(-dt*2.4),factor=reduced?0:1/max(1,Math.hypot(x,y));
  px+=(x*factor-px)*ease;py+=(y*factor-py)*ease;
  center(distance,camera.position);
  // Keep a level horizon even when the transported wall frame accumulates twist.
  center(distance+4.8,aim).sub(center(distance,p)).normalize();
  camera.quaternion.identity();
  camera.lookAt(p.copy(camera.position).add(aim));
  rotation.copy(camera.quaternion);
  if(!initialized){initialized=true;view.copy(rotation);}
  view.slerp(rotation,ease);
  camera.position.add(offset.set(.195*px,-.195*py,0).applyQuaternion(view));
  camera.quaternion.copy(view);camera.rotateZ(-px*.025);
  camera.updateMatrixWorld();
  const fx=hand?.x??(1+x)*width/2,fy=hand?.y??(1+y)*height/2,radius=hand?.r??min(width,height)*.07;
  lens.value.set(fx,height-fy,radius).multiplyScalar(swarm.scale.value);
  if(Math.hypot(x-restX,y-restY)>.018){still=0;restX=x;restY=y;}
  else still+=dt;
  if(t>=restAt&&still>1.4)welcome(x,y);
  for(let i=0;i<dustCount;i++){
   const [base,angle,r,size]=dust[i],d=(base-distance%26+26)%26,a=angle+.11*sin(.38*wallTime.value+base);
   locate(distance+d,r*cos(a)+.14*sin(wallTime.value*.4+angle),r*sin(a));
   positions.setXYZ(i,p.x,p.y,p.z);
   style.setXYZ(i,(1.6+size*3.2)*min(2.8,6/(d+1)+.5),(.11+.37*size)*fade(d/1.5)*fade((26-d)/13),-1);
  }
  for(let i=0;i<count;i++){
   const m=motes[i],k=i+dustCount;
   if(m.s-drift<1.1){
    if(m===lead)lead=null;
    spawn(m,next++,m.s+count*spacing);
   }
   const d=m.depth=m.s-drift,a=.84+m.id*2.4+.48*sin(m.id*31.3)+.42*sin(t*.46+m.id)+.12*t;
   const spread=min(1,camera.aspect*1.32),r=2.02+.89*sin(m.id*9.17+t*.36);
   let u=r*cos(a)*spread,v=r*sin(a);
   if(m.index<3){
    // Three voices curl around a shared axis. Reverse every other phrase.
    const j=m.index-1,b=m.group*2.4+.21*t,sign=m.group%2?-1:1;
    u=spread*(1.78*cos(b)+sign*j*.96);
    v=1.91*sin(b)+.58*(j*j-.5)*cos(b)+.44*j;
   }
   locate(distance+d,u,v);
   if(m===lead){
    // Aim at the resting position captured when the arc began. Never chase.
    const age=t-m.start;
    const ray=offset.set(m.targetX,m.targetY,.5).unproject(camera).sub(camera.position).normalize().applyQuaternion(q.invert());
    axis.copy(camera.position).sub(center(distance+d,origin)).applyQuaternion(q);
    axis.addScaledVector(ray,-axis.z/ray.z);
    axis.x+=min(1.7,spread*2.1)*sin((age-2.1)*1.05);
    axis.y+=.38*sin((age-2.1)*1.4);
    p.lerp(axis.clampLength(0,3.06).applyQuaternion(q.invert()).add(origin),fade(age/1.35));
   }
   m.point.copy(p);
   project(m,camera,width,height,distance);
   if(m.stage==='distant'&&d<=8.7)m.stage='eligible';
   const active=m.stage==='eligible'&&m.visible;
   const dx=fx-m.x,dy=fy-m.y,near=active?fade((1.6-Math.hypot(dx,dy)/radius)/.66):0;
   const pull=1-Math.exp(-dt*8);
   m.glow+=(near-m.glow)*pull;
   m.pullX+=((dx-.31*dy)*near*.14-m.pullX)*pull;
   m.pullY+=((dy+.31*dx)*near*.14-m.pullY)*pull;
   if(Math.abs(m.pullX)+Math.abs(m.pullY)>.01){
    // Translate parallel to the image plane at the actual view depth.
    const units=-p.applyMatrix4(camera.matrixWorldInverse).z*2/(height*camera.projectionMatrix.elements[5]);
    m.point.add(offset.set(m.pullX*units,-m.pullY*units,0).applyQuaternion(camera.quaternion).clampLength(0,.21));
    project(m,camera,width,height,distance);
   }
   if(m.stage==='dissolving'&&m.cloud){
    // After release the core should travel with its dust, even on a fast arc.
    m.point.copy(m.cloud.origin);m.point.z-=.66*m.age;
    project(m,camera,width,height,distance);
   }
   positions.setXYZ(k,m.point.x,m.point.y,m.point.z);
   if(!m.waiting)m.age+=dt;
   if(m.stage==='sounding'&&m.age>=.12){
    release(m,t);m.stage='dissolving';m.age=0;
   }
   const fading=m.stage==='dissolving';
   const bloom=m.stage==='sounding'?fade(m.age/.12):m.cloud?fade(1-m.age/.44):0;
   const alpha=fade((d-1.45)/1.5)*fade((12.8-d)/4.8)*(fading?fade(1-m.age/.46):1);
   const size=min(158,max(50,1080/(d+3.5)))*min(1.2,max(.78,min(width,height)/700));
   const clarity=m.stage==='distant' ? .12+.32*fade((9.4-d)/.7):.77+.23*fade((8.7-d)/2);
   focus.setX(k,clarity+.32*m.glow+bloom*m.strength);
   style.setXYZ(k,size*(1+.26*m.glow+bloom*(.18+.29*m.strength)),alpha*(.56+.44*clarity+.29*m.glow+.24*bloom),m.voice);
  }
  scatter(t,reduced);
  positions.needsUpdate=style.needsUpdate=focus.needsUpdate=true;
  renderer?.render(scene,camera);
  return motes;
 }
 const view=new T.Quaternion();
 return {resize,frame,welcome,camera};
}
