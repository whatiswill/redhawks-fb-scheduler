// Run: node tests/phone.test.js  (also run by scripts/check.sh)
// The staff phone page on one phone, reopened and shared: unsaved taps kept on the phone, the
// remembered sign-in, and busy retries. Runs App.html's own script with a tiny stand-in for the
// browser, talking to Code.gs on the fake sheet. Made-up people only.
var fs = require('fs'), path = require('path'), vm = require('vm');
var F = require('./fakesheet.js');
var fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.error('FAIL ' + msg); } }

var html = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.html'), 'utf8');
var SCRIPT = html.split('<script>')[2].split('</script>')[0];
var BUSY_BODY = 'The scheduler is busy saving other changes. Nothing was saved: wait a few seconds and try again.';

function makeStorage() {
  var m = {};
  return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; },
    key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; }, _all: m };
}

/** One page load on a phone. phone = { storage }, server = { C, busyMe, busySave }. */
function openPage(phone, server) {
  var els = {};
  function el(id) {
    if (els[id]) return els[id];
    var e = els[id] = { id: id, value: '', disabled: false, textContent: '', style: {}, dataset: {}, _html: '', _kids: [],
      classList: { set: {}, add: function (c) { this.set[c] = 1; }, remove: function (c) { delete this.set[c]; }, contains: function (c) { return !!this.set[c]; } },
      addEventListener: function () {}, focus: function () {},
      querySelectorAll: function (sel) {
        var out = [], re = sel === '.gchip' ? /<button class="gchip[^"]*" data-k="(\d+)"/g : /<button class="chip[^"]*"[^>]*data-s="([^"]*)"/g, m;
        while ((m = re.exec(e._html))) out.push({ dataset: sel === '.gchip' ? { k: m[1] } : { s: m[1] }, classList: { contains: function () { return false; } } });
        e._kids = out; return out;
      } };
    Object.defineProperty(e, 'innerHTML', { get: function () { return e._html; }, set: function (v) { e._html = String(v); } });
    if (id === 'sLogin' || id === 'sMain' || id === 'sDraft') e.classList.set.hide = 1;
    return e;
  }
  el('sMain'); el('sDraft'); el('sLogin').classList.remove('hide');
  var page = { reloaded: false, el: el };
  // google.script.run: each with...Handler returns a runner that remembers its handlers.
  var run = function () { var ctx = this && this.ok !== undefined ? this : { ok: null, bad: null }; return new Proxy({}, { get: function (_, k) {
    if (k === 'withSuccessHandler') return function (f) { return run.call({ ok: f, bad: ctx.bad }); };
    if (k === 'withFailureHandler') return function (f) { return run.call({ ok: ctx.ok, bad: f }); };
    return function () {
      var a = [].slice.call(arguments);
      setImmediate(function () {
        var v, err = null;
        try {
          if (k === 'apiStaffMe' && server.busyMe > 0) { server.busyMe--; throw new Error(BUSY_BODY); }
          if (k === 'apiStaffSave') { server.saves = (server.saves || 0) + 1; if (server.busySave > 0) { server.busySave--; throw new Error(BUSY_BODY); } }
          v = JSON.parse(JSON.stringify(server.C[k].apply(null, a)));
        } catch (e) { err = e; }
        if (err) { if (ctx.bad) ctx.bad(err); } else if (ctx.ok) ctx.ok(v);
      });
    };
  } }); };
  var attrs = { 'data-mode': encodeURIComponent('staff'), 'data-team': encodeURIComponent(JSON.stringify({ team: 'Test', manager: 'Will' })) };
  var sandbox = {
    console: console, JSON: JSON, Date: Date, Math: Math, Promise: Promise, encodeURIComponent: encodeURIComponent, decodeURIComponent: decodeURIComponent,
    setTimeout: function (f) { setImmediate(f); return 0; }, clearTimeout: function () {},   // no real waiting: retries run at once
    localStorage: phone.storage, navigator: { userAgent: 'iPhone' },
    confirm: function () { return true; }, location: { reload: function () { page.reloaded = true; } },
    google: { script: { run: run() } },
    document: { getElementById: el, activeElement: null, querySelector: function () { return null; },
      documentElement: { getAttribute: function (a) { return attrs[a] || ''; }, style: { setProperty: function () {} } } }
  };
  sandbox.window = { addEventListener: function () {} };
  vm.runInNewContext(SCRIPT, sandbox);
  return page;
}
function tick(n) { var p = Promise.resolve(); for (var i = 0; i < (n || 30); i++) p = p.then(function () { return new Promise(function (r) { setImmediate(r); }); }); return p; }
function statuses(page) { var out = [], re = /<span class="st">([^<]*)<\/span>/g, m; while ((m = re.exec(page.el('sGames').innerHTML))) out.push(m[1]); return out; }
function signedIn(page) { return !page.el('sMain').classList.contains('hide'); }
function drafts(phone) { return Object.keys(phone.storage._all).filter(function (k) { return k.indexOf('rh_draft:') === 0; }); }

// The page binds the game buttons right after drawing them; tapping = calling that handler.
function tapGame(page, k) {
  var kids = page.el('sGames')._kids, b = kids.filter(function (x) { return x.dataset.k === String(k); })[0];
  if (!b || !b.onclick) throw new Error('no game button ' + k);
  b.onclick();
}
function signIn(page, name, code) { var s = page.el('sName'); s.value = name; if (s.onchange) s.onchange(); if (code != null) page.el('sCode').value = code; page.el('sGo').onclick(); }

