// Briefing warm-up (research/motion-performance.md: the cold first briefing build cost one 60 to 90 ms frame at 4x CPU throttle). The briefing DOM is
// built into its hidden screen before the click (idle after load, hover or focus of Play today), so the router's prep finds it done.
// A warm-up is keyed by the inputs the build reads; take(key) serves it once and only when the key matches, and drop() forgets it when the screen is
// filled some other way. Nothing here touches the network or storage.
export function createWarm({ build }) {
  let key = null;
  return {
    warm(k) { if (key === k) return false; try { build(k); key = k; return true; } catch (e) { key = null; return false; } },
    take(k) { if (key !== null && key === k) { key = null; return true; } return false; },
    drop() { key = null; },
    get key() { return key; },
  };
}
// Run fn when the browser is idle; without requestIdleCallback fall back to a short timer.
export function scheduleIdle(fn, g = globalThis) {
  if (typeof g.requestIdleCallback === 'function') return g.requestIdleCallback(fn, { timeout: 1500 });
  return g.setTimeout(fn, 300);
}
