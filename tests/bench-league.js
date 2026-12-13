#!/usr/bin/env node
/* tests/bench-league.js — THE BENCH LEAGUE (his 12-09: "Let's do number 1, bench league. I like that."): the eight ladder
   seats play a round robin, every move the way the Park Tables play it (the seat's system, then the negamax under 1400 or
   Stockfish at its skill, blunder rate and movetime), and the week's best game is picked for Garrett and Jacob to call.
   ⚠ NOT A GATE, NOT SCHEDULED: run by hand. A weekly job waits for his yes.
     node tests/bench-league.js --week=1          → Videos/ChessWild/Bench League/Week 01/ (games.pgn, week.json). Publishes nothing.
     --games=4  only the first N games (a quick look)
     node tests/bench-league.js --puzzle --week=1  the week's club-level positions, for its Short's `find` line (prints, writes nothing)
     node tests/bench-league.js --site             every week so far → the Park Tables lobby's season table + the week's game, and
                                                   the week's Short question at the top of Puzzles (his 12-12 picks #10 and #9).
                                                   Writes the two pages; commit + push them. */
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
const LEAGUE = arg('dir', path.join(os.homedir(), 'Videos', 'ChessWild', 'Bench League'));
const OUT = arg('out', path.join(LEAGUE, 'Week ' + WW));
const PLY_CAP = 300;
const THINK = 2000;   // the negamax gets time to finish its depth, as tests/sim-bots.js measured it: depth, not this laptop

/* ⭐ THE SEASON (his 12-12 pick #10): every week from `from` on counts in the lobby's table. A new season is a new number
   here, his call. Week 1 counts, though Week 2 on plays the 12-12 ladder (stronger seats): Week 1's game is the Short of 12-21. */
const SEASON = { n: 1, from: 1 };
/* ⭐ CLUB STRENGTH (his 12-12 pick #9): the week's puzzle is a position the 1000-1800 seats find and the bottom of the bench
   mostly misses ("these are champion-level moves" took the World Championship's off the site, 12-09) */
const CLUB = [1000, 1800];
const TRIES = 5;      // each seat, per position
/* ⚠ POSITIONAL, AND IT MUST MATCH games/fork-in-the-road/index.html CHARACTER FOR CHARACTER: SQ64[i] IS square i (0 = a8).
   tests/bench.check.js compares the two. */
const SQ64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const PAGES = { lobby: path.join(ROOT, 'games/park-tables/index.html'), puzzles: path.join(ROOT, 'games/fork-in-the-road/index.html') };
const ISLAND = {
  lobby: ['<script id="pt-league-data" type="application/json">', '</script>'],
  puzzles: ['<script id="wk-data" type="application/json">', '</script>'],
};

// ⚠ the negamax and the blunder roll read Math.random: seeded by the week. Stockfish's own dice are not, so a rerun is close, not identical
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

