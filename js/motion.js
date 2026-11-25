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
  entranceExit: 140, entranceTitle: 220, entranceScene: 300, entranceCascade: 150,
  zoomOut: 150, zoomIn: 220,
  calmOut: 120, calmIn: 160,
  hangGuard: 500, // an animation whose finished promise has not settled this long after its end is abandoned
};
// Budgets in ms from the committing input to settled.
export const BUDGET = { entrance: 600, cascade: 450, lock: 450, wipe: 450, zoom: 450, fade: 450 };

export function createMotion(doc = document) {
  const $ = (s, r) => (r || doc).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || doc).querySelectorAll(s));
  const stage = $('#stage'), ov = $('#ov'), wipe = $('#wipe'), flash = $('#flash'), app = $('#app');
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

  const scoreEl = () => $('#scoreNum');
  const showFinal = () => { const e = scoreEl(); if (e && e.dataset.final !== undefined) e.textContent = e.dataset.final; };
  // Result splash after each answer: a slanted slab slams in with a burst and flying fragments, holds, leaves. Own wording, own shapes.
  // Full: transform and opacity only, 680 ms. Calm (and reduced motion): the slab is simply shown with a short fade, nothing moves.
  let burstBuilt = false;
  function buildBurst(el) {
    if (burstBuilt || !el) return;
    burstBuilt = true;
    let b = '';
    const n = 16;
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, r = i % 2 ? 24 + (i * 7 % 5) : 46 + (i * 11 % 6); b += (i ? ' ' : '') + (r * Math.cos(a)).toFixed(1) + ',' + (r * Math.sin(a)).toFixed(1); }
    el.innerHTML = '<polygon class="bu" points="' + b + '"/>';
  }
  const FRAG = [[-1, -.5, 1], [1, -.6, 0], [-.7, .8, 1], [.9, .7, 0], [0, -1, 1], [-1.1, .1, 0], [1.1, .15, 1], [.3, 1, 0], [-.4, -.95, 0], [.6, -.9, 1]];
  async function splash(tone, word) {
    const el = $('#splash');
    if (!el) return;
    skipped = false;
    const slab = $('#spSlab'), burst = $('#spBurst'), w = $('#spWord');
    el.dataset.tone = tone;
    w.textContent = word;
    el.hidden = false;
    const hold = (ms) => run(slab, [{ opacity: 1 }, { opacity: 1 }], { duration: ms, fill: 'both' });
    try {
      if (mode === 'calm' || !hasAnimate()) {
        await run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.calmIn, easing: 'linear', fill: 'both' });
        await hold(MOTION.splashHold + MOTION.splashIn - MOTION.calmIn);
        await run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.calmOut, easing: 'linear', fill: 'both' });
        return;
      }
      buildBurst(burst);
      const frags = FRAG.map((f, i) => {
        const d = doc.createElement('i');
        d.className = 'sp-frag ' + (f[2] ? 'a' : 'b') + ' f' + (i % 3);
        el.appendChild(d);
        return [d, f];
      });
      const R = Math.max(220, Math.min(stage.clientWidth, 1200) * 0.3);
      const total = MOTION.splashIn + MOTION.splashHold;
      await Promise.all([
        run(slab, [{ transform: 'translateX(-14%) scale(1.9)', opacity: 0 }, { transform: 'translateX(0) scale(1)', opacity: 1 }], { duration: MOTION.splashIn, easing: MOTION.easeBack, fill: 'both' })
          .then(() => hold(MOTION.splashHold))
          .then(() => Promise.all([run(slab, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(8%) scale(.96)', opacity: 0 }], { duration: MOTION.splashOut, fill: 'both' }), run(el, [{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.splashOut, easing: 'linear', fill: 'both' })])),
        run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.splashIn, easing: 'linear', fill: 'backwards' }),
        run(burst, [{ transform: 'scale(.25) rotate(-12deg)', opacity: 1 }, { transform: 'scale(1) rotate(0deg)', opacity: 0.9, offset: 0.45 }, { transform: 'scale(1.3) rotate(0deg)', opacity: 0 }], { duration: total, easing: MOTION.easeOut, fill: 'both' }),
        ...frags.map(([d, f], i) => run(d, [{ transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 }, { transform: 'translate(' + f[0] * R + 'px,' + f[1] * R * 0.6 + 'px) rotate(' + (i % 2 ? 140 : -140) + 'deg) scale(.4)', opacity: 0 }], { duration: 380, delay: 40 + i * 6, fill: 'both' })),
      ]);
    } finally {
      $$('.sp-frag', el).forEach((d) => d.remove());
      el.hidden = true;
    }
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
    async wipe(sf, st, c) {
      const ang = st.dataset.shear;
      await cover(ang, MOTION.wipeCover); c.swap();
      const mk = st.id === 's-reveal' && mode !== 'calm' ? [run($('#mkYou'), [{ scale: '0', opacity: 0 }, { scale: '1.15', opacity: 1, offset: 0.7 }, { scale: '1', opacity: 1 }], { duration: MOTION.markPop, delay: MOTION.markDelay })] : [];
      await Promise.all([uncover(ang, MOTION.wipeUncover), kids(st, 4, 0, MOTION.child), ...mk]);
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
    pop, slideIn, splash,
  };
}
