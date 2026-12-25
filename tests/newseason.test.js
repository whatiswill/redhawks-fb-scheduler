// Run: node tests/newseason.test.js  (also run by scripts/check.sh)
// Walks "Start a new season" against a small fake Google Sheet with made-up staff.
var fs = require('fs'), path = require('path'), vm = require('vm');
var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }

/* ---------- a fake SpreadsheetApp: just enough of it for this menu action ---------- */
var urlN = 0;
function Sheet(ss, name, rows) {
  this.ss = ss; this.name = name; this.cells = [];   // cells[r][c] = value, or '=formula' string
  this.maxR = 60; this.maxC = 30;
  var me = this; (rows || []).forEach(function (row, r) { row.forEach(function (v, c) { me.put(r + 1, c + 1, v); }); });
}
Sheet.prototype.put = function (r, c, v) { (this.cells[r] = this.cells[r] || [])[c] = v; this.maxR = Math.max(this.maxR, r); this.maxC = Math.max(this.maxC, c); };
Sheet.prototype.raw = function (r, c) { var v = (this.cells[r] || [])[c]; return v === undefined ? '' : v; };
Sheet.prototype.val = function (r, c) {
  var v = this.raw(r, c);
  if (typeof v === 'string' && v.charAt(0) === '=') {             // only =Tab!A1 style formulas are needed here
    var m = v.match(/^=(\w+)!([A-Z])(\d+)$/); if (!m) return '';
    var other = this.ss.getSheetByName(m[1]); return other ? other.val(+m[3], m[2].charCodeAt(0) - 64) : '#REF!';
  }
  return v;
};
Sheet.prototype.getName = function () { return this.name; };
Sheet.prototype.setName = function (n) {
  if (this.ss.sheets.some(function (s) { return s !== this && s.name === n; }, this)) throw new Error('A sheet named ' + n + ' already exists.');
  this.name = n; return this;
};
Sheet.prototype.getMaxRows = function () { return this.maxR; };
Sheet.prototype.getMaxColumns = function () { return this.maxC; };
Sheet.prototype.insertRowsAfter = function (a, n) { this.maxR += n; };
Sheet.prototype.insertColumnsAfter = function (a, n) { this.maxC += n; };
Sheet.prototype.getLastRow = function () { for (var r = this.cells.length - 1; r > 0; r--) if ((this.cells[r] || []).some(function (v) { return v !== '' && v !== undefined; })) return r; return 0; };
Sheet.prototype.getLastColumn = function () { var n = 0; this.cells.forEach(function (row) { (row || []).forEach(function (v, c) { if (v !== '' && v !== undefined) n = Math.max(n, c); }); }); return n; };
Sheet.prototype.getRange = function (r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); };
Sheet.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); };
Sheet.prototype.copyTo = function (ss) {
  if (FAKE.breakCopy && this.name === 'Schedule') { var bad = new Sheet(ss, 'Copy of ' + this.name, []); ss.sheets.push(bad); bad.setValuesHook = true; return bad; }
  var copy = new Sheet(ss, 'Copy of ' + this.name, []);
  this.cells.forEach(function (row, r) { (row || []).forEach(function (v, c) { copy.put(r, c, v); }); });
  ss.sheets.push(copy); return copy;
};
function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
Range.prototype.map = function (fn) { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); out.push(row); } return out; };
Range.prototype.getValues = function () { var sh = this.sh; return this.map(function (r, c) { return sh.val(r, c); }); };
Range.prototype.getDisplayValues = function () { return this.getValues().map(function (row) { return row.map(String); }); };
Range.prototype.getFormulas = function () { var sh = this.sh; return this.map(function (r, c) { var v = sh.raw(r, c); return typeof v === 'string' && v.charAt(0) === '=' ? v : ''; }); };
Range.prototype.setValues = function (v) {
  if (v.length !== this.nr || v[0].length !== this.nc) throw new Error('setValues size mismatch on ' + this.sh.name);
  if (this.sh.setValuesHook) return this;                         // a copy that silently loses its data
  for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, v[i][j]);
  return this;
};
Range.prototype.setFormulas = Range.prototype.setValues;
Range.prototype.setValue = function (v) { this.sh.put(this.r, this.c, v); return this; };
Range.prototype.clearContent = function () { var sh = this.sh; this.map(function (r, c) { if (sh.cells[r]) sh.cells[r][c] = ''; }); return this; };

