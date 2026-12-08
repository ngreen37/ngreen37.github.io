#!/usr/bin/env node
/* history.js — A PIECE'S HISTORY AS A SHORT (his 12-07: "a short for the King Development", from the saves on disk, no
 * recording): each save falls onto its square on his board and turns once, oldest first; his set grows in round the newest;
 * the Short loops. Ships nothing: it renders in a copy of the board.
 * Run:  npm run history -- King1 King6 King7                  → Videos/ChessWild/Making-of/Drafts/King Development.mp4 + .png + .txt
 *       npm run history -- King1 King6 King7 --stills 1,6,13   stills at those seconds only, to judge a framing
 *       --name "…"  --title "…"  --pitch 20 --dist 3.25 --aim 0.70 --at 1090 (the shot)
 * ⚠ Every save is scaled by ONE factor (the newest to its canon height): a save he made taller stands taller. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const GAME = process.env.CHECKERTOWN_PROJECT || path.join(os.homedir(), 'Documents', 'checker-town');
const LAPTOP = process.env.LAPTOP_DIR || path.join(os.homedir(), 'Desktop', 'Blender_Laptop');
const GODOT = process.env.GODOT || path.join(os.homedir(), 'Desktop', 'Godot', 'Godot_v4.7-stable_win64_console.exe');
const OUT = process.env.HISTORY_OUT || path.join(os.homedir(), 'Videos', 'ChessWild', 'Making-of', 'Drafts');
const COPY = path.join(os.tmpdir(), 'chesswild-history');
const WORD = { K: 'king', Q: 'queen', B: 'bishop', N: 'knight', R: 'rook', P: 'pawn' };
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const GEN = fs.readFileSync(path.join(GAME, 'tests', 'gen_pieces3d.js'), 'utf8');
const HEIGHT = Function('return ' + /const HEIGHT = (\{[^}]*\})/.exec(GEN)[1])();
// ⚠ A SAVE LEFT IN EDIT MODE (King6, Queen3) exports FACETED: its last edits reach the mesh only in Object Mode
const OBJECT_MODE = "import bpy\nob = bpy.context.view_layer.objects.active\nif ob and ob.mode != 'OBJECT':\n    bpy.ops.object.mode_set(mode='OBJECT')";
const MEASURE = OBJECT_MODE + `
from mathutils import Vector
pal = bpy.data.collections.get("Palette")
skip = set(pal.objects) if pal else set()
lo, hi = 1e9, -1e9
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and not o.hide_render and o not in skip:
        for c in o.bound_box:
            z = (o.matrix_world @ Vector(c)).z
            lo, hi = min(lo, z), max(hi, z)
print("RAW %.5f" % (hi - lo))`;

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) if (fs.existsSync(path.join(base, v, 'blender.exe'))) return path.join(base, v, 'blender.exe');
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}

const args = process.argv.slice(2);
const opt = {};
const names = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else names.push(args[i]);
}
if (names.length < 2) throw new Error('name two saves or more, oldest first: npm run history -- King1 King6 King7');
const saves = names.map((n) => {
  const file = fs.existsSync(n) ? n : path.join(LAPTOP, n.replace(/\.blend$/i, '') + '.blend');
  if (!fs.existsSync(file)) throw new Error(n + ' is not in ' + LAPTOP);
  const base = path.basename(file, '.blend');
  const m = /^(king|queen|bishop|knight|rook|pawn)_?(\d+(?:\.\d+)*)?$/i.exec(base);
  if (!m) throw new Error(base + ': not a chess piece save (King7, pawn4, Queen…)');
  const when = fs.statSync(file).mtime;
  return { file, base, L: Object.keys(WORD).find((k) => WORD[k] === m[1].toLowerCase()), label: (m[1] + (m[2] ? ' ' + m[2] : '')).toUpperCase(),
    date: MONTHS[when.getMonth()] + ' ' + when.getDate() };
});
const L = saves[0].L;
if (saves.some((s) => s.L !== L)) throw new Error('one piece a Short: ' + names.join(' '));
const name = opt.name || WORD[L][0].toUpperCase() + WORD[L].slice(1) + ' Development';
const t0 = Date.now();

// ⛑ A COPY, NEVER HIS PROJECT: renamed, so nothing it runs writes where his board keeps its own
fs.rmSync(COPY, { recursive: true, force: true });
fs.cpSync(BOARD, COPY, { recursive: true, filter: (src) => !['.git', 'titles', 'pieces', 'pieces2d', 'board', 'data'].includes(path.relative(BOARD, src).split(path.sep)[0]) });
const pg = path.join(COPY, 'project.godot');
fs.writeFileSync(pg, fs.readFileSync(pg, 'utf8').replace(/config\/name="[^"]*"/, 'config/name="chesswild board history"'));
if (!fs.readFileSync(pg, 'utf8').includes('config/name="chesswild board history"')) throw new Error('could not rename the copy');
const dir = path.join(COPY, 'history');
fs.mkdirSync(dir, { recursive: true });

const blender = findBlender();
for (const s of saves) {
  const said = execFileSync(blender, ['-b', s.file, '--factory-startup', '--python-expr', MEASURE], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  s.raw = parseFloat((/RAW ([\d.]+)/.exec(said) || [])[1]);
  if (!(s.raw > 0)) throw new Error(s.base + ': no height measured');
}
const k = HEIGHT[L] / saves[saves.length - 1].raw;
saves.forEach((s, i) => {
  s.glb = path.join(dir, i + '.glb');
  const said = execFileSync(blender, ['-b', s.file, '--factory-startup', '--python-expr', OBJECT_MODE, '--python', path.join(GAME, 'tests', 'blender_glb.py'),
    '--', s.glb, (s.raw * k).toFixed(4), '0'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const line = (said.match(/GLB_(OK|FAIL)[^\n]*/) || ['GLB_FAIL no word from Blender'])[0];
  if (!line.startsWith('GLB_OK')) throw new Error(s.base + ': ' + line);
  const prev = saves[i - 1];
  const grew = prev ? Math.round((s.raw / prev.raw - 1) * 100) : 0;
  s.note = Math.abs(grew) >= 3 ? Math.abs(grew) + '% ' + (grew > 0 ? 'TALLER' : 'SHORTER') : '';
  console.log(`  ${s.base.padEnd(8)} ${s.date.padEnd(6)} ${(/tris=(\d+)/.exec(line) || [])[1]} tris · ${(s.raw * k).toFixed(3)} tall${s.note ? ' · ' + s.note : ''}`);
});

