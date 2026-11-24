// Pure game model: day numbers, puzzle choice, result view model, streak. No DOM, no storage, runs in Node and the browser.
// The scorer is engine/score.mjs itself (PRD 6.1: the page runs the same file the tests run).
import { totalScore } from '../engine/score.mjs';

// LAUNCH_DAY: day 0 of the puzzle calendar, as YYYY-MM-DD in the player's local calendar. THE ONLY PLACE the launch date is written.
// PLACEHOLDER value: the real launch date is not chosen yet. Set it here, nowhere else (test/launch.test.mjs and test/deploy.test.mjs check this).
export const LAUNCH_DAY = '2026-11-22';
const [LY, LM, LD] = LAUNCH_DAY.split('-').map(Number);
export const LAUNCH = { y: LY, m: LM - 1, d: LD }; // m is a JS month index (0 to 11)
export const BACKLOG_DAYS = 6; // days -6 to -1 are published before launch so a new player has something in the archive (6 days before, 30 after)

export const CALL_ORDER = ['ship', 'wait', 'kill'];
export const CALL_INFO = {
  ship: { label: 'SHIP', icon: 'i-rocket', notch: 'n-ship' },
  wait: { label: 'WAIT', icon: 'i-watch', notch: 'n-wait' },
  kill: { label: 'KILL', icon: 'i-plug', notch: 'n-kill' },
};
export const TRAP_ORDER = ['peeking', 'under', 'srm', 'novelty', 'clean'];
export const TRAP_INFO = {
  peeking: { label: 'Peeking', icon: 'i-lens' },
  under: { label: 'Underpowered', icon: 'i-batt' },
  srm: { label: 'Split mismatch', icon: 'i-bal' },
  novelty: { label: 'Novelty', icon: 'i-flare' },
  clean: { label: 'Nothing, it is clean', icon: 'i-seal' },
};

const MS_DAY = 86400000;
const utcDay = (y, m, d) => Math.floor(Date.UTC(y, m, d) / MS_DAY);
// Day number for a Date (local calendar fields, so a player's local midnight rolls the day).
export function dayNumberOf(date) {
  return utcDay(date.getFullYear(), date.getMonth(), date.getDate()) - utcDay(LAUNCH.y, LAUNCH.m, LAUNCH.d);
}
// Date (local noon, DST-safe) of a day number.
export function dateOfDay(n) {
  return new Date(LAUNCH.y, LAUNCH.m, LAUNCH.d + n, 12, 0, 0);
}
// Shown to the player: day -6 is puzzle #1, launch day 0 is #7, day 30 is #37 (one number per published day, offset by the backlog).
export const puzzleNumber = (n) => n + BACKLOG_DAYS + 1;

// The scenario published for a day number, or null (before day -6, after the last day, or no data). No wrapping: a day is never repeated.
export function scenarioFor(scenarios, n) {
  if (!Array.isArray(scenarios)) return null;
  return scenarios.find((sc) => sc.day === n) || null;
}
export const lastDayOf = (scenarios) => (Array.isArray(scenarios) && scenarios.length ? Math.max(...scenarios.map((sc) => sc.day)) : -BACKLOG_DAYS - 1);
// The archive: every published day from the first backlog day to today, capped at the last published day.
export function archiveDays(today, lastDay) {
  const out = [];
  for (let n = -BACKLOG_DAYS; n <= Math.min(today, lastDay); n++) out.push(n);
  return out;
}
// The streak calendar: the last 7 days up to today, starting no earlier than the first backlog day.
export function calendarDays(today) {
  const out = [];
  for (let n = Math.max(-BACKLOG_DAYS, today - 6); n <= today; n++) out.push(n);
  return out;
}
// Label of a streak calendar cell. An unplayed backlog day is "open" (the archive's word: it can only be played from the archive and never
// counts for the streak), not "missed". ("backlog" was the first wording; it did not fit a 76 px phone cell, the layout audit caught it.)
export function calendarState(n, today, entry) {
  if (n === today) return entry ? 'today, played' : 'today';
  if (entry) return 'played';
  return n < 0 ? 'open' : 'missed';
}

