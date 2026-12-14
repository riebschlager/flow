import {progressions} from '../music.js?rev=chaos-86';
import {roots,qualities,title,valid} from './progressions.js?rev=drift-124';

export function createBrowser({audio,$,doc,on,show,persist}){
 const box=$('harmony'),toggle=$('browse'),h=audio.harmony;
 const list=$('presets'),editor=$('editor'),level=$('undercurrent');
 const create=(tag,text,parent)=>{
  const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;
 };
 const rows=new Map();
 for(const [id,chords] of Object.entries(progressions)){
  const row=create('button','',list);
  create('strong',title(id),row);
  for(const symbol of chords)create('span',symbol,row);
  rows.set(id,row);
  on(row,'click',()=>choose(id));
 }
 function choose(progression,custom=audio.settings.custom){
  h.choose({progression,custom,transpose:0});
  show();sync();
 }
 const slots=audio.settings.custom.map((symbol,i)=>{
  const row=create('div','',$('slots'));
  create('small',i+1,row);
  function picker(items,label){
   const wrap=create('div','',row);wrap.className='select';
   const select=create('select','',wrap);
   select.setAttribute('aria-label',label+' '+(i+1));
   for(const [value,name] of items)create('option',name,select).value=value;
   on(select,'change',()=>{input.value=root.value+quality.value;validate();});
   return select;
  }
  const root=picker(roots.map(r=>[r,r]),'Root'),quality=picker(qualities,'Quality');
  const input=create('input','',row);
  input.value=symbol;input.maxLength=10;input.spellcheck=false;input.autocomplete='off';
  input.setAttribute('aria-label','Chord symbol '+(i+1));
  input.setAttribute('aria-describedby','validation');
  on(input,'input',validate);
  return {root,quality,input};
 });
 function validate(){
  const errors=[];
  slots.forEach(({root,quality,input},i)=>{
   const symbol=input.value.trim(),ok=valid(symbol);
   input.setAttribute('aria-invalid',!ok);
   if(!ok){errors.push(i+1);return;}
   const [,note,suffix]=/^([A-G][b#]?)(.*)$/.exec(symbol);
   if(!roots.includes(note)&&!Array.from(root.options).some(o=>o.value===note))create('option',note,root);
   root.value=note;quality.value=suffix==='sus'?'sus4':suffix.replace('°','dim');
  });
  $('validation').textContent=errors.length?'Check '+errors.join(', ')+'. Try C, F#m or Bbmaj7.':'';
  $('apply').disabled=!!errors.length;
  return !errors.length;
 }
 validate();
 on(editor,'submit',e=>{
  e.preventDefault();
  if(validate())choose('custom',slots.map(s=>s.input.value.trim()));
 });
 function mode(custom){
  editor.hidden=!custom;list.hidden=custom;
  $('custom').setAttribute('aria-pressed',custom);$('library').setAttribute('aria-pressed',!custom);
  box.scrollTop=0;
  if(!custom){
   const current=rows.get(audio.settings.progression);
   list.scrollTop=current?current.offsetTop-list.offsetTop-current.offsetHeight:0;
  }
 }
 on($('library'),'click',()=>{mode(false);fadeEdges();});
 on($('custom'),'click',()=>mode(true));
 function transpose(step){
  const current=h.pending?.sequence??audio.settings;
  h.choose({...current,transpose:step?current.transpose+step:0},h.pending?.slot??h.slot);
  sync();
 }
 on($('lower'),'click',()=>transpose(-1));
 on($('raise'),'click',()=>transpose(1));
 on($('reset'),'click',()=>transpose(0));
 on(level,'input',()=>{audio.configure({undercurrent:+level.value});persist();sync();});
 const signed=n=>n>0?'+'+n:String(n);
 function sync(){
  const s=audio.settings,q=h.pending?.sequence;
  const name=title(s.progression)+(s.transpose?' '+signed(s.transpose):'');
  $('song').textContent=name;
  toggle.setAttribute('aria-label',name+'. Choose progression and Undercurrent'+(q?', queued '+title(q.progression):''));
  if(!audio.playing)close();
  if(box.hidden)return;
  const shift=(q??s).transpose;
  $('shift').value=signed(shift);
  $('shift').setAttribute('aria-label',shift+' semitones');
  $('lower').disabled=shift<=-11;$('raise').disabled=shift>=11;$('reset').disabled=!shift;
  for(const [id,row] of rows){
   row.setAttribute('aria-pressed',id===s.progression);
   row.classList.toggle('waiting',id===q?.progression);
  }
  $('custom').classList.toggle('waiting',q?.progression==='custom');
  level.value=s.undercurrent;
  level.setAttribute('aria-valuetext',s.undercurrent?s.undercurrent+'%':'Off');
  $('depth').value=level.getAttribute('aria-valuetext');
 }
 function close(restore=false){
  if(box.hidden)return;
  box.hidden=true;toggle.setAttribute('aria-expanded',false);
  if(restore)toggle.focus();
 }
 function fadeEdges(){
  list.classList.toggle('above',list.scrollTop>1);
  list.classList.toggle('below',list.scrollTop+list.clientHeight<list.scrollHeight-1);
 }
 on(list,'scroll',fadeEdges);
 on(toggle,'click',e=>{
  if(!box.hidden)return close();
  show();box.hidden=false;toggle.setAttribute('aria-expanded',true);sync();
  const custom=audio.settings.progression==='custom';
  mode(custom);fadeEdges();
  if(!e.detail)(custom?$('custom'):rows.get(audio.settings.progression)).focus();
 });
 on($('dismiss'),'click',()=>close(true));
 on(doc,'keydown',e=>{if(!box.hidden&&e.key==='Escape'){e.preventDefault();close(true);}});
 on(doc,'focusin',e=>{if(!$('ribbon').contains(e.target))close();});
 return {sync,close,get open(){return !box.hidden;}};
}