function Spreadsheet(name) { this.name = name; this.sheets = []; this.url = 'https://docs.google.com/spreadsheets/d/fake' + (++urlN); }
Spreadsheet.prototype.add = function (name, rows) { var s = new Sheet(this, name, rows); this.sheets.push(s); return s; };
Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
Spreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
Spreadsheet.prototype.insertSheet = function (n) { return this.add(n, []); };
Spreadsheet.prototype.deleteSheet = function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); };
Spreadsheet.prototype.getUrl = function () { return this.url; };
Spreadsheet.prototype.getSpreadsheetTimeZone = function () { return 'America/Chicago'; };
Spreadsheet.prototype.toast = function () {};

var FAKE = {};
function makeSheet() {
  var ss = new Spreadsheet('RedHawks F&B Scheduler');
  var games2026 = [['Tue 5/5/2026', '11:00 AM', '9:00 AM', 'WPG - School Day'], ['Fri 5/22/2026', '7:02 PM', '5:02 PM', 'KC - Home Opener'],
    ['Sat 5/23/2026', '6:00 PM', '4:00 PM', 'KC'], ['Sun 9/6/2026', '1:00 PM', '11:00 AM', 'SF - Finale']];
  ss.add('Games', [['Date', 'First pitch', 'Staff report', 'Opponent / promotion']].concat(games2026));
  ss.add('Staff', [['Name', 'Group', 'Home spot', 'Locked to home spot', 'Can work', "Won't work", 'Prefers', 'Phone', 'Email', 'Notes'],
    ['Pat Example', 'Owners', 'Kona', 'Yes', '', '', '', '701-555-0101', '', ''],
    ['Sam Sample', 'Alternates', '', 'No', 'Beer', 'Picnic', 'Kona', '701-555-0102', '', ''],
    ['Robin Test', 'Runners', 'Food Runner', 'No', 'Runner', '', '', '701-555-0103', '', ''],
    ['Jordan Demo', 'Alternates', '', 'No', 'Beer, Runner', '', '', '701-555-0104', '', '']]);
  ss.add('Spots', [['Spot', 'Area', 'Role needed', 'Staff needed', 'When', 'Also called'],
    ['Kona', 'Concourse', 'Beer', 1, 'Every game', ''], ['Food Runner', 'Concourse', 'Runner', 1, 'Every game', ''],
    ['Picnic', 'Decks', 'Beer', 1, 'Party deck', '']]);
  var sched = ss.add('Schedule', []);
  // header rows 1-5: Date row as formulas that follow Games, the rest typed by hand (both happen in real sheets)
  var heads = [['RedHawks F&B Schedule', '', 'Date'], ['', '', 'Day'], ['', '', 'First pitch'], ['', '', 'Staff report'], ['', '', 'Opponent / promo'],
    ['Off', 'Party decks', 'Picnic'], ['', '', ''], ['', '', ''], ['', '', 'Open spots'], ['Group', 'Name', 'Home spot']];
  heads.forEach(function (row, r) { row.forEach(function (v, c) { sched.put(r + 1, c + 1, v); }); });
  games2026.forEach(function (g, k) {
    sched.put(1, 4 + k, '=Games!A' + (k + 2));
    sched.put(2, 4 + k, g[0].slice(0, 3)); sched.put(3, 4 + k, g[1]); sched.put(4, 4 + k, g[2]); sched.put(5, 4 + k, g[3]);
    sched.put(9, 4 + k, 'All filled');
  });
  sched.put(6, 5, 'Class reunion');                                        // Picnic sold for 5/22
  for (var i = 0; i < 4; i++) { var sr = i + 2; sched.put(11 + i, 1, '=Staff!B' + sr); sched.put(11 + i, 2, '=Staff!A' + sr); sched.put(11 + i, 3, '=Staff!C' + sr); }
  [['Kona', 'X', 'OFF', 'Kona'], ['', 'Picnic', 'Kona', 'Sick'], ['Food Runner', '', 'Food Runner', ''], ['', 'Food Runner', '', 'Food Runner']]
    .forEach(function (row, i) { row.forEach(function (v, k) { sched.put(11 + i, 4 + k, v); }); });
  sched.put(20, 4, 'Note below the staff list');                         // not part of the grid: must stay
  var avail = ss.add('Availability', [['Name', 'Group', 'Home spot']]);
  games2026.forEach(function (g, k) { avail.put(1, 4 + k, g[0].replace(/^\w+ /, '').replace(/\/2026$/, '')); });
  for (var j = 0; j < 4; j++) { avail.put(2 + j, 1, '=Staff!A' + (j + 2)); [0, 1, 2, 3].forEach(function (k) { avail.put(2 + j, 4 + k, (j + k) % 3 ? 'Y' : 'N'); }); }
  ss.add('Form Responses 1', [['Timestamp', 'Your name', 'Which home games can you work?'], ['5/1/2026', 'Sam Sample', 'Fri 5/22 #2']]);
  return ss;
}
var NEW_2027 = [['Fri 5/7/2027', '7:02 PM', '5:02 PM', 'LIN - Home Opener / Fireworks'], ['Sat 5/8/2027', '6:00 PM', '4:00 PM', 'LIN'],
  ['Sun 5/9/2027', '1:00 PM', '11:00 AM', 'LIN'], ['Tue 5/11/2027', '7:02 PM', '5:02 PM', 'WPG'], ['Wed 5/12/2027', '11:00 AM', '9:00 AM', 'WPG'],
  ['Sun 9/5/2027', '1:00 PM', '11:00 AM', 'SC - Finale']];

