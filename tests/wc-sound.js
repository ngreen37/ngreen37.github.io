/* wc-sound.js — what a match video sounds like (his 11-30 pick #2): every piece set down, every capture, every press of the
   clock, on its own frame. The board writes sounds.json as it records (main.gd _hear); this mixes it into one WAV.
   ⭐ HIS OWN KNOCKS FIRST: a take of his in Videos/ChessWild/sounds/take.wav is cut up and used, a piece set down several
   times, a pause, two pieces knocked together several times, a pause, the clock pressed several times. One kind recorded
   on its own (press.wav, knock.wav, capture.wav: his pen click came first, 12-02) wins over its part of the take. Until
   there is one, the sounds below stand in, made from nothing: no recording of anybody else's is in here.
   usage: node tests/wc-sound.js <sounds.json> <out.wav> [voice.wav]        to hear one mix
          node tests/wc-sound.js --try <folder>                            every stand-in, as its own file */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RATE = 48000;
// ⚠ his recordings stay in ChessWild/sounds wherever a video goes (WC_OUT): a preview in a scratch folder used to fall back
// to the stand-ins unless the sounds were copied in
const SOUNDS = process.env.WC_SOUNDS || path.join(os.homedir(), 'Videos', 'ChessWild', 'sounds');
const GROUPS = ['knock', 'capture', 'press'];     // the order he records them in
const PAUSE = 1.4;                                // seconds of quiet between one kind and the next
const GAP = 0.16;                                 // …and between one knock and the next
const APART = 0.35;                               // …in a kind recorded on its own, a second apart: a click and its release are one sound

/* ── a sound made from nothing ──────────────────────────────────────────────────────── */
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/* Struck wood: a handful of tones that die at their own rates, and the click of the two surfaces meeting. */
function struck(r, modes, click, secs) {
  const out = new Float32Array(Math.ceil(secs * RATE));
  const wob = 0.95 + 0.10 * r();
  for (const [f, decay, amp] of modes) {
    const w = 2 * Math.PI * f * wob * (0.985 + 0.03 * r()) / RATE, d = Math.exp(-1 / (decay * RATE)), ph = r() * 0.4;
    let e = amp;
    for (let i = 0; i < out.length; i++) { out[i] += e * Math.sin(w * i + ph); e *= d; }
  }
  // the click: a few milliseconds of noise, its lows taken off
  let lo = 0, e = click, d = Math.exp(-1 / (0.0028 * RATE));
  for (let i = 0; i < RATE * 0.02 && i < out.length; i++) {
    const n = r() * 2 - 1;
    lo += (n - lo) * 0.25;
    out[i] += (n - lo) * e;
    e *= d;
  }
  for (let i = 0; i < 24; i++) out[i] *= i / 24;
  return out;
}
function add(a, b, at, gain) {
  const o = Math.round(at * RATE), n = Math.max(a.length, o + b.length), out = n > a.length ? new Float32Array(n) : a;
  if (out !== a) out.set(a);
  for (let i = 0; i < b.length; i++) out[o + i] += b[i] * (gain === undefined ? 1 : gain);
  return out;
}
/* Noise through a moving low-pass, swelling and dying: a breath, a whoosh. */
function breath(r, secs, f0, f1, peak) {
  const n = Math.ceil(secs * RATE), out = new Float32Array(n);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n, f = f0 + (f1 - f0) * t, k = 1 - Math.exp(-2 * Math.PI * f / RATE);
    a += (r() * 2 - 1 - a) * k;
    b += (a - b) * k;
    out[i] = b * 3.2 * (t < peak ? Math.pow(t / peak, 2) : Math.pow((1 - t) / (1 - peak), 1.6));
  }
  return out;
}
function bell(freqs, secs, amp) {
  const out = new Float32Array(Math.ceil(secs * RATE));
  freqs.forEach(([f, at, g]) => {
    for (const [m, dk, a] of [[1, 0.55, 1], [2.76, 0.22, 0.32], [5.4, 0.09, 0.14]]) {
      const o = Math.round(at * RATE), w = 2 * Math.PI * f * m / RATE, d = Math.exp(-1 / (dk * RATE));
      let e = amp * g * a;
      for (let i = 0; o + i < out.length; i++) { out[o + i] += e * Math.sin(w * i) * Math.min(1, i / 60); e *= d; }
    }
  });
  return out;
}
/* A low drum: a tone that falls as it dies, and the skin. */
function drum(r, f0, f1, secs, amp) {
  const n = Math.ceil(secs * RATE), out = new Float32Array(n);
  let ph = 0, lo = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, f = f1 + (f0 - f1) * Math.exp(-t * 14);
    ph += 2 * Math.PI * f / RATE;
    lo += (r() * 2 - 1 - lo) * 0.08;
    out[i] = amp * (Math.sin(ph) * Math.exp(-t * (3.2 / secs)) + lo * 2.2 * Math.exp(-t * 38));
  }
  for (let i = 0; i < 96; i++) out[i] *= i / 96;
  return out;
}

