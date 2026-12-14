/* WebXcel UI toolkit: DOM helper, API client, toasts, dialogs, menus, tooltips, ripple, confetti, appearance prefs */
(function () {
window.WX = window.WX || {};
const WX = window.WX;

WX.$ = (s, r) => (r || document).querySelector(s);
WX.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
WX.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
WX.h = function (tag, attrs, kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  (kids || []).forEach(c => c != null && e.append(c.nodeType ? c : document.createTextNode(c)));
  return e;
};

/* ---------- API ---------- */
WX.csrf = '';
WX.api = async function (url, data, opts) {
  opts = opts || {};
  let res;
  try {
    res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF': WX.csrf }, body: JSON.stringify(data || {}), keepalive: !!opts.keepalive });
  } catch (e) { throw new Error('Network error - check your connection'); }
  let j = null;
  try { j = await res.json(); } catch (e) { throw new Error('Server error (' + res.status + '). Is PHP/MySQL running?'); }
  if (!res.ok || j.error) { const er = new Error(j.error || 'Request failed'); er.status = res.status; throw er; }
  return j;
};

/* ---------- toasts ---------- */
WX.toast = function (msg, type, ms) {
  let box = WX.$('#toasts');
  if (!box) { box = WX.h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const ic = { ok: 'check', err: 'warning', info: 'info' }[type || 'info'] || 'info';
  const t = WX.h('div', { class: 'toast ' + (type || 'info'), html: WX.icon(ic, 18) + '<span>' + WX.esc(msg) + '</span>' });
  box.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms || 3200);
};

/* ---------- dialogs ---------- */
WX.dialog = function (o) {
  const back = WX.h('div', { class: 'modal-back' });
  const box = WX.h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title || 'Dialog', style: { width: (o.width || 460) + 'px' } });
  const head = WX.h('div', { class: 'modal-head' }, [WX.h('h3', { text: o.title || '' }), WX.h('button', { class: 'icon-btn', 'aria-label': 'Close', html: WX.icon('close', 18), onclick: () => close() })]);
  const body = WX.h('div', { class: 'modal-body' });
  if (typeof o.body === 'string') body.innerHTML = o.body; else if (o.body) body.append(o.body);
  const foot = WX.h('div', { class: 'modal-foot' });
  box.append(head, body);
  const api = { el: box, body, close, back };
  (o.buttons || []).forEach(b => {
    const btn = WX.h('button', { class: 'btn ' + (b.primary ? 'primary' : b.danger ? 'danger' : ''), text: b.label, onclick: async () => { const r = b.cb ? await b.cb(api) : undefined; if (r !== false && !b.keep) close(); } });
    foot.append(btn);
  });
  if (o.buttons && o.buttons.length) box.append(foot);
  back.append(box); document.body.append(back);
  requestAnimationFrame(() => back.classList.add('in'));
  function close() { back.classList.remove('in'); setTimeout(() => back.remove(), 180); document.removeEventListener('keydown', onKey, true); if (o.onClose) o.onClose(); }
  function onKey(e) { if (e.key === 'Escape' && back.parentNode && back === Array.from(document.querySelectorAll('.modal-back')).pop()) { e.stopPropagation(); close(); } if (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'INPUT' && o.enter !== false) { const p = foot.querySelector('.primary'); if (p) { e.preventDefault(); p.click(); } } }
  document.addEventListener('keydown', onKey, true);
  back.addEventListener('mousedown', e => { if (e.target === back && o.dismiss !== false) close(); });
  setTimeout(() => { const f = box.querySelector('[autofocus],input:not([type=checkbox]):not([type=radio]),select,textarea'); if (f) { f.focus(); if (f.select && f.type !== 'color') f.select(); } }, 40);
  return api;
};
WX.confirm = (msg, title, danger) => new Promise(res => { let done = false; WX.dialog({ title: title || 'Please confirm', width: 400, body: '<p class="m0">' + WX.esc(msg) + '</p>', buttons: [{ label: 'Cancel', cb: () => { done = true; res(false); } }, { label: 'OK', primary: !danger, danger: !!danger, cb: () => { done = true; res(true); } }], onClose: () => { if (!done) res(false); } }); });
WX.prompt = (title, label, val, ph) => new Promise(res => { let done = false; const inp = WX.h('input', { class: 'inp', value: val || '', placeholder: ph || '' }); WX.dialog({ title, width: 400, body: WX.h('label', { class: 'fld' }, [WX.h('span', { text: label }), inp]), buttons: [{ label: 'Cancel', cb: () => { done = true; res(null); } }, { label: 'OK', primary: true, cb: () => { done = true; res(inp.value); } }], onClose: () => { if (!done) res(null); } }); });
WX.alert = (title, html) => WX.dialog({ title, width: 440, body: html, buttons: [{ label: 'Close', primary: true }] });

