// Ship or Wait, guest game. app.js owns state and screens and works on its own; motion.js is an optional enhancement (PRD 8.8).
// Guest only: no accounts, no network except the one data file. Progress lives in localStorage with an in-memory fallback.
import { shareLine } from '../engine/share.mjs';
import { createRouter, SCREENS } from './router.js';
import { createStore } from './store.js';
import { buildResult, streakInfo, dayNumberOf, scenarioFor, validScenario, nowMs, puzzleNumber, archiveDays, lastDayOf } from './model.js';
import { buildComparison } from './compare.js';
import { buildStatic, setEcho, applyCss, fillHome, fillDash, fillCall, renderCalls, fillCatch, renderCatch, fillReveal, fillShare, fillArch, fillSettings, fillErr } from './screens.js';

const doc = document;
const $ = (s) => doc.querySelector(s);
const $$ = (s) => Array.prototype.slice.call(doc.querySelectorAll(s));

async function loadScenarios() {
  const r = await fetch(/*SCENARIO_URL*/ 'data/scenarios.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// The first screen must show within the 600 ms first-load budget (E1, PRD 8.7) even if motion.js hangs: boot waits for the motion layer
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
  scenarios: [],
  last: -1, // last published day number, from the loaded data
  mode: 'full',
  view: null, // the puzzle being played or viewed: { dayN, arch, sc, entry, call, picks, res, cmp }
  sel: null,
  picks: [],
  archSel: null,
  motion: null,
};
S.mode = store.state.prefs.motion !== 'auto' ? store.state.prefs.motion : (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full');
$('#app').dataset.motion = S.mode;

const els = {};
SCREENS.forEach((id) => { els[id] = $('#s-' + id); });

function openDay(n) {
  const sc = scenarioFor(S.scenarios, n);
  S.view = { dayN: n, arch: n !== S.today, sc, entry: store.played(n), call: null, picks: [], res: null, cmp: null };
  S.sel = null;
  S.picks = [];
}
const streakNow = () => streakInfo(store.days(), S.today);

function prep(to) {
  if (to === 'home') { S.today = dayNumberOf(new Date(nowMs())); fillHome(doc, { today: S.today, last: S.last, played: store.played(S.today), notice: store.notice, persistent: store.persistent }); }
  else if (to === 'dash') fillDash(doc, Object.assign({ streak: streakNow().current }, S.view));
  else if (to === 'call') { fillCall(doc, S.view); renderCalls(doc, S.sel, S.view.sc); }
  else if (to === 'catch') { fillCatch(doc, S.view); renderCatch(doc, S.picks); }
  else if (to === 'reveal') fillReveal(doc, S.view);
  else if (to === 'share') {
    const v = S.view;
    fillShare(doc, { res: v.res, cmp: v.cmp, arch: v.arch, streak: streakNow(), today: S.today, dayN: v.dayN, days: store.days(), text: shareLine(puzzleNumber(v.dayN), v.res.callPts, v.res.catchPts) });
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
  const target = to === 'home' ? $('#menuPlay') : els[to];
  try { target.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ }
}

const router = createRouter({
  els,
  motion: null,
  prep,
  focus: focusTo,
  report: (d) => { doc.dispatchEvent(new CustomEvent('sow:transition', { detail: d })); },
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
function lockCall() {
  if (!S.sel) return;
  S.view.call = S.sel;
  const btn = $$('[data-call="' + S.sel + '"]').filter((x) => x.offsetParent !== null)[0] || $('#lockCall');
  S.picks = [];
  nav('catch', { kind: 'lock', btn });
}
function lockCatch() {
  if (!S.picks.length || !S.view.call) return;
  const v = S.view;
  v.picks = S.picks.slice();
  v.res = buildResult(v.sc, v.call, v.picks);
  v.cmp = buildComparison(v.sc, v.res.total);
  v.entry = { verdict: v.call, score: v.res.total, callPts: v.res.callPts, catchPts: v.res.catchPts, picks: v.picks, puzzle: puzzleNumber(v.sc.day), arch: v.arch, ts: Math.floor(nowMs() / 1000) };
  store.recordPlay(v.dayN, v.entry);
  nav('reveal', { kind: 'shatter', score: v.res.total, btn: $('#lockCatch') });
}
function viewResult(n) {
  if (!scenarioFor(S.scenarios, n)) return; // a stored play for a day the data no longer has: nothing to show
  openDay(n);
  const e = S.view.entry;
  if (!e) return;
  S.view.call = e.verdict;
  S.view.picks = e.picks;
  S.view.res = buildResult(S.view.sc, e.verdict, e.picks);
  S.view.cmp = buildComparison(S.view.sc, S.view.res.total);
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
  if (t.dataset.play) { if (!scenarioFor(S.scenarios, Number(t.dataset.play))) return; openDay(Number(t.dataset.play)); nav('dash', { kind: 'zoom', btn: t }); return; }
  if (t.dataset.go) {
    const to = t.dataset.go;
    if (to === 'dash') {
      if (!S.scenarios.length) { fillErr(doc, 'load'); nav('err'); return; } // boot failed or no data: say so, never an empty dashboard
      if (S.today < 0) { fillErr(doc, 'soon'); nav('err'); return; }
      if (!scenarioFor(S.scenarios, S.today)) { fillErr(doc, 'later'); nav('err'); return; } // past the last published day: say so, never repeat an old puzzle
      openDay(S.today);
    }
    if (to === 'call' && (!S.view || S.view.entry)) return;
    if (to === 'share' && (!S.view || !S.view.res)) return;
    nav(to, { btn: t });
    return;
  }
  if (t.dataset.call) {
    const k = t.dataset.call;
    if (S.sel === k) { lockCall(); return; }
    S.sel = k;
    renderCalls(doc, S.sel, S.view.sc);
    if (S.motion) { S.motion.pop($$('[data-call="' + k + '"]')[0]); const h = $('#panelB .hero'); if (h) S.motion.slideIn(h.firstChild, 0); }
    return;
  }
  if (t.dataset.trap) {
    const k = t.dataset.trap;
    const i = S.picks.indexOf(k);
    if (i > -1) S.picks.splice(i, 1);
    else if (k === 'clean') S.picks = ['clean'];
    else { S.picks = S.picks.filter((x) => x !== 'clean'); if (S.picks.length >= 2) S.picks.shift(); S.picks.push(k); }
    renderCatch(doc, S.picks);
    if (S.motion) { S.motion.pop(t); if (S.picks.length === 2) S.motion.pop($('#cntB'), 1.15); }
    return;
  }
  if (t.id === 'lockCall') { lockCall(); return; }
  if (t.id === 'lockCatch') { lockCatch(); return; }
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
    const raw = await loadScenarios();
    S.scenarios = (Array.isArray(raw) ? raw : []).filter(validScenario);
    if (!S.scenarios.length) throw new Error('no valid scenarios');
    S.last = lastDayOf(S.scenarios);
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
