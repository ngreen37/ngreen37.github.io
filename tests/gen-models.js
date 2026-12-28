/* gen-models.js — Blender saves → web models.  Run:  npm run gen:models
 * For each row in MODELS, takes the highest-numbered save (Altar_2 beats Altar_1) from
 * BLEND_DIR (default ~/Desktop/Blender_Laptop) and exports it to GLB through headless Blender.
 * A row with `godot` drops the same GLB into the Checker Town project as well — Godot imports
 * it unchanged, so one export serves the web page and the game.
 * Names after the command export only those rows:  npm run gen:models -- Fridge Rug
 * --list prints the save each row would take and exports nothing:  npm run gen:models -- --list
 * Overrides: BLEND_DIR=…  BLENDER=path/to/blender.exe  CHECKERTOWN_PROJECT=… */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BLEND_DIR = process.env.BLEND_DIR || path.join(os.homedir(), 'Desktop', 'Blender_Laptop');

// ⚠ `godot` is a path inside the Checker Town project. The private mirror gets the same copy:
// that folder is what a clean checkout of the game is rebuilt from, so a model living only in
// Documents/ is a model the next rebuild loses.
const MODELS = [
  { name: 'Altar', out: 'assets/models/gambit-altar.glb' },
  // `godot` is the path inside the game: its models live in art/ (2026-10-19).
  // `smooth`: exported as the chess pieces are (his 11-24 size review), edges sharper than this many degrees kept crisp —
  // 20 holds the checker's sawtooth rim, which the pieces' 30 softened (blender-export.py)
  { name: 'Checker', out: 'assets/models/checker.glb', godot: 'art/checker.glb', smooth: 20 },
  // no `out` since 11-24 (his size review): no page loaded the site's 172 KB copy
  { name: 'Nate', godot: 'art/nate.glb' },
  // ⭐ NO `out`: furniture for his checker, and nothing on the site shows it.
  { name: 'Fridge', godot: 'art/fridge.glb' },
  { name: 'Rug', godot: 'art/rug.glb' },
  // ⭐ HIS DOG (12-26), drawn once into a picture for the stray DogBook.MODEL names. `still`: the pose he leaves it in is
  // the model, so a dog rigged and posed to sit is exported sitting (blender-export.py)
  // `also`: his file's own spelling (12-27: Dogs/Daschund_1.blend), so he never renames a save for this script
  { name: 'Dachshund', also: ['Daschund'], godot: 'art/dachshund.glb', still: true },
];

const CT_PROJECT = process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town';

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^Blender \d/.test(d)) : [];
  vers.sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)));
  for (const v of vers) {
    const exe = path.join(base, v, 'blender.exe');
    if (fs.existsSync(exe)) return exe;
  }
  throw new Error('Blender not found — set BLENDER=path/to/blender.exe');
}

// ⛑ HIS SAVES ARE IN SUBFOLDERS (People/, Dogs/, House_Items/… since 12-09), so every folder is read. Until 12-26 only
// the top one was, and no row found a save: his Fridge_2–6 (12-20) never left Blender.
function blends(dir) {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.isDirectory()) out.push(...blends(path.join(dir, d.name)));
    else if (/\.blend$/i.test(d.name)) out.push(path.join(dir, d.name));
  }
  return out;
}

// ⚠⚠ THE VERSION IS DOTTED, NOT DECIMAL. He counts 0.9 → 0.10 the way software does, and
// parseFloat read that as 0.1 — so Nate_0.10.blend lost to Nate_0.9.blend and his newest save
// silently never shipped. Compare segment by segment; mtime only breaks a true tie.
// ⚠ THE UNDERSCORE IS OPTIONAL: his pieces are Queen3, his props Fridge_6.
function newestSave(name, also) {
  const re = new RegExp('^(?:' + [name].concat(also || []).join('|') + ')(?:_?(\\d+(?:\\.\\d+)*))?\\.blend$', 'i');
  const ver = (v) => (v || '0').split('.').map(Number);
  const cmp = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (b[i] || 0) - (a[i] || 0);
      if (d) return d;
    }
    return 0;
  };
  const hits = blends(BLEND_DIR)
    .map(p => ({ p, m: path.basename(p).match(re) })).filter(x => x.m)
    .map(x => ({ p: x.p, v: ver(x.m[1]), t: fs.statSync(x.p).mtimeMs }))
    .sort((a, b) => cmp(a.v, b.v) || b.t - a.t);
  return hits.length ? hits[0].p : null;
}


// the same bytes, in the place Godot imports from. A missing project is a note and not a
// failure: this script has to run on a machine that has no Checker Town checked out.
function toGodot(out, rel) {
  const notes = [];
  for (const [label, dir] of [['project', CT_PROJECT]]) {
    if (!fs.existsSync(dir)) { notes.push(`(no ${label} at ${dir})`); continue; }
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(out, dest);
    notes.push(`→ ${label}/${rel}`);
  }
  return notes.join('  ');
}

// ⚠⚠ A FULL RUN REWRITES nate.glb, and test:town then fails until people_idle.png is re-baked —
// so a new prop is exported by name.
const only = process.argv.slice(2).filter(a => !a.startsWith('--')).map(a => a.toLowerCase());
const unknown = only.filter(a => !MODELS.some(m => m.name.toLowerCase() === a));
if (unknown.length) { console.error(`✗ no row named ${unknown.join(', ')}`); process.exit(1); }

if (process.argv.includes('--list')) {
  for (const m of MODELS) {
    if (only.length && !only.includes(m.name.toLowerCase())) continue;
    const src = newestSave(m.name, m.also);
    console.log(`${m.name}: ${src ? path.relative(BLEND_DIR, src) : 'no save yet'}`);
  }
  process.exit(0);
}

const blender = findBlender();
let failed = 0;
for (const m of MODELS) {
  if (only.length && !only.includes(m.name.toLowerCase())) continue;
  const src = newestSave(m.name, m.also);
  if (!src) { console.error(`✗ ${m.name}: no ${m.name}_N.blend in ${BLEND_DIR}`); failed++; continue; }
  const out = m.out ? path.join(ROOT, m.out) : path.join(os.tmpdir(), 'gen-models-' + path.basename(m.godot));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const log = execFileSync(blender, ['-b', src, '--factory-startup', '--python',
    path.join(__dirname, 'blender-export.py'), '--', out, ...(m.smooth ? [String(m.smooth)] : []), ...(m.still ? ['still'] : [])],
    { encoding: 'utf8' });
  const line = (log.match(/^EXPORTED .*$/m) || [''])[0];
  // a bad export still exits 0 — Blender only prints the traceback
  if (!line || !fs.existsSync(out)) { console.error(`✗ ${m.name}: export failed\n${log.slice(-1500)}`); failed++; continue; }
  const also = m.godot ? '\n    ' + toGodot(out, m.godot) : '';
  const smoothed = (log.match(/^SMOOTHED (.*)$/m) || ['', ''])[1];
  const froze = (log.match(/^FROZE (.*)$/m) || ['', ''])[1];
  console.log(`✓ ${path.basename(src)} → ${m.out || 'the game only'} (${(fs.statSync(out).size / 1024).toFixed(1)} KB) ${line.split(' ').slice(2).join(' ')}${smoothed ? '  smooth, ' + smoothed : ''}${froze ? '  posed as saved: ' + froze : ''}${also}`);
}
process.exit(failed ? 1 : 0);
