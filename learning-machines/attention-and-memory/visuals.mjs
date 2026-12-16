// Presentation only. The pinned experiment and pinned upstream configs remain the source of all values.
import {design} from '../design.mjs';
export const PALETTES = Object.freeze({
 gdn:['#c0c7ac','#7f8b6e','#66745f','#dde1c9'],
 attention:['#db9672','#b16c4f','#874d3a','#f1c19a'],
 adapted:['#b7c4af','#778c78','#5f7565','#dce6d4'],
 converted:['#d9c48d','#ae9560','#8a774e','#efe2ba'],
 hybrid:['#d9c48d','#ae9560','#8a774e','#efe2ba']
});
export const COLORS=Object.freeze({cat:'#bd7664',mat:'#8caa7a',king:'#c9ad58',throne:'#6d91ad',bed:'#e1ddcc'});

// Pinned dimensions from experiments/attention-memory/sources/{qwen-config,longbook-config,longbook-report}.json.
export const QWEN_ARCH = Object.freeze({
 layers: 64,
 hidden: 5120,
 mlp: 17408,
 mlpParamsM: 267,
 maxTokens: 262144,
 crossoverTokens: 768,
 attention: Object.freeze({qHeads: 24, kvHeads: 4, headDim: 256, bytesPerToken: 4096}),
 gdn: Object.freeze({kHeads: 16, vHeads: 48, headDim: 128, convKernel: 4, stateBytes: 3145728, convBytes: 61440})
});
export const STAGE_A = Object.freeze({
 3:{init:'warm',loss:'0.004'},7:{init:'mapped',loss:'0.066'},11:{init:'warm',loss:'0.051'},15:{init:'mapped',loss:'0.125'},
 19:{init:'mapped',loss:'0.125'},23:{init:'mapped',loss:'0.142'},27:{init:'mapped',loss:'0.237'},31:{init:'mapped',loss:'0.223'},
 35:{init:'mapped',loss:'0.152'},39:{init:'warm',loss:'0.244'},43:{init:'mapped',loss:'0.170'},47:{init:'mapped',loss:'0.144'},
 51:{init:'mapped',loss:'0.114'},55:{init:'warm',loss:'0.090'},59:{init:'warm',loss:'0.052'},63:{init:'warm',loss:'0.052'}
});

export function layerMemoryBytes(kind, tokens) {
 if (kind === 'attention') return tokens * QWEN_ARCH.attention.bytesPerToken;
 return QWEN_ARCH.gdn.stateBytes + QWEN_ARCH.gdn.convBytes;
}
export function formatBytes(bytes) {
 if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(2) + ' GiB';
 if (bytes >= 1024 ** 2) {
  const mib = bytes / 1024 ** 2;
  return (mib >= 100 ? mib.toFixed(0) : mib >= 10 ? mib.toFixed(1) : mib.toFixed(2)) + ' MiB';
 }
 return Math.round(bytes / 1024) + ' KiB';
}

// One tile = the whole 64-layer stack's state at 1,024 tokens (1× baseline). Linear, countable.
export const TILE_COLUMNS=16,TILE=9;
export function growthTiles(data) {
 return ['full','hybrid','recurrent'].map((kind,index)=>{
  const value=data[kind]/64,whole=Math.floor(value+1e-9);
  return {kind,index,x:12+index*155,value,whole,fraction:Math.max(0,value-whole),rows:Math.ceil(value/TILE_COLUMNS-1e-9)};
 });
}
// All 64 layers in one strip: groups of four (G G G A), wide = one row, compact = two rows of 32.
export function layerStrip(layers,compact=false) {
 if(layers.length!==64) throw new RangeError('Expected 64 layers');
 const perRow=compact?32:64,width=compact?246:466,offset=(width-(perRow/4)*26)/2+1;
 return layers.map(({index,kind})=>{
  const row=Math.floor(index/perRow),j=index%perRow,tall=kind==='attention'||kind==='converted';
  const x=offset+Math.floor(j/4)*26+(j%4)*6,top=14+row*84;
  return {index,kind,row,x,y:top+(tall?0:6),w:5,h:tall?62:56,top};
 });
}
export function groupOf(index) {const start=Math.floor(index/4)*4;return [start,start+1,start+2,start+3];}
export function toyTiles(history,state,slots=['who','where']) {
 return {history:history.map(({key,value},index)=>({key,value,index,color:COLORS[value]})),state:slots.map(key=>({key,value:state[key]??null,color:COLORS[state[key]]??null}))};
}
export function contains(point,polygon) {
 let inside=false;
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
  const a=polygon[i],b=polygon[j];
  if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 return inside;
}
function polygon(ctx,points,color) {ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();}
const BAYER=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
function slab(ctx,x,y,w,h,depth,palette) {
 const [top,left,right,highlight]=palette;
 const face=[[x,y-h],[x+w,y],[x,y+h],[x-w,y]];
 polygon(ctx,[face[3],face[2],[x,y+h+depth],[x-w,y+depth]],left);
 polygon(ctx,[face[2],face[1],[x+w,y+depth],[x,y+h+depth]],right);
 polygon(ctx,face,top);
 // Ordered (Bayer 4×4) dither, denser toward the back corner: deterministic grain, no random noise.
 ctx.fillStyle=highlight;
 for(let px=Math.ceil(x-w+2);px<x+w-1;px++)for(let py=Math.ceil(y-h+1);py<y+h;py++) {
  const level=Math.round(6-4*(py-(y-h))/(2*h));
  if(Math.abs(px-x)/w+Math.abs(py-y)/h<.9&&BAYER[py&3][px&3]<level)ctx.fillRect(px,py,1,1);
 }
 return [...face,[x,y+h+depth]];
}
function ground(ctx,width,height) {
 ctx.fillStyle=design.paper;ctx.fillRect(0,0,width,height);ctx.fillStyle=design.grid;
 for(let x=8;x<width;x+=8)for(let y=height-40;y<height-4;y+=8)ctx.fillRect(x,y,1,1);
}
export function context2d(canvas) {
 try {return canvas?.getContext('2d')??null;}catch{return null;}
}
function paper(ctx,width,height) {ctx.fillStyle=design.paper;ctx.fillRect(0,0,width,height);}
function corners(ctx,x0,y0,x1,y1,len,color) {
 ctx.fillStyle=color;
 for(const [x,y,dx,dy] of [[x0,y0,1,1],[x1,y0,-1,1],[x0,y1,1,-1],[x1,y1,-1,-1]]) {
  ctx.fillRect(dx>0?x:x-len+1,y,len,1);ctx.fillRect(x,dy>0?y:y-len+1,1,len);
 }
}
function tile(ctx,x,y,width,palette) {
 const [top,left,right,highlight]=palette;
 ctx.fillStyle=right;ctx.fillRect(x,y,width,TILE-1);
 ctx.fillStyle=top;ctx.fillRect(x,y,Math.max(1,width-1),TILE-2);
 ctx.fillStyle=highlight;for(let r=0;r<TILE-2;r++)for(let c=0;c<width-1;c++)if(BAYER[(y+r)&3][(x+c)&3]<5-r)ctx.fillRect(x+c,y+r,1,1);
}
/** Which growth tile sits under a canvas point: 1-based tile number, and whether it is filled yet. */
export function tileAt(data,px,py) {
 const floor=170,row=Math.floor((floor-py)/TILE);
 for(const col of growthTiles(data)) {
  const c=Math.floor((px-col.x)/TILE);
  if(c<0||c>=TILE_COLUMNS||row<0||row>=TILE_COLUMNS||py>floor)continue;
  const number=row*TILE_COLUMNS+c+1;
  return {kind:col.kind,number,filled:number<=Math.ceil(col.value-1e-9),partial:number===Math.ceil(col.value-1e-9)&&col.fraction>0,value:col.value};
 }
 return null;
}
export function paintGrowth(ctx,data) {
 const width=466,height=188,floor=170;paper(ctx,width,height);
 for(const {kind,x,whole,fraction} of growthTiles(data)) {
  const palette=PALETTES[{full:'attention',hybrid:'hybrid',recurrent:'gdn'}[kind]];
  // Ghost grid: the 256-tile capacity at 262,144 tokens, so empty space is countable too.
  ctx.fillStyle=design.grid;
  for(let i=0;i<256;i++)ctx.fillRect(x+(i%TILE_COLUMNS)*TILE+3,floor-(Math.floor(i/TILE_COLUMNS)+1)*TILE+3,2,2);
  for(let i=0;i<whole+(fraction>0?1:0);i++) {
   const w=i<whole?TILE:Math.max(2,Math.round(TILE*fraction));
   tile(ctx,x+(i%TILE_COLUMNS)*TILE,floor-(Math.floor(i/TILE_COLUMNS)+1)*TILE,w,palette);
  }
  ctx.fillStyle='#c5bfb2';ctx.fillRect(x-2,floor+2,TILE_COLUMNS*TILE+3,1);
 }
}
export function paintLayers(ctx,layers,selected,compact=false) {
 const width=compact?246:466,height=compact?390:270;paper(ctx,width,height);
 const bars=layerStrip(layers,compact),group=groupOf(selected),hits=[];
 for(const bar of bars) {
  const [top,left,,highlight]=PALETTES[bar.kind],inGroup=group.includes(bar.index);
  ctx.fillStyle=inGroup?left:top;ctx.fillRect(bar.x,bar.y,bar.w,bar.h);
  ctx.fillStyle=highlight;for(let py=bar.y+3;py<bar.y+bar.h-2;py+=4)ctx.fillRect(bar.x+1+(py>>2)%2*2,py,1,1);
  if(bar.kind==='adapted'){ctx.fillStyle=design.paper;for(let py=bar.y;py<bar.y+bar.h;py+=6)ctx.fillRect(bar.x+bar.w-1,py,1,3);}
  hits.push({index:bar.index,polygon:[[bar.x-1,bar.top],[bar.x+bar.w,bar.top],[bar.x+bar.w,bar.top+62],[bar.x-1,bar.top+62]]});
 }
 const chosen=bars[selected];corners(ctx,chosen.x-3,chosen.top-4,chosen.x+chosen.w+2,chosen.top+65,4,design.accent);
 // Viewfinder: the selected block of four, zoomed below as an isometric stack.
 const first=bars[group[0]],last=bars[group[3]],below=bars[63].top+82,cx=width/2,base=height-54,frame=[cx-64,base-112,cx+64,height-22];
 ctx.fillStyle='#b9b2a3';
 const from=[[first.x,below],[last.x+last.w,below]],to=[[frame[0],frame[1]],[frame[2],frame[1]]];
 from.forEach(([x0,y0],k)=>{const [x1,y1]=to[k],n=Math.ceil(Math.hypot(x1-x0,y1-y0)/3);for(let i=0;i<=n;i++)ctx.fillRect(Math.round(x0+(x1-x0)*i/n),Math.round(y0+(y1-y0)*i/n),1,1);});
 corners(ctx,...frame,8,design.ink);
 group.forEach((index,level)=>{
  const y=base-level*22,face=slab(ctx,cx,y,40,20,8,PALETTES[layers[index].kind]);
  if(index===selected){ctx.fillStyle=design.accent;ctx.fillRect(cx-46,y-4,1,20);ctx.fillRect(cx-46,y+15,10,1);ctx.fillRect(cx+45,y-4,1,20);ctx.fillRect(cx+36,y+15,10,1);}
  hits.push({index,polygon:face.slice(0,4),inset:true});
 });
 return hits;
}
// Compact 64-layer spine strip paired with the vector cutaway below.
export function paintLayerSpine(ctx,layers,selected,compact=false) {
 const width=compact?246:466,height=compact?192:100;paper(ctx,width,height);
 const bars=layerStrip(layers,compact),group=groupOf(selected),hits=[];
 for(const bar of bars) {
  const [top,left,,highlight]=PALETTES[bar.kind],inGroup=group.includes(bar.index);
  ctx.fillStyle=inGroup?left:top;ctx.fillRect(bar.x,bar.y,bar.w,bar.h);
  ctx.fillStyle=highlight;for(let py=bar.y+3;py<bar.y+bar.h-2;py+=4)ctx.fillRect(bar.x+1+(py>>2)%2*2,py,1,1);
  if(bar.kind==='adapted'){ctx.fillStyle=design.paper;for(let py=bar.y;py<bar.y+bar.h;py+=6)ctx.fillRect(bar.x+bar.w-1,py,1,3);}
  hits.push({index:bar.index,polygon:[[bar.x-1,bar.top],[bar.x+bar.w,bar.top],[bar.x+bar.w,bar.top+62],[bar.x-1,bar.top+62]]});
 }
 const chosen=bars[selected];
 ctx.strokeStyle=design.accent;ctx.lineWidth=1;
 ctx.strokeRect(chosen.x-2.5,chosen.y-2.5,chosen.w+5,chosen.h+5);
 return hits;
}
export function paintToy(ctx,history,state) {
 ground(ctx,466,210);const tiles=toyTiles(history,state);
 tiles.history.forEach(({index,color})=>slab(ctx,45+index%2*70,35+Math.floor(index/2)*54,27,13,5,[color,'#999681','#6b6d5e','#eee4c6']));
 tiles.state.forEach(({color},i)=>{
  slab(ctx,305+i*100,141,37,18,8,PALETTES.gdn);
  if(color)slab(ctx,305+i*100,130,22,10,7,[color,'#8d8e78','#626957','#e1dcc7']);
 });
}

