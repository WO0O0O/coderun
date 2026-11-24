import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, hashSeed } from '../engine/prng.mjs';
import { K, TRAPS, catchScore, allPicks, callPoints, totalScore } from '../engine/score.mjs';
import { generateOne, generatePool, scratchPool, bulkPool, shippedPool, orderIssues, BULK_MIX, toJson, shipJson, MIX } from '../engine/generate.mjs';
import { CONTEXT_VARIANTS, contextTemplates } from '../engine/contexts.mjs';
import { CONTEXTS } from '../engine/scenario.mjs';
import { signatureSet, exclusivityViolations, agreementIssues } from '../engine/signatures.mjs';
import { validateRecord } from '../engine/scenario.mjs';
import { shareLine } from '../engine/share.mjs';
import { feelTableText } from '../engine/solve.mjs';
import { erfc, pTwoSided, splitP, twoProp } from '../engine/stats.mjs';
import { BARS } from '../engine/bars.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

test('PRNG is deterministic and seeds differ', () => {
  const a = makeRng(42), b = makeRng(42), c = makeRng(43);
  const sa = Array.from({ length: 50 }, () => a.next());
  assert.deepEqual(sa, Array.from({ length: 50 }, () => b.next()));
  assert.notDeepEqual(sa, Array.from({ length: 50 }, () => c.next()));
  assert.ok(sa.every((x) => x >= 0 && x < 1));
  assert.notEqual(hashSeed(1, 2, 3), hashSeed(1, 2, 4));
});