/* ---------- popup menus ---------- */
let openMenus = [];
WX.closeMenus = function () { openMenus.forEach(m => m.remove()); openMenus = []; WX.$$('.rb.open,.has-menu.open').forEach(b => b.classList.remove('open')); };
WX.menu = function (anchor, items, opts) {
  WX.closeMenus();
  const m = buildMenu(items, opts);
  document.body.append(m); openMenus.push(m);
  let x, y;
  if (anchor.getBoundingClientRect) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 2; if (opts && opts.side) { x = r.right; y = r.top; } anchor.classList && anchor.classList.add('open'); }
  else { x = anchor.x; y = anchor.y; }
  place(m, x, y);
  return m;
};
function place(m, x, y) {
  m.style.left = '0px'; m.style.top = '0px';
  const w = m.offsetWidth, h = m.offsetHeight;
  if (x + w > innerWidth - 8) x = Math.max(8, innerWidth - w - 8);
  if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
  m.style.left = x + 'px'; m.style.top = y + 'px';
}
function buildMenu(items, opts) {
  const m = WX.h('div', { class: 'menu', role: 'menu', style: opts && opts.width ? { minWidth: opts.width + 'px' } : null });
  items.forEach(it => {
    if (!it) return;
    if (it.sep) { m.append(WX.h('div', { class: 'menu-sep' })); return; }
    if (it.title) { m.append(WX.h('div', { class: 'menu-title', text: it.title })); return; }
    if (it.custom) { m.append(it.custom); return; }
    const row = WX.h('div', { class: 'menu-item' + (it.disabled ? ' disabled' : '') + (it.checked ? ' checked' : ''), role: 'menuitem' });
    row.innerHTML = '<span class="mi-ic">' + (it.checked ? WX.icon('check', 15) : it.icon ? WX.icon(it.icon, 16) : '') + '</span><span class="mi-l">' + WX.esc(it.label) + '</span>' + (it.kbd ? '<span class="mi-k">' + WX.esc(it.kbd) + '</span>' : '') + (it.sub ? '<span class="mi-s">' + WX.icon('chevright', 14) + '</span>' : '');
    if (it.sub) {
      let sm;
      row.addEventListener('mouseenter', () => { if (sm) sm.remove(); sm = buildMenu(typeof it.sub === 'function' ? it.sub() : it.sub); document.body.append(sm); openMenus.push(sm); const r = row.getBoundingClientRect(); place(sm, r.right - 4, r.top - 6); sm.dataset.parent = '1'; });
      row.addEventListener('mouseleave', e => { setTimeout(() => { if (sm && !sm.matches(':hover') && !row.matches(':hover')) { sm.remove(); sm = null; } }, 200); });
    } else if (!it.disabled) row.addEventListener('click', e => { e.stopPropagation(); WX.closeMenus(); if (it.action) it.action(); });
    m.append(row);
  });
  return m;
}
document.addEventListener('mousedown', e => { if (openMenus.length && !e.target.closest('.menu') && !e.target.closest('.has-menu')) WX.closeMenus(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') WX.closeMenus(); });
window.addEventListener('blur', () => WX.closeMenus());

/** swatch palette popup. cb(color|null) */
WX.PALETTE = ['#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#d9d9d9', '#efefef', '#ffffff',
  '#980000', '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#4a86e8', '#0000ff', '#9900ff', '#ff00ff',
  '#e6b8af', '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#c9daf8', '#cfe2f3', '#d9d2e9', '#ead1dc',
  '#dd7e6b', '#ea9999', '#f9cb9c', '#ffe599', '#b6d7a8', '#a2c4c9', '#a4c2f4', '#9fc5e8', '#b4a7d6', '#d5a6bd',
  '#cc4125', '#e06666', '#f6b26b', '#ffd966', '#93c47d', '#76a5af', '#6d9eeb', '#6fa8dc', '#8e7cc3', '#c27ba0',
  '#217346', '#1b5e38', '#2e8b57', '#107c41', '#0b5394', '#1155cc', '#351c75', '#741b47', '#7f6000', '#38761d'];
WX.colorMenu = function (anchor, cb, opts) {
  const box = WX.h('div', { class: 'swatches' });
  if (opts && opts.none !== false) box.append(WX.h('button', { class: 'sw-none', text: opts && opts.noneLabel || 'No colour', onclick: () => { WX.closeMenus(); cb(null); } }));
  const g = WX.h('div', { class: 'sw-grid' });
  WX.PALETTE.forEach(c => g.append(WX.h('button', { class: 'sw', style: { background: c }, 'aria-label': c, 'data-tip': c, onclick: () => { WX.closeMenus(); cb(c); } })));
  box.append(g);
  const inp = WX.h('input', { type: 'color', class: 'sw-custom', value: '#217346', onchange: e => { WX.closeMenus(); cb(e.target.value); } });
  box.append(WX.h('label', { class: 'sw-more' }, ['More colours… ', inp]));
  WX.menu(anchor, [{ custom: box }]);
};

/* ---------- tooltips ---------- */
let tipEl, tipT;
document.addEventListener('mouseover', e => {
  const t = e.target.closest && e.target.closest('[data-tip]');
  clearTimeout(tipT);
  if (!t) { if (tipEl) tipEl.classList.remove('in'); return; }
  tipT = setTimeout(() => {
    if (!tipEl) { tipEl = WX.h('div', { id: 'tip' }); document.body.append(tipEl); }
    tipEl.textContent = t.dataset.tip; tipEl.classList.add('in');
    const r = t.getBoundingClientRect();
    tipEl.style.left = Math.max(6, Math.min(innerWidth - tipEl.offsetWidth - 6, r.left + r.width / 2 - tipEl.offsetWidth / 2)) + 'px';
    tipEl.style.top = (r.bottom + 8 + tipEl.offsetHeight > innerHeight ? r.top - tipEl.offsetHeight - 8 : r.bottom + 8) + 'px';
  }, 350);
});
document.addEventListener('mousedown', () => { if (tipEl) tipEl.classList.remove('in'); });

/* ---------- ripple ---------- */
document.addEventListener('pointerdown', e => {
  const b = e.target.closest && e.target.closest('.btn,.rb,.tpl,.ripple');
  if (!b || document.documentElement.dataset.anim === 'off') return;
  const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 1.6;
  const rip = WX.h('span', { class: 'rip', style: { width: s + 'px', height: s + 'px', left: (e.clientX - r.left - s / 2) + 'px', top: (e.clientY - r.top - s / 2) + 'px' } });
  b.append(rip); setTimeout(() => rip.remove(), 650);
}, true);

/* ---------- confetti ---------- */
WX.confetti = function () {
  if (document.documentElement.dataset.anim === 'off') return;
  const c = WX.h('canvas', { class: 'confetti' }); c.width = innerWidth; c.height = innerHeight; document.body.append(c);
  const g = c.getContext('2d'), cols = ['#217346', '#4caf80', '#f4b400', '#ea4335', '#4285f4', '#9c27b0', '#ff7043'];
  const ps = Array.from({ length: 120 }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .6, vx: (Math.random() - .5) * 14, vy: -Math.random() * 16 - 6, s: 5 + Math.random() * 6, c: cols[Math.random() * cols.length | 0], r: Math.random() * 6, vr: (Math.random() - .5) * .4 }));
  let f = 0;
  (function tick() { g.clearRect(0, 0, c.width, c.height); ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .5; p.r += p.vr; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }); if (++f < 110) requestAnimationFrame(tick); else c.remove(); })();
};

