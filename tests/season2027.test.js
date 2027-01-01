// Run: node tests/season2027.test.js  (also run by scripts/check.sh)  Add --report for numbers.
// The whole 2027 home season (tests/data/games-2027.csv, the confirmed schedule) run through the web
// app's own functions on a fake sheet, with what really happens in a season: staff changing
// availability from their phones, late party-deck sales, call-outs on the day, a rainout made up as a
// doubleheader, and someone quitting. Made-up staff from season2027-setup.js; no real names.
var F = require('./fakesheet.js');
var S = require('./season2027-setup.js').build();
var PIN = '4821';
var REPORT = process.argv.indexOf('--report') >= 0;
var rnd = S.rnd, pick = S.pick, ss = S.ss, staff = S.staff, games = S.games, G0 = S.G0, SPOT = S.SPOT, DECKS = S.DECKS, sched = S.sched, avail = S.avail;
var fails = [];
function check(ok, msg) { if (!ok && fails.indexOf(msg) < 0) fails.push(msg); }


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
var rainG = -1, QUIT = 30, quitOffered = 0, quitCleared = 0;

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
    C.setToday(new Date(2027, 6, 5));                                       // Mon 7/5: the Fourth and everything before is past
    m = C.load_();
    var before = m.grid[QUIT].slice(0, g + 1).join('|');
    var sv = tryApi('Mark former staff', function () { return C.apiSaveStaff(PIN, QUIT, { former: true }, { name: m.staff[QUIT].name }); });
    quitOffered = sv && sv.upcoming ? sv.upcoming.length : 0;
    var cl = tryApi('Clear their upcoming shifts', function () { return C.apiClearUpcoming(PIN, QUIT, { name: m.staff[QUIT].name }); });
    quitCleared = cl ? cl.cleared.length : 0;
    m = C.load_();
    check(m.grid[QUIT].slice(0, g + 1).join('|') === before, 'clearing a quitter\'s shifts changed a past game');
    check(quitOffered > 0 && quitCleared === quitOffered, 'quitter: offered ' + quitOffered + ', cleared ' + quitCleared);
  }
}
m = C.load_();
for (g = 0; g < m.nGames; g++) checkGame(m, g, 'end');
var quitLeft = 0; for (g = 0; g < m.nGames; g++) if (g > 26 && g < G0 && C.cellAt_(m, QUIT, g).w) quitLeft++;
check(quitLeft === 0, 'the quitter still holds ' + quitLeft + ' later shift(s) after clearing');
var names = C.apiStaffNames(); check(names.indexOf(staff[QUIT].name) < 0, 'former staff still on the staff page name list');

if (REPORT) {
  console.log(m.nGames + ' games (51 + makeup), ' + staff.length + ' staff. First auto-fill: ' + (first && first.message));
  console.log(JSON.stringify(st));
  console.log('quitter: ' + quitCleared + ' upcoming shift(s) offered and cleared, ' + quitLeft + ' left; ' + C.problems_(m, m.labels).length + ' lines under Check for problems');
  Object.keys(log).forEach(function (k) { var L = log[k]; console.log('  ' + k + ': x' + L.n + ', max ' + L.ms + ' ms here, ' + L.read + ' reads + ' + L.write + ' writes'); });
}
if (fails.length) { console.error('2027 season test failed:\n  ' + fails.slice(0, 30).join('\n  ')); process.exit(1); }
console.log('2027 season test: ' + m.nGames + ' games with a rainout doubleheader, ' + staff.length + ' staff, call-outs, late decks, a quit: every rule holds');
