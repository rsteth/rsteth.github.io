// The insides of the device and of the reader, with no drawing in it.
//
// The device is a small network that is grown, not designed: it watches a stream of eight glyphs that follows hidden
// rules and learns to guess the next one. It has an intake, a few modules (each a block of arithmetic that adds to a
// shared line of numbers) and a display. Nobody writes what a module does; training decides.
//
// The reader is a transcoder for one module: a stand-in that does the module's job through a row of lamps, of which
// only a few light at a time. Its encoder decides when a lamp lights. Its decoder decides what a lit lamp does.
// Everything here is real arithmetic: the device is trained in the page, and so is each reader.

export function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const gauss = r => { let u = 0; while (u < 1e-9) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * r()); };

export const V = 8, NCTX = 512, D = 12, H = 24, L = 3, N = 24, K = 2;
export const SHAPES = ['circle', 'triangle', 'square', 'bar'], FILLS = ['solid', 'hollow'];
export const shapeOf = t => t >> 1, fillOf = t => t & 1;
// A context is the last three glyphs: t0 is the current one, t1 the one before, t2 two back.
export const ctxOf = (t0, t1, t2) => t0 + 8 * t1 + 64 * t2;
export const unctx = c => [c & 7, (c >> 3) & 7, (c >> 6) & 7];

// ---- the hidden rules of the stream ------------------------------------------------
const CONDS = [
  { f: (a, b) => fillOf(a) === 0 },
  { f: (a, b) => fillOf(b) === 0 },
  { f: (a, b) => shapeOf(a) === shapeOf(b) },
  { f: (a, b) => fillOf(a) === fillOf(b) },
  { f: (a, b) => shapeOf(a) < 2 },
];
export function makeGrammar(seed) {
  const r = mulberry(seed * 9973 + 17);
  const ci = (r() * 4) | 0; let qi = (r() * CONDS.length) | 0; if (qi === ci) qi = (qi + 1) % CONDS.length;
  // The shape steps on by an amount set by one condition and by the fill two back; the fill is set by another
  // condition, flipped when the glyph two back was round.
  const st = [0, 0, 0, 0]; do { for (let i = 0; i < 4; i++) st[i] = (r() * 4) | 0; } while ((st[0] === st[2] && st[1] === st[3]) || (st[0] === st[1] && st[2] === st[3]));
  const neg = r() < .5, ns = .12, nf = .08;
  const next = new Float64Array(NCTX * V), wantShape = new Uint8Array(NCTX), wantFill = new Uint8Array(NCTX);
  for (let c = 0; c < NCTX; c++) {
    const [t0, t1, t2] = unctx(c);
    const s = (shapeOf(t0) + st[(CONDS[ci].f(t0, t1) ? 2 : 0) + fillOf(t2)]) % 4, f = ((CONDS[qi].f(t0, t1) !== (shapeOf(t2) < 2)) !== neg) ? 0 : 1;
    wantShape[c] = s; wantFill[c] = f;
    for (let t = 0; t < V; t++) next[c * V + t] = ((shapeOf(t) === s ? 1 - ns : 0) + ns / 4) * ((fillOf(t) === f ? 1 - nf : 0) + nf / 2);
  }
  // How often each context turns up once the stream has run for a while.
  let p = new Float64Array(NCTX).fill(1 / NCTX);
  for (let it = 0; it < 80; it++) {
    const q = new Float64Array(NCTX);
    for (let c = 0; c < NCTX; c++) { const [t0, t1] = unctx(c), pc = p[c]; for (let t = 0; t < V; t++) q[ctxOf(t, t0, t1)] += pc * next[c * V + t]; }
    p = q;
  }
  const cdf = new Float64Array(NCTX); let acc = 0; for (let c = 0; c < NCTX; c++) { acc += p[c]; cdf[c] = acc; }
  let ceiling = 0; for (let c = 0; c < NCTX; c++) { let m = 0; for (let t = 0; t < V; t++) m = Math.max(m, next[c * V + t]); ceiling += p[c] * m; }
  return { seed, next, p, cdf, wantShape, wantFill, ceiling };
}
export function sampleCtx(g, r) { const u = r() * g.cdf[NCTX - 1]; let lo = 0, hi = NCTX - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (g.cdf[m] < u) lo = m + 1; else hi = m; } return lo; }
export function sampleNext(g, c, r) { let u = r(); for (let t = 0; t < V; t++) { u -= g.next[c * V + t]; if (u <= 0) return t; } return V - 1; }

