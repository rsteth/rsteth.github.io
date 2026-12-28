// Mysterious Modular Device, read. A second take on the device, about reading it.
// The device is a column of modules that grows itself in the page (mind.js trains it): it watches a stream of glyphs
// and guesses the next one. A reader clips onto one module and shows its tangle of numbers as a row of lamps.
// Holding a lamp switches it on by hand, so you can watch what it does to the guess.
// This file draws the device and the bench instrument and handles touch. The arithmetic is all in mind.js; the parts
// on the modules come from parts.js, the same library the tower version uses.
import * as THREE from '../vendor/three.min.js';
import { makeGlyphs, pickFeature, buildFeature, buildSide, disposeGroup } from './parts.js';
import * as M from './mind.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const outCubic = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
const ease = (cur, to, dt, k = 8) => cur + (to - cur) * Math.min(1, dt * k);
function hash(...n) { let h = 2166136261; for (const x of n) { h ^= x | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; }
const pct = v => Math.round(clamp(v, 0, 1) * 100) + '%';

// ---- finishes (the tower version's four) ------------------------------------------------
const SKINS = [
  { bg: '#efefec', ink: '#15171b', shadow: .2, mods: ['#2a69dd', '#f4c012', '#27a148', '#e2382b'], grey: '#a9adb3', dark: '#1a1c20', light: '#ecebe6', accent: '#e2382b', metal: '#cfd2d6', led: ['#ff4030', '#35d967', '#ffb400'], screenInk: '#9dffb0', lamp: '#ffb400', rough: .36, metal_: 0, env: .9, sun: 2.3, hemi: .75 },
  { bg: '#0b0b0d', ink: '#e9e7e2', shadow: .55, mods: ['#1b1c20', '#26272c', '#141518', '#303137'], grey: '#3f4147', dark: '#050506', light: '#55575e', accent: '#ff2a1f', metal: '#777a80', led: ['#ff2a1f', '#ff2a1f', '#ff5236'], screenInk: '#d9d6cf', lamp: '#ff2a1f', rough: .4, metal_: .45, env: 1.5, sun: 2.6, hemi: .35 },
  { bg: '#d8e1db', ink: '#1c2925', shadow: .2, mods: ['#f3f1e9', '#b3d5c5', '#e4dfd2', '#82b7a3'], grey: '#bcc2ba', dark: '#25302c', light: '#fbfaf5', accent: '#ff6a33', metal: '#d3d7d3', led: ['#ff6a33', '#39d98a', '#ffd23f'], screenInk: '#b9ffe0', lamp: '#ff6a33', rough: .5, metal_: 0, env: .9, sun: 2.1, hemi: .8 },
  { bg: '#2a2c30', ink: '#f1efea', shadow: .45, mods: ['#ff6714', '#d4d5d8', '#eecb18', '#3b3e44'], grey: '#878b92', dark: '#121316', light: '#e8e8ea', accent: '#ff6714', metal: '#b6b9be', led: ['#ff6714', '#7dff9b', '#ffe14d'], screenInk: '#cfe6ff', lamp: '#ffd27a', rough: .72, metal_: 0, env: .8, sun: 2.4, hemi: .5 },
];

// ---- glyphs: four shapes, each solid or hollow ---------------------------------------------
function glyph2d(c, tok, x, y, s, col, lw) {
  const sh = tok >> 1, hollow = tok & 1, k = hollow ? s - lw : s; c.beginPath();
  if (sh === 0) c.arc(x, y, k * .5, 0, 6.2832);
  else if (sh === 1) { const r = k * .58; c.moveTo(x, y - r * .92); c.lineTo(x + r, y + r * .74); c.lineTo(x - r, y + r * .74); c.closePath(); }
  else if (sh === 2) c.rect(x - k * .43, y - k * .43, k * .86, k * .86);
  else c.rect(x - k * .6, y - k * .2, k * 1.2, k * .4);
  if (hollow) { c.lineWidth = lw; c.strokeStyle = col; c.lineJoin = 'round'; c.stroke(); } else { c.fillStyle = col; c.fill(); }
}
const glyphName = t => `${M.FILLS[t & 1]} ${M.SHAPES[t >> 1]}`;

// ---- scene ---------------------------------------------------------------------------------
const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('c'), statusEl = $('status');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (err) { statusEl.textContent = 'This browser would not start 3D drawing (WebGL), so the device cannot be shown.'; throw err; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(SKINS[2].bg);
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

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, .75); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(7, 17, 9); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -9; sun.shadow.camera.right = 9; sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9; sun.shadow.camera.far = 60;
sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 5; scene.add(sun);
const groundMat = new THREE.ShadowMaterial({ opacity: .2 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), groundMat); ground.receiveShadow = true; scene.add(ground);

const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: .5, metalness: 0 }, o));
const dotTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 32; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.beginPath(); c.arc(16, 16, 9.5, 0, 7); c.fill(); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
const mat = {
  grey: std({ roughness: .55 }), dark: std({ roughness: .6 }), light: std({ roughness: .45 }), accent: std({ roughness: .4 }),
  metal: std({ roughness: .28, metalness: .95 }), screen: std({ color: 0x08090b, roughness: .07, metalness: .3 }),
  glass: std({ color: 0x0d1218, transparent: true, opacity: .42, roughness: .03, depthWrite: false }),
  keycap: std({ color: 0xffffff, roughness: .5 }), ledOff: std({ roughness: .4 }),
  led: [0, 1, 2].map(() => std({ roughness: .4, emissiveIntensity: 2.2 })),
  dots: std({ map: dotTex, alphaTest: .4, transparent: true, roughness: 1 }),
};
const env = { ...mat, cam: camera.position, pressT: -10, t: 0, glyphs: makeGlyphs(1), skin: SKINS[2], screenInk: SKINS[2].screenInk };
const unitBox = new THREE.BoxGeometry(1, 1, 1), unitPlane = new THREE.PlaneGeometry(1, 1);

