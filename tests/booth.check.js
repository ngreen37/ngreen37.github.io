#!/usr/bin/env node
/* tests/booth.check.js — test:booth. THE BOOTH (his 12-12 picks #8 and #3): a player sends a finished game against an open
   regular from the Park Tables, he takes the best for Shorts, and a challenge with its yes waits in the same inbox.
   1 · the SQL (docs/park-tables-setup.md, v3) and the client (assets/js/pjcc-match.js) name the same functions and arguments
   2 · the room in a browser, signed out and under fake accounts, against a fake server: nothing here reaches the real one
   3 · npm run wc -- --booth files the PGN the room's Make a Short saved, into a temp folder
     node tests/booth.check.js [--shots]   (--shots: tests/__shots/booth_*.png) */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const H = require('./harness');

const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
const pp = require(path.join(ROOT, 'node_modules/puppeteer-core'));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SHOTS = process.argv.includes('--shots');
const SHOTDIR = path.join(ROOT, 'tests', '__shots');
let pass = 0, fail = 0;
const ok = (c, msg, d) => { if (c) pass++; else fail++; console.log((c ? '  ✓ ' : '  ✗ ') + msg + (d !== undefined && d !== '' ? '   ' + d : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LEGAL = 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5 g4d1 c4f7 e8e7 c3d5';   // Légal's mate: 13 plies, White mates
const FOOL = 'f2f3 e7e5 g2g4 d8h4';                                                   // 4 plies: too short to send
const LEGAL_SAN = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#';
const PT = read('games/park-tables/index.html');
const DOC = read('docs/park-tables-setup.md').replace(/\r/g, '');
const SQL = (/```sql\n([\s\S]*?)```/.exec((DOC.split(/\n## v3 /)[1] || '').split(/\n## /)[0]) || [])[1] || '';
const REGS = (() => {   // _data/regulars.yml by key
  const out = {};
  let at = null;
  for (const l of read('_data/regulars.yml').split(/\r?\n/)) {
    const k = /^-\s+key:\s*(\S+)/.exec(l), n = /^\s+name:\s*['"]?(.+?)['"]?\s*$/.exec(l), e = /^\s+elo:\s*(\d+)/.exec(l);
    if (k) out[at = k[1]] = {};
    else if (at && n) out[at].name = n[1];
    else if (at && e) out[at].elo = +e[1];
  }
  return out;
})();

/* ── a fake Supabase client: records every call, answers what it is told ── */
function fakeDb(answer) {
  const calls = [];
  return {
    calls,
    rpc: (name, args) => { calls.push({ rpc: name, args }); return Promise.resolve({ data: 'id-1', error: null }); },
    from: (table) => {
      const rec = { table, ops: [] }, q = {};
      calls.push(rec);
      ['select', 'limit', 'in', 'order', 'eq', 'maybeSingle'].forEach((k) => { q[k] = (...a) => { rec.ops.push([k].concat(a)); return q; }; });
      q.then = (res, rej) => Promise.resolve(answer ? answer(table) : { data: [], error: null }).then(res, rej);
      return q;
    }
  };
}
const MATCH = read('assets/js/pjcc-match.js');
const SWITCH = /var BOOTH_ON = (true|false);/;
// the client with its switch set either way, so these checks hold before and after it is turned on
const loadMatch = (P, on) => {
  const w = { PJCCChess: C, PJCC: P };
  new Function('window', 'PJCC', MATCH.replace(SWITCH, 'var BOOTH_ON = ' + (on !== false) + ';'))(w, P);
  return w.PJCCMatch;
};

async function sqlAndClient() {
  console.log('— 1 · the SQL and the client agree');
  const fns = {};
  for (const m of SQL.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)) {
    const ps = m[2].split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.split(/\s+/));
    fns[m[1]] = { args: ps.map((p) => p[0]), types: ps.map((p) => p[1]) };
  }
  const NAMES = ['set_recap_ok', 'send_to_booth', 'withdraw_booth', 'booth_take', 'booth_pass'];
  ok(NAMES.every((n) => fns[n]), 'the v3 block defines the five functions the room calls', Object.keys(fns).join(' '));
  const body = (n) => (SQL.split('create or replace function public.' + n + '(')[1] || '').split('end $$;')[0];
  ok(NAMES.every((n) => /security definer set search_path = public/.test(body(n))), '…each runs as definer, on a pinned search_path');
  const sig = (n) => 'public.' + n + '(' + fns[n].types.join(', ') + ')';
  const open = Object.keys(fns).filter((n) => !SQL.includes('revoke all on function ' + sig(n) + ' from public, anon;') ||
    !SQL.includes('grant execute on function ' + sig(n) + ' to authenticated;'));
  ok(!open.length, '…and each is shut to anon and open to a signed-in player', open.join(' ') || Object.keys(fns).length + ' functions');
  const pols = [...SQL.matchAll(/create policy "[^"]*" on public\.booth_games for (\w+)/g)].map((m) => m[1]);
  ok(/alter table public\.booth_games enable row level security;/.test(SQL) && pols.join() === 'select',
     'booth_games: row security on, and a select policy only (every write goes through a function)', pols.join());
  ok(/grant select on public\.booth_games to anon, authenticated;/.test(SQL) && !/grant (insert|update|delete|all)[^;]*booth_games/.test(SQL),
     '…a signed-out visitor\'s ask is answered (no rows), so the room can offer them the booth; nobody is granted a write', '');
  ok(/using \(sender = auth\.uid\(\) or auth\.uid\(\) = \(select creator_id from match_config limit 1\)\)/.test(SQL),
     '…a sender reads their own, the Creator reads them all');
  ok(['booth_take', 'booth_pass'].every((n) => /auth\.uid\(\) is distinct from v_creator then raise exception/.test(body(n))),
     'Make a Short and Pass are the Creator\'s alone');
  ok(/if m\.recap_made then raise exception/.test(body('set_recap_ok')), 'a yes stands once he takes it: no untick after recap_made');
  ok(/create unique index if not exists \w+ on public\.booth_games \(sender, md5\(moves\)\);/.test(SQL), 'the same game sent twice is one game');
  const sb = /v_n < (\d+) or v_n > (\d+)/.exec(body('send_to_booth')) || [], pb = /n < (\d+) \|\| n > (\d+)\) return null;/.exec(PT) || [];
  ok(!!sb[1] && sb[1] === pb[1] && sb[2] === pb[2], 'the room offers exactly the lengths the server takes',
     'server ' + sb.slice(1).join('–') + ' plies, room ' + pb.slice(1).join('–'));

  const d = fakeDb(), M = loadMatch({ db: () => d });
  await M.sendToBooth({ bot: 'argus', pc: 'w', moves: LEGAL, result: '1-0', reason: 'checkmate' });
  await M.withdrawBooth('b-1'); await M.boothTake('sent', 'b-1'); await M.boothPass('b-1'); await M.setRecap('m-1', true);
  const rpcs = d.calls.filter((c) => c.rpc);
  const off = rpcs.filter((c) => !fns[c.rpc] || Object.keys(c.args).sort().join() !== fns[c.rpc].args.slice().sort().join());
  ok(rpcs.length === 5 && !off.length, '⭐ every call the room makes names a v3 function, with exactly its arguments',
     off.map((c) => c.rpc + '(' + Object.keys(c.args) + ')').join(' ') || rpcs.map((c) => c.rpc).join(' '));

  const d0 = fakeDb(), M0 = loadMatch({ db: () => d0 }, false);
  ok(SWITCH.test(MATCH) && (await M0.booth()) === false && d0.calls.length === 0,
     '⚠ switched off (until the v3 SQL has run), booth() asks the server nothing: before the table, an ask is a 404 in every console',
     'BOOTH_ON = ' + ((SWITCH.exec(MATCH) || [])[1] || 'missing'));
  const d2 = fakeDb(() => ({ data: null, error: { code: 'PGRST205' } })), M2 = loadMatch({ db: () => d2 });
  const a = await M2.booth(), b = await M2.booth();
  ok(a === false && b === false && d2.calls.length === 1, 'booth() is false while the table is missing, and asks once a visit', d2.calls.length + ' ask(s)');
  let cur = null;
  const d3 = fakeDb(), M3 = loadMatch({ db: () => cur });
  const early = await M3.booth();
  cur = d3;
  const late = await M3.booth();
  ok(early === false && late === true, '…true once it answers, and a visit that asked before the server was up asks again');

  const cols = ((/create table if not exists public\.booth_games \(([\s\S]*?)\n\);/.exec(SQL) || [])[1] || '').split('\n')
    .map((l) => (/^\s*(\w+)\s/.exec(l) || [])[1]).filter(Boolean);
  const d4 = fakeDb(), M4 = loadMatch({ db: () => d4 });
  const inbox = await M4.boothInbox();
  const sel = ((d4.calls.find((c) => c.table === 'booth_games') || { ops: [] }).ops.find((o) => o[0] === 'select') || [])[1] || '';
  const want = sel.split(',');
  ok(!!sel && want.every((c) => cols.includes(c)) && !want.includes('sender') && !!inbox && Array.isArray(inbox.sent),
     'his inbox asks only for columns the table has, and never for the sender\'s account id', sel);
  const mq = (d4.calls.find((c) => c.table === 'matches') || { ops: [] }).ops;
  ok(['vs_creator,true', 'recap_ok,true', 'status,done'].every((k) => mq.some((o) => o[0] === 'eq' && o[1] + ',' + o[2] === k)),
     '…and the challenges in it are his, said yes to, and finished', mq.map((o) => o.join(':')).join(' '));
}

/* ── 2 · the room ── */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const served = {};
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (served[u]) { r.writeHead(200, { 'Content-Type': u.endsWith('.css') ? MIME['.css'] : MIME['.html'] }); return r.end(served[u]); }
  fs.readFile(path.join(ROOT, u), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(u)] || 'application/octet-stream' }); r.end(b); });
});

