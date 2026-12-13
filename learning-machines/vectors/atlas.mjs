const bandsSpec = {all:[0,27],lower:[0,8],middle:[9,18],upper:[19,27]};
const NS = 'http://www.w3.org/2000/svg';
const bus = new EventTarget();
const $ = (p,s) => p.querySelector(s);
const text = (p,s,value) => { $(p,s).textContent = value; };
const opts = (sel, things) => sel.replaceChildren(...things.map(([id,name])=>new Option(name,id)));
const pick = (name, value, words) => '<button type="button" data-'+name+'="'+value+'" aria-pressed="false">'+words+'</button>';
const selectButtons = (root,name,value) => root.querySelectorAll('[data-'+name+']').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset[name]===value)));
const options = (rows) => rows.map(t=>[t.id,'MBPP '+t.id]);
const RX = 457;
const sy = (i) => 227 - i*5.4;
const qy = (i) => 227 - i*6.2;
const polygon = (x,y) => [x,y,x+46,y,x+63,y-9,x+17,y-9].join(' ');
function svg(tag,attrs={},contents) {
 const el = document.createElementNS(NS,tag);
 Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));
 if(contents!==undefined) el.textContent=contents;
 return el;
}
function stack(root,mapping,settings) {
 const {words,cache,band,chosen,inspect} = settings;
 const v = svg('svg',{viewBox:'0 0 620 292',class:'atlas-stacks',role:inspect?'group':'img','aria-label':inspect?'Model stacks. Choose a Qwen layer to read eight cache magnitudes.':'Thirty-two SmolLM2 layers on the left route to twenty-eight Qwen layers on the right.'});
 v.append(svg('text',{x:68,y:25,class:'atlas-model'},'SmolLM2'),svg('text',{x:446,y:25,class:'atlas-model'},'Qwen'),
   svg('text',{x:68,y:43},'32 layers'),svg('text',{x:446,y:43},'28 layers'),
   svg('text',{x:68,y:266},'program enters'),svg('text',{x:446,y:266},'task cue enters'));
 if(words) {
   v.append(svg('path',{d:'M 142,218 C 215,285 340,285 441,236',class:'atlas-words'}));
   v.append(svg('text',{x:310,y:273,'text-anchor':'middle',class:'atlas-words-label'},'written summary'));
 }
 const link = (i) => cache && i>=band[0] && i<=band[1];
 for(let i=0;i<28;i++){
   const active=link(i), yy=qy(i)-4, start=sy(mapping[i])-4;
   if(active) {
     const g=svg('g',{class:'atlas-signal'+(i===chosen?' is-inspected':'')});
     g.append(svg('path',{d:'M 142,'+start+' C 207,'+start+' 220,'+yy+' 280,'+yy+' H 459'}));
     for(let j=0;j<8;j++)g.append(svg('rect',{x:283+j*6.4,y:yy-1.5,width:4,height:3,rx:0.5}));
     v.append(g);
   } else if(cache) {
     v.append(svg('path',{d:'M 385,'+yy+' H 459',class:'atlas-mean'}));
   }
 }
 for(let i=0;i<32;i++)v.append(svg('polygon',{points:polygon(79,sy(i)),class:'atlas-sheet'+(cache && mapping[chosen]===i?' is-inspected':'')}));
 for(let i=0;i<28;i++){
   const shape=svg('polygon',{points:polygon(RX,qy(i)),class:'atlas-sheet'+(link(i)?' is-fed':'')+(cache&&chosen===i?' is-inspected':'')});
   if(inspect&&cache){
     shape.setAttribute('role','button');shape.setAttribute('tabindex','-1');
     shape.setAttribute('aria-label','Qwen layer '+i);
     shape.addEventListener('click',()=>inspect(i));
     shape.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();inspect(i);}});
   }
   shape.append(svg('title',{},'Qwen '+i+' · '+(link(i)?'SmolLM2 state '+mapping[i]:cache?'fixed mean cache':'reads summary')));
   v.append(shape);
 }
 if(cache) v.append(svg('text',{x:312,y:45,'text-anchor':'middle',class:'atlas-kv-label'},'Anji · eight cache slots'));
 root.replaceChildren(v);
 return v;
}
function show(root) {
 const p=$(root,'.atlas-interactive');
 p.hidden=false; const fallback=$(root,'.atlas-fallback'); if(fallback) fallback.hidden=true;
 return p;
}
function fail(root,e){
 console.warn('Atlas figure could not load',e);
 const fallback=$(root,'.atlas-fallback'); if(fallback) fallback.hidden=false; const view=$(root,'.atlas-interactive'); if(view) view.hidden=true;
}
async function fetchJSON(name) {
 const r=await fetch(new URL('./atlas-data/'+name,import.meta.url)); if(!r.ok) throw Error(r.status+' '+name); const data=await r.json(); if(data.schema!==1)throw Error('Unknown atlas data version'); return data;
}
function bands(root,data,mapping) {
 const p=show(root);
 p.innerHTML='<div class="atlas-controls atlas-buttons" role="group" aria-label="Receiving layers">'+Object.keys(bandsSpec).map(k=>pick('band',k,k[0].toUpperCase()+k.slice(1))).join('')+
   '<label class="atlas-toggle"><input type="checkbox" data-shuffle> Shuffle messages</label></div><div data-stack class="atlas-stage"></div>'+
   '<p class="atlas-small" data-band-label></p><p class="atlas-score" data-score aria-live="polite"></p>'+
   '<div class="atlas-key" aria-label="Outcome changes against All, original pairing"><span><b class="retained">●</b> retained</span><span><b class="gained">▲</b> gained</span><span><b class="lost">▼</b> lost</span><span><b class="wrong">○</b> still wrong</span></div>'+
   '<div class="atlas-marks" data-marks aria-hidden="true"></div>'+
   '<div class="atlas-controls"><label>Inspect task <select data-case></select></label><button type="button" data-jump="447">Task 447</button><button type="button" data-jump="57">Task 57</button></div>'+
   '<p class="atlas-result" data-case-status aria-live="polite"></p>'+
   '<details class="atlas-ranking"><summary>Compare all eight candidates</summary><div class="atlas-band-ranks"><div><b>All · original pairing</b><ol data-baseline></ol></div><div><b data-current-label></b><ol data-current></ol></div></div></details>'+
   '<p class="atlas-small">The comparison stays on the same 280 tasks. The upper-band advantage is exploratory, not independent confirmation.</p>';
 const cases=$(p,'[data-case]'), sh=$(p,'[data-shuffle]'), marks=$(p,'[data-marks]');
 opts(cases,options(data.tasks));
 let task=data.tasks[0], band='all', shuffled=false;
 const markNodes=data.tasks.map(t=>{const e=document.createElement('span'); e.dataset.taskId=t.id;
   e.addEventListener('click',()=>setTask(t.id));return e;});
 marks.replaceChildren(...markNodes);
 function bandUI(){
   const [lo,hi]=bandsSpec[band];const ix=Number(shuffled);
   selectButtons(p,'band',band);
   stack($(p,'[data-stack]'),mapping,{words:false,cache:true,band:[lo,hi]});
   text(p,'[data-band-label]','Qwen '+lo+'–'+hi+' receive '+(shuffled?'the reassigned translated slots.':'translated slots.')+' '+(band==='all'?'All 28 layers receive translated messages.':'All other layers receive the fixed average cache; they still run.'));
   const stat=[0,0,0,0], cls=['retained','gained','lost','wrong'], icon=['●','▲','▼','○'];
   data.tasks.forEach((t,i)=>{
     const before=t.ranks.all[0]===1,after=t.ranks[band][ix]===1;
     const tag=before?(after?0:2):(after?1:3);stat[tag]++;
     const el=markNodes[i];el.className=cls[tag];el.textContent=icon[tag];el.title='MBPP '+t.id+' · '+cls[tag];
   });
   const n=data.totals[band][ix], d=n-data.totals.all[0];
   text(p,'[data-score]',n+' / 280 correct · '+(d>=0?'+':'')+d+' vs All, original. '+stat[0]+' retained · '+stat[1]+' gained · '+stat[2]+' lost · '+stat[3]+' still wrong.');
   paintTask();
 }
 function paintTask(){
   cases.value=task.id;
   markNodes.forEach(el=>el.classList.toggle('is-selected',Number(el.dataset.taskId)===task.id));
   text(p,'[data-case-status]','MBPP '+task.id+' · correct program ranks '+task.ranks.all[0]+' → '+task.ranks[band][Number(shuffled)]+' of 8.');
   text(p,'[data-current-label]',band[0].toUpperCase()+band.slice(1)+' · '+(shuffled?'shuffled':'original pairing'));
   const row=(indices,target,isShuffle)=>target.replaceChildren(...indices.map(i=>{
     const li=document.createElement('li');li.textContent='MBPP '+task.candidates[i]+(i===task.gold?' · correct':'')+(isShuffle?' · message from '+task.candidates[task.derangement[i]]:'');return li;
   }));
   row(task.order.all[0],$(p,'[data-baseline]'),false);
   row(task.order[band][Number(shuffled)],$(p,'[data-current]'),shuffled);
 }
 function emit(){bus.dispatchEvent(new CustomEvent('atlas-selection',{detail:{id:task.id,band,shuffled,source:'bands'}}));}
 function setTask(id){const found=data.tasks.find(t=>t.id===Number(id));if(!found)return;task=found;paintTask();emit();}
 p.querySelectorAll('[data-band]').forEach(e=>e.onclick=()=>{band=e.dataset.band;bandUI();emit();});
 p.querySelectorAll('[data-jump]').forEach(e=>e.onclick=()=>setTask(e.dataset.jump));
 cases.onchange=()=>setTask(cases.value); sh.onchange=()=>{shuffled=sh.checked;bandUI();emit();};
 bus.addEventListener('atlas-selection',e=>{if(e.detail.source==='bands')return;const found=data.tasks.find(t=>t.id===Number(e.detail.id));if(found){task=found;paintTask();}});
 bandUI();
 return ()=>emit();
}
const bandRoot=document.querySelector('#atlas-bands'), geo=document.querySelector('#atlas-geometry');
if(bandRoot)fetchJSON('atlas-bands.json').then(async record=>{
 const emit=bands(bandRoot,record,record.senderLayers);
 if(!geo)return;
 let selection=null;
 bus.addEventListener('atlas-selection',e=>{selection=e.detail;});
 emit();
 const observer=new IntersectionObserver(async ([entry])=>{
   if(!entry.isIntersecting)return;
   observer.disconnect();
   try{
     const {initGeometry}=await import('./atlas-geometry.mjs');
     initGeometry(geo,bus,record);
     bus.dispatchEvent(new CustomEvent('atlas-selection',{detail:selection}));
   }catch(e){fail(geo,e);}
 },{rootMargin:'240px'});
 observer.observe(geo);
}).catch(e=>fail(bandRoot,e));
