#!/usr/bin/env node
/* gen-board.js — the chess board he made, for everything that shows a chess board.
 * Run:  npm run gen:board      (about two minutes), then Godot's --import on the board project and on Checker Town.
 * His 12-01: "let's make sure my board is being used universally". One save, and every board is made from it:
 *   the videos      board3d/ (tilt_board.gd), board/board.png (the square and wide cuts)        + the private mirror
 *   the site        assets/models/board3d/board.glb (pjcc-board3d.js), assets/images/board/squares.webp (every flat board)
 *   Checker Town    board3d/ (ui/board3d.gd, and its flat board)
 * ⛑ ONLY THE SAVE HE HAS NAMED, as with the pieces (gen-pieces.js): a newer Chessboard<N> is listed as waiting and never used.
 * ⭐ THE COLORS BESIDE IT (the coordinates, a board still loading) ARE ITS OWN: printed at the end, and test:board holds
 * --chess-lt, --chess-dk and --chess-frame to the picture.   Overrides: LAPTOP_DIR=…  BLENDER=…  CHESSWILD_BOARD=…  CHECKERTOWN_PROJECT=… */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const LAPTOP = process.env.LAPTOP_DIR || 'C:/Users/Nate/Desktop/Blender_Laptop';
const APPROVED = 'Chessboard5';    // his 12-01: "I made a chess board it's called chessboard5"
const SIZE = 4096;                 // a square is 390 pixels of it: a close-up of the video is nearer 300
const PAGE = 1024;                 // …and 128 of this one: the biggest board on a page is about 90 a square
/* ⚠ HIS WOOD AS A LAMP SHOWS IT: baked, it is the color of the wood in no light at all, and a page has none to give it. The
   video has a lamp of its own and takes it as it is. The rooms' 3D board is lit to match (pjcc-board3d.js LIT). */
const LIT = 1.5;
const VIDEO = [process.env.CHESSWILD_BOARD || 'C:/Users/Nate/Documents/chesswild-board', path.join(ROOT, 'private', 'docs', 'godot', 'tournament_board')];
const TOWN = process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town';

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) if (fs.existsSync(path.join(base, v, 'blender.exe'))) return path.join(base, v, 'blender.exe');
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}

const ff = (a) => execFileSync('ffmpeg', ['-y', '-v', 'error'].concat(a), { maxBuffer: 1 << 28 });
/* `k` times the light, the arithmetic done on light and not on its sRGB numbers. */
function lit(k) {
  const x = `(${k}*if(lte(val/255,0.04045),val/255/12.92,pow((val/255+0.055)/1.055,2.4)))`;
  const f = `clip(255*if(lte(${x},0.0031308),12.92*${x},1.055*pow(${x},1/2.4)-0.055),0,255)`;
  return `lutrgb=r='${f}':g='${f}':b='${f}'`;
}
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/* The board's own two woods and its frame, off the pictures: the middle of each square, and of the frame's flat.
   ⚠ Read as RGB, pixel by pixel: shrunk by ffmpeg a square's color bleeds into its neighbor's (its blue came out 20 high). */
