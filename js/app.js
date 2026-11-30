// QUIPU, guest game. app.js owns state and screens and works on its own; motion.js is an optional enhancement.
// Guest only: no accounts, no network except the one data file. Progress lives in localStorage with an in-memory fallback.
import { shareLine } from '../engine/share.mjs';
import { createRouter, SCREENS } from './router.js';
import { createStore } from './store.js';
import { langLabel, buildResult, streakInfo, dayNumberOf, puzzleFor, validDay, nowMs, puzzleNumber, archiveDays, lastDayOf, validDays } from './model.js';
import { createSqlClient } from './sqlclient.js';
import { newRun, answerCase, noteRun, canRun, isDone, skipCase, entryFrom, judgeSubmit, checkRead, splashFor, createPhase, createPeakBuild } from './play.js';
import { weakSignals, judgeFrames, resolveMode, sampleFrames } from './quality.js';
import { createWarm, scheduleIdle } from './warm.js';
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

const S = {
  today: dayNumberOf(new Date(nowMs())),
  puzzles: [],
  last: -1, // last published day number, from the loaded data
  mode: 'full', // the motion mode that runs now: full, lite or calm
  pref: 'auto', // the stored choice: auto, full, lite or calm
  quality: null, // the last frame-budget verdict (auto only)
  view: null, // the day being played or viewed: { dayN, arch, day, entry, res, run }
  running: false,
  splashing: false,
  archSel: null,
  motion: null,
};
const mq = (q) => { try { return typeof matchMedia === 'function' && matchMedia(q).matches; } catch (e) { return false; } };
// Hardware hints (few cores, little memory, a small touch screen) only make the frame-budget test stricter; Auto starts in Full and Lite comes from measured frames only.
const SIG = weakSignals({ cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, coarse: mq('(pointer: coarse)'), small: mq('(max-width: 700px)') });
const modeFor = (pref) => resolveMode(pref, { reduced: mq('(prefers-reduced-motion: reduce)') });
// The case count of a day record (the run size of that day), or null when the data has no such day.
const sizeOfDay = (n) => { const d = puzzleFor(S.puzzles, n); return d && Array.isArray(d.cases) ? d.cases.length : null; };
const store = createStore(undefined, undefined, sizeOfDay); // the store is read before the puzzles load: it then accepts the sizes that ever existed, and the app re-checks against the day
// A played day only counts when its results are as many as the day's cases (a stale or edited save is ignored, not shown).
const playedOf = (n) => { const e = store.played(n), z = sizeOfDay(n); return e && (z === null || z === e.results.length) ? e : null; };
S.pref = store.state.prefs.motion;
S.mode = modeFor(S.pref);
$('#app').dataset.motion = S.mode;
const phase = createPhase(); // one input at a time: a submit, a run or a skip is refused while another is still in flight (or its splash is playing)

const els = {};
SCREENS.forEach((id) => { els[id] = $('#s-' + id); });

function openDay(n) {
  const day = puzzleFor(S.puzzles, n);
  const entry = playedOf(n);
  const results = entry ? entry.results : store.open(n) || [];
  S.view = { dayN: n, arch: n !== S.today, day, entry, res: null, run: newRun(results, sizeOfDay(n) || 2) };
  S.running = false;
}
const daysOk = () => validDays(store.days(), sizeOfDay);
const streakNow = () => streakInfo(daysOk(), S.today);

// Briefing warm-up: the briefing (s-dash) is built into its hidden screen before the click, at idle after load and on hover or focus of Play today, so the
// first move off home does not pay for the build (the cold first build cost one 60 to 90 ms frame at 4x CPU throttle). Keyed by everything fillDash reads.
const dashArgs = (v) => Object.assign({ streak: streakNow().current, done: v.run.results.length }, v);
const dashKey = (v) => [v.dayN, v.arch ? 1 : 0, streakNow().current, v.run.results.join(''), v.entry ? v.entry.score : '-'].join('|');
let warmView = null;
const warmer = createWarm({ build: () => fillDash(doc, dashArgs(warmView)) });
function warmDash() {
  try {
    if ($('#app').dataset.screen !== 'home') return; // the idle callback can fire after the player has left home
    const day = S.today >= 0 && S.puzzles.length ? puzzleFor(S.puzzles, S.today) : null;
    if (!day) return;
    const entry = playedOf(S.today);
    warmView = { dayN: S.today, arch: false, day, entry, res: null, run: newRun(entry ? entry.results : store.open(S.today) || [], sizeOfDay(S.today) || 2) };
    warmer.warm(dashKey(warmView));
  } catch (e) { /* a nicety */ }
}

