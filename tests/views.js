#!/usr/bin/env node
/* npm run views [-- --report]: his videos' views by day, kept in private/data/video-views.json (his 12-13: "I would love to
   never have to send you numbers"). The hourly shelf job records them (tests/videos-auto.js): the feed's newest 15 every
   hour, so a day keeps its last reading, and every other listed video from its own page once a day.
   ⚠ PRIVATE: nothing here is written to the public repo, and nothing is staged. */
'use strict';
const fs = require('fs');
const path = require('path');
const { entries } = require('./videos');

const ROOT = path.join(__dirname, '..');
const LIST = path.join(ROOT, 'assets', 'data', 'videos.json');
const BOOK = path.join(ROOT, 'private', 'data', 'video-views.json');
const UA = { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US' };

const day = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

function counts(xml) {
  const out = {};
  xml.split('<entry>').slice(1).forEach((e) => {
    const id = (/<yt:videoId>([^<]+)<\/yt:videoId>/.exec(e) || [])[1], v = /<media:statistics views="(\d+)"/.exec(e);
    const l = /<media:starRating count="(\d+)"/.exec(e);
    if (id && v) out[id] = { views: +v[1], likes: l ? +l[1] : undefined };
  });
  return out;
}

async function get(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(url.replace(/^https:\/\/www\./, '') + ' answered ' + r.status);
  return r.text();
}

// ⚠ "videoDetails" first: a watch page carries other videos' viewCount too
async function pageViews(id) {
  const m = /"videoDetails":\{[\s\S]*?"viewCount":"(\d+)"/.exec(await get('https://www.youtube.com/watch?v=' + id));
  return m ? +m[1] : undefined;
}

async function record(now) {
  const today = day(now || new Date());
  const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  const book = fs.existsSync(BOOK) ? JSON.parse(fs.readFileSync(BOOK, 'utf8')) : { videos: {} };
  const xml = await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + list.channel);
  const feed = entries(xml), n = counts(xml), listed = {};
  list.videos.forEach((v) => { listed[v.id] = v; });
  const put = (id, about, views, likes) => {
    const b = book.videos[id] = book.videos[id] || {};
    b.title = about.title || b.title;
    b.date = about.date || b.date;
    b.kind = about.kind || b.kind;
    (b.views = b.views || {})[today] = views;
    if (likes != null) (b.likes = b.likes || {})[today] = likes;
  };
  let pages = 0;
  feed.forEach((f) => { if (n[f.id]) put(f.id, listed[f.id] || f, n[f.id].views, n[f.id].likes); });
  for (const v of list.videos) {
    if (n[v.id] || (book.videos[v.id] && (book.videos[v.id].views || {})[today] != null)) continue;
    const views = await pageViews(v.id);
    if (views != null) { put(v.id, v, views); pages++; }
  }
  book.updated = new Date().toISOString();
  fs.mkdirSync(path.dirname(BOOK), { recursive: true });
  fs.writeFileSync(BOOK + '.tmp', JSON.stringify(book, null, 1) + '\n');
  fs.renameSync(BOOK + '.tmp', BOOK);
  return { feed: Object.keys(n).length, pages: pages };
}

function report() {
  if (!fs.existsSync(BOOK)) return 'no views recorded yet: npm run views';
  const book = JSON.parse(fs.readFileSync(BOOK, 'utf8'));
  const back = (d, k) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() - k); return day(t); };
  const rows = Object.keys(book.videos).map((id) => {
    const b = book.videos[id], days = Object.keys(b.views || {}).sort(), last = days[days.length - 1];
    const now = b.views[last], d1 = b.views[back(last, 1)], d7 = b.views[back(last, 7)];
    return { date: b.date || '', title: b.title || id, now: now, d1: d1 == null ? '' : '+' + (now - d1), d7: d7 == null ? '' : '+' + (now - d7) };
  }).sort((a, b) => b.date.localeCompare(a.date));
  const total = rows.reduce((s, r) => s + r.now, 0);
  const cut = (s, k) => (s.length > k ? s.slice(0, k - 1) + '…' : s).padEnd(k);
  return ['posted      ' + cut('video', 58) + '   views   1 day  7 days']
    .concat(rows.map((r) => r.date.padEnd(12) + cut(r.title.replace(/\s*#\w+/g, '').replace(/^ChessWild\b[\s-]*/i, ''), 58) + String(r.now).padStart(8) + r.d1.padStart(8) + r.d7.padStart(8)))
    .concat(['', 'all ' + rows.length + ' videos: ' + total + ' views · as of ' + (book.updated ? day(new Date(book.updated)) + ' ' + new Date(book.updated).toTimeString().slice(0, 5) : '?')])
    .join('\n');
}

if (require.main === module) {
  (process.argv.includes('--report') ? Promise.resolve() : record().then((r) => console.log('  ' + r.feed + ' from the feed, ' + r.pages + ' from their pages')))
    .then(() => { console.log(report()); process.exit(0); }, (e) => { console.error('FAILED — ' + e.message); process.exit(1); });
}
module.exports = { record, report, counts };
