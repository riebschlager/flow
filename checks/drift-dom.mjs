// A small DOM, window and audio engine for driving public/drift/instrument.js in Node.
// Events bubble through parents. Listeners honor AbortSignal so teardown can be counted.
export let listeners=0;
class Node{
 constructor(tag='div',id='',parent=null){
  this.tag=tag;this.id=id;this.parent=parent;this.children=[];this.handlers=new Map();this.style={setProperty(k,v){this[k]=v;}};this.attributes={};
  this.hidden=false;this.textContent='';this.value='';this.options=[];
  const names=new Set();
  this.classList={add:n=>names.add(n),remove:n=>names.delete(n),contains:n=>names.has(n),toggle:(n,on=!names.has(n))=>{on?names.add(n):names.delete(n);return on;}};
  parent?.children.push(this);
 }
 addEventListener(type,fn,options={}){
  const signal=options.signal;
  if(signal?.aborted)return;
  const list=this.handlers.get(type)??[];this.handlers.set(type,list);
  const entry={fn,once:options.once};list.push(entry);listeners++;
  signal?.addEventListener('abort',()=>this.drop(type,entry),{once:true});
 }
 drop(type,entry){const list=this.handlers.get(type),i=list?.indexOf(entry);if(i>=0){list.splice(i,1);listeners--;}}
 removeEventListener(type,fn){const list=this.handlers.get(type);const entry=list?.find(e=>e.fn===fn);if(entry)this.drop(type,entry);}
 dispatch(type,props={},bubbles=true){
  const event={type,target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...props};
  for(let node=this;node;node=bubbles?node.parent:null){
   for(const entry of [...(node.handlers.get(type)??[])]){if(entry.once)node.drop(type,entry);entry.fn(event);}
   if(event.stopped)break;
  }
  return event;
 }
 setAttribute(k,v){this.attributes[k]=String(v);}
 getAttribute(k){return this.attributes[k]??null;}
 matches(selector){
  return selector.split(',').some(s=>{s=s.trim();
   if(s===':focus-visible')return this.document?.keyboard&&this.document.activeElement===this;
   if(s.startsWith('#'))return this.id===s.slice(1);
   if(s.startsWith('.'))return this.classList.contains(s.slice(1));
   if(s.startsWith('['))return false;
   return this.tag===s;});
 }
 closest(selector){for(let n=this;n&&n.tag;n=n.parent)if(n.matches(selector))return n;return null;}
 contains(other){for(let n=other;n;n=n.parent)if(n===this)return true;return false;}
 focus(){const doc=this.document,prev=doc.activeElement;if(prev===this)return;doc.activeElement=this;prev?.dispatch('focusout',{relatedTarget:this});this.dispatch('focusin',{relatedTarget:prev});}
 add(option){this.options.push(option);}
 animate(){}
 setPointerCapture(id){this.captured=id;}
 get lastElementChild(){return this.children.at(-1)??null;}
 getBoundingClientRect(){if(this.rect)return this.rect;return {left:0,top:0,width:this.document.window.innerWidth,height:this.document.window.innerHeight};}
}

