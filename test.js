/* Core-logic tests for fuel-log-pwa. No dependencies.
 * Run: node test.js   (from this directory)
 * The DOM layer is browser-only; these tests cover the pure logic
 * that the UI calls, with fixed dates so results never drift. */
'use strict';
var app = require('./app.js');

var passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('ok   - ' + name); }
  else { failed++; console.log('FAIL - ' + name); }
}
function throws(name, fn) {
  try { fn(); check(name, false); }
  catch (e) { check(name + ' (' + e.message + ')', true); }
}

function memAdapter() {
  var d = {};
  return {
    getItem: function (k) { return d.hasOwnProperty(k) ? d[k] : null; },
    setItem: function (k, v) { d[k] = String(v); },
    removeItem: function (k) { delete d[k]; }
  };
}

/* --- dates + rounding --- */
check('isDateISO accepts a real date', app.isDateISO('2026-11-24') === true);
check('isDateISO rejects Feb 30', app.isDateISO('2026-02-30') === false);
check('isDateISO rejects garbage', app.isDateISO('not a date') === false);
check('isDateISO rejects a bare year', app.isDateISO('2026') === false);
check('round2 rounds half cents up (10.999 -> 11.00)', app.round2(10.999) === 11);
check('round2 keeps exact cents', app.round2(15.56) === 15.56);
check('round1 rounds MPG to one decimal', app.round1(43.023) === 43 && app.round1(45.15) === 45.2);
check('fmtMoney shows two decimals', app.fmtMoney(16.5) === '$16.50');
check('fmtMpg shows one decimal, dash for null', app.fmtMpg(43) === '43.0' && app.fmtMpg(null) === '—');
check('fmtCostPerMile shows three decimals', app.fmtCostPerMile(0.107) === '$0.107 / mi');

/* --- validation --- */
(function () {
  var s = app.emptyStore();
  throws('fill-up with no bike rejected', function () {
    app.addFillup(s, { bike_key: '', date: '2026-11-01', odometer: 42000, gallons: 4, price_per_gal: 4 });
  });
  throws('fill-up with a bad date rejected', function () {
    app.addFillup(s, { bike_key: 'b1', date: '2026-02-30', odometer: 42000, gallons: 4, price_per_gal: 4 });
  });
  throws('zero gallons rejected', function () {
    app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 0, price_per_gal: 4 });
  });
  throws('negative gallons rejected', function () {
    app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: -2, price_per_gal: 4 });
  });
  throws('zero price rejected', function () {
    app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4, price_per_gal: 0 });
  });
  throws('negative odometer rejected', function () {
    app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: -5, gallons: 4, price_per_gal: 4 });
  });
  throws('fractional odometer rejected', function () {
    app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000.5, gallons: 4, price_per_gal: 4 });
  });
  var f = app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4.3, price_per_gal: 3.95 });
  check('total is computed, never typed (4.3 x 3.95 = 16.99)', f.total === 16.99);
  check('station defaults to empty, partial defaults false', f.station === '' && f.partial === false);
})();

