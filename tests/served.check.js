/* served.check.js — what the site serves that it must not, and what it must serve itself.
 *   1. No Blender source publishes: every tracked .blend / .blend1 matches a _config.yml exclude.
 *      No video or sound publishes that no page names (12-30: a Blender render test was served).
 *   2. supabase-js is our pinned copy: no page loads it from a CDN, every loader names the one
 *      vendored file, and that file is the npm build it claims to be.
 * Run: npm run test:served */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');

const VERSION = '2.121.0';
const SHA256 = '4ec3b7e87b1e41c3b11e62ff3a5a066bb8f35cc18a9f06ea97e03ed58952b782';
const VENDORED = 'assets/vendor/supabase/supabase-' + VERSION + '.js';
const LOADERS = ['assets/js/pjcc-profile.js', 'fan-art.md', 'supabase-check.md'];

const fails = [];
const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);

/* ── 1. Jekyll 3.10's exclude test: File.fnmatch? WITHOUT FNM_PATHNAME, so * crosses folders ── */
function yamlList(key) {
  const lines = fs.readFileSync(path.join(ROOT, '_config.yml'), 'utf8').split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(key + ':'));
  const out = [];
  for (let i = at + 1; at >= 0 && i < lines.length; i++) {
    if (/^\S/.test(lines[i])) break;
    const m = lines[i].match(/^\s+-\s+(.+?)\s*$/);
    if (m) out.push(m[1].replace(/^(["'])(.*)\1$/, '$2'));
  }
  return out;
}
function fnmatch(pattern, str) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') re += '.*';
    else if (c === '?') re += '.';
    else if (c === '[') { const j = pattern.indexOf(']', i + 1); if (j < 0) { re += '\\['; continue; } re += '[' + pattern.slice(i + 1, j).replace(/^!/, '^').replace(/\\/g, '\\\\') + ']'; i = j; }
    else if (c === '\\' && i + 1 < pattern.length) re += '\\' + pattern[++i];
    else re += c.replace(/[.+^${}()|\]\\/]/g, '\\$&');
  }
  return new RegExp('^' + re + '$').test(str);
}
const include = yamlList('include');
const exclude = yamlList('exclude').filter((p) => !include.includes(p));
function excluded(rel) {
  const parts = rel.split('/');
  for (let n = 1; n <= parts.length; n++) {
    const entry = '/src/' + parts.slice(0, n).join('/'), isDir = n < parts.length;
    for (const p of exclude) {
      const item = '/src/' + p;
      if (isDir && item.endsWith('/') ? (entry + '/').startsWith(item) : (fnmatch(item, entry) || entry.startsWith(item))) return true;
    }
  }
  return false;
}
const blends = tracked.filter((f) => /\.blend\d*$/i.test(f));
const shipping = blends.filter((f) => !excluded(f));
if (!blends.length) fails.push('no tracked .blend file found: the check cannot have run (is git on PATH?)');
for (const f of shipping) fails.push('publishes a Blender source: /' + f);
console.log('  ' + (shipping.length ? '✗' : '✓') + ' Blender sources kept off the site: ' + (blends.length - shipping.length) + ' of ' + blends.length);

const texts = new Map();
const textOf = (f) => { if (!texts.has(f)) { try { texts.set(f, fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { texts.set(f, null); } } return texts.get(f); };
const published = tracked.filter((f) => /\.(html?|md|js|json|ya?ml|xml|txt|scss|css)$/i.test(f) && f !== VENDORED && !/^(tests|node_modules|docs|supabase|tools|private)\//.test(f) && !excluded(f));
const MEDIA = /\.(mkv|mp4|m4v|mov|webm|avi|wav|mp3|m4a|ogg|flac)$/i;
const media = tracked.filter((f) => MEDIA.test(f));
const served = media.filter((f) => !excluded(f));
const unnamed = served.filter((f) => !published.some((p) => (textOf(p) || '').includes(path.basename(f))));
if (!media.length) fails.push('no tracked video or sound found: the check cannot have run');
for (const f of unnamed) fails.push('serves a video or sound no page names: /' + f + ' (exclude it in _config.yml)');
console.log('  ' + (unnamed.length ? '✗' : '✓') + ' every video and sound served is named by a page: ' + served.length + ' served, ' + (media.length - served.length) + ' kept off');

/* ── 2. supabase-js ── */
let cdn = 0;
for (const f of published) {
  const s = textOf(f);
  if (!s) continue;
  const re = /(?:cdn\.jsdelivr\.net|unpkg\.com|esm\.sh|cdnjs\.cloudflare\.com|cdn\.skypack\.dev)\/[^\s'"`)]*supabase/gi;
  let m;
  while ((m = re.exec(s))) { cdn++; fails.push('loads supabase-js from a CDN: ' + f + ':' + (s.slice(0, m.index).split('\n').length) + '  ' + m[0]); }
  const vre = /\/assets\/vendor\/supabase\/(supabase-[^\s'"`)]+\.js)/g;
  while ((m = vre.exec(s))) if (!fs.existsSync(path.join(ROOT, 'assets/vendor/supabase', m[1]))) fails.push(f + ' loads /assets/vendor/supabase/' + m[1] + ', which is not in the repo');
}
for (const f of LOADERS) if (!(textOf(f) || '').includes('/' + VENDORED)) fails.push(f + ' does not load /' + VENDORED);
console.log('  ' + (cdn ? '✗' : '✓') + ' no page loads supabase-js from a CDN (' + published.length + ' published files read)');

const copies = fs.readdirSync(path.join(ROOT, 'assets/vendor/supabase')).filter((n) => /^supabase-.*\.js$/.test(n));
if (copies.length !== 1) fails.push('assets/vendor/supabase/ holds ' + copies.length + ' builds (' + copies.join(', ') + '): keep exactly one');
let buf = null;
try { buf = fs.readFileSync(path.join(ROOT, VENDORED)); } catch (e) { fails.push('missing ' + VENDORED); }
if (buf) {
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (buf.includes(13)) fails.push(VENDORED + ' has CR bytes: a checkout converted it (assets/vendor/supabase/.gitattributes keeps it -text)');
  else if (sha !== SHA256) fails.push(VENDORED + ' is not the npm build of ' + VERSION + ' (sha256 ' + sha + ')');
  const ctx = {};
  try { vm.runInNewContext(buf.toString('utf8'), ctx, { timeout: 5000 }); } catch (e) { fails.push(VENDORED + ' throws on load: ' + e.message); }
  if (!(ctx.supabase && typeof ctx.supabase.createClient === 'function')) fails.push(VENDORED + ' does not define window.supabase.createClient (the UMD build is dist/umd/supabase.js)');
  console.log('  ' + (fails.some((x) => x.startsWith(VENDORED)) ? '✗' : '✓') + ' ' + VENDORED + ' is the npm build and defines supabase.createClient');
}

if (fails.length) { console.log('\n✗ served.check: ' + fails.length + ' problem(s)'); for (const f of fails) console.log('  · ' + f); process.exitCode = 1; }
else console.log('\n✓ served.check: all clear');
