const bandsSpec = {all:[0,27],lower:[0,8],middle:[9,18],upper:[19,27]};
const modes = {english:'English',vector:'Vectors',hybrid:'Both'};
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
 const p=$(root,'.atlas-interactive'); // the fallback remains until data has loaded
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
function pilot(root,data) {
 const p=show(root);
 p.innerHTML='<div class="atlas-controls"><label>Task <select data-task></select></label><label>Program <select data-program></select></label></div>'+
  '<p class="atlas-query" data-query></p>'+
  '<div class="atlas-controls atlas-buttons" role="group" aria-label="Handoff mode">'+Object.entries(modes).map(([k,v])=>pick('mode',k,v)).join('')+
  '</div><div class="atlas-stage" data-stack></div>'+
  '<div class="atlas-controls atlas-play"><button type="button" data-play>Play</button><button type="button" data-replay>Replay</button><span class="atlas-small" data-timing></span></div>'+
  '<p class="atlas-status" data-phase role="status"></p><div data-message><p class="atlas-label">Recorded summary</p><p class="atlas-summary" data-summary></p></div>'+
  '<details class="atlas-source"><summary>Read the selected program</summary><pre><code data-code></code></pre></details>'+
  '<div class="atlas-inspector" data-inspector><label>Inspect Qwen layer <select data-layer></select></label><p class="atlas-small" data-offset></p><ol class="atlas-slots" data-slots aria-label="Eight recorded slot magnitudes"></ol></div>'+
  '<p class="atlas-result" data-rank></p><details class="atlas-ranking"><summary>Show the complete ranking</summary><ol data-pilot-ranking></ol></details>'+
  '<p class="atlas-small">Qwen reads the task cue in every mode. It ranks by mean token negative log-likelihood, lower first. It never executes the programs.</p>'+
  '<p class="atlas-small"><a href="https://github.com/google-research/google-research/blob/431d68437ec3689c6e0b9b01c1b0c58e50acd57d/mbpp/sanitized-mbpp.json">Sanitized MBPP, Google Research</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Identifiers normalized; docstrings removed.</p>';
 const taskSel=$(p,'[data-task]'), progSel=$(p,'[data-program]'), layerSel=$(p,'[data-layer]');
 opts(taskSel,options(data.tasks)); opts(layerSel,Array.from({length:28},(_,i)=>[i,String(i)]));
 let task=data.tasks[0], pos=task.gold, mode='english', layer=19, view, frame=0, last=0, elapsed=0, running=false, stage='';
 const play=$(p,'[data-play]'), result=$(p,'[data-rank]'), summary=$(p,'[data-summary]'), phase=$(p,'[data-phase]');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const clear = () => { cancelAnimationFrame(frame);running=false;elapsed=0;last=0;stage=''; };
 const setPhase = (key,words) => { if(stage!==key){phase.textContent=words;stage=key;} };
 function display(elapsedTime=Infinity){
   const pr=data.programs[task.candidates[pos]], duration=(data.senderMs[mode]??0)*5;
   const combined=mode==='hybrid', cachePhase=400, send=combined?1200:duration, read=700;
   const end=elapsedTime>=send+read;
   if(combined && elapsedTime<cachePhase) setPhase('combined-cache','First, Anji supplies the translated cache.');
   else if(combined && elapsedTime<send) setPhase('combined-text','Then Qwen reads the same English summary.');
   else if(end) setPhase('done','Handoff complete. Qwen scored the task cue against eight candidate messages.');
   else if(elapsedTime<send) setPhase('sending', mode==='english'?'SmolLM2 writes its recorded summary.':'SmolLM2 reads the program once, then Anji translates its eight slots per layer.');
   else setPhase('receive','Qwen reads the task cue. This scoring phase is schematic.');
   const words=pr.summary.match(/\S+\s*/g)??[];
   summary.textContent=mode==='vector' ? '' : end ? pr.summary : words.slice(0,Math.floor(words.length*Math.max(0,Math.min(1,combined?(elapsedTime-cachePhase)/(send-cachePhase):elapsedTime/send)))).join('');
   $(p,'[data-message]').hidden=mode==='vector';
   result.hidden=!end;$(p,'.atlas-ranking').hidden=!end;
   if(end) view.removeAttribute('data-phase');
   else view.dataset.phase=combined&&elapsedTime<send?(elapsedTime<cachePhase?'cache':'text'):elapsedTime<send?'send':'score';
   play.textContent=running?'Pause':elapsed>0&&!end?'Resume':'Play';
   return end;
 }
 function paint(){
   clear(); const pr=data.programs[task.candidates[pos]];
   text(p,'[data-query]',task.query);text(p,'[data-code]',pr.code);
   $(p,'[data-inspector]').hidden=mode==='english';
   selectButtons(p,'mode',mode);
   text(p,'[data-timing]',mode==='hybrid'?'Sequence only · no separate sender timing':data.senderMs[mode].toFixed(2)+' ms mean sender time · playback slowed 5×; Qwen scoring not to scale');
   view=stack($(p,'[data-stack]'),data.senderLayers,{words:mode!=='vector',cache:mode!=='english',band:[0,27],chosen:layer,inspect:setLayer});
   paintSlots();
   const order=task.order[mode], gold=order.indexOf(task.gold)+1, chosen=order.indexOf(pos)+1;
   const msg='Correct program ranks '+gold+' of 8'+(pos===task.gold?'.':' · selected program ranks '+chosen+' of 8.');
   result.textContent=msg+' Across the 48 tasks: '+data.totals[mode]+' first choices.';
   const ol=$(p,'[data-pilot-ranking]');ol.replaceChildren(...order.map(i=>{
      const e=document.createElement('li');e.textContent='MBPP '+task.candidates[i]+(i===task.gold?' · correct program':'')+(i===pos?' · selected':'');return e;}));
   display();
 }
 function paintSlots(){
   layerSel.value=layer;
   const pr=data.programs[task.candidates[pos]];
   text(p,'[data-offset]','SmolLM2 state '+data.senderLayers[layer]+' → Qwen layer '+layer+' (zero-based). Recorded RMS magnitude, shared scale 0 to '+data.maxRms.toFixed(2)+'.');
   const slots=$(p,'[data-slots]');slots.replaceChildren(...pr.rms[layer].map((n,i)=>{
     const el=document.createElement('li'), label=document.createElement('span'), val=document.createElement('strong');
     label.textContent=String(i+1);val.textContent=n.toFixed(2);
     el.style.setProperty('--atlas-slot',n/data.maxRms);el.append(label,val);return el;
   }));
 }
 function setLayer(i){layer=Number(i);view=stack($(p,'[data-stack]'),data.senderLayers,{words:mode!=='vector',cache:mode!=='english',band:[0,27],chosen:layer,inspect:setLayer});paintSlots();display(running?elapsed:Infinity);}
 function switchTask(){
   task=data.tasks.find(t=>t.id===Number(taskSel.value));pos=task.gold;
   opts(progSel,task.candidates.map((c,i)=>[i,(i+1)+' · MBPP '+c+(i===task.gold?' · correct':'')]));
   progSel.value=pos;paint();
 }
 taskSel.addEventListener('change',switchTask);
 progSel.addEventListener('change',()=>{pos=Number(progSel.value);paint();});
 layerSel.addEventListener('change',()=>setLayer(layerSel.value));
 p.querySelectorAll('[data-mode]').forEach(btn=>btn.addEventListener('click',()=>{mode=btn.dataset.mode;paint();}));
 function tick(now){ if(!running)return; if(last)elapsed+=now-last;last=now;
   if(display(elapsed)){running=false;elapsed=0;last=0;display();} else frame=requestAnimationFrame(tick);
 }
 function start(resume){if(reduced.matches){clear();display();return;}if(!resume)clear();running=true;last=0;display(elapsed);frame=requestAnimationFrame(tick);}
 play.addEventListener('click',()=>{if(running){running=false;cancelAnimationFrame(frame);display(elapsed);}else start(elapsed>0);});
 $(p,'[data-replay]').addEventListener('click',()=>start(false));
 const ob=new IntersectionObserver(([v])=>{if(!v.isIntersecting&&running){running=false;cancelAnimationFrame(frame);display(elapsed);}});
 ob.observe(root);
 switchTask();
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
const pilotRoot=document.querySelector('#atlas-handoff'), bandRoot=document.querySelector('#atlas-bands'), geo=document.querySelector('#atlas-geometry');
const pilotData=fetchJSON('atlas-pilot.json');
pilotData.then(data=>{if(pilotRoot)pilot(pilotRoot,data);}).catch(e=>{if(pilotRoot)fail(pilotRoot,e);});
Promise.all([pilotData,fetchJSON('atlas-bands.json')]).then(async ([hand,record])=>{
 const emit=bandRoot?bands(bandRoot,record,hand.senderLayers):null;
 if(geo){
   let sentAtLeastOnce=false; let selection=null;
   bus.addEventListener('atlas-selection',e=>{if(!sentAtLeastOnce)selection=e.detail;});
   const ob=new IntersectionObserver(async ([v])=>{
      if(!v.isIntersecting)return;ob.disconnect();
      try{
        const {initGeometry}=await import('./atlas-geometry.mjs');
        await initGeometry(geo,bus,record);sentAtLeastOnce=true;
        if(selection)bus.dispatchEvent(new CustomEvent('atlas-selection',{detail:selection}));
        else emit?.();
      }catch(e){fail(geo,e);}
   },{rootMargin:'240px'});
   ob.observe(geo);
 }
}).catch(e=>{if(bandRoot)fail(bandRoot,e);});
