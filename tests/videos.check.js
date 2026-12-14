#!/usr/bin/env node
/* videos.check.js — npm run test:videos. His videos on the site (12-03): assets/data/videos.json, the shelves on /wc/
   and /watch/, the player, the front door's Watch column. Chrome drives /wc/ on the real stylesheet. */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const H = require('./harness.js');
const V = require('./videos.js');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function ok(cond, what, why) {
  if (cond) { pass++; console.log('  ✓ ' + what); return; }
  fail++;
  console.log('  ✗ ' + what + (why ? '   ' + why : ''));
}
/* a JPEG's own size, off its SOF marker */
function jpegSize(buf) {
  for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

console.log('\n=== his videos on the site ===');
const data = JSON.parse(read('assets/data/videos.json'));
const match = JSON.parse(read('assets/data/wc2026.json'));
const vids = data.videos || [];
const bad = vids.filter((v) => {
  const p = v.poster ? path.join(ROOT, v.poster) : '', size = p && fs.existsSync(p) ? jpegSize(fs.readFileSync(p)) : null;
  return !/^[A-Za-z0-9_-]{11}$/.test(v.id) || !/^(short|long)$/.test(v.kind) || !/^\d{4}-\d\d-\d\d$/.test(v.date) || !v.label
    || !size || size.join('x') !== (v.kind === 'short' ? '360x640' : '640x360');
});
ok(vids.length > 0 && !bad.length && new Set(vids.map((v) => v.id)).size === vids.length,
  'every listed video has its own id, a kind, a day and its poster beside it at the poster\'s size  [' + vids.length + ' videos]', bad.map((v) => v.id).join(' '));
const wc = vids.filter((v) => v.series === 'wc2026');
// ⚠ a match-wide video (his 12-09 "Every Game So Far") joins the series with no game: it needs only a label
const recaps = wc.filter((v) => v.game);
const wrong = recaps.filter((v) => {
  const g = match.games.filter((x) => x.game === v.game)[0];
  return !g || !g.result || v.note !== V.wcWords(v.game, match).note || v.label !== 'Game ' + v.game;
});
ok(recaps.length && !wrong.length && new Set(recaps.map((v) => v.game)).size === recaps.length && wc.every((v) => v.game || v.label),
  '⭐ each World Championship recap is a played game\'s, once, and says that game\'s result  [' + wc.map((v) => v.game || 'all').join(',') + ']',
  wrong.map((v) => 'Game ' + v.game + ' says ' + v.note).join(' · '));
const auto = read('tests/videos-auto.js'), vjs = read('assets/js/pjcc-video.js');
ok(/const PATHS = \['assets\/data\/videos\.json', 'assets\/img\/videos'\];/.test(auto) && /git\(\['add', '--', \.\.\.PATHS\]\);/.test(auto)
  && /if \(pending\(\)\.some\(\(s\) => !s\.startsWith\(MARK\)\)\) return log\(/.test(auto) && /if \(git\(\['diff', '--cached', '--name-only'\]\)\) return log\(/.test(auto)
  && /GCM_INTERACTIVE: 'never'/.test(auto),
  '⭐ the hourly shelf update (his 12-07 #5) commits only the list and its posters, and never pushes anyone else\'s commit');
ok(/var v = inSeries\(key\)\.filter\(function \(x\) \{ return key === '\*' \|\| x\.game; \}\)\[0\];/.test(vjs),
  '…and a series card on the front door would stay on the newest recap when a match-wide video is newer');
const dates = vids.map((v) => v.date);
ok(dates.every((d, i) => i === 0 || dates[i - 1] >= d), 'the list runs newest first');

const feed = '<feed><entry><yt:videoId>abcdefghijk</yt:videoId><title>Gukesh vs Sindarov - World Chess Championships Game 12 &amp; more</title>'
  + '<link rel="alternate" href="https://www.youtube.com/shorts/abcdefghijk"/><published>2026-12-08T18:00:00+00:00</published></entry>'
  + '<entry><yt:videoId>LONGVIDEO01</yt:videoId><title>A stream</title><link rel="alternate" href="https://www.youtube.com/watch?v=LONGVIDEO01"/>'
  + '<published>2026-12-20T18:00:00+00:00</published></entry></feed>';
const e = V.entries(feed);
const at = e.map((x) => V.place(x, data.series));
ok(e.length === 2 && e[0].kind === 'short' && e[1].kind === 'long' && e[0].title.includes('& more') && e[0].date === '2026-12-08'
  && at[0].series === 'wc2026' && at[0].game === 12 && !at[1].series,
  'the feed reads as the updater needs it: a Short from a wide video, its game from its title, a stream in no series (/watch/\'s More Videos)');
const ftm = { title: 'Find the Move - Game 12 World Chess Championships - ChessWild Breakdown' };
const held = V.placeNew(ftm, { series: data.series, videos: [{ series: 'wc2026', game: 12 }] }), free = V.placeNew(ftm, { series: data.series, videos: [] });
ok(!held.series && !held.game && free.series === 'wc2026' && free.game === 12 && /for \(const f of feed\.slice\(\)\.reverse\(\)\)/.test(read('tests/videos.js')),
  '⭐ a game keeps one video on its shelf, the first posted (the feed is read oldest first): a later one naming it (12-09\'s Find the Move) goes to More Videos');

const wcmd = read('wc.md'), watch = read('watch.md'), home = read('index.md'), scss = read('assets/css/style.scss'), nav = read('assets/js/pjcc-nav.js');
ok(/<section class="wc-card wc-watch" id="watch">[\s\S]*?data-video-shelf="wc2026"/.test(wcmd) && /pjcc-video\.js' \| relative_url \}\}" data-src=/.test(wcmd)
  && /data-video-shelves/.test(watch) && /permalink: \/watch\//.test(watch)
  && /pjcc-video\.js' \| relative_url \}\}" data-src=[^>]*defer><\/script>/.test(home) && /@import 'pjcc-34-video';/.test(scss) && /u: '\/watch\/'/.test(nav),
  'the shelves are on /wc/ and /watch/, the front door loads the video script, the palette finds /watch/');
/* ⭐ his 12-12 pick #1: /watch/ was in no menu and on no card */
const header = read('_includes/site-header.html');
const rowAt = (href) => header.search(new RegExp('<a class="page-link drawer-link" href="\\{\\{ \'' + href + '\' \\| relative_url \\}\\}">'));
ok(rowAt('/watch/') > rowAt('/games/park-tables/') && rowAt('/games/park-tables/') > 0
  && header.indexOf('dl-ico--watch', rowAt('/watch/')) - rowAt('/watch/') < 200
  && /<a class="vid-card mc-watch" href="\{\{ '\/watch\/' \| relative_url \}\}" data-video-door="\*">/.test(home),
  '⭐ Watch is in the menu under Play Chess, and it is the front door\'s third column (his 12-12, 12-13)');

(async () => {
  const css = H.siteCss();
  const vp = (h) => h.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">');   // ⚠ _includes/head.html has it: without it a phone lays out 980px wide
  const pages = { '/wc/': vp(H.jekyllPage(wcmd, '/__site.css', 'theme-hall')), '/watch/': vp(H.jekyllPage(watch, '/__site.css', 'theme-hall')) };
  // the front door's three columns in its card, with its own <style> (the columns live there). ⚠ comment BLOCKS go whole:
  // one names a tag in prose, and a half-stripped one nests every element after it
  const table = /<div class="mc-table">\n[\s\S]*?\n<\/div>\n<p class="mc-also">[^\n]*\n<\/div>\n/.exec(home)[0]
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '').replace(/\{\{\s*'([^']+)'\s*\|\s*relative_url\s*\}\}/g, '$1')
    .replace(/\{%-?[\s\S]*?-?%\}/g, '');
  const doorPage = (list) => '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">'
    + '<link rel="stylesheet" href="/__site.css"><style>' + /<style>([\s\S]*?)<\/style>/.exec(home)[1] + '</style></head><body class="theme-chess">'
    + '<main class="page-content"><div class="wrapper"><div class="page-card"><div class="page-body">' + table + '</div></div></div></main>'
    + '<script src="/assets/js/pjcc-video.js" data-src="' + list + '"></script></body></html>';
  pages['/door/'] = doorPage('/assets/data/videos.json');
  pages['/door-nolist/'] = doorPage('/assets/data/no-such-list.json');
  const srv = http.createServer((req, rsp) => {
    const p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
    if (p === '/__site.css') { rsp.writeHead(200, { 'Content-Type': 'text/css' }); rsp.end(css); return; }
    if (pages[p]) { rsp.writeHead(200, { 'Content-Type': 'text/html' }); rsp.end(pages[p]); return; }
    fs.readFile(path.join(ROOT, p), (err, buf) => {
      if (err) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': { '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg' }[path.extname(p)] || 'application/octet-stream' });
      rsp.end(buf);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const pp = require(path.join(ROOT, 'node_modules', 'puppeteer-core'));
  const browser = await pp.launch({ executablePath: H.findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const errs = [];
  async function open(url, w, touch) {
    const page = await browser.newPage();
    const asked = [];
    page.on('pageerror', (x) => errs.push(x.message));
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (/youtube|ytimg|google|supabase/.test(r.url())) { asked.push(r.url()); r.abort(); } else r.continue();
    });
    await page.setViewport({ width: w, height: touch ? 844 : 900, isMobile: !!touch, hasTouch: !!touch });
    await page.goto(base + url, { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 250));
    return { page, asked };
  }
  const box = (page) => page.evaluate(() => {
    const b = document.querySelector('.vid-box'), f = b && b.querySelector('iframe');
    return { open: !!b && !b.hidden, src: f ? f.getAttribute('src') : '', cap: b ? b.querySelector('.vid-cap').textContent : '',
      focus: document.activeElement && document.activeElement.className };
  });
  try {
    const newest = wc[0];
    let { page, asked } = await open('/wc/', 390, true);
    const a = await page.evaluate((ids) => {
      const cards = Array.prototype.slice.call(document.querySelectorAll('#watch .vid-card'));
      const r = cards[0].getBoundingClientRect();
      // ⚠ lazy: a poster still off the side of the shelf has not loaded, and must not have
      return { n: cards.length, first: cards[0].getAttribute('aria-label'),
        posters: cards.every((c, i) => /\/assets\/img\/videos\/([\w-]{11})\.jpg$/.exec(c.querySelector('img').getAttribute('src'))[1] === ids[i])
          && cards.slice(0, 2).every((c) => c.querySelector('img').naturalWidth > 0),
        iframes: document.querySelectorAll('iframe').length, w: r.width, h: r.height, wide: document.documentElement.scrollWidth,
        watch: Array.prototype.filter.call(document.querySelectorAll('[data-video-game]'), (x) => !x.hidden).length };
    }, wc.map((v) => v.id));
    ok(a.n === wc.length && a.first.indexOf('Play ' + newest.label) === 0 && a.posters && a.iframes === 0 && !asked.length,
      '⭐ /wc/ shows every recap newest first, each poster its own, and nothing is asked of YouTube before a tap  [' + a.n + ' posters, first: ' + a.first + ']',
      asked.slice(0, 2).join(' '));
    ok(a.wide <= 390 && a.w >= 44 && Math.abs(a.h / a.w - 16 / 9) < 0.02,
      'on a 390px phone nothing runs off the side, and each poster is a 9:16 tap target  [' + Math.round(a.w) + 'x' + Math.round(a.h) + ']');
    ok(a.watch === wc.filter((v) => match.games.some((g) => g.game === v.game && g.result)).length,
      'every played game in the list has its "watch" beside the result  [' + a.watch + ']');
    await page.tap('#watch .vid-card');
    let b = await box(page);
    ok(b.open && b.src.indexOf('https://www.youtube-nocookie.com/embed/' + newest.id + '?autoplay=1') === 0 && /Open on YouTube/.test(b.cap) && /vid-x/.test(b.focus),
      '⭐ a tap plays it over the page, from YouTube\'s privacy address, the close button ready', b.src);
    const btn = await page.evaluate(() => ['.vid-x', '.vid-nav'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.min(r.width, r.height); }));
    ok(btn.every((x) => x >= 44), 'close and next/previous are full tap targets  [' + btn.join(', ') + ']');
    await page.tap('.vid-nav:not(.vid-nav--back)');
    b = await box(page);
    ok(b.src.indexOf('/embed/' + wc[1].id + '?') > 0, 'next plays the game before it on the shelf  [' + wc[1].label + ']');
    await page.keyboard.press('Escape');
    b = await box(page);
    const back = await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('vid-card'));
    ok(!b.open && !b.src && back, 'Escape closes it, the video with it, and the poster it came from has the focus back');
    const g3 = wc.filter((v) => v.game === 3)[0];
    if (g3) {
      // ⚠ INSTANT: the site scrolls smoothly, and a tap made while it moves lands on whatever passes under it (12-09)
      await page.evaluate(() => document.querySelector('[data-video-game="3"]').scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.tap('[data-video-game="3"]');
      b = await box(page);
      ok(b.open && b.src.indexOf('/embed/' + g3.id + '?') > 0, '"watch" beside Game 3 plays Game 3');
    }
    await page.close();
    ({ page } = await open('/wc/', 320, true));
    const w320 = await page.evaluate(() => document.documentElement.scrollWidth);
    ok(w320 <= 320, 'nothing runs off the side at 320px either  [' + w320 + ']');
    await page.close();
    ({ page } = await open('/wc/#watch-5', 1280));
    b = await box(page);
    const g5 = wc.filter((v) => v.game === 5)[0];
    ok(!g5 || (b.open && b.src.indexOf('/embed/' + g5.id + '?') > 0), 'a link to /wc/#watch-5 opens Game 5 on arrival');
    await page.keyboard.press('Escape');
    const steps = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#watch .vid-step'), (s) => getComputedStyle(s).display + (s.disabled ? ':off' : ':on')));
    ok(steps.join() === 'none:off,block:on', 'on a computer the shelf steps on with a button, and the one back is gone at the start  [' + steps.join() + ']');
    await page.close();
    ({ page } = await open('/watch/', 390, true));
    const s = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.vid-series'), (x) => x.querySelector('h2').textContent + ':' + x.querySelectorAll('.vid-card').length));
    ok(s.length === (data.series || []).filter((x) => vids.some((v) => v.series === x.key)).length + (vids.some((v) => !v.series) ? 1 : 0) && s[0].indexOf(':') > 0,
      '⭐ /watch/ has a shelf for each series that has a video  [' + s.join(' · ') + ']');
    await page.close();
    /* ⭐ his 12-13: the front door is Play, Solve, Watch. One row on a computer, one column in that order on a phone, and
       the Watch column is his newest video, which a tap plays on /watch/ (his 12-12) */
    const door = (pg) => pg.evaluate(() => {
      const R = (e) => { const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), h: Math.round(b.height) }; };
      const cols = Array.prototype.map.call(document.querySelectorAll('.mc-three > .mc-col'), (c) => Object.assign({ k: c.className.replace(/.*mc-col--/, '') }, R(c)));
      const w = document.querySelector('.mc-watch'), img = w.querySelector('img'), sp = document.querySelector('.mc-solve');
      // the puzzle sets the row: its panel ends where the board block does
      const slack = Math.round(sp.getBoundingClientRect().bottom - parseFloat(getComputedStyle(sp).paddingBottom) - document.querySelector('.mc-board').getBoundingClientRect().bottom);
      return { cols: cols, slack: slack, watch: R(w), play: R(document.querySelector('.mc-lead')), href: w.getAttribute('href'), poster: img ? img.getAttribute('src') : '',
        badge: (w.querySelector('.vid-new') || {}).textContent || '', title: (w.querySelector('.vid-label b') || {}).textContent || '', name: w.getAttribute('aria-label') || '' };
    });
    ({ page } = await open('/door/', 1280));
    const pc = await door(page);
    await page.close();
    ({ page } = await open('/door/', 390, true));
    const ph = await door(page);
    await page.close();
    const c = pc.cols, p = ph.cols;
    const row = c.length === 3 && c.every((x) => x.top === c[0].top && x.h === c[0].h) && c[0].left < c[1].left && c[1].left < c[2].left
      && pc.play.bottom === c[0].bottom && pc.watch.bottom === c[2].bottom && Math.abs(pc.slack) <= 1;
    const stack = p.length === 3 && p[0].bottom <= p[1].top && p[1].bottom <= p[2].top && p.every((x) => x.left === p[0].left);
    ok(c.map((x) => x.k).join() === 'play,solve,watch' && row && stack && pc.href === '/watch/#watch-' + vids[0].id && pc.poster === vids[0].poster
      && pc.badge === 'Newest' && pc.title.length > 0 && !/^ChessWild/i.test(pc.title) && !/#\w+\s*$/.test(pc.title) && !/#\w+\s*$/.test(pc.name),
      '⭐ the front door is Play, Solve, Watch: one row on a computer, the green card and the poster as tall as the puzzle, one column in that order on a phone; Watch is his newest video, played on /watch/ (his 12-13)  → ' + pc.title,
      JSON.stringify({ pc: pc, phone: p }));
    ({ page } = await open('/door-nolist/', 390, true));
    const bare = await page.evaluate(() => { const w = document.querySelector('.mc-watch'); return { href: w.getAttribute('href'), say: w.textContent.trim(), img: !!w.querySelector('img'), h: Math.round(w.getBoundingClientRect().height) }; });
    await page.close();
    ok(bare.href === '/watch/' && bare.say === 'All videos' && !bare.img && bare.h >= 200,
      '…and with no list the card is still a way into /watch/  [' + bare.say + ' → ' + bare.href + ']');
    const deep = wc[3] || wc[0];
    ({ page } = await open('/watch/#watch-' + vids[0].id, 1280));
    b = await box(page);
    const newestPlays = b.open && b.src.indexOf('/embed/' + vids[0].id + '?') > 0;
    await page.close();
    ({ page } = await open('/watch/#watch-' + deep.id, 390, true));
    b = await box(page);
    const deepPlays = b.open && b.src.indexOf('/embed/' + deep.id + '?') > 0;
    await page.tap('.vid-nav:not(.vid-nav--back)');
    b = await box(page);
    const next = wc[wc.indexOf(deep) + 1];
    ok(newestPlays && deepPlays && (!next || b.src.indexOf('/embed/' + next.id + '?') > 0),
      '…a link to /watch/#watch-<id> opens that video on arrival, and next walks its own shelf  [' + deep.label + ' → ' + (next ? next.label : 'none') + ']');
    await page.close();
    ok(!errs.length, 'no page errors', errs.join(' | '));
  } finally {
    await browser.close();
    srv.close();
  }
  console.log('  ' + pass + ' passed, ' + fail + ' failed');
  console.log('RESULT: ' + (fail ? 'FAIL' : 'PASS') + ' (' + (pass + fail) + ' checks)');
  process.exit(fail ? 1 : 0);
})().catch((x) => { console.error(x); process.exit(1); });
