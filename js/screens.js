// Screen renderers. Markup is built from strings with every value escaped; no inline style attributes (the CSP forbids them):
// a value that CSS needs (a width, a position) travels as data-css="prop:value;prop:value" and applyCss() sets it through the CSSOM.
import { CALL_ORDER, CALL_INFO, TRAP_ORDER, TRAP_INFO, callCosts, dateOfDay, fmtInt, fmtMoney, fmtP, fmtSigned, puzzleNumber, archiveDays, calendarDays, calendarState } from './model.js';
import { buildChart } from './chart.js';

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

// Home scene: receding flat chart bars (own subject, no characters), from a fixed seed so it never changes.
export function buildScene(el) {
  const VX = 1120, VY = 330;
  let o = '', seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let x = -1400; x <= 3200; x += 260) o += '<line class="gl" x1="' + VX + '" y1="' + VY + '" x2="' + x + '" y2="900"/>';
  o += '<line class="hz" x1="0" y1="' + VY + '" x2="1600" y2="' + VY + '"/>';
  for (let k = 9; k >= 0; k--) {
    const s = 1 / (1 + 0.4 * k), gy = VY + (880 - VY) * s, w = 120 * s, sw = Math.max(1.2, 3.5 * s).toFixed(1);
    for (let i = -7; i <= 14; i++) {
      const x0 = i * 200, x = VX + (x0 - VX) * s;
      if (x < -250 || x > 1750) continue;
      if (k < 4 && x < 780) continue;
      const h = (90 + rnd() * 440) * s, sk = h * 0.2, t = ((k + i) % 6 + 6) % 6;
      const c = (k === 0 && t > 1) ? 'h' : ['k', 'h', 'k', 'w', 'k', 'h'][t], cap = c === 'h' ? 'w' : 'h';
      o += '<polygon class="b-' + c + '" stroke-width="' + sw + '" points="' + x.toFixed(0) + ',' + gy.toFixed(0) + ' ' + (x + w).toFixed(0) + ',' + gy.toFixed(0) + ' ' + (x + w + sk).toFixed(0) + ',' + (gy - h).toFixed(0) + ' ' + (x + sk).toFixed(0) + ',' + (gy - h).toFixed(0) + '"/>';
      const cw = w * 0.3, ch = w * 0.18;
      o += '<polygon class="b-' + cap + '" stroke-width="' + sw + '" points="' + (x + sk).toFixed(0) + ',' + (gy - h).toFixed(0) + ' ' + (x + w + sk).toFixed(0) + ',' + (gy - h).toFixed(0) + ' ' + (x + w + sk + cw).toFixed(0) + ',' + (gy - h - ch).toFixed(0) + ' ' + (x + sk + cw).toFixed(0) + ',' + (gy - h - ch).toFixed(0) + '"/>';
    }
  }
  el.innerHTML = o;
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
  $(doc, '#homeSub').textContent = out ? 'A daily experiment call' : 'A daily experiment call. Puzzle #' + puzzleNumber(v.today);
  $(doc, '#playNo').textContent = v.played ? 'played ' + v.played.score : out ? 'none today' : '#' + puzzleNumber(v.today);
  const note = $(doc, '#homeNote');
  const msg = v.notice === 'corrupt' ? 'Saved progress on this device could not be read and was reset.' : !v.persistent ? 'Progress is not being saved on this device (storage is blocked). You can still play.' : '';
  note.textContent = msg;
  note.hidden = !msg;
}

function banners(doc, arch) { $$(doc, '[data-banner]').forEach((b) => { b.hidden = !arch; }); }

