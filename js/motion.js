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
  { name: 'sky', delay: 0, dur: 220 },
  { name: 'far', delay: 40, dur: 280 },
  { name: 'mid', delay: 90, dur: 280 },
  { name: 'near', delay: 140, dur: 280 },
  { name: 'title', delay: 150, dur: 260 },
  { name: 'menu', delay: 190, dur: 180, step: 40 },
  { name: 'echo', delay: 260, dur: 200 },
];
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
  function stopAmbient() {
    amb.forEach((a) => { try { a.cancel(); } catch (e) { /* gone */ } });
    amb = [];
    $$('[data-lyr]').forEach((e) => { if (e.style) e.style.willChange = ''; });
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
      // HOOK for the home-background redesign (research/motion-performance.md): the scene is built from separate layers in screens.js buildScene.
      // STATIC layers (sky, ground, tower rows) are never repainted: they only get transform/translate/opacity. ANIMATED layers are only the
      // ones listed below (parallax drift, beams, haze). A new effect = one more data-lyr or data-beam element plus one loop() call here;
      // transitions already stop every loop (run() calls stopAmbient) so nothing animates under a wipe. Check with: node dev/perf.mjs --gate
      // parallax drift: the far layer barely moves, the near one most (the layers are 108 percent wide, so the spare 4 percent each side hides the edges)
      [['far', 16, 40000], ['mid', 34, 32000], ['near', 58, 26000]].forEach(([n, d, ms]) => {
        const el = $('[data-lyr="' + n + '"]');
        if (el && el.style) el.style.willChange = 'transform';
        loop(el, [{ translate: d / 2 + 'px 0' }, { translate: -d / 2 + 'px 0' }], { duration: ms, direction: 'alternate' });
      });
      // searchlights sweep from the horizon; the halftone haze breathes
      $$('[data-beam]').forEach((el, i) => loop(el, [{ rotate: i ? '11deg' : '-10deg' }, { rotate: i ? '-12deg' : '12deg' }], { duration: 6400 + i * 2300, direction: 'alternate' }));
      loop($('[data-lyr="ht"]'), [{ opacity: 0.4 }, { opacity: 1 }], { duration: 3200, direction: 'alternate' });
      itemLoop($('.mi.cur'));
    } else if (screen === 'dash') {
      const cta = $('#dashActions .cta');
      loop(cta, [{ scale: '1' }, { scale: '1.035' }], { duration: 900, direction: 'alternate' });
      if (cta) loop($('.ping', cta), [{ scale: '1 1', opacity: 0.6 }, { scale: '1.08 1.32', opacity: 0 }], { duration: 1500, easing: 'ease-out' });
    }
  }
  // Select: a short shake (translate only, finite).
  function shake(el) {
    if (!ambientOn() || !el || typeof el.animate !== 'function') return;
    try { el.animate([{ translate: '0 0' }, { translate: '-7px 2px', offset: 0.2 }, { translate: '6px -2px', offset: 0.45 }, { translate: '-4px 1px', offset: 0.7 }, { translate: '0 0' }], { duration: 150, easing: 'ease-out' }); } catch (e) { /* a nicety */ }
  }
  // Dossier: on the briefing the case cards file in from the left one after another and each stamp slams on its card; the targets panel slides in.
  function dossier(st, base) {
    if (mode === 'calm' || !st || st.id !== 's-dash') return [];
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
      const P = (n) => ENTRANCE_PLAN.find((p) => p.name === n);
      const lyr = (n) => $('[data-lyr="' + n + '"]', st);
      const parts = [];
      // sky, halftone, ground and searchlights fade up; the three tower layers rise, far first
      [lyr('sky'), lyr('ht'), lyr('gnd'), ...$$('[data-beam]', st)].forEach((el) => parts.push(run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: P('sky').dur, delay: P('sky').delay, easing: 'linear' })));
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
      mode = m === 'calm' ? 'calm' : 'full';
      if (app) app.dataset.motion = mode;
      if (mode === 'calm') { stopAmbient(); item = []; } else if (was === 'calm') ambient(app && app.dataset ? app.dataset.screen : null);
    },
    enabled: hasAnimate,
    keyFor(kind) { return mode === 'calm' ? 'fade' : phone() && kind === 'zoom' ? 'wipe' : kind; },
    async run(kind, sf, st, ctx) {
      stopAmbient(); item = []; ambScreen = null; resetLayers(); skipped = false; stats.n = 0; // ambScreen null: a hover while leaving home starts nothing
      const key = this.keyFor(kind);
      await T[key](sf, st, ctx);
    },
    skip,
    cleanup: resetLayers,
    pop, slideIn, splash,
    ambient, stopAmbient: () => { stopAmbient(); item = []; ambScreen = null; }, shake,
    // the selected menu item changed (hover or focus): move its glint and jitter
    focusItem(el) { if (ambScreen === 'home') itemLoop(el); },
    // the tab is hidden or shown again: pause or resume the loops
    hidden(h) { amb.concat(item).forEach((a) => { try { h ? a.pause() : a.play(); } catch (e) { /* gone */ } }); },
  };
}
