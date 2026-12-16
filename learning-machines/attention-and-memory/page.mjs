import {growth, architecture, illustrate, EVENTS, SLOTS} from './mechanics.mjs';
import {
 context2d,paintLayerSpine,contains,layerStrip,
 layerMemoryBytes,formatBytes,renderExplodedSVG,
 sliderToTokens,tokensToSlider,describeTokens,stackMemoryBytes,mountGrowthScene,trajXToTokens,
 mountHeroOption1,evaluateToyRecall,mountToyScene
} from './visuals.mjs';

const $ = id => document.getElementById(id);
const layerContext=context2d($('layer-canvas'));
const renderHero1=mountHeroOption1($('hero-attn-svg'),$('hero-rec-svg'),$('hero-attn-count'));
const renderGrowthScene=mountGrowthScene($('growth-trajectory'),$('growth-volumes'));
const renderToyScene=mountToyScene($('toy-record-svg'),$('toy-summary-svg'),$('toy-record-count'),EVENTS,SLOTS);
let opt1Step=11,opt1Timer=null,toyQuestion='first',toyTimer=null;
let growthTokens=16384,selectedLayer=3,layerHits=[],cutawayTokens=16384,selectedOrgan='memory';
const narrow=window.matchMedia('(max-width:540px)');
const names={attention:'Full attention',gdn:'Original GDN',converted:'Converted to GDN',adapted:'Original GDN, later adapted'};
const code={attention:'A',gdn:'G',converted:'C',adapted:'D'};
const format = n => n.toLocaleString('en-US', {maximumFractionDigits:2});
const fmtRatio = r => r >= 100 ? String(Math.round(r)) : r >= 10 ? r.toFixed(1).replace(/\.0$/, '') : r.toFixed(2).replace(/\.?0+$/, '');

function updateGrowth(tokens=growthTokens,syncSlider=true) {
 const data=growth(tokens),mem=stackMemoryBytes(tokens);
 const slider=$('context');
 if(syncSlider)slider.value=String(tokensToSlider(tokens));
 slider.setAttribute('aria-valuetext',format(tokens)+' tokens');
 $('tokens').value=format(tokens)+' tokens · '+describeTokens(tokens);
 document.querySelectorAll('[data-growth-stop]').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.growthStop)===tokens)));
 $('full-bytes').textContent=formatBytes(mem.full);
 $('hybrid-bytes').textContent=formatBytes(mem.hybrid);
 $('recurrent-bytes').textContent=formatBytes(mem.recurrent);
 $('full-value').textContent='256K/tok · '+fmtRatio(data.full/64)+'×';
 $('hybrid-value').textContent='64K/tok · '+fmtRatio(data.hybrid/64)+'×';
 $('recurrent-value').textContent='0 B/tok · fixed';
 const x=Math.max(30,Math.min(580,30+(tokens-1024)/(262144-1024)*550));
 for(const name of ['full','hybrid','recurrent']) {
  const y=value=>170-(value/64)/256*160;
  const start=growth(1024)[name],end=growth(262144)[name];
  document.querySelector('.'+name+'-line').setAttribute('d',`M30 ${y(start)}L580 ${y(end)}`);
  $(name+'-dot').setAttribute('cx',x);$(name+'-dot').setAttribute('cy',y(data[name]));
 }
 $('cursor').setAttribute('x1',x);$('cursor').setAttribute('x2',x);
 if($('growth-art').hidden){$('linear-growth').open=false;$('growth-art').hidden=false;}
 renderGrowthScene(tokens);
}

let layersSyncFrame=null;
function scheduleLayersSync(tokens){
 cutawayTokens=tokens;
 if(layersSyncFrame)return;
 layersSyncFrame=requestAnimationFrame(()=>{layersSyncFrame=null;updateLayers();});
}

