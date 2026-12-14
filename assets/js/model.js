/* WebXcel workbook model: data, styles, undo/redo, structural edits, fill, sort, find, pivot */
(function () {
'use strict';
const WX = window.WX = window.WX || {};
const XL = window.XL;
const ROWS = 10000, COLS = 702;
WX.ROWS = ROWS; WX.COLS = COLS;
const DEF_W = 96, DEF_H = 24;
WX.DEF_W = DEF_W; WX.DEF_H = DEF_H;
const key = (r, c) => r + ',' + c;
const unkey = k => { const i = k.indexOf(','); return [+k.slice(0, i), +k.slice(i + 1)]; };
WX.key = key; WX.unkey = unkey;

/* ---------- range helpers ---------- */
WX.rng = (r1, c1, r2, c2) => ({ r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) });
WX.rangeStr = (g) => (g.r1 === g.r2 && g.c1 === g.c2) ? XL.addr(g.r1, g.c1) : XL.addr(g.r1, g.c1) + ':' + XL.addr(g.r2, g.c2);
WX.parseRange = function (s) {
  s = String(s).trim().replace(/\$/g, '');
  const m = /^([A-Za-z]{1,3})(\d+)(?::([A-Za-z]{1,3})(\d+))?$/.exec(s);
  if (m) { const a = XL.parseAddr(m[1] + m[2]), b = m[3] ? XL.parseAddr(m[3] + m[4]) : a; return WX.rng(a.r, a.c, b.r, b.c); }
  const c = /^([A-Za-z]{1,3}):([A-Za-z]{1,3})$/.exec(s);
  if (c) return WX.rng(0, XL.colIndex(c[1]), ROWS - 1, XL.colIndex(c[2]));
  const r = /^(\d+):(\d+)$/.exec(s);
  if (r) return WX.rng(+r[1] - 1, 0, +r[2] - 1, COLS - 1);
  return null;
};
/** shift a plain A1:B2 string for insert/delete. returns null when wholly deleted */
function shiftRangeStr(s, axis, at, count) {
  const g = WX.parseRange(s); if (!g) return s;
  const lo = axis === 'row' ? 'r1' : 'c1', hi = axis === 'row' ? 'r2' : 'c2';
  if (count > 0) { if (g[lo] >= at) g[lo] += count; if (g[hi] >= at) g[hi] += count; }
  else { const n = -count, end = at + n - 1; if (g[lo] >= at && g[hi] <= end) return null; if (g[lo] > end) g[lo] -= n; else if (g[lo] >= at) g[lo] = at; if (g[hi] > end) g[hi] -= n; else if (g[hi] >= at) g[hi] = at - 1; if (g[hi] < g[lo]) return null; }
  return WX.rangeStr(g);
}

/* ---------- templates / blank ---------- */
function blankSheet(name) {
  return { name: name || 'Sheet1', cells: {}, colW: {}, rowH: {}, hr: [], hc: [], frozen: { r: 0, c: 0 }, merges: [], cf: [], dv: [], charts: [], images: [], notes: {}, tables: [], filter: null, protect: null, tab: null, page: { orient: 'portrait', size: 'A4', scale: 100, grid: false, heads: false, area: null, titles: null, margin: 'normal' }, scrapes: [], pivot: null, showFormulas: false };
}
WX.blankSheet = blankSheet;

class Book {
  constructor(data) {
    this.d = Book.normalize(data);
    this.si = 0;
    this.calc = new XL.Calc(this.d);
    this.undoS = []; this.redoS = []; this.grp = null; this.depth = 0;
    this.listeners = []; this.version = 0; this.dirty = false; this.styleIdx = null;
    this.filterRows = new Map();
    this.d.sheets.forEach((_, i) => this.applyFilter(i, true));
  }
  static normalize(d) {
    d = d && typeof d === 'object' ? d : {};
    d.v = 1; d.sheets = Array.isArray(d.sheets) && d.sheets.length ? d.sheets : [blankSheet()];
    d.names = (d.names && !Array.isArray(d.names)) ? d.names : {};
    d.styles = Array.isArray(d.styles) ? d.styles : [{}];
    if (!d.styles.length) d.styles.push({});
    d.props = d.props || { calc: 'auto', created: Date.now() };
    d.sheets = d.sheets.map(s => Object.assign(blankSheet(s.name), s, { cells: (s.cells && !Array.isArray(s.cells)) ? s.cells : {} }));
    d.sheets.forEach(s => { s.page = Object.assign(blankSheet().page, s.page || {}); ['colW', 'rowH', 'notes'].forEach(k => { if (Array.isArray(s[k])) { const o = {}; s[k].forEach((v, i) => { if (v != null) o[i] = v; }); s[k] = o; } }); });
    return d;
  }
  /* ----- events ----- */
  on(fn) { this.listeners.push(fn); }
  emit(kind) { this.version++; this.dirty = true; if (this.d.props.calc !== 'manual' || kind === 'calc') this.calc.invalidate(); this.listeners.forEach(f => f(kind)); }
  get sheet() { return this.d.sheets[this.si]; }
  sh(i) { return this.d.sheets[i === undefined ? this.si : i]; }

  /* ----- styles ----- */
  style(id) { return this.d.styles[id || 0] || {}; }
  intern(st) {
    const clean = {}; Object.keys(st).sort().forEach(k => { const v = st[k]; if (v !== undefined && v !== null && v !== '' && v !== false) clean[k] = v; });
    const j = JSON.stringify(clean);
    if (!this.styleIdx || this.styleIdx.size !== this.d.styles.length) { this.styleIdx = new Map(); this.d.styles.forEach((s, i) => this.styleIdx.set(JSON.stringify(s), i)); }
    if (this.styleIdx.has(j)) return this.styleIdx.get(j);
    this.d.styles.push(clean); this.styleIdx.set(j, this.d.styles.length - 1);
    return this.d.styles.length - 1;
  }
  cell(r, c, si) { return this.sh(si).cells[key(r, c)]; }
  styleAt(r, c, si) { const x = this.cell(r, c, si); return x ? this.style(x.s) : this.style(0); }
  value(r, c, si) { return this.calc.get(si === undefined ? this.si : si, r, c); }
  raw(r, c, si) { const x = this.cell(r, c, si); return x ? x.v : undefined; }

  /* ----- undo ----- */
  tx(label, fn) {
    this.depth++;
    if (this.depth === 1) this.grp = { label, ops: [] };
    let res;
    try { res = fn(); } finally {
      this.depth--;
      if (this.depth === 0) { const g = this.grp; this.grp = null; if (g.ops.length) { this.undoS.push(g); if (this.undoS.length > 200) this.undoS.shift(); this.redoS = []; this.emit('edit'); } }
    }
    return res;
  }
  rec(undo, redo) { if (this.grp) this.grp.ops.push({ undo, redo }); }
  undo() { const g = this.undoS.pop(); if (!g) return false; for (let i = g.ops.length - 1; i >= 0; i--) g.ops[i].undo(); this.redoS.push(g); this.emit('undo'); return g.label; }
  redo() { const g = this.redoS.pop(); if (!g) return false; g.ops.forEach(o => o.redo()); this.undoS.push(g); this.emit('redo'); return g.label; }
  /** run structural mutation with whole-workbook snapshot undo */
  snap(label, fn) {
    this.tx(label, () => {
      const before = JSON.stringify(this.d.sheets), si = this.si;
      fn();
      const after = JSON.stringify(this.d.sheets);
      const restore = (j, s) => { this.d.sheets = JSON.parse(j); this.si = Math.min(s, this.d.sheets.length - 1); this.styleIdx = null; this.d.sheets.forEach((_, i) => this.applyFilter(i, true)); };
      const si2 = this.si;
      this.rec(() => restore(before, si), () => restore(after, si2));
    });
  }

  /* ----- primitive cell writes ----- */
  putCell(si, r, c, obj) {
    const s = this.sh(si), k = key(r, c), old = s.cells[k];
    if (obj && obj.v === undefined && !obj.s) obj = undefined;
    if (JSON.stringify(old) === JSON.stringify(obj)) return;
    if (obj) s.cells[k] = obj; else delete s.cells[k];
    this.rec(() => { if (old) s.cells[k] = old; else delete s.cells[k]; }, () => { if (obj) s.cells[k] = obj; else delete s.cells[k]; });
  }
  /** set raw value from user input (parses literals, applies auto number-format) */
  setInput(r, c, text, si) {
    si = si === undefined ? this.si : si;
    const old = this.cell(r, c, si), st = this.style(old && old.s);
    let obj = old ? { v: old.v, s: old.s } : {};
    text = text == null ? '' : String(text);
    if (text === '') { obj.v = undefined; }
    else if (text[0] === '=' && text.length > 1) obj.v = text;
    else if (text[0] === "'") { obj.v = text; }   // leading apostrophe forces text; engine strips it
    else if (st.nf === 'text') obj.v = text;
    else {
      const p = XL.parseLiteral(text);
      if (typeof p.v === 'number') {
        obj.v = p.v;
        if (p.nf && (!st.nf || st.nf === 'general')) { obj.s = this.intern(Object.assign({}, st, { nf: p.nf, dec: p.dec, dfmt: p.dfmt })); }
      } else obj.v = typeof p.v === 'boolean' ? p.v : text;
    }
    if (obj.v === undefined && !obj.s) obj = undefined;
    this.putCell(si, r, c, obj);
  }
  /** text shown in the formula bar / cell editor */
  editText(r, c, si) {
    const x = this.cell(r, c, si); if (!x || x.v === undefined || x.v === null) return '';
    if (typeof x.v === 'string') return x.v;
    const st = this.style(x.s);
    if (typeof x.v === 'number') {
      if (st.nf === 'percent') return XL.numToStr(+(x.v * 100).toPrecision(12)) + '%';
      if (st.nf === 'date') return XL.formatValue(x.v, { nf: 'date', dfmt: st.dfmt === 'mm/dd/yyyy' ? 'mm/dd/yyyy' : 'yyyy-mm-dd' });
      if (st.nf === 'time') return XL.formatValue(x.v, { nf: 'time' });
      return XL.numToStr(x.v);
    }
    return String(x.v);
  }
  display(r, c, si) {
    si = si === undefined ? this.si : si;
    const x = this.cell(r, c, si);
    if (this.sh(si).showFormulas && x && typeof x.v === 'string' && x.v[0] === '=') return x.v;
    const v = this.value(r, c, si);
    return XL.formatValue(v, this.style(x && x.s));
  }
  /** apply a style patch (object or fn(old)->new) to every cell of ranges */
  restyle(ranges, patch) {
    const si = this.si;
    this.tx('Format', () => {
      for (const g of ranges) {
        const maxR = Math.min(g.r2, Math.max(this.usedRows() + 60, g.r1 + 1));
        const cells = this.sheet.cells;
        // For huge selections only touch existing cells plus bounded area
        const big = (maxR - g.r1 + 1) * (g.c2 - g.c1 + 1) > 60000;
        const touch = (r, c) => {
          const x = cells[key(r, c)], old = this.style(x && x.s);
          const nw = typeof patch === 'function' ? patch(Object.assign({}, old), r, c) : Object.assign({}, old, patch);
          const id = this.intern(nw);
          if ((x && x.s || 0) !== id) this.putCell(si, r, c, Object.assign({}, x || {}, { s: id }));
        };
        if (big) { for (const k in cells) { const [r, c] = unkey(k); if (r >= g.r1 && r <= maxR && c >= g.c1 && c <= g.c2) touch(r, c); } }
        else for (let r = g.r1; r <= maxR; r++) for (let c = g.c1; c <= g.c2; c++) touch(r, c);
      }
    });
  }
  usedRange(si) {
    const s = this.sh(si); let r2 = -1, c2 = -1, r1 = Infinity, c1 = Infinity;
    for (const k in s.cells) { const x = s.cells[k]; if (x.v === undefined || x.v === '') continue; const [r, c] = unkey(k); if (r > r2) r2 = r; if (c > c2) c2 = c; if (r < r1) r1 = r; if (c < c1) c1 = c; }
    return r2 < 0 ? null : { r1, c1, r2, c2 };
  }
  usedRows(si) { const u = this.usedRange(si); return u ? u.r2 : 0; }
  /** region of contiguous data around (r,c) - like Ctrl+A / current region */
  region(r, c) {
    const has = (rr, cc) => { const x = this.cell(rr, cc); return x && x.v !== undefined && x.v !== ''; };
    if (!has(r, c)) { let found = false; for (const [dr, dc] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) if (has(r + dr, c + dc)) { r += dr; c += dc; found = true; break; } if (!found) return WX.rng(r, c, r, c); }
    let r1 = r, r2 = r, c1 = c, c2 = c, grow = true;
    while (grow) {
      grow = false;
      for (let cc = c1; cc <= c2; cc++) { if (has(r1 - 1, cc) && r1 > 0) { r1--; grow = true; break; } }
      for (let cc = c1; cc <= c2; cc++) { if (has(r2 + 1, cc)) { r2++; grow = true; break; } }
      for (let rr = r1; rr <= r2; rr++) { if (has(rr, c1 - 1) && c1 > 0) { c1--; grow = true; break; } }
      for (let rr = r1; rr <= r2; rr++) { if (has(rr, c2 + 1)) { c2++; grow = true; break; } }
    }
    return WX.rng(r1, c1, r2, c2);
  }
  /** 2D array of evaluated values */
  values(g, si) { si = si === undefined ? this.si : si; const o = []; for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(this.value(r, c, si)); o.push(row); } return o; }

  /* ----- merges ----- */
  mergeAt(r, c, si) { const m = this.sh(si).merges; for (let i = 0; i < m.length; i++) { const g = m[i]; if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2) return g; } return null; }
  merge(g) {
    this.tx('Merge cells', () => {
      const s = this.sheet; let keep = null;
      for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const x = s.cells[key(r, c)]; if (x && x.v !== undefined && x.v !== '' && !keep) keep = { r, c, x }; }
      const old = JSON.stringify(s.merges);
      s.merges = s.merges.filter(m => !(m.r1 <= g.r2 && m.r2 >= g.r1 && m.c1 <= g.c2 && m.c2 >= g.c1));
      s.merges.push(Object.assign({}, g));
      for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) if (r !== g.r1 || c !== g.c1) { const x = s.cells[key(r, c)]; if (x && x.v !== undefined) this.putCell(this.si, r, c, x.s ? { s: x.s } : undefined); }
      if (keep && (keep.r !== g.r1 || keep.c !== g.c1)) this.putCell(this.si, g.r1, g.c1, Object.assign({}, s.cells[key(g.r1, g.c1)] || {}, { v: keep.x.v }));
      const nw = JSON.stringify(s.merges), sh = s;
      this.rec(() => { sh.merges = JSON.parse(old); }, () => { sh.merges = JSON.parse(nw); });
    });
  }
  unmerge(g) {
    this.tx('Unmerge', () => { const s = this.sheet, old = JSON.stringify(s.merges); s.merges = s.merges.filter(m => !(m.r1 <= g.r2 && m.r2 >= g.r1 && m.c1 <= g.c2 && m.c2 >= g.c1)); const nw = JSON.stringify(s.merges); this.rec(() => { s.merges = JSON.parse(old); }, () => { s.merges = JSON.parse(nw); }); });
  }

  /* ----- generic sheet property set with undo ----- */
  setProp(si, prop, val) {
    const s = this.sh(si), old = s[prop] === undefined ? undefined : JSON.parse(JSON.stringify(s[prop]));
    const nw = val === undefined ? undefined : JSON.parse(JSON.stringify(val));
    this.tx('Change ' + prop, () => {
      s[prop] = nw;
      this.rec(() => { s[prop] = old === undefined ? undefined : JSON.parse(JSON.stringify(old)); }, () => { s[prop] = nw === undefined ? undefined : JSON.parse(JSON.stringify(nw)); });
    });
  }
  setDim(kind, idx, val) { // kind: colW|rowH
    const s = this.sheet, m = s[kind], old = m[idx];
    this.tx('Resize', () => { if (val == null) delete m[idx]; else m[idx] = val; this.rec(() => { if (old == null) delete m[idx]; else m[idx] = old; }, () => { if (val == null) delete m[idx]; else m[idx] = val; }); });
  }
  setHidden(kind, list, hide) { // kind: hr|hc
    const s = this.sheet, before = s[kind].slice();
    this.tx(hide ? 'Hide' : 'Unhide', () => {
      const set = new Set(s[kind]); list.forEach(i => hide ? set.add(i) : set.delete(i));
      const after = [...set].sort((a, b) => a - b); s[kind] = after;
      this.rec(() => { s[kind] = before.slice(); }, () => { s[kind] = after.slice(); });
    });
  }
  colWidth(c, si) { const s = this.sh(si); if (s.hc.includes(c)) return 0; return s.colW[c] != null ? s.colW[c] : DEF_W; }
  rowHeight(r, si) { const s = this.sh(si); if (s.hr.includes(r) || this.filterHidden(r, si)) return 0; return s.rowH[r] != null ? s.rowH[r] : DEF_H; }
  filterHidden(r, si) { const f = this.filterRows.get(si === undefined ? this.si : si); return f ? f.has(r) : false; }

  /* ----- filter ----- */
  applyFilter(si, silent) {
    const s = this.sh(si), set = new Set();
    if (s.filter && s.filter.hidden) {
      const f = s.filter;
      for (let r = f.r1 + 1; r <= f.r2; r++) {
        for (const c in f.hidden) {
          const list = f.hidden[c]; if (!list || !list.length) continue;
          const x = this.calc.get(si, r, +c); const disp = XL.formatValue(x, this.style(this.cell(r, +c, si) && this.cell(r, +c, si).s));
          if (list.includes(disp)) { set.add(r); break; }
        }
      }
    }
    this.filterRows.set(si, set);
    if (!silent) this.emit('filter');
  }

  /* ----- sheets ----- */
  addSheet(name) {
    this.snap('Add sheet', () => { let n = 1, nm; do { nm = name || 'Sheet' + (this.d.sheets.length + n++); } while (this.d.sheets.some(s => s.name.toLowerCase() === nm.toLowerCase()) && !name); this.d.sheets.push(blankSheet(nm)); this.si = this.d.sheets.length - 1; });
  }
  renameSheet(i, nm) {
    nm = nm.trim().slice(0, 31).replace(/[\[\]:*?\/\\]/g, ''); if (!nm) return false;
    if (this.d.sheets.some((s, k) => k !== i && s.name.toLowerCase() === nm.toLowerCase())) return false;
    const old = this.d.sheets[i].name;
    this.snap('Rename sheet', () => {
      this.d.sheets[i].name = nm;
      const q = x => /[^A-Za-z0-9_]/.test(x) ? "'" + x.replace(/'/g, "''") + "'" : x;
      const rx = new RegExp("(^|[^\\w.'])(" + (/[^A-Za-z0-9_]/.test(old) ? "'" + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "''") + "'" : old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + ")!", 'gi');
      this.d.sheets.forEach(s => { for (const k in s.cells) { const v = s.cells[k].v; if (typeof v === 'string' && v[0] === '=') s.cells[k].v = v.replace(rx, (m, p) => p + q(nm) + '!'); } });
    });
    return true;
  }
  deleteSheet(i) {
    if (this.d.sheets.length < 2) return false;
    this.snap('Delete sheet', () => { this.d.sheets.splice(i, 1); this.si = Math.min(this.si, this.d.sheets.length - 1); });
    return true;
  }
  duplicateSheet(i) {
    this.snap('Duplicate sheet', () => { const c = JSON.parse(JSON.stringify(this.d.sheets[i])); let n = 2, nm; do { nm = c.name + ' (' + n++ + ')'; } while (this.d.sheets.some(s => s.name === nm)); c.name = nm; c.charts.forEach(ch => ch.id = 'ch' + Math.random().toString(36).slice(2, 8)); this.d.sheets.splice(i + 1, 0, c); this.si = i + 1; });
  }
  moveSheet(from, to) {
    if (from === to) return;
    this.snap('Move sheet', () => { const [s] = this.d.sheets.splice(from, 1); this.d.sheets.splice(to, 0, s); this.si = to; });
  }

  /* ----- structural: insert / delete rows & cols ----- */
  insertAt(axis, at, n) {
    this.snap('Insert ' + axis + 's', () => this._shift(axis, at, n));
  }
  deleteAt(axis, at, n) {
    this.snap('Delete ' + axis + 's', () => this._shift(axis, at, -n));
  }
  _shift(axis, at, count) {
    const s = this.sheet, isR = axis === 'row', cells = {};
    const nIdx = v => { if (count > 0) return v >= at ? v + count : v; const n = -count; if (v >= at && v < at + n) return -1; return v >= at + n ? v - n : v; };
    for (const k in s.cells) { let [r, c] = unkey(k); const t = isR ? r : c; const nt = nIdx(t); if (nt < 0) continue; if (isR) r = nt; else c = nt; if (r < ROWS && c < COLS) cells[key(r, c)] = s.cells[k]; }
    s.cells = cells;
    const shDim = m => { const o = {}; for (const k in m) { const nt = nIdx(+k); if (nt >= 0) o[nt] = m[k]; } return o; };
    const shList = l => l.map(nIdx).filter(x => x >= 0);
    if (isR) { s.rowH = shDim(s.rowH); s.hr = shList(s.hr); if (s.frozen.r > at && count < 0) s.frozen.r = Math.max(0, s.frozen.r + count); } else { s.colW = shDim(s.colW); s.hc = shList(s.hc); }
    const notes = {}; for (const k in s.notes) { let [r, c] = unkey(k); const nt = nIdx(isR ? r : c); if (nt < 0) continue; if (isR) r = nt; else c = nt; notes[key(r, c)] = s.notes[k]; } s.notes = notes;
    const fixG = g => { const str = shiftRangeStr(WX.rangeStr(g), axis, at, count); return str ? WX.parseRange(str) : null; };
    s.merges = s.merges.map(fixG).filter(Boolean);
    s.cf = s.cf.map(x => { const r = shiftRangeStr(x.range, axis, at, count); return r ? Object.assign(x, { range: r }) : null; }).filter(Boolean);
    s.dv = s.dv.map(x => { const r = shiftRangeStr(x.range, axis, at, count); return r ? Object.assign(x, { range: r }) : null; }).filter(Boolean);
    s.tables = s.tables.map(x => { const r = shiftRangeStr(x.range, axis, at, count); return r ? Object.assign(x, { range: r }) : null; }).filter(Boolean);
    s.charts.forEach(ch => { if (ch.sheet === undefined || ch.sheet === this.si) { const r = shiftRangeStr(ch.range, axis, at, count); if (r) ch.range = r; } });
    if (s.filter) { const g = fixG(s.filter); if (g) Object.assign(s.filter, g); else s.filter = null; }
    // formulas in every sheet
    const own = s.name;
    this.d.sheets.forEach(sh => { for (const k in sh.cells) { const v = sh.cells[k].v; if (typeof v === 'string' && v[0] === '=') sh.cells[k].v = XL.adjustFormula(v, sh.name, own, axis, at, count); } });
    this.applyFilter(this.si, true);
  }

  /* ----- clear ----- */
  clear(ranges, what) { // what: all|contents|formats
    this.tx('Clear', () => {
      for (const g of ranges) {
        for (const k of Object.keys(this.sheet.cells)) {
          const [r, c] = unkey(k); if (r < g.r1 || r > g.r2 || c < g.c1 || c > g.c2) continue;
          const x = this.sheet.cells[k];
          if (what === 'contents') this.putCell(this.si, r, c, x.s ? { s: x.s } : undefined);
          else if (what === 'formats') this.putCell(this.si, r, c, x.v !== undefined ? { v: x.v } : undefined);
          else this.putCell(this.si, r, c, undefined);
        }
      }
    });
  }

  /* ----- clipboard payload ----- */
  grab(g, si) {
    si = si === undefined ? this.si : si;
    const rows = [];
    for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) { const x = this.cell(r, c, si); row.push(x ? { v: x.v, s: x.s } : null); } rows.push(row); }
    const merges = this.sh(si).merges.filter(m => m.r1 >= g.r1 && m.r2 <= g.r2 && m.c1 >= g.c1 && m.c2 <= g.c2).map(m => ({ r1: m.r1 - g.r1, c1: m.c1 - g.c1, r2: m.r2 - g.r1, c2: m.c2 - g.c1 }));
    return { si, g: Object.assign({}, g), rows, merges };
  }
  toTSV(g, si) { const out = []; for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) { let t = this.display(r, c, si); if (/[\t\n"]/.test(t)) t = '"' + t.replace(/"/g, '""') + '"'; row.push(t); } out.push(row.join('\t')); } return out.join('\n'); }
  toHTML(g, si) {
    let h = '<table>';
    for (let r = g.r1; r <= g.r2; r++) { h += '<tr>'; for (let c = g.c1; c <= g.c2; c++) { const x = this.cell(r, c, si), st = this.style(x && x.s); let css = ''; if (st.b) css += 'font-weight:bold;'; if (st.i) css += 'font-style:italic;'; if (st.color) css += 'color:' + st.color + ';'; if (st.bg) css += 'background:' + st.bg + ';'; h += '<td style="' + css + '">' + WX.esc(this.display(r, c, si)) + '</td>'; } h += '</tr>'; }
    return h + '</table>';
  }
  /** paste a grab payload at (r,c). mode: all|values|formulas|formats|transpose */
  drop(clip, r0, c0, mode, move) {
    mode = mode || 'all';
    const dR = r0 - clip.g.r1, dC = c0 - clip.g.c1;
    this.tx('Paste', () => {
      const R = clip.rows.length, C = clip.rows[0].length;
      const tr = mode === 'transpose';
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
        const src = clip.rows[i][j]; const r = tr ? r0 + j : r0 + i, c = tr ? c0 + i : c0 + j;
        if (r >= ROWS || c >= COLS) continue;
        const dst = this.cell(r, c);
        let nv = src ? src.v : undefined;
        if (typeof nv === 'string' && nv[0] === '=' && mode !== 'values') nv = XL.shiftFormula(nv, tr ? 0 : dR, tr ? 0 : dC);
        else if (typeof nv === 'string' && nv[0] === '=' && mode === 'values') nv = this.calc.get(clip.si, clip.g.r1 + i, clip.g.c1 + j);
        if (nv && typeof nv === 'object' && nv.e) nv = nv.e;
        let obj;
        if (mode === 'values' || mode === 'formulas') obj = { v: nv, s: dst && dst.s };
        else if (mode === 'formats') obj = { v: dst && dst.v, s: src && src.s };
        else obj = { v: nv, s: src && src.s };
        this.putCell(this.si, r, c, obj);
      }
      if (mode === 'all' && clip.merges) clip.merges.forEach(m => { const g = { r1: m.r1 + r0, c1: m.c1 + c0, r2: m.r2 + r0, c2: m.c2 + c0 }; this.sheet.merges = this.sheet.merges.filter(x => !(x.r1 <= g.r2 && x.r2 >= g.r1 && x.c1 <= g.c2 && x.c2 >= g.c1)); this.sheet.merges.push(g); });
    });
  }

  /* ----- fill ----- */
  fill(src, dst, dir) { // src: range, dst: full range incl src; dir: down|up|right|left
    const down = dir === 'down' || dir === 'up', fwd = dir === 'down' || dir === 'right';
    this.tx('Fill', () => {
      const lines = down ? (src.c2 - src.c1 + 1) : (src.r2 - src.r1 + 1);
      for (let l = 0; l < lines; l++) {
        const srcCells = []; const sLen = down ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
        for (let i = 0; i < sLen; i++) { const r = down ? src.r1 + i : src.r1 + l, c = down ? src.c1 + l : src.c1 + i; srcCells.push({ r, c, x: this.cell(r, c) }); }
        const total = down ? dst.r2 - dst.r1 + 1 : dst.c2 - dst.c1 + 1;
        const series = this.detectSeries(srcCells.map(s => s.x));
        for (let k = sLen; k < total; k++) {
          const n = k - sLen;                          // number of steps beyond source
          const pos = fwd ? (down ? src.r1 : src.c1) + k : (down ? src.r2 : src.c2) - k;
          const r = down ? pos : src.r1 + l, c = down ? src.c1 + l : pos;
          if (r < 0 || c < 0 || r >= ROWS || c >= COLS) continue;
          const sIdx = fwd ? k % sLen : (sLen - 1 - (k % sLen)) % sLen;
          const base = srcCells[sIdx];
          let v = base.x ? base.x.v : undefined;
          if (series && series.next) v = series.next(fwd ? n + 1 : -(n + 1), sIdx);
          else if (typeof v === 'string' && v[0] === '=') v = XL.shiftFormula(v, r - base.r, c - base.c);
          const bs = base.x && base.x.s;
          let s2 = bs;
          if (series && series.nf && !this.style(bs).nf) s2 = this.intern(Object.assign({}, this.style(bs), { nf: series.nf }));
          this.putCell(this.si, r, c, v === undefined && !s2 ? undefined : { v, s: s2 });
        }
      }
    });
  }
  detectSeries(cells) {
    const vals = cells.map(x => x ? x.v : undefined);
    if (vals.some(v => v === undefined)) return null;
    const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    if (vals.every(v => typeof v === 'number')) {
      if (vals.length === 1) return null;
      const step = vals[1] - vals[0]; if (!vals.every((v, i) => i === 0 || Math.abs(v - vals[i - 1] - step) < 1e-9)) return null;
      const last = vals[vals.length - 1], isDate = this.style(cells[0].s).nf === 'date';
      return { next: n => +(last + step * n).toPrecision(15), nf: isDate ? 'date' : undefined };
    }
    if (vals.every(v => typeof v === 'string' && !/^=/.test(v))) {
      for (const list of [MON, DAY]) {
        const idx = vals.map(v => { const l = v.toLowerCase(); return list.findIndex(m => m === l || m.slice(0, 3) === l); });
        if (idx.every(i => i >= 0)) {
          const step = vals.length > 1 ? ((idx[1] - idx[0]) + list.length) % list.length || 1 : 1, L = list.length;
          const last = idx[idx.length - 1], sample = vals[vals.length - 1], full = sample.length > 3;
          return { next: n => { const nm = list[(((last + step * n) % L) + L) % L]; const t = full ? nm : nm.slice(0, 3); return sample === sample.toUpperCase() ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1); } };
        }
      }
      const m = vals.map(v => /^(.*?)(-?\d+)(\D*)$/.exec(v));
      if (m.every(Boolean) && m.every(x => x[1] === m[0][1] && x[3] === m[0][3])) {
        const step = m.length > 1 ? +m[1][2] - +m[0][2] : 1, last = +m[m.length - 1][2], w = m[0][2].length;
        return { next: n => m[0][1] + String(last + step * n).padStart(m[0][2][0] === '0' ? w : 0, '0') + m[0][3] };
      }
    }
    return null;
  }

  /* ----- sort ----- */
  sortRange(g, keys, header) {
    const r0 = header ? g.r1 + 1 : g.r1; if (r0 >= g.r2) return;
    this.tx('Sort', () => {
      const rows = [];
      for (let r = r0; r <= g.r2; r++) { const cells = []; for (let c = g.c1; c <= g.c2; c++) { const x = this.cell(r, c); cells.push(x ? { v: x.v, s: x.s } : null); } rows.push({ r, cells, vals: keys.map(k => this.value(r, k.col)) }); }
      const blank = v => v === null || v === undefined || v === '';
      rows.sort((a, b) => {
        for (let i = 0; i < keys.length; i++) {
          const x = a.vals[i], y = b.vals[i]; if (blank(x) && blank(y)) continue; if (blank(x)) return 1; if (blank(y)) return -1;
          const cmp = XL.cmpVals(x, y) * (keys[i].desc ? -1 : 1); if (cmp) return cmp;
        }
        return a.r - b.r;
      });
      rows.forEach((row, i) => {
        const r = r0 + i;
        row.cells.forEach((x, j) => { let o = x; if (o && typeof o.v === 'string' && o.v[0] === '=') o = { v: XL.shiftFormula(o.v, r - row.r, 0), s: o.s }; this.putCell(this.si, r, g.c1 + j, o || undefined); });
      });
    });
  }

  /* ----- find ----- */
  find(q, o) {
    o = o || {}; const out = [];
    const sheets = o.all ? this.d.sheets.map((_, i) => i) : [this.si];
    let rx = null;
    if (o.regex) { try { rx = new RegExp(q, o.match ? '' : 'i'); } catch (e) { return out; } }
    const needle = o.match ? q : q.toLowerCase();
    for (const si of sheets) {
      const cells = this.sh(si).cells;
      const keys = Object.keys(cells).map(unkey).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [r, c] of keys) {
        const x = cells[key(r, c)]; if (x.v === undefined) continue;
        let text = o.formulas ? (typeof x.v === 'string' ? x.v : String(x.v)) : this.display(r, c, si);
        let hit;
        if (rx) hit = rx.test(text);
        else { const t = o.match ? text : text.toLowerCase(); hit = o.whole ? t === needle : t.includes(needle); }
        if (hit) out.push({ si, r, c, text });
      }
    }
    return out;
  }
  replaceAll(q, rep, o) {
    const hits = this.find(q, Object.assign({}, o, { formulas: true })); let n = 0;
    this.tx('Replace', () => {
      hits.forEach(h => {
        const x = this.cell(h.r, h.c, h.si); const t = typeof x.v === 'string' ? x.v : String(x.v);
        let nt;
        if (o && o.regex) nt = t.replace(new RegExp(q, (o.match ? '' : 'i') + 'g'), rep);
        else if (o && o.whole) nt = rep;
        else nt = t.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), (o && o.match ? '' : 'i') + 'g'), () => rep);
        if (nt !== t) { this.setInput(h.r, h.c, nt, h.si); n++; }
      });
    });
    return n;
  }

  /* ----- other data tools ----- */
  removeDuplicates(g, cols, header) {
    const seen = new Set(); let removed = 0; const r0 = header ? g.r1 + 1 : g.r1;
    this.tx('Remove duplicates', () => {
      const keep = [];
      for (let r = r0; r <= g.r2; r++) {
        const k = cols.map(c => String(this.value(r, c)).toLowerCase()).join('\u0001');
        if (seen.has(k)) removed++; else { seen.add(k); const row = []; for (let c = g.c1; c <= g.c2; c++) { const x = this.cell(r, c); row.push(x ? { v: x.v, s: x.s } : null); } keep.push(row); }
      }
      for (let r = r0; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) this.putCell(this.si, r, c, undefined);
      keep.forEach((row, i) => row.forEach((x, j) => this.putCell(this.si, r0 + i, g.c1 + j, x || undefined)));
    });
    return removed;
  }
  textToColumns(g, delim) {
    this.tx('Text to columns', () => {
      for (let r = g.r1; r <= g.r2; r++) {
        const t = this.display(r, g.c1); if (!t) continue;
        const parts = delim === 'space' ? t.trim().split(/\s+/) : t.split(delim === 'tab' ? '\t' : delim === 'comma' ? ',' : delim === 'semicolon' ? ';' : delim);
        parts.forEach((p, i) => this.setInput(r, g.c1 + i, p.trim()));
      }
    });
  }
  goalSeek(setCell, target, changeCell) {
    const si = this.si; const cs = this.cell(changeCell.r, changeCell.c); const orig = cs ? cs.v : undefined;
    const f = x => { this.sheet.cells[key(changeCell.r, changeCell.c)] = { v: x, s: cs && cs.s }; this.calc.invalidate(); const v = this.calc.get(si, setCell.r, setCell.c); if (typeof v !== 'number') throw new Error('The target cell must evaluate to a number'); return v - target; };
    let x0 = typeof orig === 'number' ? orig : 1, x1 = x0 + 1, f0, f1;
    try {
      f0 = f(x0);
      for (let i = 0; i < 80; i++) { f1 = f(x1); if (Math.abs(f1) < 1e-9) break; const d = f1 - f0; if (d === 0) { x1 += 1; continue; } const x2 = x1 - f1 * (x1 - x0) / d; x0 = x1; f0 = f1; x1 = x2; }
      const ok = Math.abs(f(x1)) < 1e-4;
      if (cs) this.sheet.cells[key(changeCell.r, changeCell.c)] = cs; else delete this.sheet.cells[key(changeCell.r, changeCell.c)];
      this.calc.invalidate();
      if (ok) this.tx('Goal seek', () => this.putCell(si, changeCell.r, changeCell.c, { v: +x1.toPrecision(12), s: cs && cs.s }));
      return ok ? +x1.toPrecision(12) : null;
    } catch (e) { if (cs) this.sheet.cells[key(changeCell.r, changeCell.c)] = cs; else delete this.sheet.cells[key(changeCell.r, changeCell.c)]; this.calc.invalidate(); throw e; }
  }
  /** profile columns of a range */
  profile(g) {
    const out = [];
    for (let c = g.c1; c <= g.c2; c++) {
      const vals = []; for (let r = g.r1 + 1; r <= g.r2; r++) vals.push(this.value(r, c));
      const nn = vals.filter(v => v !== null && v !== undefined && v !== ''), nums = nn.filter(v => typeof v === 'number');
      const uniq = new Set(nn.map(String));
      const o = { col: c, name: String(this.value(g.r1, c) ?? XL.colName(c)), count: vals.length, filled: nn.length, blanks: vals.length - nn.length, unique: uniq.size, type: nums.length === nn.length && nn.length ? 'Number' : nums.length ? 'Mixed' : 'Text', errors: nn.filter(XL.isErr).length };
      if (nums.length) { const s = nums.slice().sort((a, b) => a - b), sum = nums.reduce((a, b) => a + b, 0); o.min = s[0]; o.max = s[s.length - 1]; o.mean = sum / nums.length; o.median = s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; o.sum = sum; }
      else { const f = new Map(); nn.forEach(v => f.set(String(v), (f.get(String(v)) || 0) + 1)); o.top = [...f].sort((a, b) => b[1] - a[1]).slice(0, 3); }
      out.push(o);
    }
    return out;
  }
  /** build pivot output rows from config */
  pivotRows(cfg) {
    const g = WX.parseRange(cfg.src), data = []; const hdr = [];
    for (let c = g.c1; c <= g.c2; c++) hdr.push(String(this.value(g.r1, c) ?? ''));
    for (let r = g.r1 + 1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(this.value(r, c)); data.push(row); }
    const rIdx = cfg.rows.map(n => hdr.indexOf(n)).filter(i => i >= 0), cIdx = cfg.cols.map(n => hdr.indexOf(n)).filter(i => i >= 0);
    const vIdx = cfg.vals.map(v => ({ i: hdr.indexOf(v.field), agg: v.agg })).filter(v => v.i >= 0);
    if (!vIdx.length) throw new Error('Add at least one field to Values');
    const rk = r => rIdx.map(i => String(r[i] ?? '')).join(' | '), ck = r => cIdx.map(i => String(r[i] ?? '')).join(' | ');
    const rKeys = [...new Set(data.map(rk))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), cKeys = cIdx.length ? [...new Set(data.map(ck))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : [''];
    const agg = (rows, v) => {
      const xs = rows.map(r => r[v.i]), ns = xs.filter(x => typeof x === 'number');
      switch (v.agg) { case 'count': return xs.filter(x => x !== null && x !== '').length; case 'avg': return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null; case 'min': return ns.length ? Math.min(...ns) : null; case 'max': return ns.length ? Math.max(...ns) : null; case 'distinct': return new Set(xs.map(String)).size; default: return ns.reduce((a, b) => a + b, 0); }
    };
    const out = []; const label = v => (v.agg === 'sum' ? 'Sum' : v.agg === 'avg' ? 'Average' : v.agg === 'count' ? 'Count' : v.agg === 'distinct' ? 'Distinct' : v.agg === 'min' ? 'Min' : 'Max') + ' of ' + hdr[v.i];
    const head1 = [cfg.rows.join(' / ') || 'Row Labels'];
    cKeys.forEach(ck2 => vIdx.forEach(v => head1.push((ck2 ? ck2 + ' - ' : '') + label(v))));
    if (cIdx.length) vIdx.forEach(v => head1.push('Total ' + label(v)));
    out.push(head1);
    const colTotals = [];
    rKeys.forEach(k => {
      const rows = data.filter(r => rk(r) === k), line = [k];
      cKeys.forEach(ck2 => vIdx.forEach(v => line.push(agg(rows.filter(r => !cIdx.length || ck(r) === ck2), v))));
      if (cIdx.length) vIdx.forEach(v => line.push(agg(rows, v)));
      out.push(line);
    });
    if (cfg.totals !== false) {
      const line = ['Grand Total'];
      cKeys.forEach(ck2 => vIdx.forEach(v => line.push(agg(data.filter(r => !cIdx.length || ck(r) === ck2), v))));
      if (cIdx.length) vIdx.forEach(v => line.push(agg(data, v)));
      out.push(line);
    }
    return out;
  }
  stats() {
    let cells = 0, formulas = 0, chars = 0, notes = 0, charts = 0; this.d.sheets.forEach(s => { for (const k in s.cells) { const x = s.cells[k]; if (x.v !== undefined) { cells++; if (typeof x.v === 'string') { chars += x.v.length; if (x.v[0] === '=') formulas++; } } } notes += Object.keys(s.notes).length; charts += s.charts.length; });
    return { sheets: this.d.sheets.length, cells, formulas, notes, charts, names: Object.keys(this.d.names).length, styles: this.d.styles.length, bytes: JSON.stringify(this.d).length };
  }
}
WX.Book = Book;
WX.shiftRangeStr = shiftRangeStr;
})();
