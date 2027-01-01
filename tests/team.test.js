// Run: node tests/team.test.js  (also run by scripts/check.sh)
// Team settings: the RedHawks sheet (no Settings tab) keeps its names, color and layout, and a made-up
// team ("Lakeport Herons") can be set up from a blank sheet with the sheet menu and the Settings tab only.
var fs = require('fs'), path = require('path'), vm = require('vm');
var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');
var html = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.html'), 'utf8');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }

/* ---------- a small fake Google Sheet ---------- */
function Sheet(name, rows) { this.name = name; this.cells = []; var me = this; (rows || []).forEach(function (r, i) { r.forEach(function (v, j) { me.put(i + 1, j + 1, v); }); }); }
Sheet.prototype.put = function (r, c, v) { (this.cells[r] = this.cells[r] || [])[c] = v; };
Sheet.prototype.raw = function (r, c) { var v = (this.cells[r] || [])[c]; return v === undefined ? '' : v; };
Sheet.prototype.val = function (r, c) {
  var v = this.raw(r, c);
  if (typeof v === 'string' && v.charAt(0) === '=') {              // =Staff!B2 style only
    var m = v.match(/^=(\w+)!([A-Z])(\d+)$/); var o = m && SS.getSheetByName(m[1]);
    return o ? o.val(+m[3], m[2].charCodeAt(0) - 64) : '#REF!';
  }
  return v;
};
Sheet.prototype.getName = function () { return this.name; };
Sheet.prototype.getMaxRows = function () { return Math.max(100, this.cells.length); };
Sheet.prototype.getMaxColumns = function () { return 60; };
Sheet.prototype.insertColumnsAfter = function () {};
Sheet.prototype.getLastRow = function () { for (var r = this.cells.length - 1; r > 0; r--) if ((this.cells[r] || []).some(function (v) { return v !== '' && v !== undefined; })) return r; return 0; };
Sheet.prototype.getRange = function (r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); };
function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
Range.prototype.map = function (fn) { var o = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); o.push(row); } return o; };
Range.prototype.getValues = function () { var sh = this.sh; return this.map(function (r, c) { return sh.val(r, c); }); };
Range.prototype.getDisplayValues = function () { return this.getValues().map(function (row) { return row.map(String); }); };
Range.prototype.getFormulas = function () { var sh = this.sh; return this.map(function (r, c) { var v = sh.raw(r, c); return typeof v === 'string' && v.charAt(0) === '=' ? v : ''; }); };
Range.prototype.getValue = function () { return this.sh.val(this.r, this.c); };
Range.prototype.setValues = function (v) {
  if (v.length !== this.nr || v[0].length !== this.nc) throw new Error('setValues size mismatch on ' + this.sh.name);
  for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, v[i][j]);
  return this;
};
Range.prototype.setFormulas = Range.prototype.setValues;
Range.prototype.setValue = function (v) { this.sh.put(this.r, this.c, v); return this; };
function Spreadsheet(id) { this.id = id; this.sheets = []; }
Spreadsheet.prototype.add = function (n, rows) { var s = new Sheet(n, rows); this.sheets.push(s); return s; };
Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
Spreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
Spreadsheet.prototype.insertSheet = function (n) { return this.add(n, []); };
Spreadsheet.prototype.getId = function () { return this.id; };
Spreadsheet.prototype.getSpreadsheetTimeZone = function () { return 'America/Chicago'; };
Spreadsheet.prototype.toast = function () {};
function dump(ss) { return JSON.stringify(ss.sheets.map(function (s) { return [s.name, s.cells]; })); }

var SS = null, PROPS = { ADMIN_PIN: '4821' };
function load() {
  var box = {
    module: { exports: {} },
    SpreadsheetApp: { getActive: function () { return SS; }, getUi: function () { throw new Error('no UI in tests'); } },
    PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return PROPS[k] || null; } }; } },
    LockService: { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } },
    Utilities: { formatDate: function (d, tz) { return new Date(d.toLocaleString('en-US', { timeZone: tz })).toISOString().slice(0, 10); } }
  };
  vm.runInNewContext(src, box);
  return box;
}

