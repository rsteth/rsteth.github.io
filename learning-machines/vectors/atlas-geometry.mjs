/** Figure 05: 3/4 turntable around z; the browser only draws verified offline outputs. */
const ELEV = 0.42;
const CE = Math.cos(ELEV);
const SE = Math.sin(ELEV);
const SPIN_SPEED = 0.22;
const DEPTH_STEP_MS = 1250;
const shape = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const getResponse = async (url,signal) => {
  const result = await fetch(url, {signal});
  if(!result.ok) throw new Error('Asset not available: '+result.status);
  return result;
};
const sibling = (name,url) => {
  if(!/^[\w.-]+$/.test(name) || !name.match(/\.(?:f32|u16)$/)) throw new Error('Unexpected geometry filename');
  return new URL(name,url);
};
async function verifyDigest(bytes,expected) {
  if(!/^[a-f\d]{64}$/i.test(expected ?? '')) throw new Error('Missing asset checksum');
  if(!globalThis.crypto?.subtle) return;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = [...hash].map(v => v.toString(16).padStart(2,'0')).join('');
  if(hex !== expected.toLowerCase()) throw new Error('Geometry checksum mismatch');
}
export async function readAtlasGeometry(url,signal) {
  const meta = await (await getResponse(url,signal)).json();
  if(meta.verification?.status !== 'verified') return {meta};
  const n = meta.programIds?.length;
  if(meta.schemaVersion !== 1 || n !== 280 || meta.programIds.some(x=>!Number.isSafeInteger(Number(x))) ||
      new Set(meta.programIds.map(Number)).size !== n || meta.layers?.length !== 28 ||
      !shape(meta.spaces,['S','T','Q']) || !shape(meta.coords?.shape,[28,3,n,3]) ||
      !shape(meta.neighbors?.shape,[28,3,n,10]) || meta.coords.dtype !== '<f4' ||
      meta.neighbors.dtype !== '<u2' || !(Number.isFinite(meta.frameRadius) && meta.frameRadius > 0)) {
    throw new Error('Unexpected geometry metadata');
  }
  const [xyzBytes, nnBytes] = await Promise.all([meta.coords,meta.neighbors].map(async (info) => {
    const bytes = await (await getResponse(sibling(info.file,url),signal)).arrayBuffer();
    await verifyDigest(bytes,info.sha256);
    return bytes;
  }));
  if(xyzBytes.byteLength!==28*3*n*3*4 || nnBytes.byteLength!==28*3*n*10*2) throw new Error('Truncated geometry file');
  const endianTest = new Uint16Array([1]);
  const little = new Uint8Array(endianTest.buffer)[0] === 1;
  const xyz = little ? new Float32Array(xyzBytes) : Float32Array.from({length:xyzBytes.byteLength/4},(_,i)=>new DataView(xyzBytes).getFloat32(4*i,true));
  const nn = little ? new Uint16Array(nnBytes) : Uint16Array.from({length:nnBytes.byteLength/2},(_,i)=>new DataView(nnBytes).getUint16(2*i,true));
  if(!xyz.every(Number.isFinite)) throw new Error('Unusable point coordinates');
  for(let cursor=0;cursor<nn.length;cursor+=10) {
    const list = nn.subarray(cursor,cursor+10);
    if(list.includes((cursor/10)%n) || list.some(v=>v>=n) || new Set(list).size !== 10) throw new Error('Unusable nearest-neighbor table');
  }
  return {meta,xyz,nn};
}

