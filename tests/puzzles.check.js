#!/usr/bin/env node
/* tests/puzzles.check.js — test:puzzles. THE PUZZLE ROOM OPENS ON ITS MAP (his 12-13: "When you click on puzzles, instead
   of the menu screen let's cut to the map"). The room is run as its frame sees it: 332×384 on a phone, 553×640 on a computer.
   1 · the source: no menu screen; Continue (the town's Start) lives on the map
   2 · the room: home on the map with Continue in sight at every stage of the road, the road shorter before Continue
       leaves the frame (never below MAP_VH_MIN), the run and back, a look at the map mid-run, Reset, a resize, the errand */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const H = require('./harness');

const ROOT = path.join(__dirname, '..');
const pp = require(path.join(ROOT, 'node_modules/puppeteer-core'));
const F = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_fork.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, msg, d) => { if (c) pass++; else fail++; console.log((c ? '  ✓ ' : '  ✗ ') + msg + (d !== undefined && d !== '' ? '   ' + d : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PHONE = [332, 384], COMPUTER = [553, 640];

console.log('\n=== 1 · THE SOURCE ===');
ok(!/id="menu-screen"/.test(F) && !/id="map-btn"/.test(F), 'the menu screen and its Map button are gone');
const mapBlock = (/<div class="overlay hidden" id="map-screen">([\s\S]*?)\n  <\/div>/.exec(F) || [])[1] || '';
ok(/<button[^>]*id="journey-btn"[^>]*data-town-start[^>]*>Continue the Journey<\/button>/.test(mapBlock),
  'Continue the Journey lives on the map, and it is still the town\'s Start (data-town-start)');
ok(/id="snd-toggle"/.test(mapBlock) && /id="reset-prog"/.test(mapBlock) && /id="map-close"/.test(mapBlock),
  'Sound, Reset Journey and Back live on the map too');
const VH_MIN = +((/const MAP_VH_MIN = (\d+);/.exec(F) || [])[1] || 0);
ok(VH_MIN >= 200 && VH_MIN < 400, 'the road has a floor: MAP_VH_MIN', String(VH_MIN));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const URL0 = 'http://127.0.0.1:' + server.address().port + '/assets/games/pjcc_fork.html';
  const br = await pp.launch({ executablePath: H.findChrome(), headless: 'new', args: ['--no-sandbox', '--mute-audio'] });
  const errs = [];
  const room = async (size, step, qs) => {
    const pg = await br.newPage();
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.setViewport({ width: size[0], height: size[1] });
    await pg.evaluateOnNewDocument((s) => { localStorage.setItem('pjcc.fork.journey.v2', JSON.stringify({ step: s, diff: 2, best: s })); }, step);
    await pg.goto(URL0 + (qs || ''), { waitUntil: 'load' });
    await sleep(500);
    return pg;
  };
  // what the map screen shows, as a person sees it
  const look = (pg) => pg.evaluate(() => {
    const s = document.getElementById('map-screen'), seen = (id) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
    const go = document.getElementById('journey-btn').getBoundingClientRect(), vb = (s.querySelector('svg') || { getAttribute: () => '' }).getAttribute('viewBox');
    return { shown: !s.classList.contains('hidden') && s.getClientRects().length > 0, home: s.classList.contains('home'),
      go: seen('journey-btn'), goIn: go.height > 0 && go.top >= 0 && go.bottom <= innerHeight, back: seen('map-close'),
      title: !!s.querySelector('.big-title') && s.querySelector('.big-title').getClientRects().length > 0,
      foot: seen('snd-toggle') && seen('reset-prog'), line: document.getElementById('map-line').textContent.trim(),
      scrolls: s.scrollHeight > s.clientHeight, vh: +String(vb).split(' ')[3], vw: +String(vb).split(' ')[2],
      run: typeof run !== 'undefined' && run ? run.mode : null, g: typeof G !== 'undefined' && !!G };
  });

  console.log('\n=== 2 · THE ROOM ===');
  let pg = await room(PHONE, 0);
  let s = await look(pg);
  ok(s.shown && s.home && s.go && !s.back && !s.title && s.foot && !s.run,
    '⭐ the room opens on the map: Continue, Sound and Reset, no Back, no title, no run',
    JSON.stringify({ shown: s.shown, home: s.home, go: s.go, back: s.back, title: s.title, foot: s.foot, run: s.run }));
  ok(/^Your puzzle rating \d+ · 0 clean solves · 200 to The Sand Mines$/.test(s.line), '…its line leads with the rating (his wording)', s.line);
  ok(s.goIn && !s.scrolls, '⚠ on a phone, a new player\'s whole home fits the frame, Continue included',
    'scrolls: ' + s.scrolls + ' · Continue in the frame: ' + s.goIn);
  ok(s.vh < 400 && s.vh >= VH_MIN && s.vw === 400, '…because the road drew shorter, not narrower', 'viewBox 400×' + s.vh);

  await pg.setViewport({ width: COMPUTER[0], height: COMPUTER[1] });
  await sleep(300);
  s = await look(pg);
  ok(s.vh === 400 && !s.scrolls && s.goIn, '…and the window grows: the road is square again, and it all still fits', 'viewBox 400×' + s.vh);
  await pg.close();

  for (const step of [340, 640, 1000]) {
    pg = await room(PHONE, step);
    s = await look(pg);
    ok(s.home && s.goIn && s.vh >= VH_MIN, 'a phone at ' + step + ' clean solves: Continue is in sight, the road no shorter than ' + VH_MIN,
      'Continue in the frame: ' + s.goIn + ' · viewBox 400×' + s.vh);
    await pg.close();
  }
  pg = await room(COMPUTER, 640);
  s = await look(pg);
  ok(s.home && s.goIn && !s.scrolls && s.vh === 400, 'a computer at 640, two doors open: square road, nothing scrolls', 'viewBox 400×' + s.vh);

  await pg.click('#journey-btn');
  await pg.waitForFunction(() => typeof G !== 'undefined' && G && G.phase === 'await', { timeout: 10000 }).catch(() => {});
  s = await look(pg);
  ok(!s.shown && s.run === 'journey' && s.g, 'Continue starts the road', 'run: ' + s.run);

  // the ribbon under the board: a tap there mid-run is a look at the map, not the way home
  await pg.evaluate(() => { const c = document.querySelector('canvas'), r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width / 2, clientY: r.bottom - 4, bubbles: true })); });
  s = await look(pg);
  ok(s.shown && !s.home && s.back && s.title && !s.go && !s.foot && !/Your puzzle rating/.test(s.line) && s.run === 'journey',
    'mid-run, the ribbon opens the map as it always did: title and Back, no Continue, the run still under it',
    JSON.stringify({ home: s.home, back: s.back, title: s.title, go: s.go, run: s.run }));
  await pg.click('#map-close');
  s = await look(pg);
  ok(!s.shown && s.run === 'journey' && s.g, '…and Back puts you back in the puzzle');

  await pg.click('#menu-btn');
  s = await look(pg);
  ok(s.shown && s.home && s.go && !s.run && !s.g, '☰ Menu leaves the run for the map\'s home');

  await pg.click('#reset-prog');
  s = await look(pg);
  ok(/· 0 clean solves · 200 to The Sand Mines$/.test(s.line) && s.home, 'Reset Journey repaints the home', s.line);
  await pg.close();

  pg = await room(PHONE, 0, '?warmup=fork&n=3&floor=2&name=Test');
  s = await look(pg);
  ok(!s.shown && s.run === 'warmup', '⚠ the Gauntlet\'s errand keeps its run: no map over it', 'run: ' + s.run);
  await pg.close();

  await br.close();
  server.close();
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  console.log('\n  ' + pass + ' passed, ' + fail + ' failed');
  console.log('RESULT: ' + (fail ? 'FAIL' : 'PASS') + ' (' + (pass + fail) + ' checks)');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('  ✗ the run threw: ' + (e && e.stack || e)); console.log('RESULT: FAIL'); process.exit(1); });