/* ---------- render App.html the way HtmlService does (enough for these pages) ---------- */
function render(vars, noEscape) {
  var js = 'var __o = "";', re = /<\?(!?=)?([\s\S]*?)\?>/g, last = 0, m;
  function esc(s) { if (noEscape) return String(s); return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  while ((m = re.exec(html))) {
    js += '__o += ' + JSON.stringify(html.slice(last, m.index)) + ';';
    js += m[1] === '=' ? '__o += __esc(' + m[2] + ');' : m[1] === '!=' ? '__o += (' + m[2] + ');' : m[2];
    last = re.lastIndex;
  }
  js += '__o += ' + JSON.stringify(html.slice(last)) + '; return __o;';
  var names = Object.keys(vars);
  return Function.apply(null, names.concat(['__esc', js])).apply(null, names.map(function (k) { return vars[k]; }).concat([esc]));
}

/** What the page's scripts read from the <html> attributes, decoded the way a browser does. */
function pageData(page) {
  var tag = page.match(/<html([^>]*)>/)[1], out = {};
  tag.replace(/data-([\w-]+)="([^"]*)"/g, function (_, k, v) {
    v = v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    out[k] = decodeURIComponent(v);
  });
  out.team = JSON.parse(out.team || '{}');
  return out;
}

// No value from the server is printed inside a <script> or <style> block: Google doesn't say what its
// escaping does there. Values go in <html> attributes, URL-encoded, so escaped or not they read the same.
(html.match(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g) || []).forEach(function (b) {
  check(!/<\?!?=/.test(b), 'a printing scriptlet is inside a script or style block: ' + (b.match(/<\?!?=[^?]*\?>/) || [''])[0]);
});
(function () {
  var team = { team: "O'Brien \"Bay\" <Sox> & Co", appName: 'A & B', staffTitle: 'S', menuName: 'M', manager: "D'Arcy", color: '#123456' };
  ['admin', 'staff'].forEach(function (mode) {
    var vars = { mode: mode, appUrl: 'https://script.google.com/macros/s/x/exec?a=1&b=2', team: team };
    var a = pageData(render(vars)), b = pageData(render(vars, true));
    check(JSON.stringify(a) === JSON.stringify(b), mode + ' page reads different values with and without escaping');
    check(a.mode === mode && a['app-url'] === vars.appUrl && JSON.stringify(a.team) === JSON.stringify(team), mode + ' page values did not survive the trip');
  });
})();

/* ======================= 1. RedHawks sheet, no Settings tab ======================= */
function redhawksSheet() {
  var ss = new Spreadsheet('rh');
  ss.add('Staff', [['Name', 'Group', 'Home spot', 'Locked to home spot', 'Can work', "Won't work", 'Prefers', 'Phone'],
    ['Pat Example', 'Owners', 'Kona', 'Yes', '', '', '', '701-555-0101'], ['Sam Sample', 'Alternates', '', 'No', 'Beer', '', '', '701-555-0102']]);
  ss.add('Spots', [['Spot', 'Area', 'Role needed', 'Staff needed', 'When'], ['Kona', 'Beer stands', 'Beer', '1', 'Every game'],
    ['Picnic', 'Party decks', 'Beer', '1', 'Party deck']]);
  ss.add('Games', [['Date', 'First pitch', 'Staff report', 'Opponent / promotion'], ['Fri 5/22/2026', '7:02 PM', '5:02 PM', 'KC']]);
  var sched = [['', '', 'Date', '5/22'], [], [], [], [], ['', '', 'Picnic', ''], [], [], ['', '', 'Open spots'], ['Group', 'Name', 'Home spot', '5/22'],
    ['=Staff!B2', '=Staff!A2', '=Staff!C2', ''], ['=Staff!B3', '=Staff!A3', '=Staff!C3', '']];
  ss.add('Schedule', sched);
  ss.add('Availability', [['Name', 'Group', 'Home spot', '5/22'], ['=Staff!A2', '', '', 'Y'], ['=Staff!A3', '', '', 'Y']]);
  return ss;
}
SS = redhawksSheet();
var B = load();
var rh = B.team_(SS);
var want = { team: 'RedHawks', appName: 'RedHawks F&B Scheduler', staffTitle: 'RedHawks Food & Beverage', menuName: 'RedHawks Scheduler',
  staffTab: 'RedHawks Staff', manager: 'Will', color: '#b3112b', timeZone: '', reportMinutes: null, deckRows: 3 };
