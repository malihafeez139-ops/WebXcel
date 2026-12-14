/* WebXcel dashboard */
(function () {
'use strict';
const WX = window.WX, h = WX.h, I = WX.icon;
WX.dashboard = function (user) {
  const app = WX.$('#app'); let filter = 'my', q = '', view = 'cards', books = [], info = { storage: 0, count: 0 };
  try { view = localStorage.getItem('wx_view') || 'cards'; } catch (e) { }
  const main = h('div', { class: 'dash-main' }), side = h('nav', { class: 'dash-side', 'aria-label': 'Folders' });
  const NAV = [['my', 'My spreadsheets', 'folder'], ['recent', 'Recent', 'history'], ['starred', 'Starred', 'bookmark'], ['shared', 'Shared with me', 'users'], ['trash', 'Trash', 'trash']];
  const search = h('input', { placeholder: 'Search spreadsheets…', 'aria-label': 'Search', oninput: e => { q = e.target.value.toLowerCase(); render(); } });
  const top = h('header', { class: 'dash-top' }, [
    h('div', { class: 'logo' }, [h('span', { class: 'logo-mark', style: { color: '#fff' }, html: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>' }), 'WebXcel']),
    h('div', { class: 'search' }, [h('span', { class: 'ic', html: I('search', 18) }), search]),
    h('button', { class: 'icon-btn', 'data-tip': 'Light / dark', html: I('moon', 18), onclick: () => WX.setPref('mode', document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark') }),
    (+user.is_admin ? h('a', { class: 'plan-chip pro', href: 'admin.php', html: I('users', 13) + 'Admin' }) : +user.premium ? h('span', { class: 'plan-chip pro', html: I('award', 13) + 'Premium' }) : h('button', { class: 'plan-chip free', html: I('award', 13) + 'Upgrade', onclick: () => user.guest ? location.href = 'login.php' : WX.upgrade(user) })), h('button', { class: 'avatar ripple', style: { background: WX.colorFor(user.name), width: '36px', height: '36px' }, text: WX.initials(user.name), onclick: e => WX.menu(e.currentTarget, [{ title: user.name + (user.guest ? ' (guest)' : '') }, { label: 'Sign out', icon: 'logout', action: async () => { await WX.api('api/auth.php?action=logout'); location.href = 'login.php'; } }]) }),
  ]);
  app.append(top, side, main);

  async function create(tpl) {
    try {
      const T = WX.TEMPLATES[tpl]; const data = T.build();
      const r = await WX.api('api/book.php?action=create', { title: tpl === 'blank' ? 'Untitled spreadsheet' : T.name, data });
      location.href = 'editor.php?id=' + r.id;
    } catch (e) { WX.toast(e.message, 'err'); }
  }
  async function importFile(f) {
    try {
      const ext = f.name.split('.').pop().toLowerCase(); let rows;
      if (ext === 'xlsx' || ext === 'xls') { await WX.loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }); }
      else if (ext === 'json') { const j = JSON.parse(await f.text()); const a = Array.isArray(j) ? j : [j]; const k = [...new Set(a.flatMap(o => Object.keys(o)))]; rows = [k, ...a.map(o => k.map(x => o[x] == null ? '' : typeof o[x] === 'object' ? JSON.stringify(o[x]) : o[x]))]; }
      else rows = parseCSV(await f.text(), ext === 'tsv' ? '\t' : ',');
      const bk = new WX.Book({}); rows.slice(0, 5000).forEach((row, r) => row.slice(0, 200).forEach((v, c) => { if (v !== '' && v != null) { v = String(v); bk.setInput(r, c, /^[=@]/.test(v) ? "'" + v : v); } }));
      const r = await WX.api('api/book.php?action=create', { title: f.name.replace(/\.\w+$/, ''), data: JSON.parse(JSON.stringify(bk.d)) });
      location.href = 'editor.php?id=' + r.id;
    } catch (e) { WX.toast(e.message, 'err'); }
  }
  function parseCSV(t, d) { const rows = []; let row = [], cur = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === d) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; } if (cur !== '' || row.length) { row.push(cur); rows.push(row); } return rows; }
  const imp = WX.$('#imp'); imp.onchange = () => { if (imp.files[0]) importFile(imp.files[0]); imp.value = ''; };
  ['dragover', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' && e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0]); }));

  const act = async (a, b, extra) => { try { await WX.api('api/book.php?action=' + a, Object.assign({ id: b.id }, extra || {})); return true; } catch (e) { WX.toast(e.message, 'err'); return false; } };
  function menu(e, b) {
    e.stopPropagation(); const items = filter === 'trash' ? [{ label: 'Restore', icon: 'refresh', action: async () => { if (await act('restore', b)) { WX.toast('Restored', 'ok'); load(); } } }, { label: 'Delete forever', icon: 'trash', action: async () => { if (await WX.confirm('Delete "' + b.title + '" permanently? This cannot be undone.', 'Delete forever') && await act('delete', b)) load(); } }]
      : [{ label: 'Open', icon: 'file', action: () => location.href = 'editor.php?id=' + b.id }, { label: 'Open in new tab', icon: 'share', action: () => window.open('editor.php?id=' + b.id) },
        b.mine ? { label: 'Rename', icon: 'style', action: async () => { const t = await WX.prompt('Rename spreadsheet', 'Name', b.title); if (t && await act('rename', b, { title: t })) load(); } } : null,
        { label: 'Make a copy', icon: 'copy', action: async () => { if (await act('duplicate', b)) { WX.toast('Copy created', 'ok'); load(); } } },
        b.mine ? { label: b.starred ? 'Remove star' : 'Add star', icon: 'bookmark', action: async () => { if (await act('star', b)) load(); } } : null,
        b.mine ? { sep: 1 } : null, b.mine ? { label: 'Move to trash', icon: 'trash', action: async () => { if (await act('trash', b)) { WX.toast('Moved to trash', 'info'); load(); } } } : null].filter(Boolean);
    WX.menu(e.currentTarget, items);
  }
  function previewTable(rows) { const t = h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '9px', tableLayout: 'fixed' } }); (rows || []).slice(0, 6).forEach((r, i) => t.append(h('tr', {}, r.slice(0, 6).map(c => h('td', { style: { border: '1px solid var(--border)', padding: '1px 3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', background: i === 0 ? 'var(--accent-l)' : 'transparent', fontWeight: i === 0 ? 700 : 400, color: 'var(--text)' }, text: c == null ? '' : String(c) }))))); return t; }
  function card(b) {
    const el = h('div', { class: 'card', tabindex: 0, role: 'link', 'aria-label': b.title, onclick: () => { if (filter !== 'trash') location.href = 'editor.php?id=' + b.id; }, onkeydown: e => { if (e.key === 'Enter') el.click(); } }, [
      h('div', { class: 'prev' }, [previewTable(b.preview)]),
      b.starred == 1 ? h('span', { class: 'star', html: I('bookmark', 16) }) : null,
      h('button', { class: 'icon-btn more', 'aria-label': 'More', html: I('more', 18), onclick: e => menu(e, b) }),
      h('div', { class: 'info' }, [h('span', { class: 'ficon', html: I('grid2', 17) }), h('div', { style: { minWidth: 0 } }, [h('div', { class: 't', text: b.title }), h('div', { class: 'm', text: (b.mine ? '' : 'by ' + b.owner_name + ' · ') + 'Edited ' + WX.timeAgo(b.updated_at) + (+b.shares ? ' · shared' : '') })])]),
    ]); return el;
  }
  function render() {
    main.textContent = '';
    if (filter === 'my' && !q) {
      main.append(h('h2', {}, ['Start a new spreadsheet', h('button', { class: 'btn sm', html: I('download', 15) + ' Import file', onclick: () => imp.click() })]));
      const tp = h('div', { class: 'tpls' }); Object.entries(WX.TEMPLATES).forEach(([k, t]) => tp.append(h('button', { class: 'tpl', onclick: () => create(k) }, [h('div', { class: 'thumb' }, [k === 'blank' ? h('span', { class: 'plus', text: '+' }) : h('span', { style: { color: 'var(--accent)' }, html: I(t.icon, 34) })]), h('div', { class: 'lbl', text: t.name }), h('div', { class: 'sub', text: t.desc })])));
      main.append(tp);
    }
    const list = books.filter(b => !q || b.title.toLowerCase().includes(q));
    const nm = NAV.find(n => n[0] === filter)[1];
    main.append(h('h2', {}, [nm + (q ? ' – “' + q + '”' : ''), h('div', { class: 'seg' }, [['cards', 'grid2'], ['list', 'list']].map(([v, ic]) => h('button', { class: view === v ? 'on' : '', 'aria-label': v + ' view', html: I(ic, 16), onclick: () => { view = v; try { localStorage.setItem('wx_view', v); } catch (e) { } render(); } })))]));
    if (!list.length) { main.append(h('div', { class: 'empty' }, [h('div', { html: I(filter === 'trash' ? 'trash' : 'folder', 56), style: { color: 'var(--accent)', opacity: .5 } }), h('h3', { text: q ? 'No matches' : filter === 'trash' ? 'Trash is empty' : 'Nothing here yet' }), h('p', { text: q ? 'Try a different search.' : 'Pick a template above to get started.' })])); return; }
    main.append(h('div', { class: 'cards' + (view === 'list' ? ' list' : '') }, list.map(card)));
  }
  function skeleton() { main.textContent = ''; main.append(h('div', { class: 'cards' }, Array.from({ length: 8 }, () => h('div', { class: 'card skel', style: { height: '190px' } })))); }
  const prem = !!+user.premium, TIPS = ['Press Ctrl+K inside a spreadsheet to search every command.', 'Type =SPARKLINE(B2:E2) to draw a mini chart inside a cell.', 'Drag a CSV or Excel file onto this page to import it instantly.', 'Use Data → From Web to scrape a table from any public website.', 'Ctrl+Shift+S saves a copy of your spreadsheet under a new name.', 'Right-click a column header to hide, resize or filter it.', 'Double-click the border between column headers to auto-fit.'];
  let tip = Math.floor(Math.random() * TIPS.length);
  const grp = t => h('div', { class: 'ns-title', text: t });
  const link = (ic, label, fn, badge) => h('button', { class: 'nav', onclick: fn, html: I(ic, 18) + '<span>' + label + '</span>' + (badge || '') });
  const lock = prem ? '' : '<i class="pro-dot">' + I('lock', 11) + '</i>';
  const shortcuts = () => { const rows = [['Ctrl + K', 'Command palette'], ['Ctrl + S', 'Save'], ['Ctrl + Shift + S', 'Save as…'], ['Ctrl + Z / Y', 'Undo / redo'], ['Ctrl + C / X / V', 'Copy / cut / paste'], ['Ctrl + F / H', 'Find / replace'], ['Ctrl + B / I / U', 'Bold / italic / underline'], ['F2', 'Edit cell'], ['Ctrl + ;', 'Insert today\'s date'], ['Alt + =', 'AutoSum']]; const t = h('table', { class: 'tbl' }); rows.forEach(r => t.append(h('tr', {}, [h('td', {}, [h('kbd', { text: r[0] })]), h('td', { text: r[1] })]))); WX.dialog({ title: 'Keyboard shortcuts', width: 460, body: t, buttons: [{ label: 'Close', primary: true }] }); };
  const openWith = async (act) => { if (!prem) { WX.upgrade(user, act === 'scrape' ? 'Web scraper wizard' : 'Premium feature'); return; } try { const r = await WX.api('api/book.php?action=create', { title: 'Untitled spreadsheet', data: null }); location.href = 'editor.php?id=' + r.id + '&do=' + act; } catch (e) { WX.toast(e.message, 'err'); } };
  function drawSide() {
    side.textContent = '';
    side.append(h('button', { class: 'btn primary new-btn', html: I('plus', 18) + ' New spreadsheet', onclick: () => { filter = 'my'; q = ''; search.value = ''; drawSide(); load().then(() => { const t = WX.$('.tpls'); t && t.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); } }));
    side.append(grp('Library')); NAV.forEach(([k, l, ic]) => side.append(h('button', { class: 'nav lib' + (k === filter ? ' on' : ''), onclick: () => { filter = k; drawSide(); load(); }, html: I(ic, 18) + '<span>' + l + '</span>' })));
    side.append(grp('Start from a template')); Object.entries(WX.TEMPLATES).filter(([k]) => k !== 'blank').forEach(([k, t]) => side.append(link(t.icon, t.name, () => create(k))));
    side.append(grp('Tools'));
    side.append(link('download', 'Import CSV / Excel', () => imp.click()), link('globe', 'Web scraper', () => openWith('scrape'), lock), link('keyboard', 'Keyboard shortcuts', shortcuts));
    const dark = document.documentElement.dataset.mode === 'dark';
    side.append(h('div', { class: 'nav sw', onclick: () => { WX.setPref('mode', dark ? 'light' : 'dark'); setTimeout(drawSide, 30); }, html: I('moon', 18) + '<span>Dark mode</span><i class="toggle' + (dark ? ' on' : '') + '"></i>' }));
    // plan card
    const plan = h('div', { class: 'plan-card' + (prem ? ' pro' : '') }, [h('div', { class: 'pc-h', html: I('award', 20) + '<b>' + (+user.is_admin ? 'Administrator' : prem ? 'Premium plan' : 'Free plan') + '</b>' }),
      h('p', { text: prem ? 'All ' + WX.PREMIUM_COUNT + ' premium features are unlocked.' : 'Unlock ' + WX.PREMIUM_COUNT + ' premium features: web scraping, pivots, sharing, versions, Excel export and more.' }),
      prem ? null : h('button', { class: 'btn sm', text: user.guest ? 'Create account to upgrade' : 'See Premium', onclick: () => user.guest ? location.href = 'login.php' : WX.upgrade(user) }),
      +user.is_admin ? h('a', { class: 'btn sm', href: 'admin.php', html: I('users', 14) + ' Admin panel' }) : null].filter(Boolean));
    side.append(plan);
    const mb = info.storage / 1048576; side.append(h('div', { class: 'storage' }, [h('b', { text: 'Storage' }), h('div', { class: 'bar' }, [h('i', { style: { width: Math.max(2, Math.min(100, mb / 8 * 100)) + '%' } })]), h('span', { text: mb.toFixed(2) + ' MB used · ' + info.count + ' file' + (info.count === 1 ? '' : 's') })]));
    side.append(h('div', { class: 'tip-card' }, [h('b', { html: I('bulb', 15) + ' Tip' }), h('p', { text: TIPS[tip] }), h('button', { class: 'link', text: 'Next tip', onclick: () => { tip = (tip + 1) % TIPS.length; drawSide(); } })]));
  }
  async function load() { skeleton(); try { const r = await WX.api('api/book.php?action=list', { filter }); books = r.books; info = { storage: r.storage, count: r.count }; drawSide(); render(); } catch (e) { main.textContent = ''; main.append(h('div', { class: 'empty' }, [h('h3', { text: 'Could not load' }), h('p', { text: e.message })])); } }
  drawSide(); load();
};
})();
