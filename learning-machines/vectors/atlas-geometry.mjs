/** Figure 05: shared orthographic camera; the browser only draws verified offline outputs. */
const names = ['SmolLM2', 'Anji', 'Native Qwen'];
const bandTitles = {all:'All',lower:'Lower',middle:'Middle',upper:'Upper',low:'Lower',mid:'Middle',high:'Upper',
  stdlib2000_kv:'All',kv_low:'Lower',kv_mid:'Middle',kv_high:'Upper'};
const bandKeys = {all:'stdlib2000_kv',lower:'kv_low',middle:'kv_mid',upper:'kv_high',low:'kv_low',mid:'kv_mid',high:'kv_high'};
const limits = {All:[0,27],Lower:[0,8],Middle:[9,18],Upper:[19,27]};
const freshView = () => ({yaw:-0.27,pitch:0.24,zoom:1,flat:false});
const percent = value => Number.isFinite(value) ? (100*value).toFixed(1)+'%' : 'not available';
const decimal = value => Number.isFinite(value) ? value.toFixed(2) : 'not available';
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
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
  if(!globalThis.crypto?.subtle) return; // Integrity was already checked at build time.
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

export function initAtlasGeometry({root=document.querySelector('#atlas-geometry'),bus=new EventTarget(),
  url=new URL('./geometry.json',import.meta.url),getBands, rankingHref='#atlas-bands'}={}) {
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
  let visible=false, queued=0, loading=false, data=null, depth=19, index=0, view=freshView();
  let selection={id:null,band:'all',shuffled:false}, bandData=null;
  const programTasks=new Map();
  const n = () => data.meta.programIds.length;
  const idx = (space,i) => (depth*3+space)*n()+i;
  const list = space => [...data.nn.subarray(idx(space,index)*10, idx(space,index)*10+10)];
  const programId = i => Number(data.meta.programIds[i]);
  const overlap = (a,b) => a.filter(i=>b.includes(i)).length;
  const rec = () => data.meta.layers[depth];
  const colorMode=()=>q('color').value;
  const rank = id => {
    const row=programTasks.get(Number(id));
    const values=row?.ranks?.[bandKeys[selection.band] ?? selection.band] ?? row?.ranks?.[selection.band];
    return values?.[selection.shuffled ? 1 : 0];
  };
  function queuePaint() {
    if(visible && data && !queued) queued=requestAnimationFrame(paint);
  }
  function choose(i,announce=true) {
    if(!data || !Number.isInteger(i) || i<0 || i>=n()) return;
    index=i; selection={...selection,id:programId(index)};
    q('program').value=String(selection.id);
    showEvidence(); queuePaint();
    if(announce) bus.dispatchEvent(new CustomEvent('atlas-selection',{detail:{...selection}}));
  }
  function onSelection(e) {
    if(!e.detail || !Number.isSafeInteger(Number(e.detail.id)) || e.detail.id == null) return;
    selection={id:Number(e.detail.id),band:e.detail.band ?? selection.band,shuffled:e.detail.shuffled ?? selection.shuffled};
    if(!data) return;
    const next=data.meta.programIds.findIndex(id=>Number(id)===selection.id);
    if(next!==-1) choose(next,false);
  }
  on(bus,'atlas-selection',onSelection);
  function move(action) {
    if(action==='reset') view=freshView();
    if(action==='in') view.zoom=clamp(view.zoom*1.12,.7,3);
    if(action==='out') view.zoom=clamp(view.zoom/1.12,.7,3);
    if(action==='flat') view.flat=!view.flat;
    if(['right','left','up','down'].includes(action)) view.flat=false;
    if(action==='left') view.yaw-=.18;
    if(action==='right') view.yaw+=.18;
    if(action==='up') view.pitch=clamp(view.pitch-.16,-1.5,1.5);
    if(action==='down') view.pitch=clamp(view.pitch+.16,-1.5,1.5);
    q('flat').setAttribute('aria-pressed',String(view.flat));
    queuePaint();
  }
  function makeList(space,items,other) {
    const detail=document.createElement('details');
    detail.open=true;
    const label=document.createElement('summary'); label.textContent=names[space]+' neighbors';
    const ordered=document.createElement('ol');
    ordered.setAttribute('aria-label','Nearest first');
    for(const i of items) {
      const li=document.createElement('li');
      const shared=other.includes(i);
      const button=document.createElement('button');
      button.type='button';button.dataset.index=i;button.dataset.space=space;button.textContent=programId(i);
      button.setAttribute('aria-label','Inspect program '+programId(i)+(shared?', shared with the '+(space===1?'sender or native cache':'translation'):''));
      li.dataset.shared=shared;li.append(button);ordered.append(li);
    }
    detail.append(label,ordered);return detail;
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
      const x=16,y=i=>59-i*1.42;
      const sheet=(i,selected=false)=>{
        const u=y(i);
        return node('polygon',{points:[x,u,x+37,u,x+51,u-7,x+14,u-7].join(' '),
          class:selected?'ag-selected-sheet':''});
      };
      const selectedY=y(chosen);
      deck.replaceChildren(...Array.from({length:count},(_,i)=>sheet(i)),sheet(chosen,true),
        node('path',{d:'M '+(x+43)+' '+(selectedY-3)+' Q 88 '+(selectedY-3)+' 88 70 M 88 70 L 64 76 M 88 70 L 113 76',
          class:'ag-unfold'}),
        node('text',{x:104,y:49},space===0?(sender===0?'input state':'state '+sender):'layer '+depth));
    });
  }
  function showEvidence() {
    const a=list(0),t=list(1),b=list(2);
    const sender=Number(rec().senderIndex);
    openSheets(sender);
    q('depth-label').textContent='Qwen '+depth+' · SmolLM2 '+sender+(sender===0?' (embedding)':'');
    const band=bandTitles[selection.band] ?? 'All';
    const [lo,hi]=limits[band];
    const selectedRank=rank(selection.id);
    const pairing=selection.shuffled?'shuffled':'original';
    let setting='Program '+programId(index)+' · '+band+' band · '+pairing+' pairing.';
    if(depth<lo || depth>hi) setting+=' Translation unused here: this layer receives the fixed average cache.';
    if(selection.shuffled) setting+=' Shuffle leaves the point’s identity unchanged.';
    if(colorMode()==='outcome') setting+=' Circles: right. Crosses: wrong. Rank on each program’s own task'+(selectedRank?' (this one ranks '+selectedRank+' of 8)':'')+'.';
    q('setting').textContent=setting;
    const counts=q('counts');counts.replaceChildren();
    for(const [title,count] of [['Sender → translation',overlap(a,t)],['Translation → native Qwen',overlap(t,b)]]) {
      const box=document.createElement('span'); const strong=document.createElement('strong');
      box.textContent=title+' '; strong.textContent=count+' / 10';box.append(strong);counts.append(box);
    }
    const baseline=rec().baseline;
    const baseValue = v => Number.isFinite(v)?v:v?.mean;
    q('baseline').textContent='Full-dimensional neighbor counts. Identity-shuffle baseline at this depth: '+
      decimal(baseValue(baseline?.senderTranslation))+' and '+decimal(baseValue(baseline?.translationNative))+' shared neighbors out of 10 (means).';
    const fit=rec().fidelity ?? [];
    for(let s=0;s<3;s++) {
      const variance=s===0?rec().variance?.sender:rec().variance?.jointCache;
      q('fidelity-'+s).textContent=percent(variance)+' variance retained'+(s===0?'':' (joint cache basis)')+
          ' · '+decimal(fit[s])+' / 10 full-dimensional neighbors retained in the 3D display, on average.';
    }
    const listParent=q('lists');const focus=document.activeElement;
    const focusSpace=focus?.dataset.space;
    listParent.replaceChildren(makeList(0,a,t),makeList(1,t,[...a,...b]),makeList(2,b,t));
    if(focusSpace!==undefined) listParent.querySelector('[data-space="'+focusSpace+'"]')?.focus({preventScroll:true});
    q('ranking').href=rankingHref;
  }
  function paint() {
    queued=0;
    const styles=getComputedStyle(root);
    const col = (name,fallback) => styles.getPropertyValue(name).trim() || fallback;
    const ink=col('--ink','#282723'), mute=col('--muted','#777570'), line=col('--line','#d3cdc0'), accent=col('--accent','#ab4b35');
    const paper=col('--paper','#f8f6ed');
    const ratio=Math.min(window.devicePixelRatio||1,2);
    const cy=Math.cos(view.flat?0:view.yaw),sy=Math.sin(view.flat?0:view.yaw);
    const cx=Math.cos(view.flat?0:view.pitch),sx=Math.sin(view.flat?0:view.pitch);
    for(let s=0;s<canvas.length;s++) {
      const el=canvas[s],w=el.clientWidth,h=el.clientHeight; if(!(w>0 && h>0)) continue;
      const size=[Math.round(w*ratio),Math.round(h*ratio)];
      if(el.width!==size[0] || el.height!==size[1]) [el.width,el.height]=size;
      const ctx=el.getContext('2d'); if(!ctx) continue;
      ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
      const scale=.445*Math.min(w,h)*view.zoom/data.meta.frameRadius;
      const pts=[];
      for(let i=0;i<n();i++) {
        const off=3*idx(s,i);
        const [x,y,z]=data.xyz.subarray(off,off+3);
        const u=x*cy+z*sy,v=z*cy-x*sy;
        pts.push([w/2+u*scale,h/2-(y*cx-v*sx)*scale,y*sx+v*cx,i]);
      }
      const dot=(a,r,fill,stroke=null)=>{
        ctx.beginPath();ctx.arc(a[0],a[1],r,0,2*Math.PI);
        ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}
      };
      const selected=pts[index], neighbors=list(s), local=new Set(neighbors);
      ctx.strokeStyle=line;ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(w/2,6);ctx.lineTo(w/2,h-6);ctx.moveTo(6,h/2);ctx.lineTo(w-6,h/2);ctx.stroke();
      ctx.strokeStyle=accent;ctx.globalAlpha=.54;ctx.beginPath();
      for(const j of neighbors){ctx.moveTo(selected[0],selected[1]);ctx.lineTo(pts[j][0],pts[j][1])}
      ctx.stroke();ctx.globalAlpha=1;
      for(const pt of [...pts].sort((a,b)=>a[2]-b[2])) {
        const i=pt[3];if(i===index || local.has(i)) continue;
        if(colorMode()==='outcome') {
          const outcome=rank(programId(i));
          if(outcome!==undefined&&outcome!==1) {
            ctx.strokeStyle=mute;ctx.globalAlpha=.44;
            const [x,y]=pt;ctx.beginPath();ctx.moveTo(x-2,y-2);ctx.lineTo(x+2,y+2);ctx.moveTo(x+2,y-2);ctx.lineTo(x-2,y+2);ctx.stroke();
          } else {
            ctx.globalAlpha=outcome===1?.7:.28;dot(pt,outcome===1?2.5:1.8,outcome===1?accent:mute);
          }
        } else {ctx.globalAlpha=.36;dot(pt,2,mute)}
      }
      ctx.globalAlpha=1;ctx.lineWidth=1.2;
      for(const j of neighbors) dot(pts[j],3.4,paper,accent);
      ctx.lineWidth=2;dot(selected,6,paper,accent);dot(selected,2.5,ink);
      clicks[s]=pts;
    }
  }
  for(const action of ['left','right','up','down','in','out','flat','reset']) on(q(action),'click',()=>move(action));
  on(q('depth'),'input',()=>{depth=Number(q('depth').value);showEvidence();queuePaint()});
  on(q('program'),'change',()=>choose(data?.meta.programIds.findIndex(id=>String(id)===q('program').value)));
  on(q('color'),'change',()=>{showEvidence();queuePaint()});
  on(q('space'),'change',()=>{panes.dataset.active=q('space').value;queuePaint()});
  on(q('lists'),'click',e=>{const btn=e.target.closest('[data-index]');if(btn)choose(Number(btn.dataset.index))});
  on(q('ranking'),'click',()=>bus.dispatchEvent(new CustomEvent('atlas-selection',{detail:{...selection}})));
  canvas.forEach((el,s)=>{
    let drag=null;
    on(el,'pointerdown',e=>{drag={initialX:e.clientX,initialY:e.clientY,x:e.clientX,y:e.clientY,moved:false};el.setPointerCapture?.(e.pointerId)});
    on(el,'pointermove',e=>{
      if(!drag) return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved && Math.hypot(e.clientX-drag.initialX,e.clientY-drag.initialY)<5) return;
      drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;view.flat=false;
      q('flat').setAttribute('aria-pressed','false');view.yaw+=dx*.012;view.pitch=clamp(view.pitch+dy*.012,-1.5,1.5);queuePaint();
    });
    on(el,'pointerup',e=>{
      if(drag && !drag.moved) {
        const rect=el.getBoundingClientRect();let nearest=null,d=15;
        for(const pt of clicks[s]) {
          const dist=Math.hypot(pt[0]-e.clientX+rect.left,pt[1]-e.clientY+rect.top);
          if(dist<d){d=dist;nearest=pt}
        }
        if(nearest)choose(nearest[3]);
      }
      drag=null;
    });
    on(el,'pointercancel',()=>{drag=null});
  });
  async function load() {
    if(loading) return;loading=true;
    status.textContent='Checking the recorded geometry…';
    try{
      const found=await readAtlasGeometry(url,controller.signal);
      if(found.meta.verification?.status!=='verified') {
        status.textContent='Geometry pending: the local capture has not passed its score checks. The retrieval results above are historical measurements.';
        return;
      }
      data=found;
      for(const id of data.meta.programIds) q('program').add(new Option('MBPP '+id,String(id)));
      if(getBands) {
        try {
          bandData=await getBands();
          for(const row of (bandData?.tasks ?? bandData?.examples ?? [])) programTasks.set(Number(row.id ?? row.taskId ?? row.task_id),row);
        } catch { /* Neighbors remain available even without rankings. */ }
      }
      q('color').querySelector('option[value="outcome"]').disabled=!programTasks.size;
      panes.dataset.active='0'; ready.hidden=false;status.hidden=true;
      const first=data.meta.programIds.findIndex(id=>Number(id)===selection.id);
      choose(first===-1?0:first,false);
    }catch(e){
      if(controller.signal.aborted) return;
      status.textContent='Geometry pending: a verified capture is not available in this preview. No points are shown. The retrieval results above are unaffected.';
    }
  }
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{
    visible=e.isIntersecting;
    if(visible){load();queuePaint()}
  },{rootMargin:'320px'}):null;
  if(io)io.observe(root);else{visible=true;load()}
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(queuePaint):null;
  canvas.forEach(el=>resize?.observe(el));
  const theme=new MutationObserver(queuePaint);
  theme.observe(document.documentElement,{attributes:true});
  on(matchMedia('(prefers-color-scheme: dark)'),'change',queuePaint);
  return ()=>{controller.abort();io?.disconnect();resize?.disconnect();theme.disconnect();if(queued)cancelAnimationFrame(queued)};
}

export function initGeometry(root,bus,bands){return initAtlasGeometry({root,bus,getBands:typeof bands==='function'?bands:()=>bands,rankingHref:'#atlas-bands'});}
