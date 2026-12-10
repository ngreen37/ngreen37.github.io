#!/usr/bin/env node
/* tests/gen-takeback-pool.js — the take-backs tests/takeback.check.js holds the bots to, PROVED at build time.
   ⛔ his 12-10: "It's important that bots automatically know, if they are above like 800, to exchange minor and major
   pieces almost all of the time."
   A candidate is the position right after a knight, bishop, rook or queen was taken, where the loser can take back on
   that square. Full-strength Stockfish (the vendored engine, depth 12) scores every take-back on its own and the best of
   every other move; it is kept when the best take-back beats everything else by MARGIN and the game is not already
   decided (|score| <= EVEN, no mate). `good` is every take-back that still beats everything else by GOOD.
   `simple` marks a plain trade: taken by a minor or major, one way back that is right, even, not in check.
   ⚠ NEVER HAND-EDIT the fixture: rerun this. Self-play is Stockfish's own dice, so a rerun is a new pool, not the same.
     node tests/gen-takeback-pool.js [--selfplay=64] a.pgn b.pgn …   → tests/fixtures/takeback-pool.json */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const SYS = require(path.join(ROOT, 'assets/js/pjcc-systems.js'));
const OUT = path.join(ROOT, 'tests/fixtures/takeback-pool.json');
const DEPTH = 12, MARGIN = 200, GOOD = 150, EVEN = 1200;
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const SELFPLAY = +arg('selfplay', 64) | 0;
const PGNS = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const sf = require(path.join(ROOT, 'assets/vendor/stockfish/stockfish.js'))();
let waiting = null;
sf.onmessage = (l) => { if (waiting) waiting(String(l)); };
const ask = (cmds, until) => new Promise((res) => {
  const lines = [];
  waiting = (l) => { lines.push(l); if (until(l)) { waiting = null; res(lines); } };
  cmds.forEach((c) => sf.postMessage(c));
});
const done = (l) => /^bestmove/.test(l);
const uci = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '');
function score(lines) {
  let s = null;
  for (const l of lines) {
    const m = / score (cp|mate) (-?\d+)/.exec(l);
    if (m && /^info depth/.test(l) && !/ (lower|upper)bound/.test(l)) s = m[1] === 'mate' ? (+m[2] > 0 ? 10000 - +m[2] : -10000 - +m[2]) : +m[2];
  }
  return s;
}

/* a capture of a minor or major the loser can answer on the same square */
function candidate(S, m, src, out) {
  const victim = S.b[m.to];
  if (!victim || !/[nbrq]/i.test(victim)) return;
  const N = C.makeMove(S, m);
  const back = C.legalMoves(N).filter((x) => x.to === m.to).map(uci);
  if (back.length) out.push({ fen: C.toFEN(N), sq: C.nameFromSq(m.to), lost: victim.toLowerCase(), back, src });
}

function fromPgn(file, out) {
  const strip = (s) => s.replace(/[+#!?]/g, '');
  for (const block of fs.readFileSync(file, 'utf8').replace(/\r/g, '').split(/\n(?=\[Event )/)) {
    const tags = {};
    block.replace(/\[(\w+) "([^"]*)"\]/g, (_, k, v) => { tags[k] = v; });
    const toks = block.replace(/\[[^\]]*\]/g, '').replace(/\{[^}]*\}/g, '').replace(/\([^)]*\)/g, '').replace(/\$\d+/g, '')
      .split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, '')).filter(Boolean);
    let S = C.parseFEN(tags.FEN || C.START_FEN);
    for (let i = 0; i < toks.length; i++) {
      const m = C.legalMoves(S).find((x) => strip(C.toSAN(S, x)) === strip(toks[i]));
      if (!m) break;
      candidate(S, m, (tags.White || '?') + '–' + (tags.Black || '?') + ' ' + (tags.Round || '') + ' ply ' + (i + 1), out);
      S = C.makeMove(S, m);
    }
  }
}

/* every White system against every Black one, then Stockfish at a mixed skill: club-shaped trades */
async function selfPlay(games, out) {
  const W = SYS.all().filter((s) => s.side === 'w').map((s) => s.id), B = SYS.all().filter((s) => s.side === 'b').map((s) => s.id);
  let g = 0;
  for (const w of W) for (const b of B) {
    if (g++ >= games) return;
    const skill = [2, 4, 6, 8, 10][g % 5];
    await ask(['setoption name Skill Level value ' + skill, 'ucinewgame', 'isready'], (l) => /^readyok/.test(l));
    let S = C.parseFEN(C.START_FEN);
    const ms = [], reps = new Map();
    for (let ply = 0; ply < 160; ply++) {
      const k = C.posKey(S);
      reps.set(k, (reps.get(k) || 0) + 1);
      if (C.gameResult(S, reps.get(k))) break;
      const sm = SYS.next(S.turn === 'w' ? w : b, S, ms);
      let m = sm && C.findMove(S, sm.from, sm.to, sm.promo);
      if (!m) {
        const L = await ask(['position fen ' + C.toFEN(S), 'go movetime 40'], done);
        const u = /^bestmove (\S+)/.exec(L[L.length - 1])[1];
        m = C.legalMoves(S).find((x) => uci(x) === u);
      }
      if (!m) break;
      candidate(S, m, 'self-play ' + w + '–' + b + ' skill ' + skill + ' ply ' + (ply + 1), out);
      ms.push(uci(m));
      S = C.makeMove(S, m);
    }
  }
}

(async () => {
  await ask(['uci'], (l) => /^uciok/.test(l));
  const cands = [];
  PGNS.forEach((f) => fromPgn(f, cands));
  await selfPlay(SELFPLAY, cands);
  await ask(['setoption name Skill Level value 20', 'isready'], (l) => /^readyok/.test(l));
  const seen = new Set(), pool = [];
  for (const c of cands) {
    const key = c.fen.split(' ').slice(0, 4).join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    const S = C.parseFEN(c.fen);
    const others = C.legalMoves(S).map(uci).filter((u) => !c.back.includes(u));
    if (!others.length) continue;
    sf.postMessage('ucinewgame');
    const o = score(await ask(['position fen ' + c.fen, 'go depth ' + DEPTH + ' searchmoves ' + others.join(' ')], done));
    const each = {};
    for (const b of c.back) each[b] = score(await ask(['position fen ' + c.fen, 'go depth ' + DEPTH + ' searchmoves ' + b], done));
    const vals = Object.values(each);
    if (o === null || vals.some((v) => v === null)) continue;
    const r = Math.max(...vals);
    if (r - o < MARGIN || Math.abs(r) > EVEN || Math.abs(o) >= 5000) continue;
    const good = c.back.filter((b) => each[b] >= o + GOOD);
    const by = (S.b[C.sqFromName(c.sq)] || '').toLowerCase();
    const simple = /[nbrq]/.test(by) && !C.inCheck(S, S.turn) && Math.abs(r) <= 300 && good.length === c.back.length;
    pool.push({ fen: c.fen, sq: c.sq, lost: c.lost, back: c.back, good, each, o, simple, src: c.src });
  }
  fs.writeFileSync(OUT, JSON.stringify({ made: new Date().toISOString().slice(0, 10), depth: DEPTH, margin: MARGIN, good: GOOD,
    even: EVEN, sources: PGNS.map((f) => path.basename(f)).concat(SELFPLAY ? [SELFPLAY + ' self-play games'] : []), pool }, null, 0) + '\n');
  console.log(pool.length + ' take-backs proved (' + pool.filter((p) => p.simple).length + ' simple) of ' + cands.length + ' candidates → ' + path.relative(ROOT, OUT));
  process.exit(0);
})();