export function createPage({width=1000,height=600,reduced=false,webgl=false}={}){
 const doc=new Node('#document');doc.hidden=false;doc.keyboard=false;
 const html=new Node('html','',doc),body=new Node('body','',html);
 const make=(tag,id,parent)=>{const n=new Node(tag,id,parent);n.document=doc;return n;};
 [html,body].forEach(n=>n.document=doc);
 const main=make('main','',body),canvas=make('canvas','',main),field=make('div','field',main);make('h1','',main);
 const header=make('header','',body),back=make('a','back',header),tune=make('div','',header);tune.classList.add('tune');const settings=make('button','settings',tune);
 const panel=make('section','panel',tune);panel.hidden=true;
 const inputs={};
 for(const [tag,id] of [['select','soundscape'],['span','soundStatus'],['button','retry'],['output','tempo'],['input','bpm'],['output','crowd'],['input','density'],['output','pace'],['input','travel'],['output','level'],['input','volume'],['select','motion']])inputs[id]=make(tag,id,panel);
 inputs.motion.options=[{value:'system',textContent:''},{value:'reduce'},{value:'full'}];
 const reveal=make('button','reveal',body),footer=make('footer','',body),listen=make('button','listen',footer),hint=make('p','hint',footer);
 const ribbon=make('section','ribbon',body),pads=make('div','pads',ribbon);
 const keys=['advance','timing','pin'].map(id=>make('button',id,ribbon));
 const chords=[0,1,2,3].map(i=>make('button','pad'+i,pads));
 // Phase 6.4 effects: pad, expanded sheet, handle and the swell lens.
 const space=make('section','space',body),sheet=make('section','spaceSheet',space);sheet.hidden=true;
 const fx=['spaceMore','spacePin','spaceName','spacePad','spaceClose','spaceReset'].map(id=>make(id==='spacePad'?'div':'button',id,space));
 fx[3].rect={left:20,top:440,width:140,height:70};
 const fxInputs=[['input','spaceDelay'],['input','spaceReverb'],['input','spaceFeedback'],['select','spaceDivision'],['output','spaceDelayOut'],['output','spaceReverbOut'],['output','spaceFeedbackOut'],['output','spaceDivisionOut']].map(([t,id])=>make(t,id,sheet));
 const handle=make('button','fxHandle',body),status=make('p','spaceStatus',body),lens=make('div','swell',main);
 for(const t of ['span','span','b','i'])make(t,'',lens);
 const camera=['cameraInvite','cameraEnable','cameraBar','cameraStatus','cameraAction','cameraDismiss'].map(id=>make('button',id,body));
 const all=[...camera,space,sheet,...fx,...fxInputs,handle,status,lens,ribbon,pads,...keys,...chords,main,canvas,field,header,back,settings,panel,reveal,footer,listen,hint,...Object.values(inputs)];
 doc.body=body;doc.activeElement=body;
 doc.getElementById=id=>all.find(n=>n.id===id)??null;
 doc.querySelector=s=>({main,canvas,header,footer}[s]??null);
 const frames=new Map();let nextFrame=1,clock=0;
 const media=new Node('media');media.matches=reduced;
 const win=new Node('window');
 Object.assign(win,{innerWidth:width,innerHeight:height,devicePixelRatio:2,visualViewport:new Node('viewport'),performance:{now:()=>clock},
  Option:class{constructor(text,value){this.textContent=text;this.value=value;}},
  matchMedia:q=>q.includes('reduced-motion')?media:new Node('media'),
  requestAnimationFrame(fn){const id=nextFrame++;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);}});
 doc.window=win;
 // Advance wall time and run whatever frame is pending, as a display would.
 function tick(ms=16.667){
  clock+=ms;
  const pending=[...frames];frames.clear();
  for(const [,fn] of pending)fn(clock);
  return pending.length;
 }
 const timers=[];
 const timer={setTimeout(fn,ms){const t={fn,at:clock+ms};timers.push(t);return t;},clearTimeout(t){const i=timers.indexOf(t);if(i>=0)timers.splice(i,1);}};
 function runTimers(){for(const t of [...timers])if(t.at<=clock){timers.splice(timers.indexOf(t),1);t.fn();}}
 const storage={data:new Map(),getItem(k){return this.data.get(k)??null;},setItem(k,v){this.data.set(k,String(v));}};
 if(!webgl)canvas.getContext=()=>null;
 return {doc,win,main,space,handle,pad:fx[3],sheet,canvas,field,header,footer,panel,settings,reveal,listen,hint,back,inputs,media,storage,timer,frames,tick,runTimers,
  get clock(){return clock;},set clock(v){clock=v;}};
}

export function mockUndercurrent(engine){
 const param=()=>({cancelScheduledValues(){},setTargetAtTime(v){this.target=v;}});
 engine.oscillators=0;
 const node=()=>({gain:param(),pan:param(),connect(){},disconnect(){}});
 Object.assign(engine.ctx,{createGain:node,createStereoPanner:node,createPeriodicWave:()=>({}),
  createOscillator:()=>({...node(),frequency:param(),detune:param(),setPeriodicWave(){},start(){engine.oscillators++;},stop(t){this.stopAt=t;}})});
}

// AmbientAudio's surface as Drift uses it. Context time follows the page clock unless suspended.
export function createEngine(page,{fail=new Set(),slow=new Map()}={}){
 const engine={loaded:new Set(),notes:[],loads:[],playing:false,volume:.7,reverb:.65,delay:.35,bpm:56,updates:0,cancels:0,contexts:0,
  ctx:null,
  async initialize({autoplay=false}={}){
   if(!this.ctx){this.contexts++;let offset=page.clock,frozen=null;const handlers=[];
    this.ctx={state:'running',get currentTime(){return frozen??(page.clock-offset)/1000;},
     async suspend(){frozen=this.currentTime;this.state='suspended';},
     async resume(){if(engine.refuse&&autoplay)throw new DOMException('Press Play to listen.','NotAllowedError');if(frozen!==null){offset=page.clock-frozen*1000;frozen=null;}this.state='running';},
     async close(){this.state='closed';engine.closed=true;},addEventListener(type,fn){handlers.push(fn);},fire(state){this.state=state;handlers.forEach(fn=>fn());}};
    mockUndercurrent(engine);
    return;}
   if(this.refuse&&autoplay)throw new DOMException('Press Play to listen.','NotAllowedError');
   await this.ctx.resume();
  },
  async load(key){this.loads.push(key);if(slow.has(key))await slow.get(key);if(fail.has(key))throw new Error(`Could not load ${key}. Try again.`);this.loaded.add(key);},
  setPlaying(on){this.playing=on;if(!on)this.cancels++;},update(){this.updates++;},
  async note(voice,pitch,expression,options){if(!this.playing)return;this.notes.push({voice,pitch,at:this.ctx.currentTime,...options});return {when:options.when,visualCurve:[{time:0,value:1},{time:1,value:0}]};}};
 return engine;
}
