/* proto-gate.check.js — the shelved games are all shut the SAME way.
 *
 *   Run: npm run test:proto      Exits non-zero on any failure.
 *
 * WHY THIS FILE EXISTS. The prototypes below (Duel, Follow the Dog, Chess City, and since
 * 2026-08-26 the Murphy's Law scroller) are opened by one key in the URL, and no page of the
 * site links to one of them. That arrangement is two halves
 * in two different files — `playable:false` in the registry takes the card off the grid, and
 * an inline script on the page reveals the frame — and NEITHER HALF KNOWS ABOUT THE OTHER.
 * Which means each one can be half-done, silently:
 *
 *   · gate on the page, no `playable:false`  → the hall links straight to a shut door
 *   · `playable:false`, no gate on the page  → the game is delisted but wide open to anyone
 *     who guesses the URL, and to Google, which does not guess
 *
 * Both failures render as a perfectly normal-looking page. That is the whole reason this is
 * a test and not a comment. ⚠ The gate is a SOFT gate — it is a "don't stumble in here" sign,
 * not access control, and this file must never be read as proving otherwise.
 *
 * ⭐ AND EVERY COPY MUST STAY ONE COPY. They were four hand-written variants with four
 * different localStorage keys until 2026-08-10, which meant the key had to be typed once per
 * GAME. Now the block is byte-identical everywhere and one key opens all of them; this file
 * fails the moment somebody edits one of them and not the rest.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let PASS = 0, FAIL = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) { PASS++; console.log('  ✓ ' + msg); }
  else { FAIL++; fails.push(msg); console.log('  ✗ ' + msg); }
}

/* The shelved ones, and the pages they are served from. `slug` is the registry key; `page` is
   the source file, which is NOT always named after the slug — Follow the Dog still builds out
   of games/space_run/ because it used to be Space Run.

   ⚠ THIS TABLE IS THE ONE HAND-TYPED THING IN THE FILE, and it has to be: the page path is
   not derivable from the slug, as Follow the Dog proves. Everything else — the count in the
   banner, the delisted set in §3 — is read out of the repo, so the only way to strand a game
   is to delist it and not add a row here, which is exactly what §3 fails on. */
const PROTOS = [
  /* ⚑ FILED ON THE WORKBENCH, OFF THE HALL (his 12-01, 12-14): `listed` = its row is cat:'dev' + nolink; §8 runs the hall */
  { slug: 'duel',           name: 'Duel Mode',      page: 'games/duel/index.html', listed: true },
  { slug: 'follow-the-dog', name: 'Follow the Dog', page: 'games/space_run/index.html' },
  { slug: 'chess-city',     name: 'Chess City',     page: 'games/chess-city/index.html' },
  /* The scroller. Not unfinished — SUPERSEDED: the name went to the Godot survivors run on
     2026-08-26 and the game came off the hall rather than being deleted. Same door either
     way, which is the point of there being only one door. */
  { slug: 'murphys-law',    name: "Murphy's Law",   page: 'games/murphys-law/index.html' },
  /* ⛑ ON THE WORKBENCH AND SHUT, 2026-12-09 (his: "Put Shogi island and reading room down in the development section and put a
     lock on it"). `layout` = the page says `locked: true` and its layout carries the gate (_includes/proto-lock.html, §9). */
  { slug: 'shogi-island',   name: 'Shogi Island',     page: 'games/shogi-island/index.html', listed: true, layout: true },
  { slug: 'reading-room',   name: 'The Reading Room', page: 'games/reading-room/index.html', listed: true, layout: true }
];
/* ⛑ PAGES LOCKED IN PLACE, 2026-12-09 (his: "Put a lock on gauntlet and academy on the website"): no card in the registry, so no
   row above. `locked: true` puts the layout's gate on them; every door to one stays where it stood, hidden, never a link (§9). */
const LOCKED = [
  { name: 'The Gauntlet',        page: 'games/the-gauntlet/index.html', url: '/games/the-gauntlet/' },
  { name: 'The Academy',         page: 'academy.md',                    url: '/academy/' },
  { name: "Auston's Bootcamp",   page: 'academy-bootcamp.md',           url: '/academy/bootcamp/' },
  { name: 'The Opening Trainer', page: 'academy-opening-trainer.html',  url: '/academy/opening-trainer/' }
];
/* ⛑ LOCKED IN PLACE WITH THEIR CARDS, 2026-12-09 (his: "Let's lock down the Trivia game and the Sky Run game"): the page is shut
   as the four above are (§9), and the card is off the hall while `nolink` (§8). */
