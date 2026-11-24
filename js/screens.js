// Screen renderers. Markup is built from strings with every value escaped; no inline style attributes (the CSP forbids them):
// a value that CSS needs (a width, a position) travels as data-css="prop:value;prop:value" and applyCss() sets it through the CSSOM.
import { dateOfDay, langName, puzzleNumber, archiveDays, calendarDays, calendarState } from './model.js';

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

// Home scene: receding flat bars (placeholder subject from the copy; replaced by table rows in the UI step), from a fixed seed so it never changes.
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
  $(doc, '#homeSub').textContent = out ? 'Steal the right rows. One case a day.' : 'One case a day. Case #' + puzzleNumber(v.today);
  $(doc, '#playNo').textContent = v.played ? (v.played.solved ? 'played ' + v.played.score : 'played, not solved') : out ? 'none today' : '#' + puzzleNumber(v.today);
  const note = $(doc, '#homeNote');
  const msg = v.notice === 'corrupt' ? 'Saved progress on this device could not be read and was reset.' : !v.persistent ? 'Progress is not being saved on this device (storage is blocked). You can still play.' : '';
  note.textContent = msg;
  note.hidden = !msg;
}

function banners(doc, arch) { $$(doc, '[data-banner]').forEach((b) => { b.hidden = !arch; }); }

