/* ═══════════════════════════════════════════════════════════════════════════════════
 * tests/mobile.check.js — THE PHONE CANNOT SLIDE SIDEWAYS
 *
 * 2026-08-19, Nate: "it shouldn't slide left to right (the whole window)."
 *
 * TWO DIFFERENT BUGS ARE GATED HERE, because one sentence describes both and only one of
 * them is visible in a desktop browser at all:
 *
 *   1. LAYOUT — something wider than the viewport that nothing clips. /goods/ was doing
 *      this on every phone: a grid track written `1fr` is `minmax(auto, 1fr)`, and that
 *      `auto` minimum opens to the item's MIN-CONTENT — a nowrap flex row of three
 *      fixed-width cards, a flat 354px, inside a 292px card. Nothing between there and
 *      <html> clips, so the DOCUMENT gained a horizontal scroll. Measured live: +131px at
 *      320, +61 at 390, +21 at 430, clean from 451 up. Every phone; no desktop.
 *
 *   2. iOS ZOOM — a text field under 16px. Focus one and Safari zooms the whole page to
 *      make it readable; the page is then wider than the window, pans under your thumb, and
 *      STAYS zoomed after the keyboard closes. On the device he actually uses that is
 *      indistinguishable from (1), and NOTHING on a desktop will ever show it to you.
 *
 *   3. (12-12) A TAP THAT LANDS ON SOMETHING ELSE: the back-to-top pawn sat on the
 *      first-1,000 bar's ✕, so the bar could not be closed. Part 3 taps it.
 *
 *   4. (12-31) A TAP THAT MISSES: every control a phone crawl found under 44px. Part 5 taps
 *      a 44px fingertip on each, and a neighbor reaching into it fails as a miss does.
 *      Part 7 taps the six characters on /constellation/, drawn 8–15px across on a phone until
 *      its map was redrawn tall. Part 8 holds the guest pill's → to its word.
 *
 * ⚠⚠ BOTH HALVES MEASURE, NEITHER PATTERN-MATCHES. The first draft of part 2 read the
 * stylesheet with a regex and reported five false positives on its first run: it could not
 * see that `.cmdk-input` is already 1rem in a different partial, it counted a comment as
 * part of a selector, and it had no way to know whether a rule WINS — which is the entire
 * risk, since four of these fields are styled in a page's own <style>, and a <style> in the
 * body beats a stylesheet on a tie. So it compiles the real stylesheet, assembles each
 * field in the cascade it actually lives in, emulates a coarse pointer, and reads the
 * computed size. [[audit-numbers-can-be-wrong]] — prove the instrument first.
 *
 * ⚠ PART 1 IS STILL A REPRO, AND THE PAGES LIST IS THE COVERAGE. There is no local Jekyll
 * here, so a page's own markup + its own <style> are rendered inside the box the real
 * layout gives it — .wrapper's 28px padding and .page-card's 20px, both MEASURED on the
 * live site, not assumed. It was proved against the live numbers before it was trusted:
 * it reported +130/+90/+60/+20 where the live page reported +131/+91/+61/+21, the 1px being
 * the live page's own rounding. A page not in PAGES is not covered by this.
 *
 *   node tests/mobile.check.js        (also runs inside `npm test`)
 * ═══════════════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { findChrome } = require('./harness');

let sass;
try { sass = require('sass'); }
catch (e) { console.error('dart-sass not installed. Run `npm install` first.'); process.exit(2); }

let pass = 0, fail = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log('  ✓ ' + n + (d !== undefined ? '   ' + d : '')); }
  else { fail++; console.log('  ✗ ' + n + (d !== undefined ? '   ' + d : '')); }
};

console.log('\n── THE PHONE CANNOT SLIDE SIDEWAYS ───────────────────────\n');

const SKIP = /(node_modules|[\\/]\.git|[\\/]_site|assets[\\/]vendor|assets[\\/]backups|[\\/]tests[\\/])/;
const walk = (d, o) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (SKIP.test(f)) continue;
    if (e.isDirectory()) walk(f, o); else if (/\.(md|html|js)$/.test(e.name)) o.push(f);
  }
  return o;
};
const SOURCES = walk(ROOT, []).map((f) => path.relative(ROOT, f).split('\\').join('/'));

/* Every field a finger can type into. A range slider, a checkbox and a submit button are
   not typed into and iOS never zooms for them, so `type` filters them out rather than an
   allowlist doing it by hand. */
