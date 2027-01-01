// A small fake of the parts of SpreadsheetApp, LockService, CacheService and PropertiesService the
// scheduler uses, for tests that run Code.gs against a whole sheet. Made-up data only.
// A cell holds a plain value, a '=Tab!A1' formula, or { v: value, d: 'shown text' } for a cell whose
// display differs from its value (a time Sheets parsed from "7:02 PM", say).
var fs = require('fs'), path = require('path'), vm = require('vm');

function Sheet(ss, name, rows) {
  this.ss = ss; this.name = name; this.cells = []; this.maxR = 60; this.maxC = 30; this.writes = 0;
  var me = this; (rows || []).forEach(function (row, r) { row.forEach(function (v, c) { me.put(r + 1, c + 1, v); }); });
}
Sheet.prototype.put = function (r, c, v) { (this.cells[r] = this.cells[r] || [])[c] = v; this.maxR = Math.max(this.maxR, r); this.maxC = Math.max(this.maxC, c); };
Sheet.prototype.raw = function (r, c) { var v = (this.cells[r] || [])[c]; return v === undefined ? '' : v; };
Sheet.prototype.val = function (r, c) {
  var v = this.raw(r, c);
  if (v && typeof v === 'object' && 'v' in v) return v.v;
  if (typeof v === 'string' && v.charAt(0) === '=') {
    var m = v.match(/^=(\w+)!([A-Z])(\d+)$/); if (!m) return '';
    var other = this.ss.getSheetByName(m[1]); return other ? other.val(+m[3], m[2].charCodeAt(0) - 64) : '#REF!';
  }
  return v;
};
Sheet.prototype.shown = function (r, c) { var v = this.raw(r, c); return v && typeof v === 'object' && 'd' in v ? v.d : String(this.val(r, c)); };
Sheet.prototype.getName = function () { return this.name; };
Sheet.prototype.setName = function (n) { this.name = n; return this; };
Sheet.prototype.getMaxRows = function () { return this.maxR; };
Sheet.prototype.getMaxColumns = function () { return this.maxC; };
Sheet.prototype.insertColumnsAfter = function (a, n) { this.maxC += n; };
Sheet.prototype.insertRowsAfter = function (a, n) { this.maxR += n; };
Sheet.prototype.getLastRow = function () { for (var r = this.cells.length - 1; r > 0; r--) if ((this.cells[r] || []).some(function (v) { return v !== '' && v !== undefined; })) return r; return 0; };
Sheet.prototype.getLastColumn = function () { var n = 0; this.cells.forEach(function (row) { (row || []).forEach(function (v, c) { if (v !== '' && v !== undefined) n = Math.max(n, c); }); }); return n; };
Sheet.prototype.getRange = function (r, c, nr, nc) {
  if (typeof r === 'string') {                                   // whole columns like 'A:C'
    var m = r.match(/^([A-Z]):([A-Z])$/); var c1 = m[1].charCodeAt(0) - 64, c2 = m[2].charCodeAt(0) - 64;
    var rg = new Range(this, 1, c1, this.maxR, c2 - c1 + 1); rg.a1 = r; return rg;
  }
  nr = nr || 1; nc = nc || 1;
  // strict: like Sheets, refuse a range past the tab's last row or column (set sheet.strict = true)
  if (this.strict && (r + nr - 1 > this.maxR || c + nc - 1 > this.maxC)) throw new Error('The coordinates of the range are outside the dimensions of the sheet (' + this.name + ').');
  return new Range(this, r, c, nr, nc);
};
Sheet.prototype.getProtections = function () { return (this.protections || []).slice(); };
Sheet.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); };
Sheet.prototype.getActiveRange = function () { return this.ss.active; };
Sheet.prototype.getActiveCell = function () { return this.ss.active; };

