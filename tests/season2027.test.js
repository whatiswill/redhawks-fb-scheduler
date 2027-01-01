// Run: node tests/season2027.test.js  (also run by scripts/check.sh)  Add --report for numbers.
// The whole 2027 home season (tests/data/games-2027.csv, the confirmed schedule) run through the web
// app's own functions on a fake sheet, with what really happens in a season: staff changing
// availability from their phones, late party-deck sales, call-outs on the day, a rainout made up as a
// doubleheader, and someone quitting. 88 made-up staff shaped like the real roster; no real names.
var F = require('./fakesheet.js');
var fs = require('fs'), path = require('path');
var PIN = '4821';
var REPORT = process.argv.indexOf('--report') >= 0;
var seed = 7; function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }
var fails = [];
function check(ok, msg) { if (!ok && fails.indexOf(msg) < 0) fails.push(msg); }

/* ---------- the sheet ---------- */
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

/* ---------- counting Sheets calls, for the time estimate ---------- */
var calls = { read: 0, write: 0 }, log = {};
var RP = Object.getPrototypeOf(sched.getRange(1, 1));
['getValues', 'getDisplayValues', 'getFormulas', 'getValue'].forEach(function (f) { var o = RP[f]; RP[f] = function () { calls.read++; return o.apply(this, arguments); }; });
['setValues', 'setValue'].forEach(function (f) { var o = RP[f]; RP[f] = function () { calls.write++; return o.apply(this, arguments); }; });
function timed(label, fn) {
  var r0 = calls.read, w0 = calls.write, t0 = Date.now(), out = fn();
  var e = { ms: Date.now() - t0, read: calls.read - r0, write: calls.write - w0 };
  var L = log[label] = log[label] || { n: 0, ms: 0, read: 0, write: 0 };
  L.n++; L.ms = Math.max(L.ms, e.ms); L.read = Math.max(L.read, e.read); L.write = Math.max(L.write, e.write);
  return out;
}

var C = F.load(ss, { webApp: true });
function who(m, i, g) { return { name: i == null ? null : m.staff[i].name, label: g == null ? null : m.labels[g] }; }
function tryApi(label, fn) { try { return timed(label, fn); } catch (e) { check(false, label + ' failed: ' + e.message); return null; } }

/* ---------- rules the app must keep on every cell it writes ---------- */
var typedByWill = {};   // cells set by hand (call-out reasons, Will's picks): the app's own placements are checked
function checkGame(m, g, when) {
  m.staff.forEach(function (p, i) {
    var v = m.grid[i][g], key = i + ',' + g;
    if (!v || typedByWill[key] === v) return;
    var sp = SPOT[String(v).replace(/^\? /, '').toLowerCase()];
    if (!sp) return check(false, when + ' ' + m.labels[g] + ': app wrote "' + v + '" for ' + p.name);
    var st = staff[i];
    if (m.avail[i][g] !== 'Y' && !placedBefore[key]) check(false, when + ' ' + m.labels[g] + ': ' + p.name + ' placed while availability is "' + m.avail[i][g] + '"');
    if (st.wont.map(function (x) { return x.toLowerCase(); }).indexOf(sp.name.toLowerCase()) >= 0) check(false, m.labels[g] + ': ' + p.name + ' placed in no-go ' + sp.name);
    if (st.locked && sp.name !== st.home) check(false, m.labels[g] + ': ' + p.name + ' is locked to ' + st.home + ' but at ' + sp.name);
    if (sp.name !== st.home && st.roles.toLowerCase().split(/,\s*/).indexOf(sp.role) < 0) check(false, m.labels[g] + ': ' + p.name + ' cannot do ' + sp.role + ' at ' + sp.name);
    if (sp.deck && !String((m.decks[sp.name.toLowerCase()] || [])[g] || '').trim()) check(false, m.labels[g] + ': ' + p.name + ' on unsold deck ' + sp.name);
    if (p.former && !placedBefore[key]) check(false, m.labels[g] + ': former staff ' + p.name + ' placed');
  });
}
var placedBefore = {};   // placements made before the person changed availability or quit (those stay, by design)
function snapPlaced(m) { m.grid.forEach(function (row, i) { row.forEach(function (v, g) { if (v) placedBefore[i + ',' + g] = 1; }); }); }

