// Parts library for the Mysterious Modular Device.
// Every part is drawn by rule from a few shared shapes. None of them is labelled, and none says what it does.
import * as THREE from '../vendor/three.min.js';

export function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---- shared shapes -------------------------------------------------------
const knurl = new THREE.CylinderGeometry(1, 1, 1, 22, 1).toNonIndexed();
knurl.computeVertexNormals();
export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 28),
  knurl,
  sph: new THREE.SphereGeometry(1, 18, 12),
  dome: new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

function M(geo, mat, sx, sy, sz, x, y, z, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
const box = (mat, w, h, d, x = 0, y = 0, z = 0, sh) => M(G.box, mat, w, h, d, x, y + h / 2, z, sh);
const cyl = (mat, r, h, x = 0, y = 0, z = 0, sh) => M(G.cyl, mat, r, h, r, x, y + h / 2, z, sh);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (cur, to, dt, k = 8) => cur + (to - cur) * Math.min(1, dt * k);

// ---- an alphabet nobody can read ------------------------------------------
export function makeGlyphs(seed) {
  const r = mulberry(seed * 31 + 7), out = [];
  for (let k = 0; k < 30; k++) {
    const rows = [];
    for (let y = 0; y < 5; y++) { const a = r() < .5, b = r() < .55, c = r() < .5; rows.push([a, b, c, b, a]); }
    out.push(rows);
  }
  return out;
}
function drawGlyph(c, g, x, y, p) {
  for (let iy = 0; iy < 5; iy++) for (let ix = 0; ix < 5; ix++) if (g[iy][ix]) c.fillRect(x + ix * p, y + iy * p, p, p);
}

function label(e, r, n = 3) {
  const cv = document.createElement('canvas'); cv.width = 16 * n; cv.height = 16;
  const c = cv.getContext('2d'); c.fillStyle = '#fff';
  for (let i = 0; i < n; i++) drawGlyph(c, e.glyphs[(r() * e.glyphs.length) | 0], 3 + i * 16, 3, 2);
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: e.inkOn, opacity: .7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = M(G.plane, mat, .09 * n, 1, .09, 0, .004, 0, false); m.receiveShadow = false;
  m.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  return m;
}

// ---- parts -----------------------------------------------------------------
// Each builder gets (e, W, D, r): shared materials and state, the free width and depth on top of a piece, and a
// seeded random source. W is always the long side. It returns { g, tick?, press?, say? }.
const F = {};

F.blank = (e, W, D, r) => {
  const g = new THREE.Group();
  if (r() < .7) { const l = label(e, r, 2 + (r() * 3 | 0)); l.position.set(-W / 2 + l.scale.x / 2 + .02, .004, D / 2 - .08); g.add(l); }
  return { g, say: 'Nothing visible happened.' };
};

function lens(e, R) {
  const g = new THREE.Group();
  g.add(cyl(e.grey, R, .08)); g.add(cyl(e.dark, R * .82, .1));
  const iris = new THREE.Group();
  iris.add(cyl(e.light, R * .44, .02, 0, 0, 0, false)); iris.add(cyl(e.dark, R * .2, .03, 0, 0, 0, false));
  iris.position.y = .1; g.add(iris);
  const dome = M(G.dome, e.glass, R * .76, R * .42, R * .76, 0, .1, 0, false); dome.renderOrder = 2; g.add(dome);
  const v = new THREE.Vector3(); let blink = 0;
  return {
    g,
    tick(t, dt) {
      v.copy(e.cam); g.worldToLocal(v);
      const l = Math.hypot(v.x, v.z) || 1, k = Math.min(1, l / 5) * R * .3;
      iris.position.x = ease(iris.position.x, v.x / l * k, dt, 5);
      iris.position.z = ease(iris.position.z, v.z / l * k, dt, 5);
      blink = Math.max(0, blink - dt);
      const s = blink > 0 ? .12 : 1; iris.scale.x = ease(iris.scale.x, 1, dt, 14); iris.scale.z = ease(iris.scale.z, s, dt, 22);
    },
    press() { blink = .22; },
  };
}
F.eyes = (e, W, D) => {
  const g = new THREE.Group(), n = W >= 1.3 ? 2 : 1, R = Math.min(D * .47, W / (2 * n) * .82, .5), ls = [];
  for (let i = 0; i < n; i++) { const L = lens(e, R); L.g.position.x = (i - (n - 1) / 2) * Math.min(W / n, R * 2.5); g.add(L.g); ls.push(L); }
  return { g, tick(t, dt) { ls.forEach(l => l.tick(t, dt)); }, press() { ls.forEach(l => l.press()); }, say: 'It was already looking.' };
};

F.vents = (e, W, D) => {
  const g = new THREE.Group(), n = clamp(Math.round(D / .22), 2, 6), pitch = D * .86 / n;
  for (let i = 0; i < n; i++) g.add(box(e.dark, W * .74, .014, Math.min(.085, pitch * .5), 0, 0, (i - (n - 1) / 2) * pitch, false));
  return { g, say: 'Something moved air.' };
};

F.antenna = (e, W, D, r) => {
  const g = new THREE.Group(); g.add(cyl(e.grey, .17, .06)); g.add(cyl(e.metal, .07, .1));
  const mast = new THREE.Group(); mast.position.y = .1; g.add(mast);
  const lens_ = [1.1, .95, .8, .7], rad = [.042, .032, .024, .016]; let y = 0;
  lens_.forEach((L, i) => { mast.add(cyl(e.metal, rad[i], L, 0, y, 0)); y += L; });
  mast.add(M(G.sph, e.metal, .045, .045, .045, 0, y, 0));
  let up = 1, next = 5 + r() * 8; mast.scale.y = .3;
  return {
    g,
    tick(t, dt) {
      if (t > next) { up = up > .6 ? .3 : 1; next = t + 6 + r() * 10; }
      mast.scale.y = ease(mast.scale.y, up, dt, 2.5);
      mast.rotation.z = Math.sin(t * 1.7) * .012 * mast.scale.y; mast.rotation.x = Math.cos(t * 1.3) * .01 * mast.scale.y;
    },
    press() { up = up > .6 ? .3 : 1; }, say: 'Told someone.',
  };
};

F.dial = (e, W, D, r) => {
  const g = new THREE.Group(), R = Math.min(W, D, 1.5) * .4, big = R > .45;
  g.add(cyl(e.grey, R * 1.12, .04));
  const k = new THREE.Group(); g.add(k);
  k.add(M(G.knurl, big ? e.mod : e.dark, R * .86, .17, R * .86, 0, .04 + .085, 0));
  k.add(cyl(e.light, R * .6, .02, 0, .21, 0, false));
  k.add(box(e.accent, .035, .014, R * .38, 0, .225, -R * .36, false));
  if (big) for (let i = 0; i < 11; i++) { const a = -2.4 + i * .48, m = box(e.dark, .03, .012, .09, Math.sin(a) * R * 1.32, 0, -Math.cos(a) * R * 1.32, false); m.rotation.y = -a; g.add(m); }
  let to = (r() - .5) * 4, next = 2 + r() * 6; k.rotation.y = to;
  return {
    g,
    tick(t, dt) { if (t > next) { to += (r() - .5) * 2.4; to = clamp(to, -2.4, 2.4); next = t + 3 + r() * 7; } k.rotation.y = ease(k.rotation.y, to, dt, 5); },
    press() { to = clamp(to + (r() < .5 ? -1 : 1) * (.6 + r()), -2.4, 2.4); }, say: 'Set to something.',
  };
};

// A lit screen. It is drawn opaque and bright so it reads as switched on in any finish.
function display(e, w, d, mode, r) {
  const cw = 96, ch = Math.max(24, Math.round(96 * d / w));
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const c = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = M(G.plane, mat, w, 1, d, 0, 0, 0, false); m.receiveShadow = false;
  m.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  const lines = [[]]; let count = (r() * 9000) | 0, next = 0, seen = e.pressT, kick = 0;
  const p = 2, cols = Math.floor((cw - 6) / 12), rows = Math.max(1, Math.floor((ch - 4) / 12));
  const put = () => { const L = lines[lines.length - 1]; if (L.length >= cols || r() < .12) lines.push([]); else L.push((r() * e.glyphs.length) | 0); while (lines.length > rows) lines.shift(); };
  for (let i = 0; i < cols * rows * .6; i++) put();
  const nb = Math.max(4, Math.round(cw / 9)), lv = Array.from({ length: nb }, () => r());
  const gx = Math.round(cw / 10), gy = Math.max(2, Math.round(ch / 10)), cells = Array.from({ length: gx * gy }, () => (r() < .3 ? r() : 0));
  const blips = Array.from({ length: 4 }, () => [r() * cw, 4 + r() * (ch - 8)]);
  function draw(t) {
    c.globalAlpha = 1; c.fillStyle = e.screenBg; c.fillRect(0, 0, cw, ch); c.fillStyle = e.screenInk; c.strokeStyle = e.screenInk;
    if (mode === 'glyphs') {
      lines.forEach((L, y) => L.forEach((gi, x) => drawGlyph(c, e.glyphs[gi], 4 + x * 12, 3 + y * 12, p)));
      if ((t * 2 | 0) % 2) { const L = lines[lines.length - 1]; c.fillRect(4 + L.length * 12, 3 + (lines.length - 1) * 12, 8, 10); }
    } else if (mode === 'wave') {
      c.lineWidth = 2.5; c.beginPath();
      for (let x = 0; x <= cw; x += 3) { const a = (.16 + kick * .3) * ch, y = ch / 2 + Math.sin(x * .21 + t * 5) * a * Math.sin(x * .05 + t * 1.3) + (r() - .5) * 2; x ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.stroke();
    } else if (mode === 'bars') {
      for (let i = 0; i < nb; i++) { lv[i] += ((kick > .5 ? 1 : r()) - lv[i]) * .45; const h = Math.max(2, lv[i] * (ch - 6)); c.fillRect(3 + i * (cw - 6) / nb, ch - 3 - h, (cw - 6) / nb - 2, h); }
    } else if (mode === 'cells') {
      for (let i = 0; i < cells.length; i++) { cells[i] = kick > .6 ? 1 : r() < .08 ? .4 + r() * .6 : cells[i] * .82; if (cells[i] < .06) continue; c.globalAlpha = cells[i]; c.fillRect(2 + (i % gx) * (cw - 4) / gx, 2 + ((i / gx) | 0) * (ch - 4) / gy, (cw - 4) / gx - 2, (ch - 4) / gy - 2); }
    } else if (mode === 'scan') {
      const sx = (t * 34) % cw; c.globalAlpha = .35; for (let y = 6; y < ch; y += 12) for (let x = 6; x < cw; x += 12) c.fillRect(x, y, 1.5, 1.5);
      for (const b of blips) { const age = ((sx - b[0] + cw) % cw) / cw; c.globalAlpha = Math.max(0, 1 - age * 1.6); c.fillRect(b[0] - 3, b[1] - 3, 6, 6); }
      c.globalAlpha = 1; c.fillRect(sx, 0, 2, ch);
    } else {
      c.font = `bold ${Math.min(ch * .7, 30)}px ui-monospace, Menlo, monospace`; c.textBaseline = 'middle'; c.textAlign = 'right';
      c.fillText(String(count).padStart(5, '0'), cw - 5, ch / 2 + 1);
    }
    tex.needsUpdate = true;
  }
  return {
    m,
    tick(t, dt) {
      kick = Math.max(0, kick - dt * .8);
      if (seen !== e.pressT) { seen = e.pressT; kick = 1; lines.push([]); for (let i = 0; i < 4; i++) put(); count += 1; next = 0; }
      if (t < next) return;
      next = t + (mode === 'wave' || mode === 'scan' ? .09 : mode === 'bars' || mode === 'cells' ? .14 : .22 + r() * .5);
      if (mode === 'glyphs' && r() < .6) put();
      if (mode === 'count' && r() < .35) count += 1 + (r() * 3 | 0);
      draw(t);
    },
  };
}
const SCREEN_SAYS = { glyphs: 'Wrote something down.', count: 'Keeps a count.', wave: 'Heard something.', bars: 'Measured something.', cells: 'Lit up. It did not say why.', scan: 'It was already looking.' };
F.screen = (e, W, D, r) => {
  const g = new THREE.Group();
  g.add(box(e.grey, W, .03, D)); g.add(box(e.screen, W * .95, .05, D * .92));
  const kinds = W / D > 2.4 ? ['glyphs', 'wave', 'bars', 'scan'] : W < .8 ? ['cells', 'wave', 'count', 'scan'] : ['glyphs', 'wave', 'count', 'bars', 'cells', 'scan'];
  const mode = kinds[(r() * kinds.length) | 0], d = display(e, W * .88, D * .82, mode, r); d.m.position.y = .056; g.add(d.m);
  return { g, tick: d.tick, say: SCREEN_SAYS[mode] };
};

F.keys = (e, W, D, r) => {
  const g = new THREE.Group(); g.add(box(e.dark, W, .02, D));
  const pitch = Math.max(.27, Math.max(W, D) / 7), cols = Math.max(1, Math.floor(W / pitch)), rows = Math.max(1, Math.floor(D / pitch)), n = cols * rows;
  const im = new THREE.InstancedMesh(G.box, e.keycap, n); im.castShadow = true; im.receiveShadow = true; g.add(im);
  const cols_ = [e.skin.light, e.skin.light, e.skin.light, e.skin.grey, e.skin.grey, e.skin.accent, e.skin.dark];
  const o = new THREE.Object3D(), col = new THREE.Color(), down = new Float32Array(n);
  const place = k => { const i = k % cols, j = (k / cols) | 0; o.position.set((i - (cols - 1) / 2) * pitch, .02 + .04 - down[k] * .035, (j - (rows - 1) / 2) * pitch); o.scale.set(pitch * .78, .08, pitch * .78); o.updateMatrix(); im.setMatrixAt(k, o.matrix); };
  for (let k = 0; k < n; k++) { place(k); im.setColorAt(k, col.set(cols_[(r() * cols_.length) | 0])); }
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  let next = 1 + r() * 4, live = false;
  const hit = () => { down[(r() * n) | 0] = 1; live = true; };
  return {
    g,
    tick(t, dt) {
      if (t > next) { hit(); next = t + (r() < .7 ? .12 + r() * .3 : 2 + r() * 6); }
      if (!live) return; live = false;
      for (let k = 0; k < n; k++) if (down[k] > 0) { down[k] = Math.max(0, down[k] - dt * 5); place(k); live = true; }
      im.instanceMatrix.needsUpdate = true;
    },
    press() { for (let i = 0; i < 3; i++) hit(); }, say: 'Typed something by itself.',
  };
};

F.grille = (e, W, D) => {
  const g = new THREE.Group(); g.add(box(e.grey, W, .03, D));
  const w = W * .88, d = D * .86, geo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uv = geo.attributes.uv;
  const nx = Math.round(w / .105), nz = Math.round(d / .105);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * nx, uv.getY(i) * nz);
  const m = new THREE.Mesh(geo, e.dots); m.position.y = .032; m.receiveShadow = true; m.userData.dispose = () => geo.dispose(); g.add(m);
  return { g, say: 'Listening, probably.' };
};

F.slider = (e, W, D, r) => {
  const g = new THREE.Group(), n = clamp(Math.round(D / .34), 1, 5), caps = [];
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * (D * .9 / n);
    g.add(box(e.dark, W * .84, .014, .05, 0, 0, z, false));
    const c = box(i % 3 === 1 ? e.accent : e.light, .13, .1, Math.min(.2, D * .8 / n), 0, 0, z); c.userData.to = (r() - .5) * W * .7; c.position.x = c.userData.to; g.add(c); caps.push(c);
  }
  let next = 2 + r() * 5;
  return {
    g,
    tick(t, dt) { if (t > next) { caps[(r() * n) | 0].userData.to = (r() - .5) * W * .7; next = t + 1.5 + r() * 6; } caps.forEach(c => { c.position.x = ease(c.position.x, c.userData.to, dt, 3); }); },
    press() { caps.forEach(c => { c.userData.to = (r() - .5) * W * .7; }); }, say: 'Adjusted itself.',
  };
};

