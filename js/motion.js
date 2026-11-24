// Motion layer (PRD 8.7 to 8.9). OPTIONAL: app.js loads this file with a dynamic import inside try/catch, and the router swaps screens
// instantly when it is missing, throws, or the browser has no Element.animate. transform and opacity only; no layout properties.
// Timings are the values built and measured in the mock (ui-learnings section 4), with about 40 ms headroom under the PRD limits.
export const MOTION = {
  easeOut: 'cubic-bezier(0.22,1,0.36,1)',
  easeBack: 'cubic-bezier(0.34,1.56,0.64,1)',
  wipeCover: 180, wipeUncover: 160, child: 140, stagger: 25,
  lockPop: 120, flash: 136,
  shardIn: 140, shardOut: 140, markPop: 200, markDelay: 100, countUp: 300, countDelay: 260,
  entranceExit: 140, entranceTitle: 220, entranceScene: 300, entranceCascade: 150,
  zoomOut: 150, zoomIn: 220,
  calmOut: 120, calmIn: 160,
  hangGuard: 500, // an animation whose finished promise has not settled this long after its end is abandoned
};
// Budgets in ms from the committing input to settled (PRD 8.7 timing rule and exemptions E1 and E2).
export const BUDGET = { entrance: 600, cascade: 450, lock: 450, shatter: 800, wipe: 450, zoom: 450, fade: 450 };

