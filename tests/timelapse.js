#!/usr/bin/env node
/* timelapse.js — HIS SCREEN RECORDINGS AS A SHORT (his 12-21: "Can you time-lapse them? ... At the end put the fridge on the
 * chessboard like you did with the Meet Player X video, for continuity, and do the knocking chess piece sound that ends most
 * videos"). The build sped up with the still stretches cut, one stretch at real speed to end it, then his save falls onto e1
 * on his knock (history.js --intro after). The band over the build is the board's own frame 0, so the cut keeps it.
 * Run:  npm run timelapse -- "2026-12-20 20-43-19" "2026-12-20 21-39-59" --save Fridge_6 --face 180 --real "2@11:11-11:20.5"
 *       … --hook "BUILDING|A FRIDGE"  --secs 38 (the fast part)  --x 790,715 (each raw's crop center, in its pixels)  --name Fridge */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const HOME = os.homedir();
const RAW = [path.join(HOME, 'OneDrive', 'Blender_Laptop', 'Raw_Recordings'), path.join(HOME, 'Videos', 'ChessWild', 'Making-of', 'Raw')];
const OUT = process.env.TIMELAPSE_OUT || path.join(HOME, 'Videos', 'ChessWild', 'Making-of', 'Drafts');
const WORK = path.join(os.tmpdir(), 'chesswild-timelapse');
const SOUNDS = path.join(os.tmpdir(), 'chesswild-history', 'history', 'sounds.json');   // history.js writes it there
const W = 1080, H = 1920, FPS = 30;
const STEP = 0.5;      // activity: frames this far apart compared at 480x270…
const ACTIVE = 100;    // …more changed pixels than this is work (his cursor alone moves ~50)
const IDLE = 5;        // a still stretch this long is cut, but for PAD at each end
const PAD = 1;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const args = process.argv.slice(2);
const opt = {};
const raws = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else raws.push(args[i]);
}
if (!raws.length || !opt.save) throw new Error('npm run timelapse -- "<raw>" … --save <his save> [--real "N@m:ss-m:ss"]');

function find(a) {
  if (fs.existsSync(a)) return path.resolve(a);
  for (const d of RAW) {
    const p = path.join(d, a.replace(/\.mp4$/i, '') + '.mp4');
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`${a}: not a file, nor in ${RAW.join(' or ')}`);
}
const probe = (f) => {
  const [w, h, d] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration',
    '-of', 'csv=p=0:s=,', f], { encoding: 'utf8' }).trim().split(/[,\r\n]+/).map(Number);
  return { w, h, secs: d };
};
const secsOf = (s) => s.split(':').reduce((t, x) => t * 60 + Number(x), 0);
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Changed pixels between frames STEP apart, one count a step; cached by the raw's name and size. */
function activity(file) {
  const cache = path.join(WORK, `${path.basename(file, '.mp4')}.${fs.statSync(file).size}.json`);
  if (fs.existsSync(cache)) return Promise.resolve(JSON.parse(fs.readFileSync(cache, 'utf8')));
  const w = 480, h = 270, n = w * h;
  return new Promise((ok, fail) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${1 / STEP},scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-']);
    const counts = [];
    let buf = Buffer.alloc(0), prev = null;
    ff.stdout.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= n) {
        const f = buf.subarray(0, n);
        if (prev) {
          let c = 0;
          for (let i = 0; i < n; i++) if (Math.abs(f[i] - prev[i]) > 10) c++;
          counts.push(c);
        }
        prev = Buffer.from(f);
        buf = buf.subarray(n);
      }
    });
    ff.on('close', (code) => {
      if (code) return fail(new Error(`${file}: ffmpeg stopped (${code}) measuring it`));
      fs.writeFileSync(cache, JSON.stringify(counts));
      ok(counts);
    });
  });
}
/** What of one raw is shown, as [from, to] in its seconds: every step that changed, and still stretches under IDLE. */
function kept(counts) {
  const on = counts.map(() => true);
  for (let i = 0; i < counts.length;) {
    let j = i;
    while (j < counts.length && (counts[j] > ACTIVE) === (counts[i] > ACTIVE)) j++;
    if (counts[i] <= ACTIVE && j - i >= IDLE / STEP) for (let k = i + PAD / STEP; k < j - PAD / STEP; k++) on[k] = false;
    i = j;
  }
  const out = [];
  on.forEach((v, k) => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last && last[1] === k * STEP) last[1] = (k + 1) * STEP;
    else out.push([k * STEP, (k + 1) * STEP]);
  });
  return out;
}

