// Dev helper: calendar dates derived from LAUNCH_DAY (js/model.js), so no dev script repeats the launch date.
import { LAUNCH_DAY } from '../js/model.js';

export const [LY, LM, LD] = LAUNCH_DAY.split('-').map(Number);
// "YYYY-MM-DD" of puzzle day n (day 0 = LAUNCH_DAY), in local calendar fields.
export function dayIso(n) {
  const t = new Date(LY, LM - 1, LD + n, 12);
  const p = (x) => String(x).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}
