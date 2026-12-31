/* ═══════════════════════════════════════════════════════════════════════════════════
 * THE GAMBIT ALTAR — the economy, checked against the SHIPPED source
 * -----------------------------------------------------------------------------------
 * This is a money system with no server-side referee: the wheel, the karma ledger and
 * the payout caps all live in the browser, so the only thing standing between a tuning
 * pass and an accidental credit printer is a test that runs the real arithmetic.
 *
 * IT RUNS THE ACTUAL FILE. `the-gambit/index.html`'s inline script is loaded into a
 * sandbox with just enough DOM to boot, and a hook is appended to hand its internals
 * back — the same instrument-a-copy trick as tests/harness.js. Nothing here re-implements
 * the maths; if the shipped numbers change, these numbers change.
 *
 * ⚠ THE BASELINE NUMBERS BELOW ARE THE POINT. `err miser` is the standing rule for this
 * economy: loosening later is a gift, tightening later is a takeaway. So the assertions
 * are one-sided — expected return may go DOWN without touching this file, and may never
 * go up past the ceilings written here without someone deciding to.
 *
 *   node tests/gambit.check.js
 * ═══════════════════════════════════════════════════════════════════════════════════ */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
/* ⚠ NORMALIZE LINE ENDINGS. These files are checked out CRLF on Windows, so every
   multi-line anchor below would miss against the raw text — and miss SILENTLY, as a
   "the script changed shape" abort that sends you looking at the wrong file. */
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const GAMBIT = read('the-gambit/index.html');
const PROFILE = read('assets/js/pjcc-profile.js');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name + (detail ? '   ' + detail : '')); }
  else { fail++; console.log('  ✗ ' + name + (detail ? '   ' + detail : '')); }
}
function must(cond, msg) { if (!cond) { console.error('\nABORT: ' + msg); process.exit(2); } }

/* ── 1. load the altar's real script with a hook appended ─────────────────────────── */
const OPEN = '<script>\n(function () {';
const CLOSE = '  boot();\n})();';
must(GAMBIT.indexOf(OPEN) !== -1, 'the altar script no longer opens the way this test expects');
must(GAMBIT.indexOf(CLOSE) !== -1, 'the altar script no longer ends with boot(); — the hook has nowhere to go');

const body = GAMBIT.slice(GAMBIT.indexOf(OPEN) + '<script>\n'.length, GAMBIT.indexOf(CLOSE) + CLOSE.length)
  .replace(CLOSE, `  __out.push({
    TIERS: TIERS, squeeze: squeeze, multAt: multAt, weights: weights, odds: odds,
    oddsWord: oddsWord, courage: function (cred, offer, coll, best) {
      credits = cred; offerCredits = offer; selColl = coll; bestVal = best || 0; return courage();
    },
    offerValue: function (cred, offer, coll) { credits = cred; offerCredits = offer; selColl = coll; return offerValue(); },
    loadKarma: loadKarma, remember: remember, forget: forget, karmaScore: karmaScore,
    karmaWord: karmaWord, fadeWord: fadeWord, weightedPick: weightedPick,
    reachedCity: reachedCity, HALF_LIFE: HALF_LIFE, FADED: FADED, LEDGER_MAX: LEDGER_MAX
  });
})();`);

/* A DOM thin enough to be obviously fake and thick enough to boot. Everything the altar
   touches during module setup is an element read or a localStorage read; it never paints
   until applyAuth(), and PJCC.enabled:false sends it straight to the gate. */
function sandbox(store) {
  const el = () => new Proxy({ style: {}, classList: { add(){}, remove(){}, toggle(){} }, dataset: {} }, {
    get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^(onclick|innerHTML|textContent|hidden|value|max|disabled)$/.test(k) ? t[k] : (() => {}))),
    set: (t, k, v) => { t[k] = v; return true; }
  });
  const localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  };
  return {
    document: { getElementById: el, createElement: el, querySelectorAll: () => [], addEventListener(){} },
    localStorage,
    window: { PJCC: { enabled: false }, matchMedia: () => ({ matches: false }), localStorage },
    PJCC: { enabled: false },
    performance: { now: () => Date.now() }
  };
}
function boot(store) {
  const out = [];
  const s = sandbox(store || {});
  new Function('document', 'localStorage', 'window', 'PJCC', 'performance', '__out', body)
    (s.document, s.localStorage, s.window, s.PJCC, s.performance, out);
  must(out.length === 1, 'the hook did not run — the altar script changed shape');
  return out[0];
}

console.log('\n── THE GAMBIT ALTAR ──────────────────────────────────────\n');
const G = boot();

