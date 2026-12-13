#!/usr/bin/env node
/* tests/bench.check.js — test:bench. THE BENCH LEAGUE ON THE SITE (his 12-12 picks #9 and #10).
   1 · the two pages carry what the league's folders say (`node tests/bench-league.js --site` writes both), and the puzzle is proved
   2 · the Puzzles page's bar in a browser: shut, open, an illegal square, the answer, a miss, the Short, no data, its height
   3 · the Park Tables lobby's table in a browser: the rows, the locks, the week's game, Replay, the Short, no data */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const H = require('./harness');
const B = require('./bench-league.js');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const pp = require(path.join(ROOT, 'node_modules/puppeteer-core'));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const ok = (c, msg, d) => { if (c) pass++; else fail++; console.log((c ? '  ✓ ' : '  ✗ ') + msg + (d !== undefined && d !== '' ? '   ' + d : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PZ = read('games/fork-in-the-road/index.html'), PT = read('games/park-tables/index.html');
const islandOf = (src, tags) => { const a = src.indexOf(tags[0]), b = a < 0 ? -1 : src.indexOf(tags[1], a + tags[0].length); return a < 0 || b < 0 ? undefined : src.slice(a + tags[0].length, b); };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return undefined; } };
const withIsland = (src, tags, data) => B.island(src, tags, data);
const P = parse(islandOf(PZ, B.ISLAND.puzzles)), L = parse(islandOf(PT, B.ISLAND.lobby));

// the bench as the Park Tables page holds it: key → name
const BOTS = (() => {
  const i = PT.indexOf('var BOTS = {'), block = PT.slice(i, PT.indexOf('\n  };', i)), out = {};
  for (const m of block.matchAll(/^\s{4}(\w+):\s*\{[^}]*?name:\s*'([^']+)'/gm)) out[m[1]] = m[2];
  return out;
})();
const pts = (n) => (n === 0.5 ? '½' : Math.floor(n) + (n % 1 ? '½' : ''));

function replay(uci) {
  let S = C.parseFEN(C.START_FEN);
  for (const u of String(uci).trim().split(/\s+/)) {
    const m = C.findMove(S, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), u[4] || null);
    if (!m) return null;
    S = C.makeMove(S, m);
  }
  return S;
}

/* ── the pages, rendered the way the build would ── */
// the Puzzles page: its one loop (64 squares), its Liquid comments and its one link; the room's frame is left empty
function puzzlesPage(src) {
  let s = src.replace(/^---[\s\S]*?\n---\s*\n/, '').replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '');
  s = s.replace(/\{%-?\s*for i in \(0\.\.63\)[\s\S]*?\{%-?\s*endfor\s*-?%\}/g, () => {
    let o = '';
    for (let i = 0; i < 64; i++) o += '<i class="wk-sq' + ((((i >> 3) + (i & 7)) & 1) ? ' d' : '') + '" data-cell="' + i + '"></i>';
    return o;
  });
  s = s.replace(/\{\{\s*'([^']+)'\s*\|\s*relative_url\s*\}\}/g, '$1').replace('src="/assets/games/pjcc_fork.html"', 'src="about:blank"');
  const left = s.match(/\{[{%][\s\S]{0,60}/);
  if (left) { console.error('  ✗ unhandled Liquid in the Puzzles page, so this would test the wrong file: ' + left[0]); process.exit(2); }
  // ⚠ the shell is game.html's as far as the bar can see: the room's 190px of furniture above it, and the frame's own rules
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/__site.css">' +
    '<style>body{margin:0}.page-content{padding-top:0}#top{height:190px}.game-frame-wrap{position:relative;width:100%;max-width:860px;margin:0 auto 1.8rem}' +
    '.game-frame-wrap iframe{display:block;width:100%;height:520px}.game-frame-wrap.is-plain{padding:0}.game-frame-wrap.is-plain iframe{border:1px solid rgba(30,35,44,0.14)}</style>' +
    '</head><body><main class="page-content"><div class="wrapper"><div id="top"></div>' + s + '</div></main></body></html>';
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const served = { pages: {}, videos: null, asked: 0 };
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (served.pages[u]) { r.writeHead(200, { 'Content-Type': u.endsWith('.css') ? MIME['.css'] : MIME['.html'] }); return r.end(served.pages[u]); }
  if (u === '/assets/data/videos.json') {
    served.asked++;
    if (served.videos) { r.writeHead(200, { 'Content-Type': MIME['.json'] }); return r.end(JSON.stringify(served.videos)); }
  }
  fs.readFile(path.join(ROOT, u), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(u)] || 'application/octet-stream' }); r.end(b); });
});
const SHORT = (n) => ({ videos: [{ id: 'kxgNg2R9L0U', kind: 'short', title: 'ChessWild Find the Move - 2026 World Chess Championships Game 13 #chess' },
  { id: 'Bl7wk' + String(n).padStart(2, '0') + 'abcd', kind: 'short', title: 'Bench League, Week ' + n + ': the game of the week · Someone vs Someone' }] });
