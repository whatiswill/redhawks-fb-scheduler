/**
 * RedHawks F&B Scheduler (works for any team: see "team settings" below)
 * Paste this whole file into Extensions > Apps Script, save, then reload the sheet.
 * A "RedHawks Scheduler" menu appears next to Help (its name comes from the Settings tab, if there is one).
 *
 * Tabs it expects (rows line up by position):
 *   Staff        row 2+ : Name | Group | Home spot | Locked to home spot | Can work | Won't work | Prefers | Phone | Email | Notes | Former staff
 *   Spots        row 2+ : Spot | Area | Role needed | Staff needed | When (Every game / Party deck)
 *   Games        row 2+ : Date | First pitch | Staff report | Opponent / promotion
 *   Availability row 2+ : one row per Staff row, game columns start at D, Y or N
 *   Schedule     rows 6-8 party decks (type the group name when a deck sells), row 9 open spots,
 *                row 11+ one row per Staff row, game columns start at D
 *                (with a different number of party deck rows on Settings, the rows below them move)
 *   Settings     optional, row 2+ : Setting | Value | What it does (see TEAM_SETTINGS)
 */

var CFG = {
  FIRST_GAME_COL: 4,      // column D
  SCHED_FIRST_STAFF_ROW: 11,
  SCHED_DECK_ROWS: [6, 7, 8],
  SCHED_OPEN_ROW: 9,
  AVAIL_FIRST_ROW: 2,
  ASKED_PREFIX: '? ',
  OFF: 'OFF',
  STAFF_FORMER_COL: 11    // column K on Staff: "Yes" = left the team. Kept for the record, never scheduled.
};

/* ---------- team settings ----------
 * Everything that makes this the RedHawks' app (names on screen, color, who staff should ask,
 * time zone, report time, how many party deck rows) comes from here, so another team can use
 * the same code without editing it.
 *
 * A "Settings" tab (Setting | Value | What it does, from row 2) sets them. With NO Settings tab the
 * RedHawks values below are used, so the RedHawks sheet keeps working exactly as before.
 * With a Settings tab, a blank value means the plain default (no team name, no manager name).
 * "Set up this sheet for a new team" on the sheet menu makes the Settings tab and the other tabs.
 */
var SETTINGS_TAB = 'Settings';
var TEAM_SETTINGS = [
  // [key, name on the Settings tab, RedHawks value (used when there is no Settings tab), what it does]
  ['team', 'Team name', 'RedHawks', 'Short team name, like Lakeport Herons. Used in titles and in the ready-made texts to staff ("at the Lakeport Herons game").'],
  ['appName', 'App name', '', 'Title of the manager screens. Blank: team name + " F&B Scheduler".'],
  ['staffTitle', 'Staff page title', '', 'Title of the staff phone page and the availability form. Blank: team name + " Food & Beverage".'],
  ['menuName', 'Sheet menu name', '', 'Name of this menu in the sheet. Blank: team name + " Scheduler". Reload the sheet after changing it.'],
  ['manager', 'Manager first name', 'Will', 'Who staff should ask or text ("Ask Casey to add you"). Signs the ready-made texts. Blank: "your manager", texts unsigned.'],
  ['color', 'Main color', '#b3112b', 'Color of the top bar and main buttons, as a hex code like #12627a.'],
  ['timeZone', 'Time zone', '', 'Like America/Chicago or America/New_York. Blank: the sheet\'s own time zone (File > Settings).'],
  ['reportMinutes', 'Staff report (minutes before first pitch)', '', 'Fills in the report time when a game\'s Staff report cell is blank, like 120. Blank: type report times on Games.'],
  ['deckRows', 'Party deck rows on Schedule', '3', 'How many party deck rows the Schedule tab has (1 to 12). Set it BEFORE running setup: it decides which row the staff list starts on.']
];
var TEAM_COLOR_DEFAULT = '#b3112b', TEAM_DECK_ROWS_DEFAULT = 3;
var TEAM_ = null;   // settings for this run, read once per spreadsheet

/** Settings from the sheet's Settings tab (or the RedHawks values when it has none). Also sets the Schedule rows in CFG. */
function team_(ss) {
  ss = ss || SpreadsheetApp.getActive();
  var key = ss && ss.getId ? ss.getId() : ss;   // Apps Script hands out a new object each call: compare ids
  if (TEAM_ && TEAM_.key === key) return TEAM_;
  var sh = ss && ss.getSheetByName ? ss.getSheetByName(SETTINGS_TAB) : null;
  var raw = {};
  if (sh) {
    var last = lastRowIn_(sh, 1);
    var rows = last >= 2 ? sh.getRange(2, 1, last - 1, 2).getDisplayValues() : [];
    var byName = {};
    rows.forEach(function (r) { byName[String(r[0]).trim().toLowerCase()] = String(r[1]).trim(); });
    TEAM_SETTINGS.forEach(function (s) { raw[s[0]] = byName[s[1].toLowerCase()] || ''; });
  } else {
    TEAM_SETTINGS.forEach(function (s) { raw[s[0]] = s[2]; });
  }
  TEAM_ = teamFrom_(raw);
  TEAM_.key = key; TEAM_.fromTab = !!sh;
  applyLayout_(TEAM_.deckRows);
  return TEAM_;
}

/** Fills the blanks and checks the values (pure, so it can be tested). */
function teamFrom_(raw) {
  function v(k) { return String(raw[k] == null ? '' : raw[k]).trim(); }
  var team = v('team'), pre = team ? team + ' ' : '';
  var color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v('color')) ? v('color') : TEAM_COLOR_DEFAULT;
  var decks = parseInt(v('deckRows'), 10);
  var mins = v('reportMinutes') === '' ? null : Number(v('reportMinutes'));
  return {
    team: team,
    appName: v('appName') || pre + 'F&B Scheduler',
    staffTitle: v('staffTitle') || pre + 'Food & Beverage',
    menuName: v('menuName') || pre + 'Scheduler',
    staffTab: pre + 'Staff',
    manager: v('manager'),
    color: color,
    timeZone: v('timeZone'),
    reportMinutes: mins !== null && isFinite(mins) && mins >= 0 && mins <= 600 ? mins : null,
    deckRows: decks >= 1 && decks <= 12 ? decks : TEAM_DECK_ROWS_DEFAULT
  };
}

/** Schedule rows follow the number of party deck rows: decks from row 6, then open spots, a header row, staff.
 *  3 deck rows (the RedHawks sheet) = decks 6-8, open spots 9, staff from 11. */
function applyLayout_(deckRows) {
  CFG.SCHED_DECK_ROWS = [];
  for (var k = 0; k < deckRows; k++) CFG.SCHED_DECK_ROWS.push(6 + k);
  CFG.SCHED_OPEN_ROW = 6 + deckRows;
  CFG.SCHED_FIRST_STAFF_ROW = 8 + deckRows;
}

/** Settings for the web page: only what the page shows. */
function teamPublic_(t) {
  return { team: t.team, appName: t.appName, staffTitle: t.staffTitle, menuName: t.menuName, manager: t.manager, color: t.color };
}

/** Settings for a message: never throws (falls back to the RedHawks values if the sheet can't be read). */
function teamSafe_() {
  if (TEAM_) return TEAM_;
  try { return team_(ss_()); } catch (e) { return teamFrom_({ team: 'RedHawks', manager: 'Will' }); }
}

/** "Will", or "your manager" when no name is set. */
function managerWord_() { return teamSafe_().manager || 'your manager'; }

function tz_(ss) {
  var t = team_(ss);
  return t.timeZone || (ss.getSpreadsheetTimeZone && ss.getSpreadsheetTimeZone()) || 'America/Chicago';
}

/** First pitch "7:05 PM" (or "19:05") minus `minutes` -> "5:05 PM". '' when the time can't be read. */
function reportFor_(pitch, minutes) {
  var m = String(pitch || '').trim().match(/^(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap])?\.?m?\.?$/i);
  if (!m || minutes == null) return '';
  var h = m[3] ? Number(m[1]) % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0) : Number(m[1]);
  if (h > 23 || Number(m[2]) > 59) return '';
  var t = ((h * 60 + Number(m[2]) - minutes) % 1440 + 1440) % 1440;
  var hh = Math.floor(t / 60), mm = t % 60;
  return (hh % 12 || 12) + ':' + (mm < 10 ? '0' : '') + mm + ' ' + (hh < 12 ? 'AM' : 'PM');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu(team_().menuName)
    .addItem('Auto-fill selected game(s)', 'menuAutoFillSelected')
    .addItem('Auto-fill all games', 'menuAutoFillAll')
    .addSeparator()
    .addItem('Find replacement for selected cell', 'menuFindReplacement')
    .addItem('Mark selected as confirmed', 'menuConfirmSelected')
    .addItem('Clear selected game(s)', 'menuClearSelected')
    .addSeparator()
    .addItem('Check for problems', 'menuCheckProblems')
    .addItem('Clear upcoming shifts of former staff', 'menuClearFormer')
    .addSeparator()
    .addItem('Create availability form', 'menuCreateForm')
    .addItem('Import form responses', 'menuImportResponses')
    .addSeparator()
    .addItem('Add rows for new staff', 'menuSyncRows')
    .addItem('Set admin PIN for the web app', 'menuSetPin')
    .addItem('Warn before anyone sorts or deletes rows', 'menuProtectRows')
    .addItem('Rows are lined up: clear the warning', 'menuResetLayout')
    .addSeparator()
    .addItem('Start a new season (saves a copy first)', 'menuNewSeason')
    .addItem('Set up this sheet for a new team', 'menuSetupTeam')
    .addToUi();
}

/* ---------- pure logic (no Google calls, so it can be tested anywhere) ---------- */

function splitList_(s) {
  return String(s || '').split(/[,;\n]/).map(function (x) { return x.trim().toLowerCase(); }).filter(String);
}

function splitRaw_(s) {
  return String(s || '').split(/[,;\n]/).map(function (x) { return x.trim(); }).filter(String);
}

function spotOf_(cell) {
  var v = String(cell || '').trim();
  if (v.indexOf(CFG.ASKED_PREFIX.trim()) === 0) v = v.substring(1).trim();
  return v;
}

function isWorking_(cell) {
  var v = String(cell || '').trim();
  return v !== '' && v.toUpperCase() !== CFG.OFF;
}

/* ---------- reading what's typed in a schedule cell ----------
 * Will's 2026 sheets use free text in cells. This turns a cell into
 * { w: working?, s: spot name ('' = working, spot not set), a: asked/tentative,
 *   off: marked off, n: note, u: text that isn't a known spot }.
 * Examples: "OFF", "Sick" -> off. "X" -> their home spot. "Satellite?" -> asked.
 * "Conc. 6", "ConcBeer6" -> Conc. Beer 6. "IceCream(to7:30)" -> Ice Cream + note.
 * "Start 7:30", "w/ Bud", "at 1pm" -> home spot + note. "Beer" (a role) -> working, spot not set.
 */
var OFF_WORDS = ['off', 'sick', 'n/a', 'na', 'no', 'out', 'not available', 'unavailable',
  'dropped', 'called out', 'call out', 'callout', 'no-show', 'no show', 'noshow'];
// A cell that says someone was out after being scheduled: counted as a call-out on the Staff screen.
var CALLOUT_RE = /^(sick|dropped|call(ed)?[\s-]?out|no[\s-]?show)$/i;
var CALLOUT_REASONS = ['Sick', 'Called out', 'No-show'];
var SPOT_ALIASES = {
  leine: 'leines', leinelodge: 'leines', captain: 'captainscorner', captaincorner: 'captainscorner',
  capsstand: 'caps', dd1st: '1stbasedd', dd1stb: '1stbasedd', dd1stbase: '1stbasedd',
  dd3rd: '3rdbasedd', dd3rdb: '3rdbasedd', dd3rdbase: '3rdbasedd', und: 'unddeck', undbeer: 'unddeck',
  undbar: 'unddeck', surfside: 'surfsidepatio', suitesbar: 'suitebar', suiteserve: 'suiteserver',
  suiteservers: 'suiteserver', picnicdeck: 'picnic'
};
var ROLE_WORDS = ['alternate', 'alternatemixer', 'beermixer', 'mixer', 'conc', 'suites', 'serve', 'server', 'bar', 'till', 'beer',
  'dippindots', 'dd', 'intern', 'internhelper', 'job'];
var NOTE_RE = /^(w\/|with\b|from\b|start|at\s*\d|\d{1,2}(:\d\d)?\s*(am|pm)?\b|late\b|early\b|leave|show up|arriv)/i;

function cellKey_(s) { return String(s || '').toLowerCase().replace(/concessions?/g, 'conc').replace(/[^a-z0-9]/g, ''); }

function spotIndex_(spots) {
  var idx = { spots: {}, roles: {} };
  spots.forEach(function (sp) {
    idx.spots[cellKey_(sp.name)] = sp.name;
    (sp.aka || []).forEach(function (a) { if (cellKey_(a)) idx.spots[cellKey_(a)] = sp.name; });
    if (sp.role) idx.roles[cellKey_(sp.role)] = 1;
  });
  Object.keys(SPOT_ALIASES).forEach(function (a) {
    var target = idx.spots[SPOT_ALIASES[a]];
    if (target && !idx.spots[a]) idx.spots[a] = target;
  });
  // "Conc. 6" / "Till 7": the stand number only if exactly one Conc. Beer/Till spot has it
  var byNum = {};
  spots.forEach(function (sp) {
    var m = cellKey_(sp.name).match(/^conc(beer|till)(\d+)$/);
    if (m) { (byNum[m[2]] = byNum[m[2]] || []).push(sp.name); if (m[1] === 'till') idx.spots['till' + m[2]] = sp.name; }
  });
  Object.keys(byNum).forEach(function (n) { if (byNum[n].length === 1 && !idx.spots['conc' + n]) idx.spots['conc' + n] = byNum[n][0]; });
  ROLE_WORDS.forEach(function (r) { idx.roles[r] = 1; });
  return idx;
}

