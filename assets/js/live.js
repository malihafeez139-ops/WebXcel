/* WebXcel real-time co-editing.
 * Every local change is turned into small operations (changed cells, sheet settings) and sent at once;
 * other open copies of the same spreadsheet (other people, or the same account on another laptop)
 * pull those operations about once a second and patch only the cells that changed. */
(function () {
'use strict';
const WX = window.WX, E = WX.Editor.prototype;
const PULL_MS = 900, HIDDEN_MS = 4000, PUSH_DELAY = 120;

Object.assign(E, {
  /* json of one cell, with its style as an object (style numbers differ between browsers) */
  liveCellJson(c) {
    if (!c) return null;
    const o = {};
    if (c.v !== undefined && c.v !== null) o.v = c.v;
    if (c.s) { const st = this.book.style(c.s); if (st && Object.keys(st).length) o.st = st; }
    return (o.v === undefined && !o.st) ? null : JSON.stringify(o);
  },
  liveSheetMeta(s) { const m = {}; for (const k in s) if (k !== 'cells') m[k] = s[k]; return m; },
  liveSnapshot() {
    const d = this.book.d;
    return {
      book: JSON.stringify({ names: d.names, props: d.props }),
      metas: d.sheets.map(s => JSON.stringify(this.liveSheetMeta(s))),
      cells: d.sheets.map(s => { const m = new Map(); for (const k in s.cells) { const j = this.liveCellJson(s.cells[k]); if (j) m.set(k, j); } return m; })
    };
  },
  liveDiff(base, cur) {
    if (!base || base.metas.length !== cur.metas.length) return [{ t: 'full', data: this.book.d }];
    const ops = [];
    if (base.book !== cur.book) ops.push({ t: 'book', names: this.book.d.names, props: this.book.d.props });
    cur.metas.forEach((m, si) => {
      if (m !== base.metas[si]) ops.push({ t: 'sheet', si, meta: JSON.parse(m) });
      const set = {}; let n = 0; const b = base.cells[si], c = cur.cells[si];
      c.forEach((j, k) => { if (b.get(k) !== j) { set[k] = JSON.parse(j); n++; } });
      b.forEach((j, k) => { if (!c.has(k)) { set[k] = null; n++; } });
      if (n) ops.push({ t: 'cells', si, set });
    });
    if (ops.length > 40 || JSON.stringify(ops).length > 1500000) return [{ t: 'full', data: this.book.d }];
    return ops;
  },

  startPolling() {
    if (!this.id) return;
    this.cid = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join('');
    this.opsLast = typeof this.boot.opsLast === 'number' ? this.boot.opsLast : -1;
    this.liveBase = this.liveSnapshot();
    this.book.on(() => this.livePushSoon());
    const tick = async () => {
      if (!document.hidden || Date.now() - (this.liveLastTick || 0) > HIDDEN_MS) { this.liveLastTick = Date.now(); await this.liveSync(); }
      this.pollT = setTimeout(tick, document.hidden ? HIDDEN_MS : PULL_MS);
    };
    this.pollT = setTimeout(tick, 400);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.liveSync(); });
    window.addEventListener('pagehide', () => { if (this.role !== 'viewer') this.liveSync(true); });
  },
  livePushSoon() {
    if (this.role === 'viewer' || this.liveApplying) return;
    clearTimeout(this.livePushT); this.livePushT = setTimeout(() => this.liveSync(), PUSH_DELAY);
  },
  async liveSync(keepalive) {
    if (this.liveBusy) { this.liveAgain = true; return; }
    this.liveBusy = true;
    let cur = null, ops = null;
    try {
      if (this.role !== 'viewer' && this.opsLast >= 0 && this.liveBase) {
        cur = this.liveSnapshot(); const o = this.liveDiff(this.liveBase, cur); if (o.length) ops = o;
      }
      const S = this.g.sel;
      const r = await WX.api('api/book.php?action=sync', { id: this.id, token: this.token, cid: this.cid, since: this.opsLast, ops, sheet: this.book.si, r: S.r, c: S.c }, { keepalive: !!keepalive });
      if (ops) { this.liveBase = cur; this.liveErr = 0; }
      if (this.opsLast < 0) { this.opsLast = r.last || 0; this.liveBase = this.liveSnapshot(); }
      else { if (r.ops && r.ops.length) this.liveApply(r.ops); if (typeof r.last === 'number') this.opsLast = Math.max(this.opsLast, r.last); }
      if (this.liveDeferredFull && !this.g.editing) { const f = this.liveDeferredFull; this.liveDeferredFull = null; this.liveApplyFull(f); }
      this.setPeers(r.presence || []);
      if (this.liveOff) { this.liveOff = false; WX.toast('Live editing reconnected', 'ok'); }
    } catch (e) {
      this.liveErr = (this.liveErr || 0) + 1;
      if (this.liveErr === 4 && !this.liveOff) { this.liveOff = true; WX.toast('Live editing paused – checking the connection…', 'info'); }
    } finally {
      this.liveBusy = false;
      if (this.liveAgain) { this.liveAgain = false; setTimeout(() => this.liveSync(), 30); }
    }
  },
  liveApplyFull(data) {
    this.liveApplying = true;
    try { this.replaceData(data); } finally { this.liveApplying = false; }
    this.liveBase = this.liveSnapshot();
  },
  liveApply(list) {
    const bk = this.book, d = bk.d; let touched = false, structural = false, who = '';
    this.liveApplying = true;
    try {
      for (const entry of list) {
        who = entry.by || who;
        for (const op of (entry.ops || [])) {
          if (op.t === 'full') {
            if (this.g.editing) this.liveDeferredFull = op.data;
            else { this.liveApplying = false; this.liveApplyFull(op.data); this.liveApplying = true; }
            touched = structural = true; continue;
          }
          if (op.t === 'book') { if (op.names) d.names = op.names; if (op.props) d.props = op.props; this.liveBase.book = JSON.stringify({ names: d.names, props: d.props }); touched = true; continue; }
          const sh = d.sheets[op.si]; if (!sh) continue;
          if (op.t === 'sheet' && op.meta) {
            for (const k in op.meta) if (k !== 'cells') sh[k] = op.meta[k];
            if (this.liveBase.metas[op.si] !== undefined) this.liveBase.metas[op.si] = JSON.stringify(this.liveSheetMeta(sh));
            touched = structural = true;
          } else if (op.t === 'cells' && op.set) {
            const base = this.liveBase.cells[op.si] || new Map();
            for (const k in op.set) {
              const local = this.liveCellJson(sh.cells[k]);
              if (local !== (base.get(k) || null)) continue;   // we changed this cell and have not sent it yet – ours wins
              const c = op.set[k];
              if (!c) delete sh.cells[k];
              else { const o = {}; if (c.v !== undefined && c.v !== null) o.v = c.v; if (c.st) { const s = bk.intern(c.st); if (s) o.s = s; } if (o.v === undefined && !o.s) delete sh.cells[k]; else sh.cells[k] = o; }
              const j = this.liveCellJson(sh.cells[k]); if (j) base.set(k, j); else base.delete(k);
              touched = true;
            }
            this.liveBase.cells[op.si] = base;
          }
        }
      }
      if (touched) {
        bk.calc.invalidate(); if (bk.calc.asts) bk.calc.asts.clear();
        if (structural) { bk.styleIdx = null; this.g.geo(); this.renderTabs(); }
        this.g.cfKey = null; this.g.draw(); this.syncUI && this.syncUI(true);
        const now = Date.now();
        if (who && now - (this.liveToastAt || 0) > 15000) { this.liveToastAt = now; WX.toast(who + ' is editing this spreadsheet live', 'info'); }
      }
    } finally { this.liveApplying = false; }
  }
});

})();
