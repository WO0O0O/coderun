// Displayed statistics (PRD 5.1 readout). Offline only: these use transcendental functions, so the shipped data holds the
// finished numbers and the browser never recomputes them (PRD 6, D7).
// erfc: Numerical Recipes Chebyshev fit, fractional error below 1.2e-7 everywhere.
const ERFC_COEF = [-1.26551223, 1.00002368, 0.37409196, 0.09678418, -0.18628806, 0.27886807, -1.13520398, 1.48851587, -0.82215223, 0.17087277];
export function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  let poly = 0;
  for (let i = ERFC_COEF.length - 1; i >= 0; i--) poly = ERFC_COEF[i] + t * poly; // Horner
  const r = t * Math.exp(-z * z + poly);
  return x >= 0 ? r : 2 - r;
}

// Two-sided p-value of a standard normal z.
export const pTwoSided = (z) => erfc(Math.abs(z) / Math.SQRT2);

// Chi-square goodness-of-fit p-value, 1 degree of freedom: P(X > chi2) = erfc(sqrt(chi2 / 2)).
export const chiSq1P = (chi2) => erfc(Math.sqrt(chi2 / 2));

// Traffic split against an expected 50/50: chi2 = (nA - nB)^2 / (nA + nB).
export function splitP(nA, nB) {
  const chi2 = ((nA - nB) * (nA - nB)) / (nA + nB);
  return { chi2, p: chiSq1P(chi2) };
}

// Two-proportion comparison, control A against variant B.
// lift = relative lift in percent. se = standard error of that lift in percent (delta method, control rate held fixed:
// 100 * sqrt(rA(1-rA)/nA + rB(1-rB)/nB) / rA). hw = 1.96 * se (95 percent half-width).
// z and p use the POOLED standard error (the test); the interval uses the unpooled one (the estimate). Both are standard.
export function twoProp(nA, cA, nB, cB) {
  const rA = cA / nA;
  const rB = cB / nB;
  if (!(rA > 0)) return null;
  const lift = (100 * (rB - rA)) / rA;
  const se = (100 * Math.sqrt((rA * (1 - rA)) / nA + (rB * (1 - rB)) / nB)) / rA;
  const pooled = (cA + cB) / (nA + nB);
  const sePooled = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  const z = sePooled > 0 ? (rB - rA) / sePooled : 0;
  return { rA, rB, lift, se, hw: 1.96 * se, z, p: pTwoSided(z), diff: rB - rA };
}
