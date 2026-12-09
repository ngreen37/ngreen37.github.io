#!/usr/bin/env node
/* wc-tries.js — picking a deep dive's ways out (his 12-08: "multiple lines as applicable ... and why none work").
   For a position, Stockfish's line after each move you name, and with "null" what the other side threatens if nothing is done:
       node tests/wc-tries.js "<fen>" 7000 null Kc1 c3 Bxe5 Ke2 gxh5
   Each "if" line in a game folder's dive.txt comes from one of these, cut where its point is made (npm run wc -- --dive). */
'use strict';
const C = require('../assets/js/pjcc-chess.js');
const M = require('./wc-moments.js');

const [fen, msArg, ...tries] = process.argv.slice(2);
if (!fen || !tries.length) { console.log('usage: node tests/wc-tries.js "<fen>" <ms> null Kc1 c3 …'); process.exit(1); }
const ms = +msArg || 5000;
const sanLine = (f, ucis) => {
  let T = C.parseFEN(f);
  const out = [];
  for (const u of ucis) {
    const m = C.legalMoves(T).find((x) => C.nameFromSq(x.from) === u.slice(0, 2) && C.nameFromSq(x.to) === u.slice(2, 4) && (!u[4] || String(x.promo || '').toLowerCase() === u[4]));
    if (!m) break;
    out.push(C.toSAN(T, m));
    T = C.makeMove(T, m);
  }
  return out.join(' ');
};
(async () => {
  const eng = M.engine();
  if (!eng) throw new Error('no Stockfish at ' + M.EXE);
  const S = C.parseFEN(fen);
  const say = (label, f, r) => {
    const side = f.split(' ')[1], v = r[0] ? (side === 'w' ? r[0].cp : -r[0].cp) : 0;
    console.log(label.padEnd(16) + (Math.abs(v) > 9000 ? 'mate' : (v / 100).toFixed(2)).padEnd(8) + (r[0] ? sanLine(f, r[0].pv.slice(0, 14)) : '-'));
  };
  for (const t of tries) {
    if (t === 'null') {
      const p = fen.split(' ');
      p[1] = p[1] === 'w' ? 'b' : 'w';
      p[3] = '-';
      say('the threat', p.join(' '), await eng.look(p.join(' '), ms, 1));
      continue;
    }
    const m = M.bySan(S, t);
    if (!m) { console.log(t.padEnd(16) + 'not legal here'); continue; }
    const f = C.toFEN(C.makeMove(S, m));
    say('after ' + t, f, await eng.look(f, ms, 1));
  }
})().then(() => { M.done(); process.exit(0); }, (e) => { M.done(); console.error(e.message); process.exit(1); });
