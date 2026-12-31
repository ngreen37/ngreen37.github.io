#!/usr/bin/env node
/* history.js — WHAT HE MODELED, SAVE BY SAVE, AS A SHORT (his 12-07). Name saves oldest first: his boards (Chessboard3), his
 * chess pieces (King7, wp_0.1, Chess_Rook1) or a character (Nate_1.3); consecutive saves of one thing are its history. A save
 * may name a clip he animated to play: Nate_1.3:walk2. Ships nothing: it renders in a copy of the board.
 * Run:  npm run history -- Chessboard1 Chessboard2 Chessboard3 Chessboard4 Chessboard5 wp_0.1 pawn4 knight3 wb_01 bishop2 Chess_Rook1 rook1 Queen1 Queen2 Queen3 Queen4 King1 King6 King7
 *       npm run history -- character_0.1 character_0.2 character_0.3 enemy_0.4 Nate_0.5 Nate_0.7 Nate_0.8 Nate_0.9 Nate_1.3:walk2 Nate_1.5:Wave_1 --name "Player X"
 *       npm run history -- Princess_Head01 Princess_Base07 Princess_Base08 Princess_v05 princess1 princess7 princess8 --tall 0.75 --dist 6.5 --at 1300 --hook "MEET|THE DOG"
 *         a dog is long: she stands lower than a king's 1.65 squares, the camera at a king's distance (her snout and tail in
 *         frame side-on), --at 1300 keeps the rim's chesswild.com lettering out. A + starts the next character (… princess8 + dog1)
 *       npm run history -- Checker_0 Checker_2 --wide 0.8 …   a flat one is sized ACROSS, every save as wide: by height,
 *         Checker_1 (Checker_0's width, half as thick) stood twice as wide
 *       … --stills 1,6,13 (frames only)   --name "…"   --hook "I MODELED|ALL OF THIS"   --sub "…"   --title "…"   --line "…" (the outro's, under chesswild.com)
 *       … --pace pace.json: his voice times it (tests/voice.js)   --tree on: a small tree with a star over the hook (his 12-25)
 *       … --intro after --face 180: the end of a time-lapse (tests/timelapse.js): no hook figure, the hook's words hold while
 *         the save falls and turns; --face turns a figure whose front is not Blender's front
 * ⭐ --name ON A CHARACTER IS WHAT HE IS CALLED (his 12-15: "Rename Nate to Player X and re-do the evolution video"): the hook,
 *   the big word and every save's label say it with the save's number ("Player X 0.5"), never his file's name.
 * ⛑ HIS RULE (12-07): "have any python scripted pieces stay out that were done by AI": a save carrying a script, or named for one,
 *   is refused (the May set embeds its build script; Chessboard_Claude1, Chessboard_Script_0, the Ocean boards), and CubeChessboard_3 (his 12-08).
 * ⭐ HIS 12-07 ON QUEEN3, "it's a big difference before the smoothing": an earlier save is shown AS SAVED (his shading, faceted where
 *   he never smoothed); the newest of a piece as the board shows it.
 * ⚠ One scale for a piece's saves made in one stretch (a save he made taller stands taller); one modeled at another scale (his
 *   September pawn, October rook) stands at the piece's height. A character always stands at a king's. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const GAME = process.env.CHECKERTOWN_PROJECT || path.join(os.homedir(), 'Documents', 'checker-town');
const HOME = path.join(os.homedir(), 'Desktop');
// ⚠ Princess (Apr–May) is in neither of his laptop's folders: Princess_* at Personal/Blender's top, princess1–8 in the site's assets/characters
const FOLDERS = [process.env.LAPTOP_DIR || path.join(HOME, 'Blender_Laptop'), path.join(HOME, 'Personal', 'Blender', 'Pieces'), path.join(HOME, 'Personal', 'Blender', 'Characters'),
  path.join(HOME, 'Personal', 'Blender'), path.join(__dirname, '..', 'assets', 'characters')];
const GODOT = process.env.GODOT || path.join(HOME, 'Godot', 'Godot_v4.7-stable_win64_console.exe');
const OUT = process.env.HISTORY_OUT || path.join(os.homedir(), 'Videos', 'ChessWild', 'Making-of', 'Drafts');
const COPY = path.join(os.tmpdir(), 'chesswild-history');
const WORD = { K: 'king', Q: 'queen', B: 'bishop', N: 'knight', R: 'rook', P: 'pawn' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SAME_SCALE = [0.8, 1.25];    // a save this near its newest's height was modeled at the same scale
const BAKE = 2048;                 // his boards' wood: a square is ~195 px of it, more than the video shows
const GEN = fs.readFileSync(path.join(GAME, 'tests', 'gen_pieces3d.js'), 'utf8');
const table = (name) => Function('return ' + new RegExp('const ' + name + ' = (\\{[^}]*\\})').exec(GEN)[1])();
const HEIGHT = table('HEIGHT');
const TURN = table('TURN');
const OUTWARD = table('OUTWARD');
const MEASURE = `import bpy, hashlib
from mathutils import Vector
ob = bpy.context.view_layer.objects.active
if ob and ob.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')
pal = bpy.data.collections.get("Palette")
skip = set(pal.objects) if pal else set()
ms = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render and o not in skip]
lo, hi, pts, box = 1e9, -1e9, [], []
for o in ms:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo, hi = min(lo, w.z), max(hi, w.z)
        box.append(w)
    pts += [o.matrix_world @ v.co for v in o.data.vertices]
# the SHAPE, wherever it stands: King1 is Queen2 moved
mn = [min(p[i] for p in pts) for i in range(3)] if pts else [0, 0, 0]
faces = [p for o in ms for p in o.data.polygons]
print("RAW %.5f" % (hi - lo))
print("WIDE %.5f" % max(max(p[i] for p in box) - min(p[i] for p in box) for i in (0, 1)))
print("TEXTS %d" % len(bpy.data.texts))
print("SIG " + hashlib.md5(str(sorted(tuple(round(p[i] - mn[i], 4) for i in range(3)) for p in pts)).encode()).hexdigest())
smooth = any(md.type == 'NODES' and 'smooth' in md.name.lower() for o in ms for md in o.modifiers)
print("SMOOTH %d" % (smooth or sum(p.use_smooth for p in faces) * 2 > len(faces)))
print("MATS %d" % len({m.name for o in ms for m in o.data.materials if m and m.name != 'Material'}))
print("ARM %d" % sum(1 for o in bpy.context.scene.objects if o.type == 'ARMATURE'))`;
// his first board has no material at all: Blender shows it gray, and the bake needs one. ⚠ Blender's own 0.8 bakes near-WHITE
// under the board's lamp
const GRAY = "import bpy\nfor o in bpy.context.scene.objects:\n    if o.type == 'MESH' and len(o.data.materials) == 0:\n        m = bpy.data.materials.new('Default')\n" +
  "        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.45, 0.45, 0.45, 1.0)\n        o.data.materials.append(m)";

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) if (fs.existsSync(path.join(base, v, 'blender.exe'))) return path.join(base, v, 'blender.exe');
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}
/** <want>.blend in the first of FOLDERS that has it, at its top or in a folder under it (12-09: Blender_Laptop went into
 *  People/, Chess_Pieces/ and the rest). ⚠ Two of one name under one folder is refused: which one he meant is his. */
