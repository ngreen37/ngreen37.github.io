#!/usr/bin/env node
/* site-trailer.js — CHESSWILD.COM IN TEN SECONDS, SPLICED INTO A SHORT (his 12-22: "Make me a 10 second trailer to add to the end
 * (right BEFORE the part with the end product and the four knocks. First few seconds are the website (home page, altar page,
 * Mcpuppy home), then a few seconds of notation blitz, Campaign, and then a few seconds of Checker Town. Then splice it all together").
 * Each page as a phone shows it (432x768 CSS at 2.5 = 1080x1920), played live on chesswild.com and recorded off Chrome's screen.
 * Run:  npm run trailer:site                        → Videos/ChessWild/Trailers/site-trailer-<day>.mp4, and a contact sheet to check
 *       npm run trailer:site -- --keep             the last takes again, cut only
 *       npm run trailer:site -- --take meditate    that take recorded again, the rest kept
 *       npm run trailer:site -- --into Princess --at 269   …and spliced into that Short at its frame 269 (before princess8 drops)
 *         → Drafts/Princess.mp4 + Episode Files/Princess/picture.mp4 for his voice-over; the board-only render kept as board.mp4
 * ⭐ --full (his 12-23: "let's make a full 30 second trailer.  Using some of the shorter trailer scenes, and add in some others (not
 *   campaign though).  Open it with an intro and close it with an outro - it's okay if it doesn't hit thirty seconds"): his board
 *   opens it (BOARD's hook over his set) and closes it (the set grows back on his four knocks, the outro), tests/history.js's render
 *   → Drafts/ChessWild Trailer.mp4 + .png + .txt, Episode Files/ChessWild Trailer/picture.mp4 (npm run voice -- talk "ChessWild Trailer")
 *       npm run trailer:site -- --full             every take and his board again   (--keep: cut again · --take tables: one again)
 * ⚠ --force-device-scale-factor: without it the screencast sends CSS pixels (432x768), whatever ratio the page emulates.
 * ⛑ No sound of its own: his pen click is 0 (wc-sound.js, his 12-02). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const { findChrome } = require('./harness');

const SITE = 'https://chesswild.com';
const MAKING = path.join(os.homedir(), 'Videos', 'ChessWild', 'Making-of');
const OUT = path.join(os.homedir(), 'Videos', 'ChessWild', 'Trailers');
const WORK = path.join(os.tmpdir(), 'chesswild-site-trailer');
const TAKES = path.join(WORK, 'takes');
const FPS = 30;
// [take, first frame or [a mark, frames after it], frames]: 300 frames = 10 s
// ⛑ NO CAMPAIGN (his 12-22: "remove campaign completely from the trailer"): its time went to the meditation
const CUT = [['home', 6, 33], ['altar', 6, 33], ['mcpuppy', 6, 33], ['notation', 100, 42],
  ['meditate', ['black', -29], 26],    // Player X on the cushion, the beam (his 12-22: "the meditation scene")
  ['meditate', ['space', 2], 31],      // space: the fade's black between the two is cut
  ['checker', ['house', 0], 48],       // "Princess's bed is empty. Milo and Argus are by the door." to the door
  ['checker', ['town', 0], 54]];       // the half second the town takes to load is cut
// --full, 28–30 s with his board's two ends: the front door, its three doors in its order (Play Chess, Solve, Watch), then the 10 s cut's.
// Frames may be [a mark, frames after it] too: the puzzle runs from the map to its SOLVED, however many moves it takes
const FULL = [['home', 6, 45], ['tables', ['take', -75], 120], ['puzzles', ['go', -18], ['solved', 36]], ['watch', 6, 54],
  ['notation', 88, 60], ['altar', 6, 48], ['mcpuppy', 6, 45],
  ['meditate', ['black', -29], 26], ['meditate', ['space', 2], 40],
  ['checker', ['house', 0], 48], ['checker', ['town', 0], 66]];
// ⚠ the pace pins history.gd's clock: the hook holds `open` s, then the set unbuilds (cut there); King7 falls and turns (cut); the set
// grows back from `end` s, its KING and file labels gone 0.25 s after (the outro is kept from there)
const BOARD = { save: 'King7', hook: 'MEET|CHESSWILD', sub: 'Free chess for everyone', pace: { open: 1.8, drops: [2.6], end: 5.6 } };
const NAME = 'ChessWild Trailer';
// Each mark's frame, found in its take's own picture: a scene change (ffmpeg's score over 0.2) or the middle of the
// game's brightness (YAVG). ⚠ A FADE TO BLACK SCORES NO SCENE CHANGE: the cushion's into space never passed 0.08.
// 'log': what the take marked as it played (record's mark()), in its frames
const MARK = {
  house: ['checker', 'scene', (s) => s[0].f],
  town: ['checker', 'scene', (s) => s.find((x) => x.f > s[0].f + 36).f],
  black: ['meditate', 'luma', (y) => y.findIndex((v) => v < 1)],
  space: ['meditate', 'luma', (y) => { const b = y.findIndex((v) => v < 1); return b < 0 ? -1 : y.findIndex((v, i) => i > b && v > 1); }],
  take: ['tables', 'log', (m) => (m.take || []).find((f) => f >= 75 && f <= 360) ?? 90],   // the first capture with room either side
  go: ['puzzles', 'log', (m) => m.go[0]],      // Continue the Journey, tapped
  solved: ['puzzles', 'log', (m) => m.solved[0]],
};
const ff = (file, vf) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', vf, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stderr || '';
const MEASURE = {
  scene: (file) => [...ff(file, "select='gt(scene,0.2)',metadata=print:key=lavfi.scene_score").matchAll(/pts_time:([\d.]+)[\s\S]*?scene_score=([\d.]+)/g)]
    .map((m) => ({ f: Math.round(+m[1] * FPS), score: +m[2] })),
  luma: (file) => [...ff(file, 'crop=800:1000:140:500,signalstats,metadata=print:key=lavfi.signalstats.YAVG').matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]),
  log: (file) => { try { return JSON.parse(fs.readFileSync(file.replace(/\.mp4$/, '.marks.json'), 'utf8')); } catch (e) { return {}; } },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opt = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
const frames = (f) => +execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

/** secs of the page off Chrome's screen → takes/<name>.mp4 at 30 fps, act(mark) playing it meanwhile; mark(k, wall secs) →
 *  takes/<name>.marks.json, { k: [its frames] } */