// ---- the column ----------------------------------------------------------------------------
// Five modules: the intake at the bottom shows the glyph going in, three modules do the work, the display on top
// shows the guess. The three middle ones wear a board of 24 lights, three rows of eight like the reader's panel.
// Square lights are the module's own 24 numbers, live: the light given off is in proportion to the number, on one scale
// for all three modules, and a dark one is exactly zero. With the reader spliced in, the module's own numbers are out
// of use, so round lights in the lamp colour take over, laid out as on the panel.
// It is built a little wider where the panel is short, on a phone, so it still fills a good part of the width.
const MW = innerWidth < 860 ? 4.1 : 3.25, MDp = 2.05, GAPY = .04, HS = [.74, 1.32, 1.32, 1.32, .9], Y0 = [];
{ let y = 0; for (const h of HS) { Y0.push(y); y += h + GAPY; } }
const PULL = MW * .43, TOTAL = Y0[4] + HS[4];
function bodyGeo(h) {
  const bs = .05, r = .2, w = MW - 2 * bs, d = MDp - 2 * bs, x = -w / 2, y = -d / 2, s = new THREE.Shape();
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bs, bevelEnabled: true, bevelThickness: bs, bevelSize: bs, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, bs); g.rotateX(-Math.PI / 2); return g;
}
const BW = MW - .36, BH = .96, BY = .58, STEP = (BW - .14) / 8, ledGeo = new THREE.BoxGeometry(STEP * .62, .21, .03), lampGeo = new THREE.CylinderGeometry(.115, .115, .03, 20).rotateX(Math.PI / 2), tmpM = new THREE.Matrix4(), tmpC = new THREE.Color(), cOff = new THREE.Color(), cRaw = new THREE.Color(), cLamp = new THREE.Color();
const FZ = MDp / 2;
class Mod {
  constructor(i) {
    this.i = i; this.h = HS[i]; this.g = new THREE.Group(); this.mat = std({ roughness: .5 });
    this.body = new THREE.Mesh(bodyGeo(this.h), this.mat); this.body.castShadow = this.body.receiveShadow = true; this.body.userData.mod = this; this.g.add(this.body);
    this.env = Object.create(env); this.env.mod = this.mat; this.env.inkOn = new THREE.Color();
    this.partG = new THREE.Group(); this.g.add(this.partG); this.parts = [];
    this.rise = 0; this.placed = false; this.out = 0; this.bump = 0; this.pulsed = true; this.g.visible = false;
    const plate = (w, hh, y = this.h / 2) => { const p = new THREE.Mesh(unitBox, mat.dark); p.scale.set(w, hh, .03); p.position.set(0, y, FZ + .004); this.g.add(p); };
    if (i >= 1 && i <= 3) {
      plate(BW, BH, BY);
      [this.own, this.lamps] = [ledGeo, lampGeo].map(geo => {
        const b = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), 24);
        for (let k = 0; k < 24; k++) { tmpM.makeTranslation((k % 8 - 3.5) * STEP, BY + (1 - (k / 8 | 0)) * .3, FZ + .022); b.setMatrixAt(k, tmpM); b.setColorAt(k, tmpC.set(0x111111)); }
        this.g.add(b); return b;
      });
    } else {
      const s = Math.min(.5, this.h - .2); plate(s + .12, s + .1);
      const cv = document.createElement('canvas'); cv.width = cv.height = 96; this.cv = cv; this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(unitPlane, new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })); m.scale.set(s, s, 1); m.position.set(0, this.h / 2, FZ + .021); this.g.add(m);
      this.show(-1);
    }
    root.add(this.g);
  }
  show(tok) { const c = this.cv.getContext('2d'); c.fillStyle = '#08090b'; c.fillRect(0, 0, 96, 96); if (tok >= 0) glyph2d(c, tok, 48, 48, 54, env.screenInk, 8); this.tex.needsUpdate = true; }
  paint(levels, reader = false) {
    const b = reader ? this.lamps : this.own; this.own.visible = !reader; this.lamps.visible = reader;
    for (let k = 0; k < 24; k++) b.setColorAt(k, tmpC.copy(cOff).lerp(reader ? cLamp : cRaw, levels ? clamp(levels[k], 0, 1) : 0)); b.instanceColor.needsUpdate = true;
  }
  dress(seed) {
    disposeGroup(this.partG); this.partG.clear(); this.parts = [];
    const i = this.i, add = p => { this.partG.add(p.g); this.parts.push(p); };
    const side = hash(seed, i, 1) < .5 ? 0 : 2, kind = ['face', 'face', 'wheel', 'nub', 'face'][(hash(seed, i, 2) * 5) | 0];
    const name = kind === 'face' ? pickFeature(2, 1, hash(seed, i, 3), dressUsed, true) : null; if (name) dressUsed[name] = (dressUsed[name] || 0) + 1;
    add(buildSide(kind, this.env, side, MW, MDp, this.h, (hash(seed, i, 4) * 1e9) | 0, { name, drop: Y0[i] }));
    if (i === 0) add(buildSide('cable', this.env, 3, MW, MDp, this.h, (hash(seed, i, 5) * 1e9) | 0, { drop: 0 }));
    if (i === 4) { const top = ['antenna', 'eyes', 'dial', 'fan', 'meter', 'toggles'][(hash(seed, 6) * 6) | 0], f = buildFeature(top, this.env, 1.1, 1.1, (hash(seed, 7) * 1e9) | 0); f.g.position.set(hash(seed, 8) < .5 ? -.8 : .8, this.h, 0); topPart = Math.max(.1, new THREE.Box3().setFromObject(f.g).max.y - this.h, top === 'antenna' ? 1 : 0); add(f); }
  }
}
let dressUsed = {};
const mods = HS.map((_, i) => new Mod(i));

