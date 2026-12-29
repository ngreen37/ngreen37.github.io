/* profile.check.js — npm run test:profile (in npm test). The REAL pjcc-profile.js in a page, signed in, against a
   stand-in Supabase that fails a whole select naming a column the table lacks, as PostgREST does (400, 42703).
   Nothing leaves the machine: createClient is the stand-in's, and any request off 127.0.0.1 fails the run. (12-29)
     ⛑ #32 a player's own companion.look.glyph is never markup: the leaderboards, the player card and the follow rows put
           a STRANGER's avatar in innerHTML, and any account can write its own companion
     ⛑ #37 the Park Tables rating reaches the account on a database without the puzzle columns (the live one)
     ⛑ #42 a page that loads the file twice (seven do: their own tag, then the layout's) keeps one client, one PJCC */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const H = require('./harness.js');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(cond, what, why) {
  if (cond) { pass++; console.log('  ✓ ' + what); return; }
  fail++;
  console.log('  ✗ ' + what + (why ? '   ' + why : ''));
}

// the live table on 12-29 (docs/puzzle-reports-setup.md not run), and the table once it is
const LIVE = ['id', 'codename', 'companion', 'credits', 'rank', 'created_at', 'referred_by', 'pjcc_rating', 'rated_games'];
const MIGRATED = LIVE.concat(['puzzle_rating', 'puzzle_solved', 'puzzle_clean']);
const HOSTILE = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';

const standIn = (cols, glyph) => `<script>
(function () {
  var COLS = ${JSON.stringify(cols)};
  var ROW = { id: 'u1', codename: 'Tester', companion: { look: { glyph: ${JSON.stringify(glyph)} } }, credits: 40, rank: 'Recruit',
    created_at: '2026-06-01T00:00:00Z', referred_by: null, pjcc_rating: 1234, rated_games: 7,
    puzzle_rating: 950, puzzle_solved: 12, puzzle_clean: 9 };
  window.__clients = 0; window.__asked = [];
  function answer(q) {
    if (q.table !== 'profiles' || !q.cols) return { data: q.single ? null : [], error: null };
    window.__asked.push(q.cols);
    var want = q.cols === '*' ? COLS : q.cols.split(',').map(function (c) { return c.trim(); });
    var miss = want.filter(function (c) { return COLS.indexOf(c) < 0; });
    if (miss.length) return { data: null, error: { code: '42703', message: 'column profiles.' + miss[0] + ' does not exist' }, status: 400 };
    var row = {}; want.forEach(function (c) { row[c] = ROW[c]; });
    return { data: q.single ? row : [row], error: null, status: 200 };
  }
  function nothing() {   // any method, any chain: resolves to no rows
    var p = new Proxy(function () {}, {
      get: function (t, k) { return k === 'then' ? function (res) { return Promise.resolve({ data: null, error: null }).then(res); } : p; },
      apply: function () { return p; }
    });
    return p;
  }
  function from(table) {
    var q = { table: table, cols: null, single: false };
    var b = new Proxy({}, { get: function (t, k) {
      if (k === 'then') return function (res, rej) { return Promise.resolve(answer(q)).then(res, rej); };
      return function (a) { if (k === 'select') q.cols = a; if (k === 'maybeSingle' || k === 'single') q.single = true; return b; };
    } });
    return b;
  }
  // ⚠ not a thenable: a promise that resolves WITH the client would otherwise wait on it forever
  var either = function (o) { return new Proxy(o, { get: function (t, k) { return k in t ? t[k] : k === 'then' ? undefined : nothing(); } }); };
  var session = { user: { id: 'u1', email: 'tester@example.invalid' } };
  window.supabase = { createClient: function () {
    window.__clients++;
    return either({
      from: from,
      rpc: function () { return Promise.resolve({ data: null, error: null }); },
      auth: either({
        getSession: function () { return Promise.resolve({ data: { session: session }, error: null }); },
        onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; }
      })
    });
  } };
})();
<\/script>`;
const tag = (f) => '<script src="/assets/js/' + f + '"></script>';
const page = (head, body) => '<!doctype html><html><head><meta charset="utf-8">' + head + '</head><body>' + (body || '') + '</body></html>';
const PAIR = tag('pjcc-config.js') + tag('pjcc-profile.js');
const ART = tag('pjcc-face-art.js') + tag('pjcc-pet-art.js');
const PAGES = {
  '/once/': page(standIn(LIVE, HOSTILE) + PAIR + ART),
  '/migrated/': page(standIn(MIGRATED, '🧑🏽') + PAIR),
  // as collection.md, dossier.md and five more are built: the page's own pair, then _layouts/default.html's
  '/twice/': page(standIn(LIVE, '🧑🏽') + PAIR
    + '<script>window.__first = window.PJCC; window.__heard = 0; PJCC.onChange(function () { window.__heard++; });<\/script>'
    + PAIR)
};

