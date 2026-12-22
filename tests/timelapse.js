#!/usr/bin/env node
/* timelapse.js — HIS SCREEN RECORDINGS AS A SHORT (his 12-21: "Can you time-lapse them? ... At the end put the fridge on the
 * chessboard like you did with the Meet Player X video, for continuity, and do the knocking chess piece sound that ends most
 * videos"). The build sped up, one stretch at real speed to end it, then his save falls onto e1 on his knock (history.js
 * --intro after), and it ends on four of his knocks. The band over the build is the board's own frame 0, so the cut keeps it.
 * ⭐ HIS NOTES ON THE FIRST CUT (12-21): "The zoom-ins are way too intense and should be mostly cut out, then used sparingly and
 * not as dramatic" · "cut out some of the more repetitive movements". Only what the CROP shows is measured: a stretch where he
 * moves the view is cut, every close-up but the SPARES he worked longest in is cut, and a jump in the picture dissolves.
 * Run:  npm run timelapse -- "2026-12-20 20-43-19" "2026-12-20 21-39-59" --save Fridge_6 --face 180 --real "2@11:07.8-11:12.2"
 *       --drop "1@40:08-42:05" (⚠ a close-up in the Shading workspace: its photo background hides it from the measure)
 *       … --hook "BUILDING|A FRIDGE"  --secs 38 (the fast part)  --x 790,715 (each raw's crop center, in its pixels)  --list */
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
const STEP = 0.5;      // the crop measured every half second, at 480x270…
const ACTIVE = 100;    // …more changed pixels than this is work (his cursor alone moves ~50)
const IDLE = 5;        // a still stretch this long is cut, but for PAD at each end
const PAD = 1;
const BG = 62;         // Blender's viewport gray
const NAV = 0.03;      // background slid over 3% of the view: he moved the view
const CLOSE = 0.65;    // the model over 65% of the view: a close-up
const SPARES = 2, SPARE = 45, SPARE_OUT = 2;   // close-ups kept: the 2 he worked longest in (45 s at least), their least close 2 s
const FLASH = 0.3;     // a shot shorter than this once sped up is cut
const FADE = 0.35;     // the dissolve
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const args = process.argv.slice(2);
const opt = {};
const raws = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--list') opt.list = true;
  else if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else raws.push(args[i]);
}
if (!raws.length || !opt.save) throw new Error('npm run timelapse -- "<raw>" … --save <his save> [--real "N@m:ss-m:ss"] [--drop "N@m:ss-m:ss,…"]');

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
const span = (s, flag) => {
  const m = /^(\d+)@([\d:.]+)-([\d:.]+)$/.exec(s.trim());
  if (!m || !(secsOf(m[2]) < secsOf(m[3]))) throw new Error(`${flag} ${s}: N@m:ss-m:ss, N counting the raws from 1`);
  return { raw: +m[1] - 1, from: secsOf(m[2]), to: secsOf(m[3]) };
};

/** Every STEP of a raw, inside its crop: pixels changed since the last (act), the share of the view the model fills (cov), the
 *  share of background that slid (grid), the Shading workspace up (shade); cached by the raw's name, size and crop. */
