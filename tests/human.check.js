/* =============================================================================
 * THEY PLAY LIKE PEOPLE — `npm run test:human`
 * -----------------------------------------------------------------------------
 * ⭐ his 12-10: "Yes, do all five of these… We want to get this right." Measured on real Lichess rapid games
 * (tests/gen-human-pool.js → human-eval.js → sim-human.js), held here:
 *   1. ITS OWN READ: a negamax move carries `evalCp`, its score without the noise. None did, so Auston's dial, which
 *      reads nothing else, never moved from 09-13 to 12-10.
 *   2. WHAT A PERSON DOES NOT SEE: some replies go unseen, people's weights (a recapture seen, a quiet reply not),
 *      never while a take-back is owed.
 *   3. FROM 1000 A LOST GAME IS RESIGNED, A DEAD ONE OFFERED: verdictForElo, people's chances per move.
 *   4. A FAVORITE IDEA, NEVER UNDOING: a plan its seed picks, seven moves at a time, overrated by `idea` cp (people
 *      at the 1000's level move the same piece 20% of the time, the bot without one 26%); `undo` cp against taking
 *      its own last move back, 50 for a seat with no blind spots (a depth-2 search with nothing unseen rocks).
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const AI = require(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'));
const AD = require(path.join(ROOT, 'assets/js/pjcc-adapt.js'));
const ENG_SRC = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-gauntlet-engine.js'), 'utf8');
const PARK = fs.readFileSync(path.join(ROOT, 'games/park-tables/index.html'), 'utf8').replace(/\r\n/g, '\n');
const GAUNT = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_gauntlet.html'), 'utf8').replace(/\r\n/g, '\n');
const AI_SRC = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'), 'utf8');
const POOL = require(path.join(ROOT, 'tests/fixtures/takeback-pool.json')).pool;

let pass = 0, fail = 0;
const results = [];
function check(name, cond, detail) {
  if (cond) { pass++; results.push('  ✓ ' + name + (detail ? '   ' + detail : '')); }
  else { fail++; results.push('  ✗ ' + name + (detail ? '   ' + detail : '')); }
}
const section = (t) => results.push('\n=== ' + t + ' ===');
const dice = (a) => function () {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const box = { PJCCChess: C, PJCCChessAI: AI, setTimeout, clearTimeout, Promise, Math, Date };
box.self = box;
vm.createContext(box);
vm.runInContext(ENG_SRC, box);
const ENG = box.PJCCGauntletEngine;
const realRandom = Math.random;

(async () => {
  /* ── 1. ITS OWN READ ─────────────────────────────────────────────────────── */
  section('1. ITS OWN READ: every searched negamax move carries its score, without the noise');
  const quiet = POOL.slice(0, 60).map((p) => C.parseFEN(p.fen));
  let scored = 0, worst = 0;
  for (let i = 0; i < quiet.length; i++) {
    const base = { depth: 3, mat: 1, pst: 1, noise: 0, trades: true, timeMs: 60000 };
    const a = AI.bestMove(quiet[i], base);
    Math.random = dice(i + 1);
    const b = AI.bestMove(quiet[i], Object.assign({}, base, { noise: 400 }));
    Math.random = realRandom;
    if (typeof a.evalCp === 'number' && typeof b.evalCp === 'number') { scored++; worst = Math.max(worst, Math.abs(a.evalCp - b.evalCp)); }
  }
  check('a depth-3 think scores its position, 60 of 60', scored === 60, scored + ' scored');
  check('…and its misjudgment stays out of the score: noise 400 against none, within the 25cp it proves to', worst <= 25, 'worst ' + worst + 'cp');
  const m1 = AI.bestMove(C.parseFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'), { depth: 2, noise: 0, timeMs: 60000 });
  check('a mate it can play reads +1500, folded as the bridge folds Stockfish\'s', m1 && m1.evalCp === 1500, m1 && m1.evalCp);
  // a real one (Lichess rapid, move 32): five replies, every one mated, Stockfish says, within three
  const doomed = AI.bestMove(C.parseFEN('8/7p/3Q4/8/4P1k1/8/1Q3PPP/R4RK1 b - - 0 32'), { depth: 3, noise: 0, timeMs: 60000 });
  check('…and a position mated whatever it plays reads -1500', doomed && doomed.evalCp === -1500, doomed && doomed.evalCp);
  const forced = C.parseFEN('k7/8/8/8/p7/8/P4q2/7K w - - 0 1');
  const only = AI.bestMove(forced, { depth: 3, noise: 0, timeMs: 60000 });
  check('a move it never thought about carries none: one legal move is not a read, and "absent" is not "level"',
    C.legalMoves(forced).length === 1 && only && only.evalCp === undefined);
  const viaBridge = await ENG.move(C.parseFEN(C.START_FEN), { persona: ENG.personaForElo(900), negamax: true, movetime: 600 });
  check('the bridge hands the negamax\'s score on, where the Park Tables read it', viaBridge && typeof viaBridge.evalCp === 'number', viaBridge && viaBridge.evalCp);
  /* ⛑ Auston's dial, as the Park Tables drive it: her level picks the persona, the move's score turns the dial */
  const dial = AD.create({ seed: 900 });
  let S = C.parseFEN(C.START_FEN), noted = 0;
  Math.random = dice(77);
  for (let ply = 0; ply < 30 && S; ply++) {
    const p = ENG.personaForElo(dial.level()); p.timeMs = 600;
    const mv = await ENG.move(S, { persona: p, negamax: true, movetime: 600 });
    if (!mv) break;
    if (typeof mv.evalCp === 'number') noted++;
    dial.note(mv.evalCp);
    S = C.makeMove(S, mv);
  }
  Math.random = realRandom;
  check('⛑ Auston\'s dial is fed: her negamax moves carry the score it moves on', noted >= 20 && dial.moves() >= 20, noted + ' of 30 scored, ' + dial.moves() + ' noted');

  /* ── 2. WHAT A PERSON DOES NOT SEE ───────────────────────────────────────── */
  section('2. WHAT A PERSON DOES NOT SEE: replies it misses, the people\'s way');
  // her pawn on c5 hits the queen: leaving it is a capture elsewhere (people miss 0.84), never a recapture
  const hit = C.parseFEN('rnbqkbnr/p2ppppp/1p6/2p5/3Q4/8/PPP1PPPP/RNB1KBNR w KQkq - 0 4');
  const leaves = (blind, n, seed) => {
    let k = 0;
    for (let i = 0; i < n; i++) {
      Math.random = dice(seed + i);
      const mv = AI.bestMove(hit, { depth: 2, noise: 0, blind, timeMs: 60000 });
      if (mv.from !== C.sqFromName('d4')) k++;
    }
    Math.random = realRandom;
    return k;
  };
  const sighted = leaves(0, 60, 1000), half = leaves(0.3, 120, 2000);
  check('sighted, it never leaves its queen to a pawn', sighted === 0, sighted + '/60');
  check('blind, it sometimes does, as a person does', half >= 8 && half <= 60, half + '/120 at blind 0.3');
  // a trade it is owed is searched with full sight (his 12-10 take-back rule): 1.e4 d5 2.exd5, Black to move
  let S2 = C.parseFEN(C.START_FEN);
  for (const u of ['e2e4', 'd7d5', 'e4d5']) S2 = C.makeMove(S2, C.findMove(S2, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4))));
  let back = 0;
  for (let i = 0; i < 60; i++) {
    Math.random = dice(3000 + i);
    const mv = AI.bestMove(S2, { depth: 3, noise: 300, blind: 0.4, trades: true, timeMs: 60000 });
    if (mv.to === C.sqFromName('d5')) back++;
  }
  Math.random = realRandom;
  check('⛔ never blind while a take-back is owed: it takes back', back === 60, back + '/60 at blind 0.4 and noise 300');
  // a capture it makes is refuted by a recapture: people see that one (0.27), so it grabs a guarded pawn rarely
  const guarded = C.parseFEN('rnbqkbnr/ppp2ppp/3p4/4p3/4P3/3Q4/PPPP1PPP/RNB1KBNR w KQkq - 0 3');
  let grabs = 0;
  for (let i = 0; i < 120; i++) {
    Math.random = dice(4000 + i);
    const mv = AI.bestMove(guarded, { depth: 2, noise: 0, blind: 0.3, timeMs: 60000 });
    if (mv.to === C.sqFromName('d6') && guarded.b[mv.from] === 'Q') grabs++;
  }
  Math.random = realRandom;
  check('a recapture is seen far more than a pawn hitting the queen elsewhere', grabs < half, grabs + '/120 grab the guarded pawn, ' + half + '/120 leave the queen');

  /* ── 3. RESIGN, AND OFFER A DRAW ─────────────────────────────────────────── */
  section('3. FROM 1000 A LOST GAME IS RESIGNED, A DEAD ONE OFFERED');
  const V = ENG.verdictForElo, B0 = C.parseFEN(C.START_FEN);
  const lost = (elo, cp, more) => V(elo, Object.assign({ cps: [cp], S: B0, plies: 40, oppMs: null, grit: 0.5, roll: 0, roll2: 1 }, more || {}));
  check('under 1000 a seat plays on to mate, whatever it reads', lost(999, -1500) === null && lost(400, -1500) === null);
  check('from 1000 a lost game can be resigned', lost(1000, -1500) === 'resign' && lost(2400, -900) === 'resign');
  check('…but never level or merely worse: -299 is a game', lost(1000, -299) === null && lost(2400, -299) === null);
  const T = ENG._resignTable;
  check('the chance per move is the people\'s, row and column (1000 reads the 1400 band, -8 to -12)',
    lost(1000, -900, { roll: T[0][1][2] - 1e-6 }) === 'resign' && lost(1000, -900, { roll: T[0][1][2] + 1e-6 }) === null, 'chance ' + T[0][1][2]);
  check('…and between rows it slides: 1225 lies between the 1100 and 1350 rows', (() => {
    const lo = T[0][1][1], hi = T[1][1][1], mid = lo + (hi - lo) * (1225 - 1100) / (1350 - 1100);
    return lost(1225, -600, { roll: mid - 1e-6 }) === 'resign' && lost(1225, -600, { roll: mid + 1e-6 }) === null;
  })());
  check('a stubborn game (grit near 1) almost never resigns; an easy one (0) twice as often',
    lost(1000, -1500, { grit: 0.999, roll: 0.01 }) === null && lost(1000, -1500, { grit: 0, roll: 2 * T[0][1][4] - 1e-6 }) === 'resign');
  check('⚠ never while your flag is about to fall', lost(1800, -1500, { oppMs: 29000 }) === null && lost(1800, -1500, { oppMs: 31000 }) === 'resign');
  const KK = C.parseFEN('8/5k2/4p3/8/8/4P3/5K2/8 w - - 0 50'), busy = C.parseFEN(C.START_FEN);
  const dead = (more) => V(1000, Object.assign({ cps: [5, -10, 20, 0, -30, 15], S: KK, plies: 70, oppMs: null, offers: { n: 0, at: -99 }, grit: 0.5, roll: 1, roll2: 0 }, more || {}));
  check('a dead endgame, level for six thinks from move 30, is offered', dead() === 'draw');
  check('…not before move 30', dead({ plies: 58 }) === null);
  check('…not with more than four pieces between you', dead({ S: busy }) === null);
  check('…not when it has read better than level', dead({ cps: [5, -10, 20, 0, 60, 15] }) === null);
  check('…at most twice a game, ten moves apart', dead({ offers: { n: 2, at: 10 } }) === null && dead({ offers: { n: 1, at: 55 } }) === null && dead({ offers: { n: 1, at: 50 } }) === 'draw');
  check('…and not under 1000', V(750, { cps: [0, 0, 0, 0, 0, 0], S: KK, plies: 80, roll: 1, roll2: 0 }) === null);
  check('offered one by another seat, it takes it unless it reads itself better (from 1000)',
    ENG.takesDrawForElo(1000, 40) && !ENG.takesDrawForElo(1000, 41) && !ENG.takesDrawForElo(750, -500));

  /* ── 4. A FAVORITE IDEA, NEVER UNDOING ─────────────────────────────────────── */
  section('4. A FAVORITE IDEA, NEVER UNDOING');
  const IP = { depth: 2, noise: 0, mat: 1, pst: 1, aggr: 0, tilt: 0, blunder: 0, trades: true, timeMs: 60000 };
  const four = C.parseFEN('r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4');
  const planAt = (full, seed) => JSON.stringify(AI.ideaFor(Object.assign({}, four, { full }), { idea: 220, ideaSeed: seed }));
  let held = 0, turned = 0;
  for (let s = 0; s < 200; s++) { if (planAt(1, s) === planAt(7, s)) held++; if (planAt(1, s) !== planAt(8, s)) turned++; }
  check('a plan holds for seven moves, then its seed picks again', held === 200 && turned >= 120, held + '/200 held, ' + turned + '/200 new at move 8');
  check('…none in an ending of six pieces or fewer, where it would read a dead draw as winning',
    AI.ideaFor(C.parseFEN('r3k2r/pppq1ppp/8/8/8/8/PPPQ1PPP/R3K2R w - - 0 30'), { idea: 220, ideaSeed: 5 }) === null &&
    AI.ideaFor(C.parseFEN('r3k2r/pppqbppp/8/8/8/8/PPPQBPPP/R3K2R w - - 0 30'), { idea: 220, ideaSeed: 5 }) !== null);
  const firsts = new Set(), plain = new Set(), mv4 = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to);
  for (let s = 0; s < 40; s++) {
    firsts.add(mv4(AI.bestMove(C.parseFEN(C.START_FEN), Object.assign({ ideaSeed: s * 7919, idea: 220 }, IP))));
    plain.add(mv4(AI.bestMove(C.parseFEN(C.START_FEN), IP)));
  }
  check('a game\'s plan changes what it plays: forty seeds open three ways or more, where without one it opens the same way every time', firsts.size >= 3 && plain.size === 1,
    [...firsts].join(' ') + ' | without: ' + [...plain].join(' '));
  let off = 0;
  for (let s = 0; s < 30; s++) off += Math.abs(AI.bestMove(four, Object.assign({ ideaSeed: s * 104729, idea: 220 }, IP)).evalCp - AI.bestMove(four, IP).evalCp);
  check('its own read has the plan\'s bonus taken off: a resign or a draw is never offered off a plan', off / 30 <= 60,
    'off by ' + (off / 30).toFixed(0) + ' cp on average, at a plan worth 220 (123 with it left on)');
  const hang = C.parseFEN('4k3/8/8/3q4/8/4N3/8/4K3 w - - 0 1'), take = AI.bestMove(hang, IP);
  const kept = AI.bestMove(hang, Object.assign({ undo: 100000, back: [take.from, take.to] }, IP));
  check('a move it is told not to take back is not played, the best one included', mv4(take) === 'e3d5' && mv4(kept) !== 'e3d5', mv4(take) + ' then ' + mv4(kept));
  const RUNGS = [350, 400, 500, 650, 750, 800, 950, 1000, 1100, 1150, 1200, 1250], dicey = RUNGS.filter((e) => {
    const p = ENG.personaForElo(e); return !(p.noise === 0 && !p.blunder && p.idea > 0 && p.undo > 0); });
  check('every seat under 1400 makes a person\'s mistakes, not dice: no noise, no random move, its blind spots and a plan', dicey.length === 0,
    dicey.length ? 'still dice: ' + dicey.join(', ') : 'blind ' + RUNGS.map((e) => e + ' ' + (ENG.personaForElo(e).blind || 0)).join(' · '));
  // ⚠ depth 2 rocked at blind 0 and at 0.075 (quiet undo 5.5-5.6%, people 1.7-2.1%), not at 0.145; depth 3 never (12-12)
  const seeAll = RUNGS.filter((e) => { const p = ENG.personaForElo(e); return !p.blind || (p.depth <= 2 && p.blind < 0.1); }),
    rocks = seeAll.filter((e) => !(ENG.personaForElo(e).undo >= 50));
  check('a seat that sees nearly everything at depth 2 takes its own move back only when that is 50 better: it rocks a piece back and forth', rocks.length === 0,
    rocks.length ? 'rocking: ' + rocks.join(', ') : (seeAll.map((e) => e + ' undo ' + ENG.personaForElo(e).undo).join(' · ') || 'none sees nearly everything'));

  /* ── 5. THE PARK TABLES WIRE IT ──────────────────────────────────────────── */
  section('5. THE PARK TABLES WIRE IT');
  const think = PARK.slice(PARK.indexOf('function botThink('), PARK.indexOf('function countMen('));
  check('the regular asks verdictForElo after its search, with its scores, grit and offers kept on the save',
    /verdictForElo\(botElo\(bot\), \{ cps: st\.cps, S: S, plies: plyCount\(st\.moves\),[\s\S]{0,140}offers: st\.offers, grit: st\.grit \}/.test(think));
  check('a resignation is an ending like every other: through botFinishAs, before its move lands',
    /verdict === 'resign'\) \{\s*botFinishAs\(st, sidePlayed\(st\) === 'w' \? '1-0' : '0-1', 'resignation'\);/.test(think) &&
    think.indexOf("verdict === 'resign'") < think.indexOf("st.moves = (st.moves + ' ' + uci).trim();"));
  check('a draw offer rides its move, and your move, a takeback or "Play on" withdraws it',
    /verdict === 'draw' && !g\.result\) \{\s*st\.offer = plyCount\(st\.moves\);/.test(think) &&
    (PARK.match(/st\.offer = 0;/g) || []).length >= 3);
  check('a game\'s plan is seeded once and kept on the save; the move it would undo is its own last one, before yours',
    /if \(typeof st\.ideaSeed !== 'number'\) st\.ideaSeed = \(Math\.random\(\) \* 4294967296\) >>> 0;\s*persona\.ideaSeed = st\.ideaSeed;\s*persona\.back = botBack\(st\);/.test(PARK) &&
    /persona\.timeMs = botThinkFor\(b, st, S\);\s*botPlan\(persona, st\);\s*return \{ persona: persona, negamax: true/.test(PARK) &&
    /own = mv\.length >= 2 \? mv\[mv\.length - 2\] : '';\s*return own\.length >= 4 \? \[C\.sqFromName\(own\.slice\(2, 4\)\), C\.sqFromName\(own\.slice\(0, 2\)\)\] : null;/.test(PARK));
  // the Gauntlet's scouting report, run on personas: what it says a seat misses, at the rate the engine misses it
  const scoutSrc = (/var MISS_PER_BLIND = [\d.]+;\nvar SPOT_LINE = \{[\s\S]*?\};\nfunction scoutLines\(idx\)\{[\s\S]*?\n\}/.exec(GAUNT) || [''])[0];
  const scout = (pers) => scoutSrc ? new Function('rungAt', 'personaFor', scoutSrc + '; return scoutLines(0);')(() => ({ elo: 1000 }), () => pers).join(' | ') : '';
  const base = { depth: 3, noise: 0, mat: 1, pst: 1, aggr: 1, tilt: 0, blunder: 0 };
  const seen = scout(Object.assign({}, base, { blind: 0.1, idea: 150 })), sharp = scout(base), blindest = scout(Object.assign({}, base, { blind: 0.4 }));
  const nums = (re) => ((re.exec(AI_SRC) || [])[1] || '').split(/[^\d.]+/).filter(Boolean).map(Number);
  const reach = nums(/var REACH = \[([^\]]*)\]/), aimQuiet = +((/quiet: ([\d.]+)/.exec(AI_SRC) || [])[1] || 0);
  const per = +((/var MISS_PER_BLIND = ([\d.]+);/.exec(GAUNT) || [])[1] || 0), want = (reach[2] + reach[3]) / 2 * aimQuiet;
  check('the Gauntlet\'s scouting report says what a seat misses and that it gets set on a plan, never "accurately" for one that misses',
    /Misses a quiet threat about <b>one time in 4<\/b>/.test(seen) && /Gets set on a plan/.test(seen) && !/accurately/.test(seen)
    && /accurately/.test(sharp) && !/Misses/.test(sharp) && /Misses most quiet threats/.test(blindest) && Math.abs(per - want) <= 0.15,
    'at the engine\'s rate: ' + per + ' a blind, its reach and aim make ' + want.toFixed(2));
  // ⭐ his 12-11 ("agree with the bots"): every seat but Garrett has its own blind spot, and the report names it
  const spotted = scout(Object.assign({}, base, { blind: 0.1, spot: 'knight', spotX: 3 })), quietly = scout(Object.assign({}, base, { blind: 0.1, spot: 'quiet', spotX: 3 }));
  const unspotted = scout(Object.assign({}, base, { blind: 0, spot: 'knight', spotX: 3 }));
  const kinds = ['knight', 'long', 'quiet', 'back'], seatsAll = [350, 400, 500, 650, 750, 800, 950, 1000, 1100, 1150, 1200, 1250];
  const spotless = seatsAll.filter((e) => e !== 400 && (kinds.indexOf(ENG.personaForElo(e).spot) < 0 || !(ENG.personaForElo(e).spotX > 1)));
  check('every seat but Garrett has its own blind spot, and the scouting report names it; a quiet one counts in the quiet-threat rate',
    !spotless.length && !ENG.personaForElo(400).spot
    && /Blind spot: knights/.test(spotted) && /one time in 4/.test(spotted) && /Blind spot: quiet moves/.test(quietly) && /Misses most quiet threats/.test(quietly)
    && !/Blind spot/.test(unspotted) && kinds.every((k) => /Blind spot/.test(scout(Object.assign({}, base, { blind: 0.1, spot: k, spotX: 3 }))))
    && seatsAll.every((e) => !/one time in [01]</.test(scout(ENG.personaForElo(e)))),
    spotless.length ? 'no spot: ' + spotless.join(', ') : seatsAll.map((e) => { const s = scout(ENG.personaForElo(e)); return e + ' ' + (ENG.personaForElo(e).spot || '-') + ' ' + (/one time in (\d+)/.exec(s) || [0, /Misses most/.test(s) ? 'most' : '-'])[1]; }).join(' · '));
  check('accepting it ends the game as agreed, through the same tail',
    /getElementById\('pt-bot-draw'\)[\s\S]{0,120}botFinishAs\(st, '1\/2-1\/2', 'agreement'\)/.test(PARK));

  console.log(results.join('\n'));
  console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