F.lamps = (e, W, D, r) => {
  const g = new THREE.Group(), n = clamp(Math.floor(W / .2), 2, 10), rows = D > 1.1 ? 2 : 1, leds = [];
  g.add(box(e.dark, W * .9, .02, Math.min(D * .8, .22 * rows + .08)));
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const m = cyl(e.ledOff, .05, .035, (i - (n - 1) / 2) * (W * .82 / n), .02, (j - (rows - 1) / 2) * .22, false); g.add(m); leds.push(m); }
  let count = (r() * 200) | 0, next = 0; const ci = (r() * 3) | 0;
  return {
    g,
    tick(t) {
      const flash = t - e.pressT > .15 && t - e.pressT < .5;
      if (t > next || flash) { if (t > next) { count++; next = t + .35 + r() * .3; } leds.forEach((m, i) => { m.material = flash || (count >> (i % 10)) & 1 ? e.led[ci] : e.ledOff; }); }
    },
    say: 'Keeps a count.',
  };
};

F.lamp = (e, W, D, r) => {
  const g = new THREE.Group(), R = Math.min(W, D) * .3; g.add(cyl(e.grey, R * 1.3, .04));
  const mat = e.led[(r() * 3) | 0].clone(); const d = M(G.dome, mat, R, R * .8, R, 0, .04, 0); d.userData.dispose = () => mat.dispose(); g.add(d);
  const ph = r() * 6;
  return { g, tick(t) { const b = Math.pow(Math.max(0, Math.sin(t * 2.1 + ph)), 6) + (t - e.pressT < .4 ? 1 : 0); mat.emissiveIntensity = .15 + b * 2.4; }, say: 'Noted.' };
};

