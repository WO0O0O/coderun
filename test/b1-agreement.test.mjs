// B1 (PRD 13.1): the independent second solver must agree with the shipped solver on every scratch-pool scenario.
// The tolerance lives in engine/bars.mjs and was committed before this file ran against any generated pool.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BARS } from '../engine/bars.mjs';
import { scratchPool } from '../engine/generate.mjs';
import { solve } from '../engine/solve.mjs';
import { solve2 } from '../engine/solve2.mjs';

test('B1: second solver agrees on best call and on every call within the fixed tolerance', { timeout: 600000 }, () => {
  const pool = scratchPool();
  assert.ok(pool.length >= BARS.poolMin, `pool has ${pool.length}, need ${BARS.poolMin}`);
  let worst = 0;
  const bad = [];
  for (const sc of pool) {
    const a = solve(sc);
    const b = solve2(sc);
    for (const k of ['ship', 'wait', 'kill']) worst = Math.max(worst, Math.abs(a.points[k] - b.points[k]));
    if (a.best !== b.best || ['ship', 'wait', 'kill'].some((k) => Math.abs(a.points[k] - b.points[k]) > BARS.b1.callPointsTol)) bad.push(sc.seed);
    assert.equal(a.best, sc.best, `shipped best differs from solver, seed ${sc.seed}`);
  }
  console.log(`B1 agreement: ${pool.length} scenarios, disagreements ${bad.length}, worst call-points difference ${worst}`);
  assert.deepEqual(bad, [], 'second solver disagrees on seeds ' + bad.slice(0, 10).join(','));
});
