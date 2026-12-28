// Presentation only. Pieces, IDs, notes, shares, scores, probabilities and path points all come
// from mechanics.mjs; this module turns them into HTML strings. It runs in the browser for the
// live page and in Node for the static (no-JavaScript) build, so it never touches the DOM.
import * as M from './mechanics.mjs';

export const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const show = piece => piece.replaceAll(' ', '·');
const num = (value, digits = 2) => { const r = Number(value.toFixed(digits)); return String(r === 0 ? 0 : r); };
const fixed = value => value.toFixed(2);
export const pct = p => p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`;
const idText = id => id === null ? 'ID pending' : `ID ${id}`;
const NOTE = Object.fromEntries(M.NOTES.map(note => [note.key, note]));
const label = key => NOTE[key].label;
const quote = key => `“${label(key)}”`;
const arrow = (dir, d, viewBox) => `<svg class="arrow arrow-${dir}" viewBox="${viewBox}" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
const EAST = arrow('e', 'M0 5.5h22.8M18 1l4.8 4.5L18 10', '0 0 24 11');
const SOUTH = arrow('s', 'M8 0v22.2M1.4 15.6 8 22.2l6.6-6.6', '0 0 16 24');

/** Everything the page draws for one prompt, computed once. */
export function model({ subject = 'cat', verb = 'sat', covered = [], mode = 'greedy', seed = 1 } = {}) {
  const state = M.createState({ subject, verb, covered, mode, seed });
  const scores = M.scoresFor(state);
  const other = M.traceFor(M.createState({ subject: subject === 'cat' ? 'king' : 'cat', verb, covered }));
  const distribution = M.distributionFor(state);
  const top = distribution.reduce((best, item) => item.probability > best.probability ? item : best);
  return { state, trace: scores.trace, scores, distribution, other, top };
}

// One meaning per colour: which leg wrote it.
const ROLES = ['faint', 'who', 'verb', 'glue'];
export const legKey = leg => leg.kind === 'start' ? 'start' : leg.kind === 'worked' ? 'worked' : `p${leg.index}`;
const legRole = leg => leg.kind === 'start' ? 'start' : leg.kind === 'worked' ? 'worked' : ROLES[leg.index] ?? 'faint';
const UNIT_NEEDS = { cosy: 'a cat together with sitting or sleeping', grand: 'royalty together with sitting' };
/** Which heard legs fed a unit that fired (for linking the worked-out leg back to its words). */
export function feedsOf(trace) {
  const fired = trace.units.filter(unit => unit.amount > 0).flatMap(unit => Object.keys(unit.reads));
  return trace.legs.filter(leg => leg.kind === 'heard' && Object.keys(leg.wrote).some(key => fired.includes(key))).map(legKey);
}

/* ---------- Pieces ---------- */
const SLAB = { sage: ['#7f8b6e', '#66745f', '#c0c7ac', '#dde1c9'], terra: ['#b16c4f', '#874d3a', '#db9672', '#f1c19a'] };
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
function slab(kind) {
  const [left, right, top, dot] = SLAB[kind];
  let dots = '';
  for (let x = 6; x < 74; x += 2) for (let y = 6; y < 38; y += 2) {
    const d = Math.abs(x - 40) / 36 + Math.abs(y - 22) / 18;
    if (d < 0.92 && BAYER[(y / 2) & 3][(x / 2) & 3] < Math.round(9 - (y - 4) / 4)) dots += `<rect x="${x}" y="${y}" width="1.4" height="1.4" fill="${dot}"/>`;
  }
  return `<svg class="flow-slab" viewBox="0 0 80 58" aria-hidden="true" shape-rendering="crispEdges"><polygon points="4,22 40,40 40,50 4,32" fill="${left}"/><polygon points="40,40 76,22 76,32 40,50" fill="${right}"/><polygon points="4,22 40,4 76,22 40,40" fill="${top}"/>${dots}</svg>`;
}
/** Piece tiles. With `act` they are toggle buttons; without, a plain list. */
export function piecesHTML(pieces, ids, { selected = -1, generated = 0, act = null, live = true, compact = false } = {}) {
  const items = pieces.map((piece, index) => {
    const fresh = index >= pieces.length - generated;
    const inner = `${slab(fresh ? 'terra' : 'sage')}<strong>${esc(show(piece))}</strong><small>${idText(ids[index])}</small>`;
    const cls = `flow-piece${index === selected ? ' selected' : ''}`;
    const body = act
      ? `<button type="button" class="${cls}" data-act="${act}" data-idx="${index}" data-fid="${act}-${index}" aria-pressed="${index === selected}"${live ? '' : ' disabled'}>${inner}</button>`
      : `<span class="${cls}">${inner}</span>`;
    return `<li class="piece${fresh ? ' appended generated' : ''}">${body}</li>`;
  }).join('');
  return `<ol class="token-list piece-row${compact ? ' compact-row' : ''}">${items}</ol>`;
}
const choice = (act, value, current, live, text = value) =>
  `<button type="button" class="seg-button" data-act="${act}" data-val="${value}" data-fid="${act}-${value}" aria-pressed="${value === current}"${live ? '' : ' disabled'}>${esc(text)}</button>`;
