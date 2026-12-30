/* wc.check.js — chesswild.com/wc/, the World Championship (his 11-26 growth picks #1 #3 #5).   run: npm run test:wc
   · no puzzle anywhere (his 12-09: "an overwhelming wall"): not in the data, the page, the profile or the videos
   · the page in Chrome: the predictions panel ABSENT until the SQL runs and whole when it has (a stand-in account), every
     pick a button, no codename unescaped, nothing sliding sideways on a phone, and clean on the real pjcc-profile.js
   · the front door's tournament card: first in the grid, and gone the day after its `data-until`
   · game day: the sign-off says the URL, the clip machine settles results and writes the YouTube text */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const ROOT = path.join(__dirname, '..');
const S = require('./wc-site.js');
const H = require('./harness.js');

let PASS = 0, FAIL = 0;
function ok(c, msg, why) { if (c) { PASS++; console.log('  ✓ ' + msg); } else { FAIL++; console.log('  ✗ ' + msg + (why ? '   ' + why : '')); } }
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

console.log('\n=== /wc/ — the World Championship ===');

/* ── 1. the data file, and no puzzle anywhere (his 12-09: "the WCC puzzles create an overwhelming wall ... let's just get rid of them") ── */
const data = JSON.parse(read('assets/data/wc2026.json'));
ok(data.games.length === 14 && data.games.every((g) => g.starts)
  && /if \(!games\.some\(\(x\) => x\.game === g\.game\)\) games\.push\(g\);/.test(read('tests/wc-site.js')),
  'the match is 14 games, each with its start, and a game the broadcast drops stays as it was (Game 14, dropped once the match was won)');
ok(data.games.filter((g) => g.result).every((g) => g.result === 'draw' || g.result === g.white || g.result === g.black)
  && (data.players || []).length === 2,
  'every result is a draw or one of the two players, as predict_settle will take it');
{
  const WC = ['assets/data/wc2026.json', 'wc.md', 'assets/js/pjcc-wc.js', '_sass/_pjcc-32-wc.scss', 'tests/wc-site.js', 'tests/gen-broadcast.js',
    'private/docs/godot/tournament_board/booth.gd', 'private/docs/godot/tournament_board/tilt_paint.gd'];
  const left = WC.filter((f) => /puzzle/i.test(read(f)))
    .concat(/WCPZ|wcPuzzles|bankWc|wc-eye|championship-eye|Championship Eye/.test(read('assets/js/pjcc-profile.js')) ? ['assets/js/pjcc-profile.js'] : [])
    .concat(fs.existsSync(path.join(__dirname, 'wc-puzzle.js')) ? ['tests/wc-puzzle.js'] : []);
  ok(left.length === 0, '⭐ no puzzle on /wc/ or in its videos: not in the match data, the page, its script or style, the YouTube text or the sign-off, '
    + 'and no Championship Eye or puzzle sync in the profile' + (left.length ? '  -> ' + left.join(', ') : ''));
}

