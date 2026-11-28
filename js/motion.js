// Motion layer. OPTIONAL: app.js loads this file with a dynamic import inside try/catch, and the router swaps screens
// instantly when it is missing, throws, or the browser has no Element.animate. transform and opacity only; no layout properties.
// Timings are the values built and measured in the mock, with about 40 ms headroom under the timing limits.
export const MOTION = {
  easeOut: 'cubic-bezier(0.22,1,0.36,1)',
  easeBack: 'cubic-bezier(0.34,1.56,0.64,1)',
  wipeCover: 180, wipeUncover: 160, child: 140, stagger: 25,
  lockPop: 120, flash: 136,
  markPop: 160, markDelay: 0,
  splashIn: 160, splashHold: 360, splashOut: 160, // result splash: slam in, hold, out (680 ms in all)
  entranceExit: 140, // only when a screen is replaced; the first load has none
  zoomOut: 150, zoomIn: 220,
  cardStep: 20, cardDur: 140, stampDelay: 50, stampDur: 90, // briefing: case cards file in, each stamp slams on its card
  calmOut: 120, calmIn: 160,
  hangGuard: 500, // an animation whose finished promise has not settled this long after its end is abandoned
};
// Home entrance (first load), ms from the swap. Skyline layers rise far to near, the title box slams in with a skew and an overshoot, the menu items
// stagger in from the left (step ms apart, four items), the PLAY word slides in. Everything ends by 490 ms: 110 ms under the 600 ms home budget.
export const ENTRANCE_PLAN = [
  { name: 'sky', delay: 0, dur: 200 },
  { name: 'far', delay: 30, dur: 260 },
  { name: 'cords', delay: 40, dur: 300 }, // the quipu cords drop from the top rope with a bounce
  { name: 'mid', delay: 60, dur: 260 },
  { name: 'near', delay: 90, dur: 260 },
  { name: 'knots', delay: 190, dur: 150, step: 55 }, // the knots light in a wave from the top (three bands, step ms apart)
  { name: 'title', delay: 230, dur: 240 }, // then the title slams
  { name: 'menu', delay: 250, dur: 170, step: 30 },
  { name: 'echo', delay: 280, dur: 200 },
];
// Budgets in ms from the committing input to settled.
export const BUDGET = { entrance: 600, cascade: 450, lock: 450, wipe: 450, zoom: 450, fade: 450 };
// Lite (weak device): the splash and the transitions stay, shorter and simpler. Total 480 ms; four fragments; no burst.
export const LITE = { splashIn: 110, splashHold: 260, splashOut: 110, frags: 4, cover: 110, uncover: 100 };

// The choreographer: ONE foreground visual sequence at a time (screen transition, result splash, entrance, reveal). A sequence is an async body that
// awaits its animations; the next one starts only after this one has settled. Settling is always the same: every tracked animation is finished (so it
// is at its end state, never mid-flight) and then cancelled (so no fill is left behind to stack up or snap), then the cleanups run. A sequence that does
// not settle by its timeout is ended the same way, so a hung animation can never block the queue. Pure (no DOM): the clock is injectable for tests.
export function createChoreographer({ timeoutMs = 1500, setT = setTimeout, clearT = clearTimeout } = {}) {
  const queue = [];
  let cur = null;
  const attempt = (fn) => { try { fn(); } catch (e) { /* already ended, or gone */ } };
  function settle(c, status) {
    c.tracked.forEach((a) => attempt(() => a.finish()));
    c.tracked.forEach((a) => attempt(() => a.cancel()));
    c.tracked.length = 0;
    for (let i = c.cleanups.length - 1; i >= 0; i--) attempt(c.cleanups[i]);
    c.cleanups.length = 0;
    c.status = status;
  }
  function pump() {
    if (cur || !queue.length) return;
    const c = queue.shift();
    cur = c;
    const h = {
      name: c.name,
      get skipped() { return c.skipped; },
      get ended() { return c.ended; },
      // alive(p): settles like p, but never once the sequence has ended. A body that outlived its timeout stops at its next await, so it can no longer run(), swap() or track into the next sequence.
      alive(p) { return new Promise((res, rej) => { Promise.resolve(p).then((v) => { if (!c.ended) res(v); }, (e) => { if (!c.ended) rej(e); }); }); },
      track(a) { if (a) { if (c.ended) attempt(() => a.cancel()); else c.tracked.push(a); } return a; },
      onSettle(fn) { if (!c.ended) c.cleanups.push(fn); },
      onSkip(fn) { if (!c.ended) c.skipHooks.push(fn); },
    };
    let timer;
    const timeout = new Promise((r) => { timer = setT(() => r('timeout'), c.timeoutMs); });
    const t0 = Date.now();
    Promise.race([Promise.resolve().then(() => c.body(h)).then(() => (c.skipped ? 'skipped' : 'done')), timeout]).catch(() => 'error').then((status) => {
      clearT(timer);
      c.ended = true;
      settle(c, status);
      cur = null;
      c.resolve({ name: c.name, status, ms: Date.now() - t0 });
      pump();
    });
  }
  return {
    // Queue a sequence. Returns a promise of { name, status: done | skipped | timeout | error, ms } once it has settled.
    enqueue(name, body, o = {}) {
      return new Promise((resolve) => { queue.push({ name, body, resolve, tracked: [], cleanups: [], skipHooks: [], skipped: false, ended: false, timeoutMs: o.timeoutMs || timeoutMs }); pump(); });
    },
    // Finish the running sequence now: every tracked animation jumps to its end state and the body runs on to its end. Queued ones are kept.
    skip() {
      if (!cur) return false;
      cur.skipped = true;
      cur.tracked.slice().forEach((a) => attempt(() => a.finish()));
      cur.skipHooks.forEach((f) => attempt(f));
      return true;
    },
    get busy() { return cur !== null || queue.length > 0; },
    get active() { return cur ? cur.name : null; },
    get queued() { return queue.map((q) => q.name); },
  };
}