/* ── 2. the six bands, straight out of pjcc-profile.js ────────────────────────────── */
const bandsSrc = /var BANDS = (\[[\s\S]*?\n  \]);/.exec(PROFILE);
must(bandsSrc, 'BANDS not found in pjcc-profile.js');
const BANDS = eval(bandsSrc[1]);
function rarity(v, vault) {
  let i = 0;
  for (let k = 0; k < BANDS.length; k++) if ((v || 0) >= BANDS[k].min) i = k;
  if (vault) i = Math.min(BANDS.length - 1, i + 1);
  return Object.assign({ tier: i + 1 }, BANDS[i]);
}
check('six rarity bands exist', BANDS.length === 6, BANDS.map(b => b.label).join(' · '));
check('band floors ascend', BANDS.every((b, i) => i === 0 || b.min > BANDS[i - 1].min),
  BANDS.map(b => b.min).join(' '));
check('band stakes ascend', BANDS.every((b, i) => i === 0 || b.stake > BANDS[i - 1].stake),
  BANDS.map(b => b.stake).join(' '));
/* ⚠ THE PRICES ARE READ OUT OF THE SHOP, NEVER TYPED HERE. This block used to say
   `rarity(400).key === 'legendary'` with 400 written in by hand, and the 2026-08-04
   re-tier (the Crown went to 1,400 and every band floor moved with it) turned that into a
   test asserting a fact about a price nothing sells any more — it would have gone red for
   the right reason and pointed at the wrong thing. Derive the ends of the shelf and the
   check survives every future re-tier, which is the only kind of check worth having over
   numbers somebody is expected to tune. */
const shopSrc = /var AVATAR_SHOP = (\[[\s\S]*?\n  \]);/.exec(PROFILE);
must(shopSrc, 'AVATAR_SHOP not found in pjcc-profile.js');
const SHOP = eval(shopSrc[1]);
const cheapest = Math.min(...SHOP.map(s => s.price));
const dearest = Math.max(...SHOP.map(s => s.price));
check('the cheapest face is Common', rarity(cheapest).key === 'common', cheapest + 'cr');
check('the dearest face is LEGENDARY — the top band (swapped 2026-08-03)',
  rarity(dearest).key === 'legendary', dearest + 'cr');
check('and Ultra-Rare is the band directly below it',
  BANDS[BANDS.length - 2].key === 'ultra', BANDS[BANDS.length - 2].label);
check('every band floor is reachable by something on the shelf',
  BANDS.every(b => SHOP.some(s => rarity(s.price).key === b.key) || b.key === 'common'),
  BANDS.map(b => b.key + ':' + SHOP.filter(s => rarity(s.price).key === b.key).length).join(' '));
check('a Vault piece gets a free band', rarity(200, true).tier === rarity(200).tier + 1,
  `200cr: ${rarity(200).label} → ${rarity(200, true).label}`);

/* ── 3. a collectable stakes its BAND, not its price ──────────────────────────────── */
const crown = { value: dearest, band: rarity(dearest) };
const pawnish = { value: cheapest, band: rarity(cheapest) };
check('the dearest face stakes 90, not its price', G.offerValue(0, 0, crown) === 90,
  dearest + 'cr → stake ' + G.offerValue(0, 0, crown));
check('a Common stakes 10', G.offerValue(0, 0, pawnish) === 10);
check('an offering is credits + stake', G.offerValue(100, 40, crown) === 130);

/* ── 4. courage comes from the band, not the sticker price ────────────────────────── */
const cCommon = G.courage(100, 0, pawnish, 0), cTop = G.courage(100, 0, crown, 0);
check('a Legendary is braver than a Common', cTop > cCommon, cCommon.toFixed(2) + ' → ' + cTop.toFixed(2));
check('laying down a Legendary is maximum courage', cTop >= 0.99, cTop.toFixed(2));
check('giving away YOUR best still counts as bold', G.courage(100, 0, pawnish, 25) >= 0.95,
  G.courage(100, 0, pawnish, 25).toFixed(2));

/* ── 5. THE CAP NATE NAMED: all-in tops out at 1.4x ───────────────────────────────── */
const top = c => G.multAt(G.TIERS[G.TIERS.length - 1], c);
check('all-in caps at 1.4x', Math.abs(top(1) - 1.4) < 0.005, top(1).toFixed(3) + 'x');
check('a token offering still pays 2.2x at the top', Math.abs(top(0) - 2.2) < 0.005, top(0).toFixed(2) + 'x');
check('the ceiling FALLS as the stake rises (progressive)',
  [0, 0.25, 0.5, 0.75, 1].every((c, i, a) => i === 0 || top(c) < top(a[i - 1])),
  [0, 0.5, 1].map(c => top(c).toFixed(2) + 'x').join(' → '));