function findBlend(want) {
  for (const root of FOLDERS) {
    if (!fs.existsSync(root)) continue;
    const hits = [];
    const walk = (d, depth) => {
      let ents = [];
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
      for (const e of ents) {
        if (e.isFile() && e.name.toLowerCase() === want + '.blend') hits.push(path.join(d, e.name));
        else if (e.isDirectory() && depth < 3) walk(path.join(d, e.name), depth + 1);
      }
    };
    walk(root, 0);
    if (hits.length > 1) throw new Error(`${want}.blend is in ${hits.length} places under ${root}: ${hits.join(', ')}`);
    if (hits.length) return hits[0];
  }
  return null;
}
/** King6 → K, Chess_Rook1 → R, his September per-side saves wp_0.1 / bb_01 → P / B; Chessboard3 → a board; else a character. */
function kindOf(base) {
  if (/^chessboard_?\d+(\.\d+)*$/i.test(base)) return 'board';
  const w = /(king|queen|bishop|knight|rook|pawn)/i.exec(base);
  if (w) return Object.keys(WORD).find((k) => WORD[k] === w[1].toLowerCase());
  const s = /^[wb]([kqbnrp])_/i.exec(base);
  return s ? s[1].toUpperCase() : 'figure';
}
/** What a save is called on screen: Queen2 → QUEEN 2, wp_0.1 → PAWN 0.1. */
function called(base, L) {
  const v = /(\d+(?:\.\d+)*)$/.exec(base);
  return (WORD[L] + (v ? ' ' + v[1].replace(/^0+(?=\d)/, '') : '')).toUpperCase();
}
const blend = (blender, file, more, env) => execFileSync(blender, ['-b', file, '--factory-startup'].concat(more), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: Object.assign({}, process.env, env || {}), maxBuffer: 1 << 26 });