/* --- MPG: first fill-up, second fill-up, partial chain --- */
(function () {
  var s = app.emptyStore();
  var rows = app.fillupRows(s, 'b1');
  check('no fill-ups, no rows', rows.length === 0);
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4.0, price_per_gal: 4.00 });
  rows = app.fillupRows(s, 'b1');
  check('first fill-up has no MPG', rows[0].mpg === null && rows[0].miles === null);
  check('first fill-up says why', rows[0].mpgNote.indexOf('first fill-up') === 0);
  var s2 = app.emptyStore();
  app.addFillup(s2, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4.0, price_per_gal: 4.00 });
  app.addFillup(s2, { bike_key: 'b1', date: '2026-11-08', odometer: 42180, gallons: 4.2, price_per_gal: 3.90 });
  var r2 = app.fillupRows(s2, 'b1');
  check('second fill-up MPG is miles / gallons (180 / 4.2 = 42.9)',
    r2[0].mpg === 42.9 && r2[0].miles === 180);
  check('rows come newest first', r2[0].date === '2026-11-08' && r2[1].date === '2026-11-01');
})();
(function () {
  /* Partial fill: no MPG on itself, none on the next one, chain
   * resumes on the fill-up after two consecutive full tanks. */
  var s = app.emptyStore();
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4.0, price_per_gal: 4.00 });
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-08', odometer: 42180, gallons: 4.2, price_per_gal: 3.90 });
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-10', odometer: 42250, gallons: 2.0, price_per_gal: 3.90, partial: true });
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-15', odometer: 42420, gallons: 4.1, price_per_gal: 3.85 });
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-22', odometer: 42600, gallons: 4.0, price_per_gal: 3.95 });
  var rows = app.fillupRows(s, 'b1');
  var byDate = {};
  rows.forEach(function (r) { byDate[r.date] = r; });
  check('partial fill has no MPG', byDate['2026-11-10'].mpg === null);
  check('fill-up after a partial has no MPG', byDate['2026-11-15'].mpg === null);
  check('chain resumes after two full tanks (180 / 4.0 = 45.0)',
    byDate['2026-11-22'].mpg === 45.0 && byDate['2026-11-22'].miles === 180);
  check('partial still counts its miles', byDate['2026-11-10'].miles === 70);
  var st = app.bikeStats(s, 'b1');
  check('totals still count partials (gallons 18.3, cost 71.76)',
    st.totalGallons === 18.3 && st.totalCost === 71.76);
  check('running average uses full-to-full segments only (360 mi / 8.2 gal = 43.9)',
    st.avgMpg === 43.9);
  check('total miles is last minus first odometer (600)',
    st.totalMiles === 600);
  check('cost per mile is total cost / total miles (71.76 / 600 = 0.12)',
    st.costPerMile === 0.12);
})();

/* --- backfilled entries slot into odometer order --- */
(function () {
  var s = app.emptyStore();
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-08', odometer: 42180, gallons: 4.2, price_per_gal: 3.90 });
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4.0, price_per_gal: 4.00 });
  var rows = app.fillupRows(s, 'b1');
  check('backfilled earlier fill-up still gets its MPG from the sort',
    rows[0].mpg === 42.9 && rows[1].mpg === null);
})();

/* --- per-bike isolation --- */
(function () {
  var s = app.emptyStore();
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4.0, price_per_gal: 4.00 });
  app.addFillup(s, { bike_key: 'b1', date: '2026-11-08', odometer: 42180, gallons: 4.2, price_per_gal: 3.90 });
  app.addFillup(s, { bike_key: 'b2', date: '2026-11-02', odometer: 60000, gallons: 3.3, price_per_gal: 3.89 });
  check('other bike has no rows on b1', app.fillupRows(s, 'b1').length === 2);
  check('b2 first fill-up has no MPG', app.fillupRows(s, 'b2')[0].mpg === null);
  var all = app.allBikeStats(s);
  check('all-bikes totals add up (3 fill-ups, 11.5 gal, $45.22)',
    all.fillups === 3 && all.totalGallons === 11.5 && all.totalCost === 45.22);
  check('all-bikes average uses raw segments, not averaged averages',
    all.avgMpg === 42.9);
})();

/* --- ids follow the bike-log rule: highest suffix + 1 --- */
(function () {
  var s = app.emptyStore();
  var a = app.addFillup(s, { bike_key: 'b1', date: '2026-11-01', odometer: 42000, gallons: 4, price_per_gal: 4 });
  var b = app.addFillup(s, { bike_key: 'b1', date: '2026-11-02', odometer: 42100, gallons: 4, price_per_gal: 4 });
  check('ids mint f1, f2', a.id === 'f1' && b.id === 'f2');
  app.deleteFillup(s, 'f2');
  var c = app.addFillup(s, { bike_key: 'b1', date: '2026-11-03', odometer: 42200, gallons: 4, price_per_gal: 4 });
  check('id after delete of the highest is not reused', c.id === 'f3');
  check('delete of an unknown id returns false', app.deleteFillup(s, 'f99') === false);
})();

/* --- duplicate detection (the sample loader's guard) --- */
(function () {
  var s = app.sampleStore();
  check('hasFillup spots a sample row', app.hasFillup(s, 'b1', '2026-11-24', 43005) === true);
  check('hasFillup says no for a new reading', app.hasFillup(s, 'b1', '2026-11-25', 43190) === false);
  check('hasFillup is per-bike', app.hasFillup(s, 'b2', '2026-11-24', 43005) === false);
})();