Object.keys(want).forEach(function (k) { check(rh[k] === want[k], 'RedHawks ' + k + ' should be ' + JSON.stringify(want[k]) + ', got ' + JSON.stringify(rh[k])); });
check(JSON.stringify(B.CFG.SCHED_DECK_ROWS) === '[6,7,8]' && B.CFG.SCHED_OPEN_ROW === 9 && B.CFG.SCHED_FIRST_STAFF_ROW === 11, 'RedHawks Schedule rows moved');
check(B.managerWord_() === 'Will', 'RedHawks staff messages should still say Will');
var m = B.load_();
check(m.staff.length === 2 && m.decks.picnic && m.gameRows[0][2] === '5:02 PM', 'RedHawks sheet did not load as before');
var page = render({ mode: 'admin', appUrl: '', team: B.teamPublic_(rh) });
check(page.indexOf('<h1>RedHawks F&amp;B Scheduler</h1>') > 0 && page.indexOf('--red: #b3112b;') > 0 && pageData(page).team.color === '#b3112b', 'RedHawks manager page lost its title or color');
check(render({ mode: 'staff', appUrl: '', team: B.teamPublic_(rh) }).indexOf('<h1>RedHawks Food &amp; Beverage</h1>') > 0, 'RedHawks staff page lost its title');

// Setup on the RedHawks sheet: only a Settings tab (holding today's values) is added; nothing else changes.
var before = dump(SS);
var lines = B.setupTeam_(SS);
var after = JSON.parse(dump(SS));
check(SS.sheets.length === 6 && SS.getSheetByName('Settings'), 'setup on the RedHawks sheet should add only Settings');
check(JSON.stringify(after.filter(function (s) { return s[0] !== 'Settings'; })) === before, 'setup changed a RedHawks tab');
check(/Nothing to add|Added the Settings tab/.test(lines.join(' ')), 'setup message: ' + lines.join(' | '));
B.TEAM_ = null;
var rh2 = load().team_(SS);
Object.keys(want).forEach(function (k) { check(rh2[k] === want[k], 'RedHawks with its new Settings tab: ' + k + ' changed to ' + JSON.stringify(rh2[k])); });

/* ======================= 2. settings checks (pure) ======================= */
var t = B.teamFrom_({ team: 'Lakeport Herons', color: 'red; background:url(x)', deckRows: '40', reportMinutes: 'soon' });
check(t.color === '#b3112b' && t.deckRows === 3 && t.reportMinutes === null, 'bad settings should fall back to defaults');
check(t.appName === 'Lakeport Herons F&B Scheduler' && t.manager === '', 'derived names for a new team');
var plain = B.teamFrom_({});
check(plain.appName === 'F&B Scheduler' && plain.menuName === 'Scheduler', 'no team name: plain titles');
[['7:05 PM', 120, '5:05 PM'], ['1:05 PM', 90, '11:35 AM'], ['12:00 PM', 30, '11:30 AM'], ['19:05', 60, '6:05 PM'], ['TBD', 60, ''], ['12:30 AM', 60, '11:30 PM']]
  .forEach(function (c) { check(B.reportFor_(c[0], c[1]) === c[2], 'report time for ' + c[0] + ' - ' + c[1] + ' min: got ' + B.reportFor_(c[0], c[1])); });