function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
Range.prototype.map = function (fn) { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); out.push(row); } return out; };
Range.prototype.getValues = function () { var sh = this.sh; return this.map(function (r, c) { return sh.val(r, c); }); };
Range.prototype.getValue = function () { return this.getValues()[0][0]; };
Range.prototype.getDisplayValues = function () { var sh = this.sh; return this.map(function (r, c) { return sh.shown(r, c); }); };
Range.prototype.getFormulas = function () { var sh = this.sh; return this.map(function (r, c) { var v = sh.raw(r, c); return typeof v === 'string' && v.charAt(0) === '=' ? v : ''; }); };
Range.prototype.getRow = function () { return this.r; };
Range.prototype.getColumn = function () { return this.c; };
Range.prototype.getNumColumns = function () { return this.nc; };
Range.prototype.setValues = function (v) {
  if (v.length !== this.nr || v[0].length !== this.nc) throw new Error('setValues size mismatch on ' + this.sh.name);
  this.sh.writes++;
  for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, v[i][j]);
  return this;
};
Range.prototype.setFormulas = Range.prototype.setValues;
Range.prototype.protect = function () {
  var sh = this.sh, p = { range: this.a1, desc: '', warn: false };
  var api = { setDescription: function (d) { p.desc = d; return api; }, setWarningOnly: function (w) { p.warn = w; return api; },
    getDescription: function () { return p.desc; }, remove: function () { sh.protections = sh.protections.filter(function (x) { return x !== api; }); }, info: p };
  (sh.protections = sh.protections || []).push(api); return api;
};
Range.prototype.setValue = function (v) { this.sh.writes++; this.sh.put(this.r, this.c, v); return this; };
Range.prototype.clearContent = function () { var sh = this.sh; this.map(function (r, c) { if (sh.cells[r]) sh.cells[r][c] = ''; }); return this; };

function Spreadsheet(name) { this.name = name; this.sheets = []; this.toasts = []; this.activeSheet = null; this.active = null; }
Spreadsheet.prototype.add = function (name, rows) { var s = new Sheet(this, name, rows); this.sheets.push(s); return s; };
Spreadsheet.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
Spreadsheet.prototype.getSheets = function () { return this.sheets.slice(); };
Spreadsheet.prototype.insertSheet = function (n) { return this.add(n, []); };
Spreadsheet.prototype.deleteSheet = function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); };
Spreadsheet.prototype.getSpreadsheetTimeZone = function () { return 'America/Chicago'; };
Spreadsheet.prototype.getActiveSheet = function () { return this.activeSheet; };
Spreadsheet.prototype.toast = function (msg) { this.toasts.push(msg); };
Spreadsheet.prototype.select = function (tab, r, c, nr, nc) { this.activeSheet = this.getSheetByName(tab); this.active = this.activeSheet.getRange(r, c, nr, nc); };

/**
 * A made-up season: 3 games, 4 staff, 3 spots, with the formulas a real sheet has in columns A-C.
 * Staff: 0 Pat (Kona owner), 1 Sam (beer alternate), 2 Robin (runner), 3 Jordan (beer + runner).
 */
