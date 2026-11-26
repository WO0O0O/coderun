// Screen renderers. Markup is built from strings with every value escaped; no inline style attributes (the CSP forbids them):
// a value that CSS needs (a width, a position) travels as data-css="prop:value;prop:value" and applyCss() sets it through the CSSOM.
import { dateOfDay, langName, puzzleNumber, archiveDays, calendarDays, calendarState, tablesIn, flavourFor } from './model.js';
import { RUN_SIZE } from '../engine/score.mjs';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ico = (id, cls) => '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="icons.svg#' + id + '"/></svg>';
const $ = (doc, s) => doc.querySelector(s);
const $$ = (doc, s) => Array.prototype.slice.call(doc.querySelectorAll(s));
export const fmtDate = (n) => dateOfDay(n).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateShort = (n) => dateOfDay(n).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

// CSS values from data-css attributes, applied through the CSSOM (allowed under style-src 'self').
export function applyCss(root) {
  Array.prototype.forEach.call(root.querySelectorAll('[data-css]'), (el) => {
    el.dataset.css.split(';').forEach((kv) => {
      const i = kv.indexOf(':');
      if (i > 0) el.style.setProperty(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
    });
    el.removeAttribute('data-css');
  });
}

// Own lettering: per-letter mixed faces on key headers only. Rotation classes only on the free-standing home echo.
const RF = ['r1', 'r1', 'r2', 'r1', 'r3', 'r1', 'r2', 'r3'], RV = ['', 'up', '', 'dn', '', '', 'up', 'dn'];
export function ransomHtml(text, rot) {
  let h = '<span class="sr">' + esc(text) + '</span><span aria-hidden="true">';
  let i = 0;
  text.split(' ').forEach((w, wi) => {
    if (wi) h += '<span class="sp"></span>';
    h += '<span class="wd">';
    for (const ch of w) { const k = i % 8; h += '<span class="rl ' + RF[k] + ' ' + RV[k] + (rot ? ' rot' + k : '') + '">' + esc(ch) + '</span>'; i++; }
    h += '</span>';
  });
  return h + '</span>';
}
export function ransom(el, text, rot) {
  const keep = el.querySelector('.b');
  el.innerHTML = ransomHtml(text, rot);
  if (keep) el.appendChild(keep);
}

// Home scene (Slice Gate round 3): a night skyline in perspective, from a fixed seed so it never changes. Own subject: rows of slanted towers receding
// to a vanishing point on a street grid, a moon cut into table rows, searchlights and a halftone haze (the last two are plain elements the motion
// module moves). The scene is a stack of layers, each its own svg element, so the motion module can move a layer on the GPU. The view box is the
// 1600 x 900 view plus 64 units of spare width each side (the layers are 108 percent wide and drift sideways).
// Depth rows d0 (far, small, dark) to d5 (near, bigger, outlined). Sizes are in view units: a tower is at most 110 wide and 540 tall.
export function buildScene(el) {
  const VX = 1060, VY = 470, VB = 'viewBox="-64 0 1728 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"';
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const lyr = (name, cls, body) => '<svg class="lyr ' + cls + '" data-lyr="' + name + '" ' + VB + '>' + body + '</svg>';
  // sky: gradient, a haze band on the horizon, and the moon (a disc cut by thin bars, so it reads as table rows)
  let sky = '<defs><linearGradient id="rhSky" x1="0" y1="0" x2="0" y2="1"><stop class="s0" offset="0"/><stop class="s1" offset=".55"/><stop class="s2" offset="1"/></linearGradient>' +
    '<linearGradient id="rhGlow" x1="0" y1="0" x2="0" y2="1"><stop class="g0" offset="0"/><stop class="g1" offset=".6"/><stop class="g0" offset="1"/></linearGradient>' +
    '<clipPath id="rhMoon"><circle cx="1250" cy="200" r="84"/></clipPath></defs>' +
    '<rect class="sky" x="-64" y="0" width="1728" height="900"/><rect class="glow" x="-64" y="' + (VY - 150) + '" width="1728" height="190"/>' +
    '<circle class="halo" cx="1250" cy="200" r="104"/><circle class="moon" cx="1250" cy="200" r="84"/><g clip-path="url(#rhMoon)">';
  for (let k = 0; k < 6; k++) sky += '<rect class="mbar" x="1150" y="' + (214 + k * 16) + '" width="200" height="' + (3 + k * 1.4).toFixed(1) + '"/>';
  sky += '</g>';
  // halftone haze above the horizon: rows of dots that grow toward the horizon
  let ht = '';
  for (let r = 0; r < 9; r++) {
    const y = VY - 24 - r * 33, rad = 7.2 - r * 0.78;
    let d = '';
    for (let x = -64 + (r % 2 ? 17 : 0); x <= 1664; x += 34) d += 'M' + (x - rad).toFixed(1) + ',' + y + 'a' + rad.toFixed(1) + ',' + rad.toFixed(1) + ' 0 1,0 ' + (rad * 2).toFixed(1) + ',0a' + rad.toFixed(1) + ',' + rad.toFixed(1) + ' 0 1,0 -' + (rad * 2).toFixed(1) + ',0z';
    ht += '<path class="dot" d="' + d + '"/>';
  }
  // ground: a plane under the horizon with street lines running to the vanishing point and a few cross streets
  let g = '<polygon class="gnd" points="-64,' + VY + ' 1664,' + VY + ' 1664,900 -64,900"/>';
  for (let x = -1400; x <= 3400; x += 240) g += '<line class="gl" x1="' + VX + '" y1="' + VY + '" x2="' + x + '" y2="900"/>';
  for (const s of [0.12, 0.2, 0.3, 0.45, 0.65, 0.9]) { const y = (VY + (900 - VY) * s).toFixed(0); g += '<line class="gx" x1="-64" y1="' + y + '" x2="1664" y2="' + y + '"/>'; }
  g += '<line class="hz" x1="-64" y1="' + VY + '" x2="1664" y2="' + VY + '"/>';
  // towers: six depth rows, far to near, grouped into three layers (far, mid, near)
  const ROWS = [[0.10, 55, 175], [0.15, 80, 235], [0.22, 110, 290], [0.32, 140, 340], [0.46, 160, 360], [0.66, 190, 380]];
  // a few stars (their own seed, so the towers do not move)
  let sd = 5;
  const r2 = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let i = 0; i < 46; i++) { const cx = -40 + r2() * 1680, cy = 12 + r2() * 250, rr = 1 + r2() * 1.4; if (Math.hypot(cx - 1250, cy - 200) > 125) sky += '<circle class="star" cx="' + cx.toFixed(0) + '" cy="' + cy.toFixed(0) + '" r="' + rr.toFixed(1) + '"/>'; }
  const lay = { far: '', mid: '', near: '' };
  ROWS.forEach(([s, hmin, hmax], k) => {
    const gy = VY + (900 - VY) * s, step = 140 * s * 1.2;
    let body = '';
    for (let x = -120; x < 1700; x += step) {
      if (rnd() < 0.22) continue;
      const w = 140 * s * (0.8 + 0.3 * rnd()), h = hmin + (hmax - hmin) * Math.pow(rnd(), 1.4), sk = h * 0.14, c = Math.floor(rnd() * 3);
      const f = (n) => n.toFixed(0);
      body += '<polygon class="t d' + k + ' c' + c + '" points="' + f(x) + ',' + f(gy) + ' ' + f(x + w) + ',' + f(gy) + ' ' + f(x + w + sk) + ',' + f(gy - h) + ' ' + f(x + sk) + ',' + f(gy - h) + '"/>';
      const cw = w * 0.3, ch = w * 0.18;
      body += '<polygon class="cp d' + k + ' c' + c + '" points="' + f(x + sk) + ',' + f(gy - h) + ' ' + f(x + w + sk) + ',' + f(gy - h) + ' ' + f(x + w + sk + cw) + ',' + f(gy - h - ch) + ' ' + f(x + sk + cw) + ',' + f(gy - h - ch) + '"/>';
      if (k >= 2 && k <= 3 && rnd() < 0.55) body += '<line class="wn" x1="' + f(x + w * 0.5) + '" y1="' + f(gy - 8) + '" x2="' + f(x + w * 0.5 + sk * (h - 16) / h) + '" y2="' + f(gy - h + 8) + '" stroke-width="' + (w * 0.3).toFixed(1) + '"/>';
    }
    lay[k < 2 ? 'far' : k < 4 ? 'mid' : 'near'] += body;
  });
  el.innerHTML = lyr('sky', 'sky-l', sky) + lyr('ht', 'ht', ht) + '<div class="beam b1" data-beam></div><div class="beam b2" data-beam></div>' + lyr('gnd', 'gnd-l', g) +
    lyr('far', 'tw', lay.far) + lyr('mid', 'tw', lay.mid) + lyr('near', 'tw', lay.near);
}

