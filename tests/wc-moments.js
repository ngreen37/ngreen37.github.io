/* wc-moments.js — the moves the tilted cut is built round (his 11-30 picks #3 #5 #6), for gen-broadcast.js.
     open   the move the video opens on
     find   the move it stops before, three to choose from: the one that punishes the mistake when the game played it,
            else what should have been played instead of the mistake
     why    a short line, played in see-through pieces, that shows why a move loses
   His desk.txt names any of them ("open 23. Qg4: …", "find 23... Na4", "why 23... Na4: Bxc4 Qxc4", or "none"); what it
   leaves out is picked here, off the game's own biggest mistake.
   ⛑ ENGINE-CHECKED, EVERY LINE: Game 5's video said a pawn could not be stopped with a legal move that stopped it. A line
   of his that does not win stops the render; a line of ours that does not win is not shown.
   ⚠ Stockfish 19, the one Checker Town ships (engine/stockfish), not the site's: Stockfish 10 misgrades grandmasters. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const C = require('../assets/js/pjcc-chess.js');

const EXE = process.env.STOCKFISH || path.join(os.homedir(), 'Documents', 'checker-town', 'engine', 'stockfish', 'stockfish-windows-x86-64-universal.exe');
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const MS = 1500;
const WINS = 200;          // centipawns: what a line has to end on to say it wins
const ONLY = 120;          // how far the move to find stands above the next
const CRISP = 3;           // a line shows something when it wins a piece, or mates
const LONGEST = 5;         // plies
const SEARCHED = 6;        // captures tried as "why can't they just take it?"

/* ── the engine ─────────────────────────────────────────────────────────────────────── */
let ENG = null;
function engine() {
  if (ENG) return ENG;
  if (!fs.existsSync(EXE)) return null;
  const sf = spawn(EXE, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '', hear = null;
  sf.on('error', () => {});
  sf.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const l = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (hear) hear(l);
    }
  });
  const say = (s) => sf.stdin.write(s + '\n');
  const until = (test, ms, on) => new Promise((res, rej) => {
    const t = setTimeout(() => { hear = null; rej(new Error('Stockfish did not answer')); }, ms);
    hear = (l) => { if (on) on(l); if (test(l)) { clearTimeout(t); hear = null; res(l); } };
  });
  const ready = (async () => {
    say('uci');
    await until((l) => l === 'uciok', 20000);
    say('setoption name Threads value ' + Math.max(1, Math.min(4, os.cpus().length - 2)));
    say('setoption name Hash value 256');
    say('isready');
    await until((l) => l === 'readyok', 20000);
  })();
  ENG = {
    /* The best lines of a position, the mover's point of view: [{ cp, pv: [uci…] }]. A mate counts 10000 less its length. */
    look: async (fen, ms, n) => {
      await ready;
      const got = {};
      say('setoption name MultiPV value ' + (n || 1));
      say('position fen ' + fen);
      say('go movetime ' + ms);
      await until((l) => l.startsWith('bestmove'), ms + 15000, (l) => {
        const m = /\bmultipv (\d+)\b.*?\bscore (cp|mate) (-?\d+)\b(?!.*(?:lower|upper)bound).*?\bpv (.+)$/.exec(l);
        if (m) got[m[1]] = { cp: m[2] === 'mate' ? (+m[3] > 0 ? 10000 - +m[3] : -10000 - +m[3]) : +m[3], pv: m[4].trim().split(/\s+/) };
      });
      return Object.keys(got).sort((a, b) => a - b).map((k) => got[k]);
    },
    quit: () => { try { say('quit'); sf.kill(); } catch (e) {} ENG = null; },
  };
  return ENG;
}

/* ── the game's positions ───────────────────────────────────────────────────────────── */
/* states[p] = the position after p plies. */
function states(game) {
  const out = [C.parseFEN(game.start || C.START_FEN)];
  game.moves.forEach((m, i) => {
    const from = C.sqFromName(m.from), to = C.sqFromName(m.to), promo = m.promo ? String(m.promo).toLowerCase() : null;
    const mv = C.legalMoves(out[i]).filter((x) => x.from === from && x.to === to && (!promo || (x.promo || '').toLowerCase() === promo))[0];
    if (!mv) throw new Error('move ' + (i + 1) + ' (' + m.san + ') is not legal');
    out.push(C.makeMove(out[i], mv));
  });
  return out;
}

