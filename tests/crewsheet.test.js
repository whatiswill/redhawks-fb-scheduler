// Run: node tests/crewsheet.test.js  (also run by scripts/check.sh)
// The crew sheet: one game on paper, as a backup if the app or the ballpark's internet is down.
// Made-up people only.
var fs = require('fs'), path = require('path'), vm = require('vm');
var F = require('./fakesheet.js');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }
function err(fn) { try { fn(); return ''; } catch (e) { return e.message; } }
var PIN = '4821';

/* start times written in a cell note */
var C0 = F.load(F.makeSeason());
[['Start 7:30', '7:30'], ['at 5:15 pm', '5:15 PM'], ['6pm', '6 PM'], ['arrive 4:45PM', '4:45 PM'], ['start at 6', '6'], ['Kona start 6:30', '6:30'], ['Beer 3', ''],
 ['w/ Bud', ''], ['2 hrs late', ''], ['Conc. Beer 6', ''], ['25:00', ''], ['', '']].forEach(function (t) {
  check(C0.noteTime_(t[0]) === t[1], 'noteTime_(' + JSON.stringify(t[0]) + ') = ' + JSON.stringify(C0.noteTime_(t[0])) + ', expected ' + JSON.stringify(t[1]));
});

/* the whole app on a small sheet: Fri 5/7 */
var ss = F.makeSeason(), C = F.load(ss, { webApp: true });
var sched = ss.getSheetByName('Schedule');
sched.put(11, 4, 'Kona');              // Pat at Kona
sched.put(12, 4, 'Picnic');            // Sam on the Picnic deck, which isn't sold for this game
sched.put(13, 4, 'Start 7:30');        // Robin at their home spot, starting late
sched.put(14, 4, 'OFF');               // Jordan off
var writesBefore = ss.getSheets().map(function (s) { return s.writes; }).join();
var c = C.apiCrewSheet(PIN, 0, false, { label: 'Fri 5/7' });
check(ss.getSheets().map(function (s) { return s.writes; }).join() === writesBefore, 'making a crew sheet wrote to the sheet');
check(c.label === 'Fri 5/7' && c.pitch === '7:02 PM' && c.report === '5:02 PM' && c.promo === 'LIN', 'game details wrong: ' + JSON.stringify(c));
check(c.areas.length === 1 && c.areas[0].area === 'Concourse', 'areas wrong: ' + JSON.stringify(c.areas));
var kona = c.areas[0].spots[0], runner = c.areas[0].spots[1];
check(kona.name === 'Kona' && kona.role === 'Beer' && kona.people.length === 1 && kona.people[0].name === 'Pat Example' && kona.people[0].report === '5:02 PM' && kona.open === 0, 'Kona row wrong: ' + JSON.stringify(kona));
check(runner.people[0].name === 'Robin Test' && runner.people[0].report === '7:30' && runner.people[0].note === 'Start 7:30', 'late start not shown as the report time: ' + JSON.stringify(runner));
check(c.seats === 2 && c.open === 0, 'seat count wrong (unsold deck counted?): ' + c.seats + '/' + c.open);
check(c.unsold.join() === 'Picnic', 'unsold decks wrong: ' + c.unsold);
check(c.elsewhere.length === 1 && c.elsewhere[0].name === 'Sam Sample' && c.elsewhere[0].where === 'Picnic', 'someone working an unsold deck went missing: ' + JSON.stringify(c.elsewhere));
check(JSON.stringify(c).indexOf('555') < 0 && c.phones === false, 'phone numbers on the sheet without asking');
check(JSON.stringify(c).indexOf('Jordan') < 0, 'someone who is off is on the sheet');

// Picnic sold: Sam moves onto the deck, and an empty Food Runner seat shows as open.
sched.put(6, 4, 'Smith wedding'); sched.put(13, 4, '');
c = C.apiCrewSheet(PIN, 0, true, { label: 'Fri 5/7' });
var decks = c.areas.filter(function (a) { return a.area === 'Decks'; })[0];
check(decks && decks.spots[0].people[0].name === 'Sam Sample' && !c.elsewhere.length && !c.unsold.length, 'sold deck not on the sheet: ' + JSON.stringify(c));
check(c.seats === 3 && c.open === 1 && c.areas[0].spots[1].open === 1, 'open spot not counted: ' + c.seats + '/' + c.open);
check(decks.spots[0].people[0].phone === '701-555-0102' && c.phones === true, 'phone numbers missing when asked for');

