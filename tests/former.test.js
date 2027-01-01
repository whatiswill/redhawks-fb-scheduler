// Run: node tests/former.test.js  (also run by scripts/check.sh)
// Someone quits: marking them as former staff offers their upcoming shifts for clearing; clearing
// takes only upcoming games, leaves past games and anything changed meanwhile, opens the spots and
// notes each cleared shift on the Call-outs tab. Made-up staff only.
var F = require('./fakesheet.js');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
var PIN = '4821';

/* Web app: Robin (Food Runner) works all three games and quits after game 1 (Fri 5/7). */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  C.apiAutoFill(PIN, 'all');
  var sched = ss.getSheetByName('Schedule');
  check([4, 5, 6].every(function (c) { return sched.raw(13, c) === 'Food Runner'; }), 'setup: Robin should work all three games');
  C.setToday(new Date(2027, 4, 8));                                          // Sat 5/8: game 1 is past
  check(/not marked as former/.test(err(function () { C.apiClearUpcoming(PIN, 2, { name: 'Robin Test' }); })) && sched.raw(13, 5) === 'Food Runner',
    'clearing must refuse someone who is not former staff');
  var d = C.apiSaveStaff(PIN, 2, { former: true }, { name: 'Robin Test' });
  check(d.upcoming && d.upcoming.length === 2 && d.upcoming[0].label === 'Sat 5/8' && d.upcoming[1].spot === 'Food Runner',
    'saving as former should list the two upcoming shifts: ' + JSON.stringify(d.upcoming));
  check(sched.raw(13, 5) === 'Food Runner', 'marking former must not clear anything by itself');
  check(/Staff tab changed/.test(err(function () { C.apiClearUpcoming(PIN, 2, { name: 'Sam Sample' }); })), 'clearing on the wrong row must be refused');
  sched.put(13, 6, 'Food Runner (w/ Sam)');                                 // Will typed a note on game 3 meanwhile: still a shift
  var r = C.apiClearUpcoming(PIN, 2, { name: 'Robin Test' });
  check(sched.raw(13, 4) === 'Food Runner', 'the past game (5/7) must stay as it was');
  check(sched.raw(13, 5) === '' && sched.raw(13, 6) === '', 'upcoming shifts should be cleared: ' + sched.raw(13, 5) + ' | ' + sched.raw(13, 6));
  check(r.cleared.length === 2 && r.opened.length === 2 && /Sat 5\/8: .*Food Runner/.test(r.opened[0]), 'should report the opened spots: ' + JSON.stringify(r.opened));
  check(/2 upcoming shift\(s\) cleared/.test(r.message), 'message: ' + r.message);
  var log = ss.getSheetByName('Call-outs');
  check(log && log.getLastRow() === 3 && /Left the team/.test(log.raw(2, 5)) && log.raw(2, 3) === 'Robin Test' && log.raw(2, 4) === 'Food Runner', 'each cleared shift should be logged on Call-outs');
  check(/open: Food Runner/.test(sched.raw(9, 5)), 'open-spots row should show the runner spot open: ' + sched.raw(9, 5));
  var m = C.load_();
  check(C.calloutCounts_(m)[2] === 0, 'quitting should not count as call-outs');
  C.apiAutoFill(PIN, 1);
  check(sched.raw(13, 5) === '' && sched.raw(14, 5) === 'Food Runner', 'auto-fill should refill the opened spot with someone else (Jordan): ' + sched.raw(14, 5));
  check(C.apiClearUpcoming(PIN, 2, { name: 'Robin Test' }).cleared.length === 0, 'a second clear finds nothing');
})();

/* Sheet menu: former staff typed in column K, then "Clear upcoming shifts of former staff". */
(function () {
  var ss = F.makeSeason(), C = F.load(ss);
  C.apiAutoFill(PIN, 'all');
  C.setToday(new Date(2027, 4, 9));                                          // only Sun 5/9 is ahead
  ss.getSheetByName('Staff').put(4, 11, 'Yes');                              // Robin
  C.menuClearFormer();
  var sched = ss.getSheetByName('Schedule');
  check(sched.raw(13, 4) === 'Food Runner' && sched.raw(13, 5) === 'Food Runner' && sched.raw(13, 6) === '', 'menu should clear only Sun 5/9: ' + [4, 5, 6].map(function (c) { return sched.raw(13, c); }));
  check(C.alerts.some(function (a) { return /Clear upcoming shifts of former staff\?/.test(a) && /Robin Test: Sun 5\/9 Food Runner/.test(a); }), 'menu should ask first, listing the shift');
  check(C.alerts.some(function (a) { return /1 shift\(s\) cleared/.test(a) && /Sun 5\/9: .*Food Runner/.test(a); }), 'menu should say what is now open: ' + C.alerts.join(' || '));
  C.alerts.length = 0; C.menuClearFormer();
  check(/Nothing to clear/.test(C.alerts[0]), 'second run: nothing to clear');
})();

if (fails) { console.error(fails + ' former-staff check(s) failed'); process.exit(1); }
console.log('Former staff (clear upcoming shifts): all checks pass');