function run(ss, opts) {
  opts = opts || {};
  var created = [], alerts = [], props = { FORM_ID: 'form123' }, formClosed = { v: false };
  var ui = {
    ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL' }, Button: { OK: 'ok', CANCEL: 'cancel' },
    alert: function (a, b) { alerts.push(a + (b ? ' | ' + b : '')); },
    prompt: function (title, body) { alerts.push('PROMPT ' + title + ' | ' + body); return { getSelectedButton: function () { return opts.button || 'ok'; }, getResponseText: function () { return opts.typed === undefined ? 'new season' : opts.typed; } }; }
  };
  var sandbox = {
    module: { exports: {} }, console: console,
    SpreadsheetApp: {
      getUi: function () { if (opts.webApp) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); return ui; },
      getActive: function () { return ss; },
      create: function (name) { var a = new Spreadsheet(name); a.add('Sheet1', []); created.push(a); return a; }
    },
    PropertiesService: { getDocumentProperties: function () { return { getProperty: function (k) { return props[k] || null; }, deleteProperty: function (k) { delete props[k]; }, setProperty: function (k, v) { props[k] = v; } }; } },
    LockService: { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } },
    FormApp: { openById: function (id) { return { setAcceptingResponses: function (v) { formClosed.v = !v; } }; } },
    Utilities: { formatDate: function () { return '2026-12-25'; } }
  };
  vm.runInNewContext(src, sandbox);
  var threw = null;
  try { sandbox.menuNewSeason(); } catch (e) { threw = e; }
  return { created: created, alerts: alerts, props: props, formClosed: formClosed.v, threw: threw, C: sandbox };
}
function snap(ss) { return JSON.stringify(ss.sheets.map(function (s) { return [s.name, s.cells]; })); }
function withNewGames(rows) { var ss = makeSheet(); ss.add('New games', rows); return ss; }

/* ---------- pure helpers ---------- */
var H = run(makeSheet(), { webApp: true }).C;
check(H.gameDate_('Fri 5/7/2027').day === 'Fri' && H.gameDate_('5/7/2027').md === '5/7', 'gameDate_ reads "Fri 5/7/2027" and "5/7/2027"');
check(H.gameDate_(new Date(2027, 4, 7)).day === 'Fri', 'gameDate_ reads a real date');
check(H.gameDate_('2/30/2027') === null && H.gameDate_('TBD') === null, 'gameDate_ rejects non-dates');
check(H.seasonLabel_(['Tue 5/5/2026', 'Fri 5/22/2026']) === '2026', 'seasonLabel_');
var c1 = H.checkNewGames_([['Date', 'First pitch', 'Staff report', 'Opponent']].concat(NEW_2027), ['Tue 5/5/2026', 'Sun 9/6/2026']);
check(!c1.errors.length && c1.rows.length === 6 && c1.label === '2027', 'checkNewGames_ accepts the 2027 list with a header row: ' + c1.errors);
check(H.checkNewGames_(NEW_2027, ['Fri 5/7/2027']).errors.length === 1, 'checkNewGames_ refuses games that are not after this season');
check(H.checkNewGames_([['Sat 5/8/2027'], ['Fri 5/7/2027']], []).errors.length === 1, 'checkNewGames_ wants date order');
check(H.checkNewGames_([['TBD', '7:00 PM']], []).errors.length === 1, 'checkNewGames_ refuses a non-date');
check(H.checkNewGames_([], []).errors.length === 1, 'checkNewGames_ refuses an empty tab');

