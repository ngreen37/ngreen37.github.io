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

<div class="ts-flurry" aria-hidden="true"><b style="--x:9%;--s:5px;--a:.7;--t:17s;--d:-3s;--w:5.3s"></b><b style="--x:13.5%;--s:3px;--a:.55;--t:21s;--d:-12s;--w:6.1s"></b><b style="--x:21%;--s:14px;--t:14s;--d:-8s;--w:4.6s"></b><b style="--x:25%;--s:3px;--a:.6;--t:19s;--d:-16s;--w:5.8s"></b><b style="--x:32%;--s:5px;--a:.75;--t:15s;--d:-1s;--w:4.9s"></b><b style="--x:35.5%;--s:8px;--a:.9;--t:13s;--d:-10s;--w:6.6s"></b><b style="--x:41%;--s:3px;--a:.55;--t:22s;--d:-6s;--w:5.2s"></b><b style="--x:48%;--s:5px;--a:.75;--t:16s;--d:-14s;--w:4.4s"></b><b style="--x:51.5%;--s:12px;--t:14s;--d:-4s;--w:6.3s"></b><b style="--x:58%;--s:3px;--a:.6;--t:20s;--d:-18s;--w:5.6s"></b><b style="--x:61%;--s:5px;--a:.75;--t:17s;--d:-9s;--w:4.7s"></b><b style="--x:68%;--s:8px;--a:.9;--t:12s;--d:-2s;--w:6.9s"></b><b style="--x:71.5%;--s:3px;--a:.55;--t:21s;--d:-13s;--w:5.1s"></b><b style="--x:77%;--s:5px;--a:.75;--t:15s;--d:-7s;--w:4.3s"></b><b style="--x:83%;--s:15px;--t:18s;--d:-15s;--w:6.2s"></b><b style="--x:86%;--s:3px;--a:.6;--t:19s;--d:-5s;--w:5.5s"></b><b style="--x:93%;--s:5px;--a:.7;--t:16s;--d:-11s;--w:4.8s"></b><b style="--x:44%;--s:3px;--a:.5;--t:23s;--d:-20s;--w:6.4s"></b></div>

<style>
/* ── THE TITLE SCREEN — the charcoal is theme-hall's (the drawer's), so the front door and the rooms are one family.
   Its three doors are `.ts-menu` in _pjcc-25-front-door.scss: the 404 has the same three. ── */