// The reader's clip: a band round the top of the module it is on, and a lead that runs off toward the bench.
const collar = new THREE.Group(); let collarOn = null, leadKey = '', lead = null;
{
  const bar = (w, d, x, z) => { const m = new THREE.Mesh(unitBox, mat.accent); m.scale.set(w, .07, d); m.position.set(x, 0, z); m.castShadow = true; collar.add(m); };
  bar(MW + .16, .05, 0, FZ + .055); bar(MW + .16, .05, 0, -FZ - .055); bar(.05, MDp + .16, MW / 2 + .055, 0); bar(.05, MDp + .16, -MW / 2 - .055, 0);
  const clip = new THREE.Mesh(unitBox, mat.dark); clip.scale.set(.16, .2, .34); clip.position.set(MW / 2 + .1, 0, FZ - .34); clip.castShadow = true; collar.add(clip);
}
function placeCollar(m) {
  if (collarOn !== m) { collarOn?.g.remove(collar); m.g.add(collar); collarOn = m; collar.position.set(0, m.h - .15, 0); collar.scale.setScalar(1.12); }
  const wy = m.g.position.y, key = m.i + ':' + wy.toFixed(3);
  if (key === leadKey) return; leadKey = key;
  if (lead) { collar.remove(lead); lead.geometry.dispose(); }
  const x = MW / 2 + .16, z = FZ - .34, fl = -(wy + m.h - .15) + .05;
  const pts = [[x, 0, z], [x + .32, -.04, z + .12], [x + .6, fl * .5, z + .5], [x + .7, fl, z + 1.1], [x + .45, fl, z + 2.4], [x - .5, fl, z + 4.2], [x - 1.6, fl, z + 7.5]].map(p => new THREE.Vector3(...p));
  lead = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, .04, 6), mat.dark); lead.castShadow = true; collar.add(lead);
}

// ---- state ---------------------------------------------------------------------------------
const KEY = 'mmd-reader-1', GROW = 900, RSTEPS = 500, KINDS = ['trained', 'noise-out', 'noise-in'], MODES = ['listen', 'splice', 'pull'];
let S = { seed: 1, skin: 2, l: 1, kind: 'trained', mode: 'listen' };
let G, dev, tr = null, growing = true, hitBase = 1 / 8, growTick = 0, readers = {}, rdr = null, pullHits = [];
let ctx = [0, 0, 0], ctxId = 0, hist = [], sel = -1, streamR = Math.random;
const clean = M.scratch(), cur = M.scratch(), zCur = new Float64Array(M.N), topCur = new Int32Array(M.K).fill(-1), yHat = new Float64Array(M.D);
let missed = 0, lit = false, zRef = 1, hold = -1;
const plain = M.scratch(), resNow = new Float32Array(M.D), resPrev = new Float32Array(M.D);
let top = 1; // the largest number any of the three modules produces: full brightness, and the top of the scope
const rawNow = new Float32Array(M.H), rawPrev = new Float32Array(M.H), rawHist = [];
let clock = 0, nextAt = .6, pulseAt = -10, slideAt = -10, note = '', noteUntil = 0, skin = SKINS[2];

function applySkin(i) {
  skin = SKINS[i]; env.skin = skin; env.screenInk = skin.screenInk;
  scene.background.set(skin.bg); groundMat.opacity = skin.shadow; scene.environmentIntensity = skin.env; sun.intensity = skin.sun; hemi.intensity = skin.hemi;
  for (const n of ['grey', 'dark', 'light', 'accent', 'metal']) mat[n].color.set(skin[n]);
  mat.dots.color.copy(mat.dark.color); mat.ledOff.color.set(skin.dark).lerp(tmpC.set(skin.grey), .35);
  mat.led.forEach((m, k) => { m.color.set(skin.led[k]); m.emissive.copy(m.color); });
  mods.forEach((m, k) => { m.mat.color.set(skin.mods[k % 4]); m.mat.roughness = skin.rough; m.mat.metalness = skin.metal_; m.env.inkOn.set(new THREE.Color(skin.mods[k % 4]).getHSL({}).l > .5 ? '#101214' : '#f4f2ec'); });
  cOff.set('#070a09'); cRaw.set(skin.screenInk); cLamp.set(skin.lamp);
  const st = document.documentElement.style; st.setProperty('--paper', skin.bg); st.setProperty('--ink', skin.ink); st.setProperty('--trace', skin.screenInk); st.setProperty('--lamp', skin.lamp);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', skin.bg);
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage may be off */ } }
try { window.claude?.hot?.snapshot?.(() => S); } catch { /* not hosted */ }