/* ======================= 3. a made-up team from a blank sheet ======================= */
SS = new Spreadsheet('herons');
var H = load();
var out1 = H.setupTeam_(SS).join(' ');
['Settings', 'Staff', 'Spots', 'Games'].forEach(function (n) { check(SS.getSheetByName(n), 'first run should add ' + n); });
check(!SS.getSheetByName('Schedule') && /run .*again/.test(out1), 'first run should ask for the tabs to be filled in first: ' + out1);
var set = SS.getSheetByName('Settings');
function setting(name, value) {
  for (var r = 2; r <= set.getLastRow(); r++) if (set.raw(r, 1) === name) { set.put(r, 2, value); return; }
  throw new Error('no setting ' + name);
}
check(set.raw(2, 1) === 'Team name' && set.raw(2, 2) === '', 'a new team should start with a blank team name, not RedHawks');
setting('Team name', 'Lakeport Herons'); setting('Manager first name', 'Casey'); setting('Main color', '#12627a');
setting('Time zone', 'America/New_York'); setting('Staff report (minutes before first pitch)', '90');
var spots = SS.getSheetByName('Spots');
[['Harbor Taps', 'Concourse beer', 'Beer', '1', 'Every game'], ['Conc. Till 1', 'Concessions', 'Till', '1', 'Every game'],
  ['Food Runner', 'Concessions', 'Runner', '2', 'Every game'], ['Lighthouse Deck', 'Party decks', 'Beer', '1', 'Party deck'],
  ['Boardwalk Patio', 'Party decks', 'Beer', '1', 'Party deck'], ['Picnic Lawn', 'Party decks', 'Beer', '1', 'Party deck'],
  ['Bullpen Deck', 'Party decks', 'Beer', '1', 'Party deck']].forEach(function (r, k) { r.forEach(function (v, j) { spots.put(k + 2, j + 1, v); }); });
var staff = SS.getSheetByName('Staff');
[['Avery Dunmore', 'Beer stands', 'Harbor Taps', 'Yes', 'Beer', '', '', '555-0101'], ['Brooke Galloway', 'Alternates', '', 'No', 'Beer', '', '', '555-0102'],
  ['Carmen Osei', 'Alternates', '', 'No', 'Beer, Till', '', '', '555-0103'], ['Dante Strand', 'Food runners', 'Food Runner', 'No', 'Runner', '', '', '555-0104'],
  ['Elena Fenwick', 'Food runners', 'Food Runner', 'No', 'Runner, Till', 'Conc. Till 1', '', '555-0105']]
  .forEach(function (r, k) { r.forEach(function (v, j) { staff.put(k + 2, j + 1, v); }); });
var games = SS.getSheetByName('Games');
[['Fri 5/14/2027', '7:05 PM', '', 'Millbrook - Opening Night'], ['Sat 5/15/2027', '6:05 PM', '4:00 PM', 'Millbrook'], ['Sun 5/16/2027', '1:05 PM', '', 'Millbrook']]
  .forEach(function (r, k) { r.forEach(function (v, j) { games.put(k + 2, j + 1, v); }); });

H.TEAM_ = null;   // the Settings tab changed: read it again, as the next menu run would
var out2 = H.setupTeam_(SS).join(' ');
check(!SS.getSheetByName('Schedule') && /4 party decks.*3 party deck rows/.test(out2), 'four decks with three deck rows should be refused: ' + out2);
setting('Party deck rows on Schedule', '4');
H.TEAM_ = null;
var out3 = H.setupTeam_(SS).join(' ');
check(SS.getSheetByName('Schedule') && SS.getSheetByName('Availability'), 'second run should build Schedule and Availability: ' + out3);
var herons = H.team_(SS);
check(herons.team === 'Lakeport Herons' && herons.manager === 'Casey' && herons.color === '#12627a' && herons.deckRows === 4, 'Herons settings not read');
check(H.CFG.SCHED_OPEN_ROW === 10 && H.CFG.SCHED_FIRST_STAFF_ROW === 12, 'four deck rows: open spots on 10, staff from 12');
var sched = SS.getSheetByName('Schedule');
check(sched.raw(6, 3) === 'Lighthouse Deck' && sched.raw(9, 3) === 'Bullpen Deck' && sched.raw(10, 3) === 'Open spots', 'deck rows / open row on Schedule');
check(sched.val(12, 2) === 'Avery Dunmore' && sched.val(16, 2) === 'Elena Fenwick', 'staff rows on Schedule should follow Staff from row 12');
check(sched.raw(1, 4) === '5/14' && sched.raw(2, 4) === 'Fri' && sched.raw(4, 4) === '5:35 PM' && sched.raw(4, 5) === '4:00 PM', 'Schedule date headers (report time from the setting only where blank)');
check(SS.getSheetByName('Availability').val(2, 1) === 'Avery Dunmore', 'Availability rows follow Staff');