function prep(to) {
  if (to === 'home') { S.today = dayNumberOf(new Date(nowMs())); fillHome(doc, { today: S.today, last: S.last, played: playedOf(S.today), size: sizeOfDay(S.today) || undefined, started: store.open(S.today) !== null, notice: store.notice, persistent: store.persistent }); }
  else if (to === 'dash') { if (!warmer.take(dashKey(S.view))) { warmer.drop(); fillDash(doc, dashArgs(S.view)); } }
  else if (to === 'call') fillCall(doc, Object.assign({ idx: Math.min(S.view.run.results.length, S.view.run.size - 1), results: S.view.run.results }, S.view));
  else if (to === 'reveal') fillReveal(doc, S.view);
  else if (to === 'share') {
    const v = S.view;
    fillShare(doc, { res: v.res, arch: v.arch, streak: streakNow(), today: S.today, dayN: v.dayN, days: daysOk(), text: shareLine(puzzleNumber(v.dayN), v.res.results, langLabel(v.day.lang)) });
  } else if (to === 'arch') {
    const list = archiveDays(S.today, S.last);
    // past the last published day there is no "today" cell: nothing is selected until the player picks a day
    if (list.indexOf(S.archSel) < 0) S.archSel = list.length && S.today <= S.last ? list[list.length - 1] : null;
    fillArch(doc, { today: S.today, last: S.last, days: daysOk(), sel: S.archSel });
  } else if (to === 'set') fillSettings(doc, { mode: S.mode, pref: S.pref, persistent: store.persistent });
}

function focusTo(to) {
  $('#homeBtn').hidden = to === 'home';
  $('#app').dataset.screen = to;
  try { window.scrollTo(0, 0); } catch (e) { /* no scroll in this environment */ }
  let target = to === 'home' ? $('#menuPlay') : els[to];
  if (to === 'call' && S.view && S.view.day && S.view.day.placeholder !== true) target = caseInput();
  try { target.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ }
  try { if (S.motion && S.motion.ambient) S.motion.ambient(to); } catch (e) { /* the loops are a nicety */ }
}

let visEpoch = 0; // counts tab switches: the frame-budget sample restarts when it changes
let nTrans = 0; // transitions reported so far (the frame-budget sample is void if one happens)
const router = createRouter({
  els,
  motion: null,
  prep,
  focus: focusTo,
  report: (d) => { nTrans++; doc.dispatchEvent(new CustomEvent('quipu:transition', { detail: d })); },
  now: () => performance.now(),
});
const nav = (to, opts) => router.go(to, Object.assign({ fromClick: true }, opts)).catch(() => {});

// ---------- motion mode (reachable from every screen) ----------
function setMode(m) {
  S.pref = m === 'auto' || m === 'lite' || m === 'calm' ? m : 'full';
  S.mode = modeFor(S.pref);
  $('#app').dataset.motion = S.mode;
  if (S.motion) S.motion.setMode(S.mode);
  store.setPref('motion', S.pref);
  fillSettings(doc, { mode: S.mode, pref: S.pref, persistent: store.persistent });
}

