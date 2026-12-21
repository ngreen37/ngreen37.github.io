#!/usr/bin/env node
/* voice.js — HIS VOICE FIRST, THE PICTURE TIMED TO IT (his 12-17, his first voice-over: "slow the video down, break it into
 * two parts"). An episode is a folder in Videos/ChessWild/Making-of/Episode Files/<name>/:
 *   lines.txt   "<beat>: <his words>" a line: hook, boards, then each piece's word (pawn, knight…). A | is where the picture
 *               changes inside a line: the next board wipes in, the next save lands. # = a note.
 *   short.json  { "saves": [oldest first, as history.js takes them], "hook": "PIECE|EVOLUTION", "title": "…" }
 * Run: npm run voice -- <cmd> "<name>"
 *   level            10 s of the mixer: how loud he is, how close, how quiet the room is
 *   meter            the same, live: a window he talks at until it is green and says GOOD DISTANCE
 *   check talk-N     a take already recorded, judged the same way
 *   read             his lines in a window after a 3-2-1, recorded; Esc when he is done → read-N.wav
 *   talk             no script: <name>/picture.mp4 plays once while he talks, then his voice over it (talk-N.wav)
 *   parts read-N     where each line and each | falls in the read
 *   pace read-N      …and the Short's timeline from it (how long it runs), rendering nothing
 *   render read-N    the Short timed to his voice (history.js --pace), then his voice over it
 *   mix read-N       his voice over the draft already rendered → Drafts/<name> (voice).mp4 + captions.srt */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');

const MAKING = path.join(os.homedir(), 'Videos', 'ChessWild', 'Making-of');
const DRAFTS = process.env.HISTORY_OUT || path.join(MAKING, 'Drafts');
const DEV = 'audio=Line (USB AUDIO  CODEC)';   // ⚠ TWO spaces: his MultiMix
const DROP = 0.34, WIPE = 0.5, REWIND = 0.6;   // history.gd's
const PRE = 0.06, POST = 0.14;                 // kept around a line: the breath in, the tail out
const NEAR = 12.5, ON = 16, QUIET = -30;       // bass() over NEAR = close, over ON = on the mic; a peak under QUIET = too quiet
const WORD = { K: 'king', Q: 'queen', B: 'bishop', N: 'knight', R: 'rook', P: 'pawn' };