/* ── 1b. a tournament card on the front door (his 11-27), pulled by the viewer's own date. None stands since the three
   columns (his 12-13) and the title screen (his 12-14); the next one carries `data-until`, with the one-line gate script
   after it. ─────────────────── */
{
  const markup = read('index.md').replace(/\r\n/g, '\n').replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '').split('<style>')[0];
  const lead = /<a class="[^"]*" href="\{\{ '([^']+)' \| relative_url \}\}" data-until="(\d{4})-(\d\d)-(\d\d)"[^>]*>/.exec(markup);
  const gate = /<script>(\(function \(\) \{ var d = new Date\(\)[^\n]*)<\/script>/.exec(markup);
  const cards = (markup.match(/data-until=/g) || []).length, wc = markup.indexOf("'/wc/' | relative_url") >= 0;
  const day = (n) => {
    const t = new Date(Date.UTC(+lead[2], lead[3] - 1, +lead[4] + n)), y = t.getUTCFullYear(), mo = t.getUTCMonth(), d = t.getUTCDate();
    let gone = false;
    class D { getFullYear() { return y; } getMonth() { return mo; } getDate() { return d; } }
    require('vm').runInNewContext(gate[1], { Date: D, Array, document: { querySelectorAll: (s) => !/\[data-until\]$/.test(s) ? []
      : [{ getAttribute: () => lead[2] + '-' + lead[3] + '-' + lead[4], remove: () => { gone = true; } }] } });
    return !gone;
  };
  ok(markup.indexOf('class="ts-menu"') > 0 && (cards === 0 ? !wc : cards === 1 && lead && gate && day(0) && !day(1) && day(-9) && !day(40)),
    '⭐ a tournament card on the front door is gone from the day after its last day, by the viewer\'s own date, no deploy needed (his 11-27)  ['
    + (lead ? lead[1] + ' until ' + lead[2] + '-' + lead[3] + '-' + lead[4] : cards ? 'NO DATE GATE' : wc ? '/wc/ HAS NO LAST DAY' : 'no tournament card') + ']');
}

(async () => {
  const pgn = fs.readFileSync(path.join(__dirname, 'fixtures', 'wc2024.pgn'), 'utf8');
  const G = require('./gen-godot-game.js');
  const W = require('./gen-broadcast.js');
  const game = G.convert(W.splitGames(pgn)[0]);      // a 2024 match game, for game day (§3)

  /* ── 2. the page in Chrome ───────────────────────────────────────────────────────────── */
  const md = read('wc.md'), js = read('assets/js/pjcc-wc.js');
  ok(/data-src="\{\{ '\/assets\/data\/wc2026\.json' \| relative_url \}\}"/.test(md) && /<div id="pjcc-profile-bar"><\/div>/.test(md)
     && md.indexOf("'/assets/js/pjcc-wc.js' | relative_url") > 0 && !/pjcc-chess\.js|pjcc-pieces\.js/.test(md)
     && /bar\.src = root\.getAttribute\('data-bar'\)/.test(js) && !/pjcc-profile\.js/.test(md),
    'the page loads its data and its own script, and no board\'s; the sign-in bar is loaded once PJCC exists, and pjcc-profile.js never twice');
  const css = H.siteCss();
  const MOCK = (signedIn) => '<script>(function(){var picks={},split=[{game:4,pick:"draw",n:7},{game:4,pick:"gukesh",n:3}];'
    + 'var q=function(v){return Promise.resolve({data:v,error:null});};'
    + 'var api={rpc:function(f){return f==="predict_split"?q(split):q([{codename:"<img src=x onerror=window.PWNED=1>",right_calls:2,called:3}]);},'
    + 'from:function(){return {select:function(){return {eq:function(){return q(Object.keys(picks).map(function(g){return {game:+g,pick:picks[g]};}));}};},'
    + 'upsert:function(r){window.UPSERT=r;picks[r.game]=r.pick;return q(null);}};}};'
    + 'window.PJCC={enabled:true,db:function(){return api;},ready:Promise.resolve(),onChange:function(){},'
    + 'currentUser:function(){return ' + (signedIn ? '{id:"u1"}' : 'null') + ';},getProfile:function(){return ' + (signedIn ? '{codename:"ngreen37"}' : 'null') + ';}};})();</script>';
  /* ⚠ onChange FIRES, as the real module's does on its first auth event: a stand-in that never fires it cannot see a
     page that probes again on every change (the break went uncaught until it did) */
  const ABSENT = '<script>window.PJCC={enabled:true,ready:Promise.resolve(),onChange:function(f){setTimeout(f,50);setTimeout(f,120);},currentUser:function(){return null;},getProfile:function(){return null;},'
    + 'db:function(){return {rpc:function(){window.PROBES=(window.PROBES||0)+1;return Promise.resolve({data:null,error:{message:"function predict_split does not exist"}});}};}};</script>';
  let mode = 'absent', dataOver = null;
  /* ⚠ THE PAGE RUNS ON A PINNED MATCH, never the live file: Games 1–3 as played, the rest ahead of the test's own clock.
     Read live, Game 4's result moves the next game and the score, and fails the push that carries it. */
  const FIX = JSON.parse(JSON.stringify(data));
  FIX.games = FIX.games.map((g) => g.game <= 3 ? g : { game: g.game, white: g.white, black: g.black, starts: new Date(Date.now() + (g.game - 3) * 864e5).toISOString() });
  const REAL = '<script src="/assets/js/pjcc-profile.js"></script>';
  const srv = http.createServer((req, rsp) => {
    const p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
    if (p === '/__site.css') { rsp.writeHead(200, { 'Content-Type': 'text/css' }); rsp.end(css); return; }
    if (p === '/assets/data/wc2026.json' && mode === 'nojson') { rsp.writeHead(404); rsp.end(); return; }
    if (p === '/assets/data/wc2026.json') { rsp.writeHead(200, { 'Content-Type': 'application/json' }); rsp.end(JSON.stringify(dataOver || FIX)); return; }
    if (p === '/wc/') {
      const html = H.jekyllPage(md, '/__site.css', 'theme-hall').replace('</body>', (mode === 'absent' ? ABSENT : mode === 'real' ? REAL : /^no/.test(mode) ? '' : MOCK(mode === 'in')) + '</body>');
      rsp.writeHead(200, { 'Content-Type': 'text/html' }); rsp.end(html); return;
    }
    if (p === '/assets/js/pjcc-profile-bar.js') { rsp.writeHead(200, { 'Content-Type': 'text/javascript' }); rsp.end(''); return; }
    fs.readFile(path.join(ROOT, p), (err, buf) => {
      if (err) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': { '.js': 'text/javascript', '.json': 'application/json' }[path.extname(p)] || 'application/octet-stream' });
      rsp.end(buf);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/wc/';
  const pp = require(path.join(ROOT, 'node_modules', 'puppeteer-core'));
  const browser = await pp.launch({ executablePath: H.findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const errs = [];
  const held = [], BOARD = "(function () { var b = document.getElementById('wc-leaders'); return b.hasAttribute('data-pending') ? 'held' : b.hidden ? 'gone' : 'shown'; })()";
  async function open(w) {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errs.push(e.message));
    await page.setViewport({ width: w, height: 900 });
    await page.goto(url, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.querySelectorAll('#wc-game-list li').length > 0, { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 200));
    return page;
  }
  try {
    let page = await open(390);
    const a = await page.evaluate(() => ({ hidden: document.getElementById('wc-predict').hidden, leaders: document.getElementById('wc-leaders').hidden,
      probes: window.PROBES, score: document.getElementById('wc-score').textContent, games: document.querySelectorAll('#wc-game-list li').length }));
    ok(a.hidden && a.leaders && a.probes === 1 && /1½ – 1½/.test(a.score) && a.games === 14,
      '⭐ until the SQL runs, the predictions panel is ABSENT, probed once; the score and every game are there anyway  ' + JSON.stringify(a));
    held.push('absent:' + await page.evaluate(BOARD));
    await page.close();
    mode = 'out';
    page = await open(390);
    const b = await page.evaluate(() => ({ shown: !document.getElementById('wc-predict').hidden, picks: Array.prototype.map.call(document.querySelectorAll('.wc-pick'), (x) => x.tagName + ':' + x.textContent),
      note: document.getElementById('wc-note').textContent, pwned: !!window.PWNED, names: document.getElementById('wc-board-list').textContent }));
    ok(b.shown && b.picks.join() === 'BUTTON:Gukesh wins,BUTTON:Draw,BUTTON:Sindarov wins' && /free account/.test(b.note) && !b.pwned && /<img/.test(b.names),
      '⭐ with the SQL in, three buttons — a player, a draw, the other — and signed out, the note sends you to the free account; a codename is shown as text, never run  ' + JSON.stringify({ note: b.note, pwned: b.pwned }));
    held.push('out:' + await page.evaluate(BOARD));
    await page.close();
    mode = 'in';
    page = await open(390);
    await page.click('.wc-pick[data-pick="draw"]');
    await page.waitForFunction(() => window.UPSERT, { timeout: 4000 });
    const c = await page.evaluate(() => ({ up: window.UPSERT, pressed: (document.querySelector('.wc-pick[aria-pressed="true"]') || {}).textContent,
      split: document.getElementById('wc-split').textContent }));
    ok(c.up.event === 'wc2026' && c.up.game === 4 && c.up.pick === 'draw' && c.up.user_id === 'u1' && c.pressed === 'Draw' && /picks so far/.test(c.split),
      '⭐ signed in, a pick saves as (you, wc2026, Game 4, draw), the button stays pressed and the crowd\'s split shows  ' + JSON.stringify({ pressed: c.pressed, split: c.split }));
    await page.close();
    const over = () => {
      const d = JSON.parse(JSON.stringify(FIX));
      d.games.forEach((g) => { if (g.game >= 4 && g.game <= 10) g.result = d.players[0].key; });
      return d;
    };
    mode = 'out';
    dataOver = over();
    page = await open(390);
    const early = await page.evaluate(() => ({ predict: document.getElementById('wc-predict').hidden, leaders: !document.getElementById('wc-leaders').hidden,
      rest: Array.prototype.filter.call(document.querySelectorAll('.wc-g'), (li) => !li.classList.contains('done')).map((li) => li.textContent) }));
    held.push('over:' + await page.evaluate(BOARD));
    await page.close();
    dataOver = null;
    ok(early.predict && early.leaders && early.rest.length === 4 && early.rest.every((t) => / not played$/.test(t)),
      '⭐ a match won early (7½) asks for no more picks, and the games it never needed say "not played"  ' + JSON.stringify(early));

    /* the REAL pjcc-profile.js, signed out: the page runs on the module itself, not only on a stand-in */
    mode = 'real';
    page = await open(390);
    const real = await page.evaluate(() => ({ pjcc: !!window.PJCC, score: document.getElementById('wc-score').textContent, games: document.querySelectorAll('#wc-game-list li').length }));
    held.push('real:' + await page.evaluate(BOARD));
    await page.close();
    ok(real.pjcc && /1½ – 1½/.test(real.score) && real.games === 14, 'with the real pjcc-profile.js the page draws the match  ' + JSON.stringify(real));
    for (const m of ['nopjcc', 'nojson']) {
      mode = m;
      page = await browser.newPage();
      page.on('pageerror', (e) => errs.push(e.message));
      await page.setViewport({ width: 390, height: 900 });
      await page.goto(url, { waitUntil: 'networkidle0' });
      await page.waitForFunction((m) => m === 'nojson' ? /not loading/.test(document.getElementById('wc-score').textContent)
        : document.querySelectorAll('#wc-game-list li').length > 0, { timeout: 8000 }, m);
      await new Promise((r) => setTimeout(r, 200));
      held.push(m + ':' + await page.evaluate(BOARD));
      await page.close();
    }
    ok(held.join() === 'absent:gone,out:shown,over:shown,real:gone,nopjcc:gone,nojson:gone',
      '⚠ the best predictors ship holding their place (12-29), and every way the page ends fills it or gives it back  [' + held.join(' ') + ']');
    mode = 'in';
    const slid = [];
    for (const w of [320, 390]) {
      page = await open(w);
      const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth);
      if (over > 0) slid.push(w + 'px +' + over);
      await page.close();
    }
    ok(slid.length === 0, 'nothing on /wc/ slides sideways on a phone, the predictions panel drawn  [' + (slid.join(' ') || '320 and 390') + ']');
    ok(errs.length === 0, 'no script error on the page', errs.join(' | '));
  } finally { await browser.close(); srv.close(); }

  /* ── 3. game day ─────────────────────────────────────────────────────────────────────── */
  const booth = fs.readFileSync(path.join(ROOT, 'private/docs/godot/tournament_board/booth.gd'), 'utf8').replace(/\r\n/g, '\n');
  const gb = read('tests/gen-broadcast.js').replace(/\r\n/g, '\n');
  ok(/const SIGN_OFF := \["Predict Game %d at chesswild\.com\/wc\."\]\n/.test(booth)
     && /if int\(mt\.get\("next", 0\)\) > 0:/.test(booth) && /m\.next = WCS\.nextGame\(m\);/.test(gb),
    '⭐ every match video signs off with the URL and the next game to predict ("say the URL", his #3)');
  ok(/await WCS\.settle\(match, m\.game, WCS\.resultKey\(game\), log\);/.test(gb) && /WCS\.youtube\(game, dir,/.test(gb) && /await WCS\.thumbnail\(game, dir, log\);/.test(gb)
     && /if \(o\.site\) \{/.test(gb),
    'game day settles the result for the leaderboard and writes the title, description, pinned comment and thumbnail (his #5); --site does it for every game');
  const fake = { white_short: 'Sindarov', black_short: 'Gukesh', result: '1/2-1/2', moves: new Array(120).fill({}),
    match: { game: 3, games: 14, title: '2026 World Championships', after: [1.5, 1.5] }, desk: {} };
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcyt-'));
  fs.writeFileSync(path.join(tmp, 'desk.txt'), 'hook: He never castled\n');
  const his = W.deskIn(tmp, game, () => {});
  ok(his.hook === 'He never castled' && S.hookOf(Object.assign({}, fake, { desk: his })) === 'He never castled',
    'his desk.txt "hook:" is the thumbnail\'s big words and the title\'s; without one, the result');
  fs.writeFileSync(path.join(tmp, 'dive.txt'), 'if 27. Kc1 hxg4 28. fxg4 f5: Too late: f5 opens it anyway.\nif 27... Ke2: The queen falls.\n');
  const dv = W.deskIn(tmp, game, () => {}, 'dive.txt');
  ok(!!dv.ifs && dv.ifs.length === 2 && dv.ifs[0].ply === 53 && dv.ifs[0].sans.join(' ') === 'Kc1 hxg4 fxg4 f5' && dv.ifs[0].text === 'Too late: f5 opens it anyway.'
     && dv.ifs[1].ply === 54, '⭐ a deep dive\'s dive.txt (his 12-08): each "if" way out is its moves from the move it names, and what it comes to  ' + JSON.stringify(dv.ifs));
  fs.writeFileSync(path.join(tmp, 'desk.txt'), 'not 26... Bxf3 27. Rxf3: A bishop for one pawn.\nnot 26... Bxd4: Even.\n');
  const dn = W.deskIn(tmp, game, () => {});
  ok(!!dn.nots && dn.nots.length === 2 && dn.nots[0].ply === 52 && dn.nots[0].sans.join(' ') === 'Bxf3 Rxf3' && dn.nots[0].text === 'A bishop for one pawn.'
     && dn.nots[1].sans.join(' ') === 'Bxd4' && !dn.ifs, '⭐ a wrong choice\'s line in desk.txt (his 12-09): "not 26... Bxf3 27. Rxf3: why it fails"  ' + JSON.stringify(dn.nots));
  ok(/const i = f\.options\.findIndex\(\(o\) => !o\.best && plain\(o\.san\) === plain\(w\.sans\[0\]\)\);/.test(gb) && /if \(best - end < 150\) throw new Error/.test(gb)
     && /if \(\(d\.nots \|\| \[\]\)\.length && game\.find && game\.find\.options\) await nots\(game, d\.nots, log\);/.test(gb),
    '⛑ every wrong choice\'s line is checked: it starts with a wrong choice, it is legal, and Stockfish has it 1.50 worse than the right one, or nothing renders');
  const Ch = require('../assets/js/pjcc-chess.js'), noLine = { look: async () => [] };
  const mated = Ch.parseFEN('8/3Q1Nbk/4p2p/p5p1/P5P1/1P1p3P/5P2/5K1q w - - 2 49');      // Game 13 after 48. Kf1 Qh1#
  ok(await W.lineEnd(noLine, mated, 'w') <= -10000 && await W.lineEnd(noLine, mated, 'b') >= 10000
     && (gb.match(/const view = \(T\) => lineEnd\(eng, T, f\.side\);/g) || []).length === 2,
    '⛑ a line that ends in mate is scored from the board, the wrong choices\' and the right one\'s alike: Stockfish gives no line there, and Game 13\'s "48. Kf1 Qh1#" read as a draw and was refused (12-11)');
  ok(/else if \(roll\.on\.moment && game\.find && game\.find\.options\) \{/.test(gb) && /log\('  ⚠ the Find the Move explains no wrong choice: desk\.txt has no "not" lines\. Each one\\'s line: node tests\/wc-tries\.js "' \+ fen/.test(gb),
    '⭐ his 12-09 "yes": every Find the Move explains its wrong choices, so a desk.txt without them is called out, with the command that finds their lines');
  const mainGd = fs.readFileSync(path.join(ROOT, 'private/docs/godot/tournament_board/main.gd'), 'utf8').replace(/\r\n/g, '\n');
  ok(/func _nots\(\) -> Array:\n\tif not _moment\(\) or not _game\.has\("find"\):\n\t\treturn \[\]/.test(mainGd) && /func _find_secs\(\) -> float:\n\treturn _tell_at\(\) \+ FIND_TELL/.test(mainGd)
     && /if not _beat\.has\("told"\) and t >= tell:/.test(mainGd) && /board\.ghost_move\(list\[n\], DIVE_SLIDE, "red" if n == 0 else ""\)/.test(mainGd),
    '⭐ …in the Find the Move only: once the seconds run out each wrong line plays, its own move in red, and the right one is lit after them');
  /* ⭐ his 12-09: "play out the correct scenario, as well, at the end, and then give the result of what happened in that game" */
  fs.writeFileSync(path.join(tmp, 'desk.txt'), 'yes 26... Be5 27. c3 hxg4 28. fxg4 f5: It frees the f-pawn for f5.\n');
  const dy = W.deskIn(tmp, game, () => {});
  ok(!!dy.yes && dy.yes.ply === 52 && dy.yes.sans.join(' ') === 'Be5 c3 hxg4 fxg4 f5' && dy.yes.text === 'It frees the f-pawn for f5.' && !dy.nots && !dy.ifs,
    '⭐ the right one\'s line in desk.txt: "yes 26... Be5 27. c3 hxg4 28. fxg4 f5: why it works"  ' + JSON.stringify(dy.yes));
  ok(/if \(w\.ply !== f\.ply \|\| plain\(w\.sans\[0\]\) !== plain\(f\.answer\.san\)\) throw new Error/.test(gb) && /if \(Math\.abs\(end - best\) > YES_NEAR\) throw new Error/.test(gb)
     && W.YES_NEAR > 0 && W.YES_NEAR <= 150 && /if \(d\.yes && game\.find\) await yes\(game, d\.yes, log\);/.test(gb)
     && /log\('  ⚠ the Find the Move plays out no right answer: desk\.txt has no "yes" line\./.test(gb),
    '⛑ the right one\'s line is checked: it starts with the answer, it is legal, and Stockfish has its end within ' + (W.YES_NEAR / 100).toFixed(2) + ' of the answer\'s own (the other side never goes wrong in it, and it never gives the answer away); a Find the Move without one is called out');
  const plies = (n, at) => new Array(n).fill(null).map((x, i) => ({ side: i % 2 ? 'b' : 'w', san: at[i] || 'x' }));
  const ig = (over) => W.inTheGame(Object.assign({ white_short: 'Gukesh', black_short: 'Sindarov', result: '0-1', moves: plies(66, { 50: 'Kd2', 51: 'Be5', 65: 'Qe2+' }),
    find: { ply: 52, mode: 'punish' } }, over));
  const igs = [ig({}), ig({ find: { ply: 51, mode: 'should' } }), ig({ result: '1/2-1/2' }), ig({ find: { ply: 66, mode: 'punish' } }),
    ig({ moves: plies(54, { 51: 'Be5' }) }), ig({ moves: plies(76, { 51: 'Be5' }) }), ig({ result: '1-0' }), ig({ result: '*' })];
  ok(igs.join(' | ') === 'Sindarov played Be5, and won seven moves later. | Gukesh played Kd2 instead. Sindarov won seven moves later. | Sindarov played Be5. The game was drawn seven moves later. | '
     + 'Sindarov played Qe2+, and won. | Sindarov played Be5, and won one move later. | Sindarov played Be5, and won 12 moves later. | Sindarov played Be5. Gukesh won seven moves later. | Sindarov played Be5.',
    '⭐ IN THE GAME: what was played on the move and how the game ended, from the moves and the result alone ("won", never a "resigned" the PGN cannot back)  ' + JSON.stringify(igs));
  ok(/func _plays_on\(\) -> bool:\n\treturn _moment\(\) and _game\.has\("find"\) and not _cli\.has\("finale"\)/.test(mainGd)
     && /func _m_to\(\) -> int:\n\treturn _moves\.size\(\) if _plays_on\(\) else _heard\(\)/.test(mainGd)
     && /if not _yes\(\)\.is_empty\(\) and t >= tell \+ FIND_TELL:\n\t\t\t\t_yes_step\(t - tell - FIND_TELL\)/.test(mainGd)
     && /board\.ghost_move\(list\[n\], DIVE_SLIDE, "gold" if n == 0 else ""\)/.test(mainGd)
     && /return _tell_at\(\) \+ FIND_TELL \+ _yes_secs\(\) \+ \(FIND_SHOW if _should\(\) and _yes\(\)\.is_empty\(\) else 0\.0\)/.test(mainGd)
     && /cast\.later = str\(\(_game\["find"\] as Dictionary\)\.get\("later", ""\)\)/.test(mainGd) && /if _ply < _later_from\(\):\n\t\t\t\t_jump\(_later_from\(\)\)/.test(mainGd)
     && /if _plays_on\(\) and i >= int\(_game\["find"\]\["ply"\]\):[^\n]*\n\t\t\t\t_slides\[i\] = float\(RAPID\[0\]\)/.test(mainGd)
     && /plies = range\(_m_from\(\), int\(_game\["find"\]\["ply"\]\)\) \+ range\(_later_from\(\), _moves\.size\(\)\)/.test(mainGd)
     && /if _plays_on\(\) and \(_should\(\) or not cast\.desk\(\)\.has\(_heard\(\)\)\):[^\n]*\n\t\t\t\t_say_later\(\)/.test(mainGd)
     && W.FIND_MOST === 40 && /if \(r\.frames \/ FPS > FIND_MOST\) log\('  ⚠ the Find the Move runs /.test(gb),
    '⭐ …once the right one is lit its line plays, its own move in gold, then the game goes on as it was played, rapid, to its end under IN THE GAME (up as the move is played, unless the move has a line); the whole match\'s moments still stop on their move; past his 40 seconds the render says so');
  ok(/if n <= 0 or _cli\.has\("finale"\) or _cli\.has\("dive"\):/.test(mainGd) && /if frames_dir == "" or _moves\.is_empty\(\) or _dive\(\) or _moment\(\):/.test(mainGd),
    '⚠ a deep dive re-records an old game: it never writes over that game\'s line ledger (said.json) or its recap\'s thumbnail, nor does a Find the Move');
  ok(/const L = await M\.hisLine\(st\[from - 1\], from - 1, w\.sans, game, eng\);/.test(gb) && /if \(!eng\) throw new Error\('a deep dive checks every way out with Stockfish/.test(gb),
    '⛑ every way out a deep dive shows is checked: legal, and lost at its end for the side that tried it, or nothing renders');
  ok(/game\.dive = \{ from: d\.open - 1, after: from - 1, lines: \[\] \};/.test(gb) && /if \(w\.ply !== from\) throw/.test(gb)
     && /if \(from < d\.find \|\| from > game\.moves\.length\) throw/.test(gb),
    '⭐ a way out may start later than the move after the answer, where the side had a real choice (Game 5: 32... Rxd2 was forced, so its ways out are on move 33): the game plays up to there, and every way out branches from that one position');
  ok(/if _dive\(\) and not _dived and _ply == int\(_game\["dive"\]\["after"\]\) and \(_found or _ply \+ 1 != int\(\(_game\.get\("find", \{\}\) as Dictionary\)\.get\("ply", 0\)\)\):/.test(mainGd)
     && mainGd.indexOf('if _dive() and not _dived and _ply == int(_game["dive"]["after"])') < mainGd.indexOf('if not _found and _game.has("find") and _ply + 1 == int(_game["find"]["ply"]):'),
    '⚠ a deep dive\'s ways out on the answer\'s own move (Game 9\'s other choices) wait for the find: the ways-out check runs before the find\'s, on the same move');
  const diveFn = gb.slice(gb.indexOf('async function dive('), gb.indexOf('async function main('));
  ok(/const roll = rolled\(o, match, Math\.max\(n, \.\.\.Object\.keys\(finishedByNumber\(games\)\)\.map\(Number\)\)\);/.test(diveFn) && !/rolled\(o, match, n\)/.test(diveFn)
     && W.rolled({}, { roll: { sound: 8 } }, 5).on.sound === false && W.rolled({}, { roll: { sound: 8 } }, 13).on.sound === true,
    '⚠ a deep dive is made after the match: it is heard as the match ended, not as its own game was (sound came in at Game 8, and Game 5\'s dive rendered silent)');
  const benchFn = gb.slice(gb.indexOf('async function bench('), gb.indexOf('async function main('));
  const bo = W.args(['--bench', 'Week 01', '--video', '--post', '2026-12-21']), bt = W.args(['--booth', 'Booth - Fan vs Dominic.pgn']);
  const fetchAt = gb.indexOf("await get('https://lichess.org/api/broadcast/' + tour + '.pgn', 'pgn')");
  const before = (s) => gb.indexOf(s) > 0 && gb.indexOf(s) < fetchAt;
  ok(bo.bench === 'Week 01' && bo.render && bo.post === '2026-12-21' && bt.booth === 'Booth - Fan vs Dominic.pgn' && typeof W.bench === 'function'
     && /const file = \['games\.pgn', 'game\.pgn'\]\.map\(\(f\) => path\.join\(dir, f\)\)\.find\(\(f\) => fs\.existsSync\(f\)\);/.test(benchFn)
     && /splitGames\(fs\.readFileSync\(file, 'utf8'\)\)\[0\]/.test(benchFn) && !/\.match\b/.test(benchFn)
     && before('if (o.booth && fs.statSync(o.booth).isFile()) {') && before('if (o.bench || o.booth) {'),
    '⭐ the Bench League\'s pick, called by the booth (his 12-11, "go for it (Dom v Jay)"), and a game sent to the booth (his 12-12 #8): the folder\'s first game with no match on it (the board draws the two names and the result: no score, no prediction), and no broadcast fetched for it');
  const tpSrc = read('private/docs/godot/tournament_board/tilt_paint.gd').replace(/\r\n/g, '\n'), endAt = tpSrc.indexOf('static func _end(');
  const endFn = tpSrc.slice(endAt, tpSrc.indexOf('\nstatic func ', endAt + 10));
  ok(/if not c\.game\.has\("match"\):[\s\S]{0,300}var pts := \{"1-0": \["1", "0"\], "0-1": \["0", "1"\], "1\/2-1\/2": \["½", "½"\]\}[\s\S]{0,1200}_left\(ci, gf, b, /.test(endFn),
    '⚠ outside a match the end plate carries the result where a match\'s score would stand (Week 1\'s "DOMINIC WINS" sat over an empty half)');
  ok(/options: picks\.map\(\(m\) => \(\{ san: C\.toSAN\(S, m\)\.replace\(\/\[\+#\]\$\/, ''\),/.test(read('tests/wc-moments.js')),
    '⚠ the three choices are named without + or #: on a mate the sign is the answer (Week 1\'s 32... Bxf3#)');
  const yt = S.youtube(fake, tmp, 103.8).join('\n');
  const end = (n, after) => S.youtube(Object.assign({}, fake, { match: Object.assign({}, fake.match, { game: n, after: after }) }), tmp, 103.8).join('\n');
  const won = end(11, [7.5, 3.5]), last = end(14, [7, 7]), on = end(11, [7, 4]);
  fs.rmSync(tmp, { recursive: true, force: true });
  ok(/^Sindarov vs Gukesh · Game 3 · Drawn in 60 moves · World Chess Championship 2026$/m.test(yt)
     && /Predict Game 4 \(free\): https:\/\/chesswild\.com\/wc\//.test(yt) && /^Who wins Game 4\? Predict it free at chesswild\.com\/wc/m.test(yt),
    'one title pattern every game, searchable as "World Chess Championship", the links in the description and the pinned comment');
  ok(S.nextGame(fake.match) === 4 && !/Predict/.test(won) && /^Thanks for watching the whole match!$/m.test(won)
     && /^Thanks for watching the whole match!$/m.test(last) && /^Who wins Game 12\? Predict it free at chesswild\.com\/wc\.$/m.test(on),
    '⭐ once a player has 7½ the match is over: no video, description or pinned comment asks for a game that will not be played, and the last says thanks once  '
    + JSON.stringify([won.split('\n').slice(-2)[0], last.split('\n').slice(-2)[0], on.split('\n').slice(-2)[0]]));
  /* ⚠ Game 6's description said "sindarov wins in 25" (11-30) */
  const tmp2 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcyt-'));
  const desc = (over) => (S.youtube(Object.assign({}, fake, over), tmp2, 85).filter((l) => /^Game 3 of the/.test(l))[0] || '')
    .replace(/^.* seconds: /, '').replace(/ Match score.*$/, '');
  const said = [desc({ result: '1-0', moves: new Array(49).fill({}) }), desc({}), desc({ desk: { hook: 'He never castled' } }),
    desc({ desk: { hook: 'Qg4 loses the thread' } }), desc({ desk: { hook: 'Gukesh walks into it' } })];
  const second = (over) => /TITLE \(the 15-second Short\)\nFind the move: Sindarov vs Gukesh, Game 3\n/.test(S.youtube(Object.assign({}, fake, over), tmp2, 85).join('\n'));
  const shorts = [second({ look: 'tilt', find: { ply: 9 } }), second({ look: 'tilt' }), second({})];
  fs.rmSync(tmp2, { recursive: true, force: true });
  ok(shorts.join() === 'true,false,false', '⭐ the 15-second Short has its own title, in a game that has one (his 11-30, #8)');
  /* ⭐ his 12-09 "yes to the description": Game 12's Find the Move posted with the recap's "in 75 seconds" and the whole booth */
  const g12 = { white_short: 'Gukesh', black_short: 'Sindarov', result: '0-1', moves: new Array(66).fill({}), look: 'tilt', find: { ply: 52, mode: 'punish' },
    match: { game: 12, games: 14, title: '2026 World Championships', after: [5, 7] }, desk: { hook: 'Sindarov is one draw from the title', lines: [{ ply: 51, who: 'Garrett' }] } };
  const ft = (over, played) => S.findText(Object.assign({}, g12, over), played).join('\n');
  ok(ft({}) === ['TITLE (the Short)', 'Find the move: Gukesh vs Sindarov, Game 12', '', 'DESCRIPTION',
    'Find the move from Game 12 of the World Chess Championship 2026, Gukesh (White) vs Sindarov (Black). Sindarov is one draw from the title. Match score: Gukesh 5–7 Sindarov.',
    '', 'Predict Game 13 (free): https://chesswild.com/wc/', 'Play chess free: https://chesswild.com',
    '', 'Pieces modeled in Blender for ChessWild.', '', '#chess #WorldChessChampionship #Gukesh #Sindarov', ''].join('\n'),
    '⭐ the Find the Move has its own text in his 12-09 words: no "in 75 seconds", and no booth credited when nobody speaks in it');
  const heard = (lines, find) => (/^.*Pieces modeled.*$/m.exec(ft({ desk: { hook: g12.desk.hook, lines: lines }, find: find || g12.find })) || [''])[0];
  const credits = [heard([{ ply: 52, who: 'Jacob' }]), heard([{ ply: 52, who: '' }]), heard([{ ply: 52, who: 'Dominic' }]),
    heard([{ ply: 51, who: 'Garrett' }], { ply: 52, mode: 'should' })].map((l) => l.replace(' Pieces modeled in Blender for ChessWild.', ''));
  ok(credits.join(' | ') === 'Commentary by Jacob in the ChessWild booth. | Commentary by the ChessWild booth. | Commentary by Dominic on the field. | Commentary by Garrett in the ChessWild booth.',
    '…a line on the answer is heard (the cut mutes every other), so its speaker is credited  ' + JSON.stringify(credits));
  /* ⭐ his 12-12 pick #2: "Play Garrett" under every booth Short, each voice in it, its rating off the bench, lowest first */
  const regs = read('_data/regulars.yml').replace(/\r\n/g, '\n'), rated = (n) => +(new RegExp('name: ' + n + '\\n(?:  .*\\n)*?  elo: (\\d+)').exec(regs) || [])[1];
  const play = (n) => 'Play ' + n + ' (rated ' + rated(n) + '): chesswild.com/' + n.toLowerCase();
  const pl = S.playLines(['Jacob', 'Garrett', 'Jacob', 'Milo']);
  const recapPlays = yt.split('\n').filter((l) => /^Play /.test(l)), tmp3 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcpl-'));
  const dom = S.youtube(Object.assign({}, fake, { desk: { lines: [{ ply: 3, who: 'Dominic' }] } }), tmp3, 85);
  fs.rmSync(tmp3, { recursive: true, force: true });
  ok(rated('Garrett') > 0 && pl.join(' | ') === [play('Garrett'), play('Jacob')].join(' | ')
     && recapPlays.join(' | ') === ['Play chess free: https://chesswild.com', play('Garrett'), play('Jacob')].join(' | ')
     && dom.filter((l) => /^Play \w+ \(/.test(l)).join(' | ') === [play('Garrett'), play('Dominic'), play('Jacob')].join(' | ')
     && ft({ desk: { hook: g12.desk.hook, lines: [{ ply: 52, who: 'Jacob' }] } }).split('\n').indexOf(play('Jacob')) > 0 && !/^Play \w+ \(/m.test(ft({})),
    '⭐ "Play Garrett" under every booth Short (his 12-12): each voice in it, its rating and its short link, lowest first; a voice with no link gets none  ' + JSON.stringify(pl));
  const leads = [ft({ desk: { hook: 'Who blinks first?' } }), ft({ desk: { hook: 'e5 opens it' } }), ft({ desk: {} }), ft({ desk: {}, result: '1/2-1/2', moves: new Array(120).fill({}) })]
    .map((t) => (/\(Black\)\. (.*) Match score/.exec(t) || [])[1]);
  ok(leads.join(' | ') === 'Who blinks first? | e5 opens it. | Sindarov wins in 33 moves. | Drawn in 60 moves.',
    '…its hook is a sentence of its own: a capital (a pawn move keeps its letter), one stop  ' + JSON.stringify(leads));
  ok(!/Predict/.test(ft({}, 13)) && /Predict Game 13/.test(ft({}, 12)) && !/Predict/.test(ft({ match: Object.assign({}, g12.match, { game: 13, after: [5, 7.5] }) })),
    '⚠ one post a day can put it days after its game: no Predict for a game already played, nor once the title is won');
  const wrote = (over) => { const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcft-')); S.youtube(Object.assign({}, fake, over), d, 85);
    const has = fs.existsSync(path.join(d, 'youtube-find.txt')); fs.rmSync(d, { recursive: true, force: true }); return has; };
  ok([wrote({ look: 'tilt', find: { ply: 9 } }), wrote({ look: 'tilt' }), wrote({})].join() === 'true,false,false', '…written beside youtube.txt, in a game that has one');
  ok(said.join(' ') === 'Sindarov wins in 25 moves. drawn in 60 moves. he never castled. Qg4 loses the thread. Gukesh walks into it.',
    '⚠ in the description a hook that opens on a name or a move keeps its capital  ' + JSON.stringify(said));
  const docSql = read('docs/wc-predictions-setup.md');
  const mf = path.join(ROOT, 'private/docs/godot/tournament_board/match.json');
  const key = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')).predictKey : null;
  const hash = key ? require('crypto').createHash('sha256').update(key).digest('hex') : null;
  ok(!key || docSql.indexOf(hash) > 0 && docSql.indexOf(key) < 0,
    '⚠ the setup SQL holds the result key\'s hash and never the key  [' + (key ? 'checked against match.json' : 'no match.json on this machine') + ']');

  console.log('\n' + (FAIL ? 'RESULT: FAIL (' + FAIL + '/' + (PASS + FAIL) + ')' : 'RESULT: PASS (' + PASS + ' checks)'));
  process.exit(FAIL ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
