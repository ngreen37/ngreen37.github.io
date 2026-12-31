/*! pjcc-game-review.js — always-free, client-side game review (Stockfish).
 *
 *  The chess.com model gates game review because THEY run the engine on their
 *  servers and pay per analysis. We run Stockfish in the visitor's own browser,
 *  so a full review costs the studio $0 — which is exactly why we can promise it
 *  free, forever, with no "one free review then pay" wall.
 *
 *  LIVE since 2026-07-16 (Nate: "let's turn reviews on") — ENABLED = true, everyone
 *  sees the Review button. The ?review=on/?review=off preview flag still works and
 *  is now a no-op while ENABLED is true. Same day: the BEST MOVE ARROW — when a
 *  played move wasn't the engine's best, a green arrow on the board points out
 *  what the best move was, alongside the existing "best was …" text.
 *
 *  It reuses the vendored single-threaded Stockfish (the Gauntlet's engine) on its
 *  OWN worker, tuned for evaluation instead of throttled play, and the perft-
 *  verified PJCCChess engine to replay the game and name moves. Nothing here throws
 *  or hangs: no engine / no worker / a dead search all degrade to a graceful notice.
 *
 *  API (window.PJCCReview):
 *    enabled()                 -> boolean  (ENABLED || private preview)
 *    available()               -> boolean  (Stockfish can run in this browser)
 *    open(movesStr, meta)      -> opens the review overlay for a UCI move list
 *        meta: { whiteName, blackName, whiteRating, blackRating, result, flip, onClose }
 *              (all optional, for the header)
 *              onClose  called once when the overlay goes away, however it was closed
 *              flip   true when the player sat on Black's side: the board, the bar and the
 *                     analysis board behind it are then drawn from there.
 *                     ⚠ OMITTED MEANS WHITE AT THE BOTTOM. Every door passes it (test:parktables counts them).
 */