/* Before the page's scripts: whose account (localStorage __who, '' = signed out), a fake match layer and booth (__booth 'off' =
   before the v3 SQL; __inbox = his inbox; __takeFails = Make a Short refused), and every download kept by name. */
function fakes() {
  const who = () => localStorage.getItem('__who') || '';
  const calls = window.__calls = [];
  const inbox = () => JSON.parse(localStorage.getItem('__inbox') || 'null');
  const keep = (x) => localStorage.setItem('__inbox', JSON.stringify(x));
  const hook = (name, patch) => { let real; Object.defineProperty(window, name, { configurable: true,
    get: () => real, set: (v) => { real = v; if (v) patch(v); } }); };
  hook('PJCC', (P) => {
    P.currentUser = () => (who() ? { id: who() } : null);
    P.getProfile = () => (who() ? { codename: who() === 'nate' ? 'McPuppy' : 'Fan' } : null);
    P.db = () => null;
  });
  hook('PJCCMatch', (M) => {
    M.ready = () => true;
    M.creatorId = () => Promise.resolve('nate');
    M.openTables = () => Promise.resolve({ rows: [] });
    M.myTables = () => Promise.resolve({ rows: [] });
    M.myFinished = () => Promise.resolve({ rows: [] });
    M.myRating = () => Promise.resolve(null);
    M.headToHead = () => Promise.resolve([]);
    M.get = (id) => Promise.resolve(JSON.parse(localStorage.getItem('__game.' + id) || 'null'));
    M.booth = () => Promise.resolve(localStorage.getItem('__booth') !== 'off');
    M.sendToBooth = (g) => { calls.push(['send', g.bot, g.pc, g.moves, g.result, g.reason]); return Promise.resolve('b-1'); };
    M.withdrawBooth = (id) => { calls.push(['withdraw', id]); return Promise.resolve(); };
    M.boothInbox = () => { calls.push(['inbox']); const x = inbox();
      return Promise.resolve(x && { sent: x.sent.filter((r) => r.status === 'sent' || r.status === 'made'), challenges: x.challenges }); };
    M.boothTake = (kind, id) => {
      calls.push(['take', kind, id]);
      if (localStorage.getItem('__takeFails')) return Promise.reject(new Error('Not waiting for the booth.'));
      const x = inbox();
      x.sent.forEach((r) => { if (kind === 'sent' && r.id === id) r.status = 'made'; });
      x.challenges.forEach((m) => { if (kind === 'challenge' && m.id === id) m.recap_made = true; });
      keep(x);
      return Promise.resolve();
    };
    M.boothPass = (id) => { calls.push(['pass', id]); const x = inbox(); x.sent.forEach((r) => { if (r.id === id) r.status = 'passed'; }); keep(x); return Promise.resolve(); };
  });
  const saved = window.__saved = [];
  URL.createObjectURL = (b) => { saved.push({ blob: b }); return 'blob:booth-' + saved.length; };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { saved[saved.length - 1].name = this.download; return; } return click.call(this); };
}

