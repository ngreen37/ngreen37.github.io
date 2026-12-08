#!/usr/bin/env node
/* history.js — HIS PIECES, SAVE BY SAVE, AS A SHORT (his 12-07): name saves oldest first; consecutive saves of one piece are its
 * history. The finished set opens it, each save falls onto his board and turns, the set grows back, both sites close it, and the
 * Short loops. Ships nothing: it renders in a copy of the board.
 * Run:  npm run history -- wp_0.1 pawn4 knight3 wb_01 bishop2 Chess_Rook1 rook1 Queen1 Queen2 Queen4 King1 King6 King7
 *       … --stills 1,6,13   frames at those seconds only      --name "…"  --hook "I MODELED|EVERY PIECE"  --sub "…"
 * ⛑ HIS RULE (12-07): "have any python scripted pieces stay out that were done by AI": a save carrying a script, or named for one,
 *   is refused (the May set embeds its build script; Chessboard_Claude1, Chessboard_Script_0).
 * ⚠ One scale for a piece's saves made in one stretch (a save he made taller stands taller); a save modeled at another scale
 *   (his September pawn, October rook) is stood at the piece's height instead. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const GAME = process.env.CHECKERTOWN_PROJECT || path.join(os.homedir(), 'Documents', 'checker-town');
const FOLDERS = [process.env.LAPTOP_DIR || path.join(os.homedir(), 'Desktop', 'Blender_Laptop'), path.join(os.homedir(), 'Desktop', 'Personal', 'Blender', 'Pieces')];
const GODOT = process.env.GODOT || path.join(os.homedir(), 'Desktop', 'Godot', 'Godot_v4.7-stable_win64_console.exe');
const OUT = process.env.HISTORY_OUT || path.join(os.homedir(), 'Videos', 'ChessWild', 'Making-of', 'Drafts');
const COPY = path.join(os.tmpdir(), 'chesswild-history');
const WORD = { K: 'king', Q: 'queen', B: 'bishop', N: 'knight', R: 'rook', P: 'pawn' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SAME_SCALE = [0.8, 1.25];    // a save this near its newest's height was modeled at the same scale
const GEN = fs.readFileSync(path.join(GAME, 'tests', 'gen_pieces3d.js'), 'utf8');
const table = (name) => Function('return ' + new RegExp('const ' + name + ' = (\\{[^}]*\\})').exec(GEN)[1])();
const HEIGHT = table('HEIGHT');
const TURN = table('TURN');
const OUTWARD = table('OUTWARD');
// ⚠ A SAVE LEFT IN EDIT MODE (King6, Queen3) exports FACETED: its edits reach the mesh only in Object Mode. ⛑ NOT THE KNIGHT: knight3's
// carved planes are approved as the board shows them, and a mode switch smooths them away.
const OBJECT_MODE = "import bpy\nob = bpy.context.view_layer.objects.active\nif ob and ob.mode != 'OBJECT':\n    bpy.ops.object.mode_set(mode='OBJECT')";
const MEASURE = OBJECT_MODE + `
import hashlib
from mathutils import Vector
pal = bpy.data.collections.get("Palette")
skip = set(pal.objects) if pal else set()
lo, hi, pts = 1e9, -1e9, []
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and not o.hide_render and o not in skip:
        for c in o.bound_box:
            z = (o.matrix_world @ Vector(c)).z
            lo, hi = min(lo, z), max(hi, z)
        pts += [o.matrix_world @ v.co for v in o.data.vertices]
# the SHAPE, wherever it stands: King1 is Queen2 moved
mn = [min(p[i] for p in pts) for i in range(3)] if pts else [0, 0, 0]
print("RAW %.5f" % (hi - lo))
print("TEXTS %d" % len(bpy.data.texts))
print("SIG " + hashlib.md5(str(sorted(tuple(round(p[i] - mn[i], 4) for i in range(3)) for p in pts)).encode()).hexdigest())`;

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) if (fs.existsSync(path.join(base, v, 'blender.exe'))) return path.join(base, v, 'blender.exe');
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}
/** King6 → K, Chess_Rook1 → R, his September per-side saves wp_0.1 / bb_01 → P / B. */
function letterOf(base) {
  const w = /(king|queen|bishop|knight|rook|pawn)/i.exec(base);
  if (w) return Object.keys(WORD).find((k) => WORD[k] === w[1].toLowerCase());
  const s = /^[wb]([kqbnrp])_/i.exec(base);
  return s ? s[1].toUpperCase() : null;
}
/** What a save is called on screen: Queen2 → QUEEN 2, wp_0.1 → PAWN 0.1. */
function called(base, L) {
  const v = /(\d+(?:\.\d+)*)$/.exec(base);
  return (WORD[L] + (v ? ' ' + v[1].replace(/^0+(?=\d)/, '') : '')).toUpperCase();
}