/** Who / did-what switcher shared by sections 01 and 04. */
export function switcherHTML(m, { live = true } = {}) {
  return `<div class="switcher"><span class="switch-group"><span class="switch-label">Who</span>${M.SUBJECTS.map(s => choice('subject', s, m.state.subject, live)).join('')}</span>`
    + `<span class="switch-group"><span class="switch-label">Did what</span>${M.VERBS.map(v => choice('verb', v, m.state.verb, live)).join('')}</span></div>`;
}
export function pendingNote(pieces, ids) {
  const pending = pieces.filter((piece, index) => ids[index] === null);
  return pending.length ? `<p class="small side-note">The fixture has no ID for ${pending.map(p => esc(show(p))).join(' and ')} yet. No ID is invented here.</p>` : '';
}
/** Real fixture splits for the word picker. */
export const WORDS = M.FIXTURE.examples.filter(e => e.ids.length > 1 && !e.text.includes(' '));
export function splitHTML(wordIndex = 0, { live = true } = {}) {
  const word = WORDS[wordIndex];
  const picker = WORDS.length > 1 ? `<div class="word-picker">${WORDS.map((w, i) =>
    `<button type="button" data-act="word" data-idx="${i}" data-fid="word-${i}" aria-pressed="${i === wordIndex}"${live ? '' : ' disabled'}>${esc(w.text)}</button>`).join('')}</div>` : '';
  return `${picker}<figure class="split-example"><p class="split-word">${esc(word.text)}</p><p class="split-arrow" aria-hidden="true">${SOUTH}</p>`
    + piecesHTML(word.pieces, word.ids, { compact: true })
    + `<figcaption>Real cl100k_base split · one word, ${word.ids.length} pieces.</figcaption></figure>`;
}