// ⚠ LAZY: the wasm engine keeps the process alive, so a test that only reads this file's helpers never starts it
let sf = null, waiting = null;
function wasm() {
  if (sf) return sf;
  sf = require(path.join(ROOT, 'assets/vendor/stockfish/stockfish.js'))();
  sf.onmessage = (l) => { if (waiting) waiting(String(l)); };
  return sf;
}
function ask(cmds, until, ms) {
  return new Promise((res, rej) => {
    const lines = [];
    const timer = setTimeout(() => { waiting = null; rej(new Error('Stockfish did not answer: ' + cmds.join(' ; '))); }, ms);
    waiting = (l) => { lines.push(l); if (until(l)) { clearTimeout(timer); waiting = null; res(lines); } };
    cmds.forEach((c) => wasm().postMessage(c));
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
  wasm().postMessage('ucinewgame');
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

async function main() {
  Math.random = mulberry32(20261209 + WEEK);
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
}

/* ══ WHAT THE SITE SHOWS (his 12-12 picks #9 and #10) ═══════════════════════════════════════════════════════════════ */

// every "Week NN" folder with its week.json, in order ("Week 01 (before the search fix)" is not a week)
function weeksIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map((n) => /^Week (\d+)$/.exec(n)).filter(Boolean)
    .map((m) => ({ n: +m[1], dir: path.join(dir, m[0]) }))
    .filter((w) => fs.existsSync(path.join(w.dir, 'week.json')))
    .map((w) => Object.assign(w, { json: JSON.parse(fs.readFileSync(path.join(w.dir, 'week.json'), 'utf8')) }))
    .sort((a, b) => a.n - b.n);
}

// each seat's record over the season: points, then the tiebreak summed, then the higher seat
function seasonTable(weeks) {
  const t = {};
  for (const w of weeks) for (const s of w.json.standings || []) {
    const r = t[s.key] || (t[s.key] = { key: s.key, name: s.name, elo: s.elo, w: 0, d: 0, l: 0, pts: 0, sb: 0 });
    r.name = s.name; r.elo = s.elo;
    r.w += s.won; r.d += s.drawn; r.l += s.lost; r.pts += s.points; r.sb += s.sb || 0;
  }
  return Object.values(t).sort((a, b) => b.pts - a.pts || b.sb - a.sb || b.elo - a.elo)
    .map((r) => ({ key: r.key, name: r.name, w: r.w, d: r.d, l: r.l, pts: r.pts }));
}

// the week's pick, with its moves: the result whose round and names are the pick's
function pickGame(week) {
  const p = week.json.pick;
  if (!p) return null;
  const g = (week.json.results || []).filter((r) => r.round === p.round && r.white === p.white && r.black === p.black)[0];
  if (!g) return null;
  const keyOf = (name) => ((week.json.standings || []).filter((s) => s.name === name)[0] || {});
  const W = keyOf(p.white), B = keyOf(p.black);
  return { n: week.n, white: W.key, black: B.key, wname: p.white, bname: p.black, welo: W.elo, belo: B.elo,
    result: g.result, how: g.how, moves: g.moves, uci: g.uci };
}

// desk.txt's `find 32... Bxf3#: Bd5, Bxf3, Bxe3` → the move the Short asks for
function deskFind(text) {
  const m = /^find\s+(\d+)\s*(\.\.\.|\.)\s*([^\s:]+)/m.exec(String(text || ''));
  return m ? { no: +m[1], black: m[2] === '...', san: m[3] } : null;
}

const plain = (s) => String(s).replace(/[+#!?]/g, '');
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/* ⭐ THE WEEK'S PUZZLE IS ITS SHORT'S QUESTION: the desk's `find`, on the pick's own move. Proved here, the way the front door's
   puzzles are (gen-front-puzzles.js): the page compares two integers and reads the referee's packed move list.
   ⚠ ONE ANSWER: a mate must be the only mate; anything else must be the only move that wins (`eng`, Stockfish 19). */
async function weekPuzzle(game, find, eng) {
  if (!game || !find) return null;
  const ply = (find.no - 1) * 2 + (find.black ? 1 : 0), list = game.uci.trim().split(/\s+/);
  if (ply >= list.length) throw new Error('the desk asks for move ' + find.no + ', and the game is ' + game.moves + ' moves long');
  let S = C.parseFEN(C.START_FEN);
  for (let i = 0; i < ply; i++) {
    const u = list[i], m = C.findMove(S, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), u[4] || null);
    if (!m) throw new Error('the pick does not replay at ply ' + (i + 1));
    S = C.makeMove(S, m);
  }
  const u = list[ply], legal = C.legalMoves(S);
  const answer = legal.filter((m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '') === u)[0];
  if (!answer) throw new Error('the game\'s move ' + u + ' is not legal there');
  const san = C.toSAN(S, answer);
  if (plain(san) !== plain(find.san)) throw new Error('the desk asks for ' + find.san + ', and the game played ' + san + ' there');
  // the page moves one piece from one square to another: no promotion to choose, no rook to carry
  if (answer.promo || answer.castle) throw new Error(san + ' is a promotion or a castle, which the page cannot play');
  const after = C.makeMove(S, answer), mate = C.isCheckmate(after);
  if (mate) {
    const mates = legal.filter((m) => C.isCheckmate(C.makeMove(S, m)));
    if (mates.length !== 1) throw new Error('two moves mate there: ' + mates.map((m) => C.toSAN(S, m)).join(', '));
  } else {
    if (!eng) throw new Error('only a mate in one is proved without Stockfish');
    const r = await eng.look(C.toFEN(S), 3000, 2);
    const best = r[0], next = r[1];
    if (!best || best.pv[0] !== u) throw new Error('Stockfish prefers ' + (best ? best.pv[0] : 'nothing') + ' to ' + san);
    const wins = (cp) => cp >= 150;
    if (next && (next.cp > 9000 || (best.cp < 9000 && (best.cp - next.cp < 200 || wins(next.cp)))))
      throw new Error(san + ' is not the only move that wins (' + best.cp + ' against ' + next.cp + ')');
  }
  const seen = new Set(), pack = [];
  for (const m of legal) { const k = m.from + '>' + m.to; if (!seen.has(k)) { seen.add(k); pack.push(SQ64[m.from] + SQ64[m.to]); } }
  const side = S.turn, who = side === 'w' ? game.wname : game.bname, key = side === 'w' ? game.white : game.black;
  const won = { '1-0': 'w', '0-1': 'b' }[game.result], left = Math.ceil(list.length / 2) - Math.ceil((ply + 1) / 2);
  const later = left > 0 ? ' ' + (WORDS[left] || left) + (left === 1 ? ' move' : ' moves') + ' later' : '';
  const text = who + ' played ' + san + (mate ? ': checkmate.' : !won ? '. The game was drawn' + later + '.'
    : won === side ? ', and won' + later + '.' : '. ' + (won === 'w' ? game.wname : game.bname) + ' won' + later + '.');
  return { week: game.n, game: game.wname + ' vs ' + game.bname, no: find.no, fen: C.toFEN(S),
    from: answer.from, to: answer.to, san, mate, who, key, moves: pack.join(''), after: text };
}

// a JSON island between its two tags, rewritten whole; anything else in the page is left alone
function island(src, tags, data) {
  const a = src.indexOf(tags[0]), b = a < 0 ? -1 : src.indexOf(tags[1], a);
  if (a < 0 || b < 0) throw new Error('no ' + tags[0] + ' in the page');
  return src.slice(0, a + tags[0].length) + JSON.stringify(data).replace(/</g, '\\u003c') + src.slice(b);
}

// what the two pages carry, from the league's folders: null when there is no week. Stockfish starts only for a puzzle that is not a mate
async function siteData(dir) {
  const all = weeksIn(dir || LEAGUE).filter((w) => w.n >= SEASON.from);
  if (!all.length) return null;
  const last = all[all.length - 1], game = pickGame(last);
  const lobby = { season: SEASON.n, through: last.n, table: seasonTable(all), week: game };
  let puzzle = null, M = null, real = null;
  const eng = { look: (fen, ms, n) => {
    if (!real) { M = require('./wc-moments.js'); real = M.engine(); if (!real) throw new Error('no Stockfish at ' + M.EXE); }
    return real.look(fen, ms, n);
  } };
  try {
    // the puzzle: the newest week whose Short asks a question
    for (const w of all.slice().reverse()) {
      const desk = path.join(w.dir, 'desk.txt'), find = fs.existsSync(desk) ? deskFind(fs.readFileSync(desk, 'utf8')) : null;
      if (!find) continue;
      puzzle = await weekPuzzle(pickGame(w), find, eng);
      break;
    }
  } finally { if (M) M.done(); }
  return { lobby, puzzle, last: last.n };
}

async function site() {
  const d = await siteData();
  if (!d) throw new Error('no week to show: nothing in ' + LEAGUE);
  const { lobby, puzzle } = d, last = { n: d.last }, game = lobby.week;
  for (const [k, data] of [['lobby', lobby], ['puzzles', puzzle]]) {
    const src = fs.readFileSync(PAGES[k], 'utf8'), out = island(src, ISLAND[k], data);
    if (out !== src) fs.writeFileSync(PAGES[k], out);
    console.log('  ' + path.relative(ROOT, PAGES[k]) + (out === src ? ': unchanged' : ': written'));
  }
  console.log('  Season ' + SEASON.n + ', through Week ' + last.n + ': ' + lobby.table.map((r) => r.name + ' ' + r.pts).join(' · '));
  if (game) console.log('  the week\'s game: ' + game.wname + ' ' + game.result + ' ' + game.bname + ', ' + game.moves + ' moves');
  console.log(puzzle ? '  the puzzle (Week ' + puzzle.week + '): find ' + puzzle.who + '\'s move, ' + puzzle.san : '  no puzzle: no week has a `find` in its desk.txt');
  console.log('  → commit + push both pages');
}

/* ⭐ THE PICKER (--puzzle): every position in the week's pick where the side to move had ONE winning move and played it, and
   how far down the bench it is found: each seat plays it TRIES times, the Park Tables' way. A seat that finds it half the time
   or more "finds" it; the puzzle's level is the lowest such seat. The moves the others chose instead are the Short's wrong
   choices: moves people play (his 12-11 rule). */
async function puzzle() {
  const week = weeksIn(LEAGUE).filter((w) => w.n === WEEK)[0];
  if (!week) throw new Error('no Week ' + WW + ' in ' + LEAGUE);
  const game = pickGame(week);
  if (!game) throw new Error('Week ' + WW + ' has no pick');
  const M = require('./wc-moments.js'), eng = M.engine();
  if (!eng) throw new Error('no Stockfish at ' + M.EXE);
  Math.random = mulberry32(20261212 + WEEK);
  await ask(['uci'], (l) => l === 'uciok', 30000);
  await ask(['isready'], (l) => l === 'readyok', 30000);
  const bench = seats().sort((a, b) => a.elo - b.elo), list = game.uci.split(/\s+/);
  console.log('Week ' + WEEK + ': ' + game.wname + ' ' + game.result + ' ' + game.bname + ', ' + game.moves + ' moves. Looking for one-move wins…');
  let S = C.parseFEN(C.START_FEN);
  const found = [];
  for (let ply = 0; ply < list.length; ply++) {
    const u = list[ply], mv = C.legalMoves(S).filter((m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '') === u)[0];
    if (ply >= 12 && mv && !mv.promo && !mv.castle) {
      const r = await eng.look(C.toFEN(S), 1500, 2), best = r[0], next = r[1];
      const only = best && best.pv[0] === u && (best.cp > 9000 ? !next || next.cp < 9000 : best.cp >= 150 && (!next || (best.cp - next.cp >= 200 && next.cp < 150)));
      if (only) found.push({ ply, S, mv, san: C.toSAN(S, mv), cp: best.cp, next: next ? next.cp : null, side: S.turn });
    }
    S = C.makeMove(S, mv);
  }
  if (!found.length) { console.log('  none: no position in this game had one winning move that was played'); return; }
  for (const f of found) {
    const hits = {}, wrong = {};
    for (const seat of bench) {
      let n = 0;
      for (let t = 0; t < TRIES; t++) {
        lastSkill = null;
        const { mv } = await seatMove(f.S, seat, list.slice(0, f.ply), 1000 + t);
        if (mv && mv.from === f.mv.from && mv.to === f.mv.to) n++;
        else if (mv) { const s = plain(C.toSAN(f.S, mv)); wrong[s] = (wrong[s] || 0) + 1; }   // ⚠ a choice is named without + or #
      }
      hits[seat.name] = n;
    }
    const level = (bench.filter((s) => hits[s.name] * 2 >= TRIES)[0] || {}).elo || null;
    const tries = Object.keys(wrong).sort((a, b) => wrong[b] - wrong[a]).slice(0, 2);
    Object.assign(f, { hits, level, tries });
  }
  const club = found.filter((f) => f.level && f.level >= CLUB[0] && f.level <= CLUB[1]);
  const best = club.sort((a, b) => Math.abs(a.level - 1400) - Math.abs(b.level - 1400))[0] || null;
  for (const f of found) {
    const label = Math.floor(f.ply / 2) + 1 + (f.side === 'w' ? '. ' : '... ') + f.san;
    console.log((f === best ? '★ ' : '  ') + label.padEnd(16) + (f.cp > 9000 ? 'mate' : (f.cp / 100).toFixed(1)).padStart(6) +
      '   found from ' + (f.level || 'nobody') + '   ' + bench.map((s) => s.name + ' ' + f.hits[s.name] + '/' + TRIES).join(', '));
  }
  if (best) {
    const no = Math.floor(best.ply / 2) + 1, label = no + (best.side === 'w' ? '. ' : '... ') + best.san;
    const names = best.tries.concat([plain(best.san)]);
    // ⚠ named choices are not shuffled: never the answer first
    const order = names.length === 3 ? [names[0], names[2], names[1]] : names;
    console.log('\n  the desk line:  find ' + label + ': ' + order.join(', '));
  } else console.log('\n  no club-level position in this game (' + CLUB.join('-') + '): the Short asks something else, or nothing');
  M.done();
}

if (require.main === module) {
  const run = process.argv.includes('--site') ? site : process.argv.includes('--puzzle') ? puzzle : main;
  run().then(() => process.exit(0), (e) => { console.error('FAILED — ' + (e && e.message || e)); process.exit(1); });
}
module.exports = { seats, pick, pairings, weeksIn, seasonTable, pickGame, deskFind, weekPuzzle, island, siteData, SQ64, SEASON, CLUB, ISLAND, PAGES, LEAGUE };
