/* ═══════════════════════════════════════════════════════════════════════════════════
 * THE PARK TABLES · THE BOT BOARD — drive the real room, with the real engine.
 * -----------------------------------------------------------------------------------
 * Covers the three things Nate asked for on 2026-08-18 and the one thing they all
 * quietly depend on:
 *
 *   1. YOU PICK YOUR SIDE (White · Black · Random) and the board actually turns around.
 *   2. AN ANALYSIS BOARD DURING THE GAME — a sandbox, not an engine. It must move BOTH
 *      colors, must never advance the real game, and must never wake the opponent.
 *   3. ONE TAKEBACK a game, lifting your move AND the reply it drew.
 *   4. A STAR PER (SEAT × SIDE), whole or partial, recording which of those you used.
 *
 * WHAT THIS IS DEFENDING, in order of how expensive the mistake would be:
 *
 *   ⚠⚠ THE SANDBOX MUST NOT LEAK INTO THE GAME. It shares one render function and one
 *      board with the live position — which is exactly why it is worth the harness. A
 *      sandbox move that reached `st.moves` would silently play a move the player never
 *      made, in a rated-feeling game, and nothing on screen would say so.
 *   ⚠⚠ THE FLAGS MUST SURVIVE A RELOAD. They live on the saved board for that reason; a
 *      flag held in a closure hands a full star to anybody who refreshes the page after
 *      using the analysis board. Asserted by reloading, not by reading a variable.
 *   ⚠  A PARTIAL STAR MUST NOT EAT A FULL ONE. The record is the best game you have
 *      played at that seat with that color, so it can only ever go up.
 *   ⚠  THE GRANDFATHER CLAUSE. The locked seats want a full star now; every win banked
 *      before today predates both aids. Without the clause, shipping this re-locks
 *      Princess for players who already earned her.
 *
 * There is no local Jekyll, so this strips the front matter, resolves the handful of
 * `relative_url` filters, COMPILES the real stylesheet with dart-sass (the board's woods
 * are canon tokens — a harness without them measures a different board), and serves the
 * repo over http, because the shared modules are real <script src> requests.
 *
 *   node tests/parktables.check.js            # the checks
 *   node tests/parktables.check.js --shots    # …and write the screenshots
 * ═══════════════════════════════════════════════════════════════════════════════════ */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { findChrome, bottomSide, inkAt, jekyllPage, siteCss } = require('./harness');


const ROOT = path.join(__dirname, '..');
const PORT = 8107;
const SRC = path.join(ROOT, 'games', 'park-tables', 'index.html');
const TMP = path.join(ROOT, 'games', 'park-tables', '__pt_test.html');
const TMPCSS = path.join(ROOT, 'assets', 'css', '__pt_test.css');
const SHOTS = process.argv.includes('--shots');
const SHOTDIR = path.join(ROOT, 'tests', '__shots');

/* ⚠⚠ `charset=utf-8` IS LOAD-BEARING. Without it the browser decodes this page's UTF-8 as
   Windows-1252 and every em dash arrives as mojibake — which fails every assertion that
   reads user-facing text while the page itself is fine. [[silent-css-deletions]] */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
               '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8',
               '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

/* The page, rendered the way the build would (tests/harness.js jekyllPage: the Liquid it uses, inside the shell
   `layout: page` gives it — the stylesheet and `body_class`; the room is `theme-hall`). */
const render = (src) => jekyllPage(src, '/assets/css/__pt_test.css', 'theme-hall');

const server = http.createServer((req, res) => {
  /* ⚠ THE TOWN'S ADDRESS ANSWERS WITH AN EMPTY PAGE. Section 14 watches a visit go home; with no
     Jekyll that address was a 404, and a 404 is a console error this run counts as the room's. */
  if (req.url.split('?')[0] === '/games/checker-town/') {
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    return res.end('<!doctype html><meta charset="utf-8"><title>the town</title>');
  }
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, b) => {
    if (e) { res.writeHead(404); return res.end('nope'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(b);
  });
});