/* ---------- Cards: six stored numbers, eight readable notes ---------- */
export function vectorHTML(row, { scale = 1, caption = 'Six stored numbers' } = {}) {
  const cells = row.map((value, index) => {
    const sign = value > 0 ? 'positive' : value < 0 ? 'negative' : 'zero';
    const m = Math.min(1, Math.abs(value) / scale);
    return `<div class="ex-component"><span class="ex-index" aria-hidden="true">${index + 1}</span><span class="ex-cell ${sign}" aria-label="Number ${index + 1}: ${num(value)}" title="Number ${index + 1}: ${num(value, 4)}"><i class="ex-dot" style="--m:${num(m, 3)}" aria-hidden="true"></i><b>${num(value)}</b></span></div>`;
  }).join('');
  return `<div class="ex-vector" role="group" aria-label="${esc(caption)}">${cells}</div>`;
}
export function notesHTML(reads, { scale = 1, written = null } = {}) {
  const rows = M.NOTES.map(note => {
    const value = Math.max(0, reads[note.key]);
    const leak = written && value > 0.005 && !(note.key in written);
    return `<div class="note-read${value > 0.005 ? ' is-on' : ''}${leak ? ' is-leak' : ''}"><dt>${esc(note.label)}</dt><dd><span class="note-track" aria-hidden="true"><span style="width:${num(Math.min(100, value / scale * 100), 1)}%"></span></span><b>${num(value)}</b>${leak ? '<em>overlap</em>' : ''}</dd></div>`;
  }).join('');
  return `<dl class="note-reads">${rows}</dl>`;
}
// A row of the reader's board: a lamp for a note, lit as strongly as the note reads. A note that nothing wrote, and that reads only
// because its direction lies near others, lights as a ring.
function lampRow(note, value, { overlap = false, from = '' } = {}) {
  return `<div class="note-lamp${value > 0.005 ? ' is-on' : ''}"><dt><i class="dv-lamp${overlap ? ' dv-lamp--ring' : ''}" style="--v:${num(Math.min(1, value))}" aria-hidden="true"></i>${esc(note.label)}</dt><dd>${overlap ? '<em>overlap</em>' : from ? `<span>${esc(from)}</span>` : ''}<b>${num(value)}</b></dd></div>`;
}
// The card is a module of the modular device, with its six numbers on the screen. The reader clipped onto it has a lamp for each note.
export function cardHTML(m, index) {
  const piece = m.state.pieces[index], row = M.embeddingFor(piece), reads = M.readNotes(row), written = M.PIECES[piece].starts;
  const lamps = M.NOTES.map(note => { const value = Math.max(0, reads[note.key]); return lampRow(note, value, { overlap: value > 0.005 && !(note.key in written) }); }).join('');
  return `<div class="dv card-lookup"><div class="dv-lay"><div class="dv-rig" style="--w:342;--h:206">`
    + `<svg class="dv-lines" viewBox="0 0 342 206" aria-hidden="true"><path class="dv-cord card-cord" d="M176 176H190a12 12 0 0 1 12 12V208"/><path class="dv-cord card-cord-wide" d="M176 176H342"/></svg>`
    + `<div class="dv-m dv-m--screen" style="--x:18;--y:8;--w:150"><div class="dv-face"><p class="card-piece"><strong>${esc(show(piece))}</strong><span>${idText(m.state.ids[index])}</span></p>${vectorHTML(row, { scale: 0.6 })}</div></div>`
    + `<i class="dv-clip" style="--x:10;--y:176;--w:166"></i>`
    + `<div class="card-say" style="--x:200;--y:14"><p><span>the ID looks up:</span><br>this card</p><p><span>on the card:</span><br>six numbers</p><p><span>the reader:</span><br>eight notes,<br>one lamp each</p></div></div>`
    + `<dl class="dv-board note-lamps">${lamps}</dl></div></div>`;
}