const CARDS = [
  { slug: 'clearance-delta', name: 'Clearance: DELTA', page: 'games/clearance-delta/index.html', url: '/games/clearance-delta/', hall: 'learn' },
  { slug: 'sky-run',         name: 'Sky Run',          page: 'games/sky-run/index.html',         url: '/games/sky-run/',         hall: 'arcade' }
];

/* ⛑⛑ THE OTHER SHAPE OF SHUT DOOR — 2026-09-07. Campaign and Checker Town left the table
   above and moved here: they are ON the games hall now (no `playable:false`, and `cat:'dev'`
   puts them in the workbench row), and the lock is EARNED rather than typed — one flawless
   Notation Blitz run at Medium or better.

   ⚠⚠ THE CONDITION IS NOT WRITTEN ANYWHERE A PLAYER CAN READ IT, by his instruction, which
   is what §6 is for. */
const EARNED = [
  { slug: 'marchland',    name: 'Campaign',     page: 'games/campaign/index.html' },
  { slug: 'checker-town', name: 'Checker Town', page: 'games/checker-town/index.html' }
];
const MARK = 'pjcc.nrun.clean';

const REGISTRY = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-games-data.js'), 'utf8');

console.log('\n=== SHUT DOORS — ' + PROTOS.length + ' on a typed key, ' + EARNED.length +
  ' on an earned one ===\n');

/* ── 1 · both halves, on every prototype ───────────────────────────────────────── */
const blocks = [];
for (const p of PROTOS) {
  const file = path.join(ROOT, p.page);
  if (!fs.existsSync(file)) { ok(false, p.name + ': ' + p.page + ' is missing'); continue; }
  const src = fs.readFileSync(file, 'utf8');

  /* the registry half — read the game's OWN line, not the file, so a `playable:false`
     belonging to some other game can never satisfy this */
  const line = REGISTRY.split('\n').find(l => l.includes("slug:'" + p.slug + "'"));
  if (p.listed) ok(!!line && /nolink:\s*true/.test(line) && !/playable:\s*false/.test(line) && /cat:'dev'/.test(line),
     p.name + ": is filed under cat:'dev' with nolink, so the hall leaves it off");
  else ok(!!line && /playable:\s*false/.test(line),
     p.name + ': carries playable:false in the registry, so the hall drops the card');

  /* the page half — or its layout's, for a page that says `locked: true` (§9 holds the layouts and the include) */
  if (p.layout) {
    ok(/^---[\s\S]*?^locked:\s*true\b[\s\S]*?^---/m.test(src) && /^---[\s\S]*?\bsitemap:\s*false[\s\S]*?^---/m.test(src),
       p.name + ': says locked: true, so its layout shuts it, and sitemap: false');
    continue;
  }
  const m = src.match(/<script>[\s\S]*?pjcc\.proto\.key[\s\S]*?<\/script>/);
  ok(!!m, p.name + ': the page carries the soft gate');
  if (m) blocks.push({ name: p.name, body: m[0].trim() });

  ok(/id="proto-gate"[^>]*\shidden/.test(src),
     p.name + ': the frame starts HIDDEN — a gate that reveals nothing hides nothing');
  ok(/id="proto-locked"/.test(src) && /<p class="proto-shut">Building\. Not open to visitors\.<\/p>/.test(src),
     p.name + ': says his shut line, "Building. Not open to visitors.", in the shared style');
  ok(/^---[\s\S]*?\bsitemap:\s*false[\s\S]*?^---/m.test(src),
     p.name + ': sitemap: false — an unfinished game does not belong in a search result');
}

/* the layouts' copy (his 12-09), in the same drift check as the pages' */
{
  const inc = fs.readFileSync(path.join(ROOT, '_includes/proto-lock.html'), 'utf8').match(/<script>[\s\S]*?pjcc\.proto\.key[\s\S]*?<\/script>/);
  ok(!!inc, '_includes/proto-lock.html carries the soft gate the locked pages\' layouts put on them');
  if (inc) blocks.push({ name: '_includes/proto-lock.html', body: inc[0].trim() });
}

