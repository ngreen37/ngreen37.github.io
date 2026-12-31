/* profile.check.js — npm run test:profile (in npm test). The REAL pjcc-profile.js in a page, signed in, against a
   stand-in Supabase that fails a whole select naming a column the table lacks, as PostgREST does (400, 42703).
   Nothing leaves the machine: createClient is the stand-in's, and any request off 127.0.0.1 fails the run. (12-29)
     ⛑ #32 a player's own companion.look.glyph is never markup: the leaderboards, the player card and the follow rows put
           a STRANGER's avatar in innerHTML, and any account can write its own companion
     ⛑ #37 the Park Tables rating reaches the account on a database without the puzzle columns (the live one)
     ⛑ #42 a page that loads the file twice (seven do: their own tag, then the layout's) keeps one client, one PJCC
     ⛑ #1 signed in, a puzzle settles on the SERVER: a request, never a write of the rating; a lost one waits and retries
           in order under its own id; once none waits, the server's numbers are the page's; before the SQL, the old write
     ⛑ a browser's history reaches the account once; a lost import waits and loses nothing; a settle made while one is
           out survives it (12-30: either would have wiped the history, or the settle)
     ⛑ every shop door asks its server function (docs/shop-lock-setup.md) and takes the account from the answer; a refusal
           stands, and the old way runs only while the function is missing (12-31) */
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

