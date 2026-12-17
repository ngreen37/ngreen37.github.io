---
# ⚠ `layout:` stays pinned: Pages once served `/` from a stale cache entry with an old layout while this key was absent (07-24).
layout: page
permalink: /
title: ChessWild.com
title_outside: true
wordmark: true
# ⛑⛑ The flickering "i" in "Offline" is the only door to the Checker Town trial (his 12-15; from his 08-26 until then it
# opened /classified/, whose door is now the dotless ı in Princess's *anything*). The markup lives here because YAML never meets kramdown; the rules that make
# it a door are at the foot of this page's style block. Move both or neither.
sky_note: 'Free · No Account Required · Works Offl<a class="tg-x" href="/games/checker-house/" tabindex="-1" aria-hidden="true"><i class="tg-x-glyph">i</i></a><i class="sr-only">i</i>ne'
body_class: theme-hall title-screen
tab_title: ChessWild.com — free chess for everyone
description: Free chess for everyone — play a real game, solve a puzzle, or watch a video. Set in the world of Princess and the Journey to Chess City, by McPuppy Studios.
---

{% comment %} THE TITLE SCREEN (his 12-14: "go with layout 1 it looks great"): his board art full-bleed, the lockup, three
     doors, the facts line. The PLAY · SOLVE · WATCH row and the front-door puzzle before it: 08a0580:index.md.
     ⛑ Open rooms only (his 12-13): a locked room never gets a door here (test:style).
     ⚠ No whitespace-control hyphens on this comment: one eats the blank line kramdown needs to start the list. {% endcomment %}

<ul class="ts-menu">
<li><a class="ts-go ts-go--play" href="{{ '/games/park-tables/' | relative_url }}"><i class="cm" data-pc="N" aria-hidden="true">N</i><b>Play Chess</b><span class="ts-k">10 regulars seated</span></a></li>
<li><a class="ts-go" href="{{ '/games/fork-in-the-road/' | relative_url }}"><i class="cm" data-pc="B" aria-hidden="true">B</i><b>Solve</b><span class="ts-k">1,000 puzzles</span></a></li>
<li><a class="ts-go" href="{{ '/watch/' | relative_url }}" data-video-door="*"><i class="cm" data-pc="Q" aria-hidden="true">Q</i><b>Watch</b><span class="ts-k" data-video-door-line>All videos</span></a></li>
</ul>

<style>
/* ── THE TITLE SCREEN — the charcoal is theme-hall's (the drawer's), so the front door and the rooms are one family.
   Its three doors are `.ts-menu` in _pjcc-25-front-door.scss: the 404 has the same three. ── */
body.title-screen main.page-content { padding-top: 0; padding-bottom: 0; }
body.title-screen main.page-content > .wrapper { position: relative; isolation: isolate; box-sizing: border-box;
  max-width: none; margin: 0; padding: 48px 20px; min-height: calc(100svh - 59px); overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px;
  background: #101216; text-align: center; }
body.title-screen main.page-content > .wrapper::before,
body.title-screen main.page-content > .wrapper::after { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none; }
body.title-screen main.page-content > .wrapper::before { background: url(/assets/images/board/board-3d-1080.webp) 50% 64% / cover no-repeat; opacity: 0.55; }
body.title-screen main.page-content > .wrapper::after { background: radial-gradient(ellipse 58% 72% at 50% 44%,
  rgba(16, 18, 22, 0.25) 0%, rgba(16, 18, 22, 0.84) 64%, #101216 100%); }

body.title-screen .page-head-out { display: flex; justify-content: center; margin: 0; }
body.title-screen .page-title-out { margin: 0; font-family: 'Poppins', sans-serif; font-weight: 800; line-height: 1;
  font-size: clamp(52px, 6.2vw, 118px); color: #ffffff; text-shadow: 0 6px 30px rgba(0, 0, 0, 0.6); }
body.title-screen .page-card { width: min(470px, 100%); margin: 0; padding: 0; background: none; border: 0;
  border-radius: 0; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
body.title-screen .page-body { line-height: 1.3; }

body.title-screen .page-note-out { margin: 4px 0 0; color: #e3e6ec; font-size: 14px; font-weight: 600;
  letter-spacing: 0.14em; text-transform: uppercase; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.7); }

/* no open sky on a title screen, so no sky doors over it ("a sky door only over open sky", his 11-27); the weather
   that falls over the page keeps the old front door's half strength */
body.title-screen .ts-sky-door-wrap, body.title-screen .ts-eclipse-wrap { display: none; }
body.title-screen .town-weather-glass, body.title-screen .town-weather-overlay { opacity: 0.5; }

/* the screen ends at the fold: the header is 59px, 55 from 901 to 1200 (its badge ladder), 62 on a phone (measured 12-14) */
@media (min-width: 901px) and (max-width: 1200px) {
  body.title-screen main.page-content > .wrapper { min-height: calc(100svh - 55px); }
}
@media (max-width: 700px) {
  body.title-screen main.page-content > .wrapper { min-height: calc(100svh - 62px); padding: 36px 16px; gap: 20px; }
  /* taller than the screen, so the board's own chesswild.com watermark falls below it */
  body.title-screen main.page-content > .wrapper::before { background-size: auto 116%; background-position: 50% 0; }
  body.title-screen .page-note-out { font-size: 12px; letter-spacing: 0.1em; }
}

/* ⛑⛑ THE FLICKERING "i" (his 08-26) — these rules make the letter a door; without them it is a plain "i" and no door.
   `font-style: inherit` keeps the <i> upright. Hover, reduce-flourish and reduced motion all park it VISIBLE. */
.page-note-out .tg-x, .page-note-out .tg-x-glyph { text-decoration: none; color: inherit;
  -webkit-text-fill-color: inherit; font-style: inherit; }
.page-note-out .tg-x-glyph { animation: tgx-radio 7.5s steps(1, end) infinite; }
.page-note-out .tg-x:hover .tg-x-glyph,
.page-note-out .tg-x:focus .tg-x-glyph { animation: none; opacity: 1; }
html.reduce-flourish .page-note-out .tg-x-glyph { animation: none; opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .page-note-out .tg-x-glyph { animation: none; opacity: 1; }
}
</style>

<script>(function () { if (typeof Image === 'undefined') return; var i = new Image(); i.onerror = function () { document.documentElement.classList.add('no-men'); }; i.src = '/assets/images/pieces/flat.webp'; })();</script>
<script src="{{ '/assets/js/pjcc-video.js' | relative_url }}" data-src="{{ '/assets/data/videos.json' | relative_url }}" defer></script>