// Parallax travel and edges. Each depth rig moves with the pointer (amplitude RIG_AMP) while its layer drifts idly (DRIFT, +/- half of it). The layers carry a
// fixed overscan (css: 7 percent of the scene width each side, rigs 2 percent of its height top and bottom). parLimits clamps the pointer travel so that
// travel + drift/2 + a 3 px margin never exceeds the real overscan: an edge of a layer can never come into view. Pure, so it is unit-tested.
export const RIG_AMP = { back: 5, ht: 9, far: 13, mid: 19, cb: 25, near: 33, cf: 45, fg: 64 };
export const DRIFT = { back: 8, far: 16, mid: 34, cb: 44, near: 48, cf: 56, fg: 56 };
export const PAR_MARGIN = 3;
// The cord layers swing and sway as a shear (skewX) about a point near their top (css .cg: height 86.67 percent of the rig, origin 5 percent down). SKEW is the largest angle in degrees
// (the swing-out after the drop); the bottom edge of the layer moves sideways by tan(angle) times its distance from the origin, and that must fit in the overscan too.
export const SKEW = { cb: 2.2, cf: 3.4 };
export const CORD = { h: 0.8667, origin: 0.05 };
// sceneW, sceneH: the scene box. lyrW: the layer width; rigH: the rig height (both measured). Returns the largest pointer offset in px for x and y.
// Budget per layer side: over (overscan minus the margin) = skew shift + half the idle drift + pointer travel. Priority: the skew (scaled down by `skew`, 0..1, when it alone does
// not fit, as on a phone), then the drift (cut to what is left), then the pointer travel. Returns { x, y, skew, drift }.
export function parPlan(name, sceneW, sceneH, lyrW, rigH) {
  const amp = RIG_AMP[name] || 0;
  const over = Math.max(0, (lyrW - sceneW) / 2 - PAR_MARGIN);
  const skewPx = SKEW[name] ? Math.tan((SKEW[name] * Math.PI) / 180) * (1 - CORD.origin) * CORD.h * rigH : 0;
  const skew = skewPx > over ? over / skewPx : 1;
  const left = Math.max(0, over - skewPx * skew);
  const drift = Math.min(DRIFT[name] || 0, 2 * left);
  const availY = Math.max(0, (rigH - sceneH) / 2 - PAR_MARGIN);
  return { x: Math.min(amp, Math.max(0, left - drift / 2)), y: Math.min(amp * 0.45, availY), skew, drift };
}
export function parLimits(name, sceneW, sceneH, lyrW, rigH) {
  const p = parPlan(name, sceneW, sceneH, lyrW, rigH);
  return { x: p.x, y: p.y };
}

