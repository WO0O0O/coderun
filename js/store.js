// Guest progress in localStorage (PRD 9): key sow.v1, validated field by field on load, a bad record is dropped, never repaired.
// Every storage call is in try/catch. If storage is blocked or full the game keeps working from memory and says so.
import { TRAPS } from '../engine/score.mjs';

export const KEY = 'sow.v1';
const MAX_DAYS = 400;
const CALLS = ['ship', 'wait', 'kill'];
const isInt = Number.isInteger;

function validEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const picks = e.picks;
  const okPicks = Array.isArray(picks) && picks.length >= 1 && picks.length <= 2 && new Set(picks).size === picks.length &&
    picks.every((p) => p === 'clean' || TRAPS.includes(p)) && !(picks.includes('clean') && picks.length > 1);
  if (!CALLS.includes(e.verdict) || !okPicks) return null;
  if (!isInt(e.callPts) || e.callPts < 0 || e.callPts > 70) return null;
  if (!(Number.isFinite(e.catchPts) && e.catchPts >= 0 && e.catchPts <= 30)) return null;
  if (!(Number.isFinite(e.score) && e.score === e.callPts + e.catchPts)) return null;
  if (!isInt(e.puzzle) || e.puzzle < 0 || e.puzzle > 1000) return null;
  return { verdict: e.verdict, score: e.score, callPts: e.callPts, catchPts: e.catchPts, picks: picks.slice(), puzzle: e.puzzle, arch: e.arch === true, ts: Number.isFinite(e.ts) ? e.ts : 0 };
}

export function parseState(raw) {
  const fresh = () => ({ v: 1, days: {}, seenStrip: false, prefs: { motion: 'auto', sound: 'off' } });
  if (raw === null || raw === undefined) return { state: fresh(), corrupt: false };
  let o;
  try { o = JSON.parse(raw); } catch (e) { return { state: fresh(), corrupt: true }; }
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== 1 || !o.days || typeof o.days !== 'object' || Array.isArray(o.days)) return { state: fresh(), corrupt: true };
  const s = fresh();
  let dropped = false;
  const keys = Object.keys(o.days).slice(0, MAX_DAYS);
  for (const k of keys) {
    const n = Number(k);
    const e = isInt(n) && String(n) === k ? validEntry(o.days[k]) : null;
    if (e) s.days[n] = e; else dropped = true;
  }
  s.seenStrip = o.seenStrip === true;
  const p = o.prefs && typeof o.prefs === 'object' ? o.prefs : {};
  s.prefs.motion = p.motion === 'full' || p.motion === 'calm' ? p.motion : 'auto';
  s.prefs.sound = p.sound === 'on' ? 'on' : 'off';
  return { state: s, corrupt: dropped };
}

export function createStore(getStorage = () => globalThis.localStorage) {
  let ls = null;
  let persistent = true;
  let notice = null;
  let state;
  try {
    ls = getStorage();
    if (!ls) throw new Error('no storage');
    const raw = ls.getItem(KEY);
    const r = parseState(raw);
    state = r.state;
    if (r.corrupt) notice = 'corrupt';
  } catch (e) {
    persistent = false;
    ls = null;
    state = parseState(null).state;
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
    days: () => state.days,
    played: (n) => state.days[n] || null,
    recordPlay(n, entry) {
      const e = validEntry(entry);
      if (!e) return false;
      state.days[n] = e;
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