F.toggles = (e, W, D, r) => {
  const g = new THREE.Group(), n = clamp(Math.floor(W / .4), 1, 5), sw = [];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (W * .9 / n);
    g.add(cyl(e.grey, .13, .03, x)); g.add(cyl(e.metal, .07, .05, x));
    const p = new THREE.Group(); p.position.set(x, .05, 0); p.add(cyl(e.metal, .03, .24)); p.add(M(G.sph, e.light, .058, .058, .058, 0, .25, 0));
    p.userData.to = r() < .5 ? -.5 : .5; p.rotation.x = p.userData.to; g.add(p); sw.push(p);
  }
  let next = 3 + r() * 8; const flip = () => { const p = sw[(r() * n) | 0]; p.userData.to *= -1; };
  return { g, tick(t, dt) { if (t > next) { flip(); next = t + 4 + r() * 9; } sw.forEach(p => { p.rotation.x = ease(p.rotation.x, p.userData.to, dt, 14); }); }, press: flip, say: 'Switched.' };
};

F.button = (e, W, D, r) => {
  const g = new THREE.Group(), R = Math.min(W, D) * .33; g.add(cyl(e.grey, R * 1.25, .04));
  const cap = new THREE.Group(); cap.add(cyl(e.accent, R, .09)); cap.add(M(G.dome, e.accent, R, R * .35, R, 0, .09, 0)); cap.position.y = .03; g.add(cap);
  if (r() < .5) { const l = label(e, r, 2); l.position.set(0, .004, R * 1.25 + .1); g.add(l); }
  let down = 0;
  return { g, tick(t, dt) { down = Math.max(0, down - dt); cap.position.y = ease(cap.position.y, down > 0 ? -.03 : .03, dt, 20); }, press() { down = .25; }, say: 'Purpose not stated.' };
};