const MAKE = {
  // a weighted piece set down on a wooden board
  knock: (r) => struck(r, [[168, 0.050, 0.62], [312, 0.034, 0.44], [547, 0.024, 0.34], [936, 0.014, 0.22], [1610, 0.008, 0.12]], 0.34, 0.32),
  // two pieces meeting, then the taker set down, then the taken one rolling off
  capture: (r) => {
    let s = struck(r, [[820, 0.016, 0.40], [1430, 0.012, 0.36], [2380, 0.008, 0.22], [3650, 0.005, 0.10]], 0.55, 0.20);
    s = add(s, MAKE.knock(r), 0.055, 1.05);
    let t = 0.20;
    for (let i = 0; i < 4; i++) { s = add(s, struck(r, [[410 + 60 * i, 0.016, 0.25], [980, 0.008, 0.15]], 0.16, 0.10), t, 0.42 * Math.pow(0.68, i)); t += 0.085 - 0.012 * i; }
    return s;
  },
  // a pen on the chess clock (his 12-01): its tip on the button, the button at the end of its travel, and the pen let go
  press: (r) => {
    let s = struck(r, [[3400, 0.0035, 0.34], [5600, 0.0020, 0.20]], 0.50, 0.05);
    s = add(s, struck(r, [[240, 0.016, 0.22], [620, 0.011, 0.46], [1180, 0.007, 0.40], [2350, 0.004, 0.26]], 0.36, 0.16), 0.009 + 0.004 * r(), 1);
    return add(s, struck(r, [[900, 0.006, 0.12], [2100, 0.003, 0.08]], 0.06, 0.05), 0.070 + 0.030 * r(), 1);
  },
  tick: (r) => struck(r, [[1250, 0.030, 0.42], [2510, 0.016, 0.22], [640, 0.022, 0.24]], 0.12, 0.22),
  open: (r) => {
    // a low note that swells up to the move
    const n = Math.ceil(1.75 * RATE), out = new Float32Array(n);
    let lo = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, g = Math.pow(t, 1.7) * (t > 0.97 ? (1 - t) / 0.03 : 1);
      lo += (r() * 2 - 1 - lo) * 0.02;
      out[i] = g * (0.34 * Math.sin(2 * Math.PI * 55 * i / RATE) + 0.22 * Math.sin(2 * Math.PI * 82.4 * i / RATE) + 0.10 * Math.sin(2 * Math.PI * 110.3 * i / RATE) + lo * 1.6);
    }
    return out;
  },
  hit: (r) => add(drum(r, 120, 38, 1.5, 0.95), MAKE.knock(r), 0, 0.9),
  title: (r) => add(drum(r, 96, 46, 0.9, 0.7), bell([[523.25, 0, 0.5], [783.99, 0.07, 0.4]], 1.3, 0.16), 0.02),
  why: (r) => breath(r, 0.55, 300, 2600, 0.7),
  ghost: () => bell([[1174.66, 0, 1], [1760, 0.012, 0.5]], 0.5, 0.20),
  told: () => bell([[659.25, 0, 1], [987.77, 0.13, 1]], 1.2, 0.20),
  bow: (r) => add(breath(r, 1.3, 500, 140, 0.35), drum(r, 70, 40, 1.4, 0.45), 0.35),
  score: () => bell([[783.99, 0, 0.8], [987.77, 0.12, 0.8], [1174.66, 0.24, 1]], 1.6, 0.17),
  bolt: (r) => {
    const n = Math.ceil(0.7 * RATE), out = new Float32Array(n);
    let a = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      a += (r() * 2 - 1 - a) * (0.06 + 0.5 * Math.exp(-t * 22));
      out[i] = a * 1.3 * Math.exp(-t * 6.5) * (r() < 0.02 ? 1.6 : 1);
    }
    return out;
  },
};
// the choices come up one by one, and the dark side of the lightning
MAKE.option = () => bell([[783.99, 0, 0.8]], 0.4, 0.16);
MAKE.thunder = (r) => {
  const n = Math.ceil(1.1 * RATE), out = new Float32Array(n);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    a += (r() * 2 - 1 - a) * (0.02 + 0.30 * Math.exp(-t * 30));
    b += (a - b) * 0.25;
    out[i] = (b * 5.5 * Math.exp(-t * 3.6) + 0.30 * Math.sin(2 * Math.PI * (34 + 22 * Math.exp(-t * 5)) * t) * Math.exp(-t * 3.2)) * (r() < 0.01 ? 1.5 : 1);
  }
  for (let i = 0; i < 200; i++) out[i] *= i / 200;
  return out;
};
MAKE.castle = (r) => add(MAKE.knock(r), MAKE.knock(r), 0.17, 0.85);