function updateLayers() {
 const converted=document.querySelector('[name=architecture]:checked').value==='converted';
 const layers=architecture(converted);
 $('layers').replaceChildren(...layers.map(({index,kind})=>{
  const el=document.createElement('span');el.className='layer '+kind;
  const mark=document.createElement('span');mark.textContent=code[kind];
  const num=document.createElement('small');num.textContent=index+1;el.append(mark,num);return el;
 }));
 if(layerContext){
  const compact=narrow.matches,canvas=$('layer-canvas'),logW=compact?246:466,logH=compact?192:100,dpr=2;
  canvas.width=logW*dpr;canvas.height=logH*dpr;
  layerContext.setTransform(dpr,0,0,dpr,0,0);
  layerHits=paintLayerSpine(layerContext,layers,selectedLayer,compact);$('layer-art').hidden=false;$('layers').hidden=true;
  const bars=layerStrip(layers,compact),label=(text,x,y,cls)=>{const span=document.createElement('span');span.textContent=text;span.className=cls;span.style.left=(x/logW*100)+'%';span.style.top=(y/logH*100)+'%';return span;};
  const ends=compact?[0,31,32,63]:[0,15,31,47,63];
  $('layer-ranges').replaceChildren(...ends.map(i=>label(String(i+1),bars[i].x+2.5,bars[i].top+65,'strip-tick')));
  const curKind=layers[selectedLayer].kind;
  document.querySelector('[data-layer-title]').textContent='Layer '+(selectedLayer+1)+' · '+names[curKind];
  document.querySelector('[data-layer-bytes]').textContent=formatBytes(layerMemoryBytes(curKind,cutawayTokens))+' @ '+format(cutawayTokens)+' tokens';
  document.querySelectorAll('[data-tokens]').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.tokens)===cutawayTokens)));
  renderExplodedSVG($('layer-exploded'),{layers,selected:selectedLayer,tokens:cutawayTokens,organ:selectedOrgan});
 }
}

let step=EVENTS.length;
function stopToyPlay(){
 if(toyTimer){clearInterval(toyTimer);toyTimer=null;}
 if($('toy-play'))$('toy-play').textContent='Play';
}
function updateToy() {
 const {history,state}=illustrate(step);
 const res=evaluateToyRecall(history,state,toyQuestion);
 document.querySelectorAll('[data-toy-step]').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.toyStep)===step)));
 document.querySelectorAll('[data-toy-q]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.toyQ===toyQuestion)));
 renderToyScene({step,history,state,evalResult:res});
 $('recall-card').dataset.outcome=res.outcome;
 $('recall-log').textContent=res.recordAnswer;
 $('recall-state').textContent=res.summaryAnswer;
}

