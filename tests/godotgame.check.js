#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════════════════
   godotgame.check.js  —  npm run test:godotgame  (also runs inside `npm test`)

   Guards `gen-godot-game.js`, the PGN → Godot converter.

   ⚑ WHY A GATE FOR A TOOL NOBODY VISITS. The converter is a THIN SHELL over
   `pjcc-chess.js` — it calls legalMoves, toSAN, makeMove, inCheck, isCheckmate, parseFEN,
   nameFromSq, colorOf and toFEN, and does no chess of its own. That is exactly why it is
   worth checking: rename any one of those exports and the tool dies, silently, until the
   next time it is reached for — which by design is the evening a big game finishes and
   there are about six hours of anybody caring. A gate here costs 80ms and buys the tool
   being there when it is wanted.

   The three cases below are the three the renderer cannot survive getting wrong, and none
   of them is caught by "does the position come out right" — the position is right in all
   three. Only the PICTURE is wrong:

     · CASTLING   two pieces move on one move. Miss the rook and it stands in the corner.
     · EN PASSANT the pawn that dies is NOT on the square the capturer lands on. Assume it
                  is and a ghost pawn sits there for the rest of the game.
     · PROMOTION  the piece that arrives is not the piece that left.
   ══════════════════════════════════════════════════════════════════════════════════════ */
'use strict';

const { convert } = require('./gen-godot-game.js');

let pass = 0, fail = 0;
function ok(cond, what) {
  if (cond) { pass++; return; }
  fail++;
  console.log('  ✗ ' + what);
}
function eq(got, want, what) {
  ok(got === want, what + '   expected ' + JSON.stringify(want) + ', got ' + JSON.stringify(got));
}

console.log('=== PGN → GODOT — the three the picture cannot survive ===');

// ── a whole real game, ending in mate ────────────────────────────────────────────────
const OPERA = [
  '[Event "Paris Opera"] [White "Paul Morphy"] [Black "Duke and Count"] [Result "1-0"]',
  '1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7',
  '8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7',
  '14.Rd1 Qe6 15.Bxd7+ Nxd7 16.Qb8+ Nxb8 17.Rd8# 1-0'
].join('\n');

const g = convert(OPERA);
eq(g.moves.length, 33, 'the Opera Game is 33 plies');
eq(g.white, 'Paul Morphy', 'the White tag survives');
eq(g.start_pieces.length, 32, 'the opening position ships as 32 squares, not a FEN to parse');
ok(g.moves[32].mate === true, 'the last move is flagged as mate');
eq(g.moves[32].san, 'Rd8#', 'and it is Rd8#');
ok(g.moves[20].check === true, '11.Bxb5+ is flagged as check');

// ── CASTLING: the rook has to come along ─────────────────────────────────────────────
const castle = g.moves[22];                                   // 12.O-O-O
eq(castle.san, 'O-O-O', 'ply 23 is the long castle');
eq(castle.from + castle.to, 'e1c1', 'the king goes e1 → c1');
ok(castle.rook !== null, 'the castle carries a rook run');
eq(castle.rook.from + castle.rook.to, 'a1d1', 'and the rook goes a1 → d1');

// ── EN PASSANT: the victim is not on the destination square ──────────────────────────
const ep = convert('[White "a"] [Black "b"]\n1. e4 Nf6 2. e5 d5 3. exd6 e5 4. dxc7 Qd7 5. cxb8=Q Rxb8 *');
const took = ep.moves[4];                                     // 3.exd6, en passant
eq(took.san, 'exd6', 'ply 5 is the en passant');
eq(took.to, 'd6', 'the capturer lands on d6');
ok(took.capture !== null, 'and it is a capture');
eq(took.capture.sq, 'd5', '⚠ THE PAWN THAT DIES IS ON d5, NOT d6 — the whole reason capture.sq exists');
eq(took.capture.piece, 'p', 'and the thing that died is a black pawn');

// ── PROMOTION: the piece that arrives is not the piece that left ─────────────────────
const promo = ep.moves[8];                                    // 5.cxb8=Q
eq(promo.san, 'cxb8=Q', 'ply 9 is the promotion');
eq(promo.piece, 'P', 'a pawn left c7');
eq(promo.promo, 'Q', 'a queen arrives on b8');
eq(promo.capture.piece, 'n', 'taking the knight on the way');

// ── a bad token fails LOUDLY rather than drawing a wrong board ───────────────────────
let threw = '';
try { convert('[White "a"]\n1. e4 e5 2. Qxf7# *'); }
catch (e) { threw = e.message; }
ok(threw.indexOf('ply 3') >= 0, 'an illegal move names the ply it died on');
ok(threw.indexOf('Qxf7') >= 0, 'and names the token');

// ── commentary is stripped, moves are not ────────────────────────────────────────────
const messy = convert('[White "a"]\n1. e4 {a fine move} e5 $1 2. Nf3! (2. f4 exf4) 2... Nc6?! *');
eq(messy.moves.length, 4, 'comments, NAGs, the whole variation and !? are stripped; four real plies remain');
eq(messy.moves[3].san, 'Nc6', 'and the annotation comes off the move');

/* ══ THE WORLD CHAMPIONSHIP BROADCAST (2026-09-21) ═════════════════════════════════════
   His ten Tournament Board picks, against the real 2024 match (tests/fixtures/wc2024.pgn, the
   Lichess broadcast export: clocks and evals on every move). Offline, so it runs in npm test. */
const fs = require('fs');
const path = require('path');
const G = require('./gen-godot-game.js');
const W = require('./gen-broadcast.js');
const WC = W.splitGames(fs.readFileSync(path.join(__dirname, 'fixtures', 'wc2024.pgn'), 'utf8'));
const g1 = G.convert(WC[0]);
eq(WC.length, 14, 'the 2024 fixture holds all fourteen games');
eq(g1.moves[0].clock, 7196, '[%clk 1:59:56] after 1.e4 survives the converter as 7196 seconds');
const qe2 = g1.moves.find((m) => m.move === 17 && m.side === 'w');
ok(qe2 && qe2.spent > 33 * 60 && qe2.spent < 35 * 60, '…and 17.Qe2 took Gukesh 34 minutes — a true fact for the desk');
eq(g1.moves[0].eval, 18, '[%eval 0.18] survives as 18 centipawns for White');
eq(g1.graded_by, 'broadcast evals', 'a game with every eval is graded off the broadcast');
eq(g1.marks, true, '…and may carry marks');
eq([G.shortName('Ding, Liren'), G.shortName('Gukesh D'), G.shortName('Javokhir Sindarov'), G.shortName('Sindarov, Javokhir')].join(' '),
  'Ding Gukesh Sindarov Sindarov', 'short names for a caption');

/* ⭐⭐ THE GRADES ARE THE SITE'S OWN, AND THEY AGREE WITH LICHESS. Lichess writes its verdict into
   the PGN ("Inaccuracy. Rfe1 was best."); on every fully-evaluated game ours must match it —
   "Checkmate is now unavoidable" is Lichess's word for a blunder. */
const verdict = (note) => {
  if (/Checkmate is now unavoidable|Lost forced checkmate/.test(note)) return 'blunder';
  const m = /(Inaccuracy|Mistake|Blunder)\./.exec(note || '');
  return m ? m[1].toLowerCase() : null;
};
let agree = 0, flagged = 0;
const off = [];
WC.forEach((pgn, gi) => {
  const g = G.convert(pgn);
  if (g.graded_by !== 'broadcast evals') return;
  const p = G.readPGN(pgn);
  g.moves.forEach((m, i) => {
    const theirs = verdict(p.notes[i]);
    const ours = ['inaccuracy', 'mistake', 'blunder'].indexOf(m.cls) >= 0 ? m.cls : null;
    if (!theirs && !ours) return;
    flagged++;
    if (theirs === ours) agree++; else off.push('g' + (gi + 1) + ' ' + m.move + '.' + m.san + ' ' + theirs + '/' + ours);
  });
});
ok(flagged >= 25 && agree / flagged >= 0.95,
  'our grade matches Lichess on ' + agree + ' of ' + flagged + ' flagged moves   (' + off.join(', ') + ')');
const src = fs.readFileSync(path.join(__dirname, 'gen-godot-game.js'), 'utf8');
ok(/review\(\)\.grade\(/.test(src) && /function grade\(fens, moves, evals, bests\)/.test(
  fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'pjcc-game-review.js'), 'utf8')),
  'the grading IS the review\'s grade(), not a copy of it');
ok(/game\.marks = by === 'broadcast evals'/.test(src),
  '⚠⚠ a game graded only by our engine carries NO marks — measured: SF10 misgraded 2024 Game 1 at 3s a move');

/* the score comes off the games themselves */
const b3 = W.scoreBefore(WC, 3);
eq(b3['Gukesh D'] + '-' + b3['Ding, Liren'], '0.5-1.5', 'the score before Game 3 is summed from Games 1 and 2');
eq(W.tag(W.pick(WC, null), 'Round'), '14', 'with no game named, the latest finished one');
/* ⚠ 2026'S BROADCAST TAGS ITS ROUNDS "1.1", "2.1" (round.board): the same games, as that feed writes them */
{
  const WC26 = WC.map((g) => g.replace(/\[Round "(\d+)"\]/, '[Round "$1.1"]'));
  const b26 = W.scoreBefore(WC26, 3);
  eq([W.gameNo(WC26[0]), W.tag(W.pick(WC26, 7), 'Round'), W.tag(W.pick(WC26, null), 'Round'), b26['Gukesh D'] + '-' + b26['Ding, Liren']].join(' '),
    '1 7.1 14.1 0.5-1.5', '⚠ a round tagged "7.1" is Game 7: --game 7 finds it, the latest is 14, the score before Game 3 is the same');
  /* ⚠ …AND WRITES ITS TIME CONTROL FOR PEOPLE. 2024 Game 1 runs past move 40, so the bonus and the increment are both in it. */
  const a = G.convert(WC[0].replace(/\[TimeControl "[^"]*"\]/, '[TimeControl "120\'/40m + 30\'/end, 30/move from move 41"]'));
  const b = G.convert(WC[0]);
  eq(a.time_control + ' ' + a.moves.map((m) => m.spent).join(','), b.time_control + ' ' + b.moves.map((m) => m.spent).join(','),
    '⚠ 2026\'s "120\'/40m + 30\'/end, 30/move from move 41" is 2024\'s 40/7200:1800+30: clocks open at two hours, every move\'s time the same');
}
const bsrc = fs.readFileSync(path.join(__dirname, 'gen-broadcast.js'), 'utf8');
ok(/title: match\.title \|\| 'The World Championship'/.test(bsrc) && !/title:[^\n]*game\.event/.test(bsrc),
  '⚠ the card never prints the PGN\'s Event, which carries the sponsor\'s name');
