// Seeded PRNG for the offline generator: sfc32 seeded through splitmix32, with an own normal sampler (Box-Muller).
// Offline only: the browser never samples (PRD 6, D7). Same seed gives the same stream on the same Node build.
function splitmix32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) >>> 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    t ^= t >>> 15;
    return t >>> 0;
  };
}

function sfc32(a, b, c, d) {
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

// Mix several integers into one 32-bit seed (for per-day seeds: hashSeed(base, day, attempt)).
export function hashSeed(...parts) {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h ^= (p | 0) >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  }
  return h >>> 0;
}

export function makeRng(seed) {
  const sm = splitmix32(seed);
  const raw = sfc32(sm(), sm(), sm(), sm());
  for (let i = 0; i < 12; i++) raw(); // warm up
  let spare = null;
  const rng = {
    next: raw,
    uniform: (lo, hi) => lo + (hi - lo) * raw(),
    int: (lo, hi) => lo + Math.floor(raw() * (hi - lo + 1)), // inclusive
    pick: (arr) => arr[Math.floor(raw() * arr.length)],
    normal() {
      if (spare !== null) {
        const s = spare;
        spare = null;
        return s;
      }
      let u = 0;
      while (u === 0) u = raw();
      const v = raw();
      const r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    },
    // Normal approximation of Binomial(n, p), clamped to 0..n. Used with n of 100 or more only.
    binomial(n, p) {
      const k = Math.round(n * p + Math.sqrt(n * p * (1 - p)) * rng.normal());
      return Math.max(0, Math.min(n, k));
    },
  };
  return rng;
}