// srv: the server's own puzzle numbers and how each function answers ('ok' | 'down' | 'missing' | 'refuse' | 'slow'); row: the profile's own
const standIn = (cols, glyph, srv, row) => `<script>
(function () {
  var COLS = ${JSON.stringify(cols)};
  var ROW = { id: 'u1', codename: 'Tester', companion: { look: { glyph: ${JSON.stringify(glyph)} } }, credits: 40, rank: 'Recruit',
    created_at: '2026-06-01T00:00:00Z', referred_by: null, pjcc_rating: 1234, rated_games: 7,
    puzzle_rating: 950, puzzle_solved: 12, puzzle_clean: 9,
    puzzle_day: new Date(Date.now() - 3600e3).toISOString(), puzzle_day_count: 50 };   // 50 solved elsewhere, an hour ago
  Object.assign(ROW, ${JSON.stringify(row || {})});
  window.__clients = 0; window.__asked = []; window.__rpc = []; window.__updates = [];
  window.__srv = ${JSON.stringify(srv || null)};
  var ANSWER = {
    down: { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } },
    missing: { data: null, error: { code: 'PGRST202', message: 'Could not find the function in the schema cache' } },
    refuse: { data: null, error: { code: 'P0001', message: 'refused' } }
  };
  // the shop as the server answers: what it charged and what you now own, never the page's own sums
  var SHOP = {
    buy_item: function (a, c) { c.owned = (c.owned || []).concat([a.p_key]); c.avatar = a.p_key; return { credits: 7, companion: c }; },
    sell_item: function (a, c) { c.owned = (c.owned || []).filter(function (k) { return k !== a.p_key; }); return { paid: 3, credits: 9, companion: c }; },
    claim_earned: function (a, c) { c.owned = (c.owned || []).concat([a.p_key]); return { credits: ROW.credits, companion: c }; },
    town_exchange: function (a) { return 1000 + a.p_dir; },
    add_credits: function (a) { return 2000 + a.amount; },
    gambit_state: function () { return { ledger: [], lost: 0, total: 0, karma: 0, left: 3, reopens: null, last: 0, now: Date.now(), can_import: false }; }
  };
  function serve(fn, a) {
    if (SHOP[fn]) {
      var out = SHOP[fn](a, JSON.parse(JSON.stringify(ROW.companion)));
      if (out && out.companion) { ROW.companion = out.companion; ROW.credits = out.credits; }
      return out;
    }
    var s = window.__srv, n = { rating: s.rating, solved: s.solved, clean: s.clean };
    if (fn === 'settle_puzzle') {
      if (s.seen.indexOf(a.p_id) >= 0) return Object.assign(n, { counted: false });
      s.seen.push(a.p_id); s.solved++; s.clean += a.p_score >= 1 ? 1 : 0; s.rating = 777 + s.solved;   // not the page's math: adopted, not recomputed
      return { rating: s.rating, solved: s.solved, clean: s.clean, counted: true };
    }
    if (s.imported) return Object.assign(n, { imported: false });
    s.imported = true;
    s.rating = Math.max(s.rating, Math.min(1640, a.p_rating)); s.solved = Math.max(s.solved, a.p_solved);
    s.clean = Math.max(s.clean, Math.min(s.solved, a.p_clean));
    return { imported: true, rating: s.rating, solved: s.solved, clean: s.clean };
  }
  function rpc(fn, a) {
    window.__rpc.push([fn, JSON.parse(JSON.stringify(a || {}))]);
    var mode = window.__srv && window.__srv.mode[fn];
    if (!mode) return Promise.resolve({ data: null, error: null });
    if (ANSWER[mode]) return Promise.resolve(ANSWER[mode]);
    var out = { data: serve(fn, a), error: null };
    return mode === 'slow' ? new Promise(function (r) { setTimeout(function () { r(out); }, 1500); }) : Promise.resolve(out);
  }
  function answer(q) {
    if (q.upd && q.upd.companion) { Object.assign(ROW, q.upd); return { data: JSON.parse(JSON.stringify(ROW)), error: null }; }   // the old way's write, read back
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
      return function (a) {
        if (k === 'select') q.cols = a; if (k === 'maybeSingle' || k === 'single') q.single = true;
        if (k === 'update') { window.__updates.push(a); q.upd = a; }
        return b;
      };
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
      rpc: rpc,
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
// the server starts where the profile row does: 950 · 12 played · 9 clean
const SRV = (mode) => ({ rating: 950, solved: 12, clean: 9, imported: false, seen: [], mode: mode });
PAGES['/queue/'] = page(standIn(MIGRATED, '🧑🏽', SRV({})) + PAIR);
PAGES['/day/'] = page(standIn(MIGRATED.concat(['puzzle_day', 'puzzle_day_count']), '🧑🏽', SRV({})) + PAIR);
PAGES['/import/'] = page(standIn(MIGRATED, '🧑🏽', SRV({ import_puzzle_progress: 'ok', settle_puzzle: 'ok' })) + PAIR);
PAGES['/import-lost/'] = page(standIn(MIGRATED, '🧑🏽', SRV({ import_puzzle_progress: 'down', settle_puzzle: 'ok' })) + PAIR);
PAGES['/import-race/'] = page(standIn(MIGRATED, '🧑🏽', SRV({ import_puzzle_progress: 'slow', settle_puzzle: 'ok' })) + PAIR);
// docs/shop-lock-setup.md: 500 credits and the Fox, against the shop's functions run, and not yet run
const SHOPPER = { credits: 500, companion: { look: { glyph: '🧑🏽' }, owned: ['sp-fox'] } };
const SHOP_FNS = ['buy_item', 'sell_item', 'claim_earned', 'town_exchange', 'gambit_state'];
const modes = (m, more) => Object.assign(Object.fromEntries(SHOP_FNS.map((f) => [f, m])), more || {});
PAGES['/shop/'] = page(standIn(MIGRATED, '🧑🏽', SRV(modes('ok')), SHOPPER) + PAIR);
PAGES['/shop-old/'] = page(standIn(MIGRATED, '🧑🏽', SRV(modes('missing', { add_credits: 'ok' })), SHOPPER) + PAIR);
// a browser that solved signed out, ahead of the account, with one settle still waiting from before
const AHEAD = {
  'pjcc.puzzle.rating.v1': JSON.stringify({ rating: 1300, solved: 40, clean: 30, cleanSeeded: true }),
  'pjcc.puzzle.pending.v1': JSON.stringify({ uid: 'u1', items: [{ id: 'old1', p: 1200, s: 1 }] })
};

(async () => {
  const srv = http.createServer((req, rsp) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    if (PAGES[p]) { rsp.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); rsp.end(PAGES[p]); return; }
    const room = p === '/assets/games/pjcc_fork.html';
    if (!room && !/^\/assets\/js\/[\w.-]+\.js$/.test(p)) { rsp.writeHead(404); rsp.end(); return; }
    fs.readFile(path.join(ROOT, p), (err, buf) => {
      if (err) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': room ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8' });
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
  // its own browser context, so no page before it leaves anything in localStorage; `store` is there before any script runs
  async function openFresh(url, store) {
    const ctx = await browser.createBrowserContext();
    const pg = await ctx.newPage();
    pg.on('pageerror', (x) => errs.push(url + ' ' + x.message));
    await pg.setRequestInterception(true);
    pg.on('request', (r) => { if (r.url().indexOf(base) === 0) r.continue(); else { away.push(r.url()); r.abort(); } });
    if (store) await pg.evaluateOnNewDocument((s) => { for (const k of Object.keys(s)) localStorage.setItem(k, s[k]); }, store);
    await pg.goto(base + url, { waitUntil: 'load' });
    const ready = await pg.evaluate(() => Promise.race([
      window.PJCC.ready.then((v) => v), new Promise((r) => setTimeout(() => r('timeout'), 8000))]));
    await new Promise((r) => setTimeout(r, 150));
    return { pg, ready, ctx };
  }
  const state = (pg) => pg.evaluate(() => {
    const pz = PJCC.puzzleRating();
    return { q: ((JSON.parse(localStorage.getItem('pjcc.puzzle.pending.v1')) || {}).items || []).map((x) => x.id),
      imp: JSON.parse(localStorage.getItem('pjcc.puzzle.import.v1') || 'null'), pz: [pz.rating, pz.solved, pz.clean],
      rpc: window.__rpc.map((c) => c[0] + (c[0] === 'settle_puzzle' ? ':' + c[1].p_id + '@' + c[1].p_puzzle + '/' + c[1].p_score
        : ':' + [c[1].p_rating, c[1].p_solved, c[1].p_clean])),
      wrote: window.__updates.filter((u) => 'puzzle_rating' in u || 'puzzle_solved' in u || 'puzzle_clean' in u),
      prof: [PJCC.getProfile().puzzle_rating, PJCC.getProfile().puzzle_solved, PJCC.getProfile().puzzle_clean] };
  });
  const act = (pg, fn) => pg.evaluate(fn).then(() => new Promise((r) => setTimeout(r, 300)));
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

    /* ── #1: the puzzle rating is the server's ── */
    console.log('\n── THE PUZZLE RATING, SIGNED IN ──────────────────────────\n');
    let ctx, s;
    ({ pg, ready, ctx } = await openFresh('/queue/', { 'pjcc.puzzle.import.v1': '{"u1":1}' }));
    s = await state(pg);
    ok(ready === true && s.rpc.length === 0, 'a browser with nothing new asks the server nothing  [' + s.rpc.join(' ') + ']');
    await act(pg, () => { window.__srv.mode.settle_puzzle = 'down'; PJCC.settlePuzzle(1000, 1); });
    s = await state(pg);
    const first = s.q[0];
    ok(s.rpc.length === 1 && s.rpc[0] === 'settle_puzzle:' + first + '@1000/1' && !s.wrote.length,
      '⛑ a solve is a request to settle_puzzle, never a write of the rating  [' + s.rpc.join(' ') + ']',
      s.wrote.length ? 'wrote ' + JSON.stringify(s.wrote) : undefined);
    ok(s.q.length === 1, '…and one the server never answered waits  [' + s.q.length + ' waiting]');
    await act(pg, () => { window.__srv.mode.settle_puzzle = 'ok'; PJCC.settlePuzzle(1000, 0); });
    s = await state(pg);
    ok(s.rpc.length === 3 && s.rpc[1] === 'settle_puzzle:' + first + '@1000/1' && /^settle_puzzle:\w+@1000\/0$/.test(s.rpc[2]) && s.rpc[2] !== s.rpc[1],
      '⛑ the next solve sends the waiting one first, under the SAME id, then its own  [' + s.rpc.slice(1).join(' ') + ']');
    ok(!s.q.length && s.pz.join() === '791,14,10' && s.prof.join() === '791,14,10',
      '…and with none waiting, the server\'s numbers are the page\'s, even lower than its own  [' + s.pz.join(' · ') + ']');
    await act(pg, () => { window.__srv.mode.settle_puzzle = 'missing'; PJCC.settlePuzzle(1200, 1); });
    s = await state(pg);
    ok(s.wrote.length === 2 && s.wrote[0].puzzle_rating === s.pz[0] && s.wrote[0].puzzle_solved === 15 && s.wrote[1].puzzle_clean === s.pz[2] && !s.q.length,
      'before the SQL runs (no settle_puzzle), the page writes the account as it always did  [' + JSON.stringify(s.wrote) + ']');
    await ctx.close();

    ({ pg, ready, ctx } = await openFresh('/import/', AHEAD));
    s = await state(pg);
    ok(s.rpc.join() === 'import_puzzle_progress:1300,40,30' && !s.q.length && s.imp && s.imp.u1 === 1 && s.pz.join() === '1300,40,30',
      'a browser ahead of the account sends its history once, and the settle it carried is not sent again  [' + s.rpc.join(' ') + ']');
    await ctx.close();

    ({ pg, ready, ctx } = await openFresh('/import-lost/', AHEAD));
    s = await state(pg);
    ok(s.rpc.join() === 'import_puzzle_progress:1300,40,30' && s.q.join() === 'old1' && !s.imp && s.pz.join() === '1300,40,30',
      '⛑ an import that never lands loses nothing: the history and the waiting settle stay  [' + s.pz.join(' · ') + ', waiting ' + s.q.join() + ']');
    await act(pg, () => { window.__srv.mode.import_puzzle_progress = 'ok'; PJCC.settlePuzzle(1000, 1); });
    s = await state(pg);
    ok(s.rpc.length === 2 && s.rpc[1] === 'import_puzzle_progress:1304,41,31' && !s.q.length && s.pz.join() === '1304,41,31',
      '…and the next solve sends it again, carrying itself  [' + s.rpc.join(' ') + ']');
    await ctx.close();

    ({ pg, ready, ctx } = await openFresh('/import-race/', AHEAD));
    await pg.evaluate(() => PJCC.settlePuzzle(1000, 1));   // the import is still out: it answers 1.5 s after sign-in
    const raced = await pg.evaluate(() => JSON.parse(localStorage.getItem('pjcc.puzzle.pending.v1')).items.map((x) => x.id)[1]);
    await new Promise((r) => setTimeout(r, 2000));
    s = await state(pg);
    ok(s.rpc.length === 2 && s.rpc[1] === 'settle_puzzle:' + raced + '@1000/1' && !s.q.length && s.pz.join() === '818,41,31',
      '⛑ a solve made while the import is out survives it  [' + s.rpc.join(' ') + ']');
    await ctx.close();

    console.log('\n── 50 A DAY, AND THE ROOM\'S HARDEST COUNTS IN FULL ──────\n');
    const settleOn = async (url) => {
      const o = await openFresh(url, { 'pjcc.puzzle.import.v1': '{"u1":1}' });
      const m = await o.pg.evaluate(() => PJCC.settlePuzzle(1000, 1));
      await o.ctx.close();
      return Object.assign(m, { ready: o.ready });
    };
    const elsewhere = await settleOn('/day/'), fresh = await settleOn('/migrated/');
    ok(elsewhere.ready === true && elsewhere.rated === false && elsewhere.delta === 0
      && Math.abs(elsewhere.reopens - (Date.now() + 23 * 3600e3)) < 6e4,
      '⛑ signed in, the account\'s day is the page\'s: after 50 solved elsewhere, this one moves nothing  [' + elsewhere.delta + ']');
    ok(fresh.ready === true && fresh.rated === true && fresh.delta !== 0,
      '…while an account with no day behind it moves  [' + (fresh.delta > 0 ? '+' : '') + fresh.delta + ']');
    const room = await browser.newPage();
    await room.setRequestInterception(true);
    room.on('request', (r) => (r.url().indexOf(base) === 0 ? r.continue() : r.abort()));   // its fonts and the server: not this check's
    await room.evaluateOnNewDocument(() => { try { sessionStorage.setItem('pjcc.puri', '1'); } catch (e) {} });
    await room.goto(base + '/assets/games/pjcc_fork.html', { waitUntil: 'load' });
    const made = await room.evaluate(() => {
      let s = 20261231;
      const rnd = () => {   // mulberry32
        s = (s + 0x6D2B79F5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const real = Date.now;
      Date.now = () => 0;   // the crowd eases on a wall clock: stopped, every board is as full as the room makes it
      try {
        let top = 0;
        for (const cat of ['discovered', 'fork']) {
          for (let i = 0; i < 20; i++) { const p = genPuzzle(10, rnd, [], cat); if (p) top = Math.max(top, p.rating); }
        }
        return top;
      } finally { Date.now = real; }
    });
    await room.close();
    const cap = +(/PZ_HARDEST = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8')) || [])[1];
    ok(made > 0 && made <= cap && made > cap - 60,
      'the hardest puzzle the room makes counts in full, and the cap sits on it  [' + made + ' made · ' + cap + ' counted]');

    console.log('\n── THE SHOP, SIGNED IN ───────────────────────────────────\n');
    const shop = (p) => p.evaluate(() => ({ rpc: window.__rpc.map((c) => c[0] + ' ' + JSON.stringify(c[1])),
      writes: window.__updates.filter((u) => 'companion' in u).length,
      credits: PJCC.getProfile().credits, owned: ((PJCC.getProfile().companion || {}).owned || []).join() }));
    const wipe = (p) => p.evaluate(() => { window.__rpc.length = 0; window.__updates.length = 0; });
    // ⚠ caught in the page: a refusal is a plain { code, message }, which puppeteer would hand back as 'Object'
    const said = (p, fn) => p.evaluate('(' + fn + ')().then(function (v) { return v; }, function (e) { return \'refused: \' + (e && e.message); })');
    const trade = (p) => p.evaluate(async () => {
      const st = PJCC.townExchange(1);
      await new Promise((r) => setTimeout(r, 200));
      return [st, PJCC.townExchangeResult(), PJCC.getProfile().credits].join();
    });
    ({ pg, ready, ctx } = await openFresh('/shop/'));
    const bought = await said(pg, () => PJCC.buyAvatar('pc-knight').then(() => 'ok'));
    s = await shop(pg);
    ok(ready === true && bought === 'ok' && s.rpc.join() === 'buy_item {"p_kind":"avatar","p_key":"pc-knight"}' && !s.writes &&
      s.credits === 7 && s.owned === 'sp-fox,pc-knight',
      '⛑ a purchase is a request to buy_item: nothing spent or written here, and the account is its answer  [' + s.rpc.join(' · ') + ']');
    await wipe(pg);
    const sold = await said(pg, () => PJCC.sellCollectable('avatar', 'sp-fox').then((r) => r.paid));
    s = await shop(pg);
    ok(sold === 3 && s.rpc.join() === 'sell_item {"p_kind":"avatar","p_key":"sp-fox"}' && !s.writes && s.credits === 9 && s.owned === 'pc-knight',
      '⛑ a sale is the server\'s: what it paid, and the piece gone, nothing burned or paid here  [paid ' + sold + ']');
    await wipe(pg);
    const claimed = await said(pg, () => PJCC.claimEarned('avatar', 'ea-laurel', [{ game: 'the-gauntlet', best_score: 10, plays: 3 }]).then((e) => e.key));
    s = await shop(pg);
    ok(claimed === 'ea-laurel' && s.rpc.join() === 'claim_earned {"p_kind":"avatar","p_key":"ea-laurel"}' && !s.writes && s.owned === 'pc-knight,ea-laurel',
      '⛑ a claim is a request to claim_earned, never a write of the list  [' + s.rpc.join(' · ') + ']');
    await wipe(pg);
    const town = await trade(pg);
    s = await shop(pg);
    ok(town === 'started,ok,1001' && s.rpc.join() === 'town_exchange {"p_dir":1}',
      'a town trade is town_exchange\'s, and the credits are its answer  [' + town + ']');
    const left = await said(pg, () => PJCC.gambitState().then((x) => x && x.left));
    ok(left === 3, 'the altar\'s state is gambit_state\'s  [' + left + ' left]');
    await wipe(pg);
    const no = await said(pg, () => { window.__srv.mode.buy_item = 'refuse'; return PJCC.buyAvatar('pc-bishop').then(() => 'bought'); });
    s = await shop(pg);
    ok(no === 'refused: refused' && s.rpc.join() === 'buy_item {"p_kind":"avatar","p_key":"pc-bishop"}' && !s.writes,
      '⛑ a refusal is the server\'s word: the old way is not tried behind it  [' + no + ']');
    await ctx.close();

    ({ pg, ready, ctx } = await openFresh('/shop-old/'));
    const oldBuy = await said(pg, () => PJCC.buyAvatar('pc-knight').then(() => 'ok'));
    s = await shop(pg);
    ok(ready === true && oldBuy === 'ok' && s.rpc.join() === 'buy_item {"p_kind":"avatar","p_key":"pc-knight"},add_credits {"amount":-60}' &&
      s.writes === 1 && s.owned === 'sp-fox,pc-knight',
      'before the shop\'s SQL runs, a purchase goes the old way: spent, then listed  [' + s.rpc.join(' · ') + ']');
    await wipe(pg);
    const oldSold = await said(pg, () => PJCC.sellCollectable('avatar', 'sp-fox').then((r) => r.paid));
    s = await shop(pg);
    ok(oldSold === 52 && s.rpc.join() === 'sell_item {"p_kind":"avatar","p_key":"sp-fox"},add_credits {"amount":52}' && s.writes === 1 &&
      s.owned === 'pc-knight',
      '…a sale too: burned, then paid  [' + s.rpc.join(' · ') + ']');
    await wipe(pg);
    const oldTown = await trade(pg);
    s = await shop(pg);
    ok(/^started,ok,/.test(oldTown) && s.rpc.join() === 'town_exchange {"p_dir":1},add_credits {"amount":1}',
      '…and a town trade  [' + s.rpc.join(' · ') + ']');
    const oldState = await said(pg, () => PJCC.gambitState());
    ok(oldState === null, '…and the altar is told to keep its old way  [' + oldState + ']');
    await ctx.close();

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
