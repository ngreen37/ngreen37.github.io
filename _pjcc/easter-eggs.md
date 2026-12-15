# Easter Eggs — ngreen37.github.io

All hidden features, secrets, and interactive surprises across the McPuppy Studios / PJCC website.

---

## Keyboard Secrets

### Chess Notation Sequences
Type any of these sequences anywhere on the site (outside an input field) to trigger a chess toast notification and a procedural "piece click" sound:

| Sequence | Toast Message | Extra Effect |
|----------|--------------|--------------|
| `e4` | "The first move. Every great journey starts here." | — |
| `Nf3` | "Pattern recognized. The knight knows the way." | — |
| `d4` | "The Queen's pawn. Solid. Methodical. Like building a website." | — |
| `O-O` | "Castled. Sometimes you protect what matters most." | — |
| `Ke2` | "The king walks forward. Brave. Unusual. Keep going." | — |
| `h4` | "A flank attack. Nobody expects it. Neither did Princess." | — |
| `Qd5` (first time) | "An aggressive queen. She's going somewhere. → /classified/" | Marks `frag_qd5` in localStorage |
| `Qd5` (second time within 30s) | — | Redirects to `/archive/` (Omega clearance page) |

Buffer clears after 1.8 seconds of inactivity or on Escape.

### The hidden boards *(2026-08-03)*
**Where:** two of them, one on `/pjcc/` and one on `/games/`. Nate: *"random chess boards
hidden everywhere — but only like two to start."*

A **13px checkerboard** sits at the end of a line of text. Click it and it expands into a
real board with a real position; solve it and it hands you a collectable and offers the
Puzzle Room. It never navigates for you.

| Board | Page | Position | The move | Marks |
|---|---|---|---|---|
| The park | `/pjcc/` | `6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w` | **Qd8#** — a back-rank mate | `frag_board_park` |
| The arcade | `/games/` | `6rk/6pp/8/6N1/8/8/8/7K w` | **Nf7#** — smothered | `frag_board_hall` |

- **Both positions are proved.** Each is the *only* mate in one, verified against the site's
  own perft-verified referee. `npm run test:hidden` re-proves it on every run — a puzzle that
  lies about chess is worse than no puzzle, and an easter egg gets no exemption.
- **The flag IS the reward.** Each `frag_board_*` is the requirement for an EARNED collectable
  (The Finder · The Key), claimed at `/collection/`. Local, so a signed-out stranger keeps the
  find and can claim it whenever they sign in.
- **It moves.** Each page marks three hiding places with `data-hb`; the board takes one of
  them, chosen by the town date — same spot for everyone all day, different tomorrow.
- **Adding a third** is one entry in `BOARDS` (`assets/js/pjcc-hidden-board.js`), one in
  `EARNED` (`pjcc-profile.js`), and three `data-hb` marks on the new host page.

### Konami Code
**Sequence:** ↑ ↑ ↓ ↓ ← → ← → B A

Triggers a full-screen white-to-amber flash and toast: *"CLEARANCE LEVEL: OMEGA — She already knows you're here."*
Marks `frag_konami` in localStorage.

### e8=Q — Promotion (Academy only)
**Sequence:** type `e8=Q` (or `e8=q`) anywhere on `/academy/` outside a text field.

The belt ladder flips from Checker Town purple to Chess City gold (`body.ac-gold`), persists via `pjcc.academy.promotion`, and toggles back if typed again (toggle-off toast: *"Underpromotion. Bold."*). Toggle-on toast: *"e8=Q — PROMOTION. She was always going to rise."* Marks `frag_promotion`. No hint exists anywhere on the site.

---

## Ambient / Random

### The Katakana Pass (PJCC home)
**Trigger:** none — a **15% chance** on each load of the front door (`/` since the 2026-07-21 flip; was `/pjcc/`) (once per session; skipped if you have reduced-motion on, or if the site is already set to Japanese).

A veil fades over the page and every word on it transliterates into katakana — done live by a hand-rolled romaji→kana converter (doubled consonants become ッ, `sh`/`ch` get their own rows, a terminal `n` becomes ン), so it reads as the town's own signage rather than a translation. It holds for three seconds, then fades back to English.

Lives in `_layouts/home.html` as `window.__puri` — call `__puri()` from the console to force it. Marks nothing; it's pure atmosphere. Started at 1%; raised to 15% on 2026-07-12 because Nate kept wanting to see it.

