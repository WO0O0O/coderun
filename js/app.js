// ROW HEIST, guest game. app.js owns state and screens and works on its own; motion.js is an optional enhancement.
// Guest only: no accounts, no network except the one data file. Progress lives in localStorage with an in-memory fallback.
import { shareLine } from '../engine/share.mjs';
import { createRouter, SCREENS } from './router.js';
import { createStore } from './store.js';
import { langLabel, buildResult, streakInfo, dayNumberOf, puzzleFor, validPuzzle, nowMs, puzzleNumber, archiveDays, lastDayOf } from './model.js';
import { createSqlClient } from './sqlclient.js';
import { newPlay, applyVerdict, checkRead, judgeWrite, verdictLines, entryFrom, MAX_ERROR_RUNS } from './play.js';
import { buildStatic, renderGrid, setEcho, applyCss, fillHome, fillDash, fillCall, fillReveal, fillShare, fillArch, fillSettings, fillErr } from './screens.js';

const doc = document;
const $ = (s) => doc.querySelector(s);
const $$ = (s) => Array.prototype.slice.call(doc.querySelectorAll(s));

async function loadPuzzles() {
  const r = await fetch(/*PUZZLE_URL*/ 'data/puzzles.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// The first screen must show within the 600 ms first-load budget even if motion.js hangs: boot waits for the motion layer
// only until this deadline (counted from boot start), then goes on without it and attaches it later (from the next screen on).
const MOTION_WAIT_MS = 300;
async function loadMotion() {
  try {
    const m = await Promise.race([import(/*MOTION_MODULE*/ './motion.js'), new Promise((_, rej) => setTimeout(() => rej(new Error('motion load timeout')), 2500))]);
    return m.createMotion(doc);
  } catch (e) {
    return null; // the game runs without it: the router swaps screens at once
  }
}

const store = createStore();
const S = {
  today: dayNumberOf(new Date(nowMs())),
  puzzles: [],
  last: -1, // last published day number, from the loaded data
  mode: 'full',
  view: null, // the puzzle being played or viewed: { dayN, arch, pz, entry, res }
  archSel: null,
  motion: null,
};
S.mode = store.state.prefs.motion !== 'auto' ? store.state.prefs.motion : (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full');
$('#app').dataset.motion = S.mode;

const els = {};
SCREENS.forEach((id) => { els[id] = $('#s-' + id); });

function openDay(n) {
  const pz = puzzleFor(S.puzzles, n);
  S.view = { dayN: n, arch: n !== S.today, pz, entry: store.played(n), res: null, play: newPlay() };
  S.running = false;
}
const streakNow = () => streakInfo(store.days(), S.today);

function prep(to) {
  if (to === 'home') { S.today = dayNumberOf(new Date(nowMs())); fillHome(doc, { today: S.today, last: S.last, played: store.played(S.today), notice: store.notice, persistent: store.persistent }); }
  else if (to === 'dash') fillDash(doc, Object.assign({ streak: streakNow().current }, S.view));
  else if (to === 'call') fillCall(doc, S.view);
  else if (to === 'reveal') fillReveal(doc, S.view);
  else if (to === 'share') {
    const v = S.view;
    fillShare(doc, { res: v.res, arch: v.arch, streak: streakNow(), today: S.today, dayN: v.dayN, days: store.days(), text: shareLine(puzzleNumber(v.dayN), v.res.attempts, v.res.tries, v.res.solved, langLabel(v.pz.lang)) });
  } else if (to === 'arch') {
    const list = archiveDays(S.today, S.last);
    // past the last published day there is no "today" cell: nothing is selected until the player picks a day
    if (list.indexOf(S.archSel) < 0) S.archSel = list.length && S.today <= S.last ? list[list.length - 1] : null;
    fillArch(doc, { today: S.today, last: S.last, days: store.days(), sel: S.archSel });
  } else if (to === 'set') fillSettings(doc, { mode: S.mode, persistent: store.persistent });
}

function focusTo(to) {
  $('#homeBtn').hidden = to === 'home';
  $('#app').dataset.screen = to;
  try { window.scrollTo(0, 0); } catch (e) { /* no scroll in this environment */ }
  let target = to === 'home' ? $('#menuPlay') : els[to];
  if (to === 'call' && S.view && S.view.pz && S.view.pz.placeholder !== true) target = S.view.pz.kind === 'write' ? $('#pzEditor') : $('#pzAnswer');
  try { target.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ }
}

const router = createRouter({
  els,
  motion: null,
  prep,
  focus: focusTo,
  report: (d) => { doc.dispatchEvent(new CustomEvent('rowheist:transition', { detail: d })); },
  now: () => performance.now(),
});
const nav = (to, opts) => router.go(to, Object.assign({ fromClick: true }, opts)).catch(() => {});

// ---------- motion mode (reachable from every screen) ----------
function setMode(m) {
  S.mode = m === 'calm' ? 'calm' : 'full';
  $('#app').dataset.motion = S.mode;
  if (S.motion) S.motion.setMode(S.mode);
  store.setPref('motion', S.mode);
  fillSettings(doc, { mode: S.mode, persistent: store.persistent });
}

// ---------- play flow ----------
// PLACEHOLDER cases (35 of 37): the button finishes the puzzle as solved on the first attempt so that the
// reveal, share, streak and archive screens can be exercised. The real answer check arrives with the engine step.
function finishPlaceholder() {
  const v = S.view;
  if (!v || v.entry) return;
  v.entry = { solved: true, attempts: 1, score: 100, hint: false, tries: ['hit'], runs: 1, puzzle: puzzleNumber(v.dayN), arch: v.arch, ts: Math.floor(nowMs() / 1000) };
  v.res = buildResult(v.entry);
  store.recordPlay(v.dayN, v.entry);
  nav('reveal', { kind: 'shatter', score: v.res.score, btn: $('#lockCall') });
}
// ---- real play: WRITE (query runs in the engine worker) and READ (answer checked against the stored number) ----
// The SQL client is created at once but starts no worker until the first run, so the engine is never requested by the shell.
const sql = createSqlClient({ onStatus: (s) => { if (S.view && s === 'loading') setStatus('Loading the engine...'); } });
function setStatus(text, bad) { const el = $('#pzStatus'); el.textContent = text; el.className = 'pz-status' + (bad ? ' bad' : ''); }
function lockPlay() { ['#pzRun', '#pzHintBtn', '#pzEditor', '#pzAnswer'].forEach((q) => { $(q).disabled = true; }); $('#pzDoneRow').hidden = false; try { $('#pzDone').focus({ preventScroll: false }); } catch (e) { /* focus is a nicety */ } }
function afterVerdict(play, text) {
  const v = S.view;
  v.play = play;
  $('#pzAttempt').textContent = play.solved || play.lost ? 'Finished in ' + play.tries.length + ' of 5' : 'Attempt ' + (play.tries.length + 1) + ' of 5';
  setStatus(text, !play.solved);
  if (play.solved || play.lost) {
    v.entry = entryFrom(play, puzzleNumber(v.dayN), v.arch, Math.floor(nowMs() / 1000));
    store.recordPlay(v.dayN, v.entry);
    lockPlay();
  }
}
const tryText = (play, hitText, missText) => (play.solved ? hitText : play.lost ? missText + ' No attempts left.' : missText);
async function runPuzzle() {
  const v = S.view;
  if (!v || v.entry || S.running || !v.pz || v.pz.placeholder === true) return;
  if (v.play.errorRuns >= MAX_ERROR_RUNS) { setStatus('Too many failed runs. Reload the page to go on.', true); return; }
  S.running = true;
  $('#pzRun').disabled = true;
  try {
    if (v.pz.kind === 'read') {
      const c = checkRead(v.pz, $('#pzAnswer').value);
      if (!c.ok) { setStatus(c.message, true); return; }
      afterVerdict(applyVerdict(v.play, c.verdict), tryText(applyVerdict(v.play, c.verdict), 'Case cracked.', 'Not that number.'));
      return;
    }
    setStatus('Running...');
    const r = await sql.run(v.pz.tables, $('#pzEditor').value);
    if (S.view !== v) return; // the player left the puzzle while it ran
    if (!r.ok) {
      v.play = { ...v.play, errorRuns: v.play.errorRuns + 1 };
      $('#pzVerdict').textContent = '';
      $('#pzResult').textContent = '';
      setStatus((r.kind === 'sql' ? 'SQL says: ' : '') + r.message + ' This does not use an attempt.', true);
      return;
    }
    renderGrid(doc, $('#pzResult'), r.result.columns, r.result.rows, { caption: 'Your result' });
    const j = judgeWrite(v.pz, r.result);
    const next = applyVerdict(v.play, j.verdict);
    const ul = $('#pzVerdict');
    ul.textContent = '';
    verdictLines(j).forEach((l) => { const li = doc.createElement('li'); li.textContent = l; ul.appendChild(li); });
    afterVerdict(next, tryText(next, 'Case cracked.', 'Not it.'));
  } finally {
    S.running = false;
    if (S.view === v && !v.entry) $('#pzRun').disabled = false;
  }
}
function showHint() {
  const v = S.view;
  if (!v || v.entry || !v.pz || v.pz.placeholder === true) return;
  v.play = { ...v.play, hint: true };
  const h = $('#pzHint');
  h.textContent = 'Hint: ' + v.pz.hint + ' (this costs 10 points)';
  h.hidden = false;
}
function showResult() {
  const v = S.view;
  if (!v || !v.entry) return;
  v.res = buildResult(v.entry);
  nav('reveal', { kind: 'shatter', score: v.res.score, btn: $('#pzDone') });
}
// Editor keys: Cmd or Ctrl + Enter runs, Tab indents, Esc then Tab leaves the box (so the keyboard is never trapped).
let escArmed = false;
$('#pzEditor').addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runPuzzle(); return; }
  if (e.key === 'Escape') { escArmed = true; return; }
  if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (escArmed) { escArmed = false; return; }
    e.preventDefault();
    const t = e.target;
    t.setRangeText('  ', t.selectionStart, t.selectionEnd, 'end');
    return;
  }
  escArmed = false;
});
$('#pzEditor').addEventListener('blur', () => { escArmed = false; });
$('#pzAnswer').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runPuzzle(); } });