function parseCell_(cell, home, idx) {
  var raw = String(cell || '').trim();
  var r = { w: false, s: '', a: false, off: false, n: '', u: false };
  if (!raw) return r;
  var v = raw;
  if (v.charAt(0) === '?') { r.a = true; v = v.slice(1).trim(); }
  if (/\?\)?$/.test(v)) { r.a = true; v = v.replace(/\?(\)?)$/, '$1').trim(); }
  if (!v) { r.n = raw; return r; }                       // a lone "?": not decided yet
  if (OFF_WORDS.indexOf(v.toLowerCase()) >= 0 || /n\/a/i.test(v)) {
    r.off = true; r.a = false; if (v.toUpperCase() !== CFG.OFF) r.n = v; return r;
  }
  r.w = true;
  var k = cellKey_(v);
  if (/^x\b/i.test(v)) { r.s = home || ''; r.n = v.replace(/^x\s*/i, '').replace(/^\((.*)\)$/, '$1'); return r; }
  if (idx.spots[k]) { r.s = idx.spots[k]; return r; }
  var best = '';
  Object.keys(idx.spots).forEach(function (sk) { if (sk.length >= 4 && sk.length > best.length && k.indexOf(sk) === 0) best = sk; });
  if (best) { r.s = idx.spots[best]; r.n = v; return r; }
  if (NOTE_RE.test(v) || idx.roles[k]) { r.s = home || ''; r.n = v; return r; }
  r.s = v; r.u = true; return r;
}

/** Parsed cell for staff i, game g. Cached per text so auto-fill stays fast. */
function cellAt_(model, i, g) {
  if (!model._idx) { model._idx = spotIndex_(model.spots); model._pc = {}; }
  var raw = model.grid[i][g], home = model.staff[i].home || '';
  var ck = home + '|' + raw;
  return model._pc[ck] || (model._pc[ck] = parseCell_(raw, home, model._idx));
}

/**
 * model = {
 *   staff: [{name, group, home, locked, roles[], wont[], prefers[]}],
 *   spots: [{name, role, need, deck}],
 *   grid:  [staffIdx][gameIdx] cell strings,
 *   avail: [staffIdx][gameIdx] 'Y' | 'N' | '',
 *   decks: {deckSpotName(lower): [gameIdx] string}   // non-empty = sold
 * }
 */
function neededSpots_(model, g) {
  return model.spots.filter(function (sp) {
    if (!sp.deck) return true;
    var row = model.decks[sp.name.toLowerCase()];
    return row && String(row[g] || '').trim() !== '';
  });
}

function seasonCounts_(model) {
  return model.grid.map(function (row, i) {
    var n = 0;
    for (var g = 0; g < row.length; g++) if (cellAt_(model, i, g).w) n++;
    return n;
  });
}

function filledCount_(model, g, spotName) {
  var key = spotName.toLowerCase(), n = 0;
  for (var i = 0; i < model.staff.length; i++) {
    if (cellAt_(model, i, g).s.toLowerCase() === key) n++;
  }
  return n;
}

function canWork_(model, i, g, sp) {
  var p = model.staff[i];
  if (p.former) return false;
  if (String(model.avail[i][g] || '').toUpperCase() !== 'Y') return false;
  if (String(model.grid[i][g] || '').trim() !== '') return false;
  if (p.locked && p.home.toLowerCase() !== sp.name.toLowerCase()) return false;
  if (p.wont.indexOf(sp.name.toLowerCase()) >= 0) return false;
  if (p.home.toLowerCase() === sp.name.toLowerCase()) return true;
  return p.roles.indexOf(String(sp.role).toLowerCase()) >= 0;
}

/** Ranked candidates for one spot in one game. */
function candidates_(model, g, sp, counts) {
  counts = counts || seasonCounts_(model);
  var out = [];
  for (var i = 0; i < model.staff.length; i++) {
    if (!canWork_(model, i, g, sp)) continue;
    var p = model.staff[i];
    var score = 0, why = [];
    if (p.prefers.indexOf(sp.name.toLowerCase()) >= 0) { score += 100; why.push('prefers it'); }
    if (p.home.toLowerCase() === sp.name.toLowerCase()) { score += 50; why.push('home spot'); }
    if (!p.home) { score += 10; why.push('alternate'); }
    score -= counts[i] * 2;
    why.push(counts[i] + ' games so far');
    out.push({ idx: i, name: p.name, score: score, why: why.join(', ') });
  }
  out.sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name); });
  return out;
}

/**
 * When nobody free can take a spot: people already working another spot in the same game who
 * could move over. Suggestions only: Will approves every move. Never suggests a no-go spot, a
 * role they can't do, someone marked not available, or moving a stand owner who only works
 * their own stand. Best first: moves whose old spot is not needed or someone free can take it;
 * then moves that would leave their old spot short (flagged), from spots more people can work.
 */
function moveCandidates_(model, g, sp, counts) {
  counts = counts || seasonCounts_(model);
  var target = sp.name.toLowerCase();
  var needed = {};
  neededSpots_(model, g).forEach(function (s) { needed[s.name.toLowerCase()] = s; });
  function pool(s) {                                  // how many on the roster could ever work spot s
    var n = 0, key = s.name.toLowerCase();
    model.staff.forEach(function (q) {
      if (q.former || q.wont.indexOf(key) >= 0) return;
      if (q.home.toLowerCase() === key) { n++; return; }
      if (!q.locked && q.roles.indexOf(String(s.role).toLowerCase()) >= 0) n++;
    });
    return n;
  }
  var targetPool = pool(sp), pools = {};
  var out = [];
  for (var i = 0; i < model.staff.length; i++) {
    var p = model.staff[i], c = cellAt_(model, i, g);
    // only plain confirmed spots: asked, noted ("Start 7:30") and unknown cells stay as they are
    if (!c.w || c.a || c.n || c.u || !c.s) continue;
    var from = c.s.toLowerCase();
    if (from === target || p.locked || p.former) continue;
    if (String(model.avail[i][g] || '').toUpperCase() !== 'Y') continue;
    if (p.wont.indexOf(target) >= 0) continue;
    if (p.home.toLowerCase() !== target && p.roles.indexOf(String(sp.role).toLowerCase()) < 0) continue;
    var fromSp = needed[from], backfill = [], short = false;
    if (fromSp && fromSp.need - filledCount_(model, g, fromSp.name) + 1 > 0) {
      backfill = candidates_(model, g, fromSp, counts);
      short = !backfill.length;
    }
    var score, why = ['now at ' + c.s];
    if (short) {
      var fp = pools[from] = pools[from] || pool(fromSp);
      score = fp > targetPool ? 20 : 0;
      why.push('leaves ' + c.s + ' short, nobody free for it');
    } else if (backfill.length) {
      score = 50 + Math.min(backfill.length, 9) * 5;
      why.push(backfill.length + ' free for ' + c.s + ': ' + backfill.slice(0, 3).map(function (b) { return b.name; }).join(', '));
    } else {
      score = 100;
      why.push(c.s + (fromSp ? ' stays full' : ' is not needed this game'));
    }
    if (p.prefers.indexOf(target) >= 0) { score += 3; why.push('prefers ' + sp.name); }
    if (from === p.home.toLowerCase()) { score -= 3; why.push('leaves their home spot'); }
    out.push({ idx: i, name: p.name, from: c.s, short: short, backfill: backfill.slice(0, 3).map(function (b) { return b.name; }),
      score: score, why: why.join(', ') });
  }
  out.sort(function (a, b) { return b.score - a.score || counts[a.idx] - counts[b.idx] || a.name.localeCompare(b.name); });
  return out;
}

/** Fills only one spot in one game from people who are free (used when a party deck sells late). */
function fillSpot_(model, g, sp, counts) {
  counts = counts || seasonCounts_(model);
  var placed = [];
  var isNeeded = neededSpots_(model, g).some(function (s) { return s.name.toLowerCase() === sp.name.toLowerCase(); });
  while (isNeeded && sp.need - filledCount_(model, g, sp.name) > 0) {
    var c = candidates_(model, g, sp, counts);
    if (!c.length) break;
    model.grid[c[0].idx][g] = sp.name; counts[c[0].idx]++; placed.push({ idx: c[0].idx, spot: sp.name });
  }
  return placed;
}

/** Fills empty cells for one game. Never touches a cell that already has something in it. */
function autoFillGame_(model, g, counts) {
  counts = counts || seasonCounts_(model);
  var need = neededSpots_(model, g);
  var placed = [];
  function room(sp) { return sp.need - filledCount_(model, g, sp.name); }
  function put(i, sp) {
    model.grid[i][g] = sp.name; counts[i]++; placed.push({ idx: i, spot: sp.name });
  }
  var byName = {};
  need.forEach(function (sp) { byName[sp.name.toLowerCase()] = sp; });

  // 1. people locked to their stand, 2. everyone else with a home spot.
  //    When more people share a home spot than it needs (e.g. 14 Food Runners for 6 spots),
  //    whoever has worked the fewest games so far goes first, not whoever is higher on the sheet.
  [true, false].forEach(function (lockedPass) {
    var order = [];
    model.staff.forEach(function (p, i) { if (!!p.locked === lockedPass && p.home) order.push(i); });
    order.sort(function (a, b) { return counts[a] - counts[b] || a - b; });
    order.forEach(function (i) {
      var sp = byName[model.staff[i].home.toLowerCase()];
      if (sp && room(sp) > 0 && canWork_(model, i, g, sp)) put(i, sp);
    });
  });
  // 3. fill what's left: always the spot with the fewest possible people first,
  //    so someone who can work a hard-to-fill spot isn't used up on an easy one
  while (true) {
    var best = null;
    for (var k = 0; k < need.length; k++) {
      if (room(need[k]) <= 0) continue;
      var c = candidates_(model, g, need[k], counts);
      if (c.length && (!best || c.length < best.c.length)) best = { sp: need[k], c: c };
    }
    if (!best) break;
    put(best.c[0].idx, best.sp);
  }
  var open = need.filter(function (sp) { return room(sp) > 0; })
    .map(function (sp) { var r = room(sp); return r > 1 ? sp.name + ' x' + r : sp.name; });
  return { placed: placed, open: open };
}

function openSpots_(model, g) {
  return neededSpots_(model, g).filter(function (sp) {
    return sp.need - filledCount_(model, g, sp.name) > 0;
  }).map(function (sp) {
    var r = sp.need - filledCount_(model, g, sp.name);
    return r > 1 ? sp.name + ' x' + r : sp.name;
  });
}

function problems_(model, gameLabels) {
  var out = staffProblems_(model);
  var known = {};
  model.spots.forEach(function (sp) { known[sp.name.toLowerCase()] = sp; });
  for (var g = 0; g < gameLabels.length; g++) {
    var need = {};
    neededSpots_(model, g).forEach(function (sp) { need[sp.name.toLowerCase()] = sp; });
    model.staff.forEach(function (p, i) {
      var cell = model.grid[i][g], c = cellAt_(model, i, g);
      if (!c.w) return;
      var s = c.s.toLowerCase();
      var lbl = gameLabels[g] + ': ' + p.name;
      if (String(model.avail[i][g]).toUpperCase() === 'N') out.push(lbl + ' is scheduled but said they are not available.');
      if (p.former && upcoming_(model, g)) out.push(lbl + ' is marked as former staff but is still scheduled.');
      if (!s) return;                                   // working, spot not set yet (e.g. "Beer")
      if (p.wont.indexOf(s) >= 0) out.push(lbl + ' is at ' + c.s + ', a spot they won\'t work.');
      if (p.locked && s !== p.home.toLowerCase()) out.push(lbl + ' only works ' + p.home + ' but is at ' + c.s + '.');
      if (!known[s]) out.push(lbl + ' has "' + cell + '", which is not on the Spots tab.');
      else if (known[s].deck && !need[s]) out.push(lbl + ' is at ' + c.s + ', but that deck is not sold for this game.');
    });
    Object.keys(need).forEach(function (k) {
      var n = filledCount_(model, g, need[k].name);
      if (n > need[k].need) out.push(gameLabels[g] + ': ' + need[k].name + ' has ' + n + ' people for ' + need[k].need + ' spot(s).');
    });
  }
  return out;
}

/** True unless the game is known to be before today (model.today, set by load_). */
function upcoming_(model, g) {
  if (!model.today || !model.gameRows || !model.gameRows[g]) return true;
  var d = gameDate_(model.gameRows[g][0]);
  return !d || d.t >= model.today;
}

/* ---------- typos on the Staff tab ----------
 * Home spot, Won't work and Prefers must be spelled like a Spots tab name, and Can work like a
 * Spots tab "Role needed". A typo there isn't an error anywhere: the person is just never placed,
 * or their no-go is quietly ignored. This lists each one with the closest real name.
 */