const args = process.argv.slice(2);
const opt = {};
const names = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else names.push(args[i]);
}
if (!names.length) throw new Error('name saves, oldest first: npm run history -- King1 King6 King7');
/** What a save is called on screen and in the description: his file's name, or with --name on a character the name and
 *  the save's number (Nate_0.5 → Player X 0.5). */
const shownAs = (s) => {
  if (!(opt.name && s.L === 'figure')) return s.base;
  const v = /(\d+(?:\.\d+)*)$/.exec(s.base);
  return opt.name + (v ? ' ' + v[1] : '');
};
// ⭐ A + between saves starts the next character: the hook names the FIRST and shows its newest (his 12-22 "Find all my dogs, focusing on
// the one I made months ago": Princess, then + dog1)
const cuts = new Set();
names.forEach((n, i) => { if (n === '+') cuts.add(i - cuts.size); });
if (cuts.size && opt.name) throw new Error('--name names one character: leave it off with a +');
const saves = names.filter((n) => n !== '+').map((n) => {
  const [name, clip] = n.split(':');
  const want = name.replace(/\.blend$/i, '').toLowerCase();
  if (/claude|script/i.test(want)) throw new Error(`${name}: named for a script — scripted pieces stay out (his rule, 12-07)`);
  if (want === 'cubechessboard_3') throw new Error(`${name}: made the day of the scripted boards — out (his call, 12-08)`);
  const file = findBlend(want);
  if (!file) throw new Error(name + '.blend is in none of ' + FOLDERS.join(', ') + ', nor in a folder under one');
  const base = path.basename(file, '.blend');
  const when = fs.statSync(file).mtime;
  return { file, base, L: kindOf(base), clip: clip || '', when, date: MONTHS[when.getMonth()] + ' ' + when.getDate() };
});
const t0 = Date.now();

