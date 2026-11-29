(function () {
  var STAGES = ['Submitted', 'Under review', 'Assigned', 'In progress', 'Resolved'];
  var ST = {
    reported: { l: 'Reported', i: 0 }, review: { l: 'Under review', i: 1 }, assigned: { l: 'Assigned', i: 2 },
    progress: { l: 'In progress', i: 3 }, resolved: { l: 'Resolved', i: 4 }
  };
  var NEXT = [
    'Your report is logged and waiting for a triage check.',
    'A coordinator is confirming the location and urgency.',
    'The crew that owns this stretch of road has the job.',
    'Crew is on site or scheduled. Work is underway.',
    'Work is signed off. This case is closed.'
  ];
  var GROUPS = [
    { cat: 'Road surface', items: ['Pothole', 'Cracked or broken pavement', 'Sunken road or sinkhole', 'Uneven or damaged road surface', 'Loose gravel or debris on road', 'Road collapse or landslide'] },
    { cat: 'Sidewalk & pedestrian', items: ['Broken or cracked sidewalk', 'Missing sidewalk section', 'Sidewalk blocked by obstruction', 'Damaged curb or curb ramp', 'Faded crosswalk markings', 'Pedestrian signal not working', 'Damaged footbridge or overpass'] },
    { cat: 'Drainage & flooding', items: ['Clogged storm drain', 'Missing or broken drain cover', 'Flooded road', 'Damaged canal or drainage pipe', 'Standing water that does not drain'] },
    { cat: 'Lighting & signals', items: ['Broken or dark streetlight', 'Streetlight on during the day', 'Flickering or dim streetlight', 'Traffic light not working', 'Traffic signal timing problem'] },
    { cat: 'Signs & markings', items: ['Faded lane markings', 'Missing or damaged road sign', 'Fallen or leaning road sign', 'Unreadable street name sign', 'Missing reflectors or road studs'] },
    { cat: 'Roadworks & obstructions', items: ['Stalled roadwork', 'Open trench or unmarked excavation', 'Missing barricades or warning signs', 'Construction debris on road', 'Fallen tree or branch', 'Abandoned vehicle', 'Other obstruction in the roadway'] },
    { cat: 'Bridges & structures', items: ['Damaged bridge or overpass', 'Broken guardrail or barrier', 'Damaged retaining wall', 'Damaged tunnel or underpass'] },
    { cat: 'Utilities in the road', items: ['Open or missing manhole cover', 'Exposed or hanging wires', 'Damaged utility pole', 'Leaking water main or pipe'] },
    { cat: 'Hazards & cleanliness', items: ['Oil or fuel spill', 'Illegal dumping on the road', 'Overgrown vegetation blocking view', 'Dead animal on the road'] },
    { cat: 'Other', items: ['Other road issue'] }
  ];
  var CAT = {};
  GROUPS.forEach(function (g) { g.items.forEach(function (i) { CAT[i] = g.cat; }); });
  var reports = [];
  var nextId = 1001, mine = 0, filter = 'all', selected = null, draft = { type: null, pin: null };
  var app = document.getElementById('app');

  var KEY = 'roadwatch.v1';
  function ago(r) {
    var m = Math.max(0, Math.round((Date.now() - r.ts) / 60000));
    if (m < 1) return 'Just now';
    if (m < 60) return m + ' min ago';
    if (m < 1440) return Math.round(m / 60) + 'h ago';
    var d = Math.round(m / 1440); return d + (d === 1 ? ' day ago' : ' days ago');
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ reports: reports, nextId: nextId, mine: mine })); } catch (e) {} }
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!d || !Array.isArray(d.reports)) return;
      reports = d.reports.filter(function (r) { return r && ST[r.status] && typeof r.id === 'string' && typeof r.lat === 'number' && typeof r.lng === 'number' && typeof r.ts === 'number'; });
      if (typeof d.nextId === 'number') nextId = d.nextId;
      if (typeof d.mine === 'number') mine = d.mine;
    } catch (e) {}
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pill(s) { return '<span class="pill st-' + s + '">' + ST[s].l + '</span>'; }
  function byId(id) { return reports.filter(function (r) { return r.id === id; })[0]; }

  var CENTER = [121.0, 14.62], MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron', mapSeq = 0, pendingMaps = [], maps = {};

  var pickMap = null, userPos = null, userHeading = null, geoWatch = null, geoState = 'idle';
  function updateUsers() { Object.keys(maps).forEach(function (k) { if (maps[k] && maps[k]._upd) maps[k]._upd(); }); }
  function startGeo() {
    if (geoWatch !== null) return;
    if (!navigator.geolocation) { geoState = 'unsupported'; return; }
    geoWatch = navigator.geolocation.watchPosition(function (p) {
      userPos = { lat: p.coords.latitude, lng: p.coords.longitude };
      if (typeof p.coords.heading === 'number' && !isNaN(p.coords.heading)) userHeading = p.coords.heading;
      geoState = 'ok'; updateUsers();
    }, function (err) { geoState = err && err.code === 1 ? 'denied' : 'error'; },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  }
  function youEl() {
    var e = document.createElement('div'); e.className = 'you'; e.setAttribute('role', 'img'); e.setAttribute('aria-label', 'Your location'); e.title = 'You are here';
    e.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 2 20 21 12 17 4 21Z" fill="#4da3ff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    return e;
  }
  function note(title, body) { return '<div class="map-note"><b>' + title + '</b><span>' + body + '</span></div>'; }
  function pinEl(cls, hl) {
    var el = document.createElement('div'); el.className = 'mk';
    el.innerHTML = '<span class="lpin ' + cls + (hl ? ' hl' : '') + '"></span>';
    return el;
  }
  function mapSVG(list, o) {
    var id = 'map' + (++mapSeq);
    pendingMaps.push({ id: id, list: list, o: o || {} });
    return '<div class="map' + (o && o.pick ? ' pick' : '') + (o && o.big ? ' big' : '') + '" id="' + id + '" role="region" aria-label="Map of reported road issues"></div>';
  }
  function mountMaps() {
    startGeo();
    Object.keys(maps).forEach(function (k) { if (!document.getElementById(k)) { maps[k].remove(); delete maps[k]; } });
    pendingMaps.splice(0).forEach(function (m) {
      var el = document.getElementById(m.id); if (!el) return;
      if (typeof maplibregl === 'undefined') { el.innerHTML = note('Map library did not load', 'Check your internet connection and reload the page.'); return; }
      var map;
      try {
        map = new maplibregl.Map({ container: el, style: MAP_STYLE, center: CENTER, zoom: (m.o.big && animate) ? 9 : 11, cooperativeGestures: !m.o.big });
      } catch (err) { el.innerHTML = note('This browser cannot show the map', 'The map needs WebGL. Try another browser or turn on hardware acceleration.'); return; }
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      var um = null, locBtn = null;
      map.on('dragstart', function () { map._moved = true; });
      map._upd = function () {
        if (!userPos) return;
        if (!um) um = new maplibregl.Marker({ element: youEl(), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([userPos.lng, userPos.lat]).addTo(map);
        else um.setLngLat([userPos.lng, userPos.lat]);
        if (userHeading !== null) um.setRotation(userHeading);

        if (!map._centered && !map._moved && !m.o.hl && !(m.o.pick && draft.pin)) {
          map._centered = true;
          map.flyTo({ center: [userPos.lng, userPos.lat], zoom: m.o.big ? 15 : 14, duration: animate ? 1200 : 0 });
        }
      };
      function flash(t) { if (!locBtn) return; var old = locBtn.textContent; locBtn.textContent = t; setTimeout(function () { locBtn.textContent = old; }, 2200); }
      function centerMe() {
        if (userPos) { map.flyTo({ center: [userPos.lng, userPos.lat], zoom: Math.max(map.getZoom(), 15), duration: 900 }); return; }
        startGeo();
        flash(geoState === 'denied' || geoState === 'unsupported' ? 'Location unavailable' : 'Finding you\u2026');
      }
      map.addControl({
        onAdd: function () {
          var d = document.createElement('div'); d.className = 'maplibregl-ctrl';
          d.innerHTML = '<button type="button" class="btn locbtn" aria-label="Center the map on my location">\u25ce Center on me</button>';
          locBtn = d.firstChild; locBtn.addEventListener('click', centerMe); this._c = d; return d;
        },
        onRemove: function () { if (this._c) this._c.remove(); }
      }, 'top-left');
      m.list.forEach(function (r) {
        var popup = new maplibregl.Popup({ offset: 22 }).setHTML('<b>' + esc(r.title) + '</b><br>' + esc(r.loc) + '<br>' + ST[r.status].l + ' · ' + esc(ago(r)));
        new maplibregl.Marker({ element: pinEl('st-' + r.status, r.id === m.o.hl), anchor: 'bottom', offset: [0, 4] }).setLngLat([r.lng, r.lat]).setPopup(popup).addTo(map);
      });
      if (m.o.big) {
        var bb = new maplibregl.LngLatBounds();
        m.list.forEach(function (r) { bb.extend([r.lng, r.lat]); });
        var o = { padding: 80, maxZoom: 15, duration: animate ? 1600 : 0 };
        if (m.list.length) map.fitBounds(bb, o); else map.flyTo({ center: CENTER, zoom: 13, duration: o.duration });
      }
      var h = m.o.hl && byId(m.o.hl);
      if (h) { map.setCenter([h.lng, h.lat]); map.setZoom(14); }
      if (m.o.pick) {
        var dm = null;
        pickMap = map;
        map._placePin = function (ll) {
          if (dm) dm.setLngLat(ll); else dm = new maplibregl.Marker({ element: pinEl('draft', false), anchor: 'bottom', offset: [0, 4] }).setLngLat(ll).addTo(map);
        };
        map.on('click', function (ev) {
          draft.pin = { lat: +ev.lngLat.lat.toFixed(5), lng: +ev.lngLat.lng.toFixed(5) }; draft.addr = null;
          if (dm) dm.setLngLat(ev.lngLat); else dm = new maplibregl.Marker({ element: pinEl('draft', false), anchor: 'bottom', offset: [0, 4] }).setLngLat(ev.lngLat).addTo(map);
          document.getElementById('pinTxt').textContent = 'Pin placed (' + draft.pin.lat + ', ' + draft.pin.lng + '). Click the map again to move it.';
          setBad('f-loc', false); document.getElementById('locErr').style.display = 'none'; updateStepper();
        });
      }
      maps[m.id] = map;
      map._upd();
    });
  }

  function counts() {
    return {
      total: reports.length,
      res: reports.filter(function (r) { return r.status === 'resolved'; }).length,
      act: reports.filter(function (r) { return r.status === 'assigned' || r.status === 'progress'; }).length
    };
  }
  function fmtDur(ms) {
    var m = Math.round(ms / 60000);
    if (m < 1) return '<1 min';
    if (m < 60) return m + ' min';
    if (m < 1440) { var h = m / 60; return (h < 10 ? h.toFixed(1) : Math.round(h)) + 'h'; }
    var d = m / 1440; return (d < 10 ? d.toFixed(1) : Math.round(d)) + (Math.round(d * 10) / 10 === 1 ? ' day' : ' days');
  }
  function avgResp() {
    var a = reports.filter(function (r) { return typeof r.respondedAt === 'number' && r.respondedAt >= r.ts; });
    if (!a.length) return null;
    return { ms: a.reduce(function (t, r) { return t + (r.respondedAt - r.ts); }, 0) / a.length, n: a.length };
  }
  function statsHTML() {
    var c = counts(), ar = avgResp();
    return '<div class="stats">' +
      '<div class="stat"><span class="eyebrow">Reports submitted</span><b>' + c.total + '</b><small>' + (c.total ? 'Filed in this session' : 'Nothing filed yet') + '</small></div>' +
      '<div class="stat"><span class="eyebrow">Issues resolved</span><b>' + c.res + '</b><small>' + (c.total ? Math.round(c.res / c.total * 100) + '% resolution rate' : 'Nothing to resolve yet') + '</small></div>' +
      '<div class="stat"><span class="eyebrow">Active projects</span><b>' + c.act + '</b><small>' + (c.act ? 'Crews on the job' : 'No crews dispatched yet') + '</small></div>' +
      '<div class="stat"><span class="eyebrow">Avg. response time</span><b>' + (ar ? fmtDur(ar.ms) : '&mdash;') + '</b><small>' + (ar ? 'Across ' + ar.n + ' responded report' + (ar.n === 1 ? '' : 's') : 'Starts once reports get a response') + '</small></div></div>';
  }
  function nearbyHTML() {
    var c = counts(), ar = avgResp();
    return '<div class="kv"><div><b>' + (c.total - c.res) + '</b><span>Open reports</span></div><div><b>' + c.res + '</b><span>Resolved</span></div>' +
      '<div><b>' + (ar ? fmtDur(ar.ms) : '&mdash;') + '</b><span>Avg. time to first response</span></div><div><b>' + mine + '</b><span>Reports you\'ve filed</span></div></div>';
  }
  function filterChips() {
    var f = [['all', 'All reports'], ['reported', 'Reported'], ['progress', 'In progress'], ['resolved', 'Resolved']];
    return '<div class="chips" role="group" aria-label="Filter reports">' + f.map(function (c) {
      return '<button type="button" class="chip" data-filter="' + c[0] + '" aria-pressed="' + (filter === c[0]) + '">' + c[1] + '</button>';
    }).join('') + '</div>';
  }
  function filtered() {
    return reports.filter(function (r) {
      if (filter === 'all') return true;
      if (filter === 'reported') return r.status === 'reported' || r.status === 'review';
      return r.status === filter;
    });
  }
  function listHTML(clickable) {
    var l = filtered();
    if (!reports.length) return '<div class="empty-state"><h3>No reports yet</h3><p class="muted">Nobody has reported an issue. Be the first and it will show up here.</p><a class="btn primary" href="#report">+ Report an Issue</a></div>';
    if (!l.length) return '<p class="empty">No reports match this filter yet.</p>';
    return '<ul class="reports">' + l.map(function (r) {
      var inner = '<span class="t">' + esc(r.title) + '</span><span class="meta">' + esc(r.loc) + '</span><span class="side">' + pill(r.status) + '<span class="meta">' + esc(ago(r)) + '</span></span>';
      return '<li>' + (clickable
        ? '<button type="button" class="row' + (r.id === selected ? ' sel' : '') + '" data-open="' + r.id + '">' + inner + '</button>'
        : '<div class="row">' + inner + '</div>') + '</li>';
    }).join('') + '</ul>';
  }
  function howHTML() {
    return '<div class="steps3">' +
      '<div class="step"><span class="n">1</span><h3>Drop a pin</h3><p>Snap a photo, drop a pin on the map and add a short note. No account needed to file.</p></div>' +
      '<div class="step"><span class="n">2</span><h3>We route it</h3><p>Directly assigned to the district crew that owns that stretch of road, with a tracking case number.</p></div>' +
      '<div class="step"><span class="n">3</span><h3>Track the fix</h3><p>Live status milestones through to completion and final sign-off.</p></div></div>';
  }
  function trackerHTML(i) {
    return '<div class="tracker' + (i === 4 ? ' resolved' : '') + '">' + STAGES.map(function (s, j) {
      var c = j < i ? 'done' : (j === i ? 'cur' : '');
      return '<div class="tk ' + c + '"><div class="dot">' + (j < i ? '✓' : j + 1) + '</div>' + s + '</div>';
    }).join('') + '</div>';
  }
  function ctaHTML() {
    return '<div class="cta"><div><h3>See something? Say something.</h3><p class="muted">It takes about two minutes, and every report is public on the map so neighbours and crews can track progress.</p></div>' +
      '<div class="btn-row"><a class="btn primary" href="#report">+ Report an Issue</a><a class="btn" href="#map">Browse the map</a></div></div>';
  }

  function home() {
    return '<section class="hero"><span class="eyebrow">City Public Works</span><h1>Spot a pothole or stalled roadwork? Tell us.</h1>' +
      '<p class="lead">RoadWatch sends your report straight to the city crew that owns that street. Drop a pin, add a photo, and track resolution. No phone calls, no hold music.</p>' +
      '<div class="btn-row"><a class="btn primary" href="#report">+ Report an Issue</a><a class="btn" href="#map">Browse the map</a></div></section>' +
      statsHTML() +
      '<div class="grid-2"><div class="panel"><div class="panel-head"><h2>Live map</h2><span class="muted">Nearby activity &amp; crew dispatch</span></div>' + mapSVG(reports) + nearbyHTML() + '</div>' +
      '<div class="panel"><div class="panel-head"><div><h2>Latest community reports</h2><p class="muted">Newest reports appear first</p></div>' + filterChips() + '</div><div data-list>' + listHTML(false) + '</div></div></div>' +
      '<section class="sec"><div><h2>How it works</h2><p class="muted">Three steps from the kerb to a fixed road.</p></div>' + howHTML() + '</section>' + ctaHTML();
  }

  function mapPage() {
    return '<section class="sec" style="margin-top:22px"><div class="panel-head"><div><span class="eyebrow">Live map</span><h2>All reported issues</h2></div>' +
      '<div class="btn-row"><a class="btn" href="#home">&larr; Back</a><a class="btn primary" href="#report">+ Report an Issue</a></div></div>' +
      mapSVG(reports, { big: true }) + '</section>';
  }

  function report() {
    draft = { type: null, pin: null };
    return '<section class="hero" style="padding-bottom:18px"><div class="crumbs"><b>ROADWATCH</b>City Services › Citizen Reporting › 5-Step Workflow</div>' +
      '<h1>Spot a pothole or stalled roadwork? Tell us.</h1><p class="lead">RoadWatch routes community reports directly to the city crew responsible for that street.</p></section>' +
      '<div id="stepper" class="panel" style="margin-bottom:16px"></div>' +
      '<div class="grid-form" id="formArea">' + formHTML() + '</div>';
  }
  function formHTML() {
    return '<div class="panel"><form id="rf" novalidate>' +
      '<div class="field" id="f-type"><label for="issue">1. Select issue</label><select id="issue"><option value="">Choose an issue type</option>' +
      GROUPS.map(function (g) { return '<optgroup label="' + esc(g.cat) + '">' + g.items.map(function (i) { return '<option value="' + esc(i) + '">' + esc(i) + '</option>'; }).join('') + '</optgroup>'; }).join('') +
      '</select><span class="err">Choose the type of issue.</span></div>' +
      '<div class="field" id="f-desc"><label for="desc">3. Add details</label><textarea id="desc" placeholder="What you see, how big it is, how urgent it feels"></textarea><span class="err">Describe the problem in a sentence or two.</span></div>' +
      '<div class="field"><label for="photo">Site photo (optional)</label><input id="photo" type="file" accept="image/*"><span class="hint">Photos are optional and are not saved yet.</span></div>' +
      '<div class="field" id="f-email"><label for="email">Email for status updates</label><input id="email" type="email" placeholder="you@example.com" autocomplete="email"><span class="err" id="emailErr">Enter your email so we can send status updates.</span></div>' +
      '<div class="banner" id="banner" role="alert"></div>' +
      '<button class="btn primary" type="submit" style="justify-self:start">Submit report</button></form></div>' +
      '<div class="panel" id="f-loc"><div class="panel-head"><div><h2>2. Set the location</h2><p class="muted">Search for an address, or click the map to drop a pin.</p></div></div>' +
      '<div class="field addr" id="addr"><label for="addrQ">Search address</label>' +
      '<input id="addrQ" type="text" role="combobox" aria-expanded="false" aria-controls="addrList" aria-autocomplete="list" placeholder="Start typing a street, building or place" autocomplete="off">' +
      '<ul id="addrList" class="addr-list" role="listbox" hidden></ul><span class="hint" id="addrHint"></span></div>' +
      '<div id="pickmap">' + mapSVG(reports, { pick: true }) + '</div><div class="field" style="margin-top:10px"><span class="err" id="locErr">Drop a pin on the map so the right crew can find it.</span><span class="hint" id="pinTxt">No pin placed yet.</span></div></div>';
  }
  function stepperHTML() {
    var d = document.getElementById('desc');
    var done = [!!draft.pin, !!draft.type, !!(d && d.value.trim())];
    var cur = done.indexOf(false); if (cur < 0) cur = 3;
    var names = ['Drop a pin', 'Issue type', 'Photos & details', 'Crew routing', 'Track resolution'];
    return '<div class="tracker">' + names.map(function (n, j) {
      var c = j < 3 ? (done[j] ? 'done' : (j === cur ? 'cur' : '')) : (j === 3 && cur === 3 ? 'cur' : '');
      return '<div class="tk ' + c + '"><div class="dot">' + (c === 'done' ? '✓' : j + 1) + '</div>' + n + '</div>';
    }).join('') + '</div>';
  }
  function updateStepper() { var s = document.getElementById('stepper'); if (s) s.innerHTML = stepperHTML(); }

  function status() {
    var r = byId(selected) || reports[0] || null;
    return '<section class="hero" style="padding-bottom:18px"><span class="eyebrow">Report detail</span><h1>Report detail &amp; status tracking</h1>' +
      '<p class="lead">Follow the fix from reported to resolved. Community issues go directly to city crews without delay.</p></section>' +
      statsHTML() +
      '<div class="grid-2"><div class="panel" id="detail">' + detailHTML(r) + '</div>' +
      '<div class="panel"><div class="panel-head"><div><h2>Latest community reports</h2><p class="muted">Pick one to see where it stands</p></div>' + filterChips() + '</div><div data-list>' + listHTML(true) + '</div></div></div>' +
      '<div class="panel"><div class="panel-head"><h2>Nearby activity &amp; crew dispatch</h2></div>' + nearbyHTML() + '</div>' +
      '<section class="sec"><div><h2>Report status pipeline</h2><p class="muted">Every report moves through the same five stages.</p></div>' + howHTML() + '</section>' + ctaHTML();
  }
  function lookupForm() {
    return '<form id="lookup" class="field" style="margin-top:14px" novalidate><label for="caseId">Look up a case number</label><div class="lookup"><input id="caseId" type="text" placeholder="RW-1001" autocomplete="off"><button class="btn" type="submit">Find case</button></div><span class="err" id="lookErr">No report with that case number. Check the number on your confirmation.</span></form>';
  }
  function detailHTML(r) {
    if (!r) return '<div class="panel-head"><div><span class="eyebrow">No case selected</span><h2 style="margin-top:4px">Nothing to track yet</h2></div></div>' +
      '<p class="muted" style="margin-bottom:12px">Reports you file will show up here with their case number and status.</p>' + mapSVG(reports, {}) + lookupForm();
    return '<div class="panel-head"><div><span class="eyebrow">Case ' + esc(r.id) + '</span><h2 style="margin-top:4px">' + esc(r.title) + '</h2></div>' + pill(r.status) + '</div>' +
      '<p class="muted" style="margin-bottom:10px">' + (r.cat ? esc(r.cat) + ' · ' : '') + esc(r.loc) + ' · Reported ' + esc(ago(r).toLowerCase()) + '</p>' +
      (r.desc ? '<p style="margin-bottom:12px">' + esc(r.desc) + '</p>' : '') +
      trackerHTML(ST[r.status].i) + '<p style="margin-bottom:14px"><b>' + STAGES[ST[r.status].i] + ':</b> <span class="muted">' + NEXT[ST[r.status].i] + '</span></p>' +
      mapSVG(reports, { hl: r.id }) + lookupForm();
  }

  var addrTimer = null, addrReq = 0, addrItems = [], addrActive = -1;
  function addrParts(p) {
    var street = p.street ? (p.housenumber ? p.housenumber + ' ' : '') + p.street : '';
    var first = p.name && p.name !== p.street ? p.name : (street || p.name || '');
    var rest = [first === p.name ? street : '', p.district || p.suburb, p.city || p.county, p.state, p.country].filter(function (x, i, arr) {
      return x && x !== first && arr.indexOf(x) === i;
    }).join(', ');
    return { first: first, rest: rest, full: rest ? first + ', ' + rest : first };
  }
  function addrClose() {
    var l = document.getElementById('addrList'), q = document.getElementById('addrQ');
    if (l) { l.hidden = true; l.innerHTML = ''; }
    if (q) { q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); }
    addrItems = []; addrActive = -1;
  }
  function addrRender() {
    var l = document.getElementById('addrList'), q = document.getElementById('addrQ');
    if (!l || !q) return;
    if (!addrItems.length) { addrClose(); return; }
    l.innerHTML = addrItems.map(function (it, i) {
      return '<li role="option" id="addrOpt' + i + '" data-addr="' + i + '" aria-selected="' + (i === addrActive) + '"' + (i === addrActive ? ' class="act"' : '') + '><b>' + esc(it.first) + '</b><span>' + esc(it.rest) + '</span></li>';
    }).join('');
    l.hidden = false; q.setAttribute('aria-expanded', 'true');
    if (addrActive >= 0) q.setAttribute('aria-activedescendant', 'addrOpt' + addrActive); else q.removeAttribute('aria-activedescendant');
  }
  function addrSearch(q) {
    var hint = document.getElementById('addrHint');
    if (q.length < 3) { addrClose(); if (hint) hint.textContent = ''; return; }
    var my = ++addrReq, c = userPos ? [userPos.lng, userPos.lat] : CENTER;
    if (hint) hint.textContent = 'Searching\u2026';
    fetch('https://photon.komoot.io/api/?limit=6&lang=en&lat=' + c[1] + '&lon=' + c[0] + '&q=' + encodeURIComponent(q))
      .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
      .then(function (j) {
        if (my !== addrReq) return;
        addrItems = (j.features || []).filter(function (f) {
          var g = f && f.geometry && f.geometry.coordinates; return Array.isArray(g) && typeof g[0] === 'number' && typeof g[1] === 'number';
        }).map(function (f) {
          var p = addrParts(f.properties || {}); return { first: p.first, rest: p.rest, full: p.full, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
        }).filter(function (it) { return it.first; });
        addrActive = -1; addrRender();
        if (hint) hint.textContent = addrItems.length ? '' : 'No matching addresses. Try more of the street name, or click the map.';
      })
      .catch(function () { if (my !== addrReq) return; addrClose(); if (hint) hint.textContent = 'Address search is unavailable right now. Click the map to drop a pin instead.'; });
  }
  function addrPick(i) {
    var it = addrItems[i]; if (!it) return;
    draft.pin = { lat: +it.lat.toFixed(5), lng: +it.lng.toFixed(5) }; draft.addr = it.full;
    var q = document.getElementById('addrQ'); if (q) q.value = it.full;
    addrClose(); addrReq++;
    if (pickMap) { pickMap._moved = true; pickMap._placePin([it.lng, it.lat]); pickMap.flyTo({ center: [it.lng, it.lat], zoom: 17, duration: 900 }); }
    document.getElementById('pinTxt').textContent = 'Pin placed at ' + it.full + '. Click the map to adjust it.';
    var hint = document.getElementById('addrHint'); if (hint) hint.textContent = '';
    setBad('f-loc', false); document.getElementById('locErr').style.display = 'none'; updateStepper();
  }

  var animate = true;
  function route(quiet) {
    var h = location.hash.slice(1);
    var v = ['home', 'report', 'status', 'map'].indexOf(h) > -1 || Object.prototype.hasOwnProperty.call(views, h) ? h : 'home';
    app.innerHTML = v === 'home' ? home() : v === 'report' ? report() : v === 'map' ? mapPage() : views[v] ? views[v]() : status(); animate = quiet !== true; mountMaps();
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      if (a.getAttribute('data-nav') === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (v === 'report') updateStepper();
    if (quiet !== true) window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  function refreshList() {
    var h = location.hash.slice(1), box = app.querySelector('[data-list]');
    if (!box) return;
    box.innerHTML = listHTML(h === 'status');
    app.querySelectorAll('[data-filter]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-filter') === filter)); });
  }
  function setBad(id, on) { var e = document.getElementById(id); if (e) e.classList.toggle('bad', on); }

  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-filter]');
    if (t) { filter = t.getAttribute('data-filter'); refreshList(); return; }
    t = e.target.closest('[data-addr]');
    if (t) { addrPick(+t.getAttribute('data-addr')); return; }
    t = e.target.closest('[data-open]');
    if (t) { selected = t.getAttribute('data-open'); document.getElementById('detail').innerHTML = detailHTML(byId(selected)); mountMaps(); refreshList(); return; }
    if (e.target.closest('[data-again]')) { route(); }
  });
  app.addEventListener('input', function (e) {
    if (e.target.id === 'issue') { draft.type = e.target.value || null; setBad('f-type', false); updateStepper(); }
    if (e.target.id === 'desc') { setBad('f-desc', false); updateStepper(); }
    if (e.target.id === 'email') setBad('f-email', false);
    if (e.target.id === 'addrQ') { clearTimeout(addrTimer); var v = e.target.value.trim(); addrTimer = setTimeout(function () { addrSearch(v); }, 300); }
  });
  app.addEventListener('keydown', function (e) {
    if (e.target.id !== 'addrQ') return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && addrItems.length) {
      e.preventDefault(); addrActive = (addrActive + (e.key === 'ArrowDown' ? 1 : -1) + addrItems.length) % addrItems.length; addrRender();
    } else if (e.key === 'Enter') { e.preventDefault(); if (addrItems.length) addrPick(addrActive >= 0 ? addrActive : 0); }
    else if (e.key === 'Escape') addrClose();
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('#addr')) addrClose(); });
  app.addEventListener('submit', function (e) {
    e.preventDefault();
    if (e.target.id === 'lookup') {
      var q = document.getElementById('caseId').value.trim().toUpperCase(), r = byId(q);
      if (r) { selected = r.id; document.getElementById('detail').innerHTML = detailHTML(r); mountMaps(); refreshList(); }
      else document.getElementById('lookErr').parentNode.classList.add('bad');
      return;
    }
    if (e.target.id !== 'rf') return;
    var desc = document.getElementById('desc').value.trim(), email = document.getElementById('email').value.trim();
    var banner = document.getElementById('banner'), locErr = document.getElementById('locErr');
    setBad('f-type', false); setBad('f-desc', false); setBad('f-email', false); banner.classList.remove('show'); locErr.style.display = 'none';
    var emailErr = document.getElementById('emailErr');
    /*form*/
    if (!draft.type || !desc || !email) {
      setBad('f-type', !draft.type); setBad('f-desc', !desc); setBad('f-email', !email);
      emailErr.textContent = 'Enter your email so we can send status updates.';
      banner.textContent = 'The form is incomplete. Fill in the highlighted fields.'; banner.classList.add('show'); return;
    }
    /*valid email*/
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setBad('f-email', true); emailErr.textContent = 'That email address looks wrong. Check it and try again.';
      banner.textContent = 'Invalid email address.'; banner.classList.add('show'); return;
    }
    /*pin location*/
    if (!draft.pin) {
      locErr.style.display = 'block'; banner.textContent = 'No location pinned. Click the map to drop a pin.'; banner.classList.add('show'); return;
    }
    var id = 'RW-' + (nextId++); mine++;
    reports.unshift({ id: id, title: draft.type, type: draft.type, cat: CAT[draft.type], desc: desc, loc: draft.addr || ('Pinned at ' + draft.pin.lat.toFixed(4) + ', ' + draft.pin.lng.toFixed(4)), status: 'reported', ts: Date.now(), lat: draft.pin.lat, lng: draft.pin.lng });
    selected = id; save();
    document.getElementById('formArea').innerHTML = '<div class="ok" style="grid-column:1/-1"><span class="eyebrow">Report received</span><h2>Thank you. Your report is live.</h2>' +
      '<div class="case">' + id + '</div><p class="muted">We will send status updates to ' + esc(email) + '. Your report is now on the community map and with the dispatch queue.</p>' +
      mapSVG(reports, { hl: id }) + '<div class="btn-row"><a class="btn primary" href="#status">Track the fix</a><button class="btn" type="button" data-again="1">Report another issue</button></div></div>';
    mountMaps(); document.getElementById('stepper').innerHTML = trackerHTML(0);
    window.scrollTo(0, 0);
  });

  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    load();
    if (location.hash.slice(1) === 'report') return;
    var ae = document.activeElement;
    if (ae && app.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    route(true);
  });

  var views = {};
  window.RoadWatch = {
    views: views,
    render: function () { route(true); },
    list: function () { return reports.slice(); },
    select: function (id) { selected = id; },
    ago: ago, esc: esc, pill: pill,
    statuses: ST,
    current: function () { return byId(selected) || reports[0] || null; },
    setStatus: function (id, s) { var r = byId(id); if (!r || !ST[s]) return false; r.status = s; if (s !== 'reported' && typeof r.respondedAt !== 'number') r.respondedAt = Date.now(); save(); route(true); return true; },
    remove: function (id) {
      var n = reports.length; reports = reports.filter(function (r) { return r.id !== id; });
      if (reports.length === n) return false;
      if (selected === id) selected = null;
      save(); route(true); return true;
    },
    avgResponse: function () { var x = avgResp(); return x ? fmtDur(x.ms) : '\u2014'; }
  };

  load();
  route();
})();