F.slot = (e, W, D, r) => {
  const g = new THREE.Group(); g.add(box(e.grey, W * .9, .03, .2)); g.add(box(e.dark, W * .78, .034, .06, 0, 0, 0, false));
  const card = box(e.light, W * .6, .5, .022, 0, -.52, 0); g.add(card);
  let out = 0, next = 6 + r() * 10;
  return {
    g,
    tick(t, dt) { if (t > next) { out = 1.6; next = t + 9 + r() * 14; } out = Math.max(0, out - dt); card.position.y = ease(card.position.y, out > 0 ? -.07 : -.3, dt, 6); },
    press() { out = 1.6; }, say: 'Offered something, then took it back.',
  };
};

F.pill = (e, W, D, r) => {
  const g = new THREE.Group(), R = Math.min(D * .4, .3), L = W * .9 - 2 * R;
  const cap = (mat, rr, h) => { g.add(box(mat, L, h, rr * 2)); g.add(cyl(mat, rr, h, -L / 2)); g.add(cyl(mat, rr, h, L / 2)); };
  cap(e.grey, R * 1.16, .03); cap(e.screen, R, .045);
  const dot = cyl(e.led[0], R * .34, .008, 0, .046, 0, false); g.add(dot);
  const ph = r() * 6;
  return { g, tick(t) { dot.position.x = Math.sin(t * 1.4 + ph) * L / 2; }, say: 'It was already looking.' };
};