/* ---------- the season ---------- */
var st = { availChanges: 0, stillOnAfterCant: 0, deckSales: 0, deckSeats: 0, deckFree: 0, deckMoved: 0, deckOpen: 0,
  callouts: 0, coveredFree: 0, coveredMove: 0, uncovered: 0, openAtFirstPitch: 0, seatsAtFirstPitch: 0 };
var first = tryApi('Auto-fill every game', function () { return C.apiAutoFill(PIN, 'all'); });
var m = C.load_();
for (var g = 0; g < G0; g++) checkGame(m, g, 'preseason');
snapPlaced(m);
var rainG = -1, QUIT = 30;

for (g = 0; g < G0; g++) {
  m = C.load_();
  var lbl = m.labels[g];
  // staff change availability from their phones for games in the next two weeks
  for (k = 0; k < 3; k++) {
    var i = Math.floor(rnd() * staff.length), tg = g + 1 + Math.floor(rnd() * 10);
    if (tg >= m.nGames || m.staff[i].former) continue;
    var to = m.avail[i][tg] === 'Y' ? 'N' : 'Y';
    if (tryApi('Staff page: save availability', function () { return C.apiStaffSave(staff[i].name, staff[i].phone.slice(-4), [{ g: tg, label: m.labels[tg], avail: to }], null, null); })) st.availChanges++;
  }
  snapPlaced(m);
  // two days out: auto-fill this game
  m = C.load_(); tryApi('Auto-fill this game', function () { return C.apiAutoFill(PIN, g, who(m, null, g)); });
  m = C.load_(); checkGame(m, g, 'game fill');
  // a deck sells 1-2 days out
  DECKS.forEach(function (deck) {
    if (rnd() > 0.3) return;
    m = C.load_(); st.deckSales++; st.deckSeats += SPOT[deck.toLowerCase()].need;
    tryApi('Deck sold', function () { return C.apiSetDeck(PIN, deck, g, 'Group ' + (g + 1), who(m, null, g)); });
    var d = tryApi('Fill the deck', function () { return C.apiFillSpot(PIN, g, deck, who(m, null, g)); });
    if (!d) return;
    st.deckFree += SPOT[deck.toLowerCase()].need - d.stillOpen;
    var left = d.stillOpen;
    while (left > 0) {
      var mv = timed('Move suggestions', function () { return C.apiMoves(PIN, g, deck); }).filter(function (x) { return !x.short; });
      if (!mv.length) break;
      m = C.load_();
      var r = tryApi('Move', function () { return C.apiMove(PIN, mv[0].idx, g, deck, who(m, mv[0].idx, g)); });
      if (!r) break;
      var cand = C.apiCandidates(PIN, g, r.movedFrom);
      if (cand.length) { m = C.load_(); C.apiSetCell(PIN, cand[0].idx, g, r.movedFrom, who(m, cand[0].idx, g)); typedByWill[cand[0].idx + ',' + g] = r.movedFrom; }
      st.deckMoved++; left--;
    }
    st.deckOpen += left;
    m = C.load_(); checkGame(m, g, 'deck');
  });
  // first pitch: who still holds a shift after telling the app they can't work it
  m = C.load_();
  m.staff.forEach(function (p, i) { if (C.cellAt_(m, i, g).w && m.avail[i][g] === 'N') st.stillOnAfterCant++; });
  // call-outs on the day
  var nCall = 1 + Math.floor(rnd() * 3);
  for (k = 0; k < nCall; k++) {
    m = C.load_();
    var working = []; m.staff.forEach(function (p, i) { var c = C.cellAt_(m, i, g); if (c.w && c.s && !c.a) working.push(i); });
    if (!working.length) break;
    var i2 = pick(working), reason = pick(['Sick', 'Called out', 'No-show']);
    var d2 = tryApi('Drop (call-out)', function () { return C.apiDrop(PIN, i2, g, reason, who(m, i2, g)); });
    if (!d2) continue;
    typedByWill[i2 + ',' + g] = reason; st.callouts++;
    var cand2 = timed('Cover list', function () { return C.apiCandidates(PIN, g, d2.droppedSpot); });
    cand2.forEach(function (c) { check(c.idx !== i2, lbl + ': cover list offers the person who dropped'); });
    m = C.load_();
    if (cand2.length) {
      C.apiSetCell(PIN, cand2[0].idx, g, '? ' + d2.droppedSpot, who(m, cand2[0].idx, g));
      m = C.load_(); C.apiSetCell(PIN, cand2[0].idx, g, d2.droppedSpot, who(m, cand2[0].idx, g));
      typedByWill[cand2[0].idx + ',' + g] = d2.droppedSpot; st.coveredFree++;
    } else {
      var mv2 = C.apiMoves(PIN, g, d2.droppedSpot).filter(function (x) { return !x.short; });
      if (mv2.length && tryApi('Move', function () { return C.apiMove(PIN, mv2[0].idx, g, d2.droppedSpot, who(m, mv2[0].idx, g)); })) { typedByWill[mv2[0].idx + ',' + g] = d2.droppedSpot; st.coveredMove++; }
      else st.uncovered++;
    }
  }
  m = C.load_();
  var o = C.openSpots_(m, g); st.openAtFirstPitch += o.length ? 1 : 0;
  o.forEach(function (x) { var mm = x.match(/ x(\d+)$/); st.seatsAtFirstPitch += mm ? +mm[1] : 1; });
  // Sat 6/12 rained out, made up as game 2 of a doubleheader on Sun 6/13 (added at the bottom of Games)
  if (lbl === 'Sat 6/12') {
    rainG = g;
    tryApi('Clear a game', function () { return C.apiClearGame(PIN, g, who(m, null, g)); });
    var gm = ss.getSheetByName('Games'), row = gm.getLastRow() + 1;
    [['Sun 6/13/2027'], ['4:30 PM'], ['2:30 PM'], ['WPG - makeup, game 2']].forEach(function (v, c) { gm.put(row, c + 1, v[0]); });
    var after = tryApi('Load after adding a game', function () { return C.apiLoad(PIN); });
    check(after && after.games.length === G0 + 1, 'the app should see the makeup game');
    check(sched.raw(1, 4 + G0) === '6/13' && sched.raw(2, 4 + G0) === 'Sun' && sched.raw(3, 4 + G0) === '4:30 PM' && avail.raw(1, 4 + G0) === '6/13',
      'the makeup game\'s column should get its date and times on Schedule and Availability: ' + [sched.raw(1, 4 + G0), sched.raw(2, 4 + G0), avail.raw(1, 4 + G0)].join(' | '));
    // the doubleheader crew answers for game 2 from their phones
    m = C.load_();
    staff.forEach(function (p, i) {
      if (m.avail[i][g + 1] === 'Y' && rnd() < 0.8)
        tryApi('Staff page: save availability', function () { return C.apiStaffSave(p.name, p.phone.slice(-4), [{ g: G0, label: m.labels[G0], avail: 'Y' }], null, null); });
    });
    m = C.load_(); tryApi('Auto-fill this game', function () { return C.apiAutoFill(PIN, G0, who(m, null, G0)); });
    m = C.load_(); checkGame(m, G0, 'makeup');
    check(C.seasonCounts_(m).reduce(function (a, b) { return a + b; }) > 0 && m.grid.some(function (r) { return r[G0]; }), 'the makeup game should get a crew');
  }
  // an alternate quits after the Fourth of July
  if (lbl === 'Sun 7/4') {
    m = C.load_();
    tryApi('Mark former staff', function () { return C.apiSaveStaff(PIN, QUIT, { former: true }, { name: m.staff[QUIT].name }); });
  }
}
m = C.load_();
for (g = 0; g < m.nGames; g++) checkGame(m, g, 'end');
var quitLeft = 0; for (g = 0; g < m.nGames; g++) if (g > 26 && C.cellAt_(m, QUIT, g).w) quitLeft++;
var names = C.apiStaffNames(); check(names.indexOf(staff[QUIT].name) < 0, 'former staff still on the staff page name list');

if (REPORT) {
  console.log(m.nGames + ' games (51 + makeup), ' + staff.length + ' staff. First auto-fill: ' + (first && first.message));
  console.log(JSON.stringify(st));
  console.log('quitter still holds ' + quitLeft + ' later shift(s); ' + C.problems_(m, m.labels).length + ' lines under Check for problems');
  Object.keys(log).forEach(function (k) { var L = log[k]; console.log('  ' + k + ': x' + L.n + ', max ' + L.ms + ' ms here, ' + L.read + ' reads + ' + L.write + ' writes'); });
}
if (fails.length) { console.error('2027 season test failed:\n  ' + fails.slice(0, 30).join('\n  ')); process.exit(1); }
console.log('2027 season test: ' + m.nGames + ' games with a rainout doubleheader, ' + staff.length + ' staff, call-outs, late decks, a quit: every rule holds');
