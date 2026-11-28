// Adaptive quality: decides whether this device should run Lite motion. Pure functions (no DOM), so they are unit-tested; app.js feeds them.
// Auto decides from MEASURED frames only: the real test of a weak device is how it paints our own home screen. Hardware hints never start Lite by themselves.
export const SAMPLE = { ms: 1000, minFrames: 20, medianMax: 20, longMs: 32, longShare: 0.1, softMedianMax: 18.5, softLongShare: 0.08 };

// soft: the hardware hints (few cores, little memory, a small touch screen) are not proof of a weak device, so they only tighten the measurement threshold (judgeFrames).
export function weakSignals({ cores, memory, coarse, small } = {}) {
  const lowHw = (typeof cores === 'number' && cores > 0 && cores <= 4) || (typeof memory === 'number' && memory > 0 && memory <= 4);
  return { soft: lowHw || (!!coarse && !!small) };
}

const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };

// deltas: rAF frame times in ms. Returns { weak, median, longShare, frames, why }. Fewer than minFrames (hidden tab, busy start) is no verdict: weak false.
export function judgeFrames(deltas, soft = false) {
  const d = (Array.isArray(deltas) ? deltas : []).filter((x) => typeof x === 'number' && x > 0 && x < 1000);
  if (d.length < SAMPLE.minFrames) return { weak: false, median: 0, longShare: 0, frames: d.length, why: 'too few frames' };
  const med = median(d), longShare = d.filter((x) => x > SAMPLE.longMs).length / d.length;
  const mMax = soft ? SAMPLE.softMedianMax : SAMPLE.medianMax, lMax = soft ? SAMPLE.softLongShare : SAMPLE.longShare;
  const weak = med > mMax || longShare > lMax;
  return { weak, median: +med.toFixed(1), longShare: +longShare.toFixed(3), frames: d.length, why: weak ? (med > mMax ? 'median ' + med.toFixed(1) + ' ms' : Math.round(longShare * 100) + ' percent of frames long') : 'ok' };
}

// Which motion mode runs: pref is the stored choice (auto, full, lite, calm); reduced is prefers-reduced-motion.
export function resolveMode(pref, { reduced = false, weak = false } = {}) {
  if (pref === 'full' || pref === 'lite' || pref === 'calm') return pref;
  return reduced ? 'calm' : weak ? 'lite' : 'full';
}

// Sample rAF for SAMPLE.ms. raf and now are injected so a test can drive it. Resolves with the frame deltas. vis = { hidden(), epoch() }: a tick while the document is hidden,
// or after epoch() changed (a tab switch), restarts the sample, so time away from the tab never counts as long frames.
export function sampleFrames(raf, now, ms = SAMPLE.ms, vis = {}) {
  const hidden = vis.hidden || (() => false), epoch = vis.epoch || (() => 0);
  return new Promise((resolve) => {
    let out = [], last = 0, t0 = now(), e0 = epoch();
    const tick = () => {
      const t = now();
      if (hidden() || epoch() !== e0) { out = []; last = 0; t0 = t; e0 = epoch(); raf(tick); return; }
      if (last) out.push(t - last);
      last = t;
      if (t - t0 >= ms) resolve(out); else raf(tick);
    };
    raf(tick);
  });
}