F.jack = (e, W, D, r) => {
  const g = new THREE.Group(); g.add(cyl(e.grey, .22, .03)); g.add(cyl(e.metal, .115, .05)); g.add(cyl(e.dark, .07, .056, 0, 0, 0, false));
  if (r() < .6) { const l = label(e, r, 2); l.position.set(0, .004, .32); g.add(l); }
  return { g, say: 'Nothing is plugged in.' };
};

F.fan = (e, W, D, r) => {
  const g = new THREE.Group(), R = Math.min(W, D) * .44; g.add(cyl(e.grey, R * 1.06, .03)); g.add(cyl(e.dark, R, .034, 0, 0, 0, false));
  const rot = new THREE.Group(); rot.position.y = .04; g.add(rot);
  for (let i = 0; i < 3; i++) { const b = box(e.grey, R * 1.8, .014, R * .3, 0, 0, 0, false); b.rotation.y = i * Math.PI / 3; rot.add(b); }
  g.add(cyl(e.metal, R * .2, .09)); g.add(box(e.metal, R * 2.1, .02, .035, 0, .07, 0)); const b2 = box(e.metal, R * 2.1, .02, .035, 0, .07, 0); b2.rotation.y = Math.PI / 2; g.add(b2);
  let sp = 3, to = 3, next = 4;
  return { g, tick(t, dt) { if (t > next) { to = r() < .3 ? 0 : 2 + r() * 14; next = t + 3 + r() * 8; } sp = ease(sp, to, dt, 1.2); rot.rotation.y += sp * dt; }, press() { to = 26; next = e.t + 1.5; }, say: 'Something moved air.' };
};

