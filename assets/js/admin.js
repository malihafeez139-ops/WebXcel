/* WebXcel – Admin panel */
(function () {
  'use strict';
  var API = 'api/admin.php?action=';
  var esc = function (s) { return WX.esc(s == null ? '' : String(s)); };
  var ic = function (n, s) { try { return WX.icon(n, s || 16); } catch (e) { return ''; } };
  var LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  var state = { me: null, users: [], q: '', filter: 'all' };

  function fmtDate(d) { if (!d) return '—'; try { return WX.timeAgo(d); } catch (e) { return esc(d); } }

  function isDark() { return document.documentElement.dataset.mode === 'dark'; }
  function toggleTheme() {
    var m = isDark() ? 'light' : 'dark';
    try { WX.setPref('mode', m); } catch (e) {}
    document.documentElement.dataset.mode = m;
    var b = document.getElementById('admTheme'); if (b) b.innerHTML = ic(m === 'dark' ? 'sun' : 'moon', 18);
  }

  function shell(me) {
    var app = document.getElementById('app');
    app.innerHTML =
      '<header class="adm-top">' +
        '<a class="logo" href="dashboard.php"><span class="logo-mark">' + LOGO + '</span>WebXcel</a>' +
        '<small>ADMIN</small>' +
        '<div style="margin-left:auto;display:flex;align-items:center;gap:10px">' +
          '<button class="icon-btn" id="admTheme" title="Toggle theme">' + ic(isDark() ? 'sun' : 'moon', 18) + '</button>' +
          '<a class="btn sm" href="dashboard.php">' + ic('home', 14) + ' Back to app</a>' +
          '<span class="avatar" title="' + esc(me.name) + '" style="background:' + WX.colorFor(me.name || 'A') + '">' + esc(WX.initials(me.name || 'A')) + '</span>' +
        '</div>' +
      '</header>' +
      '<main class="adm-main">' +
        '<h1>Admin panel</h1><div style="color:var(--muted)">Manage users, plans and upgrade requests.</div>' +
        '<div class="adm-stats" id="admStats"></div>' +
        '<div class="adm-bar">' +
          '<input class="inp" id="admSearch" placeholder="Search by name or email…">' +
          '<select class="inp" id="admFilter" style="flex:0 0 180px;min-width:0">' +
            '<option value="all">All users</option><option value="pending">Pending requests</option>' +
            '<option value="premium">Premium</option><option value="free">Free</option><option value="admin">Admins</option>' +
          '</select>' +
          '<button class="btn sm" id="admRefresh">' + ic('refresh', 14) + ' Refresh</button>' +
        '</div>' +
        '<div class="adm-table" id="admTable"><div style="padding:24px;color:var(--muted)">Loading…</div></div>' +
      '</main>';

    document.getElementById('admTheme').onclick = toggleTheme;
    document.getElementById('admRefresh').onclick = load;
    document.getElementById('admSearch').oninput = function (e) { state.q = e.target.value.toLowerCase(); renderTable(); };
    document.getElementById('admFilter').onchange = function (e) { state.filter = e.target.value; renderTable(); };
  }

  function renderStats(o) {
    var items = [
      ['Users', o.users, 'users', '#217346'],
      ['Premium', o.premium, 'star', '#e39a14'],
      ['Guests', o.guests, 'user', '#64748b'],
      ['Workbooks', o.books, 'sheet', '#2563eb'],
      ['Web scrapes', o.scrapes, 'globe', '#7c3aed'],
      ['Pending requests', o.pending, 'bell', '#dc2626']
    ];
    document.getElementById('admStats').innerHTML = items.map(function (i) {
      return '<div class="adm-stat"><span class="si" style="background:' + i[3] + '">' + ic(i[2], 20) + '</span>' +
        '<div><b>' + (i[1] | 0) + '</b><span>' + i[0] + '</span></div></div>';
    }).join('');
  }

  function isPremium(u) {
    if (u.plan !== 'premium') return false;
    if (!u.premium_until) return true;
    return new Date(String(u.premium_until).replace(' ', 'T')) >= new Date(new Date().toDateString());
  }

  function renderTable() {
    var q = state.q, f = state.filter;
    var rows = state.users.filter(function (u) {
      if (q && ((u.name || '') + ' ' + (u.email || '')).toLowerCase().indexOf(q) < 0) return false;
      if (f === 'pending') return +u.pending > 0;
      if (f === 'premium') return isPremium(u);
      if (f === 'free') return !isPremium(u);
      if (f === 'admin') return +u.is_admin === 1;
      return true;
    });
    var el = document.getElementById('admTable');
    if (!rows.length) { el.innerHTML = '<div style="padding:24px;color:var(--muted)">No users found.</div>'; return; }
    el.innerHTML = '<table><thead><tr><th>User</th><th>Plan</th><th>Workbooks</th><th>Joined</th><th style="text-align:right">Actions</th></tr></thead><tbody>' +
      rows.map(function (u) {
        var me = +u.id === +state.me.id, prem = isPremium(u);
        var badges = '';
        if (+u.is_admin) badges += ' <span class="pill p-admin">Admin</span>';
        if (+u.pending) badges += ' <span class="pill req">Upgrade requested</span>';
        var plan = prem
          ? '<span class="pill pro">Premium</span><div class="hint" style="font-size:11.5px;color:var(--muted);margin-top:3px">' + (u.premium_until ? 'until ' + esc(u.premium_until) : 'lifetime') + '</div>'
          : '<span class="pill" style="background:var(--surface2);color:var(--muted)">Free</span>';
        var acts = '';
        if (+u.pending) {
          acts += '<button class="btn sm primary" data-act="approve" data-id="' + u.id + '">' + ic('check', 14) + ' Approve</button>';
          acts += '<button class="btn sm" data-act="decline" data-id="' + u.id + '">Decline</button>';
        } else if (prem) {
          acts += '<button class="btn sm" data-act="free" data-id="' + u.id + '">Make free</button>';
        } else {
          acts += '<button class="btn sm" data-act="premium" data-id="' + u.id + '">' + ic('star', 14) + ' Give premium</button>';
        }
        if (!me) {
          acts += '<button class="btn sm" data-act="admin" data-id="' + u.id + '">' + (+u.is_admin ? 'Remove admin' : 'Make admin') + '</button>';
          if (!+u.is_admin) acts += '<button class="btn sm danger" data-act="delete" data-id="' + u.id + '" title="Delete user">' + ic('trash', 14) + '</button>';
        }
        return '<tr><td><div class="adm-user"><span class="avatar" style="width:32px;height:32px;font-size:12px;background:' + WX.colorFor(u.name || u.email || '?') + '">' + esc(WX.initials(u.name || u.email || '?')) + '</span>' +
          '<div><b>' + esc(u.name || '(no name)') + '</b>' + (me ? ' <span style="color:var(--muted);font-size:12px">(you)</span>' : '') + badges +
          '<div class="hint">' + esc(u.email) + '</div></div></div></td>' +
          '<td>' + plan + '</td><td>' + (u.books | 0) + '</td><td>' + fmtDate(u.created_at) + '</td>' +
          '<td><div class="adm-acts" style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">' + acts + '</div></td></tr>';
      }).join('') + '</tbody></table>';

    el.querySelectorAll('button[data-act]').forEach(function (b) {
      b.onclick = function () { act(b.dataset.act, +b.dataset.id, b); };
    });
  }

  function find(id) { for (var i = 0; i < state.users.length; i++) if (+state.users[i].id === id) return state.users[i]; return {}; }

  async function act(a, id, btn) {
    var u = find(id), name = u.name || u.email || 'this user';
    try {
      if (a === 'premium' || a === 'approve') {
        var d = await WX.prompt('Give premium to ' + name, 'Number of days (0 = no expiry)', '30', '30');
        if (d === null || d === undefined || d === false) return;
        btn.disabled = true;
        await WX.api(API + 'set_plan', { id: id, plan: 'premium', days: parseInt(d, 10) || 0 });
        WX.toast('Premium given to ' + name, 'ok');
      } else if (a === 'free') {
        if (!(await WX.confirm('Move ' + name + ' back to the free plan?', 'Make free'))) return;
        btn.disabled = true;
        await WX.api(API + 'set_plan', { id: id, plan: 'free' });
        WX.toast(name + ' is now on the free plan', 'ok');
      } else if (a === 'decline') {
        btn.disabled = true;
        await WX.api(API + 'decline', { id: id });
        WX.toast('Request declined', 'ok');
      } else if (a === 'admin') {
        var make = !+u.is_admin;
        if (!(await WX.confirm((make ? 'Give admin rights to ' : 'Remove admin rights from ') + name + '?', make ? 'Make admin' : 'Remove admin'))) return;
        btn.disabled = true;
        await WX.api(API + 'set_admin', { id: id, admin: make ? 1 : 0 });
        WX.toast('Admin rights updated', 'ok');
      } else if (a === 'delete') {
        if (!(await WX.confirm('Delete ' + name + ' and all their workbooks? This cannot be undone.', 'Delete user', true))) return;
        btn.disabled = true;
        await WX.api(API + 'delete_user', { id: id });
        WX.toast('User deleted', 'ok');
      }
      load();
    } catch (e) {
      btn.disabled = false;
      WX.toast((e && e.message) || 'Something went wrong', 'error');
    }
  }

  async function load() {
    try {
      var r = await Promise.all([WX.api(API + 'overview'), WX.api(API + 'users')]);
      renderStats(r[0] || {});
      state.users = (r[1] && r[1].users) || [];
      renderTable();
    } catch (e) {
      document.getElementById('admTable').innerHTML = '<div style="padding:24px;color:var(--danger)">Could not load data: ' + esc(e && e.message) + '</div>';
    }
  }

  WX.admin = function (me) {
    state.me = me || { id: 0, name: 'Admin' };
    shell(state.me);
    load();
  };
})();
