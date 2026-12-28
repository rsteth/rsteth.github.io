// Mysterious Modular Device, building itself. Nothing here takes a tap or a drag: it turns slowly under fixed studio
// light while pieces drop onto a base brick, stands a moment, then every piece flies up and shrinks away at once, and
// it starts again with new ones. The footprint is six cells wide and two thick, and no piece leaves it. The page behind shows through.
import * as THREE from '../vendor/three.min.js';
import { makeGlyphs, pickFeature, buildFeature, buildSide, disposeGroup } from './parts.js';

const W = 6, T = 2, HMAX = 11, CH = .9, BASE_H = .45, GAP = .03, INSET = .035, RAD = .13, BEV = .05;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const inOut = k => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const outBack = k => { const c = 1.4; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
function hash(...n) { let h = 2166136261; for (const x of n) { h ^= x | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; }

// ---- finish: the 2015 original's four colours ---------------------------------
const SKIN = { mods: ['#2a69dd', '#f4c012', '#27a148', '#e2382b'], grey: '#a9adb3', dark: '#1a1c20', light: '#ecebe6', accent: '#e2382b', metal: '#cfd2d6', led: ['#ff4030', '#35d967', '#ffb400'], screenInk: '#9dffb0', screenBg: '#0f2a1d', rough: .36, metal_: 0, env: .9, sun: 2.3, hemi: .75 };

// ---- scene ---------------------------------------------------------------------
const canvas = document.getElementById('c'), still = matchMedia('(prefers-reduced-motion: reduce)');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (err) { try { frameElement.parentElement.remove(); } catch (e) { /* opened by itself: the page stays empty */ } throw err; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, .5, 400);
const root = new THREE.Group(); scene.add(root);

(function environment() {
  const s = new THREE.Scene(), geo = new THREE.SphereGeometry(60, 24, 12), col = [], p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 60, v = y > 0 ? lerp(.55, 1.15, y) : lerp(.55, .18, -y); col.push(v, v, v); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w, h, x, y, z, b) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(b, b, b), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(34, 20, 22, 30, 14, 5); panel(20, 30, -34, 14, -6, 2.2); panel(40, 8, 0, 10, -40, 1.6);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, .035).texture; pm.dispose();
})();

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, SKIN.hemi); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, SKIN.sun); sun.position.set(8, 17, 7); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -12; sun.shadow.camera.right = 12; sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12; sun.shadow.camera.far = 60;
sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 5; scene.add(sun);
// A soft shadow under the base is all the floor there is, and it comes and goes with the base.
let floor;
{
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 144; const c = cv.getContext('2d');
  c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = 26; c.shadowOffsetX = 600; c.fillRect(38 - 600, 38, 180, 68);
  const m = floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 256 / 180, T * 144 / 68).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));
  m.position.y = -.01; scene.add(m);
}

