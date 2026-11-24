// Chart layout as pure geometry (no browser). The rendered check (text against the real line, band and axes at 4 widths) is dev/clickthrough.mjs.
// Text widths here are an ESTIMATE (7.5 units per character at 15 units, 8.2 bold), deliberately a little wide; the browser audit measures the real ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chartGeometry, buildChart, chartSummary } from '../js/chart.js';

const here = dirname(fileURLToPath(import.meta.url));
const scenarios = JSON.parse(readFileSync(join(here, '..', 'data', 'scenarios.json'), 'utf8'));

const inRect = (r, p) => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
function inPoly(poly, p) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segHitsRect(a, b, r) {
  // sample the segment densely: a 0.5 unit step is far below the 15 unit label size
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
  for (let i = 0; i <= n; i++) if (inRect(r, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return true;
  return false;
}
const rectHitsPoly = (r, poly) => {
  const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h], [r.x + r.w / 2, r.y + r.h / 2]];
  if (corners.some((c) => inPoly(poly, c)) || poly.some((p) => inRect(r, p))) return true;
  for (let i = 0; i < poly.length; i++) if (segHitsRect(poly[i], poly[(i + 1) % poly.length], r)) return true;
  return false;
};
const grow = (r, k) => ({ x: r.x - k, y: r.y - k, w: r.w + 2 * k, h: r.h + 2 * k });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('chart: both axes carry a title, in the same small size as every other chart label', () => {
  const s = buildChart(scenarios[2]);
  assert.match(s, />Day of test</);
  assert.match(s, />Lift vs control</);
  assert.ok(!/font-size/.test(s), 'text size comes from the one CSS rule, so the 12 px rendered GATE covers every label');
  assert.match(chartSummary(scenarios[2]), /^Cumulative relative lift by day/);
});

test('chart: the "today" label box is clear of the line, the grey band and the axes for all 37 scenarios', () => {
  for (const sc of scenarios) {
    const g = chartGeometry(sc);
    const box = grow(g.label, 1);
    for (let i = 0; i < g.line.length - 1; i++) assert.ok(!segHitsRect(g.line[i], g.line[i + 1], box), `day ${sc.day}: label on the line`);
    assert.ok(!rectHitsPoly(box, g.band), `day ${sc.day}: label on the band`);
    assert.ok(box.x >= 0 && box.x + box.w <= g.W && box.y >= 0 && box.y + box.h <= g.YT, `day ${sc.day}: label inside the strip above the plot`);
    assert.ok(!hit(box, { x: g.X1 - 1, y: g.YT - 2, w: 2, h: g.YB - g.YT + 4 }), `day ${sc.day}: label on the planned-end line`);
  }
});

test('chart: tick labels sit below the x axis, clear of each other (24 units), of the baseline and of the x title; y labels sit left of the y axis', () => {
  for (const sc of scenarios) {
    const g = chartGeometry(sc);
    assert.ok(g.ticks.length >= 2, `day ${sc.day}: at least first and planned end`);
    for (const t of g.ticks) {
      assert.ok(t.box.y > g.YB + 2, `day ${sc.day}: tick ${t.v} below the x axis`);
      assert.ok(t.box.x >= 0 && t.box.x + t.box.w <= g.W, `day ${sc.day}: tick ${t.v} inside the chart`);
      assert.ok(!hit(t.box, g.xTitle.box), `day ${sc.day}: tick ${t.v} on the x title`);
    }
    for (let i = 0; i < g.ticks.length; i++) for (let j = i + 1; j < g.ticks.length; j++) assert.ok(Math.abs(g.ticks[i].x - g.ticks[j].x) >= 24, `day ${sc.day}: ticks ${g.ticks[i].v} and ${g.ticks[j].v} too close`);
    const all = [...g.yTicks, g.yTitle];
    for (const t of g.yTicks) assert.ok(t.box.x + t.box.w <= g.X0 - 2, `day ${sc.day}: y label ${t.text} left of the axis`);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!hit(all[i].box, all[j].box), `day ${sc.day}: y labels ${all[i].text} and ${all[j].text} collide`);
    assert.ok(g.yTitle.box.x >= 0 && g.xTitle.box.y + g.xTitle.box.h <= g.H, `day ${sc.day}: axis titles inside the viewBox`);
  }
});

test('chart: the zero label is always present and the data fit inside the plot', () => {
  for (const sc of scenarios) {
    const g = chartGeometry(sc);
    assert.ok(g.yTicks.some((t) => t.text === '0%'), `day ${sc.day}: 0% label`);
    for (const p of g.line.concat(g.band)) assert.ok(p[0] >= g.X0 && p[0] <= g.X1 + 0.01 && p[1] >= g.YT - 0.01 && p[1] <= g.YB + 0.01, `day ${sc.day}: point outside the plot`);
  }
});

test('chart: the "today" label never prints a signed zero', () => {
  const base = scenarios[2];
  for (const last of [0.3, -0.3, 0, -0.49, 0.49, 2, -2]) {
    const sc = { ...base, daily: [...base.daily.slice(0, -1), [last, 0.5]] };
    const t = chartGeometry(sc).label.text;
    if (Math.abs(last) < 0.5) assert.equal(t, 'today 0%', 'last ' + last);
    else assert.equal(t, 'today ' + (last > 0 ? '+' : '-') + '2%', 'last ' + last);
  }
});
