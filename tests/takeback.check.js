/* =============================================================================
 * A TRADE IS FINISHED — `npm run test:takeback`
 * -----------------------------------------------------------------------------
 * ⛔ his 12-10: "It's important that bots automatically know, if they are above like 800, to exchange minor and
 * major pieces almost all of the time."
 * Measured first, on 270 take-backs full-strength Stockfish proves (tests/fixtures/takeback-pool.json, made by
 * tests/gen-takeback-pool.js): every rung from 800 to 1250 took back 78–91% of the plain trades, and 1400 (Stockfish
 * at skill 3) 88%. Four leaks, each closed here and each held below:
 *   1. the search added its noise to a refuted move's BOUND, not its score, and the deeper rungs stopped taking back;
 *   2. the search stopped on its own capture (Bxf4 Bxf4 Rxe8+ read a rook up: …Kxe8 was past the horizon);
 *   3. mid-trade the board reads a piece down, so tilt dropped a ply and the dice flipped a plain take-back;
 *   4. Stockfish's skill dice skipped one take-back in eight while its own top line had 99 in 100.
 * (The opening systems' leak, a setup played a piece down, is tests/systems.check.js §5.)
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const AI = require(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'));
const AI_SRC = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'), 'utf8');
const ENG_SRC = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-gauntlet-engine.js'), 'utf8');
const POOL = require(path.join(ROOT, 'tests/fixtures/takeback-pool.json')).pool;
const SIMPLE = POOL.filter((p) => p.simple);
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

let pass = 0, fail = 0;
const results = [];
function check(name, cond, detail) {
  if (cond) { pass++; results.push('  ✓ ' + name + (detail ? '   ' + detail : '')); }
  else { fail++; results.push('  ✗ ' + name + (detail ? '   ' + detail : '')); }
}
const section = (t) => results.push('\n=== ' + t + ' ===');
const uci = (m) => (m ? C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '') : '');
const move = (S, u) => C.findMove(S, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), u[4] || null);
const dice = (a) => function () {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/* a position off the pool, as a replayed game hands it over: the referee's `took` on the square just captured on */
const owed = (p) => { const S = C.parseFEN(p.fen); S.took = C.sqFromName(p.sq); return S; };

function bridge(extra) {
  const box = Object.assign({ PJCCChess: C, PJCCChessAI: AI, setTimeout, clearTimeout, Promise, Math, Date }, extra || {});
  box.self = box;
  vm.createContext(box);
  vm.runInContext(ENG_SRC, box);
  return box.PJCCGauntletEngine;
}
const E = bridge();

