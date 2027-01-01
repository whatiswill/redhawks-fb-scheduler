// Run: node tests/alignment.test.js  (also run by scripts/check.sh)
// Review of PRs 17-21: the Schedule/Availability grid must line up with Staff before anything is read
// or saved, and clearing a former staff member's shifts must never take a past game. Made-up staff only.
var F = require('./fakesheet.js');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
var PIN = '4821';

/* 1. A Settings tab that says 4 party deck rows on a sheet that has 3 would read and write every
 *    person's shifts one row off (and write open spots over the header row). Refused instead. */
(function () {
  var ss = F.makeSeason(), sched = ss.getSheetByName('Schedule');
  sched.put(11, 4, 'Kona'); sched.put(12, 4, 'OFF');
  ss.add('Settings', [['Setting', 'Value'], ['Team name', 'RedHawks'], ['Party deck rows on Schedule', '4']]);
  var C = F.load(ss, { webApp: true });
  var before = JSON.stringify(sched.cells);
  check(/out of line with the Staff tab/.test(err(function () { C.apiAutoFill(PIN, 'all'); })), 'auto-fill ran with the grid one row off');
  check(/out of line/.test(err(function () { C.apiSetCell(PIN, 0, 0, 'OFF'); })), 'a manager write ran with the grid one row off');
  check(/being updated/.test(err(function () { C.apiStaffMe('Pat Example', '0101'); })), 'the staff page showed someone else\'s shifts');
  check(JSON.stringify(sched.cells) === before, 'something was written to Schedule');
  check(/Party deck rows on Schedule/.test(C.apiLoad(PIN).moved), 'the manager page should say what is wrong: ' + C.apiLoad(PIN).moved);
  check(/out of line/.test(C.apiProblems(PIN)[0]), 'Check for problems should lead with it');
  ss.getSheetByName('Settings').put(3, 2, '3');                              // setting fixed
  var C2 = F.load(ss, { webApp: true });
  check(C2.apiLoad(PIN).moved === '' && err(function () { C2.apiSetCell(PIN, 1, 1, 'OFF'); }) === '', 'fixing the setting did not clear it');
})();

/* 2. Schedule sorted by itself (Staff untouched) is caught too; blanks and old names are not. */
(function () {
  var ss = F.makeSeason(), sched = ss.getSheetByName('Schedule');
  var t = sched.cells[11]; sched.cells[11] = sched.cells[12]; sched.cells[12] = t;
  var C = F.load(ss, { webApp: true });
  check(/Schedule row 11 shows Sam Sample/.test(err(function () { C.apiSetCell(PIN, 0, 0, 'OFF'); })), 'a sorted Schedule tab was not caught');
  var ok = F.makeSeason(), s2 = ok.getSheetByName('Schedule');
  s2.put(11, 2, 'Pat Exampel');                                              // a name typed by hand, since fixed on Staff
  s2.put(12, 2, '');                                                         // a row not synced yet
  var C3 = F.load(ok, { webApp: true });
  check(C3.apiLoad(PIN).moved === '', 'a stale or blank name should not block the app: ' + C3.apiLoad(PIN).moved);
})();

/* 3. Former staff: a game whose date can't be read is never cleared (it could be a past game). */
(function () {
  var ss = F.makeSeason(), g = ss.getSheetByName('Games');
  g.put(2, 1, 'May 7');                                                      // game 1: a date the app can't read
  var sched = ss.getSheetByName('Schedule');
  [4, 5, 6].forEach(function (c) { sched.put(13, c, 'Food Runner'); });      // Robin works all three
  ss.getSheetByName('Staff').put(4, 11, 'Yes');
  var C = F.load(ss, { webApp: true });
  C.setToday(new Date(2027, 4, 8));                                          // Sat 5/8
  var d = C.apiClearUpcoming(PIN, 2, { name: 'Robin Test' });
  check(sched.raw(13, 4) === 'Food Runner', 'a game with an unreadable date was cleared');
  check(sched.raw(13, 5) === '' && sched.raw(13, 6) === '', 'upcoming games 5/8 and 5/9 not cleared');
  check(d.cleared.length === 2, 'cleared ' + d.cleared.length);
})();

/* 4. Sheet menu: someone un-marked as former while the question was open is left alone. */
(function () {
  var ss = F.makeSeason(), sched = ss.getSheetByName('Schedule');
  [4, 5, 6].forEach(function (c) { sched.put(13, c, 'Food Runner'); });
  ss.getSheetByName('Staff').put(4, 11, 'Yes');
  var C = F.load(ss);
  C.setToday(new Date(2027, 4, 8));
  var real = C.SpreadsheetApp.getUi();
  C.SpreadsheetApp.getUi = function () {
    return { ButtonSet: real.ButtonSet, Button: real.Button, prompt: real.prompt,
      alert: function (title) { if (/^Clear upcoming/.test(title)) ss.getSheetByName('Staff').put(4, 11, ''); return real.alert.apply(null, arguments); } };
  };
  C.menuClearFormer();
  check(sched.raw(13, 5) === 'Food Runner' && sched.raw(13, 6) === 'Food Runner', 'shifts cleared for someone no longer marked as former');
})();

if (fails) { console.error(fails + ' alignment check(s) failed'); process.exit(1); }
console.log('Grid lines up with Staff, clearing never takes a past game: all checks pass');