/* How loud each is beside the others, of 1. ⚑ The pen is 0 (his 12-02: "the pen clicking is way too much"). */
const LOUD = { knock: 0.50, capture: 0.62, castle: 0.50, press: 0, tick: 0.46, open: 0.62, hit: 0.85, title: 0.62, why: 0.30,
  ghost: 0.62, told: 0.75, bow: 0.45, score: 0.80, bolt: 0.42, thunder: 0.50, option: 0.60 };

/* ── his take ───────────────────────────────────────────────────────────────────────── */
function decode(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength - raw.byteLength % 4));
}
/* A take cut into its knocks: [[start, end]…] in samples, by where it is quiet. The quiet is read off the take itself. */
function knocksIn(s, gap) {
  const step = Math.round(0.005 * RATE), env = [], apart = gap || GAP;
  for (let i = 0; i + step <= s.length; i += step) { let p = 0; for (let j = 0; j < step; j++) p = Math.max(p, Math.abs(s[i + j])); env.push(p); }
  const sorted = env.slice().sort((a, b) => a - b), floor = sorted[Math.floor(sorted.length * 0.5)] || 0, top = sorted[sorted.length - 1] || 0;
  const on = Math.max(floor * 4, top * 0.10);
  const out = [];
  let a = -1, quiet = 0;
  env.forEach((p, i) => {
    if (p >= on) { if (a < 0) a = i; quiet = 0; }
    else if (a >= 0 && ++quiet * 0.005 >= apart) { out.push([Math.max(0, a - 1) * step, (i - quiet + 24) * step]); a = -1; quiet = 0; }
  });
  if (a >= 0) out.push([Math.max(0, a - 1) * step, s.length]);
  return out;
}
/* …and the knocks into the three kinds, at the two longest pauses (each at least PAUSE). ⚠ Not at every pause that long:
   two pieces knocked together every two seconds would each be a kind of their own. */
function groupsOf(list) {
  const rest = list.map((k, i) => [i, i ? (k[0] - list[i - 1][1]) / RATE : 0]).filter((g) => g[1] >= PAUSE)
    .sort((a, b) => b[1] - a[1]).slice(0, 2).map((g) => g[0]);
  const out = [[]];
  list.forEach((k, i) => { if (rest.includes(i)) out.push([]); out[out.length - 1].push(k); });
  return out;
}
/* Each one at most 0.6 s and faded out, then all of them turned by ONE gain, so a soft press stays soft (his 12-02: "use natural
   variety") and together they are as loud as the stand-in they take the place of. ⚠ By weighted energy, not by peak: a real click
   is sharper than a made one, and matched by peak his pen came out 6 dB under the stand-in. */
function clips(s, list, kind) {
  const out = list.map(([a, b]) => {
    const c = s.slice(a, Math.min(b, a + Math.round(0.6 * RATE)));
    for (let i = 0; i < 400 && i < c.length; i++) c[c.length - 1 - i] *= i / 400;
    return c;
  });
  const g = Math.sqrt(energy(Array.from({ length: 8 }, (_, i) => MAKE[kind](rng(i * 31 + 7)))) / energy(out));
  return Number.isFinite(g) ? out.map((c) => c.map((v) => v * g)) : out;
}
/* Their mean energy as the loudness meter weighs it, each padded so its last tenth of a second counts. */
function energy(list) {
  return list.reduce((sum, c) => {
    const p = new Float32Array((Math.ceil(c.length / (RATE / 10)) + 1) * (RATE / 10));
    p.set(c);
    return sum + tenths(p).reduce((a, b) => a + b, 0);
  }, 0) / list.length;
}
const found = (dir, name) => ['wav', 'm4a', 'mp3', 'aac', 'flac'].map((e) => path.join(dir, name + '.' + e)).filter((x) => fs.existsSync(x))[0];
/* ⭐ HIS GUITAR (his 12-03, #9): title.wav / score.wav played whole under the title card and the score, from its first sound,
   at most STING_MAX, faded out, as loud as the stand-in it replaces. */
