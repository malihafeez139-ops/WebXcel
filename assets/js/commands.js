/* WebXcel editor commands, clipboard, shortcuts, context menus, autocomplete */
(function () {
'use strict';
const WX = window.WX, XL = window.XL, h = WX.h, I = WX.icon, E = WX.Editor.prototype;
const uid = () => 'o' + Math.random().toString(36).slice(2, 9);

WX.CELL_STYLES = [
  { name: 'Normal', style: { b: false, i: false, color: undefined, bg: undefined, fs: undefined, bt: undefined, bb: undefined }, css: {} },
  { name: 'Good', style: { bg: '#c6efce', color: '#006100' }, css: { background: '#c6efce', color: '#006100' } },
  { name: 'Bad', style: { bg: '#ffc7ce', color: '#9c0006' }, css: { background: '#ffc7ce', color: '#9c0006' } },
  { name: 'Neutral', style: { bg: '#ffeb9c', color: '#9c5700' }, css: { background: '#ffeb9c', color: '#9c5700' } },
  { name: 'Title', style: { b: true, fs: 18, color: '#217346' }, css: { fontWeight: 700, color: '#217346', fontSize: '14px' } },
  { name: 'Heading', style: { b: true, fs: 12, bb: 'medium|#217346', color: '#1c2430' }, css: { fontWeight: 700, borderBottom: '2px solid #217346' } },
  { name: 'Accent', style: { bg: '#217346', color: '#ffffff', b: true }, css: { background: '#217346', color: '#fff' } },
  { name: 'Note', style: { bg: '#fff8c5', color: '#5c4b00', i: true }, css: { background: '#fff8c5', color: '#5c4b00' } },
  { name: 'Input', style: { bg: '#fff2cc', color: '#3f3f76' }, css: { background: '#fff2cc', color: '#3f3f76' } },
  { name: 'Calculation', style: { bg: '#f2f2f2', color: '#fa7d00', b: true }, css: { background: '#f2f2f2', color: '#fa7d00' } },
  { name: 'Warning', style: { color: '#ff0000', b: true }, css: { color: '#f00' } },
  { name: 'Total', style: { b: true, bt: 'thin|#000000', bb: 'double|#000000' }, css: { fontWeight: 700, borderTop: '1px solid', borderBottom: '3px double' } },
  { name: 'Glass', style: { bg: '#e0f2fe', grad: '#ede9fe', color: '#1e3a8a' }, css: { background: 'linear-gradient(90deg,#e0f2fe,#ede9fe)', color: '#1e3a8a' } },
  { name: 'Sunset', style: { bg: '#ffedd5', grad: '#fecdd3', color: '#9a3412' }, css: { background: 'linear-gradient(90deg,#ffedd5,#fecdd3)', color: '#9a3412' } },
  { name: 'Mint', style: { bg: '#d1fae5', grad: '#cffafe', color: '#065f46' }, css: { background: 'linear-gradient(90deg,#d1fae5,#cffafe)', color: '#065f46' } },
  { name: 'Midnight', style: { bg: '#0f172a', grad: '#312e81', color: '#e0e7ff', b: true }, css: { background: 'linear-gradient(90deg,#0f172a,#312e81)', color: '#e0e7ff' } },
];

Object.assign(E, {
  /* ---------- command dispatcher ---------- */
  cmd(name, arg) {
    if (this.role === 'viewer' && !WX.READ_OK.has(name) && !/^(chart|spark|scrape)/.test(name) === false) { }
    if (this.role === 'viewer' && !WX.READ_OK.has(name)) { WX.toast('You have view-only access to this spreadsheet', 'err'); return; }
    const g = this.g, bk = this.book, S = g.sel, P = g.primary(), st = bk.styleAt(S.r, S.c);
    const toggle = k => this.fmt({ [k]: !st[k] });
    const sheetObjs = () => this.sheet;
    switch (name) {
      /* file */
      case 'file': this.backstage.classList.add('on'); break;
      case 'close': this.saveNow().finally(() => location.href = 'dashboard.php'); break;
      case 'open': location.href = 'dashboard.php'; break;
      case 'newbook': window.open('dashboard.php?new=1', '_blank'); break;
      case 'save': this.saveNow(false, '').then(() => WX.toast('Saved', 'ok')); break;
      case 'savever': WX.prompt('Save a named version', 'Version name', 'Milestone ' + new Date().toLocaleDateString()).then(v => { if (v) this.saveNow(false, v).then(() => WX.toast('Version saved', 'ok')); }); break;
      case 'saveas': case 'duplicate': this.saveNow().then(() => WX.api('api/book.php?action=duplicate', { id: this.id, token: this.token })).then(r => { WX.toast('Copy created', 'ok'); setTimeout(() => location.href = 'editor.php?id=' + r.id, 500); }).catch(e => WX.toast(e.message, 'err')); break;
      case 'rename': this.titleInp.focus(); this.titleInp.select(); break;
      case 'print': this.printDialog(); break;
      case 'exportcsv': this.exportCSV(); break; case 'exportxlsx': this.exportXLSX(); break; case 'exportjson': this.exportJSON(); break; case 'exporthtml': this.exportHTML(); break; case 'exportmd': this.exportMD(); break; case 'exportpdf': this.printDialog(true); break;
      case 'importfile': this.importDialog(); break;
      case 'properties': this.propsDialog(); break;
      case 'versions': this.versionsDialog(); break; case 'activity': this.activityDialog(); break;
      case 'share': this.shareDialog(); break;
      case 'shortcuts': this.shortcutsDialog(); break;
      case 'palette': this.paletteDialog(); break;
      /* edit */
      case 'undo': { const l = bk.undo(); if (l) WX.toast('Undid: ' + l); break; }
      case 'redo': { const l = bk.redo(); if (l) WX.toast('Redid: ' + l); break; }
      case 'cut': case 'copy': document.execCommand(name); if (!this.clip || this.clip.at !== bk.version) this.doCopy(name === 'cut'); break;
      case 'paste': this.doPasteCmd(arg); break;
      case 'formatpainter': if (g.fmtPaint) { g.fmtPaint = null; } else g.fmtPaint = { from: Object.assign({}, P), grab: bk.grab(P), sticky: false }; this.syncRibbon(); break;
      case 'selectall': g.selectAll(); break;
      case 'selectregion': g.selectRange(bk.region(S.r, S.c)); break;
      case 'clearcontents': if (this.guard()) bk.clear(S.ranges, 'contents'); break;
      case 'clearall': if (this.guard()) bk.clear(S.ranges, 'all'); break;
      case 'clearformats': if (this.guard()) bk.clear(S.ranges, 'formats'); break;
      case 'filldown': if (this.guard()) { const f = WX.rng(P.r1, P.c1, P.r2, P.c2); if (P.r2 > P.r1) bk.fill(WX.rng(P.r1, P.c1, P.r1, P.c2), f, 'down'); else if (P.r1 > 0) { bk.fill(WX.rng(P.r1 - 1, P.c1, P.r1 - 1, P.c2), WX.rng(P.r1 - 1, P.c1, P.r1, P.c2), 'down'); } } break;
      case 'fillright': if (this.guard()) { if (P.c2 > P.c1) bk.fill(WX.rng(P.r1, P.c1, P.r2, P.c1), P, 'right'); else if (P.c1 > 0) bk.fill(WX.rng(P.r1, P.c1 - 1, P.r2, P.c1 - 1), WX.rng(P.r1, P.c1 - 1, P.r2, P.c1), 'right'); } break;
      case 'fillup': if (this.guard() && P.r2 > P.r1) bk.fill(WX.rng(P.r2, P.c1, P.r2, P.c2), P, 'up'); break;
      case 'fillleft': if (this.guard() && P.c2 > P.c1) bk.fill(WX.rng(P.r1, P.c2, P.r2, P.c2), P, 'left'); break;
      case 'fillseries': this.fillSeriesDialog(); break;
      case 'insertdate': if (this.guard()) bk.tx('Insert date', () => bk.setInput(S.r, S.c, new Date().toISOString().slice(0, 10))); break;
      case 'repeat': break;
      /* find */
      case 'find': this.findDialog(false); break; case 'replace': this.findDialog(true); break; case 'goto': WX.prompt('Go To', 'Cell, range or name (e.g. B5, A1:D10)', '').then(v => v && this.goto(v)); break;
      case 'selformulas': this.selectWhere((x) => typeof x.v === 'string' && x.v[0] === '='); break; case 'selnotes': this.selectWhere((x, r, c) => !!this.sheet.notes[r + ',' + c]); break; case 'selblanks': this.selectBlanks(); break;
      /* font */
      case 'bold': toggle('b'); break; case 'italic': toggle('i'); break; case 'underline': toggle('u'); break; case 'strike': toggle('st'); break;
      case 'fontfamily': this.fmt({ ff: arg === 'Inter' ? undefined : arg }); break;
      case 'fontsize': this.fmt({ fs: +arg === 11 ? undefined : +arg }); break;
      case 'fontinc': this.fmt(o => Object.assign(o, { fs: Math.min(96, (o.fs || 11) + 1) })); break; case 'fontdec': this.fmt(o => Object.assign(o, { fs: Math.max(6, (o.fs || 11) - 1) })); break;
      case 'align-left': this.fmt({ ha: st.ha === 'left' ? undefined : 'left' }); break; case 'align-center': this.fmt({ ha: st.ha === 'center' ? undefined : 'center' }); break; case 'align-right': this.fmt({ ha: st.ha === 'right' ? undefined : 'right' }); break;
      case 'valign-top': this.fmt({ va: 'top' }); break; case 'valign-middle': this.fmt({ va: 'middle' }); break; case 'valign-bottom': this.fmt({ va: 'bottom' }); break;
      case 'wrap': toggle('wrap'); break; case 'indent': this.fmt(o => Object.assign(o, { ind: Math.min(15, (o.ind || 0) + 1), ha: o.ha || 'left' })); break; case 'outdent': this.fmt(o => Object.assign(o, { ind: Math.max(0, (o.ind || 0) - 1) })); break;
      case 'merge': case 'merge-center': case 'merge-across': if (this.guard()) { if (name === 'merge-across') bk.tx('Merge across', () => { for (let r = P.r1; r <= P.r2; r++) bk.merge(WX.rng(r, P.c1, r, P.c2)); }); else if (bk.mergeAt(P.r1, P.c1) && name === 'merge-center' && P.r1 === P.r2 && P.c1 === P.c2) bk.unmerge(P); else if (P.r1 !== P.r2 || P.c1 !== P.c2) { bk.merge(P); if (name === 'merge-center') this.fmt({ ha: 'center' }); } g.selectRange(P); } break;
      case 'unmerge': if (this.guard()) bk.unmerge(P); break;
      case 'numfmt': this.fmt(o => { const n = { nf: arg === 'general' ? undefined : arg, dec: undefined, dfmt: undefined }; return Object.assign(o, n); }); break;
      case 'currency': this.fmt(o => Object.assign(o, { nf: o.nf === 'currency' ? undefined : 'currency', dec: undefined })); break;
      case 'percent': this.fmt(o => Object.assign(o, { nf: o.nf === 'percent' ? undefined : 'percent', dec: o.nf === 'percent' ? undefined : 0 })); break;
      case 'comma': this.fmt(o => Object.assign(o, { nf: 'number', dec: 2 })); break;
      case 'decinc': this.fmt(o => Object.assign(o, { nf: o.nf || 'number', dec: Math.min(15, (o.dec == null ? (o.nf === 'percent' ? 0 : 2) : o.dec) + 1) })); break;
      case 'decdec': this.fmt(o => Object.assign(o, { nf: o.nf || 'number', dec: Math.max(0, (o.dec == null ? (o.nf === 'percent' ? 0 : 2) : o.dec) - 1) })); break;
      case 'formatcells': this.formatCellsDialog(); break;
      case 'border-all': case 'border-outside': case 'border-thick': case 'border-bottom': case 'border-top': case 'border-left': case 'border-right': case 'border-double': case 'border-dashed': case 'border-none': this.applyBorder(name.slice(7), arg); break;
      /* cells */
      case 'insertrows': if (this.guard()) { bk.insertAt('row', P.r1, P.r2 - P.r1 + 1); g.geo(); } break; case 'insertcols': if (this.guard()) bk.insertAt('col', P.c1, P.c2 - P.c1 + 1); break;
      case 'deleterows': if (this.guard()) bk.deleteAt('row', P.r1, P.r2 - P.r1 + 1); break; case 'deletecols': if (this.guard()) bk.deleteAt('col', P.c1, P.c2 - P.c1 + 1); break;
      case 'insertcells': case 'deletecells': this.shiftCells(name === 'insertcells'); break;
      case 'rowheight': WX.prompt('Row height', 'Height in pixels', String(Math.round(g.rowY[P.r1 + 1] - g.rowY[P.r1]))).then(v => { if (v && !isNaN(v) && this.guard()) { bk.tx('Row height', () => { for (let r = P.r1; r <= Math.min(P.r2, P.r1 + 2000); r++) bk.setDim('rowH', r, Math.max(4, +v)); }); } }); break;
      case 'colwidth': WX.prompt('Column width', 'Width in pixels', String(Math.round(g.colX[P.c1 + 1] - g.colX[P.c1]))).then(v => { if (v && !isNaN(v) && this.guard()) { bk.tx('Column width', () => { for (let c = P.c1; c <= P.c2; c++) bk.setDim('colW', c, Math.max(8, +v)); }); } }); break;
      case 'autofit-col': for (let c = P.c1; c <= P.c2; c++) this.autofit('col', c); break; case 'autofit-row': for (let r = P.r1; r <= P.r2; r++) this.autofit('row', r); break;
      case 'hiderows': if (this.guard()) { const l = []; for (let r = P.r1; r <= P.r2; r++) l.push(r); bk.setHidden('hr', l, true); } break; case 'hidecols': if (this.guard()) { const l = []; for (let c = P.c1; c <= P.c2; c++) l.push(c); bk.setHidden('hc', l, true); } break;
      case 'unhiderows': { const l = []; for (let r = Math.max(0, P.r1 - 1); r <= P.r2 + 1; r++) l.push(r); bk.setHidden('hr', l, false); break; } case 'unhidecols': { const l = []; for (let c = Math.max(0, P.c1 - 1); c <= P.c2 + 1; c++) l.push(c); bk.setHidden('hc', l, false); break; }
      case 'addsheet': if (this.guard(true) || this.role !== 'viewer') { bk.addSheet(); this.afterStructure(); g.sel = { ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], r: 0, c: 0, ar: 0, ac: 0 }; this.syncUI(); } break;
      case 'dupsheet': bk.duplicateSheet(bk.si); this.afterStructure(); this.syncUI(); break;
      case 'deletesheet': if (bk.d.sheets.length < 2) { WX.toast('A workbook needs at least one sheet', 'err'); break; } WX.confirm('Delete the sheet "' + this.sheet.name + '"? You can undo this.', 'Delete sheet', true).then(ok => { if (ok) { bk.deleteSheet(bk.si); this.afterStructure(); this.syncUI(); } }); break;
      case 'renamesheet': WX.prompt('Rename sheet', 'Sheet name', this.sheet.name).then(v => { if (v != null && v.trim()) { if (!bk.renameSheet(bk.si, v)) WX.toast('That name is invalid or already used', 'err'); else { this.afterStructure(); this.syncUI(); } } }); break;
      case 'tabcolor': WX.colorMenu(WX.$('.stab.on') || this.stabs, c => { bk.setProp(bk.si, 'tab', c || null); this.renderTabs(); }); break;
      /* styles */
      case 'table': this.makeTable(arg || 'green'); break;
      case 'cfmanage': this.cfManageDialog(); break; case 'cfclear': this.cfClear(); break;
      /* insert */
      case 'pivot': this.pivotDialog(); break;
      case 'picture': this.insertPicture(); break; case 'textbox': this.insertTextBox(); break;
      case 'link': this.linkDialog(); break; case 'symbol': this.symbolDialog(); break;
      case 'note': this.noteDialog(); break; case 'delnote': if (this.guard()) { const n = Object.assign({}, this.sheet.notes); S.ranges.forEach(r => { for (let rr = r.r1; rr <= r.r2; rr++) for (let c = r.c1; c <= r.c2; c++) delete n[rr + ',' + c]; }); bk.setProp(bk.si, 'notes', n); } break;
      case 'checkbox': if (this.guard()) { this.addDV({ range: WX.rangeStr(P), type: 'checkbox' }); bk.tx('Checkbox', () => { for (let r = P.r1; r <= P.r2; r++) for (let c = P.c1; c <= P.c2; c++) { const x = bk.cell(r, c); if (!x || x.v === undefined) bk.setInput(r, c, 'FALSE'); } }); } break;
      case 'dropdown': this.validationDialog('list'); break;
      case 'validation': this.validationDialog(); break;
      case 'spark-line': case 'spark-column': case 'spark-winloss': if (this.guard()) { const type = name.slice(6), tr = P.r1, tc = P.c2 + 1; const rng = (P.r1 === P.r2 && P.c1 === P.c2) ? WX.rangeStr(bk.region(S.r, S.c)) : WX.rangeStr(P); if (P.r2 > P.r1 && P.c2 > P.c1) { bk.tx('Sparklines', () => { for (let r = P.r1; r <= P.r2; r++) bk.setInput(r, tc, '=SPARKLINE(' + WX.rangeStr(WX.rng(r, P.c1, r, P.c2)) + ',"' + type + '")'); }); } else bk.tx('Sparkline', () => bk.setInput(tr, tc, '=SPARKLINE(' + rng + ',"' + type + '")')); WX.toast('Sparkline inserted next to the selection', 'ok'); } break;
      /* charts */
      case 'chart-column': case 'chart-bar': case 'chart-line': case 'chart-area': case 'chart-pie': case 'chart-doughnut': case 'chart-scatter': case 'chart-radar': this.addChart(name.slice(6), arg); break;
      case 'chartpalette': this.chartPaletteDialog(); break;
      /* page layout */
      case 'setprintarea': this.pageSet('area', WX.rangeStr(P)); WX.toast('Print area set', 'ok'); break; case 'clearprintarea': this.pageSet('area', null); break;
      /* formulas */
      case 'insertfn': this.insertFnDialog(arg); break; case 'autosum': this.autoSum(arg || 'SUM'); break;
      case 'names': this.namesDialog(); break; case 'definename': this.defineName(); break; case 'namefromsel': this.namesFromTop(); break;
      case 'showformulas': bk.setProp(bk.si, 'showFormulas', !this.sheet.showFormulas); this.syncRibbon(); break;
      case 'trace': this.tracePrecedents(); break; case 'errcheck': this.errorCheck(); break; case 'calcnow': bk.calc.invalidate(); bk.emit('calc'); WX.toast('Calculated', 'ok'); break;
      /* data */
      case 'sort-az': case 'sort-za': if (this.guard()) { const r = bk.region(S.r, S.c), g2 = (P.r1 !== P.r2 || P.c1 !== P.c2) ? P : r; const hdr = this.looksLikeHeader(g2); bk.sortRange(g2, [{ col: S.c, desc: name === 'sort-za' }], hdr); } break;
      case 'sortdialog': this.sortDialog(); break;
      case 'togglefilter': if (this.sheet.filter) { bk.setProp(bk.si, 'filter', null); bk.applyFilter(bk.si); g.geo(); g.draw(); } else { const r = (P.r1 !== P.r2 || P.c1 !== P.c2) ? P : bk.region(S.r, S.c); bk.setProp(bk.si, 'filter', { r1: r.r1, c1: r.c1, r2: r.r2, c2: r.c2, hidden: {} }); g.draw(); } this.syncRibbon(); break;
      case 'clearfilter': if (this.sheet.filter) { const f = JSON.parse(JSON.stringify(this.sheet.filter)); f.hidden = {}; bk.setProp(bk.si, 'filter', f); bk.applyFilter(bk.si); g.geo(); g.draw(); } break;
      case 'textcols': this.textColsDialog(); break; case 'dedupe': this.dedupeDialog(); break; case 'goalseek': this.goalSeekDialog(); break; case 'profile': this.profilePanel(); break;
      /* scrape */
      case 'scrape': this.scrapeDialog(); break;
      case 'scrape-tables': case 'scrape-links': case 'scrape-headings': case 'scrape-images': case 'scrape-json': case 'scrape-meta': case 'scrape-selector': case 'scrape-text': this.scrapeDialog(name.slice(7)); break;
      case 'scrapehistory': this.scrapeDialog('tables', 'history'); break; case 'refreshscrapes': this.refreshScrapes(); break;
      /* review */
      case 'spelling': WX.prefs.spell = !WX.prefs.spell; try { localStorage.setItem('wx_prefs', JSON.stringify(WX.prefs)); } catch (e) { } WX.toast('Spell-check while editing: ' + (WX.prefs.spell ? 'on' : 'off')); this.syncRibbon(); break;
      case 'protect': this.protectDialog(); break; case 'unprotect': if (this.sheet.protect) { const pw = this.sheet.protect; if (typeof pw === 'string' && pw !== 'ro' && pw.length > 3) WX.prompt('Unprotect sheet', 'Password').then(v => { if (v != null && this.hashPw(v) === pw) { bk.setProp(bk.si, 'protect', null); this.renderTabs(); WX.toast('Sheet unprotected', 'ok'); } else if (v != null) WX.toast('Wrong password', 'err'); }); else { bk.setProp(bk.si, 'protect', null); this.renderTabs(); WX.toast('Sheet unprotected', 'ok'); } } break;
      case 'lockcells': this.fmt({ locked: undefined }); WX.toast('Cells locked (takes effect when the sheet is protected)'); break; case 'unlockcells': this.fmt({ locked: false }); WX.toast('Cells unlocked – editable on a protected sheet'); break;
      /* view */
      case 'zoomin': g.setZoom(g.z + .1); break; case 'zoomout': g.setZoom(g.z - .1); break; case 'zoom100': g.setZoom(1); break;
      case 'zoomsel': { const r = g.rangeRect(P); const w = (g.colX[P.c2 + 1] - g.colX[P.c1]), hh = (g.rowY[P.r2 + 1] - g.rowY[P.r1]); g.setZoom(Math.min((g.W - 80) / w, (g.H - 50) / hh)); g.scrollToCell(P.r1, P.c1); break; }
      case 'freeze': bk.setProp(bk.si, 'frozen', { r: S.r, c: S.c }); g.geo(); g.draw(); break; case 'freeze-row': bk.setProp(bk.si, 'frozen', { r: 1, c: this.sheet.frozen.c }); g.geo(); g.draw(); break; case 'freeze-col': bk.setProp(bk.si, 'frozen', { r: this.sheet.frozen.r, c: 1 }); g.geo(); g.draw(); break; case 'unfreeze': bk.setProp(bk.si, 'frozen', { r: 0, c: 0 }); g.geo(); g.draw(); break;
      case 'fullscreen': if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); break;
      case 'focus': document.body.classList.toggle('focus-mode'); setTimeout(() => { g.resize(); }, 50); break;
      case 'collapse': this.ribbonEl.classList.toggle('collapsed'); setTimeout(() => g.resize(), 300); break;
      case 'darkmode': WX.setPref('mode', document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark'); this.updateModeBtn(); break;
      case 'toggle-fbar': WX.setPref('fbar', WX.prefs.fbar === 'off' ? 'on' : 'off'); break; case 'toggle-status': WX.setPref('status', WX.prefs.status === 'off' ? 'on' : 'off'); break;
      case 'gridlines': this.pageSet('hideGrid', !this.sheet.page.hideGrid); break;
      default: console.warn('Unknown command', name);
    }
    if (name !== 'undo' && name !== 'redo') this.g.draw();
  },
  pageSet(k, v) { const p = Object.assign({}, this.sheet.page, { [k]: v }); this.book.setProp(this.book.si, 'page', p); this.g.draw(); },
  setCalc(m) { this.book.d.props.calc = m; this.book.calc.invalidate(); this.book.emit('calc'); WX.toast('Calculation: ' + m); },
  looksLikeHeader(g) { const bk = this.book; if (g.r2 <= g.r1) return false; let t = 0, n = 0; for (let c = g.c1; c <= g.c2; c++) { const a = bk.value(g.r1, c), b = bk.value(g.r1 + 1, c); if (typeof a === 'string' && typeof b === 'number') n++; if (typeof a === 'string') t++; } return n > 0 || (t === (g.c2 - g.c1 + 1) && t > 0); },
  hashPw(s) { let x = 5381; for (const ch of s) x = ((x << 5) + x + ch.charCodeAt(0)) >>> 0; return 'h' + x.toString(36); },
  applyBorder(kind, color) {
    if (!this.guard()) return; const col = color || '#000000', bk = this.book;
    if (kind === 'none') return this.fmt(o => { delete o.bt; delete o.bb; delete o.bl; delete o.br; return o; });
    const st = kind === 'thick' ? 'thick|' + col : kind === 'double' ? 'double|' + col : kind === 'dashed' ? 'dashed|' + col : 'thin|' + col;
    bk.tx('Borders', () => {
      for (const g of this.g.sel.ranges) {
        const rows = Math.min(g.r2, g.r1 + 3000);
        for (let r = g.r1; r <= rows; r++) for (let c = g.c1; c <= g.c2; c++) {
          const x = bk.cell(r, c), o = Object.assign({}, bk.style(x && x.s)); let ch = false;
          const set = (k, v) => { o[k] = v; ch = true; };
          const edge = { t: r === g.r1, b: r === g.r2, l: c === g.c1, r: c === g.c2 };
          if (kind === 'all' || kind === 'dashed') { ['bt', 'bb', 'bl', 'br'].forEach(k => set(k, st)); }
          else if (kind === 'outside' || kind === 'thick') { if (edge.t) set('bt', st); if (edge.b) set('bb', st); if (edge.l) set('bl', st); if (edge.r) set('br', st); }
          else if (kind === 'bottom' || kind === 'double') { if (edge.b) set('bb', st); } else if (kind === 'top') { if (edge.t) set('bt', st); } else if (kind === 'left') { if (edge.l) set('bl', st); } else if (kind === 'right') { if (edge.r) set('br', st); }
          if (ch) bk.putCell(bk.si, r, c, Object.assign({}, x || {}, { s: bk.intern(o) }));
        }
      }
    });
  },
  shiftCells(ins) {
    if (!this.guard()) return; const P = this.g.primary(), bk = this.book, n = P.r2 - P.r1 + 1;
    bk.tx(ins ? 'Insert cells' : 'Delete cells', () => {
      for (let c = P.c1; c <= P.c2; c++) {
        const col = []; const last = Math.max(bk.usedRows() + n + 1, P.r2 + 1);
        for (let r = P.r1; r <= last; r++) { const x = bk.cell(r, c); col.push(x ? { v: x.v, s: x.s } : null); }
        for (let r = P.r1; r <= last; r++) bk.putCell(bk.si, r, c, undefined);
        const moved = ins ? new Array(n).fill(null).concat(col) : col.slice(n);
        moved.forEach((x, i) => { if (x) bk.putCell(bk.si, P.r1 + i, c, x); });
      }
    });
  },
  selectWhere(fn) { const bk = this.book, out = []; for (const k in this.sheet.cells) { const [r, c] = WX.unkey(k); if (fn(this.sheet.cells[k], r, c)) out.push({ r1: r, c1: c, r2: r, c2: c }); } if (!out.length) { WX.toast('No matching cells found'); return; } this.g.sel.ranges = out.slice(0, 500); this.g.sel.r = out[0].r1; this.g.sel.c = out[0].c1; this.g.afterSel(); WX.toast(out.length + ' cell(s) selected'); },
  selectBlanks() { const P = this.g.primary(), out = []; for (let r = P.r1; r <= Math.min(P.r2, this.book.usedRows() + 1); r++) for (let c = P.c1; c <= P.c2; c++) { const x = this.book.cell(r, c); if (!x || x.v === undefined || x.v === '') out.push({ r1: r, c1: c, r2: r, c2: c }); } if (out.length) { this.g.sel.ranges = out.slice(0, 500); this.g.sel.r = out[0].r1; this.g.sel.c = out[0].c1; this.g.afterSel(); } },
  autofit(kind, i) {
    if (!this.guard()) return; const bk = this.book, ctx = this.g.ctx; let best = kind === 'col' ? 28 : 0;
    const n = bk.usedRows();
    if (kind === 'col') { for (let r = 0; r <= n; r++) { const x = bk.cell(r, i); if (!x || x.v === undefined) continue; const st = bk.style(x.s); ctx.font = (st.i ? 'italic ' : '') + (st.b ? '700 ' : '') + (st.fs || 11) * 1.18 + 'px ' + (st.ff ? '"' + st.ff + '",' : '') + this.g.T.font; const w = ctx.measureText(String(bk.display(r, i)).split('\n')[0]).width + 16 + (st.ind || 0) * 9; if (w > best) best = w; } bk.setDim('colW', i, Math.min(500, Math.round(best))); }
    else { let hmax = this.g.dh; for (let c = 0; c < 60; c++) { const x = bk.cell(i, c); if (!x || x.v === undefined) continue; const st = bk.style(x.s); const lines = st.wrap ? Math.max(1, Math.ceil(ctx.measureText(bk.display(i, c)).width / Math.max(20, (bk.colWidth(c) - 8)))) : 1; hmax = Math.max(hmax, (st.fs || 11) * 1.5 * lines + 6); } bk.setDim('rowH', i, Math.round(hmax)); }
  },
  /* ---------- auto sum ---------- */
  autoSum(fn) {
    if (!this.guard()) return; const bk = this.book, S = this.g.sel, P = this.g.primary(); const num = (r, c) => { const x = bk.cell(r, c); return x && x.v !== undefined && typeof bk.value(r, c) === 'number'; };
    if (P.r1 !== P.r2 || P.c1 !== P.c2) { // totals below / right
      bk.tx('AutoSum', () => { if (P.r2 - P.r1 >= 1) for (let c = P.c1; c <= P.c2; c++) bk.setInput(P.r2 + 1, c, '=' + fn + '(' + WX.rangeStr(WX.rng(P.r1, c, P.r2, c)) + ')'); else for (let r = P.r1; r <= P.r2; r++) bk.setInput(r, P.c2 + 1, '=' + fn + '(' + WX.rangeStr(WX.rng(r, P.c1, r, P.c2)) + ')'); }); return;
    }
    let r2 = S.r - 1, r1 = r2; if (r2 >= 0 && num(r2, S.c)) { while (r1 - 1 >= 0 && num(r1 - 1, S.c)) r1--; this.startFormula('=' + fn + '(' + WX.rangeStr(WX.rng(r1, S.c, r2, S.c)) + ')'); return; }
    let c2 = S.c - 1, c1 = c2; if (c2 >= 0 && num(S.r, c2)) { while (c1 - 1 >= 0 && num(S.r, c1 - 1)) c1--; this.startFormula('=' + fn + '(' + WX.rangeStr(WX.rng(S.r, c1, S.r, c2)) + ')'); return; }
    this.startFormula('=' + fn + '()', -1);
  },
  startFormula(text, back) { this.g.startEdit(text, false); const ta = this.g.editing && this.g.editing.ta; if (ta) { const p = back ? ta.value.length + back : ta.value.length; ta.setSelectionRange(p, p); } },
  insertFunction(name) { if (!this.guard()) return; if (this.g.editing) { const ta = this.g.editing.ta; const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + name + '(' + ta.value.slice(ta.selectionEnd); ta.setSelectionRange(p + name.length + 1, p + name.length + 1); this.g.editInput(); } else { this.g.startEdit('=' + name + '(', false); } },

  /* ---------- clipboard ---------- */
  doCopy(cut) {
    const P = this.g.primary(), bk = this.book;
    this.clip = Object.assign(bk.grab(P), { cut: !!cut, text: bk.toTSV(P), at: bk.version, from: bk.si });
    this.g.copyMarq = { g: Object.assign({}, P), si: bk.si }; this.g.layoutOverlay();
  },
  bindClipboard() {
    const vp = this.g.vp, self = this;
    const handle = (e, cut) => {
      if (this.g.editing || e.target.closest('textarea,input')) return;
      if (cut && !this.guard()) { e.preventDefault(); return; }
      const P = this.g.primary(); if ((P.r2 - P.r1 + 1) * (P.c2 - P.c1 + 1) > 2000000) { WX.toast('Selection is too large to copy', 'err'); e.preventDefault(); return; }
      this.doCopy(cut); e.clipboardData.setData('text/plain', this.clip.text); e.clipboardData.setData('text/html', this.book.toHTML(P)); e.preventDefault();
    };
    document.addEventListener('copy', e => { if (this.backstage.classList.contains('on')) return; handle(e, false); });
    document.addEventListener('cut', e => handle(e, true));
    document.addEventListener('paste', e => {
      if (this.g.editing || e.target.closest('textarea,input,[contenteditable]') || document.querySelector('.modal-back')) return;
      e.preventDefault(); if (!this.guard()) return;
      const files = e.clipboardData.files; if (files && files.length && /^image\//.test(files[0].type)) { this.addImageFile(files[0]); return; }
      this.pasteText(e.clipboardData.getData('text/plain'), 'all');
    });
  },
  async doPasteCmd(mode) {
    if (!this.guard()) return;
    if (this.clip && (mode || true)) { if (this.clip) { this.pasteInternal(mode || 'all'); return; } }
    try { const t = await navigator.clipboard.readText(); this.pasteText(t, mode || 'all'); } catch (e) { WX.toast('Press Ctrl+V to paste (browser blocked clipboard access)', 'info'); }
  },
  pasteInternal(mode) {
    const bk = this.book, c = this.clip, S = this.g.sel, P = this.g.primary();
    bk.tx('Paste', () => {
      const one = c.rows.length === 1 && c.rows[0].length === 1;
      if (one && (P.r1 !== P.r2 || P.c1 !== P.c2)) { for (let r = P.r1; r <= Math.min(P.r2, P.r1 + 5000); r++) for (let cc = P.c1; cc <= P.c2; cc++) bk.drop(c, r, cc, mode); }
      else bk.drop(c, P.r1, P.c1, mode);
      if (c.cut && c.from === bk.si) { bk.clear([c.g], 'all'); this.clip.cut = false; this.g.copyMarq = null; }
    });
    const R = mode === 'transpose' ? c.rows[0].length : c.rows.length, C = mode === 'transpose' ? c.rows.length : c.rows[0].length;
    if (!(c.rows.length === 1 && c.rows[0].length === 1 && (P.r1 !== P.r2 || P.c1 !== P.c2))) this.g.selectRange(WX.rng(P.r1, P.c1, P.r1 + R - 1, P.c1 + C - 1), P.r1, P.c1);
  },
  pasteText(text, mode) {
    if (!text) return;
    if (this.clip && this.clip.text === text.replace(/\r\n/g, '\n')) { this.pasteInternal(mode); return; }
    const rows = WX.parseTSV(text), P = this.g.primary(); if (rows.length * (rows[0] || []).length > 400000) { WX.toast('That paste is too large', 'err'); return; }
    this.book.tx('Paste', () => rows.forEach((row, i) => row.forEach((v, j) => { if (P.r1 + i < WX.ROWS && P.c1 + j < WX.COLS) this.book.setInput(P.r1 + i, P.c1 + j, v); })));
    this.g.selectRange(WX.rng(P.r1, P.c1, P.r1 + rows.length - 1, P.c1 + (rows[0] || ['']).length - 1), P.r1, P.c1);
  },
  paintFormat(p) { if (!this.guard()) return; const P = this.g.primary(), src = p.grab; this.book.tx('Format painter', () => { for (let r = P.r1; r <= P.r2; r++) for (let c = P.c1; c <= P.c2; c++) { const s = src.rows[(r - P.r1) % src.rows.length][(c - P.c1) % src.rows[0].length]; const x = this.book.cell(r, c); this.book.putCell(this.book.si, r, c, { v: x && x.v, s: s && s.s }); } }); },

  /* ---------- keyboard ---------- */
  bindKeys() {
    document.addEventListener('keydown', e => {
      const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (document.querySelector('.modal-back') && !(ctrl && k === 'k')) return;
      if (ctrl && e.shiftKey && !e.altKey && k === 's') { e.preventDefault(); this.cmd('saveas'); return; }
      if (ctrl && !e.shiftKey && !e.altKey && ['s', 'p', 'k', '/', 'f', 'h'].includes(k) && !(e.target.closest && e.target.closest('textarea'))) { e.preventDefault(); this.cmd({ s: 'save', p: 'print', k: 'palette', '/': 'shortcuts', f: 'find', h: 'replace' }[k]); }
      else if (ctrl && k === 'k') { e.preventDefault(); this.cmd('palette'); }
      else if (e.shiftKey && e.key === 'F11') { e.preventDefault(); this.cmd('addsheet'); }
      else if (ctrl && e.key === 'PageDown') { e.preventDefault(); const n = this.book.d.sheets.length; this.switchSheet((this.book.si + 1) % n); }
      else if (ctrl && e.key === 'PageUp') { e.preventDefault(); const n = this.book.d.sheets.length; this.switchSheet((this.book.si + n - 1) % n); }
      else if (e.key === 'F1') { e.preventDefault(); this.cmd('shortcuts'); }
    }, true);
  },

  /* ---------- context menu ---------- */
  contextMenu(kind, e) {
    const P = this.g.primary(), ro = this.role === 'viewer', pos = { x: e.clientX, y: e.clientY }; let items;
    const common = [{ label: 'Cut', icon: 'cut', kbd: 'Ctrl+X', disabled: ro, action: () => this.cmd('cut') }, { label: 'Copy', icon: 'copy', kbd: 'Ctrl+C', action: () => this.cmd('copy') }, { label: 'Paste', icon: 'paste', kbd: 'Ctrl+V', disabled: ro || !this.clip, action: () => this.cmd('paste') }];
    if (kind === 'col') items = [...common, { sep: 1 }, { label: 'Insert column', icon: 'insert', disabled: ro, action: () => this.cmd('insertcols') }, { label: 'Delete column', icon: 'delete', disabled: ro, action: () => this.cmd('deletecols') }, { label: 'Clear contents', disabled: ro, action: () => this.cmd('clearcontents') }, { sep: 1 }, { label: 'Column width…', action: () => this.cmd('colwidth') }, { label: 'AutoFit width', action: () => this.cmd('autofit-col') }, { label: 'Hide', icon: 'hide', action: () => this.cmd('hidecols') }, { label: 'Unhide', action: () => this.cmd('unhidecols') }, { sep: 1 }, { label: 'Sort A → Z', action: () => this.cmd('sort-az') }, { label: 'Sort Z → A', action: () => this.cmd('sort-za') }, { label: 'Freeze panes up to here', action: () => this.cmd('freeze') }];
    else if (kind === 'row') items = [...common, { sep: 1 }, { label: 'Insert row', icon: 'insert', disabled: ro, action: () => this.cmd('insertrows') }, { label: 'Delete row', icon: 'delete', disabled: ro, action: () => this.cmd('deleterows') }, { label: 'Clear contents', disabled: ro, action: () => this.cmd('clearcontents') }, { sep: 1 }, { label: 'Row height…', action: () => this.cmd('rowheight') }, { label: 'AutoFit height', action: () => this.cmd('autofit-row') }, { label: 'Hide', icon: 'hide', action: () => this.cmd('hiderows') }, { label: 'Unhide', action: () => this.cmd('unhiderows') }];
    else items = [...common, { label: 'Paste special', icon: 'paste', disabled: ro || !this.clip, sub: this.pasteMenu().slice(1) }, { sep: 1 }, { label: 'Insert…', icon: 'insert', disabled: ro, sub: [{ label: 'Shift cells down', action: () => this.cmd('insertcells') }, { label: 'Entire row', action: () => this.cmd('insertrows') }, { label: 'Entire column', action: () => this.cmd('insertcols') }] }, { label: 'Delete…', icon: 'delete', disabled: ro, sub: [{ label: 'Shift cells up', action: () => this.cmd('deletecells') }, { label: 'Entire row', action: () => this.cmd('deleterows') }, { label: 'Entire column', action: () => this.cmd('deletecols') }] }, { label: 'Clear contents', disabled: ro, kbd: 'Del', action: () => this.cmd('clearcontents') }, { sep: 1 }, { label: 'Sort', icon: 'sort', sub: [{ label: 'Sort A → Z', action: () => this.cmd('sort-az') }, { label: 'Sort Z → A', action: () => this.cmd('sort-za') }, { label: 'Custom sort…', action: () => this.cmd('sortdialog') }] }, { label: 'Filter', icon: 'filter', action: () => this.cmd('togglefilter') }, { sep: 1 }, { label: this.sheet.notes[this.g.sel.r + ',' + this.g.sel.c] ? 'Edit note' : 'Insert note', icon: 'comment', disabled: ro, action: () => this.cmd('note') }, { label: 'Link…', icon: 'link', disabled: ro, action: () => this.cmd('link') }, { label: 'Create chart', icon: 'colchart', disabled: ro, action: () => this.cmd('chart-column') }, { label: 'Format cells…', icon: 'format', kbd: 'Ctrl+1', disabled: ro, action: () => this.cmd('formatcells') }];
    WX.menu(pos, items);
  },

  /* ---------- autocomplete & signature tooltip ---------- */
  suggest(el, text) {
    this.hideSuggest(true);
    if (!text || text[0] !== '=') return; const caret = el.selectionStart == null ? text.length : el.selectionStart, before = text.slice(0, caret);
    const m = /([A-Za-z_][\w.]*)$/.exec(before);
    const rect = el.getBoundingClientRect(), anchor = { x: rect.left, y: rect.bottom + 2 };
    if (m && !/^[A-Za-z]{1,3}\d+$/.test(m[1]) && !/["]/.test(before.slice(0, m.index).split('"').length % 2 === 0 ? '"' : '')) {
      const q = m[1].toUpperCase(), list = Object.keys(WX.FN).filter(n => n.startsWith(q)).slice(0, 8);
      if (list.length) { this.auto = { list, i: 0, el, tokenStart: caret - m[1].length }; this.renderAuto(anchor); return; }
    }
    // signature help
    let depth = 0, i = caret - 1, argIdx = 0, inStr = false;
    for (; i >= 0; i--) { const ch = before[i]; if (ch === '"') inStr = !inStr; if (inStr) continue; if (ch === ')') depth++; else if (ch === '(') { if (depth === 0) break; depth--; } else if (ch === ',' && depth === 0) argIdx++; }
    if (i >= 0) { const fm = /([A-Za-z_][\w.]*)$/.exec(before.slice(0, i)); const f = fm && WX.FN[fm[1].toUpperCase()]; if (f) { const args = f.sig.split(', '); const tip = h('div', { class: 'fn-tip', style: { left: anchor.x + 'px', top: anchor.y + 'px' }, html: '<b>' + f.name + '</b>(' + args.map((a, k) => k === argIdx ? '<b style="color:#fff;text-decoration:underline">' + WX.esc(a) + '</b>' : WX.esc(a)).join(', ') + ')<br><span style="opacity:.75">' + WX.esc(f.desc) + '</span>' }); document.body.append(tip); this.fnTip = tip; } }
  },
  renderAuto(anchor) {
    if (this.autoEl) this.autoEl.remove(); const A = this.auto;
    const el = h('div', { class: 'autoc', style: { left: anchor.x + 'px', top: anchor.y + 'px' } });
    A.list.forEach((n, i) => { const f = WX.FN[n]; el.append(h('div', { class: i === A.i ? 'on' : '', onmousedown: e => { e.preventDefault(); A.i = i; this.acceptAuto(); } }, [h('b', { text: n }), h('em', { text: f.cat })])); });
    document.body.append(el); this.autoEl = el;
  },
  autocKey(e) {
    const A = this.auto; if (!A || !this.autoEl) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); A.i = (A.i + 1) % A.list.length; this.renderAuto({ x: parseFloat(this.autoEl.style.left), y: parseFloat(this.autoEl.style.top) }); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); A.i = (A.i + A.list.length - 1) % A.list.length; this.renderAuto({ x: parseFloat(this.autoEl.style.left), y: parseFloat(this.autoEl.style.top) }); return true; }
    if (e.key === 'Tab' || (e.key === 'Enter' && A.list.length)) { e.preventDefault(); e.stopPropagation(); this.acceptAuto(); return true; }
    if (e.key === 'Escape') { this.hideSuggest(); return true; }
    return false;
  },
  acceptAuto() {
    const A = this.auto; if (!A) return; const name = A.list[A.i], el = A.el, caret = el.selectionStart, v = el.value;
    const nv = v.slice(0, A.tokenStart) + name + '(' + v.slice(caret); el.value = nv; const p = A.tokenStart + name.length + 1; el.setSelectionRange(p, p); this.hideSuggest(true);
    if (this.g.editing && el === this.g.editing.ta) this.g.editInput(); else el.dispatchEvent(new Event('input'));
    el.focus();
  },
  hideSuggest(keep) { if (this.autoEl) { this.autoEl.remove(); this.autoEl = null; } if (this.fnTip) { this.fnTip.remove(); this.fnTip = null; } if (!keep) this.auto = null; else this.auto = null; },

  /* ---------- objects ---------- */
  objChanged(moved) { this.book.emit('obj'); this.g.layoutObjects(); },
  deleteObj(id) { if (!this.guard()) return; this.book.snap('Delete object', () => { const s = this.sheet; s.charts = s.charts.filter(o => o.id !== id); s.images = s.images.filter(o => o.id !== id); }); this.g.selObj = null; this.g.objLayer.textContent = ''; this.g.layoutObjects(); },
  placeNew(w, hh) { const g = this.g, n = this.sheet.charts.length + this.sheet.images.length; return { x: Math.round(g.vp.scrollLeft / g.z + 80 + n * 18), y: Math.round(g.vp.scrollTop / g.z + 60 + n * 18), w, h: hh }; },
  addChart(type, variant) {
    if (!this.guard()) return; const bk = this.book, P = this.g.primary(), S = this.g.sel;
    let g = P; if (P.r1 === P.r2 && P.c1 === P.c2) g = bk.region(S.r, S.c); const x = bk.cell(g.r1, g.c1);
    if (g.r1 === g.r2 && g.c1 === g.c2 && !(x && x.v !== undefined)) { WX.toast('Select some data first (including headers), then insert a chart', 'err'); return; }
    const o = Object.assign({ id: uid(), type, range: WX.rangeStr(g), title: undefined, legend: true, labels: false, smooth: variant === 'smooth', stacked: variant === 'stacked', palette: this.chartPal || 'excel' }, this.placeNew(480, 300));
    bk.snap('Insert chart', () => { this.sheet.charts.push(o); }); this.g.selObj = o.id; this.g.layoutObjects(); WX.toast('Chart added – drag to move, double-click to edit data', 'ok');
  },
  insertPicture() { if (!this.guard()) return; const inp = h('input', { type: 'file', accept: 'image/*', onchange: e => e.target.files[0] && this.addImageFile(e.target.files[0]) }); inp.click(); },
  addImageFile(f) {
    if (!this.guard()) return; if (f.size > 6e6) { WX.toast('Image is larger than 6 MB', 'err'); return; }
    const rd = new FileReader(); rd.onload = () => { const img = new Image(); img.onload = () => { const max = 1000, k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); const src = cv.toDataURL(f.type === 'image/png' ? 'image/png' : 'image/jpeg', .85); const w = Math.min(360, cv.width), hh = Math.round(w * cv.height / cv.width); const o = Object.assign({ id: uid(), src, alt: f.name }, this.placeNew(w, hh)); this.book.snap('Insert picture', () => this.sheet.images.push(o)); this.g.layoutObjects(); }; img.src = rd.result; }; rd.readAsDataURL(f);
  },
  insertTextBox() {
    if (!this.guard()) return; WX.prompt('Text box', 'Text').then(t => { if (!t) return; const lines = []; t.split('\n').forEach(l => { let cur = ''; l.split(' ').forEach(w => { if ((cur + ' ' + w).length > 26) { lines.push(cur); cur = w; } else cur = (cur ? cur + ' ' : '') + w; }); lines.push(cur); }); const hh = 30 + lines.length * 22; const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="' + hh + '"><rect x="1" y="1" width="258" height="' + (hh - 2) + '" rx="12" fill="#fff8c5" stroke="#e6c200"/>' + lines.map((l, i) => '<text x="14" y="' + (28 + i * 22) + '" font-family="Inter,Arial,sans-serif" font-size="15" fill="#5c4b00">' + WX.esc(l) + '</text>').join('') + '</svg>'; const o = Object.assign({ id: uid(), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), alt: t }, this.placeNew(260, hh)); this.book.snap('Text box', () => this.sheet.images.push(o)); this.g.layoutObjects(); });
  },
  makeTable(style) {
    if (!this.guard()) return; const bk = this.book, P = this.g.primary(); let g = P; if (P.r1 === P.r2 && P.c1 === P.c2) g = bk.region(this.g.sel.r, this.g.sel.c);
    if (g.r1 === g.r2) { WX.toast('Select a range with a header row and data', 'err'); return; }
    const t = this.sheet.tables.filter(x => x.range !== WX.rangeStr(g)); t.push({ range: WX.rangeStr(g), style, header: true, banded: true, filter: true });
    bk.setProp(bk.si, 'tables', t); this.g.draw(); WX.toast('Formatted as table', 'ok');
  },
  addDV(rule) { const l = this.sheet.dv.filter(d => d.range !== rule.range); l.push(rule); this.book.setProp(this.book.si, 'dv', l); this.g.draw(); },
  cfQuick(type, extra) {
    if (!this.guard()) return; const P = this.g.primary(), needs = { gt: 1, lt: 1, eq: 1, text: 1, top: 1, bottom: 1, between: 2, formula: 1 };
    const add = (v1, v2, fmt) => { const rule = Object.assign({ id: uid(), range: WX.rangeStr(P), type, v1, v2, fmt: fmt === undefined ? { bg: '#ffc7ce', color: '#9c0006' } : fmt }, extra || {}); this.book.setProp(this.book.si, 'cf', this.sheet.cf.concat([rule])); this.g.cfKey = null; this.g.draw(); };
    if (!needs[type]) { const fmt = ['dup', 'unique', 'above', 'blank', 'noblank', 'error'].includes(type) ? { bg: type === 'above' || type === 'unique' ? '#c6efce' : '#ffc7ce', color: type === 'above' || type === 'unique' ? '#006100' : '#9c0006' } : (type === 'below' || type === 'bottom' ? { bg: '#ffeb9c', color: '#9c5700' } : null); if (['scale', 'bar', 'icons'].includes(type)) add('', '', null); else add('', '', fmt); return; }
    const body = h('div'); const a = h('input', { class: 'inp', placeholder: type === 'formula' ? '=A1>100 (relative to first cell)' : type === 'top' || type === 'bottom' ? '10' : 'Value' }); const b = h('input', { class: 'inp', placeholder: 'and' }); if (type === 'top' || type === 'bottom') a.value = '10';
    const colors = [['Light red fill, dark red text', { bg: '#ffc7ce', color: '#9c0006' }], ['Yellow fill, dark yellow text', { bg: '#ffeb9c', color: '#9c5700' }], ['Green fill, dark green text', { bg: '#c6efce', color: '#006100' }], ['Blue fill', { bg: '#cfe2f3', color: '#0b5394' }], ['Bold red text', { color: '#c00000', b: true }]]; const sel = h('select', { class: 'inp' }); colors.forEach(([l], i) => sel.append(h('option', { value: i, text: l })));
    body.append(h('label', { class: 'fld' }, [h('span', { text: 'Format cells where value ' + ({ gt: 'is greater than', lt: 'is less than', eq: 'equals', text: 'contains', between: 'is between', top: '– top N items', bottom: '– bottom N items', formula: 'makes this formula true' }[type]) }), a]));
    if (type === 'between') body.append(h('label', { class: 'fld' }, [h('span', { text: 'and' }), b])); body.append(h('label', { class: 'fld' }, [h('span', { text: 'with' }), sel]));
    WX.dialog({ title: 'Conditional formatting – ' + WX.rangeStr(P), width: 420, body, buttons: [{ label: 'Cancel' }, { label: 'OK', primary: true, cb: () => { if (a.value === '') return false; add(a.value, b.value, colors[+sel.value][1]); } }] });
  },
  cfClear() { const P = this.g.primary(); const keep = this.sheet.cf.filter(r => { const g = WX.parseRange(r.range); return !(g && g.r1 >= P.r1 && g.r2 <= P.r2 && g.c1 >= P.c1 && g.c2 <= P.c2); }); this.book.setProp(this.book.si, 'cf', keep); this.g.cfKey = null; this.g.draw(); },
  defineName() { WX.prompt('Define name', 'Name for ' + WX.rangeStr(this.g.primary()), '').then(n => { if (!n) return; if (!/^[A-Za-z_][\w.]*$/.test(n) || /^[A-Za-z]{1,3}\d+$/.test(n)) { WX.toast('Invalid name', 'err'); return; } const sh = this.sheet.name, P = this.g.primary(); const ref = "='" + sh.replace(/'/g, "''") + "'!" + XL.addr(P.r1, P.c1, true) + ((P.r1 !== P.r2 || P.c1 !== P.c2) ? ':' + XL.addr(P.r2, P.c2, true) : ''); this.book.d.names[n.toUpperCase()] = ref; this.book.emit('names'); WX.toast(n + ' → ' + ref.slice(1), 'ok'); }); },
  namesFromTop() { const P = this.g.primary(), bk = this.book, sh = "'" + this.sheet.name.replace(/'/g, "''") + "'"; if (P.r2 <= P.r1) { WX.toast('Select a range whose top row holds the names', 'err'); return; } let n = 0; for (let c = P.c1; c <= P.c2; c++) { const t = String(bk.value(P.r1, c) ?? '').trim().replace(/\s+/g, '_').replace(/[^\w.]/g, ''); if (/^[A-Za-z_]/.test(t)) { bk.d.names[t.toUpperCase()] = '=' + sh + '!' + XL.addr(P.r1 + 1, c, true) + ':' + XL.addr(P.r2, c, true); n++; } } bk.emit('names'); WX.toast(n + ' name(s) created', 'ok'); },
  tracePrecedents() {
    const x = this.book.cell(this.g.sel.r, this.g.sel.c); if (!x || typeof x.v !== 'string' || x.v[0] !== '=') { WX.toast('Select a cell that contains a formula', 'info'); return; }
    const rx = /(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)/g; let m; const hits = new Set(); while ((m = rx.exec(x.v.replace(/"[^"]*"/g, '')))) { const g = WX.parseRange(m[1]); if (g) for (let r = g.r1; r <= Math.min(g.r2, g.r1 + 500); r++) for (let c = g.c1; c <= g.c2; c++) hits.add(r + ',' + c); }
    this.g.findHits = hits; this.g.draw(); WX.toast('Precedent cells highlighted – press Esc or click elsewhere to clear'); setTimeout(() => { this.g.findHits = new Set(); this.g.draw(); }, 6000);
  },
  errorCheck() { const errs = []; for (const k in this.sheet.cells) { const [r, c] = WX.unkey(k); const v = this.book.value(r, c); if (XL.isErr(v)) errs.push({ r, c, e: v.e }); } if (!errs.length) { WX.toast('No errors found on this sheet', 'ok'); return; } errs.sort((a, b) => a.r - b.r || a.c - b.c); const body = h('div'); body.append(h('p', { class: 'hint', text: errs.length + ' cell(s) contain errors. Click one to jump to it.' })); errs.slice(0, 80).forEach(e => body.append(h('div', { class: 'menu-item', onclick: () => { this.g.setSel(e.r, e.c); this.g.scrollToCell(e.r, e.c, true); } }, [h('b', { text: XL.addr(e.r, e.c) }), h('span', { class: 'mi-l', text: ' ' + e.e }), h('span', { class: 'hint', text: String(this.book.editText(e.r, e.c)).slice(0, 40) })]))); WX.dialog({ title: 'Error checking', width: 460, body, buttons: [{ label: 'Close', primary: true }] }); }
});

/** parse TSV / CSV text with quotes */
WX.parseTSV = function (text, delim) {
  text = text.replace(/\r\n?/g, '\n'); if (text.endsWith('\n')) text = text.slice(0, -1);
  if (!delim) delim = (text.split('\n')[0].match(/\t/g) || []).length ? '\t' : null;
  if (!delim) return text.split('\n').map(l => [l]);
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"' && cur === '') q = true; else if (ch === delim) { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  row.push(cur); rows.push(row); const w = Math.max(...rows.map(r => r.length)); return rows.map(r => { while (r.length < w) r.push(''); return r; });
};
WX.parseCSV = (text) => { text = text.replace(/^﻿/, ''); const first = text.split('\n')[0] || ''; const d = [',', ';', '\t', '|'].map(x => [x, first.split(x).length]).sort((a, b) => b[1] - a[1])[0][0]; return WX.parseTSV(text, d); };
})();
