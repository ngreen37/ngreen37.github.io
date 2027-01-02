/*! pjcc-gauntlet-engine.js — the opponent brain for The Gauntlet.
 *
 *  A thin, FOOL-PROOF bridge to a vendored, single-threaded Stockfish (WASM) that
 *  is throttled per rung. The guiding rule: **Stockfish proposes, the referee
 *  disposes.** Every move Stockfish returns is re-validated against the
 *  perft-verified pjcc-chess.js move generator before it can touch the board, so
 *  an illegal or garbled engine move can NEVER reach the game — it falls back
 *  instead. Nothing here throws and nothing here hangs:
 *
 *    - engine can't load (no WASM / no Worker / fetch fails)  -> negamax fallback
 *    - engine returns an illegal or unparseable move          -> negamax fallback
 *    - engine takes too long (watchdog)                       -> negamax fallback
 *    - no legal moves at all                                  -> resolves null
 *
 *  The fallback is the existing PJCCChessAI (also referee-backed), so the game is
 *  fully playable even with Stockfish completely absent. `move()` ALWAYS resolves
 *  (never rejects) with a referee-legal move object, or null when the side to move
 *  is stuck (mate/stalemate) — exactly what the game already handles.
 *
 *  API (window.PJCCGauntletEngine):
 *    available()            -> boolean   (WASM + Worker present in this browser)
 *    warmup()               -> void      (boot the engine in the background)
 *    newGame()              -> void      (tell a ready engine a fresh game starts)
 *    move(S, opts)          -> Promise<move|null>
 *        opts: { skill:0..20, movetime:ms, blunder:0..1, persona:{...} }
 *        skill/movetime/blunder default sensibly from persona if omitted.
 *
 *  ══ THE MOVE CARRIES THE ENGINE'S OPINION (2026-08-17) ═══════════════════════════
 *  A resolved move may also carry `evalCp` — the search's own score for the position
 *  it just thought about, in centipawns, from the SIDE TO MOVE's point of view (mate
 *  folded to ±1500). It is FREE: the engine prints it on every `info` line of a search
 *  it was going to run anyway, and this bridge was throwing those lines away.
 *
 *  That is what makes an adaptive opponent possible without a second engine — the bot's
 *  own read on the position is a per-move measure of how the game is going, at no cost
 *  in time or memory. `pjcc-adapt.js` consumes it.
 *
 *  ⚠ IT IS OPTIONAL AND MUST STAY OPTIONAL. A fallback move has no score, a search that
 *  was stopped early may have no score, and an older vendored engine might not print one.
 *  `evalCp` is then simply ABSENT — never 0, because "the position is equal" and "we did
 *  not measure" are different facts and a consumer must be able to tell them apart.
 */
