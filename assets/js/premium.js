/* WebXcel premium plan: the 50 gated features, upgrade dialog, Save As, plan badge */
(function () {
'use strict';
const WX = window.WX, h = WX.h, I = WX.icon, E = WX.Editor.prototype;

const P = WX.PREMIUM;

const origCmd = E.cmd;
E.cmd = function (name, arg) {
  if (P[name] && !this.isPremium()) { this.upgradeDialog(P[name][0]); return; }
  return origCmd.call(this, name, arg);
};
E.isPremium = function () { return !!(this.user && +this.user.premium); };

/* lock badges on ribbon buttons for free users */
E.markPremiumUI = function () {
  if (this.isPremium()) return;
  WX.$$('[data-cmd]', this.ribbonEl).forEach(b => { if (P[b.dataset.cmd] && !b.querySelector('.pro')) b.insertAdjacentHTML('beforeend', '<i class="pro" title="Premium feature">' + I('lock', 10) + '</i>'); });
};

E.upgradeDialog = function (feature) { WX.upgrade(this.user, feature); };

/* Save As: copy inside WebXcel, or download in another format */
E.saveAsDialog = function () {
  const name = h('input', { class: 'inp', value: this.title, maxlength: 120, style: { marginBottom: '12px' } });
  const F = [['webxcel', 'WebXcel spreadsheet (new copy)'], ['csv', 'CSV (.csv)'], ['xlsx', 'Excel workbook (.xlsx) – Premium'], ['json', 'JSON (.json) – Premium'], ['html', 'Web page (.html) – Premium'], ['md', 'Markdown (.md) – Premium'], ['pdf', 'PDF – Premium']];
  const fmt = h('select', { class: 'inp' }); F.forEach(([v, l]) => fmt.append(h('option', { value: v, text: l })));
  WX.dialog({ title: 'Save as', width: 440, body: h('div', {}, [h('label', { class: 'fld' }, [h('span', { text: 'File name' }), name]), h('label', { class: 'fld' }, [h('span', { text: 'Save as type' }), fmt]), h('p', { class: 'hint', text: 'A WebXcel copy opens in a new editor. Other formats are downloaded to your computer.' })]),
    buttons: [{ label: 'Cancel' }, { label: 'Save', primary: true, cb: async () => {
      const t = name.value.trim() || 'Untitled spreadsheet', f = fmt.value;
      if (f === 'webxcel') { try { await this.saveNow(); const r = await WX.api('api/book.php?action=duplicate', { id: this.id, token: this.token, title: t }); WX.toast('Saved as “' + t + '”', 'ok'); setTimeout(() => location.href = 'editor.php?id=' + r.id, 600); } catch (e) { WX.toast(e.message, 'err'); return false; } return; }
      const old = this.title; this.title = t; try { this.cmd({ csv: 'exportcsv', xlsx: 'exportxlsx', json: 'exportjson', html: 'exporthtml', md: 'exportmd', pdf: 'exportpdf' }[f]); } finally { setTimeout(() => { this.title = old; }, 1500); }
    } }] });
  setTimeout(() => { name.focus(); name.select(); }, 60);
};
const o2 = E.cmd;
E.cmd = function (name, arg) { if (name === 'saveas') { this.saveAsDialog(); return; } return o2.call(this, name, arg); };

/* plan chip in the title bar */
E.planChip = function () {
  const u = this.user; if (!u) return null;
  if (this.isPremium()) return h('span', { class: 'plan-chip pro', 'data-tip': +u.is_admin ? 'Administrator' : 'Premium plan', html: I('award', 13) + (+u.is_admin ? 'Admin' : 'Premium') });
  return h('button', { class: 'plan-chip free', 'data-tip': 'See Premium features', html: I('award', 13) + 'Upgrade', onclick: () => this.upgradeDialog() });
};
})();
