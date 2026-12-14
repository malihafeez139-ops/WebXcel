/* WebXcel grid: canvas renderer, selection, in-cell editing, formula point-mode, fill handle, floating objects */
(function () {
'use strict';
const WX = window.WX, XL = window.XL, h = WX.h;
const HW = 52, HH = 26;
const REFCOLORS = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#70ad47', '#9e480e', '#7030a0', '#e83e8c'];

class Grid {
  constructor(root, book, ed) {
    this.root = root; this.book = book; this.ed = ed; this.z = 1;
    this.vp = h('div', { class: 'viewport', tabindex: '0', role: 'grid', 'aria-label': 'Spreadsheet grid' });
    this.sizer = h('div', { class: 'sizer' });
    this.stage = h('div', { class: 'stage' });
    this.cv = h('canvas'); this.stage.append(this.cv);
    this.ov = h('div', { class: 'overlay' }); this.stage.append(this.ov);
    this.objLayer = h('div', { style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none' } });
    this.selLayer = h('div', { style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none' } });
    this.ov.append(this.objLayer, this.selLayer);
    this.vp.append(this.sizer, this.stage); root.append(this.vp);
    this.ctx = this.cv.getContext('2d');
    this.sel = { ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], r: 0, c: 0, ar: 0, ac: 0 };
    this.editing = null; this.copyMarq = null; this.peers = []; this.hover = null; this.rects = {};
    this.fmtPaint = null; this.findHits = new Set(); this.selObj = null; this.cache = {};
    this.listeners = {};
    this.readTheme();
    this.geo();
    this.bind();
    new ResizeObserver(() => this.resize()).observe(this.vp);
    this.resize();
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, a, b) { (this.listeners[ev] || []).forEach(f => f(a, b)); }
  get s() { return this.book.sheet; }

  /* ---------- theme ---------- */
  readTheme() {
    const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
    this.T = { bg: g('--surface'), hdr: g('--hdr'), hdrText: g('--hdr-text'), grid: g('--grid'), text: g('--text'), accent: g('--accent'), accentL: g('--accent-l'), border: g('--border2'), font: g('--gridfont') || 'Inter, sans-serif', mode: document.documentElement.dataset.mode, surface2: g('--surface2') };
    const d = document.documentElement.dataset;
    this.gridStyle = d.grid; this.zebra = d.zebra === 'on'; this.cross = d.cross === 'on'; this.hdrStyle = d.header; this.density = d.density;
    this.minRowH = d.density === 'compact' ? 20 : d.density === 'spacious' ? 30 : 24;
  }

  /* ---------- geometry ---------- */
  geo() {
    const s = this.s, bk = this.book, R = WX.ROWS, C = WX.COLS;
    this.colX = new Float64Array(C + 1); this.rowY = new Float64Array(R + 1);
    const hc = new Set(s.hc), hr = new Set(s.hr), fh = bk.filterRows.get(bk.si) || new Set();
    const dh = this.density === 'compact' ? 20 : this.density === 'spacious' ? 30 : 24;
    for (let c = 0; c < C; c++) this.colX[c + 1] = this.colX[c] + (hc.has(c) ? 0 : (s.colW[c] != null ? s.colW[c] : WX.DEF_W));
    for (let r = 0; r < R; r++) this.rowY[r + 1] = this.rowY[r] + ((hr.has(r) || fh.has(r)) ? 0 : (s.rowH[r] != null ? s.rowH[r] : dh));
    this.dh = dh;
    const fr = s.frozen.r || 0, fc = s.frozen.c || 0;
    this.fW = this.colX[fc]; this.fH = this.rowY[fr];
    this.sizerW = HW + this.colX[C] * this.z; this.sizerH = HH + this.rowY[R] * this.z;
    this.sizer.style.width = this.sizerW + 'px'; this.sizer.style.height = this.sizerH + 'px';
  }
  resize() {
    const w = this.vp.clientWidth, h2 = this.vp.clientHeight, dpr = window.devicePixelRatio || 1;
    this.W = w; this.H = h2;
    this.cv.width = w * dpr; this.cv.height = h2 * dpr; this.cv.style.width = w + 'px'; this.cv.style.height = h2 + 'px';
    this.ov.style.width = w + 'px'; this.ov.style.height = h2 + 'px'; this.dpr = dpr;
    this.draw();
  }
  setZoom(z) {
    z = Math.max(.4, Math.min(3, z));
    const anchor = this.cellAtScreen(this.W / 2, this.H / 2);
    this.z = z; this.geo(); this.draw();
    if (anchor) this.scrollToCell(anchor.r, anchor.c, true);
    this.emit('zoom', z);
  }
  /** x/y (screen px inside viewport) of column left edge / row top edge */
  colLeft(c) {
    const s = this.s, fc = s.frozen.c || 0, z = this.z;
    return c < fc ? HW + this.colX[c] * z : HW + (this.fW + this.colX[c] - this.colX[fc]) * z - this.vp.scrollLeft;
  }
  rowTop(r) {
    const s = this.s, fr = s.frozen.r || 0, z = this.z;
    return r < fr ? HH + this.rowY[r] * z : HH + (this.fH + this.rowY[r] - this.rowY[fr]) * z - this.vp.scrollTop;
  }
  /** column index at screen x (below header), -1 if in header band */
  colAt(x) {
    const s = this.s, fc = s.frozen.c || 0, z = this.z;
    if (x < HW) return -1;
    const rel = (x - HW) / z;
    if (rel < this.fW) return this.bs(this.colX, rel, 0, fc);
    const v = (x - HW - this.fW * z + this.vp.scrollLeft) / z + this.colX[fc];
    return this.bs(this.colX, v, fc, WX.COLS);
  }
  rowAt(y) {
    const s = this.s, fr = s.frozen.r || 0, z = this.z;
    if (y < HH) return -1;
    const rel = (y - HH) / z;
    if (rel < this.fH) return this.bs(this.rowY, rel, 0, fr);
    const v = (y - HH - this.fH * z + this.vp.scrollTop) / z + this.rowY[fr];
    return this.bs(this.rowY, v, fr, WX.ROWS);
  }
  bs(arr, v, lo, hi) { // largest i in [lo,hi-1] with arr[i] <= v, skipping zero-size
    let a = lo, b = hi - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (arr[m] <= v) a = m; else b = m - 1; }
    while (a < hi - 1 && arr[a + 1] === arr[a] && arr[a + 1] <= v) a++;
    return a;
  }
  cellAtScreen(x, y) { const c = this.colAt(x), r = this.rowAt(y); if (c < 0 || r < 0) return null; return { r, c }; }
  cellRect(r, c) { const w = (this.colX[c + 1] - this.colX[c]) * this.z, hh = (this.rowY[r + 1] - this.rowY[r]) * this.z; return { x: this.colLeft(c), y: this.rowTop(r), w, h: hh }; }
  rangeRect(g) { const a = this.cellRect(g.r1, g.c1); const bx = this.colLeft(g.c2) + (this.colX[g.c2 + 1] - this.colX[g.c2]) * this.z, by = this.rowTop(g.r2) + (this.rowY[g.r2 + 1] - this.rowY[g.r2]) * this.z; return { x: a.x, y: a.y, w: bx - a.x, h: by - a.y }; }
  scrollToCell(r, c, center) {
    const s = this.s, fr = s.frozen.r || 0, fc = s.frozen.c || 0, z = this.z, vp = this.vp;
    if (c >= fc) {
      const l = (this.colX[c] - this.colX[fc]) * z, rr = (this.colX[c + 1] - this.colX[fc]) * z, vw = this.W - HW - this.fW * z;
      if (center) vp.scrollLeft = Math.max(0, l - vw / 2 + (rr - l) / 2);
      else if (l < vp.scrollLeft) vp.scrollLeft = l; else if (rr > vp.scrollLeft + vw) vp.scrollLeft = rr - vw;
    }
    if (r >= fr) {
      const t = (this.rowY[r] - this.rowY[fr]) * z, b = (this.rowY[r + 1] - this.rowY[fr]) * z, vh = this.H - HH - this.fH * z;
      if (center) vp.scrollTop = Math.max(0, t - vh / 2 + (b - t) / 2);
      else if (t < vp.scrollTop) vp.scrollTop = t; else if (b > vp.scrollTop + vh) vp.scrollTop = b - vh;
    }
  }

  /* ---------- selection ---------- */
  setSel(r, c, extend, add) {
    r = Math.max(0, Math.min(WX.ROWS - 1, r)); c = Math.max(0, Math.min(WX.COLS - 1, c));
    const S = this.sel;
    if (extend) {
      let g = WX.rng(S.ar, S.ac, r, c);
      // expand to include merges
      let ch = true; while (ch) { ch = false; for (const m of this.s.merges) if (m.r1 <= g.r2 && m.r2 >= g.r1 && m.c1 <= g.c2 && m.c2 >= g.c1 && (m.r1 < g.r1 || m.r2 > g.r2 || m.c1 < g.c1 || m.c2 > g.c2)) { g = WX.rng(Math.min(g.r1, m.r1), Math.min(g.c1, m.c1), Math.max(g.r2, m.r2), Math.max(g.c2, m.c2)); ch = true; } }
      S.ranges[S.ranges.length - 1] = g; S.r2c = { r, c };
    } else {
      const m = this.book.mergeAt(r, c);
      const g = m ? Object.assign({}, m) : { r1: r, c1: c, r2: r, c2: c };
      if (add) S.ranges.push(g); else S.ranges = [g];
      S.r = m ? m.r1 : r; S.c = m ? m.c1 : c; S.ar = S.r; S.ac = S.c; S.r2c = null;
    }
    this.afterSel();
  }
  selectRange(g, activeR, activeC) { const S = this.sel; S.ranges = [Object.assign({}, g)]; S.r = activeR === undefined ? g.r1 : activeR; S.c = activeC === undefined ? g.c1 : activeC; S.ar = g.r1; S.ac = g.c1; this.afterSel(); }
  afterSel() { this.fmtPaintApply(); this.draw(); this.emit('select'); }
  active() { return { r: this.sel.r, c: this.sel.c }; }
  primary() { return this.sel.ranges[this.sel.ranges.length - 1]; }
  selectAll() { this.selectRange(WX.rng(0, 0, WX.ROWS - 1, WX.COLS - 1), this.sel.r, this.sel.c); }
  isWholeCol(g) { return g.r1 === 0 && g.r2 === WX.ROWS - 1; }
  isWholeRow(g) { return g.c1 === 0 && g.c2 === WX.COLS - 1; }
  move(dr, dc, extend) {
    const S = this.sel; let r, c;
    if (extend) { const e = S.r2c || { r: this.primary().r2 === S.ar ? this.primary().r1 : this.primary().r2, c: this.primary().c2 === S.ac ? this.primary().c1 : this.primary().c2 }; r = e.r + dr; c = e.c + dc; }
    else { const m = this.book.mergeAt(S.r, S.c); r = (dr > 0 && m ? m.r2 : S.r) + dr; c = (dc > 0 && m ? m.c2 : S.c) + dc; }
    // skip hidden
    while (r >= 0 && r < WX.ROWS && this.rowY[r + 1] === this.rowY[r] && dr) r += dr;
    while (c >= 0 && c < WX.COLS && this.colX[c + 1] === this.colX[c] && dc) c += dc;
    this.setSel(r, c, extend); this.scrollToCell(Math.max(0, Math.min(WX.ROWS - 1, r)), Math.max(0, Math.min(WX.COLS - 1, c)));
  }
  jump(dr, dc, extend) { // ctrl+arrow
    const S = this.sel, bk = this.book; let r = extend && S.r2c ? S.r2c.r : S.r, c = extend && S.r2c ? S.r2c.c : S.c;
    const has = (rr, cc) => { const x = bk.cell(rr, cc); return x && x.v !== undefined && x.v !== ''; };
    const inb = (rr, cc) => rr >= 0 && cc >= 0 && rr < WX.ROWS && cc < WX.COLS;
    let nr = r + dr, nc = c + dc;
    if (!inb(nr, nc)) return;
    if (has(r, c) && has(nr, nc)) { while (inb(nr + dr, nc + dc) && has(nr + dr, nc + dc)) { nr += dr; nc += dc; } }
    else { while (inb(nr, nc) && !has(nr, nc)) { if (!inb(nr + dr, nc + dc)) break; nr += dr; nc += dc; } }
    this.setSel(nr, nc, extend); this.scrollToCell(nr, nc);
  }

  /* ---------- conditional formatting ---------- */
  prepCF() {
    const key = this.book.version + ':' + this.book.si + ':' + JSON.stringify(this.s.cf).length;
    if (this.cfKey === key) return this.cfRules;
    this.cfKey = key; const bk = this.book, rules = [];
    (this.s.cf || []).forEach(rule => {
      const g = WX.parseRange(rule.range); if (!g) return;
      const R = { rule, g };
      if (['scale', 'bar', 'icons', 'top', 'bottom', 'above', 'below', 'dup', 'unique'].includes(rule.type)) {
        const vals = []; for (let r = g.r1; r <= Math.min(g.r2, bk.usedRows() + 1); r++) for (let c = g.c1; c <= g.c2; c++) { const v = bk.value(r, c); if (typeof v === 'number') vals.push(v); else if (v !== null && (rule.type === 'dup' || rule.type === 'unique')) vals.push(String(v)); }
        const nums = vals.filter(v => typeof v === 'number'); R.min = nums.length ? Math.min(...nums) : 0; R.max = nums.length ? Math.max(...nums) : 0; R.avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
        if (rule.type === 'top' || rule.type === 'bottom') { const s = nums.slice().sort((a, b) => rule.type === 'top' ? b - a : a - b); R.cut = s[Math.min(s.length, Math.max(1, +rule.v1 || 10)) - 1]; }
        if (rule.type === 'dup' || rule.type === 'unique') { R.cnt = new Map(); vals.forEach(v => R.cnt.set(v, (R.cnt.get(v) || 0) + 1)); }
      }
      rules.push(R);
    });
    this.cfRules = rules; return rules;
  }
  cfAt(r, c, v) {
    const rules = this.cfRules || this.prepCF(); if (!rules.length) return null;
    let out = null;
    for (const R of rules) {
      const g = R.g; if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2) continue;
      const q = R.rule, n1 = parseFloat(q.v1), n2 = parseFloat(q.v2), isN = typeof v === 'number';
      let hit = false;
      switch (q.type) {
        case 'gt': hit = isN && v > n1; break; case 'lt': hit = isN && v < n1; break; case 'ge': hit = isN && v >= n1; break; case 'le': hit = isN && v <= n1; break;
        case 'eq': hit = isN ? v === n1 : String(v).toLowerCase() === String(q.v1).toLowerCase(); break; case 'ne': hit = isN ? v !== n1 : String(v).toLowerCase() !== String(q.v1).toLowerCase(); break;
        case 'between': hit = isN && v >= Math.min(n1, n2) && v <= Math.max(n1, n2); break;
        case 'text': hit = v !== null && String(v).toLowerCase().includes(String(q.v1).toLowerCase()); break;
        case 'begins': hit = v !== null && String(v).toLowerCase().startsWith(String(q.v1).toLowerCase()); break;
        case 'blank': hit = v === null || v === ''; break; case 'noblank': hit = v !== null && v !== '';
          break; case 'error': hit = XL.isErr(v); break;
        case 'dup': hit = v !== null && R.cnt.get(isN ? v : String(v)) > 1; break; case 'unique': hit = v !== null && R.cnt.get(isN ? v : String(v)) === 1; break;
        case 'top': hit = isN && v >= R.cut; break; case 'bottom': hit = isN && v <= R.cut; break; case 'above': hit = isN && v > R.avg; break; case 'below': hit = isN && v < R.avg; break;
        case 'formula': { try { const f = XL.shiftFormula(String(q.v1).replace(/^=/, '='), r - g.r1, c - g.c1); const tmp = this.book.calc; hit = !!this._evalExpr(f, r, c); } catch (e) { hit = false; } break; }
        case 'scale': if (isN) { const t = R.max === R.min ? 0 : (v - R.min) / (R.max - R.min); out = Object.assign(out || {}, { bg: lerp3(q.colors || ['#f8696b', '#ffeb84', '#63be7b'], t, q.two) }); } break;
        case 'bar': if (isN) { const t = R.max === R.min ? 1 : (v - Math.min(0, R.min)) / (R.max - Math.min(0, R.min)); out = Object.assign(out || {}, { bar: { t: Math.max(0, Math.min(1, t)), color: q.color || '#4f9cf0' } }); } break;
        case 'icons': if (isN) { const t = R.max === R.min ? 1 : (v - R.min) / (R.max - R.min); out = Object.assign(out || {}, { icon: { set: q.set || 'tl', i: t >= 2 / 3 ? 2 : t >= 1 / 3 ? 1 : 0 } }); } break;
      }
      if (hit && q.fmt) { out = Object.assign(out || {}, q.fmt); if (q.stop) break; }
    }
    return out;
  }
  _evalExpr(f, r, c) { const bk = this.book; const si = bk.si; const wb = bk.d; const calc = new XL.Calc(wb); const tmpKey = '\u0000cf'; const sh = bk.sheet; const old = sh.cells[r + ',' + c]; return (() => { const ast = XL.parse(f.slice(1)); const ctx = { cur: { r, c, si }, ev: n => calc.ev(n, ctx, si), range: (a, b, c2, d, e, sn) => calc.rangeVal(si, b, c2, d, e, sn) }; const v = calc.ev(ast, ctx, si); return Array.isArray(v) ? v[0][0] : v; })(); }

  /* ---------- drawing ---------- */
  draw() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this._draw(); });
  }
  drawNow() { this._draw(); }
  _draw() {
    if (!this.W) return;
    const ctx = this.ctx, T = this.T, z = this.z, s = this.s, bk = this.book, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = T.bg; ctx.fillRect(0, 0, this.W, this.H);
    const fr = s.frozen.r || 0, fc = s.frozen.c || 0;
    this.prepCF();
    // visible ranges
    const c0 = this.colAt(HW + this.fW * z + 1), c1 = Math.min(WX.COLS - 1, this.colAt(this.W - 1));
    const r0 = this.rowAt(HH + this.fH * z + 1), r1 = Math.min(WX.ROWS - 1, this.rowAt(this.H - 1));
    this.vis = { c0, c1, r0, r1 };
    const regions = [
      { rs: r0, re: r1, cs: c0, ce: c1, x: HW + this.fW * z, y: HH + this.fH * z },
      { rs: 0, re: fr - 1, cs: c0, ce: c1, x: HW + this.fW * z, y: HH },
      { rs: r0, re: r1, cs: 0, ce: fc - 1, x: HW, y: HH + this.fH * z },
      { rs: 0, re: fr - 1, cs: 0, ce: fc - 1, x: HW, y: HH },
    ];
    this.pendingText = [];
    for (const R of regions) {
      if (R.re < R.rs || R.ce < R.cs) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(R.x, R.y, this.W - R.x, this.H - R.y);
      // clip frozen regions to their own size
      const wClip = (R.cs === 0 && fc) ? this.fW * z : this.W - R.x, hClip = (R.rs === 0 && fr) ? this.fH * z : this.H - R.y;
      ctx.rect(0, 0, 0, 0); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(R.x, R.y, wClip, hClip); ctx.clip();
      this.drawRegion(R);
      ctx.restore();
    }
    // frozen divider
    ctx.strokeStyle = T.accent; ctx.lineWidth = 1.5;
    if (fc) { const x = HW + this.fW * z; ctx.beginPath(); ctx.moveTo(x, HH); ctx.lineTo(x, this.H); ctx.stroke(); }
    if (fr) { const y = HH + this.fH * z; ctx.beginPath(); ctx.moveTo(HW, y); ctx.lineTo(this.W, y); ctx.stroke(); }
    this.drawHeaders();
    this.layoutOverlay();
  }
  drawRegion(R) {
    const ctx = this.ctx, T = this.T, z = this.z, s = this.s, bk = this.book, si = bk.si;
    const merged = new Set();
    // pass 1: backgrounds + gridlines
    const gl = this.gridStyle !== 'none' && !(s.page && s.page.hideGrid);
    for (let r = R.rs; r <= R.re; r++) {
      const y = this.rowTop(r), hh = (this.rowY[r + 1] - this.rowY[r]) * z; if (hh <= 0) continue;
      for (let c = R.cs; c <= R.ce; c++) {
        const w = (this.colX[c + 1] - this.colX[c]) * z; if (w <= 0) continue;
        const x = this.colLeft(c);
        const m = bk.mergeAt(r, c);
        if (m) { if (merged.has(m)) continue; merged.add(m); this.drawCellBox(m.r1, m.c1, this.rangeRect(m), true, m); continue; }
        this.drawCellBox(r, c, { x, y, w, h: hh }, false);
      }
    }
    // pass 2: text (so spill-over draws above neighbouring backgrounds)
    const done = new Set();
    for (let r = R.rs; r <= R.re; r++) {
      if (this.rowY[r + 1] === this.rowY[r]) continue;
      for (let c = R.cs; c <= R.ce; c++) {
        if (this.colX[c + 1] === this.colX[c]) continue;
        const m = bk.mergeAt(r, c);
        if (m) { if (done.has(m)) continue; done.add(m); this.drawCellText(m.r1, m.c1, this.rangeRect(m), m); continue; }
        const x0 = bk.cell(r, c); if (!x0 || x0.v === undefined || x0.v === null || x0.v === '') continue;
        this.drawCellText(r, c, this.cellRect(r, c), null, R);
      }
    }
  }
  drawCellBox(r, c, rc, isMerge, m) {
    const ctx = this.ctx, T = this.T, bk = this.book, x0 = bk.cell(r, c), st = bk.style(x0 && x0.s);
    const v = x0 && x0.v !== undefined ? bk.value(r, c) : null;
    const cf = this.cfAt(r, c, v);
    let bg = st.bg || null;
    // table banding
    const tb = this.tableAt(r, c);
    if (tb && !bg) { bg = tb.bg; }
    if (!bg && this.zebra && r % 2 === 1) bg = T.mode === 'dark' ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.025)';
    if (cf && cf.bg) bg = cf.bg;
    if (st.grad && !(cf && cf.bg)) { const g = ctx.createLinearGradient(rc.x, rc.y, rc.x + rc.w, rc.y + rc.h); g.addColorStop(0, st.bg || '#fff'); g.addColorStop(1, st.grad); ctx.fillStyle = g; ctx.fillRect(rc.x, rc.y, rc.w, rc.h); }
    else if (bg) { ctx.fillStyle = bg; ctx.fillRect(rc.x, rc.y, rc.w, rc.h); }
    if (tb && tb.hdr && !st.bg) { ctx.fillStyle = tb.hdr; ctx.fillRect(rc.x, rc.y, rc.w, rc.h); }
    // data bar
    if (cf && cf.bar) { const bw = Math.max(2, (rc.w - 4) * cf.bar.t); const g = ctx.createLinearGradient(rc.x, 0, rc.x + bw, 0); g.addColorStop(0, cf.bar.color); g.addColorStop(1, cf.bar.color + '55'); ctx.fillStyle = g; ctx.fillRect(rc.x + 2, rc.y + 3, bw, rc.h - 6); }
    // gridlines
    if (this.gridStyle !== 'none') {
      ctx.strokeStyle = T.grid; ctx.lineWidth = 1;
      if (this.gridStyle === 'dotted') ctx.setLineDash([2, 3]); else if (this.gridStyle === 'soft') ctx.globalAlpha = .55;
      ctx.beginPath(); ctx.moveTo(rc.x + rc.w - .5, rc.y); ctx.lineTo(rc.x + rc.w - .5, rc.y + rc.h); ctx.moveTo(rc.x, rc.y + rc.h - .5); ctx.lineTo(rc.x + rc.w, rc.y + rc.h - .5); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    // borders
    for (const side of ['bt', 'bb', 'bl', 'br']) {
      let b = st[side];
      if (isMerge) { /* use anchor style */ }
      if (!b) continue;
      const [kind, col] = String(b).split('|');
      ctx.strokeStyle = col || T.text; ctx.lineWidth = kind === 'thick' ? 3 : kind === 'medium' ? 2 : 1;
      if (kind === 'dashed') ctx.setLineDash([5, 3]); else if (kind === 'dotted') ctx.setLineDash([1.5, 2.5]);
      const o = ctx.lineWidth / 2; ctx.beginPath();
      if (side === 'bt') { ctx.moveTo(rc.x, rc.y + o); ctx.lineTo(rc.x + rc.w, rc.y + o); }
      if (side === 'bb') { ctx.moveTo(rc.x, rc.y + rc.h - o); ctx.lineTo(rc.x + rc.w, rc.y + rc.h - o); if (kind === 'double') { ctx.moveTo(rc.x, rc.y + rc.h - 3); ctx.lineTo(rc.x + rc.w, rc.y + rc.h - 3); } }
      if (side === 'bl') { ctx.moveTo(rc.x + o, rc.y); ctx.lineTo(rc.x + o, rc.y + rc.h); }
      if (side === 'br') { ctx.moveTo(rc.x + rc.w - o, rc.y); ctx.lineTo(rc.x + rc.w - o, rc.y + rc.h); }
      ctx.stroke(); ctx.setLineDash([]);
    }
    // crosshair highlight
    if (this.cross && !this.editing) {
      const S = this.sel;
      if (r === S.r || c === S.c) { ctx.fillStyle = T.mode === 'dark' ? 'rgba(255,255,255,.04)' : 'rgba(33,115,70,.045)'; ctx.fillRect(rc.x, rc.y, rc.w, rc.h); }
    }
    // find highlight
    if (this.findHits.size && this.findHits.has(r + ',' + c)) { ctx.fillStyle = 'rgba(255,200,0,.35)'; ctx.fillRect(rc.x, rc.y, rc.w, rc.h); }
    // comment marker, error marker
    if (this.s.notes[r + ',' + c]) { ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.moveTo(rc.x + rc.w - 7, rc.y); ctx.lineTo(rc.x + rc.w, rc.y); ctx.lineTo(rc.x + rc.w, rc.y + 7); ctx.fill(); }
    if (XL.isErr(v)) { ctx.fillStyle = '#2e9e5b'; ctx.beginPath(); ctx.moveTo(rc.x, rc.y); ctx.lineTo(rc.x + 7, rc.y); ctx.lineTo(rc.x, rc.y + 7); ctx.fill(); }
  }
  tableAt(r, c) {
    const ts = this.s.tables; if (!ts || !ts.length) return null;
    for (const t of ts) {
      const g = t._g || (t._g = WX.parseRange(t.range)); if (!g || r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2) continue;
      const P = WX.TABLE_STYLES[t.style] || WX.TABLE_STYLES.green, dark = this.T.mode === 'dark';
      if (r === g.r1 && t.header !== false) return { hdr: P.head, bg: P.head, headText: P.headText };
      const k = (r - g.r1) % 2; return { bg: t.banded === false ? null : (k ? (dark ? P.bandD : P.band) : null) };
    }
    return null;
  }
  drawCellText(r, c, rc, merge, R) {
    const ctx = this.ctx, T = this.T, bk = this.book, z = this.z, x0 = bk.cell(r, c);
    if (!x0 || x0.v === undefined || x0.v === null || x0.v === '') return;
    const st = bk.style(x0.s), v = bk.value(r, c), cf = this.cfAt(r, c, v);
    let text = bk.display(r, c);
    if (typeof text === 'string' && text.charCodeAt(0) === 1) { this.drawSpark(text, rc, st); return; }
    if (typeof x0.v === 'string' && /^=IMAGE\(/i.test(x0.v)) { this.drawCellImage(String(v), rc); return; }
    const isNum = typeof v === 'number', isErr = XL.isErr(v), isBool = typeof v === 'boolean';
    const tb = this.tableAt(r, c);
    const fs = (st.fs || 11) * z * 1.18;
    const color = (cf && cf.color) || st.color || (tb && tb.headText) || T.text;
    const bold = (cf && cf.b) || st.b || (tb && tb.headText), italic = (cf && cf.i) || st.i;
    ctx.font = (italic ? 'italic ' : '') + (bold ? '700 ' : '400 ') + fs + 'px ' + (st.ff ? '"' + st.ff + '", ' : '') + T.font;
    let ha = st.ha || (isNum ? 'right' : (isErr || isBool) ? 'center' : 'left');
    const isLink = (typeof x0.v === 'string' && (/^=HYPERLINK\(/i.test(x0.v) || /^https?:\/\/\S+$/.test(x0.v)));
    const pad = 4 * z + (st.ind ? st.ind * 9 * z : 0);
    const dv = this.dvAt(r, c);
    // checkbox
    if (dv && dv.type === 'checkbox') {
      const sz = Math.min(rc.h - 8, 16 * z), cx = rc.x + rc.w / 2 - sz / 2, cy = rc.y + rc.h / 2 - sz / 2, on = v === true || String(v).toUpperCase() === 'TRUE';
      ctx.strokeStyle = on ? T.accent : T.border; ctx.fillStyle = on ? T.accent : 'transparent'; ctx.lineWidth = 1.6;
      roundRect(ctx, cx, cy, sz, sz, 4 * z); if (on) ctx.fill(); ctx.stroke();
      if (on) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + sz * .25, cy + sz * .52); ctx.lineTo(cx + sz * .44, cy + sz * .72); ctx.lineTo(cx + sz * .76, cy + sz * .3); ctx.stroke(); }
      return;
    }
    // icon set
    let iconPad = 0;
    if (cf && cf.icon) { iconPad = 16 * z; this.drawIcon(cf.icon, rc.x + 5 * z, rc.y + rc.h / 2, 5.5 * z); if (ha === 'left') ha = 'left'; }
    const maxW = rc.w - pad * 2 - iconPad - (this.hasArrow(r, c) ? 16 * z : 0);
    ctx.save();
    let clipX = rc.x, clipW = rc.w;
    ctx.fillStyle = isLink ? '#0563c1' : color;
    const lines = []; let tw;
    if (st.wrap && !isNum) {
      const words = String(text).split(/(\s+)/); let line = '';
      for (const w of words) { if (ctx.measureText(line + w).width > maxW && line) { lines.push(line.trimEnd()); line = w.trimStart(); } else line += w; }
      lines.push(line);
    } else lines.push(String(text).split('\n')[0]);
    tw = Math.max(...lines.map(l => ctx.measureText(l).width));
    if (isNum && tw > maxW && st.nf !== 'text') { lines[0] = '#'.repeat(Math.max(1, Math.floor(maxW / (fs * .62)))); tw = ctx.measureText(lines[0]).width; }
    // spill-over for non-wrapped text
    if (!st.wrap && !isNum && !merge && tw > maxW) {
      if (ha === 'left') { let cc = c + 1, extra = 0; const lim = R ? R.ce : c; while (cc <= Math.min(this.vis.c1 + 6, WX.COLS - 1) && extra + maxW < tw) { const nx = bk.cell(r, cc); if ((nx && nx.v !== undefined && nx.v !== '') || bk.mergeAt(r, cc)) break; extra += (this.colX[cc + 1] - this.colX[cc]) * z; cc++; } clipW += extra; }
      else if (ha === 'right') { let cc = c - 1, extra = 0; while (cc >= 0 && extra + maxW < tw) { const nx = bk.cell(r, cc); if ((nx && nx.v !== undefined && nx.v !== '') || bk.mergeAt(r, cc)) break; extra += (this.colX[cc + 1] - this.colX[cc]) * z; clipX -= (this.colX[cc + 1] - this.colX[cc]) * z; cc--; } clipW += extra; }
    }
    ctx.beginPath(); ctx.rect(clipX + 1, rc.y + 1, clipW - 2, rc.h - 2); ctx.clip();
    const lh = fs * 1.25, totalH = lines.length * lh;
    let ty;
    const va = st.va || 'middle';
    if (va === 'top') ty = rc.y + 3 * z; else if (va === 'bottom') ty = rc.y + rc.h - totalH - 3 * z; else ty = rc.y + (rc.h - totalH) / 2;
    if (st.rot) { ctx.translate(rc.x + rc.w / 2, rc.y + rc.h / 2); ctx.rotate(-st.rot * Math.PI / 180); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lines[0], 0, 0); }
    else {
      ctx.textBaseline = 'top';
      lines.forEach((ln, i) => {
        let x, y = ty + i * lh;
        if (ha === 'center') { ctx.textAlign = 'center'; x = rc.x + rc.w / 2 + iconPad / 2; } else if (ha === 'right') { ctx.textAlign = 'right'; x = rc.x + rc.w - pad - (this.hasArrow(r, c) ? 16 * z : 0); } else { ctx.textAlign = 'left'; x = rc.x + pad + iconPad; }
        ctx.fillText(ln, x, y + (lh - fs) / 2 - fs * .08);
        const w = ctx.measureText(ln).width; const x0b = ha === 'center' ? x - w / 2 : ha === 'right' ? x - w : x;
        if (st.u || isLink) { ctx.fillRect(x0b, y + lh * .88, w, Math.max(1, z)); }
        if (st.st) { ctx.fillRect(x0b, y + lh * .5, w, Math.max(1, z)); }
      });
    }
    ctx.restore();
    // dropdown arrow for list validation on active cell / filter button
    if (this.hasArrow(r, c)) this.drawArrow(rc, r, c);
  }
  hasArrow(r, c) {
    const f = this.s.filter; if (f && r === f.r1 && c >= f.c1 && c <= f.c2) return true;
    for (const t of this.s.tables || []) { const g = t._g || (t._g = WX.parseRange(t.range)); if (g && t.filter !== false && r === g.r1 && c >= g.c1 && c <= g.c2) return true; }
    const dv = this.dvAt(r, c); return !!(dv && dv.type === 'list' && r === this.sel.r && c === this.sel.c);
  }
  drawArrow(rc, r, c) {
    const ctx = this.ctx, z = this.z, w = 16 * z, filt = !!(this.s.filter && r === this.s.filter.r1) || (this.s.tables || []).some(t => t._g && r === t._g.r1);
    const x = rc.x + rc.w - w - 2, y = rc.y + rc.h / 2 - 7 * z, hh = 14 * z;
    const active = this.s.filter && this.s.filter.hidden && this.s.filter.hidden[c] && this.s.filter.hidden[c].length;
    ctx.fillStyle = active ? this.T.accent : (this.T.mode === 'dark' ? '#3a4655' : '#e9edf1'); roundRect(ctx, x, y, w, hh, 3 * z); ctx.fill();
    ctx.fillStyle = active ? '#fff' : this.T.text; ctx.beginPath(); ctx.moveTo(x + w * .28, y + hh * .38); ctx.lineTo(x + w * .72, y + hh * .38); ctx.lineTo(x + w * .5, y + hh * .66); ctx.fill();
  }
  drawIcon(ic, x, y, r) {
    const ctx = this.ctx, cols = ['#e5484d', '#f5a524', '#30a46c'];
    const col = ic.set === 'rating' ? ['#d0d5dd', '#f5a524', '#f5a524'][ic.i] : cols[ic.i];
    ctx.fillStyle = col; ctx.beginPath();
    if (ic.set === 'arrows') { if (ic.i === 2) { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * .7); ctx.lineTo(x - r, y + r * .7); } else if (ic.i === 0) { ctx.moveTo(x, y + r); ctx.lineTo(x + r, y - r * .7); ctx.lineTo(x - r, y - r * .7); } else { ctx.moveTo(x - r, y - r * .6); ctx.lineTo(x + r, y); ctx.lineTo(x - r, y + r * .6); } ctx.fill(); }
    else if (ic.set === 'flags') { ctx.rect(x - r * .8, y - r, r * .35, r * 2); ctx.moveTo(x - r * .45, y - r); ctx.lineTo(x + r, y - r * .35); ctx.lineTo(x - r * .45, y + r * .3); ctx.fill(); }
    else if (ic.set === 'rating') { for (let k = 0; k < 3; k++) { ctx.fillStyle = k <= ic.i ? '#f5a524' : '#d0d5dd'; ctx.fillRect(x - r + k * r * .75, y + r - (k + 1) * r * .6, r * .55, (k + 1) * r * .6); } }
    else { ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  }
  drawCellImage(url, rc) {
    const ctx = this.ctx, z = this.z; this._imgs = this._imgs || new Map();
    if (!/^https?:\/\//i.test(url)) return;
    let e = this._imgs.get(url);
    if (!e) {
      e = { img: new Image(), st: 0 }; this._imgs.set(url, e);
      e.img.referrerPolicy = 'no-referrer'; e.img.decoding = 'async';
      e.img.onload = () => { e.st = 1; this.draw(); }; e.img.onerror = () => { e.st = 2; this.draw(); };
      e.img.src = url;
      if (this._imgs.size > 400) this._imgs.delete(this._imgs.keys().next().value);
    }
    const pad = 3 * z, bw = rc.w - pad * 2, bh = rc.h - pad * 2;
    if (e.st === 1 && e.img.naturalWidth) {
      const k = Math.min(bw / e.img.naturalWidth, bh / e.img.naturalHeight), w = e.img.naturalWidth * k, h = e.img.naturalHeight * k;
      ctx.save(); ctx.beginPath(); ctx.rect(rc.x, rc.y, rc.w, rc.h); ctx.clip();
      try { ctx.drawImage(e.img, rc.x + (rc.w - w) / 2, rc.y + (rc.h - h) / 2, w, h); } catch (er) { }
      ctx.restore();
    } else {
      ctx.save(); ctx.fillStyle = this.T.text; ctx.globalAlpha = .45; ctx.font = (10 * z) + 'px ' + this.T.font; ctx.textBaseline = 'middle';
      ctx.fillText(e.st === 2 ? '(image blocked)' : 'Loading image…', rc.x + pad, rc.y + rc.h / 2, bw); ctx.restore();
    }
  }
  drawSpark(text, rc, st) {
    const ctx = this.ctx, m = /^\u0001(\w+):(.*)$/.exec(text); if (!m) return;
    const vals = m[2].split(',').map(Number).filter(n => !isNaN(n)); if (!vals.length) return;
    const mn = Math.min(...vals), mx = Math.max(...vals), pad = 5, w = rc.w - pad * 2, hh = rc.h - pad * 2, col = st.color || this.T.accent;
    ctx.save(); ctx.beginPath(); ctx.rect(rc.x, rc.y, rc.w, rc.h); ctx.clip();
    const X = i => rc.x + pad + (vals.length === 1 ? w / 2 : i * w / (vals.length - 1)), Y = v => rc.y + pad + hh - (mx === mn ? hh / 2 : (v - mn) / (mx - mn) * hh);
    if (m[1] === 'column') { const bw = w / vals.length * .7; vals.forEach((v, i) => { ctx.fillStyle = v < 0 ? '#e5484d' : col; const y = Y(Math.max(v, 0 > mn ? 0 : mn)), y0 = Y(Math.max(mn, Math.min(0, mx))); ctx.fillRect(rc.x + pad + i * w / vals.length + (w / vals.length - bw) / 2, Math.min(y, y0), bw, Math.max(1.5, Math.abs(y0 - y))); }); }
    else if (m[1] === 'winloss') { const bw = w / vals.length * .7; vals.forEach((v, i) => { ctx.fillStyle = v < 0 ? '#e5484d' : col; const x = rc.x + pad + i * w / vals.length + (w / vals.length - bw) / 2; if (v >= 0) ctx.fillRect(x, rc.y + rc.h / 2 - hh / 3, bw, hh / 3); else ctx.fillRect(x, rc.y + rc.h / 2, bw, hh / 3); }); }
    else { ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.beginPath(); vals.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))); ctx.stroke(); const li = vals.length - 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(li), Y(vals[li]), 2.6, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  dvAt(r, c) { const list = this.s.dv; if (!list || !list.length) return null; for (const d of list) { const g = d._g || (d._g = WX.parseRange(d.range)); if (g && r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) return d; } return null; }
  drawHeaders() {
    const ctx = this.ctx, T = this.T, z = this.z, s = this.s, S = this.sel, fr = s.frozen.r || 0, fc = s.frozen.c || 0;
    const selCols = new Set(), selRows = new Set(); let wholeC = new Set(), wholeR = new Set();
    for (const g of S.ranges) { if (g.c2 - g.c1 < 200) for (let c = g.c1; c <= g.c2; c++) selCols.add(c); else for (let c = this.vis.c0; c <= this.vis.c1; c++) if (c >= g.c1 && c <= g.c2) selCols.add(c); if (g.r2 - g.r1 < 500) for (let r = g.r1; r <= g.r2; r++) selRows.add(r); else for (let r = this.vis.r0; r <= this.vis.r1; r++) if (r >= g.r1 && r <= g.r2) selRows.add(r); if (this.isWholeCol(g)) for (let c = g.c1; c <= g.c2; c++) wholeC.add(c); if (this.isWholeRow(g)) for (let r = g.r1; r <= g.r2; r++) wholeR.add(r); }
    const pill = this.hdrStyle === 'pill';
    // column headers
    ctx.fillStyle = T.hdr; ctx.fillRect(0, 0, this.W, HH);
    const drawCol = c => {
      const w = (this.colX[c + 1] - this.colX[c]) * z; if (w <= 0) return; const x = this.colLeft(c);
      const on = selCols.has(c), whole = wholeC.has(c);
      if (on) { ctx.fillStyle = whole ? T.accent : T.accentL; if (pill) { roundRect(ctx, x + 2, 3, w - 4, HH - 6, 7); ctx.fill(); } else ctx.fillRect(x, 0, w, HH); }
      ctx.strokeStyle = T.grid; ctx.lineWidth = 1; if (!pill) { ctx.beginPath(); ctx.moveTo(x + w - .5, 0); ctx.lineTo(x + w - .5, HH); ctx.stroke(); }
      ctx.fillStyle = whole ? '#fff' : on ? T.accent : T.hdrText; ctx.font = (on ? '700 ' : '500 ') + 11.5 * Math.min(1, Math.max(.8, z)) + 'px ' + T.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(XL.colName(c), x + w / 2, HH / 2 + .5);
      if (s.hc.includes(c - 1) && c > 0) { ctx.fillStyle = T.accent; ctx.fillRect(x - 1, 4, 2, HH - 8); }
    };
    ctx.save(); ctx.beginPath(); ctx.rect(HW + this.fW * z, 0, this.W, HH); ctx.clip(); for (let c = this.vis.c0; c <= this.vis.c1; c++) drawCol(c); ctx.restore();
    if (fc) { ctx.save(); ctx.beginPath(); ctx.rect(HW, 0, this.fW * z, HH); ctx.clip(); for (let c = 0; c < fc; c++) drawCol(c); ctx.restore(); }
    // row headers
    ctx.fillStyle = T.hdr; ctx.fillRect(0, HH, HW, this.H);
    const drawRow = r => {
      const hh = (this.rowY[r + 1] - this.rowY[r]) * z; if (hh <= 0) return; const y = this.rowTop(r);
      const on = selRows.has(r), whole = wholeR.has(r);
      if (on) { ctx.fillStyle = whole ? T.accent : T.accentL; if (pill) { roundRect(ctx, 4, y + 2, HW - 8, hh - 4, 7); ctx.fill(); } else ctx.fillRect(0, y, HW, hh); }
      ctx.strokeStyle = T.grid; ctx.lineWidth = 1; if (!pill) { ctx.beginPath(); ctx.moveTo(0, y + hh - .5); ctx.lineTo(HW, y + hh - .5); ctx.stroke(); }
      ctx.fillStyle = whole ? '#fff' : on ? T.accent : T.hdrText; ctx.font = (on ? '700 ' : '500 ') + 11.5 * Math.min(1, Math.max(.8, z)) + 'px ' + T.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(r + 1), HW / 2, y + hh / 2 + .5);
    };
    ctx.save(); ctx.beginPath(); ctx.rect(0, HH + this.fH * z, HW, this.H); ctx.clip(); for (let r = this.vis.r0; r <= this.vis.r1; r++) drawRow(r); ctx.restore();
    if (fr) { ctx.save(); ctx.beginPath(); ctx.rect(0, HH, HW, this.fH * z); ctx.clip(); for (let r = 0; r < fr; r++) drawRow(r); ctx.restore(); }
    // corner
    ctx.fillStyle = T.hdr; ctx.fillRect(0, 0, HW, HH);
    ctx.fillStyle = T.border; ctx.beginPath(); ctx.moveTo(HW - 6, HH - 4); ctx.lineTo(HW - 4, HH - 4); ctx.lineTo(HW - 4, HH - 6); ctx.lineTo(HW - 6, HH - 4); ctx.moveTo(HW - 4, HH - 14); ctx.lineTo(HW - 4, HH - 4); ctx.lineTo(HW - 14, HH - 4); ctx.fill();
    ctx.strokeStyle = T.border; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, HH - .5); ctx.lineTo(this.W, HH - .5); ctx.moveTo(HW - .5, 0); ctx.lineTo(HW - .5, this.H); ctx.stroke();
  }

  /* ---------- DOM overlay: selection, peers, objects ---------- */
  layoutOverlay() {
    const L = this.selLayer; L.textContent = '';
    const clipBox = (rc) => { const x1 = Math.max(rc.x, HW), y1 = Math.max(rc.y, HH), x2 = Math.min(rc.x + rc.w, this.W), y2 = Math.min(rc.y + rc.h, this.H); return x2 > x1 && y2 > y1 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1, cl: rc.x < HW || rc.y < HH } : null; };
    const S = this.sel;
    S.ranges.forEach((g, i) => {
      const b = clipBox(this.rangeRect(g)); if (!b) return;
      const multi = g.r1 !== g.r2 || g.c1 !== g.c2;
      const el = h('div', { class: 'selbox range', style: { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' } });
      if (b.cl) { el.style.borderTopWidth = 0; }
      L.append(el);
      if (i === S.ranges.length - 1 && !this.editing && this.s.protect !== 'ro') {
        const fh = h('div', { class: 'fillh', style: { left: (b.x + b.w - 5) + 'px', top: (b.y + b.h - 5) + 'px' } });
        fh.addEventListener('mousedown', e => this.startFill(e)); L.append(fh);
      }
    });
    // active cell
    const m = this.book.mergeAt(S.r, S.c), arc = m ? this.rangeRect(m) : this.cellRect(S.r, S.c), ab = clipBox(arc);
    if (ab && !this.editing) L.append(h('div', { class: 'selbox active', style: { left: ab.x + 'px', top: ab.y + 'px', width: ab.w + 'px', height: ab.h + 'px', background: 'transparent' } }));
    if (this.copyMarq) { const b = clipBox(this.rangeRect(this.copyMarq.g)); if (b && this.copyMarq.si === this.book.si) L.append(h('div', { class: 'selbox copy', style: { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' } })); }
    if (this.fillPrev) { const b = clipBox(this.rangeRect(this.fillPrev)); if (b) L.append(h('div', { class: 'selbox copy', style: { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', borderColor: this.T.accent } })); }
    if (this.refBoxes) this.refBoxes.forEach(rb => { const b = clipBox(this.rangeRect(rb.g)); if (b) L.append(h('div', { class: 'selbox', style: { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', borderColor: rb.color, borderStyle: 'dashed', background: rb.color + '14' } })); });
    this.peers.forEach(p => {
      if (p.sheet !== this.book.si) return; const b = clipBox(this.cellRect(p.r, p.c)); if (!b) return;
      L.append(h('div', { class: 'peer', style: { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', borderColor: p.color } }, [h('b', { text: p.name, style: { background: p.color } })]));
    });
    if (this.editing) this.placeEditor();
    this.layoutObjects();
  }
  setPeers(list) { this.peers = list.map(p => Object.assign({ color: WX.colorFor(p.name) }, p)); this.layoutOverlay(); }

  /* floating objects: charts & images */
  layoutObjects() {
    const L = this.objLayer, objs = [...(this.s.charts || []).map(o => ({ o, k: 'chart' })), ...(this.s.images || []).map(o => ({ o, k: 'image' }))];
    const seen = new Set();
    objs.forEach(({ o, k }) => {
      seen.add(o.id);
      let el = L.querySelector('[data-oid="' + o.id + '"]');
      if (!el) { el = this.makeObj(o, k); L.append(el); }
      const x = HW + o.x * this.z - this.vp.scrollLeft, y = HH + o.y * this.z - this.vp.scrollTop;
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = o.w * this.z + 'px'; el.style.height = o.h * this.z + 'px';
      el.classList.toggle('sel', this.selObj === o.id);
      el.style.clipPath = ''; el.style.display = (x + o.w * this.z < HW || y + o.h * this.z < HH || x > this.W || y > this.H) ? 'none' : '';
      if (k === 'chart') { const sig = this.book.version + '|' + o.w + 'x' + o.h + '|' + this.z + '|' + JSON.stringify(o).length + '|' + this.T.mode; if (el._sig !== sig) { el._sig = sig; this.renderChart(el, o); } }
    });
    Array.from(L.children).forEach(el => { if (!seen.has(el.dataset.oid)) el.remove(); });
  }
  makeObj(o, kind) {
    const el = h('div', { class: 'fobj', 'data-oid': o.id, 'data-kind': kind });
    if (kind === 'chart') { el.append(h('canvas')); } else el.append(h('img', { src: o.src, alt: o.alt || 'Picture', draggable: 'false' }));
    const bar = h('div', { class: 'fo-bar' });
    const btns = kind === 'chart' ? [['Type', () => this.ed.chartDialog(o, 'type')], ['Data', () => this.ed.chartDialog(o, 'data')], ['Style', () => this.ed.chartDialog(o, 'style')], ['Title', () => this.ed.chartDialog(o, 'title')], ['Legend', () => { o.legend = o.legend === false; this.ed.objChanged(); }], ['Delete', () => this.ed.deleteObj(o.id)]] : [['Delete', () => this.ed.deleteObj(o.id)]];
    btns.forEach(([t, fn]) => bar.append(h('button', { text: t, onclick: e => { e.stopPropagation(); fn(); } })));
    el.append(bar, h('div', { class: 'fo-resize' }));
    el.addEventListener('mousedown', e => { if (e.target.closest('.fo-bar')) return; e.stopPropagation(); e.preventDefault(); this.selObj = o.id; this.vp.focus(); this.layoutObjects(); this.dragObj(e, o, !!e.target.closest('.fo-resize')); });
    el.addEventListener('dblclick', e => { if (kind === 'chart') this.ed.chartDialog(o, 'data'); });
    return el;
  }
  dragObj(e, o, resize) {
    const sx = e.clientX, sy = e.clientY, ox = o.x, oy = o.y, ow = o.w, oh = o.h; let moved = false;
    const mv = ev => { moved = true; const dx = (ev.clientX - sx) / this.z, dy = (ev.clientY - sy) / this.z; if (resize) { o.w = Math.max(120, ow + dx); o.h = Math.max(90, oh + dy); } else { o.x = Math.max(0, ox + dx); o.y = Math.max(0, oy + dy); } this.layoutObjects(); };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); if (moved) this.ed.objChanged(true); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  }
  renderChart(el, o) { const cv = el.querySelector('canvas'); const dpr = this.dpr || 1, w = Math.round(o.w * this.z), hh = Math.round(o.h * this.z); cv.width = w * dpr; cv.height = hh * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); try { WX.drawChart(g, o, w, hh, this.book, this.T, this.z); } catch (e) { g.fillStyle = '#c00'; g.fillText(String(e.message), 10, 20); } }

  /* ---------- editing ---------- */
  startEdit(initial, caretEnd) {
    if (this.editing) return;
    if (this.s.protect && this.isLocked(this.sel.r, this.sel.c)) { WX.toast('This sheet is protected. Unprotect it on the Review tab to edit.', 'err'); return; }
    if (this.ed.role === 'viewer') { WX.toast('You have view-only access', 'err'); return; }
    const { r, c } = this.sel; const dv = this.dvAt(r, c);
    if (dv && dv.type === 'checkbox' && initial === undefined) { this.toggleCheckbox(r, c); return; }
    const text = initial !== undefined ? initial : this.book.editText(r, c);
    this.editing = { r, c, orig: this.book.editText(r, c), mode: initial !== undefined ? 'enter' : 'edit', point: false };
    const ta = h('textarea', { class: 'cellEditor', rows: 1, spellcheck: WX.prefs.spell ? 'true' : 'false', 'aria-label': 'Cell editor' });
    ta.value = text; this.editing.ta = ta;
    this.ov.append(ta); this.placeEditor(); ta.focus();
    if (caretEnd !== false) ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.addEventListener('input', () => { this.editInput(); });
    ta.addEventListener('keydown', e => this.editKey(e));
    ta.addEventListener('blur', () => { setTimeout(() => { if (this.editing && this.editing.ta === ta && !this.editing.keepFocus && document.activeElement !== this.ed.finput) this.commitEdit(); }, 120); });
    ta.addEventListener('click', () => this.editCaret()); ta.addEventListener('keyup', e => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) this.editCaret(); });
    this.editInput(); this.draw();
    this.emit('edit-start');
  }
  isLocked(r, c) { const p = this.s.protect; if (!p) return false; const st = this.book.styleAt(r, c); return st.locked !== false; }
  placeEditor() {
    const E = this.editing; if (!E || !E.ta) return; const rc = this.cellRect(E.r, E.c), ta = E.ta, st = this.book.styleAt(E.r, E.c);
    ta.style.left = rc.x + 'px'; ta.style.top = rc.y + 'px'; ta.style.minWidth = Math.max(rc.w, 40) + 'px'; ta.style.minHeight = rc.h + 'px';
    ta.style.fontSize = (st.fs || 11) * this.z * 1.18 + 'px'; ta.style.fontWeight = st.b ? '700' : '400'; ta.style.fontStyle = st.i ? 'italic' : 'normal'; ta.style.color = st.color || ''; if (st.ff) ta.style.fontFamily = '"' + st.ff + '", var(--gridfont)';
    ta.style.width = Math.max(rc.w, Math.min(this.W - rc.x - 6, ta.scrollWidth + 14)) + 'px'; ta.style.height = Math.max(rc.h, ta.scrollHeight + 2) + 'px';
  }
  editInput() {
    const E = this.editing; if (!E) return; const v = E.ta.value; this.placeEditor();
    this.ed.finput.value = v; E.point = false;
    this.updateRefBoxes(v); this.ed.suggest(E.ta, v);
    this.emit('edit-input', v);
  }
  editCaret() { const E = this.editing; if (E) this.ed.suggest(E.ta, E.ta.value); }
  updateRefBoxes(v) {
    this.refBoxes = null; if (!v || v[0] !== '=') { this.layoutOverlay(); return; }
    const rx = /(?:^|[^A-Za-z0-9_!'])(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)(?![\w(])/g; let m, i = 0; const boxes = [];
    while ((m = rx.exec(v)) && i < 8) { const g = WX.parseRange(m[1]); if (g) boxes.push({ g, color: REFCOLORS[i++ % REFCOLORS.length] }); }
    this.refBoxes = boxes; this.layoutOverlay();
  }
  editKey(e) {
    const E = this.editing, ta = E.ta;
    if (this.ed.autocKey(e)) return;
    if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); this.commitEdit(); this.move(e.shiftKey ? -1 : 1, 0); }
    else if (e.key === 'Enter' && e.altKey) { e.preventDefault(); const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + '\n' + ta.value.slice(ta.selectionEnd); ta.setSelectionRange(p + 1, p + 1); this.editInput(); }
    else if (e.key === 'Tab') { e.preventDefault(); this.commitEdit(); this.move(0, e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape') { e.preventDefault(); this.cancelEdit(); }
    else if (e.key === 'F4') { e.preventDefault(); this.toggleAbs(); }
    else if (E.mode === 'enter' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && !(ta.value[0] === '=' && this.pointOk(ta))) {
      e.preventDefault(); this.commitEdit(); const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]; this.move(d[0], d[1], e.shiftKey);
    }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (ta.value[0] === '=' && this.pointOk(ta)) { e.preventDefault(); this.pointArrow(e); } else if (!ta.value.includes('\n')) { e.preventDefault(); this.commitEdit(); this.move(e.key === 'ArrowUp' ? -1 : 1, 0); } }
    e.stopPropagation();
  }
  pointOk(ta) { const p = ta.selectionStart, before = ta.value.slice(0, p); return /[=(,+\-*\/^&<>;:]\s*$/.test(before) || /[=(,+\-*\/^&<>;]\s*[A-Za-z]{1,3}\$?\d+$/.test(before) && false; }
  pointArrow(e) {
    const E = this.editing; E.pt = E.pt || { r: E.r, c: E.c }; const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; E.pt.r = Math.max(0, E.pt.r + d[0]);
    this.pointInsert(E.pt.r, E.pt.c);
  }
  pointInsert(r, c, g2) {
    const E = this.editing, ta = E.ta; const text = XL.addr(r, c) + (g2 ? ':' + XL.addr(g2.r, g2.c) : '');
    if (!E.ptStart && E.ptStart !== 0) E.ptStart = ta.selectionStart; const before = ta.value.slice(0, E.ptStart), after = ta.value.slice(E.ptEnd === undefined ? ta.selectionEnd : E.ptEnd);
    ta.value = before + text + after; E.ptEnd = before.length + text.length; ta.setSelectionRange(E.ptEnd, E.ptEnd); this.ed.finput.value = ta.value; this.updateRefBoxes(ta.value); this.placeEditor();
  }
  toggleAbs() {
    const ta = this.editing.ta, p = ta.selectionStart, v = ta.value; const rx = /(\$?)([A-Za-z]{1,3})(\$?)(\d+)/g; let m;
    while ((m = rx.exec(v))) { if (p >= m.index && p <= m.index + m[0].length) { const a = m[1] && m[3] ? ['', ''] : (m[1] ? ['$', '$'] : (m[3] ? ['$', ''] : ['$', '$'])); const nw = (m[1] && m[3]) ? m[2] + m[4] : (!m[1] && !m[3]) ? '$' + m[2] + '$' + m[4] : (m[1] && !m[3]) ? m[2] + '$' + m[4].replace(/^/, '') : '$' + m[2] + m[4]; ta.value = v.slice(0, m.index) + nw + v.slice(m.index + m[0].length); ta.setSelectionRange(m.index + nw.length, m.index + nw.length); this.editInput(); return; } }
  }
  commitEdit() {
    const E = this.editing; if (!E) return; this.editing = null; this.refBoxes = null;
    const v = E.ta.value; E.ta.remove(); this.ed.hideSuggest();
    if (v !== E.orig) {
      const bad = this.ed.validateInput(E.r, E.c, v);
      if (bad) { WX.toast(bad, 'err', 4500); }
      else this.book.tx('Edit cell', () => this.book.setInput(E.r, E.c, v));
    }
    this.vp.focus({ preventScroll: true }); this.draw(); this.emit('edit-end'); this.emit('select');
  }
  cancelEdit() { const E = this.editing; if (!E) return; this.editing = null; this.refBoxes = null; E.ta.remove(); this.ed.hideSuggest(); this.vp.focus({ preventScroll: true }); this.draw(); this.emit('edit-end'); this.emit('select'); }
  toggleCheckbox(r, c) { const v = this.book.value(r, c); this.book.tx('Toggle checkbox', () => this.book.setInput(r, c, (v === true || String(v).toUpperCase() === 'TRUE') ? 'FALSE' : 'TRUE')); }

  /* ---------- fill handle ---------- */
  startFill(e) {
    e.preventDefault(); e.stopPropagation(); const src = Object.assign({}, this.primary()); let dst = Object.assign({}, src);
    const mv = ev => {
      const rect = this.vp.getBoundingClientRect(), p = this.cellAtScreen(ev.clientX - rect.left, ev.clientY - rect.top); if (!p) return;
      const down = p.r - src.r2, up = src.r1 - p.r, right = p.c - src.c2, left = src.c1 - p.c;
      const m = Math.max(down, up, right, left);
      dst = Object.assign({}, src);
      if (m > 0) { if (m === down) dst.r2 = p.r; else if (m === up) dst.r1 = p.r; else if (m === right) dst.c2 = p.c; else dst.c1 = p.c; }
      this.fillPrev = dst; this.layoutOverlay(); this.autoScroll(ev, rect);
    };
    const up = () => {
      document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); this.fillPrev = null; clearInterval(this.asT);
      if (dst.r2 > src.r2) this.book.fill(src, dst, 'down'); else if (dst.r1 < src.r1) this.book.fill(src, dst, 'up'); else if (dst.c2 > src.c2) this.book.fill(src, dst, 'right'); else if (dst.c1 < src.c1) this.book.fill(src, dst, 'left');
      this.selectRange(dst, this.sel.r, this.sel.c);
    };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  }
  autoScroll(ev, rect) {
    clearInterval(this.asT); let dx = 0, dy = 0;
    if (ev.clientX > rect.right - 30) dx = 30; else if (ev.clientX < rect.left + HW + 20) dx = -30; if (ev.clientY > rect.bottom - 30) dy = 30; else if (ev.clientY < rect.top + HH + 20) dy = -30;
    if (dx || dy) this.asT = setInterval(() => { this.vp.scrollLeft += dx; this.vp.scrollTop += dy; }, 40);
  }
  fmtPaintApply() { if (!this.fmtPaint || this._applyingPaint) return; const p = this.fmtPaint; if (this.sel.ranges.length === 1 && (this.sel.ranges[0].r1 !== p.from.r1 || this.sel.ranges[0].c1 !== p.from.c1 || this.sel.ranges[0].r2 !== p.from.r2 || this.sel.ranges[0].c2 !== p.from.c2) && this._mouseUp !== false) { /* applied on mouseup */ } }

  /* ---------- events ---------- */
  bind() {
    const vp = this.vp;
    vp.addEventListener('scroll', () => { this.draw(); if (this.editing) this.placeEditor(); });
    vp.addEventListener('mousedown', e => this.onDown(e));
    vp.addEventListener('dblclick', e => this.onDbl(e));
    vp.addEventListener('mousemove', e => this.onHover(e));
    vp.addEventListener('contextmenu', e => this.onCtx(e));
    vp.addEventListener('keydown', e => this.onKey(e));
    vp.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); this.setZoom(this.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, { passive: false });
    vp.addEventListener('mouseleave', () => { if (this.noteTip) { this.noteTip.remove(); this.noteTip = null; } });
    // touch: single tap select; long-press context
    let lt;
    vp.addEventListener('touchstart', e => { if (e.touches.length === 1) lt = setTimeout(() => { const t = e.touches[0]; this.onCtx({ clientX: t.clientX, clientY: t.clientY, preventDefault() { } }); }, 600); }, { passive: true });
    vp.addEventListener('touchend', () => clearTimeout(lt)); vp.addEventListener('touchmove', () => clearTimeout(lt), { passive: true });
  }
  local(e) { const r = this.vp.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  hitEdge(x, y) { // returns {kind:'col'|'row', idx} if near a header boundary
    const z = this.z;
    if (y < HH && x > HW) { const c = this.colAt(x); if (c >= 0) { const right = this.colLeft(c) + (this.colX[c + 1] - this.colX[c]) * z; if (Math.abs(x - right) < 5) return { kind: 'col', idx: c }; const left = this.colLeft(c); if (Math.abs(x - left) < 4 && c > 0) { let p = c - 1; return { kind: 'col', idx: p }; } } }
    if (x < HW && y > HH) { const r = this.rowAt(y); if (r >= 0) { const bot = this.rowTop(r) + (this.rowY[r + 1] - this.rowY[r]) * z; if (Math.abs(y - bot) < 4) return { kind: 'row', idx: r }; } }
    return null;
  }
  onHover(e) {
    if (e.buttons) return; const { x, y } = this.local(e);
    const edge = this.hitEdge(x, y);
    this.vp.style.cursor = edge ? (edge.kind === 'col' ? 'col-resize' : 'row-resize') : (x < HW && y < HH) ? 'default' : (y < HH && x > HW) ? 'cell' : (x < HW) ? 'cell' : this.fmtPaint ? 'copy' : 'cell';
    const p = this.cellAtScreen(x, y);
    if (p && this.s.notes[p.r + ',' + p.c]) {
      const k = p.r + ',' + p.c; if (!this.noteTip || this.noteTip.dataset.k !== k) { if (this.noteTip) this.noteTip.remove(); const rc = this.cellRect(p.r, p.c), vr = this.vp.getBoundingClientRect(); this.noteTip = h('div', { class: 'fn-tip', 'data-k': k, text: this.s.notes[k], style: { left: vr.left + rc.x + rc.w + 4 + 'px', top: vr.top + rc.y + 'px', maxWidth: '260px', whiteSpace: 'pre-wrap', pointerEvents: 'none' } }); document.body.append(this.noteTip); }
    } else if (this.noteTip) { this.noteTip.remove(); this.noteTip = null; }
    const dv = p && this.dvAt(p.r, p.c); if (dv && dv.type === 'checkbox') this.vp.style.cursor = 'pointer';
  }
  onDown(e) {
    if (e.button === 2) return;
    const { x, y } = this.local(e);
    if (x > this.W || y > this.H) return;
    if (this.selObj) { this.selObj = null; this.layoutObjects(); }
    // editing + point mode: clicking another cell inserts a reference
    if (this.editing) {
      const ta = this.editing.ta;
      if (ta.value[0] === '=' && this.pointOk(ta) && x > HW && y > HH) {
        e.preventDefault(); this.editing.keepFocus = true; const p = this.cellAtScreen(x, y); if (!p) return; delete this.editing.ptStart; delete this.editing.ptEnd; this.pointInsert(p.r, p.c); let last = p;
        const mv = ev => { const l = this.local(ev), q = this.cellAtScreen(l.x, l.y); if (q && (q.r !== last.r || q.c !== last.c)) { last = q; this.pointInsert(p.r, p.c, q); } };
        const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); if (this.editing) { this.editing.keepFocus = false; this.editing.ta.focus(); delete this.editing.ptStart; delete this.editing.ptEnd; } };
        document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); return;
      }
      this.commitEdit();
    }
    this.vp.focus({ preventScroll: true });
    const edge = this.hitEdge(x, y);
    if (edge) { this.startResize(e, edge); return; }
    if (x < HW && y < HH) { this.selectAll(); return; }
    if (y < HH) { // column header
      const c = this.colAt(x); if (c < 0) return;
      const base = e.shiftKey ? this.sel.ac : c; if (!e.shiftKey) { this.sel.ar = 0; this.sel.ac = c; }
      const g = WX.rng(0, base, WX.ROWS - 1, c);
      if (e.ctrlKey || e.metaKey) { this.sel.ranges.push(g); this.sel.r = 0; this.sel.c = c; this.afterSel(); } else this.selectRange(g, 0, e.shiftKey ? this.sel.c : c);
      const mv = ev => { const l = this.local(ev), cc = this.colAt(l.x); if (cc >= 0) { this.sel.ranges[this.sel.ranges.length - 1] = WX.rng(0, this.sel.ac, WX.ROWS - 1, cc); this.afterSel(); } this.autoScroll(ev, this.vp.getBoundingClientRect()); };
      this.trackMouse(mv); return;
    }
    if (x < HW) {
      const r = this.rowAt(y); if (r < 0) return;
      const base = e.shiftKey ? this.sel.ar : r; if (!e.shiftKey) { this.sel.ar = r; this.sel.ac = 0; }
      const g = WX.rng(base, 0, r, WX.COLS - 1);
      if (e.ctrlKey || e.metaKey) { this.sel.ranges.push(g); this.sel.r = r; this.sel.c = 0; this.afterSel(); } else this.selectRange(g, e.shiftKey ? this.sel.r : r, 0);
      const mv = ev => { const l = this.local(ev), rr = this.rowAt(l.y); if (rr >= 0) { this.sel.ranges[this.sel.ranges.length - 1] = WX.rng(this.sel.ar, 0, rr, WX.COLS - 1); this.afterSel(); } this.autoScroll(ev, this.vp.getBoundingClientRect()); };
      this.trackMouse(mv); return;
    }
    const p = this.cellAtScreen(x, y); if (!p) return;
    // arrow buttons (filter / list validation)
    if (this.hasArrow(p.r, p.c) || (this.dvAt(p.r, p.c) && this.dvAt(p.r, p.c).type === 'list')) {
      const rc = this.cellRect(p.r, p.c);
      if (x > rc.x + rc.w - 22 * this.z && (this.hasArrow(p.r, p.c) || (p.r === this.sel.r && p.c === this.sel.c))) {
        const f = this.s.filter, isF = (f && p.r === f.r1) || (this.s.tables || []).some(t => t._g && p.r === t._g.r1);
        this.setSel(p.r, p.c); const vr = this.vp.getBoundingClientRect();
        if (isF) this.ed.filterMenu(p.c, { x: vr.left + rc.x + rc.w - 220, y: vr.top + rc.y + rc.h }); else this.ed.dropdownMenu(p.r, p.c, { x: vr.left + rc.x, y: vr.top + rc.y + rc.h });
        return;
      }
    }
    const dv = this.dvAt(p.r, p.c);
    if (dv && dv.type === 'checkbox' && !e.shiftKey && p.r === this.sel.r && p.c === this.sel.c && this.ed.role !== 'viewer') { this.toggleCheckbox(p.r, p.c); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
      const x0 = this.book.cell(p.r, p.c);
      if (x0 && typeof x0.v === 'string' && /^(=HYPERLINK\(|https?:\/\/)/i.test(x0.v) && this.sel.r === p.r && this.sel.c === p.c) { const u = /^https?:\/\//.test(x0.v) ? x0.v : String(this.book.value(p.r, p.c)); const m = /^=HYPERLINK\(\s*"([^"]+)"/i.exec(x0.v); window.open(m ? m[1] : u, '_blank', 'noopener'); return; }
    }
    this.setSel(p.r, p.c, e.shiftKey, e.ctrlKey || e.metaKey);
    this._mouseUp = false;
    const mv = ev => { const l = this.local(ev), q = this.cellAtScreen(l.x, l.y); if (q) { this.setSel(q.r, q.c, true); } this.autoScroll(ev, this.vp.getBoundingClientRect()); };
    this.trackMouse(mv, () => { this._mouseUp = true; if (this.fmtPaint) this.applyPaint(); });
  }
  trackMouse(mv, up) {
    const u = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', u); clearInterval(this.asT); if (up) up(); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', u);
  }
  applyPaint() { const p = this.fmtPaint; if (!p) return; if (!p.sticky) this.fmtPaint = null; this.ed.paintFormat(p); this.ed.refreshPaintUI(); }
  startResize(e, edge) {
    e.preventDefault(); const isCol = edge.kind === 'col', start = isCol ? e.clientX : e.clientY; const orig = isCol ? (this.colX[edge.idx + 1] - this.colX[edge.idx]) : (this.rowY[edge.idx + 1] - this.rowY[edge.idx]);
    const sel = this.sel.ranges.find(g => isCol ? (g.c1 <= edge.idx && g.c2 >= edge.idx && this.isWholeCol(g)) : (g.r1 <= edge.idx && g.r2 >= edge.idx && this.isWholeRow(g)));
    const idxs = []; if (sel) { for (let i = isCol ? sel.c1 : sel.r1; i <= (isCol ? sel.c2 : sel.r2); i++) idxs.push(i); } else idxs.push(edge.idx);
    const guide = h('div', { style: { position: 'absolute', background: this.T.accent, [isCol ? 'width' : 'height']: '2px', [isCol ? 'height' : 'width']: '100%', top: 0, left: 0, zIndex: 9 } }); this.selLayer.append(guide);
    let nv = orig; const label = h('div', { class: 'fn-tip', style: { position: 'fixed' } }); document.body.append(label);
    const mv = ev => { nv = Math.max(isCol ? 20 : 12, orig + ((isCol ? ev.clientX : ev.clientY) - start) / this.z); const pos = isCol ? this.colLeft(edge.idx) + nv * this.z : this.rowTop(edge.idx) + nv * this.z; guide.style[isCol ? 'left' : 'top'] = pos + 'px'; label.textContent = (isCol ? 'Width: ' : 'Height: ') + Math.round(nv) + ' px'; label.style.left = ev.clientX + 14 + 'px'; label.style.top = ev.clientY + 14 + 'px'; };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); guide.remove(); label.remove(); if (nv !== orig) { this.book.tx('Resize', () => idxs.forEach(i => this.book.setDim(isCol ? 'colW' : 'rowH', i, Math.round(nv)))); this.geo(); this.draw(); } };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
  }
  onDbl(e) {
    const { x, y } = this.local(e); const edge = this.hitEdge(x, y);
    if (edge) { this.ed.autofit(edge.kind, edge.idx); return; }
    if (x < HW || y < HH) return; const p = this.cellAtScreen(x, y); if (!p) return;
    const rc = this.cellRect(p.r, p.c);
    if (this.hasArrow(p.r, p.c) && x > rc.x + rc.w - 22) return;
    this.setSel(p.r, p.c); this.startEdit();
  }
  onCtx(e) {
    e.preventDefault && e.preventDefault(); const r = this.vp.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (y < HH && x > HW) { const c = this.colAt(x); if (c >= 0 && !this.sel.ranges.some(g => g.c1 <= c && g.c2 >= c && this.isWholeCol(g))) { this.selectRange(WX.rng(0, c, WX.ROWS - 1, c), 0, c); } this.ed.contextMenu('col', e); return; }
    if (x < HW && y > HH) { const rr = this.rowAt(y); if (rr >= 0 && !this.sel.ranges.some(g => g.r1 <= rr && g.r2 >= rr && this.isWholeRow(g))) { this.selectRange(WX.rng(rr, 0, rr, WX.COLS - 1), rr, 0); } this.ed.contextMenu('row', e); return; }
    const p = this.cellAtScreen(x, y); if (p && !this.sel.ranges.some(g => p.r >= g.r1 && p.r <= g.r2 && p.c >= g.c1 && p.c <= g.c2)) this.setSel(p.r, p.c);
    this.ed.contextMenu('cell', e);
  }
  onKey(e) {
    if (this.editing) return;
    const k = e.key, ctrl = e.ctrlKey || e.metaKey, sh = e.shiftKey, ed = this.ed;
    if (ctrl && !e.altKey) {
      const lk = k.toLowerCase();
      const map = { b: 'bold', i: 'italic', u: 'underline', 5: 'strike', z: 'undo', y: 'redo', f: 'find', h: 'replace', k: 'palette', s: 'save', p: 'print', d: 'filldown', r: 'fillright', a: 'selectall', 1: 'formatcells', '/': 'shortcuts', '`': 'showformulas', ';': 'insertdate', '-': 'deletecells', '+': 'insertcells', '=': 'insertcells', 'k_': '' };
      if (lk === 'z' && sh) { ed.cmd('redo'); e.preventDefault(); return; }
      if (lk === 'l' && sh) { ed.cmd('togglefilter'); e.preventDefault(); return; }
      if (lk === ' ') { this.selectRange(WX.rng(0, this.sel.c, WX.ROWS - 1, this.sel.c), this.sel.r, this.sel.c); e.preventDefault(); return; }
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lk)) { const d = { arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1] }[lk]; this.jump(d[0], d[1], sh); e.preventDefault(); return; }
      if (lk === 'home') { this.setSel(0, 0); this.vp.scrollTo(0, 0); e.preventDefault(); return; }
      if (lk === 'end') { const u = this.book.usedRange(); if (u) { this.setSel(u.r2, u.c2); this.scrollToCell(u.r2, u.c2); } e.preventDefault(); return; }
      if (lk === 'enter') return;
      if (map[lk] !== undefined && map[lk] !== '' && !['c', 'x', 'v'].includes(lk)) { e.preventDefault(); ed.cmd(map[lk]); return; }
      return;
    }
    if (e.altKey && k === '=') { e.preventDefault(); ed.cmd('autosum'); return; }
    switch (k) {
      case 'ArrowUp': this.move(-1, 0, sh); break; case 'ArrowDown': this.move(1, 0, sh); break; case 'ArrowLeft': this.move(0, -1, sh); break; case 'ArrowRight': this.move(0, 1, sh); break;
      case 'Tab': this.move(0, sh ? -1 : 1); break;
      case 'Enter': { const g = this.primary(); if (g.r1 !== g.r2 || g.c1 !== g.c2) { /* navigate inside selection */ let r = this.sel.r + (sh ? -1 : 1), c = this.sel.c; if (r > g.r2) { r = g.r1; c++; } else if (r < g.r1) { r = g.r2; c--; } if (c > g.c2) c = g.c1; if (c < g.c1) c = g.c2; this.sel.r = r; this.sel.c = c; this.afterSel(); this.scrollToCell(r, c); } else this.move(sh ? -1 : 1, 0); break; }
      case 'Home': this.setSel(this.sel.r, 0, sh); this.vp.scrollLeft = 0; break;
      case 'End': { const u = this.book.usedRange(); if (u) { this.setSel(this.sel.r, u.c2, sh); this.scrollToCell(this.sel.r, u.c2); } break; }
      case 'PageDown': { const n = Math.max(1, (this.vis.r1 - this.vis.r0)); this.move(n, 0, sh); break; } case 'PageUp': { const n = Math.max(1, (this.vis.r1 - this.vis.r0)); this.move(-n, 0, sh); break; }
      case 'F2': this.startEdit(); break;
      case 'F4': ed.cmd('repeat'); break;
      case 'F11': ed.cmd('chart-column'); break;
      case 'Delete': case 'Backspace': if (this.ed.guard()) ed.cmd('clearcontents'); break;
      case 'Escape': if (this.copyMarq) { this.copyMarq = null; this.layoutOverlay(); } if (this.fmtPaint) { this.fmtPaint = null; ed.refreshPaintUI(); } break;
      case ' ': if (sh) { this.selectRange(WX.rng(this.sel.r, 0, this.sel.r, WX.COLS - 1), this.sel.r, this.sel.c); e.preventDefault(); break; } this.startEdit(' ', true); e.preventDefault(); break;
      case 'ContextMenu': { const rc = this.cellRect(this.sel.r, this.sel.c), vr = this.vp.getBoundingClientRect(); this.ed.contextMenu('cell', { clientX: vr.left + rc.x + 10, clientY: vr.top + rc.y + rc.h, preventDefault() { } }); break; }
      default:
        if (k.length === 1 && !e.altKey) { e.preventDefault(); this.startEdit(k, true); }
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter', 'PageDown', 'PageUp', 'Home', 'End'].includes(k)) e.preventDefault();
  }
}

function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function hex(c) { c = c.replace('#', ''); if (c.length === 3) c = c.split('').map(x => x + x).join(''); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; }
function lerp3(cols, t, two) {
  t = Math.max(0, Math.min(1, t)); const stops = two ? [cols[0], cols[2]] : cols, n = stops.length - 1, p = t * n, i = Math.min(n - 1, Math.floor(p)), f = p - i, a = hex(stops[i]), b = hex(stops[i + 1]);
  return 'rgb(' + a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',') + ')';
}
WX.roundRect = roundRect;
WX.TABLE_STYLES = {
  green: { name: 'Green', head: '#217346', headText: '#fff', band: '#e8f3ed', bandD: '#1f3a2c' }, blue: { name: 'Blue', head: '#1a6fd1', headText: '#fff', band: '#e6f0fb', bandD: '#1b3350' },
  orange: { name: 'Orange', head: '#e8590c', headText: '#fff', band: '#fdeee4', bandD: '#432a1b' }, purple: { name: 'Purple', head: '#6d3fd0', headText: '#fff', band: '#efe9fb', bandD: '#33284f' },
  rose: { name: 'Rose', head: '#d6336c', headText: '#fff', band: '#fce8ef', bandD: '#46222e' }, slate: { name: 'Slate', head: '#475569', headText: '#fff', band: '#eceff3', bandD: '#2a313b' },
};
WX.Grid = Grid;
})();