F.meter = (e, W, D, r) => {
  const g = new THREE.Group(); g.add(box(e.dark, W * .94, .03, D * .9)); g.add(box(e.light, W * .86, .036, D * .78, 0, 0, 0, false));
  const pz = D * .3, len = Math.min(D * .56, W * .4);
  for (let i = 0; i < 9; i++) { const a = -1 + i * .25, m = box(e.dark, .016, .004, i % 4 ? .05 : .09, Math.sin(a) * len, .036, pz - Math.cos(a) * len, false); m.rotation.y = -a; g.add(m); }
  const p = new THREE.Group(); p.position.set(0, .042, pz); p.add(box(e.accent, .022, .01, len * .95, 0, 0, -len * .475, false)); g.add(p); g.add(cyl(e.dark, .045, .05, 0, 0, pz));
  let to = 0, next = 0, kick = 0;
  return { g, tick(t, dt) { if (t > next) { to = (r() - .5) * 1.6; next = t + .4 + r() * 2.5; } kick = Math.max(0, kick - dt * 2); p.rotation.y = ease(p.rotation.y, -(to * (1 - kick) + kick) + Math.sin(t * 31) * .012, dt, 6); }, press() { kick = 1; }, say: 'Measured you.' };
};

F.handle = (e, W) => {
  const g = new THREE.Group(), x = W * .38;
  g.add(cyl(e.metal, .05, .22, -x)); g.add(cyl(e.metal, .05, .22, x)); g.add(box(e.metal, 2 * x + .14, .07, .11, 0, .2, 0));
  return { g, say: 'For carrying, perhaps.' };
};

