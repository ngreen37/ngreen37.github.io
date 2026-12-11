/* Scores EVERY legal move of every position gen-human-pool.js kept, with native Stockfish, once, so any bot can be
 * graded on them afterward without an engine:
 *   node tests/human-eval.js --in=<pool.jsonl> --out=<scored.jsonl> [--depth=10] [--procs=5] [--below=1800] [--sf=<exe>]
 * Adds `ev` {uci: centipawns for the side to move, after that move}, `re` {uci: the reply that refutes it, as
 * Stockfish sees it} and `best`. A mate is 10000 less its length. */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const C = require(path.join(__dirname, '..', 'assets/js/pjcc-chess.js'));

const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith('--' + n + '=')); return h ? h.slice(n.length + 3) : d; };
const SF = arg('sf', 'C:/Users/Nate/Documents/checker-town/engine/stockfish/stockfish-windows-x86-64-universal.exe');
const DEPTH = +arg('depth', 10), PROCS = +arg('procs', 5), OUT = arg('out'), BELOW = +arg('below', Infinity);
const pool = fs.readFileSync(arg('in'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((q) => q.elo < BELOW);
const LIMIT = +arg('limit', pool.length);
if (!OUT) throw new Error('--out= is required');
fs.writeFileSync(OUT, '');

function engine() {
  const p = spawn(SF, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '', wait = null;
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (wait) wait(l); }
  });
  const until = (want, each) => new Promise((res) => { wait = (l) => { if (each) each(l); if (want(l)) { wait = null; res(l); } }; });
  const send = (s) => p.stdin.write(s + '\n');
  return {
    async init() { send('uci'); await until((l) => l === 'uciok'); send('setoption name Threads value 1'); send('setoption name Hash value 64'); send('isready'); await until((l) => l === 'readyok'); },
    async score(fen, n) {
      const byMove = {}, reply = {};
      send('ucinewgame'); send('setoption name MultiPV value ' + n); send('position fen ' + fen); send('go depth ' + DEPTH);
      await until((l) => l.startsWith('bestmove'), (l) => {
        if (!l.startsWith('info') || / (upper|lower)bound/.test(l)) return;
        const s = / score (cp|mate) (-?\d+)/.exec(l), pv = / pv (\S+)(?: (\S+))?/.exec(l);
        if (!s || !pv) return;
        byMove[pv[1]] = s[1] === 'cp' ? +s[2] : (+s[2] > 0 ? 10000 - +s[2] : -10000 - +s[2]);
        if (pv[2]) reply[pv[1]] = pv[2]; else delete reply[pv[1]];
      });
      return { byMove, reply };
    },
    quit() { send('quit'); }
  };
}
const uci = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '');

(async () => {
  let next = 0, done = 0, short = 0;
  const t0 = Date.now();
  const work = async () => {
    const e = engine();
    await e.init();
    while (next < LIMIT) {
      const q = pool[next++];
      const legal = C.legalMoves(C.parseFEN(q.fen)).map(uci);
      const { byMove: ev, reply: re } = await e.score(q.fen, legal.length);
      if (legal.some((u) => ev[u] === undefined)) { short++; continue; }
      const best = legal.reduce((a, u) => (ev[u] > ev[a] ? u : a), legal[0]);
      fs.appendFileSync(OUT, JSON.stringify(Object.assign({}, q, { best, ev, re })) + '\n');
      if (++done % 250 === 0) console.log(done + ' scored · ' + ((Date.now() - t0) / 1000 / done).toFixed(2) + ' s each');
    }
    e.quit();
  };
  await Promise.all(Array.from({ length: PROCS }, work));
  console.log('DONE ' + done + ' scored' + (short ? ', ' + short + ' dropped (a move came back unscored)' : '') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
})();