const args = process.argv.slice(2);
const opt = {};
const names = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else names.push(args[i]);
}
if (!names.length) throw new Error('name saves, oldest first: npm run history -- King1 King6 King7');
const saves = names.map((n) => {
  const want = n.replace(/\.blend$/i, '').toLowerCase();
  const dir = FOLDERS.find((d) => fs.existsSync(d) && fs.readdirSync(d).some((f) => f.toLowerCase() === want + '.blend'));
  if (!dir) throw new Error(n + '.blend is in none of ' + FOLDERS.join(', '));
  const file = path.join(dir, fs.readdirSync(dir).find((f) => f.toLowerCase() === want + '.blend'));
  const base = path.basename(file, '.blend');
  if (/claude|script/i.test(base)) throw new Error(`${base}: named for a script — scripted pieces stay out (his rule, 12-07)`);
  const L = letterOf(base);
  if (!L) throw new Error(base + ': not a chess piece save (King7, pawn4, wb_01, Chess_Rook1…)');
  const when = fs.statSync(file).mtime;
  return { file, base, L, date: MONTHS[when.getMonth()] + ' ' + when.getDate() };
});
const many = new Set(saves.map((s) => s.L)).size > 1;
const name = opt.name || (many ? 'Every Piece' : WORD[saves[0].L][0].toUpperCase() + WORD[saves[0].L].slice(1) + ' Development');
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
const seen = {};
for (const s of saves) {
  const said = execFileSync(blender, ['-b', s.file, '--factory-startup', '--python-expr', MEASURE], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  s.raw = parseFloat((/RAW ([\d.]+)/.exec(said) || [])[1]);
  if (!(s.raw > 0)) throw new Error(s.base + ': no height measured');
  if (+(/TEXTS (\d+)/.exec(said) || [0, 1])[1] > 0) throw new Error(`${s.base}: carries a Python script — built by code, so it stays out (his rule, 12-07)`);
  const sig = (/SIG (\w+)/.exec(said) || [])[1];
  s.note = seen[sig] && seen[sig].L !== s.L ? 'SAME AS ' + called(seen[sig].base, seen[sig].L) : '';
  if (seen[sig] && seen[sig].L === s.L) console.log(`  ⚠ ${s.base} is the same shape as ${seen[sig].base}`);
  seen[sig] = seen[sig] || s;
}
const groups = [];
for (const s of saves) {
  if (!groups.length || groups[groups.length - 1].L !== s.L) groups.push({ L: s.L, saves: [] });
  groups[groups.length - 1].saves.push(s);
}
for (const g of groups) {
  const last = g.saves[g.saves.length - 1];
  g.saves.forEach((s, i) => {
    const r = s.raw / last.raw;
    s.same = r >= SAME_SCALE[0] && r <= SAME_SCALE[1];
    s.tall = HEIGHT[g.L] * (s.same ? r : 1);
    s.glb = path.join(dir, groups.indexOf(g) + '-' + i + '.glb');
    const expr = g.L === 'N' ? [] : ['--python-expr', OBJECT_MODE];
    const said = execFileSync(blender, ['-b', s.file, '--factory-startup'].concat(expr, ['--python', path.join(GAME, 'tests', 'blender_glb.py'),
      '--', s.glb, s.tall.toFixed(4), String(TURN[g.L] || 0)]), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { PIECE_OUTWARD: OUTWARD[g.L] ? '1' : '' }) });
    const line = (said.match(/GLB_(OK|FAIL)[^\n]*/) || ['GLB_FAIL no word from Blender'])[0];
    if (!line.startsWith('GLB_OK')) throw new Error(s.base + ': ' + line);
    const prev = g.saves[i - 1];
    const grew = prev && s === last && prev.same ? Math.round((s.raw / prev.raw - 1) * 100) : 0;
    if (Math.abs(grew) >= 3) s.note = Math.abs(grew) + '% ' + (grew > 0 ? 'TALLER' : 'SHORTER');
    console.log(`  ${s.base.padEnd(12)} ${s.date.padEnd(6)} ${(/tris=(\d+)/.exec(line) || [])[1].padStart(5)} tris · ${s.tall.toFixed(3)} tall` +
      `${s.same ? '' : ' (modeled at another scale: stood at the ' + WORD[g.L] + '\'s height)'}${s.note ? ' · ' + s.note : ''}`);
  });
}

const stills = opt.stills ? opt.stills.split(',').map(Number) : [];
const silent = path.join(dir, 'silent.mp4');
const thumb = path.join(dir, 'thumb.png');
const span = saves[0].date + ' – ' + saves[saves.length - 1].date;
fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ dir: dir.replace(/\\/g, '/'), out: silent.replace(/\\/g, '/'), thumb: thumb.replace(/\\/g, '/'),
  fps: 30, stills, shot: { pitch: +(opt.pitch || 20), dist: +(opt.dist || 3.25), at_y: +(opt.at || 1090) },
  hook: (opt.hook || (many ? 'I MODELED|EVERY PIECE' : 'THE|' + WORD[saves[0].L].toUpperCase())).split('|'),
  sub: opt.sub || 'in Blender, ' + span,
  outro: { url: 'chesswild.com', line: 'Free chess for everyone', plate: 'mcpuppystudios.com' },
  pieces: groups.map((g, gi) => ({ letter: g.L, word: WORD[g.L].toUpperCase(), tall: HEIGHT[g.L],
    saves: g.saves.map((s, i) => ({ scene: 'res://history/' + gi + '-' + i + '.glb', file: s.base + '.blend', date: s.date, note: s.note })) })) }));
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
fs.writeFileSync(path.join(OUT, name + '.txt'), [
  '⚠ DRAFT: the title and description are yours to write.',
  '',
  'TITLE',
  many ? 'I modeled every piece on our chessboard, save by save #shorts' : `Our ${WORD[saves[0].L]}, save by save · Made in Blender #shorts`,
  '',
  'DESCRIPTION',
  'Oldest first: ' + groups.map((g) => g.saves.map((s) => `${s.base} (${s.date})`).join(' → ')).join(' · ') + '.',
  'Modeled by hand in Blender by McPuppy Studios. Free chess for everyone at chesswild.com · mcpuppystudios.com',
  ''].join('\r\n'));
console.log(`${mp4}  ${secs.toFixed(1)} s · his knocks ${lv.events} · ${lv.lufs} LUFS · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
