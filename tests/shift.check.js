/* shift.check.js — a late box holds its height, so a page does not jump on a slow phone (12-29).
 *   1. No page's own <style> comes after a blocking <script src>: the browser paints while it waits, unstyled.
 *   2. The leaderboard ships the tabs pjcc-leaderboard.js draws, label for label, the same one active.
 *   3. What fills late holds a height until it does: the board and its pip legend, the Park Tables room, /watch/'s
 *      and /wc/'s shelves, /wc/'s best predictors (test:wc gives their place back), /dossier/'s Forge card and greeting,
 *      /collection/'s count, a game page's account bar.
 *   4. /pjcc/'s ticker: the reel's box stretches, and the reel waits for its setup (with a failsafe).
 *   5. Every Evolution Log render carries its real width and height.
 * The pill is held in mobile.check.js, by rendering it. Run: npm run test:shift */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) { if (ok) pass++; else fail++; console.log('  ' + (ok ? '✓' : '✗') + ' ' + name + (detail ? '\n      ' + detail : '')); }
const keep = (m) => m.replace(/[^\n]/g, ' ');

/* ── 1 ── */
{
  const files = execSync('git ls-files "*.md" "*.html"', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean)
    .filter((f) => !/^(node_modules|tests|docs|private|_includes|_sass|assets)\//.test(f));
  const late = [];
  let pages = 0;
  for (const f of files) {
    let s = read(f);
    if (!/^---\n/.test(s) && !f.startsWith('_layouts/')) continue;
    pages++;
    s = s.replace(/^---\n[\s\S]*?\n---\n/, keep)
      .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, keep)
      .replace(/<!--[\s\S]*?-->/g, keep)
      .replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (m, a, t, body, z) => a + keep(body) + z);
    const blocking = /<script\b(?=[^>]*\bsrc=)(?![^>]*\b(?:defer|async)\b)(?![^>]*type=["']module["'])[^>]*>/gi;
    let m, firstBlock = -1;
    while ((m = blocking.exec(s))) { firstBlock = m.index; break; }
    if (firstBlock < 0) continue;
    const re = /^<style\b/gm;
    while ((m = re.exec(s))) if (m.index > firstBlock) late.push(f + ':' + s.slice(0, m.index).split('\n').length);
  }
  check('no page\'s own <style> waits behind a blocking <script src>', late.length === 0,
    late.length ? 'move it above the markup: ' + late.join(', ') : pages + ' pages and layouts read');
}

/* ── 2 ── */
{
  const js = read('assets/js/pjcc-leaderboard.js');
  const src = (js.match(/var BOARDS = (\[[\s\S]*?\n\s*\]);/) || [])[1];
  let boards = [];
  try { boards = vm.runInNewContext(src); } catch (e) { boards = []; }
  const active = (js.match(/var active = '([^']+)'/) || [])[1];
  const want = boards.map((b) => (b.key === active ? '*' : '') + b.label);
  const bar = (read('leaderboards.md').match(/<div class="lb-tabs" id="lb-tabs">([\s\S]*?)<\/div>/) || [])[1] || '';
  const have = [...bar.matchAll(/<button class="lb-tab( active)?">([^<]*)<\/button>/g)].map((x) => (x[1] ? '*' : '') + x[2]);
  check('the leaderboard ships the tabs buildTabs() draws', want.length > 0 && want.join('|') === have.join('|'),
    'pjcc-leaderboard.js: ' + (want.join(' · ') || '(BOARDS not found)') + '\n      leaderboards.md:     ' + (have.join(' · ') || '(no tabs in the markup)'));
}

/* ── 3 ── */
{
  const lb = read('leaderboards.md'), pt = read('games/park-tables/index.html');
  const vid = read('_sass/_pjcc-34-video.scss'), vjs = read('assets/js/pjcc-video.js');
  const wcCss = read('_sass/_pjcc-32-wc.scss'), wc = read('wc.md');
  const dos = read('dossier.md'), col = read('collection.md'), game = read('_layouts/game.html'), bar = read('_sass/_pjcc-14-profile.scss');
  const failHides = (sel) => new RegExp('\\.catch\\(function \\(\\) \\{[^}]*querySelectorAll\\(\'[^\']*' + sel + '[^\']*\'\\)[^}]*hidden = true').test(vjs);
  const greet = dos.indexOf('function renderGreet'), firstSrc = dos.search(/<script src=/);
  const greetJs = greet < 0 ? '' : dos.slice(greet, dos.indexOf('</script>', greet));
  const guest = game.indexOf("bar.setAttribute('data-guest', '')"), dispatch = game.indexOf('<div class="game-dispatch">');
  const mover = guest < 0 ? '' : game.slice(game.lastIndexOf('<script>', guest), game.indexOf('</script>', guest));
  const movesAtParse = /localStorage\.getItem\('pjcc\.codename'\)/.test(mover) && /here = document\.currentScript/.test(mover) &&
    /here\.parentNode\.insertBefore\(bar, here\.nextSibling\)/.test(mover);
  const held = [
    ['the board, while it reads "Tuning in…"', /<p class="lb-empty lb-tuning">Tuning in…<\/p>/.test(lb) && /\.lbtv-screen:has\(\.lb-tuning\)\s*\{\s*min-height:\s*\d/.test(lb)],
    ['the board\'s pip legend from 700 wide, until it is built (and given back if it never is), its rungs on two lines in either font',
      /<div class="lb-legend" id="lb-legend" data-pending><\/div>/.test(lb) && /^\.lb-legend\[data-pending\]\s*\{\s*display:\s*none;?\s*\}/m.test(lb) &&
      /@media \(min-width:\s*700px\)\s*\{\s*\.lb-legend-rungs\s*\{\s*min-height:\s*\d+px;?\s*\}\s*\.lb-legend\[data-pending\]\s*\{[^}]*visibility:\s*hidden;[^}]*min-height:\s*\d+px;?\s*\}\s*\}/.test(lb) &&
      /el\.removeAttribute\('data-pending'\);\s*\n\s*return true;/.test(lb) &&
      /addEventListener\('load', function \(\) \{[^}]*hasAttribute\('data-pending'\)\) \{ el\.removeAttribute\('data-pending'\); el\.hidden = true; \}/.test(lb)],
    ['the Park Tables room, while it walks to the park', /<div id="pt-app"><p class="lb-empty">/.test(pt) && /#pt-app > \.lb-empty:only-child\s*\{\s*min-height:\s*100vh/.test(pt)],
    ['/watch/\'s shelves, until the list arrives (and not after it fails)', /\[data-video-shelves\]:empty\s*\{\s*min-height:\s*\d/.test(vid) && failHides('data-video-shelves')],
    ['/wc/\'s shelf, until the list arrives (and not after it fails)', /<section class="wc-card wc-watch"[^>]*>[\s\S]*?<div class="vid-host" data-video-shelf="wc2026"><\/div>/.test(wc) &&
      /^\.wc-watch > \[data-video-shelf\]:empty\s*\{\s*aspect-ratio:[^}]*\}\s*\n@media \(min-width: 601px\) \{ \.wc-watch > \[data-video-shelf\]:empty\s*\{\s*aspect-ratio:/m.test(wcCss) && failHides('\\[data-video-shelf\\]')],
    ['/wc/\'s best predictors, until the account fills the board or gives its place back', /<section class="wc-card wc-leaders" id="wc-leaders" data-pending>/.test(wc) &&
      /^\.wc-leaders\[data-pending\]\s*\{\s*visibility:\s*hidden;\s*min-height:\s*\d+px;\s*\}\n@media \(max-width: \d+px\) \{ \.wc-leaders\[data-pending\]\s*\{\s*min-height:\s*\d+px;\s*\}\s*\}/m.test(wcCss)],
    ['/dossier/\'s Forge card, until it is drawn', /<div id="forge-mount"><\/div>/.test(dos) && /^#forge-mount:empty\s*\{\s*min-height:\s*\d/m.test(dos) &&
      (dos.match(/#forge-mount:empty\s*\{\s*min-height:\s*\d/g) || []).length === 3],
    ['/dossier/\'s greeting, written before the first paint from the cached codename', greet > 0 && greet < firstSrc && /\|\| localStorage\.getItem\('pjcc\.codename'\)/.test(greetJs)],
    ['/collection/\'s count, kept invisible but in place until render() fills it', /<div class="col-progress" id="col-progress" data-pending>/.test(col) &&
      /\.col-progress\[data-pending\]\s*\{\s*visibility:\s*hidden/.test(col) && /\$\('col-progress'\)\.removeAttribute\('data-pending'\)/.test(col) && !/\$\('col-progress'\)\.hidden/.test(col)],
    ['a game page\'s account bar, where a guest\'s lands, until it is drawn', guest > 0 && guest < dispatch && movesAtParse &&
      /#pjcc-profile-bar\[data-guest\]:empty\s*\{\s*min-height:\s*\d/.test(bar)],
  ];
  for (const [what, ok] of held) check('holds its height: ' + what, ok);
}

/* ── 4 ── */
{
  const home = read('_layouts/home.html');
  const clone = home.indexOf('track.appendChild(it.cloneNode(true))'), set = home.indexOf("track.classList.add('is-set');", clone);
  check('/pjcc/\'s ticker: the reel\'s box stretches across the column (centered, it shoved the line on every late headline)',
    /\.ticker-outer\s*\{[^}]*align-self:\s*stretch/.test(home));
  check('/pjcc/\'s ticker: the reel shows once its setup has run, and a failsafe shows it if the setup throws',
    /html\.js-reveal \.ticker-track:not\(\.is-set\)\s*\{\s*visibility:\s*hidden/.test(home) && clone > 0 && set > clone &&
      /setTimeout\(function \(\) \{ track\.classList\.add\('is-set'\); \}, \d+\)/.test(home));
}

/* ── 5 ── */
{
  const dims = (f) => {
    const b = fs.readFileSync(path.join(ROOT, f));
    if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
    for (let i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  };
  const bad = [];
  let n = 0;
  for (const f of fs.readdirSync(path.join(ROOT, '_evolutions')).filter((x) => x.endsWith('.md'))) {
    const fm = (read('_evolutions/' + f).match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
    for (const v of fm.split(/\n\s*- image:/).slice(1)) {
      n++;
      const img = v.split('\n')[0].trim().replace(/^["']|["']$/g, '');
      const w = +((v.match(/\n\s+width:\s*(\d+)/) || [])[1] || 0), h = +((v.match(/\n\s+height:\s*(\d+)/) || [])[1] || 0);
      let real = null;
      try { real = dims(img.replace(/^\//, '')); } catch (e) { real = null; }
      if (!real || real[0] !== w || real[1] !== h) bad.push(f + ' ' + img + ' says ' + (w || '?') + 'x' + (h || '?') + ', the file is ' + (real ? real.join('x') : 'missing'));
    }
  }
  const layout = read('_layouts/evolution.html');
  check('every Evolution Log render has its real width and height, and the layout prints them', !bad.length && n > 0 &&
    /<img src="\{\{ v\.image \| relative_url \}\}"[^>]*width="\{\{ v\.width \}\}" height="\{\{ v\.height \}\}"/.test(layout),
    bad.length ? bad.join('\n      ') : n + ' renders read');
}
console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
process.exitCode = fail ? 1 : 0;