(function (root) {
  'use strict';

  var ENABLED = true;                      // LIVE for everyone (Nate 2026-07-16)
  var LS_DEV  = 'pjcc.review.preview';
  var MOVETIME = 190;                       // ms per position — shallow but honest club-level

  // ---- private-preview flag (?review=on / ?review=off), persisted per browser ----
  try {
    var q = (root.location && root.location.search) || '';
    if (/[?&]review=on/i.test(q)) localStorage.setItem(LS_DEV, '1');
    else if (/[?&]review=off/i.test(q)) localStorage.removeItem(LS_DEV);
  } catch (e) {}
  function enabled() { try { return ENABLED || localStorage.getItem(LS_DEV) === '1'; } catch (e) { return ENABLED; } }

  function C() { return root.PJCCChess; }
  function available() {
    return typeof root.Worker !== 'undefined' && typeof root.WebAssembly !== 'undefined' && !!C();
  }

  /* ─────────────────────────── the engine (eval-parsing) ─────────────────────── */
  var BASE = '/assets/vendor/stockfish/';
  var WORKER_URL = BASE + 'stockfish.js#' + BASE + 'stockfish.wasm';
  var worker = null, wstate = 'idle', readyWaiters = [], cur = null;

  function post(c) { try { if (worker) worker.postMessage(c); } catch (e) {} }
  function flush(ok) { var w = readyWaiters; readyWaiters = []; w.forEach(function (r) { try { r(ok); } catch (e) {} }); }
  function dead() {
    if (wstate === 'dead') return;
    wstate = 'dead';
    try { if (worker) worker.terminate(); } catch (e) {}
    worker = null; flush(false);
    if (cur) { var c = cur; cur = null; if (c.timer) clearTimeout(c.timer); c.resolve(null); }
  }
  function onMsg(e) {
    var line = (typeof e.data === 'string') ? e.data : (e.data && e.data.data) || '';
    if (!line) return;
    if (wstate === 'booting') {
      if (line.indexOf('uciok') === 0) { post('isready'); return; }
      if (line.indexOf('readyok') === 0) { wstate = 'ready'; flush(true); return; }
    }
    if (!cur) return;
    if (line.indexOf('info') === 0 && line.indexOf(' score ') > -1) {
      var mm = line.match(/score (cp|mate) (-?\d+)/);
      if (mm) cur.score = { type: mm[1], val: parseInt(mm[2], 10) };
      var pm = line.match(/ pv ([a-h][1-8][a-h][1-8][qrbn]?)/);
      if (pm) cur.best = pm[1];
    } else if (line.indexOf('bestmove') === 0) {
      var bm = line.split(/\s+/)[1];
      if (bm && bm !== '(none)') cur.best = bm;
      var c = cur; cur = null; if (c.timer) clearTimeout(c.timer);
      c.resolve({ score: c.score, best: c.best });
    }
  }
  function boot() {
    if (wstate !== 'idle') return;
    if (!available()) { wstate = 'dead'; return; }
    wstate = 'booting';
    try {
      worker = new root.Worker(WORKER_URL);
      worker.onmessage = onMsg; worker.onerror = function () { dead(); };
      post('uci');
      setTimeout(function () { if (wstate !== 'ready') dead(); }, 9000);
    } catch (e) { dead(); }
  }
  function ready() {
    return new Promise(function (res) {
      if (wstate === 'ready') return res(true);
      if (wstate === 'dead') return res(false);
      readyWaiters.push(res);
      if (wstate === 'idle') boot();
    });
  }
  // Evaluate one FEN. Resolves { score:{type,val}, best } from the SIDE-TO-MOVE's POV, or null.
  function analyze(fen) {
    return ready().then(function (ok) {
      if (!ok) return null;
      return new Promise(function (res) {
        cur = { resolve: res, score: null, best: null, timer: null };
        cur.timer = setTimeout(function () { post('stop'); }, MOVETIME + 2000);
        post('position fen ' + fen);
        post('go movetime ' + MOVETIME);
      });
    });
  }

  /* ─────────────────────────── scoring helpers ───────────────────────────────── */
  // Side-to-move score → capped centipawns (mate folded to a large finite number).
  function cp(score) {
    if (!score) return 0;
    if (score.type === 'mate') return score.val > 0 ? 1500 : -1500;
    return Math.max(-1500, Math.min(1500, score.val));
  }
  // Lichess-style win% for the side to move, from its own centipawns.
  function winPct(c) { return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1); }
  function accFromLoss(loss) { // loss in win-% points → per-move accuracy %
    var a = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
    return Math.max(0, Math.min(100, a));
  }
  /* ══ WHAT THIS SCALE ACTUALLY MEASURES — CALIBRATED 2026-08-14 ═══════════════════════
     Nate: "can we check the rating on the Checker Town champion? They eventually blundered
     their queen but played 76% — seems high. Maybe just luck or do we need to dial it in?"

     Not luck. Measured by playing players of KNOWN strength and running analyzeGame() over
     the result — a random legal mover as the floor, then the real ladder bots:

         a RANDOM legal mover        33 - 35 %
         floor 1  (advertised 350)   78 - 84 %
         floor 10 (advertised 1800)  73 - 93 %

     ⚠⚠ TWO THINGS TO TAKE FROM THAT, AND THE SECOND ONE IS THE IMPORTANT ONE.

     1. 76% for floor 1 is CORRECT, and it is a fact about the BOT, not about this file.
        pjcc-gauntlet-engine's own note says skill 0 is already ~1350 and there is no dial
        below it, so everything advertised under 1400 gets its weakness from `blunder` — a
        share of moves played at random. Floor 1's share is 0.36. So the Checker Town
        champion is a ~1350 player who throws away roughly one move in three, and between
        the throwaways it really does play well. Hanging a queen and still scoring 76 is
        the honest description of that opponent. It is also why he noticed.

     2. THE SCALE DOES NOT RANK THE LADDER. Floor 1 scores the SAME as floor 10, sometimes
        higher. Two reasons compound: a stronger bot steers into sharper positions where
        every eval swings more (floor 10 collects the inaccuracies and mistakes), and once
        a game is decided every remaining move scores ~100 because there is no win% left to
        lose — and floor 1's games get decided early and then coast. So accuracy % answers
        "how close to the engine was each move", which is NOT the same question as "how
        well did this person play", and a reader will assume it is.

     ⚑ LEFT AS IT IS ON PURPOSE. Fixing (2) means changing the number on every review the
     site has ever shown — a weighted mean that punishes blunders, or ignoring plies after
     the game is decided — and that is a call about what the whole feature claims, not a
     bug fix. The rating now printed beside each score (see renderReport) is the cheap half
     of the remedy: it gives the percentage the scale it was missing.
     ⚠ A PER-GAME "PLAYED AT" RATING DOES NOT WORK EITHER (2026-09-14, tests/sim-review.js):
     400 bot games, best feature (centipawn loss) misses by ±815 per game on a 350–1250
     ladder. Do not print one from a single game. ═══════════════════════════════════════ */
  /* 2026-07-27 — the opening is graded on a wider band than the middlegame.
     Two reasons, both learned from Nate's 1.e4 d6 game:
       · The book can never cover everything. The moment a game steps one ply off a
         known line, a perfectly respectable developing move was being measured against
         the engine's single favorite and shipped back as an "Inaccuracy".
       · At review depth the gap between two sound opening moves is mostly noise —
         20-30 centipawns, which is nothing, and which the same search would revise if
         you let it think longer.
     A real early disaster still lands: hanging a piece on move three swings far past
     these bands and still reads Mistake or Blunder. */
  var OPENING_PLIES = 16;                       // the first eight moves each
  function classOf(isBest, winLoss, ply) {
    if (isBest) return 'best';
    var early = ply < OPENING_PLIES;
    if (winLoss < (early ? 3 : 2))   return 'good';
    if (winLoss < (early ? 9 : 5))   return 'ok';
    if (winLoss < (early ? 16 : 10)) return 'inaccuracy';
    if (winLoss < 20) return 'mistake';
    return 'blunder';
  }
  var LABEL = { book: 'Book', best: 'Best', good: 'Good', ok: 'Solid', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };
  var MARK  = { book: '📖', best: '★', good: '✓', ok: '·', inaccuracy: '?!', mistake: '?', blunder: '??' };

  /* ─────────────────────────── replay + analyze ──────────────────────────────── */
  function replay(movesStr) {
    var Cc = C(), S = Cc.parseFEN(Cc.START_FEN);
    var fens = [Cc.toFEN(S)], moves = [];
    var list = (movesStr || '').trim() ? movesStr.trim().split(/\s+/) : [];
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) break;
      var m = Cc.findMove(S, Cc.sqFromName(u.slice(0, 2)), Cc.sqFromName(u.slice(2, 4)), u[4] || null);
      if (!m) break;
      moves.push({ san: Cc.toSAN(S, m), uci: u, mover: S.turn, from: m.from, to: m.to });
      S = Cc.makeMove(S, m);
      fens.push(Cc.toFEN(S));
    }
    return { fens: fens, moves: moves };
  }

  // Analyze a whole game → report. onProgress(done,total) is called as it grinds.
  function analyzeGame(movesStr, onProgress) {
    var r = replay(movesStr), fens = r.fens, moves = r.moves, N = moves.length;
    var evals = new Array(fens.length), bests = new Array(fens.length);
    var idx = 0;
    function step() {
      if (idx >= fens.length) return Promise.resolve();
      return analyze(fens[idx]).then(function (res) {
        evals[idx] = res ? cp(res.score) : 0;         // side-to-move POV
        bests[idx] = res ? res.best : null;
        idx++;
        if (onProgress) onProgress(idx, fens.length);
        return step();
      });
    }
    return step().then(function () { return grade(fens, moves, evals, bests); });
  }

  /* ⭐ THE VERDICT, APART FROM THE ENGINE (2026-09-21). The Tournament Board grades title-match
     games in Node (tests/gen-godot-game.js) with deeper evals than a browser can afford — but by
     THESE rules, so a move never reads one way here and another in a clip.
     evals/bests are side-to-move POV, one per entry in fens (the position before each move). */
  function grade(fens, moves, evals, bests) {
      var N = moves.length;
      var plies = [], accSum = { w: 0, b: 0 }, accN = { w: 0, b: 0 }, evalW = [];
      for (var i = 0; i < fens.length; i++) {
        var stm = fens[i].split(' ')[1];               // side to move at position i
        evalW.push(stm === 'w' ? evals[i] : -evals[i]); // graph in White's favor
      }
      // Opening theory (Nate: the first moves "are usually book moves", not blunders).
      // A move that follows a known line is tagged Book and left out of the accuracy
      // math — it measures preparation, not calculation. Degrades to no book if the
      // module isn't present.
      var op = (root.PJCCOpenings && root.PJCCOpenings.classify)
        ? root.PJCCOpenings.classify(moves.map(function (m) { return m.uci; }))
        : { bookPlies: 0, name: null, eco: null };
      for (var k = 0; k < N; k++) {
        var mover = moves[k].mover;                     // 'w' | 'b'
        var inBook   = k < op.bookPlies;
        var cpBefore = evals[k];                        // mover POV (mover is side to move at k)
        var cpAfter  = -evals[k + 1];                   // after the move it's the opponent's POV → negate
        var winLoss  = Math.max(0, winPct(cpBefore) - winPct(cpAfter));
        var cpLoss   = Math.max(0, cpBefore - cpAfter);
        var isBest   = bests[k] ? (bests[k] === moves[k].uci) : (winLoss < 1);
        var cls      = inBook ? 'book' : classOf(isBest, winLoss, k);
        var bestSan  = null, bestFrom = null, bestTo = null;
        if (!inBook && !isBest && bests[k]) {
          try {
            var Cc = C(), Sb = Cc.parseFEN(fens[k]), bu = bests[k];
            var bm = Cc.findMove(Sb, Cc.sqFromName(bu.slice(0, 2)), Cc.sqFromName(bu.slice(2, 4)), bu[4] || null);
            if (bm) { bestSan = Cc.toSAN(Sb, bm); bestFrom = bm.from; bestTo = bm.to; }
          } catch (e) {}
        }
        if (!inBook) { var a = accFromLoss(winLoss); accSum[mover] += a; accN[mover] += 1; }
        plies.push({ n: k, san: moves[k].san, mover: mover, cls: cls, winLoss: winLoss,
                     cpLoss: cpLoss, bestSan: bestSan, bestFrom: bestFrom, bestTo: bestTo,
                     from: moves[k].from, to: moves[k].to });
      }
      var turning = plies.filter(function (p) { return p.cls === 'blunder' || p.cls === 'mistake'; })
                         .sort(function (a, b) { return b.winLoss - a.winLoss; }).slice(0, 3);
      return {
        fens: fens, moves: moves, evalW: evalW, plies: plies, turning: turning,
        opening: op,
        accuracy: { w: accN.w ? Math.round(accSum.w / accN.w * 10) / 10 : null,
                    b: accN.b ? Math.round(accSum.b / accN.b * 10) / 10 : null }
      };
  }

  /* ─────────────────────────── the overlay UI ────────────────────────────────── */
  var GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
  var PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

  // mover-POV centipawns → a whole percent that never reads as a certainty
  function odds(c) { return Math.max(1, Math.min(99, Math.round(winPct(c)))); }

  // "Nxh7" → "knight takes pawn on h7", read off the board BEFORE the move
  function sayMove(fen, from, to, san) {
    var Cc = C(), b = Cc.parseFEN(fen).b, pc = b[from], cap = b[to];
    if (!pc) return '';
    var name = PIECE[pc.toLowerCase()], sq = Cc.nameFromSq(to), out;
    if (!cap && name === 'pawn' && from % 8 !== to % 8) cap = 'p';        // en passant
    if (/^O-O-O/.test(san)) out = 'castles queenside';
    else if (/^O-O/.test(san)) out = 'castles kingside';
    else out = name + (cap ? ' takes ' + PIECE[cap.toLowerCase()] + ' on ' : ' to ') + sq;
    var pr = /=([QRBN])/.exec(san);
    if (pr) out += ', becomes a ' + PIECE[pr[1].toLowerCase()];
    return out + (/#/.test(san) ? ', checkmate' : /\+/.test(san) ? ', check' : '');
  }
  function styles() {
    if (document.getElementById('pgr-css')) return;
    var s = document.createElement('style'); s.id = 'pgr-css';
    s.textContent =
      '.pgr-ov{position:fixed;inset:0;z-index:9999;background:rgba(8,5,22,.86);backdrop-filter:blur(3px);' +
        'display:flex;align-items:center;justify-content:center;padding:16px;font-family:Poppins,Poppins Fallback,system-ui,sans-serif}' +
      '.pgr-card{background:#160c33;border:1px solid #3a2a6a;border-radius:16px;max-width:840px;width:100%;' +
        'max-height:92vh;overflow:auto;box-shadow:0 30px 80px -20px rgba(0,0,0,.7);color:#e9e2ff}' +
      '.pgr-hd{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #2a1f52;position:sticky;top:0;background:#160c33;z-index:2}' +
      '.pgr-hd h3{margin:0;font-size:1.02rem;color:#F5C518;font-weight:800;letter-spacing:.02em;white-space:nowrap}' +
      '.pgr-hd .pgr-sub{font-size:.76rem;color:#9a8fd4}' +
      '.pgr-x{margin-left:auto;background:#241847;border:1px solid #4a3a86;color:#cdbcf2;border-radius:8px;' +
        'width:32px;height:32px;font-size:16px;cursor:pointer;line-height:1}' +
      '.pgr-x:hover{border-color:#F5C518;color:#F5C518}' +
      '.pgr-body{padding:16px 18px}' +
      '.pgr-prog{height:8px;background:#241847;border-radius:99px;overflow:hidden;margin:8px 0 6px}' +
      '.pgr-prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,#6bffb8,#F5C518);transition:width .2s}' +
      '.pgr-note{font-size:.8rem;color:#9a8fd4;text-align:center;margin:8px 0}' +
      '.pgr-grid{display:grid;grid-template-columns:auto 1fr;gap:18px}' +
      '@media(max-width:640px){.pgr-grid{grid-template-columns:1fr}}' +
      '.pgr-left{display:flex;flex-direction:column;gap:10px;align-items:center}' +
      '.pgr-boardwrap{display:flex;gap:8px}' +
      '.pgr-bar{width:12px;border-radius:6px;overflow:hidden;background:#111;border:1px solid #2a1f52;position:relative;flex-shrink:0}' +
      '.pgr-bar i{position:absolute;left:0;right:0;bottom:0;background:#f0eee8;transition:height .25s}' +
      '.pgr-bar--flip i{top:0;bottom:auto}' +
      '.pgr-nav{display:flex;gap:6px;align-items:center;justify-content:center}' +
      '.pgr-nav button{background:#241847;border:1px solid #4a3a86;color:#cdbcf2;border-radius:8px;padding:6px 12px;cursor:pointer;font-size:14px}' +
      '.pgr-nav button:hover{border-color:#F5C518;color:#F5C518}' +
      '.pgr-nav span{font-size:.78rem;color:#9a8fd4;min-width:88px;text-align:center}' +
      '.pgr-acc{display:flex;gap:10px;justify-content:center;margin-bottom:10px}' +
      '.pgr-accbox{flex:1;max-width:180px;background:#1c1140;border:1px solid #2a1f52;border-radius:10px;padding:8px 10px;text-align:center}' +
      '.pgr-accbox b{display:block;font-size:1.3rem;color:#fff}.pgr-accbox small{color:#9a8fd4;font-size:.7rem;letter-spacing:.06em}' +
      /* the rating reads as a fact about the player, so it is quieter than the accuracy
         and separated from the name by a rule rather than another middle dot */
      '.pgr-rated{display:block;margin-top:5px;padding-top:5px;border-top:1px solid #2a1f52;' +
        'font-style:normal;font-size:.68rem;letter-spacing:.06em;color:#7f74b4}' +
      '.pgr-chip{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:middle;border:1px solid #6a5a9a}' +
      '.pgr-chip-w{background:#f0eee8}.pgr-chip-b{background:#4a3585}' +
      '.pgr-graph{width:100%;height:46px;display:block;margin:4px 0 12px;background:#0f0a26;border:1px solid #2a1f52;border-radius:8px}' +
      '.pgr-moves{max-height:320px;overflow:auto;scroll-padding-top:26px;font-size:.85rem}' +
      '.pgr-mv{display:grid;grid-template-columns:30px minmax(0,1fr) minmax(0,1fr);gap:4px;align-items:center;padding:1px 0}' +
      '.pgr-mv:nth-child(odd){background:rgba(255,255,255,.025)}' +
      '.pgr-mv.pgr-mvhd{position:sticky;top:0;z-index:1;background:#160c33;border-bottom:1px solid #2a1f52;font-size:.7rem;color:#9a8fd4;letter-spacing:.04em;padding:0 0 4px}' +
      '.pgr-mvhd>span{padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.pgr-no{color:#7d6bb0;font-family:"Share Tech Mono","Share Tech Mono Fallback",monospace;text-align:right}' +
      '.pgr-cell{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;min-height:34px;padding:4px 8px;' +
        'background:none;border:0;border-radius:7px;color:inherit;font:inherit;text-align:left;cursor:pointer}' +
      '@media(pointer:coarse){.pgr-cell{min-height:44px}}' +
      '.pgr-cell:hover{background:#20153f}.pgr-cell.sel{background:#2a1a5e;outline:1px solid #F5C518}' +
      '.pgr-san{font-weight:700;white-space:nowrap}' +
      '.pgr-tag{font-size:.7rem;font-weight:800;padding:1px 7px;border-radius:99px;white-space:nowrap}' +
      '@media(max-width:520px){.pgr-cell .pgr-lbl{display:none}}' +
      '.pgr-opening{text-align:center;font-size:.82rem;color:#cdbcf2;margin:0 0 10px}.pgr-opening b{color:#d9c9ff}.pgr-opening small{color:#8f82c8;letter-spacing:.05em}' +
      '.pgr-c-book{color:#c3b4ff;background:rgba(160,140,230,.14)}' +
      '.pgr-c-best{color:#6bffb8;background:rgba(107,255,184,.12)}.pgr-c-good{color:#a9e5ff;background:rgba(120,190,255,.1)}' +
      '.pgr-c-ok{color:#c7bdf0;background:rgba(160,150,220,.1)}.pgr-c-inaccuracy{color:#ffd77a;background:rgba(245,197,24,.12)}' +
      '.pgr-c-mistake{color:#ff9e6b;background:rgba(255,140,80,.14)}.pgr-c-blunder{color:#ff6b6b;background:rgba(255,80,80,.16)}' +
      '.pgr-best{font-size:.78rem;color:#9a8fd4;margin-top:8px;min-height:1.2em}.pgr-best b{color:#6bffb8}' +
      '.pgr-turn{margin-top:14px;font-size:.8rem;color:#c7bdf0}.pgr-turn h4{margin:0;color:#F5C518;font-size:.8rem;letter-spacing:.06em;text-transform:uppercase}' +
      '.pgr-turn-sub{margin:2px 0 8px;font-size:.74rem;color:#9a8fd4}' +
      '.pgr-tp{display:block;width:100%;margin:0 0 8px;padding:10px 12px;background:#1c1140;border:1px solid #2a1f52;border-left:3px solid #ff9e6b;' +
        'border-radius:10px;color:inherit;font:inherit;text-align:left;cursor:pointer}' +
      '.pgr-tp.pgr-tp-blunder{border-left-color:#ff6b6b}.pgr-tp:hover,.pgr-tp.sel{border-color:#F5C518}' +
      '.pgr-tp>span{display:block}' +
      '.pgr-tp>.pgr-tp-top{display:flex;align-items:center;gap:8px;font-size:.74rem;color:#9a8fd4}' +
      '.pgr-tp-go{margin-left:auto;color:#F5C518;font-weight:700}' +
      '.pgr-tp-what{margin:6px 0 8px;font-size:.84rem;line-height:1.45;color:#e9e2ff}' +
      '.pgr-tp-what b{white-space:nowrap}.pgr-tp-what i{font-style:normal;color:#9a8fd4}' +
      '.pgr-tp-bar{position:relative;height:6px;border-radius:99px;background:#2a1f52;overflow:hidden}' +
      '.pgr-tp-bar i,.pgr-tp-bar em{position:absolute;top:0;bottom:0;left:0}' +
      '.pgr-tp-bar i{background:#9a8fd4}.pgr-tp-bar em{background:#ff9e6b}.pgr-tp-blunder .pgr-tp-bar em{background:#ff6b6b}' +
      '.pgr-tp-odds{margin-top:4px;font-size:.74rem;color:#9a8fd4}.pgr-tp-odds b{color:#e9e2ff}' +
      '.pgr-foot{font-size:.72rem;color:#6f5fb0;text-align:center;margin-top:14px}';
    document.head.appendChild(s);
  }

  // Where square i is drawn, in files and ranks from the top left. Flipped, a8 is the bottom right.
  function fileOf(i, flip) { return flip ? 7 - (i % 8) : i % 8; }
  function rankOf(i, flip) { return flip ? 7 - ((i / 8) | 0) : (i / 8) | 0; }

  function boardSVG(fen, hi, arrow, flip) {
    var S = C().parseFEN(fen), b = S.b, sq = '', pc = '', mk = '';
    // colors come from THE CHESS CANON tokens (_pjcc-22-chess-canon.scss) — the
    // review board matches the Park Tables + Academy boards (Nate: "always uniform").
    // Inline SVG resolves var(--…) from the page; fallbacks mirror the partial.
    for (var i = 0; i < 64; i++) {
      var x = fileOf(i, flip), y = rankOf(i, flip), dark = (x + y) % 2 === 1;
      sq += '<rect x="' + (x * 10) + '" y="' + (y * 10) + '" width="10" height="10" fill="' + (dark ? 'var(--chess-dk, #5c371d)' : 'var(--chess-lt, #b78241)') + '"/>';
      if (hi && (i === hi.from || i === hi.to))
        mk += '<rect x="' + (x * 10) + '" y="' + (y * 10) + '" width="10" height="10" fill="rgba(245,197,24,0.42)"/>';
      var p = b[i];
      if (p) {
        var white = p === p.toUpperCase(), g = GLYPH[p.toLowerCase()];
        pc += '<text x="' + (x * 10 + 5) + '" y="' + (y * 10 + 7.9) + '" text-anchor="middle" font-size="8.6" ' +
          'fill="' + (white ? 'var(--piece-w-fill, #fff)' : 'var(--piece-b-fill, #4a3585)') +
          '" stroke="' + (white ? 'var(--piece-w-line, #2f2440)' : 'var(--piece-b-line, #f2e9ff)') +
          '" stroke-width="0.42">' + g + '</text>';
      }
    }
    // BEST MOVE ARROW (Nate 2026-07-16): when the played move wasn't the engine's
    // best, a green arrow points from where the best move started to where it went.
    // Drawn ABOVE the pieces so it can't hide under them.
    var ar = '';
    if (arrow && arrow.from != null && arrow.to != null && arrow.from !== arrow.to) {
      var x1 = fileOf(arrow.from, flip) * 10 + 5, y1 = rankOf(arrow.from, flip) * 10 + 5;
      var x2 = fileOf(arrow.to, flip) * 10 + 5,  y2 = rankOf(arrow.to, flip) * 10 + 5;
      var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
      var ux = dx / len, uy = dy / len;                 // unit vector along the arrow
      var bx = x2 - ux * 3.4, by = y2 - uy * 3.4;       // where the head begins
      var pxp = -uy, pyp = ux;                          // perpendicular, for the head's corners
      ar = '<g opacity="0.9">' +
        '<line x1="' + (x1 + ux * 2).toFixed(1) + '" y1="' + (y1 + uy * 2).toFixed(1) +
          '" x2="' + bx.toFixed(1) + '" y2="' + by.toFixed(1) +
          '" stroke="#2fbf71" stroke-width="1.8" stroke-linecap="round"/>' +
        '<polygon points="' + x2.toFixed(1) + ',' + y2.toFixed(1) + ' ' +
          (bx + pxp * 2.1).toFixed(1) + ',' + (by + pyp * 2.1).toFixed(1) + ' ' +
          (bx - pxp * 2.1).toFixed(1) + ',' + (by - pyp * 2.1).toFixed(1) +
          '" fill="#2fbf71"/></g>';
    }
    return '<svg viewBox="0 0 80 80" width="240" height="240" xmlns="http://www.w3.org/2000/svg" style="border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.4)">' +
      sq + mk + pc + ar + '</svg>';
  }

  // THE DRAWN BOARD (2026-07-24 Nate: "the level-9 Gauntlet board and pieces — make that the
  // board used for … the review"). Same canon woods, but the pieces are the shared DRAWN set
  // (PJCCPieces.draw — the exact renderer the Gauntlet uses), which stays crisp at review size
  // where the tiny SVG glyphs muddied and read color-inverted. Squares/highlight/arrow are
  // canvas too, so it's one texture. Woods + livery still come straight from the canon tokens.
  // Falls back to the SVG board wherever PJCCPieces isn't loaded, so a review never renders empty.
  var REVIEW_PX = 240;
  function drawBoard(host, fen, hi, arrow, flip) {
    if (!host) return;
    if (!window.PJCCPieces) { host.innerHTML = boardSVG(fen, hi, arrow, flip); return; }
    var dpr = Math.min(2, window.devicePixelRatio || 1), tile = REVIEW_PX / 8;
    var cv = host.firstChild;
    if (!cv || cv.tagName !== 'CANVAS') {
      host.innerHTML = ''; cv = document.createElement('canvas');
      cv.style.width = REVIEW_PX + 'px'; cv.style.height = REVIEW_PX + 'px';
      cv.style.borderRadius = '6px'; cv.style.boxShadow = '0 4px 16px rgba(0,0,0,.4)';
      cv.style.display = 'block'; host.appendChild(cv);
    }
    cv.width = REVIEW_PX * dpr; cv.height = REVIEW_PX * dpr;
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, REVIEW_PX, REVIEW_PX);
    var css = getComputedStyle(document.documentElement);
    function v(k, d) { var x = css.getPropertyValue(k).trim(); return x || d; }
    var LT = v('--chess-lt', '#b78241'), DK = v('--chess-dk', '#5c371d');
    var PAL = { wFill: v('--piece-w-fill', '#fff'), wEdge: v('--piece-w-line', '#2f2440'),
                bFill: v('--piece-b-fill', '#4a3585'), bEdge: v('--piece-b-line', '#f2e9ff') };
    var S = C().parseFEN(fen), b = S.b, i, x, y;
    // ⚠ PAINTED ONCE A MOVE: if his board's picture comes after this, the same position is painted again
    var mark = host.pgrMark = {};
    var again = function () { if (host.pgrMark === mark) drawBoard(host, fen, hi, arrow, flip); };
    PJCCPieces.board(ctx, 0, 0, REVIEW_PX, { lt: LT, dk: DK, again: again });
    PJCCPieces.ready(again, true);
    for (i = 0; i < 64; i++) {
      x = fileOf(i, flip); y = rankOf(i, flip);
      if (hi && (i === hi.from || i === hi.to)) { ctx.fillStyle = 'rgba(245,197,24,0.42)'; ctx.fillRect(x * tile, y * tile, tile, tile); }
    }
    for (i = 0; i < 64; i++) {
      var p = b[i]; if (!p) continue; x = fileOf(i, flip); y = rankOf(i, flip);
      PJCCPieces.draw(ctx, x * tile + tile / 2, y * tile + tile / 2, tile * PJCCPieces.FIT, p.toUpperCase(), p === p.toUpperCase() ? 'w' : 'b', PAL);
    }
    if (arrow && arrow.from != null && arrow.to != null && arrow.from !== arrow.to) {
      var x1 = fileOf(arrow.from, flip) * tile + tile / 2, y1 = rankOf(arrow.from, flip) * tile + tile / 2;
      var x2 = fileOf(arrow.to, flip) * tile + tile / 2, y2 = rankOf(arrow.to, flip) * tile + tile / 2;
      var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / len, uy = dy / len;
      var hl = tile * 0.34, bx = x2 - ux * hl, by = y2 - uy * hl, pxp = -uy, pyp = ux, hw = tile * 0.21;
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#2fbf71'; ctx.fillStyle = '#2fbf71';
      ctx.lineWidth = tile * 0.18; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1 + ux * tile * 0.2, y1 + uy * tile * 0.2); ctx.lineTo(bx, by); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(bx + pxp * hw, by + pyp * hw); ctx.lineTo(bx - pxp * hw, by - pyp * hw); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function open(movesStr, meta) {
    meta = meta || {};
    styles();
    var ov = document.createElement('div'); ov.className = 'pgr-ov';
    var names = esc((meta.whiteName || 'White') + ' vs ' + (meta.blackName || 'Black')) +
      (meta.result ? ' · <span style="white-space:nowrap">' + esc(meta.result) + '</span>' : '');
    ov.innerHTML =
      '<div class="pgr-card"><div class="pgr-hd"><h3>Game Review</h3>' +
        '<span class="pgr-sub">' + names + '</span>' +
        '<button class="pgr-x" aria-label="Close">✕</button></div>' +
      '<div class="pgr-body" id="pgr-body">' +
        '<p class="pgr-note" id="pgr-status">Warming up the engine…</p>' +
        '<div class="pgr-prog"><i id="pgr-bar"></i></div>' +
        '<p class="pgr-note" style="font-size:.72rem">Analysis runs entirely in your browser — always free.</p>' +
      '</div></div>';
    document.body.appendChild(ov);
    document.body.style.overflow = 'hidden';
    /* ⚠ onClose IS TOLD ONCE, HOWEVER IT WAS CLOSED (the ✕, Escape, a click outside). The town's replay
       door uses it to go home: the review opens over the park's lobby there, and closing it used to
       leave you standing in the lobby of a room you never asked for. */
    var told = false;
    function close() {
      try { ov.remove(); document.body.style.overflow = ''; } catch (e) {}
      if (told || typeof meta.onClose !== 'function') return;
      told = true;
      try { meta.onClose(); } catch (e) {}
    }
    ov.querySelector('.pgr-x').onclick = close;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', function esc2(e) {
      if (e.key !== 'Escape') return;
      /* ⚠ ONE ESCAPE, ONE LAYER: with the analysis board open on top, that is what the key closes.
         It used to take this down with it, and from the town's door that is the way home. */
      if (document.querySelector('.pab-ov')) return;
      close(); document.removeEventListener('keydown', esc2);
    });

    if (!available()) {
      document.getElementById('pgr-body').innerHTML =
        '<p class="pgr-note">Game review needs the analysis engine, which this browser can\'t run. ' +
        'Try a desktop browser — the review is always free when it works.</p>';
      return;
    }

    var total = 1;
    analyzeGame(movesStr, function (done, tot) {
      total = tot;
      var st = document.getElementById('pgr-status'), bar = document.getElementById('pgr-bar');
      if (st) st.textContent = 'Analyzing… move ' + Math.min(done, tot) + ' of ' + tot;
      if (bar) bar.style.width = Math.round(done / tot * 100) + '%';
    }).then(function (rep) {
      if (!ov.isConnected) return;
      if (!rep.plies.length) {
        document.getElementById('pgr-body').innerHTML = '<p class="pgr-note">No moves to review yet.</p>';
        return;
      }
      renderReport(ov, rep, meta);
    }).catch(function () {
      var b = document.getElementById('pgr-body');
      if (b) b.innerHTML = '<p class="pgr-note">The review couldn\'t finish on this browser. It\'s always free when it runs — try again on desktop.</p>';
    });
  }

  function renderReport(ov, rep, meta) {
    meta = meta || {};
    var body = document.getElementById('pgr-body');
    var accW = rep.accuracy.w == null ? '—' : rep.accuracy.w.toFixed(1);
    var accB = rep.accuracy.b == null ? '—' : rep.accuracy.b.toFixed(1);
    // Name the accuracy boxes (Nate 2026-07-22: "the review has the colors … swapped").
    // The math attributes each move to its own color correctly; the confusion was that an
    // unnamed "White accuracy / Black accuracy" reads as reversed when YOU played Black. So
    // tie each score to the actual player + a color chip — no ambiguity about whose it is.
    var wName = esc(meta.whiteName || 'White'), bName = esc(meta.blackName || 'Black');
    /* ⭐ THE RATING SITS NEXT TO THE ACCURACY (2026-08-14). Nate: "Can we put a rating on
       the game review for each person? For Gauntlet and park tables. And can we check the
       rating on the Checker Town champion? They eventually blundered their queen but
       played 76% — seems high."

       Those are one question. An accuracy score alone has no scale a reader can hold: 76%
       means nothing until you know it came from a bot advertised at 350. Printing the two
       side by side is what makes the number readable — and, as it turns out, what makes
       the ladder's own oddity visible (see the calibration note over accFromLoss).

       ⚠ OMITTED, NOT ZEROED, when a room does not know a rating. The live Park Tables
       history stores names but no rating per game, and inventing one — "unrated", "—",
       a guess from the profile's CURRENT rating months later — would be worse than the
       blank, because a number beside a name reads as a fact about that game. */
    var rate = function (v) {
      var n = Number(v);
      return (v == null || v === '' || !isFinite(n) || n <= 0) ? '' :
        '<i class="pgr-rated">Rated ' + Math.round(n) + '</i>';
    };
    var wRate = rate(meta.whiteRating), bRate = rate(meta.blackRating);
    // eval graph (White POV), a compact sparkline
    var W = 460, H = 46, N = rep.evalW.length;
    var pts = rep.evalW.map(function (e, i) {
      var x = N > 1 ? i / (N - 1) * W : 0;
      var yy = H / 2 - Math.max(-1, Math.min(1, e / 800)) * (H / 2 - 3);
      return x.toFixed(1) + ',' + yy.toFixed(1);
    }).join(' ');
    var graph = '<svg class="pgr-graph" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<line x1="0" y1="' + (H / 2) + '" x2="' + W + '" y2="' + (H / 2) + '" stroke="#3a2a6a" stroke-width="1"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="#F5C518" stroke-width="1.5"/></svg>';

    // replay() always starts from the initial position, so ply 0 is White's
    function cell(p) {
      if (!p) return '<span></span>';
      var num = Math.floor(p.n / 2) + 1;
      return '<button type="button" class="pgr-cell" data-k="' + (p.n + 1) + '" aria-label="' +
          num + (p.mover === 'w' ? '. ' : '… ') + esc(p.san) + ', ' + LABEL[p.cls] + '">' +
        '<span class="pgr-san">' + esc(p.san) + '</span>' +
        '<span class="pgr-tag pgr-c-' + p.cls + '">' + MARK[p.cls] + '<span class="pgr-lbl"> ' + LABEL[p.cls] + '</span></span></button>';
    }
    var movesH = '<div class="pgr-mv pgr-mvhd"><span></span>' +
      '<span><span class="pgr-chip pgr-chip-w"></span>' + wName + '</span>' +
      '<span><span class="pgr-chip pgr-chip-b"></span>' + bName + '</span></div>';
    for (var r = 0; r < rep.plies.length; r += 2)
      movesH += '<div class="pgr-mv"><span class="pgr-no">' + (r / 2 + 1) + '.</span>' +
        cell(rep.plies[r]) + cell(rep.plies[r + 1]) + '</div>';

    var turnH = '<div class="pgr-turn"><h4>Turning Points</h4>';
    if (!rep.turning.length) turnH += '<p class="pgr-turn-sub">No big swings. Neither side threw the game away.</p>';
    else turnH += '<p class="pgr-turn-sub">The moves that swung the game most. Tap one to see it on the board.</p>' +
      rep.turning.slice().sort(function (a, b) { return a.n - b.n; }).map(function (p) {
        var sign = p.mover === 'w' ? 1 : -1;
        var before = odds(sign * rep.evalW[p.n]), after = odds(sign * rep.evalW[p.n + 1]);
        return '<button type="button" class="pgr-tp pgr-tp-' + p.cls + '" data-k="' + (p.n + 1) + '">' +
          '<span class="pgr-tp-top"><span class="pgr-tag pgr-c-' + p.cls + '">' + MARK[p.cls] + ' ' + LABEL[p.cls] + '</span>' +
            '<span>Move ' + (Math.floor(p.n / 2) + 1) + ' · <span class="pgr-chip pgr-chip-' + p.mover + '"></span>' +
              (p.mover === 'w' ? wName : bName) + '</span>' +
            '<span class="pgr-tp-go">Show ▸</span></span>' +
          '<span class="pgr-tp-what">Played <b>' + esc(p.san) + '</b> <i>(' + sayMove(rep.fens[p.n], p.from, p.to, p.san) + ')</i>.' +
            (p.bestSan ? ' Better was <b style="color:#6bffb8">' + esc(p.bestSan) + '</b> <i>(' +
              sayMove(rep.fens[p.n], p.bestFrom, p.bestTo, p.bestSan) + ')</i>.' : '') + '</span>' +
          '<span class="pgr-tp-bar"><i style="width:' + after + '%"></i><em style="left:' + after + '%;width:' + Math.max(0, before - after) + '%"></em></span>' +
          '<span class="pgr-tp-odds">Winning chances <b>' + before + '%</b> → <b>' + after + '%</b></span></button>';
      }).join('');
    turnH += '</div>';

    var openH = (rep.opening && rep.opening.name)
      ? '<div class="pgr-opening">📖 <b>' + esc(rep.opening.name) + '</b>' +
          (rep.opening.eco ? ' <small>' + esc(rep.opening.eco) + '</small>' : '') + '</div>'
      : '';
    body.innerHTML =
      '<div class="pgr-acc">' +
        '<div class="pgr-accbox"><b>' + accW + '%</b><small><span class="pgr-chip pgr-chip-w"></span>' + wName + ' · White</small>' + wRate + '</div>' +
        '<div class="pgr-accbox"><b>' + accB + '%</b><small><span class="pgr-chip pgr-chip-b"></span>' + bName + ' · Black</small>' + bRate + '</div></div>' +
      openH +
      graph +
      '<div class="pgr-grid"><div class="pgr-left">' +
        // ⚠ THE BAR TURNS WITH THE BOARD: White's share left at the bottom, beside Black's pieces, reads backwards.
        '<div class="pgr-boardwrap"><div class="pgr-bar' + (meta.flip ? ' pgr-bar--flip' : '') +
          '"><i id="pgr-evalfill"></i></div><div id="pgr-board"></div></div>' +
        '<div class="pgr-nav"><button id="pgr-prev">◂</button><span id="pgr-ply">Start</span><button id="pgr-next">▸</button></div>' +
        // 2026-07-28 — the review tells you WHAT happened; this is the door to asking WHY.
        // It hands the analysis board the game and the ply you're looking at, so you land on
        // the exact position and can play it out from there.
        (window.PJCCAnalysis && PJCCAnalysis.available()
          ? '<div class="pgr-nav"><button id="pgr-analyse">⚗ Analysis board</button></div>' : '') +
        '<div class="pgr-best" id="pgr-best"></div>' +
      '</div><div><div class="pgr-moves" id="pgr-moves">' + movesH + '</div>' + turnH + '</div></div>' +
      '<p class="pgr-foot">Stockfish · shallow but honest · runs in your browser · always free</p>';

    var k = rep.fens.length - 1;           // start at the final position
    function show(i) {
      k = Math.max(0, Math.min(rep.fens.length - 1, i));
      var hi = k > 0 ? rep.moves[k - 1] : null;
      // the best-move arrow: any move that wasn't the engine's best gets pointed out
      var pk = k > 0 ? rep.plies[k - 1] : null;
      var arrow = (pk && pk.bestFrom != null) ? { from: pk.bestFrom, to: pk.bestTo } : null;
      drawBoard(document.getElementById('pgr-board'), rep.fens[k], hi, arrow, !!meta.flip);
      var ev = rep.evalW[k], pct = 50 + Math.max(-1, Math.min(1, ev / 800)) * 50;
      document.getElementById('pgr-evalfill').style.height = pct.toFixed(0) + '%';
      var plyLbl = document.getElementById('pgr-ply'), best = document.getElementById('pgr-best');
      if (k === 0) { plyLbl.textContent = 'Start'; best.innerHTML = ''; }
      else {
        var p = rep.plies[k - 1], num = Math.floor((k - 1) / 2) + 1;
        plyLbl.textContent = num + (p.mover === 'w' ? '. ' : '… ') + p.san;
        best.innerHTML = MARK[p.cls] + ' <b style="color:inherit">' + LABEL[p.cls] + '</b>' +
          (p.bestSan ? ' — best was <b style="color:#2fbf71">' + esc(p.bestSan) + '</b> <span style="color:#2fbf71">➤</span>' : '');
      }
      Array.prototype.forEach.call(ov.querySelectorAll('.pgr-cell,.pgr-tp'), function (el) {
        el.classList.toggle('sel', +el.getAttribute('data-k') === k);
      });
      var selEl = ov.querySelector('.pgr-cell.sel');
      if (selEl) selEl.scrollIntoView({ block: 'nearest' });
    }
    document.getElementById('pgr-prev').onclick = function () { show(k - 1); };
    document.getElementById('pgr-next').onclick = function () { show(k + 1); };
    var an = document.getElementById('pgr-analyse');
    if (an) an.onclick = function () {
      // `k` is the number of plies played, which is exactly the ply to stand on. The whole game goes
      // with it: the board over there can walk on past this move and back.
      PJCCAnalysis.open({
        moves: rep.moves.map(function (m) { return m.uci; }).join(' '),
        ply: k,
        flip: !!meta.flip,
        subtitle: (meta.whiteName || 'White') + ' vs ' + (meta.blackName || 'Black') +
                  (meta.result ? ' · ' + meta.result : '')
      });
    };
    body.addEventListener('click', function (e) {
      var t = e.target.closest('[data-k]'); if (!t) return;
      show(+t.getAttribute('data-k'));
      // one column on a phone: the board is a screen above the cards
      if (t.classList.contains('pgr-tp')) document.getElementById('pgr-board').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    document.addEventListener('keydown', function nav(e) {
      if (!ov.isConnected) { document.removeEventListener('keydown', nav); return; }
      if (e.key === 'ArrowLeft') show(k - 1);
      else if (e.key === 'ArrowRight') show(k + 1);
    });
    show(k);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  root.PJCCReview = { enabled: enabled, available: available, open: open, analyzeGame: analyzeGame,
    grade: grade, cp: cp, winPct: winPct, classOf: classOf, MARK: MARK, LABEL: LABEL };
})(typeof self !== 'undefined' ? self : this);