async function room(br, base) {
  console.log('— 2 · the room');
  const errs = [];
  const pg = await br.newPage();
  pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  pg.on('dialog', (d) => d.accept());
  await pg.setViewport({ width: 1000, height: 1100 });
  await pg.evaluateOnNewDocument(fakes);
  const URL0 = base + '/games/park-tables/';
  const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTDIR, 'booth_' + n + '.png'), fullPage: true }); };
  await pg.goto(URL0, { waitUntil: 'domcontentloaded' });
  const setup = (o) => pg.evaluate((o) => {
    localStorage.clear();
    for (const k of Object.keys(o)) localStorage.setItem(k, typeof o[k] === 'string' ? o[k] : JSON.stringify(o[k]));
  }, o);
  const until = async (fn, ms) => { const t = Date.now() + (ms || 5000); while (Date.now() < t) { if (await pg.evaluate(fn)) return true; await sleep(100); } return false; };
  const atBoard = async (o, bot, moves) => {
    await setup(Object.assign({ 'pjcc.park.bot.v1': { bot: bot, moves: moves, done: 0, pc: 'w', tc: '', logged: 1 } }, o));
    await pg.goto(URL0 + '?table=' + bot, { waitUntil: 'networkidle2' });
    await until(() => !!document.getElementById('pt-bot-again'));
    await sleep(400);
    return pg.evaluate(() => {
      const s = document.getElementById('pt-booth-slot'), b = s && s.querySelector('.pt-booth');
      return { slot: !!s, text: b ? b.textContent.replace(/\s+/g, ' ').trim() : '', btn: b ? Array.from(b.querySelectorAll('button')).map((x) => x.textContent.trim()).join('|') : '' };
    });
  };
  const calls = () => pg.evaluate(() => JSON.stringify(window.__calls));
  // on a phone: every booth control inside the window, and a 44px tap
  const onPhone = async () => {
    await pg.setViewport({ width: 390, height: 844 });
    await sleep(200);
    const r = await pg.evaluate(() => Array.from(document.querySelectorAll('#pt-booth-in button, #pt-booth-slot button'))
      .filter((b) => b.offsetParent && !b.closest('details:not([open])'))
      .map((b) => { const q = b.getBoundingClientRect(); return { l: q.left, r: q.right, h: q.height }; }));
    // ⚠ his rows: the buttons go UNDER the game's line, not beside a squeezed one (both fit the window)
    const under = await pg.evaluate(() => Array.from(document.querySelectorAll('#pt-booth-in > .pt-booth-row')).every((row) =>
      row.querySelector('.pt-booth-do').getBoundingClientRect().top >= row.querySelector('.pt-row-vs').getBoundingClientRect().bottom - 1));
    await pg.setViewport({ width: 1000, height: 1100 });
    return { n: r.length, ok: under && r.length > 0 && r.every((q) => q.l >= 0 && q.r <= 390 && q.h >= 44),
      worst: (under ? '' : 'beside the game, not under it: ') + (r.length ? Math.max.apply(null, r.map((q) => q.r)) + 'px wide, ' + Math.min.apply(null, r.map((q) => q.h)) + 'px tall' : 'none') };
  };

  // signed out, a finished game against Dominic
  const out = await atBoard({}, 'argus', LEGAL);
  await shot('board_signed_out');
  ok(out.text === 'Send this game to the booth?He picks the best games for Shorts on his channel. Sending one takes a free account.🎙 Sign in to send it' &&
     out.btn === '🎙 Sign in to send it', '⭐ a finished game against an open regular: signed out, the board offers it to the booth, by signing in', out.text + ' · ' + out.btn);
  await pg.click('#pt-booth-sign');
  await until(() => !!document.querySelector('.pt-gate #pt-email'));
  await sleep(300);
  const gate = await pg.evaluate(() => ({ note: (document.querySelector('.pt-gate .pt-booth-note') || {}).textContent || '',
    focus: (document.activeElement || {}).id || '', kept: JSON.parse(localStorage.getItem('pjcc.booth.pending.v1') || 'null') }));
  await shot('gate_note');
  const kept = gate.kept || {};
  ok(gate.note === '✓ Your game against Dominic is saved. Sign in, and you can send it to the booth.' && gate.focus === 'pt-email',
     '…the sign-in says the game is kept, with the email field ready', gate.focus);
  ok(kept.bot === 'argus' && kept.pc === 'w' && kept.moves === LEGAL && kept.result === '1-0' && kept.reason === 'checkmate' && kept.at > Date.now() - 60000,
     '…and kept is the game itself: the seat, the side, the moves, the result and why', JSON.stringify(Object.assign({}, kept, { moves: kept.moves ? kept.moves.split(' ').length + ' plies' : '' })));

  // signed in: the lobby offers the kept game
  const lobbyAs = async (o) => {
    await setup(o);
    await pg.goto(URL0, { waitUntil: 'networkidle2' });
    await until(() => !!document.querySelector('.pt-me'));
    await sleep(500);
    return pg.evaluate(() => {
      const c = document.getElementById('pt-booth-card');
      return { card: c ? c.textContent.replace(/\s+/g, ' ').trim() : '', heads: Array.from(document.querySelectorAll('#pt-app .pt-h')).map((h) => h.textContent.trim()) };
    });
  };
  const P0 = Object.assign({}, kept, { at: Date.now() - 3600e3 });
  const l1 = await lobbyAs({ __who: 'fan', 'pjcc.booth.pending.v1': P0 });
  await shot('lobby_card');
  ok(l1.card === 'Your game against Dominic is ready for the booth.1-0, checkmate, 7 moves. He picks the best games for Shorts on his channel, with your codename in them.🎙 Send it to the boothNot now',
     '⭐ signed in, the lobby offers the game kept at the sign-in', l1.card.slice(0, 60));
  const ph1 = await onPhone();
  ok(ph1.ok && ph1.n === 2, '…on a phone, both its buttons inside the window and 44px tall', ph1.worst);
  await pg.click('#pt-booth-go');
  await sleep(300);
  const s1 = await pg.evaluate(() => ({ card: (document.getElementById('pt-booth-card') || {}).textContent || '', left: localStorage.getItem('pjcc.booth.pending.v1') }));
  ok((await calls()) === JSON.stringify([['send', 'argus', 'w', LEGAL, '1-0', 'checkmate']]) && /^✓ Sent to the booth\. You can take it back until he picks it\./.test(s1.card) && s1.left === null,
     '…Send it sends that game, says so, and lets go of it', await calls());
  await pg.click('#pt-booth-back');
  await sleep(300);
  ok((await calls()).endsWith(JSON.stringify(['withdraw', 'b-1']) + ']') && !(await pg.$('#pt-booth-card')), '…and Take it back withdraws it');
  await lobbyAs({ __who: 'fan', 'pjcc.booth.pending.v1': P0 });
  await pg.click('#pt-booth-no');
  await sleep(200);
  ok((await calls()) === '[]' && !(await pg.$('#pt-booth-card')) && (await pg.evaluate(() => localStorage.getItem('pjcc.booth.pending.v1'))) === null,
     'Not now lets it go, and sends nothing');
  const lk = await lobbyAs({ __who: 'fan', 'pjcc.booth.pending.v1': Object.assign({}, P0, { bot: 'princess' }) });
  const old = await lobbyAs({ __who: 'fan', 'pjcc.booth.pending.v1': Object.assign({}, P0, { at: Date.now() - 8 * 864e5 }) });
  ok(!lk.card && !old.card, 'a kept game is never offered for a locked seat, nor after a week');
  const pre = await lobbyAs({ __who: 'fan', __booth: 'off', 'pjcc.booth.pending.v1': P0 });
  ok(!pre.card, 'before the v3 SQL the lobby offers nothing');

  // signed in at the board
  const inb = await atBoard({ __who: 'fan' }, 'argus', LEGAL);
  ok(inb.btn === '🎙 Send it', 'signed in, the finished board offers Send it', inb.btn);
  const ph3 = await onPhone();
  ok(ph3.ok && ph3.n === 1, '…inside a phone\'s window, 44px tall', ph3.worst);
  await pg.click('#pt-booth-send');
  await sleep(300);
  const sent = await pg.evaluate(() => (document.querySelector('#pt-booth-slot .pt-booth') || {}).textContent || '');
  ok((await calls()) === JSON.stringify([['send', 'argus', 'w', LEGAL, '1-0', 'checkmate']]) && sent === '✓ Sent to the booth. You can take it back until he picks it.Take it back',
     '…which sends the game and says so', await calls());
  await pg.click('#pt-booth-back');
  await sleep(300);
  const again = await pg.evaluate(() => (document.querySelector('#pt-booth-slot button') || {}).textContent || '');
  ok((await calls()).endsWith(JSON.stringify(['withdraw', 'b-1']) + ']') && again === '🎙 Send it', '…and Take it back withdraws it and offers it again', again);
  const short = await atBoard({ __who: 'fan' }, 'argus', FOOL);
  const locked = await atBoard({ __who: 'fan' }, 'princess', LEGAL);
  const before = await atBoard({ __who: 'fan', __booth: 'off' }, 'argus', LEGAL);
  ok(short.slot && !short.text && !locked.text && !before.text, 'never offered: a game under ten plies, a locked seat\'s, or before the v3 SQL',
     [short.text, locked.text, before.text].map((t) => t || '–').join(' | '));

  // ⭐ his inbox
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const row = (id, at, name, bot, pc, moves, result, reason, status) => ({ id, created_at: at, sender_name: name, bot, pc, moves, result, reason, status });
  const chal = (id, at, reason, extra) => Object.assign({ id, white: 'fan', white_name: 'Fan', black: 'nate', black_name: 'McPuppy', vs_creator: true,
    recap_ok: true, recap_made: false, status: 'done', result: '1-0', win_reason: reason, moves: LEGAL.split(' ').slice(0, 12).join(' '), updated_at: at }, extra);
  const T = { s1: ago(120), s3: ago(3000), s5: ago(300), c1: ago(60) };
  const INBOX = { sent: [row('s-1', T.s1, 'Fan', 'argus', 'w', LEGAL, '1-0', 'checkmate', 'sent'),
                         row('s-2', ago(30), 'Sly', 'princess', 'w', LEGAL, '1-0', 'checkmate', 'sent'),
                         row('s-3', T.s3, 'Zed', 'auston', 'b', LEGAL, '1-0', 'checkmate', 'made'),
                         row('s-5', T.s5, 'Kid', 'maxwell', 'b', LEGAL, '1-0', 'checkmate', 'sent')],
                  challenges: [chal('c-1', T.c1, 'resignation'), chal('c-2', ago(10), 'withdrawn')] };
  const inboxNow = () => pg.evaluate(() => ({
    heads: Array.from(document.querySelectorAll('#pt-app .pt-h')).map((h) => h.textContent.trim()),
    wait: Array.from(document.querySelectorAll('#pt-booth-in > .pt-booth-row')).map((r) => ({
      vs: r.querySelector('.pt-row-vs').textContent.replace(r.querySelector('.pt-row-chips').textContent, '').trim(),
      chips: r.querySelector('.pt-row-chips').textContent, btns: Array.from(r.querySelectorAll('button')).map((b) => b.textContent.trim()).join('|') })),
    made: Array.from(document.querySelectorAll('#pt-booth-in .pt-booth-made .pt-booth-row')).map((r) => r.querySelector('.pt-row-vs').textContent.replace(r.querySelector('.pt-row-chips').textContent, '').trim()),
    summary: (document.querySelector('#pt-booth-in .pt-booth-made summary') || {}).textContent || '',
    empty: (document.querySelector('#pt-booth-in .lb-empty') || {}).textContent || '' }));
  await lobbyAs({ __who: 'nate', __inbox: INBOX });
  await until(() => !!document.querySelector('.pt-booth-row'));
  const his = await inboxNow();
  await shot('inbox');
  const hi = (a, z) => his.heads.indexOf(a) > -1 && his.heads.indexOf(a) < his.heads.indexOf(z);
  ok(hi('Waiting for the Creator', 'For the Booth') && hi('For the Booth', 'Play a Bot'),
     '⭐ his lobby: For the Booth comes after the tables waiting on him, before the bench', his.heads.join(' › '));
  ok(his.wait.map((r) => r.vs).join() === 'Fan vs McPuppy,Fan vs Dominic,Garrett vs Kid' && his.made.join() === 'Auston vs Zed' && his.summary === 'Made (1)',
     '…newest first; a locked seat\'s and a withdrawn table never listed; made ones folded away', his.wait.map((r) => r.vs).join(' · ') + ' | made: ' + his.made.join());
  const w = (i) => his.wait[i] || {};
  ok(w(0).chips === 'Fan said yes · 1 hour ago · 1-0 · resignation · 6 moves' && w(1).chips === 'sent by Fan · 2 hours ago · 1-0 · checkmate · 7 moves',
     '…each says who sent it or said yes, when, and how it ended', w(0).chips + ' | ' + w(1).chips);
  ok(w(0).btns === '🔍 Review|🎙 Make a Short' && w(1).btns === '🔍 Review|🎙 Make a Short|Pass', '…a challenge has no Pass: they said yes, and it stays theirs to untick', w(0).btns + ' | ' + w(1).btns);
  const bar = await pg.evaluate(() => Array.from(document.querySelectorAll('#pt-booth-in button')).map((b) => b.getBoundingClientRect().height).filter((h) => h > 0));
  ok(bar.length && Math.min.apply(null, bar) >= 44, '…every control is a 44px tap', Math.min.apply(null, bar) + 'px');
  const ph2 = await onPhone();
  ok(ph2.ok && ph2.n === 8, '…and on a phone they wrap under the game, inside the window', ph2.n + ' buttons, ' + ph2.worst);
  // Kid played Black against Garrett (s-5, third in his list): the review faces the sender's way
  await pg.click('[data-booth-review="2"]');
  await pg.waitForSelector('#pgr-board canvas', { timeout: 60000 });
  await sleep(600);
  const chair = await H.bottomSide(pg, '#pgr-board canvas');
  await pg.evaluate(() => document.querySelector('.pgr-x').click());
  await sleep(300);
  ok(chair.side === 'b', '…Review opens from the sender\'s chair: Kid played Black, so Black is nearest', JSON.stringify(chair));

  const take = async (sel) => { await pg.evaluate(() => { window.__calls.length = 0; window.__saved.length = 0; });
    await pg.click(sel); await sleep(500);
    return pg.evaluate(async () => ({ calls: JSON.stringify(window.__calls.filter((c) => c[0] !== 'inbox')),
      saved: await Promise.all(window.__saved.map(async (s) => ({ name: s.name, text: await s.blob.text() }))) })); };
  await pg.evaluate(() => localStorage.setItem('__takeFails', '1'));
  const refused = await take('[data-booth-take="1"]');
  await pg.evaluate(() => localStorage.removeItem('__takeFails'));
  ok(refused.calls === JSON.stringify([['take', 'sent', 's-1']]) && !refused.saved.length && !(await pg.$eval('[data-booth-take="1"]', (b) => b.disabled)),
     '⚠ a Make a Short the server refuses saves no file, and the button comes back', refused.calls);
  const day = (iso) => { const d = new Date(iso), two = (n) => (n < 10 ? '0' : '') + n; return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())]; };
  const D1 = day(T.s1);
  const PGN1 = ['[Event "Park Tables"]', '[Site "chesswild.com"]', '[Date "' + D1.join('.') + '"]', '[Round "?"]', '[White "Fan"]', '[Black "Dominic"]',
    '[Result "1-0"]', '[BlackElo "' + REGS.argus.elo + '"]', '[Termination "checkmate"]', '[Booth "sent"]', '[BoothId "s-1"]', '[Seat "argus"]',
    '[Sender "Fan"]', '', LEGAL_SAN + ' 1-0', ''].join('\n');
  const t1 = await take('[data-booth-take="1"]');
  const f1 = t1.saved[0] || {};
  ok(t1.calls === JSON.stringify([['take', 'sent', 's-1']]) && f1.name === 'Booth - Fan vs Dominic - ' + D1.join('-') + '.pgn' && f1.text === PGN1,
     '⭐ Make a Short takes it, then saves its PGN: the names, the regular\'s rating, and the booth\'s own tags', f1.name || t1.calls);
  if (f1.text !== PGN1) console.log('    got:\n' + String(f1.text).replace(/^/gm, '      '));
  const after = await inboxNow();
  ok(after.wait.map((r) => r.vs).join() === 'Fan vs McPuppy,Garrett vs Kid' && after.summary === 'Made (2)', '…and it moves to Made', after.summary);
  const t2 = await take('[data-booth-take="0"]');
  const f2 = (t2.saved[0] || {}).text || '';
  ok(t2.calls === JSON.stringify([['take', 'challenge', 'c-1']]) && /\[Booth "challenge"\]\n\[BoothId "c-1"\]\n\[Sender "Fan"\]\n/.test(f2) &&
     !/\[Seat |Elo /.test(f2) && /\[White "Fan"\]\n\[Black "McPuppy"\]/.test(f2) && /\[Termination "resignation"\]/.test(f2),
     '…a challenge the same way, with no seat and no rating', t2.calls);
  // the rows by their place in his list, newest first: c-1 0, s-1 1, s-5 2, s-3 3. Made is folded: opened the way he opens it
  await pg.click('.pt-booth-made summary');
  const t3 = await take('.pt-booth-made [data-booth-save="3"]');
  const f3 = (t3.saved[0] || {}).text || '';
  ok(t3.calls === '[]' && /\[White "Auston"\]\n\[Black "Zed"\]/.test(f3) && !/Elo /.test(f3) && (t3.saved[0] || {}).name === 'Booth - Auston vs Zed - ' + day(T.s3).join('-') + '.pgn',
     'Save again saves a made one\'s PGN without asking the server; Auston adapts, so she has no rating in it', JSON.stringify([t3.calls, (t3.saved[0] || {}).name, f3.slice(0, 160)]));
  const t4 = await take('[data-booth-pass="2"]');
  const gone = await inboxNow();
  ok(t4.calls === JSON.stringify([['pass', 's-5']]) && !t4.saved.length && !gone.wait.length && gone.empty === 'Nothing waiting. A game a player sends lands here.',
     'Pass sends it back unmade, and the list says when nothing is waiting', t4.calls);
  const fan = await lobbyAs({ __who: 'fan', __inbox: INBOX });
  ok(!fan.heads.includes('For the Booth') && !(await calls()).includes('inbox'), 'a player who is not the Creator never sees the inbox, nor asks for it');

  // a challenge once he takes it: the yes stands, and both sides say so
  const S = LEGAL.split(' ').reduce((s, u) => C.makeMove(s, C.findMove(s, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), null)), C.parseFEN(C.START_FEN));
  const MADE = chal('g-made', ago(5), 'checkmate', { moves: LEGAL, fen: C.toFEN(S), recap_made: true, rated: true, control_secs: null, created_at: ago(90), last_move_at: ago(5), rating_w: 1200, rating_b: 1500 });
  const tableAs = async (who) => {
    await setup({ __who: who, '__game.g-made': MADE });
    await pg.goto(URL0 + '?table=g-made', { waitUntil: 'networkidle2' });
    await until(() => !!document.querySelector('.pt-board'));
    await sleep(300);
    return pg.evaluate(() => ({ box: !!document.getElementById('pt-recap'), said: (document.querySelector('.pt-recap-ok') || {}).textContent || '' }));
  };
  const theirs = await tableAs('fan'), mine = await tableAs('nate');
  ok(!theirs.box && theirs.said === '✓ He’s making a video of this game.' && !mine.box && mine.said === '✓ They said yes, and you took it for a Short.',
     '⭐ (#3) once he takes a challenge, the challenger has no box to untick and both sides say it is being made', theirs.said + ' | ' + mine.said);

  ok(!errs.length, 'no page errors', errs.join(' | ').slice(0, 300));
  await pg.close();
  return f1.text === PGN1 ? { sent: f1.text, challenge: f2 } : null;
}

