---
layout: page
title: Your Profile
permalink: /dossier/
body_class: theme-hall
---


{% comment %} ════════════════════════════════════════════════════════════════════════
     THE DOSSIER — cut down hard, 2026-07-12 (Nate: "there's WAY too much going on on
     the dossier page. We need to cut it way down").

     It had THIRTEEN stacked blocks. What went, and why:

       · the live UTC clock — decoration, and pure spy-cosplay on a page that's really
         just "your profile". (See the standing note about not overdoing the operative
         theme.)
       · "Today's mission" — a daily task module. Every other daily on this site has
         already been deleted (Clearance's, Siege's, the Daily Dispatch). This one was
         also quietly BROKEN: three of its six tasks pointed at Fork in the Road, The
         Pirc Protocol and Knight's Tour — games that were pruned from the site.
       · the fragment-recovery grid — a six-cell duplicate of the fragment counter that
         already sits in the site footer on every page.
       · the standalone Gauntlet "climb" module — folded into The Journey below, where
         "where am I in the world" already lives. It was the second progress widget.
       · the Season strip — its only payoff was the Hall of Fame, which is gone.
       · the Clearance ladder — eleven rungs, most of them showing ▒▒ REDACTED ▒▒. The
         one line that mattered (your rank) is in the header.
       · the separate pet-mood card and XP block — folded into the header.

     What's left is a profile: who you are · your look · where you are · your record ·
     bring a friend. Restore any of it from git.
     ═════════════════════════════════════════════════════════════════════════════ {% endcomment %}

<!-- One identity slot: shows the greeting instantly, then UPGRADES IN PLACE to your
     operative header once the account loads. Renders signed-out & offline. -->
<style>
/* ---- the greeting (the whole "command strip" — clock, daily-mission module, fragment
       grid, climb module — was cut 2026-07-12 with its styles; see the note up top) ---- */
.cc-greet { color: #b9c0cb; margin: 12px 0 16px; }
.cc-greet a { color: #6bffb8; }

/* ---- operative profile ---- */
.dsr-card { background: var(--surface-2); border: 1px solid #3a3f47; border-radius: var(--r-md); padding: 1.2rem 1.4rem; max-width: 560px; }
.dsr-h { color: #d8b98a; margin: 1.6rem 0 0.6rem; font-size: 1.05rem; }

/* ---- the board you built (2026-09-05) — Checker Town's sixteen, where you stood them.
       ⚠ A CANVAS SIZES ITSELF IN JS and the module writes both dimensions, so nothing here
       may set a width: the two would fight and the loser is the crisp one on a phone. What
       this owns is the space around it and the caption over it. ---- */
.dsr-board { margin: 0.9rem 0 0.2rem; }
.dsr-board-cap { color: #b9c0cb; font-size: 0.88rem; margin: 0 0 0.5rem; }
.dsr-board-cap b { color: #eef1f5; }
.pjb-board { display: block; border-radius: 6px; max-width: 100%; height: auto; }

/* a foldable section — the service record (shut by default; see the note in the renderer).
   Styled to read as a heading you can press, NOT as a card: same gold, same weight, same
   place in the flow as a .dsr-h. The only new thing on the page is the twisty. */
.dsr-fold { margin: 1.6rem 0 0.6rem; }
.dsr-fold > summary { list-style: none; cursor: pointer; display: flex; align-items: baseline;
  gap: 9px; flex-wrap: wrap; }
.dsr-fold > summary::-webkit-details-marker { display: none; }
.dsr-fold > summary::before { content: '▸'; color: #8b93a1; align-self: center;
  transition: transform 0.2s ease; }
.dsr-fold[open] > summary::before { transform: rotate(90deg); }
.dsr-fold > summary:hover .dsr-fold-t { color: #eadbb8; }
.dsr-fold-t { color: #d8b98a; font-size: 1.05rem; font-weight: 700; }
.dsr-fold-hint { color: #8b93a1; font-size: 0.8rem; }
.dsr-fold-body { padding-top: 0.6rem; }

/* 2026-07-13 touch sweep: the inline "sign in" link in the greeting measured 53x20. */
@media (pointer: coarse) {
  .cc-greet a { display: inline-block; padding: 9px 4px; margin: -9px 0; }
}
/* .dsr-head / .dsr-avatar / .dsr-ident / .dsr-name / .dsr-title-flair are GONE with the
   second box (2026-07-27) — the account facts below are painted into the identity card. */
.dsr-rank { color: #b9c0cb; font-size: 0.88rem; margin-bottom: 6px; }
.dsr-dim { color: #8b93a1; font-size: 0.92em; }
.idn-account { margin: 8px 0 2px; }
.idn-account .pjcc-sub { font-size: 0.76rem; }
.dsr-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.dsr-streak { display: inline-block; font-size: 0.76rem; font-weight: 700; color: #ffb066; background: rgba(255,140,60,0.14); border: 1px solid rgba(255,140,60,0.45); border-radius: 999px; padding: 1px 8px; margin-left: 4px; }
.dsr-xp { background: #1d2026; border: 1px solid #3a3f47; border-radius: 999px; height: 8px; overflow: hidden; margin-bottom: 4px; }
.dsr-xp-fill { background: linear-gradient(90deg,#6bffb8,#F5C518); height: 100%; }
/* the climb + the puzzle rating: the two rows that now ARE "The journey" section, since the
   seven-stop map above them was scrapped 2026-08-04 */
.dsr-climb { display: flex; align-items: center; gap: 10px; margin-top: 6px; max-width: 560px;
  background: linear-gradient(135deg, rgba(42,28,14,0.9), rgba(58,42,16,0.92)); border: 1px solid #d8b98a;
  border-radius: var(--r-sm); padding: 10px 14px; color: #e7d6b0; text-decoration: none; font-size: 0.88rem;
  transition: box-shadow .14s, transform .12s; }
.dsr-climb:hover { transform: translateY(-1px); box-shadow: 0 0 22px -8px #d8b98a; text-decoration: none; color: #fff; }
.dsr-climb b { color: #eef1f5; }
.dsr-climb-glyph { color: #d8b98a; font-size: 1.2rem; line-height: 1; flex-shrink: 0; }
.dsr-climb-go { margin-left: auto; color: #d8b98a; font-weight: 900; flex-shrink: 0; }
/* (THE JOURNEY MAP WAS HERE — SCRAPPED 2026-08-04, Nate: "Scrap the Journey map and the
   little character by it." It was a seven-stop strip — Checker Town → Chess City — with
   your avatar and your companion standing on the furthest stop you'd reached. Its whole
   ruleset lived here: .dsr-map/.dsr-stop/.dsr-here/.dsr-here-pet/.dsr-dot/.dsr-stop-name
   plus the connector rule that lit a link gold only when BOTH stops it joined were reached.
   Deleted rather than commented out — the dead-code sweep counts either as debt. Restore
   from git before this commit; the idea is parked in FUTURE-IDEAS.
   The `JOURNEY` array itself STAYS in pjcc-profile.js: it still backs the Globetrotter
   achievement ("play every game at least once"), which has nothing to do with the map. */
.dsr-ach-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; max-width: 720px; }
.dsr-ach { background: #16181d; border: 1px solid #3a3f47; border-radius: var(--r-sm); padding: 12px; text-align: center; }
.dsr-ach.got { border-color: #F5C518; box-shadow: 0 0 10px rgba(245,197,24,0.2); }
.dsr-ach.locked { opacity: 0.4; filter: grayscale(0.6); }
.dsr-ach-icon { font-size: 26px; }
.dsr-ach-label { color: #eef1f5; font-weight: 700; font-size: 0.84rem; margin: 4px 0 2px; }
.dsr-ach-desc { color: #8b93a1; font-size: 0.72rem; line-height: 1.3; }
/* ══ THE TROPHY SHELF SLIDES SIDEWAYS ON A PHONE (2026-08-20) ════════════════
   Nate: “I want the achievements to be on one row, slide-able, on the mobile site too” —
   and separately, “maybe the locked ones are on the second row and all the others are on the
   first”. Both are honored here, one as a row and one as an ORDER.

   Twelve trophies at `minmax(140px, 1fr)` is a 2-up grid — six rows, about 570px of vertical
   scroll through a shelf you should be able to thumb along. One rail is one gesture.

   ⭐ EARNED FIRST, VIA `order` — NOT VIA THE DOM. Flex `order` reorders the picture and
   leaves the source list alone, so a screen reader and the page's own canonical order are
   untouched; the cards are <div>s, so there is no tab order to desynchronize either. The
   first flick is what you have WON, which is the half worth putting first, and the locked
   ones keep following it as a shelf of what is still out there.
   ⚠ Which is also why one row beats two here: with 12 trophies and a moving earned/locked
   split, a two-row rail leaves a different-shaped hole for every player.

   ⚠⚠ `min-width: 0` + `overscroll-behavior-x: contain` ARE THE TWO DECLARATIONS THAT KEEP
   THIS FROM BECOMING THE BUG HE REPORTED TWICE. The first stops the track being widened by
   its own contents; the second stops a flick off the end chaining out into a panning
   document. Gated in `npm run test:mobile`. [[mobile-window-slide]] */
@media (max-width: 700px) {
  .dsr-ach-grid {
    display: flex;
    gap: 10px;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    -webkit-overflow-scrolling: touch;
    padding: 3px 2px 10px;
    scrollbar-width: thin;
  }
  /* two columns and a 34px peek of the third — sized by subtraction, not guessed */
  .dsr-ach { flex: 0 0 calc(50% - 22px); min-width: 0; scroll-snap-align: start; }
  .dsr-ach.got    { order: 0; }
  .dsr-ach.locked { order: 1; }
}
/* (the standalone streak FLAME card and the SEASON strip were cut 2026-07-12 — the streak
    is a chip in the header now, and the season's only payoff was the Hall of Fame.) */
.dsr-ghost { display:inline-block; font-size:0.74rem; color:#8b93a1; } .dsr-ghost.beat { color:#6bffb8; }
.dsr-invite { display: flex; gap: 8px; flex-wrap: wrap; max-width: 560px; }
.dsr-invite input { flex: 1 1 280px; }
/* ⚠ 12-29: the Forge card is drawn after the scripts below, and it shoved the page 272px on a phone. Until then its
   box holds a guest's card, a few px under: three rows to about 448px wide (265), two to about 575 (177), then one. */
#forge-mount:empty { min-height: 260px; }
@media (min-width: 441px) { #forge-mount:empty { min-height: 172px; } }
@media (min-width: 571px) { #forge-mount:empty { min-height: 108px; } }
</style>

<div id="dsr-top"><p class="cc-greet" id="cc-greet">Loading your profile…</p></div>

<script>
/* The greeting — instant, no network dependency, so a slow connection still lands on a
   useful page. It's replaced in place by the operative header once the account loads.
   (The UTC clock, the daily-mission module and the fragment grid that used to live in
   this script were all cut 2026-07-12 — see the note at the top of this file.)
   ⚠ 12-29: it runs HERE, before the first paint, on the codename the header's pill reads until
   the account loads. Run after the scripts below, it turned one line into three on a phone and
   shoved the Forge and the record 61px. */
(function () {
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function renderGreet(){
    var greet = document.getElementById('cc-greet');
    if (!greet) return;   // once the account loads, the operative header replaces this slot
    var c = null;
    try { var p = window.PJCC && PJCC.getProfile && PJCC.getProfile(); c = (p && p.codename) || localStorage.getItem('pjcc.codename'); } catch(e){}
    if (c) { greet.innerHTML = 'Welcome back, <b>' + esc(c) + '</b>.'; return; }
    greet.innerHTML = 'Your record is below — <a href="#dossier-body">claim a handle</a> to carry it across every device.';
  }
  renderGreet();
  function hook() {   // pjcc-profile.js loads below this script
    if (window.PJCC && PJCC.ready) PJCC.ready.then(renderGreet);
    if (window.PJCC && PJCC.onChange) PJCC.onChange(renderGreet);
  }
  if (window.PJCC) hook(); else document.addEventListener('DOMContentLoaded', hook);
})();
</script>

<!-- ── Identity forge — build your look (instant; signed-out & offline) ── -->
<div id="forge-mount"></div>
<p class="pjcc-sub" style="margin-top:6px" id="forge-sync-note">Build your character <em>and</em> your companion. Change anything, any time. <span id="forge-sync-state">Saved on this device; <a href="#dossier-body">sign in</a> to keep it.</span></p>

{% comment %} ══ THE FRAGMENTS ════════════════════════════════════════════
     2026-08-25, Nate: *"The Fragment collection — I don't see it anywhere. Let's put it
     somewhere on the Profile screen, right?"* Right. It had no surface at all: three eggs
     were mintable and the only way to know you held one was the toast at the moment.

     ⚠⚠ IT SITS ABOVE THE SIGNED-IN RECORD, NOT INSIDE IT. Fragments are LOCAL and always
     have been — a signed-out stranger who finds one keeps it ([[fragment-ledger]]). Putting
     the panel in `#dossier-body` would have hidden a guest's own discoveries behind a login,
     which is the exact opposite of what the ledger was built for.
     ⚠⚠ AN UNFOUND SLOT IS NEVER NAMED. The ledger deliberately keeps `nm` out of the DOM
     for anything you have not found, so this cannot be read as a checklist of things to go
     hunt. Empty sockets are empty — that is the whole design of a slow reveal.
     ⚠ AND IT NEVER SAYS "UNLOCK" OR "ACCESS". /pjcc/ answers to anyone who types it; six
     fragments put the DOORS back. Describing it as a lock would be a lie the site would then
     have to keep. {% endcomment %}
<div id="frag-mount"></div>

<!-- ── Operative record — loads with your account, inline into the one dossier ── -->
<div id="dossier-body"><p class="lb-empty">Loading your record…</p></div>

<script>
/* The fragment shelf. Reads PJCCFrag (loaded site-wide by _layouts/default.html) and
   paints once; there is nothing live to subscribe to, because a fragment is minted on the
   page where it is found and this page is not one of them. */
(function () {
  var mount = document.getElementById('frag-mount');
  if (!mount) return;

  /* ⛑⛑⛑ THE SHELF NEVER DREW, AND THE REASON IS THE LOAD ORDER — FIXED 2026-08-26.
     Nate: *"I don't see the ledger or the moonrock fragments."* He was carrying a fragment;
     the shelf was drawing nothing, and had been since the day it shipped.

     `_layouts/default.html` loads `pjcc-fragments.js` at line 223 WITH `defer`, and the
     layout's content — this script — is emitted at line 85. So this runs at parse time with
     `window.PJCCFrag` UNDEFINED, hits the guard below, and returns. Measured on the live page:
     `typeof PJCCFrag` is "undefined" when parsing ends and "object" after load.

     ⚠⚠ THE COMMENT ABOVE THIS BLOCK SAID "loaded site-wide by _layouts/default.html" AND THAT
     IS TRUE — it is just not loaded YET. "The site loads it" and "it is available here" are
     different claims, and only one of them is checkable from where you are standing.

     ⭐ THIS IS THE SAME DEFECT AS THE FRONT DOOR'S `PJCC` GUARD, ONE GLOBAL OVER. I fixed that
     one on 08-26 and wrote the memory, then left its twin standing here — the fix belonged to
     the CLASS, not the instance. Any page-level script reading a global that
     `_layouts/default.html` loads after the content must wait for it.
     [[pjcc-loads-after-content]] · [[one-fix-every-instance]]

     ⚠ DEFERRED SCRIPTS RUN BEFORE THE DOMContentLoaded EVENT, so waiting for that event is
     enough — no polling, no timers. */
  function whenLedger(fn) {
    if (window.PJCCFrag) { fn(); return; }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { if (window.PJCCFrag) fn(); });
    }
  }
  whenLedger(draw);

  function draw() {
  /* ⚠ A MISSING LEDGER DRAWS NOTHING, NOT AN EMPTY SHELF. Six blank sockets on a page whose
     script failed is indistinguishable from six blank sockets on a page belonging to someone
     who has found nothing — and one of those is a bug. [[down-never-stuck]] */
  if (!window.PJCCFrag) return;

  var slots = PJCCFrag.slots(), target = PJCCFrag.target();
  var found = PJCCFrag.found(), n = found.length;
  var held = {}; found.forEach(function (s) { held[s.id] = 1; });

  /* ⛑⛑ NOTHING IS DRAWN AT ZERO — 2026-08-25, found on a skeptic pass hours after shipping
     this, and the site had already decided it. The puzzle-rating row eleven lines up is
     "hidden entirely at zero solves: an untouched meter is a chore", and I shipped six empty
     sockets that every brand-new visitor would meet.
     ⭐⭐ IT LOOKS LIKE THE COLLECTION'S RULE AND IT IS NOT. A locked COLLECTABLE is shown
     because you can read what it is and what it costs — that is a reason to keep playing. A
     fragment is deliberately unnamed and unhinted ([[fragment-ledger]]), so an empty shelf is
     six blanks with no lead: all of the chore and none of the pull.
     ⚠ So the shelf appears the moment you hold ONE, which is also the first moment the word
     "fragment" means anything to you — you just found one, and it told you so. */
  if (!n) return;

  var h = '<h2 class="dsr-h">Fragments</h2><div class="frag-shelf">';
  /* Walk the TARGET, not the slot list: three of the six do not exist yet, and a shelf that
     is six sockets long from the first day tells the truth about the journey. Nate, on the
     three that are unbuilt: "We can leave PJCC as unattainable for now." */
  for (var i = 0; i < target; i++) {
    var s = slots[i] || null;
    var got = s && held[s.id];
    /* ⛑ THE DEED IS PRINTED UNDER THE NAME — 2026-08-26 (Nate: "Make sure the fragments
       display what they did to unlock them on the ledger"). It replaces the `title=`
       tooltip, which was hover-only and therefore invisible to him: he is on iOS, and a
       tooltip is not a thing you can read on a phone ([[hover-is-three-inputs]]).
       ⚠ `how` IS ONLY READ WHEN `got`, exactly like `nm`. An unfound fragment's deed is a
       walkthrough — printing it turns the shelf into the checklist the ledger refuses to be.
       ⚠ ESCAPED, because these strings end up in innerHTML. They are literals in
       pjcc-fragments.js today and nothing here has been near a text field, but the shelf
       should not be the place that assumption first gets tested. */
    var esc = function (t) {
      return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    };
    h += '<div class="frag-slot' + (got ? ' got' : '') + '">' +
         '<span class="frag-mark" aria-hidden="true">' + (got ? '✦' : '') + '</span>' +
         '<span class="frag-name">' + (got ? esc(s.nm) : '—') + '</span>' +
         (got && s.how ? '<span class="frag-how">' + esc(s.how) + '</span>' : '') +
         '</div>';
  }
  h += '</div>';
  h += '<p class="frag-line">' +
       (n >= target
         ? '<b>All ' + target + '.</b> The signposts are back — the world shows itself again.'
         : '<b>' + n + ' of ' + target + '.</b> Keep looking. There are more out there.') +
       '</p>';
  mount.innerHTML = h;
  }
})();
</script>

<script src="{{ '/assets/js/pjcc-config.js' | relative_url }}"></script>
<script src="{{ '/assets/js/pjcc-profile.js' | relative_url }}"></script>
{%- comment -%} The companion is DRAWN now (2026-07-28) — pjcc-pet-art.js must load
     BEFORE the two modules that ask it for an animal, or both fall back to the old
     emoji with no error anywhere. {%- endcomment -%}
<script src="{{ '/assets/js/pjcc-pet-art.js' | relative_url }}"></script>
{%- comment -%} …and the PERSON is drawn too since 2026-08-03, for the same reason and by
     the same rule: pjcc-face-art.js must load BEFORE pjcc-creator.js or the Forge falls
     back to an emoji with no error anywhere. It is already loaded site-wide by
     default.html; this line is here so the ORDER on this page is explicit rather than
     inherited, which is the thing that quietly stops being true. {%- endcomment -%}
<script src="{{ '/assets/js/pjcc-face-art.js' | relative_url }}"></script>
<script src="{{ '/assets/js/pjcc-companion.js' | relative_url }}"></script>
<script src="{{ '/assets/js/pjcc-creator.js' | relative_url }}"></script>
{%- comment -%} The player card (2026-08-19) — this page opens it from "Players You Follow",
     the same module and the same card the leaderboards and the Park Tables open. It has to
     be here or every row in that panel is a button that does nothing. pjcc-pet-art.js is
     already above, which is the dependency the card's Companion section needs.
     {%- endcomment -%}
<script src="{{ '/assets/js/pjcc-gift.js' | relative_url }}"></script>
{%- comment -%} THE BOARD YOU BUILT (2026-09-05) — Checker Town's sixteen squares, arranged
     however you stood them, drawn small under The Journey. ⚠ pjcc-pieces.js first: the banner
     asks it for the glyphs and falls back to plain discs without it, which is a picture of
     the right board in the wrong hand. ⚠ It removes its own block when you have won nothing,
     so this page gains nothing until it means something. {%- endcomment -%}
<script src="{{ '/assets/js/pjcc-pieces.js' | relative_url }}"></script>
<script src="{{ '/assets/js/pjcc-banner.js' | relative_url }}"></script>
<script>
/* The Identity Forge card — renders instantly for everyone (guest, offline, or
   signed-in); re-renders when the account loads so it can prefer your synced look. */
(function () {
  var mount = document.getElementById('forge-mount');
  if (!mount || !window.PJCCForge) return;
  PJCCForge.renderCard(mount);
  if (window.PJCC && PJCC.ready) PJCC.ready.then(function () { PJCCForge.renderCard(mount); });
})();
</script>

<script>
/* Operative profile — loads with your account (separate from the instant strip above). */
(function () {
  var el = document.getElementById('dossier-body');
  var top = document.getElementById('dsr-top');   // the unified identity slot (upgrades in place)
  function setTop(html) { if (top) top.innerHTML = html; }
  var GAMES = {
    'the-gauntlet': ['The Gauntlet', 'cleared'], 'clearance-delta': ['Clearance: DELTA', 'score'],
    'notation-run': ['Notation Blitz', 'score'], 'notation-accuracy': ['Notation · Timing', 'precision'], 'fork-in-the-road': ['Fork in the Road', 'solved'],
    'sand-mine-depths': ['Sand Mine Depths', 'points'], 'pirc-protocol': ['Tabiya', 'flawless'],
    'shogi-island': ['Shogi Island', 'solved'], 'reading-room': ['The Reading Room', 'score'],
    'blindfold': ['Blindfold Puzzles', 'solved'], 'tower-defense': ['Siege on Chess City', 'score'],
    'siege-endless': ['Siege · Endless', 'wave'], 'sky-run': ['Sky Run', 'score'], 'dungeon': ['Princess Dungeon', 'floors']
  };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function render() {
    if (!PJCC.enabled) { setTop('<p class="cc-greet">The player network is offline — your local bests still count toward the missions above.</p>'); el.innerHTML = ''; return; }
    var user = PJCC.currentUser();
    var prof = PJCC.getProfile();
    if (!user) return renderLogin();
    if (!prof) return renderClaim();
    renderDossier(prof);
  }

  function renderLogin() {
    setTop('<p class="cc-greet">Build your look below, or <a href="#dsr-login">sign in</a> to sync your profile across every device.</p>');
    el.innerHTML =
      '<div class="dsr-card"><h2 class="dsr-h">Sign In</h2>' +
      '<p class="pjcc-sub">Enter your email and we will send a login link and a 6-digit code. Your handle, avatar and credits follow you.</p>' +
      '<div class="ml-form"><input id="dsr-email" type="email" class="pjcc-input" aria-label="Email address" placeholder="you@email.com"><button id="dsr-login" class="pjcc-btn">Send login link</button></div>' +
      '<p id="dsr-msg" class="pjcc-sub"></p></div>';
    document.getElementById('dsr-login').onclick = function () {
      var email = document.getElementById('dsr-email').value.trim();
      if (!email) return;
      var btn = document.getElementById('dsr-login');
      if (btn.disabled) return;                       // one email per click, not per tap-tap
      btn.disabled = true; btn.textContent = 'Sending…';
      PJCC.signInMagic(email).then(function () {
        renderCode(email);
      }).catch(function () {
        btn.disabled = false; btn.textContent = 'Send login link';
      });
    };
  }

  // The code path exists for the installed app: a tapped link always opens Safari,
  // which signs in the browser and leaves the app signed out.
  function renderCode(email) {
    setTop('<p class="cc-greet">Link sent — tap it, or type the code below to sign in right here.</p>');
    el.innerHTML =
      '<div class="dsr-card"><h2 class="dsr-h">Enter Your Code</h2>' +
      '<p class="pjcc-sub">We sent <strong>' + esc(email) + '</strong> a login link and a code. Either one works.</p>' +
      '<div class="ml-form"><input id="dsr-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" class="pjcc-input" aria-label="Sign-in code" placeholder="code"><button id="dsr-verify" class="pjcc-btn">Sign in</button></div>' +
      '<p id="dsr-msg" class="pjcc-sub"></p></div>';
    document.getElementById('dsr-verify').onclick = function () {
      var code = document.getElementById('dsr-code').value.trim();
      var btn = document.getElementById('dsr-verify');
      if (!code || btn.disabled) return;
      btn.disabled = true; btn.textContent = 'Checking…';
      // Promise.resolve() so a SYNCHRONOUS throw is caught as well — a stale cached
      // pjcc-profile.js has no verifyCode, and that used to freeze the button.
      Promise.resolve().then(function () {
        return PJCC.verifyCode(email, code);
      }).then(render).catch(function (e) {
        btn.disabled = false; btn.textContent = 'Sign in';
        document.getElementById('dsr-msg').textContent =
          !PJCC.verifyCode ? 'Close and reopen the app to update, then try again.'
          : (e && e.message === 'bad code') ? 'Type the whole code from the email.'
          : 'That code did not work — check it, or send a new one.';
      });
    };
  }

  function renderClaim() {
    setTop('<p class="cc-greet">Signed in — one last step: choose your handle below.</p>');
    el.innerHTML =
      '<div class="dsr-card"><h2 class="dsr-h">Choose Your Handle</h2>' +
      '<div class="ml-form"><input id="dsr-name" type="text" maxlength="24" class="pjcc-input" placeholder="handle"><button id="dsr-claim" class="pjcc-btn">Claim</button></div>' +
      '<p id="dsr-claim-msg" class="pjcc-sub"></p></div>';
    document.getElementById('dsr-claim').onclick = function () {
      var name = document.getElementById('dsr-name').value.trim();
      if (!name) return;
      PJCC.claimCodename(name).then(render).catch(function (e) {
        document.getElementById('dsr-claim-msg').textContent =
          (e && e.message === 'codename taken') ? 'That handle is taken — try another.' : 'Could not claim — try again.';
      });
    };
  }

  async function renderDossier(prof) {
    var credits = prof.credits || 0;
    var rank = PJCC.rankFor(credits);
    var next = PJCC.nextRank(credits);
    var stats = await PJCC.myStats();
    var totalPlays = stats.reduce(function (a, s) { return a + (s.plays || 0); }, 0);
    var title = PJCC.titleLabel(prof);
    var lvl = PJCC.companionLevel(totalPlays);
    var theme = PJCC.themeFor(prof);

    // The identity HEADER rises to the top slot (upgrading the greeting in place);
    // everything below is the record, which flows inline in the one dossier.
    // ONE header carries the whole identity now: who you are, your rank, your credits,
    // your level AND your progress to the next one. The XP bar used to be a separate
    // block below, next to a separate pet-mood card, under a separate streak flame —
    // four cards to say "here's you".
    var xpPct = lvl.span ? Math.round(lvl.into / lvl.span * 100) : 100;
    var stk = PJCC.streakInfo();
    var streakChip = stk.current > 0
      ? '<span class="dsr-streak" title="Any game you play keeps the flame. Longest run: ' + stk.best + ' days.">🔥 ' + stk.current + 'd</span>'
      : '';
    /* ONE BOX (2026-07-27, Nate: "It's odd with the two boxes and same picture… combine
       and condense. I like the customize function. We don't need the second box.").
       These account facts used to be a whole second card, .dsr-head, stacked above the
       identity forge card and carrying a SECOND avatar of the same person. They're now
       painted INTO the forge card through PJCCForge.setAccountBlock, which re-runs on
       every card render — so an edit in the forge can't wipe them. */
    /* ── ONE LADDER, SAID ONCE (2026-08-03, priority #3) ─────────────────────────────
       This line used to print the CREDIT rank ("Delta Clearance") while a real chess
       rating sat unmentioned on the same profile — two ladders, one word, and the
       stronger player wearing the lower rung. It prints CLEARANCE now: what your rating
       earns you, floored by what your credits already earned you, so the number can only
       ever have gone up for anyone reading this. The rating itself is named beside it,
       because a rung with no number behind it is a mood, not a measurement. */
    var cl = PJCC.clearance ? PJCC.clearance(prof) : null;
    var clLine = cl
      ? '<span class="pjcc-pip pip-' + cl.level + '" title="' + esc(cl.hint || cl.name) + '">' + cl.pip + '</span> ' + esc(cl.name) +
        (cl.rating ? ' <span class="dsr-dim">· PJCC rating ' + cl.rating + '</span>' : '')
      : esc(rank.name);
    var accountHtml =
      '<div class="dsr-rank">Lv ' + lvl.level + ' · ' + clLine + ' · <span class="pjcc-credits">' + credits + ' credits</span> ' + streakChip + '</div>' +
      '<div class="dsr-xp" title="' + (lvl.next ? ((lvl.span - lvl.into) + ' more rounds to Lv ' + (lvl.level + 1)) : 'Max level') + '"><div class="dsr-xp-fill" style="width:' + xpPct + '%"></div></div>' +
      '<div class="pjcc-sub">' + (lvl.next ? ((lvl.span - lvl.into) + ' more rounds to Lv ' + (lvl.level + 1)) : 'Max level — top dog of the board.') + '</div>' +
      '<div class="dsr-acts">' +
        '<button class="pjcc-btn" id="dsr-share">📸 Share card</button>' +
        '<a class="pjcc-trophy" href="/shopkeeper/">🛒 Shopkeeper</a>' +
        // 2026-08-03: the case goes next to the shop, because "what have I got" and "what
        // is there to get" are the same trip.
        '<a class="pjcc-trophy" href="/collection/">🗃 Collection</a>' +
        // 2026-07-28 (Nate): the altar belongs beside the credit count — this page and the
        // leaderboards are the two places a player actually sees the number.
        '<a class="pjcc-trophy" href="/the-gambit/">♟ The Gambit</a>' +
        '<a class="pjcc-trophy" href="/leaderboards/">🏆 Leaderboards</a>' +
        '<button class="pjcc-btn-ghost" id="dsr-out">Sign out</button>' +
      '</div>';
    function paintAccount(slot) {
      if (!slot) return;
      slot.innerHTML = accountHtml;
      var sb = slot.querySelector('#dsr-share');
      if (sb) sb.onclick = function () { shareCard(prof, rank, lvl, credits, theme); };
      var ob = slot.querySelector('#dsr-out');
      if (ob) ob.onclick = function () { PJCC.signOut().then(function () { location.reload(); }); };
    }
    if (window.PJCCForge && PJCCForge.setAccountBlock) PJCCForge.setAccountBlock(paintAccount);

    // WHERE YOU ARE — one block, not two. The Gauntlet floor used to be its own module
    // up in the command strip; it belongs here, beside the map, because it's the same
    // question. Read from the game's own save, so it's right even signed out.
    var GNAMES = ['The Checker Town Open Champion','The Sand-Mine Foreman','The Tidecaller','The Shogi Sentinel','The City Gatekeeper','The Auditor','The Enforcer','The Vice President','The Heir Apparent','The CEO'];
    var gprog = {}; try { gprog = JSON.parse(localStorage.getItem('pjcc.gauntlet.v2')) || {}; } catch (e) {}
    var gbeaten = gprog.beaten || {}, gcur = GNAMES.length;
    for (var gj = 0; gj < GNAMES.length; gj++) { if (!gbeaten[gj]) { gcur = gj; break; } }
    var climbLine = (gcur >= GNAMES.length)
      ? '<b>Crowned</b> — all ten floors cleared 👑'
      : 'The Gauntlet · <b>Floor ' + (gcur + 1) + ' of 10</b> — ' + esc(GNAMES[gcur]) + ' next';

    // THE MAP IS GONE (2026-08-04, Nate: "Scrap the Journey map and the little character
    // by it"). The heading stays and now belongs to the two rows below it — the Gauntlet
    // climb and the puzzle rating — which are the same question answered with numbers
    // instead of a diagram, and were always the part with a brag in them.
    var html = '<h2 class="dsr-h">The Journey</h2>', journeyShown = 0;
    // ⛑ the Gauntlet is locked (his 12-09): the climb stands here, hidden (his 12-14), leading nowhere
    html += '<div class="dsr-climb is-locked" aria-disabled="true">' +
      '<span class="dsr-climb-glyph">♛</span><span>' + climbLine + '</span><span class="dsr-climb-go">&#128274;</span></div>';

    /* ── THE PUZZLE RATING (2026-08-03, priority #2) ────────────────────────────────
       "'rated 1240 puzzles' is a far better brag than 'step 340'." So it sits right
       under the climb, in the same shape, as a second road with its own number.
       Read through PJCC.puzzleRating() rather than off the profile, because the rating
       is LOCAL-FIRST — a signed-in player who has done all their solving on this device
       and never had the migration run still has a real number, and that number is the
       true one. Hidden entirely at zero solves: an untouched meter is a chore. */
    try {
      var pz = PJCC.puzzleRating ? PJCC.puzzleRating() : null;
      if (pz && pz.solved > 0) {
        journeyShown++;
        html += '<a class="dsr-climb" href="/games/fork-in-the-road/">' +
          '<span class="dsr-climb-glyph">♟</span><span>Puzzles · <b>rated ' + pz.rating + '</b>' +
          ' — ' + pz.solved + ' solved' + (pz.peak > pz.rating ? ' · peak ' + pz.peak : '') + '</span>' +
          '<span class="dsr-climb-go">▸</span></a>';
      }
    } catch (e) {}

    /* ── YOUR BOOK (2026-09-01, his idea #7: "the repertoire is a possession") ────────
       A third road in the same shape as the two above it: a glyph, a brag with a number in
       it, and a way back to the room. The Opening Trainer writes `pjcc.trainer.book.v1` and
       pjcc-profile.js merges the account copy into it on arrival, so this reads LOCAL and is
       still right on a phone that has never opened the trainer.

       ⚠⚠ IT NAMES NO LINE AND NO OPPONENT, AND THAT IS A DELIBERATE LIMIT. The book stores a
       variation ID and an elo; turning either into "the Austrian, held against Expert" means
       a copy of the variation names and the level names living on THIS page, and a copied
       list is a list that goes stale the day a line is renamed ([[dead-game-links-trap]] —
       and the Lion Variation was renamed eight days ago). The elo is a real number that
       cannot drift, so the Dossier brags with numbers and the TRAINER'S OWN CARDS carry the
       named version, where the book module is already loaded.
       ⚠ HIDDEN AT ZERO, exactly like the puzzle rating directly above — an untouched meter
       is a chore, and a row reading "0 of 6" is an accusation.
       ⚠ Read through PJCC.trainerBook() rather than reaching into localStorage here, so the
       key is spelled in exactly one file. */
    try {
      var bk = PJCC.trainerBook ? PJCC.trainerBook() : {};
      var bKnown = 0, bHeld = 0, bTop = 0, bid;
      for (bid in bk) {
        if (!bk.hasOwnProperty(bid) || !bk[bid]) continue;
        /* ⚠ THE BLACK HALF ONLY. `wKnown`/`wHeld` are the same six lines from the White
           chair, which came out on 2026-09-01 the same day it shipped. Nothing writes them
           now; the fields stay because a mark somebody earned in the hours it existed is
           still theirs, and because the anti-Pirc room will want the shape. Counting them
           here would double a repertoire nobody doubled. */
        if (bk[bid].known) bKnown++;
        if (bk[bid].held) { bHeld++; if (bk[bid].held > bTop) bTop = bk[bid].held; }
      }
      if (bKnown > 0) {
        var bLine = 'Your Book · <b>' + bKnown + ' line' + (bKnown === 1 ? '' : 's') + ' learned</b>' +
          (bHeld ? ' · <b>' + bHeld + ' held</b>, best against ' + bTop : '');
        html += '<div class="dsr-climb is-locked" aria-disabled="true">' +
          '<span class="dsr-climb-glyph">📖</span><span>' + bLine + '</span>' +
          '<span class="dsr-climb-go">&#128274;</span></div>';
      }
    } catch (e) {}

    /* ── THE BOARD YOU BUILT (2026-09-05, off-the-wall #3) ─────────────────────
       A third road under The Journey, and the only one of the three with a picture: every
       piece you have taken off somebody, standing where you stood it in the Assembly.
       ⚠⚠ IT IS DRAWN AFTER THE HTML LANDS, not built into this string — it is a canvas, so
       the element has to exist before anything can paint on it. The mount removes its own
       block when the board is empty, so a player who has never opened the town sees no
       change to this page at all. [[declutter-north-star]] */
    var boardRows = [];
    try { boardRows = (window.PJCC && PJCC.townBoard) ? PJCC.townBoard() : []; } catch (e) { boardRows = []; }
    if (boardRows.length) {
      journeyShown++;
      html += '<div class="dsr-board"><p class="dsr-board-cap">Your board — <b>' +
        boardRows.length + ' of 16</b>, where you stood them</p>' +
        '<div id="dsr-board-mount"></div></div>';
    }

    // a locked row is hidden, so with no other row the heading would stand over nothing
    if (!journeyShown) html = html.replace('<h2 class="dsr-h">The Journey</h2>', '');
    html += '<h2 class="dsr-h">Achievements</h2><div class="dsr-ach-grid">';
    PJCC.earnedAchievements(prof, stats).forEach(function (a) {
      html += '<div class="dsr-ach ' + (a.earned ? 'got' : 'locked') + '">' +
        '<div class="dsr-ach-icon">' + a.icon + '</div><div class="dsr-ach-label">' + esc(a.label) + '</div>' +
        '<div class="dsr-ach-desc">' + esc(a.desc) + '</div></div>';
    });
    html += '</div>';


    /* SERVICE RECORD — folded shut by default (2026-07-13, Nate: "can we make the service
       record section collapse and expand? Default Collapse? I'm trying to cut down on all
       the noise").

       It's the right one to fold. Everything else on this dossier answers "who am I / where
       am I / what's next" — questions you have every visit. The service record answers "what
       have I already done", which you look up occasionally and deliberately. And it's the one
       block that GROWS: every new game you touch adds a row, so the page gets noisier the
       more you play it, which is exactly backwards. Folded, the summary still carries the
       headline (how many games are logged) — so it isn't hiding anything, it's just not
       reciting it.

       Condensed 2026-07-12: only games you've actually PLAYED, one tight row each
       (name · runs · best · a ✓ when you've passed the creator's ghost). */
    var played = Object.keys(GAMES).filter(function (key) {
      return stats.filter(function (x) { return x.game === key; })[0];
    });
    html += '<details class="dsr-fold"><summary class="dsr-fold-sum">' +
      '<span class="dsr-fold-t">Service record</span>' +
      '<span class="dsr-fold-hint">' + (played.length
        ? played.length + (played.length === 1 ? ' game logged' : ' games logged') + ' · 👻 = beat the creator'
        : 'nothing logged yet') +
      '</span></summary><div class="dsr-fold-body">';
    if (!played.length) {
      html += '<p class="lb-empty">No missions logged yet — play anything and your record starts here.</p>';
    } else {
      html += '<table class="lb-table"><tbody>';
      played.forEach(function (key) {
        var s = stats.filter(function (x) { return x.game === key; })[0];
        var g = PJCC.vsGhost(key, s.best_score);
        var ghost = (g && g.beat) ? ' <span class="dsr-ghost beat">✓👻</span>' : '';
        html += '<tr><td class="lb-name">' + esc(GAMES[key][0]) + '</td>' +
          '<td class="pjcc-sub">' + s.plays + ' runs</td>' +
          '<td class="lb-score">' + s.best_score + ' ' + GAMES[key][1] + ghost + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div></details>';

    /* ══ NIGHTS YOU WERE HERE FOR — 2026-08-20 ═════════════════════════════════
       Wave 1 of the rare-sky events. Nate: *"the night mints a dated line — 'You were in
       Checker Town for the eclipse of [date].'"* A record, not a reward.

       ⚠ THE LEDGER IS WRITTEN SOMEWHERE ELSE, ON EVERY PAGE (assets/js/pjcc-sky-log.js,
       loaded from town-weather.html). This panel only READS it. That split is the feature:
       you might spend the aurora night in the arcade and never open this page until March.

       ⚠ ABSENT WHEN EMPTY, like the follows panel below and for the same reason — a
       heading that says "Nights You Were Here For" over nothing at all reads as something
       broken, on a site where the honest answer is "there has not been one yet". Rare
       events are rare; almost everybody's list is empty for weeks.

       ⚠ IT IS LOCAL, so it does not need the account and does not wait on a migration.
       That is written up in the module. */
    (function () {
      var log = window.PJCCSkyLog;
      if (!log) return;
      var seen = [];
      try { seen = log.entries() || []; } catch (e) { return; }
      if (!seen.length) return;
      /* newest first — the ledger is stored oldest-first so it can be capped from the front */
      var rows = seen.slice().reverse().slice(0, 12).map(function (e) {
        var when = e.d;
        try {
          var d = new Date(e.d + 'T12:00:00Z');
          when = d.toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
        } catch (x) {}
        return '<tr><td class="lb-name">' + esc(log.label(e.k)) + '</td>' +
               '<td class="lb-score">' + esc(when) + '</td></tr>';
      }).join('');
      html += '<details class="dsr-fold"><summary class="dsr-fold-sum">' +
        '<span class="dsr-fold-t">Nights You Were Here For</span>' +
        '<span class="dsr-fold-hint">' + seen.length +
        (seen.length === 1 ? ' rare sky' : ' rare skies') + ' over Checker Town</span>' +
        '</summary><div class="dsr-fold-body">' +
        '<table class="lb-table"><tbody>' + rows + '</tbody></table>' +
        '</div></details>';
    })();

    /* ── PLAYERS YOU FOLLOW (2026-08-19) ────────────────────────────────────────────
       The payoff for the Follow button on a player card: the place you go to find those
       people again. Each row re-opens their card, so this panel owns no rendering of its
       own beyond a face and a name.

       ⚠ THE WHOLE SECTION IS ABSENT UNTIL THE MIGRATION IS RUN — `followsEnabled()` is the
       same once-per-session probe the gift uses, and an empty panel headed "Players You
       Follow" on a site where following is impossible is worse than no panel.
       ⚠ AND ABSENT WHEN THE LIST IS EMPTY, which is the ordinary state for almost everyone
       for a long time. A heading over "nobody yet" is the arcade's own Hall of Fame
       mistake — a trophy case advertising an empty room. It appears when it has something
       in it and not before. */
    var followsOn = false, follows = [];
    try {
      followsOn = await PJCC.followsEnabled();
      if (followsOn) follows = await PJCC.following();
    } catch (e) {}
    if (followsOn && follows.length) {
      html += '<h2 class="dsr-h">Players You Follow</h2>' +
        '<p class="pjcc-sub">Your list, private to you. Tap anyone to open their card.</p>' +
        '<div class="dsr-follows">' +
        follows.map(function (f) {
          var face = PJCC.avatarMarkup ? PJCC.avatarMarkup(f) : '';
          return '<button class="dsr-fol" data-card="' + esc(f.codename) + '">' +
                 '<span class="dsr-fol-av" aria-hidden="true">' + face + '</span>' +
                 '<span class="dsr-fol-nm">' + esc(f.codename) + '</span></button>';
        }).join('') +
        '</div>';
    }

    var link = PJCC.inviteLink(prof);
    html += '<h2 class="dsr-h">Invite a Player</h2>' +
      '<p class="pjcc-sub">Share your link — when a friend signs up through it, you each earn 10 credits.</p>' +
      '<div class="dsr-invite"><input id="dsr-invite" class="pjcc-input" readonly value="' + esc(link) + '"><button id="dsr-copy" class="pjcc-btn">Copy</button></div>';

    // The greeting slot empties once you're signed in — the identity card below IS the
    // header now, so leaving a line here would just be a third box saying hello.
    setTop('');
    el.innerHTML = html;   // the record → below the one identity card, one continuous flow
    // the canvas exists now — see the note above the block that made it
    try { if (window.PJCCBanner) PJCCBanner.mount(document.getElementById('dsr-board-mount'), boardRows); }
    catch (e) {}

    // repaint the card so the account strip lands inside it (and re-lands after any edit)
    var forgeMount = document.getElementById('forge-mount');
    if (forgeMount && window.PJCCForge) PJCCForge.renderCard(forgeMount);

    // each followed player re-opens the shared card — this panel renders no bio of its own
    Array.prototype.forEach.call(el.querySelectorAll('[data-card]'), function (b) {
      b.onclick = function () {
        if (window.PJCCGift) PJCCGift.open(b.getAttribute('data-card'));
      };
    });

    var copyBtn = document.getElementById('dsr-copy');
    if (copyBtn) copyBtn.onclick = function () {
      var inp = document.getElementById('dsr-invite'); inp.select();
      try { navigator.clipboard.writeText(inp.value); } catch (e) { document.execCommand('copy'); }
      copyBtn.textContent = 'Copied!'; setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1500);
    };
    // (#dsr-share / #dsr-out live inside the identity card now and are wired by
    //  paintAccount above, which runs on every card render.)
  }

  function shareCard(prof, rank, lvl, credits, theme) {
    var c = document.createElement('canvas'); c.width = 600; c.height = 340;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 600, 340);
    grad.addColorStop(0, '#16181d'); grad.addColorStop(1, '#262a31');
    g.fillStyle = grad; g.fillRect(0, 0, 600, 340);
    g.strokeStyle = theme.accent; g.lineWidth = 6; g.strokeRect(10, 10, 580, 320);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '92px sans-serif'; g.fillText(PJCC.avatarEmoji(prof), 110, 140);
    g.textAlign = 'left';
    g.fillStyle = theme.accent; g.font = 'bold 42px Poppins, system-ui, sans-serif';
    g.fillText(prof.codename, 195, 92);
    var ttl = PJCC.titleLabel(prof);
    g.fillStyle = '#b9c0cb'; g.font = '21px Inter, system-ui, sans-serif';
    g.fillText((ttl ? ttl + ' · ' : '') + rank.name, 195, 132);
    g.fillText('Level ' + lvl.level + ' · ' + lvl.stage, 195, 164);
    g.fillStyle = '#6bffb8'; g.font = 'bold 32px Poppins, system-ui, sans-serif';
    g.fillText(credits + ' credits', 110, 255);
    g.fillStyle = '#8b93a1'; g.font = '16px Inter, system-ui, sans-serif';
    g.fillText('chesswild.com · Princess and the Journey to Chess City', 30, 312);
    c.toBlob(function (blob) {
      if (!blob) return;
      var file = new File([blob], 'pjcc-player.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'My P&JCC player', text: 'Player ' + prof.codename + ' — chesswild.com' }).catch(function () {});
      } else {
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'pjcc-player.png'; a.click();
      }
    }, 'image/png');
  }

  // The Forge's "sign in to sync" line only makes sense while signed OUT —
  // once you're in, it flips to a synced note instead of nagging.
  function syncNote() {
    var el = document.getElementById('forge-sync-state');
    if (!el) return;
    if (PJCC.enabled && PJCC.currentUser()) el.innerHTML = '<span style="color:#6bffb8">✓ Signed in — synced across your devices.</span>';
    else el.innerHTML = 'Saved on this device; <a href="#dossier-body">sign in</a> to carry it across every device.';
  }

  PJCC.onChange(function () { render(); syncNote(); });
  PJCC.ready.then(function () { render(); syncNote(); });
})();
</script>