/* ---------- Listening and working out ---------- */
// Steps A and B of section 03. Both read the same trace, so one function works out both drawings:
// `listen` is the pieces as modules, the cables they are heard through and the reader on the last one, `work` what the last piece works out from its card, and the exact numbers.
function listenParts(m, { live = true } = {}) {
  const { trace, state } = m;
  const heard = trace.legs.filter(leg => leg.kind === 'heard');
  const last = trace.rowIndex, x = index => 28 + index * 70, top = 86;
  // One cable from each earlier piece into the last, as wide as its share. They go in side by side, nearest piece first, so none cross.
  // A covered piece keeps its cable and its share, but the cable is hollow: it is still listened to and carries nothing.
  const wide = leg => 2 + 26 * leg.share, gap = 3;
  let into = x(last) - (heard.reduce((sum, leg) => sum + wide(leg), 0) + gap * (heard.length - 1)) / 2;
  const cables = heard.map(leg => {
    const width = wide(leg), sx = x(leg.index), ex = into + width / 2, rise = top - 34 - (last - leg.index) * 20; into += width + gap;
    const d = `M${sx} ${top}C${sx} ${rise} ${num(ex, 1)} ${rise} ${num(ex, 1)} ${top}`;
    return `<g class="listen-cable role-${legRole(leg)}"><path d="${d}" stroke-width="${num(width, 1)}"/>${leg.covered ? `<path class="listen-hollow" d="${d}" stroke-width="${num(Math.max(0.8, width - 2.4), 1)}"/>` : ''}`
      + `<path class="listen-plug" d="M${num(sx - width / 2 - 1.5, 1)} ${top - 5}h${num(width + 3, 1)}v6h-${num(width + 3, 1)}zM${num(ex - width / 2 - 0.8, 1)} ${top - 5}h${num(width + 1.6, 1)}v6h-${num(width + 1.6, 1)}z"/></g>`;
  }).join('');
  const shares = heard.map(leg => `<span class="listen-share" style="--x:${num(x(leg.index) + wide(leg) / 2 + 5, 1)};--y:${top - 22}">${pct(leg.share)}</span>`).join('');
  const face = (piece, row) => `<span class="dv-face"><strong>${esc(show(piece))}</strong><span class="listen-dots">${row.map(value =>
    `<i class="${value > 0 ? '' : value < 0 ? 'negative' : 'zero'}" style="--m:${num(Math.min(1, Math.abs(value) / 1.3))}"></i>`).join('')}</span></span>`;
  const spoken = heard.map(leg => `${show(leg.piece)} ${pct(leg.share)}${leg.covered ? ', covered' : ''}`).reverse().join('; ');
  const modules = state.pieces.map((piece, index) => {
    const at = `style="--x:${x(index) - 28};--y:${top};--w:56"`;
    if (index === last) return `<span class="dv-m dv-m--screen" ${at} aria-hidden="true">${face(piece, trace.afterListening)}</span>`;
    const on = state.covered.includes(index);
    return `<button type="button" class="listen-piece" ${at} data-act="cover" data-idx="${index}" data-fid="cover-${index}" aria-pressed="${on}" aria-label="${on ? 'uncover' : 'cover'} ${esc(show(piece))}"${live ? '' : ' disabled'}>`
      + `<span class="dv-m dv-m--screen">${face(piece, M.embeddingFor(piece))}${on ? '<i class="dv-m dv-m--dot listen-lid"></i>' : ''}</span><span class="listen-do">${on ? 'uncover' : 'cover'}</span></button>`;
  }).join('');
  const wroteBy = key => trace.legs.filter(leg => leg.kind !== 'worked' && key in leg.wrote).map(leg => leg.kind === 'start' ? 'its own' : show(leg.piece));
  const lamps = M.NOTES.map(note => {
    const value = Math.max(0, trace.notes.afterListening[note.key]), by = wroteBy(note.key);
    return lampRow(note, value, { overlap: value > 0.005 && !by.length, from: by[0] === 'its own' ? by.join(' + ') : by.length ? `from ${by.join(' + ')}` : '' });
  }).join('');
  // Each rule adds up its notes against one bar. The board draws the sum, each part in the colour of the piece its note was heard from.
  // A sum that crosses the bar writes a note and lights the rule's lamp.
  const full = 2.4, at = value => num(Math.min(value, full) / full * 100, 2);
  const roleOf = key => { const leg = heard.find(leg => key in leg.wrote); return leg ? legRole(leg) : 'faint'; };
  const rules = trace.units.map(unit => {
    const on = unit.amount > 0, bar = num(unit.threshold);
    const parts = Object.keys(unit.reads).map(key => [key, trace.notes.afterListening[key]]).filter(([, value]) => value > 0.005)
      .map(([key, value]) => `<span class="work-part role-${roleOf(key)}" style="width:${at(value)}%">${esc(label(key))} ${num(value)}</span>`).join('');
    return `<div class="work-rule${on ? ' is-on' : ''}"><p class="work-note"><i class="dv-lamp" style="--v:${num(Math.min(1, unit.amount))}" aria-hidden="true"></i><strong>${esc(label(unit.writes))}</strong><span>${on ? `writes ${num(unit.amount)}` : 'writes nothing'}</span></p>`
      + `<p class="work-sum">${parts}<i class="work-bar" style="left:${at(unit.threshold)}%" aria-hidden="true"></i></p>`
      + `<p class="work-why"><span>${num(unit.input)}, ${on ? 'over' : 'under'} the bar of ${bar}</span><span>needs ${UNIT_NEEDS[unit.key]}</span></p></div>`;
  }).join('');
  const rows = trace.legs.map(leg => {
    const what = leg.kind === 'start' ? `starts as ${show(leg.piece)}` : leg.kind === 'worked' ? `works out ${label(Object.keys(leg.wrote)[0])}` : `hears ${leg.covered ? 'a covered piece' : show(leg.piece)}`;
    const wrote = Object.entries(leg.wrote).map(([key, value]) => `${label(key)} ${num(value, 4)}`).join(', ') || 'nothing';
    return `<tr><th scope="row">${esc(what)}</th><td>${leg.kind === 'heard' ? num(leg.share * 100, 2) + '%' : '—'}</td><td>${esc(wrote)}</td><td>[${leg.after.map(value => num(value, 3)).join(', ')}]</td></tr>`;
  }).join('');
  const listen = `<figure class="listen-figure"><p class="switch-label">Cover a word to see what goes missing</p><div class="dv"><div class="dv-lay">`
    + `<div class="dv-rig" style="--w:342;--h:188"><svg class="dv-lines" viewBox="0 0 342 188" role="img" aria-label="How much ${esc(show(trace.piece))} hears from each earlier piece: ${esc(spoken)}">${cables}<path class="dv-cord listen-cord" d="M308 159V190"/><path class="dv-cord listen-cord-wide" d="M340 150H380"/></svg>`
    + `${shares}${modules}<i class="dv-clip" style="--x:275;--y:150;--w:66"></i></div>`
    + `<div class="dv-board listen-board"><p id="listen-board-label">${esc(show(trace.piece))}’s card, after listening</p><dl class="note-lamps" aria-labelledby="listen-board-label">${lamps}</dl></div></div></div>`
    + `<figcaption>Thicker arc = larger share of what is heard.</figcaption></figure>`;
  const work = `<div class="dv"><div class="dv-board work-board">${rules}</div></div>`
    + `<details class="ex-details explanation"><summary>Inspect the exact numbers</summary><p>Every row below is computed from the one above it. Shares are a softmax of hand-written match scores; a share times ${M.LISTEN_GAIN} is the amount copied.</p>`
    + `<table><caption>The card of ${esc(show(trace.piece))}, step by step</caption><thead><tr><th>Step</th><th>Share</th><th>Writes</th><th>Six stored numbers afterwards</th></tr></thead><tbody>${rows}</tbody></table>`
    + `<p class="ex-label">The finished card</p>${vectorHTML(trace.output, { scale: 2.4, caption: 'The finished card: six stored numbers' })}${notesHTML(trace.notes.output, { scale: 2.6 })}</details>`;
  return { listen, work };
}
export const listenHTML = (m, options) => listenParts(m, options).listen;
export const workHTML = (m, options) => listenParts(m, options).work;

