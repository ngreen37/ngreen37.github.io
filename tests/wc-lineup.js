#!/usr/bin/env node
/* wc-lineup.js — THE LINE-UP (his 12-02, #2 of the ten): his six pieces in rows on the video's own board, under the
 * video's camera at rest, white and black, each on a light and a dark square. One picture: the pieces the videos use NOW
 * over his NEWEST saves, at the size a phone shows them. Ships nothing: it works in a copy of the board.
 * Run:  npm run wc:lineup                     each piece whose newest save is not the approved one
 *       npm run wc:lineup -- King7 Queen4      these saves
 *       npm run wc:lineup -- King7 --K 1.60    …the king at that height (the export sizes every piece to the table)
 * Out:  OneDrive/ChessWild/lineup/lineup-<saves>.png, and each save's faces, size and shading against the approved one. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const GAME = process.env.CHECKERTOWN_PROJECT || path.join(os.homedir(), 'Documents', 'checker-town');
const LAPTOP = process.env.LAPTOP_DIR || path.join(os.homedir(), 'Desktop', 'Blender_Laptop');
const GODOT = process.env.GODOT || path.join(os.homedir(), 'Desktop', 'Godot', 'Godot_v4.7-stable_win64_console.exe');
const OUT = process.env.LINEUP_OUT || path.join(os.homedir(), 'OneDrive', 'ChessWild', 'lineup');
const COPY = path.join(os.tmpdir(), 'chesswild-lineup');
const WORD = { K: 'king', Q: 'queen', B: 'bishop', N: 'knight', R: 'rook', P: 'pawn' };
// ⭐ READ FROM THE GAME'S GENERATOR, never copied: heights, turns, the pieces turned outward and what is approved are what
// shipping would use, so the line-up shows what shipping would make.
const GEN = fs.readFileSync(path.join(GAME, 'tests', 'gen_pieces3d.js'), 'utf8');
function table(name) {
  const m = new RegExp('const ' + name + ' = (\\{[^}]*\\})').exec(GEN);
  if (!m) throw new Error('no ' + name + ' in the game\'s tests/gen_pieces3d.js');
  return Function('return ' + m[1])();
}
const HEIGHT = table('HEIGHT');
const TURN = table('TURN');
const OUTWARD = table('OUTWARD');
const APPROVED = table('APPROVED');

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) if (fs.existsSync(path.join(base, v, 'blender.exe'))) return path.join(base, v, 'blender.exe');
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}

/** A save's piece and version: King7 → { L: 'K', v: [7] }. ⚠ The version is DOTTED (Nate_0.10 is after 0.9). */
function save(name) {
  const m = /^(king|queen|bishop|knight|rook|pawn)_?(\d+(?:\.\d+)*)$/i.exec(name);
  return m ? { name, L: Object.keys(WORD).find((k) => WORD[k] === m[1].toLowerCase()), v: m[2].split('.').map(Number) } : null;
}
function newer(a, b) {
  for (let i = 0; i < Math.max(a.v.length, b.v.length); i++) {
    const d = (a.v[i] || 0) - (b.v[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

/** What a .glb carries: triangles, file size, the download (GitHub Pages gzips a .glb), and whether it is smooth — a
 * faceted mesh keeps about two vertices per triangle, a smooth one shares them. */
function glbFacts(f) {
  const b = fs.readFileSync(f);
  const j = JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  let v = 0;
  let t = 0;
  for (const m of j.meshes || []) {
    for (const p of m.primitives) {
      v += j.accessors[p.attributes.POSITION].count;
      t += p.indices != null ? j.accessors[p.indices].count / 3 : 0;
    }
  }
  return { tris: t, kb: b.length / 1024, gz: zlib.gzipSync(b).length / 1024, smooth: v / t < 1.4, clips: (j.animations || []).length };
}

const t0 = Date.now();
const args = process.argv.slice(2);
const tall = {};
const named = [];
for (let i = 0; i < args.length; i++) {
  const h = /^--([KQBNRP])$/i.exec(args[i]);
  if (h) tall[h[1].toUpperCase()] = parseFloat(args[++i]);
  else named.push(args[i].replace(/\.blend$/i, ''));
}
const onDisk = fs.readdirSync(LAPTOP).filter((f) => /\.blend$/i.test(f)).map((f) => save(f.slice(0, -6))).filter(Boolean);
const picks = {};
for (const n of named) {
  const s = onDisk.find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (!s) throw new Error(n + '.blend is not in ' + LAPTOP);
  picks[s.L] = s.name;
}
if (!named.length) {
  for (const L of Object.keys(WORD)) {
    const newest = onDisk.filter((s) => s.L === L).reduce((a, s) => (!a || newer(s, a) ? s : a), null);
    if (newest && newest.name.toLowerCase() !== String(APPROVED[L] || '').toLowerCase()) picks[L] = newest.name;
  }
}
for (const L of Object.keys(tall)) {
  if (!picks[L] && APPROVED[L]) picks[L] = APPROVED[L];
}

// ⛑ A COPY, NEVER HIS PROJECT: renamed, so nothing it runs writes where his board keeps its own
fs.rmSync(COPY, { recursive: true, force: true });
fs.cpSync(BOARD, COPY, { recursive: true, filter: (src) => !['.git', 'titles', 'pieces', 'pieces2d', 'board', 'data'].includes(path.relative(BOARD, src).split(path.sep)[0]) });
const pg = path.join(COPY, 'project.godot');
const project = fs.readFileSync(pg, 'utf8').replace(/config\/name="[^"]*"/, 'config/name="chesswild board lineup"');
if (!project.includes('config/name="chesswild board lineup"')) throw new Error('could not rename the copy');
fs.writeFileSync(pg, project);
fs.mkdirSync(path.join(COPY, 'lineup', 'shots'), { recursive: true });

const blender = Object.keys(picks).length ? findBlender() : null;
const scenes = {};
const lines = [];
for (const L of Object.keys(picks)) {
  const h = tall[L] || HEIGHT[L];
  const glb = path.join(COPY, 'lineup', L + '.glb');
  const said = execFileSync(blender, ['-b', path.join(LAPTOP, picks[L] + '.blend'), '--factory-startup', '--python',
    path.join(GAME, 'tests', 'blender_glb.py'), '--', glb, String(h), String(TURN[L] || 0)],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PIECE_OUTWARD: OUTWARD[L] ? '1' : '' }) });
  const line = (said.match(/GLB_(OK|FAIL)[^\n]*/) || ['GLB_FAIL no word from Blender'])[0];
  if (!line.startsWith('GLB_OK')) throw new Error(picks[L] + ': ' + line);
  scenes[L] = 'res://lineup/' + L + '.glb';
  const a = glbFacts(glb);
  const b = glbFacts(path.join(BOARD, 'pieces3d', L + '.glb'));
  const k = (x) => x.toFixed(0);
  lines.push(`${picks[L].padEnd(8)} ${a.tris.toLocaleString()} tris (${APPROVED[L]} ${b.tris.toLocaleString()}) · ${k(a.kb)} KB, ` +
    `${k(a.gz)} KB download (${k(b.kb)}, ${k(b.gz)}) · ${a.smooth ? 'smooth' : 'faceted'} (${b.smooth ? 'smooth' : 'faceted'}) · ` +
    `${a.clips ? a.clips + ' clip(s)' : 'no clips'} · ${h.toFixed(2)} tall (table ${HEIGHT[L].toFixed(2)})` + (/over the/.test(line) ? '  ⚠ over budget' : ''));
}
const now = Object.keys(WORD).map((L) => APPROVED[L]).filter(Boolean).join(' · ');
const panels = [{ title: 'NOW · the videos', sub: now, pieces: {} }];
if (Object.keys(scenes).length) {
  panels.push({ title: 'NEW · ' + Object.values(picks).join(' · '),
    sub: Object.keys(picks).map((L) => picks[L] + ' ' + (tall[L] || HEIGHT[L]).toFixed(2) + ' tall').join(' · '), pieces: scenes });
}
const shots = path.join(COPY, 'lineup', 'shots');
fs.writeFileSync(path.join(COPY, 'lineup', 'lineup.json'), JSON.stringify({ out: shots.replace(/\\/g, '/'), panels }));
fs.copyFileSync(path.join(__dirname, 'wc-lineup.gd'), path.join(COPY, 'lineup', 'lineup.gd'));

execFileSync(GODOT, ['--headless', '--path', COPY, '--import'], { stdio: 'ignore', timeout: 300000 });
const ran = execFileSync(GODOT, ['--path', COPY, '--rendering-method', 'forward_plus', '--resolution', '540x960', '--script', 'res://lineup/lineup.gd'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
if (!new RegExp('LINEUP ' + panels.length + ' pictures').test(ran)) throw new Error('the board drew no line-up:\n' + ran.split('\n').slice(-12).join('\n'));

// each picture is the video's whole 1080x1920 frame: keep the board and the words over it, at the size a phone shows them
fs.mkdirSync(OUT, { recursive: true });
const out = path.join(OUT, 'lineup-' + (Object.keys(picks).map((L) => picks[L] + (tall[L] ? '-' + tall[L].toFixed(2) : '')).join('-') || 'now') + '.png');
const ins = [];
panels.forEach((p, i) => ins.push('-i', path.join(shots, `panel-${i}.png`)));
const crop = panels.map((p, i) => `[${i}]crop=1080:860:0:540[c${i}]`).join(';');
const tail = panels.length > 1 ? `;${panels.map((p, i) => `[c${i}]`).join('')}vstack=${panels.length}` : '';
execFileSync('ffmpeg', ['-y', '-v', 'error'].concat(ins, ['-filter_complex', crop + tail].concat(panels.length > 1 ? [] : ['-map', '[c0]']), [out]));

for (const l of lines) console.log('  ' + l);
console.log(`lineup → ${out} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
