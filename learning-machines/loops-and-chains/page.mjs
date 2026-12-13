// 05 / loops and chains: the machine in fig. 01, and the line under fig. 04 that reads out the cell under the pointer.
// The two models in weights.json are the trained ones, stored at half precision, and run here in plain JavaScript:
// one pre-norm transformer block (4 heads, d = 128), applied in a loop or once per written token.
import {arrowSVG} from '../arrows.mjs';
const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// fig. 04: the cell under the pointer or finger, in words.
{
  const grid = $('.loops-grid'), say = $('#loops-say');
  const show = e => {
    const d = e.target.dataset; if (!d || !d.k) return;
    const k = +d.k, r = +d.r, v = Math.round(+d.v * 100);
    say.textContent = `Chain of ${k}, stopped after ${r} loop${r > 1 ? 's' : ''}: ${v}% right${r < k ? ', which is guessing' : ''}${k > 8 || r > 12 ? ' (beyond training)' : ''}.`;
  };
  if (grid && say) { grid.addEventListener('pointerover', show); grid.addEventListener('click', show); }
}

// ---------- the network ----------
const f16 = b64 => {
  const bin = atob(b64), n = bin.length / 2, o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const h = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8), s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
    o[i] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return o;
};
function lin(x, T, w, b, di, dn) {
  const y = new Float32Array(T * dn);
  for (let t = 0; t < T; t++) for (let o = 0; o < dn; o++) { let s = b[o]; const a = o * di, c = t * di; for (let i = 0; i < di; i++) s += w[a + i] * x[c + i]; y[t * dn + o] = s; }
  return y;
}
function ln(x, T, D, g, b) {
  const y = new Float32Array(T * D);
  for (let t = 0; t < T; t++) {
    let m = 0, v = 0; for (let i = 0; i < D; i++) m += x[t * D + i]; m /= D;
    for (let i = 0; i < D; i++) { const q = x[t * D + i] - m; v += q * q; }
    const r = 1 / Math.sqrt(v / D + 1e-5); for (let i = 0; i < D; i++) y[t * D + i] = (x[t * D + i] - m) * r * g[i] + b[i];
  }
  return y;
}
const gelu = x => 0.5 * x * (1 + Math.tanh(0.7978845608028654 * (x + 0.044715 * x * x * x)));
function softmax(a) { let m = -1e30; for (const v of a) m = Math.max(m, v); const e = Array.from(a, v => Math.exp(v - m)), z = e.reduce((p, q) => p + q, 0); return e.map(v => v / z); }
const argmax = a => a.indexOf(Math.max(...a));

