#!/usr/bin/env node
/* tests/bench-league.js — THE BENCH LEAGUE (his 12-09: "Let's do number 1, bench league. I like that."): the eight ladder
   seats play a round robin, every move the way the Park Tables play it (the seat's system, then the negamax under 1400 or
   Stockfish at its skill, blunder rate and movetime), and the week's best game is picked for Garrett and Jacob to call.
   ⚠ NOT A GATE, NOT SCHEDULED: run by hand. A weekly job waits for his yes. It writes outside the repo, nothing is published.
     node tests/bench-league.js --week=1          → Videos/ChessWild/Bench League/Week 01/ (games.pgn, week.json)
     --games=4  only the first N games (a quick look) */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const AI = require(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'));
const SYS = require(path.join(ROOT, 'assets/js/pjcc-systems.js'));
const E = {};   // the rooms' one rating curve, loaded as the browser loads it
new Function('self', fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-gauntlet-engine.js'), 'utf8'))(E);
const ENG = E.PJCCGauntletEngine;

const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const WEEK = Math.max(1, +arg('week', 1) | 0);
const LIMIT = +arg('games', 0) | 0;
const WW = String(WEEK).padStart(2, '0');
const OUT = arg('out', path.join(os.homedir(), 'Videos', 'ChessWild', 'Bench League', 'Week ' + WW));
const PLY_CAP = 300;
const THINK = 2000;   // the negamax gets time to finish its depth, as tests/sim-bots.js measured it: depth, not this laptop

// ⚠ the negamax and the blunder roll read Math.random: seeded by the week. Stockfish's own dice are not, so a rerun is close, not identical
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(20261209 + WEEK);

// the ladder, off the bench's gated copy: Auston adapts to a person and Vince studies one, so neither plays here
function seats() {
  const yml = fs.readFileSync(path.join(ROOT, '_data/regulars.yml'), 'utf8').replace(/\r\n/g, '\n');
  const out = [];
  for (const chunk of yml.split(/\n- key:/).slice(1)) {
    const g = (k) => ((new RegExp('\\n\\s+' + k + ':\\s*"?([^"\\n]*)"?')).exec('\n' + chunk) || [])[1];
    const key = chunk.trim().split(/\s/)[0];
    if (!g('sys_w') || !g('sys_b')) continue;
    out.push({ key, name: g('name'), elo: +g('elo'), movetime: +g('movetime'), sysW: g('sys_w'), sysB: g('sys_b'), open: g('open') !== 'false' });
  }
  return out;
}

const sf = require(path.join(ROOT, 'assets/vendor/stockfish/stockfish.js'))();
let waiting = null;
sf.onmessage = (l) => { if (waiting) waiting(String(l)); };
function ask(cmds, until, ms) {
  return new Promise((res, rej) => {
    const lines = [];
    const timer = setTimeout(() => { waiting = null; rej(new Error('Stockfish did not answer: ' + cmds.join(' ; '))); }, ms);
    waiting = (l) => { lines.push(l); if (until(l)) { clearTimeout(timer); waiting = null; res(lines); } };
    cmds.forEach((c) => sf.postMessage(c));
  });
}
let lastSkill = null;
async function stockfishMove(S, seat, owe) {
  const skill = ENG.skillForElo(seat.elo);
  const cmds = [];
  if (skill !== lastSkill) { cmds.push('setoption name Skill Level value ' + skill); lastSkill = skill; }
  cmds.push('position fen ' + C.toFEN(S), 'go movetime ' + seat.movetime);
  const lines = await ask(cmds, (l) => /^bestmove/.test(l), seat.movetime + 15000);
  const read = (u) => (u ? C.findMove(S, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), u[4] ? u[4].toUpperCase() : undefined) : null);
  const mv = read((/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/.exec(lines[lines.length - 1]) || [])[1]);
  // ⛔ mid-trade its own top line beats its skill dice, as the bridge's finishSearch
  const pv = lines.filter((l) => / pv /.test(l)).pop();
  const top = owe >= 0 && mv && mv.to !== owe ? read((/ pv ([a-h][1-8][a-h][1-8][qrbn]?)/.exec(pv || '') || [])[1]) : null;
  const out = top && top.to === owe ? top : mv;
  // its own score, folded as the bridge folds it (mate ±1500), so verdictForElo reads both engines alike
  const sc = / score (cp|mate) (-?\d+)/.exec(pv || '');
  if (out && sc) out.evalCp = sc[1] === 'mate' ? (+sc[2] > 0 ? 1500 : -1500) : Math.max(-1500, Math.min(1500, +sc[2]));
  return out;
}

// one move, in the Park Tables' order (botSystemMove, then botDial → PJCCGauntletEngine.move)
async function seatMove(S, seat, uci, seed) {
  const lm = C.legalMoves(S);
  if (lm.length === 1) return { mv: lm[0], by: 'forced' };
  const sm = SYS.next(S.turn === 'w' ? seat.sysW : seat.sysB, S, uci);
  const sys = sm && C.findMove(S, sm.from, sm.to, sm.promo);
  if (sys) return { mv: sys, by: 'system' };
  const persona = ENG.personaForElo(seat.elo);
  if (persona) {
    // ⭐ its plan this game and the move it would be taking back, as at the Park Tables (botDial)
    const own = uci.length >= 2 ? uci[uci.length - 2] : '';
    persona.ideaSeed = seed;
    persona.back = own ? [C.sqFromName(own.slice(2, 4)), C.sqFromName(own.slice(0, 2))] : null;
    return { mv: AI.bestMove(S, Object.assign(persona, { timeMs: THINK })), by: 'negamax' };
  }
  const owe = ENG._owedSquare(S, { elo: seat.elo }, lm);
  const blunder = ENG.blunderForElo(seat.elo);
  if (blunder && owe < 0 && Math.random() < blunder) return { mv: lm[(Math.random() * lm.length) | 0], by: 'blunder' };
  const mv = await stockfishMove(S, seat, owe);
  return { mv: mv || AI.bestMove(S, { depth: 3, timeMs: THINK }), by: mv ? 'stockfish' : 'fallback' };
}

async function play(white, black) {
  let S = C.parseFEN(C.START_FEN);
  const uci = [], san = [], reps = new Map(), left = { w: null, b: null };
  // ⭐ from 1000 a seat resigns and offers draws as at the Park Tables (verdictForElo), on its own scores this game
  const cps = { w: [], b: [] }, grit = { w: Math.random(), b: Math.random() }, seeds = { w: (Math.random() * 4294967296) >>> 0, b: (Math.random() * 4294967296) >>> 0 }, offers = { w: { n: 0, at: -99 }, b: { n: 0, at: -99 } };
  sf.postMessage('ucinewgame');
  for (let ply = 0; ply < PLY_CAP; ply++) {
    const key = C.posKey(S);
    reps.set(key, (reps.get(key) || 0) + 1);
    const res = C.gameResult(S, reps.get(key));
    if (res) return { result: res === 'checkmate' ? (S.turn === 'w' ? '0-1' : '1-0') : '1/2-1/2', how: res, uci, san, left };
    const side = S.turn, other = side === 'w' ? 'b' : 'w', seat = side === 'w' ? white : black;
    const { mv, by } = await seatMove(S, seat, uci, seeds[side]);
    if (!mv) return { result: '1/2-1/2', how: 'stuck', uci, san, left };
    let verdict = null;
    if (typeof mv.evalCp === 'number') {
      cps[side].push(mv.evalCp);
      verdict = ENG.verdictForElo(seat.elo, { cps: cps[side], S, plies: ply, oppMs: null, offers: offers[side], grit: grit[side] });
    }
    if (verdict === 'resign') return { result: side === 'w' ? '0-1' : '1-0', how: 'resignation', uci, san, left };
    if (by !== 'system' && by !== 'forced' && left[side] === null) left[side] = Math.floor(ply / 2) + 1;
    san.push(C.toSAN(S, mv));
    uci.push(C.nameFromSq(mv.from) + C.nameFromSq(mv.to) + (mv.promo ? mv.promo.toLowerCase() : ''));
    S = C.makeMove(S, mv);
    if (verdict === 'draw') {
      offers[side] = { n: offers[side].n + 1, at: ply + 1 };
      const theirs = cps[other][cps[other].length - 1];
      if (ENG.takesDrawForElo((side === 'w' ? black : white).elo, theirs)) return { result: '1/2-1/2', how: 'agreement', uci, san, left };
    }
  }
  // out of plies: material decides, as sim-bots adjudicates; three points or more is a win
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let w = 0, b = 0;
  for (let i = 0; i < 64; i++) { const pc = S.b[i]; if (!pc) continue; const v = VAL[pc.toLowerCase()] || 0; if (pc === pc.toUpperCase()) w += v; else b += v; }
  return { result: w - b >= 3 ? '1-0' : b - w >= 3 ? '0-1' : '1/2-1/2', how: 'adjudicated', uci, san, left };
}

// circle method: N-1 rounds; colors swap round by round and week by week, so every pair meets with both colors in two weeks
function pairings(list) {
  const n = list.length, fixed = list[0], rot = list.slice(1), rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const ring = [fixed].concat(rot), games = [];
    for (let i = 0; i < n / 2; i++) {
      let a = ring[i], b = ring[n - 1 - i];
      if ((r + i + WEEK) % 2) [a, b] = [b, a];
      games.push([a, b]);
    }
    rounds.push(games);
    rot.unshift(rot.pop());
  }
  return rounds;
}

