/* Real people's moves, by rating, from the Lichess open database (CC0: database.lichess.org).
 *   curl -s -r 0-600000000 https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst \
 *     | node tests/gen-human-pool.js --per=800 --out=<file>
 * Rapid games only, the two players within 200 of each other, ended by mate, resignation, a draw or the clock.
 * ONE position per game: a random ply from 10 on, the mover with 30 s or more left after it. Writes one JSON line
 * per position: band, elo, tc, clk, ply, fen, took, uci. ⚠ No names: a player is a rating here, nothing else.
 * Then `human-eval.js` scores every legal move with Stockfish, and `sim-human.js` sets the bots against it. */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const C = require(path.join(__dirname, '..', 'assets/js/pjcc-chess.js'));

const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith('--' + n + '=')); return h ? h.slice(n.length + 3) : d; };
const PER = +arg('per', 800), OUT = arg('out', path.join(__dirname, 'human-pool.jsonl'));
const BANDS = arg('bands', '600,800,1000,1200,1400,1600,1800,2000,2200').split(',').map(Number);
const FROM_PLY = 10, MIN_CLK = 30;

let seed = +arg('seed', 7);
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const SAN = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQ]))?[+#]?$/;
function sanMove(S, san) {
  const lm = C.legalMoves(S);
  const c = /^O-O(-O)?/.exec(san);
  if (c) return lm.find((m) => m.castle && (c[1] ? /q/i : /k/i).test(m.castle)) || null;
  const x = SAN.exec(san);
  if (!x) return null;
  const piece = x[1] || 'P', to = C.sqFromName(x[4]), promo = x[5] || null;
  const hit = lm.filter((m) => m.to === to && !m.castle && S.b[m.from].toUpperCase() === piece
    && (!x[2] || C.nameFromSq(m.from)[0] === x[2]) && (!x[3] || C.nameFromSq(m.from)[1] === x[3])
    && (m.promo ? !!promo && m.promo.toUpperCase() === promo : !promo));
  return hit.length === 1 ? hit[0] : null;
}
const uci = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '');
const secs = (s) => s.split(':').reduce((a, v) => a * 60 + +v, 0);

const have = new Map(BANDS.map((b) => [b, 0]));
const seen = { games: 0, rapid: 0, kept: 0, bad: 0 };
fs.writeFileSync(OUT, '');

function game(txt) {
  seen.games++;
  const H = {};
  const cut = txt.indexOf('\n\n');
  if (cut < 0) return;
  for (const l of txt.slice(0, cut).split('\n')) { const h = /^\[(\w+) "(.*)"\]$/.exec(l); if (h) H[h[1]] = h[2]; }
  if (!/^Rated Rapid/.test(H.Event || '') || !/^(Normal|Time forfeit)$/.test(H.Termination || '')) return;
  seen.rapid++;
  const elo = { w: +H.WhiteElo, b: +H.BlackElo };
  if (!(elo.w > 0 && elo.b > 0) || Math.abs(elo.w - elo.b) > 200) return;
  const open = ['w', 'b'].filter((s) => have.get(Math.floor(elo[s] / 200) * 200) < PER);
  if (!open.length) return;
  const side = open[(rnd() * open.length) | 0], band = Math.floor(elo[side] / 200) * 200;

  const sans = [], clk = [];
  const re = /\{([^}]*)\}|\d+\.(?:\.\.)?|(1-0|0-1|1\/2-1\/2|\*)|([^\s{}]+)/g, moves = txt.slice(cut + 2);
  let t;
  while ((t = re.exec(moves))) {
    if (t[1] !== undefined) { const k = /\[%clk ([\d:]+)\]/.exec(t[1]); if (k && sans.length) clk[sans.length - 1] = secs(k[1]); }
    else if (t[3]) sans.push(t[3].replace(/[!?]+$/, ''));
  }
  const plies = [];
  for (let p = side === 'w' ? FROM_PLY : FROM_PLY + 1; p < sans.length; p += 2) if (clk[p] >= MIN_CLK) plies.push(p);
  if (!plies.length) return;
  const at = plies[(rnd() * plies.length) | 0];

  let S = C.parseFEN(C.START_FEN);
  for (let p = 0; p < at; p++) {
    const m = sanMove(S, sans[p]);
    if (!m) { seen.bad++; return; }
    S = C.makeMove(S, m);
  }
  const m = sanMove(S, sans[at]);
  if (!m || C.legalMoves(S).length < 2) { if (!m) seen.bad++; return; }
  fs.appendFileSync(OUT, JSON.stringify({ band, elo: elo[side], tc: H.TimeControl, clk: clk[at], ply: at,
    fen: C.toFEN(S), took: S.took >= 0 ? C.nameFromSq(S.took) : '-', uci: uci(m) }) + '\n');
  have.set(band, have.get(band) + 1);
  seen.kept++;
}

let buf = '', done = false;
const finish = (why) => {
  if (done) return; done = true;
  console.log(why + ' · ' + seen.games + ' games read, ' + seen.rapid + ' rapid, ' + seen.kept + ' positions kept' +
    (seen.bad ? ', ' + seen.bad + ' unreadable' : ''));
  console.log([...have].map(([b, n]) => b + ':' + n).join('  '));
  process.exit(0);
};
/* ⚠ Lichess writes PARALLEL zstd: each frame follows a 4-byte skippable frame holding its compressed size, and
   node's decoder stops at the first one ("Unknown frame descriptor"). This hands it the real frames only. */
const { Transform } = require('stream');
let held = Buffer.alloc(0), next = -1;
const frames = new Transform({ transform(chunk, enc, cb) {
  held = Buffer.concat([held, chunk]);
  for (;;) {
    if (next === Infinity) { this.push(held); held = Buffer.alloc(0); break; }
    if (next >= 0) { if (held.length < next) break; this.push(held.subarray(0, next)); held = held.subarray(next); next = -1; continue; }
    if (held.length < 8) break;
    const magic = held.readUInt32LE(0);
    if ((magic & 0xFFFFFFF0) !== 0x184D2A50) { this.push(held); held = Buffer.alloc(0); next = Infinity; break; }
    const size = held.readUInt32LE(4);
    if (held.length < 8 + size) break;
    if (size === 4) next = held.readUInt32LE(8);
    held = held.subarray(8 + size);
  }
  cb();
} });
const z = zlib.createZstdDecompress();
z.setEncoding('utf8');
z.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n\n[Event ', 1)) >= 0) {
    game(buf.slice(0, i));
    buf = buf.slice(i + 2);
    if ([...have.values()].every((n) => n >= PER)) finish('every band full');
  }
});
z.on('error', () => finish('stream ended'));
z.on('end', () => finish('stream ended'));
process.stdin.pipe(frames).pipe(z);