export function buildStatic(doc) {
  $$(doc, '[data-r]').forEach((h) => ransom(h, h.dataset.r, false));
  buildScene($(doc, '#scene'));
  let t = '';
  for (let i = 0; i <= 20; i++) { const x = i * 5, h = i % 5 === 0 ? 14 : 8; t += '<line x1="' + x + '" y1="30" x2="' + x + '" y2="' + (30 - h) + '" vector-effect="non-scaling-stroke"/>'; }
  $(doc, '#ticks').innerHTML = t;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let b = '';
  const n = 14;
  for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, r = i % 2 ? 26 + rnd() * 5 : 40 + rnd() * 10; b += (i ? ' ' : '') + (r * Math.cos(a)).toFixed(1) + ',' + (r * Math.sin(a)).toFixed(1); }
  $(doc, '#burst').innerHTML = '<polygon points="' + b + '" fill="var(--hue)" stroke="var(--white)" stroke-width="2.5"/><text y="-2">new</text><text y="12">streak</text>';
}

export function setEcho(doc, text) {
  const el = $(doc, '#echo');
  el.innerHTML = '';
  const a = doc.createElement('span');
  a.className = 'disp';
  el.appendChild(a);
  ransom(a, text, true);
  return a;
}

export function fillHome(doc, v) {
  const out = v.today > v.last; // past the last published day: no puzzle today, the archive still works
  $(doc, '#homeSub').textContent = out ? 'Steal the right rows. Five cases a day.' : 'Five cases a day. Run #' + puzzleNumber(v.today);
  $(doc, '#playNo').textContent = v.played ? 'played ' + v.played.score + '/' + RUN_SIZE : v.started ? 'continue' : out ? 'none today' : '#' + puzzleNumber(v.today);
  const note = $(doc, '#homeNote');
  const msg = v.notice === 'corrupt' ? 'Saved progress on this device could not be read and was reset.' : !v.persistent ? 'Progress is not being saved on this device (storage is blocked). You can still play.' : '';
  note.textContent = msg;
  note.hidden = !msg;
}

