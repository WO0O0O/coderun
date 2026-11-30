// Guest progress in localStorage: key quipu.v1, validated field by field on load, a bad record is dropped, never repaired.
// Shape: { v: 1, langs: { sql: { days: { [dayNumber]: day entry }, open?: { [dayNumber]: results so far } } }, seenStrip, prefs }. A second language gets its own entry under langs.
// Every storage call is in try/catch. If storage is blocked or full the game keeps working from memory and says so.
import { RESULTS, dayScore } from '../engine/score.mjs';

export const KEY = 'quipu.v1';
const OLD_KEY = 'rowheist.v1'; // the name before the rename; read once if KEY is absent, then deleted
const LANG = 'sql';
const MAX_DAYS = 400;
import { DAY_SIZES } from './model.js';
// A run is as long as its day: the app passes sizeOf(dayNumber) = the case count of the day record. Until the puzzle data is loaded (the store is read
// first) or for a day the data does not know, only the two sizes that ever existed are accepted (S17: 5 before day 5, 2 from day 5).
const KNOWN_SIZES = DAY_SIZES;
const sizer = (sizeOf) => (n) => { try { const v = typeof sizeOf === 'function' ? sizeOf(n) : null; return Number.isInteger(v) && v > 0 ? v : null; } catch (e) { return null; } };
const sizeOk = (len, size) => (size === null ? KNOWN_SIZES.includes(len) : len === size);
const isInt = Number.isInteger;

// A played day: one result per case of its day (hit or miss), the score (checked against the results), the number of free runs, the day number, archive flag, time.
function validEntry(e, size = null) {
  if (!e || typeof e !== 'object') return null;
  if (!Array.isArray(e.results) || !sizeOk(e.results.length, size) || !e.results.every((r) => RESULTS.includes(r))) return null;
  if (!isInt(e.score) || e.score !== dayScore(e.results)) return null;
  if (!isInt(e.runs) || e.runs < 0 || e.runs > 1000) return null;
  if (!isInt(e.puzzle) || e.puzzle < 0 || e.puzzle > 1000) return null;
  return { results: e.results.slice(), score: e.score, runs: e.runs, puzzle: e.puzzle, arch: e.arch === true, ts: Number.isFinite(e.ts) ? e.ts : 0 };
}
// The format before the 5-case run (attempts, tries, solved, hint; no results list). Only pre-launch dev browsers hold it, so such a day is
// dropped without a notice. Narrow on purpose: any other bad record is still reported as corrupt.
const isLegacyDay = (e) => okObj(e) && !('results' in e) && isInt(e.attempts) && Array.isArray(e.tries);
// A run in progress: the results so far (fewer than the day's case count), kept per day so switching days never resets one.
const validDayN = (n) => isInt(n) && n >= -1000 && n <= 1000;
const validProgress = (r, size = null) => Array.isArray(r) && r.length < (size === null ? Math.max(...KNOWN_SIZES) : size) && r.every((x) => RESULTS.includes(x));
// The saved open map. A bad run is dropped (dropped = true), the good ones beside it are kept. The earlier single-slot shape
// { day, results } is read into the map without a notice. A run for a day already played is dropped (the played day wins).
function readOpen(o, played, sz) {
  const out = {};
  if (!okObj(o)) return { out, dropped: true };
  if ('day' in o && 'results' in o) { // earlier shape
    const ok = validDayN(o.day) && validProgress(o.results, sz(o.day));
    if (ok && !played[o.day]) out[o.day] = o.results.slice();
    return { out, dropped: !ok };
  }
  let dropped = false;
  const keys = Object.keys(o);
  if (keys.length > MAX_DAYS) dropped = true;
  for (const k of keys.slice(0, MAX_DAYS)) {
    const n = Number(k);
    if (!(isInt(n) && String(n) === k && validDayN(n) && validProgress(o[k], sz(n)))) { dropped = true; continue; }
    if (!played[n]) out[n] = o[k].slice();
  }
  return { out, dropped };
}

