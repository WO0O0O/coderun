// Guest progress in localStorage: key rowheist.v1, validated field by field on load, a bad record is dropped, never repaired.
// Shape: { v: 1, langs: { sql: { days: { [dayNumber]: play } } }, seenStrip, prefs }. A second language gets its own entry under langs.
// Every storage call is in try/catch. If storage is blocked or full the game keeps working from memory and says so.
import { MAX_ATTEMPTS, attemptScore } from '../engine/score.mjs';

export const KEY = 'rowheist.v1';
const LANG = 'sql';
const MAX_DAYS = 400;
const TRIES = ['miss', 'near', 'hit'];
const isInt = Number.isInteger;

function validEntry(e) {
  if (!e || typeof e !== 'object') return null;
  if (typeof e.solved !== 'boolean' || typeof e.hint !== 'boolean') return null;
  if (!isInt(e.attempts) || e.attempts < 1 || e.attempts > MAX_ATTEMPTS) return null;
  if (!Array.isArray(e.tries) || e.tries.length < 1 || e.tries.length > MAX_ATTEMPTS || !e.tries.every((t) => TRIES.includes(t))) return null;
  if (e.tries.length !== e.attempts) return null;
  if (!e.solved && e.attempts !== MAX_ATTEMPTS) return null; // a day is lost only after the last attempt
  if (!isInt(e.score) || e.score !== attemptScore(e.attempts, e.solved, e.hint)) return null;
  if (!isInt(e.runs) || e.runs < e.attempts || e.runs > 500) return null;
  if (!isInt(e.puzzle) || e.puzzle < 0 || e.puzzle > 1000) return null;
  return { solved: e.solved, attempts: e.attempts, score: e.score, hint: e.hint, tries: e.tries.slice(), runs: e.runs, puzzle: e.puzzle, arch: e.arch === true, ts: Number.isFinite(e.ts) ? e.ts : 0 };
}

const LANG_KEY = /^[a-z]{2,8}$/;
// lang: the language whose days this store reads and writes. Days of every other language in the saved data are kept as they are.
export function parseState(raw, lang = LANG) {
  const fresh = () => ({ v: 1, langs: { [lang]: { days: {} } }, seenStrip: false, prefs: { motion: 'auto', sound: 'off' } });
  if (raw === null || raw === undefined) return { state: fresh(), corrupt: false };
  let o;
  try { o = JSON.parse(raw); } catch (e) { return { state: fresh(), corrupt: true }; }
  const okObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  if (!okObj(o) || o.v !== 1 || !okObj(o.langs)) return { state: fresh(), corrupt: true };
  const s = fresh();
  let dropped = false;
  for (const [lk, lv] of Object.entries(o.langs)) {
    if (!LANG_KEY.test(lk)) { dropped = true; continue; }
    if (!okObj(lv) || !okObj(lv.days)) { dropped = true; continue; }
    const days = {};
    for (const k of Object.keys(lv.days).slice(0, MAX_DAYS)) {
      const n = Number(k);
      const e = isInt(n) && String(n) === k ? validEntry(lv.days[k]) : null;
      if (e) days[n] = e; else dropped = true;
    }
    s.langs[lk] = { days };
  }
  if (!s.langs[lang]) s.langs[lang] = { days: {} };
  s.seenStrip = o.seenStrip === true;
  const p = okObj(o.prefs) ? o.prefs : {};
  s.prefs.motion = p.motion === 'full' || p.motion === 'calm' ? p.motion : 'auto';
  s.prefs.sound = p.sound === 'on' ? 'on' : 'off';
  return { state: s, corrupt: dropped };
}

export function createStore(getStorage = () => globalThis.localStorage, lang = LANG) {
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