function banners(doc, arch) { $$(doc, '[data-banner]').forEach((b) => { b.hidden = !arch; }); }

// The briefing (the screen after Play today): a heist dossier. Left, the five cases of the run as case-file cards (kind and level only: nothing about the
// answers); right, the targets panel (run, date, language, tables, streak, a flavour line); below, the call to action. Every value from data goes in with textContent.
const STAMP = { hit: 'Cracked', miss: 'Busted', cur: 'Next', '': 'Classified' };
function caseCard(doc, c, i, state) {
  const card = doc.createElement('div');
  card.className = 'slab card k ' + state + (state === 'cur' ? ' lay' : '');
  card.dataset.card = String(i);
  card.style.setProperty('--i', String(i));
  const dt = doc.createElement('dt'), dd = doc.createElement('dd');
  dt.className = 'cno';
  const w = doc.createElement('span'), n = doc.createElement('span');
  w.className = 'cw'; w.textContent = 'Case ';
  n.className = 'cn disp num'; n.textContent = String(i + 1);
  dt.appendChild(w); dt.appendChild(n);
  const badge = doc.createElement('span');
  badge.className = 'badge ' + (c.kind === 'write' ? 'wr' : 'rd');
  badge.textContent = c.kind === 'write' ? 'Write' : 'Read';
  const lv = doc.createElement('span');
  lv.className = 'lv'; lv.textContent = 'Level ' + c.level;
  const meter = doc.createElement('span');
  meter.className = 'meter lvl';
  meter.setAttribute('role', 'img');
  meter.setAttribute('aria-label', 'Level ' + c.level + ' of 5');
  for (let k = 0; k < 5; k++) { const seg = doc.createElement('i'); seg.className = k < c.level ? 'on' : ''; meter.appendChild(seg); }
  const stamp = doc.createElement('span');
  stamp.className = 'stamp'; stamp.textContent = STAMP[state];
  dd.appendChild(badge); dd.appendChild(lv); dd.appendChild(meter); dd.appendChild(stamp);
  card.appendChild(dt); card.appendChild(dd);
  return card;
}
export function fillDash(doc, v) {
  const { day, dayN, entry } = v;
  banners(doc, v.arch);
  $(doc, '#dashNo').textContent = '#' + puzzleNumber(dayN);
  $(doc, '#tgtRun').textContent = '#' + puzzleNumber(dayN);
  $(doc, '#dashDay').textContent = v.arch ? 'Archive' : 'Today';
  $(doc, '#dashDate').textContent = fmtDate(dayN);
  $(doc, '#dashStreak').textContent = v.streak;
  $(doc, '#tgtLang').textContent = langName(day.lang);
  $(doc, '#tgtTables').textContent = String(tablesIn(day));
  $(doc, '#tgtFlavour').textContent = flavourFor(day, dayN);
  const real = day.placeholder !== true;
  $(doc, '#ctxQ').textContent = real ? 'Five cases, easy to hard. Each one is right or wrong.' : 'Placeholder day: this run has no cases yet.';
  const dl = $(doc, '#ctxDl');
  dl.textContent = '';
  const results = entry ? entry.results : (v.run && v.run.results) || [];
  (real ? day.cases : []).forEach((c, i) => {
    const r = results[i];
    dl.appendChild(caseCard(doc, c, i, r === 'hit' ? 'hit' : r === 'miss' ? 'miss' : i === results.length && !entry ? 'cur' : ''));
  });
  const act = $(doc, '#dashActions');
  if (entry) {
    act.innerHTML = '<div class="slab h played-band" role="status"><span class="big disp num">' + Number(entry.score) + '</span><span><b>' + (v.arch ? 'Played: ' : 'Today: played, ') + Number(entry.score) + ' of ' + RUN_SIZE + ' cracked</b><br>Your result is saved on this device.</span></div>' +
      '<button class="slab h btn" data-view="' + Number(dayN) + '"><span class="sk">See your result<span class="ar" aria-hidden="true">&rarr;</span></span></button>' +
      '<button class="slab k btn" data-go="arch"><span class="sk">Play an earlier day</span></button>';
  } else {
    const label = v.done > 0 ? 'Continue the run (' + Number(v.done) + ' of ' + RUN_SIZE + ' done)' : 'Start the run';
    act.innerHTML = '<button class="slab h btn cta" data-go="call"><i class="ping" aria-hidden="true"></i><span class="sk">' + label + '<span class="ar" aria-hidden="true">&rarr;</span></span></button><p class="hint">' + (real ? 'Write a query or read one. Submit once per case.' : 'Placeholder day: the real cases arrive later.') + '</p>';
  }
}