function editDistance_(a, b) {
  var prev = [], cur, i, j;
  for (j = 0; j <= b.length; j++) prev.push(j);
  for (i = 1; i <= a.length; i++) {
    cur = [i];
    for (j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length];
}

/** The one name in `names` that `word` most likely meant, or ''. */
function closest_(word, names) {
  var k = cellKey_(word), best = '', bestD = 99, tie = false;
  if (!k) return '';
  names.forEach(function (n) {
    var d = editDistance_(k, cellKey_(n));
    if (d < bestD) { bestD = d; best = n; tie = false; } else if (d === bestD && n !== best) tie = true;
  });
  var limit = k.length <= 4 ? 1 : (k.length <= 8 ? 2 : 3);
  return bestD <= limit && !tie ? best : '';
}

function staffProblems_(model) {
  var out = [], spotByLc = {}, roleByLc = {}, spotNames = [], roleNames = [], seen = {};
  model.spots.forEach(function (sp) {
    if (!spotByLc[sp.name.toLowerCase()]) { spotByLc[sp.name.toLowerCase()] = sp.name; spotNames.push(sp.name); }
    if (sp.role && !roleByLc[sp.role.toLowerCase()]) { roleByLc[sp.role.toLowerCase()] = sp.role; roleNames.push(sp.role); }
  });
  var idx = spotIndex_(model.spots);
  function spotHint(word) {
    var g = idx.spots[cellKey_(word)] || closest_(word, spotNames);
    return g ? ' Did you mean "' + g + '"?' : '';
  }
  model.staff.forEach(function (p, i) {
    if (!p.name) return;
    var key = p.name.toLowerCase();
    if (seen[key] && !p.former) out.push('Staff tab row ' + (i + 2) + ': ' + p.name + ' is also on row ' + seen[key] + '. Only the first row can sign in on the staff page.');
    if (!seen[key] && !p.former) seen[key] = i + 2;
    if (p.former) return;
    var who = 'Staff tab row ' + (i + 2) + ' (' + p.name + '): ';
    var home = String(p.home || '').toLowerCase();
    if (home && !spotByLc[home]) {
      out.push(who + 'home spot "' + p.home + '" is not on the Spots tab, so ' +
        (p.locked ? 'they are never scheduled.' : 'auto-fill never gives them a home spot.') + spotHint(p.home));
    }
    if (p.locked && !home) out.push(who + 'only works their home spot, but has no home spot, so they are never scheduled.');
    if (p.locked && home && p.wont.indexOf(home) >= 0) out.push(who + 'only works ' + p.home + ' but also lists it under Won\'t work, so they are never scheduled.');
    (p.rawRoles || p.roles).forEach(function (r) {
      if (roleByLc[r.toLowerCase()]) return;
      var g = closest_(r, roleNames);
      out.push(who + 'Can work has "' + r + '", which is not a Role needed on the Spots tab, so it is ignored.' +
        (g ? ' Did you mean "' + g + '"?' : (spotByLc[r.toLowerCase()] ? ' That is a spot name: Can work takes roles such as ' + roleNames.slice(0, 3).join(', ') + '.' : '')));
    });
    if (!home && !(p.rawRoles || p.roles).some(function (r) { return roleByLc[r.toLowerCase()]; })) {
      out.push(who + 'has no home spot and no role under Can work that the Spots tab uses, so auto-fill never places them.');
    }
    [['rawWont', 'wont', 'Won\'t work', 'that no-go is ignored'], ['rawPrefers', 'prefers', 'Prefers', 'that preference is ignored']].forEach(function (c) {
      (p[c[0]] || p[c[1]]).forEach(function (x) {
        if (!spotByLc[x.toLowerCase()]) out.push(who + c[2] + ' has "' + x + '", which is not on the Spots tab, so ' + c[3] + '.' + spotHint(x));
      });
    });
  });
  return out;
}

/** How many times each person was out after being scheduled (cells like Sick, Called out, No-show). */
function calloutCounts_(model) {
  return model.grid.map(function (row, i) {
    var n = 0;
    for (var g = 0; g < row.length; g++) { var c = cellAt_(model, i, g); if (c.off && CALLOUT_RE.test(c.n)) n++; }
    return n;
  });
}

/* ---------- reading and writing the sheet ---------- */

// If you copy this sheet, the copy's script finds its own sheet automatically.
var SHEET_ID = '1g__pB_WyjE1m87DZCNbBPAfpec0wlyEHbABRBUwLDFE';
function ss_() {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(SHEET_ID);
  team_(ss);   // reads the Settings tab once, so CFG has the right Schedule rows before anything else
  return ss;
}

function load_() {
  var ss = ss_();
  var staffSh = ss.getSheetByName('Staff');
  var lastStaff = lastRowIn_(staffSh, 1);
  var staffCols = Math.min(CFG.STAFF_FORMER_COL, staffSh.getMaxColumns());
  var staffVals = lastStaff >= 2 ? staffSh.getRange(2, 1, lastStaff - 1, staffCols).getValues() : [];
  var staff = staffVals.map(function (r) {
    return {
      name: String(r[0]).trim(), group: String(r[1]).trim(), home: String(r[2]).trim(),
      locked: /^y/i.test(String(r[3])), roles: splitList_(r[4]), wont: splitList_(r[5]),
      prefers: splitList_(r[6]), phone: r[7], email: r[8],
      rawRoles: splitRaw_(r[4]), rawWont: splitRaw_(r[5]), rawPrefers: splitRaw_(r[6]),
      former: /^\s*(y|x|former|left)/i.test(String(r[CFG.STAFF_FORMER_COL - 1] || ''))
    };
  });

  var spotSh = ss.getSheetByName('Spots');
  var lastSpot = lastRowIn_(spotSh, 1);
  var spotCols = Math.min(6, spotSh.getMaxColumns());
  var spots = (lastSpot >= 2 ? spotSh.getRange(2, 1, lastSpot - 1, spotCols).getValues() : [])
    .filter(function (r) { return String(r[0]).trim(); })
    .map(function (r) {
      return { name: String(r[0]).trim(), role: String(r[2]).trim(), need: Number(r[3]) || 1, deck: /deck/i.test(String(r[4])), aka: splitRaw_(r[5]) };
    });

  var gamesSh = ss.getSheetByName('Games');
  var nGames = Math.max(0, lastRowIn_(gamesSh, 1) - 1);
  var gameRows = nGames ? gamesSh.getRange(2, 1, nGames, 4).getDisplayValues() : [];
  var team = team_(ss);
  if (team.reportMinutes !== null) gameRows.forEach(function (r) { if (!String(r[2]).trim()) r[2] = reportFor_(r[1], team.reportMinutes); });
  var labels = gameRows.map(function (r) { return String(r[0]).replace(/\/\d{4}$/, ''); });
  var sched = ss.getSheetByName('Schedule');
  var avail = ss.getSheetByName('Availability');
  ensureGameCols_(sched, nGames); ensureGameCols_(avail, nGames);
  var n = staff.length;
  var grid = n && nGames ? sched.getRange(CFG.SCHED_FIRST_STAFF_ROW, CFG.FIRST_GAME_COL, n, nGames).getDisplayValues() : [];
  var av = n && nGames ? avail.getRange(CFG.AVAIL_FIRST_ROW, CFG.FIRST_GAME_COL, n, nGames).getDisplayValues()
    .map(function (row) { return row.map(yn_); }) : [];
  var deckRows = sched.getRange(CFG.SCHED_DECK_ROWS[0], 3, CFG.SCHED_DECK_ROWS.length, nGames + 1).getDisplayValues();
  var decks = {};
  deckRows.forEach(function (r) { if (String(r[0]).trim()) decks[String(r[0]).trim().toLowerCase()] = r.slice(1); });

  var now = new Date();
  if (team.timeZone) {   // "today" in the team's time zone, not the script's
    var ymd = Utilities.formatDate(now, team.timeZone, 'yyyy-MM-dd').split('-');
    now = new Date(Number(ymd[0]), Number(ymd[1]) - 1, Number(ymd[2]));
  }
  var model = { staff: staff, spots: spots, grid: grid, avail: av, decks: decks, labels: labels, nGames: nGames, gameRows: gameRows,
    grid0: grid.map(function (row) { return row.slice(); }),     // the grid as read, so a save writes only what this action changed
    today: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() };
  model.moved = layoutCheck_(model);
  // The name columns of Schedule (B) and Availability (A) follow Staff row by row. If they show staff
  // names on the wrong rows, the grid is out of line with Staff (a wrong "Party deck rows" setting, or
  // Schedule/Availability sorted): every read and write would be on someone else's row.
  model.misaligned = n ? misaligned_(staff, sched.getRange(CFG.SCHED_FIRST_STAFF_ROW, 2, n, 1).getDisplayValues(), 'Schedule', CFG.SCHED_FIRST_STAFF_ROW)
    .concat(misaligned_(staff, avail.getRange(CFG.AVAIL_FIRST_ROW, 1, n, 1).getDisplayValues(), 'Availability', CFG.AVAIL_FIRST_ROW)) : [];
  if (model.gamesChanged && !model.moved.length && !model.misaligned.length) {
    try { fillGameHeaders_(sched, avail, gameRows, team.reportMinutes); } catch (e) { /* headers are a convenience: never block a load */ }
  }
  return model;
}

/* ---------- a game added mid-season ----------
 * A rained-out game made up as a doubleheader is added at the bottom of Games. Schedule and
 * Availability need a column for it: Sheets refuses to read or write past a tab's last column, so
 * without one every screen of the app would fail. And the new column needs its date on top.
 */
function ensureGameCols_(sh, nGames) {
  var need = CFG.FIRST_GAME_COL - 1 + nGames;
  if (sh && sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
}

/** Writes the date, day, times and promo over each game column whose header cells are blank (never over a formula or anything typed). */
function fillGameHeaders_(sched, avail, gameRows, reportMinutes) {
  if (!gameRows.length) return;
  [[sched, 5], [avail, 1]].forEach(function (t) {
    var rng = t[0].getRange(1, CFG.FIRST_GAME_COL, t[1], gameRows.length);
    var shown = rng.getDisplayValues(), f = rng.getFormulas(), changed = false;
    var out = shown.map(function (row, r) {
      return row.map(function (v, g) {
        if (f[r][g]) return f[r][g];
        if (String(v).trim() !== '' || String(shown[0][g]).trim() !== '') return v;   // only columns with no date yet
        var h = gameHeader_(gameRows[g], reportMinutes), val = [h.date, h.day, h.pitch, h.report, h.promo][r];
        if (val !== '' && val != null) changed = true;
        return val == null ? '' : val;
      });
    });
    if (changed) rng.setValues(out);
  });
}

/* ---------- rows that moved ----------
 * Schedule and Availability line up with Staff by row, and with Games by position. Sorting the Staff
 * tab, deleting a row in the middle, or inserting a game in the middle of Games moves every mark onto
 * a different person or date, and nothing in the sheet shows it. So the app remembers which name was
 * on which Staff row and which game was in which Games row (script properties), and if a name or game
 * turns up at a different position later, it stops saving until Will undoes the move or says the rows
 * are right. New people added at the bottom, renamed people and a whole new season are fine.
 */
var LAYOUT_KEY = 'ROW_LAYOUT';

/** [{ what: 'staff' | 'games', name, from, to }] for names or games now at a different position. */
function layoutMoves_(old, now) {
  var out = [];
  ['staff', 'games'].forEach(function (what) {
    var a = (old && old[what]) || [], b = (now && now[what]) || [], at = {}, seen = {}, dup = {};
    function key(x) { return String(x == null ? '' : x).trim().toLowerCase(); }
    a.forEach(function (x, i) { var k = key(x); if (!k) return; if (k in at) dup[k] = 1; at[k] = i; });
    b.forEach(function (x) { var k = key(x); if (!k) return; if (seen[k]) dup[k] = 1; seen[k] = 1; });
    b.forEach(function (x, j) {
      var k = key(x);
      if (k && !dup[k] && (k in at) && at[k] !== j) out.push({ what: what, name: String(x).trim(), from: at[k], to: j });
    });
  });
  return out;
}

function layoutMsg_(moved) {
  var eg = moved.slice(0, 3).map(function (x) {
    return x.what === 'staff' ? x.name + ' was on Staff tab row ' + (x.from + 2) + ', now row ' + (x.to + 2)
      : 'the ' + x.name + ' game was Games tab row ' + (x.from + 2) + ', now row ' + (x.to + 2);
  }).join('; ');
  return 'Rows moved on the Staff or Games tab since the app last saw them (' + eg + (moved.length > 3 ? '; ' + (moved.length - 3) + ' more' : '') + '). ' +
    'Schedule and Availability line up with those tabs by position, so shifts and availability would now be on the wrong person or date. ' +
    'Nothing is saved until this is fixed. Undo the sort or delete (Edit > Undo, or File > Version history). ' +
    'If the rows really are right, choose ' + teamSafe_().menuName + ' > Rows are lined up: clear the warning.';
}

/** Compares this load with the remembered layout, and remembers it when nothing moved. */
function layoutCheck_(m) {
  if (typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) return [];
  var props = PropertiesService.getScriptProperties();
  var now = { staff: m.staff.map(function (p) { return p.name; }), games: m.labels };
  var raw = props.getProperty(LAYOUT_KEY), old = null;
  try { old = raw ? JSON.parse(raw) : null; } catch (e) { old = null; }
  var moved = old ? layoutMoves_(old, now) : [];
  var text = JSON.stringify(now);
  m.gamesChanged = !!old && JSON.stringify(old.games || []) !== JSON.stringify(now.games);   // a game added or renamed since the last load
  if (!moved.length && raw !== text) { try { props.setProperty(LAYOUT_KEY, text); } catch (e) { /* too big to keep: skip the check */ } }
  return moved;
}

/** Rows of a name column that show a staff member's name on someone else's row.
 *  Blank cells and text that isn't a current staff name (an old name after a rename) are ignored. */
function misaligned_(staff, col, tab, firstRow) {
  var names = {}, out = [];
  staff.forEach(function (p) { if (p.name) names[p.name.toLowerCase()] = 1; });
  staff.forEach(function (p, i) {
    var v = String((col[i] || [''])[0] || '').trim();
    if (v && names[v.toLowerCase()] && v.toLowerCase() !== String(p.name).toLowerCase()) {
      out.push(tab + ' row ' + (firstRow + i) + ' shows ' + v + ', but that row belongs to ' + (p.name || 'an empty Staff row') + ' (Staff row ' + (i + 2) + ')');
    }
  });
  return out;
}

/** What's wrong with the row layout, in one message, or '' when it's fine. */
function rowTrouble_(m) {
  if (m.moved && m.moved.length) return layoutMsg_(m.moved);
  if (m.misaligned && m.misaligned.length) {
    return 'The Schedule or Availability tab is out of line with the Staff tab (' + m.misaligned.slice(0, 2).join('; ') +
      (m.misaligned.length > 2 ? '; ' + (m.misaligned.length - 2) + ' more' : '') + '). Shifts and availability would be read and saved on the wrong person. ' +
      'Nothing is saved until this is fixed. If there is a Settings tab, check "Party deck rows on Schedule" matches the Schedule tab. ' +
      'If Schedule or Availability was sorted or had a row deleted, undo it (Edit > Undo, or File > Version history).';
  }
  return '';
}

/** load_ for anything that saves: refuses while rows are out of line. */
function loadForWrite_() {
  var m = load_(), t = rowTrouble_(m);
  if (t) throw new Error(t);
  return m;
}

/** load_ for the staff page: while rows are out of line it would show someone else's shifts. */
function loadForStaff_() {
  var m = load_();
  if (rowTrouble_(m)) throw new Error('The schedule is being updated right now. Try again in a little while, or text ' + managerWord_() + '.');
  return m;
}

function menuResetLayout() { runSafely_(function () {
  var ui = SpreadsheetApp.getUi();
  var m = load_();
  if (!m.moved.length) { ui.alert('Rows are lined up', 'Nothing has moved since the app last saved, so there is no warning to clear.', ui.ButtonSet.OK); return; }
  if (ui.alert('Clear the moved-rows warning?', layoutMsg_(m.moved).replace(/ Nothing is saved[\s\S]*$/, '') +
      '\n\nOnly press OK if Schedule and Availability have been put back in line with Staff and Games (each row and column on the right person and date).',
      ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().deleteProperty(LAYOUT_KEY);
  load_();                                                   // remembers the layout as it is now
  ui.alert('Warning cleared.');
}); }

/* ---------- edit warnings on the columns rows line up by ----------
 * Google's "show a warning" protection on the name and date columns: sorting Staff, deleting a row
 * or inserting one in the middle touches them, so Sheets asks first. Typing phones, spots and shifts
 * elsewhere doesn't. Warnings only: nobody is blocked, and the app (running as Will) isn't affected.
 */
// The label starts with the sheet menu's name (Settings tab); older labels are matched by the fixed part.
var PROTECT_TAIL = ': rows line up by position. Add people and games at the bottom only; don\'t sort or delete rows.';
var PROTECT_RANGES = [['Staff', 'A:A'], ['Games', 'A:A'], ['Schedule', 'A:C'], ['Availability', 'A:C']];

function menuProtectRows() { runSafely_(function () {
  var ss = ss_(), done = [], desc = team_(ss).menuName + PROTECT_TAIL;
  PROTECT_RANGES.forEach(function (t) {
    var sh = ss.getSheetByName(t[0]);
    if (!sh) return;
    sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { var d = String(p.getDescription() || ''); if (d.length >= PROTECT_TAIL.length && d.slice(-PROTECT_TAIL.length) === PROTECT_TAIL) p.remove(); });
    sh.getRange(t[1]).protect().setDescription(desc).setWarningOnly(true);
    done.push(t[0] + ' ' + t[1]);
  });
  SpreadsheetApp.getUi().alert('Edit warnings are on',
    'Sheets now asks before anyone changes these columns: ' + done.join(', ') + '.\n\n' +
    'That catches sorting the Staff tab and deleting or inserting rows in the middle. Adding a new person or game at the bottom also shows the warning once: press OK to go on.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}); }

/** Availability as typed: "y", "Yes", " Y " all mean Y; "n", "No" mean N. Anything else is kept as is. */
function yn_(v) {
  var s = String(v == null ? '' : v).trim().toUpperCase();
  return s === 'Y' || s === 'YES' ? 'Y' : (s === 'N' || s === 'NO' ? 'N' : s);
}

function lastRowIn_(sh, col) {
  var vals = sh.getRange(1, col, sh.getMaxRows(), 1).getValues();
  for (var r = vals.length - 1; r >= 0; r--) if (String(vals[r][0]).trim() !== '') return r + 1;
  return 0;
}

/**
 * Writes the schedule cells this action changed, for the games in gs, plus their open-spots cells.
 * Only cells that differ from what load_ read are written, and a cell someone else changed in the
 * meantime (Will typing in the sheet, the web app) is left as they set it, not put back. Other cells,
 * including any formula, are written back exactly as they are now.
 * Returns { changed, skipped }.
 */
function saveGames_(model, gs) {
  var res = { changed: 0, skipped: 0 };
  if (!model.grid.length || !gs.length) return res;
  var sched = ss_().getSheetByName('Schedule');
  var lo = Math.min.apply(null, gs), hi = Math.max.apply(null, gs), n = model.grid.length;
  var rng = sched.getRange(CFG.SCHED_FIRST_STAFF_ROW, CFG.FIRST_GAME_COL + lo, n, hi - lo + 1);
  var shown = rng.getDisplayValues(), vals = rng.getValues(), f = rng.getFormulas();
  var base = model.grid0 || shown;
  var out = vals.map(function (row, i) {
    return row.map(function (v, k) {
      var g = lo + k, mine = model.grid[i][g], was = base === shown ? shown[i][k] : base[i][g];
      if (mine === was) return f[i][k] || v;                       // this action didn't touch it
      if (shown[i][k] !== was) { res.skipped++; model.grid[i][g] = shown[i][k]; return f[i][k] || v; }  // changed meanwhile: theirs stays
      res.changed++; return mine;
    });
  });
  if (res.changed) rng.setValues(out);
  if (model.grid0) gs.forEach(function (g) { model.grid.forEach(function (row, i) { model.grid0[i][g] = row[g]; }); });
  if (gs.length > 3) {
    var row = [];
    for (var g = lo; g <= hi; g++) { var o = openSpots_(model, g); row.push(o.length ? o.length + ' open: ' + o.join(', ') : 'All filled'); }
    sched.getRange(CFG.SCHED_OPEN_ROW, CFG.FIRST_GAME_COL + lo, 1, row.length).setValues([row]);
  } else {
    gs.forEach(function (g) { writeOpen_(model, g); });
  }
  return res;
}

function selectedGames_(model) {
  var sh = ss_().getActiveSheet();
  if (sh.getName() !== 'Schedule') throw new Error('Go to the Schedule tab and select a cell in the game column(s) first.');
  var r = sh.getActiveRange();
  var gs = [];
  for (var c = r.getColumn(); c < r.getColumn() + r.getNumColumns(); c++) {
    var g = c - CFG.FIRST_GAME_COL;
    if (g >= 0 && g < model.nGames) gs.push(g);
  }
  if (!gs.length) throw new Error('Select a cell in a game column (column D or to the right).');
  return gs;
}

/* ---------- menu actions ---------- */

function menuAutoFillSelected() { runSafely_(function () { withLock_(function () {
  var m = loadForWrite_(); var gs = selectedGames_(m); autoFill_(m, gs);
}); }); }

function menuAutoFillAll() { runSafely_(function () { withLock_(function () {
  var m = loadForWrite_(); var gs = []; for (var g = 0; g < m.nGames; g++) gs.push(g); autoFill_(m, gs);
}); }); }

function autoFill_(m, gs) {
  var counts = seasonCounts_(m), placed = 0, openGames = 0;
  gs.forEach(function (g) {
    var res = autoFillGame_(m, g, counts);
    placed += res.placed.length;
    if (res.open.length) openGames++;
  });
  var saved = saveGames_(m, gs);
  placed -= saved.skipped;
  ss_().toast(placed + ' shifts placed across ' + gs.length + ' game(s). ' +
    (saved.skipped ? saved.skipped + ' cell(s) were changed by someone else while this ran and were left as they set them. ' : '') +
    (openGames ? openGames + ' game(s) still have open spots (see row ' + CFG.SCHED_OPEN_ROW + ').' : 'Every spot is filled.'), 'Auto-fill', 8);
}

function menuClearSelected() { runSafely_(function () {
  var m = loadForWrite_(); var gs = selectedGames_(m);
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Clear ' + gs.length + ' game(s)?', 'This empties every staff cell in the selected game column(s). Party deck rows stay.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  withLock_(function () {
    gs.forEach(function (g) { m.grid.forEach(function (row) { row[g] = ''; }); });
    saveGames_(m, gs);
  });
}); }

function menuFindReplacement() { runSafely_(function () {
  var m = loadForWrite_();
  var ui = SpreadsheetApp.getUi();
  var sh = ss_().getActiveSheet();
  var cell = sh.getActiveCell();
  var g = cell.getColumn() - CFG.FIRST_GAME_COL;
  var i = cell.getRow() - CFG.SCHED_FIRST_STAFF_ROW;
  if (sh.getName() !== 'Schedule' || g < 0 || g >= m.nGames || i < 0 || i >= m.staff.length) {
    throw new Error('Select the cell of the person who dropped (on the Schedule tab).');
  }
  var spotName = cellAt_(m, i, g).s;
  if (!spotName) {
    var resp = ui.prompt('Which spot needs filling?', 'Type the spot name exactly as it appears on the Spots tab.', ui.ButtonSet.OK_CANCEL);
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    spotName = resp.getResponseText().trim();
  }
  var sp = m.spots.filter(function (s) { return s.name.toLowerCase() === spotName.toLowerCase(); })[0];
  if (!sp) throw new Error('"' + spotName + '" is not on the Spots tab.');

  var dropped = m.staff[i];
  var hadIt = cellAt_(m, i, g).s.toLowerCase() === sp.name.toLowerCase();
  if (hadIt) { m.grid[i][g] = 'Called out'; m.avail[i][g] = 'N'; }
  var c = candidates_(m, g, sp).slice(0, 9);
  function recordDrop() {
    ss_().getSheetByName('Availability').getRange(CFG.AVAIL_FIRST_ROW + i, CFG.FIRST_GAME_COL + g).setValue('N');
    logCallout_(m, i, g, sp.name, 'Called out', 'Sheet menu');
  }
  if (!c.length) {
    var mv = moveCandidates_(m, g, sp).slice(0, 6);
    // They still dropped: keep the record, as the web app does, before showing what could be done.
    if (hadIt) withLock_(function () { recordDrop(); saveGames_(m, [g]); });
    ui.alert('Nobody is free for ' + sp.name + ' on ' + m.labels[g] + '.',
      (hadIt ? dropped.name + '\'s cell now says "Called out" (type Sick or No-show over it if that fits better).\n\n' : '') +
      'Everyone who can work it is either unavailable, already placed, or has it as a no-go spot.' +
      (mv.length ? '\n\nYou could move someone who is already working (your call):\n' + mv.map(function (x, k) {
        return (k + 1) + '. Move ' + x.name + ' (' + x.why + ')';
      }).join('\n') + '\n\nTo move someone, type ' + sp.name + ' in their cell. Then select an empty cell in this game, run Find replacement again and type their old spot.' : ''),
      ui.ButtonSet.OK);
    return;
  }
  var list = c.map(function (x, k) {
    var p = m.staff[x.idx];
    return (k + 1) + '. ' + x.name + '  (' + x.why + ')' + (p.phone ? '  ' + p.phone : '');
  }).join('\n');
  var r = ui.prompt('Who should cover ' + sp.name + ' on ' + m.labels[g] + '?',
    (hadIt ? dropped.name + '\'s cell will say "Called out" (type Sick or No-show over it if that fits better).\n\n' : '') + list + '\n\nType a number. They will show as Asked (blue) until you confirm.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pick = c[parseInt(r.getResponseText(), 10) - 1];
  if (!pick) throw new Error('That number is not on the list.');
  m.grid[pick.idx][g] = CFG.ASKED_PREFIX + sp.name;
  var saved = withLock_(function () { if (hadIt) recordDrop(); return saveGames_(m, [g]); });
  if (saved.skipped) throw new Error('Someone changed this game while the list was open, so ' + pick.name + ' may not have been asked. Check the column and run Find replacement again.');
  ss_().toast(pick.name + ' asked to cover ' + sp.name + '. Use "Mark selected as confirmed" once they say yes.', 'Replacement', 8);
}); }

function menuConfirmSelected() { runSafely_(function () { withLock_(function () {
  var sh = ss_().getActiveSheet();
  if (sh.getName() !== 'Schedule') throw new Error('Select the blue cell(s) on the Schedule tab.');
  var r = sh.getActiveRange();
  var v = r.getValues(), f = r.getFormulas(), n = 0;
  // A whole-row selection takes in columns A-C, whose formulas follow the Staff tab: keep them as formulas.
  v = v.map(function (row, a) { return row.map(function (x, b) {
    if (f[a][b]) return f[a][b];
    var s = String(x);
    if (s.indexOf(CFG.ASKED_PREFIX.trim()) === 0) { n++; return spotOf_(s); }
    if (/\?$/.test(s.trim()) && s.trim().length > 1) { n++; return s.trim().replace(/\?+$/, '').trim(); }
    return x;
  }); });
  if (n) r.setValues(v);
  ss_().toast(n + ' shift(s) confirmed.', 'Confirmed', 5);
}); }); }

function menuCheckProblems() { runSafely_(function () {
  var m = load_();
  var p = (rowTrouble_(m) ? [rowTrouble_(m)] : []).concat(problems_(m, m.labels));
  var ui = SpreadsheetApp.getUi();
  if (!p.length) { ui.alert('No problems found', 'Nobody is double-booked, scheduled while unavailable, or placed in a no-go spot.', ui.ButtonSet.OK); return; }
  var shown = p.slice(0, 25).join('\n');
  ui.alert(p.length + ' problem(s) found', shown + (p.length > 25 ? '\n\n...and ' + (p.length - 25) + ' more.' : ''), ui.ButtonSet.OK);
}); }

function menuSyncRows() { runSafely_(function () {
  var ss = ss_();
  var n = syncRows_(ss);
  ss.toast('Schedule and Availability now have a row for each of the ' + n + ' staff. Add new people at the bottom of Staff so existing rows stay lined up.', 'Rows', 8);
}); }

/** Columns A-C of Schedule and Availability follow the Staff tab row by row. Returns how many staff. */
function syncRows_(ss) {
  var n = lastRowIn_(ss.getSheetByName('Staff'), 1) - 1;
  var sched = ss.getSheetByName('Schedule'), avail = ss.getSheetByName('Availability');
  for (var k = 0; k < n; k++) {
    var sr = k + 2;
    sched.getRange(CFG.SCHED_FIRST_STAFF_ROW + k, 1, 1, 3).setFormulas([['=Staff!B' + sr, '=Staff!A' + sr, '=Staff!C' + sr]]);
    avail.getRange(CFG.AVAIL_FIRST_ROW + k, 1, 1, 3).setFormulas([['=Staff!A' + sr, '=Staff!B' + sr, '=Staff!C' + sr]]);
  }
  return Math.max(0, n);
}

/* ---------- setting up a new team's sheet ----------
 * For a team starting from a blank Google Sheet. Run it twice from the sheet menu:
 *   1st run: adds the Settings, Staff, Spots and Games tabs (with their headings).
 *   Fill those in, then
 *   2nd run: builds Schedule and Availability from them (dates across the top, party deck rows,
 *            one row per person).
 * It only ever adds tabs that are missing. A tab that exists is never changed, so running it on
 * the RedHawks sheet only adds a Settings tab holding the RedHawks values.
 */
var TAB_HEADINGS = {
  Staff: ['Name', 'Group', 'Home spot', 'Locked to home spot', 'Can work', "Won't work", 'Prefers', 'Phone', 'Email', 'Notes', 'Former staff'],
  Spots: ['Spot', 'Area', 'Role needed', 'Staff needed', 'When', 'Also called'],
  Games: ['Date', 'First pitch', 'Staff report', 'Opponent / promotion']
};

function menuSetupTeam() { runSafely_(function () {
  var ui = SpreadsheetApp.getUi();
  var ss = ss_();
  var lines = withLock_(function () { return setupTeam_(ss); });
  ui.alert(team_(ss).menuName + ': set up', lines.join('\n\n'), ui.ButtonSet.OK);
}); }

/** Adds whatever tabs are missing. Returns what it did and what to do next, one line each. */
function setupTeam_(ss) {
  var out = [];
  var staffSh = ss.getSheetByName('Staff');
  var existing = !!(staffSh && lastRowIn_(staffSh, 1) >= 2);   // a sheet already in use (like the RedHawks')

  if (!ss.getSheetByName(SETTINGS_TAB)) {
    var st = ss.insertSheet(SETTINGS_TAB);
    var rows = TEAM_SETTINGS.map(function (s) {
      // in use: write the values it runs on now, so nothing changes. New: only the color and deck rows filled in.
      var val = existing || s[0] === 'color' || s[0] === 'deckRows' ? s[2] : '';
      return [s[1], val, s[3]];
    });
    st.getRange(1, 1, rows.length + 1, 3).setValues([['Setting', 'Value', 'What it does']].concat(rows));
    TEAM_ = null;
    out.push('Added the Settings tab. Fill in your team name, manager name and color there.');
  }
  var team = team_(ss);
  Object.keys(TAB_HEADINGS).forEach(function (name) {
    if (ss.getSheetByName(name)) return;
    ss.insertSheet(name).getRange(1, 1, 1, TAB_HEADINGS[name].length).setValues([TAB_HEADINGS[name]]);
    out.push('Added the ' + name + ' tab.');
  });
  if (ss.getSheetByName('Schedule') && ss.getSheetByName('Availability')) {
    if (!out.length) out.push('Nothing to add: every tab is already here.');
    return out;
  }

  var nStaff = Math.max(0, lastRowIn_(ss.getSheetByName('Staff'), 1) - 1);
  var nGames = Math.max(0, lastRowIn_(ss.getSheetByName('Games'), 1) - 1);
  var spotSh = ss.getSheetByName('Spots'), nSpots = Math.max(0, lastRowIn_(spotSh, 1) - 1);
  var decks = (nSpots ? spotSh.getRange(2, 1, nSpots, 5).getDisplayValues() : [])
    .filter(function (r) { return String(r[0]).trim() && /deck/i.test(String(r[4])); }).map(function (r) { return String(r[0]).trim(); });
  if (!nStaff || !nGames || !nSpots) {
    out.push('Next: fill in Settings, then Spots (one row per stand; "Party deck" in When for decks), Staff (one row per person) and Games ' +
      '(Date like Fri 5/7/2027 | First pitch | Staff report | Opponent / promotion). Then run "Set up this sheet for a new team" again ' +
      'to build the Schedule and Availability tabs.');
    return out;
  }
  if (decks.length > team.deckRows) {
    out.push('Spots lists ' + decks.length + ' party decks, but Settings says ' + team.deckRows + ' party deck rows. Change "Party deck rows on Schedule" to ' +
      decks.length + ', then run this again. Schedule and Availability were not made yet.');
    return out;
  }

  var games = ss.getSheetByName('Games').getRange(2, 1, nGames, 4).getDisplayValues();
  var heads = games.map(function (r) { return gameHeader_(r, team.reportMinutes); });
  var labels = heads.map(function (h) { return h.date; });
  if (!ss.getSheetByName('Schedule')) {
    var sched = ss.insertSheet('Schedule');
    var top = [[team.appName, '', 'Date'], ['', '', 'Day'], ['', '', 'First pitch'], ['', '', 'Staff report'], ['', '', 'Opponent / promo']];
    sched.getRange(1, 1, 5, 3).setValues(top);
    setIfNoFormula_(sched, 1, heads.map(function (h) { return [h.date, h.day, h.pitch, h.report, h.promo]; }));
    var deckRows = CFG.SCHED_DECK_ROWS.map(function (r, k) {
      return ['', k === 0 ? 'Party decks' : k === 1 ? '(type the group name' : k === 2 ? 'when a deck sells)' : '', decks[k] || ''];
    });
    sched.getRange(CFG.SCHED_DECK_ROWS[0], 1, deckRows.length, 3).setValues(deckRows);
    sched.getRange(CFG.SCHED_OPEN_ROW, 3).setValue('Open spots');
    sched.getRange(CFG.SCHED_FIRST_STAFF_ROW - 1, 1, 1, 3 + labels.length).setValues([['Group', 'Name', 'Home spot'].concat(labels)]);
    out.push('Added the Schedule tab: dates across the top, ' + team.deckRows + ' party deck row(s) from row ' + CFG.SCHED_DECK_ROWS[0] +
      ', open spots on row ' + CFG.SCHED_OPEN_ROW + ', staff from row ' + CFG.SCHED_FIRST_STAFF_ROW + '.');
  }
  if (!ss.getSheetByName('Availability')) {
    ss.insertSheet('Availability').getRange(1, 1, 1, 3 + labels.length).setValues([['Name', 'Group', 'Home spot'].concat(labels)]);
    out.push('Added the Availability tab.');
  }
  syncRows_(ss);
  var m = load_();
  var open = [];
  for (var g = 0; g < m.nGames; g++) { var o = openSpots_(m, g); open.push(o.length ? o.length + ' open: ' + o.join(', ') : 'All filled'); }
  if (open.length) ss.getSheetByName('Schedule').getRange(CFG.SCHED_OPEN_ROW, CFG.FIRST_GAME_COL, 1, open.length).setValues([open]);
  out.push('Next: choose "Set admin PIN for the web app", publish the web app (see SETUP.md), and send staff the staff link or ' +
    '"Create availability form". Add new people at the bottom of Staff, then run "Add rows for new staff".');
  return out;
}

/* ---------- new season ----------
 * Schedule and Availability line up with Games by position (column D = first game on Games).
 * Pasting next year's games over this year's would quietly move every mark to a different date,
 * so moving to a new season is one step that:
 *   1. checks the new games on a "New games" tab (same 4 columns as Games),
 *   2. saves every tab of this season into a new Google Sheet in your Drive, and checks the copy,
 *   3. only then empties the game columns of Schedule and Availability, puts the new games on Games,
 *      rewrites the date headers, and closes the old availability form.
 * Staff and Spots are not touched. Nothing is cleared if the copy fails or doesn't match.
 * Menu only: the web app can't run it (getUi() throws there).
 */
var NEW_GAMES_TAB = 'New games';
var PAST_SEASONS_TAB = 'Past seasons';
var NEW_SEASON_WORD = 'NEW SEASON';

/** "Fri 5/7/2027", "5/7/2027" or a Date -> {y, m, d, day:'Fri', md:'5/7'}. null if it isn't a date. */
function gameDate_(v) {
  var y, mo, d;
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v)) { y = v.getFullYear(); mo = v.getMonth() + 1; d = v.getDate(); }
  else {
    var m = String(v || '').trim().match(/^(?:[A-Za-z]{3,9}\.?,?\s+)?(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return null;
    mo = +m[1]; d = +m[2]; y = +m[3];
  }
  var dt = new Date(y, mo - 1, d);
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { y: y, m: mo, d: d, t: dt.getTime(), day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()], md: mo + '/' + d };
}

/** Season name from its game dates: the most common year, e.g. "2026". */
function seasonLabel_(dates) {
  var n = {}, best = '';
  dates.forEach(function (v) { var g = gameDate_(v); if (g) { n[g.y] = (n[g.y] || 0) + 1; if (!best || n[g.y] > n[best]) best = String(g.y); } });
  return best;
}

/**
 * Checks the rows of the New games tab (Date | First pitch | Staff report | Opponent / promotion, no header).
 * oldDates: this season's dates, so the same season can't be loaded twice by mistake.
 * Returns { rows, label, first, last, errors[] }.
 */
function checkNewGames_(rows, oldDates) {
  var out = [], errors = [], dates = [];
  rows.forEach(function (r, k) {
    if (!r.some(function (x) { return String(x).trim() !== ''; })) return;     // blank row
    if (k === 0 && /date/i.test(String(r[0]))) return;                          // header row pasted too
    var g = gameDate_(r[0]);
    if (!g) { errors.push('Row ' + (k + 1) + ': "' + r[0] + '" is not a date like Fri 5/7/2027.'); return; }
    if (dates.length && g.t < dates[dates.length - 1].t) errors.push('Row ' + (k + 1) + ': ' + r[0] + ' comes before the row above it. Keep games in date order.');
    dates.push(g); out.push(r.slice(0, 4));
  });
  if (!out.length && !errors.length) errors.push('The ' + NEW_GAMES_TAB + ' tab has no games on it.');
  var oldLast = null;
  (oldDates || []).forEach(function (v) { var g = gameDate_(v); if (g && (!oldLast || g.t > oldLast.t)) oldLast = g; });
  if (oldLast && dates.length && dates[0].t <= oldLast.t) {
    errors.push('The new games start ' + dates[0].md + '/' + dates[0].y + ', but this season runs until ' + oldLast.md + '/' + oldLast.y +
      '. These look like this season\'s games, so nothing was changed.');
  }
  return { rows: out, label: seasonLabel_(dates.map(function (g) { return g.md + '/' + g.y; })),
    first: dates[0], last: dates[dates.length - 1], errors: errors };
}

/** Schedule header (rows 1-5) and Availability header (row 1) for one Games row. */
function gameHeader_(row, reportMinutes) {
  var g = gameDate_(row[0]);
  var report = String(row[2] == null ? '' : row[2]).trim() === '' && reportMinutes != null ? reportFor_(row[1], reportMinutes) : row[2];
  return { date: g ? g.md : String(row[0]), day: g ? g.day : '', pitch: row[1], report: report, promo: row[3] };
}

function menuNewSeason() { runSafely_(function () {
  var ui = SpreadsheetApp.getUi();          // first: throws in the web app, before anything is read or changed
  var ss = ss_();
  var m = load_();
  var newSh = ss.getSheetByName(NEW_GAMES_TAB);
  if (!newSh) {
    throw new Error('First add a tab named "' + NEW_GAMES_TAB + '" and paste next season\'s games into it from A1: ' +
      'Date | First pitch | Staff report | Opponent / promotion, one game per row. Then run this again.');
  }
  var oldDates = m.gameRows.map(function (r) { return r[0]; });
  var chk = checkNewGames_(newGamesRows_(newSh), oldDates);
  if (chk.errors.length) throw new Error('Nothing was changed.\n\n' + chk.errors.slice(0, 10).join('\n'));
  var oldLabel = seasonLabel_(oldDates) || 'this';
  var r = ui.prompt('Start the ' + chk.label + ' season?',
    'This will:\n' +
    '1. Save a copy of the whole ' + oldLabel + ' season (' + m.nGames + ' games' +
      (m.nGames ? ', ' + m.labels[0] + ' to ' + m.labels[m.nGames - 1] : '') + ') as a new file in your Google Drive.\n' +
    '2. Then empty every shift, party deck and open-spots cell on Schedule, and every Y/N on Availability.\n' +
    '3. Put the ' + chk.rows.length + ' games from the "' + NEW_GAMES_TAB + '" tab (' + chk.first.day + ' ' + chk.first.md +
      ' to ' + chk.last.day + ' ' + chk.last.md + '/' + chk.last.y + ') on Games.\n' +
    '4. Close the old availability form, so make a new one after this.\n\n' +
    'Staff (' + m.staff.length + ' people, home spots, no-gos, phones) and Spots (' + m.spots.length + ') stay as they are.\n' +
    'If the copy can\'t be made, nothing is emptied.\n\n' +
    'Type ' + NEW_SEASON_WORD + ' to go ahead.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || r.getResponseText().trim().toUpperCase() !== NEW_SEASON_WORD) {
    ui.alert('Nothing was changed.');
    return;
  }
  var res = withLock_(function () { return startNewSeason_(ss, oldLabel, chk); });
  ui.alert('The ' + chk.label + ' season is ready',
    'The ' + oldLabel + ' season is saved here (also listed on the "' + PAST_SEASONS_TAB + '" tab):\n' + res.url + '\n\n' +
    'Next:\n- Check the Games tab and the dates across the top of Schedule.\n' +
    '- Run "Create availability form" (or send staff the phone page) so everyone fills in ' + chk.label + '.\n' +
    (res.closedForm ? '- The old form is closed and its answers tab was renamed "' + res.oldResponses + '".\n' : ''),
    ui.ButtonSet.OK);
}); }

/** The New games tab as it is shown. Sheets turns a pasted "7:02 PM" into a time, and getValues() would
 *  hand that back as a Date on 12/30/1899, which then shows up on Games and the Schedule headers as
 *  "12/30/1899 19:02:00". A date cell whose display isn't M/D/YYYY is written out as M/D/YYYY. */
function newGamesRows_(sh) {
  var last = lastRowIn_(sh, 1);
  if (!last) return [];
  var rng = sh.getRange(1, 1, last, 4), vals = rng.getValues(), shown = rng.getDisplayValues();
  var tz = tz_(ss_());
  return shown.map(function (row, k) {
    var v = vals[k][0];
    if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v) && !gameDate_(row[0])) {
      row = row.slice(); row[0] = Utilities.formatDate(v, tz, 'M/d/yyyy');
    }
    return row;
  });
}

/** Does the work after the manager confirmed. Throws, with nothing cleared, if the copy isn't right. */
function startNewSeason_(ss, oldLabel, chk) {
  var tz = tz_(ss);
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var tabs = ss.getSheets().filter(function (sh) { return sh.getName() !== NEW_GAMES_TAB; });

  // 1. copy every tab, frozen as values (no formulas pointing back here), then check it
  var arch = SpreadsheetApp.create(team_(ss).appName + ' - ' + oldLabel + ' season (saved ' + today + ')');
  var blank = arch.getSheets()[0];
  blank.setName('(empty ' + new Date().getTime() + ')');   // so a tab called Sheet1 can still be copied
  tabs.forEach(function (sh) {
    var copy = sh.copyTo(arch);
    copy.setName(sh.getName());
    var rows = sh.getLastRow(), cols = sh.getLastColumn();
    if (rows && cols) copy.getRange(1, 1, rows, cols).setValues(sh.getRange(1, 1, rows, cols).getValues());
  });
  arch.deleteSheet(blank);
  tabs.forEach(function (sh) {
    var copy = arch.getSheetByName(sh.getName());
    var rows = sh.getLastRow(), cols = sh.getLastColumn();
    var same = copy && (!rows || !cols ||
      JSON.stringify(copy.getRange(1, 1, rows, cols).getValues()) === JSON.stringify(sh.getRange(1, 1, rows, cols).getValues()));
    if (!same) throw new Error('The copy of the "' + sh.getName() + '" tab did not match, so nothing was emptied. The partial copy is here: ' + arch.getUrl());
  });

  // 2. empty the game columns: Schedule header rows, decks, open spots and staff rows; Availability.
  //    Columns A-C (names, groups, deck names) and rows below the staff list are left alone,
  //    and so is any formula (it follows Games by itself).
  var nStaff = Math.max(0, lastRowIn_(ss.getSheetByName('Staff'), 1) - 1);
  var sched = ss.getSheetByName('Schedule'), avail = ss.getSheetByName('Availability');
  clearGameCols_(sched, CFG.SCHED_FIRST_STAFF_ROW - 1 + nStaff);
  clearGameCols_(avail, CFG.AVAIL_FIRST_ROW - 1 + nStaff);

  // 3. new games on Games, and the date headers that go with them
  var games = ss.getSheetByName('Games');
  if (games.getMaxRows() > 1) games.getRange(2, 1, games.getMaxRows() - 1, Math.max(4, games.getLastColumn())).clearContent();
  if (games.getMaxRows() < chk.rows.length + 1) games.insertRowsAfter(games.getMaxRows(), chk.rows.length + 1 - games.getMaxRows());
  games.getRange(2, 1, chk.rows.length, 4).setValues(chk.rows);
  var mins = team_(ss).reportMinutes;
  var heads = chk.rows.map(function (r) { return gameHeader_(r, mins); });
  setIfNoFormula_(sched, 1, heads.map(function (h) { return [h.date, h.day, h.pitch, h.report, h.promo]; }));
  setIfNoFormula_(avail, 1, heads.map(function (h) { return [h.date]; }));

  // 4. the old form's answers point at old game numbers: close it and move its answers tab aside
  var res = { url: arch.getUrl(), closedForm: false, oldResponses: '' };
  var props = PropertiesService.getDocumentProperties();
  var formId = props.getProperty('FORM_ID');
  if (formId) {
    try { FormApp.openById(formId).setAcceptingResponses(false); res.closedForm = true; } catch (e) { /* form was deleted */ }
    props.deleteProperty('FORM_ID');
  }
  ss.getSheets().forEach(function (sh) {
    if (/^Form Responses/.test(sh.getName())) {
      res.oldResponses = (oldLabel + ' answers (old) ' + sh.getName().replace(/^Form Responses\s*/, '')).trim();
      sh.setName(res.oldResponses);
      res.closedForm = true;
    }
  });

  // 5. log where the copy is, remove the New games tab, and fill the open-spots row for the new games
  var past = ss.getSheetByName(PAST_SEASONS_TAB);
  if (!past) { past = ss.insertSheet(PAST_SEASONS_TAB); past.getRange(1, 1, 1, 4).setValues([['Season', 'Games', 'Saved on', 'Copy']]); }
  var oldGames = Math.max(0, lastRowIn_(arch.getSheetByName('Games'), 1) - 1);
  past.getRange(lastRowIn_(past, 1) + 1, 1, 1, 4).setValues([[oldLabel, oldGames, today, res.url]]);
  ss.deleteSheet(ss.getSheetByName(NEW_GAMES_TAB));
  var m = load_();
  if (m.nGames) {
    var open = [];
    for (var g = 0; g < m.nGames; g++) { var o = openSpots_(m, g); open.push(o.length ? o.length + ' open: ' + o.join(', ') : 'All filled'); }
    sched.getRange(CFG.SCHED_OPEN_ROW, CFG.FIRST_GAME_COL, 1, m.nGames).setValues([open]);
  }
  return res;
}

/** Empties rows 1..lastRow from column D to the last column, keeping formulas. */
function clearGameCols_(sh, lastRow) {
  var cols = sh.getLastColumn() - CFG.FIRST_GAME_COL + 1;
  if (lastRow < 1 || cols < 1) return;
  var rng = sh.getRange(1, CFG.FIRST_GAME_COL, lastRow, cols);
  var f = rng.getFormulas();
  if (f.some(function (row) { return row.some(String); })) rng.setValues(f);   // '' where no formula, the formula where there is one
  else rng.clearContent();
}

/** Writes one column per game from column D, starting at row `row`, skipping cells that hold a formula. */
function setIfNoFormula_(sh, row, perGame) {
  if (!perGame.length) return;
  var nRows = perGame[0].length, nCols = perGame.length;
  if (sh.getMaxColumns() < CFG.FIRST_GAME_COL - 1 + nCols) sh.insertColumnsAfter(sh.getMaxColumns(), CFG.FIRST_GAME_COL - 1 + nCols - sh.getMaxColumns());
  var rng = sh.getRange(row, CFG.FIRST_GAME_COL, nRows, nCols);
  var f = rng.getFormulas();
  var vals = f.map(function (fr, r) { return fr.map(function (x, c) { return x || perGame[c][r]; }); });
  rng.setValues(vals);
}

/* ---------- availability form ---------- */

function menuCreateForm() { runSafely_(function () {
  var m = load_();
  var ss = ss_();
  var form = FormApp.create(team_(ss).staffTitle + ': Season Availability');
  form.setDescription('Pick every home game you can work. You can submit again later, and your newest answers replace the old ones.');
  form.addListItem().setTitle('Your name').setChoiceValues(m.staff.filter(function (p) { return !p.former; }).map(function (p) { return p.name; })).setRequired(true);
  form.addCheckboxItem().setTitle('Which home games can you work?').setChoiceValues(gameChoices_(m)).setRequired(true);
  var spotNames = uniq_(m.spots.map(function (s) { return s.name; }));
  form.addCheckboxItem().setTitle('Spots you would like to work').setChoiceValues(spotNames);
  form.addCheckboxItem().setTitle('Spots you will not work').setChoiceValues(spotNames);
  form.addParagraphTextItem().setTitle('Anything else we should know?');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  PropertiesService.getDocumentProperties().setProperty('FORM_ID', form.getId());
  SpreadsheetApp.getUi().alert('Form created',
    'Send this link to staff:\n' + form.getPublishedUrl() + '\n\nEdit the form here:\n' + form.getEditUrl() +
    '\n\nAnswers arrive in a new "Form Responses" tab. Run "Import form responses" to copy them into Availability and Staff.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}); }

function gameChoices_(m) {
  var gamesSh = ss_().getSheetByName('Games');
  var rows = gamesSh.getRange(2, 1, m.nGames, 4).getDisplayValues();
  return rows.map(function (r, g) { return m.labels[g] + ' ' + r[1] + ' ' + r[3] + ' #' + (g + 1); });
}

function uniq_(a) { var s = {}; return a.filter(function (x) { if (s[x]) return false; s[x] = 1; return true; }); }

function menuImportResponses() { runSafely_(function () { withLock_(function () {
  var ss = ss_();
  var resp = ss.getSheets().filter(function (s) { return /^Form Responses/.test(s.getName()); })[0];
  if (!resp) throw new Error('No "Form Responses" tab yet. Create the form first, and wait for at least one answer.');
  var data = resp.getDataRange().getValues();
  var head = data[0].map(String);
  function col(t) { for (var k = 0; k < head.length; k++) if (head[k].indexOf(t) === 0) return k; return -1; }
  var cName = col('Your name'), cGames = col('Which home games'), cPref = col('Spots you would like'), cWont = col('Spots you will not');
  var latest = {};
  for (var r = 1; r < data.length; r++) latest[String(data[r][cName]).trim()] = data[r];

  var m = loadForWrite_();
  var staffSh = ss.getSheetByName('Staff'), avail = ss.getSheetByName('Availability');
  var updated = [];
  m.staff.forEach(function (p, i) {
    var row = latest[p.name];
    if (!row) return;
    var picked = {};
    String(row[cGames]).split(',').forEach(function (s) { var mm = s.match(/#(\d+)\s*$/); if (mm) picked[parseInt(mm[1], 10) - 1] = true; });
    var line = []; for (var g = 0; g < m.nGames; g++) line.push(picked[g] ? 'Y' : 'N');
    avail.getRange(CFG.AVAIL_FIRST_ROW + i, CFG.FIRST_GAME_COL, 1, m.nGames).setValues([line]);
    if (cWont >= 0 && String(row[cWont]).trim()) staffSh.getRange(i + 2, 6).setValue(row[cWont]);
    if (cPref >= 0 && String(row[cPref]).trim()) staffSh.getRange(i + 2, 7).setValue(row[cPref]);
    updated.push(p.name);
  });
  SpreadsheetApp.getUi().alert('Imported ' + updated.length + ' response(s)',
    updated.length ? updated.join(', ') : 'No names matched the Staff tab.', SpreadsheetApp.getUi().ButtonSet.OK);
}); }); }

function runSafely_(fn) {
  // Menu actions run only from the sheet. The web app lets any visitor call any function whose name
  // doesn't end in _, so a menu action called from the web page must stop before it changes anything.
  // getUi() throws when there is no sheet open, which does exactly that.
  var ui = SpreadsheetApp.getUi();
  try { fn(); } catch (e) {
    var title = 'Scheduler';
    try { title = team_().menuName; } catch (x) { /* settings unreadable: plain title */ }
    ui.alert(title, e.message, ui.ButtonSet.OK);
  }
}


/* =====================================================================
 * WEB APP
 * Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *   Manager screens:  <web app link>
 *   Staff phone page: <web app link>?page=staff
 * ===================================================================== */

function doGet(e) {
  var t = HtmlService.createTemplateFromFile('App');
  t.mode = (e && e.parameter && e.parameter.page === 'staff') ? 'staff' : 'admin';
  t.appUrl = ScriptApp.getService().getUrl();
  var team = team_(ss_());
  t.team = teamPublic_(team);
  return t.evaluate()
    .setTitle(t.mode === 'staff' ? team.staffTab : team.menuName)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function menuSetPin() { runSafely_(function () {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Admin PIN', 'Pick a PIN for the manager screens of the web app (staff never need it).', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pin = r.getResponseText().trim();
  if (pin.length < 4) throw new Error('Use at least 4 characters.');
  PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', pin);
  CacheService.getScriptCache().remove(ADMIN_TRIES_KEY);     // a new PIN also lifts a wrong-PIN lock
  ui.alert('PIN saved.');
}); }

// Wrong-PIN limit for the manager screens: anyone with the link can try PINs, and the manager screens
// show every phone number. After ADMIN_MAX_TRIES wrong PINs the screens close for 15 minutes, even
// for the right PIN (the sheet menu still works, and Set admin PIN there opens them again at once).
var ADMIN_MAX_TRIES = 10, ADMIN_TRIES_KEY = 'tries:manager-pin';

function checkPin_(pin) {
  // No built-in default: until Will picks a PIN in the sheet, the manager screens stay closed.
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  if (!real) throw new Error('The manager screens are closed until a PIN is set. In the sheet, choose ' + teamSafe_().menuName + ' > Set admin PIN for the web app.');
  checkTries_(ADMIN_TRIES_KEY, String(pin) === real, ADMIN_MAX_TRIES,
    'Too many wrong PINs, so the manager screens are closed for 15 minutes. To open them now, choose Set admin PIN for the web app in the sheet.',
    function () { return 'Wrong PIN.'; });
}

// One save at a time, from the web app, the staff page and the sheet menu alike. Calling withLock_
// again inside it just runs (Apps Script's lock isn't re-entrant, so that would wait on itself).
var LOCK_DEPTH_ = 0;
function withLock_(fn, waitMs) {
  if (LOCK_DEPTH_) return fn();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(waitMs || 30000); } catch (e) {
    throw new Error('The scheduler is busy saving other changes. Nothing was saved: wait a few seconds and try again.');
  }
  LOCK_DEPTH_++;
  try { return fn(); } finally { LOCK_DEPTH_--; lock.releaseLock(); }
}

/** Manager writes name a person by row and a game by column, from the page as it was loaded. If the
 *  Staff tab or the game list changed since (a row inserted, the tab sorted), that row or column is
 *  now someone else: refuse rather than write on the wrong person or date.
 *  who: { name, label } as the page showed them (either may be null). */
function checkTarget_(m, i, g, who) {
  if (i != null && !(i >= 0 && i < m.staff.length && i === Math.floor(i))) throw new Error('That person is not on the Staff tab any more. Reload the page. Nothing was saved.');
  if (g != null && !(g >= 0 && g < m.nGames && g === Math.floor(g))) throw new Error('That game is not on the Games tab any more. Reload the page. Nothing was saved.');
  who = who || {};
  if (i != null && who.name != null && m.staff[i].name !== String(who.name)) {
    throw new Error('The Staff tab changed since this page loaded (row ' + (i + 2) + ' is now ' + (m.staff[i].name || 'empty') + ', not ' + who.name + '). Reload the page. Nothing was saved.');
  }
  if (g != null && who.label != null && m.labels[g] !== String(who.label)) {
    throw new Error('The game list changed since this page loaded. Reload the page. Nothing was saved.');
  }
}

function writeCell_(i, g, value) {
  ss_().getSheetByName('Schedule').getRange(CFG.SCHED_FIRST_STAFF_ROW + i, CFG.FIRST_GAME_COL + g).setValue(value);
}

function writeOpen_(m, g) {
  var open = openSpots_(m, g);
  ss_().getSheetByName('Schedule').getRange(CFG.SCHED_OPEN_ROW, CFG.FIRST_GAME_COL + g)
    .setValue(open.length ? open.length + ' open: ' + open.join(', ') : 'All filled');
}

function snapshot_(m) {
  var areas = spotAreas_(ss_());
  return {
    games: m.gameRows.map(function (r, g) {
      return { label: m.labels[g], date: r[0], pitch: r[1], report: r[2], promo: r[3] };
    }),
    spots: m.spots.map(function (s) { return { name: s.name, role: s.role, need: s.need, deck: s.deck, area: areas[s.name.toLowerCase()] || '' }; }),
    staff: m.staff.map(function (p) {
      return { name: p.name, group: p.group, home: p.home, locked: p.locked, phone: String(p.phone || ''),
        roles: p.rawRoles, wont: p.rawWont, prefers: p.rawPrefers, former: p.former };
    }),
    grid: m.grid, avail: m.avail, decks: m.decks,
    cells: m.grid.map(function (row, i) { return row.map(function (x, g) { return cellAt_(m, i, g); }); }),
    counts: seasonCounts_(m), callouts: calloutCounts_(m),
    moved: rowTrouble_(m)
  };
}

function apiLoad(pin) { checkPin_(pin); return snapshot_(load_()); }

function apiAutoFill(pin, g, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(), gs = [];
  if (g === 'all') { for (var k = 0; k < m.nGames; k++) gs.push(k); } else { gs = [Number(g)]; checkTarget_(m, null, gs[0], who); }
  var counts = seasonCounts_(m), placed = 0;
  gs.forEach(function (x) { placed += autoFillGame_(m, x, counts).placed.length; });
  var saved = saveGames_(m, gs);
  var snap = snapshot_(m);
  snap.message = (placed - saved.skipped) + ' shift(s) placed.' +
    (saved.skipped ? ' ' + saved.skipped + ' cell(s) changed in the sheet while this ran were left as they are.' : '');
  return snap;
}); }

function apiClearGame(pin, g, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(); g = Number(g); checkTarget_(m, null, g, who);
  m.grid.forEach(function (row) { row[g] = ''; });
  saveGames_(m, [g]);
  return snapshot_(m);
}); }

/** value: a spot name, '? spot' (asked), 'OFF', or '' to clear. */
function apiSetCell(pin, i, g, value, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(); i = Number(i); g = Number(g); checkTarget_(m, i, g, who);
  value = String(value == null ? '' : value);
  m.grid[i][g] = value; writeCell_(i, g, value); writeOpen_(m, g);
  return snapshot_(m);
}); }

/** Someone dropped: their cell says why (Sick, Called out, No-show) so the season keeps a record,
 *  they're marked unavailable, the call-out is logged, and the app then shows who could cover. */
function apiDrop(pin, i, g, reason, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(); i = Number(i); g = Number(g); checkTarget_(m, i, g, who);
  reason = CALLOUT_REASONS.indexOf(reason) >= 0 ? reason : 'Called out';
  // Already out (a second tap, or another device got there first): don't log the call-out twice.
  if (!cellAt_(m, i, g).w) throw new Error(m.staff[i].name + ' is already marked "' + m.grid[i][g] + '" for this game. Nothing was changed.');
  var spot = cellAt_(m, i, g).s;
  m.grid[i][g] = reason; m.avail[i][g] = 'N';
  writeCell_(i, g, reason);
  ss_().getSheetByName('Availability').getRange(CFG.AVAIL_FIRST_ROW + i, CFG.FIRST_GAME_COL + g).setValue('N');
  logCallout_(m, i, g, spot, reason, 'Web app');
  writeOpen_(m, g);
  var snap = snapshot_(m); snap.droppedSpot = spot; return snap;
}); }

/* ---------- call-out log ----------
 * One line per call-out on a "Call-outs" tab (made the first time it's needed): when it was
 * logged, the game, who, the spot they were in and why. The Schedule cell keeps the reason too.
 */
var CALLOUTS_TAB = 'Call-outs';
function logCallout_(m, i, g, spot, reason, how) {
  var ss = ss_(), sh = ss.getSheetByName(CALLOUTS_TAB);
  if (!sh) {
    sh = ss.insertSheet(CALLOUTS_TAB);
    sh.getRange(1, 1, 1, 6).setValues([['Logged at', 'Game', 'Name', 'Was working', 'Reason', 'Logged from']]);
  }
  var tz = tz_(ss);
  var game = (m.gameRows[g] && m.gameRows[g][0]) || m.labels[g] || '';
  sh.getRange(lastRowIn_(sh, 1) + 1, 1, 1, 6).setValues([[Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'),
    "'" + game, m.staff[i].name, spot || '', reason, how]]);
}

function apiCandidates(pin, g, spotName) {
  checkPin_(pin);
  var m = load_(); g = Number(g);
  var sp = m.spots.filter(function (s) { return s.name.toLowerCase() === String(spotName).toLowerCase(); })[0];
  if (!sp) throw new Error('Unknown spot: ' + spotName);
  return candidates_(m, g, sp).map(function (c) {
    var p = m.staff[c.idx];
    return { idx: c.idx, name: c.name, why: c.why, phone: String(p.phone || '') };
  });
}

/** Nobody free for a spot: who could move over from an easier spot (Will approves each move). */
function apiMoves(pin, g, spotName) {
  checkPin_(pin);
  var m = load_(); g = Number(g);
  var sp = spotByName_(m, spotName);
  return moveCandidates_(m, g, sp).slice(0, 9).map(function (c) {
    return { idx: c.idx, name: c.name, from: c.from, short: c.short, why: c.why, phone: String(m.staff[c.idx].phone || '') };
  });
}

/** Will approved a move: person i leaves their spot for spotName. Checks the rules again first. */
function apiMove(pin, i, g, spotName, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(); i = Number(i); g = Number(g); checkTarget_(m, i, g, who);
  var sp = spotByName_(m, spotName);
  var ok = moveCandidates_(m, g, sp).filter(function (c) { return c.idx === i; })[0];
  if (!ok) throw new Error(m.staff[i].name + ' can no longer move to ' + sp.name + '. Reload and try again.');
  m.grid[i][g] = sp.name; writeCell_(i, g, sp.name); writeOpen_(m, g);
  var snap = snapshot_(m); snap.movedFrom = ok.from; snap.message = ok.name + ' moved from ' + ok.from + ' to ' + sp.name + '.';
  return snap;
}); }

/** Fill one spot only (a party deck that just sold), from people who are free. */
function apiFillSpot(pin, g, spotName, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(); g = Number(g); checkTarget_(m, null, g, who);
  var sp = spotByName_(m, spotName);
  var placed = fillSpot_(m, g, sp, seasonCounts_(m));
  var n = placed.length - (placed.length ? saveGames_(m, [g]).skipped : 0);
  var snap = snapshot_(m);
  snap.stillOpen = Math.max(0, sp.need - filledCount_(m, g, sp.name));
  snap.message = n + ' placed at ' + sp.name + (snap.stillOpen ? ', ' + snap.stillOpen + ' still open.' : '.');
  return snap;
}); }