const LANG_KEY = /^[a-z]{2,8}$/;
const okObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const checkLang = (lang) => { if (typeof lang !== 'string' || !LANG_KEY.test(lang) || lang === '__proto__') throw new Error('invalid language: ' + String(lang)); return lang; };
// lang: the language whose days this store reads and writes. Only that language is validated. Every other language and every unknown
// top-level key in the saved data is carried through unchanged, so a newer or other-language record is never erased by an SQL save.
export function parseState(raw, lang = LANG, sizeOf) {
  checkLang(lang);
  const sz = sizer(sizeOf);
  const fresh = () => ({ v: 1, langs: { [lang]: { days: {} } }, seenStrip: false, prefs: { motion: 'auto', sound: 'off' } });
  if (raw === null || raw === undefined) return { state: fresh(), corrupt: false };
  let o;
  try { o = JSON.parse(raw); } catch (e) { return { state: fresh(), corrupt: true }; }
  if (!okObj(o) || o.v !== 1 || !okObj(o.langs)) return { state: fresh(), corrupt: true };
  const s = fresh();
  for (const k of Object.keys(o)) if (!['v', 'langs', 'seenStrip', 'prefs'].includes(k) && k !== '__proto__') s[k] = o[k]; // unknown top-level keys, verbatim
  let dropped = false;
  for (const [lk, lv] of Object.entries(o.langs)) {
    if (!LANG_KEY.test(lk) || lk === '__proto__' || !okObj(lv)) { dropped = true; continue; }
    if (lk !== lang) { s.langs[lk] = lv; continue; } // another language: verbatim
    if (!okObj(lv.days)) { dropped = true; continue; }
    const days = {};
    for (const k of Object.keys(lv.days).slice(0, MAX_DAYS)) {
      const n = Number(k);
      const e = isInt(n) && String(n) === k ? validEntry(lv.days[k], sz(n)) : null;
      if (e) days[n] = e; else if (!isLegacyDay(lv.days[k])) dropped = true;
    }
    s.langs[lang] = { days };
    if (lv.open !== undefined) { const r = readOpen(lv.open, days, sz); if (Object.keys(r.out).length) s.langs[lang].open = r.out; if (r.dropped) dropped = true; }
  }
  s.seenStrip = o.seenStrip === true;
  const p = okObj(o.prefs) ? o.prefs : {};
  s.prefs.motion = p.motion === 'full' || p.motion === 'lite' || p.motion === 'calm' ? p.motion : 'auto';
  s.prefs.sound = p.sound === 'on' ? 'on' : 'off';
  return { state: s, corrupt: dropped };
}

// One-time move of a save made under the old key: copy it to KEY, then delete the old key. A corrupt old record is left alone and not used.
// If the copy fails the old key stays, so nothing is lost. Never throws.
function migrateOld(ls) {
  try {
    const old = ls.getItem(OLD_KEY);
    if (old === null || parseState(old).corrupt) return null;
    ls.setItem(KEY, old);
    try { ls.removeItem(OLD_KEY); } catch (e) { /* the copy is made; a stale old key is harmless */ }
    return old;
  } catch (e) { return null; }
}

export function createStore(getStorage = () => globalThis.localStorage, lang = LANG, sizeOf) {
  checkLang(lang);
  const sz = sizer(sizeOf);
  let ls = null;
  let persistent = true;
  let notice = null;
  let state;
  try {
    ls = getStorage();
    if (!ls) throw new Error('no storage');
    let raw = ls.getItem(KEY);
    if (raw === null) raw = migrateOld(ls);
    const r = parseState(raw, lang, sizeOf);
    state = r.state;
    if (r.corrupt) notice = 'corrupt';
  } catch (e) {
    persistent = false;
    ls = null;
    state = parseState(null, lang).state;
  }
  const save = () => {
    if (!ls) return false;
    try { ls.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { persistent = false; return false; }
  };
  return {
    get state() { return state; },
    get persistent() { return persistent; },
    get notice() { return notice; },
    clearNotice() { notice = null; },
    days: () => state.langs[lang].days,
    played: (n) => state.langs[lang].days[n] || null,
    recordPlay(n, entry) {
      const e = validEntry(entry, sz(n));
      if (!e) return false;
      state.langs[lang].days[n] = e;
      const op = state.langs[lang].open;
      if (op) { delete op[n]; if (!Object.keys(op).length) delete state.langs[lang].open; }
      return save();
    },
    open: (n) => { const op = state.langs[lang].open; return op && Object.prototype.hasOwnProperty.call(op, n) ? op[n].slice() : null; },
    setOpen(day, results) {
      if (!validDayN(day) || !validProgress(results, sz(day)) || state.langs[lang].days[day]) return false;
      const op = state.langs[lang].open || (state.langs[lang].open = {});
      if (!Object.prototype.hasOwnProperty.call(op, day) && Object.keys(op).length >= MAX_DAYS) return false;
      op[day] = results.slice();
      return save();
    },
    setPref(k, v) {
      if (k === 'motion' && (v === 'full' || v === 'lite' || v === 'calm' || v === 'auto')) state.prefs.motion = v;
      else if (k === 'sound' && (v === 'on' || v === 'off')) state.prefs.sound = v;
      else return false;
      return save();
    },
    markStripSeen() { state.seenStrip = true; save(); },
  };
}