// ---- shared materials -----------------------------------------------------------
const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: .5, metalness: 0 }, o));
const dotTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 32; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 16, 9.5, 0, 7); c.fill(); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
const mat = {
  grey: std({ roughness: .55 }), dark: std({ roughness: .6 }), light: std({ roughness: .45 }), accent: std({ roughness: .4 }),
  metal: std({ roughness: .28, metalness: .95 }), screen: std({ color: 0x08090b, roughness: .07, metalness: .3 }),
  glass: std({ color: 0x0d1218, transparent: true, opacity: .42, roughness: .03, depthWrite: false }),
  keycap: std({ color: 0xffffff, roughness: .5 }), ledOff: std({ roughness: .4 }),
  led: [0, 1, 2].map(() => std({ roughness: .4, emissiveIntensity: 2.2 })),
  dots: std({ map: dotTex, alphaTest: .4, transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
};
const env = { ...mat, cam: camera.position, pressT: -10, t: 0, glyphs: makeGlyphs(1), skin: SKIN, screenInk: SKIN.screenInk, screenBg: SKIN.screenBg };

const pieces = new Set(), ghosts = [], dying = [];
let seed = 1, clock = 0, base = null;
for (const n of ['grey', 'dark', 'light', 'accent', 'metal']) mat[n].color.set(SKIN[n]);
mat.dots.color.copy(mat.dark.color); mat.ledOff.color.set(SKIN.dark).lerp(mat.grey.color, .35);
mat.led.forEach((m, i) => { m.color.set(SKIN.led[i]); m.emissive.copy(m.color); });
scene.environmentIntensity = SKIN.env;

// ---- the footprint: a grid of cells, 6 wide, 2 thick, HMAX high -----------------------
const grid = new Array(W * T * HMAX).fill(null);
const inside = (x, z, y) => x >= 0 && z >= 0 && y >= 0 && x < W && z < T && y < HMAX;
const at = (x, z, y) => (inside(x, z, y) ? grid[(y * T + z) * W + x] : null);
const solid = (x, z, y) => y < 0 || !!at(x, z, y); // the base counts as something to stand on
function mark(b, v) { for (let c = 0; c < b.h; c++) for (let q = 0; q < b.d; q++) for (let a = 0; a < b.w; a++) grid[((b.y + c) * T + b.z + q) * W + b.x + a] = v; }
function fits(x, z, y, w, d, h) {
  if (x < 0 || z < 0 || y < 0 || x + w > W || z + d > T || y + h > HMAX) return false;
  for (let c = 0; c < h; c++) for (let q = 0; q < d; q++) for (let a = 0; a < w; a++) if (grid[((y + c) * T + z + q) * W + x + a]) return false;
  return true;
}
const colTop = (x, z) => { let y = HMAX; while (y > 0 && !at(x, z, y - 1)) y--; return y; }; // first free cell above everything in a column
const towerTop = () => { let t = 0; for (const p of pieces) t = Math.max(t, p.b.y + p.b.h); return t; };
// Sizes a piece can take: width, thickness, height in cells, and how often. None is wider than the footprint.
const SIZES = [[1, 1, 1, 1], [2, 1, 1, 2.2], [3, 1, 1, 2.4], [4, 1, 1, 1.3], [1, 2, 1, 1.4], [2, 2, 1, 3], [3, 2, 1, 3], [4, 2, 1, 1.8], [6, 2, 1, .7], [1, 1, 2, .7], [2, 1, 2, 1.8], [3, 1, 2, 1], [1, 2, 2, .9], [2, 2, 2, 2.2], [3, 2, 2, 1.6]];

// ---- one piece ---------------------------------------------------------------------
const SEG = 5, RING = 4 * (SEG + 1), NV = 1 + RING * 5;
const boxIndex = (() => {
  const idx = [];
  for (let k = 0; k < RING; k++) idx.push(0, 1 + (k + 1) % RING, 1 + k);
  const strip = (o1, o2) => { for (let k = 0; k < RING; k++) { const a = o1 + k, b = o1 + (k + 1) % RING, c = o2 + k, d = o2 + (k + 1) % RING; idx.push(a, b, c, b, d, c); } };
  strip(1 + RING, 1 + 2 * RING); strip(1 + 3 * RING, 1 + 4 * RING);
  return idx;
})();
function writeBox(P, N, w, d, h, r, b) {
  r = Math.max(.002, Math.min(r, w / 2 - .001, d / 2 - .001)); b = Math.min(b, h * .5, r * .9); const ri = Math.max(r - b, .001);
  const set = (v, x, y, z, nx, ny, nz) => { v *= 3; P[v] = x; P[v + 1] = y; P[v + 2] = z; N[v] = nx; N[v + 1] = ny; N[v + 2] = nz; };
  set(0, 0, h, 0, 0, 1, 0);
  let k = 0;
  for (let q = 0; q < 4; q++) {
    const cx = (q === 0 || q === 3 ? 1 : -1) * (w / 2 - r), cz = (q < 2 ? 1 : -1) * (d / 2 - r);
    for (let s = 0; s <= SEG; s++, k++) {
      const a = (q + s / SEG) * Math.PI / 2, c = Math.cos(a), n = Math.sin(a), xo = cx + r * c, zo = cz + r * n, xi = cx + ri * c, zi = cz + ri * n;
      set(1 + k, xi, h, zi, 0, 1, 0);
      set(1 + RING + k, xi, h, zi, c * .7071, .7071, n * .7071); set(1 + 2 * RING + k, xo, h - b, zo, c * .7071, .7071, n * .7071);
      set(1 + 3 * RING + k, xo, h - b, zo, c, 0, n); set(1 + 4 * RING + k, xo, 0, zo, c, 0, n);
    }
  }
}

class Piece {
  constructor(b) {
    this.b = b; this.ci = 0; this.anim = null;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    this.geo.setIndex(boxIndex);
    this.mat = std({ roughness: SKIN.rough, metalness: SKIN.metal_ });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.g = new THREE.Group(); this.g.userData.mod = this; this.g.add(this.mesh);
    this.att = {}; this.plan = {}; this.partsK = 0; this.partsAt = 0;
    this.cur = this.target(); this.cur.h = 0; this.col = this.mat.color;
    this.env = Object.create(env); this.env.mod = this.mat; this.env.inkOn = new THREE.Color();
    root.add(this.g);
  }
  target() {
    const b = this.b; if (b.base) return { x: 0, z: 0, w: W, d: T, y: 0, h: BASE_H - GAP };
    return { x: b.x + b.w / 2 - W / 2, z: b.z + b.d / 2 - T / 2, w: b.w - 2 * INSET, d: b.d - 2 * INSET, y: BASE_H + b.y * CH, h: b.h * CH - GAP };
  }
  go(from, toCol, dur, delay = 0, rise = false, arc = null) {
    this.anim = { f: from, t: this.target(), fc: from.c ? from.c.clone() : this.col.clone(), tc: toCol ? new THREE.Color(toCol) : this.col.clone(), t0: clock + delay, dur, rise, arc };
    this.step(clock);
  }
  // One attachment per place on the piece: front, back, top, edge. It is rebuilt only when what it should be changes.
  set(slot, sig, make) {
    const a = this.att[slot]; if ((a ? a.sig : '') === (sig || '')) return;
    if (a) { this.g.remove(a.o.g); if (this.partsK > 0) fade(this, a.o.g); else disposeGroup(a.o.g); delete this.att[slot]; }
    if (!sig) return;
    this.env.inkOn.set(new THREE.Color(SKIN.mods[this.ci]).getHSL({}).l > .5 ? '#101214' : '#f4f2ec');
    const o = make(); o.g.scale.setScalar(Math.max(.0001, this.partsK)); this.g.add(o.g); this.att[slot] = { sig, o };
  }
  step(now) {
    const a = this.anim, c = this.cur, dt = now - (this._last ?? now); this._last = now;
    if (a) {
      const k = clamp((now - a.t0) / a.dur, 0, 1), e = inOut(k), eh = a.rise ? outBack(k) : e, s = a.arc ? Math.sin(Math.PI * e) : 0;
      c.x = lerp(a.f.x, a.t.x, e) + (a.arc ? a.arc.x * s : 0); c.z = lerp(a.f.z, a.t.z, e) + (a.arc ? a.arc.z * s : 0);
      c.w = lerp(a.f.w, a.t.w, e); c.d = lerp(a.f.d, a.t.d, e); c.y = lerp(a.f.y, a.t.y, e) + (a.arc ? a.arc.y * s : 0); c.h = Math.max(0, lerp(a.f.h, a.t.h, eh));
      this.col.lerpColors(a.fc, a.tc, e);
      if (k >= 1) { this.anim = null; this.geo.boundingSphere = null; }
      writeBox(this.geo.attributes.position.array, this.geo.attributes.normal.array, c.w, c.d, Math.max(c.h, .001), RAD, BEV);
      this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true; if (!this.anim) this.geo.computeBoundingSphere();
      this.g.position.set(c.x, c.y, c.z);
    }
    const want = (this.partsK > 0 || (!this.anim && now >= this.partsAt)) ? 1 : 0;
    if (this.partsK !== want) {
      this.partsK = want ? Math.min(1, this.partsK + dt * 3.2) : Math.max(0, this.partsK - dt * 8);
      const s = Math.max(.0001, want ? outBack(this.partsK) : this.partsK);
      for (const k in this.att) this.att[k].o.g.scale.setScalar(s);
    }
  }
  tick(t, dt) { for (const k in this.att) { const o = this.att[k].o; if (o.tick) o.tick(t, dt); } }
  destroy() { for (const k in this.att) disposeGroup(this.att[k].o.g); this.att = {}; root.remove(this.g); this.geo.dispose(); this.mat.dispose(); }
}

// ---- rules: colour and parts ----------------------------------------------------------
function pickColour(p) {
  const b = p.b, taken = new Set(), see = n => { if (n && n !== p) taken.add(n.ci); };
  for (let c = 0; c < b.h; c++) for (let q = 0; q < b.d; q++) { see(at(b.x - 1, b.z + q, b.y + c)); see(at(b.x + b.w, b.z + q, b.y + c)); }
  for (let c = 0; c < b.h; c++) for (let a = 0; a < b.w; a++) { see(at(b.x + a, b.z - 1, b.y + c)); see(at(b.x + a, b.z + b.d, b.y + c)); }
  for (let q = 0; q < b.d; q++) for (let a = 0; a < b.w; a++) { see(at(b.x + a, b.z + q, b.y - 1)); see(at(b.x + a, b.z + q, b.y + b.h)); }
  if (b.y === 0 && base) taken.add(base.ci);
  const start = Math.floor(hash(seed, b.x * 64 + b.z, b.y * 64 + b.w * 16 + b.d * 4 + b.h, 77) * 4);
  for (let k = 0; k < 4; k++) if (!taken.has((start + k) % 4)) return (start + k) % 4;
  return start;
}
// What a piece will carry is settled when it is made: a part on each end that shows on the front or back of the
// slab, sometimes one on top (it shows only while nothing sits on the piece) and sometimes one on an outer edge.
function makePlan(p, used) {
  const b = p.b, uid = (hash(seed, b.x * 64 + b.z, b.y, b.w * 16 + b.d * 4 + b.h) * 1e9) | 0, plan = { seed: uid };
  const take = (w, h, salt, wall) => { const n = pickFeature(w, h, hash(seed, uid, salt), used, wall); used[n] = (used[n] || 0) + 1; return n; };
  const screen = () => { used.screen = (used.screen || 0) + 1; return 'screen'; }; // screens are the commonest thing on an end
  if (b.z + b.d === T) plan.front = hash(seed, uid, 9) < .27 ? screen() : take(b.w, b.h, 3, true);
  if (b.z === 0 && (b.d === 1 || hash(seed, uid, 4) < .7)) plan.back = hash(seed, uid, 10) < .1 ? screen() : take(b.w, b.h, 5, true);
  if (hash(seed, uid, 6) < .55) plan.top = take(b.w, b.d, 7, false);
  const hs = hash(seed, uid, 8); plan.edge = hs < .3 ? 'wheel' : hs < .64 ? 'nub' : null;
  plan.edgeSide = b.x + b.w === W && (b.x !== 0 || hs * 97 % 1 < .5) ? 0 : b.x === 0 ? 2 : -1;
  return plan;
}
function countParts() { const u = {}; for (const p of pieces) for (const k of ['front', 'back', 'top']) if (p.plan[k]) u[p.plan[k]] = (u[p.plan[k]] || 0) + 1; return u; }
function refreshParts() {
  for (const p of [...pieces].sort((a, b) => a.b.y - b.b.y || a.b.x - b.b.x)) {
    const b = p.b, pl = p.plan, t = p.target();
    p.set('front', pl.front ? 'f' + pl.front : '', () => buildSide('face', p.env, 1, t.w, t.d, t.h, pl.seed + 1, { name: pl.front }));
    p.set('back', pl.back ? 'b' + pl.back : '', () => buildSide('face', p.env, 3, t.w, t.d, t.h, pl.seed + 2, { name: pl.back }));
    let bare = !!pl.top; for (let q = 0; q < b.d && bare; q++) for (let a = 0; a < b.w; a++) if (at(b.x + a, b.z + q, b.y + b.h)) { bare = false; break; }
    p.set('top', bare ? 't' + pl.top : '', () => { const f = buildFeature(pl.top, p.env, t.w - .3, t.d - .3, pl.seed + 3); f.g.position.y = t.h; return f; });
    const kind = pl.edgeSide >= 0 ? pl.edge : null;
    p.set('edge', kind ? kind + pl.edgeSide : '', () => buildSide(kind, p.env, pl.edgeSide, t.w, t.d, t.h, pl.seed + 4));
  }
}

// ---- changing the device -----------------------------------------------------------------
const fade = (p, g) => { g.position.add(p.g.position); root.add(g); dying.push({ g, k: 1 }); }; // an old part shrinks away where it stands
function addPiece(b) {
  const p = new Piece(b); pieces.add(p); mark(b, p); p.ci = pickColour(p); p.plan = makePlan(p, countParts()); p.col.set(SKIN.mods[p.ci]);
  const t = p.target(); p.go({ ...t, y: t.y + 1.4 }, null, .7, 0, true); p.partsAt = clock + .6;
}
// The way out: everything lets go at once, the top a moment before the rest, and rushes up, shrinking to nothing.
function flourish() {
  for (const p of [...pieces, base]) {
    const c = p.cur, up = c.y / (HMAX * CH), r = () => Math.random() - .5;
    p.fly = { t0: clock + (1 - up) * .32 + Math.random() * .1, dur: .62 + Math.random() * .2, x: c.x * .25 + r() * 1.4, z: c.z * .5 + r() * 1.4, y: 3.2 + (1 - up) * 4.5, turn: r() * 2.4, tilt: r() * 1.2 };
    ghosts.push(p);
  }
  pieces.clear(); grid.fill(null); base = null;
}
function flyStep(p) {
  const f = p.fly, k = clamp((clock - f.t0) / f.dur, 0, 1), rise = k * k, s = Math.max(.0001, 1 - k * k * (3 - 2 * k)), c = p.cur;
  p.g.scale.setScalar(s); p.g.rotation.set(f.tilt * rise, f.turn * rise, 0);
  p.g.position.set(c.x + f.x * rise, c.y + f.y * rise + c.h / 2 * (1 - s), c.z + f.z * rise);
  return k >= 1;
}
// A piece for an open spot: the spot first drops until it rests on something, then the piece is whatever size the
// room there allows. A single cell always fits, so below the height limit there is always something to place.
function placeAt(x, z, y) {
  if (!inside(x, z, Math.min(y, HMAX - 1)) || at(x, z, Math.min(y, HMAX - 1))) return;
  y = Math.min(y, HMAX - 1); while (y > 0 && !at(x, z, y - 1)) y--;
  const can = []; let sum = 0;
  // Wide pieces are welcome across two or three smaller ones, and full-depth pieces across both halves, wherever
  // they fit. A piece that would hang over a gap is less likely the less of it has something underneath.
  for (const [w, d, h, wt] of SIZES) {
    const opts = [];
    for (let x0 = x - w + 1; x0 <= x; x0++) {
      const z0 = d === 2 ? 0 : z; if (!fits(x0, z0, y, w, d, h)) continue;
      let rest = 0; for (let q = 0; q < d; q++) for (let a = 0; a < w; a++) if (solid(x0 + a, z0 + q, y - 1)) rest++;
      const f = rest / (w * d); opts.push([x0, z0, w, d, h, (f === 1 ? 1 : f >= .5 ? .6 : .15 * f) * Math.pow(w * d, .6)]);
    }
    for (const o of opts) { o[5] *= wt / opts.length; can.push(o); sum += o[5]; }
  }
  if (!can.length) return;
  let r = Math.random() * sum, c = can[can.length - 1]; for (const q of can) { r -= q[5]; if (r <= 0) { c = q; break; } }
  addPiece({ x: c[0], z: c[1], y, w: c[2], d: c[3], h: c[4] });
}
// Where the device would put a piece itself: one of the lowest columns, so it fills out before it climbs.
function lowSpot() {
  let best = null, bs = 1e9;
  for (let x = 0; x < W; x++) for (let z = 0; z < T; z++) { const y = colTop(x, z); if (y >= HMAX) continue; const s = y + Math.random() * 2.2; if (s < bs) { bs = s; best = [x, z, y]; } }
  return best;
}
function growOne() { const c = lowSpot(); if (c) { placeAt(c[0], c[1], c[2]); refreshParts(); } return !!c; }

// ---- the cycle: build, stand, a quick flourish, start again ---------------------------------------
const PACE = { add: .85, stand: 4, gone: 1.9 }; // seconds
let act = 'add', nextAt = 0, goal = 0; // how many cells high this one gets
function begin() {
  seed = 1 + ((Math.random() * 1e6) | 0); env.glyphs = makeGlyphs(seed); goal = 9 + ((Math.random() * 2) | 0);
  setBase(); act = 'add'; nextAt = clock + 1.1;
}
function setBase() {
  base = new Piece({ base: true, x: 0, z: 0, y: -1, w: W, d: T, h: 1 }); base.ci = Math.floor(hash(seed, 1) * 4); base.col.set(SKIN.mods[base.ci]);
  base.go({ ...base.target(), h: 0 }, null, .7, 0, true); base.partsAt = clock + .7;
  base.set('front', 'lamps', () => buildSide('face', base.env, 1, W, T, BASE_H - GAP, seed, { name: 'lamps' }));
}
function play() {
  if (clock < nextAt) return;
  if (act === 'add') { if (towerTop() < goal && growOne()) nextAt = clock + PACE.add; else { act = 'take'; nextAt = clock + PACE.stand; } }
  else if (base) { flourish(); nextAt = clock + PACE.gone; }
  else begin();
}

// ---- camera: it holds still for the whole cycle, framed for the full height -----------------------
const AZ0 = .6, TURN = Math.PI * 2 / 48, POL = 1.27, SUN_R = Math.hypot(8, 7), SUN_OFF = Math.atan2(8, 7) - AZ0; // one turn in 48 seconds
let az = AZ0, dist = 30;
// The light and its reflections stay where they are on screen, so what you see is the device turning under fixed light.
function placeCamera() {
  sun.position.set(Math.sin(az + SUN_OFF) * SUN_R, 17, Math.cos(az + SUN_OFF) * SUN_R); scene.environmentRotation.y = az - AZ0;
  const s = Math.sin(POL), ty = (BASE_H + HMAX * CH) * .47;
  camera.position.set(dist * s * Math.sin(az), ty + dist * Math.cos(POL), dist * s * Math.cos(az)); camera.lookAt(0, ty, 0);
}
function resize() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = 24; camera.updateProjectionMatrix();
  const v = Math.tan(camera.fov * Math.PI / 360); dist = Math.max(3.7 / (v * camera.aspect), 6.1 / v) + 2;
  if (!raf) draw();
}

// ---- loop -------------------------------------------------------------------------------------
let raf = 0, prev = 0, onScreen = false;
function advance(dt) {
  clock += dt; env.t = clock; play();
  for (const p of base ? [base, ...pieces] : []) { p.step(clock); if (p.partsK > .5) p.tick(clock, dt); }
  for (let i = ghosts.length - 1; i >= 0; i--) { const g = ghosts[i]; if (flyStep(g)) { g.destroy(); ghosts.splice(i, 1); } }
  floor.material.opacity = clamp(floor.material.opacity + dt * (base ? 1.6 : -3), 0, 1);
  for (let i = dying.length - 1; i >= 0; i--) { const d = dying[i]; d.k -= dt * 4; if (d.k <= 0) { root.remove(d.g); disposeGroup(d.g); dying.splice(i, 1); } else d.g.scale.setScalar(d.k); }
}
function draw() { placeCamera(); renderer.render(scene, camera); }
function frame(now) {
  const dt = Math.min(.05, (now - prev) / 1000); prev = now; az -= TURN * dt; advance(dt); draw();
  raf = requestAnimationFrame(frame);
}
// It runs only while it is on screen. With reduced motion it is one still picture: a finished device, not turning.
function run() {
  cancelAnimationFrame(raf); raf = 0;
  if (still.matches) { for (let i = 0; i < 4000 && !(act === 'take' && towerTop() >= goal && clock > nextAt - 2); i++) advance(.05); draw(); }
  else if (onScreen) { prev = performance.now(); raf = requestAnimationFrame(frame); }
}
begin(); resize();
new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; run(); }).observe(canvas);
still.addEventListener('change', run); addEventListener('resize', resize);
window.mmd = { renderer, get state() { return { act, n: pieces.size, goal, clock, az, raf, top: towerTop() }; }, advance, draw };