/* --- import validation --- */
(function () {
  var good = app.sampleStore();
  var round = app.validateImport(JSON.parse(JSON.stringify(good)));
  check('sample store validates', round.fillups.length === 6);
  throws('garbage JSON object rejected', function () { app.validateImport({ nope: true }); });
  throws('fill-ups must be an array', function () { app.validateImport({ fillups: 'nope' }); });
  throws('fill-up with zero gallons rejected on import', function () {
    var bad = JSON.parse(JSON.stringify(good));
    bad.fillups[0].gallons = 0;
    app.validateImport(bad);
  });
  throws('fill-up with a bad date rejected on import', function () {
    var bad = JSON.parse(JSON.stringify(good));
    bad.fillups[0].date = '2026-13-01';
    app.validateImport(bad);
  });
  /* Fill-ups pointing at a bike the shared roster doesn't have yet
   * still load — they show under their roster key until that bike is
   * added. The roster lives outside this store, so rejecting them
   * would break export/import across devices. */
  var alien = JSON.parse(JSON.stringify(good));
  alien.fillups[0].bike_key = 'b9';
  var loaded = app.validateImport(alien);
  check('fill-up for an unknown roster key still imports',
    loaded.fillups.some(function (f) { return f.bike_key === 'b9'; }));
  check('import re-mints ids in sequence', loaded.fillups[0].id === 'f1');
})();

/* --- sample store: the numbers the UI will show --- */
(function () {
  var s = app.sampleStore();
  check('sample has 6 fill-ups on b1', s.fillups.length === 6 && s.fillups.every(function (f) { return f.bike_key === 'b1'; }));
  var st = app.bikeStats(s, 'b1');
  check('sample totals: 24.9 gal, $97.23, 905 mi',
    st.totalGallons === 24.9 && st.totalCost === 97.23 && st.totalMiles === 905);
  check('sample running average is 43.7 MPG', st.avgMpg === 43.7);
  check('sample cost per mile is $0.107', st.costPerMile === 0.107);
  check('sample spans Oct 20 to Nov 24', st.firstDate === '2026-10-20' && st.lastDate === '2026-11-24');
  var rows = app.fillupRows(s, 'b1');
  var byDate = {};
  rows.forEach(function (r) { byDate[r.date] = r; });
  check('sample Oct 27 MPG is 43.0', byDate['2026-10-27'].mpg === 43.0);
  check('sample Nov 3 MPG is 45.1', byDate['2026-11-03'].mpg === 45.1);
  check('sample partial (Nov 10) has no MPG', byDate['2026-11-10'].mpg === null);
  check('sample Nov 17 has no MPG (previous was partial)', byDate['2026-11-17'].mpg === null);
  check('sample Nov 24 MPG is 43.0', byDate['2026-11-24'].mpg === 43.0);
  check('sample has exactly one partial', s.fillups.filter(function (f) { return f.partial; }).length === 1);
  check('sample prices are example prices only — no invented totals',
    s.fillups.every(function (f) { return f.total === app.round2(f.gallons * f.price_per_gal); }));
})();

/* --- export --- */
(function () {
  var s = app.sampleStore();
  var exp = app.bikeFuelExport(s, 'b1');
  check('export names the bike key and carries 6 fill-ups, oldest first',
    exp.bike_key === 'b1' && exp.fillups.length === 6 && exp.fillups[0].date === '2026-10-20');
  check('export carries the computed stats', exp.stats.avgMpg === 43.7 && exp.stats.totalCost === 97.23);
  check('export fill-ups carry their MPG', exp.fillups[1].mpg === 43.0 && exp.fillups[0].mpg === null);
  var text = app.bikeFuelText(s, 'b1', '1995 Fat Boy');
  check('text export names the bike', text.indexOf('Fuel log — 1995 Fat Boy') === 0);
  check('text export shows the summary line',
    text.indexOf('6 fill-ups — 905 mi — 24.90 gal — $97.23 — avg 43.7 MPG — $0.107 / mi') >= 0);
  check('text export states the MPG rule', text.indexOf('MPG = miles since the previous fill-up') >= 0);
  check('text export ends with a newline', text.slice(-1) === '\n');
  check('export for an unknown bike is empty',
    app.bikeFuelExport(s, 'b99').fillups.length === 0);
})();
check('export filename slugs the bike name',
  app.exportFilename('1995 Fat Boy', 'json') === 'fuel-log-1995-fat-boy-fillups.json');