/* ── 2 · every copy is ONE copy ─────────────────────────────────────────────────── */
if (blocks.length) {
  const first = blocks[0];
  const drifted = blocks.filter(b => b.body !== first.body).map(b => b.name);
  ok(drifted.length === 0,
     'all ' + blocks.length + ' gates are byte-identical' +
     (drifted.length ? '  -> drifted: ' + drifted.join(', ') : ''));
  ok(/var KEY = 'chesswild', STORE = 'pjcc\.proto\.key'/.test(first.body),
     "one key ('chesswild') and one store ('pjcc.proto.key') for the whole set");
  ok(/OLD = \['pjcc\.duel\.key', 'pjcc\.marchland\.key'\]/.test(first.body),
     'the two retired per-game stores are still honored — nobody gets locked out of a door they already opened');
  ok(/q === 'off'/.test(first.body), "?key=off still forgets it");
}

/* ── 3 · nothing else in the registry is delisted without a door ────────────────
   The trap this catches: a fifth prototype gets `playable:false` to take it off the hall,
   and that is where it stops — no gate, no link, and no way in for anyone including him. */
const delisted = REGISTRY.split('\n')
  .filter(l => /playable:\s*false/.test(l) && /cat:'dev'/.test(l))
  .map(l => (l.match(/slug:'([^']+)'/) || [])[1]);
const stranded = delisted.filter(s => !PROTOS.some(p => p.slug === s));
ok(stranded.length === 0,
   'every delisted in-development game has a gated page to reach it' +
   (stranded.length ? '  -> no way in: ' + stranded.join(', ') : ''));

/* ── 4 · the shut line is styled once, centrally ───────────────────────────────── */
const SASS = fs.readFileSync(path.join(ROOT, '_sass/_pjcc-15-games.scss'), 'utf8');
ok(/\.proto-shut\s*\{/.test(SASS), '.proto-shut is defined once in the shared stylesheet');
const localCopies = PROTOS.filter(p => {
  const f = path.join(ROOT, p.page);
  return fs.existsSync(f) && /\.proto-shut\s*\{/.test(fs.readFileSync(f, 'utf8'));
}).map(p => p.name);
ok(localCopies.length === 0,
   'no page keeps its own copy of it' + (localCopies.length ? '  -> ' + localCopies.join(', ') : ''));

/* ── 5 · the earned doors: on the hall, and shut until the mark is banked ─────── */
const earnedBlocks = [];
for (const p of EARNED) {
  const file = path.join(ROOT, p.page);
  if (!fs.existsSync(file)) { ok(false, p.name + ': ' + p.page + ' is missing'); continue; }
  const src = fs.readFileSync(file, 'utf8');
  const line = REGISTRY.split('\n').find(l => l.includes("slug:'" + p.slug + "'"));

  /* the registry half. `playable:false` would take the card straight back off the hall, and
     that failure has no visible symptom: the page would still open for anyone who had earned
     it, and nobody else would ever learn there was a door. */
  ok(!!line && !/playable:\s*false/.test(line),
     p.name + ': is ON the hall — no playable:false');
  ok(!!line && /cat:'dev'/.test(line),
     p.name + ": files under cat:'dev', so it lands in the workbench row");
  ok(!!line && /gate:'nrun'/.test(line),
     p.name + ': carries the earned gate');
  ok(!!line && /nolink:\s*true/.test(line),
     p.name + ': …and nolink, so it is off the hall either way (his 12-14)');

  const m = src.match(/<script>[\s\S]*?pjcc\.nrun\.clean[\s\S]*?<\/script>/);
  ok(!!m, p.name + ': the page reads the earned mark');
  if (m) earnedBlocks.push({ name: p.name, body: m[0].trim() });

  ok(/id="proto-gate"[^>]*\shidden/.test(src),
     p.name + ': the frame starts HIDDEN — a gate that reveals nothing hides nothing');
  ok(/id="proto-locked"/.test(src) && /<p class="proto-shut">Building\. Not open to visitors\.<\/p>/.test(src),
     p.name + ': says his shut line, "Building. Not open to visitors.", in the shared style');
}
if (earnedBlocks.length) {
  const firstE = earnedBlocks[0];
  const driftedE = earnedBlocks.filter(b => b.body !== firstE.body).map(b => b.name);
  ok(driftedE.length === 0,
     'both earned gates are byte-identical' + (driftedE.length ? '  -> drifted: ' + driftedE.join(', ') : ''));
  ok(firstE.body.includes("var MARK = '" + MARK + "'"),
     "one mark ('" + MARK + "') for the whole set");
  /* ⚠ THE TYPED KEY IS A SECOND OPENER, NOT A REPLACEMENT: he hands these links out on
     stream, and a link that stopped working the day the lock changed is a link he has to
     remember never to send again. `?key=off` must forget the typed key ONLY. */
  ok(/KEY = 'chesswild'/.test(firstE.body) && /localStorage\.getItem\(MARK\) === '1'/.test(firstE.body),
     '…and the typed key still opens them too');
  ok(!/removeItem\(MARK\)/.test(firstE.body),
     '…while ?key=off forgets the typed key and never the earned mark');
}

/* ── 6 · NOTHING SAYS WHAT THE CONDITION IS ────────────────────────────────────
   Nate: *"Both require a flawless run on medium notation blitz, but don't say that
   anywhere."* A hint is the one bug this arrangement exists to avoid, and a hint is exactly
   what a later kindness pass would add — the vault card three lines away in pjcc-hall.js
   already prints its own condition, so the sentence to copy is right there. Hence a test.
   ⚠ Comments are stripped first, or the blocks EXPLAINING the silence fail the check that
   enforces it. */
function stripComments(t) {
  return t.replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, ' ')
          .replace(/<!--[\s\S]*?-->/g, ' ')
          .replace(/\/\*[\s\S]*?\*\//g, ' ')
          .replace(/^[ \t]*\/\/.*$/gm, ' ');
}
for (const p of EARNED) {
  const file = path.join(ROOT, p.page);
  if (!fs.existsSync(file)) continue;
  const said = stripComments(fs.readFileSync(file, 'utf8')).match(/notation|flawless|blitz/i);
  ok(!said, p.name + ': the page never names the condition' + (said ? '  -> "' + said[0] + '"' : ''));
}

const HALL = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-hall.js'), 'utf8');
ok(HALL.includes("nrun: '" + MARK + "'"), 'the hall reads the same mark the game writes');
const descLine = (stripComments(HALL).match(/var descHtml =[\s\S]*?;/) || [''])[0];
ok(descLine !== '' && !/shut\(/.test(descLine),
   '…and the hall says nothing about a shut game', descLine.trim().slice(0, 90));

const NRUN = fs.readFileSync(path.join(ROOT, 'assets/games/notation_run.html'), 'utf8');
const markBlock = (NRUN.match(/if \([^\n]*G\.diff === 'medium'[\s\S]*?\n  \}/) || [''])[0];
ok(/localStorage\.setItem\('pjcc\.nrun\.clean', '1'\)/.test(markBlock),
   'Notation Blitz banks the mark on a clean run');
ok(/rank === 'S'/.test(markBlock) && /G\.diff === 'hard'/.test(markBlock),
   '…on an S at Medium or better, and never on Slow',
   markBlock.split('\n')[0].trim().slice(0, 100));
/* ⛑ THE ONE THING THE BLINDFOLD UNLOCK DIRECTLY ABOVE IT DOES DO. Copying that block and
   changing the key is the obvious way to write this, and it would announce itself on the
   results screen — which is the thing he asked for the absence of. */
ok(!/innerHTML|textContent|getElementById/.test(markBlock),
   '…and says nothing on screen when it does');

/* ── 7 · THE MARK IS EARNED, SO IT SYNCS ───────────────────────────────────────
   2026-09-07, Nate: *"Yes put it on the myStats pull."* A push payload and a merge are two
   halves of one contract and something has to DIFF them, or one half ships alone and the
   feature silently does not sync. [[everything-earned-syncs]] */
const PROF = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8');

/* the two halves, each read out of its own file and compared to the other */
const pushKey = (NRUN.match(/pay\.(\w+) = true/) || [])[1];
ok(!!pushKey, 'Notation Blitz pushes a field for the mark', 'data.' + pushKey);
ok(!!pushKey && new RegExp('nr\\.data\\.' + pushKey + '\\b').test(PROF),
   '…and pjcc-profile.js reads the SAME field back', 'data.' + pushKey);
ok(/r\.game === 'notation-run'/.test(PROF),
   '…off the row the game actually writes');

/* ⚠ THE PUSH ONLY EVER ASSERTS TRUE. Sending `false` from a browser that has never earned it
   is how signing in on a new device wipes the account's mark. */
/* ⚠ the comment above the guard says the word 'false' on purpose — strip prose first */
const push = stripComments((NRUN.match(/var pay = \{[\s\S]*?saveScore\('notation-run'[^\n]*/) || [''])[0]);
ok(/getItem\('pjcc\.nrun\.clean'\) === '1'\)\s*pay\.clean = true/.test(push),
   '…and only asserts it when this browser has actually earned it');
ok(push !== '' && !/false/.test(push),
   '…never the word false, which is the shape that wipes an account');
/* ⛑ AND IT IS BANKED BEFORE THE PUSH. Written after saveScore, the qualifying run would only
   reach the account on the NEXT run — the one place this could be a whole batch late. */
const iMark = NRUN.indexOf("setItem('pjcc.nrun.clean'");
const iPush = NRUN.indexOf("saveScore('notation-run'");
/* ⚠ BOTH HAVE TO EXIST. `-1 < n` is true, so a version of this that only compared the
   two indexes went green when the whole block was deleted. */
ok(iMark > 0 && iPush > 0 && iMark < iPush,
   '…and banked before the push, not after it', 'mark ' + iMark + ' / push ' + iPush);

/* ⛑⛑ `data` IS ONE jsonb BLOB PER (user, game) AND saveScore USED TO REPLACE IT. Every
   ordinary run pushes {mode,diff,rank}; with a replace, the very next run after the good one
   wiped the mark off the account and nothing anywhere said so. */
ok(/data: Object\.assign\(\{\}, prev\.data \|\| \{\}, extras\.data \|\| \{\}\)/.test(PROF),
   'saveScore MERGES the jsonb blob rather than replacing it',
   '⚠ a replace loses every key the caller has not heard of');

/* ⭐ ONE PULL, NOT A SECOND ROUND TRIP. myStats() already returns every row this account
   owns; a pull of its own for one boolean would be a request for data in hand. */
const pulls = (PROF.match(/PJCC\.myStats\(\)/g) || []).length;
ok(pulls === 1, '…and the pull rides the myStats() call that was already there',
   pulls + ' myStats() call(s) in pjcc-profile.js');

/* ⚠ THE HALL HAS TO HEAR ABOUT IT. It issues its own myStats(), so which request lands first
   is a race; both halves of the event name are read from source, never typed twice. */
const HALLSRC = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-hall.js'), 'utf8');
const evt = (PROF.match(/dispatchEvent\(new Event\('([^']+)'\)\)/) || [])[1];
ok(!!evt && HALLSRC.includes("addEventListener('" + evt + "'"),
   'the hall repaints on the event the merge fires', evt);

/* ── the merge, actually executed ─────────────────────────────────────────────
   ⭐ A merge is a claim about two devices; the only honest check hands it two states.
   Same trick as tests/trainer.check.js §10. */
{
  const src = PROF.slice(PROF.indexOf('var NRUN_KEY ='));
  const cut = src.indexOf('var TOWN_KEY');
  const sandbox = {
    store: {},
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(sandbox.store, k) ? sandbox.store[k] : null; },
      setItem(k, v) { sandbox.store[k] = String(v); },
      removeItem(k) { delete sandbox.store[k]; }
    },
    out: null
  };
  ok(cut > 0, 'the merge was found in pjcc-profile.js  (it sits above var TOWN_KEY)');
  if (cut > 0) {
    try {
      vm.createContext(sandbox);
      vm.runInContext(src.slice(0, cut) + '\n out = { on: nrunClean, merge: nrunCleanMerge };', sandbox);
    } catch (e) { ok(false, 'the merge parses on its own', e.message); }
    const M = sandbox.out;
    ok(!!(M && M.merge), 'and it runs outside a browser');
    if (M && M.merge) {
      sandbox.store = {};
      ok(M.merge(true) === true && M.on() === true,
         'an account that has the mark hands it to a device that does not');
      ok(M.merge(true) === false,
         '…and reports no change the second time  (the hall repaints once, not on every pull)');
      /* ⚠⚠ STICKY TRUE IS THE WHOLE RULE. It is a one-time event: a row that has never heard
         of it must not be able to take it back, or a stale device un-earns your run. */
      ok(M.merge(false) === false && M.on() === true,
         'a remote with no news cannot un-earn it');
      sandbox.store = {};
      ok(M.merge(false) === false && M.on() === false,
         '…and cannot invent it either');
      let survived = true;
      try { M.merge(null); M.merge(undefined); M.merge('nope'); M.merge({}); }
      catch (e) { survived = false; }
      ok(survived, 'and junk from the wire is ignored rather than thrown', 'null · undefined · string · object');
    }
  }
}

/* ── 8 · OFF THE HALL (his 12-14: the locked rooms are hidden; his 12-01 had them listed with no link) ──
   The hall itself is run, as a stranger, as somebody who earned the mark and as somebody who won the vault: no locked game is
   on it, no padlock either, and the vault's game is there only once it is won. */
{
  const SHUT = ['duel', 'marchland', 'checker-town', 'shogi-island', 'reading-room'];
  const NAMES = ['Duel Mode', 'ChessWild: Campaign', 'Checker Town', 'Shogi Island', 'The Reading Room'];
  const runHall = (hall, earned, won) => {
    const el = () => ({ innerHTML: '', className: '', kids: [], appendChild(k) { this.kids.push(k); }, remove() {},
      insertAdjacentHTML(at, h) { this.kids.push({ innerHTML: h }); },
      querySelectorAll() { return []; }, querySelector() { return null; } });
    const grid = el(), host = el();
    host.getAttribute = (k) => (k === 'data-hall' ? hall : '/games/');
    host.querySelector = (s) => (s === '.cat-games' ? grid : null);
    const w = { addEventListener() {} };
    const ctx = { window: w, document: { getElementById: () => host, createElement: el }, Date, Array, parseInt, isNaN, String,
      localStorage: { getItem: (k) => ((earned && k === MARK) || (won && k === 'pjcc.blindfold.unlocked') ? '1' : null) } };
    vm.createContext(ctx);
    vm.runInContext(REGISTRY, ctx);
    vm.runInContext(HALL, ctx);
    return grid.innerHTML + host.kids.map((k) => k.innerHTML).join('');
  };
  for (const [hall, what] of [['all', 'the games hall'], ['dev', 'the Building hall']]) for (const earned of [false, true]) {
    const html = runHall(hall, earned);
    const linked = SHUT.filter((s) => new RegExp('href="/games/(?:' + s + '|campaign)/"').test(html));
    const shown = NAMES.filter((n) => html.includes('>' + n + '<'));
    ok(html.length > 500 && linked.length === 0 && shown.length === 0 && !/🔒/.test(html),
       what + (earned ? ', the mark earned' : ', a stranger') + ': none of the ' + NAMES.length + ' is on it, and no padlock' +
       (linked.length ? '  -> linked: ' + linked.join(', ') : '') + (shown.length ? '  -> shown: ' + shown.join(', ') : ''));
  }
  ok(/href="\/games\/pirc-protocol\/"/.test(runHall('all', false)) && /href="\/games\/dungeon\/"/.test(runHall('all', false)),
     '…and the other two on the row are still links');
  for (const c of CARDS) {
    const line = REGISTRY.split('\n').find((l) => l.includes("slug:'" + c.slug + "'")) || '';
    const off = ['all', c.hall].map((h) => runHall(h, true, true)).filter((html) => !html.includes('>' + c.name + '<') && !html.includes('/games/' + c.slug + '/'));
    ok(/nolink:\s*true/.test(line) && line.includes("cat:'" + c.hall + "'") && off.length === 2,
       c.name + ': its row kept in ' + c.hall + ', and off the games hall and its own hall');
  }
  const vault = (won) => runHall('all', false, won).includes('href="/games/blindfold-puzzles/"');
  ok(!vault(false) && vault(true), '…and the vault\'s game is on the hall only once it is won (Notation Blitz says so when it is)');
  /* ⚠ AND NO OTHER PAGE IS A WAY IN. A game may send you BACK to the town it was opened from (`from=town`); a page may not
     carry a link to one of the three. */
  const walk = (d, out) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name.startsWith('.') || ['node_modules', 'private', '_site', 'tests', 'tools', 'docs', 'supabase', 'vendor', 'backups', 'checker-town'].includes(e.name)) continue;
    const f = path.join(d, e.name); if (e.isDirectory()) walk(f, out); else if (/\.(?:html|md|js|yml|json)$/.test(e.name)) out.push(f); } return out; };
  // ⚠ a link written through Liquid, href="{{ '/games/duel/' | relative_url }}", counts as much as a plain one (12-09)
  const ins = walk(ROOT, []).filter((f) => /href=["'](?:\{\{\s*['"])?[^"']*\/games\/(?:duel|campaign|checker-town|shogi-island|reading-room)\//.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
  ok(ins.length === 0, 'no page of the site links to any of the ' + NAMES.length + (ins.length ? '  -> ' + ins.join(', ') : ''));
  globalThis.WALK = walk;
}

/* ── 9 · LOCKED IN PLACE (his 12-09: "Put a lock on gauntlet and academy on the website") ──────────────────────────────────
   A page that says `locked: true` is shut by its layout with the one gate; every door to it stays where it stood, hidden (his
   12-14), and is never a link: not in a page, the drawer, the search or the app's shortcuts. */
{
  for (const p of LOCKED.concat(CARDS)) {
    const file = path.join(ROOT, p.page);
    if (!fs.existsSync(file)) { ok(false, p.name + ': ' + p.page + ' is missing'); continue; }
    const src = fs.readFileSync(file, 'utf8');
    ok(/^---[\s\S]*?^locked:\s*true\b[\s\S]*?^---/m.test(src) && /^---[\s\S]*?\bsitemap:\s*false[\s\S]*?^---/m.test(src),
       p.name + ': says locked: true, so its layout shuts it, and sitemap: false');
  }
  for (const l of ['_layouts/page.html', '_layouts/game.html']) {
    const src = fs.readFileSync(path.join(ROOT, l), 'utf8');
    ok(/\{%-? if page\.locked %\}\s*<div id="proto-gate" hidden>\s*\{\{ content \}\}\s*<\/div>\s*<div id="proto-locked">\s*<p class="proto-shut">Building\. Not open to visitors\.<\/p>\s*<\/div>\s*\{% include proto-lock\.html %\}/.test(src),
       l + ': a locked page\'s content starts HIDDEN under his shut line, with the one gate after it');
  }
  const urls = LOCKED.concat(CARDS).map((p) => p.url).concat(['/games/shogi-island/', '/games/reading-room/']);
  const esc = (u) => u.replace(/[/.]/g, (c) => '\\' + c);
  const way = new RegExp('(?:href=["\'](?:\\{\\{\\s*[\'"])?|\\bu:\\s*[\'"]|"url":\\s*")(?:' + urls.map((u) => esc(u.replace(/\/$/, ''))).join('|') + ')\\/');
  const own = LOCKED.concat(CARDS).map((p) => p.page).concat(PROTOS.filter((p) => p.layout).map((p) => p.page));
  const ins = WALK(ROOT, []).map((f) => path.relative(ROOT, f).replace(/\\/g, '/'))
    .filter((f) => !own.includes(f) && way.test(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*\/\/.*$/gm, '')));      // a search entry commented out is out
  ok(ins.length === 0, 'no page, drawer, search entry or app shortcut leads to a locked page' + (ins.length ? '  -> ' + ins.join(', ') : ''));
  const stops = ((/var JOURNEY = \[([\s\S]*?)\];/.exec(fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8')) || [])[1] || '').match(/game: '[^']+'/g) || [];
  const cut = stops.map((s) => s.slice(7, -1)).filter((g) => /nolink:\s*true|playable:\s*false/.test(REGISTRY.split('\n').find((l) => l.includes("slug:'" + g + "'")) || 'nolink: true'));
  ok(stops.length >= 4 && cut.length === 0, '…no Globetrotter stop is a locked game: one would make "play every game" unwinnable' + (cut.length ? '  -> ' + cut.join(', ') : ''));
  const pj = fs.readFileSync(path.join(ROOT, 'projects.md'), 'utf8').replace(/\r\n/g, '\n');
  let n = null;
  const li = { querySelector: () => ({ set textContent(v) { n = v; } }) };
  try { vm.runInNewContext(((/\n  function games\(\) \{[\s\S]*?\n  \}\n/.exec(pj) || [''])[0]) + 'games();',
    { window: { PJCC_GAMES: [{ cat: 'arcade' }, { cat: 'learn', nolink: true }, { cat: 'dev' }, { cat: 'learn' }] }, document: { getElementById: () => li } }); } catch (e) { n = e.message; }
  ok(n === 2, '…and the Projects page counts no locked game among "games you can play"  [' + n + ' of 2]');
  /* ⚠ COMPILED, not read (a stray comment closer upstream eats a rule), and comments stripped: sass keeps them, so a rule
     commented out would still match */
  const css = require('sass').compileString(fs.readFileSync(path.join(ROOT, 'assets/css/style.scss'), 'utf8').replace(/^---[\s\S]*?---/, ''),
    { loadPaths: [path.join(ROOT, '_sass')], silenceDeprecations: ['import'] }).css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
  ok(/\.is-locked\[aria-disabled=(?:"true"|true)\] \{ display: none !important; \}/.test(css), 'a locked room\'s door is hidden where it stood (.is-locked[aria-disabled="true"], his 12-14)');
  // the rule keys on the attribute: a door that lacks it would show
  const bare = [];
  for (const f of WALK(ROOT, []).filter((x) => /\.(?:md|html|js)$/.test(x))) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/class="[^"]*\bis-locked\b[^"]*"/g)) {
      const tag = src.slice(src.lastIndexOf('<', m.index), src.indexOf('>', m.index) + 1);
      if (!/aria-disabled="true"/.test(tag)) bare.push(path.relative(ROOT, f).replace(/\\/g, '/'));
    }
  }
  const doors = WALK(ROOT, []).filter((x) => /\.(?:md|html|js)$/.test(x) && /class="[^"]*\bis-locked\b/.test(fs.readFileSync(x, 'utf8'))).length;
  ok(doors >= 5 && bare.length === 0, '…and every locked door on the site carries aria-disabled="true", so the rule finds it  [' + doors + ' files]'
    + (bare.length ? '  -> ' + bare.join(', ') : ''));
}

/* ── NO LEADERBOARD FOR A LOCKED GAME (his 12-09: "Take out sand mine depths and Gauntlet and Delta Trivia and anything else
   locked out of the leaderboards"). A game locked later loses its tab here, or this fails on it. */
{
  const lb = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-leaderboard.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const tabs = (((/var BOARDS = \[([\s\S]*?)\n\s*\];/.exec(lb) || [])[1] || '').match(/key: '[^']+'/g) || []).map((k) => k.slice(6, -1));
  const shut = REGISTRY.split('\n').filter((l) => /nolink:\s*true/.test(l) && !/^\s*\/\//.test(l))
    .map((l) => (l.match(/slug:'([^']+)'/) || [])[1]).filter(Boolean)
    .concat(LOCKED.map((l) => l.url.split('/').filter(Boolean).pop()), ['sand-mine-depths']);
  const left = tabs.filter((t) => shut.includes(t));
  ok(tabs.length >= 4 && left.length === 0, 'no leaderboard tab for a locked game, nor Sand Mine Depths' +
    (left.length ? '  -> ' + left.join(', ') : '  [' + tabs.join(', ') + ']'));
}

console.log('\n' + (FAIL === 0
  ? 'RESULT: PASS (' + PASS + ' checks)\n'
  : 'RESULT: FAIL (' + FAIL + '/' + (PASS + FAIL) + ')\n  ' + fails.join('\n  ') + '\n'));
process.exit(FAIL ? 1 : 0);