F.hatch = (e, W, D, r) => {
  const g = new THREE.Group(), w = W * .88, d = D * .86, t = .018;
  g.add(box(e.dark, w, .006, t, 0, 0, -d / 2, false)); g.add(box(e.dark, w, .006, t, 0, 0, d / 2, false));
  g.add(box(e.dark, t, .006, d, -w / 2, 0, 0, false)); g.add(box(e.dark, t, .006, d, w / 2, 0, 0, false));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { g.add(cyl(e.metal, .05, .016, sx * (w / 2 - .12), 0, sz * (d / 2 - .12), false)); const s = box(e.dark, .07, .004, .012, sx * (w / 2 - .12), .016, sz * (d / 2 - .12), false); s.rotation.y = r() * 3; g.add(s); }
  const l = label(e, r, 4); l.position.set(0, .004, 0); g.add(l);
  return { g, say: 'Not for you to open.' };
};

// ---- rules: which part goes on which piece ----------------------------------
const POOL = {
  '1x1': ['jack', 'lamp', 'button', 'dial', 'eyes', 'screen', 'toggles', 'antenna', 'blank'],
  '2x1': ['eyes', 'vents', 'slider', 'lamps', 'slot', 'pill', 'toggles', 'screen', 'blank'],
  '3x1': ['screen', 'slider', 'lamps', 'vents', 'handle', 'keys', 'toggles'],
  '2x2': ['screen', 'dial', 'grille', 'keys', 'fan', 'meter', 'hatch', 'blank'],
  '3x2': ['screen', 'keys', 'grille', 'hatch', 'slider', 'meter'],
  '3x3': ['screen', 'grille', 'keys', 'fan', 'hatch'],
};
const ONCE = { antenna: 1, handle: 1 };

export function pickFeature(w, d, h, used, onSide = false) {
  const pool = POOL[`${Math.min(3, Math.max(w, d))}x${Math.min(3, Math.min(w, d))}`] || POOL['2x2'];
  const start = Math.floor(h * pool.length);
  let best = null, bestN = 1e9;
  for (let k = 0; k < pool.length; k++) {
    const name = pool[(start + k) % pool.length], n = used[name] || 0;
    if ((ONCE[name] && n >= ONCE[name]) || (onSide && name === 'antenna')) continue;
    if (n < bestN) { best = name; bestN = n; }
  }
  return best || 'blank';
}

export function buildFeature(name, e, w, d, seed, noTurn = false) {
  const r = mulberry(seed);
  const turn = !noTurn && (d > w || (d === w && r() < .5 && name !== 'screen'));
  const W = (turn ? d : w), D = (turn ? w : d);
  const f = (F[name] || F.blank)(e, W, D, r);
  if (turn) f.g.rotation.y = Math.PI / 2;
  f.name = name;
  return f;
}