// One block. Returns the new states and the last position's attention, averaged over the heads.
function block(w, x, T, D, allowed, H = 4) {
  const dh = D / H, g = k => w['layers.0.' + k];
  const h = ln(x, T, D, g('ln1.weight'), g('ln1.bias')), qkv = lin(h, T, g('qkv.weight'), g('qkv.bias'), D, 3 * D);
  const att = new Float32Array(T * D), row = new Float32Array(T), sc = 1 / Math.sqrt(dh), A = new Float32Array(T);
  for (let hh = 0; hh < H; hh++) for (let i = 0; i < T; i++) {
    let mx = -1e30;
    for (let j = 0; j < T; j++) {
      if (!allowed(i, j)) { row[j] = -1e30; continue; }
      let s = 0; for (let c = 0; c < dh; c++) s += qkv[i * 3 * D + hh * dh + c] * qkv[j * 3 * D + D + hh * dh + c];
      row[j] = s * sc; if (row[j] > mx) mx = row[j];
    }
    let z = 0; for (let j = 0; j < T; j++) { row[j] = row[j] <= -1e29 ? 0 : Math.exp(row[j] - mx); z += row[j]; }
    if (i === T - 1) for (let j = 0; j < T; j++) A[j] += row[j] / z / H;
    for (let c = 0; c < dh; c++) { let s = 0; for (let j = 0; j < T; j++) s += row[j] * qkv[j * 3 * D + 2 * D + hh * dh + c]; att[i * D + hh * dh + c] = s / z; }
  }
  const o = lin(att, T, g('o.weight'), g('o.bias'), D, D), x2 = new Float32Array(T * D);
  for (let i = 0; i < T * D; i++) x2[i] = x[i] + o[i];
  const h2 = ln(x2, T, D, g('ln2.weight'), g('ln2.bias')), f = lin(h2, T, g('f1.weight'), g('f1.bias'), D, 4 * D);
  for (let i = 0; i < f.length; i++) f[i] = gelu(f[i]);
  const f2 = lin(f, T, g('f2.weight'), g('f2.bias'), 4 * D, D); for (let i = 0; i < T * D; i++) x2[i] += f2[i];
  return { x: x2, A };
}
function model(spec) {
  const w = {}; for (const k in spec.w) w[k] = f16(spec.w[k][1]); const D = spec.d;
  function embed(facts, qs) {
    const nf = facts.length, T = nf + qs.length, e = new Float32Array(T * D);
    facts.forEach(([l, r], t) => { for (let i = 0; i < D; i++) e[t * D + i] = w['L.weight'][l * D + i] + w['R.weight'][r * D + i]; });
    qs.forEach((s, u) => { const t = nf + u; for (let i = 0; i < D; i++) e[t * D + i] = w['Q.weight'][s * D + i] + w.qtype[i] + w['pos.weight'][u * D + i]; });
    return { e, T };
  }
  const readout = h => lin(ln(h, 1, D, w['lnf.weight'], w['lnf.bias']), 1, w['head.weight'], w['head.bias'], D, w['head.bias'].length);
  // The looped model: the same block n times, with the input embeddings added back before every pass after the first.
  function loops(facts, q, n) {
    const { e, T } = embed(facts, [q]); let h = e; const out = [];
    for (let r = 0; r < n; r++) {
      let x = h; if (r > 0) { x = new Float32Array(T * D); for (let i = 0; i < T * D; i++) x[i] = h[i] + e[i]; }
      const b = block(w, x, T, D, () => true); h = b.x; const last = h.slice((T - 1) * D, T * D);
      out.push({ state: last, p: softmax(readout(last)), attn: b.A });
    }
    return out;
  }
  // The chain-of-thought model: one pass over the facts and everything written so far. Facts see facts; each written token sees the facts and earlier tokens.
  function next(facts, qs) {
    const nf = facts.length, { e, T } = embed(facts, qs);
    const b = block(w, e, T, D, (i, j) => j < nf || (i >= nf && j <= i));
    return { p: softmax(readout(b.x.slice((T - 1) * D, T * D))), attn: b.A };
  }
  return { loops, next };
}
function probe(spec) {
  const mu = f16(spec.mu[1]), sd = f16(spec.sd[1]), W = f16(spec.W[1]), b = f16(spec.b[1]), D = mu.length, V = b.length;
  return s => { const o = new Float32Array(V); for (let c = 0; c < V; c++) { let z = b[c]; for (let i = 0; i < D; i++) z += W[c * D + i] * (s[i] - mu[i]) / sd[i]; o[c] = z; } return softmax(o); };
}

