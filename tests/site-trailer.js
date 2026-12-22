#!/usr/bin/env node
/* site-trailer.js — CHESSWILD.COM IN TEN SECONDS, SPLICED INTO A SHORT (his 12-22: "Make me a 10 second trailer to add to the end
 * (right BEFORE the part with the end product and the four knocks. First few seconds are the website (home page, altar page,
 * Mcpuppy home), then a few seconds of notation blitz, Campaign, and then a few seconds of Checker Town. Then splice it all together").
 * Each page as a phone shows it (432x768 CSS at 2.5 = 1080x1920), played live on chesswild.com and recorded off Chrome's screen.
 * Run:  npm run trailer:site                        → Videos/ChessWild/Trailers/site-trailer-<day>.mp4, and a contact sheet to check
 *       npm run trailer:site -- --keep             the last takes again, cut only
 *       npm run trailer:site -- --into Princess --at 269   …and spliced into that Short at its frame 269 (before princess8 drops)
 *         → Drafts/Princess.mp4 + Episode Files/Princess/picture.mp4 for his voice-over; the board-only render kept as board.mp4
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
// [take, first frame or [a scene change, frames after it], frames]: 300 frames = 10 s
const CUT = [['home', 6, 33], ['altar', 6, 33], ['mcpuppy', 6, 33], ['notation', 100, 42],
  ['campaign', ['muster', -19], 57],   // the sand table, then the dice
  ['checker', ['house', 0], 48],       // "Princess's bed is empty. Milo and Argus are by the door." to the door
  ['checker', ['town', 0], 54]];       // the half second the town takes to load is cut
// a scene change = ffmpeg's scene score over 0.2, found in the take's own picture
const SCENE = {
  muster: ['campaign', (c) => c.reduce((a, b) => (b.score > a.score ? b : a))],   // the march opening: the take's biggest change
  house: ['checker', (c) => c[0]],
  town: ['checker', (c) => c.find((x) => x.t > c[0].t + 1.2)],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opt = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
const frames = (f) => +execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

/** secs of the page off Chrome's screen → takes/<name>.mp4 at 30 fps, act() playing it meanwhile */
async function record(page, secs, name, act) {
  const dir = path.join(TAKES, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const got = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const f = path.join(dir, String(got.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(f, Buffer.from(data, 'base64'));
    got.push({ f: f.replace(/\\/g, '/'), ts: metadata.timestamp });
    try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch (e) {}
  });
  const vp = page.viewport();
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1,
    maxWidth: Math.round(vp.width * vp.deviceScaleFactor), maxHeight: Math.round(vp.height * vp.deviceScaleFactor) });
  let failed = null;
  const acting = act ? act().catch((e) => { failed = e; }) : null;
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
}
const glide = (page, px, secs) => page.evaluate((px, secs) => new Promise((done) => {
  const y0 = scrollY, t0 = performance.now(), ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const step = (now) => { const t = Math.min((now - t0) / (secs * 1000), 1); scrollTo(0, y0 + px * ease(t)); if (t < 1) requestAnimationFrame(step); else done(); };
  requestAnimationFrame(step);
}), px, secs);
const press = (frame, text) => frame.evaluate((t) => {
  const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && x.textContent.replace(/\s+/g, ' ').trim().includes(t));
  if (b) b.click();
  return !!b;
}, text);
const scrolled = (name, url, px, secs, settle) => async (page) => {
  await page.goto(SITE + url, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(settle);
  await record(page, 2.5, name, async () => { await sleep(200); await glide(page, px, secs); });
};

const TAKE = {
  home: scrolled('home', '/', 60, 1.5, 3000),
  altar: scrolled('altar', '/the-gambit/', 160, 2.0, 2500),
  mcpuppy: scrolled('mcpuppy', '/projects/', 70, 1.5, 2500),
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
  async campaign(page, fresh) {
    for (let go = 1; ; go++) {
      if (go > 1) page = await fresh();   // ⚠ the site keeps a campaign in localStorage: Play in the same context opens the last one
      await page.goto(SITE + '/games/campaign/?key=chesswild', { waitUntil: 'networkidle2', timeout: 60000 });
      await sleep(1200);
      const cf = page.frames().find((f) => f.url().includes('marchland'));
      await press(cf, 'Play');
      await sleep(1500);
      await record(page, 5, 'campaign', async () => {
        const say = () => cf.evaluate(() => (document.getElementById('map-say') || {}).textContent || '');
        // ⚠ THE ROUND CARD SETS THE TROOPS: a tap past the last one picks Gauntlet Keep to attack from, the next drops it
        for (let k = 0; k < 9 && !/attacks? available|attack from/i.test(await say()); k++) { await sleep(260); await press(cf, 'Gauntlet Keep'); }
        await sleep(450); await press(cf, 'Gauntlet Keep');
        await sleep(450); await press(cf, 'Sand Mines');
      });
      // again only when the march never opened: how the dice fall is the game's
      if (/YOU MARCH ON/i.test(await cf.evaluate(() => document.body.innerText))) return;
      if (go === 8) throw new Error('Campaign: eight tries, no march on Sand Mines');
      console.log(`  campaign: try ${go}, no march`);
      await page.browserContext().close();
    }
  },
  async checker(page) {
    await page.goto(SITE + '/games/checker-house/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(800);
    await page.click('#ct-load');
    await sleep(15000);
    const r = await page.evaluate(() => { const b = document.querySelector('iframe').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    const walk = async (key, ms) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); };
    await record(page, 8, 'checker', async () => {
      await sleep(300);
      await page.touchscreen.tap(r.x + r.w * 0.27, r.y + r.h * 0.42);   // Player X's card
      await sleep(2600);
      await walk('ArrowDown', 900);   // out the door
      await sleep(500);
      await walk('ArrowLeft', 1800);
    });
  },
};

(async () => {
  fs.mkdirSync(TAKES, { recursive: true });
  if (!opt.keep) {
    const exe = findChrome();
    if (!exe) throw new Error('No Chrome found: set CHROME_PATH');
    const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--hide-scrollbars',
      '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-device-scale-factor=2.5'] });
    // a first visit each time: nothing one take saves (a campaign, a run) reaches the next
    const fresh = async () => {
      const page = await (await browser.createBrowserContext()).newPage();
      // the first-1,000 bar stays down
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('pjcc.first100k.dismissed.v1', '1'); } catch (e) {} });
      await page.setViewport({ width: 432, height: 768, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true });
      return page;
    };
    for (const name of Object.keys(TAKE)) {
      const page = await fresh();
      await TAKE[name](page, fresh);
      try { await page.browserContext().close(); } catch (e) {}
    }
    await browser.close();
  }

  const scenes = {};
  const at = {};
  for (const [name, [take, pick]] of Object.entries(SCENE)) {
    if (!scenes[take]) {
      const log = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path.join(TAKES, take + '.mp4'), '-vf',
        "select='gt(scene,0.2)',metadata=print:key=lavfi.scene_score", '-f', 'null', '-'], { encoding: 'utf8' }).stderr || '';
      scenes[take] = [...log.matchAll(/pts_time:([\d.]+)[\s\S]*?scene_score=([\d.]+)/g)].map((m) => ({ t: +m[1], score: +m[2] }));
    }
    const s = scenes[take].length ? pick(scenes[take]) : null;
    if (!s) throw new Error(`${take}: no ${name} among its scene changes (${scenes[take].map((x) => x.t).join(', ') || 'none'})`);
    at[name] = Math.round(s.t * FPS);
  }
  const takes = [...new Set(CUT.map((c) => c[0]))];
  const uses = (t) => CUT.filter((c) => c[0] === t).length;
  let g = '';
  takes.forEach((t, i) => { if (uses(t) > 1) g += `[${i}:v]split=${uses(t)}${CUT.filter((c) => c[0] === t).map((_, k) => `[${t}${k}]`).join('')};`; });
  const seen = {};
  CUT.forEach(([t, from, n], j) => {
    const a = typeof from === 'number' ? from : at[from[0]] + from[1], k = (seen[t] = (seen[t] ?? -1) + 1);
    if (a < 0) throw new Error(`${t}: its cut starts before the take`);
    g += `${uses(t) > 1 ? `[${t}${k}]` : `[${takes.indexOf(t)}:v]`}trim=start_frame=${a}:end_frame=${a + n},setpts=PTS-STARTPTS[s${j}];`;
  });
  const total = CUT.reduce((x, c) => x + c[2], 0);
  g += CUT.map((_, j) => `[s${j}]`).join('') + `concat=n=${CUT.length}:v=1:a=0,fps=${FPS},format=yuv420p,setsar=1[v]`;
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  fs.mkdirSync(OUT, { recursive: true });
  const trailer = path.join(OUT, `site-trailer-${day}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...takes.flatMap((t) => ['-i', path.join(TAKES, t + '.mp4')]), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', g, '-map', '[v]', '-map', `${takes.length}:a`, '-t', (total / FPS).toFixed(4),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-r', String(FPS), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', trailer]);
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
  const want = frames(board) + total;
  if (frames(tmp) !== want) throw new Error(`the splice is ${frames(tmp)} frames, ${want} planned`);
  fs.copyFileSync(tmp, draft);
  fs.copyFileSync(tmp, path.join(ep, 'picture.mp4'));
  console.log(`${draft}  ${(want / FPS).toFixed(1)} s, the trailer at ${(cut / FPS).toFixed(2)} s · picture.mp4 for his voice-over`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