// It schedules like any other sheet.
var av = SS.getSheetByName('Availability');
for (var i = 0; i < 5; i++) for (var g = 0; g < 3; g++) av.put(2 + i, 4 + g, 'Y');
sched.put(7, 5, 'Smith birthday');     // Boardwalk Patio sold for game 2
var hm = H.load_();
check(hm.staff.length === 5 && hm.nGames === 3 && hm.gameRows[0][2] === '5:35 PM' && hm.gameRows[2][2] === '11:35 AM', 'Herons games/report times loaded');
check(hm.decks['boardwalk patio'][1] === 'Smith birthday' && Object.keys(hm.decks).length === 4, 'Herons deck sales read from row 7');
var counts = H.seasonCounts_(hm);
[0, 1, 2].forEach(function (g) { H.autoFillGame_(hm, g, counts); });
H.saveGames_(hm, [0, 1, 2]);
check(sched.raw(12, 4) === 'Harbor Taps', 'the stand owner should be on Harbor Taps (row 12)');
check(/^(\d+ open|All filled)/.test(String(sched.raw(10, 4))), 'open spots written on row 10, got ' + sched.raw(10, 4));
check(sched.raw(9, 4) === '' && sched.raw(11, 4) === '5/14', 'auto-fill wrote into a deck row or the heading row');
var deckWorkers = [0, 1, 2, 3, 4].filter(function (i) { return sched.raw(12 + i, 5) === 'Boardwalk Patio'; }).length;
check(deckWorkers === 1, 'the sold deck should get its pourer in game 2');
check(![0, 1, 2, 3, 4].some(function (i) { return sched.raw(12 + i, 4) === 'Boardwalk Patio'; }), 'an unsold deck got staffed');

// Pages and messages say the Herons, never the RedHawks or Will.
var hp = render({ mode: 'admin', appUrl: '', team: H.teamPublic_(herons) }), hs = render({ mode: 'staff', appUrl: '', team: H.teamPublic_(herons) });
check(hp.indexOf('<h1>Lakeport Herons F&amp;B Scheduler</h1>') > 0 && pageData(hp).team.color === '#12627a', 'Herons manager page title/color');
check(hs.indexOf('<h1>Lakeport Herons Food &amp; Beverage</h1>') > 0, 'Herons staff page title');
var visible = (hp + hs).replace(/<script>[\s\S]*?<\/script>/g, '');
check(!/RedHawks|\bWill\b/.test(visible), 'a Herons page still shows RedHawks or Will');
check(H.managerWord_() === 'Casey', 'Herons staff messages should name Casey');
var err = ''; try { H.findStaff_(hm, 'Nobody Here', ''); } catch (e) { err = e.message; }
check(err === 'Name not found. Ask Casey to add you.', 'Herons staff error: ' + err);
check(SS.getSheetByName('Settings').raw(1, 1) === 'Setting', 'Settings heading');

if (fails) { console.error(fails + ' team settings check(s) failed'); process.exit(1); }
console.log('Team settings (RedHawks unchanged, made-up team from a blank sheet): all checks pass');
