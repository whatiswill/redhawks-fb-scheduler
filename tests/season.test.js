// Run: node tests/season.test.js  (also run by scripts/check.sh)
// Runs the real auto-fill and replacement finder from Code.gs over a made-up full season
// (54 home games with doubleheaders, 80 made-up staff) and checks every scheduling rule.
// No real names, phones or emails: staff are "Staff 01".."Staff 80".
var fs = require('fs'), path = require('path'), vm = require('vm');
var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');
var sandbox = { module: { exports: {} } };
vm.runInNewContext(src, sandbox);
var C = sandbox.module.exports;

var seed = 20270507;
function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
function pick(a) { return a[Math.floor(rnd() * a.length)]; }

// ---- spots: shaped like the 2026 sheet ----
var spots = [];
function spot(name, role, need, deck) { spots.push({ name: name, role: role, need: need || 1, deck: !!deck, aka: [] }); }
['Beer Garden', 'Leines', 'CAPS', 'Coors', 'Captains Corner', 'Kona', 'Drekker', 'Satellite'].forEach(function (n) { spot(n, 'Beer', 2); });
[3, 4, 5, 6].forEach(function (n) { spot('Conc. Beer ' + n, 'Beer', 1); });
for (var t = 1; t <= 8; t++) spot('Conc. Till ' + t, 'Till', 1);
spot('Food Runner', 'Runner', 6); spot('Ice Cream', 'Till', 1);
spot('1st Base DD', 'Till', 1); spot('3rd Base DD', 'Till', 1);
spot('Suite Bar', 'Bar', 2); spot('Suite Server', 'Suite Server', 5); spot('Kitchen', 'Cook', 2);
spot('UND Deck', 'Beer', 2, true); spot('Surfside Patio', 'Beer', 2, true); spot('Picnic', 'Beer', 1, true);
var deckNames = ['UND Deck', 'Surfside Patio', 'Picnic'];

// ---- 80 made-up staff ----
var staff = [];
function person(group, home, locked, roles) {
  var n = staff.length + 1;
  staff.push({ name: 'Staff ' + (n < 10 ? '0' : '') + n, group: group, home: home, locked: locked,
    roles: roles, wont: [], prefers: [] });
}
['Beer Garden', 'Leines', 'CAPS', 'Coors', 'Captains Corner', 'Kona', 'Drekker', 'Satellite'].forEach(function (s) {
  person('Owners', s, true, ['beer']); person('Owners', s, true, ['beer']);
});
for (var k = 0; k < 18; k++) person('Alternates', '', false, k % 3 ? ['beer'] : ['beer', 'bar']);
[3, 4, 5, 6].forEach(function (n) { person('Conc. Beer', 'Conc. Beer ' + n, false, ['beer']); });
for (k = 1; k <= 8; k++) person('Tills', 'Conc. Till ' + k, false, ['till']);
for (k = 0; k < 4; k++) person('Tills', '', false, ['till']);
for (k = 0; k < 14; k++) person('Food Runners', 'Food Runner', false, ['runner']);
person('Ice Cream', 'Ice Cream', true, ['till']);
person('Dippin Dots', '1st Base DD', false, ['till']); person('Dippin Dots', '3rd Base DD', false, ['till']);
for (k = 0; k < 7; k++) person('Suites', k < 2 ? 'Suite Bar' : 'Suite Server', false, k < 2 ? ['bar', 'suite server'] : ['suite server']);
person('Kitchen', 'Kitchen', true, ['cook']); person('Kitchen', 'Kitchen', false, ['cook']); person('Kitchen', '', false, ['cook', 'runner']);
// no-go spots and preferences
var nonDeck = spots.filter(function (s) { return !s.deck; }).map(function (s) { return s.name; });
staff.forEach(function (p) {
  if (rnd() < 0.35) p.wont.push(pick(nonDeck));
  if (rnd() < 0.25) p.wont.push(pick(deckNames));
  if (!p.home && rnd() < 0.4) p.prefers.push(pick(nonDeck));
  p.wont = p.wont.map(function (s) { return s.toLowerCase(); });
  p.prefers = p.prefers.map(function (s) { return s.toLowerCase(); });
});
// a few people who say they'll work their locked stand but list it as a no-go by mistake
staff[0].wont.push(staff[0].home.toLowerCase());

// ---- 54 home games, 3 doubleheader dates (two columns, same date) ----
var labels = [], d = new Date(Date.UTC(2027, 4, 7));
while (labels.length < 54) {
  var lbl = (d.getUTCMonth() + 1) + '/' + d.getUTCDate();
  labels.push(lbl);
  if (labels.length === 10 || labels.length === 25 || labels.length === 40) labels.push(lbl + ' (G2)');
  d.setUTCDate(d.getUTCDate() + (rnd() < 0.5 ? 1 : 2));
}
var G = labels.length;

