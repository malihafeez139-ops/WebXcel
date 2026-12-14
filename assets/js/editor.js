/* WebXcel editor controller */
(function () {
'use strict';
const WX = window.WX, XL = window.XL, h = WX.h, I = WX.icon;
const READ_OK = new Set(['saveas', 'copy', 'find', 'palette', 'print', 'shortcuts', 'selectall', 'versions', 'properties', 'share', 'exportcsv', 'exportxlsx', 'exportjson', 'exporthtml', 'exportmd', 'exportpdf', 'zoomin', 'zoomout', 'zoom100', 'showformulas', 'focus', 'fullscreen', 'darkmode', 'toggle-fbar', 'toggle-status', 'activity', 'profile', 'duplicate', 'saveas', 'newbook', 'open', 'close', 'collapse', 'insertfn', 'trace', 'errcheck', 'gridlines', 'goto', 'formatpainter', 'file']);

class Editor {
  constructor(boot) {
    this.boot = boot; this.id = boot.id; this.token = boot.token || null; this.role = boot.role; this.user = boot.user;
    this.title = boot.title || 'Untitled spreadsheet'; this.rev = boot.rev || 1;
    WX.csrf = boot.csrf;
    this.book = new WX.Book(boot.data);
    this.dirty = false; this.saving = false; this.saveT = null; this.lastSave = Date.now(); this.sheetSel = {};
    this.clip = null; this.peers = [];
    this.build();
    this.grid = new WX.Grid(this.gridWrap, this.book, this);
    this.bindBook(); this.bindGrid(); this.bindKeys(); this.bindClipboard();
    this.afterStructure(); this.syncUI();
    this.startPolling(); this.checkDraft();
    WX.onPrefs = () => { this.grid.readTheme(); this.grid.geo(); this.grid.draw(); };
    window.addEventListener('beforeunload', e => { if (this.dirty) { this.saveNow(true); e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.dirty) this.saveNow(); });
    setTimeout(() => this.grid.vp.focus(), 100);
  }
  get g() { return this.grid; }
  get sheet() { return this.book.sheet; }

  /* ================= DOM ================= */
  build() {
    const app = WX.$('#app'); app.className = 'app';
    // title bar
    this.titleInp = h('input', { class: 'title-inp', value: this.title, 'aria-label': 'Spreadsheet name', spellcheck: 'false', onchange: e => { this.title = e.target.value.trim() || 'Untitled spreadsheet'; e.target.value = this.title; document.title = this.title + ' - WebXcel'; this.markDirty(); }, onkeydown: e => { if (e.key === 'Enter') { e.target.blur(); this.g.vp.focus(); } } });
    this.saveEl = h('div', { class: 'savestate' });
    this.avatarsEl = h('div', { class: 'avatars' });
    const tb = h('div', { class: 'titlebar' }, [
      h('div', { class: 'logo-mark', 'data-tip': 'Back to dashboard', onclick: () => this.cmd('close'), html: logoSvg() }),
      h('div', { class: 'doc' }, [this.titleInp, this.saveEl]),
      h('div', { class: 'tb-search' }, [h('button', { onclick: () => this.cmd('palette'), html: I('search', 15) + '<span>Search commands, functions…</span><kbd>Ctrl K</kbd>' })]),
      h('div', { class: 'tb-right' }, [
        this.avatarsEl, this.planChip && this.planChip(),
        h('button', { class: 'icon-btn', 'data-tip': 'Version history', html: I('history', 18), onclick: () => this.cmd('versions') }),
        h('button', { class: 'icon-btn', id: 'modeBtn', 'data-tip': 'Light / dark mode', html: I('moon', 18), onclick: () => this.cmd('darkmode') }),
        h('button', { class: 'btn sm', html: I('share', 15) + ' Share', onclick: () => this.cmd('share') }),
        this.userBtn(),
      ]),
    ]);
    // QAT
    this.qat = h('div', { class: 'qat' }, [
      this.qbtn('save', 'Save (Ctrl+S)', 'save'), this.qbtn('copy', 'Save as… (Ctrl+Shift+S)', 'saveas'), this.qbtn('undo', 'Undo (Ctrl+Z)', 'undo'), this.qbtn('redo', 'Redo (Ctrl+Y)', 'redo'), this.qbtn('print', 'Print (Ctrl+P)', 'print'),
      h('span', { class: 'sep' }), this.qbtn('search', 'Find (Ctrl+F)', 'find'), this.qbtn('command', 'Command palette (Ctrl+K)', 'palette'), this.qbtn('keyboard', 'Keyboard shortcuts (Ctrl+/)', 'shortcuts'), this.qbtn('focus', 'Focus mode', 'focus'),
      h('span', { style: { flex: 1 } }), h('span', { class: 'hint', id: 'roleHint' }),
    ]);
    // ribbon
    this.tabsBar = h('div', { class: 'tabsbar', role: 'tablist' });
    this.ribbonEl = h('div', { class: 'ribbon' });
    this.buildRibbon();
    // formula bar
    this.nameBox = h('input', { class: 'namebox', 'aria-label': 'Name box', spellcheck: 'false', onkeydown: e => { if (e.key === 'Enter') { this.goto(e.target.value); this.g.vp.focus(); } else if (e.key === 'Escape') { this.updateNameBox(); this.g.vp.focus(); } }, onfocus: e => e.target.select() });
    this.finput = h('input', { class: 'finput', 'aria-label': 'Formula bar', spellcheck: 'false', autocomplete: 'off' });
    this.finput.addEventListener('focus', () => { this.fbFocus = true; this.fbOrig = this.finput.value; });
    this.finput.addEventListener('input', () => { if (this.g.editing) { this.g.editing.ta.value = this.finput.value; this.g.editing.keepFocus = true; this.g.placeEditor(); this.g.updateRefBoxes(this.finput.value); } this.suggest(this.finput, this.finput.value); });
    this.finput.addEventListener('keydown', e => {
      if (this.autocKey(e)) return;
      if (e.key === 'Enter') { e.preventDefault(); this.fbCommit(); this.g.move(1, 0); this.g.vp.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.finput.value = this.fbOrig; if (this.g.editing) this.g.cancelEdit(); this.fbFocus = false; this.g.vp.focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); this.fbCommit(); this.g.move(0, 1); this.g.vp.focus(); }
    });
    this.finput.addEventListener('blur', () => { setTimeout(() => { if (this.fbFocus && document.activeElement !== this.finput && !this.g.editing) { this.fbCommit(); } this.hideSuggest(); }, 120); });
    const fbar = h('div', { class: 'fbar' }, [this.nameBox, h('span', { class: 'fb-sep' }), h('button', { class: 'fx', 'data-tip': 'Insert function', onclick: () => this.cmd('insertfn'), text: 'fx' }), h('span', { class: 'fb-sep' }), this.finput]);
    // work area
    this.gridWrap = h('div', { class: 'gridwrap' });
    this.sidePanel = h('div', { class: 'sidepanel' });
    const work = h('div', { class: 'workarea' }, [this.gridWrap, this.sidePanel]);
    // sheet tabs
    this.stabs = h('div', { class: 'stabs' });
    const sbar = h('div', { class: 'sheetbar' }, [h('button', { class: 'icon-btn', 'data-tip': 'New sheet (Shift+F11)', html: I('plus', 17), onclick: () => this.cmd('addsheet') }), this.stabs]);
    // status
    this.statEl = h('div', { style: { display: 'flex', gap: '18px' } });
    this.zoomSlider = h('input', { type: 'range', min: 40, max: 250, value: 100, 'aria-label': 'Zoom', oninput: e => this.g.setZoom(e.target.value / 100) });
    this.zoomLbl = h('span', { text: '100%', style: { width: '38px', textAlign: 'right', cursor: 'pointer' }, onclick: () => this.cmd('zoom100') });
    this.readyEl = h('div', { class: 'ok', html: '<span class="dot"></span>Ready' });
    const status = h('div', { class: 'statusbar', oncontextmenu: e => { e.preventDefault(); this.statusMenu(e); } }, [this.readyEl, this.statEl, h('div', { class: 'zoom' }, [h('button', { class: 'icon-btn', html: I('minus', 14), onclick: () => this.cmd('zoomout'), style: { width: '22px', height: '22px' } }), this.zoomSlider, h('button', { class: 'icon-btn', html: I('plus', 14), onclick: () => this.cmd('zoomin'), style: { width: '22px', height: '22px' } }), this.zoomLbl])]);
    this.backstage = h('div', { class: 'backstage' });
    this.buildBackstage();
    app.append(tb, this.qat, this.tabsBar, this.ribbonEl, fbar, work, sbar, status, this.backstage, h('button', { class: 'btn focus-exit', html: I('focus', 15) + ' Exit focus mode', onclick: () => this.cmd('focus') }));
    document.title = this.title + ' - WebXcel';
    WX.$('#roleHint').textContent = this.role === 'viewer' ? 'View only' : '';
    this.updateModeBtn();
  }
  userBtn() {
    const u = this.user; if (!u) return h('button', { class: 'btn sm', text: 'Sign in', onclick: () => location.href = 'login.php' });
    return h('button', { class: 'avatar ripple', style: { background: WX.colorFor(u.name), border: '2px solid rgba(255,255,255,.7)', width: '30px', height: '30px' }, 'data-tip': u.name, text: WX.initials(u.name), onclick: e => WX.menu(e.currentTarget, [{ title: u.name + (+u.is_admin ? ' · Admin' : this.isPremium() ? ' · Premium' : ' · Free plan') }, { label: 'My spreadsheets', icon: 'folder', action: () => this.cmd('close') }, { label: 'Appearance', icon: 'palette', action: () => this.selectTab('Appearance') }, +u.is_admin ? { label: 'Admin panel', icon: 'users', action: () => location.href = 'admin.php' } : null, !this.isPremium() ? { label: 'Upgrade to Premium', icon: 'award', action: () => this.upgradeDialog() } : null, { sep: 1 }, { label: 'Sign out', icon: 'logout', action: async () => { await this.saveNow(); await WX.api('api/auth.php?action=logout'); location.href = 'login.php'; } }].filter(Boolean)) });
  }
  qbtn(icon, tip, cmd) { return h('button', { class: 'icon-btn', 'data-tip': tip, 'data-cmd': cmd, 'aria-label': tip, html: I(icon, 17), onclick: () => this.cmd(cmd) }); }
  updateModeBtn() { const b = WX.$('#modeBtn'); if (b) b.innerHTML = I(document.documentElement.dataset.mode === 'dark' ? 'sun' : 'moon', 18); }

  /* ================= RIBBON ================= */
  buildRibbon() {
    const self = this, tabs = this.ribbonDef();
    this.tabNames = Object.keys(tabs); this.panels = {};
    const fileTab = h('button', { class: 'rtab file', text: 'File', onclick: () => this.cmd('file') }); this.tabsBar.append(fileTab);
    this.tabNames.forEach(n => {
      const t = h('button', { class: 'rtab' + (n === 'Scrape' ? ' hot' : ''), role: 'tab', text: n, 'data-tab': n, onclick: () => this.selectTab(n), ondblclick: () => this.cmd('collapse') });
      this.tabsBar.append(t);
      const p = h('div', { class: 'rpanel', 'data-panel': n, role: 'tabpanel' }); tabs[n].forEach(gr => p.append(this.mkGroup(gr))); this.panels[n] = p; this.ribbonEl.append(p);
    });
    this.selectTab('Home');   // a spreadsheet always opens on the Home tab
    if (this.markPremiumUI) this.markPremiumUI();
  }
  selectTab(n) {
    this.tabNames.forEach(k => { this.panels[k].classList.toggle('on', k === n); });
    WX.$$('.rtab[data-tab]', this.tabsBar).forEach(t => { t.classList.toggle('on', t.dataset.tab === n); if (t.dataset.tab === n) t.classList.remove('hot'); });
    try { localStorage.setItem('wx_tab', n); } catch (e) { }
    if (this.ribbonEl.classList.contains('collapsed')) { this.ribbonEl.classList.remove('collapsed'); }
    this.syncRibbon();
  }
  mkGroup(gr) {
    const body = h('div', { class: 'rg-body' }); gr.items.forEach(it => body.append(this.mkItem(it)));
    return h('div', { class: 'rgroup' }, [body, h('div', { class: 'rg-title', text: gr.title })]);
  }
  mkItem(it) {
    const self = this;
    if (it.col) return h('div', { class: 'rcol' }, it.col.map(x => this.mkItem(x)));
    if (it.row) return h('div', { class: 'rrow' }, it.row.map(x => this.mkItem(x)));
    if (it.sel) {
      const s = h('select', { class: 'rsel ' + (it.cls || ''), 'data-sel': it.sel, 'aria-label': it.tip || it.sel, 'data-tip': it.tip, onchange: e => { this.cmd(it.sel, e.target.value); this.g.vp.focus(); } });
      it.options.forEach(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; s.append(h('option', { value: v, text: l })); }); return s;
    }
    if (it.gallery) return h('div', { class: 'gallery' }, it.gallery());
    if (it.node) return it.node();
    const big = it.big, label = it.label;
    const b = h('button', { class: 'rb' + (big ? ' big' : '') + (it.tiny ? ' tiny' : ''), 'data-cmd': it.cmd || '', 'data-arg': it.arg === undefined ? '' : String(it.arg), 'data-tip': it.tip || (big ? '' : label), 'aria-label': it.tip || label, 'aria-pressed': it.toggle ? 'false' : null }, []);
    b.innerHTML = (it.icon ? I(it.icon, big ? 28 : 16) : '') + (label && (big || it.text) ? '<span>' + WX.esc(label) + '</span>' : '') + (it.color ? '<i class="cbar" data-bar="' + it.color + '" style="background:' + (it.def || 'transparent') + '"></i>' : '') + (it.menu ? I('chevron', 10, 'caret') : '');
    b.addEventListener('click', e => {
      if (it.menu) { e.stopPropagation(); if (it.cmd && e.target.closest('.caret') === null && it.split) { this.cmd(it.cmd, it.arg); return; } const items = it.menu.call(this); WX.menu(b, items); return; }
      if (it.color) { if (e.target.closest('.caret')) { WX.colorMenu(b, c => this.applyColor(it.color, c)); return; } const cur = b.querySelector('.cbar').style.background; this.applyColor(it.color, this.lastColor[it.color] || it.def); return; }
      this.cmd(it.cmd, it.arg); this.g.vp.focus({ preventScroll: true });
    });
    if (it.color) { b.insertAdjacentHTML('beforeend', ''); const car = h('span', { class: 'caret', html: I('chevron', 10), style: { opacity: .6 } }); b.append(car); car.addEventListener('click', ev => { ev.stopPropagation(); WX.colorMenu(b, c => this.applyColor(it.color, c)); }); }
    return b;
  }
  get lastColor() { return this._lc = this._lc || { bg: '#fff2cc', color: '#c00000', bc: '#000000' }; }
  applyColor(kind, c) {
    if (!this.guard()) return; if (c) this.lastColor[kind] = c;
    const bar = WX.$('.cbar[data-bar="' + kind + '"]'); if (bar) bar.style.background = c || 'transparent';
    if (kind === 'bg') this.fmt({ bg: c || undefined, grad: undefined }); else if (kind === 'color') this.fmt({ color: c || undefined });
    else if (kind === 'bc') this.cmd('border-all', c);
  }
  ribbonDef() {
    const B = (cmd, icon, label, extra) => Object.assign({ cmd, icon, label, big: true }, extra), S = (cmd, icon, tip, extra) => Object.assign({ cmd, icon, tip }, extra);
    const M = (icon, label, menu, extra) => Object.assign({ icon, label, big: true, menu }, extra);
    const chartMenu = () => WX.CHART_TYPES.map(([t, n, ic]) => ({ label: n + ' chart', icon: ic, action: () => this.cmd('chart-' + t) }));
    const fonts = ['Inter', 'Calibri', 'Arial', 'Verdana', 'Tahoma', 'Georgia', 'Times New Roman', 'Courier New', 'Trebuchet MS', 'Segoe UI', 'Comic Sans MS', 'Impact'];
    const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
    const accentG = () => Object.entries(WX.ACCENTS).map(([k, a]) => h('button', { class: 'g-sw' + (WX.prefs.accent === k ? ' on' : ''), style: { background: a.a }, 'data-tip': a.name, 'aria-label': a.name, onclick: e => { WX.setPref('accent', k); WX.$$('.g-sw', e.currentTarget.parentNode).forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); } }));
    const cellStyleG = () => WX.CELL_STYLES.slice(0, 4).map(cs => h('button', { class: 'g-style', style: Object.assign({}, cs.css), text: cs.name, onclick: () => this.fmt(cs.style) }));
    const tableG = () => Object.entries(WX.TABLE_STYLES).map(([k, t]) => h('button', { class: 'g-sw', style: { background: 'linear-gradient(180deg,' + t.head + ' 40%,' + t.band + ' 40%)' }, 'data-tip': t.name + ' table style', onclick: () => this.cmd('table', k) }));
    const seg = (key, opts) => ({ node: () => h('div', { class: 'seg' }, opts.map(([v, l]) => h('button', { class: WX.prefs[key] === v ? 'on' : '', text: l, onclick: e => { WX.setPref(key, v); WX.$$('button', e.currentTarget.parentNode).forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); this.updateModeBtn(); } }))) });
    const tog = (key, label, onV, offV) => ({ node: () => { const b = h('button', { class: 'rb' + (WX.prefs[key] === (onV || 'on') ? ' on' : ''), text: label, style: { minWidth: '92px', justifyContent: 'flex-start' }, onclick: () => { WX.setPref(key, WX.prefs[key] === (onV || 'on') ? (offV || 'off') : (onV || 'on')); b.classList.toggle('on', WX.prefs[key] === (onV || 'on')); } }); return b; } });
    return {
      Home: [
        { title: 'Clipboard', items: [M('paste', 'Paste', () => this.pasteMenu(), { cmd: 'paste', split: true }), { col: [S('cut', 'cut', 'Cut (Ctrl+X)'), S('copy', 'copy', 'Copy (Ctrl+C)'), S('formatpainter', 'brush', 'Format painter (double-click to keep)', { toggle: true })] }] },
        { title: 'Font', items: [{ col: [{ row: [{ sel: 'fontfamily', options: fonts, cls: 'fam', tip: 'Font' }, { sel: 'fontsize', options: sizes, cls: 'siz', tip: 'Font size' }, S('fontinc', 'plus', 'Increase font size', { tiny: 1 }), S('fontdec', 'minus', 'Decrease font size', { tiny: 1 })] }, { row: [S('bold', 'bold', 'Bold (Ctrl+B)', { toggle: 1 }), S('italic', 'italic', 'Italic (Ctrl+I)', { toggle: 1 }), S('underline', 'underline', 'Underline (Ctrl+U)', { toggle: 1 }), S('strike', 'strike', 'Strikethrough (Ctrl+5)', { toggle: 1 }), { icon: 'border', tip: 'Borders', menu: () => this.borderMenu(), tiny: 1 }, { icon: 'fill', tip: 'Fill colour', color: 'bg', def: '#fff2cc' }, { icon: 'fontcolor', tip: 'Font colour', color: 'color', def: '#c00000' }] }] }] },
        { title: 'Alignment', items: [{ col: [{ row: [S('valign-top', 'top', 'Top align'), S('valign-middle', 'middle', 'Middle align'), S('valign-bottom', 'bottom', 'Bottom align'), S('outdent', 'outdent', 'Decrease indent'), S('indent', 'indent', 'Increase indent')] }, { row: [S('align-left', 'alignleft', 'Align left', { toggle: 1 }), S('align-center', 'aligncenter', 'Centre', { toggle: 1 }), S('align-right', 'alignright', 'Align right', { toggle: 1 }), S('wrap', 'wrap', 'Wrap text', { toggle: 1 }), { icon: 'rotate', tip: 'Orientation', menu: () => [['Horizontal', 0], ['Rotate up 45°', 45], ['Rotate down 45°', -45], ['Vertical 90°', 90]].map(([l, v]) => ({ label: l, action: () => this.fmt({ rot: v || undefined }) })), tiny: 1 }] }] }, M('merge', 'Merge & Center', () => [{ label: 'Merge & Center', action: () => this.cmd('merge-center') }, { label: 'Merge Across', action: () => this.cmd('merge-across') }, { label: 'Merge Cells', action: () => this.cmd('merge') }, { label: 'Unmerge Cells', action: () => this.cmd('unmerge') }], { cmd: 'merge-center', split: true })] },
        { title: 'Number', items: [{ col: [{ sel: 'numfmt', cls: 'nfm', tip: 'Number format', options: [['general', 'General'], ['number', 'Number'], ['currency', 'Currency'], ['accounting', 'Accounting'], ['date', 'Short Date'], ['time', 'Time'], ['percent', 'Percentage'], ['fraction', 'Fraction'], ['sci', 'Scientific'], ['text', 'Text']] }, { row: [S('currency', 'currency', 'Currency style'), S('percent', 'percent', 'Percent style'), S('comma', 'comma', 'Comma style'), S('decinc', 'decplus', 'Increase decimals'), S('decdec', 'decminus', 'Decrease decimals')] }] }] },
        { title: 'Styles', items: [M('cf', 'Conditional Formatting', () => this.cfMenu()), M('table', 'Format as Table', () => Object.entries(WX.TABLE_STYLES).map(([k, t]) => ({ label: t.name, icon: 'table', action: () => this.cmd('table', k) }))), { col: [{ gallery: cellStyleG }] }, M('styles', 'Cell Styles', () => WX.CELL_STYLES.map(cs => ({ label: cs.name, action: () => this.fmt(cs.style) })))] },
        { title: 'Cells', items: [M('insert', 'Insert', () => [{ label: 'Insert Sheet Rows', icon: 'insert', action: () => this.cmd('insertrows') }, { label: 'Insert Sheet Columns', action: () => this.cmd('insertcols') }, { label: 'Insert Cells (shift down)', action: () => this.cmd('insertcells') }, { sep: 1 }, { label: 'Insert Sheet', action: () => this.cmd('addsheet') }]), M('delete', 'Delete', () => [{ label: 'Delete Sheet Rows', action: () => this.cmd('deleterows') }, { label: 'Delete Sheet Columns', action: () => this.cmd('deletecols') }, { label: 'Delete Cells (shift up)', action: () => this.cmd('deletecells') }, { sep: 1 }, { label: 'Delete Sheet', action: () => this.cmd('deletesheet') }]), M('format', 'Format', () => this.formatMenu())] },
        { title: 'Editing', items: [{ col: [{ row: [M('sum', 'AutoSum', () => ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN'].map(f => ({ label: f.charAt(0) + f.slice(1).toLowerCase(), action: () => this.cmd('autosum', f) })), { cmd: 'autosum', arg: 'SUM', split: true, big: false, label: 'AutoSum', text: true }), M('fillseries', 'Fill', () => [{ label: 'Down', kbd: 'Ctrl+D', action: () => this.cmd('filldown') }, { label: 'Right', kbd: 'Ctrl+R', action: () => this.cmd('fillright') }, { label: 'Up', action: () => this.cmd('fillup') }, { label: 'Left', action: () => this.cmd('fillleft') }, { sep: 1 }, { label: 'Series…', action: () => this.cmd('fillseries') }], { big: false, label: 'Fill', text: true })] }, { row: [M('eraser', 'Clear', () => [{ label: 'Clear All', action: () => this.cmd('clearall') }, { label: 'Clear Formats', action: () => this.cmd('clearformats') }, { label: 'Clear Contents', action: () => this.cmd('clearcontents') }, { label: 'Clear Notes', action: () => this.cmd('delnote') }], { big: false, label: 'Clear', text: true })] }] }, M('sort', 'Sort & Filter', () => this.sortMenu()), M('search', 'Find & Select', () => [{ label: 'Find…', kbd: 'Ctrl+F', icon: 'search', action: () => this.cmd('find') }, { label: 'Replace…', kbd: 'Ctrl+H', icon: 'replace', action: () => this.cmd('replace') }, { label: 'Go To…', icon: 'goto', action: () => this.cmd('goto') }, { sep: 1 }, { label: 'Select all data', action: () => this.cmd('selectregion') }, { label: 'Formulas', action: () => this.cmd('selformulas') }, { label: 'Notes', action: () => this.cmd('selnotes') }, { label: 'Blank cells', action: () => this.cmd('selblanks') }])] },
      ],
      Insert: [
        { title: 'Tables', items: [B('pivot', 'pivot', 'PivotTable'), B('table', 'table', 'Table')] },
        { title: 'Illustrations', items: [B('picture', 'image', 'Picture'), B('textbox', 'textbox', 'Text Box')] },
        { title: 'Charts', items: [M('colchart', 'Column', () => [{ label: 'Clustered column', action: () => this.cmd('chart-column') }, { label: 'Stacked column', action: () => this.cmd('chart-column', 'stacked') }], { cmd: 'chart-column', split: true }), M('linechart', 'Line', () => [{ label: 'Line', action: () => this.cmd('chart-line') }, { label: 'Smooth line', action: () => this.cmd('chart-line', 'smooth') }], { cmd: 'chart-line', split: true }), B('chart-pie', 'piechart', 'Pie'), B('chart-bar', 'barchart', 'Bar'), M('areachart', 'Area', () => [{ label: 'Area', action: () => this.cmd('chart-area') }, { label: 'Stacked area', action: () => this.cmd('chart-area', 'stacked') }]), B('chart-scatter', 'scatter', 'Scatter'), M('piechart', 'More', () => chartMenu().filter(x => /Doughnut|Radar/.test(x.label)))] },
        { title: 'Sparklines', items: [B('spark-line', 'spark', 'Line'), B('spark-column', 'colchart', 'Column'), B('spark-winloss', 'barchart', 'Win/Loss')] },
        { title: 'Controls', items: [B('checkbox', 'checkbox', 'Checkbox'), B('dropdown', 'dropdown', 'Dropdown list')] },
        { title: 'Links', items: [B('link', 'link', 'Link')] },
        { title: 'Text', items: [B('symbol', 'symbol', 'Symbol'), B('note', 'comment', 'Note')] },
      ],
      'Page Layout': [
        { title: 'Themes', items: [{ gallery: accentG }] },
        { title: 'Page Setup', items: [M('margins', 'Margins', () => ['narrow', 'normal', 'wide'].map(m => ({ label: m[0].toUpperCase() + m.slice(1), checked: this.sheet.page.margin === m, action: () => this.pageSet('margin', m) }))), M('orient', 'Orientation', () => ['portrait', 'landscape'].map(m => ({ label: m[0].toUpperCase() + m.slice(1), checked: this.sheet.page.orient === m, action: () => this.pageSet('orient', m) }))), M('paper', 'Size', () => ['A4', 'A3', 'Letter', 'Legal'].map(m => ({ label: m, checked: this.sheet.page.size === m, action: () => this.pageSet('size', m) }))), M('area', 'Print Area', () => [{ label: 'Set Print Area', action: () => this.cmd('setprintarea') }, { label: 'Clear Print Area', action: () => this.cmd('clearprintarea') }]), B('print', 'print', 'Print Preview')] },
        { title: 'Scale to Fit', items: [M('scale', 'Scale', () => [50, 75, 90, 100, 125, 150].map(s => ({ label: s + '%', checked: this.sheet.page.scale === s, action: () => this.pageSet('scale', s) })))] },
        { title: 'Sheet Options', items: [{ col: [{ row: [{ node: () => h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: !this.sheet.page.hideGrid, onchange: e => { this.pageSet('hideGrid', !e.target.checked); } }), 'View gridlines']) }] }, { row: [{ node: () => h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: !!this.sheet.page.grid, onchange: e => this.pageSet('grid', e.target.checked) }), 'Print gridlines']) }] }] }] },
      ],
      Formulas: [
        { title: 'Function Library', items: [B('insertfn', 'fx', 'Insert Function'), B('autosum', 'sum', 'AutoSum'), ...['Math', 'Statistical', 'Logical', 'Text', 'Date & Time', 'Lookup', 'Financial'].map(c => M({ Math: 'calc', Statistical: 'stats', Logical: 'checkbox', Text: 'textbox', 'Date & Time': 'clock', Lookup: 'search', Financial: 'currency' }[c], c, () => Object.values(WX.FN).filter(f => f.cat === c).slice(0, 40).map(f => ({ label: f.name, action: () => this.insertFunction(f.name) })).concat([{ sep: 1 }, { label: 'More functions…', action: () => this.cmd('insertfn', c) }])))] },
        { title: 'Defined Names', items: [B('names', 'nametag', 'Name Manager'), { col: [S('definename', 'nametag', 'Define Name…', { label: 'Define Name', text: 1 }), S('namefromsel', 'table', 'Create names from top row', { label: 'From Selection', text: 1 })] }] },
        { title: 'Formula Auditing', items: [B('trace', 'trace', 'Trace Precedents'), B('showformulas', 'eye', 'Show Formulas', { toggle: 1 }), B('errcheck', 'warning', 'Error Checking')] },
        { title: 'Calculation', items: [M('calc', 'Calculation Options', () => [{ label: 'Automatic', checked: this.book.d.props.calc !== 'manual', action: () => this.setCalc('auto') }, { label: 'Manual', checked: this.book.d.props.calc === 'manual', action: () => this.setCalc('manual') }]), B('calcnow', 'refresh', 'Calculate Now')] },
      ],
      Data: [
        { title: 'Get & Transform', items: [B('scrape', 'web', 'From Web', { tip: 'Scrape data from a web page' }), B('importfile', 'upload', 'From File'), B('refreshscrapes', 'refresh', 'Refresh All')] },
        { title: 'Sort & Filter', items: [{ col: [S('sort-az', 'sortaz', 'Sort A to Z', { label: 'A→Z', text: 1 }), S('sort-za', 'sortza', 'Sort Z to A', { label: 'Z→A', text: 1 })] }, B('sortdialog', 'sort', 'Sort'), B('togglefilter', 'filter', 'Filter', { toggle: 1 }), B('clearfilter', 'close', 'Clear')] },
        { title: 'Data Tools', items: [B('textcols', 'textcols', 'Text to Columns'), B('dedupe', 'dedupe', 'Remove Duplicates'), B('validation', 'validate', 'Data Validation'), B('goalseek', 'goalseek', 'Goal Seek'), B('profile', 'stats', 'Data Profile')] },
        { title: 'Outline', items: [B('hiderows', 'hide', 'Hide Rows'), B('unhiderows', 'eye', 'Unhide Rows')] },
      ],
      Scrape: [
        { title: 'Web Scraper', items: [B('scrape', 'web', 'Scrape Wizard'), B('scrape-tables', 'table', 'Page Tables'), B('scrape-links', 'link', 'Links'), B('scrape-headings', 'list', 'Headings'), B('scrape-images', 'image', 'Images'), B('scrape-json', 'code', 'JSON API'), B('scrape-meta', 'tag', 'Meta Tags')] },
        { title: 'Selector', items: [B('scrape-selector', 'search', 'CSS Selector'), B('scrape-text', 'textbox', 'Text Blocks')] },
        { title: 'Manage', items: [B('refreshscrapes', 'refresh', 'Refresh Sources'), B('scrapehistory', 'history', 'History')] },
        { title: 'Info', items: [{ node: () => h('div', { class: 'hint', style: { width: '220px', padding: '6px', lineHeight: 1.35 }, html: 'Server-side scraper: robots.txt respected, private networks blocked, rate-limited. Scrape public pages only.' }) }] },
      ],
      Review: [
        { title: 'Proofing', items: [B('spelling', 'spell', 'Spelling', { toggle: 1 })] },
        { title: 'Notes', items: [B('note', 'comment', 'New Note'), { col: [S('delnote', 'trash', 'Delete note', { label: 'Delete', text: 1 }), S('selnotes', 'search', 'Find notes', { label: 'Show All', text: 1 })] }] },
        { title: 'Protect', items: [B('protect', 'lock', 'Protect Sheet'), B('unprotect', 'unlock', 'Unprotect'), { col: [S('lockcells', 'lock', 'Lock cells', { label: 'Lock Cells', text: 1 }), S('unlockcells', 'unlock', 'Unlock cells', { label: 'Unlock Cells', text: 1 })] }] },
        { title: 'Track', items: [B('versions', 'history', 'Version History'), B('activity', 'activity', 'Activity'), B('share', 'users', 'Share')] },
      ],
      View: [
        { title: 'Workbook Views', items: [B('print', 'paper', 'Page Preview'), B('focus', 'focus', 'Focus Mode')] },
        { title: 'Show', items: [{ col: [{ node: () => h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: !this.sheet.page.hideGrid, onchange: e => this.pageSet('hideGrid', !e.target.checked) }), 'Gridlines']) }, { node: () => h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: WX.prefs.fbar !== 'off', onchange: e => WX.setPref('fbar', e.target.checked ? 'on' : 'off') }), 'Formula Bar']) }, { node: () => h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: WX.prefs.status !== 'off', onchange: e => WX.setPref('status', e.target.checked ? 'on' : 'off') }), 'Status Bar']) }] }] },
        { title: 'Zoom', items: [B('zoomin', 'zoomin', 'Zoom In'), B('zoomout', 'zoomout', 'Zoom Out'), B('zoom100', 'search', '100%'), B('zoomsel', 'area', 'Zoom to Selection')] },
        { title: 'Window', items: [M('freeze', 'Freeze Panes', () => [{ label: 'Freeze Panes (at selection)', action: () => this.cmd('freeze') }, { label: 'Freeze Top Row', action: () => this.cmd('freeze-row') }, { label: 'Freeze First Column', action: () => this.cmd('freeze-col') }, { label: 'Unfreeze Panes', action: () => this.cmd('unfreeze') }]), B('fullscreen', 'full', 'Full Screen'), B('collapse', 'chevron', 'Collapse Ribbon')] },
        { title: 'Display', items: [B('darkmode', 'moon', 'Dark Mode'), B('showformulas', 'eye', 'Show Formulas')] },
      ],
      Appearance: [
        { title: 'Accent Theme', items: [{ gallery: accentG }] },
        { title: 'Mode', items: [{ col: [seg('mode', [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']]), seg('density', [['compact', 'Compact'], ['comfortable', 'Normal'], ['spacious', 'Roomy']])] }] },
        { title: 'Grid Font', items: [{ col: [{ node: () => { const s = h('select', { class: 'rsel', style: { width: '120px' }, onchange: e => WX.setPref('font', e.target.value) }); [['inter', 'Inter'], ['segoe', 'Segoe UI'], ['calibri', 'Calibri'], ['serif', 'Georgia Serif'], ['mono', 'JetBrains Mono'], ['round', 'Nunito Rounded']].forEach(([v, l]) => s.append(h('option', { value: v, text: l, selected: WX.prefs.font === v ? '' : null }))); return s; } }, { node: () => { const s = h('select', { class: 'rsel', style: { width: '120px' }, onchange: e => WX.setPref('gridlines', e.target.value) }); [['solid', 'Solid lines'], ['dotted', 'Dotted lines'], ['soft', 'Soft lines'], ['none', 'No lines']].forEach(([v, l]) => s.append(h('option', { value: v, text: l, selected: WX.prefs.gridlines === v ? '' : null }))); return s; } }] }] },
        { title: 'Headers', items: [{ col: [seg('header', [['classic', 'Classic'], ['pill', 'Pill']]), tog('zebra', 'Zebra stripes')] }] },
        { title: 'Focus Aids', items: [{ col: [tog('crosshair', 'Row/col crosshair'), tog('glow', 'Active-cell glow')] }, { col: [tog('rounded', 'Rounded selection'), tog('glass', 'Glass ribbon')] }] },
        { title: 'Effects', items: [{ col: [tog('anim', 'Animations'), tog('contrast', 'High contrast')] }, { node: () => { const s = h('select', { class: 'rsel', style: { width: '120px', alignSelf: 'center' }, 'data-tip': 'Dashboard wallpaper', onchange: e => WX.setPref('wall', e.target.value) }); [['none', 'Plain wallpaper'], ['dots', 'Dots wallpaper'], ['mesh', 'Mesh wallpaper'], ['lines', 'Lined wallpaper']].forEach(([v, l]) => s.append(h('option', { value: v, text: l, selected: WX.prefs.wall === v ? '' : null }))); return s; } }] },
        { title: 'Cell Styles', items: [{ gallery: cellStyleG }] },
        { title: 'Table Styles', items: [{ gallery: tableG }, B('chartpalette', 'palette', 'Chart Colours')] },
      ],
    };
  }

  /* menus used by ribbon + context menu */
  pasteMenu() { return [{ label: 'Paste', icon: 'paste', kbd: 'Ctrl+V', action: () => this.cmd('paste') }, { label: 'Values only', action: () => this.cmd('paste', 'values') }, { label: 'Formulas', action: () => this.cmd('paste', 'formulas') }, { label: 'Formatting only', action: () => this.cmd('paste', 'formats') }, { label: 'Transpose', action: () => this.cmd('paste', 'transpose') }]; }
  borderMenu() { return [['All borders', 'border-all'], ['Outside borders', 'border-outside'], ['Thick outside border', 'border-thick'], ['Bottom border', 'border-bottom'], ['Top border', 'border-top'], ['Left border', 'border-left'], ['Right border', 'border-right'], ['Double bottom', 'border-double'], ['Dashed (all)', 'border-dashed'], ['No border', 'border-none']].map(([l, c]) => ({ label: l, action: () => this.cmd(c) })); }
  cfMenu() { return [{ title: 'Highlight cells' }, ...[['gt', 'Greater than…'], ['lt', 'Less than…'], ['between', 'Between…'], ['eq', 'Equal to…'], ['text', 'Text that contains…'], ['dup', 'Duplicate values'], ['blank', 'Blank cells'], ['error', 'Errors']].map(([t, l]) => ({ label: l, action: () => this.cfQuick(t) })), { sep: 1 }, { title: 'Top / bottom' }, { label: 'Top 10 items…', action: () => this.cfQuick('top') }, { label: 'Bottom 10 items…', action: () => this.cfQuick('bottom') }, { label: 'Above average', action: () => this.cfQuick('above') }, { label: 'Below average', action: () => this.cfQuick('below') }, { sep: 1 }, { title: 'Visualise' }, { label: 'Colour scale (green-yellow-red)', action: () => this.cfQuick('scale', { colors: ['#f8696b', '#ffeb84', '#63be7b'] }) }, { label: 'Colour scale (white-green)', action: () => this.cfQuick('scale', { colors: ['#ffffff', '#ffffff', '#217346'], two: true }) }, { label: 'Colour scale (blue-white-red)', action: () => this.cfQuick('scale', { colors: ['#5a8ac6', '#ffffff', '#f8696b'] }) }, { label: 'Data bars (blue)', action: () => this.cfQuick('bar', { color: '#4f9cf0' }) }, { label: 'Data bars (green)', action: () => this.cfQuick('bar', { color: '#30a46c' }) }, { label: 'Icons: traffic lights', action: () => this.cfQuick('icons', { set: 'tl' }) }, { label: 'Icons: arrows', action: () => this.cfQuick('icons', { set: 'arrows' }) }, { label: 'Icons: flags', action: () => this.cfQuick('icons', { set: 'flags' }) }, { label: 'Icons: rating bars', action: () => this.cfQuick('icons', { set: 'rating' }) }, { sep: 1 }, { label: 'New formula rule…', action: () => this.cfQuick('formula') }, { label: 'Manage rules…', action: () => this.cmd('cfmanage') }, { label: 'Clear rules from selection', action: () => this.cmd('cfclear') }]; }
  formatMenu() { return [{ label: 'Row Height…', action: () => this.cmd('rowheight') }, { label: 'AutoFit Row Height', action: () => this.cmd('autofit-row') }, { label: 'Column Width…', action: () => this.cmd('colwidth') }, { label: 'AutoFit Column Width', action: () => this.cmd('autofit-col') }, { sep: 1 }, { label: 'Hide Rows', action: () => this.cmd('hiderows') }, { label: 'Hide Columns', action: () => this.cmd('hidecols') }, { label: 'Unhide Rows', action: () => this.cmd('unhiderows') }, { label: 'Unhide Columns', action: () => this.cmd('unhidecols') }, { sep: 1 }, { label: 'Rename Sheet', action: () => this.cmd('renamesheet') }, { label: 'Tab Colour', action: () => this.cmd('tabcolor') }, { label: 'Protect Sheet…', action: () => this.cmd('protect') }, { sep: 1 }, { label: 'Format Cells…', kbd: 'Ctrl+1', action: () => this.cmd('formatcells') }]; }
  sortMenu() { return [{ label: 'Sort A to Z', icon: 'sortaz', action: () => this.cmd('sort-az') }, { label: 'Sort Z to A', icon: 'sortza', action: () => this.cmd('sort-za') }, { label: 'Custom Sort…', icon: 'sort', action: () => this.cmd('sortdialog') }, { sep: 1 }, { label: 'Filter', kbd: 'Ctrl+Shift+L', icon: 'filter', checked: !!this.sheet.filter, action: () => this.cmd('togglefilter') }, { label: 'Clear Filter', action: () => this.cmd('clearfilter') }]; }

  /* ================= syncing UI with state ================= */
  bindBook() {
    this.book.on(kind => {
      this.grid.geo(); this.grid.draw(); this.syncUI(); if (kind !== 'calc') this.markDirty();
      this.updateUndoBtns();
    });
  }
  bindGrid() {
    const g = this.grid;
    g.on('select', () => this.syncUI(true)); g.on('zoom', z => { this.zoomSlider.value = Math.round(z * 100); this.zoomLbl.textContent = Math.round(z * 100) + '%'; });
    g.on('edit-start', () => { this.readyEl.innerHTML = '<span class="dot"></span>Edit'; }); g.on('edit-end', () => { this.readyEl.innerHTML = '<span class="dot"></span>Ready'; });
  }
  afterStructure() { this.renderTabs(); this.grid.geo(); this.grid.draw(); this.updateUndoBtns(); }
  updateUndoBtns() { const u = WX.$('[data-cmd=undo]', this.qat), r = WX.$('[data-cmd=redo]', this.qat); if (u) u.style.opacity = this.book.undoS.length ? 1 : .4; if (r) r.style.opacity = this.book.redoS.length ? 1 : .4; }
  syncUI(selOnly) {
    this.updateNameBox(); this.updateFormulaBar(); this.updateStatus(); this.syncRibbon();
    if (!selOnly) { this.renderTabs(); this.updateSaveState(); }
  }
  updateNameBox() { if (document.activeElement === this.nameBox) return; const g = this.g.primary(), S = this.g.sel; this.nameBox.value = (g.r1 === g.r2 && g.c1 === g.c2) ? XL.addr(S.r, S.c) : XL.addr(g.r1, g.c1) + ':' + XL.addr(g.r2, g.c2); }
  updateFormulaBar() { if (this.g.editing || this.fbFocus) return; this.finput.value = this.book.editText(this.g.sel.r, this.g.sel.c); this.finput.readOnly = this.role === 'viewer'; }
  fbCommit() {
    this.fbFocus = false; this.hideSuggest(); const v = this.finput.value;
    if (this.g.editing) { this.g.editing.ta.value = v; this.g.commitEdit(); return; }
    if (v === this.fbOrig || !this.guard()) { this.updateFormulaBar(); return; }
    const { r, c } = this.g.sel; const bad = this.validateInput(r, c, v); if (bad) { WX.toast(bad, 'err'); this.updateFormulaBar(); return; }
    this.book.tx('Edit cell', () => this.book.setInput(r, c, v));
  }
  updateStatus() {
    const bk = this.book, g = this.g.primary(); let n = 0, sum = 0, mn = Infinity, mx = -Infinity, cnt = 0;
    const lim = Math.min(g.r2, bk.usedRows() + 1);
    if ((lim - g.r1 + 1) * (g.c2 - g.c1 + 1) <= 400000) for (let r = g.r1; r <= lim; r++) for (let c = g.c1; c <= g.c2; c++) { const x = bk.cell(r, c); if (!x || x.v === undefined || x.v === '') continue; cnt++; const v = bk.value(r, c); if (typeof v === 'number') { n++; sum += v; if (v < mn) mn = v; if (v > mx) mx = v; } }
    const f = v => XL.formatValue(v, { dec: 2 }).replace(/\.00$/, '');
    const show = WX.prefs.stats || { avg: 1, count: 1, sum: 1 }, parts = [];
    if (n > 0 || cnt > 1) {
      if (show.avg && n) parts.push('Average: <b>' + f(sum / n) + '</b>'); if (show.count) parts.push('Count: <b>' + cnt + '</b>'); if (show.nums && n) parts.push('Numerical count: <b>' + n + '</b>'); if (show.min && n) parts.push('Min: <b>' + f(mn) + '</b>'); if (show.max && n) parts.push('Max: <b>' + f(mx) + '</b>'); if (show.sum && n) parts.push('Sum: <b>' + f(sum) + '</b>');
    }
    this.statEl.innerHTML = parts.map(p => '<span class="stat">' + p + '</span>').join('');
    const dim = (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) > 1 ? '<span class="stat"><b>' + (g.r2 - g.r1 + 1 > 99999 ? 'All' : g.r2 - g.r1 + 1) + '</b>R × <b>' + (g.c2 - g.c1 + 1 > 600 ? 'All' : g.c2 - g.c1 + 1) + '</b>C</span>' : ''; this.statEl.insertAdjacentHTML('beforeend', dim);
  }
  statusMenu(e) { const cur = WX.prefs.stats || { avg: 1, count: 1, sum: 1 }; const item = (k, l) => ({ label: l, checked: !!cur[k], action: () => { const n = Object.assign({}, cur, { [k]: cur[k] ? 0 : 1 }); WX.prefs.stats = n; try { localStorage.setItem('wx_prefs', JSON.stringify(WX.prefs)); } catch (er) { } this.updateStatus(); } }); WX.menu({ x: e.clientX, y: e.clientY - 150 }, [{ title: 'Customize status bar' }, item('avg', 'Average'), item('count', 'Count'), item('nums', 'Numerical Count'), item('min', 'Minimum'), item('max', 'Maximum'), item('sum', 'Sum')]); }
  syncRibbon() {
    if (!this.grid && !this.g) return;
    const st = this.book.styleAt(this.g.sel.r, this.g.sel.c), on = (cmd, v) => WX.$$('[data-cmd="' + cmd + '"]', this.ribbonEl).forEach(b => { b.classList.toggle('on', !!v); b.setAttribute('aria-pressed', !!v); });
    on('bold', st.b); on('italic', st.i); on('underline', st.u); on('strike', st.st); on('align-left', st.ha === 'left'); on('align-center', st.ha === 'center'); on('align-right', st.ha === 'right'); on('wrap', st.wrap); on('togglefilter', this.sheet.filter); on('showformulas', this.sheet.showFormulas); on('formatpainter', this.g.fmtPaint); on('spelling', WX.prefs.spell);
    const set = (k, v) => { const s = WX.$('[data-sel="' + k + '"]', this.ribbonEl); if (s && document.activeElement !== s) s.value = v; };
    set('fontfamily', st.ff || 'Inter'); set('fontsize', st.fs || 11); set('numfmt', st.nf || 'general');
  }
  refreshPaintUI() { this.syncRibbon(); }

  /* ================= tabs ================= */
  renderTabs() {
    const bar = this.stabs; bar.textContent = ''; const bk = this.book;
    bk.d.sheets.forEach((s, i) => {
      if (s.hidden && i !== bk.si) return;
      const t = h('button', { class: 'stab' + (i === bk.si ? ' on' : '') + (s.hidden ? ' hidden-s' : ''), draggable: 'true', title: s.name, onclick: () => this.switchSheet(i), ondblclick: () => this.cmd('renamesheet'), oncontextmenu: e => { e.preventDefault(); this.switchSheet(i); this.sheetMenu(e); } }, [s.protect ? h('span', { html: I('lock', 11) }) : null, s.name, s.tab ? h('i', { class: 'tc', style: { background: s.tab } }) : null]);
      t.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', String(i)); t.classList.add('dragging'); });
      t.addEventListener('dragend', () => t.classList.remove('dragging'));
      t.addEventListener('dragover', e => e.preventDefault());
      t.addEventListener('drop', e => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (!isNaN(from) && from !== i) { this.book.moveSheet(from, i); this.afterStructure(); } });
      bar.append(t);
    });
    const on = bar.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  switchSheet(i) {
    if (i === this.book.si) return; this.g.editing && this.g.commitEdit();
    this.sheetSel[this.book.si] = { sel: JSON.parse(JSON.stringify(this.g.sel)), x: this.g.vp.scrollLeft, y: this.g.vp.scrollTop };
    this.book.si = i; this.g.selObj = null; this.g.cfKey = null; this.g.copyMarq = null; this.g.geo();
    const m = this.sheetSel[i]; if (m) { this.g.sel = m.sel; this.g.vp.scrollLeft = m.x; this.g.vp.scrollTop = m.y; } else { this.g.sel = { ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], r: 0, c: 0, ar: 0, ac: 0 }; this.g.vp.scrollLeft = 0; this.g.vp.scrollTop = 0; }
    this.g.objLayer.textContent = ''; this.g.draw(); this.renderTabs(); this.syncUI(true);
  }
  sheetMenu(e) {
    const i = this.book.si, bk = this.book;
    WX.menu({ x: e.clientX, y: e.clientY - 220 }, [{ label: 'Insert sheet', action: () => this.cmd('addsheet') }, { label: 'Rename', action: () => this.cmd('renamesheet') }, { label: 'Duplicate', action: () => this.cmd('dupsheet') }, { label: 'Delete', action: () => this.cmd('deletesheet') }, { sep: 1 }, { label: 'Move left', disabled: i === 0, action: () => { bk.moveSheet(i, i - 1); this.afterStructure(); } }, { label: 'Move right', disabled: i === bk.d.sheets.length - 1, action: () => { bk.moveSheet(i, i + 1); this.afterStructure(); } }, { label: 'Tab colour…', action: () => this.cmd('tabcolor') }, { label: this.sheet.hidden ? 'Unhide' : 'Hide', action: () => { if (!this.sheet.hidden && bk.d.sheets.filter(s => !s.hidden).length < 2) return WX.toast('A workbook needs at least one visible sheet', 'err'); bk.setProp(i, 'hidden', !this.sheet.hidden); if (this.sheet.hidden) { const nx = bk.d.sheets.findIndex(s => !s.hidden); this.book.si = nx; this.g.geo(); } this.afterStructure(); } }, { label: 'Unhide sheets…', disabled: !bk.d.sheets.some(s => s.hidden), action: () => WX.menu({ x: e.clientX, y: e.clientY - 100 }, bk.d.sheets.map((s, k) => s.hidden ? { label: s.name, action: () => { bk.setProp(k, 'hidden', false); this.switchSheet(k); this.afterStructure(); } } : null).filter(Boolean)) }]);
  }

  /* ================= autosave / drafts / polling ================= */
  markDirty() {
    if (this.role === 'viewer') return; this.dirty = true; this.updateSaveState();
    clearTimeout(this.saveT); this.saveT = setTimeout(() => this.saveNow(), 1800);
    clearTimeout(this.draftT); this.draftT = setTimeout(() => { try { const j = JSON.stringify(this.book.d); if (j.length < 3e6) localStorage.setItem('wx_draft_' + this.id, JSON.stringify({ base: this.rev, ts: Date.now(), title: this.title, data: this.book.d })); } catch (e) { } }, 1200);
  }
  updateSaveState() {
    const e = this.saveEl; e.className = 'savestate' + (this.saving ? ' saving' : this.err ? ' err' : this.dirty ? ' dirty' : '');
    e.innerHTML = '<span class="dot"></span>' + (this.role === 'viewer' ? 'View only' : this.saving ? 'Saving…' : this.err ? 'Not saved – retrying' : this.dirty ? 'Unsaved changes' : 'Saved to server');
  }
  async saveNow(keepalive, label) {
    if (this.role === 'viewer' || !this.id) return; if (this.saving) { this.again = true; return; }
    clearTimeout(this.saveT); this.saving = true; this.updateSaveState();
    const ver = this.book.version;
    try {
      const r = await WX.api('api/book.php?action=save', { id: this.id, token: this.token, title: this.title, data: this.book.d, label: label || '', cid: this.cid || '', seen: typeof this.opsLast === 'number' ? this.opsLast : -1 }, { keepalive });
      this.rev = r.rev; this.err = false; this.lastSave = Date.now();
      if (this.book.version === ver) { this.dirty = false; try { localStorage.removeItem('wx_draft_' + this.id); } catch (e) { } }
      else this.markDirty();
      this.updateSaveState(); return true;
    } catch (e) { this.err = true; this.updateSaveState(); if (e.status === 401) WX.toast('Session expired – please sign in again', 'err'); else { clearTimeout(this.saveT); this.saveT = setTimeout(() => this.saveNow(), 6000); } }
    finally { this.saving = false; this.updateSaveState(); if (this.again) { this.again = false; this.saveNow(); } }
  }
  checkDraft() {
    try { const d = JSON.parse(localStorage.getItem('wx_draft_' + this.id) || 'null'); if (d && d.base === this.rev && JSON.stringify(d.data).length !== JSON.stringify(this.book.d).length && this.role !== 'viewer') { WX.confirm('Unsaved changes from ' + new Date(d.ts).toLocaleString() + ' were found in this browser (the connection may have dropped). Recover them?', 'Recover unsaved work').then(ok => { if (ok) { this.replaceData(d.data); this.markDirty(); WX.toast('Draft recovered', 'ok'); } else localStorage.removeItem('wx_draft_' + this.id); }); } } catch (e) { }
  }
  replaceData(data) {
    const si = this.book.si, sel = this.g.sel; this.book.d = WX.Book.normalize(data); this.book.calc.wb = this.book.d; this.book.calc.invalidate(); this.book.calc.asts.clear();
    this.book.si = Math.min(si, this.book.d.sheets.length - 1); this.book.styleIdx = null; this.book.undoS = []; this.book.redoS = []; this.book.d.sheets.forEach((_, i) => this.book.applyFilter(i, true));
    this.g.sel = sel; this.g.objLayer.textContent = ''; this.g.cfKey = null; this.g.geo(); this.g.draw(); this.renderTabs(); this.syncUI(true); this.book.version++;
  }
  startPolling() {
    if (!this.id) return; const tick = async () => {
      try {
        if (!document.hidden) {
          const S = this.g.sel, r = await WX.api('api/book.php?action=poll', { id: this.id, token: this.token, rev: this.rev, sheet: this.book.si, r: S.r, c: S.c });
          if (r.data && !this.dirty && !this.saving && !this.g.editing) { this.rev = r.rev; this.replaceData(r.data); WX.toast((r.by || 'Someone') + ' updated this spreadsheet', 'info'); }
          else if (r.rev > this.rev && !r.data) this.rev = r.rev;
          this.setPeers(r.presence || []);
        }
      } catch (e) { }
      this.pollT = setTimeout(tick, 3000);
    };
    this.pollT = setTimeout(tick, 2500);
  }
  setPeers(list) {
    this.g.setPeers(list.map(p => ({ name: p.name, sheet: +p.sheet, r: +p.r, c: +p.c })));
    const a = this.avatarsEl; a.textContent = ''; const seen = new Set(); list.forEach(p => { if (seen.has(p.user_id)) return; seen.add(p.user_id); a.append(h('span', { class: 'avatar', style: { background: WX.colorFor(p.name) }, 'data-tip': p.name + ' is here', text: WX.initials(p.name) })); });
  }

  /* ================= permission guards ================= */
  guard(silent) {
    if (this.role === 'viewer') { if (!silent) WX.toast('You have view-only access to this spreadsheet', 'err'); return false; }
    if (this.sheet.protect) { for (const g of this.g.sel.ranges) { for (const k in this.sheet.cells) { const [r, c] = WX.unkey(k); if (r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2 && this.g.isLocked(r, c)) { if (!silent) WX.toast('The sheet is protected – unprotect it on the Review tab', 'err'); return false; } } } }
    return true;
  }
  fmt(patch) { if (!this.guard()) return; this.book.restyle(this.g.sel.ranges, patch); }
  validateInput(r, c, v) {
    const dv = this.g.dvAt(r, c); if (!dv || v === '' || v[0] === '=') return null; const n = parseFloat(v);
    switch (dv.type) {
      case 'list': { const items = this.dvList(dv); if (dv.strict !== false && !items.some(x => String(x).toLowerCase() === v.toLowerCase())) return dv.msg || 'Value must be one of: ' + items.slice(0, 6).join(', ') + (items.length > 6 ? '…' : ''); break; }
      case 'number': if (isNaN(n) || !/^[-+]?[\d.,]+(e[-+]?\d+)?$/i.test(v.trim())) return dv.msg || 'Please enter a number'; if (dv.min !== '' && dv.min != null && n < +dv.min) return dv.msg || 'Must be ≥ ' + dv.min; if (dv.max !== '' && dv.max != null && n > +dv.max) return dv.msg || 'Must be ≤ ' + dv.max; break;
      case 'whole': if (!/^-?\d+$/.test(v.trim())) return dv.msg || 'Please enter a whole number'; if (dv.min !== '' && dv.min != null && n < +dv.min) return dv.msg || 'Must be ≥ ' + dv.min; if (dv.max !== '' && dv.max != null && n > +dv.max) return dv.msg || 'Must be ≤ ' + dv.max; break;
      case 'length': if (dv.max !== '' && dv.max != null && v.length > +dv.max) return dv.msg || 'Text is too long (max ' + dv.max + ')'; if (dv.min !== '' && dv.min != null && v.length < +dv.min) return dv.msg || 'Text is too short (min ' + dv.min + ')'; break;
      case 'date': { const p = XL.parseLiteral(v); if (p.nf !== 'date') return dv.msg || 'Please enter a valid date'; break; }
    }
    return null;
  }
  dvList(dv) { const s = String(dv.list || ''); const g = /^[A-Za-z]{1,3}\d+:[A-Za-z]{1,3}\d+$/.test(s.replace(/\$/g, '').trim()) ? WX.parseRange(s) : null; if (g) { const out = []; for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const t = this.book.display(r, c); if (t !== '') out.push(t); } return out; } return s.split(',').map(x => x.trim()).filter(Boolean); }
  dropdownMenu(r, c, pos) { const dv = this.g.dvAt(r, c); if (!dv) return; WX.menu(pos, this.dvList(dv).map(v => ({ label: v, action: () => { if (this.guard()) this.book.tx('Pick from list', () => this.book.setInput(r, c, v)); } }))); }

  /* ================= filter ================= */
  filterMenu(c, pos) {
    const f = this.sheet.filter || (this.sheet.tables || []).map(t => Object.assign(WX.parseRange(t.range), { tbl: t })).find(g => g.c1 <= c && g.c2 >= c && this.g.sel.r === g.r1); if (!f) return;
    const bk = this.book, vals = new Map(); for (let r = f.r1 + 1; r <= f.r2; r++) { const t = bk.display(r, c); vals.set(t, (vals.get(t) || 0) + 1); }
    const sorted = [...vals.keys()].sort((a, b) => XL.cmpVals(isNaN(a) || a === '' ? a : +a, isNaN(b) || b === '' ? b : +b));
    const hidden = new Set(((this.sheet.filter && this.sheet.filter.hidden && this.sheet.filter.hidden[c]) || []));
    const box = h('div', { class: 'filter-pop' }); const search = h('input', { class: 'inp sm', placeholder: 'Search…' }); const list = h('div', { class: 'filter-list' }); const checks = [];
    const all = h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: hidden.size === 0, onchange: e => checks.forEach(k => { if (k.row.style.display !== 'none') k.cb.checked = e.target.checked; }) }), h('b', { text: '(Select All)' })]); list.append(all);
    sorted.forEach(v => { const cb = h('input', { type: 'checkbox', checked: !hidden.has(v) }); const row = h('label', { class: 'chk' }, [cb, v === '' ? '(Blanks)' : v, h('span', { class: 'hint', style: { marginLeft: 'auto' }, text: vals.get(v) })]); checks.push({ v, cb, row }); list.append(row); });
    search.addEventListener('input', () => { const q = search.value.toLowerCase(); checks.forEach(k => k.row.style.display = k.v.toLowerCase().includes(q) ? '' : 'none'); });
    const btns = h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, [h('button', { class: 'btn sm', text: 'Clear', onclick: () => { this.applyFilterCol(c, []); WX.closeMenus(); } }), h('button', { class: 'btn sm primary', text: 'OK', onclick: () => { this.applyFilterCol(c, checks.filter(k => !k.cb.checked).map(k => k.v)); WX.closeMenus(); } })]);
    box.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, [h('button', { class: 'btn sm grow', html: I('sortaz', 14) + ' A→Z', onclick: () => { WX.closeMenus(); this.sortBy(f, c, false); } }), h('button', { class: 'btn sm grow', html: I('sortza', 14) + ' Z→A', onclick: () => { WX.closeMenus(); this.sortBy(f, c, true); } })]), search, list, btns);
    WX.menu(pos, [{ custom: box }]); setTimeout(() => search.focus(), 30);
  }
  applyFilterCol(c, hiddenVals) {
    let f = this.sheet.filter; if (!f) { const t = (this.sheet.tables || []).find(t => { const g = WX.parseRange(t.range); return g && g.c1 <= c && g.c2 >= c; }); if (!t) return; const g = WX.parseRange(t.range); f = Object.assign({}, g, { hidden: {} }); }
    const nf = JSON.parse(JSON.stringify(f)); nf.hidden = nf.hidden || {}; if (hiddenVals.length) nf.hidden[c] = hiddenVals; else delete nf.hidden[c];
    this.book.setProp(this.book.si, 'filter', nf); this.book.applyFilter(this.book.si); this.g.geo(); this.g.draw();
  }
  sortBy(f, c, desc) { if (!this.guard()) return; this.book.sortRange(WX.rng(f.r1, f.c1, f.r2, f.c2), [{ col: c, desc }], true); }

  /* ================= selection helpers ================= */
  goto(text) {
    text = String(text).trim(); if (!text) return;
    const nm = this.book.d.names[text.toUpperCase()] || this.book.d.names[text];
    const t = nm ? String(nm).replace(/^=/, '') : text; let sh = null, ref = t; const m = /^(?:'([^']+)'|([^!]+))!(.+)$/.exec(t); if (m) { sh = m[1] || m[2]; ref = m[3]; }
    const g = WX.parseRange(ref); if (!g) { WX.toast('"' + text + '" is not a valid reference', 'err'); this.updateNameBox(); return; }
    if (sh) { const i = this.book.d.sheets.findIndex(s => s.name.toLowerCase() === sh.toLowerCase()); if (i >= 0) this.switchSheet(i); }
    this.g.selectRange(g); this.g.scrollToCell(g.r1, g.c1, true);
  }
  selectionText(g) { return this.book.toTSV(g || this.g.primary()); }
}
function logoSvg() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l14 14M19 5 5 19"/></svg>'; }
WX.logoSvg = logoSvg;
WX.Editor = Editor;
WX.READ_OK = READ_OK;
})();