// ---- parts on the outside wall ----------------------------------------------
// side: 0 +x, 1 +z, 2 -x, 3 -z. Built in the brick's own frame with y = 0 at its underside. opt.name is the part
// for kind 'face' (a top part turned to sit on the wall); opt.drop is how far below the brick the table is.
export function buildSide(kind, e, side, w, d, h, seed, opt = {}) {
  const r = mulberry(seed), g = new THREE.Group(), out = { g, name: kind };
  const nx = [1, 0, -1, 0][side], nz = [0, 1, 0, -1][side];
  const along = (side % 2 ? w : d), off = (r() - .5) * Math.max(0, along - .9);
  const px = nx * w / 2 + (nx ? 0 : off), pz = nz * d / 2 + (nz ? 0 : off);
  if (kind === 'face') {
    // On a wall the part is turned so that what was its far edge on a table is now its top edge.
    const f = buildFeature(opt.name, e, along - .3, h - .2, seed, false);
    const hold = new THREE.Group(); hold.add(f.g); // f.g may carry its own quarter turn, so the wall turn goes on a holder
    hold.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(nz, 0, -nx), new THREE.Vector3(nx, 0, nz), new THREE.Vector3(0, -1, 0)));
    hold.position.set(nx * w / 2, h / 2, nz * d / 2); g.add(hold);
    out.tick = f.tick; out.press = f.press; out.say = f.say; out.name = f.name;
  } else if (kind === 'wheel') {
    const R = .3, y = Math.max(.1, h * .5), k = M(G.knurl, e.mod, R, .15, R, px - nx * R * .45, y, pz - nz * R * .45);
    g.add(k); let to = 0, next = 3 + r() * 6;
    out.tick = (t, dt) => { if (t > next) { to += (r() - .5) * 3; next = t + 3 + r() * 8; } k.rotation.y = ease(k.rotation.y, to, dt, 4); };
    out.press = () => { to += 1.2; }; out.say = 'Set to something.';
  } else if (kind === 'nub') {
    const m = cyl(e.accent, .07, .09, px + nx * .02, 0, pz + nz * .02); m.rotation.z = nx ? Math.PI / 2 : 0; m.rotation.x = nz ? Math.PI / 2 : 0; m.position.y = Math.max(.12, h * .5); g.add(m);
    out.say = 'Purpose not stated.';
  } else if (kind === 'cable') {
    const y0 = Math.min(.3, h * .5), pts = [], fl = -(opt.drop || 0);
    const tx = -nz, tz = nx; let wob = (r() - .5) * 2;
    pts.push(new THREE.Vector3(px - nx * .05, y0, pz - nz * .05), new THREE.Vector3(px + nx * .3, y0, pz + nz * .3), new THREE.Vector3(px + nx * .62, (y0 + fl) * .45 + .1, pz + nz * .62), new THREE.Vector3(px + nx * .95, fl + .07, pz + nz * .95));
    for (let s = 1; s <= 7; s++) { const dist = .95 + s * s * .55; wob += (r() - .5) * 1.6; pts.push(new THREE.Vector3(px + nx * dist + tx * wob * s * .5, fl + .045, pz + nz * dist + tz * wob * s * .5)); }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, .045, 6);
    const mat = [e.dark, e.accent, e.light][(r() * 3) | 0], tube = new THREE.Mesh(geo, mat); tube.castShadow = true; tube.receiveShadow = true; tube.userData.dispose = () => geo.dispose(); g.add(tube);
    const plug = cyl(e.metal, .075, .16, px + nx * .06, 0, pz + nz * .06); plug.rotation.z = nx ? Math.PI / 2 : 0; plug.rotation.x = nz ? Math.PI / 2 : 0; plug.position.y = y0; g.add(plug);
    out.say = 'Goes somewhere.';
  }
  return out;
}

export function disposeGroup(g) {
  g.traverse(o => { if (o.userData.dispose) o.userData.dispose(); if (o.isInstancedMesh) o.dispose(); });
}
