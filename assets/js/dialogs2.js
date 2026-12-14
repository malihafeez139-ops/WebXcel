/* WebXcel dialogs & panels (part 2): web scraper, pivot, charts, share, versions, activity, properties, print, import/export */
(function () {
'use strict';
const WX = window.WX, XL = window.XL, h = WX.h, I = WX.icon, E = WX.Editor.prototype;
const fld = (label, el) => h('label', { class: 'fld' }, [h('span', { text: label }), el]);
const opt = (sel, list, cur) => { list.forEach(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; sel.append(h('option', { value: v, text: l, selected: String(v) === String(cur) ? '' : null })); }); return sel; };
const safeText = v => { v = v == null ? '' : String(v); return /^[=@]/.test(v) ? "'" + v : v; };

Object.assign(E, {
  /* =============== WEB SCRAPER =============== */
  scrapeDialog(mode, tab) {
    if (!this.id && !this.user) { WX.toast('Sign in to use the scraper', 'err'); return; }
    mode = mode || 'tables'; const self = this, bk = this.book;
    const MODES = [['tables', 'Tables', 'table'], ['selector', 'CSS selector', 'search'], ['links', 'Links', 'link'], ['headings', 'Headings', 'list'], ['text', 'Text blocks', 'textbox'], ['images', 'Images', 'image'], ['meta', 'Meta tags', 'tag'], ['json', 'JSON API', 'code']];
    const url = h('input', { class: 'inp', placeholder: 'https://en.wikipedia.org/wiki/List_of_countries_by_population', value: this.lastScrapeUrl || '' }), sel = h('input', { class: 'inp', placeholder: 'e.g.  table.wikitable   .price   h2 > a   #results li' });
    const cards = h('div', { class: 'scrape-grid' }), preview = h('div'), status = h('div', { class: 'hint', style: { minHeight: '20px' } });
    const target = opt(h('select', { class: 'inp' }), [['new', 'New sheet'], ['cursor', 'At selected cell (' + XL.addr(this.g.sel.r, this.g.sel.c) + ')']], 'new'), hdr = h('input', { type: 'checkbox', checked: true }), tblSel = h('select', { class: 'inp' }), keep = h('input', { type: 'checkbox', checked: true });
    const selWrap = fld('CSS selector', sel); let result = null, tbl = 0;
    const setMode = m => { mode = m; WX.$$('.mode-card', cards).forEach(c => c.classList.toggle('on', c.dataset.m === m)); selWrap.style.display = m === 'selector' ? '' : 'none'; url.placeholder = m === 'json' ? 'https://api.example.com/items.json' : 'https://example.com/page'; };
    MODES.forEach(([m, l, ic]) => cards.append(h('button', { class: 'mode-card', 'data-m': m, html: I(ic, 20) + l, onclick: () => setMode(m) })));
    const rowsOf = () => result && (result.tables ? result.tables[tbl].rows : result.rows) || [];
    const showPreview = () => {
      preview.textContent = ''; if (!result) return; const rows = rowsOf();
      if (result.tables && result.tables.length > 1) { tblSel.textContent = ''; result.tables.forEach((t, i) => tblSel.append(h('option', { value: i, text: 'Table ' + (i + 1) + (t.caption ? ' – ' + t.caption.slice(0, 40) : '') + ' (' + t.rows.length + ' rows × ' + Math.max(...t.rows.map(r => r.length)) + ' cols)', selected: i === tbl ? '' : null }))); preview.append(fld('Detected tables', tblSel)); }
      const t = h('table'); rows.slice(0, 25).forEach(r => t.append(h('tr', {}, r.slice(0, 12).map(c => h('td', { text: String(c).slice(0, 80) }))))); preview.append(h('div', { class: 'prev-wrap' }, [t]));
      preview.append(h('div', { class: 'hint', style: { marginTop: '6px' }, text: 'Showing ' + Math.min(25, rows.length) + ' of ' + rows.length + ' rows' + (result.cached ? ' (cached result)' : '') + (result.title ? ' · ' + result.title : '') }));
    };
    tblSel.onchange = () => { tbl = +tblSel.value; showPreview(); };
    const fetchIt = async (fresh) => {
      if (!url.value.trim()) { WX.toast('Enter a web address first', 'err'); return false; }
      status.innerHTML = '<span class="dot" style="display:inline-block;margin-right:6px;animation:pulse .8s infinite;background:var(--accent)"></span>Fetching…'; this.lastScrapeUrl = url.value; fetchBtn.disabled = true;
      try { result = await WX.api('api/scrape.php', { url: url.value.trim(), mode, selector: sel.value, fresh: !!fresh }); tbl = 0; status.textContent = 'Done – ' + (result.status ? 'HTTP ' + result.status : '') + ' ' + (result.url || ''); showPreview(); }
      catch (e) { result = null; preview.textContent = ''; status.innerHTML = '<span style="color:var(--danger)">' + WX.esc(e.message) + '</span>'; }
      fetchBtn.disabled = false;
    };
    const fetchBtn = h('button', { class: 'btn primary', html: I('search', 15) + ' Fetch preview', onclick: () => fetchIt(true) });
    const doImport = () => {
      const rows = rowsOf(); if (!rows.length) { WX.toast('Fetch a preview first', 'err'); return false; } if (!this.guard()) return false;
      const w = Math.max(...rows.map(r => r.length)); let anchor, si = bk.si;
      bk.snap('Scrape import', () => {
        if (target.value === 'new') { let nm = (result.title || 'Scraped').replace(/[\[\]:*?\/\\]/g, '').trim().slice(0, 24) || 'Scraped'; let n = 1, base = nm; while (bk.d.sheets.some(s => s.name.toLowerCase() === nm.toLowerCase())) nm = base.slice(0, 22) + ' ' + (++n); bk.d.sheets.push(WX.blankSheet(nm)); bk.si = bk.d.sheets.length - 1; anchor = { r: 0, c: 0 }; }
        else anchor = { r: this.g.sel.r, c: this.g.sel.c };
        this.writeRows(rows, anchor, hdr.checked, w); this.scrapeExtras(mode, rows, anchor);
        if (keep.checked) { const s = bk.sheet; s.scrapes = (s.scrapes || []).filter(x => !(x.r === anchor.r && x.c === anchor.c)); s.scrapes.push({ url: url.value.trim(), mode, selector: sel.value, table: tbl, r: anchor.r, c: anchor.c, rows: rows.length, cols: w, hdr: hdr.checked, ts: Date.now() }); }
      });
      this.g.geo(); this.g.selectRange(WX.rng(anchor.r, anchor.c, anchor.r + rows.length - 1, anchor.c + w - 1), anchor.r, anchor.c); this.renderTabs(); this.syncUI();
      WX.toast('Imported ' + rows.length + ' rows × ' + w + ' columns', 'ok'); WX.confetti();
    };
    const hist = h('div'); const loadHist = async () => { hist.textContent = 'Loading…'; try { const r = await WX.api('api/scrape.php?action=history', {}); hist.textContent = ''; if (!r.items.length) hist.append(h('p', { class: 'hint', text: 'No scrapes yet.' })); const t = h('table', { class: 'tbl' }, [h('tr', {}, ['When', 'Mode', 'URL', 'Rows'].map(x => h('th', { text: x })))]); r.items.forEach(i => t.append(h('tr', { style: { cursor: 'pointer' }, onclick: () => { url.value = i.url; sel.value = i.selector_text || ''; setMode(i.mode); showTab('Scrape'); } }, [h('td', { text: WX.timeAgo(i.created_at) }), h('td', {}, [h('span', { class: 'pill', text: i.mode })]), h('td', { text: i.url.slice(0, 44), title: i.url }), h('td', { html: i.status === 'ok' ? String(i.rows_count) : '<span style="color:var(--danger)">' + WX.esc(i.status) + '</span>' })]))); hist.append(t); } catch (e) { hist.textContent = e.message; } };
    const main = h('div', {}, [fld('Web address', h('div', { class: 'row' }, [url, fetchBtn])), h('div', { class: 'hint', style: { margin: '-6px 0 8px' }, text: 'Pick what to extract:' }), cards, selWrap, status, preview, h('div', { class: 'row', style: { marginTop: '12px', alignItems: 'flex-end' } }, [h('div', { class: 'grow' }, [fld('Import to', target)]), h('div', { class: 'grow' }, [h('label', { class: 'chk' }, [hdr, 'First row is a header']), h('label', { class: 'chk' }, [keep, 'Remember source (for Refresh)'])])]),
      h('p', { class: 'hint', style: { marginTop: '10px', lineHeight: 1.45 }, html: '<b>Responsible scraping:</b> the server fetches the page for you, obeys <code>robots.txt</code>, blocks private/internal addresses, limits size and speed, and caches results for 5 minutes. Only scrape public pages you are allowed to use.' })]);
    const body = h('div'), bar = h('div', { class: 'tabs' }); const showTab = n => { body.textContent = ''; body.append(n === 'Scrape' ? main : hist); WX.$$('button', bar).forEach(b => b.classList.toggle('on', b.textContent === n)); if (n === 'History') loadHist(); };
    ['Scrape', 'History'].forEach(n => bar.append(h('button', { text: n, onclick: () => showTab(n) }))); setMode(mode); showTab(tab === 'history' ? 'History' : 'Scrape');
    WX.dialog({ title: 'Web scraper', width: 760, enter: false, body: h('div', {}, [bar, body]), buttons: [{ label: 'Close' }, { label: 'Import into sheet', primary: true, cb: () => doImport() }] });
    setTimeout(() => url.focus(), 80);
  },
  /** after a scrape import: show real pictures for image URLs (=IMAGE) next to the URL column */
  scrapeExtras(mode, rows, at) {
    const bk = this.book; if (!rows || rows.length < 2) return;
    let col = -1; const hdrRow = rows[0] || [];
    if (mode === 'images') col = hdrRow.indexOf('image url');
    else if (mode === 'selector') col = hdrRow.indexOf('image');
    if (col < 0) return;
    const pc = at.c + hdrRow.length; let any = false;
    if (at.r < WX.ROWS && pc < WX.COLS) bk.setInput(at.r, pc, 'preview');
    rows.slice(1).forEach((row, i) => {
      const u = String(row[col] || ''), r = at.r + 1 + i; if (r >= WX.ROWS || pc >= WX.COLS) return;
      if (/^https?:\/\/\S+$/.test(u)) { bk.setInput(r, pc, '=IMAGE("' + u.replace(/"/g, '%22') + '")'); if (!(bk.sheet.rowH[r] > 64)) bk.setDim('rowH', r, 64); any = true; }
    });
    if (any) { bk.setDim('colW', pc, 110); const hs = bk.styleAt(at.r, at.c); if (hs && hs.bg) bk.restyle([WX.rng(at.r, pc, at.r, pc)], { b: true, bg: hs.bg, color: hs.color || '#ffffff' }); }
  },
  writeRows(rows, at, header, w) {
    const bk = this.book, si = bk.si;
    rows.forEach((row, i) => row.forEach((v, j) => { const r = at.r + i, c = at.c + j; if (r < WX.ROWS && c < WX.COLS) bk.setInput(r, c, safeText(v)); }));
    if (header) { const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#217346'; bk.restyle([WX.rng(at.r, at.c, at.r, at.c + w - 1)], { b: true, bg: acc, color: '#ffffff' }); }
    // sensible column widths
    const ctx = this.g.ctx; ctx.font = '13px ' + this.g.T.font;
    for (let j = 0; j < w; j++) { let best = 60; rows.slice(0, 200).forEach(r => { const t = String(r[j] ?? ''); best = Math.max(best, Math.min(320, ctx.measureText(t).width + 22)); }); const cur = bk.sheet.colW[at.c + j]; if (!cur || cur < best) bk.setDim('colW', at.c + j, Math.round(best)); }
  },
  async refreshScrapes() {
    const bk = this.book; const jobs = []; bk.d.sheets.forEach((s, si) => (s.scrapes || []).forEach(x => jobs.push({ si, x })));
    if (!jobs.length) { WX.toast('No scraped data in this workbook yet. Use Data → From Web and tick "Remember source".', 'info'); return; }
    if (!this.guard()) return; WX.toast('Refreshing ' + jobs.length + ' source(s)…'); let ok = 0, bad = 0;
    for (const { si, x } of jobs) {
      try {
        const r = await WX.api('api/scrape.php', { url: x.url, mode: x.mode, selector: x.selector, fresh: true });
        const rows = r.tables ? (r.tables[Math.min(x.table || 0, r.tables.length - 1)].rows) : r.rows, w = Math.max(...rows.map(q => q.length));
        bk.tx('Refresh scrape', () => { const old = bk.si; bk.si = si; bk.clear([WX.rng(x.r, x.c, x.r + x.rows - 1, x.c + x.cols - 1)], 'contents'); this.writeRows(rows, { r: x.r, c: x.c }, false, w); this.scrapeExtras(x.mode, rows, { r: x.r, c: x.c }); bk.si = old; const meta = bk.d.sheets[si].scrapes.find(q => q === x); if (meta) { meta.rows = rows.length; meta.cols = w; meta.ts = Date.now(); } }); ok++;
      } catch (e) { bad++; WX.toast(e.message, 'err', 4500); }
    }
    this.g.geo(); this.g.draw(); WX.toast(ok + ' refreshed' + (bad ? ', ' + bad + ' failed' : ''), bad ? 'err' : 'ok');
  },

  /* =============== PIVOT =============== */
  pivotDialog() {
    const bk = this.book, S = this.g.sel, P = this.g.primary(); const ex = this.sheet.pivot; const srcSi = ex ? Math.max(0, bk.d.sheets.findIndex(s => s.name === ex.srcSheet)) : bk.si;
    const g0 = ex ? ex.src : WX.rangeStr((P.r1 !== P.r2 || P.c1 !== P.c2) ? P : bk.region(S.r, S.c)); const src = h('input', { class: 'inp', value: g0 });
    const cfg = ex ? JSON.parse(JSON.stringify(ex)) : { rows: [], cols: [], vals: [], totals: true }; const fieldsBox = h('div'), zones = h('div', { class: 'pv-fields' });
    const hdrs = () => { const g = WX.parseRange(src.value); if (!g) return []; const o = []; for (let c = g.c1; c <= g.c2; c++) o.push(String(bk.value(g.r1, c, srcSi) ?? '')); return o; };
    const draw = () => {
      fieldsBox.textContent = ''; zones.textContent = ''; const H = hdrs(); fieldsBox.append(h('div', { class: 'hint', text: 'Click a field to add it to Rows. Right-click for Columns, Shift+click for Values.' }));
      H.forEach(n => { if (!n) return; fieldsBox.append(h('span', { class: 'chip', text: n, onclick: e => { const k = e.shiftKey ? 'vals' : 'rows'; if (k === 'vals') cfg.vals.push({ field: n, agg: 'sum' }); else if (!cfg.rows.includes(n)) cfg.rows.push(n); draw(); }, oncontextmenu: e => { e.preventDefault(); if (!cfg.cols.includes(n)) cfg.cols.push(n); draw(); } })); });
      const zone = (title, key) => { const z = h('div', { class: 'pv-box' }, [h('h5', { text: title })]); cfg[key].forEach((f, i) => { const name = typeof f === 'string' ? f : f.field; const chip = h('span', { class: 'chip' }, [name, key === 'vals' ? opt(h('select', { class: 'rsel', style: { height: '20px', width: '78px', marginLeft: '4px' }, onchange: e => { f.agg = e.target.value; }, onclick: e => e.stopPropagation() }), [['sum', 'Sum'], ['count', 'Count'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max'], ['distinct', 'Distinct']], f.agg) : null, h('span', { html: I('close', 12), onclick: () => { cfg[key].splice(i, 1); draw(); } })]); z.append(chip); }); zones.append(z); };
      zone('Rows', 'rows'); zone('Columns', 'cols'); zone('Values', 'vals');
    };
    src.oninput = () => { draw(); };
    const tot = h('input', { type: 'checkbox', checked: cfg.totals !== false });
    WX.dialog({ title: ex ? 'Update PivotTable' : 'Create PivotTable', width: 640, body: h('div', {}, [fld('Source range (current sheet)', src), fieldsBox, zones, h('label', { class: 'chk', style: { marginTop: '10px' } }, [tot, 'Show grand totals'])]), buttons: [{ label: 'Cancel' }, { label: ex ? 'Update' : 'Create', primary: true, cb: () => {
      try {
        if (!WX.parseRange(src.value)) throw new Error('Invalid source range'); cfg.src = src.value; cfg.totals = tot.checked; cfg.srcSheet = bk.d.sheets[srcSi].name; cfg.vals = cfg.vals.map(v => typeof v === 'string' ? { field: v, agg: 'sum' } : v);
        const old = bk.si; bk.si = srcSi; let rows; try { rows = bk.pivotRows(cfg); } finally { bk.si = old; }
        bk.snap('PivotTable', () => { let target; if (ex && this.sheet.pivot) { target = bk.si; bk.clear([WX.rng(0, 0, 500, 60)], 'all'); } else { let nm = 'Pivot', n = 1; while (bk.d.sheets.some(s => s.name === nm)) nm = 'Pivot ' + (++n); bk.d.sheets.push(WX.blankSheet(nm)); bk.si = bk.d.sheets.length - 1; } this.writeRows(rows, { r: 0, c: 0 }, true, Math.max(...rows.map(r => r.length))); bk.restyle([WX.rng(0, 0, 0, rows[0].length - 1)], { b: true, bg: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), color: '#fff' }); if (cfg.totals) bk.restyle([WX.rng(rows.length - 1, 0, rows.length - 1, rows[0].length - 1)], { b: true, bt: 'thin|#000000' }); bk.restyle([WX.rng(1, 1, rows.length - 1, rows[0].length - 1)], { nf: 'number', dec: 2, ha: 'right' }); bk.sheet.pivot = cfg; });
        this.g.geo(); this.g.draw(); this.renderTabs(); this.syncUI(); WX.toast('PivotTable ' + (ex ? 'updated' : 'created') + ' on sheet "' + this.sheet.name + '"', 'ok');
      } catch (e) { WX.toast(e.message, 'err'); return false; }
    } }] });
    draw();
  },

  /* =============== CHARTS =============== */
  chartDialog(o, tab) {
    const bk = this.book; const range = h('input', { class: 'inp', value: o.range }), byRow = h('input', { type: 'checkbox', checked: !!o.byRow }), title = h('input', { class: 'inp', value: o.title === undefined ? '' : o.title, placeholder: 'Chart title (blank for default)' }), xt = h('input', { class: 'inp', value: o.xTitle || '', placeholder: 'Axis caption (optional)' });
    const typeGrid = h('div', { class: 'scrape-grid' }); let type = o.type; WX.CHART_TYPES.forEach(([t, n, ic]) => typeGrid.append(h('button', { class: 'mode-card' + (t === type ? ' on' : ''), html: I(ic, 22) + n, onclick: e => { type = t; WX.$$('.mode-card', typeGrid).forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); } })));
    const pal = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' } }); let palette = o.palette || 'excel'; Object.entries(WX.CHART_PALETTES).forEach(([k, cols]) => pal.append(h('button', { class: 'mode-card' + (k === palette ? ' on' : ''), style: { display: 'flex', gap: '3px', justifyContent: 'center', padding: '10px' }, 'data-tip': k, onclick: e => { palette = k; WX.$$('.mode-card', pal).forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); } }, cols.slice(0, 5).map(c => h('i', { style: { width: '14px', height: '24px', background: c, borderRadius: '4px', display: 'block' } })))));
    const ck = (v, l) => h('label', { class: 'chk' }, [v, l]); const legend = h('input', { type: 'checkbox', checked: o.legend !== false }), labels = h('input', { type: 'checkbox', checked: !!o.labels }), smooth = h('input', { type: 'checkbox', checked: !!o.smooth }), stacked = h('input', { type: 'checkbox', checked: !!o.stacked }), flat = h('input', { type: 'checkbox', checked: !!o.flat });
    const panes = { data: h('div', {}, [fld('Data range (include headers)', range), ck(byRow, 'Series in rows')]), type: typeGrid, style: h('div', {}, [fld('Colour palette', pal), ck(legend, 'Legend'), ck(labels, 'Data labels'), ck(smooth, 'Smooth lines'), ck(stacked, 'Stacked'), ck(flat, 'Flat bars (no gradient)')]), title: h('div', {}, [fld('Title', title), fld('Axis caption', xt)]) };
    const bar = h('div', { class: 'tabs' }), body = h('div'); const show = n => { body.textContent = ''; body.append(panes[n]); WX.$$('button', bar).forEach(b => b.classList.toggle('on', b.dataset.t === n)); }; [['data', 'Data'], ['type', 'Type'], ['style', 'Style'], ['title', 'Titles']].forEach(([k, l]) => bar.append(h('button', { text: l, 'data-t': k, onclick: () => show(k) }))); show(tab || 'data');
    WX.dialog({ title: 'Chart settings', width: 480, body: h('div', {}, [bar, body]), buttons: [{ label: 'Cancel' }, { label: 'Apply', primary: true, cb: () => { if (!WX.parseRange(range.value)) { WX.toast('Invalid data range', 'err'); return false; } Object.assign(o, { range: range.value, byRow: byRow.checked, type, palette, legend: legend.checked, labels: labels.checked, smooth: smooth.checked, stacked: stacked.checked, flat: flat.checked, xTitle: xt.value || undefined, title: title.value === '' ? undefined : title.value }); this.objChanged(); } }] });
  },
  chartPaletteDialog() { const pal = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '8px' } }); Object.entries(WX.CHART_PALETTES).forEach(([k, cols]) => pal.append(h('button', { class: 'mode-card', style: { display: 'flex', gap: '3px', justifyContent: 'center', padding: '10px' }, 'data-tip': k, onclick: () => { this.chartPal = k; this.sheet.charts.forEach(c => c.palette = k); this.objChanged(); WX.toast('Palette "' + k + '" applied to charts on this sheet', 'ok'); } }, cols.slice(0, 5).map(c => h('i', { style: { width: '14px', height: '24px', background: c, borderRadius: '4px', display: 'block' } }))))); WX.dialog({ title: 'Chart colour palettes', width: 440, body: pal, buttons: [{ label: 'Close', primary: true }] }); },

  /* =============== SHARE / VERSIONS / ACTIVITY / PROPS =============== */
  async shareDialog() {
    if (!this.id) return; const body = h('div'); let d; const load = async () => {
      body.textContent = 'Loading…';
      try {
        const r = await WX.api('api/book.php?action=share_list', { id: this.id, token: this.token }); body.textContent = '';
        const owner = r.role === 'owner';
        if (owner) { const em = h('input', { class: 'inp', placeholder: 'Add people by e-mail (they need a WebXcel account)' }), rl = opt(h('select', { class: 'inp', style: { width: '110px' } }), [['editor', 'Editor'], ['viewer', 'Viewer']], 'editor'); body.append(h('div', { class: 'row' }, [em, rl, h('button', { class: 'btn primary', text: 'Invite', onclick: async () => { try { await WX.api('api/book.php?action=share_add', { id: this.id, email: em.value, role: rl.value }); WX.toast('Shared', 'ok'); load(); } catch (e) { WX.toast(e.message, 'err'); } } })])); }
        body.append(h('h4', { text: 'People with access', style: { margin: '18px 0 6px' } }));
        const person = (n, e, role, rm) => h('div', { class: 'row', style: { padding: '8px 0', borderBottom: '1px solid var(--border)' } }, [h('span', { class: 'avatar', style: { background: WX.colorFor(n) }, text: WX.initials(n) }), h('div', { class: 'grow' }, [h('b', { text: n }), h('div', { class: 'hint', text: e })]), h('span', { class: 'pill', text: role }), rm]);
        body.append(person(r.owner.name, r.owner.email, 'Owner')); r.people.forEach(p => body.append(person(p.name, p.email, p.role, owner ? h('button', { class: 'icon-btn', html: I('close', 15), onclick: async () => { await WX.api('api/book.php?action=share_remove', { id: this.id, user: p.id }); load(); } }) : null)));
        if (owner) { const link = r.owner.link_token && r.owner.link_role; const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'editor.php?t=' + r.owner.link_token; body.append(h('h4', { text: 'Link access', style: { margin: '20px 0 6px' } }), h('label', { class: 'chk' }, [h('input', { type: 'checkbox', checked: !!link, onchange: async e => { await WX.api('api/book.php?action=link', { id: this.id, enable: e.target.checked }); load(); } }), 'Anyone with the link can view (read-only)'])); if (link) body.append(h('div', { class: 'row', style: { marginTop: '8px' } }, [h('input', { class: 'inp', readonly: '', value: url, onfocus: e => e.target.select() }), h('button', { class: 'btn', html: I('copy', 15) + ' Copy', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(url); WX.toast('Link copied', 'ok'); } })])); }
      } catch (e) { body.textContent = e.message; }
    };
    await this.saveNow(); d = WX.dialog({ title: 'Share "' + this.title + '"', width: 540, body, buttons: [{ label: 'Done', primary: true }] }); load();
  },
  async versionsDialog() {
    const body = h('div', {}, ['Loading…']); WX.dialog({ title: 'Version history', width: 520, body, buttons: [{ label: 'Save current as named version', cb: () => { this.cmd('savever'); } }, { label: 'Close', primary: true }] });
    try {
      const r = await WX.api('api/book.php?action=versions', { id: this.id, token: this.token }); body.textContent = ''; if (!r.versions.length) body.append(h('p', { class: 'hint', text: 'No versions yet. A snapshot is stored automatically every 10 saves, or save a named version from the File menu.' }));
      r.versions.forEach(v => body.append(h('div', { class: 'row', style: { padding: '10px 0', borderBottom: '1px solid var(--border)' } }, [h('span', { html: I('history', 18), style: { color: 'var(--accent)' } }), h('div', { class: 'grow' }, [h('b', { text: v.label || 'Auto snapshot (revision ' + v.rev + ')' }), h('div', { class: 'hint', text: (v.name || 'Unknown') + ' · ' + WX.timeAgo(v.created_at) })]), this.role !== 'viewer' ? h('button', { class: 'btn sm', text: 'Restore', onclick: async () => { if (!await WX.confirm('Restore this version? Your current content will be replaced (a snapshot is kept so you can come back).', 'Restore version')) return; await this.saveNow(false, 'Before restore'); const d = await WX.api('api/book.php?action=version_get', { id: this.id, token: this.token, version: v.id }); this.replaceData(d.data); this.markDirty(); WX.toast('Version restored', 'ok'); document.querySelectorAll('.modal-back').forEach(x => x.remove()); } }) : null])));
    } catch (e) { body.textContent = e.message; }
  },
  async activityDialog() {
    const body = h('div', { class: 'timeline' }, ['Loading…']); this.openPanel('Activity', body);
    try { const r = await WX.api('api/book.php?action=activity', { id: this.id, token: this.token }); body.textContent = ''; if (!r.items.length) body.append(h('p', { class: 'hint', text: 'No activity yet.' })); r.items.forEach(a => body.append(h('div', { class: 'tl' }, [h('span', { class: 'avatar', style: { background: WX.colorFor(a.name || '?') }, text: WX.initials(a.name || '?') }), h('div', {}, [h('b', { text: a.name || 'Someone' }), ' ' + ({ create: 'created this spreadsheet', share: 'shared with', version: 'saved version' }[a.action] || a.action) + ' ', h('i', { text: a.detail || '' }), h('div', { class: 'hint', text: WX.timeAgo(a.created_at) })])]))); } catch (e) { body.textContent = e.message; }
  },
  propsDialog() { const s = this.book.stats(); const kv = h('dl', { class: 'kv' }); [['Title', this.title], ['Sheets', s.sheets], ['Cells with data', s.cells.toLocaleString()], ['Formulas', s.formulas.toLocaleString()], ['Charts', s.charts], ['Notes', s.notes], ['Defined names', s.names], ['Distinct styles', s.styles], ['Size on server', WX.bytes(s.bytes) + ' of 8 MB'], ['Revision', this.rev], ['Your role', this.role], ['Functions available', XL.FUNC_NAMES.length]].forEach(([k, v]) => kv.append(h('dt', { text: k }), h('dd', { text: String(v) }))); WX.dialog({ title: 'Workbook properties', width: 460, body: kv, buttons: [{ label: 'Close', primary: true }] }); },

  /* =============== PRINT / EXPORT / IMPORT =============== */
  pageHTML(si, pg) {
    const bk = this.book, s = bk.d.sheets[si], P = pg || s.page; let g = P.area ? WX.parseRange(P.area) : bk.usedRange(si); if (!g) return [];
    g = { r1: 0, c1: 0, r2: g.r2, c2: g.c2 }; if (P.area) g = WX.parseRange(P.area);
    const sizes = { A4: [794, 1123], A3: [1123, 1587], Letter: [816, 1056], Legal: [816, 1344] }, mg = { narrow: 28, normal: 56, wide: 90 }[P.margin || 'normal'] || 56;
    let [W, H] = sizes[P.size] || sizes.A4; if (P.orient === 'landscape') [W, H] = [H, W]; const k = (P.scale || 100) / 100, availW = (W - mg * 2) / k, availH = (H - mg * 2 - 30) / k;
    const colsPages = [], rowPages = []; let acc = 0, start = g.c1; for (let c = g.c1; c <= g.c2; c++) { const w = bk.colWidth(c, si); if (acc + w > availW && c > start) { colsPages.push([start, c - 1]); start = c; acc = 0; } acc += w; } colsPages.push([start, g.c2]);
    acc = 0; start = g.r1; for (let r = g.r1; r <= g.r2; r++) { const hh = bk.rowHeight(r, si) || 0; if (acc + hh > availH && r > start) { rowPages.push([start, r - 1]); start = r; acc = 0; } acc += hh; } rowPages.push([start, g.r2]);
    const pages = []; const cellCSS = (r, c) => { const x = bk.cell(r, c, si), st = bk.style(x && x.s), v = bk.value(r, c, si); let css = ''; if (st.b) css += 'font-weight:700;'; if (st.i) css += 'font-style:italic;'; if (st.u) css += 'text-decoration:underline;'; if (st.color) css += 'color:' + st.color + ';'; if (st.bg) css += 'background:' + st.bg + ';'; if (st.fs) css += 'font-size:' + st.fs * 1.18 + 'px;'; if (st.ff) css += 'font-family:' + st.ff + ';'; css += 'text-align:' + (st.ha || (typeof v === 'number' ? 'right' : 'left')) + ';'; ['bt', 'bb', 'bl', 'br'].forEach(sd => { if (st[sd]) { const [kd, col] = st[sd].split('|'); css += 'border-' + { bt: 'top', bb: 'bottom', bl: 'left', br: 'right' }[sd] + ':' + (kd === 'thick' ? 3 : kd === 'medium' ? 2 : 1) + 'px ' + (kd === 'double' ? 'double' : kd === 'dashed' ? 'dashed' : kd === 'dotted' ? 'dotted' : 'solid') + ' ' + (col || '#000') + ';'; } }); if (P.grid) css += 'outline:1px solid #ddd;'; return css; };
    rowPages.forEach(([r1, r2]) => colsPages.forEach(([c1, c2]) => { let t = '<table style="border-collapse:collapse;table-layout:fixed;transform-origin:top left"><colgroup>' + Array.from({ length: c2 - c1 + 1 }, (_, i) => '<col style="width:' + bk.colWidth(c1 + i, si) + 'px">').join('') + '</colgroup>'; for (let r = r1; r <= r2; r++) { const hh = bk.rowHeight(r, si); if (!hh) continue; t += '<tr style="height:' + hh + 'px">'; for (let c = c1; c <= c2; c++) { if (!bk.colWidth(c, si)) continue; const m = bk.mergeAt(r, c, si); if (m && (m.r1 !== r || m.c1 !== c) && !(r === r1 && c === c1)) continue; let attr = ''; if (m) attr = ' colspan="' + (Math.min(m.c2, c2) - Math.max(m.c1, c1) + 1) + '" rowspan="' + (Math.min(m.r2, r2) - Math.max(m.r1, r1) + 1) + '"'; const txt = bk.display(r, c, si); t += '<td' + attr + ' style="' + cellCSS(m ? m.r1 : r, m ? m.c1 : c) + 'overflow:hidden;white-space:nowrap;padding:0 4px;font-size:13px">' + (txt.charCodeAt(0) === 1 ? '' : WX.esc(txt)) + '</td>'; } t += '</tr>'; } pages.push({ html: t + '</table>', W, H, mg, k }); }));
    return pages;
  },
  printDialog(pdf) {
    const bk = this.book; const body = h('div'), prev = h('div', { style: { background: 'var(--surface3)', padding: '14px', borderRadius: '12px', maxHeight: '52vh', overflow: 'auto' } }); const pg = Object.assign({}, this.sheet.page);
    const mk = (k, l, list) => fld(l, opt(h('select', { class: 'inp', onchange: e => { pg[k] = k === 'scale' ? +e.target.value : e.target.value; render(); } }), list, pg[k]));
    const grid = h('input', { type: 'checkbox', checked: !!pg.grid, onchange: e => { pg.grid = e.target.checked; render(); } });
    const render = () => { prev.textContent = ''; const pages = this.pageHTML(bk.si, pg); if (!pages.length) { prev.append(h('p', { class: 'hint', text: 'Nothing to print on this sheet.' })); return; } this._pages = pages; pages.slice(0, 12).forEach((p, i) => { const sc = Math.min(1, 560 / p.W); prev.append(h('div', { style: { width: p.W * sc + 'px', height: p.H * sc + 'px', background: '#fff', margin: '0 auto 14px', boxShadow: 'var(--shadow)', overflow: 'hidden', position: 'relative', color: '#000' } }, [h('div', { style: { transform: 'scale(' + sc * p.k + ')', transformOrigin: 'top left', position: 'absolute', left: p.mg * sc + 'px', top: p.mg * sc + 'px', color: '#000' }, html: p.html }), h('div', { style: { position: 'absolute', bottom: 8 * sc + 'px', width: '100%', textAlign: 'center', fontSize: '10px', color: '#888' }, text: 'Page ' + (i + 1) + ' of ' + pages.length })])); }); if (pages.length > 12) prev.append(h('p', { class: 'hint', text: '… and ' + (pages.length - 12) + ' more pages' })); };
    body.append(h('div', { class: 'row' }, [mk('orient', 'Orientation', [['portrait', 'Portrait'], ['landscape', 'Landscape']]), mk('size', 'Paper', ['A4', 'A3', 'Letter', 'Legal']), mk('scale', 'Scale', [50, 75, 90, 100, 125, 150].map(x => [x, x + '%'])), mk('margin', 'Margins', [['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']])]), h('label', { class: 'chk', style: { marginBottom: '10px' } }, [grid, 'Print gridlines']), prev);
    WX.dialog({ title: pdf ? 'Export to PDF' : 'Print preview', width: 780, body, buttons: [{ label: 'Close' }, { label: pdf ? 'Save as PDF…' : 'Print', primary: true, cb: () => { this.doPrint(pg); } }] }); render();
    if (pdf) WX.toast('In the print window choose "Save as PDF" as the destination', 'info', 5000);
  },
  doPrint(pg) {
    const pages = this._pages || this.pageHTML(this.book.si, pg); let area = WX.$('.printarea'); if (!area) { area = h('div', { class: 'printarea' }); document.body.append(area); } const st = WX.$('#pgstyle') || h('style', { id: 'pgstyle' }); document.head.append(st);
    const p0 = pages[0] || { W: 794, H: 1123 }; st.textContent = '@page{size:' + (pg.size === 'Letter' ? 'letter' : pg.size === 'Legal' ? 'legal' : pg.size || 'A4') + ' ' + (pg.orient || 'portrait') + ';margin:0}@media print{.printarea .pg{page-break-after:always;color:#000;background:#fff}}';
    area.innerHTML = pages.map(p => '<div class="pg" style="width:' + p.W + 'px;height:' + p.H + 'px;padding:' + p.mg + 'px;box-sizing:border-box;overflow:hidden;position:relative"><div style="transform:scale(' + p.k + ');transform-origin:top left">' + p.html + '</div></div>').join('');
    setTimeout(() => { window.print(); }, 150);
  },
  usedGrid() { const u = this.book.usedRange(); return u ? WX.rng(0, 0, u.r2, u.c2) : null; },
  fileName(ext) { return (this.title || 'spreadsheet').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + (ext ? '.' + ext : ''); },
  exportCSV() { const g = this.usedGrid(); if (!g) return WX.toast('Nothing to export', 'info'); const rows = []; for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) { let t = this.book.display(r, c); if (/^[=+\-@]/.test(t) && isNaN(t.replace(/[,$%]/g, ''))) t = "'" + t; row.push(/[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); } rows.push(row.join(',')); } WX.download(this.fileName('csv'), '﻿' + rows.join('\r\n'), 'text/csv;charset=utf-8'); WX.toast('CSV exported', 'ok'); },
  exportJSON() { const g = this.usedGrid(); if (!g) return; const bk = this.book, keys = []; for (let c = g.c1; c <= g.c2; c++) keys.push(String(bk.value(0, c) ?? 'column_' + XL.colName(c)) || 'column_' + XL.colName(c)); const out = []; for (let r = 1; r <= g.r2; r++) { const o = {}; keys.forEach((k, i) => { const v = bk.value(r, g.c1 + i); o[k] = XL.isErr(v) ? v.e : v; }); out.push(o); } WX.download(this.fileName('json'), JSON.stringify(out, null, 2), 'application/json'); WX.toast('JSON exported', 'ok'); },
  exportHTML() { const pages = this.pageHTML(this.book.si, Object.assign({}, this.sheet.page, { scale: 100, size: 'A3', orient: 'landscape' })); const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); const g = this.usedGrid(); if (!g) return; let t = '<table>'; for (let r = 0; r <= g.r2; r++) { t += '<tr>'; for (let c = 0; c <= g.c2; c++) { const x = this.book.cell(r, c), st = this.book.style(x && x.s); t += (r === 0 ? '<th' : '<td') + (st.bg ? ' style="background:' + st.bg + ';color:' + (st.color || 'inherit') + '"' : '') + '>' + WX.esc(this.book.display(r, c)) + (r === 0 ? '</th>' : '</td>'); } t += '</tr>'; } WX.download(this.fileName('html'), '<!doctype html><meta charset="utf-8"><title>' + WX.esc(this.title) + '</title><style>body{font:14px Inter,system-ui,sans-serif;margin:32px;background:#f6f8f7}table{border-collapse:collapse;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.08);border-radius:10px;overflow:hidden}th{background:' + acc + ';color:#fff;text-align:left}td,th{padding:8px 14px;border-bottom:1px solid #e6ebe8}tr:hover td{background:#f1f7f3}</style><h1>' + WX.esc(this.title) + '</h1>' + t + '</table>', 'text/html'); WX.toast('HTML exported', 'ok'); },
  exportMD() { const g = this.usedGrid(); if (!g) return; const rows = []; for (let r = 0; r <= g.r2; r++) { const row = []; for (let c = 0; c <= g.c2; c++) row.push(this.book.display(r, c).replace(/\|/g, '\\|').replace(/\n/g, ' ')); rows.push('| ' + row.join(' | ') + ' |'); if (r === 0) rows.push('|' + row.map(() => ' --- ').join('|') + '|'); } WX.download(this.fileName('md'), rows.join('\n') + '\n', 'text/markdown'); WX.toast('Markdown exported', 'ok'); },
  async exportXLSX() {
    try { await WX.loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); } catch (e) { WX.toast(e.message, 'err'); return; }
    const wb = XLSX.utils.book_new(), bk = this.book;
    bk.d.sheets.forEach((s, si) => { const ws = {}; let mr = 0, mc = 0; for (const k in s.cells) { const x = s.cells[k]; if (x.v === undefined || x.v === '') continue; const [r, c] = WX.unkey(k); const v = bk.value(r, c, si); const cell = {}; if (typeof x.v === 'string' && x.v[0] === '=') cell.f = x.v.slice(1); if (typeof v === 'number') { cell.t = 'n'; cell.v = v; const nf = bk.style(x.s).nf; if (nf === 'date') cell.z = 'yyyy-mm-dd'; else if (nf === 'percent') cell.z = '0.00%'; else if (nf === 'currency') cell.z = '"$"#,##0.00'; } else if (typeof v === 'boolean') { cell.t = 'b'; cell.v = v; } else if (XL.isErr(v)) { cell.t = 'e'; cell.v = 0x07; } else { cell.t = 's'; cell.v = v == null ? '' : String(v); } ws[XLSX.utils.encode_cell({ r, c })] = cell; mr = Math.max(mr, r); mc = Math.max(mc, c); } ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: mr, c: mc } }); ws['!cols'] = Array.from({ length: mc + 1 }, (_, c) => ({ wpx: bk.colWidth(c, si) })); ws['!merges'] = s.merges.map(m => ({ s: { r: m.r1, c: m.c1 }, e: { r: m.r2, c: m.c2 } })); XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31)); });
    XLSX.writeFile(wb, this.fileName('xlsx')); WX.toast('Excel file exported', 'ok');
  },
  importDialog() {
    if (!this.guard()) return; const inp = h('input', { type: 'file', accept: '.csv,.tsv,.txt,.xlsx,.xls,.json', class: 'inp', style: { height: 'auto', padding: '14px' } }); const tgt = opt(h('select', { class: 'inp' }), [['new', 'New sheet'], ['cursor', 'At selected cell']], 'new');
    WX.dialog({ title: 'Import file', width: 440, body: h('div', {}, [h('p', { class: 'hint', text: 'CSV, TSV, JSON (array of objects) or Excel (.xlsx / .xls – needs internet for the converter).' }), fld('File', inp), fld('Import to', tgt)]), buttons: [{ label: 'Cancel' }, { label: 'Import', primary: true, cb: async () => { const f = inp.files[0]; if (!f) { WX.toast('Choose a file first', 'err'); return false; } try { await this.importFile(f, tgt.value === 'new'); } catch (e) { WX.toast(e.message, 'err'); return false; } } }] });
  },
  async importFile(f, asNew) {
    const bk = this.book, ext = f.name.split('.').pop().toLowerCase();
    if (f.size > 8e6) throw new Error('File is larger than 8 MB');
    const addSheet = (nm, rows) => { bk.snap('Import', () => { let name = nm.slice(0, 31) || 'Imported', n = 1; const base = name; while (bk.d.sheets.some(s => s.name.toLowerCase() === name.toLowerCase())) name = base.slice(0, 27) + ' ' + (++n); if (asNew || bk.sheet.name === undefined) { bk.d.sheets.push(WX.blankSheet(name)); bk.si = bk.d.sheets.length - 1; this.writeRows(rows, { r: 0, c: 0 }, true, Math.max(...rows.map(r => r.length))); } else this.writeRows(rows, { r: this.g.sel.r, c: this.g.sel.c }, false, Math.max(...rows.map(r => r.length))); }); };
    if (['xlsx', 'xls'].includes(ext)) {
      await WX.loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); const wbk = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false });
      bk.snap('Import workbook', () => { wbk.SheetNames.forEach((n, i) => { const ws = wbk.Sheets[n]; if (!ws['!ref']) return; let name = n.slice(0, 31), k = 1; while (bk.d.sheets.some(s => s.name.toLowerCase() === name.toLowerCase())) name = n.slice(0, 27) + ' ' + (++k); const sh = WX.blankSheet(name); bk.d.sheets.push(sh); bk.si = bk.d.sheets.length - 1; const rg = XLSX.utils.decode_range(ws['!ref']); for (let r = rg.s.r; r <= Math.min(rg.e.r, 9999); r++) for (let c = rg.s.c; c <= Math.min(rg.e.c, 400); c++) { const x = ws[XLSX.utils.encode_cell({ r, c })]; if (!x) continue; if (x.f) bk.setInput(r, c, '=' + x.f); else if (x.t === 'n') { bk.setInput(r, c, String(x.v)); if (x.z && /[ymd]/i.test(x.z) && typeof x.v === 'number') bk.restyle([WX.rng(r, c, r, c)], { nf: 'date' }); } else if (x.t === 'b') bk.setInput(r, c, x.v ? 'TRUE' : 'FALSE'); else bk.setInput(r, c, safeText(x.v)); } (ws['!merges'] || []).forEach(m => sh.merges.push({ r1: m.s.r, c1: m.s.c, r2: m.e.r, c2: m.e.c })); (ws['!cols'] || []).forEach((cw, c) => { if (cw && cw.wpx) sh.colW[c] = cw.wpx; }); }); });
    } else if (ext === 'json') { const j = JSON.parse(await f.text()); const arr = Array.isArray(j) ? j : (Object.values(j).find(Array.isArray) || [j]); const keys = [...new Set(arr.flatMap(o => Object.keys(o || {})))]; addSheet(f.name.replace(/\.\w+$/, ''), [keys, ...arr.map(o => keys.map(k => { const v = o[k]; return v && typeof v === 'object' ? JSON.stringify(v) : v ?? ''; }))]); }
    else { const rows = ext === 'tsv' ? WX.parseTSV(await f.text(), '\t') : WX.parseCSV(await f.text()); if (rows.length * (rows[0] || []).length > 600000) throw new Error('That file is too large for the editor'); addSheet(f.name.replace(/\.\w+$/, ''), rows); }
    this.g.geo(); this.g.draw(); this.renderTabs(); this.syncUI(); WX.toast('Imported ' + f.name, 'ok');
  },
});
})();
