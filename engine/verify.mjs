// Verify the shipped data/scenarios.json: validation, solver and second solver agree with the shipped fields, exclusivity holds.
// Usage: node engine/verify.mjs   (exit 0 on success)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BARS } from './bars.mjs';
import { validateRecord } from './scenario.mjs';
import { exclusivityViolations } from './signatures.mjs';
import { solve } from './solve.mjs';
import { solve2 } from './solve2.mjs';

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'scenarios.json');
const recs = JSON.parse(readFileSync(file, 'utf8'));
let bad = 0;
for (const sc of recs) {
  const a = solve(sc);
  const b = solve2(sc);
  const probs = [...validateRecord(sc), ...exclusivityViolations(sc)];
  if (a.best !== sc.best) probs.push('solver best differs');
  if (b.best !== sc.best) probs.push('second solver best differs');
  if (a.margin < BARS.marginMin) probs.push('margin ' + a.margin);
  for (const k of ['ship', 'wait', 'kill']) {
    if (a.points[k] !== sc.points[k]) probs.push('points ' + k);
    if (Math.abs(b.points[k] - sc.points[k]) > BARS.b1.callPointsTol) probs.push('second solver points ' + k);
  }
  console.log(`day ${sc.day} ${sc.archetype} best ${sc.best} margin ${a.margin.toFixed(2)} ${probs.length ? 'FAIL ' + probs.join('; ') : 'ok'}`);
  bad += probs.length;
}
console.log(`verified ${recs.length} scenarios, problems ${bad}`);
process.exit(bad ? 1 : 0);