const plain = (san) => String(san).replace(/0/g, 'O').replace(/[+#!?]+$/, '');
function bySan(S, san) { return C.legalMoves(S).filter((m) => plain(C.toSAN(S, m)) === plain(san))[0] || null; }
function byUci(S, u) {
  if (!u) return null;
  const from = C.sqFromName(u.slice(0, 2)), to = C.sqFromName(u.slice(2, 4)), promo = u[4] || null;
  return C.legalMoves(S).filter((m) => m.from === from && m.to === to && (!promo || (m.promo || '').toLowerCase() === promo))[0] || null;
}

/* A move as the board draws one: the converter's fields, so a castle brings its rook and an en passant its pawn. */
function drawn(S, mv) {
  const was = boardOf(S), piece = was[C.nameFromSq(mv.from)], next = C.makeMove(S, mv), is = boardOf(next);
  const from = C.nameFromSq(mv.from), to = C.nameFromSq(mv.to);
  let capture = null, rook = null;
  for (const sq in was) {
    if (sq === from) continue;
    if (is[sq] === was[sq] && sq !== to) continue;
    if (sq === to || !is[sq]) {
      if (isWhite(was[sq]) !== isWhite(piece)) capture = { sq: sq, piece: was[sq] };
      else if (was[sq].toLowerCase() === 'r') rook = { from: sq, to: null };
    }
  }
  if (rook) for (const sq in is) if (is[sq] === (isWhite(piece) ? 'R' : 'r') && !was[sq]) rook.to = sq;
  return { san: C.toSAN(S, mv), side: S.turn, piece: piece, from: from, to: to, capture: capture, rook: rook && rook.to ? rook : null,
    promo: mv.promo ? (S.turn === 'w' ? String(mv.promo).toUpperCase() : String(mv.promo).toLowerCase()) : null,
    check: C.inCheck(next, next.turn), mate: C.inCheck(next, next.turn) && !C.legalMoves(next).length };
}
function isWhite(p) { return p === p.toUpperCase(); }
function boardOf(S) {
  const out = {};
  for (let i = 0; i < 64; i++) if (S.b[i]) out[C.nameFromSq(i)] = S.b[i];
  return out;
}

/* What White has over Black, in pawns. */
function material(S) {
  let n = 0;
  for (let i = 0; i < 64; i++) if (S.b[i]) n += VALUE[S.b[i].toLowerCase()] * (isWhite(S.b[i]) ? 1 : -1);
  return n;
}

/* ⛑ The material once the dust settles, White's less Black's: every capture that pays played out, every check answered.
   Counted as the pieces stand, "Naxb2 Qh3 Nxd3+" won a piece (Game 6): the knight is simply taken back. */
function settled(S, depth) {
  const run = (P, lo, hi, d) => {
    const sign = P.turn === 'w' ? 1 : -1, held = C.inCheck(P, P.turn);
    let best = held ? -1000 : material(P) * sign;
    if (d <= 0) return material(P) * sign;
    if (!held) { if (best >= hi) return best; lo = Math.max(lo, best); }
    let list = C.legalMoves(P);
    if (!held) list = list.filter((m) => P.b[m.to] || m.promo);
    list.sort((a, b) => VALUE[(P.b[b.to] || 'k').toLowerCase()] - VALUE[(P.b[a.to] || 'k').toLowerCase()]);
    for (const m of list) {
      const v = -run(C.makeMove(P, m), -hi, -lo, d - 1);
      if (v > best) best = v;
      lo = Math.max(lo, v);
      if (lo >= hi) break;
    }
    return best;
  };
  return run(S, -10000, 10000, depth || 8) * (S.turn === 'w' ? 1 : -1);
}

/* "23... Na4 24. Bxc4 Qxc4": a line as it is written, from the move number it starts on. */
function written(list, ply) {
  return list.map((m, i) => {
    const p = ply + 1 + i, n = Math.ceil(p / 2);
    return (p % 2 ? n + '. ' : i === 0 ? n + '... ' : '') + m.san;
  });
}

/* A line cut where it has shown its point: the winner's move that leaves them furthest ahead once the dust settles, the
   earliest such; with how much that is. A mate is the point wherever it falls. */
function cut(S0, moves, winner) {
  const sign = winner === 'w' ? 1 : -1, start = material(S0) * sign;
  let S = S0, best = { at: 0, won: 0, mate: false };
  for (let i = 0; i < moves.length && i < LONGEST; i++) {
    const side = S.turn;
    S = C.makeMove(S, moves[i]);
    if (C.inCheck(S, S.turn) && !C.legalMoves(S).length) return side === winner ? { at: i + 1, won: 99, mate: true } : best;
    if (side !== winner) continue;
    const won = settled(S) * sign - start;
    if (won > best.won) best = { at: i + 1, won: won, mate: false };
  }
  return best;
}

function line(S, ucis) {
  const out = [];
  for (const u of ucis) {
    const mv = byUci(S, u);
    if (!mv) break;
    out.push(mv);
    S = C.makeMove(S, mv);
  }
  return out;
}

const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

/* What the line comes to, in words: facts off the board, never a verdict. */
function comesTo(won, mate, name) {
  if (mate) return 'Checkmate.';
  const what = won >= 8 ? 'the queen' : won >= 5 ? 'a rook' : 'a piece';
  return name + ' wins ' + what + '.';
}

/* A pawn one step from queening: what anybody would want to take, whatever it costs. */
function lastStep(S, sq) {
  const p = S.b[sq], rank = C.nameFromSq(sq)[1];
  return p === 'P' && rank === '7' || p === 'p' && rank === '2';
}

/* What a capture wins on the spot: the piece, less the taker when it can be taken back. */
function gains(S, m) {
  const T = C.makeMove(S, m), got = VALUE[(S.b[m.to] || 'p').toLowerCase()];
  return got - (C.legalMoves(T).some((x) => x.to === m.to) ? VALUE[S.b[m.from].toLowerCase()] : 0);
}

/* A take refuted: the winner's first move after it that mates, or takes back something worth at least as much. */
function refuted(S, moves, winner) {
  let T = C.makeMove(S, moves[0]);
  const worth = VALUE[S.b[moves[0].to].toLowerCase()];
  for (let i = 1; i < moves.length && i < LONGEST; i++) {
    const took = T.b[moves[i].to], side = T.turn;
    T = C.makeMove(T, moves[i]);
    const mate = C.inCheck(T, T.turn) && !C.legalMoves(T).length;
    if (side === winner && mate) return { at: i + 1, mate: true, took: null };
    if (side === winner && took && VALUE[took.toLowerCase()] >= Math.max(CRISP, worth)) return { at: i + 1, mate: false, took: took };
  }
  return null;
}

/* The line that shows why a position (after ply) is won for the winner, or null. The plainest first:
     take    the piece a viewer would want to take, taken, and what it costs
     punish  the winner to move: the best, until it has won something
     threat  the loser to move: what the winner does next, if nothing is done about it
     best    the loser's best, and it loses anyway
   ⚠ A TAKE IS ONE ANYBODY WOULD LOOK AT: it wins something on the spot. Without that, Game 6's was 24. Qxc8+, a queen for a
   rook, which nobody in the audience was asking about. */
const KINDS = ['take', 'punish', 'threat', 'best'];
async function whyLine(S, ply, winner, name, eng) {
  const loser = winner === 'w' ? 'b' : 'w';
  const tries = [];
  const holds = async (moves, T) => {
    for (const m of moves) T = C.makeMove(T, m);
    const r = await eng.look(C.toFEN(T), MS, 1);
    return r[0] && (T.turn === winner ? r[0].cp : -r[0].cp) >= WINS;    // ⛑ it wins material and not the game: not shown
  };
  const judge = async (moves, kind, from) => {
    const c = cut(from || S, moves, winner);
    if (!c.at || (c.won < CRISP && !c.mate) || (kind === 'threat' && c.at > 3)) return;
    const shown = moves.slice(0, c.at);
    if (c.mate || await holds(shown, from || S)) tries.push({ kind: kind, moves: shown, from: from || S, text: comesTo(c.won, c.mate, name), mate: c.mate });
  };
  if (S.turn === loser) {
    const takes = C.legalMoves(S).filter((m) => S.b[m.to] && (lastStep(S, m.to) || (VALUE[S.b[m.to].toLowerCase()] >= 3 && gains(S, m) > 0)))
      .sort((a, b) => gains(S, b) - gains(S, a)).slice(0, SEARCHED);
    for (const t of takes) {
      const T = C.makeMove(S, t);
      for (const r of await eng.look(C.toFEN(T), MS * 2, 3)) {
        if (r.cp < WINS) continue;
        let moves = [t].concat(line(T, r.pv)), c = refuted(S, moves, winner);
        if (!c) continue;
        moves = moves.slice(0, c.at);
        if (!c.mate) {
          // …with the biggest piece there is to take on that last move, if taking it wins as well
          let P = S;
          for (const m of moves.slice(0, -1)) P = C.makeMove(P, m);
          const more = C.legalMoves(P).filter((m) => P.b[m.to] && VALUE[P.b[m.to].toLowerCase()] > VALUE[c.took.toLowerCase()])
            .sort((a, b) => VALUE[P.b[b.to].toLowerCase()] - VALUE[P.b[a.to].toLowerCase()]);
          for (const m of more) {
            if (!await holds([m], P)) continue;
            moves[moves.length - 1] = m;
            c.took = P.b[m.to];
            break;
          }
          if (!await holds(moves, S)) continue;
        }
        tries.push({ kind: 'take', moves: moves, from: S, mate: c.mate, worth: c.mate ? 99 : VALUE[c.took.toLowerCase()],
          text: c.mate ? 'Checkmate.' : name + ' takes the ' + NAME[c.took.toLowerCase()] + '.' });
      }
    }
    if (!C.inCheck(S, S.turn)) {
      const f = C.toFEN(S).split(' ');
      f[1] = winner; f[3] = '-';
      const T = C.parseFEN(f.join(' '));
      const r = await eng.look(C.toFEN(T), MS, 1);
      if (r[0] && r[0].cp >= WINS) await judge(line(T, r[0].pv), 'threat', T);
    }
    // ⚠ never the loser handing over the piece they have just moved: "24. Nd6 exd6" explains nothing
    const r = await eng.look(C.toFEN(S), MS * 2, 1), list = r[0] && -r[0].cp >= WINS ? line(S, r[0].pv) : [];
    if (list.length > 1 && list[1].to !== list[0].to) await judge(list, 'best');
  } else {
    const r = await eng.look(C.toFEN(S), MS * 2, 1);
    if (r[0] && r[0].cp >= WINS) await judge(line(S, r[0].pv), 'punish');
  }
  if (!tries.length) return null;
  tries.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (b.mate - a.mate) || ((b.worth || 0) - (a.worth || 0)) || (a.moves.length - b.moves.length));
  const t = tries[0];
  const out = [];
  let T = t.from;
  for (const m of t.moves) { out.push(drawn(T, m)); T = C.makeMove(T, m); }
  const sans = t.kind === 'threat' ? out.map((m) => m.san) : written(out, ply);
  return { ply: ply, moves: out, sans: sans, text: t.text, kind: t.kind };
}

/* Of a game's lines, the plainest kind, and the later of two alike: "Why resign?" is what people ask. ⚠ Until 12-01 the
   first position to have any line won, and a slower search gave Game 6 a worse one. */
function strongest(list) {
  return list.filter(Boolean).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.ply - a.ply)[0] || null;
}