(async () => {
  const srv = http.createServer((req, rsp) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    if (PAGES[p]) { rsp.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); rsp.end(PAGES[p]); return; }
    if (!/^\/assets\/js\/[\w.-]+\.js$/.test(p)) { rsp.writeHead(404); rsp.end(); return; }
    fs.readFile(path.join(ROOT, p), (err, buf) => {
      if (err) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      rsp.end(buf);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const pp = require(path.join(ROOT, 'node_modules', 'puppeteer-core'));
  const browser = await pp.launch({ executablePath: H.findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const errs = [], away = [];
  async function open(url) {
    const pg = await browser.newPage();
    pg.on('pageerror', (x) => errs.push(url + ' ' + x.message));
    await pg.setRequestInterception(true);
    pg.on('request', (r) => { if (r.url().indexOf(base) === 0) r.continue(); else { away.push(r.url()); r.abort(); } });
    await pg.goto(base + url, { waitUntil: 'load' });
    const ready = await pg.evaluate(() => Promise.race([
      window.PJCC.ready.then((v) => v), new Promise((r) => setTimeout(() => r('timeout'), 8000))]));
    await new Promise((r) => setTimeout(r, 150));
    return { pg, ready };
  }
  try {
    console.log('\n── THE ACCOUNT MODULE, FOR REAL ──────────────────────────\n');

    /* ── #32 ── */
    let { pg, ready } = await open('/once/');
    ok(ready === true, 'the real module signs in against the stand-in  [' + ready + ']');
    const x = await pg.evaluate(async (HOSTILE) => {
      const strangers = {
        'a glyph': { companion: { look: { glyph: HOSTILE } } },
        'a glyph in an array': { companion: { look: { glyph: [HOSTILE] } } },
        'a glyph with a quote': { companion: { look: { glyph: '🧑🏽" onmouseover="window.__xss=1' } } },
        'a glyph beside a drawn face': { companion: { look: { glyph: HOSTILE, hair: 'crop' } } },
        'an avatar key': { companion: { avatar: HOSTILE } }
      };
      const out = { leaked: [], cached: localStorage.getItem('pjcc.avataremoji') };
      window.__xss = 0;
      for (const [k, prof] of Object.entries(strangers)) {
        const html = PJCC.avatarMarkup(prof), emoji = PJCC.avatarEmoji(prof);
        const d = document.createElement('div');
        d.innerHTML = html + '|' + emoji;                     // the leaderboard's own sink, the card's, the follow row's
        document.body.appendChild(d);
        if (d.querySelector('img, [onmouseover]') || /[<>"'&]/.test(emoji)) out.leaked.push(k);
      }
      const n = document.createElement('div');
      n.innerHTML = out.cached + ' Tester';                    // the nav pill paints the cached copy, pjcc-eggs.js
      document.body.appendChild(n);
      await new Promise((r) => setTimeout(r, 400));
      out.fired = window.__xss;
      const tones = Object.keys(PJCCFaceArt.SKIN).map((t) => '🧑' + t);   // what the Forge writes: baseGlyph()
      const kept = tones.concat(['🧑🏽‍✈️', '🕵️', '🦊', '🐦‍⬛', '♟']);    // and what it wrote before 08-03
      out.kept = kept.filter((g) => PJCC.avatarEmoji({ companion: { look: { glyph: g } } }) === g).length;
      out.of = kept.length;
      return out;
    }, HOSTILE);
    ok(!x.leaked.length && x.fired === 0,
      '⛑ a stranger\'s avatar never becomes markup, whatever their companion holds  [' + (x.leaked.join(', ') || 'none leaked') + ', fired ' + x.fired + ']');
    ok(!/</.test(x.cached || ''), '⛑ …nor does the copy cached for the nav pill  [' + x.cached + ']');
    ok(x.kept === x.of && x.of > 6, '…and every emoji the Forge ever wrote still shows as itself  [' + x.kept + ' of ' + x.of + ']');

    /* ── #37 ── */
    const live = await pg.evaluate(() => ({ p: PJCC.getProfile(), asked: window.__asked }));
    await pg.close();
    ok(live.p && live.p.pjcc_rating === 1234 && live.p.rated_games === 7,
      '⛑ the Park Tables rating reaches the account on the live table, which has no puzzle columns  [' + (live.p && live.p.pjcc_rating) + ']',
      'asked: ' + live.asked.join(' | '));
    ok(live.p && live.p.puzzle_rating === undefined && live.p.codename === 'Tester',
      '…the puzzle ladder stays local there, and the rest of the profile is whole');
    ({ pg, ready } = await open('/migrated/'));
    const mig = await pg.evaluate(() => PJCC.getProfile());
    await pg.close();
    ok(ready === true && mig && mig.pjcc_rating === 1234 && mig.puzzle_rating === 950 && mig.puzzle_solved === 12 && mig.puzzle_clean === 9,
      '…and once the puzzle migration runs, all of it arrives  [' + JSON.stringify(mig && [mig.pjcc_rating, mig.puzzle_rating, mig.puzzle_solved, mig.puzzle_clean]) + ']');

    /* ── #42 ── */
    ({ pg, ready } = await open('/twice/'));
    const two = await pg.evaluate(() => ({ clients: window.__clients, same: window.PJCC === window.__first, heard: window.__heard,
      who: PJCC.getProfile() && PJCC.getProfile().codename }));
    await pg.close();
    ok(two.clients === 1 && two.same,
      '⛑ a page that loads the module twice keeps ONE client and the first PJCC  [' + two.clients + ' client(s), first kept: ' + two.same + ']');
    ok(ready === true && two.heard > 0 && two.who === 'Tester',
      '…and a listener the page set on it hears the sign-in  [' + two.heard + ' heard, ' + two.who + ']');

    ok(!away.length, 'nothing left the machine', away.slice(0, 3).join(' '));
    ok(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    srv.close();
  }
  console.log('\n  ' + pass + ' passed, ' + fail + ' failed');
  console.log('RESULT: ' + (fail ? 'FAIL' : 'PASS') + ' (' + (pass + fail) + ' checks)');
  process.exitCode = fail ? 1 : 0;
})().catch((x) => { console.error(x); process.exitCode = 1; });
