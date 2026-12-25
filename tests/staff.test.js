// Run: node tests/staff.test.js  (also run from tests/cells.test.js, so scripts/check.sh covers it)
// Checks for the staff phone page's server side: things a staff member's phone can send.
var fs = require('fs'), path = require('path'), vm = require('vm');
var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }

// Pretend to be the web app: no sheet open, so getUi() throws, as it does in Apps Script.
var wrote = [];
var sandbox = {
  module: { exports: {} },
  SpreadsheetApp: { getUi: function () { throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); },
    getActive: function () { wrote.push('opened the sheet'); return null; } }
};
vm.runInNewContext(src, sandbox);
var C = sandbox.module.exports;

// Menu actions called from the web page must stop before touching the sheet.
var ran = false, threw = false;
try { C.runSafely_(function () { ran = true; }); } catch (e) { threw = true; }
check(!ran, 'a menu action ran from the web app (it would skip the manager PIN)');
check(threw, 'a menu action called from the web app should fail');

// Every menu item goes through runSafely_, so the check above covers all of them.
var menuFns = (src.match(/addItem\('[^']*', '(\w+)'\)/g) || []).map(function (x) { return x.match(/'(\w+)'\)$/)[1]; });
menuFns.forEach(function (fn) {
  var body = src.slice(src.indexOf('function ' + fn + '('));
  check(/^function \w+\(\) \{ runSafely_\(function/.test(body), fn + ' does not start with runSafely_, so the web app could call it');
});

// Spots typed on the phone: only names on the Spots tab are kept, so nobody can save a formula.
var m = { spots: [{ name: 'Beer Garden' }, { name: 'Conc. Beer 3' }, { name: 'Kona' }] };
var kept = C.knownSpots_(m, ['kona', '=Staff!H2', 'Beer Garden', ' conc. beer 3 ', '=IMPORTRANGE("x","y")', 'Kona', 'Nowhere']);
check(JSON.stringify(kept) === JSON.stringify(['Kona', 'Beer Garden', 'Conc. Beer 3']), 'knownSpots_ kept ' + JSON.stringify(kept));
check(C.knownSpots_(m, null).length === 0 && C.knownSpots_(m, 'Kona').length === 0, 'knownSpots_ should ignore things that are not lists');

// Day of the week next to the date.
check(C.weekday_('5/7/2027') === 'Fri', 'weekday_ 5/7/2027 gave ' + C.weekday_('5/7/2027'));
check(C.weekday_('9/5/2027') === 'Sun', 'weekday_ 9/5/2027 gave ' + C.weekday_('9/5/2027'));
check(C.weekday_('Fri 5/7/2027') === 'Fri', 'weekday_ Fri 5/7/2027 gave ' + C.weekday_('Fri 5/7/2027'));
check(C.weekday_('Tue 5/5/2026') === 'Tue', 'weekday_ Tue 5/5/2026 gave ' + C.weekday_('Tue 5/5/2026'));
check(C.weekday_('May 7') === '', 'weekday_ should be blank for dates it cannot read');

if (fails) { console.error(fails + ' staff page check(s) failed'); process.exit(1); }
console.log('Staff page: all checks pass');