/* ⭐ his 11-26: "the eval bar jumps way too much … This game was dead even the whole time" */
{
  const gsrc = fs.readFileSync(path.join(__dirname, 'gen-godot-game.js'), 'utf8').replace(/\r\n/g, '\n');
  const zz = G.smoothLocal([20, 100, 20, 100, 20, 100]), bl = G.smoothLocal([20, 25, 30, -400, -410, -420]);
  ok(zz.slice(1).every((v) => v === 60) && bl[3] < -150 && bl[4] <= -400 && G.smoothLocal([20, 300, 1500])[2] === 1500
     && /if \(!patch\) return applyGrade\(game, smoothLocal\(evW, L\.fens\), bests, 'stockfish '/.test(gsrc)
     && /return applyGrade\(game, evW, null, 'broadcast evals'\);/.test(gsrc)
     && /if \(\/\\b\(lower\|upper\)bound\\b\/\.test\(lines\[i\]\)\) continue;/.test(gsrc),
    '⭐ a local search\'s move-by-move zigzag is averaged out of the eval bar (Game 3: 287 win% points of travel to Lichess\'s 43); '
    + 'a blunder still lands, a mate stays a mate, a search\'s provisional bound is never read as its score, and Lichess\'s evals are never touched');
}

/* ⭐ HIS OWN LINES (desk.txt beside the voice file, his 11-25): each lands on the move it names, or nothing renders */
{
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'desk-'));
  const w9 = g1.moves.find((m) => m.move === 9 && m.side === 'w'), b9 = g1.moves.find((m) => m.move === 9 && m.side === 'b');
  const write = (s) => fs.writeFileSync(path.join(dir, 'desk.txt'), s);
  const tryDesk = () => { try { return W.deskIn(dir, g1, () => {}); } catch (e) { return { error: e.message }; } };
  eq(JSON.stringify(tryDesk()), '{}', 'no desk.txt, no lines of his');
  write('# a note\nnew: Garrett: New on our board.\n9. ' + w9.san + ': A question?\n9...' + b9.san + ': jacob: An answer.\n');
  eq(JSON.stringify(tryDesk()), JSON.stringify({ lines: [{ ply: 17, text: 'A question?' },
    { ply: 18, who: 'Jacob', text: 'An answer.' }], new: { text: 'New on our board.', who: 'Garrett' } }),
    '⭐ his lines land on the moves they name ("9." is ply 17, "9..." ply 18); "new:" is what changed on our board; '
    + 'a commentator\'s name after the colon says who speaks (his 11-26)');
  write('9. ' + w9.san + ': Dominic: From down here.\n9...' + b9.san + ': dominic: Again.\n');
  eq(JSON.stringify(tryDesk().lines), JSON.stringify([{ ply: 17, who: 'Dominic', text: 'From down here.' },
    { ply: 18, who: 'Dominic', text: 'Again.' }]), '⭐ "Dominic:" says Dominic speaks, down on the field (his 11-28)');
  write('9. ' + g1.moves[0].san + ': on a move the game did not play\n');
  ok(/would land wrong/.test(tryDesk().error || ''), '⚠⚠ a line naming a move the game did not play stops the render: one ply off, it questions the wrong player');
  write('9. ' + w9.san + ': [BREAKING] a box from before the commentators\n');
  ok(/the \[BOX\]es are gone/.test(tryDesk().error || ''), '…and so does a leftover [BOX]: the boxes went with the ticker, and on screen it would be words');
  /* ⭐ his own lights (11-26: "highlight the stuck rook at move 19, and then unhighlight it after move 21. c3") */
  write('light A2 from 9. ' + w9.san + ' to 9... ' + b9.san + '\n');
  eq(JSON.stringify(tryDesk().lights), JSON.stringify([{ sq: 'a2', from: 17, to: 18 }]),
    '⭐ "light a2 from 9. … to 9... …" lights a square from one of the game\'s moves to another');
  write('light a2 from 9... ' + b9.san + ' to 9. ' + w9.san + '\n');
  ok(/would land wrong/.test(tryDesk().error || ''), '…a light that would end before it starts stops the render');
  write('light a2 from 9. ' + g1.moves[0].san + ' to 9... ' + b9.san + '\n');
  ok(/would land wrong/.test(tryDesk().error || ''), '…and so does one naming a move the game did not play');
  /* ⭐ his 11-26 after Game 3: a closing commentary, the board shaking on his cue, slow motion on his cue */
  write('shake from 9. ' + w9.san + ' to 9... ' + b9.san + '\nslow 9... ' + b9.san + '\nend: Garrett: That is a wrap.\nend: See you next game.\n');
  const cues = tryDesk();
  eq(JSON.stringify([cues.shakes, cues.slows, cues.end]), JSON.stringify([[{ from: 17, to: 18 }], [{ from: 18, to: 18 }],
    [{ who: 'Garrett', text: 'That is a wrap.' }, { text: 'See you next game.' }]]),
    '⭐ "shake …" and "slow …" take a stretch or one move; "end:" lines close the video in order, a commentator named or not');
  write('shake around move 9\n');
  ok(/would land wrong/.test(tryDesk().error || ''), '…and a cue without its moves stops the render');
  /* ⭐ his 11-30: "rapid fire the next group of moves", and the pieces in 2D */
  write('fast from 9. ' + w9.san + ' to 9... ' + b9.san + '\nflat 9... ' + b9.san + '\n');
  const quick = tryDesk();
  eq(JSON.stringify([quick.fasts, quick.flat]), JSON.stringify([[{ from: 17, to: 18 }], 18]),
    '⭐ "fast from … to …" is a stretch in rapid fire, and "flat …" the move the pieces go 2D on');
  write('fast from 9. ' + g1.moves[0].san + ' to 9... ' + b9.san + '\n');
  const badFast = tryDesk().error || '';
  write('flat 9. ' + g1.moves[0].san + '\n');
  ok(/would land wrong/.test(badFast) && /would land wrong/.test(tryDesk().error || ''), '…and either naming a move the game did not play stops the render');
  /* ⭐ the tilted cut's moments (his 11-30 #3 #5 #6): his where he names them, the code's where he does not */
  write('open 9. ' + w9.san + ': Nine minutes left. | This is the move.\nfind 9... ' + b9.san + '\nwhy 9... ' + b9.san + ': 10. Qe2 Nf6\n');
  const moms = tryDesk();
  eq(JSON.stringify([moms.open, moms.openLines, moms.find, moms.why, moms.whyMoves]),
    JSON.stringify([17, ['Nine minutes left.', 'This is the move.'], 18, 18, ['Qe2', 'Nf6']]),
    '⭐ "open", "find" and "why" name their moves, his own words and his own line with them');
  write('open none\nfind none\nwhy none\n');
  const none = tryDesk();
  eq(JSON.stringify([none.open, none.find, none.why]), '[0,0,0]', '…and "none" leaves one out, which is not the same as saying nothing');
  write('find 9. ' + g1.moves[0].san + '\n');
  const badFind = tryDesk().error || '';
  write('find 9. ' + w9.san + ': Qe2, Nf6 c4\n');
  ok(/would land wrong/.test(badFind) && JSON.stringify([tryDesk().find, tryDesk().findMoves]) === '[17,["Qe2","Nf6","c4"]]',
    '…one naming a move the game did not play stops the render, and "find" takes his own three to choose from');
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ⭐ his 11-29: "only the vertical short" */
{
  const wsrc = fs.readFileSync(path.join(__dirname, 'gen-broadcast.js'), 'utf8').replace(/\r\n/g, '\n');
  const refuses = (v) => { try { W.args(v); return false; } catch (e) { return /--layouts takes square, vertical, wide/.test(e.message); } };
  ok(W.args(['--render']).layouts === null && W.args(['--render', '--layouts', 'vertical']).layouts.join() === 'vertical'
     && W.args(['--layouts', 'wide, vertical']).layouts.join() === 'wide,vertical'
     && /for \(const layout of o\.moment \? \[\] : o\.layouts \|\| LAYOUTS\) \{/.test(wsrc) && W.LAYOUTS.join() === 'square,vertical,wide' && W.args(['--moment']).moment === true,
    '⭐ --layouts renders only the cuts it names; without it, all three; --moment none of them, only the Find the Move (his 12-09)');
  ok(refuses(['--layouts', 'verticle']) && refuses(['--layouts', 'vertical,']) && refuses(['--layouts']),
    '⚠ …and a name that is no cut, or none at all, stops the render: the board would draw it square under the wrong name');
  ok(/WCS\.youtube\(game, data, dir, \(times\.wide_frames \|\| times\.vertical_frames \|\| times\.square_frames \|\| 0\) \/ FPS\);/.test(wsrc),
    '⚠ …the title\'s seconds come from a cut that was rendered, never "in 0 seconds"');
}

/* ⭐ WHICH MOVES, AND WHAT IS CLAIMED OF THEM (wc-moments.js), with the engine stood in for. ⛑ Game 5's video said a pawn
   could not be stopped with a legal move that stopped it. */
const MOMENTS = (async () => {
  const M = require('./wc-moments.js'), C = require('../assets/js/pjcc-chess.js');
  const S = (fen) => C.parseFEN(fen), san = (P, s) => M.bySan(P, s);
  // a move as the board draws one
  const ep = S('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2'), d = M.drawn(ep, san(ep, 'exd6'));
  const ca = S('4k3/8/8/8/8/8/8/4K2R w K - 0 1'), c = M.drawn(ca, san(ca, 'O-O'));
  const pr = S('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1'), p = M.drawn(pr, san(pr, 'axb8=Q'));
  eq(JSON.stringify([d.capture, d.to, c.rook, c.capture, p.promo, p.capture]), JSON.stringify([{ sq: 'd5', piece: 'p' }, 'd6', { from: 'h1', to: 'f1' }, null, 'Q', { sq: 'b8', piece: 'r' }]),
    '⚠ a line\'s moves are drawn like the game\'s: the pawn taken en passant stands where it stood, a castle brings its rook, a promotion arrives as a queen');
  // the dust settled
  const take = S('4k3/8/3p4/4p3/8/3N4/8/4K3 w - - 0 1');
  ok(M.cut(take, [san(take, 'Nxe5')], 'w').at === 0 && M.settled(C.makeMove(take, san(take, 'Nxe5'))) === -1 && M.settled(take) === 1,
    '⛑ a line wins nothing that is simply taken back: material is counted once every capture that pays has been played');
  const free = S('4k3/8/8/4q3/8/3N4/8/4K3 w - - 0 1');
  ok(M.cut(free, [san(free, 'Nxe5')], 'w').at === 1 && M.cut(free, [san(free, 'Nxe5')], 'w').won === 9, '…and what really hangs is won');
  ok(M.gains(S('2r3k1/2q5/8/8/6Q1/8/8/6K1 w - - 0 1'), san(S('2r3k1/2q5/8/8/6Q1/8/8/6K1 w - - 0 1'), 'Qxc8+')) < 0
     && M.gains(S('6k1/8/8/8/8/8/1n6/2K5 w - - 0 1'), san(S('6k1/8/8/8/8/8/1n6/2K5 w - - 0 1'), 'Kxb2')) === 3,
    '⚠ a take is one anybody would look at: a queen for a rook is not (what the first version showed for Game 6)');
  // Game 6's end: 26. Kxb2 d3+ 27. Kc1 dxe2
  const end = S('2r3k1/pp2p1bp/6p1/3b4/2qpNBQ1/P7/1nP1RPPP/2K4R w - - 0 26');
  const fake = (pv, cp) => ({ look: async (fen) => {
    const P = S(fen), took = C.legalMoves(P).length && fen.startsWith('2r3k1/pp2p1bp/6p1/3b4/2qpNBQ1/P7/1KP1RPPP');
    return [{ cp: P.turn === 'b' ? cp : -cp, pv: took ? pv : [] }];
  } });
  const line = await M.whyLine(end, 50, 'b', 'Sindarov', fake(['d4d3', 'b2c1', 'd3e2'], 900));
  eq(line && [line.sans.join(' '), line.text, line.kind, line.moves.length].join(' | '), '26. Kxb2 d3+ 27. Kc1 dxe2 | Sindarov takes the rook. | take | 4',
    '⭐ show why: the piece they would like to take, taken, and what it costs (Game 6: the king takes the knight, and the rook falls)');
  eq(await M.whyLine(end, 50, 'b', 'Sindarov', fake(['d4d3', 'b2c1', 'd3e2'], 60)), null, '⛑ …and a line the engine does not call won is not shown at all');
  // the loser's best, and it loses anyway: shown when the winner takes something else, never when it is the piece just moved
  const bestOf = (at, pv) => ({ look: async (fen) => (S(fen).turn === 'w' ? [{ cp: -900, pv: fen.split(' ')[0] === at ? pv : [] }] : [{ cp: 60, pv: [] }]) });
  const lone = '1r4k1/8/8/8/8/1N6/8/6K1', fork = '4k3/4p3/8/8/4N3/8/8/4K3', given = await M.whyLine(S(fork + ' w - - 0 1'), 0, 'b', 'Sindarov', bestOf(fork, ['e4d6', 'e7d6']));
  const taken = await M.whyLine(S(lone + ' w - - 0 1'), 0, 'b', 'Sindarov', bestOf(lone, ['g1f1', 'b8b3']));
  ok(given === null && taken && taken.kind === 'best' && taken.sans.join(' ') === '1. Kf1 Rxb3',
    '⚠ …and a line in which the loser hands over the piece they just moved explains nothing, so it is not one');
  const of = (kind, ply) => ({ kind: kind, ply: ply });
  ok(M.strongest([of('best', 46), of('take', 50)]).ply === 50 && M.strongest([of('take', 46), of('best', 50)]).ply === 46 && M.strongest([of('take', 46), of('take', 50)]).ply === 50
     && M.strongest([null, of('threat', 46), null]).ply === 46 && M.strongest([null]) === null && /for \(const p of at\) found\.push\(await auto\(p\)\);\n\s+game\.why = strongest\(found\);/.test(fs.readFileSync(path.join(__dirname, 'wc-moments.js'), 'utf8')),
    '⭐ …the plainest line anywhere in the game, and "why resign?" over an equal one');
  // …won until the line's last move, and not after it
  const soft = { look: async (fen) => {
    const P = S(fen), b = fen.split(' ')[0], took = b === '2r3k1/pp2p1bp/6p1/3b4/2qpNBQ1/P7/1KP1RPPP/7R', over = b.split('/')[6].includes('p');
    return [{ cp: over ? (P.turn === 'b' ? 40 : -40) : P.turn === 'b' ? 900 : -900, pv: took ? ['d4d3', 'b2c1', 'd3e2'] : [] }];
  } };
  eq(await M.whyLine(end, 50, 'b', 'Sindarov', soft), null, '⛑ …nor one that has stopped winning by its own last move');
  // his own line
  const g = { white_short: 'Gukesh', black_short: 'Sindarov' }, saidOf = async (sans, cp) => { try { return (await M.hisLine(end, 50, sans, g, fake([], cp))).text; } catch (e) { return 'STOPPED ' + e.message; } };
  const own = [await saidOf(['Kxb2', 'd3+', 'Kc1', 'dxe2'], 900), await saidOf(['Kxb2', 'Qh1#'], 900), await saidOf(['Kxb2', 'd3+'], 40)];
  ok(own[0] === '' && /^STOPPED .*Qh1# is not legal there/.test(own[1]) && /^STOPPED .*does not win/.test(own[2]),
    '⛑ a line of his is shown only when every move is legal and Stockfish calls its end won; else nothing renders  ' + JSON.stringify(own.map((s) => s.slice(0, 60))));
  // the pick
  const mini = (cls) => ({ start: C.START_FEN, marks: true, swing_ply: 3, result: '0-1', white_short: 'Gukesh', black_short: 'Sindarov', match: { game: 7 },
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'].reduce((a, s) => { const m = M.drawn(a.S, san(a.S, s)); a.out.push(Object.assign(m, { move: Math.floor(a.out.length / 2) + 1, cls: 'best', clock: 540, spent: 60, eval: -600 })); a.S = C.makeMove(a.S, san(a.S, s)); return a; },
      { S: S(C.START_FEN), out: [] }).out.map((m, i) => (i === 2 ? Object.assign(m, { cls: 'blunder' }) : i === 3 ? Object.assign(m, { cls: cls }) : m)) });
  /* ⭐ FIND BLACK'S BEST MOVE, three to choose from (his 11-30). The engine's word: what the mover has after each move. */
  const says = (top, rest) => ({ look: async (fen, ms, n) => {
    const P = S(fen), all = C.legalMoves(P).map((m) => C.nameFromSq(m.from) + C.nameFromSq(m.to));
    const first = top.filter((u) => all.includes(u[0]));
    return first.length ? first.map((u) => ({ cp: u[1], pv: [u[0]] })).slice(0, n) : [{ cp: rest, pv: [all[0]] }];
  } });
  const nc6 = [['b8c6', 300], ['d7d6', 100], ['g8f6', 60], ['f8c5', -50]];
  const st4 = S('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
  const ask = async (san4, top, rest, mine) => { const gm = mini('best'); gm.moves[3] = Object.assign({}, gm.moves[3], { san: san4 });
    try { return await M.choices(st4, 4, gm, says(top, rest), mine); } catch (e) { return 'STOPPED ' + e.message; } };
  const p1 = await ask('Nc6', nc6, 100), p2 = await ask('d6', nc6, 100), close = await ask('Nc6', nc6, -250);
  const right = (f) => f && f.options.length === 3 && f.options.filter((o) => o.best).length === 1 && f.options.filter((o) => o.best)[0].san === 'Nc6'
    && new Set(f.options.map((o) => o.to)).size === 3;
  ok(right(p1) && p1.mode === 'punish' && p1.side === 'b' && p1.answer.san === 'Nc6' && right(p2) && p2.mode === 'should' && p2.options.some((o) => o.san === 'd6'),
    '⭐ find the best move: three to choose from, one right, to three squares; the move that punishes when the game played it, else what should have been, the move they played among the wrong ones  '
    + JSON.stringify([p1 && p1.options && p1.options.map((o) => o.san), p2 && p2.options && p2.options.map((o) => o.san)]));
  ok(close && close.options && close.options.every((o) => o.best || ['d6', 'Nf6', 'Bc5'].includes(o.san)) && await ask('Nc6', [['b8c6', 300], ['d7d6', 290], ['g8f6', 280]], -290) === null,
    '⛑ …a move nearly as good is never a wrong answer: with no two that are wrong enough, nothing is asked');
  const apart = await ask('d6', [['d7d6', 300], ['f8d6', 100], ['b8c6', 60], ['g8f6', 40]], 100);
  ok(apart && apart.options && new Set(apart.options.map((o) => o.to)).size === 3 && !apart.options.some((o) => o.san === 'Bd6')
     && await ask('Nc6', [['b8c6', 300], ['d7d6', 100], ['g8f6', 290]], -290) === null,
    '⚠ …three squares, so three arrows that can be told apart, and three choices or none');
  const mine = [await ask('Nc6', nc6, 100, ['Nc6', 'd6', 'Nf6']), await ask('Nc6', nc6, 100, ['d6', 'Nf6', 'Bc5']), await ask('Nc6', nc6, 100, ['Nc6', 'Qxh2', 'd6']),
    await ask('Nc6', [['b8c6', 300], ['d7d6', 290]], 100, ['Nc6', 'd6', 'Nf6'])];
  ok(mine[0].options && mine[0].options.map((o) => o.san).join() === 'Nc6,d6,Nf6' && /^STOPPED .*none of d6, Nf6, Bc5 is the best move: Stockfish plays Nc6/.test(mine[1])
     && /^STOPPED .*Qxh2 is not legal there/.test(mine[2]) && /^STOPPED .*d6 is as good as Nc6/.test(mine[3]),
    '⛑ …his own three are kept in his order, and stopped when the best is not among them, one is not legal, or a "wrong" one is as good');
  const picked = [];
  for (const [san4, cue] of [['Nc6', {}], ['d6', {}], ['Nc6', { find: 0 }], ['Nc6', { find: 4 }]]) {
    const gm = mini('best');
    gm.moves[3] = Object.assign({}, gm.moves[3], { san: san4 });
    const eng = { look: async (fen, ms, n) => (fen.split(' ')[1] === 'b' ? says(nc6, 100) : says([['d2d4', 400], ['b1c3', 100], ['h2h3', 50]], 100)).look(fen, ms, n) };
    await M.pick(gm, cue, () => {}, eng);
    picked.push(gm.find ? gm.find.ply + gm.find.mode[0] : '-');
  }
  eq(picked.join(), '4p,3s,-,4p', '⭐ …asked at the reply when the game found it, at the mistake itself when it did not, and where he says');
  const quiet = mini('best');
  quiet.marks = false;
  await M.pick(quiet, {}, () => {}, says(nc6, 100));
  ok(!quiet.find && !quiet.why && quiet.open && quiet.open.lines.length === 2, '…a game nobody graded stops for nothing and explains nothing, and still opens on a move');
  /* a game Lichess is late with (Game 4: three hours) */
  const late = await G.gradeStrong(G.convert(WC[0].replace(/\[%eval [^\]]*\]/g, '')), { look: async () => [{ cp: 30, pv: [] }] }, 1);
  ok(late.marks === true && /^stockfish 19/.test(late.graded_by) && late.moves.every((m) => m.eval !== null) && late.swing_ply > 0
     && /if \(!game\.graded_by && M\.engine\(\)\) \{[\s\S]{0,260}?G\.gradeStrong\(game, M\.engine\(\), STRONG_MS/.test(fs.readFileSync(path.join(__dirname, 'gen-broadcast.js'), 'utf8')),
    '⭐ a game Lichess has not analyzed is graded by Stockfish 19, and may pick its moments (measured: Lichess\'s own biggest swing in five games of five)');
  ok(/^Gukesh has 9 minutes left\. This move decides Game 7\.$/.test(M.hookLines(mini('best'), 3).join(' ')),
    '⭐ it opens on the big moment: facts only, off the clock and the move, where he has no words of his own');
  const back = mini('best'), won = mini('best'), drew = mini('best');
  back.moves[4].eval = -40;                // given back a move later
  won.result = '1-0';                      // the one who erred won anyway, ahead the whole time
  won.moves.forEach((m) => { m.eval = 300; });
  drew.result = '1/2-1/2';
  ok([back, won, drew].every((x) => !/decides/.test(M.hookLines(x, 3).join(' ')) && /^Then plays Nf3\.$/.test(M.hookLines(x, 3)[1])),
    '⛑ "this move decides" is said only of a move its player lost by and never had the game back from: not a draw, not a win, not one given back');
})();

/* ⭐ WHAT IT SOUNDS LIKE (wc-sound.js, his 11-30 #2) */
{
  const N = require('./wc-sound.js');
  N.use({});   // the stand-ins, whatever he has recorded into his sounds folder
  {
    // ⭐ his 12-03 #9, his guitar: a title.wav that starts after 0.8 s of quiet and rings for 5 s more
    const at = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcsting')), x = new Float32Array(6 * N.RATE);
    for (let i = Math.round(0.8 * N.RATE); i < x.length; i++) x[i] = 0.4 * Math.sin(i * 0.06) * Math.exp(-(i / N.RATE - 0.8) / 2);
    N.wav(path.join(at, 'title.wav'), x, x);
    const c = (N.own(at).title || [])[0], top = c ? c.reduce((p, v) => Math.max(p, Math.abs(v)), 0) : 0;
    ok(N.STINGS.join() === 'title,score' && c && c.length === N.STING_MAX * N.RATE && Math.abs(c[c.length - 1]) < 1e-3 && Math.abs(c[1000]) > 1e-3 && Math.abs(top - 0.4) > 0.01,
      '⭐ #9 his guitar: a title.wav or score.wav plays whole under the title and the score, from its first note, at most ' + N.STING_MAX + ' s, faded out, as loud as the stand-in');
    fs.rmSync(at, { recursive: true, force: true });
  }
  const loudest = (m) => { let p = 0, at = 0; m.left.forEach((v, i) => { if (Math.abs(v) > p) { p = Math.abs(v); at = i; } }); return { p, at: at / N.RATE }; };
  const one = (e) => loudest(N.mix({ fps: 30, frames: 60, events: [Object.assign({ t: 0.5, kind: 'knock' }, e)] }));
  const a = one({}), fast = one({ fast: true }), slow = one({ slow: true });
  ok(a.at >= 0.5 && a.at < 0.5 + 1 / 30 && fast.p < a.p && a.p < slow.p,
    '⭐ a piece is heard on the frame it lands, lighter in rapid fire and heavier in slow motion  [' + [a.at, fast.p, a.p, slow.p].map((x) => x.toFixed(3)).join(' ') + ']');
  const board = fs.readFileSync(path.join(__dirname, 'wc-sound.js'), 'utf8');
  const kinds = ['knock', 'capture', 'castle', 'press', 'tick', 'open', 'hit', 'title', 'why', 'ghost', 'told', 'bow', 'score', 'bolt'];
  ok(kinds.every((k) => typeof N.MAKE[k] === 'function' && (k === 'press' ? N.LOUD[k] === 0 : N.LOUD[k] > 0) && N.MAKE[k](N.rng(5)).every((v) => Number.isFinite(v) && Math.abs(v) < 4)),
    '…and every sound the board asks for exists, made from nothing and never a broken number, the pen silent (his 12-02: "way too much")  [' + kinds.length + ']');
  // ⭐ his 12-03: "the loudest moves for intense moves (critical plays, long pauses, capitalizing on mistakes, etc)", and "Make silent
  // the moves until they leave Book Moves". Six takes of his, each louder than the last.
  {
    const six = Array.from({ length: 6 }, (_, k) => Float32Array.from(N.MAKE.knock(N.rng(4)), (v) => v * 0.1 * (k + 1)));
    const at = (e) => { N.use({ knock: six }); const m = N.mix({ fps: 30, frames: 30, events: [Object.assign({ t: 0.1, kind: 'knock' }, e)] }); N.use({}); return loudest(m).p; };
    const mid = at({}), loud = ['slow', 'turn', 'mate'].map((k) => at({ [k]: true })).concat(at({ spent: 600 }));
    const w = N.weightOf, b = (x) => N.band(six, x).map((c) => six.indexOf(c)).join('');
    // the opening: a book move, a long think still in book, a book capture, out of book, then back in book
    const game = [{ book: true }, { book: true, spent: 900 }, { kind: 'capture', book: true }, {}, { book: true }];
    N.use({ knock: six });
    const g = N.mix({ fps: 30, frames: 180, events: game.map((e, k) => Object.assign({ t: 0.2 + k, kind: 'knock' }, e)) });
    N.use({});
    const heard = game.map((_, k) => { let p = 0; for (let i = Math.round((0.2 + k) * N.RATE); i < Math.round((0.9 + k) * N.RATE); i++) p = Math.max(p, Math.abs(g.left[i])); return p > 0.01; });
    ok(heard.join() === 'false,false,false,true,true' && loud.every((x) => x > mid * 1.4) && at({ spent: 599 }) === mid && b('mid') === '1234' && b('loud') === '45'
       && w({ book: true, slow: true }) === 'loud' && w({ book: true }) === 'mid' && w({ check: true }) === 'mid',
      '⭐ the opening book is silent until the game leaves it, captures and long thinks too; a move played slow, ten minutes on the clock, a mistake or its punishment, or mate, loudest  ['
      + heard.map((x) => (x ? 'on' : '-')).join(' ') + ' · ' + [mid].concat(loud).map((x) => x.toFixed(2)).join(' ') + ']');
  }
  ok(!/readFileSync\([^)]*\.(?:wav|mp3|ogg)/.test(board), '…none of them a recording of anybody else\'s');
  // ⚠ the number YouTube reads, held to the standard's own test tone: 997 Hz at full scale in both ears is 0.0
  const tone = (amp) => { const x = new Float32Array(3 * N.RATE); for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin(2 * Math.PI * 997 * i / N.RATE); return x; };
  const rests = tone(0.1), half = Float32Array.from(rests, (v, i) => (i < rests.length / 2 ? v : v * 0.05));
  ok(Math.abs(N.lufs(tone(1), tone(1))) < 0.1 && Math.abs(N.lufs(tone(0.1), tone(0.1)) + 20) < 0.1 && Math.abs(N.lufs(half, half) + 20) < 1.5,
    '⚠ how loud a video is, is measured as YouTube measures it, the quiet left out  [' + [N.lufs(tone(1), tone(1)), N.lufs(tone(0.1), tone(0.1)), N.lufs(half, half)].map((x) => x.toFixed(2)).join(' ') + ']');
  const levels = [[], [{ t: 6, kind: 'hit' }, { t: 9, kind: 'thunder', power: 1 }]].map((big) => {
    const m = N.mix({ fps: 30, frames: 360, events: Array.from({ length: 22 }, (_, i) => ({ t: 0.5 + i * 0.5, kind: 'knock' })).concat(big) });
    N.level(m, 0.89);
    return [N.lufs(m.left, m.right), loudest({ left: Float32Array.from(m.left, (v, i) => Math.max(Math.abs(v), Math.abs(m.right[i]))) }).p, loudest({ left: m.left.slice(0, 5 * N.RATE) }).p];
  });
  ok(N.LOUDNESS === -23 && levels.every((l) => Math.abs(l[0] - N.LOUDNESS) < 0.4 && l[1] <= 0.8901) && levels[1][2] > levels[0][2] * 0.6 && /const l = part \? quieter\(m, level\(mix\(data, null\), 0\.89\)\.drive, 0\.89\) : level\(m, 0\.89\);/.test(board),
    '⭐ every cut is as loud as every other, at HIS -23 (12-03: "a bit too loud" at -17, then "down another 2 dB" from -21), nothing past the top, and one big hit does not hold the rest of it down  ['
    + levels.map((l) => l.map((x) => x.toFixed(2)).join('/')).join(' ') + ']');
  const faint = (x) => Float32Array.from({ length: N.RATE }, (_, i) => x * Math.sin(i / 7));
  ok(N.level({ left: faint(1e-4), right: faint(1e-4) }, 0.89).drive === 14 && N.level({ left: faint(0.5), right: faint(0.5) }, 0.89).drive < 0.2,
    '⚠ the volume a mix is turned to is the one it got: all the way up for a faint one, down for a loud one');
  const hush = N.mix({ fps: 30, frames: 90, events: [{ t: 2, kind: 'knock' }] });
  ok(hush.left.slice(0, Math.round(1.99 * N.RATE)).every((v) => v === 0) && hush.right.slice(0, Math.round(1.99 * N.RATE)).every((v) => v === 0),
    '⛑ before the first sound the video is silent: no hiss under it (his 12-03: "can you soften the background noise")');
  // ⭐ only some of them, as loud as they will be among the rest (his 12-01)
  {
    const at = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcsnd')), f = path.join(at, 's.json');
    const data = { fps: 30, frames: 240, events: [{ t: 1, kind: 'knock' }, { t: 2, kind: 'capture' }, { t: 3, kind: 'press', x: -0.6 }, { t: 5, kind: 'press', x: 0.6 }, { t: 6, kind: 'hit' }] };
    fs.writeFileSync(f, JSON.stringify(data));
    const heard = (only) => {
      const n = N.make(f, path.join(at, 'o.wav'), null, null, only), b = fs.readFileSync(path.join(at, 'o.wav'));
      const pk = (t) => { let p = 0; for (let i = Math.round((t - 0.01) * N.RATE); i < (t + 0.15) * N.RATE; i++) p = Math.max(p, Math.abs(b.readInt16LE(44 + i * 4)) / 32767, Math.abs(b.readInt16LE(46 + i * 4)) / 32767); return p; };
      return [pk(1), pk(2), pk(3), pk(5), pk(6), n.events];
    };
    const some = heard(['knock', 'capture', 'castle']), all = heard(null);
    fs.rmSync(at, { recursive: true, force: true });
    ok(some[0] > 0.08 && some[1] > 0.08 && Math.abs(some[0] - all[0]) < 0.05 && Math.abs(some[1] - all[1]) < 0.05 && some[4] < 0.02 && all[4] > 0.15
       && Math.max(some[2], some[3], all[2], all[3]) < 0.02 && some[5] === 2 && all[5] === 5,
      '⭐ with his pieces rolled out, the rest are silent, the pieces as loud as they will be among them, and the pen never heard  [' + [some, all].map((x) => x.slice(0, 5).map((v) => v.toFixed(2)).join('/')).join(' · ') + ']');
    const pen = N.MAKE.press(N.rng(5)), top = (a, b) => { let p = 0; for (let i = Math.round(a * N.RATE); i < b * N.RATE; i++) p = Math.max(p, Math.abs(pen[i] || 0)); return p; };
    ok(top(0, 0.004) > 0.3 && top(0.009, 0.02) > 0.5 && top(0.030, 0.066) < 0.3 && top(0.068, 0.105) > 0.06 && pen.length / N.RATE < 0.3,
      '⭐ a pen on a chess clock: its tip, the button at the end of its travel, and the pen let go  [' + [top(0, 0.004), top(0.009, 0.02), top(0.030, 0.066), top(0.068, 0.105)].map((v) => v.toFixed(2)).join(' ') + ']');
  }
  // his take: six pieces down, a pause, four knocked together, a pause, five presses of the clock
  const secs = 18, take = new Float32Array(secs * N.RATE), r = N.rng(9);
  for (let i = 0; i < take.length; i++) take[i] = (r() - 0.5) * 0.004;
  const lay = (kind, t) => N.MAKE[kind](N.rng(Math.round(t * 1000))).forEach((v, i) => { take[Math.round(t * N.RATE) + i] += v * 0.5; });
  for (let i = 0; i < 6; i++) lay('knock', 0.5 + i * 0.6);
  for (let i = 0; i < 4; i++) lay('capture', 6.5 + i * 1.1);
  for (let i = 0; i < 5; i++) lay('press', 13.5 + i * 0.5);
  const groups = N.groupsOf(N.knocksIn(take));
  eq(groups.map((g) => g.length).join(), '6,4,5', '⭐ his own take is cut into its knocks by where it is quiet, in the order he is asked to make them');
  // …and made slowly, as sounds/HOW TO.txt says: two seconds between one capture and the next
  const far = new Float32Array(40 * N.RATE), put = (kind, t) => N.MAKE[kind](N.rng(Math.round(t * 997))).forEach((v, i) => { const o = Math.round(t * N.RATE) + i; if (o < far.length) far[o] += v * 0.35; });
  for (let i = 0; i < far.length; i++) far[i] = (r() - 0.5) * 0.02;
  let at = 1;
  for (let i = 0; i < 8; i++, at += 1) put('knock', at);
  at += 3;
  for (let i = 0; i < 6; i++, at += 2) put('capture', at);
  at += 3;
  for (let i = 0; i < 6; i++, at += 1) put('press', at);
  eq(N.groupsOf(N.knocksIn(far)).map((g) => g.length).join(), '8,6,6', '⚠ …split at its two longest pauses, so one made slowly in a noisy room is three kinds and not nine');
  // one kind on its own: nine pen clicks, each let go 0.3 s later · four knocks, long, short, long, short
  {
    const at = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcown')), put = (name, x) => N.wav(path.join(at, name), x, x);
    const pen = new Float32Array(12 * N.RATE), knocks = new Float32Array(6 * N.RATE);
    for (let i = 0; i < pen.length; i++) pen[i] = (r() - 0.5) * 0.004;
    for (let i = 0; i < 9; i++) [0, 0.3].forEach((d, k) => N.MAKE.press(N.rng(i * 2 + k + 1)).forEach((v, j) => { pen[Math.round((1 + i * 1.1 + d) * N.RATE) + j] += v * (k ? 0.25 : 0.5); }));
    for (let i = 0; i < 4; i++) { const o = Math.round((0.5 + i * 1.4) * N.RATE), n = (i % 2 ? 0.05 : 0.55) * N.RATE; for (let j = 0; j < n; j++) knocks[o + j] = 0.5 * Math.sin(j * 0.04) * (1 - j / n / 2); }
    put('take.wav', take);
    const t = N.own(at);
    put('press.wav', pen);
    const both = N.own(at);
    fs.rmSync(path.join(at, 'take.wav'));
    put('knock.wav', knocks);
    const alone = N.own(at);
    // a knock that clicks like a pen, hard, soft, hard…: one gain for all of them, and as loud as the made-up knock. ⚠ His takes come
    // back softest first, so they are matched to what was laid down by size, not by place.
    const amp = [0.6, 0.2, 0.6, 0.2, 0.45, 0.3], ring = new Float32Array(9 * N.RATE), top = (c) => c.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
    amp.forEach((g, i) => N.MAKE.press(N.rng(i + 3)).forEach((v, j) => { ring[Math.round((0.5 + i * 1.3) * N.RATE) + j] += v * g; }));
    put('knock.wav', ring);
    const rung = N.own(at).knock, up = (a) => a.slice().sort((x, y) => x - y);
    const want = up(amp.map((g, i) => g * top(N.MAKE.press(N.rng(i + 3))))), each = up(rung.map(top)).map((p, i) => p / want[i]);
    const many = { fps: 30, frames: 360, events: Array.from({ length: 20 }, (_, i) => ({ t: 0.5 + i * 0.5, kind: 'knock' })) };
    const loud = (x) => { N.use(x); const m = N.mix(many); N.use({}); return N.lufs(m.left, m.right); };
    const ours = loud({ knock: rung }), made = loud({});
    ok(rung.length === 6 && Math.max(...each) / Math.min(...each) < 1.05 && Math.abs(ours - made) < 0.5 && rung.every((c, i) => !i || top(c) >= top(rung[i - 1]) * 0.8),
      '⭐ his takes keep their own hard and soft (his 12-02: "use natural variety"), together as loud as the made-up sound, softest first  ['
      + each.map((x) => x.toFixed(2)).join(' ') + ' · ' + ours.toFixed(1) + ' vs ' + made.toFixed(1) + ' LUFS]');
    fs.rmSync(at, { recursive: true, force: true });
    eq([t.knock, t.capture, t.press, both.knock, both.press, alone.capture, alone.press, alone.knock].map((x) => (x ? x.length : '-')).join(), '6,4,5,6,9,-,9,4',
      '⭐ a kind recorded on its own (his pen click, 12-02) takes the place of its part of the take, a click and its release one sound, the rest left to the stand-ins');
    ok((alone.castle || []).length === 4 && alone.castle.every((c, i) => c !== alone.knock[i] && c.length >= alone.knock[i].length),
      '⚠ …and a castle made of a long knock and a short one is a new sound, never written into the knock every move plays');
  }
}

/* ⭐ his 11-30: "stick to just video creation". Run for real, with the network, Stockfish and Godot stood in for, on a
   board and a video folder of its own. */
{
  const { spawnSync } = require('child_process');
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcvideo-'));
  const run = (flags, found) => {
    const code = 'const W = require("./tests/gen-broadcast.js"), S = require("./tests/wc-site.js"), P = require("./tests/wc-puzzle.js"), G = require("./tests/gen-godot-game.js"), fs = require("fs");'
      + 'const did = []; G.engine = () => null;'
      + 'S.readData = () => ({ games: [] });'
      + 'S.refresh = async (m, r, done, e, l, g, known) => { did.push("refresh " + JSON.stringify(known)); return { games: [] }; };'
      + 'S.settle = async () => { did.push("settle"); return true; };'
      + 'S.youtube = (g, d) => { did.push("youtube " + JSON.stringify(d.games)); }; S.thumbnail = async () => { did.push("thumbnail"); };'
      + 'P.findPuzzle = async () => { did.push("searched"); return ' + JSON.stringify(found) + '; };'
      + 'global.fetch = async () => ({ ok: true, json: async () => ({ rounds: [] }) });'
      + 'const games = W.splitGames(fs.readFileSync("tests/fixtures/wc2024.pgn", "utf8"));'
      + 'const o = Object.assign(W.args(' + JSON.stringify(flags) + '), { layouts: [] });'
      + 'W.one(games, games[0], { tour: "aaaaaaaa" }, o, () => {}).then(() => { console.log("DID " + did.join(" | ")); process.exit(0); }, (e) => { console.log("DID FAILED " + e.message); process.exit(1); });';
    const r = spawnSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 60000,
      env: Object.assign({}, process.env, { BOARD_PROJECT: path.join(tmp, 'board'), WC_OUT: path.join(tmp, 'out') }) });
    return ((/^DID (.*)$/m.exec(r.stdout || '') || [])[1]) || ('no word: ' + (r.stderr || '').slice(0, 200));
  };
  eq(run(['--video'], { ply: 20, move: 10 }), 'searched | youtube [{"game":1,"puzzle":{"ply":20,"move":10}}] | thumbnail',
    '⭐ --video makes the video and its text and publishes nothing: no match data, no result to the leaderboard');
  eq(run(['--render'], null), 'refresh {"1":{"ply":20,"move":10}} | settle | youtube [] | thumbnail',
    '⚠ …and the run that does publish uses the puzzle the video was told about, never a second search');
  ok(W.args(['--video']).render === true && W.args(['--video']).video === true && !W.args(['--render']).video,
    '…--video is a render by itself, and a plain --render still publishes');
  /* ⭐ THE VIDEO HE APPROVED IS THE ONE HE GETS: the engine is timed, and asked twice it named other choices */
  const asks = (deskLine) => {
    const code = 'const W = require("./tests/gen-broadcast.js"), M = require("./tests/wc-moments.js"), fs = require("fs"), path = require("path"); let how = "";'
      + 'M.engine = () => ({}); M.done = () => {};'
      + 'M.pick = async (g, cue, log, eng) => { how += eng === null ? "opened" : "picked"; g.open = { ply: 9, lines: [] }; if (eng !== null) { g.find = { ply: 5, side: "w", mode: "punish", options: [{ san: "N" + Math.random(), best: true }] };'
      + ' g.why = { ply: 7, sans: ["x" + Math.random()], text: "t", moves: [] }; } return g; };'
      + 'const games = W.splitGames(fs.readFileSync("tests/fixtures/wc2024.pgn", "utf8")), o = Object.assign(W.args(["--tilt", "--pgn", "x"]), { layouts: ["vertical"] });'
      + 'W.one(games, games[0], {}, o, () => {}).then(() => { const g = JSON.parse(fs.readFileSync(path.join(process.env.BOARD_PROJECT, "data", "game.json"), "utf8"));'
      + ' console.log("GOT " + how + " " + g.find.options[0].san + " " + g.why.sans[0] + " " + g.open.ply); process.exit(0); }, (e) => { console.log("GOT FAILED " + e.message); process.exit(1); });';
    const out = path.join(tmp, 'kept'), files = path.join(out, 'Game Files');
    const at = fs.existsSync(files) ? fs.readdirSync(files).map((d) => path.join(files, d))[0] : null;
    if (deskLine && at) fs.writeFileSync(path.join(at, 'desk.txt'), deskLine + '\n');
    const r = spawnSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 60000,
      env: Object.assign({}, process.env, { BOARD_PROJECT: path.join(tmp, 'board'), WC_OUT: out, GODOT: path.join(tmp, 'no-godot') }) });
    return ((/^GOT (.*)$/m.exec(r.stdout || '') || [])[1]) || ('no word: ' + (r.stderr || '').slice(0, 200));
  };
  const g1 = asks(), g2 = asks(), g3 = asks('new: Garrett: A word changed.'), g4 = asks('why none');
  ok(/^picked N0\.\d+ x0\.\d+ 9$/.test(g1) && g2 === g1.replace('picked', 'opened') && g3 === g2 && /^picked N0\.\d+ /.test(g4) && g4.split(' ')[1] !== g1.split(' ')[1],
    '⭐ the choices and the line are picked once: changing a word keeps them, changing what he asks for picks again  [' + [g1, g2, g3, g4].map((x) => x.split(' ')[0] + ' ' + String(x.split(' ')[1]).slice(0, 6)).join(' · ') + ']');
  const gbs = fs.readFileSync(path.join(__dirname, 'gen-broadcast.js'), 'utf8').replace(/\r\n/g, '\n');
  ok(/const p = puzzlePublished\(match, \+n\) \? undefined : puzzleKept\(folderOf\(G\.convert\(done\[n\]\), n, o\)\);\n      if \(p !== undefined\) kept\[n\] = p;/.test(gbs)
     && /done, G\.engine\(\), log, G, kept\);/.test(gbs),
    '…--site, which publishes it later, reads the folder\'s puzzle too, and never over one already published');
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* the board side — read out of the mirror, which is what a rebuild restores */
const TB = path.join(__dirname, '..', 'private', 'docs', 'godot', 'tournament_board');
if (fs.existsSync(path.join(TB, 'booth.gd'))) {
  const booth = fs.readFileSync(path.join(TB, 'booth.gd'), 'utf8');
  const cast = fs.readFileSync(path.join(TB, 'broadcast.gd'), 'utf8');
  const seat = fs.readFileSync(path.join(TB, 'seat_model.gd'), 'utf8');
  const main = fs.readFileSync(path.join(TB, 'main.gd'), 'utf8');
  const lines = /const LINES := \{([\s\S]*?)\n\}/.exec(booth);
  const slots = lines ? [...lines[1].matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]) : [];
  const allowed = ['w', 'o', 'san', 'min', 'clock', 'n', 'moves', 'sq', 'time'];
  ok(lines && slots.every((s) => allowed.indexOf(s) >= 0),
    '⚠⚠ the desk\'s templates have slots for facts only — no slot a state of mind could go in',
    slots.filter((s) => allowed.indexOf(s) < 0).join(' '));
  ok(lines && !/nerv|rattl|panic|feel|confiden|upset|angry|tired|pressure|scared|shak|emotion|stress/i.test(lines[1]),
    '⚠⚠ …and no line says how a real player FELT');

  /* ══ his Game 2 notes, 2026-11-25 ══ the mechanism, never the wording */
  const boothN = booth.replace(/\r\n/g, '\n'), castN0 = cast.replace(/\r\n/g, '\n'), mainN0 = main.replace(/\r\n/g, '\n');
  const guardAt = boothN.indexOf('\tif ply >= moves.size() - 1:\n\t\treturn {}');
  ok(guardAt > 0 && boothN.indexOf('_say("draw" + tail') < guardAt && boothN.indexOf('_say("castle"') < guardAt
     && guardAt < boothN.indexOf('_say("pace"') && guardAt < boothN.indexOf('_say("quiet"'),
    '⚠ nothing optional on the move before the last: Game 2\'s 20.Bg3 line was up 1.4 s before the result replaced it',
    'the result and the news still speak there');
  const sayCalls = boothN.match(/_say\(/g) || [], toldCalls = boothN.match(/return _say\([^()]+, f, told\)/g) || [];
  ok(/for i in range\(1, row\.size\(\)\):\n\t\tvar t: String = row\[i\]\n\t\tif told\.has\("t:" \+ t\):\n\t\t\tcontinue\n\t\ttold\["t:" \+ t\] = true/.test(boothN)
     && /for t in game\.get\("said_before", \[\]\):\n\t\ttold\["t:" \+ str\(t\)\] = true/.test(boothN)
     && toldCalls.length === sayCalls.length - 1,
    '⭐ no wording twice in the match (his 11-25, "let\'s not repeat lines from game 1"): the first wording no earlier video and no earlier line said, else silence');
  ok(/_game\["said_before"\] = _said_before\(\)\n\tcast\.load_game\(_game\)/.test(mainN0)
     && /var wiped := _clear_frames\(dir\)\n\t_record_said\(\)/.test(mainN0) && /all\[str\(n\)\] = used/.test(mainN0),
    '…the ledger (data/said.json) is read before a game is planned and written only by a recording, one entry per game');
  ok(/var limit := base \* n \/ 120/.test(boothN) && /took >= 0 and took < _base\(game\)/.test(boothN)
     && /var m := s \/ 60 \+ 1/.test(boothN) && /var h := s \/ 3600 \+ 1/.test(boothN),
    '⚠ "playing fast" and a quick game are measured against the time control, and "in under …" rounds UP',
    'by moves alone, 2024\'s Game 11 was "29 moves in under 4 hours"; 5 min 32 s is "under 6 minutes"');
  ok(/_text\(f, "MATCH SCORE"/.test(castN0) && /roll = clampf\(\(_card_t - MORPH_AT\) \/ MORPH_SECS, 0\.0, 1\.0\)/.test(castN0)
     && /\t_card_t \+= dt\n/.test(castN0) && /_card = kind\n\t_card_t = 0\.0/.test(castN0),
    '⭐ both cards say MATCH SCORE, and the end card rolls the old score into the new on the recorder\'s clock');
  ok(/func _title_frames\(n: int\) -> Array:/.test(castN0) && /var img := Image\.load_from_file\(p\)/.test(castN0)
     && /var tf := _title_frames\(int\(m\.get\("game", 0\)\)\)\n\t\tif tf\.is_empty\(\):\n\t\t\t_text\(f, "GAME %d"/.test(castN0)
     && /tf\[clampi\(int\(\(_card_t - TITLE_AT\) \* TITLE_FPS\), 0, tf\.size\(\) - 1\)\]/.test(castN0)
     && /Color\(1, 1, 1, a\)\)/.test(castN0) && fs.existsSync(path.join(__dirname, 'wc-title.js')) && fs.existsSync(path.join(__dirname, 'blender-title.py')),
    '⭐ his animated title (titles/<game>/, from wc-title.js) takes the opening card\'s GAME N slot on the recorder\'s clock, fades with the card and holds its last frame; no folder, the gold text (his 11-27)');
  ok(/static func schedule\(game: Dictionary\) -> Dictionary:/.test(boothN) && /_desk = Booth\.schedule\(g\)/.test(castN0)
     && /var said: Dictionary = _desk\.get\(ply, \{\}\)/.test(castN0) && /var said: Dictionary = _desk\.get\(0, \{\}\)/.test(castN0)
     && !/Booth\.observe\(/.test(castN0),
    '⭐ the desk plans the whole game before the first move (his lines, what is new, its own) and the ticker plays the plan');
  ok(/var need := Broadcast\.read_secs\(/.test(mainN0) && /if b >= 2 and gap < need:\n\t\t\t_holds\[b - 2\] \+= need - gap/.test(mainN0)
     && /clampf\(0\.6 \+ 0\.3 \* float\(text\.split\(" ", false\)\.size\(\)\), 2\.0, LINE_SECS\)/.test(castN0),
    '⭐ every line is read before the next replaces it: the board waits (his Game 2 lines sat one move apart)');
  ok(/if said\.size\(\) >= 2 and int\(said\[0\]\) == 0 and int\(said\[1\]\) == 1:\n\t\t_open_hold = maxf\(0\.0, Broadcast\.read_secs\(/.test(mainN0)
     && /if _ply == 0 and not _opened:\n\t\t_opened = true\n\t\tcast\.hide_card\(\)\n\t\tcast\.open_desk\(\)\n\t\tif _open_hold > 0\.0:\n\t\t\t_wait = _open_hold\n\t\t\treturn/.test(mainN0),
    '⚠ …the opening line too: with a line on move 1 it waits on the start position (Game 3\'s "Welcome back" was up 0.2 s)');
  ok(/func _unhandled_input\(event: InputEvent\) -> void:\n(?:\t#[^\n]*\n)*\tif _capturing:\n\t\treturn\n/.test(mainN0),
    '⚠ a recording takes no keys: its window comes up on his screen, and a stray End cut Game 3\'s vertical preview 23 s short');
  ok(/elif r != "1\/2-1\/2":\n\t\t\thead = "GAME %d CONTINUES"/.test(castN0),
    '…and a preview of a game still being played ends "GAME 3 CONTINUES", never "DRAWN"');
  /* ══ his 11-26 ══ two commentators, talking to each other, above the board */
  const fnGd = (src, name) => { const i = src.indexOf('\nfunc ' + name + '('); if (i < 0) return ''; const j = src.indexOf('\nfunc ', i + 1); return src.slice(i, j < 0 ? undefined : j); };
  const voices = ((/const VOICES := \[([^\]]*)\]/.exec(boothN) || [])[1] || '').split(',').map((v) => v.trim().replace(/"/g, '')).filter(Boolean);
  ok(voices.length === 2 && voices.join() === W.VOICES.join()
     && voices.every((v) => new RegExp('"' + v.toLowerCase() + '": Color\\("[0-9a-f]{6}"\\)').test(castN0))
     && /\t_voice\(out\)\n\treturn out\n/.test(boothN)
     && /if not who in VOICES:\n\t\t\twho = VOICES\[\(VOICES\.find\(last\) \+ 1\) % VOICES\.size\(\)\]\n\t\ts\["who"\] = who\n\t\tlast = who/.test(boothN),
    '⭐ his two commentators (' + voices.join(', ') + '), each in his own color, the clip machine\'s list the desk\'s: '
    + 'a line naming nobody goes to whoever did not speak last, so they talk to each other');
  const field = ((/const FIELD := \[([^\]]*)\]/.exec(boothN) || [])[1] || '').split(',').map((v) => v.trim().replace(/"/g, '')).filter(Boolean);
  ok(field.length > 0 && field.join() === (W.FIELD || []).join() && !field.some((v) => voices.includes(v))
     && field.every((v) => new RegExp('"' + v.toLowerCase() + '": Color\\("[0-9a-f]{6}"\\)').test(castN0))
     && /var who := str\(s\.get\("who", ""\)\)\n\t\tif who in FIELD:\n\t\t\tcontinue\n\t\tif not who in VOICES:/.test(boothN),
    '⭐ Dominic, on the field (his 11-28), in his own color, the clip machine\'s list the desk\'s: he speaks only when '
    + 'desk.txt names him, and the booth\'s conversation carries on around him');
  ok(/\t_talk\(f, talk_rect\(vp\)\)\n/.test(castN0) && /var y := board_rect\.position\.y - _talk_room\(\)/.test(castN0)
     && !/_line/.test(fnGd(castN0, '_ticker')) && /_who = str\(said\.get\("who", ""\)\)/.test(castN0)
     && ['square', 'vertical', 'wide'].every((l) => new RegExp('"' + l + '": \\[[\\d.]+, \\d+\\]').test((/const TALK := \{[^}]*\}/.exec(castN0) || [''])[0]))
     && /"top": 30\.0 \* _k \+ talk/.test(castN0) && /"top": 126\.0 \* _k \+ talk/.test(castN0)
     && /board_rect\.position\.y - 130\.0 \* _k - _talk_room\(\)/.test(castN0),
    '⭐ the commentary is said right above the board in every cut, the board giving way (his 11-26: "move the commentary from the bottom of the screen")');
  ok(/if most > 1 and f\.get_string_size\(s, HORIZONTAL_ALIGNMENT_LEFT, -1, fs\)\.x > room:/.test(castN0)
     && /if m < worst:\n\t\t\t\tworst = m\n\t\t\t\trows = \[a, b\]/.test(castN0)
     && /1 if layout == "wide" else 2/.test(castN0),
    '⚠ a long line wraps to two rows at the word that evens them before it shrinks (his Game 3 opener is 94 characters)');
  /* ⚑ his 11-30: "?! and ?? and anything related, get rid of. Gone for good" */
  const bviewN0 = fs.readFileSync(path.join(TB, 'board_view.gd'), 'utf8').replace(/\r\n/g, '\n');
  const bare = [castN0, boothN, bviewN0, mainN0].map((s) => s.split('\n').map((l) => l.replace(/(^|\s)##?\s.*$/, '')).join('\n'));
  ok(bare.every((s) => !/["'](?:\?!|\?\?|!\?|!!|!)["']/.test(s)) && !/"\?",/.test(bare[0])
     && !/cls|marks|grade|MARK/.test(bare[0]) && !/cls|marks|grade|blunder|mistake|inaccuracy|engine/i.test(bare[1])
     && !/flash|cls|grade/.test(bare[2]) && !/flash|inaccuracy/.test(bare[3]),
    '⚑ no move is marked: no symbol, no tint on its square, no engine\'s verdict in the desk (his 11-30, "gone for good")');
  ok(/ANIMATION_CALLBACK_MODE_PROCESS_MANUAL/.test(seat) && /func advance\(dt: float\)/.test(seat),
    'a character animates on the recorder\'s clock, not the engine\'s');
  ok(/--capture/.test(main) && /_thumbnail\(/.test(main) && /target_seconds/.test(main),
    'the board records from the command line, saves the biggest swing, and fits the clip to a length');

  /* ══ the clock, and the hand that presses it — 2026-10-10 ══ */
  /* his: "Pieces, board, players, clock.  It might be cool if the player hits the clock at the correct time." */
  const lf = (f) => (fs.existsSync(path.join(TB, f)) ? fs.readFileSync(path.join(TB, f), 'utf8').replace(/\r\n/g, '\n') : '');
  const clk = lf('game_clock.gd'), castN = lf('broadcast.gd'), seatN = lf('seat_model.gd'), mainN = lf('main.gd'), bview = lf('board_view.gd');
  const numG = (src, n) => { const m = new RegExp('const ' + n + ' := (-?[\\d.]+)').exec(src); return m ? +m[1] : NaN; };
  const lag = numG(clk, 'PRESS_LAG'), minHold = numG(clk, 'MIN_HOLD'), pressAt = numG(seatN, 'PRESS_AT');
  ok(clk !== '' && /^class_name GameClock\s*\nextends RefCounted$/m.test(clk) && /func advance\(dt: float\) -> String:/.test(clk)
     && !/Time\.get_ticks|create_tween|create_timer/.test(clk),
    '⭐ there is a chess clock beside the board, and it runs on the recorder\'s clock like everything else on the stage');
  ok(/board\.begin_move\(_moves\[_ply\], _slide_of\(_ply\)\)\n\tcast\.cue_press\(str\(\(_moves\[_ply\] as Dictionary\)\.get\("side", "w"\)\), _slide_of\(_ply\)\)/.test(mainN)
     && /var hit_in := slide_secs \+ GameClock\.PRESS_LAG\s*\n\s*clock\.cue\(side, hit_in\)/.test(castN)
     && /seat\.cue_press\(hit_in\)/.test(castN) && lag > 0 && lag <= 0.3,
    '⭐ the mover\'s hand lands on the clock ' + lag + 's after the piece does, cued as the piece starts to slide',
    'so a Press clip can begin early enough to arrive on time');
  ok(/_cue_in = maxf\(0\.0, hit_in - _anim\.get_animation\(a\)\.length \* PRESS_AT\)/.test(seatN) && pressAt > 0 && pressAt < 1
     && /_anim\.play\(_clip, 0\.0\)/.test(seatN),
    '…and a player\'s "Press" clip starts so that its ' + (pressAt * 100) + '% frame IS that instant',
    'no blend in: a cross-fade lands the hand late');
  ok(/var hit := clock\.advance\(dt\)\s*\n\s*if hit != "":\s*\n\s*hits\.append\(hit\)\s*\n\s*if hit != "" and not _ended:\s*\n\s*_to_move = GameClock\.other\(hit\)/.test(castN)
     && !/_to_move = "b" if side == "w" else "w"/.test(castN),
    '⚠ the turn changes when the clock is pressed, not when the piece lands');
  ok(minHold >= lag + 0.02 && /var least: float = GameClock\.MIN_HOLD if cast\.clock\.on else 0\.12/.test(mainN)
     && /if _cue_side != "":\s*\n\s*running = GameClock\.other\(_cue_side\)/.test(clk),
    '⚠⚠ no press is ever lost: a move is held until the hand has landed, and one still in the air lands before the next is cued',
    'a hold of ' + minHold + 's against a lag of ' + lag + 's');
  ok(/clock\.set_time\(side, int\(_clock\[side\]\)\)/.test(castN)
     && /float\(_clock\[them\]\) - float\(\(moves\[ply\] as Dictionary\)\["spent"\]\)/.test(castN)
     && /if secs > 0\.0 and to >= 0\.0 and to < float\(_now\[side\]\) else 0\.0/.test(clk),
    '⚠⚠ every time the clock rests on is the broadcast\'s own; between two it counts down the seconds really spent, and only down',
    'a time control that adds time shows the new figure when the move lands, never a clock running backwards');
  ok(/func _has_times\(\) -> bool:/.test(castN) && /clock\.reset\(start, _has_times\(\)\)/.test(castN)
     && /if not clock\.on:\s*\n\s*return/.test(castN) && /if clock\.on:\s*\n\s*clock\.paint\(/.test(castN),
    '…and a game with no clock times has no clock: nothing drawn, nobody pressing');
  ok(/if clip in LOOPS:\s*\n\s*_rest = clip[\s\S]{0,220}?if _pressing:\s*\n\s*return/.test(seatN)
     && /_pressing = false\s*\n\s*play\(_rest\)/.test(seatN),
    '…a press is not cut short by the Think that follows it, and gives way to it once the hand is back');
  ok(/@export_file\("\*\.png"\) var board_art: String = "res:\/\/board\/board\.png"/.test(bview)
     && /if _wood != null:[\s\S]*?if flipped:\s*\n\s*draw_set_transform\(Vector2\(side, side\), PI\)\n\s*draw_texture_rect\(_wood, Rect2\(0\.0, 0\.0, side, side\), false\)/.test(bview)
     && /\telse:\s*\n[^\n]*\n\s*for r in 8:/.test(bview),
    '⭐ his Blender board is one file dropped in (board/board.png); until then the squares are drawn',
    'turned with the board when it flips');
  /* ⭐ his 11-26: "for round 4, when we mention a specific piece, let's highlight it on the board ... we won't unveil it yet" */
  const boothL = lf('booth.gd');
  ok(/static func named\(text: String, at: Dictionary, wn: String, bn: String\) -> Array:/.test(boothL)
     && /RegEx\.create_from_string\("\\\\b\[KQRBN\]\?x\?\(\[a-h\]\[1-8\]\)\\\\b"\)/.test(boothL)
     && /if at\.has\(sq\) and not sq in out:/.test(boothL) && /if hits\.size\(\) == 1 and not hits\[0\] in out:/.test(boothL)
     && /\tif bool\(_game\.get\("point", false\)\):\n\t\tvar s: Array = cast\.saying\(\)/.test(mainN)
     && /\tcast\.advance\(delta\)\n\t_light\(\)\n/.test(mainN)
     && /for sq in Booth\.named\(str\(s\[1\]\), now, /.test(mainN)
     && /if str\(now\.get\(sq, ""\)\) == str\(_lit\[sq\]\) and not lit\.has\(sq\):\n\t\t\t\t\tlit\[sq\] = c\n\tboard\.light\(lit\)/.test(mainN)
     && /for sq in _lit:\n\t\tvar lc: Color = _lit\[sq\]\n[^\n]*\n\t\tdraw_rect\(r, Color\(lc, lc\.a \* 0\.35\)\)/.test(bview)
     && /^const POINT_FROM = 3;$/m.test(bsrc) && /game\.point = !!\(o\.point \|\| m\.game >= POINT_FROM\);/.test(bsrc)
     && /else if \(a\[i\] === '--point'\) o\.point = true;/.test(bsrc),
    '⭐ from Round 3 the piece a line names is lit on the board in its speaker\'s color — a square with a piece on it, '
    + 'or a player\'s only king or queen; dark again once that piece moves or is taken; --point shows it early (his 11-26: '
    + 'first "for round 4", then "use the highlighted piece for the final version of round three")');
  ok(/for sp in _spans:\n\t\tif _ply >= int\(sp\["from"\]\) and _ply <= int\(sp\["to"\]\) and now\.has\(str\(sp\["sq"\]\)\):/.test(mainN)
     && /if not _held\(str\(sq\), int\(s\[0\]\)\):/.test(mainN) && /\t_plan\(\)\n\t_plan_lights\(\)\n/.test(mainN)
     && /if int\(p\) >= int\(l\["from"\]\) and int\(p\) <= int\(l\["to"\]\) and names\.search\(str\(said\["text"\]\)\) != null:/.test(mainN),
    '⭐ his own lights hold for their moves and govern their square: Game 3\'s stuck rook lit from 19. f3, dark after 21. c3 '
    + 'though the line about it is still up, in the color of whoever names it (his 11-26)');
  /* ⭐ his 11-26 after Game 3 */
  ok(/out\[after\] = \{ "tag": "", "text": str\(l\["text"\]\), "kind": "end", "who": str\(l\.get\("who", ""\)\) \}\n/.test(boothL)
     && boothL.indexOf('"kind": "end"') > 0 && boothL.indexOf('"kind": "end"') < boothL.indexOf('\t_voice(out)\n\treturn out')
     && /if _closing < _ends\.size\(\):\n\t\t\tcast\.say\(int\(_ends\[_closing\]\)\)\n\t\t\t_wait = Broadcast\.read_secs\(/.test(mainN)
     && mainN.indexOf('cast.say(int(_ends[_closing]))') < mainN.indexOf('cast.show_card("end")'),
    '⭐ his closing lines are said after the last move, each held to be read, before the end card ("let\'s add a closing commentary")');
  ok(/\t_light\(\)\n\t_shake\(delta\)\n/.test(mainN) && /^const SHAKE_PX := 3\.0 /m.test(mainN)
     && /for sp in _shakes:\n\t\tif _ply >= int\(sp\["from"\]\) and _ply <= int\(sp\["to"\]\):/.test(mainN)
     && /_shake_amp = move_toward\(_shake_amp, 1\.0 if on else 0\.0, delta \* 4\.0\)/.test(mainN) && /\t_home = board\.position\n/.test(mainN),
    '⭐ the board shakes a little when his desk.txt says so, eased in and out, and settles back where it stood (Sindarov\'s foot)');
  ok(/if marks and cls in \["blunder", "mistake"\]:\n\t\treturn true/.test(mainN) && /if _first_under\(i, 300\) or _first_under\(i, 60\):/.test(mainN)
     && /if marks and i \+ 1 == int\(_game\.get\("swing_ply", -1\)\):/.test(mainN) && /for sp in _slows:/.test(mainN)
     && /_slides\.append\(FAST_SLIDE if fast else _move_secs \* \(SLOW_SLIDE if slow else 1\.0\)\)/.test(mainN) && /^const SLOW_SLIDE := 3\.0 /m.test(mainN),
    '⭐ critical moments play in slow motion and hold: graded blunders and mistakes, the punishment, the biggest swing, a clock first under 5 minutes and 1, and his "slow"');
  /* ⭐ his 11-30: "rapid fire the next group of moves so the video is much shorter. Pick it up again after the opening" */
  ok(/^const FAST_SLIDE := 0\.09 /m.test(mainN) && /\t_fasts = his\.get\("fasts", \[\]\)\n/.test(mainN)
     && /if i != last and _rapid\(i\):\n\t\t\t_holds\.append\(GameClock\.MIN_HOLD\)\n\t\t\trapid \+= 1\n\t\t\tcontinue/.test(mainN)
     && /if i != last and _holds\[i\] <= 0\.9 and not _rapid\(i\):/.test(mainN)
     && /\t\tvar fast := _rapid\(i\)\n\t\tvar slow := not fast and _critical\(i, marks\)\n\t\t_slides\.append\(FAST_SLIDE if fast else /.test(mainN),
    '⭐ rapid fire: his stretch plays a quarter second a move, neither stretched with the rest nor slowed for a grade');
  ok(/float\(_moves\.size\(\) - rapid\) \* move_seconds \+ quiet, 0\.01\), 0\.35, 1\.6 if rapid == 0 else 1\.0\)/.test(mainN),
    '⚠ …and a video he cut short is never stretched back to 75 seconds');
  ok(/func _rapid\(i: int\) -> bool:\n\tfor sp in _slows:\n\t\tif i \+ 1 >= int\(sp\["from"\]\) and i \+ 1 <= int\(sp\["to"\]\):\n\t\t\treturn false\n\tfor sp in _fasts:\n\t\tif i \+ 1 >= int\(sp\["from"\]\) and i \+ 1 <= int\(sp\["to"\]\):\n\t\t\treturn true\n\treturn false/.test(mainN),
    '…a move inside it that he also calls "slow" is played slow');
  ok(/\t\tvar gap := 0\.0\n\t\tfor p in range\(a, b\):\n\t\t\tgap \+= float\(_slides\[p\]\) \+ \(float\(_holds\[p - 1\]\) if p > 0 else 0\.0\)\n/.test(mainN)
     && /\tif last >= 0 and cast\.desk\(\)\.has\(_moves\.size\(\)\):\n\t\t_holds\[last\] = maxf\(float\(_holds\[last\]\), Broadcast\.read_secs\(/.test(mainN),
    '⚠ …and a line\'s time is counted off each move\'s own slide, the last move\'s line held before the closing: a rapid stretch cut Game 6\'s line short');
  /* ⭐ his 11-30: "we'll switch to 2d or however they do it on other sites" */
  ok(/\tboard\.set_art\("res:\/\/pieces2d\/" if _flat > 0 and ply >= _flat else art_dir\)\n/.test(mainN)
     && /\t_dress\(0\)\n\tboard\.set_start\(/.test(mainN) && /\t_dress\(target\)\n\tboard\.set_start\(/.test(mainN) && /\t_dress\(_ply \+ 1\)\n\t_camera\(_ply\)\n\tcast\.mute = [^\n]*\n\tboard\.begin_move\(/.test(mainN)
     && /func set_art\(dir: String\) -> void:\n\tif dir == art_dir:\n\t\treturn\n\tart_dir = dir\n\t_art\.clear\(\)\n\t_missing\.clear\(\)\n\tfor sq in _at:\n\t\tvar p: ChessPiece2D = _at\[sq\]\n\t\tp\.setup\(p\.code, _art_for\(p\.code\), square_size, art_scale\)/.test(bview)
     && /if _flat > 1 and cast\.desk\(\)\.has\(_flat - 1\):\n\t\t_holds\[_flat - 2\] = maxf\(/.test(mainN),
    '⭐ "flat" changes every piece standing on the board as its move starts, the line before it read first, and a scrub or a replay wears the right set');
  ok('wb'.split('').every((s) => 'KQRBNP'.split('').every((p) => fs.existsSync(path.join(TB, 'pieces2d', s + p + '.png'))))
     && /one\['wb'\[r\] \+ P\.ORDER\[i\]\] = c\.toDataURL\('image\/png'\)/.test(fs.readFileSync(path.join(__dirname, 'gen-pieces2d.js'), 'utf8')),
    '…all twelve of them his own pieces, cut from the sheet the site\'s flat boards draw (npm run gen:pieces2d)');
  /* ⭐ his 11-30: "confirm you are scaling the lightning effect based on how dramatically it changes by the move. Make it a
     black effect if black gets better and a white effect if white gets better" */
  const bolt3 = castN0.slice(castN0.indexOf('func _strike_at('), castN0.indexOf('func _strike_at(') + 420);
  ok(/^const BOLT_FROM := 3\.0$/m.test(castN0) && /^const BOLT_FULL := 28\.0$/m.test(castN0) && /^const BOLT_POINT := 100\.0$/m.test(castN0)
     && /if m\.get\("eval"\) != null:\n\t\t_strike_at\(win\(_eval_to\) - win\(was\), _eval_to - was, ply\)/.test(castN0)
     && /if absf\(d\) < BOLT_FROM or absf\(cp\) < BOLT_POINT:\n\t\treturn/.test(bolt3) && /_bolt_power = clampf\(\(absf\(d\) - BOLT_FROM\) \/ \(BOLT_FULL - BOLT_FROM\), 0\.0, 1\.0\)/.test(bolt3)
     && /_bolt_white = d > 0\.0/.test(bolt3) && /return 0\.42 \+ 0\.85 \* _bolt_power/.test(castN0) && /\tif _bolt >= 0\.0:\n\t\t_strike\(r\)\n/.test(castN0),
    '⭐ the lightning is as big as the swing: nothing under 3 win% points or a full point of eval (his 12-02 "one-point-or-more"), everything at 28, and it lasts as long as it is big');
  ok(!/Booth\.DESK|STYLE\["live"\]/.test(castN0) && !/const DESK/.test(boothL)
     && /\t_text\(f, "chesswild\.com", r\.get_center\(\) \+ Vector2\(0\.0, 11\.0 \* _k\), 30, STYLE\["ink"\], true\)/.test(fnGd(castN0, '_ticker')),
    '⭐ along the bottom only the site, centered, bigger and in ink: the CHESSWILD 24 bug is gone (his 11-26)');

  /* ══ the tilted board — his 11-30: "the tilted board from the Gauntlet", the feel of a TV broadcast ══ */
  const tb = lf('tilt_board.gd'), tp = lf('tilt_paint.gd'), bare3 = (s) => s.split('\n').map((l) => l.replace(/(^|\s)##?\s.*$/, '')).join('\n');
  const num = (src, n) => { const m = new RegExp('(?:const|static var) ' + n + ' := (-?[\\d.]+)').exec(src); return m ? +m[1] : NaN; };
  const gdFn = (src, name) => { const m = new RegExp('\\n(?:static )?func ' + name + '\\([\\s\\S]*?(?=\\n(?:static )?func |\\n# ══|$)').exec(src); return m ? m[0] : ''; };
  ok(tb !== '' && ['set_start', 'begin_move', 'advance', 'finish_now', 'is_busy', 'codes', 'light', 'set_art', 'step'].every((f) =>
      new RegExp('\\nfunc ' + f + '\\(').test(tb) && new RegExp('\\nfunc ' + f + '\\(').test(bview))
     && /var _at: Dictionary = \{\}/.test(tb) && !/legal|Stockfish|engine/i.test(bare3(tb)),
    '⭐ the tilted board answers every call the flat one does, and knows no chess either');
  ok(/func _tilted\(\) -> bool:\n\treturn _layout_mode == "vertical" and str\(_game\.get\("look", ""\)\) == "tilt" and not _cli\.has\("flat"\) and ResourceLoader\.exists\("res:\/\/pieces3d\/K\.glb"\)/.test(mainN)
     && /^const TILT_FROM = 7;$/m.test(bsrc.replace(/\r/g, '')) && /const roll = rolled\(o, match, m\.game\), tilt = roll\.on\.tilt && \(o\.moment \|\| \(o\.layouts \|\| LAYOUTS\)\.includes\('vertical'\)\);/.test(bsrc)
     && /tilt \? \['--rendering-method', 'forward_plus'\] : \['--rendering-method', 'gl_compatibility'\]/.test(bsrc),
    '…in the vertical cut from Game 7 on, the square and wide cuts as they were');
  /* ⚠ his "the black pieces overlap each other too much": measured, how much of each piece shows in Game 6's 23. Qg4 —
     the rooms' 54° at 1.06 hides 47% of the worst, 54° at 0.86 about a quarter (11-30; 50° since his 12-01, not measured) */
  const lens = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'pjcc-board3d.js'), 'utf8'), lensN = (n) => +((new RegExp('var ' + n + ' = ([\\d.]+);').exec(lens) || [])[1]);
  const kingT = +((/const TALL := \{[^}]*"K": ([\d.]+)/.exec(tb) || [])[1]), lensK = +((/var TALL = \{ K: ([\d.]+)/.exec(lens) || [])[1]);
  ok(num(tb, 'SIZE') > 0 && num(tb, 'SIZE') === lensN('SIZE') && kingT > 0 && kingT === lensK && Math.abs(lensN('TALLEST') - kingT * lensN('SIZE')) < 0.006
     && /pts\.append\(Vector3\(x \* 0\.78, TALL\["K"\] \* SIZE, -3\.5\)\)/.test(gdFn(tb, '_fit')),
    '⭐ one size of piece on every 3D board: the video\'s, the rooms\' and (test:board3d) the game\'s ("let\'s make everything uniform"), and each frames the king it stands (his 12-02 "King7 at 1.65")  [' + [num(tb, 'SIZE'), lensN('SIZE'), lensN('TALLEST'), kingT].join(' ') + ']');
  ok(num(tb, 'SIZE') <= 0.88 && num(tb, 'TILT') >= 48 && num(tb, 'TILT') <= 52,
    '⚠ the pieces are small enough to the squares, and the camera high enough, that they do not stand in one heap, and low enough to show their shapes (his 12-01: "tilt the board another 10%")  [' + num(tb, 'SIZE') + ' at ' + num(tb, 'TILT') + '°]');
  const rect = (n) => ((new RegExp('const ' + n + ' := Rect2\\(([^)]*)\\)').exec(tp) || [])[1] || '').split(',').map(Number);
  const clear = rect('CLEAR'), room3d = rect('BOARD'), y = (n) => num(tp, n);
  const endBox = (/Rect2\(CLEAR\.position\.x, ([\d.]+), CLEAR\.size\.x, ([\d.]+)\)/.exec(gdFn(tp, '_end')) || []).slice(1).map(Number);
  ok(clear.join() === '48,288,840,960' && y('ROWS_Y') >= 288 && y('ROWS_Y') + 2 * (y('ROW_H') + y('ROW_GAP')) <= y('BAR_Y') + 2
     && y('TALK_Y') + y('TALK_H') + 18 <= room3d[1] && /var r := Rect2\(CLEAR\.position\.x, CLEAR\.end\.y - tall, CLEAR\.size\.x, tall\)/.test(gdFn(tp, '_end'))
     && room3d[0] >= 0 && room3d[0] + room3d[2] <= 1060 && room3d[2] >= 1000 && room3d[1] + room3d[3] <= 1540,
    '⛑ every word stays inside what YouTube leaves clear of a Short (its own sheet: 288 top, 672 bottom, 48 left, 192 right): Games 1-6 had both clocks and chesswild.com under them. ⭐ The board is grown down into the room his phone shows (12-03), inside the picture, only its right bevel under the buttons, clear of "Remix this scene"  [' + room3d.join(',') + ']');
  ok(/t\.text = "chesswild\.com"/.test(tb) && /EDGE \+ RAIL \* 0\.5/.test(tb), '…and the site is inlaid in the board\'s own front edge');
  /* #3 #4 #5 #6, the beats */
  ok(/_begin\("open", OPEN_IN \+ OPEN_SLIDE \+ OPEN_OUT, \{ "lines": _game\["open"\]\.get\("lines", \[\]\), "land": OPEN_IN \+ OPEN_SLIDE \}\)/.test(mainN)
     && /\tif kind == "open":\n\t\tgoto_ply\(int\(_game\["open"\]\["ply"\]\) - 1\)/.test(mainN) && /board\.begin_move\(_moves\[int\(_game\["open"\]\["ply"\]\) - 1\], OPEN_SLIDE\)/.test(mainN)
     && /var a := clampf\(since \/ 0\.14, 0\.0, 1\.0\) if i == 1 else 1\.0/.test(tp) && num(mainN, 'OPEN_IN') + num(mainN, 'OPEN_SLIDE') <= 2,
    '⭐ #3 it opens on the big moment: his words (or the facts) on the very first frame, the move inside two seconds, then the title and the game');
  /* ⭐ his 11-30 after seeing it */
  /* ⭐ his 12-01: "everything should be straight, yes". Every yaw a shot is given, and the one caller that passes one. */
  const yaws = [...tb.matchAll(/"yaw": ([^,}]+)/g)].map((m) => m[1].trim()).filter((v) => v !== 'n.rotation.y'), straight = ['YAW', 'yaw', '90.0', '90.0 * edge_x', 'lerpf(a["yaw"]'];
  ok(num(tb, 'YAW') === 0 && yaws.length >= 5 && yaws.every((v) => straight.includes(v)) && !/\["yaw"\] =/.test(tb) && !/clear_yaw/.test(tb + mainN)
     && [...mainN.matchAll(/board\.near\(([^\n]*)\)\n/g)].every((m) => /^b, 0\.0, /.test(m[1])) && /var edge_x := 1\.0 if lean >= 0\.0 else -1\.0/.test(tb),
    '⭐ every shot is straight, the close-ups and the bow with them: the camera never stands to a corner  [' + yaws.join(' | ') + ']');
  ok(num(tb, 'SHADOW') === 0.6 && num(tb, 'CONTACT') === 1.32 && /_key\.shadow_opacity = SHADOW\n/.test(tb) && /env\.ssao_intensity = CONTACT\n/.test(tb),
    '⭐ the shadows are 40% lighter ("reduce the shadow effect by 40% on the pieces")');
  /* ⭐ HIS OWN BOARD (his 12-01), in his own wood, the right way round */
  const b3d = path.join(TB, 'board3d'), glb = fs.existsSync(path.join(b3d, 'board.glb')) ? fs.readFileSync(path.join(b3d, 'board.glb')) : null;
  const gj = glb ? JSON.parse(glb.slice(20, 20 + glb.readUInt32LE(12)).toString()) : { meshes: [], materials: [], accessors: [] };
  const span = [0, 1, 2].map((i) => { const v = gj.meshes.flatMap((m) => m.primitives.map((q) => gj.accessors[q.attributes.POSITION])); return [Math.min(...v.map((a) => a.min[i])), Math.max(...v.map((a) => a.max[i]))].map((x) => +x.toFixed(2)); });
  ok(glb && gj.materials.map((m) => m.name).sort().join() === 'BoardEdge,BoardTop' && span[0][0] === -span[0][1] && span[2].join() === span[0].join() && span[0][1] > 4.3 && Math.abs(span[1][1]) < 0.01 && span[1][0] < -0.2
     && ['wood/top.jpg', 'wood/edge.jpg', 'wood/.gdignore'].every((f) => fs.existsSync(path.join(b3d, f)))
     && /if _his_board\(\):\n\t\t_letters\(\)\n\t\treturn/.test(tb) && /Image\.load_from_file\(ProjectSettings\.globalize_path\(HIS \+ "wood\/%s\.jpg" % which\)\)/.test(tb)
     && /turn = 90 if value\(a1\) > value\(b1\) else 0/.test(fs.readFileSync(path.join(__dirname, 'blender-board.py'), 'utf8')) && /^const APPROVED = 'Chessboard5';/m.test(fs.readFileSync(path.join(__dirname, 'gen-board.js'), 'utf8').replace(/\r/g, '')),
    '⭐ it stands on the board he made, one square to a unit, his wood as he made it, a1 dark, and only the save he named  [' + JSON.stringify(span) + ']');
  ok(y('TALK_Y') - (y('BAR_Y') + y('BAR_H')) >= 28 && y('TALK_H') <= 140 && y('BAR_H') >= 40,
    '⭐ the speech box is smaller and stands clear of the scoreboard, and the eval bar is big  [' + [y('TALK_Y') - (y('BAR_Y') + y('BAR_H')), y('TALK_H'), y('BAR_H')].join(' ') + ']');
  const talk3 = gdFn(tp, '_talk');
  ok(/_panel\(ci, r, k, col, a\)/.test(talk3) && /_tag\(ci, r, c\.who\(\)\.to_upper\(\), k, col, a\)/.test(talk3) && /_fade\(col\.lerp\(Color\.WHITE, 0\.34\), a\)/.test(talk3)
     && /_box\(ci, r, k, _fade\(Color\("100e16"\)\.lerp\(col, 0\.17\)/.test(gdFn(tp, '_panel')) && /grow\(-2\.5 \* k\), _fade\(col, a\), false/.test(gdFn(tp, '_panel'))
     && /_box\(ci, Rect2\(r\.position, Vector2\(w, TAG_H\)\), k, _fade\(col, a\)\)/.test(gdFn(tp, '_tag')),
    '⭐ each commentator is their color: the box, its edge, the name\'s tag and the words ("have each commentator\'s color be a box and text")');
  const boltP = gdFn(tp, '_bolt');
  ok(/var p := c\.bolt_power\(\)/.test(boltP) && /var white := c\.bolt_white\(\)/.test(boltP) && /var core: Color = Broadcast\.BOLTS\[white\]\[0\]\n\tvar edge: Color = Broadcast\.BOLTS\[white\]\[1\]/.test(boltP)
     && /var from := r\.position\.x if white else r\.end\.x/.test(boltP) && /2\.6 \+ 5\.4 \* p\)/.test(boltP) && /int\(1\.0 \+ 5\.0 \* p\)/.test(boltP) && /12\.0 \+ 50\.0 \* p/.test(boltP)
     && /var core: Color = BOLTS\[_bolt_white\]\[0\]/.test(castN) && /var rim: Color = BOLTS\[_bolt_white\]\[1\]/.test(castN)
     && /_hear\("bolt" if cast\.bolt_white\(\) else "thunder", \{ "power": snappedf\(cast\.bolt_power\(\), 0\.01\) \}\)/.test(mainN) && /board\.struck\(cast\.bolt_power\(\), cast\.bolt_white\(\)\)/.test(mainN),
    '⭐ …white for White and black for Black, from the end of whoever gained, its thickness, its branches, its sound and the room\'s own light all the swing\'s size');
  /* ⭐ his 12-01: "too strong - let's make it less prominent and make the purple much darker. The white lightning colors are great.
     Match the prominence, of course". Measured in the picture, at full power: 14.0 (white) and 20.0 (black) before, 6.3 and 6.2 now. */
  const bolts = /static var BOLTS := \{ true: \[Color\(1\.0, 1\.0, 1\.0\), Color\(0\.62, 0\.80, 1\.0\)\], false: \[Color\(0\.02, 0\.01, 0\.05\), Color\("(\w{6})"\)\] \}/.exec(castN);
  const violet = bolts ? [0, 2, 4].map((i) => parseInt(bolts[1].slice(i, i + 2), 16) / 255) : [1, 1, 1];
  ok(bolts && violet[2] > violet[0] && violet[0] > violet[1] && violet.reduce((x, v) => x + v, 0) < 1.0 && (boltP.match(/\bwhite\b/g) || []).length === 4
     && /\(0\.40 if _flash > 0\.0 else 0\.30\) \* _flash/.test(tb),
    '⭐ the lightning is about a third as strong, black\'s purple much darker, and only their colors tell the two sides apart  [' + (bolts ? bolts[1] : 'no BOLTS') + ']');
  ok(num(mainN, 'WHY_SLIDE') >= 0.8 && num(mainN, 'WHY_HOLD') >= 0.7 && num(mainN, 'WHY_END') >= 2.4, '⭐ why resign is slow enough to follow (his 11-30)');
  ok(num(mainN, 'CAP') < 75 && num(mainN, 'GOAL') === 60 && /const EASY := \[0\.46, 0\.46\]/.test(mainN) && /const RAPID := \[0\.09, 0\.16\]/.test(mainN) && /const SLOW := \[0\.95, 1\.10\]/.test(mainN)
     && /if _tilted\(\):\n\t\t_plan_tilt\(\)\n\t\treturn\n/.test(mainN) && /for least in \[\[0\.70, 0\.92\], \[0\.55, 0\.82\]\]:\n\t\twhile not _moment\(\) and _total\(\) > CAP and \(_hurry > least\[0\] or _reads > least\[1\]\):/.test(mainN)
     && /"slow": maxf\(_hurry, 0\.9\) \}\.get\(_paces\[i\], _hurry\)/.test(mainN)
     && /if i \+ 1 == key or[^\n]*swung >= TURN[^\n]*:\n\t\treturn "slow"\n\tif i \+ 1 <= easy_to:\n\t\treturn "easy"\n\treturn "brisk" if cast\.desk\(\)\.has\(i \+ 1\) or swung >= STIR/.test(mainN),
    '⭐ the pace: slow through the opening while they talk, rapid until something happens, slow for what matters, and under 75 seconds (his 12-01)');
  ok(/func plan_words\(\) -> String:/.test(mainN) && /if _cli\.has\("plan"\):\n\t\tprint\("PLAN " \+ plan_words\(\)\)/.test(mainN) && /if \(tilt\) planned\(log, o\.layouts\);/.test(bsrc) && /if \(p\.secs > 75\)/.test(bsrc),
    '…and the machine says how long it will be before the minutes it takes to record it');
  // ⛑ 12-01: the hook had played to its move, so the video's first line was never said, in two cuts he was sent
  const reh = gdFn(mainN, '_rehearse'), began = gdFn(mainN, '_begin');
  ok(/"title":\n(?:\t\t\t[^\n]*\n)*?\t\t\t_opened = false/.test(began) && /\t\t_tick\(1\.0 \/ fps\)\n\t\tn \+= 1\n/.test(reh) && /while not _finished and/.test(reh)
     && /if had <= 0\.0:\n\t\t\tunsaid\.append\(text\)/.test(reh) && /elif had < _read\(text\) - 0\.15:\n\t\t\tshort\.append/.test(reh)
     && /in \["open", "settle", "title", "find", "why"\]:\n\t\t\tup\[int\(now\[0\]\)\] = int\(up\.get\(int\(now\[0\]\), 0\)\) \+ 1/.test(reh)
     && /var seen := _rehearse\(\)\n/.test(gdFn(mainN, 'plan_words')) && /"secs": seen\["secs"\]/.test(mainN) && /"unsaid": seen\["unsaid"\], "short": seen\["short"\]/.test(mainN)
     && /if \(p\.unsaid\.length\) throw new Error\(/.test(bsrc) && /p\.short\.forEach\(\(s\) => log\(/.test(bsrc) && /n \+= 1 \+ _whole\(float\(_slides\[i\]\)\) \+ _whole\(float\(_holds\[i\]\)\)/.test(mainN),
    '⛑ the cut is played through before it is recorded: its length to the frame, every line of his on screen and long enough to read, or nothing renders');
  ok(/static func sign_off\(game: Dictionary\) -> PackedStringArray:/.test(tp) && /Booth\.SIGN_OFF\[0\]/.test(tp) && /Booth\.SIGN_OFF\[1\]/.test(tp)
     && /str\(\(cast\.desk\(\)\[p\] as Dictionary\)\.get\("kind", ""\)\) == "end"\)/.test(mainN),
    '…his sign-off standing under the score, one after the other, and not said: said, it cost six seconds');
  /* ⭐ "then we will slow-roll all of these updates" */
  const R0 = (flags, n, match) => { const x = W.rolled(W.args(flags), match || {}, n).on; return Object.keys(x).filter((k) => x[k]).join(); };
  ok(R0([], 6) === '' && R0([], 7) === 'tilt' && R0([], 8) === 'tilt,sound,find,plate' && R0([], 9) === 'tilt,sound,find,plate,open,why,think'
     && R0([], 10) === Object.keys(W.ROLL).filter((k) => W.ROLL[k] <= 10).join() && R0([], 11) === Object.keys(W.ROLL).join() && R0(['--all'], 1) === Object.keys(W.ROLL).join()
     && R0([], 7, { roll: { sound: 7, tilt: 7, open: 0 } }) === 'tilt,sound' && R0([], 14, { roll: { open: 0 } }).split(',').indexOf('open') < 0 && R0(['--flat'], 14).split(',').indexOf('tilt') < 0
     && R0(['--tilt'], 1) === 'tilt' && /game\.show = \{ open: roll\.on\.open, find: roll\.on\.find, why: roll\.on\.why, bow: roll\.on\.bow, plate: roll\.on\.plate, think: roll\.on\.think, loop: roll\.on\.loop, taken: roll\.on\.taken,\s*thought: roll\.on\.thought, records: roll\.on\.records, checks: roll\.on\.checks \};/.test(bsrc)
     && /if not _cli\.has\("moment"\) and not bool\(show\.get\(k, true\)\):\n\t\t\t_game\.erase\(k\)/.test(mainN) && /if not bool\(_game\.get\("bow", true\)\):\n\t\treturn ""/.test(mainN)
     && /const wav = roll\.on\.sound \? soundOf\(into, voice, log, roll\.sounds\) : voice;/.test(bsrc) && /roll\.on\.sound \? soundOf\(into, null, log, roll\.sounds\) : null/.test(bsrc),
    '⭐ slow-rolled: each new thing is in from its own game on, the order he took (12-01), his match.json "roll" over it, 0 for never, --all to judge them by');
  /* ⭐ his 12-01: "REALLY slow-roll those"; 12-03, his pieces first: "The pieces sound great ... Then go" */
  const S0 = (flags, n, match) => W.rolled(W.args(flags), match || {}, n).sounds.join();
  const every = Object.keys(require('./wc-sound.js').MAKE).length, P3 = 'knock,capture,castle', off = { knock: 0, capture: 0, castle: 0 };
  ok(S0([], 7) === '' && S0([], 8) === P3 && S0([], 14) === P3 && S0(['--all'], 1) === P3 && W.FIRST.join() === P3
     && S0([], 8, { sounds: { bolt: 9 } }) === P3 && S0([], 9, { sounds: { bolt: 9 } }) === 'knock,capture,bolt,castle' && S0([], 9, { sounds: off }) === ''
     && S0(['--sounds'], 1).split(',').length === every && R0([], 9, { sounds: off }).split(',').indexOf('sound') < 0,
    '⭐ …and the sounds one by one: his pieces from Game 8 (set down, a capture, castling), no other until he says (match.json "sounds"), --sounds to hear them all  [' + every + ']');
  ok(/if not _found and _game\.has\("find"\) and _ply \+ 1 == int\(_game\["find"\]\["ply"\]\):\n\t\t\t_found = true\n\t\t\t_begin\("find", _find_secs\(\),/.test(mainN)
     && num(mainN, 'FIND_SECS') === 5 && /"FIND %s'S BEST MOVE" % \("BLACK" if/.test(tp) && /board\.option\(up, str\(opts\[up\]\["from"\]\), str\(opts\[up\]\["to"\]\)\)/.test(mainN)
     && /if int\(c\.get_meta\("option"\)\) != best:\n\t\t\tc\.visible = false/.test(tb) && /"find":\n\t\t\tboard\.options_gone\(\)\n\t\t\tboard\.ghost_end\(\)/.test(mainN)
     && /\tif _beating\(delta\):\n\t\treturn\n\tif board\.is_busy\(\):/.test(mainN) && /\tcast\.frozen = kind != "end"\n/.test(mainN)
     && /\tif frozen:\n\t\t_art\.queue_redraw\(\)\n\t\treturn\n\tif _line != "":/.test(castN),
    '⭐ #6 find Black\'s (or White\'s) best move: the board stops for five seconds, three choices on it in their own colors, no clock running, then the right one lit');
  const ghost = ['ghost_move', '_ghost_lift', '_ghost_put', '_gone', '_dim', 'ghost_end', '_arrow', 'option', 'option_told', 'options_gone', '_draw_arrow'].map((f) => gdFn(tb, f)).join('\n');
  ok(ghost.length > 1500 && !/_at\[[^\]]+\]\s*=|_at\.erase|_at\.clear|begin_move|_last =/.test(ghost) && /transparency = 0\.0/.test(gdFn(tb, 'ghost_end'))
     && /if not _whyed and not _moment\(\) and not _dive\(\) and _game\.has\("why"\) and _ply == int\(_game\["why"\]\["ply"\]\):/.test(mainN) && /"why":\n\t\t\tboard\.ghost_end\(\)/.test(mainN),
    '⭐ #5 show why: see-through pieces play the line and are gone, and the real ones never move  (a line shown is not a move made)');
  ok(/return \{ "1-0": "b", "0-1": "w", "1\/2-1\/2": "wb" \}\.get\(str\(_game\.get\("result", "\*"\)\), ""\)/.test(mainN)
     && /board\.bow\(_losers\(\)\)/.test(mainN) && /ap\.play\(ap\.get_animation_list\(\)\[0\], 0\.0\)\n\t\t\tap\.advance\(delta\)/.test(tb)
     && /ANIMATION_CALLBACK_MODE_PROCESS_MANUAL/.test(tb) && /if one == two or roll <= 0\.0:/.test(tp)
     && /if str\(c\.beat\.get\("kind", ""\)\) == "end" and float\(c\.beat\.get\("t", 0\.0\)\) >= ROLLED:\n\t\t\t\tsc = m\.get\("after", sc\)/.test(tp)
     && num(tp, 'ROLL_AT') > num(mainN, 'END_IN') - 1 && /if _ply >= _moves\.size\(\) or \(_moment\(\) and _ply >= _m_to\(\)\):\n\t\t\t_begin\("end", _end_secs\(\), /.test(mainN),
    '⭐ #4 it ends on the bow: the loser\'s pawns (after a draw, both sides\'), on the recorder\'s clock, the new score rolling in over them and nowhere sooner');
  ok(/func _end_in\(\) -> float:\n\treturn END_IN if _losers\(\) != "" else END_NO_BOW\n/.test(mainN) && num(mainN, 'END_NO_BOW') > 0 && num(mainN, 'END_NO_BOW') < num(mainN, 'END_IN')
     && /\tvar s := _end_in\(\)\n/.test(gdFn(mainN, '_end_secs')) && /_beat\.get\("next", _end_in\(\)\)/.test(mainN) && !/_beat\.get\("next", END_IN\)/.test(mainN)
     && /_begin\("end", _end_secs\(\), \{ "short": _moment\(\), "card": _end_in\(\) - 0\.1 \}\)/.test(mainN)
     && /var a := clampf\(\(t - float\(c\.beat\.get\("card", 0\.9\)\)\) \/ 0\.35, 0\.0, 1\.0\) \* fade/.test(tp),
    '⭐ his 12-02 "slim down those last few seconds": the closing waits on a bow only when somebody bows, and the result card is always up first (his "have the game end, show result", then the wrap-up)  [' + num(mainN, 'END_NO_BOW') + ' s, else ' + num(mainN, 'END_IN') + ']');
  ok(/func _moment\(\) -> bool:\n\treturn _cli\.has\("moment"\) and _game\.has\("open"\)/.test(mainN)
     && /\tcast\.mute = _moment\(\) and _ply \+ 1 != _heard\(\)\n/.test(mainN) && /if not said\.is_empty\(\) and not mute:/.test(castN)
     && /if _moment\(\) and _ply < _moves\.size\(\):\n\t\t\t\t_jump\(_moves\.size\(\)\)/.test(mainN)
     && /if \(tilt && roll\.on\.moment && game\.open && M\.keyPly\(game\)\) \{/.test(bsrc) && /record\('vertical', into, log, true, 'moment'\)/.test(bsrc),
    '⭐ #8 the second Short: the opening, the choice, the move and the bow, and no line flashing past but the answer\'s (his 12-09: the rest of the game too, rapid)');
  /* ⭐ HIS 12-01 PICKS OF MY TEN (#5 #6 #7 built, #4 with "I go by the name McPuppy", #10 set up) */
  const plan = gdFn(mainN, '_plan_tilt'), lay = gdFn(mainN, '_lay');
  ok(num(mainN, 'THINK_SECS') >= 1.0 && num(mainN, 'THINKS') >= 1 && /int\(sp\) >= Booth\.LONG_THINK and not _rapid\(i\)/.test(plan)
     && /for i in _thinks:\n\t\t_holds\[i - 1\] = float\(_holds\[i - 1\]\) \+ THINK_SECS/.test(lay)
     && /while not _moment\(\) and _total\(\) > CAP and _thinks\.size\(\) > 1:\n\t\t_thinks\.pop_back\(\)/.test(plan)
     && /_landed\(_ply - 1\)\n\t\t\t_creep\(\)/.test(mainN) && /board\.crept\(/.test(gdFn(mainN, '_creep')) && /func crept\(white: bool\) -> Dictionary:\n\tvar s := pushed\(/.test(tb)
     && /"spent"\]\)\),\n\t\t\t\t"secs": maxf\(hold \+ slide - GameClock\.PRESS_LAG/.test(castN),
    '⭐ #7 a long think, felt: the hold before it grows, the clock runs its real minutes down over it, the camera creeps in straight, and his 75 seconds win over a second one');
  ok(/while b < _moves\.size\(\) and str\(\(_moves\[b\] as Dictionary\)\.get\("cls", ""\)\) == "book":/.test(plan) && /if _ply == _plate_at:\n\t\t\t\t_put_plate\(str\(_game\.get\("opening", ""\)\), false\)/.test(mainN)
     && num(tp, 'PLATE_Y') >= num(tp, 'TALK_Y') + num(tp, 'TALK_H') && /const CLEAR := Rect2\(48\.0, 288\.0, 840\.0, 960\.0\)/.test(tp) && num(tp, 'PLATE_Y') + num(tp, 'PLATE_H') <= 288 + 960
     && /if c\.plate_a > 0\.0 and kind == "":\n\t\t_plate\(c, ci, k\)/.test(tp) && /if not _beat\.is_empty\(\) or _plate_t >= PLATE_SECS:/.test(gdFn(mainN, '_plate')),
    '⭐ #6 the opening\'s name on its own plate once the book runs out, under the line being said, gone for any beat');
  /* ⭐ his 12-03: "captured pieces (#1) for the extra space", the room "Remix this scene" leaves, measured on his phone */
  ok(/\tif m\.get\("capture"\) != null:\n\t\t\(_taken\[side\] as Array\)\.append\(str\(\(m\["capture"\] as Dictionary\)\.get\("piece", ""\)\)\)/.test(gdFn(castN, '_apply'))
     && /_made\[side\] = int\(_made\[side\]\) \+ int\(WORTH\.get\(str\(m\["promo"\]\)\.to_lower\(\), 1\)\) - 1/.test(gdFn(castN, '_apply'))
     && /\t_taken = \{ "w": \[\], "b": \[\] \}\n\t_made = \{ "w": 0, "b": 0 \}/.test(gdFn(castN, 'reset'))
     && /const WORTH := \{ "p": 1, "n": 3, "b": 3, "r": 5, "q": 9, "k": 0 \}/.test(castN) && /return _worth\(side\) - _worth\(GameClock\.other\(side\)\)/.test(castN)
     && /if c\.tray and c\.tray_a > 0\.0:\n\t\t\t_tray\(c, ci, k, chrome \* c\.tray_a\)/.test(tp) && /"res:\/\/pieces2d\/%s%s\.png"/.test(tp)
     && /strip\.bg_color = _fade\(TRAY_STRIPS\[0 if str\(got\[0\]\) == str\(got\[0\]\)\.to_lower\(\) else 1\], 0\.95 \* a\)/.test(gdFn(tp, '_tray')) && /\n\t\tci\.draw_style_box\(strip, Rect2\(/.test(gdFn(tp, '_tray'))
     && num(tp, 'TRAY_Y') + num(tp, 'TRAY_H') <= 1564 && num(tp, 'TRAY_END') <= 965 - 12 && num(tp, 'TRAY_X') >= 0 && num(tp, 'TRAY_MID') > num(tp, 'TRAY_X')
     && /\tboard\.step\(delta\)\n\t_tray\(delta\)\n/.test(mainN) && /var clear: bool = rest <= TiltPaint\.TRAY_Y and board\.front_y\(\) <= rest \+ TRAY_GAP/.test(gdFn(mainN, '_tray'))
     && /\tcast\.tray = _shows\("taken"\)\n/.test(gdFn(mainN, 'reset')) && /"tray": seen\["tray"\]/.test(mainN)
     && /func front_y\(s: Dictionary = \{\}\) -> float:/.test(tb) && /Vector3\(x, -deep, front\) - eye\.origin/.test(gdFn(tb, 'front_y')) && /cam\.transform = _where\(s\)/.test(gdFn(tb, '_pose'))
     && 'taken' in W.ROLL && /if \(p\.tray === 0\) throw new Error\(/.test(bsrc),
    '⭐ the captured pieces under the board (his 12-03): what each side took by its name, "+N" by whoever is ahead, his flat pieces on a strip of the other color ("the black rook was a bit ambiguous"); in the room his phone leaves (above "Remix this scene" from y 1564, left of the buttons from x 965); out of a close shot\'s way; a board resting over them stops the render  [' + ['TRAY_Y', 'TRAY_H', 'TRAY_END'].map((n) => num(tp, n)).join(' ') + ']');
  /* ⭐ his 12-03 recap picks #6 #8 #10 */
  ok(/_thought\[side\] = \[int\(round\(float\(spent\) \/ 60\.0\)\), 0\.0\] if thought and spent != null and int\(spent\) >= THOUGHT_FROM else \[0, -1\.0\]/.test(gdFn(castN, 'land'))
     && num(castN, 'THOUGHT_FROM') === 600 && /var words := "%d MIN" % int\(tag\[0\]\)/.test(gdFn(tp, '_rows')) && /if pill\.position\.x > said:/.test(gdFn(tp, '_rows'))
     && /\tcast\.thought = _shows\("thought"\)\n/.test(gdFn(mainN, 'reset')),
    '⭐ #6 a think of ten minutes or more shows its minutes beside that player\'s last move, never over the name and score  [from ' + num(castN, 'THOUGHT_FROM') + ' s]');
  ok(/if _shows\("checks"\):\n\t\tboard\.check\("" if board\.is_busy\(\) or str\(_beat\.get\("kind", ""\)\) in \["loop", "why"\] else _checked\(\)\)/.test(gdFn(mainN, '_light'))
     && /var king := "k" if str\(\(_moves\[_ply - 1\] as Dictionary\)\.get\("side", "w"\)\) == "w" else "K"/.test(gdFn(mainN, '_checked'))
     && /if _check != "":\n\t\t_quad\(_check, Color\(CHECK, /.test(gdFn(tb, '_paint_marks')),
    '⭐ #10 the king a move checks glows red under it once the move lands, gone while the next one slides');
  {
    const mv = (san, o) => Object.assign({ san, to: '', capture: null, promo: null, spent: 60, clock: 3000 }, o || {});
    const before = [{ moves: [mv('e4', { spent: 900, clock: 700 }), mv('e5'), mv('Nf3'), mv('Nc6')] }];
    const now = { moves: [mv('c4'), mv('c5'), mv('Nc3', { spent: 1500 }), mv('O-O-O'), mv('exd6', { to: 'd6', capture: { sq: 'd5' } }),
      mv('b1=Q', { promo: 'Q', clock: 90 }), mv('Kh1'), mv('Kh8')] };
    const r = W.records(now, before), same = W.records({ moves: [mv('e4'), mv('e5'), mv('d4'), mv('d5')] }, before);
    ok(r.map((x) => x.ply + ' ' + x.text).join(' | ') === '1 First 1. c4 of the match | 3 Longest think of the match: 25 minutes | 6 Lowest clock of the match: 1:30'
       && !same.length && !W.records(now, []).length && !W.records({ moves: [mv('e4'), mv('e5'), mv('d4'), mv('O-O-O')] }, before).length
       && /if _records\.has\(_ply\):\n\t\t\t\t_put_plate\(str\(_records\[_ply\]\), true\)/.test(mainN)
       && /Broadcast\.STYLE\["ink"\] if c\.plate_record else Broadcast\.STYLE\["gold"\]/.test(gdFn(tp, '_plate')),
      '⭐ #8 match records, facts against the earlier games, the three that tell most, never on the last two moves; nothing in Game 1  [' + r.map((x) => x.text).join(' · ') + ']');
  }
  ok(/_first = \{ "shot": board\.now\(\), "pieces": _pieces_now\(\),/.test(gdFn(mainN, 'reset')) && /"end":\n\t\t\t_begin\("loop", LOOP_SECS/.test(mainN) && /return _shows\("loop"\) and not _first\.is_empty\(\)/.test(gdFn(mainN, '_loops'))
     && /board\.mark\(_first\.get\("last", \[\]\)\)/.test(mainN)
     && /board\.morph\(_first\.get\("pieces", \[\]\), secs \* 0\.72\)\n\t\t\tboard\.go\(_first\["shot"\], secs - 0\.1\)/.test(mainN) && /if _shows\("loop"\):\n\t\ts \+= LOOP_SECS/.test(gdFn(mainN, '_beat_secs'))
     && /_bows = _bows\.filter/.test(gdFn(tb, 'morph')) && /ap\.play_backwards\(/.test(gdFn(tb, 'morph')) && /_unfade = _fading\.duplicate\(\)/.test(gdFn(tb, 'morph'))
     && /\(t - float\(c\.beat\["secs"\]\) \+ 0\.35\) \/ 0\.3/.test(gdFn(tp, '_loop')),
    '⭐ #5 the Short loops: the pieces go back to the first frame (taken ones grow back, the bow stands up), the camera to its first shot, and the first words come back');
  ok(/func _beat_over\(\) -> void:\n\tvar kind := str\(_beat\["kind"\]\)\n(?:\t#[^\n]*\n)*\tif kind == "loop" or \(kind == "end" and not _loops\(\)\):\n\t\t_finished = true\n\t\t_playing = false\n\t\treturn\n\t_beat = \{\}/.test(mainN)
     && /var s := \(SETTLE if _moment\(\) or _dive\(\) else _title_secs\(\)\) \+ _end_secs\(\)/.test(mainN),
    '⚠ the video\'s last frame is its last beat\'s: cleared first, it lost the end card and showed the old score (12-01), and the plan counts the title as it runs');
  {
    const at = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcshop')), G0 = { moves: [{ san: 'e4' }, { san: 'c5' }] };
    fs.writeFileSync(path.join(at, 'desk.txt'), 'workshop K\n');
    const good = W.deskIn(at, G0, () => {}).workshop;
    fs.writeFileSync(path.join(at, 'desk.txt'), 'workshop X\n');
    let bad = '';
    try { W.deskIn(at, G0, () => {}); } catch (e) { bad = e.message; }
    fs.rmSync(at, { recursive: true, force: true });
    ok(good === 'K' && /workshop takes one piece/.test(bad) && /const CREDIT := "Made by McPuppy"/.test(tp) && /if c\.beat\.has\("shop"\):\n\t\t_tagline\(ci, CREDIT, CREDIT_Y,/.test(tp) && num(tp, 'CREDIT_Y') < num(tp, 'PLATE_Y')
       && /board\.spin\(shop, secs - SHOP_BACK\)/.test(mainN) && /return maxf\(s, SHOP_SECS\) if _shop_square\(\) != "" else s/.test(mainN),
      '⭐ #4 from the workshop: his "workshop K" turns the new piece behind the title, "Made by McPuppy" under it  [' + good + ']');
  }
  ok(W.gamesIn('1-3,5').join() === '1,2,3,5' && typeof W.finale === 'function' && /if n <= 0 or _cli\.has\("finale"\) or _cli\.has\("dive"\):/.test(gdFn(mainN, '_record_said'))
     && /if _cli\.has\("finale"\) and _cli\.has\("moment"\):\n\t\t_game\.erase\("find"\)/.test(mainN) && /game\.match\.next = n === last \? WCS\.nextGame\(game\.match\) : 0;\n    game\.puzzle = false;/.test(bsrc)
     && /record\('vertical', into, log, true, 'moment', \['--finale=' \+ which\]\)/.test(bsrc) && /'-f', 'concat', '-safe', '0'/.test(bsrc),
    '⭐ #10 the whole match: each game\'s deciding moment back to back, no game\'s own ledger, puzzle or predictions touched');
  ok(/const over = n === last && !WCS\.nextGame\(game\.match\);/.test(bsrc) && /over \? 'last' : ''/.test(bsrc)
     && require('./wc-site.js').nextGame({ game: 11, games: 14, after: [6, 5] }) === 12
     && require('./wc-site.js').nextGame({ game: 12, games: 14, after: [7.5, 4.5] }) === 0,
    '⭐ the match so far (his 12-07 rest day): FINAL SCORE only once no game is left; mid-match the last card says MATCH SCORE');
  {
    // ⭐ his 12-07 "option A": each part's big move lands with his own sound, loud; every other event untouched
    const at = fs.mkdtempSync(path.join(require('os').tmpdir(), 'hit-')), f = path.join(at, 'sounds.json');
    const hear = (m) => {
      fs.writeFileSync(f, JSON.stringify({ fps: 30, frames: 90, events: [{ kind: 'open', t: 0 }, { kind: 'hit', t: 1.733 }, { kind: 'bow', t: 3.2 }] }));
      W.heardHit(at, { marks: true, open: { ply: 1 }, moves: [m] });
      return JSON.parse(fs.readFileSync(f, 'utf8')).events;
    };
    const take = hear({ side: 'b', to: 'e4', capture: { sq: 'e4', piece: 'P' }, rook: null, check: true, cls: 'blunder', spent: 20 });
    const quiet = hear({ side: 'w', to: 'c4', capture: null, rook: null, cls: 'best' })[1];
    const castle = hear({ side: 'w', to: 'g1', capture: null, rook: { from: 'h1', to: 'f1' } })[1];
    fs.rmSync(at, { recursive: true, force: true });
    ok(take.map((e) => e.kind).join() === 'open,capture,bow' && take[1].t === 1.733 && take[1].slow === true && take[1].book === false
       && take[1].turn === true && take[1].check === true && Math.abs(take[1].x - 1 / 7) < 1e-9 && take[1].side === 'b'
       && quiet.kind === 'knock' && quiet.turn === false && Math.abs(quiet.x + 3 / 7) < 1e-9 && castle.kind === 'castle'
       && /\n    heardHit\(into, game\);\n    joinSound\(into, mp4,/.test(bsrc),
      '⭐ the match so far: each big move lands with his knock, clank or castling, loud (his 12-07 "option A"; it was silent)');
  }
  {
    // ⭐ his 12-07 "make a WCC folder, then further organize shorts from longs"
    const base = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcc-')), g = { white_short: 'Sindarov', black_short: 'Gukesh' };
    const dir = W.folderOf(g, 11, { out: base });
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ['game-11-vertical.mp4', 'game-11-moment.mp4', 'game-11-wide.mp4', 'game-11-square.mp4', 'thumb-vertical.png',
      'thumb-square.png', 'thumb-wide.png', 'thumbnail.png', 'youtube.txt', 'youtube-find.txt', 'desk.txt', 'puzzle.json']) fs.writeFileSync(path.join(dir, f), f);
    W.fileCuts(g, 11, dir, base, () => {}, path.join(base, 'To Post'));
    const list = (d) => fs.existsSync(path.join(base, d)) ? fs.readdirSync(path.join(base, d)).sort().join(' | ') : '';
    const shorts = list('Shorts'), longs = list('Longs'), left = list(path.join('Game Files', 'Game 11 - Sindarov vs Gukesh')), outbox = list('To Post');
    const day = (k) => { const d = new Date(Date.now() + k * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const said = (f) => fs.existsSync(path.join(base, f)) ? fs.readFileSync(path.join(base, f), 'utf8') : '(none)';
    const texts = [said('Shorts/Game 11 - Find the Move.txt'), said('To Post/' + day(1) + ' Game 11 - Find the Move.txt'),
      said('Shorts/Game 11 - Sindarov vs Gukesh.txt'), said('Longs/Game 11 - Sindarov vs Gukesh.txt')].join(' | ');
    fs.rmSync(base, { recursive: true, force: true });
    eq(texts, 'youtube-find.txt | youtube-find.txt | youtube.txt | youtube.txt',
      '⭐ the Find the Move posts with its own text, in Shorts/ and To Post (his 12-09); every other cut with the recap\'s');
    eq([shorts, longs, left].join(' // '), 'Game 11 - Find the Move.mp4 | Game 11 - Find the Move.txt | Game 11 - Sindarov vs Gukesh (square).mp4 | Game 11 - Sindarov vs Gukesh (square).png'
      + ' | Game 11 - Sindarov vs Gukesh (square).txt | Game 11 - Sindarov vs Gukesh.mp4 | Game 11 - Sindarov vs Gukesh.png | Game 11 - Sindarov vs Gukesh.txt'
      + ' // Game 11 - Sindarov vs Gukesh.mp4 | Game 11 - Sindarov vs Gukesh.png | Game 11 - Sindarov vs Gukesh.txt // desk.txt | puzzle.json | thumb-wide.png',
      '⭐ WCC/ (his 12-07): each cut goes to Shorts/ or Longs/ under the game\'s name with its thumbnail and text; his lines and the puzzle stay in Game Files/');
    eq(outbox, [day(0) + ' Game 11 - Sindarov vs Gukesh.mp4', day(0) + ' Game 11 - Sindarov vs Gukesh.png', day(0) + ' Game 11 - Sindarov vs Gukesh.txt',
      day(1) + ' Game 11 - Find the Move.mp4', day(1) + ' Game 11 - Find the Move.txt'].join(' | '),
      '⭐ To Post (his 12-07 outbox): the Short under today\'s date, its Find the Move under tomorrow\'s, each with its text; no square, no wide');
    ok(/      await WCS\.thumbnail\(game, dir, log\);\n    \}\n  \}\n  if \(o\.render\) fileCuts\(game, m\.game, dir, o\.out \|\| VIDEOS, log, TO_POST\);\n/.test(bsrc)
       && /const TO_POST = process\.env\.WC_TO_POST \|\| \(process\.env\.WC_OUT \? '' : /.test(bsrc) && /\n  if \(TO_POST\) outbox\(\[mp4\], TO_POST, 0, log\);\n/.test(bsrc)
       && /\n  const to = path\.join\(o\.out \|\| VIDEOS, frames \/ FPS > 180 \? 'Longs' : 'Shorts'\);\n/.test(bsrc),
      '…a render files its own cuts once its text and thumbnail are written, and the whole match goes to Shorts/ under 3 minutes');
  }
  ok(/var told := c\.beat\.has\("told"\)/.test(gdFn(tp, '_find')) && /\tif out:/.test(gdFn(tp, '_find'))
     && /ci\.draw_line\(\(b\.position \+ p\) \* k, \(b\.end - p\) \* k, _fade\(red, a\), 8\.0 \* k, true\)/.test(gdFn(tp, '_find'))
     && /var k := "g" \+ tint if TINTS\.has\(tint\) else "gw" if white else "gb"/.test(gdFn(tb, '_ghost_skin')) && /_ghost_put\(code, a, b, tint\)/.test(gdFn(tb, 'ghost_move'))
     && /"red": \[Color\(1\.0, 0\.30, 0\.28, 0\.78\)/.test(tb),
    '⭐ his 12-09 "x\'s or red transparent light": a wrong choice is crossed out in red, and its own move is a red see-through piece');
  ok(/"gold": \[Color\(/.test(tb) && /_draw_arrow\(a, b, TINTS\[tint\]\[2\] if TINTS\.has\(tint\)/.test(gdFn(tb, '_arrow'))
     && /if c\.beat\.has\("yes_told"\):\n\t\t\t_left\(ci, face\("bold"\), str\(Y\["text"\]\), [^\n]*_fade\(gold, a\)/.test(gdFn(tp, '_find'))
     && /\t\t\tif c\.line\(\) != "":\n\t\t\t\t_talk\(c, ci, k\)\n\t\t\telif c\.later != "":\n\t\t\t\t_later\(c, ci, k\)/.test(tp)
     && /_tag\(ci, r, "IN THE GAME", k, col, a\)/.test(gdFn(tp, '_later')) && /_body\(ci, c\.later, /.test(gdFn(tp, '_later'))
     && /var later := ""/.test(castN) && /\tcast\.later = ""\n\tcast\.later_t = 0\.0\n/.test(gdFn(mainN, 'reset')) && !/later/.test(gdFn(castN, 'reset')),
    '⭐ his 12-09 "play out the correct scenario ... then give the result": the right one\'s move is a gold see-through piece and why it works is in gold; IN THE GAME stands over the rest of the game, only where nobody is speaking, and a jump to the last of it keeps it up');
  /* ⭐ HIS 12-02 GO ON #1 AND #2 */
  const rimL = num(tb, 'RIM_LAYER');
  ok(rimL > 1 && (rimL & (rimL - 1)) === 0 && /edge\.light_cull_mask = RIM_LAYER\n/.test(gdFn(tb, '_stage')) && /edge\.light_energy = BLACK_RIM\n/.test(gdFn(tb, '_stage'))
     && /\(mi as MeshInstance3D\)\.layers = 1 if white else 1 \| RIM_LAYER\n/.test(gdFn(tb, '_make')) && /\(mi as MeshInstance3D\)\.layers = 1\n/.test(gdFn(tb, '_ghost_put')),
    '⭐ #1 the black set\'s own light reaches the black pieces and nothing else: not the white set, the wood, or a line\'s see-through pieces');
  {
    const lu = fs.readFileSync(path.join(__dirname, 'wc-lineup.js'), 'utf8'), lg = fs.readFileSync(path.join(__dirname, 'wc-lineup.gd'), 'utf8');
    const rows = JSON.parse((/const ROWS := (\[.*\])\n/.exec(lg) || [0, '[]'])[1]);
    // every piece of each set once on a light square and once on a dark one (a1 is dark: file + rank odd)
    const both = rows.length === 4 && [true, false].every((w) => [0, 1, 2, 3, 4, 5].every((i) => new Set(rows.filter((r) => r[1] === w)
      .map((r) => ('abcdefgh'.indexOf(r[0][0]) + i + +r[0].slice(1)) % 2)).size === 2)) && rows.every((r) => 'abcdefgh'.indexOf(r[0][0]) + 5 <= 7);
    ok(both && /board\.place\(TiltPaint\.BOARD, Vector2\(1080\.0, 1920\.0\)\)/.test(lg) && /root\.content_scale_size = Vector2i\(1080, 1920\)/.test(lg)
       && /fs\.cpSync\(BOARD, COPY, /.test(lu) && /if \(!project\.includes\('config\/name="chesswild board lineup"'\)\) throw/.test(lu) && !/(writeFileSync|copyFileSync|rmSync)\([^;]*\bBOARD\b/.test(lu)
       && /path\.join\(GAME, 'tests', 'blender_glb\.py'\)/.test(lu) && ['HEIGHT', 'TURN', 'OUTWARD', 'APPROVED'].every((t) => new RegExp('const ' + t + " = table\\('" + t + "'\\);").test(lu)),
      '⭐ #2 the line-up: each piece on a light square and a dark one, under the video\'s own camera, exported as shipping would, in a copy of the board');
  }
  /* ⚠ 0.48 s to write a frame of it as a PNG, five times what it takes to draw */
  ok(/OS\.execute_with_pipe\("ffmpeg", \["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24"/.test(mainN) && /pipe\.store_buffer\(img\.get_data\(\)\)/.test(mainN)
     && /while OS\.is_process_running\(int\(ff\["pid"\]\)\):/.test(mainN) && /'-c:v', 'copy'/.test(bsrc),
    '⚠ the tilted cut goes straight into ffmpeg, its sound laid beside it and nothing encoded twice');
  /* ⚠ A SHORT VOICE-OVER MUST NOT CHOP THE VIDEO: three seconds of picture, one of voice */
  {
    const at = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wcjoin')), ff = (...a) => require('child_process').execFileSync('ffmpeg', ['-y', '-v', 'error'].concat(a));
    ff('-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=30:d=3', '-pix_fmt', 'yuv420p', path.join(at, 'video.mp4'));
    ff('-f', 'lavfi', '-i', 'sine=440:d=1', path.join(at, 'voice.wav'));
    const secs = (f) => +require('child_process').execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
    W.joinSound(at, path.join(at, 'out.mp4'), path.join(at, 'voice.wav'));
    W.joinSound(at, path.join(at, 'none.mp4'), null);
    const got = [secs(path.join(at, 'out.mp4')), secs(path.join(at, 'none.mp4'))];
    fs.rmSync(at, { recursive: true, force: true });
    ok(got.every((s) => Math.abs(s - 3) < 0.1), '⚠ …and a voice shorter than the video does not chop it  [' + got.map((s) => s.toFixed(2)).join(' ') + ']');
  }
  ok(/"find":\n\t\t\tcast\.hush\(\)/.test(mainN) && /board\.go\(board\.over\(on\), 0\.6\)\n\t\t\tcast\.hush\(\)\n/.test(mainN)
     && /if int\(s\) <= p:\n\t\t\t\ta = int\(s\)/.test(mainN) && /if gap < line\.call\(a\):\n\t\t\t_holds\[p - 1\] \+= line\.call\(a\) - gap/.test(mainN),
    '⚠ the line before a freeze is read, however many moves back it was said, then gone: it came back for a moment after');
  ok(/\t\t\tcast\.land\(_ply, _wait, _slide_of\(_ply\)\)\n\t\t\t_landed\(_ply - 1\)\n/.test(mainN) && /\tfor side in cast\.hits:\n\t\t_hear\("press", \{ "fast": _ply > 0 and _slide_of\(_ply - 1\) < 0\.2, "x": -0\.6 if side == "w" else 0\.6 \}\)\n\tcast\.hits\.clear\(\)/.test(mainN) && /\t\thits\.append\(hit\)\n/.test(castN)
     && /"t": snappedf\(_t_rec, 0\.001\)/.test(mainN) && /dir\.path_join\("sounds\.json"\)/.test(mainN)
     && [...new Set([...mainN.matchAll(/_hear\("(\w+)"/g)].map((m) => m[1]))].every((k) => typeof require('./wc-sound.js').MAKE[k] === 'function'),
    '⭐ #2 every landing, capture and press is written down as it is recorded, at its own time, and there is a sound for each');
  ok(/"book": cls == "book", "spent": -1 if spent == null else int\(spent\),/.test(mainN)
     && /"turn": bool\(_game\.get\("marks", false\)\) and \(cls in \["blunder", "mistake"\] or \(cls == "best" and was in \["blunder", "mistake"\]\)\) \}\)/.test(mainN)
     && /var was := str\(\(_moves\[i - 1\] as Dictionary\)\.get\("cls", ""\)\) if i > 0 else ""/.test(mainN),
    '⭐ …and each landing says what the mix weighs it by (his 12-03): an opening book move, the seconds thought on it, a graded mistake or the move punishing it');
  const same = ['K', 'Q', 'B', 'N', 'R', 'P'].filter((L) => {
    const a = path.join(TB, 'pieces3d', L + '.glb'), b = path.join(__dirname, '..', 'assets', 'models', 'pieces3d', L + '.glb');
    return !fs.existsSync(a) || !fs.readFileSync(a).equals(fs.readFileSync(b));
  });
  ok(same.length === 0 && ['Poppins-600-latin.woff2', 'Poppins-800-latin.woff2'].every((f) => fs.existsSync(path.join(TB, 'fonts', f)))
     && fs.existsSync(path.join(TB, 'wood.gdshader')) && !/sampler2D/.test(lf('wood.gdshader')),
    '…on his own six models, byte for byte the site\'s, in the site\'s own typeface, on wood drawn from nothing  [' + (same.join(' ') || 'all six') + ']');
} else ok(false, 'the tournament board mirror is missing its new scripts');

(async () => {
  await MOMENTS;
  /* ⭐ A FEW HOLES ARE PATCHED: 2024 Game 7 is missing one eval. It keeps the broadcast's grades. */
  const g7 = await G.gradeWithEngine(G.convert(WC[6]), 300);
  eq(g7.graded_by, 'broadcast evals, 1 filled locally', 'Game 7 fills its one missing eval and keeps the rest');
  ok(g7.marks === true && g7.moves.some((m) => m.cls === 'mistake'), '…and keeps its grades');
  console.log('  ' + pass + ' passed, ' + fail + ' failed');
  if (fail) { console.log('RESULT: FAIL'); process.exit(1); }
  console.log('RESULT: PASS (' + pass + ' checks)');
  process.exit(0);
})();