/* ---------- the staff link (web app) can't run it ---------- */
var ss = withNewGames(NEW_2027), before = snap(ss);
var r = run(ss, { webApp: true });
check(r.threw && snap(ss) === before && !r.created.length, 'from the web app: must fail and change nothing');

/* ---------- refusals change nothing ---------- */
[['no New games tab', makeSheet(), {}],
 ['Cancel', withNewGames(NEW_2027), { button: 'cancel' }],
 ['wrong word typed', withNewGames(NEW_2027), { typed: 'yes' }],
 ['same season pasted again', withNewGames([['Tue 5/5/2026', '11:00 AM', '9:00 AM', 'WPG']]), {}],
 ['the copy loses data', withNewGames(NEW_2027), { breakCopy: true }]].forEach(function (t) {
  var b = snap(t[1]); FAKE.breakCopy = !!t[2].breakCopy;
  var res = run(t[1], t[2]);
  FAKE.breakCopy = false;
  check(snap(t[1]) === b, t[0] + ': the sheet changed');
  check(res.props.FORM_ID === 'form123' && !res.formClosed, t[0] + ': the form was touched');
  check(res.alerts.length > 0, t[0] + ': the manager was not told why');
});

/* ---------- the real thing ---------- */
ss = withNewGames(NEW_2027);
var staffBefore = JSON.stringify(ss.getSheetByName('Staff').cells), spotsBefore = JSON.stringify(ss.getSheetByName('Spots').cells);
var oldSched = ss.getSheetByName('Schedule').getDataRange().getValues();
var oldAvail = ss.getSheetByName('Availability').getDataRange().getValues();
r = run(ss);
check(!r.threw, 'reset threw: ' + (r.threw && r.threw.stack));
check(/Start the 2027 season\?/.test(r.alerts[0]) && /4 games, Tue 5\/5 to Sun 9\/6/.test(r.alerts[0]) && /Staff \(4 people/.test(r.alerts[0]), 'confirmation names both seasons and what stays: ' + r.alerts[0]);
check(/2027 season is ready/.test(r.alerts[r.alerts.length - 1]), 'final message: ' + r.alerts[r.alerts.length - 1]);

// the copy: every tab, values only, matching the old season
var arch = r.created[0];
check(arch && /2026 season \(saved 2026-12-25\)/.test(arch.name), 'copy is named after the old season: ' + (arch && arch.name));
check(arch.sheets.map(function (s) { return s.name; }).join() === 'Games,Staff,Spots,Schedule,Availability,Form Responses 1', 'copy has every tab except New games: ' + arch.sheets.map(function (s) { return s.name; }));
var aSched = arch.getSheetByName('Schedule');
check(JSON.stringify(aSched.getDataRange().getValues()) === JSON.stringify(oldSched), 'copied Schedule matches the old season');
check(JSON.stringify(arch.getSheetByName('Availability').getDataRange().getValues()) === JSON.stringify(oldAvail), 'copied Availability matches');
check(aSched.getRange(11, 2).getFormulas()[0][0] === '' && aSched.getRange(11, 2).getValues()[0][0] === 'Pat Example', 'copy holds names as values, not formulas pointing back');
check(aSched.getRange(1, 4).getValues()[0][0] === 'Tue 5/5/2026', 'copy keeps the old dates');

// the live sheet
var sched = ss.getSheetByName('Schedule'), avail = ss.getSheetByName('Availability'), games = ss.getSheetByName('Games');
check(JSON.stringify(ss.getSheetByName('Staff').cells) === staffBefore, 'Staff changed');
check(JSON.stringify(ss.getSheetByName('Spots').cells) === spotsBefore, 'Spots changed');
check(games.getLastRow() === 7 && games.getRange(2, 1).getValues()[0][0] === 'Fri 5/7/2027' && games.getRange(7, 4).getValues()[0][0] === 'SC - Finale', 'Games now holds the 6 new games');
check(games.getRange(1, 1).getValues()[0][0] === 'Date', 'Games header row kept');
var grid = sched.getRange(11, 4, 4, 10).getValues();
check(grid.every(function (row) { return row.every(function (v) { return v === ''; }); }), 'old shifts left on Schedule: ' + JSON.stringify(grid));
check(sched.getRange(6, 4, 1, 10).getValues()[0].every(function (v) { return v === ''; }), 'old party deck sales left on Schedule');
check(sched.getRange(6, 3).getValues()[0][0] === 'Picnic' && sched.getRange(11, 2).getValues()[0][0] === 'Pat Example', 'deck names and staff names (columns A-C) kept');
check(sched.getRange(20, 4).getValues()[0][0] === 'Note below the staff list', 'a note below the staff list was cleared');
check(sched.getRange(1, 4).getFormulas()[0][0] === '=Games!A2' && sched.getRange(1, 4).getValues()[0][0] === 'Fri 5/7/2027', 'a header formula was kept and now shows 2027');
check(sched.getRange(1, 8).getFormulas()[0][0] === '' && sched.getRange(1, 8).getValues()[0][0] === '5/12', 'header dates written where there was no formula: ' + sched.getRange(1, 4, 1, 6).getValues());
check(JSON.stringify(sched.getRange(2, 4, 4, 1).getValues()) === JSON.stringify([['Fri'], ['7:02 PM'], ['5:02 PM'], ['LIN - Home Opener / Fireworks']]), 'Schedule header rows 2-5 show game 1 of 2027');
check(sched.getRange(1, 10).getValues()[0][0] === '' && sched.getRange(2, 10).getValues()[0][0] === '', 'no 2026 header left past the last 2027 game');
check(/open: Kona, Food Runner/.test(sched.getRange(9, 4).getValues()[0][0]) && sched.getRange(9, 10).getValues()[0][0] === '', 'open-spots row redone for 2027 only: ' + sched.getRange(9, 4, 1, 7).getValues());
check(JSON.stringify(avail.getRange(1, 4, 1, 7).getValues()[0]) === JSON.stringify(['5/7', '5/8', '5/9', '5/11', '5/12', '9/5', '']), 'Availability dates: ' + avail.getRange(1, 4, 1, 7).getValues());
check(avail.getRange(2, 4, 4, 8).getValues().every(function (row) { return row.every(function (v) { return v === ''; }); }), 'old Y/N left on Availability');
check(avail.getRange(2, 1).getValues()[0][0] === 'Pat Example', 'Availability names kept');
check(!ss.getSheetByName('New games'), 'New games tab removed');
check(!ss.getSheetByName('Form Responses 1') && ss.getSheetByName('2026 answers (old) 1'), 'old form answers tab renamed so Import can\'t use it: ' + ss.sheets.map(function (s) { return s.name; }));
check(r.formClosed && !r.props.FORM_ID, 'old form closed and forgotten');
var past = ss.getSheetByName('Past seasons');
check(past && JSON.stringify(past.getRange(2, 1, 1, 4).getValues()[0]) === JSON.stringify(['2026', 4, '2026-12-25', arch.url]), 'Past seasons row: ' + (past && past.getRange(2, 1, 1, 4).getValues()));

// the app works on the new season: auto-fill uses the new dates and new availability only
var C = r.C;
var m = C.load_();
check(m.nGames === 6 && m.labels[0] === 'Fri 5/7' && m.staff.length === 4, 'load_ after reset: ' + m.nGames + ' games, first ' + m.labels[0]);
m.avail[0][0] = 'Y'; m.avail[2][0] = 'Y';
var res = C.autoFillGame_(m, 0);
check(res.placed.length === 2 && m.grid[0][0] === 'Kona' && m.grid[2][0] === 'Food Runner', 'auto-fill on the first 2027 game: ' + JSON.stringify(res));

if (fails) { console.error(fails + ' new season check(s) failed'); process.exit(1); }
console.log('New season: all checks pass');
