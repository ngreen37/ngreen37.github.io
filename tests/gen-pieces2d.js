/* gen-pieces2d.js — HIS SIX PIECES, FLAT, for everything that draws a board from above (his 12-01 "let's use my pieces").
   Run:  npm run gen:pieces2d      (npm run gen:pieces runs it after a new render)
   Out of the renders gen-pieces.js made from the saves he approved (Checker Town's pieces/wP.png … bK.png):
     the site            assets/images/pieces/flat.webp (with the thin outline), small.webp (thumbnails), raw.webp (no outline),
                         from.json (which renders)
     the Tournament Board and its mirror   pieces2d/wP.png … bK.png, cut from flat.webp: desk.txt's "flat 2... g6"
     Checker Town        pieces2d/P.png … K.png: what goes UNDER his render, the shadow in black and the outline in white (the
                         game colors it: dark round White, pale round Black, the Sand Mine's own). Its renders it has already.
   ⭐ A CELL IS A SQUARE: the piece is in it where it stands on the board, so whatever draws a cell draws it at the one size.
   ⚠ K AND TOP: 1.09 is as big as they go with the king and his outline whole in the square. At the 1.167 he first saw, the frame cut his head off.
   After a run: Godot's --import on the board. Overrides: CHECKERTOWN_PROJECT=…  BOARD_PROJECT=… */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const pp = require('puppeteer-core');
const { findChrome } = require('./harness');

const ROOT = path.join(__dirname, '..');
const TOWN = process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town';
const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const MIRROR = path.join(ROOT, 'private', 'docs', 'godot', 'tournament_board');
const OUT = path.join(ROOT, 'assets', 'images', 'pieces');
const K = 1.09, TOP = -0.0880;     // the 512 px render, in squares: how wide it is drawn, and where its top edge is
const SMALL = { k: 1.02, top: -0.0560, w: 0.026, b: 0.030 };      // a thumbnail's: room for an outline twice as wide

(async () => {
  const src = {}, from = {};
  for (const c of 'wb') for (const t of 'PNBRQK') {
    const f = path.join(TOWN, 'pieces', c + t + '.png');
    if (!fs.existsSync(f)) throw new Error('no ' + f + ': npm run gen:pieces first');
    const b = fs.readFileSync(f);
    src[c + t] = b.toString('base64');
    from[c + t] = crypto.createHash('sha1').update(b).digest('hex');
  }
  const browser = await pp.launch({ executablePath: findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setContent('<p>');
  await page.evaluate(fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-pieces.js'), 'utf8'));
  const made = await page.evaluate(async (src, K, TOP, SM) => {
    const P = window.PJCCPieces, N = P.CELL, sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const raw = sheet(N * 6, N * 2), rx = raw.getContext('2d'), flat = sheet(N * 6, N * 2), fx = flat.getContext('2d'), one = {};
    rx.imageSmoothingQuality = 'high';
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
      const im = new Image();
      im.src = 'data:image/png;base64,' + src['wb'[r] + P.ORDER[i]];
      await im.decode();
      const w = K * N;
      rx.save(); rx.beginPath(); rx.rect(i * N, r * N, N, N); rx.clip();
      rx.drawImage(im, i * N + (N - w) / 2, r * N + TOP * N, w, w);
      rx.restore();
    }
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
      const c = P.rim(raw, i * N, r * N, N, P.EDGE['wb'[r]], r ? 0.0135 : 0.0125);
      fx.drawImage(c, i * N, r * N);
      one['wb'[r] + P.ORDER[i]] = c.toDataURL('image/png').split(',')[1];
    }
    // ⚠ drawn at four times its size and brought down: 512 px straight to 72 loses the crowns
    const T = P.TINY, big = sheet(T * 24, T * 8), bx = big.getContext('2d'), tiny = sheet(T * 6, T * 2), tx = tiny.getContext('2d');
    bx.imageSmoothingQuality = tx.imageSmoothingQuality = 'high';
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
      const im = new Image(), n = T * 4, w = SM.k * n;
      im.src = 'data:image/png;base64,' + src['wb'[r] + P.ORDER[i]];
      await im.decode();
      bx.save(); bx.beginPath(); bx.rect(i * n, r * n, n, n); bx.clip();
      bx.drawImage(im, i * n + (n - w) / 2, r * n + SM.top * n, w, w);
      bx.restore();
      tx.drawImage(P.rim(big, i * n, r * n, n, P.EDGE['wb'[r]], r ? SM.b : SM.w), i * T, r * T, T, T);
    }
    const png = (c) => c.toDataURL('image/png').split(',')[1], rims = {};
    // ⚠ drawn over a white silhouette, so what is left is the shadow (black, which no tint changes) and the outline (white, which every tint does)
    for (let i = 0; i < 6; i++) {
      const s = sheet(N, N), y = s.getContext('2d');
      y.drawImage(raw, i * N, 0, N, N, 0, 0, N, N);
      y.globalCompositeOperation = 'source-in'; y.fillStyle = '#fff'; y.fillRect(0, 0, N, N);
      rims[P.ORDER[i]] = png(P.rim(s, 0, 0, N, '#ffffff', 0.013));
    }
    return { raw: png(raw), flat: png(flat), small: png(tiny), one, rims };
  }, src, K, TOP, SMALL);
  await browser.close();
  fs.mkdirSync(OUT, { recursive: true });
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'men-'));
  for (const k of ['flat', 'small', 'raw']) {
    fs.writeFileSync(path.join(at, k + '.png'), Buffer.from(made[k], 'base64'));
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(at, k + '.png'), '-c:v', 'libwebp', '-quality', '86', '-compression_level', '6', path.join(OUT, k + '.webp')]);
    console.log('→ ' + path.join('assets/images/pieces', k + '.webp') + ': ' + (fs.statSync(path.join(OUT, k + '.webp')).size / 1024).toFixed(0) + ' KB');
  }
  fs.rmSync(at, { recursive: true, force: true });
  const town = {};
  for (const k in made.rims) town[k] = crypto.createHash('sha1').update(Buffer.from(made.rims[k], 'base64')).digest('hex');
  fs.writeFileSync(path.join(OUT, 'from.json'), JSON.stringify({ k: K, top: TOP, renders: from, town }, null, 1) + '\n');
  for (const dir of [BOARD, MIRROR].filter((d) => fs.existsSync(d))) {
    fs.mkdirSync(path.join(dir, 'pieces2d'), { recursive: true });
    for (const k in made.one) fs.writeFileSync(path.join(dir, 'pieces2d', k + '.png'), Buffer.from(made.one[k], 'base64'));
    console.log('→ ' + path.join(dir, 'pieces2d') + ': 12 pieces');
  }
  if (fs.existsSync(path.join(TOWN, 'project.godot'))) {
    fs.mkdirSync(path.join(TOWN, 'pieces2d'), { recursive: true });
    for (const k in made.rims) fs.writeFileSync(path.join(TOWN, 'pieces2d', k + '.png'), Buffer.from(made.rims[k], 'base64'));
    console.log('→ ' + path.join(TOWN, 'pieces2d') + ': 6 outlines (Godot: --import)');
  }
})().catch((e) => { console.error('FAILED — ' + e.message); process.exit(1); });