test('normal sampler has mean near 0 and sd near 1', () => {
  const r = makeRng(7);
  const xs = Array.from({ length: 20000 }, () => r.normal());
  const m = xs.reduce((a, x) => a + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
  assert.ok(Math.abs(m) < 0.03 && Math.abs(sd - 1) < 0.03, `m ${m} sd ${sd}`);
});

test('statistics match published worked examples (B2)', () => {
  // Pearson A/B calculator, Example 1: 400/10000 vs 520/10000: z about 4.05, p about 5.1e-5, 95% CI of the difference 0.62 to 1.78 pp.
  const r = twoProp(10000, 400, 10000, 520);
  assert.ok(Math.abs(r.z - 4.05) < 0.01 && r.p > 4.8e-5 && r.p < 5.4e-5, `z ${r.z} p ${r.p}`);
  // The interval goes through the shipped function: twoProp().hw is a RELATIVE half-width in percent of the control rate,
  // so the absolute half-width in percentage points is hw x rA. (Droideka M2 finding 3: the old check used a local se.)
  const diffPp = 100 * (r.rB - r.rA);
  const hwPp = r.hw * r.rA;
  assert.ok(Math.abs(diffPp - hwPp - 0.62) < 0.01 && Math.abs(diffPp + hwPp - 1.78) < 0.01, `interval ${diffPp - hwPp} to ${diffPp + hwPp}`);
  // CASRAI two-proportion guide: 45/200 vs 30/200 gives z 1.9215 and two-sided p 0.0547 (pooled test).
  const q = twoProp(200, 30, 200, 45);
  assert.ok(Math.abs(q.z - 1.9215) < 0.001 && Math.abs(q.p - 0.0547) < 0.0005, `z ${q.z} p ${q.p}`);
  // Wikipedia SRM article: 600 vs 400 from 1000 users, expected 50/50: p 2.54e-10 (chi2 = 40).
  const sp = splitP(600, 400);
  assert.equal(sp.chi2, 40);
  assert.ok(sp.p > 2.4e-10 && sp.p < 2.7e-10, `p ${sp.p}`);
  assert.ok(Math.abs(erfc(0.5) - 0.4795) < 1e-4 && Math.abs(pTwoSided(1.96) - 0.05) < 1e-4);
});

test('catchScore: every pick set against every truth set (G-e) and invalid sets', () => {
  const truths = [[], ...allPicks().filter((p) => p[0] !== 'clean')];
  assert.equal(truths.length, 11);
  for (const t of truths) {
    const exact = t.length ? t : ['clean'];
    for (const p of allPicks()) {
      const v = catchScore(t, p);
      assert.ok(v >= 0 && v <= 30);
      const isExact = [...p].sort().join() === [...exact].sort().join();
      if (isExact) assert.equal(v, 30);
      else assert.ok(v < 30);
      if (p.length === 2 && !isExact) assert.ok(v <= 15);
    }
  }
  assert.equal(catchScore(['peeking'], ['peeking', 'under']), 15);
  assert.equal(catchScore(['peeking', 'under'], ['peeking']), 15);
  assert.equal(catchScore([], ['srm']), 0);
  assert.equal(catchScore(['srm'], ['clean']), 0);
  assert.throws(() => catchScore([], []));
  assert.throws(() => catchScore([], ['clean', 'srm']));
  assert.throws(() => catchScore([], ['srm', 'srm']));
  assert.throws(() => catchScore([], ['peeking', 'under', 'srm']));
  assert.throws(() => catchScore([], ['bogus']));
});

test('callPoints and totalScore edge cases', () => {
  assert.deepEqual(callPoints([5, 0, 4]), [70, 0, Math.round(35 * (4 / 5) ** 2)]);
  const t = totalScore({ ship: 70, kill: 0, wait: 25 }, 'ship', ['srm'], ['srm']);
  assert.deepEqual(t, { call: 70, catch: 30, total: 100 });
  assert.equal(totalScore({ ship: 70, kill: 0, wait: 25 }, 'kill', [], ['srm']).total, 0);
  assert.throws(() => totalScore({ ship: 70, kill: 0, wait: 25 }, 'maybe', [], ['clean']));
});

test('feel-table pin: printed worked table equals the values pinned here (the comparison with spec/feel-table.md is tools/check-feel-table.mjs in the project folder)', () => {
  const text = feelTableText();
  const rows = text.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Case'));
  assert.equal(rows.length, 8);
  const expect = { 'Clean win': '70 | 0 | 25', 'Clean flat': '0 | 70 | 1', 'Clean loss': '0 | 70 | 30', Peeked: '0 | 10 | 70', Underpowered: '0 | 0 | 70', SRM: '0 | 23 | 70', Novelty: '0 | 70 | 11', 'Close call win': '70 | 0 | 18' };
  for (const r of rows) {
    const name = r.split(' | ')[0].slice(2);
    assert.ok(r.endsWith(expect[name] + ' |'), `${name}: ${r}`);
  }
  assert.ok(text.includes('always WAIT: call-point mean 37 of 70'));
});

test('each trap signature appears only in its own archetype (G-g), generator output', () => {
  const want = { Clean: [], Peeking: ['peeking'], Underpowered: ['under'], SRM: ['srm'], Novelty: ['novelty'] };
  const pool = scratchPool();
  for (const sc of pool.slice(0, 600)) {
    assert.deepEqual(signatureSet(sc), want[sc.archetype], `${sc.archetype} seed ${sc.seed}`);
    assert.deepEqual(exclusivityViolations(sc), []);
  }
  for (const a of Object.keys(want)) assert.ok(pool.some((sc) => sc.archetype === a));
});

test('exclusivity rejects hand-made violations', () => {
  const sc = structuredClone(scratchPool().find((s) => s.archetype === 'Underpowered'));
  sc.daily[sc.daily.length - 1][2] = 0.01; // an interim p below 0.05 on an Underpowered scenario
  assert.ok(exclusivityViolations(sc).length > 0);
  const pk = structuredClone(scratchPool().find((s) => s.archetype === 'Peeking'));
  pk.daily[pk.daily.length - 1][2] = 0.2; // no p below 0.05 at the look
  assert.ok(exclusivityViolations(pk).length > 0);
  const pk2 = structuredClone(scratchPool().find((s) => s.archetype === 'Peeking'));
  pk2.arms[1].conv = pk2.arms[0].conv; // lift gone: not powered, not significant
  assert.ok(exclusivityViolations(pk2).length > 0);
  const cl = structuredClone(scratchPool().find((s) => s.archetype === 'Clean'));
  cl.arms[1].n = Math.round(cl.arms[0].n * 1.2); // split mismatch signature on a clean scenario
  assert.ok(exclusivityViolations(cl).length > 0);
});

test('generator: deterministic per seed, rejects nothing invalid, margin and mix rules hold', () => {
  const a = generateOne('Peeking', 'wait', 99).sc;
  const b = generateOne('Peeking', 'wait', 99).sc;
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.notEqual(JSON.stringify(a), JSON.stringify(generateOne('Peeking', 'wait', 100).sc));
  for (const [arch, target] of MIX) {
    const { sc } = generateOne(arch, target, hashSeed(5, arch.length, target.length));
    assert.equal(sc.best, target);
    assert.equal(sc.points[target], K.callBest);
    assert.deepEqual(validateRecord(sc), []);
  }
  const sc = structuredClone(a);
  sc.points.ship = 999;
  assert.ok(validateRecord(sc).length > 0);
  const sc2 = structuredClone(a);
  sc2.traps = ['a', 'b', 'c'];
  assert.ok(validateRecord(sc2).length > 0);
});

test('scratch pool twice gives identical bytes', () => {
  const p1 = toJson(scratchPool().slice(0, 300));
  assert.equal(p1, toJson(generatePool({ cycles: 15 }).slice(0, 300)));
});

test('shipped data: the 37 measured bulk records, day -6 to 30 once each, file equals regenerated bytes, order rules, distinct contexts (M4)', () => {
  const file = readFileSync(join(here, '..', 'data', 'scenarios.json'), 'utf8');
  assert.equal(file, shipJson(shippedPool()));
  const recs = JSON.parse(file);
  assert.equal(recs.length, 37);
  assert.deepEqual(recs.map((r) => r.day), Array.from({ length: 37 }, (_, i) => i - 6));
  for (const r of recs) { assert.ok(!('seed' in r) && !('genVersion' in r), 'seed and genVersion are not shipped'); assert.deepEqual(validateRecord(r), []); }
  for (const [arch, target, w] of BULK_MIX) assert.equal(recs.filter((r) => r.archetype === arch && r.best === target).length, w, arch + '/' + target);
  assert.deepEqual(orderIssues(recs), []);
  const d0 = recs.find((r) => r.day === 0);
  assert.equal(d0.archetype, 'Peeking');
  assert.equal(d0.best, 'wait');
  assert.equal(new Set(recs.map((r) => r.context)).size, 37, 'no context text twice');
  const tpl = new Set(contextTemplates().map((t) => t.text));
  assert.ok(tpl.size >= 40, 'at least 40 templates: ' + tpl.size);
  for (const r of recs) assert.ok(tpl.has(r.context), r.context);
  // identical to the measured bulk pool except day and wording: the set-level GATE numbers cannot have moved
  const strip = ({ day, context, seed, genVersion, ...rest }) => JSON.stringify(rest);
  assert.deepEqual(recs.map(strip).sort(), bulkPool().map(strip).sort());
});

test('order rules reject hand-made violations (M4)', () => {
  const recs = JSON.parse(readFileSync(join(here, '..', 'data', 'scenarios.json'), 'utf8'));
  const same = structuredClone(recs);
  same[1].archetype = same[0].archetype;
  assert.ok(orderIssues(same).length > 0, 'adjacent archetype');
  const three = structuredClone(recs);
  for (const i of [3, 4, 5]) three[i].best = 'ship';
  three[3].archetype = 'Clean'; three[4].archetype = 'SRM'; three[5].archetype = 'Novelty';
  assert.ok(orderIssues(three).some((m) => /best call/.test(m)), 'three equal best calls');
  const d0 = structuredClone(recs);
  d0.find((r) => r.day === 0).best = 'ship';
  assert.ok(orderIssues(d0).some((m) => /day 0/.test(m)), 'day 0 rule');
});

test('context templates: 12 simulation families keep their text, 5 wordings each, all distinct (M4)', () => {
  assert.deepEqual(Object.keys(CONTEXT_VARIANTS), CONTEXTS.map((c) => c.text));
  for (const [base, list] of Object.entries(CONTEXT_VARIANTS)) { assert.equal(list.length, 5, base); assert.equal(list[0], base); }
  const all = contextTemplates().map((t) => t.text);
  assert.equal(all.length, 60);
  assert.equal(new Set(all).size, 60);
});

test('share line: under 100 chars per line set, no verdict or trap word, tiles match points', () => {
  for (const [c, k] of [[70, 30], [70, 15], [0, 0], [35, 15], [25, 0]]) {
    const s = shareLine(12, c, k);
    assert.ok(s.length < BARS.shareLineMax, s.length + ': ' + s); // the whole 4-line text, URL included
    const body = s.split('\n').slice(0, 3).join('\n').replace(/^Ship or Wait/, ''); // title is the product name; the URL line is the product host
    assert.ok(!/ship|wait|kill|peeking|underpowered|srm|split|novelty|clean/i.test(body), s);
    assert.ok(/^https:\/\/[a-z0-9.]+$/.test(s.split('\n')[3]));
    assert.equal(s.split('\n').length, 4);
  }
  assert.equal(shareLine(12, 70, 15).split('\n')[1], '■■■■■  call');
  assert.equal(shareLine(12, 70, 15).split('\n')[2], '■□  catch');
  assert.ok(shareLine(1, 0, 0).startsWith('Ship or Wait #1  0/100'));
  assert.ok(shareLine(37, 70, 30).startsWith('Ship or Wait #37  100/100'));
});

test('plan length and look day overlap across archetypes (Droideka M2 finding 1)', () => {
  const pool = scratchPool();
  const by = (a) => pool.filter((sc) => sc.archetype === a);
  for (const a of ['Clean', 'Peeking', 'Underpowered', 'SRM', 'Novelty']) {
    assert.deepEqual([...new Set(by(a).map((sc) => sc.plannedDays))].sort((x, y) => x - y), [14, 21, 28], a);
  }
  for (const a of ['Clean', 'SRM', 'Novelty']) assert.ok(by(a).every((sc) => sc.daysRun === sc.plannedDays), a);
  const looks = (a) => new Set(by(a).map((sc) => sc.daysRun));
  const overlap = [...looks('Peeking')].filter((d) => looks('Underpowered').has(d));
  assert.ok(overlap.length >= 5, 'look days shared by Peeking and Underpowered: ' + overlap.length);
  assert.ok(by('Peeking').every((sc) => sc.daysRun < sc.plannedDays) && by('Underpowered').every((sc) => sc.daysRun < sc.plannedDays));
});

test('truth is drawn from the stated prior: some early-significant Peeking scenarios have a true lift of exactly 0 (Droideka M2 finding 2)', () => {
  const pk = scratchPool().filter((sc) => sc.archetype === 'Peeking');
  const nul = pk.filter((sc) => sc.hindsight.trueLift === 0).length / pk.length;
  assert.ok(nul > 0.1 && nul < 0.7, 'null share among Peeking ' + nul);
  const srm = scratchPool().filter((sc) => sc.archetype === 'SRM');
  assert.ok(srm.some((sc) => sc.hindsight.trueLift !== 0), 'SRM truth is not always 0');
});

test('displayed p and displayed interval agree on every readout and daily row (Droideka M2 finding 6)', () => {
  for (const sc of scratchPool().slice(0, 400)) {
    assert.deepEqual(agreementIssues(sc), [], `seed ${sc.seed}`);
    assert.equal(sc.readout.p < 0.05, sc.readout.lo > 0 || sc.readout.hi < 0, `readout seed ${sc.seed}`);
  }
  const bad = structuredClone(scratchPool()[0]);
  bad.readout.p = bad.readout.p < 0.05 ? 0.2 : 0.01; // flipped p must be caught
  assert.ok(agreementIssues(bad).length > 0);
});

test('reason line 3 names the verdict that the record holds (Droideka M2 finding 5)', () => {
  for (const sc of scratchPool().slice(0, 400)) assert.ok(sc.reason[2].includes(sc.best.toUpperCase()), `${sc.archetype}/${sc.best}: ${sc.reason[2]}`);
});

test('bulk shape: 37 scenarios (day -6 to 30) drawn to BULK_MIX, deterministic', () => {
  assert.equal(BULK_MIX.reduce((a, m) => a + m[2], 0), BARS.bulkSize);
  const b = bulkPool();
  assert.equal(b.length, 37);
  assert.equal(toJson(b), toJson(bulkPool()));
  for (const [arch, target, w] of BULK_MIX) assert.equal(b.filter((sc) => sc.archetype === arch && sc.best === target).length, w);
});
