// Pure game model: day numbers, puzzle choice, result view model, streak. No DOM, no storage, runs in Node and the browser.
// The scorer is engine/score.mjs itself (the page runs the same file the tests run).
import { attemptScore } from '../engine/score.mjs';
import { schemaSql } from '../engine/schema.mjs';

// LAUNCH_DAY: day 0 of the puzzle calendar, as YYYY-MM-DD in the player's local calendar. THE ONLY PLACE the launch date is written.
// PLACEHOLDER: there is no launch date yet; the game launches when it is finished. Set the real date at the end of the build.
export const LAUNCH_DAY = '2026-11-24';
export const LAUNCH_DAY_IS_PLACEHOLDER = true;
const [LY, LM, LD] = LAUNCH_DAY.split('-').map(Number);
export const LAUNCH = { y: LY, m: LM - 1, d: LD }; // m is a JS month index (0 to 11)
export const BACKLOG_DAYS = 6; // days -6 to -1 are published before launch so a new player has something in the archive (6 before, 30 after)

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

// The puzzle published for a day number, or null (before day -6, after the last day, or no data). No wrapping: a day is never repeated.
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
// Common fields for every record; a record flagged placeholder stops there. A real record also needs its tables, check and reveal.
const isStr = (x) => typeof x === 'string' && x.length > 0;
const isResult = (r) => !!r && Array.isArray(r.columns) && r.columns.length > 0 && Array.isArray(r.rows) && r.rows.every((row) => Array.isArray(row) && row.length === r.columns.length);
export function validPuzzle(p) {
  try {
    const common = !!p && Number.isInteger(p.day) && isStr(p.id) && isStr(p.lang) && (p.kind === 'write' || p.kind === 'read') &&
      Number.isInteger(p.level) && p.level >= 1 && p.level <= 7 && typeof p.title === 'string' && isStr(p.question);
    if (!common) return false;
    if (p.placeholder === true) return true;
    schemaSql(p.tables); // throws on a bad table, column, type or row
    if (!p.tables.length || !p.check || !p.reveal || !isStr(p.reveal.idea) || !isStr(p.hint)) return false;
    if (p.kind === 'write') {
      return p.check.kind === 'resultset' && isResult(p.check.expected) && isStr(p.reference) && Array.isArray(p.check.needAlias || []);
    }
    return isStr(p.query) && p.check.kind === 'answer' && p.check.type === 'number' && typeof p.check.answer === 'number' && Number.isFinite(p.check.answer) && isResult(p.check.result);
  } catch (e) {
    return false;
  }
}

// Language label shown on cards and in the share line. The brand names no language; the label does.
const LANGS = { sql: { label: 'SQL', name: 'SQL' }, py: { label: 'PY', name: 'Python' } };
export const langLabel = (lang) => (LANGS[lang] ? LANGS[lang].label : String(lang).toUpperCase());
export const langName = (lang) => (LANGS[lang] ? LANGS[lang].name : String(lang).toUpperCase());

export const nowMs = () => (typeof globalThis.__rowheistNow === 'number' ? globalThis.__rowheistNow : Date.now());

// Everything the result screen shows, from the player's stored play. Scores come from the engine.
export function buildResult(play) {
  return { score: attemptScore(play.attempts, play.solved, play.hint), attempts: play.attempts, solved: play.solved, hint: play.hint, tries: play.tries.slice() };
}

// Streak from the stored days: consecutive day numbers played on their own day, not archive plays.
// Current streak counts back from today if today is played, else from yesterday (a streak is alive until midnight).
export function streakInfo(days, today) {
  const own = (n) => days[n] && !days[n].arch && days[n].solved !== false; // a day that was played but not solved does not extend the streak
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
