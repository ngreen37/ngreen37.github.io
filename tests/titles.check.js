/* titles.check.js — no two pages share a tab title (12-31).
 * "Checker Town" was four tabs: its Evolution Log, its location, its tag page and its game. A row of tabs or a search
 * result can't tell them apart, and a screen reader announces the same name for each. This lists every page Jekyll
 * publishes from the source and names each by the rule _includes/head.html uses, with the layout suffixes READ OUT OF
 * head.html, so deleting one there turns this red.
 * And one h1 a page: `layout: page` prints the title as the h1 unless a page says own_title, so a page under it that
 * wrote its own showed its name twice (Merch, The Direct Line, the Constellation and two tool pages, 12-31).
 * Run: npm run test:titles */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const unq = (s) => String(s).trim().replace(/^["']|["']$/g, '');
const fmOf = (txt) => (/^---\n([\s\S]*?)\n---/.exec(txt) || [])[1];
const field = (f, k) => { const m = new RegExp('^' + k + ':[ \\t]*(.*)$', 'm').exec(f || ''); return m ? unq(m[1]) : undefined; };

let pass = 0, fail = 0;
const check = (n, c, d) => { if (c) pass++; else fail++; console.log('  ' + (c ? '✓ ' : '✗ ') + n + (d ? '   ' + d : '')); };
console.log('\n── ONE PAGE, ONE TAB TITLE ───────────────────────────────\n');

const head = read('_includes/head.html');
const SITE = field(read('_config.yml'), 'title');
const RULES = {};
for (const m of head.matchAll(/page\.layout == '(\w+)' -%\}\{%- assign title_base = page\.title \| (append|prepend): '([^']*)'/g)) RULES[m[1]] = [m[2], m[3]];
check('head.html names a tab through title_base, and its three suffixes are there to read',
  /\{% elsif page\.title %\}\{\{ title_base \}\} \| \{\{ site\.title \}\}/.test(head) && ['evolution', 'location', 'tag'].every((l) => RULES[l]),
  Object.keys(RULES).map((l) => l + ' → ' + RULES[l][0] + ' "' + RULES[l][1] + '"').join(' · '));

/* what Jekyll publishes: front matter, outside _dirs (but the collections and _posts) and outside `exclude:` */
const lines = read('_config.yml').split('\n'), at = lines.findIndex((l) => /^exclude:/.test(l)), EXCL = [];
for (let i = at + 1; at >= 0 && i < lines.length && !/^\S/.test(lines[i]); i++) { const m = /^\s+-\s+(.+?)\s*$/.exec(lines[i]); if (m) EXCL.push(unq(m[1])); }
const glob = (x) => new RegExp('^' + x.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
const excluded = (rel) => EXCL.some((x) => (x.endsWith('/') ? (rel + '/').startsWith(x) : x.includes('*') ? glob(x).test(rel) : rel === x));
const COLL = ['_characters', '_locations', '_evolutions', '_tag_pages', '_posts'];
const layouts = {};
for (const n of fs.readdirSync(path.join(ROOT, '_layouts'))) {
  const t = read('_layouts/' + n);
  layouts[n.replace(/\.html$/, '')] = { parent: field(fmOf(t), 'layout'), head: /\{%-?\s*include head\.html/.test(t) };
}
const usesHead = (l) => { for (let i = 0; l && layouts[l] && i < 8; l = layouts[l].parent, i++) if (layouts[l].head) return true; return false; };

const pages = [];
(function walk(dir) {
  for (const e of fs.readdirSync(path.join(ROOT, dir || '.'), { withFileTypes: true })) {
    const rel = (dir ? dir + '/' : '') + e.name;
    if (/^[._]/.test(e.name) && !COLL.includes(rel)) continue;
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !excluded(rel)) walk(rel); continue; }
    if (!/\.(md|html)$/.test(e.name) || excluded(rel)) continue;
    const txt = read(rel), f = fmOf(txt);
    if (f === undefined || field(f, 'published') === 'false') continue;    // no front matter: a static copy with its own <title>
    pages.push({ rel, f, body: txt.slice(txt.indexOf('\n---', 3) + 4) });
  }
})('');

const tab = (p) => {
  const layout = field(p.f, 'layout');
  if (!usesHead(layout)) { const t = /<title>([^<{]*)<\/title>/.exec(p.body); return t ? t[1].trim() : null; }
  if (field(p.f, 'tab_title')) return field(p.f, 'tab_title');
  const t = field(p.f, 'title');
  if (!t) return SITE;
  const r = RULES[layout];
  return (r ? (r[0] === 'append' ? t + r[1] : r[1] + t) : t) + ' | ' + SITE;
};
const by = {};
for (const p of pages) { const t = tab(p); if (t) (by[t] = by[t] || []).push(p.rel); }
const named = pages.filter((p) => field(p.f, 'title') === 'Checker Town').length;
check('the walk found the site, and the four pages named "Checker Town" among it', pages.length >= 150 && named >= 4,
  pages.length + ' pages · ' + named + ' titled "Checker Town"');
const dup = Object.entries(by).filter(([, v]) => v.length > 1);
check('no two published pages share a tab title', dup.length === 0,
  dup.length ? dup.map(([t, v]) => '"' + t + '" × ' + v.length + ' (' + v.join(', ') + ')').join(' · ') : Object.keys(by).length + ' titles, all different');

const pageLayout = read('_layouts/page.html');
const h1s = (p) => {
  const b = p.body.replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '').replace(/^```[\s\S]*?^```/gm, '');
  return (b.match(/<h1[\s>]/g) || []).length + (p.rel.endsWith('.md') ? (b.match(/^# /gm) || []).length : 0);
};
const asPage = pages.filter((p) => field(p.f, 'layout') === 'page');
const twice = asPage.map((p) => [p.rel, h1s(p) + (field(p.f, 'title_outside') === 'true' || field(p.f, 'own_title') !== 'true' ? 1 : 0)]).filter(([, n]) => n !== 1);
check('every `layout: page` page has one h1: the layout\'s, or its own under own_title',
  /\{%- unless page\.own_title or page\.title_outside -%\}<h1 class="page-title">/.test(pageLayout) && asPage.length >= 20 && !twice.length,
  twice.length ? twice.map(([r, n]) => r + ' × ' + n).join(' · ') : asPage.length + ' pages');
console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