function measure(file, r, c) {
  const cache = path.join(WORK, `${path.basename(file, '.mp4')}.${fs.statSync(file).size}.${c.x}+${c.w}.json`);
  if (fs.existsSync(cache)) return Promise.resolve(JSON.parse(fs.readFileSync(cache, 'utf8')));
  const w = 480, h = 270, n = w * h * 3;
  const x0 = Math.round(c.x * w / r.w), x1 = Math.round((c.x + c.w) * w / r.w);
  const [y0, y1, y2] = [85, 800, 960].map((y) => Math.round(y * h / 1080));   // his viewport: under its header, over a tall timeline, over the timeline
  const [tabL, tabS] = [406, 930].map((x) => Math.round(x * w / 1920));      // his top bar's Layout and Shading tabs
  const lit = (f, x) => { let s = 0; for (let y = 2; y < 6; y++) for (let i = x; i < x + 10; i++) s += f[(y * w + i) * 3 + 1]; return s / 40; };
  return new Promise((ok, fail) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${1 / STEP},scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', '-']);
    const m = { act: [], cov: [], grid: [], shade: [] };
    const off = new Uint8Array(w * h);
    let buf = Buffer.alloc(0), prev = null;
    ff.stdout.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= n) {
        const f = buf.subarray(0, n);
        const dev = (g, o) => Math.max(Math.abs(g[o] - BG), Math.abs(g[o + 1] - BG), Math.abs(g[o + 2] - BG));
        for (let y = y0 - 2; y < y1 + 2; y++) for (let x = Math.max(0, x0 - 2); x < Math.min(w, x1 + 2); x++) off[y * w + x] = dev(f, (y * w + x) * 3) > 5 ? 1 : 0;
        let cov = 0;
        // ⚠ off the gray at ±2 px both ways: a grid line (1-3 px) fails one axis, and dark metal within 25 of the gray still counts
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x; if (off[i] && off[i - 2] && off[i + 2] && off[i - 2 * w] && off[i + 2 * w]) cov++; }
        m.cov.push(+(cov / ((y1 - y0) * (x1 - x0))).toFixed(3));
        m.shade.push(lit(f, tabS) > lit(f, tabL) + 15 ? 1 : 0);
        if (prev) {
          let act = 0, grid = 0;
          for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) {
            const o = (y * w + x) * 3;
            const e = Math.max(Math.abs(f[o] - prev[o]), Math.abs(f[o + 1] - prev[o + 1]), Math.abs(f[o + 2] - prev[o + 2]));
            if (e > 10) act++;
            if (e > 4 && y >= y0 && y < y2 && dev(f, o) < 14 && dev(prev, o) < 14) grid++;   // gray both times yet changed: a grid line slid
          }
          m.act.push(act);
          m.grid.push(+(grid / ((y2 - y0) * (x1 - x0))).toFixed(4));
        }
        prev = Buffer.from(f);
        buf = buf.subarray(n);
      }
    });
    ff.on('close', (code) => {
      if (code) return fail(new Error(`${file}: ffmpeg stopped (${code}) measuring it`));
      fs.writeFileSync(cache, JSON.stringify(m));
      ok(m);
    });
  });
}

/** false over a still stretch of IDLE or more, but for PAD at each end. */
function stills(act) {
  const on = act.map(() => true);
  for (let i = 0; i < act.length;) {
    let j = i;
    while (j < act.length && (act[j] > ACTIVE) === (act[i] > ACTIVE)) j++;
    if (act[i] <= ACTIVE && j - i >= IDLE / STEP) for (let k = i + PAD / STEP; k < j - PAD / STEP; k++) on[k] = false;
    i = j;
  }
  return on;
}
const runsOf = (m) => { const o = []; m.forEach((v, i) => { if (!v) return; const l = o[o.length - 1]; if (l && l[1] === i) l[1]++; else o.push([i, i + 1]); }); return o; };
const fill = (m, gap) => { const o = m.slice(); let last = -1; m.forEach((v, i) => { if (!v) return; if (last >= 0 && i - last - 1 <= gap) for (let k = last + 1; k < i; k++) o[k] = true; last = i; }); return o; };
const grow = (m) => m.map((v, i) => v || !!m[i - 1] || !!m[i + 1]);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/** What each STEP of each raw is: real (the end) · idle · drop (by hand) · close · nav (the view moving) · keep. */
function labels(ms, cut, drops) {
  return ms.map((m, r) => {
    const on = stills(m.act);
    const lay = (k) => !m.shade[k] && !m.shade[k + 1];
    // a zoom in and out: the 2 s between two close steps and the step either side are the zoom itself
    const close = grow(fill(m.act.map((_, k) => lay(k) && (m.cov[k] > CLOSE || m.cov[k + 1] > CLOSE)), 4));
    const nav = grow(fill(m.grid.map((g, k) => lay(k) && g > NAV), 4));
    return m.act.map((_, k) => {
      const t = k * STEP;
      if (cut && r === cut.raw && t + STEP > cut.from) return 'real';
      if (!on[k]) return 'idle';
      if (drops.some((d) => d.raw === r && t + STEP > d.from && t < d.to)) return 'drop';
      return close[k] ? 'close' : nav[k] ? 'nav' : 'keep';
    });
  });
}