(function (root) {
  'use strict';

  // Same-origin worker; the #hash tells Stockfish where its .wasm lives.
  var BASE = '/assets/vendor/stockfish/';
  var WORKER_URL = BASE + 'stockfish.js#' + BASE + 'stockfish.wasm';
  var BOOT_TIMEOUT = 9000;   // ms to reach "readyok" before we give up on the engine
  var WATCHDOG_EXTRA = 3500; // ms of slack over the move-time budget before we bail a search
  /* Mate is folded to this magnitude, and every cp score is clamped to it — the SAME
     cap the Game Review applies, so the two files cannot disagree about how big a
     winning position is allowed to look. [[review-accuracy-calibration]] */
  var SCORE_CAP = 1500;

  function C()  { return root.PJCCChess; }     // referee (required)
  function AI() { return root.PJCCChessAI; }    // negamax fallback (optional)

  function hasEngine() {
    return typeof root.Worker !== 'undefined' &&
           typeof root.WebAssembly !== 'undefined' && !!C();
  }

  // ---- referee-backed helpers: everything below returns only *legal* moves ----
  function legal(S) { try { return C().legalMoves(S); } catch (e) { return []; } }
  function randomLegal(S) { var m = legal(S); return m.length ? m[(Math.random() * m.length) | 0] : null; }
  function fallbackMove(S, opts) {
    // Prefer the tuned negamax; if it's missing or throws, any legal move beats a crash.
    try { if (AI()) { var m = AI().bestMove(S, opts && opts.persona); if (m) return m; } } catch (e) {}
    return randomLegal(S);
  }
  // Stockfish speaks long algebraic ("e2e4", "e7e8q"); the referee turns that into a
  // legal move object, or null if it isn't one — which is our illegal-move tripwire.
  function uciToMove(S, uci) {
    if (!uci || uci.length < 4 || uci === '(none)') return null;
    try {
      var from = C().sqFromName(uci.slice(0, 2));
      var to   = C().sqFromName(uci.slice(2, 4));
      var promo = uci.length >= 5 ? uci.charAt(4) : null;
      return C().findMove(S, from, to, promo) || null;
    } catch (e) { return null; }
  }
  /* The square a take-back is owed on, or -1: the move into S captured there (S.took, the referee's), a take-back
     is legal, and the rung is TRADES_FROM or above — `opts.elo` when the room says, else any skill above 0 (1400+). */
  function owedSquare(S, opts, lm) {
    var rung = opts.elo != null ? +opts.elo : (clampSkill(opts.skill != null ? opts.skill : 0) > 0 ? 1400 : 0);
    if (!(rung >= TRADES_FROM) || !(S && S.took >= 0)) return -1;
    for (var i = 0; i < lm.length; i++) if (lm[i].to === S.took) return S.took;
    return -1;
  }
  function clampSkill(n) { n = Math.round(+n); if (!isFinite(n)) n = 10; return Math.max(0, Math.min(20, n)); }

  // ---- engine lifecycle ----
  var worker = null;
  var state = 'idle';            // idle | booting | ready | dead
  var bootTimer = null;
  var readyWaiters = [];
  var pending = null;            // the one in-flight search
  var searchSeq = 0;
  var lastSkill = null;

  function post(cmd) { try { if (worker) worker.postMessage(cmd); } catch (e) {} }

  function flushReady(ok) { var w = readyWaiters; readyWaiters = []; for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) {} } }

  function die() {
    if (state === 'dead') return;
    state = 'dead';
    if (bootTimer) { clearTimeout(bootTimer); bootTimer = null; }
    try { if (worker) worker.terminate(); } catch (e) {}
    worker = null;
    flushReady(false);
    finishSearch(null);   // resolve any in-flight search via fallback
  }

  function onMessage(e) {
    var line = (typeof e.data === 'string') ? e.data
             : (e.data && typeof e.data.data === 'string') ? e.data.data : '';
    if (!line) return;
    if (state === 'booting') {
      if (line.indexOf('uciok') === 0) { post('isready'); return; }
      if (line.indexOf('readyok') === 0) {
        state = 'ready';
        if (bootTimer) { clearTimeout(bootTimer); bootTimer = null; }
        flushReady(true);
        return;
      }
    }
    /* The search's own evaluation, kept as it streams. ⚠ THE LAST ONE WINS, and it is
       the deepest — Stockfish prints an `info` line per iteration, so the final score
       before `bestmove` is the one that produced the move. Same parse the analysis
       board uses; kept here rather than shared because this bridge must not grow a
       dependency on an overlay module that most rooms never load. */
    if (pending && line.indexOf('info') === 0 && line.indexOf(' score ') > -1) {
      var sc = line.match(/score (cp|mate) (-?\d+)/), pv = line.match(/ pv (\S+)/);
      if (pv) pending.top = pv[1];
      if (sc) {
        pending.score = sc[1] === 'mate'
          ? (parseInt(sc[2], 10) > 0 ? SCORE_CAP : -SCORE_CAP)   // mate folded, sign kept
          : Math.max(-SCORE_CAP, Math.min(SCORE_CAP, parseInt(sc[2], 10)));
      }
    }
    if (pending && line.indexOf('bestmove') === 0) {
      finishSearch((line.split(/\s+/)[1]) || null);
    }
  }

  function boot() {
    if (state !== 'idle') return;
    if (!hasEngine()) { state = 'dead'; return; }
    state = 'booting';
    try {
      worker = new root.Worker(WORKER_URL);
      worker.onmessage = onMessage;
      worker.onerror = function () { die(); };
      post('uci');
      bootTimer = setTimeout(function () { if (state !== 'ready') die(); }, BOOT_TIMEOUT);
    } catch (e) { die(); }
  }

  function ensureReady() {
    return new Promise(function (resolve) {
      if (state === 'ready') return resolve(true);
      if (state === 'dead') return resolve(false);
      readyWaiters.push(resolve);
      if (state === 'idle') boot();
    });
  }

  // ---- a single search, resolved exactly once ----
  function finishSearch(uci) {
    var p = pending;
    if (!p || p.done) return;
    p.done = true;
    pending = null;
    if (p.timer) clearTimeout(p.timer);
    if (p.grace) clearTimeout(p.grace);
    var mv = uci ? uciToMove(p.S, uci) : null;   // engine move, referee-checked
    if (mv && p.owe >= 0 && mv.to !== p.owe) {
      var back = uciToMove(p.S, p.top);
      if (back && back.to === p.owe) mv = back;
    }
    /* ⚠ THE SCORE RIDES ONLY ON A REAL ENGINE MOVE. If the referee rejected the engine's
       move, or there was no move at all, we fall back — and the score we collected
       describes a search whose conclusion we just threw away. Attaching it to a
       negamax fallback would label a guess with the engine's authority. */
    if (mv && p.score !== null && p.score !== undefined) mv.evalCp = p.score;
    if (!mv) mv = fallbackMove(p.S, p.opts);      // illegal/none/timeout -> safe fallback
    p.resolve(mv);
  }

  function doSearch(S, opts, owe) {
    return new Promise(function (resolve) {
      if (state !== 'ready' || !worker) { resolve(fallbackMove(S, opts)); return; }
      var skill = clampSkill(opts.skill != null ? opts.skill
                 : (opts.persona ? (opts.persona.depth - 1) * 5 : 10));
      var movetime = Math.max(80, opts.movetime != null ? opts.movetime
                    : (opts.persona && opts.persona.timeMs) || 500);
      var fen;
      try { fen = C().toFEN(S); } catch (e) { resolve(fallbackMove(S, opts)); return; }

      pending = { token: ++searchSeq, S: S, opts: opts, resolve: resolve, done: false,
                  timer: null, grace: null, score: null, owe: owe, top: null };
      // Watchdog: if the engine ever overruns its budget, stop it and fall back — no hangs.
      pending.timer = setTimeout(function () {
        post('stop');
        if (pending) pending.grace = setTimeout(function () { finishSearch(null); }, 300);
      }, movetime + WATCHDOG_EXTRA);

      if (skill !== lastSkill) { post('setoption name Skill Level value ' + skill); lastSkill = skill; }
      post('position fen ' + fen);
      post('go movetime ' + movetime);
    });
  }

  // ---- public: one search at a time, never rejects ----
  var chain = Promise.resolve();

  function move(S, opts) {
    opts = opts || {};
    var lm = legal(S);
    if (!lm.length) return Promise.resolve(null);          // mate / stalemate
    if (lm.length === 1) return Promise.resolve(lm[0]);    // forced — no need to think
    /* ⭐⭐ BELOW 1400 THE NEGAMAX PLAYS, NOT STOCKFISH (2026-09-13) ═══════════════════════
       This is the whole fix. Stockfish's floor is skill 0 ≈ 1350, so every rung under 1400
       was that one strength plus a dice roll — which is why a "400" opened like a club
       player (the opening BOOK) and then hung its queen (the dice). The negamax is weak by
       JUDGMENT: it picks a plausible worse move because it valued the position wrong, and
       that is what a weak human actually does.
       ⚠ EXPLICIT FLAG, NOT AN ELO TEST. The bridge must not know about rungs — it takes
       what it is handed. The caller decides, via personaForElo() returning non-null.
       ⚠ AND IT STILL DEGRADES: if pjcc-chess-ai.js did not load, this falls straight
       through to the Stockfish path below rather than failing. [[down-never-stuck]] */
    if (opts.negamax && opts.persona && AI()) {
      return apart(S, opts.persona, lm).then(function (nm) { return nm || engineMove(S, opts, lm); });
    }
    return engineMove(S, opts, lm);
  }

  /* ⭐ THE NEGAMAX THINKS ON ITS OWN THREAD (his 01-01, "look at the lag. it should be a perfectly smooth experience"):
     here it ran inside the press that played your move, 30 to 130 ms with nothing drawn and your piece waiting to go.
     Its move is matched back to the referee's own list, as the engine's is. ⚠ No Worker (Node), one that will not load,
     or a position or persona that will not copy: it thinks here, as it did. */
  var AI_URL = '/assets/js/pjcc-chess-ai-worker.js';
  var aiW = null, aiOff = false, aiSeq = 0, aiWait = {};
  function here(S, persona) { try { return AI().bestMove(S, persona) || null; } catch (e) { return null; } }
  function aiWorker() {
    if (aiW || aiOff) return aiW;
    if (typeof root.Worker !== 'function') { aiOff = true; return null; }
    try {
      aiW = new root.Worker(AI_URL);
      aiW.onmessage = function (e) { var d = e.data || {}, p = aiWait[d.id]; if (p) p(d.mv || null, true); };
      aiW.onerror = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        aiOff = true; aiW = null;
        var all = aiWait; aiWait = {};
        Object.keys(all).forEach(function (k) { all[k](null, false); });
      };
    } catch (e) { aiOff = true; aiW = null; }
    return aiW;
  }
  function apart(S, persona, lm) {
    var w = aiWorker();
    if (!w) return Promise.resolve(here(S, persona));
    return new Promise(function (resolve) {
      var id = ++aiSeq, timer = 0;
      aiWait[id] = function (mv, answered) {
        delete aiWait[id]; clearTimeout(timer);
        var m = answered && mv ? lm.filter(function (x) {
          return x.from === mv.from && x.to === mv.to && (x.promo || '') === (mv.promo || '');
        })[0] : null;
        // ⚠ THE SEARCH'S OWN FIELDS RIDE ON THE REFEREE'S MOVE: `evalCp`, which the dial, the clock and the resign and draw
        // verdicts read; the referee's move alone lost it, and no bot resigned (01-01)
        resolve(m ? Object.assign({}, m, mv) : here(S, persona));
      };
      timer = setTimeout(function () { if (aiWait[id]) aiWait[id](null, false); }, (+persona.timeMs || 600) + WATCHDOG_EXTRA);
      try { w.postMessage({ id: id, S: S, persona: persona }); } catch (e) { aiWait[id](null, false); }
    });
  }

  function engineMove(S, opts, lm) {
    /* ⛔ A TRADE HALF DONE IS FINISHED (his 12-10: "if they are above like 800, to exchange minor and major
       pieces almost all of the time"). Measured on 270 take-backs Stockfish proves: at 1400 the skill dice skipped
       one in eight while the engine's own top line had 99 in 100; at 800 the roll below is a random move one time in six.
       So mid-trade the roll is not thrown, and the top line beats the dice when it takes back. ⚠ ONLY WHAT THE
       ENGINE ALREADY RATES FIRST: a take-back it does not prefer is never forced. */
    var owe = owedSquare(S, opts, lm);
    var blunder = opts.blunder != null ? opts.blunder
                : (opts.persona && opts.persona.blunder) || 0;
    if (blunder && owe < 0 && Math.random() < blunder) {   // keep the low rungs beatable
      return Promise.resolve(lm[(Math.random() * lm.length) | 0]);
    }
    var run = chain.then(function () {
      return ensureReady().then(function (ok) {
        return ok ? doSearch(S, opts, owe) : fallbackMove(S, opts);
      });
    }).catch(function () { return fallbackMove(S, opts); });
    chain = run.then(function () {}, function () {});       // keep the chain alive regardless
    return run;
  }

  function warmup() { if (state === 'idle' && hasEngine()) boot(); }
  function newGame() { if (state === 'ready') { post('ucinewgame'); post('isready'); lastSkill = null; } }

  /* ══ ONE CALIBRATION, FOR EVERY ROOM THAT SEATS AN OPPONENT (2026-08-05) ═════════════
     Nate: *"And what ratings are the bots? Not saying it's inaccurate but I kinda got smoked
     by the Medium bot."*

     ⭐ HE HAD ALREADY CAUGHT THIS EXACT BUG ONCE, IN THE OTHER ROOM. 2026-07-15: "the Shogi
     Sentinel seems stronger than 800" — it was skill 5, which plays about 1600. The Gauntlet
     was fixed by driving skill from the ADVERTISED rating instead of from a hand-picked
     number. The Park Tables bots were written the NEXT DAY with hand-picked numbers and never
     went on that curve, so "Medium" (skill 6) was ~1575 — stronger than the Gauntlet's eighth
     floor. He did not play badly. The label was wrong.

     So the curve moves HERE, into the file both rooms already load, and neither room owns a
     copy of it. Same lesson as the Gauntlet door: the fix for "these two things keep drifting"
     is one definition, not more diligence.

     ⚠ SKILL 0 IS ALREADY ~1350 — there is no dial below it. Anything advertised under 1400
     gets its weakness from the BLUNDER rate (a share of moves played at random) and short
     think time, which is why the two functions are a pair and neither is meaningful alone.

     The blunder table IS the Gauntlet ladder's own hand-authored persona values, read off the
     ten public floors; `blunderForElo` interpolates between them. tests/ladders.check.js
     asserts it reproduces all ten, so this is genuinely the same curve rather than a second
     opinion about the same question. */
  function skillForElo(elo) {
    elo = +elo || 0;
    if (elo < 1400) return 0;
    return Math.min(20, Math.round(3 + (elo - 1400) * 0.017));   // 1400→3 … 2400→20
  }
  var BLUNDER_LADDER = [                     // [advertised rating, share of random moves]
    [350, 0.36], [500, 0.28], [650, 0.20], [800, 0.16], [950, 0.10],
    [1100, 0.03], [1250, 0.02], [1400, 0.01], [1600, 0.00], [1800, 0.005]
  ];
  function blunderForElo(elo) {
    elo = +elo || 0;
    var L = BLUNDER_LADDER;
    if (elo <= L[0][0]) return L[0][1];
    for (var i = 1; i < L.length; i++) {
      if (elo <= L[i][0]) {
        var a = L[i - 1], b = L[i], t = (elo - a[0]) / (b[0] - a[0]);
        return Math.round((a[1] + (b[1] - a[1]) * t) * 1000) / 1000;
      }
    }
    return 0;                                 // above the public ladder: no charity
  }

  /* ══ THE SUB-1400 LADDER, MEASURED ════════════════════════════════════════════════════
     2026-09-12, Nate, after a "400" played a clean six-move opening then hung its queen:
     *"re-calibrate so the bots consistently play at their level, not just
     best-move-or-blunder."*

     ⚠⚠ EVERY RUNG UNDER 1400 USED TO BE THE SAME BOT. `skillForElo` floors at 0 below 1400
     and Stockfish's skill 0 is already ~1350, so twelve rungs from 350 to 1250 were ONE
     strength wearing twelve labels, separated only by how often a random legal move was
     played instead. That is why the opening looked like a club player (it was the opening
     BOOK) and the middlegame fell apart (that was the dice).

     ⭐ WHAT REPLACES IT: the negamax, whose weakness is a PERSON'S rather than dice — it
     misses replies the way people miss them and keeps to a plan (below). Fitted on one
     Bradley-Terry scale (`npm run sim:bots`): the `measured` column is the 12-12 fit, 9,520 games, 350 = 0.

     ⚠ ABOVE 1400 NOTHING CHANGES. Stockfish skill 3→20 already spans that range correctly
     and the negamax ceiling is nowhere near 2400 — routing the top seats through it would
     fix Maxwell and gut the CEO. The bug was only ever below 1400.

     ⚠ THE CHARACTER DIALS COST STRENGTH. `mat` / `pst` / `aggr` / `tilt` are character, but at depth 2 a tilted
     seat that is losing searches depth 1: at the same blindness the 650's dials measured ~170 under the 1100's
     (12-11). Price a seat with its own dials, never a stand-in's.

     ⭐ HUMAN MISTAKES, NOT DICE (his 12-10, "do all five… we want to get this right"). No seat has noise: graded on
     7,500 positions from real Lichess rapid games (tests/sim-human.js), a noisy seat's mistakes were never a person's.
     A seat misses replies the way people do (`blind`, people's weights by reach and aim, pjcc-chess-ai.js), misses
     one kind three times as often (`spot`, named in the Gauntlet's scouting report; the 400 has none), overrates a
     plan seven moves at a time (`idea`) and seldom takes its own last move back (UNDO_CP).
     ⭐ A SEAT LOSES PER MOVE WHAT PEOPLE AT ITS RATING LOSE (his 12-11, "agree with the bots - go for it"): depth and
     `blind` put its mean loss on those positions on people's line, 7.2 win-chance points a move at 350 to 4.8 at 1250.
     ⚠ AT DEPTH 3 A HUNDREDTH OF BLIND COSTS ~0.15 A MOVE. From 500 up, depth 2 lost more than people even at blind 0
     and played their positions less like them; the 400 is depth 3 for its flaw (below).
     ⚠ FROM 1100 THE PLAN IS HALF (`idea: 75`): at 150 those seats met people's line only at blind 0, where a blind
     spot does nothing; at 75 they also played more like people.
     ⚠ THE 1250 LOSES ~0.15 A MOVE OVER ITS LINE at any setting: crowding the king (`aggr` 6) costs ~0.3.
     ⚠ AT DEPTH 2 A SEAT THAT SEES NEARLY EVERYTHING ROCKS A PIECE BACK AND FORTH: the 350 at blind 0.075 undid a
     quiet move 5.6% of the time, people at its band 2.1%; at `undo: 50`, 2.2%. test:human holds the rule.
     ⚠ A STYLE CAN BEAT THE SEAT ABOVE IT: the greedy, king-crowding 350 took the never-castling 400 ~60% while level
     with it against the field. Read a seat off the whole fit, never off one pairing. */
  var LADDER_1400 = [
    /* elo   depth noise  mat   pst  aggr  tilt  extras                                             measured */
    [ 350,  2,   0, 1.30, 0.30, 4, 0.00, { blind: 0.075, spot: 'long', spotX: 3, undo: 50 } ],      /*    0 */
    /* ⚠ TILT 0.25, NOT 0.5 — Nate's call, 2026-09-13. He already refuses to castle, and a
       seat carrying BOTH a visible structural flaw and a collapse-when-behind is two
       weaknesses on the one bot the player meets first. 0.25 wobbles; 0.5 comes apart. */
    [ 400,  3,   0, 1.00, 1.00, 0, 0.25, { neverCastle: true, blind: 0.17 } ],                      /*  164 */
    [ 500,  3,   0, 1.25, 0.40, 1, 0.50, { blind: 0.09, spot: 'quiet', spotX: 3 } ],                /*  191 */
    [ 650,  3,   0, 1.00, 1.10, 0, 0.25, { blind: 0.055, spot: 'back', spotX: 3 } ],                /*  310 */
    [ 750,  3,   0, 1.00, 0.90, 1, 0.25, { blind: 0.02, spot: 'knight', spotX: 3 } ],               /*  401 */
    [ 800,  3,   0, 1.00, 1.00, 2, 0.25, { blind: 0.07, spot: 'long', spotX: 3 } ],                 /*  441 */
    [ 950,  3,   0, 1.00, 1.00, 1, 0.25, { blind: 0.045, spot: 'knight', spotX: 3 } ],              /*  483 */
    [1000,  3,   0, 1.00, 1.00, 1, 0.25, { blind: 0.03, spot: 'back', spotX: 3 } ],                 /*  530 */
    [1100,  3,   0, 1.00, 1.05, 1, 0.00, { blind: 0.035, spot: 'quiet', spotX: 3, idea: 75 } ],     /*  565 */
    [1150,  3,   0, 1.00, 1.00, 2, 0.00, { blind: 0.025, spot: 'long', spotX: 3, idea: 75 } ],      /*  574 */
    [1200,  3,   0, 1.00, 1.00, 2, 0.00, { blind: 0.015, spot: 'knight', spotX: 3, idea: 75 } ],    /*  603 */
    [1250,  3,   0, 1.00, 1.00, 6, 0.00, { blind: 0.005, spot: 'back', spotX: 3, idea: 75 } ]       /*  625 */
  ];

  /* ⛔ MAXWELL (400) REFUSES TO CASTLE — Nate, 2026-09-13: *"How about one character
     REFUSES to castle (a low rated player) so you can take advantage of that."*
     It is the only weakness on this whole ladder a player can SEE. Noise and depth make a
     bot worse invisibly; an uncastled king is a target you can aim at, so it teaches
     attacking play just by sitting there.
     ⚠ PRICED: refusing to castle costs ~108 Elo at depth 2 (35.0% over 30 games against an
     otherwise identical twin). He is placed one setting HIGHER than his rating alone would
     put him so the flaw does not quietly drop him a rung. ⚠ At depth 2 even blind 0 only drew him level with the
     350 (12-12), so he plays depth 3 at his own line's blindness: ~160 over the 350, just under the 500. */

  /* Tilt is a PROBABILITY of losing a ply while behind, not a magnitude — see the note in
     pjcc-chess-ai.js. It buys about three honest settings: 0 (holds it together), 0.25
     (wobbles), 0.5 (comes apart). ⚠ The 350 seat gets 0: at depth 2 a dropped ply lands on
     depth 1, which is 660 points down and a pathological material-grabber. */

  /* ⛔ FROM 800 A TRADE IS ALWAYS FINISHED (his 12-10: "It's important that bots automatically know, if they are
     above like 800, to exchange minor and major pieces almost all of the time"). `trades` in pjcc-chess-ai.js; under
     800 a beginner may still walk away from one. ⚠ test:town holds the town's copy of this number to it. */
  var TRADES_FROM = 800;

  /* ⭐ A FAVORITE IDEA, NEVER UNDOING (his 12-10, #3): every seat under 1400 overrates its plan by IDEA_CP, seven moves
     at a time, and takes its own last move back only when that beats the rest by UNDO_CP. Without them the 1000 moved
     the same piece 26% of the time to people's 20% at its level and undid a quiet move nearly three times as often;
     with them every seat measured (350, 750, 1000, 1250) is 3-4 points over people on the same piece and about as
     seldom back (100 games a seat from real Lichess positions). The caller seeds the plan once a game (`ideaSeed`) and
     names the move to undo (`back`): the Park Tables, the town's door, the Bench League. ⚠ test:town holds both. */
  var IDEA_CP = 150, UNDO_CP = 10;

  function personaForElo(elo) {
    elo = +elo || 0;
    var L = LADDER_1400;
    if (elo >= 1400) return null;             // Stockfish's range — not ours
    var row = L[0];
    for (var i = 0; i < L.length; i++) if (elo >= L[i][0]) row = L[i];
    var p = { depth: row[1], noise: row[2], mat: row[3], pst: row[4],
              aggr: row[5], tilt: row[6], blunder: 0, trades: row[0] >= TRADES_FROM };
    p.idea = IDEA_CP; p.undo = UNDO_CP;
    for (var k in row[7]) if (row[7].hasOwnProperty(k)) p[k] = row[7][k];
    return p;
  }

  /* ⭐ FROM 1000 A LOST GAME IS RESIGNED, A DEAD ONE OFFERED (his 12-10, "do all five"). Measured on 134,069 Lichess
     rapid games (November 2026): what a player did on each turn of a game they went on to lose, by how lost it was.
     ⚠ A CHANCE PER MOVE, NOT A LINE: no threshold fits people. They resign a few moves after the blow or play on to
     mate (a third of them at the 1000's level), so `grit`, drawn once a game, makes one game stubborn and the next not.
     A row per Lichess band (1400-1600 … 2000-2400), keyed by the seat rating its middle reads as (the chess.com chain
     tests/sim-human.js reads); columns are its own evalCp: -300, -500, -800, -1200, mate (-1500).
     Under 1000 they play on (his pick): mating practice is the point. */
  var CONCEDE_FROM = 1000;
  var RESIGN = [
    /* seat   -3     -5     -8     -12    mate */
    [1100, [0.011, 0.028, 0.069, 0.100, 0.083]],
    [1350, [0.010, 0.032, 0.087, 0.119, 0.107]],
    [1650, [0.010, 0.035, 0.105, 0.160, 0.124]],
    [1975, [0.013, 0.046, 0.108, 0.178, 0.131]]
  ];
  var RESIGN_AT = [-300, -500, -800, -1200, -1500];
  function resignChance(elo, cp) {
    var col = -1;
    for (var c = 0; c < RESIGN_AT.length; c++) if (cp <= RESIGN_AT[c]) col = c;
    if (col < 0) return 0;
    var R = RESIGN, i = 0;
    while (i < R.length - 1 && elo >= R[i + 1][0]) i++;
    if (i === R.length - 1 || elo <= R[0][0]) return R[i][1][col];
    var t = (elo - R[i][0]) / (R[i + 1][0] - R[i][0]);
    return R[i][1][col] + (R[i + 1][1][col] - R[i][1][col]) * t;
  }
  function piecesLeft(S) {
    var n = 0;
    for (var i = 0; i < 64; i++) { var p = S.b[i]; if (p && 'nbrqNBRQ'.indexOf(p) >= 0) n++; }
    return n;
  }
  /* o: { cps: its evalCp after each of its thinks, newest last · S · plies · oppMs: your clock or null · offers: {n, at}
     · grit: [0,1) once a game · roll, roll2: [0,1) (Math.random by default; the Bench League seeds it) }.
     Returns 'resign', 'draw' (it offers, you answer) or null. ⚠ Called with its NEW score, before its move lands:
     a person resigns instead of moving and offers with the move. */
  function verdictForElo(elo, o) {
    elo = +elo || 0;
    if (elo < CONCEDE_FROM || !o || !o.cps || !o.cps.length || !o.S) return null;
    var cps = o.cps, cp = cps[cps.length - 1];
    if (typeof cp !== 'number' || !isFinite(cp)) return null;
    var roll = o.roll != null ? o.roll : Math.random();
    // ⚠ never while your flag is about to fall: a person plays on for that
    if (cp <= -300 && !(o.oppMs != null && o.oppMs < 30000) &&
        roll < resignChance(elo, cp) * 2 * (1 - (o.grit != null ? o.grit : 0.5))) return 'resign';
    /* a dead endgame: from move 30, four pieces or fewer between you, level by its own read for six thinks running.
       Agreed draws are rare (0.4-0.8% of real games): at most two offers a game, ten moves apart. */
    var off = o.offers || { n: 0, at: -99 };
    if ((o.plies || 0) < 60 || cps.length < 6 || off.n >= 2 || (o.plies || 0) - off.at < 20 || piecesLeft(o.S) > 4) return null;
    for (var k = cps.length - 6; k < cps.length; k++) if (Math.abs(cps[k]) > 40) return null;
    return (o.roll2 != null ? o.roll2 : Math.random()) < 0.25 ? 'draw' : null;
  }
  /* A seat offered a draw by another (the Bench League): from 1000, yes unless its own read says it is better. */
  function takesDrawForElo(elo, cp) { return (+elo || 0) >= CONCEDE_FROM && typeof cp === 'number' && cp <= 40; }

  root.PJCCGauntletEngine = {
    available: hasEngine,
    personaForElo: personaForElo,
    verdictForElo: verdictForElo,
    takesDrawForElo: takesDrawForElo,
    CONCEDE_FROM: CONCEDE_FROM,
    _resignTable: RESIGN,
    warmup: warmup,
    newGame: newGame,
    move: move,
    skillForElo: skillForElo,
    blunderForElo: blunderForElo,
    // exposed for tests / debugging
    _state: function () { return state; },
    _uciToMove: uciToMove,
    _owedSquare: owedSquare
  };
})(typeof self !== 'undefined' ? self : this);