check('export filename handles odd characters',
  app.exportFilename("Josh's Fat Boy!", 'txt') === 'fuel-log-josh-s-fat-boy-fillups.txt');
check('export filename falls back to bike for an empty name',
  app.exportFilename('', 'json') === 'fuel-log-bike-fillups.json');

/* --- bike-profile-first: ONE demo Fat Boy, removable, no other
 * demo profiles; picker is data-driven off the roster --- */
(function () {
  var mem = memAdapter();
  var prof = app.BikeProfile.create(mem);
  var list = prof.listBikes();
  check('roster seeds exactly one bike: the demo Fat Boy', list.length === 1 &&
    list[0].key === 'b1' && list[0].name === '1995 Harley-Davidson Fat Boy (demo)');
  check('demo is labelled demo and carries generic cited carb baseline',
    /\(demo\)$/.test(list[0].name) && list[0].carb === 'Keihin CV40' &&
    list[0].carbFacts.mainJet === '170' && list[0].carbFacts.pilotJet === '42');
  check('unknown roster key returns null, never a wrong bike',
    prof.getBike('b99') === null);
  var key = prof.addBike({ name: '2020 Test Bike', year: 2020, model: 'Test' });
  check('adding a bike mints b4 (b2/b3 stay spent), never reuses', key === 'b4');
  check('demo is removable', prof.removeBike('b1') === true &&
    prof.listBikes().length === 1 && prof.getBike('b1') === null);
  var prof2 = app.BikeProfile.create(mem);
  check('removed demo does not reseed on reload', prof2.listBikes().length === 1 &&
    prof2.getBike('b1') === null);
  var fs = require('fs');
  var html = fs.readFileSync(__dirname + '/index.html', 'utf8');
  var js = fs.readFileSync(__dirname + '/app.js', 'utf8');
  check('first screen starts with the bike picker + browse-all path',
    html.indexOf('id="bike-picker"') >= 0 && html.indexOf('Start with your bike') >= 0 &&
    js.indexOf('All bikes — browse everything') >= 0 &&
    js.indexOf('SELECTED_BIKE_KEY') >= 0);
  check('no other demo profiles in app or page copy',
    !/Softail|Knucklehead|Challenger/.test(html) && !/Softail|Knucklehead|Challenger/.test(js));
})();


/* --- sweep regressions: per-bike export round-trip, corrupt-store
 * quarantine, monotonic ids, SW cache scope --- */