// ---- Adam -----------------------------------------------------------------------------
function adam(n) { return { m: new Float64Array(n), v: new Float64Array(n), t: 0 }; }
function adamStep(o, th, g, lr, frozen) {
  o.t++; const b1 = .9, b2 = .999, c1 = 1 - Math.pow(b1, o.t), c2 = 1 - Math.pow(b2, o.t);
  for (let i = 0; i < th.length; i++) {
    if (frozen && frozen[i]) continue;
    const gi = g[i]; o.m[i] = b1 * o.m[i] + (1 - b1) * gi; o.v[i] = b2 * o.v[i] + (1 - b2) * gi * gi;
    th[i] -= lr * (o.m[i] / c1) / (Math.sqrt(o.v[i] / c2) + 1e-8);
  }
}

// ---- the device -------------------------------------------------------------------------
const oWin = 0, oBlk = D * 24, szBlk = H * D + H + D * H, oU = oBlk + L * szBlk, oUb = oU + V * D, NP = oUb + V;
const oA = l => oBlk + l * szBlk, oa = l => oA(l) + H * D, oB = l => oa(l) + H;

export function makeDevice(seed) {
  const r = mulberry(seed * 7919 + 3), th = new Float64Array(NP);
  for (let i = 0; i < D * 24; i++) th[i] = gauss(r) * .5;
  for (let l = 0; l < L; l++) {
    for (let i = 0; i < H * D; i++) th[oA(l) + i] = gauss(r) * Math.sqrt(2 / D) * .6;
    for (let i = 0; i < D * H; i++) th[oB(l) + i] = gauss(r) / Math.sqrt(H) * .4;
  }
  for (let i = 0; i < V * D; i++) th[oU + i] = gauss(r) * .3;
  return { th, seed, opt: adam(NP), steps: 0, r: mulberry(seed * 31 + 99) };
}

// One pass through the device. `cut` changes one module: { l, mode: 'pull' } leaves it out, { l, mode: 'splice',
// reader } lets the reader do its job. `steer` holds one lamp on: { l, reader, j, amt } adds what lamp j does, at
// level amt, to what module l puts out (only as much as the lamp is not already lit). Fills `o` (made by scratch()).
export function scratch() {
  return { x: Array.from({ length: L + 1 }, () => new Float64Array(D)), pre: Array.from({ length: L }, () => new Float64Array(H)), hid: Array.from({ length: L }, () => new Float64Array(H)), y: Array.from({ length: L }, () => new Float64Array(D)), logits: new Float64Array(V), probs: new Float64Array(V), z: new Float64Array(N), top: new Int32Array(K), guess: 0 };
}
export function run(dev, c, o, cut, steer) {
  const th = dev.th, [t0, t1, t2] = unctx(c), x0 = o.x[0];
  for (let i = 0; i < D; i++) x0[i] = th[i + D * t0] + th[i + D * (8 + t1)] + th[i + D * (16 + t2)];
  for (let l = 0; l < L; l++) {
    const A = oA(l), a = oa(l), B = oB(l), x = o.x[l], pre = o.pre[l], hid = o.hid[l], y = o.y[l], xn = o.x[l + 1];
    for (let h = 0; h < H; h++) { let s = th[a + h]; const row = A + h * D; for (let i = 0; i < D; i++) s += th[row + i] * x[i]; pre[h] = s; hid[h] = s > 0 ? s : 0; }
    if (cut && cut.l === l && cut.mode === 'pull') y.fill(0);
    else if (cut && cut.l === l && cut.mode === 'splice') read(cut.reader, x, o.z, o.top, y);
    else for (let i = 0; i < D; i++) { let s = 0; const row = B + i * H; for (let h = 0; h < H; h++) s += th[row + h] * hid[h]; y[i] = s; }
    if (steer && steer.l === l && !(cut && cut.l === l && cut.mode === 'pull')) {
      const rd = steer.reader, j = steer.j; if (!(cut && cut.l === l && cut.mode === 'splice')) read(rd, x, o.z, o.top, steerY);
      const more = Math.max(0, steer.amt - o.z[j]); for (let i = 0; i < D; i++) y[i] += rd.sy * rd.th[oDm + i * N + j] * more;
    }
    for (let i = 0; i < D; i++) xn[i] = x[i] + y[i];
  }
  const xl = o.x[L]; let mx = -1e9, arg = 0;
  for (let v = 0; v < V; v++) { let s = th[oUb + v]; const row = oU + v * D; for (let i = 0; i < D; i++) s += th[row + i] * xl[i]; o.logits[v] = s; if (s > mx) { mx = s; arg = v; } }
  let z = 0; for (let v = 0; v < V; v++) { o.probs[v] = Math.exp(o.logits[v] - mx); z += o.probs[v]; } for (let v = 0; v < V; v++) o.probs[v] /= z;
  o.guess = arg; return o;
}