function spotByName_(m, spotName) {
  var sp = m.spots.filter(function (s) { return s.name.toLowerCase() === String(spotName).toLowerCase(); })[0];
  if (!sp) throw new Error('Unknown spot: ' + spotName);
  return sp;
}

function apiSetDeck(pin, deckName, g, text, who) { checkPin_(pin); return withLock_(function () {
  checkTarget_(loadForWrite_(), null, Number(g), who);
  var sched = ss_().getSheetByName('Schedule');
  var rows = sched.getRange(CFG.SCHED_DECK_ROWS[0], 3, CFG.SCHED_DECK_ROWS.length, 1).getDisplayValues();
  for (var k = 0; k < rows.length; k++) {
    if (String(rows[k][0]).trim().toLowerCase() === String(deckName).toLowerCase()) {
      sched.getRange(CFG.SCHED_DECK_ROWS[0] + k, CFG.FIRST_GAME_COL + Number(g)).setValue(text || '');
    }
  }
  var m = load_(); writeOpen_(m, Number(g));
  return snapshot_(m);
}); }

/* ---------- crew sheet: one game on paper ----------
 * A backup for game day in case the web app or the ballpark's internet is down: print it (or save the
 * PDF) the day before. Each stand, who works it, their role and report time, and open spots to write in.
 * Phone numbers are left off unless asked for, since the paper sits at the stands where anyone can read it.
 */