/* ── 6. the wheel: harder everywhere, and never a printer ─────────────────────────── */
function shape(c, karma) {
  const w = G.weights(c, karma), sum = w.reduce((a, b) => a + b, 0);
  let ev = 0, up = 0;
  G.TIERS.forEach((t, i) => { const m = G.multAt(t, c); ev += m * w[i] / sum; if (m > 1) up += w[i] / sum; });
  return { ev, up: up * 100, sum };
}
check('the weights are a probability distribution',
  [0, 0.5, 1].every(c => Math.abs(shape(c, 0).sum - 1) < 1e-9));
check('coming out ahead is likelier the braver you are',
  shape(1, 0).up > shape(0.5, 0).up && shape(0.5, 0).up > shape(0, 0).up,
  [0, 0.5, 1].map(c => shape(c, 0).up.toFixed(0) + '%').join(' → '));
/* THE HOUSE EDGE. If any of these three ever pass 1.0x the altar becomes the best-paying
   game on the site and every other loop on it stops mattering.
   ⚠ RATCHETED 2026-08-03 to the numbers the tightening pass actually landed (Nate: "Make
   the gambit a little more difficult to win"). These are one-sided on purpose — see the
   header. Lowering them again is free; raising one is a decision somebody has to make in
   this file, in the open, which is the whole point of writing the ceiling down. */
/* ⚠ RATCHETED AGAIN 2026-08-04 (Nate: "Lower the rewards on the Gambit across the board").
   One-sided, as ever: these may fall, never rise. */
check('a token offering loses money on average', shape(0, 0).ev < 0.37, shape(0, 0).ev.toFixed(2) + 'x');
check('all-in loses money on average', shape(1, 0).ev < 0.44, shape(1, 0).ev.toFixed(2) + 'x');
check('even MAXIMUM karma never breaks even', shape(1, 100).ev < 0.56, shape(1, 100).ev.toFixed(2) + 'x');
/* Regression against ALL THREE wheels this replaced. 2026-07-27 paid 0.66x → 0.89x and
   topped out at 2.2x from any courage; 2026-07-29 paid 0.51x → 0.63x with a 30% chance of
   coming out ahead all-in; 2026-08-03 paid 0.46x → 0.57x @ 26%. Each tightening keeps its
   predecessor's numbers here so the direction of travel is checkable, not just asserted in
   a comment. */
check('strictly harder than the wheel it replaced',
  shape(0, 0).ev < 0.46 && shape(1, 0).ev < 0.57 && shape(1, 0).up < 26 && top(1) <= 1.4,
  `${shape(0, 0).ev.toFixed(2)}x/${shape(1, 0).ev.toFixed(2)}x @ ${shape(1, 0).up.toFixed(0)}% vs 0.46x/0.57x @ 26%`);
/* ⭐ THE ONE NATE ACTUALLY COMPLAINED ABOUT. Not "how much do I win" but "how OFTEN does
   this room hand something back" — the old wheel broke even or better on 41% of all-in
   offerings, which is why an altar with a 0.57x expected return still felt like a win
   machine. A room whose premise is "you may get nothing" has to mean it. */
const breakEvenOrBetter = c => {
  const w = G.weights(c, 0), sum = w.reduce((a, b) => a + b, 0);
  return G.TIERS.reduce((n, t, i) => n + (G.multAt(t, c) >= 1 ? w[i] / sum : 0), 0) * 100;
};
check('a bold offering comes back empty-handed more often than not',
  breakEvenOrBetter(1) < 30, breakEvenOrBetter(1).toFixed(0) + '% break even or better (was 41%)');
/* Nate set the shape of the room; this pass only moved the odds. If a future tuning changes
   either of these it is undoing a call he made by name, not tuning a dial. */
check("Nate's 1.4x all-in cap survived the tightening", Math.abs(top(1) - 1.4) < 0.005);
check('the six outcomes survived it too', G.TIERS.length === 6);
check('"gone" is the single likeliest outcome at every courage',
  [0, 0.5, 1].every(c => { const w = G.weights(c, 0); return w[0] === Math.max.apply(null, w); }));

/* ── 7. the odds ladder still has live rungs across the real range ────────────────── */
const words = new Set([0, 0.25, 0.5, 0.75, 1].map(c => G.oddsWord(shape(c, 0).up))
  .concat([0, 1].map(c => G.oddsWord(shape(c, 100).up))));