// An icon (fixed markup) followed by text set with textContent.
function iconLine(doc, el, icon, text) {
  el.innerHTML = ico(icon);
  const sp = doc.createElement('span');
  sp.textContent = text;
  el.appendChild(sp);
}

// Result grid. Every cell is set with textContent, never as markup, so a column name or a value that looks like HTML stays plain text.
export function renderGrid(doc, host, columns, rows, { caption = '', max = 20 } = {}) {
  host.textContent = '';
  const t = doc.createElement('table');
  t.className = 'pz-t';
  if (caption) { const c = doc.createElement('caption'); c.className = 'sr'; c.textContent = caption; t.appendChild(c); }
  const head = doc.createElement('tr');
  columns.forEach((name) => { const th = doc.createElement('th'); th.scope = 'col'; th.textContent = String(name); head.appendChild(th); });
  const thead = doc.createElement('thead'); thead.appendChild(head); t.appendChild(thead);
  const tb = doc.createElement('tbody');
  rows.slice(0, max).forEach((r) => {
    const tr = doc.createElement('tr');
    r.forEach((v) => {
      const td = doc.createElement('td');
      if (v === null) { td.className = 'nl'; td.textContent = 'NULL'; } else if (v && typeof v === 'object') td.textContent = '[binary]'; else td.textContent = String(v);
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  host.appendChild(t);
  const note = doc.createElement('p');
  note.className = 'pz-more';
  if (!rows.length) note.textContent = 'No rows.';
  else if (rows.length > max) note.textContent = 'Showing the first ' + max + ' rows.';
  if (note.textContent) host.appendChild(note);
}

// The case screen (id s-call is kept from the copy so the transitions and layout rules stay in place): case v.idx of the run.
export function fillCall(doc, v) {
  const { day, idx } = v;
  banners(doc, v.arch);
  const placeholder = day.placeholder === true;
  const cs = placeholder ? null : day.cases[idx];
  const rc = $(doc, '#recap');
  rc.textContent = '';
  const bits = placeholder ? [['Run ', '#' + puzzleNumber(v.dayN)]] : [['Case ', (idx + 1) + ' of ' + RUN_SIZE], ['Level ', String(cs.level)], ['', cs.kind === 'write' ? 'Write' : 'Read']];
  bits.forEach(([a, b]) => { const sp = doc.createElement('span'); sp.appendChild(doc.createTextNode(a)); const bb = doc.createElement('b'); bb.textContent = b; sp.appendChild(bb); rc.appendChild(sp); });
  const pips = $(doc, '#pips');
  pips.textContent = '';
  for (let i = 0; i < RUN_SIZE; i++) { const li = doc.createElement('li'); li.className = v.results[i] || (i === idx && !placeholder ? 'cur' : ''); li.setAttribute('aria-label', 'Case ' + (i + 1) + ': ' + (v.results[i] === 'hit' ? 'cracked' : v.results[i] === 'miss' ? 'busted' : i === idx ? 'now' : 'to come')); pips.appendChild(li); }
  $(doc, '#pz').hidden = placeholder;
  $(doc, '#pzPlaceholder').hidden = !placeholder;
  if (placeholder) return;
  $(doc, '#pzTitle').textContent = cs.title;
  $(doc, '#puzzleQ').textContent = cs.question;
  const host = $(doc, '#pzTables');
  host.textContent = '';
  cs.tables.forEach((t) => {
    const box = doc.createElement('div'); box.className = 'pz-tbl';
    const n = doc.createElement('div'); n.className = 'pz-tn'; n.textContent = t.name; box.appendChild(n);
    const g = doc.createElement('div'); box.appendChild(g);
    renderGrid(doc, g, t.columns.map((c) => c.name), t.rows, { caption: 'Table ' + t.name, max: 30 });
    host.appendChild(box);
  });
  const write = cs.kind === 'write';
  $(doc, '#pzWrite').hidden = !write;
  $(doc, '#pzRead').hidden = write;
  $(doc, '#pzQueryBox').hidden = write;
  if (!write) $(doc, '#pzQuery').textContent = cs.query;
  $(doc, '#pzRun').hidden = !write;
  $(doc, '#pzSubmitT').textContent = write ? 'Submit' : 'Answer';
  $(doc, '#pzNote').textContent = write ? 'Run as often as you like. Submit once.' : 'One answer.';
  $(doc, '#pzEditor').value = '';
  $(doc, '#pzAnswer').value = '';
  $(doc, '#pzStatus').textContent = '';
  $(doc, '#pzStatus').className = 'pz-status';
  $(doc, '#pzResult').textContent = '';
  $(doc, '#pzSkipAsk').hidden = true;
  $(doc, '#pzSkip').hidden = false;
  ['#pzRun', '#pzSubmit', '#pzEditor', '#pzAnswer', '#pzSkip', '#pzSkipYes', '#pzSkipNo'].forEach((q) => { $(doc, q).disabled = false; });
}

// The calling card: day score on the axis and one row per case (right or wrong, the idea, the model answer). Text only, never markup.
export function fillReveal(doc, v) {
  const { res, day } = v;
  banners(doc, v.arch);
  const pct = res.score / res.total * 100;
  const y = $(doc, '#mkYou');
  // the marker slab is about 230 px wide on desktop and 210 px on a phone: near the ends it hangs from its edge instead of its centre
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width:700px)').matches;
  const edge = narrow ? 32 : 12;
  y.className = 'mk mkyou ' + (pct < edge ? 'a-l' : pct > 100 - edge ? 'a-r' : '');
  y.style.setProperty('--p', pct);
  const b = $(doc, '#mkBest');
  b.style.setProperty('--p', 100);
  b.className = 'mk mkbest a-r';
  $(doc, '#axMax').textContent = String(res.total);
  const sn = $(doc, '#scoreNum');
  sn.textContent = res.score;
  sn.dataset.final = String(res.score);
  $(doc, '#mkYouLb').textContent = 'of ' + res.total + ' cracked';
  iconLine(doc, $(doc, '#endYou'), 'i-flag', Number(res.score) + ' cracked');
  iconLine(doc, $(doc, '#endBest'), 'i-seal', 'Perfect: ' + Number(res.total));
  const list = $(doc, '#revList');
  list.textContent = '';
  const add = (parent, tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; e.textContent = text; parent.appendChild(e); return e; };
  if (day.placeholder === true) {
    const li = add(list, 'li', 'miss', '');
    add(li, 'span', 'rv-st', 'Placeholder');
    add(li, 'span', 'rv-t', 'This day has no cases yet.');
  } else {
    day.cases.forEach((c, i) => {
      const r = res.results[i];
      const li = add(list, 'li', r, '');
      add(li, 'span', 'rv-st', r === 'hit' ? 'Cracked' : 'Busted');
      add(li, 'span', 'rv-t', 'Case ' + (i + 1) + ': ' + c.title);
      add(li, 'span', 'rv-i', c.reveal.idea);
      add(li, 'span', 'rv-m', c.kind === 'write' ? c.reference : c.query + '\nAnswer: ' + c.check.answer);
    });
  }
  $(doc, '#live').textContent = 'Result. ' + res.score + ' of ' + res.total + ' cases cracked.';
  applyCss($(doc, '#s-reveal'));
}

export function fillShare(doc, v) {
  const { res, streak, today, dayN, text, days } = v;
  banners(doc, v.arch);
  $(doc, '#shareTxt').textContent = text;
  $(doc, '#stkN').textContent = streak.current;
  $(doc, '#stkTx').textContent = 'day streak (best ' + streak.best + ')';
  $(doc, '#burst').hidden = !(streak.current >= 2 && !v.arch);
  const run = new Set();
  const head = days[today] && !days[today].arch ? today : today - 1;
  for (let k = 0; k < streak.current; k++) run.add(head - k);
  let cells = '';
  for (const n of calendarDays(today)) {
    const e = days[n];
    const st = calendarState(n, today, e);
    cells += '<div class="slab dc' + (n === today ? ' today' : '') + (e ? '' : ' un') + '">' + (run.has(n) ? ico('i-flame') : ico('i-flag')) + '<span>#' + puzzleNumber(n) + '</span><span class="st">' + st + '</span></div>';
  }
  $(doc, '#days').innerHTML = cells;
  $(doc, '#bandNo').textContent = (v.arch ? 'Run #' : 'Today #') + puzzleNumber(dayN);
  $(doc, '#bandTxt').textContent = 'You cracked ' + Number(res.score) + ' of ' + Number(res.total) + '.';
  applyCss($(doc, '#s-share'));
}

export function fillArch(doc, v) {
  const { today, days, sel } = v;
  const list = archiveDays(today, v.last);
  if (!list.length) { $(doc, '#archMonth').textContent = 'No puzzles yet'; $(doc, '#archA').innerHTML = '<p class="stage-note">The first puzzle is not out yet.</p>'; return; }
  const first = list[0], lastDay = list[list.length - 1];
  const dow = (n) => dateOfDay(n).getDay();
  const start = first - dow(first), end = lastDay + (6 - dow(lastDay));
  // month label: one month, or the range when the published days cross a month (the backlog and a month of play usually do)
  const mon = (n, o) => dateOfDay(n).toLocaleDateString('en-GB', o);
  $(doc, '#archMonth').textContent = mon(first, { month: 'short' }) === mon(lastDay, { month: 'short' }) && mon(first, { year: 'numeric' }) === mon(lastDay, { year: 'numeric' }) ? mon(lastDay, { month: 'long', year: 'numeric' }) : mon(first, { month: 'short' }) + ' to ' + mon(lastDay, { month: 'short', year: 'numeric' });
  let g = '<div><div class="cal" role="group" aria-label="Puzzle days">' + ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => '<div class="dow" aria-hidden="true">' + d + '</div>').join('');
  for (let n = start; n <= end; n++) {
    const dom = dateOfDay(n).getDate();
    if (list.indexOf(n) < 0) { g += '<div class="mt" aria-hidden="true">' + dom + '</div>'; continue; }
    const e = days[n];
    g += '<button class="slab day' + (e ? '' : ' un') + '" data-day="' + n + '" aria-pressed="' + (n === sel) + '" aria-label="Run ' + puzzleNumber(n) + ', ' + esc(fmtDateShort(n)) + ', ' + (e ? Number(e.score) + ' of ' + RUN_SIZE + ' cracked' : 'not played') + '">' +
      '<span class="dn">' + dom + (dom === 1 || n === first ? ' ' + mon(n, { month: 'short' }) : '') + '</span>' + (e ? '<span class="sc disp num">' + Number(e.score) + '/' + RUN_SIZE + '</span>' + ico(e.score === RUN_SIZE ? 'i-tick' : 'i-flag', 'gl') : '<span class="un">open</span>') + '</button>';
  }
  const e = days[sel];
  const isToday = sel === today;
  let dt;
  if (sel === null || sel === undefined) dt = '<span class="big disp">No puzzle today</span><p>The next batch is not out yet. Pick an earlier day to play it.</p>';
  else if (e) dt = '<span class="big disp num">' + Number(e.score) + '/' + RUN_SIZE + '</span><p><b>Run #' + puzzleNumber(sel) + '</b>, ' + esc(fmtDate(sel)) + '<br>' + Number(e.score) + ' of ' + RUN_SIZE + ' cracked</p><button class="slab h btn small" data-view="' + sel + '"><span class="sk">See result</span></button>';
  else dt = '<span class="big disp">' + (isToday ? 'Today' : 'Not played') + '</span><p><b>Run #' + puzzleNumber(sel) + '</b>, ' + esc(fmtDate(sel)) + '</p>' + (isToday ? '' : '<p class="banner slab h">Does not count for your streak</p>') +
    '<button class="slab h btn small" data-play="' + sel + '"><span class="sk">' + (isToday ? 'Play today' : 'Play this day') + '</span></button>';
  g += '</div></div><div class="slab w dtl" id="dtl">' + dt + '</div>';
  $(doc, '#archA').innerHTML = g;
}

export function fillSettings(doc, v) {
  $$(doc, '[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === v.mode)));
  $(doc, '#saveNote').textContent = v.persistent ? 'Your plays and streak are saved in this browser only. Nothing is sent anywhere.' : 'Storage is blocked here, so progress is kept only until you close the page. Nothing is sent anywhere.';
  const mb = $(doc, '#motionBtn');
  mb.textContent = 'Motion: ' + (v.mode === 'calm' ? 'Calm' : 'Full');
  mb.setAttribute('aria-label', 'Motion mode: ' + (v.mode === 'calm' ? 'Calm' : 'Full') + '. Press to switch to ' + (v.mode === 'calm' ? 'Full' : 'Calm') + '.');
  mb.setAttribute('aria-pressed', String(v.mode === 'calm'));
}

const ERR = {
  load: ['Could not load puzzles', 'The puzzle file did not load. Check your connection and try again.', 'Reload'],
  soon: ['Launches soon', 'The first puzzle is not out yet. Come back on launch day.', 'Home'],
  later: ['No puzzle today', 'The published puzzles have run out. The next batch is not out yet. Every earlier puzzle is still in the archive.', 'Home'],
  empty: ['You have played everything', 'You have played everything published so far. A new puzzle arrives each day.', 'Home'],
};
export function fillErr(doc, kind) {
  const e = ERR[kind] || ERR.load;
  $(doc, '#errTitle').textContent = e[0];
  $(doc, '#errText').textContent = e[1];
  $(doc, '#errBtnT').textContent = e[2];
  $(doc, '#errBtn').dataset.act = kind === 'load' ? 'reload' : 'home';}
