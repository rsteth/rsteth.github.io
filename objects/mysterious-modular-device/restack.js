// The scroll piece under the 2015 entry: the seven modules are cut out of the 2015 picture and restacked as a column.
// The small network that guesses on the screen, and the reader on it, are those of the "read" page (read/mind.js):
// both are trained here in the page, so every guess and lamp is computed.
import * as M from './read/mind.js';

const root = document.getElementById('restack'), part = n => root.querySelector('.restack__' + n), stage = part('stage'), text = part('text'), lamps = part('lamps'), lampLine = document.getElementById('restack-lamp');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- the small network, its stream, and its reader ------------------------------------------------
const GROW = 900, READ = 500, LAYER = 1, INK = '#b9ffe0', LAMP = '#ff6a33';
const net = { G: M.makeGrammar(1), dev: M.makeDevice(1), rnd: M.mulberry(77), o: M.scratch(), ctx: [0, 3, 5], hits: [], rdr: null, st: null, z: new Float64Array(M.N), top: new Int32Array(M.K), y: new Float64Array(M.D), at: 0, ticks: 0 };
const id = () => M.ctxOf(...net.ctx);
function look() { M.run(net.dev, id(), net.o); if (net.st) M.read(net.rdr, net.o.x[LAYER], net.z, net.top, net.y); }
let reading = false; // the last screen, where a lamp is described: each one stays twice as long
function work(now) {
  const t = performance.now();
  if (net.dev.steps < GROW) {
    while (net.dev.steps < GROW && performance.now() - t < 4) M.growDevice(net.dev, net.G, 4, GROW);
    look();
  } else if (!net.st) {
    if (!net.rdr) { const tr = M.traces(net.dev); net.rdr = M.makeReader(5, 'trained', tr.X[LAYER], tr.Y[LAYER], net.G); }
    M.trainReader(net.rdr, 12, READ);
    if (net.rdr.steps >= READ) { net.st = M.study(net.rdr, net.dev, net.G, LAYER); look(); }
  }
  if (now - net.at > (net.dev.steps < GROW ? 320 : reading ? 4800 : 2400)) {
    net.at = now; net.ticks++;
    const next = M.sampleNext(net.G, id(), net.rnd); net.hits.push(next === net.o.guess); if (net.hits.length > 12) net.hits.shift();
    net.ctx = [next, net.ctx[0], net.ctx[1]]; look();
  }
}
// The lit lamp whose description fits best. The two numbers have room of their own, so only the words after them change.
function sayLamp() {
  let b = null; if (net.st) for (const j of net.top) if (j >= 0 && net.z[j] > 0 && (!b || net.st.lamps[j].fit > b.fit)) b = net.st.lamps[j];
  const ok = b && b.text; lampLine.classList.toggle('on', !!ok); if (!ok) return;
  const [n, fit, says] = lampLine.querySelectorAll('b, i'); n.textContent = b.j + 1; fit.textContent = Math.round(b.fit * 100); says.textContent = b.text + '.';
}

// ---- drawing ---------------------------------------------------------------------------------------
function glyph(c, tok, x, y, s, col, lw) {
  const sh = tok >> 1, hollow = tok & 1, k = hollow ? s - lw : s; c.beginPath();
  if (sh === 0) c.arc(x, y, k * .5, 0, 6.2832);
  else if (sh === 1) { const r = k * .58; c.moveTo(x, y - r * .92); c.lineTo(x + r, y + r * .74); c.lineTo(x - r, y + r * .74); c.closePath(); }
  else if (sh === 2) c.rect(x - k * .43, y - k * .43, k * .86, k * .86);
  else c.rect(x - k * .6, y - k * .2, k * 1.2, k * .4);
  if (hollow) { c.lineWidth = lw; c.strokeStyle = col; c.lineJoin = 'round'; c.stroke(); } else { c.fillStyle = col; c.fill(); }
}
function lampGrid(c, x, y, w, h, cols) {
  const rows = M.N / cols, cw = w / cols, ch = h / rows, r = Math.min(cw, ch) * .32, top = net.st ? net.st.zmax || 1 : 1;
  for (let j = 0; j < M.N; j++) {
    const px = x + (j % cols + .5) * cw, py = y + ((j / cols | 0) + .5) * ch, lv = net.st ? clamp(net.z[j] / top, 0, 1) : 0;
    c.globalAlpha = .35; c.strokeStyle = INK; c.lineWidth = Math.max(1, r * .14); c.beginPath(); c.arc(px, py, r, 0, 7); c.stroke();
    if (lv > 0) { c.globalAlpha = .55 + .45 * lv; c.fillStyle = LAMP; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); }
  }
  c.globalAlpha = 1;
}
function face(c, w, h) {
  c.fillStyle = '#0c1110'; c.fillRect(0, 0, w, h);
  [2, 1, 0].forEach((q, i) => { c.globalAlpha = [.35, .6, .95][i]; glyph(c, net.ctx[q], w * (.24 + i * .26), h * .2, w * .13, INK, w * .017); });
  c.globalAlpha = 1; glyph(c, net.o.guess, w / 2, h * .57, w * .44, INK, w * .045);
  net.hits.forEach((ok, i) => { c.globalAlpha = ok ? 1 : .55; c.fillStyle = ok ? INK : LAMP; c.fillRect(w * (.1 + i * .068), h * (ok ? .885 : .905), w * .036, h * (ok ? .045 : .012)); });
  c.globalAlpha = 1;
  // the gloss that the 2015 render has across the upper part of the screen
  c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h * .66); c.lineTo(0, h * .28); c.fill();
}
function fit(cv, w, h) { const d = Math.min(devicePixelRatio || 1, 3), W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return c; }