export function fillDash(doc, v) {
  const { sc, dayN, entry } = v;
  banners(doc, v.arch);
  $(doc, '#dashNo').textContent = '#' + puzzleNumber(dayN);
  $(doc, '#dashDay').textContent = v.arch ? 'Archive' : 'Today'; // not "Day N": a second number next to the puzzle number and the experiment's own days run
  $(doc, '#dashDate').textContent = fmtDate(dayN);
  $(doc, '#dashStreak').textContent = v.streak;
  $(doc, '#ctxQ').textContent = sc.context + '.';
  const ro = sc.readout;
  const row = (k, val) => '<div><dt>' + esc(k) + '</dt><dd class="num">' + esc(val) + '</dd></div>';
  $(doc, '#ctxDl').innerHTML = row('Metric', sc.metric + ', control ' + ro.rateA.toFixed(2) + '%') + row('A win is worth', fmtMoney(sc.valuePerPct) + ' a year per 1% relative lift') +
    row('Rollout cost', fmtMoney(sc.rolloutCost)) + row('Wait longer', sc.extendDays + ' more days, ' + fmtMoney(sc.extendCost)) +
    row('Track record', Math.round(sc.winRate * 100) + '% of past tests of this kind won');
  const [A, B] = sc.arms;
  $(doc, '#rdTable').innerHTML = '<caption class="sr">Readout, day ' + sc.daysRun + ' of ' + sc.plannedDays + '</caption><thead><tr><th scope="col">Arm</th><th scope="col">Visitors</th><th scope="col"><span class="lg">Conversions</span><span class="sm">Conv.</span></th><th scope="col">Rate</th></tr></thead><tbody>' +
    '<tr><th scope="row">Control</th><td>' + fmtInt(A.n) + '</td><td>' + fmtInt(A.conv) + '</td><td>' + ro.rateA.toFixed(2) + '%</td></tr>' +
    '<tr><th scope="row">Variant</th><td>' + fmtInt(B.n) + '</td><td>' + fmtInt(B.conv) + '</td><td>' + ro.rateB.toFixed(2) + '%</td></tr></tbody>';
  $(doc, '#rdKv').innerHTML = row('Relative lift', fmtSigned(ro.lift)) + row('95% interval', fmtSigned(ro.lo) + ' to ' + fmtSigned(ro.hi)) + row('p-value', fmtP(ro.p)) +
    row('Days run', sc.daysRun + ' of ' + sc.plannedDays) + row('Traffic split', sc.split.a.toFixed(1) + ' / ' + sc.split.b.toFixed(1)) + row('Split test p', fmtP(sc.split.chiP)) +
    row('Last 7 days lift', fmtSigned(sc.last7.lift) + ' (' + Math.min(7, sc.daysRun) + ' days)');
  $(doc, '#rdChart').innerHTML = buildChart(sc);
  const act = $(doc, '#dashActions');
  if (entry) {
    act.innerHTML = '<div class="slab h played-band" role="status"><span class="big disp num">' + entry.score + '</span><span><b>' + (v.arch ? 'Played: ' : 'Today: played, score ') + entry.score + '/100</b><br>Your result is saved on this device.</span></div>' +
      '<button class="slab h btn" data-view="' + dayN + '"><span class="sk">See your result<span class="ar" aria-hidden="true">&rarr;</span></span></button>' +
      '<button class="slab k btn" data-go="arch"><span class="sk">Play an earlier puzzle</span></button>';
  } else {
    act.innerHTML = '<button class="slab h btn" data-go="call"><span class="sk">Make your call<span class="ar" aria-hidden="true">&rarr;</span></span></button><p class="hint">One call, final. The catch is asked after.</p>';
  }
}