const steerY = new Float64Array(D);
const S = scratch(), gDev = new Float64Array(NP), dx = new Float64Array(D), dpre = new Float64Array(H);
// A few steps of growing: the device sees contexts as often as the stream shows them and is nudged toward the rules.
export function growDevice(dev, g, n, total = 900, batch = 96) {
  const th = dev.th; let loss = 0;
  for (let s = 0; s < n; s++) {
    gDev.fill(0); loss = 0;
    for (let b = 0; b < batch; b++) {
      const c = sampleCtx(g, dev.r), [t0, t1, t2] = unctx(c); run(dev, c, S);
      for (let v = 0; v < V; v++) { const tg = g.next[c * V + v], d = (S.probs[v] - tg) / batch; loss -= tg * Math.log(S.probs[v] + 1e-12) / batch; S.logits[v] = d; }
      dx.fill(0);
      for (let v = 0; v < V; v++) { const d = S.logits[v], row = oU + v * D; gDev[oUb + v] += d; for (let i = 0; i < D; i++) { gDev[row + i] += d * S.x[L][i]; dx[i] += d * th[row + i]; } }
      for (let l = L - 1; l >= 0; l--) {
        const A = oA(l), a = oa(l), B = oB(l), x = S.x[l], hid = S.hid[l], pre = S.pre[l];
        for (let h = 0; h < H; h++) { let d = 0; for (let i = 0; i < D; i++) { d += th[B + i * H + h] * dx[i]; gDev[B + i * H + h] += dx[i] * hid[h]; } dpre[h] = pre[h] > 0 ? d : 0; }
        for (let h = 0; h < H; h++) { const d = dpre[h]; if (!d) continue; gDev[a + h] += d; const row = A + h * D; for (let i = 0; i < D; i++) { gDev[row + i] += d * x[i]; dx[i] += d * th[row + i]; } }
      }
      for (let i = 0; i < D; i++) { gDev[i + D * t0] += dx[i]; gDev[i + D * (8 + t1)] += dx[i]; gDev[i + D * (16 + t2)] += dx[i]; }
    }
    const k = dev.steps / total, lr = .012 * (k < .7 ? 1 : Math.max(.15, 1 - (k - .7) / .3));
    adamStep(dev.opt, th, gDev, lr); dev.steps++;
  }
  return loss;
}

// How often the device's guess is the glyph that then arrives, over everything the stream does.
export function hitRate(dev, g, cut) {
  let acc = 0; const o = scratch();
  for (let c = 0; c < NCTX; c++) { if (g.p[c] < 1e-9) continue; run(dev, c, o, cut); acc += g.p[c] * g.next[c * V + o.guess]; }
  return acc;
}
// How surprised the device is by the stream, on average (lower is better).
export function lossOf(dev, g, cut) {
  let s = 0; const o = scratch();
  for (let c = 0; c < NCTX; c++) { if (g.p[c] < 1e-9) continue; run(dev, c, o, cut); for (let v = 0; v < V; v++) s -= g.p[c] * g.next[c * V + v] * Math.log(o.probs[v] + 1e-12); }
  return s;
}
// What goes into each module and what it adds, for every context: the traces a reader learns from.
export function traces(dev) {
  const X = [], Y = [], Hd = [], o = scratch();
  for (let l = 0; l < L; l++) { X.push(new Float64Array(NCTX * D)); Y.push(new Float64Array(NCTX * D)); Hd.push(new Float64Array(NCTX * H)); }
  for (let c = 0; c < NCTX; c++) { run(dev, c, o); for (let l = 0; l < L; l++) { X[l].set(o.x[l], c * D); Y[l].set(o.y[l], c * D); Hd[l].set(o.hid[l], c * H); } }
  return { X, Y, Hd };
}