check('the odds ladder is not stuck on one rung', words.size >= 3, [...words].join(' · '));

/* ── 8. karma: it remembers, it fades, and it lets go ─────────────────────────────── */
const DAY = 86400000;
{
  const store = {};
  const g = boot(store);
  g.remember({ weight: 20, cred: 100, label: 'a test sacrifice', glyph: '♟' });
  check('a bold loss is remembered', g.loadKarma().ledger.length === 1);
  check('karma rises with a fresh memory', g.karmaScore(g.loadKarma()) === 20,
    'karma ' + g.karmaScore(g.loadKarma()));

  /* Age it by hand — the decay is pure arithmetic on `at`, so backdating the stored
     record is the same as waiting, and it keeps the test instant. */
  const age = days => {
    const o = JSON.parse(store['pjcc.gambit.karma.v1']);
    o.ledger.forEach(e => { e.at = Date.now() - days * DAY; });
    store['pjcc.gambit.karma.v1'] = JSON.stringify(o);
  };
  age(6);
  check('a memory halves in six days', Math.abs(g.karmaScore(g.loadKarma()) - 10) <= 1,
    'karma ' + g.karmaScore(g.loadKarma()));
  age(12);
  check('and quarters in twelve', Math.abs(g.karmaScore(g.loadKarma()) - 5) <= 1,
    'karma ' + g.karmaScore(g.loadKarma()));
  age(16);
  const gone = g.loadKarma();
  check('a memory FALLS OFF once it fades past the floor', gone.ledger.length === 0,
    `${gone.lost} let go after 16 days`);
  check('the fall-off is counted, not silent', gone.lost === 1);
  check('and it stays gone on the next read', g.loadKarma().ledger.length === 0);
}

/* ── 9. the ledger is capped, and the LEAST VALUABLE goes first ───────────────────── */
{
  /* ⚑ DERIVED FROM LEDGER_MAX, NOT HARD-CODED (2026-08-18). This used to push 12 against a
     cap of 8 and assert "the four it dropped" — so raising the cap to 24, which the
     remember-every-loss change required, turned a correct test red for the wrong reason.
     Overshoot the real cap by a fixed amount instead and the assertion survives the dial. */
  const g = boot({});
  const OVER = 4, N = g.LEDGER_MAX + OVER;
  for (let i = 0; i < N; i++) g.remember({ weight: 5, cred: 10, label: 'sac ' + i, glyph: '◈' });
  const k = g.loadKarma();
  check('the ledger is capped at ' + g.LEDGER_MAX, k.ledger.length === g.LEDGER_MAX, k.ledger.length + ' held');
  check('the overflow is counted as lost, not dropped silently', k.lost === OVER, k.lost + ' lost');
}

/* ── 9b. ⚠⚠ THE CAP DROPS THE SMALLEST MEMORY, NEVER THE OLDEST ──────────────────────
   New 2026-08-18, and it guards the regression that "remember every loss" would otherwise
   have introduced. The ledger is truncated from the bottom, so if it were still sorted by
   RECENCY a run of tiny fresh losses would evict a big older one — the player who gave the
   most would be the one the board forgot first, and their karma would quietly drop for
   playing more. Sorted by contribution (weight × decay) instead. */
{
  const g = boot({});
  g.remember({ weight: 30, cred: 400, label: 'the big one', glyph: '◈' });
  for (let i = 0; i < g.LEDGER_MAX + 4; i++) {
    g.remember({ weight: 3, cred: 20, label: 'small ' + i, glyph: '◈' });
  }
  const k = g.loadKarma();
  check('⚠ a pile of small fresh losses cannot evict the big old one',
    k.ledger.some(e => e.label === 'the big one'),
    'held ' + k.ledger.length + ', top weight ' + Math.max(...k.ledger.map(e => e.weight)));
  check('…and it is ranked first, because it is worth the most',
    k.ledger[0] && k.ledger[0].label === 'the big one',
    k.ledger[0] ? k.ledger[0].label : 'empty');
}

