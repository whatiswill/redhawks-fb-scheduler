// Run: node tests/rows.test.js  (also run by scripts/check.sh)
// Rows that move on Staff or Games (a sort, a row deleted or inserted in the middle) would put every
// mark on the wrong person or date. The app notices and stops saving; a menu item turns on edit warnings.
var F = require('./fakesheet.js');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
var PIN = '4821';

/* pure: what counts as a move */
var C0 = F.load(F.makeSeason(), { webApp: true });
var base = { staff: ['Pat', 'Sam', 'Robin'], games: ['Fri 5/7', 'Sat 5/8'] };
check(C0.layoutMoves_(base, base).length === 0, 'same layout flagged');
check(C0.layoutMoves_(base, { staff: ['Pat', 'Sam', 'Robin', 'Jordan'], games: ['Fri 5/7', 'Sat 5/8', 'Sun 5/9'] }).length === 0, 'adding at the bottom flagged');
check(C0.layoutMoves_(base, { staff: ['Pat', 'Samuel', 'Robin'], games: base.games }).length === 0, 'a rename flagged');
check(C0.layoutMoves_(base, { staff: ['Pat', 'Sam', 'Robin'], games: ['Fri 5/6/2028', 'Sat 5/7/2028'] }).length === 0, 'a new season flagged');
check(C0.layoutMoves_(base, { staff: ['Sam', 'Pat', 'Robin'], games: base.games }).length === 2, 'a sort not flagged');
check(C0.layoutMoves_(base, { staff: ['Pat', 'Robin'], games: base.games }).length === 1, 'a row deleted in the middle not flagged');
check(C0.layoutMoves_(base, { staff: base.staff, games: ['Thu 5/6', 'Fri 5/7', 'Sat 5/8'] }).length === 2, 'a game inserted at the top not flagged');
check(C0.layoutMoves_({ staff: ['Pat', 'Pat'], games: [] }, { staff: ['Pat', 'Pat', 'Sam'], games: [] }).length === 0, 'duplicate names should be ignored, not guessed');

/* the whole app on a sheet */
var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
ss.getSheetByName('Schedule').put(11, 4, 'Kona');
C.apiLoad(PIN);                                                        // first look: layout remembered
check(!!C.props.ROW_LAYOUT, 'layout not remembered on first load');
var st = ss.getSheetByName('Staff'); st.put(6, 1, 'New Person');     // added at the bottom: fine
check(err(function () { C.apiSetCell(PIN, 1, 0, 'OFF'); }) === '', 'a write after adding at the bottom was refused');
var t = st.cells[2]; st.cells[2] = st.cells[3]; st.cells[3] = t;        // someone sorts the Staff tab
var snap = C.apiLoad(PIN);
check(/Rows moved on the Staff or Games tab/.test(snap.moved) && /Pat Example was on Staff tab row 2, now row 3/.test(snap.moved), 'manager page not warned: ' + snap.moved);
check(/Rows moved/.test(err(function () { C.apiSetCell(PIN, 2, 1, 'Kona'); })), 'a manager write went through with rows out of line');
check(/Rows moved/.test(err(function () { C.apiAutoFill(PIN, 'all'); })), 'auto-fill went through with rows out of line');
check(/being updated/.test(err(function () { C.apiStaffMe('Robin Test', '0103'); })), 'staff page showed shifts with rows out of line');
check(/being updated/.test(err(function () { C.apiStaffSave('Robin Test', '0103', [], ['Picnic'], null); })) && st.raw(4, 6) === '', 'staff save went through with rows out of line');
check(/Rows moved/.test(C.apiProblems(PIN)[0]), 'Problems does not lead with the moved rows');
check(ss.getSheetByName('Schedule').raw(12, 5) === '', 'something was written while rows were out of line');
t = st.cells[2]; st.cells[2] = st.cells[3]; st.cells[3] = t;            // undo the sort
check(C.apiLoad(PIN).moved === '' && err(function () { C.apiSetCell(PIN, 1, 1, 'OFF'); }) === '', 'undoing the sort did not clear the warning');

/* menu: Will says the rows are right */
var M = F.load(ss, { prompts: [] });
M.props.ROW_LAYOUT = C.props.ROW_LAYOUT;
t = st.cells[2]; st.cells[2] = st.cells[3]; st.cells[3] = t;
M.menuResetLayout();
check(/Clear the moved-rows warning/.test(M.alerts[0]) && M.load_().moved.length === 0, 'menu reset did not clear the warning: ' + M.alerts);
var nAlerts = M.alerts.length; M.menuAutoFillAll();
check(M.alerts.length === nAlerts, 'auto-fill still refused after the reset: ' + M.alerts.slice(nAlerts));

/* menu: edit warnings on the name and date columns */
var P = F.load(F.makeSeason());
P.menuProtectRows(); P.menuProtectRows();                              // running twice doesn't stack them
var sched = P.SpreadsheetApp.getActive().getSheetByName('Schedule'), staff = P.SpreadsheetApp.getActive().getSheetByName('Staff');
check(staff.getProtections().length === 1 && staff.getProtections()[0].info.warn === true && staff.getProtections()[0].info.range === 'A:A', 'Staff name column not warning-protected');
check(sched.getProtections().length === 1 && sched.getProtections()[0].info.range === 'A:C', 'Schedule A:C not warning-protected');
check(/Edit warnings are on/.test(P.alerts[1]), 'no confirmation: ' + P.alerts);
var W = F.load(F.makeSeason(), { webApp: true });
check(err(function () { W.menuProtectRows(); }) !== '' && !W.SpreadsheetApp.getActive().getSheetByName('Staff').getProtections().length, 'the web app could run the protect menu item');

if (fails) { console.error(fails + ' moved-rows check(s) failed'); process.exit(1); }
console.log('Moved rows: all checks pass');
