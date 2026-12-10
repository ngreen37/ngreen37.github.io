#!/usr/bin/env node
/* npm run videos [-- --dry] — his channel's feed → assets/data/videos.json, the list every shelf draws (pjcc-video.js).
   ⚠ The feed holds only the latest 15: never drop a listed video, never overwrite a field typed by hand. */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const LIST = path.join(ROOT, 'assets', 'data', 'videos.json');
const POSTERS = path.join(ROOT, 'assets', 'img', 'videos');
const MATCH = path.join(ROOT, 'assets', 'data', 'wc2026.json');
const UA = { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US' };
// ⚠ Game 6's oardefault 404s while its oar2 is the 1080x1920 cover; hqdefault (4:3) is the last resort
const COVERS = { short: ['oardefault', 'oar2', 'hqdefault'], long: ['maxresdefault', 'hq720', 'hqdefault'] };

function decode(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function entries(xml) {
  return xml.split('<entry>').slice(1).map((e) => {
    const g = (re) => (re.exec(e) || [])[1];
    return { id: g(/<yt:videoId>([^<]+)<\/yt:videoId>/), title: decode(g(/<title>([^<]*)<\/title>/)),
      date: String(g(/<published>([^<]+)<\/published>/) || '').slice(0, 10),
      kind: /youtube\.com\/shorts\//.test(g(/<link rel="alternate" href="([^"]+)"/) || '') ? 'short' : 'long' };
  }).filter((v) => /^[A-Za-z0-9_-]{11}$/.test(v.id || ''));
}

function place(v, series) {
  for (const s of series || []) {
    if (s.match && new RegExp(s.match, 'i').test(v.title)) {
      const n = /\bGame\s+(\d{1,2})\b/i.exec(v.title);
      return { series: s.key, game: n ? +n[1] : undefined };
    }
  }
  return {};
}

/* ⚠ ONE VIDEO A GAME ON ITS SHELF: the recap, which posts first. A later one naming the same game (a Find the Move, a Deep
   Dive) goes to /watch/'s More Videos: two in one slot failed test:videos and held the hourly push from 12-09 15:05. */
function placeNew(f, list) {
  const p = place(f, list.series);
  return p.game && list.videos.some((x) => x.series === p.series && x.game === p.game) ? {} : p;
}

function wcWords(game, match) {
  const g = (match.games || []).filter((x) => x.game === game)[0];
  const name = (k) => ((match.players || []).filter((p) => p.key === k)[0] || {}).name || k;
  return { label: 'Game ' + game, note: !g || !g.result ? '' : g.result === 'draw' ? 'Drawn' : name(g.result) + ' wins' };
}

async function get(url) {
  const r = await fetch(url, { headers: UA });
  return r.ok ? r : null;
}

async function length(id) {
  const r = await get('https://www.youtube.com/watch?v=' + id);
  const m = r && /"lengthSeconds":"(\d+)"/.exec(await r.text());
  return m ? +m[1] : undefined;
}

async function poster(v, log) {
  fs.mkdirSync(POSTERS, { recursive: true });
  const out = path.join(POSTERS, v.id + '.jpg');
  if (fs.existsSync(out)) return true;
  const [w, h] = v.kind === 'short' ? [360, 640] : [640, 360];
  for (const name of COVERS[v.kind]) {
    const r = await get('https://i.ytimg.com/vi/' + v.id + '/' + name + '.jpg');
    const buf = r ? Buffer.from(await r.arrayBuffer()) : null;
    if (!buf || buf.length < 2500) continue;          // ⚠ a gray 120x90 "no cover yet" answers 200 too
    const tmp = path.join(os.tmpdir(), 'cover-' + v.id + '-' + name + '.jpg');
    fs.writeFileSync(tmp, buf);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vf',
      'scale=' + w + ':' + h + ':force_original_aspect_ratio=increase,crop=' + w + ':' + h, '-q:v', '4', out]);
    fs.unlinkSync(tmp);
    log('  poster: ' + v.id + ' (' + name + ')');
    return true;
  }
  log('  ⚠ no cover for ' + v.id + ' yet: run again in an hour');
  return false;
}

async function main(o) {
  const log = (s) => console.log(s);
  const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  const match = fs.existsSync(MATCH) ? JSON.parse(fs.readFileSync(MATCH, 'utf8')) : {};
  const r = await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + list.channel);
  if (!r) throw new Error('the channel\'s feed did not answer');
  const feed = entries(await r.text());
  const had = {}, added = [];
  list.videos.forEach((v) => { had[v.id] = v; });
  for (const f of feed.slice().reverse()) {       // oldest first: the feed runs newest first, and the first posted holds a slot
    let v = had[f.id];
    if (!v) {
      v = Object.assign({ id: f.id, kind: f.kind, date: f.date }, placeNew(f, list));
      added.push(v);
      list.videos.push(v);
    }
    v.title = f.title;
    if (v.series === 'wc2026' && v.game) {
      const w = wcWords(v.game, match);
      v.label = v.label || w.label;
      v.note = v.note || w.note || undefined;
    }
    v.label = v.label || v.title;
    if (v.secs == null) v.secs = await length(v.id);
    if (!o.dry && await poster(v, log)) v.poster = '/assets/img/videos/' + v.id + '.jpg';
  }
  list.videos.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.game || 0) - (a.game || 0));
  log('  ' + feed.length + ' in the feed · ' + added.length + ' new' + (added.length ? ': ' + added.map((v) => v.label).join(', ') : '')
    + ' · ' + list.videos.length + ' listed');
  if (o.dry) return log('  --dry: nothing written');
  fs.writeFileSync(LIST, JSON.stringify(list, null, 2) + '\n');
  log('  → ' + path.relative(ROOT, LIST));
}

if (require.main === module) {
  main({ dry: process.argv.includes('--dry') }).then(() => process.exit(0), (e) => { console.error('FAILED — ' + e.message); process.exit(1); });
}
module.exports = { entries, place, placeNew, wcWords };