// ---------- play flow ----------
// PLACEHOLDER days (8 of 10): the button records a full run so the result, share, streak and archive screens can be exercised.
function finishPlaceholder() {
  const v = S.view;
  if (!v || v.entry) return;
  let run = v.run;
  for (let i = 0; i < run.size; i++) run = noteRun(answerCase(run, ['hit', 'miss', 'hit', 'hit', 'miss'][i % 5]));
  v.run = run;
  v.entry = entryFrom(run, puzzleNumber(v.dayN), v.arch, Math.floor(nowMs() / 1000));
  store.recordPlay(v.dayN, v.entry);
  v.res = buildResult(v.entry);
  nav('reveal', { btn: $('#lockCall') });
}
// ---- real play: a run of cases. WRITE: free Run (in the engine worker) and ONE Submit. READ: one answer. Right or wrong, no points per case. ----
// The SQL client is created at once but starts no worker until the first run, so the engine is never requested by the shell.
const sql = createSqlClient({ onStatus: (s) => { if (S.view && s === 'loading') setStatus('Loading the engine...'); } });
const currentCase = () => (S.view && S.view.day && S.view.day.placeholder !== true ? S.view.day.cases[Math.min(S.view.run.results.length, S.view.run.size - 1)] : null);
const caseInput = () => (currentCase() && currentCase().kind === 'write' ? $('#pzEditor') : $('#pzAnswer'));
function setStatus(text, bad) { const el = $('#pzStatus'); el.textContent = text; el.className = 'pz-status' + (bad ? ' bad' : ''); }
function lockInputs(on) { ['#pzRun', '#pzSubmit', '#pzEditor', '#pzAnswer', '#pzSkip', '#pzSkipYes', '#pzSkipNo'].forEach((q) => { $(q).disabled = on; }); }
// Put the cursor in the input of the case the run has reached.
function focusCase() { try { const inp = caseInput(); if (inp) inp.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } }
// Result splash after a case, then the next case or the calling card. Any key or click during the splash skips it.
async function afterAnswer(v, verdict, skipped) {
  S.splashing = true;
  phase.set('splash');
  lockInputs(true);
  const sp = splashFor(verdict);
  $('#live').textContent = verdict === 'hit' ? 'Right. Case cracked.' : skipped ? 'Skipped. Case busted.' : 'Wrong. Case busted.';
  setStatus(verdict === 'hit' ? 'Cracked.' : 'Busted.', verdict !== 'hit');
  // The next case is built ONCE, when the slab lands (under the dimmed screen, before the hold), never in the frame the splash ends. Inputs stay locked until the end.
  const done = isDone(v.run);
  const pb = createPeakBuild({ lock: () => lockInputs(true), skip: () => S.view !== v || done, fill: () => fillCall(doc, Object.assign({ idx: Math.min(v.run.results.length, v.run.size - 1), results: v.run.results }, v)) });
  const build = () => pb.build();
  try { if (S.motion && S.motion.splash) await S.motion.splash(sp.tone, sp.word, { onPeak: build }); } catch (e) { /* the splash is a nicety */ }
  S.splashing = false;
  build(); // no motion layer, or it failed: build now
  if (S.view !== v) return;
  if (pb.failed) { fillErr(doc, 'load'); nav('err'); return; } // the next case could not be built: the error screen, the inputs stay locked
  if (done) { v.res = buildResult(v.entry); nav('reveal', { btn: $('#pzSubmit') }); } else { lockInputs(false); focusCase(); }
}
function commit(v, verdict, skipped) {
  v.run = skipped ? skipCase(v.run) : answerCase(v.run, verdict);
  if (isDone(v.run)) { v.entry = entryFrom(v.run, puzzleNumber(v.dayN), v.arch, Math.floor(nowMs() / 1000)); store.recordPlay(v.dayN, v.entry); } else store.setOpen(v.dayN, v.run.results);
  return afterAnswer(v, verdict, skipped);
}
// Skip, with an in-page confirmation (no browser dialog). The ask opens with No focused; Esc or No closes it; Yes busts the case.
function showSkipAsk(on, focus) {
  $('#pzSkipAsk').hidden = !on;
  $('#pzSkip').hidden = on;
  try { if (focus) $(on ? '#pzSkipNo' : '#pzSkip').focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ }
}
async function skipNow() {
  const v = S.view;
  if (!v || v.entry || S.running || S.splashing || !currentCase() || !phase.enter('skip')) return;
  try {
    showSkipAsk(false, false);
    await commit(v, 'miss', true);
  } finally { phase.leave(); }
}
// kind 'run': show the result only. kind 'submit': the one answer of the case.
async function runCase(kind) {
  const v = S.view;
  const cs = currentCase();
  if (!v || v.entry || S.running || S.splashing || !cs || !phase.enter(kind)) return;
  showSkipAsk(false, false);
  S.running = true;
  lockInputs(true);
  try {
    if (cs.kind === 'read') {
      const c = checkRead(cs, $('#pzAnswer').value);
      if (!c.ok) { setStatus(c.message, true); return; }
      S.running = false;
      await commit(v, c.verdict);
      return;
    }
    if (kind === 'run' && !canRun(v.run)) { setStatus('That is a lot of runs. Submit when you are ready.', true); return; }
    setStatus('Running...');
    const r = await sql.run(cs.tables, $('#pzEditor').value);
    if (S.view !== v) return; // the player left the case while it ran
    if (!r.ok) {
      $('#pzResult').textContent = '';
      setStatus((r.kind === 'sql' ? 'SQL says: ' : '') + r.message + (kind === 'submit' ? ' Your submit is not used.' : ''), true);
      return;
    }
    renderGrid(doc, $('#pzResult'), r.result.columns, r.result.rows, { caption: 'Your result' });
    if (kind === 'run') { v.run = noteRun(v.run); setStatus('This is what your query returns. Submit when you are ready.'); return; }
    S.running = false;
    await commit(v, judgeSubmit(cs, r.result));
  } finally {
    S.running = false;
    phase.leave();
    if (S.view === v && !v.entry && !S.splashing) { lockInputs(false); focusCase(); }
  }
}
// Editor keys: Cmd or Ctrl + Enter runs, Tab indents, Esc then Tab leaves the box (so the keyboard is never trapped).
let escArmed = false;
$('#pzEditor').addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runCase('run'); return; }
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
$('#pzSkipAsk').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); showSkipAsk(false, true); } });
$('#pzAnswer').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runCase('submit'); } });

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
  if (S.splashing && S.motion) S.motion.skip();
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
    if (S.motion && t.classList.contains('mi')) S.motion.shake(t);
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
  if (t.id === 'pzRun') { runCase('run'); return; }
  if (t.id === 'pzSubmit') { runCase('submit'); return; }
  if (t.id === 'pzSkip') { if (!S.running && !S.splashing && currentCase()) showSkipAsk(true, true); return; }
  if (t.id === 'pzSkipNo') { showSkipAsk(false, true); return; }
  if (t.id === 'pzSkipYes') { skipNow(); return; }
  if (t.dataset.day) {
    S.archSel = Number(t.dataset.day);
    fillArch(doc, { today: S.today, last: S.last, days: daysOk(), sel: S.archSel });
    const nt = $('[data-day="' + S.archSel + '"]');
    if (nt) { nt.focus(); if (S.motion) S.motion.pop(nt); }
    return;
  }
  if (t.id === 'shareBtn') copyShare();
});

