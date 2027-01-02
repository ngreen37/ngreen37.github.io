// Pure-Node regression test for the shared chess engine (assets/js/pjcc-chess.js).
// No browser needed — the engine is a plain UMD module. Guards move generation
// (perft) AND the repetition/threefold logic that powers The Gauntlet + Battle Room.
//
//   node tests/chess.check.js
//
// Notably covers the 2026-07-05 fix: posKey() must not collapse empty squares
// (a bare S.b.join('') dropped every gap and fired FALSE threefold draws).

const C = require('../assets/js/pjcc-chess.js');

let fails = 0;
function ok(cond, msg) { console.log((cond ? '  ✓ PASS  ' : '  ✗ FAIL  ') + msg); if (!cond) fails++; }
function eq(got, want, msg) { ok(got === want, msg + ' (got ' + got + ', want ' + want + ')'); }

console.log('\n=== pjcc-chess: move generation (perft) ===');
let S = C.parseFEN(C.START_FEN);
eq(C.perft(S, 1), 20, 'startpos perft(1)');
eq(C.perft(S, 2), 400, 'startpos perft(2)');
eq(C.perft(S, 3), 8902, 'startpos perft(3)');
eq(C.perft(S, 4), 197281, 'startpos perft(4)');
const KIWI = C.parseFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
eq(C.perft(KIWI, 1), 48, 'Kiwipete perft(1)');
eq(C.perft(KIWI, 2), 2039, 'Kiwipete perft(2)');
eq(C.perft(KIWI, 3), 97862, 'Kiwipete perft(3)');

console.log('\n=== pjcc-chess: posKey (repetition identity) ===');
// The regression: a rook sliding along an otherwise-empty rank is a DIFFERENT position,
// but the old join('') produced an identical key -> phantom threefold.
const A = C.parseFEN('3k4/8/8/8/R7/8/8/3K4 w - - 0 1');   // Ra4
const B = C.parseFEN('3k4/8/8/8/2R5/8/8/3K4 w - - 0 1');  // Rc4
ok(C.posKey(A) !== C.posKey(B), 'Ra4 and Rc4 have distinct keys (no false collision)');
eq(C.posKey(S).split('|')[0].length, 64, 'board field of the key encodes all 64 squares');
// Turn / castling / ep are part of the identity.
ok(C.posKey(A) !== C.posKey(C.parseFEN('3k4/8/8/8/R7/8/8/3K4 b - - 0 1')), 'side-to-move changes the key');

console.log('\n=== pjcc-chess: genuine threefold still fires ===');
(function () {
  let g = C.parseFEN(C.START_FEN);
  const reps = {};
  const bump = () => { const k = C.posKey(g); return (reps[k] = (reps[k] || 0) + 1); };
  bump(); // initial position counts once
  const mv = (from, to) => { g = C.makeMove(g, C.findMove(g, C.sqFromName(from), C.sqFromName(to))); return bump(); };
  // Ng1-f3 Ng8-f6 Nf3-g1 Nf6-g8  (x2) -> start position occurs a 3rd time.
  const seq = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8'], ['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
  let fired = null, count = 0;
  seq.forEach(([f, t]) => { count = mv(f, t); if (!fired && C.gameResult(g, count) === 'threefold') fired = count; });
  eq(count, 3, 'start position reached exactly 3 times after the shuffle');
  eq(fired, 3, 'gameResult reports "threefold" when the count hits 3');
  // And it should NOT fire early (only 2 occurrences).
  ok(C.gameResult(C.parseFEN(C.START_FEN), 2) === null, 'no draw at only 2 occurrences');
})();

/* ══ A REPETITION THAT STARTS WITH A TWO-SQUARE PAWN MOVE (2026-10-12) ═══════════════
   The rule: two positions differ if a pawn could be taken en passant in one and not the other.
   posKey used to key on the en-passant square after EVERY two-square pawn move, takeable or
   not, so the first time such a position stood was never counted and the draw came one
   repetition late. ⚠ BOTH HALVES: "never key on it" passes the first and fails the second. */