/* ---------- The path: a three-number view of the card's journey ---------- */
const VB = { w: 720, h: 500, cx: 350, cy: 245, scale: 74, pitch: 24 * Math.PI / 180, centre: [0.55, 1.75, 0.5] };
function project(point, yaw) {
  const t = yaw * Math.PI / 180, x = point[0] - VB.centre[0], y = point[1] - VB.centre[1], z = point[2] - VB.centre[2];
  const x1 = x * Math.cos(t) + z * Math.sin(t), z1 = -x * Math.sin(t) + z * Math.cos(t);
  return [Number((VB.cx + VB.scale * x1).toFixed(1)), Number((VB.cy - VB.scale * (y * Math.cos(VB.pitch) - z1 * Math.sin(VB.pitch))).toFixed(1))];
}
export const RAY = 1.12;
export function pathSVG(m, yaw = -18) {
  const { trace, other, scores, top } = m;
  const line = (a, b, attrs) => { const p = project(a, yaw), q = project(b, yaw); return `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" ${attrs}/>`; };
  const floor = point => [point[0], 0, point[2]];
  let out = '';
  for (let x = -2; x <= 3; x++) out += line([x, 0, -2], [x, 0, 3], 'class="path-grid"');
  for (let z = -2; z <= 3; z++) out += line([-2, 0, z], [3, 0, z], 'class="path-grid"');
  const origin = project(trace.legs[0].viewTo, yaw), finish = project(trace.legs.at(-1).viewTo, yaw);
  const rays = scores.candidates.map(candidate => {
    const tip = M.viewOf(candidate.direction).map(value => value * RAY), p = project(tip, yaw), win = !top.aggregate && top.piece === candidate.piece;
    // Labels sit on the outer side; near the middle they sit away from where the path heads.
    const left = Math.abs(p[0] - origin[0]) < 70 ? finish[0] > origin[0] : p[0] < origin[0];
    return { svg: line([0, 0, 0], tip, `class="path-ray${win ? ' is-top' : ''}"`), text: `<g class="path-candidate${win ? ' is-top' : ''}"><circle cx="${p[0]}" cy="${p[1]}" r="${win ? 5 : 3.5}"/><text x="${p[0] + (left ? -10 : 10)}" y="${p[1] + 4}" text-anchor="${left ? 'end' : 'start'}">${esc(show(candidate.piece))}</text></g>` };
  });
  out += rays.map(ray => ray.svg).join('');
  const points = [trace.legs[0].viewFrom, ...trace.legs.map(leg => leg.viewTo)];
  out += `<polyline class="path-shadow" points="${points.slice(1).map(point => project(floor(point), yaw).join(',')).join(' ')}"/>`;
  out += points.slice(1).map(point => line(point, floor(point), 'class="path-drop"')).join('');
  // Ghost: where the other subject would have sent the card, from the point the two paths part.
  other.legs.forEach((leg, index) => {
    const mine = trace.legs[index];
    if (!mine || mine.viewTo.some((value, axis) => Math.abs(value - leg.viewTo[axis]) > 1e-9) || mine.viewFrom.some((value, axis) => Math.abs(value - leg.viewFrom[axis]) > 1e-9)) out += line(leg.viewFrom, leg.viewTo, 'class="path-ghost"');
  });
  const ghostEnd = project(other.legs.at(-1).viewTo, yaw);
  if (other.legs.at(-1).viewTo.some((value, axis) => Math.abs(value - trace.legs.at(-1).viewTo[axis]) > 1e-9)) out += `<circle class="path-ghost-end" cx="${ghostEnd[0]}" cy="${ghostEnd[1]}" r="3"/>`;
  const moving = trace.legs.filter(leg => leg.kind !== 'start');
  out += moving.map(leg => line(leg.viewFrom, leg.viewTo, `class="path-leg role-${legRole(leg)}" data-leg="${legKey(leg)}"`)).join('');
  out += moving.slice(0, -1).map(leg => { const p = project(leg.viewTo, yaw); return `<circle class="path-stop" cx="${p[0]}" cy="${p[1]}" r="4"/>`; }).join('');
  const s = project(trace.legs[0].viewTo, yaw), e = project(trace.legs.at(-1).viewTo, yaw);
  out += `<circle class="path-start" data-leg="start" data-k="start" cx="${s[0]}" cy="${s[1]}" r="6"/><text class="path-label" x="${s[0] - 12}" y="${s[1] + 4}" text-anchor="end">start</text>`;
  out += `<circle class="path-end" data-leg="end" data-k="end" cx="${e[0]}" cy="${e[1]}" r="7"/>`;
  out += rays.map(ray => ray.text).join('');
  out += moving.map(leg => line(leg.viewFrom, leg.viewTo, `class="path-hit" data-k="${legKey(leg)}"`)).join('');
  const where = top.aggregate ? 'no candidate stands out' : `furthest along the direction of ${show(top.piece)}`;
  return `<svg class="path-svg" viewBox="0 0 ${VB.w} ${VB.h}" role="img" aria-label="The card of ${esc(show(trace.piece))} drawn as a path. It starts with ${esc(label('thing'))}, moves once for each piece it hears and once for what it works out, and ends ${esc(where)}.">${out}</svg>`;
}
/** Sentence chips and legend that link to the legs. */
export function pathChipsHTML(m, { live = true } = {}) {
  const { trace, state, top } = m;
  const chip = (key, role, text, extra = '') => `<button type="button" class="path-chip role-${role}${extra}" data-k="${key}" data-fid="chip-${key}"${live ? '' : ' disabled'}>${esc(text)}</button>`;
  const last = trace.rowIndex;
  const words = state.pieces.slice(0, last).map((piece, index) => chip(`p${index}`, ROLES[index] ?? 'faint', state.covered.includes(index) ? '· · ·' : show(piece), state.covered.includes(index) ? ' is-covered' : ''));
  const worked = trace.legs.some(leg => leg.kind === 'worked');
  return `<div class="path-sentence" data-feeds="${feedsOf(trace).join(' ')}">${words.join('')}${chip('start', 'start', show(trace.piece))}<span class="path-then" aria-hidden="true">${EAST}</span>${chip('end', 'end', top.aggregate ? '?' : show(top.piece))}`
    + `${chip('worked', 'worked', worked ? '+ worked out' : '+ nothing worked out', worked ? '' : ' is-covered')}</div>`;
}
export function captionFor(key, m) {
  const { trace, top } = m;
  if (!key) return 'Point at a word or a leg of the path to see what it wrote.';
  if (key === 'start') return `${show(trace.piece)} · where the card starts: ${Object.keys(trace.legs[0].wrote).map(quote).join(', ')}`;
  if (key === 'end') return top.aggregate ? 'Where the card ends up · no candidate stands out, so “all other tokens” leads' : `Where the card ends up · furthest along the direction of ${show(top.piece)} (${pct(top.probability)})`;
  if (key === 'worked') {
    const fired = trace.units.filter(unit => unit.amount > 0);
    if (!fired.length) return 'Nothing worked out · no pair of notes is on the card together';
    return fired.map(unit => `Worked out from ${Object.keys(unit.reads).filter(k => trace.notes.afterListening[k] > 0.5).map(label).join(' and ')} together · writes ${quote(unit.writes)}`).join(' · ');
  }
  const leg = trace.legs.find(candidate => legKey(candidate) === key);
  if (!leg) return '';
  if (leg.covered) return `Covered · still listened to (${pct(leg.share)}), but it offers nothing`;
  const wrote = Object.keys(leg.wrote).map(quote).join(', ');
  return leg.share < 0.06 ? `${show(leg.piece)} · barely heard (${pct(leg.share)}) · adds a trace of ${wrote}` : `${show(leg.piece)} · heard ${pct(leg.share)} · writes ${wrote}`;
}

