// 05 / loops and chains: the machine in fig. 01.
// The two models in weights.json are the trained ones, stored at half precision, and run here in plain JavaScript:
// one pre-norm transformer block (4 heads, d = 128), applied in a loop or once per written token.
const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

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
const S = { mode: 'loop', k: 3, r: 0, facts: [], q: 0, chain: [], chains: [], runs: null, tok: [], tokP: [], tokAtt: [], edited: -1, seed: 7 };
let LM = null, CM = null, PR = null, timer = null;
const figure = $('#machine');
const rnd = () => { S.seed = (S.seed * 1103515245 + 12345) % 2147483648; return S.seed / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sym = (n, cls = '') => `<b${cls ? ` class="${cls}"` : ''}>${SYM[n]}</b>`;

function newPuzzle(preset = false) {
  const k = S.k;
  let L, chains, used, rem;
  if (preset && k === 3) {
    const main = [1, 9, 16]; // b, j, q
    L = [...main, ...shuffle([...Array(26).keys()].filter(x => !main.includes(x)))];
    chains = [[main, 30]];   // 4
    used = 3; rem = NF - 3;
  } else {
    L = shuffle([...Array(26).keys()]);
    chains = [[L.slice(0, k), 26 + Math.floor(rnd() * 10)]];
    used = k; rem = NF - k;
  }
  while (rem > 0) { const m = Math.min(rem, 1 + Math.floor(rnd() * 8)); chains.push([L.slice(used, used + m), 26 + Math.floor(rnd() * 10)]); used += m; rem -= m; }
  const facts = []; chains.forEach(([vs, d]) => vs.forEach((v, i) => facts.push([v, i + 1 < vs.length ? vs[i + 1] : d])));
  S.facts = shuffle(facts); S.q = chains[0][0][0]; S.chain = [...chains[0][0].slice(1), chains[0][1]]; S.chains = chains;
  S.r = 0; S.tok = []; S.tokP = []; S.tokAtt = []; S.edited = -1; S.runs = LM ? LM.loops(S.facts, S.q, MAXL) : null; stop(); draw();
}
function follow(x) { const d = new Map(S.facts); const path = []; while (x < 26 && path.length < 20) { x = d.get(x); path.push(x); } return path; }

function drawChips(att) {
  const top = att ? argmax(att.slice(0, NF)) : -1, c = S.mode === 'loop' ? '--loop' : '--tok';
  $('#chips').innerHTML = S.facts.map(([l, r], i) => {
    const a = att ? att[i] : 0;
    const style = att ? ` style="background:color-mix(in oklab, var(${c}) ${Math.round(Math.min(1, a * 1.3) * 55)}%, var(--paper));${i === top ? `border-color:var(${c})` : ''}"` : '';
    return `<span class="chip"${style} aria-label="${SYM[l]} to ${SYM[r]}">${SYM[l]} -&gt; ${SYM[r]}</span>`;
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
  svg.style.setProperty('--chain-min-width', `${Math.round(W * 0.9)}px`);
  syncChainScroll();
}

const chainScroll = $('#chain-scroll');
const chainScrollNote = $('#chain-scroll-note');
function syncChainScroll() {
  const overflows = chainScroll.scrollWidth > chainScroll.clientWidth + 1;
  chainScrollNote.hidden = !overflows;
  if (overflows) {
    chainScroll.tabIndex = 0;
    chainScroll.setAttribute('role', 'region');
    chainScroll.setAttribute('aria-label', 'Scrollable puzzle chains');
    chainScroll.setAttribute('aria-describedby', 'chain-scroll-note');
  } else {
    for (const attr of ['tabindex', 'role', 'aria-label', 'aria-describedby']) chainScroll.removeAttribute(attr);
  }
}
new ResizeObserver(syncChainScroll).observe(chainScroll);

const factsToggle = $('#facts-toggle');
factsToggle.hidden = false;
factsToggle.onclick = () => {
  const open = factsToggle.getAttribute('aria-expanded') !== 'true';
  factsToggle.setAttribute('aria-expanded', open);
  factsToggle.firstChild.nodeValue = `${open ? 'Hide' : 'Show'} the model’s 14 facts `;
  factsToggle.lastElementChild.textContent = open ? '−' : '+';
};

function qBucket() {
  return `<span class="bucket q"><span class="b-top">question</span><span class="b-sym">? ${SYM[S.q]}</span><span class="b-sub">${plural(S.k, 'link')}</span></span>`;
}

function draw() {
  const loopMode = S.mode === 'loop';
  figure.classList.toggle('tok', !loopMode);
  $('#mode-loop').setAttribute('aria-pressed', loopMode); $('#mode-tok').setAttribute('aria-pressed', !loopMode);
  $('#run-lab').textContent = loopMode
    ? 'One layer, applied again and again to its own continuous hidden state'
    : 'The same single layer, committing to one discrete token per trip';
  const ans = S.chain[S.chain.length - 1];
  if (!LM) { $('#chips').innerHTML = ''; return; }
  if (loopMode) {
    const r = S.r, runs = S.runs.slice(0, r);
    $('#run-count').textContent = plural(r, 'loop');
    $('#run-less').disabled = r === 0;
    $('#run-more').disabled = r >= MAXL;
    $('#run-reset').disabled = r === 0;
    const vis = new Map([[S.q, 0]]); let cur = S.q;
    const cards = runs.map((o, i) => {
      const hp = PR(o.state), hi = argmax(hp), di = argmax(o.p), conf = o.p[di], pct = Math.round(conf * 100);
      if (hi < 26) { vis.set(hi, 0); cur = hi; }
      const right = di === ans, full = pct >= 99 ? ' full' : '', isCur = i === r - 1 ? ' cur' : '';
      return `<span class="bucket loop-b${right ? ' right' : ''}${full}${isCur}" title="Loop ${i + 1}: holding ${SYM[hi]}, would answer ${SYM[di]} (${pct}%)">`
        + `<i class="water" style="height:${pct}%"></i>`
        + `<span class="b-top">loop ${i + 1}</span><span class="b-sym">${SYM[hi]}</span><span class="b-sub">ans ${SYM[di]}·${pct}%</span></span>`;
    });
    if (r >= S.k) vis.set(ans, 0);
    $('#buckets').innerHTML = qBucket() + cards.join('');
    drawChips(r ? runs[r - 1].attn : null); drawChains(vis, r >= S.k ? ans : cur);
    const last = runs[r - 1], di = last ? argmax(last.p) : -1;
    $('#say').innerHTML = r === 0 ? `The question asks where ${sym(S.q)} leads. That takes ${plural(S.k, 'lookup')}. Press Play or + to run the layer.`
      : r < S.k ? `After ${plural(r, 'loop')} the hidden state points at ${sym(S.chain[r - 1], 'loop')}, ${plural(S.k - r, 'step')} short. Stopped now it would say ${sym(di)}, a guess.`
      : `${di === ans ? 'Right' : 'Wrong'}: ${sym(di)} after ${plural(r, 'loop')}. ${r > S.k ? 'Extra loops leave the answer where it is.' : `Exactly ${plural(S.k, 'loop')} for ${plural(S.k, 'lookup')}.`}`;
  } else {
    const toks = S.tok; let cur = S.q; const vis = new Map([[S.q, 0]]);
    toks.forEach(t => { cur = t; if (t < 26) vis.set(t, 0); });
    const done = Boolean(toks.length && toks[toks.length - 1] >= 26);
    if (done) { const d = toks[toks.length - 1], from = toks[toks.length - 2] ?? S.q, row = S.chains.findIndex(([vs, dd]) => dd === d && vs.includes(from)); vis.set(d, row < 0 ? 0 : row); }
    $('#run-count').textContent = plural(toks.length, 'token');
    $('#run-less').disabled = toks.length === 0;
    $('#run-more').disabled = done || toks.length >= MAXL;
    $('#run-reset').disabled = toks.length === 0;
    const cards = toks.map((t, i) => {
      const ed = i === S.edited, isCur = i === toks.length - 1 ? ' cur' : '';
      if (t < 26) {
        return `<button type="button" class="bucket tok-b${ed ? ' edited' : ''}${isCur}" data-i="${i}" aria-label="Swap written letter ${SYM[t]}">`
          + `<span class="b-top">tok ${i + 1}</span><span class="b-sym">${SYM[t]}</span><span class="b-sub">${ed ? 'edited' : 'swap'}</span></button>`;
      }
      return `<span class="bucket tok-b digit${isCur}"><span class="b-top">tok ${i + 1}</span><span class="b-sym">${SYM[t]}</span><span class="b-sub">answer</span></span>`;
    });
    $('#buckets').innerHTML = qBucket() + cards.join('');
    const lastAtt = toks.length ? S.tokAtt[toks.length - 1] : null;
    drawChips(lastAtt); drawChains(vis, cur);
    const end = toks[toks.length - 1];
    $('#say').innerHTML = !toks.length ? 'Press Play or + to write one token at a time. Each token is a fresh trip through the same single layer.'
      : done ? (S.edited >= 0
        ? `You changed a step to ${sym(toks[S.edited])}. The model followed its scratchpad to ${sym(end)}${end === follow(toks[S.edited]).slice(-1)[0] ? ', exactly where your edit leads' : ''}.`
        : `${end === ans ? 'Right' : 'Wrong'}: ${sym(end)}, after writing ${plural(toks.length, 'token')}.`)
      : `Wrote ${sym(end, 'tok')}. The highlighted fact is where this token’s attention went.`;
  }
}
function tokDone() { return (S.tok.length && S.tok[S.tok.length - 1] >= 26) || S.tok.length >= MAXL; }
function tokStep() {
  if (tokDone()) return false;
  const o = CM.next(S.facts, [S.q, ...S.tok]), ti = argmax(o.p);
  S.tok.push(ti); S.tokP.push(o.p[ti]); S.tokAtt.push(o.attn); return true;
}
function stop() { if (timer) { clearInterval(timer); timer = null; } $('#run-play').textContent = 'Play'; }
function play(step, done) {
  if (timer) { stop(); return; }
  if (!step()) return;
  draw();
  if (done()) { stop(); return; }
  $('#run-play').textContent = 'Pause';
  timer = setInterval(() => { const ok = step(); draw(); if (!ok || done()) stop(); }, reduce ? 60 : 650);
}

$('#mode-loop').onclick = () => { S.mode = 'loop'; stop(); draw(); };
$('#mode-tok').onclick = () => { S.mode = 'tok'; stop(); draw(); };
$('#chain-length').oninput = e => { S.k = +e.target.value; $('#chain-length-out').textContent = S.k; newPuzzle(); };
$('#new-puzzle').onclick = () => newPuzzle();
$('#run-more').onclick = () => { stop(); if (S.mode === 'loop') { if (S.r < MAXL) S.r++; } else { tokStep(); } draw(); };
$('#run-less').onclick = () => {
  stop();
  if (S.mode === 'loop') { if (S.r > 0) S.r--; }
  else if (S.tok.length > 0) { S.tok.pop(); S.tokP.pop(); S.tokAtt.pop(); if (S.edited >= S.tok.length) S.edited = -1; }
  draw();
};
$('#run-reset').onclick = () => {
  stop();
  if (S.mode === 'loop') S.r = 0;
  else { S.tok = []; S.tokP = []; S.tokAtt = []; S.edited = -1; }
  draw();
};
$('#run-play').onclick = () => {
  if (timer) { stop(); return; }
  if (S.mode === 'loop') {
    const lim = Math.min(MAXL, S.k);
    if (S.r >= lim) S.r = 0;
    play(() => { if (S.r >= lim) return false; S.r++; return true; }, () => S.r >= lim);
  } else {
    if (tokDone()) { S.tok = []; S.tokP = []; S.tokAtt = []; S.edited = -1; }
    play(tokStep, tokDone);
  }
};
// Swap a written letter for the first letter of a fact on another chain, drop everything written after it, and let the model carry on.
$('#buckets').onclick = e => {
  const b = e.target.closest('button.bucket'); if (!b) return; stop();
  const i = +b.dataset.i, cur = S.tok[i], onMain = new Set([S.q, ...S.chain]);
  const others = S.facts.map(f => f[0]).filter(l => !onMain.has(l) && l !== cur); if (!others.length) return;
  S.tok = S.tok.slice(0, i + 1); S.tokP = S.tokP.slice(0, i + 1); S.tokAtt = S.tokAtt.slice(0, i + 1);
  S.tok[i] = pick(others); S.tokP[i] = 0; S.tokAtt[i] = null; S.edited = i; draw();
};

// fig. 05: the numbers are in the page; this only picks which loop is marked and which lamp is spelled out.
{
  const box = $('#probe-device'), board = box.querySelector('.probe-board'), table = board.querySelector('table'), rows = [...table.tBodies[0].rows], loops = $('#probe-loops');
  let at = null;
  const read = (r, c, focus) => {
    const row = rows[r], cell = row.cells[c], digit = c === 10, value = parseInt(cell.querySelector('.dv-sr').textContent, 10);
    if (at) { at.classList.remove('is-read'); at.tabIndex = -1; at.removeAttribute('aria-selected'); }
    at = cell; cell.classList.add('is-read'); cell.tabIndex = 0; cell.setAttribute('aria-selected', 'true'); if (focus) cell.focus({ preventScroll: true });
    rows.forEach(x => x.classList.toggle('is-now', x === row));
    loops.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.loop === row.dataset.loop));
    const chance = digit ? value < 55 : c !== 9 && value <= 5, say = $('#probe-say'), b = document.createElement('b');   // step 9 always precedes a digit, so its chance is higher
    b.textContent = `${value}% readable${chance ? ', about chance' : ''}`;
    say.replaceChildren(`${digit ? 'the final digit' : `step ${c}`}${value > 98 ? ' is lit' : ''}: `, b);
  };
  const brightest = r => { const v = [...rows[r].cells].slice(1).map(c => parseInt(c.querySelector('.dv-sr').textContent, 10)); return v.indexOf(Math.max(...v)) + 1; };
  table.setAttribute('role', 'grid'); board.classList.add('is-live'); loops.hidden = false;
  rows.forEach(r => [...r.cells].slice(1).forEach(c => { c.tabIndex = -1; }));
  loops.onclick = e => { const b = e.target.closest('button'); if (b) { const r = rows.findIndex(x => x.dataset.loop === b.dataset.loop); read(r, brightest(r)); } };
  table.onclick = e => { const c = e.target.closest('td'); if (c) read(rows.indexOf(c.parentNode), c.cellIndex, true); };
  table.onkeydown = e => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -9], End: [0, 9] }[e.key]; if (!step || !at) return;
    e.preventDefault(); read(Math.max(0, Math.min(rows.length - 1, rows.indexOf(at.parentNode) + step[0])), Math.max(1, Math.min(10, at.cellIndex + step[1])), true);
  };
  const now = rows.findIndex(r => r.classList.contains('is-now')); read(now, brightest(now));
}

$('#say').textContent = 'Loading the models…';
fetch(new URL('./weights.json', import.meta.url)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(W => {
  LM = model(W.loop1); CM = model(W.cot1); PR = probe(W.probe); S.seed = 11; newPuzzle(true); S.r = 1; tokStep(); draw();
}).catch(() => { $('#say').textContent = 'The model weights didn’t load, so the live demo is off. The charts below are unaffected.'; });