/** "Start 7:30", "at 5:15 pm", "6pm" -> "7:30" / "5:15 PM" / "6 PM". '' when the note holds no start time. */
function noteTime_(note) {
  // A time at the start ("5:30", "6pm"), or after a start word anywhere ("Kona start 6:30").
  var t = String(note || '').trim().match(/(?:^|\b(start(?:s|ing)?|at|arriv\w*|show up)\s*(?:at\s*)?)(\d{1,2})(?::(\d\d))?\s*(am|pm)?(?![\w:])/i);
  if (!t) return '';
  t = t.slice(1); var word = t.shift();
  if (!word && !t[1] && !t[2]) return '';                  // a bare number ("2 hrs") is not a time
  if (Number(t[0]) > 23 || (t[1] && Number(t[1]) > 59)) return '';
  return t[0] + (t[1] ? ':' + t[1] : '') + (t[2] ? ' ' + t[2].toUpperCase() : '');
}

/** { spot name (lower): area } from the Spots tab's Area column. */
function spotAreas_(ss) {
  var sh = ss.getSheetByName('Spots'), last = lastRowIn_(sh, 1), out = {};
  if (last >= 2) sh.getRange(2, 1, last - 1, 2).getDisplayValues().forEach(function (r) {
    var k = String(r[0]).trim().toLowerCase(); if (k && !(k in out)) out[k] = String(r[1]).trim();
  });
  return out;
}