// Grow a device from a seed: new rules for the stream, a new untrained device, new parts.
function start(s) {
  S = s; G = M.makeGrammar(S.seed); dev = M.makeDevice(S.seed); tr = null; growing = true; hitBase = 1 / 8; growTick = 0; readers = {}; rdr = null; pullHits = [];
  streamR = M.mulberry((S.seed * 2654435761) ^ (Date.now() & 0xffff)); ctx = [(streamR() * 8) | 0, (streamR() * 8) | 0, (streamR() * 8) | 0]; ctxId = M.ctxOf(...ctx);
  hist = []; sel = -1; hold = -1; lit = false; zCur.fill(0); resNow.fill(0); rawHist.length = 0; top = 1; nextAt = clock + .5; closeCard();
  env.glyphs = makeGlyphs(S.seed); applySkin(S.skin); dressUsed = {};
  mods.forEach(m => { m.dress(S.seed); m.placed = false; m.rise = 0; m.g.visible = false; m.out = 0; if (m.own) m.paint(null); else m.show(-1); }); fitCam();
  collar.visible = false; M.run(dev, ctxId, clean); M.run(dev, ctxId, cur);
  sync(); save();
}
function finishGrow() {
  growing = false; tr = M.traces(dev); hitBase = M.hitRate(dev, G);
  top = 1e-6; for (let l = 0; l < M.L; l++) for (let c = 0; c < M.NCTX; c++) if (G.p[c] > 1e-4) for (let h = 0; h < M.H; h++) top = Math.max(top, tr.Hd[l][c * M.H + h]);
  mods.forEach(m => { m.placed = true; }); collar.visible = true; setReader();
}
function setReader() {
  const key = S.l + ':' + S.kind;
  rdr = readers[key] || (readers[key] = { rd: M.makeReader(S.seed * 10 + S.l, S.kind, tr.X[S.l], tr.Y[S.l], G), st: null, done: false });
  sel = -1; hold = -1; closeCard(); hist.forEach(h => { h.lit = null; }); zRef = rdr.st ? rdr.st.zmax : 1; refresh(); sync(); save();
}
const cutNow = () => (growing ? null : S.mode === 'pull' ? { l: S.l, mode: 'pull' } : S.mode === 'splice' && rdr ? { l: S.l, mode: 'splice', reader: rdr.rd } : null);
// Holding a lamp on: its strongest natural level, added to what the module puts out.
const steerNow = () => (hold >= 0 && rdr && !growing && S.mode !== 'pull' ? { l: S.l, reader: rdr.rd, j: hold, amt: rdr.st ? Math.max(rdr.st.lamps[hold].peak, .5 * rdr.st.zmax) : zRef * .8 } : null);
function readNow() {
  lit = false; if (!rdr || S.mode === 'pull') { zCur.fill(0); topCur.fill(-1); resNow.fill(0); missed = 0; return; }
  M.read(rdr.rd, clean.x[S.l], zCur, topCur, yHat); lit = true;
  // What is left of the module's output once the lamps have had their say.
  let e = 0, t = 0; for (let i = 0; i < M.D; i++) { const d = clean.y[S.l][i] - yHat[i]; resNow[i] = d / rdr.rd.sy; e += d * d; t += (clean.y[S.l][i] - rdr.rd.my[i]) ** 2; } missed = clamp(e / (t || 1), 0, 1);
  if (!rdr.done) for (let j = 0; j < M.N; j++) zRef = Math.max(zRef * .9995, zCur[j]);
}
// Run the device on the glyphs it is holding now, with the module left alone, spliced or pulled.
function refresh(pulse = true) {
  if (pulse) resPrev.set(resNow);
  M.run(dev, ctxId, clean); const st = steerNow(); if (st) M.run(dev, ctxId, plain, cutNow()); M.run(dev, ctxId, cur, cutNow(), st); readNow();
  if (pulse) { pulseAt = clock; mods.forEach(m => { m.pulsed = false; }); rawPrev.set(rawNow); }
  if (growing) { let mx = 0; for (const hid of clean.hid) for (let h = 0; h < M.H; h++) mx = Math.max(mx, hid[h]); top = Math.max(top * .98, mx, 1e-6); }
  const hid = clean.hid[S.l]; for (let h = 0; h < M.H; h++) rawNow[h] = S.mode === 'pull' && !growing ? 0 : hid[h] / top;
}
function step(tok) {
  hist.push({ t: tok, hit: tok === cur.guess, lit: null, slip: !growing && S.mode === 'pull' && tok === clean.guess && tok !== cur.guess ? cur.guess : -1 }); if (hist.length > 16) hist.shift();
  ctx = [tok, ctx[0], ctx[1]]; ctxId = M.ctxOf(...ctx);
  rawHist.push(Float32Array.from(rawNow)); if (rawHist.length > 5) rawHist.shift();
  refresh(); slideAt = clock; hist[hist.length - 1].lit = lit ? Array.from(topCur) : null; if (hold >= 0) readLamp();
}
// What the device forgets with module l switched off, over everything the stream does. Only guesses that were good with
// the module in count (the glyph the pattern calls for), so the stream's own noise is not blamed on the module.
function pulled(l) {
  if (pullHits[l]) return pullHits[l];
  const a = M.scratch(), b = M.scratch(), good = new Float64Array(8), gone = new Float64Array(8), kind = [0, 0], slip = [0, 0], shp = [0, 0, 0, 0], off = [0, 0, 0, 0], cut = { l, mode: 'pull' }; let sum = 0, fill = 0, shape = 0, any = 0;
  for (let c = 0; c < M.NCTX; c++) {
    const w = G.p[c], due = G.wantShape[c] * 2 + G.wantFill[c]; if (w < 1e-9 || M.run(dev, c, a).guess !== due) continue;
    const g = M.run(dev, c, b, cut).guess, f = (g & 1) !== (due & 1), h = g >> 1 !== due >> 1;
    sum += w; good[due] += w; if (g !== due) { gone[due] += w; any += w; } kind[due & 1] += w; shp[due >> 1] += w; if (f) { fill += w; slip[due & 1] += w; } if (h) { shape += w; off[due >> 1] += w; }
  }
  fill /= sum; shape /= sum; any /= sum;
  // Say which way it goes wrong only where one way clearly outweighs the rest; otherwise say that there is no pattern.
  const [so, ho] = slip.map((x, i) => x / (kind[i] || 1)), sh = off.map((x, i) => x / (shp[i] || 1)), top = sh.indexOf(Math.max(...sh)), rest = (sh[0] + sh[1] + sh[2] + sh[3] - sh[top]) / 3;
  const says = any < .05 ? 'It forgets almost nothing.'
    : fill >= 1.6 * shape ? (so >= .3 && so >= 3 * ho ? `It leans hollow: ${pct(so)} of solid glyphs are guessed hollow, ${pct(ho)} the other way.` : ho >= .3 && ho >= 3 * so ? `It leans solid: ${pct(ho)} of hollow glyphs are guessed solid, ${pct(so)} the other way.` : 'It mixes up solid and hollow, both ways.')
    : shape >= 1.6 * fill ? (sh[top] >= .5 && sh[top] >= 2 * rest ? `It mostly loses the shape, above all when a ${M.SHAPES[top]} is due.` : 'It mostly loses the shape, with no clear pattern.')
    : 'It loses shape and fill alike, with no clear pattern.';
  return pullHits[l] = { hit: M.hitRate(dev, G, cut), fill, shape, by: Array.from(gone, (x, i) => (good[i] ? x / good[i] : 0)), says };
}