const FIELD = /<(input|textarea)\b([^>]*)>/gi;
const NOZOOM = /type\s*=\s*["'](range|checkbox|radio|hidden|submit|button|color|file|image|reset)["']/i;
const fields = [];
for (const r of SOURCES) {
  const src = read(r);
  let m;
  FIELD.lastIndex = 0;
  while ((m = FIELD.exec(src))) {
    if (NOZOOM.test(m[2])) continue;
    fields.push({ where: r, tag: m[1].toLowerCase(), attrs: m[2] });
  }
}
check('the sweep found the site\'s text fields', fields.length >= 15, fields.length + ' typed-into fields');

/* ⚠ THE STANDALONE GAME SHELLS LOAD NONE OF THE SITE'S CSS — assets/games/*.html are plain
   HTML outside the Jekyll layouts. Their fields must carry 16px themselves, and building
   their probe with the site stylesheet attached would quietly prove the wrong thing. */
const standalone = (f) => /^assets[\\/]games[\\/]/.test(f) || f.indexOf('assets/games/') === 0;
const styleBlocks = (src) => (src.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [])
  .map((b) => b.replace(/^<style[^>]*>/i, '').replace(/<\/style>$/i, '')).join('\n');

const PAGES = ['goods.md'];
const WIDTHS = [320, 360, 390, 430];

(async () => {
  const exe = findChrome();
  if (!exe) {
    console.log('\n  (no Chrome found — skipping the browser half)\n');
    console.log('  ' + pass + ' passed, ' + fail + ' failed\n');
    process.exit(fail === 0 ? 0 : 1);
  }
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--no-sandbox', '--mute-audio'] });
  const page = await browser.newPage();

  const siteCss = sass.compileString(
    read('assets/css/style.scss').replace(/^---[\s\S]*?\n---\s*/, ''),
    { loadPaths: [path.join(ROOT, '_sass')], style: 'expanded', silenceDeprecations: ['import'] }).css;

  /* ══ PART 1 — no page pans sideways ══════════════════════════════════════════════ */
  const liquid = (s) => s
    .replace(/^---[\s\S]*?\n---\s*/, '')
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '')
    .replace(/\{\{\s*'([^']*)'\s*\|\s*relative_url\s*\}\}/g, '$1')
    .replace(/\{%[\s\S]*?%\}/g, '')
    .replace(/\{\{[\s\S]*?\}\}/g, '');

  const SKELETON = ':root{--r-lg:14px;--r-sm:8px;--r-md:11px}' +
    '*,*::before,*::after{box-sizing:border-box}' +
    'html,body{margin:0;background:#1a0f3d;color:#fff;font:16px/1.7 system-ui,sans-serif}' +
    '.wrapper{max-width:1100px;margin:0 auto;padding:28px}' +   // MEASURED on the live site
    '.page-card{padding:20px;background:#241452;border-radius:14px}';

  for (const f of PAGES) {
    const tmp = path.join(os.tmpdir(), 'pjcc_mobile_' + Date.now() + '_' + path.basename(f) + '.html');
    fs.writeFileSync(tmp,
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
      '<style>' + SKELETON + '</style></head><body>' +
      '<div class="wrapper"><div class="page-card"><div class="page-body">' +
      liquid(read(f)) +
      '</div></div></div></body></html>');

    const slid = [];
    for (const w of WIDTHS) {
      await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1 });
      await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
      await new Promise((r) => setTimeout(r, 150));
      const m = await page.evaluate(() => {
        const de = document.documentElement, vw = de.clientWidth;
        const over = Math.max(de.scrollWidth, document.body.scrollWidth) - vw;
        if (over <= 0) return { over: 0 };
        /* name the widest unclipped thing — a failure has to point at the element, or the
           next person re-runs this whole investigation from the beginning */
        let worst = null;
        document.querySelectorAll('*').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || r.right <= vw) return;
          if (getComputedStyle(el).position === 'fixed') return;
          for (let n = el.parentElement; n; n = n.parentElement) {
            const o = getComputedStyle(n).overflowX;
            if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return;
          }
          if (!worst || r.right > worst.right) {
            worst = { right: r.right, sel: el.tagName.toLowerCase() +
              (el.id ? '#' + el.id : '') +
              (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') };
          }
        });
        return { over: over, worst: worst ? worst.sel : '(a transform — check rotate/scale)' };
      });
      if (m.over > 0) slid.push(w + 'px: +' + m.over + ' (' + m.worst + ')');
    }
    fs.unlinkSync(tmp);
    check('/' + f.replace(/\.md$/, '') + '/ never pans sideways on a phone', slid.length === 0,
      slid.length ? slid.join(' · ') : WIDTHS.join(', ') + ' all clean');
  }

  /* ══ PART 1b — THE CAST RAIL SLIDES, AND THE PAGE DOES NOT ═══════════════════════════
     2026-08-20, Nate: *"The characters. Let's do two rows and make them slide-able. On the
     phone, it's too much vertical scrolling through the characters."*

     ⚠⚠ THIS IS DELIBERATE HORIZONTAL SCROLLING ON A PAGE WHOSE WHOLE MOBILE STORY IS THAT
     IT MUST NOT SCROLL HORIZONTALLY, so it needs both halves asserted at once: the RAIL has
     to actually overflow (or the feature is not there) and the PAGE still must not. One
     without the other is the bug wearing the feature's clothes.

     ⚠ IT CANNOT USE PART 1's SKELETON. That probe deliberately carries no stylesheet, and
     this behavior IS the stylesheet — a rail measured without `_pjcc-07-characters.scss` is
     a plain grid, and every assertion below would be about a page that does not exist. So
     this one attaches the real compiled CSS and the real page shell (`main.page-content >
     .wrapper > .page-card`). ⭐ THE SHELL IS LOAD-BEARING: `body` is `display:flex`, so a
     bare `.wrapper` is a flex item that shrinks to its contents — measured 346px instead of
     1044px, which made a first pass at this report numbers that were pure harness.

     ⚠⚠ AND `documentElement.scrollWidth` IS USELESS HERE. `html { overflow-x: clip }` is a
     GUARD this site added on 08-19 and its own comment says it hides the bug rather than
     reporting it. So the page half is measured the way Part 1 measures it: the widest
     element whose right edge escapes the viewport and that no scroll container contains. */
  {
    const src = read('characters.md');
    /* The real card markup, lifted from the page rather than retyped — and repeated to the
       real visible count, derived from the collection minus the slow-roll hidden list, so
       this cannot go stale the day a character is revealed. [[slow-roll-cast]] */
    const cardHtml = (liquid(src).match(/<div class="char-flip-card">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/) || [])[0];
    /* ⚠⚠ `\r?\n`, AND THE FIRST VERSION DID NOT HAVE IT. Every file in this repo is CRLF
       (`_config.yml` is 236 CRLF pairs and zero bare LFs), so `^hidden_character_urls:\n`
       matched nothing, the hidden list came back EMPTY, and the probe cheerfully reported
       "12 cards visible of 14" for a cast that is actually 8. It still went green — a rail
       with too many cards is still a rail — which is exactly the kind of pass that teaches
       you nothing. [[audit-numbers-can-be-wrong]] */
    const hidden = (read('_config.yml').match(/^hidden_character_urls:\r?\n((?:[ \t]+-[ \t].*\r?\n)+)/m) || [, ''])[1];
    const all = fs.readdirSync(path.join(ROOT, '_characters')).filter((n) => n.endsWith('.md'));
    const ancillary = all.filter((n) =>
      /^tier:\s*ancillary/m.test(read(path.join('_characters', n))));
    const hiddenCount = all.filter((n) => hidden.indexOf('/characters/' + n.replace(/\.md$/, '') + '/') > -1);
    const visible = all.length - new Set([...ancillary, ...hiddenCount]).size;
    /* ⭐ THE PARSE ITSELF IS ASSERTED, not just its result. `hiddenCount.length > 0` is what
       turns a silently-failed regex into a red line instead of an inflated count — the
       slow-roll list has held names since 07-16 and an empty one means the reader broke,
       never that the cast was revealed. [[slow-roll-cast]] */
    check('the cast rail probe found real card markup and a real count',
      !!cardHtml && visible >= 4 && hiddenCount.length > 0,
      visible + ' of ' + all.length + ' cards visible (' + hiddenCount.length + ' slow-rolled, ' +
      ancillary.length + ' ancillary)');

    if (cardHtml && visible >= 4) {
      const tmp = path.join(os.tmpdir(), 'pjcc_rail_' + Date.now() + '.html');
      fs.writeFileSync(tmp,
        '<!doctype html><html><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
        '<style>' + siteCss + '</style></head><body>' +
        '<main class="page-content"><div class="wrapper"><div class="page-card">' +
        '<div class="char-flip-page"><div class="char-flip-grid char-rail" id="char-flip-grid">' +
        cardHtml.repeat(visible) +
        '</div></div></div></div></main></body></html>');

      const bad = [];
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1 });
        await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 200));
        const m = await page.evaluate(() => {
          const rail = document.getElementById('char-flip-grid');
          const cs = getComputedStyle(rail);
          const cards = [...rail.querySelectorAll('.char-flip-card')];
          const rows = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top))).size;
          const vw = document.documentElement.clientWidth;
          let escape = 0, sel = '';
          document.querySelectorAll('*').forEach((el) => {
            const r = el.getBoundingClientRect();
            if (!r.width || r.right <= vw) return;
            if (getComputedStyle(el).position === 'fixed') return;
            for (let n = el.parentElement; n; n = n.parentElement) {
              const o = getComputedStyle(n).overflowX;
              if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return;
            }
            if (r.right - vw > escape) {
              escape = Math.round(r.right - vw);
              sel = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '');
            }
          });
          const rw = Math.round(rail.getBoundingClientRect().width);
          return { rows: rows, chain: cs.overscrollBehaviorX, ox: cs.overflowX,
                   scrolls: rail.scrollWidth - rail.clientWidth,
                   peek: rail.scrollWidth > rail.clientWidth
                     ? Math.round(rw - Math.floor(rw / (cards[0].getBoundingClientRect().width + 12)) *
                         (cards[0].getBoundingClientRect().width + 12)) : 0,
                   escape: escape, sel: sel };
        });
        if (m.rows !== 2) bad.push(w + 'px: ' + m.rows + ' rows, want 2');
        if (m.scrolls <= 0) bad.push(w + 'px: the rail does not scroll at all');
        if (m.chain !== 'contain') bad.push(w + 'px: overscroll-behavior-x=' + m.chain);
        if (m.escape > 0) bad.push(w + 'px: the PAGE pans +' + m.escape + ' (' + m.sel + ')');
        /* ⭐ THE PEEK IS THE ONLY THING THAT ADVERTISES THE GESTURE on a device with no
           hover and no scrollbar. A first cut sized the columns at `46%` and rendered a
           12px hairline; the number is asserted because "it slides" and "anyone can tell
           it slides" are different claims. */
        if (m.peek < 24) bad.push(w + 'px: the next card peeks only ' + m.peek + 'px');
      }
      fs.unlinkSync(tmp);
      check('⚠⚠ the cast rail scrolls sideways and the PAGE still cannot', bad.length === 0,
        bad.length ? bad.join(' · ') : WIDTHS.join(', ') + ': 2 rows, scoped scroll, a real peek');
    }
  }

  /* ══ PART 1c — EVERY PAGE, WITH THE REAL STYLESHEET ══════════════════════════════════
     2026-08-20, Nate, for the second time: *"On mobile, you can slide the WHOLE window left
     to right, and I'd like it to be fixed, since there is no benefit to sliding the whole
     window from left to right."*

     ⚠⚠ HE REPEATED HIMSELF, SO THE DEFECT WAS A LAYER BEHIND THE FIX. Part 1 above is a
     good check that covered exactly ONE page — `PAGES = ['goods.md']`, and its own comment
     said "a page not in PAGES is not covered by this". It was right, and it was read as
     coverage. Sweeping the other 33 found **five** pages that genuinely slid.
     [[when-he-repeats-himself]]

     ⚠⚠ AND IT HAD TO USE THE REAL STYLESHEET. Part 1's SKELETON deliberately carries no
     CSS, which is the right probe for markup-shaped overflow and **structurally blind to
     every one of the five**: a `scale(2.4)` keyframe, a 60px wordmark, a `flex-shrink: 0`
     in a row, an unbreakable ████ run and an inline URL. All five are stylesheet bugs, so a
     stylesheet-free probe cannot see them however many pages it is pointed at.

     ⚠⚠ THE GUARD IS STRIPPED ON PURPOSE. `html { overflow-x: clip }` is the 08-19 guard and
     its own comment says it HIDES the bug rather than reporting it — and Safari only learned
     `clip` in 16, so it was never the whole answer on his phone anyway. The probe forces
     `overflow-x: visible` so overflow SPEAKS. Fix it where it starts; keep the guard for the
     one that gets past this. */
  {
    const ALL = fs.readdirSync(ROOT).filter((f) => f.endsWith('.md') &&
      !/^(README|CONTENT-CLEANUP)/.test(f));
    /* ⚠ posts too, on their own sheet: no post was swept, and every one's 500px Spotify
       embed ran past a phone's column (12-14) */
    const POSTS = fs.readdirSync(path.join(ROOT, '_posts'))
      .filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => '_posts/' + f);
    /* ⚠ a raw `![alt](/path)` is one unbreakable run of text that kramdown never serves */
    const img = (s) => s.replace(/!\[([^\]]*)\]\((\/[^)\s]+)\)/g, (m, a, src) =>
      '<img alt="' + a + '" src="file:///' + ROOT.split(path.sep).join('/') + src + '">');
    const slid = [];
    for (const f of ALL.concat(POSTS)) {
      const post = f.startsWith('_posts/');
      const tmp = path.join(os.tmpdir(), 'pjcc_sweep_' + Date.now() + '_' + path.basename(f) + '.html');
      fs.writeFileSync(tmp,
        '<!doctype html><html><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
        '<style>' + siteCss + '</style>' +
        '<style>html{overflow-x:visible !important}</style></head>' +
        (post ? '<body class="theme-bw"><main class="page-content"><div class="wrapper">' +
                '<article class="post"><div class="post-content">' + img(liquid(read(f))) + '</div></article>'
              : '<body class="theme-hall"><main class="page-content"><div class="wrapper">' +
                '<div class="page-card">' + liquid(read(f)) + '</div>') +
        '</div></main></body></html>');
      for (const w of [320, 390]) {
        await page.setViewport({ width: w, height: 800, deviceScaleFactor: 1 });
        await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 120));
        const m = await page.evaluate(() => {
          const de = document.documentElement, vw = de.clientWidth;
          const over = Math.max(de.scrollWidth, document.body.scrollWidth) - vw;
          if (over <= 0) return { over: 0 };
          /* ⚠ NAME THE ELEMENT, or the next person re-runs this whole investigation. And
             fall back to a note about transforms/pseudo-elements — the classified stamp
             overflowed through a `scale()` keyframe and the first probe found no element
             at all, which is a real answer and has to read like one. */
          let worst = null;
          document.querySelectorAll('*').forEach((el) => {
            const r = el.getBoundingClientRect();
            if (!r.width || r.right <= vw + 0.5) return;
            if (getComputedStyle(el).position === 'fixed') return;
            for (let n = el.parentElement; n; n = n.parentElement) {
              const o = getComputedStyle(n).overflowX;
              if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return;
            }
            if (!worst || r.right > worst.right) worst = { right: r.right,
              sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
                (typeof el.className === 'string' && el.className
                  ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') };
          });
          return { over: Math.round(over),
                   worst: worst ? worst.sel : '(a transform or a ::before — check both)' };
        });
        if (m.over > 0) { slid.push(f + ' @' + w + 'px +' + m.over + ' [' + m.worst + ']'); break; }
      }
      fs.unlinkSync(tmp);
    }
    check('⚠⚠ NOT ONE page pans sideways at 320 or 390px', slid.length === 0,
      slid.length ? slid.join(' · ') : ALL.length + ' pages and ' + POSTS.length +
        ' posts swept with the real stylesheet');
  }

  /* ══ PART 1d — THE SITE HEADER, WITH SOMEBODY SIGNED IN ═══════════════════════════
     2026-08-20, Nate, for the THIRD time: *"the window still can slide right and left."*

     ⚠⚠ THE PAGE SWEEPS ABOVE BUILD EVERY PAGE WITH NO HEADER AT ALL. Part 1 and Part 1c
     both open at `<main class="page-content">`, so the one element that is on EVERY page of
     the site — the header row — has never been measured by anything here. It was overflowing
     on every phone, and the reason nobody saw it is the second half:

     ⚠⚠ EVERY PROBE IN THIS REPO IS A SIGNED-OUT VISITOR. The profile pill reads "⬡ Sign in"
     to a blank browser profile and measures 83px; to somebody signed in it carries a codename
     and measures 131 — 48px the three-column header never had. Measured live before the fix:
     +39 at 320, +38 at 360, +24 at 375, +15 at 390, +12 at 393, and a 21-character codename
     slid the window at 500. The narrow-phone ladder in _pjcc-01-core.scss even states the
     assumption out loud ("⌕ + 日本語 + Sign in = 192"). [[local-dev-and-verification]]

     So this renders the REAL `_includes/site-header.html` with the pill filled in — short
     name AND a maximum-length one, because a codename is 24 characters of user input and the
     structural guarantee (`minmax(0, 1fr)` + an ellipsizing pill) is what has to hold, not a
     breakpoint tuned to the length of "Mr. McPuppy".
     ⚠ THE ASSET URLS ARE REWRITTEN BEFORE THE GENERIC LIQUID STRIP. `{{ '/assets/…' |
     relative_url }}` turned into src="x" is a BROKEN IMAGE showing its alt text, and the
     stacked McPuppy wordmark's alt string is far wider than the 28px logo it replaces — the
     probe would then measure a box that does not exist. Same for the @font-face URLs: a
     fallback face renders ~15% wide and invents overflow. */
  {
    const FONTS = siteCss.replace(/\/assets\/fonts\//g, 'file:///' + ROOT.replace(/\\/g, '/') + '/assets/fonts/');
    const hdr = liquid(read('_includes/site-header.html')
      .replace(/\{\{\s*'(\/assets\/[^']+)'\s*\|\s*relative_url\s*\}\}/g,
               'file:///' + ROOT.replace(/\\/g, '/') + '$1'));
    /* ⭐ PROVE THE INSTRUMENT: if the Liquid strip ever eats the control group this check
       goes quietly green on an empty header. */
    check('the header probe is holding a real header',
      /header-top-right/.test(hdr) && /nav-operative/.test(hdr) && /site-mark/.test(hdr),
      hdr.length + ' chars,control group + pill + marks present');

    /* ⛑⛑ THE THIRD ROW IS SIGNED **OUT**, AND ITS ABSENCE HID A REAL BUG FOR ELEVEN DAYS
       (2026-08-31). This block was built on 2026-08-20 to catch a signed-IN header — the pill
       is 48px wider with a codename, and that was the failure of the day — so both rows here
       forced `.in` and a name. **Signed out is the WIDER state on a narrow phone**, and
       nothing ever built it: below 480px the signed-in pill drops the codename and measures
       44px, while "⬡ Sign in" keeps its words and measures 83. So at 320px the ⌕ button sat
       15.41px ON TOP of cW.com, on the default state of every first-time visitor, while this
       check reported the header healthy at 320 twice over.
       ⭐ THE LESSON IS THE SHAPE OF THE LIST, NOT THE MISSING NUMBER. A state toggle is a
       PAIR, and a fixture that only ever builds one side of it proves nothing about the other
       ([[measure-the-real-page]]). `null` means "leave it as the markup ships it", which is
       the one case the harness must not have to construct. */
    const NAMES = [
      ['Mr. McPuppy', 'his own'],
      ['CommanderLongcodename24', 'a 23-char codename'],
      [null, 'SIGNED OUT — the default every visitor arrives in'],
    ];
    const bad = [];
    for (const [nm, why] of NAMES) {
      const tmp = path.join(os.tmpdir(), 'pjcc_hdr_' + Date.now() + '.html');
      fs.writeFileSync(tmp,
        '<!doctype html><html><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
        '<style>' + FONTS + '</style>' +
        '<style>html{overflow-x:visible !important}</style></head><body class="theme-hall">' +
        hdr +
        '<main class="page-content"><div class="wrapper"><div class="page-card">' +
        '<p>a page under the header</p></div></div></main>' +
        /* both branches are copied from pjcc-eggs.js, which is the only thing that writes
           this pill in production — a fixture that renders it any other way is a different
           element (a pinned width, say, cannot ellipsize, and reports overflow the real one
           never has). */
        '<script>(function(){var e=document.getElementById("nav-operative");' +
        'if(!e)return;e.hidden=false;' +
        (nm === null
          ? 'e.classList.remove("in");e.textContent="\\u2B21 Sign in";'
          : 'e.classList.add("in");' +
            'e.innerHTML="\\uD83D\\uDC36 <span class=\\"nav-op-name\\">' + nm + '</span>";') +
        '})();</script>' +
        '</body></html>');
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 150));
        const m = await page.evaluate(() => {
          const de = document.documentElement, vw = de.clientWidth;
          let escape = 0, sel = '';
          document.querySelectorAll('*').forEach((el) => {
            const r = el.getBoundingClientRect();
            if (!r.width || r.right <= vw + 0.5) return;
            if (getComputedStyle(el).position === 'fixed') return;
            for (let n = el.parentElement; n; n = n.parentElement) {
              const o = getComputedStyle(n).overflowX;
              if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return;
            }
            if (r.right - vw > escape) {
              escape = Math.round(r.right - vw);
              sel = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
                (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '');
            }
          });
          const pill = document.getElementById('nav-operative');
          const ham = document.querySelector('.nav-toggle');
          /* the three header groups, as boxes, so INTERSECTION can be asserted */
          const groups = ['.header-top-left', '.site-marks', '.header-top-right']
            .map((q) => { const e = document.querySelector(q); if (!e) return null;
              const r = e.getBoundingClientRect();
              return { q, l: Math.round(r.left), r: Math.round(r.right) }; })
            .filter(Boolean).sort((a, c) => a.l - c.l);
          let overlap = '';
          for (let i = 1; i < groups.length; i++)
            if (groups[i].l < groups[i - 1].r - 0.5)
              overlap = groups[i - 1].q + ' (' + groups[i - 1].l + '-' + groups[i - 1].r + ') over ' +
                        groups[i].q + ' (' + groups[i].l + '-' + groups[i].r + ')';
          return { escape, sel, overlap,
            pillW: pill ? Math.round(pill.getBoundingClientRect().width) : 0,
            hamW: ham ? Math.round(ham.getBoundingClientRect().width) : 0,
            /* clipped = the ellipsis is doing the work, i.e. the phone rule is not */
            clipped: pill ? pill.scrollWidth > pill.clientWidth + 1 : false };
        });
        if (m.escape > 0) bad.push(w + 'px/' + why + ': the PAGE pans +' + m.escape + ' (' + m.sel + ')');
        /* ⚠ THE HAMBURGER IS THE OTHER HALF AND IT IS EASY TO BREAK WITH THE SAME FIX. Letting
           the outer tracks shrink would squeeze the ONLY way into the menu on a phone down to
           nothing, and a page that no longer pans because its navigation collapsed is not a
           fix. Track 1 keeps its `auto` minimum for exactly this reason; asserted, not assumed. */
        if (m.hamW < 20) bad.push(w + 'px/' + why + ': the hamburger squeezed to ' + m.hamW + 'px');
        if (m.pillW < 24) bad.push(w + 'px/' + why + ': the profile pill squeezed to ' + m.pillW + 'px');
        /* ⭐⭐ TWO RULES HOLD THIS UP AND EACH NEEDS ITS OWN ASSERTION. The STRUCTURAL one
           (`minmax(0, 1fr)` + an ellipsizing pill) is what the escape check above proves —
           without it the row overflows. The COSMETIC one (below 480px the pill drops the
           codename and shows the avatar alone) is invisible to that check, because a
           truncated pill does not pan the page — it just reads “Mr. McPup…”.
           Delete the phone rule and the escape assertion stays green on a header that looks
           broken, which is exactly the pass that teaches you nothing. So the ellipsis itself
           is the failure: on a phone the pill must never be clipping its own text. */
        if (m.clipped) bad.push(w + 'px/' + why + ': the pill is truncating its own text');
        /* ⭐⭐ THE FAILURE THAT DOES NOT PAN THE PAGE, AND THE REASON THIS LINE EXISTS.
           `1fr auto 1fr` splits free space EQUALLY, not by need — so the control group
           overflows its own too-small track INWARD (it is `justify-self: end`) and lands on
           top of the marks, while `documentElement.scrollWidth` never moves. The first draft
           of this whole check went GREEN under a mutation that restored the buggy tracks,
           for exactly that reason. An escape probe cannot see a collision; only a collision
           probe can. [[green-must-name-what-ran]] */
        if (m.overlap) bad.push(w + 'px/' + why + ': header groups collide — ' + m.overlap);
      }
      fs.unlinkSync(tmp);
    }
    check('⚠⚠ the header fits every phone — signed IN at any codename length, and signed OUT',
      bad.length === 0,
      bad.length ? bad.slice(0, 4).join(' · ')
                 : WIDTHS.join(', ') + 'px × ' + NAMES.length + ' pill states, nothing escapes or collides');
  }

  /* ⚑ EVERY LABEL ON THE DESKTOP RAIL IS ONE LINE (his 12-10: "McPuppy Studios" wrapped once the labels went to
     1.2rem). The docked rail, expanded as the markup ships, with Poppins loaded: a fallback face measures ~15% wide. */
  {
    const FONTS = siteCss.replace(/\/assets\/fonts\//g, 'file:///' + ROOT.replace(/\\/g, '/') + '/assets/fonts/');
    const tmp = path.join(os.tmpdir(), 'pjcc_rail_labels_' + Date.now() + '.html');
    fs.writeFileSync(tmp, '<!doctype html><html><head><meta charset="utf-8"><style>' + FONTS + '</style></head><body>' +
      liquid(read('_includes/site-header.html')) + '</body></html>');
    const bad = []; let seen = 0, face = false;
    for (const w of [1280, 960]) {
      await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1 });
      await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => ({ face: document.fonts.check('700 16px Poppins'),
        /* a locked room's row is hidden (his 12-14), so it has no line to count */
        rows: [...document.querySelectorAll('.site-nav.drawer .dl-txt b')].filter((b) => !b.closest('.is-locked[aria-disabled="true"]'))
          .map((b) => ({ t: b.textContent.trim(),
          lines: Math.round(b.getBoundingClientRect().height / parseFloat(getComputedStyle(b).lineHeight)),
          over: b.scrollWidth - b.clientWidth })) }));
      seen = m.rows.length; face = m.face;
      m.rows.forEach((r) => { if (r.lines !== 1 || r.over > 0) bad.push(w + 'px: "' + r.t + '" ' + r.lines + ' lines, ' + r.over + 'px over'); });
    }
    fs.unlinkSync(tmp);
    check('⚑ every label on the desktop rail is one line, McPuppy Studios included  (his 12-10)',
      seen >= 6 && face && bad.length === 0, bad.length ? bad.join(' · ') : seen + ' open rows\' labels at 1280 and 960px, in Poppins');
  }

  /* ⚠ THE PILL HOLDS ITS BOX FROM THE FIRST PAINT (12-29). It shipped `hidden` and pjcc-eggs.js showed it after the
     page had painted: on a phone the control group slid 88px and the header grew 4px, on every page (CLS 0.10 alone).
     The markup carries "⬡ Sign in" behind [data-pending] now, invisible in the same box, so revealing the signed-out
     pill the way pjcc-eggs.js does must move nothing. The real header and stylesheet, as a phone and as a desk. */
  {
    const FONTS = siteCss.replace(/\/assets\/fonts\//g, 'file:///' + ROOT.replace(/\\/g, '/') + '/assets/fonts/');
    const hdr = liquid(read('_includes/site-header.html')
      .replace(/\{\{\s*'(\/assets\/[^']+)'\s*\|\s*relative_url\s*\}\}/g, 'file:///' + ROOT.replace(/\\/g, '/') + '$1'));
    const tmp = path.join(os.tmpdir(), 'pjcc_pill_' + Date.now() + '.html');
    fs.writeFileSync(tmp, '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0"><style>' + FONTS + '</style></head>' +
      '<body class="theme-hall">' + hdr + '<main class="page-content"><div class="wrapper"><p>a page</p></div></main></body></html>');
    const bad = []; let pending = '';
    for (const [w, phone] of [[390, true], [1440, false]]) {
      await page.setViewport({ width: w, height: 800, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
      await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const boxes = () => page.evaluate(() => {
        const r = (e) => { if (!e) return '-'; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 2) / 2).join(','); };
        const pill = document.getElementById('nav-operative');
        return { header: r(document.querySelector('.site-header')), main: r(document.querySelector('main')),
          group: [...document.querySelectorAll('.header-top-right > *')].map(r).join(' '),
          vis: pill ? getComputedStyle(pill).visibility : 'no pill' };
      });
      const shipped = await boxes();
      if (shipped.vis !== 'hidden') pending = w + 'px: the pill ships ' + shipped.vis + ', so a signed-in visitor sees "Sign in" flash';
      /* pjcc-eggs.js's signed-out branch, verbatim */
      await page.evaluate(() => { const e = document.getElementById('nav-operative'); if (!e) return; e.hidden = false; e.removeAttribute('data-pending'); e.textContent = '⬡ Sign in'; });
      const shown = await boxes();
      for (const k of ['header', 'main', 'group']) if (shipped[k] !== shown[k]) bad.push(w + 'px ' + k + ' moved: ' + shipped[k] + ' → ' + shown[k]);
    }
    fs.unlinkSync(tmp);
    check('⚠ the profile pill holds its box from the first paint: revealing "⬡ Sign in" moves nothing  (12-29)',
      bad.length === 0 && !pending,
      pending || (bad.length ? bad.slice(0, 2).join(' · ') : 'as a 390px phone and a 1440px desk, the header, the page and every control in the group are where they were'));
  }

  /* ══ PART 1e — THE TWO NEW SWIPE RAILS ════════════════════════════════════════════
     2026-08-20, Nate: *"The characters are still showing vertical"* (the Park Tables bench)
     and *"I want the achievements to be on one row, slide-able, on the mobile site too."*

     Same contract as the cast rail above, and it is asserted the same way, because the
     failure mode is identical and it is not "the rail does not scroll" — it is a rail that
     scrolls AND takes the document with it. Each one has to satisfy all four at once:
       · it really overflows its own box (otherwise there is nothing to slide)
       · `overscroll-behavior-x: contain`, so a flick off the end does not chain out
       · nothing ESCAPES the viewport with no scroll container between it and <html>
       · a peek wide enough to read as a card, since a phone has no hover and no scrollbar
     ⚠ The markup is lifted out of the SHIPPING source, not retyped here, so a rail that is
     renamed or restructured makes this check fail rather than quietly test a fossil. */
  {
    const bench = read('games/park-tables/index.html');
    /* ⚠ THE WINDOW IS A GUESS AND IT RAN OUT (2026-09-03, at 461 chars). Adding the
       head-to-head badge pushed the card's template past a hard 400, and the probe reported
       "NO BENCH CARD" for a card that was perfectly fine — a length limit dressed as an
       assertion. 900 is the same guess with room; the check below is what actually matters. */
    const botCard = (bench.match(/'<button class="pt-card pt-bot'[\s\S]{0,900}?<\/span><\/button>'/) || [''])[0];
    const dsr = read('dossier.md');
    const achOwn = (dsr.match(/\.dsr-ach-grid[\s\S]*?\n\}/) || [''])[0];
    /* ⛑⛑ THE BENCH IS TWO RAILS NOW, ONE ROW EACH (2026-08-20). Nate: *"can the rows slide
       separately? and can we re-order the characters so the top row is the easier bots and
       the second row is the harder ones, from left to right?"* So the thing to assert moved
       from `.pt-bots` (one grid, two rows) to `.pt-bots-row` (two grids, one row each) —
       and `rows: 1` here is not a relaxation, it is the ask: a second row inside one of
       these means the shelves have merged back into a grid. */
    const benchCard = (i) =>
      '<button class="pt-card pt-bot" data-bot="b' + i + '" style="--bot:#7ad0a8">' +
      '<span class="pt-card-icon">♜</span><span class="pt-card-t">Maxwell' +
      '<span class="pt-stars"><span class="pt-star pt-star--w pt-star--none"></span>' +
      '<span class="pt-star pt-star--b pt-star--none"></span></span>' +
      '<br><i>Beginner · 400</i></span></button>';
    const RAILS = [
      { name: 'the Park Tables bench — easier shelf', sel: '.pt-bots-row',
        own: (bench.match(/<style>([\s\S]*)<\/style>/) || [, ''])[1],
        rows: 1, n: 4,
        html: (n) => '<div class="pt-actions pt-bots"><div class="pt-bots-row">' +
          Array.from({ length: n }, (_, i) => benchCard(i)).join('') + '</div>' +
          '<div class="pt-bots-row">' +
          Array.from({ length: n }, (_, i) => benchCard(i + n)).join('') + '</div></div>' },
      /* ⭐ THE SECOND SHELF IS ITS OWN ENTRY, NOT AN ASSUMPTION. "Slide separately" is only
         true if there are two scroll containers, so both are measured through selectors
         that cannot resolve to the same element — a single grid wearing the class twice
         would fail the sibling selector outright. */
      { name: 'the Park Tables bench — harder shelf', sel: '.pt-bots-row + .pt-bots-row',
        own: (bench.match(/<style>([\s\S]*)<\/style>/) || [, ''])[1],
        rows: 1, n: 4,
        html: (n) => '<div class="pt-actions pt-bots"><div class="pt-bots-row">' +
          Array.from({ length: n }, (_, i) => benchCard(i)).join('') + '</div>' +
          '<div class="pt-bots-row">' +
          Array.from({ length: n }, (_, i) => benchCard(i + n)).join('') + '</div></div>' },
      { name: 'the dossier trophy shelf', sel: '.dsr-ach-grid',
        own: achOwn ? (dsr.match(/<style>([\s\S]*?)<\/style>/g) || []).map((b) => b.replace(/<\/?style>/g, '')).join('\n') : '',
        rows: 1, n: 12,
        html: (n) => '<div class="dsr-ach-grid">' + Array.from({ length: n }, (_, i) =>
          '<div class="dsr-ach ' + (i < 4 ? 'got' : 'locked') + '"><div class="dsr-ach-icon">⚔</div>' +
          '<div class="dsr-ach-label">Tactician</div>' +
          '<div class="dsr-ach-desc">Solve 25 puzzles</div></div>').join('') + '</div>' },
    ];
    check('the rail probes are holding real card markup',
      !!botCard && !!achOwn,
      (botCard ? 'bench card ' + botCard.length + 'c' : 'NO BENCH CARD') + ' · ' +
      (achOwn ? 'dossier grid rule found' : 'NO DOSSIER RULE'));

    /* ⚠⚠ PROVE THE EXTRACT IS CSS — THIS EXACT PROBE SILENTLY MEASURED JAVASCRIPT FOR ONE
       EDIT (2026-08-20). The bench's stylesheet is lifted with a GREEDY match from the
       first style tag to the last closing one. A comment written into `botsPanel()` on the
       park-tables page happened to contain a literal opening style tag, so the match began
       IN THE MIDDLE OF A FUNCTION and handed the browser 106KB of JavaScript. Chrome parsed
       ZERO rules, the rail rendered as an unstyled div, and nothing here said so — the
       "holding real card markup" check above is about the MARKUP and was perfectly happy.
       ⭐ A probe that assembles its own page has to assert that every part of that page
       arrived, not just the interesting one. [[green-must-name-what-ran]] */
    {
      const own = (bench.match(/<style>([\s\S]*)<\/style>/) || [, ''])[1];
      const tmp = path.join(os.tmpdir(), 'pjcc_cssprobe_' + Date.now() + '.html');
      fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><style>' + own + '</style>');
      await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
      const m = await page.evaluate(() => {
        try {
          const flat = [];
          (function walk(list) {
            for (const r of list) { flat.push(r); if (r.cssRules) walk([...r.cssRules]); }
          })([...document.styleSheets[0].cssRules]);
          return { n: flat.length,
            rail: flat.filter((r) => /\.pt-bots-row/.test(r.selectorText || '')).length };
        } catch (e) { return { n: -1, rail: 0 }; }
      });
      fs.unlinkSync(tmp);
      /* ⚠ BOTH HALVES, AND THE SECOND IS THE SHARP ONE. The count is a tripwire — the
         failure mode was literally ZERO rules — but a count cannot tell you the RIGHT
         stylesheet arrived. The rail rules are what the two shelf checks below depend on,
         so their presence is the thing worth asserting by name.
         ⭐ 226 is MEASURED (206 top-level + 20 nested), not estimated: the first draft of
         this line guessed a floor of 400 and went red against correct CSS. A number in a
         test is a measurement or it is a bug. [[audit-numbers-can-be-wrong]] */
      check("⚠⚠ the bench's own stylesheet extract really parses as CSS", m.n > 100 && m.rail >= 3,
        m.n + ' rules parsed from ' + own.length + ' chars, ' + m.rail + ' of them the rail' +
        (m.n > 100 && m.rail >= 3 ? '' : '  ← the greedy style-tag match grabbed the wrong thing'));
    }

    for (const rail of RAILS) {
      const tmp = path.join(os.tmpdir(), 'pjcc_rail2_' + Date.now() + '.html');
      fs.writeFileSync(tmp,
        '<!doctype html><html><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
        '<style>' + siteCss + '</style></head><body class="theme-hall">' +
        '<main class="page-content"><div class="wrapper"><div class="page-card">' +
        rail.html(rail.n) + '</div></div></main>' +
        '<style>' + rail.own + '</style></body></html>');
      const bad = [];
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: 900, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 180));
        const m = await page.evaluate((sel) => {
          const el = document.querySelector(sel);
          if (!el) return { missing: true };
          const cs = getComputedStyle(el);
          const kids = [...el.children];
          const rows = new Set(kids.map((c) => Math.round(c.getBoundingClientRect().top))).size;
          const vw = document.documentElement.clientWidth;
          let escape = 0, s = '';
          document.querySelectorAll('*').forEach((n2) => {
            const r = n2.getBoundingClientRect();
            if (!r.width || r.right <= vw + 0.5) return;
            if (getComputedStyle(n2).position === 'fixed') return;
            for (let n = n2.parentElement; n; n = n.parentElement) {
              const o = getComputedStyle(n).overflowX;
              if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return;
            }
            if (r.right - vw > escape) {
              escape = Math.round(r.right - vw);
              s = n2.tagName.toLowerCase() + (typeof n2.className === 'string' && n2.className
                ? '.' + n2.className.trim().split(/\s+/)[0] : '');
            }
          });
          const cw = Math.round(el.clientWidth), kw = kids[0].getBoundingClientRect().width;
          const gap = parseFloat(cs.columnGap) || 0;
          const fit = Math.floor((cw + gap) / (kw + gap));
          return { rows, chain: cs.overscrollBehaviorX,
                   scrolls: Math.round(el.scrollWidth - el.clientWidth),
                   peek: Math.round(cw - fit * (kw + gap)), escape, sel: s };
        }, rail.sel);
        if (m.missing) { bad.push(w + 'px: no ' + rail.sel + ' in the probe'); continue; }
        if (m.rows !== rail.rows) bad.push(w + 'px: ' + m.rows + ' rows, want ' + rail.rows);
        if (m.scrolls <= 0) bad.push(w + 'px: the rail does not scroll at all');
        if (m.chain !== 'contain') bad.push(w + 'px: overscroll-behavior-x=' + m.chain);
        if (m.escape > 0) bad.push(w + 'px: the PAGE pans +' + m.escape + ' (' + m.sel + ')');
        if (m.peek < 24) bad.push(w + 'px: the next card peeks only ' + m.peek + 'px');
      }
      fs.unlinkSync(tmp);
      check('⚠⚠ ' + rail.name + ' scrolls sideways and the PAGE still cannot', bad.length === 0,
        bad.length ? bad.slice(0, 4).join(' · ') : WIDTHS.join(', ') + ': ' + rail.rows +
        ' row(s), scoped scroll, a real peek');
    }
  }

  /* ══ PART 1g — THE GAME WINDOW ITSELF ══════════════════════════════════════════
     2026-08-20, Nate, after the page-level slide was fixed: *"The gauntlet game window
     though, still slides left to right unnecessarily. Can we lock that in similarly to the
     full windows of all pages?"*

     ⚠⚠ EVERY OTHER CHECK IN THIS FILE WAS RIGHT TO STAY GREEN, AND SO WAS A LIVE SWEEP.
     A game lives in an iframe whose document sets `html, body { overflow: hidden }`, so the
     game's DOCUMENT can never pan and `scrollWidth - clientWidth` is 0 no matter what goes
     wrong. Measured on the live page at 320/360/390/430, signed out AND with the profile
     bar and the header pill filled in: +0 everywhere. The pan he could feel was one box
     further in.

     ⭐⭐ THE RULE THAT EXPLAINS IT: `overflow-y: auto` DOES NOT LEAVE THE OTHER AXIS ALONE.
     A box with `overflow-y: auto` and no `overflow-x` computes overflow-x to `auto` as well
     — so every full-bleed overlay in every game (the menu, the tower, game over) has always
     been a HORIZONTAL scroll container too. One thing wider than the box and the window
     slides. The Gauntlet's Tower slid 137px at a 320px phone: the secret-floors whisper
     ("the elevator panel has three unmarked buttons") is 44 characters of `white-space:
     nowrap`, 345px wide, inside a 188px stage.

     ⭐ SWEPT, NOT SPOT-FIXED — 18 shells, and the Gauntlet was not alone: PIRC's deck list
     slid 16px and MARCHLAND's home 9px, both only on a 320px phone. [[one-fix-every-instance]]
     ⚠ IT ASKS THE RIGHT QUESTION: not "does the document overflow" but "is there a box that
     IS a scroll container and DOES have somewhere to scroll to". Those are different
     questions and only the second one can see this.
     ⚠ The shells are served over http rather than file:// — several boot a Worker, and a
     worker from a file:// origin never starts. */
  {
    const http = require('http');
    const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm',
      '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
    const server = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      fs.readFile(p, (e, b) => {
        if (e) { res.writeHead(404); return res.end('nope'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
        res.end(b);
      });
    });
    await new Promise((r) => server.listen(0, r));
    const port = server.address().port;

    const SHELLS = fs.readdirSync(path.join(ROOT, 'assets/games'))
      .filter((f) => f.endsWith('.html')).sort();
    /* ⭐ PROVE THE INSTRUMENT: an empty list is a green run that tested nothing. */
    check('the game-shell sweep found the shells', SHELLS.length >= 15, SHELLS.length + ' shells');

    /* the iframe's INNER width at a 320px and a 390px phone. `.wrapper` is 28px a side and
       `.game-frame-wrap` 14px, and the gauntlet's own rule makes the stage 100vw-84 — all
       three measured on the live page, where the frame came back 232px at 320 and 302 at 390. */
    const STAGES = [232, 302];
    const PANNERS = function () {
      const out = [];
      document.querySelectorAll('*').forEach(function (el) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const ox = cs.overflowX;
        if (ox !== 'auto' && ox !== 'scroll') return;
        const slide = Math.round(el.scrollWidth - el.clientWidth);
        if (slide <= 1) return;
        /* name what is actually past the edge — a failure has to point at the element or
           the next person re-runs the whole investigation. A text node overflowing its own
           box (an unbreakable word, a trailing letter-spacing) reports NO element, and that
           reads as its own answer rather than as "clean". */
        const br = el.getBoundingClientRect();
        const edge = br.left + el.clientLeft + el.clientWidth - parseFloat(cs.paddingRight || 0);
        let worst = null;
        el.querySelectorAll('*').forEach(function (k) {
          const r = k.getBoundingClientRect();
          if (!r.width || r.right <= edge + 0.5) return;
          if (!worst || r.right > worst.right) worst = { right: r.right,
            sel: k.tagName.toLowerCase() + (k.id ? '#' + k.id : '') +
              (typeof k.className === 'string' && k.className ? '.' + k.className.trim().split(/\s+/)[0] : '') };
        });
        out.push({ slide, box: Math.round(el.clientWidth),
          sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
            (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : ''),
          worst: worst ? worst.sel : '(a text run or a ::before — check both)' });
      });
      return out;
    };

    const slid = [];
    for (const shell of SHELLS) {
      for (const w of STAGES) {
        await page.setViewport({ width: w, height: Math.round(w * 1.1364 + 228),
          deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await page.goto('http://127.0.0.1:' + port + '/assets/games/' + shell, { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 500));
        let found = await page.evaluate(PANNERS);
        /* ⚠ THE TOWER IS A SECOND SCREEN AND IT IS THE ONE THAT WAS BROKEN. A shell's home
           screen is not its only overlay, and the bug he reported was one click in. Only
           the Gauntlet is driven — the others have no equivalent list — so this is coverage
           of one extra screen, not of every screen, and saying so is the point. */
        if (/gauntlet/.test(shell) && !found.length) {
          try {
            await page.click('#play-btn');
            await new Promise((r) => setTimeout(r, 450));
            found = await page.evaluate(PANNERS);
          } catch (e) { /* no button on this shell — the home-screen result stands */ }
        }
        if (found.length) {
          slid.push(shell + ' @' + w + 'px: ' + found[0].sel + ' pans ' +
            found[0].slide + 'px [' + found[0].worst + ']');
          break;
        }
      }
    }
    server.close();
    check('⚠⚠ NOT ONE game window can be panned sideways inside its frame', slid.length === 0,
      slid.length ? slid.slice(0, 4).join(' · ')
        : SHELLS.length + ' shells × ' + STAGES.join('/') + 'px stages, + the Gauntlet\'s Tower');
  }

  /* ══ PART 1f — A TABLE CAN LOSE A COLUMN WITHOUT THE WINDOW MOVING ═════════════
     2026-08-20, Nate: *"the Leaderboard isn't fully visible on mobile. You can't see how
     many credits users have."*

     ⚠⚠ EVERY OTHER CHECK IN THIS FILE WAS RIGHT TO STAY GREEN. `document.scrollWidth`
     measured exactly 360 and 390 the whole time — the leaderboard card CLIPS its overflow
     instead of passing it up, so the page never panned by a pixel while the credits column
     sat 72px outside the card. This is the same lesson as the header collision in PART 1d,
     one layer down: **an escape probe cannot see a clip.** A table cannot shrink below the
     sum of its columns' min-content widths; `width: 100%` neither helps nor warns.

     Measured against the DEPLOYED stylesheet before the fix: Overall clipped by 72px at 360
     and 42px at 390, and *Fork in the Road* by 67px and 37px — two boards, not one. So this
     walks EVERY tab rather than the one that was reported.

     ⚠ IT DRIVES THE LIVE PAGE WITH THE LOCAL STYLESHEET GRAFTED IN AT ITS OWN PLACE IN THE
     CASCADE. The rows are built by pjcc-leaderboard.js from real data, and the page carries
     its own <style> that beats anything appended to <head> — a local repro of the markup
     would be a copy of the renderer that drifts from it, and would prove nothing about the
     names actually on the board. Intercepting the stylesheet REQUEST keeps the cascade
     honest. ══════════════════════════════════════════════════════════════════ */
  {
    const LB = 'https://chesswild.com/leaderboards/';
    const LB_WIDTHS = [[320, 720], [360, 780], [390, 844], [430, 900], [844, 390]];
    const bad = [];
    let boards = 0, reached = false;
    for (const [w, h] of LB_WIDTHS) {
      const pg = await browser.newPage();
      await pg.setViewport({ width: w, height: h, hasTouch: true, isMobile: true });
      await pg.setRequestInterception(true);
      pg.on('request', (r) => r.url().includes('/assets/css/style.css')
        ? r.respond({ status: 200, contentType: 'text/css; charset=utf-8', body: siteCss })
        : r.continue());
      try {
        await pg.goto(LB, { waitUntil: 'networkidle2', timeout: 45000 });
        await new Promise((r) => setTimeout(r, 3000));
        const tabs = await pg.evaluate(() =>
          [...document.querySelectorAll('.lb-tab')].map((t) => t.textContent.trim()));
        if (tabs.length) reached = true;
        for (let i = 0; i < tabs.length; i++) {
          await pg.evaluate((n) => document.querySelectorAll('.lb-tab')[n].click(), i);
          await new Promise((r) => setTimeout(r, 1400));
          const res = await pg.evaluate(() => {
            const out = [];
            document.querySelectorAll('.lb-table').forEach((t) => {
              const host = t.parentElement, hr = host.getBoundingClientRect();
              let over = 0;
              /* every CELL, not the table's own box: a table that overflows its container
                 reports its own width happily and it is the right-hand column that is gone. */
              t.querySelectorAll('td, th').forEach((c) => {
                over = Math.max(over, c.getBoundingClientRect().right - hr.right);
              });
              if (over > 0.5) out.push(Math.round(over));
            });
            return out;
          });
          boards++;
          if (res.length) bad.push(w + 'px "' + tabs[i] + '" +' + res.join('/') + 'px past the card');
        }
      } catch (e) { bad.push(w + 'px: ' + e.message); }
      await pg.close();
    }
    /* ⚠ A BOARD THAT NEVER LOADED IS NOT A BOARD THAT FITS. Without this the whole check
       passes on an empty page — the classic gate that goes green because it found nothing. */
    check('the leaderboard actually rendered its boards', reached && boards >= 5,
      boards + ' board renders across ' + LB_WIDTHS.length + ' widths');
    check('⚠⚠ no leaderboard column runs past its card on a phone', bad.length === 0,
      bad.length ? bad.slice(0, 4).join(' · ') : LB_WIDTHS.map((x) => x[0]).join(', ')
        + 'px × every board, credits fully on screen');
  }

  /* ══ PART 1h — A CONTROL YOU CANNOT SCROLL DOWN TO ═════════════════════════════
     PART 1g asks whether a box pans SIDEWAYS. Nothing here had asked whether the thing you
     press is on screen at all: "To the board" sat 49px below a 660px stage at 390px.
     ⚠⚠ It IS reachable by scrollTop — that is the bug. The drag that would scroll the PAGE
     to where the cabinet's bottom is visible gets eaten by the game's own scroller. The
     invariant is VISIBLE WITHOUT SCROLLING ANYTHING.
     PREDICATE: for a visible vertical scroll container with somewhere to scroll, if its
     LAST ELEMENT CHILD is a button, its bottom must already be inside the content box at
     scrollTop 0. ("Last child", not "any button" — a scrolling list isn't this bug.)
     ⚠ Opening screens only; Campaign's roll screen is driven for real below.
     ⚠ pjcc_battle_room.html excluded by name: terminated 2026-07-14, page deleted, no
     cabinet to be unreachable in. Revive it and delete it from DARK — don't widen. */
  {
    const http = require('http');
    const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm',
      '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
    const server = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      fs.readFile(p, (e, b) => {
        if (e) { res.writeHead(404); return res.end('nope'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
        res.end(b);
      });
    });
    await new Promise((r) => server.listen(0, r));
    const port = server.address().port;

    /* the shell is DARK — no page hosts it. See the note above before adding a second. */
    const DARK = ['pjcc_battle_room.html'];
    const SHELLS = fs.readdirSync(path.join(ROOT, 'assets/games'))
      .filter((f) => f.endsWith('.html') && DARK.indexOf(f) < 0).sort();

    const BURIED = function () {
      const out = [];
      document.querySelectorAll('*').forEach(function (el) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const oy = cs.overflowY;
        if (oy !== 'auto' && oy !== 'scroll') return;
        if (el.scrollHeight - el.clientHeight <= 1) return;    // nowhere to scroll: not this bug
        const last = el.lastElementChild;
        if (!last || last.tagName !== 'BUTTON') return;
        if (getComputedStyle(last).display === 'none') return;
        const rs = el.getBoundingClientRect(), rb = last.getBoundingClientRect();
        const floor = rs.bottom - parseFloat(cs.paddingBottom || 0) - parseFloat(cs.borderBottomWidth || 0);
        const below = Math.round(rb.bottom - floor);
        if (below <= 1) return;
        out.push((el.id || el.tagName.toLowerCase()) + ' hides "' +
          (last.id || last.textContent.trim().slice(0, 18)) + '" ' + below + 'px below its own floor');
      });
      return out;
    };

    /* 232x505 = a 320px phone under the 100svh cap; 302x660 = what Campaign gets today.
       A gate that only ran the roomy box would have passed before the fix. */
    const STAGES = [[232, 505], [302, 505], [302, 660]];
    const buried = [];
    let screens = 0;
    for (const shell of SHELLS) {
      for (const [w, h] of STAGES) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await page.goto('http://127.0.0.1:' + port + '/assets/games/' + shell, { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 450));
        screens++;
        const found = await page.evaluate(BURIED);
        if (found.length) { buried.push(shell + ' @' + w + 'x' + h + ': ' + found[0]); break; }
      }
    }
    check('the buried-control sweep actually opened the shells', screens >= SHELLS.length,
      screens + ' shell renders across ' + SHELLS.length + ' shells');
    check('⚠⚠ NO game hides the button at the bottom of a screen that scrolls', buried.length === 0,
      buried.length ? buried.slice(0, 4).join(' · ')
        : SHELLS.length + ' shells x ' + STAGES.map((s) => s.join('x')).join('/'));

    /* The roll screen is three interactions in and is the only screen whose height depends
       on the dice. Reverting the sticky rule fails the checks below at all three stages. */
    {
      const roll = [];
      for (const [w, h] of [[232, 660], [302, 660], [302, 505]]) {
        await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        await page.goto('http://127.0.0.1:' + port + '/assets/games/pjcc_marchland.html', { waitUntil: 'load' });
        await new Promise((r) => setTimeout(r, 400));
        try {
          /* ⚠ every stage starts a FRESH campaign: the last stage's save makes Begin ask twice */
          await page.evaluate(() => { localStorage.removeItem('pjcc.campaign.save.v1'); document.getElementById('go').click(); });
          await new Promise((r) => setTimeout(r, 400));
          /* deploy every troop — one tap a rank, and the last one ends the phase itself */
          for (let i = 0; i < 40; i++) {
            const left = await page.evaluate(() => document.querySelectorAll('.node.mine.can').length);
            if (!left) break;
            await page.evaluate(() => document.querySelector('.node.mine.can').click());
            await new Promise((r) => setTimeout(r, 70));
          }
          await page.waitForFunction(
            () => document.querySelector('.phasebar span[data-p="attack"].on') !== null, { timeout: 9000 });
          await new Promise((r) => setTimeout(r, 700));
          /* placing the last rank leaves a source selected, so a target is usually on
             offer; if not, walk the sources until one borders the enemy */
          const tapNth = (sel, i) => page.evaluate((s, n) => {
            const el = document.querySelectorAll(s)[n]; if (el) el.click(); return !!el; }, sel, i);
          if (!(await page.evaluate(() => document.querySelectorAll('.node.tgt').length))) {
            const src = await page.evaluate(() => document.querySelectorAll('.node.mine.can').length);
            for (let s = 0; s < src; s++) {
              if (!(await tapNth('.node.mine.can', s))) break;
              await new Promise((r) => setTimeout(r, 130));
              if (await page.evaluate(() => document.querySelectorAll('.node.tgt').length)) break;
              await tapNth('.node.sel', 0);
              await new Promise((r) => setTimeout(r, 130));
            }
          }
          await tapNth('.node.tgt', 0);
          await page.waitForFunction(
            () => document.getElementById('screen-roll').classList.contains('on'), { timeout: 9000 });
          await page.evaluate(() => document.getElementById('screen-roll').click());  // skip the flourish
          await page.waitForFunction(
            () => !document.getElementById('tobattle').disabled, { timeout: 15000 });
          await new Promise((r) => setTimeout(r, 350));
          const m = await page.evaluate(() => {
            const sc = document.getElementById('screen-roll'), b = document.getElementById('tobattle');
            sc.scrollTop = 0;
            const cs = getComputedStyle(sc);
            const floor = sc.getBoundingClientRect().bottom - parseFloat(cs.paddingBottom || 0);
            return { over: Math.round(sc.scrollHeight - sc.clientHeight),
              below: Math.round(b.getBoundingClientRect().bottom - floor),
              pinned: getComputedStyle(b).position };
          });
          roll.push({ w: w, h: h, over: m.over, below: m.below, pinned: m.pinned });
        } catch (e) { roll.push({ w: w, h: h, err: e.message.slice(0, 60) }); }
      }
      const reached = roll.filter((r) => !r.err);
      check('the roll screen was reached at every stage', reached.length === 3,
        roll.map((r) => r.w + 'x' + r.h + (r.err ? ' FAILED: ' + r.err : ' ok')).join(' · '));
      /* prove the subject is present, or the next check passes on a screen that fitted */
      check('…and it really does overflow that stage', reached.length === 3 && reached.every((r) => r.over > 20),
        reached.map((r) => r.w + 'x' + r.h + ': +' + r.over + 'px of content').join(' · '));
      check('⚠⚠ "To the board" is on screen WITHOUT scrolling anything',
        reached.length === 3 && reached.every((r) => r.below <= 1),
        reached.map((r) => r.w + 'x' + r.h + ': ' + (r.below <= 1 ? 'visible' : r.below + 'px below the floor')).join(' · '));
      check('…because it is pinned, not because it happened to fit',
        reached.length === 3 && reached.every((r) => r.pinned === 'sticky'),
        reached.map((r) => r.pinned).join('/'));
    }

    /* ── THE CABINET AROUND IT ───────────────────────────────────────────────────────
       A pinned button is worthless if the stage's bottom edge is below the fold. Measured
       live: the Campaign frame ran document y 205→865 on a phone showing ~664.

       ⭐⭐ 2026-09-02 — THIS WAS A LEDGER AND IT IS A MEASUREMENT NOW. It used to name nine
       cabinets that were taller than a phone and assert the list did not GROW, because
       capping nine games nobody had measured is [[one-fix-every-instance]]'s other half.
       All nine have had their stage pass, the list is empty, and an emptied allowlist
       asserts nothing — so every cabinet on the site is rendered at a phone and asked how
       tall it is.

       ⚠⚠ WHY A RENDER AND NOT A REGEX. The old probe read `height: Npx` out of a
       `-frame iframe` rule, and four things it cannot see all exist in this repo today: an
       `aspect-ratio` cabinet (/games/fork-in-the-road/), a `calc()` one (the Gauntlet), a
       cap that arrives from the LAYOUT rather than the page (`fits-phone`), and a cabinet on
       a page outside `games/`. A regex over one directory is not coverage of a site.

       ⚠⚠ AND THE VIEWPORT HEIGHT IS THE VISIBLE HEIGHT, NOT THE DEVICE HEIGHT. Headless
       Chrome has no toolbars, so `100svh` there IS `innerHeight` — render a 390x844 phone
       and a 784px cabinet sails through, because the ~180px Safari spends on chrome does not
       exist here. 664 and 560 are what a 390 and a 320 phone actually SHOW.

       ⚠ The page's own <style> goes in the BODY, where Jekyll puts it, or a page rule that
       only wins on a tie is measured as if it lost. Same reason PART 2 says so. */
    {
      const LAYOUT_CSS = (read('_layouts/game.html')
        .match(/<style[^>]*>([\s\S]*?)<\/style>/i) || ['', ''])[1];
      check('the game layout still carries the cabinet CSS', /game-frame-wrap/.test(LAYOUT_CSS),
        LAYOUT_CSS.length + ' chars of layout style');

      /* Every page that hosts a cabinet, wherever it lives. `game-frame-wrap` is the class
         the layout styles, so it is the marker — a page that draws a stage some other way
         is not a cabinet and is not this check's business. */
      const CABS = SOURCES.filter((f) => /\.(md|html)$/.test(f) && f.indexOf('_site/') !== 0
        && read(f).indexOf('game-frame-wrap') >= 0 && f !== '_layouts/game.html');
      check('the cabinet sweep found the game pages', CABS.length >= 15,
        CABS.length + ' pages carry a .game-frame-wrap');

      /* ⚠ SCRIPTS OUT — they are Liquid, and the gates they open read localStorage.
         ⛑⛑ `hidden` STAYS ON, AND THAT WAS A REAL BUG IN THIS FILE — 2026-09-08. It used to
         strip every `hidden` attribute, which on a gated page renders BOTH panels at once:
         Blindfold Puzzles was measured as its lock card AND its cabinet stacked, a state no
         player can ever be in, and it reported 548px below the fold where the real figure is
         161. A repro that renders an impossible state is not measuring the page.
         The browser un-hides the path DOWN TO THE CABINET instead (see below) — which is
         exactly the state a player who can play is in. [[audit-numbers-can-be-wrong]] */
      const strip = (s) => liquid(s)
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/src="[^"]*"/gi, 'src="about:blank"');

      const tall = [];
      const below = {};
      let rendered = 0;
      for (const f of CABS) {
        const src = read(f);
        const tmp = path.join(os.tmpdir(), 'pjcc_cab_' + Date.now() + '_' + path.basename(f) + '.html');
        /* ⛑⛑ THE FURNITURE ABOVE THE CABINET IS PART OF THE MEASUREMENT — 2026-09-08. Without
           it this repro asked only "is the cabinet taller than the window", and Notation Blitz
           passed that for six days while being unplayable: 616px of cabinet, which fits, starting
           at y=441, which does not. **A cabinet that fits and starts below the fold is invisible.**
           The 120px stands in for the site header, measured on the live page at 390. */
        const ttl = (src.match(/^title:\s*"?([^"\n]+?)"?\s*$/m) || [, path.basename(path.dirname(f))])[1];
        const dsc = (src.match(/^description:\s*"([^"]+)"/m) || [, ''])[1];
        fs.writeFileSync(tmp,
          '<!doctype html><html><head><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
          '<style>*,*::before,*::after{box-sizing:border-box}html,body{margin:0;background:#1a0f3d}' +
          '.wrapper{max-width:1100px;margin:0 auto;padding:0 28px}</style>' +   // MEASURED, _pjcc-01-core
          '<style>' + LAYOUT_CSS + '</style></head>' +
          '<body><div style="height:120px"></div>' +
          '<main class="page-content"><div class="wrapper">' +
          '<div class="game-page-header"><h1>' + ttl + '</h1><p>' + dsc + '</p></div>' +
          strip(src) + '</div></main></body></html>');

        for (const [w, h] of [[390, 664], [320, 560]]) {
          await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
          /* ⚠ THE CAP ONLY EXISTS UNDER `pointer: coarse`, and here `isMobile: true` is what
             delivers it — not the CDP override PART 2 needs, which a mutation run proved
             redundant at this call site. The assertion below is what keeps that honest. */
          await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
          /* ⚠ ONLY THE ANCESTORS OF THE CABINET. Un-hiding everything stacks a lock card on
             top of the game it locks; un-hiding nothing measures a zero-height box on the four
             pages whose cabinet ships behind a gate. This opens the one path and leaves every
             other hidden panel shut. */
          await page.evaluate(() => {
            document.querySelectorAll('.game-frame-wrap').forEach((wrap) => {
              for (let el = wrap; el && el !== document.body; el = el.parentElement) el.hidden = false;
            });
          });
          await new Promise((r) => setTimeout(r, 120));
          const m = await page.evaluate(() => {
            if (!matchMedia('(pointer: coarse)').matches) return { blind: true };
            const out = [];
            document.querySelectorAll('.game-frame-wrap').forEach((wrap) => {
              /* the stage is the iframe, except where the page builds the iframe on click
                 and stands a placeholder in for it (Checker Town) */
              const stage = wrap.querySelector('iframe') || wrap.firstElementChild;
              if (!stage) return;
              const r = stage.getBoundingClientRect();
              if (r.height < 1) return;
              out.push({ h: Math.round(r.height), w: Math.round(r.width),
                top: Math.round(r.top), bottom: Math.round(r.bottom),
                cls: wrap.className.replace('game-frame-wrap', '').trim() });
            });
            return { stages: out, vh: window.innerHeight };
          });
          if (m.blind) { tall.push(f + ': the coarse-pointer emulation did not take'); break; }
          if (!m.stages.length) { tall.push(f + ': no stage rendered — the repro found nothing to measure'); break; }
          rendered += m.stages.length;
          for (const st of m.stages) {
            if (st.h > m.vh) tall.push(f + ' @' + w + 'x' + h + ': ' + st.h + 'px of cabinet in a ' + m.vh + 'px window');
            if (w === 390) below[f] = Math.max(below[f] || 0, Math.max(0, st.bottom - m.vh));
          }
        }
        fs.unlinkSync(tmp);
      }
      check('the cabinet sweep really rendered the stages', rendered >= CABS.length * 2,
        rendered + ' stage renders across ' + CABS.length + ' pages x 2 phones');
      /* ⛑ THE ONE THAT MATTERS. A cabinet taller than the window has no scroll position that
         shows its bottom edge, and the drag that would find one is eaten by the game's own
         scroller. Fix it in the page — a shorter cabinet, an `aspect-ratio`, or `fits-phone`
         once the game has been driven at 232x505 and 302x616 and come back clean. */
      check('⚠⚠ NO cabinet on the site is taller than the phone showing it', tall.length === 0,
        tall.length ? tall.slice(0, 5).join(' · ')
          : CABS.length + ' cabinets at 390x664 and 320x560, coarse pointer');

      /* ⛑⛑ AND THE SECOND QUESTION, WHICH IS THE ONE THAT BIT HIM — 2026-09-08.
         Nate, from his phone: *"I can hit Start but then it goes to a board and it doesn't do
         anything. I can't select speed either I don't even see it."* Notation Blitz was a 616px
         cabinet in a 664px window — it PASSED the check above — starting at y=441, so 393px of it
         hung below the fold and every control on the title screen was in that 393px.

         ⭐⭐ THIS IS A RATCHET, NOT A PASS/FAIL. Fourteen of eighteen cabinets are partly below the
         fold today, and how much that COSTS depends on what lives in the lost band — for most it
         is letterbox, for Notation Blitz it was every button. Fixing them all blind would be a
         change applied wider than it was measured. So the baseline is written down and may only
         go DOWN: a page that gets worse is red, a page that gets better wants its number lowered
         here in the same commit. Anything not listed must be ZERO. */
      const FOLD_DEBT = {
        'games/reading-room/index.html': 145,
        'games/campaign/index.html': 142, 'games/clearance-delta/index.html': 142,
        'games/duel/index.html': 142, 'games/shogi-island/index.html': 142,
        'games/sky-run/index.html': 142, 'games/tower-defense/index.html': 142,
        'games/pirc-protocol/index.html': 134, 'games/the-gauntlet/index.html': 101,
        'games/dungeon/index.html': 86,
        'games/chess-city/index.html': 66, 'games/sand-mine-depths/index.html': 66,
        'games/space_run/index.html': 46, 'games/murphys-law/index.html': 6,
      };
      const worse = Object.keys(below).filter((f) => (below[f] || 0) > (FOLD_DEBT[f] || 0))
        .map((f) => f + ': ' + below[f] + 'px below the fold, was ' + (FOLD_DEBT[f] || 0));
      const fixed = Object.keys(FOLD_DEBT).filter((f) => (below[f] || 0) < FOLD_DEBT[f])
        .map((f) => f + ' → ' + (below[f] || 0));
      check('⛑ no cabinet hangs further below the fold than it did',
        worse.length === 0,
        worse.length ? worse.slice(0, 4).join(' · ')
          : (fixed.length ? 'IMPROVED, lower these in FOLD_DEBT: ' + fixed.join(' · ')
                          : Object.keys(FOLD_DEBT).length + ' pages still owe, the rest are clean'));
      /* ⚠ THE ONE HE REPORTED IS PINNED AT ZERO, and it is pinned here rather than trusted to
         the map above so that deleting its row cannot quietly re-open it. */
      check('⭐ Notation Blitz is entirely above the fold on a phone',
        (below['games/notation-run/index.html'] || 0) === 0,
        (below['games/notation-run/index.html'] || 0) + 'px below a 664px fold');
    }

    server.close();
  }

  /* ══ PART 2 — nothing iOS would zoom for ═════════════════════════════════════════
     ⚠⚠ THE <style> GOES IN THE BODY, WHERE JEKYLL PUTS IT. A page's own block beats the
     stylesheet on a tie, and that tie is the whole reason the coarse-pointer rule is
     written `input.pt-in` rather than `.pt-in`. Build the probe with the block in the
     head and the check passes on a rule that loses in the real page. */
  /* ⚠ `page.emulateMediaFeatures()` REFUSES `pointer` — puppeteer keeps its own allowlist of
     feature names and that one is not on it ("Unsupported media feature: pointer"). CDP
     itself has no such limit, so the emulation goes in raw.
     ⚠⚠ ORDER MATTERS AND IT COST A RUN. `page.setViewport()` re-sends the whole emulation
     block, which WIPES an Emulation.setEmulatedMedia sent before it — the first attempt put
     the CDP call first and every field came back at its desktop size. The viewport goes
     first, the media override second, and the assertion below is what caught it. */
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const cdp = await page.target().createCDPSession();
  await cdp.send('Emulation.setEmulatedMedia', {
    media: 'screen',
    features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });

  /* ⭐ AND PROVE IT TOOK. Every assertion below is about a rule that only exists inside
     `@media (pointer: coarse)`. If the emulation silently did nothing, the fields would
     measure at their desktop sizes and this check would report the bug it was written to
     catch — as a fact about a browser nobody uses. [[audit-numbers-can-be-wrong]] */
  await page.goto('data:text/html,<meta charset=utf-8>', { waitUntil: 'load' });
  check('the harness is actually emulating a coarse pointer',
    await page.evaluate(() => matchMedia('(pointer: coarse)').matches),
    'without this every size below is a desktop measurement wearing a phone label');

  const byHost = {};
  for (const f of fields) (byHost[f.where] = byHost[f.where] || []).push(f);

  /* ⚠⚠ A FIELD HAS TO BE PROBED INSIDE ITS ANCESTORS, and getting this wrong is what the
     first working run of this check actually reported. Three fields carry no class of their
     own — the Forge's two and the shogi gate's — and they are styled by DESCENDANT rules
     (`.forge-field input`, `.sgate-carve input`). Dropped on a bare <body> they matched
     nothing and measured 13.33px, which is Chrome's DEFAULT input size, not theirs. Two of
     the three were false positives: `.sgate-carve input` is 1.2rem and was never a problem.
     ⭐ A NUMBER THAT HAPPENS TO LAND ON THE RIGHT SIDE OF THE LINE IS STILL NOT A
     MEASUREMENT. [[audit-numbers-can-be-wrong]]

     So each field is wrapped in two nested divs wearing every class its own file mentions.
     That satisfies any `.container input` / `.a .b input` rule the file could be relying on,
     without this test having to parse the page's DOM. It can in principle over-match — a
     class from elsewhere in the same file pulling in a rule this field never sees — and
     that direction is the safe one: it reports something to look at rather than staying
     quiet about a field iOS would zoom for. */
  const classesIn = (src) => {
    const out = {};
    let m; const RE = /class\s*=\s*["']([^"']+)["']/g;
    while ((m = RE.exec(src))) m[1].trim().split(/\s+/).forEach((c) => { if (c && !/[{}<>]/.test(c)) out[c] = 1; });
    return Object.keys(out).slice(0, 400).join(' ');
  };

  const small = [];
  let measured = 0;
  for (const host of Object.keys(byHost)) {
    const own = /\.(md|html)$/.test(host) ? styleBlocks(read(host)) : '';
    const ctx = classesIn(read(host));
    const markup = byHost[host]
      .map((f, i) => '<div class="' + ctx + '"><div class="' + ctx + '">' +
        '<' + f.tag + ' data-probe="' + i + '"' + f.attrs.replace(/\/\s*$/, '') + '>' +
        (f.tag === 'textarea' ? '</textarea>' : '') + '</div></div>')
      .join('');
    const tmp = path.join(os.tmpdir(), 'pjcc_zoom_' + Date.now() + '_' + path.basename(host) + '.html');
    fs.writeFileSync(tmp,
      '<!doctype html><html><head><meta charset="utf-8">' +
      (standalone(host) ? '' : '<style>' + siteCss + '</style>') +
      '</head><body>' + markup +
      (own ? '<style>' + own + '</style>' : '') +
      '</body></html>');
    await page.goto('file:///' + tmp.split(path.sep).join('/'), { waitUntil: 'load' });
    const sizes = await page.evaluate(() => [...document.querySelectorAll('[data-probe]')]
      .map((el) => ({ px: parseFloat(getComputedStyle(el).fontSize),
                      cls: (el.getAttribute('class') || '(no class)') })));
    fs.unlinkSync(tmp);
    measured += sizes.length;
    sizes.forEach((s) => { if (s.px < 16) small.push(host + ' → ' + s.cls + ' @ ' + s.px + 'px'); });
  }

  check('every text field computes to 16px+ with a coarse pointer', small.length === 0,
    small.length ? small.join(' · ') : measured + ' fields measured in their own cascade');

  /* ══ PART 3 — the first-1,000 bar's ✕ is its own tap (12-12) ═════════════════════
     The back-to-top pawn sat on it, and hidden it still took the tap: the bar could not be closed. The real
     script draws the bar here (signed out, a count of 3), under the real pawn from _layouts/default.html. */
  console.log('\n── THE BAR\'S ✕ IS ITS OWN TAP ───────────────────────────\n');
  const pawn = /<button class="back-to-top"[^>]*>[^<]*<\/button>/.exec(read('_layouts/default.html'));
  check('the pawn was read out of the default layout', !!pawn);
  const barPage = path.join(os.tmpdir(), 'pjcc_f100k_' + Date.now() + '.html');
  fs.writeFileSync(barPage, '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0"><style>' + siteCss + '</style>' +
    '<script>try { localStorage.clear(); } catch (e) {}' +
    'window.PJCC = { ready: Promise.resolve(), getProfile: function () { return null; }, db: function () { return {' +
    ' from: function () { return { select: function () { return Promise.resolve({ count: 3 }); } }; } }; } };</script>' +
    '</head><body><main style="height:3000px"></main>' + (pawn ? pawn[0] : '') +
    '<script>' + read('assets/js/pjcc-first100k.js') + '</script></body></html>');
  for (const w of [320, 390, 1512]) {
    const phone = w < 600, kind = phone ? 'coarse' : 'fine';
    await page.setViewport({ width: w, height: phone ? 844 : 945, isMobile: phone, hasTouch: phone });
    await cdp.send('Emulation.setEmulatedMedia', { media: 'screen',
      features: [{ name: 'pointer', value: kind }, { name: 'any-pointer', value: kind }] });
    await page.goto('file:///' + barPage.split(path.sep).join('/'), { waitUntil: 'load' });
    const up = await page.waitForSelector('.f100k.is-in', { timeout: 8000 }).then(() => true, () => false);
    if (!up) { check(w + 'px: the bar came up', false, 'the script drew no bar'); continue; }
    await new Promise((r) => setTimeout(r, 500));               // its .34s slide
    const seen = [];
    for (const shown of [false, true]) {
      seen.push(await page.evaluate(async (shown) => {
        const btt = document.getElementById('back-to-top');
        btt.classList.toggle('is-visible', shown);              // pjcc-eggs.js does this past 400px of scroll
        await new Promise((r) => setTimeout(r, 400));           // its .3s fade
        const x = document.querySelector('.f100k-x').getBoundingClientRect();
        const b = btt.getBoundingClientRect(), bar = document.querySelector('.f100k').getBoundingClientRect();
        const at = (r) => document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { xTap: !!(at(x) && at(x).closest('.f100k-x')), pawnTap: at(b) === btt,
          gap: Math.round(bar.top - b.bottom), x: [Math.round(x.left + x.width / 2), Math.round(x.top + x.height / 2)] };
      }, shown));
    }
    const [hid, vis] = seen;
    check(w + 'px: the bar\'s ✕ is what a finger lands on, the pawn hidden or showing', hid.xTap && vis.xTap,
      'hidden ' + hid.xTap + ' · showing ' + vis.xTap);
    check('…the showing pawn rides 12px above the bar and takes its own tap', Math.abs(vis.gap - 12) <= 1 && vis.pawnTap,
      'gap ' + vis.gap + 'px · tap ' + vis.pawnTap);
    check('…the hidden pawn takes no tap', !hid.pawnTap);
    if (phone) await page.touchscreen.tap(vis.x[0], vis.x[1]); else await page.mouse.click(vis.x[0], vis.x[1]);
    await new Promise((r) => setTimeout(r, 450));               // the bar leaves after 320ms
    check('…and a tap on the ✕ closes the bar', await page.evaluate(() =>
      !document.getElementById('f100k') && !document.documentElement.classList.contains('has-f100k')));
  }

  /* ══ PART 4 — the bar's one button reads on every theme (12-28) ══════════════════
     `body.theme-bw a` and `body.theme-studio a` (0,1,2) outranked `.f100k-go`: #aaa or #caa24a on gold, 1.4:1,
     on every cream page. Same bar, same script, each body class the site ships; at rest and under a mouse. */
  console.log('\n── THE BAR\'S BUTTON READS ON EVERY THEME ──────────────\n');
  const barHtml = fs.readFileSync(barPage, 'utf8'), BODY = '</head><body><main';  // ⚠ the site's CSS says "<body>" too
  check('the bar page has the one <body> a theme goes on', barHtml.split(BODY).length === 2);
  await page.setViewport({ width: 1280, height: 800, isMobile: false, hasTouch: false });
  await cdp.send('Emulation.setEmulatedMedia', { media: 'screen',
    features: [{ name: 'pointer', value: 'fine' }, { name: 'any-pointer', value: 'fine' }] });
  for (const theme of ['theme-bw', 'theme-studio', 'theme-hall', '']) {
    fs.writeFileSync(barPage, barHtml.replace(BODY, '</head><body class="' + theme + '"><main'));
    await page.goto('file:///' + barPage.split(path.sep).join('/'), { waitUntil: 'load' });
    const up = await page.waitForSelector('.f100k.is-in', { timeout: 8000 }).then(() => true, () => false);
    if (!up) { check((theme || 'no theme') + ': the bar came up', false, 'the script drew no bar'); continue; }
    await new Promise((r) => setTimeout(r, 500));               // its .34s slide, or the hover misses
    const read = () => page.evaluate(() => {
      const a = document.querySelector('.f100k-go'), cs = getComputedStyle(a);
      const L = (c) => { const m = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const f = L(cs.color), b = L(cs.backgroundColor);
      return { body: document.body.className, text: a.textContent, color: cs.color, bg: cs.backgroundColor,
        ratio: (Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05) };
    });
    const rest = await read();
    await page.hover('.f100k-go');
    await new Promise((r) => setTimeout(r, 250));              // its .14s transition
    const over = await read();
    const name = (theme || 'no theme') + ': "' + rest.text + '"';
    check(name + ' reads at 4.5:1 or better', rest.body === theme && rest.ratio >= 4.5,
      rest.color + ' on ' + rest.bg + ' = ' + rest.ratio.toFixed(2) + ':1');
    check('…and under the mouse', over.ratio >= 4.5, over.color + ' on ' + over.bg + ' = ' + over.ratio.toFixed(2) + ':1');
  }
  /* a fingertip: a 44px disc on each control's center (or on its `aim` inside it), tapped at 65 points. Parts 5 and 7. */
  const tap = (sels, aim) => page.evaluate((sels, aim) => {
    const nm = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '');
    const out = { n: 0, taps: 0, miss: [], count: {}, thin: 0, rows: 0 };
    for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
      out.n++; out.count[sel] = (out.count[sel] || 0) + 1;
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const r = el.getBoundingClientRect(), a = aim ? el.querySelector(aim).getBoundingClientRect() : r;
      const cx = a.left + a.width / 2, cy = a.top + a.height / 2;
      if (r.width < 44 && r.height < 44) out.thin++;
      const pts = [];
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i * i + j * j <= 16) pts.push([i * 21 / 4, j * 21 / 4]);
      for (let k = 0; k < 16; k++) pts.push([21 * Math.cos(k * Math.PI / 8), 21 * Math.sin(k * Math.PI / 8)]);
      let bad = null;
      for (const [dx, dy] of pts) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;      // off the glass: no finger lands there
        out.taps++;
        const hit = document.elementFromPoint(x, y);
        if (!hit || (hit !== el && !el.contains(hit))) {
          const o = hit && hit.closest('a[href], button'), q = o && o.getBoundingClientRect();
          bad = { at: Math.round(dx) + ',' + Math.round(dy), hit: hit ? nm(o || hit) : 'nothing',
            apart: q ? Math.hypot(q.left + q.width / 2 - cx, q.top + q.height / 2 - cy) : Infinity };
          break;
        }
      }
      if (bad) out.miss.push(Object.assign(bad, { sel, text: (el.textContent || '').trim().slice(0, 14) }));
    }
    out.rows = new Set([...document.querySelectorAll('.tag-post-tags a.tag')].map((c) => Math.round(c.getBoundingClientRect().top))).size;
    return out;
  }, sels, aim || '');
  const TOUCH = [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' },
    { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }];

  /* ══ PART 5 — a finger lands on what it aimed at (12-31) ═════════════════════════
     A 172-page phone crawl found these under 44px. Each is drawn from its real template under the real
     stylesheet, touch emulated, at three phone widths and on its side, and a fingertip, a 44px disc on each
     one's center, is tapped at 65 points: every point must land on that control. A box too small misses; a
     neighbor's box reaching in lands on the neighbor. ⚠ A HIT TEST, not a size read: the fixes are invisible
     ::after boxes. ⚠ Radius 21, not 22: Chrome answers a hit up to a pixel early (a box at 100–144 answered
     from 99.05), so at 22 two boxes that tile exactly would fail. */
  console.log('\n── A FINGER LANDS ON WHAT IT AIMED AT ─────────────────\n');
  {
    const FILE = 'file:///' + ROOT.replace(/\\/g, '/');
    const first = (src, re) => (re.exec(src) || [''])[0];
    const titleOf = (s) => (/^title:\s*"?(.*?)"?\s*$/m.exec(s) || [, ''])[1];
    /* the real post with the most tags, plus the two shortest tags anywhere: a chip under 44px wide is what the
       ghost's min-width is for */
    const posts = fs.readdirSync(path.join(ROOT, '_posts')).filter((n) => n.endsWith('.md')).map((n) => {
      const s = read('_posts/' + n), t = /^tags:\s*\[([^\]]*)\]/m.exec(s);
      return { title: titleOf(s), tags: t ? t[1].split(',').map((x) => x.trim()).filter(Boolean) : [] };
    }).sort((a, b) => b.tags.length - a.tags.length);
    const tagPages = fs.readdirSync(path.join(ROOT, '_tag_pages')).filter((n) => n.endsWith('.md')).map((n) => read('_tag_pages/' + n));
    const shortest = tagPages.map((s) => (/^tag:\s*"?(.*?)"?\s*$/m.exec(s) || [, ''])[1]).filter(Boolean).sort((a, b) => a.length - b.length);
    const names = [...new Set([...posts[0].tags, ...shortest.slice(0, 2)])];
    const chips = (active) => names.map((t, i) => '<a href="#" class="tag' + (active && !i ? ' tag-active' : '') + '">' + t + '</a>').join('\n');

    const tagSrc = read('_layouts/tag.html');
    const tagPage = '<div class="tag-page">' + liquid(first(tagSrc, /<header class="tag-header">[\s\S]*?<\/header>/)) +
      '<div class="tag-post-list">' + liquid(first(tagSrc, /<article class="tag-post-card">[\s\S]*?<\/article>/)
        .replace(/\{\{ post\.date[^}]*\}\}/, 'March 18, 2026').replace(/\{\{ post\.title \}\}/, posts[0].title)
        .replace(/\{% for t in post\.tags %\}[\s\S]*?\{% endfor %\}/, chips(true))) + '</div></div>';
    const postTags = '<article class="post"><header class="post-header">' + liquid(first(read('_layouts/post.html'),
      /<div class="blog-tags">[\s\S]*?\{% endfor %\}\s*<\/div>/).replace(/\{% for tag in page\.tags %\}[\s\S]*?\{% endfor %\}/, chips(false))) +
      '</header></article>';
    const tagIndex = '<div class="tag-page">' + liquid(first(read('tags.html'), /<ul class="tag-index">[\s\S]*?<\/ul>/)
      .replace(/\{% for tag_page[\s\S]*?\{% endfor %\}/, tagPages.map(titleOf).sort().slice(0, 8)
        .map((t) => '<li><a href="#">' + t + ' (1)</a></li>').join('\n'))) + '</div>';
    const navs = ['_layouts/character.html', '_layouts/location.html']
      .map((f) => liquid(first(read(f), /<div class="character-top-nav">[\s\S]*?<\/div>/))).join('') +
      liquid(first(read('_layouts/evolution.html'), /<div class="character-top-nav">[\s\S]*?<\/div>\s*<\/div>/)
        .replace(/\{% if page\.category == 'location' %\}[\s\S]*?\{% else %\}/, '').replace(/\{\{ page\.category[^}]*\}\}/, 'Character'));
    const halls = fs.readdirSync(path.join(ROOT, 'games')).filter((n) => n.endsWith('.md')).map((n) => read('games/' + n))
      .filter((s) => /class="hall-bar"/.test(s))
      .map((s) => liquid(first(s, /<div id="games-hall"[^>]*>/) + first(s, /<div class="hall-bar">[\s\S]*?<\/div>/)) + '</div>').join('');
    const card = first(liquid(read('characters.md')), /<div class="char-flip-card">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/)
      .replace('class="char-flip-card"', 'class="char-flip-card is-focused"');
    const edu = read('educators.md');
    const header = liquid(read('_includes/site-header.html')
      .replace(/\{\{\s*'(\/assets\/[^']+)'\s*\|\s*relative_url\s*\}\}/g, FILE + '$1'));
    const live = (read('_config.yml').match(/^socials:\r?\n((?:[ \t]+.*\r?\n)+)/m) || [, ''])[1].split(/^\s*-\s+name:\s*/m).slice(1)
      .filter((e) => /^\s+live:\s*true\b/m.test(e)).map((e) => e.split(/\r?\n/)[0].trim().replace(/^"|"$/g, ''));
    const footer = liquid(first(read('_layouts/default.html'), /<footer class="site-footer">[\s\S]*?<\/footer>/)
      .replace(/\{%-?\s*include socials\.html\s*-?%\}/, '<nav class="footer-social">' + live.map((n) => '<a href="#">' + n + '</a>').join('') + '</nav>'));

    const tapPage = path.join(os.tmpdir(), 'pjcc_taps_' + Date.now() + '.html');
    fs.writeFileSync(tapPage, '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
      '<style>' + siteCss.replace(/\/assets\/fonts\//g, FILE + '/assets/fonts/') + '</style>' +
      '<style>*,*::before,*::after{transition:none!important}</style></head><body class="theme-hall">' + header +
      '<main class="page-content"><div class="wrapper">' +
      [tagPage, postTags, tagIndex, navs, halls,
        '<div class="char-flip-page"><div class="char-flip-grid char-rail">' + card + card + '</div></div>',
        first(read('chess-lessons.md'), /<div class="cl-endgame" id="cl-endgame">[\s\S]*?<\/a>\s*<\/div>/),
        '<div class="page-body"><div class="ed-free">' + (edu.match(/<div class="ed-free-cta">[\s\S]*?<\/div>/g) || []).join('') + '</div></div>']
        .map((h) => '<section style="margin:0 0 64px">' + h + '</section>').join('') +
      '</div></main>' + footer + '<style>' + styleBlocks(edu) + '</style></body></html>');

    const SELS = ['.site-marks > .site-mark', '.footer-social a', '.tag-back a', '.tag-post-tags a.tag', '.tag-post-title a',
      '.blog-tags a.tag', '.tag-index a', '.character-top-nav a', '.hall-back', '.hall-trophy', '.char-flip-card.is-focused .char-flip-link',
      '#eg-link', '#ek-print'];
    for (const [w, h] of [[320, 844], [390, 844], [430, 932], [844, 390]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await cdp.send('Emulation.setEmulatedMedia', { media: 'screen', features: TOUCH });
      await page.goto('file:///' + tapPage.split(path.sep).join('/'), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const touch = await page.evaluate(() => matchMedia('(hover: none)').matches && matchMedia('(pointer: coarse)').matches);
      const m = await tap(SELS);
      if (w === 320) check('the tap fixtures hold every control, touch emulated, the chips wrapping and some under 44px',
        touch && SELS.every((s) => m.count[s]) && m.rows >= 2 && m.thin >= 5,
        'touch ' + touch + ' · ' + SELS.filter((s) => !m.count[s]).map((s) => 'no ' + s).concat(m.n + ' controls', m.rows + ' chip rows', m.thin + ' drawn under 44').join(' · '));
      await page.goto('file:///' + barPage.split(path.sep).join('/'), { waitUntil: 'load' });
      const up = await page.waitForSelector('.f100k.is-in', { timeout: 8000 }).then(() => true, () => false);
      await new Promise((r) => setTimeout(r, 500));               // its .34s slide
      const b = up ? await tap(['.f100k-go', '.f100k-x']) : { n: 0, taps: 0, miss: ['the bar never came up'] };
      /* ⚑ ONE NEAR-MISS, BOUNDED: at 320 the header is at its floor (_pjcc-01-core.scss: "not a tuning knob") and
         cW.com's center sits 43.9px from ⌕'s, so their boxes meet within 0.1px and the early pixel goes to ⌕.
         Passed while they stay 43.5px apart; any closer is a miss. */
      const floor = m.miss.filter((x) => x.sel === '.site-marks > .site-mark' && /cmdk-trigger/.test(x.hit) && x.apart >= 43.5);
      const miss = m.miss.filter((x) => floor.indexOf(x) < 0).concat(b.miss)
        .map((x) => (typeof x === 'string' ? x : '"' + x.text + '" at ' + x.at + ' → ' + x.hit));
      check(w + 'x' + h + ': a finger lands on every control it aims at, anywhere in a 44px disc', miss.length === 0 && b.n === 2,
        miss.length ? miss.length + ' miss: ' + miss.slice(0, 5).join(' · ') : (m.n + b.n) + ' controls, ' + (m.taps + b.taps) + ' taps' +
        floor.map((x) => ' · cW.com and ⌕ ' + x.apart.toFixed(1) + 'px apart, at the header floor').join(''));
    }
    fs.unlinkSync(tapPage);
  }

  /* ══ PART 6 — a post's sections are h2s, drawn as the h3s were (12-31) ═══════════
     _layouts/post.html promotes a post's ### a level (h1 → h3 skipped one). The promoted heading has its own rule;
     this holds it to the h3's look under the real stylesheet, on the cream sheet a post is read on. */
  console.log('\n── A POST\'S SECTIONS: h2s DRAWN AS THE h3s WERE ──────────\n');
  {
    check('post.html promotes a post\'s ### to h2.post-h, and leaves a post with a real ## alone',
      /contains '<h2' -%\}\s*\{\{ content \}\}\s*\{%- else -%\}\s*\{\{ content \| replace: '<h3 ', '<h2 class="post-h" ' \| replace: '<h3>', '<h2 class="post-h">' \| replace: '<\/h3>', '<\/h2>' \}\}/
        .test(read('_layouts/post.html')));
    const P = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textTransform', 'color', 'marginTop',
      'marginBottom', 'paddingTop', 'paddingBottom', 'borderBottomWidth', 'borderBottomStyle', 'textAlign'];
    const hp = path.join(os.tmpdir(), 'pjcc_posth_' + Date.now() + '.html');
    fs.writeFileSync(hp, '<!doctype html><html><head><meta charset="utf-8"><style>' + siteCss + '</style></head>' +
      '<body class="theme-bw"><article class="post"><div class="post-content"><p>x</p><h3 id="a">What I worked on:</h3>' +
      '<p>x</p><h2 class="post-h" id="b">What I worked on:</h2><p>x</p></div></article></body></html>');
    await page.goto('file:///' + hp.split(path.sep).join('/'), { waitUntil: 'load' });
    const d = await page.evaluate((P) => {
      const a = getComputedStyle(document.getElementById('a')), b = getComputedStyle(document.getElementById('b'));
      return P.filter((p) => a[p] !== b[p]).map((p) => p + ' ' + a[p] + ' → ' + b[p]);
    }, P);
    check('…and an h2.post-h computes exactly as the h3 did', d.length === 0, d.length ? d.join(' · ') : P.length + ' properties equal');
    fs.unlinkSync(hp);
  }

  /* ══ PART 7 — the cast map takes a finger (12-31, #60) ══════════════════════════════
     /constellation/ drew its 800×480 map 188px wide at 320: circles 8–15px, names 3px, Maxwell and Argus 10px apart.
     Drawn from constellation.md under the real stylesheet and its own script, in the page layout's frame: up to 760px
     the map is TALL, a fingertip on each circle lands on that character and on no other, and the box has the
     drawing's shape BEFORE the script runs, so nothing under the map moves when it lands. 761 is the wide map at
     its smallest; 760 and 761 hold the stylesheet's switch and the script's to the same pixel. */
  console.log('\n── THE CAST MAP TAKES A FINGER ─────────────────────────\n');
  {
    const FILE = 'file:///' + ROOT.replace(/\\/g, '/');
    const body = liquid(read('constellation.md').replace(/\{\{\s*'(\/assets\/[^']+)'\s*\|\s*relative_url\s*\}\}/g, FILE + '$1'));
    const shell = (b) => '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
      '<style>' + siteCss.replace(/\/assets\/fonts\//g, FILE + '/assets/fonts/') + '</style>' +
      '<style>*,*::before,*::after{transition:none!important}</style></head><body><main class="page-content"><div class="wrapper">' +
      '<div class="page-card"><h1 class="page-title">Character Constellation</h1><div class="page-body">' + b +
      '</div></div></div></main></body></html>';
    const mapPage = path.join(os.tmpdir(), 'pjcc_const_' + Date.now() + '.html'), barePage = mapPage.replace('.html', '_bare.html');
    fs.writeFileSync(mapPage, shell(body));
    fs.writeFileSync(barePage, shell(body.replace(/<script src="[^"]*pjcc-constellation\.js"[^>]*><\/script>/, '')));
    const shape = () => page.evaluate(() => {
      const svg = document.querySelector('.constellation-svg'), r = svg.getBoundingClientRect(), vb = svg.getAttribute('viewBox').split(' ').map(Number);
      return { vb: vb.join(' '), ratio: r.height / r.width, name: Math.min(...[...document.querySelectorAll('.const-label')].map((t) => t.getBoundingClientRect().height)) };
    });
    check('the cast map\'s script is on the page, and it holds six characters', /pjcc-constellation\.js/.test(body) && (body.match(/class="const-node-group"/g) || []).length === 6);
    for (const [w, h] of [[320, 700], [390, 844], [430, 932], [760, 900], [761, 900], [844, 390]]) {
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await cdp.send('Emulation.setEmulatedMedia', { media: 'screen', features: TOUCH });
      await page.goto('file:///' + barePage.split(path.sep).join('/'), { waitUntil: 'load' });
      const before = await shape();
      await page.goto('file:///' + mapPage.split(path.sep).join('/'), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const g = await shape(), t = await tap(['.const-node-group'], 'circle');
      const tall = w <= 760, want = tall ? [240, 340] : [800, 480], ratio = want[1] / want[0];
      const off = (x) => Math.abs(x / ratio - 1), miss = t.miss.map((x) => '"' + x.text + '" at ' + x.at + ' → ' + x.hit);
      check(w + 'x' + h + ': the map is ' + (tall ? 'tall' : 'wide') + ', its box that shape before the script runs, and a finger lands on all six' + (tall ? ', their names readable' : ''),
        g.vb === '0 0 ' + want.join(' ') && off(g.ratio) < 0.005 && off(before.ratio) < 0.005 && t.n === 6 && !miss.length && (!tall || g.name >= 12),
        'viewBox ' + g.vb + ' · box off its shape by ' + (off(before.ratio) * 100).toFixed(1) + '% before the script, ' + (off(g.ratio) * 100).toFixed(1) + '% after · ' +
        t.n + ' characters, ' + t.taps + ' taps' + (miss.length ? ' · ' + miss.length + ' miss: ' + miss.slice(0, 4).join(' · ') : '') + ' · names ' + g.name.toFixed(1) + 'px');
    }
    fs.unlinkSync(mapPage); fs.unlinkSync(barePage);
  }

  /* ══ PART 8 — the guest pill's → keeps its word (12-31, #61) ══════════════════════════
     On a 390 phone "Save your profile across every game & device →" broke with the → alone on line two. Drawn as
     pjcc-profile-bar.js writes it, under the real stylesheet, in a bar every 2px from 250 to 420 wide (a 320 phone's
     bar to a 460's): the → shares its line with "device", no line ends on the "&", and the pill stays 44px tall,
     the box the guest bar holds from first paint (_pjcc-14-profile.scss). Swept twice: as shipped, and without
     text-wrap: balance (Safari before 17.5), where the &nbsp; alone must hold "device" to the →. */
  console.log('\n── THE GUEST PILL\'S → KEEPS ITS WORD ──────────────────\n');
  {
    const pill = (/'(<button id="pjcc-offer"[^']*<\/button>)'/.exec(read('assets/js/pjcc-profile-bar.js')) || [, ''])[1];
    const pp = path.join(os.tmpdir(), 'pjcc_pill_' + Date.now() + '.html');
    fs.writeFileSync(pp, '<!doctype html><html><head><meta charset="utf-8">' +
      '<style>' + siteCss.replace(/\/assets\/fonts\//g, 'file:///' + ROOT.replace(/\\/g, '/') + '/assets/fonts/') + '</style></head>' +
      '<body><div id="pjcc-profile-bar" class="pjcc-bar pjcc-bar-quiet">' + pill + '</div></body></html>');
    await page.setViewport({ width: 500, height: 400, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto('file:///' + pp.split(path.sep).join('/'), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const sweep = (older) => page.evaluate((older) => {
      const bar = document.getElementById('pjcc-profile-bar'), b = document.getElementById('pjcc-offer'), bad = [];
      b.style.setProperty('text-wrap', older ? 'wrap' : '');
      let n = 0, two = 0;
      for (let w = 250; w <= 420; w += 2, n++) {
        bar.style.width = w + 'px';
        const tn = b.firstChild, lines = [];
        let top = null;
        for (let i = 0; i < tn.length; i++) {
          const rg = document.createRange(); rg.setStart(tn, i); rg.setEnd(tn, i + 1);
          const q = rg.getClientRects()[0]; if (!q) continue;
          if (top === null || Math.abs(q.top - top) > 4) { lines.push(''); top = q.top; }
          lines[lines.length - 1] += tn.data[i];
        }
        const L = lines.map((l) => l.trim()), hgt = b.getBoundingClientRect().height;
        if (L.length > 1) two++;
        if (L.length > 2 || !/device\s→$/.test(L[L.length - 1]) || (!older && L.some((l) => /&$/.test(l))) || hgt > 44.5) bad.push(w + 'px: ' + L.join(' / ') + ' (' + Math.round(hgt) + 'px)');
      }
      return { n, two, bad };
    }, older);
    const shipped = await sweep(false), older = await sweep(true);
    check('the guest pill\'s → keeps "device" on its line, no line ends on the "&", and it stays 44px, in a bar 250–420px wide',
      pill && shipped.two > 10 && !shipped.bad.length,
      shipped.bad.length ? shipped.bad.length + ' widths: ' + shipped.bad.slice(0, 3).join(' · ') : shipped.n + ' widths, ' + shipped.two + ' of them on two lines');
    check('…and without text-wrap: balance, the &nbsp; still holds "device" to the →', older.two > 10 && !older.bad.length,
      older.bad.length ? older.bad.length + ' widths: ' + older.bad.slice(0, 3).join(' · ') : older.n + ' widths, ' + older.two + ' of them on two lines');
    fs.unlinkSync(pp);
  }

  fs.unlinkSync(barPage);

  await browser.close();
  console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
  process.exit(fail === 0 ? 0 : 1);
})();