// Vector cutaway of one 4-layer quartet and the selected layer's internal organs (880 x 456 viewBox).
const NS='http://www.w3.org/2000/svg';
function svgEl(tag,attrs={},text){
 const e=document.createElementNS(NS,tag);
 for(const [k,v] of Object.entries(attrs))if(v!==undefined&&v!==null)e.setAttribute(k,String(v));
 if(text!==undefined)e.textContent=text;
 return e;
}
function isoBox(parent,x,y,w,h,depth,palette,opts={}){
 const [top,left,right,highlight]=palette;
 const face=[[x,y-h],[x+w,y],[x,y+h],[x-w,y]];
 const pts=arr=>arr.map(p=>p.join(',')).join(' ');
 const stroke=opts.stroke??'none',sw=opts.strokeWidth??1,op=opts.opacity??1;
 const g=svgEl('g',{opacity:op});
 g.append(
  svgEl('polygon',{points:pts([face[3],face[2],[x,y+h+depth],[x-w,y+depth]]),fill:left,stroke,'stroke-width':sw,'stroke-linejoin':'round'}),
  svgEl('polygon',{points:pts([face[2],face[1],[x+w,y+depth],[x,y+h+depth]]),fill:right,stroke,'stroke-width':sw,'stroke-linejoin':'round'}),
  svgEl('polygon',{points:pts(face),fill:top,stroke,'stroke-width':sw,'stroke-linejoin':'round'})
 );
 if(!opts.plain){
  g.append(svgEl('polygon',{points:pts(face),fill:'url(#lm-bayer-4)',style:`color:${highlight}`,opacity:opts.grainOpacity??0.55}));
 }
 parent.append(g);
 return g;
}
// Oblique isometric prism spanning width dx rightward and slant (sx, sy) receding up-right, extruded downward by depth.
function rackBox(parent,x,y,dx,sx,sy,depth,palette,opts={}){
 const [top,left,right,highlight]=palette;
 const p0=[x,y],p1=[x+dx,y],p2=[x+dx+sx,y+sy],p3=[x+sx,y+sy];
 const b0=[x,y+depth],b1=[x+dx,y+depth],b2=[x+dx+sx,y+sy+depth];
 const pts=arr=>arr.map(p=>p.join(',')).join(' ');
 const g=svgEl('g',{opacity:opts.opacity??1});
 const stroke=opts.stroke??'none',sw=opts.strokeWidth??1,dash=opts.dash??undefined;
 g.append(
  svgEl('polygon',{points:pts([p0,p1,b1,b0]),fill:left,stroke,'stroke-width':sw,'stroke-dasharray':dash,'stroke-linejoin':'round'}),
  svgEl('polygon',{points:pts([p1,p2,b2,b1]),fill:right,stroke,'stroke-width':sw,'stroke-dasharray':dash,'stroke-linejoin':'round'}),
  svgEl('polygon',{points:pts([p0,p1,p2,p3]),fill:top,stroke,'stroke-width':sw,'stroke-dasharray':dash,'stroke-linejoin':'round'})
 );
 if(!opts.plain){
  g.append(svgEl('polygon',{points:pts([p0,p1,p2,p3]),fill:'url(#lm-bayer-4)',style:`color:${highlight}`,opacity:0.5}));
 }
 parent.append(g);
 return g;
}
function ghostFrontPrism(parent,x,y,dx,sx,sy,depth,paperCol,strokeCol){
 const p0=[x,y],p1=[x+dx,y],p2=[x+dx+sx,y+sy],p3=[x+sx,y+sy];
 const b1=[x+dx,y+depth],b2=[x+dx+sx,y+sy+depth];
 const seg=(a,b)=>svgEl('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:strokeCol,'stroke-width':1,'stroke-dasharray':'3 3'});
 // Draw only outer receding faces behind an opaque dashed front face so no hidden line slices front labels.
 parent.append(seg(p0,p3),seg(p3,p2),seg(p2,p1),seg(p2,b2),seg(b1,b2));
 parent.append(svgEl('rect',{x,y,width:dx,height:depth,fill:paperCol,stroke:strokeCol,'stroke-width':1,'stroke-dasharray':'3 3'}));
}
function wirePrism(parent,x,y,dx,sx,sy,depth,color){
 const p0=[x,y],p1=[x+dx,y],p2=[x+dx+sx,y+sy],p3=[x+sx,y+sy];
 const b0=[x,y+depth],b1=[x+dx,y+depth],b2=[x+dx+sx,y+sy+depth],b3=[x+sx,y+sy+depth];
 const seg=(a,b)=>svgEl('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:color,'stroke-width':1,'stroke-dasharray':'3 3'});
 parent.append(
  seg(p3,b3),seg(b0,b3),seg(b3,b2),
  seg(p0,p1),seg(p1,p2),seg(p2,p3),seg(p3,p0),
  seg(b0,b1),seg(b1,b2),seg(p0,b0),seg(p1,b1),seg(p2,b2)
 );
}
function upArrow(parent,x,y0,y1,color,opts={}){
 parent.append(svgEl('line',{x1:x,y1:y0,x2:x,y2:y1+5,stroke:color,'stroke-width':opts.width??1.5,'stroke-dasharray':opts.dash??undefined}));
 parent.append(svgEl('polygon',{points:`${x},${y1} ${x-3.5},${y1+6} ${x+3.5},${y1+6}`,fill:color}));
}
function rightArrow(parent,x0,y0,x1,y1,color,opts={}){
 const len=Math.hypot(x1-x0,y1-y0)||1,ux=(x1-x0)/len,uy=(y1-y0)/len;
 parent.append(svgEl('line',{x1:x0,y1:y0,x2:x1-ux*4,y2:y1-uy*4,stroke:color,'stroke-width':opts.width??1.3,'stroke-dasharray':opts.dash??undefined}));
 parent.append(svgEl('polygon',{points:`${x1},${y1} ${x1-6*ux-3*uy},${y1-6*uy+3*ux} ${x1-6*ux+3*uy},${y1-6*uy-3*ux}`,fill:color}));
}
// Smooth fill fraction along the rack so 128 (~12%), 768 (~29%), 1,024 (~34%), 16,384 (~68%), and 262,144 (100%) all read distinctly.
function contextFillFraction(tokens){
 const clamped=Math.max(128,Math.min(QWEN_ARCH.maxTokens,tokens));
 const ratio=(Math.pow(clamped,0.18)-Math.pow(128,0.18))/(Math.pow(QWEN_ARCH.maxTokens,0.18)-Math.pow(128,0.18));
 return 0.12+ratio*0.88;
}

export function renderExplodedSVG(svgRoot,{layers,selected,tokens,organ}){
 const group=groupOf(selected),layer=layers[selected],kind=layer.kind,isAttn=kind==='attention';
 const bytes=layerMemoryBytes(kind,tokens),attnBytes=layerMemoryBytes('attention',tokens),gdnBytes=layerMemoryBytes('gdn',tokens);
 const palette=PALETTES[kind],qIdx=group[0]/4+1;
 const paperCol=design.paper,ink=design.ink,mute=design.muted,line=design.line,grid=design.grid,accent=design.accent,faint=design.faint;
 const stateStroke=isAttn?accent:(kind==='converted'?'#8a774e':'#586e51');
 const titleText=svgRoot.querySelector('#exploded-svg-title');
 const defs=svgEl('defs');
 const pat=svgEl('pattern',{id:'lm-bayer-4',width:8,height:8,patternUnits:'userSpaceOnUse'});
 for(const [rx,ry] of [[0,0],[4,0],[0,4],[4,4]]) pat.append(svgEl('rect',{x:rx,y:ry,width:1,height:1,fill:'currentColor'}));
 defs.append(pat);
 const nodes=[defs];
 if(titleText){
  titleText.textContent=`Exploded cutaway of Qwen layer ${selected+1} inside quartet ${qIdx}`;
  nodes.unshift(titleText);
 }

 // Left column: 4-layer isometric quartet tower (clickable slabs stacked bottom to top).
 const tower=svgEl('g',{class:'exploded-tower'});
 tower.append(
  svgEl('text',{x:18,y:26,class:'svg-eyebrow',fill:mute},`QUARTET ${qIdx} OF 16`),
  svgEl('text',{x:18,y:44,class:'svg-tiny',fill:mute},`Layers ${group[0]+1} to ${group[3]+1}`),
  svgEl('line',{x1:78,y1:392,x2:78,y2:74,stroke:line,'stroke-width':1.5})
 );
 tower.append(svgEl('polygon',{points:'78,68 74.5,75 81.5,75',fill:mute}));
 const slabY=lvl=>342-lvl*70;
 const chosenLvl=group.indexOf(selected),chosenY=slabY(chosenLvl);
 // Dashed viewfinder projection rays from selected slab to the right cutaway rail.
 for(const [sy,dy] of [[chosenY-8,24],[chosenY+20,444]]){
  tower.append(svgEl('path',{d:`M 136 ${sy} C 186 ${sy}, 198 ${dy}, 228 ${dy}`,fill:'none',stroke:accent,'stroke-width':1,'stroke-dasharray':'3 3'}));
 }
 group.forEach((idx,lvl)=>{
  const lKind=layers[idx].kind,isCur=idx===selected,cx=78+(isCur?12:0),cy=slabY(lvl),d=lKind==='attention'||lKind==='converted'?13:10;
  const g=svgEl('g',{'data-pick-layer':idx,tabindex:0,role:'button','aria-label':`Inspect layer ${idx+1}`,class:'tower-slab'+(isCur?' is-selected':'')});
  isoBox(g,cx,cy,38,18,d,PALETTES[lKind],{stroke:isCur?ink:faint,strokeWidth:isCur?1.4:0.8,opacity:isCur?1:0.56});
  const tag={attention:'A',gdn:'G',converted:'C',adapted:'D'}[lKind];
  g.append(svgEl('text',{x:144,y:cy+4,class:isCur?'svg-tag is-selected':'svg-tag',fill:isCur?accent:mute},`L${idx+1} · ${tag}`));
  tower.append(g);
 });
 tower.append(svgEl('text',{x:78,y:420,'text-anchor':'middle',class:'svg-tiny',fill:mute},'5,120-d stream'));
 nodes.push(tower);

 // Dividing rail + single-layer residual bypass line (`x = 242`) running bottom to top.
 const rail=svgEl('g',{class:'exploded-rail'});
 rail.append(svgEl('line',{x1:214,y1:18,x2:214,y2:446,stroke:line,'stroke-width':1}));
 upArrow(rail,242,438,24,ink,{width:1.6});
 rail.append(svgEl('text',{x:242,y:458,'text-anchor':'middle',class:'svg-tiny',fill:mute},'x_in'));
 rail.append(svgEl('text',{x:242,y:16,'text-anchor':'middle',class:'svg-tiny',fill:mute},'x_out'));
 // Residual sum junctions after Working Memory (y = 156) and after MLP (y = 56).
 for(const jy of [156,56]){
  rail.append(svgEl('circle',{cx:242,cy:jy,r:8,fill:paperCol,stroke:ink,'stroke-width':1.3}));
  rail.append(svgEl('text',{x:242,y:jy+4.5,'text-anchor':'middle',class:'svg-plus',fill:ink},'+'));
 }
 // Clean horizontal routing lines between the residual rail and the three organs.
 rightArrow(rail,242,388,276,388,mute);
 rightArrow(rail,276,156,251,156,mute);
 rightArrow(rail,242,102,276,102,mute);
 rightArrow(rail,276,56,251,56,mute);
 nodes.push(rail);

 // Organ wrapper helper with crisp highlight frame.
 const makeOrgan=(key,x,y,w,h,label)=>{
  const active=organ===key;
  const g=svgEl('g',{'data-organ':key,tabindex:0,role:'button','aria-label':label,class:'organ-group'+(active?' is-active':'')});
  g.append(svgEl('rect',{x,y,width:w,height:h,fill:paperCol,'fill-opacity':active?0.9:0,stroke:active?accent:'none','stroke-width':active?1.5:0,'pointer-events':'all'}));
  return g;
 };

 // STAGE 3 (top, y = 20..126): Output Gate & Ghosted Weights-Only SwiGLU MLP.
 const mlp=makeOrgan('mlp',276,20,588,106,'Inspect output gate and SwiGLU MLP');
 mlp.append(
  svgEl('text',{x:290,y:38,class:'svg-eyebrow',fill:organ==='mlp'?accent:mute},'03 / OUTPUT GATE & WEIGHT-ONLY SWIGLU MLP'),
  svgEl('text',{x:850,y:38,'text-anchor':'end',class:'svg-tiny',fill:mute},'0 B KEPT BETWEEN TOKENS')
 );
 isoBox(mlp,356,76,36,12,7,palette,{stroke:ink,strokeWidth:1});
 mlp.append(svgEl('text',{x:356,y:114,'text-anchor':'middle',class:'svg-tiny',fill:ink},isAttn?'Output gate -> +':'Swish gate -> +'));
 rightArrow(mlp,400,76,512,76,mute,{dash:'3 2'});
 ghostFrontPrism(mlp,520,56,316,16,-9,30,paperCol,mute);
 mlp.append(
  svgEl('text',{x:678,y:76,'text-anchor':'middle',class:'svg-label',fill:ink},'SwiGLU MLP: 5,120 -> 17,408 -> 5,120'),
  svgEl('text',{x:678,y:114,'text-anchor':'middle',class:'svg-tiny',fill:mute},'~267M weights · stateless pass-through')
 );
 nodes.push(mlp);

 // Inter-stage corridor (`y = 126..142`): upward arrow from Stage 02 into Stage 03.
 const links=svgEl('g',{class:'exploded-links'});
 upArrow(links,356,142,126,mute,{width:1.3});

 // STAGE 2 (centerpiece, y = 142..314): Working Memory Organ (Growing KV Card Rack vs Fixed Matrix).
 const mem=makeOrgan('memory',276,142,588,172,'Inspect working memory');
 if(isAttn){
  mem.append(
   svgEl('text',{x:290,y:160,class:'svg-eyebrow',fill:organ==='memory'?accent:ink},'02 / WORKING MEMORY · KV CACHE RACK'),
   svgEl('text',{x:850,y:160,'text-anchor':'end',class:'svg-badge',fill:accent},`${tokens.toLocaleString('en-US')} cards = ${formatBytes(bytes)}`)
  );
  const rx=306,ry=192,maxDx=490,sx=22,sy=-13,depth=52;
  // Ghost capacity wireframe for 262,144 tokens (1.00 GiB).
  wirePrism(mem,rx,ry,maxDx,sx,sy,depth,line);
  const fillW=Math.round(maxDx*contextFillFraction(tokens));
  rackBox(mem,rx,ry,fillW,sx,sy,depth,palette,{stroke:ink,strokeWidth:1.1});
  // Slice visible discrete KV cards across the filled rack length.
  const slices=Math.max(4,Math.min(28,Math.round(fillW/15)));
  for(let i=1;i<slices;i++){
   const cx=rx+(fillW*i)/slices;
   mem.append(svgEl('polyline',{points:`${cx+sx},${ry+sy} ${cx},${ry} ${cx},${ry+depth}`,fill:'none',stroke:ink,'stroke-width':0.6,opacity:0.32}));
  }
  // Highlight newest arriving card slab at front face of the filled rack.
  if(fillW>12){
   const nx=rx+fillW-5;
   rackBox(mem,nx,ry,5,sx,sy,depth,[PALETTES.attention[3],accent,PALETTES.attention[2],PALETTES.attention[3]],{stroke:accent,strokeWidth:1.2,plain:true});
  }
  // Baseline ruler (`y = 260`) with non-overlapping two-row labels.
  const baseLineY=260;
  mem.append(svgEl('line',{x1:rx,y1:baseLineY,x2:rx+maxDx,y2:baseLineY,stroke:line,'stroke-width':1}));
  for(const [tok,lbl,sub] of [[128,'128',null],[768,'768','GDN tie (3 MiB)'],[16384,'16K',null],[262144,'262K (1 GiB)',null]]) {
   const tx=rx+maxDx*contextFillFraction(tok);
   mem.append(svgEl('line',{x1:tx,y1:baseLineY-4,x2:tx,y2:baseLineY+4,stroke:tok===768?accent:mute,'stroke-width':tok===768?1.4:1}));
   mem.append(svgEl('text',{x:tx,y:279,'text-anchor':tok===262144?'end':'middle',class:'svg-tiny',fill:tok===768?accent:mute},lbl));
   if(sub) mem.append(svgEl('text',{x:tx,y:299,'text-anchor':'middle',class:'svg-tiny',fill:accent},sub));
  }
  // Query read rays fanning above the rack within Stage 02's open top band.
  for(let r=0;r<4;r++){
   const qx=rx+Math.min(fillW-6,18+r*(fillW/4));
   mem.append(svgEl('line',{x1:qx,y1:190,x2:356,y2:168,stroke:accent,'stroke-width':0.9,opacity:0.5,'stroke-dasharray':'2 2'}));
  }
 } else {
  const isConv=kind==='converted';
  mem.append(
   svgEl('text',{x:290,y:160,class:'svg-eyebrow',fill:organ==='memory'?accent:ink},isConv?'02 / WORKING MEMORY · CONVERTED GDN MATRIX':'02 / WORKING MEMORY · 48×128×128 MATRIX'),
   svgEl('text',{x:850,y:160,'text-anchor':'end',class:'svg-badge',fill:stateStroke},`FIXED ${formatBytes(bytes)} (+0 B/tok)`)
  );
  // Left half (`cx = 406`): isometric stacked 48 value-head matrix deck (always fixed footprint).
  for(let s=0;s<4;s++){
   isoBox(mem,406,242-s*10,70,22,6,palette,{stroke:s===3?stateStroke:faint,strokeWidth:s===3?1.4:0.8,plain:s<3});
  }
  const gx=406,gy=212,gw=70,gh=22;
  const isoPt=(u,v)=>[gx+(u-v)*gw,gy+(u+v-1)*gh];
  for(let i=1;i<6;i++){
   const t=i/6,a=isoPt(t,0),b=isoPt(t,1),c=isoPt(0,t),d=isoPt(1,t);
   mem.append(
    svgEl('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:stateStroke,'stroke-width':0.6,opacity:0.45}),
    svgEl('line',{x1:c[0],y1:c[1],x2:d[0],y2:d[1],stroke:stateStroke,'stroke-width':0.6,opacity:0.45})
   );
  }
  const r0=isoPt(0,2/6),r1=isoPt(1,2/6),r2=isoPt(1,3/6),r3=isoPt(0,3/6);
  mem.append(svgEl('polygon',{points:[r0,r1,r2,r3].map(p=>p.join(',')).join(' '),fill:accent,'fill-opacity':0.35,stroke:accent,'stroke-width':1.1}));
  mem.append(svgEl('text',{x:406,y:294,'text-anchor':'middle',class:'svg-micro',fill:ink},'48 × 128 × 128 fp32 (3 MiB)'));

  // Right half (`x = 556..848`): comparison bars for `G`/`D`, or replaced KV ghost + distillation lines for `C`.
  if(isConv){
   const ghostDx=Math.round(256*contextFillFraction(tokens));
   wirePrism(mem,556,192,ghostDx,16,-9,34,faint);
   mem.append(
    svgEl('text',{x:556,y:250,class:'svg-micro',fill:mute},`Replaced A rack: ${formatBytes(attnBytes)} at ${tokens.toLocaleString('en-US')}`),
    svgEl('text',{x:556,y:272,class:'svg-tiny',fill:mute},STAGE_A[selected]?`Stage A: 300 steps (${STAGE_A[selected].init}, loss ${STAGE_A[selected].loss})`:'Stage A: 300 steps distillation'),
    svgEl('text',{x:556,y:294,class:'svg-tiny',fill:mute},'Stage B: 800 steps rank-32 LoRA')
   );
  } else {
   const cx=556,barW=272;
   const gdnRatio=Math.min(1,gdnBytes/Math.max(attnBytes,gdnBytes));
   const attnRatio=Math.min(1,attnBytes/Math.max(attnBytes,gdnBytes));
   mem.append(
    svgEl('text',{x:cx,y:190,class:'svg-micro',fill:ink},`vs. Full attention at ${tokens.toLocaleString('en-US')}:`),
    svgEl('rect',{x:cx,y:202,width:barW,height:12,fill:paperCol,stroke:line}),
    svgEl('rect',{x:cx,y:202,width:Math.max(6,Math.round(barW*gdnRatio)),height:12,fill:PALETTES.gdn[1]}),
    svgEl('text',{x:cx,y:232,class:'svg-tiny',fill:stateStroke},`GDN fixed: ${formatBytes(gdnBytes)} (matrix + conv)`),
    svgEl('rect',{x:cx,y:244,width:barW,height:12,fill:paperCol,stroke:line}),
    svgEl('rect',{x:cx,y:244,width:Math.max(6,Math.round(barW*attnRatio)),height:12,fill:PALETTES.attention[1]}),
    svgEl('text',{x:cx,y:274,class:'svg-tiny',fill:accent},`A KV rack: ${formatBytes(attnBytes)}${tokens<QWEN_ARCH.crossoverTokens?' (< 768 tok)':''}`)
   );
  }
 }
 nodes.push(mem);

 // Inter-stage corridor (`y = 314..330`): short upward arrows between Stage 01 and Stage 02.
 if(isAttn){
  upArrow(links,492,330,314,mute,{width:1.2,dash:'3 2'});
  upArrow(links,718,330,314,accent,{width:1.4,dash:'3 2'});
 } else {
  upArrow(links,718,330,314,stateStroke,{width:1.4,dash:'3 2'});
 }
 nodes.push(links);

 // STAGE 1 (bottom, y = 330..448): Input Norm, projections / Conv1D window, and incoming token write.
 const proj=makeOrgan('proj',276,330,588,118,'Inspect projections and inputs');
 proj.append(svgEl('text',{x:290,y:350,class:'svg-eyebrow',fill:organ==='proj'?accent:mute},isAttn?'01 / INPUT NORM, GROUPED QUERIES & NEW (K, V) CARD':'01 / INPUT NORM, 4-TOKEN CONV1D & GATED PROJECTIONS'));

 // Col A (`cx = 338`): RMSNorm
 isoBox(proj,338,388,22,9,6,[paperCol,line,grid,paperCol],{stroke:ink,strokeWidth:1,plain:true});
 proj.append(svgEl('text',{x:338,y:434,'text-anchor':'middle',class:'svg-tiny',fill:mute},'RMSNorm (5,120)'));
 rightArrow(proj,366,388,408,388,mute);

 // Col B (`cx = 492`) and Col C (`cx = 718`)
 const frontPal=[palette[0],PALETTES[kind][3],palette[1],PALETTES[kind][3]];
 if(isAttn){
  isoBox(proj,492,384,46,14,9,palette,{stroke:ink,strokeWidth:1});
  for(let h=0;h<12;h++){
   const qx=460+h*5.8;
   proj.append(svgEl('line',{x1:qx,y1:382,x2:qx,y2:372,stroke:ink,'stroke-width':0.7,opacity:0.45}));
  }
  proj.append(svgEl('text',{x:492,y:434,'text-anchor':'middle',class:'svg-micro',fill:ink},'24 Q heads × 256 (6:1)'));
  rackBox(proj,612,372,212,12,-7,28,frontPal,{stroke:accent,strokeWidth:1.3,plain:true});
  proj.append(svgEl('text',{x:718,y:391,'text-anchor':'middle',class:'svg-micro',fill:ink},'New (K, V) card · 4 × 256'));
  proj.append(svgEl('text',{x:718,y:434,'text-anchor':'middle',class:'svg-tiny',fill:accent},'+4 KiB appended per token'));
 } else {
  for(let t=0;t<4;t++){
   const bx=435+t*38,fresh=t===3;
   isoBox(proj,bx,390,13,6,8,fresh?palette:[paperCol,line,grid,paperCol],{stroke:fresh?stateStroke:mute,strokeWidth:fresh?1.2:0.9,plain:!fresh});
   proj.append(svgEl('text',{x:bx,y:370,'text-anchor':'middle',class:'svg-tiny',fill:fresh?stateStroke:mute},t===3?'t':`t-${3-t}`));
  }
  proj.append(svgEl('text',{x:492,y:434,'text-anchor':'middle',class:'svg-micro',fill:ink},'Conv1D kernel 4 (60 KiB)'));
  rightArrow(proj,570,390,606,390,mute);
  rackBox(proj,612,372,212,12,-7,28,frontPal,{stroke:stateStroke,strokeWidth:1.1,plain:true});
  proj.append(svgEl('text',{x:718,y:391,'text-anchor':'middle',class:'svg-micro',fill:ink},'q, k (16×128) · v (48×128)'));
  proj.append(svgEl('text',{x:718,y:434,'text-anchor':'middle',class:'svg-tiny',fill:stateStroke},'gates α, β -> rewrite matrix'));
 }
 nodes.push(proj);

 svgRoot.replaceChildren(...nodes);
}

// Fig. 02 scaling trajectories and area-true 64-layer memory blocks (cached SVG nodes for 0-lag scrubbing).
export const MODEL_WEIGHTS_BYTES=27e9*2;
export const GROWTH_MIN_TOKENS=256;
export const GROWTH_MAX_TOKENS=262144;
export const GROWTH_STOPS=Object.freeze([
 Object.freeze({tokens:256,label:'256'}),
 Object.freeze({tokens:768,label:'768'}),
 Object.freeze({tokens:1024,label:'1K'}),
 Object.freeze({tokens:4096,label:'4K'}),
 Object.freeze({tokens:16384,label:'16K'}),
 Object.freeze({tokens:65536,label:'64K'}),
 Object.freeze({tokens:262144,label:'262K'})
]);

export function sliderToTokens(sliderVal){
 const s=Math.min(1000,Math.max(0,Math.round(Number(sliderVal)||0)));
 if(s===158)return 768;
 return Math.min(GROWTH_MAX_TOKENS,Math.max(GROWTH_MIN_TOKENS,Math.round(GROWTH_MIN_TOKENS*(2**(s/100)))));
}

export function tokensToSlider(tokens){
 const clamped=Math.min(GROWTH_MAX_TOKENS,Math.max(GROWTH_MIN_TOKENS,Number(tokens)||GROWTH_MIN_TOKENS));
 if(clamped===768)return 158;
 return Math.round(100*Math.log2(clamped/GROWTH_MIN_TOKENS));
}

export function describeTokens(tokens){
 if(tokens<500)return '~'+Math.round(tokens*0.75)+' words · paragraph';
 if(tokens<900)return '~'+Math.round(tokens*0.75)+' words · 1 page';
 if(tokens<2500)return '~'+(tokens*0.75/1000).toFixed(1)+'k words · note';
 if(tokens<8000)return '~'+Math.round(tokens*0.75/1000)+'k words · article';
 if(tokens<32000)return '~'+Math.round(tokens*0.75/1000)+'k words · novella';
 if(tokens<110000)return '~'+Math.round(tokens*0.75/1000)+'k words · 1 book';
 return '~'+Math.round(tokens*0.75/1000)+'k words · '+Math.max(2,Math.round(tokens/65536))+' books';
}

export function stackMemoryBytes(tokens){
 const gdnLayer=QWEN_ARCH.gdn.stateBytes+QWEN_ARCH.gdn.convBytes;
 const attnLayer=tokens*QWEN_ARCH.attention.bytesPerToken;
 return {
  full:64*attnLayer,
  hybrid:48*gdnLayer+16*attnLayer,
  hybridGdn:48*gdnLayer,
  hybridKv:16*attnLayer,
  recurrent:64*gdnLayer,
  weights:MODEL_WEIGHTS_BYTES
 };
}

function setIsoCabinet(nodes,xLeft,yBottom,side,dxCap=7){
 const s=Math.max(3.5,side);
 const dx=Math.min(dxCap,Math.max(2,s*0.16));
 const dy=-dx*0.85;
 const x=xLeft,y=yBottom-s;
 nodes.front.setAttribute('x',x.toFixed(1));
 nodes.front.setAttribute('y',y.toFixed(1));
 nodes.front.setAttribute('width',s.toFixed(1));
 nodes.front.setAttribute('height',s.toFixed(1));
 nodes.top.setAttribute('points',`${x.toFixed(1)},${y.toFixed(1)} ${(x+dx).toFixed(1)},${(y+dy).toFixed(1)} ${(x+s+dx).toFixed(1)},${(y+dy).toFixed(1)} ${(x+s).toFixed(1)},${y.toFixed(1)}`);
 nodes.right.setAttribute('points',`${(x+s).toFixed(1)},${y.toFixed(1)} ${(x+s+dx).toFixed(1)},${(y+dy).toFixed(1)} ${(x+s+dx).toFixed(1)},${(y+s+dy).toFixed(1)} ${(x+s).toFixed(1)},${(y+s).toFixed(1)}`);
}

export function trajXToTokens(svgX){
 const clampedT=Math.min(1,Math.max(0,(svgX-62)/372));
 return Math.min(GROWTH_MAX_TOKENS,Math.max(GROWTH_MIN_TOKENS,Math.round(GROWTH_MIN_TOKENS*(2**(clampedT*10)))));
}

export function mountGrowthScene(trajSvg,volSvg){
 if(!trajSvg||!volSvg)return ()=>{};
 const ink=design.ink,mute=design.muted,accent=design.accent,line=design.line,grid=design.grid,hair=design.hair,faint=design.faint,paperCol=design.paper;
 const attnStroke=design['attention-line']||PALETTES.attention[1];
 const gdnStroke=design['recurrent-line']||PALETTES.gdn[1];
 const gdnText=design['recurrent-text']||PALETTES.gdn[2];
 const hybridStroke=PALETTES.hybrid[2];

 // Left panel: 10-octave log trajectory chart (256 .. 262,144 tokens; 64 MiB .. 64 GiB).
 const x0=62,x1=434,w=x1-x0,y0=12,y1=194,h=y1-y0,baseBytes=64*1024*1024,maxBytes=64*1024*1024*1024;
 const xOf=tok=>x0+(Math.log2(tok/GROWTH_MIN_TOKENS)/10)*w;
 const yOf=bytes=>y1-(Math.log2(Math.max(baseBytes,bytes)/baseBytes)/10)*h;

 const tNodes=[];
 for(const [oct,lbl] of [[0,'64M'],[2,'256M'],[4,'1G'],[6,'4G'],[8,'16G'],[10,'64G']]){
  const py=y1-(oct/10)*h;
  tNodes.push(
   svgEl('line',{x1:x0,y1:py.toFixed(1),x2:x1,y2:py.toFixed(1),stroke:oct===0?line:hair,'stroke-width':1}),
   svgEl('text',{x:52,y:(py+4).toFixed(1),'text-anchor':'end',class:'svg-tiny',fill:mute},lbl)
  );
 }
 for(const [tok,lbl,anchor,lx] of [[256,'256','middle',xOf(256)],[1024,'1K','middle',xOf(1024)],[4096,'4K','middle',xOf(4096)],[16384,'16K','middle',xOf(16384)],[65536,'64K','middle',xOf(65536)],[262144,'262K','end',438]]){
  const px=xOf(tok);
  tNodes.push(
   svgEl('line',{x1:px.toFixed(1),y1:y0,x2:px.toFixed(1),y2:y1,stroke:tok===256?line:hair,'stroke-width':1}),
   svgEl('text',{x:lx.toFixed(1),y:216,'text-anchor':anchor,class:'svg-tiny',fill:mute},lbl)
  );
 }
 tNodes.push(svgEl('text',{x:248,y:238,'text-anchor':'middle',class:'svg-tiny',fill:mute},'Context length (tokens · drag to scrub)'));

 const yWeights=yOf(MODEL_WEIGHTS_BYTES);
 tNodes.push(
  svgEl('line',{x1:x0,y1:yWeights.toFixed(1),x2:x1,y2:yWeights.toFixed(1),stroke:faint,'stroke-width':1,'stroke-dasharray':'4 3'}),
  svgEl('text',{x:68,y:(yWeights+15).toFixed(1),class:'svg-tiny',fill:mute},'27B weights (~50 GiB)')
 );

 const ptsFull=[],ptsHybrid=[],ptsRec=[];
 for(let i=0;i<=50;i++){
  const tok=GROWTH_MIN_TOKENS*(2**(10*i/50));
  const px=xOf(tok).toFixed(1),m=stackMemoryBytes(tok);
  ptsFull.push(`${px},${yOf(m.full).toFixed(1)}`);
  ptsHybrid.push(`${px},${yOf(m.hybrid).toFixed(1)}`);
  ptsRec.push(`${px},${yOf(m.recurrent).toFixed(1)}`);
 }
 const crossTok=(64*(QWEN_ARCH.gdn.stateBytes+QWEN_ARCH.gdn.convBytes))/(64*QWEN_ARCH.attention.bytesPerToken);
 const crossX=xOf(crossTok),crossY=yOf(stackMemoryBytes(crossTok).recurrent);
 tNodes.push(
  svgEl('polyline',{fill:'none',stroke:gdnStroke,'stroke-width':2,points:ptsRec.join(' ')}),
  svgEl('polyline',{fill:'none',stroke:hybridStroke,'stroke-width':2,'stroke-dasharray':'6 3',points:ptsHybrid.join(' ')}),
  svgEl('polyline',{fill:'none',stroke:attnStroke,'stroke-width':2.2,points:ptsFull.join(' ')}),
  svgEl('text',{x:268,y:72,'text-anchor':'end',class:'svg-micro',fill:accent},'64 A'),
  svgEl('text',{x:340,y:122,'text-anchor':'start',class:'svg-micro',fill:ink},'48G + 16A'),
  svgEl('text',{x:430,y:155,'text-anchor':'end',class:'svg-tiny',fill:gdnText},'64 G (196 MiB)'),
  svgEl('line',{x1:crossX.toFixed(1),y1:(crossY+3.5).toFixed(1),x2:crossX.toFixed(1),y2:180,stroke:ink,'stroke-width':0.9,'stroke-dasharray':'2 2'}),
  svgEl('circle',{cx:crossX.toFixed(1),cy:crossY.toFixed(1),r:3.5,fill:paperCol,stroke:ink,'stroke-width':1.3}),
  svgEl('text',{x:(crossX+6).toFixed(1),y:186,class:'svg-tiny',fill:mute},'~768 tok crossover')
 );

 const cursorLine=svgEl('line',{x1:x0,y1:y0,x2:x0,y2:y1,stroke:ink,'stroke-width':1,'stroke-dasharray':'3 3',opacity:0.5});
 const dotRec=svgEl('circle',{r:4.2,fill:PALETTES.gdn[0],stroke:ink,'stroke-width':1.3});
 const dotHybrid=svgEl('circle',{r:4.5,fill:PALETTES.hybrid[0],stroke:ink,'stroke-width':1.3});
 const dotFull=svgEl('circle',{r:4.8,fill:PALETTES.attention[0],stroke:ink,'stroke-width':1.4});
 tNodes.push(cursorLine,dotRec,dotHybrid,dotFull);
 trajSvg.replaceChildren(...tNodes);

 // Right panel: 3 area-true 3/4 extruded memory blocks (front-face square area proportional to GiB; box = 64 GiB).
 const vNodes=[];
 const cols=[8,150,292],boxSize=96,yTop=14,yBot=110;
 const wSide=boxSize*Math.sqrt(MODEL_WEIGHTS_BYTES/maxBytes);
 const blockRefs=[],pals=[PALETTES.attention,PALETTES.hybrid,PALETTES.gdn];

 const makeCabinet=(pal,strokeCol)=>{
  const g=svgEl('g');
  const front=svgEl('rect',{fill:pal[0],stroke:strokeCol,'stroke-width':1});
  const top=svgEl('polygon',{fill:pal[3],stroke:strokeCol,'stroke-width':1,'stroke-linejoin':'round'});
  const right=svgEl('polygon',{fill:pal[1],stroke:strokeCol,'stroke-width':1,'stroke-linejoin':'round'});
  g.append(top,right,front);
  return {g,front,top,right};
 };

 cols.forEach((xLeft,idx)=>{
  vNodes.push(svgEl('rect',{x:xLeft,y:yTop,width:boxSize,height:boxSize,fill:paperCol,stroke:line,'stroke-width':1}));
  for(let k=1;k<4;k++){
   const o=k*(boxSize/4);
   vNodes.push(
    svgEl('line',{x1:xLeft+o,y1:yTop,x2:xLeft+o,y2:yBot,stroke:hair,'stroke-width':1}),
    svgEl('line',{x1:xLeft,y1:yTop+o,x2:xLeft+boxSize,y2:yTop+o,stroke:hair,'stroke-width':1})
   );
  }
  vNodes.push(svgEl('rect',{x:xLeft,y:(yBot-wSide).toFixed(1),width:wSide.toFixed(1),height:wSide.toFixed(1),fill:'none',stroke:faint,'stroke-width':1,'stroke-dasharray':'3 3'}));
  if(idx===0){
   vNodes.push(svgEl('text',{x:xLeft+wSide-4,y:Math.round(yBot-wSide+14),'text-anchor':'end',class:'svg-tiny',fill:mute},'50G wts'));
  }
  const cab=makeCabinet(pals[idx],[accent,ink,gdnText][idx]);
  vNodes.push(cab.g);
  let hybridCore=null;
  if(idx===1){
   const coreSide=Math.max(3.5,boxSize*Math.sqrt((48*(QWEN_ARCH.gdn.stateBytes+QWEN_ARCH.gdn.convBytes))/maxBytes));
   hybridCore=svgEl('rect',{x:xLeft,y:(yBot-coreSide).toFixed(1),width:coreSide.toFixed(1),height:coreSide.toFixed(1),fill:PALETTES.gdn[1],stroke:ink,'stroke-width':0.8});
   vNodes.push(hybridCore);
  }
  blockRefs.push({xLeft,cab,hybridCore});
 });

 vNodes.push(svgEl('text',{x:8,y:134,class:'svg-tiny',fill:mute},'Each grid cell = 4 GiB'));
 volSvg.replaceChildren(...vNodes);

 return function updateGrowthScene(tokens){
  const mem=stackMemoryBytes(tokens);
  const cx=xOf(tokens).toFixed(1);
  cursorLine.setAttribute('x1',cx);
  cursorLine.setAttribute('x2',cx);
  dotRec.setAttribute('cx',cx);dotRec.setAttribute('cy',yOf(mem.recurrent).toFixed(1));
  dotHybrid.setAttribute('cx',cx);dotHybrid.setAttribute('cy',yOf(mem.hybrid).toFixed(1));
  dotFull.setAttribute('cx',cx);dotFull.setAttribute('cy',yOf(mem.full).toFixed(1));
  const vals=[mem.full,mem.hybrid,mem.recurrent];
  blockRefs.forEach((ref,idx)=>{
   setIsoCabinet(ref.cab,ref.xLeft,yBot,boxSize*Math.sqrt(vals[idx]/maxBytes));
  });
 };
}

// Responsive fig. 01 dual panes (full attention rack vs. fixed rewrite slab).
export const HERO_TOKENS=Object.freeze(['The','cat','sat','on','the','mat','.','Then','on','the','bed','.']);

export function mountHeroOption1(attnSvg,recSvg,countEl){
 if(!attnSvg||!recSvg)return ()=>{};
 const ink=design.ink,mute=design.muted,accent=design.accent,line=design.line,grid=design.grid,hair=design.hair,paperCol=design.paper,edge=design['control-edge']||line;
 const gdnText=design['recurrent-text']||PALETTES.gdn[2];
 const contentIdx=new Set([1,2,5,10]);
 const slabPal=[PALETTES.gdn[0],PALETTES.gdn[3],PALETTES.gdn[1],PALETTES.gdn[3]];
 const slabCells=[PALETTES.gdn[0],PALETTES.gdn[1],PALETTES.hybrid[0],paperCol];

 return function renderHero1(rawStep=11){
  const step=Math.min(HERO_TOKENS.length-1,Math.max(0,Math.round(rawStep)));
  if(countEl)countEl.textContent=step+(step===1?' card kept':' cards kept');

  // Left pane (`viewBox="0 0 436 196"`): Full attention growing card rack.
  const aNodes=[svgEl('line',{x1:4,y1:146,x2:430,y2:146,stroke:line,'stroke-width':1})];
  for(let i=0;i<11;i++){
   const sx=4+i*33.5;
   if(i<step){
    const isContent=contentIdx.has(i);
    const pal=isContent?[PALETTES.attention[3],PALETTES.attention[0],PALETTES.attention[1],PALETTES.attention[3]]:[paperCol,line,grid,paperCol];
    const g=svgEl('g');
    rackBox(g,sx,90,30,3,-3,54,pal,{stroke:isContent?accent:edge,strokeWidth:isContent?1.1:0.9,plain:true});
    g.append(
     svgEl('text',{x:sx+15,y:108,'text-anchor':'middle',class:'svg-tiny',fill:mute},String(i+1)),
     svgEl('text',{x:sx+15,y:129,'text-anchor':'middle',class:'svg-tiny',fill:ink},HERO_TOKENS[i])
    );
    aNodes.push(g);
    const x0=sx+15,x1=406,mx=(x0+x1)/2,cy=Math.max(10,74-(x1-x0)*0.17);
    aNodes.push(svgEl('path',{
     d:`M ${x0.toFixed(1)} 86 Q ${mx.toFixed(1)} ${cy.toFixed(1)} ${x1} 78`,
     fill:'none',
     stroke:isContent?accent:mute,
     'stroke-width':isContent?1.5:0.85,
     opacity:isContent?0.85:0.35
    }));
   } else {
    aNodes.push(svgEl('rect',{x:sx,y:138,width:30,height:6,fill:'none',stroke:hair,'stroke-width':1,'stroke-dasharray':'2 2'}));
   }
  }
  const nowLeft=svgEl('g');
  rackBox(nowLeft,382,84,48,4,-4,60,[paperCol,line,grid,paperCol],{stroke:accent,strokeWidth:1.6,plain:true});
  nowLeft.append(
   svgEl('text',{x:406,y:103,'text-anchor':'middle',class:'svg-tiny',fill:accent},'NOW'),
   svgEl('text',{x:406,y:125,'text-anchor':'middle',class:'svg-label',fill:ink},HERO_TOKENS[step])
  );
  aNodes.push(nowLeft);
  const leftStatus=step>=11?'Both mat (card 6) and bed (card 11) stay on the table.':step>=6?'cat (card 2) and mat (card 6) stay filed in the rack.':'Each piece read so far stays filed as its own card.';
  aNodes.push(svgEl('text',{x:4,y:182,class:'svg-micro',fill:mute},leftStatus));
  attnSvg.replaceChildren(...aNodes);

  // Right pane (`viewBox="0 0 436 196"`): Fixed recurrent state slab.
  const rNodes=[];
  const recent=[step-3,step-2,step-1].filter(idx=>idx>=0);
  const ghostOps=[0.35,0.58,0.82];
  recent.forEach((tokIdx,pos)=>{
   const slot=3-recent.length+pos,gx=4+slot*44,op=ghostOps[pos+(3-recent.length)];
   const gg=svgEl('g',{opacity:op});
   gg.append(
    svgEl('rect',{x:gx,y:96,width:38,height:28,fill:paperCol,stroke:edge,'stroke-width':1,'stroke-dasharray':'3 2'}),
    svgEl('text',{x:gx+19,y:114,'text-anchor':'middle',class:'svg-tiny',fill:mute},HERO_TOKENS[tokIdx])
   );
   rNodes.push(gg);
  });
  rNodes.push(svgEl('text',{x:68,y:142,'text-anchor':'middle',class:'svg-tiny',fill:mute},step>0?'read & discarded':'no history yet'));
  const inArrow=svgEl('g');rightArrow(inArrow,140,110,162,110,mute);rNodes.push(inArrow);

  const slabG=svgEl('g');
  rackBox(slabG,168,40,182,8,-6,108,slabPal,{stroke:gdnText,strokeWidth:1.3,plain:true});
  slabG.append(svgEl('text',{x:180,y:60,class:'svg-tiny',fill:gdnText},'FIXED STATE S'));
  for(let r=0;r<2;r++){
   for(let c=0;c<10;c++){
    const fillCol=slabCells[(step*3+c*5+r*7)%slabCells.length];
    slabG.append(svgEl('rect',{x:180+c*14,y:68+r*9,width:11.5,height:6.5,fill:fillCol,stroke:PALETTES.gdn[2],'stroke-width':0.4}));
   }
  }
  const whoVal=step>=2?'cat':'—',whereVal=step>=11?'bed':step>=6?'mat':'—';
  slabG.append(
   svgEl('text',{x:180,y:108,class:'svg-micro',fill:mute},'who:'),
   svgEl('text',{x:236,y:108,class:'svg-label',fill:ink},whoVal),
   svgEl('text',{x:180,y:132,class:'svg-micro',fill:mute},'where:'),
   svgEl('text',{x:236,y:132,class:'svg-label',fill:ink},whereVal)
  );
  if(step>=11){
   slabG.append(
    svgEl('rect',{x:268,y:118,width:72,height:19,rx:2,fill:paperCol,stroke:accent,'stroke-width':0.9}),
    svgEl('text',{x:304,y:131.5,'text-anchor':'middle',class:'svg-tiny',fill:accent},'mat lost')
   );
  }
  rNodes.push(slabG);

  const outArrow=svgEl('g');rightArrow(outArrow,360,110,380,110,gdnText);rNodes.push(outArrow);
  const nowRight=svgEl('g');
  rackBox(nowRight,384,84,46,4,-4,60,[paperCol,line,grid,paperCol],{stroke:gdnText,strokeWidth:1.5,plain:true});
  nowRight.append(
   svgEl('text',{x:407,y:103,'text-anchor':'middle',class:'svg-tiny',fill:gdnText},'NOW'),
   svgEl('text',{x:407,y:125,'text-anchor':'middle',class:'svg-label',fill:ink},HERO_TOKENS[step])
  );
  rNodes.push(nowRight);
  const rightStatus=step>=11?'bed overwrites mat in place: first place is lost.':step>=6?'State holds cat and mat inside one fixed block.':'Each piece updates the fixed block and leaves no card.';
  rNodes.push(svgEl('text',{x:4,y:182,class:'svg-micro',fill:mute},rightStatus));
  recSvg.replaceChildren(...rNodes);
 };
}

export function evaluateToyRecall(history,state,question='first'){
 let curWho=null,curWhoIdx=null;
 const pairs=[];
 history.forEach((ev,idx)=>{
  if(ev.key==='who'){curWho=ev.value;curWhoIdx=idx;}
  else if(ev.key==='where'&&curWho){pairs.push({whoIdx:curWhoIdx,who:curWho,whereIdx:idx,where:ev.value});}
 });

 if(question==='last'){
  const catPairs=pairs.filter(p=>p.who==='cat'),hit=catPairs[catPairs.length-1];
  if(!hit)return {outcome:'empty',recordAnswer:'not said yet',summaryAnswer:'not said yet',matchedCards:history.length>=1?[0]:[],lostSteps:[],recordNote:'Waiting for the cat’s first place.',summaryNote:'Slots populate as updates arrive.'};
  const matchedCards=[hit.whoIdx,hit.whereIdx],rec=`the ${hit.where} (cards ${hit.whoIdx+1} & ${hit.whereIdx+1})`,rNote=`Record reads the latest cat pair (#${hit.whoIdx+1}, #${hit.whereIdx+1}).`;
  if(state.who==='cat'&&state.where===hit.where)return {outcome:'both',recordAnswer:rec,summaryAnswer:`the ${state.where} (matches)`,matchedCards,lostSteps:[],recordNote:rNote,summaryNote:'Latest cat place sits in the active slots.'};
  const sAns=state.who!=='cat'?'king holds the slots':'the throne · before step 6';
  return {outcome:'lost',recordAnswer:rec,summaryAnswer:sAns,matchedCards,lostSteps:state.who!=='cat'?[1,2]:[2],recordNote:rNote,summaryNote:'Intervening king updates displaced cat/mat.'};
 }

 if(question==='king'){
  const hit=pairs.find(p=>p.who==='king');
  if(!hit)return {outcome:'empty',recordAnswer:'not said yet',summaryAnswer:'not said yet',matchedCards:history.length===3?[2]:[],lostSteps:[],recordNote:'King enters the story at steps 3 and 4.',summaryNote:'King has not taken a seat yet.'};
  const matchedCards=[2,3],rec='the throne (cards 3 & 4)',rNote='Record keeps cards #3 (king) and #4 (throne) intact.';
  if(state.who==='king'&&state.where==='throne')return {outcome:'both',recordAnswer:rec,summaryAnswer:'the throne (matches)',matchedCards,lostSteps:[],recordNote:rNote,summaryNote:'At step 4, king and throne occupy the slots.'};
  const sAns=history.length===5?'lost · cat overwrote king':'the bed · king overwritten';
  return {outcome:'lost',recordAnswer:rec,summaryAnswer:sAns,matchedCards,lostSteps:history.length===5?[3]:[3,4],recordNote:rNote,summaryNote:'Returning to cat evicted king and throne.'};
 }

 const hit=pairs.find(p=>p.who==='cat');
 if(!hit)return {outcome:'empty',recordAnswer:'not said yet',summaryAnswer:'not said yet',matchedCards:history.length>=1?[0]:[],lostSteps:[],recordNote:'Waiting for the first (who, where) pair.',summaryNote:'Slots populate as updates arrive.'};
 const matchedCards=[hit.whoIdx,hit.whereIdx],rec=`the ${hit.where} (cards 1 & 2)`,rNote='Record pairs card #1 (cat) with card #2 (mat).';
 if(state.who==='cat'&&state.where===hit.where)return {outcome:'both',recordAnswer:rec,summaryAnswer:`the ${state.where} (matches)`,matchedCards,lostSteps:[],recordNote:rNote,summaryNote:'Nothing has overwritten mat yet.'};
 if(state.who!=='cat')return {outcome:'lost',recordAnswer:rec,summaryAnswer:state.where==='throne'?'lost · king overwrote cat':'who overwritten by king',matchedCards,lostSteps:[1,2],recordNote:rNote,summaryNote:'Step 3 overwrote who with king.'};
 return {outcome:'lost',recordAnswer:rec,summaryAnswer:`the ${state.where} · mat overwritten`,matchedCards,lostSteps:[2],recordNote:rNote,summaryNote:'Card #2 (mat) was overwritten inside slot where.'};
}

export function mountToyScene(recSvg,sumSvg,countEl,allEvents,slots=['who','where']){
 if(!recSvg||!sumSvg)return ()=>{};
 const ink=design.ink,mute=design.muted,accent=design.accent,line=design.line,hair=design.hair,paperCol=design.paper,edge=design['control-edge']||line;
 const gdnText=design['recurrent-text']||PALETTES.gdn[2];

 return function renderToyScene({step,history,evalResult}){
  if(countEl)countEl.textContent=`${step} of ${allEvents.length} cards kept`;

  // Left pane (`viewBox="0 0 424 176"`): Full record 3x2 cards.
  const rNodes=[];
  for(let row=0;row<3;row++){
   const cy=10+row*56,a=row*2,b=row*2+1;
   const pairActive=evalResult.matchedCards.includes(a)&&evalResult.matchedCards.includes(b);
   if(pairActive){
    rNodes.push(
     svgEl('rect',{x:2,y:cy-5,width:416,height:50,rx:2,fill:'none',stroke:accent,'stroke-width':1.2}),
     svgEl('line',{x1:197,y1:cy+20,x2:223,y2:cy+20,stroke:accent,'stroke-width':1.4})
    );
   } else if(step>b){
    rNodes.push(svgEl('line',{x1:197,y1:cy+20,x2:223,y2:cy+20,stroke:line,'stroke-width':1}));
   }
  }
  for(let idx=0;idx<allEvents.length;idx++){
   const row=Math.floor(idx/2),col=idx%2,ev=allEvents[idx];
   const cx=col===0?8:224,cy=10+row*56;
   if(idx<step){
    const isMatched=evalResult.matchedCards.includes(idx);
    const pal=isMatched?[PALETTES.attention[0],PALETTES.attention[3],PALETTES.attention[1],PALETTES.attention[3]]:[paperCol,paperCol,line,paperCol];
    const cardG=svgEl('g');
    rackBox(cardG,cx,cy,188,5,-4,40,pal,{stroke:isMatched?accent:edge,strokeWidth:isMatched?1.4:1,plain:true});
    cardG.append(
     svgEl('rect',{x:cx+7,y:cy+8,width:6,height:24,fill:COLORS[ev.value]}),
     svgEl('text',{x:cx+19,y:cy+25,class:'svg-tiny',fill:mute},`#${idx+1}`),
     svgEl('text',{x:cx+38,y:cy+25,class:'svg-micro',fill:mute},ev.key)
    );
    rightArrow(cardG,cx+80,cy+21,cx+98,cy+21,isMatched?accent:mute);
    const valNode=svgEl('text',{x:cx+106,y:cy+25,class:'svg-label',fill:ink},ev.value);
    if(isMatched)valNode.setAttribute('font-weight','700');
    cardG.append(valNode);
    rNodes.push(cardG);
   } else {
    rNodes.push(
     svgEl('rect',{x:cx,y:cy,width:188,height:40,fill:'none',stroke:hair,'stroke-width':1,'stroke-dasharray':'3 3'}),
     svgEl('text',{x:cx+94,y:cy+25,'text-anchor':'middle',class:'svg-tiny',fill:mute},`#${idx+1} unread`)
    );
   }
  }
  recSvg.replaceChildren(...rNodes);

  // Right pane (`viewBox="0 0 424 176"`): Fixed two-slot trays & overwritten ghosts.
  const sNodes=[];
  slots.forEach((slotKey,sIdx)=>{
   const tx=sIdx===0?6:224,ty=12;
   const writes=history.map((ev,idx)=>({...ev,stepNum:idx+1})).filter(w=>w.key===slotKey);
   const activeWrite=writes[writes.length-1]??null;
   const overwrittenWrites=writes.slice(0,-1);
   const trayG=svgEl('g');
   rackBox(trayG,tx,ty,188,7,-6,84,[PALETTES.gdn[0],PALETTES.gdn[3],PALETTES.gdn[1],PALETTES.gdn[3]],{stroke:gdnText,strokeWidth:1.3,plain:true});
   trayG.append(
    svgEl('text',{x:tx+12,y:32,class:'svg-tiny',fill:gdnText},`SLOT: ${slotKey.toUpperCase()}`),
    svgEl('text',{x:tx+176,y:32,'text-anchor':'end',class:'svg-tiny',fill:mute},writes.length?`write #${writes.length}`:'empty')
   );
   if(activeWrite){
    trayG.append(
     svgEl('rect',{x:tx+12,y:42,width:164,height:38,fill:paperCol,stroke:gdnText,'stroke-width':1}),
     svgEl('rect',{x:tx+18,y:49,width:7,height:24,fill:COLORS[activeWrite.value]}),
     svgEl('text',{x:tx+33,y:66,class:'svg-badge',fill:ink},activeWrite.value),
     svgEl('text',{x:tx+168,y:66,'text-anchor':'end',class:'svg-tiny',fill:mute},`step ${activeWrite.stepNum}`)
    );
   } else {
    trayG.append(
     svgEl('rect',{x:tx+12,y:42,width:164,height:38,fill:'none',stroke:line,'stroke-width':1,'stroke-dasharray':'3 2'}),
     svgEl('text',{x:tx+94,y:66,'text-anchor':'middle',class:'svg-tiny',fill:mute},'empty')
    );
   }
   overwrittenWrites.forEach((old,rIdx)=>{
    const ry=110+rIdx*26,isLostTarget=evalResult.lostSteps.includes(old.stepNum);
    trayG.append(
     svgEl('rect',{x:tx+12,y:ry,width:164,height:20,rx:2,fill:isLostTarget?paperCol:'none',stroke:isLostTarget?accent:line,'stroke-width':isLostTarget?1.1:0.9,'stroke-dasharray':isLostTarget?undefined:'3 2'}),
     svgEl('rect',{x:tx+17,y:ry+6,width:5,height:8,fill:COLORS[old.value],opacity:0.75}),
     svgEl('text',{x:tx+27,y:ry+14,class:'svg-tiny',fill:isLostTarget?ink:mute},`#${old.stepNum} ${old.value}`),
     svgEl('text',{x:tx+170,y:ry+14,'text-anchor':'end',class:'svg-tiny',fill:isLostTarget?accent:mute},'overwritten')
    );
   });
   sNodes.push(trayG);
  });
  sumSvg.replaceChildren(...sNodes);
 };
}