// asked, not confirmed
sched.put(14, 5, '? Food Runner');
c = C.apiCrewSheet(PIN, 1, false, { label: 'Sat 5/8' });
check(c.areas[0].spots[1].people[0].asked === true && c.areas[0].spots[1].people[0].name === 'Jordan Demo', 'asked person not marked asked');

/* refusals */
check(/PIN/i.test(err(function () { C.apiCrewSheet('nope', 0, false); })), 'wrong PIN not refused');
check(/game list changed/.test(err(function () { C.apiCrewSheet(PIN, 0, false, { label: 'Sat 5/8' }); })), 'a game that moved not refused');
check(/not on the Games tab/.test(err(function () { C.apiCrewSheet(PIN, 7, false); })), 'a missing game not refused');
var st = ss.getSheetByName('Staff'), t = st.cells[2]; st.cells[2] = st.cells[3]; st.cells[3] = t;   // someone sorts Staff
check(/Rows moved/.test(err(function () { C.apiCrewSheet(PIN, 0, false); })), 'printed a crew sheet with rows out of line');
t = st.cells[2]; st.cells[2] = st.cells[3]; st.cells[3] = t;

/* the page's HTML: names are escaped, open spots get a write-in line, phones only when on */
var html = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.html'), 'utf8');
var fnSrc = html.match(/function crewSheetHtml[\s\S]*?\n}\n/)[0], escSrc = html.match(/function esc\(s\)[^\n]*\n/)[0];
var page = {}; vm.runInNewContext(escSrc + fnSrc + 'out.f = crewSheetHtml;', { out: page });
var demo = { label: 'Fri 5/7', date: 'Fri 5/7/2027', pitch: '7:05 PM', report: '5:05 PM', promo: 'Fireworks', phones: false, seats: 3, open: 1, unsold: ['Picnic'],
  areas: [{ area: 'Concourse', spots: [{ name: 'Kona', role: 'Beer', need: 2, open: 1, people: [{ name: '<b>Pat</b>', asked: true, note: '', report: '5:05 PM', phone: '' }] }] }],
  elsewhere: [{ name: 'Sam', where: 'Picnic', asked: false, note: '', report: '5:05 PM', phone: '' }] };
var out = page.f(demo, 'Lakeport Herons Scheduler', new Date(2027, 4, 6, 20, 15));
check(out.indexOf('<b>Pat</b>') < 0 && out.indexOf('&lt;b&gt;Pat&lt;/b&gt;') >= 0, 'a name was not escaped');
check(/OPEN _+/.test(out) && /1 open of 3/.test(out) && /asked, not confirmed/.test(out), 'open spot, count or asked mark missing');
check(/Lakeport Herons Scheduler/.test(out) && out.indexOf('RedHawks') < 0, 'team name not taken from the page heading');
check(/Decks not sold: Picnic/.test(out) && /Also working/.test(out), 'unsold decks or also-working list missing');
check(!/shred/.test(out) && /shred/.test(page.f(Object.assign({}, demo, { phones: true }), 'x', new Date())), 'phone warning wrong');
// A game whose time isn't out yet (Sat 8/28/2027 on the 2027 list): TBD, not a blank.
var noTime = page.f(Object.assign({}, demo, { pitch: '', report: '', areas: [{ area: 'Concourse', spots: [{ name: 'Kona', role: 'Beer', need: 2, open: 1,
  people: [{ name: 'Pat', asked: false, note: '', report: '', phone: '' }] }] }] }), 'x', new Date());
check(/First pitch TBD/.test(noTime) && /Staff report TBD/.test(noTime) && !/<td class="tm"><\/td>/.test(noTime), 'blank game times should read TBD: ' + noTime.slice(0, 300));

if (fails) { console.error(fails + ' crew sheet check(s) failed'); process.exit(1); }
console.log('Crew sheet: all checks pass');