function colors(squares, top, m) {
  const N = 512, cell = N / 8, px = ff(['-i', squares, '-vf', `format=rgb24,scale=${N}:${N}:flags=neighbor`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const sum = [[0, 0, 0], [0, 0, 0]], n = [0, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ix = x % cell, iy = y % cell;
    if (ix < cell / 4 || iy < cell / 4 || ix >= cell * 3 / 4 || iy >= cell * 3 / 4) continue;
    const k = (((x / cell) | 0) + ((y / cell) | 0)) % 2;
    n[k]++;
    for (let c = 0; c < 3; c++) sum[k][c] += px[(y * N + x) * 3 + c];
  }
  const a = Math.round((4.25 + m.flat) / (2 * m.flat) * SIZE), w = Math.round((m.flat - 4.25) / (2 * m.flat) * SIZE);
  const fr = ff(['-i', top, '-vf', `format=rgb24,${lit(LIT)},crop=${w}:${SIZE / 2}:${a}:${SIZE / 4}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const f3 = [0, 0, 0];
  for (let i = 0; i < fr.length; i += 3) for (let c = 0; c < 3; c++) f3[c] += fr[i + c];
  return { lt: hex(sum[0].map((v) => v / n[0])), dk: hex(sum[1].map((v) => v / n[1])), frame: hex(f3.map((v) => v / (fr.length / 3))) };
}

function main() {
  const src = path.join(LAPTOP, APPROVED + '.blend');
  if (!fs.existsSync(src)) throw new Error(APPROVED + '.blend is not in ' + LAPTOP);
  const newer = fs.readdirSync(LAPTOP).filter((f) => /^chessboard_?\d+(\.\d+)*\.blend$/i.test(f) && f.toLowerCase() !== APPROVED.toLowerCase() + '.blend'
    && fs.statSync(path.join(LAPTOP, f)).mtimeMs > fs.statSync(src).mtimeMs);
  if (newer.length) console.log('· newer, and waiting for his OK: ' + newer.join(' '));
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'board-')), f = (n) => path.join(at, n);
  // ⚠ a copy: Blender never opens his own file here
  fs.copyFileSync(src, f('board.blend'));
  const said = execFileSync(findBlender(), ['-b', f('board.blend'), '--factory-startup', '--python', path.join(__dirname, 'blender-board.py'), '--', at, String(SIZE)],
    { encoding: 'utf8', maxBuffer: 1 << 26 });
  const line = /^BOARD_(OK|FAIL) .*$/m.exec(said);
  if (!line || line[1] !== 'OK') throw new Error(line ? line[0] : said.split('\n').slice(-12).join('\n'));
  console.log('  ' + APPROVED + ': ' + line[0].slice(9));
  const num = (k) => +new RegExp(k + '=([\\d.]+)').exec(line[0])[1], m = { turn: num('turn'), flat: num('flat') };

  // the 64 squares from above, edge to edge, a8 in the top-left corner
  const edge = Math.round((m.flat - 4) / (2 * m.flat) * SIZE), cut = `crop=${SIZE - 2 * edge}:${SIZE - 2 * edge}:${edge}:${edge}` + (m.turn ? ',transpose=2' : '');
  ff(['-i', f('top.jpg'), '-vf', `${cut},scale=1536:1536:flags=lanczos,${lit(LIT)}`, f('board.png')]);
  ff(['-i', f('board.png'), '-vf', `scale=${PAGE}:${PAGE}:flags=lanczos`, '-c:v', 'libwebp', '-quality', '82', f('squares.webp')]);
  for (const k of ['top', 'edge']) ff(['-i', f(k + '.jpg'), '-vf', `scale=${PAGE}:-1:flags=lanczos,${lit(LIT)}`, '-c:v', 'libwebp', '-quality', '82', f(k + '.webp')]);

  const put = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(f(from), to); };
  for (const dir of VIDEO) {
    if (!fs.existsSync(dir)) continue;
    put('board.glb', path.join(dir, 'board3d', 'board.glb'));
    for (const k of ['top.jpg', 'edge.jpg']) put(k, path.join(dir, 'board3d', 'wood', k));
    fs.writeFileSync(path.join(dir, 'board3d', 'wood', '.gdignore'), '');   // ⚠ read off the disk as it is: an import would compress the wood
    put('board.png', path.join(dir, 'board', 'board.png'));
    console.log('  → ' + dir);
  }
  put('board-web.glb', path.join(ROOT, 'assets', 'models', 'board3d', 'board.glb'));
  put('squares.webp', path.join(ROOT, 'assets', 'images', 'board', 'squares.webp'));
  console.log('  → the site');
  if (fs.existsSync(TOWN)) {
    put('board.glb', path.join(TOWN, 'board3d', 'board.glb'));
    for (const k of ['top', 'edge', 'squares']) put(k + '.webp', path.join(TOWN, 'board3d', k + '.webp'));
    console.log('  → ' + TOWN);
  }
  const c = colors(f('board.png'), f('top.jpg'), m), kb = (n) => (fs.statSync(f(n)).size / 1024).toFixed(0) + ' KB';
  console.log('  its woods: --chess-lt ' + c.lt + '  --chess-dk ' + c.dk + '  --chess-frame ' + c.frame);
  console.log('  a page: the model ' + kb('board-web.glb') + ', the flat board ' + kb('squares.webp'));
  fs.rmSync(at, { recursive: true, force: true });
}

if (require.main === module) { try { main(); } catch (e) { console.error('✗ ' + e.message); process.exit(1); } }
module.exports = { APPROVED: APPROVED, LIT: LIT };
