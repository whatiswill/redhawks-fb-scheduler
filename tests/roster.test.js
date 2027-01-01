// Run: node tests/roster.test.js  (also run by scripts/check.sh)
// Staff tab typos, former staff and the call-out record. Made-up staff only.
var fs = require('fs'), path = require('path'), vm = require('vm');
var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');
var sandbox = { module: { exports: {} } };
vm.runInNewContext(src, sandbox);
var C = sandbox.module.exports;
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function has(list, re, msg) { check(list.some(function (s) { return re.test(s); }), msg + '\n  got: ' + JSON.stringify(list, null, 1)); }

var spots = [
  { name: 'Kona', role: 'Beer', need: 1, aka: [] }, { name: 'Leines', role: 'Beer', need: 1, aka: [] },
  { name: 'Conc. Beer 6', role: 'Beer', need: 1, aka: [] }, { name: 'Food Runner', role: 'Runner', need: 2, aka: [] },
  { name: 'Suite Server', role: 'Suite Server', need: 1, aka: [] }, { name: 'Surfside Patio', role: 'Beer', need: 2, deck: true, aka: [] }
];
function person(name, o) {
  var p = { name: name, group: 'Test', home: o.home || '', locked: !!o.locked, former: !!o.former,
    rawRoles: o.roles || [], rawWont: o.wont || [], rawPrefers: o.prefers || [] };
  p.roles = p.rawRoles.map(function (x) { return x.toLowerCase(); });
  p.wont = p.rawWont.map(function (x) { return x.toLowerCase(); });
  p.prefers = p.rawPrefers.map(function (x) { return x.toLowerCase(); });
  return p;
}
var staff = [
  person('Avery Test', { home: 'Kona', locked: true, roles: ['Beer'] }),                        // row 2: clean
  person('Blake Test', { home: 'Leine Lodge', locked: true, roles: ['Beer'] }),                 // row 3: short form as home spot
  person('Casey Test', { home: 'Food Runer', roles: ['Runners'] }),                             // row 4: typos
  person('Drew Test', { roles: ['Kona'] }),                                                     // row 5: spot under Can work
  person('Emery Test', { roles: ['Beer'], wont: ['Surfside'], prefers: ['Conc Beer 6', 'Moon Deck'] }), // row 6
  person('Finley Test', { locked: true, roles: ['Beer'] }),                                     // row 7: locked, no home
  person('Gray Test', { home: 'Kona', locked: true, roles: ['Beer'], wont: ['Kona'] }),         // row 8: locked but no-go home
  person('Avery Test', { roles: ['Beer'] }),                                                    // row 9: same name twice
  person('Harper Test', { home: 'Bogus Stand', roles: ['Nonsense'], former: true })             // row 10: former, ignored
];
var p = C.staffProblems_({ spots: spots, staff: staff });
check(!p.some(function (s) { return /row 2 \(/.test(s); }), 'clean row 2 flagged: ' + JSON.stringify(p));
has(p, /row 3 \(Blake Test\): home spot "Leine Lodge" is not on the Spots tab, so they are never scheduled\. Did you mean "Leines"\?/, 'short form home spot');
has(p, /row 4 \(Casey Test\): home spot "Food Runer".*Did you mean "Food Runner"/, 'home spot typo');
has(p, /row 4 \(Casey Test\): Can work has "Runners".*Did you mean "Runner"/, 'role typo');
has(p, /row 5 \(Drew Test\): Can work has "Kona".*That is a spot name/, 'spot under Can work');
has(p, /row 5 \(Drew Test\): has no home spot and no role/, 'nobody-can-place person');
has(p, /row 6 \(Emery Test\): Won't work has "Surfside".*no-go is ignored.*Did you mean "Surfside Patio"/, 'no-go short form');
has(p, /row 6 \(Emery Test\): Prefers has "Conc Beer 6".*Did you mean "Conc. Beer 6"/, 'prefers typo');
has(p, /row 6 \(Emery Test\): Prefers has "Moon Deck", which is not on the Spots tab, so that preference is ignored\.$/, 'no guess when nothing is close');
has(p, /row 7 \(Finley Test\): only works their home spot, but has no home spot/, 'locked with no home');
has(p, /row 8 \(Gray Test\): only works Kona but also lists it under Won't work/, 'locked + no-go home');
has(p, /row 9: Avery Test is also on row 2/, 'duplicate name');
check(!p.some(function (s) { return /Harper/.test(s); }), 'former staff should not be checked');
check(C.closest_('Bear', ['Beer', 'Bar']) === '', 'a tie should give no guess, got ' + C.closest_('Bear', ['Beer', 'Bar']));

// Former staff: never a candidate, never auto-filled, flagged if still on an upcoming game.
var m = { spots: spots, staff: [person('Ivy Test', { home: 'Kona', locked: true, roles: ['Beer'], former: true }), person('Jo Test', { roles: ['Beer'] })],
  grid: [['', '', 'Kona'], ['', '', '']], avail: [['Y', 'Y', 'Y'], ['Y', 'Y', 'Y']], decks: {},
  gameRows: [['Fri 5/7/2027'], ['Sat 5/8/2027'], ['Sun 5/9/2027']], today: new Date(2027, 4, 8).getTime() };
var c = C.candidates_(m, 0, spots[0]);
check(c.length === 1 && c[0].name === 'Jo Test', 'former staff offered as a replacement: ' + JSON.stringify(c));
C.autoFillGame_(m, 0);
check(m.grid[0][0] === '' && m.grid[1][0] === 'Kona', 'auto-fill used former staff: ' + JSON.stringify(m.grid));
m.grid[0][0] = 'Kona';   // a past game they worked before leaving: no problem
var probs = C.problems_(m, ['5/7', '5/8', '5/9']);
check(!probs.some(function (s) { return /^5\/7: Ivy Test is marked as former/.test(s); }), 'a past shift of former staff was flagged');
has(probs, /^5\/9: Ivy Test is marked as former staff but is still scheduled\./, 'upcoming shift of former staff');

// Former staff are never suggested to move over when nobody is free (and don't count as cover).
var m3 = { spots: spots, staff: [person('Lee Test', { roles: ['Beer'], former: true }), person('Mo Test', { roles: ['Beer'] })],
  grid: [['Leines'], ['Conc. Beer 6']], avail: [['Y'], ['Y']], decks: {}, gameRows: [['Fri 5/7/2027']], today: new Date(2027, 4, 1).getTime() };
var mv = C.moveCandidates_(m3, 0, spots[0]).map(function (x) { return x.name; });
check(mv.indexOf('Lee Test') < 0 && mv.indexOf('Mo Test') >= 0, 'move suggestions for Kona: ' + JSON.stringify(mv) + ', want Mo Test and not former Lee Test');

// Call-outs: the reason stays in the cell, frees the spot and is counted.
var idx = C.spotIndex_(spots);
['Sick', 'Called out', 'No-show', 'Dropped', 'no show', 'Callout'].forEach(function (v) {
  var r = C.parseCell_(v, 'Kona', idx);
  check(r.off && !r.w && r.s === '', v + ' should read as out: ' + JSON.stringify(r));
});
var m2 = { spots: spots, staff: [person('Kai Test', { home: 'Kona', roles: ['Beer'] })],
  grid: [['Sick', 'Called out', 'OFF', 'Kona', 'No-show', 'N/A']], avail: [['N', 'N', 'Y', 'Y', 'N', 'N']], decks: {} };
check(C.calloutCounts_(m2)[0] === 3, 'call-outs counted ' + C.calloutCounts_(m2)[0] + ', want 3 (OFF and N/A are not call-outs)');
check(C.seasonCounts_(m2)[0] === 1, 'games worked ' + C.seasonCounts_(m2)[0] + ', want 1');
check(C.openSpots_(m2, 0).indexOf('Kona') >= 0, 'a called-out shift should leave the spot open');

if (fails) { console.error(fails + ' roster check(s) failed'); process.exit(1); }
console.log('Roster checks (typos, former staff, call-outs): all pass');
