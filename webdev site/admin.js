(function () {
  var PASSWORD = 'admin123'; //admin password
  var FLAG = 'roadwatch.admin';
  var RW = window.RoadWatch, app = document.getElementById('app');
  if (!RW || !app) return;

  function isAdmin() { try { return sessionStorage.getItem(FLAG) === '1'; } catch (e) { return false; } }
  function setAdmin(on) { try { if (on) sessionStorage.setItem(FLAG, '1'); else sessionStorage.removeItem(FLAG); } catch (e) {} }

  var hdr = document.getElementById('menu') || document.querySelector('header.top'), btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn'; if (hdr) hdr.appendChild(btn);

  var dlg = document.createElement('dialog'); dlg.className = 'admin-dlg';
  dlg.innerHTML = '<form method="dialog" id="adminForm" novalidate><h3>Admin login</h3>' +
    '<div class="field"><label for="adminPw">Password</label><input id="adminPw" type="password" autocomplete="current-password"><span class="err" id="adminErr" style="display:none">Wrong password.</span></div>' +
    '<div class="btn-row"><button class="btn primary" type="submit">Log in</button><button class="btn" type="button" id="adminCancel">Cancel</button></div></form>';
  document.body.appendChild(dlg);
  var pw = dlg.querySelector('#adminPw'), err = dlg.querySelector('#adminErr');

  btn.addEventListener('click', function () {
    if (isAdmin()) { setAdmin(false); sync(); if (location.hash === '#admin') location.hash = '#home'; return; }
    pw.value = ''; err.style.display = 'none'; dlg.showModal(); pw.focus();
  });
  dlg.querySelector('#adminCancel').addEventListener('click', function () { dlg.close(); });
  dlg.querySelector('#adminForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (pw.value === PASSWORD) { setAdmin(true); dlg.close(); sync(); location.hash = '#admin'; }
    else { err.style.display = 'block'; pw.select(); }
  });

  var af = 'all';
  function panel() {
    if (!isAdmin()) return '<section class="hero"><span class="eyebrow">Admin</span><h1>Admin control panel</h1><p class="lead">Log in as an admin to manage reports.</p>' +
      '<div class="btn-row"><button type="button" class="btn primary" data-alogin>Admin login</button></div></section>';
    var all = RW.list(), esc = RW.esc;
    var open = all.filter(function (r) { return r.status !== 'resolved'; }).length;
    var prog = all.filter(function (r) { return r.status === 'progress'; }).length;
    var shown = all.filter(function (r) { return af === 'all' ? true : af === 'open' ? r.status !== 'resolved' : r.status === af; });
    var chips = [['all', 'All'], ['open', 'Open'], ['progress', 'In progress'], ['resolved', 'Resolved']].map(function (c) {
      return '<button type="button" class="chip" data-afilter="' + c[0] + '" aria-pressed="' + (af === c[0]) + '">' + c[1] + '</button>';
    }).join('');
    function stat(label, n) { return '<div class="stat"><span class="eyebrow">' + label + '</span><b>' + n + '</b></div>'; }
    function item(r) {
      var opts = Object.keys(RW.statuses).map(function (k) { return '<option value="' + k + '"' + (k === r.status ? ' selected' : '') + '>' + RW.statuses[k].l + '</option>'; }).join('');
      return '<div class="admin-item"><div class="top"><div><b>' + esc(r.title) + '</b><div class="meta muted">' + esc(r.id) + ' \u00b7 ' + esc(r.loc) + ' \u00b7 ' + esc(RW.ago(r)) + '</div></div>' + RW.pill(r.status) + '</div>' +
        (r.desc ? '<p class="muted">' + esc(r.desc) + '</p>' : '') +
        '<div class="admin-actions"><select data-asel="' + esc(r.id) + '" aria-label="Status for ' + esc(r.id) + '">' + opts + '</select>' +
        '<button type="button" class="btn" data-aset="progress" data-id="' + esc(r.id) + '">In progress</button>' +
        '<button type="button" class="btn" data-aset="resolved" data-id="' + esc(r.id) + '">Resolved</button>' +
        '<button type="button" class="btn" data-aview="' + esc(r.id) + '">View on tracker</button>' +
        '<button type="button" class="btn danger" data-adel="' + esc(r.id) + '">Delete</button></div></div>';
    }
    return '<section class="hero" style="padding-bottom:18px"><span class="eyebrow">Admin</span><h1>Admin control panel</h1>' +
      '<p class="lead">Set any report to In progress or Resolved. Changes show on the tracker and map right away.</p></section>' +
      '<div class="stats">' + stat('Total reports', all.length) + stat('Open', open) + stat('In progress', prog) + stat('Resolved', all.length - open) + stat('Avg. response', RW.avgResponse()) + '</div>' +
      '<div class="panel"><div class="panel-head"><h2>All reports</h2><div class="chips" role="group" aria-label="Filter reports">' + chips + '</div></div>' +
      (shown.length ? shown.map(item).join('') : '<p class="empty">' + (all.length ? 'No reports match this filter.' : 'No reports have been filed yet.') + '</p>') + '</div>';
  }
  RW.views.admin = panel;

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-alogin]');
    if (t) { pw.value = ''; err.style.display = 'none'; dlg.showModal(); pw.focus(); return; }
    t = e.target.closest('[data-afilter]');
    if (t) { af = t.getAttribute('data-afilter'); RW.render(); return; }
    t = e.target.closest('[data-aset]');
    if (t && isAdmin()) { RW.setStatus(t.getAttribute('data-id'), t.getAttribute('data-aset')); return; }
    t = e.target.closest('[data-adel]');
    if (t && isAdmin()) {
      var did = t.getAttribute('data-adel');
      if (window.confirm('Delete report ' + did + '? This cannot be undone.')) RW.remove(did);
      return;
    }
    t = e.target.closest('[data-aview]');
    if (t) { RW.select(t.getAttribute('data-aview')); location.hash = '#status'; }
  });
  app.addEventListener('change', function (e) {
    var sel = e.target.closest('[data-asel]');
    if (sel && isAdmin()) RW.setStatus(sel.getAttribute('data-asel'), sel.value);
  });

  function sync() {
    btn.textContent = isAdmin() ? 'Admin \u00b7 Log out' : 'Admin login';
    var nav = document.querySelector('nav.main'), tab = nav && nav.querySelector('[data-nav="admin"]');
    if (nav && isAdmin() && !tab) nav.insertAdjacentHTML('beforeend', '<a href="#admin" data-nav="admin">Admin</a>');
    if (tab && !isAdmin()) tab.remove();
    if (location.hash === '#admin') RW.render();
  }
  sync();
})();
