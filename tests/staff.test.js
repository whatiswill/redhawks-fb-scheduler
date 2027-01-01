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

var cache = {}, locks = 0;
sandbox.CacheService = { getScriptCache: function () { return {
  get: function (k) { return cache[k] ? cache[k].v : null; },
  put: function (k, v, secs) { cache[k] = { v: v, secs: secs }; },
  remove: function (k) { delete cache[k]; } }; } };
sandbox.LockService = { getScriptLock: function () { return { waitLock: function () { locks++; }, releaseLock: function () {} }; } };

// Manager PIN: no default. Until Will sets one, nothing opens, not even the old default.
var props = {};
sandbox.PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return props[k] || null; } }; } };
function pinErr(pin) { try { C.checkPin_(pin); return ''; } catch (e) { return e.message; } }
check(/closed until a PIN is set/.test(pinErr('redhawks')), 'the default PIN redhawks opened the manager screens');
check(/closed until a PIN is set/.test(pinErr('')), 'a blank PIN opened the manager screens with no PIN set');
props.ADMIN_PIN = '4821';
check(pinErr('4821') === '', 'the PIN Will set was refused');
check(pinErr('redhawks') === 'Wrong PIN.', 'redhawks still works after a PIN is set');
// Wrong-PIN limit: anyone with the link can try PINs, and the manager screens show every phone number.
cache = {};
for (var w = 0; w < 9; w++) pinErr('00' + w);
check(pinErr('4821') === '' && !cache['tries:manager-pin'], 'the right PIN should work and clear wrong tries before the limit');
for (w = 0; w < 10; w++) pinErr('00' + w);
check(/closed for 15 minutes/.test(pinErr('4821')), 'after 10 wrong PINs even the right one should wait: ' + pinErr('4821'));
check(cache['tries:manager-pin'].secs === 900, 'PIN lock should last 15 minutes');
cache = {};
// Every count happens inside the lock, so tries sent at the same moment can't all read the same count.
var before = locks; pinErr('0000');
check(locks === before + 1, 'a wrong PIN should be counted inside the lock');
before = locks; pinErr('4821');
check(locks === before + 1, 'right PIN after a wrong one should clear the count inside the lock');
before = locks; pinErr('4821');
check(locks === before, 'the everyday right PIN should not wait on the lock');
cache = {};

// Staff code: 5 wrong tries, then a 15-minute wait, even for the right code.
var sm = { staff: [{ name: 'Pat Example', phone: '701-555-0142' }, { name: 'No Phone' }] };
function staffErr(name, code) { try { C.findStaff_(sm, name, code); return ''; } catch (e) { return e.message; } }
check(staffErr('Pat Example', '0142') === '', 'right code refused');
check(/4 tries left/.test(staffErr('Pat Example', '1111')), 'first wrong try: ' + staffErr('x', 'y'));
check(staffErr('Pat Example', '0142') === '' && !cache['tries:pat example'], 'a right code should clear earlier wrong tries');
for (var t = 1; t <= 4; t++) staffErr('Pat Example', '000' + t);
check(/Wait 15 minutes/.test(staffErr('Pat Example', '0009')), 'fifth wrong try should lock');
check(cache['tries:pat example'].secs === 900, 'lock should last 15 minutes');
check(/Wait 15 minutes/.test(staffErr('Pat Example', '0142')), 'the right code got in during the lock');
delete cache['tries:pat example'];   // the cache entry expires
check(staffErr('Pat Example', '0142') === '', 'right code refused after the lock ran out');
check(staffErr('No Phone', 'anything') === '' && !cache['tries:no phone'], 'people with no phone on file should not count tries');
check(staffErr('pat example ', '0142') === '', 'name match should ignore case and spaces');

// Staff saves send only the games they changed, checked against the game list.
var gm = { nGames: 3, labels: ['5/7', '5/8', '5/9'] };
function chErr(c) { try { return JSON.stringify(C.staffChanges_(gm, c)); } catch (e) { return 'ERR ' + e.message; } }
check(chErr([{ g: 1, label: '5/8', avail: 'N' }]) === '[{"g":1,"avail":"N","from":null}]', 'one change: ' + chErr([{ g: 1, label: '5/8', avail: 'N' }]));
check(chErr([{ g: 1, label: '5/8', avail: 'N', from: 'y' }]) === '[{"g":1,"avail":"N","from":"Y"}]', 'from should be kept as Y/N: ' + chErr([{ g: 1, label: '5/8', avail: 'N', from: 'y' }]));
check(chErr([]) === '[]', 'no changes should write nothing');
check(/out of date/.test(chErr(['Y', 'N', 'Y'])), 'an old page sending the whole season should be refused');
check(/game list changed/.test(chErr([{ g: 1, label: '5/9', avail: 'Y' }])), 'a save for a game that moved should be refused');
check(/game list changed/.test(chErr([{ g: 3, label: undefined, avail: 'Y' }])), 'a game past the end should be refused');
check(/game list changed/.test(chErr([{ g: 0.5, label: '5/7', avail: 'Y' }])), 'a non-whole game number should be refused');
check(/Can work/.test(chErr([{ g: 0, label: '5/7', avail: '=Staff!H2' }])), 'anything but Y or N should be refused');

if (fails) { console.error(fails + ' staff page check(s) failed'); process.exit(1); }
console.log('Staff page: all checks pass');