function viewResult(n) {
  if (!puzzleFor(S.puzzles, n)) return; // a stored play for a day the data no longer has: nothing to show
  openDay(n);
  const e = S.view.entry;
  if (!e) return;
  S.view.res = buildResult(e);
  nav('reveal');
}
function copyShare() {
  const pre = $('#shareTxt'), b = $('#shareBtn');
  const txt = pre.textContent;
  const mark = (ok) => {
    const old = b.querySelector('.copied');
    if (old) old.remove();
    const s = doc.createElement('span');
    s.className = 'copied';
    s.textContent = ok ? 'Copied' : 'Selected, copy it';
    s.setAttribute('role', 'status');
    b.appendChild(s);
    if (S.motion) S.motion.pop(s, 1.15);
  };
  const sel = () => { try { const r = doc.createRange(); r.selectNodeContents(pre); const g = getSelection(); g.removeAllRanges(); g.addRange(r); } catch (e) { /* selection is a fallback */ } };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => mark(true), () => { sel(); mark(false); });
    else { sel(); mark(false); }
  } catch (e) { sel(); mark(false); }
}

// ---------- events ----------
const blocked = () => router.busy || performance.now() < router.ignoreUntil;
['pointerdown', 'keydown'].forEach((ev) => doc.addEventListener(ev, (e) => {
  if (router.busy && !(ev === 'keydown' && (e.key === 'Tab' || e.key === 'Shift'))) router.skip();
}, true));
doc.addEventListener('click', (e) => {
  if (blocked()) return;
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.mode) { setMode(t.dataset.mode); return; }
  if (t.id === 'motionBtn') { setMode(S.mode === 'calm' ? 'full' : 'calm'); return; }
  if (t.id === 'errBtn') { if (t.dataset.act === 'reload') location.reload(); else nav('home'); return; }
  if (t.dataset.view) { viewResult(Number(t.dataset.view)); return; }
  if (t.dataset.play) { if (!puzzleFor(S.puzzles, Number(t.dataset.play))) return; openDay(Number(t.dataset.play)); nav('dash', { kind: 'zoom', btn: t }); return; }
  if (t.dataset.go) {
    const to = t.dataset.go;
    if (to === 'dash') {
      if (!S.puzzles.length) { fillErr(doc, 'load'); nav('err'); return; } // boot failed or no data: say so, never an empty dashboard
      if (S.today < 0) { fillErr(doc, 'soon'); nav('err'); return; }
      if (!puzzleFor(S.puzzles, S.today)) { fillErr(doc, 'later'); nav('err'); return; } // past the last published day: say so, never repeat an old puzzle
      openDay(S.today);
    }
    if (to === 'call' && (!S.view || S.view.entry)) return;
    if (to === 'share' && (!S.view || !S.view.res)) return;
    nav(to, { btn: t });
    return;
  }
  if (t.id === 'lockCall') { finishPlaceholder(); return; }
  if (t.id === 'pzRun') { runPuzzle(); return; }
  if (t.id === 'pzHintBtn') { showHint(); return; }
  if (t.id === 'pzDone') { showResult(); return; }
  if (t.dataset.day) {
    S.archSel = Number(t.dataset.day);
    fillArch(doc, { today: S.today, last: S.last, days: store.days(), sel: S.archSel });
    const nt = $('[data-day="' + S.archSel + '"]');
    if (nt) { nt.focus(); if (S.motion) S.motion.pop(nt); }
    return;
  }
  if (t.id === 'shareBtn') copyShare();
});