/* ── 3 · npm run wc -- --booth ── */
function filing(files) {
  console.log('— 3 · the filing (npm run wc -- --booth)');
  const GB = require('./gen-broadcast.js'), G = require('./gen-godot-game.js'), WCS = require('./wc-site.js');
  if (!files) { ok(false, 'nothing to file: the room\'s Make a Short did not save the PGN above'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'booth-check-')), root = path.join(tmp, 'Booth'), log = () => {};
  try {
    const put = (name, text) => { const f = path.join(tmp, name); fs.writeFileSync(f, text); return f; };
    const day = (/\[Date "(\d{4})\.(\d{2})\.(\d{2})"\]/.exec(files.sent) || []).slice(1).join('-');
    const dir = GB.boothFile(put('Booth - Fan vs Dominic.pgn', files.sent), log, root);
    const desk = fs.readFileSync(path.join(dir, 'desk.txt'), 'utf8').split('\n');
    ok(path.basename(dir) === day + ' Fan vs Dominic' && fs.readFileSync(path.join(dir, 'game.pgn'), 'utf8') === files.sent,
       '⭐ the room\'s PGN is filed as it was saved, in a folder named for the day and the game', path.basename(dir));
    ok(desk[0] === '# THE BOOTH: Fan – Dominic, 1-0, checkmate, 7 moves. Sent by Fan.' &&
       desk[1] === '#   The lines are his. Dominic is AT the board, so only Garrett and Jacob speak.' && /--booth ".+" --video --post YYYY-MM-DD$/.test(desk[2]),
       '…its desk.txt: the game, who is at the board and so who speaks, and the command', desk[1]);
    const game = G.convert(files.sent), cues = GB.deskIn(dir, game, log);
    ok(game.moves.length === 13 && cues.lines && !cues.lines.length, '…the render reads it: every ply, and no lines until he writes them', game.moves.length + ' plies');
    const text = fs.readFileSync(path.join(dir, 'Booth - Fan vs Dominic.txt'), 'utf8'), plays = WCS.playLines(['Garrett', 'Jacob', 'Dominic']);
    ok(plays.length === 3 && text.includes(plays.join('\n')) && /^TITLE \(the Short\)\n/.test(text) && /\nPINNED COMMENT\n/.test(text),
       '…and the YouTube text\'s draft, with a Play line for every booth voice in it', plays.length + ' Play lines');
    let again = '';
    try { GB.boothFile(put('again.pgn', files.sent), log, root); } catch (e) { again = e.message; }
    ok(/^already filed/.test(again) && fs.readFileSync(path.join(dir, 'game.pgn'), 'utf8') === files.sent, 'a second filing writes over nothing', again);
    let lockedErr = '', plainErr = '';
    try { GB.boothFile(put('locked.pgn', files.sent.replace('[Seat "argus"]', '[Seat "princess"]').replace(/\d{4}\.\d{2}\.\d{2}/, '2001.01.01')), log, root); } catch (e) { lockedErr = e.message; }
    try { GB.boothFile(put('plain.pgn', files.sent.replace(/\[Booth "sent"\]\n/, '').replace(/\d{4}\.\d{2}\.\d{2}/, '2001.01.02')), log, root); } catch (e) { plainErr = e.message; }
    ok(/not an open seat/.test(lockedErr) && /is not from the booth/.test(plainErr) && fs.readdirSync(root).length === 1,
       '⚠ refused, and nothing filed: a locked seat\'s game, and a PGN that did not come from the booth', lockedErr);
    const gdir = GB.boothFile(put('g.pgn', files.sent.replace('[Seat "argus"]', '[Seat "maxwell"]').replace('[Black "Dominic"]', '[Black "Garrett"]')
      .replace(/\d{4}\.\d{2}\.\d{2}/, '2001.01.03')), log, root);
    const gdesk = fs.readFileSync(path.join(gdir, 'desk.txt'), 'utf8').split('\n');
    ok(gdesk[1] === '#   The lines are his. Garrett is AT the board, so only Jacob speaks.', '…a booth voice at the board does not call his own game', gdesk[1]);
    const cdir = GB.boothFile(put('c.pgn', files.challenge), log, root), cdesk = fs.readFileSync(path.join(cdir, 'desk.txt'), 'utf8').split('\n');
    ok(cdesk[0] === '# THE BOOTH: Fan – McPuppy, 1-0, resignation, 6 moves. Fan’s challenge; they said yes to a video.' &&
       cdesk[1] === '#   The lines are his. Garrett and Jacob call it; Dominic speaks only when named.',
       '…a challenge files too: no regular at the board, so the booth calls it whole', path.basename(cdir));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

(async () => {
  console.log('\n=== THE BOOTH ===\n');
  await sqlAndClient();
  served['/games/park-tables/'] = H.jekyllPage(PT, '/__site.css', 'theme-hall');
  served['/__site.css'] = H.siteCss();
  if (SHOTS) fs.mkdirSync(SHOTDIR, { recursive: true });
  await new Promise((r) => server.listen(0, r));
  const br = await pp.launch({ executablePath: H.findChrome(), headless: 'new', args: ['--no-sandbox'] });
  let files = null;
  try { files = await room(br, 'http://localhost:' + server.address().port); } finally { await br.close(); server.close(); }
  filing(files);
  console.log('\n' + (fail ? 'RESULT: FAIL — ' + fail + ' of ' + (pass + fail) : 'RESULT: PASS (' + pass + ' checks)'));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('  ✗ the run threw: ' + (e && e.stack || e)); console.log('RESULT: FAIL'); process.exit(1); });