export function createMotion(doc = document) {
  const $ = (s, r) => (r || doc).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || doc).querySelectorAll(s));
  const stage = $('#stage'), ov = $('#ov'), wipe = $('#wipe'), shards = $('#shards'), flash = $('#flash'), app = $('#app');
  const phone = () => (typeof matchMedia === 'function' ? matchMedia('(max-width: 700px)').matches : false);
  let mode = 'full';
  let skipped = false;
  let running = [];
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
    const hang = new Promise((r) => setTimeout(r, (o.duration || 0) + (o.delay || 0) + MOTION.hangGuard));
    return Promise.race([a.finished.then(() => a, () => a), hang]);
  }
  const skip = () => { skipped = true; running.slice().forEach((a) => { try { a.finish(); } catch (e) { /* already ended */ } }); };
  function kids(root, max, base, dur) {
    const els = $$('[data-st]', root).filter((e) => e.offsetParent !== null);
    return Promise.all(els.map((el, i) => run(el, [{ transform: 'translateX(-28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: dur || 160, delay: (base || 0) + MOTION.stagger * Math.min(i, max - 1) })));
  }
  const pop = (el, sc) => (mode === 'calm' || !el ? Promise.resolve() : run(el, [{ scale: '1' }, { scale: String(sc || 1.06), offset: 0.55 }, { scale: '1' }], { duration: MOTION.lockPop, easing: MOTION.easeBack }));
  const slideIn = (el, dx) => (mode === 'calm' || !el ? Promise.resolve() : run(el, [{ transform: 'translateX(' + (dx || 40) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 140 }));
  function flashAt(el) {
    if (mode === 'calm' || !el || !flash || !stage.contains(el)) return Promise.resolve();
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

  // Shatter: 8 flat shards (own boxes, static clip-path), moved with transform only.
  const PG = [];
  (function buildShards() {
    const xs = [0, 38, 82, 122, 160], ys = [[0, 45, 90], [0, 38, 90], [0, 52, 90], [0, 41, 90], [0, 47, 90]], cls = ['k', 'w', 'h', 'k', 'h', 'k', 'w', 'h'];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
      const p = [[xs[c], ys[c][r]], [xs[c + 1], ys[c + 1][r]], [xs[c + 1], ys[c + 1][r + 1]], [xs[c], ys[c][r + 1]]];
      const x0 = xs[c], x1 = xs[c + 1], y0 = Math.min(p[0][1], p[1][1]), y1 = Math.max(p[2][1], p[3][1]);
      const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const poly = p.map((q) => ((q[0] - x0) / w * 100).toFixed(2) + '% ' + ((q[1] - y0) / h * 100).toFixed(2) + '%').join(',');
      PG.push({ cls: cls[r * 4 + c], ox: (cx - 80) / 160, oy: (cy - 45) / 90, box: { left: x0 / 160 * 100 + '%', top: y0 / 90 * 100 + '%', width: w / 160 * 100 + '%', height: h / 90 * 100 + '%', clipPath: 'polygon(' + poly + ')' } });
    }
    if (shards) {
      shards.textContent = '';
      PG.forEach((s) => { const d = doc.createElement('div'); d.className = 'shard sh-' + s.cls; Object.assign(d.style, s.box); shards.appendChild(d); });
    }
  })();
  const shardsIn = (ms) => { shards.hidden = false; const W = stage.clientWidth, H = stage.clientHeight; return Promise.all($$('.shard', shards).map((el, i) => run(el, [{ transform: 'translate(' + PG[i].ox * W * 2.4 + 'px,' + PG[i].oy * H * 2.4 + 'px)' }, { transform: 'translate(0,0)' }], { duration: ms, fill: 'both' }))); };
  const shardsOut = (ms) => { const W = stage.clientWidth, H = stage.clientHeight; return Promise.all($$('.shard', shards).map((el, i) => run(el, [{ transform: 'translate(0,0)' }, { transform: 'translate(' + -PG[i].ox * W * 2.4 + 'px,' + -PG[i].oy * H * 2.4 + 'px)' }], { duration: ms, fill: 'both' }))); };

  const scoreEl = () => $('#scoreNum');
  const showFinal = () => { const e = scoreEl(); if (e && e.dataset.final !== undefined) e.textContent = e.dataset.final; };
  function countUp(final, dur, delay) {
    const el = scoreEl();
    if (!el) return Promise.resolve();
    if (skipped || mode === 'calm' || !dur || !final || !ov) { showFinal(); return Promise.resolve(); }
    const d = doc.createElement('i');
    ov.appendChild(d);
    let a;
    try { a = d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: delay || 0, easing: MOTION.easeOut, fill: 'both' }); } catch (e) { showFinal(); return Promise.resolve(); }
    if (!a || !a.finished) { showFinal(); return Promise.resolve(); }
    running.push(a); stats.n++;
    el.textContent = '0';
    const tick = () => {
      if (a.playState === 'finished' || a.playState === 'idle') { showFinal(); return; }
      const p = a.effect.getComputedTiming().progress;
      el.textContent = Math.round(final * (p || 0));
      requestAnimationFrame(tick);
    };
    tick();
    return a.finished.then(() => showFinal(), () => showFinal());
  }

  const T = {
    async entrance(sf, st, c) {
      if (sf !== st) await run(sf, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(40px)', opacity: 0 }], { duration: MOTION.entranceExit, fill: 'forwards' });
      c.swap();
      const sc = $('.scene', st);
      await Promise.all([run($('.ttl', st), [{ transform: 'scale(.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: MOTION.entranceTitle }),
        sc ? run(sc, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.entranceScene }) : 0,
        kids(st, 8, MOTION.entranceCascade)]);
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
    async shatter(sf, st, c) {
      // the result screen is laid out and painted behind the shards (almost invisible) so the second half only moves layers
      if (sf !== st) { st.classList.add('pre'); st.hidden = false; }
      const final = Number(c.score) || 0;
      if (phone()) await cover(st.dataset.shear, MOTION.wipeCover); else await shardsIn(MOTION.shardIn);
      st.classList.remove('pre'); c.swap();
      const se = scoreEl(); if (se) se.textContent = '0';
      await Promise.all([phone() ? uncover(st.dataset.shear, MOTION.wipeUncover) : shardsOut(MOTION.shardOut),
        run($('#mkYou'), [{ scale: '0', opacity: 0 }, { scale: '1.15', opacity: 1, offset: 0.7 }, { scale: '1', opacity: 1 }], { duration: MOTION.markPop, delay: MOTION.markDelay }),
        run($('#mkBest'), [{ opacity: 0 }, { opacity: 1 }], { duration: 140, delay: 200 }),
        countUp(final, MOTION.countUp, MOTION.countDelay),
        kids(st, 7, 140, 140)]);
    },
    async wipe(sf, st, c) {
      const ang = st.dataset.shear;
      await cover(ang, MOTION.wipeCover); c.swap();
      await Promise.all([uncover(ang, MOTION.wipeUncover), kids(st, 4, 0, MOTION.child)]);
    },
    async zoom(sf, st, c) {
      st.hidden = false;
      await Promise.all([run(sf, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: MOTION.zoomOut, fill: 'forwards' }),
        run(st, [{ transform: 'scale(.8)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: MOTION.zoomIn, delay: MOTION.zoomOut })]);
      c.swap();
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
    if (shards) shards.hidden = true;
    if (flash) flash.hidden = true;
    $$('.pre').forEach((e) => e.classList.remove('pre'));
    if (ov) $$('i', ov).forEach((i) => i.remove());
    showFinal();
  }

  return {
    TRANSITIONS: Object.keys(T),
    stats,
    get mode() { return mode; },
    setMode(m) { mode = m === 'calm' ? 'calm' : 'full'; if (app) app.dataset.motion = mode; },
    enabled: hasAnimate,
    keyFor(kind) { return mode === 'calm' ? 'fade' : phone() && kind === 'zoom' ? 'wipe' : kind; },
    async run(kind, sf, st, ctx) {
      resetLayers(); skipped = false; stats.n = 0;
      const key = this.keyFor(kind);
      await T[key](sf, st, ctx);
    },
    skip,
    cleanup: resetLayers,
    pop, slideIn,
  };
}