const [cmd, name, take] = process.argv.slice(2);
const EP = process.env.VO_EP || path.join(MAKING, 'Episode Files', name || '');
const text = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); return (r.stdout || '') + (r.stderr || ''); };
const secsOf = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
const loud = (f) => +(/I:\s+(-?[\d.]+) LUFS/.exec(text('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'ebur128', '-f', 'null', '-']).split('Summary:').pop()) || [0, NaN])[1];

function lines() {
  return fs.readFileSync(path.join(EP, 'lines.txt'), 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#')).map((s) => {
    const m = /^([a-z ]+):\s*(.+)$/i.exec(s);
    if (!m) throw new Error('a line is "<beat>: <words>": ' + s);
    const parts = m[2].split('|').map((p) => p.trim().replace(/\s+/g, ' '));
    return { beat: m[1].trim().toLowerCase(), parts, text: parts.join(' ') };
  });
}

/** Peak and RMS per channel and overall, dBFS. */
function stats(f, from, to, af) {
  const t = text('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', `atrim=start=${from}${to ? ':end=' + to : ''},${af ? af + ',' : ''}astats=metadata=0`, '-f', 'null', '-']);
  const sec = t.split(/Channel: \d+|Overall/);
  const num = (s, k) => { const m = new RegExp(k + ':\\s*(-?[\\d.]+|-inf)').exec(s || ''); return m ? (m[1] === '-inf' ? -Infinity : +m[1]) : NaN; };
  return { ch: sec.slice(1, -1).map((s) => ({ peak: num(s, 'Peak level dB'), rms: num(s, 'RMS level dB') })), peak: num(sec[sec.length - 1], 'Peak level dB') };
}
/** How close he is to the mic: his 80–250 Hz over his 800–2500 Hz in dB, over the half seconds he speaks in (NaN under 1.5 s).
 *  A mic gains bass as he nears it: his Dec 17 takes, too close (viewers complained), read +17 to +21; Dec 18's +10 to +14. */
const LO = 'highpass=f=80,highpass=f=80,lowpass=f=250,lowpass=f=250', MID = 'highpass=f=800,highpass=f=800,lowpass=f=2500,lowpass=f=2500';
function bass(f, from, to) {
  const win = (band) => [...text('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', `atrim=start=${from}${to ? ':end=' + to : ''},` +
    `pan=mono|c0=0.5*c0+0.5*c1,${band},asetnsamples=n=22050,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
  '-f', 'null', '-']).matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -120 : +m[1]));
  return nearness(win(LO), win(MID));
}
/** bass() of half-second RMS levels, from window `from` on. ⚠ -65 dB floor: before he speaks, the loudest of the room passed
 *  "20 under the loudest" and read as voice. */
function nearness(lo, mid, from = 0) {
  const n = Math.min(lo.length, mid.length);
  const top = [...mid.slice(0, n)].sort((a, b) => a - b)[Math.floor(n * 0.9)];
  const on = [];
  for (let i = Math.max(0, from); i < n; i++) if (mid[i] > Math.max(-65, top - 20)) on.push(i);
  if (on.length < 3) return NaN;
  const pw = (a) => 10 * Math.log10(on.reduce((s, i) => s + 10 ** (a[i] / 10), 0) / on.length);
  return pw(lo) - pw(mid);
}
/** The room: the quietest half second, RMS. */
function room(f) {
  const t = text('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'atrim=start=0.3,highpass=f=60,asetnsamples=n=22050,astats=metadata=1:reset=1,' +
    'ametadata=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']);
  const v = [...t.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -120 : +m[1]));
  return v.length ? Math.min(...v) : -90;
}
/** Where he speaks, in the file's seconds. ⚠ ONLY THE LOW BAND (100–800 Hz, his voiced sounds): over the whole band his breaths
 *  at this gain read as voice and joined his four lines into two (12-17, read-1). Silence = 24 dB under his speaking level (the
 *  90th percentile half second): ⚠ 18 over the ROOM's quietest put it at -56, under his breaths (-57 to -47), and they joined
 *  again. A lone blip (under 0.3 s, 0.4 s of quiet each side) is a breath or a click, not a word. */
function voiced(f, from, quiet) {
  const band = 'pan=mono|c0=0.5*c0+0.5*c1,highpass=f=100,lowpass=f=800';
  const lv = text('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', `atrim=start=0.3,${band},asetnsamples=n=22050,astats=metadata=1:reset=1,` +
    'ametadata=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']);
  const rms = [...lv.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -120 : +m[1])).sort((a, b) => a - b);
  const speaking = rms.length ? rms[Math.floor(rms.length * 0.9)] : -26;
  const nz = Math.max(Math.min(speaking - 24, -38), -56).toFixed(1);
  const dur = secsOf(f);
  const t = text('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', `atrim=start=${from},asetpts=PTS-STARTPTS,${band},` +
    `silencedetect=noise=${nz}dB:d=${quiet}`, '-f', 'null', '-']);
  const segs = [];
  let open = 0, hush = false;
  for (const m of t.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const x = Math.max(+m[2], 0) + from;
    if (m[1] === 'start') { if (!hush) segs.push([open, x]); hush = true; } else { open = x; hush = false; }
  }
  if (!hush) segs.push([open, dur]);
  const all = segs.map((s) => [Math.max(s[0], from), s[1]]).filter((s) => s[1] - s[0] > 0.12);
  return all.filter((s, i) => !(s[1] - s[0] < 0.3 && (i === 0 || s[0] - all[i - 1][1] >= 0.4) && (i === all.length - 1 || all[i + 1][0] - s[1] >= 0.4)));
}

/** A LIVE METER (his 12-17: everything up and his voice still at -35 dB, two blind 10 s checks). The bar is how loud: orange
 *  too quiet, green good, red near clipping, a tick at each edge (QUIET and -3 dB; the bar runs -48 to 0 dB; ⚠ ffmpeg's sine
 *  plays at -18 dB: test it with aevalsrc). The words under it are how close, live: bass() over his last 6 s. It records while
 *  it is open, and closing it judges his last 8 seconds. */
async function meter() {
  const wav = path.join(os.tmpdir(), 'chesswild-meter.wav');
  const band = (k) => path.join(os.tmpdir(), `chesswild-meter-${k}.txt`);
  const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:');
  const measure = (k, af) => `[${k}]pan=mono|c0=0.5*c0+0.5*c1,${af},asetnsamples=n=22050,astats=metadata=1:reset=1,` +
    `ametadata=print:key=lavfi.astats.Overall.RMS_level:file='${esc(band(k))}':direct=1,anullsink;`;
  const bar = (db) => 1 + 0.0105 * db;   // where a level falls on showvolume's log bar (0.21*log10(amplitude)+1)
  const x = (db) => 16 + Math.round(2000 * bar(db)) - 992;
  ['lo', 'mid'].forEach((k) => fs.rmSync(band(k), { force: true }));
  const graph = '[0:a]asplit=4[rec][m0][lo][mid];[m0]highpass=f=80,showvolume=r=30:w=2000:h=70:b=4:f=0.85:dm=2:dmc=white:ds=log:m=p:t=0:v=0:' +
    // ⚠ c colors each pixel by its place along the bar, as PEAK = place over width, also on the log bar: red lay at -9 dB
    `c='if(gte(PEAK,${bar(-3)}),0xff3333ff,if(gte(PEAK,${bar(QUIET)}),0xff33cc33,0xff00a5ff))',crop=1008:ih:992:0[m];` +
    measure('lo', LO) + measure('mid', MID) +
    'color=c=0x14121b:s=1040x260:r=30[bg];[bg][m]overlay=16:30:shortest=1,' +
    [QUIET, -3].map((db) => `drawbox=x=${x(db) - 1}:y=22:w=3:h=164:color=white@0.9:t=fill`).join(',') +
    ",drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='talk the way you will on the video':fontsize=40:fontcolor=white:x=(w-tw)/2:y=200[v]";
  // ⚠ -t on EACH output: on the first alone, the meter's video ran on
  const ff = spawn('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-f', 'dshow', '-audio_buffer_size', '50', '-i', DEV,
    '-filter_complex', graph, '-map', '[rec]', '-t', '540', wav, '-map', '[v]', '-t', '540', '-f', 'nut', '-c:v', 'rawvideo', '-pix_fmt', 'yuv420p', '-']);
  const fp = spawn('ffplay', ['-hide_banner', '-loglevel', 'error', '-fflags', 'nobuffer', '-flags', 'low_delay', '-framedrop', '-alwaysontop',
    '-window_title', "Your mic: a hand's width back, talk until it is green and says GOOD, then Esc", '-']);
  fp.stdin.on('error', () => {});
  ff.stdout.pipe(fp.stdin);
  ff.stderr.on('data', (c) => { if (!/Broken pipe|Error writing|muxing|Enter command|Command reply|ret:-?\d+ res|^\s*:?\s*$/i.test(String(c))) process.stderr.write(c); });
  // the words: a "c" line on ffmpeg's stdin re-sets its drawtext (⚠ no space after the c: ffmpeg read the command as empty)
  let said = '';
  const live = setInterval(() => {
    const read = (k) => { try { return [...fs.readFileSync(band(k), 'utf8').split('\n').slice(0, -1).join('\n').matchAll(/RMS_level=(-?[\d.]+|-inf|nan)/g)].map((m) => +m[1] || -120); } catch (e) { return []; } };
    const lo = read('lo'), mid = read('mid');
    const b = nearness(lo, mid, Math.min(lo.length, mid.length) - 12);
    const [words, color] = isNaN(b) ? ['talk the way you will on the video', 'white'] : b >= ON ? ['TOO CLOSE \u2014 SIT BACK', '0xff3333']
      : b >= NEAR ? ['A LITTLE CLOSE \u2014 BACK OFF AN INCH', '0xffa500'] : ['GOOD DISTANCE', '0x33cc33'];
    if (words === said) return;
    said = words;
    try { ff.stdin.write(`cdrawtext -1 reinit text=${words}:fontcolor=${color}\n`); } catch (e) { /* closing */ }
  }, 500);
  // ⛑ when the window closes, keep draining ffmpeg's video: a full pipe blocks it mid-write, it never reads the q, and it hung
  // (12-17, its WAV cut at 34 s, unfinalized)
  fp.on('exit', () => {
    clearInterval(live);
    ff.stdout.unpipe();
    ff.stdout.resume();
    try { ff.stdin.write('q'); } catch (e) { /* already gone */ }
  });
  await new Promise((ok) => ff.on('exit', ok));
  clearInterval(live);
  const dur = secsOf(wav);
  console.log(`meter open ${dur.toFixed(0)} s; his last 8 s:`);
  verdict(wav, Math.max(dur - 8, 0.3));
}

function level(secs) {
  const f = path.join(os.tmpdir(), 'chesswild-level.wav');
  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-f', 'dshow', '-audio_buffer_size', '50', '-i', DEV, '-t', String(secs), f]);
  verdict(f);
}
/** ⚠ HIS 12-21: "I was too close to the mic previously ... people were complaining". Peaks wanted -14 to -4 then, which his mic
 *  reaches only from an inch away: now the bass judges how close he is, and the peak only how loud. */
function verdict(f, from) {
  const s = stats(f, from || 0.3, null, 'highpass=f=60');
  const q = room(f);
  const b = bass(f, from || 0.3);
  const v = s.peak >= -1 ? 'TOO HOT: sit back, or GAIN down a quarter turn'
    : b >= ON ? "TOO CLOSE: sit back a hand's width and talk past the mic, not into it"
      : b >= NEAR ? 'a little close: back off an inch'
        : s.peak < QUIET ? "TOO QUIET: GAIN and MAIN up (a hand's width back is close enough)" : 'GOOD';
  console.log(`peak ${s.peak.toFixed(1)} dBFS (L ${s.ch[0] && s.ch[0].peak.toFixed(1)} / R ${s.ch[1] && s.ch[1].peak.toFixed(1)}) · room ${q.toFixed(1)} dBFS, ` +
    `${(s.peak - q).toFixed(0)} dB under him · bass ${isNaN(b) ? '? (talk longer)' : '+' + b.toFixed(1) + ' dB'} · ${v} ` +
    `(peaks want ${QUIET} to -1, bass under +${NEAR})`);
}

/** His script, a page a state: "Starting in 3/2/1", then ● REC. */
async function scriptVideo(L, out) {
  const REPO = path.join(__dirname, '..');
  const font = fs.readFileSync(path.join(REPO, 'assets/fonts/Poppins-600-latin.woff2')).toString('base64');
  const bold = fs.readFileSync(path.join(REPO, 'assets/fonts/Poppins-800-latin.woff2')).toString('base64');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const pg = (state) => `<!doctype html><html><head><style>
@font-face { font-family: P; font-weight: 600; src: url(data:font/woff2;base64,${font}) format('woff2'); }
@font-face { font-family: P; font-weight: 800; src: url(data:font/woff2;base64,${bold}) format('woff2'); }
html, body { margin: 0; width: 1080px; height: 960px; background: #14121b; color: #f2e9ff; font-family: P, sans-serif; font-weight: 600; }
body { box-sizing: border-box; padding: 34px 56px; }
.bar { display: flex; justify-content: space-between; font-weight: 800; font-size: 26px; letter-spacing: 3px; color: #9d95b3; margin-bottom: 30px; }
.st { color: ${state === 'REC' ? '#ff5a5a' : '#f5c518'}; }
.lab { font-weight: 800; font-size: 19px; letter-spacing: 4px; color: #f5c518; margin: 22px 0 6px; }
.tx { font-size: 31px; line-height: 1.32; opacity: ${state === 'REC' ? 1 : 0.55}; }
.foot { position: absolute; bottom: 30px; left: 56px; right: 56px; font-size: 21px; color: #9d95b3; }
</style></head><body><div class="bar"><span>${esc(path.basename(EP).toUpperCase().replace(' - ', ' · '))}</span><span class="st">${state === 'REC' ? '● REC' : 'Starting in ' + state}</span></div>
${L.map((l) => `<div class="lab">${esc(l.beat.toUpperCase())}</div><div class="tx">${esc(l.text)}</div>`).join('\n')}
<div class="foot">Top to bottom · two seconds between lines · Esc when you're done</div></body></html>`;
  const pp = require(path.join(REPO, 'node_modules/puppeteer-core'));
  const br = await pp.launch({ executablePath: require('./harness').findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const page = await br.newPage();
  await page.setViewport({ width: 1080, height: 960 });
  const list = [];
  for (const [i, st] of ['3', '2', '1', 'REC'].entries()) {
    await page.setContent(pg(st), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const png = path.join(os.tmpdir(), `chesswild-script-${i}.png`);
    await page.screenshot({ path: png });
    list.push(`file '${png.replace(/\\/g, '/')}'`, `duration ${st === 'REC' ? +(process.env.VO_REC_SECS || 600) : 1}`);
  }
  await br.close();
  list.push(list[list.length - 2]);
  const txt = path.join(os.tmpdir(), 'chesswild-script.txt');
  fs.writeFileSync(txt, list.join('\n') + '\n');
  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', txt, '-vf', 'fps=10,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'stillimage', out]);
}

async function read() {
  const vid = path.join(os.tmpdir(), 'chesswild-script.mp4');
  await scriptVideo(lines(), vid);
  parts((await record(vid, 'Read your lines', 'read')).r);
}

/** NO SCRIPT (his 12-17, Player X: "I'll talk over that one - no script - let's just do it"): <episode>/picture.mp4 plays once
 *  after a 3-2-1 while he talks; each phrase lands where he said it → Drafts/<name> (voice).mp4, no captions. */
async function talk() {
  const pic = path.join(EP, 'picture.mp4');
  const LEN = secsOf(pic);
  const vid = path.join(os.tmpdir(), 'chesswild-talk.mp4');
  const n3 = (k) => `drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='Starting in ${3 - k}':fontsize=44:fontcolor=white:` +
    `box=1:boxcolor=black@0.6:boxborderw=14:x=(w-tw)/2:y=h*0.08:enable='between(t,${k},${k + 1})'`;
  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', pic, '-vf', `scale=540:960,tpad=start_duration=3:start_mode=clone,${[0, 1, 2].map(n3).join(',')}`,
    '-an', '-c:v', 'libx264', '-preset', 'ultrafast', vid]);
  const { r, wav, at } = await record(vid, 'Talk over it: it plays once', 'talk');
  const ph = [];   // voice under 0.7 s apart is one phrase
  for (const s of voiced(wav, Math.max(at - 0.3, 0), 0.09)) {
    if (ph.length && s[0] - ph[ph.length - 1][1] < 0.7) ph[ph.length - 1][1] = s[1]; else ph.push([...s]);
  }
  const place = ph.map(([s, e]) => [Math.max(s, at), Math.min(e, at + LEN)]).filter(([s, e]) => e - s > 0.1)
    .map(([s, e], i) => ({ beat: 'talk ' + (i + 1), s, e, to: s - at }));
  if (!place.length) throw new Error(`${r}: no voice while the picture played`);
  fs.writeFileSync(path.join(EP, 'place.json'), JSON.stringify({ read: r, place, video: pic }, null, 1));
  console.log(`${place.length} phrases, ${place.reduce((x, p) => x + p.e - p.s, 0).toFixed(1)} s of him over ${LEN.toFixed(1)} s`);
  mix(r);
}

/** The mixer, recorded from before `vid` opens until a second after it closes. at = where its 3 s mark fell in the WAV. */
async function record(vid, title, stem) {
  let n = 1;
  while (fs.existsSync(path.join(EP, `${stem}-${n}.wav`))) n++;
  const wav = path.join(EP, `${stem}-${n}.wav`);
  const rec = spawn('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-f', 'dshow', '-audio_buffer_size', '50', '-i', DEV,
    '-t', '620', '-progress', 'pipe:1', '-stats_period', '0.05', wav]);
  // each clock: the newest time in a chunk against when Node read it; the earliest reading is the least late
  const recT = [], playT = [];
  const newest = (s, re) => { const all = [...s.matchAll(re)]; return all.length ? +all[all.length - 1][1] : null; };
  let played = false;
  rec.stdout.on('data', (b) => {
    const us = newest(String(b), /out_time_us=(\d+)/g);
    if (us === null) return;
    recT.push(performance.now() / 1000 - us / 1e6);
    if (played || us < 600000) return;
    played = true;
    // ⚠ -stats: without it ffplay printed no clock into Node's pipe. Its first frame comes ~1.75 s after it starts
    const fp = spawn('ffplay', ['-hide_banner', '-autoexit', '-an', '-alwaysontop', '-stats', '-window_title', title, vid]);
    fp.stderr.on('data', (c) => {
      const v = newest(String(c), /(?:^|\r|\n)\s*(-?\d+\.\d+) M-V/g);
      if (v !== null) playT.push(performance.now() / 1000 - v);
    });
    fp.on('exit', () => setTimeout(() => rec.stdin.write('q'), 1000));
  });
  rec.stderr.on('data', (c) => process.stderr.write(c));
  await new Promise((ok) => rec.on('exit', ok));
  const at = Math.min(...playT) - Math.min(...recT) + 3;
  fs.writeFileSync(wav.replace(/\.wav$/, '.json'), JSON.stringify({ rec_at: +at.toFixed(3) }, null, 1));
  console.log(`${stem}-${n}.wav  ${secsOf(wav).toFixed(1)} s · the 3-2-1 ended at ${at.toFixed(2)} s`);
  verdict(wav);
  return { r: `${stem}-${n}`, wav, at };
}

/** Each line of lines.txt in the read: where it starts and ends, its voiced stretches and each | in it. */
function parts(r) {
  const wav = path.join(EP, r + '.wav');
  const meta = JSON.parse(fs.readFileSync(path.join(EP, r + '.json'), 'utf8'));
  const L = lines();
  const segs = voiced(wav, Math.max((meta.rec_at || 0) - 0.3, 0), 0.09);
  if (segs.length < L.length) throw new Error(`${r}: ${segs.length} stretches of voice for ${L.length} lines`);
  // the lines: split at the biggest gaps, or where <read>.cuts.json says ({ "hook": [10.0, 12.6], … }, every line)
  const cutsF = path.join(EP, r + '.cuts.json');
  const cuts = fs.existsSync(cutsF) ? JSON.parse(fs.readFileSync(cutsF, 'utf8')) : null;
  const gaps = segs.slice(1).map((s, i) => ({ i, g: s[0] - segs[i][1] })).sort((a, b) => b.g - a.g);
  const cut = gaps.slice(0, L.length - 1).map((x) => x.i).sort((a, b) => a - b);
  const kept = gaps.slice(0, L.length - 1), left = gaps[L.length - 1];
  const out = [];
  let from = 0;
  [...cut, segs.length - 1].forEach((end, k) => {
    let mine = segs.slice(from, end + 1);
    from = end + 1;
    const l = L[k];
    let note = '';
    if (cuts) {
      const c = cuts[l.beat];
      if (!c) throw new Error(`${r}.cuts.json names no ${l.beat}`);
      // ⚠ clipped to the cut, not filtered by it: a stretch starting a breath before the cut was DROPPED, and with it his
      // "Knight looks a bit rough." (12-18, read-7)
      mine = segs.map((s) => [Math.max(s[0], c[0]), Math.min(s[1], c[1])]).filter((s) => s[1] - s[0] > 0.05);
      note = ' · cut by hand';
    } else {
      // ⭐ A LINE SAID TWICE (his hook, read-1) is two like halves across a long pause, too slow as one: the second is his take
      const all = mine.reduce((x, s) => x + s[1] - s[0], 0);
      const j = mine.slice(1).map((s, i) => ({ i, g: s[0] - mine[i][1] })).filter((x) => x.g >= 0.8).sort((x, y) => y.g - x.g)[0];
      if (j && l.text.split(' ').length / all < 2.2) {
        const A = mine.slice(0, j.i + 1), B = mine.slice(j.i + 1);
        const da = A[A.length - 1][1] - A[0][0], db = B[B.length - 1][1] - B[0][0];
        if (Math.abs(da - db) <= 0.3 * Math.max(da, db)) {
          note = ` · said twice: the second (the first ${A[0][0].toFixed(2)}–${A[A.length - 1][1].toFixed(2)})`;
          mine = B;
        }
      }
    }
    const a = mine[0][0], b = mine[mine.length - 1][1];
    const said = mine.reduce((x, s) => x + s[1] - s[0], 0);
    // a | after punctuation goes to the pause nearest where its letters put it; then a | inside a phrase ("the RGB | color") goes
    // where its letters put it between the two marks around it, in voiced time (⚠ near a pause it took the comma's pause after
    // it, and the | after that one came out BEFORE it). A gap under 0.12 s is a consonant closing, not a pause
    const C = [0];
    l.parts.forEach((p) => C.push(C[C.length - 1] + p.length + 1));
    const inner = mine.slice(1).map((s, i) => ({ at: s[0], g: s[0] - mine[i][1] })).filter((x) => x.g >= 0.12);
    const fix = { 0: a };
    fix[l.parts.length] = b;
    let after = a;
    for (let p = 1; p < l.parts.length; p++) {
      if (!/[,.;:!?…]$/.test(l.parts[p - 1])) continue;
      const want = at(mine, said * C[p] / C[l.parts.length]);
      const near = inner.filter((x) => x.at > after && Math.abs(x.at - want) < Math.max(0.6, 0.18 * (b - a)))
        .sort((x, y) => Math.abs(x.at - want) - Math.abs(y.at - want))[0];
      if (near) { fix[p] = near.at; after = near.at; }
    }
    const marks = [];
    // a cut's numbers after its two ends are its | by hand: he said it his own way (12-18, Part 1 read-6), so its letters lie
    if (cuts && cuts[l.beat].length > 2) {
      cuts[l.beat].slice(2).forEach((t) => marks.push({ t, how: 'by hand' }));
      out.push({ beat: l.beat, text: l.text, parts: l.parts, a, b, voiced: mine, marks, rate: l.text.split(' ').length / said, note });
      return;
    }
    for (let p = 1; p < l.parts.length; p++) {
      if (fix[p] !== undefined) { marks.push({ t: fix[p], how: `a ${inner.find((x) => x.at === fix[p]).g.toFixed(2)} s pause` }); continue; }
      const lo = Math.max(...Object.keys(fix).map(Number).filter((q) => q < p)), hi = Math.min(...Object.keys(fix).map(Number).filter((q) => q > p));
      const span = between(mine, fix[lo], fix[hi]);
      const est = at(span, span.reduce((x, s) => x + s[1] - s[0], 0) * (C[p] - C[lo]) / (C[hi] - C[lo]));
      // a small pause within 0.35 s of it is the breath between the two words (read-1: "RGB … color", 0.23 s)
      const snap = inner.filter((x) => x.at > fix[lo] && x.at < fix[hi] && Math.abs(x.at - est) <= 0.35)
        .sort((x, y) => Math.abs(x.at - est) - Math.abs(y.at - est))[0];
      fix[p] = snap ? snap.at : est;
      marks.push({ t: fix[p], how: snap ? `a ${snap.g.toFixed(2)} s pause near its letters` : 'by its letters' });
    }
    out.push({ beat: l.beat, text: l.text, parts: l.parts, a, b, voiced: mine, marks, rate: l.text.split(' ').length / said, note });
  });
  fs.writeFileSync(path.join(EP, r + '.parts.json'), JSON.stringify(out, null, 1));
  out.forEach((o) => {
    console.log(`  ${o.beat.padEnd(7)} ${o.a.toFixed(2)}–${o.b.toFixed(2)} s · ${(o.b - o.a).toFixed(1)} s · ${o.rate.toFixed(1)} words/s` +
      `${o.rate < 1.6 || o.rate > 5 ? '  ⚠ NOT ONE LINE?' : ''}${o.note}  ${o.text.slice(0, 50)}${o.text.length > 50 ? '…' : ''}`);
    o.marks.forEach((m, i) => console.log(`          | ${m.t.toFixed(2)} s (${m.how}) before "${o.parts[i + 1].slice(0, 40)}"`));
  });
  const thin = kept.length ? Math.min(...kept.map((x) => x.g)) : Infinity;
  if (left && thin < Math.max(0.9, left.g * 1.4)) console.log(`  ⚠ the lines split at gaps of ${thin.toFixed(2)} s, and a ${left.g.toFixed(2)} s gap is inside one: check them`);
  return out;
}
/** The voiced stretches between two moments. */
function between(segs, t0, t1) {
  const out = segs.map((s) => [Math.max(s[0], t0), Math.min(s[1], t1)]).filter((s) => s[1] > s[0]);
  return out.length ? out : [[t0, t1]];
}
/** The moment `x` seconds of voice into a line. */
function at(segs, x) {
  for (const s of segs) {
    if (x <= s[1] - s[0]) return s[0] + x;
    x -= s[1] - s[0];
  }
  return segs[segs.length - 1][1];
}

/** history.js's grouping: boards first, then each piece's saves. */
function shape(saves) {
  const kind = (b) => {
    if (/^chessboard_?\d+(\.\d+)*$/i.test(b)) return 'board';
    const w = /(king|queen|bishop|knight|rook|pawn)/i.exec(b);
    if (w) return Object.keys(WORD).find((k) => WORD[k] === w[1].toLowerCase());
    const s = /^[wb]([kqbnrp])_/i.exec(b);
    return s ? s[1].toUpperCase() : 'figure';
  };
  const groups = [];
  let boards = 0;
  for (const s of saves) {
    const k = kind(s);
    if (k === 'board') { boards++; continue; }
    if (!groups.length || groups[groups.length - 1].L !== k) groups.push({ L: k, word: WORD[k] || k, n: 0 });
    groups[groups.length - 1].n++;
  }
  return { boards, groups };
}

/** The Short's timeline from his read: { pace for history.js, place = where each line goes, in the video's seconds }. */
function timeline(P, short) {
  const { boards, groups } = shape(short.saves);
  const by = Object.fromEntries(P.map((p) => [p.beat, p]));
  const off = (p, to) => (t) => to + t - p.a;            // a moment in the read → the video
  const place = [];
  const put = (p, to) => { place.push({ beat: p.beat, s: p.a, e: p.b, to, v: off(p, to) }); return to + p.b - p.a; };
  if (!by.hook) throw new Error('lines.txt has no hook: line');
  const hookEnd = put(by.hook, 0.35);
  const open = Math.max(1.3, hookEnd + 0.15);
  const pace = { open, wipes: [], drops: [], end: 0 };
  let t;
  if (boards) {
    const b0 = open + 0.6;
    const p = by.boards || by.board;
    if (!p) throw new Error('the boards need a boards: line');
    const to = b0 + 0.35;
    const end = put(p, to);
    const v = off(p, to);
    if (p.marks.length !== boards - 1) throw new Error(`boards: ${boards} boards want ${boards - 1} | in the line, it has ${p.marks.length}`);
    // each board wipes in just before his word; board 1 shows at least 0.4 s, each later one 0.3 s past its wipe
    let last = 0, soonest = b0 + REWIND + 0.4;
    for (const m of p.marks) { last = Math.max(v(m.t) - 0.1, soonest); soonest = last + WIPE + 0.3; pace.wipes.push(+last.toFixed(3)); }
    t = Math.max(end + 0.3, last + WIPE + 0.6) + 0.4;
  } else t = Math.max(open + 0.9, hookEnd + 0.5);
  for (const g of groups) {
    const p = by[g.word];
    if (!p) throw new Error(`no ${g.word}: line`);
    if (p.marks.length !== g.n - 1) throw new Error(`${g.word}: ${g.n} saves want ${g.n - 1} | in the line, it has ${p.marks.length}`);
    pace.drops.push(+t.toFixed(3));
    const to = t + DROP + 0.1;
    const end = put(p, to);
    const v = off(p, to);
    // each later save LANDS on the word after its |
    for (const m of p.marks) pace.drops.push(+Math.max(v(m.t) - DROP, pace.drops[pace.drops.length - 1] + 0.9).toFixed(3));
    t = end + 0.45;
  }
  pace.end = +(t + 0.05).toFixed(3);
  pace.open = +open.toFixed(3);
  return { pace, place: place.map(({ v, ...x }) => x) };
}

/** The timeline his read gives, written beside it: pace.json (history.js) and place.json (the mix). */
function plan(r) {
  const short = JSON.parse(fs.readFileSync(path.join(EP, 'short.json'), 'utf8'));
  const P = parts(r);
  const { pace, place } = timeline(P, short);
  fs.writeFileSync(path.join(EP, 'pace.json'), JSON.stringify(pace, null, 1));
  fs.writeFileSync(path.join(EP, 'place.json'), JSON.stringify({ read: r, place }, null, 1));
  console.log(`pace: open ${pace.open} · wipes ${pace.wipes.join(' ')} · drops ${pace.drops.join(' ')} · end ${pace.end} → a ${(pace.end + 4.6).toFixed(1)} s Short`);
  return short;
}

function render(r) {
  const short = plan(r);
  const args = [path.join(__dirname, 'history.js'), ...short.saves, '--name', path.basename(EP), '--pace', path.join(EP, 'pace.json')];
  if (short.hook) args.push('--hook', short.hook);
  if (short.title) args.push('--title', short.title);
  execFileSync(process.execPath, args, { stdio: 'inherit' });
  mix(r);
}

/** His voice where place.json puts it, the quiet between lines digital silence (⛑ his ears heard a -56 dB hiss under a whole
 *  video), his knocks 6 dB down and ducked under him, the whole at -23 LUFS (his ears, 12-03), peaks held at 0.89. */
function mix(r) {
  const { read, place, video } = JSON.parse(fs.readFileSync(path.join(EP, 'place.json'), 'utf8'));
  if (read !== r) throw new Error(`the draft was timed to ${read}: render ${r} first`);
  const pf = path.join(EP, r + '.parts.json');
  const P = fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, 'utf8')) : null;
  const wav = path.join(EP, r + '.wav');
  const draft = video || path.join(DRAFTS, path.basename(EP) + '.mp4');
  const LEN = secsOf(draft);
  const s = stats(wav, 0.3, null, 'highpass=f=80');
  const [l, rr] = s.ch.map((c) => c.rms);
  const mono = !(rr > -200) || Math.abs(l - rr) < 3 ? 'pan=mono|c0=0.5*c0+0.5*c1' : `pan=mono|c0=c${l > rr ? 0 : 1}`;
  const rate = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', wav], { encoding: 'utf8' }).trim();
  // a take too close keeps its words: the bass it gained comes off (a 9 dB shelf at 250 Hz took 6 dB off bass(), 12-21)
  const boom = bass(wav, 0.3), cut = boom > NEAR ? Math.min((boom - NEAR) / 0.67, 12) : 0;
  console.log(`bass +${boom.toFixed(1)} dB: ${cut ? `${cut.toFixed(1)} dB taken off under 250 Hz` : 'left as he sounds'}`);
  let g = `[0:a]${mono},highpass=f=80,highpass=f=80${cut ? `,lowshelf=f=250:g=${(-cut).toFixed(1)}` : ''},` +
    `asplit=${place.length}${place.map((_, i) => `[f${i}]`).join('')};`;
  place.forEach((p, i) => {
    const a = Math.max(p.s - Math.min(PRE, p.to), 0), b = p.e + POST;   // ⚠ a breath before the picture's 0 = a negative adelay
    g += `[f${i}]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st=${(b - a - 0.08).toFixed(3)}:d=0.08,` +
      `adelay=${Math.round((p.to - (p.s - a)) * 1000)}:all=1[l${i}];`;
  });
  // ⚠ a silent bed from 0: without it amix starts at the first line's delay and the WAV drops it (every line lands early)
  g += `aevalsrc=0:s=${rate}:d=${LEN}[bed];[bed]${place.map((_, i) => `[l${i}]`).join('')}amix=inputs=${place.length + 1}:normalize=0:dropout_transition=0,` +
    `apad,atrim=end=${LEN},acompressor=threshold=-26dB:ratio=3:attack=8:release=140,aformat=sample_rates=48000:channel_layouts=stereo[v]`;
  const vwav = path.join(EP, 'voice.wav');
  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', wav, '-filter_complex', g, '-map', '[v]', '-c:a', 'pcm_s24le', vwav]);
  const vI = loud(vwav);
  const both = (gain, out) => execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', vwav, '-i', draft, '-filter_complex',
    `[0:a]volume=${(-23 - vI).toFixed(2)}dB,asplit=2[v][sc];[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-6dB[k];` +
    `[k][sc]sidechaincompress=threshold=0.02:ratio=4:attack=5:release=300[kd];[v][kd]amix=inputs=2:normalize=0,volume=${gain.toFixed(2)}dB,` +
    `alimiter=limit=0.89:level=0:attack=2:release=60,atrim=end=${LEN}[m]`, '-map', '[m]', '-c:a', 'pcm_s24le', out]);
  const tmp = path.join(os.tmpdir(), 'chesswild-mix.wav');
  both(0, tmp);
  both(-23 - loud(tmp), tmp);
  const mp4 = path.join(DRAFTS, path.basename(EP) + ' (voice).mp4');
  execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', draft, '-i', tmp, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', mp4]);
  const secs = secsOf(mp4);
  if (Math.abs(secs - LEN) > 0.1) throw new Error(`${mp4} is ${secs} s, the draft ${LEN} s`);
  // ⚠ "adlib": true in the cuts = he said it his own way: the script's words would caption what he never said
  const cf = path.join(EP, r + '.cuts.json');
  if (fs.existsSync(cf) && JSON.parse(fs.readFileSync(cf, 'utf8')).adlib) fs.rmSync(path.join(EP, 'captions.srt'), { force: true });
  else if (P) fs.writeFileSync(path.join(EP, 'captions.srt'), srt(place, P));
  console.log(`${mp4}  ${secs.toFixed(1)} s · ${loud(mp4).toFixed(1)} LUFS · peak ${stats(tmp, 0, null).peak.toFixed(1)} dBFS`);
  place.forEach((p) => console.log(`  ${p.beat.padEnd(7)} ${p.to.toFixed(2)}–${(p.to + p.e - p.s).toFixed(2)} s`));
}

