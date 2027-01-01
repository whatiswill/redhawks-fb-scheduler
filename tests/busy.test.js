// Run: node tests/busy.test.js  (also run by scripts/check.sh)
// The first invitation text goes to about 75 staff, and many save within a minute or two. Staff saves
// keep the locked part tiny, the phone retries by itself when busy, and a retried or repeated save can't
// save twice or undo a newer change. Made-up staff only.
var F = require('./fakesheet.js');
var fs = require('fs'), path = require('path');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }

/* ---------- a made-up sheet: 75 staff, the 51 home games of 2027 ---------- */
function bigSeason(nStaff) {
  var games = fs.readFileSync(path.join(__dirname, 'data', 'games-2027.csv'), 'utf8').trim().split('\n').slice(1).map(function (l) { return l.split(','); });
  var ss = new F.Spreadsheet('Busy test');
  ss.add('Games', [['Date', 'First pitch', 'Staff report', 'Opponent / promotion']].concat(games.map(function (g) { return g.slice(0, 4); })));
  var staff = [['Name', 'Group', 'Home spot', 'Locked to home spot', 'Can work', "Won't work", 'Prefers', 'Phone', 'Email', 'Notes', 'Former staff']];
  for (var i = 0; i < nStaff; i++) staff.push(['Person ' + (i + 1), 'Runners', 'Food Runner', 'No', 'Runner', '', '', '701-555-' + (1000 + i), '', '', '']);
  ss.add('Staff', staff);
  ss.add('Spots', [['Spot', 'Area', 'Role needed', 'Staff needed', 'When', 'Also called'], ['Food Runner', 'Concourse', 'Runner', 10, 'Every game', ''], ['Picnic', 'Decks', 'Runner', 2, 'Party deck', '']]);
  var sched = ss.add('Schedule', []), avail = ss.add('Availability', [['Name', 'Group', 'Home spot']]);
  sched.put(6, 3, 'Picnic'); sched.put(9, 3, 'Open spots');
  for (i = 0; i < nStaff; i++) {
    var sr = i + 2;
    sched.put(11 + i, 1, '=Staff!B' + sr); sched.put(11 + i, 2, '=Staff!A' + sr); sched.put(11 + i, 3, '=Staff!C' + sr);
    avail.put(2 + i, 1, '=Staff!A' + sr); avail.put(2 + i, 2, '=Staff!B' + sr); avail.put(2 + i, 3, '=Staff!C' + sr);
  }
  sched.maxC = avail.maxC = 3 + games.length;
  return { ss: ss, nGames: games.length };
}

/* ---------- counting sheet calls, and which ones happen while holding the lock ---------- */
function counter(ss, C) {
  var proto = ss.getSheetByName('Staff').getRange(1, 1).constructor.prototype, n = { inLock: 0, all: 0 };
  ['getValues', 'getValue', 'getDisplayValues', 'getFormulas', 'setValues', 'setValue'].forEach(function (k) {
    if (proto[k].counted) return;
    var orig = proto[k];
    proto[k] = function () { if (counter.on) { counter.on.all++; if (counter.C.locks.held) counter.on.inLock++; } return orig.apply(this, arguments); };
    proto[k].counted = true;
  });
  counter.C = C; counter.on = n;
  return n;
}
function code(i) { return String(1000 + i); }