export function fillCall(doc, v) {
  const { sc } = v;
  banners(doc, v.arch);
  $(doc, '#recap').innerHTML = '<span>Day <b>' + sc.daysRun + '</b> of ' + sc.plannedDays + '</span><span>Lift <b>' + fmtSigned(sc.readout.lift) + '</b></span><span>p <b>' + fmtP(sc.readout.p) + '</b></span><span>Rollout <b>' + fmtMoney(sc.rolloutCost) + '</b></span>';
  const costs = callCosts(sc);
  $(doc, '#callsB').innerHTML = '<div class="stackB">' + CALL_ORDER.map((k, i) => '<div data-st><button class="slab call row" data-css="--i:' + i + '" data-call="' + k + '" aria-pressed="false" aria-label="' + CALL_INFO[k].label + ', ' + esc(costs[k]) + '">' +
    ico(CALL_INFO[k].icon, 'gl') + '<span class="nm disp">' + CALL_INFO[k].label + '</span><span class="cost">' + esc(costs[k]) + '</span></button></div>').join('') + '</div><div class="slab h lay panelB" data-st id="panelB"></div>';
  applyCss($(doc, '#callsB'));
}
export function renderCalls(doc, sel, sc) {
  $$(doc, '[data-call]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.call === sel)));
  const costs = callCosts(sc);
  const c = sel && CALL_INFO[sel];
  $(doc, '#panelB').innerHTML = c ? '<div class="hero" aria-hidden="true">' + ico(c.icon) + '</div><div class="nm disp">' + c.label + '</div><div class="cost">' + esc(costs[sel]) + '</div>'
    : '<div class="hero" aria-hidden="true">' + ico('i-beaker') + '</div><div class="nm disp">Pick one</div><div class="cost">Three calls. One is final.</div>';
  $(doc, '#lockCall').disabled = !sel;
  $(doc, '#lockCallT').textContent = sel ? 'Lock in ' + CALL_INFO[sel].label : 'Lock in call';
  $(doc, '#callHint').textContent = sel ? 'Press ' + CALL_INFO[sel].label + ' again, or this button, to lock it in.' : 'Pick one. Press it again, or this button, to lock it in.';
}

export function fillCatch(doc, v) {
  banners(doc, v.arch);
  $(doc, '#catchB').innerHTML = '<div class="stackC">' + TRAP_ORDER.map((k, i) => '<div data-st><button class="slab rowc" data-css="--i:' + i + '" data-trap="' + k + '" aria-pressed="false">' + ico(TRAP_INFO[k].icon, 'gl') +
    '<span class="nm disp">' + esc(TRAP_INFO[k].label) + '</span><span class="tk">' + ico('i-tick') + '<span class="tkw">PICKED</span></span></button></div>').join('') +
    '</div><div class="slab h lay panelC" data-st><div class="hero" id="heroC" aria-hidden="true"></div><div class="big disp num" id="cntB">0 of 2</div><div class="disp sm">picked</div></div>';
  applyCss($(doc, '#catchB'));
}
export function renderCatch(doc, picks) {
  $$(doc, '[data-trap]').forEach((b) => b.setAttribute('aria-pressed', String(picks.indexOf(b.dataset.trap) > -1)));
  $(doc, '#cntB').textContent = picks.length + ' of 2';
  const last = picks[picks.length - 1];
  $(doc, '#heroC').innerHTML = last ? ico(TRAP_INFO[last].icon) : ico('i-beaker');
  $(doc, '#lockCatch').disabled = !picks.length;
}

function compareHtml(cmp) {
  return cmp.buckets.map((b) => '<div class="hrow' + (b.mine ? ' me' : '') + '"><span>Score ' + b.lo + '-' + b.hi + '</span><span class="bar2"><i data-css="width:' + (b.share * 100).toFixed(1) + '%"></i></span><span>' + b.pct + '%</span>' + (b.mine ? '<span class="you">YOU</span>' : '<span></span>') + '</div>').join('');
}

export function fillReveal(doc, v) {
  const { res, sc, cmp } = v;
  banners(doc, v.arch);
  const y = $(doc, '#mkYou');
  // the marker slab is about 230 px wide on desktop and 210 px on a phone: near the ends it hangs from its edge instead of its centre
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width:700px)').matches;
  const edge = narrow ? 32 : 12;
  y.className = 'mk mkyou ' + (res.total < edge ? 'a-l' : res.total > 100 - edge ? 'a-r' : '');
  y.style.setProperty('--p', res.total);
  const b = $(doc, '#mkBest');
  b.style.setProperty('--p', 100);
  b.className = 'mk mkbest a-r';
  const sn = $(doc, '#scoreNum');
  sn.textContent = res.total;
  sn.dataset.final = String(res.total);
  $(doc, '#mkYouLb').textContent = 'Your score';
  $(doc, '#endYou').innerHTML = ico(CALL_INFO[res.call].icon) + '<span>Your call: ' + CALL_INFO[res.call].label + '</span>';
  $(doc, '#endBest').innerHTML = ico(CALL_INFO[res.best].icon) + '<span>Best call: ' + CALL_INFO[res.best].label + '</span>';
  $(doc, '#reasons').innerHTML = res.reasons.map((t, i) => '<li class="slab w" data-st><span class="n disp">' + (i + 1) + '</span><span>' + esc(t) + '</span></li>').join('');
  $(doc, '#parts').innerHTML = '<span>Call ' + res.callPts + ' of 70</span><span>Catch ' + res.catchPts + ' of 30</span><span>Total ' + res.total + ' of 100</span>';
  $(doc, '#allCalls').innerHTML = res.callRank.map((r) => {
    const fl = r.mine && r.best ? 'Your call + best' : r.mine ? 'Your call' : r.best ? 'Best' : '';
    // one box per call: its name, flag and points on the first line, its own bar directly under them    return '<div class="arow' + (r.best ? ' best' : '') + '">' + ico(CALL_INFO[r.id].icon) + '<span class="nm disp">' + CALL_INFO[r.id].label + '</span><span class="fl">' + fl + '</span><span class="pt">' + r.pts + '</span><span class="meter"><i data-css="width:' + (r.pts / 70 * 100).toFixed(1) + '%"></i></span></div>';
  }).join('');
  const word = { right: 'caught', absent: 'not present', missed: 'missed', wrong: 'wrong' };
  $(doc, '#tags').innerHTML = res.tags.map((t) => {
    const clean = t.id === 'clean';
    const state = clean ? (t.state === 'right' ? 'correct' : 'wrong') : word[t.state];
    return '<span class="slab tg ' + (t.state === 'right' ? 'h' : t.state === 'absent' ? 'w' : 'k') + '">' + ico(TRAP_INFO[t.id].icon) + esc(TRAP_INFO[t.id].label) + ': ' + state + '</span>';
  }).join('');
  $(doc, '#hist').innerHTML = compareHtml(cmp);
  $(doc, '#cmpl').innerHTML = '<li><b>' + esc(cmp.head) + '.</b> ' + esc(cmp.sentence) + '</li>' + cmp.lines.map((l) => '<li>You ' + l.verb + ' <b>' + esc(l.n) + '</b> (average ' + l.mean + ' today).</li>').join('');
  $(doc, '#hindsight').innerHTML = '<b>Hindsight:</b> the true lift was ' + esc(fmtSigned(res.trueLift)) + '. You were scored on the evidence, not the outcome.';
  $(doc, '#live').textContent = 'Result. You called ' + CALL_INFO[res.call].label + ' and scored ' + res.total + ' out of 100: call ' + res.callPts + ' of 70, catch ' + res.catchPts + ' of 30. The best call was ' + CALL_INFO[res.best].label + '. ' + cmp.head + '.';
  applyCss($(doc, '#s-reveal'));
}