/** YouTube captions in his words: a cue a phrase (his | and sentence ends), a long one split after its middlemost comma,
 *  else at the space nearest its middle that does not end a line on "the", "to", "for"…; each timed by where its letters fall
 *  in his voiced time. */
function srt(place, P) {
  const ts = (t) => { const ms = Math.max(Math.round(t * 1000), 0); const p = (n, w) => String(n).padStart(w, '0');
    return `${p(Math.floor(ms / 3600000), 2)}:${p(Math.floor(ms / 60000) % 60, 2)}:${p(Math.floor(ms / 1000) % 60, 2)},${p(ms % 1000, 3)}`; };
  const halve = (s) => {
    if (s.length <= 42) return [s];
    const off = (k) => Math.abs(k - s.length / 2) + (/\b(the|an?|of|to|for|and|or|but|so|in|on|at|its|my|is|was)$/i.test(s.slice(0, k)) ? s.length : 0);
    let cut = -1, comma = -1;
    for (let k = 0; k < s.length; k++) if (s[k] === ' ') {
      if (cut < 0 || off(k) < off(cut)) cut = k;
      if (/[,;:]/.test(s[k - 1]) && k > 8 && s.length - k > 8 && (comma < 0 || off(k) < off(comma))) comma = k;
    }
    if (comma > 0) cut = comma;
    return [...halve(s.slice(0, cut)), ...halve(s.slice(cut + 1))];
  };
  const cues = [];
  place.forEach((pl, li) => {
    const p = P.find((x) => x.beat === pl.beat);
    const chunks = p.parts.flatMap((x) => x.split(/(?<=[.!?…])\s+/)).flatMap(halve);
    const said = p.voiced.reduce((x, s) => x + s[1] - s[0], 0);
    const total = chunks.reduce((x, c) => x + c.length + 1, 0);
    const v = (sec) => pl.to + sec - pl.s;
    const nextAt = place[li + 1] ? place[li + 1].to : Infinity;
    let c0 = 0;
    chunks.forEach((c, k) => {
      const a = v(at(p.voiced, said * c0 / total));
      c0 += c.length + 1;
      const b = k === chunks.length - 1 ? Math.min(v(p.b) + 0.4, nextAt - 0.05) : v(at(p.voiced, said * c0 / total));
      cues.push([a, b, c]);
    });
  });
  return cues.map((c, i) => `${i + 1}\r\n${ts(c[0])} --> ${ts(c[1])}\r\n${c[2]}\r\n`).join('\r\n');
}

const go = { level: () => level(+(name || 10)), meter, read, talk, check: () => verdict(path.join(EP, take + '.wav')), parts: () => parts(take),
  pace: () => plan(take), render: () => render(take), mix: () => mix(take) }[cmd];
if (!go) console.log('npm run voice -- level | meter | read|talk "<name>" | check|parts|pace|render|mix "<name>" read-N');
else Promise.resolve(go()).catch((e) => { console.error(e.message || e); process.exit(1); });
