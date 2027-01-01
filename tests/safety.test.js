// Run: node tests/safety.test.js  (also run by scripts/check.sh)
// Pre-publish review fixes: saves that can't undo someone else's change, writes that can't land on the
// wrong person, the new-season time cells, and the wrong-code counters. Made-up staff only.
var F = require('./fakesheet.js');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
function cell(ss, tab, r, c) { return ss.getSheetByName(tab).raw(r, c); }
var PIN = '4821';

/* 1. Auto-fill keeps what someone typed while it ran, and doesn't flatten formulas in the grid. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  ss.getSheetByName('Schedule').put(11, 6, '=Staff!C2');                // a formula in a game cell (Pat, game 3)
  var m = C.load_();
  ss.getSheetByName('Schedule').put(13, 4, 'OFF');                       // Will types OFF for Robin, game 1, mid-run
  for (var g = 0; g < 3; g++) C.autoFillGame_(m, g);
  var res = C.saveGames_(m, [0, 1, 2, 0]);
  check(cell(ss, 'Schedule', 13, 4) === 'OFF', 'a cell typed while auto-fill ran was overwritten: ' + cell(ss, 'Schedule', 13, 4));
  check(res.skipped === 1, 'one cell should be reported as skipped: ' + JSON.stringify(res));
  check(cell(ss, 'Schedule', 11, 6) === '=Staff!C2', 'a formula in the grid was flattened: ' + cell(ss, 'Schedule', 11, 6));
  check(cell(ss, 'Schedule', 11, 4) === 'Kona' && cell(ss, 'Schedule', 13, 5) === 'Food Runner', 'auto-fill placements were not written');
  check(/open: Food Runner/.test(cell(ss, 'Schedule', 9, 4)), 'open-spots row should count the cell as it really is: ' + cell(ss, 'Schedule', 9, 4));
  check(cell(ss, 'Schedule', 11, 1) === '=Staff!B2', 'column A formula changed');
  check(/open|filled/i.test(cell(ss, 'Schedule', 9, 4)), 'open-spots row not written: ' + cell(ss, 'Schedule', 9, 4));
})();

/* 2. Web app: auto-fill every game goes through the same careful save. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  ss.getSheetByName('Schedule').put(12, 5, 'Start 7:30');
  var snap = C.apiAutoFill(PIN, 'all');
  check(cell(ss, 'Schedule', 12, 5) === 'Start 7:30', 'apiAutoFill overwrote a typed note');
  check(/shift\(s\) placed/.test(snap.message), 'apiAutoFill message: ' + snap.message);
  check(C.locks.held === 0, 'lock left held after apiAutoFill');
})();

/* 3. Manager writes check the row is still the same person and the column the same game. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  var e = err(function () { C.apiSetCell(PIN, 1, 0, 'Kona', { name: 'Robin Test', label: 'Fri 5/7' }); });
  check(/Staff tab changed/.test(e) && cell(ss, 'Schedule', 12, 4) === '', 'apiSetCell wrote on the wrong person: ' + e);
  e = err(function () { C.apiSetCell(PIN, 1, 0, 'Kona', { name: 'Sam Sample', label: 'Sat 5/8' }); });
  check(/game list changed/.test(e) && cell(ss, 'Schedule', 12, 4) === '', 'apiSetCell wrote on the wrong game: ' + e);
  check(/not on the Staff tab/.test(err(function () { C.apiSetCell(PIN, 9, 0, 'Kona'); })), 'row past the end should be refused');
  check(err(function () { C.apiSetCell(PIN, 1, 0, 'Kona', { name: 'Sam Sample', label: 'Fri 5/7' }); }) === '' && cell(ss, 'Schedule', 12, 4) === 'Kona', 'a right apiSetCell was refused');
  check(/Staff tab changed/.test(err(function () { C.apiSaveStaff(PIN, 2, { phone: '701-555-9999' }, { name: 'Sam Sample' }); })) &&
    cell(ss, 'Staff', 4, 8) === '701-555-0103', 'apiSaveStaff wrote a phone on the wrong person');
  check(/Staff tab changed/.test(err(function () { C.apiDrop(PIN, 0, 0, 'Sick', { name: 'Sam Sample', label: 'Fri 5/7' }); })), 'apiDrop on the wrong person');
})();

/* 4. Saving a person on the Staff screen writes only what Will changed. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  ss.getSheetByName('Staff').put(3, 6, 'Picnic');                        // Sam saved a no-go from their phone after Will opened the box
  ss.getSheetByName('Staff').put(3, 10, '=Staff!A3');                    // something in a column the save doesn't own
  C.apiSaveStaff(PIN, 1, { phone: '701-555-0199' }, { name: 'Sam Sample' });
  check(cell(ss, 'Staff', 3, 8) === '701-555-0199', 'phone not saved');
  check(cell(ss, 'Staff', 3, 6) === 'Picnic', 'Will\'s save undid the no-go the person just saved: ' + cell(ss, 'Staff', 3, 6));
  check(cell(ss, 'Staff', 3, 3) === '' && cell(ss, 'Staff', 3, 4) === 'No' && cell(ss, 'Staff', 3, 5) === 'Beer', 'untouched fields changed');
  C.apiSaveStaff(PIN, 1, { locked: true, former: true }, { name: 'Sam Sample' });
  check(cell(ss, 'Staff', 3, 4) === 'Yes' && cell(ss, 'Staff', 3, 11) === 'Yes', 'locked / former not saved');
})();

/* 5. Drops: a second tap doesn't log the call-out twice. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  ss.getSheetByName('Schedule').put(11, 4, 'Kona');
  var who = { name: 'Pat Example', label: 'Fri 5/7' };
  var d = C.apiDrop(PIN, 0, 0, 'Sick', who);
  check(d.droppedSpot === 'Kona' && cell(ss, 'Schedule', 11, 4) === 'Sick' && cell(ss, 'Availability', 2, 4) === 'N', 'drop not recorded');
  var e = err(function () { C.apiDrop(PIN, 0, 0, 'Sick', who); });
  check(/already marked/.test(e), 'second drop should be refused: ' + e);
  check(ss.getSheetByName('Call-outs').getLastRow() === 2, 'call-out logged twice: ' + ss.getSheetByName('Call-outs').getLastRow() + ' rows');
})();

/* 6. Sheet menu: Find replacement with nobody free still records the call-out, as the web app does. */
(function () {
  var ss = F.makeSeason();
  var sched = ss.getSheetByName('Schedule'), av = ss.getSheetByName('Availability');
  sched.put(13, 4, 'Food Runner');                                       // Robin at Food Runner, game 1
  av.put(5, 4, 'N');                                                     // Jordan (the only other runner) can't
  ss.select('Schedule', 13, 4);
  var C = F.load(ss);
  C.menuFindReplacement();
  check(cell(ss, 'Schedule', 13, 4) === 'Called out', 'drop not recorded when nobody is free: ' + cell(ss, 'Schedule', 13, 4));
  check(cell(ss, 'Availability', 4, 4) === 'N', 'availability not set to N');
  check(ss.getSheetByName('Call-outs') && ss.getSheetByName('Call-outs').getLastRow() === 2, 'call-out not logged');
  check(/Nobody is free/.test(C.alerts[0]) && /now says "Called out"/.test(C.alerts[0]), 'alert should say the cell was changed: ' + C.alerts[0]);
})();