async function record(page, secs, name, act) {
  const dir = path.join(TAKES, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(dir + '.marks.json', { force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const got = [], marks = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const f = path.join(dir, String(got.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(f, Buffer.from(data, 'base64'));
    got.push({ f: f.replace(/\\/g, '/'), ts: metadata.timestamp, at: Date.now() / 1000 });
    try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch (e) {}
  });
  const vp = page.viewport();
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1,
    maxWidth: Math.round(vp.width * vp.deviceScaleFactor), maxHeight: Math.round(vp.height * vp.deviceScaleFactor) });
  let failed = null;
  const acting = act ? act((k, t = Date.now() / 1000) => marks.push([k, t])).catch((e) => { failed = e; }) : null;
  await sleep(secs * 1000);
  await acting;
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  await cdp.detach();
  if (failed) throw failed;
  if (!got.length) throw new Error(`${name}: Chrome sent no frames`);
  // a frame lasts until the next one: Chrome sends one only when the page changes
  const end = got[0].ts + secs;
  fs.writeFileSync(dir + '.txt', got.map((g, i) => `file '${g.f}'\nduration ${((i + 1 < got.length ? got[i + 1].ts : end) - g.ts).toFixed(4)}`).join('\n') +
    `\nfile '${got[got.length - 1].f}'\n`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', dir + '.txt', '-vf', `fps=${FPS},format=yuv420p`,
    '-c:v', 'libx264', '-crf', '16', '-t', String(secs), dir + '.mp4']);
  const gap = Math.max(...got.slice(1).map((g, i) => g.ts - got[i].ts));
  console.log(`  ${name}: ${(got.length / secs).toFixed(0)} frames a second, the longest gap ${(gap * 1000).toFixed(0)} ms`);
  if (!marks.length) return;
  // ⚠ the page's clock and ours are one wall clock; the take's frame 0 is the first frame's arrival
  const log = {};
  for (const [k, t] of marks) (log[k] = log[k] || []).push(Math.round((t - got[0].at) * FPS));
  fs.writeFileSync(dir + '.marks.json', JSON.stringify(log));
  console.log(`  ${name} marked: ${Object.entries(log).map(([k, f]) => k + ' ' + f.join(',')).join(' · ')}`);
}
// ⚠ 'instant': the site's html is scroll-behavior: smooth, and a scrollTo a frame trails behind its own smoothing, stuttering
const glide = (page, px, secs) => page.evaluate((px, secs) => new Promise((done) => {
  const y0 = scrollY, t0 = performance.now(), ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const step = (now) => { const t = Math.min((now - t0) / (secs * 1000), 1); scrollTo({ top: y0 + px * ease(t), behavior: 'instant' }); if (t < 1) requestAnimationFrame(step); else done(); };
  requestAnimationFrame(step);
}), px, secs);
const hold = async (page, key, ms) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); };
const scrolled = (name, url, px, secs, settle) => async (page) => {
  await page.goto(SITE + url, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(settle);
  await record(page, 2.5, name, async () => { await sleep(200); await glide(page, px, secs); });
};
/** the Checker Town trial loaded → a tap on Player X's card */
const trial = async (page) => {
  await page.goto(SITE + '/games/checker-house/', { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(800);
  await page.click('#ct-load');
  await sleep(15000);
  const r = await page.evaluate(() => { const b = document.querySelector('iframe').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  return () => page.touchscreen.tap(r.x + r.w * 0.27, r.y + r.h * 0.42);
};

/** Facing Garrett (seat maxwell), my move: the mate, else the capture that wins most (an even trade too: a capture is the shot), else
 *  the next of the Scotch (its d4 trades at once), else any move that hangs nothing. null while it is his.
 *  ⚠ [data-bsq] is the engine's index, a8 = 0. A man is lost to his cheapest attacker, or to any when none of mine guards it. */
const myMove = () => {
  const sq = [...document.querySelectorAll('[data-bsq]')];
  if (sq.length !== 64 || sq[0].hasAttribute('tabindex')) return null;
  const C = window.PJCCChess, b = new Array(64).fill('');
  for (const el of sq) { const c = el.querySelector('canvas[data-p]'); if (c) b[+el.dataset.bsq] = c.dataset.p; }
  const S = { b, turn: 'w', cast: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1 };
  const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 }, v = (p) => V[p.toLowerCase()];
  const all = C.legalMoves(S).filter((m) => !m.promo).map((m) => {
    const s = C.makeMove(S, m), by = C.attackersOf(s.b, m.to, 'b').map((i) => v(s.b[i]));
    const lost = !by.length ? 0 : C.isAttacked(s.b, m.to, 'w') ? Math.max(0, v(b[m.from]) - Math.min(...by)) : v(b[m.from]);
    return { from: m.from, to: m.to, mate: C.isCheckmate(s), gain: (b[m.to] ? v(b[m.to]) : 0) - lost };
  });
  const won = all.filter((m) => b[m.to] && m.gain >= 0).sort((x, y) => y.gain - x.gain || v(b[y.to]) - v(b[x.to]))[0];
  const book = ['e2e4', 'g1f3', 'd2d4', 'f1c4', 'b1c3', 'c1e3', 'd1d2', 'h2h3', 'a2a3']
    .map((u) => all.find((m) => m.from === C.sqFromName(u.slice(0, 2)) && m.to === C.sqFromName(u.slice(2)) && m.gain >= 0)).find(Boolean);
  return all.find((m) => m.mate) || won || book || all.find((m) => m.gain >= 0) || all[0] || null;
};
/** the room's answer to its puzzle, each end a point on its canvas (cellFromXY backwards). ⚠ G, uci, canvas, BX, BY, TILE, W, H are
 *  pjcc_fork.html's own: renamed there, this breaks */
const answer = () => {
  const u = uci(G.p.line[G.step][0]), r = canvas.getBoundingClientRect(), w = G.orient === 'w';
  const at = (x, y) => ({ x: r.left + (BX + ((w ? x : 7 - x) + 0.5) * TILE) * (r.width / W), y: r.top + (BY + ((w ? y : 7 - y) + 0.5) * TILE) * (r.height / H) });
  return { a: at(u.fx, u.fy), b: at(u.tx, u.ty), step: G.step };
};

const TAKE = {
  home: scrolled('home', '/', 60, 1.5, 3000),
  altar: scrolled('altar', '/the-gambit/', 160, 2.0, 2500),
  mcpuppy: scrolled('mcpuppy', '/projects/', 70, 1.5, 2500),
  /** Watch: his shelves, down until the last (More Videos: his newest Shorts) is whole. ⚠ A poster loads as it nears the screen:
   *  one trip down and back first, or they pop in mid-glide */
  async watch(page) {
    await page.goto(SITE + '/watch/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(1500);
    const by = await page.evaluate(() => Math.max(0, [...document.querySelectorAll('.vid-series')].pop().getBoundingClientRect().bottom - innerHeight + 24));
    await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), by);
    await sleep(1500);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(1200);
    await record(page, 3, 'watch', async () => { await sleep(200); await glide(page, by, 1.6); });
  },
  /** Play Chess: Garrett's table, White, Bullet 1+0: he shows the half second a person would think (pjcc-think-time.js) */
  async tables(page) {
    await page.goto(SITE + '/games/park-tables/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);
    for (const s of ['[data-side="w"]', '[data-tc="b1"]', '[data-bot="maxwell"]']) { await page.click(s); await sleep(300); }
    await sleep(2500);
    await record(page, 14, 'tables', async (mark) => {
      await page.evaluate(() => {
        const men = () => document.querySelectorAll('[data-bsq] canvas[data-p]').length;
        let was = men();
        window.__took = [];
        setInterval(() => { const n = men(); if (n && n < was) window.__took.push(Date.now() / 1000); if (n) was = n; }, 20);
      });
      const end = Date.now() + 12000;
      await sleep(500);
      while (Date.now() < end) {
        const m = await page.evaluate(myMove);
        if (!m) { await sleep(50); continue; }
        await sleep(250);
        await page.evaluate((i) => document.querySelector(`[data-bsq="${i}"]`).click(), m.from);
        await sleep(380);
        await page.evaluate((i) => document.querySelector(`[data-bsq="${i}"]`).click(), m.to);
        mark('ply');
        await sleep(400);
      }
      for (const t of await page.evaluate(() => window.__took)) mark('take', t);
    });
  },
  /** Solve: the room on its map, Continue, its puzzle played to the end */
  async puzzles(page) {
    await page.goto(SITE + '/games/fork-in-the-road/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2000);
    const fr = page.frames().find((f) => f.url().includes('pjcc_fork'));
    const box = await page.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y }; });
    const tap = (p) => page.touchscreen.tap(box.x + p.x, box.y + p.y);
    const phase = () => fr.evaluate(() => (G ? G.phase : ''));
    await record(page, 8, 'puzzles', async (mark) => {
      await sleep(1000);
      await tap(await fr.evaluate(() => { const r = document.getElementById('journey-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
      mark('go');
      await sleep(650);
      for (let k = 0; k < 6; k++) {
        let ph = '';
        for (let w = 0; w < 120 && !['await', 'done'].includes(ph = await phase()); w++) await sleep(25);
        if (ph === 'done') return mark('solved');
        if (ph !== 'await') throw new Error(`puzzles: the room is "${ph}", not a puzzle`);
        const m = await fr.evaluate(answer);
        await tap(m.a);
        await sleep(350);
        await tap(m.b);
        for (let w = 0; w < 80 && (await fr.evaluate((s) => G.step === s && G.phase === 'await', m.step)); w++) await sleep(25);
      }
      throw new Error('puzzles: not solved in six moves');
    });
  },
  async notation(page) {
    await page.goto(SITE + '/games/notation-run/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(1500);
    const fr = page.frames().find((f) => f.url().includes('notation_run'));
    await fr.evaluate(() => document.getElementById('intro-screen').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await sleep(400);
    // Pirc ("Princess's opening") at Fast, every call tapped on its beat
    await fr.evaluate(() => { document.querySelector('[data-mode="pirc"]').click(); document.querySelector('[data-diff="hard"]').click(); document.getElementById('start-btn').click(); });
    await fr.evaluate(() => setInterval(() => {
      if (!G || !G.running) return;
      for (const c of G.calls) if (c.status === 'pending' && nowSec() >= c.hitTime - 0.004) resolveAt(c.x, c.y);
    }, 4));
    await sleep(4500);
    await record(page, 5, 'notation');
  },
  async meditate(page) {
    const pickX = await trial(page);
    await pickX();
    await sleep(9000);   // the opening line ("Princess's bed is empty…") gone: its box covers the floor
    await record(page, 6, 'meditate', async () => {
      await sleep(200);
      // he starts at (0, 120) and walks 525 a second; the cushion is at (262, 4) (checker-town rooms/home.gd, core/tuning.tres)
      await hold(page, 'ArrowUp', 221);
      await hold(page, 'ArrowRight', 499);
      await sleep(150);
      await page.keyboard.press('Enter');   // Meditate
    });
  },
  async checker(page) {
    const pickX = await trial(page);
    await record(page, 8, 'checker', async () => {
      await sleep(300);
      await pickX();
      await sleep(2600);
      await hold(page, 'ArrowDown', 900);   // out the door
      await sleep(500);
      await hold(page, 'ArrowLeft', 1800);
    });
  },
};

/** his board under the hook and behind the outro: tests/history.js, its clock pinned by BOARD.pace → WORK/board/board.mp4 + .png */
function boardRender() {
  const dir = path.join(WORK, 'board'), pace = path.join(dir, 'pace.json');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(pace, JSON.stringify(BOARD.pace));
  execFileSync(process.execPath, [path.join(__dirname, 'history.js'), BOARD.save, '--name', 'board', '--hook', BOARD.hook, '--sub', BOARD.sub,
    '--pace', pace], { stdio: 'inherit', env: Object.assign({}, process.env, { HISTORY_OUT: dir }) });
}

/** --full: the board's hook, the site (g ends in [site], its takes inputs 0…B-1), the board's outro → Drafts/<NAME>.mp4 + .png + .txt
 *  and Episode Files/<NAME>/picture.mp4 */
function full(g, ins, enc, B, site) {
  const board = path.join(WORK, 'board', 'board.mp4');
  const open = Math.round(BOARD.pace.open * FPS), back = Math.round((BOARD.pace.end + 0.25) * FPS), bn = frames(board), s = (f) => (f / FPS).toFixed(6);
  g += `;[${B}:v]split[b0][b1];[b0]trim=end_frame=${open},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[in];` +
    `[b1]trim=start_frame=${back},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[out];` +
    `[${B}:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit[x][y];[x]atrim=end=${s(open)},asetpts=PTS-STARTPTS[ai];` +
    `[y]atrim=start=${s(back)},asetpts=PTS-STARTPTS[ao];[${B + 1}:a]atrim=end=${s(site)},asetpts=PTS-STARTPTS[as];` +
    '[in][ai][site][as][out][ao]concat=n=3:v=1:a=1[v][a]';
  const tmp = path.join(WORK, 'full.mp4'), planned = open + site + bn - back;
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...ins, '-i', board, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', g,
    '-map', '[v]', '-map', '[a]', ...enc, '-metadata', 'comment=site-trailer --full', tmp]);
  if (frames(tmp) !== planned) throw new Error(`${tmp}: ${frames(tmp)} frames, ${planned} planned`);
  const drafts = path.join(MAKING, 'Drafts'), ep = path.join(MAKING, 'Episode Files', NAME), mp4 = path.join(drafts, NAME + '.mp4');
  fs.mkdirSync(ep, { recursive: true });
  fs.copyFileSync(tmp, mp4);
  fs.copyFileSync(tmp, path.join(ep, 'picture.mp4'));
  fs.copyFileSync(path.join(WORK, 'board', 'board.png'), path.join(drafts, NAME + '.png'));   // its frame 0: the hook over his set
  fs.writeFileSync(path.join(drafts, NAME + '.txt'), ['⚠ DRAFT: the title and description are yours to write.', '', 'TITLE',
    'Meet ChessWild: free chess for everyone #shorts', '', 'DESCRIPTION',
    'Play the regulars at the Park Tables, solve puzzles, watch every video. Free, no account needed.',
    'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett']), 'Made by McPuppy Studios · mcpuppystudios.com', ''].join('\r\n'));
  const sheet = path.join(WORK, 'full-sheet.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', "select='not(mod(n,15))',scale=180:320,tile=15x4", '-fps_mode', 'vfr', '-frames:v', '1', sheet]);
  console.log(`${mp4}  ${(planned / FPS).toFixed(1)} s: his board ${s(open)} s, the site ${s(site)} s, the outro ${s(bn - back)} s · ` +
    `picture.mp4 for his voice · every 15th frame: ${sheet}`);
}

(async () => {
  const list = opt.full ? FULL : CUT;
  const takes = [...new Set(list.map((c) => c[0]))];
  fs.mkdirSync(TAKES, { recursive: true });
  const want = opt.take ? String(opt.take).split(',') : opt.keep ? [] : takes;
  for (const t of want) if (!TAKE[t]) throw new Error(`no take "${t}": ${Object.keys(TAKE).join(', ')}`);
  if (want.length) {
    const exe = findChrome();
    if (!exe) throw new Error('No Chrome found: set CHROME_PATH');
    const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--hide-scrollbars',
      '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-device-scale-factor=2.5'] });
    // a first visit each time: nothing one take saves (a Notation Blitz run) reaches the next
    const fresh = async () => {
      const page = await (await browser.createBrowserContext()).newPage();
      // the first-1,000 bar stays down
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('pjcc.first100k.dismissed.v1', '1'); } catch (e) {} });
      await page.setViewport({ width: 432, height: 768, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true });
      return page;
    };
    for (const name of want) {
      const page = await fresh();
      await TAKE[name](page);
      try { await page.browserContext().close(); } catch (e) {}
    }
    await browser.close();
  }

  if (opt.full && !(fs.existsSync(path.join(WORK, 'board', 'board.mp4')) && (opt.keep || opt.take))) boardRender();

  const measured = {}, at = {};
  for (const name of new Set(list.flatMap((c) => [c[1], c[2]]).filter((x) => typeof x !== 'number').map((x) => x[0]))) {
    const [take, how, pick] = MARK[name];
    const file = path.join(TAKES, take + '.mp4');
    if (!fs.existsSync(file)) throw new Error(`no ${file}: npm run trailer:site -- --take ${take}`);
    if (!measured[take + how]) measured[take + how] = MEASURE[how](file);
    let f = -1;
    try { f = pick(measured[take + how]); } catch (e) {}
    if (!(f >= 0)) throw new Error(`${take}: no ${name} in its picture`);
    at[name] = f;
  }
  console.log('  marks: ' + Object.entries(at).map(([k, f]) => `${k} ${f}`).join(' · '));
  const uses = (t) => list.filter((c) => c[0] === t).length;
  let g = '';
  takes.forEach((t, i) => { if (uses(t) > 1) g += `[${i}:v]split=${uses(t)}${list.filter((c) => c[0] === t).map((_, k) => `[${t}${k}]`).join('')};`; });
  const nth = {};
  const span = ([, from, n]) => { const a = typeof from === 'number' ? from : at[from[0]] + from[1]; return [a, typeof n === 'number' ? n : at[n[0]] + n[1] - a]; };
  list.forEach((c, j) => {
    const t = c[0], [a, n] = span(c), k = (nth[t] = (nth[t] ?? -1) + 1);
    if (a < 0) throw new Error(`${t}: its cut starts before the take`);
    g += `${uses(t) > 1 ? `[${t}${k}]` : `[${takes.indexOf(t)}:v]`}trim=start_frame=${a}:end_frame=${a + n},setpts=PTS-STARTPTS[s${j}];`;
  });
  const total = list.reduce((x, c) => x + span(c)[1], 0);
  g += list.map((_, j) => `[s${j}]`).join('') + `concat=n=${list.length}:v=1:a=0,fps=${FPS},format=yuv420p,setsar=1[${opt.full ? 'site' : 'v'}]`;
  const ins = takes.flatMap((t) => ['-i', path.join(TAKES, t + '.mp4')]);
  const enc = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-r', String(FPS), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];
  if (opt.full) return full(g, ins, enc, takes.length, total);
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  fs.mkdirSync(OUT, { recursive: true });
  const trailer = path.join(OUT, `site-trailer-${day}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...ins, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', g, '-map', '[v]', '-map', `${takes.length}:a`, '-t', (total / FPS).toFixed(4), ...enc, trailer]);
  if (frames(trailer) !== total) throw new Error(`${trailer}: ${frames(trailer)} frames, ${total} planned`);
  const sheet = path.join(WORK, 'trailer-sheet.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', trailer, '-vf', "select='not(mod(n,10))',scale=180:320,tile=15x2", '-fps_mode', 'vfr', '-frames:v', '1', sheet]);
  console.log(`${trailer}  ${total / FPS} s · every 10th frame: ${sheet}`);
  if (!opt.into) return;

  const cut = +opt.at, ep = path.join(MAKING, 'Episode Files', opt.into), draft = path.join(MAKING, 'Drafts', opt.into + '.mp4'), board = path.join(ep, 'board.mp4');
  if (!(cut > 0)) throw new Error('--at <frame>: where in the Short the trailer goes');
  if (!fs.existsSync(draft)) throw new Error(`no ${draft}`);
  // ⚠ A SPLICED DRAFT SAYS SO IN ITS TAG: taken for the board, it would get a second trailer
  const tag = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=comment', '-of', 'csv=p=0', draft], { encoding: 'utf8' }).trim();
  fs.mkdirSync(ep, { recursive: true });
  if (!tag.startsWith('site-trailer')) fs.copyFileSync(draft, board);
  else if (!fs.existsSync(board)) throw new Error(`${draft} has a trailer in it and ${board} is gone: npm run history renders it again`);
  const s = (cut / FPS).toFixed(6), tmp = path.join(WORK, 'spliced.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', board, '-i', trailer, '-filter_complex',
    `[0:v]split[a][b];[a]trim=end_frame=${cut},setpts=PTS-STARTPTS[v0];[b]trim=start_frame=${cut},setpts=PTS-STARTPTS[v2];` +
    `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit[x][y];[x]atrim=end=${s},asetpts=PTS-STARTPTS[a0];[y]atrim=start=${s},asetpts=PTS-STARTPTS[a2];` +
    `[1:v]setpts=PTS-STARTPTS,setsar=1[v1];[1:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a1];` +
    '[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][o]', '-map', '[v]', '-map', '[o]', '-metadata', `comment=site-trailer ${path.basename(trailer)} at ${cut}`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp]);
  const planned = frames(board) + total;
  if (frames(tmp) !== planned) throw new Error(`the splice is ${frames(tmp)} frames, ${planned} planned`);
  fs.copyFileSync(tmp, draft);
  fs.copyFileSync(tmp, path.join(ep, 'picture.mp4'));
  console.log(`${draft}  ${(planned / FPS).toFixed(1)} s, the trailer at ${(cut / FPS).toFixed(2)} s · picture.mp4 for his voice-over`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
