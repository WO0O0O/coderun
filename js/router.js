// Router: one function swaps screens. Every (from, to) pair has a transition kind (PRD 8.7: "every route into every screen animates").
// The motion layer is optional (PRD 8.8): if it is missing, disabled, throws or hangs, the router swaps instantly and the game goes on.
export const SCREENS = ['home', 'dash', 'call', 'catch', 'reveal', 'share', 'arch', 'how', 'set', 'err'];
export const KINDS = ['entrance', 'cascade', 'lock', 'shatter', 'wipe', 'zoom', 'fade'];

// Transition kind for an edge. Total on SCREENS x SCREENS (tested).
export function kindFor(from, to) {
  if (to === 'err') return 'fade';
  if (to === 'home') return from === to ? 'entrance' : 'wipe'; // first load (from === to) is E1; coming back home is an ordinary 450 ms edge
  if (to === 'dash') return from === 'home' || from === 'arch' ? 'zoom' : 'wipe';
  if (to === 'call') return from === 'dash' ? 'cascade' : 'wipe';
  if (to === 'catch') return from === 'call' ? 'lock' : 'wipe';
  if (to === 'reveal') return 'shatter';
  return 'wipe';
}

// els: { id: element-like with a boolean .hidden }. motion: null, or { enabled(), run(kind, from, to, ctx), skip(), cleanup(), keyFor(kind) }.
// hooks: prep(to) renders the target before the transition, focus(to) runs after it, report(detail) gets the timing record.
export function createRouter({ els, motion = null, prep = () => {}, focus = () => {}, report = () => {}, now = () => Date.now(), guardMs = 1500 }) {
  let cur = null;
  let busy = false;
  let skipped = false;
  let ignoreUntil = 0;
  const swap = (to) => { for (const id of SCREENS) if (els[id]) els[id].hidden = id !== to; };
  const startEdge = (from, to) => ({ from, to });

  async function go(to, opts = {}) {
    if (!els[to]) throw new Error('unknown screen ' + to);
    if (busy) { skip(); return { ignored: true }; }
    if (now() < ignoreUntil && opts.fromClick) return { ignored: true };
    busy = true;
    skipped = false;
    const from = cur;
    const sf = els[from || to];
    const st = els[to];
    const kind = opts.kind || kindFor(from || to, to);
    const t0 = now();
    let used = 'instant';
    let fallback = null;
    try {
      prep(to);
      if (motion && motion.enabled()) {
        used = motion.keyFor(kind);
        const ctx = Object.assign({}, opts, { swap: () => swap(to), from, to });
        let timer;
        const guard = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('motion guard')), guardMs); });
        try { await Promise.race([motion.run(kind, sf, st, ctx), guard]); } finally { clearTimeout(timer); }
      }
    } catch (e) {
      fallback = String(e && e.message ? e.message : e);
      used = 'instant';
    }
    swap(to);
    try { if (motion) motion.cleanup(); } catch (e) { fallback = fallback || 'cleanup'; }
    cur = to;
    busy = false;
    const detail = Object.assign(startEdge(from, to), { kind, used, ms: Math.round(now() - t0), skipped, fallback });
    try { report(detail); } catch (e) { /* reporting must never stop the game */ }
    try { focus(to); } catch (e) { /* focus is a nicety */ }
    return detail;
  }
  // Skip: finish every running animation at once; the click that caused it is ignored for 300 ms (PRD 8.7).
  function skip() {
    skipped = true;
    ignoreUntil = now() + 300;
    try { if (motion) motion.skip(); } catch (e) { /* the guard timer still ends the transition */ }
  }
  return { go, skip, setMotion(m) { motion = m; }, get cur() { return cur; }, get busy() { return busy; }, get ignoreUntil() { return ignoreUntil; } };
}