// the first key press shows the focus ring again (keyboard focus is always visible)
function showRing() { $$('.noring').forEach((b) => b.classList.remove('noring')); doc.removeEventListener('keydown', showRing, true); }
doc.addEventListener('keydown', showRing, true);

// home menu: focus or hover echoes the item as large lettering on the scene; arrows move focus
let echoKey = 'Play';
function menuCur(b) {
  $$('.mi').forEach((x) => x.classList.toggle('cur', x === b));
  if (S.motion && S.motion.focusItem) S.motion.focusItem(b);
  if (b.dataset.echo === echoKey) return;
  echoKey = b.dataset.echo;
  const span = setEcho(doc, echoKey);
  if (S.motion && S.mode === 'full' && !router.busy) S.motion.slideIn(span, 40);
}
$$('.mi').forEach((b) => { b.addEventListener('mouseenter', () => menuCur(b)); b.addEventListener('focus', () => menuCur(b)); });
// hover or focus of Play today warms the briefing (already built at idle; this covers a state that changed since)
['mouseenter', 'focus'].forEach((t) => $('#menuPlay').addEventListener(t, warmDash));
$('#menu').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const m = $$('.mi'), i = m.indexOf(doc.activeElement);
  if (i < 0) return;
  e.preventDefault();
  m[(i + (e.key === 'ArrowDown' ? 1 : m.length - 1)) % m.length].focus();
});
doc.addEventListener('visibilitychange', () => {
  visEpoch++;
  if (doc.hidden) $('#app').setAttribute('data-hidden', ''); else $('#app').removeAttribute('data-hidden');
  if (S.motion && S.motion.hidden) S.motion.hidden(doc.hidden);
});