function whyWords(w) {
  return 'why, after ' + (w.ply ? Math.ceil(w.ply / 2) + (w.ply % 2 ? '.' : '...') : 'the start') + ': ' + w.sans.join(' ') + '   ' + w.text + (w.kind ? ' (' + w.kind + ')' : '');
}

/* A line he wrote himself: legal, and won at the end for whoever moved last, or nothing renders. */
async function hisLine(S, ply, sans, game, eng) {
  const out = [];
  let T = S;
  for (const s of sans) {
    const mv = bySan(T, s);
    if (!mv) throw new Error('"why": ' + s + ' is not legal there (' + C.toFEN(T) + ')');
    out.push(drawn(T, mv));
    T = C.makeMove(T, mv);
  }
  const last = out[out.length - 1], won = (settled(T) - material(S)) * (last.side === 'w' ? 1 : -1);
  if (!last.mate) {
    if (!eng) throw new Error('"why" cannot be checked: no Stockfish at ' + EXE);
    const r = await eng.look(C.toFEN(T), MS * 2, 1);
    const cp = r[0] ? (T.turn === last.side ? r[0].cp : -r[0].cp) : 0;
    if (cp < WINS) throw new Error('"why ' + sans.join(' ') + '" does not win: Stockfish has ' + (cp / 100).toFixed(1) + ' at its end');
  }
  return { ply: ply, moves: out, sans: written(out, ply), text: last.mate || won >= CRISP
    ? comesTo(won, last.mate, last.side === 'w' ? game.white_short : game.black_short) : '' };
}

