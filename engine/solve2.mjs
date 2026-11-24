// Second solver (B1). Written from engine/MODEL.md only, with its own statistics and a different numerical method:
// Simpson's rule over mean +/- 12 sd of the predictive (20,000 intervals) instead of a fixed trapezoid, own erf series.
// Imports nothing from the other engine files. Limit (D16): same author as solve.mjs, so a shared misreading of MODEL.md passes.
const TAU = 4;
const nrm = (x, v) => Math.exp((-x * x) / (2 * v)) / Math.sqrt(2 * Math.PI * v);

function erf(z) {
  if (z < 3) {
    let term = z;
    let sum = z;
    for (let k = 1; k < 80; k++) {
      term *= (-z * z) / k;
      sum += term / (2 * k + 1);
    }
    return (2 / Math.sqrt(Math.PI)) * sum;
  }
  let f = 0; // continued fraction for erfc
  for (let k = 60; k >= 1; k--) f = k / 2 / (z + f);
  return 1 - Math.exp(-z * z) / (Math.sqrt(Math.PI) * (z + f));
}
const pNorm2 = (z) => 1 - erf(Math.abs(z) / Math.SQRT2);

function post(x, s, w) {
  const a = w * nrm(x, s * s + TAU * TAU);
  const b = (1 - w) * nrm(x, s * s);
  const P = a / (a + b);
  const m = (x / (s * s)) / (1 / (TAU * TAU) + 1 / (s * s));
  return { P, m, mean: P * m, va: 1 / (1 / (TAU * TAU) + 1 / (s * s)) };
}

export function solve2(sc) {
  const [A, B] = sc.arms;
  const rA = A.conv / A.n;
  const rB = B.conv / B.n;
  const L = (100 * (rB - rA)) / rA;
  const S = (100 * Math.sqrt((rA * (1 - rA)) / A.n + (rB * (1 - rB)) / B.n)) / rA;
  const pool = (A.conv + B.conv) / (A.n + B.n);
  const pTest = pNorm2((rB - rA) / Math.sqrt(pool * (1 - pool) * (1 / A.n + 1 / B.n)));
  const chi2 = ((A.n - B.n) ** 2) / (A.n + B.n);
  const pSplit = 1 - erf(Math.sqrt(chi2 / 2));
  const c = sc.rolloutCost / sc.valuePerPct;
  const f = sc.extendCost / sc.valuePerPct;
  const weeks = sc.extendDays / 7;
  const w = sc.winRate;

  let x = L, s = S, win = sc.daysRun;
  let untrusted = false;
  if (pSplit < 0.001) untrusted = true;
  else if (pTest < 0.05 && L > 0 && sc.last7.lift < L / 3) {
    x = sc.last7.lift;
    s = sc.last7.se;
    win = Math.min(7, sc.daysRun);
  }
  const V = (s * s * win) / sc.extendDays;

  // current posterior (spike share P, slab mean m and variance va)
  const cur = untrusted ? { P: w, m: 0, va: TAU * TAU, mean: 0 } : post(x, s, w);
  const ship = cur.mean - c;

  // WAIT by Simpson over y, the extra-data estimate.
  const sd = Math.sqrt(Math.max(V, cur.va + V));
  const lo = -12 * sd + (untrusted ? 0 : cur.m);
  const hi = 12 * sd + (untrusted ? 0 : cur.m);
  const N = 20000;
  const h = (hi - lo) / N;
  let acc = 0;
  for (let i = 0; i <= N; i++) {
    const y = lo + i * h;
    const dens = (1 - cur.P) * nrm(y, V) + cur.P * nrm(y - cur.m, cur.va + V);
    let pm;
    if (untrusted) pm = post(y, Math.sqrt(V), w).mean;
    else {
      const prec = 1 / (s * s) + 1 / V;
      pm = post((x / (s * s) + y / V) / prec, Math.sqrt(1 / prec), w).mean;
    }
    const wgt = i === 0 || i === N ? 1 : i % 2 ? 4 : 2;
    acc += wgt * dens * Math.max(pm - c, 0);
  }
  const wait = (acc * h / 3) * (1 - weeks / 26) - f;

  const ev = { ship, kill: 0, wait };
  const ks = Object.keys(ev);
  const best = ks.reduce((a, k) => (ev[k] > ev[a] ? k : a));
  const worst = ks.reduce((a, k) => (ev[k] < ev[a] ? k : a));
  const points = {};
  for (const k of ks) points[k] = k === best ? 70 : Math.round(35 * ((ev[k] - ev[worst]) / (ev[best] - ev[worst])) ** 2);
  return { best, points, ev };
}