console.log('\n=== pjcc-chess: repetition and the en-passant square ===');
(function () {
  const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  const countAfter = (moves) => {
    let g = C.parseFEN(C.START_FEN);
    const reps = {};
    reps[C.posKey(g)] = 1;
    let n = 0;
    moves.forEach((u) => {
      g = C.makeMove(g, C.findMove(g, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4))));
      const k = C.posKey(g);
      n = reps[k] = (reps[k] || 0) + 1;
    });
    return { n, result: C.gameResult(g, n) };
  };
  // 1.e4 e5: nothing can take on e6, so the position after 1...e5 is the same position each time
  const quiet = countAfter(['e2e4', 'e7e5'].concat(shuffle, shuffle));
  eq(quiet.n, 3, 'after 1.e4 e5 and two knight shuffles the position has stood three times');
  eq(quiet.result, 'threefold', '…and that is a draw, on the third time and not the fourth');
  // 1.e4 a6 2.e5 d5: exd6 IS on offer the first time, so that first time is a different position
  const live = countAfter(['e2e4', 'a7a6', 'e4e5', 'd7d5'].concat(shuffle, shuffle));
  eq(live.n, 2, 'but where a pawn really could have been taken, the first time does not count');
  ok(live.result === null, '…so that one is not a draw yet');
  ok(countAfter(['e2e4', 'a7a6', 'e4e5', 'd7d5'].concat(shuffle, shuffle, shuffle)).result === 'threefold',
     '…until it has stood three times without the capture');
})();

console.log('\n=== pjcc-chess: terminal states ===');
eq(C.gameResult(C.parseFEN('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'), 1), 'checkmate', "fool's mate = checkmate");
eq(C.gameResult(C.parseFEN('k7/8/1Q6/8/8/8/8/7K b - - 0 1'), 1), 'stalemate', 'K+Q vs K trap = stalemate');
eq(C.gameResult(C.parseFEN('8/8/4k3/8/8/2K5/8/8 w - - 0 1'), 1), 'material', 'K vs K = insufficient material');
eq(C.gameResult(C.parseFEN('8/8/4k3/8/8/2K1B3/8/8 w - - 0 1'), 1), 'material', 'K+B vs K = insufficient material');
ok(C.gameResult(C.parseFEN(C.START_FEN), 1) === null, 'startpos is not terminal');

/* ══ attackersOf AGREES WITH isAttacked, EVERYWHERE ═════════════════════════
   `attackersOf` was added 2026-08-25 so Campaign's checkmate can draw the LINES that trap
   the king. It walks the same four tables as `isAttacked` but cannot early-return, so the
   two are deliberately separate functions — which makes them two implementations of one
   rule, and therefore free to drift.
   ⭐ THIS IS THE ONLY THING KEEPING THEM ONE RULE: play a real game and, after every move,
   ask BOTH about all 64 squares for both colors. One disagreement anywhere fails.
   ⚠ IT ALSO ASSERTS THE HARNESS DID WORK. A walk that stalemates on move three would
   compare almost nothing and report a confident pass. [[green-must-name-what-ran]] */
console.log('\n=== pjcc-chess: attackersOf vs isAttacked ===');
(function () {
  let compared = 0, foundSome = 0, bad = null;
  let g = C.parseFEN(C.START_FEN);
  for (let ply = 0; ply < 120 && !bad; ply++) {
    for (let sq = 0; sq < 64 && !bad; sq++) {
      for (const by of ['w', 'b']) {
        const any = C.isAttacked(g.b, sq, by);
        const who = C.attackersOf(g.b, sq, by);
        compared++;
        if (who.length > 0) foundSome++;
        if (any !== (who.length > 0)) {
          bad = 'ply ' + ply + ' sq ' + sq + ' by ' + by +
                ' \u2014 isAttacked=' + any + ' attackersOf=[' + who.join(',') + ']';
          break;
        }
        for (const a of who) {
          if (!g.b[a] || C.colorOf(g.b[a]) !== by) {
            bad = 'ply ' + ply + ': attackersOf named ' + a + ', not a ' + by + ' piece';
            break;
          }
        }
      }
    }
    const mv = C.legalMoves(g);
    if (!mv.length) break;
    g = C.makeMove(g, mv[(ply * 7 + 3) % mv.length]);
  }
  ok(!bad, 'attackersOf and isAttacked agree on every square of a full game' + (bad ? ' \u2014 ' + bad : ''));
  ok(compared > 10000, 'the comparison actually ran (' + compared + ' square/color pairs)');
  ok(foundSome > 500, 'and it found real attackers, not just empty answers (' + foundSome + ')');
})();