// ---- availability, decks and hand-typed cells ----
var avail = staff.map(function (p) {
  var rate = p.group === 'Owners' ? 0.8 : p.group === 'Alternates' ? 0.5 : 0.65;
  var row = [];
  for (var g = 0; g < G; g++) { var r = rnd(); row.push(r < rate ? 'Y' : r < rate + 0.3 ? 'N' : ''); }
  return row;
});
var grid = staff.map(function () { var r = []; for (var g = 0; g < G; g++) r.push(''); return r; });
var decks = {};
deckNames.forEach(function (n) { var row = []; for (var g = 0; g < G; g++) row.push(rnd() < 0.3 ? 'Group ' + g : ''); decks[n.toLowerCase()] = row; });
var typed = {};
function type(i, g, v) { grid[i][g] = v; typed[i + ',' + g] = v; }
for (k = 0; k < 120; k++) {
  var i = Math.floor(rnd() * staff.length), g = Math.floor(rnd() * G);
  if (grid[i][g]) continue;
  type(i, g, pick(['OFF', 'Sick', 'X', '? Kona', 'Start 7:30', 'OFF', 'Conc. 6', 'Beer']));
}
// Will typed an Asked cell for a person who is marked N: auto-fill must still leave it.
avail[20][3] = 'N'; type(20, 3, '? Coors');

var model = { staff: staff, spots: spots, grid: grid, avail: avail, decks: decks };
var original = JSON.parse(JSON.stringify(grid));

// ---- run the season the way "Auto-fill all games" does ----
var counts = C.seasonCounts_(model);
var openGames = 0, placed = 0;
for (g = 0; g < G; g++) { var res = C.autoFillGame_(model, g, counts); placed += res.placed.length; if (res.open.length) openGames++; }

// ---- independent checks (not using problems_) ----
var fails = [];
function fail(m) { if (fails.length < 40) fails.push(m); else fails.length++; }
var byName = {}; spots.forEach(function (s) { byName[s.name.toLowerCase()] = s; });
for (i = 0; i < staff.length; i++) for (g = 0; g < G; g++) {
  var p = staff[i], v = grid[i][g], key = i + ',' + g;
  if (typed[key] !== undefined) { if (v !== typed[key]) fail(labels[g] + ' ' + p.name + ': typed "' + typed[key] + '" changed to "' + v + '"'); continue; }
  if (v !== original[i][g] && original[i][g] !== '') fail('overwrote ' + key);
  if (!v) continue;
  var sp = byName[v.toLowerCase()];
  if (!sp) { fail(labels[g] + ' ' + p.name + ': auto-fill wrote unknown "' + v + '"'); continue; }
  if (avail[i][g] !== 'Y') fail(labels[g] + ' ' + p.name + ': placed while availability is "' + avail[i][g] + '"');
  if (p.wont.indexOf(sp.name.toLowerCase()) >= 0) fail(labels[g] + ' ' + p.name + ': placed in no-go ' + sp.name);
  if (p.locked && sp.name !== p.home) fail(labels[g] + ' ' + p.name + ': locked to ' + p.home + ' but placed at ' + sp.name);
  if (sp.name !== p.home && p.roles.indexOf(sp.role.toLowerCase()) < 0) fail(labels[g] + ' ' + p.name + ': cannot do role ' + sp.role + ' at ' + sp.name);
  if (sp.deck && !String(decks[sp.name.toLowerCase()][g]).trim()) fail(labels[g] + ' ' + p.name + ': placed on unsold deck ' + sp.name);
}
for (g = 0; g < G; g++) spots.forEach(function (sp) {
  var n = C.cellAt_ ? 0 : 0;
  for (var i = 0; i < staff.length; i++) if (C.cellAt_(model, i, g).s === sp.name) n++;
  var sold = !sp.deck || String(decks[sp.name.toLowerCase()][g]).trim();
  // over-staffing caused by auto-fill (hand-typed cells can over-fill on their own)
  var auto = 0;
  for (i = 0; i < staff.length; i++) if (typed[i + ',' + g] === undefined && grid[i][g] === sp.name) auto++;
  if (auto && n > sp.need) fail(labels[g] + ': ' + sp.name + ' has ' + n + ' for ' + sp.need + ' after auto-fill');
  if (!sold && auto) fail(labels[g] + ': unsold deck ' + sp.name + ' staffed');
});
// nothing left open that someone free and qualified could have taken
for (g = 0; g < G; g++) C.openSpots_(model, g).forEach(function (o) {
  var sp = byName[o.replace(/ x\d+$/, '').toLowerCase()];
  var c = C.candidates_(model, g, sp, counts);
  if (c.length) fail(labels[g] + ': ' + sp.name + ' left open while ' + c[0].name + ' could work it');
});
// problems_ on the filled season should only report what was typed by hand
var probs = C.problems_(model, labels).filter(function (s) { return !/Staff 21 is scheduled but said/.test(s); });