// Today's puzzle card (placeholder content until the puzzle formats are built).
export function fillDash(doc, v) {
  const { pz, dayN, entry } = v;
  banners(doc, v.arch);
  $(doc, '#dashNo').textContent = '#' + puzzleNumber(dayN);
  $(doc, '#dashDay').textContent = v.arch ? 'Archive' : 'Today';
  $(doc, '#dashDate').textContent = fmtDate(dayN);
  $(doc, '#dashStreak').textContent = v.streak;
  $(doc, '#ctxQ').textContent = pz.title + ': ' + pz.question;
  const row = (k, val) => '<div><dt>' + esc(k) + '</dt><dd class="num">' + esc(val) + '</dd></div>';
  $(doc, '#ctxDl').innerHTML = row('Format', pz.kind === 'write' ? 'Write the query' : 'Read the query') + row('Level', pz.level + ' of 7') + row('Language', langName(pz.lang));
  const act = $(doc, '#dashActions');
  if (entry) {
    act.innerHTML = '<div class="slab h played-band" role="status"><span class="big disp num">' + entry.score + '</span><span><b>' + (v.arch ? 'Played: ' : 'Today: played, score ') + entry.score + '/100</b><br>Your result is saved on this device.</span></div>' +
      '<button class="slab h btn" data-view="' + dayN + '"><span class="sk">See your result<span class="ar" aria-hidden="true">&rarr;</span></span></button>' +
      '<button class="slab k btn" data-go="arch"><span class="sk">Play an earlier puzzle</span></button>';
  } else {
    act.innerHTML = '<button class="slab h btn" data-go="call"><span class="sk">Open the case<span class="ar" aria-hidden="true">&rarr;</span></span></button><p class="hint">Placeholder puzzle: the real puzzles arrive with the engine.</p>';
  }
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

// The puzzle screen (id s-call is kept from the copy so the transitions and layout rules stay in place).
export function fillCall(doc, v) {
  const { pz } = v;
  banners(doc, v.arch);
  const rc = $(doc, '#recap');
  rc.textContent = '';
  [['Puzzle ', '#' + puzzleNumber(v.dayN)], ['Level ', String(pz.level)], ['', pz.kind === 'write' ? 'Write' : 'Read']].forEach(([a, b]) => { const sp = doc.createElement('span'); sp.appendChild(doc.createTextNode(a)); const bb = doc.createElement('b'); bb.textContent = b; sp.appendChild(bb); rc.appendChild(sp); });
  const ph = pz.placeholder === true;
  $(doc, '#pz').hidden = ph;
  $(doc, '#pzPlaceholder').hidden = !ph;
  if (ph) return;
  $(doc, '#pzTitle').textContent = pz.title;
  $(doc, '#puzzleQ').textContent = pz.question;
  const host = $(doc, '#pzTables');
  host.textContent = '';
  pz.tables.forEach((t) => {
    const box = doc.createElement('div'); box.className = 'pz-tbl';
    const n = doc.createElement('div'); n.className = 'pz-tn'; n.textContent = t.name; box.appendChild(n);
    const g = doc.createElement('div'); box.appendChild(g);
    renderGrid(doc, g, t.columns.map((c) => c.name), t.rows, { caption: 'Table ' + t.name, max: 30 });
    host.appendChild(box);
  });
  const write = pz.kind === 'write';
  $(doc, '#pzWrite').hidden = !write;
  $(doc, '#pzRead').hidden = write;
  $(doc, '#pzQueryBox').hidden = write;
  if (!write) $(doc, '#pzQuery').textContent = pz.query;
  $(doc, '#pzRunT').textContent = write ? 'Run' : 'Check';
  $(doc, '#pzEditor').value = '';
  $(doc, '#pzAnswer').value = '';
  $(doc, '#pzHint').hidden = true;
  $(doc, '#pzStatus').textContent = '';
  $(doc, '#pzStatus').className = 'pz-status';
  $(doc, '#pzVerdict').textContent = '';
  $(doc, '#pzResult').textContent = '';
  $(doc, '#pzAttempt').textContent = 'Attempt 1 of 5';
  $(doc, '#pzDoneRow').hidden = true;
  ['#pzRun', '#pzHintBtn', '#pzEditor', '#pzAnswer'].forEach((q) => { $(doc, q).disabled = false; });
}

export function fillReveal(doc, v) {
  const { res } = v;
  banners(doc, v.arch);
  const y = $(doc, '#mkYou');
  // the marker slab is about 230 px wide on desktop and 210 px on a phone: near the ends it hangs from its edge instead of its centre
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width:700px)').matches;
  const edge = narrow ? 32 : 12;
  y.className = 'mk mkyou ' + (res.score < edge ? 'a-l' : res.score > 100 - edge ? 'a-r' : '');
  y.style.setProperty('--p', res.score);
  const b = $(doc, '#mkBest');
  b.style.setProperty('--p', 100);
  b.className = 'mk mkbest a-r';
  const sn = $(doc, '#scoreNum');
  sn.textContent = res.score;
  sn.dataset.final = String(res.score);
  $(doc, '#mkYouLb').textContent = 'Your score';
  $(doc, '#endYou').innerHTML = ico('i-flag') + '<span>' + (res.solved ? 'Solved in ' + res.attempts : 'Not solved') + '</span>';
  $(doc, '#endBest').innerHTML = ico('i-seal') + '<span>Best: 1 attempt</span>';
  const pz = v.pz;
  if (pz.placeholder === true) {
    $(doc, '#revIdea').textContent = 'Placeholder result. This case has no content yet.';
    ['#revRefH', '#revRef', '#revResH', '#revRes'].forEach((q) => { $(doc, q).hidden = true; });
  } else {
    $(doc, '#revIdea').textContent = pz.reveal.idea;
    ['#revRefH', '#revRef', '#revResH', '#revRes'].forEach((q) => { $(doc, q).hidden = false; });
    $(doc, '#revRefH').textContent = pz.kind === 'write' ? 'A model answer' : 'The query';
    $(doc, '#revRef').textContent = pz.kind === 'write' ? pz.reference : pz.query;
    $(doc, '#revResH').textContent = pz.kind === 'write' ? 'What it returns' : 'What it returns (the answer is ' + pz.check.answer + ')';
    const r = pz.kind === 'write' ? pz.check.expected : pz.check.result;
    renderGrid(doc, $(doc, '#revRes'), r.columns, r.rows, { caption: 'Result of the model query' });
  }
  $(doc, '#live').textContent = 'Result. ' + (res.solved ? 'Solved in ' + res.attempts + ' attempts. ' : 'Not solved. ') + 'Score ' + res.score + ' out of 100.';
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
  const head = days[today] && !days[today].arch && days[today].solved ? today : today - 1;
  for (let k = 0; k < streak.current; k++) run.add(head - k);
  let cells = '';
  for (const n of calendarDays(today)) {
    const e = days[n];
    const st = calendarState(n, today, e);
    cells += '<div class="slab dc' + (n === today ? ' today' : '') + (e ? '' : ' un') + '">' + (run.has(n) ? ico('i-flame') : ico('i-flag')) + '<span>#' + puzzleNumber(n) + '</span><span class="st">' + st + '</span></div>';
  }
  $(doc, '#days').innerHTML = cells;
  $(doc, '#bandNo').textContent = (v.arch ? 'Puzzle #' : 'Today #') + puzzleNumber(dayN);
  $(doc, '#bandTxt').textContent = 'You scored ' + res.score + '/100.';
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
    g += '<button class="slab day' + (e ? '' : ' un') + '" data-day="' + n + '" aria-pressed="' + (n === sel) + '" aria-label="Puzzle ' + puzzleNumber(n) + ', ' + esc(fmtDateShort(n)) + ', ' + (e ? (e.solved ? 'score ' + e.score : 'not solved') : 'not played') + '">' +
      '<span class="dn">' + dom + (dom === 1 || n === first ? ' ' + mon(n, { month: 'short' }) : '') + '</span>' + (e ? '<span class="sc disp num">' + e.score + '</span>' + ico(e.solved ? 'i-tick' : 'i-flag', 'gl') : '<span class="un">open</span>') + '</button>';
  }
  const e = days[sel];
  const isToday = sel === today;
  let dt;
  if (sel === null || sel === undefined) dt = '<span class="big disp">No puzzle today</span><p>The next batch is not out yet. Pick an earlier day to play it.</p>';
  else if (e) dt = '<span class="big disp num">' + e.score + '</span><p><b>Puzzle #' + puzzleNumber(sel) + '</b>, ' + esc(fmtDate(sel)) + '<br>' + (e.solved ? 'Solved in ' + e.attempts : 'Not solved') + '</p><button class="slab h btn small" data-view="' + sel + '"><span class="sk">See result</span></button>';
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