const STINGS = ['title', 'score'], STING_MAX = 3.0;
function whole(s, kind) {
  // ⚠ from its first note by level, not knocksIn: a sting with no quiet in it (his first take) has no onset to find
  let top = 0, a = 0;
  for (const v of s) top = Math.max(top, Math.abs(v));
  if (!top) return null;
  while (a < s.length && Math.abs(s[a]) < top * 0.05) a++;
  a = Math.max(0, a - Math.round(0.01 * RATE));
  const c = s.slice(a, Math.min(s.length, a + Math.round(STING_MAX * RATE))), fade = Math.min(c.length, Math.round(0.25 * RATE));
  for (let i = 0; i < fade; i++) c[c.length - 1 - i] *= i / fade;
  const g = Math.sqrt(energy(Array.from({ length: 8 }, (_, i) => MAKE[kind](rng(i * 31 + 7)))) / energy([c]));
  return Number.isFinite(g) ? c.map((v) => v * g) : c;
}
/* His sounds in a folder: { kind: [clip…] }, the kinds he has not recorded left to the stand-ins. */
function own(dir, log) {
  const out = {}, f = found(dir, 'take');
  if (f) {
    const s = decode(f), groups = groupsOf(knocksIn(s));
    if (groups.length >= 3) GROUPS.forEach((g, gi) => { out[g] = clips(s, groups[gi], g); });
    else if (log) log('  ⚠ ' + f + ' has ' + groups.length + ' group(s) of sounds, not three (pieces set down · pieces knocked together · the clock, '
      + PAUSE + ' s of quiet between): the stand-ins are used');
  }
  GROUPS.forEach((g) => { const one = found(dir, g); if (one) { const s = decode(one); out[g] = clips(s, knocksIn(s, APART), g); } });
  STINGS.forEach((k) => { const one = found(dir, k), c = one ? whole(decode(one), k) : null; if (c) out[k] = [c]; });
  // ⚠ add() writes into its first array when the second ends inside it: unsliced, a long knock became a castle for every move
  if (out.knock) out.castle = out.knock.map((c, i) => add(c.slice(), out.knock[(i + 1) % out.knock.length], 0.17, 0.85));
  const mine = GROUPS.concat(STINGS).filter((g) => out[g]);
  if (log && mine.length) log('  his own sounds: ' + mine.map((g) => out[g].length + ' ' + g).join(', '));
  // softest first: a move's weight picks its third (band)
  Object.keys(out).forEach((k) => { out[k] = out[k].map((c) => [energy([c]), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); });
  return out;
}
let HIS = null;
const his = (log) => HIS || (HIS = own(SOUNDS, log));
const use = (x) => { HIS = x; };

/* ── the mix ────────────────────────────────────────────────────────────────────────── */
/* ⭐ How hard a move lands (his 12-03: "the loudest moves for intense moves (critical plays, long pauses, capitalizing on
   mistakes, etc)"): loud for a move the cut plays slow, ten minutes or more on the clock, a graded mistake or the move that
   punishes it, mate; mid for the rest. ⭐ SILENT IN THE BOOK (his 12-03: "Make silent the moves until they leave Book Moves ...
   We love opening theory here"): every move up to the first one that is not book. One back in book after that is heard. */
const LONG_PAUSE = 600, HARD = 1.35, LANDS = ['knock', 'capture', 'castle'];
function weightOf(e) {
  return e.slow || e.turn || e.mate || e.spent >= LONG_PAUSE ? 'loud' : 'mid';
}
/* Which of his takes a weight draws on, softest first: the middle half, or the loudest third. */
function band(list, w) {
  const n = list.length, q = Math.floor(n / 4);
  return w === 'loud' ? list.slice(n - Math.max(1, Math.ceil(n / 3))) : list.slice(q, n - q);
}
function gainOf(e) {
  let g = LOUD[e.kind] === undefined ? 0 : LOUD[e.kind];
  if (e.fast) g *= 0.62;
  if (weightOf(e) === 'loud') g *= HARD;
  if (e.check) g *= 1.12;
  if (e.kind === 'ghost' && e.capture) g *= 1.3;
  if (e.power !== undefined) g *= 0.18 + 1.25 * e.power;        // as loud as the swing was big
  return g;
}
/* Every event's sound at its own time: { left, right }, as long as the video. `only`: the kinds there are so far, or all. */
function mix(data, log, only) {
  const secs = data.frames / data.fps, n = Math.ceil(secs * RATE), L = new Float32Array(n), R = new Float32Array(n), own = his(log);
  let i = 0, theory = true;
  for (const e of data.events) {
    i++;
    if (LANDS.includes(e.kind) && (theory = theory && !!e.book)) continue;
    const g = gainOf(e);
    if (!g || (only && !only.includes(e.kind))) continue;
    const list = own[e.kind] && own[e.kind].length ? band(own[e.kind], weightOf(e)) : null;
    const s = list ? list[(i * 7) % list.length] : MAKE[e.kind] ? MAKE[e.kind](rng(i * 31 + 7)) : null;
    if (!s) continue;
    const x = Math.max(-1, Math.min(1, e.x || 0)) * 0.35, gl = g * (1 - Math.max(0, x)), gr = g * (1 + Math.min(0, x)), o = Math.round(e.t * RATE);
    for (let k = 0; k < s.length && o + k < n; k++) { if (o + k < 0) continue; L[o + k] += s[k] * gl; R[o + k] += s[k] * gr; }
  }
  room(L, R);
  return { left: L, right: R };
}
/* A room round it: without one, a knock made from nothing sounds like a knock made from nothing. Four delays feeding
   themselves and each other. ⛑ NO HISS UNDER IT (his 12-03: "can you soften the background noise"): the faint air of a hall that
   kept the quiet from being silent came out at -56 dB the whole video. */
function room(L, R) {
  const d = [1327, 1693, 2039, 2473].map((x) => ({ b: new Float32Array(x), i: 0, lp: 0 }));
  for (let i = 0; i < L.length; i++) {
    const x = (L[i] + R[i]) * 0.5, o = d.map((q) => q.b[q.i]), sum = (o[0] + o[1] + o[2] + o[3]) * 0.5;
    d.forEach((q, k) => {
      q.lp += ((o[k] - sum) - q.lp) * 0.42;
      q.b[q.i] = x * 0.5 + q.lp * 0.70;
      q.i = (q.i + 1) % q.b.length;
    });
    L[i] += (o[0] + o[2]) * 0.16;
    R[i] += (o[1] + o[3]) * 0.16;
  }
}
/* How loud it is, by the number YouTube reads (BS.1770 at 48 kHz: weighed for the ear, the quiet left out). */
function tenths(x) {
  const hop = RATE / 10, out = [];
  let a = 0, b = 0, c = 0, d = 0, sum = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], s = 1.53512485958697 * v + a;
    a = -2.69169618940638 * v + 1.69065929318241 * s + b;
    b = 1.19839281085285 * v - 0.73248077421585 * s;
    const w = s + c;
    c = -2 * s + 1.99004745483398 * w + d;
    d = s - 0.99007225036621 * w;
    sum += w * w;
    if ((i + 1) % hop === 0) { out.push(sum / hop); sum = 0; }
  }
  return out;
}
function lufs(left, right) {
  const l = tenths(left), r = tenths(right), z = [];
  for (let i = 0; i + 4 <= l.length; i++) z.push((l[i] + l[i + 1] + l[i + 2] + l[i + 3] + r[i] + r[i + 1] + r[i + 2] + r[i + 3]) / 4);
  const loud = (x) => -0.691 + 10 * Math.log10(x), mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
  const heard = z.filter((x) => loud(x) > -70);
  if (!heard.length) return -70;
  return loud(mean(heard.filter((x) => loud(x) > loud(mean(heard)) - 10)));
}
/* Turned up `drive` times and never past `to`: the gain is down before a peak gets there and back up over a twentieth of
   a second, so nothing is flattened. */