### The Solar Eclipse *(2026-08-09)*
**Trigger:** be on the site between **1pm and 3pm Eastern on a new-moon day** — once every
29.5 days, twelve times a year. Preview it any time with `?eclipse=1` (or `?eclipse=0.4` for
a partial); the preview also forces day + a clear sky, or it would be unreviewable after dark.

The moon crosses the sun, the sky goes out, and around 2pm — for about twenty minutes — there
are **stars in the middle of the afternoon** and the sun is a black disc with a corona. For
those minutes the sun itself is **clickable**, and marks `frag_eclipse`.

⭐ **It is not a random roll.** A solar eclipse can only happen at new moon, and the town clock
has computed the genuine new moon since 2026-07-27 — so the rarest thing the sky does falls
out of arithmetic the site was already doing, and it explains the one night a month the moon
isn't there. The town's forecast is overruled to **clear** for that day, so the event can
never be hidden behind an ordinary cloud deck. (`PJCC_TIME.eclipse()` /
`PJCC_TIME.eclipseDay()`; the look is in `_sass/_pjcc-20-town-sky.scss`.)

⚠ Games have their own sky shell (`pjcc-game-sky.js`) and do **not** show the eclipse yet.

---

## Hidden Pages

### /games/checker-house/ — the Checker Town trial *(2026-12-15)*
Its one door is the flickering "i" in "Works Offline" on the front door (his 12-15; that "i" opened /classified/ until then).
- The Checker House alone, from a new game. Leaving the house ends the trial; Play again starts a fresh one, as often as you like.
- Nothing is kept: the game runs in a sandboxed frame, told `?trial=1`.

