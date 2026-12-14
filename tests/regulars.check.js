#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════════════════
   THE REGULARS — _data/regulars.yml vs the REAL bench

   The Academy's roster, Checker Town's page, the Bench League and a Short's "Play Garrett" lines
   read the bench from `_data/regulars.yml`. This gate reads the actual `BOTS` object out of
   games/park-tables/index.html and fails if the two disagree ([[dead-game-links-trap]]),
   and holds the booth's short links (booth/) to their seats.

   ⚠ The source of truth is BOTS. If this fails, fix the YAML, not the game.

   No YAML dependency: the data file is a flat list of scalar keys and a six-line parser is
   cheaper and more predictable than adding js-yaml for one file. If regulars.yml ever grows
   nested structure, this parser must grow with it — it throws rather than guessing.
   ══════════════════════════════════════════════════════════════════════════════════════ */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TABLES = path.join(ROOT, 'games/park-tables/index.html');
const DATA = path.join(ROOT, '_data/regulars.yml');
const FRONT = path.join(ROOT, 'index.md');

const results = [];
function check(label, pass, detail) { results.push({ label, pass: !!pass, detail: detail || '' }); }

/* ── the bench, out of the game ─────────────────────────────────────────────────────── */
const tablesSrc = fs.readFileSync(TABLES, 'utf8');
const start = tablesSrc.indexOf('var BOTS = {');
if (start < 0) throw new Error('regulars.check: `var BOTS = {` not found — the roster moved');
const end = tablesSrc.indexOf('\n  };', start);
if (end < 0) throw new Error('regulars.check: could not find the end of the BOTS object');
const botsBlock = tablesSrc.slice(start, end);

const bots = [];
const entry = /(\w+):\s*\{([^}]*)\}/g;
let m;
while ((m = entry.exec(botsBlock)) !== null) {
  const body = m[2];
  const name = /name:\s*'([^']*)'/.exec(body);
  const elo = /elo:\s*(\d+)/.exec(body);
  /* the Academy's roster draws the glyph */
  const icon = /icon:\s*'([^']*)'/.exec(body);
  const aura = /aura:\s*'([^']*)'/.exec(body);
  bots.push({
    key: m[1],
    name: name ? name[1] : null,
    elo: elo ? +elo[1] : null,
    icon: icon ? icon[1] : null,
    aura: aura ? aura[1] : null,
    /* the adaptive seat: Checker Town's page reads the flag; without it Auston's seed reads as a rating */
    adaptive: /adaptive:\s*true/.test(body),
    /* ⚑ 2026-09-01 — the Academy reads this field to offer "prepare for Robert", so it is a
       FIFTH thing that can disagree between the game and the data file, and the disagreement
       is the worst kind: the trainer would drill you against an opening the seat no longer
       plays, and every move of it would look right.
       ⚑ 2026-09-01, LATER THE SAME DAY: `book` became `sysW`/`sysB` when the anti-Pirc lines
       were replaced by per-character systems on BOTH colors. Two fields now, because "the
       bench has no Black repertoire" was the other half of what was wrong. */
    sysW: (/sysW:\s*'(\w+)'/.exec(body) || [, null])[1],
    sysB: (/sysB:\s*'(\w+)'/.exec(body) || [, null])[1],
    /* ⚑ 2026-10-26 — the town's own table paces each regular by it (assets/js/pjcc-towntable.js, off this file):
       a SIXTH thing that can disagree, and a wrong one is a regular who answers at somebody else's speed. */
    movetime: +((/movetime:\s*(\d+)/.exec(body) || [, 0])[1]),
    open: !/locked:/.test(body)
  });
}