function limited(m, drive, to) {
  const step = RATE / 1000, n = Math.ceil(m.left.length / step), need = new Float32Array(n).fill(1), g = new Float32Array(n + 1);
  for (let b = 0; b < n; b++) {
    let p = 0;
    for (let i = b * step; i < Math.min(m.left.length, (b + 1) * step); i++) p = Math.max(p, Math.abs(m.left[i]), Math.abs(m.right[i]));
    if (p * drive > to) need[b] = to / (p * drive);
  }
  let cur = 1;
  for (let b = 0; b <= n; b++) {
    let least = 1;
    for (let k = Math.max(0, b - 1); k <= Math.min(n - 1, b + 3); k++) least = Math.min(least, need[k]);
    cur = Math.min(least, cur + (1 - cur) * 0.02);
    g[b] = cur;
  }
  const turn = (c) => c.map((v, i) => { const b = Math.floor(i / step), f = i / step - b; return v * drive * (g[b] + (g[b + 1] - g[b]) * f); });
  return { left: turn(m.left), right: turn(m.right) };
}
/* Every cut is turned to the same number on the scale YouTube plays at -14. ⭐ -23, HIS EARS (12-03: at -17 his pieces were "a
   bit too loud upon first listen", then "turn the whole video down another 2 dB" from -21). ⚠ Until 11-30 the loudest hit set
   the level of the whole video: Game 6's long cut measured -21 and its short one -18. */
