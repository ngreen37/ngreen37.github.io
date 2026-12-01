/* gen-pieces2d.js — the site's own flat pieces (PJCCPieces) as the Tournament Board's 2D set.  Run:  npm run gen:pieces2d
   desk.txt's "flat 2... g6" dresses the board in them from that move on (his 11-30). Always the site's own art, never
   another site's. ⚠ One square crop for all twelve, around the tallest: each cut to its own size, a pawn stands as tall
   as a king. After a run: Godot's --import on the board, or it draws the old ones. Override: BOARD_PROJECT=… */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const pp = require('puppeteer-core');
const { findChrome } = require('./harness');

const ROOT = path.join(__dirname, '..');
const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const MIRROR = path.join(ROOT, 'private', 'docs', 'godot', 'tournament_board');

(async () => {
  const browser = await pp.launch({ executablePath: findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setContent('<canvas id=c></canvas>');
  await page.evaluate(fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-pieces.js'), 'utf8'));
  const set = await page.evaluate(() => {
    const N = 480, sheet = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
    const all = {};
    let x0 = N, y0 = N, x1 = 0, y1 = 0;
    for (const side of 'wb') for (const piece of 'KQRBNP') {
      const c = sheet(N), x = c.getContext('2d');
      window.PJCCPieces.draw(x, N / 2, N / 2, 176, piece, side, {});
      const d = x.getImageData(0, 0, N, N).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) {
        const q = (i - 3) / 4, px = q % N, py = (q / N) | 0;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      all[side + piece] = c;
    }
    const n = Math.max(x1 - x0, y1 - y0) + 9, sx = Math.round((x0 + x1) / 2 - n / 2), sy = Math.round((y0 + y1) / 2 - n / 2), out = {};
    for (const k in all) {
      const c = sheet(n);
      c.getContext('2d').drawImage(all[k], sx, sy, n, n, 0, 0, n, n);
      out[k] = c.toDataURL('image/png').split(',')[1];
    }
    return { n, out };
  });
  await browser.close();
  for (const dir of [BOARD, MIRROR].filter((d) => fs.existsSync(d))) {
    fs.mkdirSync(path.join(dir, 'pieces2d'), { recursive: true });
    for (const k in set.out) fs.writeFileSync(path.join(dir, 'pieces2d', k + '.png'), Buffer.from(set.out[k], 'base64'));
    console.log('→ ' + path.join(dir, 'pieces2d') + ': ' + Object.keys(set.out).length + ' pieces, ' + set.n + 'px');
  }
})().catch((e) => { console.error('FAILED — ' + e.message); process.exit(1); });