// home menu: focus or hover echoes the item as large lettering on the scene; arrows move focus
let echoKey = 'Play';
function menuCur(b) {
  $$('.mi').forEach((x) => x.classList.toggle('cur', x === b));
  if (b.dataset.echo === echoKey) return;
  echoKey = b.dataset.echo;
  const span = setEcho(doc, echoKey);
  if (S.motion && S.mode === 'full' && !router.busy) S.motion.slideIn(span, 40);
}
$$('.mi').forEach((b) => { b.addEventListener('mouseenter', () => menuCur(b)); b.addEventListener('focus', () => menuCur(b)); });
$('#menu').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const m = $$('.mi'), i = m.indexOf(doc.activeElement);
  if (i < 0) return;
  e.preventDefault();
  m[(i + (e.key === 'ArrowDown' ? 1 : m.length - 1)) % m.length].focus();
});
doc.addEventListener('visibilitychange', () => { if (doc.hidden) $('#app').setAttribute('data-hidden', ''); else $('#app').removeAttribute('data-hidden'); });

// ---------- boot ----------
async function boot() {
  const tBoot = performance.now();
  buildStatic(doc);
  setEcho(doc, 'Play');
  fillSettings(doc, { mode: S.mode, persistent: store.persistent });
  const loading = loadMotion();
  let first = 'home';
  try {
    const raw = await loadPuzzles();
    S.puzzles = (Array.isArray(raw) ? raw : []).filter(validPuzzle);
    if (!S.puzzles.length) throw new Error('no valid puzzles');
    S.last = lastDayOf(S.puzzles);
  } catch (e) {
    fillErr(doc, 'load');
    first = 'err';
  }
  if (first === 'home' && S.today < 0) { fillErr(doc, 'soon'); first = 'err'; }
  S.motion = await Promise.race([loading, new Promise((r) => setTimeout(() => r(null), Math.max(0, MOTION_WAIT_MS - (performance.now() - tBoot))))]);
  if (S.motion) { S.motion.setMode(S.mode); router.setMotion(S.motion); }
  applyCss(doc);
  $('#boot').hidden = true;
  await router.go(first);
  if (first === 'home') { const p = $('#menuPlay'); if (p) p.focus({ preventScroll: true }); }
  $('#app').dataset.ready = '1';
  if (!S.motion) loading.then((m) => { if (m && !S.motion) { S.motion = m; m.setMode(S.mode); router.setMotion(m); } }).catch(() => {});
}
boot().catch(() => {
  // last resort: show the home screen with no motion and an error line rather than a blank page or a stuck loading shell
  try {
    const b = $('#boot'); if (b) b.hidden = true;
    SCREENS.forEach((id) => { els[id].hidden = id !== 'home'; });
    $('#app').dataset.screen = 'home';
    $('#homeBtn').hidden = true;
    const note = $('#homeNote');
    note.textContent = 'Something went wrong while starting the game. Reload the page to try again.';
    note.hidden = false;
    $('#app').dataset.ready = 'fail';
  } catch (e) { /* nothing more can be done */ }
});