const LOUDNESS = -23, MOST = 14, LEAST = 0.05;
/* ⚠ Down as well as up: at -21 a mix with one big hit in it was already louder than that untouched, and only ever turned up
   it stayed 2.4 dB over. */
function level(m, to) {
  let lo = LEAST, hi = MOST, drive = MOST, out = limited(m, hi, to);
  if (lufs(out.left, out.right) > LOUDNESS) {
    for (let i = 0; i < 10; i++) {
      const mid = Math.sqrt(lo * hi), t = limited(m, mid, to);
      if (lufs(t.left, t.right) > LOUDNESS) hi = mid; else lo = mid;
    }
    drive = lo;
    out = limited(m, lo, to);
  }
  m.left.set(out.left);
  m.right.set(out.right);
  return { lufs: lufs(m.left, m.right), drive: drive };
}
function quieter(m, drive, to) {
  const out = limited(m, drive, to);
  m.left.set(out.left);
  m.right.set(out.right);
  return { lufs: lufs(m.left, m.right), drive: drive };
}
function wav(file, left, right) {
  const n = left.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(file, b);
}

/* sounds.json → one WAV as long as the video, his voice over it when there is one (the knocks lower under it).
   ⭐ `only`: some of them (his 12-01: "REALLY slow-roll those. We'll start with just the pen clicking the chess clock"). ⚠ They are
   as loud as they will be among the rest, never brought up to LOUDNESS by themselves: a click alone would be a hammer. */
function make(json, out, voice, log, only) {
  const data = JSON.parse(fs.readFileSync(json, 'utf8')), m = mix(data, log, only);
  if (voice) {
    const v = decode(voice);
    for (let i = 0; i < m.left.length; i++) { const x = i < v.length ? v[i] : 0; m.left[i] = m.left[i] * 0.55 + x * 0.95; m.right[i] = m.right[i] * 0.55 + x * 0.95; }
  }
  const part = only && !voice && data.events.some((e) => !only.includes(e.kind));
  const l = part ? quieter(m, level(mix(data, null), 0.89).drive, 0.89) : level(m, 0.89);
  wav(out, m.left, m.right);
  return { events: data.events.filter((e) => !only || only.includes(e.kind)).length, secs: data.frames / data.fps, lufs: +l.lufs.toFixed(1) };
}

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a[0] === '--try' && a[1]) {
    fs.mkdirSync(a[1], { recursive: true });
    Object.keys(MAKE).forEach((k, i) => {
      const s = MAKE[k](rng(i * 17 + 3)), L = new Float32Array(s.length + RATE), R = new Float32Array(s.length + RATE);
      for (let j = 0; j < s.length; j++) { L[j] = s[j] * LOUD[k]; R[j] = s[j] * LOUD[k]; }
      room(L, R);
      wav(path.join(a[1], k + '.wav'), L, R);
    });
    console.log('→ ' + a[1] + ': ' + Object.keys(MAKE).length + ' sounds');
  } else if (a.length >= 2) console.log(JSON.stringify(make(a[0], a[1], a[2], console.log)));
  else console.log('usage: node tests/wc-sound.js <sounds.json> <out.wav> [voice]  |  --try <folder>');
}
module.exports = { make: make, mix: mix, level: level, lufs: lufs, LOUDNESS: LOUDNESS, knocksIn: knocksIn, groupsOf: groupsOf, gainOf: gainOf, MAKE: MAKE, LOUD: LOUD, RATE: RATE, rng: rng,
  own: own, use: use, wav: wav, decode: decode, SOUNDS: SOUNDS, weightOf: weightOf, band: band, STINGS: STINGS, STING_MAX: STING_MAX };
