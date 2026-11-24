// Hand-written SVG chart of the cumulative relative lift per day with its 95 percent interval. Numbers come from the scenario only.
// Layout (SVG units, viewBox 320 x 196): label strip on top (the "today" box), plot in the middle, x tick labels and the x title below it, y tick labels
// and the rotated y title to the left. Nothing is drawn on the line or the band except the dot. All text is one size (CSS, 15 units) so the 12 px
// rendered GATE in dev/clickthrough.mjs covers every label.
const f1 = (x) => (Math.round(x * 10) / 10).toString();
const pct = (x) => { const r = Math.round(Math.abs(x)); return (r === 0 ? '' : x > 0 ? '+' : '-') + r + '%'; };
// estimated text width in SVG units at 15 units (a little wide on purpose; dev/clickthrough.mjs measures the real one)
const tw = (s, bold) => s.length * (bold ? 8.2 : 7.5);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function chartSummary(sc) {
  const [lift, hw] = sc.daily[sc.daily.length - 1];
  return 'Cumulative relative lift by day with its 95 percent interval. Day ' + sc.daysRun + ' of ' + sc.plannedDays + ': ' + lift.toFixed(2) + ' percent, interval ' + (lift - hw).toFixed(2) + ' to ' + (lift + hw).toFixed(2) + ' percent.';
}

export function chartGeometry(sc) {
  const W = 320, H = 196, X0 = 64, X1 = 304, YT = 34, YB = 140;
  const D = sc.daily;
  const lo = Math.min(0, ...D.map(([l, h]) => l - h));
  const hi = Math.max(0, ...D.map(([l, h]) => l + h));
  const span = hi - lo || 1;
  const x = (d) => X0 + (d / sc.plannedDays) * (X1 - X0);
  const y = (v) => YB - ((v - lo) / span) * (YB - YT);
  const line = D.map(([l], i) => [x(i + 1), y(l)]);
  const up = D.map(([l, h], i) => [x(i + 1), y(l + h)]);
  const dn = D.map(([l, h], i) => [x(i + 1), y(l - h)]).reverse();
  const [lx, ly] = line[line.length - 1];
  // the "today" label: a box in the strip above the plot, centred over the dot and kept inside the chart, tied to the dot by a short leader
  const text = 'today ' + pct(D[D.length - 1][0]);
  const lw = tw(text, true) + 16, lh = 20;
  const label = { x: clamp(lx - lw / 2, X0, W - 2 - lw), y: 4, w: lw, h: lh, text, cx: lx, cy: ly };
  // x ticks: planned end first, then today, then day 1; a tick closer than 24 units to a kept one is dropped
  const ticks = [];
  for (const v of [sc.plannedDays, D.length, 1]) {
    if (ticks.some((t) => t.v === v || Math.abs(t.x - x(v)) < 24)) continue;
    const w = tw(String(v));
    ticks.push({ v, x: x(v), y: YB + 18, box: { x: x(v) - w / 2, y: YB + 6, w, h: 16 } });
  }
  // y tick labels, left of the y axis: 0%, then the top and the bottom of the range when 17 units or more from every kept one
  const yTicks = [];
  for (const v of [0, hi, lo]) {
    const yy = y(v);
    if (yTicks.some((t) => Math.abs(t.y - yy) < 17)) continue;
    const t = pct(v), w = tw(t);
    yTicks.push({ text: t, y: yy, ty: yy + 5, box: { x: X0 - 6 - w, y: yy - 8, w, h: 16 } });
  }
  const yMid = (YT + YB) / 2, yw = tw('Lift vs control');
  const yTitle = { text: 'Lift vs control', x: 16, y: yMid, box: { x: 4, y: yMid - yw / 2, w: 14, h: yw } };
  const xTitle = { text: 'Day of test', x: (X0 + X1) / 2, y: 186, box: { x: (X0 + X1) / 2 - tw('Day of test') / 2, y: 174, w: tw('Day of test'), h: 16 } };
  return { W, H, X0, X1, YT, YB, line, band: up.concat(dn), y0: y(0), label, ticks, yTicks, yTitle, xTitle };
}

export function buildChart(sc) {
  const g = chartGeometry(sc);
  const pts = (a) => a.map(([px, py]) => f1(px) + ',' + f1(py)).join(' ');
  const lb = g.label;
  const parts = [
    '<svg class="chart" viewBox="0 0 ' + g.W + ' ' + g.H + '" role="img" aria-label="' + chartSummary(sc) + '">',
    '<polygon points="' + pts(g.band) + '" fill="var(--k15)"/>',
    '<line class="base" x1="' + g.X0 + '" y1="' + f1(g.y0) + '" x2="' + g.X1 + '" y2="' + f1(g.y0) + '" stroke="var(--black)" stroke-width="1" stroke-dasharray="4 3"/>',
    '<line class="ax" x1="' + g.X0 + '" y1="' + g.YT + '" x2="' + g.X0 + '" y2="' + g.YB + '" stroke="var(--black)" stroke-width="1.5"/>',
    '<line class="ax" x1="' + g.X0 + '" y1="' + g.YB + '" x2="' + g.X1 + '" y2="' + g.YB + '" stroke="var(--black)" stroke-width="1.5"/>',
    '<line class="end" x1="' + g.X1 + '" y1="' + g.YT + '" x2="' + g.X1 + '" y2="' + g.YB + '" stroke="var(--black)" stroke-width="1.5" stroke-dasharray="3 3"/>',
    '<polyline points="' + pts(g.line) + '" fill="none" stroke="var(--black)" stroke-width="3"/>',
    '<line class="ld" x1="' + f1(lb.cx) + '" y1="' + (lb.y + lb.h) + '" x2="' + f1(lb.cx) + '" y2="' + f1(Math.max(lb.y + lb.h, lb.cy - 6)) + '" stroke="var(--black)" stroke-width="1.5"/>',
    '<circle cx="' + f1(lb.cx) + '" cy="' + f1(lb.cy) + '" r="6" fill="var(--hue)" stroke="var(--black)" stroke-width="2"/>',
    '<rect class="tdb" x="' + f1(lb.x) + '" y="' + lb.y + '" width="' + f1(lb.w) + '" height="' + lb.h + '" fill="var(--white)" stroke="var(--black)" stroke-width="2"/>',
    '<text class="bd td" x="' + f1(lb.x + lb.w / 2) + '" y="' + (lb.y + 15) + '" text-anchor="middle">' + lb.text + '</text>',
  ];
  for (const t of g.yTicks) parts.push('<text x="' + (g.X0 - 6) + '" y="' + f1(t.ty) + '" text-anchor="end">' + t.text + '</text>');
  for (const t of g.ticks) parts.push('<text x="' + f1(t.x) + '" y="' + t.y + '" text-anchor="middle">' + t.v + '</text>');
  parts.push('<text class="ttl" x="' + g.xTitle.x + '" y="' + g.xTitle.y + '" text-anchor="middle">' + g.xTitle.text + '</text>');
  parts.push('<text class="ttl" x="' + g.yTitle.x + '" y="' + g.yTitle.y + '" text-anchor="middle" transform="rotate(-90 ' + g.yTitle.x + ' ' + g.yTitle.y + ')">' + g.yTitle.text + '</text>');
  parts.push('</svg>');
  return parts.join('');
}