const NONE = { videos: [{ id: 'kxgNg2R9L0U', kind: 'short', title: 'ChessWild Find the Move - 2026 World Chess Championships Game 13 #chess' }] };

(async () => {
  console.log('\n=== THE BENCH LEAGUE ON THE SITE ===\n');

  /* ── 1 · the data ── */
  console.log('— 1 · what the pages carry');
  ok(P !== undefined && L !== undefined, 'both pages carry their data, and it parses');
  const pageSq = (/var SQ64 = '([^']+)'/.exec(PZ) || [])[1];
  ok(pageSq === B.SQ64 && B.SQ64.length === 64 && new Set(B.SQ64).size === 64, '⚠ the Puzzles page reads square i as the generator writes it (SQ64, character for character)');
  const seats = B.seats(), open = new Set(seats.filter((s) => s.open).map((s) => s.key));
  if (L) {
    ok(L.table.length === seats.length && L.table.every((r) => r.key in BOTS), 'the season table has a row for each ladder seat, and each is a seat at the Park Tables',
      L.table.map((r) => r.key).filter((k) => !(k in BOTS)).join(' '));
    const games = L.table.reduce((s, r) => s + r.w + r.d + r.l, 0), wins = L.table.reduce((s, r) => s + r.w, 0), losses = L.table.reduce((s, r) => s + r.l, 0);
    ok(wins === losses && L.table.reduce((s, r) => s + r.pts, 0) === games / 2 && L.table.every((r) => r.pts === r.w + r.d / 2),
      '…and it adds up: as many wins as losses, a point a game, each row its own wins and half its draws');
    ok(L.table.every((r, i) => !i || L.table[i - 1].pts >= r.pts), '…highest first');
    const W = L.week;
    ok(!!W && open.has(W.white) && open.has(W.black), '⚠ the week\'s game is between two open seats (a locked seat stays off the site\'s videos)', W ? W.white + ' vs ' + W.black : 'no game');
    const end = W && replay(W.uci);
    const mated = end && C.isCheckmate(end);
    ok(!!end && (W.how !== 'checkmate' || (mated && W.result === (end.turn === 'w' ? '0-1' : '1-0'))) && Math.ceil(W.uci.trim().split(/\s+/).length / 2) === W.moves,
      '…and it replays through the referee to its result', W ? W.result + ' ' + W.how + ', move ' + W.moves : '');
  }
  if (P) {
    const S = C.parseFEN(P.fen), legal = C.legalMoves(S), ans = legal.filter((m) => m.from === P.from && m.to === P.to)[0];
    ok(!!ans && !ans.promo && !ans.castle && C.toSAN(S, ans) === P.san, 'the puzzle\'s answer is legal there, one piece from one square to another, and is the move it names', P.san);
    const pack = [];
    for (let i = 0; i + 1 < P.moves.length; i += 2) pack.push(B.SQ64.indexOf(P.moves[i]) + '>' + B.SQ64.indexOf(P.moves[i + 1]));
    const want = [...new Set(legal.map((m) => m.from + '>' + m.to))];
    ok(pack.length === want.length && want.every((k) => pack.includes(k)), '⚠ the page knows every legal move there and nothing else: a legal move is never refused, an illegal one never graded');
    if (P.mate) ok(!!ans && C.isCheckmate(C.makeMove(S, ans)) && legal.filter((m) => C.isCheckmate(C.makeMove(S, m))).length === 1, '…a mate, and the only one');
    ok(P.after.startsWith(P.who + ' played ' + P.san) && open.has(P.key) && BOTS[P.key] === P.who, '…the line after it names the move, and its Play link seats an open seat by its own name', P.key);
  }
  if (!fs.existsSync(B.LEAGUE)) console.log('  – not compared to the league\'s folders: there are none on this machine (' + B.LEAGUE + ')');
  else {
    const want = await B.siteData();
    const lobbyOk = !!want && JSON.stringify(want.lobby) === JSON.stringify(L), puzzleOk = !!want && JSON.stringify(want.puzzle) === JSON.stringify(P);
    ok(lobbyOk, '⭐ the lobby carries the season through the newest week in the folder', want ? 'Season ' + want.lobby.season + ', through Week ' + want.last : 'no week');
    ok(puzzleOk, '⭐ the Puzzles page carries the newest week\'s question, proved again', want && want.puzzle ? 'Week ' + want.puzzle.week + ': ' + want.puzzle.san : 'no question');
    if (!lobbyOk || !puzzleOk) console.log('    → node tests/bench-league.js --site, then commit both pages');
  }

  /* ── 2 · the Puzzles page ── */
  await new Promise((r) => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port;
  served.pages['/__site.css'] = H.siteCss();
  const br = await pp.launch({ executablePath: H.findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const errs = [];
  const open1 = async (url, w, h) => {
    const pg = await br.newPage();
    pg.on('pageerror', (e) => errs.push(url + ': ' + String(e).slice(0, 200)));
    await pg.setViewport({ width: w || 1280, height: h || 800 });
    await pg.goto(base + url, { waitUntil: 'networkidle2' });
    return pg;
  };
  if (P) {
    console.log('— 2 · the Puzzles page');
    served.pages['/puzzles/'] = puzzlesPage(PZ);
    served.videos = NONE; served.asked = 0;
    let pg = await open1('/puzzles/');
    const shut = await pg.evaluate(() => ({ shown: !document.getElementById('wk').hidden && !!document.getElementById('wk').offsetParent,
      n: document.getElementById('wk-n').textContent, ask: document.getElementById('wk-ask').textContent,
      panel: document.getElementById('wk-panel').hidden, exp: document.getElementById('wk-bar').getAttribute('aria-expanded') }));
    ok(shut.shown && shut.n === String(P.week) && shut.ask === 'Find ' + P.who + '\'s move' && shut.panel && shut.exp === 'false',
      'the bar stands above the room, shut, and asks the week\'s question', '"Bench League · Week ' + shut.n + '" "' + shut.ask + '"');
    ok(served.asked === 0, '…and asks his channel\'s list for nothing until it is opened');
    await pg.click('#wk-bar');
    await sleep(300);
    const turn = P.fen.split(' ')[1], board = P.fen.split(' ')[0];
    const look = await pg.evaluate((turn) => {
      const b = document.getElementById('wk-board').getBoundingClientRect(), k = document.querySelector('.wk-p[data-pc="' + (turn === 'w' ? 'K' : 'k') + '"]');
      return { open: !document.getElementById('wk-panel').hidden, exp: document.getElementById('wk-bar').getAttribute('aria-expanded'), sqs: document.querySelectorAll('.wk-sq').length,
        men: document.querySelectorAll('.wk-p').length, first: +document.querySelector('.wk-sq').getAttribute('data-sq'), last: +[...document.querySelectorAll('.wk-sq')].pop().getAttribute('data-sq'),
        kingLow: k ? (k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2) > b.top + b.height / 2 : null,
        mine: [...document.querySelectorAll('.wk-p[data-mine]')].every((m) => (m.dataset.pc === m.dataset.pc.toUpperCase()) === (turn === 'w')) };
    }, turn);
    ok(look.open && look.exp === 'true' && look.sqs === 64 && look.men === board.replace(/[^a-zA-Z]/g, '').length, 'opened, it is the position: 64 squares and every man on it', look.men + ' men');
    ok(look.first === (turn === 'b' ? 63 : 0) && look.last === (turn === 'b' ? 0 : 63) && look.kingLow === true && look.mine,
      '⚠ seen from the mover\'s chair: ' + (turn === 'b' ? 'Black' : 'White') + '\'s king in the bottom half, and only the mover\'s men pick up', 'top-left square ' + look.first);
    await sleep(700);
    ok(served.asked === 1, '…and opening it asks his channel\'s list once');
    // an illegal square is not an answer (one with none of the mover's men on it: a tap there picks that man up instead)
    const legal = {}, men = {};
    for (let i = 0; i + 1 < P.moves.length; i += 2) (legal[B.SQ64.indexOf(P.moves[i])] = legal[B.SQ64.indexOf(P.moves[i])] || []).push(B.SQ64.indexOf(P.moves[i + 1]));
    board.split('/').forEach((row, r) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else men[r * 8 + f++] = ch; } });
    const mover = (ch) => !!ch && (ch === ch.toUpperCase()) === (turn === 'w');
    const bad = [...Array(64).keys()].filter((s) => s !== P.from && !legal[P.from].includes(s) && !mover(men[s]))[0];
    const sayBefore = await pg.evaluate(() => document.getElementById('wk-say').textContent);
    await pg.click('.wk-p[data-sq="' + P.from + '"]');
    const lifted = await pg.evaluate(() => ({ sel: document.querySelectorAll('.wk-sq.sel').length, can: document.querySelectorAll('.wk-sq.can').length }));
    await pg.click('.wk-sq[data-sq="' + bad + '"]');
    const after0 = await pg.evaluate(() => ({ say: document.getElementById('wk-say').textContent, sel: document.querySelectorAll('.wk-sq.sel').length,
      marks: document.querySelectorAll('.wk-sq.bad, .wk-sq.good').length, links: !document.getElementById('wk-links').hidden }));
    ok(lifted.sel === 1 && lifted.can === legal[P.from].length, 'a man picked up shows every square it may go to', lifted.can + ' squares');
    ok(after0.say === sayBefore && after0.sel === 0 && after0.marks === 0 && !after0.links, '⚠ an illegal square is not an answer: the man goes back down and nothing is graded', 'square ' + bad);
    // the answer
    await pg.click('.wk-p[data-sq="' + P.from + '"]');
    await pg.click('.wk-sq[data-sq="' + P.to + '"]');
    await sleep(300);
    const won = await pg.evaluate((P) => ({ say: document.getElementById('wk-say').textContent, good: !!document.querySelector('.wk-sq.good[data-sq="' + P.to + '"]'),
      links: !document.getElementById('wk-links').hidden, play: document.getElementById('wk-play').getAttribute('href'), playT: document.getElementById('wk-play').textContent,
      short: document.getElementById('wk-short').hidden, mated: [...document.querySelectorAll('.wk-p.mated')].map((e) => e.dataset.pc).join('') }), P);
    ok(won.say === 'Yes! ' + P.after && won.good && won.links, 'the answer: "Yes!", the line after it, and the doors', won.say);
    ok(won.play === '/games/park-tables/?table=' + P.key && won.playT === 'Play ' + P.who, '…one of them seats you across from ' + P.who, won.play);
    ok(won.short, '…and no Short until his channel has one');
    if (P.mate) ok(won.mated === (turn === 'b' ? 'K' : 'k'), '…and the mated king says so, and only he does', won.mated);
    const locked = await pg.evaluate((P) => { document.querySelector('.wk-p[data-sq="' + P.to + '"]').click(); return document.querySelectorAll('.wk-sq.sel').length; }, P);
    ok(locked === 0, '…and one try is all: the board stops listening');
    await pg.close();
    // a miss, with his channel's list naming the week's Short
    served.videos = SHORT(P.week);
    pg = await open1('/puzzles/', 390, 844);
    await pg.click('#wk-bar');
    const other = Object.keys(legal).map(Number).flatMap((f) => legal[f].map((t) => [f, t])).filter(([f, t]) => !(f === P.from && t === P.to))
      .sort((a, b) => (a[1] === P.to) - (b[1] === P.to))[0];
    await pg.click('.wk-p[data-sq="' + other[0] + '"]');
    await pg.click('.wk-sq[data-sq="' + other[1] + '"]');
    await sleep(500);
    const missed = await pg.evaluate((P, o) => ({ say: document.getElementById('wk-say').textContent, bad: !!document.querySelector('.wk-sq.bad[data-sq="' + (o[1] === P.to ? o[0] : o[1]) + '"]'),
      good: !!document.querySelector('.wk-sq.good[data-sq="' + P.to + '"]'), there: [...document.querySelectorAll('.wk-p[data-sq="' + P.to + '"]')].map((e) => e.dataset.pc).join(''),
      short: !document.getElementById('wk-short').hidden, href: document.getElementById('wk-short').getAttribute('href') }), P, other);
    ok(missed.say === 'Not quite. ' + P.after && missed.bad && missed.good && missed.there === men[P.from],
      'a miss: "Not quite.", marked where it went wrong, and the game\'s move played so the answer is on the board', missed.say);
    ok(missed.short && missed.href === '/watch/#watch-' + SHORT(P.week).videos[1].id, '…and once his channel names the week\'s Short, the bar links it', missed.href);
    await pg.close();
    // no data, no bar; and the bar's height is the number the room's frame subtracts
    served.pages['/puzzles-none/'] = puzzlesPage(withIsland(PZ, B.ISLAND.puzzles, null));
    pg = await open1('/puzzles-none/');
    const none = await pg.evaluate(() => ({ hidden: document.getElementById('wk').hidden, max: getComputedStyle(document.querySelector('.fork-frame')).maxWidth }));
    ok(none.hidden && Math.abs(parseFloat(none.max) - (800 - 190) * 0.863) < 0.5, 'no puzzle, no bar, and the room keeps its own size', none.max);
    await pg.close();
    const K = +((/\.wk, \.wk:not\(\[hidden\]\) ~ \.fork-frame \{ max-width: min\(920px, calc\(\(100vh - (\d+)px\) \* 0\.863\)\); \}/.exec(PZ) || [])[1]) - 190;
    const sizes = [];
    for (const [w, h] of [[320, 568], [390, 844], [760, 620], [1280, 800], [1512, 860]]) {
      pg = await open1('/puzzles/', w, h);
      const m = await pg.evaluate(() => { const wk = document.getElementById('wk'), f = document.querySelector('.fork-frame').getBoundingClientRect();
        return { bar: wk.getBoundingClientRect().height + parseFloat(getComputedStyle(wk).marginBottom), bottom: f.bottom, ww: wk.getBoundingClientRect().width, fw: f.width }; });
      sizes.push(Object.assign({ w, vh: h }, m));
      await pg.close();
    }
    ok(K > 0 && sizes.every((s) => Math.ceil(s.bar) === K), '⚠ shut, the bar is the same height at every width, and it is the ' + K + 'px the room\'s frame gives it',
      sizes.map((s) => s.w + ': ' + s.bar.toFixed(1)).join(' · '));
    const wide = sizes.filter((s) => s.w >= 700);
    ok(wide.every((s) => s.bottom <= s.vh + 0.5 && Math.abs(s.ww - s.fw) < 0.5), '…so on a computer the room still ends inside the window, and the bar is the room\'s width',
      wide.map((s) => s.w + 'x' + s.vh + ': ' + s.bottom.toFixed(1)).join(' · '));
  } else console.log('  – no puzzle on the Puzzles page: section 2 did not run');

  /* ── 3 · the Park Tables lobby ── */
  if (L) {
    console.log('— 3 · the Park Tables lobby');
    served.pages['/games/park-tables/'] = H.jekyllPage(PT, '/__site.css', 'theme-hall');
    served.videos = SHORT(L.week ? L.week.n : L.through);
    let pg = await open1('/games/park-tables/', 1000, 1250);
    await sleep(700);
    const lg = await pg.evaluate(() => {
      const h = [...document.querySelectorAll('h2')].filter((x) => x.textContent.trim() === 'The Bench League')[0], t = document.querySelector('.pt-league');
      return { h: !!h, rows: t ? [...t.querySelectorAll('tbody tr')].map((r) => ({ name: r.querySelector('th').textContent.replace('🔒', '').trim(),
        lock: r.textContent.includes('🔒'), cells: [...r.querySelectorAll('td')].map((c) => c.textContent) })) : [],
        locked: [...document.querySelectorAll('[data-bot].pt-bot--locked')].map((e) => e.dataset.bot),
        wk: ((document.querySelector('.pt-lg-wk span') || {}).textContent || '').trim(),
        short: (() => { const a = document.querySelector('[data-league-short]'); return a && !a.hidden ? a.getAttribute('href') : null; })() };
    });
    ok(lg.h && lg.rows.length === L.table.length && lg.rows.every((r, i) => r.name.endsWith(BOTS[L.table[i].key] || L.table[i].name)),
      'under the bench, "The Bench League": a row for every seat, in the table\'s order, by the bench\'s own names', lg.rows.map((r) => r.name.replace(/^\W+/, '')).join(' · '));
    ok(lg.rows.every((r, i) => r.cells[0] === String(i + 1) && r.cells[1] === String(L.table[i].w) && r.cells[2] === String(L.table[i].d) && r.cells[3] === String(L.table[i].l) && r.cells[4] === pts(L.table[i].pts)),
      '…each with its place, its record and its points');
    const lockKeys = L.table.filter((r, i) => lg.rows[i] && lg.rows[i].lock).map((r) => r.key).sort().join(' ');
    ok(lockKeys === L.table.map((r) => r.key).filter((k) => lg.locked.includes(k)).sort().join(' '), '⚠ a seat this visitor has not opened wears the bench\'s lock in the table too', lockKeys || 'none locked');
    const W = L.week, wkWant = W ? 'Week ' + W.n + ': ' + (BOTS[W.white] || W.wname) + ' ' + ({ '1-0': '1–0', '0-1': '0–1' }[W.result] || '½–½') + ' ' + (BOTS[W.black] || W.bname) + ', ' +
      ({ checkmate: 'checkmate', resignation: 'resigned' }[W.how] || 'decided') + ' on move ' + W.moves : '';
    ok(lg.wk === wkWant, 'the week\'s game under it', lg.wk);
    await sleep(500);
    const short2 = await pg.evaluate(() => { const a = document.querySelector('[data-league-short]'); return a && !a.hidden ? a.getAttribute('href') : null; });
    ok(short2 === '/watch/#watch-' + served.videos.videos[1].id, '…with its Short, once his channel names it', String(short2));
    await pg.click('[data-league-replay]');
    await sleep(900);
    const rv = await pg.evaluate(() => { const o = document.querySelector('.pgr-ov .pgr-sub'); const t = o ? o.textContent : ''; const x = document.querySelector('.pgr-ov .pgr-x'); if (x) x.click(); return t; });
    ok(W && rv.startsWith((BOTS[W.white] || W.wname) + ' vs ' + (BOTS[W.black] || W.bname)), 'Replay opens the review board on that game', rv);
    await pg.close();
    served.videos = NONE;
    pg = await open1('/games/park-tables/', 1000, 1250);
    await sleep(1200);
    const noShort = await pg.evaluate(() => { const a = document.querySelector('[data-league-short]'); return !!a && a.hidden; });
    ok(noShort, '…and no Short link before there is one');
    await pg.close();
    served.pages['/games/park-tables/'] = H.jekyllPage(withIsland(PT, B.ISLAND.lobby, null), '/__site.css', 'theme-hall');
    pg = await open1('/games/park-tables/', 1000, 1250);
    await sleep(500);
    const gone = await pg.evaluate(() => ({ h: [...document.querySelectorAll('h2')].some((x) => x.textContent.trim() === 'The Bench League'), t: !!document.querySelector('.pt-league'),
      bench: document.querySelectorAll('[data-bot]').length }));
    ok(!gone.h && !gone.t && gone.bench > 0, 'no season, no table: the bench stands alone');
    await pg.close();
  } else console.log('  – no season on the Park Tables page: section 3 did not run');

  await br.close();
  server.close();
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  console.log('\n  ' + pass + ' passed, ' + fail + ' failed');
  console.log('RESULT: ' + (fail ? 'FAIL' : 'PASS') + ' (' + (pass + fail) + ' checks)');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('  ✗ the run threw: ' + (e && e.stack || e)); console.log('RESULT: FAIL'); process.exit(1); });