// ---- words ---------------------------------------------------------------------------------
function say() {
  let s; const n = S.l + 1;
  if (note && clock < noteUntil) s = note;
  else if (growing) s = `Learning. ${(dev.steps * 96).toLocaleString('en-US')} glyphs watched, ${pct(hitBase)} guessed right.`;
  else if (S.mode === 'pull') s = `Module ${n} is off: ${pct(pulled(S.l).hit)} right, down from ${pct(hitBase)}. ${pulled(S.l).says}`;
  else if (S.mode === 'splice') s = rdr.done ? `The reader is doing module ${n}'s job: ${pct(rdr.st.hit)} guessed right, against ${pct(hitBase)} with the real one.` : `The reader is still learning module ${n}.`;
  else s = `The reader only watches module ${n}, so the device guesses as usual: ${pct(hitBase)} right.`;
  if (statusEl.textContent !== s) statusEl.textContent = s;
}
function tell(s, secs = 5) { note = s; noteUntil = clock + secs; say(); }
function captions() {
  const n = S.l + 1, raw = $('raw-cap'), lc = $('lamps-cap'); let a, b;
  if (growing) { a = 'Inside a module: 24 numbers, no labels.'; b = 'The reader waits until the device has learned.'; }
  else if (S.mode === 'pull') { a = 'Small orange glyph: its wrong guess.'; b = 'Good guesses lost, by the glyph that was due.'; }
  else { a = S.mode === 'splice' ? `Module ${n}'s own 24 numbers, not in use now.` : `Inside module ${n}: 24 numbers, no labels.`; b = rdr.done ? `The reader's version: 24 lamps. Tap one.` : `The reader is learning module ${n}.`; }
  // The two numbers that can come apart: how well the lamps read, and how well the reader does the module's job.
  const off = !growing && S.mode === 'pull', done = !growing && rdr && rdr.done, f = off ? pct(pulled(S.l).fill) : done ? pct(rdr.st.fit) : '··', k = off ? pct(pulled(S.l).shape) : done ? pct(rdr.st.keeps) : '··';
  for (const [id, v] of off ? [['lab-a', 'Fill lost'], ['sub-a', 'solid or hollow'], ['lab-b', 'Shape lost'], ['sub-b', 'which of four']] : [['lab-a', 'Lamps read'], ['sub-a', 'coin flip is 50%'], ['lab-b', 'Splice keeps'], ['sub-b', 'of its job']]) if ($(id).textContent !== v) $(id).textContent = v;
  if ($('st-fit').textContent !== f) $('st-fit').textContent = f; if ($('st-keep').textContent !== k) $('st-keep').textContent = k;
  if (raw.textContent !== a) raw.textContent = a; if (lc.textContent !== b) lc.textContent = b;
}
function sync() {
  $('mod-lab').textContent = 'Module ' + (S.l + 1);
  document.querySelectorAll('[data-mode]').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.mode === S.mode)); b.disabled = growing; });
  document.querySelectorAll('[data-kind]').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.kind === S.kind)); b.disabled = growing; });
  $('lamps').setAttribute('aria-label', S.mode === 'pull' ? 'The eight glyphs, each with a bar for how many of the good guesses at it are lost.' : "The reader's 24 lamps. Tap one to see what it seems to mean. Hold one to switch it on.");
  say(); captions(); if (sel >= 0) readLamp();
}
const KIND_SAYS = {
  'trained': 'This reader was trained whole: when each lamp lights, and what a lit lamp does.',
  'noise-out': 'This reader learned when each lamp lights. What a lit lamp does was left as noise.',
  'noise-in': 'When each lamp lights was left as noise. This reader only learned what a lit lamp does.',
};

// ---- a lamp's reading: takes the display's place under the scopes --------------------------------
const card = $('card'), idle = $('idle');
function closeCard() { card.hidden = true; idle.classList.remove('away'); sel = -1; }
function openCard(j) { sel = j; card.hidden = false; idle.classList.add('away'); readLamp(); }
function readLamp() {
  const j = hold >= 0 ? hold : sel; if (j < 0) return; let fit = '··', t;
  const q = rdr && rdr.done ? rdr.st.lamps[j] : null;
  if (!q) t = 'The reader is still learning.';
  else if (!q.text) t = q.rate > .5 ? 'Lit for nearly everything, so it says nothing.' : 'Never lights for this stream.';
  else { fit = pct(q.fit); t = q.fit >= .75 ? `Lights when ${q.text}.` : `Fits no plain description. Closest: ${q.text}.`; }
  const h = hold >= 0 && S.mode !== 'pull' ? `Held on: the guess ${plain.guess === cur.guess ? 'stays a ' + glyphName(cur.guess) : 'moves from a ' + glyphName(plain.guess) + ' to a ' + glyphName(cur.guess)}.` : 'Hold it down to switch it on.';
  $('card-fit').parentElement.hidden = !(q && q.text);
  for (const [id, v] of [['card-n', 'Lamp ' + (j + 1)], ['card-fit', fit], ['card-a', t], ['card-h', h]]) if ($(id).textContent !== v) $(id).textContent = v;
}
$('cardx').addEventListener('click', closeCard);

