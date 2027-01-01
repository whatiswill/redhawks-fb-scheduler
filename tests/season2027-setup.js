// A made-up 2027 RedHawks season on the fake sheet, shaped like the real roster: the confirmed 2027 home
// games (tests/data/games-2027.csv), 87 made-up staff ("Staff 01".., 701-555 phones, no real people),
// the 2026 stands and spots, and availability that follows real patterns (students leave in August,
// weekday day games are thin, July 4 weekend is thin). Used by tests/season2027.test.js, and meant to be
// reused by other checks (staffing gaps, demos).
//
//   var S = require('./season2027-setup.js').build();   // same season every time (seeded)
//   S.ss     fake spreadsheet (Games, Spots, Staff, Schedule, Availability), ready for fakesheet.load(S.ss)
//   S.staff  [{name, group, home, locked, roles, kind: 'adult'|'student', wont[], prefers[], phone}]
//   S.games  [[date, first pitch, staff report, opponent]]   S.SPOT  spot name (lower case) -> {name, role, need, deck}
//   S.rnd(), S.pick(list)   the seeded random numbers the season was built with, for events that follow
var F = require('./fakesheet.js');
var fs = require('fs'), path = require('path');

function build(seedValue) {
  var seed = seedValue || 7;
  function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  var games = fs.readFileSync(path.join(__dirname, 'data', 'games-2027.csv'), 'utf8').trim().split('\n').slice(1).map(function (l) { return l.split(','); });
  var G0 = games.length;
  var ss = new F.Spreadsheet('2027 season test');
  ss.add('Games', [['Date', 'First pitch', 'Staff report', 'Opponent / promotion']].concat(games));
  var spotRows = [];
  function spot(n, area, role, need, deck) { spotRows.push([n, area, role, need, deck ? 'Party deck' : 'Every game', '']); }
  var STANDS = ['Beer Garden', 'Leines', 'CAPS', 'Coors', 'Captains Corner', 'Kona', 'Drekker', 'Satellite'];
  STANDS.forEach(function (n) { spot(n, 'Beer stands', 'Beer', 2); });
  [3, 4, 5, 6].forEach(function (n) { spot('Conc. Beer ' + n, 'Concourse', 'Beer', 1); });
  for (var t = 1; t <= 13; t++) spot('Conc. Till ' + t, 'Concourse', 'Till', 1);
  spot('Food Runner', 'Concourse', 'Runner', 8); spot('Ice Cream', 'Concourse', 'Till', 1);
  spot('1st Base DD', 'Concourse', 'Till', 1); spot('3rd Base DD', 'Concourse', 'Till', 1); spot('Hot Dog Cart', 'Concourse', 'Till', 1);
  spot('Suite Bar', 'Suites', 'Bar', 2); spot('Suite Server', 'Suites', 'Suite Server', 6); spot('Kitchen', 'Suites', 'Cook', 2);
  var DECKS = ['UND Deck', 'Surfside Patio', 'Picnic'];
  spot('UND Deck', 'Decks', 'Beer', 3, true); spot('Surfside Patio', 'Decks', 'Beer', 2, true); spot('Picnic', 'Decks', 'Beer', 2, true);
  ss.add('Spots', [['Spot', 'Area', 'Role needed', 'Staff needed', 'When', 'Also called']].concat(spotRows));
  var SPOT = {}; spotRows.forEach(function (r) { SPOT[r[0].toLowerCase()] = { name: r[0], role: r[2].toLowerCase(), need: r[3], deck: r[4] === 'Party deck' }; });

  var staff = [];
  function person(group, home, locked, roles, kind) { staff.push({ group: group, home: home, locked: locked, roles: roles, kind: kind || 'adult' }); }
  STANDS.forEach(function (s) { person('Owners', s, true, 'Beer'); person('Owners', s, true, 'Beer'); });
  for (var k = 0; k < 20; k++) person('Alternates', '', false, k % 3 ? 'Beer' : 'Beer, Bar', k % 2 ? 'student' : 'adult');
  [3, 4, 5, 6].forEach(function (n) { person('Conc. Beer', 'Conc. Beer ' + n, false, 'Beer'); });
  for (k = 1; k <= 13; k++) person('Tills', 'Conc. Till ' + k, false, 'Till', k % 3 ? 'student' : 'adult');
  for (k = 0; k < 2; k++) person('Tills', '', false, 'Till', 'student');
  for (k = 0; k < 14; k++) person('Food Runners', 'Food Runner', false, 'Runner', 'student');
  person('Ice Cream', 'Ice Cream', true, 'Till'); person('Dippin Dots', '1st Base DD', false, 'Till', 'student'); person('Dippin Dots', '3rd Base DD', false, 'Till', 'student');
  person('Hot Dog', 'Hot Dog Cart', false, 'Till');
  for (k = 0; k < 9; k++) person('Suites', k < 2 ? 'Suite Bar' : 'Suite Server', false, k < 2 ? 'Bar, Suite Server' : 'Suite Server');
  person('Kitchen', 'Kitchen', true, 'Cook'); person('Kitchen', 'Kitchen', false, 'Cook');
  for (k = 0; k < 3; k++) person('Interns', '', false, 'Runner, Till', 'student');
  var nonDeck = spotRows.filter(function (r) { return r[4] !== 'Party deck'; }).map(function (r) { return r[0]; });
  staff.forEach(function (p, i) {
    p.name = 'Staff ' + (i < 9 ? '0' : '') + (i + 1); p.phone = '701-555-' + (1000 + i); p.wont = []; p.prefers = [];
    if (!p.locked && rnd() < 0.3) p.wont.push(pick(nonDeck.filter(function (n) { return n !== p.home; })));
    if (rnd() < 0.15) p.wont.push(pick(DECKS));
    if (!p.home && rnd() < 0.4) p.prefers.push(pick(nonDeck));
  });
  ss.add('Staff', [['Name', 'Group', 'Home spot', 'Locked to home spot', 'Can work', "Won't work", 'Prefers', 'Phone', 'Email', 'Notes', 'Former staff']]
    .concat(staff.map(function (p) { return [p.name, p.group, p.home, p.locked ? 'Yes' : 'No', p.roles, p.wont.join(', '), p.prefers.join(', '), p.phone, '', '', '']; })));
  var sched = ss.add('Schedule', []), avail = ss.add('Availability', [['Name', 'Group', 'Home spot']]);
  sched.put(6, 3, 'UND Deck'); sched.put(7, 3, 'Surfside Patio'); sched.put(8, 3, 'Picnic'); sched.put(9, 3, 'Open spots');
  function availFor(p, g) {
    var d = games[g][0], rate = p.locked ? 0.85 : p.group === 'Alternates' ? 0.5 : 0.7;
    if (p.kind === 'student' && /^\w+ (8|9)\//.test(d)) rate = 0.25;                       // back to school
    if (p.kind === 'adult' && /AM|12:30/.test(games[g][1]) && !/^Sun/.test(d)) rate *= 0.4;   // weekday day games
    if (/ 7\/(2|3|4)\//.test(d)) rate *= 0.6;                                              // July 4 weekend
    return rnd() < rate ? 'Y' : 'N';
  }
  staff.forEach(function (p, i) {
    var sr = i + 2;
    sched.put(11 + i, 1, '=Staff!B' + sr); sched.put(11 + i, 2, '=Staff!A' + sr); sched.put(11 + i, 3, '=Staff!C' + sr);
    avail.put(2 + i, 1, '=Staff!A' + sr); avail.put(2 + i, 2, '=Staff!B' + sr); avail.put(2 + i, 3, '=Staff!C' + sr);
    for (var g = 0; g < G0; g++) avail.put(2 + i, 4 + g, availFor(p, g));
  });
  games.forEach(function (r, g) {   // headers as "Start a new season" writes them
    var d = r[0].split(' '); sched.put(1, 4 + g, d[1].replace(/\/\d{4}$/, '')); sched.put(2, 4 + g, d[0]); sched.put(3, 4 + g, r[1]); sched.put(4, 4 + g, r[2]); sched.put(5, 4 + g, r[3]);
    avail.put(1, 4 + g, d[1].replace(/\/\d{4}$/, ''));
  });
  // Like a real tab: exactly as many columns as the season needs (what setup and Start a new season leave), and Sheets' limits enforced.
  [sched, avail].forEach(function (sh) { sh.maxC = 3 + G0; sh.maxR = sh === sched ? 11 + staff.length + 10 : staff.length + 10; sh.strict = true; });
  return { ss: ss, staff: staff, games: games, G0: G0, SPOT: SPOT, DECKS: DECKS, STANDS: STANDS, spotRows: spotRows,
    sched: sched, avail: avail, rnd: rnd, pick: pick };
}

module.exports = { build: build };