/**
 * The crew sheet for game g: { label, date, pitch, report, promo, phones, seats, open,
 *   areas: [{ area, spots: [{ name, role, need, open, people: [{ name, asked, note, report, phone }] }] }],
 *   elsewhere: [{ name, where, asked, note, report, phone }],   // working this game, not in a needed spot
 *   unsold: [deck names] }
 * Areas and spots keep the Spots tab's order; people keep the Staff tab's order.
 */
function crewSheet_(m, g, areaOf, withPhones) {
  var r = m.gameRows[g] || [], report = String(r[2] || '');
  var out = { label: m.labels[g], date: String(r[0] || ''), pitch: String(r[1] || ''), report: report, promo: String(r[3] || ''),
    phones: !!withPhones, seats: 0, open: 0, areas: [], elsewhere: [], unsold: [] };
  function person(i, c, where) {
    var p = { name: m.staff[i].name, asked: !!c.a, note: c.n || '', report: noteTime_(c.n) || report, phone: withPhones ? String(m.staff[i].phone || '') : '' };
    if (where != null) p.where = where;
    return p;
  }
  var need = neededSpots_(m, g), placed = {}, byArea = {};
  need.forEach(function (sp) {
    var key = sp.name.toLowerCase(), people = [];
    for (var i = 0; i < m.staff.length; i++) {
      var c = cellAt_(m, i, g);
      if (c.w && c.s.toLowerCase() === key) { people.push(person(i, c)); placed[i] = 1; }
    }
    var open = Math.max(0, sp.need - people.length), a = (areaOf || {})[key] || 'Other';
    out.seats += sp.need; out.open += open;
    if (!byArea[a]) { byArea[a] = { area: a, spots: [] }; out.areas.push(byArea[a]); }
    byArea[a].spots.push({ name: sp.name, role: sp.role, need: sp.need, open: open, people: people });
  });
  for (var i = 0; i < m.staff.length; i++) {
    var c = cellAt_(m, i, g);
    if (c.w && !placed[i]) out.elsewhere.push(person(i, c, c.s || String(m.grid[i][g]).trim()));
  }
  m.spots.forEach(function (sp) { if (sp.deck && need.indexOf(sp) < 0) out.unsold.push(sp.name); });
  return out;
}