/* ⭐ THREE MOVES TO CHOOSE FROM, one of them right (his 11-30). ⛑ THE RIGHT ONE IS RIGHT: Stockfish's first choice, asked twice,
   and each wrong one at least ONLY worse, so nobody who finds another good move is told they are wrong. The wrong ones
   are the tempting kind: a capture, a check, the same piece elsewhere, the engine's next, and, when it is the blunderer's
   turn, the move they played. `mine`: his own three, from desk.txt. Null when there are not two that are wrong enough. */
async function choices(S, ply, game, eng, mine) {
  const key = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? String(m.promo).toLowerCase() : '');
  const list = await eng.look(C.toFEN(S), MS * 3, 8), sure = (await eng.look(C.toFEN(S), MS * 2, 1))[0] || list[0];
  if (!list.length) return null;
  const cp = {};
  list.forEach((l) => { cp[l.pv[0]] = l.cp; });
  if (cp[sure.pv[0]] === undefined) cp[sure.pv[0]] = sure.cp;
  const top = cp[list[0].pv[0]] >= cp[sure.pv[0]] ? list[0].pv[0] : sure.pv[0], best = byUci(S, top);
  if (!best) return null;
  const worth = async (m) => {
    const k = key(m);
    if (cp[k] !== undefined) return cp[k];
    const T = C.makeMove(S, m);
    if (!C.legalMoves(T).length) return (cp[k] = C.inCheck(T, T.turn) ? 10000 : 0);
    const r = await eng.look(C.toFEN(T), Math.round(MS / 2), 1);
    return (cp[k] = r[0] ? -r[0].cp : 0);
  };
  const was = game.moves[ply - 1], played = bySan(S, was.san), punish = !!played && key(played) === key(best);
  let picks;
  if (mine && mine.length) {
    picks = mine.map((s) => { const m = bySan(S, s); if (!m) throw new Error('"find": ' + s + ' is not legal there (' + C.toFEN(S) + ')'); return m; });
    if (!picks.some((m) => key(m) === key(best))) throw new Error('"find": none of ' + mine.join(', ') + ' is the best move: Stockfish plays ' + C.toSAN(S, best));
    for (const m of picks) if (key(m) !== key(best) && cp[top] - await worth(m) < ONLY / 2) throw new Error('"find": ' + C.toSAN(S, m) + ' is as good as ' + C.toSAN(S, best) + ', so it cannot be a wrong answer');
  } else {
    const tempting = (m) => {
      const T = C.makeMove(S, m), got = S.b[m.to], rank = list.findIndex((l) => l.pv[0] === key(m));
      return (got ? 1.5 + VALUE[got.toLowerCase()] / 2 : 0) + (C.inCheck(T, T.turn) ? 1.5 : 0) + (rank > 0 ? 2.4 - 0.3 * rank : 0)
        + (S.b[m.from].toLowerCase() === S.b[best.from].toLowerCase() ? 1 : 0)
        - (VALUE[S.b[m.from].toLowerCase()] >= 3 && gains(S, m) < -2 ? 4 : 0);
    };
    const rest = C.legalMoves(S).filter((m) => key(m) !== key(best) && (punish || !played || key(m) !== key(played)))
      .sort((a, b) => tempting(b) - tempting(a)).slice(0, 14);
    const wrong = [];
    if (!punish) {
      if (!played || cp[top] - await worth(played) < ONLY) return null;
      wrong.push(played);
    }
    for (const m of rest) {
      if (wrong.length === 2) break;
      // ⚠ three squares, so three arrows that can be told apart: two to one square lie along each other
      if (m.to === best.to || wrong.some((x) => x.to === m.to) || cp[top] - await worth(m) < ONLY) continue;
      wrong.push(m);
    }
    if (wrong.length < 2) return null;
    picks = [best].concat(wrong);
    // the same every time this game is made, and not always first
    let seed = ply * 7 + ((game.match && game.match.game) || 0) * 13;
    for (let i = picks.length - 1; i > 0; i--) { const j = seed % (i + 1); seed = Math.floor(seed / 2) + 5; [picks[i], picks[j]] = [picks[j], picks[i]]; }
  }
  // ⚠ a choice is named without its + or #: on a mate the sign IS the answer (Bench League Week 1's 32... Bxf3#, 12-11)
  return { ply: ply, side: S.turn, mode: punish ? 'punish' : 'should', answer: drawn(S, best),
    options: picks.map((m) => ({ san: C.toSAN(S, m).replace(/[+#]$/, ''), from: C.nameFromSq(m.from), to: C.nameFromSq(m.to), best: key(m) === key(best) })) };
}

/* ── the pick ───────────────────────────────────────────────────────────────────────── */
/* The game's biggest mistake, when the broadcast graded one: the move, and the side it lost for. */
function keyPly(game) {
  const p = game.swing_ply, m = p > 0 ? game.moves[p - 1] : null;
  return game.marks && m && (m.cls === 'mistake' || m.cls === 'blunder') ? p : 0;
}

function clockText(s) {
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60) : Math.floor(s / 60) + ':' + two(s % 60);
}

/* ⛑ TRUE, OR NOT SAID: a move decided a game when its player lost it, and nothing after it ever gave the game back. */
function decided(game, ply) {
  const sign = game.result === '1-0' ? 1 : game.result === '0-1' ? -1 : 0, m = game.moves[ply - 1];
  return !!sign && m.side === (sign > 0 ? 'b' : 'w') && game.moves.slice(ply - 1).every((x) => x.eval != null && x.eval * sign >= 150);
}

/* The hook, when his desk.txt has none: facts only, like the rest of the desk the code writes. */
function hookLines(game, ply) {
  const m = game.moves[ply - 1], who = m.side === 'w' ? game.white_short : game.black_short;
  const before = game.moves.slice(0, ply - 1).reverse().filter((x) => x.side === m.side && x.clock != null)[0];
  const left = before && m.spent != null ? before.clock : null;
  const n = game.match ? 'Game ' + game.match.game : 'the game';
  if (keyPly(game) === ply && decided(game, ply)) {
    const first = m.clock != null && m.clock < 1200 ? who + ' has ' + minutes(m.clock) + ' left.'
      : m.spent >= 600 ? who + ' thinks for ' + Math.floor(m.spent / 60) + ' minutes.' : 'Move ' + m.move + ', ' + who + ' to play.';
    return [first, 'This move decides ' + n + '.'];
  }
  return [m.spent >= 600 ? who + ' thinks for ' + Math.floor(m.spent / 60) + ' minutes here.' : 'Move ' + m.move + ' of ' + n + '.',
    'Then plays ' + m.san.replace(/[+#]$/, '') + '.'];
  function minutes(s) { return s < 60 ? s + ' seconds' : Math.floor(s / 60) === 1 ? 'a minute' : Math.floor(s / 60) + ' minutes'; }
}

/* The move a quiet game opens on: the longest think past the opening. */
function longestThink(game) {
  let best = 0, at = 0;
  game.moves.forEach((m, i) => { if (i >= 16 && m.spent != null && m.spent > best) { best = m.spent; at = i + 1; } });
  return at || Math.min(game.moves.length, 20);
}

function findWords(f) {
  return 'find ' + (f.side === 'w' ? 'White' : 'Black') + '\'s best move, ' + Math.ceil(f.ply / 2) + (f.ply % 2 ? '.' : '...') + ' '
    + f.options.map((x, i) => 'ABC'[i] + ' ' + x.san + (x.best ? ' ✓' : '')).join('  ') + (f.mode === 'should' ? '   (what should have been played)' : '');
}

/* Fills game.open, game.find and game.why. `cue` is desk.txt's: { open, openLines, find, why, whyMoves }, a ply each, 0 for
   "none", absent for "you pick". */
async function pick(game, cue, log, eng) {
  cue = cue || {};
  eng = eng === undefined ? engine() : eng;
  const st = states(game), key = keyPly(game);
  const open = cue.open !== undefined ? cue.open : key || longestThink(game);
  if (open) game.open = { ply: open, lines: cue.openLines && cue.openLines.length ? cue.openLines : hookLines(game, open) };

  if (cue.find !== undefined) { if (cue.find) game.find = eng ? await choices(st[cue.find - 1], cue.find, game, eng, cue.findMoves) : { ply: cue.find }; }
  else if (key && eng) {
    // ⭐ HIS 11-30: "the best move (if capitalizing on opponent's mistake) or what they should have done (if it's the
    // blunderer's turn), up to about three choices"
    const f = key < game.moves.length ? await choices(st[key], key + 1, game, eng) : null;
    game.find = f && f.mode === 'punish' ? f : await choices(st[key - 1], key, game, eng);
  }
  if (game.find && game.find.options) log('  ' + findWords(game.find));
  if (!game.find) { delete game.find; if (key && eng && cue.find === undefined) log('  find: none (no two wrong answers far enough from the right one)'); }

  if (cue.why !== undefined) {
    if (cue.why) {
      const S = st[cue.why];
      if (cue.whyMoves && cue.whyMoves.length) game.why = await hisLine(S, cue.why, cue.whyMoves, game, eng);
      else if (eng) game.why = await auto(cue.why);
    }
  } else if (eng && (game.result === '1-0' || game.result === '0-1')) {
    // where the mistake was punished, else where it was made, else where the game was given up
    const at = !key ? [] : game.find && game.find.mode === 'punish' ? [key + 1] : [key].concat(key < game.moves.length ? [key + 1] : []);
    if (!game.moves[game.moves.length - 1].mate) at.push(game.moves.length);
    const found = [];
    for (const p of at) found.push(await auto(p));
    game.why = strongest(found);
    if (!game.why) log('  why: none short enough to show');
  }
  if (game.why) log('  ' + whyWords(game.why));
  if (!game.why) delete game.why;
  else game.why.head = game.why.kind === 'threat' ? 'THE THREAT'
    : game.why.ply === game.moves.length && (game.result === '1-0' || game.result === '0-1') ? 'WHY RESIGN?' : 'HERE\'S WHY';
  return game;

  async function auto(p) {
    const S = st[p], r = await eng.look(C.toFEN(S), MS, 1);
    if (!r[0]) return null;
    const w = r[0].cp >= 0 ? S.turn : S.turn === 'w' ? 'b' : 'w';
    return whyLine(S, p, w, w === 'w' ? game.white_short : game.black_short, eng);
  }
}

/* ⚠ On Windows the engine outlives the program that started it: every run ends by calling this. */
function done() { if (ENG) ENG.quit(); }

module.exports = { pick: pick, choices: choices, findWords: findWords, engine: engine, done: done, states: states, drawn: drawn, cut: cut, written: written, whyLine: whyLine,
  strongest: strongest, whyWords: whyWords, hisLine: hisLine, refuted: refuted, gains: gains, keyPly: keyPly, decided: decided, hookLines: hookLines, material: material, settled: settled, bySan: bySan, comesTo: comesTo, EXE: EXE };