// ---- the modules, and where each one goes ------------------------------------------------------------
// The seven modules are cut out of the 2015 picture. x, y, w, h in that picture's pixels; then where the module's own
// middle is, since two of them have a part that sticks out at the side.
const CUT = [
  { n: 'speaker', x: 645, y: 857, w: 305, h: 185, mid: 797 }, { n: 'camera', x: 490, y: 857, w: 154, h: 185, mid: 567 },
  { n: 'dot', x: 494, y: 674, w: 150, h: 182, mid: 569 }, { n: 'dial', x: 466, y: 496, w: 178, h: 178, mid: 570, clip: '30px 5px, 36px 0, 172px 0, 178px 6px, 178px 172px, 172px 178px, 36px 178px, 30px 172px, 30px 156px, 0 156px, 0 38px, 30px 38px' },
  { n: 'vents', x: 795, y: 322, w: 148, h: 173, mid: 868 }, { n: 'lenses', x: 498, y: 322, w: 296, h: 173, mid: 646 },
  { n: 'screen', x: 645, y: 496, w: 326, h: 360, mid: 797, clip: '0 6px, 6px 0, 292px 0, 298px 6px, 298px 38px, 326px 38px, 326px 74px, 302px 74px, 303px 354px, 297px 360px, 6px 360px, 0 354px' },
];
const GAP = 20, world = part('world'), TALL = CUT.reduce((s, m) => s + m.h + GAP, 0) + 260;
{
  const add = (cls, w, h) => { const d = document.createElement('div'); d.className = cls; d.style.width = w + 'px'; d.style.height = h + 'px'; world.append(d); return d; };
  world.line = add('', 14, 100); world.line.style.background = '#a9abae'; world.line.style.borderRadius = '7px';
  world.dot = add('', 34, 34); world.dot.style.cssText += 'border-radius:50%;background:' + LAMP;
  world.mast = add('m', 46, 285); world.mast.style.backgroundPosition = '-700px -38px';
  let y = 0; for (const m of CUT) { y += m.h; m.to = -y; y += GAP; m.el = add('m', m.w, m.h); m.el.style.backgroundPosition = `${-m.x}px ${-m.y}px`; m.el.style.borderRadius = '10px'; if (m.clip) { m.el.style.borderRadius = 0; m.el.style.clipPath = `polygon(${m.clip})`; } }
  world.top = -y;
  const s = CUT[6]; s.cv = document.createElement('canvas'); s.cv.style.cssText = 'left:26px;top:24px;width:248px;height:309px;border-radius:9px;opacity:0'; s.el.append(s.cv);
  world.tape = document.createElement('canvas'); world.tape.style.cssText = 'width:340px;height:110px;transform-origin:0 0'; world.append(world.tape);
  world.clamp = add('', 0, 0); world.clamp.style.cssText = `width:214px;height:52px;border:14px solid ${LAMP};border-radius:10px`;
  world.cord = add('', 400, 10); world.cord.style.background = '#1b1917';
}
let seen = -1, was = '', H = 0, W = 0;
const measure = () => { H = stage.clientHeight; W = stage.clientWidth; was = ''; }; new ResizeObserver(measure).observe(stage);
function drawStack(now) {
  const box = root.getBoundingClientRect(); if (!H) measure();
  // Nothing has moved, no new glyph and no dot on its way up: leave the picture as it is.
  const key = `${Math.round(clamp(-box.top, -H, box.height) * 2)} ${net.ticks} ${!!net.st}`, fresh = seen !== net.ticks + (net.st ? .5 : 0) || !was; if (key === was && now - net.at > 700) return;
  was = key;
  let p = clamp(-box.top / (box.height - H), 0, 1) * 4; if (calm) p = Math.min(4, Math.round(p)); // four screens, one for each line of text
  const step = clamp(Math.floor(p), 0, 3); [...text.children].forEach((e, i) => e.classList.toggle('on', i === step));
  if (box.top > H * .5 && !calm) p = 0; reading = step === 3;
  const free = H - text.firstElementChild.offsetHeight - 42, k = smooth((p - .45) / 1), inn = smooth((p - 1.75) / .35), rd = smooth((p - 2.85) / .35);
  const s0 = Math.min(free / 1090, W / 620), s1 = free / TALL, sc = lerp(s0, s1, k);
  // At first the world's middle is the phone's; at the end it is the column's, moved left to make room for the lamps.
  const panelW = clamp(W * .36, 120, 190), shift = -rd * (panelW * .5 + 14), base = 12 + lerp(1040 * s0, (TALL - 120) * s1, k);
  world.style.transform = `translate(${shift}px,${base}px) scale(${sc})`;
  CUT.forEach((m, i) => {
    const kk = smooth((p - .45 - i * .06) / .62), arc = Math.sin(kk * Math.PI) * (i % 2 ? 1 : -1) * 130;
    const x0 = m.x - 720, y0 = m.y - 1042, x1 = m.x - m.mid, y1 = m.to;
    m.el.style.transform = `translate(${lerp(x0, x1, kk) + arc}px,${lerp(y0, y1, kk)}px)`;
  });
  // The antenna comes down behind the column and becomes the line that runs through it.
  const a = smooth((p - .45) / .5), b = smooth((p - .95) / .5);
  world.mast.style.transform = `translate(${lerp(-20, -23, a)}px,${lerp(-1004, -1004 + 300, a)}px)`; world.mast.style.opacity = 1 - smooth((p - .75) / .2);
  world.line.style.opacity = b; const up = -world.top + 40; world.line.style.transform = `translate(-7px,${-up * b}px) scaleY(${(up + 50) * b / 100})`;
  const run = calm ? 2 : (now - net.at) / 650; world.dot.style.opacity = inn && run < 1 ? 1 : 0; world.dot.style.transform = `translate(-17px,${lerp(30, -up, clamp(run, 0, 1))}px)`;
  const scr = CUT[6].cv; scr.style.opacity = inn; if (inn && (fresh || !scr.dataset.on)) { scr.dataset.on = 1; face(fit(scr, 248, 309), 248, 309); }
  world.tape.style.opacity = inn; world.tape.style.transform = 'translate(-170px,42px)';
  if (inn && (fresh || !world.tape.dataset.on)) { world.tape.dataset.on = 1; const c = fit(world.tape, 340, 110); c.clearRect(0, 0, 340, 110); [2, 1, 0].forEach((q, i) => { c.globalAlpha = [.35, .6, 1][i]; glyph(c, net.ctx[q], 62 + i * 108, 58, 74, '#24211f', 9); }); c.globalAlpha = 1; }
  const at = CUT[2]; world.clamp.style.opacity = world.cord.style.opacity = rd; world.clamp.style.transform = `translate(${-107 + (1 - rd) * 160}px,${at.to + at.h / 2 - 26}px)`;
  const L = lamps, lh = panelW * 1.5, lx = W / 2 + shift + 152 * sc + 30;
  L.style.width = panelW + 'px'; L.style.height = lh + 'px'; L.style.opacity = rd; L.style.transform = `translate(${Math.min(lx, W - panelW)}px,${clamp(base + (at.to + at.h / 2) * sc - lh * .62, 8, free - lh)}px)`;
  world.cord.style.width = Math.max(0, (Math.min(lx, W - panelW) - W / 2 - shift) / sc - 105) + 'px'; world.cord.style.transform = `translate(105px,${at.to + at.h / 2 - 5}px)`;
  if (rd && (fresh || !L.dataset.on)) { L.dataset.on = 1; const c = fit(L, panelW, lh); c.fillStyle = '#0c1110'; c.fillRect(0, 0, panelW, lh); lampGrid(c, panelW * .06, panelW * .06, panelW * .88, lh - panelW * .12, 4); sayLamp(); }
  seen = net.ticks + (net.st ? .5 : 0);
}

// ---- the clock: runs only while the piece is on screen or about to be ------------------------------------
root.classList.add('restack--live');
for (const t of ['selectstart', 'dragstart']) root.addEventListener(t, e => e.preventDefault());
// The reading device comes in as soon as the page itself has, so it has learned and is standing there on arrival.
const reading1 = document.querySelector('.device__frame--read'), bring = () => { reading1.src = reading1.dataset.src; };
if (document.readyState === 'complete') bring(); else addEventListener('load', bring, { once: true });
let running = false, near = false;
function frame(now) { if (!near) { running = false; return; } work(now); drawStack(now); requestAnimationFrame(frame); }
new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near && !running) { running = true; requestAnimationFrame(frame); } }, { rootMargin: '60% 0px' }).observe(root);