// ---- the reader ----------------------------------------------------------------------------
// kind: 'trained' (both halves learn), 'noise-out' (decoder left as random directions), 'noise-in' (encoder left as
// random directions).
const oE = 0, oe = N * D, oDm = oe + N, oc = oDm + D * N, NR = oc + D;
export function makeReader(seed, kind, X, Y, g) {
  const r = mulberry(seed * 104729 + 7), th = new Float64Array(NR), mx = new Float64Array(D), my = new Float64Array(D);
  let pw = 0; for (let c = 0; c < NCTX; c++) { pw += g.p[c]; for (let i = 0; i < D; i++) { mx[i] += g.p[c] * X[c * D + i]; my[i] += g.p[c] * Y[c * D + i]; } }
  for (let i = 0; i < D; i++) { mx[i] /= pw; my[i] /= pw; }
  let vx = 0, vy = 0; for (let c = 0; c < NCTX; c++) for (let i = 0; i < D; i++) { vx += g.p[c] * (X[c * D + i] - mx[i]) ** 2; vy += g.p[c] * (Y[c * D + i] - my[i]) ** 2; }
  const sx = Math.sqrt(vx / pw) || 1, sy = Math.sqrt(vy / pw) || 1;
  // Random directions shaped like the data: each is a random mix of real traces.
  const dir = (M, mean, sc, out, at, stride) => { const v = new Float64Array(D); for (let q = 0; q < 6; q++) { const c = sampleCtx(g, r), w = gauss(r); for (let i = 0; i < D; i++) v[i] += w * (M[c * D + i] - mean[i]) / sc; } let n = 0; for (let i = 0; i < D; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; for (let i = 0; i < D; i++) out[at + i * stride] = v[i] / n; };
  for (let j = 0; j < N; j++) { dir(Y, my, sy, th, oDm + j, N); dir(X, mx, sx, th, oE + j * D, 1); }
  const frozen = new Uint8Array(NR);
  if (kind === 'noise-out') for (let i = 0; i < D * N; i++) frozen[oDm + i] = 1;
  if (kind === 'noise-in') for (let i = 0; i < N * D + N; i++) frozen[oE + i] = 1;
  return { th, kind, mx, my, sx, sy, frozen, opt: adam(NR), steps: 0, r, X, Y, g, lastFired: new Int32Array(N) };
}
// The reader's version of a module: fills z (lamp levels, zero unless lit), top (which lamps lit) and y.
export function read(rd, x, z, top, y) {
  const th = rd.th; z.fill(0); const a = rdA;
  for (let j = 0; j < N; j++) { let s = th[oe + j]; const row = oE + j * D; for (let i = 0; i < D; i++) s += th[row + i] * (x[i] - rd.mx[i]) / rd.sx; a[j] = s; }
  for (let k = 0; k < K; k++) { let bj = -1, bv = 0; for (let j = 0; j < N; j++) if (a[j] > bv) { bv = a[j]; bj = j; } top[k] = bj; if (bj >= 0) { z[bj] = bv; a[bj] = 0; } }
  for (let i = 0; i < D; i++) { let s = th[oc + i]; for (let k = 0; k < K; k++) { const j = top[k]; if (j >= 0) s += th[oDm + i * N + j] * z[j]; } y[i] = rd.my[i] + rd.sy * s; }
}
const rdA = new Float64Array(N), gR = new Float64Array(NR), rz = new Float64Array(N), rtop = new Int32Array(K), ry = new Float64Array(D), rerr = new Float64Array(D);
export function trainReader(rd, n, total = 500, batch = 96) {
  const th = rd.th, { X, Y, g } = rd; let loss = 0;
  for (let s = 0; s < n; s++) {
    gR.fill(0); loss = 0;
    for (let b = 0; b < batch; b++) {
      const c = sampleCtx(g, rd.r), x = X.subarray(c * D, c * D + D); read(rd, x, rz, rtop, ry);
      for (let i = 0; i < D; i++) { rerr[i] = (ry[i] - Y[c * D + i]) / rd.sy; loss += rerr[i] * rerr[i] / batch; }
      for (let i = 0; i < D; i++) gR[oc + i] += 2 * rerr[i] / batch;
      for (let k = 0; k < K; k++) {
        const j = rtop[k]; if (j < 0) continue; rd.lastFired[j] = rd.steps; let dz = 0;
        for (let i = 0; i < D; i++) { const e = 2 * rerr[i] / batch; gR[oDm + i * N + j] += e * rz[j]; dz += e * th[oDm + i * N + j]; }
        gR[oe + j] += dz; const row = oE + j * D; for (let i = 0; i < D; i++) gR[row + i] += dz * (x[i] - rd.mx[i]) / rd.sx;
      }
    }
    const k = rd.steps / total, lr = .03 * (k < .6 ? 1 : Math.max(.1, 1 - (k - .6) / .4));
    adamStep(rd.opt, th, gR, lr, rd.frozen); rd.steps++;
    if (rd.kind !== 'noise-out') for (let j = 0; j < N; j++) { let nrm = 0; for (let i = 0; i < D; i++) nrm += th[oDm + i * N + j] ** 2; nrm = Math.sqrt(nrm) || 1; for (let i = 0; i < D; i++) th[oDm + i * N + j] /= nrm; }
    // A lamp that has not lit for a while is pointed at something the reader still gets wrong.
    if (rd.kind === 'trained' && rd.steps % 50 === 0 && rd.steps < total * .8) for (let j = 0; j < N; j++) if (rd.steps - rd.lastFired[j] > 45) {
      let bc = 0, be = -1; for (let q = 0; q < 24; q++) { const c = sampleCtx(g, rd.r); read(rd, X.subarray(c * D, c * D + D), rz, rtop, ry); let e = 0; for (let i = 0; i < D; i++) e += (ry[i] - Y[c * D + i]) ** 2; if (e > be) { be = e; bc = c; } }
      read(rd, X.subarray(bc * D, bc * D + D), rz, rtop, ry); let nrm = 0, nx = 0;
      for (let i = 0; i < D; i++) { rerr[i] = Y[bc * D + i] - ry[i]; nrm += rerr[i] ** 2; nx += ((X[bc * D + i] - rd.mx[i]) / rd.sx) ** 2; } nrm = Math.sqrt(nrm) || 1; nx = Math.sqrt(nx) || 1;
      for (let i = 0; i < D; i++) { th[oDm + i * N + j] = rerr[i] / nrm; th[oE + j * D + i] = (X[bc * D + i] - rd.mx[i]) / rd.sx / nx; rd.opt.m[oE + j * D + i] = rd.opt.v[oE + j * D + i] = 0; }
      const sc = Math.max(1, 1.2 * Math.max(rz[rtop[0]] || 0, 0) / nx); for (let i = 0; i < D; i++) th[oE + j * D + i] *= sc;
      th[oe + j] = 0; rd.lastFired[j] = rd.steps;
    }
  }
  return loss;
}

// ---- what the lamps seem to mean ---------------------------------------------------------------
// A small library of plain statements about the last three glyphs. For each lamp, the statement that best matches
// when it lights is its description, and the fit is how well it matches: 50% is a coin flip, 100% is exact.
function library(g) {
  const out = [], sh = SHAPES, fl = FILLS, an = s => s;
  const add = (text, f, cost, grp, at = '') => { const b = new Uint8Array(NCTX); for (let c = 0; c < NCTX; c++) b[c] = f(c) ? 1 : 0; out.push({ text, b, cost, grp, at }); };
  const T = c => unctx(c), pos = ['the current glyph is', 'the glyph before was', 'the glyph two back was'];
  for (let k = 0; k < 3; k++) {
    for (let s = 0; s < 4; s++) add(`${pos[k]} a ${an(sh[s])}`, c => shapeOf(T(c)[k]) === s, 0, 's' + k, 'p' + k);
    for (let f = 0; f < 2; f++) add(`${pos[k]} ${fl[f]}`, c => fillOf(T(c)[k]) === f, 0, 'f' + k, 'p' + k);
    for (let t = 0; t < 8; t++) add(`${pos[k]} a ${fl[fillOf(t)]} ${sh[shapeOf(t)]}`, c => T(c)[k] === t, .01, 't' + k);
  }
  add('the last two glyphs share a shape', c => shapeOf(T(c)[0]) === shapeOf(T(c)[1]), 0, 'es');
  add('the last two glyphs differ in shape', c => shapeOf(T(c)[0]) !== shapeOf(T(c)[1]), 0, 'es');
  add('the last two glyphs share a fill', c => fillOf(T(c)[0]) === fillOf(T(c)[1]), 0, 'ef');
  add('the last two glyphs differ in fill', c => fillOf(T(c)[0]) !== fillOf(T(c)[1]), 0, 'ef');
  for (let s = 0; s < 4; s++) add(`a ${sh[s]} is due next`, c => g.wantShape[c] === s, 0, 'ns', 'n');
  for (let f = 0; f < 2; f++) add(`a ${fl[f]} glyph is due next`, c => g.wantFill[c] === f, 0, 'nf', 'n');
  for (let t = 0; t < 8; t++) add(`a ${fl[fillOf(t)]} ${sh[shapeOf(t)]} is due next`, c => g.wantShape[c] * 2 + g.wantFill[c] === t, .01, 'nt');
  const base = out.filter(p => p.cost === 0), n0 = base.length;
  for (let i = 0; i < n0; i++) for (let j = i + 1; j < n0; j++) {
    const p = base[i], q = base[j]; if (p.grp === q.grp || (p.at && p.at === q.at)) continue;
    const b = new Uint8Array(NCTX); let any = 0; for (let c = 0; c < NCTX; c++) { b[c] = p.b[c] & q.b[c]; any += b[c]; }
    if (any) out.push({ text: `${p.text} and ${q.text}`, b, cost: .03, grp: 'and' });
  }
  return out;
}
// Reads every context through the reader and sums up: lamp levels, how much of the module it accounts for, how
// much of its job it keeps when spliced in, and the best description of each lamp.
export function study(rd, dev, g, l) {
  const Z = new Float32Array(NCTX * N), z = new Float64Array(N), top = new Int32Array(K), y = new Float64Array(D), { X, Y } = rd;
  let err = 0, tot = 0; const rate = new Float64Array(N);
  for (let c = 0; c < NCTX; c++) {
    read(rd, X.subarray(c * D, c * D + D), z, top, y); Z.set(z, c * N);
    for (let i = 0; i < D; i++) { err += g.p[c] * (y[i] - Y[c * D + i]) ** 2; tot += g.p[c] * (Y[c * D + i] - rd.my[i]) ** 2; }
    for (let j = 0; j < N; j++) if (z[j] > 0) rate[j] += g.p[c];
  }
  const lib = rd.lib || (rd.lib = library(g)), lamps = [];
  for (let j = 0; j < N; j++) {
    const lamp = { j, rate: rate[j], fit: .5, text: '', peak: 0 };
    if (rate[j] > 1e-4 && rate[j] < 1 - 1e-4) {
      let best = -1, bi = -1;
      for (let q = 0; q < lib.length; q++) {
        const b = lib[q].b; let tp = 0, pp = 0; for (let c = 0; c < NCTX; c++) if (b[c]) { pp += g.p[c]; if (Z[c * N + j] > 0) tp += g.p[c]; }
        const sc = (tp / rate[j] + (1 - pp - (rate[j] - tp)) / (1 - rate[j])) / 2 - lib[q].cost; if (sc > best) { best = sc; bi = q; }
      }
      lamp.fit = best + lib[bi].cost; lamp.text = lib[bi].text;
    }
    for (let c = 0; c < NCTX; c++) if (g.p[c] > 2e-4 && Z[c * N + j] > lamp.peak) lamp.peak = Z[c * N + j];
    lamps.push(lamp);
  }
  let fit = 0, live = 0, named = 0; for (const q of lamps) if (q.text) { fit += q.fit; live++; if (q.fit >= .8) named++; }
  let zmax = 0; for (let i = 0; i < Z.length; i++) zmax = Math.max(zmax, Z[i]);
  // How much of the module's job the reader keeps when spliced in: 0 is as bad as leaving the module out, 1 is as
  // good as the module itself (measured on how surprised the device is by the stream).
  const own = lossOf(dev, g), out = lossOf(dev, g, { l, mode: 'pull' }), spl = lossOf(dev, g, { l, mode: 'splice', reader: rd });
  const keeps = Math.max(0, Math.min(1, (out - spl) / (out - own || 1)));
  return { Z, zmax, accounts: 1 - err / (tot || 1), lamps, fit: live ? fit / live : .5, live, named, keeps, hit: hitRate(dev, g, { l, mode: 'splice', reader: rd }) };
}