function makeSeason() {
  var ss = new Spreadsheet('Scheduler test');
  ss.add('Games', [['Date', 'First pitch', 'Staff report', 'Opponent / promotion'],
    ['Fri 5/7/2027', '7:02 PM', '5:02 PM', 'LIN'], ['Sat 5/8/2027', '6:00 PM', '4:00 PM', 'LIN'], ['Sun 5/9/2027', '1:00 PM', '11:00 AM', 'LIN']]);
  ss.add('Staff', [['Name', 'Group', 'Home spot', 'Locked to home spot', 'Can work', "Won't work", 'Prefers', 'Phone', 'Email', 'Notes', 'Former staff'],
    ['Pat Example', 'Owners', 'Kona', 'Yes', 'Beer', '', '', '701-555-0101', '', '', ''],
    ['Sam Sample', 'Alternates', '', 'No', 'Beer', '', '', '701-555-0102', '', '', ''],
    ['Robin Test', 'Runners', 'Food Runner', 'No', 'Runner', '', '', '701-555-0103', '', '', ''],
    ['Jordan Demo', 'Alternates', '', 'No', 'Beer, Runner', '', '', '701-555-0104', '', '', '']]);
  ss.add('Spots', [['Spot', 'Area', 'Role needed', 'Staff needed', 'When', 'Also called'],
    ['Kona', 'Concourse', 'Beer', 1, 'Every game', ''], ['Food Runner', 'Concourse', 'Runner', 1, 'Every game', ''],
    ['Picnic', 'Decks', 'Beer', 1, 'Party deck', '']]);
  var sched = ss.add('Schedule', []);
  sched.put(6, 3, 'Picnic'); sched.put(9, 3, 'Open spots');
  var avail = ss.add('Availability', [['Name', 'Group', 'Home spot', '5/7', '5/8', '5/9']]);
  for (var i = 0; i < 4; i++) {
    var sr = i + 2;
    sched.put(11 + i, 1, '=Staff!B' + sr); sched.put(11 + i, 2, '=Staff!A' + sr); sched.put(11 + i, 3, '=Staff!C' + sr);
    avail.put(2 + i, 1, '=Staff!A' + sr);
    for (var g = 0; g < 3; g++) avail.put(2 + i, 4 + g, 'Y');
  }
  return ss;
}

/** Loads Code.gs into a sandbox on this sheet. webApp: true makes getUi() throw, as in the web app. */
function load(ss, opts) {
  opts = opts || {};
  var cache = {}, props = { ADMIN_PIN: '4821' }, alerts = [], prompts = (opts.prompts || []).slice(), locks = { held: 0, taken: 0 };
  var ui = {
    ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL' }, Button: { OK: 'ok', CANCEL: 'cancel' },
    alert: function (a, b) { alerts.push(a + (b ? ' | ' + b : '')); return 'ok'; },
    prompt: function (t, b) { alerts.push('PROMPT ' + t + ' | ' + b); var ans = prompts.shift(); return { getSelectedButton: function () { return ans == null ? 'cancel' : 'ok'; }, getResponseText: function () { return String(ans); } }; }
  };
  var sandbox = {
    module: { exports: {} }, console: console,
    SpreadsheetApp: { ProtectionType: { RANGE: 'RANGE' }, getUi: function () { if (opts.webApp) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); return ui; }, getActive: function () { return ss; } },
    LockService: { getScriptLock: function () { return {
      waitLock: function () { if (locks.held) throw new Error('fake lock: already held, this would wait on itself'); locks.held++; locks.taken++; },
      releaseLock: function () { locks.held--; } }; } },
    CacheService: { getScriptCache: function () { return {
      get: function (k) { return cache[k] ? cache[k].v : null; }, put: function (k, v, s) { cache[k] = { v: v, secs: s }; }, remove: function (k) { delete cache[k]; } }; } },
    PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = v; }, deleteProperty: function (k) { delete props[k]; } }; },
      getDocumentProperties: function () { return { getProperty: function () { return null; }, deleteProperty: function () {} }; } },
    Utilities: { formatDate: function (d, tz, fmt) {
      if (fmt === 'M/d/yyyy') return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
      return '2027-01-01 12:00'; } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8'), sandbox);
  sandbox.alerts = alerts; sandbox.cache = cache; sandbox.props = props; sandbox.locks = locks;
  // setToday(new Date(2027, 6, 5)): the script's "now" from then on (for upcoming vs past games)
  sandbox.setToday = function (d) {
    var RD = vm.runInContext('Date', sandbox), ms = d.getTime();
    function FD() { if (!arguments.length) return new RD(ms); var a = [null].concat(Array.prototype.slice.call(arguments)); return new (Function.prototype.bind.apply(RD, a))(); }
    FD.prototype = RD.prototype; FD.now = function () { return ms; }; FD.UTC = RD.UTC; FD.parse = RD.parse;
    sandbox.Date = FD;
  };
  return sandbox;
}

module.exports = { makeSeason: makeSeason, load: load, Spreadsheet: Spreadsheet };