/** The shots at speed k: {r, a, b} in raw seconds, close = which kept close-up (0: none), fade = a dissolve before it. */
function shotsAt(ms, L, k) {
  const spare = L.map((l) => l.map(() => 0));
  const cands = [];
  L.forEach((l, r) => runsOf(l.map((x) => x === 'close' || x === 'idle')).forEach(([i, j]) => {
    const work = l.slice(i, j).filter((x) => x === 'close').length * STEP;
    if (work >= SPARE) cands.push({ r, i, j, work });
  }));
  cands.sort((x, y) => y.work - x.work).slice(0, SPARES).forEach(({ r, i, j }, id) => {
    const n = Math.min(j - i, Math.max(1, Math.round(SPARE_OUT * k / STEP)));
    let best = -1, low = Infinity;
    for (let s = i; s + n <= j; s++) {
      if (L[r].slice(s, s + n).filter((x) => x === 'close').length < n * 0.8) continue;
      const c = median(ms[r].cov.slice(s, s + n));
      if (c < low) { low = c; best = s; }
    }
    for (let q = best; best >= 0 && q < best + n; q++) if (L[r][q] === 'close') spare[r][q] = id + 1;
  });
  const shots = [];
  L.forEach((l, r) => {
    const kind = l.map((x, q) => spare[r][q] || (x === 'keep' ? -1 : 0));
    for (let q = 0; q < kind.length;) {
      if (!kind[q]) { q++; continue; }
      let e = q;
      while (e < kind.length && kind[e] === kind[q]) e++;
      if (kind[q] > 0 || (e - q) * STEP / k >= FLASH) shots.push({ r, a: q * STEP, b: e * STEP, close: Math.max(kind[q], 0) });
      q = e;
    }
  });
  // a dissolve where the picture jumps: into or out of a close-up, the next raw, the Shading workspace, the model twice the size or half
  const of = (r, key, a, b) => ms[r][key].slice(Math.round(a / STEP), Math.round(b / STEP) + 1);
  const mark = () => shots.forEach((s, i) => {
    const p = shots[i - 1];
    if (!p) return void (s.fade = false);
    const shadeP = of(p.r, 'shade', p.b - STEP, p.b).some(Boolean), shadeS = of(s.r, 'shade', s.a, s.a + STEP).some(Boolean);
    const x = median(of(p.r, 'cov', Math.max(p.a, p.b - 10), p.b)), y = median(of(s.r, 'cov', s.a, Math.min(s.b, s.a + 10)));
    const jump = !shadeP && !shadeS && Math.max(x, y) / Math.max(Math.min(x, y), 0.02) >= 2;
    s.fade = p.close !== s.close || p.r !== s.r || shadeP !== shadeS || jump;
  });
  // ⚠ a run between two jumps too short to outlast its dissolves is a flash of double images (12-21, after the handles): cut it
  for (;;) {
    mark();
    const runs = [];
    shots.forEach((s, i) => { if (!i || s.fade || s.r !== shots[i - 1].r) runs.push([]); runs[runs.length - 1].push(i); });
    const short = runs.findIndex((run, j) => !shots[run[0]].close && (shots[run[0]].fade || (runs[j + 1] && shots[runs[j + 1][0]].fade)) &&
      run.reduce((t, i) => t + shots[i].b - shots[i].a, 0) / k < 2 * (FADE + 0.05) + 0.1);
    if (short < 0) return shots;
    shots.splice(runs[short][0], runs[short].length);
  }
}

