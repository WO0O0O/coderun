// Guest progress in localStorage: key rowheist.v1, validated field by field on load, a bad record is dropped, never repaired.
// Shape: { v: 1, langs: { sql: { days: { [dayNumber]: day entry }, open?: { day, results } } }, seenStrip, prefs }. A second language gets its own entry under langs.
// Every storage call is in try/catch. If storage is blocked or full the game keeps working from memory and says so.
import { RUN_SIZE, RESULTS, dayScore } from '../engine/score.mjs';

export const KEY = 'rowheist.v1';
const LANG = 'sql';
const MAX_DAYS = 400;
const isInt = Number.isInteger;

// A played day: RUN_SIZE results (hit or miss), the score (checked against the results), the number of free runs, the day number, archive flag, time.
function validEntry(e) {
  if (!e || typeof e !== 'object') return null;
  if (!Array.isArray(e.results) || e.results.length !== RUN_SIZE || !e.results.every((r) => RESULTS.includes(r))) return null;
  if (!isInt(e.score) || e.score !== dayScore(e.results)) return null;
  if (!isInt(e.runs) || e.runs < 0 || e.runs > 1000) return null;
  if (!isInt(e.puzzle) || e.puzzle < 0 || e.puzzle > 1000) return null;
  return { results: e.results.slice(), score: e.score, runs: e.runs, puzzle: e.puzzle, arch: e.arch === true, ts: Number.isFinite(e.ts) ? e.ts : 0 };
}
// The format before the 5-case run (attempts, tries, solved, hint; no results list). Only pre-launch dev browsers hold it, so such a day is
// dropped without a notice. Narrow on purpose: any other bad record is still reported as corrupt.
const isLegacyDay = (e) => okObj(e) && !('results' in e) && isInt(e.attempts) && Array.isArray(e.tries);
// A run in progress: the day and the results so far (fewer than RUN_SIZE).
function validOpen(o) {
  if (!o || typeof o !== 'object' || !isInt(o.day) || o.day < -1000 || o.day > 1000) return null;
  if (!Array.isArray(o.results) || o.results.length >= RUN_SIZE || !o.results.every((r) => RESULTS.includes(r))) return null;
  return { day: o.day, results: o.results.slice() };
}

const LANG_KEY = /^[a-z]{2,8}$/;
const okObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const checkLang = (lang) => { if (typeof lang !== 'string' || !LANG_KEY.test(lang) || lang === '__proto__') throw new Error('invalid language: ' + String(lang)); return lang; };
// lang: the language whose days this store reads and writes. Only that language is validated. Every other language and every unknown
// top-level key in the saved data is carried through unchanged, so a newer or other-language record is never erased by an SQL save.
export function parseState(raw, lang = LANG) {
  checkLang(lang);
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
      const e = isInt(n) && String(n) === k ? validEntry(lv.days[k]) : null;
      if (e) days[n] = e; else if (!isLegacyDay(lv.days[k])) dropped = true;
    }
    s.langs[lang] = { days };
    if (lv.open !== undefined) { const op = validOpen(lv.open); if (op) s.langs[lang].open = op; else dropped = true; }
  }
  s.seenStrip = o.seenStrip === true;
  const p = okObj(o.prefs) ? o.prefs : {};
  s.prefs.motion = p.motion === 'full' || p.motion === 'calm' ? p.motion : 'auto';
  s.prefs.sound = p.sound === 'on' ? 'on' : 'off';
  return { state: s, corrupt: dropped };
}

export function createStore(getStorage = () => globalThis.localStorage, lang = LANG) {
  checkLang(lang);
  let ls = null;
  let persistent = true;
  let notice = null;
  let state;
  try {
    ls = getStorage();
    if (!ls) throw new Error('no storage');
    const raw = ls.getItem(KEY);
    const r = parseState(raw, lang);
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
      const e = validEntry(entry);
      if (!e) return false;
      state.langs[lang].days[n] = e;
      const op = state.langs[lang].open;
      if (op && op.day === n) delete state.langs[lang].open;
      return save();
    },
    open: () => (state.langs[lang].open ? { day: state.langs[lang].open.day, results: state.langs[lang].open.results.slice() } : null),
    setOpen(day, results) {
      const o = validOpen({ day, results });
      if (!o) return false;
      state.langs[lang].open = o;
      return save();
    },
    setPref(k, v) {
      if (k === 'motion' && (v === 'full' || v === 'calm' || v === 'auto')) state.prefs.motion = v;
      else if (k === 'sound' && (v === 'on' || v === 'off')) state.prefs.sound = v;
      else return false;
      return save();
    },
    markStripSeen() { state.seenStrip = true; save(); },
  };
}