/* 1. The locked part of a staff save is a handful of sheet calls, not a whole-sheet read. */
var B = bigSeason(75), C = F.load(B.ss, { webApp: true });
C.apiStaffNames();                                                     // first look remembers the layout
var waits = [];
var realLock = C.LockService.getScriptLock;
C.LockService.getScriptLock = function () { var l = realLock(); var w = l.waitLock; l.waitLock = function (ms) { waits.push(ms); return w(ms); }; return l; };
var all = []; for (var g = 0; g < B.nGames; g++) all.push({ g: g, label: C.load_().labels[g], avail: g % 3 ? 'Y' : 'N', from: '' });
var n = counter(B.ss, C);
C.apiStaffSave('Person 1', code(0), all, ['Picnic'], null);
counter.on = null;
check(n.inLock <= 8, 'a full-season staff save made ' + n.inLock + ' sheet calls while holding the lock (should be a handful)');
check(waits[waits.length - 1] === 10000, 'staff saves should wait at most 10 s for the lock, then let the phone retry: ' + waits);
var av = B.ss.getSheetByName('Availability');
check(av.raw(2, 4) === 'N' && av.raw(2, 5) === 'Y' && av.raw(2, 1) === '=Staff!A2', 'first save wrote the wrong cells, or touched the name column');
check(B.ss.getSheetByName('Staff').raw(2, 6) === 'Picnic', 'won\'t work not saved');
var perSave = { inLock: n.inLock, all: n.all };
if (process.env.VERBOSE) console.log('one save: ' + JSON.stringify(perSave));

/* 2. A repeated save (the reply got lost, the phone sent it again) changes nothing and reports nothing. */
var before = JSON.stringify(av.cells);
var again = C.apiStaffSave('Person 1', code(0), all, ['Picnic'], null);
check(JSON.stringify(av.cells) === before && again.kept.length === 0, 'sending the same save twice changed something: kept ' + again.kept);

/* 3. A late save can't undo a newer change: Will marked game 2 N after the page opened with it blank. */
av.put(3, 5, 'N');                                                     // Person 2, game 2 (column E)
var res = C.apiStaffSave('Person 2', code(1), [{ g: 1, label: all[1].label, avail: 'Y', from: '' }, { g: 2, label: all[2].label, avail: 'Y', from: '' }], null, null);
check(av.raw(3, 5) === 'N' && res.kept.join() === all[1].label, 'a late save put back an older answer over Will\'s change: ' + av.raw(3, 5) + ' kept ' + res.kept);
check(av.raw(3, 6) === 'Y', 'the other game in that save was not written');
check(/being updated/.test(err(function () { var t = av.cells[4]; av.cells[4] = av.cells[5]; av.cells[5] = t; C.apiStaffSave('Person 3', code(2), [{ g: 0, label: all[0].label, avail: 'Y', from: '' }], null, null); })),
  'a save onto a row that now shows someone else must be refused');
var t = av.cells[4]; av.cells[4] = av.cells[5]; av.cells[5] = t;

/* 4. Seventy-five people answer within two minutes of the invitation text.
 *    Apps Script can't be run here, so time is simulated: each save really runs against the fake sheet,
 *    in the order the lock would let them through, and each sheet call is counted as MS_PER_CALL. A save
 *    that would wait more than 10 s for the lock is answered "busy", and the phone retries the way the
 *    staff page does (same waits, same jitter). Some replies are "lost", so the phone sends again. */