(function () {
  var sample = app.sampleStore();
  var exp = app.bikeFuelExport(sample, 'b1');
  var restored = app.validateImport(JSON.parse(JSON.stringify(exp)));
  check('per-bike export re-imports with bike_key on every item',
    restored.fillups.length === exp.fillups.length && restored.fillups.length > 0 &&
    restored.fillups.every(function (x) { return x.bike_key === 'b1'; }));
  var mem = memAdapter();
  mem.setItem(app.STORAGE_KEY, '{corrupt');
  var loaded = app.loadStoreFrom(mem);
  check('corrupt store is quarantined, not silently wiped',
    !!loaded.error && loaded.corruptKey === app.STORAGE_KEY + '.corrupt' &&
    mem.getItem(loaded.corruptKey) === '{corrupt' && loaded.store.fillups.length === 0);
  mem.setItem(app.STORAGE_KEY, JSON.stringify(loaded.store));
  check('the next save does not destroy the quarantine',
    mem.getItem(app.STORAGE_KEY + '.corrupt') === '{corrupt');
  mem.setItem(app.STORAGE_KEY, JSON.stringify({ fillups: [{ bike_key: 'b1' }] }));
  var loaded2 = app.loadStoreFrom(mem);
  check('a second, different corrupt value quarantines under a timestamp suffix',
    !!loaded2.error && loaded2.corruptKey.indexOf(app.STORAGE_KEY + '.corrupt.') === 0 &&
    mem.getItem(app.STORAGE_KEY + '.corrupt') === '{corrupt' &&
    mem.getItem(loaded2.corruptKey) === JSON.stringify({ fillups: [{ bike_key: 'b1' }] }));
  var s2 = app.sampleStore();
  app.deleteFillup(s2, 'f6');
  var backup = app.validateImport(JSON.parse(JSON.stringify(s2)));
  check('id counter survives a backup round-trip (no reuse after delete)',
    backup.next_id === 7 && app.nextFillupId(backup) === 'f7');
  var sw = require('fs').readFileSync(__dirname + '/sw.js', 'utf8');
  check('service worker deletes only its own cache prefix (v13)',
    sw.indexOf("CACHE_PREFIX + 'v13'") >= 0 &&
    sw.indexOf('k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE') >= 0);
  check('LICENSE, NOTICE.md, and non-affiliation disclaimer ship',
    require('fs').readFileSync(__dirname + '/LICENSE', 'utf8').indexOf('MIT License') === 0 &&
    require('fs').readFileSync(__dirname + '/NOTICE.md', 'utf8').indexOf('SIL Open Font License 1.1') >= 0 &&
    require('fs').readFileSync(__dirname + '/index.html', 'utf8')
      .indexOf('Not affiliated with or endorsed by Harley-Davidson') >= 0);
  check('styles.css embeds self-hosted fonts (precached with shell)',
    (require('fs').readFileSync(__dirname + '/styles.css', 'utf8')
      .match(/data:font\/woff2;base64,/g) || []).length === 2 &&
    sw.indexOf("'./styles.css'") >= 0);
  check('no Google Fonts request (self-hosted)',
    require('fs').readFileSync(__dirname + '/index.html', 'utf8')
      .indexOf('fonts.googleapis.com') < 0 &&
    require('fs').readFileSync(__dirname + '/index.html', 'utf8')
      .indexOf('fonts.gstatic.com') < 0);
})();

/* --- sweep regressions: edit fill-up + phantom-MPG guard --- */
(function () {
  var s = app.emptyStore();
  var a = app.addFillup(s, { bike_key: 'b1', date: '2026-01-01', odometer: 100, gallons: 2, price_per_gal: 4, station: 'QT', partial: false, notes: '' });
  var edited = app.updateFillup(s, a.id, { odometer: 120, gallons: 2.5 });
  check('edit fill-up keeps id, recomputes total, keeps unnamed fields',
    edited.id === a.id && edited.odometer === 120 && edited.total === 10 && edited.station === 'QT');
  check('edit of an unknown fill-up returns null', app.updateFillup(s, 'f99', { gallons: 3 }) === null);
  check('getFillup finds the edited fill-up', app.getFillup(s, a.id).odometer === 120);
  var p = app.emptyStore();
  app.addFillup(p, { bike_key: 'b1', date: '2026-01-01', odometer: 100, gallons: 2, price_per_gal: 4 });
  app.addFillup(p, { bike_key: 'b1', date: '2026-01-02', odometer: 100, gallons: 2, price_per_gal: 4 });
  app.addFillup(p, { bike_key: 'b1', date: '2026-01-03', odometer: 90, gallons: 2, price_per_gal: 4 });
  var rows = app.fillupRows(p, 'b1');
  check('backfilled lower odometer produces no phantom MPG',
    rows.every(function (r) { return r.mpg === null; }) &&
    rows.some(function (r) { return r.mpgNote.indexOf('out of order') >= 0; }));
  check('phantom segments stay out of the running average',
    app.bikeStats(p, 'b1').avgMpg === null);
})();


/* --- Dec 20, 2026 sweep: odometer sanity guards --- */
(function () {
  var s = app.emptyStore();
  app.addFillup(s, { bike_key: 'b1', date: '2026-01-01', odometer: 10000, gallons: 4, price_per_gal: 4 });
  check('guard warns odometer backwards',
    app.odometerWarnings(s, { bike_key: 'b1', date: '2026-01-10', odometer: 9000, gallons: 4 }).length >= 1);
  check('guard warns absurd MPG',
    app.odometerWarnings(s, { bike_key: 'b1', date: '2026-01-10', odometer: 11000, gallons: 4 }).some(function (w) { return w.includes('MPG'); }));
  check('guard quiet on a normal fill-up',
    app.odometerWarnings(s, { bike_key: 'b1', date: '2026-01-10', odometer: 10180, gallons: 4 }).length === 0);
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