/** The crew sheet for game g (see crewSheet_). Reads only. Refused while rows are out of line, since
 *  the names would land on the wrong spots on paper. */
function apiCrewSheet(pin, g, withPhones, who) {
  checkPin_(pin);
  var m = loadForWrite_();
  checkTarget_(m, null, g, who);
  return crewSheet_(m, g, spotAreas_(ss_()), withPhones === true);
}

function apiProblems(pin) { checkPin_(pin); var m = load_(); return (rowTrouble_(m) ? [rowTrouble_(m)] : []).concat(problems_(m, m.labels)); }

/** Saves a person from the Staff screen. f holds only the fields Will changed (home, locked, roles,
 *  wont, prefers, phone, former), so saving can't undo a no-go spot the person just saved from their
 *  phone, or anything typed in the sheet, while the edit box was open. */
function apiSaveStaff(pin, i, f, who) { checkPin_(pin); return withLock_(function () {
  i = Number(i); f = f || {};
  checkTarget_(loadForWrite_(), i, null, who);
  var sh = ss_().getSheetByName('Staff');
  var patch = {}, cols = { home: 0, locked: 1, roles: 2, wont: 3, prefers: 4, phone: 5 };
  Object.keys(cols).forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(f, k)) patch[cols[k]] = k === 'locked' ? (f.locked ? 'Yes' : 'No') : String(f[k] == null ? '' : f[k]);
  });
  patchRow_(sh.getRange(i + 2, 3, 1, 6), patch);
  var fc = CFG.STAFF_FORMER_COL;
  if (Object.prototype.hasOwnProperty.call(f, 'former') &&
      (f.former || (sh.getMaxColumns() >= fc && String(sh.getRange(i + 2, fc).getValue()).trim()))) {
    if (sh.getMaxColumns() < fc) sh.insertColumnsAfter(sh.getMaxColumns(), fc - sh.getMaxColumns());
    if (!String(sh.getRange(1, fc).getValue()).trim()) sh.getRange(1, fc).setValue('Former staff');
    sh.getRange(i + 2, fc).setValue(f.former ? 'Yes' : '');
  }
  var m = load_(), snap = snapshot_(m);
  var tag = 'Staff tab row ' + (i + 2) + ' (';
  snap.warnings = staffProblems_(m).filter(function (s) { return s.indexOf(tag) === 0; })
    .map(function (s) { return s.slice(s.indexOf('): ') + 3); });
  if (f.former) snap.upcoming = upcomingShifts_(m, i);   // the page offers to clear these
  return snap;
}); }

