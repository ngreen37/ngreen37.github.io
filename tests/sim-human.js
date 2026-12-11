/* How much like a PERSON does each bot play? Grades bots on real positions from real rapid games (gen-human-pool.js,
 * scored by human-eval.js) against what the person who sat there actually played.
 *   node tests/sim-human.js --pool=<scored.jsonl> [--seats=400,750,1000,1200] [--set='{"noise":200}'] [--shard=1/4]
 *   node tests/sim-human.js --merge=<out1>,<out2>…      one table from shards
 * Per seat, on the Lichess rapid band its rating maps to (±100), it prints:
 *   match   the share of positions where the bot played the person's move
 *   shape   best / inaccuracy / mistake / blunder shares, the bot's against the people's (Lichess's own rule: a move
 *           that drops the win chance 5 / 10 / 15 points), and their distance (0 = the same shape)
 *   same    of the people's blunders, the share the bot made too, move for move
 *   aim     what refuted the blunders, the people's and the bot's: a quiet move / a capture elsewhere / a capture of the
 *           piece just moved / a recapture, the shares of each and their distance (pjcc-chess-ai.js's own words)
 * ⚠ THE BAND IS A CONVERSION, NOT A FACT: chess.com rapid (what the seats' numbers mean) to Lichess rapid, chained
 * through ChessGoals' July 2026 survey (chessgoals.com/rating-comparison), extrapolated under chess.com 815. */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const AI = require(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'));
const ENG = {};
new Function('self', fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-gauntlet-engine.js'), 'utf8'))(ENG);

const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith('--' + n + '=')); return h ? h.slice(n.length + 3) : d; };

/* chess.com rapid → Lichess rapid: ChessGoals' two tables (both keyed on chess.com blitz), chained. */
const CG = [[815, 1290], [1085, 1490], [1255, 1615], [1420, 1740], [1580, 1850], [1730, 1960], [1870, 2065], [1995, 2165]];
function lichessFor(r) {
  let i = 0;
  while (i < CG.length - 2 && r > CG[i + 1][0]) i++;
  const [a, b] = [CG[i], CG[i + 1]];
  return Math.round(a[1] + (r - a[0]) * (b[1] - a[1]) / (b[0] - a[0]));
}
const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
const CLASS = ['best', 'inacc', 'mistake', 'blunder'];
const classOf = (drop) => (drop >= 15 ? 3 : drop >= 10 ? 2 : drop >= 5 ? 1 : 0);
const uci = (m) => (m ? C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '') : '');

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function tally() { return { n: 0, match: 0, hc: [0, 0, 0, 0], bc: [0, 0, 0, 0], hBl: 0, same: 0, hLoss: 0, bLoss: 0, ha: [0, 0, 0, 0], ba: [0, 0, 0, 0] }; }
const AIMS = ['quiet', 'other', 'mover', 'took'];
const find = (S, u) => C.legalMoves(S).find((m) => uci(m) === u);
function aimOf(S, u, re) {
  const m = find(S, u); if (!m) return -1;
  const S2 = C.makeMove(S, m), r = re && re[u] ? find(S2, re[u]) : null;
  if (!r) return -1;
  return AIMS.indexOf((!S2.b[r.to] && !r.ep) ? 'quiet' : r.to === S2.took ? 'took' : r.to === m.to ? 'mover' : 'other');
}
function print(rows) {
  console.log('seat   band        n   match   people b/i/m/B %        bot b/i/m/B %          dist   same   loss people/bot' +
    '   aim q/o/m/t % people · bot   dist');
  for (const [seat, t] of rows) {
    const pc = (a) => a.map((x) => String(Math.round(100 * x / t.n)).padStart(3)).join(' ');
    const dist = t.hc.reduce((s, h, i) => s + Math.abs(h - t.bc[i]), 0) / (2 * t.n);
    const hs = t.ha.reduce((a, b) => a + b, 0) || 1, bs = t.ba.reduce((a, b) => a + b, 0) || 1;
    const ap = (a, s) => a.map((x) => String(Math.round(100 * x / s)).padStart(3)).join(' ');
    const ad = t.ha.reduce((s, h, i) => s + Math.abs(h / hs - t.ba[i] / bs), 0) / 2;
    console.log(String(seat).padEnd(6) + ('~' + lichessFor(seat)).padEnd(8) + String(t.n).padStart(5) +
      (100 * t.match / t.n).toFixed(1).padStart(7) + '%   ' + pc(t.hc) + '      ' + pc(t.bc) + '     ' +
      dist.toFixed(2).padStart(5) + (t.hBl ? (100 * t.same / t.hBl).toFixed(0) + '%' : '-').padStart(7) +
      '   ' + (t.hLoss / t.n).toFixed(1) + ' / ' + (t.bLoss / t.n).toFixed(1) +
      '    ' + ap(t.ha, hs) + ' · ' + ap(t.ba, bs) + '   ' + ad.toFixed(2));
  }
}

if (arg('merge')) {
  const all = new Map();
  for (const f of arg('merge').split(',')) for (const [seat, t] of JSON.parse(fs.readFileSync(f, 'utf8'))) {
    const a = all.get(seat) || tally();
    for (const k of ['n', 'match', 'hBl', 'same', 'hLoss', 'bLoss']) a[k] += t[k];
    for (let i = 0; i < 4; i++) { a.hc[i] += t.hc[i]; a.bc[i] += t.bc[i]; a.ha[i] += t.ha[i]; a.ba[i] += t.ba[i]; }
    all.set(seat, a);
  }
  print([...all].sort((a, b) => a[0] - b[0]));
  process.exit(0);
}

const pool = fs.readFileSync(arg('pool'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const SEATS = arg('seats', '400,750,1000,1200').split(',').map(Number);
const SET = JSON.parse(arg('set', '{}'));
const [si, sn] = arg('shard', '1/1').split('/').map(Number);
const rows = [];
for (const seat of SEATS) {
  const want = lichessFor(seat), P = Object.assign({}, ENG.PJCCGauntletEngine.personaForElo(seat), SET, { timeMs: 60000 });
  const t = tally();
  pool.forEach((q, k) => {
    if (Math.abs(q.elo - want) > 100 || k % sn !== si - 1) return;
    const S = C.parseFEN(q.fen);
    S.took = q.took === '-' ? -1 : C.sqFromName(q.took);
    const rng = mulberry32(seat * 100003 + k);
    Math.random = rng;
    // a plan seeded per position (a game's is drawn once); no undo: a position here carries no move before it
    const mine = uci(AI.bestMove(S, Object.assign({}, P, { ideaSeed: Math.imul(seat * 100003 + k, 2654435761) >>> 0 })));
    const top = winPct(q.ev[q.best]);
    const hc = classOf(top - winPct(q.ev[q.uci])), bc = classOf(top - winPct(q.ev[mine] === undefined ? -1500 : q.ev[mine]));
    t.n++; t.hc[hc]++; t.bc[bc]++;
    t.hLoss += top - winPct(q.ev[q.uci]); t.bLoss += top - winPct(q.ev[mine] === undefined ? -1500 : q.ev[mine]);
    if (mine === q.uci) t.match++;
    if (hc === 3) { t.hBl++; if (mine === q.uci) t.same++; const a = aimOf(S, q.uci, q.re); if (a >= 0) t.ha[a]++; }
    if (bc === 3) { const a = aimOf(S, mine, q.re); if (a >= 0) t.ba[a]++; }
  });
  rows.push([seat, t]);
}
if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(rows));
else print(rows);
