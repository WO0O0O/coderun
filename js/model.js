// Pure game model: day numbers, puzzle choice, result view model, streak. No DOM, no storage, runs in Node and the browser.
// The scorer is engine/score.mjs itself (the page runs the same file the tests run).
import { schemaSql } from '../engine/schema.mjs';

// LAUNCH_DAY: day 0 of the puzzle calendar, as YYYY-MM-DD in the player's local calendar. THE ONLY PLACE the launch date is written.
// Set 2026-11-26 (launch as soon as the game is finished): day 0 is that day, days -2 and -1 are the archive back days, the pool ends on day 15 (2026-12-11; S17 two cases a day from day 5, the backlog spread over days 10 to 15).
export const LAUNCH_DAY = '2026-11-26';
export const LAUNCH_DAY_IS_PLACEHOLDER = false;
const [LY, LM, LD] = LAUNCH_DAY.split('-').map(Number);
export const LAUNCH = { y: LY, m: LM - 1, d: LD }; // m is a JS month index (0 to 11)
export const BACKLOG_DAYS = 2; // days -2 and -1 are published before launch so a new player has something in the archive (S9, S17: 18 days in all, days -2 to 15; 5-case days -2 to 4, 2-case days 5 to 15)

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
// Shown to the player: day -2 is puzzle #1, launch day 0 is #3, day 15 is #18 (one number per published day, offset by the backlog).
export const puzzleNumber = (n) => n + BACKLOG_DAYS + 1;

// The puzzle published for a day number, or null (before day -2, after the last day, or no data). No wrapping: a day is never repeated.
export function puzzleFor(pool, n) {
  if (!Array.isArray(pool)) return null;
  return pool.find((p) => p.day === n) || null;
}
export const lastDayOf = (pool) => (Array.isArray(pool) && pool.length ? Math.max(...pool.map((p) => p.day)) : -BACKLOG_DAYS - 1);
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

// Field-by-field check of a puzzle record before the page uses it. A bad record is dropped, never repaired.
// Case record: one question of a run. A day record holds its own number of them (a DAY_SIZES count), easy to hard.
// The case counts a day record may have: 5 (days -2 to 4, played before the cut-over) and 2 (from day 5, S17). A truncated or padded record (3, 4, 6) is refused.
export const DAY_SIZES = [2, 5];
const isStr = (x) => typeof x === 'string' && x.length > 0;
const isResult = (r) => !!r && Array.isArray(r.columns) && r.columns.length > 0 && Array.isArray(r.rows) && r.rows.every((row) => Array.isArray(row) && row.length === r.columns.length);
export function validCase(c) {
  try {
    if (!c || !isStr(c.id) || (c.kind !== 'write' && c.kind !== 'read') || !Number.isInteger(c.level) || c.level < 1 || c.level > 7 || !isStr(c.title) || !isStr(c.question)) return false;
    schemaSql(c.tables); // throws on a bad table, column, type or row
    if (!c.tables.length || !c.check || !c.reveal || !isStr(c.reveal.idea)) return false;
    if (c.kind === 'write') return c.check.kind === 'resultset' && isResult(c.check.expected) && isStr(c.reference) && Array.isArray(c.check.needAlias || []);
    return isStr(c.query) && c.check.kind === 'answer' && c.check.type === 'number' && typeof c.check.answer === 'number' && Number.isFinite(c.check.answer) && isResult(c.check.result);
  } catch (e) {
    return false;
  }
}

// Day record. A placeholder day has no cases. A real day has a DAY_SIZES number of valid cases (its run size is that count) with levels that never fall and end higher than they start.
export function validDay(d) {
  try {
    if (!d || !Number.isInteger(d.day) || !isStr(d.id) || !isStr(d.lang)) return false;
    if (d.placeholder === true) return !('cases' in d);
    if (d.placeholder !== undefined) return false;
    if (!Array.isArray(d.cases) || !DAY_SIZES.includes(d.cases.length) || !d.cases.every(validCase)) return false;
    const lv = d.cases.map((c) => c.level);
    return lv.every((x, i) => i === 0 || x >= lv[i - 1]) && lv[lv.length - 1] > lv[0];
  } catch (e) {
    return false;
  }
}

// Language label shown on cards and in the share line. The brand names no language; the label does.
const LANGS = { sql: { label: 'SQL', name: 'SQL' }, py: { label: 'PY', name: 'Python' } };
export const langLabel = (lang) => (LANGS[lang] ? LANGS[lang].label : String(lang).toUpperCase());
export const langName = (lang) => (LANGS[lang] ? LANGS[lang].name : String(lang).toUpperCase());

// Briefing screen. Distinct tables across the day's cases (0 for a placeholder day).
export function tablesIn(day) {
  if (!day || !Array.isArray(day.cases)) return 0;
  return new Set(day.cases.flatMap((c) => (c.tables || []).map((t) => t.name))).size;
}
// One short flavour line for the targets panel: the day's own line when its record carries a sane one, else a generic line that rotates by day.
// Language-neutral, no answers.
const FLAVOUR = [
  'The vault opens at midnight. Take only the rows you need.',
  'Quiet building, loud data. Two jobs, no witnesses.',
  'Nobody counts the rows until they are gone.',
  'Read the room, then read the table. Then move.',
  'The crew is in. The tables are left unlocked.',
  'A clean job leaves no stray rows behind.',
  'Tonight the ledger talks. Make it say what you need.',
  'Two doors. One of them is a trap.',
];
export function flavourFor(day, dayN) {
  if (day && isStr(day.flavour) && day.flavour.length >= 20 && day.flavour.length <= 90) return day.flavour;
  return FLAVOUR[((Math.trunc(dayN) % FLAVOUR.length) + FLAVOUR.length) % FLAVOUR.length];
}

export const nowMs = () => (typeof globalThis.__quipuNow === 'number' ? globalThis.__quipuNow : Date.now());

// Everything the result screen shows, from the player's stored day entry.
export function buildResult(entry) {
  return { score: entry.score, total: entry.results.length, results: entry.results.slice() };
}

// Stored days whose result count matches the day's case count (sizeOf(n) is null while the size is unknown). A tampered or stale entry is skipped, never deleted.
export function validDays(days, sizeOf) {
  const out = {};
  for (const k of Object.keys(days || {})) { const z = sizeOf(Number(k)); const e = days[k]; if (e && Array.isArray(e.results) && (z === null || z === e.results.length)) out[k] = e; }
  return out;
}

// Streak from the stored days: consecutive day numbers played on their own day, not archive plays.
// Current streak counts back from today if today is played, else from yesterday (a streak is alive until midnight).
export function streakInfo(days, today) {
  const own = (n) => days[n] && !days[n].arch; // a day counts when its run was played, whatever the score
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