export function createMotion(doc = document) {
  const $ = (s, r) => (r || doc).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || doc).querySelectorAll(s));
  const stage = $('#stage'), ov = $('#ov'), wipe = $('#wipe'), flash = $('#flash'), app = $('#app');
  const phone = () => (typeof matchMedia === 'function' ? matchMedia('(max-width: 700px)').matches : false);
  let mode = 'full'; // full, lite or calm
  let skipped = false;
  let running = [];
  const cho = createChoreographer({ timeoutMs: 1300 });
  let hnd = null; // the handle of the sequence that is running now: every animation started inside it is tracked and settled with it
  const wcs = new Set();
  const stats = { n: 0 };

  const hasAnimate = () => typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

  // One helper starts every animation, so every animation can be finished (skip) or cancelled (cleanup).
  function run(el, kf, o) {
    o = Object.assign({ duration: 200, easing: MOTION.easeOut, fill: 'backwards' }, o || {});
    if (skipped) { o.duration = 0; o.delay = 0; }
    if (!el || typeof el.animate !== 'function') return Promise.resolve();
    let a;
    try { a = el.animate(kf, o); } catch (e) { return Promise.resolve(); }
    if (!a || !a.finished) return Promise.resolve();
    if (el.style) { el.style.willChange = 'transform, opacity'; wcs.add(el); }
    stats.n++;
    running.push(a);
    if (hnd) hnd.track(a);
    const hang = new Promise((r) => setTimeout(r, (o.duration || 0) + (o.delay || 0) + MOTION.hangGuard));
    const done = Promise.race([a.finished.then(() => a, () => a), hang]);
    return hnd ? hnd.alive(done) : done; // a body of an ended sequence never resumes from this
  }
  const skip = () => { skipped = true; cho.skip(); running.slice().forEach((a) => { try { a.finish(); } catch (e) { /* already ended */ } }); };
  function kids(root, max, base, dur) {
    const els = $$('[data-st]', root).filter((e) => e.offsetParent !== null);
    return Promise.all(els.map((el, i) => run(el, [{ transform: 'translateX(-28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: dur || 160, delay: (base || 0) + MOTION.stagger * Math.min(i, max - 1) })));
  }
  const rich = () => mode === 'full'; // Lite and Calm drop the extras (flash, stagger, dossier, parallax, pulses)
  const pop = (el, sc) => (mode === 'calm' || !el ? Promise.resolve() : run(el, [{ scale: '1' }, { scale: String(sc || 1.06), offset: 0.55 }, { scale: '1' }], { duration: MOTION.lockPop, easing: MOTION.easeBack }));
  const slideIn = (el, dx) => (mode === 'calm' || !el ? Promise.resolve() : run(el, [{ transform: 'translateX(' + (dx || 40) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 140 }));
  function flashAt(el) {
    if (!rich() || !el || !flash || !stage.contains(el)) return Promise.resolve();
    const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect();
    const w = s.width * 0.55, h = Math.min(s.height, 700) * 0.55;
    flash.style.width = w + 'px'; flash.style.height = h + 'px';
    flash.style.left = Math.max(0, Math.min(s.width - w, r.left - s.left + r.width / 2 - w / 2)) + 'px';
    flash.style.top = Math.max(0, Math.min(s.height - h, r.top - s.top + r.height / 2 - h / 2)) + 'px';
    flash.hidden = false;
    return run(flash, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], { duration: MOTION.flash, easing: 'linear', fill: 'both' });
  }
  const cover = (ang, ms) => { wipe.hidden = false; return run(wipe, [{ transform: 'translateX(-130%) skewX(-' + ang + 'deg)' }, { transform: 'translateX(0) skewX(-' + ang + 'deg)' }], { duration: ms, fill: 'both' }); };
  const uncover = (ang, ms) => run(wipe, [{ transform: 'translateX(0) skewX(-' + ang + 'deg)' }, { transform: 'translateX(130%) skewX(-' + ang + 'deg)' }], { duration: ms, fill: 'both' });

  // ---- Ambient loops (the only infinite animations in the game). Full mode only: Calm and reduced motion start none. transform, translate, scale,
  // rotate and opacity only. They are started by app.js when a screen has settled and stopped when a transition begins or Calm is chosen.
  let amb = [];
  let ambScreen = null;
  const ambientOn = () => mode !== 'calm' && hasAnimate();
  function loop(el, kf, o) {
    if (!el || typeof el.animate !== 'function') return null;
    try {
      const a = el.animate(kf, Object.assign({ iterations: Infinity, easing: 'ease-in-out' }, o));
      amb.push(a);
      return a;
    } catch (e) { return null; }
  }
  // A finite ambient animation (calling card, burst, glitch): tracked so a stop or a hidden tab reaches it, and dropped from the list when it ends.
  function once(el, kf, o) {
    if (!el || typeof el.animate !== 'function') return null;
    try {
      const a = el.animate(kf, o);
      amb.push(a);
      a.onfinish = () => { amb = amb.filter((x) => x !== a); };
      return a;
    } catch (e) { return null; }
  }
  // Periodic events (pulse bursts, PLAY glitch, calling card) run on timers that stop with the loops and while the tab is hidden.
  const timers = new Set();
  const later = (fn, ms) => { const h = setTimeout(() => { timers.delete(h); fn(); }, ms); timers.add(h); return h; };
  const clearTimers = () => { timers.forEach((h) => clearTimeout(h)); timers.clear(); };
  // Pointer parallax: each depth rig follows the pointer, eased in a rAF loop that runs only while it is catching up. Writes one style property per rig and
  // reads nothing. Fine pointers only; the offsets are kept when a transition stops the loop, so nothing jumps.
  const finePointer = () => (typeof matchMedia === 'function' ? matchMedia('(hover: hover) and (pointer: fine)').matches : true);
  const raf = (f) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : 0);
  // n animation frames, or a timer when frames do not come (hidden tab, test)
  const frames = (n) => new Promise((res) => { let k = 0; const t = setTimeout(res, 60 * n + 40); const step = () => { if (++k >= n) { clearTimeout(t); res(); } else raf(step); }; raf(step); });
  let pc = { x: 0, y: 0 }, pt = { x: 0, y: 0 }, praf = 0, pmove = null;
  function parStop() {
    if (pmove) { try { doc.removeEventListener('pointermove', pmove); } catch (e) { /* gone */ } pmove = null; }
    if (praf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(praf);
    praf = 0;
  }
  // The real layer sizes (one layout read) give each layer its skew factor and idle drift, clamped to the overscan (see parPlan). Touch and phones have no pointer travel but still drift.
  function planFor(n) {
    const sc = $('#scene'), lyr = $('[data-lyr="' + n + '"]'), rig = lyr && lyr.parentElement, sw = sc && sc.clientWidth;
    if (!sw || !lyr || !rig || !lyr.offsetWidth) return { x: 0, y: 0, skew: 1, drift: DRIFT[n] || 0 };
    return parPlan(n, sw, sc.clientHeight, lyr.offsetWidth, rig.offsetHeight);
  }
  function parStart() {
    parStop();
    if (!finePointer() || typeof doc.addEventListener !== 'function') return;
    // one layout read per start: the real scene, layer and rig boxes give each rig its clamped travel (see parLimits)
    const sc = $('#scene'), sw = sc && sc.clientWidth, sh = sc && sc.clientHeight;
    const rigs = $$('[data-rig]').map((el) => {
      const lyr = el.firstElementChild, lim = sw && lyr ? parLimits(el.dataset ? el.dataset.rig : '', sw, sh, lyr.offsetWidth, el.offsetHeight) : { x: 0, y: 0 };
      return [el, lim];
    });
    const frame = () => {
      praf = 0;
      pc.x += (pt.x - pc.x) * 0.085; pc.y += (pt.y - pc.y) * 0.085;
      const done = Math.abs(pt.x - pc.x) < 0.003 && Math.abs(pt.y - pc.y) < 0.003;
      if (done) { pc.x = pt.x; pc.y = pt.y; }
      const cl = (v, m) => Math.max(-m, Math.min(m, v));
      rigs.forEach(([el, lim]) => { if (el.style) el.style.translate = cl(-pc.x * lim.x, lim.x).toFixed(1) + 'px ' + cl(-pc.y * lim.y, lim.y).toFixed(1) + 'px'; });
      if (!done) praf = raf(frame);
    };
    pmove = (e) => {
      const w = typeof innerWidth === 'number' && innerWidth > 0 ? innerWidth : 1470, h = typeof innerHeight === 'number' && innerHeight > 0 ? innerHeight : 956;
      pt.x = Math.max(-1, Math.min(1, e.clientX / w * 2 - 1)); pt.y = Math.max(-1, Math.min(1, e.clientY / h * 2 - 1));
      if (!praf) praf = raf(frame);
    };
    doc.addEventListener('pointermove', pmove, { passive: true });
  }
  function stopAmbient() {
    amb.forEach((a) => { try { a.cancel(); } catch (e) { /* gone */ } });
    amb = [];
    clearTimers();
    parStop();
    $$('[data-lyr]').forEach((e) => { if (e.style) e.style.willChange = ''; });
  }
  // Freeze: pause every loop (a paused animation keeps its layer), stop the timers and the pointer. stopAmbient() cancels them later.
  function freeze() {
    amb.forEach((a) => { try { a.pause(); } catch (e) { /* gone */ } });
    clearTimers();
    parStop();
  }
  // ---- quipu cords: pulse sprites run down the cords. Cord paths are read once per start (one layout read), never per frame.
  function cordGeo(group) {
    const wl = group.clientWidth || 1, hl = group.clientHeight || 1;
    const s = Math.max(wl / 1728, hl / 780), ox = (wl - 1728 * s) / 2;
    return $$('.cd[data-p]', group).map((c) => (c.dataset.p || '').split(' ').filter(Boolean).map((p) => { const q = p.split(','); return ((Number(q[0]) + 64) * s + ox).toFixed(1) + 'px ' + (Number(q[1]) * s).toFixed(1) + 'px'; }));
  }
  function pulseFrames(path, o) {
    const n = path.length - 1;
    const f = [{ translate: path[0], opacity: 0, offset: o.a }, { translate: path[0], opacity: 1, offset: o.a + o.w * 0.08 }];
    for (let i = 1; i <= n; i++) f.push({ translate: path[i], opacity: 1, offset: o.a + o.w * (0.08 + 0.84 * i / n) });
    f.push({ translate: path[n], opacity: 0, offset: o.a + o.w });
    return f;
  }
  const LANE = [[950, 1100], [1150, 1500], [850, 800], [1050, 1900]];
  let geos = [];
  function pulses() {
    geos = [];
    ['cb', 'cf'].forEach((n) => {
      const g = $('[data-lyr="' + n + '"]');
      if (!g || !g.clientWidth) { geos.push({ g, cords: [], pool: [] }); return; }
      const cords = cordGeo(g);
      geos.push({ g, cords, pool: $$('.pls.b', g) });
      $$('.pls.l', g).forEach((sp, k) => {
        const list = (sp.dataset.c || '').split(' ').filter((x) => x !== '').map(Number).filter((i) => cords[i]);
        if (!list.length) return;
        const [tr, gap] = LANE[(k + (n === 'cf' ? 2 : 0)) % LANE.length], per = 1 / list.length, w = per * tr / (tr + gap);
        let kf = [];
        list.forEach((ci, j) => { kf = kf.concat(pulseFrames(cords[ci], { a: j * per, w })); });
        kf.push({ translate: kf[kf.length - 1].translate, opacity: 0, offset: 1 });
        loop(sp, kf, { duration: list.length * (tr + gap), delay: 250 + k * 700, easing: 'linear' });
      });
    });
  }
  let bursts = 0;
  // A burst: pulses run down five neighbouring cords at once, a beat apart.
  function burst() {
    const gs = geos.filter((x) => x.cords.length && x.pool.length);
    if (!gs.length) return;
    const G = gs[bursts % gs.length], at = (bursts * 5) % Math.max(1, G.cords.length - 4);
    bursts++;
    const count = Math.min(5, G.pool.length, G.cords.length);
    for (let i = 0; i < count; i++) {
      const path = G.cords[(at + i) % G.cords.length];
      once(G.pool[i], pulseFrames(path, { a: 0, w: 1 }), { duration: 640 + i * 40, delay: i * 70, easing: 'cubic-bezier(.45,0,.85,.55)' });
    }
  }
  // PLAY lettering: a short skew and jump, with a red slice of the word slipping sideways. Steps, not eases: it should look broken for a moment.
  function glitch() {
    const e = $('#echo');
    if (!e) return;
    once(e, [{ transform: 'none' }, { transform: 'skewX(-15deg) translateX(14px)', offset: 0.1 }, { transform: 'skewX(9deg) translateX(-12px)', offset: 0.22 }, { transform: 'skewX(-4deg) translateX(5px)', offset: 0.38 }, { transform: 'none', offset: 0.5 }, { transform: 'skewX(6deg) translateX(-5px)', offset: 0.64 }, { transform: 'none', offset: 0.74 }], { duration: 320, easing: 'steps(1,end)' });
    const d = e.firstElementChild;
    if (d && typeof d.cloneNode === 'function') {
      const gh = d.cloneNode(true);
      gh.classList.add('gh');
      gh.setAttribute('aria-hidden', 'true');
      e.appendChild(gh);
      const a = once(gh, [{ translate: '0 0', opacity: 1 }, { translate: '-22px 3px', opacity: 1, offset: 0.14 }, { translate: '16px -2px', opacity: 1, offset: 0.34 }, { translate: '-9px 1px', opacity: 1, offset: 0.58 }, { translate: '0 0', opacity: 0 }], { duration: 340, easing: 'steps(1,end)' });
      if (a) a.finished.then(() => gh.remove(), () => gh.remove()); else gh.remove();
    }
  }
  // Calling card: the blade crosses the whole scene with its halftone trail.
  function calling() {
    once($('[data-slash]'), [{ translate: '-150% 0' }, { translate: '200% 0' }], { duration: 780, easing: 'cubic-bezier(.55,0,.15,1)' });
  }
  const EVENTS = [[burst, 1700, [5200, 7400, 6100]], [glitch, 3300, [4600, 6200, 5100]], [calling, 2600, [10500, 13000, 9500]]];
  function arm() {
    clearTimers();
    EVENTS.forEach(([fn, first, every]) => {
      let i = 0;
      const tick = (ms) => later(() => { if (ambScreen !== 'home' || doc.hidden) return; try { fn(); } catch (e) { /* a nicety */ } tick(every[i++ % every.length]); }, ms);
      tick(first);
    });
  }
  // The selected menu item: a glint sweeps across it now and then, and it jitters for a moment.
  let item = [];
  function itemLoop(el) {
    item.forEach((a) => { try { a.cancel(); } catch (e) { /* gone */ } });
    amb = amb.filter((a) => item.indexOf(a) < 0);
    item = [];
    if (!el || !ambientOn() || ambScreen !== 'home') return;
    const g = el.querySelector ? el.querySelector('.gl i') : null;
    const a1 = loop(g, [{ translate: '-170% 0' }, { translate: '420% 0', offset: 0.3 }, { translate: '420% 0' }], { duration: 3600, easing: 'ease-in-out' });
    const a2 = loop(el, [{ translate: '0 0' }, { translate: '2px -1px', offset: 0.02 }, { translate: '-2px 1px', offset: 0.04 }, { translate: '1px 0', offset: 0.06 }, { translate: '0 0', offset: 0.08 }, { translate: '0 0' }], { duration: 2600, easing: 'linear' });
    item = [a1, a2].filter(Boolean);
  }
  function ambient(screen) {
    stopAmbient();
    item = [];
    ambScreen = screen;
    if (!ambientOn()) return;
    if (screen === 'home') {
      // HOOK for the home background (research/motion-performance.md): the scene is built from separate static layers in screens.js buildScene, each in a
      // depth rig. Static layers are never repainted: they only get transform / translate / opacity, on the compositor. Animated things are only the ones
      // below. A new effect = one more data-lyr or data-beam element plus one loop() or once() call here, a timer in EVENTS for a periodic one. Transitions
      // stop every loop (run() calls stopAmbient), a hidden tab pauses them and the timers, Calm starts none. Check with: node dev/perf.mjs --gate
      // idle drift: the far layers barely move, the near ones most (the layers are 114 percent wide, so the spare 7 percent each side hides the edges; DRIFT plus the parallax travel is clamped to it, see parLimits)
      const lite = mode === 'lite';
      (lite ? [['mid', 32000], ['near', 26000]] : [['back', 52000], ['far', 40000], ['mid', 32000], ['cb', 29000], ['near', 26000], ['cf', 23000], ['fg', 21000]]).forEach(([n, ms]) => {
        const plan = planFor(n), d = plan.drift;
        loop($('[data-lyr="' + n + '"]'), [{ translate: d / 2 + 'px 0' }, { translate: -d / 2 + 'px 0' }], { duration: ms, direction: 'alternate' });
      });
      if (lite) { itemLoop($('.mi.cur')); return; } // Lite: no twinkle, cord sway, pulses, pointer parallax, searchlights, haze or timed events
      // star twinkle: two sets of stars breathe against each other
      loop($('[data-lyr="twA"]'), [{ opacity: 1 }, { opacity: 0.3 }], { duration: 2300, direction: 'alternate' });
      loop($('[data-lyr="twB"]'), [{ opacity: 0.3 }, { opacity: 1 }], { duration: 1900, direction: 'alternate' });
      // cords: after the drop they swing out and settle (finite, decaying), then sway for good; a shear about the top rope, so the tops do not move
      [['cb', 0.9, 5600], ['cf', 1.5, 4300]].forEach(([n, a0, ms]) => {
        const f = planFor(n).skew, sw = SKEW[n] * f, a = a0 * f; // the angles shrink on a layer whose overscan cannot hold the full swing (parPlan)
        const el = $('[data-lyr="' + n + '"]'), k = (v) => 'skewX(' + v.toFixed(2) + 'deg)', e = 'ease-in-out';
        once(el, [{ transform: k(0), easing: e }, { transform: k(sw), offset: 0.2, easing: e }, { transform: k(-sw * 0.7), offset: 0.42, easing: e }, { transform: k(sw * 0.45), offset: 0.62, easing: e }, { transform: k(-sw * 0.25), offset: 0.8, easing: e }, { transform: k(-a) }], { duration: 1600, easing: 'linear' });
        loop(el, [{ transform: k(-a) }, { transform: k(a) }], { duration: ms, direction: 'alternate', delay: 1600 });
      });
      pulses();
      parStart();
      arm();
      // searchlights sweep from the horizon; the halftone haze breathes
      $$('[data-beam]').forEach((el, i) => loop(el, [{ rotate: i ? '11deg' : '-10deg' }, { rotate: i ? '-12deg' : '12deg' }], { duration: 6400 + i * 2300, direction: 'alternate' }));
      loop($('[data-lyr="ht"]'), [{ opacity: 0.4 }, { opacity: 1 }], { duration: 3200, direction: 'alternate' });
      itemLoop($('.mi.cur'));
    } else if (screen === 'call') {
      splashWarm();
    } else if (screen === 'dash') {
      const cta = $('#dashActions .cta');
      loop(cta, [{ scale: '1' }, { scale: '1.035' }], { duration: 900, direction: 'alternate' });
      if (cta && mode === 'full') loop($('.ping', cta), [{ scale: '1 1', opacity: 0.6 }, { scale: '1.08 1.32', opacity: 0 }], { duration: 1500, easing: 'ease-out' });
    }
  }
  // Select: a short shake (translate only, finite).
  function shake(el) {
    if (!ambientOn() || !el || typeof el.animate !== 'function') return;
    try { el.animate([{ translate: '0 0' }, { translate: '-7px 2px', offset: 0.2 }, { translate: '6px -2px', offset: 0.45 }, { translate: '-4px 1px', offset: 0.7 }, { translate: '0 0' }], { duration: 150, easing: 'ease-out' }); } catch (e) { /* a nicety */ }
  }
  // Dossier: on the briefing the case cards file in from the left one after another and each stamp slams on its card; the targets panel slides in.
  function dossier(st, base) {
    if (!rich() || !st || st.id !== 's-dash') return [];
    const out = [];
    $$('.card', st).forEach((card, i) => {
      const d = base + i * MOTION.cardStep;
      out.push(run(card, [{ transform: 'translateX(-70px) skewX(12deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: MOTION.cardDur, delay: d }));
      const stamp = $('.stamp', card);
      if (stamp) out.push(run(stamp, [{ scale: '1.9', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: MOTION.stampDur, delay: d + MOTION.stampDelay, easing: MOTION.easeBack }));
    });
    const tgt = $('.tgt', st);
    if (tgt) out.push(run(tgt, [{ transform: 'translateX(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: MOTION.cardDur + 60, delay: base }));
    return out;
  }

  const scoreEl = () => $('#scoreNum');
  const showFinal = () => { const e = scoreEl(); if (e && e.dataset.final !== undefined) e.textContent = e.dataset.final; };
  // Result splash after each answer: a slanted slab slams in with a burst and flying fragments, holds, leaves. Own wording, own shapes.
  // Full: transform and opacity only, 680 ms. Lite: 480 ms, four fragments, no burst. Calm (and reduced motion): the slab is shown with a short fade.
  // The DOM is built ONCE (burst polygon, ten fragments) and reused; it is warmed on the case screen. A splash is one choreographer sequence: the layer is
  // shown at opacity 0 and two frames are waited out (so style, layout, raster and layer promotion are done before the first animated frame), then ONE
  // animation per part runs on a single timeline (no chained animations, so no gap between a fade-in and a fade-out). The sequence settles by finishing and
  // cancelling every animation, then hides the layer. onPeak runs once, when the slab lands (under the dimmed screen), so the next case is built there.
  let spBuilt = false, spFrags = [];
  const FRAG = [[-1, -.5, 1], [1, -.6, 0], [-.7, .8, 1], [.9, .7, 0], [0, -1, 1], [-1.1, .1, 0], [1.1, .15, 1], [.3, 1, 0], [-.4, -.95, 0], [.6, -.9, 1]];
  function splashBuild() {
    const el = $('#splash'), burst = $('#spBurst');
    if (spBuilt || !el || !burst || typeof doc.createElement !== 'function') return;
    spBuilt = true;
    let b = '';
    const n = 16;
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, r = i % 2 ? 24 + (i * 7 % 5) : 46 + (i * 11 % 6); b += (i ? ' ' : '') + (r * Math.cos(a)).toFixed(1) + ',' + (r * Math.sin(a)).toFixed(1); }
    burst.innerHTML = '<polygon class="bu" points="' + b + '"/>';
    spFrags = FRAG.map((f, i) => {
      const d = doc.createElement('i');
      d.className = 'sp-frag ' + (f[2] ? 'a' : 'b') + ' f' + (i % 3);
      el.appendChild(d);
      return d;
    });
    try { if (doc.fonts && doc.fonts.load) doc.fonts.load('16px Anton', 'CRACKEDBUSTED').catch(() => {}); } catch (e) { /* a nicety */ }
  }
  // On the case screen: build the splash DOM (burst, ten fragments) and load its font now, so the first splash builds nothing. (A hidden layer pass was tried and dropped: it unhid the splash, which the clickthrough counted as a splash, and it showed no gain in start time.)
  function splashWarm() {
    splashBuild();
  }
  // splash(tone, word, { onPeak }): resolves with the sequence result. onPeak is called exactly once, at the landing, or when the sequence ends if it never got there.
  function splash(tone, word, o = {}) {
    const el = $('#splash');
    let peaked = false;
    const peak = () => { if (peaked) return; peaked = true; try { if (o.onPeak) o.onPeak(); } catch (e) { /* the caller guards its own work */ } };
    if (!el) { peak(); return Promise.resolve({ name: 'splash', status: 'none', ms: 0 }); }
    return cho.enqueue('splash', async (h) => {
      hnd = h;
      skipped = false;
      const lite = mode === 'lite', calm = mode === 'calm' || !hasAnimate();
      const slab = $('#spSlab'), burst = $('#spBurst'), w = $('#spWord');
      let pk = 0;
      h.onSettle(() => { hnd = null; el.hidden = true; el.style.opacity = ''; spFrags.forEach((d) => { d.style.display = ''; }); });
      h.onSettle(() => { clearTimeout(pk); peak(); });
      el.dataset.tone = tone;
      w.textContent = word;
      if (!calm) splashBuild();
      el.style.opacity = '0';
      el.hidden = false;
      await h.alive(frames(2));
      if (calm) {
        const tin = MOTION.calmIn, th = MOTION.splashHold + MOTION.splashIn - MOTION.calmIn, tot = tin + th + MOTION.calmOut;
        pk = setTimeout(() => raf(peak), tin);
        await run(el, [{ opacity: 0 }, { opacity: 1, offset: tin / tot }, { opacity: 1, offset: (tin + th) / tot }, { opacity: 0 }], { duration: tot, easing: 'linear', fill: 'forwards' });
        return;
      }
      const T3 = lite ? LITE : MOTION, tin = T3.splashIn, th = T3.splashHold, tot = tin + th + T3.splashOut, a = tin / tot, b = (tin + th) / tot;
      const R = Math.max(220, Math.min(stage.clientWidth, 1200) * 0.3);
      const nf = lite ? LITE.frags : spFrags.length;
      spFrags.forEach((d, i) => { d.style.display = i < nf ? '' : 'none'; });
      pk = setTimeout(() => raf(peak), tin);
      const parts = [
        run(el, [{ opacity: 0 }, { opacity: 1, offset: a }, { opacity: 1, offset: b }, { opacity: 0 }], { duration: tot, easing: 'linear', fill: 'forwards' }),
        run(slab, [{ transform: 'translateX(-14%) scale(1.9)', opacity: 0, easing: MOTION.easeBack }, { transform: 'none', opacity: 1, offset: a }, { transform: 'none', opacity: 1, offset: b, easing: MOTION.easeOut }, { transform: 'translateX(8%) scale(.96)', opacity: 0 }], { duration: tot, easing: 'linear', fill: 'forwards' }),
      ];
      if (!lite) {
        parts.push(run(burst, [{ transform: 'scale(.25) rotate(-12deg)', opacity: 1 }, { transform: 'scale(1) rotate(0deg)', opacity: 0.9, offset: 0.45 }, { transform: 'scale(1.3) rotate(0deg)', opacity: 0 }], { duration: tin + th, easing: MOTION.easeOut, fill: 'forwards' }));
      }
      spFrags.slice(0, nf).forEach((d, i) => {
        const f = FRAG[i];
        parts.push(run(d, [{ transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 }, { transform: 'translate(' + f[0] * R + 'px,' + f[1] * R * 0.6 + 'px) rotate(' + (i % 2 ? 140 : -140) + 'deg) scale(.4)', opacity: 0 }], { duration: lite ? 300 : 380, delay: 40 + i * 6, fill: 'both' }));
      });
      await Promise.all(parts);
    }, { timeoutMs: 1500 });
  }

  const T = {
    async entrance(sf, st, c) {
      if (sf !== st) await run(sf, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(40px)', opacity: 0 }], { duration: MOTION.entranceExit, fill: 'forwards' });
      c.swap();
      const P = (n) => ENTRANCE_PLAN.find((p) => p.name === n);
      const lyr = (n) => $('[data-lyr="' + n + '"]', st);
      const parts = [];
      // sky, halftone, ground and searchlights fade up; the three tower layers rise, far first
      [lyr('back'), lyr('ht'), lyr('twA'), lyr('twB'), ...$$('[data-beam]', st)].forEach((el) => parts.push(run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: P('sky').dur, delay: P('sky').delay, easing: 'linear' })));
      // cords drop from the top rope, overshoot and bounce back; the knots then light band by band from the top; the foreground slashes rise with the near towers
      ['cb', 'cf'].forEach((n, i) => parts.push(run(lyr(n), [{ transform: 'translateY(-96%)', opacity: 0 }, { transform: 'translateY(3%)', opacity: 1, offset: 0.55 }, { transform: 'translateY(-1.2%)', offset: 0.78 }, { transform: 'none', opacity: 1 }], { duration: P('cords').dur, delay: P('cords').delay + i * 30 })));
      $$('[data-kb]', st).forEach((el) => parts.push(run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: P('knots').dur, delay: P('knots').delay + (Number(el.dataset.kb) || 0) * P('knots').step, easing: 'linear' })));
      parts.push(run(lyr('fg'), [{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: P('near').dur, delay: P('near').delay }));
      ['far', 'mid', 'near'].forEach((n) => parts.push(run(lyr(n), [{ transform: 'translateY(70px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: P(n).dur, delay: P(n).delay })));
      // title box: slams in skewed and too big, overshoots, settles
      parts.push(run($('.ttl', st), [{ transform: 'translateX(-90px) skewX(18deg) scale(1.35)', opacity: 0 }, { transform: 'translateX(10px) skewX(-4deg) scale(.97)', opacity: 1, offset: 0.62 }, { transform: 'translateX(-3px) skewX(1deg) scale(1)', opacity: 1, offset: 0.82 }, { transform: 'none', opacity: 1 }], { duration: P('title').dur, delay: P('title').delay, easing: 'cubic-bezier(.2,.9,.3,1)' }));
      // menu items stagger in from the left
      $$('.mi', st).forEach((el, i) => parts.push(run(el, [{ transform: 'translateX(-150px) skewX(14deg)', opacity: 0 }, { transform: 'translateX(8px) skewX(-2deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: P('menu').dur, delay: P('menu').delay + i * P('menu').step })));
      parts.push(run($('#echo', st), [{ transform: 'translateX(90px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: P('echo').dur, delay: P('echo').delay }));
      await Promise.all(parts);
    },
    async cascade(sf, st, c) {
      await run(sf, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-40px)', opacity: 0 }], { duration: MOTION.entranceExit, fill: 'forwards' });
      c.swap(); await kids(st, 4, 0);
    },
    async lock(sf, st, c) {
      const ang = st.dataset.shear;
      const btn = c.btn && stage.contains(c.btn) ? c.btn : null;
      await Promise.all([pop(btn, 1.06), flashAt(btn), cover(ang, MOTION.wipeCover)]);
      c.swap();
      await Promise.all([uncover(ang, MOTION.wipeUncover), kids(st, 4, 0, MOTION.child)]);
    },
    async wipe(sf, st, c) {
      const ang = st.dataset.shear;
      await cover(ang, MOTION.wipeCover); c.swap();
      const mk = st.id === 's-reveal' && mode !== 'calm' ? [run($('#mkYou'), [{ scale: '0', opacity: 0 }, { scale: '1.15', opacity: 1, offset: 0.7 }, { scale: '1', opacity: 1 }], { duration: MOTION.markPop, delay: MOTION.markDelay })] : [];
      await Promise.all([uncover(ang, MOTION.wipeUncover), kids(st, 4, 0, MOTION.child), ...mk, ...dossier(st, 0)]);
    },
    async zoom(sf, st, c) {
      st.hidden = false;
      await Promise.all([run(sf, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: MOTION.zoomOut, fill: 'forwards' }),
        run(st, [{ transform: 'scale(.8)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: MOTION.zoomIn, delay: MOTION.zoomOut }), ...dossier(st, MOTION.zoomOut)]);
      c.swap();
    },
    // Lite: one short cover and uncover, nothing else (no stagger, flash, dossier or marks)
    async lite(sf, st, c) {
      const ang = st.dataset.shear;
      await cover(ang, LITE.cover); c.swap();
      await uncover(ang, LITE.uncover);
    },
    async fade(sf, st, c) {
      if (sf !== st) await run(sf, [{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.calmOut, fill: 'forwards', easing: 'linear' });
      c.swap(); showFinal();
      await run(st, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.calmIn, easing: 'linear' });
    },
  };

  function resetLayers() {
    running.forEach((a) => { try { a.cancel(); } catch (e) { /* gone */ } });
    running = [];
    wcs.forEach((e) => { e.style.willChange = ''; }); wcs.clear();
    if (wipe) wipe.hidden = true;
    if (flash) flash.hidden = true;
    $$('.pre').forEach((e) => e.classList.remove('pre'));
    if (ov) $$('i', ov).forEach((i) => i.remove());
    showFinal();
  }

  return {
    TRANSITIONS: Object.keys(T),
    stats,
    get mode() { return mode; },
    setMode(m) {
      const was = mode;
      mode = m === 'calm' ? 'calm' : m === 'lite' ? 'lite' : 'full';
      if (app) app.dataset.motion = mode;
      if (mode === 'calm') { stopAmbient(); item = []; } else if (was !== mode) ambient(app && app.dataset ? app.dataset.screen : null);
    },
    enabled: hasAnimate,
    keyFor(kind) { return mode === 'calm' ? 'fade' : mode === 'lite' ? (kind === 'entrance' ? 'fade' : 'lite') : phone() && kind === 'zoom' ? 'wipe' : kind; },
    async run(kind, sf, st, ctx) {
      // The loops are FROZEN (paused, timers and pointer stopped), not cancelled, while the screen leaves: a cancelled animation demotes its layer, and the
      // whole scene would be re-rastered into the screen layer in the transition first frame (measured: a 480 ms frame on home>dash). The next ambient() call cancels them, after the transition has been reported.
      freeze(); item = []; ambScreen = null; // ambScreen null: a hover while leaving home starts nothing
      const key = this.keyFor(kind);
      // One foreground sequence at a time: if a splash is still running, this waits for it to settle (it never overlaps it).
      const res = await cho.enqueue('transition:' + key, async (h) => {
        hnd = h; h.onSettle(() => { hnd = null; });
        resetLayers(); skipped = false; stats.n = 0;
        await T[key](sf, st, Object.assign({}, ctx, { swap: () => { if (!h.ended) ctx.swap(); } }));
      }, { timeoutMs: 1300 });
      if (res.status === 'error' || res.status === 'timeout') throw new Error('motion ' + res.status);
    },
    skip,
    cleanup: resetLayers,
    pop, slideIn, splash, splashWarm,
    get busy() { return cho.busy; }, get active() { return cho.active; },
    ambient, stopAmbient: () => { stopAmbient(); item = []; ambScreen = null; }, shake,
    // the selected menu item changed (hover or focus): move its glint and jitter
    // and the item throws a small halftone burst
    focusItem(el) {
      if (ambScreen !== 'home') return;
      itemLoop(el);
      const hb = rich() && ambientOn() && el && el.querySelector ? el.querySelector('.hb') : null;
      once(hb, [{ opacity: 0.95, scale: '0.25' }, { opacity: 0.9, scale: '0.8', offset: 0.4 }, { opacity: 0, scale: '1.45' }], { duration: 360, easing: MOTION.easeOut });
    },
    // the tab is hidden or shown again: pause or resume the loops, stop the timers while hidden and start them again when shown
    hidden(h) {
      // Resume only when no transition is in flight (run() sets ambScreen null) and the ambient screen is the active one; otherwise the loops stay frozen for the next ambient() call.
      if (!h && !(ambScreen && app && app.dataset && ambScreen === app.dataset.screen)) return;
      amb.concat(item).forEach((a) => { try { h ? a.pause() : a.play(); } catch (e) { /* gone */ } });
      if (h) clearTimers(); else if (ambScreen === 'home' && ambientOn()) arm();
    },
  };
}