/* ⭐ A REPLAY HANDED THE LAST ONE WALKS ONLY THE NEW MOVES, AND ENDS WHERE A WHOLE ONE DOES (his 01-01, "look at the
   lag. it should be a perfectly smooth experience"): the Park Tables replayed the game six times a move, each from
   move one. Every ply of long random games, a repetition across the seam, a takeback, a line that parted, another
   start and a bad move. */
(() => {
  console.log('\n-- replayGame(moves, start, prev)');
  const fs = require('fs'), path = require('path');
  let sanCalls = 0;
  const CC = Object.assign({}, C, { toSAN: function () { sanCalls++; return C.toSAN.apply(C, arguments); } });
  const MW = { PJCCChess: CC };
  new Function('window', fs.readFileSync(path.join(__dirname, '../assets/js/pjcc-match.js'), 'utf8'))(MW);
  const R = MW.PJCCMatch.replayGame;
  const uci = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '');
  const same = (a, b) => a.valid === b.valid && a.sans.join(' ') === b.sans.join(' ') && C.toFEN(a.S) === C.toFEN(b.S) && (a.result || null) === (b.result || null);
  let seed = 11, apart = null, plies = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let gi = 0; gi < 30 && !apart; gi++) {
    let S = C.parseFEN(C.START_FEN), line = [], prev = null;
    for (let p = 0; p < 140; p++) {
      const lm = C.legalMoves(S);
      if (!lm.length) break;
      line.push(uci(lm[Math.floor(rnd() * lm.length)]));
      S = C.makeMove(S, C.findMove(S, C.sqFromName(line[p].slice(0, 2)), C.sqFromName(line[p].slice(2, 4)), line[p][4] || null));
      const mv = line.join(' '), inc = R(mv, undefined, prev), whole = R(mv);
      plies++;
      if (!same(inc, whole)) { apart = 'game ' + gi + ' ply ' + (p + 1); break; }
      prev = inc;
      if (whole.result) break;
    }
  }
  ok(!apart && plies > 1500, 'every ply of 30 random games comes out the same, walked on from the last or from move one  [' + plies + ' plies]' + (apart ? ' \u2014 apart at ' + apart : ''));
  const shuffle = 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'.split(' ');
  let pr = null, rep = null;
  shuffle.forEach((u, i) => { pr = R(shuffle.slice(0, i + 1).join(' '), undefined, pr); rep = pr; });
  ok(rep.result === 'threefold' && R(shuffle.join(' ')).result === 'threefold', '\u2026a repetition counted across the seams is the same threefold');
  const long = R(shuffle.slice(0, 4).join(' ') + ' e2e4 e7e5 d2d4 e5d4 d1d4 b8c6');
  const back = R('g1f3 g8f6 f3g1', undefined, long), apartLine = R('d2d4 d7d5 c2c4', undefined, R('e2e4 e7e5'));
  ok(same(back, R('g1f3 g8f6 f3g1')) && same(apartLine, R('d2d4 d7d5 c2c4')), '\u2026a takeback and a line that parted from the last are walked whole');
  const STUDY = '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1';
  ok(same(R('e1d2 e5d5', undefined, R('e1d2', STUDY)), R('e1d2 e5d5')) && !R('e2e4 e7e9', undefined, R('e2e4')).valid, '\u2026one from another start is not used, and a bad move after it is still bad');
  const hundred = R(line100());
  sanCalls = 0;
  const one = R(hundred.line.concat([uci(C.legalMoves(hundred.S)[0])]).join(' '), undefined, hundred);
  ok(one.valid && sanCalls === 1, '\u2026and a move after a 100-ply game walks that one move, not 101  [' + sanCalls + ' walked]');
  function line100() {
    let S = C.parseFEN(C.START_FEN); const out = [];
    for (let p = 0; p < 100; p++) { const lm = C.legalMoves(S); if (!lm.length) break; const m = lm[(p * 7 + 3) % lm.length]; out.push(uci(m)); S = C.makeMove(S, m); }
    return out.join(' ');
  }
})();

console.log(fails === 0 ? '\nRESULT: PASS (all engine checks)\n' : '\nRESULT: FAIL (' + fails + ' checks)\n');
process.exit(fails === 0 ? 0 : 1);