// ---- controls --------------------------------------------------------------------------------
{
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { if (growing || S.mode === b.dataset.mode) return; S.mode = b.dataset.mode; note = ''; if (S.mode === 'pull') closeCard(); refresh(); sync(); save(); }));
  document.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => { if (growing || S.kind === b.dataset.kind) return; S.kind = b.dataset.kind; setReader(); tell(KIND_SAYS[S.kind], 6); }));
  $('grow').addEventListener('click', () => { const seed = 1 + ((hash(S.seed, 77, Date.now() & 0xfffff) * 999983) | 0); note = ''; start({ seed, skin: (S.skin + 1 + ((hash(seed, 5) * 3) | 0)) % 4, l: 1, kind: 'trained', mode: 'listen' }); });
  // Touching a lamp shows its reading; a second tap puts the display back. Holding it switches the lamp on.
  const el = $('lamps'); let press = null;
  const lampAt = e => { const r = el.getBoundingClientRect(), col = Math.floor((e.clientX - r.left - 6) / ((r.width - 12) / 8)), row = Math.floor((e.clientY - r.top - 4) / ((r.height - 26) / 3)); return col < 0 || col > 7 || row < 0 || row > 2 ? -1 : row * 8 + col; };
  el.addEventListener('pointerdown', e => {
    if (growing || press || S.mode === 'pull') return; const j = lampAt(e); if (j < 0) return; e.preventDefault(); press = { id: e.pointerId, j, t: clock };
    try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
    if (S.mode !== 'pull') { hold = j; note = ''; refresh(); }
    press.was = sel; openCard(j);
  });
  const end = e => { if (!press || e.pointerId !== press.id) return; const p = press; press = null; hold = -1; refresh(); const quick = clock - p.t < .35; if (quick && e.type === 'pointercancel') { if (p.was >= 0) openCard(p.was); else closeCard(); } else if (quick && p.was === p.j) closeCard(); else readLamp(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('contextmenu', e => e.preventDefault());
}

// ---- camera and touch on the device ------------------------------------------------------------
let yaw = .62, pitch = .3, dist = 12; const target = new THREE.Vector3(.25, TOTAL * .5 + .2, 0);
// Stand as close as the panel allows: the column with its top part, turned any way round, and with a module pulled out,
// all inside the frame. free is the share of the height at the top that the nameplate takes.
const AIR = 54; // clear space above the device, in pixels
let topPart = .3, free = 0;
function fitFor(pulledOut) {
  const t = Math.tan(15 * Math.PI / 180), s = Math.sin(.3), c = Math.cos(.3), R = Math.hypot(MW, MDp) / 2 + .08, pts = [[R, 0], [R, TOTAL], [1.4, TOTAL + topPart]];
  if (pulledOut) pts.push([R + PULL, Y0[1]], [R + PULL, Y0[3] + HS[3]]);
  const hiTo = 1 - 2 * AIR / (stage.clientHeight || 400) - 2 * free, loTo = -.95; let lo = 4, hi = 80, ty = 0;
  for (let n = 0; n < 40; n++) {
    const dist = (lo + hi) / 2; let a = 0, b = 9; // the lowest target that keeps the top in view
    const top = y0 => { let m = -9; for (const [q, y] of pts) for (const z of [-q, q]) m = Math.max(m, ((y - y0) * c - z * s) / (dist - (y - y0) * s - z * c) / t); return m; };
    for (let i = 0; i < 24; i++) { ty = (a + b) / 2; if (top(ty) > hiTo) a = ty; else b = ty; }
    let m = 9, wide = 0; for (const [q, y] of pts) { for (const z of [-q, q]) m = Math.min(m, ((y - ty) * c - z * s) / (dist - (y - ty) * s - z * c) / t); wide = Math.max(wide, (q + target.x) / (dist - (y - ty) * s) / (t * camera.aspect)); }
    if (m >= loTo && wide <= .985) hi = dist; else lo = dist;
  }
  return [hi, ty];
}
// Where the panel is narrow for a pulled module, the view steps back as it slides out, and in again after.
let views = [[12, 3], [12, 3]], outK = 0;
function fitCam(f = free) { free = f; views = [fitFor(false), fitFor(true)]; stepBack(outK, true); }
function stepBack(k, now) { if (!now && Math.abs(k - outK) < 1e-4) return; outK = k; dist = lerp(views[0][0], views[1][0], k); target.y = lerp(views[0][1], views[1][1], k); placeCam(); }
function placeCam() { const cp = Math.cos(pitch); camera.position.set(target.x + dist * Math.sin(yaw) * cp, target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(yaw) * cp); camera.lookAt(target); }
function resize() {
  const w = stage.clientWidth || 1, h = stage.clientHeight || 1; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix(); fitCam(document.documentElement.classList.contains('embed') || w >= 860 ? 0 : Math.min(.32, ($('plate').offsetHeight - 16) / h));
}
addEventListener('resize', resize); new ResizeObserver(resize).observe(stage);
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let drag = null;
// Above the middle of the ground it stands on, a finger turns the device the other way, as on a turntable's far side.
const hub = new THREE.Vector3();
const turnSign = y => { const r = canvas.getBoundingClientRect(); hub.set(target.x, 0, target.z).project(camera); return y < r.top + (1 - hub.y) / 2 * r.height ? -1 : 1; };
canvas.addEventListener('pointerdown', e => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, s: turnSign(e.clientY) }; try { canvas.setPointerCapture(e.pointerId); } catch { /* fine */ } });
canvas.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.moved > 8) { yaw -= dx * .008 * drag.s; pitch = clamp(pitch + dy * .006, .04, 1.1); placeCam(); }
});
const endDrag = e => {
  if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (d.moved > 8 || e.type === 'pointercancel') return;
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(mods.filter(m => m.g.visible).map(m => m.body), false)[0]; if (!hit) return; const m = hit.object.userData.mod;
  m.bump = 1; env.pressT = clock; m.parts.forEach(p => p.press?.());
  if (growing) tell('Still learning. The reader can clip on once it is done.', 3);
  else if (m.i === 0) tell('This one takes the glyphs in. The reader clips onto the three modules above it.');
  else if (m.i === 4) tell('This one shows the guess. The reader clips onto the three modules below it.');
  else if (S.l !== m.i - 1) { S.l = m.i - 1; note = ''; setReader(); }
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

// ---- the bench: tape and two scopes -------------------------------------------------------------
function fit2d(cv) { const dpr = Math.min(devicePixelRatio || 1, 3), w = cv.clientWidth, h = cv.clientHeight, W = Math.round(w * dpr), H = Math.round(h * dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); return [c, w, h]; }
const tapeCv = $('tape'), rawCv = $('raw'), lampCv = $('lamps');
function drawTape() {
  const [c, w, h] = fit2d(tapeCv), gb = 48, cell = 31, cy = h / 2, x0 = w - gb - 40, k = outCubic((clock - slideAt) / .28), off = (1 - k) * cell;
  for (let i = hist.length - 1, n = 0; i >= 0; i--, n++) {
    const x = x0 - n * cell + off, it = hist[i]; if (x < -cell) break;
    c.globalAlpha = clamp((x + 4) / 70, 0, 1) * (n === 0 ? 1 : .8);
    glyph2d(c, it.t, x, cy, 15, skin.ink, 2);
    if (it.slip >= 0) glyph2d(c, it.slip, x, h - 5.5, 9, skin.lamp, 1.6); // a guess it would have got right with the module in
    else if (!growing || n > 0) { if (it.hit) { c.fillStyle = skin.ink; c.beginPath(); c.arc(x, h - 4.5, 1.7, 0, 7); c.fill(); } else { c.strokeStyle = S.mode === 'pull' && !growing ? skin.ink : skin.accent; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 2.6, h - 7); c.lineTo(x + 2.6, h - 2); c.moveTo(x + 2.6, h - 7); c.lineTo(x - 2.6, h - 2); c.stroke(); } }
    if (sel >= 0 && it.lit && it.lit.includes(sel)) { c.fillStyle = skin.lamp; c.beginPath(); c.arc(x, 4, 2.6, 0, 7); c.fill(); }
  }
  c.globalAlpha = .35 * k; c.strokeStyle = skin.ink; c.lineWidth = 1; c.strokeRect(x0 - 13.5, cy - 13.5, 27, 27);
  c.globalAlpha = .5; c.beginPath(); c.moveTo(x0 + 20, cy); c.lineTo(x0 + 30, cy); c.moveTo(x0 + 26, cy - 4); c.lineTo(x0 + 30, cy); c.lineTo(x0 + 26, cy + 4); c.stroke();
  c.globalAlpha = 1; c.fillStyle = '#0c1110'; c.beginPath(); c.roundRect(w - gb, 3, gb, h - 6, 4); c.fill();
  if ((hold >= 0 && S.mode !== 'pull') || (!growing && S.mode === 'pull' && cur.guess !== clean.guess)) { c.strokeStyle = skin.lamp; c.lineWidth = 2; c.beginPath(); c.roundRect(w - gb + 1, 4, gb - 2, h - 8, 3.5); c.stroke(); }
  glyph2d(c, cur.guess, w - gb / 2, cy, 17, skin.screenInk, 2.2);
}
function drawRaw() {
  const [c, w, h] = fit2d(rawCv), X = i => 9 + i * (w - 18) / (M.H - 1), Y = v => h - 10 - clamp(v, 0, 1.1) * (h - 22);
  c.strokeStyle = skin.screenInk; c.lineWidth = 1; c.globalAlpha = .09; for (let g = 0; g < 4; g++) { const y = Math.round(Y(g / 3)) + .5; c.beginPath(); c.moveTo(6, y); c.lineTo(w - 6, y); c.stroke(); }
  const line = (v, a, lw) => { c.globalAlpha = a; c.lineWidth = lw; c.beginPath(); for (let i = 0; i < M.H; i++) { const x = X(i), y = Y(v(i)); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); };
  rawHist.forEach((r, q) => line(i => r[i], .07 + .05 * q, 1));
  const k = outCubic((clock - pulseAt - (S.l + 1) * lag()) / .22), v = i => lerp(rawPrev[i], rawNow[i], k);
  c.lineJoin = 'round'; line(v, 1, 1.6); c.fillStyle = skin.screenInk; for (let i = 0; i < M.H; i++) c.fillRect(X(i) - 1.5, Y(v(i)) - 1.5, 3, 3);
  c.globalAlpha = 1;
}
// With the module off there is nothing to read, so the lamps give way to the eight glyphs, each with a bar for how
// many of the good guesses at it are lost: a full bar is all of them.
function drawLost() {
  const [c, w, h] = fit2d(lampCv), by = pulled(S.l).by, cw = (w - 12) / 4, ch = (h - 10) / 2, bw = cw - 14;
  for (let t = 0; t < 8; t++) {
    const x = 6 + ((t >> 1) + .5) * cw, y = 5 + (t & 1) * ch;
    c.globalAlpha = .9; glyph2d(c, t, x, y + ch * .4, 14, skin.screenInk, 1.8);
    c.globalAlpha = .18; c.fillStyle = skin.screenInk; c.fillRect(x - bw / 2, y + ch - 8, bw, 4); c.globalAlpha = 1; c.fillStyle = skin.lamp; c.fillRect(x - bw / 2, y + ch - 8, bw * by[t], 4);
  }
}
// The missed trace: one fixed scale for all three readers, so a good one stays calm and a noisy one kicks. The largest
// misses ease off at 9 pixels either way, which is the room between the lamps and the edge of the scope.
const missedAt = v => 9 * Math.tanh(v * 24 / 9);
function drawLamps() {
  if (!growing && S.mode === 'pull') { drawLost(); return; }
  const [c, w, h] = fit2d(lampCv), cw = (w - 12) / 8, ch = (h - 26) / 3, r = Math.min(cw, ch) * .3, st = rdr && rdr.st, held = S.mode !== 'pull' ? hold : -1;
  for (let j = 0; j < M.N; j++) {
    const x = 6 + (j % 8 + .5) * cw, y = 4 + ((j / 8 | 0) + .5) * ch, lv = j === held ? 1 : lit ? clamp(zCur[j] / (zRef || 1), 0, 1) : 0, dead = st && st.lamps[j].rate < 1e-4;
    c.globalAlpha = dead ? .1 : .28; c.strokeStyle = skin.screenInk; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
    if (lv > 0) { c.globalAlpha = .45 + .55 * lv; c.fillStyle = skin.lamp; c.shadowColor = skin.lamp; c.shadowBlur = 9; c.beginPath(); c.arc(x, y, r * (.72 + .28 * lv), 0, 7); c.fill(); c.shadowBlur = 0; }
    if (j === sel || j === held) { c.globalAlpha = 1; c.strokeStyle = j === held ? skin.lamp : skin.screenInk; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r + 3.5, 0, 7); c.stroke(); }
  }
  // What no lamp explains: the part of the module's output the reader missed for this glyph, as a dim trace.
  const y0 = h - 10.5, bx = 48, bw = w - bx - 8;
  c.globalAlpha = .55; c.fillStyle = skin.screenInk; c.font = '500 8px "Spline Sans Mono", ui-monospace, monospace'; c.textBaseline = 'middle'; c.fillText('MISSED', 8, y0);
  c.globalAlpha = .16; c.fillRect(bx, y0 - .5, bw, 1);
  if (lit) { const k = outCubic((clock - pulseAt - (S.l + 1) * lag()) / .22); c.globalAlpha = .75; c.strokeStyle = skin.lamp; c.lineWidth = 1.3; c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < M.D; i++) { const x = bx + i * bw / (M.D - 1), y = y0 - missedAt(lerp(resPrev[i], resNow[i], k)); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
  c.globalAlpha = 1;
}

