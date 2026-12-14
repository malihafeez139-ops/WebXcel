/* WebXcel plan: the 50 premium features and the upgrade dialog (used by dashboard and editor) */
(function () {
'use strict';
const WX = window.WX, h = WX.h, I = WX.icon;
/* command id -> [feature name, group]. 50 features. */
const P = {
  'scrape': ['Web scraper wizard', 'Web scraping'], 'scrape-tables': ['Scrape web tables', 'Web scraping'], 'scrape-selector': ['Scrape by CSS selector', 'Web scraping'],
  'scrape-links': ['Scrape links', 'Web scraping'], 'scrape-headings': ['Scrape headings', 'Web scraping'], 'scrape-text': ['Scrape text blocks', 'Web scraping'],
  'scrape-images': ['Scrape image URLs', 'Web scraping'], 'scrape-json': ['Import JSON APIs', 'Web scraping'], 'scrape-meta': ['Scrape meta tags', 'Web scraping'],
  'scrapehistory': ['Scrape history', 'Web scraping'], 'refreshscrapes': ['One-click refresh of scraped data', 'Web scraping'],
  'pivot': ['PivotTables', 'Analysis'], 'profile': ['Data profile panel', 'Analysis'], 'goalseek': ['Goal Seek', 'Analysis'], 'dedupe': ['Remove duplicates', 'Analysis'],
  'textcols': ['Text to columns', 'Analysis'], 'trace': ['Trace precedents', 'Analysis'], 'errcheck': ['Error checking', 'Analysis'], 'cfmanage': ['Conditional-format manager', 'Analysis'],
  'chart-radar': ['Radar charts', 'Charts'], 'chart-doughnut': ['Doughnut charts', 'Charts'], 'chart-scatter': ['Scatter charts', 'Charts'], 'chart-area': ['Area charts', 'Charts'], 'chartpalette': ['Chart colour palettes', 'Charts'],
  'spark-line': ['Line sparklines', 'Charts'], 'spark-column': ['Column sparklines', 'Charts'], 'spark-winloss': ['Win/loss sparklines', 'Charts'],
  'share': ['Share with people & roles', 'Collaboration'], 'versions': ['Version history & restore', 'Collaboration'], 'savever': ['Named versions', 'Collaboration'], 'activity': ['Activity feed', 'Collaboration'],
  'exportxlsx': ['Export to Excel (.xlsx)', 'Import / export'], 'exportpdf': ['Export to PDF', 'Import / export'], 'exporthtml': ['Export to HTML page', 'Import / export'],
  'exportmd': ['Export to Markdown', 'Import / export'], 'exportjson': ['Export to JSON', 'Import / export'], 'importfile': ['Import Excel / CSV / JSON into a sheet', 'Import / export'],
  'validation': ['Data validation rules', 'Data tools'], 'dropdown': ['Dropdown-list cells', 'Data tools'], 'checkbox': ['Checkbox cells', 'Data tools'],
  'sortdialog': ['Multi-level sort', 'Data tools'], 'fillseries': ['Fill series', 'Data tools'], 'table': ['Format as Table', 'Data tools'], 'names': ['Named ranges manager', 'Data tools'],
  'protect': ['Sheet protection', 'Workspace'], 'lockcells': ['Lock cells', 'Workspace'], 'picture': ['Insert pictures', 'Workspace'], 'textbox': ['Text boxes', 'Workspace'],
  'spelling': ['Spell check', 'Workspace'], 'setprintarea': ['Custom print area', 'Workspace'],
};
WX.PREMIUM = P;
WX.PREMIUM_COUNT = Object.keys(P).length;
WX.upgrade = function (u, feature) {
  const groups = {}; Object.entries(P).forEach(([k, [n, g]]) => (groups[g] = groups[g] || []).push(n));
  const list = h('div', { class: 'pro-list' }, Object.entries(groups).map(([g, a]) => h('div', {}, [h('h5', { text: g }), h('ul', {}, a.map(n => h('li', { html: I('check', 12) + '<span>' + WX.esc(n) + '</span>' })))])));
  const guest = !u || +u.is_guest;
  const msg = h('div', { class: 'pro-msg', html: guest ? 'Guest accounts cannot upgrade. <a href="login.php">Create a free account</a> first.' : 'Request Premium and an administrator will activate it for your account.' });
  const hero = h('div', { class: 'pro-hero' }, [h('div', { class: 'pro-badge', html: I('award', 30) }), h('div', {}, [h('h3', { text: feature ? '“' + feature + '” is a Premium feature' : 'WebXcel Premium' }), h('p', { text: 'Unlock all ' + WX.PREMIUM_COUNT + ' premium features: web scraping, pivots, advanced charts, sharing, versions, exports and more.' })])]);
  const btns = [{ label: 'Not now' }];
  if (!guest) btns.push({ label: 'Request Premium', primary: true, cb: async () => { try { const r = await WX.api('api/auth.php?action=request_premium', {}); WX.toast(r.already ? 'Your request is already waiting for the administrator' : 'Request sent. You will get Premium once the administrator approves.', 'ok', 5000); } catch (e) { WX.toast(e.message, 'err'); return false; } } });
  WX.dialog({ title: 'Upgrade to Premium', width: 640, body: h('div', {}, [hero, list, msg]), buttons: btns });
};
})();