$('layer-canvas').addEventListener('click',event=>{
 const rect=$('layer-canvas').getBoundingClientRect(),compact=narrow.matches,logW=compact?246:466,logH=compact?192:100;
 const point=[(event.clientX-rect.left)/rect.width*logW,(event.clientY-rect.top)/rect.height*logH];
 const hit=[...layerHits].reverse().find(h=>contains(point,h.polygon));
 if(hit){selectedLayer=hit.index;updateLayers();}
});
$('layer-exploded').addEventListener('click',event=>{
 const pick=event.target.closest('[data-pick-layer]');
 if(pick){selectedLayer=Number(pick.dataset.pickLayer);updateLayers();return;}
 const org=event.target.closest('[data-organ]');
 if(org){selectedOrgan=org.dataset.organ;updateLayers();}
});
$('layer-exploded').addEventListener('keydown',event=>{
 const pick=event.target.closest('[data-pick-layer]');
 if(pick&&(event.key==='ArrowLeft'||event.key==='ArrowDown'||event.key==='ArrowRight'||event.key==='ArrowUp')){
  event.preventDefault();
  selectedLayer=event.key==='ArrowLeft'||event.key==='ArrowDown'?Math.max(0,selectedLayer-1):Math.min(63,selectedLayer+1);
  updateLayers();
  $('layer-exploded').querySelector(`[data-pick-layer="${selectedLayer}"]`)?.focus();
  return;
 }
 if(event.key!=='Enter'&&event.key!==' ')return;
 if(pick){event.preventDefault();selectedLayer=Number(pick.dataset.pickLayer);updateLayers();return;}
 const org=event.target.closest('[data-organ]');
 if(org){event.preventDefault();selectedOrgan=org.dataset.organ;updateLayers();}
});
document.querySelectorAll('[data-tokens]').forEach(btn=>btn.addEventListener('click',()=>{cutawayTokens=Number(btn.dataset.tokens);updateLayers();}));
document.querySelectorAll('[data-growth-stop]').forEach(btn=>btn.addEventListener('click',()=>{
 growthTokens=Number(btn.dataset.growthStop);
 updateGrowth(growthTokens,true);
 scheduleLayersSync(growthTokens);
}));
$('context').addEventListener('input',()=>{
 growthTokens=sliderToTokens(Number($('context').value));
 updateGrowth(growthTokens,false);
 scheduleLayersSync(growthTokens);
});
const trajSvg=$('growth-trajectory');
if(trajSvg){
 let scrubbing=false;
 const scrubAt=event=>{
  const rect=trajSvg.getBoundingClientRect();
  if(!rect.width)return;
  const svgX=((event.clientX-rect.left)/rect.width)*456;
  growthTokens=trajXToTokens(svgX);
  updateGrowth(growthTokens,true);
  scheduleLayersSync(growthTokens);
 };
 trajSvg.addEventListener('pointerdown',event=>{
  if(event.button!==0&&event.pointerType==='mouse')return;
  scrubbing=true;
  try{trajSvg.setPointerCapture(event.pointerId);}catch{}
  scrubAt(event);
 });
 trajSvg.addEventListener('pointermove',event=>{if(scrubbing)scrubAt(event);});
 trajSvg.addEventListener('pointerup',event=>{if(scrubbing){scrubbing=false;try{trajSvg.releasePointerCapture(event.pointerId);}catch{}}});
 trajSvg.addEventListener('pointercancel',()=>{scrubbing=false;});
}
function stopHeroPlay(){
 if(opt1Timer){clearInterval(opt1Timer);opt1Timer=null;}
 if($('opt1-play'))$('opt1-play').textContent='Play';
}
function updateHero1(){
 document.querySelectorAll('[data-opt1-step]').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.opt1Step)===opt1Step)));
 renderHero1(opt1Step);
}
document.querySelectorAll('[data-opt1-step]').forEach(btn=>btn.addEventListener('click',()=>{
 stopHeroPlay();
 opt1Step=Number(btn.dataset.opt1Step);
 updateHero1();
}));
$('opt1-play')?.addEventListener('click',()=>{
 if(opt1Timer){stopHeroPlay();return;}
 if(opt1Step>=11){opt1Step=0;updateHero1();}
 $('opt1-play').textContent='Pause';
 opt1Timer=setInterval(()=>{
  opt1Step=Math.min(11,opt1Step+1);
  updateHero1();
  if(opt1Step>=11)stopHeroPlay();
 },420);
});

document.querySelectorAll('[data-toy-step]').forEach(btn=>btn.addEventListener('click',()=>{
 stopToyPlay();
 step=Number(btn.dataset.toyStep);
 updateToy();
}));
document.querySelectorAll('[data-toy-q]').forEach(btn=>btn.addEventListener('click',()=>{
 toyQuestion=btn.dataset.toyQ;
 updateToy();
}));
$('toy-play')?.addEventListener('click',()=>{
 if(toyTimer){stopToyPlay();return;}
 if(step>=EVENTS.length){step=1;updateToy();}
 $('toy-play').textContent='Pause';
 toyTimer=setInterval(()=>{
  step=Math.min(EVENTS.length,step+1);
  updateToy();
  if(step>=EVENTS.length)stopToyPlay();
 },520);
});
document.querySelectorAll('[name=architecture]').forEach(input=>input.addEventListener('change',updateLayers));
narrow.addEventListener('change',updateLayers);
document.querySelectorAll('main input,main button,main select').forEach(control=>control.disabled=false);
updateHero1();updateGrowth();updateLayers();updateToy();
