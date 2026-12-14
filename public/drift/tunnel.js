import * as T from './three-0.180.0.js?rev=drift-102';

import {memory,capacity,mood,breathe,speed} from './memory.js?rev=drift-124';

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
uniform vec3 chamber;
varying vec3 imprint;
uniform sampler2D flow;
varying vec3 eye,surface;
varying vec2 st;
vec2 noise2d(vec2 p){return texture2D(flow,p).rg-.5;}
`;
function walls(geometry,time,lens,chamber,horizon,traces,traceCount,radial,space){
 const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
  uniforms:{...radial,...space,t:time,lens,chamber,horizon,traceCount,fronts:{value:traces.fronts},colors:{value:traces.colors},echoes:{value:traces.echoes},flow:{value:noiseMap()}},side:T.DoubleSide,
  vertexShader:common+`
   uniform int traceCount;
   uniform vec4 fronts[${capacity}],colors[${capacity}],echoes[${capacity}];
   attribute vec3 radial;
   attribute vec3 along;
   vec2 domain(vec2 coord){
    float s=coord.y;
    return vec2(coord.x+.037*sin(.23*s+.08*t)+.009*s,s*.023);
   }
   float radius(vec2 st,float s){
    vec2 swell=noise2d(st+vec2(.006*t,-.004*t));
    vec2 fold=noise2d(st*vec2(2.,1.72)+swell*.17-vec2(.005*t,.011*t));
    return 5.+chamber.x+1.65*swell.x+.83*fold.y+.26*sin(s*.37+t*.24);
   }
   void main(){
    st=domain(uv);
    float r=radius(st,uv.y);
    imprint=vec3(0.);
    // Absolute axial distance and shortest arc in the transported ring frame.
    // Compute broad lobes on the lattice. Fine structure comes from the glass below.
    for(int i=0;i<traceCount;i++){
     vec4 wave=fronts[i];
     float dy=uv.y-wave.y;
     if(abs(dy)>12.)continue;
     float dx=31.416*(fract(uv.x-wave.x+.5)-.5);
     float dist=length(vec2(dx,dy*.84))*(1.+.19*(r-5.-chamber.x));
     float w=wave.z;
     float shell=1.-smoothstep(.0,.77+.17*w,abs(dist-w));
     float inner=1.-smoothstep(.0,1.25,abs(dist-.47*w));
     // Echo repeats leave the same origin as thinner rings, one per audible repeat.
     vec4 e=echoes[i];
     float rings=e.y*(1.-smoothstep(0.,.5+.12*e.x,abs(dist-e.x)))+e.w*(1.-smoothstep(0.,.5+.12*e.z,abs(dist-e.z)));
     imprint+=colors[i].rgb*(wave.w*(1.+colors[i].a*.52*inner)*(shell+.39*inner)+rings);
    }
    vec2 h=vec2(.006,0.),v=vec2(0.,.18);
    float da=(radius(domain(uv+h),uv.y)-radius(domain(uv-h),uv.y))/(.012*6.283*r);
    float ds=(radius(domain(uv+v),uv.y+.18)-radius(domain(uv-v),uv.y-.18))/.36;
    surface=normalMatrix*(radial-cross(radial,along)*da-along*ds);
    vec4 view=modelViewMatrix*vec4(position+r*radial,1.);
    eye=-view.xyz;
    gl_Position=projectionMatrix*view;
   }`,
  fragmentShader:common+`
   uniform vec3 lens,horizon,orbit;
   uniform vec4 energyKeys,cueKeys;
   uniform float reveal,pull;
   uniform vec4 atmos,swell,swellMix;
   float silk(float x,float w){return w/(w+x*x);}
   void main(){
    float d=length(eye);
    vec3 n=normalize(surface);
    float rim=pow(1.-abs(dot(n,normalize(eye))),2.);
    vec2 p=st+vec2(.004*t,-.005*t);
    vec2 hand=(gl_FragCoord.xy-lens.xy)/lens.z;
    float wake=1.-smoothstep(.04,2.56,dot(hand,hand));
    p+=.008*wake*(hand+.29*vec2(-hand.y,hand.x));
    vec2 reach=(gl_FragCoord.xy-orbit.xy)/orbit.z;
    if(pull>0.)p+=.012*pull*reach*(1.-smoothstep(.1,2.1,dot(reach,reach)));
    vec2 sq=(gl_FragCoord.xy-swell.xy)/swell.z;
    if(swell.w>0.)p+=.007*swell.w*sq*exp(-.9*dot(sq,sq));
    vec2 a=noise2d(p);
    vec2 b=noise2d(p*vec2(3.,1.65)+.31*a-vec2(.015*t,.003*t));
    vec2 c=noise2d(p*vec2(8.,4.3)+.58*b+.39*a+.009*t);
    vec2 ripple=noise2d(p*vec2(19.,8.)+c*.62+b*.47-.014*t);
    float energy=dot(imprint,vec3(.33));
    vec2 warp=.29*a+.092*b+.024*c+.004*ripple+.033*energy*(c+b);
    vec2 glass=noise2d(p*vec2(2.,1.)+warp+vec2(.012*t,.03));
    vec2 under=noise2d(p*vec2(4.,2.)+warp*1.8+.15*glass-.007*t);
    float h=glass.x+.28*under.y+.06*c.x;
    float f=under.x+.19*b.x+.09*c.y;
    float tint=.5+.5*sin(6.283*st.x+st.y*3.+2.6*a.x+1.4*b.x);
    float l=st.x+.075*a.x+.044*b.y+.009*c.x+.002*ripple.x+.003*t+.002*chamber.x*b.y;
    float thread=sin(119.38052*l+.6*glass.x);
    float secondary=sin(119.38052*l+.78+1.8*under.y);
    float veil=(.42*silk(thread,.016)+.21*silk(secondary,.007)+.25*silk(thread,.25));
    veil*=smoothstep(-.24,.34,b.x-a.y*.56)*(1.-smoothstep(.16,.75,fwidth(thread)));
    vec3 hue=mix(vec3(.41,.31,.86),vec3(.045,.79,.84),smoothstep(.14,.85,tint));
    float soft=.085+.18*a.y+.14*b.y+.14*glass.y+.038*c.x;
    float strands=silk(h,.000045)+.48*silk(h-.041,.000014)+.27*silk(h+.022,.000006);
    float glint=(.45*strands+.19*silk(f,.00007))*(.52+b.x)*(.7+rim);
    glint*=1.-smoothstep(.009,.06,fwidth(h));
    // A larger room diffuses the sharpest highlights.
    glint*=1.-.34*atmos.x*atmos.x;
    glint+=veil*(.36+rim);
    float lace=sin(6.2831853*(47.*l+.6*c.x+.22*ripple.y));
    glint+=.13*silk(lace,.036)*smoothstep(.04,.32,a.x-b.x)*(1.-smoothstep(.15,.9,fwidth(lace)));
    float light=soft+.21*silk(h,.006)+.105*silk(f,.003)+rim*(.45+.48*b.y);
    vec3 color=vec3(.009,.018,.062)+hue*max(.0,light)*(.66+.62*a.x)+mix(hue,vec3(.82,1.,1.),.4)*glint;
    color+=vec3(.26,.35,.39)*rim*rim*(.58+glass.x);
    color+=vec3(.23,.098,.106)*smoothstep(.23,.52,a.y+.38*b.y)*(.55+light);
    color*=chamber.y+chamber.z*vec3(.095,.018,-.047);
    vec3 stain=imprint/(1.+imprint*.84);
    color+=stain*max(.045,.26+.32*b.y+.21*c.x+.37*rim+.96*glint+.43*silk(h,.003));
    float air=smoothstep(6.,19.+chamber.x*2.,d);
    color*=1.-.43*air;
    vec3 dawn=mix(vec3(.065,.24,.48),vec3(.48,.21,.14),.5+.5*horizon.x);
    color+=smoothstep(3.,14.,d)*(.35+light+.35*b.y)*(
      dawn*horizon.y*.14+vec3(.044,.097,.13)*horizon.z*(.72+.6*rim));
    color+=vec3(.056,.163,.18)*smoothstep(13.,31.,d);
    // Reverb: light hangs in the water a little longer and the distance softens.
    color+=vec3(.05,.13,.18)*atmos.y*(.5+.5*b.y+.35*glass.y)*smoothstep(1.5,10.,d);
    vec3 mist=vec3(.069,.27,.38)+vec3(.035,.077,.09)*sin(st.y*5.+.03*t);
    color=mix(color,mist,smoothstep(8.-2.5*atmos.w,33.-6.*atmos.x*atmos.x,d)*.94);
    color=mix(color,vec3(.067,.239,.333),smoothstep(18.,36.,d));
    color*=.76+.24*smoothstep(.48,.93,eye.z/d);
    // Four caustics break up in the same folds as the wall. Keep the
    // angular gaps soft, letting the brighter inner reflection trail a hand.
    if(reveal>0. && dot(reach,reach)<2.56){
     float radius=length(reach);
     vec4 axes=vec4(reach.y,reach.x,-reach.y,-reach.x)/max(.001,radius);
     vec4 lobes=smoothstep(vec4(.73),vec4(1.),axes);
     float arc=dot(lobes,vec4(1.));
     float key=dot(lobes,energyKeys),cue=dot(lobes,cueKeys);
     float u=radius-.73+.057*glass.x+.035*b.y+.018*under.x;
     float hair=silk(u,.00018)+.34*silk(u+.026+.106*a.x,.000075);
     float glow=silk(u,.017)*(.68+.53*glass.y+.22*c.x);
     vec3 ice=mix(vec3(.43,.68,1.),vec3(.55,1.,.92),key);
     vec3 ray=ice*(arc*.41+key*.48)*(hair*.76+glow*.53);
     ray+=vec3(.64,1.,.94)*key*silk(u+.113+.09*b.x,.00032)*(.56+glass.y);
     ray+=vec3(1.,.64,.31)*cue*(silk(u-.11+.045*b.y,.00045)+glow);
     color+=reveal*(ray*(1.-smoothstep(1.15,1.6,radius))+
       vec3(.25,.44,.53)*silk(radius-.20,.00023)*.38);
    }
    // The performing hand: ripples at the echo cadence, haze with the room.
    if(swell.w>0.){
     float r=length(sq);
     if(r<3.4){
      // Rings bend and break in the same folds as the wall, like light on moving water.
      float u=r/swellMix.z-swellMix.w+.34*glass.x+.21*b.y+.08*under.x;
      float ripple=pow(.5+.5*cos(6.2831853*u),10.)*smoothstep(.1,.42,r)*exp(-r*1.1);
      ripple*=smoothstep(-.18,.3,b.x+.7*glass.y-.25*a.y);
      float haze=exp(-r*r*(1.5-1.05*atmos.x));
      color+=swell.w*(vec3(.5,.86,.98)*ripple*swellMix.x*.42+vec3(.29,.33,.6)*haze*swellMix.y*.2);
     }
    }
    gl_FragColor=vec4(color,1.);
   }`
 }));
 mesh.frustumCulled=false;
 return mesh;
}

const dustCount=1100,count=15,spacing=.84,grains=20,extraCount=8,cycle=count*spacing;
export const slots=count+extraCount;
function lights(time){
 const geo=new T.BufferGeometry(),total=dustCount+slots+capacity*grains;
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
    float i=mod(v.z,4.);
    vec3 hue=i<.5?vec3(1.,.49,.21):i<1.5?vec3(1.,.79,.29):i<2.5?vec3(.17,.91,1.):vec3(.69,.48,1.);
    if(clarity<0.){
     gl_FragColor=vec4(mix(hue,vec3(1.),.36),v.y*exp(-5.*r*r));
     return;
    }
    if(v.z>=4.){
     float pulse=sin(1.84*t);
     vec2 q=p*vec2(1.+.084*pulse,1.-.067*pulse);
     q.y+=.052+.042*sin(5.*q.x+t*.71);
     float cap=length(q*vec2(2.85,3.64));
     float edge=q.y-.051*cos(q.x*25.+t)-.048;
     float bell=1.-smoothstep(.0,.10,edge);
     float fold=.062*sin(27.*q.x+6.*q.y+t);
     float shell=exp(-25.*abs(cap-1.-fold))+.58*exp(-32.*abs(cap-.78+fold));
     float lace=exp(-65.*abs(edge))*(1.-smoothstep(.24,.37,abs(q.x)));
     float veil=bell*(shell*.72+.31*(1.-smoothstep(.72,1.1,cap)))+lace;
     float arms=0.;
     for(int j=-2;j<=2;j++){
      float f=float(j);
      float x=.09*f+.052*sin(q.y*13.+t+f)*(.5+q.y)+.026*sin(q.y*24.-t);
      arms+=exp(-75.*abs(q.x-x))*smoothstep(-.04,.12,q.y)*(1.-smoothstep(.19,.53-.066*abs(f),q.y));
     }
     float glow=exp(-10.*length(q+vec2(0.,.04+.052*pulse)));
     vec3 pearl=mix(hue,vec3(.74,.96,1.),.58);
     float ribs=bell*exp(-6.*abs(cap-.64))*pow(.5+.5*cos(32.*q.x+4.*cap+t),3.);
     vec3 body=hue*(.27*exp(-3.7*r)+.43*arms)+pearl*veil*.79
              +vec3(1.,.63,.91)*(.39*ribs+glow*(.84+.56*clarity));
     gl_FragColor=vec4(body,v.y*(1.-smoothstep(.65,1.,r)));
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

// One solitary slot in each stretch, staggered to avoid a repeating cadence.
export function rarePass(id){
 const stretch=Math.floor(id/161);
 return id%161===7*(12+Math.round(5*sin(stretch*2.39)))+5;
}
const hash=n=>{const x=sin(n*12.9898+78.233)*43758.5453;return x-Math.floor(x);};
// Density is decided once per pass, far down the current. Visible lights never appear or vanish.
// Below 1× whole phrases and solitary lights stay away. Above 1× an interleaved pool of
// solitary lights fills in. Rare passes are never removed and extra lights are never rare.
export function present(id,density,extra=false){
 if(extra)return hash(id*1.37+.5)<(density-1)*2;
 if(density>=1)return true;
 const group=Math.floor(id/7),index=id%7;
 return index<3?hash(group*7.1+.3)<.55+.9*(density-.5):hash(id*3.3+.7)<.45+1.1*(density-.5);
}
export const extraBase=1e6;
function spawn(m,id,s,density=1,extra=false){
 const group=extra?-1:Math.floor(id/7),index=extra?7:id%7,rare=!extra&&rarePass(id);
 Object.assign(m,{id,s,rare,extra,voice:rare?2:index<3?[2,0,1][group%2?2-index:index]:(id+2)%4,group,index,
  event:null,stage:rare||present(id,density,extra)?'distant':'vacant',waiting:false,cloud:null,sample:null,age:0,strength:0,pullX:0,pullY:0,glow:0,visible:false});
 return m;
}

export function createCurrent(canvas,{density=1,travel=1}={}){
 const renderer=canvas&&new T.WebGLRenderer({canvas,alpha:false,antialias:true});
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(74,1,.1,62),path=tube(),time={value:0},wallTime={value:0};
 const traces=memory(),traceCount={value:0},chamber={value:new V(0,1,0)},horizon={value:new V()};
 function remember(hit,note,engine){
  const event=traces.add(hit,note,engine);
  if(hit.id===hit.m.id)hit.m.event=event;
 }
 const radial={orbit:{value:new V(0,0,1)},energyKeys:{value:new Float32Array(4)},cueKeys:{value:new Float32Array(4)},reveal:{value:0},pull:{value:0}};
 const space={atmos:{value:new Float32Array(4)},swell:{value:Float32Array.of(0,0,1,0)},swellMix:{value:Float32Array.of(0,0,1,0)}};
 let haze=0;
 const swarm=lights(time),{positions,style,focus}=swarm,lens={value:new V(0,0,1)};
 if(renderer){
  renderer.setClearColor(0x113d55);
  scene.add(walls(path.geometry,wallTime,lens,chamber,horizon,traces,traceCount,radial,space),swarm.points);
  canvas.addEventListener('webglcontextlost',lose);canvas.addEventListener('webglcontextrestored',restore);
 }
 // Three.js rebuilds programs and uploads on restore. Hold the picture until then.
 function lose(){lost=true;}
 function restore(){lost=false;dirty=true;}
 const q=new T.Quaternion(),p=new V(),offset=new V(),axis=new V(),origin=new V(),aim=new V(),rotation=new T.Quaternion();
 const motes=Array.from({length:count},(_,i)=>spawn({point:new V()},i,2+i*spacing,density));
 let extras=0;
 for(let i=0;i<extraCount;i++)motes.push(spawn({point:new V()},extraBase+extras++,2.42+i*cycle/extraCount,density,true));
 const dust=Array.from({length:dustCount},()=>[Math.random()*26,Math.random()*turn,Math.sqrt(Math.random())*4.6,Math.random()]);
 let dirty=true,drift=0,distance=0,next=count,width,height,px=0,py=0,initialized=false,lead=null,restAt=Infinity,restX=0,restY=0,still=0;
 let lost=false,quality=1,pace=travel,calm=null;
 const target={density,travel};
 function resize(w,h){
  dirty=true;width=w;height=h;camera.aspect=w/h;
  camera.fov=74+max(0,1-w/h)*33;camera.updateProjectionMatrix();
  if(renderer){
   // Render scale only. Hit testing, field size and sprites stay in CSS pixels.
   const ratio=min(devicePixelRatio,1.65,Math.sqrt(2200000/(w*h)))*quality;
   renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);swarm.scale.value=ratio;
  }
 }
 function welcome(x=0,y=0){
  restX=x;restY=y;
  // A sparser current also rests longer between offered encounters.
  restAt=time.value+(9+2.6*sin(next*3.7))/Math.sqrt(target.density);
  lead=null;
  for(const m of motes){
   if(m.rare||m.extra||m.stage!=='eligible'&&m.stage!=='distant')continue;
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
 const clouds=Array.from({length:capacity},()=>({origin:new V(),end:0}));
 let cloud=0;
 function release(m,t){
  const c=clouds[cloud++%capacity];
  m.cloud=c;c.origin.copy(m.point);c.start=t;c.end=t+1.5+1.9*m.strength;
  c.rare=m.rare;c.event=m.event;
  if(c.event)c.end=t+max(.6,c.event.end-c.event.at-.12);
  c.voice=m.voice;c.power=m.strength;c.seed=m.id;
 }
 function scatter(t,calm){
  let k=dustCount+slots;
  for(const c of clouds){
   if(t>=c.end)continue;
   const age=t-c.start,u=age/(c.end-c.start);
   const opacity=(.5+.38*c.power)*fade(age/.09)*(c.event?.id===c.seed?c.event.amplitude*fade((1-u)*2):fade(1-u));
   if(opacity<.001)continue;
   for(let j=0;j<grains;j++){
    const a=j*2.4+c.seed+.6*age,r=c.rare?(.13+.035*(j%3))*(1+(1-calm)*Math.sqrt(age)):(.03+.04*(j%5))*Math.sqrt(age)*(.8+c.power);
    const lift=(1-calm)*age*(.08+.04*sin(j));
    positions.setXYZ(k,c.origin.x+r*cos(a),c.origin.y+r*sin(a)+lift,c.origin.z-age*(.66+.23*cos(j)));
    style.setXYZ(k,(c.rare?6:3)+j%5,opacity,c.voice);
    focus.setX(k++,-1);
   }
  }
  swarm.points.geometry.setDrawRange(0,k);
 }
 // reduced is the listener's preference. Ease every consequence of a change, never jump.
 // room: the effects heard now (Space.view) plus the performing hand, if any.
 function frame(dt,x,y,reduced,hand,chord,now=0,outlook=null,level=0,room=null){
  if(!dirty&&!dt)return motes;
  dirty=false;
  const t=time.value+=dt;
  calm=calm===null?+reduced:calm+(+reduced-calm)*(1-Math.exp(-dt/.8));
  if(Math.abs(calm-reduced)<.002)calm=+reduced;
  pace+=(target.travel-pace)*(1-Math.exp(-dt/1.4));
  // Freeze wall motion with the camera. Harmony still changes the light.
  wallTime.value+=dt*(1-calm);
  breathe(chamber.value,dt,wallTime.value,chord,calm,outlook?.held,room?fade((room.y-.6)/.4)*.9+room.room*.6:0);
  const far=horizon.value,k=1-Math.exp(-dt/.46);
  far.x+=(mood(outlook?.next)[2]-far.x)*k;
  far.y+=((outlook?.amount??0)-far.y)*k;
  far.z+=(level-far.z)*(1-Math.exp(-dt/.85));
  traceCount.value=traces.update(now,calm,room??{});
  atmosphere(dt,room,level,outlook?.held);
  const travel=dt*speed(t)*pace;
  distance+=travel*(1-calm);
  drift+=travel*(1-calm)+dt*.55*pace*calm;
  path.update(distance);
  const ease=1-Math.exp(-dt*2.4),factor=(1-calm)/max(1,Math.hypot(x,y));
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
  const keys=hand?.radial;
  radial.reveal.value=keys?.opacity??0;
  radial.pull.value=keys&&!keys.calm?keys.opacity:0;
  if(keys){
   radial.orbit.value.set(keys.x,height-keys.y,keys.r).multiplyScalar(swarm.scale.value);
   radial.energyKeys.value.set(keys.energy);radial.cueKeys.value.set(keys.cue);
  }
  lens.value.set(hand?.tips?-width:fx,height-fy,hand?.tips?1:radius).multiplyScalar(swarm.scale.value);
  if(Math.hypot(x-restX,y-restY)>.018){still=0;restX=x;restY=y;}
  else still+=dt;
  if(t>=restAt&&still>1.4)welcome(x,y);
  for(let i=0;i<dustCount;i++){
   const [base,angle,r,size]=dust[i],d=(base-distance%26+26)%26,a=angle+.11*sin(.38*wallTime.value+base);
   locate(distance+d,r*cos(a)+.14*sin(wallTime.value*.4+angle),r*sin(a));
   positions.setXYZ(i,p.x,p.y,p.z);
   style.setXYZ(i,(1.6+size*3.2)*min(2.8,6/(d+1)+.5),(.11+.37*size)*fade(d/1.5)*fade((26-d)/13),-1);
  }
  for(let i=0;i<slots;i++){
   const m=motes[i],k=i+dustCount;
   if(m.s-drift<1.1){
    if(m===lead)lead=null;
    if(m.extra)spawn(m,extraBase+extras++,m.s+cycle,target.density,true);
    else spawn(m,next++,m.s+cycle,target.density);
   }
   const d=m.depth=m.s-drift;
   if(m.stage==='vacant'){m.visible=false;style.setXYZ(k,0,0,0);continue;}
   const a=.84+m.id*2.4+.48*sin(m.id*31.3)+.42*sin(t*.46+m.id)+.12*t;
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
   let dx=fx-m.x,dy=fy-m.y,range=radius;
   if(hand?.tips){
    // Choose once from the unbent projection. Never add neighboring pulls.
    let best=Infinity;
    range=dx=dy=0;
    if(active)for(const tip of hand.tips){
     const a=tip.x-m.x,b=tip.y-m.y,d2=a*a+b*b;
     if(d2<best){best=d2;dx=a;dy=b;range=tip.r;}
    }
   }
   const gap=Math.hypot(dx,dy);
   const near=active&&range?fade((1.6-gap/range)/.66):0;
   // Let the halo swell at the edge without pulling a miss into the pearl.
   const gain=hand?.tips?Math.min(.09,.45*Math.abs(gap-range)/(gap||1)):.14;
   const curl=hand?.tips?0:.31;
   const pull=1-Math.exp(-dt*8);
   m.glow+=(near-m.glow)*pull;
   m.pullX+=((dx-curl*dy)*near*gain-m.pullX)*pull;
   m.pullY+=((dy+curl*dx)*near*gain-m.pullY)*pull;
   if(hand?.tips&&active){
    // Residual easing from an earlier target must not close the last gap.
    const limit=range?Math.abs(gap-range)*.45:0;
    const scale=min(1,limit/(Math.hypot(m.pullX,m.pullY)||1));
    m.pullX*=scale;m.pullY*=scale;
   }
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
   if(active){
    m.wallS=distance+d;
    path.orientation(m.wallS,q);
    axis.copy(m.point).sub(center(m.wallS,origin)).applyQuaternion(q.invert());
    m.angle=Math.atan2(axis.y,axis.x)/turn;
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
   style.setXYZ(k,(m.rare?1.63:1)*size*(1+.26*m.glow+bloom*(.18+.29*m.strength)),alpha*(.56+.44*clarity+.29*m.glow+.24*bloom),m.voice+(m.rare?4:0));
  }
  scatter(t,calm);
  positions.needsUpdate=style.needsUpdate=focus.needsUpdate=true;
  if(!lost)renderer?.render(scene,camera);
  return motes;
 }
 const view=new T.Quaternion();
 // Haze rises with what sounds and lingers as long as the room rings.
 function atmosphere(dt,fx,level,held){
  const a=space.atmos.value,wet=fx?min(1,(fx.reverb*.9+fx.room*1.2)/1.1):0;
  const source=traces.state.energy+.55*level+(held?.3:0),hold=.45+1.9*(fx?.reverb??0)+3.2*(fx?.room??0);
  haze+=(source-haze)*(1-Math.exp(-dt/(source>haze?.4:hold)));
  a.set([fx?.y??0,min(.6,.62*haze)*wet,fx?.x??0,(fx?.room??0)/.42]);
  const s=fx?.lens,u=space.swell.value,m=space.swellMix.value;
  if(s&&s.opacity>0){
   const k=swarm.scale.value;u.set([s.x*k,(height-s.y)*k,s.r*k,s.opacity]);
   m.set([min(1,fx.echo/.6),fx.y,s.gap,s.phase]);
  }else u[3]=0;
 }
 function tune({density,travel}){
  if(Number.isFinite(density))target.density=min(1.5,max(.5,density));
  if(Number.isFinite(travel))target.travel=min(1.5,max(.5,travel));
 }
 function scale(q){q=min(1,max(.5,q));if(q!==quality){quality=q;if(width)resize(width,height);}return quality;}
 function dispose(){
  canvas?.removeEventListener('webglcontextlost',lose);canvas?.removeEventListener('webglcontextrestored',restore);
  scene.traverse(o=>{o.geometry?.dispose();o.material?.uniforms?.flow?.value.dispose();o.material?.dispose();});
  renderer?.dispose();
 }
 // Sound stopped. Let impressions fade with it and forget any light still waiting to sound.
 function interrupt(now){traces.interrupt(now);dirty=true;}
 const state=()=>({distance,drift,pace,calm,quality,lost,time:time.value,events:traceCount.value,haze,atmos:[...space.atmos.value],renderer:renderer?.info});
 return {resize,frame,welcome,camera,remember,tune,scale,dispose,interrupt,state,motes};
}