(async () => {
  const t0 = Date.now();
  fs.mkdirSync(WORK, { recursive: true });
  const files = raws.map(find);
  const info = files.map(probe);
  const xs = String(opt.x || '').split(',').filter(Boolean).map(Number);
  const cut = opt.real ? span(opt.real, '--real') : null;
  if (cut && (cut.raw !== files.length - 1 || cut.to > info[cut.raw].secs)) {
    throw new Error(`--real ${opt.real}: a stretch of the LAST raw, inside its ${clock(info[files.length - 1].secs)}: it ends the time-lapse`);
  }
  const drops = String(opt.drop || '').split(',').filter((s) => s.trim()).map((s) => span(s, '--drop'));
  for (const d of drops) if (d.raw >= files.length) throw new Error(`--drop ${opt.drop}: there are ${files.length} raws`);
  const secs = +(opt.secs || 38);

  const save = opt.save.replace(/\.blend$/i, '');
  const name = opt.name || save.replace(/[_ ]?\d+(\.\d+)*$/, '');
  const days = [...new Set(files.map((f, i) => {
    const m = /(\d{4})-(\d{2})-(\d{2})/.exec(path.basename(f));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : fs.statSync(f).mtime;
    return MONTHS[d.getMonth()] + ' ' + d.getDate();
  }))];
  const hook = opt.hook || 'BUILDING|A ' + name.toUpperCase();
  const sub = opt.sub || 'in Blender, ' + days.join(' – ');

  // the board's part first: its frame 0 is the band the build plays under, and the band sets the crop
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
  const crops = info.map((r, i) => {
    const cw = Math.round(r.h * W / (H - band) / 2) * 2;
    return { w: cw, x: Math.max(0, Math.min(r.w - cw, Math.round((xs[i] || xs[0] || r.w * 0.41) - cw / 2))) };
  });
  const crop = (i) => `crop=${crops[i].w}:${info[i].h}:${crops[i].x}:0,scale=${W}:${H - band}:flags=lanczos,setsar=1`;
  console.log('measuring what the crop shows (cached after the first run)…');
  const ms = await Promise.all(files.map((f, i) => measure(f, info[i], crops[i])));
  const L = labels(ms, cut, drops);
  let k = 1, shots;
  for (let it = 0; it < 30; it++) {
    shots = shotsAt(ms, L, k);
    const nk = Math.max(1, shots.reduce((s, x) => s + x.b - x.a, 0) / (secs + shots.filter((x) => x.fade).length * (FADE + 0.05)));
    const done = Math.abs(nk - k) < 0.005;
    k = nk;
    if (done) break;
  }
  const sum = (lab) => clock(L.flat().filter((x) => x === lab).length * STEP);
  files.forEach((f, i) => {
    const mine = shots.filter((s) => s.r === i);
    console.log(`  ${path.basename(f)}  ${clock(info[i].secs)} recorded · ${clock(mine.reduce((s, x) => s + x.b - x.a, 0))} kept in ${mine.length} shots`);
  });
  console.log(`  cut: ${sum('idle')} still · ${sum('nav')} the view moving · ${sum('close')} close-ups · ${sum('drop')} by hand`);

  // a block = shots of one raw with no dissolve between, one select each
  const blocks = [];
  shots.forEach((s, i) => {
    if (!i || s.fade || s.r !== shots[i - 1].r) blocks.push({ r: s.r, fade: i > 0 && s.fade, shots: [] });
    blocks[blocks.length - 1].shots.push(s);
  });
  // ⚠ 50 ms short of the end: an offset past the first input's last frame breaks the dissolve
  const F = FADE + 0.05;
  blocks.forEach((b, j) => {
    b.d = b.shots.reduce((s, x) => s + x.b - x.a, 0) / k;
    // ⚠ a block shorter than its dissolves would be blended away, or end the video early: a cut instead
    if (b.fade && (blocks[j - 1].d - (blocks[j - 1].fade ? F : 0) < F + 0.1 || b.d < F + 0.1)) b.fade = false;
  });
  let o = 0;
  if (opt.list) for (const b of blocks) b.shots.forEach((s, i) => {
    if (!i && b.fade) o -= F;
    const d = (s.b - s.a) / k;
    console.log(`  ${o.toFixed(1).padStart(5)}–${(o + d).toFixed(1).padStart(5)} s  raw ${s.r + 1} ${clock(s.a)}–${clock(s.b)}${s.close ? '  close-up' : ''}${!i && b.fade ? '  (dissolve in)' : ''}`);
    o += d;
  });
  const graph = [];
  const ins = [];
  files.forEach((f) => ins.push('-i', f));
  const src = files.map((_, r) => {
    const n = blocks.filter((b) => b.r === r).length;
    if (n < 2) return [`[${r}:v]`];
    const out = Array.from({ length: n }, (_, j) => `[s${r}_${j}]`);
    graph.push(`[${r}:v]split=${n}${out.join('')}`);
    return out;
  });
  const used = files.map(() => 0);
  let acc = '', dur = 0;
  blocks.forEach((b, j) => {
    graph.push(`${src[b.r][used[b.r]++]}select='${b.shots.map((s) => `between(t,${s.a},${s.b})`).join('+')}',setpts=N/(${FPS}*${k.toFixed(4)})/TB,fps=${FPS},${crop(b.r)}[b${j}]`);
    if (!j) { acc = '[b0]'; dur = b.d; return; }
    if (b.fade) {
      graph.push(`${acc}[b${j}]xfade=transition=fade:duration=${FADE}:offset=${(dur - F).toFixed(3)}[x${j}]`);
      dur += b.d - F;
    } else {
      graph.push(`${acc}[b${j}]concat=n=2:v=1:a=0[x${j}]`);
      dur += b.d;
    }
    acc = `[x${j}]`;
  });
  files.forEach((_, r) => { if (src[r].length > 1 && used[r] !== src[r].length) throw new Error(`raw ${r + 1}: ${src[r].length} blocks split, ${used[r]} used`); });
  let parts = acc;
  if (cut) {
    ins.push('-ss', String(cut.from), '-to', String(cut.to), '-i', files[cut.raw]);
    graph.push(`[${files.length}:v]setpts=PTS-STARTPTS,fps=${FPS},${crop(cut.raw)}[real]`, `${acc}[real]concat=n=2:v=1:a=0[cat]`);
    parts = '[cat]';
  }
  ins.push('-loop', '1', '-i', bandPng);
  const n = files.length + (cut ? 1 : 0);
  graph.push(`${parts}pad=${W}:${H}:0:${band}[tl]`, `[tl][${n}:v]overlay=0:0:shortest=1,format=yuv420p[v]`);
  const script = path.join(WORK, 'graph.txt');
  fs.writeFileSync(script, graph.join(';\n'));
  const tl = path.join(WORK, 'timelapse.mp4');
  console.log(`time-lapse: ${shots.length} shots at ${k.toFixed(1)}x, ${blocks.filter((b) => b.fade).length} dissolves${cut ? ` + ${(cut.to - cut.from).toFixed(1)} s at real speed` : ''}…`);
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
  const secsOut = len(mp4);
  if (Math.abs(secsOut - a - b) > 0.2) throw new Error(`${mp4} is ${secsOut.toFixed(2)} s: the parts are ${a.toFixed(2)} + ${b.toFixed(2)}`);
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
  console.log(`${mp4}  ${secsOut.toFixed(1)} s (the build ${a.toFixed(1)} s, the board ${b.toFixed(1)} s, his save lands at ${(a + landed).toFixed(1)} s) · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
})().catch((e) => { console.error(e.message); process.exit(1); });