function pgnOf(g, date) {
  const tag = (k, v) => '[' + k + ' "' + String(v).replace(/"/g, "'") + '"]';
  const head = [tag('Event', 'ChessWild Bench League'), tag('Site', 'Park Tables'), tag('Date', date),
    tag('Round', WEEK + '.' + g.round), tag('White', g.white.name), tag('Black', g.black.name),
    tag('Result', g.result), tag('WhiteElo', g.white.elo), tag('BlackElo', g.black.elo), tag('Termination', g.how)];
  const body = [];
  g.san.forEach((s, i) => body.push((i % 2 ? '' : (i / 2 + 1) + '. ') + s));
  return head.join('\n') + '\n\n' + (body.join(' ') + ' ' + g.result).replace(/(.{1,78})(\s|$)/g, '$1\n').trim() + '\n';
}

/* the week's pick: an upset first, then a checkmate, then a game of Short length (a 150-ply grind is not one).
   ⚠ open seats only by default: a public Short of a locked seat shows it before a player has unlocked it */
function pick(games, withLocked) {
  let best = null, bestScore = -1;
  for (const g of games) {
    if (g.result === '1/2-1/2' || (!withLocked && !(g.white.open && g.black.open))) continue;
    const won = g.result === '1-0' ? g.white : g.black, lost = g.result === '1-0' ? g.black : g.white;
    const score = (won.elo < lost.elo ? 1000 + (lost.elo - won.elo) : 0) + (g.how === 'checkmate' ? 300 : 0)
      + (g.san.length >= 30 && g.san.length <= 150 ? 150 - Math.abs(90 - g.san.length) : 0);
    if (score > bestScore) { best = g; bestScore = score; }
  }
  return best;
}

(async function main() {
  await ask(['uci'], (l) => l === 'uciok', 30000);
  await ask(['isready'], (l) => l === 'readyok', 30000);
  const list = seats();
  if (list.length % 2) throw new Error('an odd bench: ' + list.length + ' seats');
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  const games = [];
  const table = Object.fromEntries(list.map((s) => [s.key, { name: s.name, elo: s.elo, pts: 0, w: 0, d: 0, l: 0, beat: [], drew: [] }]));
  fs.mkdirSync(OUT, { recursive: true });
  const rounds = pairings(list);
  outer: for (let r = 0; r < rounds.length; r++) {
    for (const [white, black] of rounds[r]) {
      if (LIMIT && games.length >= LIMIT) break outer;
      const t0 = Date.now();
      const g = Object.assign({ round: r + 1, white, black }, await play(white, black));
      games.push(g);
      const W = table[white.key], B = table[black.key];
      if (g.result === '1-0') { W.pts += 1; W.w++; B.l++; W.beat.push(black.key); }
      else if (g.result === '0-1') { B.pts += 1; B.w++; W.l++; B.beat.push(white.key); }
      else { W.pts += 0.5; B.pts += 0.5; W.d++; B.d++; W.drew.push(black.key); B.drew.push(white.key); }
      process.stdout.write('R' + (r + 1) + '  ' + white.name.padEnd(9) + g.result.padEnd(8) + black.name.padEnd(9) +
        String(Math.ceil(g.san.length / 2)).padStart(4) + ' moves  ' + g.how.padEnd(12) + Math.round((Date.now() - t0) / 1000) + 's\n');
    }
  }
  // Sonneborn-Berger breaks a tie: the points of everyone you beat, plus half of everyone you drew
  for (const k of Object.keys(table)) {
    const t = table[k];
    t.sb = t.beat.reduce((s, o) => s + table[o].pts, 0) + t.drew.reduce((s, o) => s + table[o].pts / 2, 0);
  }
  const standings = Object.entries(table).sort((a, b) => b[1].pts - a[1].pts || b[1].sb - a[1].sb)
    .map(([key, t], i) => ({ place: i + 1, key, name: t.name, elo: t.elo, points: t.pts, won: t.w, drawn: t.d, lost: t.l, sb: t.sb }));
  const best = pick(games), any = pick(games, true);
  const ordered = best ? [best].concat(games.filter((g) => g !== best)) : games;
  fs.writeFileSync(path.join(OUT, 'games.pgn'), ordered.map((g) => pgnOf(g, date)).join('\n'));
  fs.writeFileSync(path.join(OUT, 'week.json'), JSON.stringify({
    week: WEEK, played: date, seats: list.length, games: games.length, standings,
    pick: best && { white: best.white.name, black: best.black.name, result: best.result, how: best.how,
      moves: Math.ceil(best.san.length / 2), left_book: best.left, round: best.round },
    pick_with_locked: any && any !== best ? { white: any.white.name, black: any.black.name, result: any.result, how: any.how,
      moves: Math.ceil(any.san.length / 2), round: any.round } : null,
    results: games.map((g) => ({ round: g.round, white: g.white.name, black: g.black.name, result: g.result, how: g.how,
      moves: Math.ceil(g.san.length / 2), uci: g.uci.join(' ') }))
  }, null, 2) + '\n');
  process.stdout.write('\nWEEK ' + WEEK + ' STANDINGS\n');
  for (const s of standings) process.stdout.write(String(s.place).padStart(2) + '. ' + s.name.padEnd(10) + String(s.points).padStart(4) +
    '  (+' + s.won + ' =' + s.drawn + ' -' + s.lost + ')  SB ' + s.sb.toFixed(2) + '\n');
  if (best) process.stdout.write('\nTHE PICK: ' + best.white.name + ' ' + best.result + ' ' + best.black.name + ', ' +
    Math.ceil(best.san.length / 2) + ' moves, ' + best.how + ' (round ' + best.round + ')\n');
  if (any && any !== best) process.stdout.write('WITH A LOCKED SEAT: ' + any.white.name + ' ' + any.result + ' ' + any.black.name + ', ' +
    Math.ceil(any.san.length / 2) + ' moves, ' + any.how + ' (round ' + any.round + ')\n');
  process.stdout.write('→ ' + OUT + '\n');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