/* ---------- Scores and the 100% strip ---------- */
export function scoresHTML(m) {
  const { scores, trace, distribution, top } = m, full = 7.2;
  const rows = scores.candidates.map(candidate => {
    const segments = candidate.parts.map((part, index) => part > 0.004
      ? `<span class="score-seg role-${legRole(trace.legs[index])}" style="width:${num(part / full * 100, 2)}%" title="${esc(captionFor(legKey(trace.legs[index]), m).split(' · ')[0])}: +${num(part)}"></span>` : '').join('');
    const win = !top.aggregate && top.piece === candidate.piece;
    return `<div class="score-row${win ? ' is-top' : ''}"><dt>${esc(show(candidate.piece))}</dt><dd><span class="score-track">${segments}</span><b>${fixed(candidate.score)}</b></dd></div>`;
  }).join('');
  const rest = `<div class="score-row is-other${top.aggregate ? ' is-top' : ''}"><dt>all other tokens</dt><dd><span class="score-track"><span class="score-seg role-other" style="width:${num(scores.other / full * 100, 2)}%"></span></span><b>${fixed(scores.other)}</b></dd></div>`;
  return `<dl class="score-bars">${rows}${rest}</dl><ul class="path-legend score-legend"><li class="role-start">its own note</li><li class="role-glue">heard from ·on</li><li class="role-verb">heard from the verb</li><li class="role-who">heard from who</li><li class="role-faint">heard from The</li><li class="role-worked">worked out from both</li><li class="role-other">fixed stand-in</li></ul>`;
}
/** The strip holds the shares; a line drops from each slice to its own name, so a thin slice stays readable. */
export function ribbonHTML(m, selection = null) {
  const { distribution, top } = m, column = 100 / distribution.length;
  let from = 0;
  const slices = distribution.map((item, index) => {
    const share = item.probability * 100, middle = from + share / 2, chosen = selection && (item.aggregate ? selection.aggregate : selection.piece === item.piece);
    from += share;
    return { item, share, middle, label: (index + 0.5) * column, name: item.aggregate ? 'all other tokens' : show(item.piece), cls: chosen ? ' chosen' : !selection && item === top ? ' is-top' : '' };
  });
  const segments = slices.map(({ item, share, cls }) => `<span class="ribbon-seg ${item === top ? 'seg-top' : 'seg-n'}${cls.replace(' is-top', '')}" style="flex-basis:${num(share, 3)}%"></span>`).join('');
  const lines = slices.map(({ middle, label, cls }) => `<path class="ribbon-line${cls}" d="M${num(middle, 2)} 0V20L${num(label, 2)} 80V100"/>`).join('');
  const names = slices.map(({ item, name, cls }) => `<li class="ribbon-name${cls}"><b>${pct(item.probability)}</b> ${esc(name)}</li>`).join('');
  const at = selection && m.state.mode === 'sample' ? selection.seed / 4294967296 : null;
  const needle = at === null ? '' : `<span class="ribbon-needle${at > 0.5 ? ' is-late' : ''}" style="left:${num(at * 100, 2)}%"><small>draw ${num(at, 3)}</small></span>`;
  return `<div class="ribbon" aria-hidden="true">${segments}${needle}</div><svg class="ribbon-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg><ol class="ribbon-names">${names}</ol>`;
}