(async () => {
  /* ── 1 · THE REFEREE SAYS WHERE A TRADE IS OWED ─────────────────────────────────── */
  section('1 · the referee records the square the last move captured on');
  const S0 = C.parseFEN(C.START_FEN);
  const e4 = C.makeMove(S0, move(S0, 'e2e4')), d5 = C.makeMove(e4, move(e4, 'd7d5')), xd5 = C.makeMove(d5, move(d5, 'e4d5'));
  check('a capture leaves its square: 1.e4 d5 2.exd5 → d5', xd5.took === C.sqFromName('d5'), 'took ' + xd5.took);
  check('…a quiet move leaves none, and a FEN never had a last move', e4.took === -1 && S0.took === undefined,
        'e4 → ' + e4.took + ' · start → ' + S0.took);
  const EP = C.parseFEN('4k3/8/8/2pP4/8/8/8/4K3 w - c6 0 2'), epx = C.makeMove(EP, move(EP, 'd5c6'));
  check('…and en passant is a capture on the square it lands on', epx.took === C.sqFromName('c6'), 'took ' + epx.took);

  /* ── 2 · THE DICE ARE THROWN ON A SCORE, NEVER ON A BOUND ───────────────────────── */
  section('2 · with the same dice, the cut search plays what an uncut one plays');
  /* the uncut reference is the real file with the root window opened to (-INF, INF): exact scores, the same dice in
     the same order. Noise on a fail-low bound (the 12-10 bug) is exactly what makes the two disagree. */
  const CUT = '-(alpha - n)';
  const anchored = AI_SRC.split(CUT).length === 2;
  check('the root searches each move in a window moved by its own dice', anchored,
        anchored ? CUT : 'the window expression is gone: the bound may be taking the noise again');
  if (anchored) {
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', AI_SRC.replace(CUT, 'INF'))(mod, mod.exports, () => C);
    const REF = mod.exports, real = Math.random, differ = [];
    const P = { depth: 3, noise: 120, mat: 1, pst: 1, aggr: 2, tilt: 0, trades: true, timeMs: 60000 };
    const few = POOL.slice(0, 90);
    few.forEach((p, i) => {
      const S = C.parseFEN(p.fen);   // no `took`: the dice are live on every move
      Math.random = dice(1210 + i); const a = uci(AI.bestMove(S, P));
      Math.random = dice(1210 + i); const b = uci(REF.bestMove(S, P));
      if (a !== b) differ.push('#' + i + ' ' + a + '≠' + b);
    });
    Math.random = real;
    check('…on ' + few.length + ' proved positions, every move the same', differ.length === 0,
          differ.slice(0, 6).join(', ') || few.length + ' of ' + few.length + ' identical');
  }

  /* ── 3 · FROM 800, AND ONLY FROM 800 ────────────────────────────────────────────── */
  section('3 · the rule starts where he put it');
  const rows = [350, 400, 500, 650, 750, 800, 950, 1000, 1100, 1150, 1200, 1250];
  const wrong = rows.filter((e) => !!E.personaForElo(e).trades !== (e >= 800));
  check('every rung from 800 finishes a trade; under it a beginner may still walk away', wrong.length === 0,
        wrong.length ? 'wrong: ' + wrong.join(', ') : 'on: 800–1250 · off: 350–750');

  /* ── 4 · THE NEGAMAX RUNGS TAKE BACK ─────────────────────────────────────────────── */
  section('4 · the negamax rungs take back the plain trades');
  /* the first and the last trading rung, both depth 3 since the 12-10 retune. Mid-trade there is no noise and no tilt, so this is deterministic. */
  for (const elo of [800, 1250]) {
    const P = Object.assign(E.personaForElo(elo), { timeMs: 60000 });
    let good = 0;
    const missed = [];
    SIMPLE.forEach((p, i) => { const u = uci(AI.bestMove(owed(p), P)); if (p.good.includes(u)) good++; else missed.push('#' + i + ' ' + u); });
    const rate = good / SIMPLE.length;
    check(elo + ' takes back at least 97 in 100', rate >= 0.97,
          (100 * rate).toFixed(1) + '% of ' + SIMPLE.length + (missed.length ? ' · missed ' + missed.slice(0, 4).join(', ') : ''));
  }
  {
    /* the dice are off mid-trade and on everywhere else: the weakness stays in every other move */
    const P = Object.assign(E.personaForElo(800), { timeMs: 60000 });
    const p = SIMPLE[0], seen = new Set(), seenLive = new Set(), real = Math.random;
    for (let k = 0; k < 6; k++) {
      Math.random = dice(77 + k); seen.add(uci(AI.bestMove(owed(p), P)));
      Math.random = dice(77 + k); seenLive.add(uci(AI.bestMove(C.parseFEN(AFTER_E4), P)));
    }
    Math.random = real;
    check('…mid-trade the move does not depend on the dice; a quiet position still does', seen.size === 1 && seenLive.size > 1,
          'owed: ' + [...seen].join('/') + ' · quiet: ' + seenLive.size + ' different moves in 6');
  }

  /* ── 5 · THE STOCKFISH RUNGS: THE TOP LINE BEATS THE DICE ───────────────────────── */
  section('5 · the engine bridge: mid-trade, the engine\'s own top line beats its skill dice');
  const p = SIMPLE.find((x) => x.good.length === 1);
  const Sowed = owed(p), TB = p.good[0];
  const [OTHER, OTHER2] = C.legalMoves(Sowed).map(uci).filter((u) => !p.back.includes(u));
  /* a scripted engine: its top line says `top`, its dice say `best` */
  function scripted(top, best, asked) {
    return function FakeWorker() {
      const w = this;
      w.postMessage = (c) => {
        asked.push(c);
        const say = (l) => setTimeout(() => w.onmessage && w.onmessage({ data: l }), 0);
        if (c === 'uci') say('uciok');
        else if (c === 'isready') say('readyok');
        else if (/^go /.test(c)) { say('info depth 9 seldepth 12 multipv 1 score cp 12 nodes 900 pv ' + top + ' a7a6'); say('bestmove ' + best); }
      };
      w.terminate = () => {};
    };
  }
  async function ask(S, opts, top, best) {
    const asked = [];
    const B = bridge({ Worker: scripted(top, best, asked), WebAssembly: {} });
    const mv = await B.move(S, opts);
    return { u: uci(mv), searched: asked.some((c) => /^go /.test(c)) };
  }
  const a = await ask(Sowed, { skill: 3, movetime: 50 }, TB, OTHER);
  check('a take-back owed at 1400: the top line is played, not the dice', a.u === TB, 'played ' + a.u + ', top ' + TB + ', dice ' + OTHER);
  const b = await ask(C.parseFEN(p.fen), { skill: 3, movetime: 50 }, TB, OTHER);
  check('…no trade half done (a position off a FEN): the dice stand', b.u === OTHER, 'played ' + b.u);
  const c = await ask(Sowed, { skill: 3, movetime: 50 }, OTHER2, OTHER);
  check('…the top line not a take-back: nothing is forced', c.u === OTHER, 'played ' + c.u);
  const d = await ask(Sowed, { skill: 0, blunder: 0, movetime: 50, elo: 750 }, TB, OTHER);
  check('…a room under 800 that says its rating: the dice stand', d.u === OTHER, 'played ' + d.u);
  const e = await ask(Sowed, { skill: 0, blunder: 1, movetime: 50, elo: 1000 }, TB, OTHER);
  check('mid-trade at 1000 the blunder roll is not thrown: it searched and took back', e.searched && e.u === TB,
        (e.searched ? 'searched' : 'rolled') + ', played ' + e.u);
  const f = await ask(C.parseFEN(p.fen), { skill: 0, blunder: 1, movetime: 50, elo: 1000 }, TB, OTHER);
  check('…and anywhere else it still is', !f.searched, f.searched ? 'it searched' : 'a random move, no search');

  console.log('\n=== A TRADE IS FINISHED — bots from 800 take back ===');
  console.log(results.join('\n'));
  console.log('\nRESULT: ' + (fail ? 'FAIL (' + fail + ')' : 'PASS (' + pass + ' checks)'));
  process.exit(fail ? 1 : 0);
})();
