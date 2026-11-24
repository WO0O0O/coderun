// Trap signatures read off the DISPLAYED record (PRD 13 GATE G-g, trap exclusivity; Droideka M1 finding 2).
// A scenario shows a trap's signature if and only if the trap is in its label. The generator rejects any scenario where the
// signature set differs from `traps`, and verify.mjs and the tests re-check every shipped record.
import { BARS } from './bars.mjs';
import { twoProp, splitP } from './stats.mjs';

// daily[i] = [cumulative lift percent, 95 percent half-width, two-sided p] for day i + 1.
export function signatures(sc) {
  const [A, B] = sc.arms;
  const r = twoProp(A.n, A.conv, B.n, B.conv);
  const D = sc.daysRun;
  const P = sc.plannedDays;
  const lastP = sc.daily[sc.daily.length - 1][2];
  const anyInterimSig = sc.daily.some((d) => d[2] < BARS.peekP);
  const seEnd = r.se * Math.sqrt(D / P); // planned-end standard error if the daily rate continues to the planned end
  const powered = D < P && Math.abs(r.lift) / seEnd >= BARS.poweredZ;
  return {
    srm: splitP(A.n, B.n).p < BARS.srmP,
    peeking: D < P && lastP < BARS.peekP && powered,
    under: D < P && !anyInterimSig,
    novelty: r.p < BARS.peekP && r.lift > 0 && sc.last7.lift < r.lift * BARS.noveltyFrac,
  };
}

export function signatureSet(sc) {
  const s = signatures(sc);
  return Object.keys(s).filter((k) => s[k]).sort();
}

// Rows where the displayed p (pooled test) and the displayed interval (unpooled) disagree about "significant at 0.05".
// Empty means they agree on the readout and on every daily row (Droideka M2 finding 6; GATE G-j).
export function agreementIssues(sc) {
  const out = [];
  const ro = sc.readout;
  if ((ro.p < BARS.peekP) !== (ro.lo > 0 || ro.hi < 0)) out.push('readout');
  sc.daily.forEach((d, i) => { if ((d[2] < BARS.peekP) !== (Math.abs(d[0]) > d[1])) out.push('day ' + (i + 1)); });
  return out;
}

// True when a Peeking-shaped record shows p below 0.05 at its look but fails only the powered clause (for the gate report).
export function peekNotPowered(sc) {
  const [A, B] = sc.arms;
  const r = twoProp(A.n, A.conv, B.n, B.conv);
  const D = sc.daysRun;
  const P = sc.plannedDays;
  return D < P && sc.daily[sc.daily.length - 1][2] < BARS.peekP && !(Math.abs(r.lift) / (r.se * Math.sqrt(D / P)) >= BARS.poweredZ);
}

// Violations of trap exclusivity for one record; empty array means the record is exclusive.
export function exclusivityViolations(sc) {
  const sig = signatureSet(sc);
  const want = [...sc.traps].sort();
  const out = [];
  if (sig.join() !== want.join()) out.push(`signature set [${sig}] differs from label [${want}]`);
  const [A, B] = sc.arms;
  const sp = splitP(A.n, B.n).p;
  const isSrm = sc.archetype === 'SRM';
  if (isSrm && !(sp < BARS.srmP)) out.push(`SRM scenario split p ${sp} is not below ${BARS.srmP}`);
  if (!isSrm && !(sp > BARS.srmOkP)) out.push(`non-SRM scenario split p ${sp} is not above ${BARS.srmOkP}`);
  if (sc.archetype === 'Underpowered' && sc.daily.some((d) => d[2] < BARS.peekP)) out.push('Underpowered scenario shows an interim p below 0.05');
  if (sc.archetype === 'Peeking') {
    if (!(sc.daily[sc.daily.length - 1][2] < BARS.peekP)) out.push('Peeking scenario does not show p below 0.05 at its look');
    if (!(sc.daysRun < sc.plannedDays)) out.push('Peeking scenario has no interim look (daysRun is not below plannedDays)');
  }
  return out;
}