// ---- every frame ---------------------------------------------------------------------------------
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let prev = performance.now();
// Out of sight nothing is drawn. The device learns there, a few milliseconds at a time, draws itself once and waits.
let onScreen = false, warming = false;
const later = new MessageChannel(); later.port1.onmessage = () => warm(); // not slowed down out of sight, as timers and frames are
const watch = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; if (!onScreen && !warming) { warming = true; later.port2.postMessage(0); } });
function warm() {
  if (onScreen || !(growing || !rdr.done)) { warming = false; if (!onScreen) { mods.forEach(m => { m.rise = 1; m.g.visible = true; }); collar.scale.setScalar(1); const once = () => { if (!onScreen) tick(performance.now()); }; renderer.compileAsync(scene, camera).then(once, once); } return; }
  learn(5); later.port2.postMessage(0);
}
function learn(ms) {
  if (growing) {
    const t0 = performance.now(); while (dev.steps < GROW && performance.now() - t0 < ms) M.growDevice(dev, G, 4, GROW);
    const k = dev.steps / GROW; mods.forEach(m => { if (k >= m.i / 5.5) m.placed = true; });
    if (++growTick % 20 === 0) { hitBase = M.hitRate(dev, G); say(); }
    if (dev.steps >= GROW) finishGrow();
  } else if (rdr && !rdr.done) {
    M.trainReader(rdr.rd, 14, RSTEPS);
    if (rdr.rd.steps >= RSTEPS) { rdr.st = M.study(rdr.rd, dev, G, S.l); rdr.done = true; zRef = rdr.st.zmax || 1; sync(); if (sel >= 0) openCard(sel); }
    refresh(false);
  }
}
function frame(now) { requestAnimationFrame(frame); if (onScreen) tick(now); else prev = now; }
function tick(now) {
  const dt = Math.min(.05, (now - prev) / 1000); prev = now; clock += dt; env.t = clock;
  learn(9);
  if (clock >= nextAt) { step(M.sampleNext(G, ctxId, streamR)); nextAt = clock + (growing ? .3 : 1.2); }
  if (note && clock >= noteUntil) { note = ''; say(); }

  for (const m of mods) {
    if (m.placed && m.rise < 1) { m.rise = Math.min(1, m.rise + dt * 2.2); m.g.visible = true; }
    const out = !growing && S.mode === 'pull' && m.i === S.l + 1 ? 1 : 0; m.out = ease(m.out, out, dt, 7);
    m.bump = Math.max(0, m.bump - dt * 5);
    const rk = outCubic(m.rise), b = reduce ? 0 : m.bump * .018;
    m.g.position.set(m.out * PULL, Y0[m.i] + (1 - rk) * 2.2, m.out * .25); m.g.rotation.y = m.out * .1; m.g.scale.set(1 + b, 1, 1 + b);
    if (!m.pulsed && clock >= pulseAt + m.i * lag()) {
      m.pulsed = true; m.bump = 1;
      if (m.i === 0) m.show(ctx[0]); else if (m.i === 4) m.show(cur.guess);
      else {
        const l = m.i - 1, here = !growing && l === S.l;
        // cur is the run as it is now, cut or steered, so a pull, a splice or a held lamp shows in every module above it.
        if (here && S.mode === 'pull') m.paint(null);
        else if (here && S.mode === 'splice') { const st = steerNow(); for (let j = 0; j < M.N; j++) lvl[j] = Math.max(zCur[j], st && st.j === j ? st.amt : 0) / (zRef || 1); m.paint(lvl, true); }
        else { for (let h = 0; h < M.H; h++) lvl[h] = cur.hid[l][h] / top; m.paint(lvl); }
      }
      if (hash(ctxId, m.i, hist.length) < .3) { env.pressT = clock; m.parts.forEach(p => p.press?.()); }
    }
    for (const p of m.parts) p.tick?.(clock, dt);
  }
  stepBack(Math.max(...mods.map(m => m.out)));
  if (!growing) { const m = mods[S.l + 1]; placeCollar(m); collar.scale.setScalar(ease(collar.scale.x, 1, dt, 9)); }
  renderer.render(scene, camera);
  drawTape(); drawRaw(); drawLamps();
}
const lvl = new Float32Array(24), lag = () => (growing ? .07 : .12); // seconds from one module to the next, slow enough to see it climb

// ---- boot ------------------------------------------------------------------------------------------
function boot(data) {
  let s = data && data.seed ? data : null;
  if (!s) try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { s = null; }
  const ok = s && Number.isFinite(s.seed) && s.seed > 0 && SKINS[s.skin] && s.l >= 0 && s.l < M.L && KINDS.includes(s.kind) && MODES.includes(s.mode);
  start(ok ? { seed: s.seed | 0, skin: s.skin, l: s.l, kind: s.kind, mode: s.mode } : { seed: 1, skin: 2, l: 1, kind: 'trained', mode: 'listen' });
  resize(); requestAnimationFrame(frame); watch.observe(stage);
}
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? null);
window.mmdr = { get S() { return S; }, get rdr() { return rdr; }, get growing() { return growing; }, get hitBase() { return hitBase; }, mods, camera, get now() { return { cur, clean, top, zCur, zRef, cLamp, cRaw, cOff }; }, turn(a) { yaw += a; placeCam(); } };