/* ---------- someone quits: their upcoming shifts ----------
 * Marking someone as former staff keeps their shifts, past and upcoming, so nothing changes by surprise.
 * The app then offers to clear the upcoming ones (Will says yes first), so those spots show as open and
 * auto-fill and the cover list can fill them. Past games stay as they were. Each cleared shift gets a
 * line on the Call-outs tab ("Left the team") so there is a record of what was taken off.
 */
function upcomingShifts_(m, i) {
  var out = [];
  for (var g = 0; g < m.nGames; g++) {
    var c = cellAt_(m, i, g);
    // Only games whose date can be read and is today or later: a date the app can't read (like "May 7")
    // counts as upcoming for warnings, but clearing it could wipe a past shift from the record.
    var d = m.gameRows && m.gameRows[g] ? gameDate_(m.gameRows[g][0]) : null;
    if (c.w && d && (!m.today || d.t >= m.today)) out.push({ g: g, label: m.labels[g], spot: c.s || m.grid[i][g] });
  }
  return out;
}

function clearUpcoming_(m, i, how) {
  var list = upcomingShifts_(m, i);
  if (!list.length) return { cleared: [], opened: [] };
  list.forEach(function (x) { m.grid[i][x.g] = ''; });
  var saved = saveGames_(m, list.map(function (x) { return x.g; }));
  var cleared = list.filter(function (x) { return m.grid[i][x.g] === ''; });   // a cell someone changed meanwhile stays theirs
  cleared.forEach(function (x) { logCallout_(m, i, x.g, x.spot, 'Left the team (shift cleared)', how); });
  return { cleared: cleared, skipped: saved.skipped,
    opened: cleared.map(function (x) { return x.label + ': ' + (openSpots_(m, x.g).join(', ') || 'all filled'); }) };
}

/** Will said yes: clear a former staff member's upcoming shifts. */
function apiClearUpcoming(pin, i, who) { checkPin_(pin); return withLock_(function () {
  var m = loadForWrite_(); i = Number(i); checkTarget_(m, i, null, who);
  if (!m.staff[i].former) throw new Error(m.staff[i].name + ' is not marked as former staff, so their shifts were left as they are.');
  var res = clearUpcoming_(m, i, 'Web app');
  var snap = snapshot_(m);
  snap.cleared = res.cleared; snap.opened = res.opened;
  snap.message = res.cleared.length + ' upcoming shift(s) cleared for ' + m.staff[i].name + '.' + (res.skipped ? ' ' + res.skipped + ' changed by someone else meanwhile were left as they are.' : '');
  return snap;
}); }

function menuClearFormer() { runSafely_(function () {
  var ui = SpreadsheetApp.getUi();
  var m = loadForWrite_(), who = [];
  m.staff.forEach(function (p, i) { if (p.former) { var u = upcomingShifts_(m, i); if (u.length) who.push({ i: i, u: u }); } });
  if (!who.length) { ui.alert('Nothing to clear', 'No former staff have upcoming shifts.', ui.ButtonSet.OK); return; }
  var list = who.map(function (w) { return m.staff[w.i].name + ': ' + w.u.map(function (x) { return x.label + ' ' + x.spot; }).join(', '); }).join('\n');
  if (ui.alert('Clear upcoming shifts of former staff?', list + '\n\nThese spots will show as open so you can fill them. Past games stay as they were, and each cleared shift is noted on the Call-outs tab.',
      ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  var opened = [], n = 0;
  withLock_(function () {
    var m2 = loadForWrite_();
    who.forEach(function (w) {
      var p2 = m2.staff[w.i];                          // still the same person, still marked former, after the question
      if (!p2 || !p2.former || p2.name !== m.staff[w.i].name) return;
      var r = clearUpcoming_(m2, w.i, 'Sheet menu'); n += r.cleared.length; opened = opened.concat(r.opened); });
  });
  ui.alert(n + ' shift(s) cleared', 'Now open:\n' + uniq_(opened).join('\n') + '\n\nUse Auto-fill or Find replacement to fill them.', ui.ButtonSet.OK);
}); }

/** Writes patch {column offset: value} into a one-row range with one read and one write.
 *  Other cells, formulas included, stay exactly as they are. */
function patchRow_(rng, patch) {
  var ks = Object.keys(patch);
  if (!ks.length) return;
  var vals = rng.getValues()[0], f = rng.getFormulas()[0];
  var row = vals.map(function (v, k) { return Object.prototype.hasOwnProperty.call(patch, k) ? patch[k] : (f[k] || v); });
  rng.setValues([row]);
}

/* ---------- staff phone page ---------- */

function last4_(phone) { return String(phone || '').replace(/\D/g, '').slice(-4); }

// Wrong-code limit: after STAFF_MAX_TRIES wrong codes for one person, that person's page is shut
// for STAFF_LOCK_SECONDS (counted from the last wrong try). Apps Script can't see who is guessing,
// so the count is kept per staff member, in the script cache.
var STAFF_MAX_TRIES = 5, STAFF_LOCK_SECONDS = 15 * 60;

function findStaff_(m, name, code) {
  for (var i = 0; i < m.staff.length; i++) {
    if (!m.staff[i].former && m.staff[i].name.toLowerCase() === String(name).trim().toLowerCase()) {
      var want = last4_(m.staff[i].phone);
      if (want) checkTries_('tries:' + m.staff[i].name.toLowerCase(), want === String(code).trim(), STAFF_MAX_TRIES,
        'Too many wrong tries. Wait 15 minutes, then try again, or text ' + managerWord_() + '.', function (left) {
          return 'That does not match the phone number we have for you. ' + left + ' tr' + (left > 1 ? 'ies' : 'y') + ' left. Ask ' + managerWord_() + ' to check it.';
        });
      return i;
    }
  }
  throw new Error('Name not found. Ask ' + managerWord_() + ' to add you.');
}

/** Counts wrong tries per key in the script cache. Read, check and count happen inside the lock:
 *  without it, many tries sent at the same moment all read the same count, and each got checked. */
function checkTries_(key, ok, max, lockedMsg, wrongMsg) {
  var cache = CacheService.getScriptCache();
  var quick = Number(cache.get(key)) || 0;
  if (ok && !quick) return;                              // the everyday case needs no lock
  var err = withLock_(function () {
    var tries = Number(cache.get(key)) || 0;
    if (tries >= max) return lockedMsg;                  // even the right code waits out the lock
    if (ok) { if (tries) cache.remove(key); return ''; }
    tries++;
    cache.put(key, String(tries), STAFF_LOCK_SECONDS);
    return tries >= max ? lockedMsg : wrongMsg(max - tries);
  });
  if (err) throw new Error(err);
}

/** "5/8/2027" or "Sat 5/8/2027" -> "Sat". '' when the date isn't in that form. */
function weekday_(dateText) {
  var m = String(dateText || '').trim().match(/^(?:[A-Za-z]{3,9}\.?,?\s+)?(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return '';
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(+m[3], +m[1] - 1, +m[2]).getDay()];
}

/** Keeps only names that are on the Spots tab, spelled the way the Spots tab spells them.
 *  Staff send these from their phone, so anything else (including a formula) is dropped. */
function knownSpots_(m, list) {
  var byKey = {};
  m.spots.forEach(function (s) { byKey[s.name.toLowerCase()] = s.name; });
  return uniq_((Array.isArray(list) ? list : []).map(function (x) { return byKey[String(x).trim().toLowerCase()]; }).filter(Boolean));
}

function apiStaffNames() { return uniq_(load_().staff.filter(function (p) { return p.name && !p.former; }).map(function (p) { return p.name; })).sort(); }

function apiStaffMe(name, code) {
  var m = loadForStaff_(); var i = findStaff_(m, name, code); var p = m.staff[i];
  return {
    name: p.name, home: p.home, locked: p.locked,
    spots: uniq_(m.spots.map(function (s) { return s.name; })),
    wont: p.wont, prefers: p.prefers,
    games: m.gameRows.map(function (r, g) {
      return { label: m.labels[g], day: /^[A-Za-z]/.test(m.labels[g]) ? '' : weekday_(r[0]),   // the Games tab may already write "Fri 5/7/2027"
        pitch: r[1], report: r[2], promo: r[3], avail: m.avail[i][g], shift: m.grid[i][g], cell: cellAt_(m, i, g) };
    })
  };
}

/** Saves only what the person changed on their phone, so a save can't put back a game (or a spot
 *  list) that Will changed while their page was open.
 *  changes: [{ g: game index, label: game label as the page showed it, avail: 'Y' | 'N' }]
 *  wont / prefers: the new list, or null when the person didn't touch it. */
/**
 * Saves a staff member's changes from their phone. After the first invitation text, dozens of people
 * save within a minute or two, and saves wait for each other. So everything that reads the whole sheet
 * (who they are, which games, which spots) happens BEFORE taking the lock, and the locked part only
 * touches their two rows: one read and one write on Availability, one read and one write on Staff.
 *
 * Safe to send twice (the phone retries when the app is busy, and a reply can get lost on the way):
 * each change carries `from`, what the page showed when it was opened. A game whose cell has since been
 * changed to something else (Will marked them N, say) is left as it is and listed in `kept`, so a late
 * or repeated save can't put back an older answer. Sending the same change again writes the same value.
 */
var STAFF_LOCK_WAIT_MS = 10000;   // shorter than the manager's wait: the phone retries on its own, spread out

function apiStaffSave(name, code, changes, wont, prefers) {
  var m = loadForStaff_(); var i = findStaff_(m, name, code);
  var cells = staffChanges_(m, changes);
  var lists = {};
  if (wont != null) lists[0] = knownSpots_(m, wont).join(', ');
  if (prefers != null) lists[1] = knownSpots_(m, prefers).join(', ');
  var who = m.staff[i].name, kept = [];
  function sameRow(shownName) {
    var v = String(shownName == null ? '' : shownName).trim();
    if (v && v.toLowerCase() !== who.toLowerCase()) throw new Error('The schedule is being updated right now. Try again in a little while, or text ' + managerWord_() + '.');
  }
  withLock_(function () {
    var ss = ss_();
    if (cells.length) {
      var hi = Math.max.apply(null, cells.map(function (c) { return c.g; }));
      var row = ss.getSheetByName('Availability').getRange(CFG.AVAIL_FIRST_ROW + i, 1, 1, CFG.FIRST_GAME_COL + hi);
      var shown = row.getDisplayValues()[0];
      sameRow(shown[0]);                                   // column A follows Staff: still this person's row
      var lo = Math.min.apply(null, cells.map(function (c) { return c.g; })), patch = {};
      cells.forEach(function (c) {
        var now = yn_(shown[CFG.FIRST_GAME_COL - 1 + c.g]);
        if (c.from != null && now !== c.from && now !== c.avail) { kept.push(m.labels[c.g]); return; }
        if (now !== c.avail) patch[c.g - lo] = c.avail;
      });
      // only the game cells: names in columns A-C are never rewritten
      if (Object.keys(patch).length) patchRow_(ss.getSheetByName('Availability').getRange(CFG.AVAIL_FIRST_ROW + i, CFG.FIRST_GAME_COL + lo, 1, hi - lo + 1), patch);
    }
    if (Object.keys(lists).length) {
      sameRow(ss.getSheetByName('Staff').getRange(i + 2, 1).getDisplayValues()[0][0]);
      patchRow_(ss.getSheetByName('Staff').getRange(i + 2, 6, 1, 2), lists);
    }
  }, STAFF_LOCK_WAIT_MS);
  var me = apiStaffMe(name, code);
  me.kept = kept;
  return me;
}

/** Checks the games a phone sent. Each must still be the same game (by label) at the same position,
 *  so a save from a page opened before the game list changed can't land on the wrong date. */
function staffChanges_(m, changes) {
  // An older page sends the whole season as ['Y', 'N', ...]: refuse it rather than write it all.
  if (!Array.isArray(changes) || changes.some(function (c) { return !c || typeof c !== 'object'; })) throw new Error('This page is out of date. Reload it, then make your changes again.');
  return changes.map(function (c) {
    var g = Number(c.g);
    if (!(g >= 0 && g < m.nGames && g === Math.floor(g)) || m.labels[g] !== String(c.label))
      throw new Error('The game list changed since you opened this page. Reload it, then make your changes again.');
    if (c.avail !== 'Y' && c.avail !== 'N') throw new Error('Pick Can work or Can\'t for each game you change.');
    // from: what the page showed for this game ('Y', 'N' or '' for not answered). Older pages don't send it.
    return { g: g, avail: c.avail, from: c.from === undefined || c.from === null ? null : yn_(c.from) };
  });
}

/*NODE*/if (typeof module !== 'undefined') module.exports = { upcomingShifts_: upcomingShifts_, layoutMoves_: layoutMoves_, saveGames_: saveGames_, load_: load_, yn_: yn_, checkTarget_: checkTarget_, newGamesRows_: newGamesRows_, autoFillGame_: autoFillGame_, candidates_: candidates_, problems_: problems_, seasonCounts_: seasonCounts_, openSpots_: openSpots_, splitList_: splitList_, parseCell_: parseCell_, spotIndex_: spotIndex_, cellAt_: cellAt_, weekday_: weekday_, knownSpots_: knownSpots_, runSafely_: runSafely_, checkPin_: checkPin_, findStaff_: findStaff_, staffChanges_: staffChanges_, moveCandidates_: moveCandidates_, fillSpot_: fillSpot_, staffProblems_: staffProblems_, calloutCounts_: calloutCounts_, closest_: closest_, crewSheet_: crewSheet_, noteTime_: noteTime_, teamFrom_: teamFrom_, reportFor_: reportFor_, gameHeader_: gameHeader_ };