export function fillShare(doc, v) {
  const { res, cmp, streak, today, dayN, text, days } = v;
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
  $(doc, '#cmpHead').textContent = cmp.head;
  $(doc, '#cmpSent').textContent = cmp.sentence;
  // the strip has no text inside segments (narrow buckets overprinted); alternate fill (s1) and the highlighted bucket (me) are repeated on the legend swatches
  const sc = (b, i) => (b.mine ? ' me' : i % 2 ? ' s1' : '');
  $(doc, '#cmpStrip').innerHTML = '<div class="seg2" aria-hidden="true">' + cmp.buckets.map((b, i) => '<div class="sg' + sc(b, i) + '" data-css="flex:' + Math.max(b.share * 100, 4).toFixed(2) + ' 1 0"><i></i></div>').join('') + '</div>' +
    '<ul class="sleg">' + cmp.buckets.map((b, i) => '<li class="' + sc(b, i).trim() + '"><i class="sw"></i><span>Score ' + b.lo + '-' + b.hi + ': ' + b.pct + '%</span>' + (b.mine ? '<span class="you">YOU</span>' : '') + '</li>').join('') + '</ul>';
  $(doc, '#cmpModel').innerHTML = cmp.weights.map((w) => '<li><span>' + esc(w.n) + '</span><b>' + w.pct + '%</b></li>').join('');
  $(doc, '#bandNo').textContent = (v.arch ? 'Puzzle #' : 'Today #') + puzzleNumber(dayN);
  $(doc, '#bandTxt').textContent = 'You scored ' + res.total + '/100. Best call: ' + CALL_INFO[res.best].label + '.';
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
    g += '<button class="slab day' + (e ? '' : ' un') + '" data-day="' + n + '" aria-pressed="' + (n === sel) + '" aria-label="Puzzle ' + puzzleNumber(n) + ', ' + esc(fmtDateShort(n)) + ', ' + (e ? 'score ' + e.score : 'not played') + '">' +
      '<span class="dn">' + dom + (dom === 1 || n === first ? ' ' + mon(n, { month: 'short' }) : '') + '</span>' + (e ? '<span class="sc disp num">' + e.score + '</span>' + ico(CALL_INFO[e.verdict].icon, 'gl') : '<span class="un">open</span>') + '</button>';
  }
  const e = days[sel];
  const isToday = sel === today;
  let dt;
  if (sel === null || sel === undefined) dt = '<span class="big disp">No puzzle today</span><p>The next batch is not out yet. Pick an earlier day to play it.</p>';
  else if (e) dt = '<span class="big disp num">' + e.score + '</span><p><b>Puzzle #' + puzzleNumber(sel) + '</b>, ' + esc(fmtDate(sel)) + '<br>Your call: ' + CALL_INFO[e.verdict].label + '</p><button class="slab h btn small" data-view="' + sel + '"><span class="sk">See result</span></button>';
  else dt = '<span class="big disp">' + (isToday ? 'Today' : 'Not played') + '</span><p><b>Puzzle #' + puzzleNumber(sel) + '</b>, ' + esc(fmtDate(sel)) + '</p>' + (isToday ? '' : '<p class="banner slab h">Does not count for your streak</p>') +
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