// ---- fairness: among people who can float (no locked stand), games worked vs games available ----
var fair = staff.map(function (p, i) {
  var a = 0, w = 0; for (var g = 0; g < G; g++) { if (avail[i][g] === 'Y') a++; if (C.cellAt_(model, i, g).w) w++; }
  return { i: i, name: p.name, group: p.group, locked: p.locked, home: p.home, avail: a, worked: w };
});

// people who share a home spot get a fair share of it: nobody gets less than 75% of the
// share of their available games that the luckiest person in that group got
var groups = {};
fair.forEach(function (f) { if (f.home && !f.locked && f.avail >= 10) (groups[f.home] = groups[f.home] || []).push(f); });
Object.keys(groups).forEach(function (h) {
  var gr = groups[h]; if (gr.length < 2) return;
  var rate = gr.map(function (f) { return f.worked / f.avail; });
  var hi = Math.max.apply(null, rate), lo = Math.min.apply(null, rate);
  if (lo < hi * 0.75) fail(h + ': unfair share, ' + Math.round(lo * 100) + '% vs ' + Math.round(hi * 100) + '% of available games');
});

// every problem Check for problems finds comes from a cell typed by hand, never from auto-fill
C.problems_(model, labels).forEach(function (s) {
  var m = s.match(/^(.+?): (Staff \d+) /);
  if (!m) return;                                  // over-filled spot lines, checked above
  var i = Number(m[2].slice(6)) - 1, g = labels.indexOf(m[1]);
  if (typed[i + ',' + g] === undefined) fail('auto-fill caused: ' + s);
});

// running auto-fill again changes nothing
var before = JSON.stringify(grid), again = 0;
for (g = 0; g < G; g++) again += C.autoFillGame_(model, g, counts).placed.length;
if (again || JSON.stringify(grid) !== before) fail('second auto-fill run placed ' + again + ' more shift(s)');

// a deck that sells late: the game's auto-fill only touches empty cells and staffs the deck from who is left
var lateG = -1;
for (g = 0; g < G && lateG < 0; g++) if (!decks['picnic'][g]) lateG = g;
decks['picnic'][lateG] = 'Late Group';
var col = grid.map(function (r) { return r[lateG]; });
C.autoFillGame_(model, lateG, counts);
grid.forEach(function (r, i) {
  if (col[i] !== '' && r[lateG] !== col[i]) fail('late deck sale changed ' + staff[i].name + ' on ' + labels[lateG]);
  if (col[i] === '' && r[lateG] !== '' && r[lateG] !== 'Picnic') fail('late deck sale placed ' + staff[i].name + ' at ' + r[lateG]);
});

// ---- replacement finder, the way the Drop button works (apiDrop then apiCandidates) ----
var drops = 0, noOne = 0;
for (g = 0; g < G; g += 3) {
  for (i = 0; i < staff.length; i++) {
    var c = C.cellAt_(model, i, g);
    if (!c.w || !c.s || typed[i + ',' + g] !== undefined) continue;
    var spot0 = c.s; model.grid[i][g] = ''; model.avail[i][g] = 'N'; drops++;
    var sp = byName[spot0.toLowerCase()];
    var list = C.candidates_(model, g, sp);
    if (!list.length) noOne++;
    list.forEach(function (x) {
      var q = staff[x.idx];
      if (x.idx === i) fail('replacement list for ' + labels[g] + ' ' + sp.name + ' offers the person who dropped');
      if (avail[x.idx][g] !== 'Y') fail('replacement ' + q.name + ' not available ' + labels[g]);
      if (grid[x.idx][g] !== '') fail('replacement ' + q.name + ' already has "' + grid[x.idx][g] + '" on ' + labels[g]);
      if (q.wont.indexOf(sp.name.toLowerCase()) >= 0) fail('replacement ' + q.name + ' has ' + sp.name + ' as a no-go');
      if (q.locked && q.home !== sp.name) fail('replacement ' + q.name + ' is locked to ' + q.home);
    });
    if (list.length) model.grid[list[0].idx][g] = '? ' + sp.name;     // Text & ask
    break;
  }
}

var report = process.argv.indexOf('--report') >= 0;
if (report) {
  console.log(G + ' games, ' + staff.length + ' staff, ' + placed + ' shifts placed, ' + openGames + ' games with open spots');
  console.log('problems_ reports: ' + probs.length); probs.slice(0, 15).forEach(function (s) { console.log('  ' + s); });
  console.log('replacement finder: ' + drops + ' drops, ' + noOne + ' with nobody to offer');
  fair.filter(function (f) { return !f.locked; }).sort(function (a, b) { return a.group.localeCompare(b.group) || a.name.localeCompare(b.name); })
    .forEach(function (f) { console.log('  ' + f.name + ' ' + f.group + ' home=' + (f.home || '-') + ' avail ' + f.avail + ' worked ' + f.worked); });
}
if (fails.length) { console.error('Season test failed:\n  ' + fails.join('\n  ')); process.exit(1); }
console.log('Season test: ' + G + ' games, ' + staff.length + ' staff, every rule holds');