// ⛑ A COPY, NEVER HIS PROJECT: renamed, so nothing it runs writes where his board keeps its own
fs.rmSync(COPY, { recursive: true, force: true });
fs.cpSync(BOARD, COPY, { recursive: true, filter: (src) => !['.git', 'titles', 'pieces', 'pieces2d', 'board', 'data'].includes(path.relative(BOARD, src).split(path.sep)[0]) });
const pg = path.join(COPY, 'project.godot');
fs.writeFileSync(pg, fs.readFileSync(pg, 'utf8').replace(/config\/name="[^"]*"/, 'config/name="chesswild board history"'));
if (!fs.readFileSync(pg, 'utf8').includes('config/name="chesswild board history"')) throw new Error('could not rename the copy');
const dir = path.join(COPY, 'history');
fs.mkdirSync(path.join(dir, 'wood'), { recursive: true });
fs.writeFileSync(path.join(dir, 'wood', '.gdignore'), '');   // ⚠ read off the disk as baked: an import would compress the wood

const blender = findBlender();
const seen = {};
for (const s of saves) {
  const said = blend(blender, s.file, ['--python-expr', MEASURE]);
  const num = (k) => +(new RegExp(k + ' ([\\d.]+)').exec(said) || [0, NaN])[1];
  if (num('TEXTS') !== 0) throw new Error(`${s.base}: carries a Python script — built by code, so it stays out (his rule, 12-07)`);
  Object.assign(s, { raw: num('RAW'), wide: num('WIDE'), smooth: num('SMOOTH') === 1, mats: num('MATS'), arm: num('ARM') > 0, sig: (/SIG (\w+)/.exec(said) || [])[1] });
  if (!(s.raw > 0)) throw new Error(s.base + ': no height measured');
  s.note = '';
  if (WORD[s.L] && seen[s.sig] && seen[s.sig].L !== s.L) s.note = 'SAME AS ' + called(seen[s.sig].base, seen[s.sig].L);
  seen[s.sig] = seen[s.sig] || s;
}
const groups = [];
for (const [i, s] of saves.entries()) {
  if (!groups.length || groups[groups.length - 1].L !== s.L || cuts.has(i)) groups.push({ L: s.L, saves: [] });
  groups[groups.length - 1].saves.push(s);
}
const boards = [];
const parts = [];
for (const g of groups) {
  const gi = groups.indexOf(g);
  const last = g.saves[g.saves.length - 1];
  if (g.L === 'board') {
    if (boards.length || gi !== 0) throw new Error('the boards come first, all together');
    for (const s of g.saves) {
      // ⚠ a copy: Blender never opens his own file here
      const at = path.join(dir, 'wood', String(boards.length));
      fs.mkdirSync(at, { recursive: true });
      fs.copyFileSync(s.file, path.join(at, 'board.blend'));
      const said = blend(blender, path.join(at, 'board.blend'), ['--python-expr', GRAY, '--python', path.join(__dirname, 'blender-board.py'), '--', at, String(BAKE)]);
      const line = (/^BOARD_(OK|FAIL) .*$/m.exec(said) || ['BOARD_FAIL no word from Blender'])[0];
      if (!line.startsWith('BOARD_OK')) throw new Error(s.base + ': ' + line);
      boards.push({ top: path.join(at, 'top.jpg').replace(/\\/g, '/'), edge: path.join(at, 'edge.jpg').replace(/\\/g, '/'), file: s.base + '.blend', date: s.date });
      console.log(`  ${s.base.padEnd(14)} ${s.date.padEnd(6)} board baked`);
    }
    continue;
  }
  const out = [];
  g.saves.forEach((s, i) => {
    s.glb = path.join(dir, gi + '-' + i + '.glb');
    const prev = g.saves[i - 1];
    if (g.L === 'figure') {
      const said = blend(blender, s.file, ['--python', path.join(__dirname, 'blender-export.py'), '--', s.glb]);
      if (!/EXPORTED/.test(said)) throw new Error(s.base + ': no export\n' + said.split('\n').slice(-8).join('\n'));
      const first = (f) => g.saves.find(f) === s;
      s.note = /walk/i.test(s.clip) ? 'WALKS' : /wave/i.test(s.clip) ? 'WAVES' : first((x) => x.arm) ? 'SKELETON' : first((x) => x.mats > 0) ? 'COLOR' : '';
      console.log(`  ${s.base.padEnd(14)} ${s.date.padEnd(6)} his paint${s.arm ? ', his rig' : ''}${s.clip ? ', plays ' + s.clip : ''}${s.note ? ' · ' + s.note : ''}`);
    } else {
      const r = s.raw / last.raw;
      s.same = r >= SAME_SCALE[0] && r <= SAME_SCALE[1];
      s.tall = HEIGHT[g.L] * (s.same ? r : 1);
      // the newest stands as the board shows it (its own export, the knight's carved planes kept); an earlier one as he saved it
      const script = s === last ? path.join(GAME, 'tests', 'blender_glb.py') : path.join(__dirname, 'history-glb.py');
      const said = blend(blender, s.file, ['--python', script, '--', s.glb, s.tall.toFixed(4), String(TURN[g.L] || 0)], { PIECE_OUTWARD: OUTWARD[g.L] ? '1' : '' });
      const line = (said.match(/GLB_(OK|FAIL)[^\n]*/) || ['GLB_FAIL no word from Blender'])[0];
      if (!line.startsWith('GLB_OK')) throw new Error(s.base + ': ' + line);
      if (s === last && prev && prev.same) {
        const grew = Math.round((s.raw / prev.raw - 1) * 100);
        if (Math.abs(grew) >= 3) s.note = Math.abs(grew) + '% ' + (grew > 0 ? 'TALLER' : 'SHORTER');
        else if (prev.sig === s.sig && s.smooth && !prev.smooth) s.note = 'SMOOTHED';
      }
      if (prev && prev.sig === s.sig && prev.smooth === s.smooth) console.log(`  ⚠ ${s.base} looks just like ${prev.base}`);
      console.log(`  ${s.base.padEnd(14)} ${s.date.padEnd(6)} ${(/tris=(\d+)/.exec(line) || [0, '?'])[1].padStart(5)} tris · ${s.tall.toFixed(3)} tall` +
        ` · ${s === last ? 'as the board shows it' : 'as saved, ' + (s.smooth ? 'smooth' : 'faceted')}` +
        `${s.same ? '' : ' (modeled at another scale)'}${s.note ? ' · ' + s.note : ''}`);
    }
    out.push({ scene: 'res://history/' + gi + '-' + i + '.glb', file: shownAs(s) + (g.L === 'figure' && opt.name ? '' : '.blend'),
      date: s.date, note: s.note, clip: s.clip });
  });
  const word = g.L === 'figure' ? (opt.name || last.base.replace(/[_ ]?\d+(\.\d+)*$/, '')).toUpperCase() : WORD[g.L].toUpperCase();
  const wide = g.L === 'figure' && opt.wide ? +opt.wide : 0;
  parts.push({ letter: g.L === 'figure' ? '' : g.L, word, wide, saves: out,
    tall: g.L === 'figure' ? (wide ? wide * last.raw / last.wide : +(opt.tall || HEIGHT.K)) : HEIGHT[g.L] });
}
if (!parts.length) throw new Error('name a piece or a character to stand on the board');

// ⭐ --pace pace.json (tests/voice.js, from his voice): { open, wipes, drops, end }, the video's seconds
let pace;
if (opt.pace) {
  pace = JSON.parse(fs.readFileSync(opt.pace, 'utf8'));
  const n = parts.reduce((k, p) => k + p.saves.length, 0);
  const up = (a) => a.every((x, i) => i === 0 || x > a[i - 1]);
  const bad = !(pace.open >= 0.8) ? 'open' : boards.length && (pace.wipes || []).length !== boards.length - 1 ? `wipes (${boards.length - 1} for ${boards.length} boards)`
    : (pace.drops || []).length !== n ? `drops (${n}, one a save)` : !up([...(pace.wipes || []), ...pace.drops, pace.end]) ? 'order: every time after the one before'
    : pace.drops.some((x, i) => (i + 1 < n ? pace.drops[i + 1] : pace.end) - x < 0.8) ? 'a save held under 0.8 s' : '';
  if (bad) throw new Error('--pace: ' + bad);
}
const stills = opt.stills ? opt.stills.split(',').map(Number) : [];
const silent = path.join(dir, 'silent.mp4');
const thumb = path.join(dir, 'thumb.png');
const figure = parts.every((p) => p.letter === '');
const times = (figure ? groups[0].saves : saves).map((s) => s.when);
const fmt = (d) => MONTHS[d.getMonth()] + ' ' + d.getDate();
const span = [...new Set([Math.min(...times), Math.max(...times)].map((t) => fmt(new Date(t))))].join(' – ');
const intro = opt.intro || (figure ? 'last' : 'set');
if (!['set', 'last', 'after'].includes(intro) || (intro !== 'set') !== figure) throw new Error(`--intro ${intro}: set for pieces, last or after for a character`);
const name = opt.name || (figure ? parts[0].word[0] + parts[0].word.slice(1).toLowerCase() : 'Every Piece');
const hook = opt.hook || (figure ? 'MEET|' + parts[0].word : boards.length ? 'I MODELED|ALL OF THIS' : 'I MODELED|EVERY PIECE');
fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ dir: dir.replace(/\\/g, '/'), out: silent.replace(/\\/g, '/'), thumb: thumb.replace(/\\/g, '/'),
  fps: 30, stills, shot: { pitch: +(opt.pitch || 20), dist: +(opt.dist || 3.25), at_y: +(opt.at || 1090) },
  intro, face: +(opt.face || 0), hook: hook.split('|'), sub: opt.sub || 'in Blender, ' + span, tree: opt.tree === 'on',
  outro: { url: 'chesswild.com', line: opt.line || 'Free chess for everyone', plate: 'mcpuppystudios.com' }, boards, groups: parts, pace }));