/* ---------- appearance preferences ---------- */
WX.ACCENTS = {
  excel: { name: 'Excel Green', a: '#217346', d: '#185c37', l: '#e6f2ec' }, ocean: { name: 'Ocean Blue', a: '#1a6fd1', d: '#1456a3', l: '#e4effc' },
  violet: { name: 'Royal Violet', a: '#6d3fd0', d: '#5530a8', l: '#eee8fb' }, rose: { name: 'Rose Quartz', a: '#d6336c', d: '#ad2556', l: '#fbe7ef' },
  sunset: { name: 'Sunset Orange', a: '#e8590c', d: '#bd4709', l: '#fdece2' }, teal: { name: 'Lagoon Teal', a: '#0c8599', d: '#09697a', l: '#e0f3f6' },
  slate: { name: 'Slate Steel', a: '#475569', d: '#334155', l: '#e8ecf1' }, gold: { name: 'Desert Gold', a: '#b7791f', d: '#8f5d17', l: '#f8efdc' },
};
WX.PREF_DEFAULTS = { accent: 'excel', mode: 'light', density: 'comfortable', font: 'inter', gridlines: 'solid', header: 'classic', zebra: 'off', crosshair: 'on', glow: 'on', rounded: 'off', anim: 'on', glass: 'off', wall: 'none', contrast: 'off', fbar: 'on', status: 'on' };
WX.prefs = Object.assign({}, WX.PREF_DEFAULTS);
try { Object.assign(WX.prefs, JSON.parse(localStorage.getItem('wx_prefs') || '{}')); } catch (e) { }
WX.applyPrefs = function () {
  const p = WX.prefs, r = document.documentElement, a = WX.ACCENTS[p.accent] || WX.ACCENTS.excel;
  let mode = p.mode; if (mode === 'auto') mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  r.dataset.mode = mode; r.dataset.density = p.density; r.dataset.font = p.font; r.dataset.grid = p.gridlines; r.dataset.header = p.header;
  r.dataset.zebra = p.zebra; r.dataset.cross = p.crosshair; r.dataset.glow = p.glow; r.dataset.rounded = p.rounded; r.dataset.glass = p.glass; r.dataset.wall = p.wall;
  r.dataset.contrast = p.contrast; r.dataset.fbar = p.fbar; r.dataset.status = p.status;
  r.dataset.anim = (p.anim === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'off' : 'on';
  r.style.setProperty('--accent', a.a); r.style.setProperty('--accent-d', a.d);
  r.style.setProperty('--accent-l', mode === 'dark' ? 'color-mix(in srgb, ' + a.a + ' 22%, #1b1f24)' : a.l);
  if (WX.onPrefs) WX.onPrefs();
};
WX.setPref = function (k, v) { WX.prefs[k] = v; try { localStorage.setItem('wx_prefs', JSON.stringify(WX.prefs)); } catch (e) { } WX.applyPrefs(); };
WX.applyPrefs();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => WX.prefs.mode === 'auto' && WX.applyPrefs());

WX.timeAgo = function (s) {
  const d = new Date(String(s).replace(' ', 'T')); const t = (Date.now() - d.getTime()) / 1000;
  if (isNaN(t)) return ''; if (t < 60) return 'just now'; if (t < 3600) return Math.floor(t / 60) + ' min ago'; if (t < 86400) return Math.floor(t / 3600) + ' h ago';
  if (t < 172800) return 'yesterday'; return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
WX.initials = n => String(n || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
WX.colorFor = n => { let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 360; return 'hsl(' + h + ',62%,46%)'; };
WX.bytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
WX.download = function (name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain' });
  const a = WX.h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
};
WX.loadScript = function (src) { return new Promise((res, rej) => { if (WX._s && WX._s[src]) return res(); const s = document.createElement('script'); s.src = src; s.onload = () => { (WX._s = WX._s || {})[src] = 1; res(); }; s.onerror = () => rej(new Error('Could not load ' + src + ' (needs internet)')); document.head.append(s); }); };
})();
