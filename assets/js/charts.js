/* WebXcel charts - canvas renderer: column, bar, line, area, pie, doughnut, scatter, radar (+ stacked / smooth / labels / palettes) */
(function () {
'use strict';
const WX = window.WX, XL = window.XL;
WX.CHART_PALETTES = {
  excel: ['#217346', '#4caf80', '#f4b400', '#2b6cb0', '#e8590c', '#8e44ad', '#16a085', '#c0392b'],
  vivid: ['#4361ee', '#f72585', '#4cc9f0', '#ffb703', '#7209b7', '#06d6a0', '#fb5607', '#3a0ca3'],
  pastel: ['#8ecae6', '#ffb4a2', '#b8e0d2', '#cdb4db', '#ffd6a5', '#bde0fe', '#fdffb6', '#e5989b'],
  ocean: ['#03396c', '#005b96', '#6497b1', '#00a8cc', '#0c7b93', '#27496d', '#142850', '#7fc8f8'],
  sunset: ['#ff6b6b', '#ff9f1c', '#ffd166', '#ef476f', '#f78c6b', '#c44569', '#fa8231', '#b33771'],
  mono: ['#111827', '#374151', '#6b7280', '#9ca3af', '#d1d5db', '#4b5563', '#1f2937', '#e5e7eb'],
};
WX.CHART_TYPES = [['column', 'Column', 'colchart'], ['bar', 'Bar', 'barchart'], ['line', 'Line', 'linechart'], ['area', 'Area', 'areachart'], ['pie', 'Pie', 'piechart'], ['doughnut', 'Doughnut', 'donut'], ['scatter', 'Scatter', 'scatter'], ['radar', 'Radar', 'radar']];

/** extract categories + series from the chart range */
WX.chartData = function (book, o) {
  const g = WX.parseRange(o.range); if (!g) throw new Error('Invalid chart range');
  const si = o.sheet === undefined ? book.si : o.sheet;
  const vals = book.values(g, si); if (!vals.length) throw new Error('No data');
  const R = vals.length, C = vals[0].length;
  const isNum = v => typeof v === 'number';
  let hdrRow = o.hdrRow, hdrCol = o.hdrCol;
  if (hdrRow === undefined) hdrRow = R > 1 && vals[0].slice(1).some(v => typeof v === 'string') || (C === 1 && R > 1 && typeof vals[0][0] === 'string');
  if (hdrCol === undefined) hdrCol = C > 1 && vals.slice(hdrRow ? 1 : 0).every(r => !isNum(r[0]));
  if (o.type === 'scatter' && C > 1 && vals.slice(hdrRow ? 1 : 0).every(r => isNum(r[0]))) hdrCol = true;
  const rows = vals.slice(hdrRow ? 1 : 0), c0 = hdrCol ? 1 : 0;
  let cats = rows.map((r, i) => hdrCol ? (r[0] === null ? '' : XL.formatValue(r[0], book.styleAt(g.r1 + (hdrRow ? 1 : 0) + i, g.c1, si))) : String(i + 1));
  const series = [];
  if (o.byRow) {
    rows.forEach((r, i) => series.push({ name: hdrCol ? cats[i] : 'Row ' + (g.r1 + i + 1), vals: r.slice(c0).map(v => isNum(v) ? v : 0) }));
    cats = vals[0].slice(c0).map((v, j) => hdrRow ? String(v ?? '') : XL.colName(g.c1 + c0 + j));
  } else {
    for (let c = c0; c < C; c++) series.push({ name: hdrRow ? String(vals[0][c] ?? '') : 'Series ' + (c - c0 + 1), vals: rows.map(r => isNum(r[c]) ? r[c] : (typeof r[c] === 'string' && r[c] !== '' && !isNaN(r[c]) ? +r[c] : 0)) });
  }
  const xs = hdrCol && o.type === 'scatter' ? rows.map(r => isNum(r[0]) ? r[0] : 0) : null;
  return { cats, series: series.filter(s => s.vals.length), xs, fmt: book.styleAt(g.r1 + (hdrRow ? 1 : 0), g.c1 + c0, si) };
};

function niceScale(min, max, n) {
  if (min === max) { max = min + 1; if (min > 0) min = 0; }
  const span = max - min, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toPrecision(12));
  return { lo, hi, step, ticks };
}
function shortNum(v) { const a = Math.abs(v); if (a >= 1e9) return +(v / 1e9).toFixed(1) + 'B'; if (a >= 1e6) return +(v / 1e6).toFixed(1) + 'M'; if (a >= 1e4) return +(v / 1e3).toFixed(1) + 'k'; return String(+v.toFixed(2)); }
function fade(hex, a) { const h = hex.replace('#', ''); const n = h.length === 3 ? h.split('').map(x => x + x).join('') : h; return 'rgba(' + parseInt(n.slice(0, 2), 16) + ',' + parseInt(n.slice(2, 4), 16) + ',' + parseInt(n.slice(4, 6), 16) + ',' + a + ')'; }

WX.drawChart = function (g, o, w, h, book, T, z, prog) {
  z = Math.max(.6, z || 1); prog = prog === undefined ? 1 : prog;
  const dark = T.mode === 'dark', txt = dark ? '#d5dbe3' : '#4b5563', gridc = dark ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.08)';
  g.clearRect(0, 0, w, h);
  g.fillStyle = dark ? '#1f2630' : '#ffffff'; WX.roundRect(g, 0, 0, w, h, 12); g.fill();
  const D = WX.chartData(book, o), pal = WX.CHART_PALETTES[o.palette || 'excel'] || WX.CHART_PALETTES.excel;
  const fs = 11 * z, font = (b) => (b ? '600 ' : '400 ') + fs + 'px ' + T.font;
  let top = 12 * z;
  if (o.title !== '') { g.fillStyle = dark ? '#f1f5f9' : '#111827'; g.font = '700 ' + 14 * z + 'px ' + T.font; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(o.title || 'Chart', w / 2, top); top += 26 * z; }
  const showLegend = o.legend !== false && (D.series.length > 1 || ['pie', 'doughnut'].includes(o.type));
  const legendItems = ['pie', 'doughnut'].includes(o.type) ? D.cats : D.series.map(s => s.name);
  let bottom = h - 10 * z;
  if (showLegend) {
    g.font = font(); let lw = 0; legendItems.forEach(n => lw += g.measureText(n).width + 30 * z);
    if (['pie', 'doughnut'].includes(o.type) && w > 340 * z) { /* legend on the right handled below */ }
    else { let x = Math.max(10, (w - lw) / 2), y = h - 22 * z; legendItems.forEach((n, i) => { if (x + g.measureText(n).width + 24 * z > w - 6) return; g.fillStyle = pal[i % pal.length]; WX.roundRect(g, x, y + 2 * z, 10 * z, 10 * z, 3); g.fill(); g.fillStyle = txt; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(n, x + 15 * z, y); x += g.measureText(n).width + 30 * z; }); bottom = h - 30 * z; }
  }
  const t = o.type;
  const ease = x => 1 - Math.pow(1 - x, 3), pe = ease(prog);
  /* ---------- pie / doughnut ---------- */
  if (t === 'pie' || t === 'doughnut') {
    const s = D.series[0]; if (!s) return; const vals = s.vals.map(v => Math.max(0, v)), tot = vals.reduce((a, b) => a + b, 0) || 1;
    const rightLegend = showLegend && w > 340 * z, lgW = rightLegend ? 120 * z : 0;
    const cx = (w - lgW) / 2, cy = (top + bottom) / 2, R = Math.min((w - lgW) / 2 - 16 * z, (bottom - top) / 2 - 4 * z);
    let a0 = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a = v / tot * Math.PI * 2 * pe; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a0 + a); g.closePath(); g.fillStyle = pal[i % pal.length]; g.fill(); g.strokeStyle = dark ? '#1f2630' : '#fff'; g.lineWidth = 2; g.stroke();
      if (o.labels !== false && v / tot > .04 && pe > .95) { const m = a0 + a / 2, rr = t === 'pie' ? R * .62 : R * .8; g.fillStyle = '#fff'; g.font = font(true); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(Math.round(v / tot * 100) + '%', cx + Math.cos(m) * rr, cy + Math.sin(m) * rr); }
      a0 += a;
    });
    if (t === 'doughnut') { g.beginPath(); g.arc(cx, cy, R * .56, 0, 7); g.fillStyle = dark ? '#1f2630' : '#fff'; g.fill(); g.fillStyle = txt; g.font = '700 ' + 15 * z + 'px ' + T.font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(shortNum(tot), cx, cy - 4 * z); g.font = font(); g.fillText('Total', cx, cy + 12 * z); }
    if (rightLegend) { let y = cy - legendItems.length * 9 * z; legendItems.forEach((n, i) => { const x = w - lgW + 4; g.fillStyle = pal[i % pal.length]; WX.roundRect(g, x, y, 10 * z, 10 * z, 3); g.fill(); g.fillStyle = txt; g.font = font(); g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(String(n).slice(0, 14) + ' ' + Math.round(vals[i] / tot * 100) + '%', x + 15 * z, y - 1); y += 18 * z; }); }
    return;
  }
  /* ---------- radar ---------- */
  if (t === 'radar') {
    const n = D.cats.length; if (n < 3) { g.fillStyle = txt; g.fillText('Radar needs 3+ categories', 20, h / 2); return; }
    const cx = w / 2, cy = (top + bottom) / 2 + 6 * z, R = Math.min(w / 2 - 50 * z, (bottom - top) / 2 - 18 * z); const mx = Math.max(...D.series.flatMap(s => s.vals), 1);
    g.strokeStyle = gridc; g.lineWidth = 1; for (let k = 1; k <= 4; k++) { g.beginPath(); for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i % n * 2 * Math.PI / n; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * R * k / 4, cy + Math.sin(a) * R * k / 4); } g.stroke(); }
    D.cats.forEach((c, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); g.fillStyle = txt; g.font = font(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.slice(0, 10), cx + Math.cos(a) * (R + 16 * z), cy + Math.sin(a) * (R + 12 * z)); });
    D.series.forEach((s, k) => { g.beginPath(); s.vals.forEach((v, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n, r = R * v / mx * pe; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }); g.closePath(); g.fillStyle = fade(pal[k % pal.length], .22); g.fill(); g.strokeStyle = pal[k % pal.length]; g.lineWidth = 2; g.stroke(); });
    return;
  }
  /* ---------- cartesian ---------- */
  const horizontal = t === 'bar', stacked = !!o.stacked && ['column', 'bar', 'area'].includes(t);
  const left0 = 8 * z; let all = D.series.flatMap(s => s.vals);
  let mn = Math.min(0, ...all), mx = Math.max(...all, 0);
  if (stacked) { const n = D.cats.length; mx = 0; mn = 0; for (let i = 0; i < n; i++) { let pos = 0, neg = 0; D.series.forEach(s => { const v = s.vals[i] || 0; if (v >= 0) pos += v; else neg += v; }); mx = Math.max(mx, pos); mn = Math.min(mn, neg); } }
  if (t === 'scatter' && D.xs) { /* y axis from series */ }
  const sc = niceScale(mn, mx, 5);
  g.font = font(); const lblW = Math.max(...sc.ticks.map(v => g.measureText(shortNum(v)).width), 18) + 10 * z;
  const catW = horizontal ? Math.max(...D.cats.map(c => g.measureText(String(c).slice(0, 14)).width), 20) + 10 * z : 0;
  const plot = { x: left0 + (horizontal ? catW : lblW), y: top + 4 * z, w: 0, h: 0 };
  plot.w = w - plot.x - 16 * z; plot.h = bottom - plot.y - (horizontal ? 18 * z : 22 * z);
  if (plot.w < 40 || plot.h < 30) return;
  const val2 = v => horizontal ? plot.x + (v - sc.lo) / (sc.hi - sc.lo) * plot.w : plot.y + plot.h - (v - sc.lo) / (sc.hi - sc.lo) * plot.h;
  // grid + value axis
  g.lineWidth = 1; g.font = font(); g.fillStyle = txt;
  sc.ticks.forEach(v => { const p = val2(v); g.strokeStyle = v === 0 ? (dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.35)') : gridc; g.beginPath(); if (horizontal) { g.moveTo(p, plot.y); g.lineTo(p, plot.y + plot.h); } else { g.moveTo(plot.x, p); g.lineTo(plot.x + plot.w, p); } g.stroke(); if (horizontal) { g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(shortNum(v), p, plot.y + plot.h + 4 * z); } else { g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(shortNum(v), plot.x - 6 * z, p); } });
  const nC = D.cats.length || 1, band = (horizontal ? plot.h : plot.w) / nC;
  const catPos = i => (horizontal ? plot.y : plot.x) + band * (i + .5);
  // category labels
  if (t !== 'scatter') { g.fillStyle = txt; g.font = font(); const step = Math.max(1, Math.ceil(nC / Math.max(1, (horizontal ? plot.h / (16 * z) : plot.w / (46 * z))))); D.cats.forEach((c, i) => { if (i % step) return; if (horizontal) { g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(String(c).slice(0, 14), plot.x - 6 * z, catPos(i)); } else { g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(String(c).length > 9 && band < 60 * z ? String(c).slice(0, 8) + '…' : String(c), catPos(i), plot.y + plot.h + 6 * z); } }); }
  const S = D.series.length || 1;
  if (t === 'column' || t === 'bar') {
    const gap = band * .22, inner = band - gap * 2, bw = stacked ? inner : inner / S;
    D.series.forEach((s, k) => {
      const col = pal[k % pal.length];
      s.vals.forEach((v, i) => {
        let a, b;
        if (stacked) { let base = 0; for (let q = 0; q < k; q++) if ((D.series[q].vals[i] >= 0) === (v >= 0)) base += D.series[q].vals[i]; a = val2(base); b = val2(base + v * pe); } else { a = val2(0); b = val2(v * pe); }
        const off = stacked ? gap : gap + bw * k;
        let x, y, ww, hh;
        if (horizontal) { x = Math.min(a, b); y = plot.y + band * i + off; ww = Math.abs(b - a); hh = bw - 1; } else { x = plot.x + band * i + off; y = Math.min(a, b); ww = bw - 1; hh = Math.abs(b - a); }
        const gr = horizontal ? g.createLinearGradient(x, 0, x + ww, 0) : g.createLinearGradient(0, y, 0, y + hh); gr.addColorStop(0, col); gr.addColorStop(1, fade(col, .72)); g.fillStyle = o.flat ? col : gr;
        const rr = Math.min(5 * z, ww / 2, hh / 2); g.beginPath();
        if (horizontal) { g.moveTo(x, y); g.lineTo(x + ww - rr, y); g.quadraticCurveTo(x + ww, y, x + ww, y + rr); g.lineTo(x + ww, y + hh - rr); g.quadraticCurveTo(x + ww, y + hh, x + ww - rr, y + hh); g.lineTo(x, y + hh); }
        else { g.moveTo(x, y + hh); g.lineTo(x, y + rr); g.quadraticCurveTo(x, y, x + rr, y); g.lineTo(x + ww - rr, y); g.quadraticCurveTo(x + ww, y, x + ww, y + rr); g.lineTo(x + ww, y + hh); }
        g.closePath(); g.fill();
        if (o.labels && pe > .95 && !stacked) { g.fillStyle = txt; g.font = font(true); g.textAlign = 'center'; g.textBaseline = horizontal ? 'middle' : 'bottom'; if (horizontal) { g.textAlign = 'left'; g.fillText(shortNum(v), x + ww + 4, y + hh / 2); } else g.fillText(shortNum(v), x + ww / 2, y - 2); }
      });
    });
  } else if (t === 'line' || t === 'area' || t === 'scatter') {
    const px = (i) => t === 'scatter' && D.xs ? plot.x + (D.xs[i] - Math.min(...D.xs)) / ((Math.max(...D.xs) - Math.min(...D.xs)) || 1) * plot.w * .94 + plot.w * .03 : catPos(i);
    D.series.forEach((s, k) => {
      const col = pal[k % pal.length]; const pts = s.vals.map((v, i) => [px(i), plot.y + plot.h - ((v * pe) - sc.lo) / (sc.hi - sc.lo) * plot.h]);
      if (t === 'scatter') { pts.forEach(p => { g.fillStyle = fade(col, .75); g.beginPath(); g.arc(p[0], p[1], 4.5 * z, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke(); }); return; }
      const path = () => { g.beginPath(); pts.forEach((p, i) => { if (!i) g.moveTo(p[0], p[1]); else if (o.smooth) { const q = pts[i - 1], mx2 = (q[0] + p[0]) / 2; g.bezierCurveTo(mx2, q[1], mx2, p[1], p[0], p[1]); } else g.lineTo(p[0], p[1]); }); };
      if (t === 'area') {
        if (stacked && k > 0) { /* stacked area: offset by previous */ }
        path(); g.lineTo(pts[pts.length - 1][0], val2(0)); g.lineTo(pts[0][0], val2(0)); g.closePath(); const gr = g.createLinearGradient(0, plot.y, 0, plot.y + plot.h); gr.addColorStop(0, fade(col, .55)); gr.addColorStop(1, fade(col, .04)); g.fillStyle = gr; g.fill();
      }
      path(); g.strokeStyle = col; g.lineWidth = 2.5 * z; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
      pts.forEach((p, i) => { g.fillStyle = dark ? '#1f2630' : '#fff'; g.beginPath(); g.arc(p[0], p[1], 3.6 * z, 0, 7); g.fill(); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); if (o.labels && pe > .95) { g.fillStyle = txt; g.font = font(true); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(shortNum(s.vals[i]), p[0], p[1] - 7); } });
    });
  }
  // axes titles
  if (o.xTitle) { g.fillStyle = txt; g.font = font(true); g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(o.xTitle, plot.x + plot.w / 2, bottom + 4 * z); }
};
})();