fs.copyFileSync(path.join(__dirname, 'history.gd'), path.join(dir, 'history.gd'));

execFileSync(GODOT, ['--headless', '--path', COPY, '--import'], { stdio: 'ignore', timeout: 300000 });
const ran = execFileSync(GODOT, ['--path', COPY, '--rendering-method', 'forward_plus', '--resolution', '540x960', '--script', 'res://history/history.gd'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 1200000 });
const done = /HISTORY (\d+) frames ([\d.]+) s/.exec(ran);
if (!done) throw new Error('the board recorded nothing:\n' + ran.split('\n').slice(-15).join('\n'));
if (stills.length) {
  console.log(`stills → ${dir} (${done[2]} s planned)`);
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
  opt.title ? opt.title : figure ? `Meet ${name}: how I made him in Blender, save by save #shorts`
    : boards.length ? 'I modeled our chessboard and every piece, save by save #shorts' : 'I modeled every piece on our chessboard, save by save #shorts',
  '',
  'DESCRIPTION',
  'Oldest first: ' + groups.map((g) => g.saves.map((s) => `${shownAs(s)} (${s.date})`).join(' → ')).join(' · ') + '.',
  'Modeled by hand in Blender by McPuppy Studios. Free chess for everyone at chesswild.com · mcpuppystudios.com',
  ''].join('\r\n'));
console.log(`${mp4}  ${secs.toFixed(1)} s · his knocks ${lv.events} · ${lv.lufs} LUFS · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
