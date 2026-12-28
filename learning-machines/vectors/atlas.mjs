const bandsSpec = {all:[0,27],lower:[0,8],middle:[9,18],upper:[19,27]};
const bandNames = {all:'All layers',lower:'Lower third',middle:'Middle third',upper:'Upper third'};
const $ = (p,s) => p.querySelector(s);
const text = (p,s,value) => { $(p,s).textContent = value; };
const pick = (name, value, words) => '<button type="button" data-'+name+'="'+value+'" aria-pressed="false">'+words+'</button>';
const selectButtons = (root,name,value) => root.querySelectorAll('[data-'+name+']').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset[name]===value)));
const thirds = [['upper','vents',50],['middle','camera',149],['lower','dot',251]];   // the last layers on top, as in a stack
// fig. 04: SmolLM2, the bridge's eight slots, and Qwen as three modules, one for each third of its layers. The clip sends the message in.
function stack(root,mapping,band) {
  const fed = k => band==='all'||band===k, span = k => bandsSpec[k].join(' to '), Q=184, mid=[96,195,298];
  const lines = thirds.map(([k],i)=>fed(k)
    ? '<path class="dv-cord" d="M150 '+(i===1?195:i?215:175)+(i===1?'H178':i?'H152a11 11 0 0 1 11 11V287a11 11 0 0 0 11 11H178':'H152a11 11 0 0 0 11-11V107a11 11 0 0 1 11-11H178')+'"/>'
    : '<path class="dv-dash" d="M166 '+mid[i]+'H180"/>').join('');
  const rest = band==='all' ? -1 : band==='lower' ? 0 : 2;
  const [lo,hi]=bandsSpec[band], from=mapping.slice(lo,hi+1);
  root.innerHTML = '<div class="dv"><div class="dv-lay"><p class="dv-sr">SmolLM2 has 32 layers and Qwen has 28. State from SmolLM2 layers '+from[0]+' to '+from.at(-1)+' goes through Anji’s eight cache slots and is sent into Qwen layers '+lo+' to '+hi+'.'+(band==='all'?'':' The other Qwen layers get a fixed average cache.')+'</p>'+
    '<div class="dv-rig atlas-rig" style="--w:332;--h:380" aria-hidden="true"><svg class="dv-lines" viewBox="0 0 332 380"><path class="dv-rail" d="M42 128V244M223 40V354"/><path class="dv-cord" d="M80 195H92"/>'+lines+'</svg>'+
    '<p style="--x:4;--y:0"><b>SmolLM2</b><br>32 layers</p><p style="--x:'+Q+';--y:0"><b>Qwen</b><br>28 layers in 3 modules</p>'+
    '<i class="dv-m dv-m--lenses" style="--x:4;--y:146;--w:76"></i><i class="dv-m dv-m--speaker" style="--x:4;--y:195;--w:76"></i>'+
    '<p class="atlas-anji" style="--x:92;--y:94"><b>Anji:</b><br>8 slots</p><div class="dv-board atlas-slots" style="--x:92;--y:133">'+'<i class="dv-lamp" style="--v:1"></i>'.repeat(8)+'</div>'+
    '<p style="--x:84;--y:264">the clip<br>sends it in</p>'+
    thirds.map(([k,m,y],i)=>'<i class="dv-m dv-m--'+m+(fed(k)?'':' is-off')+'" style="--x:'+Q+';--y:'+y+';--w:78"></i>'+(fed(k)?'<i class="dv-clip" style="--x:'+(Q-7)+';--y:'+mid[i]+';--w:92"></i>':'')+
      '<i class="atlas-layers'+(fed(k)?' is-fed':'')+'" style="--x:'+(Q+(fed(k)?88:81))+';--y:'+(y+4)+';--n:'+(bandsSpec[k][1]-bandsSpec[k][0]+1)+'"></i>'+
      '<p class="atlas-span'+(fed(k)?' is-fed':'')+'" style="--y:'+(mid[i]-(fed(k)?44:14))+'">layers<br>'+span(k)+'</p>').join('')+
    (rest<0?'':'<p class="atlas-rest" style="--y:'+(mid[rest]+(rest?8:-40))+'">fixed<br>average</p>')+
    '<p style="--x:4;--y:362">program enters</p><p style="--x:'+Q+';--y:362">task cue enters</p></div></div></div>';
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
    stack($(p,'[data-stack]'),mapping,band);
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