### /classified/
The main classified document. Not linked from nav, and since 2026-12-15 no linked page leads in (the front door's "i" went to the trial). Its last door is the "i" in "making" on /pjcc/, which nothing links to.
- Hold-to-reveal redacted passages (hold click/tap on redacted text)
- Access log animates in with fake timestamps, then appends your operative ID after ~1 second
- Random classified stamp appears in a corner on load (CLEARANCE: DELTA, EYES ONLY, etc.)
- Visiting marks `frag_classified` in localStorage

### /archive/
Omega-clearance page. Accessible only via double-Qd5 keyboard sequence.
- Contains 3 deep-lore fragments: "Why the Pieces Really Fell" (005), "Her Real Name" (006 — PJCC-Ω-7), "What Chess City Already Knows" (007)
- Hold-to-reveal on lore passages
- Visiting marks `frag_archive` in localStorage

### /dispatch/
The full post index in amber classified format. Not linked from nav — discoverable by URL only.
- Posts listed as `TX-001`, `TX-002`, etc.
- Visiting marks `frag_dispatch` in localStorage

### /404.html
Custom 404 "Signal Lost" page, in the ChessWild look since 2026-12-14 (his "do numbers five and 6"):
the charcoal room, "We couldn't find that page.", the front door's three doors and a way home.
- Large faint "404" behind the title
- "SIGNAL LOST" glitch title with echo afterimage (the echo is the site's mint now; it was gold)
- Visiting marks `frag_404` in localStorage
- The redacted lore fields, the radar ping and the CRT bursts left with the orange page (restore = `842c358:404.html`)

### /characters/the-queen/ — RETIRED 2026-07-16
The CLEARANCE DENIED page, Princess's `[QUEEN]` trait link, and her Ascension panel were
all removed (Nate: the queen arc "will be revealed a different way"). Restore from git
before the 2026-07-16 removal commit. `frag_queen` keys already minted in visitors'
localStorage still count toward the footer fragment total (the counter reads any `frag_*`).

---

## Fragment System

### Fragment Counter (Footer)
The site footer shows `[X/∞ FRAGMENTS RECOVERED]` if you've discovered any easter eggs.
Each hidden page and key interaction stores a `frag_*` key in `localStorage`. The counter reads all `frag_` keys and shows the total.

### Known Fragment Keys
| Key | Trigger |
|-----|---------|
| `frag_classified` | Visit /classified/ |
| `frag_archive` | Visit /archive/ (double Qd5) |
| `frag_dispatch` | Visit /dispatch/ |
| `frag_404` | Hit a 404 page |
| `frag_qd5` | Type Qd5 (first time) |
| `frag_konami` | Konami code |
| `frag_queen` | RETIRED 2026-07-16 (page + [QUEEN] link removed; old keys still count) |
| `frag_promotion` | Type e8=Q on /academy/ |
| `frag_eclipse` | Click the sun during totality (see The Solar Eclipse) |

---

## Animated / Ambient

### Princess Walker
A ♟ pawn icon walks across the bottom of the screen.
- First walk fires 45 seconds after page load
- Subsequent walks happen every 5–10 minutes (random)
- Subtle vertical bob animation while walking

### Chess Piece Rain
Once per calendar day, chess pieces fall from the top of the screen on the home page.
- Randomized pieces, sizes, speeds, and horizontal positions
- Clears automatically after 4 seconds

### Header Amber Disruption
On the home page, once you scroll past the hero section, the site header enters a "signal disruption" state — a subtle flicker animation signals you've left the surface.

### CRT Glitch (Classified Theme)
Pages using `layout: easter-eggs` (classified, archive, dispatch) get periodic CRT scanline glitch bursts — a brief horizontal-shift distortion every ~24 seconds.

---

## Interactive / On-Page

### Hold-to-Reveal (Classified / Archive)
On `/classified/` and `/archive/`, redacted █████ blocks can be revealed by holding down a click or tap for ~1.2 seconds. Releases the real text underneath.

### Arc Panel Lore Typewriter (Home Page)
Hover over any story arc panel on the home page to trigger a typewriter effect revealing a secret lore line. The text clears when you move away.

### Character Name Glitch
On the home page characters section, hovering a character chip scrambles the name through `A-Z 0-9 ░▒▓` characters, then resolves back to the real name.

### Staggered Character Flip-In (Characters Page)
On the `/characters/` page, character cards fly in one by one with a staggered 130ms delay each, fading and sliding up from slightly below.

### "You've Been Tagged" (Chess City Location)
Visiting the Chess City location page triggers a large red "TAGGED" stamp that slams in at 500ms, holds for ~2 seconds, then fades out.

### Ink Reveal (Location Pages)
Content on location pages (paragraphs, headings, lists) reveals with an ink-wipe animation as you scroll them into view, using IntersectionObserver.

### Broken Link → Signal Lost
A link on `/classified/` labeled **"MORE FRAGMENTS INCOMING"** leads to `/fragments/` — a non-existent page that hits the custom 404.

### The Letter That Flickers (Studio Home)
In the studio-home tagline "A Million Stories to Tell", the **second i in "Million"** shimmers
with the rest — but every few seconds it drops out in bursts, like a radio losing the signal.
Mid-dropout the line reads **"A Mill on Stories to Tell"**, which still parses, so the eye
catches the *meaning* before it finds the door. It is a link straight to `/classified/`.
No tooltip, no hint. (v1 was a flat-gold "shimmerless" letter — too distinct, retuned
2026-07-11. v2 moved the flicker onto the "o" in "Stories" with a proper signal-dropout;
2026-07-13 it moved again, to the "i", for the "Mill on" read.)

### Source Comment (/classified/)
The page source of `/classified/` opens with `<!-- if you're reading this, you're already home -->` —
an echo of the Uncle's Barbados fragment on the same page. View-source only.

### The Awake Rook (Chess City only)
On `/locations/chess-city/`, the white rook (♖) in the footer ribbon has two faint blinking
eyes and a small smile (`.rt-alive`, injected on DOMContentLoaded). Pays off The Whisper —
"pieces with mouths and eyes, watching from behind the gates." Every other page's ribbon is normal.
No label, no explanation, no fragment.

### "…or bribery." (Chess City gate)
After **3+ Gauntlet losses** (`pjcc.gauntlet.v2 → losses`, counted on checkmate or resign), a
scratched graffiti line appears under the entry checkpoint: *"…or bribery." — scratched into the
booth wall.* Only shows while the city is still sealed (no Gauntlet win).

### The Spotted Pawn (The Gauntlet)
The opposition's **e-pawn** carries two faint spots (a small white dog with black spots) —
tracked square-to-square as it moves, gone when captured, promoted, or taken en passant.
Milo: "usually the first one sacrificed, never seems to mind." Zero label, in-game only.

### window.murphysLaw() (site-wide)
A hidden global function. Call it with anything — it always returns `false` and logs
*"...called it!"* (Gerald "Jerry" Murphy's catchphrase). Calling it marks `frag_murphys_law`.

### June 13 — for Princess (site-wide + studio home)
On **June 13** (Princess's real birthday), the footer copyright silently becomes
"© McPuppy Studios **· for Princess**" for that day only, then reverts. Client-side date
check; zero announcement anywhere.

### The Liminal LAST SEEN (dossiers)
Every character's LAST SEEN is a *place* — except two, which are *thresholds*:
- Gerald "Jerry" Murphy: `CHECKER TOWN — THE GATE` (was already in his file)
- Argus: `CHECKER TOWN — THE FRONT DOOR` (the mythological Argus is Odysseus's dog,
  who waited at the threshold for his master's return)
Never explained anywhere. A careful reader pairs them by the em-dash format.

---

## Tools / Widgets

### Chess Clock (Home Page)
Live timer counting up from March 1, 2026 (project start date), updating every second. Format: `Xd HH:MM:SS`.

Milestone badges unlock automatically:
- 30 days: ★ 30 DAYS IN THE GAME
- 60 days: ★ TWO MONTHS DEEP
- 100 days: ★ 100 DAYS
- 180 days: ★ HALF A YEAR
- 365 days: ★ ONE YEAR IN DEVELOPMENT
- 500 days: ★ 500 DAYS — NO SIGNS OF STOPPING

### Chess Puzzle (Chess Lessons Page)
A real tactical position (White Kf1/Qd1 vs Black Kd8/Rd6) is displayed as an interactive 8×8 board.
- The correct answer is **Qd5** (a fork — checks the king, attacks the rook)
- Typing `Qd5` on the keyboard fires the chess notation toast and links to /classified/

### Chess.com Live Stats (Chess Lessons Page)
Fetches live ratings from the chess.com public API for `ngreen37`.
- Displays Daily, Blitz, and Rapid ratings with animated count-up

### Nate's Work Schedule (Narrator Character Page)
A live widget shows what Nate is currently doing based on real-world time and day:
- Weekdays 8am–3pm: CHECKER TOWN ELEMENTARY / TEACHING
- Weekdays 3–5pm: IN TRANSIT / COMMUTING
- Weekdays 5–9pm: HOME — CHECKER TOWN / OFF DUTY
- Weekdays 9pm+: WORKING ON PJCC
- Saturday 2–5pm: CHESS CLUB / PRACTICING
- Sunday: PREPARING FOR THE WEEK

### Time Since Last Post (Blog Page)
Below the post list, a live counter shows how long ago the last blog post was published — "TODAY", "YESTERDAY", or "X DAYS AGO".

### ~~Nav Transition Overlay~~ — REMOVED, and it had already been gone for months
It used to flash "MOVING TO: /path/ — ACCEPTED" on every internal link click. Its JS went
with the gold page-transition stamp in `0333e9c`; the markup and CSS sat in the layout doing
nothing until 2026-08-09, when they were deleted too. **This entry stayed accurate-sounding
for months and cost a real detour** — Nate reported a flicker between pages, and a log that
described a between-pages overlay as live made it the obvious suspect. It wasn't. Keep this
line: a shipped-features log is only useful if it also records what left.

### Random Classified Stamp
On classified-layout pages, a random stamp (CLEARANCE: DELTA, EYES ONLY, CLASSIFIED, etc.) appears in a random corner 1.2 seconds after load, then fades after 2 seconds.

---

## Story / Lore

### Everyone is a Pawn (Characters Page) — *added 2026-07-27*
Every character card shows **♟**, whoever they are. Their real piece is already written down
— Princess ♞, Auston ♜, Kaede ♝, and so on, in each character's own front matter — and the
cards will show it when the series promotes them. Nobody is told this; the payoff is that a
returning reader one day notices Princess isn't a pawn any more. Reveal one by adding their
URL to `promoted_character_urls` in `_config.yml`; the whole mechanic is
`_includes/char-card-piece.html`. Ties to the spine of the show: she rises to Queen.

### World Status Ticker (Home Page)
A live scrolling news ticker at the top of the home page broadcasts fictional Checker Town Bureau of Dispatch headlines — world-building delivered as ambient atmosphere.

### Story Arc Progress Bar (Blog Page)
A visual film strip shows progress through the 8 story chapters plus the locked classified chapter (CHAPTER — 0?), with color-coded status (Backstory / In Development / Upcoming / Classified).

### Draft Post Teaser (Blog Page)
A faded, unclickable "EP. ??" card at the bottom of the post list hints at classified upcoming content.

### Chess City ACCESS DENIED Gate (Chess City Location)
The Chess City location page features a gated section with a disabled red button — "ACCESS DENIED — CLEARANCE INSUFFICIENT."

### stat Counters (Home Page)
Animated count-up for Posts Written, Characters, and Locations — all pull live from Jekyll's `site.posts`, `site.characters`, `site.locations`.

---

*Last updated: July 2026 (the hidden-in-plain-sight batch; + the pawn-promotion card mechanic, 2026-07-27)*