/* 7. Sheet menu: confirming a whole row keeps the name formulas in columns A-C. */
(function () {
  var ss = F.makeSeason();
  ss.getSheetByName('Schedule').put(12, 5, '? Kona');
  ss.select('Schedule', 12, 1, 1, 6);
  var C = F.load(ss);
  C.menuConfirmSelected();
  check(cell(ss, 'Schedule', 12, 5) === 'Kona', 'asked shift not confirmed: ' + cell(ss, 'Schedule', 12, 5));
  check(cell(ss, 'Schedule', 12, 2) === '=Staff!A3' && cell(ss, 'Schedule', 12, 1) === '=Staff!B3', 'name formulas in A-C were flattened: ' + cell(ss, 'Schedule', 12, 2));
})();

/* 8. Staff save: one read and one write for the games, however many changed, and no nested lock. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  var av = ss.getSheetByName('Availability'); av.writes = 0;
  ss.getSheetByName('Availability').put(3, 5, '=Staff!A3');              // a formula between the games they changed
  C.apiStaffSave('Sam Sample', '0102', [{ g: 0, label: 'Fri 5/7', avail: 'N' }, { g: 2, label: 'Sun 5/9', avail: 'N' }], null, ['picnic']);
  check(av.writes === 1, 'availability written ' + av.writes + ' times, should be one write');
  check(cell(ss, 'Availability', 3, 4) === 'N' && cell(ss, 'Availability', 3, 6) === 'N' && cell(ss, 'Availability', 3, 5) === '=Staff!A3', 'staff save cells wrong');
  check(cell(ss, 'Staff', 3, 6) === '' && cell(ss, 'Staff', 3, 7) === 'Picnic', 'prefers not saved, or won\'t work touched');
  check(C.locks.held === 0, 'lock left held');
  // a wrong code inside the save counts under the same lock without waiting on itself
  check(/does not match/.test(err(function () { C.apiStaffSave('Sam Sample', '9999', [], null, null); })), 'wrong code on save');
})();

/* 9. Availability typed as y / yes / n counts the same as Y / N. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  var av = ss.getSheetByName('Availability'); av.put(2, 4, 'y'); av.put(3, 4, ' Yes '); av.put(4, 4, 'n'); av.put(5, 4, 'No');
  var m = C.load_();
  check(JSON.stringify(m.avail.map(function (r) { return r[0]; })) === '["Y","Y","N","N"]', 'availability not read as Y/N: ' + JSON.stringify(m.avail.map(function (r) { return r[0]; })));
  check(C.yn_('') === '' && C.yn_('?') === '?', 'yn_ changed a blank or unknown');
})();

/* 10. New season: times pasted into the New games tab stay times, not 12/30/1899 dates. */
(function () {
  var ss = F.makeSeason();
  var t = function (h, m, shown) { return { v: new Date(1899, 11, 30, h, m), d: shown }; };
  ss.add('New games', [
    [{ v: new Date(2028, 4, 5), d: '2028-05-05' }, t(19, 2, '7:02 PM'), t(17, 2, '5:02 PM'), 'LIN'],
    ['Sat 5/6/2028', t(18, 0, '6:00 PM'), t(16, 0, '4:00 PM'), 'LIN']]);
  var C = F.load(ss);
  var rows = C.newGamesRows_(ss.getSheetByName('New games'));
  check(JSON.stringify(rows) === JSON.stringify([['5/5/2028', '7:02 PM', '5:02 PM', 'LIN'], ['Sat 5/6/2028', '6:00 PM', '4:00 PM', 'LIN']]), 'New games rows: ' + JSON.stringify(rows));
})();

/* 11. Lock: nested calls don't wait on themselves, and a busy lock says so in plain words. */
(function () {
  var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
  check(C.withLock_(function () { return C.withLock_(function () { return 7; }); }) === 7, 'nested withLock_ failed');
  C.locks.held = 1;                                                      // someone else holds it
  check(/busy saving other changes/.test(err(function () { C.withLock_(function () {}); })), 'busy lock message');
  C.locks.held = 0;
})();

if (fails) { console.error(fails + ' safety check(s) failed'); process.exit(1); }
console.log('Safety checks (saves, wrong-row guard, drops, menu, codes): all pass');
