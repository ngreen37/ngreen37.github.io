#!/usr/bin/env node
/* gen-board.js — the chess board he made, for the championship videos' tilted board (tilt_board.gd).
 * Run:  npm run gen:board      (about a minute), then Godot's --import on the board project.
 * His Blender save → board3d/board.glb, and his wood baked into board3d/wood/ (blender-board.py), in the board project and
 * in the mirror. ⛑ ONLY THE SAVE HE HAS NAMED, as with the pieces (gen-pieces.js): a newer Chessboard<N> is listed as
 * waiting and never used.   Overrides: LAPTOP_DIR=…  BLENDER=…  CHESSWILD_BOARD=… */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const LAPTOP = process.env.LAPTOP_DIR || 'C:/Users/Nate/Desktop/Blender_Laptop';
const APPROVED = 'Chessboard5';    // his 12-01: "I made a chess board it's called chessboard5"
const SIZE = 4096;                 // a square is 390 pixels of it: a close-up of the video is nearer 300
const TO = [process.env.CHESSWILD_BOARD || 'C:/Users/Nate/Documents/chesswild-board', path.join(__dirname, '..', 'private', 'docs', 'godot', 'tournament_board')];

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) if (fs.existsSync(path.join(base, v, 'blender.exe'))) return path.join(base, v, 'blender.exe');
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}

function main() {
  const src = path.join(LAPTOP, APPROVED + '.blend');
  if (!fs.existsSync(src)) throw new Error(APPROVED + '.blend is not in ' + LAPTOP);
  const newer = fs.readdirSync(LAPTOP).filter((f) => /^chessboard_?\d+(\.\d+)*\.blend$/i.test(f) && f.toLowerCase() !== APPROVED.toLowerCase() + '.blend'
    && fs.statSync(path.join(LAPTOP, f)).mtimeMs > fs.statSync(src).mtimeMs);
  if (newer.length) console.log('· newer, and waiting for his OK: ' + newer.join(' '));
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'board-'));
  // ⚠ a copy: Blender never opens his own file here
  fs.copyFileSync(src, path.join(at, 'board.blend'));
  const said = execFileSync(findBlender(), ['-b', path.join(at, 'board.blend'), '--factory-startup', '--python', path.join(__dirname, 'blender-board.py'), '--', at, String(SIZE)],
    { encoding: 'utf8', maxBuffer: 1 << 26 });
  const line = /^BOARD_(OK|FAIL) .*$/m.exec(said);
  if (!line || line[1] !== 'OK') throw new Error(line ? line[0] : said.split('\n').slice(-12).join('\n'));
  console.log('  ' + APPROVED + ': ' + line[0].slice(9));
  for (const dir of TO) {
    if (!fs.existsSync(dir)) continue;
    const to = path.join(dir, 'board3d');
    fs.mkdirSync(path.join(to, 'wood'), { recursive: true });
    fs.copyFileSync(path.join(at, 'board.glb'), path.join(to, 'board.glb'));
    for (const f of ['top.jpg', 'edge.jpg']) fs.copyFileSync(path.join(at, f), path.join(to, 'wood', f));
    fs.writeFileSync(path.join(to, 'wood', '.gdignore'), '');   // ⚠ read off the disk as it is: an import would compress the wood
    console.log('  → ' + to);
  }
  fs.rmSync(at, { recursive: true, force: true });
}

if (require.main === module) { try { main(); } catch (e) { console.error('✗ ' + e.message); process.exit(1); } }
module.exports = { APPROVED: APPROVED };