body.title-screen main.page-content { padding-top: 0; padding-bottom: 0; }
body.title-screen main.page-content > .wrapper { position: relative; isolation: isolate; box-sizing: border-box;
  max-width: none; margin: 0; padding: 48px 20px; min-height: calc(100svh - 59px); overflow: hidden;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px;
  background: #101216; text-align: center; }
body.title-screen main.page-content > .wrapper::before,
body.title-screen main.page-content > .wrapper::after { content: ""; position: absolute; inset: 0; z-index: -2; pointer-events: none; }
body.title-screen main.page-content > .wrapper::before { background: url(/assets/images/board/board-3d-1080.webp) 50% 64% / cover no-repeat; opacity: 0.55; }
body.title-screen main.page-content > .wrapper::after { background: radial-gradient(ellipse 58% 72% at 50% 44%,
  rgba(16, 18, 22, 0.25) 0%, rgba(16, 18, 22, 0.84) 64%, #101216 100%); }

body.title-screen .page-head-out { display: flex; justify-content: center; margin: 0; }
body.title-screen .page-title-out { margin: 0; font-family: 'Poppins', 'Poppins Fallback', sans-serif; font-weight: 800; line-height: 1;
  font-size: clamp(52px, 6.2vw, 118px); color: #ffffff; text-shadow: 0 6px 30px rgba(0, 0, 0, 0.6); }
body.title-screen .page-card { width: min(470px, 100%); margin: 0; padding: 0; background: none; border: 0;
  border-radius: 0; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
body.title-screen .page-body { line-height: 1.3; }

body.title-screen .page-note-out { margin: 4px 0 0; color: #e3e6ec; font-size: 14px; font-weight: 600;
  letter-spacing: 0.14em; text-transform: uppercase; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.7); }

/* the weather that falls over the page keeps the old front door's half strength */
body.title-screen .town-weather-glass, body.title-screen .town-weather-overlay { opacity: 0.5; }
/* ⭐ his 12-26 ("…still show up on all pages"): on a meteor or aurora night, and through an eclipse, the top of the screen
   opens onto the sky over his board, and the doors stand where every page has them. ⚠ A rule here that covers the sky or
   hides a door on those nights takes the rare sky off the front door. */
html.sky-night.meteor-night body.title-screen main.page-content > .wrapper,
html.sky-night.aurora-night body.title-screen main.page-content > .wrapper,
html.eclipse.sky-day body.title-screen main.page-content > .wrapper { background: linear-gradient(180deg, transparent 8%, #101216 60%); }
html.sky-night.meteor-night body.title-screen main.page-content > .wrapper::before,
html.sky-night.meteor-night body.title-screen main.page-content > .wrapper::after,
html.sky-night.aurora-night body.title-screen main.page-content > .wrapper::before,
html.sky-night.aurora-night body.title-screen main.page-content > .wrapper::after,
html.eclipse.sky-day body.title-screen main.page-content > .wrapper::before,
html.eclipse.sky-day body.title-screen main.page-content > .wrapper::after {
  -webkit-mask-image: linear-gradient(180deg, transparent 8%, #000 60%); mask-image: linear-gradient(180deg, transparent 8%, #000 60%); }

/* ❄ DECEMBER (his 12-25: "for the home page, maybe just a subtle nod"): a few flakes over his board, above the vignette
   (z -1 over the art and vignette's -2), under the doors. Compositor-only: on a December flurry the front door runs no
   snow engine (pjcc-weather.js). Every 6th flake is a crystal. ⚠ Gated on `town-snow` as well: a rare night (eclipse,
   meteors) or a ?wx= preview is clear, and the door snows only when the site does. */
.ts-flurry { display: none; }
html.christmas.town-snow body.title-screen .ts-flurry { display: block; position: absolute; inset: 0; z-index: -1; overflow: hidden;
  pointer-events: none; }
.ts-flurry b { position: absolute; top: -16px; left: var(--x); width: var(--s); height: var(--s); border-radius: 50%;
  background: rgba(255, 255, 255, var(--a)); opacity: 0;
  animation: ts-flurry-fall var(--t) linear var(--d) infinite, ts-flurry-sway var(--w) ease-in-out var(--d) infinite alternate; }
.ts-flurry b:nth-child(6n+3) { border-radius: 0; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='-10 -10 20 20' fill='none' stroke='%23fff' stroke-opacity='.85' stroke-width='1.4' stroke-linecap='round'%3E%3Cg id='a'%3E%3Cpath d='M0-9V9M-2.6-6.8 0-4.6 2.6-6.8M-2.6 6.8 0 4.6 2.6 6.8'/%3E%3C/g%3E%3Cuse href='%23a' transform='rotate(60)'/%3E%3Cuse href='%23a' transform='rotate(120)'/%3E%3C/svg%3E") center / contain no-repeat; }
@keyframes ts-flurry-fall { 0% { translate: 0 0; opacity: 0; } 8%, 86% { opacity: 1; } 100% { translate: 0 calc(100svh + 20px); opacity: 0; } }
@keyframes ts-flurry-sway { from { transform: translateX(-8px); } to { transform: translateX(8px); } }
html.christmas.town-snow.reduce-flourish body.title-screen .ts-flurry { display: none; }
@media (prefers-reduced-motion: reduce) { html.christmas.town-snow body.title-screen .ts-flurry { display: none; } }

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