// Field-by-field check of a scenario record before the page uses it (PRD 6). A bad record is dropped, never repaired.
// This is the display-side subset of engine/scenario.mjs validateRecord: that one also runs the solver, which stays offline.
export function validScenario(sc) {
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  const int = Number.isInteger;
  try {
    return !!sc && int(sc.day) && typeof sc.archetype === 'string' && typeof sc.context === 'string' && sc.context.length > 0 && typeof sc.metric === 'string' &&
      int(sc.valuePerPct) && int(sc.rolloutCost) && int(sc.extendCost) && int(sc.extendDays) && sc.winRate > 0 && sc.winRate < 1 &&
      Array.isArray(sc.arms) && sc.arms.length === 2 && sc.arms.every((a) => int(a.n) && int(a.conv) && a.conv >= 0 && a.conv <= a.n) &&
      int(sc.plannedDays) && int(sc.daysRun) && sc.daysRun >= 1 && sc.daysRun <= sc.plannedDays &&
      Array.isArray(sc.daily) && sc.daily.length === sc.daysRun && sc.daily.every((r) => Array.isArray(r) && r.length === 3 && r.every(num)) &&
      !!sc.last7 && num(sc.last7.lift) && !!sc.split && num(sc.split.a) && num(sc.split.b) && num(sc.split.chiP) &&
      !!sc.readout && ['rateA', 'rateB', 'lift', 'lo', 'hi', 'p'].every((k) => num(sc.readout[k])) &&
      CALL_ORDER.includes(sc.best) && !!sc.points && CALL_ORDER.every((k) => int(sc.points[k]) && sc.points[k] >= 0 && sc.points[k] <= 70) && sc.points[sc.best] === 70 &&
      Array.isArray(sc.reason) && sc.reason.length === 3 && sc.reason.every((t) => typeof t === 'string') &&
      Array.isArray(sc.traps) && sc.traps.length <= 2 && sc.traps.every((t) => TRAP_ORDER.includes(t) && t !== 'clean') && !!sc.hindsight && num(sc.hindsight.trueLift);
  } catch (e) {
    return false;
  }
}

export const nowMs = () => (typeof globalThis.__sowNow === 'number' ? globalThis.__sowNow : Date.now());

export const fmtMoney = (u) => {
  if (u >= 1000000) return '$' + +(u / 1000000).toFixed(2) + 'M';
  if (u >= 1000) return '$' + +(u / 1000).toFixed(u % 1000 === 0 ? 0 : 1) + 'k';
  return '$' + u;
};
export const fmtSigned = (x) => (x > 0 ? '+' : x < 0 ? '-' : '') + +Math.abs(x).toFixed(2) + '%';
export const fmtP = (p) => (p < 0.0001 ? '<0.0001' : p >= 0.1 ? p.toFixed(2) : p >= 0.001 ? p.toFixed(3) : p.toFixed(4));
export const fmtInt = (x) => Math.round(x).toLocaleString('en-US');

export function callCosts(sc) {
  return {
    ship: 'Rollout ' + fmtMoney(sc.rolloutCost),
    wait: sc.extendDays + ' more days, ' + fmtMoney(sc.extendCost),
    kill: 'Walk away, $0',
  };
}

// Everything the result screen shows, from the scenario and the player's choices. Scores come from the engine.
export function buildResult(sc, call, picks) {
  const t = totalScore(sc.points, call, sc.traps, picks);
  const truth = sc.traps;
  const tags = [];
  for (const k of picks) {
    if (k === 'clean') tags.push({ id: 'clean', state: truth.length === 0 ? 'right' : 'wrong' });
    else tags.push({ id: k, state: truth.includes(k) ? 'right' : 'absent' });
  }
  for (const k of truth) if (!picks.includes(k)) tags.push({ id: k, state: 'missed' });
  const callRank = CALL_ORDER.map((k) => ({ id: k, pts: sc.points[k], mine: k === call, best: k === sc.best })).sort((a, b) => b.pts - a.pts);
  return {
    callPts: t.call,
    catchPts: t.catch,
    total: t.total,
    call,
    best: sc.best,
    picks: picks.slice(),
    truth: truth.slice(),
    tags,
    callRank,
    reasons: sc.reason.slice(),
    trueLift: sc.hindsight.trueLift,
    caughtAll: truth.every((k) => picks.includes(k)) && (truth.length > 0 || picks[0] === 'clean'),
  };
}

// Streak from the stored days (PRD 9): consecutive day numbers played on their own day, not archive plays.
// Current streak counts back from today if today is played, else from yesterday (a streak is alive until midnight).
export function streakInfo(days, today) {
  const own = (n) => days[n] && !days[n].arch;
  let cur = 0;
  let n = own(today) ? today : today - 1;
  while (own(n)) { cur++; n--; }
  const ords = Object.keys(days).map(Number).filter((k) => own(k)).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of ords) { run = prev !== null && k === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return { current: cur, best: Math.max(best, cur) };
}