(async () => {
  const t0 = Date.now();
  fs.mkdirSync(WORK, { recursive: true });
  const files = raws.map(find);
  const info = files.map(probe);
  const xs = String(opt.x || '').split(',').filter(Boolean).map(Number);
  const real = opt.real ? /^(\d+)@([\d:.]+)-([\d:.]+)$/.exec(opt.real) : null;
  if (opt.real && !real) throw new Error(`--real ${opt.real}: N@m:ss-m:ss, N counting the raws from 1`);
  const cut = real ? { raw: +real[1] - 1, from: secsOf(real[2]), to: secsOf(real[3]) } : null;
  if (cut && (cut.raw !== files.length - 1 || !(cut.from < cut.to) || cut.to > info[cut.raw].secs)) {
    throw new Error(`--real ${opt.real}: a stretch of the LAST raw, inside its ${clock(info[files.length - 1].secs)}: it ends the time-lapse`);
  }
  console.log('measuring what changes on screen (cached after the first run)…');
  const counts = await Promise.all(files.map(activity));
  const fast = counts.map((c, i) => kept(c)
    .map(([a, b]) => [a, cut && i === cut.raw ? Math.min(b, cut.from) : b]).filter(([a, b]) => b - a > 0.01));
  const shown = fast.map((r) => r.reduce((s, [a, b]) => s + b - a, 0));
  const total = shown.reduce((s, x) => s + x, 0);
  const k = Math.max(1, total / +(opt.secs || 38));
  files.forEach((f, i) => console.log(`  ${path.basename(f)}  ${clock(info[i].secs)} recorded · ${clock(shown[i])} kept in ${fast[i].length} stretches`));

  const save = opt.save.replace(/\.blend$/i, '');
  const name = opt.name || save.replace(/[_ ]?\d+(\.\d+)*$/, '');
  const days = [...new Set(files.map((f, i) => {
    const m = /(\d{4})-(\d{2})-(\d{2})/.exec(path.basename(f));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : fs.statSync(f).mtime;
    return MONTHS[d.getMonth()] + ' ' + d.getDate();
  }))];
  const hook = opt.hook || 'BUILDING|A ' + name.toUpperCase();
  const sub = opt.sub || 'in Blender, ' + days.join(' – ');

  // the board's part first: its frame 0 is the band the build plays under
  const board = path.join(WORK, 'board');
  fs.rmSync(board, { recursive: true, force: true });
  execFileSync(process.execPath, [path.join(__dirname, 'history.js'), save, '--name', name, '--intro', 'after', '--face', String(+(opt.face || 0)),
    '--hook', hook, '--sub', sub], { stdio: 'inherit', env: Object.assign({}, process.env, { HISTORY_OUT: board }) });
  const end = path.join(board, name + '.mp4');
  const frame0 = path.join(board, name + '.png');
  // the cover: just after his save lands, a quarter turn from its front (the Fridge's front hid its floating doors)
  const landed = JSON.parse(fs.readFileSync(SOUNDS, 'utf8')).events.find((e) => e.kind === 'knock').t;
  const gray = execFileSync('ffmpeg', ['-v', 'error', '-i', frame0, '-vf', 'format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
  let top = 0;
  while (top < H && gray[top * W + 8] < 40 && gray[top * W + W - 9] < 40) top++;
  const band = top & ~1;
  if (band < 300 || band > 900) throw new Error(`the board's far edge is ${top} px down its frame 0: expected sky above it`);
  const bandPng = path.join(WORK, 'band.png');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', frame0, '-vf', `crop=${W}:${band}:0:0`, bandPng]);

  // ⚠ a crop as tall as the raw, as wide as fills the frame under the band: an odd size breaks yuv420p
  const graph = [];
  const ins = [];
  const crop = (i) => {
    const r = info[i], cw = Math.round(r.h * W / (H - band) / 2) * 2, x = Math.max(0, Math.min(r.w - cw, Math.round((xs[i] || xs[0] || r.w * 0.41) - cw / 2)));
    return `crop=${cw}:${r.h}:${x}:0,scale=${W}:${H - band}:flags=lanczos,setsar=1`;
  };
  files.forEach((f, i) => {
    ins.push('-i', f);
    const pick = fast[i].map(([a, b]) => `between(t,${a},${b})`).join('+');
    graph.push(`[${i}:v]select='${pick}',setpts=N/(${FPS}*${k.toFixed(4)})/TB,fps=${FPS},${crop(i)}[f${i}]`);
  });
  let parts = files.map((f, i) => `[f${i}]`).join('');
  if (cut) {
    ins.push('-ss', String(cut.from), '-to', String(cut.to), '-i', files[cut.raw]);
    graph.push(`[${files.length}:v]setpts=PTS-STARTPTS,fps=${FPS},${crop(cut.raw)}[real]`);
    parts += '[real]';
  }
  ins.push('-loop', '1', '-i', bandPng);
  const n = files.length + (cut ? 1 : 0);
  graph.push(`${parts}concat=n=${n}:v=1:a=0,pad=${W}:${H}:0:${band}[tl]`, `[tl][${n}:v]overlay=0:0:shortest=1,format=yuv420p[v]`);
  const script = path.join(WORK, 'graph.txt');
  fs.writeFileSync(script, graph.join(';\n'));
  const tl = path.join(WORK, 'timelapse.mp4');
  console.log(`time-lapse: ${clock(total)} at ${k.toFixed(1)}x${cut ? ` + ${(cut.to - cut.from).toFixed(1)} s at real speed` : ''}…`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...ins, '-/filter_complex', script, '-map', '[v]', '-r', String(FPS), '-c:v', 'libx264',
    '-preset', 'medium', '-crf', '18', '-an', tl], { stdio: 'inherit' });

  // the build is silent: his knock is the board's
  const len = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
  const a = len(tl), b = len(end);
  fs.mkdirSync(OUT, { recursive: true });
  const title = `${name} - Time-lapse`;
  const mp4 = path.join(OUT, title + '.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', tl, '-i', end, '-filter_complex',
    `[0:v]setsar=1[a];[1:v]setsar=1[b];[a][b]concat=n=2:v=1:a=0[v];anullsrc=r=48000:cl=stereo,atrim=duration=${a.toFixed(3)}[s];[s][1:a]concat=n=2:v=0:a=1[o]`,
    '-map', '[v]', '-map', '[o]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', mp4]);
  const secs = len(mp4);
  if (Math.abs(secs - a - b) > 0.2) throw new Error(`${mp4} is ${secs.toFixed(2)} s: the parts are ${a.toFixed(2)} + ${b.toFixed(2)}`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', (a + landed + 0.55).toFixed(2), '-i', mp4, '-frames:v', '1', path.join(OUT, title + '.png')]);
  fs.writeFileSync(path.join(OUT, title + '.txt'), [
    '⚠ DRAFT: the title and description are yours to write.',
    '',
    'TITLE',
    opt.title || `ChessWild - ${name} Build #chess #animation`,
    '',
    'DESCRIPTION',
    `${Math.round(info.reduce((s, r) => s + r.secs, 0) / 60)} minutes in Blender (${days.join(' – ')}), sped up; then ${save} on our chessboard.`,
    'Modeled by hand in Blender by McPuppy Studios. Free chess for everyone at chesswild.com · mcpuppystudios.com',
    ''].join('\r\n'));
  console.log(`${mp4}  ${secs.toFixed(1)} s (the build ${a.toFixed(1)} s, the board ${b.toFixed(1)} s) · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
})().catch((e) => { console.error(e.message); process.exit(1); });