// The top bar's real height (it grows when its buttons wrap), so a screen can be exactly one viewport tall with no page scroll.
function fitBar() { const b = $('.bar'); if (b) $('#app').style.setProperty('--bar-h', b.offsetHeight + 'px'); }
window.addEventListener('resize', fitBar);

// ---------- boot ----------
async function boot() {
  const tBoot = performance.now();
  fitBar();
  buildStatic(doc);
  setEcho(doc, 'Play');
  fillSettings(doc, { mode: S.mode, pref: S.pref, persistent: store.persistent });
  const loading = loadMotion();
  let first = 'home';
  try {
    const raw = await loadPuzzles();
    S.puzzles = (Array.isArray(raw) ? raw : []).filter(validDay);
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
  // The Play button takes focus on load so Enter starts the game, but its ring stays hidden until the first key press (a mouse user sees no box).
  if (first === 'home') $$('.mi').forEach((b) => b.classList.add('noring'));
  await router.go(first);
  if (first === 'home') { const p = $('#menuPlay'); if (p) p.focus({ preventScroll: true }); }
  $('#app').dataset.ready = '1';
  if (first === 'home') scheduleIdle(warmDash);
  if (first === 'home') sampleHome();
  // Warm every face the other screens use now, while the player reads the home screen, so no font fetch or swap lands inside a later transition.
  try { if (doc.fonts && doc.fonts.load) ['Anton', 'Archivo Black', 'Bebas Neue', 'Barlow Semi Condensed'].concat(['700 16px "Barlow Semi Condensed"']).forEach((f) => doc.fonts.load(f.charAt(0) === '7' ? f : '16px "' + f + '"').catch(() => {})); } catch (e) { /* a nicety */ }
  if (!S.motion) loading.then((m) => { if (m && !S.motion) { S.motion = m; m.setMode(S.mode); router.setMotion(m); m.ambient($('#app').dataset.screen); } }).catch(() => {});
}
// Frame-budget test (Auto only): after the home entrance has settled, sample about one second of frames of the real Full home screen. A median over 20 ms or more
// than 10 percent long frames (stricter on a small touch screen) switches to Lite for this visit. It is not stored: a better run next time can win Full back.
async function sampleHome() {
  try {
    if (S.pref !== 'auto' || S.mode !== 'full' || !S.motion || typeof requestAnimationFrame !== 'function') return;
    await new Promise((r) => setTimeout(r, 900));
    const n0 = nTrans;
    if (router.cur !== 'home' || router.busy || doc.hidden) return;
    const d = await sampleFrames((f) => requestAnimationFrame(f), () => performance.now(), undefined, { hidden: () => doc.hidden, epoch: () => visEpoch });
    S.quality = judgeFrames(d, SIG.soft);
    $('#app').dataset.quality = S.quality.weak ? 'weak' : S.quality.why;
    if (!S.quality.weak || n0 !== nTrans || router.cur !== 'home' || S.pref !== 'auto' || S.mode !== 'full' || doc.hidden) return;
    S.mode = 'lite';
    $('#app').dataset.motion = 'lite';
    if (S.motion) S.motion.setMode('lite');
    fillSettings(doc, { mode: S.mode, pref: S.pref, persistent: store.persistent });
  } catch (e) { /* a nicety */ }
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