function crowd(msPerCall, seed) {
  var rnd = (function (s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })(seed);
  var B = bigSeason(75), C = F.load(B.ss, { webApp: true }), labels = C.load_().labels;
  var WAITS = [2, 3, 5, 8, 12, 18, 25, 30, 30];                           // the staff page's RETRY_WAITS
  var people = [], events = [], lockFree = 0, busy = 0, retried = {}, done = {}, lost = 0, willChanged = [];
  for (var i = 0; i < 75; i++) {
    var want = labels.map(function () { return rnd() < 0.7 ? 'Y' : 'N'; });
    people.push({ i: i, want: want, changes: want.map(function (a, g) { return { g: g, label: labels[g], avail: a, from: '' }; }) });
    events.push({ t: rnd() * 120, kind: 'send', p: i, attempt: 0 });
  }
  for (var k = 0; k < 6; k++) { var who = Math.floor(rnd() * 75), gg = Math.floor(rnd() * labels.length); events.push({ t: rnd() * 120, kind: 'will', p: who, g: gg }); }
  var av = B.ss.getSheetByName('Availability'), n = counter(B.ss, C), finish = 0;
  while (events.length) {
    events.sort(function (a, b) { return a.t - b.t; });
    var e = events.shift();
    if (e.kind === 'will') {                                           // Will marks someone N by hand
      av.put(2 + e.p, 4 + e.g, 'N'); willChanged.push(e); continue;
    }
    var pre = 2 * perSave.all * msPerCall / 1000;                      // reading the sheet before the lock (generous)
    var atLock = e.t + pre, wait = Math.max(0, lockFree - atLock);
    if (wait > 10) {                                                   // "busy": the phone waits and tries again
      busy++; retried[e.p] = 1;
      if (e.attempt >= WAITS.length) return { failed: e.p };
      events.push({ t: atLock + 10 + WAITS[e.attempt] * (0.6 + rnd() * 0.8), kind: 'send', p: e.p, attempt: e.attempt + 1 });
      continue;
    }
    n.inLock = 0; n.all = 0;
    var r = C.apiStaffSave('Person ' + (e.p + 1), code(e.p), people[e.p].changes, null, null);
    var held = Math.max(1, n.inLock) * msPerCall / 1000;
    lockFree = atLock + wait + held;
    if (!done[e.p] && rnd() < 0.05) { lost++; done[e.p] = 'lost'; events.push({ t: lockFree + 3, kind: 'send', p: e.p, attempt: e.attempt }); continue; }
    done[e.p] = r; finish = Math.max(finish, lockFree + n.all * msPerCall / 1000);
  }
  // every answer landed, except cells Will changed first, which are kept and reported
  var wrong = [], keptOk = true;
  people.forEach(function (p) {
    p.want.forEach(function (a, g) {
      var cell = av.raw(2 + p.i, 4 + g), byWill = willChanged.some(function (w) { return w.p === p.i && w.g === g; });
      if (!byWill && cell !== a) wrong.push(p.i + ':' + g);
      if (byWill && cell !== 'N') keptOk = false;
    });
  });
  return { busy: busy, retried: Object.keys(retried).length, lost: lost, wrong: wrong, keptOk: keptOk, finish: finish,
    saved: Object.keys(done).filter(function (k) { return done[k] && done[k] !== 'lost'; }).length };
}
[[100, 7], [250, 11], [600, 13]].forEach(function (c) {
  var r = crowd(c[0], c[1]);
  check(!r.failed && r.saved === 75, c[0] + ' ms per sheet call: not everyone saved (' + JSON.stringify(r) + ')');
  check(!r.wrong.length, c[0] + ' ms per sheet call: answers on the sheet differ from what people picked: ' + r.wrong.slice(0, 5));
  check(r.keptOk, c[0] + ' ms per sheet call: a save overwrote a change Will made after the page opened');
  if (process.env.VERBOSE) console.log(c[0] + ' ms/call: ' + JSON.stringify(r));
});

/* 5. The staff page's retry rules match what the server sends. */
var html = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.html'), 'utf8');
var re = new RegExp(html.match(/var RETRY_RE = \/(.*)\/i;/)[1], 'i');
check(re.test('The scheduler is busy saving other changes. Nothing was saved: wait a few seconds and try again.'), 'the page would not retry the server\'s busy message');
check(re.test('Service invoked too many times for one day') && re.test('Too many simultaneous invocations: Spreadsheets') && re.test('NetworkError: Connection failure due to HTTP 0'), 'the page would not retry Google\'s busy or network errors');
['Too many wrong tries. Wait 15 minutes, then try again, or text Will.', 'That does not match the phone number we have for you. 4 tries left. Ask Will to check it.',
 'The schedule is being updated right now. Try again in a little while, or text Will.', 'The game list changed since you opened this page. Reload it, then make your changes again.', 'Name not found. Ask Will to add you.']
  .forEach(function (m) { check(!re.test(m), 'the page would keep retrying: ' + m); });

if (fails) { console.error(fails + ' busy check(s) failed'); process.exit(1); }
console.log('Busy saves (75 people in two minutes, retries, no double saves): all checks pass');