export function initAtlasGeometry({root=document.querySelector('#atlas-geometry'), url=new URL('./geometry.json',import.meta.url)}={}) {
  if(!root) return ()=>{};
  const q = key => root.querySelector('[data-ag="'+key+'"]');
  const status = root.querySelector('.ag-status');
  const ready = root.querySelector('.ag-ready');
  const panes = root.querySelector('.ag-panes');
  const canvas = [...root.querySelectorAll('canvas')];
  const clicks = canvas.map(()=>[]);
  const controller = new AbortController();
  const opts = {signal:controller.signal};
  const on = (node,event,fn) => node?.addEventListener(event,fn,opts);
  const setSlot = (key,val) => {
    for(const el of root.querySelectorAll('[data-slot="'+key+'"]')) {
      (el.querySelector('strong,em') || el).textContent = val;
    }
  };
  const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
  let visible=false, queued=0, spinFrame=0, lastTs=0, depthWait=0, spinning=!motionQuery.matches, cycling=!motionQuery.matches, dragging=false, loading=false, data=null, depth=19, index=0, yaw=-0.58;
  const n = () => data.meta.programIds.length;
  const idx = (space,i) => (depth*3+space)*n()+i;
  const list = space => [...data.nn.subarray(idx(space,index)*10, idx(space,index)*10+10)];
  const overlap = (a,b) => a.filter(i=>b.includes(i)).length;
  const rec = () => data.meta.layers[depth];
  function queuePaint() {
    if(visible && data && !queued) queued=requestAnimationFrame(paint);
  }
  function stopSpin() {
    if(spinFrame){cancelAnimationFrame(spinFrame);spinFrame=0;}
    lastTs=0;
    depthWait=0;
  }
  function stopCycling() {
    cycling=false;
    depthWait=0;
    syncSpin();
  }
  function stepSpin(ts) {
    spinFrame=0;
    if(!visible || !data || (!spinning && !cycling)){lastTs=0;depthWait=0;return;}
    if(!dragging && lastTs>0){
      const dt=Math.min(ts-lastTs,100);
      let dirty=false;
      if(spinning){yaw+=SPIN_SPEED*(dt/1000);dirty=true;}
      if(cycling){
        depthWait+=dt;
        if(depthWait>=DEPTH_STEP_MS){
          depthWait%=DEPTH_STEP_MS;
          depth=(depth+1)%data.meta.layers.length;
          q('depth').value=String(depth);
          showEvidence();
          dirty=true;
        }
      }
      if(dirty) paint();
    }
    lastTs=ts;
    spinFrame=requestAnimationFrame(stepSpin);
  }
  function syncSpin() {
    if(visible && data && (spinning || cycling)){
      if(!spinFrame) spinFrame=requestAnimationFrame(stepSpin);
    } else {
      stopSpin();
    }
  }
  function choose(i) {
    if(!data || !Number.isInteger(i) || i<0 || i>=n()) return;
    index=i;
    showEvidence(); queuePaint();
  }
  const decks=[...root.querySelectorAll('.ag-deck')];
  function openSheets(sender) {
    const ns='http://www.w3.org/2000/svg';
    const node=(kind,attrs,value)=>{
      const e=document.createElementNS(ns,kind);
      for(const [key,val] of Object.entries(attrs))e.setAttribute(key,val);
      if(value!==undefined)e.textContent=value;
      return e;
    };
    decks.forEach((deck,space)=>{
      const count=space===0?32:28, chosen=space===0?sender:depth;
      if(deck.dataset.chosen===String(chosen)) return;
      deck.dataset.chosen=chosen;
      const x=4, y=i=>58-i*1.52;
      const sheet=(i,selected=false)=>{
        const u=y(i);
        return node('polygon',{points:[x,u,x+28,u,x+40,u-6,x+12,u-6].join(' '),
          class:selected?'ag-selected-sheet':''});
      };
      const selectedY=y(chosen);
      deck.replaceChildren(...Array.from({length:count},(_,i)=>sheet(i)),sheet(chosen,true),
        node('path',{d:'M 42 '+(selectedY-3)+' H 50',class:'ag-unfold'}),
        node('text',{x:54,y:28,class:'ag-deck-kind'},space===0?'state':'layer'),
        node('text',{x:54,y:44,class:'ag-deck-num'},chosen+' / '+(count-1)));
    });
  }
  function showEvidence() {
    const a=list(0),t=list(1),b=list(2);
    const sender=Number(rec().senderIndex);
    openSheets(sender);
    const arrow=document.createElementNS('http://www.w3.org/2000/svg','svg');
    arrow.setAttribute('class','arrow arrow-e');
    arrow.setAttribute('viewBox','0 0 24 11');
    arrow.setAttribute('aria-label','to');
    arrow.setAttribute('role','img');
    const arrowPath=document.createElementNS('http://www.w3.org/2000/svg','path');
    arrowPath.setAttribute('d','M0 5.5h22.8M18 1l4.8 4.5L18 10');
    arrow.append(arrowPath);
    q('depth-label').replaceChildren('SmolLM2 state '+sender+' / 31'+(sender===0?' (input)':'')+' ',arrow,' Qwen layer '+depth+' / 27');
    const ov=rec().overlap ?? {}, base=rec().baseline?.translationNative;
    const chance=Number.isFinite(base)?base:base?.mean;
    setSlot('qwen', Number.isFinite(ov.translationNative)?ov.translationNative.toFixed(1):'?');
    setSlot('smollm2', Number.isFinite(ov.senderTranslation)?ov.senderTranslation.toFixed(1):'?');
    setSlot('chance', Number.isFinite(chance)?chance.toFixed(1):'0.4');
    q('picked').textContent='Highlighted point: shares '+overlap(t,b)+' of 10 nearest neighbours with native Qwen, and '+overlap(a,t)+' of 10 with SmolLM2.';
  }
  function paint() {
    queued=0;
    const styles=getComputedStyle(root);
    const col = (name,fallback) => styles.getPropertyValue(name).trim() || fallback;
    const ink=col('--ink','#302e28'), mute=col('--muted','#6b695f'), line=col('--line','#d5d1c6'),
          grid=col('--grid','#ddd8cb'), faint=col('--faint','#b9b2a3'), accent=col('--accent','#9c523d'),
          paper=col('--paper','#f6f3eb');
    const mono=styles.getPropertyValue('--font-mono').trim() || 'monospace';
    const ratio=Math.min(window.devicePixelRatio||1,2);
    const cy=Math.cos(yaw), sy=Math.sin(yaw);
    const R=data.meta.frameRadius, axisR=0.94*R;
    for(let s=0;s<canvas.length;s++) {
      const el=canvas[s],w=el.clientWidth,h=el.clientHeight; if(!(w>0 && h>0)) continue;
      const size=[Math.round(w*ratio),Math.round(h*ratio)];
      if(el.width!==size[0] || el.height!==size[1]) [el.width,el.height]=size;
      const ctx=el.getContext('2d'); if(!ctx) continue;
      ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
      const cx0=w/2, cy0=h*0.52, scale=0.43*Math.min(w,h)/R;
      const proj=(x,y,z)=>{
        const rx=x*cy-y*sy, ry=x*sy+y*cy;
        return [cx0+rx*scale, cy0-(z*CE-ry*SE)*scale, ry*CE+z*SE];
      };
      // 1. Negative axis halves (dashed)
      const o=proj(0,0,0);
      ctx.strokeStyle=line; ctx.lineWidth=1; ctx.globalAlpha=0.55; ctx.setLineDash([2,3]);
      ctx.beginPath();
      for(const [ax,ay,az] of [[-axisR,0,0],[0,-axisR,0],[0,0,-axisR*0.85]]){
        const p=proj(ax,ay,az); ctx.moveTo(o[0],o[1]); ctx.lineTo(p[0],p[1]);
      }
      ctx.stroke(); ctx.setLineDash([]);
      // 3. Positive axis halves with arrowheads and labels (z always straight up)
      const posAxes=[[axisR,0,0,1.07*axisR,0,0,'x'],[0,axisR,0,0,1.07*axisR,0,'y'],[0,0,axisR,0,0,1.06*axisR,'z']];
      ctx.strokeStyle=faint; ctx.fillStyle=faint; ctx.lineWidth=1.15; ctx.globalAlpha=0.9;
      for(const [ax,ay,az] of posAxes){
        const tip=proj(ax,ay,az);
        ctx.beginPath(); ctx.moveTo(o[0],o[1]); ctx.lineTo(tip[0],tip[1]); ctx.stroke();
        const dx=tip[0]-o[0], dy=tip[1]-o[1], len=Math.hypot(dx,dy);
        if(len>4){
          const ux=dx/len, uy=dy/len;
          ctx.beginPath();
          ctx.moveTo(tip[0],tip[1]);
          ctx.lineTo(tip[0]-4.2*ux-2.1*uy,tip[1]-4.2*uy+2.1*ux);
          ctx.lineTo(tip[0]-4.2*ux+2.1*uy,tip[1]-4.2*uy-2.1*ux);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.font='10px '+mono; ctx.fillStyle=mute; ctx.textAlign='center'; ctx.textBaseline='middle';
      for(const [,,,lx,ly,lz,label] of posAxes){
        const lp=proj(lx,ly,lz); ctx.fillText(label,lp[0],lp[1]);
      }
      ctx.globalAlpha=1;
      // 4. Projected points
      const pts=[];
      for(let i=0;i<n();i++) {
        const off=3*idx(s,i);
        const [x,y,z]=data.xyz.subarray(off,off+3);
        const p=proj(x,y,z);
        pts.push([p[0],p[1],p[2],i]);
      }
      const dot=(a,r,fill,stroke=null)=>{
        ctx.beginPath();ctx.arc(a[0],a[1],r,0,2*Math.PI);
        ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}
      };
      const selected=pts[index], neighbors=list(s), local=new Set(neighbors);
      ctx.strokeStyle=accent;ctx.globalAlpha=.56;ctx.lineWidth=1;ctx.beginPath();
      for(const j of neighbors){ctx.moveTo(selected[0],selected[1]);ctx.lineTo(pts[j][0],pts[j][1])}
      ctx.stroke();ctx.globalAlpha=1;
      for(const pt of [...pts].sort((a,b)=>a[2]-b[2])) {
        const i=pt[3];if(i===index || local.has(i)) continue;
        ctx.globalAlpha=.36;dot(pt,2.2,mute);
      }
      ctx.globalAlpha=1;ctx.lineWidth=1.3;
      for(const j of neighbors) dot(pts[j],3.8,paper,accent);
      ctx.lineWidth=2;dot(selected,6.4,paper,accent);dot(selected,2.6,ink);
      clicks[s]=pts;
    }
  }
  on(q('depth'),'pointerdown',stopCycling);
  on(q('depth'),'keydown',stopCycling);
  on(q('depth'),'input',()=>{stopCycling();depth=Number(q('depth').value);showEvidence();queuePaint();});
  on(q('space'),'change',()=>{panes.dataset.active=q('space').value;queuePaint();});
  canvas.forEach((el,s)=>{
    let drag=null;
    on(el,'pointerdown',e=>{
      const rect=el.getBoundingClientRect();
      const dir=(e.clientY-rect.top>=el.clientHeight*0.52)?-1:1;
      dragging=true;drag={initialX:e.clientX,initialY:e.clientY,x:e.clientX,dir,moved:false};
      el.setPointerCapture?.(e.pointerId);
    });
    on(el,'pointermove',e=>{
      if(!drag) return;
      if(!drag.moved && Math.hypot(e.clientX-drag.initialX,e.clientY-drag.initialY)<4) return;
      if(!drag.moved){drag.moved=true;spinning=false;stopCycling();stopSpin();}
      const dx=e.clientX-drag.x; drag.x=e.clientX; yaw+=drag.dir*dx*.012; queuePaint();
    });
    const endDrag=()=>{dragging=false;drag=null;};
    on(el,'pointerup',e=>{
      if(drag && !drag.moved) {
        const rect=el.getBoundingClientRect();let nearest=null,d=16;
        for(const pt of clicks[s]) {
          const dist=Math.hypot(pt[0]-e.clientX+rect.left,pt[1]-e.clientY+rect.top);
          if(dist<d){d=dist;nearest=pt}
        }
        if(nearest){stopCycling();choose(nearest[3]);}
      }
      endDrag();
    });
    on(el,'pointercancel',endDrag);
  });
  async function load() {
    if(loading) return;loading=true;
    status.textContent='Checking the recorded geometry…';
    try{
      const found=await readAtlasGeometry(url,controller.signal);
      if(found.meta.verification?.status!=='verified') {
        status.textContent='Geometry pending: the local capture has not passed its score checks.';
        return;
      }
      data=found;
      panes.dataset.active='0'; ready.hidden=false; status.hidden=true;
      choose(0); syncSpin();
    }catch(e){
      if(controller.signal.aborted) return;
      status.textContent='Geometry pending: a verified capture is not available in this preview.';
    }
  }
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{
    visible=e.isIntersecting;
    if(visible){load();queuePaint();}
    syncSpin();
  },{rootMargin:'320px'}):null;
  if(io)io.observe(root);else{visible=true;load();syncSpin();}
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(queuePaint):null;
  canvas.forEach(el=>resize?.observe(el));
  const theme=new MutationObserver(queuePaint);
  theme.observe(document.documentElement,{attributes:true});
  on(matchMedia('(prefers-color-scheme: dark)'),'change',queuePaint);
  on(motionQuery,'change',()=>{
    if(motionQuery.matches){spinning=false;stopCycling();stopSpin();}
  });
  return ()=>{controller.abort();io?.disconnect();resize?.disconnect();theme.disconnect();stopSpin();if(queued)cancelAnimationFrame(queued);};
}

export function initGeometry(root){return initAtlasGeometry({root});}