function season(doubleheader) {
  var ss = F.makeSeason();
  if (doubleheader) { ss.getSheetByName('Games').put(3, 1, 'Fri 5/7/2027'); ss.getSheetByName('Games').put(3, 2, '10:00 PM'); ss.getSheetByName('Availability').put(1, 5, '5/7'); }
  return { ss: ss, C: F.load(ss, { webApp: true }) };
}
function availRow(ss, r) { var a = ss.getSheetByName('Availability'); return [4, 5, 6].map(function (c) { return a.raw(r, c); }); }

(async function () {
  /* 1. A doubleheader: two games called "Fri 5/7". A tap on the first one, offered back, goes back on the first one. */
  var S = season(true), phone = { storage: makeStorage() }, server = { C: S.C };
  var p = openPage(phone, server); await tick();
  signIn(p, 'Jordan Demo', '0104'); await tick();
  check(signedIn(p), 'Jordan signs in');
  tapGame(p, 0);                                        // first 5/7 game: Can work -> Can't
  p = openPage(phone, server); await tick();            // the phone closed the page without saving
  check(signedIn(p) && !p.el('sDraft').classList.contains('hide'), 'reopened: unsaved taps offered back');
  p.el('sDraftUse').onclick();
  check(statuses(p).join() === "Can't,Can work,Can work", 'doubleheader: the tap goes back on the first 5/7 game, got ' + statuses(p).join());
  p.el('sSave').onclick(); await tick();
  check(availRow(S.ss, 5).join() === 'N,Y,Y', 'doubleheader: Save writes the first 5/7 game only, got ' + availRow(S.ss, 5).join());
  check(drafts(phone).length === 0, 'saved: nothing left kept on the phone');

  /* 2. A shared phone: Jordan leaves unsaved taps, Robin taps "Not you?". */
  S = season(false); phone = { storage: makeStorage() }; server = { C: S.C };
  p = openPage(phone, server); await tick();
  signIn(p, 'Jordan Demo', '0104'); await tick(); tapGame(p, 2);
  p = openPage(phone, server); await tick();
  check(signedIn(p), 'remembered: Jordan opens straight away (kept sign-in, a separate choice)');
  p.el('sOut').onclick();
  check(p.reloaded && drafts(phone).length === 0 && !phone.storage.getItem('rh_code'), '"Not you?" leaves no unsaved taps and no code on the phone');
  p = openPage(phone, server); await tick();
  signIn(p, 'Robin Test', '0103'); await tick();
  check(signedIn(p) && p.el('sDraft').classList.contains('hide'), 'Robin is offered nothing of Jordan\'s');

  /* 3. The saved code stops working; Robin picks their own name on the same phone. */
  S = season(false); phone = { storage: makeStorage() }; server = { C: S.C };
  p = openPage(phone, server); await tick();
  signIn(p, 'Jordan Demo', '0104'); await tick(); tapGame(p, 2);
  phone.storage.setItem('rh_code', '9999');             // say the phone number on the Staff tab changed
  p = openPage(phone, server); await tick();
  check(!signedIn(p) && p.el('sName').value === 'Jordan Demo', 'wrong saved code: back to sign-in with Jordan picked');
  p.el('sName').value = 'Robin Test'; if (p.el('sName').onchange) p.el('sName').onchange();
  check(p.el('sCode').value === '', 'picking another name empties the code box (was ' + JSON.stringify(p.el('sCode').value) + ')');
  signIn(p, 'Robin Test', '0103'); await tick();
  check(signedIn(p), 'Robin signs in');
  check(drafts(phone).join() === '', 'Robin signing in removes Jordan\'s unsaved taps from the phone, left: ' + drafts(phone).join());
  tapGame(p, 0); p.el('sSave').onclick(); await tick();
  check(availRow(S.ss, 5).join() === 'Y,Y,Y' && availRow(S.ss, 4).join() === 'N,Y,Y', 'only Robin\'s answer is saved, Jordan\'s row untouched');

  /* 4. Busy at sign-in is not a wrong code: the remembered code stays. */
  S = season(false); phone = { storage: makeStorage() }; server = { C: S.C, busyMe: 1 };
  phone.storage.setItem('rh_name', 'Jordan Demo'); phone.storage.setItem('rh_code', '0104');
  p = openPage(phone, server); await tick();
  check(!signedIn(p) && phone.storage.getItem('rh_code') === '0104', 'busy at sign-in keeps the remembered code');
  check(/Lots of people/.test(p.el('sErr').textContent), 'busy at sign-in says so: ' + p.el('sErr').textContent);
  p.el('sGo').onclick(); await tick();
  check(signedIn(p), 'Continue again signs in');

  /* 5. Busy saves (PR 23's retry): taps kept on the phone until the retry saves, then cleared. */
  S = season(false); phone = { storage: makeStorage() }; server = { C: S.C, busySave: 2 };
  p = openPage(phone, server); await tick();
  signIn(p, 'Jordan Demo', '0104'); await tick();
  tapGame(p, 0);
  check(drafts(phone).length === 1, 'an unsaved tap is kept on the phone');
  p.el('sSave').onclick(); await tick(60);
  check(server.saves === 3 && availRow(S.ss, 5).join() === 'N,Y,Y', 'two busy answers, then saved once (' + server.saves + ' calls)');
  check(drafts(phone).length === 0, 'after the retry saves, nothing is kept on the phone');

  if (fails) { console.error(fails + ' phone page check(s) failed'); process.exit(1); }
  console.log('phone page: all checks passed');
})().catch(function (e) { console.error(e); process.exit(1); });