/* ── the data file ──────────────────────────────────────────────────────────────────── */
const yml = fs.readFileSync(DATA, 'utf8');
const rows = [];
for (const raw of yml.split(/\r?\n/)) {
  const line = raw.replace(/#.*$/, '').trimEnd();
  if (!line.trim()) continue;
  const item = /^-\s+(\w+):\s*(.+)$/.exec(line);
  const pair = /^\s+(\w+):\s*(.+)$/.exec(line);
  if (item) { rows.push({}); addPair(rows[rows.length - 1], item[1], item[2]); }
  else if (pair) {
    if (!rows.length) throw new Error('regulars.check: a key before any list item — the parser cannot read this file');
    addPair(rows[rows.length - 1], pair[1], pair[2]);
  } else if (line.trim() !== '---') {
    throw new Error('regulars.check: line the tiny parser cannot read: ' + JSON.stringify(line));
  }
}
function addPair(o, k, v) {
  v = v.trim();
  if (v === 'true') o[k] = true;
  else if (v === 'false') o[k] = false;
  else if (/^-?\d+$/.test(v)) o[k] = +v;
  else o[k] = v.replace(/^['"]|['"]$/g, '');
}

/* ── the comparison ─────────────────────────────────────────────────────────────────── */
check('the bench was found in the game', bots.length > 0, bots.length + ' seats in BOTS');
check('the data file has a row for every seat', rows.length === bots.length,
      'game ' + bots.length + ' · data ' + rows.length);
check('the seats are in the same order', rows.map(r => r.key).join() === bots.map(b => b.key).join(),
      rows.map(r => r.key).join(' · '));

for (let i = 0; i < Math.max(bots.length, rows.length); i++) {
  const b = bots[i], r = rows[i];
  if (!b || !r) { check('seat ' + (i + 1) + ' exists on both sides', false, 'missing'); continue; }
  check('· ' + b.key + ' — name', r.name === b.name, r.name + ' vs ' + b.name);
  check('· ' + b.key + ' — rating', r.elo === b.elo, r.elo + ' vs ' + b.elo);
  check('· ' + b.key + ' — icon', r.icon === b.icon, r.icon + ' vs ' + b.icon);
  /* ⛑⛑ THIS LINE READ `r.book` vs `b.book` FOR EXACTLY AS LONG AS THE FIELD EXISTED, AND
     THEN WENT ON PASSING. When `book:` was replaced by `sysW`/`sysB` on 2026-09-01 both sides
     of the comparison became undefined, and undefined equals undefined ten times over — ten
     green checks about a field that no longer existed anywhere in the repo. A per-seat
     comparison must fail when the FIELD goes, not only when the two copies disagree, so both
     sides are asserted present before they are asserted equal. [[green-must-name-what-ran]] */
  /* ⚠ AND TWO SEATS ARE ALLOWED TO HAVE NONE — Auston adapts, Vince studies you — so the
     rule is "both files agree, and if there IS one it is on both sides", never "everybody
     has one". That the two of them stay empty is asserted separately, by name, below. */
  const hasSys = !!(b.sysW || b.sysB || r.sys_w || r.sys_b);
  check('· ' + b.key + ' — White system',
        hasSys ? (!!r.sys_w && r.sys_w === b.sysW) : (!r.sys_w && !b.sysW),
        hasSys ? (r.sys_w || 'MISSING') + ' vs ' + (b.sysW || 'MISSING') : 'none, on purpose');
  check('· ' + b.key + ' — Black system',
        hasSys ? (!!r.sys_b && r.sys_b === b.sysB) : (!r.sys_b && !b.sysB),
        hasSys ? (r.sys_b || 'MISSING') + ' vs ' + (b.sysB || 'MISSING') : 'none, on purpose');
  check('· ' + b.key + ' — pace', b.movetime > 0 && r.movetime === b.movetime, r.movetime + ' vs ' + b.movetime);
  check('· ' + b.key + ' — ' + (b.open ? 'open' : 'locked'), r.open === b.open,
        'data says ' + (r.open ? 'open' : 'locked') + ', the game says ' + (b.open ? 'open' : 'locked'));
  check('· ' + b.key + ' — ' + (b.adaptive ? 'adaptive' : 'a fixed rung'), !!r.adaptive === b.adaptive,
        'data says ' + (r.adaptive ? 'adaptive' : 'fixed') + ', the game says ' + (b.adaptive ? 'adaptive' : 'fixed'));
}

/* ══ WHAT EACH REGULAR ACTUALLY PLAYS — THEIR OWN SYSTEM, BOTH COLORS ═════════════════
   Nate, 2026-09-01: *"What if the characters we have so far … have their own openings for
   white and black that they prefer to play … allow more flexibility for what we are trying
   to do."*

   ⛑⛑ THIS SECTION USED TO GATE A `book:` FIELD, AND THE THING IT GATED LASTED ONE DAY.
   Each seat carried a memorized 14-ply anti-Pirc LINE; every one of those lines starts 1.e4,
   so the whole bench opened 1.e4 at anyone sitting down as Black, and there was no Black half
   at all. What the gate proved — that the assignment pointed at real lines, deep enough — was
   all true, and the feature was still wrong. A gate can only ever check the thing you built.

   ⭐ SO WHAT IS CHECKED NOW IS DIFFERENT IN KIND: not "does the seat name a line" but "does
   the seat name a SYSTEM, on BOTH colors, and is that system distinct from the others". The
   chess itself — legality, depth, whether anything hangs — is proved in test:systems, which
   plays them. Two files must not prove the same chess twice. */
{
  const SY = require(path.join(ROOT, 'assets/js/pjcc-systems.js'));

  /* the assignment, read off the roster the same way every other field is */
  const assigned = {};
  const src = tablesSrc.slice(start, tablesSrc.indexOf('\n  };', start));
  [...src.matchAll(/^ {4}(\w+):\s*\{[\s\S]*?sysW:\s*'(\w+)',\s*sysB:\s*'(\w+)'/gm)]
    .forEach((m2) => { assigned[m2[1]] = { w: m2[2], b: m2[3] }; });

  check('the bench declares a system for each regular', Object.keys(assigned).length > 0,
        Object.keys(assigned).length + ' seats with systems, of ' + bots.length);

  const seatKeys = bots.map((b) => b.key);
  const strangers = Object.keys(assigned).filter((k) => !seatKeys.includes(k));
  check('…on real seats only', strangers.length === 0, strangers.join(', ') || 'every key is in BOTS');

  /* ⚠⚠ BOTH COLORS, AND THIS IS THE WHOLE POINT OF THE REWRITE. The old book was White's
     half only — sit down as White and the bench played exactly as it always had. A seat with
     one color filled in is that bug coming back through the roster. */
  const known = {};
  SY.all().forEach((x) => { known[x.id] = x.side; });
  const halfDressed = Object.keys(assigned).filter((k) => !assigned[k].w || !assigned[k].b);
  check('…and every one of them has BOTH colors', halfDressed.length === 0,
        halfDressed.join(', ') || Object.keys(assigned).length + ' seats, 2 colors each');

  const unreal = [];
  Object.keys(assigned).forEach((k) => {
    if (known[assigned[k].w] !== 'w') unreal.push(k + '.w→' + assigned[k].w);
    if (known[assigned[k].b] !== 'b') unreal.push(k + '.b→' + assigned[k].b);
  });
  check('…and each names a real system, on the right side of the board',
        unreal.length === 0,
        unreal.join(', ') || Object.keys(assigned).map((k) => k + ':' + assigned[k].w + '/' + assigned[k].b).join(' · '));

  /* ⭐ AND THEY ARE NOT ALL THE SAME PERSON. Eight seats sharing three systems is the "every
     seat opens 1.e4" failure in a new costume, so the spread is asserted rather than hoped
     for. Not uniqueness — two characters may genuinely share a taste — but most of them. */
  const wSys = new Set(Object.values(assigned).map((x) => x.w));
  const bSys = new Set(Object.values(assigned).map((x) => x.b));
  check('the bench does not all play the same thing as White',
        wSys.size >= Object.keys(assigned).length - 1, wSys.size + ' distinct White systems');
  check('…nor as Black', bSys.size >= Object.keys(assigned).length - 1,
        bSys.size + ' distinct Black systems');

  /* ⭐ TWO SEATS HAVE NO SYSTEM AND MUST NOT GET ONE BY TIDYING. In both cases the absence is
     the character: Auston has no fixed anything, and Vince's whole trait is that he studies
     YOU rather than chess. */
  const adaptiveKey = (bots.find((b) => b.adaptive) || {}).key;
  check('the adaptive seat has no system — she cannot have a fixed anything',
        !assigned[adaptiveKey], adaptiveKey + (assigned[adaptiveKey] ? ' → assigned!' : ': none'));
  const studies = /(\w+):\s*\{[^}]*?studies:\s*true/s.exec(src);
  check('…and neither does the seat that studies YOU instead of chess',
        !!studies && !assigned[studies[1]],
        studies ? studies[1] + (assigned[studies[1]] ? ' → assigned!' : ': none') : 'no studying seat found');

  /* the data file agrees with the game, field for field — the roster is drawn from BOTH */
  const mismatched = [];
  bots.forEach((b) => {
    const r = rows.find((x) => x.key === b.key) || {};
    const want = assigned[b.key];
    if ((r.sys_w || null) !== (want ? want.w : null)) mismatched.push(b.key + '.sys_w');
    if ((r.sys_b || null) !== (want ? want.b : null)) mismatched.push(b.key + '.sys_b');
  });
  check('_data/regulars.yml carries the same systems the game does',
        mismatched.length === 0,
        mismatched.join(', ') || 'all ' + bots.length + ' seats agree on both colors');

  /* the wiring, because a perfect assignment nobody consults is [[feature-shipped-but-never-loaded]] */
  check('the page loads the systems module', /pjcc-systems\.js/.test(tablesSrc));
  check('…and no longer ships the Academy\'s Pirc book to the bench',
        !/pjcc-pirc-book\.js/.test(tablesSrc),
        '23kB of teaching prose for 84 half-moves — it belongs to the room that teaches');
  /* ⛑⛑ BOTH INDICES MUST EXIST. A mutation that deleted the call outright once left indexOf
     returning -1, and -1 is less than everything, so the ordering check passed while the
     feature was gone. [[green-must-name-what-ran]] */
  const askedAt = tablesSrc.indexOf('var sysMv = botSystemMove(st, S);');
  const engineAt = tablesSrc.indexOf('PJCCGauntletEngine.move(S, botDial(bot, st, S))');
  check('…and asks it BEFORE spending an engine search',
        askedAt > -1 && engineAt > -1 && askedAt < engineAt,
        askedAt < 0 ? 'THE SYSTEM IS NEVER CONSULTED' : 'system@' + askedAt + ' engine@' + engineAt);
  /* ⛑ THE TRAP THIS PAGE HAS ALREADY FALLEN INTO ONCE: botCommitMove() ends by calling
     botThink(), so committing a bot's own move through it makes the bot play both sides. */
  /* ⚠ READ AS A BLOCK, NOT AS A SHAPE. The first version pinned the exact sequence "botSave
     then return botRender" and broke the moment the commit moved inside a setTimeout — which
     it did, the same afternoon, once an instant reply turned out to leave the regular's clock
     frozen for six moves. A regex that encodes today's line breaks is a regex that fails on
     the next honest edit. What must be true is simpler and permanent: whatever happens in
     this block, botCommitMove() is not in it. */
  /* ⚠ BOUNDED BY THE ENGINE CALL, NOT BY A CHARACTER COUNT. The first attempt sliced a flat
     1400 characters and cut the block in half — so it reported a missing botSave() that was
     right there, four lines past the window. An arbitrary constant standing in for a boundary
     is a check that starts lying the moment a comment grows. */
  const sysBlock = (function () {
    const i = tablesSrc.indexOf('var sysMv = botSystemMove(st, S);');
    if (i < 0) return '';
    const j = tablesSrc.indexOf('PJCCGauntletEngine.move(S, botDial', i);
    return j < 0 ? '' : tablesSrc.slice(i, j);
  })();
  check('…and commits the move itself, never through botCommitMove()',
        sysBlock.length > 0 && sysBlock.indexOf('botCommitMove') === -1 &&
        /botSave\(st\);/.test(sysBlock) && /botRender\(\);/.test(sysBlock),
        sysBlock.length === 0 ? 'THE SYSTEM BLOCK IS GONE'
          : 'botCommitMove() hands the turn back — that bug shipped once and looked correct');
}

const openGame = bots.filter(b => b.open).length;
const openData = rows.filter(r => r.open).length;
check('the OPEN count agrees', openGame === openData && openGame > 0, openGame + ' seats playable with no account');

/* ⛑ his 12-12: "Take the Whos at the tables out of the front page". Liquid comments go first: the note where
   the bench stood names it. */
const front = fs.readFileSync(FRONT, 'utf8').replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '');
check('the front door does not draw the bench (his 12-12)',
      /<a class="ts-go ts-go--play" href=/.test(front) && !/mc-bench|site\.data\.regulars|at the tables/i.test(front),
      'the seat list came off the front door: it comes back only if he asks');
/* the Play door's count is typed by hand: a seat added to the bench makes it a lie */
const seated = /(\d+) regulars seated/.exec(front);
check('the Play door counts the bench right', !!seated && +seated[1] === bots.length,
      (seated ? seated[0] : 'no count on the Play door') + ' · the bench has ' + bots.length);

/* ⭐ his 12-12 pick #2, "Play Garrett" under every booth Short: chesswild.com/<voice> seats a viewer across from that
   voice. Every booth voice (gen-broadcast's VOICES + FIELD) has its page in booth/, the page names that voice's seat in
   BOTS, and the seat needs no account (a locked one strands a viewer at a padlock). */
const gbSrc = fs.readFileSync(path.join(ROOT, 'tests/gen-broadcast.js'), 'utf8');
const booth = [].concat(...['VOICES', 'FIELD'].map((k) => (((new RegExp('^const ' + k + ' = \\[([^\\]]*)\\]', 'm').exec(gbSrc) || [])[1] || '')
  .match(/'[^']+'/g) || []).map((s) => s.slice(1, -1))));
const seatLayout = fs.readFileSync(path.join(ROOT, '_layouts/seat-link.html'), 'utf8');
check('the booth was read out of gen-broadcast.js', booth.includes('Garrett') && booth.includes('Dominic'), booth.join(' · '));
check('a seat link sends the viewer to the seat its page names',
      /\{%- assign to = '\/games\/park-tables\/' \| relative_url \| append: '\?table=' \| append: page\.table -%\}/.test(seatLayout)
      && /content="0; url=\{\{ to \}\}"/.test(seatLayout) && /location\.replace\(\{\{ to \| jsonify \}\}\)/.test(seatLayout) && /<a href="\{\{ to \}\}">/.test(seatLayout),
      'the refresh, the script and the link all go to ?table=<the page\'s seat>');
for (const v of booth) {
  const slug = v.toLowerCase(), f = path.join(ROOT, 'booth', slug + '.html');
  const fm = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  const val = (k) => (new RegExp('^' + k + ':[ \\t]*(.*?)[ \\t]*\\r?$', 'm').exec(fm) || [])[1];
  const b = bots.find((x) => x.name === v);
  check('chesswild.com/' + slug + ' sits you across from ' + v + ', no account needed',
        b && b.open && val('table') === b.key && val('permalink') === '/' + slug + '/' && val('seat') === v && val('layout') === 'seat-link'
        && val('sitemap') === 'false',
        b ? '/' + slug + '/ → ?table=' + val('table') + ' (' + v + ' sits at ' + b.key + (b.open ? '' : ', LOCKED') + ')' : v + ' has no seat in BOTS');
}

/* ⛑ AND NO TWO WEAR THE SAME COLOR EITHER — 2026-08-19, Nate: *"Give each bot box a
   unique color, and that is their aura color for the intro."* The bench card is tinted with
   the seat's aura and the VS streak over the board is painted from the same key, so a
   REPEATED aura is two regulars who look like the same person in both places at once. There
   are twelve auras in `PJCC.AURAS` and nine seats, so uniqueness costs nothing to keep —
   which is exactly why it would go unnoticed the day somebody adds a tenth seat and reaches
   for a color that is already spoken for.

   ⚠ THIS ASKS `bots`, NOT `rows`. The aura lives in the GAME's BOTS object and nowhere
   else — `_data/regulars.yml` deliberately does not carry it. A version that read `rows`
   found `aura: null` nine times and passed three of its four checks. [[green-must-name-what-ran]]
   ⚠ So every check below is guarded on the colors having been FOUND. A uniqueness test over
   nine nulls is unanimous and worthless. */
{
  const auras = bots.map(b => b.aura);
  const missing = bots.filter(b => !b.aura).map(b => b.key);
  const found = missing.length === 0;
  check('every regular has an aura', found,
        missing.length ? 'no aura on: ' + missing.join(', ') : auras.length + ' seats, all colored');

  const repeated = auras.filter((a, i) => a && auras.indexOf(a) !== i);
  check('no two regulars wear the same aura', found && repeated.length === 0,
        !found ? 'not asked — an aura is missing above'
               : repeated.length ? 'repeated: ' + [...new Set(repeated)].join(', ')
                                 : [...new Set(auras)].length + ' distinct colors');

  /* ⚠ `mono` IS BANNED, and it is not one of the twelve being difficult. It is the
     palette's literal "no color chosen" — the gray a stranger with no identity gets — so a
     seat wearing it reads as the one card that failed to load. The Dad wore it until today. */
  const neutral = bots.filter(b => b.aura === 'mono').map(b => b.key);
  check("…and nobody wears `mono`, the palette's \"no color chosen\"",
        found && neutral.length === 0,
        !found ? 'not asked' : neutral.join(', ') || 'every seat has a real hue');

  /* ⚠ AND THEY HAVE TO BE COLORS THE FORGE ACTUALLY OFFERS. A hand-typed hex or a
     misspelled key resolves to the neutral through `auraColor()`'s fallback — silently, and
     looking exactly like a seat that was never given a color at all. */
  const palette = /var AURAS = \{([\s\S]*?)\};/.exec(
    fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8'))[1];
  const known = [...palette.matchAll(/(\w+):\s*'#[0-9a-fA-F]{6}'/g)].map(m2 => m2[1]);
  const strangers = bots.filter(b => b.aura && !known.includes(b.aura)).map(b => b.key + ':' + b.aura);
  check('…and every one is a real key in PJCC.AURAS', found && strangers.length === 0,
        !found ? 'not asked' : strangers.join(', ') ||
          known.length + ' in the palette, ' + bots.length + ' seats drawing on it');

  /* ⛑ AND THE COLOR IS SOMETHING YOU WIN OFF THEM — 2026-08-20. Nate: *"I love the 'earn
     aura' thing. Everyone except Auston since she is adaptive."* `AURA_MEANING` in
     pjcc-profile.js names, per color, which regular you take it from; a `from` that points
     at nobody is a color that can never be unlocked, and a bench seat with no `from` is a
     color that was supposed to be a prize and is quietly free. Both are silent. */
  {
    const prof = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8');
    const meanSrc = (/var AURA_MEANING = \{([\s\S]*?)\};/.exec(prof) || [, ''])[1];
    const mean = {};
    [...meanSrc.matchAll(/(\w+):\s*\{[^}]*?from:\s*(?:'(\w+)'|null)/g)].forEach((m2) => { mean[m2[1]] = m2[2] || null; });
    const named = Object.keys(mean);
    check('the earn table was found and names every bench color', named.length === bots.length,
      named.length + ' named · ' + bots.length + ' seats');

    const seatKeys = bots.map((b) => b.key);
    const ghosts = named.filter((k) => mean[k] && !seatKeys.includes(mean[k])).map((k) => k + '←' + mean[k]);
    check('…and every `from` points at a real seat in BOTS', ghosts.length === 0,
      ghosts.join(', ') || 'a color nobody holds could never be unlocked');

    /* ⚠⚠ AUSTON IS THE ONE EXCEPTION AND IT IS HIS INSTRUCTION, not an omission. She is the
       ADAPTIVE seat — she meets you at your own level — so "beat Auston cleanly" is not a
       fixed feat the way beating a 1400 is, and her crimson stays free for anyone. */
    const adaptive = bots.filter((b) => b.adaptive).map((b) => b.key);
    const auraOf = {}; bots.forEach((b) => { auraOf[b.key] = b.aura; });
    const unearnable = named.filter((k) => !mean[k]);
    check('…and the ONLY color without a price is the adaptive seat\'s',
      adaptive.length === 1 && unearnable.length === 1 && unearnable[0] === auraOf[adaptive[0]],
      'free: ' + unearnable.join(', ') + '  ·  adaptive: ' + adaptive.join(', '));

    const wrong = bots.filter((b) => !b.adaptive && mean[b.aura] !== b.key)
      .map((b) => b.key + ' wears ' + b.aura + ' but it is won from ' + mean[b.aura]);
    check('…and you win each color from the seat that actually wears it', wrong.length === 0,
      wrong.join(' · ') || (bots.length - 1) + ' seats, each holding their own');
  }

  /* ⭐ AND THE CARD READS THE SAME LOOKUP THE STREAK DOES. The point of the colors is that
     the seat you tapped and the bar over the board are ONE identity; two call sites reaching
     for the same palette by different routes is how that quietly stops being true. */
  check('the bench card takes its color from PJCCVs, like the VS streak does',
        /function tint\(b\)\s*\{[\s\S]*?PJCCVs\.color\(b\.aura\)/.test(tablesSrc),
        'tint() -> PJCCVs.color(b.aura) -> the same hex applyOppAura paints the rail with');
  /* ⚠⚠ IT HAS TO BE THE BACKGROUND, NOT JUST 'somewhere near --bot'. Written first as
     "a color-mix(var(--bot)) within 400 characters of the tinted-card selector", this
     PASSED a mutation that replaced the card background with the plain surface — because the
     BORDER rule three lines down also mixes --bot and satisfied the window. The card was
     nine identical charcoal boxes with colored edges and the gate said the colors shipped. */
  const cardBg = /\[style\*="--bot"\]\s*\{[^}]*background:[^;]*var\(--bot\)/.test(tablesSrc);
  check('…and the card BACKGROUND is the thing --bot paints', /--bot:/.test(tablesSrc) && cardBg,
        cardBg ? 'the tint is the card itself, not only its edge'
               : 'the tinted-card rule no longer mixes --bot into its background');
}

const icons = rows.map(r => r.icon).filter(Boolean);
const dupes = icons.filter((g, i) => icons.indexOf(g) !== i);
check('no two regulars wear the same glyph',
      dupes.length === 0 && icons.length === rows.length,
      dupes.length ? dupes.join(' ') + ' is used twice — at card size ♖/♜, ♗/♝, ♕/♛ and ♙/♟ are the SAME PICTURE'
                   : icons.length + ' distinct faces');
/* ══ THE QUEEN DOES NOT COME BACK TO PRINCESS'S SEAT (2026-08-19) ═══════════════════
   Nate, 08-19: *"Make it a pawn - she'll graduate later."* He had the queen arc pulled off
   the public site on 07-16 and this bench went on wearing the ending for four more weeks,
   so the decision gets a TEST and not just a comment — the same treatment the hinted-solve
   rule got the same day. ⚠ CHECKED ON BOTH COPIES: a gate that reads one of them can be
   satisfied by editing the other, which is the exact failure this whole file exists for.
   ⚠ IT FAILS CLOSED. If her seat is gone entirely the check fails rather than passing on
   an empty find() — a missing seat is a thing to look at, not a thing to skip. */
const QUEENS = ['♛', '♕'];
for (const [where, seat] of [['the game', bots.find(b => b.key === 'princess')],
                             ['the data file', rows.find(r => r.key === 'princess')]]) {
  check('Princess does not wear a queen in ' + where,
        !!seat && !QUEENS.includes(seat.icon),
        seat ? 'she wears ' + seat.icon
             : 'no princess seat found at all');
}

/* ══ ROUTE() STANDS DOWN WHILE YOU ARE SEATED (2026-08-14) ═══════════════════════════════
   Nate: "Sometimes when I try playing Auston, and I am RESUMING the game, the screen
   glitches and goes back to the park tables. It takes around the time it takes to refresh
   the screen while sitting on the park tables screen."

   Traced on the live room at ?table=auston with a half-played save. TWO callers race:

     t=884  route ← safeRoute ← pjcc-profile.js onChange   → botStart → the board is up
     t=909  route ← safeRoute ← PJCC.ready.then            → repainted the lobby over it

   The onChange listener guards itself on `cur || botCur`. `PJCC.ready.then(safeRoute)` has
   no guard at all, and route() fell through to lobby() because BOTH bot branches are
   written `!inRoom` — so being seated made it skip every branch that could keep him seated.

   ⚠ ASSERTED AS SOURCE, NOT BEHAVIOR, ON PURPOSE. The failure is a RACE — which caller
   wins depends on whether a stored session is restoring — so a browser test would be
   green most runs and tell nobody anything. The invariant is not timing-dependent:
   route() decides which room you belong in, and once you are in one there is no decision
   left to make. Anything that genuinely wants you out calls exitRoom()/leaveRoom() first. */
{
  const routeBody = tablesSrc.slice(tablesSrc.indexOf('function route(){'),
                                    tablesSrc.indexOf('function safeRoute('));
  check('route() stands down when you are already seated',
        /if\s*\(\s*inRoom\s*\)\s*return\s*;/.test(routeBody),
        routeBody ? '' : '(route() not found — did it get renamed?)');
  /* and the guard must come BEFORE the fallthrough it protects, or it protects nothing */
  const guardAt = routeBody.search(/if\s*\(\s*inRoom\s*\)\s*return\s*;/);
  const lobbyAt = routeBody.lastIndexOf('lobby()');
  check('…and it stands down before route() can reach lobby()',
        guardAt > -1 && lobbyAt > -1 && guardAt < lobbyAt,
        'guard@' + guardAt + ' lobby@' + lobbyAt);
  /* The one caller that USED to rely on the fallthrough to put a player back on their feet.

     ⚠ ASSERT THE ORDER, NOT THE LINE. This check was written as a single `[^\\n]*` regex
     against the whole file, which meant it was really testing that the three calls happened
     to sit on one line — and it failed the day the block grew a second branch (the analysis
     sandbox, 2026-08-18) while the invariant it names was perfectly intact. A gate that
     breaks on reformatting trains people to edit the gate. Rebuilt to read the actual block
     out of botRender and compare positions, which is both what the sentence claims and
     strictly narrower than the old pattern: `!g.valid` anywhere in the file used to satisfy
     it, and now only botRender's own guard does. */
  const rBody = tablesSrc.slice(tablesSrc.indexOf('function botRender(){'),
                                tablesSrc.indexOf('function botTap('));
  const badSave = rBody.indexOf('if (!g.valid)');
  const guardBlock = badSave < 0 ? '' : rBody.slice(badSave, badSave + 600);
  const exitAt = guardBlock.indexOf('exitRoom()');
  const routeAt = guardBlock.indexOf('safeRoute()');
  check('a corrupt bot save still leaves the room instead of stranding you on it',
        badSave > -1 && exitAt > -1 && routeAt > -1 && exitAt < routeAt,
        badSave < 0 ? 'botRender() has no `if (!g.valid)` guard at all'
                    : 'exitRoom()@' + exitAt + ' must come before safeRoute()@' + routeAt);
}

/* ── report ─────────────────────────────────────────────────────────────────────────── */
console.log('\n=== THE REGULARS — the data file vs the real bench ===\n');
let failed = 0;
for (const r of results) {
  if (!r.pass) failed++;
  console.log('  ' + (r.pass ? '✓' : '✗') + ' ' + r.label + (r.detail ? '   ' + r.detail : ''));
}
console.log('\nRESULT: ' + (failed ? 'FAIL (' + failed + ')' : 'PASS (' + results.length + ' checks)') + '\n');
process.exit(failed ? 1 : 0);
