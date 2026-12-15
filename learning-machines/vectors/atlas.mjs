const bandsSpec = {all:[0,27],lower:[0,8],middle:[9,18],upper:[19,27]};
const bandNames = {all:'All layers',lower:'Lower third',middle:'Middle third',upper:'Upper third'};
const NS = 'http://www.w3.org/2000/svg';
const $ = (p,s) => p.querySelector(s);
const text = (p,s,value) => { $(p,s).textContent = value; };
const pick = (name, value, words) => '<button type="button" data-'+name+'="'+value+'" aria-pressed="false">'+words+'</button>';
const selectButtons = (root,name,value) => root.querySelectorAll('[data-'+name+']').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset[name]===value)));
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
  const {band} = settings;
  const v = svg('svg',{viewBox:'0 0 620 292',class:'atlas-stacks',role:'img','aria-label':'Thirty-two SmolLM2 layers on the left route to twenty-eight Qwen layers on the right.'});
  v.append(svg('text',{x:68,y:25,class:'atlas-model'},'SmolLM2'),svg('text',{x:446,y:25,class:'atlas-model'},'Qwen'),
    svg('text',{x:68,y:43},'32 layers'),svg('text',{x:446,y:43},'28 layers'),
    svg('text',{x:68,y:266},'program enters'),svg('text',{x:446,y:266},'task cue enters'));
  const link = (i) => i>=band[0] && i<=band[1];
  for(let i=0;i<28;i++){
    const active=link(i), yy=qy(i)-4, start=sy(mapping[i])-4;
    if(active) {
      const g=svg('g',{class:'atlas-signal'});
      g.append(svg('path',{d:'M 142,'+start+' C 207,'+start+' 220,'+yy+' 280,'+yy+' H 459'}));
      for(let j=0;j<8;j++)g.append(svg('rect',{x:283+j*6.4,y:yy-1.5,width:4,height:3,rx:0.5}));
      v.append(g);
    } else {
      v.append(svg('path',{d:'M 385,'+yy+' H 459',class:'atlas-mean'}));
    }
  }
  for(let i=0;i<32;i++)v.append(svg('polygon',{points:polygon(79,sy(i)),class:'atlas-sheet'}));
  for(let i=0;i<28;i++){
    const shape=svg('polygon',{points:polygon(RX,qy(i)),class:'atlas-sheet'+(link(i)?' is-fed':'')});
    shape.append(svg('title',{},'Qwen '+i+' · '+(link(i)?'SmolLM2 state '+mapping[i]:'fixed average cache')));
    v.append(shape);
  }
  v.append(svg('text',{x:312,y:45,'text-anchor':'middle',class:'atlas-kv-label'},'Anji · eight cache slots'));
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
  p.innerHTML='<div class="atlas-controls atlas-buttons" role="group" aria-label="Receiving layers">'+Object.keys(bandsSpec).map(k=>pick('band',k,bandNames[k])).join('')+
    '</div><div data-stack class="atlas-stage"></div>'+
    '<div class="atlas-readout" aria-live="polite">'+
    '<div class="atlas-meter" aria-hidden="true"><span class="atlas-fill" data-fill></span><i class="atlas-tick" style="left:12.5%" title="Guessing: 35"></i><i class="atlas-tick is-all" style="left:37.14%" title="All layers: 104"></i></div>'+
    '<p class="atlas-score" data-score></p>'+
    '<p class="atlas-small" data-band-label></p></div>';
  let band='all';
  function bandUI(){
    const [lo,hi]=bandsSpec[band];
    selectButtons(p,'band',band);
    stack($(p,'[data-stack]'),mapping,{band:[lo,hi]});
    let kept=0, gained=0, lost=0;
    for(const t of data.tasks){
      const was=t.ranks.all[0]===1, now=t.ranks[band][0]===1;
      if(was&&now) kept++; else if(!was&&now) gained++; else if(was&&!now) lost++;
    }
    const n=data.totals[band][0], swapped=data.totals[band][1];
    $(p,'[data-fill]').style.width=(100*n/280).toFixed(2)+'%';
    if(band==='all'){
      text(p,'[data-score]',n+' of 280 right · '+swapped+' with messages swapped (35 expected from guessing)');
      text(p,'[data-band-label]','All 28 Qwen layers (0 to 27) receive translated slots.');
    } else {
      const d=n-data.totals.all[0], sign=d>=0?'+'+d:'−'+Math.abs(d);
      text(p,'[data-score]',n+' of 280 right ('+sign+' vs all layers: '+kept+' kept, '+gained+' gained, '+lost+' lost) · '+swapped+' with messages swapped');
      text(p,'[data-band-label]','Qwen layers '+lo+' to '+hi+' receive translated slots; the other '+(28-(hi-lo+1))+' layers receive the fixed average cache.');
    }
  }
  p.querySelectorAll('[data-band]').forEach(e=>e.onclick=()=>{band=e.dataset.band;bandUI();});
  bandUI();
}
const bandRoot=document.querySelector('#atlas-bands'), geo=document.querySelector('#atlas-geometry');
if(bandRoot)fetchJSON('atlas-bands.json').then(record=>{
  bands(bandRoot,record,record.senderLayers);
}).catch(e=>fail(bandRoot,e));
if(geo){
  const observer=new IntersectionObserver(async ([entry])=>{
    if(!entry.isIntersecting)return;
    observer.disconnect();
    try{
      const {initGeometry}=await import('./atlas-geometry.mjs');
      initGeometry(geo);
    }catch(e){fail(geo,e);}
  },{rootMargin:'240px'});
  observer.observe(geo);
}