// ---------- the machine ----------
const SYM = [...'abcdefghijklmnopqrstuvwxyz0123456789'], NF = 14, MAXL = 16;
const S = { mode: 'loop', k: 5, r: 0, facts: [], q: 0, chain: [], chains: [], runs: null, tok: [], edited: -1, att: null, seed: 7 };
let LM = null, CM = null, PR = null, timer = null;
const figure = $('#machine');
const rnd = () => { S.seed = (S.seed * 1103515245 + 12345) % 2147483648; return S.seed / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const sym = (n, cls = '') => `<b${cls ? ` class="${cls}"` : ''}>${SYM[n]}</b>`;

function newPuzzle() {
  const k = S.k, L = shuffle([...Array(26).keys()]); let used = k, rem = NF - k;
  const chains = [[L.slice(0, k), 26 + Math.floor(rnd() * 10)]];
  while (rem > 0) { const m = Math.min(rem, 1 + Math.floor(rnd() * 8)); chains.push([L.slice(used, used + m), 26 + Math.floor(rnd() * 10)]); used += m; rem -= m; }
  const facts = []; chains.forEach(([vs, d]) => vs.forEach((v, i) => facts.push([v, i + 1 < vs.length ? vs[i + 1] : d])));
  S.facts = shuffle(facts); S.q = chains[0][0][0]; S.chain = [...chains[0][0].slice(1), chains[0][1]]; S.chains = chains;
  S.r = 0; S.tok = []; S.edited = -1; S.att = null; S.runs = LM ? LM.loops(S.facts, S.q, MAXL) : null; stop(); draw();
}
function follow(x) { const d = new Map(S.facts); const path = []; while (x < 26 && path.length < 20) { x = d.get(x); path.push(x); } return path; }

function drawChips(att) {
  const top = att ? argmax(att.slice(0, NF)) : -1, c = S.mode === 'loop' ? '--loop' : '--tok';
  $('#chips').innerHTML = S.facts.map(([l, r], i) => {
    const a = att ? att[i] : 0;
    const style = att ? ` style="background:color-mix(in oklab, var(${c}) ${Math.round(Math.min(1, a * 1.3) * 55)}%, var(--paper));${i === top ? `border-color:var(${c})` : ''}"` : '';
    return `<span class="chip"${style} aria-label="${SYM[l]} to ${SYM[r]}">${SYM[l]}${arrowSVG('e')}${SYM[r]}</span>`;
  }).join('') + `<span class="chip q">? ${SYM[S.q]}</span>`;
}
// The chains as rows of nodes; a digit can end more than one chain, so each digit node is told apart by its row.
function drawChains(visited, cur) {
  const svg = $('#chains'), ch = S.chains, gap = 40, rh = 40, pad = 20, maxLen = Math.max(...ch.map(c => c[0].length + 1));
  const W = pad * 2 + (maxLen - 1) * gap, H = pad * 2 + (ch.length - 1) * rh; let s = '';
  ch.forEach(([vs, d], ri) => {
    [...vs, d].forEach((n, i) => {
      const x = pad + i * gap, y = pad + ri * rh, isD = n >= 26;
      if (i > 0) s += `<line class="edge" x1="${x - gap + 12}" y1="${y}" x2="${x - 13}" y2="${y}"/><path class="edge" d="M${x - 17},${y - 4} l4,4 l-4,4"/>`;
      const on = visited.has(n) && (!isD || ri === visited.get(n)), here = cur === n && (!isD || ri === visited.get(n));
      const cls = ['node', ri === 0 && i === 0 ? 'start' : '', here ? 'here' : on ? 'on' : ''].filter(Boolean).join(' ');
      s += `<g class="${cls}">${isD ? `<rect x="${x - 12}" y="${y - 12}" width="24" height="24" rx="2"/>` : `<circle cx="${x}" cy="${y}" r="13"/>`}<text x="${x}" y="${y}">${SYM[n]}</text></g>`;
    });
  });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.maxHeight = (H * 1.15) + 'px'; svg.innerHTML = s;
}

function draw() {
  const loopMode = S.mode === 'loop';
  $('#loop-run').hidden = !loopMode; $('#tok-run').hidden = loopMode; figure.classList.toggle('tok', !loopMode);
  $('#mode-loop').setAttribute('aria-pressed', loopMode); $('#mode-tok').setAttribute('aria-pressed', !loopMode);
  const ans = S.chain[S.chain.length - 1];
  if (!LM) { $('#chips').innerHTML = ''; return; }
  if (loopMode) {
    const r = S.r, runs = S.runs.slice(0, r); $('#loop-count').textContent = r;
    const vis = new Map([[S.q, 0]]); let cur = S.q;
    const rows = runs.map((o, i) => {
      const hi = argmax(PR(o.state)), di = argmax(o.p), conf = o.p[di];
      if (hi < 26) { vis.set(hi, 0); cur = hi; }
      return `<div class="row${i === r - 1 ? ' cur' : ''}"><span>loop ${i + 1}</span><span class="hold">${hi < 26 ? SYM[hi] : '·'}</span>`
        + `<span class="bar" title="confidence"><i class="${di === ans ? 'right' : ''}" style="width:${conf * 100}%"></i></span><span class="would">${SYM[di]} ${Math.round(conf * 100)}%</span></div>`;
    });
    if (r >= S.k) vis.set(ans, 0);
    $('#loop-rows').innerHTML = `<div class="row head"><span></span><span>holding</span><span>would answer</span><span></span></div>` + rows.join('');
    drawChips(r ? runs[r - 1].attn : null); drawChains(vis, r >= S.k ? ans : cur);
    const last = runs[r - 1], di = last ? argmax(last.p) : -1;
    $('#say').innerHTML = r === 0 ? `The question asks where ${sym(S.q)} leads. That takes ${plural(S.k, 'lookup')}. Press + to run the layer once.`
      : r < S.k ? `After ${plural(r, 'loop')} the hidden state points at ${sym(S.chain[r - 1], 'loop')}, ${plural(S.k - r, 'step')} short. Stopped now it would say ${sym(di)}, a guess.`
      : `${di === ans ? 'Right' : 'Wrong'}: ${sym(di)} after ${plural(r, 'loop')}. ${r > S.k ? 'Extra loops leave the answer where it is.' : `Exactly ${plural(S.k, 'loop')} for ${plural(S.k, 'lookup')}.`}`;
  } else {
    const toks = S.tok; let cur = S.q; const vis = new Map([[S.q, 0]]);
    toks.forEach(t => { cur = t; if (t < 26) vis.set(t, 0); });
    const done = toks.length && toks[toks.length - 1] >= 26;
    if (done) { const d = toks[toks.length - 1], from = toks[toks.length - 2] ?? S.q, row = S.chains.findIndex(([vs, dd]) => dd === d && vs.includes(from)); vis.set(d, row < 0 ? 0 : row); }
    $('#pad').innerHTML = `<span class="t q">? ${SYM[S.q]}</span>` + toks.map((t, i) => t < 26
      ? `<button type="button" class="t${i === S.edited ? ' edited' : ''}" data-i="${i}" aria-label="Edit written letter ${SYM[t]}">${SYM[t]}</button>`
      : `<span class="t digit">${SYM[t]}</span>`).join('');
    drawChips(S.att); drawChains(vis, cur);
    const end = toks[toks.length - 1];
    $('#say').innerHTML = !toks.length ? 'Each press writes one token. Each token is one trip through the same single layer.'
      : done ? (S.edited >= 0
        ? `You changed a step to ${sym(toks[S.edited])}. The model followed its scratchpad to ${sym(end)}${end === follow(toks[S.edited]).slice(-1)[0] ? ', exactly where your edit leads' : ''}.`
        : `${end === ans ? 'Right' : 'Wrong'}: ${sym(end)}, after writing ${plural(toks.length, 'token')}.`)
      : `Wrote ${sym(end, 'tok')}. The highlighted fact is where this token’s attention went.`;
  }
}
function tokStep() {
  const t = S.tok; if ((t.length && t[t.length - 1] >= 26) || t.length >= MAXL) return false;
  const o = CM.next(S.facts, [S.q, ...t]); S.att = o.attn; t.push(argmax(o.p)); return true;
}
function stop() { if (timer) { clearInterval(timer); timer = null; } $('#loop-play').textContent = 'Play'; $('#tok-play').textContent = 'Write all'; }
function play(step, button, label) {
  if (timer) { stop(); return; }
  if (!step()) return; draw(); $(button).textContent = label;
  timer = setInterval(() => { if (!step()) stop(); draw(); }, reduce ? 60 : 650);
}

$('#mode-loop').onclick = () => { S.mode = 'loop'; stop(); draw(); };
$('#mode-tok').onclick = () => { S.mode = 'tok'; stop(); draw(); };
$('#chain-length').oninput = e => { S.k = +e.target.value; $('#chain-length-out').textContent = S.k; newPuzzle(); };
$('#new-puzzle').onclick = newPuzzle;
$('#loop-more').onclick = () => { stop(); if (S.r < MAXL) S.r++; draw(); };
$('#loop-less').onclick = () => { stop(); if (S.r > 0) S.r--; draw(); };
$('#loop-play').onclick = () => { if (!timer && S.r >= S.k + 1) S.r = 0; play(() => { if (S.r >= Math.min(MAXL, S.k + 1)) return false; S.r++; return true; }, '#loop-play', 'Pause'); };
$('#tok-step').onclick = () => { stop(); tokStep(); draw(); };
$('#tok-play').onclick = () => play(tokStep, '#tok-play', 'Pause');
$('#tok-clear').onclick = () => { stop(); S.tok = []; S.edited = -1; S.att = null; draw(); };
// Swap a written letter for the first letter of a fact on another chain, drop everything written after it, and let the model carry on.
$('#pad').onclick = e => {
  const b = e.target.closest('button.t'); if (!b) return; stop();
  const i = +b.dataset.i, cur = S.tok[i], onMain = new Set([S.q, ...S.chain]);
  const others = S.facts.map(f => f[0]).filter(l => !onMain.has(l) && l !== cur); if (!others.length) return;
  S.tok = S.tok.slice(0, i + 1); S.tok[i] = pick(others); S.edited = i; S.att = null; draw();
};

$('#say').textContent = 'Loading the models…';
fetch(new URL('./weights.json', import.meta.url)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(W => {
  LM = model(W.loop1); CM = model(W.cot1); PR = probe(W.probe); S.seed = 11; newPuzzle(); S.r = 2; draw();
}).catch(() => { $('#say').textContent = 'The model weights didn’t load, so the live demo is off. The charts below are unaffected.'; });