const stills = opt.stills ? opt.stills.split(',').map(Number) : [];
const silent = path.join(dir, 'silent.mp4');
const thumb = path.join(dir, 'thumb.png');
const shot = { pitch: +(opt.pitch || 20), dist: +(opt.dist || 3.25), aim_y: +(opt.aim || 0.70), at_y: +(opt.at || 1090) };
fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ dir: dir.replace(/\\/g, '/'), out: silent.replace(/\\/g, '/'), thumb: thumb.replace(/\\/g, '/'),
  fps: 30, letter: L, square: 'e1', stills, shot, title: opt.title || 'THE ' + WORD[L].toUpperCase(),
  sub: saves[0].date + ' – ' + saves[saves.length - 1].date, credit: 'Made by McPuppy',
  saves: saves.map((s, i) => ({ scene: 'res://history/' + i + '.glb', label: s.label, date: s.date, note: s.note })) }));
fs.copyFileSync(path.join(__dirname, 'history.gd'), path.join(dir, 'history.gd'));

execFileSync(GODOT, ['--headless', '--path', COPY, '--import'], { stdio: 'ignore', timeout: 300000 });
const ran = execFileSync(GODOT, ['--path', COPY, '--rendering-method', 'forward_plus', '--resolution', '540x960', '--script', 'res://history/history.gd'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 900000 });
const done = /HISTORY (\d+) frames ([\d.]+) s/.exec(ran);
if (!done) throw new Error('the board recorded nothing:\n' + ran.split('\n').slice(-15).join('\n'));
if (stills.length) {
  console.log('stills → ' + dir);
  process.exit(0);
}

// his knocks (Videos/ChessWild/sounds), leveled the way every recap is
const SND = require('./wc-sound');
const wav = path.join(dir, 'track.wav');
const lv = SND.make(path.join(dir, 'sounds.json'), wav, null, console.log);
fs.mkdirSync(OUT, { recursive: true });
const mp4 = path.join(OUT, name + '.mp4');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', silent, '-i', wav, '-af', 'apad', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', mp4]);
fs.copyFileSync(thumb, path.join(OUT, name + '.png'));
const secs = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], { encoding: 'utf8' }).trim();
if (Math.abs(secs - +done[2]) > 0.2) throw new Error(`${mp4} is ${secs.toFixed(2)} s, the board recorded ${done[2]} s`);
const word = WORD[L][0].toUpperCase() + WORD[L].slice(1);
fs.writeFileSync(path.join(OUT, name + '.txt'), [
  '⚠ DRAFT: the title and description are yours to write.',
  '',
  'TITLE',
  `The ${word}, every save · Made in Blender #shorts`,
  '',
  'DESCRIPTION',
  `Every version of our ${word}, oldest first: ` + saves.map((s) => `${s.label.replace(/^\w+/, word)} (${s.date[0] + s.date.slice(1).toLowerCase()})`).join(', ') + '.',
  `Modeled in Blender by McPuppy for our board. chesswild.com`,
  ''].join('\r\n'));
console.log(`${mp4}  ${secs.toFixed(1)} s · his knocks ${lv.events} · ${lv.lufs} LUFS · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