/* ── 9c. ⚑ EVERY LOSS IS REMEMBERED — 2026-08-18 ─────────────────────────────────────
   Nate: *"Can it remember all lost sacrifices? Only the ones where nothing comes back."*
   The old code carried a SECOND gate on top of the loss branch — `c >= 0.85` — so an
   offering under 85% commitment that came back with nothing was recorded by nothing and
   announced by nothing. His rule is now the only rule, and it is asserted three times
   because the record and the two things that TELL you about it have to agree: a memory the
   player is never shown is indistinguishable from a memory that was never kept. */
{
  /* ⚠ ASSERT ON THE CODE, NOT ON A SPAN OF THE FILE. The first version of this check
     scanned everything between the branch opener and `remember({` for the old gate — and
     matched the COMMENT that explains why the gate was removed. A test that reads prose is
     a test that fails when you document the thing it is testing. [[silent-css-deletions]] */
  check('the record is written for EVERY kept offering, not only bold ones',
    !/\}\s*else if \(c >= 0\.85\) \{/.test(GAMBIT) && /remember\(\{/.test(GAMBIT),
    'the `else if (c >= 0.85)` gate is gone from the loss branch');
  check('…the result card says so on every loss too',
    /var remembers = !half/.test(GAMBIT), 'gated on "nothing came back" alone');
  check('…and so does the reveal',
    !/c >= 0\.85 \? ' <span class="gm-rv-repay"><b>The board remembers this one/.test(GAMBIT));
  /* ⚠ AND A 50% RETURN IS STILL NOT A LOSS. This is the half of his sentence that is easy
     to drop — "only the ones where nothing comes back" excludes a partial return, and the
     `reward > 0` branch is what keeps that true. */
  check('⚠ a partial return is NOT remembered', /if \(reward > 0\) \{/.test(GAMBIT),
    'the loss branch is the else of "something came back"');
}

/* ── 9d. the count came out of the note (his ask) ────────────────────────────────── */
{
  check('the altar no longer counts sacrifices at the player',
    !/The board remembers ' \+ kar\.ledger\.length/.test(GAMBIT) &&
    /The board remembers what it keeps/.test(GAMBIT),
    'Nate: "I don\'t like the One aspect of it"');
}

/* ── 10. v1 debt is migrated, not deleted ─────────────────────────────────────────── */
{
  const g = boot({ 'pjcc.gambit.owed': '250' });
  const k = g.loadKarma();
  check('an old v1 debt becomes a memory', k.ledger.length === 1 && k.ledger[0].cred === 250,
    'karma ' + g.karmaScore(k));
  check('and migrates exactly once', boot({ 'pjcc.gambit.owed': '250', 'pjcc.gambit.karma.v1':
    JSON.stringify({ v: 1, ledger: [], lost: 0, total: 0 }) }).loadKarma().ledger.length === 0);
}

/* ── 11. what comes home is weighted toward the fresh ─────────────────────────────── */
{
  const fresh = { w: 1, label: 'fresh' }, faint = { w: 0.2, label: 'faint' };
  let f = 0;
  for (let i = 0; i < 4000; i++) if (G.weightedPick([fresh, faint]).label === 'fresh') f++;
  check('a fresh memory comes home more often than a faint one', f > 3000 && f < 3700,
    (f / 40).toFixed(0) + '% of returns were the fresh one (expect ~83%)');
}

/* ── 12. the magnifying glass is locked until Chess City ──────────────────────────── */
check('the closer look is locked without the 1,000-puzzle stamp', boot({}).reachedCity() === false);
check('and unlocks with it', boot({ 'pjcc.fork.chesscity.v1':
  JSON.stringify({ at: new Date().toISOString(), laps: 1 }) }).reachedCity() === true);

/* ── 13. the phrase that had to go ────────────────────────────────────────────────── */
/* ⚠ Comments are stripped first, and deliberately: the block explaining WHY the line was
   retired names the line, and a test that can't tell a promise from a note about a
   promise would force the next person to delete the explanation to make it pass. */
const VISIBLE = GAMBIT.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
                      .replace(/^\s*\/\/.*$/gm, '');
check('"never wasted" is gone from what the visitor reads', VISIBLE.indexOf('never wasted') === -1,
  'memories can expire now, so the promise had to');
check('the replacement says memories fade', /Memories fade|memories here fade/.test(VISIBLE));

/* ── 14. the server's altar (docs/shop-lock-setup.md) ─────────────────────────────── */
/* The page booted for real, signed in against a stand-in PJCC: what it does while the server is silent, missing, answering
   and refusing. ⛑ one element per id, so what one call writes the next can read. */
const LIVE = GAMBIT.slice(GAMBIT.indexOf(OPEN) + '<script>\n'.length, GAMBIT.indexOf(CLOSE) + CLOSE.length)
  .replace(CLOSE, `  __out.push({
    srv: function () { return srv; }, capLeft: capLeft, coolLeft: coolLeft, loadKarma: loadKarma, commit: commit,
    lay: function (coll, cred) { selColl = coll; offerCredits = cred; },
    spyReveal: function (f) { var real = reveal; reveal = function () { f([].slice.call(arguments)); return real.apply(null, arguments); }; }
  });
  boot();
})();`);
const CAT = [
  { kind: 'avatar', key: 'sp-lion', label: 'The Lion', glyph: '🦁', value: 640, source: 'shop' },
  { kind: 'avatar', key: 'v-owl', label: 'The Owl', glyph: '🦉', value: 230, source: 'vault' }
].map(c => Object.assign(c, { band: rarity(c.value, c.source === 'vault') }));
const LION = CAT[0];
const KARMA = 'pjcc.gambit.karma.v1';
const T0 = Date.now(), S = T0 - 3600000;   // the server's clock, an hour behind this one
const state = x => Object.assign({ ledger: [], lost: 0, total: 0, karma: 0, left: 3, reopens: null, last: 0, now: S, can_import: false }, x);
const tick = () => new Promise(r => setImmediate(r));
function live(o) {
  const els = {}, timers = [], store = o.store || {}, calls = [];
  let who = { id: 'u-1' };
  const make = () => {
    const cls = new Set();
    const t = { style: { setProperty() {} }, dataset: {}, on: {},
      classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c),
        toggle: (c, on) => ((on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c)) },
      addEventListener: (ev, fn) => { (t.on[ev] = t.on[ev] || []).push(fn); },
      appendChild() {}, setAttribute() {}, getAttribute: () => null, focus() {}, matches: () => false };
    return new Proxy(t, {
      get: (x, k) => (k in x ? x[k] : k === 'firstChild' ? (x.firstChild = make())
        : (typeof k === 'string' && /^(innerHTML|textContent|hidden|value|max|disabled|className|onclick|pjccStage)$/.test(k) ? undefined : () => {})),
      set: (x, k, v) => { if (k === 'innerHTML') delete x.firstChild; x[k] = v; return true; }
    });
  };
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const spy = name => function () { calls.push([name].concat([].slice.call(arguments))); return Promise.resolve(0); };
  const pj = Object.assign({
    enabled: true, ready: Promise.resolve(true), onChange: fn => { pj.changed = fn; },
    currentUser: () => who, getProfile: () => (who ? { credits: 500, companion: {} } : null),
    ownedCollectables: () => [LION], unownedCollectables: () => [], catalogue: () => CAT, rarity: rarity, dayStamp: () => '2026-12-31',
    spendCredits: spy('spendCredits'), burnCollectable: spy('burnCollectable'),
    grantCredits: spy('grantCredits'), grantCollectable: spy('grantCollectable'),
    gambitState: () => { calls.push(['gambitState']); return o.state(); },
    gambitImport: (l, lost, total) => { calls.push(['gambitImport', l, lost, total]); return o.import(l, lost, total); },
    gambitOffer: (cr, coll) => { calls.push(['gambitOffer', cr, coll]); return o.offer(cr, coll); }
  }, o.pj || {});
  const out = [];
  new Function('document', 'localStorage', 'window', 'PJCC', 'performance', 'setTimeout', 'clearTimeout',
    'setInterval', 'clearInterval', 'requestAnimationFrame', '__out', LIVE)(
    { getElementById: id => els[id] || (els[id] = make()), createElement: make, querySelectorAll: () => [], addEventListener() {} },
    localStorage, { PJCC: pj, matchMedia: () => ({ matches: false }), localStorage }, pj, { now: () => 0 },
    fn => { timers.push(fn); return timers.length; }, () => {}, () => 1, () => {}, () => {}, out);
  must(out.length === 1, 'the live hook did not run — the altar script changed shape');
  const seen = [];
  out[0].spyReveal(a => seen.push(a));
  return { g: out[0], els, store, pj, seen, n: name => calls.filter(c => c[0] === name), calls,
    flush: () => { while (timers.length) timers.shift()(); }, as: u => { who = u; pj.changed(); } };
}
const SPENDS = ['spendCredits', 'burnCollectable', 'grantCredits', 'grantCollectable'];
const spent = L => SPENDS.filter(k => L.n(k).length);
(async () => {
  console.log('\n── THE SERVER\'S ALTAR ─────────────────────────────────────\n');
  {
    const L = live({ pj: { gambitState: undefined } });
    await tick();
    L.g.lay(null, 50); await L.g.commit();
    check('a cached pjcc-profile.js without the server\'s altar plays the old way', L.g.srv() === null &&
      L.n('spendCredits').length === 1 && L.n('spendCredits')[0][1] === 50 && !L.n('gambitOffer').length);
  }
  {
    const L = live({ state: () => Promise.resolve(null) });
    await tick();
    L.g.lay(null, 50); await L.g.commit();
    check('before the shop\'s SQL runs, the old way: spent in this browser', L.g.srv() === null &&
      L.n('spendCredits').length === 1 && !L.n('gambitOffer').length);
  }
  {
    const ledger = [{ at: S - DAY, weight: 20, cred: 0, kind: 'avatar', key: 'sp-lion' }, { at: S, weight: 10, cred: 120 },
      { at: S, weight: 5, cred: 40, kind: 'avatar', key: 'zz-gone' }];
    const L = live({ state: () => Promise.resolve(state({ ledger, lost: 2, total: 6, left: 1, last: S - 10000 })) });
    await tick();
    const k = L.g.loadKarma(), cool = L.g.coolLeft();
    check('the server\'s day: offerings left', L.g.capLeft() === 1, L.g.capLeft() + ' left');
    check('⛑ …and its rest, on its own clock (an hour behind this one)', Math.abs(cool - 35000) < 1000, Math.round(cool / 1000) + 's');
    check('its memories read as the page\'s own: a piece by name and band, credits as credits',
      k.ledger.length === 3 && k.ledger[0].label === 'The Lion' && k.ledger[0].band === LION.band.label &&
      k.ledger[1].label === '120 credits' && k.ledger[1].key === null && k.lost === 2 && k.total === 6,
      k.ledger.map(e => e.label).join(' · '));
    check('…a piece this page doesn\'t know shows as its credits', k.ledger[2].label === '40 credits' && k.ledger[2].key === null);
  }
  {
    const shut = live({ state: () => Promise.resolve(state({ left: 0, reopens: S + 60000 })) });
    const open = live({ state: () => Promise.resolve(state({ left: 0, reopens: S - 1 })) });
    await tick();
    check('three taken: shut until the server\'s day turns, then three again', shut.g.capLeft() === 0 && open.g.capLeft() === 3);
  }
  {
    const mine = { v: 1, ledger: [{ at: T0 - 2 * DAY, weight: 12, cred: 100, label: 'a test sacrifice', glyph: '♟' }], lost: 1, total: 3 };
    const L = live({ store: { [KARMA]: JSON.stringify(mine) }, state: () => Promise.resolve(state({ can_import: true })),
      import: (l, lost, total) => Promise.resolve(state({ imported: true, ledger: [{ at: l[0].at, weight: 12, cred: 100 }], lost, total })) });
    await tick();
    const im = L.n('gambitImport'), kept = JSON.parse(L.store[KARMA]);
    check('this browser\'s memories go to the server once', im.length === 1 && im[0][1].length === 1 && im[0][1][0].cred === 100 &&
      im[0][2] === 1 && im[0][3] === 3);
    check('…and leave this browser once the server has them', !kept.ledger.length && !kept.lost && kept.moved === 'u-1' &&
      L.g.srv().ledger.length === 1);
    L.as({ id: 'u-1' });
    L.as(null); L.as({ id: 'u-1' });
    await tick();
    check('…never sent twice, though the server still asks for them', L.n('gambitState').length === 2 && L.n('gambitImport').length === 1);
  }
  {
    const mine = { v: 1, ledger: [{ at: T0 - DAY, weight: 9, cred: 75, label: 'x', glyph: '♟' }], lost: 0, total: 1 };
    const L = live({ store: { [KARMA]: JSON.stringify(mine) }, state: () => Promise.resolve(state({ can_import: true })),
      import: () => Promise.resolve(state({ imported: false })) });
    await tick();
    const kept = JSON.parse(L.store[KARMA]);
    L.as(null); L.as({ id: 'u-1' });
    await tick();
    check('a refused import keeps this browser\'s memories, and is not asked again', kept.ledger.length === 1 &&
      kept.moved === 'u-1' && L.n('gambitImport').length === 1);
  }
  {
    const r = state({ tier: 'good', mult: 1.31, reward: 184, repay: 0, boon: { kind: 'avatar', key: 'v-owl' }, staked: 140,
      courage: 0.95, credits: 634, homed: null, left: 2, last: S });
    const L = live({ state: () => Promise.resolve(state()), offer: () => Promise.resolve(r) });
    await tick();
    L.g.lay(LION, 50); await L.g.commit(); L.flush();
    const a = L.seen[0] || [], box = L.els['gm-result'].innerHTML || '';
    check('⛑ an offering is the server\'s: asked once, nothing spent, burned or paid here',
      L.n('gambitOffer').length === 1 && L.n('gambitOffer')[0][1] === 50 && L.n('gambitOffer')[0][2] === LION && !spent(L).length,
      spent(L).join(' ') || 'nothing here');
    check('…and the card shows the server\'s roll', a[0] && a[0].key === 'good' && a[0].pct === 131 && a[1] === 140 &&
      a[2] === 184 && a[3] && a[3].label === 'The Owl' && a[3].vault === true && a[4] === LION && a[6] === 0.95 && /184/.test(box),
      a[0] ? a[0].key + ' · laid ' + a[1] + ' · back ' + a[2] : 'no reveal');
    check('…and its day: two left', L.g.capLeft() === 2);
  }
  {
    const back = { at: S - DAY, weight: 20, cred: 0, kind: 'avatar', key: 'sp-lion', back: true };
    const repaid = { at: S - DAY, weight: 9, cred: 80, back: false };
    const L1 = live({ state: () => Promise.resolve(state()), offer: () => Promise.resolve(state({ tier: 'even', mult: 1, reward: 50, repay: 0, staked: 50, courage: 0.1, homed: back })) });
    const L2 = live({ state: () => Promise.resolve(state()), offer: () => Promise.resolve(state({ tier: 'even', mult: 1, reward: 90, repay: 40, staked: 50, courage: 0.1, homed: repaid })) });
    await tick();
    for (const L of [L1, L2]) { L.g.lay(null, 50); await L.g.commit(); L.flush(); }
    check('a memory home as the piece itself, or as credits', /returns the The Lion/.test(L1.els['gm-result'].innerHTML) &&
      /Of that, <b>40<\/b> is an old sacrifice/.test(L2.els['gm-result'].innerHTML));
  }
  {
    const L = live({ state: () => Promise.resolve(state()), offer: () => Promise.reject({ code: 'P0001', message: '<b>The altar has taken three today.</b>' }) });
    await tick();
    L.g.lay(null, 50); await L.g.commit();
    const res = L.els['gm-result'];
    check('⛑ a refusal reads as the server wrote it, as text', res.firstChild.textContent === '<b>The altar has taken three today.</b>' &&
      res.innerHTML === '<div class="gm-res-title"></div>' && !spent(L).length);
    check('…and the page asks the server where it stands again', L.n('gambitState').length === 2);
  }
  {
    const L = live({ state: () => Promise.resolve(state()), offer: () => Promise.reject(new Error('Failed to fetch')) });
    await tick();
    L.g.lay(null, 50); await L.g.commit();
    const said = L.els['gm-result'].innerHTML;
    check('⛑ a lost answer never says the offering was not taken: the server may have it',
      /Something went wrong reaching the board\./.test(said) && !/not taken/.test(said));
  }
  {
    const L = live({ state: () => new Promise(() => {}) });
    await tick();
    const btn = L.els['gm-offer'];
    L.g.lay(null, 50);
    btn.on.click.forEach(f => f()); btn.on.click.forEach(f => f());
    await L.g.commit();
    check('⛑ while the server hasn\'t answered, nothing can be offered', L.g.srv() === undefined && btn.disabled === true &&
      btn.textContent === 'Reaching the board…' && !L.n('gambitOffer').length && !spent(L).length, btn.textContent);
  }
  {
    const L = live({ state: () => Promise.reject(new Error('down')) });
    await tick();
    L.g.lay(null, 50); await L.g.commit();
    const was = L.g.srv();
    L.as({ id: 'u-1' });
    await tick();
    check('⛑ a server that fails to answer is never the old way, and is asked again', was === undefined &&
      !spent(L).length && L.n('gambitState').length === 2);
    const btn = L.els['gm-offer'], said = btn.textContent;
    btn.on.click.forEach(f => f());
    await tick();
    check('⛑ …and the button says it didn\'t answer, and asks again when tapped (the installed app has no reload)',
      btn.disabled === false && /didn't answer/.test(said) && L.n('gambitState').length === 3 && !spent(L).length, said);
  }
  {
    let asked = 0;
    const L = live({ state: () => (asked++ ? Promise.reject(new Error('down')) : Promise.resolve(state())),
      offer: () => Promise.reject(new Error('Failed to fetch')) });
    await tick();
    const btn = L.els['gm-offer'];
    L.g.lay(null, 50);
    btn.on.click.forEach(f => f());
    const pulsing = btn.classList.contains('armed');
    btn.on.click.forEach(f => f());
    await tick(); await tick();
    check('a tap that disarms puts the pink pulse out, whatever the button says next',
      pulsing === true && !btn.classList.contains('armed') && /didn't answer/.test(btn.textContent), btn.textContent);
  }
  console.log(`\n  ${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