/* ---------- Append ---------- */
export function statusText(m, results) {
  const latest = results.at(-1);
  if (!latest) return `Cycle 1 · ${m.state.mode === 'greedy' ? 'greedy would take' : 'sampling could take any piece; most likely is'} ${m.top.aggregate ? '“all other tokens”' : show(m.top.piece)}.`;
  if (latest.stopReason === 'outside-fixture') return '“All other tokens” was chosen. A real model would pick one particular token from its vocabulary; this toy stops instead of inventing one.';
  if (latest.stopReason === 'demo-limit') return 'Two pieces generated. The demo stops here; a model would carry on until a stopping rule.';
  const picked = latest.selection;
  return `Cycle ${latest.generated} · chose ${show(picked.piece)}${picked.scripted ? ' (scripted, not computed)' : ` at ${pct(picked.probability)}`}${latest.mode === 'sample' && !picked.scripted ? ` · draw ${num(picked.seed / 4294967296, 3)}` : ''}.`;
}
export function appendHTML(m, results) {
  const latest = results.at(-1);
  const table = count => `<p class="small cards-count">Cards on the table: ${count}. Every one has to be kept for the next piece to listen to.</p>`;
  if (!latest) return `${piecesHTML(m.state.pieces, m.state.ids)}<p class="text-box">${esc(m.state.text)}</p><p class="small">Choose a piece in section 04 and it is appended here.</p>${table(m.state.pieces.length)}`;
  if (latest.generated === 0) return `${piecesHTML(latest.pieces, latest.ids)}<p class="text-box">${esc(latest.text)}</p><p class="small">Nothing was appended: the choice fell outside this toy's handful of candidates.</p>${table(latest.pieces.length)}`;
  const before = latest.pieces.slice(0, latest.pieces.length - 1).join(''), fresh = latest.pieces.at(-1);
  return piecesHTML(latest.pieces, latest.ids, { generated: latest.generated })
    + `<p class="text-box">${esc(before)}<mark>${esc(fresh)}</mark></p>`
    + `<p class="small">The new piece gets a fresh card: its own starting notes, with nothing heard yet.</p>${table(latest.pieces.length)}`;
}