let pass = 0, fail = 0;
const ok = (n, c, d) => {
  if (c) { pass++; console.log('  ✓ ' + n + (d !== undefined ? '   ' + d : '')); }
  else { fail++; console.log('  ✗ ' + n + (d !== undefined ? '   ' + d : '')); }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Maxwell is the harness's opponent throughout: rated 400 with a 120ms movetime, he is the
   fastest seat on the bench and the one whose replies never make this run slow. */
const BOT = 'maxwell';

(async () => {
  fs.writeFileSync(TMP, render(fs.readFileSync(SRC, 'utf8')));
  /* ⚠ THE OPT-IN IS STRIPPED FROM THE HARNESS'S OWN COPY OF THE STYLESHEET, not from the site.
     `@view-transition { navigation: auto }` cross-fades same-origin navigations, and this run
     drives several `location.href` hops back to back; Chrome rejects the superseded transition
     and the wording of that rejection changes between versions (it was "AbortError: Transition
     was skipped", it is now "InvalidStateError: … ViewTransition opt-in disabled"), so the
     BENIGN filter below went stale and failed a clean tree. Removing the at-rule here means the
     artifact cannot happen at all. ⚠ Verified 2026-09-19 in Chrome 153 that a REAL click between
     two opted-in pages still transitions (`pagereveal` carries a viewTransition) — the site's
     feature is untouched and this is only the harness declining to use it. */
  fs.writeFileSync(TMPCSS, siteCss());
  if (SHOTS) fs.mkdirSync(SHOTDIR, { recursive: true });
  await new Promise(r => server.listen(PORT, r));
  const b = await puppeteer.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1000, height: 1250, deviceScaleFactor: 2 });
  const errs = [];
  /* ⚠ ONE ARTIFACT IS FILTERED, AND ONLY THIS ONE. `@view-transition { navigation: auto }`
     (_pjcc-23-motion.scss) puts a cross-fade on same-origin navigations; this harness drives
     several `location.href` hops back-to-back to hand the board a finished game, and Chrome
     rejects the in-flight transition of the hop it superseded. It is the harness's own
     impatience, not the room's — a real visitor never navigates twice in one frame, and
     nothing on the page starts a transition itself. Filtered NARROWLY, by exact message, so
     a genuine AbortError from anything else still fails the run. */
  const BENIGN = /AbortError: Transition was skipped/;
  p.on('pageerror', e => { if (!BENIGN.test(String(e))) errs.push(String(e).slice(0, 200)); });
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });

  const URL = `http://localhost:${PORT}/games/park-tables/__pt_test.html`;
  const shot = async n => { if (SHOTS) await p.screenshot({ path: path.join(SHOTDIR, n + '.png'), fullPage: true }); };

  /* Read the board as the PLAYER sees it: 64 squares in screen order, each carrying the
     true index it draws. That is the only honest way to ask "did the board turn around" —
     asking the engine would just tell us what the engine already knows. */
  const screenBoard = () => p.evaluate(() =>
    Array.from(document.querySelectorAll('.pt-board .pt-sq')).map(el => +el.getAttribute('data-bsq')));
  const tapSq = i => p.evaluate(i => {
    const el = document.querySelector('.pt-board .pt-sq[data-bsq="' + i + '"]');
    if (!el) throw new Error('no square ' + i); el.click();
  }, i);
  const clickId = id => p.evaluate(id => {
    const el = document.getElementById(id); if (!el) throw new Error('no #' + id); el.click();
  }, id);
  const moves = () => p.evaluate(() => (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).moves || '');
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {});
  const stars = () => p.evaluate(() => JSON.parse(localStorage.getItem('pjcc.pt.stars.v1')) || {});
  const text = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel);
  const seen = sel => p.evaluate(s => {
    const e = document.querySelector(s);
    return !!(e && e.offsetParent !== null && getComputedStyle(e).display !== 'none');
  }, sel);

  console.log('\n=== THE PARK TABLES · THE BOT BOARD ===\n');

  /* ── 1. THE ROOM COMES UP, AND THE BENCH IS THE BENCH ───────────────────────────── */
  await p.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(500);
  ok('the room boots its referee and its engine',
     await p.evaluate(() => !!window.PJCCChess && !!window.PJCCMatch && !!window.PJCCGauntletEngine));
  /* ⚑ DERIVED, NOT TYPED (2026-08-19). This read `=== 8` until Nate split the bench —
     Auston off the ladder into her own block, Nate onto the 1200 rung — and a hard number
     here fails on a LAYOUT change while saying nothing about whether every seat is drawn.
     Reading BOTS out of the page source means the check now says what it means: whatever
     the roster holds, that many cards are on screen. It also covers the real risk the split
     introduced — two panels, and a seat that belongs to NEITHER filter would simply vanish
     with nothing to say so. [[bot-gate]] */
  /* ⚑ AND HOW MANY OF THEM ARE NOT RUNGS — read the same way, for the same reason. There
     are TWO off-ladder seats since 2026-09-01 (Auston, who has no fixed strength, and the
     Elder Brother, who has one that is beside the point), and the split check below used to
     say `=== 1`. A hand-edited number in a test is the thing this block already replaced
     once; the arithmetic is derived on both sides now, so a third one costs nothing. */
  const roster = (() => {
    const src = fs.readFileSync(path.join(ROOT, 'games/park-tables/index.html'), 'utf8');
    const i = src.indexOf('var BOTS = {');
    const block = src.slice(i, src.indexOf('\n  };', i));
    const seats = [...block.matchAll(/^\s{4}(\w+):\s*\{([^}]*)\}/gm)];
    return { size: [...block.matchAll(/^\s{4}(\w+):\s*\{/gm)].length,
             off: seats.filter((m) => /adaptive:\s*true|offLadder:\s*true/.test(m[2])).length };
  })();
  const rosterSize = roster.size;
  const cards = await p.evaluate(() => document.querySelectorAll('[data-bot]').length);
  ok('every seat in BOTS is drawn on the page', cards === rosterSize,
     cards + ' cards · ' + rosterSize + ' in the roster');
  /* ⚠ AND THE SPLIT IS REAL — the ladder and the adaptive seat are two panels, not one.
     If `austonPanel()` ever stops being appended the count above still passes when the
     filter is dropped, so the panel itself is what gets asserted. */
  const panels = await p.evaluate(() => ({
    rungs: document.querySelectorAll('.pt-bots:not(.pt-bots--adapt) [data-bot]').length,
    adapt: document.querySelectorAll('.pt-bots--adapt [data-bot]').length,
  }));
  ok('the ladder and the off-ladder seats are drawn separately',
     roster.off > 0 && panels.adapt === roster.off && panels.rungs === rosterSize - roster.off,
     panels.rungs + ' rungs · ' + panels.adapt + ' off the ladder (roster says ' + roster.off + ')');
  /* ⛑ EVERY OPEN SEAT WEARS ITS OWN COLOR — 2026-08-19, Nate: *"Give each bot box a unique
     color, and that is their aura color for the intro."*
     ⚠⚠ THE SOURCE GATE IN regulars.check.js CANNOT SEE THIS. That one proves the roster
     holds nine distinct aura KEYS and that a rule reads `--bot`; it cannot prove `tint()`
     ever ran. If PJCCVs failed to load, `tint()` returns '' by design and the bench comes up
     nine identical charcoal cards — the graceful fallback working perfectly, and the feature
     silently absent. So this asks the rendered page. [[feature-shipped-but-never-loaded]]
     ⚠ A LOCKED SEAT IS EXCLUDED ON PURPOSE: it keeps the neutral card until you open it. */
  const tints = await p.evaluate(() => [...document.querySelectorAll('[data-bot]')].map(el => ({
    bot: el.dataset.bot,
    locked: el.classList.contains('pt-bot--locked'),
    hex: getComputedStyle(el).getPropertyValue('--bot').trim().toLowerCase(),
  })));
  const openSeats = tints.filter(t => !t.locked);
  const uncolored = openSeats.filter(t => !/^#[0-9a-f]{6}$/.test(t.hex)).map(t => t.bot);
  ok('every open seat is actually painted with its aura', openSeats.length > 0 && uncolored.length === 0,
     uncolored.length ? 'no --bot on: ' + uncolored.join(', ') : openSeats.length + ' seats colored');
  const hexes = openSeats.map(t => t.hex);
  ok('…and no two of them came out the same color',
     hexes.length > 0 && new Set(hexes).size === hexes.length,
     [...new Set(hexes)].length + ' distinct of ' + hexes.length);
  ok('…while a locked seat keeps the neutral card until you open it',
     tints.filter(t => t.locked).every(t => !t.hex),
     tints.filter(t => t.locked).map(t => t.bot).join(', ') || 'none locked in this state');

  /* ⭐ AN UNBEATEN BENCH WEARS NO STARS. Sixteen empty outlines on a bench nobody has
     beaten is decoration on a promise; the first win turns the collection on. */
  ok('…and a player with no wins sees no star chrome at all',
     await p.evaluate(() => document.querySelectorAll('.pt-bots .pt-star').length === 0));
  await shot('01-lobby');

  /* ── 2. WHICH SIDE? ─────────────────────────────────────────────────────────────
     ⛑ IT IS A STRIP UNDER THE BENCH NOW, NOT A SCREEN — 2026-08-20, Nate: *"instead of a
     new window to decide white/black/random ... do what chess.com does and put it as a
     sole option on the bottom."* So the order of these two checks is REVERSED from the
     sheet's: the choice is standing on the lobby before anything is tapped, and the seat
     is one tap. Both halves are asserted, because the whole point of the change is that
     the second tap disappeared. */
  ok('the three colors stand on the bench itself, before any seat is tapped',
     await p.evaluate(() => document.querySelectorAll('.pt-bench-set [data-side]').length === 3));
  ok('…and Random is one of the three',
     await p.evaluate(() => !!document.querySelector('.pt-bench-set [data-side="r"]')));
  /* ⭐⭐ RANDOM IS THE ONE THAT IS ALREADY ON — 2026-09-01, and Nate filed it as a
     structural-integrity issue rather than a preference: *"For Park Tables, default should
     always be set to Random. And it must STAY random."* A park table deals you a color.
     ⚠ THIS RUNS ON A FRESH PROFILE, WHICH IS THE ONLY STATE THAT CAN ANSWER IT. The browser
     is new and nothing has written pjcc.pt.side.v1 yet, so what is pressed here is the
     DEFAULT and not a leftover. Every later section in this file picks a color explicitly,
     which is why the question has to be asked at this exact point in the run. */
  ok('🎲 Random is the one already chosen, before anybody picks',
     await p.evaluate(() => {
       const on = [...document.querySelectorAll('.pt-bench-set [data-side]')]
         .filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.side);
       return on.length === 1 && on[0] === 'r' && !localStorage.getItem('pjcc.pt.side.v1');
     }), 'nothing stored, and the strip says 🎲');
  /* ⚠⚠ AND A WHITE PLAYER WHO ALREADY DECIDED IS NOT RE-ROLLED. The old reader treated
     anything-but-b-or-r as White, so a stored 'w' and a stored NOTHING were the same value —
     moving the default without teaching it to read 'w' back would have quietly taken the
     choice away from everybody who had made it. This is the half of the change that has no
     visible symptom, so it is the half that needs the check. */
  await p.evaluate(() => localStorage.setItem('pjcc.pt.side.v1', 'w'));
  await p.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(400);
  ok('…but a White preference somebody really set is still honored',
     await p.evaluate(() => document.querySelector('.pt-bench-set [data-side="w"]')
       .getAttribute('aria-pressed') === 'true'),
     'an explicit choice outranks the new default');
  await p.evaluate(() => localStorage.removeItem('pjcc.pt.side.v1'));
  await p.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(400);
  /* ⚠⚠ THE STRIP MUST SIT AFTER *BOTH* PANELS. Between them it would read as governing only
     the ladder, telling the player their color does not apply to Auston — which is false.
     Asserted by document position rather than by eye: a CSS change cannot quietly move it. */
  ok('…and it stands below the ladder AND Auston\'s table, so it governs both',
     await p.evaluate(() => {
       const strip = document.querySelector('.pt-bench-set');
       const seats = [...document.querySelectorAll('[data-bot]')];
       return seats.length > 0 && seats.every(s =>
         strip.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_PRECEDING);
     }));
  /* ⚠ 44px IS THE FLOOR THE REST OF THE SITE HOLDS TO, and it is the measurement that
     killed the version of this that lived inside the seat cards (16px stripes). Measured
     on the rendered control, not asserted from the CSS. */
  const ctlBox = await p.evaluate(() => [...document.querySelectorAll('.pt-bench-set [data-side]')]
    .map(e => Math.round(e.getBoundingClientRect().height)));
  ok('…and every one of them clears the 44px tap floor',
     ctlBox.length === 3 && ctlBox.every(h => h >= 44), ctlBox.join(' / ') + ' px tall');
  await shot('02-which-side');

  /* ── 3. PLAYING BLACK — the board turns, and the regular opens ────────────────────
     ⛑ TWO TAPS TOTAL, and they are in this order now: set the color, then take the seat. */
  await p.evaluate(() => document.querySelector('.pt-bench-set [data-side="b"]').click());
  await sleep(120);
  ok('picking a color does not leave the bench — the seats are all still there',
     await p.evaluate(() => document.querySelectorAll('[data-bot]').length > 1));
  await p.evaluate(id => document.querySelector('[data-bot="' + id + '"]').click(), BOT);
  await sleep(1200);
  const sv = await saved();
  ok('the side is written down as a resolved color, never as "random"',
     sv.pc === 'b', 'pc=' + JSON.stringify(sv.pc));
  /* ⚠ THE REAL QUESTION. Screen slot 0 is the top-left square the player is looking at.
     From White it is a8 (index 0); from Black it must be h1 (index 63), or the board did
     not turn around and every coordinate, arrow and material chip below is lying. */
  const sbB = await screenBoard();
  ok('…and the board is drawn from Black\'s side',
     sbB[0] === 63 && sbB[63] === 0, 'top-left slot draws index ' + sbB[0] + ' (want 63)');
  ok('…your nameplate says you have the black pieces',
     (await text('.pt-plate--me')).indexOf('⬛') === 0);
  /* Playing Black means the regular moves first, unprompted — the single most likely thing
     to be forgotten in a room that was White-only for a month. */
  ok('…and the regular opens the game without being asked',
     (await moves()).trim().split(/\s+/).filter(Boolean).length === 1, '"' + (await moves()) + '"');
  await shot('03-playing-black');

  /* ── 4. THE ANALYSIS BOARD, MID-GAME ───────────────────────────────────────────── */
  const beforeLab = await moves();
  ok('the analysis board is offered DURING the game now', await seen('#pt-bot-lab'));
  /* ⚠⚠ THE WASH MUST COST THE BOARD NOTHING, and the first cut of it cost 18px on a desktop
     and 26px on a phone: padding and a border on .pt-boardwrap sit INSIDE its width, so
     every piece re-laid itself the instant the mode was toggled. It reads as a glitch, not
     as a mode, and it is invisible in a screenshot of either state alone — only the pair
     shows it. Measured on both sides of the button rather than eyeballed. */
  const boardBox = () => p.evaluate(() => {
    const r = document.querySelector('.pt-board').getBoundingClientRect();
    return Math.round(r.width) + 'x' + Math.round(r.height);
  });
  const boxBefore = await boardBox();
  const wood = () => p.evaluate(() => { const s = getComputedStyle(document.querySelector('.pt-board'), '::before'); return [/squares\.webp/.test(s.backgroundImage), s.filter]; });
  const woodBefore = await wood();
  const overflowBefore = await p.evaluate(() =>
    document.documentElement.scrollWidth - window.innerWidth);
  await clickId('pt-bot-lab');
  await sleep(250);
  ok('⚠⚠ the board is exactly the same size in analysis as in the game',
     (await boardBox()) === boxBefore, boxBefore + ' → ' + (await boardBox()));
  /* ⚠ ASKED AS A DELTA, NOT AS AN ABSOLUTE. This harness deliberately renders the room
     WITHOUT `layout: page`'s container, so the arena is already wider than the window before
     analysis is opened — an absolute "does the page scroll sideways" would be measuring the
     harness. What must be true is that the wash adds nothing to it. */
  ok('…and the wash adds nothing to the page’s horizontal reach',
     (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= overflowBefore,
     'overflow ' + overflowBefore + 'px in the game, ' +
     (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) + 'px in analysis');
  ok('…and the room visibly changes, so you know where you are',
     await p.evaluate(() => document.getElementById('pt-app').classList.contains('pt-in-lab')));
  ok('…with a way back to the game', await seen('#pt-lab-exit'));
  /* ⚠ THE TWO UNDOS MUST NOT SHARE A VERB. The sandbox's is free and unlimited; the game's
     costs three quarters of a star and there is one a game. A player who has just learned
     one label must not meet the same label meaning the other thing. */
  ok('…and its undo is not called what the costly one is called',
     (await text('#pt-lab-undo') || '').toLowerCase().indexOf('take') < 0,
     '"' + (await text('#pt-lab-undo')) + '" beside the game\'s "Take it back"');
  /* ⚠ THE WASH IS A REAL REPAINT, NOT A CLASS NOBODY STYLED. Ask the browser what the wood
     is actually painted, because a rule that lost the cascade would leave the class on and
     the board identical. [[silent-css-deletions]] */
  const labWood = await wood();
  ok('…and the wood really is a different color in analysis mode, and still his board\'s',
     woodBefore[0] && labWood[0] && woodBefore[1] === 'none' && /grayscale/.test(labWood[1]), JSON.stringify([woodBefore, labWood]));
  await shot('04-analysis-mode');

  /* Move BOTH sides in the sandbox — the thing a game board will not let you do. */
  const sbLab = await screenBoard();
  const legalIn = await p.evaluate(m => {
    const g = PJCCMatch.replayGame(m), L = PJCCChess.legalMoves(g.S);
    return L.length ? { from: L[0].from, to: L[0].to } : null;
  }, beforeLab);
  await tapSq(legalIn.from); await sleep(120); await tapSq(legalIn.to); await sleep(300);
  ok('a piece moves in the sandbox', (await p.evaluate(() =>
     document.querySelectorAll('.pt-moves span').length)) > 0);
  ok('⚠⚠ …and the REAL game has not moved a square', (await moves()) === beforeLab,
     'game "' + (await moves()) + '"');
  /* The sandbox's own move list, rebuilt from the game's list plus the one move just played
     — the page keeps it in a closure on purpose, so the harness reconstructs it rather than
     reaching in for a private. */
  await p.evaluate((base, m) => { window.__labMoves = (base + ' ' + m).trim(); },
    beforeLab, await p.evaluate((f, t) => PJCCChess.nameFromSq(f) + PJCCChess.nameFromSq(t),
      legalIn.from, legalIn.to));
  /* ⚠⚠ THE OTHER COLOR, WHICH IS THE FEATURE. On the game board this side belongs to the
     regular and is not tappable at all; in here it has to move, or "experiment with the
     position" is only half true. Asserted by pushing a piece the player does not own. */
  const theirs = await p.evaluate(() => {
    const g = PJCCMatch.replayGame(window.__labMoves), L = PJCCChess.legalMoves(g.S);
    return L.length ? { from: L[0].from, to: L[0].to, side: g.S.turn } : null;
  });
  ok('…and the pieces on the OPPONENT side move in here too — a game board refuses that',
     !!theirs && theirs.side !== (await saved()).pc, 'to move: ' + (theirs && theirs.side));
  if (theirs) { await tapSq(theirs.from); await sleep(120); await tapSq(theirs.to); await sleep(250); }
  ok('…and the real game is STILL untouched after both', (await moves()) === beforeLab,
     'game "' + (await moves()) + '"');
  ok('…and the opponent has NOT been woken up to answer it',
     await p.evaluate(() => !document.querySelector('.pt-state').textContent.match(/thinking/i)),
     '"' + (await text('.pt-state')) + '"');
  ok('…the price of the experiment is on screen while it can still be avoided',
     await seen('.pt-earned--live'), await text('.pt-earned'));
  await shot('05-analysis-moved');

  /* ⚠⚠ THE FLAG IS ON THE SAVE, NOT IN A CLOSURE. Proved by reloading the page, which is
     what a player does, and which would hand back a full star if this were a variable. */
  ok('⚠⚠ the analysis flag is written to the saved board', (await saved()).usedAn === 1);
  await clickId('pt-lab-exit');
  await sleep(300);
  ok('back-to-game puts the room back the way it was',
     !(await p.evaluate(() => document.getElementById('pt-app').classList.contains('pt-in-lab'))));
  ok('…on the real position, untouched', (await moves()) === beforeLab);
  const sbAfter = await screenBoard();
  ok('…still from your side of the board', sbAfter[0] === sbB[0]);

  /* ── 5. THE TAKEBACK ───────────────────────────────────────────────────────────── */
  await p.evaluate(() => { window.confirm = () => true; });
  /* Play one of ours so there is a pair to lift. */
  const mine = await p.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    const g = PJCCMatch.replayGame(st.moves), L = PJCCChess.legalMoves(g.S);
    return { from: L[0].from, to: L[0].to };
  });
  await tapSq(mine.from); await sleep(150); await tapSq(mine.to);
  await sleep(2500);
  const beforeMull = await moves();
  ok('your move and the regular\'s reply are both on the board',
     beforeMull.trim().split(/\s+/).length === 3, '"' + beforeMull + '"');
  ok('the takeback is offered', await seen('#pt-bot-mull'));
  await clickId('pt-bot-mull');
  await sleep(400);
  const afterMull = await moves();
  ok('⚠ it lifts your move AND the reply it drew — a pair, not a ply',
     afterMull.trim().split(/\s+/).filter(Boolean).length === 1, '"' + afterMull + '"');
  ok('…leaving it your turn again', await p.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    return PJCCMatch.replayGame(st.moves).S.turn === (st.pc || 'w');
  }));
  ok('⚠ …and it is spent, once a game', (await saved()).usedMul === 1);
  /* ⚠ IT STAYS ON SCREEN, SAYING SO, AND LOOKS SHUT. A control that vanishes takes the
     explanation of why with it; one that looks live and does nothing is worse. */
  const spent = await p.evaluate(() => {
    const b = Array.from(document.querySelectorAll('.pt-tools button'))
      .find(e => /taken back/i.test(e.textContent));
    return b ? { there: true, off: b.disabled, dim: +getComputedStyle(b).opacity } : { there: false };
  });
  ok('…which the button says out loud rather than vanishing',
     spent.there && spent.off && !(await seen('#pt-bot-mull')), JSON.stringify(spent));
  ok('…and a spent control actually LOOKS shut', spent.dim < 0.7, 'opacity ' + spent.dim);
  ok('…and the star this game can still earn has dropped to a quarter',
     /quarter/i.test(await text('.pt-earned') || ''), await text('.pt-earned'));
  await shot('06-taken-back');

  /* ── 6. THE STARS ──────────────────────────────────────────────────────────────── */
  /* Rather than play out a whole win eight times, hand the board a finished game and let
     the room's own botFinish decide what it is worth. Fool's mate, from both sides. */
  const award = (pc, uci, flags) => p.evaluate((pc, uci, flags, bot) => {
    localStorage.setItem('pjcc.park.bot.v1', JSON.stringify(
      Object.assign({ bot: bot, moves: uci, done: 0, pc: pc }, flags)));
    location.href = location.pathname + '?table=' + bot;
  }, pc, uci, flags, BOT);

  /* TWO mates, and which one you use depends on which chair the player is in — the whole
     point of the feature is that '1-0' no longer means "you won". WHITE_MATES is fool's mate
     mirrored (1.e4 f6 2.d4 g5 3.Qh5#); BLACK_MATES is the original (1.f3 e5 2.g4 Qh4#). */
  const WHITE_MATES = 'e2e4 f7f6 d2d4 g7g5 d1h5';
  const BLACK_MATES = 'f2f3 e7e5 g2g4 d8h4';

  await award('w', WHITE_MATES, {});
  await sleep(1400);
  ok('a clean win banks a FULL star', ((await stars())[BOT] || {}).w === 'full',
     JSON.stringify((await stars())[BOT]));
  /* ⚑ AND IT SAYS SO. A reward that is only ever mentioned when it has been reduced is a
     penalty with a star drawn on it — the clean win is the moment the feature exists for. */
  ok('…and the board says what was earned, on a clean win too',
     await seen('.pt-earned--won'), await text('.pt-earned'));
  /* The finished board is where the four-button row lives — review, the Stockfish board,
     rematch, and the one that turns you around. Worth a picture. */
  ok('a finished board offers the other side as a rematch', await seen('#pt-bot-swap'),
     await text('#pt-bot-swap'));
  await shot('08-finished');

  await p.evaluate(() => localStorage.removeItem('pjcc.pt.stars.v1'));
  await award('b', BLACK_MATES, {});
  await sleep(1400);
  let S1 = (await stars())[BOT] || {};
  ok('…and the star\'s color is the side you won with', S1.b === 'full', JSON.stringify(S1));

  await award('b', BLACK_MATES, { usedAn: 1 });
  await sleep(1400);
  let S2 = (await stars())[BOT] || {};
  ok('⚠ a helped rematch never eats the full star you already own', S2.b === 'full', JSON.stringify(S2));

  await p.evaluate(() => localStorage.removeItem('pjcc.pt.stars.v1'));
  await award('b', BLACK_MATES, { usedAn: 1 });
  await sleep(1400);
  ok('the analysis board alone earns a HALF star', ((await stars())[BOT] || {}).b === 'half',
     JSON.stringify((await stars())[BOT]));

  await p.evaluate(() => localStorage.removeItem('pjcc.pt.stars.v1'));
  await award('b', BLACK_MATES, { usedMul: 1 });
  await sleep(1400);
  ok('the takeback alone earns a QUARTER star', ((await stars())[BOT] || {}).b === 'quarter',
     JSON.stringify((await stars())[BOT]));

  await p.evaluate(() => localStorage.removeItem('pjcc.pt.stars.v1'));
  await award('b', BLACK_MATES, { usedAn: 1, usedMul: 1 });
  await sleep(1400);
  ok('⚠ both aids together earn the SMALLER of the two — the takeback outranks',
     ((await stars())[BOT] || {}).b === 'quarter', JSON.stringify((await stars())[BOT]));

  /* A loss earns nothing, and must not quietly write a star of any size. */
  await p.evaluate(() => localStorage.removeItem('pjcc.pt.stars.v1'));
  await award('w', BLACK_MATES, {});             // the player is White, and White is the one mated
  await sleep(1400);
  ok('losing earns no star at all', Object.keys(await stars()).length === 0,
     JSON.stringify(await stars()));

  /* ── 7. THE LOCKED SEATS ───────────────────────────────────────────────────────── */
  const lockedCard = () => p.evaluate(() => {
    const el = document.querySelector('[data-bot="princess"]');
    return el ? { locked: el.disabled, words: el.textContent.replace(/\s+/g, ' ').trim() } : null;
  });
  const backToPark = async () => { await p.goto(URL, { waitUntil: 'networkidle2' }); await sleep(500); };

  await p.evaluate(() => { localStorage.removeItem('pjcc.pt.stars.v1');
                           localStorage.removeItem('pjcc.pt.beaten.v1'); });
  await backToPark();
  ok('Princess starts locked', (await lockedCard()).locked);

  /* A HELPED win over Robert must not open her seat — his call, 2026-08-18. */
  await p.evaluate(() => {
    localStorage.setItem('pjcc.pt.beaten.v1', JSON.stringify(['robert']));
    localStorage.setItem('pjcc.pt.stars.v1', JSON.stringify({ robert: { w: 'half' } }));
  });
  await backToPark();
  let lc = await lockedCard();
  ok('⚠ a win with the analysis board does NOT open her seat', lc.locked, lc.words);
  ok('…and the card names the price it now wants, rather than one already paid',
     /no help/i.test(lc.words), lc.words);

  await p.evaluate(() => localStorage.setItem('pjcc.pt.stars.v1', JSON.stringify({ robert: { w: 'full' } })));
  await backToPark();
  ok('a full star opens her seat', !(await lockedCard()).locked);

  /* ⚠⚠ THE GRANDFATHER CLAUSE — a save from before stars existed. Every bot board was
     White-only and neither aid existed, so those wins were all clean wins. Without this,
     shipping stars re-locks a seat somebody already earned, which is the worst thing an
     update can do to a save. */
  await p.evaluate(() => {
    localStorage.removeItem('pjcc.pt.stars.v1');
    localStorage.setItem('pjcc.pt.beaten.v1', JSON.stringify(['robert']));
  });
  await backToPark();
  ok('⚠⚠ a win banked BEFORE stars existed still opens her seat',
     !(await lockedCard()).locked, 'no star record, robert in the old beaten list');
  ok('…and it is drawn as the white star it was won with',
     await p.evaluate(() => {
       const el = document.querySelector('[data-bot="robert"] .pt-star');
       return !!el && el.className.indexOf('pt-star--w') >= 0 && el.className.indexOf('pt-star--full') >= 0;
     }));
  await shot('07-bench-with-stars');

  /* ══ 9. THE CLOCK ═══════════════════════════════════════════════════════════════════
     2026-08-20, Nate: *"We should also add time control options. We can use the general
     terms like bullet and blitz, etc, right?"* — on the BOT boards, which is the half of
     this page that can have a real total-game clock (the live tables need SQL time banks
     and Realtime first; see the note over the clock block in the room).

     Everything here is driven through the real room. A clock is exactly the kind of feature
     that passes a source check while being wrong on screen — the arithmetic can be perfect
     and still be charged to the wrong player. [[green-must-name-what-ran]] */
  const clockState = () => p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {};
    const pill = [...document.querySelectorAll('[data-clock]')].map(e => ({
      c: e.getAttribute('data-clock'), t: e.textContent, run: e.classList.contains('run'),
      low: e.classList.contains('low'), off: e.classList.contains('off') }));
    return { tc: s.tc, mw: s.mw, mb: s.mb, pc: s.pc, done: s.done,
             result: s.result, reason: s.reason, moves: (s.moves || '').trim(), pill };
  });
  const pickCtl = (attr, v) => p.evaluate((a, val) => {
    const el = document.querySelector('[' + a + '="' + val + '"]');
    if (!el) throw new Error('no control ' + a + '=' + val); el.click();
  }, attr, v);

  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.removeItem('pjcc.pt.stars.v1');
                           localStorage.removeItem('pjcc.pt.beaten.v1'); });
  await backToPark();

  ok('the bench offers a clock as well as a color',
     await p.evaluate(() => document.querySelectorAll('.pt-bench-set [data-tc]').length === 6));
  /* ⛑⛑ THE DEFAULT CHANGED ON 2026-09-02 AND THIS CHECK CHANGED WITH IT. It used to assert
     "No clock" and call that the compatibility promise; Nate reversed it after a game opened
     at one minute — *"Make it default … to a five minute game with a one second increment."*
     ⚠ ASSERTED ON A CLEARED KEY, which is the only state where a default is observable at
     all. Every other clock case in this file sets `pjcc.pt.tc.v2` explicitly, so a regression
     to "No clock" would be invisible everywhere but here. */
  await p.evaluate(() => localStorage.removeItem('pjcc.pt.tc.v2'));
  await backToPark();
  ok('…and Blitz 5+1 is the one already selected on a browser that has never picked',
     await p.evaluate(() => {
       const on = document.querySelector('.pt-bench-set [data-tc].on');
       return !!on && on.getAttribute('data-tc') === 'b5i';
     }),
     await p.evaluate(() => {
       const on = document.querySelector('.pt-bench-set [data-tc].on');
       return on ? on.getAttribute('data-tc') : 'nothing is lit';
     }));
  /* ⭐ AND THE +1 IS REAL, not a label. `sub` is what a human reads and `inc` is what the
     clock spends, and the two live in the same row precisely so they cannot disagree — so
     the check reads the row the page will actually play under. */
  ok('…and the row it names actually carries a one-second increment',
     await p.evaluate(() => {
       const b = document.querySelector('.pt-bench-set [data-tc="b5i"]');
       return !!b && /5\+1/.test(b.textContent);
     }));

  /* ── the control is stamped onto the board at sit-down ─────────────────────────── */
  await pickCtl('data-tc', 'b5');
  await pickCtl('data-side', 'w');
  await p.evaluate(id => document.querySelector('[data-bot="' + id + '"]').click(), BOT);
  await sleep(400);
  let ck = await clockState();
  ok('picking Blitz and sitting down stamps the control on the saved board',
     ck.tc === 'b5' && ck.mw === 300000 && ck.mb === 300000,
     'tc=' + ck.tc + ' mw=' + ck.mw + ' mb=' + ck.mb);
  ok('…and both nameplates wear a clock reading five minutes',
     ck.pill.length === 2 && ck.pill.every(x => x.t === '5:00'),
     ck.pill.map(x => x.c + ':' + x.t).join(' '));
  ok('…and the board says which control it is being played under',
     /Blitz 5\+0/.test(await text('.pt-row-chips')), await text('.pt-row-chips'));

  /* ⚠ IT MUST NOT RUN BEFORE THE FIRST MOVE. Sitting down and reading the bench for a
     minute is not a game in progress, and a clock that started on arrival would flag
     somebody who never played. Asserted by WAITING and re-reading, not by reading a flag. */
  await sleep(900);
  ck = await clockState();
  ok('⚠ the clock does not run before the first move is played',
     ck.pill.every(x => x.t === '5:00') && !ck.pill.some(x => x.run),
     ck.pill.map(x => x.c + ':' + x.t).join(' '));

  /* A helper, because this is done twice and the second time is the one that counts. */
  const playOne = async (pause) => {
    const mv = await p.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
      const g = PJCCMatch.replayGame(st.moves || ''), L = PJCCChess.legalMoves(g.S);
      return { from: L[0].from, to: L[0].to };
    });
    await tapSq(mv.from); await sleep(pause); await tapSq(mv.to);
    await sleep(1400);                                  // let the regular answer
  };

  /* ⭐ THE OPENING MOVE IS FREE, AND THAT IS THE DESIGN, NOT A LEAK. The clock starts when
     the game does — on the first move — because the alternative is that sitting down and
     reading the bench for two minutes flags you before you have played a move. It is also
     what chess.com's bots do. Pinned down here so it cannot be quietly "fixed" into a room
     that punishes arriving.
     ⚠ THE REGULAR'S DICE PINNED LOW (PJCCThinkTime.z, his 12-17 think times): its move then costs its clock the floor,
     0.5 s at a full clock, and the punch order below can tell its think from yours. */
  await p.evaluate(() => { window.PJCCThinkTime.z = () => -2.5; });
  await playOne(1400);
  ck = await clockState();
  ok('⭐ the move that STARTS the game is free — the clock starts with it, not before it',
     ck.mw === 300000, 'you still have ' + ck.mw + 'ms after a 1.4s first move');
  ok('…and from that move on the regular is on its own clock',
     ck.mb < 300000, BOT + ' spent ' + (300000 - ck.mb) + 'ms');

  /* ⚠⚠ AND NOW THE PUNCH ORDER, WHICH IS THE BUG THIS SECTION EXISTS FOR. `clockSide()`
     reads the ply count, so the instant a move is appended it names the OTHER player —
     banking after the append instead of before would charge your think to your opponent,
     and every total on screen would still look perfectly plausible. Maxwell's book move costs him
     the 0.5 s floor, so a 1.4s think of ours is unmistakably ours. */
  const wBefore = ck.mw, bBefore = ck.mb;
  await playOne(1400);
  ck = await clockState();
  const spentW = wBefore - ck.mw, spentB = bBefore - ck.mb;
  ok('⚠⚠ the time you spent thinking came off YOUR clock, not the regular\'s',
     spentW >= 1000 && spentB >= 450 && spentB < 1000,
     'you spent ' + spentW + 'ms · ' + BOT + ' spent ' + spentB + 'ms');

  /* ⚠⚠ THE ANALYSIS BOARD PAUSES IT — a deliberate refusal to charge twice. Opening the
     sandbox already costs you most of a star; if it also burned your clock the two prices
     would compound into "never open this in bullet", which is the feature turning itself
     off. Measured across a real wait, in the real sandbox. */
  await clickId('pt-bot-lab');
  await sleep(200);
  const parked = (await clockState()).pill.map(x => x.t).join('|');
  await sleep(1200);
  ok('⚠⚠ the analysis board pauses the clock instead of charging you twice',
     (await clockState()).pill.map(x => x.t).join('|') === parked,
     parked + ' → ' + (await clockState()).pill.map(x => x.t).join('|'));
  await clickId('pt-lab-exit');
  await sleep(200);

  /* ⚠ AND GETTING UP BANKS IT. Without this, "← The park" and straight back in returns
     every second of the think you were in the middle of — a refill you could lean on once
     a move. Read from the SAVE, which is the thing that has to carry it. */
  const beforeLeave = (await clockState()).mw;
  await sleep(900);
  await clickId('pt-back');
  await sleep(400);
  const banked = (await clockState()).mw;
  ok('⚠ walking back to the park banks the running clock, it is not a free refill',
     banked < beforeLeave, beforeLeave + 'ms → ' + banked + 'ms on the saved board');

  /* ── the flag ────────────────────────────────────────────────────────────────────
     Wound down by writing a nearly-empty bank onto the saved board and re-entering the
     room, rather than by waiting five real minutes. The board resumes from its save, so
     this is the same code path a genuine low clock reaches. */
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    s.mw = 250;                                   // you are White, and you have a quarter second
    localStorage.setItem('pjcc.park.bot.v1', JSON.stringify(s));
    localStorage.removeItem('pjcc.pt.stars.v1');
  });
  await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
  await sleep(1500);
  ck = await clockState();
  ok('running out of time ends the game', !!ck.done, 'done=' + ck.done);
  ok('…as a LOSS, in PGN terms, for the side that flagged',
     ck.result === '0-1' && ck.reason === 'timeout',
     ck.result + ' · ' + ck.reason);
  /* ⚠⚠ HIS RULE: *"flagging is a loss, no star."* It falls out of routing the flag through
     the same tail every other ending uses — a star is only ever awarded behind `botWon` —
     but it is the half of the sentence a player would feel, so it is asserted rather than
     reasoned about. */
  ok('⚠⚠ …and it earns no star, the same as any other loss',
     await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('pjcc.pt.stars.v1')) || {}).length === 0),
     JSON.stringify(await stars()));
  ok('…and the board says so in words',
     /timeout/.test(await text('.pt-state')), await text('.pt-state'));
  await shot('09-flagged');

  /* ══ 10. THE REGULAR'S CLOCK, SWITCHED OFF FROM THE BOARD ════════════════════════
     2026-08-20, Nate: *"You can also turn Bot clock off if you choose (an option available
     IN-GAME)."* You keep your clock; the regular plays untimed. */
  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.setItem('pjcc.pt.tc.v2', ''); });
  await backToPark();
  await p.evaluate(id => document.querySelector('[data-bot="' + id + '"]').click(), BOT);
  await sleep(400);
  /* ⚠ NO CLOCK, NO BUTTON. The row this lives in has had three controls since it was
     built, and a fourth that appears in a game with nothing to switch would be a control
     about a feature that is not on. */
  ok('a clockless game does not grow a bot-clock button',
     await p.evaluate(() => !document.getElementById('pt-bot-clock')));

  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.setItem('pjcc.pt.tc.v2', 'b5'); });
  await backToPark();
  await p.evaluate(id => document.querySelector('[data-bot="' + id + '"]').click(), BOT);
  await sleep(400);
  ok('…but a timed one does, and it starts On',
     await p.evaluate(() => {
       const b = document.getElementById('pt-bot-clock');
       return !!b && b.getAttribute('aria-pressed') === 'true' && /On/.test(b.textContent);
     }));
  await playOne(300);
  await clickId('pt-bot-clock');
  await sleep(250);
  ck = await clockState();
  /* ⭐ THE DASH IS THE POINT. A clock stuck at 4:58 for ten moves looks like a bug; a dash
     looks like a decision, which is what it is. Read off the RENDERED pill, by color, so
     this cannot pass by switching off the wrong one. */
  const botColor = ck.pc === 'w' ? 'b' : 'w';
  ok('switching it off puts a dash on the REGULAR\'s plate',
     ck.pill.some(x => x.c === botColor && x.t === '–' && x.off),
     ck.pill.map(x => x.c + ':' + x.t).join(' '));
  ok('…and leaves YOUR clock exactly where it was',
     ck.pill.some(x => x.c === ck.pc && /^\d/.test(x.t) && !x.off),
     ck.pill.map(x => x.c + ':' + x.t).join(' '));
  ok('…and the button says so', await p.evaluate(() => {
       const b = document.getElementById('pt-bot-clock');
       return !!b && b.getAttribute('aria-pressed') === 'false' && /Off/.test(b.textContent);
     }));

  /* ⚠⚠ AND THE BANK MUST NOT DRAIN WHILE IT IS OFF — which is a SEPARATE guard from the one
     that stops it flagging, and this check exists because the first version of this section
     did not know that. There are two: `clockSync()` refuses to start the stopwatch on a
     switched-off side, and `clockTick()` refuses to flag one. Deleting the first left every
     check green — the tick guard covered for it — while the regular's bank quietly drained
     behind a dash. Switch it back ON mid-game and you would find time missing that nothing
     on screen ever spent. So: note the bank, play two real moves with it off, switch back
     on, and demand the number is exactly where it was. [[green-must-name-what-ran]] */
  const bankOff = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    return s[s.pc === 'w' ? 'mb' : 'mw'];
  });
  await playOne(700);
  await playOne(700);
  await clickId('pt-bot-clock');                       // …and back on
  await sleep(250);
  const bankBack = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    return s[s.pc === 'w' ? 'mb' : 'mw'];
  });
  ok('⚠⚠ …and its bank does not drain behind the dash while it is off',
     bankBack === bankOff, bankOff + 'ms → ' + bankBack + 'ms across two moves');
  await clickId('pt-bot-clock');                       // leave it off for the checks below
  await sleep(250);

  /* ⚠⚠ AND IT SURVIVES A RELOAD, because it rides on the saved board rather than in a
     closure — the same rule the analysis and takeback flags follow. A setting that
     evaporated on refresh would be worse than no setting. */
  const offBefore = (await clockState()).mw;
  await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
  await sleep(700);
  ok('⚠ the choice survives a reload', await p.evaluate(() => {
       const b = document.getElementById('pt-bot-clock');
       return !!b && b.getAttribute('aria-pressed') === 'false';
     }), 'it lives on the saved board, not in a variable');

  /* ⚠⚠ THE BEHAVIOR, END TO END: A SWITCHED-OFF CLOCK NEVER ENDS THE GAME. Wound to exactly
     zero — the state where every downstream check would flag — and then left alone while
     the regular thinks.
     ⚠ BE HONEST ABOUT WHAT THIS PROVES. It proves the OUTCOME, not any one line. There are
     two guards in the room (clockSync will not start the stopwatch on a switched-off side;
     clockTick will not flag one), and mutation-testing showed the SECOND is unreachable
     while the first exists — deleting it leaves this green, because the tick is not running
     at all. So the drain check above is what actually pins the live guard, and this one is
     the promise a player would feel. Both are worth having; only one is a line test. */
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    s[s.pc === 'w' ? 'mb' : 'mw'] = 0;            // the REGULAR's bank, genuinely empty
    localStorage.setItem('pjcc.park.bot.v1', JSON.stringify(s));
  });
  await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
  await sleep(1800);
  ck = await clockState();
  ok('⚠⚠ a switched-off clock cannot fall, however long the regular takes',
     !ck.done, 'done=' + ck.done + ' result=' + (ck.result || 'none'));
  ok('…and YOUR clock is still the one running', ck.mw !== undefined && ck.mw > 0,
     'you have ' + ck.mw + 'ms');
  await shot('10-bot-clock-off');

  /* ══ 10b. THE INCREMENT IS PAID, NOT PRINTED (2026-09-02) ══════════════════
     Blitz 5+1 is the DEFAULT control now, which makes the increment the first thing a new
     player meets — and until today nothing in this file had ever watched one get paid.
     `sub: '5+1'` and `inc: 1000` are two fields on one row and a check that reads the label
     proves only that somebody typed it.

     ⭐ THE ASSERTION IS THAT THE BANK GOES UP PAST ITS OWN STARTING NUMBER, which is the
     one outcome arithmetic cannot fake: spend 300ms on a move, be credited 1000, and 5:00
     becomes 5:00-and-change. A "spent less than we expected" check would pass on a machine
     under load with the increment deleted.
     ⚠ THE FIRST MOVE IS FREE AND PAYS NOTHING — the stopwatch is not running yet, so
     clockBank() returns before it can credit. It takes the SECOND move to see one. */
  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.setItem('pjcc.pt.tc.v2', 'b5i'); });
  await backToPark();
  await pickCtl('data-side', 'w');
  await p.evaluate(id => document.querySelector('[data-bot="' + id + '"]').click(), BOT);
  await sleep(400);
  ck = await clockState();
  ok('the default control sits down as a five-minute game',
     ck.tc === 'b5i' && ck.mw === 300000, 'tc=' + ck.tc + ' mw=' + ck.mw);
  /* ⚠⚠ playOne() IS NOT USABLE HERE and the reason is the measurement. It waits 1.4s for
     the regular to answer, and every one of those milliseconds runs on YOUR clock once the
     reply lands — so a paid increment arrives and is immediately outspent, which is exactly
     how the first cut of this check failed while the feature worked. Move fast, then read. */
  const fastMove = async () => {
    const mv = await p.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
      const g = PJCCMatch.replayGame(st.moves || ''), L = PJCCChess.legalMoves(g.S);
      return { from: L[0].from, to: L[0].to };
    });
    await tapSq(mv.from); await tapSq(mv.to);
  };
  const waitPlies = async (n) => {
    for (let i = 0; i < 40; i++) {
      if ((await moves()).split(/\s+/).filter(Boolean).length >= n) return true;
      await sleep(100);
    }
    return false;
  };
  await fastMove();                        // the opener — free, and credits nothing
  ok('the regular answers the opening move', await waitPlies(2));
  ck = await clockState();
  ok('⚠ the free opening move earns no increment either',
     ck.mw === 300000, 'you have ' + ck.mw + 'ms after the first move');
  await fastMove();                        // a real move, played the instant it is our turn
  await sleep(200);
  ck = await clockState();
  ok('⭐ a fast move under 5+1 leaves you with MORE than you started with',
     ck.mw > 300000, 'you have ' + ck.mw + 'ms — started at 300000');

  /* ══ 10b′. THE REGULAR THINKS LIKE A PERSON (his 12-17) ══════════════════════════════
     "Have random think-times where the opponent pauses three seconds, but the clock moves 5 or 10 or 20 or 30 seconds
     or anywhere in between. During time pressure, have them act accordingly." Its dice pinned high: a reply you watch
     for three seconds at most costs its clock over twice that, and with five seconds left 1.8 s at most under 5+1
     (0.18 of what is left and 0.9 of the increment), so it never flags. Timed from your move to its reply. */
  const regularThinks = async (z, ply) => {
    await p.evaluate((zz) => { window.PJCCThinkTime.z = () => zz; }, z);
    const b0 = (await clockState()).mb, t0 = Date.now();
    await fastMove();
    for (let i = 0; i < 120 && (await moves()).split(/\s+/).filter(Boolean).length < ply; i++) await sleep(50);
    const c1 = await clockState();
    return { wall: Date.now() - t0, cost: b0 - c1.mb + 1000, done: c1.done, n: c1.moves.split(/\s+/).length };
  };
  await waitPlies(4);
  const th = await regularThinks(2.5, 6);
  ok('⭐ the regular thinks on its clock like a person: three seconds to watch, far more off its clock',
     th.n === 6 && th.wall <= 3500 && th.cost >= 2 * th.wall && th.cost >= 5000,
     'you waited ' + th.wall + 'ms · it spent ' + th.cost + 'ms of its clock');
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    s.mb = 5000;
    localStorage.setItem('pjcc.park.bot.v1', JSON.stringify(s));
  });
  await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
  await sleep(300);
  const tp = await regularThinks(2.5, 8);
  ok('⭐ …and with five seconds left it hurries, and does not flag',
     tp.n === 8 && !tp.done && tp.cost <= 1950,
     'it spent ' + tp.cost + 'ms of its five seconds in ' + tp.wall + 'ms');

  /* ══ 10c. THE BOARD DOES NOT MOVE WHEN A CAPTION ARRIVES (2026-09-02) ═══════════
     Nate: *"after one move the board moved down to fit the line 'Queen's gambit' and moved
     again when it says they left the book. I want to keep those lines but not have the game
     board move down."*

     ⚠⚠ MEASURED ON THE REAL PAGE, TWICE, WITH A RULER — the board's own top edge in the
     viewport, on a board with no captions and then on one carrying two. A check that only
     asserted `.pt-caps` exists would pass with the rail's min-height deleted, which is the
     entire fix. [[measure-the-real-page]]
     ⭐ THE POSITION IS SEEDED, NOT PLAYED, because the caption has to be a KNOWN one: legal
     junk moves classify as nothing, and this needs an opening with a name on it. 1.d4 d5
     2.c4 e6 is the Queen's Gambit Declined — his own example, near enough. */
  const boardTop = () => p.evaluate(() => {
    const b = document.querySelector('.pt-board');
    return b ? Math.round(b.getBoundingClientRect().top) : -1;
  });
  const seedBoard = async (mv) => {
    await p.evaluate(m => localStorage.setItem('pjcc.park.bot.v1', JSON.stringify({
      bot: 'maxwell', moves: m, done: 0, pc: 'w', tc: '', logged: 1 })), mv);
    await backToPark();
    await p.evaluate(() => document.querySelector('[data-bot="maxwell"]').click());
    await sleep(500);
  };

  await seedBoard('');
  const topEmpty = await boardTop();
  ok('a board with nothing to say still reserves the caption rail',
     await p.evaluate(() => {
       const r = document.querySelector('.pt-caps');
       return !!r && r.getBoundingClientRect().height >= 40;
     }),
     await p.evaluate(() => {
       const r = document.querySelector('.pt-caps');
       return r ? Math.round(r.getBoundingClientRect().height) + 'px tall' : 'no rail at all';
     }));

  await seedBoard('d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8 g1f3 h7h6');
  ok('…and a named opening really does turn up in it',
     /\S/.test(await p.evaluate(() => (document.querySelector('.pt-caps .pt-open') || {}).textContent || '')),
     await p.evaluate(() => (document.querySelector('.pt-caps') || {}).textContent || '(empty)'));
  const topCapped = await boardTop();
  ok('⭐⭐ …and the board is in exactly the same place it was',
     topCapped === topEmpty && topEmpty > 0,
     'empty ' + topEmpty + 'px → captioned ' + topCapped + 'px · rail ' +
     await p.evaluate(() => Math.round(document.querySelector('.pt-caps').getBoundingClientRect().height)) + 'px');
  await shot('10c-caption-rail');

  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.setItem('pjcc.pt.tc.v2', ''); });

  /* ── 11. RANDOM STAYS RANDOM ──────────────────────────────────────────────────────
     ⛑⛑ THE BUG THIS SECTION EXISTS FOR SHIPPED AND WAS INVISIBLE. "Other side" ended with
     an unconditional saveSidePref(), so ONE tap converted a Random player into a fixed one
     permanently: the strip read 🎲 on the way in and ⬛ on the way out, no dialog, no undo,
     and every game after it the same color. Wanting the other side of THIS board says
     nothing about wanting to stop being dealt one.
     ⚠ THE ASSERTION IS ON THE STORED PREFERENCE, NOT ON THE STRIP'S PAINT. The strip is
     redrawn from the preference, so checking the pixels would pass on a page that had
     already been corrupted and simply not repainted yet. */
  /* ⚠ "OTHER SIDE" IS A POST-GAME CONTROL — drawn beside "Play again", only on a finished
     board — so the run has to sit down and actually finish before it can reach for it.
     ⛑ AND THE GAME IS FINISHED BY RESIGNING, NOT BY STAMPING done=1 INTO STORAGE. The first
     version of this did the latter and never got a button: reloading with a saved game whose
     `done` is set makes botSitDown() treat it as no game at all and deal a fresh one, so the
     fabricated ending was thrown away on the very next navigation and the board came up mid
     game, at move one, looking perfectly normal. [[measure-the-real-page]] */
  p.on('dialog', (d) => d.accept());
  const sitAndFinish = async (pref, atTheBoard) => {
    await p.evaluate((v) => { localStorage.setItem('pjcc.pt.side.v1', v);
                              localStorage.removeItem('pjcc.park.bot.v1'); }, pref);
    await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
    await sleep(1000);
    const dealt = await p.evaluate(() =>
      (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc);
    if (atTheBoard) await atTheBoard();
    await p.evaluate(() => document.getElementById('pt-bot-resign').click());
    await sleep(700);
    return dealt;
  };

  const dealtR = await sitAndFinish('r');
  ok('sitting down on 🎲 deals a real color onto the board',
     dealtR === 'w' || dealtR === 'b',
     'the saved game stores a color, never "random" — dealt ' + dealtR);
  const swapped = await p.evaluate(() => {
    const b = document.getElementById('pt-bot-swap');
    if (!b) return null;
    b.click(); return true;
  });
  await sleep(900);
  const afterSwap = await p.evaluate(() => ({
    pref: localStorage.getItem('pjcc.pt.side.v1'),
    pc: (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc
  }));
  ok('"Other side" is really there on a finished board, and it turns it around',
     swapped === true && afterSwap.pc && afterSwap.pc !== dealtR,
     dealtR + ' → ' + afterSwap.pc);
  ok('⛑⛑ …and it did NOT quietly convert 🎲 into a fixed color',
     afterSwap.pref === 'r',
     'preference is ' + JSON.stringify(afterSwap.pref) +
     (afterSwap.pref === 'r' ? '' : ' — one tap and the strip has been hijacked'));
  /* ⚠ AND THE SAME TAP ON A REAL CHOICE STILL MOVES THE STRIP, which is the behavior that
     was right all along. Without this, a guard that simply never saved would leave the
     check above green — the failure mode is a preference that stops following you. */
  await sitAndFinish('w');
  await p.evaluate(() => document.getElementById('pt-bot-swap').click());
  await sleep(900);
  ok('…while a player who picked White and swapped now prefers Black',
     await p.evaluate(() => localStorage.getItem('pjcc.pt.side.v1')) === 'b',
     'an explicit choice still follows you back to the bench');
  /* ⛑⛑ AND THE THIRD WAY RANDOM STOPS BEING RANDOM: THE REMATCH. "Play again" keeps the
     chair you are in, which is exactly right for somebody who ASKED for a color — and on 🎲
     it means the coin is tossed once and then honored forever, one rematch at a time, which
     is the same defect as the swap above wearing a friendlier face.
     ⚠⚠ THE COIN IS FORCED RATHER THAN OBSERVED, and that is what makes this a test instead
     of a bet. Watching a dozen rematches for both colors to turn up is a check that fails
     for free roughly one run in a thousand and proves nothing on any single run; pinning
     Math.random makes the expected color a fact. 0.9 deals Black, 0.1 deals White — so if
     the rematch re-rolls, this board must come back the OTHER color. */
  /* ⚠⚠ THE OVERRIDE IS INSTALLED PER *DOCUMENT*, NOT PER PAGE, AND THE FIRST VERSION WAS
     NOT. Setting Math.random with p.evaluate() and then navigating throws the override away
     with the document — so the coin was never forced, the deal came out of the real random,
     and the pair of checks below went green on a 50/50 guess. The paired "deals what it was
     told to" line is what caught it; without it the re-roll check was a coin toss wearing a
     test's clothes. [[green-must-name-what-ran]]
     ⚠ AND IT READS THE FORCED VALUE OUT OF STORAGE rather than being baked in, so the same
     one installation covers every navigation in this section and clearing the key hands the
     page its real Math.random back. */
  await p.evaluateOnNewDocument(() => {
    const real = Math.random;
    Math.random = function () {
      let v = null;
      try { v = localStorage.getItem('__coin'); } catch (e) {}
      return v === null ? real() : Number(v);
    };
  });
  await p.evaluate(() => localStorage.setItem('__coin', '0.9'));
  const dealtAgain = await sitAndFinish('r');
  ok('the forced coin deals the color it was told to', dealtAgain === 'b',
     'random 0.9 is Black — dealt ' + dealtAgain);
  await p.evaluate(() => localStorage.setItem('__coin', '0.1'));
  await p.evaluate(() => document.getElementById('pt-bot-again').click());
  await sleep(1000);
  ok('⛑⛑ a rematch on 🎲 tosses the coin again rather than keeping the chair',
     await p.evaluate(() => (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc) === 'w',
     'dealt black, then a coin that says white — a board still on black is a chair nobody chose');
  /* ⚠ AND THE OTHER HALF OF THE RULE: a player who PICKED a color keeps it across a rematch.
     Without this, "always re-roll" passes the check above and quietly overrides every
     explicit choice on the page. */
  await p.evaluate(() => localStorage.setItem('__coin', '0.1'));
  await sitAndFinish('b');
  await p.evaluate(() => document.getElementById('pt-bot-again').click());
  await sleep(1000);
  ok('…while a rematch for somebody who picked Black is still Black',
     await p.evaluate(() => (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc) === 'b',
     'the coin says white and it is not being asked');
  await p.evaluate(() => localStorage.removeItem('__coin'));

  /* ⚠ A SYMBOL A FINISHED BOARD SHOWS FIRST WAS LAID OUT AT LOAD (his 01-02, "fix the mate's dropped frame too"): the
     first search of the computer's fonts for one took 18 ms of the mate's frame. Each (symbol, font) the end adds must
     be in the page's warm copy, and that copy laid out: display:none keeps its fonts and lays out nothing. */
  const glyphKeys = () => p.evaluate(() => {
    const keys = (root) => {
      const out = [];
      if (root) root.querySelectorAll('*').forEach((el) => {
        let own = '';
        el.childNodes.forEach((n) => { if (n.nodeType === 3) own += n.data; });
        const s = getComputedStyle(el), f = [s.fontFamily, s.fontSize, s.fontWeight, s.fontStyle].join(' ');
        for (const c of own) if (c.codePointAt(0) >= 0x2190) out.push(c + ' ' + f);
      });
      return out;
    };
    const w = document.querySelector('.pt-glyph-warm');
    return { room: keys(document.getElementById('pt-app')), warm: keys(w),
             laid: !!w && w.children.length > 0 && [...w.children].every((el) => el.getClientRects().length > 0) };
  });
  let atBoard = null;
  await sitAndFinish('w', async () => {
    await playOne(150);                                 // a game with a move in it gets Review and Copy PGN
    await p.waitForFunction(() => document.querySelector('.pt-state.go'), { timeout: 15000 }).catch(() => {});
    atBoard = await glyphKeys();
  });
  const atEnd = await glyphKeys();
  const endFirst = [...new Set(atEnd.room.filter((k) => !atBoard.room.includes(k)))];
  const unwarmed = endFirst.filter((k) => !atEnd.warm.includes(k));
  ok('⭐ every symbol a finished board shows first was laid out at load, unseen, in the font it ends up in',
     endFirst.length >= 2 && !unwarmed.length && atEnd.laid,
     'first at the end: ' + endFirst.map((k) => k.split(' ')[0]).join(' ') + (unwarmed.length ? ' · NOT WARMED: ' + unwarmed.join(' | ') : '') +
     (atEnd.laid ? '' : ' · the warm copy is not laid out'));

  /* ── 12. A LINK MAY NAME THE CHAIR — FOR ONE GAME ─────────────────────────────────
     ⛑⛑ THE SEAM BETWEEN TWO ROOMS, AND THE ONLY REASON IT IS CHECKED HERE IS THAT NOTHING
     ELSE COULD SEE IT. The Academy drills you as Black against a named regular and then
     hands you a door to his table. On the day the bench moved to Random-by-default, half of
     everyone walking through it sat down as White — where that regular's opening book does
     not run — and both changes passed their own gates.
     ⚠⚠ THE SECOND ASSERTION IS THE IMPORTANT ONE. Making the link work is easy; making it
     work WITHOUT writing the preference is the whole design, because a link that quietly
     pinned somebody to Black would be this morning's "Other side" bug wearing a new coat. */
  await p.evaluate(() => { localStorage.setItem('pjcc.pt.side.v1', 'r');
                           localStorage.removeItem('pjcc.park.bot.v1'); });
  await p.goto(URL + '?table=' + BOT + '&side=b', { waitUntil: 'networkidle2' });
  await sleep(1000);
  const viaDoor = await p.evaluate(() => ({
    pc: (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc,
    pref: localStorage.getItem('pjcc.pt.side.v1')
  }));
  ok('a link that names a chair seats you in it',
     viaDoor.pc === 'b', 'asked for black, dealt ' + viaDoor.pc);
  ok('⛑⛑ …without touching the strip you walk back out to',
     viaDoor.pref === 'r',
     'preference is ' + JSON.stringify(viaDoor.pref) +
     (viaDoor.pref === 'r' ? ' — still a coin for the next seat' : ' — the link has pinned him'));
  /* ⚠ AND THE OTHER DIRECTION, so "always force black" cannot pass the pair above. */
  await p.evaluate(() => localStorage.removeItem('pjcc.park.bot.v1'));
  await p.goto(URL + '?table=' + BOT + '&side=w', { waitUntil: 'networkidle2' });
  await sleep(1000);
  ok('…and it can name the other chair just as well',
     await p.evaluate(() => (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc) === 'w',
     'the parameter is read, not assumed');
  /* ⚠⚠ AND A BOARD ALREADY IN PROGRESS OUTRANKS THE LINK. Re-opening a bookmark mid-game
     must not restart you in the other chair and throw the position away.
     ⚠ BE HONEST ABOUT WHICH LINE THIS PINS: NOT the early return in botSitDown. Deleting
     that guard outright leaves this green, because botStart() carries its own resume and
     answers first. This is the promise a player would feel, and the guard it names is the
     second lock on the same door — the same shape as the bot-clock pair above.
     [[green-must-name-what-ran]] */
  await p.evaluate(async () => {
    /* one real move, so the board is a GAME rather than an empty seat */
    const st = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
    const g = PJCCMatch.replayGame(st.moves || ''), L = PJCCChess.legalMoves(g.S);
    st.moves = ((st.moves || '') + ' ' + PJCCChess.nameFromSq(L[0].from) +
                PJCCChess.nameFromSq(L[0].to)).trim();
    localStorage.setItem('pjcc.park.bot.v1', JSON.stringify(st));
  });
  await p.goto(URL + '?table=' + BOT + '&side=b', { waitUntil: 'networkidle2' });
  await sleep(1000);
  ok('…but a game you are already in the middle of keeps its chair',
     await p.evaluate(() => (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc) === 'w',
     'one move played is a game, and a game outranks a link');

  /* ⛑⛑ AND THE EDGE THAT ATE THE FIX. An UNTOUCHED board — sat down at, never played, walked
     away from — is this bot's, unfinished and replayable, so botStart() resumed it and threw
     the link's chair away. That is the Academy door failing in exactly the case it was built
     for, reporting success. Found by mutation-testing the check above, not by reading.
     [[one-fix-every-instance]] */
  await p.evaluate(() => { localStorage.setItem('pjcc.pt.side.v1', 'w');
                           localStorage.removeItem('pjcc.park.bot.v1'); });
  await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
  await sleep(1000);
  const idle = await p.evaluate(() =>
    JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {});
  ok('a board sat down at and never played is genuinely empty',
     idle.pc === 'w' && !(idle.moves || '').trim(),
     'dealt ' + idle.pc + ', moves "' + (idle.moves || '') + '"');
  await p.goto(URL + '?table=' + BOT + '&side=b', { waitUntil: 'networkidle2' });
  await sleep(1000);
  ok('⛑⛑ …and it does not swallow a link asking for the other chair',
     await p.evaluate(() => (JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}).pc) === 'b',
     'an empty seat is not a game in progress');
  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.removeItem('pjcc.pt.side.v1'); });

  /* ── 13. THE REVIEW LOOKS FROM YOUR CHAIR (2026-10-12) ────────────────────────────
     Nate, after a game against Auston: *"Can we make the board orient always with our pieces
     starting at the bottom? The review had it flipped."* The review had never been told which
     side you played: it drew White below for everybody.
     ⚠ READ OFF THE CANVAS'S PIXELS (bottomSide). The page is never asked which way it faces.
     ⚠ BOTH CHAIRS, so "always turn it round" cannot pass. */
  const OPENING = 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 c6a5';
  const reviewAs = async (color) => {
    // ends with the move in YOUR hands, so nobody is thinking when Resign is pressed
    const game = color === 'b' ? OPENING + ' c4b5' : OPENING;
    await p.evaluate(() => { localStorage.setItem('pjcc.pt.side.v1', 'r');
                             localStorage.removeItem('pjcc.park.bot.v1'); });
    await p.goto(URL + '?table=' + BOT + '&side=' + color, { waitUntil: 'networkidle2' });
    await sleep(1000);
    await p.evaluate((game) => {
      const st = JSON.parse(localStorage.getItem('pjcc.park.bot.v1'));
      st.moves = game; localStorage.setItem('pjcc.park.bot.v1', JSON.stringify(st));
    }, game);
    await p.goto(URL + '?table=' + BOT, { waitUntil: 'networkidle2' });
    await sleep(1000);
    const sat = await saved();
    await clickId('pt-bot-resign');
    await sleep(700);
    await clickId('pt-bot-review');
    await p.waitForSelector('#pgr-board canvas', { timeout: 60000 });
    await sleep(300);
    return sat.pc === color && sat.moves === game;
  };
  const hangs = (bar, fill) => p.evaluate((bar, fill) => {
    const b = document.querySelector(bar).getBoundingClientRect(), f = document.querySelector(fill).getBoundingClientRect();
    return Math.abs(f.top - b.top) < 3 ? 'top' : Math.abs(f.bottom - b.bottom) < 3 ? 'bottom' : 'neither';
  }, bar, fill);

  ok('a finished game with the black pieces is on the board, and its review opens',
     await reviewAs('b'), 'eleven plies of a real opening, resigned with the room\'s own button');
  let facing = await bottomSide(p, '#pgr-board canvas');
  ok('⛑⛑ the review draws YOUR pieces nearest you when you played Black',
     facing.side === 'b', JSON.stringify(facing));
  // Black's knight went to a5: from Black's chair that is the RIGHT edge, five rows down
  const a5 = [await inkAt(p, '#pgr-board canvas', 7, 4), await inkAt(p, '#pgr-board canvas', 0, 4)];
  ok('…turned all the way round, not just top for bottom',
     a5[0].b > 100 && a5[1].b === 0, JSON.stringify(a5));
  ok('…and its bar turns with the board, White\'s share hanging from the top',
     (await hangs('.pgr-bar', '#pgr-evalfill')) === 'top');
  await clickId('pgr-analyse');
  await sleep(400);
  facing = await bottomSide(p, '#pab-board canvas');
  ok('⛑⛑ …and the analysis board opened from that review faces the same way',
     facing.side === 'b', JSON.stringify(facing));
  await shot('21-review-as-black');
  await p.evaluate(() => { document.querySelector('.pab-x').click(); document.querySelector('.pgr-x').click(); });
  await clickId('pt-bot-analyse');
  await sleep(400);
  facing = await bottomSide(p, '#pab-board canvas');
  const whole = await p.evaluate(() => ({
    n: document.querySelectorAll('#pab-moves span[data-at]').length,
    on: (document.querySelector('#pab-moves .sel') || {}).textContent || '' }));
  ok('the finished board\'s own Analysis button faces your way too, on the last move of the whole game',
     facing.side === 'b' && whole.n === 11 && whole.on === 'Bb5+', JSON.stringify(whole));
  await p.evaluate(() => document.querySelector('.pab-x').click());

  ok('…and a finished game with the white pieces opens its review', await reviewAs('w'));
  facing = await bottomSide(p, '#pgr-board canvas');
  ok('played as White, the review keeps White nearest you', facing.side === 'w', JSON.stringify(facing));
  ok('…and its bar stands White\'s share on the bottom', (await hangs('.pgr-bar', '#pgr-evalfill')) === 'bottom');
  await clickId('pgr-analyse');
  await sleep(400);
  facing = await bottomSide(p, '#pab-board canvas');
  ok('…and so does the analysis board behind it', facing.side === 'w', JSON.stringify(facing));
  await p.evaluate(() => { document.querySelector('.pab-x').click(); document.querySelector('.pgr-x').click(); });

  /* ⚠ THE DOORS THIS RUN CANNOT WALK THROUGH: a table against a PERSON needs two signed-in accounts.
     So every door is also read: one that opens the review without naming the chair draws White below. */
  const blind = [];
  let doors = 0;
  ['games/park-tables/index.html', 'assets/games/pjcc_gauntlet.html'].forEach((f) => {
    const parts = fs.readFileSync(path.join(ROOT, f), 'utf8').split('PJCCReview.open(');
    parts.slice(1).forEach((t, i) => {
      doors++;
      const call = t.slice(0, t.indexOf(');'));
      if (/\bflip\s*:/.test(call)) return;
      // handed an object built just above: that literal has to carry the chair
      const before = parts.slice(0, i + 1).join('PJCCReview.open(');
      const lit = before.slice(before.lastIndexOf('var meta = {'));
      if (!/\bmeta\b/.test(call) || !/^var meta = \{[^;]*\bflip\s*:/.test(lit)) blind.push(f + ' door ' + (i + 1));
    });
  });
  ok('every door into the review says which chair you sat in',
     doors > 0 && blind.length === 0, doors + ' doors' + (blind.length ? ' · BLIND: ' + blind.join(', ') : ''));
  await p.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.removeItem('pjcc.pt.side.v1'); });

  /* ── 14. A VISIT THE TOWN STARTED ENDS BACK IN THE TOWN (2026-10-12) ───────────────
     Nate: *"Exiting the review while it loads takes you to the park tables site - we need to take
     that out and any similar scenarios: going to the website. It should feel like a game."*
     The town's "show me that game again" opens a review over the park's LOBBY. Closing it left you
     in the lobby; so did "← The park" at a table the town had sat you at.
     ⚠ "WENT HOME" IS READ OFF THE ADDRESS BAR. There is no town in this harness (no Jekyll), so the
       page it lands on is a 404; that it LEFT for the town's address is the whole of the claim.
     ⚠ THE TAB REMEMBERS IT CAME FROM THE TOWN (sessionStorage), so each case clears that first. */
  const TOWN_PATH = '/games/checker-town/';
  const fresh = async (qs, banked) => {
    await p.goto(URL, { waitUntil: 'networkidle2' });
    await p.evaluate((banked, game) => {
      sessionStorage.removeItem('pjcc.pt.fromtown');
      localStorage.removeItem('pjcc.park.bot.v1');
      localStorage.setItem('pjcc.pt.side.v1', 'w');
      if (banked) localStorage.setItem('pjcc.pt.games.v1', JSON.stringify({ maxwell: { moves: game, result: '1-0', pc: 'w', at: Date.now() } }));
      else localStorage.removeItem('pjcc.pt.games.v1');
    }, banked, OPENING);
    await p.goto(URL + qs, { waitUntil: 'networkidle2' });
  };
  const where = () => new (require('url').URL)(p.url()).pathname;
  const leftForTown = async () => { for (let i = 0; i < 25; i++) { if (where() === TOWN_PATH) return true; await sleep(100); } return false; };

  await fresh('?replay=' + BOT, true);
  await p.waitForSelector('.pgr-ov', { timeout: 15000 });
  await p.evaluate(() => document.querySelector('.pgr-x').click());
  await sleep(700);
  ok('a visitor from the SITE who closes a played-back game stays in the park',
     where() !== TOWN_PATH && await p.evaluate(() => !document.querySelector('.pgr-ov')), where());

  await fresh('?replay=' + BOT + '&from=town', true);
  await p.waitForSelector('.pgr-ov', { timeout: 15000 });
  const loading = await p.evaluate(() => !!document.getElementById('pgr-status'));
  await p.evaluate(() => document.querySelector('.pgr-x').click());        // while it is still analyzing
  ok('⛑⛑ from the TOWN, closing the played-back game goes back to the town, even while it loads',
     await leftForTown(), (loading ? 'closed mid-analysis' : 'closed after it finished') + ' → ' + where());

  await fresh('?replay=' + BOT + '&from=town', false);
  ok('…and so does a game that was never banked, after it has said so', await leftForTown() || await leftForTown(), where());

  await fresh('?replay=' + BOT + '&from=town', true);
  await p.waitForSelector('#pgr-analyse', { timeout: 60000 });
  await clickId('pgr-analyse');
  await sleep(400);
  await p.keyboard.press('Escape');
  await sleep(500);
  const layers = await p.evaluate(() => ({ board: !!document.querySelector('.pab-ov'), review: !!document.querySelector('.pgr-ov') }));
  ok('⚠ one Escape closes ONE layer: the analysis board goes, the review under it stays, and nobody is sent home',
     !layers.board && layers.review && where() !== TOWN_PATH, JSON.stringify(layers) + ' at ' + where());
  await p.keyboard.press('Escape');
  ok('…and the next Escape closes the review, which IS the way home', await leftForTown(), where());

  await fresh('?table=' + BOT, false);
  await sleep(900);
  const plain = await text('#pt-back');
  await fresh('?table=' + BOT + '&from=town', false);
  await sleep(900);
  const errand = await text('#pt-back');
  ok('at a table, the way out reads "The park" from the site and "Back to Checker Town" from the town',
     /The park/.test(plain) && /Back to Checker Town/.test(errand), '"' + plain + '" · "' + errand + '"');
  await clickId('pt-back');
  ok('⛑ …and from the town it goes to the town, not into the park\'s lobby', await leftForTown(), where());
  await p.goto(URL, { waitUntil: 'networkidle2' });
  await p.evaluate(() => { sessionStorage.removeItem('pjcc.pt.fromtown'); localStorage.removeItem('pjcc.park.bot.v1');
                           localStorage.removeItem('pjcc.pt.side.v1'); localStorage.removeItem('pjcc.pt.games.v1'); });

  /* ══ AUSTON'S RATING MOVES WITH EVERY GAME (2026-09-15) ═══════════════════════════
     Its own page, because her day off is a town-date roll and this has to find her in her
     chair on every day of the year. */
  const pa = await b.newPage();
  await pa.setViewport({ width: 1000, height: 1250 });
  pa.on('dialog', (d) => d.accept());
  pa.on('pageerror', e => { if (!BENIGN.test(String(e))) errs.push('auston page: ' + String(e).slice(0, 200)); });
  await pa.evaluateOnNewDocument(() => {
    let real;
    Object.defineProperty(window, 'PJCCAuston', { configurable: true,
      get: () => real, set: (v) => { real = v; if (v) v.awayToday = () => false; } });
  });
  await pa.goto(URL, { waitUntil: 'networkidle2' });
  await pa.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1'); localStorage.removeItem('pjcc.auston.rating.v1');
                            localStorage.setItem('pjcc.pt.side.v1', 'w'); });
  await pa.goto(URL + '?table=auston', { waitUntil: 'networkidle2' });
  await sleep(1000);
  await pa.evaluate(() => document.getElementById('pt-bot-resign').click());
  await sleep(700);
  const herRate = () => pa.evaluate(() => ({
    line: Array.from(document.querySelectorAll('.pt-est--short')).map(e => e.textContent).find(t => /rating:/.test(t)) || '',
    stored: JSON.parse(localStorage.getItem('pjcc.auston.rating.v1')) }));
  if (SHOTS) await pa.screenshot({ path: path.join(SHOTDIR, '20-auston-rating.png') });
  const r1 = await herRate();
  ok('resigning to Auston raises her rating, and the finished board says by how much',
     !!r1.stored && r1.stored.r > 1200 && r1.line === 'Auston’s rating: 1200 → ' + r1.stored.r + ' (+' + (r1.stored.r - 1200) + ')',
     r1.line);
  await pa.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(500);
  const r2 = await herRate();
  ok('…counted once: going back to the park does not rate the same game again',
     !!r2.stored && r2.stored.n === 1 && r2.stored.r === r1.stored.r, JSON.stringify(r2.stored));
  const card = await pa.evaluate(() => { const c = document.querySelector('[data-bot="auston"]'); return c ? c.textContent : ''; });
  ok('her card carries the rating she now has', card.indexOf('rated ' + r1.stored.r) > -1, card.replace(/\s+/g, ' ').trim());
  await pa.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1'); localStorage.removeItem('pjcc.auston.rating.v1');
                            localStorage.removeItem('pjcc.pt.side.v1'); });
  await pa.close();

  /* ── 15. THE CHALLENGES WAITING ON HIM (his 12-09: "help make the challenge-me section more usable" · "Number 6") ──
     A signed-in lobby needs an account, so this page is handed a fake one and a fake table list before its scripts
     run; everything drawn is the page's own. Whose account it is comes from localStorage, like the coin above. */
  const pc = await b.newPage();
  await pc.setViewport({ width: 1000, height: 1250 });
  pc.on('pageerror', e => { if (!BENIGN.test(String(e))) errs.push('challenge page: ' + String(e).slice(0, 200)); });
  await pc.evaluateOnNewDocument(() => {
    const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
    const OPEN = [   // oldest first, the way openTables() sorts them
      { id: 't-zed', white: 'zed', white_name: 'Zed', rating_w: 900, status: 'open', vs_creator: false, rated: false, control_secs: 86400, created_at: ago(300) },
      { id: 't-fan', white: 'fan', white_name: 'Fan', rating_w: 1200, status: 'open', vs_creator: true, rated: true, control_secs: 86400, created_at: ago(180) },
      { id: 't-new', white: 'newbie', white_name: 'Newbie', rating_w: null, status: 'open', vs_creator: true, rated: true, control_secs: 86400, created_at: ago(20) },
    ];
    const DONE = [   // every finished game on the server: McPuppy (nate) is 2–1–1 against Fan
      { white: 'nate', black: 'fan', result: '1-0', win_reason: 'checkmate' },
      { white: 'fan', black: 'nate', result: '0-1', win_reason: 'resignation' },
      { white: 'fan', black: 'nate', result: '1-0', win_reason: 'timeout' },
      { white: 'nate', black: 'fan', result: '1/2-1/2', win_reason: 'stalemate' },
      { white: 'fan', black: 'nate', result: '1/2-1/2', win_reason: 'withdrawn' },   // never played
      { white: 'nate', black: 'fan', result: '1/2-1/2', win_reason: 'voided' },      // a damaged record
      { white: 'fan', black: 'newbie', result: '1-0', win_reason: 'checkmate' },     // not his game
    ];
    const who = () => localStorage.getItem('__who') || 'nate';
    const hook = (name, patch) => { let real; Object.defineProperty(window, name, { configurable: true,
      get: () => real, set: (v) => { real = v; if (v) patch(v); } }); };
    hook('PJCC', (P) => {
      P.currentUser = () => ({ id: who() });
      P.getProfile = () => ({ codename: who() === 'nate' ? 'McPuppy' : 'Fan' });
      P.db = () => null;   // nothing here may reach the real server under a fake account
    });
    hook('PJCCMatch', (M) => {
      M.ready = () => true;
      M.creatorId = () => Promise.resolve('nate');
      M.openTables = () => Promise.resolve({ rows: OPEN.slice() });
      M.myTables = () => Promise.resolve({ rows: [] });
      M.myFinished = () => Promise.resolve({ rows: JSON.parse(localStorage.getItem('__done') || '[]') });
      M.myRating = () => Promise.resolve(null);
      M.headToHead = (me, ids) => { const set = [me].concat(ids);   // the server's .in() filters
        return Promise.resolve(DONE.filter((g) => set.includes(g.white) && set.includes(g.black))); };
      // a challenge in play, as get() returns it: with the v3 column, with it said yes, and from before it
      const game = (id, extra) => Object.assign({ id, white: 'fan', white_name: 'Fan', black: 'nate', black_name: 'McPuppy',
        vs_creator: true, status: 'active', rated: true, control_secs: null, rating_w: 1200, rating_b: 1500, moves: 'e2e4',
        fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', created_at: ago(60), updated_at: ago(30), last_move_at: ago(30) }, extra);
      const GAMES = { 'g-no': game('g-no', { recap_ok: false }), 'g-yes': game('g-yes', { recap_ok: true }), 'g-old': game('g-old', {}) };
      M.get = (id) => Promise.resolve(GAMES[id] ? Object.assign({}, GAMES[id]) : null);
      M.setRecap = (id, ok) => { (window.__recap = window.__recap || []).push(id + ' ' + ok); return Promise.resolve(); };
    });
  });
  const lobbyAs = async (who) => {
    await pc.goto(URL, { waitUntil: 'networkidle2' });
    await pc.evaluate((w) => localStorage.setItem('__who', w), who);
    await pc.goto(URL, { waitUntil: 'networkidle2' });
    await sleep(600);
    return pc.evaluate(() => ({
      heads: Array.from(document.querySelectorAll('#pt-app .pt-h')).map((h) => h.textContent.trim()),
      rows: Array.from(document.querySelectorAll('#pt-app [data-claim]')).map((r) => {
        const vs = r.querySelector('.pt-row-vs'), ch = vs.querySelector('.pt-row-chips');
        return { id: r.getAttribute('data-claim'), name: vs.textContent.slice(0, vs.textContent.length - ch.textContent.length).trim(),
                 chips: ch.textContent.trim() };
      }) }));
  };
  const before = (heads, a, z) => heads.indexOf(a) > -1 && heads.indexOf(a) < heads.indexOf(z);
  const his = await lobbyAs('nate');
  ok('his lobby: the tables waiting on him come before the bench, challenges first',
     before(his.heads, 'Waiting for the Creator', 'Play a Bot') && his.rows.map((r) => r.id).join() === 't-fan,t-new,t-zed',
     his.heads.join(' › ') + ' · ' + his.rows.map((r) => r.id).join());
  const row = (id) => his.rows.find((r) => r.id === id) || {};
  ok('…each challenge says how long it has waited; an ordinary open table does not',
     row('t-fan').name === '♛ Fan (1200) has waited 3 hours' && row('t-new').name === '♛ Newbie has waited 20 minutes' &&
     row('t-zed').name === 'Zed (900) is waiting', [row('t-fan').name, row('t-new').name, row('t-zed').name].join(' | '));
  ok('…and (#6) where he stands against each challenger: every game counted, a withdrawn or voided table not, a first game silent',
     / · you 2–1–1$/.test(row('t-fan').chips) && !/you/.test(row('t-new').chips), row('t-fan').chips + ' | ' + row('t-new').chips);
  const fan = await lobbyAs('fan');
  const kept = await pc.evaluate(() => localStorage.getItem('pjcc.pt.vscreator.v1'));
  ok('⭐ (#6 out loud) the lobby hands Auston the challenger\'s record against him, for her table',
     kept === JSON.stringify({ me: 'fan', w: 1, l: 2, d: 1 }), kept);
  ok('a challenger\'s lobby keeps its order, and shows neither their own table nor anyone else\'s challenge',
     !fan.heads.includes('Waiting for the Creator') && before(fan.heads, 'Your Tables', 'Open tables') &&
     before(fan.heads, 'Play a Bot', 'Open tables') && fan.rows.map((r) => r.id + ' ' + r.name).join() === 't-zed Zed (900) is waiting',
     fan.heads.join(' › ') + ' · ' + fan.rows.map((r) => r.id + ' ' + r.name).join());
  await pc.evaluate(() => document.getElementById('pt-new-creator').click());
  await sleep(400);
  const note = await pc.evaluate(() => { const n = document.querySelector('.pt-sheet .pt-adapt-note'); return n ? n.textContent : ''; });
  ok('the challenge sheet says what happens next, and the challenger\'s record against him',
     note === 'He plays back when he can. When he sits down, Play Chess in the menu says it’s your move. You’re 1–2–1 against him.', note);
  const doneRow = (id, d, capped) => ({ id, white: 'nate', black: 'fan', white_name: 'McPuppy', black_name: 'Fan', status: 'done',
    result: '1-0', win_reason: 'resignation', moves: 'e2e4 e7e5', rated: true, delta_w: d, delta_b: -d, pair_capped: capped });
  await pc.evaluate((rows) => localStorage.setItem('__done', JSON.stringify(rows)), [doneRow('f-cap', 0, true), doneRow('f-won', 16, false)]);
  await lobbyAs('nate');
  const doneSaid = await pc.evaluate(() => Array.from(document.querySelectorAll('#pt-app .pt-row-done .pt-row-state')).map((e) => e.textContent.trim()));
  await pc.evaluate(() => localStorage.removeItem('__done'));
  ok('⛑ a rated game the server rated nothing (a pair\'s fourth in a day) says so, instead of a +0',
     doneSaid.length === 2 && doneSaid.some((t) => / · not rated \(3 rated games a day per opponent\)$/.test(t))
       && doneSaid.some((t) => / \+16$/.test(t)) && !doneSaid.some((t) => /\+0\b/.test(t)), doneSaid.join(' | '));
  const tableAs = async (who, id) => {
    await pc.evaluate((w) => localStorage.setItem('__who', w), who);
    await pc.goto(URL + '?table=' + id, { waitUntil: 'networkidle2' });
    await sleep(600);
    return pc.evaluate(() => { const bx = document.getElementById('pt-recap'), said = document.querySelector('.pt-recap-ok');
      return { box: !!bx, checked: !!(bx && bx.checked), said: said ? said.textContent : '', h: bx ? bx.closest('label').getBoundingClientRect().height : 0 }; });
  };
  const asked = await tableAs('fan', 'g-no');
  if (SHOTS) await pc.screenshot({ path: path.join(SHOTDIR, 'recap_box.png') });
  await pc.evaluate(() => document.getElementById('pt-recap').click());
  await sleep(300);
  const ticked = await pc.evaluate(() => ({ calls: (window.__recap || []).join(), checked: !!(document.getElementById('pt-recap') || {}).checked }));
  ok('⭐ (#4) the challenger can say yes to a video of their game against him, and the box keeps it',
     asked.box && !asked.checked && asked.h >= 44 && ticked.calls === 'g-no true' && ticked.checked, JSON.stringify([asked, ticked]));
  const before3 = await tableAs('fan', 'g-old');
  ok('…and before the v3 SQL (no recap_ok on the row) it is never offered', !before3.box && !before3.said, JSON.stringify(before3));
  const hisSide = await tableAs('nate', 'g-yes');
  if (SHOTS) await pc.screenshot({ path: path.join(SHOTDIR, 'recap_his.png') });
  const hisNo = await tableAs('nate', 'g-no');
  ok('…he sees who said yes, and has no box of his own',
     !hisSide.box && hisSide.said === '✓ They said yes to a video of this game.' && !hisNo.box && !hisNo.said, JSON.stringify([hisSide, hisNo]));
  await pc.evaluate(() => localStorage.removeItem('__who'));
  await pc.close();

  /* ── 16. FROM 1000 A BOT RESIGNS A LOST GAME AND OFFERS A DRAW IN A DEAD ONE (his 12-10, "do all five") ──
     ⚠ THE DIE IS FORCED INSIDE verdictForElo, NOT THROUGH Math.random: a forced Math.random also moves the bot's own
     noise, so the board under test stops being the board seeded. `__roll` unset = the page's real die. */
  const pv = await b.newPage();
  await pv.setViewport({ width: 1000, height: 1250 });
  pv.on('dialog', (d) => d.accept());
  pv.on('pageerror', e => { if (!BENIGN.test(String(e))) errs.push('verdict page: ' + String(e).slice(0, 200)); });
  await pv.evaluateOnNewDocument(() => {
    const trap = (name, patch) => { let real; Object.defineProperty(window, name, { configurable: true,
      get: () => real, set: (v) => { real = v; if (v) patch(v); } }); };
    trap('PJCCAuston', (A) => { A.awayToday = () => false; });
    trap('PJCCGauntletEngine', (E) => { const f = E.verdictForElo; E.verdictForElo = function (elo, o) {
      const r = localStorage.getItem('__roll');
      (window.__asked = window.__asked || []).push(elo);
      return f.call(this, elo, r === null ? o : Object.assign({}, o, { roll: +r, roll2: +r }));
    };
    /* ⚠ HIS BLIND SPOT IS PINNED OFF WHERE `__sighted` IS SET: about one think in five it read the dead ending as +54,
       outside the ±40 a draw needs, so the draw check failed at random (12-14). Counted, so a trap that stops reaching
       the page fails the check instead of quietly bringing the coin back. ⚠ ON THE PERSONA THE ENGINE IS HANDED (01-01):
       the search thinks in a worker, where a trap on the page's PJCCChessAI never reaches */
    const mv = E.move; E.move = function (S, o) {
      if (localStorage.getItem('__sighted') === null || !o || !o.persona) return mv.call(this, S, o);
      window.__sighted = (window.__sighted || 0) + 1;
      return mv.call(this, S, Object.assign({}, o, { persona: Object.assign({}, o.persona, { blind: 0 }) }));
    }; });
    const W = window.Worker; window.__workers = [];
    if (W) { window.Worker = function (u, o) { window.__workers.push(String(u)); return new W(u, o); }; window.Worker.prototype = W.prototype; }
  });
  const LOST = 'e2e4 e7e5 g1f3 d8h4 f3h4';   // the bot is Black, to move, a queen down
  // 61 legal plies into N+2P against B+2P, level: +7 for Black by the engine's own read (12-10)
  const DEAD = 'g2g3 a7a5 f1g2 f7f6 g2b7 c8b7 b1a3 b7h1 g1f3 h7h5 g3g4 h5g4 f3h4 h8h4 e1f1 h4h5 b2b3 c7c6 c2c3 ' +
    'h5h2 d2d3 h2f2 f1f2 d8c7 d1h1 g8h6 c1h6 g7h6 h1h6 f8h6 a1g1 c7b7 g1g4 a8a6 f2g3 b7b3 a2b3 e7e5 a3c2 f6f5 g3g2 ' +
    'f5g4 b3b4 a5b4 c3b4 d7d6 g2g3 e8d7 g3g4 a6a2 d3d4 e5d4 c2d4 a2c2 d4c2 h6f4 g4f4 d7c8 f4f5 c8d7 c2e3';
  const plies = (s) => (s || '').trim() ? s.trim().split(/\s+/).length : 0;
  const board = () => pv.evaluate(() => ({ state: (document.querySelector('.pt-state') || {}).textContent || '',
    save: JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {}, asked: (window.__asked || []).slice(), sighted: window.__sighted || 0,
    draw: (document.getElementById('pt-bot-draw') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height,
    on: (document.getElementById('pt-bot-play-on') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height }));
  const sitAt = async (bot, extra, roll, botToMove, sighted) => {
    await pv.goto(URL, { waitUntil: 'networkidle2' });
    await pv.evaluate((s, r, sg) => { localStorage.setItem('pjcc.park.bot.v1', s); localStorage.setItem('pjcc.pt.side.v1', 'w');
      if (r === null) localStorage.removeItem('__roll'); else localStorage.setItem('__roll', r);
      if (sg) localStorage.setItem('__sighted', '1'); else localStorage.removeItem('__sighted'); },
      JSON.stringify(Object.assign({ bot, done: 0, pc: 'w', tc: '', logged: 1 }, extra)), roll, !!sighted);
    await pv.goto(URL + '?table=' + bot, { waitUntil: 'networkidle2' });
    if (botToMove) await pv.waitForFunction((n) => { const s = JSON.parse(localStorage.getItem('pjcc.park.bot.v1')) || {};
      return s.done || (s.moves || '').trim().split(/\s+/).length > n; }, { timeout: 15000, polling: 150 }, plies(extra.moves)).catch(() => {});
    await sleep(botToMove ? 400 : 700);
    return board();
  };

  const gone = await sitAt('auston', { moves: LOST, lvl: 1200 }, '0', true);
  if (SHOTS) await pv.screenshot({ path: path.join(SHOTDIR, '21-bot-resigns.png') });
  ok('⭐ a bot from 1000 resigns a lost game, and the board says it was HER resignation',
     gone.state === 'Finished: 1-0 · Auston resigned — you win.' && gone.save.reason === 'resignation' &&
     gone.save.moves === LOST && gone.asked[0] === 1200,
     '"' + gone.state + '" · ' + JSON.stringify({ moves: gone.save.moves, asked: gone.asked }));
  const playedOn = await sitAt('auston', { moves: LOST, lvl: 1200 }, '0.999', true);
  ok('…on the die alone: the same lost board with a high roll is played on',
     !playedOn.save.done && plies(playedOn.save.moves) === 6 && playedOn.asked[0] === 1200, JSON.stringify({ moves: playedOn.save.moves, done: playedOn.save.done }));
  // ⚠ IN CHECK, so its opening system steps aside and its own search answers: a book move carries no score, and
  //    without one the verdict is never asked and this passes on nothing
  const LOST_CHECK = 'e2e4 e7e5 g1f3 d8h4 f3h4 b8c6 f1c4 g8f6 c4f7';
  const low = await sitAt(BOT, { moves: LOST_CHECK }, '0', true);
  ok('…and under 1000 a bot plays a lost game out, however sure the die (his pick)',
     !low.save.done && plies(low.save.moves) === 10 && low.asked[0] === 400,
     JSON.stringify({ moves: low.save.moves, done: low.save.done, asked: low.asked }));

  const offered = await sitAt('argus', { moves: DEAD, cps: [0, 0, 0, 0, 0] }, '0', true, true);
  if (SHOTS) await pv.screenshot({ path: path.join(SHOTDIR, '22-bot-offers-draw.png') });
  /* ⚠ 44 IS A THUMB'S FLOOR, so it is measured at a phone's width: the site's buttons are 40 on a desk and 44 under
     620px (_pjcc-10-a11y.scss), and he plays on an iPhone */
  await pv.setViewport({ width: 390, height: 844 }); await sleep(250);
  const thumb = await pv.evaluate(() => ['pt-bot-draw', 'pt-bot-play-on'].map((id) => {
    const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().height) : 0; }));
  await pv.setViewport({ width: 1000, height: 1250 });
  ok('⭐ in a dead ending a bot from 1000 offers a draw by itself, with both answers 44px tall on a phone',
     offered.state === 'Dominic offers a draw. Your move.' && offered.save.offer === 62 && offered.draw > 0 && thumb[0] >= 44 && thumb[1] >= 44 &&
       offered.sighted > 0,
     '"' + offered.state + '" · offer ' + offered.save.offer + ' · ' + thumb.join('/') + 'px at 390 wide (' + offered.draw + '/' + offered.on + ' on a desk)' +
       (offered.sighted ? '' : ' · HIS BLIND SPOT WAS NOT PINNED'));
  const ASKED = { moves: 'e2e4 e7e5', offer: 2, offers: { n: 1, at: 2 } };
  await sitAt('argus', ASKED, null, false);
  await pv.evaluate(() => document.getElementById('pt-bot-play-on').click());
  await sleep(300);
  const refused = await board();
  ok('…"Play on" turns it down: the buttons go, and so does the offer from the save',
     refused.state === 'Your move.' && !refused.draw && !refused.save.offer && !refused.save.done, '"' + refused.state + '" · ' + JSON.stringify(refused.save.offer));
  await sitAt('argus', ASKED, null, false);
  await pv.evaluate(() => document.getElementById('pt-bot-draw').click());
  await sleep(400);
  const agreed = await board();
  ok('…"Accept the draw" ends it as a draw agreed',
     agreed.state === 'Finished: 1/2-1/2 · draw agreed' && agreed.save.result === '1/2-1/2' && agreed.save.reason === 'agreement',
     '"' + agreed.state + '" · ' + agreed.save.result + ' ' + agreed.save.reason);
  await sitAt('argus', ASKED, null, false);
  await pv.evaluate(() => document.querySelector('[data-bsq="62"]').click());
  await sleep(150);
  await pv.evaluate(() => document.querySelector('[data-bsq="45"]').click());
  await sleep(300);
  const moved = await board();
  ok('…and a move declines it, as over a real board',
     /^e2e4 e7e5 g1f3/.test(moved.save.moves) && !moved.save.offer && !moved.save.done, JSON.stringify({ moves: moved.save.moves, offer: moved.save.offer }));
  // ⭐ THE NEGAMAX ANSWERS OFF THE MAIN THREAD (his 01-01, "look at the lag"), ITS SCORE WITH IT: the dial, the clock and
  //    the verdicts above read `evalCp`, which the referee's move alone had lost
  const apart = await pv.evaluate(async () => {
    const E = window.PJCCGauntletEngine, A = window.PJCCChessAI, f = A.bestMove;
    let here = 0;
    A.bestMove = function () { here++; return f.apply(this, arguments); };
    try {
      const mv = await E.move(PJCCMatch.replayGame('e2e4 e7e5 g1f3').S, { persona: E.personaForElo(800), negamax: true, movetime: 300 });
      return { evalCp: mv && mv.evalCp, to: mv && mv.to, here: here, workers: window.__workers.filter((u) => /pjcc-chess-ai-worker/.test(u)).length };
    } finally { A.bestMove = f; }
  });
  ok('⭐ the negamax answers off the main thread, one worker for the table, and its score comes with its move',
     typeof apart.evalCp === 'number' && apart.here === 0 && apart.workers === 1, JSON.stringify(apart));
  /* ── 17. WHAT EACH SIDE TOOK (his 12-17: "it should be noted how much material someone is up, and what pieces are
     captured") ── by each name, smallest first, before the chip. ⚠ READ OFF HIS SPRITE AS PAINTED: a row of letters would
     pass a count. */
  const TRADES = 'e2e4 d7d5 e4d5 g8f6 b1c3 f6d5 c3d5 d8d5';   // a pawn and a knight each way: level, no chip
  const QUEEN = 'e2e4 e7e5 d1h5 b8c6 h5f7 e8f7';               // Qxf7+ Kxf7: a pawn for the queen, Black +8
  // ⚠ LEVEL WITH THE NAME, within 5px: it hung a whole line below it
  const plates = () => pv.evaluate(() => [...document.querySelectorAll('.pt-plate')].map((pl) => {
    const cms = [...pl.querySelectorAll('.pt-taken .cm')], first = cms[0], row = pl.querySelector('.pt-taken');
    const cs = first && getComputedStyle(first), r = first && first.getBoundingClientRect();
    return { took: cms.map((e) => e.dataset.pc + (e.classList.contains('pt-tk-next') ? '+' : '')).join(','),
      chip: (pl.querySelector('.pt-mat') || {}).textContent || '', said: row ? row.getAttribute('aria-label') : '',
      art: !first ? '' : /small\.webp/.test(cs.backgroundImage) && cs.fontSize === '0px' ? Math.round(r.width) + 'x' + Math.round(r.height) : 'unpainted',
      inside: !row || row.getBoundingClientRect().right <= document.documentElement.clientWidth,
      level: !row || Math.abs((row.getBoundingClientRect().top + row.getBoundingClientRect().bottom) / 2
        - (pl.querySelector('b').getBoundingClientRect().top + pl.querySelector('b').getBoundingClientRect().bottom) / 2) <= 5 };
  }));
  await sitAt('argus', { moves: TRADES }, null, false);
  await sleep(300);
  let took = await plates();
  if (SHOTS) await pv.screenshot({ path: path.join(SHOTDIR, '30-taken-trades.png') });
  ok('⭐ each plate shows what that side took, smallest first, in his pieces: a pawn and a knight each way, level, so no chip',
     took.length === 2 && took[0].took === 'P,N+' && took[1].took === 'p,n+' && !took[0].chip && !took[1].chip
       && took[1].said === 'Captured: pawn, knight' && took[0].art === '24x24' && took[1].art === '24x24' && took.every((t) => t.level),
     JSON.stringify(took));
  await sitAt('argus', { moves: QUEEN }, null, false);
  await sleep(300);
  await pv.setViewport({ width: 390, height: 844 }); await sleep(250);
  took = await plates();
  if (SHOTS) await pv.screenshot({ path: path.join(SHOTDIR, '31-taken-queen-phone.png') });
  await pv.setViewport({ width: 1000, height: 1250 });
  ok('…and the side ahead wears the chip after its row, on a phone too: Kxf7 took the queen, +8',
     took[0].took === 'Q' && took[0].chip === '+8' && took[1].took === 'p' && !took[1].chip && took.every((t) => t.inside),
     JSON.stringify(took));
  await pv.evaluate(() => { localStorage.removeItem('pjcc.park.bot.v1'); localStorage.removeItem('pjcc.pt.side.v1'); localStorage.removeItem('__roll'); });
  await pv.close();

  ok('no runtime errors anywhere in the run', errs.length === 0, errs.slice(0, 3).join(' | '));

  console.log('\nRESULT: ' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' passed, ' + fail + ' failed');
  if (SHOTS) console.log('screenshots → tests/__shots/');
  await b.close();
  server.close();
  try { fs.unlinkSync(TMP); fs.unlinkSync(TMPCSS); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); try { fs.unlinkSync(TMP); fs.unlinkSync(TMPCSS); } catch (x) {} process.exit(2); });
