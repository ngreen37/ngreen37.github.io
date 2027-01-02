#!/usr/bin/env node
/* town.check.js — npm run test:town.  The seam Checker Town talks through: the town is a
   Godot build in an iframe that plays no chess, so it opens a Park Tables board and asks
   the site who won.  ⚠⚠ `beaten` is a DAY STAMP PER OPPONENT, not a set — union it the way
   `army` is unioned and a second device pays out a second piece from the same person on
   the same day. */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer-core');
const { findChrome, report } = require('./harness');

const ROOT = path.join(__dirname, '..');
const PORT = 8794;

const results = [];
/* report() prints only .msg, so a detail is folded in rather than silently dropped. */
const ok = (cond, msg, detail) => results.push({ pass: !!cond, msg: msg + (detail ? '   [' + detail + ']' : '') });

/* ══ 1 · the writer: Park Tables has to stamp the result at all ══ */
const PT = fs.readFileSync(path.join(ROOT, 'games/park-tables/index.html'), 'utf8');
const PROF = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8');

function fn(src, name) {
  const a = src.indexOf('function ' + name + '(');
  if (a < 0) return '';
  let d = 0, i = src.indexOf('{', a);
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}' && --d === 0) return src.slice(a, j + 1);
  }
  return '';
}

/* An inner class: its header and every line indented under it (fnGd runs on to the end of the class). */
function clsGd(src, name) {
  const a = src.indexOf('class ' + name + ' extends');
  if (a < 0) return '';
  const lines = src.slice(a).split('\n');
  const out = [lines[0]];
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() !== '' && !/^[\t ]/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n');
}

/* The same idea for GDScript: a function is its header plus every line indented under it. */
function fnGd(src, name) {
  const a = src.indexOf('func ' + name + '(');
  if (a < 0) return '';
  const lines = src.slice(a).split('\n');
  const out = [lines[0]];
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() !== '' && !/^[\t ]/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join('\n');
}

const markLast = fn(PT, 'markLast');
const finishAs = fn(PT, 'botFinishAs');
ok(markLast, 'Park Tables has a markLast()');
ok(/pjcc\.pt\.last\.v1/.test(markLast), '…and it writes pjcc.pt.last.v1');
ok(/\bat:\s*Date\.now\(\)/.test(markLast),
  '…stamped with Date.now(), or "did that just happen" has no answer');
ok(/won:\s*studyOK\(st\)/.test(markLast),
  '…and records who won  (⚠ botWon() means YOU won — the name reads backwards)');
/* ⚠⚠ A DRAW CAN BE THE WIN. */
ok(/function studyOK/.test(PT) && /goal === 'draw'/.test(fn(PT, 'studyOK'))
  && /'1\/2-1\/2'/.test(fn(PT, 'studyOK')),
  '…and a study whose goal is a DRAW counts a draw as done');
ok(/clean:\s*tierEarned\(st\)\s*===\s*'full'/.test(markLast),
  '…and whether it was CLEAN, off the same full-star test the bench already uses');
/* ⚠ SLICED FROM THE FUNCTION, never grepped from the file. */
ok(/markLast\(st\)/.test(finishAs),
  'botFinishAs calls it — the one funnel all four endings come through');
ok(finishAs.indexOf('markLast(st)') < finishAs.indexOf('logFinished('),
  '…before logFinished, so nothing that throws in the log can eat the stamp');
/* the loss half: a loss does not spend the day, but it does end the errand. */
ok(!/if\s*\(\s*botWon\(st\)\s*\)\s*\{[^}]*markLast/.test(finishAs),
  'and it is NOT inside the win branch — a loss has to clear the pending challenge too');

/* ══ 2 · the readers, in a real browser against the real file ══ */
const PAGE = `<!doctype html><meta charset="utf-8"><title>t</title>
<script src="/assets/js/pjcc-config.js"></script>
<script src="/assets/js/pjcc-systems.js"></script>
<script src="/assets/js/pjcc-profile.js"></script><body>`;

/* /games/fork-in-the-road/ minus Jekyll: the room reads the Champ's query off its PARENT. */
/* /games/checker-house/ minus Jekyll: the trial's own page and script, around a stand-in for the game in its frame that,
   when the page says go, says what the game says when you leave the house. (The game's half is its probe: cases.sh trial.) */
const TRIAL_FILE = path.join(ROOT, 'games/checker-house/index.html');
const TRIAL_SRC = fs.existsSync(TRIAL_FILE) ? fs.readFileSync(TRIAL_FILE, 'utf8').replace(/\r\n/g, '\n') : '';
const TRIAL_PAGE = '<!doctype html><meta charset="utf-8"><body>' + TRIAL_SRC.replace(/^---\n[\s\S]*?\n---\n/, '')
  .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '')
  .replace(/\{\{\s*"([^"]+)"\s*\|\s*relative_url\s*\}\}/g, '$1') + '<input id="gd-email" type="email"></body>';
const TRIAL_GAME = '<!doctype html><script>addEventListener("message", function (e) { if (e.data === "go") parent.postMessage("ct-trial-over", "*"); });</script>';
const FORK_WRAP = '<!doctype html><meta charset="utf-8"><iframe src="/assets/games/pjcc_fork.html" style="width:480px;height:556px"></iframe>';

let REAL_TRIAL = false;   // the frame gets the real build in place of the stand-in (the 0-wide check)
const FILE_HITS = [];     // each fetch of the engine or the game, and from where
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/t/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(PAGE); }
  if (url === '/w/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(FORK_WRAP); }
  if (url === '/ch/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(TRIAL_PAGE); }
  if (url === '/assets/games/checker-town/index.html' && /[?&]trial=1(?:&|$)/.test(req.url) && !REAL_TRIAL) {
    res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(TRIAL_GAME);
  }
  if (url === '/games/checker-town/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<title>town</title>'); }
  const f = path.join(ROOT, url);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  if (/^\/assets\/games\/checker-town\/index\.(wasm|pck)$/.test(url)) FILE_HITS.push(path.basename(url) + (req.headers.origin ? ' from ' + req.headers.origin : ''));
  // ⚠ THE TRIAL'S FRAME HAS NO ORIGIN (sandboxed to its scripts): its fetches are cross-origin, as GitHub Pages allows
  res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' },
    url.startsWith('/assets/games/checker-town/') ? { 'Access-Control-Allow-Origin': '*' } : {}));
  fs.createReadStream(f).pipe(res);
});

(async () => {
  const exe = findChrome();
  if (!exe) { console.error('No Chrome/Edge found. Set CHROME_PATH.'); process.exit(2); }
  await new Promise((r) => server.listen(PORT, r));
  const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('http://localhost:' + PORT + '/t/', { waitUntil: 'load', timeout: 20000 });
    await new Promise((r) => setTimeout(r, 300));

    ok(await page.evaluate(() => typeof window.PJCC === 'object'), 'window.PJCC exists');
    ok(await page.evaluate(() => typeof PJCC.townResult === 'function'), 'PJCC.townResult is a function');
    ok(await page.evaluate(() => typeof PJCC.mergeTown === 'function'), 'PJCC.mergeTown is a function');

    /* ══ townResult ══ */
    const R = await page.evaluate(() => {
      const set = (o) => localStorage.setItem('pjcc.pt.last.v1', JSON.stringify(o));
      const out = {};
      localStorage.removeItem('pjcc.pt.last.v1');
      out.noRecord = PJCC.townResult('crockett', 0);
      set({ bot: 'crockett', result: '0-1', won: true, at: 5000 * 1000 });
      out.hit = PJCC.townResult('crockett', 0);
      out.wrongKey = PJCC.townResult('argus', 0);
      out.noKey = PJCC.townResult('', 0);
      out.olderThanSince = PJCC.townResult('crockett', 9000);   // seconds; stamp is 5000s
      out.newerThanSince = PJCC.townResult('crockett', 4000);
      set({ bot: 'crockett', result: '1-0', won: false, at: 5000 * 1000 });
      out.loss = PJCC.townResult('crockett', 0);
      out.cleanOnLoss = PJCC.townClean('crockett', 0);
      set({ bot: 'crockett', result: '0-1', won: true, clean: false, at: 5000 * 1000 });
      out.helped = PJCC.townClean('crockett', 0);
      set({ bot: 'crockett', result: '0-1', won: true, clean: true, at: 5000 * 1000 });
      out.cleanWin = PJCC.townClean('crockett', 0);
      set({ bot: 'crockett', result: '0-1', won: true, at: 5000 * 1000 });   // pre-09-03 row
      out.legacy = PJCC.townClean('crockett', 0);
      localStorage.setItem('pjcc.pt.last.v1', 'not json');
      out.garbage = PJCC.townResult('crockett', 0);
      return out;
    });
    ok(R.noRecord === null, 'townResult: null when no game has been played');
    ok(R.hit === true, 'townResult: true on a win against that opponent');
    ok(R.loss === false, 'townResult: false on a loss  (⚠ not null — a loss ends the errand)');
    ok(R.wrongKey === null, 'townResult: null for a different opponent');
    ok(R.noKey === null, 'townResult: null for an empty key');
    ok(R.garbage === null, 'townResult: null rather than throwing on a corrupt record');
    ok(R.olderThanSince === null,
      'townResult: null when the result predates the challenge  (seconds vs ms)');
    ok(R.newerThanSince === true, '…and answers when the result came after it');
    ok(R.cleanWin === true, 'townClean: true on an unhelped win — that is what buys a square');
    ok(R.helped === false, 'townClean: false after a takeback or the analysis board');
    ok(R.cleanOnLoss === null, 'townClean: null on a loss — there is no win to be clean');
    /* ⚠ A row banked before the rule existed has no flag. */
    ok(R.legacy === true, 'townClean: a record with no `clean` field reads as clean');

    /* ══ mergeTown ══ */
    const M = await page.evaluate(() => {
      localStorage.removeItem('pjcc.town.v1');
      PJCC.mergeTown({ day: 4, ore: 10, hearts: { Auston: 4, Crockett: 1 },
                       army: [0, 5], ceo_beaten: false,
                       beaten: { crockett: 4, argus: 2 }, scouted: { crockett: 3 } });
      const first = JSON.parse(localStorage.getItem('pjcc.town.v1'));
      // the other device: further on in places, BEHIND in others
      const merged = PJCC.mergeTown({ day: 2, ore: 40, hearts: { Auston: 1, Crockett: 2 },
                                      army: [5, 11],
                                      ceo_beaten: true, beaten: { crockett: 1, kedar: 6 },
                                      scouted: { crockett: 1, argus: 2 } });
      return { first: first, m: merged, stored: JSON.parse(localStorage.getItem('pjcc.town.v1')) };
    });
    ok(M.first && M.first.ore === 10, 'mergeTown: writes pjcc.town.v1');
    ok(JSON.stringify(M.m.army) === JSON.stringify([0, 5, 11]),
      'mergeTown: army is a UNION of slot indices, deduped and sorted', JSON.stringify(M.m.army));
    /* ⛑ 2026-10-03, his: "we shouldn't count days in the game". There is no day to merge. */
    ok(!('day' in M.m), 'mergeTown: no day is merged any more — the town reads the real date', JSON.stringify(M.m.day));
    ok(M.m.ore === 40, 'mergeTown: ore takes the MAX');
    /* ⛑⛑ THIS CHECK USED TO ASSERT THE BUG, AND IT PASSED FOR THREE BATCHES. */
    ok(M.m.hearts && M.m.hearts.Auston === 4 && M.m.hearts.Crockett === 2,
      'mergeTown: hearts are a DICTIONARY and take the max PER PERSON',
      JSON.stringify(M.m.hearts));
    ok(M.m.ceo_beaten === true, 'mergeTown: ceo_beaten is sticky (OR) — you cannot un-beat him');
    ok(M.m.beaten.crockett === 4,
      '⚠⚠ mergeTown: beaten is MAX PER KEY, so a stale day cannot free a second piece today',
      'crockett=' + M.m.beaten.crockett);
    ok(M.m.beaten.kedar === 6, '…and a key only the other device knows is kept');
    ok(M.stored && M.stored.beaten.crockett === 4, '…and the merge is what gets stored');
    ok(M.m.scouted && M.m.scouted.crockett === 3,
      'mergeTown: scouted is MAX PER KEY too — a tendency you learned stays learned',
      'crockett=' + ((M.m.scouted || {}).crockett));
    ok(M.m.scouted && M.m.scouted.argus === 2, '…and a key only the other device knows is kept');
    /* ⭐ 2026-10-04: Pawn Crossing's best run joined the sync. Earned, so the max — tested BOTH ways,
       because a merge that only ever keeps its own copy passes a one-way test. */
    const XB = await page.evaluate(() => {
      localStorage.removeItem('pjcc.town.v1');
      PJCC.mergeTown({ crossing_best: 12 });
      const a = PJCC.mergeTown({ crossing_best: 7 }).crossing_best;
      localStorage.removeItem('pjcc.town.v1');
      PJCC.mergeTown({ crossing_best: 7 });
      const b = PJCC.mergeTown({ crossing_best: 12 }).crossing_best;
      return { a: a, b: b };
    });
    ok(XB.a === 12 && XB.b === 12, 'mergeTown: Pawn Crossing\'s best is the MAX both ways — no device rewinds it',
      JSON.stringify(XB));
    /* ⭐ 2026-10-12: the rating and the booth's nights. Both only climb, so the max, both ways. */
    const RB = await page.evaluate(() => {
      const two = (k, hi, lo) => {
        localStorage.removeItem('pjcc.town.v1');
        PJCC.mergeTown({ [k]: hi });
        const a = PJCC.mergeTown({ [k]: lo })[k];
        localStorage.removeItem('pjcc.town.v1');
        PJCC.mergeTown({ [k]: lo });
        return [a, PJCC.mergeTown({ [k]: hi })[k]];
      };
      const out = { rating: two('rating', 1460, 520), nights: two('booth_nights', 3, 1) };
      localStorage.removeItem('pjcc.town.v1');
      return out;
    });
    ok(RB.rating.join() === '1460,1460' && RB.nights.join() === '3,3',
      'mergeTown: your rating and the booth\'s nights are the MAX both ways — neither can be handed back',
      JSON.stringify(RB));

    /* ══ MONEY on the site's side (2026-09-30, his picks 1 5 9 and the synced half of 3 4 7) ══ */
    const MO = await page.evaluate(() => {
      const out = {};
      const set = (o) => localStorage.setItem('pjcc.pt.last.v1', JSON.stringify(o));
      set({ bot: 'maxwell', result: '1-0', won: true, pos: '', took: 17, at: 5000 * 1000 });
      out.took = PJCC.townTook('maxwell', 0);
      out.wrongKey = PJCC.townTook('nate', 0);
      set({ bot: 'maxwell', result: '0-1', won: false, pos: '', took: 17, at: 5000 * 1000 });
      out.loss = PJCC.townTook('maxwell', 0);
      set({ bot: 'maxwell', result: '1-0', won: true, pos: '', took: 999, at: 5000 * 1000 });
      out.capped = PJCC.townTook('maxwell', 0);
      set({ bot: 'maxwell', result: '1-0', won: true, pos: '', at: 5000 * 1000 });
      out.legacy = PJCC.townTook('maxwell', 0);
      out.credits = PJCC.townCredits();
      out.trade = PJCC.townExchange(1);
      out.result = PJCC.townExchangeResult();
      localStorage.removeItem('pjcc.town.v1');
      PJCC.mergeTown({ rent_on: '2026-09-30', bounty_done: { '2026-09-30:beat': 1 },
        favors: { Maxwell: 2 }, lessons_used: { Maxwell: 1 }, packs: { first: 1 } });
      out.m = PJCC.mergeTown({ rent_on: '2026-09-01', bounty_done: { '2026-09-29:mine': 1 },
        favors: { Maxwell: 1, Nate: 1 }, lessons_used: { Maxwell: 0 }, packs: {} });
      return out;
    });
    ok(MO.took === 17 && MO.wrongKey === 0 && MO.loss === 0,
      '⭐ townTook: the material you took, on a win against that person only', JSON.stringify(MO));
    ok(MO.capped === 39 && MO.legacy === 0,
      '…capped at a whole army (39), and 0 for a record from before the stamp — never a guess');
    ok(MO.credits === -1 && MO.trade === 'signed-out' && MO.result === '',
      '⭐ the exchange is shut signed out: no credits to show, and no trade starts');
    ok(MO.m.rent_on === '2026-09-30' && MO.m.bounty_done['2026-09-30:beat'] && MO.m.bounty_done['2026-09-29:mine']
      && MO.m.favors.Maxwell === 2 && MO.m.favors.Nate === 1 && MO.m.lessons_used.Maxwell === 1 && MO.m.packs.first,
      '⭐ mergeTown money: rent date LATER wins, bounties and packs UNION, favors and lessons MAX',
      JSON.stringify(MO.m).slice(0, 200));

    /* ⭐ materialTaken, lifted out of the Park Tables page and run against real games. */
    {
      const C = require('../assets/js/pjcc-chess.js');
      const pt = fs.readFileSync(path.join(ROOT, 'games/park-tables/index.html'), 'utf8').replace(/\r\n/g, '\n');
      const src = (/function materialTaken\(st\)\{[\s\S]*?\n  \}\n/.exec(pt) || [''])[0];
      const replay = (st) => {
        let S = C.parseFEN(st.fen0 || C.START_FEN);
        for (const u of (st.moves || '').trim().split(/\s+/).filter(Boolean)) {
          const m = C.findMove(S, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), u[4] || null);
          if (!m) return { S: S, valid: false };
          S = C.makeMove(S, m);
        }
        return { S: S, valid: true };
      };
      const side = (st) => (st && st.pc === 'b') ? 'b' : 'w';
      let took = null;
      try { took = new Function('C', 'botGame', 'sidePlayed', src + '\nreturn materialTaken;')(C, replay, side); } catch (e) {}
      const t = (moves, pc) => took ? took({ moves: moves, pc: pc }) : NaN;
      ok(src !== '' && /took: materialTaken\(st\)/.test(pt),
        '⭐ Park Tables stamps the material you took on every result');
      ok(t('e2e4 d7d5 e4d5 d8d5', 'w') === 1 && t('e2e4 d7d5 e4d5 d8d5', 'b') === 1,
        '…a pawn each way is 1 for whichever side you played');
      ok(t('e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6', 'b') === 3 && t('e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6', 'w') === 3,
        '…a bishop for a knight is 3 and 3');
      ok(t('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7', 'w') === 1 && t('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7', 'b') === 0,
        '…the scholar\'s mate took one pawn, and Black took nothing');
      ok(t('e2e4 zz99', 'w') === 0, '…and a record it cannot replay pays 0, never a guess');
    }

    /* ══ 2b · the way BACK into the game ══ */
    const S = await page.evaluate(() => {
      localStorage.removeItem('pjcc.town.v1');
      const empty = PJCC.townState();
      PJCC.mergeTown({ day: 9, ore: 42, army: [0, 1, 2], beaten: { crockett: 8 } });
      return { empty: empty, after: PJCC.townState() };
    });
    ok(S.empty === null, 'townState: null before anything is known — not an empty object');
    ok(S.after && S.after.ore === 42 && S.after.army.length === 3,
      'townState: hands back the merged copy for the town to read at boot',
      'ore ' + (S.after || {}).ore);

    /* ══ 2b′ · three saves  (his, 2026-10-27: "Can each account have up to 3 saves?") ══ */
    const S3 = await page.evaluate(() => {
      const keys = () => Object.keys(localStorage).filter((k) => k.indexOf('pjcc.town.v1') === 0).sort();
      for (const k of keys()) localStorage.removeItem(k);
      const o = {};
      PJCC.mergeTown({ ore: 50, army: [0, 1, 2] });
      PJCC.mergeTown({ ore: 9, army: [5], run: 1000 }, 2);
      o.s1 = PJCC.townState(1); o.s1Bare = PJCC.townState(); o.s2 = PJCC.townState(2); o.s3 = PJCC.townState(3);
      o.keys = keys();
      o.same = PJCC.mergeTown({ ore: 4, army: [7], run: 1000 }, 2);
      o.later = PJCC.mergeTown({ ore: 1, army: [], run: 2000 }, 2);
      o.stale = PJCC.mergeTown({ ore: 99, army: [3, 4], run: 1000 }, 2);
      o.s2End = PJCC.townState(2);
      o.s1End = PJCC.townState(1);
      PJCC.mergeTown({ ore: 3 }, 7);
      o.keysEnd = keys();
      for (const k of keys()) localStorage.removeItem(k);
      return o;
    });
    ok(S3.s1 && S3.s1.ore === 50 && S3.s1Bare && S3.s1Bare.ore === 50 && S3.s2 && S3.s2.ore === 9 && S3.s3 === null
       && JSON.stringify(S3.keys) === JSON.stringify(['pjcc.town.v1', 'pjcc.town.v1.s2']),
      '⭐ three saves: each its own store, and Save 1 is the store it always was  (pjcc.town.v1, then .s2 and .s3)',
      JSON.stringify(S3.keys));
    ok(S3.same && S3.same.ore === 9 && JSON.stringify(S3.same.army) === '[5,7]',
      '…two copies of ONE run merge as they always have: the union', JSON.stringify(S3.same));
    ok(S3.later && S3.later.ore === 1 && S3.later.army.length === 0 && S3.later.run === 2000,
      '⛑⛑ …a LATER run, begun again somewhere else, replaces the old one whole',
      'the union would hand a New Game straight back the run it began over');
    ok(S3.stale && S3.stale.run === 2000 && S3.stale.ore === 1 && S3.s2End && S3.s2End.ore === 1 && S3.s2End.army.length === 0,
      '⛑ …and a late push of the run it replaced changes nothing', JSON.stringify(S3.s2End));
    ok(S3.s1End && S3.s1End.ore === 50 && JSON.stringify(S3.keysEnd) === JSON.stringify(['pjcc.town.v1', 'pjcc.town.v1.s2']),
      '…while Save 1 sat through all of it untouched, and a number that is not one of the three is Save 1, never a store of its own',
      JSON.stringify(S3.keysEnd));

    /* ══ 2c · the scouting facts, and whether they can be TRUE ══ */
    const PAGE_SRC = fs.readFileSync(path.join(ROOT, 'games/checker-town/index.html'), 'utf8');
    ok(/id="ct-facts-data"/.test(PAGE_SRC) && /site\.data\.regulars/.test(PAGE_SRC),
      'the facts island is READ from _data/regulars.yml, never typed');
    ok(/window\.TOWN_FACTS/.test(PAGE_SRC), 'and it publishes window.TOWN_FACTS for the game');

    const YML = fs.readFileSync(path.join(ROOT, '_data/regulars.yml'), 'utf8');
    const sysIds = [...YML.matchAll(/^\s*sys_[wb]:\s*(\S+)\s*$/gm)].map((m) => m[1]);
    ok(sysIds.length > 0, 'regulars.yml still carries sys_w/sys_b', sysIds.length + ' ids');
    const named = await page.evaluate((ids) => {
      const bad = [];
      for (const id of ids) {
        const s = window.PJCCSystems && PJCCSystems.get(id);
        if (!s || !s.name) bad.push(id);
      }
      return bad;
    }, sysIds);
    ok(named.length === 0,
      '…and pjcc-systems.js can name every one of them — a blank fact spends the reveal',
      named.join(' · '));

    /* ══ 3 · the pull rides the existing request ══ */
    const PROF = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8');
    const pull = PROF.slice(PROF.indexOf('PJCC.ready.then('), PROF.indexOf("['catch']"));
    ok(/r\.game === 'checker-town'/.test(pull),
      'the town rides the ONE myStats() pull — no second round trip', 'in PJCC.ready.then');
    ok(/townMerge\(/.test(pull), '…and merges what comes back rather than overwriting');


    /* ⛑ THE TWO JAPANESE ROOMS CAME OFF THE SLOW-ROLL, 2026-09-03. */
    /* his: "it's time - let's just do it" */
    const GD_DATA = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-games-data.js'), 'utf8');
    const listed = (slug) => new RegExp("^\\s*\\{ slug:'" + slug + "'", 'm').test(GD_DATA);
    ok(listed('shogi-island'), 'Shogi Island is listed in the games registry, not commented out');
    ok(listed('reading-room'), '…and so is the Reading Room');
    ok(!/reading-room'[^\n]*soon:true/.test(GD_DATA),
      '…without a "coming soon" ribbon on a game that shipped in June');
    for (const g of ['shogi-island', 'reading-room']) {
      ok(!/^noindex:\s*true/m.test(fs.readFileSync(path.join(ROOT, 'games/' + g + '/index.html'), 'utf8')),
        '…and /games/' + g + '/ no longer hides from search  (no live game carries noindex)');
    }

    /* the head-to-head, before you sit down (2026-09-03). */
    ok(/function h2hWords\(/.test(PT) && /h2hWords\(id\)/.test(PT),
      'the bench card shows your record against a seat — ONE reader, two shapes');
    ok(/var rec = resume \? '' : h2hWords\(id\);/.test(PT),
      '…resume outranks it, and neither is glued onto the rating  (⚠ a 143px card wraps)');
    ok(/localStorage\.setItem\('pjcc\.puz\.log\.v1'/.test(fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_fork.html'), 'utf8')),
      'the puzzle room logs each result for the town');
    ok(/PJCC\.puzzleResult = function \(since\)/.test(PROF) && /JSON\.stringify\(out\)/.test(PROF),
      '…and the profile hands it over as a STRING — a JS array does not cross the bridge');
    ok(/local\.island_open = !!\(local\.island_open \|\| remote\.island_open\)/.test(PROF),
      '…the oars merge by OR, like every other earned thing');

    /* ══ THE WRONG MOVE COUNTS AT ONCE — 2026-10-29 ══ */
    /* his: "Making the wrong move, whether they get up mid-puzzle or not, counts against them. leaving a puzzle that can
       still be correctly solved costs nothing." The room settles a puzzle the moment its credit goes, so closing the tab
       after a wrong move changes nothing. (The Champ's three left this room for the town's table the same day.) */
    {
      await page.evaluate(() => localStorage.removeItem('pjcc.puz.log.v1'));
      const tgt = browser.waitForTarget((t) => t.url().endsWith('/w/'), { timeout: 10000 });
      await page.evaluate(() => { window.open('/w/', '_blank'); });
      const pop = await (await tgt).page();
      pop.on('pageerror', (e) => errs.push('room: ' + e.message));
      await pop.waitForFunction(() => { const f = document.querySelector('iframe');
        return f && f.contentWindow && typeof f.contentWindow.spoil === 'function'; }, { timeout: 15000 });
      const fr = pop.frames().find((f) => f.url().includes('pjcc_fork.html'));
      await fr.evaluate(() => document.getElementById('journey-btn').click());
      await fr.waitForFunction(() => typeof G !== 'undefined' && G && G.phase === 'await', { timeout: 10000 });
      const logged = () => fr.evaluate(() => JSON.parse(localStorage.getItem('pjcc.puz.log.v1') || '[]').map((r) => r.c).join(''));
      /* a move the rules allow that is not the answer, tapped where a finger taps it */
      const wrongAt = await fr.evaluate(() => {
        const exp = uci(G.p.line[G.step][0]), r = document.querySelector('canvas').getBoundingClientRect();
        const at = (x, y) => { const c = cell(x, y); return { x: r.left + c.x * r.width / W, y: r.top + c.y * r.height / H }; };
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const pc = G.board[y][x];
          if (!pc || pc.c !== G.orient) continue;
          for (const m of legalFrom(G.board, x, y)) {
            if (x === exp.fx && y === exp.fy && m.x === exp.tx && m.y === exp.ty) continue;
            if (G.p.line.length === 1 && isWinningAltMove(G.p, G.board, x, y, m.x, m.y)) continue;
            return [at(x, y), at(m.x, m.y)];
          }
        }
        return null;
      });
      const tapAt = (pt) => fr.evaluate((q) => document.querySelector('canvas')
        .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: q.x, clientY: q.y })), pt);
      const log0 = await logged();
      if (wrongAt) { await tapAt(wrongAt[0]); await tapAt(wrongAt[1]); }
      const mid = await fr.evaluate(() => ({ settled: !!G.settled, phase: G.phase, clean: G.clean, streak: run.stats.streak }));
      const log1 = await logged();
      await fr.evaluate(() => puzzleSolved());
      const log2 = await logged();
      ok(!!wrongAt && log0 === '' && log1 === '0' && mid.settled && mid.phase === 'await' && !mid.clean && mid.streak === 0 && log2 === '0',
        '⭐ his 10-29: a wrong move in the room counts against you the moment it is made, so a tab shut after it changes nothing, and finishing the puzzle does not count it twice',
        JSON.stringify({ log0, log1, log2, mid }));
      await pop.close();
    }
    const gdCh = fs.existsSync(path.join(process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town', 'core/state/state_challenge.gd'))
      ? fs.readFileSync(path.join(process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town', 'core/state/state_challenge.gd'), 'utf8') : '';
    ok(!/oars|backToTown/.test(fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_fork.html'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')) && !/\?oars=/.test(gdCh),
      '…and the room has no `?oars=` mode left: the town no longer sends anybody there for the Champ\'s three');

    ok(errs.length === 0, 'no page errors', errs.join(' | '));

    /* ══ 4 · the Godot half asks, and the stand-in is off on web ══ */
    /* ⚠ THE GAME ITSELF, not a copy: the mirror in private/docs/godot/ was retired 2026-10-19. */
    const GD = process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town';
    if (fs.existsSync(GD)) {
      /* ⚠ THE GAME IS IN FEATURE FOLDERS (2026-10-19): a check names a file and GDF finds it; GD_LIST is
         every file in the game by name. A name used twice is a red check, never a guess. */
      const GD_INDEX = new Map(), GD_DUPS = [];
      (function index(d) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          if (['.godot', '.git', 'tests', 'engine'].includes(e.name)) continue;
          const f = path.join(d, e.name);
          if (e.isDirectory()) index(f);
          else if (!GD_INDEX.has(e.name)) GD_INDEX.set(e.name, f);
          else if (e.name !== 'README.md') GD_DUPS.push(e.name);
        }
      })(GD);
      const GDF = (f) => GD_INDEX.get(f) || path.join(GD, f);
      /* ⚠ town.gd IS READ WHOLE: its inner classes live in town/parts/ (2026-10-19) and are folded back in at the
         line that preloads each, so every check sees one town.gd and the parts are not listed on their own.
         split_town.py proved the fold gives back the original text. */
      const readRaw = fs.readFileSync;
      const IN_PARTS = path.join('town', 'parts') + path.sep;
      /* ⚠ game_state.gd IS READ AS ALL OF GameState (2026-10-20): the hub and its nine parts in core/state/, AS
         WRITTEN, so a check finds a function in whichever part holds it and the parts are not listed on their own.
         A name another part holds reads qualified where it is used: GameState.money.ore. */
      const IN_STATE = path.join('core', 'state') + path.sep;
      const GD_ALL = [...GD_INDEX.keys()].sort();
      const GD_LIST = GD_ALL.filter((n) => !GD_INDEX.get(n).includes(IN_PARTS) && !GD_INDEX.get(n).includes(IN_STATE));
      const GS_GD = path.resolve(GDF('game_state.gd'));
      const STATE_PART = /^const (\w+)Part := preload\("res:\/\/core\/state\/(state_\w+\.gd)"\)$/gm;
      const gsWhole = () => {
        const hub = readRaw.call(fs, GS_GD, 'utf8').replace(/\r\n/g, '\n');
        return [hub].concat([...hub.matchAll(STATE_PART)]
          .map((m) => readRaw.call(fs, GDF(m[2]), 'utf8').replace(/\r\n/g, '\n'))).join('\n');
      };
      const TOWN_GD = path.resolve(GDF('town.gd'));
      const PRELOAD = /^const (\w+) := preload\("res:\/\/town\/parts\/(\w+\.gd)"\)$/gm;
      const townWhole = () => {
        const text = readRaw.call(fs, TOWN_GD, 'utf8').replace(/\r\n/g, '\n');
        const inner = [...text.matchAll(PRELOAD)].map((m) => m[1]);
        if (!inner.length) return text;
        const qual = new RegExp('CheckerTown\\.(' + inner.join('|') + ')\\b', 'g');
        return text.replace(PRELOAD, (all, name, file) => {
          const pl = readRaw.call(fs, GDF(file), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
          let k = 0;
          while (pl[k].startsWith('#')) k++;
          let base = pl[k].slice('extends '.length);
          const bm = base.match(/^"res:\/\/town\/parts\/(\w+)\.gd"$/);
          if (bm) base = inner.find((n) => n.toLowerCase() === bm[1].replace(/_/g, ''));
          return pl.slice(0, k).concat(['class ' + name + ' extends ' + base + ':'],
            pl.slice(k + 1).map((l) => (l === '' ? l : '\t' + l.replace(qual, '$1')))).join('\n');
        });
      };
      fs.readFileSync = function (p, ...rest) {
        const at = typeof p === 'string' ? path.resolve(p) : '';
        if (at === TOWN_GD || at === GS_GD) {
          const whole = at === TOWN_GD ? townWhole() : gsWhole();
          return rest.length ? whole : Buffer.from(whole, 'utf8');
        }
        return readRaw.call(fs, p, ...rest);
      };
      /* ⚠⚠ A NAME THAT MOVED AND WAS MISSED IS NOT A COMPILE ERROR: GameState.ore on a hub without one fails only
         on the day its line runs. So every GameState.<x> in the game must be the hub's own, and every
         GameState.<part>.<y> must be a member of that part, read off the files themselves. */
      {
        const gdMask = (s) => s.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g, (t) => t.replace(/[^\n]/g, ' '));
        const declsOf = (s) => new Set([...gdMask(s).matchAll(/^(?:static )?(?:func|var|const|signal|enum|class) (\w+)/gm)].map((m) => m[1]));
        const hubSrc = readRaw.call(fs, GS_GD, 'utf8').replace(/\r\n/g, '\n');
        const held = [...hubSrc.matchAll(STATE_PART)].map((m) => ({ name: m[1].toLowerCase(), cls: m[1] + 'Part', file: m[2] }));
        const parts = {};
        for (const h of held) parts[h.name] = { src: readRaw.call(fs, GDF(h.file), 'utf8').replace(/\r\n/g, '\n'), ...h };
        for (const p of Object.values(parts)) p.decls = declsOf(p.src);
        const hubDecls = declsOf(hubSrc);
        const OBJ = new Set(['set', 'get', 'call', 'has_method', 'connect', 'is_connected', 'emit_signal', 'has_signal']);
        const once = held.filter((h) => new RegExp('^var ' + h.name + ': ' + h.cls + ' = ' + h.cls + '\\.new\\(\\)$', 'm').test(hubSrc)
          && /^extends RefCounted\n/.test(parts[h.name].src));
        ok(held.length === 11 && once.length === 11 && new Set(held.map((h) => h.name)).size === 11,
          '⭐ GameState is the save, the sync, the tick and the day, holding eleven parts (core/state/): each a RefCounted, held once',
          held.map((h) => h.name).join(' '));
        const bad = [];
        let named = 0;
        for (const f of GD_ALL.filter((n) => n.endsWith('.gd'))) {
          const c = gdMask(readRaw.call(fs, GDF(f), 'utf8').replace(/\r\n/g, '\n'));
          for (const m of c.matchAll(/\bGameState\.(\w+)(?:\.(\w+))?/g)) {
            named++;
            if (parts[m[1]] ? !(m[2] && parts[m[1]].decls.has(m[2])) : !hubDecls.has(m[1]) && !OBJ.has(m[1])) bad.push(f + ': ' + m[0]);
          }
          if (f === 'game_state.gd') {
            for (const m of c.matchAll(new RegExp('(?<![.\\w])(' + Object.keys(parts).join('|') + ')\\.(\\w+)', 'g'))) {
              named++;
              if (!parts[m[1]].decls.has(m[2])) bad.push(f + ': ' + m[0]);
            }
          }
        }
        ok(named > 500 && bad.length === 0, '⚠⚠ …and every name in the game that says GameState is one GameState or its part declares',
          bad.length ? bad.slice(0, 6).join('  ') : named + ' names, every one declared where it points');
        const swapped = GD_ALL.filter((n) => n.endsWith('.gd')).filter((f) => new RegExp('\\bGameState\\.(' + Object.keys(parts).join('|')
          + ')\\s*=[^=]').test(gdMask(readRaw.call(fs, GDF(f), 'utf8')))
          || (f === 'game_state.gd' && new RegExp('^\\s+(' + Object.keys(parts).join('|') + ')\\s*=[^=]', 'm').test(gdMask(hubSrc))));
        ok(swapped.length === 0, '⚠ …and no part is ever replaced: a room connects to a part\'s own signals, and a new one would hear nothing',
          swapped.join(' ') || 'made once, in GameState');
        /* ⚠ load_state SETS SOME BY NAME (holders): a name on the wrong part is dropped without a word. */
        const holders = /var holders := \{([^}]*)\}/.exec(hubSrc);
        const pairs = holders ? [...holders[1].matchAll(/"(\w+)": (\w+)/g)] : [];
        const misheld = pairs.filter((m) => !parts[m[2]] || !new RegExp('^var ' + m[1] + '\\b', 'm').test(parts[m[2]].src));
        ok(pairs.length >= 8 && misheld.length === 0, '⚠ …and every value load_state sets by name is a variable of the part it names',
          misheld.length ? misheld.map((m) => m[1] + ' on ' + m[2]).join(' ') : pairs.length + ' set by name');
      }
      /* ⚠ THE DIALS ARE core/tuning.tres (2026-10-19): he sets them in the Inspector and Tuning.now() reads them. The
         gate holds a slider's ends (tuning.gd's @export_range), never the value between them, because a slider he
         moves must not stop a push. A const NAME a check still says is read off the dial it became (TUNED). */
      const TUNE_GD = readRaw.call(fs, GDF('tuning.gd'), 'utf8').replace(/\r\n/g, '\n');
      const TUNE_RES = readRaw.call(fs, GDF('tuning.tres'), 'utf8').replace(/\r\n/g, '\n');
      const tune = (n) => {
        const m = new RegExp('^' + n + ' = (-?[\\d.]+)$', 'm').exec(TUNE_RES) || new RegExp('var ' + n + ' := (-?[\\d.]+)').exec(TUNE_GD);
        return m ? +m[1] : NaN;
      };
      const tuneRange = (n) => {
        const m = new RegExp('@export_range\\((-?[\\d.]+), (-?[\\d.]+)[^)]*\\) var ' + n + ' :=').exec(TUNE_GD);
        return m ? [+m[1], +m[2]] : null;
      };
      const TUNED = { SPEED: 'walk_speed', RUN_SPEED: 'run_share', RUN_GRACE: 'run_grace', SKATE_TOP: 'skate_top', SKATE_PUSH: 'skate_push', SKATE_COAST: 'skate_coast', SKATE_TURN: 'skate_turn', SKATE_STRIDE: 'skate_stride', JUMP_SECS: 'jump_secs', JUMP_HIGH: 'jump_high', CAM_TRAIL: 'camera_trail', LOOK_REACH: 'look_reach', LOOK_RATE: 'look_rate', ENERGY_CAP: 'energy_cap', GAME_COST: 'game_cost', DRAIN_MINUTES: 'drain_minutes', RUN_TIRES_SECS: 'run_tires_secs', FULL_SETS: 'lift_full_sets', LOWER: 'lift_lower', FORCE: 'lift_force', LOAD: 'lift_load', MASH: 'lift_mash', PINNED: 'lift_pinned', RESTING: 'lift_resting', COUNTS: 'lift_counts', REP_GAIN: 'lift_rep_gain', REP_COST: 'lift_rep_cost', FAIL_COST: 'lift_fail_cost', LATE: 'lift_late', GALLOP: 'knight_gallop', HOLD_SECS: 'knight_hold_secs', WAIT_SECS: 'knight_wait_secs', GONE_AT: 'knight_gone_at', AGAIN_SECS: 'knight_again_secs' };
      const dial = (name, orConst) => (TUNED[name] ? tune(TUNED[name]) : orConst(name));
      /* ⚠ EVERYBODY'S WORDS ARE people/lines/<who>.txt (2026-10-19), read by the game's own rules (core/lines.gd):
         a [heading], one line a row, a row starting # a note. words(who)[heading] is what the game says. */
      /* ⚠ HIS HOME IS LAID OUT IN THE EDITOR (step 6, 2026-10-19): a Marker2D under Layout in home.tscn places each
         piece, and home.gd's number is only the fallback for a missing marker (NateHome.where). A position a check
         reads off home.gd is read off the marker first. */
      const HOME_PIECES = { BED_AT: 'Bed', DOG_BED_AT: 'PrincessBed', BOARD_AT: 'Board', MILO_BED_AT: 'MiloBed', ARGUS_BED_AT: 'ArgusBed', MILO_BOARD_AT: 'MiloBoard', ARGUS_BOARD_AT: 'ArgusBoard', FRIDGE_AT: 'Fridge', RUG_AT: 'Rug', RACK_AT: 'Rack', MAT_AT: 'Mat', SHOES_AT: 'Shoes', BLADES_AT: 'Blades', STAND_AT: 'Nightstand', CUSHION_AT: 'Cushion' };
      const HOME_TSCN = readRaw.call(fs, GDF('home.tscn'), 'utf8').replace(/\r\n/g, '\n');
      const marker = (piece) => {
        const at = HOME_TSCN.indexOf('[node name="' + piece + '" type="Marker2D" parent="Layout"]');
        if (at < 0) return null;
        const next = HOME_TSCN.indexOf('\n[', at + 1), body = HOME_TSCN.slice(at, next < 0 ? undefined : next);
        const m = /\nposition = Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(body);
        return m ? { x: +m[1], y: +m[2] } : { x: 0, y: 0 };
      };
      const layoutAt = (src, name) => (/class_name NateHome/.test(src) && HOME_PIECES[name] ? marker(HOME_PIECES[name]) : null);
      {
        const hg = readRaw.call(fs, GDF('home.gd'), 'utf8').replace(/\r\n/g, '\n');
        const lay = readRaw.call(fs, GDF('home_layout.gd'), 'utf8').replace(/\r\n/g, '\n');
        const missing = Object.values(HOME_PIECES).filter((p) => !marker(p));
        const unread = Object.entries(HOME_PIECES).filter(([c, p]) => !hg.includes('where("' + p + '", ' + c + ')')).map(([, p]) => p);
        ok(/\[node name="Layout" type="Node2D" parent="\."\]\nscript = ExtResource\(/.test(HOME_TSCN) && /path="res:\/\/rooms\/home_layout\.gd"/.test(HOME_TSCN)
           && missing.length === 0 && unread.length === 0
           && /func where\(piece: String, fallback: Vector2\) -> Vector2:\s*\n\s*var m := get_node_or_null\("Layout\/" \+ piece\) as Node2D\s*\n\s*return m\.position if m != null else fallback/.test(hg),
          '⭐ his home is laid out in the editor: a marker under Layout in home.tscn for every piece, and home.gd places each at its marker  (the code\u2019s number is only the fallback)',
          (missing.length ? 'no marker: ' + missing.join(' ') : Object.keys(HOME_PIECES).length + ' markers') + (unread.length ? '; not read: ' + unread.join(' ') : ''));
        ok(/^@tool/.test(lay) && /func _draw\(\) -> void:\s*\n\s*if not Engine\.is_editor_hint\(\):\s*\n\s*return/.test(lay)
           && Object.values(HOME_PIECES).every((p) => lay.includes('"' + p + '"')),
          '…and the Layout draws each piece\u2019s name and size in the editor only  (the game draws nothing for it)');
        /* ⚠ ON THE FLOOR: a piece dragged past the round wall is a bug, wherever else he puts it. */
        const ROOM = { mx: 0, my: 5, rx: 500, ry: 278 };
        const off = Object.values(HOME_PIECES).filter((p) => { const q = marker(p); return q && ((q.x - ROOM.mx) / ROOM.rx) ** 2 + ((q.y - ROOM.my) / ROOM.ry) ** 2 > 1; });
        ok(off.length === 0, '⚠ …and every marker stands on the floor, inside the round wall', off.join(' ') || 'all ' + Object.keys(HOME_PIECES).length + ' inside');
      }
      const LINES_DIR = path.join(GD, 'people', 'lines');
      const LINES_ALL = fs.existsSync(LINES_DIR) ? fs.readdirSync(LINES_DIR).filter((f) => f.endsWith('.txt')).sort() : [];
      const words = (who) => {
        const f = path.join(LINES_DIR, who.toLowerCase().replace(/ /g, '_') + '.txt'), out = {};
        if (!fs.existsSync(f)) return out;
        let h = '';
        for (const raw of readRaw.call(fs, f, 'utf8').split('\n')) {
          const row = raw.trim();
          if (row === '' || row.startsWith('#')) continue;
          if (row.startsWith('[') && row.endsWith(']') && !row.includes(' ')) { h = row.slice(1, -1); out[h] = out[h] || []; continue; }
          if (h) out[h].push(row);
        }
        return out;
      };
      {
        const lc = readRaw.call(fs, GDF('lines.gd'), 'utf8').replace(/\r\n/g, '\n');
        const empty = LINES_ALL.filter((f) => Object.values(words(f.replace(/\.txt$/, ''))).every((rows) => rows.length === 0));
        ok(/^class_name Lines/m.test(lc) && /static func list\(who: String, heading: String\) -> Array\[String\]:/.test(lc)
           && /if not FileAccess\.file_exists\(path\):\s*\n\s*return out/.test(lc) && LINES_ALL.length >= 15 && empty.length === 0,
          '⭐ everybody\u2019s words are one file each in people/lines/, read by name  (a missing file is a quiet person, not a stopped game)',
          LINES_ALL.length + ' files' + (empty.length ? '; nothing under any heading: ' + empty.join(' ') : ''));
        const codeish = LINES_ALL.filter((f) => /^\s*(func |var |const |extends |@|\w+ := )/m.test(readRaw.call(fs, path.join(LINES_DIR, f), 'utf8')));
        ok(codeish.length === 0, '…and they hold words only: headings, notes and lines', codeish.join(' ') || LINES_ALL.join(' '));
        ok(/include_filter="people\/lines\/\*\.txt"/.test(readRaw.call(fs, GDF('export_presets.cfg'), 'utf8')),
          '⚠ …and the web build carries them  (a .txt is not a resource, so export_presets.cfg lists them)');
        const typed = GD_ALL.filter((n) => /\.gd$/.test(n)).filter((n) => /\.(lines|board_lines) = \[\s*"|\.(local_line|self_line|razz_line|before_line|part_line) = "/
          .test(readRaw.call(fs, GDF(n), 'utf8')));
        ok(typed.length === 0, '⚠ …and no script types a person\u2019s words where they stand any more', typed.join(' ') || 'none do');
      }
      {
        const dials = [...TUNE_GD.matchAll(/^@export_range\(([^)]*)\) var (\w+) := (-?[\d.]+)/gm)].map((m) => m[2]);
        const keys = [...TUNE_RES.matchAll(/^(\w+) = /gm)].map((m) => m[1]).filter((k) => k !== 'script');
        const out = dials.filter((k) => { const v = tune(k), r = tuneRange(k); return !r || !(v >= r[0] && v <= r[1]); });
        const stray = keys.filter((k) => !dials.includes(k));
        ok(/^class_name Tuning\nextends Resource/m.test(TUNE_GD) && /static func now\(\) -> Tuning:[\s\S]*?_now = Tuning\.new\(\)/.test(TUNE_GD)
           && /path="res:\/\/core\/tuning\.gd"/.test(TUNE_RES) && /script = ExtResource\(/.test(TUNE_RES)
           && dials.length >= 30 && out.length === 0 && stray.length === 0,
          '⭐ the dials are one file he sets in the Inspector: each one a slider, each value inside its slider  (a missing file plays on the defaults)',
          dials.length + ' dials' + (out.length ? '; outside their slider: ' + out.join(' ') : '') + (stray.length ? '; not a dial: ' + stray.join(' ') : ''));
        const top = tuneRange('skate_top'), turn = tuneRange('skate_turn');
        ok(top && top[1] <= 1.5 && turn && turn[0] >= 6,
          '⛑ his two calls are the skating sliders\u2019 own ends: top speed at most 1.5\u00d7 the walk, turning at least 6 a second  (his: "the turns are too rounded and the top speed is significantly too high")',
          'skate_top ' + top + ' · skate_turn ' + turn);
        const homes = { 'player.gd': Object.keys(TUNED), 'dog.gd': ['TROT'], 'knight.gd': Object.keys(TUNED),
          'lift.gd': Object.keys(TUNED), 'game_state.gd': Object.keys(TUNED) };
        const still = Object.entries(homes).filter(([f, names]) =>
          new RegExp('^const (' + names.join('|') + ') := -?[\\d.]', 'm').test(readRaw.call(fs, GDF(f), 'utf8'))).map(([f]) => f);
        ok(still.length === 0, '\u26a0 …and no dial is still a constant where it used to live: one number, one place',
          still.join(' ') || 'player, dog, knight, lift and game_state read the dials');
      }
      ok(GD_DUPS.length === 0, 'every file in the game has a name of its own, so a check can find it by name',
        GD_DUPS.join(' '));
      /* ⚠ A DOOR TO A MOVED SCENE SILENTLY DOES NOTHING, so every typed path must name a file that is there,
         or one a gen:models row writes there (its `godot`): his dog is named before his first export (12-26). */
      {
        const exported = [...fs.readFileSync(path.join(ROOT, 'tests/gen-models.js'), 'utf8').matchAll(/\bgodot: '([^']+)'/g)].map((m) => m[1]);
        const dead = [];
        for (const f of GD_ALL.filter((n) => /\.(gd|tscn|godot)$/.test(n))) {
          for (const m of readRaw.call(fs, GDF(f), 'utf8')
            .matchAll(/res:\/\/([A-Za-z0-9_\/.\-]+\.(?:gd|tscn|tres|glb|png|ttf|ogg|svg|gdshader))/g)) {
            if (!fs.existsSync(path.join(GD, m[1])) && !exported.includes(m[1])) dead.push(f + ' -> res://' + m[1]);
          }
        }
        ok(dead.length === 0, 'every res:// path in the game names a file that is there',
          dead.length ? dead.slice(0, 6).join('  ') : 'scripts, scenes and project.godot read');
      }
      const gs = fs.readFileSync(GDF('game_state.gd'), 'utf8');
      const zone = fs.readFileSync(GDF('zone.gd'), 'utf8');
      ok(/func poll_challenge\(/.test(gs), 'GameState.challenge.poll_challenge exists');
      ok(/townResult/.test(gs), '…and it calls PJCC.townResult');
      ok(/"at":\s*Time\.get_unix_time_from_system\(\)/.test(gs),
        '…and begin_challenge stamps the errand, or an old win answers for it');
      ok(/return c === false \? 1 : 2;/.test(gs) && /if \(!v\) return 0;/.test(gs),
        '…returning 2/1/0/null, never a bare bool — false and null are one Variant');
      ok(/func resolve_challenge\(won: bool, clean: bool = true\)/.test(gs),
        'a NAMED SQUARE COSTS A CLEAN WIN — difficulty replaced the daily rhythm');
      ok(/if not clean:[\s\S]{0,200}return -2/.test(gs),
        '…and a helped win does NOT retire them: sloppy means go again, like a loss');
      /* ⭐ BOTH CASTLES SINCE 2026-09-12 (his call). */
      /* ⚠ includes(), NOT a regex. */
      ok(gs.includes('func castle_ready_long() -> bool:'),
        'the Assembly offers the long castle too');
      ok(gs.includes('open_at(4, HOME_RANK) and open_at(5, HOME_RANK) and open_at(6, HOME_RANK)'),
        '…and it clears THREE squares — b is empty for the ROOK, though the king never stands on it');
      ok(gs.includes('has_slot(4) and has_slot(0)') && gs.includes('cell_of(0) == Vector2i(7, HOME_RANK)'),
        '…and it is the A-ROOK it checks, slot 0 on file 7  (⚠ our kingside is the LOW files)');
      ok(gs.includes('out.append(Vector2i(5, HOME_RANK))'),
        '…the king is offered c(5), two squares the other way');
      ok(gs.includes('_put(0, Vector2i(4, HOME_RANK))'),
        '…and the a-rook lands on d(4), or the king castles by himself');
      ok(/_poll\.timeout\.connect\(_tick\)/.test(gs) && /\bpoll_challenge\(\)/.test(gs),
        '…on a timer: the new tab means the town never reloads, so nothing else asks');
      ok(/if not OS\.has_feature\("web"\) and not GameState\.worlds\.no_site\(\):\s*\n\s*add_child\(DevReferee/.test(zone),
        'the DevReferee stand-in is DESKTOP ONLY — on web it would hide a broken seam');
      /* ⚠ the half that was missing until 2026-09-03: the town has to READ the account. */
      ok(/func pull_from_site\(/.test(gs) && /townState/.test(gs),
        'GameState.pull_from_site asks the site for the account copy');
      ok(/func merge_in\(/.test(gs) && /int\(challenge\.beaten\.get\(k, -1\)\)/.test(gs),
        '…and merges it by the same rules  (⚠ beaten vs -1: day 0 is a real day)');
      ok(/_pulls_left/.test(gs) && /_poll\.timeout\.connect\(_tick\)/.test(gs),
        '…for the first ticks, so an async myStats() landing late still gets in');
      /* ⭐ the nine squares nobody in the town can give you. */
      ok(/func check_site_unlocks\(/.test(gs) && /townScore/.test(gs),
        'the dead squares are won from the REST OF THE SITE — the board can fill at all now');
      ok(/for \(i = 0; i < gs\.length; i\+\+\)/.test(gs),
        '…in ONE bridge crossing, not one per square on a 2s tick');
      ok(/str\(r\.get\("key", ""\)\) != "" or r\.has\("un"\)/.test(gs),
        '…and claimable() counts them, or army_full() locks the CEO behind them');
      /* ══ the three from 2026-09-03 ══ */
      const player = fs.readFileSync(GDF('player.gd'), 'utf8');
      const door = fs.readFileSync(GDF('door.gd'), 'utf8');
      const town = fs.readFileSync(GDF('town.gd'), 'utf8');
      /* ⛑ THE EDGE IS THE WINDOW'S NOW (2026-09-27), not the whole map's — but it is still
         ONE rect shared by the walls and the paint, which is what this always guarded. */
      ok(/world_bounds/.test(zone) && /world_bounds = region_rect\(region\)/.test(town)
        && /return region_rect\(region\)\.grow\(/.test(town),
        'the map has an edge, and it is the same rect the window paints from');
      ok(/limit_smoothed = true/.test(player) && /func _keep_inside\(/.test(player),
        '…the camera stops at it and so do the feet  (⚠ smoothing overshoots without it)');
      ok(/const GROUND_RECT/.test(town) && !/Rect2\(-1120\.0, -560\.0, 2240\.0, 1780\.0\), GROUND\)/.test(town),
        '…from ONE constant — two copies of the map size drift into a camera stopping in a field');
      /* the compounding thing, visible without going indoors. */
      ok(/func _draw_windows\(/.test(door) && /lit_windows/.test(door),
        'the Assembly wears the board on its face — 16 windows in slot order');
      ok(/GameState\.board\.army_changed\.connect\(_light_the_hall\)/.test(town),
        '…and relights them, because a square can fill from another tab');
      const audio = fs.readFileSync(GDF('town_audio.gd'), 'utf8');
      ok(/AudioStreamWAV/.test(audio) && /FORMAT_16_BITS/.test(audio),
        'there is sound now, synthesized in code — no binary to ship or license');
      ok(/a\.step\(\)/.test(player) && /_walked/.test(player),
        '…footsteps paced by DISTANCE, so they stop when you walk into a wall');

      /* ══ the cast, and the four squares that had no way in ══ */
      /* ⚠ SLICED TO `\n]`, NOT THE FIRST `]`. */
      const rStart = gs.indexOf('const ROSTER');
      const roster = gs.slice(rStart, gs.indexOf('\n]', rStart));
      ok(!/"key": ""\s*\}/.test(roster.replace(/"un":[^}]*/g, '')) || /"un"/.test(roster),
        'no square is a dead end — every one has a key or an "un"');
      ok(/"who": "Robert",\s*"key": "robert"/.test(roster),
        '⛑ Robert has a square — he stood in the town owning nothing you could win');
      ok(/_add_challenger\("Vince", "brother"/.test(town),
        '⛑ Vince is ON THE MAP — he owned the a-rook and was nowhere');
      /* ⛑ A TownDog since 2026-09-04, not _add_challenger. Outside the Assembly, and still the c-bishop. */
      ok(/var dog := TownDog\.princess\(\)/.test(town) && /dog\.position = HALL_AT \+/.test(town)
         && /"Princess": \{ "key": "princess"/.test(fs.readFileSync(GDF('dog.gd'), 'utf8')),
        '…and Princess stands outside the Assembly she gates  (built once, in dog.gd — the house has her too)');
      /* ⚠ the bench was NOT reshaped to fit the town — that failure has happened once. */
      const yml = fs.readFileSync(path.join(ROOT, '_data/regulars.yml'), 'utf8');
      const keys = [...roster.matchAll(/"key": "([a-z]+)"/g)].map((m) => m[1]);
      const real = [...yml.matchAll(/^- key:\s*(\S+)/gm)].map((m) => m[1]);
      ok(keys.every((k) => real.includes(k)),
        '…and every key is a REAL bench seat — a made-up key is a dead door',
        keys.filter((k) => !real.includes(k)).join(' ') || keys.length + ' checked');

      /* six hearts, and a card that works without a mouse. */
      ok(/const HEART_CAP := 6/.test(gs), 'hearts cap at six, not ten');
      ok(/clampi\(int\(people\.hearts\[k\]\), 0, people\.HEART_CAP\)/.test(gs),
        '…and a save from before today is clamped, or six pips sit beside a nine');
      const card = fs.readFileSync(GDF('npc_card.gd'), 'utf8');
      ok(/get_mouse_position/.test(card) && /active_npc\(\)/.test(card),
        'the relationship card has TWO ways in — hover, and standing there  (he is on iOS)');

      const acad = fs.readFileSync(GDF('academy.gd'), 'utf8');
      ok(/scene_path = "res:\/\/rooms\/academy.tscn"/.test(town),
        'the Academy is a building you enter, not a link');
      /* ⚠⚠ A ROOM THAT OPENS ONTO A 404 IS THE WHOLE POINT OF THIS CHECK. */
      const permalinks = new Set();
      const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if (e.name === 'node_modules' || e.name === '.git' || e.name === '_site') continue;
          const f = path.join(dir, e.name);
          if (e.isDirectory()) { walk(f); continue; }
          if (!/\.(md|html)$/.test(e.name)) continue;
          const head = fs.readFileSync(f, 'utf8').slice(0, 900);
          const m = head.match(/^permalink:\s*(\S+)\s*$/m);
          if (m) permalinks.add(m[1].replace(/^["']|["']$/g, ''));
          if (e.name === 'index.html' || e.name === 'index.md') {
            permalinks.add('/' + path.relative(ROOT, dir).replace(/\\/g, '/') + '/');
          }
        }
      };
      walk(ROOT);
      /* ⚠⚠ THE ROOMS ARE READ OUT OF THE FILE, NOT LISTED HERE. */
      const rooms = [...acad.matchAll(/_lesson\("[^"]*",\s*"([^"]+)"/g)].map((m) => m[1]);
      ok(rooms.length >= 3, 'the Academy has its lesson rooms', rooms.length + ' found');
      for (const u of rooms) {
        ok(permalinks.has(u), 'the room for ' + u + ' is a real page, not a 404');
      }
      ok(/world_bounds = Rect2/.test(acad),
        '…and the room has walls, or you walk out into black');

      const hall = fs.readFileSync(GDF('hall.gd'), 'utf8');
      /* ⛑⛑ SUPERSEDED 2026-09-04. */
      /* his: "the message to the left of the assembly board NOT read the names of those who are not there yet (it should be a mystery) but instead a cryptic line." */
      ok(/func _owed\(\)/.test(hall),
        'the lectern still reads the BOARD  (⚠ cryptic is not random — a riddle still points somewhere)');

      /* ══ 5 · MONKEY ISLAND: THE LINE LEFT THE BOX (2026-09-03) ══ */
      const speech = fs.readFileSync(GDF('speech.gd'), 'utf8');
      const inter = fs.readFileSync(GDF('interactable.gd'), 'utf8');
      const ui = fs.readFileSync(GDF('town_ui.gd'), 'utf8');
      const npc = fs.readFileSync(GDF('npc.gd'), 'utf8');
      const chal = fs.readFileSync(GDF('challenger.gd'), 'utf8');

      ok(/extends CanvasLayer/.test(speech) && /get_canvas_transform\(\)/.test(speech),
        'the line is drawn over the speaker — a layer that PROJECTS, not a Label in the world',
        '(a parented label at the map edge is drawn where the camera cannot reach)');
      ok(/u\.say\(text, seconds, self\)/.test(inter) && /u\.talk\(speaker, line, options, self\)/.test(inter),
        '…and every interactable names its own mouth');
      ok(/func speech_top\(/.test(chal) && /func speech_top\(/.test(npc),
        '…and anything taller than its radius raises the line clear of its own picture');
      ok(/var look: int = IDLE if \(_mode == SAY and _bubbled\) else _mode/.test(ui),
        '…a bubbled one-liner leaves the box LOOKING idle, so the prompt does not blink out');
      /* ⛑ REWORDED 2026-09-04, not weakened. speaker() answered "who is talking". */
      ok(/func speaking\(who: Node2D\) -> bool:/.test(
        fs.readFileSync(GDF('speech.gd'), 'utf8')),
        '…a speaker can be asked about, one at a time');
      /* ⚠⚠ THE BOX IS NOT DEAD CODE. */
      ok(/_ui\.say\("Word travels/.test(zone) && /func _bubble\(from: Node2D/.test(ui),
        '…and the BOX still answers when nobody on screen is speaking');

      /* the big fight — the only line in the town that knows the board's total. */
      ok(/"id": "big"/.test(chal) && /GameState\.board\.has_slot\(GameState\.board\.slot_for_key\(key\)\)/.test(chal),
        'a regular whose square you hold offers the big fight');
      ok(/func _big_fight_line\(/.test(chal) && /GameState\.board\.claimable\(\)/.test(chal),
        '…and reads the answer OFF THE BOARD, so it changes as the board fills');

      /* ⛑ the names came off the Assembly, 2026-09-03. */
      ok(/func _draw_plate\(/.test(hall) && !/NAME_OFF/.test(hall),
        'the Assembly wears blank NAMEPLATES — the name is the prize, not the label');
      ok(/if not won or f == null or who == "":\s*\n\s*return/.test(hall),
        '…and an unwon square is written on by nothing');

      /* the testing speed, and the two things that had to move with it. */
      /* his: "we were in the 500s and you sent me into the 1000s but your second-guess was correct." */
      ok(/position_smoothing_speed = maxf\(7\.0, speed \/ /.test(player),
        '…the camera is DERIVED from it, or you outrun your own view');
      ok(/_walked >= speed \* /.test(player),
        '…and so is the footstep, or the cadence is 15 a second');

      /* ══ 6 · SHOGI ISLAND, BY BOAT ══ */
      const isl = fs.readFileSync(GDF('island.gd'), 'utf8');
      /* ⛑⛑ 2026-09-03: this check asserted the OPPOSITE for one day. Do not restore it. */
      /* his: "let's open up the japanese games on Shogi island - it's time - let's just do it." */
      ok(/\burl\s*=\s*"\/games\/shogi-island\/"/.test(isl),
        'the island OPENS the shogi room now  (⛑ the 09-03 reversal, his call)');
      ok(/world_bounds = Rect2/.test(isl), '…and it has an edge');

      /* ══ 6c · THE CROSSING - YOU ROW THERE ══ */
      /* his: "when you get the oars to go to shogi island - can you make a dock on each side? so we don't teleport there, we row there." */
      const seaAt = GDF('sea.gd');
      ok(fs.existsSync(seaAt) && fs.existsSync(GDF('sea.tscn')),
        'the crossing is a room of its own');
      const sea = fs.existsSync(seaAt) ? fs.readFileSync(seaAt, 'utf8') : '';
      ok(/class_name SeaCrossing\s*\nextends TownZone/.test(sea),
        '\u2026a TownZone like every other room, so the HUD, the journal and the pad come free');
      ok(/boat\.scene_path = "res:\/\/rooms\/sea\.tscn"/.test(town)
         && !/scene_path = "res:\/\/rooms\/island\.tscn"/.test(town),
        'the town rowboat opens the WATER, and nothing in town opens the island directly');
      ok(/back\.scene_path = "res:\/\/rooms\/sea\.tscn"/.test(isl)
         && !/scene_path = "res:\/\/town\/town\.tscn"/.test(isl),
        '\u2026and the island rows back into the same water, not straight home');
      ok(/scene_path = "res:\/\/town\/town\.tscn"/.test(sea)
         && /scene_path = "res:\/\/rooms\/island\.tscn"/.test(sea),
        '\u2026which leaves the crossing as the only room that opens either end');

      /* ══ THE FOUR LANDING POINTS, EACH DERIVED AGAINST THE OTHER FILE ══ */
      const v2 = (src, name) => {
        const h = layoutAt(src, name); if (h) return h;
        const m = new RegExp('const ' + name + ' := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)').exec(src);
        return m ? { x: +m[1], y: +m[2] } : null;
      };
      const rc = (src, name) => {
        const m = new RegExp('const ' + name + ' := Rect2\\('
          + '(-?[\\d.]+), (-?[\\d.]+), (-?[\\d.]+), (-?[\\d.]+)\\)').exec(src);
        return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null;
      };
      const num = (src, name) => {
        const m = new RegExp('const ' + name + ' := (-?[\\d.]+)').exec(src);
        return m ? +m[1] : null;
      };
      const inR = (r, q) => !!r && !!q && q.x >= r.x && q.x <= r.x + r.w
        && q.y >= r.y && q.y <= r.y + r.h;
      const tieT = v2(sea, 'TOWN_TIE'), tieI = v2(sea, 'ISLE_TIE');
      const landT = v2(sea, 'TOWN_LANDING'), landI = v2(sea, 'ISLE_LANDING');
      ok(inR(rc(sea, 'TOWN_DOCK'), tieT) && inR(rc(sea, 'ISLE_DOCK'), tieI),
        'out on the water you are put down ON the dock at each end, not beside it');
      /* the town's planks, read the way section 16g reads them. */
      const jm = /const JETTY := Rect2\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(town);
      const km = /func _deck\(\) -> Rect2:\s*\n\s*return Rect2\(SEA_AT\.x - ([\d.]+), SEA_AT\.y - ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(town);
      const sm = /const SEA_AT := Vector2\(([\d.]+), ([\d.]+)\)/.exec(town);
      const jetty2 = jm ? { x: +jm[1], y: +jm[2], w: +jm[3], h: +jm[4] } : null;
      const deck2 = km && sm
        ? { x: +sm[1] - +km[1], y: +sm[2] - +km[2], w: +km[3], h: +km[4] } : null;
      const onPlank = (q) => inR(jetty2, q) || inR(deck2, q);
      const rbRet = /boat\.return_at = Vector2\(([\d.]+), ([\d.]+)\)/.exec(town);
      ok(!!jetty2 && !!deck2 && onPlank(landT),
        '\u2026and the town end of the trip lands you on a plank, never in the sea');
      ok(!!rbRet && onPlank({ x: +rbRet[1], y: +rbRet[2] }),
        '\u2026and so does the rowboat own note  (⛑ 940,820 was open water for two days)');

      /* the island's dock, and the clamp that decides where a body may stand on it. */
      const dm2 = /const DOCK := Rect2\(-SPIT_HALF, ([\d.]+), SPIT_HALF \* 2\.0, ([\d.]+)\)/.exec(isl);
      const spitHalf = num(isl, 'SPIT_HALF'), spitTop = num(isl, 'SPIT_TOP');
      const mid = v2(isl, 'MID'), RX = num(isl, 'RX'), RY = num(isl, 'RY');
      const moor = v2(isl, 'MOORING');
      const iDock = dm2 && spitHalf
        ? { x: -spitHalf, y: +dm2[1], w: spitHalf * 2, h: +dm2[2] } : null;
      ok(!!iDock && inR(iDock, landI) && inR(iDock, moor),
        '\u2026and the island end lands you on its dock, where the boat is tied');
      const sandHalf = (y) => {
        const t = (y - mid.y) / RY;
        return RX * Math.sqrt(Math.max(0, 1 - t * t));
      };
      const halfAt = (y) => Math.max(sandHalf(y), y >= spitTop ? spitHalf : 0);
      const BODY = 17;                                   // TownPlayer.radius + 2
      let offIsland = 0;
      if (iDock && mid && RX && RY && spitTop !== null) {
        for (let y = iDock.y; y <= iDock.y + iDock.h; y += 2) {
          if (halfAt(y) + 0.001 < spitHalf) offIsland++;
        }
      }
      ok(offIsland === 0 && !!moor && Math.abs(moor.x) < halfAt(moor.y) - BODY
         && moor.y <= iDock.y + iDock.h - BODY,
        '\u2026and every plank of that dock is inside what the clamp lets you stand on',
        offIsland + ' rows of dock the island does not reach  (⚠⚠ raise SPIT_TOP past the '
        + 'dock and the boat is somewhere you cannot walk to)');

      /* ══ WHAT YOU ARE, OUT THERE ══ */
      ok(/func _make_player\(\) -> TownPlayer:\s*\n\s*return Rowing\.new\(\)/.test(sea)
         && /class Rowing extends TownPlayer/.test(sea),
        'the thing you steer across is a boat, not a man standing on the sea');
      ok(/velocity = velocity\.lerp\(want, 1\.0 - exp\(-k \* delta\)\)/.test(sea),
        '\u2026with drag, so a hull comes up to speed and coasts down from it',
        'exp(), NEVER a flat lerp by delta - that one is faster on a 144Hz monitor');
      ok(!/\.step\(\)/.test(sea), '\u2026and it does not go clop across open water');
      /* ⚠⚠ THE SHORES ARE OUT OF REACH BY GEOMETRY, NOT BY A WALL. world_bounds is the open water. */
      const wb = /world_bounds = Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(sea);
      const SW = num(sea, 'W'), SHORE = num(sea, 'SHORE');
      ok(!!wb && !!SW && !!SHORE && +wb[1] >= -SW + SHORE && +wb[1] + +wb[3] <= SW - SHORE,
        'the sailable water stops before either beach does',
        wb ? wb[1] + ' to ' + (+wb[1] + +wb[3]) + ', inside +/-' + (SW - SHORE) : 'no bounds');
      ok(/camera_bounds = Rect2\(-W, -H, W \* 2\.0, H \* 2\.0\)/.test(sea),
        '\u2026while the camera still shows them, or you set out toward nothing');
      ok(!!wb && inR({ x: +wb[1], y: +wb[2], w: +wb[3], h: +wb[4] }, tieT)
         && inR({ x: +wb[1], y: +wb[2], w: +wb[3], h: +wb[4] }, tieI),
        '\u2026and both tie-ups are inside it, or you arrive where the clamp will move you');

      ok(/static func hull\(\) -> PackedVector2Array/.test(sea)
         && /SeaCrossing\.moored\(self, GameState\.challenge\.island_open\)/.test(town)
         && /SeaCrossing\.moored\(self, true\)/.test(isl),
        'every boat in the town is drawn from one set of points');
      ok(/SeaCrossing\.plank_dock\(self, JETTY\)/.test(town)
         && /SeaCrossing\.plank_dock\(self, DOCK\)/.test(isl)
         && (sea.match(/plank_dock\(self, (?:TOWN|ISLE)_DOCK\)/g) || []).length === 2,
        '\u2026and every dock from one drawing, at all four places there is one');

      /* ══ AND THE ISLAND'S OWN SHORE ══ */
      ok(/class Beachcomber extends TownPlayer/.test(isl)
         && /func _keep_inside\(\) -> void/.test(isl)
         && /position\.y = clampf\(position\.y, top \+ 1\.0, ShogiIsland\.DOCK\.end\.y - r\)/.test(isl)
         && /var half: float = maxf\(ShogiIsland\.half_at\(position\.y\), r \+ 1\.0\)/.test(isl)
         && /position\.x = clampf\(position\.x, -half \+ r, half - r\)/.test(isl),
        'the island shore is a clamp on the player, not a ring of boxes');
      ok(!/StaticBody2D/.test(isl),
        '\u2026and nothing on the island pretends to be a wall standing in the water');
      ok(/var w: float = sand_half\(y\)/.test(isl)
         && (isl.match(/static func sand_half/g) || []).length === 1,
        '\u2026and the beach it draws and the edge it clamps to are ONE function');
      /* ⚠ THE SQUARE FOLLOWS THE GAME THAT WINS IT. */
      ok(/"who": "Matsu"/.test(roster) && !/Shogi Island",\s*"key"/.test(roster),
        '…and the d-pawn belongs to whoever\'s game wins it');
      /* ⚠⚠ MEASURED, NOT ASSUMED: Godot's built-in font has no kana. */
      const fontAt = GDF('kaede_jp.ttf');
      ok(fs.existsSync(fontAt), 'a font that can draw kana ships with the town');
      if (fs.existsSync(fontAt)) {
        ok(fs.statSync(fontAt).size < 200 * 1024,
          '…and it is a SUBSET, not a 9 MB CJK face', Math.round(fs.statSync(fontAt).size / 1024) + ' kB');
      }
      ok(/fv\.base_font = ThemeDB\.fallback_font/.test(speech) && /fv\.fallbacks = \[jp\]/.test(speech),
        '…as a FALLBACK, so the rest of the town does not change typeface');
      ok(/if jp == null:\s*\n\s*return null/.test(speech),
        '…and a missing font loses Kaede, not the English  [[down-never-stuck]]');
      ok(/no_seat_say/.test(chal) && /no_seat_say = /.test(isl),
        'his chess row is grayed and SAYS WHY — no bench seat was invented for him');

      ok(/const PUZZLE_RUN := 3/.test(gs) && !/func poll_puzzle\(/.test(gs) && !/challenge\.poll_puzzle\(\)/.test(gs),
        'the Puzzle Champ keeps the oars until three clean in a row, counted at his own table and never off the room\'s log',
        'his 10-29: "give the website the table, too" — a puzzle solved in Fork in the Road no longer counts toward his run');
      ok(/puz = \{ "failed_day": GameState\.day_no\(\) \}/.test(gs) && /!= GameState\.day_no\(\)/.test(fnGd(gs, 'puzzle_ready')),
        '…and one wrong answer ends it until tomorrow  (the real tomorrow since 2026-10-03)');
      ok(/func puzzle_more\(/.test(gs) && /NOT puzzle_begin/.test(gs) && /puzzle_more\(\)/.test(fnGd(gs, 'puzzle_begin')),
        '…while "set me another" mid-run does NOT reset the count to zero');
      ok(fnGd(gs, 'puzzle_more').trim() === 'func puzzle_more() -> void:\n\tsit_puzzle()'
         && fnGd(gs, 'puzzle_practice').trim() === 'func puzzle_practice() -> void:\n\tsit_puzzle()',
        '⭐ …and both doors set it at the table in every build: no tab, no `?oars=`, the web too');
      /* ⚠ IT NAMES THE REFUSAL, not the flag. */
      ok(/class Rowboat extends TownDoor/.test(town) &&
         /if not GameState\.challenge\.island_open:\s*\n\s*say\("No oars/.test(town),
        'the boat refuses until the oars are won');
      ok(/class PuzzleChamp extends TownNPC/.test(town) && !/class PuzzleChamp extends TownChallenger/.test(town),
        '…and the Champ is NOT a challenger — he has no bench key and must never be given one');

      /* ══ 6b · THE JAPANESE LANE, OPENED 2026-09-03 ══ */
      /* his: "let's open up the japanese games on Shogi island - it's time - let's just do it. Get Kaede's sibling on the map too and let's do both japanese game (reading room and shogi) - let's do what we can to teach the user japanese if they wish." */
      const town2 = town;
      /* ⚑ MOVED 2026-09-21. */
      /* his: "move the Reading Room to the island" */
      ok(/url = "\/games\/reading-room\/"/.test(isl) && !/url = "\/games\/reading-room\/"/.test(town2),
        'the Reading Room is a building on Shogi Island, and no longer in town');
      /* ⚠⚠ EVERY SITE URL THE TOWN OPENS, PULLED OUT OF THE TOWN. */
      const arc = fs.readFileSync(GDF('arcade.gd'), 'utf8');
      const park = fs.readFileSync(GDF('park.gd'), 'utf8');
      const pit = fs.readFileSync(GDF('depths.gd'), 'utf8');
      const stair = fs.readFileSync(GDF('stairwell.gd'), 'utf8');
      /* ⭐ THE RINGS OPEN SITE GAMES SINCE 2026-10-03; the parked Arcade opens nothing. */
      const rings = fs.readFileSync(GDF('portal.gd'), 'utf8');
      /* ⛑⛑ AND THE SPELLINGS CHANGED UNDER IT, 2026-09-04. */
      const doors = [...(isl + town2 + rings + park + pit + stair + gs)
        .matchAll(/(?:\burl = |"url": |\b[A-Z_]*URL :?= )"(\/[^"]+)"/g)]
        .map((m) => m[1].split('?')[0]);
      ok(doors.length >= 5, 'the town opens real site pages', doors.length + ' doors read from source');
      for (const u of [...new Set(doors)]) {
        ok(permalinks.has(u), 'the door to ' + u + ' is a real page, not a 404');
      }
      /* ⚠⚠ CANON PUTS THEM IN DIFFERENT PLACES AND THE ASK DID NOT. */
      const kmd = fs.readFileSync(path.join(ROOT, '_characters/kaede.md'), 'utf8');
      const mmd = fs.readFileSync(path.join(ROOT, '_characters/matsu.md'), 'utf8');
      /* ⛑ SHE IS INSIDE THE ACADEMY SINCE 2026-09-24 (his: "Put Kaede and Robert into the
         academy building instead of outside"). Still Checker Town, which is what her file
         says — what changed is which side of the door. ⚠ AND NOT IN town.gd ANY MORE: two
         copies of a character is two characters. */
      ok(/last_seen:\s*CHECKER TOWN/.test(kmd) && /kaede\.who = "Kaede"/.test(acad)
        && !/kaede\.who = "Kaede"/.test(town2),
        'Kaede is in Checker Town, where her own character file puts her — inside the Academy',
        'academy.gd places her, town.gd no longer does');
      ok(/last_seen:\s*SHOGI ISLAND/.test(mmd) && /matsu\.who = "Matsu"/.test(isl),
        '…and Matsu is on the island, where his does');
      ok(/matsu\.no_english = true/.test(isl),
        '…he speaks no English, and the card says so rather than leaving you to guess');
      /* ⛑⛑ THE SIXTEEN WORDS CAME OUT 2026-09-07. */
      /* his: "let's remove the 'learn sixteen words' from the japanese characters in checker town" */
      ok(!/@export var teaches_words/.test(npc) && !/"id": "word"/.test(npc)
        && !/const WORDS :=/.test(gs) && !/func learn_word\(/.test(gs),
        'nobody in the town runs a vocabulary drill any more',
        '⚠ SHAPES, NOT THE WORD "teaches_words" — the comment recording the removal says it');
      const kLines = words('Kaede').lines || [], mLines = words('Matsu').lines || [];
      /* ⚠ EVERY LINE, NOT FOUR OF THEM. */
      const kEntries = kLines.length;
      const kBoth = kLines.filter((l) => l.includes(' — ')).length;
      ok(kEntries >= 4 && kBoth === kEntries,
        'Kaede says it in Japanese and then in English, on every line she has',
        kBoth + ' of ' + kEntries);
      /* ⭐⭐ EXACTLY ONE, AND THE COUNT IS THE POINT. */
      /* his: "a TINY bit of English" */
      ok(mLines.length > 0 && mLines.filter((l) => l.includes(' — ')).length === 1 && mLines[mLines.length - 1].includes(' — '),
        '…and Matsu cracks by exactly one English word, at the top of the hearts ladder',
        mLines.length ? mLines.filter((l) => l.includes(' — ')).length + ' of his lines carry any' : 'no lines');

      /* ⭐⭐ THE FONT COVERS WHAT THE SCRIPTS SAY. */
      const cover = (() => {
        const b = fs.readFileSync(fontAt);
        const num = b.readUInt16BE(4);
        let cmap = 0;
        for (let i = 0; i < num; i++) {
          const o = 12 + i * 16;
          if (b.toString('latin1', o, o + 4) === 'cmap') cmap = b.readUInt32BE(o + 8);
        }
        if (!cmap) return null;
        const set = new Set();
        const n = b.readUInt16BE(cmap + 2);
        for (let i = 0; i < n; i++) {
          const off = cmap + b.readUInt32BE(cmap + 4 + i * 8 + 4);
          if (b.readUInt16BE(off) !== 4) continue;          // format 4 covers the BMP
          const segX2 = b.readUInt16BE(off + 6), seg = segX2 / 2;
          const ends = off + 14, starts = ends + segX2 + 2, deltas = starts + segX2;
          for (let sgi = 0; sgi < seg; sgi++) {
            const e = b.readUInt16BE(ends + sgi * 2), st = b.readUInt16BE(starts + sgi * 2);
            if (st === 0xFFFF) continue;
            for (let c = st; c <= e && c !== 0x10000; c++) set.add(c);
          }
        }
        return set;
      })();
      ok(cover && cover.size > 200, 'the font\'s cmap is readable', cover ? cover.size + ' codepoints' : 'unreadable');
      if (cover) {
        /* ⚠ WHAT IS SAID, NOT WHAT IS WRITTEN (2026-11-02, tests/make_font.py reads the same way): a script's string
           literals and a line file's lines, never a comment, in the ranges the town's own font cannot draw: the shapes
           (Shogi Island's ▲), CJK punctuation, kana, kanji, and the full-width forms (its ！ and （）). */
        const spoken = (src, gd) => {
          if (!gd) return src.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n');
          let out = '', i = 0;
          while (i < src.length) {
            const ch = src[i];
            if (ch === '#') { const j = src.indexOf('\n', i); i = j < 0 ? src.length : j; continue; }
            if (ch === '"' || ch === "'") {
              if (src.substr(i, 3) === ch.repeat(3)) { const j = src.indexOf(ch.repeat(3), i + 3); out += src.slice(i + 3, j < 0 ? src.length : j); i = (j < 0 ? src.length : j) + 3; continue; }
              let j = i + 1;
              while (j < src.length && src[j] !== ch && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
              out += src.slice(i + 1, j);
              i = j + 1;
              continue;
            }
            i++;
          }
          return out;
        };
        const MUST = [[0x25A0, 0x25FF], [0x3000, 0x30FF], [0x4E00, 0x9FFF], [0xFF00, 0xFFEF]];
        const said = new Set();
        for (const f of GD_LIST) {
          if (!f.endsWith('.gd') && !LINES_ALL.includes(f)) continue;
          for (const ch of spoken(fs.readFileSync(GDF(f), 'utf8'), f.endsWith('.gd'))) {
            const o = ch.codePointAt(0);
            if (MUST.some(([a, b]) => o >= a && o <= b)) said.add(ch);
          }
        }
        const missing = [...said].filter((ch) => !cover.has(ch.codePointAt(0)));
        ok(said.size > 20, 'the town actually says something in Japanese', said.size + ' characters');
        ok(missing.length === 0,
          '…and the font can draw EVERY one of them  (⚠ a missing glyph is silent — rerun make_font.py)',
          missing.length ? 'MISSING: ' + missing.join('') : said.size + ' checked');
      }
      /* ⛑⛑ IN A BROWSER THE BUILT-IN FONT ALONE DRAWS A BOX for ✓ ♥ ↑ ▲ (2026-11-02, a web export screenshotted: natively
         Windows fills them in, so only the website and the desktop program showed it). Every label that says one draws
         with the Japanese font behind it, and glyphs.sh asks the engine about every character said. */
      {
        const jrG = fs.readFileSync(GDF('journal.gd'), 'utf8'), lfG = fs.readFileSync(GDF('lift.gd'), 'utf8'), znG = fs.readFileSync(GDF('zone.gd'), 'utf8');
        ok(/var f: Font = _font\(\)/.test(fnGd(jrG, '_paint')) && /_mixed = Speech\.mixed_font\(\)/.test(fnGd(jrG, '_font'))
           && /_cap\.add_theme_font_override\("font", mixed\)/.test(lfG) && /_stat\.add_theme_font_override\("font", mixed\)/.test(znG)
           && /t \+= sep \+ "★"/.test(fnGd(znG, '_stat_line')) && !/"♛"/.test(znG)
           && /^[^#\n]*bash "\$S\/glyphs\.sh"/m.test(fs.readFileSync(path.join(GD, 'tests', 'suite.sh'), 'utf8')),
          '⛑⛑ …and every label that says a ✓, a ♥, an ↑ or the CEO\'s ★ draws it with that font behind it (in a browser the built-in one alone drew boxes), and glyphs.sh asks the engine about every character said');
      }

      /* ══ 7 · REWARD AND DEFEAT ══ */
      ok(/func cost\(\) -> int:/.test(chal) && !/GameState\.body\.spend\(energy_cost\)/.test(chal),
        'a rematch with somebody whose square you hold is FREE — and sit-down reads the same price');
      ok(/not razzed\.has\(key\)/.test(gs) && /razzed\[key\] = 1/.test(gs),
        '…and they notice the loss ONCE, ever  ("you don\'t have to hear it twice")');
      ok(/slot == -3\b/.test(zone) && /_razz_of\(who\)/.test(zone),
        '…in their own words, asked of the person rather than stored in the room');
      ok(/for k in \(d\.get\("razzed", \{\}\) as Dictionary\)/.test(gs),
        '…and it is a UNION across devices, or the phone says it again');

      {

      /* ══ 8 · TWO MOUTHS AT ONCE ══ */
      /* his: "find a way to have the user's character dialogue in white, above the character, without overlapping dialogue. the goodbye quote can end the conversation, but the user can move as well with the response of the character remaining visible for the proper amount of time." */
      const sp = fs.readFileSync(GDF('speech.gd'), 'utf8');
      const tui = fs.readFileSync(GDF('town_ui.gd'), 'utf8');
      const inter = fs.readFileSync(GDF('interactable.gd'), 'utf8');
      ok(/var _bubbles: Array/.test(sp) && /func _find\(who: Node2D\) -> Bubble:/.test(sp),
        'Speech holds MORE THAN ONE bubble — you and them, on screen together');
      ok(/func _unstack\(/.test(sp) && /up\.position\.y = maxf\(_top\(k\), want\)/.test(sp),
        '…and an overlapping pair is resolved by pushing the HIGHER one UP',
        'down is where the head that said it is');
      ok(/func _height\(/.test(sp) && /get_multiline_string_size/.test(sp),
        '…off the MEASURED text, not a fixed rect — a one-liner must not reserve three lines');
      ok(/const YOU := Color\("ffffff"\)/.test(tui) && /_you_say\(said\)/.test(tui),
        'YOUR line is white and it goes up when you pick the row');
      ok(/func _pick\(id: String, said: String = ""\)/.test(tui)
        && /b\.set_meta\("said", said\)/.test(tui),
        '…carried on the row, so a menu label and a spoken line can differ');
      ok(/_pick\(str\(b\.get_meta\("id", ""\)\), str\(b\.get_meta\("said", ""\)\)\)/.test(tui),
        '…and the NUMBER KEYS say it too, not only the mouse');
      ok(/func close_saying\(/.test(tui) && !/func close_saying[\s\S]{0,400}_drop_bubble\(\)/.test(tui),
        'the goodbye closes the menu WITHOUT clearing the bubbles',
        '⚠ _drop_bubble() in here would wipe the answer he asked to keep');
      ok(/func end_talk_saying\(/.test(inter) && /u\.chose\.disconnect\(_on_chose\)/.test(inter),
        '…through the same exit, so the listener is still disconnected');
      ok(/end_talk_saying\(_bye\(\), /.test(npc) && /func _bye\(\) -> String:/.test(npc),
        '…and "I\'ll let you get on." is answered rather than swallowed');
      ok(/func box_top\(\) -> float:/.test(tui) && /func _box_top\(\) -> float:/.test(sp),
        'a bubble asks the BOX where its top edge is, so it can never land inside an open menu');
      ok(/if u != null and u\.has_method\("box_top"\)/.test(sp),
        '…duck-typed, because naming TownUI from Speech is a cyclic class reference',
        'a parse error a web export does NOT report');
      ok(/if sp == null or not sp\.speaking\(self\):/.test(npc),
        'the nameplate still yields — per speaker, not for anybody talking anywhere');
      ok(/sp\.anyone\(\)/.test(card),
        '…and the relationship card still stands down for a conversation');
      ok(/func speech_color\(\) -> Color:[\s\S]{0,120}ffffff/.test(player),
        'the player has a mouth of their own, and it is NOT the Forge aura',
        'a signed-in player can pick a color you cannot read');

      /* ══ 9 · A ROOM WITH EDGES, WALLS AND A WAY OUT ══ */
      /* his: "limit the space on the inside of the assembly so you can't endlessly walk" */
      const hall = fs.readFileSync(GDF('hall.gd'), 'utf8');
      const xit = fs.readFileSync(GDF('exit_door.gd'), 'utf8');
      ok(/world_bounds = ROOM\.grow\(-WALL_T\)/.test(hall),
        'the Assembly has an edge — you could walk off it into flat violet for eight seconds');
      ok(/static func draw_walls\(/.test(zone),
        'there is ONE wall, and both interiors draw it');
      ok(/TownZone\.draw_walls\(self, ROOM/.test(hall)
        && /TownZone\.draw_walls\(self, Rect2\(-W/.test(acad)
        && /TownZone\.draw_walls\(self, ROOM/.test(pit),
        '…the Assembly, the Academy and the pit head');
      ok(/^class_name TownExit$/m.test(xit) && /func _arch\(/.test(xit),
        'the way out is a DOORWAY, not a cottage with a pitched roof');
      ok(/var out := TownExit\.new\(\)/.test(hall) && /var out := TownExit\.new\(\)/.test(acad),
        '…in both interiors  (⛑ asked once, fixed everywhere)');
      ok(/func _init\(\) -> void:[\s\S]{0,120}radius = 78\.0/.test(xit),
        '…and its radius is set in _init, not _ready_extra',
        '⚠ Interactable builds its shape BEFORE _ready_extra runs');
      ok(!/of 16 \u2014 and %d of the %d/.test(hall) && !/_won_claimable/.test(hall),
        'the "1 of 16… to win today" line is off the bottom of the Assembly');
      ok(/func _riddle\(slot: int\) -> String:/.test(hall),
        '…and the lectern speaks in riddles now');
      const lect = hall.slice(hall.indexOf('class Lectern'));
      ok(!/holder_at/.test(lect),
        '…that name NOBODY  (⚠ it read out a to-do list of the cast until today)',
        'the blank nameplates are the point');
      ok(/GameState\.board\.square_name\(slot\)/.test(lect) && /GameState\.board\.key_at\(slot\)/.test(lect),
        '…but are still read off the board, so a riddle still points somewhere');

      /* ══ 10 · THE LIGHT OUTSIDE LINES UP WITH THE PIECE INSIDE ══ */
      /* his: "let's line up the light on the outside to the piece you unlocked." */
      ok(/static func board_cell\(slot: int\) -> Vector2i:/.test(gs),
        'ONE function turns a slot into a cell on the board');
      /* ⚠ THE HALL REACHES IT ONE HOP FURTHER AWAY SINCE 09-05. */
      ok(/var c := board_cell\(slot\)/.test(gs) && /GameState\.board\.board_cell\(slot\)/.test(door)
        && /GameState\.board\.home_cell\(slot\)/.test(hall),
        '…and the Assembly AND the building\'s face both read it');
      ok(!/func _col\(/.test(hall) && !/window_cols/.test(door),
        '…neither keeps a private copy  (⚠ the private copy is what got them mirrored)');
      ok(/@export var camera_bounds: Rect2/.test(zone) && /player\.view = camera_bounds/.test(zone),
        'what you can SEE and what you can STAND ON are two rects now');
      ok(/var lim: Rect2 = view if view\.size\.x > 0\.0/.test(player),
        '…and the camera takes its limits from the first one');
      ok(/@export var camera_offset: Vector2/.test(zone) && /cam\.position = cam_offset/.test(player),
        '…and a room whose subject is on the back wall can aim the camera up at it');

      /* ══ 11 · THREE PUZZLES, ONE PATH ══ */
      const dev = fs.readFileSync(GDF('dev_referee.gd'), 'utf8');
      ok(/func puzzle_report\(clean: bool/.test(gs),
        'ONE path settles a puzzle, won or lost');
      ok(/if puzzle_running\(\):\s*\n\s*puzzle_report\(clean, Time\.get_unix_time_from_system\(\)\)/.test(fnGd(gs, 'puzzle_settled'))
         && (gs.match(/\bpuzzle_report\(/g) || []).length === 2,
        '…and its one caller is the table\'s settle, in every build  (⚠ a second copy of the rule is a second rule)');
      ok(!/KEY_Y|KEY_N\b|puzzle_report/.test(dev),
        '…and the editor\'s referee has no puzzle keys: the puzzles are played, so they settle themselves');
      ok(/for i in GameState\.challenge\.PUZZLE_RUN:/.test(town2) && /puzzle_streak\(\)/.test(town2),
        'the Champ WEARS the run — three pips, filled as you go');
      ok(/GameState\.challenge\.puzzle_run\.connect\([\s\S]{0,90}queue_redraw\(\)\)/.test(town2),
        '…and redraws on it, or the count updates when you happen to walk past');

      /* ══ 12 · THE PLACE NAME IS AN ARRIVAL ══ */
      /* his: "the text saying Sand Mines gets in the way of the dialogue — that text shouldn't be permanently visible." */
      /* ⚠ THE `:=` IS THE ANCHOR. */
      ok(/const NAME_SECONDS :=/.test(town2) && /_place_left -= delta/.test(town2),
        'the place name arrives and goes');
      ok(/if sp != null and sp\.anyone\(\):[\s\S]{0,60}_place_left = 0\.0/.test(town2),
        '…and goes INSTANTLY when anybody speaks',
        '⚠ the timer alone is not a guarantee — you can talk within two seconds of arriving');
      ok(/if f == null or _place < 0 or _place_left <= 0\.0:/.test(town2),
        '…and draws nothing at all the rest of the time');
      const townProc = (() => { const m = /^func _process\(/m.exec(town2);
        return m ? fnGd(town2.slice(m.index), '_process') : ''; })();
      ok(/_namer\.queue_redraw\(\)/.test(townProc) && !/^\tqueue_redraw\(\)/m.test(townProc)
        && /move_child\(_namer, 0\)/.test(town2) && !/^\t_draw_place_names\(/m.test(fnGd(town2, '_draw')),
        '…and the fade repaints the NAME, never the town  (first child, so it still sits under everything)',
        '⛑ a town redraw is the whole window, every frame for 2.6 s (2026-10-01)');

      /* ══ 13 · THE ARCADE CAME OFF THE MAP (2026-10-03, his: "Let's put Campaign in one of them -
         take the arcade completely away. Make the sky run be the portal game for the near-the-Sea
         chessboard"). Two of its games went behind rings; arcade.gd is PARKED. Driven by a probe. ══ */
      const bareGd = (src) => src.replace(/\r\n/g, '\n').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      ok(!/arcade\.tscn/.test(town2) && !/ArcadeFront|ARCADE_AT|_furnish_arcade/.test(bareGd(town2)),
        'nothing on the map opens the Arcade, and its front and its lot went with it');
      ok(fs.existsSync(GDF('arcade.tscn')) && /PARKED, NOT DELETED/.test(arc),
        '…and the room is PARKED, not deleted — and its own first line says so');
      ok(!/Arcade\.CABS/.test(bareGd(fs.readFileSync(GDF('paper.gd'), 'utf8')) + bareGd(town2)),
        '…and nothing on the map still reads its machine list');
      const REG = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-games-data.js'), 'utf8');
      const live = new Set([...REG.matchAll(/^\s*\{ slug:'([a-z-]+)'(?![^\n]*cat:'terminated')/gm)]
        .map((m) => m[1]));
      const ringGames = [...rings.matchAll(/^\t"([a-z-]+)": \{ "name": /gm)].map((m) => m[1]);
      ok(ringGames.length >= 2 && ringGames.every((g) => live.has(g)),
        '⭐ every game behind a ring is a game the site still has', ringGames.join(' '));
      ok(/func slot_for_game\(game: String\) -> int:/.test(gs)
        && /func unlock_need\(slot: int\) -> int:/.test(gs),
        'a room can ask the ROSTER which square a score buys, and for how much');
      /* ⭐ 2026-09-30, his: "Make a very basic portal in each chess board - there's one in my home,
         there's one in sand mines. It just goes to a basic chessboard ... Character just spins a
         couple times and goes into the portal". Driven end to end by a probe: both trips out and
         back, two turns each, his feet on the ring with an arrow key held down. */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const has = (f) => fs.existsSync(GDF(f));
        const por = has('portal.gd') ? rdc('portal.gd') : '';
        const cb = has('chessboard.gd') ? rdc('chessboard.gd') : '';
        const tw = rdc('town.gd'), hm = rdc('home.gd'), pl = rdc('player.gd');
        const hbx = hm.slice(hm.indexOf('class HomeBoard extends Interactable:'));
        ok(/class_name TownPortal\s*\nextends TownDoor/.test(por) && !/const BOARD :=/.test(por),
          '⭐ a portal is a door underneath, and no ring opens the dream\'s board any more');
        ok(/walk_in = false/.test(fnGd(por, '_init')),
          '…pressed, never walked into  (⚠ a ring lies in a board you walk across)');
        /* ⭐ EACH RING ITS OWN GAME (2026-10-03, his: "for the chessboards themselves, each three should
           have a different mini-game theme"). Driven by a probe: 24 checks on the two site rings. */
        const mxh = rdc('maxwell_home.gd');
        const ctCases = fs.existsSync(path.join(GD, 'tests/cases.sh')) ? fs.readFileSync(path.join(GD, 'tests/cases.sh'), 'utf8').replace(/\r\n/g, '\n') : '';
        ok(/var ring := TownPortal\.new\(\)\s*\n\tring\.game = "marchland"\s*\n\tring\.position = BOARD_AT\s*\n\tadd_child\(ring\)/.test(fnGd(mxh, '_furnish_room'))
           && /Rect2\(BOARD_AT \+ Vector2\(float\(f\) - 4\.0, float\(r\) - 4\.0\) \* BOARD_CELL/.test(fnGd(mxh, '_decor'))
           && !/"marchland"/.test(tw) && /_draw_board\(CAMP_BOARD,/.test(tw)
           && /scene:res:\/\/rooms\/maxwell\.tscn;wait:40;useat:-250,90;wait:30;campis:screen:home;[^"]*sceneis:res:\/\/rooms\/maxwell\.tscn;[^"]*useis:1770,370:Sand Mine Depths;/.test(ctCases),
          '…the CAMPAIGN\'s ring is on Maxwell\'s floor, inside his black checker, off the number its board is drawn at  (his 11-03: "Put the campaign risk game as the checker portal game inside the friends black checker house")  (probed: with no Assembly at all his ring sits you at his table, his 11-11, and getting up puts you back on his floor)');
        ok(/var mine := TownPortal\.new\(\)\s*\n\tmine\.game = "sand-mine-depths"\s*\n\tmine\.position = CAMP_BOARD\s*\n\tadd_child\(mine\)/.test(tw)
           && /"sand-mine-depths": \{ "name": "Sand Mine Depths", "url": "\/games\/sand-mine-depths\/"[ ,]/.test(por),
          '…the camp\'s ring opens SAND MINE DEPTHS  (his 11-03: "go ahead and use the camp board too for whatever"): the camp is the sand mine\'s, and the Martyr\'s square is won in it  (probed: the ring there says so)');
        ok(/_draw_board\(SEA_BOARD,/.test(tw) && /portal\.game = "sky-run"\s*\n\s*portal\.position = SEA_BOARD/.test(tw),
          '…the dock\'s ring opens SKY RUN  (his: "Make the sky run be the portal game for the near-the-Sea chessboard")');
        ok(/if not GameState\.story\.found\("princess"\):[\s\S]*?\n\t\treturn\n\tvar ring := TownPortal\.new\(\)\s*\n\tring\.game = "dungeon"\s*\n\tring\.position = DUNGEON_BOARD\s*\n\tadd_child\(ring\)/.test(fnGd(tw, '_furnish_crater'))
           && /if GameState\.story\.found\("princess"\) and pr\.has_point\(DUNGEON_BOARD\):\s*\n\t\t_draw_board\(DUNGEON_BOARD, DUNGEON_CELL,/.test(tw)
           && !/TownPortal|"portal"|ring_later/.test(hbx) && !/ring_later\("dungeon"\)|scene\.get\("ring"/.test(rdc('board_view.gd'))
           && /useis:640,-1470:Princess Dungeon;[^"]*useat:230,-110;wait:10;has:Set the pieces up and show her;hasnt:Step into the portal"/.test(ctCases),
          '…and PRINCESS DUNGEON\'s ring is in a board of its own by the crater where you find her, once you have  (his 11-03: "move whatever mini-game is there now elsewhere - make another board if you have to"); her board at home has no portal, up close or across the room  (probed both)');
        const sdT = rdc('stray_dog.gd');
        /* ⚠ A ROW IS PLACEHELD OR HIS, NEVER HALF (his 12-27 named the first, Luft): a name, a breed, an opening pair (a White
           system, then a Black one) and his words, or none of them. Luft's spot is off his house, HOME_AT. */
        const strayBlock = ((/\nconst STRAYS := \[\n([\s\S]*?)\n\]/.exec(tw) || [])[1]) || '';
        const homeAt = (/const HOME_AT := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(tw) || [0, NaN, NaN]).slice(1).map(Number);
        const sysT = rdc('table_systems.gd');
        const sysSide = (k) => ((new RegExp('\\n\\t"' + k + '": \\{ "side": "([wb])"').exec(sysT)) || [])[1];
        const strayRows = [...strayBlock.matchAll(/\{ "at": (HOME_AT \+ )?Vector2\((-?[\d.]+), (-?[\d.]+)\), "coat": \[[^\]]*\], "breed": "([^"]*)",\s*"opening": (""|\["[a-z_]+", "[a-z_]+"\])(?:, "name": "([^"]+)", "traits": "([^"]+)")? \},/g)]
          .map((m) => {
            const pair = m[5] === '""' ? [] : JSON.parse(m[5]);
            return { x: +m[2] + (m[1] ? homeAt[0] : 0), y: +m[3] + (m[1] ? homeAt[1] : 0),
              ok: (m[4] === '' && !pair.length && !m[6]) || (m[4] !== '' && !!m[6] && sysSide(pair[0]) === 'w' && sysSide(pair[1]) === 'b') };
          });
        const dbStrays = ((/const STRAYS := \[([^\]]*)\]/.exec(rdc('dog_book.gd')) || [])[1] || '').match(/stray_[a-z]+/g) || [];
        ok(strayRows.length === 6 && (strayBlock.match(/\{ "at": /g) || []).length === 6 && strayRows.every((r) => r.ok)
           && /^extends Interactable\n/.test(sdT) && !/StaticBody2D|CharacterBody2D|RigidBody2D/.test(sdT)
           && /TownDog\.paint_sitting\(self, "", Vector2\.ZERO, 1\.0, false, 0\.0, coat\)/.test(sdT)
           && /for i in STRAYS\.size\(\):[\s\S]*?\n\t\tvar d := StrayDog\.new\(\)\s*\n\t\td\.id = DogBook\.STRAYS\[i\]\s*\n\t\td\.coat = STRAYS\[i\]\["coat"\]\s*\n\t\td\.position = STRAYS\[i\]\["at"\]/.test(fnGd(tw, '_furnish_strays'))
           && dbStrays.length === 6 && strayRows.every((r, i) => new RegExp('town:' + (dbStrays[i] || '?').slice(6) + ';nstrays:1;at:' + Math.round(r.x) + ',' + Math.round(r.y + 70) + ';').test(ctCases))
           && /var c: Array = coat if not coat\.is_empty\(\) else _coat\(who\)/.test(fnGd(rdc('dog.gd'), 'paint_sitting'))
           && ['square', 'west', 'east', 'south', 'woods', 'north'].every((r) => new RegExp('town:' + r + ';nstrays:1;').test(ctCases))
           && /town:crater;nstrays:0;/.test(ctCases)
           && /^[^#\n]*\bstrays\b/m.test(fs.existsSync(path.join(GD, 'tests/suite.sh')) ? fs.readFileSync(path.join(GD, 'tests/suite.sh'), 'utf8') : ''),
          '⭐ …and SIX DOGS HE IS DRAWING sit placeheld, one in each outdoor window  (his 11-03: "We\'re collecting dogs … Leave dogs around as placeholders"): not the cast yet, with no name, opening or breed until he gives them (his 12-27 gave the first: Luft, a dachshund, the 150 Attack and the King\'s Indian), and not solid; since his 11-05 (dog idea #5) each waits for a deed and then comes home with you, and the Kennel\'s six are these six, window for window  (probed: one in each window)');
        ok(/url = str\(GAMES\[game\]\["url"\]\) \+ "\?town=1"/.test(fnGd(por, '_ready_extra'))
          && /if game != "":\s*\n\s*super\.interact\(you\)\s*\n\s*if return_at\.is_finite\(\):\s*\n\s*you\.global_position = return_at\s*\n\s*you\.rise\(\)/.test(fnGd(por, '_enter'))
          && fnGd(por, '_enter').indexOf('await you.swallowed') < fnGd(por, '_enter').indexOf('super.interact(you)'),
          '⭐ a site game opens in a tab at the BOTTOM of the spin, carrying ?town=1, and he climbs back out of the ring',
          '⚠ there is no scene to change: without rise() he is left shrunk to nothing on the board');
        ok(/_climb\(delta\)/.test(fnGd(pl, '_process')) && /if _rising >= SINK_SECS:\s*\n\s*_rising = -1\.0\s*\n\s*_warp = -1\.0/.test(fnGd(pl, '_climb'))
          && !/_warp = -1/.test(fnGd(pl, 'rise')),
          '…and no key moves him until he is whole  (_warp clears at the top of the climb, never the bottom)');
        ok(/back\.scene_path = GameState\.portal_from if GameState\.portal_from != "" else "res:\/\/rooms\/home\.tscn"/.test(cb)
          && /var into_world := GameState\.worlds\.is_world\(scene_path\)/.test(por)
          && /if into_world and here != null:\s*\n\s*GameState\.portal_from/.test(por),
          '…and the board\'s own portal goes back where you came in, home if nothing says');
        ok(/TownFade\.landing\(self\)/.test(fnGd(cb, '_after_ready')) && /TownFade\.landing\(self\)/.test(fnGd(hm, '_after_ready')),
          '…and both rooms it lands in fade up out of the black it left in');
        ok(/const SPIN_TURNS := 2\.0/.test(pl) && /if _warp >= 0\.0 or aloft\(\):\s*\n\s*velocity = Vector2\.ZERO\s*\n\s*return/.test(fnGd(pl, '_physics_process')),
          '…he spins twice going in, and no key moves him while he does');
      }
      /* ══ CHESS ZOMBIES (2026-10-01, his: "pieces come in from the opposite side of the board and
         attack slowly in their patterns, and my gun upgrades over time"). Driven by a probe: 32
         checks, 7 mutations. Soaked: standing still dies in 56-104s, a reacting player 166-495s. */
      {
        const cb = fs.readFileSync(GDF('chessboard.gd'), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        ok(/var sq := Vector2i\(f, 0\)/.test(fnGd(cb, '_spawn')) && /z\.at = open\[/.test(fnGd(cb, '_spawn')),
          '⭐ chess zombies rise on the FAR rank  (his: "from the opposite side of the board")');
        const pawn = (/"p":\n([\s\S]*?)\n\t\t"n", "k":/.exec(fnGd(cb, 'moves')) || ['', ''])[1];
        ok(/var take := from \+ Vector2i\(dx, 1\)\s*\n\s*if \(take == you or men\.has\(take\)\) and not taken\.has\(take\):\s*\n\s*out\.append\(\[take\]\)/.test(pawn)
          && /not taken\.has\(ahead\) and not men\.has\(ahead\) and ahead != you/.test(pawn) && !/Vector2i\([^)]*, -1\)/.test(pawn),
          '⭐ a pawn takes on the diagonal (him or one of his), never straight ahead, and never walks back');
        ok(/z\.code != "n" or u > 0\.8/.test(fnGd(cb, '_step')) && /center\(z\.dest\(\)\) if z\.code == "n" else _pos\(z\)/.test(fnGd(cb, '_step')),
          '…a knight jumps: only its landing square hits, and only as it lands');
        ok(/if _over or player\.warping\(\) or TownZone\.covered\(get_tree\(\)\) or _ui\.is_talking\(\):\s*\n\s*return/.test(fnGd(cb, '_process')),
          '⛑ the journal, a menu and the portal spin all stop the pieces  (or you die reading)');
        const guns = [];
        const gre = /"every": ([\d.]+), "dmg": ([\d.]+), "shots": (\d+), "fan": [\d.]+,\s+"pierce": (\d+)/g;
        for (let m; (m = gre.exec((/const GUN := \[[\s\S]*?\n\]/.exec(cb) || [''])[0]));) guns.push({ dps: +m[3] * +m[2] / +m[1], pierce: +m[4] });
        ok(guns.length >= 5 && guns.every((g, i) => i === 0 || (g.dps >= guns[i - 1].dps && g.pierce >= guns[i - 1].pierce))
          && /int\(_t \/ UPGRADE_SECS\)/.test(fnGd(cb, '_process')),
          '⭐ the gun upgrades on the clock, and no level is a downgrade  (damage per second and pierce only climb)',
          guns.map((g) => g.dps.toFixed(1)).join(' '));
        ok(!/func (legal|is_attacked|in_check|gen_moves)/.test(cb) && !/castl|en.?passant|checkmate|stalemate/i.test(cb),
          '⛑ enemy movement, not a referee: no check, no castling, no result  (real chess stays on the site)');
      }
      /* ══ THE DREAM AND THE NIGHTMARE (2026-10-01, his: "Murphy's down there trashing me about wanting
         to go to chess city - there's a dream option and a nightmare option ... the user can choose
         either one. Think Happy Gilmore and his happy place for the dream option"). Driven by probes
         at four window shapes: 80 checks, 15 mutations. Standing still, sixteen come home in 60-76s. */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const has = (f) => fs.existsSync(GDF(f));
        const cb = rdc('chessboard.gd'), por = rdc('portal.gd'), g = rdc('game_state.gd'), hm = rdc('home.gd');
        const dr = has('dream.gd') ? rdc('dream.gd') : '';
        const hbx = hm.slice(hm.indexOf('class HomeBoard extends Interactable:'));
        const first = (/\{ "id": "first",[\s\S]*?\}/.exec(g) || [''])[0];
        ok(/"scene": "res:\/\/games\/chessboard\.tscn"/.test(first) && /"dream": "res:\/\/games\/dream\.tscn"/.test(first)
          && has('dream.tscn') && /path="res:\/\/games\/dream\.gd"/.test(fs.readFileSync(GDF('dream.tscn'), 'utf8'))
          && /class_name DreamBoard\s*\nextends PortalBoard/.test(dr),
          '⭐ the first board has two sides: the nightmare, and a dream built on the same board');
        ok(/str\(row\.get\("dream", ""\)\) == path/.test(fnGd(g, 'is_world')),
          '…and the dream counts as a board world, so its ring knows the way back');
        /* ⭐ THE BED ASKS NOW (2026-10-03, his: "Let's make the dream/nightmare thing only for when you
           go to bed, eventually making it so there's only a percentage [that a] dream or nightmare shows
           up at all"). Driven by a probe: 28 checks, the dial run at 1.0 and 0.3, 17 mutations. */
        const bd = rdc('bed.gd'), tw = rdc('town.gd');
        ok(/open_talk\("The bed", ASK, ways\)/.test(fnGd(bd, 'interact')) && /const ASK := "Which way down\?"/.test(bd)
          && ['dream', 'nightmare', 'stay'].every((id) => fnGd(bd, 'interact').includes('"id": "' + id + '"'))
          && /GameState\.worlds\.pack_dream\("first"\) if id == "dream" else GameState\.worlds\.pack_scene\("first"\)/.test(fnGd(bd, '_on_chose')),
          '⭐ the bed asks which way down: the dream, the nightmare, or not now  (his: "the user can choose either one"; the trial\'s bed has no nightmare, his 12-16: cases.sh trial and bed)');
        /* ⛑ 2026-10-03, his: "we shouldn't count days in the game and instead just use the real time the
           user is in". His "Day %d." had no day left to say; you wake to the time. */
        /* ⛑ 2026-10-15, his: "Take out Go to Bed, Dick quote." */
        ok(/prompt_text = "Sleep"/.test(bd) && !/dick/i.test(bd) && /say\("%s\." % TownClock\.time_text\(\)\)/.test(fnGd(bd, '_morning')),
          '…the bed\'s old line is out, and you wake to the real time');
        ok(!/sleep\(\)|GameState\.day\b/.test(bd) && !/func sleep\(/.test(g)
          && /if id != "dream" and id != "nightmare":\s*\n\s*return/.test(fnGd(bd, '_on_chose')),
          '⚠ going to bed turns no day over, and "Not now." leaves it  (a phone has no Escape)');
        const dial = +((/const DREAM_CHANCE := ([\d.]+)/.exec(bd) || [])[1]);
        ok(dial > 0 && dial <= 1 && /if not TownBed\.dreams\(TownBed\.tonight\(\)\):\s*\n\s*say\(/.test(fnGd(bd, 'interact'))
          && /absi\(hash\("dream:%d" % night\)\) % 100 < int\(round\(DREAM_CHANCE \* 100\.0\)\)/.test(fnGd(bd, 'dreams'))
          && !/rand/.test(fnGd(bd, 'dreams')),
          '⭐ HIS DIAL: the share of nights that offer one at all, salted on the night  (a randf roll is re-rolled by reloading)',
          'DREAM_CHANCE ' + dial);
        ok(/Time\.get_datetime_dict_from_system\(false\)/.test(fnGd(bd, 'tonight')) && /n - 1 if int\(d\["hour"\]\) < 12 else n/.test(fnGd(bd, 'tonight'))
          && !/TownClock/.test(fnGd(bd, 'tonight')),
          '…the night is the DEVICE\'s, by the date of its evening  (a moved time zone must not re-roll it)');
        ok(/GameState\.portal_from = here\.scene_file_path/.test(fnGd(bd, '_on_chose'))
          && /GameState\.reentry\[here\.scene_file_path\] = global_position \+ WAKE_AT/.test(fnGd(bd, '_on_chose'))
          && /_waking = true/.test(fnGd(bd, '_on_chose')) && /if _waking:\s*\n\s*_waking = false/.test(fnGd(bd, '_ready_extra')),
          '…and "Wake up" lands you beside the bed, where it says the time  (once)');
        ok(!/pack_dream|chessboard\.tscn|dream\.tscn/.test(tw + hm + por) && !/"dream"|"nightmare"/.test(hbx),
          '⛑ no ring and no table opens the dream or the nightmare any more — only the bed');
        ok(dr !== '' && !/take_hit|_bite\(|_fire\(|Heckler|_heckle\(/.test(dr)
          && /func _caught\(z: PortalBoard\.Zombie\) -> void:\s*\n\s*_join\(z\)/.test(dr)
          && !/super\(/.test(fnGd(dr, '_after_ready')) && !/super\(/.test(fnGd(dr, '_process')),
          '⛑ nothing in the dream can hurt you: no gun, no bite, no Murphy — a piece that reaches you joins you');
        const set = (/const SET := "([a-z]+)"/.exec(dr) || [])[1] || '';
        const cnt = (c) => set.split(c).length - 1;
        ok(set.length === 16 && +((/const FULL := (\d+)/.exec(dr) || [])[1]) === 16 && cnt('p') === 8 && cnt('n') === 2
          && cnt('b') === 2 && cnt('r') === 2 && cnt('q') === 1 && cnt('k') === 1,
          '⭐ the dream deals one side of a chessboard, and sixteen is full', set);
        const reach = +((/const REACH := ([\d.]+)/.exec(dr) || [])[1]);
        ok(reach > 1 && reach < 1.41 && /distance_to\(player\.global_position\) < CELL \* REACH/.test(fnGd(dr, '_meet')),
          '⛑ a piece on the next square falls in  (a pawn straight ahead and an off-color bishop can never LAND on you: the deal stalled at 14)',
          'REACH ' + reach + ' squares: the four beside you, not the diagonals');
        const granted = (/const GRANTED := "([^"]+)"/.exec(dr) || [])[1] || '';
        ok(granted !== '' && fs.readFileSync(path.join(ROOT, '_locations/chess-city.md'), 'utf8').includes(granted),
          '⭐ the gate\'s line is HIS, verbatim off the Chess City page', granted);
        ok(dr !== '' && !/\.who = |open_talk\(|\.say\(|show_over\(/.test(dr),
          '⚠ nobody speaks in the dream and no person is in it  (what is in his happy place is his)');
        const over = (words('Murphy').nightmare_over || [])[0] || '';
        ok(over !== '' && fs.readFileSync(path.join(ROOT, '_characters/murphy.md'), 'utf8').includes(over)
          && /_heckle\("over", true\)/.test(fnGd(cb, '_on_hit')),
          '⭐ the last word in the nightmare is Murphy\'s own catchphrase, and it is never held back', over);
        ok(!/show_over\(/.test(cb) && /words\.size\.x = room\.size\.x\s*\n\s*words\.text = line\s*\n\s*words\.size\.y = 0\.0/.test(cb),
          '⛑ his line is a Label of his own, measured width-first  (a Speech bubble is 380 wide and screen-clamped: it landed on the board)');
        ok(/if _lit:\s*\n\s*set_highlight\(false\)/.test(fnGd(rdc('interactable.gd'), '_on_body_exited')),
          '⛑ only the LIT interactable puts the prompt down when you leave it  (Princess trotting off blanked the table\'s)');
      }
      /* ══ THE NIGHTMARE OPENS AS A STANDARD GAME (2026-10-02, his: "the nightmare starts off as
         starting moves in a standard game but your pieces don't move and you just slowly get
         attacked"). Driven by a probe (20 checks) and in Chrome (10). Soaked: standing still dies in
         35-53s, a reacting player 129-457s. ══ */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const cb = rdc('chessboard.gd'), hl = rdc('hall.gd'), pm = rdc('player_model.gd'), pl = rdc('player.gd');
        const C = require('../assets/js/pjcc-chess.js');
        const name = (c, r) => 'hgfedcba'[c] + (r + 1);             /* column 0 is the h-file, row 0 their back rank */
        const book = ((/const BOOK := \[([\s\S]*?)\n\]/.exec(cb) || ['', ''])[1]).split('\n').filter((l) => /Vector2i/.test(l))
          .map((l) => [...l.matchAll(/Vector2i\((\d), (\d)\), Vector2i\((\d), (\d)\)/g)].map((m) => [name(+m[1], +m[2]), name(+m[3], +m[4])]));
        let S = C.parseFEN(C.START_FEN);
        const san = [];
        let legal = book.length === 10;
        for (const row of book) {
          const m = C.findMove(S, C.sqFromName(row[0][0]), C.sqFromName(row[0][1]));
          if (!m) { legal = false; san.push('ILLEGAL ' + row[0].join('-')); break; }
          san.push(C.toSAN(S, m));
          S = C.makeMove(S, m);
          if (row.length === 2 && !(S.b[C.sqFromName(row[1][1])] === 'R' && S.b[C.sqFromName(row[1][0])] === '')) legal = false;
          S.turn = 'w';                                               /* his side never answers */
          S.ep = -1;
        }
        ok(legal, '⭐ it opens with ten real moves: every one legal for White on the site\'s referee while Black stands still',
          san.join(' '));
        const back = (/const BACK := "([a-z]{8})"/.exec(cb) || [])[1] || '';
        const theirs = ((/const THEIR_BACK := \[([^\]]*)\]/.exec(hl) || ['', ''])[1].match(/[a-z]/g) || []);
        ok(back.length === 8 && theirs.length === 8 && back.split('').every((p, c) => p === theirs[7 - c])
          && /const KING_AT := Vector2i\(3, 7\)/.test(cb) && back[3] === 'k',
          '…on a board laid out the Assembly\'s way round  (column 0 is the h-file), and he stands on his own king\'s square', back);
        const outside = cb.replace(fnGd(cb, '_set_up'), '');
        ok(!/_men\[[^\]]+\] = /.test(outside) && /_men\.erase\(sq\)/.test(fnGd(cb, '_take')),
          '⭐ his pieces never move: they are set up, and after that only ever taken');
        ok(/if _book >= 0:\s*\n\s*_open\(delta\)\s*\n\s*else:[\s\S]*?_t \+= delta/.test(fnGd(cb, '_process')),
          '…while they play, the run\'s clock waits  (every dial was soaked on that clock)');
        ok(/z\.phase != RISE and not z\.asleep/.test(fnGd(cb, '_fire')) && /z\.asleep or hit\.has\(z\)/.test(fnGd(cb, '_fly'))
          && /if not z\.asleep and \(z\.phase == REST/.test(fnGd(cb, '_bite')) && /if not z\.asleep and z\.t >= z\.wait:/.test(fnGd(cb, '_step')),
          '…a piece still asleep is not in play: not shot, no bite, no move of its own');
        ok(/var z := _sleeper\(code\)\s*\n\s*if z != null:/.test(fnGd(cb, '_spawn')),
          '⭐ the arrivals wake what is standing there before anything rises  (so the soaked pace did not move)');
        ok(/_clip_hit = _match_clip\(\[/.test(pm) && /_clip_down = _match_clip\(\[/.test(pm)
          && /_model\.fall\(\)/.test(fnGd(pl, 'take_hit')) && /_model\.flinch\(\)/.test(fnGd(pl, 'take_hit'))
          && /_model\.stand\(\)/.test(fnGd(pl, 'heal_full')),
          '⭐ his clips have slots waiting: a hit, and going down on the last heart  (an action named for one plays, no code)');
      }
      /* ══ THE REAL DAY AND A MOVABLE CLOCK (2026-10-03, his: "we shouldn't count days in the game and
         instead just use the real time the user is in ... We can add a change time zone function as well,
         since some things will only be open during the day"). Driven by a probe: 17 checks. ══ */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const g = rdc('game_state.gd'), clk = rdc('clock.gd'), zn = rdc('zone.gd'), jr = rdc('journal.gd'), pap = rdc('paper.gd');
        const readers = ['bed.gd', 'dog.gd', 'npc.gd', 'zone.gd', 'journal.gd', 'paper.gd', 'town.gd', 'home.gd', 'door.gd']
          .map(rdc).join('\n');
        ok(!/^var day\b/m.test(g) && !/\bday \+= 1/.test(g) && !/func sleep\(/.test(g) && !/GameState\.day\b/.test(readers),
          '⭐ there is no day counter: nothing adds to one and nothing reads one');
        ok(/var d := today\(\)\s*\n\s*if body\.energy_on >= d:\s*\n\s*return/.test(fnGd(g, '_new_day'))
          && /body\.energy = body\.energy_cap/.test(fnGd(g, '_new_day'))
          && /_new_day\(\)/.test(fnGd(g, 'morning')) && /_new_day\(\)/.test(fnGd(g, '_tick')),
          '⭐ the bar fills when the real calendar turns — asked on every room and every 2s tick, so midnight lands while you stand still',
          '⚠ >=, not !=: a device clock set back a day must not fill it twice');
        ok(/return Time\.get_date_string_from_system\(false\)/.test(fnGd(g, 'today'))
          && /Time\.get_date_dict_from_system\(false\)/.test(fnGd(g, 'day_no'))
          && !/TownClock/.test(fnGd(g, 'today') + fnGd(g, 'day_no') + fnGd(g, '_new_day')),
          '⚠⚠ the calendar that pays is the DEVICE\'s: a moved time zone cannot buy a second morning, rent or exchange cap');
        ok(/== GameState\.day_no\(\)/.test(fnGd(g, 'beaten_today')) && /= GameState\.day_no\(\)/.test(fnGd(g, 'retire_for_today')),
          '…and the once-a-day stamp is the real day  (still a number, still MAX-merged)');
        const save = fnGd(g, 'save_state');
        const pushed = g.slice(g.indexOf('var payload := JSON.stringify({'), g.indexOf('JavaScriptBridge.eval', g.indexOf('func push_to_site')));
        ok(/"clock_shift": clock_shift/.test(save) && /"energy_on": body\.energy_on/.test(save) && !/"day":/.test(save)
          && !/clock_shift|energy_on|"day":/.test(pushed),
          '⚠ the time zone is a DEVICE preference like the mute: saved, never pushed — and no day goes anywhere');
        ok(!/local\.day\s*=/.test(fn(PROF, 'townMerge')), '…and the site merges no day either');
        ok(/static var shift_hours: int = 0/.test(clk) && /shift_hours \* 3600/.test(fnGd(clk, '_now'))
          && /_now\(\)/.test(fnGd(clk, 'weekday')) && !/GameState/.test(clk),
          '⭐ the clock reads a shift in hours, and everything that lights or opens reads the clock  (which still sees no GameState)');
        ok(/TownClock\.shift_hours = clock_shift/.test(fnGd(g, 'set_clock_shift'))
          && /TownClock\.shift_hours = clock_shift/.test(fnGd(g, 'load_state')) && /wrapi\(h, -12, 13\)/.test(fnGd(g, 'set_clock_shift')),
          '…set from the save, up to twelve hours either way');
        ok(/_move_clock\(GameState\.clock_shift - 1\)/.test(jr) && /_move_clock\(GameState\.clock_shift \+ 1\)/.test(jr)
          && /_move_clock\(0\)/.test(jr) && /\["_retime", "_tick_clock"\]/.test(fnGd(jr, '_move_clock'))
          && /var town: bool = _tab == TOWN_TAB/.test(fnGd(jr, '_layout')) && /- bar\)/.test(fnGd(jr, '_layout')),
          '⭐ the journal\'s town tab moves the time zone an hour at a time, the sky turns at once, and the rows shrink to fit over the buttons');
        ok(/"a": "Time zone", "b": TownClock\.shift_text\(\)/.test(jr) && !/"a": "Day"/.test(jr),
          '…and says which time zone you are in, where the day count used to be');
        ok(!/Day %d|GameState\.day/.test(fnGd(zn, '_paint_hud') + fnGd(zn, '_greet')) && !/Day %d/.test(pap),
          '…and the HUD, the greeting and the paper count no days');
      }
      /* ══ PAWN CROSSING (2026-10-03, his pick of ten: "Princess Dungeon and Pawn Crossing sounds awesome.
         Let's do both."). Frogger on a chessboard. 2026-10-04, his "yes great do one, two, and three":
         SET THE BOARD, REAL MOVES, YOUR HAND. 2026-10-05, his "do numbers 4, 5, 6, 7, and 8": SCORE BY THE
         PIECE, NIGHT CROSSING, TACTIC CROSSINGS, BLACK PAWNS, ESCORT. Driven by a probe: 109 rules checks,
         a dash-and-slide run at 12, 30 and 60 fps, every piece soaked alone, the whole game soaked with a
         careful, a reckless, a dropping and a still bot, at noon and at rush hour. ══ */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const has = (f) => fs.existsSync(GDF(f));
        const cr = has('crossing.gd') ? rdc('crossing.gd') : '';
        const tw = rdc('town.gd'), g = rdc('game_state.gd'), por = rdc('portal.gd');
        ok(/"id": "crossing", "name": "Pawn Crossing", "scene": "res:\/\/games\/crossing\.tscn", "free": true/.test(g)
          && has('crossing.tscn') && /path="res:\/\/games\/crossing\.gd"/.test(fs.readFileSync(GDF('crossing.tscn'), 'utf8'))
          && /class_name PawnCrossing\s*\nextends TownZone/.test(cr),
          '⭐ Pawn Crossing is a board world of its own, and free');
        ok(/portal\.pack = "crossing"\s*\n\s*portal\.scene_path = GameState\.worlds\.pack_scene\("crossing"\)\s*\n\s*portal\.position = SQUARE_BOARD/.test(tw)
          && /_draw_board\(SQUARE_BOARD,/.test(tw),
          '…behind a ring on a board in the square, on the Arcade\'s old lot, off the one number the board is drawn at');
        ok(/"Step into the portal  ·  %s" % GameState\.worlds\.pack_name\(pack\)/.test(fnGd(por, '_ready_extra')),
          '…and the ring says which game it opens');
        /* ⚠ 2026-10-10: "Castle" is now an ability's NAME, and a castle in one of their openings is two rows
           of a table. What stays out is the RULE: nothing here decides whether anybody may castle. */
        ok(!/func (is_attacked|in_check|gen_moves)/.test(cr) && !/checkmate|stalemate|castling_rights|can_castle|KQkq/i.test(cr)
          && !/func \w*castl\w*\(/i.test(cr),
          '⛑ piece geometry, not a referee: no check, no castling RULE, no result  (taking in passing is geometry, his 10-05 pick)');
        const legalP = (/"p":\n([\s\S]*?)\n\t\t"n", "k":/.exec(fnGd(cr, 'legal')) || ['', ''])[1];
        ok(/_at \+ Vector2i\(0, -1\)/.test(legalP) && /_at\.y == START_ROW and _open\(b\)/.test(legalP)
          && /if PortalBoard\.on_board\(t\) and \(foe_on\(t\) != null or \(_open\(t\) and _passer\(t\) != null\)\):/.test(legalP),
          '⭐ a pawn steps one, or two from its own rank, and takes only on the diagonal');
        ok((fnGd(cr, 'moves_of').match(/t\.y <= FOE_ROWS/g) || []).length === 2 && /const FOE_ROWS := 5/.test(cr)
          && /_rng\.randi_range\(0, FOE_ROWS\)/.test(fnGd(cr, '_free_square')),
          '⭐ no piece lands on the two ranks you start from: the start is safe, and the clock is the pressure');
        ok(/if f\.phase != MOVE and q == p:\s*\n\s*continue\s*\n\s*if _nearest\(was, feet, q, p\) < CELL \* 0\.42:/.test(fnGd(cr, '_bite'))
          && !/_grace/.test(cr) && /\(player as Crosser\)\.steady\(\)/.test(fnGd(cr, '_hurt')),
          '⛑ only a sliding piece bites, and there is no grace after a hit  (a knight crossed under it untouched, measured)');
        ok(/_feet_was = feet/.test(fnGd(cr, '_bite')) && /f\.seen = p/.test(fnGd(cr, '_bite'))
          && /clampf\(-d0\.dot\(v\) \/ vv, 0\.0, 1\.0\)/.test(fnGd(cr, '_nearest'))
          && /_feet_was = Vector2\.INF/.test(fnGd(cr, '_to_start')),
          '⛑ …and the bite is SWEPT between frames, not sampled at them',
          'the same dash-and-slide crossings: at 30 fps a sampled bite caught 2 of 12 and a swept one 6; at 12 fps, 0 and 8');
        ok(/if _hop >= 0\.0 or not live\(\) or not legal\(\)\.has\(sq\):/.test(fnGd(cr, 'go'))
          && /_seating <= 0\.0/.test(fnGd(cr, 'live')),
          '⛑ no step while a piece sits down  (a queen stepping along the far rank counted a crossing a step, measured)');
        ok(/if owed\(\):\s*\n\s*if not _ui\.is_talking\(\)/.test(fnGd(cr, '_process')),
          '⚠ the game-over menu, closed with Escape, comes back');
        const crossFn = fnGd(cr, '_cross');
        ok(/const HOME := "rnbqkbnr"/.test(cr) && /_seats\[_at\.x\] = true/.test(crossFn)
          && /_piece = HOME\[_at\.x\]/.test(crossFn) && !/PROMOTE/.test(cr),
          '⭐ SET THE BOARD: land on an open seat of r n b q k b n r, its piece sits down there, and you move like it next — no menu');
        ok(/bool\(_seats\[sq\.x\]\)/.test(fnGd(cr, 'mine')) && /_walls\.has\(sq\)/.test(fnGd(cr, 'mine'))
          && /if mine\(sq\)/.test(fnGd(cr, '_claimed')),
          '…a seat that is sat in, and a piece you dropped, are closed to you AND to them');
        ok(/if not _seats\.has\(false\):\s*\n\s*_sets \+= 1\s*\n\s*_seats\.fill\(false\)\s*\n\s*_piece = "p"/.test(fnGd(cr, '_next')),
          '…and a full rank is a set: it clears, and you are a pawn again');
        ok(/\(int\(c\) \+ BACK_ROW\) % 2 == x % 2/.test(fnGd(cr, '_start_for'))
          && /_start_col = _start_for\(_piece\)/.test(fnGd(cr, '_next')),
          '⛑ a bishop starts on the color of an open seat  (it never changes color: started wrong, it could never cross)');
        ok(/while PortalBoard\.on_board\(t\) and not mine\(t\):\s*\n\s*out\.append\(t\)\s*\n\s*if foe_on\(t\) != null or t == _stranded\(\):\s*\n\s*break/.test(fnGd(cr, 'legal'))
          && /HOP_SECS \+ DASH_SECS \* float\(maxi\(absi\(d\.x\), absi\(d\.y\)\) - 1\)/.test(fnGd(cr, 'hop_time'))
          && /var d := sq - _at/.test(fnGd(cr, 'go')) && /_hop_len = hop_time\(d\)/.test(fnGd(cr, 'go')),
          '⭐ REAL MOVES: a rook, bishop or queen takes the whole line, onto the first of theirs, and a long move takes longer');
        ok(/_take\(_prey\)/.test(fnGd(cr, '_hop_step')) && /_foes\.append\(_prey\)/.test(fnGd(cr, '_hurt')),
          '…a piece is taken on landing, so a dash bitten on the way takes nothing');
        ok(/const HAND_MAX := 3/.test(cr) && /if _hand\.size\(\) >= HAND_MAX:/.test(fnGd(cr, '_take'))
          && /_hand\.append\(f\.code\)/.test(fnGd(cr, '_take')),
          '⭐ YOUR HAND: a piece you take is kept to drop, three at most');
        ok(/sq\.y < 1 or sq\.y > FOE_ROWS/.test(fnGd(cr, 'can_drop')) && /f\.phase == MOVE and f\.path\.has\(sq\)/.test(fnGd(cr, 'can_drop')),
          '…dropped in the lanes only, and never into a slide already going');
        ok(/if f\.phase == WARN and f\.path\.has\(sq\):\s*\n\s*f\.path = f\.path\.slice\(0, f\.path\.find\(sq\)\)/.test(fnGd(cr, 'drop')),
          '⭐ …and a lit line through it stops short of it: stepping into a slide\'s way is what a hand is for');
        ok(/_walls\.clear\(\)/.test(fnGd(cr, '_hurt')) && /_walls\.clear\(\)/.test(fnGd(cr, '_next')),
          '⛑ your dropped pieces go with a heart and with the crossing  (one in front of a pawn would hold it there)');
        ok(/if _pick >= 0:\s*\n\s*if not drop\(_pick, PortalBoard\.square_of\(w\)\):\s*\n\s*_pick = -1\s*\n\s*get_viewport\(\)\.set_input_as_handled\(\)\s*\n\s*return/.test(fnGd(cr, '_input')),
          '⚠ with a piece picked up, a tap on the board drops it or puts it back — never a hop by accident');
        /* ⭐ 2026-10-05, his "do numbers 4, 5, 6, 7, and 8". */
        ok(/const VALUE := \{ "k": 1, "q": 2, "r": 2, "b": 2, "n": 4, "p": 6 \}/.test(cr)
          && /var was := _piece\s*\n\s*_seats\[_at\.x\] = true\s*\n\s*_piece = HOME\[_at\.x\]/.test(crossFn)
          && /var pts: int = VALUE\[was\]/.test(crossFn) && /_score \+= pts/.test(crossFn),
          '⭐ SCORE BY THE PIECE: a crossing pays what the piece you crossed AS is worth',
          'soaked one piece at a time: king 56.5 crossings, queen 26.5, rook 24, bishop 23, knight 12, pawn 8');
        ok(/_dark = TownClock\.is_dark\(\)/.test(fnGd(cr, '_wave'))
          && /return not _dark or f\.phase != REST or pos\(f\)\.distance_to\(_feet\(\)\) < LANTERN/.test(fnGd(cr, 'shows'))
          && /if g\.shows\(f\):\s*\n\s*ChessArt\.draw_piece\(self, f\.code/.test(cr),
          '⭐ NIGHT CROSSING: after dark on the town\'s clock a resting piece shows only by your lantern; a lit one always');
        ok(/var cut := hole\.intersection\(area\)/.test(fnGd(cr, '_night')) && /\(band as Rect2\)\.intersection\(area\)/.test(fnGd(cr, '_night')),
          '⚠ …and the dark is cut to the board by hand  (no clip rect in _draw: it would fall on the ring and the hand)');
        ok(/\(m >= 450 and m < 570\) or \(m >= 990 and m < 1110\)/.test(fnGd(cr, 'traffic')) && /var busy := traffic\(\)/.test(fnGd(cr, '_set_traffic')),
          '⭐ rush hour on the town\'s clock brings more pieces, the small hours fewer');
        ok(/if \(n \+ 1\) % TACTIC_EVERY != 0:/.test(fnGd(cr, 'tactic_of')) && /const TACTICS := \["discovered", "battery", "xray"\]/.test(cr)
          && /_set_piece\(_tactic, lanes\)/.test(fnGd(cr, '_set_traffic')),
          '⭐ TACTIC CROSSINGS: every fifth crossing is a set piece — a discovered attack, a battery, an x-ray, in turn');
        ok(/if _foes\.has\(f\.leader\) and f\.leader\.at == f\.leader_at:\s*\n\s*return/.test(fnGd(cr, '_step'))
          && /_light\(f, _line\(f, f\.aim\)\)/.test(fnGd(cr, '_step')),
          '…a piece behind another waits until that one leaves its square (or is taken), then its line is lit at once');
        ok(/f\.phase = WARN/.test(fnGd(cr, '_light')) && !/MOVE/.test(fnGd(cr, '_light')),
          '⚠ …lit, never sprung: a set piece still waits the whole warning');
        ok(/var over := not f\.xray/.test(fnGd(cr, 'moves_of')) && /if over:\s*\n\s*break/.test(fnGd(cr, 'moves_of')),
          '…and an x-ray slides over one piece in its way — yours too');
        ok(/if c == _at and c\.y <= FOE_ROWS and not _claimed\(c, f\):/.test(fnGd(cr, '_pawn_moves'))
          && /if one\.y <= FOE_ROWS and one != _at and not _claimed\(one, f\):/.test(fnGd(cr, '_pawn_moves'))
          && /if f\.code == "p" and not _pawn_ok\(f\):/.test(fnGd(cr, '_step')),
          '⭐ BLACK PAWNS take only on the diagonal and only him, walk only onto nobody, and never onto the start ranks');
        ok(/if f\.at\.y >= FOE_ROWS:\s*\n\s*f\.code = "q"/.test(fnGd(cr, '_step')),
          '…and one that reaches the last rank it may, queens');
        ok(/if stepped\.size\(\) == 2:\s*\n\s*f\.ep = stepped\[0\]/.test(fnGd(cr, '_step'))
          && /f\.code == "p" and f\.phase == REST and f\.ep_t > 0\.0 and f\.ep == t and f\.at == t \+ Vector2i\(0, 1\)/.test(fnGd(cr, '_passer')),
          '…a double step beside your pawn can be taken on the square it passed, just after');
        ok(/sq == _stranded\(\)/.test(fnGd(cr, '_claimed')) && /if \(n \+ 1\) % ESCORT_EVERY == 0:/.test(fnGd(cr, '_wave'))
          && /_ward_on = true/.test(fnGd(cr, '_hop_step')),
          '⭐ ESCORT: one of yours stranded every third crossing — safe where it waits — and it follows once reached');
        ok(/if _ward_on and _nearest\(ww, wp, q, p\) < CELL \* 0\.42:\s*\n\s*lost = true/.test(fnGd(cr, '_bite')),
          '…a slide across it takes it, and not a heart');
        ok(/var seat := _seat_for\(_ward, _at\.x\)/.test(crossFn) && /pts \*= 2/.test(crossFn),
          '…brought across, it sits down in its own seat, or the crossing pays double');
        const warnFloor = +((/const WARN_FLOOR := ([\d.]+)/.exec(cr) || [])[1]);
        ok(/MAX_FOES/.test(fnGd(cr, '_set_traffic')) && /CLOCK_FLOOR/.test(fnGd(cr, 'clock_for')) && /REST_FLOOR/.test(fnGd(cr, '_rest_for'))
          && /WARN_FLOOR/.test(fnGd(cr, 'warn_for')) && /if f\.t >= warn_for\(\):/.test(fnGd(cr, '_step')),
          '⛑ it ramps until every run ends: more pieces, shorter rests, a shorter clock, a shorter warning  (soaked: every run ends)');
        ok(warnFloor >= 0.5,
          '⚠ …but a slide is always lit long enough to see and step away from  (0.4s to react, 0.14s to hop)', 'WARN_FLOOR ' + warnFloor);
        ok(/func _input\(event: InputEvent\)/.test(cr) && /Time\.get_ticks_msec\(\) - _touch_ms < 400/.test(fnGd(cr, '_input')),
          '⚠ a tap on a dot is taken in _input, ahead of the touch pad — and Godot\'s mouse copy of that tap is not a second hop');
        /* ⚠ 2026-10-10: the keeping moved to _bank(), which a scoresheet picked up in the lanes calls too. */
        ok(/var was := GameState\.worlds\.crossing_best\s*\n\s*if _score <= was:\s*\n\s*return ""\s*\n\s*GameState\.worlds\.crossing_best = _score\s*\n\s*GameState\.save_state\(\)/.test(fnGd(cr, '_bank'))
          && /brought \+= _bank\(\)/.test(crossFn)
          && /if int\(d\.get\("crossing_best", 0\)\) > worlds\.crossing_best:/.test(fnGd(g, 'merge_in'))
          && /local\.crossing_best = Math\.max\(\+local\.crossing_best \|\| 0, \+remote\.crossing_best \|\| 0\)/.test(fn(PROF, 'townMerge'))
          && !/add_ore|spend/.test(cr),
          '⭐ the best is saved the moment it is beaten and syncs as a max — and nothing is paid');
      }
      /* ══ MONEY (2026-09-30, his picks 1 2 3 4 5 7 8 9 10) ══ Driven end to end by a probe
         (49 checks: prices, rent, bounties, favors, the exchange's rails, packs, the booth over 60
         mornings, save/load and merge). These hold the rules that make it not a money printer. */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const g = rdc('game_state.gd'), ch = rdc('challenger.gd'), mo = rdc('money.gd'), po = rdc('portal.gd');
        ok(/if rent_on == GameState\.today\(\)/.test(fnGd(g, 'collect_rent')) && !/\bday\b/.test(fnGd(g, 'collect_rent'))
          && /var d := GameState\.today\(\)/.test(fnGd(g, 'bounties_today')) && /_new_day\(\)/.test(fnGd(g, 'morning')),
          '⛑ rent and bounties are keyed to the CALENDAR  (the day is the real one since 2026-10-03)');
        /* ⛑ 2026-10-12, his: "pays out the first two times, then offers to quintuple your money and takes
           it all and never comes back". It used to pay back less every night, forever.
           ⚠ THE CHECK THIS REPLACES COULD NOT FAIL: with its constant gone it read "" as one rate of 0. */
        const paysSrc = (/const BOOTH_PAYS := \[([^\]]*)\]/.exec(g) || [])[1];
        const pays = paysSrc === undefined ? [] : paysSrc.split(',').map((x) => Number(x.trim()));
        ok(pays.length === 2 && pays.every((r) => r > 1) && +(/const BOOTH_PROMISE := (\d+)/.exec(g) || [])[1] === 5,
          '⭐ the booth pays out MORE than you left, twice, and the third night promises five times over',
          'pays ' + pays.join(' and '));
        const pay = fnGd(g, 'booth_payout');
        ok(/if booth_nights >= BOOTH_PAYS\.size\(\):\s*booth_nights = BOOTH_PAYS\.size\(\) \+ 1\s*GameState\.save_state\(\)\s*booth_gone\.emit\(n\)\s*booth_changed\.emit\(\)\s*return 0/.test(pay)
           && /var back: int = ceili\(float\(n\) \* float\(BOOTH_PAYS\[booth_nights\]\)\)\s*booth_nights \+= 1\s*add_ore\(back\)/.test(pay)
           && pay.indexOf('booth = {}') > 0 && pay.indexOf('booth = {}') < pay.indexOf('if booth_nights >= BOOTH_PAYS.size()'),
          '⛑ …and that third night it hands back NOTHING, is gone for good, and says so once');
        ok(/or not booth_open\(\):\s*return false/.test(fnGd(g, 'booth_leave'))
           && /return booth_nights <= BOOTH_PAYS\.size\(\)/.test(fnGd(g, 'booth_open')),
          '   a booth that has run takes nothing more');
        const xo = +((/const EXCHANGE_OUT := (\d+)/.exec(g) || [])[1] || 0), xi = +((/const EXCHANGE_IN := (\d+)/.exec(g) || [])[1] || 0);
        ok(xo > xi && /const EXCHANGE_CAP := \d+/.test(g) && /GameState\.money\.exchange_left\("out"\)/.test(mo)
          && /GameState\.money\.exchange_left\("in"\)/.test(mo),
          '⛑ the exchange takes a cut both ways and is capped each way each day  (ore has no ceiling)',
          xo + ' ore out for a credit, ' + xi + ' back');
        ok(!/SCOUT_ORE|buy_scout/.test(ch) && /GameState\.people\.take_lesson\(who, key\)/.test(ch)
          && !/add_ore|spend_ore|ore -=/.test(fnGd(g, 'finish_favor')) && /\bbump\(who, FAVOR_HEARTS\)/.test(fnGd(g, 'finish_favor')),
          '⭐ people never take ore: a lesson is repaid for a favor, and a favor pays hearts, not ore');
        ok(!/"ore"/.test((/const PACKS := \[[\s\S]*?\n\]/.exec(g) || [''])[0]) && /GameState\.worlds\.pack_open\(pack\)/.test(po),
          '⭐ board worlds are free or bought on the site — never ore — and the portal asks');
        ok(/_took\(\) if n == 2 and str\(pending\.get\("pos", ""\)\) == ""/.test(g),
          '…captures pay only on a CLEAN game, never on a study');
        ok(['rent_on', 'bounty_done', 'favors', 'lessons_used', 'packs'].every((k) => new RegExp('d\\.get\\("' + k + '"').test(fnGd(g, 'merge_in'))),
          '…and every synced money field is merged coming back, not only sent');
      }
      /* ══ THE SEA BOARD (2026-09-30, his: "some pieces turn invisible for a few rounds, in the
         portal game by the sea"). His picks: the site's engine, both sides vanish, footprints, a
         bot at your level. Driven in Chrome against the real referee + Stockfish: 35 checks. ══ */
      {
        const rdc = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n')
          .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const sb = fs.existsSync(GDF('sea_board.gd')) ? rdc('sea_board.gd') : '';
        const g = rdc('game_state.gd');
        ok(/"id": "sea",\s+"name": "[^"]+",\s+"scene": "res:\/\/games\/sea_board\.tscn",\s+"free": true/.test(g)
          && fs.existsSync(GDF('sea_board.tscn')),
          '⭐ the sea board is its own world, kept whole and free  (no ring opens it since 10-03)');
        ok(sb !== '' && /PJCCTownChess/.test(sb) && /_call\("state\(\)"\)/.test(sb) && /_call\("start\(\)"\)/.test(sb)
          && /_call\("move\(%d, %d\)"/.test(sb)
          && !/func (legal|attack|is_attacked|gen_moves|in_check|can_move)/.test(sb) && !/castle|en.?passant/i.test(fnGd(sb, 'use')),
          '⛑ NO CHESS IN GODOT: the page referees and plays; the sea board only draws and carries',
          '⚠ a second rulebook is a game that lies about chess');
        ok(/if c == "" or c\.to_lower\(\) == "k" or _hidden\.has\(i\):/.test(fnGd(sb, '_end_round'))
          && /const VANISH_EVERY := \d+/.test(sb) && /const HIDE_ROUNDS := \d+/.test(sb)
          && /for white in \[true, false\]:/.test(fnGd(sb, '_end_round')),
          '⭐ every few rounds one piece on EACH side goes missing — never a king');
        ok(/_prints\[s\] = PRINT_SECS/.test(fnGd(sb, '_carry')) && /_prints\[int\(moved\[s\]\)\] = PRINT_SECS/.test(fnGd(sb, '_carry')),
          '⭐ a hidden piece that moves leaves footprints at BOTH ends');
        ok(/if res != "" and GameState\.worlds\.sea_paid != _gid:/.test(fnGd(sb, '_refresh'))
          && /GameState\.money\.pay_captures\(int\(st\.get\("took", 0\)\)\)/.test(fnGd(sb, '_refresh')),
          '…a win pays its captures in ore, once per game');
        ok(/return "Reach into %s" % square_name\(sq\)/.test(fnGd(sb, 'prompt_for_player'))
          && /_table\.say\("Nothing of yours there\."/.test(fnGd(sb, 'use')),
          '…and the prompt never gives a hidden piece away  (yours, theirs or nothing read the same)');
        /* the page has to actually load what the town calls — and the referee before the door */
        const ctp = fs.readFileSync(path.join(ROOT, 'games/checker-town/index.html'), 'utf8');
        const order = ['pjcc-chess.js', 'pjcc-chess-ai.js', 'pjcc-gauntlet-engine.js', 'pjcc-adapt.js', 'pjcc-townchess.js']
          .map((f) => ctp.indexOf("/assets/js/" + f + "'"));
        ok(order.every((i) => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]),
          '⭐ the Checker Town page loads the referee, the engine, the dial and the door — in that order',
          order.join(' '));
        /* ⭐ THE DOOR ITSELF, run in node against a scripted opponent: fool's mate, and pacing. */
        const W = { _s: {} };
        const sandbox = { localStorage: { getItem: (k) => W._s[k] || null, setItem: (k, v) => { W._s[k] = String(v); } },
          Date: Date, setTimeout: setTimeout, JSON: JSON, Math: Math, String: String };
        sandbox.window = sandbox;
        sandbox.PJCCChess = require('../assets/js/pjcc-chess.js');
        const replies = ['e7e5', 'd8h4'];
        sandbox.PJCCGauntletEngine = {
          personaForElo: () => ({}), warmup: () => {},
          move: (S) => { const u = replies.shift(); const C = sandbox.PJCCChess;
            return Promise.resolve(C.findMove(S, C.sqFromName(u.slice(0, 2)), C.sqFromName(u.slice(2, 4)), null)); } };
        new Function('window', fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-townchess.js'), 'utf8'))(sandbox);
        const T = sandbox.PJCCTownChess, sq = (n) => sandbox.PJCCChess.sqFromName(n);
        const st = () => JSON.parse(T.state());
        const s0 = st();
        const illegal = T.move(sq('e2'), sq('e5'));
        const t0 = Date.now();
        const m1 = T.move(sq('f2'), sq('f3'));
        const thinking = st().thinking, early = T.move(sq('g2'), sq('g4'));
        await new Promise((r) => { const w = () => (st().ply === 2 ? r() : setTimeout(w, 20)); w(); });
        const took1 = Date.now() - t0;
        T.move(sq('g2'), sq('g4'));
        await new Promise((r) => { const w = () => (st().result ? r() : setTimeout(w, 20)); w(); });
        const end = st();
        ok(s0.ply === 0 && s0.turn === 'w' && s0.b.length === 64 && illegal === 'illegal' && m1 === 'ok',
          '⭐ PJCCTownChess: a fresh game, an illegal move refused, a legal one taken');
        ok(thinking === true && early === 'wait' && took1 >= 600,
          '…the bot thinks, you cannot move over it, and it never answers inside 650ms', took1 + 'ms');
        ok(end.result === '0-1' && end.why === 'checkmate' && end.last && end.last.to === sq('h4'),
          '…and fool\'s mate is checkmate, 0-1, with the queen\'s move as the last one');
        ok(T.move(sq('a2'), sq('a3')) === 'over' && T.start() === 'ok' && st().ply === 0 && st().gid !== end.gid,
          '…a finished game takes no moves, and start() sets up a new one');
      }
      ok(/var speed: float = Tuning\.now\(\)\.walk_speed/.test(player) && tune('walk_speed') > 0,
        'the feet go at the dials\u2019 walk_speed  (his: "can you slow me down 25%?")',
        'walk_speed ' + tune('walk_speed') + ' \u2014 TownDog.trot() reads it too, see §36b');

      /* ══ 14 · THE PARK TABLES ARE A ROOM ══ */
      /* his: "yes do Park Tables and The Depths." */
      ok(/scene_path = "res:\/\/rooms\/park\.tscn"/.test(town2)
        && !/url = "\/games\/park-tables\/"/.test(town2),
        'the Park Tables is a ROOM, not a link that opens the lobby in a new tab');
      ok(fs.existsSync(GDF('park.tscn')), '…and the scene exists');
      /* ⭐⭐ THE SAME TRICK THE ARCADE PLAYS ON THE GAMES REGISTRY, aimed at the bench. */
      /* ⚑ MINUS THE CEO (2026-09-21. */
      /* his: "The CEO should be removed" */
      const benchKeys = [...yml.matchAll(/^- key:\s*(\S+)/gm)].map((m) => m[1]).filter((k) => k !== 'ceo').sort();
      const tableKeys = [...park.matchAll(/\{ "key": "([a-z]+)"/g)].map((m) => m[1]).sort();
      ok(JSON.stringify(tableKeys) === JSON.stringify(benchKeys),
        '…and the tables ARE the bench minus the CEO, both ways',
        'tables: ' + tableKeys.join(' ') + '  |  bench: ' + benchKeys.join(' '));
      const ceoYml = /^- key:\s*ceo\s*\n\s*name:[^\n]*\n\s*icon:[^\n]*\n\s*elo:\s*(\d+)/m.exec(yml);   /* ⚠ `.` stops at a CRLF's \r */
      const ceoGd = /const CEO_ELO := (\d+)/.exec(gs);
      ok(!/"key": "ceo"/.test(park) && ceoYml && ceoGd && +ceoYml[1] === +ceoGd[1]
         && /_ceo\.elo = GameState\.ladder\.CEO_ELO/.test(fs.readFileSync(GDF('hall.gd'), 'utf8')),
        '⛑ the CEO has no park table, and his ONE rating is GameState.ladder.CEO_ELO, the bench\'s own',
        (ceoGd ? ceoGd[1] : '?') + ' vs bench ' + (ceoYml ? ceoYml[1] : '?'));
      /* every row, field for field, against the YAML the site prints from. */
      const ymlRows = {};
      for (const m of yml.matchAll(
        /^- key:\s*(\S+)\s*\n\s*name:\s*(.+?)\s*\n\s*icon:\s*"(.)"\s*\n\s*elo:\s*(\d+)/gm)) {
        ymlRows[m[1]] = { name: m[2], icon: m[3], elo: +m[4] };
      }
      const GLYPH = { '♖': 'r', '♜': 'r', '♘': 'n', '♞': 'n', '♗': 'b', '♝': 'b',
                      '♕': 'q', '♛': 'q', '♔': 'k', '♚': 'k', '♙': 'p', '♟': 'p' };
      const rows = [...park.matchAll(
        /\{ "key": "([a-z]+)",\s*"who": "([^"]+)",\s*"elo": (\d+),\s*"piece": "([a-z])"/g)];
      ok(rows.length === benchKeys.length,
        '…and every row was readable', rows.length + ' of ' + benchKeys.length);
      /* ⚑ 2026-10-10 — THE TOWN WAS AHEAD OF THE SITE BY ONE NAME (his: "Change that dog's name to Milo."), and
         the site caught up 11-03 (his: "Make every Crockett instance Milo instead"). GameState.RENAMED is still the
         ONLY way a name here may differ from the bench's: old saves keep hearts under Crockett. */
      const renamedGd = Object.fromEntries([...((/const RENAMED := \{([^}]*)\}/.exec(gs) || [0, ''])[1])
        .matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => [m[1], m[2]]));
      const ahead = [];
      /* ⚑ his 12-10: the SITE's bench seats the booth in three seats and the town keeps its people there.
         Only these names may differ, and only this way round; rating and piece still match. */
      const BOOTH = { maxwell: ['Garrett', 'Maxwell'], argus: ['Dominic', 'Argus'], robert: ['Jacob', 'Robert'] };
      const wrong = rows.filter(([, k, who, elo, pc]) => {
        const r = ymlRows[k];
        /* ⚠ AUSTON'S 1200 IS THE DIAL'S INVISIBLE SEED, not a rating. */
        if (!r) return true;
        if (r.name !== who && !(BOOTH[k] && BOOTH[k][0] === r.name && BOOTH[k][1] === who)) {
          if (renamedGd[r.name] !== who) return true;
          ahead.push(r.name + ' is ' + who + ' in town');
        }
        if (GLYPH[r.icon] !== pc) return true;
        return +elo !== r.elo && +elo !== 0;
      }).map((m) => m[1]);
      ok(wrong.length === 0 && ahead.length <= 1,
        '…name, rating and PIECE all match the bench', wrong.join(' ') || rows.length + ' rows'
          + (ahead.length ? '  ⚑ ' + ahead.join(', ') + '; the bench on the site has not been renamed' : ''));
      ok(/"key": "auston"/.test(park.slice(park.indexOf('const OFF')))
        && /"key": "brother"/.test(park.slice(park.indexOf('const OFF')))
        && /adaptive: true/.test(PT) && /offLadder: true/.test(PT),
        '…and the two seats drawn OFF the ladder here are the two the bench draws off it');
      /* ⭐ y-sort, and the trap that comes with it. */
      ok(/y_sort_enabled = true/.test(park),
        '⭐ the pavilion is Y-SORTED — you walk behind the far tables');
      ok(/ground\.z_index = -1/.test(park) && /class Ground extends Node2D/.test(park),
        '…with the floor a CHILD at z_index -1',
        '⚠⚠ a y-sorted node draws its OWN art at its own Y — the zone\'s _draw() would cover the room');
      ok(/out\.z_index = -1/.test(park) && /_board\.z_index = -1/.test(park),
        '…and anything hung on a wall drops out of the sort too');
      ok(/func sit_down\(who: String, key: String, cost: int\) -> String:/.test(gs)
        && /if beaten_today\(key\):/.test(gs),
        '⭐ ONE function sits you down, and it owns the once-a-day stamp');
      ok(/GameState\.challenge\.sit_down\(who, key, cost\(\)\)/.test(chal)
        && /GameState\.challenge\.sit_down\(who, key, _cost\(\)\)/.test(park),
        '…and BOTH ways of taking a seat come down it',
        '⚠⚠ two copies of the daily rule is two pieces off Maxwell in one evening');
      /* ⚠ READING THE RULE IS NOT COPYING IT. */
      ok(!/begin_challenge/.test(chal) && !/GameState\.body\.spend\(/.test(chal)
        && !/retire_for_today/.test(chal),
        '…neither ENFORCES it  (⛑ the challenger had all three inline until today)');
      ok(!/begin_challenge/.test(park) && !/GameState\.body\.spend\(/.test(park)
        && !/retire_for_today/.test(park),
        '…and the table never had them');
      ok(/func _locked\(\) -> bool:/.test(park)
        && /the tables want a clean win over %s first/.test(park),
        'a locked seat says the price on the sign');
      const sitBody = park.slice(park.indexOf('\tfunc interact(_player: Node) -> void:'));
      ok(!/_locked\(\)/.test(sitBody.slice(0, sitBody.indexOf('func _lock_who'))),
        '…and still opens, because the STAR TABLE that really gates it is the site\'s',
        '⚠⚠ a door refusing on a copy of somebody else\'s rule is confidently wrong');
      /* ⭐ the room empties as you win. */
      ok(/_mine = _slot >= 0 and GameState\.board\.has_slot\(_slot\)/.test(park)
        && /theirs, pushed in/.test(park),
        '⭐ a seat whose square is yours has an empty chair and their piece on the table');
      ok(/func _cost\(\) -> int:\s*\n\s*return 0 if _mine else 10/.test(park),
        '…and a rematch there is free, the same rule as the person outside');
      ok(/GameState\.board\.army_changed\.connect/.test(park)
        && /GameState\.board\.site_slot_won\.connect/.test(park)
        && /GameState\.challenge\.challenge_resolved\.connect/.test(park),
        '…and every table notices, because you played in another tab');
      const pRoom = /const ROOM := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(park);
      const pRung = /const RUNG_Y := (-?[\d.]+)/.exec(park);
      /* ⛑ ALL OF THEM, NOT .exec()'s FIRST. */
      const pSeats = [...park.matchAll(
        /ChessArt\.draw_piece\(self, piece, Vector2\(0\.0, (-?[\d.]+)\), ([\d.]+),\s*tint/g)]
        .map((m) => +m[1] - +m[2] / 2);
      const pFeet = /const SEAT_FEET := (-?[\d.]+)/.exec(park);
      const pTall = /const TALL := ([\d.]+)/.exec(fs.readFileSync(GDF('player_model.gd'), 'utf8'));
      ok(pFeet && pTall && /TownPeople\.draw_person\(self, Vector2\(0\.0, SEAT_FEET\)/.test(park)
         && /SEAT_FEET - TownPlayerModel\.TALL/.test(park),
        'the seated player is measured too, off the model\'s own height',
        'drawn off the BAKED SHEET since 2026-09-29 \u2014 same feet, same height, no live rig');
      if (pFeet && pTall) pSeats.push(+pFeet[1] - +pTall[1]);
      /* …and a DOG at a table, drawn sitting, not a model: her crown is DOG_SEAT − SIT_TALL × scale. */
      const pDog = /const DOG_SEAT := (-?[\d.]+)/.exec(park), pDogS = /const DOG_SCALE := ([\d.]+)/.exec(park);
      const pSit = /const SIT_TALL := ([\d.]+)/.exec(fs.readFileSync(GDF('dog.gd'), 'utf8'));
      ok(pDog && pDogS && pSit && /TownDog\.paint_sitting\(self, who, Vector2\(0\.0, DOG_SEAT\), DOG_SCALE/.test(park),
        'a dog at a Pavilion table is measured too');
      if (pDog && pDogS && pSit) pSeats.push(+pDog[1] - +pSit[1] * +pDogS[1]);
      /* \u26d1\u26d1\u26d1 ONLY THE PLAYER MAY WEAR A LIVE RIG. A TownPlayerModel is a SubViewport with
         its own World3D, and the cost of this town has twice been the NUMBER of them rather
         than the price of one: seven in the town (fixed 09-26 by people_sheet.gd) and then
         seven more at the Pavilion's tables, which nobody carried the fix into. Measured in
         Chrome on his GPU, both arms twice: park 43.2fps / p95 33.40 / 760 dropped frames in
         45s, against the town's 60.1 / 16.80 / 0. After: 60.1 / 16.80 / 0.
         \u26a0 people_sheet.gd is the OTHER legal caller \u2014 it builds one rig to photograph the
         sheet and frees it again. Anyone else draws from the sheet. */
      {
        const rigs = GD_LIST.filter((f) => f.endsWith('.gd'))
          .filter((f) => /TownPlayerModel\.make\(/.test(fs.readFileSync(GDF(f), 'utf8')));
        /* \u26a0 lift.gd IS THE THIRD (2026-10-15): it is HIM, up close on the bench, and goes when the lift does.
           \u26a0 character_select.gd IS THE FOURTH (2026-10-23): a portrait of each person you can play, while the cards are up.
           \u26a0 table_cutin.gd IS THE FIFTH (2026-11-05, his #12): whoever you play, cutting across a table on a big streak,
           rendered only for the second the cut plays (UPDATE_DISABLED between). */
        ok(rigs.length === 5 && rigs.includes('player.gd') && rigs.includes('people_sheet.gd') && rigs.includes('lift.gd')
           && rigs.includes('character_select.gd') && rigs.includes('table_cutin.gd'),
          '\u26d1\u26d1\u26d1 only the PLAYER wears a live 3D rig \u2014 everybody else is a baked picture  (and the bench press is him, the cards who you can play)',
          rigs.length ? 'builds one: ' + rigs.join(', ') : 'nobody builds one at all');
      }

      ok(pRoom && pRung && pSeats.length >= 3,
        'the pavilion\'s frame is readable from source', pSeats.length + ' heads measured');
      if (pRoom && pRung && pSeats.length) {
        const roomTop = +pRoom[2], roomBottom = +pRoom[2] + +pRoom[4];
        const camLowest = Math.max(roomTop, roomBottom - 648);   /* the base viewport is 1152x648 */
        const pieceTop = +pRung[1] + Math.min(...pSeats);
        ok(pieceTop - camLowest >= 56,
          '…and the seated pieces clear the HUD from the camera\'s lowest position',
          'screen y ' + Math.round(pieceTop - camLowest) + ', the stat row ends at 50');
      }
      /* ══ YOU CAN WALK BEHIND THE TABLES — 2026-09-21 ══ */
      /* his: "let's be able to walk behind the tables." */
      {
        const PL = fs.readFileSync(GDF('player.gd'), 'utf8');
        const num = (re, src) => { const m = re.exec(src); return m ? +m[1] : NaN; };
        const backY = num(/const BACK_Y := (-?[\d.]+)/, park), camOff = num(/camera_offset = Vector2\(0\.0, (-?[\d.]+)\)/, park);
        const rad = num(/var radius: float = ([\d.]+)/, PL), feet = num(/const FEET := ([\d.]+)/, PL);
        const foot = /const FOOT := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(park);
        const nook = /const NOOK := Vector2\(([\d.]+), ([\d.]+)\)/.exec(park);
        const dial = /_dial\.position = Vector2\(w - ([\d.]+) \* k, ([\d.]+) \* k\)/.exec(fs.readFileSync(GDF('zone.gd'), 'utf8'));
        const dialH = num(/const DIAL := ([\d.]+)/, fs.readFileSync(GDF('zone.gd'), 'utf8'));
        const nums = [backY, camOff, rad, feet, dialH, pTall && +pTall[1], pRoom && +pRoom[2]];
        ok(nums.every((n) => Number.isFinite(n)) && foot && nook && dial && pRung,
          'the lane behind the tables is readable from source', nums.join(' '));
        if (nums.every((n) => Number.isFinite(n)) && foot && nook && dial && pRung) {
          const roomTop = +pRoom[2], roomRight = +pRoom[1] + +pRoom[3], roomBottom = roomTop + +pRoom[4], wallT = 28;
          const tall = +pTall[1];
          const back = backY + rad + 2;                                        /* player.gd's clamp */
          const camTop = (y) => Math.min(Math.max(y + camOff - 324, roomTop), roomBottom - 648);
          const behind = +pRung[1] + +foot[2] - rad;                           /* touching a table's back */
          ok(behind - back >= 20 && /box\.size = FOOT\.size/.test(park) && /StaticBody2D\.new\(\)/.test(park),
            '⭐ the tables are solid and there is a LANE behind them', Math.round(behind - back) + ' units');
          ok(back + feet - tall - camTop(back) >= 56,
            '…whose back edge keeps your head clear of the stat row',
            'screen y ' + Math.round(back + feet - tall - camTop(back)));
          /* ⚠ the clock hangs lower, top right. */
          const clockL = roomRight - +dial[1], clockBottom = +dial[2] + dialH;
          const besideNook = roomRight - wallT - +nook[1] - rad;
          const belowNook = roomTop + wallT + +nook[2] + rad;
          ok(besideNook + 20 <= clockL && belowNook + feet - tall - camTop(belowNook) >= clockBottom + 2
             && /for r in nooks\(\):/.test(park) && /for r in Pavilion\.nooks\(\):/.test(park),
            '…and a solid, DRAWN hedge fills the back corners, so you cannot stand under the clock',
            'beside ' + besideNook + ' vs clock ' + clockL + ' · head ' + Math.round(belowNook + feet - tall - camTop(belowNook)) + ' vs ' + clockBottom);
        }
      }

      /* ══ 15 · THE DEPTHS IS THE CAMP ABOVE THE SHAFT ══ */
      ok(/scene_path = "res:\/\/rooms\/depths\.tscn"/.test(town2)
        && !/shaft\.energy_cost = 20/.test(town2),
        'the shaft is a ROOM, and the energy moved inside with the cage');
      ok(fs.existsSync(GDF('depths.tscn')), '…and the scene exists');
      ok(/energy_cost = Tuning\.now\(\)\.mine_cost/.test(pit),
        '…charged ONCE, by the cage  (⚠ leaving it on the door too would charge you twice)');
      /* ⭐⭐ REAL SHADOWS — the technique this room exists to show. */
      ok(/shadow_enabled = true/.test(pit) && /LightOccluder2D\.new\(\)/.test(pit)
        && /OccluderPolygon2D\.new\(\)/.test(pit),
        '⭐ the pit head has REAL cast shadows — a light with shadows and an occluder per post');
      ok(/poly\.closed = true/.test(pit),
        '…and the occluder is CLOSED, or it casts from its edges and lights its own middle');
      ok(/_lamp\.position\.x = sin\(/.test(pit),
        '…and the lamp swings, so every shadow in the room sweeps');
      ok(/class Prop extends StaticBody2D/.test(pit) && /CollisionShape2D\.new\(\)/.test(pit),
        '…and the timber stops you  (⛑ scenery you walk through says the room is a picture)');
      ok(/CanvasModulate\.new\(\)/.test(pit) && /dim\.color = Color\(0\.5/.test(pit),
        '…and the room is still legible with the lights off  [[down-never-stuck]]');
      /* ⭐ the sentence neither the mine nor the site can say. */
      ok(/GameState\.board\.slot_for_game\("sand-mine-depths"\)/.test(pit)
        && /GameState\.board\.unlock_need\(_slot\)/.test(pit) && !/\b300\b/.test(pit)
        && /Sand Mine Depths pays it/.test(pit) && !/machine is in the Arcade/.test(pit),
        '⭐ the Martyr\'s stone says Sand Mine Depths pays his square, and asks the roster how much',
        '⚠ two mines share a name: the shaft pays ore, the site\'s game pays the g-pawn — and the Arcade is gone (10-03)');
      /* the run has to come back where you came in. */
      ok(/var mine_return: String/.test(gs)
        && /GameState\.mine_return = "res:\/\/rooms\/depths\.tscn"/.test(pit),
        'the shaft run knows which door it came through');
      const mineGd = fs.readFileSync(GDF('mine.gd'), 'utf8');
      ok(/GameState\.mine_return if GameState\.mine_return != "" else town_scene/.test(mineGd),
        '…and reads it, with the old export still the fallback',
        '⚠ an @export is read from the SCENE FILE — the caller cannot set it');

      /* ══ 16 · THE GAUNTLET LEFT THE TOWN, AND THE DOGS DUG BACK TO ITS STAIRS ══ */
      /* his: "let's make the Gauntlet in Checker Town a skyscraper in Chess City — so… eliminate it from the game for now." */
      /* his 12-27 (#8): all six strays home "opens up the CEO's Tower" */
      ok(!/stairwell\.tscn/.test(town2) && !/url = "\/games\/the-gauntlet\/"/.test(town2)
        && !/GAUNTLET_AT/.test(town2),
        'no door on the town\'s streets opens the Gauntlet, and its lot went with it');
      const holeT = fs.readFileSync(GDF('dog_hole.gd'), 'utf8').replace(/\r\n/g, '\n');
      const towerWays = GD_ALL.filter((f) => f.endsWith('.gd') && f !== 'stairwell.gd'
        && /stairwell\.tscn/.test(fs.readFileSync(GDF(f), 'utf8')));
      ok(fs.existsSync(GDF('stairwell.tscn')) && !/[\\/]parked[\\/]/.test(GDF('stairwell.tscn'))
        && /^class_name Stairwell\nextends TownZone\n\n# ══ THE CEO'S TOWER /.test(stair.replace(/\r\n/g, '\n'))
        && towerWays.join(' · ') === 'dog_hole.gd' && /const TOWER := "res:\/\/rooms\/stairwell\.tscn"/.test(holeT)
        && /if DogBook\.tower_open\(\):\s*\n\t\tscene_path = TOWER\n[\s\S]*?\n\telse:\s*\n\t\tscene_path = ""/.test(fnGd(holeT, 'refresh')),
        '⭐ …and its inside is THE CEO\'S TOWER, out of the parked rooms, and ONE way leads in: the dogs\' tunnel, once all six strays are home  (his 12-27, #8: "opens up the CEO\'s Tower")',
        towerWays.join(' · ') || 'nothing opens it');
      /* ⚠⚠ AND THE MAP MUST NOT KEEP A ROAD TO IT. */
      ok(!/NORTH_Y/.test(town2) && /Rect2\(TRAIL_X - 26\.0, YARD\.end\.y/.test(town2),
        '…and the road north is ONE haul road now, ending in the yard  (no fork, no stub)');
      ok(/"un": \["the-gauntlet", \d+\]/.test(gs),
        '…and the h-rook still costs four floors of it — a SITE game, like Murphy\'s Law',
        'Siege and Murphy have never had a building here either');

      /* ══ 16e · THE SQUARE OPENED UP, AND THE TABLES ARE TABLES ══ */
      /* his: "For Park tables in checker town game, remove the house and replace it with a similar park table visual to when you Enter into it. Then move the academy a little further away from the Tables, same with the arcade." */
      ok(/class TableGrove extends TownDoor/.test(town2) && /var d := TableGrove\.new\(\)/.test(town2)
        && !/wall_color = Color\("2f5d3a"\)/.test(town2),
        'the Park Tables are TABLES, not a cottage with a green roof');
      /* ⚠ THE ROOM'S OWN GEOMETRY, SCALED — not a second guess at what a table looks like. */
      const grove = town2.slice(town2.indexOf('class TableGrove'), town2.indexOf('class CheckerShell'));
      for (const n of ['-58.0, -30.0, 116.0, 16.0', '-62.0, -104.0, 124.0, 78.0', '-17.0, -18.0, 34.0, 12.0'])
        ok(grove.includes(n) && park.includes(n),
          '   …and its ' + n.split(',')[2].trim() + '-wide piece is the one the room draws');
      /* ⛑ THE ARCADE'S LOT IS EMPTY SINCE 2026-10-03; the Academy still has to clear the grove. */
      const cx = /const ACADEMY_AT := Vector2\((-?[\d.]+),/.exec(town2);
      const gw = /d\.size = Vector2\(([\d.]+), [\d.]+\)\s*\n\s*d\.position = TABLES_AT/.exec(town2);
      ok(cx && gw && -(+cx[1]) - +gw[1] / 2 >= 380,
        '…and the Academy stands clear of the grove',
        cx && gw ? 'academy ' + cx[1] + ', grove ' + gw[1] + ' wide' : '?');
      /* ⚠ EVERYTHING IN THE ACADEMY'S YARD IS OFF ACADEMY_AT. */
      ok((town2.match(/ACADEMY_AT \+ Vector2\(/g) || []).length >= 4
        && /Rect2\(ACADEMY_AT\.x - 140\.0, -130\.0/.test(town2),
        '…and its yard, its board, its lamp and the two people in it moved with it');

      /* ══ 16f · NINE HOUSES YOU CANNOT GO INTO ══ */
      /* his: "add some more checkers scattered around that you can't get inside of, representing other homes." */
      ok(/class CheckerShell extends Node2D/.test(town2)
        && !/class CheckerShell extends (TownDoor|Interactable)/.test(town2),
        'the other homes are scenery, not doors that refuse',
        '⚠ a TownDoor with no scene says "Locked for now", which is a promise nobody kept');
      const homes = [...town2.matchAll(/\[Vector2\((-?[\d.]+), (-?[\d.]+)\), "[0-9a-f]{6}"\]/g)]
        .map((m) => [+m[1], +m[2]]);
      ok(homes.length >= 6, 'there are ' + homes.length + ' of them');
      let tooClose = [];
      for (let i = 0; i < homes.length; i++)
        for (let j = i + 1; j < homes.length; j++)
          if (Math.hypot(homes[i][0] - homes[j][0], homes[i][1] - homes[j][1]) < 260)
            tooClose.push(homes[i] + ' / ' + homes[j]);
      ok(tooClose.length === 0, '…and no two of them overlap', tooClose[0] || 'all clear');
      /* ⛑ AND THEY ARE ON THE MINIMAP. */
      const mapSrc = fs.readFileSync(GDF('map.gd'), 'utf8');
      const jrnSrc = fs.readFileSync(GDF('journal.gd'), 'utf8');
      ok(/add_to_group\("town_home"\)/.test(town2) && /is_in_group\("town_home"\)/.test(mapSrc)
        && /for h in TownMap\.homes:/.test(jrnSrc),
        '…and every one of them is drawn on the map, unnamed');
      const fixes = /for spot in \[([\s\S]*?)\]:/.exec(town2);
      ok(fixes && !/Vector2\(-400\.0, -100\.0\), "flowers"/.test(fixes[1])
        && (fixes[1].match(/(TABLES_AT|ACADEMY_AT) \+ Vector2\([^)]*\), "flowers"/g) || []).length === 4,
        '…and all four flower beds are placed off the building they belong to',
        'they flank the Academy\'s path and the grove, and they move when either does');

      /* ══ 16g · YOU CANNOT WALK ON WATER, AND THE CORNERS ARE FENCED ══ */
      /* his: "make it so user can not walk on water" */
      const r4 = (name) => {
        const m = new RegExp('const ' + name + ' := Rect2\\(' +
          '(-?[\\d.]+), (-?[\\d.]+), (-?[\\d.]+), (-?[\\d.]+)\\)').exec(town2);
        return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null;
      };
      const inR = (r, x, y) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
      const water = r4('WATER_RECT'), jetty = r4('JETTY');
      const dm = /func _deck\(\) -> Rect2:\s*\n\s*return Rect2\(SEA_AT\.x - ([\d.]+), SEA_AT\.y - ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(town2);
      const sea = /const SEA_AT := Vector2\(([\d.]+), ([\d.]+)\)/.exec(town2);
      const deck = dm && sea
        ? { x: +sea[1] - +dm[1], y: +sea[2] - +dm[2], w: +dm[3], h: +dm[4] } : null;
      const blocks = [...(/const WATER_BLOCK := \[([\s\S]*?)\n\]/.exec(town2) || [0, ''])[1]
        .matchAll(/Rect2\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/g)]
        .map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
      ok(water && jetty && deck && blocks.length >= 4,
        'the sea, the dock, the jetty and the blockers all read off the file',
        blocks.length + ' blockers');
      let wet = 0, dry = 0;
      if (water && deck && jetty && blocks.length) {
        for (let x = water.x + 10; x < water.x + water.w; x += 20)
          for (let y = water.y + 10; y < water.y + water.h; y += 20) {
            const walkable = inR(deck, x, y) || inR(jetty, x, y);
            const blocked = blocks.some((b) => inR(b, x, y));
            if (!walkable && !blocked) wet++;          // open sea you could walk onto
            if (walkable && blocked) dry++;            // dock or jetty walled off
          }
      }
      ok(wet === 0, '…and not one square of open water is walkable', wet + ' unblocked samples');
      ok(dry === 0, '…while every plank of the dock and the jetty still is',
        dry + ' blocked samples on the dock  (⚠ block the jetty and Shogi Island is unreachable)');
      /* ⚠ AND THE ROWBOAT HAS TO BE ON A PLANK. */
      const rb = /boat\.position = Vector2\(([\d.]+), ([\d.]+)\)/.exec(town2);
      ok(rb && (inR(jetty, +rb[1], +rb[2]) || inR(deck, +rb[1], +rb[2])),
        '…and the rowboat is standing on one of them', rb ? rb[1] + ',' + rb[2] : '?');
      /* ⚠⚠ A FENCE OVER A DOOR IS A DOOR NOBODY CAN REACH, and nothing else would notice. */
      const fenced = [...(/const FENCED := \[([\s\S]*?)\n\]/.exec(town2) || [0, ''])[1]
        .matchAll(/Rect2\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/g)]
        .map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
      /* the north-west corner is the woods since 2026-10-23, a window of its own */
      ok(fenced.length === 2, 'two corners are fenced off', fenced.length + ' rects');
      const named = {};
      for (const m of town2.matchAll(/const ([A-Z_]+_AT) := Vector2\((-?[\d.]+), (-?[\d.]+)\)/g))
        named[m[1]] = [+m[2], +m[3]];
      const walled = Object.keys(named).filter((k) => fenced.some((f) => inR(f, named[k][0], named[k][1])));
      ok(walled.length === 0, '…and not one of them is standing on a place',
        walled.join(', ') || Object.keys(named).length + ' places checked, all outside');
      ok(/func _draw_fences\(pr: Rect2\) -> void:/.test(town2)
        && /_draw_fences\(pr\)/.test(fnGd(town2, '_draw')),
        '…and the fence is DRAWN, because an invisible wall is a bug you cannot report',
        '⚠ it takes the window rect now — a corner nobody can reach is not drawn');
      /* ⛑⛑ AND NOTHING STANDS ON THE LINE IT DRAWS — 2026-09-24. The check above asks whether a
         place is INSIDE a fenced rect; this asks whether anything is ON its edge, which is where
         the rails and the posts actually go. A lot at (-700, 760) had its bottom at y 823 and the
         south-west fence runs along y 820: the rails went through the house and had done for days.
         ⚠⚠ NOBODY SAW IT WHILE THE FENCE WAS THREE UNITS WIDE AND THE COLOR OF THE SAND. Making a
         thing visible makes what it overlaps visible too. [[one-fix-every-instance]] */
      const lotsF = [...town2.slice(town2.indexOf('func _furnish_neighbors'),
        town2.indexOf('func _furnish_trees')).matchAll(/Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
        .map((m) => [+m[1], +m[2]]);
      /* the two inside edges of each corner — the same six lines _draw_fences() walks */
      const lines = [];
      for (const f of fenced) {
        lines.push({ x0: f.x, x1: f.x + f.w, y0: f.y, y1: f.y });
        lines.push({ x0: f.x + f.w, x1: f.x + f.w, y0: f.y, y1: f.y + f.h });
        lines.push({ x0: f.x, x1: f.x, y0: f.y, y1: f.y + f.h });
      }
      /* a checker is 230 across and about 126 tall on screen; the posts stand 46 above the line */
      const straddle = lotsF.filter(([x, y]) => lines.some((L) =>
        Math.max(L.x0, L.x1) >= x - 115 && Math.min(L.x0, L.x1) <= x + 115
        && Math.max(L.y0, L.y1) >= y - 63 - 46 && Math.min(L.y0, L.y1) <= y + 63));
      ok(straddle.length === 0, '…and not one house is standing on a fence line',
        straddle.map((p) => p.join(',')).join(' · ') || lotsF.length + ' lots against '
          + lines.length + ' fence lines, all clear');

      /* ══ 16h · THERE IS A WAY BACK FROM THE GAMES THE TOWN OPENS ══ */
      /* his: "Make it so sky run and mine depths, you have the option to return to Game like we did with the puzzles." */
      /* ⛑ The Arcade's cabinets carried the flag until 2026-10-03; the rings carry it now. */
      ok(/url = str\(GAMES\[game\]\["url"\]\) \+ "\?town=1"/.test(rings),
        'every ring tells the page where you came from');
      for (const [slug, file] of [['sky-run', 'pjcc_sky_run.html'],
                                  ['sand-mine-depths', 'pjcc_sandmine.html'],
                                  ['dungeon', 'pjcc_princess_dungeon.html']]) {
        const wrap = fs.readFileSync(path.join(ROOT, 'games', slug, 'index.html'), 'utf8');
        ok(new RegExp('src="[^"]*' + file).test(wrap),
          '   /games/' + slug + '/ frames ' + file);
        const page = fs.readFileSync(path.join(ROOT, 'assets/games', file), 'utf8');
        ok(/function fromTown\(\)/.test(page) && /window\.parent\.location\.search/.test(page),
          '   …and it reads the flag off the WRAPPER as well as off itself');
        ok(/id="town-btn"/.test(page) && /wireTownButton\('town-btn'\)/.test(page)
          && /class="[^"]*\bhidden\b[^"]*" id="town-btn"/.test(page),
          '   …and the end card grows a TOWN button, hidden unless you came from there');
        ok(/w\.location\.href = '\/games\/checker-town\/'/.test(page),
          '   …which walks back when no script is allowed to close the tab');
        /* ⚠ Sand Mine Depths lost its town door with the Arcade; its page keeps the button. */
        if (slug !== 'sand-mine-depths')
          ok(new RegExp('^\\t"' + slug + '": \\{ "name": ', 'm').test(rings),
            '   …and a ring in the town opens it');
      }

      /* ══ 16c · THE LANDSCAPE IS SAND, AND GREEN MEANS SOMETHING ══ */
      /* his: "make the entire landscape mostly sand, then add some green by the park tables, and then put the river/sea past THAT, where the boat to shogi island is." */
      const bare = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      const grd = /const GROUND := Color\("([0-9a-f]{6})"\)/.exec(town2);
      ok(grd && grd[1] !== '22301f',
        'the ground is sand, not the green it was', grd && ('#' + grd[1]));
      /* ⚠ AND IT IS STILL DARK ENOUGH TO STAND ON. */
      const lum = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
        .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
      ok(grd && lum(grd[1]) < 0.22,
        '…and dark enough that a person still reads on it', grd && lum(grd[1]).toFixed(3));
      /* ⚠⚠ SAND IS THE WORKED GROUND NOW, NOT THE GROUND. */
      const snd = /const SAND := Color\("([0-9a-f]{6})"\)/.exec(town2);
      ok(snd && grd && Math.abs(lum(snd[1]) - lum(grd[1])) > 0.04,
        '…and the worked sand still reads apart from the desert it sits on',
        snd && grd && (lum(grd[1]).toFixed(3) + ' vs ' + lum(snd[1]).toFixed(3)));
      /* ⭐ TWO GREENS, AND THEY ARE THE PAVILION'S OWN. */
      ok((town2.match(/_draw_green\(/g) || []).length === 3
        && /Pavilion\.GRASS_A/.test(town2) && /Pavilion\.GRASS_B/.test(town2)
        && !/Color\("2[0-9a-f]3[0-9a-f]1f"\)/.test(town2),
        'exactly TWO green places, both painted from the Pavilion\'s own grass',
        '⚠ a third patch of green costs the other two');
      ok(/const SHORE := Rect2\([\d.]+, [\d.]+, WATER_RECT\.end\.x - [\d.]+,\s*\n\s*WATER_RECT\.position\.y - [\d.]+ \+ 4\.0\)/.test(town2),
        '…and the river\'s green strip is DERIVED from the water, not typed beside it');
      /* ⭐ ONE RAGGED EDGE FOR ALL FOUR PATCHES. */
      ok(/func _draw_fringe\(area: Rect2, col: Color, seed_: int, skip_x: float = -1\.0\)/.test(town2)
        && /_draw_fringe\(SAND_RECT, SAND, \d+\)/.test(town2)
        && /_draw_fringe\(YARD, SAND, \d+, TRAIL_X\)/.test(town2)
        && /_draw_fringe\(area, Pavilion\.GRASS_A, seed_\)/.test(town2),
        '…and every patch that is not the ground ends in the same ragged edge',
        'the camp, the Assembly\'s pad and both green places, from one function');
      /* ⚠ NOTHING ON THIS GROUND IS RANDOM: it redraws on every resize. */
      const ground = town2.slice(town2.indexOf('func _draw() -> void:'),
        town2.indexOf('func _draw_board'));
      ok(!/randf|randi|RandomNumberGenerator/.test(bare(ground)),
        '…and not one grain of it is random  (the ground redraws on every resize)');

      /* ══ 16d · THE DOGS LIVE BY THE CHECKERS ══ */
      /* his: "Move Crockett and Argus to be around the checker houses." */
      ok(/func _furnish_dogs\(\) -> void:/.test(town2)
        && !/_add_challenger\("(Milo|Crockett|Argus)", "[a-z]+", \d+, "[a-z]", CAMP_AT/.test(town2),
        'Milo and Argus are off the Sand Mine camp');
      const dogs = town2.slice(town2.indexOf('func _furnish_dogs'),
        town2.indexOf('func _furnish_tables'));
      ok(/MAX_HOME_AT \+/.test(dogs) && /HOME_AT \+/.test(dogs),
        '…and both are placed off the two checkers, so moving a house moves its dog');
      /* ⚠ A DOG STANDING ON THE LANE IS A DOG IN THE ONLY ROAD TO TWO FRONT DOORS. */
      const lane = [...dogs.matchAll(/HOME_AT \+ Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
        .map((m) => +m[2]).filter((dy) => Math.abs(dy) < 34.0);
      ok(lane.length === 0, '…and neither of them is standing in it',
        lane.length ? lane.join(', ') + ' is inside ±34 of the lane' : 'both clear');

      /* ══ 16b · THE ASSEMBLY IS A SHACK, AND ONE CRANE PUT IT UP ══ */
      /* his: "[it] should be more of a shack than a house — something that members of checker town, which is mostly sand … could conceivably build with basic construction tools, maybe ONE crane." */
      ok(/class AssemblyShack extends TownDoor/.test(town2)
        && /var hall := AssemblyShack\.new\(\)/.test(town2),
        'the Assembly is a shack — its own subclass, like the other bespoke fronts',
        '⚠ a wider TownDoor would have repainted every cottage on the map');
      /* ⚠⚠ THE ONE THING THE REPAINT MUST NOT TOUCH. */
      const shack = town2.slice(town2.indexOf('class AssemblyShack'),
        town2.indexOf('class BuildCrane'));
      ok(/_draw_windows\(half\)/.test(shack) && !/board_cell|ROSTER/.test(shack),
        '…and it asks TownDoor for the sixteen windows rather than numbering its own',
        '⚠⚠ the window a square lights is decided in one place and this is not it');
      ok(/hall\.board_face = true/.test(town2) && /hall\.lit_windows = GameState\.board\.army/.test(town2),
        '…so the board is still readable from the road');
      /* ⚠ THE ROOF IS TALLER THAN THE GABLE TownDoor ALLOWS FOR. */
      const foot = shack.slice(shack.indexOf('func footprint'), shack.indexOf('func speech_top'));
      ok(/-half\.y - RISE - EAVE,/.test(foot) && /size\.y \+ RISE \+ EAVE/.test(foot),
        '…and the lean-to is solid to its high corner, not to the flat 52 of a gable');
      ok((town2.match(/BuildCrane\.new\(\)/g) || []).length === 1
        && /const CRANE_AT :=/.test(town2),
        'ONE crane, and it is still standing on the pad', 'his word, and the count is the point');
      /* ⚠ SALTED, NEVER randf(). */
      const yardSrc = town2.slice(town2.indexOf('func _draw_yard'),
        town2.indexOf('func _draw_board'));
      for (const [name, src] of [['the shack', shack], ['the yard', yardSrc]]) {
        ok(!/randf|randi|RandomNumberGenerator/.test(bare(src)),
          '…nothing in ' + name + ' is random  (it redraws on every resize)');
      }
      /* ⚠⚠ THE YARD IS AN AREA, NOT A ROAD. */
      ok(/{ "rect": YARD, "color": SAND }/.test(town2),
        '…and the yard is on the minimap, so the haul road does not end in grass');
      ok([...stair.matchAll(/"\/games\/[^"]+"/g)].length === 0 && (stair.match(/FloorDoor\.new\(\)/g) || []).length === 1
        && /var no := GameState\.challenge\.sit_tower\(idx, Tuning\.now\(\)\.game_cost\)/.test(stair),
        '…with exactly ONE door in it, and a press sits you down at the town\'s table with that floor\'s player, never the site\'s page',
        'the site\'s Gauntlet is behind his key (12-09), and off the web there is no site');
      /* ⭐⭐ THE TEN ARE THE GAUNTLET'S TEN, derived from the game itself, both ways. */
      const GAUNT = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_gauntlet.html'), 'utf8');
      const realFloors = [...GAUNT.matchAll(/\{ name:'([^']+)',[^\n]*?elo:(\d+),(\s*secret:true)?/g)]
        .map((m) => ({ who: m[1], elo: +m[2], secret: !!m[3] }));
      const publicFloors = realFloors.filter((f) => !f.secret);
      const drawn = [...stair.matchAll(/\{ "who": "([^"]+)",\s*"elo": (\d+) \}/g)]
        .map((m) => ({ who: m[1], elo: +m[2] }));
      ok(publicFloors.length === 10 && realFloors.length === 13,
        'the Gauntlet still has ten public floors and three secret ones',
        publicFloors.length + ' public, ' + (realFloors.length - publicFloors.length) + ' secret');
      ok(JSON.stringify(drawn) === JSON.stringify(publicFloors.map((f) => ({ who: f.who, elo: f.elo }))),
        '…and the stairwell draws exactly those ten, in order, with their real ratings',
        drawn.length + ' landings');
      /* ⚠⚠ the secret floors must NOT be in here. */
      const secretNames = realFloors.filter((f) => f.secret).map((f) => f.who);
      ok(secretNames.length > 0 && !secretNames.some((n) => stair.includes(n)),
        '…and NONE of the secret ones  [[gauntlet-secret-floors]]',
        secretNames.join(' · '));
      ok(/player\.add_child\(lamp\)/.test(stair) && /CanvasModulate\.new\(\)/.test(stair),
        '⭐ you carry the light up a dark stairwell — the lighting IS the fog of war');
      ok(/\.enabled = i < _cleared/.test(stair),
        '…and a landing is lit only if you have cleared it');
      ok(/_known = idx <= got or \(_slot >= 0 and idx \+ 1 == _need\)/.test(stair),
        '…so a floor you have not reached has no NAME on it either');
      ok(/_slot = GameState\.board\.slot_for_game\(Stairwell\.GAME\)/.test(stair)
        && /_need = GameState\.board\.unlock_need\(_slot\)/.test(stair),
        '…except the one that owes a square, and which floor that is comes off the ROSTER');
      ok(!/idx \+ 1 == 4|_need = 4/.test(stair),
        '…never typed  (⚠ a fourth-floor constant here is a second copy of the price)');
      const gameId = /const GAME := "([a-z-]+)"/.exec(stair);
      ok(gameId && gs.includes('"un": ["' + gameId[1] + '"'),
        '…and the id it asks with is the one the ROSTER pays on', gameId && gameId[1]);
      /* ⭐ narrow floor, wide room — the two rects, the other way round. */
      ok(/world_bounds = WELL/.test(stair) && /camera_bounds = ROOM/.test(stair),
        '⭐ the well you walk in is narrow and the room the camera sees is wide');
      const sRoom = /const ROOM := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(stair);
      ok(sRoom && +sRoom[3] >= 1152,
        '…and wide enough for the window, or the camera pins and shows the gray outside',
        sRoom && sRoom[3] + ' units');
      ok(/_poll\.wait_time = 2\.5/.test(stair) && /func _recheck\(\)/.test(stair),
        'this room polls, because the floor count MOVES THE DOOR');

      /* ══ 17 · THE CLIMB IS A NUMBER THE TOWN CAN READ ══ */
      /* ⚠ SLICED TO THE FUNCTION, never grepped from the whole file. */
      const scoreFn = PROF.slice(PROF.indexOf('PJCC.townScore ='),
        PROF.indexOf('PJCC.townPlayer ='));
      ok(/PJCC\.saveScore\('the-gauntlet',/.test(GAUNT),
        'the Gauntlet banks its climb under the id the ROSTER asks for');
      ok(/PJCC\.saveScore\('the-gauntlet', Object\.keys\(prog\.beaten\)\.length,/.test(GAUNT),
        '…and what it banks is a COUNT OF FLOORS, which is what "climb to the fourth" means',
        '⚠ a rating or a score here and the roster would be comparing 4 against 1250');
      ok(/prog\.beaten\[G\.idx\] = true;/.test(GAUNT)
        && GAUNT.indexOf('prog.beaten[G.idx] = true;') > GAUNT.indexOf('if (playerWon){'),
        '…and a floor only joins that count on a WIN');
      ok(/return PJCC\.localBest\(id\) \|\| 0;/.test(scoreFn)
        && !/gauntlet/.test(scoreFn),
        '…and townScore reads it by the ORDINARY path, with no special case of its own',
        '⚠⚠ a direct read of the game\'s private save would miss the account copy from myStats');
      const need = /"un": \["the-gauntlet", (\d+)\]/.exec(gs);
      ok(need && +need[1] <= publicFloors.length,
        '…so the h-rook is reachable: the roster asks for a floor inside the public ten',
        need && ('floor ' + need[1] + ' of ' + publicFloors.length));

      /* ══ 18 · CAMPAIGN IS THE CAMP'S RING ══ */
      /* his: "move Campaign into Arcade, but locked until half the assembly is lit up." */
      /* ⛑ 2026-09-07:. */
      /* his: "put the campaign on the workbench" */
      /* ⛑ 2026-10-03, his: "Let's put Campaign in one of them - take the arcade completely away". */
      ok(/slug:'marchland'[^\n]*cat:'dev'[^\n]*gate:'nrun'/.test(REG),
        'Campaign files under the WORKBENCH on the site now, behind its own earned gate',
        '⚠ §13 is what keeps its ring here from becoming a link to nothing');
      ok(/func assembly_half\(\) -> bool:\s*\n\s*return army_count\(\) \* 2 >= ROSTER\.size\(\)/.test(gs),
        '⭐ "half the Assembly" is ONE function');
      ok(!/claimable/.test(/func assembly_half[\s\S]{0,200}/.exec(gs)[0]),
        '…counted off the WHOLE roster',
        '⚠ tying it to what is currently winnable makes the lock cheaper every time a character lands');
      {
        const ringCode = bareGd(rings);
        ok(/return _half\(\) and not GameState\.board\.assembly_half\(\)/.test(fnGd(ringCode, 'dark')) && !/army_count\(\) \* 2/.test(ringCode),
          '…and the ring asks it rather than doing the arithmetic again');
        /* ⭐ HIS LOCK CAME OFF (11-11: "make the campaign available on the game in Maxwell's house"): no ring carries it now,
           and putting one back is the field, not code */
        ok(/^\t"marchland": \{ "name": "ChessWild: Campaign", "url": "\/games\/campaign\/", "table": "campaign", "web": true \},/m.test(ringCode)
          && (ringCode.match(/"half": true/g) || []).length === 0 && /bool\(GAMES\[game\]\.get\("half", false\)\)/.test(fnGd(ringCode, '_half')),
          '…and it is off: the Campaign\'s ring is open with no Assembly at all, and a lock is still a field  (⚠ not an `if game ==`)');
        ok(/dark until half the Assembly is lit  \(%d of %d\)/.test(fnGd(ringCode, '_line'))
          && /if dark\(\):\s*\n\s*say\(/.test(fnGd(ringCode, 'interact')),
          '…and a shut ring says its own price AND how far you have got, and a press only says so',
          '⚠ "Locked" alone is a door refusing to say what it wants');
        ok(/TownPortal\.paint\(self, Vector2\.ZERO, size\.x \* 0\.5, dark\(\) or \(GameState\.worlds\.later\(url\) and not _at_table\(\)\)\)/.test(ringCode)
          && /RING_DARK if shut else RING/.test(fnGd(ringCode, 'paint')),
          '…and is painted dark until it opens, and while what it opens is still being built  (a game the town plays at its own table is open off the web)');
        ok(/GameState\.board\.army_changed\.connect\(/.test(fnGd(ringCode, '_ready_extra')),
          '⚠ it lights while you stand at it: a square can fill from another tab');
      }

      /* ══ 19 · NIGHT ══ */
      /* his: "the town after dark is a different town." */
      const clk = fs.readFileSync(GDF('clock.gd'), 'utf8');
      ok(/^class_name TownClock$/m.test(clk), 'there is a clock');
      /* ⚠⚠ THE WALL CLOCK AND THE GAME'S DAY COUNTER ARE DIFFERENT THINGS. */
      const clkCode = clk.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
      ok(!/GameState/.test(clkCode),
        '…and it is the WALL clock — no line of it can see GameState.day',
        '⚠⚠ sleeping in a bed must not make it morning');
      /* ⚠ THE ABSENCE IS THE CHECK. hour() and weekday() both call this. */
      ok(/get_datetime_dict_from_system\(false\)/.test(clk)
        && !/get_datetime_dict_from_system\(true\)/.test(clk),
        '…in LOCAL time, in BOTH readers  (⚠ `true` is UTC: midnight here at four in the afternoon)');
      /* the darkest tint still has to be a town you can cross. */
      const nightTint = /const NIGHT_TINT := Color\(([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(clk);
      ok(nightTint && Math.max(+nightTint[1], +nightTint[2], +nightTint[3]) >= 0.35,
        '…and the darkest tint still leaves a walkable map  [[down-never-stuck]]',
        nightTint && nightTint.slice(1).join(', '));
      ok(/_sky\.color = TownClock\.tint\(\)/.test(town2) && /CanvasModulate\.new\(\)/.test(town2),
        'the map is tinted by the hour');
      ok(/_clock\.wait_time = 60\.0/.test(town2) && /_clock\.timeout\.connect\(_retime\)/.test(town2),
        '…on a minute\'s tick, because the hour arrives while the tab is open');
      ok(/func retime\(\) -> void:/.test(town2) && /n\.call\("retime"\)/.test(town2),
        '…and ONE function tells everything that cares',
        '⚠ three listeners on three timers is three chances to be in a different hour');
      ok(/_light\.enabled = dark(?: and not _broken\(\))?\n/.test(town2),
        'a street lamp is a REAL light after dark and dark in the day');
      /* ⛑⛑ ENABLED, NEVER ENERGY 0 (2026-10-01): six lights sat enabled at energy 0. Outside, under a
         half-GPU load: 455 doubled frames a minute, 47 with them disabled. */
      const noComments = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      const parked = GD_LIST.filter((f) => f.endsWith('.gd')).filter((f) =>
        /\.energy = (?:0(?:\.0)?\s*(?:#|$|if\b)|[^\n#]*\belse 0(?:\.0)?\b)/m
          .test(noComments(fs.readFileSync(GDF(f), 'utf8'))));
      ok(parked.length === 0, '…and no light anywhere is parked at energy 0: a dark light is DISABLED',
        parked.join(' · ') || 'every .gd scanned');
      const retimeFn = fnGd(town2, '_retime');
      ok(/var flip := dark != _dark_was or day != _day_was/.test(retimeFn)
        && /elif flip and n is CanvasItem:/.test(retimeFn) && !/elif n is CanvasItem:/.test(retimeFn),
        '…and the minute tick repaints the map only when dusk, dawn or the day turns over',
        '⛑ every child each minute was a 40 ms frame (2026-10-01)');
      ok(/func _draw_lit\(/.test(door) && /if board_face or not TownClock\.is_dark\(\)/.test(door),
        '…and a building shows a light on — but never the Assembly',
        '⚠ that face already wears sixteen windows that MEAN something');

      /* ══ 20 · THE DOG ══ */
      /* his: "the dog is in the town — she follows you, and she finds things." */
      const dog = fs.readFileSync(GDF('dog.gd'), 'utf8');
      ok(/^class_name TownDog$/m.test(dog) && /extends TownChallenger/.test(dog),
        'the dog is a CHALLENGER with legs, not a new kind of thing');
      /* ⚠⚠ NO CHARACTER WAS INVENTED, and this is the check that says so. */
      const FTD = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_space_run.html'), 'utf8');
      const pmd = fs.readFileSync(path.join(ROOT, '_characters/princess.md'), 'utf8');
      ok(/function updatePrincess\(/.test(FTD) && /a dog who can learn/.test(pmd)
        && /static func princess\(\) -> TownDog:\s*\n\s*return TownDog\.of\("Princess"\)/.test(dog),
        '…and she is PRINCESS, because Follow the Dog is her game',
        '⚑ Milo is the other dog and his file says "always around" — one word moves it');
      /* ⚠⚠ ANCHORED TO THE END OF THE LINE. */
      ok(/"Princess": \{ "key": "princess", "elo": 2100/.test(dog) && /dog\.away_chance = 0\.0(?!\d)/.test(dog),
        '…keeping her seat, and never randomly missing  (a companion who vanishes reads as a bug)');
      ok(/_follow = GameState\.people\.hearts_for\(who\) > 0/.test(dog),
        '…and she does not follow a stranger');
      /* ⛑⛑ AND SHE IS THE ONLY ONE WHO FOLLOWS (2026-09-24). */
      ok(/_follow = GameState\.people\.hearts_for\(who\) > 0 and not at_home and companion/.test(dog)
         && /if not companion:\s*\n\s*return super\(\)/.test(fnGd(dog, 'menu'))
         && /"companion": true/.test(dog) && (dog.match(/"companion": false/g) || []).length === 2,
        '…and she is the ONLY one who does  (the other two are dogs with her legs and none of her job)');
      ok(/npc\.away\(\)/.test(dog) && /GameState\.board\.claimable\(\)/.test(dog)
        && /GameState\.challenge\.island_open/.test(dog)
        && !['_find', '_who_is_out', '_first_owed'].some((f) => /rand/.test(fnGd(dog, f))),
        '⭐ every word she says is TRUE — who is out, what is owed, whether the boat is yours',
        '⚠ a companion who says "I smell something" and means nothing is one you stop asking');
      ok(/func away\(\) -> bool:/.test(npc),
        '…asked of the person, so she keeps no second copy of a roll salted by the day');
      ok(!/ChessArt/.test(dog),
        '…and she is DRAWN as a dog, not as her bench glyph over a nameplate');

      /* ══ 21 · THE PIECES TALK ══ */
      const says = [...roster.matchAll(/"say": "/g)].length;
      const whos = [...roster.matchAll(/"who": "/g)].length;
      ok(says === whos && whos === 16,
        'all sixteen squares carry the line their piece says', says + ' of ' + whos);
      ok(/func square_says\(slot: int\) -> String:/.test(gs) && /not has_slot\(slot\)/.test(gs),
        '…and an UNWON square says nothing  (nobody has lost it yet)');
      /* ⚠ IT IS A CELL AND NOT A SQUARE SINCE 09-05 (off-the-wall #3). */
      ok(/class Cell extends Interactable/.test(hall) && /sq\.f = f/.test(hall),
        'one mouth per square, standing where the piece stands');
      ok(/monitoring = slot >= 0 or legal/.test(hall),
        '…switched OFF unless something is on it OR you may legally move there',
        'forty-odd live cells take the prompt off the Lectern, and forty that offer a move '
        + 'and then refuse it are worse');
      ok(!/func _draw\(\)/.test(hall.slice(hall.indexOf('class Cell'),
                                           hall.indexOf('class Lectern'))),
        '…and it draws NOTHING — the room paints the board in one pass over the roster');

      /* ══ 22 · THE ROAD WEST ══ */
      /* his: "5 (but make it West instead of North)" */
      ok(/class CityGate extends TownDoor/.test(town2) && /url = GameState\.town\.CHESS_CITY_URL/.test(town2)
        && /const CHESS_CITY_URL := "\/games\/chess-city\/"/.test(gs),
        'the road west ends at a gate onto Chess City');
      ok(/if not GameState\.challenge\.ceo_beaten:[\s\S]{0,120}Barred from the other side/.test(town2),
        '…barred until the far chair is taken, and it SAYS what would open it',
        '⚠ "Locked for now" is a door refusing to name its own price');
      /* ⛑ the map grew and one loop had the old corners typed into it. */
      const gRect = /const GROUND_RECT := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/
        .exec(town2);
      const gateX = /const GATE_AT := Vector2\((-?[\d.]+),/.exec(town2);
      ok(gRect && gateX && +gateX[1] - 120 > +gRect[1],
        '…and the map reaches past it, so the gate is not standing in the edge',
        gateX && ('gate at ' + gateX[1] + ', edge at ' + gRect[1]));
      ok(/while x <= box\.end\.x:/.test(town2) && !/while x <= 1120\.0:/.test(town2)
        && /GROUND_RECT\.intersection\(pr\)/.test(town2),
        '…and the grid is drawn off the RECT, not off four typed corners',
        '⛑ it had -1120 in it and would have stopped 280 units short of the new edge');

      /* ══ 23 · THE VISITOR ON A REAL DAY ══ */
      /* his: "6 (make it Auston)" */
      ok(/@export var away_days: Array\[int\] = \[\]/.test(npc)
        && /if not away_days\.is_empty\(\):[\s\S]{0,80}TownClock\.weekday\(\)/.test(npc),
        'somebody can be out on a REAL weekday');
      ok(/auston\.away_chance = 0\.0(?!\d)/.test(town2) && /auston\.away_days = \[2, 4\]/.test(town2),
        '…and the calendar REPLACES the dice for her, it does not add to it',
        '⚠ two rules deciding whether she is here is a bug you cannot tell from a feature');
      ok(/auston\.gift_day = 0/.test(town2) && /It's %s\. Anything for me\?/.test(npc),
        '…and on her day the row says WHOSE day it is');
      /* ⚠⚠ A REAL DATE, NOT `day` — the whole point is that it is actually Sunday. */
      ok(/func take_gift\(\) -> String:/.test(gs) && /last_gift = GameState\.today\(\)/.test(gs)
        && /Time\.get_date_string_from_system\(false\)/.test(gs),
        '…stamped with the real DATE, so it is once a week and not once a sleep');
      ok(/if str\(d\.get\("last_gift", ""\)\) > people\.last_gift:/.test(gs),
        '…and the LATER date wins on a merge, or every device hands out its own copy');
      ok(/func recheck_attendance\(\) -> void:/.test(npc)
        && /n\.call\("recheck_attendance"\)/.test(town2),
        '…and midnight arriving with the tab open moves her');

      /* ══ 24 · THE STALL, AND THE BOARD YOU LEAVE A MOVE ON ══ */
      /* his: "7 (just use ore as currency for now)" */
      /* ⛑ THE STALL IS PARKED 2026-09-30, his: "Remove the hat shop for now". The shop left the
         square; the hats you own stay saved and synced, so it can come back with nothing lost. */
      ok(!/class Stall extends Interactable:/.test(town2) && !/Stall\.new\(\)/.test(town2)
        && !/"a": "Hats"/.test(fs.readFileSync(GDF('journal.gd'), 'utf8')),
        '⛑ the hat stall is parked: gone from the square, and the journal stops counting hats you cannot get');
      ok(/const HATS := \[/.test(gs) && /GameState\.people\.SCOUT_ORE/.test(fs.readFileSync(GDF('market.gd'), 'utf8')),
        '…the hats stay on the books, and ore still buys something (the Scorebooks)');
      /* ⚠ THE JOURNAL IS NOT ON THIS LIST AND MUST NOT BE ADDED TO IT. */
      const wearers = ['player.gd'];
      const readsHat = GD_LIST.filter((f) => f.endsWith('.gd'))
        .filter((f) => !wearers.includes(f) && f !== 'game_state.gd')
        .filter((f) => /GameState\.body\.hat\b/.test(fs.readFileSync(GDF(f), 'utf8')));
      ok(readsHat.length === 0,
        '…and NOTHING reads what you are wearing except the two things that draw it',
        readsHat.join(' ') || 'cosmetic only');
      ok(/func buy_hat\(/.test(gs) && /func wear_hat\(/.test(gs),
        'buying and wearing are two verbs');
      ok(/for k in \(d\.get\("hats", \{\}\) as Dictionary\):/.test(gs)
        && /if body\.hat == "" and str\(d\.get\("hat", ""\)\) != ""/.test(gs),
        '…and they SYNC differently: owning is a union, wearing is a preference',
        '⚠⚠ a union on the worn hat puts it back on every time you take it off');
      /* ⛑ THE BOARD BY THE ROAD CAME OFF 2026-09-23. */
      /* his: "Remove the Board by the Road, since we have actual park tables now" */
      ok(!/PostBoard/.test(town2),
        'the board by the road is gone, class and all',
        'the Park Tables are on the map now; it was a second door onto the same page');

      /* ══ 25 · THE JOURNAL ══ */
      /* his: "sixteen squares, sixteen different prices, and no single place that lists them." */
      const jrn = fs.readFileSync(GDF('journal.gd'), 'utf8');
      const pad = fs.readFileSync(GDF('touch_pad.gd'), 'utf8');
      ok(/^class_name TownJournal$/m.test(jrn), 'there is a journal');
      ok(/_journal = TownJournal\.new\(\)/.test(zone) && /add_child\(_journal\)/.test(zone),
        '…and every room builds one  (the board is the same board from any room)',
        '⚠ in zone.gd, not in town.gd — a panel you can open in one building you look at once');
      ok(/k\.keycode == KEY_J/.test(jrn), '…J opens it');
      ok(/func _journal_tab\(\) -> Control:/.test(zone) && /b\.text = "Journal"/.test(zone),
        '…and so does a tab in the corner, because he is on a phone',
        '[[hover-is-three-inputs]]');
      {
        /* 44px, measured off the offsets rather than trusted. */
        const top = /b\.offset_top = ([\d.]+)/.exec(zone);
        const bot = /b\.offset_bottom = ([\d.]+)/.exec(zone);
        ok(top && bot && (parseFloat(bot[1]) - parseFloat(top[1])) >= 44,
          '…and the tab is a real tap target',
          top && bot ? (parseFloat(bot[1]) - parseFloat(top[1])) + 'px tall' : 'no offsets');
        ok(/b\.anchor_right = 1\.0/.test(zone) && !/b\.position = /.test(zone),
          '…anchored, not positioned  (⚠ a Control position under a moved anchor is off-screen on every phone but mine)');
      }
      ok(/if k\.keycode == KEY_J and not _talking\(\)/.test(jrn),
        '…and it will not open over a conversation  (two things listening for 1-4 at once)');
      ok(/TownZone\.covered\(get_tree\(\)\)/.test(player) && /TownZone\.covered\(get_tree\(\)\)/.test(pad)
        && /TownJournal\.is_open\(t\)/.test(fnGd(zone, 'covered')),
        '…the player and the pad both stand down while it is up');
      ok(/func is_open\(t: SceneTree\) -> bool:/.test(jrn),
        '…and they ask ONE function, not two copies of the flag');
      {
        const rows = jrn.slice(jrn.indexOf('func _board_rows'), jrn.indexOf('func _progress'));
        const hits = (rows.match(/holder_at/g) || []).length;
        ok(hits === 1 && /if won:\s*\n\s*row\["b"\] = GameState\.board\.holder_at\(i\)/.test(rows),
          '⭐ an unwon square still names NOBODY  (⚠⚠ do not "fix" this — [[removed-not-forgotten]])',
          hits + ' mention(s) of holder_at in the board tab');
        ok(/somebody in this town/.test(rows),
          '…it says a person is behind it without saying which person');
      }
      ok(/GameState\.board\.unlock_say\(i\)/.test(jrn) && /row\["c"\] = _progress\(i\)/.test(jrn),
        '…and it prints the PRICE, which is the half of #2 nothing else showed');
      ok(/return "of %d" % need/.test(jrn) && /return "%d \/ %d"/.test(jrn),
        '⚠ an unknown score prints "of 20", never "0 / 20"',
        'off the site there is nothing to ask, and 0 is a different claim');
      ok(!/ScrollContainer/.test(jrn) && /clampf\(\(_body\.size\.y - 26\.0 \* k\) \/ float\(rows\.size\(\)\)/.test(jrn),
        '⚠⚠ NOTHING SCROLLS — the pitch shrinks instead',
        'the town is an iframe and a drag inside it belongs to the page [[mobile-window-slide]]');
      ok(/_journal\.shown\.connect/.test(zone) && /_hud\.visible = not on/.test(zone),
        '…and the HUD stands down, or "Day 1 · Energy" prints through the title');

      ok(/func site_scores\(ids: Array\) -> Dictionary:/.test(gs),
        'the site is asked for many scores in ONE crossing');
      ok((gs.match(/P\.townScore\(/g) || []).length === 1,
        '…and there is exactly one copy of that JavaScript in the whole project',
        'there were two before today and the journal would have been the third');
      ok(/if ids\.is_empty\(\) or not OS\.has_feature\("web"\):\s*\n\s*return \{\}/.test(gs),
        '…{} means NOT ASKED, which is not the same answer as zero');
      ok(/return int\(site_scores\(\[id\]\)\.get\(id, 0\)\)/.test(gs),
        '…and the single-score read goes through the same door');
      ok(/func game_at\(slot: int\) -> String:/.test(gs)
        && /return str\(\(r\["un"\] as Array\)\[0\]\) if r\.has\("un"\) else ""/.test(gs),
        '…the journal and slot_for_game read the SAME field, in opposite directions');

      /* ══ 26 · THE GAME THAT WON THE SQUARE ══ */
      ok(/var GAMES_KEY = 'pjcc\.pt\.games\.v1'/.test(PT), 'Park Tables banks a finished game');
      {
        const bank = fn(PT, 'bankGame');
        ok(/isStudy\(st\)/.test(bank), '…never a study  (it won no square, so it is nobody\u2019s record)');
        ok(/!botWon\(st\)/.test(bank) && /tierEarned\(st\) !== 'full'/.test(bank),
          '…and only a CLEAN WIN, which is exactly what a square costs');
        ok(/all\[st\.bot\] = \{ moves: st\.moves/.test(bank),
          '…one per regular, keyed by who you beat');
      }
      ok(/markLast\(st\);\s*\n\s*bankGame\(st\);/.test(PT),
        '…and botFinishAs calls it on every ending');
      ok(/PJCC\.townGame = function \(key\)/.test(PROF) && /pjcc\.pt\.games\.v1/.test(PROF),
        'the site will hand the town that game');
      ok(/func has_replay\(key: String\) -> bool:/.test(gs) && /P\.townGame/.test(gs),
        '…and the town asks rather than storing one');
      ok(/const REPLAY_URL := "\/games\/park-tables\/\?replay="/.test(gs),
        '…and opens the room that can draw it');
      {
        /* ⛑ THE DOOR MOVED 2026-09-09. */
        const sq = hall.slice(hall.indexOf('class Lectern extends Interactable'));
        ok(/if key != "" and GameState\.challenge\.has_replay\(key\):/.test(sq),
          '…a square won off the rest of the site offers no game back',
          '⚠ the row is ABSENT, not grayed — there was never a game at this board');
        ok(/GameState\.challenge\.watch_replay\(GameState\.board\.key_at\(_watch\)\)/.test(sq),
          '…and the one that was, does');
      }
      ok(/function askedForReplay/.test(PT) && /if \(rep\) showReplay\(rep\)/.test(PT),
        'Park Tables answers ?replay=');
      {
        const show = fn(PT, 'showReplay');
        const cut = show.indexOf('replaceState');
        ok(cut > 0 && cut < show.indexOf('PJCCReview'),
          '…and strips the parameter BEFORE opening anything',
          '⚠ route() can run twice on one load and would stack two overlays');
        ok(/PJCCReview/.test(show) && /PJCCAnalysis/.test(show),
          '…on the review board, falling back to the analysis board');
      }

      /* ══ 27 · SIX HEARTS BUYS A POSITION ══ */
      const STUD = require(path.join(ROOT, 'assets/js/pjcc-studies.js'));
      {
        const ids = STUD.all().map((r) => r.id).sort();
        const gdIds = [];
        const block = gs.slice(gs.indexOf('const STUDIES := ['), gs.indexOf('\nvar positions'));
        let m, re = /"id": "([a-z]+)"/g;
        while ((m = re.exec(block))) gdIds.push(m[1]);
        gdIds.sort();
        ok(ids.length === 7 && gdIds.join(',') === ids.join(','),
          '⭐⭐ the town names the same seven studies the site sets up',
          gdIds.join(',') + '  vs  ' + ids.join(','));
        /* ⚑ REVERSED 2026-10-26 (his: "Start with number 10", Route B): the town plays the position itself now, so
           it holds a copy of each, and the copy is held to this file field for field. */
        /* ⚠ THE STUDIES' BLOCK ONLY: another table's "id" first would carry the first study's fields off with it */
        const blockS = gs.slice(gs.indexOf('const STUDIES := ['), gs.indexOf('\n]', gs.indexOf('const STUDIES := [')));
        const rowsS = [...blockS.matchAll(/"id": "(\w+)",[\s\S]*?"side": "(\w)", "goal": "(\w+)", "fen": "([^"]+)"/g)];
        ok(rowsS.length === STUD.all().length
           && STUD.all().every((r) => rowsS.some((g) => g[1] === r.id && g[2] === r.side && g[3] === r.goal && g[4] === r.fen)),
          '⚠⚠ and the town\'s copy of every position is the site\'s, field for field: the board, the side, the goal',
          rowsS.length + ' town rows');
        const js = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-studies.js'), 'utf8');
        ok(!/who:|ask:|ore:/.test(js) && !/crockett|maxwell|robert/.test(js),
          '…and the site half names nobody: the ids are the joint');
      }
      {
        /* ⚠⚠ EVERY POSITION IS PROVED WITH THE PERFT-VERIFIED REFEREE. */
        const CH = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
        const WANT = { lucena: 'KRP|kr', philidor: 'KR|krp', ladder: 'KRR|k',
                       backrank: 'KR|krppp', qvp: 'KQ|kp', rookmate: 'KR|k',
                       bishops: 'KBB|k' };
        let bad = [];
        for (const r of STUD.all()) {
          let S = null;
          try { S = CH.parseFEN(r.fen); } catch (e) { bad.push(r.id + ':parse'); continue; }
          const tally = {};
          for (const p of S.b) if (p) tally[p] = (tally[p] || 0) + 1;
          const mat = 'K' + 'QRBNP'.split('').map((p) => p.repeat(tally[p] || 0)).join('') +
                      '|k' + 'qrbnp'.split('').map((p) => p.repeat(tally[p] || 0)).join('');
          if (S.turn !== r.side) bad.push(r.id + ':turn');
          if (CH.legalMoves(S).length === 0) bad.push(r.id + ':nomoves');
          if (CH.gameResult(S, 1)) bad.push(r.id + ':over');
          if (CH.inCheck(S, S.turn === 'w' ? 'b' : 'w')) bad.push(r.id + ':illegal');
          if (mat !== WANT[r.id]) bad.push(r.id + ':' + mat);
        }
        ok(bad.length === 0,
          '⭐⭐ every study position is legal, live, the right side to move, and the material it claims',
          bad.length ? bad.join(' ') : 'all seven');
        ok(STUD.get('qvp').fen.indexOf('3p4') > 0,
          '⚠ the queen study uses a d-PAWN  (queen against a rook or bishop pawn on the seventh is a DRAW)');
      }
      ok(/GameState\.people\.hearts_for\(who\) < GameState\.people\.HEART_CAP/.test(gs),
        '…offered at six hearts, which is the number the card actually shows you reaching');
      ok(/positions\.has\(str\(row\["id"\]\)\)/.test(gs), '…and only until you have beaten it');
      {
        const sit = gs.slice(gs.indexOf('func sit_study'), gs.indexOf('func win_study'));
        ok(!/spend\(/.test(sit),
          '⚠ FREE — six hearts is the price and it took a dozen games to pay');
        ok(/"pos": str\(row\["id"\]\)/.test(sit) && /table_wanted\.emit\(\)/.test(sit),
          '…and the errand names the position, and the table in the town sets it');
      }
      {
        const tl = fn(PROF, 'townLast');
        ok(/String\(r\.pos \|\| ''\) !== String\(pos \|\| ''\)/.test(tl),
          '⭐⭐ the site will not answer a game with a study, or a study with a game');
        const tr = PROF.slice(PROF.indexOf('PJCC.townResult ='), PROF.indexOf('PJCC.townGame ='));
        const tcl = PROF.slice(PROF.indexOf('PJCC.townClean ='), PROF.indexOf('PJCC.puzzleResult ='));
        ok(/townLast\(key, since, \w+\)/.test(tr) && /townLast\(key, since, \w+\)/.test(tcl),
          '…both readers FORWARD it to townLast()',
          '⚠ dropping the third argument silently reopens the door — the filter just stops running');
        ok(/JSON\.stringify\(str\(pending\.get\("pos", ""\)\)\)/.test(gs),
          '…and the town always sends one, "" included');
        ok(/bot: st\.bot, result: st\.result, won: studyOK\(st\), pos: st\.pos \|\| ''/.test(PT),
          '…because Park Tables stamps which errand it was');
      }
      {
        const rc = gs.slice(gs.indexOf('func resolve_challenge'), gs.indexOf('func _fill_their_slot'));
        const posAt = rc.indexOf('if pos != "":');
        ok(posAt > 0 && posAt < rc.indexOf('played(who, won)'),
          '⚠⚠ a study is settled BEFORE any of the lines about a game');
        const branch = rc.slice(posAt, rc.indexOf('played(who, won)'));
        ok(!/retire_for_today|_fill_their_slot|learn\(/.test(branch),
          '…so it fills no square, spends no day and buys no reveal',
          'the reward is the ore and a mark in the journal');
        ok(/return -4 if won and clean else -5/.test(branch),
          '…and reports itself as -4 or -5');
      }
      ok(/if slot == -4:/.test(zone) && /if slot == -5:/.test(zone),
        '…which the room knows how to say out loud');
      ok(/if \(botWon\(st\) && !isStudy\(st\)\) \{/.test(PT),
        '⚠⚠ a study awards no star, no beaten list and no day stamp');
      ok(/if \(botAdapt && !isStudy\(st\)\)/.test(PT), '…and does not move the adaptive dial');
      {
        for (const [f, why] of [['logRepertoire', 'a study has no opening'],
                                ['logPrepFail', 'and no prep to fail'],
                                ['studyMove', 'and Vince cannot answer an endgame with a first move'],
                                ['botSystemMove', 'and a setup is not a technique']]) {
          ok(/isStudy\(st\)/.test(fn(PT, f)), '…' + why, f + '()');
        }
      }
      ok(/var tc0 = study \? tcById\(''\) : tcById\(tcPref\(\)\)/.test(PT),
        '⚠ and it has no clock  (the default is Blitz 5+1 and an endgame under five minutes is a different exercise)');
      ok(/if \(saved && \(saved\.pos \|\| ''\) !== \(study \? study\.id : ''\)\) saved = null;/.test(PT),
        '⚠⚠ a resume must be the SAME errand, or a study quietly becomes a game that can take a square');
      {
        /* ⚠⚠ EVERY BOT-SIDE REBUILD GOES THROUGH botGame(). */
        const BG = fn(PT, 'botGame');
        const code = PT.replace(BG, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        const stray = code.split('\n').filter((ln) =>
          /M\.replayGame\(/.test(ln) && !/M\.replayGame\(m\.moves/.test(ln));
        ok(/M\.replayGame\([^)]*st && st\.fen0/.test(BG) && stray.length === 0,
          '⭐⭐ every bot-side rebuild goes through botGame(), from the study\'s start; the only bare calls left are the correspondence tables',
          stray.length ? stray[0].trim().slice(0, 60) : BG ? 'clean' : 'no botGame()');
        const MATCH = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-match.js'), 'utf8');
        ok(/function replayGame\(movesStr, startFen(, prev)?\)/.test(MATCH)
          && /C\.parseFEN\(startFen \|\| C\.START_FEN\)/.test(MATCH),
          '…and the referee will start somewhere else, defaulting to the start');
      }
      ok(/for k in \(d\.get\("positions", \{\}\) as Dictionary\):/.test(gs),
        '…a study beaten on the phone is beaten here  (a union, like everything earned)');
      {
        const win = fnGd(gs, 'win_study');
        ok(/add_ore\(int\(\(row as Dictionary\)\.get\("ore", 0\)\)\)/.test(win)
          && !/army\.append|hearts\[|retire_for_today/.test(win),
          '⚠ the ore is the whole prize — no square, and no heart it could not raise anyway');
      }

      /* ══ 28 · THE AIR ══ */
      /* his: "one ambient bed per region." */
      ok(/const BEDS := \{/.test(audio) && /"town":|"night":|"deep":|"sea":|"room":/.test(audio),
        'there is a bed for each kind of place');
      {
        const beds = audio.slice(audio.indexOf('const BEDS := {'), audio.indexOf('static func bed('));
        const ids = (beds.match(/"(town|night|room|deep|sea)":\s*\{/g) || []).length;
        ok(ids === 5, '…five of them', ids + ' found');
        /* ⚠⚠ WHOLE CYCLES PER BUFFER, NOT FREQUENCIES. */
        const hz = [...beds.matchAll(/\[(\d+), [\d.]+\]/g)].map((x) => parseInt(x[1], 10));
        ok(hz.length >= 6 && hz.every((n) => Number.isInteger(n) && n > 0),
          '…and every tone is a whole number of cycles per loop', hz.join(' '));
      }
      ok(/loop_mode = AudioStreamWAV\.LOOP_FORWARD/.test(audio) && /loop_end = count - 1/.test(audio),
        '…they loop');
      ok(/const BED_FADE/.test(audio) && /buf\[i\] = buf\[i\] \* w \+ buf\[count \+ i\] \* \(1\.0 - w\)/.test(audio),
        '⚠⚠ …and the seam is cross-faded, because noise cannot join itself',
        'the last sample and the first are unrelated numbers');
      ok(/if not is_instance_valid\(_amb\) or id == _bed_id:/.test(audio),
        '…asking for the bed that is already playing does nothing',
        '⚠ town.gd asks again every sixty seconds and a restart would BE a seam');
      ok(/or not GameState\.sound_on:/.test(fnGd(audio, '_play')),
        '…and the mute silences the footsteps too');
      ok(/func set_sound\(on: bool\) -> void:/.test(gs) && /sound_changed\.emit\(on\)/.test(gs),
        'the journal can turn it off');
      {
        const push = gs.slice(gs.indexOf('func push_to_site'), gs.indexOf('func open_url'));
        const merge = gs.slice(gs.indexOf('func merge_in'), gs.indexOf('const SCOUT_ORE'));
        ok(!/sound_on/.test(push) && !/sound_on/.test(merge),
          '⚠⚠ and the mute is a DEVICE preference — it never syncs',
          'muting the phone you play on the bus must not mute the desk [[everything-earned-syncs]]');
      }
      ok(/func _bed_now\(\) -> String:/.test(town2)
        && /au\.play_bed\(_bed_now\(\)\)/.test(town2) && /ambient = _bed_now\(\)/.test(town2),
        '⭐ the air changes with the light, on the same minute the sky does');
      {
        /* Every room names a bed that exists. */
        const known = ['town', 'night', 'room', 'deep', 'sea'];
        const named = [...GD_LIST.filter((f) => f.endsWith('.gd'))
          .map((f) => fs.readFileSync(GDF(f), 'utf8')).join('\n')
          .matchAll(/ambient = "([a-z]+)"/g)].map((x) => x[1]);
        ok(named.length >= 3 && named.every((n) => known.includes(n)),
          '…and no room asks for air that does not exist', named.join(' '));
      }

      /* ══ 29 · THE PRICES ══ */
      {
        const games = [];
        let m, re = /"un": \["([a-z-]+)", (\d+)\]/g;
        while ((m = re.exec(gs))) games.push([m[1], parseInt(m[2], 10)]);
        ok(games.length === 7, 'seven squares are bought off the rest of the site', games.length + '');
        /* ⭐⭐ EVERY ONE OF THEM MUST BE A NUMBER SOMETHING ACTUALLY BANKS. */
        const bankers = fs.readdirSync(path.join(ROOT, 'assets/games'))
          .filter((f) => f.endsWith('.html'))
          .map((f) => fs.readFileSync(path.join(ROOT, 'assets/games', f), 'utf8'))
          .concat([fs.readFileSync(path.join(ROOT, 'academy-opening-trainer.html'), 'utf8'), PROF])
          .join('\n');
        const dead = games.map((g) => g[0]).filter((id) =>
          !bankers.includes("saveScore('" + id + "'") && !bankers.includes("id === '" + id + "'"));
        ok(dead.length === 0,
          '⭐⭐ …and every one of them is a score something actually banks',
          dead.length ? 'UNWINNABLE: ' + dead.join(' ') : 'all seven have a writer');
        ok(!games.some((g) => g[0] === 'tower-defense'),
          '⛑ the bishop no longer costs a SCORE of three on a game that scores in the hundreds');
        ok(games.some((g) => g[0] === 'siege-waves' && g[1] === 3),
          '…it costs three WAVES, which is what its sentence always said');
        ok(/PJCC\.saveScore\('siege-waves', G\.wave/.test(
             fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_tower_defense.html'), 'utf8')),
          '…and Siege on Chess City banks that number');
        {
          const td = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_tower_defense.html'), 'utf8');
          const line = td.split('\n').find((l) => /saveScore\('siege-waves'/.test(l)) || '';
          ok(!/G\.endless/.test(line.slice(0, line.indexOf('saveScore'))),
            '⚠ in EVERY mode, not only Endless  (the campaign is where you would go to hold three)');
        }
        ok(/"un_say": "beat four floors of the Gauntlet"/.test(gs),
          '⚠ and the Gauntlet sentence counts what the Gauntlet banks',
          'it banks floors BEATEN, so four of them means you are standing on the fifth');
      }

      /* ══ 30 · THE PHONE ══ */
      /* his: "measure it on a phone." */
      ok(/const BASE_H := 648\.0/.test(zone) && /static func ui_scale\(n: Node\) -> float:/.test(zone),
        'there is ONE number for how big a UI pixel is');
      ok(/return maxf\(1\.0, minf\(s\.y \/ BASE_H, s\.x \/ MIN_W\)\)/.test(zone) && /const MIN_W := 400\.0/.test(zone),
        '\u26a0\u26a0 …and it is exactly 1.0 on a desktop  (648 / 648 \u2014 nothing about this machine changed), and never so big the screen is narrower than 400  (a tall phone full screen was 3.85 by its height alone, its Journal card 259 across; his 352x560 is 2.83 either way)');
      ok(/var s := n\.get_viewport\(\)\.get_visible_rect\(\)\.size\n/.test(zone),
        '\u26a0 asked of the VIEWPORT, not of a CanvasItem rect  (a CanvasLayer is not a CanvasItem)');
      {
        /* Everything that draws UI has to be on the lever. */
        for (const [f, src] of [['zone.gd', zone], ['town_ui.gd',
              fs.readFileSync(GDF('town_ui.gd'), 'utf8')],
              ['journal.gd', jrn], ['touch_pad.gd', pad]]) {
          ok(/TownZone\.ui_scale\(/.test(src), '…' + f + ' is on it');
        }
      }
      ok(/func _fit_camera\(lim: Rect2\) -> void:/.test(player)
        && /_cam\.zoom = Vector2\(z, z\)/.test(player),
        '\u2b50 the camera zooms to fit the window it is in');
      ok(/get_viewport\(\)\.size_changed\.connect\(func\(\) -> void: _fit_camera\(lim\)\)/.test(player),
        '…and again when the window changes  (rotating a phone asks for a different amount of world)');
      {
        /* ⭐⭐ AND IT IS ARITHMETIC, NOT A PROMISE. */
        const BASE = { w: 1152, h: 648 };
        const rects = [];
        for (const f of GD_LIST.filter((x) => x.endsWith('.gd'))) {
          const src = fs.readFileSync(GDF(f), 'utf8');
          const m = /^const (?:ROOM|GROUND_RECT) := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/m.exec(src);
          if (m) rects.push({ f: f, w: parseFloat(m[3]), h: parseFloat(m[4]) });
        }
        const small = rects.filter((r) => r.w < BASE.w || r.h < BASE.h);
        ok(rects.length >= 6 && small.length === 0,
          '\u2b50\u2b50 …and on a desktop it is a NO-OP: every room is at least as big as the 1152x648 window',
          small.length ? small.map((r) => r.f + ' ' + r.w + 'x' + r.h).join(' · ')
                       : rects.length + ' rooms, smallest ' +
                         Math.min(...rects.map((r) => r.w)) + 'x' + Math.min(...rects.map((r) => r.h)));
        /* ⚠ AND THE PROJECT MUST NOT MOVE THAT WINDOW. */
        const proj = fs.existsSync(GDF('project.godot'))
          ? fs.readFileSync(GDF('project.godot'), 'utf8') : '';
        ok(!/window\/size\/viewport_height/.test(proj),
          '…and nothing has moved the base viewport out from under that 648');
      }
      {
        const town3 = town2;
        const gr = /const GROUND_RECT := Rect2\([^,]+, [^,]+, [\d.]+, ([\d.]+)\)/.exec(town3);
        const cap = /max_view = Vector2\(0\.0, ([\d.]+)\)/.exec(town3);
        ok(gr && cap && parseFloat(cap[1]) < parseFloat(gr[1]),
          '\u26a0\u26a0 the map does not hand over its whole length on a tall screen',
          gr && cap ? 'shows at most ' + cap[1] + ' of ' + gr[1] + ' deep'
                    : 'no GROUND_RECT or no cap');
        ok(/@export var max_view: Vector2 = Vector2\.ZERO/.test(zone),
          '…and every other room is uncapped, which is what ZERO means');
      }
      ok(/for under in \[false, true\]:/.test(fnGd(zone, '_paint_hud')) && !/"Ore %d|"Energy %d|"Health %d/.test(zone)
        && /var t := "Board %d\/%d" % \[GameState\.board\.army_count\(\), GameState\.board\.ROSTER\.size\(\)\]\s*if GameState\.challenge\.ceo_beaten:/.test(fnGd(zone, '_stat_line')),
        '\u2b50 the top row is the board alone (his 12-16: "remove the ore, energy, and health stats from the main screen: it\'s too busy"), and in a frame too narrow for it beside the rating it gives way  (the trial\'s 832: "Board" ran into "RATING")');
      ok(/b\.clip_text = true/.test(fs.readFileSync(GDF('town_ui.gd'), 'utf8')),
        '\u26a0 and a long menu row is clipped rather than bled off the edge of the screen');
      ok(/var narrow: bool = w \/ k < 520\.0/.test(jrn),
        '\u26a0\u26a0 the journal asks "is this narrow" in BASE units, not viewport units',
        'w has already been multiplied — asking in viewport units is asking about a desktop');

      /* ══ 31 · THE FRONT OF THE ARCADE ══ */
      /* his: "build out the outside of the arcade building. Make it look nice." */
      /* ⛑ CAME OFF THE MAP WITH THE ROOM, 2026-10-03 (his: "take the arcade completely away"). */
      ok(!/ArcadeFront/.test(town2), 'the Arcade\'s front went with it');
      {
        /* …and only the ones we chose do. */
        const subs = [...town2.matchAll(/class (\w+) extends TownDoor:/g)]
          .map((m) => m[1]).sort();
        /* ⭐ CheckerHome JOINED 2026-09-21. */
        /* his: "make Nate's home a checker" */
        /* ⭐ AssemblyShack JOINED 2026-09-22. */
        /* his: "more of a shack than a house" */
        /* ⛑ TheaterFront LEFT and TableGrove ARRIVED, both 2026-09-23 and both his. */
        /* ⛑ TownSeam JOINED 2026-09-27 — the end of a road, and the ONLY TownDoor subclass
           that is not a building: it draws nothing and changes the window. */
        /* ⛑ ArcadeFront LEFT 2026-10-03 (his). */
        const want = ['AssemblyShack', 'CheckerHome', 'CityGate', 'Rowboat',
                      'TableGrove', 'TownSeam'];
        ok(subs.join(' ') === want.join(' '),
          '…and the bespoke buildings are exactly the ones we chose',
          subs.join(' ') || 'none');
      }

      /* ══ 31b · THE REPLAY THEATER ══ */
      /* his: "Let's make a theater building — deck it out like you did the arcade, and call it replay theater." */
      /* ⛑⛑ IT CAME OFF THE MAP 2026-09-23. */
      /* his: "Let's remove the Replay theater" */
      const theater = fs.readFileSync(GDF('theater.gd'), 'utf8');
      ok(!/TheaterFront/.test(town2) && !/theater\.tscn/.test(town2)
        && !/THEATER_AT/.test(town2),
        'nothing on the map opens the Replay Theater, and its lot went with it');
      ok(fs.existsSync(GDF('theater.tscn')) && /PARKED, NOT DELETED/.test(theater),
        '…and the room is PARKED, not deleted — and its own first line says so');

      /* ══ 32 · THE RHYTHM ══ */
      ok(tune('energy_cap') > 0 && tune('game_cost') > 0 && /var energy_cap: int = Tuning\.now\(\)\.energy_cap/.test(gs),
        'the two numbers that decide how long the campaign takes are in one place: the dials',
        tune('energy_cap') + ' / ' + tune('game_cost'));
      {
        /* ⚠ A NUMBER IN A COMMENT IS NOT A MEASUREMENT. */
        const rows = [...TUNE_GD.matchAll(/^##\s+(\d+) \/ (\d+)\s+(\d+)\s/gm)]
          .map((m) => [+m[1], +m[2], +m[3]]);
        const wrong = rows.filter((r) => Math.floor(r[0] / r[1]) !== r[2]);
        ok(rows.length === 4 && wrong.length === 0,
          '…and every row of the table beside them divides out',
          wrong.length ? wrong.map((r) => r[0] + '/' + r[1] + '\u2260' + r[2]).join(' ')
                       : rows.length + ' rows, all true');
      }
      ok(!/"energy_cap": energy_cap/.test(gs),
        '\u26a0\u26a0 the cap is NOT saved, so lowering it takes effect on the next load',
        'it used to be, which meant his pick would have looked like it did nothing');
      ok(/@export var energy_cost: int = -1/.test(chal)
        && /return Tuning\.now\(\)\.game_cost if energy_cost < 0 else energy_cost/.test(chal),
        '\u26a0 every bench seat charges the standard price rather than a literal 10',
        'a price typed on eight seats is a constant that cannot be changed');
      {
        /* the two that price themselves are dials of their own: two games each, today. */
        const dep = fs.readFileSync(GDF('depths.gd'), 'utf8');
        const both = [/energy_cost = Tuning\.now\(\)\.mine_cost/.test(dep), /_ceo\.energy_cost = Tuning\.now\(\)\.ceo_cost/.test(hall)];
        ok(both[0] && both[1] && tune('mine_cost') >= 0 && tune('ceo_cost') >= 0,
          '…and the shaft and the far chair price themselves off dials of their own', tune('mine_cost') + ' and ' + tune('ceo_cost'));
      }
      ok(/func games_left\(\) -> int:/.test(gs) && /games_left\(\)/.test(jrn),
        '\u2b50 and the journal prints how many you have left today',
        'a pacing rule nobody can see the edge of is not a pacing rule');

      /* ══ 33 · THE BOARD IS AN OPENING YOU PLAY INTO ══ */
      /* his: "you should only be able to make legal moves and you can't attack the enemy. Basically, you can set up your opening." */
      ok(!/func track\(|var ghost|_draw_ghost|trail_step/.test(gs + town2),
        '⛑ yesterday\u2019s ghost is gone from the state AND from the map',
        'a removal that leaves the recorder running is a save still growing for nothing');

      ok(/func legal_moves\(slot: int\) -> Array:/.test(gs)
        && /func move_piece\(slot: int, f: int, r: int\) -> bool:/.test(gs)
        && !/func place_piece\(/.test(gs),
        'a piece MOVES rather than being placed, and free placement is gone',
        'two ways to put a piece on a square is two sets of rules');
      ok(/if not legal_moves\(slot\)\.has\(to\):\s*\n\s*return false/.test(gs),
        '⚠⚠ …and the legality is asked in ONE place',
        'the room lights the squares from the same list, so a cell can only offer a move '
        + 'this function would allow');
      ok(/for m in GameState\.board\.legal_moves\(_carry\):/.test(hall),
        '…and the room LIGHTS that same list rather than holding a second opinion',
        'a room that lights a square the rules refuse is worse than a room that lights none');
      ok(/func open_at\(f: int, r: int\) -> bool:/.test(gs)
        && /r >= ARRANGE_LO and r <= ARRANGE_HI/.test(gs)
        && /const ARRANGE_LO := 2/.test(gs),
        '⚠ "you cannot attack the enemy" is a WALL, not a rule',
        'there are no captures at all and their two ranks are simply not squares — nothing '
        + 'has to know a white piece exists');
      /* ══ NOTHING STANDS ON ANYTHING — 2026-09-08 ══ */
      /* his: "you shouldn't be able to move pieces on top of each other, your own or enemy's... You should have to move pawns first before the bishops behind them." */
      ok(/and not blocked_at\(f, r\)/.test(gs),
        '⛑⛑ an open square is one with NOBODY on it, won or not',
        'the picture and the rules disagreed about who is standing where, and the picture '
        + 'was right');
      {
        const bl = fnGd(gs, 'blocked_at');
        ok(/for i in ROSTER\.size\(\)/.test(bl) && !/\barmy\b/.test(bl),
          '   …and it walks the whole ROSTER, not the pieces you own',
          'walking `army` is the bug itself — an unwon piece is drawn on its home square, '
          + 'so it is on the board whether you have won it or not');
        ok(/for i in army/.test(fnGd(gs, 'slot_at')),
          '   while slot_at STAYS narrow — it answers WHO, and a cell prints that name',
          'widening it would hand the player the whole cast on their first visit, which is '
          + 'the one thing the blank nameplates exist to stop');
        ok(/GameState\.board\.blocked_at\(f, r\)/.test(hall)
          && /Somebody is already standing there\./.test(hall),
          '   and the refusal names the right reason',
          '"the Bishop cannot reach that square" is a lie about a square it can see');
      }
      /* ══ AND YOU CAN ALWAYS PUT IT DOWN AGAIN — 2026-09-09 ══ */
      /* his: "we need to make the assembly so you can put the piece back where you find it. Right now you can't do that." */
      {
        const drop = fnGd(hall, 'drop_at');
        const iBack = drop.indexOf('GameState.board.cell_of(slot) == Vector2i(f, r)');
        const iMove = drop.indexOf('GameState.board.move_piece(slot, f, r)');
        ok(iBack > -1 && iMove > -1 && iBack < iMove,
          '⛑⛑ a piece can always go back on the square it came from',
          'and the branch is BEFORE move_piece — after it, it is unreachable code');
        /* ⚠ THE COUNT IS WHAT THE PIRC DOOR READS. */
        /* ⚠ IT READS _put_back(), NOT A SLICE OF drop_at. */
        ok(iBack > -1 && !/setup_moves/.test(fnGd(hall, '_put_back')),
          '   …and putting it back costs no move',
          'six put-backs must not open the door six moves of chess opens');
        ok(/relabel\("Put it back"\)/.test(hall) && /if slot == carry:/.test(hall),
          '   and the square it came from SAYS so while you are holding it',
          'the room skips drawing a piece that is in your hands, so that square reads as '
          + 'empty — with no prompt there is nothing to walk up to and nothing to press');
        /* ⚠ THE BANNER WAS THE OTHER HALF OF THE TRAP. */
        const pick = fnGd(hall, 'pick_up');
        ok(/legal_moves\(slot\)\.size\(\)/.test(pick) && /Put it back where it was/.test(pick),
          '   and it does not promise lit squares it has not got',
          'an opening-position bishop or rook has no legal move at all now');
      }
      /* ══ THE ERRAND COMES BACK — 2026-09-09 ══ */
      /* his: "Does the chess game have to open a new window... can we have it close after the game? With the option to review in-game at least?" */
      {
        ok(/url \+= \("&" if url\.contains\("\?"\) else "\?"\) \+ "from=town"/.test(fnGd(gs, 'open_url')),
          '⛑⛑ every tab the town opens knows where it came from',
          'six callers reach open_url and every one of them strands you — marking them one '
          + 'at a time is how the seventh gets forgotten');
        /* ⚠⚠ READ THE FUNCTION, NOT THE FILE. */
        const townFn = (PT.match(/function from\(\) \{[\s\S]*?\n  \}/) || [''])[0];
        ok(/sessionStorage\.setItem\(KEY/.test(townFn) && /sessionStorage\.getItem\(KEY/.test(townFn),
          '   and the Park Tables REMEMBERS it rather than re-reading the URL',
          'replaceState on sitting down strips the query, which is the one moment the way '
          + 'home has to survive');
        /* ⚠⚠ THE ESCAPE HATCH MUST NOT SHARE A FAILURE WITH THE ROOM IT ESCAPES. */
        const app = PT.indexOf("var TOWN_KEY") >= 0 ? -1 : PT.indexOf('window.PTTown');
        ok(app > -1 && app < PT.indexOf('function route()'),
          '   and the way home is its OWN script, above the app that needs a backend',
          'a player stranded because the chess room would not boot is the whole point of it');
        ok(/window\.close\(\)/.test(PT) && /\/games\/checker-town\//.test(PT),
          '   and it closes the tab, or WALKS back when there is no tab to close',
          'a popup blocker turns the open into a navigation, and this page is bookmarkable '
          + '— a button that silently does nothing is worse than a slow one');
        ok(/Review this game[\s\S]{0,400}data-town-back/.test(PT),
          '   and the review is offered BEFORE the door out, which is the order he asked for',
          '"with the option to review in-game at least"');
        /* ⛑⛑ AND THE INSTALLED APP HAS NO TAB TO OPEN. manifest.json is `display. */
        const open = fnGd(gs, 'open_url');
        ok(/display-mode: standalone/.test(open) && /navigator\.standalone/.test(open)
          && /w\.location\.href = u; return;/.test(open),
          '   …and in the installed app it navigates instead of popping a tab',
          'a _blank open from a standalone iOS app throws the player out into Safari');
        ok(/var w = window\.top;/.test(open),
          '   asking window.TOP, because the game runs inside an iframe',
          'the iframe is not in standalone mode — the page around it is');
      }
      /* ══ A MENU ROW IS A THUMB TALL — 2026-09-09 ══ */
      /* his: "the mobile buttons don't really work well… I can't test the park table thing because the buttons work poorly." */
      {
        const ui = fs.readFileSync(GDF('town_ui.gd'), 'utf8');
        ok(/const FINGER_CSS := 44\.0/.test(ui)
          && /maxf\(OPT_H \* k, \(FINGER_CSS \+ GAP_CSS\) \* _css_unit\(\)\)/.test(ui),
          '⛑⛑ a conversation row is at least 44 CSS px of thumb',
          'and the STRIDE carries the gap as well as the target — flooring the stride and '
          + 'then subtracting the gap left a 38px button, which is the thing you actually hit');
        ok(/opt_h - GAP_CSS \* _css_unit\(\)/.test(ui),
          '   …with air between the rows, so a near miss lands on NOTHING',
          'stacked rows do not make you miss, they make you hit the neighbor — "Sit down" '
          + 'and "Leave it where it is" are one bad tap apart');
        /* ⚠⚠ THE TRAP THAT WOULD HAVE MADE THIS SILENTLY WRONG ON HIS ACTUAL PHONE. */
        const css = fnGd(ui, '_css_unit');
        ok(/devicePixelRatio/.test(css) && /dpr \* vp\.x \/ win\.x/.test(css),
          '   and it divides the DEVICE pixel ratio back out',
          'DisplayServer.window_get_size() is in DEVICE pixels on the web — measured at dpr '
          + '1/2/3, a 264 CSS-px canvas reports 264/528/792 — so a dpr-3 iPhone would have got '
          + 'a third of the target it was promised');
      }
      /* ══ AND THE BOTTOM OF THE GAME IS ON THE SCREEN ══ */
      {
        const ct = fs.readFileSync(path.join(ROOT, 'games/checker-town/index.html'), 'utf8');
        ok(/game-frame-wrap fits-phone above-fold ct-frame/.test(ct),
          '⛑⛑ the Checker Town cabinet ends ABOVE the fold on a phone',
          'a control pinned to the bottom edge of a frame whose bottom edge is off the '
          + 'screen is a control that does not exist');
        ok(/#ct-stage \{ max-height: min\(calc\(100svh - 48px\), calc\(100svh - 210px\)\); \}/.test(ct),
          '   …and the placeholder stage carries the same cap, so the cabinet does not jump',
          'the stage is this page\u2019s own element and the classes only reach the iframe');
        /* ⛑ 2026-09-09. */
        /* his: "the Walk the town, fill the assembly should be removed, that description below the game. Then shorten the Chess is Played here description." */
        ok(!/Walk the town, and fill the Assembly/.test(ct)
          && /The chess is played here, on the site/.test(ct),
          '   and the page keeps ONE line under the game, not two',
          'the surviving line is the warning before a tab opens — the only thing down there '
          + 'the game itself has no way to say');
      }
      /* ══ ONE PRESS, NO DIALOGUE — 2026-09-09 ══ */
      /* his: "spacebar should pick up the piece and set it down. There shouldn't be a dialogue box to pick it up or leave it. Trying to put it somewhere erroneously or off the board, etc, should result in it going back to where it was picked up initially." */
      {
        const cell = hall.slice(hall.indexOf('class Cell extends Interactable'));
        const act = cell.slice(cell.indexOf('func interact'), cell.indexOf('func speech_top'));
        ok(/hall\.pick_up\(slot\)/.test(act) && !/open_talk/.test(act),
          '⛑⛑ pressing USE on your own piece picks it up — no box, no question',
          '"Leave it where it is" was a do-nothing answer to a question asked every time, in '
          + 'a room whose whole verb is moving pieces');
        /* ⭐ THE LINE IS THE THING THE MENU WAS FOR. */
        ok(/say\(GameState\.board\.square_says\(slot\)/.test(act),
          '   …and the piece still says its line, over its own head, for free',
          'a bubble costs no press');
        /* ⚠ THE REFUSAL PATH SPECIFICALLY. drop_at calls _put_back() twice. */
        const refuse = fnGd(hall, 'drop_at');
        ok(/cannot reach that square[\s\S]{0,80}_put_back\(\)/.test(refuse),
          '   and a refused move puts the piece BACK, rather than leaving it in your hands',
          'on a board where most pieces start with no legal move at all, a wrong press used '
          + 'to leave you holding something with nowhere to put it');
        ok(!/setup_moves/.test(fnGd(hall, '_put_back')),
          '   …for no move, because setup_moves is what the Pirc door counts',
          'six put-backs must not open what six moves of chess opens');
        /* ⚠⚠ A DOOR THAT MOVED, NOT A FEATURE THAT WAS DROPPED. */
        ok(/watch_replay/.test(hall) && /Show me the game that won/.test(hall),
          '   and the replay kept a door — the lectern has it now',
          'the cell menu was its only way in; deleting the menu would have deleted the feature');
      }
      /* ══ THE BOTTOM LINE IS FOUR KEYS, AND THEN IT IS GONE ══ */
      /* his: "Remove the 'the road runs south' — I don't even know what that means. WASD, arrows, Enter, and Spacebar should be the only text on the bottom, and it should disappear after a moment." */
      {
        const zone = fs.readFileSync(GDF('zone.gd'), 'utf8');
        const ui = fs.readFileSync(GDF('town_ui.gd'), 'utf8');
        ok(/return "WASD  ·  Arrows  ·  Enter  ·  Spacebar"/.test(zone),
          '⛑⛑ the hint names the four keys and nothing else');
        ok(/TouchPad\.probably_touch\(\)/.test(fnGd(zone, 'default_hint')),
          '   …except on a phone, which has no Spacebar to name',
          'naming four keys to somebody holding a piece of glass is the one thing this '
          + 'function has always refused to do');
        const suffix = ['academy', 'arcade', 'depths', 'island', 'park', 'sea', 'stairwell', 'town']
          .filter((z) => /default_hint\(\) \+/.test(fs.readFileSync(GDF(z + '.gd'), 'utf8')));
        ok(suffix.length === 0,
          '   and no zone appends a wayfinding aside to it any more',
          suffix.length ? suffix.join(', ') + ' still do'
            : 'eight zones clean — a room that needs to say where the exit is wants a sign, '
              + 'not the control legend');
        ok(/const HINT_SECS := 7\.0/.test(ui)
          && /if _hint_left > 0\.0:[\s\S]{0,200}_hint = ""/.test(fnGd(ui, '_process')),
          '   and it takes itself down after a moment',
          'the box has no background in IDLE, so what is left is the town');
        ok(/if _mode != SAY:/.test(fnGd(ui, '_process').split('_hint_left').pop() || ''),
          '   …with the clock ABOVE the SAY guard, which is the mode it runs in',
          'below that early return the walking-around line would never tick at all');
      }
      /* ══ AND THE LOADING SCREEN IS OURS ══ */
      /* his: "does it HAVE to show Godot loading screen or can it be a custom loading screen?" */
      {
        const built = fs.readFileSync(path.join(ROOT, 'assets/games/checker-town/index.html'), 'utf8');
        ok(/id = 'ct-boot'/.test(built) && /#status-splash \{ display: none/.test(built),
          '⛑⛑ the built game boots on OUR loading screen, not the engine\u2019s',
          'a #242424 rectangle with the Godot logo on it was the first thing anyone saw');
        ok(!/and a road south/.test(built),
          '   …and it does not repeat the phrase he struck out of the game',
          'a wait wants managing, not a riddle');
        const gen = fs.readFileSync(path.join(ROOT, 'tests/gen-checkertown.js'), 'utf8');
        ok(/html\/head_include=/.test(gen) && !/custom_html_shell="res:/.test(gen),
          '   and it is a head include, not a private copy of Godot\u2019s boot script',
          'a custom shell owns the feature detection, the service-worker retry and the '
          + 'progress plumbing, and drifts silently on every engine update');
        ok(/head_include/.test(gen.slice(gen.indexOf('const presetSrc'))) ||
           /stamped the loading screen/.test(gen),
          '   and an EXISTING preset gets it re-stamped, not just a fresh one',
          'the preset is only written when absent, so every machine that already had one '
          + 'would never have seen the loading screen');
      }
      {
        const lm = fnGd(gs, 'legal_moves');
        ok(/at\.y == PAWN_RANK and open_at\(at\.x, at\.y - 2\)/.test(lm),
          '⚠ forward is r MINUS one, and two only from home',
          'we sit on the black side: our pawns walk toward rank one');
        ok(!/at\.x [+-] 1, at\.y - 1/.test(lm),
          '…and a pawn has no diagonal at all, because nothing can be taken');
        ok(/"n":[\s\S]{0,400}Vector2i\(1, 2\)[\s\S]{0,300}Vector2i\(-1, 2\)/.test(lm),
          'a knight has all eight jumps');
        /* ⚠⚠ EACH BRANCH PINNED TO ITS OWN LINE. */
        ok(/"b":\s*\n\s*for d in diag:/.test(lm) && /"r":\s*\n\s*for d in orth:/.test(lm)
          && /"q":\s*\n\s*for d in diag \+ orth:/.test(lm)
          && /_ray\(out, at, d\.x, d\.y\)/.test(lm),
          '…and the sliders are rays that stop where something stands');
      }
      ok(/func castle_ready\(\) -> bool:/.test(gs)
        && /cell_of\(4\) == Vector2i\(3, HOME_RANK\)/.test(gs)
        && /cell_of\(7\) == Vector2i\(0, HOME_RANK\)/.test(gs)
        && /open_at\(1, HOME_RANK\) and open_at\(2, HOME_RANK\)/.test(gs),
        '⭐ castling is in, kingside only, from the two home squares',
        'the Pirc needs it — and there is no check to be in, so those halves of the rule '
        + 'have nothing here to test');
      ok(/_put\(7, Vector2i\(2, HOME_RANK\)\)/.test(gs),
        '⚠⚠ …and it moves the ROOK too, as one move',
        'a king walking e8-f8-g8 is two moves and opens nothing, which is correct');
      ok(/func reset_board\(\) -> void:/.test(gs) && /board_layout\.clear\(\)/.test(gs)
        && /setup_moves = 0/.test(gs),
        '⭐ and there is a way back — a pawn cannot walk backwards',
        'without it a board you have pushed around is a board you are stuck with');
      ok(/"id": "reset", "text": "Put every piece back\."/.test(hall)
        && /GameState\.board\.reset_board\(\)/.test(hall),
        '…offered by the Lectern, and only once something has moved',
        'on an untouched board that object behaves exactly as it did before');
      ok(/board_layout\.erase\(str\(slot\)\)/.test(gs),
        '⚠ back home is the ABSENCE of an entry, so an untouched board saves nothing',
        '…and the layout survives the roster being reordered, which its own header requires');

      /* ══ 34 · THE PIRC OPENS A DOOR ══ */
      /* his: "If you set up the pirc (at least 6 moves in) you can enter a secret room." */
      {
        const sysj = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-systems.js'), 'utf8');
        /* ⭐⭐ THE TOWN INVENTS NO CHESS, AND THIS IS WHAT THAT COSTS TO PROVE. */
        const row = (sysj.match(/pircb:[\s\S]{0,400}?'\*':\s*\[([^\]]+)\]/) || [])[1] || '';
        const book = row.split(',').map((x) => x.trim().replace(/'/g, ''))
          .filter(Boolean).slice(0, 6);
        const pirc = [...gs.matchAll(/\n\t(\d+): Vector2i\((\d), (\d)\),\s+# ([a-z-]+\s*\S*)/g)]
          .map((m) => ({ slot: +m[1], f: +m[2], r: +m[3] }));
        /* the town's (f, r) back into a board square. */
        const sq = (f, r) => 'hgfedcba'[f] + (r + 1);
        const homes = { 4: 'e8', 5: 'f8', 6: 'g8', 7: 'h8', 10: 'c7', 11: 'd7', 14: 'g7' };
        const got = pirc.map((p) => homes[p.slot] + sq(p.f, p.r)).sort();
        /* O-O is one book move and two of the town's squares — the rook's is implied by it. */
        const want = book.filter((m) => m !== 'e8g8').concat(['e8g8', 'h8f8']).sort();
        ok(pirc.length === 7 && got.length === 7 && got.join(' ') === want.join(' '),
          '⭐⭐ the town\u2019s Pirc IS the site\u2019s Pirc, square for square',
          got.join(' ') + (got.join(' ') === want.join(' ') ? '' : '   want: ' + want.join(' ')));
        ok(/const PIRC_MOVES := 6/.test(gs)
          && /if setup_moves < PIRC_MOVES:\s*\n\s*return false/.test(gs),
          '…and it wants six moves as well as seven squares',
          'his words: "at least 6 moves in"');
        ok(/func pirc_progress\(\) -> int:/.test(gs),
          '⚠ progress counts SQUARES, not moves',
          'five squares right is four moves, and "4 of 6" would be a lie');
      }
      {
        const sec = fs.readFileSync(GDF('secret.gd'), 'utf8');
        const scn = fs.readFileSync(GDF('secret.tscn'), 'utf8');
        ok(/class_name SecretRoom\s*\n/.test(sec) && /extends TownZone/.test(sec)
          && /path="res:\/\/rooms\/secret\.gd"/.test(scn),
          'the room behind the west wall exists, and its scene loads it');
        ok(/scene_path = "res:\/\/rooms\/secret\.tscn"/.test(hall)
          && /_secret\.visible = false/.test(hall),
          '⚠⚠ …and the door is INVISIBLE until the opening is set, not locked',
          'a door you can see and cannot open is a puzzle announcing itself');
        ok(/var found := GameState\.board\.pirc_set\(\)/.test(hall)
          && /GameState\.board\.board_changed\.connect\(_refresh\)/.test(hall),
          '…and it appears on the move that opens it, without leaving the room');
        ok(/if found and not _secret\.visible:/.test(hall),
          '⚠ the line is said ONCE',
          'a banner every time you walk past a door you have found is the room nagging you');
        ok(/scene_path = "res:\/\/rooms\/hall\.tscn"/.test(sec) && /TownExit\.new\(\)/.test(sec),
          '…and there is a way out of it');
        const stone = sec.slice(sec.indexOf('func _draw_stone'));
        ok(/for slot in GameState\.board\.PIRC:/.test(stone) && /ChessArt\.draw_piece/.test(stone),
          '⭐ the one thing in it is the board that opened it, read live from the rule',
          'a picture, not lore — the naming and the contents are his');
        /* ⛔ AND NOTHING IN IT IS INVENTED. */
        const signs = [...sec.matchAll(/sign_text = "([^"]*)"/g)].map((m) => m[1]);
        ok(signs.every((x) => x === 'Out') && !/TownNPC|TownChallenger/.test(sec),
          '⛔ …and it names nobody and says nothing that is his to write',
          'signs in the room: ' + (signs.join(', ') || 'none'));
        ok(!/_secret\.sign_text/.test(hall),
          '…nor does the door wear a sign, which would be a secret announcing itself');
        ok(/const ROOM := Rect2\(-576\.0, -450\.0, 1152\.0, 900\.0\)/.test(sec),
          '⚠⚠ …in a room exactly as wide as the window',
          'narrower shows gray down both sides; wider pans the camera off the walls and '
          + 'the room reads as a void with a stone in it');
      }

      {
        /* ⚠⚠ The sync contract: a new synced field = five places — save, load, push, merge_in, townMerge. */
        const push = gs.slice(gs.indexOf('var payload := JSON.stringify({'),
                              gs.indexOf('JavaScriptBridge.eval', gs.indexOf('func push_to_site')));
        const sent = [...push.matchAll(/"([a-z_]+)":/g)].map((m) => m[1]).sort();
        const merge = fn(PROF, 'townMerge');
        const merged = [...merge.matchAll(/local\.([a-z_]+)\s*=/g)].map((m) => m[1])
          .filter((k, i, a) => a.indexOf(k) === i).sort();
        const missed = sent.filter((k) => merged.indexOf(k) < 0);
        const orphan = merged.filter((k) => sent.indexOf(k) < 0);
        /* \u26a0\u26a0 BOTH DIRECTIONS, AND NOT A FLOOR. */
        ok(missed.length === 0 && orphan.length === 0 && sent.length >= 15,
          '\u2b50\u2b50 the field the town pushes and the field the site merges are the SAME SET',
          (missed.length ? 'DROPPED ON ARRIVAL: ' + missed.join(' ') + '  ' : '') +
          (orphan.length ? 'MERGED BUT NEVER SENT: ' + orphan.join(' ') : sent.length + ' fields'));
        ok(/local\.hearts = maxPerKey\(local\.hearts, remote\.hearts\)/.test(merge),
          '\u26d1\u26d1 hearts is a DICTIONARY and is merged per person',
          'Math.max(+{"Auston":4}) is NaN, so every push used to write the integer 0 over it');
        /* ⛑ `words` was a fourth until 2026-09-07. */
        ok(/local\.positions = union\(/.test(merge)
          && /local\.hats = union\(/.test(merge) && /local\.razzed = union\(/.test(merge),
          '\u26a0 the three sets of things that have happened to you are unions');
        ok(/if \(!local\.hat && remote\.hat\)/.test(merge)
          && /if \(!local\.board_layout \|\| !Object\.keys\(local\.board_layout\)\.length\)/.test(merge),
          '\u26a0\u26a0 …and the two PREFERENCES are sticky, not unions',
          'a union would put a hat you took off back on, and build a board nobody made');
      }
      {
        const ban = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-banner.js'), 'utf8');
        ok(/PJCC\.townBoard = function \(\)/.test(PROF) && /PJCC\.townBoard/.test(ban),
          'the site can ask for the board you built');
        ok(/"p": piece_at\(slot\)/.test(gs),
          '\u26a0 the banner is sent the REAL piece, not the town\u2019s custom mark',
          'Michael is drawn with his own glyph in the room and the site can only draw the six');
        /* ⚠⚠ AND THE BANNER HOLDS NO COPY OF THE ROSTER. */
        const cast = [...gs.matchAll(/"who": "([A-Za-z ]+)"/g)].map((m) => m[1]);
        const banCode = ban.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        ok(cast.length >= 10 && !cast.some((w) => banCode.includes(w)),
          '\u2b50\u2b50 …and not one character\u2019s name is written into the renderer');
        /* the square names it reads out, checked against the roster the town ships. */
        const B = require(path.join(ROOT, 'assets/js/pjcc-banner.js'));
        ok(B.sqName(0, 6) === 'h7' && B.sqName(7, 7) === 'a8' && B.sqName(0, 0) === 'h1',
          '\u26a0\u26a0 …and it names a square the way the room does',
          'we sit on the BLACK side: column 0 is the h-file and row 0 is rank one \u2014 ' +
          [B.sqName(0, 6), B.sqName(7, 7), B.sqName(0, 0)].join(' '));
        ok(/host\.parentNode\.removeChild\(host\)/.test(ban),
          '\u26a0 an empty board removes its own block  (sixty-four empty squares is a chore with a frame round it)');
        const dsr = fs.readFileSync(path.join(ROOT, 'dossier.md'), 'utf8');
        ok(/PJCCBanner\.mount/.test(dsr) && /pjcc-banner\.js/.test(dsr) && /pjcc-pieces\.js/.test(dsr),
          '…and the Dossier draws it, with the glyphs loaded before it');
        /* ⚠⚠ AND IT IS RUN, NOT JUST READ. */
        const shot = await page.evaluate(async (srcs) => {
          srcs.forEach((src) => {
            const el = document.createElement('script');
            el.textContent = src;
            document.head.appendChild(el);
          });
          const board = [{ p: 'r', who: 'Vince', f: 7, r: 7 },
                         { p: 'p', who: 'Milo', f: 0, r: 6 },
                         { p: 'q', who: 'Michael', f: 3, r: 3 }];
          function paint(rows) {
            const c = document.createElement('canvas');
            document.body.appendChild(c);
            const drew = window.PJCCBanner.draw(c, rows, { cell: 30 });
            const g = c.getContext('2d');
            const d = g.getImageData(0, 0, c.width, c.height).data;
            const seen = {};
            for (let i = 0; i < d.length; i += 4) seen[d[i] + ',' + d[i + 1] + ',' + d[i + 2]] = 1;
            return { drew: drew, colors: Object.keys(seen).length, w: c.width, h: c.height };
          }
          const bare = paint([]);
          let full = paint(board);
          /* ⚠ HIS PIECES ARE A PICTURE, AND A PICTURE COMES LATER (or, off a page with no server, never: then the letters) */
          for (let i = 0; i < 80 && full.colors <= bare.colors; i++) { await new Promise((r) => setTimeout(r, 50)); full = paint(board); }
          return { bare: bare, full: full, glyphs: !!window.PJCCPieces,
                   label: window.PJCCBanner.label(board) };
        }, [fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-pieces.js'), 'utf8'),
            fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-banner.js'), 'utf8')]);
        ok(shot.glyphs === true,
          '\u26a0 …with the real glyph module loaded, not the plain-disc fallback',
          'the first version of this check injected only the banner, so the branch it was ' +
          'aiming at was dead code in the page and the mutation went blind');
        /* ⭐⭐ DIFFERENTIAL, so a frame with nothing in it can never satisfy it. */
        ok(shot.full.drew === true && shot.full.colors > shot.bare.colors + 4,
          '\u2b50\u2b50 …and the renderer actually paints PIECES in a browser',
          shot.bare.colors + ' colors empty \u2192 ' + shot.full.colors + ' with three pieces, on ' +
          shot.full.w + '\u00d7' + shot.full.h);
        ok(shot.label === 'Your Assembly board, 3 of 16: Vince on a8, Milo on h7, Michael on e4.',
          '…and reads itself out in board squares for anybody who cannot see it',
          shot.label);
      }

      /* ══ 38 · THE TRIBUNE, THE SUN, THE CLOCK AND THE DRAIN (2026-09-14) ══ */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const clk8 = code(rd('clock.gd')), pap8 = code(rd('paper.gd')), zn8 = code(rd('zone.gd'));
        const gs8 = code(rd('game_state.gd')), twn8 = code(rd('town.gd')), jr8 = code(rd('journal.gd'));
        const mkt8 = code(rd('market.gd'));

        ok(/const MASTHEAD := "THE CHECKER TRIBUNE"/.test(pap8), 'the paper is the Checker Tribune');
        const list = (name) => {
          const m = new RegExp('const ' + name + ' := \\[([\\s\\S]*?)\\n\\]').exec(pap8);
          return m ? [...m[1].matchAll(/^\t"((?:[^"\\]|\\.)*)",?$/gm)].map((x) => x[1]) : [];
        };
        const bureau = list('BUREAU'), townNews = list('TOWN_NEWS');
        ok(bureau.length >= 6 && townNews.length >= 6
          && bureau.every((b) => /Bureau|ICB|Expanse Branch|checkpoint|Construction Co/i.test(b)),
          'a question for the Bureau and a town column in every edition, and every question is about the Bureau and its friends',
          bureau.length + ' questions, ' + townNews.length + ' town items');
        const hidden = /Alpine|Jenkins|53rd|Release Act|Convict|Subject|P&JCC|Pontiac|manifest|Robert|queen|Michael/i;
        const leaks = bureau.concat(townNews).filter((l) => hidden.test(l));
        ok(leaks.length === 0, '⚠⚠ …and nothing in it comes off a hidden page or a slow-rolled card', leaks.join(' | ') || 'clean');
        ok(!/\b(barks?|woofs?|growls?)\b|Princess (said|says)|(Milo|Crockett) (said|says)|Argus (said|says)/i.test(bureau.concat(townNews).join(' ')),
          '…and no animal says a word in it  [ONLY HUMANS TALK]');
        ok(/TownPaper\.pick\(TOWN_NEWS, "town"\)/.test(fnGd(pap8, 'edition')) && /TownPaper\.pick\(BUREAU, "bureau"\)/.test(fnGd(pap8, 'edition'))
          && /SkyDaily\.hash_str\(TownSeason\.date_key\(\) \+ "#" \+ salt\)/.test(fnGd(pap8, 'pick')),
          '…picked by the date, so everybody in town reads the same edition');
        ok(/TownClock\.time_text\(TownClock\.lamps_on\(\)\)/.test(pap8) && /TownClock\.time_text\(TownClock\.lamps_on\(\)\)/.test(mkt8),
          '…and the market hours it prints are the real dusk, not a typed hour');

        const num = (re) => { const m = re.exec(clk8); return m ? parseFloat(m[1]) : NaN; };
        const LAT = num(/const LATITUDE := ([\d.]+)/), NOON = num(/const SOLAR_NOON := ([\d.]+)/);
        const sunFn = fnGd(clk8, 'sun');
        ok(/deg_to_rad\(23\.44\) \* sin\(TAU \* \(float\(day_of_year\(\)\) - 81\.0\) \/ 365\.0\)/.test(sunFn)
          && /acos\(clampf\(c, -1\.0, 1\.0\)\)/.test(sunFn) && /1\.0 if _dst\(\) else 0\.0/.test(sunFn),
          'the sun rises and sets by the date: declination, latitude and daylight saving');
        const sunAt = (doy, dst) => {
          const d2r = Math.PI / 180, decl = 23.44 * d2r * Math.sin(2 * Math.PI * (doy - 81) / 365);
          const half = Math.acos(Math.max(-1, Math.min(1, -Math.tan(LAT * d2r) * Math.tan(decl)))) / d2r / 15;
          return [(NOON + (dst ? 1 : 0) - half) * 60, (NOON + (dst ? 1 : 0) + half) * 60];
        };
        const dec = sunAt(355, 0), jun = sunAt(172, 1);
        ok(dec[1] < 17 * 60 + 15 && dec[0] > 7 * 60 + 45 && jun[1] > 20 * 60 + 45 && jun[0] < 6 * 60 + 15,
          '⭐ …so December is dark before 5:15 pm and June is light past 8:45 — computed from the constants',
          'Dec ' + Math.round(dec[0]) + '-' + Math.round(dec[1]) + ' min, Jun ' + Math.round(jun[0]) + '-' + Math.round(jun[1]) + ' min');
        const ease = fnGd(clk8, '_ease');
        ok(/s\.x - 90\.0, s\.x - 35\.0, s\.x \+ 5\.0, s\.x \+ 60\.0, noon, s\.y - 150\.0,/.test(ease)
          && /s\.y - 60\.0, s\.y - 5\.0, s\.y \+ 30\.0, s\.y \+ 80\.0\]/.test(ease) && /smoothstep\(a, b, m\)/.test(ease),
          'the look of the day is placed against the sun and eased, never stepped on the hour');
        ok(/return _ease\(\[NIGHT_TINT, BLUE_HOUR, SUNRISE, MORNING_TINT, MIDDAY, AFTERNOON_TINT, GOLDEN, SUNSET, DUSK, NIGHT_TINT\]\)/.test(fnGd(clk8, 'tint')),
          '…night, blue hour, sunrise, morning, midday, afternoon, golden hour, sunset, dusk, night');
        ok(/blend_mode = CanvasItemMaterial\.BLEND_MODE_ADD/.test(fnGd(twn8, '_light_the_sky'))
          && /layer\.layer = 1/.test(fnGd(twn8, '_light_the_sky')) && /_skylight\.color = TownClock\.glow\(\)/.test(fnGd(twn8, '_retime')),
          '⚠ …with light ADDED at sunrise and golden hour, because a tint can only darken');
        ok(/return m < s\.x \+ 10\.0 or m >= s\.y - 15\.0/.test(fnGd(clk8, 'is_dark')) && /return int\(sun\(\)\.y - 15\.0\)/.test(fnGd(clk8, 'lamps_on')),
          '…and the lamps come on at the real dusk');

        ok(/return TownClock\.time_text\(\)/.test(fnGd(zn8, 'clock_text')) && /_dial\.draw\.connect\(_draw_dial\)/.test(zn8)
          && /clock_text\(\)/.test(fnGd(zn8, '_draw_dial'))
          && /if m == _shown_minute:\s*\n\s*return/.test(fnGd(zn8, '_tick_clock')) && /_dial\.queue_redraw\(\)/.test(fnGd(zn8, '_tick_clock')),
          'a clock in the HUD: a face and the time, repainted when the minute turns');
        ok(/_dial\.position = Vector2\(w - 110\.0 \* k, 62\.0 \* k\)/.test(fnGd(zn8, '_scale_hud'))
          && !/time_text|clock_text/.test(fnGd(zn8, '_paint_hud')),
          '⚠⚠ …under the Journal tab and NOT in the row: on a 390-wide phone the row has no room left (measured 970 and 791 against a tab at 761)');

        ok(tune('drain_minutes') > 0 && /body\.drain\(_poll\.wait_time\)/.test(fnGd(gs8, '_tick')),
          'energy drains with the clock, on the tick that already runs');
        const dr = fnGd(gs8, 'drain');
        ok(/if energy <= 0:\s*\n\s*return/.test(dr) && /energy -= 1/.test(dr) && /if energy % tune\.game_cost == 0:\s*\n\s*GameState\.save_state\(\)/.test(dr),
          '⚠ …never below empty, and saved only when a game\'s worth is gone: every save banks a row on the site');
        ok(/Tuning\.now\(\)\.drain_minutes/.test(jr8) && /TownClock\.sun\(\)/.test(jr8),
          '…and the journal says so, along with sunrise and sunset');
      }

      /* ══ 37 · THE PAPER, THE CALENDAR, THE CAMERA, THE DAILY, THE POST, THE MARKET, THE MAP ══ */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const hap = code(rd('haptics.gd')), aud = code(rd('town_audio.gd')), gst = code(rd('game_state.gd'));
        const zn = code(rd('zone.gd')), twn = code(rd('town.gd')), pap = code(rd('paper.gd'));
        const sea = code(rd('season.gd')), sart = code(rd('season_art.gd')), dor = code(rd('door.gd'));
        const pho = code(rd('photo.gd')), hal = code(rd('hall.gd')), sky = code(rd('sky_daily.gd'));
        const arc9 = code(rd('arcade.gd')), mail = code(rd('mailbox.gd')), mkt = code(rd('market.gd'));
        const mapg = code(rd('map.gd')), jr9 = code(rd('journal.gd'));

        /* ── #9 · THE BUZZ ──. */
        ok(/if GameState\.sound_on:\s*\n\s*TownHaptics\.buzz\(\)/.test(fnGd(aud, 'piece_landed')),
          'a piece landing buzzes the phone, and the mute silences the buzz with the thunk');
        ok(/if OS\.has_feature\("web"\):\s*\n\s*JavaScriptBridge\.eval\(JS % ms, true\)/.test(fnGd(hap, 'buzz')),
          '…through one snippet, on the web only');
        const buzzJs = ((/const JS := """([\s\S]*?)"""/.exec(rd('haptics.gd')) || [])[1] || '');
        const buzz = (o) => page.evaluate((src, o) => {
          const old = document.getElementById('ct-buzz');
          if (old) old.remove();
          const calls = [];
          Object.defineProperty(navigator, 'vibrate', { configurable: true,
            value: o.vibrate ? (ms) => { calls.push(ms); return true; } : undefined });
          const mm = window.matchMedia;
          window.matchMedia = (q) => ({ matches: /coarse/.test(q) ? !!o.coarse : false });
          const keep = document.createElement('input');
          document.body.appendChild(keep);
          keep.focus();
          let flips = 0;
          const spy = (e) => { if (e.target && e.target.type === 'checkbox') flips++; };
          document.addEventListener('click', spy, true);
          let r = '';
          try { r = (0, eval)(src.replace('%d', '18')); } catch (e) { r = 'THREW ' + e.message; }
          const out = { r, calls, flips, sw: !!document.querySelector('#ct-buzz input[switch]'),
                        kept: document.activeElement === keep };
          document.removeEventListener('click', spy, true);
          window.matchMedia = mm;
          delete navigator.vibrate;
          keep.remove();
          return out;
        }, buzzJs, o);
        const android = await buzz({ vibrate: true, coarse: true });
        ok(android.r === 'vibrate' && android.calls.join() === '18' && !android.sw,
          '…an Android phone gets navigator.vibrate(18)', JSON.stringify(android));
        const iphone = await buzz({ vibrate: false, coarse: true });
        ok(iphone.r === 'switch' && iphone.sw && iphone.flips === 1 && iphone.kept,
          '…an iPhone, which has no vibrate, gets the switch haptic and keeps its focus', JSON.stringify(iphone));
        const mac = await buzz({ vibrate: false, coarse: false });
        ok(mac.r === 'none' && !mac.sw && mac.flips === 0 && mac.kept,
          '⚠ …and desktop Safari, which has no vibrate either, gets nothing — its keys stay with the town',
          JSON.stringify(mac));
        ok(/had\.focus\(\{ preventScroll: true \}\)/.test(buzzJs),
          '…the switch hands focus straight back to whatever had it');

        /* ── #1 · THE PAPER ──. */
        const tp = fnGd(gst, 'turn_paper');
        ok(/if not paper_fresh\(\):\s*\n\s*return/.test(tp) && /"was": paper\.get\("now", \{\}\)/.test(tp),
          'the paper\'s "since your last paper" moves once a day, not once a read');
        const sv9 = fnGd(gst, 'save_state'), ld9 = fnGd(gst, 'load_state'), push9 = fnGd(gst, 'push_to_site');
        ok(['"paper": town.paper', '"post_seen": town.post_seen', '"finale_seen": story.finale_seen'].every((k) => sv9.includes(k))
          && /paper = d\.get\("paper"/.test(ld9) && /post_seen = str\(d\.get\("post_seen"/.test(ld9)
          && /finale_seen = bool\(d\.get\("finale_seen"/.test(ld9)
          && !/paper|post_seen|finale_seen/.test(push9),
          '⚠ what you have read and seen is saved on this device and deliberately NOT synced');
        ok(/var paper := TownPaper\.new\(\)/.test(fnGd(zn, '_build_hud'))
          && /paper\.shown\.connect\(func\(on: bool\) -> void: _hud\.visible = not on\)/.test(fnGd(zn, '_build_hud')),
          '…every room carries the paper, and the HUD row steps out from under it');
        ok(/get_first_node_in_group\("town_cover"\) != null/.test(fnGd(zn, 'covered'))
          && /Time\.get_ticks_usec\(\) - _uncovered_us < 150000/.test(fnGd(zn, 'covered'))
          && /TownZone\.uncovered\(\)/.test(fnGd(pap, 'close')),
          '⚠⚠ the Enter that closes the paper cannot reopen it: a closed cover counts for 150ms');
        ok(/while fs > 10 and _column_height/.test(fnGd(pap, '_paint')),
          '…and the paper fits by bringing the type down — nothing in this town scrolls');
        ok(/GameState\.town\.paper_was\(\)/.test(fnGd(pap, '_lead')) && /npc\.away_days\.has\(wd\)/.test(fnGd(pap, '_around')),
          '⭐ every line is read off the save or the calendar — never a guess');
        ok(!/Arcade|THE ARCADE/.test(pap),
          '⛑ and it prints nothing about the Arcade, which came off the map on 2026-10-03  (a paper that reports what is not there is a town lying in print)');
        ok(/TownClock\.lamps_on\(\)/.test(pap) && /TownClock\.lamps_on\(\)/.test(mkt) && !/opens at \d/.test(pap + mkt),
          '…and the paper and the market read the same hour off the clock');
        ok(/TownPaper\.Stand\.new\(\)/.test(twn), '…sold from a stand in the town');

        /* ── #2 · THE CALENDAR ──. */
        const TIME = fs.readFileSync(path.join(ROOT, '_includes/pjcc-time.js'), 'utf8');
        const siteSeason = ((/function season\(\) \{[\s\S]*?(return \(mo[^;]*;)/.exec(TIME)) || [])[1] || '';
        const jsMonth = (mo) => { try { return new Function('mo', siteSeason)(mo); } catch (e) { return '?'; } };
        const w = /if m == 12 or m <= (\d+):\s*\n\s*return WINTER/.exec(sea);
        const sp = /if m <= (\d+):\s*\n\s*return SPRING/.exec(sea);
        const su = /if m <= (\d+):\s*\n\s*return SUMMER/.exec(sea);
        const gdMonth = (m) => !(w && sp && su) ? '?' : (m === 12 || m <= +w[1]) ? 'winter'
          : m <= +sp[1] ? 'spring' : m <= +su[1] ? 'summer' : 'fall';
        const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        ok(siteSeason && months.every((m) => jsMonth(m) === gdMonth(m)),
          '⭐⭐ the town\'s seasons are the site sky\'s quarters, month for month',
          months.map((m) => m + ':' + gdMonth(m)[0] + '/' + jsMonth(m)[0]).join(' '));
        ok(/T\.season \? T\.season\(\)/.test(sea) && /ds: T\.dateStr\(\)/.test(sea)
          && /var s := str\(site\(\)\.get\("season", ""\)\)/.test(fnGd(sea, 'now')),
          '…and on the site it asks PJCC_TIME first, so the town and the page agree on the day');
        ok(/season == TownSeason\.WINTER and TownSeason\.weather\(\) == "snow"/.test(sart),
          'snow falls only on a day the site sky is snowing');
        ok(/z\.outdoors and TownSeason\.now\(\) == TownSeason\.WINTER/.test(fnGd(dor, '_draw')),
          '…and lies on roofs outdoors only');
        const outdoorsSet = GD_LIST.filter((f) => f.endsWith('.gd'))
          .filter((f) => /^\s*outdoors = true/m.test(code(rd(f))));
        ok(outdoorsSet.join() === 'town.gd', '…where the town is the one place that is outdoors', outdoorsSet.join());
        ok(/if TownSeason\.december\(\):\s*\n\s*var tree := SeasonArt\.FirTree\.new\(\)/.test(twn),
          'the tree goes up in December and not before');
        ok(!/rand[fi]/.test(fnGd(sart, 'ground') + fnGd(sart, '_drift')), '…and a leaf on the ground is salted, not rolled: it must not crawl');
        /* his, 2026-12-01: "the white circles in checker town... Is that snow?" and "Re-draw the snow but be basic with it" */
        ok(/TownSeason\.WINTER:\s*_drift\(ci, at, h\)/.test(fnGd(sart, 'ground')) && !/draw_circle/.test(fnGd(sart, '_drift'))
          && /ci\.draw_rect\(b, SNOW\)/.test(fnGd(sart, '_drift')) && /SNOW_DK/.test(fnGd(sart, '_drift')),
          '⭐ a drift of snow is ragged bars, white all through with blue underneath, and never a circle  (his: the round ones did not read as snow)');

        /* ── #3 + #7 · THE CAMERA AND THE GALLERY ──. */
        ok(/PhotoMode\.Tripod\.new\(\)/.test(hal) && /add_child\(PhotoMode\.new\(self\)\)/.test(hal),
          'the Assembly has a camera on a tripod');
        ok(/if n is CanvasLayer and n != self/.test(fnGd(pho, '_hide_chrome'))
          && /\["town_player", "touch_pad"\]/.test(fnGd(pho, '_hide_chrome'))
          && /n\.visible = true/.test(fnGd(pho, 'close')) && /make_current\(\)/.test(fnGd(pho, 'close')),
          '…the frame loses the HUD, the box, the pad and you, and Done gives every one of them back');
        ok(/JavaScriptBridge\.download_buffer\(img\.save_png_to_buffer\(\)/.test(fnGd(pho, 'take')),
          '…Take it hands the phone a real PNG');
        ok(/if full and not GameState\.story\.finale_seen:/.test(fnGd(hal, '_refresh'))
          && /GameState\.story\.finale_seen = true/.test(fnGd(pho, 'finale')),
          '⭐ the finale plays in the gallery once, the first time the board is full');
        const hallConsts = new Set([...hal.matchAll(/^const ([A-Z_]+) :?=/gm)].map((m) => m[1]));
        const asked = [...new Set([...pho.matchAll(/C\.get\("([A-Z_]+)"/g)].map((m) => m[1]))];
        ok(/get_script_constant_map\(\)/.test(pho) && asked.length >= 7 && asked.every((k) => hallConsts.has(k)),
          '⚠ the gallery paints with the ROOM\'s own constants, so the two pictures cannot disagree',
          asked.filter((k) => !hallConsts.has(k)).join(' ') || asked.length + ' read');
        ok(/GameState\.board\.cell_of\(slot\) if won else GameState\.board\.home_cell\(slot\)/.test(fnGd(pho, '_paint_gallery'))
          && /GameState\.board\.board_cell\(f\)\.x/.test(fnGd(pho, '_paint_gallery')),
          '…and stands every piece where GameState says it stands');

        /* ── #4 · THE DAILY ON THE CABINET ──. */
        const SR = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_sky_run.html'), 'utf8');
        const spawnJs = fn(SR, 'spawnEnemy');
        const draws = (spawnJs.match(/\brr\(/g) || []).length + (spawnJs.match(/\br\(\)/g) || []).length - 1;
        const reg1 = (/\{ id:1,[^}]*pool:\[([^\]]*)\]/.exec(SR) || [])[1] || '';
        const gdPool = ((/const POOL := \[([^\]]*)\]/.exec(sky) || [])[1] || '').replace(/"/g, "'").replace(/\s/g, '');
        const enemy = (t) => (new RegExp(t + ':\\s*\\{[^}]*r:(\\d+), spd:(\\d+)').exec(SR) || []).slice(1).join('/');
        ok(/const W = 440, H = 640;/.test(SR) && /const W := 440\.0/.test(sky) && /const H := 640\.0/.test(sky)
          && reg1.replace(/\s/g, '') === gdPool
          && enemy('pawn') === '13/78' && /"pawn": 13\.0/.test(sky) && /"pawn": 78\.0/.test(sky)
          && enemy('bishop') === '14/70' && /"bishop": 14\.0/.test(sky) && /"bishop": 70\.0/.test(sky),
          '⭐⭐ the cabinet\'s field, region-one pool and enemy sizes are Sky Run\'s', reg1 + ' vs ' + gdPool);
        ok(/const groups = 2 \+ Math\.floor\(waveIdx\/2\);/.test(SR) && /for g in 2:/.test(sky)
          && /const n = 3 \+ Math\.floor\(\(region \+ waveIdx\)\/2\);/.test(SR) && /var n := 3/.test(sky)
          && /const gap = Math\.max\(0\.26, 0\.62 - region\*0\.04 - waveIdx\*0\.02\);/.test(SR) && /maxf\(0\.26, 0\.62 - 0\.04\)/.test(sky)
          && /let t = G\.time \+ 0\.5;/.test(SR) && /var at := 0\.5/.test(sky) && /t \+= 0\.7;/.test(SR) && /at \+= 0\.7/.test(sky),
          '…and so are the opening wave\'s groups, counts and timing');
        ok(/SRNG = daily \? mulberry32\(hashStr\('sky-run\|waves\|'\+day\)\) : null;/.test(SR)
          && /hash_str\("sky-run\|waves\|" \+ day\)/.test(sky)
          && /a=a\+0x6D2B79F5\|0; var t=Math\.imul\(a\^a>>>15,1\|a\); t=t\+Math\.imul\(t\^t>>>7,61\|t\)\^t; return \(\(t\^t>>>14\)>>>0\)\/4294967296;/.test(SR)
          && /0x6D2B79F5/.test(sky) && /imul\(a \^ \(a >> 15\), 1 \| a\)/.test(sky)
          && /imul\(t \^ \(t >> 7\), 61 \| t\)\) & SkyDaily\.M32\) \^ t/.test(sky) && /\(t \^ \(t >> 14\)\)/.test(sky),
          '…seeded the same way, through the same generator');
        ok(draws === 6 && /const DRAWS_PER_SPAWN := 6/.test(sky)
          && (SR.match(/srnd\(\)/g) || []).length === 2 && (SR.match(/\|\| srnd/g) || []).length === 1,
          '⚠⚠ and only genWave and spawnEnemy draw from the Daily stream, six draws a spawn — or the port is a guess',
          draws + ' draws');
        ok(/\(a \* \(b >> 16\)\) & 0xFFFF/.test(fnGd(sky, 'imul')),
          '⚠ Math.imul is split in 16-bit halves: a u32 × u32 can pass 2^63, undefined in C++ even where this build wraps');
        ok(/SkyDaily\.opening_wave\(TownSeason\.date_key\(\)\)/.test(fnGd(arc9, '_sky_live'))
          && /PJCC_TIME\.dateStr\(\)/.test(fn(SR, 'dayKey')),
          '…and the cabinet plays the date the game itself calls today');

        /* ── #5 · THE POST ──. */
        const loadPost = fn(PROF, 'loadTownPost');
        ok(/PJCC\.townPost = function/.test(PROF) && loadPost
          && !/\.insert\(|\.update\(|\.upsert\(|\.delete\(|rpc\(/.test(loadPost),
          'the post READS: nothing in it writes a row');
        ok(/from\('profiles'\)\.select\('id,codename'\)/.test(loadPost)
          && /from\('scores'\)\.select\('user_id,game,score,created_at'\)/.test(loadPost)
          && /from\('game_stats'\)\.select\('user_id,game,best_score'\)/.test(loadPost),
          '…only the public columns a player card already shows');
        {
          const ctx = { PJCC_GAMES: [{ slug: 'sky-run', name: 'Sky Run' }, { slug: 'tower-defense' },
            { slug: 'notation-run', name: 'Notation Blitz' }], POST_MAX: 3 };
          ctx.window = ctx;
          require('vm').runInNewContext(fn(PROF, 'gameName') + '\n' + fn(PROF, 'townLetters') +
            '\nthis.out = townLetters({ u1: "ACE", u2: "BEE" }, [' +
            '{ user_id: "u1", game: "sky-run", score: 90, created_at: "3" },' +
            '{ user_id: "u2", game: "park-bot", score: 5, created_at: "3" },' +
            '{ user_id: "u1", game: "sky-run", score: 50, created_at: "2" },' +
            '{ user_id: "u2", game: "tower-defense", score: 0, created_at: "2" },' +
            '{ user_id: "u2", game: "sky-run", score: 70, created_at: "2" },' +
            '{ user_id: "u1", game: "tower-defense", score: 7, created_at: "1" },' +
            '{ user_id: "u2", game: "notation-run", score: 1, created_at: "0" }],' +
            ' { "u2|sky-run": 120 }, function (g) { return g === "sky-run" ? 64 : 0; });', ctx);
          const L = ctx.out || [];
          ok(L.length === 3 && L[0].who === 'ACE' && L[0].score === 90 && L[1].who === 'BEE'
            && L[1].best === 120 && L[0].mine === 64 && L[0].name === 'Sky Run' && L[2].name === 'Tower Defense',
            '⭐ one letter per player per game, the newest, capped — and named the way the hall names it',
            JSON.stringify(L));
          ok(!L.some((l) => l.score <= 0 || l.game === 'park-bot'),
            '⚠⚠ …and a zero, or an id that is not a game, is not news — both are banked on the live table',
            JSON.stringify(L.map((l) => l.game + ':' + l.score)));
        }
        await page.evaluate(() => PJCC.townPost());
        await new Promise((r) => setTimeout(r, 120));
        ok((await page.evaluate(() => (PJCC.townPost() || {}).state)) === 'signed-out',
          '…and signed out it says so instead of pretending the box is empty');
        const letterKeys = [...new Set([...fnGd(mail, 'letter').matchAll(/l\.get\("(\w+)"/g)].map((m) => m[1]))].sort();
        ok(letterKeys.join() === 'at,best,game,mine,name,score,who',
          '⚠⚠ a letter is built from a name, a game and numbers — no field a person could have typed',
          letterKeys.join());
        ok(/str\(\(l as Dictionary\)\.get\("at", ""\)\) > post_seen/.test(fnGd(gst, 'post_unread'))
          && /post_seen = newest/.test(fnGd(gst, 'read_post')),
          '…the flag is up for letters newer than the last one read');
        ok(/pjcc-games-data\.js/.test(fs.readFileSync(path.join(ROOT, 'games/checker-town/index.html'), 'utf8')),
          '…and the town\'s page loads the games registry the letters name games from');

        /* ── #6 · THE NIGHT MARKET ──. */
        ok(/GameState\.people\.buy_scout\(GameState\.board\.key_at\(slot\)\)/.test(mkt) && !/ore\s*[-+]=/.test(mkt)
          && /GameState\.people\.SCOUT_ORE/.test(mkt),
          '⭐ a scorebook page is the face-to-face price, down the same buy_scout path');
        ok(/if not TownClock\.is_dark\(\):\s*\n\s*say\("Shuttered/.test(mkt),
          '…open after dark and shuttered by day, on the wall clock');
        ok(/GameState\.people\.met_at\(i\)/.test(mkt) && /return GameState\.people\.met_at\(slot\)/.test(fnGd(jr9, '_met')),
          '…stocked with people you have MET, by the journal\'s own definition');
        ok(/NightMarket\.new\(\)/.test(twn) && /func retime\(\) -> void:/.test(mkt),
          '…and it lights with the lamps');

        /* ── #8 · THE MAP ──. */
        ok(new RegExp('const MAP_TAB := ' + (((/const TABS := \[([^\]]*)\]/.exec(jr9) || [])[1] || '').split(', ').indexOf('"Map"')) + '\\b').test(jr9)
           && /k\.keycode == KEY_M\) or Pad\.hit\(event, Pad\.MINUS\)/.test(jr9) && /_paint_map\(f\)/.test(jr9),
          'M, or the journal\'s Map tab, opens the map');
        const cap = fnGd(mapg, 'capture');
        ok(/not n2\.visible/.test(cap) && /not \(n is TownNPC\)/.test(cap),
          '⚠⚠ the map shows only places the town is showing — no people, and nothing hidden');
        /* ⛑⛑ fnGd() TAKES THE FIRST `func _draw(` IN THE FILE. */
        ok(twn.indexOf('func _draw(') < twn.indexOf('class '),
          '⛑⛑ town.gd\'s OWN _draw() comes before its first inner class',
          'six checks reach the ground through fnGd(twn, \'_draw\') and it takes the first match');
        /* ⛑ THE CAPTURE MOVED INTO _furnish() ON 2026-09-27 — it has to run BEFORE the window
           cull or the journal draws one fifth of the town. Same call, earlier. */
        ok(/for r in _roads\(\):/.test(fnGd(twn, '_draw_roads')) && !/Rect2\(/.test(fnGd(twn, '_draw_roads'))
          && /TownMap\.capture\(self, GROUND_RECT, \[/.test(twn)
          && /_roads\(\), GROUND\)/.test(fnGd(twn, '_furnish'))
          && /SAND_RECT/.test(fnGd(twn, '_draw')) && /SAND_RECT/.test(fnGd(twn, '_region')),
          '…drawn from the same rects the ground is painted from');
        /* ⛑⛑ AND IN THE SAME COLORS. journal.gd had "22301f" typed into it. */
        /* ⚠ THE GROUND FILL, NOT "no hex anywhere in _paint_map". */
        ok(/_body\.draw_rect\(to\.call\(g\), TownMap\.ground_tint\)/.test(jr9)
          && /ground_tint = tint/.test(cap),
          '⛑⛑ the minimap asks the town what color its ground is instead of remembering it');
        /* ⚠⚠ EVERY PATCH THAT IS NOT THE GROUND HAS TO BE IN THE AREA LIST. */
        /* ⛑ THE LIST MOVED INTO _furnish() WITH THE CAPTURE (2026-09-27), ahead of the cull. */
        for (const a of ['LAWN', 'SHORE', 'SAND_RECT', 'YARD', 'WATER_RECT'])
          ok(new RegExp('\\{ "rect": ' + a + ', "color": ').test(fnGd(twn, '_furnish')),
            '   …and ' + a + ' is on it');
        ok(/if t\.intersects\(box\):/.test(fnGd(jr9, '_paint_map')),
          '…and on a phone a name that would land on another name is left off');
      }

      /* ══ 36 · A PHONE CAN READ THE TOWN, AND A SAVE CANNOT EAT ITSELF (2026-09-14) ══ */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const mineG = code(rd('mine.gd')), spc = code(rd('speech.gd')), zn = code(rd('zone.gd'));
        const cardG = code(rd('npc_card.gd')), tuiG = code(rd('town_ui.gd')), plG = code(rd('player.gd'));
        const gst = code(rd('game_state.gd')), jr = code(rd('journal.gd'));
        const over = fnGd(mineG, '_process').split('return')[0];
        ok(/pad\.take_accept\(\)/.test(over) && /_leave\(\)/.test(over),
          "the Sand Mine's result screen leaves on the pad's USE — a phone has no Enter");
        const fin = fnGd(mineG, '_finish');
        ok(/PROCESS_MODE_DISABLED/.test(fin) && /player\.set_physics_process\(false\)/.test(fin),
          '…and the run stops where it ends: the pieces and your feet');
        /* ⚑ 2026-10-13: the words are Pad's now, so a controller is named too ("press A"). */
        ok(/Pad\.use_words\(\)\]/.test(fin) && /return "tap USE" if TouchPad\.probably_touch\(\) else "press ENTER"/.test(fnGd(rd('pad.gd'), 'use_words')),
          '…and the line names the input you have');
        const hud = fnGd(mineG, '_layout_hud');
        ok(/TownZone\.ui_scale\(self\)/.test(hud) && /int\(42\.0 \* k\)/.test(hud) && /int\(20\.0 \* k\)/.test(hud),
          "…and the mine's HUD is scaled for the window");
        const place = fnGd(spc, '_place_all');
        ok(/var xf := vp\.get_canvas_transform\(\)/.test(place) && /xf \* world/.test(place) && !/get_screen_center_position/.test(spc),
          'a bubble is projected through the canvas transform, zoom included', 'on a phone the old arithmetic missed by 96 units');
        ok(/TownZone\.ui_scale\(self\)/.test(place) && /_fit\(b\.label, k\)/.test(place) && /int\(18\.0 \* k\)/.test(fnGd(spc, '_fit')),
          "…and its type is scaled for the window");
        ok(/Speech\.no_break\(text\)/.test(fnGd(spc, 'show_over')) && /\(\?<=\[A-Za-z0-9\]\)-\(\?=\[A-Za-z0-9\]\)/.test(spc),
          'a hyphenated name never breaks across a line');
        ok(/get_canvas_transform\(\) \* world/.test(fnGd(cardG, '_to_screen')) && /affine_inverse\(\) \* mouse/.test(cardG)
          && !/get_screen_center_position/.test(cardG), 'the relationship card projects the same way, in both directions');
        ok(/int\(16\.0 \* k\)/.test(fnGd(cardG, '_paint')), "…and is drawn at the window's scale");
        ok(/ui_scale\(n\) \/ maxf\(z, 0\.01\)/.test(fnGd(zn, 'read_scale')), "world text has a read scale off the camera's zoom");
        for (const f of ['npc.gd', 'door.gd', 'exit_door.gd']) {
          ok(/TownZone\.read_scale\(self\)/.test(code(rd(f))), '…' + f + ' draws its words with it');
        }
        ok(/propagate_call\("queue_redraw"\)/.test(fnGd(zn, '_scale_hud')), '…and a resized window redraws them');
        const paintHud = fnGd(zn, '_paint_hud');
        ok(/get_visible_rect\(\)\.size\.x - 150\.0 \* k/.test(paintHud) && /fs = maxi\(int\(float\(fs\) \* 0\.7\), int\(float\(fs\) \* room \/ tw\)\)/.test(paintHud)
          && /_stat\.add_theme_font_size_override\("font_size", fs\)/.test(paintHud) && !/font_size/.test(fnGd(zn, '_scale_hud').split('_tab')[0]),
          'the stat row is measured against the Journal tab, and one function owns its size', 'on a 390-wide phone "Energy 100/100" ran under the tab');
        ok(/_fit_row\(b, int\(17\.0 \* k\)/.test(fnGd(tuiG, '_layout')) && /int\(float\(fs\) \* 0\.7\)/.test(fnGd(tuiG, '_fit_row')),
          'a menu row shrinks to fit before it clips');
        const uin = fnGd(tuiG, '_unhandled_input');
        ok(/is_action_pressed\("ui_down"\)/.test(uin) && /is_action_pressed\("ui_accept"\) and _row >= 0/.test(uin),
          'the menu answers the keys the hint names: up, down and accept');
        ok(/if not _opts\[i\]\.disabled:/.test(fnGd(tuiG, '_step_row')), '…and skips a row you cannot take');
        ok(/_closed_us = Time\.get_ticks_usec\(\)/.test(fnGd(tuiG, 'close')) && /_closed_us = Time\.get_ticks_usec\(\)/.test(fnGd(tuiG, 'close_saying')),
          '…both ways out of a conversation stamp the close');
        /* ⚠ 2026-10-10: one `shut` for both ways in — the press, and a tap on the glass. */
        ok(/var shut: bool = u != null and u\.just_closed\(\)/.test(fnGd(plG, '_process'))
           && /if used and _active != null and not shut:/.test(fnGd(plG, '_process'))
           && /if tap\.is_finite\(\) and not shut:/.test(fnGd(plG, '_process')),
          '…and the press that closed it cannot reopen it  (nor can a tap)');
        const sv = fnGd(gst, 'save_state'), ld = fnGd(gst, 'load_state');
        ok(/FileAccess\.open\(_path\("\.tmp"\), FileAccess\.WRITE\)/.test(sv) && /rename_absolute\(_path\("\.tmp"\), _path\(\)\)/.test(sv),
          'a save is written aside and swapped in  (whichever of the two saves is in play)');
        ok(/rename_absolute\(_path\(\), _path\("\.bak"\)\)/.test(sv), '…keeping the one before it');
        ok(/for p in \[_path\(\), _path\("\.tmp"\), _path\("\.bak"\)\]:/.test(ld), '…and a torn save falls back instead of starting Day 1');
        ok(/GameState\.board\.check_site_unlocks\(\)[\s\S]*site_scores/.test(fnGd(jr, 'open')), 'the Journal fills a met price before it draws');
      }

      /* ══ 39 · THE STORY PICKS (2026-09-21) ══ */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const npcG = code(rd('npc.gd')), dogG = code(rd('dog.gd')), townG = code(rd('town.gd'));
        const zoneG = code(rd('zone.gd')), gsG = code(rd('game_state.gd')), parkG = code(rd('park.gd'));
        /* ⛑ THREE PLACES PUT PEOPLE DOWN SINCE 2026-09-24 — the square, the Academy and the
           island. Anything that used to ask "is this person in the town?" has to ask all three. */
        const acadG = code(rd('academy.gd')), islG = code(rd('island.gd'));
        const chalG = code(rd('challenger.gd')), jrG = code(rd('journal.gd'));
        const strs = (s) => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);

        /* ⛑⛑ ONLY HUMANS TALK (his rule, 2026-07-15). */
        const coats = /const COATS := \{([\s\S]*?)\n\}/.exec(dogG);
        const animals = coats ? [...coats[1].matchAll(/"([A-Za-z ]+)":/g)].map((m) => m[1]) : [];
        ok(['Princess', 'Milo', 'Argus'].every((a) => animals.includes(a)),
          '⛑⛑ the three dogs are in ONE table, and it is the list of animals', animals.join(' '));
        ok(/c\.animal = TownDog\.is_animal\(name_\)/.test(townG) && /_animal = TownDog\.is_animal\(who\)/.test(parkG)
          && /func wears_model\(\) -> bool:\s*\n\s*return not animal/.test(npcG),
          '…the town and the Pavilion both ask it, and an animal never wears a person');
        /* ⛑⛑ THE THREE OF THEM ARE BUILT IN dog.gd SINCE 2026-09-24, in one CAST table. */
        const castM = /const CAST := \{([\s\S]*?)\n\}/.exec(dogG);
        const spoken = [];
        if (!castM) spoken.push('TownDog.CAST: NOT FOUND');
        const cast = castM ? castM[1] : '';
        for (const a of ['Princess', 'Milo', 'Argus']) {
          const at = cast.indexOf('"' + a + '": {');
          if (at < 0) { spoken.push(a + ': NOT IN THE CAST'); continue; }
          const end = cast.indexOf('\n\t"', at + 4);
          const row = cast.slice(at, end > 0 ? end : cast.length);
          /* ⚠ THE KEYS ARE STRINGS TOO — "key", "elo", "lines" and the slug are not lines. */
          strs(row).filter((s) => / /.test(s)).forEach((s) => {
            if (!s.startsWith(a)) spoken.push(a + ': ' + s);
          });
        }
        const pb = cast;
        for (const a of ['Princess', 'Milo', 'Argus']) {
          const row = new RegExp('"who": "' + a + '"[^\\n]*\\n[^\\n]*"say": "([^"]*)"').exec(gsG);
          if (!row || !row[1].startsWith(a)) spoken.push(a + ' (Assembly): ' + (row ? row[1] : 'NOT FOUND'));
        }
        ok(spoken.length === 0,
          '⛑⛑ …and every line a dog has is what the dog DOES, never a sentence it says',
          spoken.slice(0, 3).join(' | ') || 'Milo, Argus, Princess — town, camp and Assembly');
        ok(/npc\.razz_line if npc\.animal else/.test(zoneG) && /if TownDog\.is_animal\(who\):/.test(zoneG),
          '…and a dog’s razz goes out without quotes, even from another room');

        /* the people with a [before] line, by file name (lower case) */
        const bKeys = LINES_ALL.map((f) => f.replace(/\.txt$/, '')).filter((f) => (words(f).before || []).length > 0);
        ok(/if before_line != "" and SMALL_TALK\.has\(who\):\s*\n\s*rows\.append\(\{ "id": "before", "text": "What was it like before\?" \}\)/.test(npcG)
          && bKeys.length >= 6 && bKeys.every((k) => !animals.map((a) => a.toLowerCase()).includes(k)),
          '⭐ "What was it like before?" — a row where somebody remembers, and no animal remembers aloud',
          bKeys.join(', '));
        /* ══ TWO ROWS, TWO PEOPLE — 2026-09-24 ══ */
        /* his: "Take out the What's out this way? and 'What was it like before?' for all
           characters except for Nate and Murphy" */
        const talk = /const SMALL_TALK := \[([^\]]*)\]/.exec(npcG);
        const tNames = talk ? strs(talk[1]) : [];
        ok(tNames.length === 2 && tNames.includes('Jay') && tNames.includes('Murphy'),
          '⛑ only Jay (his Nate at the sea, renamed 10-26) and Murphy are asked what is out this way and what it was like before',
          tNames.join(', ') || 'no SMALL_TALK list');
        ok(/if SMALL_TALK\.has\(who\):\s*\n\s*rows\.append\(\{ "id": "local"/.test(npcG)
          && /rows\.append\(\{ "id": "self", "text": "How have you been\?" \}\)/.test(npcG),
          '…and "How have you been?" stays everybody\'s — it is the row about the person',
          '⚠ a menu with one row left is a character with nothing to say');
        /* ⚠⚠ A LIST OF NAMES, NOT A DELETION. Every line he wrote is still in the files; one
           word puts a character back. Deleting them would make this reversal a rewrite. */
        const stillThere = ['Maxwell', 'Kedar', 'Robert', 'Vince'].filter((n) => bKeys.includes(n.toLowerCase())
          && (words(n).local || []).length > 0);
        ok(stillThere.length === 4,
          '…and nobody\'s words were deleted to do it  [[text-changes-need-approval]]',
          stillThere.join(', ') + ' still have their before-lines on file');

        /* ══ YOUR NOTES LEFT THE CONVERSATION — 2026-09-24 ══ */
        /* his: "Take out 'Let me see what I've got on you' and move it to a different process,
           like the Journal" */
        ok(!/"id": "recall"/.test(chalG) && !/got on you/.test(chalG),
          '⛑ "Let me see what I\'ve got on you" is no longer a thing you say to somebody\'s face',
          '⚠ it was the one row that was not a sentence — you were reading your own notes AT them');
        /* ⚠⚠ MOVED, NOT DELETED. A row taken out of one place and not put in another is a
           feature quietly dropped, and nothing would ever say so. */
        ok(/"wide": true, "b": " "\.join\(PackedStringArray\(facts\)\)/.test(jrG)
          && /GameState\.people\.known_facts\(key\)/.test(fnGd(jrG, '_people_rows')),
          '…and the Journal\'s People tab carries it, under the person it is about',
          '⭐ readable anywhere now, not only while standing in front of them');
        /* ⚠⚠ ONE ROW PER PERSON, NOT ONE PER FACT. Nine people with three facts each is 27
           extra rows and this card does not scroll — the header says so twice. */
        ok(/if not facts\.is_empty\(\):\s*\n\s*out\.append\(\{ "wide": true/.test(jrG)
          && /return _body\.size\.x - 50\.0 \* _k/.test(jrG)
          && /_value\(f, str\(r\.get\("b", ""\)\), 38\.0 \* k, y, _room\(f, r, size, bx\), size, DIM, two\)/.test(jrG),
          '…as ONE row per person that runs the whole card, cut like every other row (or on a second line where the card has one)',
          '⚠ a row per fact would push the People tab off the bottom of a phone');

        /* ══ THE PARK KEEPS HOURS — 2026-09-24 ══ */
        /* his: "close down the park after 11:30pm. Open it back up at 5:30am." */
        ok(/const SHUT_AT := 23 \* 60 \+ 30/.test(parkG) && /const OPEN_AT := 5 \* 60 \+ 30/.test(parkG)
          && /return m >= OPEN_AT and m < SHUT_AT/.test(fnGd(parkG, 'is_open')),
          '⭐ the Park Tables shut at half eleven and open at half five');
        /* ⚠⚠ WALL-CLOCK MINUTES, NOT THE SUN. Everything that LIGHTS this town rides sunset and
           moves with the calendar; in June the sun is still up at half nine. Opening hours are
           three fixed numbers he named. Same argument as TownClock.greeting(). */
        ok(!/phase\(\)|is_dark\(\)|sun\(\)/.test(fnGd(parkG, 'is_open')),
          '…off the wall clock, so the sign says the same thing in June and in December');
        /* ⚠ ONE OWNER. The gate in the square and the room behind it disagreeing about when it
           is open is a bug that only shows itself at 11:31 at night. */
        const grove = townG.slice(townG.indexOf('class TableGrove extends TownDoor:'),
          townG.indexOf('class CheckerShell extends Node2D:'));
        ok(/Pavilion\.is_open\(\)/.test(grove) && !/23|11:30|5:30/.test(grove.replace(/Pavilion\.\w+\(\)/g, '')),
          '…and the gate in the square ASKS the park rather than carrying its own pair of numbers');
        /* ⚠⚠ A REFUSAL, NOT A DEAD DOOR. You walk ONTO this one, so a door that quietly did
           nothing after midnight is indistinguishable from the game having frozen. */
        ok(/if Pavilion\.is_open\(\):\s*\n\s*super\(player\)\s*\n\s*return\s*\n\s*say\("Closed for the night/.test(grove)
          && /Pavilion\.opens_text\(\)/.test(grove),
          '…and it says the hour out loud instead of doing nothing',
          '⚠ walk-in routes through interact() too, so one override covers both ways in');
        /* ⚠ AND THE SIGN CHANGES ON THE MINUTE, off town.gd's _retime walk — not the next time
           somebody happens to wander past. ⚠⚠ relabel(), never set_highlight(): a subclass that
           lights its own prompt lights it at _ready and never puts it down. */
        ok(/func retime\(\) -> void:/.test(grove) && /relabel\(_open_prompt if Pavilion\.is_open\(\)/.test(grove)
          && !/set_highlight\(true\)/.test(grove),
          '…and the prompt and the sign both go gray at half eleven, on the clock tick',
          '[[godot-draw-and-save-traps]]');

        /* ══ THE FENCE, DARKER AND THICKER — 2026-09-24, his ══ */
        const lum = (hex) => {
          const n = parseInt(hex, 16);
          return 0.2126 * (((n >> 16) & 255) / 255) + 0.7152 * (((n >> 8) & 255) / 255)
            + 0.0722 * ((n & 255) / 255);
        };
        const post = /const FENCE_POST := Color\("([0-9a-f]{6})"\)/.exec(townG);
        const rail = /const FENCE_RAIL := Color\("([0-9a-f]{6})"\)/.exec(townG);
        const floorC = /const GROUND := Color\("([0-9a-f]{6})"\)/.exec(townG);
        const sandC = /const SAND := Color\("([0-9a-f]{6})"\)/.exec(townG);
        /* ⚠⚠ AGAINST THE GROUND IT STANDS ON, NOT AN ABSOLUTE. The old rail (6d5636, 0.347) was
           LIGHTER than the desert floor it was drawn on (5b4f34, 0.312) — which is why a fence
           built to say NO read as a line of twigs. */
        ok(post && rail && floorC && sandC && lum(rail[1]) < lum(floorC[1]) * 0.65
          && lum(rail[1]) < lum(sandC[1]) * 0.45 && lum(post[1]) < lum(rail[1]),
          '⛑ the fence is darker than the floor and the sand, and the posts darker than the rails',
          post ? 'post ' + lum(post[1]).toFixed(3) + ' · rail ' + lum(rail[1]).toFixed(3)
            + ' vs floor ' + lum(floorC[1]).toFixed(3) + ' · sand ' + lum(sandC[1]).toFixed(3) : '?');
        /* ⚠ AND THE POSTS CLOSER WITH IT. Widening a rail without closing the gaps makes a
           heavier fence with exactly the same holes in it. */
        const fen = fnGd(townG, '_draw_fence');
        const railW = /FENCE_RAIL, ([\d.]+)\)/.exec(fen);
        const postW = /Rect2\(at\.x - ([\d.]+), at\.y - ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(fen);
        const pitch = /distance_to\(b\) \/ ([\d.]+)\)/.exec(fen);
        ok(railW && postW && pitch && +railW[1] >= 5 && +postW[3] >= 9 && +pitch[1] <= 50,
          '…and thicker: the rails, the posts, and the gaps between them',
          railW ? 'rail ' + railW[1] + ' wide (was 3) · post ' + postW[3] + ' (was 6) · every '
            + pitch[1] + ' units (was 58)' : '?');

        /* ══ KAEDE AND ROBERT CAME INDOORS — 2026-09-24 ══ */
        /* his: "Put Kaede and Robert into the academy building instead of outside" */
        ok(/kaede\.who = "Kaede"/.test(acadG) && /rob\.who = "Robert"/.test(acadG)
          && !/_add_challenger\("Robert"/.test(townG) && !/kaede\.who/.test(townG),
          '⛑ Kaede and Robert are inside the Academy, and in only one file each');
        ok(/rob\.key = "robert"/.test(acadG) && /rob\.elo = 1800/.test(acadG),
          '…and Robert kept his bench seat and his rating through the move', 'robert / 1800');
        /* ⚠⚠ THE ROOM IS 1120 × 760 AND THREE LESSON DOORS TAKE THE TOP OF IT. A door's sign is
           drawn 62 above its roof, so anybody standing high in this room stands in a doorway. */
        const aW = num(acadG, 'W'), aH = num(acadG, 'H'), aT = num(acadG, 'WALL_T');
        const standing = [...acadG.matchAll(/(?:kaede|rob)\.position = Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
          .map((m) => [+m[1], +m[2]]);
        const offFloor = standing.filter(([x, y]) =>
          Math.abs(x) > aW - aT || Math.abs(y) > aH - aT || y < 0 || Math.abs(x) < 70);
        ok(standing.length === 2 && offFloor.length === 0,
          '…both on the floor, in the bottom half clear of the lesson doors, and off the runner',
          offFloor.length ? 'BAD: ' + offFloor.map((p) => p.join(',')).join(' · ')
            : standing.map((p) => p.join(',')).join(' · ') + ' inside ±'
              + (aW - aT) + ', ±' + (aH - aT));

        /* #7 — Maxwell greets you off the board, not off the hearts. */
        ok(/_board_line\(\) if not board_lines\.is_empty\(\) else _line_for\(hearts\)/.test(npcG)
          && (words('Maxwell').board || []).length >= 3 && /GameState\.board\.army_count\(\)/.test(fnGd(npcG, '_board_line')),
          '⭐ Maxwell’s greeting reads how far your board has got');
        /* ⚠⚠ THE DOCK IS STILL HERS, IT IS JUST WINDOW-GATED NOW (2026-09-28). She waits at the
           Assembly, which is in the NORTH, and the dock is in the SOUTH — so in that window she
           is given no water and the night never fires. See section 47: unguarded she walked 893
           units off the painted map to reach it. The behavior is intact and dormant, not cut,
           and it comes back on its own the day her post and the dock share a window. */
        ok(/posmod\(hash\("water\|%d" % d\), 100\)/.test(dogG) && /not TownClock\.is_dark\(\)/.test(fnGd(dogG, '_water_night'))
          && /var wet := LOOKOUT_AT \+ Vector2\(66\.0, 6\.0\)/.test(townG)
          && /dog\.water = wet/.test(townG),
          '⭐ some nights Princess goes to the water, and only after dark  (where she can reach it)');
        const told = strs(dogG).concat(strs(pb)).filter((s) => /tilt|planet|bill|queen|manifest|imagin|pray/i.test(s));
        ok(told.length === 0 && /deg_to_rad\(-20\.0\) if tilt/.test(dogG),
          '⚠⚠ …the tilt is DRAWN, twenty degrees, and not one string explains it',
          told.join(' | ') || 'nobody knows what she is doing');
        /* #3 — the lookout stands on the dock, and its view is a cover the player cannot walk under. */
        const lk = code(rd('lookout.gd'));
        const sea = /const SEA_AT := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(townG);
        const look = /const LOOKOUT_AT := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(townG);
        const deck = sea && [+sea[1] - 270, +sea[2] - 160, 540, 360];
        ok(look && deck && +look[1] >= deck[0] && +look[1] <= deck[0] + deck[2]
          && +look[2] >= deck[1] && +look[2] <= deck[1] + deck[3] && /TownLookout\.new\(\)/.test(townG),
          '⭐ the lookout stands on the dock at the Sea', look ? look[1] + ',' + look[2] : 'no LOOKOUT_AT');
        ok(/add_to_group\("town_cover"\)/.test(lk) && /TownZone\.uncovered\(\)/.test(fnGd(lk, 'close'))
          && /class Vista extends CanvasLayer/.test(lk),
          '…and the view across the water holds the player still, and lets go cleanly');

        /* ══ THE TELESCOPE KNOWS WHAT TIME IT IS ══ */
        /* his: "Can we make it read the user's local time? This is an interesting touch I can take advantage of. Let's put a morning and daytime and nighttime sky on the telescope." */
        const skyFrom = lk.indexOf('var top := Color(');
        const sky = skyFrom < 0 ? '' : lk.slice(skyFrom, lk.indexOf('_grad(Rect2(0.0, 0.0, w, hz)'));
        const dflt = [...sky.matchAll(/var (?:top|low) := Color\("([0-9a-f]{6})"\)/g)].map((m) => m[1]);
        const named = [...sky.matchAll(
          /TownClock\.(\w+):\s*\n\s*top = Color\("([0-9a-f]{6})"\)[^\n]*\n\s*low = Color\("([0-9a-f]{6})"\)/g)];
        const phases = named.map((m) => m[1]).concat(['AFTERNOON (the default)']);
        const looks = named.map((m) => m[2] + m[3]).concat([dflt.join('')]);
        ok(dflt.length === 2 && named.length === 4,
          '⭐ the telescope has a sky for every phase of the clock', phases.join(' \u00b7 '));
        ok(looks.length === 5 && new Set(looks).size === 5,
          '\u2026and no two of them are the same picture',
          new Set(looks).size + ' distinct of ' + looks.length);
        ok(named.some((m) => m[1] === 'MORNING'),
          '\u2026morning among them, which is the one that was missing');
        /* ⭐ AND THE SUN IS WHERE IT REALLY IS - the payoff he asked for by name. */
        const body = fnGd(lk, '_sky_body');
        ok(/TownClock\.sun\(\)/.test(body) && /TownClock\.minute_of_day\(\)/.test(body),
          '⭐ the sun sits on the arc between the real sunrise and the real sunset');
        /* \u26a0\u26a0 `> 0 &&` IS NOT DECORATION. indexOf returns -1 when the call is GONE. */
        const sunAt = lk.indexOf('_sky_body(w, hz, ph)');
        ok(sunAt > 0 && sunAt < lk.indexOf('_tower(x, hz, tw, th'),
          '\u2026drawn, and drawn BEFORE the skyline so the city stands in front of it',
          'after, and a setting sun is a coin pasted over the towers');
        ok(/PackedColorArray\(\[mid, rim, rim\]\)/.test(lk) && !/draw_circle\(at, r \* 2\.6/.test(lk),
          '\u2026and its glow is a real gradient, not a stack of flat discs',
          'one low-alpha circle has a hard edge; six of them have six \u2014 both were rendered');

        /* #1 — Maxwell and your ore fix the town, and every repair is somewhere you can see it. */
        const block = (src, head) => { const a = src.indexOf(head); return a < 0 ? '' : src.slice(a, src.indexOf('\n]', a)); };
        /* ⚑ 2026-10-12: every row also names who likes you more for it (the evening batch's block checks that). */
        const reps = [...block(gsG, 'const REPAIRS := [').matchAll(/\{ "id": "([a-z]+)",\s+"name": "[^"]+",\s+"ore": (\d+),\s+"likes": \[[^\]]*\] \}/g)].map((m) => m[1]);
        const maxw = townG.slice(townG.indexOf('class Maxwell extends TownChallenger:'), townG.indexOf('class Fix extends Node2D:'));
        const placed = (id) => new RegExp('"' + id + '"\\]').test(townG) || new RegExp('fix_id = "' + id + '"').test(townG);
        const unplaced = reps.filter((id) => !placed(id) || !(words('Maxwell')['fix_' + id] || []).length);
        ok(reps.length >= 5 && unplaced.length === 0,
          '⭐ every repair Maxwell offers is drawn in the town and has his line',
          unplaced.length ? 'MISSING: ' + unplaced.join(' ') : reps.join(' '));
        const rep = fnGd(gsG, 'repair');
        ok(/if repairs\.has\(id\) or GameState\.money\.ore < cost:\s*\n\s*return false/.test(rep) && /GameState\.money\.ore -= cost/.test(rep)
          && /town_fixed\.emit\(id\)/.test(rep),
          '…it costs the ore it says, refuses what you cannot afford, and tells the town');

        const parts = [...block(gsG, 'const BOAT := [').matchAll(/\{ "id": "([a-z]+)",\s+"who": "([A-Za-z ]+)",\s+"name": "([^"]+)"/g)]
          .map((m) => ({ id: m[1], who: m[2], name: m[3] }));
        /* ⛑ ROBERT WENT INDOORS 2026-09-24, so "standing in the town" is three files now —
           the square, the Academy and the island. A giver in a room town.gd cannot walk is
           the exact bug that moved PART_LINES into GameState. */
        const placedIn = townG + acadG + islG;
        const people = new Set([...placedIn.matchAll(/_add_challenger\("([^"]+)"|\.who = "([^"]+)"/g)].map((m) => m[1] || m[2]));
        const bad = parts.filter((p) => animals.includes(p.who) || !people.has(p.who) || !(words(p.who).part || []).length);
        ok(parts.length === 6 && bad.length === 0,
          '⭐ six parts, each from a person standing somewhere you can walk to, each with their words',
          bad.length ? 'BAD: ' + bad.map((p) => p.who).join(' ') : parts.map((p) => p.who + ':' + p.id).join(' '));
        /* ⚠⚠ ONE TABLE, READ BY BOTH ROOMS. town.gd hands these out by walking its OWN
           children; a second copy of Robert's sentence in academy.gd is how the two drift. */
        ok(/get: return Lines\.one\(who, "part", _w_part\)/.test(npcG) && !/PART_LINES/.test(townG + acadG + gsG)
          && !/part_line = /.test(townG + acadG),
          '…and Robert\'s reaches him in the Academy out of his own file, read by name in any room',
          '⚠ town.gd once walked its own children, and a giver in another scene silently got the fallback');
        const robert = parts.find((p) => p.who === 'Robert');
        ok(robert && !/plank|wood|timber|nail|tool|hammer|carpent|beam|saw/i.test(robert.id + ' ' + robert.name),
          '⚠⚠ …and Robert’s part is nothing wooden and nothing a carpenter holds',
          robert ? robert.name : 'no Robert');
        ok(/if GameState\.people\.hearts_for\(who\) >= GameState\.town\.BOAT_HEARTS:/.test(npcG) && /const BOAT_HEARTS := 3/.test(gsG),
          '…asked only of somebody who knows you, and the grayed row says how well');
        ok(/if GameState\.town\.boat_done\(\):\s*\n(?:\s*#[^\n]*\n)?\s*if GameState\.worlds\.later\(GameState\.town\.CHESS_CITY_URL\):[\s\S]*?else:\s*\n\s*rows\.append\(\{ "id": "sail", "text": "It's finished\. I'm going\." \}\)/.test(maxw) && !/ceo_beaten/.test(maxw)
          && /open_url\(CHESS_CITY_URL\)/.test(fnGd(gsG, 'sail')) && /url = GameState\.town\.CHESS_CITY_URL/.test(townG),
          '⭐ his answer: it sails when it is FINISHED, not when the CEO falls — to the same city the gate opens on');
        ok(/if m != null and GameState\.town\.boat_done\(\):\s*\n\s*m\.stand_at\(MAXWELL_DOCK\)/.test(townG)
          && /GameState\.town\.boat_changed\.connect\(_seat_maxwell\)/.test(townG),
          '…and when it is, Maxwell is waiting on the dock, every day');
        const merge2 = fn(PROF, 'townMerge');
        ok(/local\.repairs = union\(/.test(merge2) && /local\.boat = union\(/.test(merge2)
          && /for k in \(d\.get\("repairs", \{\}\) as Dictionary\):/.test(gsG) && /for k in \(d\.get\("boat", \{\}\) as Dictionary\):/.test(gsG),
          '⚠ a repair and a boat part are EARNED, so both sides union them');

        /* #9 — Garrett writes from across the water, and his post needs no account. */
        const mbx = code(rd('mailbox.gd'));
        const gl = [...block(gsG, 'const GARRETT := [').matchAll(/"id": "([a-z0-9]+)"[^\n]*\n\s*"text": "([^"]+)"/g)];
        const inter = fnGd(mbx, 'interact');
        ok(gl.length >= 6 && gl.every((m) => /— G\.$/.test(m[2])),
          '⭐ six letters from Garrett, each one signed', gl.map((m) => m[1]).join(' '));
        ok(inter.indexOf('garrett_due()') >= 0 && inter.indexOf('garrett_due()') < inter.indexOf('GameState.town.post()')
          && /or not GameState\.story\.garrett_due\(\)\.is_empty\(\)/.test(mbx),
          '…read BEFORE the account checks, so a signed-out player still gets them, and the flag goes up');
        ok(!/\.who = "Garrett"/.test(townG) && /local\.garrett = union\(/.test(fn(PROF, 'townMerge'))
          && /for k in \(d\.get\("garrett", \{\}\) as Dictionary\):/.test(gsG),
          '…he is not in the town (he is where you are going), and a letter read stays read everywhere');

        /* #10 — Murphy prices you off real numbers and invents none. */
        /* ⛑ ON THE ROAD EAST, THEN ON SHOGI ISLAND (his, 09-24), AND SINCE 2026-10-12 WHERE THE BOOTH
           STOOD: his, "Put the underwriter in his place. Maybe he's a character you may not unlock and
           the game still plays the same." His class is TownMoney.Underwriter; the evening batch's
           block checks when he turns up. Here: nobody else places him, and nothing waits on him. */
        const monG = rd('money.gd');
        const uw = monG.slice(monG.indexOf('class Underwriter extends TownNPC:'));
        ok(/m\.who = "Murphy"/.test(uw) && !/Underwriter|\.who = "Murphy"/.test(code(islG))
          && !/\.who = "Murphy"/.test(townG) && /"who": "Murphy"/.test(gsG)
          && /\{ "p": "p", "who": "Murphy",\s+"key": "",[^\n]*\n\s*"un": \["murphys-law"/.test(gsG),
          '⭐ Murphy’s nameplate is his square’s name, and his square is won in a GAME, never off him',
          '⛑ so a player who never meets him loses nothing: he is in the town or nowhere, never on the island');
        ok(/Pavilion\.SEATS \+ Pavilion\.OFF/.test(uw) && /GameState\.ladder\.CEO_ELO/.test(uw) && !/2400|1800|1400/.test(uw) && /\/ 400\.0/.test(uw),
          '…every rating he quotes is read off the Pavilion’s own table, through Elo’s 400',
          '⚠ a second copy of the seat ratings is a bookmaker quoting last season’s odds');
        ok(/if me <= 0:\s*\n\s*return Lines\.one\("Murphy", "quote_unrated"\)/.test(uw)
          && /^No history/.test((words('Murphy').quote_unrated || [''])[0]) && /P\.puzzleRating\(\)\.rating/.test(fnGd(gsG, 'site_rating')),
          '…yours is the only number the site keeps, and with none he writes no policy');

        /* #8 — the board by the bed. */
        /* ⚑ 2026-09-21. */
        /* his: "give me a little inside room with the bed and the dog bed and the chess board princess and I play on" */
        const homeG = rd('home.gd');
        const hb = homeG.slice(homeG.indexOf('class HomeBoard extends Interactable:'));
        ok(/var bed := TownBed\.new\(\)/.test(homeG) && /HomeBoard\.new\(\)/.test(homeG)
           && /DogBed\.new\(\)/.test(homeG) && /dog\.at_home = true/.test(homeG)
           && !/TownBed\.new\(\)|HomeBoard/.test(townG),
          '⭐ the bed, her bed and the board are in the house, and out of the square');
        const shown = /const SHOWN := \[([\s\S]*?)\n\t\]/.exec(hb);
        const sl = shown ? strs(shown[1]) : [];
        ok(sl.length === 4 && sl.every((s) => /^(She|You)\b/.test(s) && !/"/.test(s)),
          '⛑ …and every line is what she DOES or what you do — never a word from her');
        /* ⚑ THE "is she here" TEST MOVED INTO _princess() ON 2026-09-25 when the board became a
           conversation — same question, asked once instead of inline. */
        ok(/site_scores\(\["academy-bootcamp", "notation-run", "trainer-pirc"\]\)/.test(fnGd(gsG, 'academy_stage'))
          && /id === 'academy-bootcamp'/.test(PROF) && /pjcc\.academy\.bootcamp/.test(fn(PROF, 'townScore') || PROF)
          && /d\.companion and \(d\.with_you\(\) or d\.at_home\)/.test(hb),
          '…she is shown the furthest lesson YOU reached, and only when she is with you');

        /* ══ THE BOARD IN THE HOUSE IS THE ONLY TABLE SHE SITS AT — 2026-09-25 ══ */
        /* his: "That's the only place you challenge princess, and teach her, etc. It's also
           when you realize she can play." · "Make Argus and Crockett NOT sit at the park
           tables, and you CAN'T challenge them until you discover that the dogs can play." */
        ok(/"id": "play"/.test(hb) && /GameState\.challenge\.sit_down\("Princess", "princess"/.test(hb),
          '⭐ the board in your house is where you sit down with Princess');
        /* ⚠⚠ AND THE ONLY ONE. A second door would make "the only place" false: her row is
           refused wherever she is standing, discovered or not, and her table is gone. */
        ok(/if companion:\s*\n\s*return "she only plays on the board at home"/.test(dogG),
          '…and she refuses everywhere else, in a sentence rather than by vanishing');
        /* ⚠ THE LOCK IS A SENTENCE, NOT A BOOL — a row that is gray for no stated reason reads
           as a bug, which is the same argument that killed the timed second press. */
        ok(/func locked_say\(\) -> String:/.test(chalG) && /elif shut != "":/.test(chalG)
          && /play\["text"\] = "Sit down\. Let's play\. — %s" % shut/.test(chalG),
          '…off one hook on TownChallenger, so any seat can say why it is shut');
        ok(/if not GameState\.story\.dogs_play and not GameState\.trial:\s*\n\s*return "he is a dog"/.test(dogG),
          '⛑ Milo and Argus cannot be challenged until you know dogs play  (but in the trial, whose one game is theirs: his 12-16, #5)');
        /* ⚠⚠ THE REFUSAL MUST NOT GIVE THE SECRET AWAY. "he is a dog" is what you would think
           looking at him; "he can play, you just have not found out" is the game spoiling itself. */
        /* ⚑ 2026-10-12: past the secret it falls through to the lock every seat shares (your rating). */
        const shutLine = /return "([^"]*)"\s*\n\s*return super\(\)/.exec(fnGd(dogG, 'locked_say'));
        ok(shutLine && !/chess|play|princess|secret|yet/i.test(shutLine[1]),
          '…and the refusal does not tell you what you have not found out',
          shutLine ? '"' + shutLine[1] + '"' : 'no line');
        /* ⭐ THE DISCOVERY: sticky, saved, and pushed BOTH WAYS or a new device forgets it. */
        ok(/var dogs_play: bool = false/.test(gsG) && /func discover_dogs_play\(\) -> bool:/.test(gsG)
          && /"dogs_play": story\.dogs_play/.test(gsG) && /dogs_play = bool\(d\.get\("dogs_play", false\)\)/.test(gsG)
          && /if bool\(d\.get\("dogs_play", false\)\) and not story\.dogs_play:/.test(gsG)
          && /local\.dogs_play = !!\(local\.dogs_play \|\| remote\.dogs_play\)/.test(PROF),
          '⭐⭐ …and finding out is EARNED: saved, pushed, and merged by OR on both sides',
          '⚠ one-way sync has shipped here once already  [[everything-earned-syncs]]');
        /* ⚠⚠ STAGE 0 IS HER LYING DOWN ON THE BOARD and must unlock nothing. */
        ok(/const PLAYS_AT := 1/.test(hb) && /_stage >= PLAYS_AT and GameState\.story\.discover_dogs_play\(\)/.test(hb),
          '⚠⚠ …and it takes a MOVE: at stage 0 she lies down on the board, which unlocks nothing');
        /* ══ NO DOG SITS AT A PARK TABLE ══ */
        ok(/static func tabled\(\) -> Array:/.test(parkG)
          && /if not TownDog\.is_animal\(str\(\(r as Dictionary\)\["who"\]\)\):/.test(fnGd(parkG, 'tabled'))
          && /for row in rungs:/.test(parkG) && !/for row in SEATS:/.test(parkG),
          '⛑ no dog gets a table in the Pavilion, and who is an animal is asked of TownDog');
        /* ⚠⚠ AND THE LADDER IS UNTOUCHED. Deleting the rows would re-rate the room and take
           the Underwriter's next-cheapest-seat answer with it. */
        const seatRows = [...(/const SEATS := \[([\s\S]*?)\n\]/.exec(parkG) || [0, ''])[1]
          .matchAll(/"key": "([a-z]+)"/g)].map((m) => m[1]);
        ok(seatRows.length === 7 && ['princess', 'crockett', 'argus'].every((k) => seatRows.includes(k)),
          '…while SEATS still carries all seven — their rungs and ratings are real',
          seatRows.join(' '));
        /* ⚠ AND THE SIGN COUNTS THE ROOM IT IS NAILED UP IN, not the whole bench — "nine seats"
           over six tables is a board lying about where it is standing.
           ⚠⚠ SCOPED TO Standings. `Table._lock_who()` resolves a lock key to a name and MUST
           still search the whole ladder: Vince is locked behind Milo, who has no table now
           and is still the lock. A blanket ban on SEATS+OFF in this file would break that. */
        const stand = parkG.slice(parkG.indexOf('class Standings extends Interactable:'));
        ok(/Pavilion\.tabled\(\) \+ Pavilion\.OFF/.test(stand)
          && !/Pavilion\.SEATS \+ Pavilion\.OFF/.test(stand)
          && /Pavilion\.SEATS \+ Pavilion\.OFF/.test(fnGd(parkG, '_lock_who')),
          '…and the ladder board counts the tables actually out there, while a LOCK still reads the whole bench');

        /* ══ #8b · THREE BEDS, AND SHE GOES ROUND THEM ══ */
        /* his: "can you give a bed for crockett and argus inside my home too? And in Maxwell's, there is a bed for princess when we walk in. Princess slowly goes to the beds, or she slowly goes to the table to learn chess." */
        /* ⚠⚠ dogG AND townG ARE THE COMMENT-STRIPPED COPIES from the block above. */
        const bedRoom = rd('checker_room.gd');
        const bedMax = rd('maxwell_home.gd');
        /* ⭐ ONE BED DRAWING, IN THE SHELL BOTH ROOMS EXTEND. */
        ok(/class DogBed extends Node2D:/.test(bedRoom)
           && !/class DogBed/.test(homeG) && !/class DogBed/.test(bedMax)
           && /CheckerRoom\.DogBed\.new\(\)/.test(homeG) && /CheckerRoom\.DogBed\.new\(\)/.test(bedMax),
          '⭐ a dog bed is one drawing, in the shell both checkers are built from');
        ok(/TownDog\.paint_bed\(self, who\)/.test(bedRoom) && /static func paint_bed\(/.test(dogG)
           && /\(c\[0\] as Color\)\.darkened\(/.test(fnGd(dogG, 'paint_bed'))
           && /c\[2\]/.test(fnGd(dogG, 'paint_bed')),
          '\u2026painted out of TownDog.COATS \u2014 whose bed it is can be SEEN, in coat and collar',
          'a hex typed in a room file is the shade that survives the next repaint of a dog');
        const bedsFor = [...homeG.matchAll(/\[where\("\w+", ([A-Z_]+_BED_AT)\), "(\w+)"\]/g)].map((m) => m[2]);
        ok(bedsFor.join(' ') === 'Princess Milo Argus',
          '\u2026and all three dogs have one in Nate\u2019s checker', bedsFor.join(', ') || 'none');
        /* ⚠⚠ MAXWELL'S IS A CUSHION, NOT A BED YOU SLEEP IN. */
        ok(/cushion\.who = "Princess"/.test(bedMax) && !/TownBed/.test(code(bedMax)),
          '\u2026with a fourth in Maxwell\u2019s, empty, and still not a bed a day can end in');

        /* ⚠⚠ THE HAUNTS ARE DERIVED FROM THE FURNITURE, NOT TYPED. */
        const hm2 = /dog\.haunts = PackedVector2Array\(\[([\s\S]*?)\]\)/.exec(homeG);
        /* ⚠ SPLIT ON LINES, NOT ON COMMAS. */
        const legs = hm2
          ? hm2[1].split('\n').map((l) => l.trim().replace(/,$/, '')).filter(Boolean) : [];
        ok(legs.length === 4 && legs.every((l) => /^where\("\w+", [A-Z_]+_AT\) \+ Vector2\(/.test(l)),
          '⭐ she has four places to be, every one read off the furniture that is there',
          legs.join(' \u00b7 ') || 'no haunts');
        ok(legs.filter((l) => /_BED_AT\) \+/.test(l)).length === 3
           && legs.some((l) => /^where\("Board", BOARD_AT\) \+/.test(l)),
          '\u2026the three beds and the board  (his: "the beds, or \u2026 the table to learn chess")');
        const v2h = (src, name) => {
          const h = layoutAt(src, name); if (h) return h;
          const m = new RegExp('const ' + name + ' := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)').exec(src);
          return m ? { x: +m[1], y: +m[2] } : null;
        };
        const fm = /const FLOOR := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(bedRoom);
        const floor = fm ? { x: +fm[1], y: +fm[2], w: +fm[3], h: +fm[4] } : null;
        const spotOf = (leg) => {
          const m = /^where\("\w+", ([A-Z_]+_AT)\) \+ Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(leg);
          const base = m && v2h(homeG, m[1]);
          return base ? { x: base.x + +m[2], y: base.y + +m[3] } : null;
        };
        const HER = 22;                                  // TownDog.radius_body
        const places = legs.map(spotOf);
        const outside = places.filter((q) => !q || !floor
          || q.x - HER < floor.x || q.x + HER > floor.x + floor.w
          || q.y - HER < floor.y || q.y + HER > floor.y + floor.h).length;
        ok(!!floor && outside === 0,
          '\u2026and every one is a place she fits, inside the room\u2019s own floor',
          outside + ' haunts outside CheckerRoom.FLOOR');
        /* ⚠⚠ BESIDE THE TABLE, NOT IN IT. */
        const bs = /_solid\(board, Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)\)/.exec(homeG);
        const sc = +(/board\.scale = Vector2\(([\d.]+),/.exec(homeG) || [0, 1])[1];
        const bAt = v2h(homeG, 'BOARD_AT');
        const box = bs && bAt ? { x: bAt.x + +bs[1] * sc, y: bAt.y + +bs[2] * sc,
          w: +bs[3] * sc, h: +bs[4] * sc } : null;
        const inBox = places.filter((q) => q && box && q.x > box.x - HER && q.x < box.x + box.w + HER
          && q.y > box.y - HER && q.y < box.y + box.h + HER).length;
        ok(!!box && inBox === 0,
          '\u2026and the table one is BESIDE the table, not standing inside it',
          inBox + ' haunts inside the board\u2019s solid box');


        /* ══ SHE RANGES AHEAD OF HIM NOW ══ */
        /* his: "can you slow me down 25%? And have Princess drift ahead of me and kind of move on her own using a randomizer function." */
        const plyG = rd('player.gd');
        const SPD = tune('walk_speed');
        const tf = +(/const TROT_SHARE := ([\d.]+)/.exec(dogG) || [0, 0])[1];
        ok(SPD > 0 && tf > 0 && tf < 0.9 && /static func trot\(\) -> float: return Tuning\.now\(\)\.walk_speed \* TROT_SHARE/.test(dogG),
          '⭐ her trot is a FRACTION OF HIS WALK, read off the dials',
          SPD + ' x ' + tf + ' = ' + Math.round(SPD * tf) + ' u/s');
        ok(tf * 1.6 > 1.05,
          '\u2026and her run is faster than he walks, or she can never get in front at all',
          'measured 09-23: at a trot alone she settled 35 units BEHIND him, every time');
        const leadM = /const LEAD := Vector2\(([\d.]+), ([\d.]+)\)/.exec(dogG);
        const settle = +(/const SETTLE := ([\d.]+)/.exec(dogG) || [0, 0])[1];
        ok(!!leadM && settle > 0 && +leadM[1] > settle,
          '\u2026and the nearest spot she picks is further ahead than she can ever lag',
          leadM ? 'nearest ' + leadM[1] + ' against a ' + settle + '-unit band' : 'no LEAD');
        ok(/var pace: float = trot\(\) \* 1\.6 if global_position\.distance_to\(spot\) > SETTLE else trot\(\)/.test(dogG),
          '\u2026she runs until she REACHES her spot, not until she is near RUN_AT of it',
          'RUN_AT is 260 wide and a trot loses ground every frame inside it');
        ok(/var aim := _cast\.rotated\(head\.angle\(\)\)/.test(dogG)
           && /p\.facing if p\.facing\.length_squared\(\)/.test(dogG),
          '\u2026and her spot is in HIS frame, so "ahead and a little left" survives a corner');
        ok(/if randf\(\) < 0\.34:\s*\n\s*_side = -_side/.test(dogG),
          '\u2026she keeps to one side and crosses now and then, rather than zig-zagging through him');

        /* ══ SLOWLY, WHICH IS A DIFFERENT NUMBER FROM HER FOLLOW SPEED ══ */
        const amble = +(/const AMBLE := ([\d.]+)/.exec(dogG) || [0, 0])[1];
        /* ⚑ DERIVED, NOT READ, SINCE 09-23. */
        /* ⚠ HELD AT THE WALK SLIDER'S LOW END, her slowest trot, so no walk he sets stops a push. */
        const trot = (tuneRange('walk_speed') || [NaN])[0] * tf;
        ok(amble > 0 && trot > 0 && amble < trot * 0.5,
          '⭐ she AMBLES indoors \u2014 under half the speed she catches you up at, however slow he walks',
          amble + ' u/s against her slowest trot, ' + trot + '  (at his walk: ' + Math.round(SPD * tf) + ')');
        ok(/var speed: float = pace if pace > 0\.0 else trot\(\) \* \(1\.6 if d > RUN_AT/.test(dogG),
          '\u2026and an amble never breaks into a run, the way the catch-up gait does');
        const am = fnGd(dogG, '_amble');
        ok(/if not _walk_to\(haunts\[_haunt\], [\d.]+, delta, AMBLE\):\s*\n\s*return false/.test(am)
           && /_dwell -= delta/.test((am.split('return false')[1] || '')),
          '\u2026and the dwell counts down only once she has ARRIVED',
          'ticking it while she walks ends a long haul in her turning round on the spot');
        /* \u26d1 THE PICK MOVED OUT OF _amble ON 2026-09-24 and grew a second rule with it. */
        /* his: "Princess tries any bed when open but the other dogs only use their own" */
        const ph = fnGd(dogG, '_pick_haunt');
        ok(/if i != _haunt and _free\(i\):/.test(ph) && /return -1/.test(ph)
           && /return open\[randi\(\) % open\.size\(\)\]/.test(ph),
          '\u2026and she never picks the haunt she is already sitting on, nor one with a dog on it',
          'sitting through two dwells is indistinguishable from being stuck');
        /* \u26a0\u26a0 "ONLY THEIR OWN" IS THE LIST, NOT A BRANCH. */
        const free = fnGd(dogG, '_free');
        ok(/var choosy := haunts\.size\(\) > 1/.test(am) && /d != self and d\.visible/.test(free)
           && /_lodger\("Milo", where\("MiloBed", MILO_BED_AT\)\)/.test(homeG)
           && /d\.haunts = PackedVector2Array\(\[at\]\)/.test(homeG),
          '\u2b50 she takes any cushion that is FREE, and the other two only ever their own',
          'the owner never yields: one haunt each, so there is nothing for them to check');
        /* \u26a0 A HIDDEN DOG HOLDS NOTHING. */
        ok(/d\.visible/.test(free), '\u2026and a dog who is out does not hold its bed against her');
        /* ⚠⚠ EMPTY IS THE OLD BEHAVIOR EXACTLY. */
        ok(/haunts\.is_empty\(\)/.test(dogG) && !/haunts/.test(townG),
          '\u2026while a dog with no haunts is the dog she has always been',
          'nothing outdoors sets them');
        /* ⚠⚠ THE BOB IS PACED BY DISTANCE. */
        /* ⚠ SINCE 2026-09-26 it is the distance she actually COVERED, not the step she asked
           for — a trunk can now stop her mid-stride and she must not trot on the spot. */
        ok(/_gait \+= \(global_position - was\)\.length\(\)/.test(dogG)
           && /_bob = sin\(_gait \/ [\d.]+\) \* 2\.0/.test(dogG)
           && !/_bob = sin\(_t \*/.test(dogG),
          '\u2026and her gait is paced by DISTANCE, so a slow walk looks slow');
      }
      /* ══ 36 · 2026-09-21 — HIS BATCH: WALK2, WALK-IN DOORS, SOLID TOWN, HOME, THE MOVE ══ */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const pm = code(rd('player_model.gd')), dr = code(rd('door.gd')), ex = code(rd('exit_door.gd'));
        const np = code(rd('npc.gd')), dg = code(rd('dog.gd')), pl = code(rd('player.gd'));
        const ui = code(rd('town_ui.gd')), tw = code(rd('town.gd')), hm = code(rd('home.gd'));
        const GM = fs.readFileSync(path.join(ROOT, 'tests/gen-models.js'), 'utf8');

        /* his walk is "walk2", and 1.3 still carries Walk (Idle's copy) and a 1-frame Walk.001. */
        const mc = fnGd(pm, '_match_clip');
        ok(/_match_clip\(\["walk2", "walk"/.test(pm) && mc.indexOf('for w in words') >= 0
           && mc.indexOf('for w in words') < mc.indexOf('for a in _anim.get_animation_list()'),
          '⭐ "walk2" wins the walk slot — the word list is a PREFERENCE, so it loops outside the clips',
          'clips-outside, the first clip matching ANY word won and "Walk" beat "walk2"');

        /* ⛑⛑ THE TOWNSFOLK ARE A PHOTOGRAPH OF THE PLAYER'S MODEL, so a new nate.glb makes
           people_idle.png a picture of somebody who no longer exists — every NPC quietly stays
           the OLD Nate while the player is the new one, and people_sheet.gd's only guard is the
           atlas SIZE, which does not change. Nearly shipped that way on 2026-09-29 when Nate_1.5
           landed. Both files are generated into this folder, so the bake must not predate the
           export. ⚠ Re-bake with the sheet probe, then `npm run gen:checkertown`. */
        {
          const glb = GDF('nate.glb'), png = GDF('people_idle.png');
          const hasBoth = fs.existsSync(glb) && fs.existsSync(png);
          const gm = hasBoth ? fs.statSync(glb).mtimeMs : 0;
          const pmt = hasBoth ? fs.statSync(png).mtimeMs : 0;
          ok(hasBoth && pmt >= gm,
            '⛑⛑ the baked townsfolk are a picture of the CURRENT nate.glb, not an older one',
            !hasBoth ? 'one of nate.glb / people_idle.png is missing'
                     : 'sheet baked ' + Math.round((pmt - gm) / 1000) + 's after the model was exported');
        }

        /* doors: a step in, and only where a step is safe. */
        const pp = fnGd(dr, '_physics_process');
        /* ⚠ 2026-10-10: the test moved into walks_in(), which the tap asks as well. */
        const wi = fnGd(dr, 'walks_in');
        ok(/if not live or not walks_in\(\):\s*\n\s*return/.test(pp) && /\bwalk_in and scene_path != ""/.test(wi)
           && /url == ""/.test(wi) && /energy_cost <= 0/.test(wi) && /interact\(_you\)/.test(pp),
          '⭐ you WALK into a door — a scene door only',
          '⚠⚠ a url door from a footstep is a blocked popup, and open_url then navigates the town away');
        ok(/_armed = true/.test(pp) && /if not _armed/.test(pp) && /\.dot\(way\.normalized\(\)\) < aim/.test(pp),
          '…armed by stepping OFF the mat, and only when you are heading in',
          'you come back out standing on it; and sliding along a front must not pull you in');
        ok(/StaticBody2D\.new\(\)/.test(fnGd(dr, '_ready')) && /footprint\(\)/.test(fnGd(dr, '_ready'))
           && /_shape\.position = /.test(fnGd(dr, '_ready')),
          '⭐ a building is SOLID, and its reach moves to its door  (nobody can stand in its middle)');
        ok(/_body\.set_deferred\("disabled", not live\)/.test(pp),
          '…and a hidden door is not a wall  (the Assembly\'s secret one stands invisible)');
        ok(/return Rect2\(\)/.test(fnGd(ex, 'footprint')) && /Vector2\(0\.0, 80\.0\)/.test(fnGd(ex, 'door_into')),
          '…a room\'s way out is a hole you walk DOWN into');
        for (const [file, cls] of [['arcade.gd', 'class Cabinet extends TownDoor:'], ['depths.gd', 'class Cage extends TownDoor:'],
                                   ['stairwell.gd', 'class FloorDoor extends TownDoor:']]) {
          const src = rd(file), body = src.slice(src.indexOf(cls), src.indexOf('func _ready_extra', src.indexOf(cls)));
          ok(/solid = false/.test(body), '…and ' + cls.split(' ')[1] + ' stays a thing you stand at, not a wall');
        }

        /* people are solid; the dog at your heel is not, and she steps back. */
        ok(/StaticBody2D\.new\(\)/.test(fnGd(np, '_ready_extra')) && /_body\.set_deferred\("disabled", _away\)/.test(np),
          '⭐ people are SOLID, and not on a day they are out');
        ok(/solid = false/.test(fnGd(dg, '_init')) && /return _follow/.test(fnGd(dg, 'yields'))
           && /dog\.radius = 40\.0/.test(dg),
          '…Princess is not (solid, at heel, she would pin you) — her reach is 40, and she YIELDS');
        ok(/\(best_y and not y\)/.test(fnGd(pl, '_refresh_target')),
          '…so what you walked up to beats the dog behind you  (his: "she gets in the way")');

        /* the options go when you pick one. */
        const pk = fnGd(ui, '_pick');
        ok(/b\.visible = false/.test(pk) && /_hold = _read_secs\(said\)/.test(pk)
           && /_rows_back\(\)/.test(fnGd(ui, '_process')),
          '⭐ the rows VANISH on a pick and come back once the answer has had its time');
        ok(/if _hold > 0\.0:/.test(fnGd(ui, '_unhandled_input')) && /_rows_back\(\)/.test(fnGd(ui, '_input')),
          '…a hidden row cannot be picked, and a tap brings them back early');
        ok(/not \(holding and _bubbled\)/.test(fnGd(ui, '_layout')),
          '…and while they are gone there is no empty band over half the screen');

        const v = (name) => { const m = new RegExp('const ' + name + ' := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)').exec(tw); return m ? [+m[1], +m[2]] : null; };
        /* ⛑ ONE BUILDING UP THERE SINCE 2026-09-22. */
        const hall = v('HALL_AT'), camp = v('CAMP_AT');
        ok(hall && hall[1] < -900 && /hall\.position = HALL_AT/.test(tw) && !/GAUNTLET_AT/.test(tw),
          '⭐ the Assembly is NORTH, and it is the only thing up there', hall + '');
        ok(hall && hall[1] <= -300 - 648 && hall[1] >= -300 - 1000
           && /Rect2\(TRAIL_X - 26\.0, YARD\.end\.y, 52\.0, -20\.0 - YARD\.end\.y\)/.test(tw),
          '…a whole window screen above the square\'s roofline, up ONE haul road',
          'the Assembly at ' + (hall && hall[1]) + '; the square\'s roofs reach -300 and the window is 648');
        /* ⚠ THE PAD HAS TO MEET THE SHACK'S FRONT AND HOLD THE CRANE'S FEET. */
        const yd = /const YARD := Rect2\(HALL_AT\.x - ([\d.]+), HALL_AT\.y \+ ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(tw);
        const cr8 = /const CRANE_AT := Vector2\(HALL_AT\.x \+ ([\d.]+), HALL_AT\.y \+ ([\d.]+)\)/.exec(tw);
        const shackH = /hall\.size = Vector2\([\d.]+, ([\d.]+)\)/.exec(tw);
        ok(yd && cr8 && shackH && +yd[2] <= +shackH[1] / 2
           && +cr8[2] > +yd[2] && +cr8[2] < +yd[2] + +yd[4]
           && +cr8[1] + 48 <= +yd[3] - +yd[1],
          '…and the yard meets the shack\'s front and the crane is standing ON it',
          yd ? 'pad ' + yd[3] + '×' + yd[4] + ', crane at +' + cr8[1] + ',+' + cr8[2] : '?');
        const gr = /const GROUND_RECT := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(tw);
        const wr = /const WATER_RECT := Rect2\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(tw);
        ok(camp && camp[0] >= 1700 && /Rect2\(GATE_AT\.x - 90\.0, -20\.0, CAMP_AT\.x \+ 20\.0/.test(tw)
           && /_add_challenger\("Kedar", "dad", 1400, "k", CAMP_AT \+/.test(tw),
          '⭐ the Sand Mines are RIGHT and a walk away, and Kedar works there',
          'camp ' + camp + ' — most of a screen of road east of the square');
        /* ⚠ THE MAP AND THE SEA HAVE TO FOLLOW IT OUT: sand past the edge, or water stopping in grass. */
        ok(gr && wr && camp && +gr[1] + +gr[3] >= camp[0] + 360 + 100
           && +wr[1] + +wr[3] >= +gr[1] + +gr[3] - 1,
          '…and the ground reaches past the sand while the sea runs to the same edge',
          gr ? 'edge ' + (+gr[1] + +gr[3]) + ', sand ends ' + (camp[0] + 360) + ', water ends ' + (+wr[1] + +wr[3]) : '?');

        const ch = tw.slice(tw.indexOf('class CheckerHome extends TownDoor:'));
        ok(/TownProp\.make\("res:\/\/art\/checker\.glb"/.test(ch) && /sign_text = " "/.test(ch)
           && /solid = false/.test(ch) && /aim = -1\.0/.test(ch) && /scene_path = "res:\/\/rooms\/home\.tscn"/.test(tw)
           && fs.existsSync(GDF('home.tscn')) && fs.existsSync(GDF('checker.glb')),
          '⭐ Nate\'s home is HIS checker, nothing added outside, and you walk onto it to go in');
        ok(/\{ name: 'Checker', out: 'assets\/models\/checker\.glb', godot: 'art\/checker\.glb', smooth: 20 \}/.test(GM),
          '…and gen:models carries the checker into the game, the way it carries him (smooth since his 11-24 size review, its sawtooth rim kept crisp at 20°)');
        const cr = code(rd('checker_room.gd'));
        ok(/const ROOM := Rect2\(-576\.0, -330\.0, 1152\.0, 660\.0\)/.test(cr) && /world_bounds = FLOOR/.test(cr)
           && /extends CheckerRoom/.test(hm),
          '…a LITTLE room inside: a window-sized room, a small lit floor  (one shell, both houses)');
      }
      /* ══ 37 · 2026-09-22 — THE DAY STARTS AND ENDS AT HOME, AND MAXWELL HAS ONE TOO ══ */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const tw = code(rd('town.gd')), pr = code(rd('prop_model.gd')), hm = code(rd('home.gd'));
        /* the bed is the only way to turn the day over. */
        ok(/player_start = HOME_AT \+ Vector2\(CheckerHome\.WIDE \* 0\.5 \+ 44\.0, 0\.0\)/.test(tw),
          '⭐ the town\'s default arrival is your own front door, not the middle of the square',
          'his: "each day start and end inside the checker home"');
        ok(/var bed := TownBed\.new\(\)/.test(hm) && !/GameState\.sleep|func sleep\(/.test(rd('bed.gd') + rd('game_state.gd')),
          '…and the only bed in the game is in that house — the dreams are there; the day itself turns at midnight  (his, 2026-10-03)');
        /* his: "add the boot check to private" */
        const boot = /run\/main_scene="([^"]+)"/.exec(rd('project.godot'));
        ok(boot && boot[1] === 'res://rooms/home.tscn',
          '…and the game BOOTS in the house', boot ? boot[1] : 'no main_scene in project.godot');
        const mh = code(rd('maxwell_home.gd'));
        const at = (n) => { const m = new RegExp('const ' + n + ' := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)').exec(tw); return m ? [+m[1], +m[2]] : null; };
        const red = at('HOME_AT'), black = at('MAX_HOME_AT');
        /* ⛑ SPACED OUT AND OFF THE LANE, 2026-09-24 (his: "Remove the road between black and
           red checker, and space them out a bit"). Two numbers moved: the gap between the two
           discs and where the lane stops. ⚠ STILL A NEIGHBOR, NOT A SUBURB — the checkers are
           230 across, so the band below is "more than one checker of clear ground, under three". */
        const gap = red && black ? Math.hypot(red[0] - black[0], red[1] - black[1]) - 230 : 0;
        ok(red && black && gap > 150 && gap < 700
           && /his\.position = MAX_HOME_AT/.test(tw) && /class CheckerHut extends CheckerHome:/.test(tw),
          '⭐ Maxwell\'s checker is spaced out from yours, and still on the same row',
          red + ' · ' + black + ' — ' + Math.round(gap) + ' of clear ground between the discs');
        /* ⚠⚠ THE LANE STOPS AT YOUR OWN DOOR. It used to start at MAX_HOME_AT and run past
           both, which is the thing he asked to have taken out. */
        ok(/Rect2\(HOME_AT\.x, HOME_AT\.y - 20\.0, -ROAD_X - HOME_AT\.x, 40\.0\)/.test(tw)
           && !/Rect2\(MAX_HOME_AT\.x, HOME_AT\.y - 20\.0/.test(tw),
          '…and there is no road between the two of them any more',
          '⚠ the lane runs from your checker to the main road, and nowhere else');
        /* ⚠ AND NO OTHER CHECKER MOVED INTO THE SPACE. A lot 180 away in x and 30 in y was
           overlapping the black disc by 50 units the moment it went out to -700. */
        const otherLots = [...tw.slice(tw.indexOf('func _furnish_neighbors'),
          tw.indexOf('func _furnish_trees')).matchAll(/Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
          .map((m) => [+m[1], +m[2]]);
        const onTop = otherLots.filter(([x, y]) => [red, black].some((h) =>
          h && Math.abs(x - h[0]) < 230 && Math.abs(y - h[1]) < 126));
        ok(onTop.length === 0, '…and no neighbor\'s checker is parked on top of either of them',
          onTop.map((p) => p.join(',')).join(' · ') || otherLots.length + ' lots, all clear');
        ok(/his\.scene_path = "res:\/\/rooms\/maxwell\.tscn"/.test(tw) && fs.existsSync(GDF('maxwell.tscn'))
           && /extends CheckerRoom/.test(mh) && /_furnish_room/.test(mh),
          '…and it OPENS: a room like Nate\'s, out of the same shell');
        ok(!/TownBed/.test(mh) && /class Bunk extends Node2D:/.test(mh),
          '⚠⚠ …with his bunk as SCENERY — one bed in the game, or a day could end in his house');
        ok(/const BLACK := Color\("1b1a20"\)/.test(tw) && /m\.albedo_color = c/.test(fnGd(pr, '_tint'))
           && /src\.duplicate\(\)/.test(fnGd(pr, '_tint')),
          '…and BLACK is the scene dressing it: albedo on a DUPLICATED material',
          '⚠⚠ his dark material never left Blender — glTF writes only the materials faces use');
        /* ⚑ `_px` SINCE THE BAKE, 2026-09-24 — a TownProp is no longer the SubViewport itself,
           so it remembers the pixel size it asked for. Same rule, different name. */
        ok(/size = _prop\.draw_size\(WIDE\)/.test(tw) && /float\(_px\.y\) \/ float\(_px\.x\)/.test(pr),
          '…and both are drawn at the texture\'s own proportions  (the viewport carries 4% padding)',
          'one CheckerHome draws both houses — Maxwell\'s changes only the paint and the room');
      }
      /* ══ 35 · ONE REAL VOICE LINE EACH ══ */
      {
        const vc = fs.readFileSync(GDF('town_voice.gd'), 'utf8');
        ok(/^class_name TownVoice$/m.test(vc), 'there is somewhere for a recording to plug in');
        ok(/if ResourceLoader\.exists\(path\)/.test(vc),
          '\u26a0\u26a0 …and it asks before it loads',
          'load() on a path not in the .pck prints an engine error per call, thirteen a visit');
        ok(/_cache\[id\] = s/.test(vc) && /if _cache\.has\(id\):/.test(vc),
          '\u26a0 misses are cached too, or every conversation hits the filesystem again');
        ok(/not GameState\.sound_on/.test(vc), '\u26a0 and the mute silences it like everything else');
        ok(/v\.hello\(who\)/.test(npc), '\u2026a greeting plays when somebody opens their mouth');
        /* ⚠⚠ NO AUDIO SHIPS TODAY, and the whole design rests on that being true. */
        const voiceDir = GDF('voice');
        const files = fs.existsSync(voiceDir)
          ? fs.readdirSync(voiceDir).filter((f) => /\.ogg$/i.test(f)) : [];
        ok(true, '\u2026and today the folder holds ' + files.length + ' recording(s)',
          files.length ? files.join(' ') : 'the socket costs nothing while it is empty');
        /* ⭐⭐ THE SCRIPT CANNOT FALL BEHIND THE CAST. */
        const scriptPath = path.join(ROOT, 'private/docs/VOICE-SCRIPT.md');
        if (fs.existsSync(scriptPath)) {
          const doc = fs.readFileSync(scriptPath, 'utf8');
          const all = GD_LIST.filter((f) => f.endsWith('.gd'))
            .map((f) => fs.readFileSync(GDF(f), 'utf8')).join('\n');
          const speaks = new Set();
          [...all.matchAll(/\.who = "([^"]+)"/g)].forEach((m) => speaks.add(m[1]));
          [...all.matchAll(/_add_challenger\("([^"]+)"/g)].forEach((m) => speaks.add(m[1]));
          /* ⛑ And the three dogs, built out of TownDog.CAST since 2026-09-24 — neither shape above sees them. */
          const castRow = /const CAST := \{([\s\S]*?)\n\}/.exec(all);
          if (castRow) [...castRow[1].matchAll(/^\t"([^"]+)": \{/gm)].forEach((m) => speaks.add(m[1]));
          const slug = (w) => w.toLowerCase().replace(/ /g, '-');
          const listed = new Set([...doc.matchAll(/`([a-z-]+)\.ogg`/g)].map((m) => m[1]));
          const noRow = [...speaks].filter((w) => !listed.has(slug(w)));
          const noOne = [...listed].filter((f) => ![...speaks].some((w) => slug(w) === f));
          ok(speaks.size >= 12 && noRow.length === 0 && noOne.length === 0,
            '\u2b50\u2b50 the recording script names every character in the town, and nobody else',
            (noRow.length ? 'NO ROW: ' + noRow.join(' ') + '  ' : '') +
            (noOne.length ? 'NOBODY: ' + noOne.join(' ') : speaks.size + ' speak, ' + listed.size + ' listed'));
        } else {
          ok(false, 'private/docs/VOICE-SCRIPT.md is missing');
        }
      }

      /* ══ 38 · 2026-09-24 — HIS BATCH: THE ROWBOAT, THE DOGS' HOURS, ROUND ROOMS ══ */
      /* his: "The rowboat doesn't work - the screen just glitches; my user got stuck in between screens back and forth. Make sure no door can do that." */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const code = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        const dr = code(rd('door.gd')), dg = code(rd('dog.gd')), tw = code(rd('town.gd'));
        const cr = code(rd('checker_room.gd')), hm = code(rd('home.gd')), mx = code(rd('maxwell_home.gd'));
        const num = (src, n) => { const m = new RegExp('const ' + n + ' := (-?[\\d.]+)').exec(src); return m ? +m[1] : NaN; };

        /* ══ the rowboat, and every other door ══ */
        ok(!/overlaps_body/.test(dr) && !/_mat: Area2D/.test(dr),
          '⛑⛑ no door asks an Area2D whether you are standing on it',
          'an Area2D\'s overlap list is EMPTY on the frame a scene loads — it answers "no" and arms the door');
        const om = fnGd(dr, '_on_mat');
        ok(/clampf\(p\.x, m\.position\.x, m\.end\.x\)/.test(om)
           && /distance_squared_to\(near\) <= r \* r/.test(om) && /_you\.radius/.test(om),
          '…it MEASURES it — the mat is a rect, you are a circle, and the answer is true on frame zero');
        const pp2 = fnGd(dr, '_physics_process');
        /* ⚠⚠ THE HYSTERESIS IS INSET, NOT GROWN, and the difference is a doorway that opens. */
        ok(/if not _on_mat\(at, 0\.0\):\s*\n\s*_armed = true/.test(pp2)
           && /_on_mat\(at, -ARM_INSET\)/.test(pp2) && num(dr, 'ARM_INSET') > 0,
          '⭐ arming is "off the mat" and firing is "properly ON it" — the dead band is inside the doorstep',
          'arming and firing on one shared edge is a door a body can jitter open');
        const st = /const SETTLE_TICKS := (\d+)/.exec(dr);
        ok(/if _ticks <= SETTLE_TICKS:\s*\n\s*return/.test(pp2) && st && +st[1] >= 1 && +st[1] <= 4,
          '⭐ …and a door neither fires NOR ARMS for a tick or two after a scene loads',
          '⛑ doors are furnished before the player, so on tick one they read a position the clamp has not seen; '
          + 'and every tick after that is 9 units you walk unseen');
        /* ⛑⛑ THE SECOND BOUNCE THIS BATCH FOUND. */
        ok(/out\.return_at = Vector2\(MID\.x, MID\.y \+ RY - [\d.]+\)/.test(cr),
          '…and the checker rooms say where you come back IN, rather than leaving it to a fallback',
          'a landing point a clamp has to rescue is a landing point that arms the door you arrived by');
        /* ⚠⚠ THE OTHER HALF, AND IT IS WHY THE FIX HAD TO GO IN door.gd. */
        const onSelf = (src, tie, dock) => {
          const t = /const ([A-Z_]+_TIE) := Vector2\((-?[\d.]+), (-?[\d.]+)\)/g;
          const a = [...src.matchAll(t)].find((m) => m[1] === tie);
          const d = new RegExp('const ' + dock + ' := Rect2\\((-?[\\d.]+), (-?[\\d.]+), ([\\d.]+), ([\\d.]+)\\)').exec(src);
          if (!a || !d) return false;
          return +a[2] >= +d[1] && +a[2] <= +d[1] + +d[3]
              && +a[3] >= +d[2] && +a[3] <= +d[2] + +d[4];
        };
        const seaSrc = rd('sea.gd');
        ok(onSelf(seaSrc, 'TOWN_TIE', 'TOWN_DOCK') && onSelf(seaSrc, 'ISLE_TIE', 'ISLE_DOCK')
           && /const MOORING := Vector2\(0\.0, 398\.0\)/.test(rd('island.gd'))
           && /boat\.return_at = Vector2\(930\.0, 900\.0\)/.test(tw),
          '…and all four landing points still put you down IN the boat you arrived in',
          'that is the design; what was broken was the door reading it wrong');
        /* ⛑ HALF THE WATER, WHOLE DOCKS (2026-09-24. */
        /* his: "shorten the distance to shogi island by rowboat in half" */
        const tieA = /const TOWN_TIE := Vector2\((-?[\d.]+),/.exec(seaSrc);
        const tieB = /const ISLE_TIE := Vector2\((-?[\d.]+),/.exec(seaSrc);
        const dockW = /const TOWN_DOCK := Rect2\(-?[\d.]+, -?[\d.]+, ([\d.]+),/.exec(seaSrc);
        const gap = tieA && tieB ? +tieB[1] - +tieA[1] : 0;
        ok(gap > 1200 && gap < 1700 && dockW && +dockW[1] === 230,
          '⭐ the crossing is about 1,400 units of water, and the docks are still 230 across',
          gap + ' units tie to tie, dock ' + (dockW ? dockW[1] : '?'));

        /* ══ the dogs' hours ══ */
        const inAt = /const IN_AT := (\d+) \* 60/.exec(dg), outAt = /const OUT_AT := (\d+) \* 60/.exec(dg);
        const slop = /const SLOP := (\d+)/.exec(dg);
        ok(inAt && +inAt[1] === 20 && outAt && +outAt[1] === 6 && slop && +slop[1] === 15,
          '⭐ the dogs come in at eight and go out at six, give or take a quarter of an hour',
          inAt && outAt && slop ? inAt[1] + ':00 / ' + outAt[1] + ':00 ±' + slop[1] : 'missing');
        const cur = /const CURFEW := (\d+) \* 60 \+ (\d+)/.exec(dg);
        ok(cur && +cur[1] === 21 && +cur[2] === 30
           && /CURFEW if who_ == "Princess" else IN_AT \+ _slop/.test(dg),
          '⭐ …and hers is 9:30 ON THE DOT, with no slop on it',
          'his words: "goes home no matter where I am at 9:30 on the dot"');
        /* ⚠⚠ SALTED, NEVER randf(). */
        ok(/posmod\(hash\("dog\|%s\|%s\|%d" % \[who_, tag, night\]\), SLOP \* 2 \+ 1\) - SLOP/.test(dg)
           && !/rand/.test(fnGd(dg, 'indoors')) && !/rand/.test(fnGd(dg, '_visiting'))
           && !/rand/.test(fnGd(dg, '_slop')),
          '…and the hour a dog keeps is SALTED, so it does not move while you are looking at it');
        ok(/const DAY_VISITS := \d+/.test(dg) && /const VISIT_MINS := \d+/.test(dg)
           && /if who_ == "Princess":\s*\n\s*return false/.test(fnGd(dg, '_visiting')),
          '⭐ they drop in during the day too, and she does not  (she is at your heel all day)',
          'a second copy of her asleep at home while she walks beside you is two dogs');
        /* ⚠ THE NIGHT A MINUTE BELONGS TO IS THE DATE OF ITS EVENING. */
        ok(/var out_m: int = OUT_AT \+ _slop\(who_, "out", doy - 1\)/.test(dg),
          '…and the morning reads the slop the night went to sleep on');
        /* ⭐⭐ ONE DOG, TWO NODES, and the clock picks. */
        const duty = fnGd(dg, '_on_duty');
        ok(/return TownDog\.indoors\(who\) == at_home/.test(duty)
           && /if at_home and companion:\s*\n\s*return true/.test(duty),
          '⭐⭐ the clock decides which copy of a dog is on screen — the lane\'s or the room\'s',
          '⚠⚠ except HER indoor copy, which is never off: walk in at three in the afternoon and she is there');
        ok(/_body\.set_deferred\("disabled", true\)/.test(fnGd(dg, '_step_out')),
          '⚠⚠ …and a dog that has gone indoors takes its body with it',
          'Milo is solid and stands beside the only road to two front doors — a hidden solid is a wall nobody can report');
        ok(/if visible and door_home != Vector2\.ZERO and not _walk_to\(door_home/.test(fnGd(dg, '_process'))
           && /dog\.door_home = HOME_AT/.test(tw) && /d\.door_home = HOME_AT/.test(tw),
          '⭐ she WALKS home at half nine, she does not blink out — and every lane dog uses the door with the cushions behind it');
        /* ⛑ MILO WAS A PLAIN CHALLENGER AND GOT TownNPC's PATROL FOR FREE. */
        ok(/elif patrol != Vector2\.ZERO:\s*\n\s*sit = _pace\(delta\)/.test(dg)
           && /_lane_dog\("Milo", HOME_AT \+ Vector2\(-60\.0, 130\.0\)\)\.patrol = Vector2\(90\.0, 0\.0\)/.test(tw),
          '…and Milo still paces the lane after becoming a dog');
        ok(/d\.solid = false/.test(hm) && /dog\.solid = not dog\.companion/.test(dg),
          '⚠ the lane dogs stay solid and the room\'s do not  (a 1000-unit floor with two invisible-edged walls on it)');

        /* ══ round rooms ══ */
        const fl = /const FLOOR := Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(cr);
        const mid = /const MID := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(cr);
        const RX = num(cr, 'RX'), RY = num(cr, 'RY'), WT = num(cr, 'WALL_T');
        const M = mid ? { x: +mid[1], y: +mid[2] } : null;
        ok(fl && M && RX > 0 && RY > 0
           && +fl[1] === M.x - RX && +fl[2] === M.y - RY && +fl[3] === RX * 2 && +fl[4] === RY * 2,
          '⭐ the checker rooms are ROUND, and FLOOR is exactly the disc\'s bounding box',
          fl ? 'FLOOR ' + fl.slice(1).join(',') + ' vs MID ' + (M ? M.x + ',' + M.y : '?') + ' r ' + RX + 'x' + RY : 'no FLOOR');
        ok(/class Inside extends TownPlayer:/.test(cr) && /pow\(to\.x \/ rx, 2\.0\) \+ pow\(to\.y \/ ry, 2\.0\)/.test(cr)
           && /func _make_player\(\) -> TownPlayer:\s*\n\s*return Inside\.new\(\)/.test(cr)
           && !/draw_walls/.test(cr),
          '⛑⛑ …and the CLAMP is the wall, because a rect wall cannot fence a curve',
          'the island measured 166 units of walkable ocean off a band of StaticBody2D on the same shape of problem');
        ok(/static func half_at\(y: float\)/.test(cr) && /static func rim_y\(x: float\)/.test(cr)
           && /var half := CheckerRoom\.half_at\(y\)/.test(cr),
          '…and the planks stop where the floor does, off the ONE curve everything else reads');
        /* ⚠⚠ A ROUND ROOM HAS NO CORNERS. */
        const ell = (x, y) => Math.sqrt(Math.pow((x - M.x) / RX, 2) + Math.pow((y - M.y) / RY, 2));
        const outside = [];
        for (const [name_, src] of [['home.gd', hm], ['maxwell_home.gd', mx]]) {
          for (const m of src.matchAll(/_solid\((\w+), Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)\)/g)) {
            const av = new RegExp('const ([A-Z_]+) := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)', 'g');
            let at = null;
            const want = new RegExp(m[1] + '\\.position = (?:where\\("\\w+", )?([A-Z_]+)').exec(src);
            if (!want) { outside.push(name_ + ':' + m[1] + ' has no position'); continue; }
            at = layoutAt(src, want[1]);
            if (!at) for (const c of src.matchAll(av)) if (c[1] === want[1]) at = { x: +c[2], y: +c[3] };
            if (!at) { outside.push(name_ + ':' + m[1] + ' has no ' + want[1]); continue; }
            const sc = +(new RegExp(m[1] + '\\.scale = Vector2\\(([\\d.]+),').exec(src) || [0, 1])[1];
            const corners = [[+m[2], +m[3]], [+m[2] + +m[4], +m[3]],
                             [+m[2], +m[3] + +m[5]], [+m[2] + +m[4], +m[3] + +m[5]]];
            for (const [cx, cy] of corners) {
              if (ell(at.x + cx * sc, at.y + cy * sc) > 1.0) outside.push(name_ + ':' + m[1]);
            }
          }
        }
        ok(M && outside.length === 0,
          '…and nothing either room stands on the floor sticks out through the round wall',
          outside.length ? [...new Set(outside)].join(' ') : 'every solid in both checkers is inside the disc');

        /* ══ you cannot walk on somebody else's roof ══ */
        const shell = tw.slice(tw.indexOf('class CheckerShell extends Node2D:'),
                               tw.indexOf('func _furnish_square_extras'));
        ok(/ConvexPolygonShape2D\.new\(\)/.test(shell) && /StaticBody2D\.new\(\)/.test(shell)
           && /cos\(a\) \* d\.x \* 0\.5 \* FILL/.test(shell) && !/solid = false/.test(shell),
          '⭐ the other people\'s checkers are SOLID, as a disc and not as its box',
          '⚠ a rect\'s corners are open sand, and sand you cannot walk on is a wall with nothing drawn in it');
        /* ⚠ CircleShape2D UNDER A SQUASHED NODE does not error — Godot quietly uses one axis. */
        ok(!/CircleShape2D/.test(shell),
          '…and not a circle shape under a non-uniform scale, which Godot ignores without saying so');
        const lots = [...tw.slice(tw.indexOf('func _furnish_neighbors'),
          tw.indexOf('func _furnish_trees')).matchAll(/Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
          .map((m) => [+m[1], +m[2]]);
        ok(lots.length === 6, '⛑ …and there are six of them  (his: "remove three of them")',
          lots.length + ' lots');
        /* ⚠⚠ SOLID NOW, so a lot that overlaps a road is a road with a house parked in it. */
        const trail = num(tw, 'TRAIL_X'), WIDE = 230;
        const homeAt = /const HOME_AT := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(tw);
        const maxAt = /const MAX_HOME_AT := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(tw);
        const blocks = lots.filter(([x, y]) =>
          (Math.abs(x - trail) < WIDE * 0.5 + 26)
          || (homeAt && maxAt && Math.abs(y - +homeAt[2]) < WIDE * 0.28
              && x > Math.min(+maxAt[1], +homeAt[1]) - 40 && x < Math.max(+maxAt[1], +homeAt[1]) + 40));
        ok(blocks.length === 0, '…and not one of them stands in the haul road or in the lane',
          blocks.map((b) => b.join(',')).join(' · ') || 'the roads are clear');

        /* ══ the greeting reads the wall clock — 2026-09-24 ══ */
        /* his: "make the 'Good Morning, User' line reflect the true local time … good afternoon after noon local, and good evening after 5 pm local, then good morning again after midnight" */
        const clk = code(rd('clock.gd')), zn = code(rd('zone.gd'));
        const gf = fnGd(clk, 'greeting');
        ok(/const GREET_NOON := 12 \* 60/.test(clk) && /const GREET_EVENING := 17 \* 60/.test(clk)
           && /m >= GREET_EVENING:\s*\n\s*return "Evening"/.test(gf)
           && /m >= GREET_NOON:\s*\n\s*return "Afternoon"/.test(gf) && /return "Morning"/.test(gf),
          '⭐ the greeting turns over at noon, at five, and at midnight');
        ok(/TownClock\.greeting\(\)/.test(fnGd(zn, '_greet')) && !/"Morning, %s/.test(zn),
          '…and the room asks the clock for it rather than typing one in',
          'it said Morning at eleven at night');
        /* ⚠⚠ NOT phase(). Everything that LIGHTS the town rides the sun and moves with the
           calendar; a greeting is three fixed hours he named, the same every day of the year. */
        ok(!/phase\(\)|sun\(\)|is_dark\(\)/.test(gf),
          '⚠⚠ …off FIXED hours, not the sun  (in June 8 pm is broad daylight and phase() says so)');

        /* ══ a fridge in the checker ══ */
        /* his: "Let's add a fridge to my checker home." */
        ok(/const FRIDGE_AT := Vector2\(/.test(hm) && /class Fridge extends Node2D:/.test(hm)
           && /_solid\(fridge, Rect2\(/.test(hm),
          '⭐ there is a fridge in Nate\'s checker, and you walk round it',
          '⚠ the disc audit above already holds it inside the round wall, off FRIDGE_AT');

        /* ══ his fridge and rug, from Blender — 2026-09-30 ══ */
        /* his: "I made a fridge and a rug for my checker home in blender - can you add them in please?" */
        {
          const gmSrc = fs.readFileSync(path.join(ROOT, 'tests/gen-models.js'), 'utf8');
          const gone = ['fridge', 'rug'].filter((n) => !fs.existsSync(GDF(n + '.glb')));
          ok(/\{ name: 'Fridge', godot: 'art\/fridge\.glb' \}/.test(gmSrc) && /\{ name: 'Rug', godot: 'art\/rug\.glb' \}/.test(gmSrc)
             && gone.length === 0,
            '⭐ his fridge and rug ride gen:models into the game  (game only — no `out`, nothing on the site)',
            gone.length ? 'missing from the game: ' + gone.join(', ') + '.glb — npm run gen:models -- Fridge Rug' : 'both .glb in art/');
          ok(/TownProp\.make\("res:\/\/art\/fridge\.glb", TownPlayerModel\.TILT,/.test(hm)
             && /TownProp\.make\("res:\/\/art\/rug\.glb", rad_to_deg\(asin\(RY \/ RX\)\),/.test(hm)
             && /_rug\.draw_on\(self, Rect2\(where\("Rug", RUG_AT\) - d \* 0\.5, d\)\)/.test(hm),
            '…the fridge stood at the PEOPLE\'S angle, the rug lying at the FLOOR\'S',
            'a rug at 14° is a sliver; a fridge at the floor\'s 34° shows its roof');
        }

        /* ══ light through the window · the board up close · the other two dogs · his gear — 2026-10-09 ══ */
        /* his: "Can we make some light shine in to my checker house?  And let's have a way to zoom in to my board in the house so we can teach the dogs.   I can try and teach the other dogs but they fail hilariously (come back in to the room and instead of a piece moved properly, the pieces are on the floor).  Add some weightlifting equipment, running shoes, and rollerblades" */
        {
          const bv = fs.existsSync(GDF('board_view.gd')) ? code(rd('board_view.gd')) : '';
          const gs2 = code(rd('game_state.gd')), ui2 = code(rd('town_ui.gd'));
          const hb2 = hm.slice(hm.indexOf('class HomeBoard extends Interactable:'));
          const day = cr.slice(cr.indexOf('class Daylight extends Node2D:'));
          /* a method of an INNER class — fnGd() runs on to the next column-0 line. */
          const fnIn = (src, name) => {
            const a = src.indexOf('\tfunc ' + name + '(');
            if (a < 0) return '';
            const rest = src.slice(a + 1);
            const b = rest.search(/\n\t(?:static )?func |\n\S/);
            return b < 0 ? rest : rest.slice(0, b);
          };
          const v2 = (src, n) => {
            const h = layoutAt(src, n); if (h) return h;
            const m = new RegExp('const ' + n + ' := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)').exec(src);
            return m ? { x: +m[1], y: +m[2] } : null;
          };
          const strs2 = (s) => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);

          /* ── the light ── */
          ok(/class Daylight extends Node2D:/.test(cr) && /\n\tadd_child\(Daylight\.new\(\)\)/.test(fnGd(cr, '_furnish'))
             && !/CanvasModulate/.test(cr) && !/CanvasModulate/.test(hm) && !/CanvasModulate/.test(mx),
            '⭐ light comes in at the checker window — in the shell both checkers are built from',
            '⚠ ADDED, never a CanvasModulate: if a renderer drops 2D lights the room is the room it was');
          ok(/\tl\.enabled = on/.test(day) && /_spill\.enabled = on/.test(day) && /var on := _power > 0\.02/.test(day),
            '⚠ …and a light with nothing to give is switched OFF, not left at energy 0',
            'energy 0 still runs on every pixel the light touches');
          const touch = num(day, 'TOUCH');
          ok(/light_mask = Daylight\.SCENERY/.test(cr) && /if c is CanvasItem and not \(c is TownNPC\):/.test(cr)
             && /_touch = _lamp\(pane\(\), LIVING\)/.test(day) && /_touch\.energy = _power \* TOUCH/.test(day)
             && touch > 0 && touch <= 0.5,
            '⚠⚠ the floor and the furniture take the whole patch, the dogs and you a fraction of it',
            'a 2D light multiplies what it lands on: at full strength a pink dog in the sun is a white dog');
          ok(/static func window\(\) -> Rect2:/.test(cr) && /static func sky\(\) -> Vector3:/.test(cr)
             && /var win := CheckerRoom\.window\(\)/.test(day) && /CheckerRoom\.sky\(\)/.test(day)
             && /\nfunc _draw\(\) -> void:[\s\S]*?var win := CheckerRoom\.window\(\)\s*\n\s*var sky := CheckerRoom\.sky\(\)/.test(cr),
            '…and the pane and the patch read ONE window and ONE sky');
          /* ⚠⚠ RE-DERIVED: every minute of four days, on both clocks. */
          const TH = v2(day, 'THROW'), SD = v2(day, 'SIDE');
          const LAT = num(clk, 'LATITUDE'), NOON = num(clk, 'SOLAR_NOON');
          let worstLit = 0, minutes = 0;
          if (TH && SD && M) {
            const wm = num(cr, 'WIN_X') + num(cr, 'WIN_W') / 2;
            const foot = { x: wm, y: M.y - RY * Math.sqrt(Math.max(0, 1 - Math.pow((wm - M.x) / RX, 2))) };
            for (const doy of [80, 172, 266, 355]) {
              for (const dst of [0, 1]) {
                const decl = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (doy - 81) / 365);
                const half = Math.acos(Math.min(1, Math.max(-1, -Math.tan(LAT * Math.PI / 180) * Math.tan(decl)))) * 180 / Math.PI / 15;
                const up = (NOON + dst - half) * 60, down = (NOON + dst + half) * 60;
                for (let m = 0; m < 1440; m++) {
                  const f = (m >= up && m < down) ? (m - up) / Math.max(down - up, 1)
                    : ((((m - down) % 1440) + 1440) % 1440) / Math.max(1440 - (down - up), 1);
                  const high = Math.sin(Math.PI * f);
                  const at = { x: foot.x + (2 * f - 1) * (SD.y + (SD.x - SD.y) * high), y: foot.y + TH.y + (TH.x - TH.y) * high };
                  worstLit = Math.max(worstLit, ell(at.x, at.y));
                  minutes++;
                }
              }
            }
          }
          ok(minutes === 11520 && worstLit < 0.97,
            '⚠⚠ …and on no minute of the year does the patch leave the round floor',
            'worst ' + worstLit.toFixed(3) + ' of the way to the wall, over ' + minutes + ' minutes');

          /* ── his gear ── */
          ok(/class Rack extends Node2D:/.test(hm) && /class FloorWeights extends Node2D:/.test(hm)
             && /class Shoes extends Node2D:/.test(hm) && /class Blades extends Node2D:/.test(hm)
             && /rack\.position = where\("Rack", RACK_AT\)/.test(hm) && /_solid\(rack, Rect2\(/.test(hm)
             && /\[FloorWeights\.new\(\), where\("Mat", MAT_AT\)\], \[shoes, where\("Shoes", SHOES_AT\)\], \[blades, where\("Blades", BLADES_AT\)\]/.test(hm),
            '⭐ a bench and a bar, weights on a mat, his running shoes and his rollerblades are in the checker',
            'the bench presses, the shoes and the rollerblades go on (10-15); the weights are scenery; only the rack is solid');
          const gear = ['RACK_AT', 'MAT_AT', 'SHOES_AT', 'BLADES_AT'].map((n) => [n, v2(hm, n)]);
          const offFloor = gear.filter(([, p]) => !p || ell(p.x, p.y) > 0.93).map(([n]) => n);
          ok(offFloor.length === 0, '…every one of them on the floor  (the rack\'s box is in the disc audit above)',
            offFloor.join(' ') || gear.map(([n, p]) => n + ' ' + ell(p.x, p.y).toFixed(2)).join(' · '));

          /* ── the board, up close ── */
          ok(bv !== '' && /^class_name BoardView\s*\nextends CanvasLayer$/m.test(bv)
             && /add_to_group\("town_cover"\)/.test(bv)
             && /remove_from_group\("town_cover"\)\s*\n\s*TownZone\.uncovered\(\)\s*\n\s*closed\.emit\(\)/.test(bv),
            '⭐ the board in the house has a close-up, and it holds your feet the way the paper does',
            '⚠ uncovered() on the way out, or the press that closed it opens the board again');
          /* ⛑⛑ 2026-10-09: `while y < s.y` with a step of zero ran Godot out of memory, four launches running. */
          ok(!/^\s*while\b/m.test(bv) && /_cell = maxf\(floorf\(/.test(bv) && num(bv, 'MIN_CELL') >= 8
             && /var plank: float = maxf\(c, MIN_CELL\)/.test(bv) && /var band_h: float = minf\(/.test(bv),
            '⛑⛑ …with no open-ended loop in its painter, a floor under the square and a cap on the caption',
            'a caption measured one letter to a line made the square negative and a plank loop endless');
          ok(/_cap\.size\.x = [^\n]+\n\s*_cap\.text = ""\s*\n\s*_cap\.text = str\(scene\.get\("line", ""\)\)\s*\n\s*_cap\.size\.y = 0\.0/.test(bv),
            '⚠⚠ …and its caption is measured WIDTH, then TEXT, then height',
            'a new Label is nothing wide: text first comes back taller than the screen');
          ok(/var bh: float = TownUI\.finger\(self\)/.test(bv) && /func css_unit\(\) -> float:/.test(ui2),
            '⚠ its buttons are a thumb tall in CSS pixels  (44 * k is 38px on his phone)');
          ok(/if _out >= 0\.0 or _t < DWELL or running\(\) or/.test(fnGd(bv, '_press'))
             && /elif running\(\):\s*\n\s*if accept:\s*\n\s*_lt = DONE/.test(fnGd(bv, '_unhandled_input')),
            '⚠ while a piece is moving a press finishes the move and nothing else',
            'a hurried Enter must not skip the lesson and teach the next dog in one go');
          ok(!/func (legal|attack|is_attacked|gen_moves|in_check|can_move|moves_for)/.test(bv) && /const LESSON := \{/.test(bv),
            '⛑ NO CHESS IN GODOT: what moves on that board is DATA');
          const sysj2 = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-systems.js'), 'utf8');
          const pirc6 = ((sysj2.match(/pircb:[\s\S]{0,400}?'\*':\s*\[([^\]]+)\]/) || [])[1] || '')
            .split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean).slice(0, 6);
          const lessons = {};
          for (const m of bv.matchAll(/"(\w+)": \{ "piece": "(\w)", "white": (true|false), "path": \[([^\]]+)\] \}/g)) {
            const squares = m[4].split(',').map((s) => s.trim().replace(/"/g, ''));
            lessons[m[1]] = { piece: m[2], white: m[3] === 'true', from: squares[0], move: squares[0] + squares[squares.length - 1] };
          }
          const kn = lessons.knight || {}, pw = lessons.pawn || {}, wt = lessons.watch || {};
          ok(pirc6.length === 6 && pirc6.includes(kn.move) && pirc6.includes(pw.move) && kn.white === false && pw.white === false,
            '⭐⭐ the knight and the pawn Princess moves ARE the Academy\'s Pirc',
            kn.move + ' ' + pw.move + '  in  ' + pirc6.join(' '));
          const hop = (mv) => {
            if (!mv) return false;
            const df = Math.abs(mv.charCodeAt(0) - mv.charCodeAt(2)), dr = Math.abs(+mv[1] - +mv[3]);
            return (df === 1 && dr === 2) || (df === 2 && dr === 1);
          };
          ok(wt.white === true && wt.piece === 'n' && wt.from === 'g1' && hop(wt.move) && hop(kn.move),
            '…and the move you show the other two is a knight\'s, from where a knight starts', wt.move || 'none');

          /* ── the other two: each at his own board since 2026-10-10 ── */
          const rowsFn = fnIn(hb2, '_rows'), theirs = fnIn(hb2, '_theirs');
          const menus = [...theirs.matchAll(/open_talk\(prompt_text, [^\n]+\[\s*\n((?:\s*\{ "id": [^\n]+\n?)+)/g)]
            .map((m) => (m[1].match(/"id": "(\w+)"/g) || []).join(' '));
          ok(/"id": "look", "text": "Look closer\."/.test(rowsFn) && !/Milo|Argus|Teach/.test(rowsFn)
             && menus.length === 2 && menus.every((m) => (m.match(/"id"/g) || []).length === 3)
             && /"id": "tidy"/.test(menus[0]) && /"id": "teach"/.test(menus[1]) && menus.every((m) => /"look"/.test(m) && /"bye"/.test(m)),
            '⭐ her menu is the one it was, and each of theirs is three rows',
            'three more rows on one board made that menu seven tall — most of his phone');
          const pupilsFn = fnIn(hb2, '_pupils');
          ok(/if dog == "Princess" and _princess\(\) != null:\s*\n\s*return \[\{ "id": "Princess", "text": "Teach Princess" \}\]\s*\n\s*return \[\]/.test(pupilsFn),
            '…and the close-up teaches Princess, at her own board, and nobody else from anywhere');
          const left = (/const LEFT := "([^"]*)"/.exec(hb2) || [0, ''])[1];
          const floored = [...((/const FLOORED := \{([\s\S]*?)\n\t\}/.exec(hb2) || [0, ''])[1]).matchAll(/"(\w+)": "([^"]*)"/g)]
            .map((m) => [m[1], m[2]]);
          const setUp = (/const SET_UP := "([^"]*)"/.exec(hb2) || [0, ''])[1];
          const spoil = /\b(plays?|played|knows?|knew|learn(s|ed|ing)?|understands?|chess)\b/i;
          ok(/^You /.test(left) && /%s/.test(left) && !spoil.test(left) && floored.length === 2 && setUp !== '' && !spoil.test(setUp)
             && floored.every(([who, line]) => line.startsWith(who + ' ') && !spoil.test(line))
             && floored.map(([who]) => who).join(' ') === 'Milo Argus'
             && floored.every(([who]) => new RegExp('"' + who + '":\\s+\\[Color').test(dg)),
            '⛑ ONLY HUMANS TALK: what you do, then what the dog did, starting with its name',
            '⚠ and no line at their boards may say a dog can play — that is Princess\'s to give away');
          ok(/\n\tnow = turn\(\)\s*\n\s*for d in left_out:\s*\n\s*tidy\.erase\(d\)\s*\n\s*bump\[d\] = int\(bump\.get\(d, 0\)\) \+ 1\s*\n\s*left_out\.clear\(\)/.test(fnGd(hm, 'arrive'))
             && /NateHome\.arrive\(\)/.test(fnGd(hm, '_furnish_room'))
             && /static var left_out: Dictionary = \{\}/.test(hm) && /static var tidy: Dictionary = \{\}/.test(hm)
             && /static var bump: Dictionary = \{\}/.test(hm) && /static var seen: Dictionary = \{\}/.test(hm)
             && /NateHome\.left_out\[dog\] = true/.test(fnIn(hb2, 'leave_out'))
             && !/left_out|NateHome\.(now|tidy|bump|seen)\b/.test(gs2),
            '⭐ you leave the lesson out, and the room you come back into is what became of it',
            '⚠ static, never saved or pushed: it outlives the walk outside and nothing else');
          ok(/if NateHome\.wrecked\(dog\):\s*\n\s*open_talk\(prompt_text, str\(FLOORED\[dog\]\)/.test(theirs)
             && theirs.indexOf('str(FLOORED[dog])') < theirs.indexOf('"id": "teach"')
             && /if id == "tidy":\s*\n\s*NateHome\.tidy\[dog\] = NateHome\.now\s*\n\s*queue_redraw\(\)\s*\n\s*changed\.emit\(\)/.test(fnIn(hb2, '_on_chose'))
             && /low\.changed\.connect\(queue_redraw\)/.test(hm),
            '…and the mess comes first: nobody is taught anything until the pieces are picked up',
            '⚠ and the FLOOR is the room\'s to repaint when you do');
          const sh = fnIn(hb2, 'show_her');
          ok(sh.indexOf('_open(') > 0 && sh.indexOf('_open(') < sh.indexOf('GameState.story.discover_dogs_play()')
             && /get_first_node_in_group\("town_cover"\) != null or TownJournal\.is_open\(get_tree\(\)\)/.test(fnGd(zn, '_story'))
             && /board\.stood_up\.connect\(_story\)/.test(hm),
            '⚠⚠ the secret is given away with the close-up already up, and its story beat waits until you look up',
            'a beat started under a cover narrates behind it, unread');
          /* ⚠ RE-DERIVED: in the disc, and inside no furniture's floor box. */
          const boardAt = v2(hm, 'BOARD_AT'), argusAt = v2(hm, 'ARGUS_BED_AT');
          const boxes = [];
          for (const m of hm.matchAll(/_solid\((\w+), Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)\)/g)) {
            const want = new RegExp(m[1] + '\\.position = (?:where\\("\\w+", )?([A-Z_]+)').exec(hm);
            const at = want && v2(hm, want[1]);
            const sc = +(new RegExp(m[1] + '\\.scale = Vector2\\(([\\d.]+),').exec(hm) || [0, 1])[1];
            if (at) boxes.push({ x: at.x + +m[2] * sc, y: at.y + +m[3] * sc, w: +m[4] * sc, h: +m[5] * sc });
          }
          /* ⚠ PRINCESS'S TABLE IS THE ONLY SOLID BOARD: the two on the floor are added as pictures, below. */
          const miloAt = v2(hm, 'MILO_BOARD_AT'), argusBoardAt = v2(hm, 'ARGUS_BOARD_AT');
          const lowS = +(/low\.scale = Vector2\(([\d.]+), ([\d.]+)\)/.exec(hm) || [0, 0])[1];
          const pic = (p) => ({ x: p.x - 23 * lowS, y: p.y - 47 * lowS, w: 46 * lowS, h: 46 * lowS });
          const cush = ['DOG_BED_AT', 'MILO_BED_AT', 'ARGUS_BED_AT'].map((n) => [n.replace('_BED_AT', ''), v2(hm, n)]);
          const scat = miloAt ? [...((/const SCATTER := \[([\s\S]*?)\n\]/.exec(hm) || [0, ''])[1])
            .matchAll(/Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
            .map((m) => ({ x: miloAt.x + +m[1], y: miloAt.y + +m[2] })) : [];
          const inBox = (p, bx) => p.x > bx.x && p.x < bx.x + bx.w && p.y > bx.y && p.y < bx.y + bx.h;
          const covers = miloAt && argusBoardAt && lowS
            ? boxes.concat([pic(miloAt), pic(argusBoardAt)], cush.map(([, c]) => ({ x: c.x - 40, y: c.y - 20, w: 80, h: 40 }))) : [];
          const hidden = scat.filter((p) => ell(p.x, p.y) > 0.92 || covers.some((bx) => inBox(p, bx)));
          const piece = num(hm, 'FLOOR_PIECE');
          const clumped = scat.filter((p, i) => scat.some((q, j) => j < i && Math.hypot(p.x - q.x, p.y - q.y) < piece));
          ok(boxes.length >= 4 && covers.length === boxes.length + 5 && scat.length >= 10 && piece > 0 && hidden.length === 0 && clumped.length === 0,
            '…Milo\'s scatter lies on open floor: inside the disc, under no furniture, on no cushion and off both boards',
            hidden.length || clumped.length ? hidden.concat(clumped).map((p) => p.x + ',' + p.y).join(' ')
              : scat.length + ' spots against ' + covers.length + ' things, none within a piece of another');
          const rowM = /_floor_piece\(where\("ArgusBed", ARGUS_BED_AT\) \+ Vector2\((-?[\d.]+) \+ ([\d.]+) \* float\(i\), (-?[\d.]+)\)/.exec(hm);
          const rowN = ((/const ROW := "(\w+)"/.exec(hm) || [0, ''])[1]).length;
          const rowEnds = rowM && argusAt
            ? [0, rowN - 1].map((i) => ({ x: argusAt.x + +rowM[1] + +rowM[2] * i, y: argusAt.y + +rowM[3] })) : [];
          ok(rowEnds.length === 2 && rowN >= 6 && rowEnds.every((p) => ell(p.x, p.y) < 0.92) && +rowM[3] <= -60,
            '…and Argus\'s row stands along the back of his own cushion, clear of his nameplate',
            rowEnds.map((p) => p.x + ',' + p.y).join(' → ') || 'no row');
          const pf = fnGd(dg, 'paint_front');
          ok(/ci\.draw_set_transform\(at, 0\.0, Vector2\(s, s\)\)/.test(pf) && !/deg_to_rad|tilt/.test(pf),
            '⚠⚠ a dog across the board is never drawn with the head tilt  (the 20° is paint_sitting\'s, and canon)');
        }

        /* ══ a tap on the glass walks him there · a mark over what is new — 2026-10-10 ══ */
        /* his: "Let's work on how to engage someone easier on the mobile - it's a little hard to do.  Then, I'll want things to exclaim or glow when they have a new action to take, or if something has changed, like a letter in the mailbox or the at-home chess board." */
        {
          const padG = code(rd('touch_pad.gd')), ply = code(rd('player.gd')), itr = code(rd('interactable.gd'));
          const ntc = fs.existsSync(GDF('notice.gd')) ? code(rd('notice.gd')) : '';
          const znN = code(rd('zone.gd')), npcN = code(rd('npc.gd')), chN = code(rd('challenger.gd'));
          const mbN = code(rd('mailbox.gd')), papN = code(rd('paper.gd')), gsN = code(rd('game_state.gd'));
          const crsN = code(rd('crossing.gd')), mineN = code(rd('mine.gd')), spN = code(rd('speech.gd'));
          const fnIn2 = (src, name) => {
            const a = src.indexOf('\tfunc ' + name + '(');
            if (a < 0) return '';
            const rest = src.slice(a + 1);
            const b = rest.search(/\n\t(?:static )?func |\n\S/);
            return b < 0 ? rest : rest.slice(0, b);
          };

          /* ── the tap ── */
          const tapCss = num(padG, 'TAP_CSS'), tapMs = num(padG, 'TAP_MS'), keeps = num(padG, 'TAP_KEEPS_MS');
          ok(/if _slid <= TAP_CSS \* css\(\) and Time\.get_ticks_msec\(\) - _down_ms <= TAP_MS:\s*\n\s*_tap = t\.position/.test(fnGd(padG, '_unhandled_input'))
             && /_slid = maxf\(_slid, d\.position\.distance_to\(_origin\)\)/.test(padG)
             && tapCss >= 6 && tapCss <= 20 && tapMs >= 150 && tapMs <= 500,
            '⭐ a finger that lifts where it landed is a TAP; one that slid, or stayed, is still the stick',
            tapCss + ' CSS px · ' + tapMs + ' ms');
          ok(/return at if Time\.get_ticks_msec\(\) - _tap_ms <= TAP_KEEPS_MS else Vector2\.INF/.test(fnGd(padG, 'take_tap'))
             && /_tap = Vector2\.INF/.test(fnGd(padG, 'take_tap')) && keeps > 0 && keeps <= 400,
            '⚠ …taken once, and dropped if nobody takes it',
            'a tap made under a menu must not fire when the menu shuts');
          ok(/return u\.css_unit\(\) if u != null else k\(\)/.test(fnGd(padG, 'css')),
            '⚠ …and measured in CSS pixels, the unit a finger comes in  (k() holds TEXT a constant size)');
          const onTap = fnGd(ply, '_on_tap');
          const reachCss = num(ply, 'TAP_CSS');
          ok(/if it == null or not it\.is_visible_in_tree\(\) or not it\.monitoring:\s*\n\s*continue/.test(onTap)
             && /var r := it\.tap_rect\(\)\s*\n\s*if not r\.has_area\(\):\s*\n\s*continue/.test(onTap)
             && /var slop: float = TAP_CSS \* \(pad\.css\(\) if pad != null else 1\.0\) \/ maxf\(zoom, 0\.01\)/.test(onTap)
             && /if out > slop:\s*\n\s*continue/.test(onTap) && reachCss >= 18 && reachCss <= 36,
            '⭐ the tap means the thing under the finger, or the nearest within a fingertip of it',
            reachCss + ' CSS px — never somebody who is out today, never a thing with no picture');
          ok(/if _near\.has\(best\):\s*\n\s*_pin = best\s*\n\s*_refresh_target\(\)\s*\n\s*best\.interact\(self\)\s*\n\s*return\s*\n\s*_goal = best\s*\n\s*_way = best\.approach\(\)/.test(onTap),
            '…in reach it is a press; out of reach he walks to it');
          const phys = fnGd(ply, '_physics_process');
          ok(/if is_instance_valid\(_goal\):\s*\n\s*if dir\.length_squared\(\) > 0\.001:\s*\n\s*_goal = null\s*\n\s*else:\s*\n\s*dir = _toward_goal\(_delta\)/.test(phys)
             && /if _in_talk\(\):\s*\n\s*velocity = Vector2\.ZERO\s*\n\s*_goal = null/.test(phys),
            '⚠ his own hand ends the walk: a key, the stick, or a conversation that opened first');
          const tg = fnGd(ply, '_toward_goal');
          const stall = num(ply, 'STALL_SECS'), goalS = num(ply, 'GOAL_SECS');
          ok(/if global_position\.distance_to\(_stall_at\) < STALL_UNITS:\s*\n\s*_goal = null/.test(tg)
             && /if _goal_t > GOAL_SECS or not _goal\.is_visible_in_tree\(\) or not _goal\.monitoring:\s*\n\s*_goal = null/.test(tg)
             && !/^\s*while\b/m.test(tg) && stall > 0 && stall <= 1 && goalS > 1 && goalS <= 10,
            '⚠⚠ …and the walk gives up: against a wall, after a thing that left, after ' + goalS + ' seconds',
            'a walk that never ends is a player nobody can steer');
          ok(/if _near\.has\(it\):\s*\n\s*_pin = it\s*\n\s*_refresh_target\(\)\s*\n\s*if it\.tap_uses\(\):\s*\n\s*used = true/.test(fnGd(ply, '_process'))
             && /func tap_uses\(\) -> bool:\s*\n\s*return url == "" and not walks_in\(\)/.test(dr),
            '⛑⛑ a ring or a door that opens a PAGE is never used on arrival: he walks up, and the press is the next one',
            'a browser opens a tab only on a fresh press; seconds after the tap it navigates the town away instead');
          ok(/func walks_in\(\) -> bool:\s*\n\s*return walk_in and scene_path != "" and url == "" and energy_cost <= 0/.test(dr)
             && /if not live or not walks_in\(\):\s*\n\s*return/.test(fnGd(dr, '_physics_process'))
             && /return \[to_global\(Vector2\(m\.get_center\(\)\.x, m\.end\.y \+ [\d.]+\)\), to_global\(door_into\(\)\)\]/.test(fnGd(dr, 'approach'))
             && /func stops_in_reach\(\) -> bool:\s*\n\s*return not walks_in\(\)/.test(dr),
            '⚠ a door you walk into is WALKED into: to the front of its mat, then in',
            'one walks_in() answers for the door\'s own trigger and for the tap');
          const seamAt = tw.indexOf('class TownSeam extends TownDoor:');
          const seamEnd = tw.indexOf('\nclass ', seamAt + 10);
          ok(seamAt > 0 && /\tfunc tap_rect\(\) -> Rect2:\s*\n\s*return Rect2\(\)/.test(tw.slice(seamAt, seamEnd)),
            '⚠ the edge of a window is drawn as nothing, so it is not a thing to tap',
            'a tap near the edge of the screen would walk him out of the window');
          ok(/func _ready\(\) -> void:\s*\n\s*add_to_group\("town_use"\)/.test(itr),
            '…and everything you can use is in one group, which is all a tap looks through');
          ok(/var live: bool = p != null and p\.use_ready\(\)\s*\n\s*if live != _ready_was:/.test(fnGd(padG, '_process'))
             && /func use_ready\(\) -> bool:\s*\n\s*return use_always or is_instance_valid\(_active\)/.test(ply)
             && /p\.use_always = true/.test(fnGd(crsN, '_make_player')) && /_over = true\s*\n\s*player\.use_always = true/.test(mineN),
            '⭐ USE is lit when a press will do something, and only then',
            'the crossing (it pauses) and the end of a mine run (the way out) are always live');

          /* ── the marks ── */
          ok(ntc !== '' && /^class_name TownNotice\s*\nextends CanvasLayer$/m.test(ntc)
             && /add_child\(TownNotice\.new\(\)\)[^\n]*\n\s*_build_hud\(\)/.test(fnGd(znN, '_ready'))
             && /\n\tlayer = 1\n/.test(fnGd(ntc, '_ready')) && !/CanvasModulate/.test(ntc),
            '⭐ a mark hangs over anything with something new — on a layer of its own, under the HUD',
            '⚠ a layer, not the room: the night darkens everything drawn in the world');
          const shows = fnGd(ntc, 'shows');
          ok(/return \(u != null and u\.is_talking\(\)\) or TownZone\.covered\(get_tree\(\)\)/.test(fnGd(ntc, '_down'))
             && /if _down\(\) or not is_instance_valid\(it\) or not _marks\.has\(it\) or not it\.is_visible_in_tree\(\):\s*\n\s*return false/.test(shows)
             && /if p != null and p\.target\(\) == it:\s*\n\s*return false/.test(shows)
             && /return sp == null or not sp\.speaking\(it\)/.test(shows)
             && /if _down\(\):\s*\n\s*return/.test(fnGd(ntc, '_paint')) && /if not is_instance_valid\(n\) or not shows\(n\):/.test(fnGd(ntc, '_paint')),
            '⚠⚠ …and comes down for a conversation, a cover, the thing you are standing at, and whoever is speaking',
            'the 09-03 rule: the name and the line own the space over a head');
          const poll = num(ntc, 'POLL');
          ok(poll >= 0.25 && poll <= 2 && /if _left <= 0\.0:\s*\n\s*_left = POLL/.test(fnGd(ntc, '_process'))
             && /if busy or _drew:\s*\n\s*_art\.queue_redraw\(\)/.test(fnGd(ntc, '_process')) && !/^\s*while\b/m.test(ntc),
            '⚠ news is asked ' + (1 / poll).toFixed(0) + ' times a second, never every frame, and nothing is redrawn while nothing is marked',
            'news() can cross to the page');
          ok(/xf \* \(it\.global_position \+ it\.notice_at\(\)\)/.test(fnGd(ntc, '_paint')) && !/to_global\(it\.notice_at\(\)\)/.test(ntc),
            '⚠ a mark\'s place is an offset in the world, like speech_top()',
            'the board at home is scaled: through to_global() its mark hung off the top of the room');
          /* ⚠⚠ WHO CAN BE MARKED IS A LIST ON PURPOSE: a mark that never clears is furniture. */
          const marked = GD_LIST.filter((f) => f.endsWith('.gd') && /\n\t*func news\(\) -> String:/.test(code(rd(f)))).sort();
          ok(marked.join(' ') === 'challenger.gd home.gd interactable.gd mailbox.gd npc.gd paper.gd',
            '⚠⚠ what can be marked is these and nothing else: the post, the board at home, people, the paper',
            marked.join(' '));
          ok(/func news\(\) -> String:\s*\n\s*return ""/.test(itr), '…and by default a thing has nothing new');
          ok(/func _peek\(\) -> void:\s*\n\s*_up = GameState\.town\.post_unread\(\) > 0 or not GameState\.story\.garrett_due\(\)\.is_empty\(\)/.test(mbN)
             && /func news\(\) -> String:\s*\n\s*return "post" if _up else ""/.test(mbN)
             && !/post_unread|garrett_due/.test(fnGd(mbN, '_draw')) && /if _up:/.test(fnGd(mbN, '_draw'))
             && /_left = 5\.0\s*\n\s*_peek\(\)/.test(fnGd(mbN, '_process'))
             && /GameState\.town\.read_post\(\)\s*\n\s*_peek\(\)/.test(fnGd(mbN, '_show')),
            '⭐ a letter in the box: the flag and the mark read ONE answer, asked every five seconds and when you read',
            'post_unread() crosses to the page');
          const hbN = hm.slice(hm.indexOf('class HomeBoard extends Interactable:'));
          const bnews = fnIn2(hbN, 'news');
          ok(/var fresh: bool = int\(NateHome\.seen\.get\(dog, -1\)\) != NateHome\.stamp\(dog\)/.test(bnews)
             && /return "mess" if fresh and NateHome\.wrecked\(dog\) else ""/.test(bnews)
             && /if _lesson and not GameState\.story\.dogs_play and _princess\(\) != null:\s*\n\s*return "lesson"/.test(bnews)
             && /return "moved" if fresh and NateHome\.pirc_done\(\) > 0 else ""/.test(bnews)
             && /NateHome\.seen\[dog\] = NateHome\.stamp\(dog\)/.test(fnIn2(hbN, 'interact'))
             && /_asked = 5\.0\s*\n(?:\s*#[^\n]*\n)*\s*if dog == "Princess":\s*\n\s*_lesson = not GameState\.story\.dogs_play and GameState\.academy_stage\(\) >= PLAYS_AT/.test(fnIn2(hbN, '_process')),
            '⭐ the boards at home: what a dog did since you last LOOKED; and, until the secret is out, a lesson she has not been shown',
            '⚠ a mark that never goes out is wallpaper — opening the board is what puts it out');
          const nnews = fnGd(npcN, 'news');
          ok(/gift_day == TownClock\.weekday\(\) and GameState\.people\.gift_waiting\(\)/.test(nnews)
             && /GameState\.people\.hearts_for\(who\) >= GameState\.town\.BOAT_HEARTS/.test(nnews) && /not GameState\.town\.has_part\(/.test(nnews)
             && /if GameState\.board\.key_at\(i\) != "" and facts_left\(GameState\.board\.key_at\(i\)\) > 0:\s*\n\s*return true/.test(fnGd(gsN, 'gift_waiting'))
             && /if not gift_ready\(\):\s*\n\s*return false/.test(fnGd(gsN, 'gift_waiting')),
            '⭐ a person: her gift on her day when there is one to give, a part of the boat they would hand over now',
            '⚠ gift_ready() alone is true all day on the desktop, where nothing can be given');
          const cnews = fnGd(chN, 'news');
          ok(/if str\(f\.get\("who", ""\)\) == who and met:\s*\n\s*return "favor"/.test(cnews)
             && /str\(f\.get\("target_who", ""\)\) == who and not met:\s*\n\s*return "word"/.test(cnews)
             && /GameState\.people\.lessons_owed\(who\) > 0 and GameState\.people\.facts_left\(key\) > 0:\s*\n\s*return "lesson"/.test(cnews)
             && /return super\(\)/.test(cnews) && !/can_ask|study_offered|beaten_today/.test(cnews),
            '…a favor of theirs you have done, word you are carrying to them, a lesson they owe you',
            '⚠ NOT "Need a hand?" and not a study: those stand for weeks');
          ok(/func notice_up\(\) -> bool:\s*\n\s*return false/.test(npcN)
             && /return Vector2\(24\.0 if animal else 22\.0, _top\(\) - 6\.0\)/.test(fnGd(npcN, 'notice_at')),
            '⚠⚠ a person\'s mark hangs DOWN beside the head from under the name, never over it',
            'standing up from the shoulder it covered the name on his phone');
          ok(/return "paper" if GameState\.town\.paper_fresh\(\) else ""/.test(papN), '…and today\'s paper, until you open it');
          ok(/func _renotice\(\) -> void:/.test(itr) && (itr.match(/_talking = false\s*\n\s*_renotice\(\)/g) || []).length === 2,
            '…and a mark goes as the box shuts, not half a second later');
          ok(/if is_instance_valid\(b\.who\):\s*\n\s*_poke\(b\.who\)/.test(fnGd(spN, '_drop')),
            '⚠ a speaker freed mid-line is checked before it is handed on  (found by a probe, 10-10)');
        }

        /* ══ a thumb · a name under the HUD · a line under USE · the map's names — 2026-10-12 ══ */
        /* his: "Great please work through the Seen and Not Fixed" */
        /* ⚠ THE FIFTH THING ON THAT LIST HAS NO CHECK, BECAUSE IT WAS NEVER FOUND: two white marks at dusk,
           seen once, in one picture of the first desktop wrapper. Not reproduced in the game (native and
           web, pinned to that day and minute; the real build at real dusk) nor in the desktop program.
           The commit that added this block calls them the site's skyline windows. That was a guess,
           and letting the site's layers back over the game did not bring them back. Cause unknown. */
        {
          const uiS = code(rd('town_ui.gd')), znS = code(rd('zone.gd')), jrS = code(rd('journal.gd'));
          const papS = code(rd('paper.gd')), phoS = code(rd('photo.gd')), lkS = code(rd('lookout.gd'));
          const itS = code(rd('interactable.gd')), padS = code(rd('touch_pad.gd')), twS = code(rd('town.gd'));
          const mapS = code(rd('map.gd')), ptlS = code(rd('portal.gd')), drS = code(rd('door.gd'));
          const n1 = (re, src) => { const m = re.exec(src); return m ? +m[1] : NaN; };

          /* ── 1 · every button is a thumb tall ── */
          ok(/return maxf\(FINGER_CSS \* TownZone\.ui_scale\(n\), FINGER_CSS \* \(ui\.css_unit\(\) if ui != null else 1\.0\)\)/
               .test(fnGd(uiS, 'finger')) && /static func finger\(n: Node\) -> float:/.test(uiS),
            '⛑ ONE answer to "how tall is a button": 44 scaled units, and never under 44 CSS px on the glass',
            '44 * ui_scale alone was 38 CSS px on his phone (352x560), on every button that used it');
          {
            /* every file that makes a Button, found, not listed */
            /* ⚠ A PAD'S BUTTON PRESS IS NOT A BUTTON ON THE GLASS: pad.gd makes `InputEventJoypadButton`s. */
            const makers = GD_LIST.filter((f) => f.endsWith('.gd') && /Button\.new\(\)/.test(code(rd(f)).replace(/InputEventJoypadButton\.new\(\)/g, '')));
            const flat = makers.filter((f) => /Vector2\([^()\n]*, 44\.0 \* _?k\)|= 44\.0 \* _?k\s*$/m.test(code(rd(f))));
            const off = makers.filter((f) => f !== 'town_ui.gd' && !/TownUI\.finger\(self\)/.test(code(rd(f))));
            ok(makers.length >= 7 && flat.length === 0 && off.length === 0,
              '⛑ …and every file that makes a button asks it  (the Journal\'s nine, the corner tab, the paper, the telescope, the camera, the board)',
              makers.length + ' files make buttons; still 44 * k: ' + (flat.join(' ') || 'none') + '; never ask: ' + (off.join(' ') || 'none'));
          }
          ok(/_btns\[i\]\.size = Vector2\(bw, bh\)/.test(jrS) && /_sound\.size = Vector2\(w2, bh\)/.test(jrS) && /_who\.size = Vector2\(w2, bh\)/.test(jrS)
             && /_btns\[TABS\.size\(\)\]\.size = Vector2\(w2, bh\)/.test(jrS) && /zb\.size = Vector2\(zw, bh\)/.test(jrS)
             && /sb\.size = Vector2\(sw, bh\)/.test(jrS),
            '   the Journal: its tabs, Character, Sound, Close, the three time-zone buttons, the three saves and New Game');
          {
            /* ⚠ ON A DESKTOP NOTHING MOVES: a thumb there is 44, and each new sum is the old number. */
            const row = n1(/var row2: float = 50\.0 \* k \+ \(\(bh \+ ([\d.]+) \* k\) if narrow else 0\.0\)/, jrS);
            const top = n1(/_top = row2 \+ bh \+ ([\d.]+) \* k/, jrS);
            const bar = n1(/var bar: float = \(bh \+ ([\d.]+) \* k\) if town or saves else 0\.0/, jrS);
            const zy = n1(/float\(i\) \* \(zw \+ 6\.0 \* k\), h - ([\d.]+) \* k - bh\)/, jrS);
            const pc = n1(/_card\.size\.y - ([\d.]+) \* _k - _bh\)/, papS), pb = n1(/var bottom: float = h - ([\d.]+) \* k - _bh/, papS);
            const fy = n1(/b\.position = Vector2\(x, s\.y - ([\d.]+) \* _k - _bh\)/, phoS);
            const fh = n1(/s\.x - tw - 12\.0 \* _k, s\.y - ([\d.]+) \* _k - _bh\)/, phoS);
            const ly = n1(/_close\.position = Vector2\(s\.x - 124\.0 \* k, s\.y - ([\d.]+) \* k - bh\)/, lkS);
            const sums = [50 + 44 + row, 44 + top, 44 + bar, 44 + zy, 44 + pc, 44 + pb, 44 + fy, 44 + fh, 44 + ly];
            ok(sums.join(' ') === '100 54 54 62 58 70 56 66 58',
              '⚠ …each hung from the edge it was hung from, so on a desktop every one is where it was',
              'old numbers 100 54 54 62 58 70 56 66 58, now ' + sums.join(' '));
          }
          {
            const sh = fnGd(znS, '_scale_hud');
            ok(/_tab\.offset_bottom = 12\.0 \* k \+ TownUI\.finger\(self\)/.test(sh)
               && /_dial\.position = Vector2\(w - 110\.0 \* k, 62\.0 \* k\)\s*\n\s*_dial\.position\.y \+= TownUI\.finger\(self\) - 44\.0 \* k/.test(sh),
              '   the corner tab too, and the clock goes down by exactly what the tab grew  (nothing, on a desktop)');
          }
          ok(/var under: bool = not _bar\.is_empty\(\) and _bar\[0\]\.position\.x < s\.x \* 0\.5 \+ 12\.0 \* k/.test(phoS)
             && /\(s\.y - 40\.0 \* k - _bh\) if under else \(s\.y - 20\.0 \* k\)/.test(phoS),
            '⚠ and the camera\'s "Saved" line is written over the buttons where they reach the left edge',
            'on a phone the three buttons span the screen and are drawn on top of it: "Take it" answered with nothing');

          /* ── 2 · a name in the world gets out of the HUD's way ── */
          {
            const sg = fnGd(itS, '_sign'), tk = fnGd(itS, '_sign_tick'), ho = fnGd(znS, 'hud_over');
            ok(/_sign_box = Rect2\(at - Vector2\(0\.0, float\(fs\)\), wide\)/.test(sg) && /add_to_group\("town_sign"\)/.test(sg)
               && /if not _sign_off:\s*\n\s*draw_string\(f, at, text,/.test(sg),
              '⛑ a name over a door or a head is written by ONE function, which knows where it belongs');
            ok(/func _sign\(f: Font, at: Vector2, text: String, fs: int, col: Color, below: Vector2 = Vector2\.INF\) -> void:/.test(itS)
               && /_sign_low = Rect2\(below - Vector2\(0\.0, float\(fs\)\), wide\) if below\.is_finite\(\) else Rect2\(\)/.test(sg)
               && /elif below\.is_finite\(\):\s*\n\s*draw_string\(f, below, text,/.test(sg),
              '⛑ …and a DOOR gives it a second place, under the building, where it goes instead of nowhere',
              'the Academy\'s room cannot scroll on a phone: a name that only hid left its three lessons with no names');
            ok(/z\.hud_over\(get_global_transform_with_canvas\(\) \* _sign_box\)/.test(tk)
               && /if off != _sign_off:\s*\n\s*_sign_off = off\s*\n\s*queue_redraw\(\)/.test(tk),
              '⛑ …and it is not written while the HUD is standing on it  (asked on the SCREEN: the camera follows you)',
              'the top band had eaten a name five times and every fix was an offset, right for one camera position');
            ok(/if not is_instance_valid\(_hud\) or not _hud\.visible:\s*\n\s*return false/.test(ho)
               && /r = r\.grow\(10\.0 \* TownZone\.ui_scale\(self\)\)/.test(ho)
               && /_stat\.visible and r\.intersects\(Rect2\(_stat\.position, _stat\.get_minimum_size\(\)\)\)/.test(ho)
               && /r\.intersects\(_tab\.get_global_rect\(\)\)/.test(ho) && /r\.intersects\(Rect2\(_dial\.position, _dial\.size\)\)/.test(ho),
              '   the HUD is the stat row\'s TEXT, the Journal tab and the clock, and a little air round each',
              '⚠ the Label is 760 wide whatever it says: its whole box would hide every name in the top band');
            const watch = znS.slice(znS.indexOf('class SignWatch extends Node:'));
            ok(/class SignWatch extends Node:/.test(znS) && /add_child\(SignWatch\.new\(\)\)/.test(fnGd(znS, '_build_hud'))
               && /for n in get_tree\(\)\.get_nodes_in_group\("town_sign"\):\s*\n\s*\(n as Interactable\)\._sign_tick\(\)/.test(watch),
              '⚠ one walk a frame over every name in the room  (a tick per class would have lost the dogs: they override _process)');
            /* the six places a name floats, each through _sign() */
            /* ⚠ FOUR OF THEM ARE DOORS WITH GROUND IN FRONT, and say where under themselves the name goes.
               The way out stands on the bottom wall and a head has nowhere else: those two just step aside. */
            const sites = [
              ['door.gd', /_sign\(f, Vector2\(-w \* 0\.5, -half\.y - 62\.0\), sign_text, fs, Color\("f2e9ff"\),\s*\n\s*Vector2\(-w \* 0\.5, half\.y \+ 30\.0 \+ float\(fs\)\)\)/],
              ['town.gd', /_sign\(f, Vector2\(-w \* 0\.5, -half\.y - 16\.0\), text, fs, Color\("f2e9ff"\) if open else Color\("9a94a8"\),\s*\n\s*Vector2\(-w \* 0\.5, 62\.0 \+ float\(fs\)\)\)/],
              ['town.gd', /_sign\(f, Vector2\(-tw \* 0\.5, -size\.y - 38\.0\), t, 15, Color\("f2e9ff"\), Vector2\(-tw \* 0\.5, 34\.0\)\)/],
              ['depths.gd', /_sign\(f, Vector2\(-tw \* 0\.5, -size\.y - 22\.0\), s, 15, PitHead\.AMBER, Vector2\(-tw \* 0\.5, 34\.0\)\)/],
              ['exit_door.gd', /_sign\(f, Vector2\(-tw \* 0\.5, -h - 30\.0\), sign_text, fs, Color\("f2e9ff"\)\)/],
              ['npc.gd', /_sign\(f, Vector2\(-w \* 0\.5, _top\(\) - 10\.0\), who, fs, Color\("f2e9ff"\)\)/]];
            const lost = sites.filter((s) => !s[1].test(code(rd(s[0])))).map((s) => s[0]);
            ok(lost.length === 0,
              '⛑ …every one of them: a door, the grove, the west gate and the cage (each with its place below), the way out, and anybody\'s head',
              lost.length ? 'not through _sign(), or its place below is gone: ' + lost.join(' ') : '6 of 6');
          }

          /* ── 3 · the box's line goes round USE ── */
          {
            const lay = fnGd(uiS, '_layout'), rnd = fnGd(uiS, '_round_use'), use = fnGd(padS, 'use_rect');
            ok(/if not _shown\(\) or _talking\(\):\s*\n\s*return Rect2\(\)/.test(use)
               && /var r := \(R_BTN \+ 2\.0\) \* k\(\)\s*\n\s*var use := Rect2\(_btn_at\(\) - Vector2\(r, r\), Vector2\(r, r\) \* 2\.0\)\s*\n\s*if not _jumps\(\):\s*\n\s*return use\s*\n\s*var j := \(R_JUMP \+ 2\.0\) \* k\(\)\s*\n\s*return use\.merge\(Rect2\(_jump_at\(\) - Vector2\(j, j\), Vector2\(j, j\) \* 2\.0\)\)/.test(use),
              '⛑ the pad says where it is painting USE and JUMP, and "nowhere" while it paints none  (JUMP is not painted in a fight)');
            ok(/if _use\.has_area\(\):/.test(rnd) && /_line\.get_character_bounds\(i\)/.test(rnd)
               && /var rad: float = _use\.size\.x \* 0\.5 \+ GAP_CSS \* _css_unit\(\)/.test(rnd)
               && /if c\.distance_squared_to\(near\) <= rad \* rad:/.test(rnd),
              '⛑⛑ the box asks the LABEL where each letter landed, and measures it against the disc',
              'a Pawn Crossing banner read "when that k[USE]ight jumps": the pad is a layer above the box');
            ok(/var cut := t\.rfind\(" ", hit\) if hit > 0 else -1/.test(rnd) && /if cut <= 0 or cut < t\.rfind\("\\n", hit\):\s*\n\s*break/.test(rnd)
               && /_line\.text = head \+ "\\n" \+ t\.substr\(cut \+ 1\)\.lstrip\(" "\)/.test(rnd) && /for _pass in 8:/.test(rnd),
              '   …and breaks the line BEFORE the first word under it, again for each row beside the button',
              'rows below the button keep the whole width; a word that already starts its row is left alone');
            ok(/var top: float = at\.y \+ r\.position\.y \+ r\.size\.y \* 0\.2/.test(rnd),
              '⚠ the INK, not the row: the top fifth of a row is air, and counting it narrows the row below USE');
            ok(!/^\s*while\b/m.test(uiS), '⚠ and there is no open-ended loop anywhere in the box');
            /* the line as it was said is kept apart from the broken copy */
            const writes = (uiS.match(/_line\.text = /g) || []).length;
            ok(writes === 4 && /func _put\(text: String\) -> void:\s*\n\s*_raw = text\s*\n\s*_line\.text = text/.test(uiS)
               && /_put\(Speech\.no_break\(text\)\)/.test(fnGd(uiS, 'say')) && /_put\(Speech\.no_break\(line\)\)/.test(fnGd(uiS, 'talk'))
               && /_put\(line\)/.test(fnGd(uiS, 'retell')) && /var was := _line\.text\s*\n\s*if was != _raw:\s*\n\s*_line\.text = _raw/.test(rnd),
              '⛑ what was SAID is kept whole: every line comes in through _put(), and each layout breaks a fresh copy',
              writes + ' places write the label (wanted 4: _put, the reset, and the two in _round_use)');
            ok(/_use = _use_now\(\)\s*\n\s*_line\.add_theme_font_size_override\("font_size", int\(18\.0 \* k\)\)\s*\n\s*if _line\.text != _raw:\s*\n\s*_line\.text = _raw\s*\n\s*var pad := PAD \* k/.test(lay),
              '⚠ …at full size and unbroken BEFORE anything is measured  (a say box measured off the idle line\'s small type is too short)');
            ok(/if _mode != TALK and _use_now\(\) != _use:\s*\n\s*_layout\(\)/.test(fnGd(uiS, '_process')),
              '⚠ and the box asks every frame: the pad shows USE on the first touch, long after the box was laid out');
            ok(/line_h \+= grow\s*\n\s*for _pass in 5:\s*\n\s*if look != SAY or not _round_use\(Vector2\(x \+ pad, vp\.y - h - 12\.0 \* k \+ 14\.0 \* k\)\):\s*\n\s*break/.test(lay)
               && /h = minf\(h \+ more, vp\.y - 24\.0 \* k\)\s*\n\s*line_h \+= more/.test(lay),
              '⛑ a line SAID in the box goes round too, and the box grows for the row a break adds  (growth only)');
            const step = n1(/int\(18\.0 \* k \* \(1\.0 - ([\d.]+) \* float\(step\)\)\)/, lay), steps = n1(/for step in (\d+):/, lay);
            ok(/_raw = _prompt if _prompt != "" else _hint/.test(lay) && /_round_use\(_root\.position \+ _line\.position\)/.test(lay)
               && /var fit: float = vp\.y - 8\.0 \* k - \(y \+ _line\.position\.y\)/.test(lay)
               && /_line\.size\.y = 0\.0\s*\n\s*if _line\.size\.y <= fit:\s*\n\s*break/.test(lay)
               && Math.abs(1 - step * (steps - 1) - 0.7) < 1e-9,
              '⛑ the walking-around line ends above the bottom of the screen or its type comes down, to 70% and no further',
              'nothing may push this bar UP: Pawn Crossing\'s hand sits on top of it on a phone  (' + steps + ' steps of ' + step + ')');
          }

          /* ── 4 · the map names places, not buttons ── */
          {
            ok(/^var map_name: String = ""$/m.test(drS) && /if d\.map_name != "":\s*\n\s*return d\.map_name\s*\n\s*var s := d\.sign_text\.strip_edges\(\)/.test(fnGd(mapS, 'short_name')),
              '⛑ a door can tell the map its name, and the map asks that first');
            const re = fnGd(ptlS, '_ready_extra');
            ok(/map_name = GameState\.worlds\.pack_name\(pack\)/.test(re) && /map_name = str\(GAMES\[game\]\["name"\]\)/.test(re)
               && /home\.map_name = "Home"/.test(fnGd(twS, '_furnish_home')),
              '⛑ …a ring by its game and your checker by the game\'s own word for it',
              'all three rings read "Step into the portal", and inside your house the map said "You are inside: Go inside."');
            /* ⚠ AND NOTHING ELSE ON THE MAP IS A VERB: map.gd's own rule, run over every door the town gives a scene. */
            const short = (s) => {
              for (const cut of [',', ' — ', ' - ']) if (s.includes(cut)) s = s.slice(0, s.indexOf(cut));
              for (const pre of ['Enter the ', 'Enter ', 'Into the ', 'Play ']) if (s.startsWith(pre)) s = s.slice(pre.length);
              return s.trim();
            };
            const verbs = [];
            for (const m of twS.matchAll(/^\t(\w+)\.prompt_text = "([^"]+)"/gm)) {
              const v = m[1];
              if (!new RegExp('^\\t' + v + '\\.scene_path = ', 'm').test(twS)) continue;      /* not a door with a room behind it */
              const sign = new RegExp('^\\t' + v + '\\.sign_text = "([^"]+)"', 'm').exec(twS);
              const named = new RegExp('^\\t' + v + '\\.map_name = "([^"]+)"', 'm').exec(twS);
              const name = named ? named[1] : short(sign ? sign[1] : m[2]);
              if (/^(Go|Step|Read|Ride|Look|Walk|Open|Sit|Use)\b/.test(name)) verbs.push(v + ' = "' + name + '"');
            }
            ok(verbs.length === 0, '⚠ …and no door the town gives a room to reads as a verb on the map', verbs.join(' · ') || 'all nouns');
          }
        }

        /* ══ a crossing that goes dark · a fence with no false mouth · a dog that is not a conversation ·
              a knight on one key · a puzzle with no count — 2026-10-12, the evening batch ══ */
        /* his: "Switching windows walking around cuts to like a gray screen: can we eliminate that?" ·
           "Fix the fence at the bottom of the south end near Nate (bottom left)" · "Don't do How have you
           been or I'll let you Get on w/ the dogs. Take those out, don't make it a dialogue." · "I beat
           Maxwell, but ... it says 'You already took one off me' which would imply the opposite." ·
           "Frogger game: put in bold letters 'Hit Space to Exit' ... only offer the two options that go
           left/right 2 squares and up one" · "Maxwell asked for a puzzle completion, but the Puzzle Champ
           doesn't have that option" */
        {
          const fdE = code(rd('fade.gd')), twE = code(rd('town.gd')), npE = code(rd('npc.gd'));
          const chE = code(rd('challenger.gd')), gsE = code(rd('game_state.gd')), crE = code(rd('crossing.gd'));

          /* ── 1 · the crossing: one cover, on the root, with a size ── */
          ok(/_rect\.set_anchors_and_offsets_preset\(Control\.PRESET_FULL_RECT\)/.test(fdE)
             && !/\.set_anchors_preset\(/.test(fdE),
            '⛑⛑ the cover between two windows HAS A SIZE  (anchors AND offsets)',
            'anchors alone left a new ColorRect 0 by 0: the fade was never on screen and the engine\'s gray was');
          ok(/from\.get_tree\(\)\.root\.add_child\(f\)\s*_cover = f/.test(fnGd(fdE, 'cross'))
             && !/current_scene\.add_child/.test(fdE),
            '⛑ …and it hangs off the ROOT, so it is still black while the next window builds',
            'a child of the scene is freed with the scene');
          ok(/if is_instance_valid\(_cover\):\s*_cover\._lift\(\)\s*_cover = null\s*return/.test(fnGd(fdE, 'landing')),
            '   the window that was reached is what lifts it');
          ok(/_then\.call\(\)\s*get_tree\(\)\.create_timer\(float\(BUSY_US\) \/ 1000000\.0\)\.timeout\.connect\(_lift\)/.test(fnGd(fdE, '_done')),
            '⚠ …and a window that never says so cannot leave the screen black: the cover lifts itself');
          ok(/if not _hold:\s*return\s*_hold = false\s*remove_from_group\("town_cover"\)/.test(fnGd(fdE, '_lift')),
            '   lifting gives the feet back, once');

          /* ── 2 · the fence: a seam opens only the edge it stands at ── */
          {
            const bare = fnGd(twE, '_edge_bare');
            ok(/absf\(at\.x - p\.x\) <= s\.x \* 0\.5 \+ 14\.0 and absf\(at\.y - p\.y\) <= SEAM_NEAR/.test(bare)
               && /absf\(at\.y - p\.y\) <= s\.y \* 0\.5 \+ 14\.0 and absf\(at\.x - p\.x\) <= SEAM_NEAR/.test(bare),
              '⛑ a road out opens the fence on ITS edge, not on the one across the window',
              'the road in at the top of the south window cut the same hole in its bottom fence');
            /* the constant, against every seam and both of its window's parallel edges: derived, not trusted */
            const near = +(/const SEAM_NEAR := ([\d.]+)/.exec(twE) || [])[1];
            const topIn = +(/const EDGE_TOP_IN := ([\d.]+)/.exec(twE) || [])[1], sideIn = +(/const EDGE_SIDE_IN := ([\d.]+)/.exec(twE) || [])[1];
            const rects = { square: (/\n\treturn Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(fnGd(twE, 'region_rect')) || []).slice(1).map(Number) };
            for (const m of fnGd(twE, 'region_rect').matchAll(/"(\w+)":\s*return Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/g)) rects[m[1]] = m.slice(2).map(Number);
            const seamsSrc = twE.slice(twE.indexOf('const SEAMS := {'), twE.indexOf('\n}', twE.indexOf('const SEAMS := {')));
            let own = 0, across = Infinity, seams = 0, region = '';
            for (const line of seamsSrc.split('\n')) {
              const r = /^\t"(\w+)": \[/.exec(line);
              if (r) region = r[1];
              const s = /"at": Vector2\((-?[\d.]+), (-?[\d.]+)\), "size": Vector2\(([\d.]+), ([\d.]+)\)/.exec(line);
              if (!s || !rects[region]) continue;
              seams++;
              const [x, y, w, h] = rects[region], px = +s[1], py = +s[2], wide = +s[3] > +s[4];
              const d = wide ? [Math.abs(py - (y + topIn)), Math.abs(py - (y + h))] : [Math.abs(px - (x + sideIn)), Math.abs(px - (x + w - sideIn))];
              own = Math.max(own, Math.min(...d));
              across = Math.min(across, Math.max(...d));
            }
            ok(seams >= 10 && Object.keys(rects).length === 7 && own < near && near < across,
              '⚠ …and that distance sits between every seam\'s own fence and the one opposite it',
              seams + ' seams: furthest from its own edge ' + own + ', nearest opposite edge ' + across + ', SEAM_NEAR ' + near);
          }

          /* ── 3 · a dog is not a conversation ── */
          {
            const menu = fnGd(npE, 'menu'), act = fnGd(npE, 'interact');
            const self = menu.indexOf('"How have you been?"'), bye = menu.indexOf('"I\'ll let you get on."');
            const out = menu.search(/if animal:\s*return rows/);
            ok(out > 0 && self > out && bye > out,
              '⛑ an animal is never asked how it has been, nor told you will let it get on',
              'both rows are added after the menu has already handed an animal its rows');
            ok(/if animal:\s*if not rows\.any\(func \(r: Dictionary\) -> bool: return bool\(r\.get\("on", true\)\) or bool\(r\.get\("tell", false\)\)\):\s*say\(_greeted, 4\.2\)/.test(act),
              '⛑ …with nothing to DO with it, a dog does its line and no box opens');
            ok(/play\["tell"\] = key != "" and \(not animal or GameState\.story\.dogs_play or GameState\.trial\)/.test(fnGd(chE, 'menu')),
              '⚠ …but a gray row with news in it still opens one: a dog you KNOW plays can say why not today',
              'before the secret it cannot: "he is a dog" is the secret being kept');
            ok(/rows\.append\(\{ "id": "bye", "text": "Walk on\.", "said": "" \}\)\s*open_talk\(who, _greeted, rows\)/.test(act),
              '   …and with something to do, the way out is a thing you do: nothing is said over your head');
          }

          /* ── 4 · whose mouth the line is in ── */
          {
            const all = GD_LIST.filter((f) => f.endsWith('.gd')).filter((f) => /took one off me/.test(code(rd(f))));
            ok(/play\["text"\] = "Another game\? — you already took one off %s\." % who/.test(chE)
               && /return "You already took one off %s\." % who/.test(fnGd(gsE, 'sit_down')) && all.length === 0,
              '⛑ "you already took one off MAXWELL": the row is in your mouth, and "off me" said he had beaten you',
              all.length ? 'still says "off me": ' + all.join(' ') : 'both sentences name them');
          }

          /* ── 5 · the crossing's knight ── */
          {
            const ways = /const KNIGHT_WAYS: Array\[Vector2i\] = \[Vector2i\(-2, -1\), Vector2i\(2, -1\)\]/.test(crE);
            ok(ways && /for d in \(KNIGHT_WAYS if _piece == "n" else PortalBoard\.ORTH \+ PortalBoard\.DIAG\):/.test(fnGd(crE, 'legal')),
              '⛑ your knight is offered two jumps: two across and one up, left or right');
            ok(/if d\.x != 0:\s*go\(_at \+ \(KNIGHT_WAYS\[0\] if d\.x < 0 else KNIGHT_WAYS\[1\]\)\)/.test(fnGd(crE, '_unhandled_key_input'))
               && !/_leg\b|leg_ends/.test(crE),
              '⛑ …on ONE key, left or right  (the two-key leg and its 1.4 s are gone)');
            ok(/for d in \(PortalBoard\.JUMPS if f\.code == "n" else/.test(fnGd(crE, 'moves_of')),
              '   theirs keep all eight');
            /* seven jumps, every order of left and right, from each file a crossing can start on */
            const cols = (/var cols := \[([\d, ]+)\]/.exec(fnGd(crE, '_start_for')) || ['', ''])[1].split(',').map(Number);
            const back = +(/const BACK_ROW := (\d+)/.exec(crE) || [])[1];
            let bad = '';
            for (const c of cols) {
              const ends = new Set();
              for (let bits = 0; bits < (1 << back); bits++) {
                let x = c, on = true;
                for (let j = 0; j < back && on; j++) { x += (bits >> j) & 1 ? 2 : -2; on = x >= 0 && x <= 7; }
                if (on) ends.add(x);
              }
              const got = [...ends].sort((a, b) => a - b).join(','), want = [c - 2, c + 2].join(',');
              if (got !== want) bad += ' file ' + c + ' lands on ' + got;
            }
            ok(cols.length === 4 && back === 7 && bad === ''
               && /if code == "n":\s*for c in cols:\s*for x in \[int\(c\) - 2, int\(c\) \+ 2\]:\s*if not bool\(_seats\[x\]\):\s*return int\(c\)/.test(fnGd(crE, '_start_for')),
              '⛑ …and it starts where one of the two seats it can reach is open  (walked: every order of seven jumps)',
              bad || 'from files ' + cols.join(' ') + ' it can only ever land two files away');
            ok(/if _piece == "n" and _hop < 0\.0 and legal\(\)\.is_empty\(\):\s*_to_start\(\)/.test(fnGd(crE, '_process')),
              '⚠ a knight with no jump left walks back to the start; it does not wait there for the flag');
            /* ⚑ 2026-10-13: the words moved into _exit_words(), which also knows a controller ("Press A to Exit"). */
            ok(/_exit_tip\.text = _exit_words\(\)/.test(crE)
               && /return "Tap USE to Exit" if TouchPad\.probably_touch\(\) else "Hit Space to Exit"/.test(fnGd(crE, '_exit_words'))
               && /bold\.variation_embolden = 1\.0\s*_exit_tip\.add_theme_font_override\("font", bold\)/.test(crE)
               && /_hud\.add_child\(_exit_tip\)/.test(crE),
              '⛑ "Hit Space to Exit" is on the glass in bold  (the pad\'s word on a phone)');
          }

          /* ── 6 · a puzzle for its own sake ── */
          {
            const champ = twE.slice(twE.indexOf('class PuzzleChamp extends TownNPC:'));
            ok(/if not GameState\.challenge\.puzzle_running\(\) and not GameState\.challenge\.puzzle_ready\(\):\s*rows\.append\(\{ "id": "one", "text": "Set me one\. No count\." \}\)/.test(champ)
               && /"one":\s*end_talk\(\)\s*GameState\.challenge\.puzzle_practice\(\)/.test(champ),
              '⛑ with the oars won or today\'s run missed, the Puzzle Champ still sets ONE',
              'a favor or a bounty that asks for a puzzle could not be done from inside the game');
            const prac = fnGd(gsE, 'puzzle_practice');
            ok(/sit_puzzle\(\)/.test(prac) && !/oars|puz\b|puz\[|open_url/.test(prac),
              '   …at his table like the run, with no run started and none touched');
            const said = [[0, (words('anyone').favor_puzzle || [''])[0]], /"id": "puzzle",[^\n]*"text": "([^"]+)"/.exec(gsE), /"puzzle":\s*return "([^"]+)"/.exec(fnGd(gsE, 'favor_line'))].map((m) => (m ? m[1] : ''));
            ok(said.every((s) => /Puzzle Champ's puzzles/.test(s) && !/site/.test(s)),
              '   and the three lines that send you there name HIM, not "the site"', said.join(' | '));
          }
        }

        /* ══ a rating at the top of the glass · a booth that runs · Murphy where it stood · fixes that
              mean something — 2026-10-12, the evening batch, second half ══ */
        /* his: "Let's put the player's rating top and center screen ... It's not the user's true rating, a
           beginner chess player can get their character up to 3200 in the game ... The rating unlocks
           higher rated players" · "pays out the first two times, then offers to quintuple your money and
           takes it all and never comes back. Put the underwriter in his place. Maybe he's a character you
           may not unlock and the game still plays the same." · "Let's make the Maxwell fixes more
           meaningful; the fixed lamp unveils something, ... makes the owner like you more, etc." */
        {
          const gsR = code(rd('game_state.gd')), znR = code(rd('zone.gd')), twR = code(rd('town.gd'));
          const mnR = code(rd('money.gd')), chR = code(rd('challenger.gd')), dgR = code(rd('dog.gd'));
          const pkR = code(rd('park.gd')), hmR = code(rd('home.gd')), jrR = code(rd('journal.gd'));
          const num1 = (name) => +(new RegExp('const ' + name + ' := (-?\\d+)').exec(gsR) || [])[1];

          /* ── 1 · the rating: it only climbs ── */
          const START = num1('RATING_START'), CAP = num1('RATING_CAP'), SQ = num1('RATING_SQUARE');
          const PER = num1('RATING_WIN_PER'), MIN = num1('RATING_WIN_MIN'), REACH = num1('RATING_REACH');
          ok(START === 400 && CAP === 3200 && /var rating: int = RATING_START/.test(gsR),
            '⭐ your rating starts at 400 and tops out at 3200  (his numbers)', START + ' to ' + CAP);
          {
            const rate = fnGd(gsR, 'rate');
            const sets = (gsR.match(/(^|[^\w.])(?:(?:GameState\.)?ladder\.)?rating = /g) || []).length;
            const drops = /(^|[^\w.])(?:(?:GameState\.)?ladder\.)?rating -= /.test(gsR);
            ok(/var up := mini\(RATING_CAP, rating \+ maxi\(0, by\)\) - rating\s*if up <= 0:\s*return\s*rating \+= up\s*rating_changed\.emit\(rating, up\)/.test(rate)
               && sets === 1 && !drops,
              '⛑ it ONLY EVER CLIMBS: one function raises it, nothing lowers it, and a loss is not mentioned',
              sets + ' plain assignment (the load), ' + (drops ? 'and something subtracts' : 'nothing subtracts'));
            ok(/ladder\.rating = clampi\(maxi\(int\(d\.get\("rating", 0\)\), ladder\.RATING_START \+ ladder\.RATING_SQUARE \* board\.army\.size\(\)\), ladder\.RATING_START, ladder\.RATING_CAP\)/.test(fnGd(gsR, 'load_state'))
               && fnGd(gsR, 'load_state').indexOf('army.sort()') < fnGd(gsR, 'load_state').indexOf('rating = clampi('),
              '⛑ a save from before the rating starts where its board put it, never at 400 with squares won',
              'the seats those squares came from would have locked behind a number nobody had been shown');
          }
          ok(/GameState\.money\.deed_won\(key\)\s*GameState\.ladder\.rate\(maxi\(GameState\.ladder\.RATING_WIN_MIN, GameState\.ladder\.seat_elo\(key\) \/ GameState\.ladder\.RATING_WIN_PER\)\)/.test(fnGd(gsR, 'resolve_challenge'))
             && /GameState\.board\.army_changed\.emit\(GameState\.board\.army\.size\(\)\)\s*GameState\.ladder\.rate\(GameState\.ladder\.RATING_SQUARE\)\s*return slot/.test(fnGd(gsR, '_fill_their_slot'))
             && /GameState\.ladder\.rate\(GameState\.ladder\.RATING_SQUARE \* won\.size\(\)\)/.test(fnGd(gsR, '_won_squares'))
             && /\n\t_won_squares\(won\)/.test(fnGd(gsR, 'check_site_unlocks')) && /\n\t_won_squares\(won\)/.test(fnGd(gsR, 'check_town_unlocks')),
            '⭐ a win raises it by their rating over ' + PER + ', and a square on your board by ' + SQ + ', wherever the square came from');
          {
            const need = fnGd(gsR, 'rating_needed'), sit = fnGd(gsR, 'sit_down');
            /* ⚑ HIS RULE, 2026-10-26: "you can't play an opponent that is rated 200 or more rating points higher than yours" */
            ok(REACH === 200 && /if key == "" or key == GameState\.challenge\.CEO_KEY or GameState\.board\.has_slot\(GameState\.board\.slot_for_key\(key\)\):\s*return 0\s*return maxi\(0, seat_elo\(key\) - RATING_REACH \+ 1\)/.test(need),
              '⛑ nobody rated 200 or more above you may be played  (his), EXCEPT one whose square you hold, and the CEO',
              'his chair is opened by the full board: a second lock on the finale is a grind in front of the ending');
            ok(sit.indexOf('rating_short(key)') > sit.indexOf('beaten_today(key)') && sit.indexOf('rating_short(key)') < sit.indexOf('spend(cost)'),
              '⛑ …refused in the ONE place that sits you down, before any energy is taken');
            ok(/func locked_say\(\) -> String:\s*return GameState\.ladder\.rating_short\(key\)/.test(chR)
               && /return "he is a dog"\s*return super\(\)/.test(fnGd(dgR, 'locked_say'))
               && /var short := GameState\.ladder\.rating_short\(key\)\s*if short != "":\s*return s \+ "  —  " \+ short/.test(pkR)
               && /elif GameState\.ladder\.rating_short\(key\) != "":/.test(hmR),
              '   and all four places that offer a seat say so in the same words: the person, the dog, the table, the board at home');
            /* the ladder, walked: each seat beaten once in rating order, nothing else done */
            const seatsSrc = pkR.slice(pkR.indexOf('const SEATS := ['), pkR.indexOf('\n]', pkR.indexOf('const OFF := [')));
            const seats = [...seatsSrc.matchAll(/\{ "key": "(\w+)",\s+"who": "(\w+)",\s+"elo": (\d+)/g)]
              .map((m) => ({ who: m[2], elo: +m[3] })).filter((s) => s.elo > 0 && s.who !== 'CEO').sort((a, b) => a.elo - b.elo);
            let r = START, open = 0, wall = '';
            for (const s of seats) {
              if (r < Math.max(0, s.elo - REACH + 1)) { wall = s.who + ' wants ' + (s.elo - REACH + 1) + ', the ladder alone gives ' + r; break; }
              open++;
              r += Math.max(MIN, Math.floor(s.elo / PER)) + SQ;
            }
            ok(seats.length >= 7 && open === seats.length,
              '⚠ …and from 400 every seat opens one after another, each beaten once  (the square is 200 so his rule leaves no wall)',
              open + ' of ' + seats.length + ' open in turn' + (wall ? '; then ' + wall : '; no wall'));
          }
          {
            const build = fnGd(znR, '_build_hud'), place = fnGd(znR, '_place_rating'), paint = fnGd(znR, '_paint_hud');
            ok(/_rate_cap\.text = "RATING"/.test(build) && /bold\.variation_embolden = 0\.8\s*_rate\.add_theme_font_override\("font", bold\)\s*_hud\.add_child\(_rate\)/.test(build)
               && /_rate\.text = str\(GameState\.ladder\.rating\)/.test(place)
               && /var x: float = \(get_viewport\(\)\.get_visible_rect\(\)\.size\.x - \(cap\.x \+ gap \+ num\.x\)\) \* 0\.5/.test(place),
              '⭐ the rating is on the glass, in bold, with its middle on the middle of the screen');
            ok(/_rate\.visible = _stat\.visible\s*_rate_cap\.visible = _stat\.visible/.test(place)
               && /_after_ready\(\)\s*_place_rating\(\)/.test(znR),
              '   it goes with the stat row: a room that hides one (the crossing, the nightmare) has its own score there');
            ok(/_place_rating\(\)\s*if not _rate_under and is_instance_valid\(_rate_cap\) and _rate_cap\.visible:\s*room = minf\(room, _rate_cap\.position\.x - _stat\.position\.x - 18\.0 \* k\)/.test(paint)
               && /fits = _widest\(f, _stat\.text, fs\) <= room\s*_stat\.add_theme_font_size_override\("font_size", fs\)\s*if fits:\s*break/.test(paint)
               && /var y: float = \(48\.0 if _rate_under else 8\.0\) \* k/.test(place)
               && /_rate\.visible and r\.intersects\(Rect2\(_rate_cap\.position,/.test(fnGd(znR, 'hud_over')),
              '⚠ the stat row gives way to it (shrinks, then the rating takes a line of its own), and a name in the world steps aside for it like the rest of the top');
            ok((znR.match(/_rating_note\(\)/g) || []).length === 5 && /_rated_by \+= by\s*_paint_hud\(\)\s*call_deferred\("_flush_rating"\)/.test(fnGd(znR, '_report_rating')),
              '   the win that raised it says by how much in its own line, once',
              (znR.match(/_rating_note\(\)/g) || []).length - 1 + ' sentences carry it (three wins and a square that arrives from a game)');
            ok(/"a": "Your rating"/.test(jrR), '   and the Journal has it under THE BOARD');
          }
          ok(/"rating": ladder\.rating, "booth_nights": money\.booth_nights[,\s]/.test(fnGd(gsR, 'save_state'))
             && /"rating": ladder\.rating, "booth_nights": money\.booth_nights, "dogs": dogs\.to_save\(\),\s*"board": board\.banner\(\), "run": run_began \}\)/.test(gsR)
             && /if int\(d\.get\("rating", 0\)\) > ladder\.rating:/.test(fnGd(gsR, 'merge_in'))
             && /if int\(d\.get\("booth_nights", 0\)\) > money\.booth_nights:/.test(fnGd(gsR, 'merge_in'))
             && /local\.rating = Math\.max\(\+local\.rating \|\| 0, \+remote\.rating \|\| 0\)/.test(fn(PROF, 'townMerge'))
             && /local\.booth_nights = Math\.max\(\+local\.booth_nights \|\| 0, \+remote\.booth_nights \|\| 0\)/.test(fn(PROF, 'townMerge')),
            '⭐⭐ both new numbers are saved, loaded, pushed and merged as a MAX on both sides  [[everything-earned-syncs]]');

          /* ── 2 · the booth runs, and Murphy stands where it stood ── */
          {
            const booth = mnR.slice(mnR.indexOf('class Booth extends Interactable:'), mnR.indexOf('class Underwriter extends TownNPC:'));
            ok(/GameState\.money\.booth_changed\.connect\(func \(\) -> void:\s*if not GameState\.money\.booth_open\(\):\s*queue_free\(\)\)/.test(booth)
               && /\(LAST_PAGE % GameState\.money\.BOOTH_PROMISE\) if GameState\.money\.booth_last_night\(\) else PAGE/.test(booth)
               && /const LAST_PAGE := "[^"]*%d times over\."/.test(booth),
              '⛑ the third night the book promises five times over, and the booth is gone the morning it runs');
            const swap = fnGd(twR, '_booth_or_murphy');
            ok(/if GameState\.money\.booth_open\(\):\s*if not is_instance_valid\(_booth\):/.test(swap)
               && /booth\.position = BOOTH_AT/.test(swap)
               && /elif not is_instance_valid\(_murphy\):\s*_murphy = TownMoney\.Underwriter\.murphy\(BOOTH_AT\)\s*add_child\(_murphy\)/.test(swap)
               && /_booth_or_murphy\(\)\s*GameState\.money\.booth_changed\.connect\(_booth_or_murphy\)/.test(fnGd(twR, '_furnish_square_extras'))
               && (twR.match(/TownMoney\.Booth\.new\(\)/g) || []).length === 1 && (twR.match(/Underwriter\.murphy\(/g) || []).length === 1,
              '⛑ …and Murphy stands WHERE IT STOOD from that morning on: one or the other, never both, never twice',
              'a character you may never unlock: his square is won in a game, so nothing waits on him');
            ok(/GameState\.money\.booth_gone\.connect\(_report_booth_gone\)/.test(znR)
               && /_paid_lines\.append\("The booth is gone, and the %d ore you left in it" % taken\)/.test(fnGd(znR, '_report_booth_gone')),
              '   whichever room you wake in says what happened');
            ok(/else \("nothing" if GameState\.money\.booth_open\(\) else "it is gone"\)/.test(jrR), '   and the Journal stops offering it');
          }

          /* ── 3 · a fix means something ── */
          {
            const block2 = gsR.slice(gsR.indexOf('const REPAIRS := ['), gsR.indexOf('\n]', gsR.indexOf('const REPAIRS := [')));
            const rows = [...block2.matchAll(/\{ "id": "([a-z]+)",[^\n]*"likes": \[([^\]]*)\] \}/g)].map((m) => ({ id: m[1], likes: (m[2].match(/"([^"]+)"/g) || []).map((s) => s.slice(1, -1)) }));
            /* everybody named must be somebody who stands in the game: a heart for a typo is a heart for nobody */
            const everyGd = GD_LIST.filter((f) => f.endsWith('.gd')).map((f) => code(rd(f))).join('\n');
            const real = (n) => new RegExp('_add_challenger\\("' + n + '"|\\.who = "' + n + '"|"who": "' + n + '"').test(everyGd);
            const ghosts = [...new Set(rows.flatMap((r) => r.likes))].filter((n) => !real(n));
            ok(rows.length === 9 && rows.filter((r) => r.likes.length > 0).length >= 8 && ghosts.length === 0,
              '⭐ every repair names who likes you more for it, and each of them is somebody who stands in the game',
              ghosts.length ? 'NOBODY BY THAT NAME: ' + ghosts.join(', ') : rows.map((r) => r.id + ':' + (r.likes.join('+') || '-')).join(' '));
            ok(/repairs\[id\] = 1\s*for who in row\.get\("likes", \[\]\):\s*GameState\.people\.bump\(str\(who\), 1\)/.test(fnGd(gsR, 'repair'))
               && /var did := GameState\.town\.fix_note\(str\(r\["id"\]\)\)/.test(twR)
               && /\+ \("  \(%s\)" % did if did != "" else ""\)/.test(twR),
              '⛑ …a heart each the day it is mended, and Maxwell\'s line says who');
            const tin = twR.slice(twR.indexOf('class LampFind extends Interactable:'), twR.indexOf('class SignRead extends Interactable:'));
            const deadLamp = /for x in \[(-?[\d.]+), -?[\d.]+\]:\s*var lamp := TownLamp\.new\(\)\s*lamp\.position = Vector2\(x, -?[\d.]+\)\s*lamp\.fix_id = "lamp" if x < -1000\.0 else ""/.exec(twR);
            const tinAt = /var tin := LampFind\.new\(\)\s*tin\.position = Vector2\((-?[\d.]+), /.exec(twR);
            ok(/return GameState\.town\.fixed\("lamp"\) and TownClock\.is_dark\(\) and not GameState\.story\.found\("lamp"\)/.test(tin)
               && /visible = shown\(\)\s*monitoring = visible/.test(tin)
               && /GameState\.story\.find\("lamp"\)\s*GameState\.money\.add_ore\(GameState\.town\.LAMP_FIND\)/.test(tin)
               && deadLamp && tinAt && +deadLamp[1] === +tinAt[1] && +deadLamp[1] < -1000,
              '⭐ the mended west lamp UNVEILS something: a tin of ore at its own foot, in its light, after dark, once',
              deadLamp && tinAt ? 'lamp at x ' + deadLamp[1] + ', tin at x ' + tinAt[1] : 'not placed');
            ok(/return told\.has\("find:" \+ id\)/.test(fnGd(gsR, 'found')) && /told\["find:" \+ id\] = 1\s*GameState\.save_state\(\)/.test(fnGd(gsR, 'find'))
               && /"told": story\.told/.test(gsR) && /local\.told = union\(local\.told, remote\.told\)/.test(fn(PROF, 'townMerge')),
              '   …found once on every device: it is kept where the story\'s beats are, which already sync as a union');
            const post = twR.slice(twR.indexOf('class SignRead extends Interactable:'), twR.indexOf('const BOOTH_AT :='));
            const old = twR.slice(twR.indexOf('class Signpost extends Interactable:'), twR.indexOf('func _light_the_hall'));
            /* ⚠ THE STATEMENT, NOT THE WORDS: an earlier version of this passed on a listener's body while
               the post answered from the first morning. */
            ok(/prompt_text = "Read the chalk on the signpost"\s*monitoring = GameState\.town\.fixed\("sign"\)\s*func interact/.test(post)
               && /who != null and not who\.animal and who\.away\(\)/.test(post)
               && !/North|East|South|West/.test(post) && /North up the haul road/.test(old)
               && /if spot\[1\] == "sign":\s*var post := SignRead\.new\(\)/.test(twR),
              '⭐ the mended signpost says who is NOT OUT today  (the roads are the square\'s post\'s job, and stay it)');
          }
        }

        /* ══ a controller in the hand — 2026-10-13 ══ */
        /* his: "Can you make it so I can play using my nintendo switch controller?" */
        {
          const pdC = code(rd('pad.gd')), plC = code(rd('player.gd')), jrC = code(rd('journal.gd')), uiC = code(rd('town_ui.gd'));
          const znC = code(rd('zone.gd')), crC = code(rd('crossing.gd')), prj = rd('project.godot');
          ok(/\[autoload\][\s\S]*?\nPad="\*res:\/\/core\/pad\.gd"/.test(prj), '⭐ the pad\'s script is loaded with the game  (an autoload, so every room can ask it)');
          /* ── which make of pad: the list is the game's, the names are real browsers' ── */
          const marks = JSON.parse(((/const MARKS := (\[[^\]]*\])/.exec(pdC) || [0, '[]'])[1]));
          const isNin = (id) => marks.some((m) => id.toLowerCase().includes(m));
          const NIN = ['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)',
            'Joy-Con (L) (Vendor: 057e Product: 2006)', '057e-2009-Pro Controller', 'Nintendo Switch Pro Controller'];
          const NOT = ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
            'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'Standard Gamepad Mapping', ''];
          ok(marks.length > 0 && NIN.every(isNin) && !NOT.some(isNin)
             && /for mark in MARKS:\s*if n\.contains\(mark\):\s*return true\s*return false/.test(fnGd(pdC, 'is_nintendo')),
            '⛑ a Switch pad is known by its own name, as Chrome and Firefox word it, and an Xbox or a PlayStation one is not', marks.join(' · '));
          ok(/if OS\.has_feature\("web"\):\s*var id = JavaScriptBridge\.eval\(\s*"\(function\(\)\{try\{var p=navigator\.getGamepads\(\)\[%d\];return p\?String\(p\.id\):''\}catch\(e\)\{return ''\}\}\)\(\)" % device, true\)/.test(fnGd(pdC, '_name_of'))
             && /nintendo = is_nintendo\(_name_of\(_device\)\)/.test(fnGd(pdC, '_input')),
            '⛑ in a browser the make is read off the BROWSER\'s id  (the engine calls every standard pad "Standard Gamepad Mapping")');
          ok(/var swap := nintendo and by_print\s*_joy\("ui_accept", JOY_BUTTON_B if swap else JOY_BUTTON_A\)\s*_joy\("ui_cancel", JOY_BUTTON_A if swap else JOY_BUTTON_B\)/.test(fnGd(pdC, '_bind'))
             && /var by_print := OS\.has_feature\("web"\)/.test(pdC),
            '⛑ on his pad A is the RIGHT button and B the bottom one: accept and cancel are swapped, in a browser only');
          ok(/Input\.joy_connection_changed\.connect\(_plugged\)/.test(fnGd(pdC, '_ready')) && /_device = -1/.test(fnGd(pdC, '_plugged')),
            '   …and a pad that comes or goes is asked its name again');
          /* ── walking ── */
          ok(/Input\.get_vector\("ui_left", "ui_right", "ui_up", "ui_down", Pad\.WALK_DEADZONE\)/.test(plC)
             && /elif dir\.length\(\) < 0\.999:\s*push = lerpf\(CRAWL, 1\.0, dir\.length\(\)\)/.test(plC)
             && +(/const WALK_DEADZONE := ([\d.]+)/.exec(pdC) || [])[1] <= 0.3,
            '⭐ a stick has a middle: a part push is a slow walk, not nothing and then his full speed');
          /* ── the Journal, a conversation ── */
          const jIn = fnGd(jrC, '_unhandled_input'), jI = fnGd(jrC, '_input'), jTake = fnGd(jrC, '_take');
          ok(/if Pad\.hit\(event, Pad\.TOP\) and not _talking\(\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*toggle\(\)/.test(jIn)
             && /if TownJournal\.map_key\(event\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*_map_key\(\)/.test(jI)
             && /if Pad\.hit\(event, Pad\.TOP\) or event\.is_action_pressed\("ui_cancel"\):\s*close\(\)/.test(jTake)
             && /elif step != 0:\s*_pick\(wrapi\(_tab \+ step, 0, TABS\.size\(\)\)\)/.test(jTake),
            '⭐ the Journal on a pad: the top button opens it, Minus the map, the shoulders walk the tabs, B shuts it');
          /* ══ THE MAP AT ALL TIMES — 2026-10-29 ══ */
          /* his: "Make sure you can always hit the 'select' button, or whatever we are using, to see the map at all times (it includes time-played-this-session, and it includes Current Rating." */
          {
            ok(/static func map_key\(event: InputEvent\) -> bool:\s*var k := event as InputEventKey\s*return \(k != null and k\.pressed and not k\.echo and k\.keycode == KEY_M\) or Pad\.hit\(event, Pad\.MINUS\)/.test(jrC)
               && /if TownJournal\.map_key\(event\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*_map_key\(\)\s*elif _open:\s*get_viewport\(\)\.set_input_as_handled\(\)\s*_take\(event\)/.test(jI)
               && !/_talking\(\)/.test(jI) && !/KEY_M|Pad\.MINUS/.test(fnGd(jrC, '_unhandled_key_input') + jIn),
              '⭐ M or Select opens the map in _input, ahead of every cover that takes presses, and with somebody talking too  (his: "at all times")');
            ok(/if get_tree\(\)\.paused:\s*return/.test(jI) && /if f is LineEdit or f is TextEdit:\s*return/.test(jI)
               && /if not \(event is InputEventKey or event is InputEventJoypadButton or event is InputEventJoypadMotion\):\s*return/.test(jI),
              '…and while it is up it takes every key, button and stick itself, so nothing under it moves  (not under the standalone\'s paused menu, not out of a text box)');
            const layerOf = (f) => +((/\n\tlayer = (\d+)/.exec(code(rd(f))) || [])[1] || 0);
            const covers = ['chess_table.gd', 'character_select.gd', 'lift.gd', 'paper.gd', 'credits_roll.gd', 'board_view.gd', 'photo.gd', 'moon_view.gd', 'access_panel.gd'];
            const coverTop = Math.max(...covers.map(layerOf)), jLayer = layerOf('journal.gd');
            ok(covers.every((f) => layerOf(f) > 0) && jLayer > coverTop && jLayer < +((/const LAYER := (\d+)/.exec(code(rd('front_door.gd'))) || [])[1] || 0),
              '…drawn over every cover in the game, and under only the standalone\'s front door', 'the journal ' + jLayer + ', the covers up to ' + coverTop);
            const lfIn = fnGd(code(rd('lift.gd')), '_input'), lfPr = fnGd(code(rd('lift.gd')), '_process');
            ok(/if TownJournal\.map_key\(event\) or TownJournal\.is_open\(get_tree\(\)\):\s*return/.test(lfIn)
               && lfIn.indexOf('TownJournal.map_key') < lfIn.indexOf('set_input_as_handled')
               && /^func _process\(delta: float\) -> void:\s*if TownJournal\.is_open\(get_tree\(\)\):\s*return\s*_t \+= delta/.test(lfPr),
              '…the bench press lets Select through ahead of its own presses, and its set waits under the map  (the bar stops where it was)');
            ok(/if _mode != TALK or _hold <= 0\.0 or TownJournal\.is_open\(get_tree\(\)\):\s*return/.test(fnGd(uiC, '_input'))
               && /elif _mode == TALK and not TownJournal\.is_open\(get_tree\(\)\):\s*var by := Pad\.menu_step\(delta\)/.test(fnGd(uiC, '_process')),
              '…a conversation lets the map\'s clicks through and its rows stand still under it  (a stick on the map is not a row picked)');
            const tbC = code(rd('chess_table.gd')), tbP = fnGd(tbC, '_process'), tbTake = fnGd(tbC, '_take'), tbHand = fnGd(tbC, '_hand');
            ok(/if TownJournal\.is_open\(get_tree\(\)\):\s*return/.test(tbP)
               && tbP.indexOf('TownJournal.is_open') < tbP.indexOf('left[turn] = maxf(')
               && /or Pad\.hit\(event, Pad\.LEFT\)\):\s*_resign\(\)/.test(tbTake) && !/Pad\.MINUS/.test(tbTake),
              '⭐ at the table the map stops the clock, and Select is the map\'s: Resign is the left button now  ("sometimes they just want to relax")');
            ok((tbHand.match(/Pad\.word\(Pad\.MINUS\)/g) || []).length === 3
               && (tbHand.match(/M map"/g) || []).length === 3 && /Pad\.word\(Pad\.LEFT\)/.test(tbHand) && !/"[^"]*\bY (hint|take back)/.test(tbHand),
              '…and its key line names the map\'s button and the pad\'s own letters  (a typed "Y" was the wrong button on his pad)');
            ok(/_btns\["map"\] = _button\("Map", _show_map\)/.test(tbC)
               && /func _finger\(\) -> bool:\s*return TouchPad\.probably_touch\(\) and not Pad\.using/.test(tbC)
               && /var j := get_tree\(\)\.get_first_node_in_group\("town_journal"\) as TownJournal\s*if j != null:\s*j\.show_map\(\)/.test(fnGd(tbC, '_show_map'))
               && /mb\.visible = _map_on\(\)/.test(fnGd(tbC, '_layout')) && /return _finger\(\) and not GameState\.trial/.test(fnGd(tbC, '_map_on'))
               && /_place\(tc, Vector2\(16\.0 \* k, 16\.0 \* k\), s\.x - 32\.0 \* k - _map_room\(\)\)/.test(tbC)
               && /if not \(_open and _tab == MAP_TAB\):\s*_map_key\(\)/.test(fnGd(jrC, 'show_map')),
              '…and a finger, with no M and no Select, has the table\'s own Map button  (the town\'s Journal tab is under the table)');
            const gsS = code(rd('game_state.gd'));
            ok(/^func _ready\(\) -> void:\s*session_secs = _session_kept\(\)/m.test(gsS)
               && /if DisplayServer\.window_get_mode\(\) == DisplayServer\.WINDOW_MODE_MINIMIZED:\s*return\s*session_secs \+= minf\(delta, 0\.25\)/.test(fnGd(gsS, '_process'))
               && /sessionStorage\.setItem\('ct\.session\.v1'/.test(fnGd(gsS, '_process')) && /sessionStorage\.getItem\('ct\.session\.v1'\)/.test(fnGd(gsS, '_session_kept'))
               && /return "%d:%02d:%02d" % \[s \/ 3600, \(s \/ 60\) % 60, s % 60\]\s*return "%d:%02d" % \[s \/ 60, s % 60\]/.test(fnGd(gsS, 'clock_text')),
              '⭐ the sitting\'s clock counts the game RUNNING: a frame a quarter second at most, nothing minimized, and on the web a reload is the same sitting');
            ok(/func map_line\(\) -> String:\s*return "Rating %d   ·   Played this session %s" % \[GameState\.ladder\.rating, GameState\.clock_text\(GameState\.session_secs\)\]/.test(jrC)
               && fnGd(jrC, '_paint_map').indexOf('map_line()') < fnGd(jrC, '_paint_map').indexOf('if not TownMap.ready()')
               && /if _open and _tab == MAP_TAB and int\(GameState\.session_secs\) != _shown_secs:\s*_body\.queue_redraw\(\)/.test(fnGd(jrC, '_process')),
              '…and the map says it on top, with your rating, ticking once a second while it is up  (and before the map has drawn itself)');
            const sTxt = fs.readFileSync(path.join(GD, 'tests', 'suite.sh'), 'utf8'), cTxt = fs.readFileSync(path.join(GD, 'tests', 'cases.sh'), 'utf8');
            ok(/mapanywhere maplift mapcards mapphone/.test(sTxt)
               && cTxt.includes('use:Vince;talking:1;key:m;jrn:4;talking:1;mapline:Rating ') && cTxt.includes('joy:back;jrn:4;tclock:mark;wait:60;tclock:same')
               && cTxt.includes('joy:x;wait:5;tableis:phase:1;joy:x;tableis:phase:3') && cTxt.includes('key:m;jrn:4;lift:hmark;wait:60;lift:hsame')
               && cTxt.includes('select:1;key:m;jrn:4;select:1') && cTxt.includes('finger:1;') && cTxt.includes('tablebtn:map;jrn:4'),
              '…and the suite presses it over a conversation, a table (the clock stops, Select no longer resigns), the bench press, the cards and a phone');
          }
          const uIn = fnGd(uiC, '_unhandled_input');
          ok((uIn.match(/event\.is_action_pressed\("ui_cancel"\)/g) || []).length === 2 && !/KEY_ESCAPE/.test(uIn)
             && /is_action_pressed\("ui_cancel"\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*close\(\)\s*return\s*if not \(event is InputEventKey\)/.test(uIn),
            '⛑ B leaves a conversation the way Escape does, rows up or rows down  (asked BEFORE the keys-only line: a pad\'s B is no key)');
          /* ── the words follow the hand ── */
          ok(/if Pad\.using:\s*return "Stick or D-pad  ·  %sA  ·  %s%s Journal" % \["click it to run  ·  " if runs else "", "B jump  ·  " if jumps else "", Pad\.word\(Pad\.TOP\)\]/.test(fnGd(znC, 'default_hint'))
             && /if hint == "" or hint == TownZone\.default_hint\(true\) or hint == TownZone\.default_hint\(false\):\s*_keys_line = true\s*Pad\.changed\.connect\(_default_hint_again\)\s*hint = TownZone\.default_hint\(runs\(\), jumps\(\)\)\s*_ui\.set_hint\(hint\)/.test(znC)
             && /hint = TownZone\.default_hint\(runs\(\), jumps\(\)\)\s*_ui\.set_hint\(hint\)/.test(fnGd(znC, '_default_hint_again'))
             && /return player != null and player\.afoot\(\) and GameState\.body\.gear == ""/.test(fnGd(znC, 'runs'))
             && /return player != null and player\.afoot\(\)(?! and)/.test(fnGd(znC, 'jumps')),
            '⭐ the line at the bottom names the pad\'s buttons, and changes the moment a pad or a key is touched  (no "B jump" in a fight)');
          ok(/if using:\s*return "press A"/.test(fnGd(pdC, 'use_words')) && /Pad\.use_words\(\)/.test(code(rd('mine.gd'))) && /Pad\.use_words\(\)/.test(code(rd('sea_board.gd')))
             && /if Pad\.using:\s*return "Press A to Exit"/.test(fnGd(crC, '_exit_words')) && /Pad\.changed\.connect\(_pad_words\)/.test(crC),
            '   …and so does every "press ENTER", and the bold way out of Pawn Crossing');
          /* ── Pawn Crossing ── */
          ok(/var joy := v\.length\(\) < 0\.3\s*if joy:\s*v = Pad\.stick\(\)/.test(fnGd(crC, '_stick')) && !/get_vector/.test(crC)
             && /if d != Vector2\.ZERO:\s*return d\.normalized\(\)/.test(fnGd(pdC, 'stick')) && !/get_vector|is_action/.test(fnGd(pdC, 'stick')),
            '⛑ Pawn Crossing hops on a pad\'s OWN stick and D-pad, never on an action a key answers to  (a key that did both hopped twice)');
          const cIn = fnGd(crC, '_unhandled_input');
          ok(/var skill := \[Pad\.LEFT, Pad\.TOP, Pad\.R\]\.find\(b\.button_index\)/.test(cIn)
             && /if Pad\.hit\(event, Pad\.L\):\s*_pick = _pick \+ 1 if _pick \+ 1 < _hand\.size\(\) else -1/.test(cIn) && /elif skill >= 0:\s*use_skill\(skill\)/.test(cIn),
            '   …L walks your hand, and the three skills are the left button, the top one and R');

          /* ── a stick is not a key — 2026-10-14 ── */
          /* his: "using the joystick to choose dialogue options is erratic, it should be a smooth selection
             process. Right now you have to finesse it to select what you want" */
          const stepC = fnGd(pdC, 'menu_step'), numP = (name) => +(new RegExp('const ' + name + ' := ([\\d.]+)').exec(pdC) || [])[1];
          const uPr = fnGd(uiC, '_process');
          ok(/if event\.is_action_pressed\("ui_down"\) or event\.is_action_pressed\("ui_up"\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*if event is InputEventKey:\s*_step_row\(/.test(uIn)
             && /elif _mode == TALK and not TownJournal\.is_open\(get_tree\(\)\):\s*var by := Pad\.menu_step\(delta\)\s*if by != 0:\s*_step_row\(by\)/.test(uPr),
            '⛑ the rows of a conversation step on a KEY where keys are heard, and on a pad ONCE A FRAME  (every report of a held stick was another press: one push ran down the list)');
          ok(numP('STEP_ON') >= 0.5 && numP('STEP_OFF') > 0 && numP('STEP_OFF') <= numP('STEP_ON') - 0.2
             && /absf\(v\.y\) > absf\(v\.x\) and absf\(v\.y\) > \(STEP_OFF if _step_dir != 0 else STEP_ON\)/.test(stepC),
            '⭐ a push has to go well over to count and come well back to count again, and a sideways one is not a push', 'on at ' + numP('STEP_ON') + ', off at ' + numP('STEP_OFF'));
          ok(/if sprung and _step_dir == 0 and _step_deaf > 0\.0 and want == -_step_was:\s*return 0/.test(stepC)
             && /if _step_dir != 0:\s*_step_was = _step_dir\s*_step_deaf = STEP_DEAF/.test(stepC) && numP('STEP_DEAF') >= 0.1 && numP('STEP_DEAF') <= 0.4,
            '⛑ a stick let go springs past the middle: the far side is deaf for a moment  (the STICK only: a D-pad pressed the other way is a press)', numP('STEP_DEAF') + ' s');
          ok(/_step_wait = STEP_FIRST\s*return want/.test(stepC) && /_step_wait -= delta\s*if _step_wait <= 0\.0:\s*_step_wait = STEP_NEXT\s*return want/.test(stepC)
             && numP('STEP_FIRST') >= 0.3 && numP('STEP_NEXT') >= 0.1 && numP('STEP_NEXT') < numP('STEP_FIRST'),
            '⭐ held, it walks on at a steady pace: a pause, then a row at a time', numP('STEP_FIRST') + ' s, then every ' + numP('STEP_NEXT') + ' s');
          ok(/var fresh := Engine\.get_process_frames\(\) - _step_frame > 1/.test(stepC) && /if fresh:\s*_step_block = want != 0/.test(stepC)
             && /if _step_block:\s*_step_block = want != 0\s*return 0/.test(stepC),
            '⚠ a list that opens under a stick already pushed (you walked up to somebody) waits for it to be let go');
          ok(/if _out >= 0\.0:\s*return\s*if event is InputEventJoypadMotion:\s*return/.test(fnGd(code(rd('board_view.gd')), '_unhandled_input'))
             && /elif \(not \(event is InputEventJoypadMotion\) and \(event\.is_action_pressed\("ui_left"\) or event\.is_action_pressed\("ui_right"\)\)\)/.test(code(rd('photo.gd'))),
            '   …and the two other places a held stick was counted over and over (a lesson\'s steps, the camera\'s flip) take a D-pad or a key');

          /* ── the six other buttons: running, the view — 2026-10-14 ── */
          /* his: "running should cost a little energy.  I like your idea: go for it" */
          const gsC = code(rd('game_state.gd')), numPl = (name) => dial(name, (x) => +(new RegExp('const ' + x + ' := ([\\d.]+)').exec(plC) || [])[1]);
          const numGs = (name) => dial(name, (x) => +(new RegExp('const ' + x + ' := ([\\d.]+)').exec(gsC) || [])[1]);
          const plIn = fnGd(plC, '_unhandled_input'), plPh = fnGd(plC, '_physics_process'), plView = fnGd(plC, '_pad_view');
          ok(/if _run_on:\s*if dir\.length_squared\(\) < 0\.001:\s*_run_still \+= _delta\s*if _run_still > tune\.run_grace:\s*_run_on = false\s*else:\s*_run_still = 0\.0\s*if not GameState\.body\.tire\(_delta\):\s*_run_on = false\s*var run := tune\.run_share if _run_on else 1\.0[\s\S]*?else:\s*_skate_push = false\s*velocity = dir\.normalized\(\) \* speed \* push \* run/.test(plPh)
             && /if Pad\.hit\(event, JOY_BUTTON_LEFT_STICK\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*_run_on = not _run_on and roams_here\(\)/.test(plIn)
             && numPl('RUN_SPEED') >= 1.2 && numPl('RUN_SPEED') <= 2 && numPl('RUN_GRACE') > 0 && numPl('RUN_GRACE') <= 1,
            '⭐ a click of the left stick runs, for as long as you keep moving: stand still and it is over',
            numPl('RUN_SPEED') + '× the walk, over after ' + numPl('RUN_GRACE') + ' s still');
          ok(/_run_s \+= seconds\s*if _run_s >= tune\.run_tires_secs:\s*_run_s -= tune\.run_tires_secs\s*energy = maxi\(0, energy - 1\)\s*energy_changed\.emit\(energy, energy_cap\)\s*if energy % tune\.game_cost == 0:\s*GameState\.save_state\(\)\s*return energy > 0/.test(fnGd(gsC, 'tire'))
             && numGs('RUN_TIRES_SECS') >= 10 && numGs('RUN_TIRES_SECS') <= 120,
            '⭐ running costs a little energy, and an empty bar ends the run', 'a point for every ' + numGs('RUN_TIRES_SECS') + ' s of running');
          ok(/if _in_talk\(\):\s*velocity = Vector2\.ZERO\s*_goal = null\s*_run_on = false/.test(plPh),
            '   …and a conversation ends it too');
          /* ⚠ A FIGHT'S PACE AND VIEW ARE THE GAME'S: zoomed in on the square, you walked into Chess Zombies
             unable to see the board. The Sand Mine run is no town room at all. */
          const roams = fnGd(plC, 'roams_here');
          const fights = ['chessboard.gd', 'crossing.gd'].filter((f) => /func is_fight\(\) -> bool:\s*return true/.test(code(rd(f))));
          ok(/var z := get_parent\(\) as TownZone\s*return z != null and not z\.is_fight\(\)/.test(roams)
             && /func is_fight\(\) -> bool:\s*return false/.test(znC) && fights.length === 2
             && /var z := maxf\(least, maxf\(1\.0, least\) \* \(Pad\.zoom if roams_here\(\) else 1\.0\)\)/.test(fnGd(plC, '_fit_camera'))
             && /if not is_instance_valid\(_cam\) or not roams_here\(\) or _in_talk\(\):\s*return/.test(plView)
             && /return roams_here\(\)/.test(fnGd(plC, 'afoot')) && /return player != null and player\.afoot\(\) and GameState\.body\.gear == ""/.test(fnGd(znC, 'runs')),
            '⛑ in a fight the pad neither runs nor moves the view, and the line does not offer it  (Chess Zombies, Pawn Crossing; the Sand Mine run is no town room)',
            'fights: ' + fights.join(' · '));
          ok(/var zt := Pad\.triggers\(\)\s*if absf\(zt\) > 0\.05:\s*Pad\.zoom = clampf\(Pad\.zoom \* exp\(zt \* Pad\.ZOOM_RATE \* delta\), Pad\.ZOOM_OUT, Pad\.ZOOM_IN\)\s*_fit_camera\(_lim\)/.test(plView)
             && /Input\.get_joy_axis\(_device, JOY_AXIS_TRIGGER_RIGHT\) - Input\.get_joy_axis\(_device, JOY_AXIS_TRIGGER_LEFT\)/.test(fnGd(pdC, 'triggers'))
             && /var z := maxf\(least, maxf\(1\.0, least\) \* \(Pad\.zoom if roams_here\(\) else 1\.0\)\)\s*_cam\.zoom = Vector2\(z, z\)/.test(fnGd(plC, '_fit_camera'))
             && /func _process\(delta: float\) -> void:\s*_pad_view\(delta\)/.test(plC)
             && numP('ZOOM_OUT') >= 0.5 && numP('ZOOM_OUT') < 1 && numP('ZOOM_IN') > 1 && numP('ZOOM_IN') <= 2,
            '⭐ ZL pulls the view out and ZR brings it in, and the room\'s own fit still wins: out never shows past its edge or its cap',
            'from ' + numP('ZOOM_OUT') + ' to ' + numP('ZOOM_IN') + ' of the room\'s fit');
          ok(/var lv := Pad\.look\(\)\s*if lv != Vector2\.ZERO:\s*var reach := get_viewport_rect\(\)\.size \* tune\.look_reach \/ _cam\.zoom\.x\s*_look = \(_look \+ lv \* reach \* tune\.look_rate \* delta\)\.clamp\(-reach, reach\)\s*_cam\.position = cam_offset \+ _look/.test(plView)
             && !/_cam\.offset/.test(plC) && numPl('LOOK_REACH') > 0 && numPl('LOOK_REACH') <= 0.5,
            '⛑ the right stick looks ahead by moving the CAMERA, never its offset  (an offset shows what is past the map\'s edge), and only so far',
            numPl('LOOK_REACH') + ' of the screen');
          ok(/if Pad\.hit\(event, JOY_BUTTON_RIGHT_STICK\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*Pad\.zoom = 1\.0\s*_look = Vector2\.ZERO\s*if is_instance_valid\(_cam\):\s*_cam\.position = cam_offset\s*_fit_camera\(_lim\)/.test(plIn),
            '   …and clicking it puts the view back, zoom and all');

          /* ── he stops to wave — 2026-10-14 ── */
          /* his: "waving and moving at the same time causes a funny instance of legs not moving and the character
             gliding while moving - can we make it so he can't wave and move at the same time?" */
          const pmC = code(rd('player_model.gd'));
          ok(/if _model != null and _model\.waving\(\) and roams_here\(\):\s*velocity = velocity\.move_toward\(Vector2\.ZERO, speed \* tune\.skate_coast \* _delta\) if skating\(\) else Vector2\.ZERO\s*_run_on = false/.test(plPh)
             && /if _model\.celebrate\(\) and roams_here\(\):\s*velocity = Vector2\.ZERO/.test(fnGd(plC, 'celebrate')),
            '⭐ he stops to wave and walks on when it is done, stopped by the press itself  (a fast screen draws a frame before the next physics step)');
          ok(/var walking := moved > 0\.0001\s*if _wave and walking:\s*_emote = 0\.0\s*_wave = false/.test(fnGd(pmC, 'advance'))
             && /return _wave and _emote > 0\.0/.test(fnGd(pmC, 'waving'))
             && /_emote = _anim\.get_animation\(_clip_win\)\.length \+ WIN_HOLD\s*_wave = true/.test(fnGd(pmC, 'celebrate'))
             && /_wave = false\s*return true/.test(fnGd(pmC, '_once')),
            '⛑ wherever something else moves him (a fight, a hop in Pawn Crossing), his first step ends the wave  (its clip owns the legs, and a body moved under it glides)');
        }

        /* ══ his gear works: the bench press, the rollerblades, the running shoes, a jump and the loop — 2026-10-15 ══ */
        /* his: "Let's do bench press and rollerblade functions now. pressing nothing lowers the bar, holding L and R
           triggers raises it. And hitting A repeatedly helps you get the last rep when character is failing to raise it
           high enough. Put little explainer text during the lift." Then: "Skating should cost as much as running,
           energy-wise. A set should burn energy too of course, weightlifting, and should have diminishing returns after
           3 sets a day, and should add to a health meter that starts in the middle. … Add a rack for the bar to rest
           on. A rep counts if it's lowered at least 75% of the way, but full gain comes from full range-of-motion. If
           fail, the weights end up all over the floor. It should all cost energy; extra energy if fail. Failure should
           come sooner after 3 sets." And: "the turns are too rounded and the top speed is significantly too high.
           let's activate the running shoes as well. No dog. Just you. We'll add a walking/running/skating trail to
           use. We'll be able to jump using skates, shoes, or default as well" (his picks: the loop round the park
           lawn, B jumps, in the running shoes he always runs). */
        {
          const lfC = code(rd('lift.gd')), hmC = code(rd('home.gd')), pmC = code(rd('player_model.gd')), plC = code(rd('player.gd'));
          const pdC = code(rd('pad.gd')), dgC = code(rd('dog.gd')), gsC = code(rd('game_state.gd')), twC = code(rd('town.gd'));
          const tpC = code(rd('touch_pad.gd')), znC2 = code(rd('zone.gd'));
          const numL = (name) => dial(name, (x) => +(new RegExp('const ' + x + ' := ([\\d.]+)').exec(lfC) || [])[1]);
          const numPl = (name) => dial(name, (x) => +(new RegExp('const ' + x + ' := ([\\d.]+)').exec(plC) || [])[1]);
          const lift = fnGd(lfC, '_lift'), press = fnGd(lfC, '_press'), rep = fnGd(lfC, '_rep');
          /* ── the bench ── */
          ok(/class BenchPress extends Interactable:/.test(hmC) && /var bench := BenchPress\.new\(\)\s*bench\.rack = rack\s*bench\.position = where\("Rack", RACK_AT\)/.test(hmC)
             && /var lift := LiftView\.new\(\)[\s\S]{0,200}p\.visible = false\s*lift\.closed\.connect\(func\(_reps: int, failed: bool\) -> void:\s*if is_instance_valid\(p\):\s*p\.visible = true\s*if failed:\s*NateHome\.spilled = true/.test(hmC)
             && /if GameState\.body\.energy < Tuning\.now\(\)\.lift_rep_cost:\s*say\(/.test(hmC),
            '⭐ A at the rack in his home lies him down on the bench  (he stands back up when the set is over; an empty bar is too tired to lift)');
          ok(/var v: float = clampf\(up, -tune\.lift_lower, 1\.0\) if _push else -tune\.lift_lower/.test(press)
             && /return Pad\.squeezed\(\) or Input\.is_action_pressed\("ui_up"\) or _mouse or _touches > 0/.test(fnGd(lfC, '_pushing'))
             && /var trig := Input\.get_joy_axis\(_device, JOY_AXIS_TRIGGER_LEFT\) > 0\.5 and Input\.get_joy_axis\(_device, JOY_AXIS_TRIGGER_RIGHT\) > 0\.5/.test(fnGd(pdC, 'squeezed'))
             && /return trig or held/.test(fnGd(pdC, 'squeezed')),
            '⭐ pressing nothing lowers the bar, and both triggers held press it up  (both shoulders as well: he called them L and R)');
          /* ⚠ HELD AT THE SLIDERS' ENDS: the weakest fresh press beats the heaviest load, so no pair he sets stops a push. */
          const fresh = numL('FORCE') * (1 - numL('DIP')), load = numL('LOAD');
          const heavy = tuneRange('lift_load'), weakest = (tuneRange('lift_force') || [NaN])[0] * (1 - numL('DIP'));
          ok(/_grit \+= tune\.lift_mash/.test(fnGd(lfC, '_mash')) && /_grit \*= exp\(-delta \/ GRIT_LIFE\)/.test(press)
             && !!heavy && weakest > heavy[1],
            '⭐ he tires a rep at a time until the triggers alone stall at the sticking point, and A mashed gets the last ones up  (the push from A fades by a share: at a flat rate it ran out between presses)',
            'the weakest fresh press ' + weakest.toFixed(2) + ' against the heaviest load ' + (heavy && heavy[1]) + '  (his: ' + fresh.toFixed(2) + ' against ' + load + ', ' + (fresh * (1 - 7 * numL('TIRE_REP'))).toFixed(2) + ' seven reps in)');
          ok(/if _h >= 0\.97 and _deep < 0\.97:\s*_rep\(\)/.test(press) && /if depth < tune\.lift_counts:/.test(rep)
             && /var part := 0\.5 \+ 0\.5 \* clampf\(\(depth - tune\.lift_counts\) \/ \(FULL - tune\.lift_counts\), 0\.0, 1\.0\)/.test(rep)
             && /_gain \+= tune\.lift_rep_gain \* part \* _worth/.test(rep) && numL('FULL') >= 0.9,
            '⭐ a rep counts lowered at least 75% of the way, and gains its whole worth only from his chest  (his)');
          ok(/GameState\.body\.burn\(tune\.lift_rep_cost\)/.test(rep) && /GameState\.body\.burn\(tune\.lift_fail_cost\)\s*_go\("fall"\)/.test(press)
             && /if GameState\.body\.energy <= 0:\s*_s = 0\.0/.test(rep),
            '⭐ every rep costs energy and a failed set costs more  (an empty bar has nothing left to press with)', 'a rep ' + numL('REP_COST') + ', a fall ' + numL('FAIL_COST') + ' more');
          ok(/_stuck = _stuck \+ delta if _push and up <= 0\.0 and _h < 0\.96 else 0\.0/.test(press)
             && /if _stuck >= tune\.lift_pinned or _rest >= tune\.lift_resting:/.test(press) && /if _lifted:\s*GameState\.body\.set_done\(_gain\)/.test(fnGd(lfC, '_end')),
            '   …a bar that will not move any more, wherever it stalled, is a failed set; any set off the rack is counted');
          ok(/return pow\(0\.5, float\(maxi\(0, sets_today\(\) - tune\.lift_full_sets \+ 1\)\)\)/.test(fnGd(gsC, 'set_worth')) && tune('lift_full_sets') >= 1
             && /var health := HEALTH_CAP \* 0\.5/.test(gsC) && /health = clampf\(health \+ gain, 0\.0, HEALTH_CAP\)/.test(fnGd(gsC, 'set_done'))
             && /"health": body\.health, "lift_day": body\.lift_day, "lift_sets": body\.lift_sets/.test(fnGd(gsC, 'save_state'))
             && !/"health"/.test(fnGd(gsC, 'push_to_site'))
             && /_s = maxf\(0\.4, 1\.0 - tune\.lift_late \* float\(late\)\)/.test(fnGd(lfC, '_ready')),
            '⭐ a set adds to his health, a meter that starts in the middle; after three a day each is worth half the last, and he fails sooner  (kept here, not on his account)');
          ok(/var m := "Energy %d  ·  Health %d" % \[GameState\.body\.energy, int\(GameState\.body\.health/.test(lfC)
             && !/Health|health_changed\.connect/.test(fnGd(znC2, '_stat_line') + fnGd(znC2, '_build_hud')),
            '   …and the health is shown at the bench, off the top row  (his 12-16: "remove the ore, energy, and health stats from the main screen")');
          ok(/if _pushing\(\):\s*_go\("out"\)/.test(lift) && /if _h < 0\.9:\s*_note\("Press it up to rack it\."\)/.test(fnGd(lfC, 'rack'))
             && /var hook := _px\(_body\.bench_points\(1\.0, 1\.0\)\["near"\]\)/.test(fnGd(lfC, '_paint')),
            '⭐ the bar rests on a rack: lifted off it to start, and put back only from the top  (his: "Add a rack for the bar to rest on")');
          ok(/if loose:/.test(fnGd(lfC, '_paint')) && /var gone := 0\.5 \* S \* \(1\.0 - exp\(-tr \* 2\.2\)\)/.test(fnGd(lfC, '_rolled'))
             && /if NateHome\.spilled:/.test(fnGd(hmC.slice(hmC.indexOf('class Rack')), '_draw')) && /static var spilled := false/.test(hmC)
             && /if NateHome\.spilled:\s*NateHome\.spilled = false/.test(hmC),
            '⭐ a failed set puts the plates all over the floor, up close and in his room, until he picks them up');
          const say = fnGd(lfC, '_say');
          ok(/cap \+ " is failing\. " \+ \("Mash A!"/.test(say) && /"Pressing nothing lowers the bar\."/.test(say) && /" to lift it off the rack\."/.test(say)
             && /"Lower it further for a rep\."/.test(rep) && /"Rep %d, but not all the way down\."/.test(rep) && /The plates are all over the floor\./.test(say),
            '⭐ little words during the lift say what to press and when, in the hand he is holding');
          ok(/if not \(event is InputEventKey or event is InputEventJoypadButton\):\s*return\s*get_viewport\(\)\.set_input_as_handled\(\)/.test(fnGd(lfC, '_input'))
             && /add_to_group\("town_cover"\)/.test(fnGd(lfC, '_ready')),
            '⛑ the lift owns every button and key while it is up  (the Journal opens on the top button whatever covers the room)');
          ok(/mb\.button_index == MOUSE_BUTTON_LEFT and mb\.device != InputEvent\.DEVICE_ID_EMULATION/.test(fnGd(lfC, '_input')),
            '⛑ …and a finger counts once  (Godot copies every touch into a click, and the copy was a second mash per tap)');
          ok(/_body = TownPlayerModel\.make\(PX, 0\.0, GameState\.character\)/.test(lfC) && /var ik := TwoBoneIK3D\.new\(\)/.test(fnGd(pmC, 'lie_back'))
             && /\["Upper_Arm\.L", "Lower_Arm\.L", "Hand\.L"\]/.test(pmC) && /\["UpperLeg\.R", "LowerLeg\.R", "Foot\.R"\]/.test(pmC),
            '⭐ it is HIM on the bench (or her: whoever you play), side on, hands on the bar and feet on the floor by IK  (a level camera, so the bar\'s two plates are one)');
          /* ── what is on his feet ── */
          ok(/class GearSpot extends Interactable:/.test(hmC) && /GameState\.body\.gear = "" if GameState\.body\.gear == kind else kind/.test(hmC)
             && /\[shoes, where\("Shoes", SHOES_AT\), "runners"\], \[blades, where\("Blades", BLADES_AT\), "skates"\]/.test(hmC)
             && /const GEAR_NAMES := \{"skates": "rollerblades", "runners": "running shoes"\}/.test(gsC)
             && /if GameState\.body\.gear == "skates":\s*return/.test(fnGd(hmC.slice(hmC.indexOf('class Blades')), '_draw'))
             && /if GameState\.body\.gear == "runners":\s*return/.test(fnGd(hmC.slice(hmC.indexOf('class Shoes')), '_draw')),
            '⭐ A at the rollerblades or the running shoes by his door puts that pair on, the other off  (a pair is gone from the floor while he wears it)');
          /* his (2026-10-24): "Both should have an option to take them off anywhere by hitting a button" */
          ok(/signal gear_changed\(now: String\)/.test(gsC) && /var gear := "":\s*set\(v\):\s*if v == gear:\s*return\s*gear = v\s*gear_changed\.emit\(v\)/.test(gsC)
             && /GameState\.body\.gear_changed\.connect\(func\(_now: String\) -> void: _words\(\)\)/.test(fnGd(hmC.slice(hmC.indexOf('class GearSpot')), '_ready_extra'))
             && /GameState\.body\.gear_changed\.connect\(func\(_now: String\) -> void: _gear_changed\(\)\)/.test(znC2)
             && /refresh_keys\(\)/.test(fnGd(znC2, '_gear_changed')) && /_gear_words\(\)/.test(fnGd(znC2, '_gear_changed')),
            '⛑ …and every write to his feet says so: the words at both pairs, the bottom line ("click it to run" is a lie in either) and the Take Off button follow it, from his door or anywhere');
          const gearW = fnGd(znC2, '_gear_words'), offW = fnGd(znC2, 'take_off_gear');
          ok(/_gear_off = corner_button\(take_off_gear\)/.test(znC2) && /const GEAR_KEY := KEY_T/.test(znC2)
             && /set_corner\(_gear_off, "Take Off " \+ named\.capitalize\(\) \+ key, g != "" and player != null and player\.afoot\(\)\)/.test(gearW)
             && /key = "  \(%s\)" % Pad\.word\(Pad\.R\)/.test(gearW) && /key = "  \(T\)"/.test(gearW)
             && /if was == "" or not _gear_off\.visible/.test(offW) && /GameState\.body\.gear = ""/.test(offW)
             && /if \(Pad\.hit\(event, Pad\.R\) or \(k != null and k\.pressed and not k\.echo and k\.keycode == TownZone\.GEAR_KEY\)\) \\\s*and z != null and GameState\.body\.gear != "" and afoot\(\) and not _in_talk\(\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*z\.take_off_gear\(\)/.test(fnGd(plC, '_unhandled_input')),
            '⭐ …and either pair comes off anywhere he walks  (his): a button under the top row says which, and how (T on keys, the right shoulder on a pad); never in space, a boat or a fight');
          const cornW = fnGd(znC2, '_place_corners');
          ok(/y = _stat\.position\.y \+ _stat\.get_minimum_size\(\)\.y/.test(cornW) && /y = maxf\(y, _rate\.position\.y \+ _rate\.size\.y\)/.test(cornW)
             && /b\.custom_minimum_size = Vector2\(0\.0, TownUI\.finger\(self\)\)/.test(cornW) && /b\.offset_top = y/.test(cornW) && !/position = /.test(cornW)
             && /for b in _corners:\s*if b\.visible and r\.intersects\(b\.get_global_rect\(\)\):\s*return true/.test(fnGd(znC2, 'hud_over')),
            '⛑ …the buttons under the top row sit under the stat row AND the rating (on a phone the rating is the third line), a thumb tall, anchored by offsets, and no sign draws under one');
          /* ⚠ TIRED IS A SHARE OF HIS TOP SPEED (2026-10-23, his: "the rollerblading should be a lot slower"): as a flat
             1.0 the slider had to start above the walk, or tired skating outran fresh. */
          const tiredShare = numPl('SKATE_TIRED');
          ok(/head = head\.rotated\(clampf\(head\.angle_to\(aim\), -tune\.skate_turn \* _delta, tune\.skate_turn \* _delta\)\)/.test(plC)
             && /var want := speed \* top \* push/.test(plC) && /velocity = head \* move_toward\(spd, want, rate\)/.test(plC)
             && /var top := \(tune\.skate_top if GameState\.body\.tire\(_delta\) else tune\.skate_top \* SKATE_TIRED\) \* drag/.test(plC)
             && tiredShare > 0 && tiredShare < 1
             && /return GameState\.body\.gear == "skates" and roams_here\(\)/.test(fnGd(plC, 'skating'))
             && !!tuneRange('skate_top') && tuneRange('skate_top')[0] > 0 && tuneRange('skate_top')[1] <= 1.5 && !!tuneRange('skate_turn') && tuneRange('skate_turn')[0] >= 6,
            '⭐ on rollerblades he glides and turns tight, no faster than he ought, tired slower than fresh at any slider, and a push costs what running does  (his: "the turns are too rounded and the top speed is significantly too high")',
            'its sliders: ' + (tuneRange('skate_top') || []).join(' to ') + '× the walk (tired, ' + tiredShare + ' of it), turning ' + (tuneRange('skate_turn') || []).join(' to ') + ' radians a second  (his: ' + numPl('SKATE_TOP') + ', ' + numPl('SKATE_TURN') + ')');
          ok(/if runners and dir\.length_squared\(\) > 0\.001:\s*run = tune\.run_share if GameState\.body\.tire\(_delta\) else 1\.0/.test(plC)
             && /return GameState\.body\.gear == "runners" and roams_here\(\)/.test(fnGd(plC, 'in_runners')),
            '⭐ in his running shoes every step is a run, at a run\'s cost  (his pick)');
          ok(/var att := BoneAttachment3D\.new\(\)\s*att\.bone_name = "Foot\." \+ side/.test(fnGd(pmC, '_build_gear'))
             && /var pair := _skate_parts\(\) if kind == "skates" else _shoe_parts\(\)/.test(fnGd(pmC, '_build_gear'))
             && /var ground := _floor \+ _skate_lift/.test(fnGd(pmC, 'advance')) && !/"gear"/.test(fnGd(gsC, 'save_state')),
            '   …the pair is on his feet, and a new day wakes him in his own shoes');
          /* ── a jump ── */
          ok(/if \(\(jb != null and jb\.pressed and event\.is_action_pressed\("ui_cancel"\)\) or \(k != null and k\.pressed and not k\.echo and k\.keycode == KEY_SHIFT\)\) and can_jump\(\):\s*get_viewport\(\)\.set_input_as_handled\(\)\s*jump\(\)/.test(fnGd(plC, '_unhandled_input'))
             && /if can_jump\(\):\s*_jump = 0\.0/.test(fnGd(plC, 'jump')) && /return 4\.0 \* tune\.jump_high \* u \* \(1\.0 - u\)/.test(fnGd(plC, 'hop'))
             && /_model\.draw_on\(self, Vector2\(0\.0, FEET\), 0\.0 if floating else radius \* 1\.25, _shrink, hop\(\) \+ air\)/.test(plC)
             && /if pad != null and pad\.take_jump\(\):\s*jump\(\)/.test(plC) && /var jt := "JUMP"/.test(tpC),
            '⭐ B jumps, in any shoes or none  (Shift on keys, JUMP on the glass; his: "We\'ll be able to jump using skates, shoes, or default as well")');
          ok(/return afoot\(\) and _jump < 0\.0 and not _in_talk\(\) and _warp < 0\.0 and not aloft\(\) and not \(_model != null and _model\.waving\(\)\)/.test(fnGd(plC, 'can_jump'))
             && /return roams_here\(\)/.test(fnGd(plC, 'afoot'))
             && /var p := get_parent\(\) as TownPlayer\s*return p != null and p\.afoot\(\)/.test(fnGd(tpC, '_jumps'))
             && /if _jumps\(\) and t\.position\.distance_to\(_jump_at\(\)\) <= R_JUMP \* 1\.35 \* k\(\):/.test(tpC)
             && /and \(not _jumps\(\) or t\.position\.distance_to\(_jump_at\(\)\) > R_JUMP \* 1\.8 \* k\(\)\)/.test(tpC)
             && /if not _jumps\(\):\s*return\s*var jb := _jump_at\(\)/.test(fnGd(tpC, '_paint')),
            '⛑ …but only where he walks about: no jump in a fight or under a cover, and no JUMP on the glass there  (Shift + a direction is Pawn Crossing\'s "all the way"; JUMP sat on its board; photo mode never got its B)');
          ok(/class Rowing extends TownPlayer:[\s\S]*?func afoot\(\) -> bool:\s*return false/.test(code(rd('sea.gd'))),
            '⛑ …and the boat has no legs: at sea the line offers no run and no jump, and B is left alone  (the boat is a TownPlayer too)');
          /* ── the loop is off the park, a road instead — his, 2026-10-26: "take the outline trail off of park tables and
             instead include just a road" ── */
          const roadsT = [...fnGd(twC, '_roads').matchAll(/Rect2\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => m.slice(1).map(Number));
          const westRoad = roadsT.find((r) => r[0] + r[2] <= -260 && r[1] <= -430 && r[1] + r[3] >= -20);
          const topRoad = roadsT.find((r) => r[1] + r[3] <= -430 && r[0] <= -260 && r[0] + r[2] >= -120);
          ok(!/const LOOP :=|loop_points/.test(twC) && /if pr\.intersects\(FOREST\):\s*_draw_trail\(pr\)/.test(fnGd(twC, '_draw')) && !!westRoad && !!topRoad,
            '⭐ no trail round the park any more, just a road  (his): up the lawn\'s west side from the main road and along its top to the woods\' trail',
            westRoad && topRoad ? 'west ' + westRoad.join(',') + ' · top ' + topRoad.join(',') : 'no such road');
          /* ── no dog ── */
          ok(!/static var pack/.test(dgC) && !/TownDog\.gather/.test(twC) && /func yields\(\) -> bool:\s*return _follow\s/.test(dgC),
            '⛑ no dog skates with him  (his: "No dog. Just you.")');
        }

        /* ══ a lamp by the bed, a cushion that sends him to space, and the White Knight — 2026-10-16 ══ */
        /* his: "add a spot for meditating - blasts you off into space and you can travel in any direction.  Pitch
           black with random things like chess pieces.  Add a nightstand and a lamp … Add a white knight character -
           annoying, shows up on a horse - tries to intervene where he is unwelcome." */
        {
          const hmC = code(rd('home.gd')), plC = code(rd('player.gd')), spC = code(rd('space.gd')), knC = code(rd('knight.gd'));
          const uiC = code(rd('town_ui.gd')), twC = code(rd('town.gd')), ppC = code(rd('people_sheet.gd'));
          const cls = clsGd;
          const v2 =(src, name) => { const h = layoutAt(src, name); return h ? [h.x, h.y] : (new RegExp('const ' + name + ' := Vector2\\(([-\\d.]+), ([-\\d.]+)\\)').exec(src) || [0, NaN, NaN]).slice(1, 3).map(Number); };
          /* ── the nightstand and the lamp ── */
          const ns = cls(hmC, 'Nightstand'), stand = v2(hmC, 'STAND_AT'), bed = v2(hmC, 'BED_AT'), dogBed = v2(hmC, 'DOG_BED_AT');
          ok(/_pool = _light\(CheckerRoom\.Daylight\.SCENERY, GLOW\)\s*_touch = _light\(CheckerRoom\.Daylight\.LIVING, GLOW \* CheckerRoom\.Daylight\.TOUCH\)/.test(ns)
             && /l\.range_item_cull_mask = mask/.test(ns) && /_pool\.enabled = lit\s*_touch\.enabled = lit/.test(ns)
             && /func interact\(_player: Node\) -> void:\s*lit = not lit\s*_words\(\)/.test(ns)
             && /relabel\("Turn off the lamp" if lit else "Turn on the lamp"\)/.test(ns)
             && /var stand := Nightstand\.new\(\)\s*stand\.position = where\("Nightstand", STAND_AT\)[\s\S]*?_solid\(stand, Rect2\(-18\.0, -12\.0, 36\.0, 24\.0\)\)/.test(hmC)
             && stand[0] - 18 > bed[0] + 34 && stand[0] + 18 < dogBed[0] - 40,
            '⭐ a nightstand and a lamp by the bed  (his); A switches it, and its light is ADDED: the furniture takes it, the living a third, off is off',
            'the stand ' + (stand[0] - 18) + ' to ' + (stand[0] + 18) + ', the bed to ' + (bed[0] + 34) + ', Princess\'s cushion from ' + (dogBed[0] - 40));
          /* ── the cushion ── */
          const ms = cls(hmC, 'MeditateSpot'), cush = v2(hmC, 'CUSHION_AT'), fridge = v2(hmC, 'FRIDGE_AT'), rug = v2(hmC, 'RUG_AT');
          const rugW = +(/const RUG_W := ([\d.]+)/.exec(hmC) || [])[1], board = v2(hmC, 'BOARD_AT'), rack = v2(hmC, 'RACK_AT');
          ok(/relabel\("Meditate"\)/.test(ms) && /GameState\.reentry\[here\.scene_file_path\] = global_position/.test(ms)
             && /you\.launch\(\)\s*await you\.launched/.test(ms) && /change_scene_to_file\(OuterSpace\.SCENE\)/.test(ms) && /TownFade\.cross\(self, go\)/.test(ms)
             && /var seat := MeditateSpot\.new\(\)\s*seat\.position = where\("Cushion", CUSHION_AT\)/.test(hmC)
             && cush[0] - 30 > rug[0] + rugW / 2 && cush[0] + 30 < fridge[0] - 30 && cush[1] + 13 < rack[1] - 28 && cush[1] - 13 > board[1] + 16 * 1.8,
            '⭐ a spot to meditate  (his), on the open floor between the rug, the fridge, the rack and Princess\'s board: A sends him up and off to space',
            'the mat ' + (cush[0] - 30) + ' to ' + (cush[0] + 30) + ' across, ' + (cush[1] - 13) + ' to ' + (cush[1] + 13) + ' down');
          /* ── up, and back down ── */
          ok(/_lift = 0\.0/.test(fnGd(plC, 'launch')) && /return _lift >= 0\.0 or _drop >= 0\.0/.test(fnGd(plC, 'aloft'))
             && /if _warp >= 0\.0 or aloft\(\) or _in_talk\(\):\s*return/.test(fnGd(plC, '_process'))
             && /if was < HOVER_SECS \+ BLAST_SECS and _lift >= HOVER_SECS \+ BLAST_SECS:\s*launched\.emit\(\)/.test(plC)
             && /if _lift >= HOVER_SECS:\s*_streak\(air\)/.test(fnGd(plC, '_draw')),
            '⭐ he floats up off it, then blasts off out of the window, a streak to the floor; nothing moves him or answers a key meanwhile');
          ok(/elif _lift >= HOVER_SECS \+ BLAST_SECS \+ STRANDED_SECS:\s*_lift = -1\.0\s*_drop = 0\.0/.test(plC),
            '⛑ …and a lift-off that never changes the scene comes back down  (or he hangs out of sight, unable to move)');
          ok(/TownPlayer\.dropping = true/.test(fnGd(spC, 'come_back')) && /const BACK_TO := "res:\/\/rooms\/home\.tscn"/.test(spC)
             && /if dropping:\s*dropping = false\s*_drop = 0\.0/.test(fnGd(plC, '_ready'))
             && /var d := 1\.0 - minf\(_drop \/ DROP_SECS, 1\.0\)\s*return BLAST_HIGH \* d \* d/.test(fnGd(plC, '_air')),
            '⭐ …and back from space he comes down out of the sky onto the cushion, slowing as he lands');
          /* ── space ── */
          const thingsF = fnGd(spC, 'things');
          ok(/draw_rect\(OuterSpace\.view\(self\)\.grow\(64\.0\), Color\.BLACK\)/.test(fnGd(spC, '_draw'))
             && /world_bounds = Rect2\(\)\s*camera_bounds = Rect2\(\)/.test(spC) && /PieceArt\.draw_piece\(self, thing\["kind"\], Vector2\.ZERO, size/.test(fnGd(cls(spC, 'Bit'), '_draw'))
             && /"c", "c", "c", "C"\]/.test(spC) && (spC.match(/\[[\d.]+, [\d.]+, \d, [\d.]+\]/g) || []).length === 3,
            '⭐ space is pitch black with no edge, full of his pieces (his renders where there are any) and checkers, at three depths');
          ok(/rng\.seed = \(\(cx \* 73856093\) \^ \(cy \* 19349663\) \^ \(\(salt \+ 1\) \* 83492791\)\) & 0x7fffffff/.test(thingsF)
             && !/randomize\(|hash\(|(?<!rng\.)rand[fi]/.test(thingsF) && !/\bTime\./.test(thingsF),
            '⛑ …and what floats where is worked out from WHERE: any direction goes on for ever, and a place flown back to holds what it held  (my own arithmetic, not hash())');
          const fl = cls(spC, 'Floater');
          const flyN = (n) => +(new RegExp('const ' + n + ' := ([\\d.]+)').exec(fl) || [])[1];
          ok(/func afoot\(\) -> bool:\s*return false/.test(fl) && /floating = true/.test(fl) && flyN('DRIFT') < flyN('PUSH') / 3
             && /want = dir\.limit_length\(1\.0\) \* speed \* FLY/.test(fl) && /return Floater\.new\(\)/.test(fnGd(spC, '_make_player')),
            '⭐ he flies any way the stick points, and with nothing pressed drifts a long way before he stops: no legs, no shadow, no jump',
            'drift ' + flyN('DRIFT') + ' against a push of ' + flyN('PUSH'));
          const spLine = fnGd(spC, '_line');
          ok(/event\.is_action_pressed\("ui_accept"\) or event\.is_action_pressed\("ui_cancel"\)/.test(fnGd(spC, '_unhandled_input'))
             && /if pad != null and pad\.take_accept\(\):\s*come_back\(\)/.test(fnGd(spC, '_process'))
             && /return "WASD  ·  Arrows  ·  Spacebar takes you home"/.test(spLine) && /Pad\.changed\.connect\(_reline\)/.test(spC)
             && /\[node name="OuterSpace" type="Node2D"\]\s*script = ExtResource\("1"\)/.test(rd('space.tscn')),
            '⭐ …and A or B (Spacebar on keys, USE on the glass) brings him back down; the bottom line names the hand he is holding, the keys only his four');
          /* his (2026-10-24): "it needs to be clearer that spacebar or whatever the back button is will get you back home from the meditation space" */
          const homeW = fnGd(spC, '_home_words');
          ok(/_home = corner_button\(come_back\)/.test(fnGd(spC, '_after_ready')) && /set_corner\(_home, _home_words\(\)\)/.test(fnGd(spC, '_reline'))
             && /return "Back Home  \(A or B\)"/.test(homeW) && /return "Back Home  \(Spacebar\)"/.test(homeW) && /return "Back Home"\n/.test(homeW),
            '⭐ …and a Back Home button stays up the whole visit, naming the key on the hand he holds  (the bottom line goes after its seconds)');
          /* the lag (his, 2026-10-24: "I found it very laggy on PC: the space scene"): every thing redrawn every frame was
             9 ms of an 11 ms frame; drawn once and moved by its transform the scene is under 3 ms, cheaper than his checker */
          const depW = cls(spC, 'Depth'), bitsW = ['Bit', 'Checker', 'Jelly'].map((n) => cls(spC, n)).join('\n');
          ok(/process_priority = 1/.test(depW) && /position = seen\.get_center\(\) \* \(1\.0 - f\)/.test(depW) && /var b := OuterSpace\.bit\(thing, grow\)/.test(fnGd(depW, '_fill'))
             && /b\.move\(t\)/.test(depW) && bitsW.split('\n').length > 30 && !/queue_redraw\(/.test(depW + bitsW)
             && !/layer\.queue_redraw\(\)/.test(fnGd(spC, '_process')),
            '⛑ …and nothing in space is redrawn: each thing is its own node, drawn once as it comes into view and only turned or carried after, its depth placed after the camera moves');
          /* ── the White Knight ── */
          ok(/class_name WhiteKnight\s*extends Interactable/.test(knC) && /var knight := WhiteKnight\.new\(\)\s*if region == "square":\s*knight\.post = KNIGHT_AT\s*add_child\(knight\)/.test(fnGd(twC, '_after_ready'))
             && /var with := u\.talking_with\(\)[\s\S]*?_was_with = with if with is TownNPC else null/.test(fnGd(knC, '_watch'))
             && /func talking_with\(\) -> Node2D:\s*return _from if _mode == TALK else null/.test(uiC),
            '⭐ the White Knight  (his): a conversation with somebody ends, or a game comes back, and he gallops up to rescue you from it');
          ok((knC.match(/StaticBody2D\.new\(\)/g) || []).length === 1 && !/_solid\(/.test(knC) && /_body\.disabled = true/.test(fnGd(knC, '_ready_extra'))
             && /monitoring = false\s*_body\.set_deferred\("disabled", true\)/.test(fnGd(knC, '_come')) && /_body\.set_deferred\("disabled", not visible\)/.test(fnGd(knC, '_stand'))
             && /if _pending != "" and _quiet\(\):/.test(knC) && /func quiet\(\) -> bool:\s*return _mode == IDLE/.test(uiC)
             && /static var _last_us/.test(knC) && tune('knight_again_secs') >= 60
             && /if slot == -4 or who == "":\s*return/.test(fnGd(knC, '_on_result')) && /return p\.clamp\(b\.position, b\.end\)/.test(fnGd(knC, '_inside')),
            '⛑ …and never in the way: solid at his post and nowhere else, says his piece only when the box is quiet, rare, never over a study, and inside the window\'s walls');
          /* ── his post ── his, 2026-12-01: "In Checker Town, plant the White Knight near the home, and talking to him gives the
             option to play the Duel game (regardless of what characters you are dueling - this is just a quick access point for now)" */
          const kAt = v2(twC, 'KNIGHT_AT'), hAt = v2(twC, 'HOME_AT'), kReach = +(/radius = ([\d.]+)/.exec(fnGd(knC, '_init')) || [0, NaN])[1];
          const doorstep = [hAt[0] + 230 / 2 + 44, hAt[1]], kGap = Math.hypot(kAt[0] - doorstep[0], kAt[1] - doorstep[1]);
          /* ⚠ the road down the middle (ROAD_X either side of 0) and the lane to the checker (20 either side of it) */
          const roadX = num(twC, 'ROAD_X'), kRoad = kAt[0] + 42 > -roadX || kAt[1] > hAt[1] - 20;
          ok(kGap > kReach + 20 && kGap < 300 && kAt[1] < 560 && Math.hypot(kAt[0] + 160, kAt[1] - 250) > 90 && !kRoad
             && /return _state == AWAY and post\.is_finite\(\)/.test(fnGd(knC, 'posted')) && /_state = AWAY\s*visible = post\.is_finite\(\)\s*monitoring = visible/.test(fnGd(knC, '_stand'))
             && /if global_position\.distance_to\(_from\) < 2\.0:\s*_stand\(\)/.test(fnGd(knC, '_process'))
             && /var over := not posted\(\) or you\.global_position\.y < global_position\.y/.test(fnGd(knC, '_order')),
            '⭐ the White Knight stands by your front door  (his): off the road, out of reach of the doorstep, clear of the stray, and back there after every visit; in front of you or behind you by which is nearer',
            Math.round(kGap) + ' from the doorstep, reach ' + kReach);
          const duelAsks = /localStorage\.getItem\('pjcc\.proto\.key'\)==='1'/.test(fnGd(knC, 'duel_open')) && /return not GameState\.worlds\.no_site\(\)/.test(fnGd(knC, 'duel_open'))
            && /var open := duel_open\(\)\s*return \[\{ "id": "duel", "on": open, "text": "Let's duel\." if open else "Let's duel\. — %s" % GameState\.worlds\.BUILDING \},/.test(fnGd(knC, '_rows'));
          ok(duelAsks && /const DUEL_URL := "\/games\/duel\/"/.test(knC) && permalinks.has('/games/duel/')
             && /if posted\(\):[\s\S]*?open_talk\(WHO, [^\n]*, _rows\(\)\)/.test(fnGd(knC, 'interact'))
             && /end_talk\(\)\s*if OS\.has_feature\("web"\):\s*GameState\.open_url\(DUEL_URL\)/.test(fnGd(knC, '_on_chose'))
             && ['post', 'post_bro', 'post_bye', 'post_bye_bro'].every((h) => new RegExp('^\\[' + h + '\\]\\r?$', 'm').test(fs.readFileSync(path.join(GD, 'people/lines/white_knight.txt'), 'utf8'))),
            '⭐ …and talking to him there offers the Duel  (his: "a quick access point for now"): the page opens only for a browser that holds the site\'s key, as the desktop program\'s does, and says Building to everybody else');
          ok(/var side := -signf\(near\.x - you\.global_position\.x\)[\s\S]*?_to = _inside\(you\.global_position \+ Vector2\(side \* 105\.0, 24\.0\)\)/.test(fnGd(knC, '_come'))
             && /TownPeople\.dress\(self, WhiteKnight\.WHO, ""\)/.test(cls(knC, 'Rider')) && /"White Knight": "eef0f4"/.test(ppC),
            '⭐ …he stops right beside you on your other side from them, a white rider on a white horse  (halfway between you he stood on you both)');
        }

        /* ══ who you play, the dogs' boards, space thinned out and jellyfish — 2026-10-23 ══ */
        /* his: "the dog boards cover too much area in the checker house - let's make that smaller so it's less in-your-face.
           The meditation is cool but let's cut the amount of pieces in half.  Too many floating things.  But then let's add
           some jellyfish.  Let's make a select a character mode that occurs at the beginning of the game but is also an
           option mid-game to switch between characters.  Make a new character named Natalie.  When you play as Natalie, the
           white knight acts as he does now.  When you play as Nate, he does his thing a tiny bit but mostly just comes around
           to bro down.  Keep it extremely subtle but still noticeable" */
        {
          const pmW = code(rd('player_model.gd')), plW = code(rd('player.gd')), csW = code(rd('character_select.gd'));
          const gsW = code(rd('game_state.gd')), znW = code(rd('zone.gd')), jrW = code(rd('journal.gd'));
          const knW = code(rd('knight.gd')), spW = code(rd('space.gd')), ppW = code(rd('people_sheet.gd'));
          /* ── two people to play ── */
          const playable = [...((/const PLAYABLE := \{([^}]*)\}/.exec(pmW) || [0, ''])[1]).matchAll(/"(\w+)": "([^"]+)"/g)].map((m) => m[1]);
          const makeF = fnGd(pmW, 'make');
          ok(playable.includes('nate') && playable.includes('natalie')
             && /static func make\(px: int = 0, tilt: float = TILT, who: String = "nate"\) -> TownPlayerModel:/.test(pmW)
             && /var own := "res:\/\/art\/%s\.glb" % who\s*\n\s*var path := own if ResourceLoader\.exists\(own\) else MODEL_PATH/.test(makeF)
             && /if path == MODEL_PATH and LOOKS\.has\(who\):\s*\n\s*vp\._dress\(LOOKS\[who\]\)/.test(makeF)
             && /"natalie": \{/.test((/const LOOKS := \{([\s\S]*?)\n\}/.exec(pmW) || [0, ''])[1]),
            '⭐ Player X (nate) and Player Y (natalie) to play  (his): art/<who>.glb is that person once it exists, until then nate.glb repainted',
            playable.join(' · ') || 'none');
          ok(/TownPlayerModel\.make\(CELL\)/.test(ppW) && !/GameState\.character/.test(ppW),
            '⚠ …and the townsfolk are never her: their one rig is baked off nate.glb as it ships',
            'make() builds "nate" unless it is told otherwise, and people_sheet.gd never tells it');
          const dressF = fnGd(pmW, '_dress'), hairF = fnGd(pmW, '_build_hair');
          ok(/mi\.mesh = _without_cap\(mi\.mesh\)/.test(dressF) && /src\.duplicate\(\) as StandardMaterial3D/.test(dressF)
             && /mi\.set_surface_override_material\(i, m\)/.test(dressF)
             && /if mat != null and mat\.resource_name == "eye":/.test(fnGd(pmW, '_without_cap'))
             && /if _top\(up, t\) != big:/.test(fnGd(pmW, '_drop_biggest'))
             && /att\.bone_name = "Head"/.test(hairF) && !/global_transform/.test(hairF + fnGd(pmW, '_in_pivot')),
            '⭐ …Natalie is his rig with the cap off and long hair held to the head bone, her paint on a copy  (the GLB\'s mesh and paint are everybody\'s)',
            '⚠ the cap and the eyes are one paint: the cap is its biggest piece, the eyes the two little ones');
          /* ── Player Y on his rig: her look and her haircut ── */
          const looksW = (/const LOOKS := \{([\s\S]*?)\n\}/.exec(pmW) || [0, ''])[1];
          const cutsW = (/const CUTS := \{([\s\S]*?)\n\}/.exec(pmW) || [0, ''])[1];
          const dressed = playable.filter((w) => w !== 'nate' && !fs.existsSync(path.join(GD, 'art', w + '.glb'))).map((w) => {
            const cut = (new RegExp('"' + w + '": \\{[^}]*"cut": "(\\w+)"').exec(looksW) || [])[1];
            return [w, cut && new RegExp('"' + cut + '": \\[').test(cutsW) ? cut : ''];
          });
          /* his, 12-15: "Cut out six of the characters and just stick with the main two.  Rename Nate to Player X …  Rename
             the female character Player Y"; 12-16: "Yes delete the other six characters" */
          const rosterNames = Object.fromEntries([...((/const PLAYABLE := \{([^}]*)\}/.exec(pmW) || [0, ''])[1]).matchAll(/"(\w+)": "([^"]+)"/g)].map((m) => [m[1], m[2]]));
          const sixRe = /(?<![a-z])(?:habsa|munawar|shohei|jameis|emery)(?![a-z])|"hana"|hello_hana/i;
          const sixLeft = GD_ALL.filter((n) => /\.(gd|txt|tscn|tres|cfg)$/.test(n)).filter((n) => sixRe.test(rd(n)));
          const cutKeys = [...cutsW.matchAll(/^\t"(\w+)": \[/gm)].map((m) => m[1]);
          ok(JSON.stringify(rosterNames) === JSON.stringify({ nate: 'Player X', natalie: 'Player Y' }) && dressed.every(([, c]) => c)
             && cutKeys.length > 0 && cutKeys.every((c) => dressed.some(([, d]) => d === c)) && sixLeft.length === 0
             && /var cut: Array = CUTS\.get\(str\(look\.get\("cut", ""\)\), \[\]\)/.test(dressF) && /_build_hair\(cut, /.test(dressF),
            '⭐ the main two to play, Player X and Player Y  (his 12-15), Player Y in her look and haircut; the other six are deleted, named nowhere in the game, and no haircut is left over for nobody  (his 12-16)',
            sixLeft.length ? 'still named in: ' + sixLeft.join(' ') : JSON.stringify(rosterNames) + ' · ' + dressed.map(([w, c]) => w + ' ' + (c || 'NO CUT')).join(' · ') + ' · cuts: ' + cutKeys.join(' '));
          /* his, 2026-10-26: "Natalie still gets called a "he" so let's correct that for the two female characters (i.e. when the
             weightlifting plates drop" */
          const pron = Object.fromEntries([...((/const PRONOUN := \{([^}]*)\}/.exec(pmW) || [0, ''])[1]).matchAll(/"(\w+)": "(\w+)"/g)].map((m) => [m[1], m[2]]));
          const sayL = fnGd(code(rd('lift.gd')), '_say');
          ok(playable.length > 0 && playable.every((w) => pron[w] === 'he' || pron[w] === 'she') && pron.natalie === 'she'
             && /var he: String = TownPlayerModel\.PRONOUN\.get\(GameState\.character, "he"\)/.test(sayL) && !/"He |"he |\bhe tires/.test(sayL),
            '⭐ the bench press says she for Player Y  (his): everyone you can play has a he or a she, and no line of the lift types one',
            playable.map((w) => w + ' ' + (pron[w] || 'NONE')).join(' · '));
          /* his, 2026-10-26: "let's default to having sound off during testing phase" */
          ok(/var sound_on: bool = false/.test(gsW) && /"sound": sound_on/.test(fnGd(gsW, 'save_state'))
             && /sound_on = bool\(d\.get\("sound", false\)\)/.test(fnGd(gsW, 'load_state')) && !/"sound_on"/.test(gsW)
             && /if now >= 0 and now != _program_sound:\s*\n\s*set_sound\(now == 1\)/.test(fnGd(gsW, '_follow_program_sound'))
             && /_follow_program_sound\(\)/.test(fnGd(gsW, '_tick')),
            '⭐ the game starts quiet while he tests  (his): kept under a new key so an older save is quiet too; in the desktop program its Sound row is the game\'s own switch, followed on a change only');
          /* ── the body on screen ── */
          ok(/_model = _make_model\(\)/.test(fnGd(plW, '_ready')) && /GameState\.character_changed\.connect\(_swap_model\.unbind\(1\)\)/.test(fnGd(plW, '_ready'))
             && /var m := TownPlayerModel\.make\(0, TownPlayerModel\.TILT, GameState\.character\)/.test(fnGd(plW, '_make_model'))
             && /if _model == null:\s*\n\s*return/.test(fnGd(plW, '_swap_model')),
            '⭐ the player wears whoever you play, and a change swaps the body where you stand  (not in the boat, which put its body away)');
          /* ── this device's ── */
          const pushW = gsW.slice(gsW.indexOf('func push_to_site'), gsW.indexOf('func pull_from_site'));
          ok(/"character": character/.test(fnGd(gsW, 'save_state'))
             && /character = str\(d\.get\("character", "nate"\)\)\s*\n\s*if not TownPlayerModel\.PLAYABLE\.has\(character\):\s*\n\s*character = "nate"/.test(fnGd(gsW, 'load_state'))
             && pushW.length > 0 && !/character/.test(pushW + fnGd(gsW, 'merge_in'))
             && /if who == character or not TownPlayerModel\.PLAYABLE\.has\(who\):\s*\n\s*return/.test(fnGd(gsW, 'set_character')),
            '⚠ who you play is this device\'s, like the mute: saved, checked on the way in, never pushed or merged');
          /* ── the cards ── */
          ok(/if not CharacterSelect\.asked and not is_fight\(\):\s*\n\s*CharacterSelect\.open\(self\)\.closed\.connect\(_story\)\s*\n\s*_story\(\)/.test(fnGd(znW, '_ready'))
             && /static var asked := false/.test(csW) && /asked = true/.test(fnGd(csW, '_ready')) && /add_to_group\("town_cover"\)/.test(fnGd(csW, '_ready')),
            '⭐ the cards come up at the start of the game  (his): once a session, at the first room that is not a fight, a cover the story waits under');
          const closeC = fnGd(csW, '_close');
          ok(closeC.indexOf('remove_from_group("town_cover")') >= 0 && closeC.indexOf('remove_from_group("town_cover")') < closeC.indexOf('closed.emit()')
             && /TownZone\.uncovered\(\)/.test(closeC),
            '⚠⚠ …out of the cover BEFORE they say they are shut: the story asks for a cover, and the cards are not freed yet',
            'otherwise the beat due as the cards close never plays');
          ok(/_who = _button\("Character", func\(\) -> void: _pick_character\(\)\)/.test(jrW)
             && /close\(\)\s*\n\s*CharacterSelect\.open\(get_tree\(\)\.current_scene\)/.test(fnGd(jrW, '_pick_character'))
             && /elif Pad\.hit\(event, Pad\.LEFT\):\s*\n\s*_pick_character\(\)/.test(fnGd(jrW, '_take')) && /elif _open:\s*get_viewport\(\)\.set_input_as_handled\(\)\s*_take\(event\)/.test(fnGd(jrW, '_input')),
            '⭐ …and again mid-game  (his): the Journal\'s Character button, or a pad\'s left button while it is open');
          const inC = fnGd(csW, '_take');
          ok(/get_viewport\(\)\.set_input_as_handled\(\)/.test(inC) && /_light\(_at - 1\)/.test(inC) && /_light\(_at \+ 1\)/.test(inC)
             && /_take\(event\)/.test(fnGd(csW, '_unhandled_key_input')) && /_take\(event\)/.test(fnGd(csW, '_unhandled_input')) && !/func _input\(/.test(csW)
             && /_at = clampi\(i, 0, _ids\.size\(\) - 1\)/.test(fnGd(csW, '_light')) && /b\.pressed\.connect\(_choose\.bind\(i\)\)/.test(csW),
            '⚠ …every key and pad press stops at the cards (unhandled, so Pad still hears a pad picked up), a stick held over cannot wrap, a tap on a card plays it');
          const layC = fnGd(csW, '_layout');
          ok(/for c in range\(1, n \+ 1\):/.test(layC) && /_cols = c/.test(layC) && /var row := i \/ _cols/.test(layC)
             && /elif event\.is_action_pressed\("ui_up"\) and _at >= _cols:\s*\n\s*_light\(_at - _cols\)/.test(inC)
             && /elif event\.is_action_pressed\("ui_down"\) and _at \+ _cols < _ids\.size\(\):\s*\n\s*_light\(_at \+ _cols\)/.test(inC),
            '⚠ …and the cards wrap into rows on a tall window (four in a row on a phone are a thumb wide), up and down moving a row, never off the end');
          /* ── the White Knight's two moods ── */
          const comeK = fnGd(knW, '_come'), kw = words('White Knight'), nr = tuneRange('knight_nate_every');
          ok(/_bro = GameState\.character == "nate" and _visits % tune\.knight_nate_every != tune\.knight_nate_every - 1/.test(comeK)
             && /var pick := Lines\.list\(WHO, "bro" if _bro else kind\)/.test(comeK)
             && /Lines\.list\(WHO, "bro_thanks" if _bro else "thanks"\)/.test(fnGd(knW, 'interact'))
             && (kw.bro || []).length >= 1 && (kw.bro_thanks || []).length >= 1 && (kw.talk || []).length >= 1,
            '⭐ the White Knight rescues Player Y every time, and mostly just comes over to bro down with Player X  (his)',
            (kw.bro || []).length + ' [bro] lines, ' + (kw.bro_thanks || []).length + ' [bro_thanks]');
          ok(nr && nr[0] >= 3 && tune('knight_nate_every') >= nr[0],
            '⛑ …and "mostly" is the slider\'s own low end: his rescue is one visit in ' + (nr ? nr[0] : '?') + ' at the most, never half of them',
            'knight_nate_every ' + (nr ? nr.join('..') : 'missing'));
          ok(/var tip := _m\([^)]*\) if _bro else _m\([^)]*\)/.test(fnGd(knW, '_draw')),
            '⭐ …subtle and still noticeable: come to say hi, his lance rests back on his shoulder');
          /* ── space: half as many things, and jellyfish ── */
          const thingsW = fnGd(spW, 'things'), loopAt = thingsW.indexOf('for i in rng.randi_range(0, per):');
          ok(loopAt >= 0 && thingsW.indexOf('if rng.randf() < JELLY:') > loopAt && /"kind": "j"/.test(thingsW)
             && num(spW, 'JELLY') > 0 && num(spW, 'JELLY') < 1 && /"j":\s*b = Jelly\.new\(\)/.test(fnGd(spW, 'bit')),
            '⭐ space has jellyfish  (his), some cells and not all, rolled after the things in their cell so a jellyfish never moves a piece');
          /* ⚠ A SCALE THICKENS A LINE: the bell may squeeze on the beat; the tentacles hang straight in the picture and the
             shader bends them by ADDING to each vertex, so every one keeps its distance off its line. */
          const jellyW = clsGd(spW, 'Jelly'), bendW = (/const BEND := """([\s\S]*?)"""/.exec(spW) || [])[1] || '';
          const scales = [...jellyW.matchAll(/^\s*([\w.]*)scale\b[^=\n]*=/gm)].map((m) => m[1]);
          ok(/rotation = cos\(u \* 0\.5\) \* 0\.3/.test(jellyW) && scales.length === 2 && scales.every((w) => w === '_bell.' || w === '_rim.')
             && /_part\(_paint_legs\)\.material = _legs/.test(jellyW) && /_part\(_paint_arms\)\.material = _arms/.test(jellyW)
             && /VERTEX\.x \+=/.test(bendW) && !/VERTEX\.[xy]? ?\*=/.test(bendW) && /TownZone\.glow\(\)/.test(jellyW)
             && /func move\(t: float\) -> void:/.test(jellyW) && !/\bTime\.|rand/.test(jellyW + bendW),
            '⚠ …each one turned, never scaled but for its bell (a scale thickens its tentacles), glowing, and moved only by the clock it is handed',
            'scaled: ' + (scales.join(', ') || 'nothing'));
        }

        /* ══ the woods: a full trail off the loop, and what is under his wheels there — 2026-10-23 ══ */
        /* his: "the park trail just goes around the park tables - it's way too small - can you make a full trail that cuts
           to a new screen?  There are trees and sticks in the way and some gravel in spots, and in general the
           rollerblading should be a lot slower than it is now" */
        {
          const twW = code(rd('town.gd')), plW = code(rd('player.gd')), tbW = code(rd('trail_bit.gd'));
          const jrW = code(rd('journal.gd'));
          const V = (s) => [...s.matchAll(/Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => [+m[1], +m[2]]);
          const block = (name) => (new RegExp('const ' + name + ' := \\[([\\s\\S]*?)\\n\\]').exec(twW) || [0, ''])[1];
          const T = V(block('TRAIL')), stem = V((/const TRAIL_STEM := \[([^\]]*)\]/.exec(twW) || [0, ''])[1]);
          const sticks = [...block('STICKS').matchAll(/\[Vector2\((-?[\d.]+), (-?[\d.]+)\), (-?[\d.]+), ([\d.]+)\]/g)].map((m) => ({ at: [+m[1], +m[2]], a: +m[3], len: +m[4] }));
          const gravel = [...block('GRAVEL').matchAll(/\[Vector2\((-?[\d.]+), (-?[\d.]+)\), (-?[\d.]+)\]/g)].map((m) => ({ at: [+m[1], +m[2]], a: +m[3] }));
          const trailW = +(/const TRAIL_W := ([\d.]+)/.exec(twW) || [])[1];
          /* trail_points(), redone: a closed Catmull-Rom curve through TRAIL, eight steps a span */
          const pts = [];
          for (let i = 0; i < T.length; i++) {
            const p0 = T[(i - 1 + T.length) % T.length], p1 = T[i], p2 = T[(i + 1) % T.length], p3 = T[(i + 2) % T.length];
            for (let s = 0; s < 8; s++) {
              const t = s / 8;
              pts.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
                + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)));
            }
          }
          if (pts.length) pts.push(pts[0]);
          const seg = (p, a, b) => { const ax = b[0] - a[0], ay = b[1] - a[1], L2 = ax * ax + ay * ay;
            const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ax + (p[1] - a[1]) * ay) / L2)) : 0;
            return { d: Math.hypot(p[0] - a[0] - ax * t, p[1] - a[1] - ay * t), ang: Math.atan2(ay, ax) }; };
          const near = (p, line) => { let best = { d: Infinity, ang: 0 };
            for (let i = 0; i + 1 < line.length; i++) { const r = seg(p, line[i], line[i + 1]); if (r.d < best.d) best = r; } return best; };
          const turn = (a, b) => { const d = Math.abs(((a - b) % Math.PI + Math.PI) % Math.PI); return Math.min(d, Math.PI - d); };
          /* ── a window of its own, off the road ── */
          const wr = (/"woods":\s*\n\s*return Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(fnGd(twW, 'region_rect')) || []).slice(1).map(Number);
          const roadsLit = [...fnGd(twW, '_roads').matchAll(/Rect2\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => m.slice(1).map(Number));
          const onRoad = (p) => roadsLit.some((r) => p[0] >= Math.min(r[0], r[0] + r[2]) && p[0] <= Math.max(r[0], r[0] + r[2]) && p[1] >= Math.min(r[1], r[1] + r[3]) && p[1] <= Math.max(r[1], r[1] + r[3]));
          const sqSeam = /\{ "to": "woods", "at": Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(twW);
          const back = /"woods": \[\s*\n\s*\{ "to": "square", "at": Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(twW);
          ok(wr.length === 4 && /for r in \[[^\]]*"woods"[^\]]*\]:/.test(fnGd(twW, 'region_of')) && sqSeam && back && +sqSeam[1] === +back[1]
             && stem.length >= 2 && onRoad(stem[0]) && +stem[0][0] === +sqSeam[1] && stem[stem.length - 1][1] < wr[1] + wr[3] - trailW
             && T.length >= 8 && T[0][0] === stem[stem.length - 1][0] && T[0][1] === stem[stem.length - 1][1],
            '⭐ a full trail that cuts to a new screen  (his): it leaves the road along the park\'s top, goes through the fence and on round the woods, a window of its own',
            pts.length ? Math.round(pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)) + ' round' : 'no trail');
          const out = pts.filter((p) => !(p[0] > wr[0] + 47 && p[0] < wr[0] + wr[2] - 47 && p[1] > wr[1] + 47 && p[1] < wr[1] + wr[3] - 47));
          ok(pts.length > 50 && out.length === 0, '…and the whole of it is inside the woods, clear of its fence',
            out.length ? out.length + ' points off it: ' + out.slice(0, 2).join(' ') : pts.length + ' points');
          const fenced = [...((/const FENCED := \[([\s\S]*?)\n\]/.exec(twW) || [0, ''])[1]).matchAll(/Rect2\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => m.slice(1).map(Number));
          const walls = fenced.filter((f) => wr.length && f[0] < wr[0] + wr[2] && wr[0] < f[0] + f[2] && f[1] < wr[1] + wr[3] && wr[1] < f[1] + f[3]);
          ok(walls.length === 0, '⚠ …and no fenced corner is left standing in it  (the north-west corner WAS the woods\' ground)', walls.join(' ') || 'none');
          /* ── what lies on it ── */
          const offS = sticks.filter((s) => { const r = near(s.at, pts); return r.d > 6 || turn(s.a, r.ang) < 0.9; });
          /* his, 2026-10-26: "take out the sticks in the park trail except for one.  Make the gravel even harder to roll
             through and teh same with grass and dirt." */
          ok(sticks.length === 1 && offS.length === 0 && sticks.every((s) => s.len > trailW),
            '⭐ one stick lies ACROSS the trail, longer than it is wide  (his "sticks in the way", then "except for one")',
            offS.length ? 'not across it: ' + offS.map((s) => s.at.join(',')).join(' ') : sticks.length + (sticks.length === 1 ? ' stick' : ' sticks'));
          const offG = gravel.filter((g) => { const r = near(g.at, pts); return r.d > 6 || turn(g.a, r.ang) > 0.5; });
          ok(gravel.length >= 3 && offG.length === 0, '⭐ …and gravel lies on it in spots, along it  (his)',
            offG.length ? 'not on it: ' + offG.map((g) => g.at.join(',')).join(' ') : gravel.length + ' patches');
          const tb = fnGd(twW, '_furnish_trees');
          /* ⚠ THE SECOND LIST: code() strips the comment that names it */
          const woods = V(tb.slice(tb.indexOf('for at in [', tb.indexOf('for at in [') + 1)));
          const inWay = woods.filter((p) => near(p, pts).d < trailW / 2);
          const close = woods.filter((p) => { const d = near(p, pts).d; return d >= trailW / 2 && d < trailW / 2 + 22; });
          ok(woods.length >= 40 && inWay.length === 3 && close.length === 0,
            '⭐ …and three trees stand IN the trail  (his "trees in the way"); every other trunk keeps well off it',
            woods.length + ' trees in the woods, ' + inWay.length + ' in the trail' + (close.length ? ', crowding it: ' + close.join(' ') : ''));
          /* ── what they do to his wheels ── */
          const phys = fnGd(plW, '_physics_process');
          ok(/if skate and rolling and _jump < 0\.0 and _stumble <= 0\.0 and _trips\(was\):\s*\n\s*_trip\(\)/.test(phys)
             && /func _trip\(\) -> void:\s*\n\s*velocity = Vector2\.ZERO\s*\n\s*_stumble = STUMBLE_SECS/.test(plW)
             && /_skate_push = dir\.length_squared\(\) > 0\.001 and _stumble <= 0\.0/.test(phys)
             && /return Geometry2D\.segment_intersects_segment\(a, b, position - half, position \+ half\) != null/.test(fnGd(tbW, 'trips'))
             && /add_to_group\("skate_ground"\)/.test(tbW),
            '⭐ on skates a stick stops him dead unless he is in the air: a jump clears it, and he cannot push until he has found his feet');
          const walkBranch = phys.slice(phys.indexOf('\telse:\n\t\t_skate_push = false'), phys.indexOf('var was := global_position'));
          const grR = tuneRange('skate_gravel');
          ok(phys.indexOf('var drag := _ground()') > phys.indexOf('if skate:') && !/_ground\(\)|drag/.test(walkBranch)
             && /var rate := speed \* tune\.skate_push \* _delta \/ \(drag if spd > want else 1\.0\)/.test(phys)
             && /speed \* tune\.skate_coast \/ drag \* _delta/.test(phys) && /return tune\.skate_gravel if /.test(fnGd(tbW, 'drag_at'))
             && !!grR && grR[0] > 0 && grR[1] < 0.35,
            '⭐ …and gravel drags at his wheels, grinding him down at once, "even harder" than the 0.35 it was (his); on foot he walks straight over both',
            'gravel leaves him ' + tune('skate_gravel') + ' of his speed, its slider ' + (grR || []).join(' to '));
          const fdT = fnGd(twW, 'floor_drag'), gsR = tuneRange('skate_grass'), dtR = tuneRange('skate_dirt');
          const pkW = code(rd('park.gd')), dpW = code(rd('depths.gd'));
          ok(/func floor_drag\(_p: Vector2\) -> float:\s*\n\s*return 1\.0/.test(code(rd('zone.gd')))
             && /var z := get_parent\(\) as TownZone\s*\n\s*var d := z\.floor_drag\(global_position\) if z != null else 1\.0/.test(fnGd(plW, '_ground'))
             && /var grass := LAWN\.has_point\(p\) or SHORE\.has_point\(p\)/.test(fdT) && /FOREST\.has_point\(p\)/.test(fdT)
             && /return Tuning\.now\(\)\.skate_grass if grass else Tuning\.now\(\)\.skate_dirt/.test(fdT)
             && /return Tuning\.now\(\)\.skate_grass/.test(fnGd(pkW, 'floor_drag'))
             && /return Tuning\.now\(\)\.skate_dirt if _floor\(\)\.has_point\(p\) else 1\.0/.test(fnGd(dpW, 'floor_drag'))
             && !!gsR && !!dtR && gsR[0] > 0 && gsR[1] < 1 && dtR[0] > 0 && dtR[1] < 1,
            '⭐ grass and dirt drag at his wheels too  (his): the park lawn, the shore and the Park Tables\' lawn on skate_grass, the woods\' floor and the pit head\'s on skate_dirt',
            'grass leaves him ' + tune('skate_grass') + ', dirt ' + tune('skate_dirt') + '; sliders ' + (gsR || []).join(' to ') + ' and ' + (dtR || []).join(' to '));
          ok(/for r in _roads\(\):\s*\n\s*if \(r as Rect2\)\.abs\(\)\.has_point\(p\):\s*\n\s*return 1\.0/.test(fdT) && /if _deck\(\)\.has_point\(p\):\s*\n\s*return 1\.0/.test(fdT)
             && /\[PackedVector2Array\(TRAIL_STEM\), TRAIL_W \* 0\.5 \+ 3\.0\]/.test(fdT)
             && /\[trail_points\(\), TRAIL_W \* 0\.5 \+ 3\.0\]/.test(fdT) && /for path in paths\(\):/.test(fnGd(pkW, 'floor_drag'))
             && /for path in Pavilion\.paths\(\):\s*\n\s*draw_rect\(path, Pavilion\.PAVE\)/.test(pkW),
            '⚠ …and a way rolls clean where it crosses them: the roads, the dock, the trail and the Park Tables\' paths  (painted and rolled off one list)');
          /* ── the map ── */
          ok(/TownMap\.trails = \[PackedVector2Array\(TRAIL_STEM\), trail_points\(\)\]/.test(fnGd(twW, '_furnish'))
             && /\{ "rect": FOREST, "color": NEEDLES \}/.test(fnGd(twW, '_furnish')) && /for t in TownMap\.trails:/.test(fnGd(jrW, '_paint_map')),
            '…and the Journal\'s map shows the woods and the trail');
          const needles = (/const NEEDLES := Color\("([0-9a-fA-F]{6})"\)/.exec(twW) || [0, '000000'])[1];
          const [nr, ng] = [parseInt(needles.slice(0, 2), 16), parseInt(needles.slice(2, 4), 16)];
          ok(ng <= nr, '⚠ …and the woods\' floor is needles, not grass: green stays the lawn\'s and the shore\'s', '#' + needles);
        }

        /* ══ nobody in town is your twin — 2026-10-11 ══ */
        /* his, 2026-09-20: "fine if everyone looks the same for now" · 2026-10-11: "play the skeptic on checker town, fix the worst thing you can find … This will be a game I'll eventually want to preview and sell on Steam, so think big." */
        {
          const ppl = code(rd('people_sheet.gd')), npcP = code(rd('npc.gd')), chP = code(rd('challenger.gd'));
          const parkP = code(rd('park.gd')), cbP = code(rd('chessboard.gd')), plP = code(rd('player.gd'));
          const zlib = require('zlib');
          const tbl = (src, name) => Object.fromEntries([...((new RegExp('const ' + name + ' := \\{([\\s\\S]*?)\\}').exec(src) || [0, ''])[1])
            .matchAll(/"([^"]+)": "([0-9a-fA-F]{6})"/g)].map((m) => [m[1], m[2].toLowerCase()]));
          const AURA = tbl(ppl, 'AURA'), OWN = tbl(ppl, 'OWN');

          /* ── a bench seat wears the color you win from it on the site ── */
          const ptHtml = fs.readFileSync(path.join(ROOT, 'games/park-tables/index.html'), 'utf8');
          const prof = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8');
          const siteAura = Object.fromEntries([...ptHtml.matchAll(/^\s{4}(\w+):\s*\{ name: '[^']*',[^\n]*?aura: '(\w+)'/gm)].map((m) => [m[1], m[2]]));
          const siteHex = Object.fromEntries([...((/var AURAS = \{([\s\S]*?)\};/.exec(prof) || [0, ''])[1])
            .matchAll(/(\w+):\s*'#([0-9a-fA-F]{6})'/g)].map((m) => [m[1], m[2].toLowerCase()]));
          const offSite = Object.keys(AURA).filter((k) => !siteAura[k] || siteHex[siteAura[k]] !== AURA[k]);
          const benchPeople = [...parkP.matchAll(/\{ "key": "([a-z]+)",\s*"who": "([^"]+)"/g)].map((m) => [m[1], m[2]])
            .filter(([, who]) => !new RegExp('"' + who + '":\\s+\\[Color').test(dg));
          const bare = benchPeople.filter(([k]) => !AURA[k]).map(([k]) => k);
          ok(Object.keys(AURA).length >= 7 && offSite.length === 0 && benchPeople.length >= 6 && bare.length === 0 && !!AURA.ceo,
            '⭐ everybody with a seat on the bench wears the color you win from them on the site',
            offSite.length || bare.length ? 'not the site\'s: ' + offSite.join(' ') + '  no row: ' + bare.join(' ')
              : Object.keys(AURA).map((k) => k + ' ' + siteAura[k]).join(' · '));

          /* ── RE-DERIVED: every look, worked out again here, and no two of them mixable ── */
          const salt = (s) => { let h = 7; for (const ch of s) h = (h * 31 + ch.codePointAt(0)) % 100003; return h; };
          const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
          const fromHsv = (h, s, v) => {
            const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
            return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6];
          };
          const lookFn = fnGd(ppl, 'look_of');
          const hueFn = /Color\.from_hsv\(float\(_salt\(who\) % 360\) \/ 360\.0, ([\d.]+), ([\d.]+)\)/.exec(lookFn);
          const shirtOf = (who, key) => AURA[key] ? rgb(AURA[key]) : OWN[who] ? rgb(OWN[who])
            : hueFn ? fromHsv((salt(who) % 360) / 360, +hueFn[1], +hueFn[2]) : [0, 0, 0];
          const cast = benchPeople.map(([k, who]) => [who, k]).concat([['The CEO', 'ceo']], Object.keys(OWN).map((w) => [w, '']));
          const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          const NAVY = (/uniform vec3 shirt = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(ppl) || []).slice(1).map(Number);
          let closest = 9, pair = '';
          const twins = [];
          cast.forEach(([a, ka], i) => cast.slice(0, i).forEach(([b, kb]) => {
            const d = dist(shirtOf(a, ka), shirtOf(b, kb));
            if (d === 0) { twins.push(a + '=' + b); return; }
            if (d < closest) { closest = d; pair = a + ' / ' + b; }
          }));
          const likeHim = cast.concat([['Somebody New', '']]).filter(([w, k]) => dist(shirtOf(w, k), NAVY) < 0.3).map(([w]) => w);
          ok(cast.length >= 11 && hueFn && NAVY.length === 3 && closest >= 0.18 && likeHim.length === 0
             && twins.join(' ') === 'Puzzle Champ=The CEO',
            '⭐⭐ NOBODY IS YOUR TWIN: eleven named people, no two shirts you could mix up, and nobody\'s is his navy',
            likeHim.length ? 'too like his: ' + likeHim.join(' ') : 'closest ' + closest.toFixed(2) + ' (' + pair + '); the CEO and the Champ share gold and never a room'
              + (twins.length !== 1 ? '  ⚠ same shirt: ' + twins.join(' ') : ''));
          ok(/\n\tif set\.has\("shirt"\):[^\n]*\n[^\n]*\n\telif AURA\.has\(key\):[^\n]*\n[^\n]*\n\telif OWN\.has\(who\):/.test(lookFn)
             && /const LOOKS := \{/.test(ppl) && !/\bhash\(/.test(lookFn + fnGd(ppl, '_salt')) && !/rand/.test(lookFn),
            '…and a look is worked out from the NAME: his own row first, then the bench, then their own color, then a hue of their own',
            '⚠ never rolled and never hash(): Robert in the Academy is Robert at his table, and this file works it out again');

          /* ── the shader's three bands, held to the pixels of the sheet it dresses ── */
          const readPng = (file) => {
            const b = fs.readFileSync(file);
            let at = 8, w = 0, h = 0, type = -1, depth = 0, lace = 0;
            const idat = [];
            while (at < b.length) {
              const len = b.readUInt32BE(at), name = b.toString('ascii', at + 4, at + 8);
              if (name === 'IHDR') { w = b.readUInt32BE(at + 8); h = b.readUInt32BE(at + 12); depth = b[at + 16]; type = b[at + 17]; lace = b[at + 20]; }
              if (name === 'IDAT') idat.push(b.subarray(at + 8, at + 8 + len));
              at += 12 + len;
            }
            const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
            if (!bpp || depth !== 8 || lace !== 0) return null;
            const raw = zlib.inflateSync(Buffer.concat(idat)), line = w * bpp, out = Buffer.alloc(w * h * bpp);
            for (let y = 0; y < h; y++) {
              const f = raw[y * (line + 1)], src = y * (line + 1) + 1, dst = y * line;
              for (let x = 0; x < line; x++) {
                const a = x >= bpp ? out[dst + x - bpp] : 0, up = y ? out[dst + x - line] : 0, ul = y && x >= bpp ? out[dst + x - line - bpp] : 0;
                const pa = Math.abs(up - ul), pb = Math.abs(a - ul), pc = Math.abs(a + up - 2 * ul);
                const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? up : f === 3 ? (a + up) >> 1 : (pa <= pb && pa <= pc ? a : pb <= pc ? up : ul);
                out[dst + x] = (raw[src + x] + pred) & 255;
              }
            }
            return { w, h, bpp, px: out };
          };
          const dressSrc = (/const DRESS := """([\s\S]*?)"""/.exec(rd('people_sheet.gd')) || [0, ''])[1];
          const band = [
            /if \(k\.x > ([\d.]+) && k\.x < ([\d.]+) && k\.y > ([\d.]+)\) \{\s*\n\s*c = shirt \*/.exec(dressSrc),
            /else if \(k\.x > ([\d.]+) && k\.x < ([\d.]+) && k\.y > ([\d.]+)\) \{\s*\n\s*c = hair \*/.exec(dressSrc),
            /else if \(k\.y < ([\d.]+) && k\.z < ([\d.]+)\) \{\s*\n\s*c = cap \*/.exec(dressSrc),
          ];
          const sheetPng = fs.existsSync(GDF('people_idle.png')) ? readPng(GDF('people_idle.png')) : null;
          const share = { shirt: 0, hair: 0, cap: 0, skin: 0, n: 0 };
          if (sheetPng && sheetPng.bpp === 4 && band.every(Boolean)) {
            const p = sheetPng.px;
            for (let i = 0; i < p.length; i += 4) {
              if (p[i + 3] < 128) continue;
              share.n++;
              const r = p[i] / 255, g = p[i + 1] / 255, bl = p[i + 2] / 255, v = Math.max(r, g, bl), d = v - Math.min(r, g, bl);
              const s = v ? d / v : 0;
              let hh = 0;
              if (d) hh = (v === r ? ((g - bl) / d + 6) % 6 : v === g ? (bl - r) / d + 2 : (r - g) / d + 4) / 6;
              if (hh > +band[0][1] && hh < +band[0][2] && s > +band[0][3]) share.shirt++;
              else if (hh > +band[1][1] && hh < +band[1][2] && s > +band[1][3]) share.hair++;
              else if (s < +band[2][1] && v < +band[2][2]) share.cap++;
              else if ((hh < 0.10 || hh > 0.93) && v >= 0.34) share.skin++;
            }
          }
          const pct = (k) => share.n ? 100 * share[k] / share.n : 0;
          ok(sheetPng && share.n > 50000 && pct('shirt') >= 25 && pct('hair') >= 3 && pct('cap') >= 15 && pct('skin') >= 8,
            '⚠⚠ DRESS finds his shirt, his hair and his cap in the sheet as it is baked today',
            sheetPng ? 'shirt ' + pct('shirt').toFixed(1) + '% · hair ' + pct('hair').toFixed(1) + '% · cap and boots ' + pct('cap').toFixed(1)
              + '% · skin left alone ' + pct('skin').toFixed(1) + '%   ⚠ repaint nate.glb and these three bands must be measured again'
              : 'people_idle.png could not be read as an 8-bit RGBA PNG');
          ok(!/texture\(\s*TEXTURE/.test(dressSrc) && /varying vec4 tint;/.test(dressSrc) && /void vertex\(\) \{\s*\n\s*tint = COLOR;/.test(dressSrc)
             && /vec3 texel = COLOR\.rgb \/ max\(tint\.rgb, vec3\(0\.0001\)\);/.test(dressSrc) && /COLOR\.rgb = c \* tint\.rgb;/.test(dressSrc),
            '⚠⚠ …and it reads the picture by dividing the modulate back out, never by sampling again',
            'a name, a shadow or a table drawn by the same node is plain white to it, and is left alone');
          const capM = /var cap := Color\.from_hsv\(shirt\.h, clampf\(shirt\.s \+ [\d.]+, [\d.]+, [\d.]+\), ([\d.]+)\)/.exec(lookFn);
          const lightCaps = [...((/const LOOKS := \{([\s\S]*?)\n\}/.exec(ppl) || [0, ''])[1]).matchAll(/"cap": "([0-9a-fA-F]{6})"/g)]
            .filter((m) => Math.max(...rgb(m[1])) > 0.5).map((m) => m[1]);
          ok(capM && +capM[1] <= 0.5 && lightCaps.length === 0,
            '⚠ every cap is a DEEP shade — the band that finds a cap finds an eye too, and a light cap is two light eyes',
            lightCaps.join(' ') || 'value ' + (capM ? capM[1] : '?'));
          const wideM = /const WIDE := Vector2\(([\d.]+), ([\d.]+)\)/.exec(ppl), tallM = /const TALL := Vector2\(([\d.]+), ([\d.]+)\)/.exec(ppl);
          const spans = wideM && tallM ? [+wideM[1], +wideM[1] + 4 * +wideM[2], +tallM[1], +tallM[1] + 4 * +tallM[2]] : [];
          ok(spans.length === 4 && spans.every((x) => x >= 0.93 && x <= 1.08) && spans[1] - spans[0] >= 0.08 && spans[3] - spans[2] >= 0.08
             && /float\(b % 5\) \* WIDE\.y/.test(lookFn) && /float\(\(b \/ 7\) % 5\) \* TALL\.y/.test(lookFn),
            '…and a build is within eight in a hundred of his, five steps wide and five tall',
            spans.map((x) => x.toFixed(2)).join(' '));

          /* ── everybody who wears the model is dressed, once, in one place ── */
          ok(/\n\tif wears_model\(\):\s*\n\s*var look := TownPeople\.dress\(self, who, bench_key\(\)\)\s*\n\s*body_color = look\["shirt"\]\s*\n\s*_build = look\["build"\]/.test(fnGd(npcP, '_ready_extra'))
             && /func bench_key\(\) -> String:\s*\n\s*return ""/.test(npcP) && /func bench_key\(\) -> String:\s*\n\s*return key/.test(chP)
             && /TownPlayerModel\.TALL \* _build\.y\) if wears_model\(\)/.test(fnGd(npcP, '_top'))
             && /TownPeople\.draw_person\(self, Vector2\(0\.0, TownPlayer\.FEET\), _facing, _phase01, _walking, 18\.75, _build\)/.test(npcP),
            '⭐ a person is dressed as they arrive: their shirt is the color they speak in, and the nameplate sits over THEIR head');
          ok(/if not _animal:\s*\n\s*_build = TownPeople\.dress\(self, who, key\)\["build"\]/.test(parkP)
             && /TownPeople\.draw_person\(self, Vector2\(0\.0, SEAT_FEET\), Vector2\.DOWN, _phase01, false, 18\.75, _build\)/.test(parkP)
             && /var look := TownPeople\.dress\(self, "Murphy", ""\)\s*\n\s*_build = look\["build"\]\s*\n\s*ink = look\["shirt"\]/.test(cbP)
             && /TownPeople\.draw_person\(self, Vector2\.ZERO, _facing\(\), _phase, false, 18\.75, _build\)/.test(cbP),
            '…the six at the tables and Murphy at the nightmare\'s board the same way, in the same clothes');
          /* ⚠ A DOG'S IS ITS COAT (dog.gd), and that one assignment is the only other one there may be. */
          const byHand = GD_LIST.filter((f) => f.endsWith('.gd') && f !== 'npc.gd' && f !== 'dog.gd')
            .filter((f) => /\.body_color = /.test(code(rd(f))));
          ok(byHand.length === 0 && !/TownPeople\.dress/.test(plP + dg)
             && (dg.match(/\.body_color = /g) || []).length === 1 && /dog\.body_color = coat\[0\]/.test(dg),
            '⚠⚠ ONE SOURCE: nobody sets a person\'s color by hand, and neither you nor a dog is dressed by it',
            byHand.join(' ') || 'six hand-set colors retired into TownPeople; a dog\'s is its coat');
          const dressFn = fnGd(ppl, 'dress');
          ok(/if not _worn\.has\(who\):/.test(dressFn) && /ci\.material = _worn\[who\]/.test(dressFn)
             && /static var _worn: Dictionary = \{\}/.test(ppl) && !/modulate|apply_tint/.test(dressFn)
             && /Rect2\(feet \+ \(r\.position - feet\) \* build, r\.size \* build\)/.test(fnGd(ppl, 'draw_person'))
             && /Vector2\(build\.x, 0\.34\)/.test(fnGd(ppl, 'draw_person')),
            '⭐ still ONE sheet: one material a person for the session, the figure and its shadow grown from the heels',
            'not `modulate` and not apply_tint — white under the key light times a color is that color flat');
        }

        /* ══ a board each · the pieces change when you check back in · Milo — 2026-10-10 ══ */
        /* his: "please continue.  And then, when you check back in to checker town it would be cool if some of the pieces changed.  Make three boards, one for each dog.  Crockett's has pieces all over the place.  Change that dog's name to Milo.  Instead of one eye with black fur around it make it both. Keep the coat white with black spots." */
        {
          const gsM = code(rd('game_state.gd')), pkM = code(rd('park.gd')), bvM = code(rd('board_view.gd'));
          const hbM = hm.slice(hm.indexOf('class HomeBoard extends Interactable:'));
          const CM = require('../assets/js/pjcc-chess.js');
          const SYSM = require('../assets/js/pjcc-systems.js');
          const fnInM = (src, name) => {
            const a = src.indexOf('\tfunc ' + name + '(');
            if (a < 0) return '';
            const rest = src.slice(a + 1);
            const b = rest.search(/\n\t(?:static )?func |\n\S/);
            return b < 0 ? rest : rest.slice(0, b);
          };
          const v2M = (src, n) => {
            const h = layoutAt(src, n); if (h) return h;
            const m = new RegExp('const ' + n + ' := Vector2\\((-?[\\d.]+), (-?[\\d.]+)\\)').exec(src);
            return m ? { x: +m[1], y: +m[2] } : null;
          };

          /* ── the name ── */
          const stale = GD_LIST.filter((f) => f.endsWith('.gd'))
            .filter((f) => /"[^"\n]*\bCrockett\b[^"\n]*"/.test(code(rd(f)).replace(/const RENAMED := \{[^}]*\}/, '')));
          ok(stale.length === 0 && /"Milo": \{ "key": "crockett", "elo": 750/.test(dg) && !/"key": "milo"/.test(dg + gsM + pkM),
            '⛑ he is MILO: nothing the game can show says Crockett, and his bench key did not move',
            stale.length ? 'still "Crockett" in: ' + stale.join(' ') : 'the site\'s seat, his square and every stamp are kept by `crockett`');
          ok(/\{ "p": "p", "who": "Milo",\s+"key": "crockett",/.test(gsM) && /"say": "Milo stands on his square/.test(gsM)
             && /\{ "key": "crockett", "who": "Milo", "elo": 750,\s+"piece": "n", "ms": 160 \}/.test(pkM)
             && /_lane_dog\("Milo", /.test(tw) && /_lodger\("Milo", where\("MiloBed", MILO_BED_AT\)\)/.test(hm),
            '…on his square, on his rung, on the lane and on his own cushion');
          /* his, 2026-10-26: "Rename Nate NPC to Jay." The site renamed him too; the key `nate` stays everywhere. */
          ok(/\{ "p": "p", "who": "Jay",\s+"key": "nate",/.test(gsM) && /\{ "key": "nate",\s+"who": "Jay",/.test(pkM)
             && /_add_challenger\("Jay", "nate", /.test(tw) && fs.existsSync(path.join(GD, 'people', 'lines', 'jay.txt'))
             && !fs.existsSync(path.join(GD, 'people', 'lines', 'nate.txt')) && !/"key": "jay"/.test(gsM + pkM),
            '⭐ the Nate at the sea is JAY  (his): his square, his seat, his place by the sea and his words, and his key did not move');
          ok(/const RENAMED := \{ "Crockett": "Milo", "Nate": "Jay" \}/.test(gsM)
             && /by_name\[now\] = maxi\(int\(by_name\.get\(now, 0\)\), int\(by_name\[was\]\)\)\s*\n\s*by_name\.erase\(was\)/.test(fnGd(gsM, '_renamed'))
             && /hearts = d\.get\("hearts", \{\}\)\s*\n\s*_renamed\(people\.hearts\)/.test(fnGd(gsM, 'load_state'))
             && /var theirs: Dictionary = \(d\.get\("hearts", \{\}\) as Dictionary\)\.duplicate\(\)\s*\n\s*_renamed\(theirs\)\s*\n\s*for k in theirs:/.test(fnGd(gsM, 'merge_in')),
            '⛑⛑ the hearts he had as Crockett are Milo\'s, and Nate\'s are Jay\'s — from the file on this device AND from the account',
            'hearts are kept by NAME; the account\'s copy still says Crockett, and is read, never rewritten in place');

          /* ── his coat ── */
          const coatM = /"Milo":\s+\[Color\("([0-9a-f]{6})"\), Color\("([0-9a-f]{6})"\), Color\("[0-9a-f]{6}"\), (true|false)\]/.exec(dg);
          const lum = (hex) => (0.2126 * parseInt(hex.slice(0, 2), 16) + 0.7152 * parseInt(hex.slice(2, 4), 16)
            + 0.0722 * parseInt(hex.slice(4, 6), 16)) / 255;
          const pfM = fnGd(dg, 'paint_front'), pM = fnGd(dg, 'paint');
          ok(coatM && lum(coatM[1]) > 0.85 && lum(coatM[2]) < 0.15 && coatM[3] === 'true'
             && /12\.5, body\)[^\n]*\n\s*if c\[3\]:\s*\n(?:\s*ci\.draw_circle\(Vector2\(-?[\d.]+, -?[\d.]+\), [\d.]+, edge\)[^\n]*\n){2,}/.test(pfM),
            '⭐ his coat is still white with black spots', coatM ? coatM[1] + ' with ' + coatM[2] : 'no coat');
          const patch = /if c\[3\]:\s*\n\s*for sx in \[-1\.0, 1\.0\]:\s*\n\s*ci\.draw_circle\(Vector2\(sx \* ([\d.]+), (-?[\d.]+)\), ([\d.]+), edge\)/.exec(pfM);
          const eyeM = /var eye := Vector2\(sx \* ([\d.]+), (-?[\d.]+)\)\s*\n\s*ci\.draw_circle\(eye, ([\d.]+), Color/.exec(pfM);
          ok(patch && eyeM && patch[1] === eyeM[1] && patch[2] === eyeM[2] && +patch[3] >= +eyeM[3] + 1.5
             && pfM.indexOf(patch[0]) < pfM.indexOf(eyeM[0]),
            '⭐⭐ black fur round BOTH his eyes: a patch a side, where the eye is, wider than the eye and under it',
            patch && eyeM ? 'r ' + patch[3] + ' round an eye of r ' + eyeM[3] : 'not found');
          const dot = /ci\.draw_circle\(Vector2\(([\d.]+), (-?[\d.]+) \+ y\), ([\d.]+), edge\)/.exec(pM);
          const prof = /if c\[3\]:\s*\n\s*for s in \[((?:Vector3\([^)]*\)(?:, )?)+)\]:\s*\n\s*ci\.draw_circle\(Vector2\(s\.x, s\.y \+ y\), s\.z, edge\)\s*\n\s*ci\.draw_circle\(Vector2\(([\d.]+), (-?[\d.]+) \+ y\), ([\d.]+), edge\)\s*\n\s*ci\.draw_circle\(Vector2\(([\d.]+), (-?[\d.]+) \+ y\), ([\d.]+), body\)/.exec(pM);
          ok(prof && dot && prof[2] === dot[1] && prof[3] === dot[2] && +prof[4] > +dot[3] + 1
             && prof[5] === dot[1] && prof[6] === dot[2] && +prof[7] < +dot[3] && (prof[1].match(/Vector3/g) || []).length >= 2,
            '…in profile the patch goes round the one dot that is his eye at that size, with two spots still on his side',
            'a patch of its own between the ear and that dot was one blot');
          ok(/var eye: Color = edge\s*\n\s*if c\[3\]:\s*\n\s*ci\.draw_circle\(Vector2\(3\.0, -2\.0\), [\d.]+, edge\)\s*\n\s*eye = body/.test(fnGd(dg, 'paint_sitting'))
             && /ci\.draw_circle\(Vector2\(3\.0, -2\.0\), 1\.4, eye\)/.test(fnGd(dg, 'paint_sitting'))
             && /ci\.draw_arc\(Vector2\(-8\.5, 8\.5\), 2\.1, 0\.2, PI - 0\.2, 6, body if c\[3\] else edge, 1\.2\)/.test(fnGd(dg, 'paint_curled')),
            '⚠ …and on a patch the eye is drawn LIGHT, sitting up and asleep',
            'the coat\'s own dark eye on dark fur is no eye at all');

          /* ── a board each ── */
          const miloB = v2M(hm, 'MILO_BOARD_AT'), argusB = v2M(hm, 'ARGUS_BOARD_AT');
          const lowSc = +(/low\.scale = Vector2\(([\d.]+), ([\d.]+)\)/.exec(hm) || [0, 0])[1];
          const lowR = +(/low\.radius = ([\d.]+)/.exec(hm) || [0, 0])[1];
          const beds = { Princess: v2M(hm, 'DOG_BED_AT'), Milo: v2M(hm, 'MILO_BED_AT'), Argus: v2M(hm, 'ARGUS_BED_AT') };
          ok(/for spot in \[\[where\("MiloBoard", MILO_BOARD_AT\), "Milo"\], \[where\("ArgusBoard", ARGUS_BOARD_AT\), "Argus"\]\]:\s*\n\s*var low := HomeBoard\.new\(\)\s*\n\s*low\.dog = spot\[1\]/.test(hm)
             && /var dog := "Princess"/.test(hbM) && (fnGd(hm, '_furnish_dogs').match(/HomeBoard\.new\(\)/g) || []).length === 2
             && !/_solid\(low/.test(hm) && /prompt_text = "%s's board" % dog/.test(fnInM(hbM, '_ready_extra')),
            '⭐ three boards, one for each dog: hers on the table, theirs on the floor and never a wall',
            'in a room this size a solid thing you cannot see the edges of is a wall nobody can report');
          ok(/\n\t\t\t_shape\.position = Vector2\(0\.0, -24\.0\)/.test(fnInM(hbM, '_ready_extra')) && lowR >= 23 * Math.SQRT2 && lowR <= 46,
            '⚠ a floor board is used from any side: its reach is round the MIDDLE of it and takes in every corner',
            'left at its foot, somebody standing on the far half of the board was out of reach of it');
          const lows = miloB && argusB && lowSc && beds.Princess && beds.Milo && beds.Argus ? [['Milo', miloB], ['Argus', argusB]] : [];
          const picM = (p) => ({ x: p.x - 23 * lowSc, y: p.y - 47 * lowSc, w: 46 * lowSc, h: 46 * lowSc });
          const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          const strays = lows.filter(([who, p]) => {
            const mid = { x: p.x, y: p.y - 24 * lowSc };
            const by = Object.keys(beds).sort((a, b) => Math.hypot(beds[a].x - mid.x, beds[a].y - mid.y)
              - Math.hypot(beds[b].x - mid.x, beds[b].y - mid.y))[0];
            const r = picM(p);
            return by !== who || [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].some(([x, y]) => ell(x, y) > 0.95);
          }).map(([who]) => who);
          ok(lows.length === 2 && strays.length === 0,
            '…each by its own dog\'s cushion and nobody else\'s, every corner of it on the round floor', strays.join(' ') || 'Milo · Argus');
          /* ⚠⚠ RE-DERIVED: the gold mark is R round, speech_top() above where the board stands. */
          const topM = +(/func speech_top\(\) -> float:\s*\n\s*return (-?[\d.]+) \* scale\.y/.exec(hbM) || [0, 0])[1];
          const markR = num(code(rd('notice.gd')), 'R');
          const fp = num(hm, 'FLOOR_PIECE');
          const rowM2 = /_floor_piece\(where\("ArgusBed", ARGUS_BED_AT\) \+ Vector2\((-?[\d.]+) \+ ([\d.]+) \* float\(i\), (-?[\d.]+)\)/.exec(hm);
          const rowN2 = ((/const ROW := "(\w+)"/.exec(hm) || [0, ''])[1]).length;
          const rowBox = rowM2 && beds.Argus ? { x: beds.Argus.x + +rowM2[1] - fp / 2, y: beds.Argus.y + +rowM2[3] - fp / 2,
            w: +rowM2[2] * (rowN2 - 1) + fp, h: fp } : null;
          const solids = [];
          for (const m of hm.matchAll(/_solid\((\w+), Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)\)/g)) {
            const want = new RegExp(m[1] + '\\.position = (?:where\\("\\w+", )?([A-Z_]+)').exec(hm);
            const at = want && v2M(hm, want[1]);
            const sc = +(new RegExp(m[1] + '\\.scale = Vector2\\(([\\d.]+),').exec(hm) || [0, 1])[1];
            if (at) solids.push({ x: at.x + +m[2] * sc, y: at.y + +m[3] * sc, w: +m[4] * sc, h: +m[5] * sc });
          }
          /* a cushion, and a dog sitting up on it */
          const seats = Object.keys(beds).filter((k) => beds[k]).map((k) => ({ x: beds[k].x - 40, y: beds[k].y - 50, w: 80, h: 70 }));
          const sat = lows.filter(([, p]) => {
            const mark = { x: p.x - markR, y: p.y + topM * lowSc - markR, w: markR * 2, h: markR * 2 };
            return seats.concat(solids, rowBox ? [rowBox] : []).some((bx) => hit(mark, bx) || hit(picM(p), bx));
          }).map(([who]) => who);
          ok(topM < 0 && markR > 0 && rowBox && solids.length >= 4 && lows.length === 2 && sat.length === 0 && !hit(picM(miloB), picM(argusB)),
            '⚠⚠ …and neither board nor its gold mark lands on a cushion, a dog sitting on one, the furniture or Argus\'s row',
            sat.length ? sat.join(' ') : 'straight below his cushion, Milo\'s mark was drawn on Milo: seen in the first screenshot');

          /* ── what you walk in on ── */
          const TM = num(hm, 'TURN_MINUTES');
          ok(TM >= 30 && TM <= 360 && 1440 % TM === 0
             && /return TownClock\.day_of_year\(\) \* \(1440 \/ TURN_MINUTES\) \+ TownClock\.minute_of_day\(\) \/ TURN_MINUTES/.test(fnGd(hm, 'turn'))
             && /static var now: int = 0/.test(hm) && (hm.match(/\bturn\(\)/g) || []).length === 2
             && /\n\tnow = turn\(\)\n/.test(fnGd(hm, 'arrive')),
            '⭐ when you check back in the pieces have changed: a turn is ' + TM + ' minutes of the town\'s clock, read ONCE, at the door',
            '⚠⚠ nothing else in the house asks the clock — pieces that jump in front of you are a glitch, not a dog');
          ok(/return now \* 16 \+ int\(bump\.get\(dog, 0\)\)/.test(fnGd(hm, 'stamp'))
             && /return dog != "Princess" and int\(tidy\.get\(dog, -1\)\) != now/.test(fnGd(hm, 'wrecked'))
             && /rng\.seed = hash\("%s\|%d" % \[dog, stamp\(dog\)\]\)/.test(fnGd(hm, '_dice'))
             && !/randomize\(\)/.test(hm) && !/(?<![.\w])rand[fi](?:_range)?\(/.test(hm) && !/^\s*while\b/m.test(hm),
            '⚠⚠ what a dog left is worked out from that turn, never rolled: the same mess every time you look',
            'home.gd throws no dice of its own — every one is rng.*, seeded by the stamp — and has no open-ended loop');

          /* ── Milo's ── */
          const spillFn = fnGd(hm, 'spill');
          const side = (/const SIDE := "(\w+)"/.exec(hm) || [0, ''])[1];
          const dealt = +(/for i in (\d+):\s*\n\s*all\.append\(\[SIDE\[i % 16\], i >= 16\]\)/.exec(spillFn) || [0, 0])[1];
          ok(side.split('').sort().join('') === 'bbknnppppppppqrr' && dealt === 31 && side[dealt % 16] === 'p'
             && /if act\(\) == "mess" and bool\(scene\.get\("happy", false\)\):\s*\n\s*_piece\("p", true,/.test(bvM),
            '⭐ Milo\'s are all over the place, and they add up: 31 dealt between the floor and his board, the 32nd in his mouth',
            'the one left out is white\'s last pawn — the pawn BoardView paints under his nose');
          const nSpots = (((/const SCATTER := \[([\s\S]*?)\n\]/.exec(hm) || [0, ''])[1]).match(/Vector2\(/g) || []).length;
          const nR = /var n := rng\.randi_range\(SCATTER\.size\(\) - (\d+), SCATTER\.size\(\) - (\d+)\)/.exec(spillFn);
          ok(nSpots >= 10 && nR && nSpots - +nR[1] >= 8 && +nR[2] >= 1
             && /on_floor\[\(first \+ i\) % SCATTER\.size\(\)\] = \[all\[i\]\[0\], all\[i\]\[1\],/.test(spillFn)
             && /for i in range\(n, all\.size\(\)\):/.test(spillFn)
             && /var lot: Array = NateHome\.spill\(\)\[0\]/.test(fnGd(hm, '_draw_mess'))
             && /mess\["pieces"\] = NateHome\.spill\(\)\[1\]/.test(fnInM(hbM, '_look')),
            '…never fewer than eight on the floor and never every spot, so WHICH spots are bare changes as well',
            nR ? (nSpots - +nR[1]) + ' to ' + (nSpots - +nR[2]) + ' of ' + nSpots + ' spots; the rest go to the close-up' : 'not found');
          const ax = /float\(cell % 9\) - ([\d.]+) \+ rng\.randf_range\(([\d.]+), ([\d.]+)\)/.exec(spillFn);
          const dn = /var down := float\(cell \/ 9\) \* ([\d.]+) \+ rng\.randf_range\(([\d.]+), ([\d.]+)\)/.exec(spillFn);
          const lip = +(/var top := _board\.grow\(c \* ([\d.]+)\)/.exec(bvM) || [0, 0])[1];
          /* his own pieces since 2026-12-01: a cell each, so half of one is what a fallen piece can reach below its middle */
          const pieceH = /PieceArt\.draw_flat\(_art, code, at, _cell, white\)/.test(bvM) ? 0.99 : 0;
          const below = num(bvM, 'HIGH') - num(bvM, 'HEAD') - 8;
          const xs = ax ? [+ax[2] - +ax[1], 8 - +ax[1] + +ax[3]] : [NaN, NaN];
          const ys = dn ? [+dn[2], 8 * +dn[1] + +dn[3]] : [NaN, NaN];
          ok(ax && dn && lip > 0 && pieceH > 0 && xs[0] >= -lip && xs[1] <= 8 + lip && ys[0] > 0 && ys[1] + pieceH / 2 <= 8 + below + 1e-9
             && 1 - (+ax[3] - +ax[2]) >= 0.3 && +dn[1] - (+dn[3] - +dn[2]) >= 0.3
             && /for _try in 81:\s*\n\s*if not used\.has\(cell\):\s*\n\s*break\s*\n\s*cell = \(cell \+ 31\) % 81\s*\n\s*used\[cell\] = true/.test(spillFn),
            '⚠ up close no piece hides another, none is past the table\'s lip, none is cut in half by the caption',
            ax && dn ? 'across ' + xs[0].toFixed(2) + ' to ' + xs[1].toFixed(2) + ', down ' + ys[0].toFixed(2) + ' to ' + ys[1].toFixed(2)
              + ' squares; a square each on a 9 × 9, found by a counted loop' : 'not found');
          ok(/if scene\.has\("pieces"\):\s*\n\s*if act\(\) == "mess":\s*\n\s*_paint_prints\(\)\s*\n\s*for p in \(scene\["pieces"\] as Array\):\s*\n\s*_piece\(str\(p\[0\]\), bool\(p\[1\]\), _board\.position \+ Vector2\(float\(p\[2\]\), float\(p\[3\]\)\) \* c, float\(p\[4\]\)\)/.test(fnGd(bvM, '_paint'))
             && !/TownPortal|scene\.get\("ring"/.test(fnGd(bvM, '_paint')) && !/scene\["ring"\]/.test(fnInM(hbM, '_open')),
            '⭐ the close-up paints whatever stands where home.gd says, and no portal\'s ring: Princess Dungeon\'s is by the crater since 11-03');

          /* ── Argus's ── */
          const rowFn = fnGd(hm, 'row');
          ok(/var rng := _dice\("Argus"\)/.test(rowFn) && /var j := rng\.randi_range\(0, i\)\s*\n\s*var t: String = codes\[i\]\s*\n\s*codes\[i\] = codes\[j\]\s*\n\s*codes\[j\] = t/.test(rowFn)
             && /var first := \(now \+ int\(bump\.get\("Argus", 0\)\)\) % 2/.test(rowFn) && /i % 2 == first/.test(rowFn)
             && /if wrecked\("Argus"\):\s*\n\s*var order := NateHome\.row\(\)/.test(fnGd(hm, '_draw_mess'))
             && /"act": "mess", "by": dog,/.test(fnInM(hbM, '_look')) && /var wild := dog == "Milo"/.test(fnInM(hbM, '_look')),
            '⭐ Argus stands his by his bed in a new order each time — and light and dark swap ends every time, dice or no dice',
            'the same row twice running is "nothing changed"');

          /* ── hers: the site's own Pirc, on the site's referee ── */
          const pircRows = [...((/const PIRC := \[(.*)\]\n/.exec(hm) || [0, ''])[1]).matchAll(/\[([^\]]*)\]/g)]
            .map((m) => m[1].split(',').map((x) => x.trim().replace(/"/g, '')).filter(Boolean));
          const sysP = SYSM.get('pircb');
          let SP = CM.parseFEN(CM.START_FEN);
          const mine = {};
          SP.b.forEach((p, i) => { if (p) mine['abcdefgh'[i % 8] + (8 - Math.floor(i / 8))] = p; });
          const wantP = [];
          let drift = '';
          (sysP ? sysP.vs['*'] : []).forEach((uci, n) => {
            SP.turn = 'b';
            SP.ep = -1;
            const from = uci.slice(0, 2), to = uci.slice(2, 4);
            const mv = CM.findMove(SP, CM.sqFromName(from), CM.sqFromName(to));
            if (!mv) { drift = drift || uci + ' is not legal for Black with nobody answering'; return; }
            const row = [from + to];
            if (SP.b[CM.sqFromName(from)].toLowerCase() === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2)
              row.push(to[0] === 'g' ? 'h' + from[1] + 'f' + from[1] : 'a' + from[1] + 'd' + from[1]);
            wantP.push(row.join(' '));
            SP = CM.makeMove(SP, mv);
            /* ⚠ AND THE REPLAY home.gd DOES — a square in, a square out — lands on the referee's board. */
            (pircRows[n] || []).forEach((hop) => { mine[hop.slice(2, 4)] = mine[hop.slice(0, 2)]; delete mine[hop.slice(0, 2)]; });
            for (let i = 0; i < 64; i++) {
              const sq = 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
              if ((SP.b[i] || '') !== (mine[sq] || '')) drift = drift || 'after ' + uci + ', ' + sq + ' is "' + (mine[sq] || '') + '" here and "' + (SP.b[i] || '') + '" on the referee';
            }
          });
          ok(sysP && sysP.side === 'b' && wantP.length >= 6 && drift === ''
             && pircRows.map((r) => r.join(' ')).join('|') === wantP.join('|'),
            '⭐⭐ the moves that appear on Princess\'s board ARE the Academy\'s Pirc: same squares, same order, legal on the site\'s referee',
            drift || wantP.join(' · '));
          const doneFn = fnGd(hm, 'pirc_done');
          ok(/return now % \(PIRC\.size\(\) \+ 1\) if GameState\.story\.dogs_play else 0/.test(doneFn)
             && /if _left\.is_empty\(\) and GameState\.story\.dogs_play:\s*\n\s*var k := NateHome\.pirc_done\(\)\s*\n\s*scene\["pieces"\] = NateHome\.pirc_pieces\(k\)\s*\n\s*if k > 0:\s*\n\s*scene\["line"\] = MOVED/.test(fnInM(hbM, '_look'))
             && /if GameState\.story\.dogs_play:\s*\n\s*var out_at := 1 if NateHome\.pirc_done\(\) > 0 else -1/.test(fnInM(hbM, '_draw')),
            '⛑⛑ one more of them each check-in, then she sets it up again — and NOT ONE before the secret is out',
            'a piece moved properly while you were away IS the secret');
          const movedLine = (/const MOVED := "([^"]*)"/.exec(hbM) || [0, ''])[1];
          ok(movedLine.startsWith('Princess ') && !/\b(said|says|thinks?|told)\b/i.test(movedLine)
             && !/func (legal|attack|is_attacked|gen_moves|in_check|can_move|moves_for)/.test(hm),
            '⛑ ONLY HUMANS TALK, and NO CHESS IN GODOT: what she did, starting with her name; what moved is DATA', movedLine);
        }

        /* ══ Pawn Crossing: things in the lanes · abilities · their openings · the tide — 2026-10-10 ══ */
        /* his: "For the Frogger game, I want special abilities to unlock, items, maybe the opponent comes at you in an opening style like the catalan.  Maybe we can incorporate the sea board." */
        {
          const xg = code(rd('crossing.gd')), gsX = code(rd('game_state.gd')), seaX = code(rd('sea_board.gd'));
          const cbX = code(rd('chessboard.gd')), padX = code(rd('touch_pad.gd'));
          const CX = require('../assets/js/pjcc-chess.js');
          const SYSX = require('../assets/js/pjcc-systems.js');

          /* ── their openings: the site's own systems, played on the site's referee ── */
          const body = (/const OPENINGS := \[([\s\S]*?)\n\]/.exec(xg) || ['', ''])[1];
          const ops = [...body.matchAll(/\{ "id": "(\w+)", "name": "([^"]+)",[^\n]*\n\s*"moves": \[([\s\S]*?)\n\s*\] \}/g)].map((m) => ({
            id: m[1], name: m[2],
            rows: m[3].split('\n').filter((l) => /Vector2i/.test(l)).map((l) =>
              [...l.matchAll(/\[Vector2i\((\d), (\d)\), Vector2i\((\d), (\d)\)\]/g)].map((p) => [+p[1], +p[2], +p[3], +p[4]])),
          }));
          const sqName = (c, r) => 'hgfedcba'[c] + (r + 1);              /* column 0 is the h-file, row 0 their back rank */
          const derive = (id) => {
            const sys = SYSX.get(id);
            if (!sys || sys.side !== 'w') return null;
            let S = CX.parseFEN(CX.START_FEN);
            const rows = [];
            for (const uci of sys.moves) {
              const from = uci.slice(0, 2), to = uci.slice(2, 4);
              const mv = CX.findMove(S, CX.sqFromName(from), CX.sqFromName(to));
              if (!mv) continue;                                           /* the list's alternates: what next() skips too */
              const row = [from + to];
              if (S.b[CX.sqFromName(from)].toLowerCase() === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2)
                row.push(to[0] === 'g' ? 'h' + from[1] + 'f' + from[1] : 'a' + from[1] + 'd' + from[1]);
              rows.push(row.join(' '));
              S = CX.makeMove(S, mv);
              S.turn = 'w';
              S.ep = -1;
            }
            return { name: sys.name.replace(/’/g, "'"), rows };
          };
          const wrong = ops.filter((o) => {
            const d = derive(o.id);
            const mine = o.rows.map((r) => r.map((p) => sqName(p[0], p[1]) + sqName(p[2], p[3])).join(' '));
            return !d || d.name !== o.name || d.rows.join('|') !== mine.join('|');
          }).map((o) => o.id);
          ok(ops.length >= 5 && wrong.length === 0,
            '⭐⭐ every opening that comes at you in Pawn Crossing IS one of the Park Tables\' own: same name, same squares, same order',
            wrong.length ? 'differs from pjcc-systems.js: ' + wrong.join(' ') : ops.map((o) => o.id).join(' ') + ' — replayed on the site\'s referee with nobody answering');
          ok(ops.length > 0 && ops[0].id === 'catalan', '…and the Catalan is the first of them  (the one he asked for)', (ops[0] || {}).id);
          const foeRows = num(xg, 'FOE_ROWS');
          const outside = ops.filter((o) => o.rows.some((r) => r.some((p) => p[3] > foeRows)));
          const homes = ops.filter((o) => {
            const at = new Set();
            return o.rows.some((r) => r.some((p) => {
              const key = p[0] + ',' + p[1], bad = !at.has(key) && p[1] > 1;
              at.delete(key); at.add(p[2] + ',' + p[3]);
              return bad;
            }));
          });
          ok(outside.length === 0 && homes.length === 0,
            '…every one of their pieces starts on its own two ranks and no move leaves the lanes',
            'a foe may never land on the two ranks you start on');
          const tips = (/const OPENING_TIPS := \{([\s\S]*?)\n\}/.exec(xg) || ['', ''])[1];
          ok(ops.every((o) => new RegExp('"' + o.id + '": "[^"]{12,}"').test(tips)),
            '…and each has its one line  (⚠ PLACEHOLDER COPY, his to rewrite)');
          ok(/if \(n \+ 1\) % OPENING_EVERY != 0 or tactic_of\(n\) != "":\s*\n\s*return -1/.test(fnGd(xg, 'opening_of'))
             && /_opening = opening_of\(n\) if _piece != "p" else -1/.test(fnGd(xg, '_wave')),
            '⚠ a set-piece crossing stays a set piece, and an opening is never met as a pawn',
            'a pawn cannot go round one of theirs asleep on its file: the flag falls on every heart');
          ok(/if f\.asleep:\s*\n\s*return/.test(fnGd(xg, '_step'))
             && /if f == null or not f\.asleep:\s*\n\s*break/.test(fnGd(xg, '_play_book'))
             && /_light\(f, _open_run\(f, _between\(row\[i\]\[0\], row\[i\]\[1\]\) if i == 0 else \[row\[i\]\[1\]\]\)\)/.test(fnGd(xg, '_play_book'))
             && /if _claimed\(sq, f\):\s*\n\s*break/.test(fnGd(xg, '_open_run'))
             && /if not taken\.has\(from\) and not mine\(from\):/.test(fnGd(xg, '_set_opening')),
            '⚠ their pieces wait for the opening to be played, and it is played like any other move: lit, then slid, never through one of yours',
            'no king (its square is a seat of yours) means no castle; a castling rook hops');
          ok(!/func (legal_moves|is_attacked|in_check|gen_moves|make_move|is_legal)\b/.test(xg),
            '⛑ and still NO CHESS IN GODOT: an opening is a table of squares');

          /* ── things in the lanes ── */
          const chance = num(xg, 'ITEM_CHANCE'), heartAt = num(xg, 'HEART_AT'), hpMax = num(xg, 'HP_MAX');
          ok(chance > 0 && chance <= 1 && heartAt >= 1 && heartAt < hpMax
             && /if player\.hp <= HEART_AT:\s*\n\s*kinds\.append\("heart"\)/.test(fnGd(xg, '_lay_item'))
             && /Vector2i\(_rng\.randi_range\(0, 7\), _rng\.randi_range\(1, 4\)\)\s*\n\s*if not _claimed\(sq, null\):/.test(fnGd(xg, '_lay_item'))
             && /if n > 0:\s*\n\s*_lay_item\(\)/.test(fnGd(xg, '_wave')),
            '⭐ a clock, a scoresheet or a heart lies in the lanes — on nobody, never on the first crossing, a heart only on your last',
            'soaked 10-10: with a heart laid whenever one was missing a careful player went from 16 crossings to 25');
          const hop = fnGd(xg, '_hop_step');
          ok(hop.indexOf('if u < 1.0:') > 0 && hop.indexOf('if _items.has(_at):') > hop.indexOf('if u < 1.0:')
             && /if _items\.has\(_at\):\s*\n\s*_grab\(_at\)/.test(hop),
            '⚠ a thing is taken by LANDING on it: a dash over it takes nothing, like a piece');

          /* ── abilities ── */
          const skills = [...((/const SKILLS := \[([\s\S]*?)\n\]/.exec(xg) || ['', ''])[1])
            .matchAll(/\{ "id": "(\w+)", "name": "([^"]+)", "need": (\d+), "cool": (\d+) \}/g)].map((m) => ({ id: m[1], need: +m[3], cool: +m[4] }));
          ok(skills.length === 3 && skills.map((s) => s.id).join(' ') === 'castle zugzwang promote'
             && skills.every((s, i) => s.cool >= 1 && s.need > (i ? skills[i - 1].need : 0))
             && /static func unlocked\(i: int\) -> bool:\s*\n\s*return GameState\.worlds\.crossing_best >= int\(SKILLS\[i\]\["need"\]\)/.test(xg)
             && [...gsX.matchAll(/\bcrossing_\w+/g)].every((m) => m[0] === 'crossing_best'),
            '⭐ Castle, Zugzwang, Promotion: each unlocked for good by your best score, and by nothing else',
            skills.map((s) => s.id + ' at ' + s.need).join(' · ') + ' — read off crossing_best, so there is nothing new to save, push or merge');
          const use = fnGd(xg, 'use_skill');
          ok(/if not can_use\(i\):\s*\n\s*return false/.test(use) && /_cool\[i\] = int\(SKILLS\[i\]\["cool"\]\)/.test(use)
             && /or int\(_cool\[i\]\) > 0 or not live\(\) or _hop >= 0\.0:\s*\n\s*return false/.test(fnGd(xg, 'can_use'))
             && /for i in _cool\.size\(\):\s*\n\s*_cool\[i\] = maxi\(0, int\(_cool\[i\]\) - 1\)/.test(fnGd(xg, '_cross'))
             && /_cool = \[0, 0, 0\]/.test(fnGd(xg, 'again')),
            '…a used one is gone for its crossings, comes back one crossing at a time, and a new run starts with all three');
          ok(/"castle":[\s\S]*?_ward_on = false\s*\n\s*_to_start\(\)/.test(use)
             && /if _frozen > 0\.0 and f\.phase != MOVE:\s*\n\s*return/.test(fnGd(xg, '_step'))
             && /"promote":\s*\n\s*_piece = "q"/.test(use) && /var pts: int = VALUE\[was\]/.test(fnGd(xg, '_cross')),
            '⚠ Castle leaves an escort where it stood, Zugzwang lets a slide already going land, and a promoted crossing pays what a queen pays',
            'an escort castled along is a crossing for free; a slide stopped halfway bites for three seconds');

          /* ── the tide ── */
          const diveEvery = num(xg, 'DIVE_EVERY'), diveSecs = num(xg, 'DIVE_SECS');
          ok(diveSecs > 0 && diveSecs < diveEvery && /if f\.under > 0\.0:\s*\n\s*return false/.test(fnGd(xg, 'shows'))
             && /if f\.under > 0\.0:\s*\n\s*for sq in stepped:\s*\n\s*_prints\[sq\] = PRINT_SECS/.test(fnGd(xg, '_step'))
             && /if _sea:\s*\n\s*_tide\(delta\)/.test(fnGd(xg, '_process')),
            '⭐ every seventh crossing the tide is in: ONE of theirs at a time goes under, and what you see of its slide is prints',
            'under for ' + diveSecs + 's of every ' + diveEvery + 's');
          const seaC = ['LIGHT', 'DARK', 'WATER', 'PRINT'];
          ok(seaC.every((c) => new RegExp('SeaBoardGame\\.' + c + '\\b').test(xg) && new RegExp('^const ' + c + ' := Color\\(', 'm').test(seaX)),
            '…in the sea board\'s OWN colors, read from sea_board.gd  (a retint there carries over)');

          /* ── a thumb reaches every slot, and none of them is under USE ── */
          const SLOT = num(xg, 'SLOT'), GAP = num(xg, 'SLOT_GAP'), REACH = num(xg, 'REACH');
          const CELL = num(cbX, 'CELL');
          const rBtn = num(padX, 'R_BTN');
          const mar = /const BTN_MARGIN := Vector2\(([\d.]+), ([\d.]+)\)/.exec(padX) || [0, 0, 0];
          const vpW = 1152, phoneW = 352, phoneH = 560;
          const vpH = vpW * phoneH / phoneW, k = vpH / 648;
          const frameW = CELL * 8 + 64, zoom = vpW / frameW, frameH = vpH / zoom;
          const rs = Math.min(2, Math.max(1, k / zoom));
          const useAt = { x: frameW / 2 - (+mar[1]) * k / zoom, y: frameH / 2 - (+mar[2]) * k / zoom }, useR = rBtn * k / zoom;
          const board = { x0: -CELL * 4, y0: -CELL * 4, x1: CELL * 4, y1: CELL * 4 };
          const handY = board.y1 + 20 * rs + 6, skillY = -frameH / 2 + 16 * rs;
          const rects = [];
          for (let i = 0; i < 3; i++) {
            rects.push({ x: board.x0 + i * (SLOT + GAP), y: handY, w: SLOT, h: SLOT, what: 'hand ' + i });
            rects.push({ x: board.x0 + i * (SLOT + GAP), y: skillY, w: SLOT, h: SLOT, what: 'ability ' + i });
          }
          const underUse = rects.filter((r) => Math.hypot(Math.max(r.x, Math.min(useAt.x, r.x + r.w)) - useAt.x,
            Math.max(r.y, Math.min(useAt.y, r.y + r.h)) - useAt.y) < useR).map((r) => r.what);
          const offScreen = rects.filter((r) => r.y < -frameH / 2 || r.y + r.h > frameH / 2 || r.x < -frameW / 2 || r.x + r.w > frameW / 2).map((r) => r.what);
          const thumb = (SLOT + 2 * REACH) * zoom / (vpW / phoneW);
          ok(/return Rect2\(BOARD\.position\.x \+ float\(i\) \* step, y, SLOT, SLOT\)/.test(fnGd(xg, 'slot_rect'))
             && /return Rect2\(BOARD\.end\.x \+ 24\.0, BOARD\.position\.y \+ float\(i\) \* step, SLOT, SLOT\)/.test(fnGd(xg, 'slot_rect'))
             && /_frame\(\)\.position\.y \+ 16\.0 \* TownZone\.read_scale\(self\)/.test(fnGd(xg, 'skill_rect'))
             && /back\.position = RING_AT\n/.test(xg) && underUse.length === 0 && offScreen.length === 0,
            '⛑ on his phone no slot is under the pad\'s USE: the hand is the LEFT of the row, the abilities the corner over the scores',
            underUse.concat(offScreen).join(', ') || 'USE at ' + useAt.x.toFixed(0) + ',' + useAt.y.toFixed(0) + ' r ' + useR.toFixed(0)
              + ' · hand row y ' + handY.toFixed(0) + ' · re-derived at ' + phoneW + 'x' + phoneH);
          ok(thumb >= 44 && /if r\.grow\(REACH\)\.has_point\(w\) and d < best_d:/.test(fnGd(xg, '_nearest_slot')),
            '⚠ …and a slot answers a thumb 44 CSS px across, the nearest middle winning', thumb.toFixed(1) + ' CSS px');
        }

        /* ══ a Blender prop BAKES and throws its viewport away — 2026-09-24 ══ */
        /* his: "yes, go for the bake. We're going grand-scale so we'll want to keep as many MB's available as possible." */
        const pr2 = code(rd('prop_model.gd'));
        ok(/^class_name TownProp\s*\nextends Node$/m.test(pr2) && !/extends SubViewport/.test(pr2),
          '⭐⭐ a prop is a picture, not a live 3D viewport',
          'measured: the town went 168 MB -> 107 MB of video memory, at the same 60 fps and 140 draws');
        const bk = fnGd(pr2, '_bake');
        ok(/ImageTexture\.create_from_image\(_vp\.get_texture\(\)\.get_image\(\)\)/.test(bk)
           && /_vp\.queue_free\(\)/.test(bk) && /_vp = null/.test(bk),
          '…it takes the picture and frees the machinery that drew it');
        /* ⚠⚠ UPDATE_ONCE PUTS ITSELF BACK TO DISABLED once it has drawn, and that is the only
           honest signal the picture exists. Read it early and you get a transparent image and
           no error — a prop that is simply not there. */
        ok(/_vp\.render_target_update_mode == SubViewport\.UPDATE_DISABLED/.test(bk),
          '…and waits for the viewport to say it has drawn, rather than for a frame count');
        /* ⚠⚠ THE PARENT ALREADY DREW WITH THE VIEWPORT'S TEXTURE and that RID is about to die. */
        ok(/var ci := get_parent\(\) as CanvasItem/.test(bk) && /ci\.queue_redraw\(\)/.test(bk),
          '…and repaints whoever drew it, or the prop goes blank the frame it is baked');
        ok(/static var _slot/.test(pr2) && /_slot = \(_slot \+ 1\) % 4/.test(pr2),
          '⚠ the readbacks are spread over four frames  (a GPU stall each, and a room loads many at once)');
        /* ⭐ AND MOVEMENT, ASKED IN THE SAME MESSAGE: *"what if I want it to sway in the wind?"*
           A shear on the baked picture — 0.12 MB and nothing per frame, against 1.47 MB for a
           12-frame baked strip and 28.9 MB for 12 live viewports. All three held 60 fps. */
        ok(/func draw_swayed\(ci: CanvasItem, r: Rect2, lean: float\)/.test(pr2)
           && /ci\.draw_polygon\(/.test(fnGd(pr2, 'draw_swayed')),
          '⭐ …and a baked prop can still sway, because a sway is a shear');
        /* ⚠ ACROSS IS X ALONE (2026-09-30). Framed on max(x, z), his rug — deeper than wide —
           baked with a third of its picture empty either side (284 of 440 px used). */
        ok(/var wide := maxf\(box\.size\.x, 0\.001\)/.test(fnGd(pr2, '_build'))
           && !/maxf\(maxf\(box\.size\.x, box\.size\.z\)/.test(pr2),
          '⚠ …and a prop is framed across on its width alone, not its depth',
          'measured: the rug went from 284 to 540 of 560 px wide');
        /* ⚠ A yaw on the GLB root is never framed — _aabb() stops at the root. */
        ok(/root\.add_child\(model\)/.test(fnGd(pr2, 'make')) && /prop\._build\(root,/.test(pr2),
          '…and a prop turned on the spot is turned inside a holder the framing can see');

        /* ══ the Academy takes you in any order ══ */
        const acad = rd('academy.gd');
        const page = fs.readFileSync(path.join(ROOT, 'academy.md'), 'utf8');
        /* ⚠ WHAT SHIPS, NOT WHAT IS EXPLAINED. */
        const shown = code(acad) + page.replace(/\{%-?\s*comment[\s\S]*?endcomment\s*-?%\}/g, '');
        ok(!/nobody starts in the middle|Start at the first one/i.test(shown),
          '⭐ nothing in the Academy tells you to start at the first lesson',
          'his: "allow them to pick any lesson they wish to (play notation blitz right away, for example)"');
        ok(/None of them is locked/.test(code(acad)) && /nothing here is locked/i.test(page)
           && /<h2 class="ac-h2">The Lessons<\/h2>/.test(page),
          '…and BOTH doors say so — the room in the town and the page on the site',
          'the same sentence lived in two files and only one of them would have been found');
        /* ⚠ THE THIRD CARD WAS THE ONLY ONE WITHOUT A "Start". */
        const l3 = page.slice(page.indexOf('/academy/opening-trainer/'), page.indexOf('</div>', page.indexOf('/academy/opening-trainer/')));
        ok(/ac-lesson-dev/.test(l3) && /ac-lesson-state/.test(l3)
           && /\.ac-lesson-dev \+ \.ac-lesson-state \{ margin-left: 0; \}/.test(page),
          '…and all three cards offer a way in, the third one alongside its In Dev pill');
      }

      /* ══ 40 · EPISODE 1, WALKABLE — the beat player (2026-09-25) ══════════════════════
         His: "I'm going to use the plotline to PJCC to build Checker Town - the Game."
         Scope the same day: Episode 1 end to end, and beats fire on what you already do. */
      {
        const rd = (f) => fs.readFileSync(GDF(f), 'utf8').replace(/\r\n/g, '\n');
        const st = rd('story.gd'), bt = rd('beat.gd');
        const znS = rd('zone.gd'), gsS = rd('game_state.gd');

        /* ⭐⭐ THE ONE LINE THAT IS HIS. It is quoted out of his canon file, so the two copies
           have to agree — a reword in either place is a character speaking somebody else's
           words, and nothing else in this repo would notice. */
        {
          const notes = path.join(ROOT, 'private/_pjcc/notes.md');
          const beats = [...st.matchAll(/^\t\t\t"(.+)",$/gm)].map((m) => m[1]);
          ok(beats.length >= 4, 'the beat table has lines in it', beats.length + '');
          if (fs.existsSync(notes)) {
            const canon = fs.readFileSync(notes, 'utf8');
            /* ⚠ THE WORDS, NOT THE FULL STOP. His notes write it as a bullet with no period
               and the box needs one; every other character is compared as typed. */
            const mono = (beats[0] || '').replace(/\.$/, '');
            ok(mono.length > 40 && canon.includes(mono),
              '⭐⭐ the monologue in the game is HIS line, verbatim from private/_pjcc/notes.md',
              mono ? '"' + mono.slice(0, 48) + '…"' : 'no first line');
          }
          ok(/PLACEHELD/.test(st) && /MEANT TO BE\s+(?:#\s+)?THROWN AWAY/.test(st),
            '⚠⚠ …and every other line says PLACEHELD, so a later session cannot mistake filler for his voice');
        }

        /* ⚠⚠ A TRIGGER WITH NO CONDITION IS A BEAT THAT NEVER FIRES, and it would look
           exactly like a beat he simply has not reached. */
        {
          const ats = [...st.matchAll(/"at": "([a-z]+)"/g)].map((m) => m[1]);
          const handled = [...fnGd(st, 'ready_for').matchAll(/^\t\t"([a-z]+)":$/gm)].map((m) => m[1]);
          const orphan = ats.filter((a) => handled.indexOf(a) < 0);
          ok(ats.length >= 3 && orphan.length === 0,
            'every beat names a trigger that ready_for() actually answers',
            orphan.length ? 'NEVER FIRES: ' + orphan.join(' ') : ats.join(' '));
        }

        /* ⛑⛑ THE RULE HE CHOSE: beats ride alongside, they never gate. If anything but the
           zone's own runner ever asks TownStory a question, something is being withheld. */
        {
          /* ⚠ COMMENTS DON'T COUNT — beat.gd and game_state.gd both NAME the table in prose. */
          const bare = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
          const askers = GD_LIST.filter((f) => f.endsWith('.gd'))
            .filter((f) => f !== 'story.gd' && /TownStory\./.test(bare(rd(f))));
          ok(askers.length === 1 && askers[0] === 'zone.gd',
            '⛑⛑ only zone.gd reads the story — no door, no lesson and no boat asks it for permission',
            askers.join(' ') || 'nobody');
        }

        /* ══ THE OPENING (2026-10-26) ══ His: "At the very beginning, you have two dogs, Milo and Argus.  You need to
           find princess - she's north of the assembly and you need to move the symbols around to spell Access (using
           c-shapes for the c's, e's, and s's).   You find her in a crater, staring up at the moon." */
        {
          const bareO = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
          const dogO = rd('dog.gd'), homeO = rd('home.gd'), twnO = rd('town.gd'), panO = rd('access_panel.gd');
          const stnO = rd('access_stones.gd'), herO = rd('crater_princess.gd'), moonO = rd('moon_view.gd'), ssO = rd('state_story.gd');
          ok(/if who_ != "Princess" and not GameState\.story\.found\("princess"\):\s*\n\s*return true/.test(fnGd(dogO, 'indoors'))
             && /if who == "Princess" and not GameState\.story\.found\("princess"\):\s*\n\s*return false/.test(fnGd(dogO, '_on_duty'))
             && /func _princess\(\) -> TownDog:\s*\n(?:\s*#[^\n]*\n)*\s*if not GameState\.story\.found\("princess"\):\s*\n\s*return null/.test(homeO)
             && /"at": "missing",\s*\n\s*"where": "res:\/\/rooms\/home\.tscn"/.test(st)
             && /"missing":\s*\n\s*return not GameState\.story\.found\("princess"\)/.test(fnGd(st, 'ready_for')),
            '⭐ the game begins with Milo and Argus at home and Princess missing  (his): she is nowhere, not even at the board at home, until she is found');
          const loadO = fnGd(gsS, 'load_state');
          ok(/if typeof\(parsed\) != TYPE_DICTIONARY:[\s\S]*?story\.told\["new:opening"\] = 1\s*\n\s*return/.test(loadO)
             && /if not story\.told\.has\("new:opening"\):\s*\n\s*for k in \["find:princess", "find:access", "ep1-found"\]:\s*\n\s*story\.told\[k\] = 1/.test(loadO)
             && /if their_told\.has\("ep1-arrive"\) and not their_told\.has\("new:opening"\):\s*\n\s*for k in \["find:princess", "find:access", "ep1-found"\]:/.test(fnGd(gsS, 'merge_in')),
            '⚠⚠ …a NEW game, that is: a save from before keeps her, and never sees her close-up for a find nobody made — loaded here, or pulled down from the site onto a device with no save of its own',
            'nobody\'s dog goes missing because the game changed');
          const word = (/const WORD := "(\w+)"/.exec(panO) || [])[1], start = (/const START := "(\w+)"/.exec(panO) || [])[1];
          const letters = (w) => (w || '').split('').sort().join('');
          const gl = fnGd(panO, 'glyph');
          const cut = (L) => (new RegExp('\\t\\t"' + L + '":\\n([\\s\\S]*?)(?=\\n\\t\\t"|$)').exec(gl) || [])[1] || '';
          ok(word === 'ACCESS' && !!start && start !== word && letters(start) === letters(word)
             && ['C', 'E', 'S'].every((L) => /draw_arc\(/.test(cut(L))) && (cut('S').match(/draw_arc\(/g) || []).length === 2
             && /draw_line\(/.test(cut('E')) && !/draw_line\(/.test(cut('C')),
            '⭐ the stones north of the Assembly are moved around to spell ACCESS  (his), every C, E and S cut from c-shapes: a C is one, an E one with a bar, an S two',
            (start || 'no START') + ' → ' + (word || 'no WORD'));
          ok(/if read\(\) == WORD:\s*\n\s*_done = 0\.0\s*\n\s*solved\.emit\(\)/.test(fnGd(panO, '_press'))
             && /GameState\.story\.find\("access"\)/.test(fnGd(stnO, '_solved')) && /town\.call\("open_crater"\)/.test(fnGd(stnO, '_solved'))
             && /_set_open\(GameState\.story\.found\("access"\)\)/.test(fnGd(stnO, '_ready_extra'))
             && /if str\(\(row as Dictionary\)\["to"\]\) == "crater" and not GameState\.story\.found\("access"\):\s*\n\s*continue/.test(fnGd(twnO, '_furnish_seams')),
            '⭐ …and only then is there a way to the crater: the slab stands aside and the seam is there, no reload',
            'until then the slab is solid, wall to wall in the gap in the north fence');
          ok(/_shut\.pressed\.connect\(_close\)/.test(panO) && /elif event\.is_action_pressed\("ui_cancel"\):/.test(fnGd(panO, '_take'))
             && /_cell = clampf\([^\n]*, TownUI\.finger\(self\) \/ 0\.92, /.test(fnGd(panO, '_layout')),
            '⛑ …and on a phone every stone is a thumb wide, and you can walk away from them unsolved: Esc, the pad\'s B, and a Close for the phone, which has neither',
            'the Close asks TownUI.finger() too, so the file-wide button check cannot see the stones shrink');
          const CRATER_LINE = 'You find her in a crater, staring up at the moon.';
          const fnd = (/\{\s*\n\s*"id": "ep1-found",([\s\S]*?)\n\t\},/.exec(st) || [])[1] || '';
          ok(fnd.includes('"' + CRATER_LINE + '"') && /"view": "moon"/.test(fnd) && /"where": "res:\/\/town\/town\.tscn"/.test(fnd)
             && /"found":\s*\n\s*return GameState\.story\.found\("princess"\)/.test(fnGd(st, 'ready_for')),
            '⭐⭐ "' + CRATER_LINE + '"  — HIS, verbatim, on the moon up close the moment you find her',
            fnd ? 'ep1-found' : 'no ep1-found row');
          ok(/if _view == "moon":[\s\S]*?MoonView\.open\(get_parent\(\), [^\n]*\)\.closed\.connect\(_finish\)/.test(fnGd(bt, '_ready'))
             && /found_one\.emit\(id\)/.test(fnGd(ssO, 'find')) && /GameState\.story\.found_one\.connect\(/.test(znS)
             && /GameState\.story\.find\("princess"\)/.test(fnGd(herO, 'interact')) && !/TownStory|MoonView/.test(bareO(herO)),
            '⚠⚠ …through the zone\'s own runner: finding her is all the crater does; the runner hears it and plays that beat on its picture, told when it shuts',
            'a crater that opened the picture itself would read the story table, and a beat that never fired would look like one not reached');
          ok(/TownDog\.paint_sitting\(_art, "Princess", [^\n]*, false, [\d.]+\)/.test(moonO)
             && /deg_to_rad\(-20\.0\) if tilt else deg_to_rad\(-look_up\)/.test(dogO),
            '⚠ …her head up with her eyes OPEN: staring at the moon, which is not the tilt (that stays canon and unshown)');
        }

        /* ══ THE TABLE IN THE TOWN (2026-10-26) ══ His: "Start with number 10" — Route B, decided 2026-10-11: "the
           board drawn in Godot, Stockfish beside it", the rules "ported once and held to the same tests the site's
           referee passes". The rules' own test is the game's tests/chess.sh (perft, and a corpus the site's referee
           writes, answered position for position); this holds the seams around them. */
        {
          const chT = rd('state_challenge.gd'), tabT = rd('chess_table.gd'), brT = rd('table_brain.gd');
          const aiT = rd('chess_ai.gd'), ruT = rd('chess_rules.gd'), znT = rd('zone.gd'), drT = rd('dev_referee.gd');
          const corpus = fs.existsSync(path.join(GD, 'tests/chess_corpus.js')) ? fs.readFileSync(path.join(GD, 'tests/chess_corpus.js'), 'utf8') : '';
          const suiteT = fs.existsSync(path.join(GD, 'tests/suite.sh')) ? fs.readFileSync(path.join(GD, 'tests/suite.sh'), 'utf8') : '';
          ok(/require\(path\.join\(SITE, 'assets\/js\/pjcc-chess\.js'\)\)/.test(corpus) && /^[^#\n]*bash "\$S\/chess\.sh"/m.test(suiteT)
             && /static func legal_moves\(S: Dictionary\) -> Array:/.test(ruT) && /static func to_san\(S: Dictionary, m: Dictionary\) -> String:/.test(ruT)
             && /static func pos_key\(S: Dictionary\) -> String:/.test(ruT),
            '⭐⭐ the town has its own rules now (games/chess/chess_rules.gd), held to the site\'s referee by the game\'s tests/chess.sh, which its suite runs  (his: Route B)',
            'a corpus the site\'s pjcc-chess.js writes: legal moves, SAN, every move\'s outcome, check, results, repetition keys');
          const sitT = fnGd(chT, 'sit_down');
          ok(/begin_challenge\(who, key, cost\)\s*\n\s*table_wanted\.emit\(\)\s*\n\s*return ""/.test(sitT) && !/TABLE_URL/.test(chT)
             && !/open_url/.test(sitT + fnGd(chT, 'sit_study'))
             && /table_wanted\.emit\(\)\s*\n\s*return ""/.test(fnGd(chT, 'sit_study')),
            '⭐ sitting down opens the table in the town, a game or a study: no tab and no site, the errand written first',
            'a game walked out of half-played is still pending, and opens again where it was');
          ok(/GameState\.challenge\.table_wanted\.connect\(_open_table\)/.test(znT)
             && /if bool\(GameState\.challenge\.pending\.get\("table", false\)\):\s*\n\s*_open_table\(\)/.test(znT)
             && /ChessTable\.open\(self, GameState\.challenge\.pending\)/.test(fnGd(znT, '_open_table'))
             && /if n != self:\s*\n\s*other = true/.test(fnGd(tabT, '_process')),
            '…the zone opens it off the signal, and again on the way in while the errand stands, under any cover already up');
          ok(/if pending\.is_empty\(\) or bool\(pending\.get\("table", false\)\) or not OS\.has_feature\("web"\):/.test(fnGd(chT, 'poll_challenge'))
             && /not bool\(GameState\.challenge\.pending\.get\("table", false\)\)/.test(drT),
            '⚠ …and nothing else answers it: the site\'s poll and the editor\'s W/L keys are for an errand from before the table');
          const doneT = fnGd(chT, 'table_done');
          ok(/var slot := resolve_challenge\(won, clean\)/.test(doneT)
             && /if won and clean and not study and took > 0:\s*\n\s*GameState\.money\.pay_captures\(took\)/.test(doneT)
             && /GameState\.challenge\.table_done\(_goal_met\(\), tb_used == 0, _took\(\)\)/.test(fnGd(tabT, '_close'))
             && /if not study\.is_empty\(\) and str\(study\.get\("goal", ""\)\) == "draw":\s*\n\s*return result == "1\/2-1\/2" or _won\(\)/.test(fnGd(tabT, '_goal_met')),
            '⭐ the result settles the errand the one way a result ever has (resolve_challenge): a takeback is not clean, a study scores by its own goal, captures pay on a clean win',
            'the Philidor\'s held draw is its win');
          ok(/GameState\.body\.refund\(cost\)/.test(fnGd(chT, 'stand_up')) && /GameState\.challenge\.stand_up\(\)/.test(fnGd(tabT, '_leave'))
             && /if phase != SETUP:\s*\n\s*return/.test(fnGd(tabT, '_leave')),
            '…and up from the table before a move costs nothing: the energy comes back');
          ok(/var m := ChessRules\.from_uci\(S, uci\)\s*\n\s*if m\.is_empty\(\):\s*\n\s*_brain\.think\([^\n]*, true\)\s*\n\s*return/.test(fnGd(tabT, '_on_moved')),
            '⛑⛑ ENGINE PROPOSES, REFEREE DISPOSES: their move is played only if the table\'s own rules find it, and one they do not is handed to the stand-in');
          ok(/const TAKEBACKS := 1/.test(tabT) && /if phase != PLAY or result != "" or tb_used >= TAKEBACKS/.test(fnGd(tabT, '_takeback'))
             && /_end\("0-1" if turn == "w" else "1-0"/.test(fnGd(tabT, '_process'))
             && /var dt := minf\(delta, 0\.25\)[\s\S]*_pace\["t"\] = float\(_pace\.t\) \+ dt[\s\S]*left\[turn\] = maxf\(0\.0, float\(left\[turn\]\) - dt \* 1000\.0\)/.test(fnGd(tabT, '_process')),
            '…one takeback a game, as at the Park Tables, and a flag is a loss  (his: "flagging is a loss")',
            '⚠ and a pause is nobody\'s time: a frame charges a quarter second at most, so the first one back from a hidden tab or the program\'s menu cannot flag you');
          const canonT = fs.readFileSync(path.join(ROOT, '_sass/_pjcc-22-chess-canon.scss'), 'utf8');
          const tokT = (n) => ((new RegExp('--' + n + ':\\s*(#[0-9a-fA-F]{6})').exec(canonT) || [])[1] || '').toLowerCase();
          const gdcT = (n) => ((new RegExp('const ' + n + ' := Color\\("([0-9a-fA-F]{6})"\\)').exec(tabT) || [])[1] || '').toLowerCase();
          ok(tokT('chess-lt') === '#' + gdcT('LT') && tokT('chess-dk') === '#' + gdcT('DK') && tokT('chess-frame') === '#' + gdcT('FRAME')
             && /const MINT := Color\("6bffb8"\)/.test(tabT) && /const LAST := Color\(0\.961, 0\.773, 0\.094, 0\.42\)/.test(tabT),
            '⭐ the board is the Park Tables\' own: the woods, the frame, the gold last move, the mint ring  (his: "every new board defaults to Park Table Default")',
            gdcT('LT') + ' ' + gdcT('DK') + ' ' + gdcT('FRAME'));
          const engT = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-gauntlet-engine.js'), 'utf8');
          const rowsJ = [...engT.matchAll(/^\s*\[\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+),\s*([\d.]+),\s*(\d+),\s*([\d.]+),/gm)].map((m) => m.slice(1, 8).map(Number).join(','));
          const rowsG = [...aiT.matchAll(/^\t\[(\d+), (\d+), (\d+), ([\d.]+), ([\d.]+), (\d+), ([\d.]+),/gm)].map((m) => m.slice(1, 8).map(Number).join(','));
          // every row's extras key for key (camelCase on the site, snake_case here), and the plan every seat keeps
          const ladJ = (/var LADDER_1400 = \[([\s\S]*?)\n\s*\];/.exec(engT) || [])[1] || '', ladG = (/const LADDER_1400 := \[([\s\S]*?)\n\]/.exec(aiT) || [])[1] || '';
          // ⚠ a blind spot is a quoted word ('knight' / "knight"): read as a number it was dropped, and the two ladders' spots never compared
          const xOf = (s) => [...s.matchAll(/^\s*\[\s*(\d+),[^{\n]*\{([^}]*)\}/gm)].map((m) => m[1] + ':' + [...m[2].matchAll(/"?(\w+)"?: ('\w*'|"\w*"|[\w.]+)/g)]
            .map((x) => x[1].replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()) + '=' + (/^['"]/.test(x[2]) ? x[2].slice(1, -1) : Number(x[2] === 'true' ? 1 : x[2] === 'false' ? 0 : x[2]))).sort().join('&')).join(' ');
          const icJ = /var IDEA_CP = (\d+), UNDO_CP = (\d+);/.exec(engT) || [], icG = [(/const IDEA_CP := (\d+)/.exec(aiT) || [])[1], (/const UNDO_CP := (\d+)/.exec(aiT) || [])[1]];
          ok(rowsJ.length === 12 && rowsJ.join(' ') === rowsG.join(' ') && xOf(ladJ).split(' ').length === 12 && xOf(ladJ) === xOf(ladG)
             && /\[400, \d, \d+, [^\n]*"never_castle": true/.test(aiT) && !!icJ[1] && icJ[1] === icG[0] && icJ[2] === icG[1]
             && /p\.idea = IDEA_CP; p\.undo = UNDO_CP;\s*\n\s*for \(var k in row\[7\]\)/.test(engT) && /p\["idea"\] = IDEA_CP\n\tp\["undo"\] = UNDO_CP\n\tp\.merge\(row\[7\], true\)/.test(aiT),
            '⭐ off the web the stand-in plays the site\'s measured ladder under 1400, row for row and blind spot for blind spot, Maxwell refusing to castle, every seat keeping its plan',
            rowsG.length + ' rows · ' + xOf(ladG));
          const ctpT = fs.readFileSync(path.join(ROOT, 'games/checker-town/index.html'), 'utf8');
          const atT = (f) => ctpT.indexOf("/assets/js/" + f + "'");
          ok(atT('pjcc-towntable.js') > atT('pjcc-gauntlet-engine.js') && atT('pjcc-towntable.js') > atT('pjcc-adapt.js')
             && atT('pjcc-systems.js') > 0 && atT('pjcc-systems.js') < atT('pjcc-towntable.js')
             && /"movetime":\{\{ r\.movetime \| default: 0 \}\},"adaptive":\{\{ r\.adaptive \| default: false \}\}/.test(ctpT)
             && /window\.parent\.PJCCTownTable/.test(brT),
            '⭐ on the web the site\'s own brain plays the regular: the page loads the door after the referee, the engine, the systems and the dial, and hands it each seat\'s pace');
          const ttT = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-towntable.js'), 'utf8');
          const ptThinkT = (PT.match(/function botThinkFor\(b, st, S\)\{[\s\S]*?\n  \}/) || [''])[0] + (PT.match(/function botDeep\(st, S\)\{[\s\S]*?\n  \}/) || [''])[0];
          const keyT = ['Math.min(base * 2.5, left / 8)', 'Math.min(base, left / 30)', 'Math.max(150, Math.floor(Math.min(want, left - 800)))', '(n >= 2 && n <= 4)'];
          const cpP = /var CP_LOSING = (-?\d+);[\s\S]*?var CP_SWING\s+= (-?\d+);/.exec(PT), cpD = /var CP_LOSING = (-?\d+);[\s\S]*?var CP_SWING\s+= (-?\d+);/.exec(ttT);
          ok(keyT.every((l) => ptThinkT.includes(l) && ttT.includes(l)) && !!cpP && !!cpD && cpP[1] === cpD[1] && cpP[2] === cpD[2]
             && /if \(persona\) \{ persona\.timeMs = ms; planFor\(persona, seed, list \|\| \[\]\); return \{ persona: persona, negamax: true, movetime: ms \}; \}/.test(ttT),
            '⚠ …and its dial and its pacing are the Park Tables\' own (botDial, botThinkFor), word for word where they decide',
            cpD ? cpD[1] + ' / ' + cpD[2] : 'no constants');
          /* ⭐ OFF THE WEB, STOCKFISH BESIDE THE GAME  (his, 2026-10-28: "yes, go ahead and build that brain") */
          const uciT = rd('uci_engine.gd'), paceT = rd('table_pace.gd'), parkT = rd('park.gd'), ladT = rd('state_ladder.gd');
          const gdTxt = (f) => (fs.existsSync(path.join(GD, f)) ? fs.readFileSync(path.join(GD, f), 'utf8').replace(/\r\n/g, '\n') : '');
          const getT = gdTxt('tests/get_stockfish.py'), mkT = gdTxt('tests/mkprobe.py'), ignT = gdTxt('.gitignore');
          const exeName = (/const BINARY := \{ "Windows": "([\w.-]+)" \}/.exec(uciT) || [])[1] || '';
          const thinkB = fnGd(brT, 'think');
          const atB = (t) => thinkB.indexOf(t);
          ok(atB('if _web and not stand_in:') >= 0
             && atB('if _web and not stand_in:') < atB('if not _web and not stand_in and elo >= ENGINE_FROM and _sf != null:')
             && atB('if not _web and not stand_in and elo >= ENGINE_FROM and _sf != null:') < atB('var persona := ChessAI.persona_for_elo(elo)')
             && /const ENGINE_FROM := 1400/.test(brT) && /if \(elo >= 1400\) return null;/.test(engT)
             && /if _web or elo < ENGINE_FROM or UciEngine\.path\(\) == "":\s*\n\t\treturn/.test(fnGd(brT, 'warm'))
             && /_brain\.moved\.connect\(_on_moved\)\s*\n(?:\t#[^\n]*\n)?\tif puzzle\.is_empty\(\) and lesson == "":\s*\n\t\t_brain\.warm\(_seat_elo\(\)\)/.test(tabT),
            '⭐⭐ off the web the regular from 1400 up is Stockfish beside the game  (his 10-28: "go ahead and build that brain"): the web brain first, then Stockfish, then the stand-in under 1400 or with none',
            'started when the table opens, so it is ready by the first move');
          ok(/elif w\[0\] == "uciok":\s*\n\t\t_send\("setoption name UCI_LimitStrength value true"\)/.test(fnGd(uciT, '_line'))
             && /if l\.begins_with\("option name UCI_Elo "\):/.test(fnGd(uciT, '_line'))
             && /var e := clampi\(int\(_want\["elo"\]\), elo_min, elo_max\)/.test(fnGd(uciT, '_search'))
             && /_send\("setoption name UCI_Elo value %d" % e\)/.test(fnGd(uciT, '_search'))
             && /_send\("go movetime %d" % maxi\(50, int\(_want\["ms"\]\)\)\)/.test(fnGd(uciT, '_search')),
            '…at the seat\'s rating as Stockfish itself measures one (UCI_Elo), held inside the range it reports, for the seat\'s time');
          ok(/elif _sf\.state == UciEngine\.DEAD or Time\.get_ticks_msec\(\) > _sf_until:\s*\n(?:\t+#[^\n]*\n)?\t+_sf\.halt\(\)\s*\n\t+_sf_gen = -1\s*\n\t+answered_by = "stockfish"\s*\n\t+moved\.emit\(""\)/.test(fnGd(brT, '_process'))
             && /if _searching and Time\.get_ticks_msec\(\) - _looked_at > 500:/.test(fnGd(uciT, 'poll'))
             && /if not OS\.is_process_running\(_pid\):\s*\n\t+quit\(\)/.test(fnGd(uciT, 'poll'))
             && /if _stale > 0:\s*\n\t+_stale -= 1\s*\n\t+return/.test(fnGd(uciT, '_line'))
             && /_send\("stop"\)\s*\n\t+_stale \+= 1/.test(fnGd(uciT, 'halt'))
             && /if _sf != null:\s*\n\t\t_sf\.halt\(\)/.test(fnGd(brT, 'stop')),
            '⛑ …and one that dies or goes quiet hands its move to the stand-in, never a hang: a stopped search\'s answer is dropped, and a dead one is noticed within half a second');
          ok(/if _sf != null:\s*\n\t\t_sf\.quit\(\)/.test(fnGd(brT, '_exit_tree'))
             && /_send\("quit"\)\s*\n\t\t_pipe\.close\(\)/.test(fnGd(uciT, 'quit'))
             && /if OS\.is_process_running\(_pid\):\s*\n\t\t\tOS\.kill\(_pid\)/.test(fnGd(uciT, 'quit'))
             && /_boot\.start\(func\(\) -> Dictionary: return OS\.execute_with_pipe\(p, PackedStringArray\(\), false\)\)/.test(fnGd(uciT, 'start')),
            '⛑⛑ …started on a thread (its first launch ever is a virus scan of 100 MB), read without waiting, and gone when its table goes: told to quit, its input closed, killed if it lingers');
          ok(/var own := OS\.get_environment\("CT_STOCKFISH"\)\s*\n\tif own != "":\s*\n\t\treturn own if FileAccess\.file_exists\(own\) else ""/.test(fnGd(uciT, 'path'))
             && /for dir in \[OS\.get_executable_path\(\)\.get_base_dir\(\), ProjectSettings\.globalize_path\("res:\/\/"\)\]:/.test(fnGd(uciT, 'path'))
             && /\.path_join\("engine\/stockfish"\)/.test(fnGd(uciT, 'path')) && exeName !== '',
            '…found beside a native build\'s .exe, or in the project for the editor, or where CT_STOCKFISH says; with none the stand-in plays',
            exeName);
          const shaG = (/SHA256 = "([0-9a-f]{64})"/.exec(getT) || [])[1] || '';
          const assetG = (/ASSET = "([\w.-]+)"/.exec(getT) || [])[1] || '';
          ok(fs.existsSync(path.join(GD, 'engine/.gdignore')) && /^\/engine\/stockfish\/$/m.test(ignT)
             && shaG.length === 64 && /if h != SHA256:\s*\n\s*sys\.exit\("REFUSED/.test(getT)
             && /not i\.filename\.startswith\("stockfish\/"\) or "\.\." in i\.filename\.split\("\/"\)/.test(getT)
             && assetG.replace(/\.zip$/, '') + '.exe' === exeName && /SKIP_DIRS = \{[^}]*"engine"[^}]*\}/.test(mkT)
             && fs.statSync(path.join(ROOT, 'assets/games/checker-town/index.pck')).size < 20 * 1048576,
            '⛑⛑ …and never part of the game: engine/.gdignore keeps it out of every .pck (the web build stays 2 MB, not 100), git never carries it, and tests/get_stockfish.py fetches the release whole, its source and GPL beside it, refusing it unless its SHA-256 matches',
            assetG + ' ' + shaG.slice(0, 12));
          const seatMs = [...parkT.matchAll(/\{ "key": "([a-z]+)",[^\n]*"ms": (\d+)/g)].map((m) => [m[1], +m[2]]);
          const ceoMs = +((/const CEO_MS := (\d+)/.exec(ladT) || [])[1] || 0);
          const ymlMs = {};
          for (const chunk of yml.split(/\n- key:/).slice(1)) {
            const mt = /\n\s+movetime:\s*(\d+)/.exec('\n' + chunk);
            if (mt) ymlMs[chunk.trim().split(/\s/)[0]] = +mt[1];
          }
          const msOff = seatMs.concat([['ceo', ceoMs]]).filter(([k, ms]) => ymlMs[k] !== ms);
          ok(seatMs.length === 9 && msOff.length === 0 && /return int\(\(row as Dictionary\)\.get\("ms", 400\)\)/.test(fnGd(ladT, 'seat_ms')),
            '…each seat thinking at its own pace off the web: the bench\'s movetime to the millisecond, the CEO\'s included',
            msOff.map((r) => r.join(' ')).join(', ') || seatMs.length + ' seats and the CEO');
          const keyG = ['minf(base * 2.5, left / 8.0)', 'minf(base, left / 30.0)', 'maxi(150, int(floor(minf(want, left - 800.0))))', '(n >= 2 and n <= 4)'];
          const cpG = /const CP_LOSING := (-?\d+)[\s\S]*?const CP_SWING := (-?\d+)/.exec(paceT);
          ok(keyG.every((l) => paceT.includes(l)) && !!cpG && !!cpD && cpG[1] === cpD[1] && cpG[2] === cpD[2]
             && /ChessRules\.in_check\(S, str\(S\.turn\)\)/.test(paceT)
             && /var ms := TablePace\.ms\(_pace\(key\), S, clock, _cps\)/.test(brT)
             && /return pace_ms if pace_ms > 0 else GameState\.ladder\.seat_ms\(key\)/.test(fnGd(brT, '_pace'))
             && /if _sf\.score\(\) != null:\s*\n\t+answered_cp = int\(_sf\.score\(\)\)\s*\n\t+_cps\.append\(answered_cp\)/.test(fnGd(brT, '_process')),
            '…for as long as the site\'s thinkFor says: the same pace, thirtieth, 2.5 times and eighth, the same two pawns down and the same swing, off its own scores',
            cpG ? cpG[1] + ' / ' + cpG[2] : 'no constants');
          /* ⭐ THEIR THINK ON A CLOCK  (his 12-17: "random think-times where the opponent pauses three seconds, but the clock
             moves 5 or 10 or 20 or 30 seconds or anywhere in between. During time pressure, have them act accordingly. As
             natural as possible"): the town's TablePace.spend and pause and the site's pjcc-think-time.js, number for number */
          const ttkT = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-think-time.js'), 'utf8');
          const TTK = require(path.join(ROOT, 'assets/js/pjcc-think-time.js'));
          const normK = (t) => (t || '').replace(/"/g, '').replace(/\s+/g, '').replace(/-?\d+(\.\d+)?/g, (x) => String(Number(x)));
          const kOf = (src, re) => normK((re.exec(src) || [])[1]);
          const kNames = ['PEAK_S', 'PEAK_INC', 'PEAK_EXP', 'RAMP', 'ENDGAME_MEN', 'ENDGAME', 'STYLE', 'PRESS', 'KIND', 'DEEP', 'SPREAD', 'CAP', 'FLOOR', 'PAUSE'];
          const kOff = kNames.filter((n) => {
            const g = kOf(paceT, new RegExp('const ' + n + ' := (\\[[^\\]]*\\]|\\{[^}]*\\}|-?[\\d.]+)'));
            return !g || g !== kOf(ttkT, new RegExp('\\b' + n + ' = (\\[[^\\]]*\\]|\\{[^}]*\\}|-?[\\d.]+)'));
          });
          const etT = gdTxt('tests/engine_test.gd');
          const rowsK = [...etT.matchAll(/\["([^"]*)", \{ "base": (\d+), "inc": (\d+), "left": (\d+) \}, (\d+), "([a-z]*)", (\d+), (true|false), (\d+), (-?[\d.]+), (\d+), ([\d.]+)\],/g)];
          const rowOff = rowsK.filter((m) => {
            const sp = TTK.spend({ base: +m[2], inc: +m[3], left: +m[4] }, +m[5], m[6], +m[7], m[8] === 'true', +m[9], +m[10]);
            return sp !== +m[11] || Math.abs(TTK.pause(sp) - +m[12]) >= 0.0005;
          });
          ok(kOff.length === 0 && rowsK.length >= 20 && rowOff.length === 0 && /^[^#\n]*bash "\$S\/engine\.sh"/m.test(suiteT)
             && /static func spend\(clock: Dictionary, n: int, kind: String, men: int, is_deep: bool, pace: int, z: float\) -> int:/.test(paceT)
             && /if inc <= 0\.0:\s*\n\t\tcap = minf\(cap, left \/ CAP\[4\]\)/.test(fnGd(paceT, 'spend')) && /if \(inc <= 0\) cap = Math\.min\(cap, left \/ CAP\[4\]\);/.test(ttkT),
            '⭐⭐ THEIR THINK ON A CLOCK  (his 12-17: "random think-times where the opponent pauses three seconds, but the clock moves 5 or 10 or 20 or 30 seconds or anywhere in between. During time pressure, have them act accordingly"): what a move costs their clock, fitted on 1.2 million Lichess games, and the pause you watch, the town\'s and the site\'s number for number (engine.sh works ' + rowsK.length + ' cases in the town, and here the site\'s copy answers each the same)',
            kOff.length ? 'constants off: ' + kOff.join(' ') : (rowOff.length ? 'cases off: ' + rowOff.map((m) => m[1]).join(' · ') : kNames.length + ' constants · ' + rowsK.length + ' cases'));
          /* a thousand games of sixty moves at every clock either room offers, the brain's own 120-320 ms on top: none flags,
             a pause is three seconds at most and never longer than what it cost, and a blitz middlegame spreads as people's do */
          let seedK = 20261217;
          const rndK = () => ((seedK = (seedK * 1103515245 + 12345) % 2147483648) / 2147483648);
          const zK = () => Math.max(-2.5, Math.min(2.5, Math.sqrt(-2 * Math.log(1 - rndK())) * Math.cos(2 * Math.PI * rndK())));
          const simK = (base, inc) => {
            const r = { flags: 0, mid: 0, ge10: 0, ge20: 0, over: 0, worst: 0, low: [], high: [] };
            for (let g = 0; g < 1000; g++) {
              let left = base;
              for (let n = 1; n <= 60; n++) {
                const u = rndK(), kind = n <= 6 && u < 0.7 ? 'book' : (u < 0.12 ? 'recapture' : (u < 0.15 ? 'forced' : ''));
                const sp = TTK.spend({ base, inc, left }, n, kind, Math.max(6, 32 - Math.floor(n * 0.45)), rndK() < 0.2, 1000, zK());
                const pz = TTK.pause(sp) * 1000, lat = 120 + rndK() * 200;
                if (pz > sp + 1e-6) r.over++;
                r.worst = Math.max(r.worst, pz);
                (left <= 20000 ? r.low : r.high).push(sp);
                left -= sp + Math.max(0, lat - pz);
                if (left <= 0) { r.flags++; break; }
                left += inc;
                if (n >= 16 && n <= 25 && !kind) { r.mid++; if (sp >= 10000) r.ge10++; if (sp >= 20000) r.ge20++; }
              }
            }
            return r;
          };
          const clocksK = { '1+0': [60000, 0], '2+1': [120000, 1000], '5+0': [300000, 0], '5+1': [300000, 1000], '10+0': [600000, 0], '10+5': [600000, 5000] };
          const simR = {};
          for (const [k, [b, i]] of Object.entries(clocksK)) simR[k] = simK(b, i);
          const meanK = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
          const b5 = simR['5+1'], ten = simR['10+0'];
          ok(Object.values(simR).every((r) => r.flags === 0 && r.over === 0 && r.worst <= 3000)
             && b5.ge10 / b5.mid >= 0.15 && b5.ge10 / b5.mid <= 0.35 && b5.ge20 / b5.mid >= 0.03 && b5.ge20 / b5.mid <= 0.12
             && ten.ge20 / ten.mid >= 0.05 && meanK(b5.low) * 2 < meanK(b5.high),
            '…and over a thousand sixty-move games at each of 1+0, 2+1, 5+0, 5+1, 10+0 and 10+5 none flags, you never watch more than three seconds or longer than the move cost, a 5+1 middlegame takes 10 s or more a quarter of the time and 20 s or more one move in fifteen, and with under twenty seconds left they hurry (people go 2.8 times as fast there at 5+0)',
            Object.entries(simR).map(([k, r]) => k + ' ' + r.flags).join(' · ') + ' flagged · 5+1: ' + Math.round(100 * b5.ge10 / b5.mid) + '% ≥10 s, ' + (100 * b5.ge20 / b5.mid).toFixed(1) + '% ≥20 s, ' + Math.round(meanK(b5.low)) + ' ms a move under 20 s left against ' + Math.round(meanK(b5.high)) + ' · 10+0: ' + (100 * ten.ge20 / ten.mid).toFixed(1) + '% ≥20 s');
          const pfG = fnGd(tabT, '_pace_for'), prG = fnGd(tabT, '_process');
          ok(/_pace = _pace_for\(off\)\s*\n\t_brain\.paced = not _pace\.is_empty\(\)/.test(fnGd(tabT, '_their_turn'))
             && /if not _clock_on\(\) or not puzzle\.is_empty\(\) or lesson != "":\s*\n\t\treturn \{\}/.test(pfG)
             && /var kind := "forced" if legal\.size\(\) <= 1 else ""/.test(pfG) && /if int\(x\.to\) == took:\s*\n\t\t\t\tkind = "recapture"/.test(pfG)
             && /if own != "" and not TableSystems\.next\(own, S, moves\)\.is_empty\(\):\s*\n\t\t\tkind = "book"/.test(pfG)
             && /TablePace\.spend\(\{ "base": int\(CLOCKS\[clock_i\]\["base"\]\), "inc": inc, "left": from \}, int\(S\.get\("full", 1\)\), kind,\s*\n\t\tmen, TablePace\.deep\(S, _brain\.cps\(\)\), _brain\._pace\(key\), clampf\(randfn\(0\.0, 1\.0\), -2\.5, 2\.5\)\)/.test(pfG)
             && /if _paced\(\):\s*\n\t\t_pace\["uci"\] = uci\s*\n\t\treturn\s*\n\t_theirs\(m\)/.test(fnGd(tabT, '_on_moved'))
             && /var cost := \(float\(_pace\.spend\) \* minf\(1\.0, t \/ p\) if p > 0\.0 else 0\.0\) \+ maxf\(0\.0, t - p\) \* 1000\.0\s*\n\t\t\tleft\[turn\] = maxf\(0\.0, float\(_pace\.from\) - cost\)/.test(prG)
             && /if paced and str\(_pace\.uci\) != "" and float\(_pace\.t\) >= float\(_pace\.pause\):\s*\n\t\t\t_theirs\(/.test(prG)
             && /"seed": idea_seed,\s*\n\t\t\t"paced": paced \}/.test(brT) && /_sf_floor = 0 if paced else mini\(_pace\(key\), 650\)/.test(brT)
             && /var floor_ms := 0 if paced else MIN_MS/.test(brT) && /var wait = q\.paced \? 0 : Math\.min\(s\.movetime \|\| 300, 650\)/.test(ttT)
             && /\btablepace\b/.test(suiteT),
            '⭐ …at the town\'s table: decided as they start to think, by the position (a forced move, a recapture, their book, their move number, the men left, a deep one, their pace), never by the move they find; their answer held till the pause is up while their clock runs at the spend, and no brain keeps a floor of its own under it (probed: tablepace, their own dice, 30 s seen for 3, a recapture, a forced move, 5 s left)');
          /* ⭐ "IT LAGS A BIT DURING MAKING MOVES" (his 12-17): measured in Chrome, your press held the whole think (45-140 ms on
             the site's door, 0.7-2.3 s on the trial's stand-in, whose 2048 nodes between looks at its deadline took 1.5-3 s
             there); now the brain is asked once your move has landed and its cut is over, inside their pause */
          ok(/if anim\.is_empty\(\) and _cut\.is_empty\(\):\s*\n\t\t_ask\(\)\s*\n\telse:\s*\n\t\t_ask_due = moves\.size\(\)/.test(fnGd(tabT, '_their_turn'))
             && /if _ask_due >= 0 and _ask_due == moves\.size\(\) and thinking and anim\.is_empty\(\) and _cut\.is_empty\(\) and phase == PLAY:\s*\n\t\t_ask\(\)/.test(fnGd(tabT, '_process'))
             && /const WEB_MS := 300/.test(brT) && /if OS\.has_feature\("web"\):\s*\n\t\tpersona\["time_ms"\] = mini\(int\(persona\["time_ms"\]\), WEB_MS\)\s*\n\t\tcall_deferred\("_answer"/.test(brT)
             && /if \(_nodes & 63\) == 0 and Time\.get_ticks_msec\(\) > _deadline:/.test(aiT)
             && /tablemove:e2e4;num:ChessTable:_ask_due:=1;tablepace:2:own/.test(gdTxt('tests/cases.sh')),
            '⭐ …and your move is never held up by their think (his 12-17: "it lags a bit during making moves"): their brain is asked once your piece has landed and its cut is over, inside their pause, and on the web the stand-in looks at its deadline every 64 nodes and keeps to 300 ms (measured in Chrome: a press 26-47 ms where it was 45-140 on the site and 0.7-2.3 s in the trial; probed: asked only after the slide)');
          const ptPace = (PT.match(/function botPaceFor\(st, S, tok, book\)\{[\s\S]*?\n  \}/) || [''])[0];
          ok(PT.indexOf("/assets/js/pjcc-think-time.js'") > PT.indexOf("/assets/js/pjcc-chess.js'")
             && /if \(dev\) \{\s*\n\s*botPace = botPaceFor\(st, S, tok, true\);/.test(PT)
             && /var sysMv = botSystemMove\(st, S\);\s*\n\s*botPace = botPaceFor\(st, S, tok, !!sysMv\);\s*\n\s*if \(sysMv\) \{/.test(PT)
             && /kind = L\.length <= 1 \? 'forced' : '';/.test(ptPace) && /kind = 'recapture';/.test(ptPace) && /if \(!kind && book\) kind = 'book';/.test(ptPace)
             && /T\.spend\(\{ base: tc\.ms, inc: tc\.inc, left: from \}, S\.full \|\| 1, kind, countMen\(S\) \|\| 32, botDeep\(st, S\),/.test(ptPace)
             && /if \(!tc \|\| !T \|\| botClockOff\(st\) \|\| isStudy\(st\) \|\| plyCount\(st\.moves\) === 0\) return null;/.test(ptPace)
             && /if \(paceOn\(st, color\)\) return Math\.max\(0, paceLeft\(\)\);/.test(PT) && /if \(paced\) \{ botPace\.ran = paceRan\(\); if \(moved\) botPace = null; \}/.test(PT)
             && /return botHold\(tok, st, function \(\) \{/.test(PT) && /setTimeout\(function \(\) \{ botHold\(tok, st, function \(\) \{/.test(PT)
             && /\.then\(function \(mv\) \{ botHold\(tok, st, function \(\) \{ botAnswered\(mv\); \}\); \}\);/.test(PT)
             && /var wait = botPace \? 0 : Math\.max\(120,/.test(PT),
            '⭐ …and at the Park Tables the same, the site matching the game: its deviation, its system and its engine each held through the pause on the clock\'s own running time, its clock read and banked at the spend, never before the first move or in a study (test:parktables watches one: three seconds to watch, over twice that off its clock, and hurrying at five seconds left)');
          /* ⭐ THEIR SYSTEMS OFF THE WEB  (his, 2026-10-28: "toward 1.0"): the site's pjcc-systems.js, ported once */
          const tsT = rd('table_systems.gd');
          const sysJ = require(path.join(ROOT, 'assets/js/pjcc-systems.js')).SYS;
          const sysG = {};
          for (const m of tsT.matchAll(/^\t"(\w+)": (\{ "side": [^\n]*\}),$/gm)) { try { sysG[m[1]] = JSON.parse(m[2]); } catch (e) { sysG[m[1]] = null; } }
          const sysOff = Object.keys(sysJ).filter((id) => JSON.stringify(sysG[id] || null) !== JSON.stringify({ side: sysJ[id].side, name: sysJ[id].name,
            ...(sysJ[id].moves ? { moves: sysJ[id].moves } : {}), ...(sysJ[id].vs ? { vs: sysJ[id].vs } : {}) }))
            .concat(Object.keys(sysG).filter((id) => !sysJ[id]));
          const seatG = {};
          for (const m of ((/const SEAT := \{([\s\S]*?)\n\}/.exec(tsT) || [])[1] || '').matchAll(/"(\w+)": \["(\w+)", "(\w+)"\]/g)) seatG[m[1]] = [m[2], m[3]];
          const seatY = {};
          for (const chunk of yml.split(/\n- key:/).slice(1)) {
            const w = /\n\s+sys_w:\s*(\w+)/.exec('\n' + chunk), b = /\n\s+sys_b:\s*(\w+)/.exec('\n' + chunk);
            if (w && b) seatY[chunk.trim().split(/\s/)[0]] = [w[1], b[1]];
          }
          ok(sysOff.length === 0 && Object.keys(sysJ).length === 16 && JSON.stringify(seatG) === JSON.stringify(seatY),
            '⭐⭐ off the web each regular plays their own system  (his 10-28: "toward 1.0"): the site\'s sixteen, square for square, and who plays which as the bench says',
            sysOff.join(' ') || (Object.keys(seatG).length + ' seats: ' + Object.keys(seatG).join(' ')));
          ok(/if list\.is_empty\(\) or ChessRules\.in_check\(S, str\(S\.turn\)\):\s*\n\t\treturn \{\}/.test(fnGd(tsT, 'next'))
             && /if hangs\(S, mv\):\s*\n\t\t\tcontinue/.test(fnGd(tsT, 'next')) && /return worst > 1/.test(fnGd(tsT, 'hangs'))
             && /return worst > 1;/.test(fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-systems.js'), 'utf8'))
             && /^[^#\n]*bash "\$S\/systems\.sh"/m.test(suiteT) && /const Y = require\(path\.join\(SITE, 'assets\/js\/pjcc-systems\.js'\)\)/.test(gdTxt('tests/systems_corpus.js'))
             && /\btablesys\b/.test(suiteT),
            '…held to the site\'s own next() position for position (tests/systems.sh: its corpus, every pairing and random games), never in check, never at a hanging price',
            'the first wanted square that is legal right now: a system, not a line');
          const sysB = fnGd(brT, 'think');
          ok(atB('if not _web and not stand_in and not study and not off:') > atB('if _web and not stand_in:')
             && atB('if not _web and not stand_in and not study and not off:') < atB('if not _web and not stand_in and elo >= ENGINE_FROM and _sf != null:')
             && /var wait := 0 if paced else maxi\(120, roundi\(float\(GameState\.ladder\.seat_ms\(key\)\) \* 0\.35\)\)/.test(sysB)
             && /q\.paced \? 0 : Math\.max\(120, Math\.round\(\(s\.movetime \|\| 300\) \* 0\.35\)\)/.test(ttT),
            '…first, before Stockfish or the stand-in thinks, as the web brain plays it: fast but not instant (a third of their pace), never in a study, and on a clock the table\'s own pause instead');
          ok(/^[^#\n]*bash "\$S\/engine\.sh"/m.test(suiteT) && /\btablesf\b/.test(suiteT) && /\btablesfnone\b/.test(suiteT),
            '…and the suite plays it: engine.sh against the real Stockfish (every pace branch, a mate in one, a stopped search, nothing left running), and a game at Robert\'s table with it and without it');
          /* ⛔ FROM 800 A TRADE IS FINISHED, OFF THE WEB AS ON IT (his 12-10). The site's own: tests/takeback.check.js. */
          const trJ = (/var TRADES_FROM = (\d+);/.exec(engT) || [])[1] || '', trG = (/const TRADES_FROM := (\d+)/.exec(aiT) || [])[1] || '';
          const negaG = fnGd(aiT, '_nega'), bestG = fnGd(aiT, 'best_move');
          ok(trJ !== '' && trJ === trG && /trades: row\[0\] >= TRADES_FROM \};/.test(engT) && /"trades": int\(row\[0\]\) >= TRADES_FROM \}/.test(aiT)
             && /"took": to if capture else -1,/.test(ruT) && /var at := int\(S\.get\("took", -1\)\)\n\t\tif not bool\(P\.trades\) or at < 0 or sp >= beta:/.test(negaG)
             && /var owed: bool = bool\(P\.trades\) and took >= 0 and/.test(bestG) && /if P\.tilt > 0\.0 and not owed:/.test(bestG)
             && /var n: float = [^\n]* if P\.noise > 0\.0 and not owed else 0\.0\n(?:\t+[^\n]*\n){0,5}\t+var raw := -_nega\([^\n]*, -\(alpha - n\), 1, P\)\n[\s\S]*?\t+var sc := raw \+ n\n/.test(bestG)
             && /if owed\(S, moves\):\n\t\treturn \{\}/.test(fnGd(tsT, 'next'))
             && /if took >= 0 and elo >= ChessAI\.TRADES_FROM:/.test(thinkB)
             && /if _sf_owe != "" and uci\.substr\(2, 2\) != _sf_owe and top\.length\(\) >= 4 and top\.substr\(2, 2\) == _sf_owe:\n\t+uci = top\n/.test(fnGd(brT, '_process'))
             && /_pv_prev = _pv_last\n\t+_pv_last = w\[pv \+ 1\]\n/.test(fnGd(uciT, '_line')) && /_top = _pv_prev if _pv_prev != "" else _pv_last/.test(fnGd(uciT, '_line'))
             && /_pv_last = ""\n\t_pv_prev = ""/.test(fnGd(uciT, 'go')),
            '⛔ from ' + (trG || '?') + ' a trade is finished off the web as on it  (his 12-10: "above like 800, to exchange minor and major pieces almost all of the time")',
            'one threshold: the referee\'s took, the search clean mid-trade, the systems waiting, Stockfish\'s own first choice over its dice');
          /* ⭐ WHAT A PERSON DOES NOT SEE, ITS OWN READ, A LOST GAME RESIGNED (his 12-10, "do all five"): the site's numbers,
             and tests/ai.sh plays the port against the site's own functions */
          const aiJ = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-chess-ai.js'), 'utf8');
          const numsOf = (t) => ((t || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number).join();
          const reachJ = numsOf((/var REACH = \[([^\]]*)\]/.exec(aiJ) || [])[1]), reachG = numsOf((/const REACH := \[([^\]]*)\]/.exec(aiT) || [])[1]);
          const aimJ = (/var AIM = \{([^}]*)\}/.exec(aiJ) || [])[1] || '', aimG = (/const AIM := \{([^}]*)\}/.exec(aiT) || [])[1] || '';
          const aimOf = (t) => [...t.matchAll(/"?(\w+)"?: ([\d.]+)/g)].map((m) => m[1] + ' ' + Number(m[2])).join();
          ok(reachJ !== '' && reachJ === reachG && aimOf(aimJ) === aimOf(aimG) && aimOf(aimG).split(',').length === 4
             && /if ply == 1 and float\(P\.blind_now\) > 0\.0:/.test(fnGd(aiT, '_nega'))
             && /P\.blind_now = 0\.0 if owed else float\(P\.blind\)/.test(bestG) && /P\.root_to = int\(m\.to\)/.test(bestG)
             && /var raw = -nega\(child, d-1, -INF, -\(alpha - n\), 1, P\), sc = raw \+ n;/.test(aiJ)
             && /if raw > alpha - n:\s*\n\t+top = maxf\(top, raw\)\s*\n\t+else:\s*\n\t+bound\.append/.test(bestG)
             && /best\["eval_cp"\] = /.test(bestG),
            '⭐ off the web a person\'s blind spots are the site\'s: the same weights by reach and by what the reply lands on, at ply one, never on a take-back owed; and its own read the same way',
            reachG + ' · ' + aimOf(aimG));
          /* ⭐ A FAVORITE IDEA, NEVER UNDOING (his 12-10, #3): the plan a seed gives, how long it lasts, what it weighs, and the
             move it is told not to take back, the site's. tests/ai.sh plays its plans, reads and undos against the site's own */
          const aiJn = aiJ.replace(/\r\n/g, '\n'), ideaJ = (/function ideaFor\(S, P\)\{[\s\S]*?\n\}/.exec(aiJn) || [''])[0], ideaG = fnGd(aiT, '_idea_for');
          const plansOf = (s) => [...s.matchAll(/\[['"]([qrnbp])['"], (at|storm|posts\[[^\]]*\])\]/g)].map((m) => m[1] + ':' + m[2].replace(/>>>/g, '>>').replace(/\s/g, '')).join(' ');
          const postsOf = (s) => numsOf((/posts :?= ([^;\n]*)/.exec(s) || [])[1]);
          const imJ = (/var IDEA_MOVES = (\d+);/.exec(aiJn) || [])[1] || '', imG = (/const IDEA_MOVES := (\d+)/.exec(aiT) || [])[1] || '';
          const corT = gdTxt('tests/ai_corpus.js'), aitT = gdTxt('tests/ai_test.gd');
          ok(imJ !== '' && imJ === imG && plansOf(ideaJ).split(' ').length === 7 && plansOf(ideaJ) === plansOf(ideaG) && postsOf(ideaJ) === postsOf(ideaG)
             && ['0x85EBCA6B', '0xC2B2AE35', '0x9E3779B1'].every((k) => aiJn.includes(k) && aiT.includes(k))
             && /men<=6\) return null;/.test(ideaJ) && /if ek < 0 or men <= 6:\n\t\treturn \{\}/.test(ideaG)
             && /if\(P\.ideaNow\) s \+= \(P\.ideaNow\.side==='w'\? 1 : -1\) \* ideaBonus\(b, P\.ideaNow\);/.test(aiJn)
             && /if not I\.is_empty\(\):\n\t\ts \+= \(1\.0 if str\(I\.side\) == "w" else -1\.0\) \* _idea_bonus\(b, I\)\n\treturn s/.test(fnGd(aiT, 'eval_white'))
             && /if P\.tilt > 0\.0 and not owed:[\s\S]*?\n\tif float\(P\.idea\) > 0\.0 and P\.idea_seed != null:\n\t\tP\.idea_now = _idea_for\(S, P\)/.test(bestG)
             && /n -= P\.undo;/.test(aiJn) && /if float\(P\.undo\) > 0\.0 and bk\.size\(\) == 2 and int\(m\.from\) == int\(bk\[0\]\) and int\(m\.to\) == int\(bk\[1\]\):\n\t+n -= float\(P\.undo\)/.test(bestG)
             && /score -= ideaBonus\(E\.makeMove\(S, best\)\.b, P\.ideaNow\);/.test(aiJn) && /sv -= _idea_bonus\(ChessRules\.make_move\(S, best\)\.b, P\.idea_now\)/.test(bestG)
             && /AI\.ideaFor\(S\(fen\)/.test(corT) && /\t\t_ideas\(c\)\n/.test(aitT) && /A\._idea_for\(/.test(aitT),
            '⭐ off the web a seat keeps a favorite idea and does not undo its last move, as the site\'s: ' + (imG || '?') + ' moves a plan, the same seven plans by the same seed (tests/ai.sh plays them)',
            plansOf(ideaG));
          const plG = fnGd(aiT, 'plan_for');
          ok(/persona\.ideaSeed = st\.ideaSeed;\s*persona\.back = botBack\(st\);/.test(PT)
             && /function planFor\(persona, seed, list\) \{/.test(ttT) && /persona\.timeMs = ms; planFor\(persona, seed, list \|\| \[\]\);/.test(ttT)
             && /dialFor\(s, S, q\.clock \|\| null, q\.off \? \(\+q\.elo \|\| 0\) : 0, q\.seed, g\.list\)/.test(ttT)
             && /"seed": idea_seed,\s*\n\t+"paced": paced \}/.test(thinkB) && /persona\["time_ms"\] = 1500\n\tChessAI\.plan_for\(persona, idea_seed, moves\)/.test(thinkB)
             && /moves\[moves\.size\(\) - 2\] if moves\.size\(\) >= 2/.test(plG) && /list\[list\.length - 2\]/.test(ttT)
             && /idea_seed = randi\(\)/.test(fnGd(tabT, '_start')) && /idea_seed = int\(g\.get\("idea_seed", randi\(\)\)\)/.test(fnGd(tabT, '_resume'))
             && /"idea_seed": idea_seed \}\)/.test(fnGd(tabT, '_save')) && /_brain\.idea_seed = idea_seed\n\t_brain\.think\(/.test(fnGd(tabT, '_ask')),
            '⭐ …the seed drawn once a game and kept on the save, as the Park Tables keep theirs, and handed to whichever brain answers',
            'the stand-in\'s plan_for, the site\'s door (planFor), the Park Tables (botBack): its own last move is the one before yours');
          const resOf = (t) => [...(t || '').matchAll(/\[(\d+), \[([^\]]*)\]\]/g)].map((m) => m[1] + ':' + numsOf(m[2])).join(' ');
          const resJ = resOf((/var RESIGN = \[([\s\S]*?)\n\s*\];/.exec(engT) || [])[1]), resG = resOf((/const RESIGN := \[([\s\S]*?)\n\]/.exec(aiT) || [])[1]);
          const cfJ = (/var CONCEDE_FROM = (\d+);/.exec(engT) || [])[1] || '', cfG = (/const CONCEDE_FROM := (\d+)/.exec(aiT) || [])[1] || '';
          ok(resJ.split(' ').length === 4 && resJ === resG && cfJ !== '' && cfJ === cfG
             && numsOf((/var RESIGN_AT = \[([^\]]*)\]/.exec(engT) || [])[1]) === numsOf((/const RESIGN_AT := \[([^\]]*)\]/.exec(aiT) || [])[1])
             && /^[^#\n]*bash "\$S\/ai\.sh"/m.test(suiteT),
            '⭐ off the web a lost game is resigned on the site\'s numbers: from ' + (cfG || '?') + ', the same chance per move by band and by score (tests/ai.sh plays it)',
            resG);
          const omG = fnGd(tabT, '_theirs'), vdG = fnGd(tabT, '_verdict');
          ok(/var v := _verdict\(\)\s*\n\t+if v == "resign":\s*\n\t+_end\("1-0" if side == "w" else "0-1", "%s resigned\." % who\)\s*\n\t+return\s*\n\t+_apply\(m\)/.test(omG)
             && /if v == "draw" and result == "":\s*\n\t+offer = moves\.size\(\)/.test(omG)
             && /_brain\.answered_cp == null/.test(vdG) && /not _concedes\(\)/.test(vdG) && /ChessAI\.verdict_for_elo\(_seat_elo\(\)/.test(vdG)
             && /func _concedes\(\) -> bool:\s*\n\treturn false/.test(rd('battle_table.gd'))
             && /if mover == side:\s*\n\t+offer = 0/.test(fnGd(tabT, '_apply')) && /\n\toffer = 0/.test(fnGd(tabT, '_takeback'))
             && /if _offered\(\):\s*\n\t+tools = \[_btns\["draw_yes"\], _btns\["draw_no"\]\]/.test(fnGd(tabT, '_play_layout'))
             && /if best\.has\("eval_cp"\):\s*\n\t+answered_cp = int\(best\.eval_cp\)/.test(fnGd(brT, '_answer'))
             && /answered_cp = int\(d\.cp\)/.test(fnGd(brT, '_process')) && /ready\[tok\] = mv \? \{ uci: uci\(mv\), cp: mv\.evalCp/.test(ttT),
            '⭐ …and at the town\'s table a seat resigns instead of moving, offers a draw with its move, and your move declines it; never a Campaign army',
            'on a fresh score from whichever brain answered: the stand-in\'s own read, Stockfish\'s, the site\'s door');
          /* ⭐ THE STANDALONE WINDOWS BUILD  (his, 2026-10-28: "build a standalone windows build") */
          const presetT = gdTxt('export_presets.cfg'), projT = gdTxt('project.godot');
          const winP = (/\[preset\.\d+\]\n\nname="Windows Desktop"[\s\S]*?(?=\n\[preset\.\d+\]\n|$)/.exec(presetT) || [''])[0];
          const wdS = rd('state_worlds.gd'), znS2 = rd('zone.gd'), pcS = rd('puzzle_champ.gd'), gsS2 = rd('game_state.gd');
          const expT = gdTxt('tests/export_windows.sh'), tplT = gdTxt('tests/get_templates.py'), saT = gdTxt('tests/standalone.sh');
          ok(/platform="Windows Desktop"/.test(winP) && /custom_features="standalone"/.test(winP)
             && /include_filter="people\/lines\/\*\.txt"/.test(winP) && /binary_format\/architecture="x86_64"/.test(winP)
             && /^\[preset\.0\]\n\nname="Web"/.test(presetT) && /'--export-release', 'Web'/.test(fs.readFileSync(path.join(ROOT, 'tests/gen-checkertown.js'), 'utf8')),
            '⭐⭐ the standalone Windows build  (his 10-28): its own preset, marked "standalone", carrying everybody\'s lines, beside the Web one the site builds by name',
            'a preset without people/lines/*.txt ships a town where nobody says anything');
          ok(/static func no_site\(\) -> bool:\s*\n\treturn OS\.has_feature\("standalone"\)/.test(wdS)
             && /return LATER\.has\(at\) or \(no_site\(\) and at\.begins_with\("\/"\)\)/.test(fnGd(wdS, 'later'))
             && /if no_site\(\):\s*\n\t\treturn not in_town\(game\)/.test(fnGd(wdS, 'later_game'))
             && /TownPortal\.paint\(self, Vector2\.ZERO, size\.x \* 0\.5, dark\(\) or \(GameState\.worlds\.later\(url\) and not _at_table\(\)\)\)/.test(fnGd(rd('portal.gd'), '_draw'))
             && !/ring_later/.test(rd('portal.gd') + rd('home.gd') + rd('board_view.gd')),
            '⛑ …where there is no site, so every site page is later: its door says Building and its square is not asked, and the CEO waits on the squares won at the tables and the Puzzle Champ\'s own  (as Wes\'s was in the desktop program)',
            'every ring paints itself shut while its page is later; none is painted by a board any more');
          ok(/if not OS\.has_feature\("web"\) and not GameState\.worlds\.no_site\(\):\s*\n\t\tadd_child\(DevReferee\.new\(\)\)/.test(znS2)
             && /if worlds\.no_site\(\):\s*\n\t\tget_tree\(\)\.root\.title = "Checker Town"/.test(fnGd(gsS2, '_ready'))
             && /config\/name="CheckerTown"/.test(projT),
            '⛑⛑ …with no referee keys in it (W / L would settle a game nobody played), and its own name on the window while config/name keeps the save\'s folder');
          ok(/^boot_splash\/show_image=false$/m.test(projT) && /^boot_splash\/bg_color=Color\(0\.08627451, 0\.047058824, 0\.2, 1\)$/m.test(projT)
             && /^window\/size\/mode\.standalone=2$/m.test(projT),
            '…opening maximized, and with the site\'s own purple behind it at boot instead of Godot\'s logo  (his 09-09: "does it HAVE to show Godot loading screen")',
            '#160c33, the loading screen\'s');
          ok(/--export-release "Windows Desktop"/.test(expT) && /cp -r "\$SF" "\$NEW\/engine\/"/.test(expT)
             && /OUT="\$\{1:-\/c\/Users\/Nate\/Documents\/checker-town-windows\}"/.test(expT)
             && /mv "\$OUT" "\$OUT\.old" 2>\/dev\/null \|\| \{/.test(expT) && /timeout -k 5/.test(expT)
             && /if h\.hexdigest\(\) != SHA256:\s*\n\s*sys\.exit\("REFUSED/.test(tplT) && /KEEP = \["windows_release_x86_64\.exe"/.test(tplT),
            '…made by tests/export_windows.sh: outside every repo, Stockfish copied beside the .exe, built aside and swapped in, and never over one that is open (its templates fetched by digest, Windows only)');
          ok(/^[^#\n]*bash "\$S\/standalone\.sh"/m.test(suiteT) && /export_windows\.sh" "\$OUT" "\$S\/probes\/town"/.test(saT)
             && /grep -q 'config\/name="CheckerTownProbe"'/.test(saT)
             && ['title:Checker Town', 'referee:0', 'useat:640,950;bubble:Building. Not open to visitors.', 'jrows:The CEO is waiting in the far chair', 'brainis:stockfish', 'sfgone'].every((t) => saT.includes(t))
             && /referee:1/.test((/^  later\) SEQ="[^\n]*/m.exec(rd('tests/cases.sh')) || [''])[0]),
            '…and the suite plays the build itself: the probe copy exported with the same preset (its save, never his) and a game run inside the .exe, Stockfish found beside it');
          /* ⭐ ITS FRONT DOOR  (his, 2026-10-28: "Start growing the standalone build toward 1.0") */
          const fdT = rd('front_door.gd'), fadeT = rd('fade.gd');
          const fdLayer = +((/const LAYER := (\d+)/.exec(fdT) || [])[1] || 0), overAll = +((/const OVER_ALL := (\d+)/.exec(fadeT) || [])[1] || 0);
          const others = GD_ALL.filter((f) => f.endsWith('.gd') && !['front_door.gd', 'fade.gd'].includes(f))
            .map((f) => [...rd(f).matchAll(/^\s*layer = (\d+)/gm)].map((m) => +m[1])).flat();
          const topOther = others.length ? Math.max(...others) : 0;
          ok(/# ⭐ THE STANDALONE BUILD'S TITLE AND MENU[^\n]*\n\tif worlds\.no_site\(\):\s*\n\t\tFrontDoor\.open\(get_tree\(\)\)/.test(fnGd(gsS2, '_ready'))
             && /process_mode = Node\.PROCESS_MODE_ALWAYS/.test(fnGd(fdT, '_ready')) && /tree\.root\.add_child\.call_deferred\(FrontDoor\.new\(\)\)/.test(fnGd(fdT, 'open'))
             && fdLayer > topOther && fdLayer < overAll,
            '⭐⭐ …with a front door of its own: a title at launch and a menu over the game, only where there is no site, a child of the root over everything but the fade',
            'layer ' + fdLayer + ', over every other layer (' + topOther + ') and under the fade (' + overAll + ')');
          ok(/get_tree\(\)\.paused = true/.test(fnGd(fdT, '_show')) && /get_tree\(\)\.paused = false/.test(fnGd(fdT, 'hide_door'))
             && /\["play", "Continue" if GameState\.had_save or _played else "Play"\]/.test(fnGd(fdT, 'rows'))
             && /\["newgame", \("Yes, Start Save %d Over" % GameState\.save_slot\) if _armed else "New Game"\]/.test(fnGd(fdT, 'rows'))
             && /return \[\["resume", "Resume"\], full, sound, \["title", "Title Screen"\], \["quit", "Quit"\]\]/.test(fnGd(fdT, 'rows'))
             && /if GameState\.new_game_slot\(\) == GameState\.save_slot and not _armed:/.test(fnGd(fdT, 'act')),
            '…the desktop program\'s rows, word for word: Continue (Play the first time), New Game asking first with no save to spare, Full Screen, Sound, Quit; Resume and Title Screen over the game, which waits under it',
            'paused, so no energy drains and no clock runs');
          ok(/if \(down and key\.keycode == KEY_F1\) or Pad\.hit\(event, JOY_BUTTON_START\):/.test(fnGd(fdT, '_input'))
             && /elif shown == MENU and event\.is_action_pressed\("ui_cancel"\):\s*\n\t\thide_door\(\)/.test(fnGd(fdT, '_input'))
             && /key\.keycode == KEY_F11 or \(key\.keycode == KEY_ENTER and key\.alt_pressed\)/.test(fnGd(fdT, '_input'))
             && /"quit":\s*\n\t\t\tGameState\.save_state\(\)\s*\n\t\t\tget_tree\(\)\.quit\(\)/.test(fnGd(fdT, 'act'))
             && /if what == NOTIFICATION_WM_CLOSE_REQUEST:\s*\n\t\tsave_state\(\)/.test(fnGd(gsS2, '_notification'))
             && /had_save = FileAccess\.file_exists\(_path\(\)\)/.test(fnGd(gsS2, '_ready')) && !/had_save = true/.test(fnGd(gsS2, 'save_state')),
            '⛑ …F1 or Start for the menu (Esc or B puts it away), F11 or Alt+Enter for full screen, and Quit saves first, as the window\'s own close does now',
            'Continue reads the disk at launch: the game saves on its first frame, before any title is drawn');
          ok(['front:title', 'frontpick:Play', 'key:f1;front:menu', 'joy:start;wait:6;front:menu', 'fullscreen:1', 'frontpick:Title Screen', 'gs:money.ore=777;done;frontpick:Quit'].every((t) => saT.includes(t))
             && /^grep -q '"ore":777' "\$SAVE\/town\.json" 2>\/dev\/null \|\| \{ echo "SA FAIL Quit did not save"; FAILS=\$\(\(FAILS \+ 1\)\); \}$/m.test(saT)
             && /^\[ "\$DONES" = "1" \] \|\| \{/m.test(saT) && /front:absent/.test((/^  later\) SEQ="[^\n]*/m.exec(rd('tests/cases.sh')) || [''])[0]),
            '…and the suite opens it inside the .exe: the title, Play, the menu on F1 and on Start, full screen and back, the title again, and a Quit that ends the game with the run saved  (and the editor has none)');
          /* ⭐ THE DOOR ITSELF, run in node with the site's own referee, negamax, engine bridge, systems and dial */
          const rowsY = [];
          for (const chunk of yml.split(/\n- key:/).slice(1)) {
            /* ⚠ THE FILE ENDS ITS LINES IN CRLF: a value read to the end of the line keeps the CR, and "london" + CR is no system */
            const g = (k) => (new RegExp('\\n\\s+' + k + ':\\s*"?([^"\\r\\n]*)"?')).exec('\n' + chunk);
            rowsY.push({ key: chunk.trim().split(/\s/)[0], name: (g('name') || [])[1], elo: +((g('elo') || [])[1] || 0),
              sys_w: (g('sys_w') || [, ''])[1], sys_b: (g('sys_b') || [, ''])[1], movetime: +((g('movetime') || [])[1] || 0),
              adaptive: (g('adaptive') || [])[1] === 'true' });
          }
          const W2 = { _s: {} };
          const sbT = { localStorage: { getItem: (k) => W2._s[k] || null, setItem: (k, v) => { W2._s[k] = String(v); } },
            document: { getElementById: (id) => (id === 'ct-facts-data' ? { textContent: JSON.stringify(rowsY) } : null) } };
          sbT.window = sbT;
          for (const f of ['pjcc-chess.js', 'pjcc-chess-ai.js', 'pjcc-gauntlet-engine.js', 'pjcc-systems.js', 'pjcc-adapt.js', 'pjcc-towntable.js']) {
            new Function('self', 'window', 'module', 'document', 'localStorage', fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8'))(
              sbT, sbT, undefined, sbT.document, sbT.localStorage);
          }
          const TT = sbT.PJCCTownTable, CT = sbT.PJCCChess;
          const takeT = async (tok, ms) => {
            const t0 = Date.now();
            for (;;) {
              const r = TT.take(tok);
              if (r) return { r: JSON.parse(r), ms: Date.now() - t0 };
              if (Date.now() - t0 > ms) return null;
              await new Promise((res) => setTimeout(res, 15));
            }
          };
          const b0 = TT && TT.begin('maxwell');
          const a1 = TT ? await takeT(TT.think(JSON.stringify({ key: 'maxwell', fen0: CT.START_FEN, moves: '', clock: null, study: false })), 6000) : null;
          const fenS = '6k1/5ppp/8/8/8/8/1r6/R5K1 b - - 0 1';
          const a2 = TT ? await takeT(TT.think(JSON.stringify({ key: 'maxwell', fen0: fenS, moves: '', clock: null, study: true })), 9000) : null;
          const S2 = CT.parseFEN(fenS);
          const legal2 = !!(a2 && a2.r.uci && CT.findMove(S2, CT.sqFromName(a2.r.uci.slice(0, 2)), CT.sqFromName(a2.r.uci.slice(2, 4)), a2.r.uci[4] || null));
          if (TT) TT.finish(JSON.stringify({ key: 'maxwell', side: 'w', result: '1-0', moves: 'e2e4 e7e5', clean: true, study: false }));
          const beatenT = JSON.parse(W2._s['pjcc.pt.beaten.v1'] || '[]'), starsT = JSON.parse(W2._s['pjcc.pt.stars.v1'] || '{}');
          const gamesT = JSON.parse(W2._s['pjcc.pt.games.v1'] || '{}');
          const beforeT = JSON.stringify(W2._s);
          if (TT) TT.finish(JSON.stringify({ key: 'crockett', side: 'w', result: '1-0', moves: '', clean: true, study: true }));
          const studyWrote = JSON.stringify(W2._s) !== beforeT;
          if (TT) { TT.begin('auston'); TT.finish(JSON.stringify({ key: 'auston', side: 'b', result: '1-0', moves: 'e2e4', clean: true, study: false })); }
          const seedT = JSON.parse(W2._s['pjcc.adapt.v1'] || '{}');
          ok(b0 === 'ok' && !!a1 && a1.r.uci === 'd2d4' && a1.r.sys === true && a1.ms >= 100,
            '⭐ the door: Maxwell as White opens his London, d2d4, out of his own system and not in the same breath',
            a1 ? a1.r.uci + ' in ' + a1.ms + 'ms' : 'no answer');
          ok(!!a2 && legal2 && a2.r.sys === false,
            '…a study is no setup: the engine answers, and what it answers is legal', a2 ? a2.r.uci : 'no answer');
          ok(beatenT.includes('maxwell') && starsT.maxwell && starsT.maxwell.w === 'full' && gamesT.maxwell && gamesT.maxwell.moves === 'e2e4 e7e5'
             && !W2._s['pjcc.pt.last.v1'],
            '⭐ …and a win at the town\'s table leaves the site\'s own records: the beaten list, the full star for that color, the game for the replay door, never the result stamp the town polls');
          ok(!studyWrote && typeof seedT.auston === 'number',
            '…a study leaves none of them, and Auston keeps where she settled for next time');

          /* ⭐ THE PUZZLE CHAMP'S PUZZLES OFF THE WEB  (his, 2026-10-28: "yes please, continue" — the site's games brought
             into Godot, puzzles first): the room's own pool, the room's own rules, settled down the run's one path */
          const pzT = rd('puzzle_pool.gd'), tpzT = rd('table_puzzle.gd'), genT = gdTxt('tests/gen_puzzles.js');
          const forkT = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_fork.html'), 'utf8');
          const CPZ = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
          const pool = [...pzT.matchAll(/^\t\["([^"]+)", "([a-h1-8 ]+)", (\d+), "(\w+)", "([^"]+)", "([^"]+)"\],$/gm)]
            .map((m) => ({ fen: m[1], line: m[2].split(' '), rating: +m[3], cat: m[4], goal: m[5], explain: m[6] }));
          const motR = {}, motG = {};
          for (const m of forkT.matchAll(/\{ cat:'(\w+)',\s*icon:'[^']*',\s*color:'[^']*',\s*name:'([^']+)',\s*cue:'([^']+)',\s*explain:'([^']+)' \}/g)) motR[m[1]] = [m[2], m[3], m[4]];
          for (const m of pzT.matchAll(/^\t"(\w+)": \["([^"]+)", "([^"]+)", "([^"]+)"\],$/gm)) motG[m[1]] = [m[2], m[3], m[4]];
          const badP = [];
          for (const p of pool) {
            const S0 = CPZ.parseFEN(p.fen), mv0 = CPZ.legalMoves(S0);
            if (S0.turn !== 'w' || CPZ.inCheck(S0, 'w') || mv0.length < 8 || mv0.length > 40 || mv0.some((m) => m.promo || m.castle)) { badP.push(p.fen + ' (house rules)'); continue; }
            let S = S0, played = 0;
            for (const u of p.line) {
              const m = CPZ.findMove(S, CPZ.sqFromName(u.slice(0, 2)), CPZ.sqFromName(u.slice(2, 4)));
              if (!m) break;
              S = CPZ.makeMove(S, m); played++;
            }
            if (played !== p.line.length || p.line.length % 2 !== 1) badP.push(p.fen + ' (line)');
            if (p.cat === 'mate') {
              const mates = mv0.filter((m) => CPZ.isCheckmate(CPZ.makeMove(S0, m)));
              if (mates.length !== 1 || CPZ.nameFromSq(mates[0].from) + CPZ.nameFromSq(mates[0].to) !== p.line[0]) badP.push(p.fen + ' (mate)');
            }
            if (!/^(Mate in one\.|Win material\.|Win the (queen|rook|bishop|knight)\.)$/.test(p.goal) || !motG[p.cat]) badP.push(p.fen + ' (words)');
          }
          const bandsP = [450, 550, 650, 750, 850, 950, 1050, 1150, 1250].map((b) => pool.filter((p) => Math.abs(p.rating - b) <= 50).length);
          ok(pool.length >= 100 && pool.length === (pzT.match(/^\t\[/gm) || []).length && badP.length === 0 && bandsP.every((n) => n >= 12)
             && /GENERATED, DO NOT EDIT BY HAND: node tests\/gen_puzzles\.js/.test(pzT)
             && /\/assets\/games\/pjcc_fork\.html`/.test(genT) && /p = genPuzzle\(diff, rnd\)/.test(genT) && /Date\.now = \(\) => 0;/.test(genT)
             && JSON.stringify(Object.entries(motG).sort()) === JSON.stringify(Object.entries(motR).sort()) && Object.keys(motR).length === 6,
            '⭐⭐ off the web the Puzzle Champ sets the site\'s own puzzles  (his 10-28): Fork in the Road\'s generator made the pool and the site\'s referee proved it, replayed here move for move',
            pool.length + ' puzzles, ' + bandsP.join('/') + ' a band from 450 to 1250' + (badP.length ? '  BAD: ' + badP.slice(0, 3).join(' | ') : '') + '  · the room\'s six motifs word for word');
          ok(/if ChessRules\.to_uci\(m\) == line\[step\]:\s*\n\t\treturn true\s*\n\treturn line\.size\(\) == 1 and str\(p\.get\("cat", ""\)\) == "mate" and ChessRules\.is_checkmate\(ChessRules\.make_move\(S, m\)\)/.test(fnGd(tpzT, 'answers'))
             && /function isWinningAltMove\(p, b, fx, fy, tx, ty\)\{\s*\n\s*if \(p\.cat !== 'mate'\) return false;/.test(forkT) && /\} else if \(G\.p\.line\.length === 1 && isWinningAltMove\(/.test(forkT)
             && /return clean and not revealed and hints == 0/.test(fnGd(tpzT, 'earned')) && /const earned = G\.clean && !G\.revealed && G\.hintLevel === 0;/.test(forkT),
            '⭐ …answered by the room\'s rule: the stored move, or any mate in a mate in one, and the credit only for a solve with no wrong move, no hint and nothing revealed',
            'TablePuzzle.answers / earned, against isWinningAltMove and `earned` in pjcc_fork.html');
          ok(/if not puzzle\.is_empty\(\):\s*\n\t\t_answer\(hit\[0\]\)\s*\n\t\treturn/.test(fnGd(tabT, '_try')) && /var hit: Array = targets\.filter/.test(fnGd(tabT, '_press_square'))
             && /\t\t_apply\(m\)\s*\n\t\treturn\s*\n\t_spoil\(\)\s*\n\ttried = \{ "from": m\.from, "to": m\.to \}/.test(fnGd(tabT, '_answer'))
             && /G\.selected = null; G\.moves = null; spoil\(\); G\.wrong\+\+;/.test(forkT),
            '⛑ …a wrong move the rules allow costs the credit and leaves the board as it was, and one they do not is a piece put down  (his 07-28)');
          ok(/const HINT_WORDS := \["Hint", "Idea", "Reveal"\]/.test(tabT) && /hints \+= 1\s*\n\t_spoil\(\)/.test(fnGd(tabT, '_hint'))
             && /if hints >= HINT_WORDS\.size\(\):\s*\n\t\trevealed = true/.test(fnGd(tabT, '_hint'))
             && /lvl <= 0 \? '[^']*Hint' : lvl === 1 \? '[^']*Idea' : '[^']*Reveal'/.test(forkT)
             && /const REPLY := 0\.38/.test(tabT) && /G\.step\+\+; G\.phase = 'await'; G\.wrong = 0; \}\), 380\)/.test(forkT),
            '…the room\'s three hints, each costing it (the piece ringed, the motif named, the move played), and its reply a beat after yours');
          /* ⭐ HIS RULE, 10-29: "Making the wrong move, whether they get up mid-puzzle or not, counts against them. leaving a
             puzzle that can still be correctly solved costs nothing." */
          ok(/func _spoil\(\) -> void:\s*\n\tclean = false\s*\n\tif not _settled:\s*\n\t\t_settled = true\s*\n\t\tGameState\.challenge\.puzzle_settled\(false, int\(puzzle\.rating\)\)/.test(tabT)
             && /if not _settled:\s*\n\t\t_settled = true\s*\n\t\tGameState\.challenge\.puzzle_settled\(_earned\(\), int\(puzzle\.rating\)\)/.test(fnGd(tabT, '_puzzle_over'))
             && /\t_settled = false\n/.test(fnGd(tabT, '_set_puzzle'))
             && /function spoil\(\)\{ G\.clean = false; settleOnce\(false\); \}/.test(forkT) && /function settleOnce\(earned\)\{\s*\n\s*if \(G\.settled\) return;\s*\n\s*G\.settled = true;/.test(forkT)
             && /logForTown\(earned\);/.test(forkT) && /settleOnce\(earned\);/.test(forkT),
            '⭐⭐ a wrong move or a hint counts against you the moment it is made, at the table and in the room: getting up or shutting the tab after it changes nothing, and a puzzle left clean costs nothing  (his 10-29)',
            'settled once: the solve after a spoil does not count the same puzzle twice');
          ok(/if clean:\s*\n\t\tpuzzles_clean \+= 1\s*\n\t\tGameState\.money\.deed_puzzles\(1\)\s*\n\t\tGameState\.board\.check_town_unlocks\(\)\s*\n\tGameState\.site_settle_puzzle\(rating, clean\)\s*\n\tif puzzle_running\(\):\s*\n\t\tpuzzle_report\(clean, Time\.get_unix_time_from_system\(\)\)/.test(fnGd(chT, 'puzzle_settled'))
             && /var i := TablePuzzle\.pick\(GameState\.ladder\.rating, puzzles_seen\)/.test(fnGd(chT, 'next_puzzle'))
             && !/later\(/.test(fnGd(pcS, 'menu')),
            '⭐ …settled down one path: the run hears every one through puzzle_report, and a clean one is a deed for a favor or a bounty and a step toward his square',
            'set at your rating, never twice in a sitting');
          const gsAll = rd('game_state.gd'), brdT = rd('state_board.gd'), jrnT = rd('journal.gd');
          ok(/if not OS\.has_feature\("web"\) or rating <= 0:\s*\n\t\treturn/.test(fnGd(gsAll, 'site_settle_puzzle'))
             && /if \(P && P\.settlePuzzle\) P\.settlePuzzle\(r, s\);/.test(fnGd(gsAll, 'site_settle_puzzle')) && /% \[rating, 1 if clean else 0\]/.test(fnGd(gsAll, 'site_settle_puzzle'))
             && /PJCC\.settlePuzzle\(G\.p\.rating, score\)/.test(forkT),
            '⭐ …and on the website a puzzle at the table is one of the site\'s: its puzzle rating settles through the room\'s own PJCC.settlePuzzle, a full score only for a clean solve  (his 10-29: "give the website the table, too")');
          ok(/"un": \["fork-in-the-road", 20\], "un_say": "solve 20 of the Puzzle Champ's puzzles"/.test(brdT)
             && /return \{ "fork-in-the-road": GameState\.challenge\.puzzles_clean, "trainer-pirc": TablePirc\.held_count\(\),\s*"shogi-island": TableShogi\.best\(\), "sand-mine-depths": TableMine\.best_score\(\), "the-gauntlet": GameState\.dogs\.tower \}/.test(fnGd(brdT, 'town_scores'))
             && /const IN_TOWN := \["fork-in-the-road", "trainer-pirc", "shogi-island", "sand-mine-depths"\]/.test(wdS)
             && /for g in own:\s*\n\t\t_scores\[g\] = maxi\(int\(_scores\.get\(g, 0\)\), int\(own\[g\]\)\)/.test(fnGd(jrnT, 'open'))
             && /if GameState\.worlds\.in_town\(GameState\.board\.game_at\(i\)\):/.test(fnGd(jrnT, '_next_step'))
             && /\btablesys champrun champmiss champone champleave champforfeit champhint champsquare champphone\b/.test(suiteT),
            '⭐⭐ the Puzzle Champ\'s own square is won at his table: the twentieth clean puzzle there fills it, in every build, the Journal counting toward it  (his 10-29: "Champs own square: yes, go ahead on that")',
            'on the website the site\'s road still buys it too; two counts, never summed');
          ok(/"puzzles_clean": challenge\.puzzles_clean/.test(fnGd(gsAll, 'save_state')) && /challenge\.puzzles_clean = maxi\(0, int\(d\.get\("puzzles_clean", 0\)\)\)/.test(fnGd(gsAll, 'load_state'))
             && /"puzzles_clean": challenge\.puzzles_clean/.test(fnGd(gsAll, 'push_to_site'))
             && /if int\(d\.get\("puzzles_clean", 0\)\) > challenge\.puzzles_clean:/.test(fnGd(gsAll, 'merge_in'))
             && /local\.puzzles_clean = Math\.max\(\+local\.puzzles_clean \|\| 0, \+remote\.puzzles_clean \|\| 0\);/.test(PROF),
            '…and the count is earned, so it saves, syncs and merges by the max on both sides');
          ok(/if not puzzle\.is_empty\(\):\s*\n\t\t_puzzle_moved\(\)\s*\n\t\treturn\s*\n\tif lesson != "":\s*\n\t\t_lesson_moved\(\)\s*\n\t\treturn\s*\n\tvar r := _result\(S, int\(reps\[k\]\)\)/.test(fnGd(tabT, '_apply'))
             && /func _result\(s0: Dictionary, rep: int\) -> String:\s*\n\treturn ChessRules\.game_result\(s0, rep\)/.test(tabT)
             && !/pending/.test(fnGd(chT, 'sit_puzzle')) && /GameState\.challenge\.puzzle_wanted\.connect\(_open_errand\)/.test(znT),
            '⚠ …a puzzle is not an errand: never saved, and one left clean counts nothing');
          ok(/var t := _table_up\(\)\s*\n\tif t != null:\s*\n\t\t_hold_say\(t, "puzzle", \[streak, done, won\]\)/.test(fnGd(znT, '_report_puzzle'))
             && /if t != null:\s*\n\t\t_hold_say\(t, "square", said\)/.test(fnGd(znT, '_report_site_slot'))
             && /if h\.has\("square"\):\s*\n\t\tparts\.append\(str\(h\["square"\]\)\)/.test(fnGd(znT, '_say_held'))
             && fnGd(znT, '_say_held').indexOf('parts.append(str(h["square"]))') < fnGd(znT, '_say_held').indexOf('parts.append(_puzzle_words(')
             && /_ui\.say\("  "\.join\(parts\)/.test(fnGd(znT, '_say_held'))
             && /t\.closed\.connect\(_flush_paid, CONNECT_ONE_SHOT\)/.test(fnGd(znT, '_flush_paid'))
             && /if n is TownTable and n\.is_in_group\("town_cover"\):/.test(fnGd(znT, '_table_up')),
            '…and what the town says about it (his square, the count, the oars, a bounty paid) waits until you get up, in one line, the square first: under the table nobody reads it');
          ok(/^[^#\n]*bash "\$S\/puzzles\.sh"/m.test(suiteT)
             && saT.includes('use:Puzzle Champ;pick:Set me three') && saT.includes('puzzlesolve;tableis:clean:true;streak:1')
             && saT.includes("jrows:Solve 20 of the Puzzle Champ's puzzles.")
             && /bad\("#%d: %d mates here, the site's referee found one \(%s\)"/.test(gdTxt('tests/puzzles_test.gd')),
            '…and the suite plays them: the pool against the game\'s own rules (puzzles.sh), three straight for the oars, a miss, the hints, getting up clean and after a wrong move, his square, a phone, and one solved inside the standalone .exe');

          /* ⭐ SAVES, READY FOR STEAM  (his, 2026-10-29: "do whatever is needed for an eventual STeam release") */
          ok(/^config\/use_custom_user_dir\.standalone=true$/m.test(projT) && /^config\/custom_user_dir_name\.standalone="McPuppy Studios\/Checker Town"$/m.test(projT)
             && !/^config\/use_custom_user_dir=/m.test(projT)
             && /REAL_DIR = 'config\/custom_user_dir_name\.standalone="McPuppy Studios\/Checker Town"'/.test(mkT)
             && /src = src\.replace\(REAL_DIR, 'config\/custom_user_dir_name\.standalone="McPuppy Studios\/Checker Town Probe"'\)/.test(mkT)
             && /grep -q 'config\/custom_user_dir_name\.standalone="McPuppy Studios\/Checker Town Probe"'/.test(saT),
            '⭐⭐ the standalone build keeps its saves in a folder of its own for Steam Cloud to sync (%APPDATA%/McPuppy Studios/Checker Town), and the editor keeps its own  (his 10-29)',
            '⛑ the probe copy renames it too, and the standalone test refuses to run a copy that has not');
          ok(/if not worlds\.no_site\(\):\s*\n\t\treturn/.test(fnGd(gsAll, '_carry_old_saves'))
             && /for f in CARRIED\.slice\(0, 4\):\s*\n\t\tif FileAccess\.file_exists\("user:\/\/" \+ f\):\s*\n\t\t\treturn/.test(fnGd(gsAll, '_carry_old_saves'))
             && /DirAccess\.copy_absolute\(old\.path_join\(f\), ProjectSettings\.globalize_path\("user:\/\/" \+ f\)\)/.test(fnGd(gsAll, '_carry_old_saves'))
             && !/rename_absolute|remove_absolute/.test(fnGd(gsAll, '_carry_old_saves'))
             && /\t_carry_old_saves\(\)\n\tsave_slot = _read_slot\(\)/.test(fnGd(gsAll, '_ready'))
             && saT.includes('SA FAIL the carry moved the old save instead of copying it') && saT.includes('SA FAIL the standalone build wrote the editor\'s folder'),
            '…and a first launch with nothing there COPIES the saves it used to share with the editor, never moving them, before any save is read');
          ok(/const SAVE_VERSION := 1/.test(gsAll) && /"run": run_began, "v": SAVE_VERSION/.test(fnGd(gsAll, 'save_state'))
             && /_upgrade\(d, int\(d\.get\("v", 0\)\)\)/.test(fnGd(gsAll, 'load_state'))
             && !/"v":/.test(fnGd(gsAll, 'push_to_site'))
             && /"run": 1792000000, "v": 1,/.test(gdTxt('tests/savefix.py')) && saT.includes('SA FAIL the save does not say which version wrote it'),
            '…and every save says which version of the game wrote it, so a patch can upgrade an old one instead of misreading it');
          ok(/REAL2="\$APPDATA\/McPuppy Studios\/Checker Town"/.test(suiteT) && /"\$REAL2\/town\.json"/.test(suiteT),
            '⛑ …and the suite watches his real standalone folder as it watches the editor\'s');

          /* ⭐ MICHAEL'S PIRC AT THE ACADEMY'S TABLE  (his, 2026-10-29: "now start importing games … dealer's choice") */
          const pbT = rd('pirc_book.gd'), tpT = rd('table_pirc.gd'), doorT = rd('door.gd'), acadT = rd('academy.gd');
          const trainT = fs.readFileSync(path.join(ROOT, 'academy-opening-trainer.html'), 'utf8');
          const BOOKS = require(path.join(ROOT, 'assets/js/pjcc-pirc-book.js')), CHS = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
          const SYSP = require(path.join(ROOT, 'assets/js/pjcc-systems.js'));
          const S_ = '("(?:[^"\\\\]|\\\\.)*")';
          const linesG = [...pbT.matchAll(new RegExp('\\{ "id": ' + S_ + ', "name": ' + S_ + ', "eco": ' + S_ + ', "white": ' + S_ + ',\\n\\t  "note": ' + S_ +
            ', "moves": ' + S_ + ',\\n\\t  "why": ' + S_ + ',\\n\\t  "plan": ' + S_ + ' \\},', 'g'))]
            .map((m) => m.slice(1, 9).map((x) => JSON.parse(x)));
          const linesS = BOOKS.all().map((v) => [v.id, v.name, v.eco, v.white, v.note,
            v.plies.map((p) => CHS.nameFromSq(p.from) + CHS.nameFromSq(p.to) + (p.promo ? String(p.promo).toLowerCase() : '')).join(' '), v.why, v.plan]);
          const levelsG = [...pbT.matchAll(new RegExp('\\{ "id": (\\d+), "name": ' + S_ + ', "elo": (\\d+), "movetime": (\\d+), "blurb": ' + S_ + ' \\},', 'g'))]
            .map((m) => [+m[1], JSON.parse(m[2]), +m[3], +m[4], JSON.parse(m[5])]);
          const levelsS = BOOKS.LEVELS.map((L) => [L.id, L.name, L.elo, L.movetime, L.blurb]);
          const prepG = [...pbT.matchAll(new RegExp('\\{ "key": ' + S_ + ', "name": ' + S_ + ', "elo": (\\d+), "line": ' + S_ + ' \\},', 'g'))]
            .map((m) => [JSON.parse(m[1]), JSON.parse(m[2]), +m[3], JSON.parse(m[4])]);
          const prepS = [];
          for (const chunk of fs.readFileSync(path.join(ROOT, '_data/regulars.yml'), 'utf8').replace(/\r\n/g, '\n').split(/\n- key:/).slice(1)) {
            const g = (k) => ((new RegExp('\\n\\s+' + k + ':\\s*"?([^"\\n]*)"?')).exec('\n' + chunk) || [])[1];
            const ln = g('sys_w') ? SYSP.pircVariation(g('sys_w')) : null;
            const key = chunk.trim().split(/\s/)[0];   // the town's own name for the seat, as gen_pirc.js writes it
            const townWho = ((new RegExp('"who": "([^"]+)",\\s*"key": "' + key + '"')).exec(gdTxt('core/state/state_board.gd')) || [])[1];
            if (ln) prepS.push([key, townWho || g('name'), +g('elo'), ln]);
          }
          ok(linesG.length === 6 && JSON.stringify(linesG) === JSON.stringify(linesS) && JSON.stringify(levelsG) === JSON.stringify(levelsS)
             && JSON.stringify(prepG) === JSON.stringify(prepS) && prepS.length >= 1
             && pbT.includes('const CREED := ' + JSON.stringify(BOOKS.CREED)) && pbT.includes('const TEACHER := "Michael"')
             && /GENERATED, DO NOT EDIT BY HAND: node tests\/gen_pirc\.js/.test(pbT) && /const lines = BOOK\.all\(\);/.test(gdTxt('tests/gen_pirc.js')),
            '⭐⭐ Michael\'s Pirc is played at a table in the Academy off the web  (his 10-29: "start importing games … dealer\'s choice"): the site\'s own book, every line as the site\'s referee resolves it, its six opponents and the regulars it prepares you for',
            linesG.length + ' lines · ' + levelsG.length + ' levels · ' + prepG.map((p) => p[0] + '→' + p[3]).join(' '));
          ok(/if not helped and TablePirc\.grant_known\(pick_line\):\s*\n\t\tearned = "known"/.test(fnGd(tabT, '_to_play'))
             && /if \(!G\.helped && grantKnown\(G\.v\.id, USER\)\) G\.earned = 'known';/.test(trainT)
             && /if lesson != "" and _won\(\) and not helped and _book_done and TablePirc\.grant_held\(pick_line, int\(opp\.elo\)\):/.test(fnGd(tabT, '_end'))
             && /if \(loser !== USER && !G\.helped && grantHeld\(G\.v\.id, G\.lvl\.elo, USER\)\) G\.earned = 'held';/.test(trainT)
             && /if not known\(id\) or held\(id\) >= elo:\s*\n\t\treturn false/.test(fnGd(tpT, 'grant_held'))
             && /if \(!all\[id\] \|\| !all\[id\]\[f\.known\]\) return false;[^\n]*\n\s*if \(\(all\[id\]\[f\.held\] \|\| 0\) >= elo\) return false;/.test(trainT),
            '⭐ …and its two marks are the room\'s: the whole line walked with no help is in your book; then the game won with no help holds it, at that opponent\'s rating, only ever upward, and never before it is known');
          ok(/\n\thelped = true\n\twrong = ChessRules\.to_san\(S, m\)/.test(fnGd(tabT, '_book_answer'))
             && /\n\thelped = true\n\thint_san = ChessRules\.to_san\(S, m\)/.test(fnGd(tabT, '_lesson_hint'))
             && /\thelped = skip\n/.test(fnGd(tabT, '_start_lesson')) && /\n\thelped = true\n/.test(fnGd(tabT, '_lesson_takeback'))
             && (trainT.match(/G\.helped = 1;/g) || []).length >= 4
             && /while back < 2 and target > book\.size\(\):/.test(fnGd(tabT, '_lesson_takeback')) && /while \(back < 2 && target > floor\)/.test(trainT)
             && /const BOOK_BEAT := 0\.48/.test(tabT) && /applyBookPly\(\);\s*\n\s*render\(\);\s*\n\s*tick\(\);\s*\n\s*\}, 480\);/.test(trainT)
             && /if absi\(int\(l\["elo"\]\) - int\(p\["elo"\]\)\) < absi\(int\(near\["elo"\]\) - int\(p\["elo"\]\)\):/.test(fnGd(tpT, 'opponent_for'))
             && /Math\.abs\(LEVELS\[q\]\.elo - reg\.elo\) < Math\.abs\(near\.elo - reg\.elo\)/.test(trainT),
            '…one flag decides both, as in the room: a wrong move in the walk (the board stays), a hint, a skip, a take-back (a pair, never back into the book); White\'s book moves a beat apart; a regular at his own rating at the nearest rung\'s pace');
          const wordsP = ['The Opening Trainer', 'Six ways White meets the Pirc. Each one walks you to its main position.', 'Start the Walk-In',
            'Skip to the Position', 'Show Me the Move', 'White is playing the line…', ' is legal, but ', ' goes another way. Try again — or press ',
            'Book over — the game is yours.', 'You are in check.', ' Get out of it.', 'Checkmate. White got there first.',
            'Checkmate — you won it. That is the Pirc doing its job.', 'Win from here and it fills in.', '(No mark for this game — you took help.)',
            'What he actually plays, at what he is actually rated.', 'Draw — the fifty-move rule', 'Draw — threefold repetition'];
          const missingP = wordsP.filter((w) => !tabT.includes(w) || !trainT.includes(w));
          ok(missingP.length === 0, '…in the room\'s own words', missingP.join(' | ') || wordsP.length + ' phrases, both sides');
          ok(/if lesson != "" and not OS\.has_feature\("web"\):\s*\n\t\tGameState\.challenge\.sit_lesson\(lesson\)\s*\n\t\treturn/.test(fnGd(doorT, 'interact'))
             && fnGd(doorT, 'interact').indexOf('sit_lesson') < fnGd(doorT, 'interact').indexOf('GameState.worlds.later(')
             && /"\/academy\/opening-trainer\/",\s*\n\t\tVector2\(330\.0, -H \+ 200\.0\), Color\("5d2f3a"\)\)\.lesson = "pirc"/.test(acadT)
             && /var held: int = maxi\(GameState\.site_score\("trainer-pirc"\), TablePirc\.held_count\(\)\)/.test(acadT)
             && /GameState\.challenge\.lesson_wanted\.connect\(_open_errand\)/.test(znT) && /\t_brain\.pace_ms = int\(opp\["movetime"\]\)/.test(fnGd(tabT, '_start_lesson')),
            '⭐ …through the Academy\'s own Lesson 3 door, never "later" off the web (on the website the door still opens the site\'s room), its noticeboard counting both books, the opponent at its own pace');
          ok(/const PATH := "user:\/\/pirc\.json"/.test(tpT) && !/pirc/.test(fnGd(gsAll, 'save_state'))
             && /"\$SAVE\/pirc\.json"/.test(gdTxt('tests/cases.sh')) && /"\$SAVE\/pirc\.json"/.test(saT)
             && /^[^#\n]*bash "\$S\/pirc\.sh"/m.test(suiteT) && ['pircwalk', 'pircwrong', 'pircprep', 'pircsquare', 'pircphone'].every((c) => new RegExp('\\b' + c + '\\b').test(suiteT))
             && saT.includes('jrows:Hold all six Pirc lines in the Academy.'),
            '…your book is yours, not a save\'s, as on the site (one for all three, user://pirc.json, every test starting without one), and the suite plays it: the lines under the game\'s rules (pirc.sh), a clean walk won and held, a correction, a hint, a skip, a take-back, Robert, Michael\'s square, a phone, and the standalone CEO waiting on it');

          /* ⭐ MATSU'S DOJO AT A TABLE ON SHOGI ISLAND  (his, 2026-10-29: "now start importing games … dealer's choice") */
          const djSbT = rd('shogi_book.gd'), djStT = rd('shogi_table.gd'), djSlT = rd('shogi_lessons.gd'), djTsT = rd('table_shogi.gd');
          const djTtT = rd('town_table.gd'), djIslT = rd('island.gd');
          const djCloud = (/\n- \*\*What Steam Cloud should sync\*\*[\s\S]*?(?=\n- \*\*)/.exec(gdTxt('README.md')) || [''])[0];
          const djShogiPage = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_shogi.html'), 'utf8').replace(/\r\n/g, '\n');
          const djShogiSrc = (djShogiPage.match(/<script>\s*("use strict";[\s\S]*)<\/script>/) || [])[1] || '';
          const djShogiSha = require('crypto').createHash('sha1').update(djShogiSrc).digest('hex');
          const djSVM = require('vm'), djSV = djSVM.createContext({});
          djSVM.runInContext(djShogiSrc, djSV);
          const djSR = (e) => djSVM.runInContext(e, djSV);
          const djGdLine = (name) => { const m = new RegExp('\\nconst ' + name + ' := (.*)\\n').exec(djSbT); try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; } };
          const djGdRows = (name) => { const m = new RegExp('\\nconst ' + name + ' := \\[\\n([\\s\\S]*?)\\n\\]').exec(djSbT);
            try { return m ? m[1].split('\n').map((l) => JSON.parse(l.trim().replace(/,$/, ''))) : []; } catch (e) { return []; } };
          const djShTypes = djSR('BASE_T').concat(djSR('PROMO_T'));
          const djPageOf = (o) => { const out = {}; for (const t of djShTypes) out[t] = djSR(o)[t]; return out; };
          const djRanksP = [];
          for (let n = 0, last = null; n <= 200; n++) { const r = djSR('rankFor(' + n + ')'); if (r !== last) { djRanksP.push([n, r]); last = r; } }
          const djThemeP = JSON.parse((djShogiPage.match(/function themeLevel\(\)\{[^}]*var th=(\[[\d,]+\])/) || [])[1] || 'null');
          const djSecB = (/\nconst SECTIONS := (\[[\s\S]*?\n\])\n/.exec(djSbT) || [])[1] || '[]';
          let djSecG = null;
          try { djSecG = JSON.parse(djSecB.replace(/,(\s*[\]}])/g, '$1')); } catch (e) { djSecG = null; }
          const djSecP = djSR('SECTIONS').map((x) => ({ key: x.key, jp: x.jp, en: x.en, items: x.items.map((i) => ({ jp: i.jp, en: i.en })) }));
          const djJ = JSON.stringify;
          ok(djSbT.includes('const ENGINE := "' + djShogiSha + '"') && /GENERATED, DO NOT EDIT BY HAND: node tests\/gen_shogi\.js/.test(djSbT)
             && djJ(djGdLine('GLYPH')) === djJ(djPageOf('GLYPH')) && djJ(djGdLine('NAME')) === djJ(djPageOf('NAME')) && djJ(djGdLine('DESC')) === djJ(djPageOf('DESC'))
             && djJ(djGdLine('BASE_T')) === djJ(djSR('BASE_T')) && djJ(djGdLine('PROMO_T')) === djJ(djSR('PROMO_T')) && djJ(djSecG) === djJ(djSecP)
             && djJ(djGdLine('RANKS')) === djJ(djRanksP) && djJ(djGdLine('THEME')) === djJ(djThemeP)
             && new RegExp('\\nconst UNLOCK_AT := ' + djSR('UNLOCK_AT') + '\\n').test(djSbT) && new RegExp('\\nconst MATCH_UNLOCK_AT := ' + djSR('MATCH_UNLOCK_AT') + '\\n').test(djSbT),
            '⭐⭐ Matsu\'s dojo is played at a table on Shogi Island off the web  (his 10-29: "start importing games … dealer\'s choice"): its book written by THIS page\'s own engine (rerun gen_shogi.js when the page changes), the codex, the pieces\' names, the ranks and the board\'s dressing word for word',
            'engine ' + djShogiSha.slice(0, 10) + ' · ' + djSecP.reduce((n, x) => n + x.items.length, 0) + ' codex lines');
          const djTSB = djGdRows('TSUME'), djMTB = djGdRows('MATE'), djLibP = djSR('TSUME_LIB');
          const djBOf = (b) => { const o = {}; for (const k of Object.keys(b)) o[k] = b[k].t + (b[k].s === 'P' ? '' : '@'); return o; };
          const djMvS = (m) => (m.drop ? m.drop + '*' + m.to : m.from + '-' + m.to + (m.promote ? '+' : ''));
          ok(djTSB.length === djLibP.length && djTSB.every((t, i) => djJ(t.b) === djJ(djBOf(djLibP[i].b)) && djJ(t.hand) === djJ(djLibP[i].hand) && djJ(t.def) === djJ(djLibP[i].defHand)
               && t.k === djLibP[i].k && t.n === djLibP[i].n && t.first === djMvS(djLibP[i].first) && !!t.tree[t.first.replace(/\+$/, '')]),
            '…its mates in three are the page\'s own library, each with its key move among the answers the page\'s judge accepts', djTSB.length + ' of ' + djLibP.length);
          /* ⚠ EVERY MATE-IN-ONE RE-JUDGED HERE, by the room's own judge (tsumeAcceptMove at one move): every press it accepts and nothing else */
          djSVM.runInContext(`function __j1(st0, m){
            var cands=[];
            if(m.drop){ cands=[{drop:m.drop, to:m.to}]; }
            else { var pc=st0.b[m.from], pf=rc(m.from), pt=rc(m.to);
              var canP=canPromoteT(pc.t)&&(inZone(pf[0],'P')||inZone(pt[0],'P')), forced=mustPromote(pc.t, pt[0],'P');
              if(forced) cands=[{from:m.from,to:m.to,promote:true}];
              else { cands=[{from:m.from,to:m.to,promote:false}]; if(canP) cands.push({from:m.from,to:m.to,promote:true}); } }
            for(var i=0;i<cands.length;i++){ var cm=cands[i]; var p1=applyFull(st0, cm);
              if(!inCheck(p1.b,'E')) continue;
              if(defenderEscapes(p1).length===0){ if(cm.drop==='P') continue; return cm; } }
            return null; }
          function __tree1(e){ var b={}; for(var k in e.b){ var v=e.b[k]; b[k]={t:v.replace('@',''), s:(v.slice(-1)==='@'?'E':'P')}; }
            var st={b:b, hand:{P:e.hand.slice(), E:e.def.slice()}, turn:'P'}, out={};
            for(var k2 in b){ if(b[k2].s!=='P') continue; var p=rc(k2), ds=destsFor(b,p[0],p[1]);
              for(var i=0;i<ds.length;i++){ var r=__j1(st,{from:k2,to:ds[i]}); if(r) out[k2+'-'+ds[i]]={mate:(r.from+'-'+r.to+(r.promote?'+':''))}; } }
            var seen={};
            for(var h=0;h<st.hand.P.length;h++){ var t=st.hand.P[h]; if(seen[t]) continue; seen[t]=1; var dd=dropDests(b,t,'P');
              for(var j=0;j<dd.length;j++){ var r2=__j1(st,{drop:t,to:dd[j]}); if(r2) out[t+'*'+dd[j]]={mate:(t+'*'+dd[j])}; } }
            return out; }`, djSV);
          const djMateOff = djMTB.filter((e) => djJ(JSON.parse(djSR('JSON.stringify(__tree1(' + djJ(e) + '))'))) !== djJ(e.tree) || !e.firsts.length || !e.tree[e.firsts[0].replace(/\+$/, '')]);
          ok(djMTB.length >= 150 && djMateOff.length === 0,
            '…and its mates in one are the page\'s own generator\'s, every answer re-judged by the room\'s judge: all it accepts, and nothing it does not',
            djMTB.length + ' problems' + (djMateOff.length ? ', ' + djMateOff.length + ' off' : ''));
          const djStF = (n) => fnGd(djStT, n);
          ok(/else:\s*\n\t\t_say\("おしい — " \+ msg, "no"\)\s*\n\t\tsel = \{\}/.test(djStF('_commit_move'))
             && /else \{ fb\.textContent='おしい — '\+msg; fb\.className='fb no'; sel=null; paint\(\); renderHand\(\); \}/.test(djShogiPage)
             && /if e == null:[\s\S]*?\n\t\tsel = \{\}\n\t\t_layout\(\)\n\t\treturn/.test(djStF('_tsume_commit')) && !/locked = true/.test((/if e == null:[\s\S]*?\n\t\treturn/.exec(djStF('_tsume_commit')) || [''])[0])
             && /^func _check_move\(\) -> void:\s*\n\tlocked = true/.test(djStF('_check_move')) && /next_up = true/.test(djStF('_check_move'))
             && /locked = true/.test(djStF('_show_me')) && /next_up = true/.test(djStF('_show_me')) && !/_on_solved\(\)/.test(djStF('_show_me'))
             && /afterSolveButton\(\);  \/\/ lets you move on \(no solve credit\)/.test(djShogiPage)
             && /var e = \(prob\["node"\] as Dictionary\)\.get\(ShogiRules\.press_of\(m\)\)/.test(djStF('_tsume_commit')) && !/solve_tsume|defender_escapes/.test(djStT),
            '⭐ …and the room\'s rules, not the Puzzle Champ\'s: a wrong move only says おしい and you try again, Show me moves you on for no credit, a piece\'s squares are checked once, and a mate is answered from the book, never searched');
          const djWordsS = ['正解！ Correct.', 'That doesn’t capture the marked piece — move onto it.', 'No check yet — the King isn’t attacked. Try another move.',
            'おしい — give check with no escape for the King.', 'おしい — that doesn’t force mate. Every move must check and keep the net closed.', '詰み！ Checkmate.',
            '王手！ Check — the King answers. Find the next blow (', ' to go).', ' (the key move)', ' (promote)', 'Tap every square the ', ' can move to.',
            'Capture the marked enemy — tap your piece, then its target.', 'Give check — tap your piece, then a square that attacks the King.',
            ' — the King has pieces and a hand, yet cannot escape.', ' — give check every move; the King fights back between your blows.',
            'Each of your moves must be check. After each, the defender plays its toughest reply.', '確認 Check', '教えて Show me', '次へ Next', '持ち駒 in hand:',
            '敵 enemy:', '将棋島', 'Shogi Island', '解いた数 solved', '解読 decoded', '▲ 前 forward ▲', '— Locked — keep solving to begin decoding —',
            'A hidden match waits at ', ' solves — you are at ', '. Decode the island and it opens.', 'The full 9×9 match opens at ', '免許皆伝', 'The island opens',
            'You have decoded the codex and learned the pieces, the drops, and the mate.', '続ける Continue', '教えて — ', ' there'];
          const djMissingS = djWordsS.filter((w) => !djStT.includes(w) || !djShogiPage.includes(w));
          ok(djMissingS.length === 0, '…in the room\'s own words, Japanese and English', djMissingS.join(' | ') || djWordsS.length + ' phrases, both sides');
          ok(/\tdojo\.url = "\/games\/shogi-island\/"\n\tdojo\.lesson = "shogi"/.test(djIslT)
             && /match str\(errand\.get\("lesson", ""\)\):\s*\n\t\t"shogi":\s*\n\t\t\tShogiTable\.open\(self, errand\)\n[\s\S]*?\n\t\t_:\s*\n\t\t\tChessTable\.open\(self, errand\)/.test(fnGd(znT, '_open_errand'))
             && /lesson_wanted\.emit\(\{ "who": \{[^}\n]*"shogi": "Matsu"[^}\n]*\}\.get\(id, PircBook\.TEACHER\), "lesson": id \}(\.merged\(\{ "ring": ring \} if ring\.is_finite\(\) else \{\}\))?\)/.test(fnGd(chT, 'sit_lesson'))
             && /"un": \["shogi-island", 5\]/.test(brdT)
             && /var e: Dictionary = ShogiBook\.MATE\[int\(rng\.next\(\) \* ShogiBook\.MATE\.size\(\)\)\]/.test(fnGd(djSlT, 'pick_mate'))
             && /return genTsume\(1\);/.test(fn(djShogiPage, 'pickProblem') || djShogiPage),
            '⭐ …through the island\'s own dojo door (on the website the page still opens), its mates in one drawn from the page\'s pool with one draw where the page makes its own, and five solved fill Matsu\'s square');
          ok(/^class_name TownTable\nextends CanvasLayer\n[\s\S]*\nsignal closed\n/.test(djTtT) && /^class_name ChessTable\nextends TownTable\n/.test(tabT)
             && /^class_name ShogiTable\nextends TownTable\n/.test(djStT) && !/\nsignal closed/.test(tabT) && !/\nsignal closed/.test(djStT)
             && /func _table_up\(\) -> TownTable:/.test(znT) && /func _hold_say\(t: TownTable,/.test(znT) && !/func _input\(/.test(djStT),
            '…one kind of table to the town, so what the town says waits until you get up from either, and nothing in the dojo takes the map\'s press');
          ok(/const PATH := "user:\/\/shogi\.json"/.test(djTsT)
             && /st\["solved"\] = solved\(\) \+ 1\s*\n\tst\["best"\] = maxi\(best\(\), int\(st\["solved"\]\)\)\s*\n\tst\["decoded"\] = mini\(decoded\(\) \+ 1, codex_size\(\)\)/.test(fnGd(djTsT, 'solve'))
             && /st\.solved\+\+; if\(st\.solved>st\.best\) st\.best=st\.solved;\s*\n\s*var before=st\.decoded; if\(st\.decoded<TOTAL_SEG\) st\.decoded\+\+;/.test(djShogiPage)
             && /"\$SAVE\/shogi\.json"/.test(gdTxt('tests/cases.sh')) && djCloud.includes('`shogi.json`') && /your dojo record/.test(djCloud)
             && /^[^#\n]*bash "\$S\/shogi\.sh"/m.test(suiteT) && ['shogidojo', 'shogirules', 'shogimate', 'shogiphone'].every((c) => new RegExp('\\b' + c + '\\b').test(suiteT))
             && saT.includes('jrows:Solve 5 on Shogi Island.'),
            '…your record is yours, not a save\'s, kept as the page keeps it (one for all three, user://shogi.json), and the suite plays it: the port against the page row for row and seed for seed (shogi.sh), five through the real door, a wrong move, Show me, a mate, the codex, 28, a phone, and the standalone CEO waiting on it');

          /* ⭐ AUSTON'S BOOTCAMP AT A TABLE IN THE ACADEMY  (his, 2026-10-29: "now start importing games … dealer's choice") */
          const bcBkT = rd('bootcamp_book.gd'), bcDtT = rd('drill_table.gd'), bcTdT = rd('table_drill.gd');
          const bcPage = fs.readFileSync(path.join(ROOT, 'academy-bootcamp.md'), 'utf8').replace(/\r\n/g, '\n');
          const bcMilo = (/const RENAMED := \{[^}]*"Crockett": "([^"]+)"/.exec(gsAll) || [])[1] || '';
          const bcTown = (s) => String(s).replace(/\bCrockett\b/g, bcMilo);
          let bcPieces = [];
          try { bcPieces = require('vm').runInNewContext('(' + ((/var PIECES = (\[[\s\S]*?\n {2}\]);/.exec(bcPage) || [])[1] || '[]') + ')'); } catch (e) { bcPieces = []; }
          const bcSays = [...bcPage.matchAll(/say\("([^"]*)"\)/g)].map((m) => m[1]);
          const bcWant = {
            TITLE: (/\ntitle: (.*)\n/.exec(bcPage) || [])[1],
            COACH: ((/<div class="ac-coach-who">([^<]*)<\/div>/.exec(bcPage) || [])[1] || '').replace('&middot;', '·'),
            INTRO: (/<p class="ac-coach-say" id="bc-say">([^<]*)<\/p>/.exec(bcPage) || [])[1],
            PROMOTED: bcSays.find((s) => s.startsWith('Promotion!')), CAPTURED: bcSays.find((s) => s.startsWith('Boom')),
            FIRST: bcSays.find((s) => s.startsWith('There you go')), STUCK: bcSays.find((s) => s.startsWith('Nowhere left')),
            GRAD_H: (/<h2 class="bc-grad-h">([^<]*)<\/h2>/.exec(bcPage) || [])[1],
            GRAD: (/\n\s*"(You know where every piece goes now[^"]*)";/.exec(bcPage) || [])[1],
          };
          const bcConst = (n) => { const m = new RegExp('\\nconst ' + n + ' := (".*")\\n').exec(bcBkT); try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; } };
          const bcOffW = Object.keys(bcWant).filter((k) => !bcWant[k] || bcConst(k) !== bcTown(bcWant[k]));
          const bcRowsG = [...bcBkT.matchAll(/\t\{ "k": ("[^"]*"), "name": ("[^"]*"), "home": ("[^"]*"), "extras": (\[[^\n]*\]),\n\t {2}"line": ("(?:[^"\\]|\\.)*") \},/g)]
            .map((m) => JSON.stringify(m.slice(1, 6).map((x) => JSON.parse(x))));
          const bcRowsP = bcPieces.map((p) => JSON.stringify([p.k, p.name, p.home, p.extras, bcTown(p.line)]));
          ok(bcMilo === 'Milo' && bcSays.length === 4 && bcPieces.length === 6 && bcOffW.length === 0 && bcRowsG.join('\n') === bcRowsP.join('\n')
             && /GENERATED, DO NOT EDIT BY HAND: node tests\/gen_bootcamp\.js/.test(bcBkT),
            '⭐⭐ Auston\'s Bootcamp is played at a table in the Academy off the web  (his 10-29: "start importing games … dealer\'s choice"): its six pieces, each set out where the room sets it, and every word the room says, out of THIS page (rerun gen_bootcamp.js when the page changes), Milo on the page as in the town',
            bcOffW.length ? 'not the page\'s: ' + bcOffW.join(' ') : bcRowsG.length + ' pieces and ' + Object.keys(bcWant).length + ' lines, word for word');
          const bcF = (n) => fnGd(bcDtT, n);
          ok(/var S := \{ "b": b\.duplicate\(\), "turn": col if col != "" else "w",\s*\n\t\t"cast": \{ "K": false, "Q": false, "k": false, "q": false \}, "ep": -1, "half": 0, "full": 1 \}/.test(bcF('moves_for'))
             && /if not out\.has\(to\) or str\(mv\.get\("promo", ""\)\)\.to_upper\(\) == "Q":\s*\n\t\t\tout\[to\] = mv/.test(bcF('moves_for'))
             && bcPage.includes('var S = { b: b.slice(), turn: col, cast: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1 };')
             && bcPage.includes("if (!(m.to in out) || (m.promo && String(m.promo).toUpperCase() === 'Q')) out[m.to] = m;")
             && /board\[to\] = "Q" if promo else piece/.test(bcF('_walk')) && bcPage.includes("board[to] = promo ? 'Q' : pieceLetter;")
             && /var first := TableDrill\.learn\(str\(_piece_row\(cur\)\["k"\]\)\)\s*\n\tif promo:\s*\n\t\tsaid = BootcampBook\.PROMOTED\s*\n\telif cap:\s*\n\t\tsaid = BootcampBook\.CAPTURED\s*\n\telif first:\s*\n\t\tsaid = BootcampBook\.FIRST\n/.test(bcF('_walk'))
             && /if moves\.is_empty\(\):\s*\n\t\tsaid = BootcampBook\.STUCK\s*\n\t\tstuck_t = STUCK_SECS\n/.test(bcF('_walk'))
             && /const STUCK_SECS := 0\.95 /.test(bcDtT) && bcPage.includes('setTimeout(function () { selectPiece(current, true); }, 950);')
             && /if stuck_t < 0\.0:\s*\n\t\t\t_set_out\(cur, true\)/.test(bcF('_process')) && bcPage.includes('if (current) selectPiece(current, true);')
             && /if learned\(k\):\s*\n\t\treturn false\s*\n\tstate\(\)\[k\] = true/.test(fnGd(bcTdT, 'learn')) && /var firstTime = !learned\[current\.k\];\s*\n\s*learned\[current\.k\] = true; save\(\);/.test(bcPage),
            '⭐ …and its rules, the room\'s: a piece\'s own moves with its color to move and nothing to castle or take en passant, one a square and a promotion kept as the queen; drilled the first time it moves; a promotion, a capture or a first move said in the room\'s order; a piece with nowhere left to go set back on the room\'s 0.95 s beat, keeping what she said');
          ok(/"%d %s it can go" % \[n, "square" if n == 1 else "squares"\]/.test(bcF('_moves_words')) && bcPage.includes("? opts + (opts === 1 ? ' square' : ' squares') + ' it can go'")
             && /"%d %s made" % \[made, "move" if made == 1 else "moves"\]/.test(bcF('_moves_words')) && bcPage.includes(": moveCount + (moveCount === 1 ? ' move' : ' moves') + ' made';")
             && bcDtT.includes('"%d / %d pieces drilled"') && bcPage.includes("label.textContent = n + ' / 6 pieces drilled';")
             && bcDtT.includes('_button("Reset the Piece",') && bcPage.includes('>↻ Reset the Piece</button>')
             && bcDtT.includes('_button("Back to the Academy ›",') && bcPage.includes('>Back to the Academy ▸</a>')
             && ['TITLE', 'COACH', 'INTRO', 'PROMOTED', 'CAPTURED', 'FIRST', 'STUCK', 'GRAD_H', 'GRAD'].every((k) => new RegExp('\\bBootcampBook\\.' + k + '\\b').test(bcDtT))
             && !/"(Welcome to Bootcamp|Promotion!|Boom|There you go|Nowhere left|That's the whole army|You know where)/.test(bcDtT),
            '…in the room\'s own words, every line out of the book and none copied into the table: the moves under the board, the count, Reset the Piece and Back to the Academy (› and no ↻: no font in the game draws ▸ or ↻)');
          ok(/said = BootcampBook\.INTRO\s*\n\tgrad_up = TableDrill\.all_done\(\)\s*\n\t_set_out\(0, true\)/.test(bcF('_ready'))
             && /\n {2}selectPiece\(PIECES\[0\], true\);\n/.test(bcPage) && !/selectPiece\(PIECES\[0\]\)/.test(bcPage),
            '⭐ …and you sit down to Auston\'s welcome, at the table and on the page alike  (his 11-03: "the website version should always match our game"; from 07-15 the page\'s own script wrote it over as it loaded)');
          ok(/"\/academy\/bootcamp\/",\s*\n\t\tVector2\(-330\.0, -H \+ 200\.0\), Color\("2f5d3a"\)\)\.lesson = "bootcamp"/.test(acadT)
             && /\n\t\t"bootcamp":\s*\n\t\t\tDrillTable\.open\(self, errand\)\n/.test(fnGd(znT, '_open_errand'))
             && /lesson_wanted\.emit\(\{ "who": \{[^}\n]*"bootcamp": "Auston"[^}\n]*\}\.get\(id, PircBook\.TEACHER\), "lesson": id \}(\.merged\(\{ "ring": ring \} if ring\.is_finite\(\) else \{\}\))?\)/.test(fnGd(chT, 'sit_lesson'))
             && /^class_name DrillTable\nextends TownTable\n/.test(bcDtT) && !/\nsignal closed/.test(bcDtT) && !/func _input\(/.test(bcDtT)
             && /add_to_group\("town_cover"\)/.test(bcF('_ready')) && /if _wait_cover or TownJournal\.is_open\(get_tree\(\)\):\s*\n\t\treturn/.test(bcF('_process')),
            '⭐ …through the Academy\'s own Lesson 1 door (on the website the page still opens), one more kind of table to the town: a cover nobody walks under, the map opening over it, its beat waiting while the map is up');
          const bcCases = gdTxt('tests/cases.sh');
          const bcCase = (c) => (new RegExp('\\n\\s*' + c + '\\) [^\\n]*').exec(bcCases) || [''])[0];
          ok(/const PATH := "user:\/\/bootcamp\.json"/.test(bcTdT) && !/bootcamp|TableDrill/.test(fnGd(gsAll, 'save_state'))
             && bcPage.includes("var SAVE = 'pjcc.academy.bootcamp';")
             && /"\$SAVE\/bootcamp\.json"/.test(bcCases) && djCloud.includes('`bootcamp.json`') && /the pieces you have drilled/.test(djCloud)
             && ['drillwalk', 'drillqueen', 'drillphone', 'drillland'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
             && /drillto:f3;drillis:said:capture;drillis:count:1;/.test(bcCase('drillwalk')) && /drillis:count:6;/.test(bcCase('drillwalk'))
             && /drillto:e8;drillis:said:Promotion;drillis:piece:Q;/.test(bcCase('drillqueen'))
             && /drillput:p:e4;drillis:moves:3;drillto:e3;drillis:said:Nowhere left;[^"]*wait:90;drillis:at:e2;drillis:made:0;/.test(bcCase('drillqueen')),
            '…what you have drilled is yours, not a save\'s, as on the site (one for all three, user://bootcamp.json, every test starting without one, in the Steam Cloud list), and the suite plays it: through the real door, every piece, the pawn\'s capture and its queen, a piece boxed in and set back, the army drilled');
          ok(/_compact = cells\[0\] < cells\[1\] \* 0\.8\n/.test(bcF('_layout'))
             && /_compact = _words\(0\.0, 0\.0, pw\) \+ _controls\(0\.0, 0\.0, pw, done\) > s\.y - m \* 2\.0/.test(bcF('_layout'))
             && /var room := _say_room\(w\)[\s\S]*return y \+ room \+ 10\.0 \* k/.test(bcF('_words')) && /if _compact:\s*\n\t\tlines\.append\(BootcampBook\.GRAD\)/.test(bcF('_say_room'))
             && /BootcampBook\.GRAD if _compact and grad_up and TableDrill\.all_done\(\) else said/.test(bcF('_shown_say'))
             && /drillis:_compact:true;drillfits:30;drillmark;[^"]*drillsame;[^"]*drillis:shown:with Milo;drillsame;drillfits:30;/.test(bcCase('drillphone'))
             && /drillis:_compact:false;drillfits:60;drillmark;[^"]*drillsame;/.test(bcCase('drillwalk')) && /drillfits:40;drillmark;[^"]*drillsame;[^"]*drillfits:40;/.test(bcCase('drillland')),
            '⛑ …and nothing runs off a phone (it did: Get up fell below the screen): the board takes what the words and buttons leave, laid out to be measured; a phone too short for the whole room gets one row of pieces and one of buttons, the graduation in Auston\'s place; and the board and the buttons hold still while she talks  (probed: every button and word on screen, a phone\'s squares 30 px of the window\'s)');
          ok(/if maxi\(int\(s\.get\("trainer-pirc", 0\)\), TablePirc\.held_count\(\)\) > 0:\s*\n\t\treturn 3/.test(fnGd(gsAll, 'academy_stage'))
             && /if maxi\(int\(s\.get\("academy-bootcamp", 0\)\), TableDrill\.count\(\)\) > 0:\s*\n\t\treturn 1/.test(fnGd(gsAll, 'academy_stage'))
             && /;stage:0;drillis:cur:0;[^"]*drillis:count:1;stage:1;/.test(bcCase('drillwalk')) && /You hold 1 of the six Pirc lines;stage:3"/.test(bcCase('pircwalk')),
            '⭐ …and what you did at the Academy\'s tables counts at home as the pages\' scores do: a piece drilled is Lesson 1, a Pirc line held Lesson 3, so off the web Princess can be shown a lesson at last (it was 0 forever)');

          /* ⭐ MILO'S NOTATION BLITZ AND SAND MINE DEPTHS, IN THE GAME  (his, 2026-11-03: "Then do Notation Run and Sand Mine
             Depths, all in an effort to use my dog opening idea"; "Martyr square is Sand Mine Depths") */
          const nrPage = fs.readFileSync(path.join(ROOT, 'assets/games/notation_run.html'), 'utf8').replace(/\r\n/g, '\n');
          const smPage = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_sandmine.html'), 'utf8').replace(/\r\n/g, '\n');
          const bookOf = (gen, page) => {
            try { const f = path.join(GD, 'tests', gen); delete require.cache[require.resolve(f)]; return require(f).build(page); }
            catch (e) { return 'NO BOOK: ' + e.message; }
          };
          const nrBook = rd('notation_book.gd'), smBook = rd('sandmine_book.gd');
          const nrT = rd('notation_table.gd'), tnT = rd('table_notation.gd'), mnT = rd('mine_table.gd'), tmT = rd('table_mine.gd');
          const nrMade = bookOf('gen_notation.js', nrPage), smMade = bookOf('gen_sandmine.js', smPage);
          ok(nrMade === nrBook && smMade === smBook,
            '⭐⭐ Milo\'s Notation Blitz and Sand Mine Depths are played in the game off the web  (his 11-03: "Then do Notation Run and Sand Mine Depths, all in an effort to use my dog opening idea"): each book is what THIS page makes (rerun gen_notation.js or gen_sandmine.js when its page changes)',
            nrMade === nrBook && smMade === smBook ? 'both books, byte for byte' : 'not the pages\' books: ' + (nrMade === nrBook ? '' : 'notation ') + (smMade === smBook ? '' : 'sandmine'));
          const nrF = (n) => fnGd(nrT, n);
          ok(/var mult := 1\.0 \+ float\(mini\(combo, 20\)\) \* 0\.05/.test(nrF('_register')) && nrPage.includes('const mult = 1 + Math.min(G.combo, 20) * 0.05;')
             && /var fever := 2 if combo >= 10 else 1/.test(nrF('_register')) && nrPage.includes('const feverMult = G.combo >= 10 ? 2 : 1;')
             && /if perfect_run >= 3:\s*\n\t+sharp_calls = 6/.test(nrF('_register')) && nrPage.includes('if (G.perfectRun >= 3) { G.sharpCalls = 6;')
             && /var m := 1\.3 if sharp else 1\.0/.test(nrF('_windows')) && nrPage.includes('return (G && G.sharp) ? 1.3 : 1;')
             && /if since_guard >= 8 and guards < 2:/.test(nrF('_register')) && nrPage.includes('if (G.sinceGuard >= 8 && G.guards < 2)')
             && /base = int\(round\(82\.0 - f \* 30\.0\)\)/.test(nrF('resolve_at')) && nrPage.includes('base = Math.round(82 - f * 30)')
             && /base = int\(round\(58\.0 - f \* 25\.0\)\)/.test(nrF('resolve_at')) && nrPage.includes('base = Math.round(58 - f * 25)')
             && /base = int\(round\(34\.0 - f \* 12\.0\)\)/.test(nrF('resolve_at')) && nrPage.includes('base = Math.round(34 - f * 12)')
             && /const WRONG := 50\b/.test(nrT) && nrPage.includes('const penalty = 50;') && /const TAIL_SAVE := 30\b/.test(nrT) && nrPage.includes("registerResult('save', tail, 30)")
             && nrF('_finish').includes('(float(res["perfect"]) + float(res["great"]) * 0.8 + float(res["good"]) * 0.5 + float(res["save"]) * 0.4)')
             && nrPage.includes('(r.perfect + r.great * 0.8 + r.good * 0.5 + (r.save || 0) * 0.4)')
             && /if int\(res\["miss"\]\) == 0 and acc_v >= 0\.97:[\s\S]*elif acc_v >= 0\.88:[\s\S]*elif acc_v >= 0\.72:[\s\S]*elif acc_v >= 0\.52:/.test(nrF('_finish'))
             && nrPage.includes('if (r.miss === 0 && accVal >= 0.97)') && nrPage.includes('else if (accVal >= 0.88)') && nrPage.includes('else if (accVal >= 0.52)')
             && nrT.includes('return 18 if the_bpm < 52 else (22 if the_bpm <= 78 else 28)') && nrPage.includes('return bpm < 52 ? 18 : bpm <= 78 ? 22 : 28;')
             && /const LIVES := 3\b/.test(nrT) && nrPage.includes('lives: infinite ? 3 : Infinity')
             && /const RAMP_EVERY := 16\b/.test(nrT) && /const RAMP_STEP := 7\b/.test(nrT) && /const RAMP_TOP := 150\b/.test(nrT)
             && nrPage.includes('Math.min(150, G.bpm + 7)') && nrPage.includes('G.rampAt += 16'),
            '⭐ …and Notation Blitz\'s rules are the room\'s: the streak\'s multiplier and its Fever, Sharp Eye\'s three Perfects and its wider window, a Guard every eight, each band\'s worth, a wrong square\'s 50 and a tail save\'s 30, the weighted accuracy and its ranks, the calls a tempo plays, Endless\'s three lives and its ramp');
          const nrWords = ['NOTATION BLITZ', 'Checker Town · Coordinate Drill', 'ENDLESS · the tempo ramps up until your lives run out', 'fixed run', 'ramps up',
            'START', 'REPLAY', 'Change mode', 'FULL COMBO', 'Max Combo', 'Avg offset', 'NEW BEST!', 'Timing trend (last ', 'dead-on', 'tend LATE', 'tend EARLY',
            'PERFECT!', 'GREAT · ', 'GOOD · ', 'TAIL SAVE +', 'WRONG → ', 'FEVER — DOUBLE POINTS', 'SHARP EYE — WIDER WINDOW', 'GUARD READY ×', 'Endless · top ',
            "'s opening"];
          const nrMissing = nrWords.filter((w) => !nrT.includes(w) || !nrPage.includes(w));
          ok(nrMissing.length === 0, '…in the room\'s own words, its emoji left out (no font in the game draws them)', nrMissing.join(' | ') || nrWords.length + ' phrases, both sides');
          ok(/"\/games\/notation-run\/",\s*\n\t\tVector2\(0\.0, -H \+ 200\.0\), Color\("5d5a2f"\)\)\.lesson = "notation"/.test(acadT)
             && /\n\t\t"notation":\s*\n\t\t\tNotationTable\.open\(self, errand\)\n/.test(fnGd(znT, '_open_errand'))
             && /"notation": "Milo"/.test(fnGd(chT, 'sit_lesson'))
             && /if maxi\(int\(s\.get\("notation-run", 0\)\), TableNotation\.best_score\(\)\) > 0:\s*\n\t\treturn 2/.test(fnGd(gsAll, 'academy_stage'))
             && /^class_name NotationTable\nextends TownTable\n/.test(nrT) && !/func _input\(/.test(nrT)
             && /if _wait_cover or TownJournal\.is_open\(get_tree\(\)\):\s*\n\t\treturn\n\t_now \+= delta/.test(fnGd(nrT, '_process'))
             && nrT.includes('_modes.append(_button("", _press_chart))') && nrPage.includes('<button class="pick" data-mode="pirc" data-charts>Pirc<small>Princess\'s opening</small></button>'),
            '⭐ …through the Academy\'s own Lesson 2 door to Milo\'s table, its clock stopped dead under the map; Princess can be shown Lesson 2 at home once it is played here; and PRINCESS\'S PIRC is a chart in the game and on the site alike  (his dog-opening idea; "the website version should always match our game")');
          ok(/const PATH := "user:\/\/notation\.json"/.test(tnT) && !/notation|TableNotation/.test(fnGd(gsAll, 'save_state'))
             && /"\$SAVE\/notation\.json"/.test(bcCases) && djCloud.includes('`notation.json`')
             && ['nrdrill', 'nrbands', 'nrendless', 'nrpirc', 'nrmap', 'nrphone'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
             && /nris:score:5775;/.test(bcCase('nrdrill'))
             && /nris:score:105;[^"]*nris:score:189;[^"]*nris:score:276;[^"]*nris:score:305;[^"]*nris:score:255;[^"]*nris:score:287;/.test(bcCase('nrbands'))
             && /nris:bpm:67;[^"]*nris:res\.shielded:2;[^"]*nris:lives:0;/.test(bcCase('nrendless')) && /nris:next:e4;[^"]*nris:best:pirc_medium:3435/.test(bcCase('nrpirc'))
             && /jrn:4;nrclock:mark;wait:60;nrclock:same/.test(bcCase('nrmap')),
            '…your bests are yours, not a save\'s, as on the site (user://notation.json, in the Steam Cloud list), and the suite plays it: a perfect Medium Drill is the page\'s own 5775, every band at its moment and its sum, Endless\'s ramp to 67, its guards and its lives, the Pirc from e4 to an S, the map stopping its clock, and a phone');
          const mnF = (n) => fnGd(mnT, n);
          ok(/if princess == Vector2i\(ex - 1, ey \+ 1\):[\s\S]*if princess == Vector2i\(ex \+ 1, ey \+ 1\):[\s\S]*if _inb\(ex, ey \+ 1\) and not _occupied\(ex, ey \+ 1\) and princess != Vector2i\(ex, ey \+ 1\):/.test(mnF('_candidates'))
             && smPage.includes('if (px === e.x - 1 && py === e.y + 1)') && smPage.includes('if (inb(e.x, e.y + 1) && !occupied(e.x, e.y + 1) && !(px === e.x && py === e.y + 1))')
             && /if cands\.has\(princess\):\s*\n\t\treturn princess/.test(mnF('_choose')) && mnF('_choose').includes('var d := absi(v.x - princess.x) + absi(v.y - princess.y)')
             && smPage.includes('const d = Math.abs(c.x-px) + Math.abs(c.y-py);')
             && mnF('new_floor').includes('var count := mini(3 + f / 2, 8)') && smPage.includes('const count = Math.min(3 + Math.floor(f / 2), 8);')
             && mnF('new_floor').includes('if f >= 9 and rng.randf() < 0.42:') && smPage.includes('if (f >= 9 && rnd() < 0.42)')
             && mnF('new_floor').includes('var chance := minf(0.42, 0.15 + float(f) * 0.02) + float(TableMine.perk("luck")) * 0.05')
             && smPage.includes('const relicChance = Math.min(0.42, 0.15 + f*0.02) + (S.perks.luck ? S.perks.luck*0.05 : 0);')
             && mnF('_reward').includes('var bonus := (combo - 1) * 2 if combo >= 2 else 0') && smPage.includes('const bonus = S.combo >= 2 ? (S.combo - 1) * 2 : 0;')
             && mnF('_descend').includes('score += B.PTS_DESCEND + speed + (B.PTS_HARDWAY if hardway else 0)') && smPage.includes('S.score += PTS_DESCEND + speed + (hardway ? PTS_HARDWAY : 0);')
             && mnF('_descend').includes('var hardway := floor_hops >= B.HARDWAY_HOPS and not floor_shovel') && smPage.includes('const hardway = (S.floorHops >= HARDWAY_HOPS && !S.floorShovel);')
             && mnF('torch_radius').includes('var base := 3.5 - float(depth) / 110.0') && smPage.includes('let base = 3.5 - S.depth / 110;')
             && /if str\(e\["t"\]\) == "P" and int\(e\["y"\]\) \+ 1 >= B\.ROWS:\s*\n\t+e\["dead"\] = true[^\n]*\n\t+_promote\(e\)/.test(mnF('_foes_turn'))
             && smPage.includes("if (e.t === 'P' && e.y + 1 >= ROWS){ e.dead = true; promote(e); return; }")
             && /if knight_moves\(princess\.x, princess\.y\)\.is_empty\(\):\s*\n\t\tholes = \{\}\s*\n\t\thp = maxi\(0, hp - 1\)/.test(mnF('_finish_foes')),
            '⭐ …and the Sand Mine\'s rules are the room\'s: a pawn bites only diagonally down and is pinned by her standing in its way, every piece goes for her or the free square nearest her, a floor\'s count and Subject Zero\'s odds, a relic\'s odds, the streak\'s bonus, the shaft\'s pay and THE HARD WAY, the torch closing with depth, the pawns that march off the top to wait on the next floor as queens, and the sand that caves in when she has no hop left');
          /* ⚠ ONLY THE PAGE'S MARKUP: a bare <[^>]+> eats the code's "S.hp < S.maxhp" up to the next > (three words lost). */
          const smText = smPage.replace(/<\/?(?:b|i|em|strong|span|small|br)\b[^>]*>/g, '');
          const smWords = ['SAND MINE DEPTHS', 'DESCEND', 'SURFACE CAMP', 'DOWN IN THE DARK', 'DESCEND AGAIN', 'The mine keeps what it takes.', 'A new best score!',
            'saved at camp.', 'Gold you carry out of the mine is banked here. Spend it on gear that lasts every run.', 'Something else is down here. It moves like you.',
            'CAPTURE STREAK ×', 'Streak bonus — patched up! +♥', 'SUBJECT ZERO captured — it drops something.', 'RELIC · Long Reach — bigger L-leaps for 3 floors',
            'RELIC · Lantern Oil — the dark pulls back for 4 floors', 'RELIC · Ration — patched up', 'The sand caves in!', 'Path reopened — the exit ▲ is reachable again',
            'HIDDEN CHAMBER — fragment recovered: SUBJECT ZERO', 'THE HARD WAY +', 'No hop reaches the exit ▲', 'with no shovel, the sand must cave in (costs ♥)',
            'FORK +', 'CHECK +', 'CHECK! The exit opens', 'CHECKMATE +', 'CHECKMATE — the King falls', 'The exit is sealed — give the King check',
            'QUEEN ▲', 'A pawn got through — a queen waits on the next floor', "KNIGHT'S TOUR", 'SIDE ROOM', 'RELIC · Hourglass — press U (or tap ',
            ') to undo a hop', 'The hourglass turns — that hop never happened', 'reopening a path to the exit ▲.',
            'a cave-in is coming (−♥)', 'STREAK ×', ' · deepest: ', 'The sand caves in behind every hop — and the pieces below answer the moment you land.',
            'Land on a piece to capture it for points; chain captures without a scratch for a streak bonus.',
            'Fast floors pay extra — and so does THE HARD WAY: 8+ hops to the exit, no shovel.'];
          const smMissing = smWords.filter((w) => !mnT.includes(w) || !smText.includes(w))
            .concat(['Beneath Checker Town', 'The mine keeps its secrets', 'Back on the surface'].filter((w) => !smPage.includes(w) || !mnT.includes(w.toUpperCase())));
          ok(smMissing.length === 0, '…in the room\'s own words  (the eyebrows its page sets in capitals; the shovel, the gold and the camp named where its emoji stood)',
            smMissing.join(' | ') || smWords.length + 3 + ' phrases, both sides');
          const ptS = rd('portal.gd');
          ok(/"sand-mine-depths": \{ "name": "Sand Mine Depths", "url": "\/games\/sand-mine-depths\/", "table": "sandmine" \}/.test(ptS)
             && /if _at_table\(\):\s*\n\t\tif dark\(\):[\s\S]*?GameState\.challenge\.sit_lesson\(str\(GAMES\[game\]\["table"\]\)(, global_position)?\)/.test(fnGd(ptS, 'interact'))
             /* the mine's ring carries no `desktop`: off the web it is a table, on the web (the desktop program too) the page */
             && fnGd(ptS, '_at_table').includes('if game == "" or str(GAMES[game].get("table", "")) == "":')
             && fnGd(ptS, '_at_table').includes('return not OS.has_feature("web") or bool(GAMES[game].get("web", false))')
             && !/"sand-mine-depths": \{[^\n]*"web"/.test(ptS)
             && /\n\t\t"sandmine":\s*\n\t\t\tMineTable\.open\(self, errand\)\n/.test(fnGd(znT, '_open_errand'))
             && fnGd(rd('state_board.gd'), 'town_scores').includes('"sand-mine-depths": TableMine.best_score()')
             && /const IN_TOWN := \[[^\]]*"sand-mine-depths"\]/.test(rd('state_worlds.gd')) && rd('state_board.gd').includes('"un": ["sand-mine-depths", 300]')
             && /new_best = TableMine\.bank\(depth, score, gold_run, perk\)[\s\S]*GameState\.board\.check_town_unlocks\(\)/.test(mnF('_game_over'))
             && /const PATH := "user:\/\/sandmine\.json"/.test(tmT) && /"\$SAVE\/sandmine\.json"/.test(bcCases) && djCloud.includes('`sandmine.json`')
             && saT.includes('jrows:Score 300 in the Sand Mine.')
             && ['minedoor', 'minerules', 'minetools', 'minesquare', 'minephone'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
             && /mineis:score:60;mineis:depth:20;/.test(bcCase('minerules')) && /gseq:board\.army=\[14\]/.test(bcCase('minesquare')),
            '⭐ …through the camp\'s own ring, which sits you at its table off the web, and a run of 300 wins THE MARTYR\'S SQUARE, said when you get up, so the standalone build\'s CEO waits on thirteen; what the mine keeps is yours, not a save\'s (user://sandmine.json, in the Steam Cloud list), and the suite plays it: a first floor, the rules on floors laid out by hand, the shaft\'s 60, the shovel and a relic, the square at 300, the camp\'s gear, and a phone');

          /* ══ THE TABLES' EFFECTS, NOTATION BLITZ ON THE BEAT, THE SAND MINE'S DESCENT (his, 2026-11-03: "do numbers eight
             and nine and ten please", three of the view ideas) ══ */
          {
            const fxT = rd('table_fx.gd'), jnT = rd('journal.gd'), dtT = rd('drill_table.gd'), ctT = rd('chess_table.gd'), stT = rd('shogi_table.gd');
            ok(/static func calm\(\) -> bool:\s*\n\treturn not GameState\.motion_on/.test(fxT)
               && /func kick\(px: float\) -> void:\s*\n\tif calm\(\):\s*\n\t\treturn/.test(fxT) && /func kick_more\(px: float, cap: float\) -> void:\s*\n\tif calm\(\):\s*\n\t\treturn/.test(fxT)
               && /func hit\(secs := 0\.06\) -> void:\s*\n\tif calm\(\):\s*\n\t\treturn/.test(fxT) && /func flash_all\(col: Color, frames := 10\.0\) -> void:\s*\n\tif calm\(\):\s*\n\t\treturn/.test(fxT)
               && /func offset\(\) -> Vector2:\s*\n\tif trauma <= 0\.0 or calm\(\):\s*\n\t\treturn Vector2\.ZERO/.test(fxT) && /func land\(who: String\) -> void:\s*\n\tif not calm\(\):/.test(fxT)
               && /if not lands\.has\(who\) or calm\(\):\s*\n\t\treturn Vector2\.ONE/.test(fxT) && /static func stretch\(speed: float\) -> Vector2:\s*\n\tif calm\(\):\s*\n\t\treturn Vector2\.ONE/.test(fxT)
               && /if hold > 0\.0:\s*\n\t\thold = maxf\(0\.0, hold - dt\)\s*\n\t\treturn/.test(fnGd(fxT, 'step')),
              '⭐⭐ ONE SET OF EFFECTS FOR EVERY TABLE  (his 11-03: "do numbers eight and nine and ten please", the first): a freeze on a hit, a shake that sways and eases out, a squash and a stretch, numbers, bursts and rings (table_fx.gd); Motion: Reduced stills the shake, the freeze, the squash, the stretch and the flash');
            const fxTables = { 'notation_table.gd': nrT, 'mine_table.gd': mnT, 'drill_table.gd': dtT, 'chess_table.gd': ctT, 'shogi_table.gd': stT };
            const fxOff = Object.keys(fxTables).filter((f) => !(/var _fx := TableFX\.new\(\)/.test(fxTables[f])
              && /_fx\.step\((delta|dt)\)/.test(fnGd(fxTables[f], '_process')) && /_fx\.paint\((_art|_stage), /.test(fxTables[f])));
            const fxCases = ['fxunit', 'fxmotion', 'fxmotionphone', 'nrlean', 'minedrop', 'mineshade', 'minecave', 'drillfx', 'tablefx', 'shogifx'];
            ok(fxOff.length === 0 && fxCases.every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
               && /fxunit;minewalls/.test(bcCase('fxunit'))
               && /drillto:f3;wait:12;num:DrillTable:_fx\.parts:>0;num:DrillTable:_fx\.rings:>0;/.test(bcCase('drillfx'))
               && /tablemove:a1a8;wait:12;num:ChessTable:_fx\.rings:>0;[^"]*tablemove:a8b8;wait:12;[^"]*num:ChessTable:_fx\.parts:>0;/.test(bcCase('tablefx'))
               && /shogiwrong;num:ShogiTable:_fx\.trauma:>0;shogisolve;num:ShogiTable:_fx\.rings:>0;/.test(bcCase('shogifx')),
              '⭐ …kept, stepped and painted by all five tables (Notation Blitz, Sand Mine Depths, Auston\'s Bootcamp, the chess table with the Puzzle Champ and the Pirc, Matsu\'s dojo), and the suite sees each fire at its moment: a capture, a promotion, a check, a mate, a solve and an おしい',
              fxOff.length ? 'not wired: ' + fxOff.join(' ') : '5 tables, ' + fxCases.length + ' cases');
            ok(/_now \+= delta[\s\S]*if not _fx\.frozen\(\):\s*\n\t\tif not _anim\.is_empty\(\):[\s\S]*if not _foes\.is_empty\(\):/.test(fnGd(mnT, '_process'))
               && !/frozen/.test(fnGd(nrT, '_process')) && !/frozen/.test(fnGd(ctT, '_process'))
               && /left\[turn\] = maxf\(0\.0, float\(left\[turn\]\) - dt \* 1000\.0\)/.test(fnGd(ctT, '_process')),
              '⚠ …and the freeze never stops a clock: the mine holds the hop and the pieces\' answer through it, never the floor\'s clock; Notation Blitz\'s beat and the chess clock run on');
            /* ⭐ A CAPTURE RATTLES ONLY THE PIECE THAT TOOK (his 12-17: "the capture-a-piece shake is still way too much and
               causes choppiness on the site trial. Let's cut it down further, and only a partial part of the screen shakes"),
               halved (his 12-22: "the park tables and related games, they still should shake 50% less than currently, when
               taking a piece. It should be quite subtle") */
            const joltK = (n) => +((new RegExp('\\nconst ' + n + ' := ([\\d.]+)').exec(fxT) || [])[1]);
            const capOf = (t, from, to) => { const f = fnGd(t, '_landed'), a = f.indexOf(from); return a < 0 ? '' : f.slice(a, f.indexOf(to, a)); };
            const caps = [capOf(ctT, 'if taken != "":', 'var cut :='), capOf(dtT, 'if str(s["cap"]) != "":', 'if bool(s["promo"]):')];
            ok(joltK('JOLT') === 1.25 && joltK('JOLT_SECS') === 0.3 && joltK('JOLT_HZ') === 6
               && /func jolt\(who: String, px := JOLT\) -> void:\s*\n\tif not calm\(\):\s*\n\t\tjolts\[who\] = \[0\.0, px\]/.test(fxT)
               && /if not jolts\.has\(who\) or calm\(\):\s*\n\t\treturn Vector2\.ZERO/.test(fnGd(fxT, 'jolted'))
               && /return Vector2\(sin\(float\(j\[0\]\) \* TAU \* JOLT_HZ\) \* e \* e \* float\(j\[1\]\) \* unit, 0\.0\)/.test(fnGd(fxT, 'jolted'))
               && caps.every((c) => /_fx\.jolt\("sq:%d" % /.test(c) && !/_fx\.(kick|hit)\(/.test(c))
               && /_fx\.jolted\("sq:%d" % i\)/.test(fnGd(ctT, '_paint_stage')) && /_b3\.shape\(_view\(i\), sq2, jo \/ _cell\)/.test(fnGd(ctT, '_sync3d'))
               && /_fx\.jolted\("sq:%d" % i\)/.test(dtT) && /n\.position = world\(v\) \+ Vector3\(nudge\.x, 0\.0, nudge\.y\) \* SQ/.test(fnGd(rd('board3d.gd'), 'shape'))
               && (bcCase('tablejolt').match(/tablemove:e4d5;capjolt:d5;/g) || []).length === 2 && /key:v;/.test(bcCase('tablejolt'))
               && new RegExp('^[^#\\n]*\\btablejolt\\b', 'm').test(suiteT),
              '⭐⭐ A CAPTURE RATTLES ONLY THE PIECE THAT TOOK  (his 12-17: "only a partial part of the screen shakes"; his 12-22: "It should be quite subtle"): 1.25 side to side at 6 a second, eased out over 0.3 s, at the town\'s chess table and Auston\'s Bootcamp, flat and 3D; no shake of the whole board and no freeze for a capture, and the probe holds the board, the view and the clock still in both views',
              caps.map((c) => c.replace(/\s+/g, ' ').slice(0, 90)).join(' | '));
            /* ⭐ WHAT EACH SIDE TOOK, AND WHO IS UP (his 12-17: "it should be noted how much material someone is up, and what
               pieces are captured"): the Park Tables' row, lifted and run on the probe's own four positions (tallyunit) */
            const tkC = require('../assets/js/pjcc-chess.js');
            const tkSrc = ((/\n  var MATV = [^\n]*\n/.exec(PT) || [''])[0]) + ((/\n  function takenBy\(S, fen0, moves, forWhite\)\{[\s\S]*?\n  \}\n/.exec(PT) || [''])[0]);
            let takenBy = null;
            try { takenBy = new Function('C', tkSrc + '\nreturn takenBy;')(tkC); } catch (e) {}
            const tkPlay = (fen0, mv) => { let S = tkC.parseFEN(fen0 || tkC.START_FEN);
              for (const u of mv.split(' ').filter(Boolean)) {
                const m = tkC.findMove(S, tkC.sqFromName(u.slice(0, 2)), tkC.sqFromName(u.slice(2, 4)), u[4] || null);
                if (!m) return null;
                S = tkC.makeMove(S, m);
              }
              return S; };
            const tk = (fen0, mv, S) => { S = S || tkPlay(fen0, mv); return takenBy && S ? takenBy(S, fen0, mv, true).join('') + '|' + takenBy(S, fen0, mv, false).join('') : 'none'; };
            const tkGot = [tk(null, 'e2e4 d7d5 e4d5'), tk('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q'),
              tk('3qk3/P7/8/8/8/8/8/3QK3 w - - 0 1', 'd1d8 e8d8 a7a8q d8c7'), tk(null, '', tkC.parseFEN('4k3/8/8/8/8/8/8/4K3 w - - 0 1'))].join(' ');
            const tkUnit = (/\n\t\t\t"tallyunit":[\s\S]*?\n\t\t\t"/.exec(gdTxt('tests/probe.gd')) || [''])[0];
            ok(tkGot === 'p| | q|Q ppppppppnnbbrrq|PPPPPPPPNNBBRRQ'
               && /\nconst TAKEN_ORDER := \["p", "n", "b", "r", "q"\]\n/.test(ctT) && /ch = forWhite \? 'pnbrq'\[i\] : 'PNBRQ'\[i\];/.test(PT)
               && /var pawn := "P" if u\[3\] == "8" else "p"/.test(fnGd(ctT, 'tally')) && /var pawn = u\[3\] === '8' \? 'P' : 'p'/.test(PT)
               && ['"e2e4", "d7d5", "e4d5"', '"a7a8q"', '"d1d8", "e8d8", "a7a8q", "d8c7"', '"4k3/8/8/8/8/8/8/4K3 w - - 0 1"'].every((s) => tkUnit.includes(s))
               && /"p,p,p,p,p,p,p,p,n,n,b,b,r,r,q"/.test(tkUnit),
              '⭐⭐ WHAT EACH SIDE TOOK, AND WHO IS UP  (his 12-17: "it should be noted how much material someone is up, and what pieces are captured"): the Park Tables and the town\'s table count alike, smallest first from the game\'s own start, and a promotion is not a capture (a queen traded before a pawn queens still shows); the page\'s own function gives the probe\'s four answers',
              tkGot);
            ok((PT.match(/takenRow\(S, st\.fen0, lab \? lab\.moves : st\.moves, !?white\) \+ matChip\(S, !?white\)/g) || []).length === 2
               && (PT.match(/takenRow\(S, null, sMoves, !?white\) \+ matChip\(S, !?white\)/g) || []).length === 2
               && /var sMoves = vw \? String\(m\.moves \|\| ''\)\.trim\(\)\.split\(\/\\s\+\/\)\.slice\(0, viewPly\)\.join\(' '\) : m\.moves;/.test(PT)
               && /'<i class="cm' \+ \(i && t\[i - 1\] !== p \? ' pt-tk-next' : ''\) \+ '" data-pc="' \+ p \+ '">'/.test(PT)
               && /\.pt-taken \{ --chess-men: url\(\/assets\/images\/pieces\/small\.webp\); display: inline-flex; vertical-align: middle;/.test(PT)
               && /func _tally_on\(\) -> bool:\s*\n\treturn puzzle\.is_empty\(\)/.test(ctT) && /func _tally_on\(\) -> bool:\s*\n\treturn false/.test(rd('battle_table.gd'))
               && /PieceArt\.draw_flat\(_taken, /.test(fnGd(ctT, '_paint_taken')) && /_taken\.queue_redraw\(\)/.test(fnGd(ctT, '_layout'))
               && ['tabletaken', 'tabletakenphone', 'tabletakentrial', 'champrun', 'campdrops'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
               && /tallyunit;taken:mine:-:0;taken:them:-:0;[^"]*tablemove:g3g7;taken:mine:p:4;tableuntil:moves:2:900;taken:mine:p:0;taken:them:q:5;[^"]*key:v;/.test(bcCase('tabletaken'))
               && /RES=352x560; SEQ="[^"]*taken:mine:p,p,p,p,p,p,p,p,n,n,b,b,r,r,q:31;/.test(bcCase('tabletakenphone')) && /RES=832x640;/.test(bcCase('tabletakentrial'))
               && /tableis:_run:true;taken:off;/.test(bcCase('champrun')) && /battleis:rule:drops;taken:off;/.test(bcCase('campdrops')),
              '⭐ …by both names at every table of the Park Tables (the bot\'s and the live one, its moves cut where you browse back) in his pieces off the thumbnail sheet, and at the town\'s chess table on a desktop, a phone and the trial\'s frame; a puzzle and a Campaign battle have none');
            /* ⭐ IN THE DREAM YOU ENTER CHESS CITY, AND WAKE UP (his 12-17: "In the Dream, you should be able to "enter" Chess
               City but then you wake up") */
            const gateT = rd('dream.gd');
            ok(/banner\(GRANTED\)\s*\n\t\tplayer\.celebrate\(\)[^\n]*\n\t\t_open_gate\(\)/.test(fnGd(gateT, '_join'))
               && /prompt_text = "Enter Chess City"/.test(gateT) && /func interact\(_p: Node\) -> void:\s*\n\t\tgame\._enter_city\(\)/.test(gateT)
               && /player\.spin_into\(GATE\)\s*\n\tawait player\.swallowed/.test(fnGd(gateT, '_enter_city'))
               && /if TownFade\.busy\(\):\s*\n\t\t_back\._through\(player\)\s*\n\telse:\s*\n\t\tTownFade\.cross\(self, func\(\) -> void: _back\._through\(player\), GATE\)/.test(fnGd(gateT, '_enter_city'))
               && /dreamfill:15;dreamgate:0;nouse:0,-224;dreamfill:1;dreamgate:1;useis:0,-224:Enter Chess City;[^"]*useat:0,-224;[^"]*sceneis:res:\/\/rooms\/home\.tscn;near:Bed@0,70,40/.test(bcCase('dreamgate'))
               && new RegExp('^[^#\\n]*\\bdreamgate\\b', 'm').test(suiteT),
              '⭐ IN THE DREAM YOU ENTER CHESS CITY, AND WAKE UP  (his 12-17): once all sixteen are with you the gate at the top of the board says "Enter Chess City", in you go up the road, and you wake beside the bed; shut until the sixteenth');
            const nrF2 = (n) => fnGd(nrT, n);
            ok(/var c := _unlean\(\(p - _o\) \/ _s\)/.test(nrF2('_square_at'))
               && /_beat = 0\.0 if calm else pow\(1\.0 - minf\(since \* 2\.5, 1\.0\), 2\.0\)/.test(nrF2('_on_beat')) && /if screen == "run" and not calm:/.test(nrF2('_on_beat'))
               && /const LEAN_MIN := 3\.0\b/.test(nrT) && /const LEAN_SPAN := 13\.0\b/.test(nrT) && /const LEAN_FEVER := 3\.0\b/.test(nrT)
               && /\(float\(bpm\) - slow\) \/ \(float\(RAMP_TOP\) - slow\)/.test(nrF2('_on_beat'))
               && /_paint_flood\(\)/.test(nrF2('_paint')) && /draw_colored_polygon\(_quad\(col, row\)/.test(nrF2('_paint_board'))
               && /nrbtn:start;wait:30;num:NotationTable:_lean:>0\.07;nrtapmap;nrbeat:on;nrhit:click;nris:res\.perfect:1;/.test(bcCase('nrlean'))
               && /num:NotationTable:_fever_lv:>0\.9;num:NotationTable:_lean:>0\.12;/.test(bcCase('nrlean'))
               && /gs:motion_on=false;wait:60;num:NotationTable:_lean:<0\.001;nrtapmap;nrbeat:off;/.test(bcCase('nrlean')),
              '⭐⭐ NOTATION BLITZ ON THE BEAT  (his 11-03, the second): the board pulses every beat and leans back further as the tempo climbs (3° at the slowest, 16° by 150 BPM, 3° more in Fever), every square pressed where it is drawn (probed: all 64, and a real click), and Fever floods the cabinet; Motion: Reduced keeps the board flat and still');
            const mnF2 = (n) => fnGd(mnT, n);
            const stopAt = +(0.32 + 0.72 * (1 - 0.32)).toFixed(4);
            ok(/new_floor\(\)\s*\n\tphase = "await"\s*\n\tif not TableFX\.calm\(\):\s*\n\t\t_fall = \{ "t": 0\.0, "old": old, "depth": depth \}/.test(mnF2('_descend'))
               && /if not _fall\.is_empty\(\):\s*\n\t\t_land_fall\(\)\s*\n\t\treturn/.test(mnF2('press')) && /_fall = \{\}\s*\n\tfloor_start = _now/.test(mnF2('_land_fall'))
               && /minehop:5,7;num:MineTable:_fall:>0;[^"]*wait:30;num:MineTable:_fall:=0;mineclock:0\.4;/.test(bcCase('minedrop'))
               && /minepress:0,0;num:MineTable:_fall:=0;mineis:floor_hops:0;/.test(bcCase('minedrop')) && /gs:motion_on=false;[^"]*minehop:5,7;num:MineTable:_fall:=0;/.test(bcCase('minedrop'))
               && /_outside\(get_viewport\(\)\.get_visible_rect\(\), rim\)/.test(mnF2('_paint_fall')),
              '⭐⭐ THE SAND MINE AS A REAL DESCENT  (his 11-03, the third): the exit takes her up through the rock to the next floor, and the drop is only drawn: that floor is in play the moment she lands in the exit, a press ends the drop, its clock starts when she is down (probed: under 0.4 s run, not the drop\'s 0.65), no drop with Motion: Reduced, and nothing it moves is drawn past the shaft');
            ok(/_paint_board\(old, cam, false\)/.test(mnF2('_paint_fall')) && /_paint_board\(_floor_live\(\), cam - total, false\)/.test(mnF2('_paint_fall'))
               && /lerp\(_center\(princess\) - Vector2\(0\.0, total\), path\.y\) \+ Vector2\(0\.0, cam\)/.test(mnF2('_paint_fall'))
               && smPage.includes('drawFloor(fall.old, cam);') && smPage.includes('shaft: S.shaft }, cam - total);'),
              '⭐ …and the drop PANS UP, the page and the game alike  (his 12-27: "have sand mines pan the opposite direction when moving to next level"): the floor she leaves sinks away, the next comes down to meet her, and she rises out of the exit into it');
            /* ⭐ HIS 12-27 LIST (his: "yes change the exit to ▲ on both.  Then do number 1, 2, 3, 4, and 5 …  Also do number 7 and 9") */
            const smChk = fs.readFileSync(path.join(ROOT, 'tests/sandmine.check.js'), 'utf8');
            const ukPage = (((/\nconst UNDO_KEYS = \[([^\]]*)\];/.exec(smPage) || [])[1] || '').match(/'[^']*'/g) || []).map((k) => k.slice(1, -1).replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()));
            const ukGame = (((/\nconst UNDO_KEYS := \[([^\]]*)\]/.exec(mnT) || [])[1] || '').match(/"[^"]*"/g) || []).map((k) => k.slice(1, -1));
            const ukSame = ukPage.length > 8 && ukPage.join() === ukGame.join();
            ok(ukSame
               && smPage.includes('if (f >= KING_FLOOR && (f === KING_FLOOR || rnd() < 0.5)){') && mnF2('new_floor').includes('if f >= B.KING_FLOOR and (f == B.KING_FLOOR or rng.randf() < 0.5):')
               && smPage.includes('!(shut && a === S.shaft.x && b === S.shaft.y)') && mnF2('knight_moves').includes('not (shut and a == shaft)')
               && smPage.includes('const d = Math.max(Math.abs(c.x - S.shaft.x), Math.abs(c.y - S.shaft.y));\n      if (d < sd){ sd = d; step = c; }')
               && /var dk := maxi\(absi\(w\.x - shaft\.x\), absi\(w\.y - shaft\.y\)\)\s*\n\t+if dk < sd:/.test(mnF2('_choose'))
               && smPage.includes("if (e.t === 'K' && !c && kingChecked(e)){ e.dead = true; mated = e; return; }") && mnF2('_foes_turn').includes('if str(e["t"]) == "K" and c == null and _king_checked(e):')
               && smPage.includes('if (S.sealed){ S.sealed = false; S.score += PTS_CHECK;') && /if sealed:\s*\n\t+sealed = false\s*\n\t+score \+= B\.PTS_CHECK/.test(mnF2('_fork_and_check'))
               && smPage.includes('S.score += PTS_MATE;') && mnF2('_foes_turn').includes('score += B.PTS_MATE')
               && smPage.includes('const pts = PTS_FORK * (hit.length - 1);') && mnF2('_fork_and_check').includes('var pts := B.PTS_FORK * (hit.size() - 1)')
               && smPage.includes('if (S.promote.length >= 2) return;') && /if promote\.size\(\) >= 2:\s*\n\t\treturn/.test(mnF2('_promote'))
               && smPage.includes('if (f >= TOUR_FLOOR && rnd() < 0.15){') && mnF2('new_floor').includes('if f >= B.TOUR_FLOOR and rng.randf() < 0.15:')
               && smPage.includes('if (S.depth === SIDE_DEPTH){') && smPage.includes('if (!taken.has(key(0, wy))) doors.push({ x: 0, y: wy });')
               && mnF2('new_floor').includes('if depth == B.SIDE_DEPTH:') && mnF2('new_floor').includes('if not taken.has(Vector2i(0, wy)):')
               && (smPage.match(/if \(S\.hp <= 0\)\{ if \(!useHourglass\(true\)\) gameOver\(\); return; \}/g) || []).length === 2
               && (mnF2('_finish_foes').match(/if not use_hourglass\(true\):\s*\n\t+_game_over\(\)/g) || []).length === 2
               && smPage.includes("} else if (e.code === 'KeyU') useHourglass(false);") && mnF2('_take').includes('if once and ((k != null and k.keycode == KEY_U) or Pad.hit(event, Pad.LEFT)):')
               && smPage.includes('function fallSecs(){ return fall && carvedAt(fall.depth) ? CARVE_SECS : FALL_SECS; }')
               && mnF2('_fall_secs').includes('return CARVE_SECS if not _fall.is_empty() and _carved_at(int(_fall["depth"])) != "" else FALL_SECS')
               && smPage.includes('const CARVE_CAM = SHAFT_H / 2 + STRATA * 1.5 / 4;') && mnT.includes('const CARVE_CAM := SHAFT_H / 2.0 + STRATA * 1.5 / 4.0')
               && smPage.includes('if (f < 0.7) return { cam: p, her: p, sp: 0 };') && /if f < 0\.7:\s*\n\t\treturn Vector3\(p, p, 0\.0\)/.test(mnF2('_fall_path'))
               && /for c in B\.CARVED:/.test(mnF2('_carved_at'))
               && smPage.includes('while (floaters.some(f => f.life === f.max && Math.abs(f.x - p.x) < TILE / 2 && Math.abs(f.y - y) < 16)) y -= 18;')
               && /absf\(q\.x - p\.x\) < B\.TILE \/ 2\.0 and absf\(q\.y - p\.y\) < 16\.0\):\s*\n\t\tp\.y -= 18\.0/.test(mnF2('_floater'))
               && ['mineking', 'minefork', 'minetour', 'minehourglass', 'minecarve'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
               && /minefloor:11;mineis:sealed:false;mineis:king:0;minefloor:12;mineis:sealed:true;mineis:king:1;/.test(bcCase('mineking'))
               && /minehop:5,4;mineis:sealed:false;mineis:score:5;mineis:enemy:3,6:K;/.test(bcCase('mineking')) && /minehop:5,5;mineis:score:30;mineis:enemies:0;/.test(bcCase('mineking'))
               && /minehop:2,2;mineis:hp:2;mineis:enemy:3,2:K/.test(bcCase('mineking'))
               && /minehop:5,4;mineis:score:5;mineis:gold_run:0;[^"]*minehop:5,4;mineis:score:10;[^"]*minehop:5,4;mineis:score:0;/.test(bcCase('minefork'))
               && /mineis:promote:\[1, 6\];[^"]*mineis:floor_n:2;mineis:queens:1,6;/.test(bcCase('minefork'))
               && /mineis:lit:5;mineis:toast:RELIC;mineis:stack:2\/2;minefloor:7;mineis:side:none;minefloor:8;mineis:side:shut;/.test(bcCase('minetour'))
               && /minehop:0,2;mineis:side:open;mineis:score:15;mineis:gold_run:15;mineis:toast:RELIC;mineis:stack:3\/3/.test(bcCase('minetour'))
               && /minebtn:hourglass;mineis:princess:2,2;mineis:hourglasses:1;minehop:4,3;[^"]*key:u;mineis:princess:2,2;mineis:hourglasses:0;/.test(bcCase('minehourglass'))
               && /minehop:2,2;mineis:dead:false;mineis:hp:1;mineis:princess:1,0;[^"]*joy:x;mineis:princess:1,0;[^"]*minehop:2,2;mineis:dead:true/.test(bcCase('minehourglass'))
               && /mineis:depth:40;mineis:carve:X was here;[^"]*num:MineTable:_fall:>0;wait:60;num:MineTable:_fall:=0;[^"]*mineis:depth:50;mineis:carve:-;wait:30;num:MineTable:_fall:=0/.test(bcCase('minecarve'))
               && /the King strikes her beside it, and holds its square/.test(smChk) && /floaters born on one square in one tick stack/.test(smChk),
              '⭐⭐ HIS 12-27 LIST, THE PAGE AND THE GAME ALIKE  (his 12-27: "yes change the exit to ▲ on both.  Then do number 1, 2, 3, 4, and 5 …  Also do number 7 and 9"): from floor 12 a King beside the exit seals it, the first check opens it (+5) and the King steps to the free square nearest the exit she does not attack, or is mated (+25); a fork pays 5 a piece past the first; a pawn off the top waits on the next floor as a queen, two at most; a tour from floor 3; at 80m boot prints to a door in the west wall; the hourglass undoes a hop by U or the pad\'s X, and turns by itself on a hop that would end her; the drop into his words holds by them; floaters born on one square at once stack; and the suite plays each',
              ukSame ? 'the same undo keys, both sides' : 'the undo keys differ: ' + ukPage.join() + ' | ' + ukGame.join());
            ok(/_paint_board\(_floor_live\(\), 0\.0, true\)\s*\n\t\t\t_paint_shadows\(light\)\s*\n\t\t\t_paint_pieces\(\)/.test(mnF2('_paint'))
               && mnT.includes('_radial([0.0, 0.32, ' + stopAt + ', 1.0]')
               && /var dark := Color\(0\.016, 0\.012, 0\.004, minf\(0\.93, 0\.30 \+ float\(depth\) \/ 240\.0\)\)/.test(mnF2('_paint_light'))
               && smPage.includes('const g = ctx.createRadialGradient(c.x, c.y, r*0.32, c.x, c.y, r*fl);')
               && smPage.includes("g.addColorStop(0.72, 'rgba(4,3,1,' + (maxDark*0.5).toFixed(3) + ')');") && smPage.includes('const maxDark = Math.min(0.93, 0.30 + S.depth / 240);')
               && /mineput:p=3,3\|s=7,7\|e=P@3,5\|h=\|g=\|r=;wait:20;mineshade:3,6:6,3;/.test(bcCase('mineshade'))
               && /var lo := clampf\(tail\.x, 0\.0, W\)/.test(mnF2('_paint_wind')),
              '⭐ …her torch is a real light, smooth and flickering, falling off as the page\'s own gradient does (clear for a third, half dark at ' + stopAt + ', full at the edge), and everything on the sand throws a shadow from it (probed by its pixels: the sand behind a pawn is darker than open sand as far from her); the blowing sand stays in the cabinet');
            ok(/_cave_in\(pits\)/.test(mnF2('_finish_foes')) && /_fx\.pour\(/.test(mnF2('_cave_in')) && /_fx\.kick\(16\.0\)/.test(mnF2('_cave_in'))
               && /minehop:2,2;mineis:holes:0;mineis:hp:2;mineis:toast:caves in;num:MineTable:_fx\.parts:>20;/.test(bcCase('minecave'))
               && /static func rocks_for\(n: int, d: float\) -> Array:\s*\n\tvar r := RandomNumberGenerator\.new\(\)\s*\n\tr\.seed = hash\("rocks %d" % n\)/.test(mnT),
              '…a cave-in pours the sand back into every pit and shakes the mine, and the shaft has stone walls, the same stones for the same floor (their own dice, never the floor\'s)');
            const jnF = (n) => fnGd(jnT, n);
            ok(/"motion": motion_on if motion_chosen else null/.test(fnGd(gsAll, 'save_state')) && !/motion/.test(fnGd(gsAll, 'push_to_site'))
               && /motion_chosen = d\.get\("motion"\) != null\s*\n\tmotion_on = bool\(d\["motion"\]\) if motion_chosen else device_motion\(\)/.test(fnGd(gsAll, 'load_state'))
               && /var keep := \[sound_on, clock_shift, motion_on, motion_chosen\]/.test(fnGd(gsAll, 'use_save'))
               && /var keep := \[sound_on, clock_shift, character, motion_on, motion_chosen\]/.test(fnGd(gsAll, '_take_their_run'))
               && /prefers-reduced-motion: reduce/.test(fnGd(gsAll, 'device_motion'))
               && /_motion\.text = "Motion: Full" if GameState\.motion_on else "Motion: Reduced"/.test(jnF('_refresh'))
               && /GameState\.set_motion\(not GameState\.motion_on\)/.test(jnF('_toggle_motion'))
               && /above = h - _top - 18\.0 \* k - bar - \(bh \+ 6\.0 \* k\) - 26\.0 \* k >= float\(_rows\(\)\.size\(\)\) \* MIN_PITCH \* k/.test(jnF('_layout'))
               && /clampf\(\(_body\.size\.y - 26\.0 \* k\) \/ float\(rows\.size\(\)\), MIN_PITCH \* k, 30\.0 \* k\)/.test(jnF('_paint'))
               && /"motion": False/.test(gdTxt('tests/savefix.py'))
               && /jbtn:Motion: Full;gseq:motion_on=false;gseq:motion_chosen=true;/.test(bcCase('fxmotion')) && /jnobtn:Motion;jfits;/.test(bcCase('fxmotionphone')),
              '⭐ …and MOTION, FULL OR REDUCED, on the Journal\'s Town tab by the time zone: a device preference like the mute (saved, never pushed, kept through a change of save and a run come down), following the device until it is chosen (the phone\'s own Reduce Motion on the website), shown only where the card still holds every row, so on a phone its own setting is the switch (probed on his 352×560)');
            /* ⭐ THE JOURNAL WHOLE ON EVERY PHONE (his 11-04: "fix the journal") */
            const prJ = gdTxt('tests/probe.gd');
            const jfitsT = (/\n\t{3}"jfits":[\s\S]*?(?=\n\t{3}"|\n\S)/.exec(prJ) || [''])[0];
            ok(/# ⚠ CLIPPED, NEVER WIDER[^\n]*\n\t\t_btns\[i\]\.clip_text = true/.test(jnF('_layout'))
               && /if p2 \/ k >= float\(b\) \+ 11\.0 and _whole_in_two\(rows, cut, f, s2, bx2\):/.test(jnF('_paint'))
               && /var p2 := body \/ float\(rows\.size\(\) \+ cut\.size\(\)\)/.test(jnF('_paint'))
               && /var h := pitch \* \(2\.0 if two\.has\(i\) else 1\.0\)/.test(jnF('_paint'))
               && /_cut_shown \+= 1/.test(jnF('_value')) && /var sp := _split\(f, t, room, size\) if two else/.test(jnF('_value'))
               && /get_content_margin\(SIDE_LEFT\) \+ st\.get_content_margin\(SIDE_RIGHT\)/.test(jfitsT)
               && /if want5 > bb\.size\.x \+ 0\.5:\s*\n\t+bad5\.append\("%s cut \(%\.0f of %\.0f\)"/.test(jfitsT)
               && /RES=390x844;/.test(bcCase('jrnphone')) && /key:2;jrn:1;jfits;jcut:0;/.test(bcCase('jrnphone'))
               && /key:4;jrn:3;jfits;jcut:0;/.test(bcCase('jrnphone')) && /RES=352x560;/.test(bcCase('jrnhis'))
               && /key:5;jrn:4;jfits;/.test(bcCase('jrndesk'))
               && ['jrnphone', 'jrndesk', 'jrnhis'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT)),
              '⭐ …and THE JOURNAL WHOLE ON EVERY PHONE  (his 11-04: "fix the journal"): on a tall phone full screen People sat on Town and the time zone lost its words (the UI scale, now never narrower than 400 across); a tab is clipped, never wider; a value cut short takes a second line where the card has the lines for it, the font a step smaller only as far as those need, and a card with none to spare (his phone\'s Town) is as it was (probed: every tab at 390x844, on his 352x560 and on the desktop, every label whole, and on the tall phone\'s Town and Board no value cut short)');
            /* ⭐ THE WEBSITE'S TWO ROOMS, AS THE GAME HAS THEM (his 11-03: "the website version should always match our game") */
            const pageN = (src, name) => +((new RegExp('\\b' + name + ' = ([\\d.]+)[,;]').exec(src) || [])[1]);
            const gameN = (src, name) => +((new RegExp('const ' + name + ' := ([\\d.]+)').exec(src) || [])[1]);
            const viewOff = ['PULSE', 'LEAN_MIN', 'LEAN_SPAN', 'LEAN_FEVER', 'FOCAL'].filter((n) => !(pageN(nrPage, n) > 0 && pageN(nrPage, n) === gameN(nrT, n)))
              .concat(['FALL_SECS', 'CARVE_SECS', 'STRATA'].filter((n) => !(pageN(smPage, n) > 0 && pageN(smPage, n) === gameN(mnT, n))));
            const pkgT = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
            const gamesRun = ((/"test:games": "([^"]*)"/.exec(pkgT) || [])[1] || '');
            ok(viewOff.length === 0
               && /const fp = unlean\(mx, my\);/.test(nrPage) && /function drawFlood\(\)/.test(nrPage) && /if \(kind === 'perfect' && !calm\(\)\) V\.hold = 0\.045;/.test(nrPage)
               && nrPage.includes("matchMedia('(prefers-reduced-motion: reduce)')") && smPage.includes("matchMedia('(prefers-reduced-motion: reduce)')")
               && smPage.includes('if (fall){ e.preventDefault(); landFall(); return; }') && smPage.includes('if (!calm()) fall = { t: 0, old, depth: S.depth };')
               && /function landFall\(\)\{\s*\n\s*fall = null;\s*\n\s*if \(!S\) return;\s*\n\s*S\.floorStart = Date\.now\(\);/.test(smPage)
               && smPage.includes('else { L = torchAt(); drawWalls(0, S.depth, rocks, L); drawBoard(); drawShadows(L); drawEntities(); }')
               && smPage.includes('S.relics.forEach(r => drawRelic(center(r.x, r.y)));')
               && /node tests\/notation\.check\.js/.test(gamesRun) && /node tests\/sandmine\.check\.js/.test(gamesRun)
               && /every square of the leaning board is pressed where it is drawn/.test(fs.readFileSync(path.join(ROOT, 'tests/notation.check.js'), 'utf8'))
               && /a press in the drop ends it, and hops nowhere/.test(fs.readFileSync(path.join(ROOT, 'tests/sandmine.check.js'), 'utf8')),
              '⭐ …and the WEBSITE\'S Notation Run and Sand Mine Depths have them too, numbers equal to the game\'s (the lean, the pulse, the drop): a press read back through the lean, the flood, the drop that a press ends and whose floor\'s clock starts when she lands, the shadows, the relics glinting (the page never drew them), the device\'s Reduce Motion; test:games plays both in a browser',
              viewOff.length ? 'not the game\'s: ' + viewOff.join(' ') : 'the lean, the pulse and the drop, the game\'s numbers');
            /* ⭐ TV-STYLE CUTS AT THE CHESS TABLE (his 11-04: "tv-style camera cuts next") */
            const ctF = (n) => fnGd(ctT, n);
            ok(/"capture": \{ "secs": 0\.40,/.test(ctT) && /"check": \{ "secs": 0\.45,/.test(ctT) && /"mate": \{ "secs": 1\.60,/.test(ctT)
               && /const CARD_AFTER := 0\.5\b/.test(ctT) && /float\(_cut\["t"\]\) < CARD_AFTER/.test(ctF('_card_held')) && /if _card_held\(\):\s*\n\t\tpass/.test(ctT)
               && /if cut != "" and not TableFX\.calm\(\) and _walk\.is_empty\(\):\s*\n\t\t_cut = \{ "kind": cut, "at": at, "t": 0\.0 \}/.test(ctF('_landed'))
               && /and _clock_on\(\) and _cut\.is_empty\(\) and _walk\.is_empty\(\):/.test(ctF('_process'))
               && /var sq := _sq_at_screen\(e\.position\)\s*\n\t\tif e\.pressed and not _walk\.is_empty\(\):\s*\n\t\t\t_finish_walk\(\)\s*\n\t\t\treturn\s*\n\t\tif e\.pressed:\s*\n\t\t\t_end_cut\(\)/.test(ctF('_board_input'))
               && /return _stage\.get_transform\(\)\.affine_inverse\(\) \* \(p - _clip\.position\)/.test(ctF('_on_board'))
               && /not event\.is_pressed\(\):\s*\n\t\treturn\n\t_end_cut\(\)/.test(ctF('_take'))
               && /_clip\.clip_contents = true/.test(ctT) && /_stage\.draw\.connect\(_paint_stage\)/.test(ctT)
               && /tablecut:check:e1;[^"]*tablepress:e1;cutis:none;tableis:sel:60;/.test(bcCase('tablecut'))
               && /tablemove:a1a8;wait:6;cutis:check;tleft:b:mark;fxpeak:10:0\.6;tleft:b:same;/.test(bcCase('tablecut'))
               && /gs:motion_on=false;[^"]*tablemove:a1a8;wait:6;cutis:none;/.test(bcCase('tablecut'))
               && /cutis:mate;tablenobtn:close;[^"]*wait:30;cutis:mate;tableshows:close;/.test(bcCase('tablefx'))
               && new RegExp('^[^#\\n]*\\btablecut\\b', 'm').test(suiteT),
              '⭐⭐ TV-STYLE CUTS AT THE CHESS TABLE  (his 11-04: "tv-style camera cuts next"): the board is drawn on a stage the camera moves inside its frame: a capture\'s close-up, a check\'s push in on the king, a mate\'s slow circle round him; a cut pauses the clock, any press ends it and is read through the camera onto the square drawn under it, the game\'s card waits half a second at most, and Motion: Reduced has none (probed: a forced cut pressed through, a check\'s cut with Black\'s clock still and its shake a tenth of what it was, a mate\'s card up while it circles)');
            /* ⭐ THE TILTED 3D BOARD (his 11-04: "then tilted 3d chess board") */
            const b3T = rd('board3d.gd');
            const b3F = (n) => fnGd(b3T, n);
            const genP = gdTxt('tests/gen_pieces3d.js');
            const genH = (/const HEIGHT = \{([^}]*)\}/.exec(genP) || [])[1] || '';
            const tallOff = ['K', 'Q', 'B', 'N', 'R', 'P'].filter((L) => {
              const g = +((new RegExp('\\b' + L + ': ([\\d.]+)').exec(genH) || [])[1]);
              const b = +((new RegExp('"' + L + '": ([\\d.]+)').exec(b3F('tall')) || [])[1]);
              return !(g > 0 && Math.abs(g - b) < 0.0015);
            });
            const glbOff = ['P', 'B', 'N', 'K', 'Q', 'R'].filter((c) => !fs.existsSync(path.join(GD, 'pieces3d', c + '.glb'))
              || !fs.existsSync(path.join(GD, 'pieces3d', c + '.glb.import')));
            const tapT = (/\n\t{3}"tapmap":[\s\S]*?(?=\n\t{3}"|\n\S)/.exec(gdTxt('tests/probe.gd')) || [''])[0];
            ok(/^class_name Board3D\nextends SubViewportContainer/.test(b3T) && /_vp\.own_world_3d = true/.test(b3T)
               && /const TILT := 54\.0/.test(b3T) && /const FOV := 24\.0/.test(b3T)
               && /func rest_camera\(\) -> void:\s*\n\t_fit\(\)\s*\n\t_pose\(_aim, 0\.0, _dist\)/.test(b3T)
               && /<= EDGE:/.test(b3F('_fit')) && /pts\.append\(Vector3\(x \* 0\.8, TALLEST, -3\.5 \* SQ\)\)/.test(b3F('_fit'))
               && /_pose\(aim, orbit \* a, _dist \/ lerpf\(1\.0, push, a\)\)/.test(b3F('cam_cut'))
               /* ⚠ a capture's close-up halved (his 11-11, "too intense"), and every close-up halved again (his 11-20): the flat
                  board's and the 3D camera's (the 11-20 block holds all three) */
               && /"capture": \{ "secs": 0\.40, "zoom": 1\.025125, "push": 1\.05234375,/.test(ctT) && /float\(c\["push"\]\)\)/.test(ctF('_apply_cam'))
               /* …and a dog's walk-in 25% slower (his 11-11): a ply's slide and its pause, 0.48 → 0.60 */
               && /const WALK_SECS := 0\.44\n/.test(ctT) && /const SLIDE := 0\.16 /.test(ctT)
               && /minf\(_ray_post\(o, d, world\(v\), 0\.33 \* SIZE, h \* 0\.55\), _ray_post\(o, d, world\(v\), 0\.2 \* SIZE, h\)\)/.test(b3F('square_at'))
               && /if square_at\(p\) == v:\s*\n\t\t\treturn p/.test(b3F('press_point'))
               && /for pair in \[\[code, true\], \[code\.substr\(1, 1\), false\]\]:/.test(b3F('_model')) && /"res:\/\/pieces3d\/%s\.glb"/.test(b3F('_model'))
               && /material_override = _skin\("w" if white else "b"\)/.test(b3F('_make'))
               && /for v in _pieces:\s*\n\t\t\(_pieces\[v\]\["node"\] as Node3D\)\.queue_free\(\)\s*\n\t_pieces\.clear\(\)/.test(b3F('build'))
               && /render_target_update_mode = SubViewport\.UPDATE_ONCE/.test(b3F('paint')) && /UPDATE_ALWAYS/.test(b3F('live'))
               && tallOff.length === 0 && glbOff.length === 0 && /--python', path\.join\(__dirname, 'blender_glb\.py'\)/.test(genP)
               && /_b3 = Board3D\.new\(\)\s*\n\t_clip\.add_child\(_b3\)/.test(ctT)
               && /var sq := _sq_at_screen\(e\.position\)/.test(ctF('_board_input'))
               && /return _sq_at\(_on_board\(p\)\)/.test(ctF('_sq_at_screen')) && /_b3\.square_at\(/.test(ctF('_sq_at_screen'))
               && /_b3\.press_point\(_view\(i\)\)/.test(ctF('_screen_of'))
               && /_clip\.position \+ _b3\.rest_point\(_view\(i\)\)/.test(ctF('_fx_pt')) && /_b3\.fx_map\(_view\(int\(_cut\["at"\]\)\)\)/.test(ctF('_fx_map'))
               && /var fm := _fx_map\(\)\s*\n\t\t_fx\.paint\(_art, fm\[0\], float\(fm\[1\]\), null\)/.test(ctF('_paint'))
               && /var cap_sq := int\(m\.to\) if not m\.get\("ep", false\) else int\(m\.to\) \+ \(8 if mover == "w" else -8\)/.test(ctF('_apply'))
               && /_b3\.cam_cut\(/.test(ctF('_apply_cam')) && /var c := _fx_pt\(to\)/.test(ctF('_landed'))
               && /"Board: 3D" if not _flat\(\) else "Board: Flat"/.test(ctF('_layout')) && /tools\.append\(_btns\["view"\]\)/.test(ctT)
               && /kv\.keycode == KEY_V\) or Pad\.hit\(event, Pad\.R\)\):\s*\n\t\t_toggle_view\(\)/.test(ctF('_take'))
               && /"board_flat": board_flat/.test(fnGd(gsAll, 'save_state')) && !/board_flat/.test(fnGd(gsAll, 'push_to_site'))
               && /board_flat = bool\(d\.get\("board_flat", false\)\)/.test(fnGd(gsAll, 'load_state'))
               && /board_flat = keep_flat/.test(fnGd(gsAll, 'use_save')) && /board_flat = keep_flat/.test(fnGd(gsAll, '_take_their_run'))
               && /"board_flat": True/.test(gdTxt('tests/savefix.py'))
               && /for i in 64:/.test(tapT) && /tm\.call\("_sq_at_screen", tm\.call\("_screen_of", i\)\)/.test(tapT)
               && /num:ChessTable:_b3\.visible:=1;tapmap;/.test(bcCase('table3d')) && /cutis:check;tapmap;/.test(bcCase('table3d'))
               && /wait:7;cutis:check;ringon:e8:12;tapmap;/.test(bcCase('table3d'))
               && /tablemove:e4d5;wait:4;num:ChessTable:_b3\._falling:>0;/.test(bcCase('table3d'))
               && /key:v;num:ChessTable:_b3\.visible:=0;gseq:board_flat=true;tapmap;/.test(bcCase('table3d'))
               && new RegExp('^[^#\\n]*\\btable3d\\b', 'm').test(suiteT),
              '⭐⭐ THE TILTED 3D BOARD  (his 11-04: "then tilted 3d chess board"): every table\'s board in 3D at a tilt, in his own Blender pieces (all six his; each one model for both sides, in the board\'s two materials), the table\'s woods under a lamp with real shadows, fitted to its frame whatever its shape; a move arcs, a capture knocks the taken piece aside, the cuts move its camera and a ring rides it with its piece; a press is the piece or the square under it, as drawn; "Board: Flat" (V, a pad\'s R) is a device preference (probed: all 64 squares pressed where they are drawn, at rest, in a cut and flat; a check\'s ring held on the king through the cut)',
              tallOff.length || glbOff.length ? 'off: ' + tallOff.concat(glbOff).join(' ') : 'six models, at the canon heights');
            /* ⭐ PUSH IN WHEN YOU SIT, AND THE OPPONENT ACROSS (his 11-05, #1 of the view ideas) */
            const tpT = rd('table_push.gd');
            const tpF = (n) => fnGd(tpT, n);
            const tsT = rd('table_seat.gd');
            const tsF = (n) => fnGd(tsT, n);
            const offOf = (needs) => Object.keys(needs).filter((k) => !needs[k]);
            const pushOff = ['chess_table.gd', 'shogi_table.gd', 'drill_table.gd', 'notation_table.gd', 'mine_table.gd'].filter((f) => {
              const t = rd(f);
              const shut = fnGd(t, f === 'chess_table.gd' ? '_shut' : '_leave');
              return !/add_child\(dim\)\s*\n\tTablePush\.push\(self, dim(, errand\.get\("ring", Vector2\.INF\))?\)/.test(t)
                || !/TablePush\.pull\(self, (ChessTable\.)?SHADE(, errand\.get\("ring", Vector2\.INF\))?\)/.test(shut)
                || shut.indexOf('TablePush.pull(') > shut.indexOf('closed.emit()');
            }).concat(offOf({
              'class': /^class_name TablePush\nextends Node/.test(tpT),
              'reads the screen': /uniform sampler2D screen : hint_screen_texture/.test(tpT),
              'zooms on the focus': /vec2 uv = focus \+ (\(SCREEN_UV - focus\)|p \/ vec2\(aspect, 1\.0\)) \/ mix\(1\.0, zoom, a\);/.test(tpT),
              'calm push': /if TableFX\.calm\(\):\s*\n\t\treturn/.test(tpF('push')),
              'calm pull': /if TableFX\.calm\(\) or /.test(tpF('pull')),
              'the town is yours': /dim\.mouse_filter = Control\.MOUSE_FILTER_IGNORE/.test(tpF('pull')),
              'a press finishes it': /if event\.is_pressed\(\) and not event\.is_echo\(\)[^\n]*:\s*\n\t\t_step\(1\.0\)/.test(tpF('_input')),
              'and is still the press': !/set_input_as_handled/.test(tpT),
              'first frame': /if _first:\s*\n\t\t_first = false\s*\n\t\treturn\s*\n\t_t \+= minf\(delta, 0\.1\)/.test(tpF('_process')),
              'lets go': /if _in:\s*\n\t\t_dim\.material = null\s*\n\t\tqueue_free\(\)\s*\n\telse:\s*\n\t\tget_parent\(\)\.queue_free\(\)/.test(tpF('_step')),
              'where you sit': /get_first_node_in_group\("town_player"\)/.test(tpF('_focus')),
              'case in/out': /pushis:in;shot:table_push_0;wait:9;pushis:in;[^"]*pushis:none;shot:table_pushed;tablebtn:leave;pushis:out;/.test(bcCase('tablepush')),
              'case esc': /wait:10;pushis:in;key:escape:0;pushis:out;layer:ChessTable:0;/.test(bcCase('tablepush')),
              'case calm': /gs:motion_on=false;sit:Maxwell:maxwell:10;wait:1;pushis:none;/.test(bcCase('tablepush')),
              'case drill': /layer:DrillTable:1;pushis:in;wait:40;pushis:none;/.test(bcCase('tablepush')),
              'suite': new RegExp('^[^#\\n]*\\btablepush\\b', 'm').test(suiteT),
            }));
            ok(pushOff.length === 0,
              '⭐⭐ PUSH IN WHEN YOU SIT  (his 11-05, view idea #1: "the camera eases from the town into the table, the town blurs behind … getting up pulls back out"): at all five tables the town is read off the screen and eased in on where you sit, blurred and darkened to the table\'s shade as the table comes up over it; getting up pulls back out over a town that is yours at once; any press finishes it and still does what it does, the first frame\'s build time is not counted, and pushed in the table lets go of the screen; Motion: Reduced has neither (probed: in, still, out, an Esc mid-push standing you up, none when calm, the Drill table\'s own)',
              pushOff.length ? 'off: ' + pushOff.join(' · ') : 'all five tables');
            const shT = rd('people_sheet.gd');
            const FRONT = +((/const FRONT := (\d+)/.exec(shT) || [])[1]);
            const IDLES = +((/const IDLES := (\d+)/.exec(shT) || [])[1]);
            const frPng = GDF('people_front.png'), frGlb = GDF('nate.glb');
            const frHas = fs.existsSync(frPng) && fs.existsSync(frPng + '.import') && fs.existsSync(frGlb);
            const frHead = frHas ? fs.readFileSync(frPng).subarray(16, 24) : null;
            const frW = frHead ? frHead.readUInt32BE(0) : 0, frH = frHead ? frHead.readUInt32BE(4) : 0;
            const seatOff = offOf({
              'class': /^class_name TableSeat\nextends Control/.test(tsT),
              'no presses': /mouse_filter = Control\.MOUSE_FILTER_IGNORE/.test(tsF('_init')),
              'dressed': /_build = TownPeople\.dress\(self, who, key\)\["build"\]/.test(tsF('sit')),
              'the front bank': /var t := TownPeople\.front\(_breath\)/.test(tsF('_draw')),
              'through the camera': /var edge := board\.seen\(Vector3\(0\.0, 0\.0, -FAR\)\)/.test(tsF('_draw')) && /var top := board\.seen\(head\(_build\.y\)\)/.test(tsF('_draw')),
              'redrawn as it moves': /if (moving or )?now != _cell or cam != _seen:/.test(tsF('_process')),
              'the far edge': /const FAR := Board3D\.HALF/.test(tsT) && /bm\.size = Vector3\(HALF \* 2\.0, /.test(b3F('_drawn')) && /var e := HALF\n/.test(b3F('_fit')),
              'in the fit': /if seat_at != Vector3\.ZERO:\s*\n\t\tpts\.append\(seat_at\)/.test(b3F('_fit')),
              'seen': /return _cam\.unproject_position\(p\)/.test(b3F('seen')),
              'under the board': /_seat = TableSeat\.new\(\)\s*\n\t_clip\.add_child\(_seat\)\s*\n\t_b3 = Board3D\.new\(\)\s*\n\t_clip\.add_child\(_b3\)\s*\n\t_seat\.board = _b3\s*\n\t_b3\.seat_at = _seat\.head\(\)/.test(ctT),
              'with the board': /_seat\.size = frame\.size\s*\n\t_seat\.visible = _b3\.visible\s*\n\tif _seat\.visible:\s*\n\t\t_seat\.sit\(/.test(ctF('_layout')),
              'shaken with it': /_b3\.position = _fx\.offset\(\)\s*\n\t\t_seat\.position = _b3\.position/.test(ctT),
              'FRONT 384 x 4': FRONT === 384 && IDLES === 4,
              'people_front.png': frHas,
              'its size': frW === FRONT * IDLES && frH === FRONT,
              'newer than nate.glb': frHas && fs.statSync(frPng).mtimeMs >= fs.statSync(frGlb).mtimeMs,
              'never nobody': /if _front\[0\] == null:\s*\n\t\treturn cell\(Vector2\.DOWN, phase01, false\)/.test(fnGd(shT, 'front')),
              'the bake': /fr\.pose_exact\(0\.0, float\(fi\) \/ float\(TownPeople\.IDLES\), false\)/.test(gdTxt('tests/probe.gd')),
              'case frontsheet': /\n\s*frontsheet\) SEQ="wait:10;frontsheet"/.test(bcCases),
              'case seated': /tablebtn:play;wait:10;seatis:Maxwell;/.test(bcCase('tableseat')),
              'case cut': /cutis:check;shot:table_seat_cut;/.test(bcCase('tableseat')),
              'case flat': /key:v;seatis:;key:v;seatis:Maxwell/.test(bcCase('tableseat')),
              'suite': new RegExp('^[^#\\n]*\\btableseat\\b', 'm').test(suiteT),
            });
            ok(seatOff.length === 0,
              '⭐⭐ THE OPPONENT SITS ACROSS FROM YOU  (his 11-05, view idea #1): whoever you play is behind the 3D board\'s far edge, dressed as the town dresses them and breathing, their own men in front of them; drawn under the board\'s picture and placed through its camera, so the pieces cover them and a cut brings them closer; the board moves down for their head and never shrinks; the picture is the town\'s own photograph of nate.glb, facing you, at 384px (people_front.png, baked by the probe\'s frontsheet, never older than the model) (probed: Maxwell seated with his head in the frame and the edge across his waist, through a check\'s cut, gone flat)',
              seatOff.length ? 'off: ' + seatOff.join(' · ') : frW + 'x' + frH);
            /* ⭐ THE ONE ACROSS ANSWERS YOUR MOVE, AND THE ROOM FOLLOWS WHO IS WINNING (his 11-05, #5 and #4) */
            const tjT = rd('table_judge.gd');
            const tjF = (n) => fnGd(tjT, n);
            const faceOff = offOf({
              'class': /^class_name TableJudge\nextends RefCounted/.test(tjT),
              'no search, no thread': !/_nega|best_move|Thread|WorkerThreadPool/.test(tjT),
              'the swing': /const SWING := 150/.test(tjT),
              'settled': /var gain := best_capture\(S\.b, str\(S\.turn\)\)\s*\n\treturn m \+ gain if S\.turn == side else m - gain/.test(tjF('settled')),
              'over is no face': /if theirs\.is_empty\(\):\s*\n\t\treturn ""/.test(tjF('verdict')),
              'their mate is a smile': /if ChessRules\.in_check\(s2, side\) and ChessRules\.legal_moves\(s2\)\.is_empty\(\):\s*\n\t\t\treturn "smile"/.test(tjF('verdict')),
              'won or given': /var d := settled\(after, side\) - material\(before\.b, side\)/.test(tjF('verdict')),
              'a guarded piece': /best = maxi\(best, v - a if held else v\)/.test(tjF('best_capture')),
              'a king takes the unguarded': /if a == KING_AT and held:\s*\n\t\t\tcontinue/.test(tjF('best_capture')),
              'placeholders, his': /⭐ PLACEHOLDERS, HIS TO CRAFT/.test(tsT) && /"frown": \[/.test(tsT) && /"smile": \[/.test(tsT),
              'calm, none': /if not REACT\.has\(kind\) or TableFX\.calm\(\) or not is_visible_in_tree\(\):\s*\n\t\treturn/.test(tsF('react')),
              'lean while they think': /thinking = true\s*\n\t_seat\.lean\(true\)/.test(ctF('_their_turn'))
                && /_seat\.lean\(false\)\s*\n\tvar v := _verdict\(\)[\s\S]*?\n\t_apply\(m\)/.test(ctF('_theirs')) && /_seat\.lean\(false\)/.test(ctF('_end')),
              'every move judged': /var before := S\s*\n\tS = _make\(S, m\)\s*\n\t_judge\(before, mover\)/.test(ctF('_apply'))
                && /func _make\(s0: Dictionary, m: Dictionary\) -> Dictionary:\s*\n\treturn ChessRules\.make_move\(s0, m\)/.test(ctF('_make')),
              'only your move': /_face = TableJudge\.verdict\(before, S, side\) if mover == side and _walk\.is_empty\(\) else ""/.test(ctF('_judge')),
              'once the camera is back': /if _face != "" and anim\.is_empty\(\) and _cut\.is_empty\(\):\s*\n\t\t_seat\.react\(_face\)/.test(ctF('_process')),
              'a pawn shows': /var w := sqrt\(minf\(absf\(float\(cp\)\) \/ MOOD_FULL, 1\.0\)\)/.test(ctF('_mood_of')) && /const MOOD_FULL := 500\.0/.test(ctT),
              'the glow': /const MOOD_GLOW := 0\.45/.test(ctT) && /_glow\.draw_texture_rect\(_glow_t, /.test(ctF('_paint_glow')),
              'under the board': ctT.indexOf('add_child(_glow)') > 0 && ctT.indexOf('add_child(_glow)') < ctT.indexOf('add_child(_clip)'),
              'the lamp': /_key\.light_color = Color\.WHITE\.lerp\(MOOD_GOLD if w > 0\.0 else MOOD_COLD, absf\(w\) \* MOOD_LAMP\)/.test(b3F('mood')),
              'a new game, no light': /_mood_to = 0\.0\s*\n\t_face = ""/.test(ctF('_start')),
              'resumed, its own light': /_mood_to = _mood_of\(TableJudge\.settled\(S, side\)\)/.test(ctF('_resume')),
              'case judged': /judgeis:4k3\/8\/8\/4n3\/3P4\/8\/8\/4K3 w - - 0 1:d4e5:frown;/.test(bcCase('tablereact'))
                && /:a1b1:smile;/.test(bcCase('tablereact')) && /:e3d5:;/.test(bcCase('tablereact')) && /:g2g4:smile;/.test(bcCase('tablereact')),
              'case at the table': /tablemove:d4e5;wait:12;cutis:capture;seatact:;leanis:1;wait:30;seatact:frown;/.test(bcCase('tablereact'))
                && /tableuntil:moves:2:900;leanis:0;wait:30;num:ChessTable:_mood:>0\.1;/.test(bcCase('tablereact'))
                && /tablemove:a1b1;wait:12;seatact:smile;num:ChessTable:_mood_to:<-0\.1;/.test(bcCase('tablereact'))
                && /gs:motion_on=false;[^"]*tablemove:d4e5;wait:12;seatact:;/.test(bcCase('tablereact')),
              'suite': new RegExp('^[^#\\n]*\\btablereact\\b', 'm').test(suiteT),
            });
            ok(faceOff.length === 0,
              '⭐⭐ THE ONE ACROSS ANSWERS YOUR MOVE, AND THE ROOM FOLLOWS WHO IS WINNING  (his 11-05, view ideas #5 and #4: "#5 (I\'ll craft them myself but placeholders are good)"): after every move the material is settled by the best capture the side to move has (no search: the web build has no threads); they lean in while they think, frown at a move that wins you something and smile at one that gives something away or lets them mate, once the camera is back on them (placeholders, his to craft, none with Motion: Reduced); the glow behind the board and the 3D lamp go gold as you get ahead and cold blue behind, a pawn already showing and a rook all of it (probed: six positions judged, the frown after a capture\'s cut, the lean and the sit-back, the smile, the light both ways, flat and 3D)',
              faceOff.length ? 'off: ' + faceOff.join(' · ') : 'judged, answered, lit');
            /* ⭐ THE REST OF HIS VIEW PICKS (11-05: "Numbers 11-14 are great too"): #13 rings swirl, #12 cut-ins, #11 slow
               motion on a near miss, #14 photo mode anywhere */
            const vwFade = rd('fade.gd'), vwPortal = rd('portal.gd'), vwMine = rd('mine_table.gd'), vwNote = rd('notation_table.gd');
            const vwKit = rd('table_fx.gd'), vwCross = rd('crossing.gd'), vwCut = rd('table_cutin.gd'), vwPhoto = rd('town_photo.gd');
            const vwChal = rd('state_challenge.gd');
            const swirlOff = offOf({
              'one shader, turned': /const SWIRL := 5\.0/.test(tpT) && /uniform float twist = 0\.0;/.test(tpT)
                && /p = vec2\(p\.x \* cos\(t\) - p\.y \* sin\(t\), p\.x \* sin\(t\) \+ p\.y \* cos\(t\)\);/.test(tpT),
              'a table from a ring': /static func push\(table: CanvasLayer, dim: ColorRect, ring := Vector2\.INF\)/.test(tpT)
                && /static func pull\(table: CanvasLayer, shade: Color, ring := Vector2\.INF\)/.test(tpT)
                && /TablePush\.push\(self, dim, errand\.get\("ring", Vector2\.INF\)\)/.test(vwMine)
                && /TablePush\.pull\(self, ChessTable\.SHADE, errand\.get\("ring", Vector2\.INF\)\)/.test(vwMine),
              'the ring hands it on': /GameState\.challenge\.sit_lesson\(str\(GAMES\[game\]\["table"\]\), global_position\)/.test(vwPortal)
                && /func sit_lesson\(id: String, ring := Vector2\.INF\) -> void:/.test(vwChal) && /\.merged\(\{ "ring": ring \} if ring\.is_finite\(\) else \{\}\)\)/.test(fnGd(vwChal, 'sit_lesson')),
              'the crossing swirls': /TownFade\.cross\(self, func\(\) -> void: _through\(you\), global_position\)/.test(vwPortal)
                && /static func cross\(from: Node, then: Callable, ring := Vector2\.INF\) -> void:/.test(vwFade)
                && /if ring\.is_finite\(\) and not TableFX\.calm\(\):/.test(fnGd(vwFade, 'cross'))
                && /_rect\.material = TablePush\.material\(Color\.BLACK, TablePush\.SWIRL, _ring, /.test(vwFade)
                && /t\.tween_method\(_swirl_a, 1\.0, 0\.0, SWIRL_IN\)/.test(fnGd(vwFade, '_lift')),
              'brisk': /const SWIRL_OUT := 0\.25/.test(vwFade) && /const SWIRL_IN := 0\.35/.test(vwFade),
              'case': /pushis:in:swirl;/.test(bcCase('ringswirl')) && /pushis:out:swirl;/.test(bcCase('ringswirl'))
                && /useat:620,-160;fadeis:swirl:200;/.test(bcCase('ringswirl')) && /pick:Back through the ring;fadeis:swirl:300;/.test(bcCase('ringswirl'))
                && /gs:motion_on=false;useat:620,-160;fadeis:plain:200;/.test(bcCase('ringswirl')),
              'suite': new RegExp('^[^#\\n]*\\bringswirl\\b', 'm').test(suiteT),
            });
            ok(swirlOff.length === 0,
              '⭐⭐ A RING SWIRLS YOU INTO ITS GAME AND SPINS YOU BACK OUT  (his view idea #13): the push-in\'s own picture of the town, turned about the ring as it closes in: into the Sand Mine\'s table at the camp and back out of it, and through a board world\'s ring on the way in and on the way home; brisk, and a plain fade with Motion: Reduced (probed: both tables\' swirls, both crossings, the calm fade)',
              swirlOff.length ? 'off: ' + swirlOff.join(' · ') : 'the table and the crossing');
            const cutOff = offOf({
              'class': /^class_name TableCutIn\nextends Control/.test(vwCut) && /mouse_filter = Control\.MOUSE_FILTER_IGNORE/.test(fnGd(vwCut, '_init')),
              'whoever you play': /_body = TownPlayerModel\.make\(PX, TownPlayerModel\.TILT, GameState\.character\)/.test(vwCut)
                && /_body\.sign\(GameState\.character\)/.test(vwCut) && /_body\.sign_win\(\)/.test(fnGd(vwCut, 'play')),
              'renders only while it plays': /_body\.render_target_update_mode = SubViewport\.UPDATE_ALWAYS/.test(fnGd(vwCut, 'play'))
                && /_body\.render_target_update_mode = SubViewport\.UPDATE_DISABLED/.test(fnGd(vwCut, '_process')),
              'calm, none': /if TableFX\.calm\(\) or _body == null or _t >= 0\.0:\s*\n\t\treturn/.test(fnGd(vwCut, 'play')),
              'Fever': /fever_on = true\s*\n\t\t\t_milestone = \{ "text": "FEVER — DOUBLE POINTS", "life": 74\.0 \}\s*\n\t\t\t_cutin\.play\(\)/.test(vwNote),
              'a streak of four': /if combo % 4 == 0:\s*\n\t\t_cutin\.play\(\)/.test(fnGd(vwMine, '_reward')),
              'the Champ\'s run': /if run and streak >= 2 and _cutin != null:\s*\n\t\t_cutin\.play\(\)/.test(ctF('_puzzle_over'))
                && /if not puzzle\.is_empty\(\):\s*\n\t\t_cutin = TableCutIn\.new\(true\)/.test(ctT),
              'behind the cabinet': vwNote.indexOf('add_child(_cutin)') > 0 && vwNote.indexOf('add_child(_cutin)') < vwNote.indexOf('add_child(_art)')
                && vwMine.indexOf('add_child(_cutin)') > 0 && vwMine.indexOf('add_child(_cutin)') < vwMine.indexOf('add_child(_art)'),
              'Milo\'s margin left be': /_cutin = TableCutIn\.new\(true\)/.test(vwNote),
              'case': /nrplay:perfect:9;cutinis:NotationTable:0;nrhit:perfect;nris:fever_on:true;cutinis:NotationTable:1;/.test(bcCase('cutins'))
                && /gs:motion_on=false;cutinplay:NotationTable;cutinis:NotationTable:0;/.test(bcCase('cutins'))
                && /puzzlesolve;cutinis:ChessTable:0;tablebtn:next;wait:10;puzzlesolve;cutinis:ChessTable:1;/.test(bcCase('cutins')),
              'suite': new RegExp('^[^#\\n]*\\bcutins\\b', 'm').test(suiteT),
            });
            ok(cutOff.length === 0,
              '⭐⭐ CHARACTER CUT-INS  (his view idea #12: "on Fever or a big streak, the character\'s portrait slashes across the screen, like the versus screens on the site"): whoever you play cuts across on a band of your color, throwing their own celebration, on Notation Blitz\'s Fever, a Sand Mine capture streak of four and two clean in the Puzzle Champ\'s run; behind the cabinet so the board is never covered, its rig rendering only while it plays, none with Motion: Reduced (probed: Fever reached with real hits, the mine\'s, the Champ\'s on the second solve and not the first)',
              cutOff.length ? 'off: ' + cutOff.join(' · ') : 'Fever, the mine, the Champ');
            const slowOff = offOf({
              'the kit': /const SLOW := 0\.3/.test(vwKit) && /const SLOW_SECS := 0\.45/.test(vwKit) && /const SLOW_EVERY := 3\.0/.test(vwKit)
                && /if calm\(\) or _since_slow < SLOW_EVERY:\s*\n\t\treturn/.test(fnGd(vwKit, 'slow')),
              'the mine\'s clock slows with it': /var pace := _fx\.pace\(delta\)\s*\n\t_now \+= delta \* pace\s*\n\tvar dt := minf\(0\.05, delta\) \* pace/.test(fnGd(vwMine, '_process')),
              'the mine\'s near miss': /if foe\.is_empty\(\) and not threats\.has\(cell\) and _beside_foe\(cell\):\s*\n\t\t_fx\.slow\(\)/.test(fnGd(vwMine, '_resolve_hop')),
              'a press ends it there': /_fx\.unslow\(\)/.test(fnGd(vwMine, 'press')) && /_fx\.unslow\(\)/.test(fnGd(vwMine, '_take')),
              'the crossing\'s, the flag with it': /var _fx := TableFX\.new\(\)/.test(vwCross) && /delta \*= _fx\.pace\(delta\)\s*\n\t_hop_step\(delta\)/.test(fnGd(vwCross, '_process'))
                && /if _prey == null and _beside_foe\(_at\):\s*\n\t\t_fx\.slow\(\)/.test(fnGd(vwCross, '_hop_step')),
              'a press ends it there too': /if event\.is_pressed\(\) and not event\.is_echo\(\):\s*\n\t\t_fx\.unslow\(\)/.test(fnGd(vwCross, '_input')),
              'case': /mineput:p=3,2\|s=7,7\|e=P@0,7;minehop:5,3;slowed:0;mineput:p=3,2\|s=7,7\|e=P@6,4;minehop:5,3;slowed:1;/.test(bcCase('nearmiss'))
                && /crosshop:far;slowed:1;crosshop:near;slowed:2;/.test(bcCase('nearmiss')) && /gs:motion_on=false;knight;crosshop:near;slowed:2;/.test(bcCase('nearmiss')),
              'suite': new RegExp('^[^#\\n]*\\bnearmiss\\b', 'm').test(suiteT),
            });
            ok(slowOff.length === 0,
              '⭐⭐ SLOW MOTION ON A NEAR MISS  (his view idea #11: "a hop that lands next to a threat slows time for a moment"): Princess landing beside a piece that cannot take her in the Sand Mine, the knight landing beside one in Pawn Crossing; a moment at a third of the pace, the floor\'s and the flag\'s clocks slowed with it so it costs nobody time, any press ends it, no oftener than every three seconds, none with Motion: Reduced (probed: a far hop and a near one in each, the calm one)',
              slowOff.length ? 'off: ' + slowOff.join(' · ') : 'the mine and the crossing');
            const photoOff = offOf({
              'class': /^class_name TownPhoto\nextends CanvasLayer/.test(vwPhoto) && /process_mode = Node\.PROCESS_MODE_ALWAYS/.test(fnGd(vwPhoto, '_ready')),
              'pauses anything': /get_tree\(\)\.paused = true/.test(fnGd(vwPhoto, 'open')) && /get_tree\(\)\.paused = false/.test(fnGd(vwPhoto, 'close')),
              'its own camera': /_cam\.process_mode = Node\.PROCESS_MODE_ALWAYS/.test(fnGd(vwPhoto, 'open')) && /if _was != null and not _covered\(\):/.test(fnGd(vwPhoto, 'open')),
              'only the chrome': /n is TownUI or n is TownJournal or n is Speech or n is TownNotice or n is NpcCard or n is DevReferee/.test(fnGd(vwPhoto, '_hide_chrome')),
              'not over another': /PhotoMode\.at\(get_tree\(\)\)/.test(fnGd(vwPhoto, '_free')) && /FrontDoor\.at\(get_tree\(\)\)/.test(fnGd(vwPhoto, '_free'))
                && /TownFade\.busy\(\)/.test(fnGd(vwPhoto, '_free')),
              'P, never the stick': /kv\.keycode == KEY_P/.test(fnGd(vwPhoto, '_input')) && !/JOY_BUTTON_RIGHT_STICK/.test(vwPhoto),
              'the shot without the bar': /_bar\.visible = false\s*\n\tawait RenderingServer\.frame_post_draw\s*\n\tawait RenderingServer\.frame_post_draw/.test(fnGd(vwPhoto, 'take'))
                && /JavaScriptBridge\.download_buffer\(img\.save_png_to_buffer\(\), name, "image\/png"\)/.test(fnGd(vwPhoto, 'take'))
                && /img\.save_png\("user:\/\/photos\/" \+ name\)/.test(fnGd(vwPhoto, 'take')),
              'in every room': /add_child\(TownPhoto\.new\(\)\)/.test(fnGd(rd('zone.gd'), '_build_hud')),
              'the menus left as they are': !/Photo Mode/.test(rd('front_door.gd')),
              'case': /key:p:4;photois:1;paused:1;photochrome:0;/.test(bcCase('photoany')) && /phototake:1;key:p:4;photois:0;paused:0;photochrome:1;/.test(bcCase('photoany'))
                && /layer:ChessTable:1;key:p:4;photois:1;paused:1;[^"]*key:escape:4;photois:0;paused:0;layer:ChessTable:1/.test(bcCase('photoany')),
              'suite': new RegExp('^[^#\\n]*\\bphotoany\\b', 'm').test(suiteT),
            });
            ok(photoOff.length === 0,
              '⭐⭐ PHOTO MODE, ANYWHERE  (his view idea #14: "pause anything, frame a shot and save it for your stream and socials"): P in any room or at any table: the game pauses, the HUD, the box, the Journal, speech, notices and the pad leave the picture (the sky\'s light and any table stay), in the town the camera is yours to move and zoom, and the shot is saved without the bar (photos/, or your downloads on the web) (probed: the town framed and taken, at a table taken, Esc closing it there without standing you up)',
              photoOff.length ? 'off: ' + photoOff.join(' · ') : 'the town and a table');
            /* ⭐ THE DOGS (his 11-05: "let's do number 1: the kennel. Then do number 2 … So, basically do all of them.") */
            const dbT = rd('dog_book.gd'), dpT = rd('state_dogs.gd'), tbT = rd('table_brain.gd');
            const ttJ = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-towntable.js'), 'utf8');
            const pfJ = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-profile.js'), 'utf8');
            const gsD = rd('game_state.gd');
            const dogOff = offOf({
              'the book': /^class_name DogBook\nextends RefCounted/.test(dbT) && /const NAMED := \["princess", "milo", "argus"\]/.test(dbT)
                && /"milo": \{ "name": "Milo", "seat": "crockett"/.test(dbT) && /const STRAYS := \[("stray_[a-z]+"(, )?){6}\]/.test(dbT),
              'their own words': /"traits": "Can learn anything"/.test(dbT) && /"traits": "Always acting before thinking first"/.test(dbT)
                && /"traits": "Responsible and reliable"/.test(dbT),
              'the opening is the bench system': /return TableSystems\.of\(seat_of\(id\), side\)/.test(fnGd(dbT, 'opening')),
              'the bond': /const BOND_AT := \[0, 3, 8, 15, 25, 40\]/.test(dbT) && /const BOND_MOVES := \[2, 3, 4, 5, 6, 7\]/.test(dbT),
              'the matchups, his': /const KNOW_ANY := 1/.test(dbT) && /const KNOW := \{/.test(dbT) && /const SEAT_DOG := \{\}/.test(dbT)
                && /const OFF_ELO := 250/.test(dbT) && /const OFF_MOVES := 8/.test(dbT),
              'love, not training': /r\["points"\] = int\(r\["points"\]\) \+ \(2 if score >= 1\.0 else 1\)/.test(fnGd(dpT, 'game_over')),
              'Elo per opening': /var expect := 1\.0 \/ \(1\.0 \+ pow\(10\.0, \(float\(opp_elo\) - mine\) \/ 400\.0\)\)/.test(fnGd(dpT, 'game_over')),
              'saved, pushed, merged, reset': /"dogs": dogs\.to_save\(\), (?:"campaign": campaign\.to_save\(\), )?"run": run_began, "v": SAVE_VERSION/.test(gsD)
                && /"dogs": dogs\.to_save\(\),\s*\n\t\t"board": board\.banner\(\)/.test(gsD) && /dogs\.merge\(d\["dogs"\]\)/.test(gsD)
                && /for part in \[board, people, story, town, money, ladder, challenge, body, worlds, dogs(?:, campaign)?\]:/.test(gsD),
              'the site merges them': /local\.dogs = \{ bring: /.test(pfJ) && /\(\+dt\.points \|\| 0\) > \(\+dm\.points \|\| 0\) \? dt : dm/.test(pfJ),
              'only once you know': /return GameState\.story\.dogs_play and lesson == "" and puzzle\.is_empty\(\) and study\.is_empty\(\) and \(key != "" or tower >= 0\)/.test(ctF('_dog_table')),
              'never the one you face': /DogBook\.seat_of\(id\) != key/.test(ctF('_dogs_here')),
              'played in': /left_mine := DogBook\.moves_at\(GameState\.dogs\.level\(dog\)\)/.test(ctF('_walk_in'))
                && /if kept >= know:\s*\n\t\t\t\t_off_left = DogBook\.OFF_MOVES/.test(ctF('_walk_in')),
              'off-script, under themselves': /elo = maxi\(int\(ChessAI\.LADDER_1400\[0\]\[0\]\), elo - DogBook\.OFF_ELO\)/.test(ctF('_their_turn'))
                && /_ask_args = \{ "elo": elo, "off": off \}/.test(ctF('_their_turn'))
                && /_brain\.think\(key, fen0, moves, int\(_ask_args\.elo\), c, not study\.is_empty\(\), false, bool\(_ask_args\.off\), _their_sys\(str\(S\.turn\)\)\)/.test(ctF('_ask')),
              'the brain drops its system': /if not _web and not stand_in and not study and not off:/.test(tbT)
                && /"off": off, "elo": elo if off or key == "" else null, "sys": sys if sys != "" else null/.test(tbT),
              'and so does the site\'s': /if \(!q\.study && !q\.off && SYS\(\)\)/.test(ttJ) && /var id = q\.sys \|\| /.test(ttJ)
                && /dialFor\(s, S, q\.clock \|\| null, q\.off \? \(\+q\.elo \|\| 0\) : 0, q\.seed, g\.list\)/.test(ttJ),
              'nobody\'s time, never a wait': /and _cut\.is_empty\(\) and _walk\.is_empty\(\):/.test(ctT)
                && /if not _walk\.is_empty\(\):\s*\n\t\t_finish_walk\(\)\s*\n\t\treturn/.test(ctF('_take'))
                && /if TableFX\.calm\(\):\s*\n\t\t_finish_walk\(\)/.test(ctF('_start')),
              'a game counts once it walked': /if dog != "" and walked > 0:\s*\n\t\tGameState\.dogs\.game_over\(/.test(ctF('_end')),
              'the Kennel': /const TABS := \["Story", "Board", "People", "Town", "Map", "Kennel"\]/.test(jnT) && /KENNEL_TAB: return _kennel_rows\(\)/.test(jnT),
              'the secret stays one': /if not chess:\s*\n\t\t\tout\.append\(\{ "a": DogBook\.name_of\(id\), "b": DogBook\.traits\(id\)[^}]*\}\)\s*\n\t\t\tcontinue/.test(fnGd(jnT, '_kennel_rows')),
              'six tabs on a phone': /var tgap: float = \(4\.0 if narrow else 6\.0\) \* k/.test(jnT),
              'case': /dogpoints:milo:8;[^"]*dogline:Maxwell knows 1, then goes off-script\.;/.test(bcCase('dogwalk'))
                && /tableuntil:moves:4:900;dogis:walked:3;brainasked:off:true;brainasked:elo:350;dogis:off:7;/.test(bcCase('dogwalk'))
                && /dogrec:milo:l:1;dogrec:milo:points:9;dogrec:milo:rating:<400;/.test(bcCase('dogwalk'))
                && /key:6;jrn:5;[^"]*jfits;jcut:0;/.test(bcCase('kennelphone')) && ['jrnphone', 'jrndesk', 'jrnhis'].every((c) => /key:6;jrn:5;jfits/.test(bcCase(c))),
              'suite': ['dogwalk', 'kennelphone'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT)),
            });
            ok(dogOff.length === 0,
              '⭐⭐ THE KENNEL, AND A DOG\'S OPENING  (his 11-05, dog ideas #1, #2, #3, #4, #8, #10): a Journal tab with every dog (a stray only a name until it comes home; until you know the dogs play, a dog is its traits); sit down with a dog and the table plays its bench system in for as many of your moves as your bond gives (a game together is a point, a win two), theirs for as many as they know it, and where they run out they are off-script: their system dropped and 250 under themselves for eight moves, on the web through the site\'s own brain; the walk-in is nobody\'s time and any press finishes it; a game it played in counts for the dog: its record, your Elo in its opening, its best win; the strays\' names, breeds and openings, the matchups and the regulars\' dogs are his (probed: Milo at bond 2 against Maxwell, off-script at 350, a loss on his record, the Kennel on every screen)',
              dogOff.length ? 'off: ' + dogOff.join(' · ') : 'the book, the table, the Kennel');
            const sdT = rd('stray_dog.gd'), tmT2 = rd('table_mine.gd'), mtT2 = rd('mine_table.gd');
            const strayOff = offOf({
              'six deeds, his': ['stray_square', 'stray_west', 'stray_east', 'stray_south', 'stray_woods', 'stray_north']
                .every((id) => new RegExp('"' + id + '": \\{ "kind": "[a-z]+", "n": \\d+, "say": "[^"]+" \\}').test(dbT)),
              'the deeds are the game\'s own': /return GameState\.challenge\.beaten\.size\(\) >= n/.test(fnGd(dbT, 'ready'))
                && /return TableMine\.deepest\(\) >= n/.test(fnGd(dbT, 'ready')) && /d = maxi\(d, best_depth\(str\(k\)\)\)/.test(fnGd(tmT2, 'deepest')) && /return GameState\.challenge\.island_open/.test(fnGd(dbT, 'ready')),
              'walk up and it says': /^# ══ A STRAY ══/.test(sdT) && /\nextends Interactable\n/.test(sdT)
                && /prompt_text = _prompt\(\)/.test(fnGd(sdT, 'set_highlight')),
              'it comes home': /if not DogBook\.ready\(id\) or not GameState\.dogs\.come_home\(id\):\s*\n\t\treturn/.test(fnGd(sdT, 'interact'))
                && /u\.say\("The stray comes home with you\.", 3\.4\)/.test(fnGd(sdT, 'interact')),
              'and is not still out there': /if GameState\.dogs\.found\.has\(DogBook\.STRAYS\[i\]\):\s*\n\t\t\tcontinue/.test(fnGd(rd('town.gd'), '_furnish_strays')),
              'the perks, his': /const PERKS := \{ "terrier": "shovel", "bloodhound": "sniff", "retriever": "fetch", "dachshund": "shovel" \}/.test(dbT)
                && /const PERK_OF := \{ "milo": "fetch", "argus": "sniff" \}/.test(dbT)
                && /if id == "" or id == "princess":\s*\n\t\treturn ""/.test(fnGd(dbT, 'perk')),
              'a shovel a floor': /if perk == "shovel" and floor_n > 0:\s*\n\t\tshovels \+= 1/.test(fnGd(mtT2, 'new_floor')),
              'the gold beside her': /if perk == "fetch":/.test(fnGd(mtT2, '_resolve_hop')),
              'the way down in the dark': /if perk == "sniff":/.test(fnGd(mtT2, '_paint_light')),
              'its own best': /new_best = TableMine\.bank\(depth, score, gold_run, perk\)/.test(fnGd(mtT2, '_game_over'))
                && /st\["perk_bests"\]\[perk\] = /.test(fnGd(tmT2, 'bank')),
              'the Martyr\'s square stays clean': /"sand-mine-depths": TableMine\.best_score\(\)/.test(fnGd(rd('state_board.gd'), 'town_scores')),
              'case': /strayready:stray_north:0;[^"]*gs:challenge\.island_open=true;strayready:stray_north:1;strayhome:stray_north;dogfound:stray_north:1;straygone:stray_north;/.test(bcCase('strayscome'))
                && /town:north;wait:40;straygone:stray_north/.test(bcCase('strayscome'))
                && /strayready:stray_west:0;gs:worlds\.crossing_best=5;strayready:stray_west:1;strayready:stray_east:0;minebank:fetch:50:100;strayready:stray_east:1;/.test(bcCase('strayscome'))
                && /minepartner:milo;[^"]*mineperk:fetch;[^"]*minehop:4,2;mineis:gold_run:6;/.test(bcCase('mineperks'))
                && /mineperk:sniff;[^"]*minebank:fetch:30:100;minebest:fetch:30:100;minebest::0:0;/.test(bcCase('mineperks')),
              'suite': ['strayscome', 'mineperks'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT)),
            });
            ok(strayOff.length === 0,
              '⭐⭐ EACH STRAY COMES HOME ITS OWN WAY, AND A DOG AT YOUR SIDE IN THE SAND MINE  (his 11-05, dog ideas #5 and #6): walk up to a stray and the box says what it waits for (three regulars beaten, a score of 5 at Pawn Crossing, 50 m down with a dog or without, an S in Notation Blitz at Medium or Fast, five of Matsu\'s mates, the Champ\'s run: his to change; each reads what its words say); once that is done it comes home with you and is not out there again; in the Sand Mine the dog beside you brings a perk (a terrier a shovel a floor, a bloodhound the way down in the dark, a retriever the gold beside her; Milo fetches and Argus finds the way, his to change; Princess is the knight), and a run with a perk keeps its own best (probed: the north\'s stray home after the Champ\'s run, the west\'s at a score of 5, the east\'s at 50 m with Milo, Milo\'s fetched gold, Argus\'s ring in the dark, the bests apart)',
              strayOff.length ? 'off: ' + strayOff.join(' · ') : 'the strays and the mine');
            /* ⭐ EVERY DOG'S OPENING, A CHART AND A SET (his 11-05, dog idea #7: "Number seven is good too") */
            const C7 = require('../assets/js/pjcc-chess.js'), SY7 = require('../assets/js/pjcc-systems.js');
            const nrP7 = fs.readFileSync(path.join(ROOT, 'assets/games/notation_run.html'), 'utf8').replace(/\r\n/g, '\n');
            const nrT7 = rd('notation_table.gd'), stT7 = rd('table_systems.gd');
            const OP7 = require('vm').runInNewContext('(' + ((/\nconst OPENINGS = (\{[\s\S]*?\n\});/.exec(nrP7) || [])[1] || '{}') + ')');
            const sys7 = (k) => (k === 'pirc' ? 'pircb' : k);
            const dogs7 = [...dbT.matchAll(/^\t"(\w+)": \{ "name": "(\w+)", "seat": "(\w+)"/gm)].map((m) => ({ id: m[1], name: m[2], seat: m[3] }));
            const seat7 = Object.fromEntries([...stT7.matchAll(/"(\w+)": \["(\w+)", "(\w+)"\]/g)].map((m) => [m[1], [m[2], m[3]]]));
            const wantCharts = dogs7.flatMap((d) => (seat7[d.seat] || []).map((x) => d.name + '|' + x)).sort().join(' ');
            const haveCharts = Object.keys(OP7).filter((k) => OP7[k].dog).map((k) => OP7[k].dog + '|' + sys7(k)).sort().join(' ');
            /* every call is the referee's own SAN for the move, and lands where the chart says (a castle: the king) */
            const badCall = [];
            const sysOff = [];
            for (const k of Object.keys(OP7)) {
              let S = C7.parseFEN(C7.START_FEN); const mv = []; let sysOn = OP7[k].dog && SY7.SYS[sys7(k)] && SY7.SYS[sys7(k)].side === 'w';
              for (const [san, sq] of OP7[k].line) {
                const m = C7.legalMoves(S).find((x) => C7.toSAN(S, x).replace(/[+#]$/, '') === san);
                if (!m || C7.nameFromSq(m.to) !== sq) { badCall.push(k + ' ' + san); break; }
                /* ⭐ A WHITE DOG'S MOVES ARE ITS BENCH SYSTEM'S, in the order the table plays them, while it has any */
                if (sysOn && S.turn === 'w') {
                  const n = SY7.next(sys7(k), S, mv);
                  if (!n) sysOn = false;
                  else if (n.from !== m.from || n.to !== m.to) { sysOff.push(k + ' ' + san); sysOn = false; }
                }
                mv.push(C7.nameFromSq(m.from) + C7.nameFromSq(m.to)); S = C7.makeMove(S, m);
              }
            }
            const chartOff = offOf({
              'each dog\'s two openings, no more': wantCharts !== '' && wantCharts === haveCharts,
              'every call the referee\'s': badCall.length === 0,
              'a White dog plays its system': sysOff.length === 0 && Object.keys(OP7).filter((k) => OP7[k].dog && SY7.SYS[sys7(k)].side === 'w').length === 3,
              'the page turns them': nrP7.includes('<button class="pick" data-mode="pirc" data-charts>Pirc<small>Princess\'s opening</small></button>')
                && nrP7.includes('const CHARTS = Object.keys(OPENINGS).filter(k => OPENINGS[k].dog);')
                && /if \(b\.hasAttribute\('data-charts'\) && b\.classList\.contains\('sel'\)\) chartTo\(b, CHARTS\[\(CHARTS\.indexOf\(b\.dataset\.mode\) \+ 1\) % CHARTS\.length\]\);/.test(nrP7),
              'and so does the game': nrT7.includes('_modes.append(_button("", _press_chart))')
                && /if dog != "" and DogBook\.name_of\(id\) == dog and GameState\.dogs\.have\(id\):/.test(fnGd(nrT7, '_charts'))
                && /if sel_mode == k:\s*\n\t\tvar cs := _charts\(\)\s*\n\t\tk = str\(cs\[\(cs\.find\(k\) \+ 1\) % cs\.size\(\)\]\)/.test(fnGd(nrT7, '_press_chart'))
                && /var modes: Array = \["coords", "endless"\] \+ _charts\(\)/.test(nrT7),
              'the book carries whose': /\(OPENINGS\[k\]\.dog \? ', "short": ' \+ q\(OPENINGS\[k\]\.short\) \+ ', "dog": ' \+ q\(OPENINGS\[k\]\.dog\) : ''\)/.test(fs.readFileSync(path.join(GD, 'tests/gen_notation.js'), 'utf8'))
                && (rd('notation_book.gd').match(/"dog": "/g) || []).length === 6,
              'case': /nrpick:pirc:medium;nris:sel_mode:pirc;nrpick:pirc:medium;nris:sel_mode:catalan;nris:total:16;strayready:stray_south:0;/.test(bcCase('nrcharts'))
                && /nris:next:d4;nrplay:perfect:all;nris:rank:S;nris:best:catalan_medium:3435;nris:mark:clean:true;strayready:stray_south:1;/.test(bcCase('nrcharts'))
                && /nrpick:caro:medium;nris:sel_mode:pirc;key:up;nris:sel_mode:endless;key:down;nris:sel_mode:pirc;key:down;nris:sel_mode:catalan;/.test(bcCase('nrcharts')),
              'suite': /^[^#\n]*\bnrcharts\b/m.test(suiteT),
            });
            ok(chartOff.length === 0,
              '⭐⭐ EVERY DOG\'S OPENING IS A NOTATION BLITZ CHART, ON THE SITE AND IN THE GAME  (his 11-05, dog idea #7): Princess\'s Pirc and Catalan, Milo\'s Nimzo-Larsen and Slav, Argus\'s King\'s Indian Attack and Caro-Kann, and no other; the chart button pressed again turns to the next, a pad steps down through them; every call is the referee\'s own SAN landing where it says (the Pirc\'s Nfd7, not Nd7), and where the dog is White its moves are its bench system\'s in the order the table plays them (probed: every chart turned through by tap and by pad, the Catalan to an S, the south\'s stray then ready)',
              chartOff.length ? 'off: ' + chartOff.join(' · ') + (badCall.length ? ' [' + badCall.join(', ') + ']' : '') + (sysOff.length ? ' [' + sysOff.join(', ') + ']' : '') : Object.keys(OP7).length + ' charts, ' + haveCharts.split(' ').length + ' of them dogs\'');

            const dpzT = rd('dog_puzzles.gd'), tpzT = rd('table_puzzle.gd'), pchT = rd('puzzle_champ.gd'), chlT = rd('state_challenge.gd');
            const genDP = fs.readFileSync(path.join(GD, 'tests/gen_dog_puzzles.js'), 'utf8');
            const forkPage = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_fork.html'), 'utf8');
            const SETS7 = {};
            for (const m of dpzT.matchAll(/\n\t"(\w+)": \[\n([\s\S]*?)\n\t\],/g))
              SETS7[m[1]] = [...m[2].matchAll(/^\t\t\[("[^"]*"), ("[^"]*"), (\d+), ("[^"]*"), ("[^"]*"), ("(?:[^"\\]|\\.)*")\],$/gm)]
                .map((r) => [JSON.parse(r[1]), JSON.parse(r[2]), +r[3], JSON.parse(r[4]), JSON.parse(r[5]), JSON.parse(r[6])]);
            const wantSets = dogs7.flatMap((d) => seat7[d.seat] || []).sort().join(' ');
            /* the gate's own look at every puzzle that ships: a real position, a legal line, a mate that mates, the room's rating */
            const BASE7 = Object.fromEntries([...(/const base = \{([^}]*)\}/.exec(forkPage) || [, ''])[1].matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], +m[2]]));
            const VAL7 = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
            const mat7 = (b, side) => b.reduce((t, q) => !q ? t : t + (q === q.toUpperCase() ? 1 : -1) * VAL7[q.toLowerCase()], 0) * (side === 'w' ? 1 : -1);
            const badPz = [];
            let nPz = 0;
            for (const [k, rows] of Object.entries(SETS7)) for (const [fen, line, rating, cat] of rows) {
              nPz++;
              const S = C7.parseFEN(fen), me = S.turn, uci = line.split(' ');
              let T = S, ok7 = C7.kingSq(S.b, 'w') >= 0 && C7.kingSq(S.b, 'b') >= 0 && !C7.inCheck(S, S.turn);
              for (const u of uci) {
                const m = ok7 ? C7.legalMoves(T).find((x) => C7.nameFromSq(x.from) + C7.nameFromSq(x.to) + (x.promo ? x.promo.toLowerCase() : '') === u) : null;
                if (!m) { ok7 = false; break; }
                T = C7.makeMove(T, m);
              }
              const step = cat === 'mate' ? 0 : cat === 'mate2' || cat === 'fork' ? 2 : uci.length - 1;
              const base = BASE7[cat === 'mate2' ? 'mate' : cat];
              if (ok7 && (cat === 'mate' || cat === 'mate2')) ok7 = C7.isCheckmate(T) && uci.length === (cat === 'mate' ? 1 : 3);
              /* a win of material ends 2 points up whatever they answer, by the gate's own count */
              if (ok7 && (cat === 'material' || cat === 'fork')) ok7 = uci.length % 2 === 1 && !C7.isCheckmate(T)
                && C7.legalMoves(T).every((r) => mat7(C7.makeMove(T, r).b, me) - mat7(S.b, me) >= 200);
              if (ok7) ok7 = base > 0 && rating === Math.round((base + step * 72 + Math.max(0, S.b.filter(Boolean).length - 10) * 35) / 10) * 10;
              if (!ok7) badPz.push(k + ': ' + fen.split(' ')[0]);
            }
            const pzOff = offOf({
              'generated, never by hand': /^class_name DogPuzzles\nextends RefCounted\n\n# ══ THE PUZZLE CHAMP'S SETS, ONE FOR EACH DOG'S OPENING ══ GENERATED, DO NOT EDIT BY HAND: node tests\/gen_dog_puzzles\.js\n/.test(dpzT),
              'a set for each dog\'s opening, none thin': Object.keys(SETS7).sort().join(' ') === wantSets && Object.values(SETS7).every((r) => r.length >= 8),
              'each one stands up': nPz > 0 && badPz.length === 0,
              'proved twice at build time': /require\(path\.join\(SITE, 'assets\/js\/pjcc-chess\.js'\)\)/.test(genDP) && /stockfish/i.test(genDP)
                && /if \(!certify\(fen, line, cat\)\)/.test(genDP) && /const BASE = \{ mate: 340, mate2: 340, material: 480, fork: 640 \};/.test(genDP)
                && /\bAHEAD = 200\b/.test(genDP) && /return rs\.every\(\(r\) => mat\(C\.makeMove\(T, r\)\.b, me\) - start >= AHEAD\);/.test(genDP)
                && BASE7.mate === 340 && BASE7.material === 480 && BASE7.fork === 640,
              'a dog\'s set is both its openings': /for side in \["w", "b"\]:\s*\n\t\tout \+= DogPuzzles\.SETS\.get\(DogBook\.opening\(dog, side\), \[\]\)/.test(fnGd(tpzT, 'rows'))
                && /lo = mini\(lo, int\(r\[2\]\)\)/.test(fnGd(tpzT, 'pick')) && /"set": dog/.test(fnGd(tpzT, 'row')),
              'the Champ sets one, never in his run': /if dog != "" and not GameState\.challenge\.puzzle_running\(\):\s*\n\t\trows\.append\(\{ "id": "dog", "text": "Set me one from %s's openings\." % DogBook\.name_of\(dog\) \}\)/.test(fnGd(pchT, 'menu'))
                && /if not GameState\.story\.dogs_play or d == "" or not GameState\.dogs\.have\(d\) or TablePuzzle\.size\(d\) == 0:/.test(fnGd(pchT, '_dog'))
                && /puzzle_wanted\.emit\(\{ "who": PUZZLE_WHO, "puzzle": i, "set": dog \}\)/.test(fnGd(chlT, 'sit_dog_puzzle'))
                && /_set_puzzle\(TablePuzzle\.row\(GameState\.challenge\.next_puzzle\(\)\)\)/.test(ctF('_next_puzzle'))
                && /var pset := str\(errand\.get\("set", ""\)\)\s*\n\tif pz >= 0 and pz < TablePuzzle\.size\(pset\):\s*\n\t\tpuzzle = TablePuzzle\.row\(pz, pset\)/.test(ctT),
              'case': /use:Puzzle Champ;talking:1;hasnt:openings\.;joy:b;talking:0;gs:story\.dogs_play=true;dogbring:milo;use:Puzzle Champ;has:Set me one from Milo's openings\.;/.test(bcCase('champdog'))
                && /pzset:milo;[^"]*puzzlesolve;tableis:clean:true;deeds:puzzles:1;/.test(bcCase('champdog')) && /pick:Set me three;[^"]*pzset:;tableis:_run:true/.test(bcCase('champdog')),
              'suite': /^[^#\n]*\bchampdog\b/m.test(suiteT),
            });
            ok(pzOff.length === 0,
              '⭐⭐ THE PUZZLE CHAMP SETS ONE FROM YOUR DOG\'S OPENINGS  (his 11-05, dog idea #7): a set for each of the dogs\' six openings, from games that opened with the dog\'s system against each regular\'s and went on until somebody slipped; Stockfish found one winning move at every step of yours and the site\'s referee proved the line (every move legal, a mate a mate, and 2 points up at its end whatever they answer), rated by the room\'s own formula; he offers one from the dog you last sat down with once you know the dogs play, never inside his run (probed: Milo\'s set solved and counted, his run still his own pool)',
              pzOff.length ? 'off: ' + pzOff.join(' · ') + (badPz.length ? ' [' + badPz.slice(0, 3).join(', ') + ']' : '') : nPz + ' puzzles in ' + Object.keys(SETS7).length + ' sets');
            /* ⭐ THE DOG SHOW (his 11-05, dog idea #9) */
            const dsT = rd('dog_show.gd'), sdpT = rd('state_dogs.gd'), twT9 = rd('town.gd'), znT9 = rd('zone.gd'), chT9 = rd('state_challenge.gd');
            const showOff = offOf({
              'a board, once the dogs play': /^# ══ THE DOG SHOW ══/.test(dsT) && /\nclass_name DogShow\nextends Interactable\n/.test(dsT)
                && /if not GameState\.story\.dogs_play:\s*\n\t\treturn\n\tvar b := DogShow\.new\(\)/.test(fnGd(twT9, '_furnish_show')) && /\t_furnish_strays\(\)\n\t_furnish_show\(\)\n/.test(twT9),
              'his to name and size': /const SHOW_RIBBON := "[^"]+"/.test(dbT) && /const SHOW_ROUNDS := 3\b/.test(dbT) && /const SHOW_COST := 10\b/.test(dbT),
              'the draw: the seats nearest you, never the dog\'s own': /if str\(row\["key"\]\) != seat_of\(dog\):/.test(fnGd(dbT, 'show_bracket'))
                && /var di := absi\(int\(seats\[i\]\["elo"\]\) - rating\)/.test(fnGd(dbT, 'show_bracket')),
              'the dog you sat down with enters': /GameState\.dogs\.show_enter\(d, DogBook\.show_bracket\(d, GameState\.ladder\.rating\)\)/.test(fnGd(dsT, '_on_chose')),
              'a show game is the show\'s, never a square': /if bool\(pending\.get\("show", false\)\):\s*\n\t\tpending = \{\}\s*\n\t\tchallenge_changed\.emit\(\)\s*\n\t\tGameState\.dogs\.show_result\(won\)\s*\n\t\treturn -1/.test(fnGd(chT9, 'table_done'))
                && /"table": true, "show": true \}/.test(fnGd(chT9, 'sit_show')) && /if challenge_open\(\):\s*\n\t\ttable_wanted\.emit\(\)/.test(fnGd(chT9, 'sit_show'))
                && /if not GameState\.body\.spend\(cost\):/.test(fnGd(chT9, 'sit_show')),
              'its dog cannot change': /if in_show:\s*\n\t\tdog = str\(GameState\.dogs\.show\.get\("dog", dog\)\)/.test(ctT) && /if phase != SETUP or not _dog_table\(\) or in_show:/.test(ctF('_step_dog')),
              'three wins, the ribbon; a loss or a draw, out': /if not won:\s*\n\t\tshow = \{\}/.test(fnGd(sdpT, 'show_result')) && /ribbon\(id, DogBook\.SHOW_RIBBON\)/.test(fnGd(sdpT, 'show_result')),
              'said as a challenge is': /GameState\.dogs\.show_done\.connect\(_report_show\)/.test(znT9) && /"ribbon":/.test(fnGd(znT9, '_report_show')),
              'kept, never merged': /"dogs": dogs, "show": show[,}]/.test(fnGd(sdpT, 'to_save')) && !/show/.test(fnGd(sdpT, 'merge')),
              'case': /showboard:0;gs:story\.dogs_play=true;[^"]*showboard:1;/.test(bcCase('dogshow')) && /showis:opps:maxwell,argus,nate;/.test(bcCase('dogshow'))
                && /line:Milo wins the Dog Show;showis:none;dogribbon:milo:Best in Show:1;deeds:wins:0;/.test(bcCase('dogshow'))
                && /tableend:lost;[^"]*line:Milo is out of the show;showis:none;/.test(bcCase('dogshow')),
              'suite': /^[^#\n]*\bdogshow\b/m.test(suiteT),
            });
            ok(showOff.length === 0,
              '⭐⭐ THE DOG SHOW  (his 11-05, dog idea #9: "a bracket where every game starts in your dog\'s opening; a ribbon on its Kennel card"): a board beside the Park Tables once you know the dogs play; the dog you last sat down with enters against the three seats nearest your rating (never its own), weakest first; each round is a game at the table in its opening, a challenge\'s energy but never a square; three wins and the ribbon (his to name) is on its Kennel card, a loss or a draw ends it and it can be entered again at once (probed: no board before the dogs play, Milo through three rounds to the ribbon, out on a loss, the Kennel wearing it)',
              showOff.length ? 'off: ' + showOff.join(' · ') : 'the board, the draw, the ribbon');
            /* ⭐ THE SITE'S SAND MINE HAS THE DOG AT HER SIDE TOO (his 11-03: "the website version should always match our game") */
            const smP6 = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_sandmine.html'), 'utf8').replace(/\r\n/g, '\n');
            const smT6 = fs.readFileSync(path.join(ROOT, 'tests/sandmine.check.js'), 'utf8');
            const perkOf6 = [...(((/const PERK_OF := \{([^}]*)\}/.exec(dbT) || [])[1]) || '').matchAll(/"(\w+)": "(\w+)"/g)];
            const perkSay6 = [...(((/const PERK_SAY := \{([^}]*)\}/.exec(dbT) || [])[1]) || '').matchAll(/"(\w+)": "([^"]+)"/g)];
            /* ⭐ AND A STRAY HE HAS NAMED WHOSE BREED HAS A PERK (his 12-27: Luft's shovel), off its row in the town */
            const perks6 = Object.fromEntries([...(((/const PERKS := \{([^}]*)\}/.exec(dbT) || [])[1]) || '').matchAll(/"(\w+)": "(\w+)"/g)].map((m) => [m[1], m[2]]));
            const strayIds6 = ((/const STRAYS := \[([^\]]*)\]/.exec(dbT) || [])[1] || '').match(/stray_[a-z]+/g) || [];
            const strayPerk6 = ((((/\nconst STRAYS := \[\n([\s\S]*?)\n\]/.exec(rd('town.gd')) || [])[1]) || '').split(/\n(?=\t\{ "at": )/))
              .map((row, i) => ({ id: strayIds6[i], name: (/"name": "([^"]+)"/.exec(row) || [])[1], perk: perks6[((/"breed": "([^"]*)"/.exec(row) || [])[1] || '').toLowerCase()] }))
              .filter((s) => s.id && s.name && s.perk);
            const partnerOff = offOf({
              'the same dogs, the same perks': perkOf6.length > 0 && perkOf6.every((m) => smP6.includes("{ id: '" + m[1] + "', name: '" + m[1][0].toUpperCase() + m[1].slice(1) + "', perk: '" + m[2] + "' }"))
                && strayPerk6.length >= 1 && strayPerk6.every((s) => smP6.includes("{ id: '" + s.id + "', name: '" + s.name + "', perk: '" + s.perk + "' }"))
                && (smP6.match(/\{ id: '\w+', name: '\w+', perk: '\w+' \}/g) || []).length === perkOf6.length + strayPerk6.length,
              /* ⚠ A STRAY ONLY ONCE THE TOWN'S SAVE HAS IT HOME, as the town's own partner list asks (DogsPart.have) */
              'a stray once the town has it home': /function partners\(\)\{ return PARTNERS\.concat\(STRAY_PARTNERS\.filter\(x => townHome\(x\.id\)\)\); \}/.test(smP6)
                && /t\.dogs\.found\.indexOf\(id\) >= 0/.test(smP6) && /const ids = \[''\]\.concat\(partners\(\)\.map\(x => x\.id\)\);/.test(smP6)
                && /const pd = partner \? partnerOf\(partner\) : null, pk = pd \? pd\.perk : '';/.test(smP6)
                && /if GameState\.dogs\.have\(id\) and DogBook\.perk\(id\) != "":/.test(fnGd(mtT2, '_partners')),
              'the same words': perkSay6.length === 3 && perkSay6.every((m) => smP6.includes(m[1] + ": '" + m[2] + "'"))
                && smP6.includes("' is with you: ' + PERK_SAY[pk] + '. This run keeps its own best.'") && /is with you: %s\. This run keeps its own best\./.test(mtT2),
              'the gold beside her': smP6.includes('Math.max(Math.abs(g.x - cell.x), Math.abs(g.y - cell.y)) === 1') && /maxi\(absi\(g\.x - cell\.x\), absi\(g\.y - cell\.y\)\) == 1/.test(mtT2),
              'the way down in the dark': smP6.includes('ctx.arc(sc.x, sc.y, TILE * 0.55, 0, Math.PI * 2)') && smP6.includes("ctx.strokeStyle = 'rgba(91,224,192,0.9)'; ctx.lineWidth = 2.5;")
                && /float\(B\.TILE\) \* 0\.55 \* _s, 0\.0, TAU, 32, Color\(TEAL, 0\.9\), 2\.5 \* _s/.test(mtT2) && /const TEAL := Color\("5be0c0"\)/.test(mtT2),
              'a shovel every floor': smP6.includes("if (S.partnerPerk === 'shovel') S.shovels++;") && /if perk == "shovel" and floor_n > 0:\s*\n\t\tshovels \+= 1/.test(fnGd(mtT2, 'new_floor')),
              'its own best, never the ranked score': smP6.includes("if (window.PJCC && !pk) PJCC.saveScore('sand-mine-depths'") && smP6.includes('savePerkBests(pb);')
                && smP6.includes("best: pk ? ((loadPerkBests()[pk] || {}).depth || 0) : loadBest()"),
              'played in Chrome': smT6.includes('with Milo at her side, the gold beside where she lands comes too') && smT6.includes('a run with a dog keeps its own best and sends no ranked score')
                && smT6.includes('once the town has brought Luft home, he is a partner and brings a shovel every floor') && smT6.includes('a save without him home runs Alone, never a missing dog')
                && smT6.includes('with Argus at her side, the way down is ringed through the dark'),
            });
            ok(partnerOff.length === 0,
              '⭐ …and THE SITE\'S SAND MINE HAS THE DOG AT HER SIDE TOO  (his 11-03: "the website version should always match our game"): the same dogs and perks as DogBook.PERK_OF, and (his 12-27) a stray he has named whose breed has one, once the town\'s save has it home: Luft\'s shovel; the same words, Milo\'s fetch one step round her landing, Argus\'s ring round the way down at 0.55 of a tile, a shovel every floor, and a run with a dog keeps its own best and never sends the ranked score (played in Chrome: tests/sandmine.check.js)',
              partnerOff.length ? 'off: ' + partnerOff.join(' · ') : (perkOf6.length + strayPerk6.length) + ' dogs, three perks');
            /* ⭐ PHOTO MODE ON A PAD (his 11-10: "add a photo mode for the controller (a lesser button if you can)") */
            const plT = rd('player.gd'), phT = rd('town_photo.gd');
            const padOff = offOf({
              'the left shoulder, in the town': /if Pad\.hit\(event, Pad\.L\) and roams_here\(\) and not _in_talk\(\):\s*\n\t\tvar ph := TownPhoto\.at\(get_tree\(\)\)\s*\n\t\tif ph != null:\s*\n\t\t\tget_viewport\(\)\.set_input_as_handled\(\)\s*\n\t\t\tph\.open\(\)/.test(fnGd(plT, '_unhandled_input')),
              'never the capture button': !/JOY_BUTTON_MISC1|JOY_BUTTON_GUIDE/.test(plT + phT),
              'the hint in the pad\'s words': /Pad\.changed\.connect\(_layout\)/.test(phT) && /_hint\.text = _hint_text\(\)/.test(phT)
                && /if Pad\.using:\s*\n\t\treturn \("Stick to frame  ·  %s %s to zoom  ·  " % \[Pad\.word\(Pad\.L\), Pad\.word\(Pad\.R\)\] if _cam != null else ""\) \+ "A to take  ·  B to close"/.test(fnGd(phT, '_hint_text')),
              'case': /joy:l;wait:4;photois:1;paused:1;photochrome:0;photohint:A to take;photohint:B to close;/.test(bcCase('photopad'))
                && /joy:a;wait:8;photocount:1;joy:b;wait:4;photois:0;/.test(bcCase('photopad')) && /scene:res:\/\/rooms\/home\.tscn;wait:40;joy:l;wait:4;photois:1;/.test(bcCase('photopad')),
              'suite': /^[^#\n]*\bphotopad\b/m.test(suiteT),
            });
            ok(padOff.length === 0,
              '⭐ PHOTO MODE ON A PAD  (his 11-10: "add a photo mode for the controller (a lesser button if you can)"): the left shoulder, the one button the town leaves free (the right takes off gear), opens it in the town and its rooms; A takes the photo, B closes, the stick frames and the shoulders zoom, and its hint says so in the pad\'s own words; never the pad\'s Capture or Share button, which a browser never hands the game (probed: the square and the house)',
              padOff.length ? 'off: ' + padOff.join(' · ') : 'L, A, B');

            /* ⭐ THE KENNEL IN THE SQUARE (his 11-10: "Have come-home dogs stay in or around the kennel") */
            const skT = rd('stray_kennel.gd'), twK = rd('town.gd'), hmK = rd('home.gd');
            const kennelK = hmK.slice(hmK.indexOf('class Kennel extends Node2D:'), hmK.indexOf('class Fridge extends Node2D:'));
            const kAt = (/const KENNEL_AT := Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(twK) || [0, NaN, NaN]).slice(1).map(Number);
            const kPitch = +((/const PITCH := ([\d.]+)/.exec(kennelK) || [0, NaN])[1]);
            const kRects = Object.fromEntries([...fnGd(twK, 'region_rect').matchAll(/"(\w+)":\s*\n\s*return Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/g)]
              .map((m) => [m[1], { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }]));
            const kSq = /\n\treturn Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/.exec(fnGd(twK, 'region_rect'));
            const kIn = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
            const kEnds = [-1, 1].map((d) => [kAt[0] + d * (2.5 * kPitch + 34), kAt[1]]).concat([[kAt[0], kAt[1] - 78], [kAt[0], kAt[1] + 30]]);
            const kennelOff = offOf({
              'a doghouse each': /^# ══ THE KENNEL ══/.test(skT) && /\nclass_name StrayKennel\nextends Interactable\n/.test(skT)
                && /NateHome\.Kennel\.house\(self, x, coat\)/.test(fnGd(skT, '_draw')) && /TownDog\.paint_sitting\(self, "", Vector2\(x, 8\.0\), 1\.0, false, 0\.0, coat\)/.test(fnGd(skT, '_draw'))
                && /static func house\(ci: CanvasItem, x: float, coat: Array\) -> void:/.test(kennelK),
              'each keeps the place it came to': /for id in GameState\.dogs\.found:\s*\n\t\tif DogBook\.STRAYS\.has\(id\):\s*\n\t\t\tout\.append\(str\(id\)\)/.test(fnGd(skT, 'homes')),
              'in at night, its own hours': /return m < TownDog\.OUT_AT \+ TownDog\._slop\(id, "out", doy - 1\)/.test(fnGd(skT, 'asleep'))
                && /return m >= TownDog\.IN_AT \+ TownDog\._slop\(id, "in", doy\)/.test(fnGd(skT, 'asleep')) && !/TownDog\.indoors/.test(fnGd(skT, 'asleep'))
                && /if now != _in or out != _out or n != _n:\s*\n\t\t_in = now\n\t\t_out = out\n\t\t_n = n\n\t\tqueue_redraw\(\)/.test(fnGd(skT, '_look')),
              'it stands once one has come home': /if StrayKennel\.homes\(\)\.is_empty\(\):\s*\n\t\treturn/.test(fnGd(twK, '_furnish_kennel')) && /\t_furnish_show\(\)\n\t_furnish_kennel\(\)\n/.test(twK),
              'the whole row in the square\'s window': !!kSq && kEnds.every(([x, y]) => kIn({ x: +kSq[1], y: +kSq[2], w: +kSq[3], h: +kSq[4] }, x, y)
                && !Object.values(kRects).some((r) => kIn(r, x, y))),
              'walk up, the Kennel page': /\n\tvar rows: Array = \[\{ "said": "", "id": "card", "text": "[^"]+" \}\]/.test(fnGd(skT, '_menu'))
                && /if id == "card":\s*\n\t\tend_talk\(\)\s*\n\t\tvar j := [^\n]*\n\t\tif j != null:\s*\n\t\t\tj\.show_kennel\(\)/.test(fnGd(skT, '_on_chose'))
                && /_tab = KENNEL_TAB/.test(fnGd(rd('journal.gd'), 'show_kennel')),
              'case': /kennelis:none;gs:dogs\.found=\[\\"stray_square\\", \\"stray_north\\"\];[^"]*kennelis:stray_square,stray_north;kennelin:;/.test(bcCase('kennelhome'))
                && /useat:460,470;wait:10;tagis:none;pick:[^;]+;wait:10;jrn:5;/.test(bcCase('kennelhome')) && /min:1410;wait:90;kennelin:stray_square,stray_north;/.test(bcCase('kennelhome')),
              'suite': /^[^#\n]*\bkennelhome\b/m.test(suiteT),
            });
            ok(kennelOff.length === 0,
              '⭐⭐ THE KENNEL IN THE SQUARE  (his 11-10: "Have come-home dogs stay in or around the kennel"): once a stray has come home a doghouse stands for it east of his checker, with its collar over the door; they line up in the order they came and none ever moves; by day each sits in its doorway, at night it is in (the house dogs\' hours, each its own minutes, never the house\'s wait for Princess); walk up and its first row opens the Journal on its Kennel page (his 12-27 list put the rest under it) (probed: two home, out by day, in at night, the page)',
              kennelOff.length ? 'off: ' + kennelOff.join(' · ') : 'the row, the hours, the page');
            /* ⭐ HIS BLENDER DOG IN A STRAY'S PLACE (his 12-26: "yes build the game slot please") */
            {
              const dbM = rd('dog_book.gd'), sdM = rd('stray_dog.gd'), dgM = rd('dog.gd');
              const gmM = fs.readFileSync(path.join(ROOT, 'tests/gen-models.js'), 'utf8').replace(/\r\n/g, '\n');
              const pyM = fs.readFileSync(path.join(ROOT, 'tests/blender-export.py'), 'utf8').replace(/\r\n/g, '\n');
              const mRows = [...((/const MODEL := \{([^}]*)\}/.exec(dbM) || [])[1] || '').matchAll(/"(stray_[a-z]+)": "res:\/\/(art\/[a-z0-9_]+\.glb)"/g)];
              const mStrays = ((/const STRAYS := \[([^\]]*)\]/.exec(dbM) || [])[1] || '').match(/stray_[a-z]+/g) || [];
              const mImp = (f) => (fs.existsSync(path.join(GD, f + '.import')) ? fs.readFileSync(path.join(GD, f + '.import'), 'utf8') : '');
              const modelOff = offOf({
                'his to move, by stray': mRows.length >= 1 && mRows.every((m) => mStrays.includes(m[1])),
                'his export writes the file it looks for, posed as saved': mRows.every((m) =>
                  new RegExp("\\{ name: '\\w+', (?:also: \\['\\w+'(?:, '\\w+')*\\], )?godot: '" + m[2].replace(/[./]/g, '\\$&') + "', still: true \\}").test(gmM)),
                /* ⚠ HIS FILE'S OWN SPELLING (12-27: Dogs/Daschund_1.blend): a row's `also` is asked for by --list AND the export */
                'his saves by their own spelling': /function newestSave\(name, also\) \{\n\s*const re = new RegExp\('\^\(\?:' \+ \[name\]\.concat\(also \|\| \[\]\)\.join\('\|'\) \+ '\)/.test(gmM)
                  && (gmM.match(/newestSave\(m\.name, m\.also\)/g) || []).length === 2 && !/newestSave\(m\.name\)/.test(gmM),
                'still freezes the pose and drops the rig': /\.\.\.\(m\.still \? \['still'\] : \[\]\)/.test(gmM) && /\nif STILL:\n/.test(pyM)
                  && /new_from_object\(_ob\.evaluated_get\(_dg\)/.test(pyM) && /if o\.type == 'ARMATURE'\]:\n\s+bpy\.data\.objects\.remove/.test(pyM)
                  && /export_animations=not STILL,/.test(pyM),
                'his saves in subfolders': /if \(d\.isDirectory\(\)\) out\.push\(\.\.\.blends\(path\.join\(dir, d\.name\)\)\)/.test(gmM) && /const hits = blends\(BLEND_DIR\)/.test(gmM),
                'baked once, nothing without its file': /if path == "" or not ResourceLoader\.exists\(path\):\s*\n\t\treturn null\n\tvar w := GameState\.dogs\.wearing\(id\)\n\treturn TownProp\.make\(path, TownPlayerModel\.TILT, MODEL_PX, Color\.TRANSPARENT, MODEL_YAW,/.test(fnGd(dgM, 'baked')),
                'on the coat\'s paws, as tall as the coat': /prop\.draw_on\(ci, prop\.stand_rect\(at \+ Vector2\(0\.0, MODEL_PAWS\) \* s, MODEL_TALL \* s \/ maxf\(prop\.aspect, 0\.01\)\)\)/.test(fnGd(dgM, 'paint_baked')),
                'in its window, the coat until then': /_model = TownDog\.baked\(id\)\s*\n\tif _model != null:\s*\n\t\tadd_child\(_model\)/.test(fnGd(sdM, '_ready_extra'))
                  && /if _model != null:\s*\n\t\tTownDog\.paint_baked\(self, _model, Vector2\.ZERO, 1\.0\)\s*\n\t\treturn\n\tTownDog\.paint_sitting\(self, "", Vector2\.ZERO, 1\.0, false, 0\.0, coat\)/.test(fnGd(sdM, '_draw')),
                'at the kennel, the coat until then': /_models\[id\] = TownDog\.baked\(id\)/.test(fnGd(skT, '_dress')) && /\n\t_dress\(\)\n/.test(fnGd(skT, '_ready_extra')) && /\n\t_dress\(\)\n/.test(fnGd(skT, '_look'))
                  && /if m != null:\s*\n\t\t\tTownDog\.paint_baked\(self, m, Vector2\(x, 8\.0\), 1\.0\)\s*\n\t\t\tcontinue\n\t\tTownDog\.paint_sitting\(self, "", Vector2\(x, 8\.0\), 1\.0, false, 0\.0, coat\)/.test(fnGd(skT, '_draw')),
                'a picture, never a live rig': !/TownPlayerModel\.make\(/.test(dgM + sdM + skT),
                'its file, once in the game, imported as a picture': mRows.every((m) => !fs.existsSync(path.join(GD, m[2]))
                  || (/^meshes\/generate_lods=false$/m.test(mImp(m[2])) && /^meshes\/create_shadow_meshes=false$/m.test(mImp(m[2])))),
                /* ⚠ DERIVED: the stray MODEL names in its window, a stray it does not in its own, and both at the kennel */
                'case': mRows.length >= 1 && mRows.every((m) => new RegExp('town:' + m[1].slice(6) + ';wait:40;straymodel:' + m[1] + ';').test(bcCase('straymodel')))
                  && mStrays.some((s) => !mRows.some((m) => m[1] === s) && new RegExp('town:' + s.slice(6) + ';wait:40;straymodel:' + s + ';').test(bcCase('straymodel')))
                  && /kennelis:stray_east,stray_square;straymodel:stray_east;straymodel:stray_square;/.test(bcCase('straymodel')),
                'suite': /^[^#\n]*\bstraymodel\b/m.test(suiteT),
              });
              ok(modelOff.length === 0,
                '⭐ HIS BLENDER DOG IN A STRAY\'S PLACE  (his 12-26: "yes build the game slot please"): the stray DogBook.MODEL names is his dog, baked once into a picture on its coat\'s paws and as tall, in its window and at the kennel; until gen:models has put its file in the game, and for every other stray, the coat. His saves are found in their subfolders, and `still` exports the pose he leaves it in (probed: with a stand-in and without; the pixels change when the model is taken away)',
                modelOff.length ? 'off: ' + modelOff.join(' · ')
                  : mRows.map((m) => m[1] + ' = ' + m[2] + (fs.existsSync(path.join(GD, m[2])) ? '' : ' (not exported yet: its coat)')).join(' · '));
            }
            /* ⭐⭐ LUFT, AND WHAT BRINGING THEM HOME GETS YOU (his 12-27: "go with the starred dachshund picks … do numbers 2, 3,
               4, 5, 6, 7 (it could be a placeholder for now), 8 (opens up the CEO's Tower), 9, 10"; #1 "honest version") */
            {
              const dbL = rd('dog_book.gd'), dpL = rd('state_dogs.gd'), skL = rd('stray_kennel.gd'), sdL = rd('stray_dog.gd');
              const lrL = rd('luft_round.gd'), tgL = rd('collar_tag.gd'), hoL = rd('dog_hole.gd'), npL = rd('npc.gd');
              const acL = rd('academy.gd'), twL = rd('town.gd'), jnL = rd('journal.gd'), chL = rd('state_challenge.gd');
              const swL = rd('stairwell.gd'), pmL = rd('prop_model.gd'), dgL = rd('dog.gd');
              const pageL = fs.readFileSync(path.join(ROOT, 'games/checker-town/index.html'), 'utf8');
              const frL = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-fragments.js'), 'utf8');
              const fixL = fs.existsSync(path.join(GD, 'tests/savefix.py')) ? fs.readFileSync(path.join(GD, 'tests/savefix.py'), 'utf8') : '';
              const luftId = (/const LUFT := "(stray_[a-z]+)"/.exec(dbL) || [])[1] || '';
              const strayIds = ((/const STRAYS := \[([^\]]*)\]/.exec(dbL) || [])[1] || '').match(/stray_[a-z]+/g) || [];
              const luftRow = ((((/\nconst STRAYS := \[\n([\s\S]*?)\n\]/.exec(twL) || [])[1]) || '').split(/\n(?=\t\{ "at": )/))[strayIds.indexOf(luftId)] || '';
              const luftName = (/"name": "([^"]+)"/.exec(luftRow) || [])[1] || '';
              const luftBreed = ((/"breed": "([^"]*)"/.exec(luftRow) || [])[1] || '').toLowerCase();
              const perksL = Object.fromEntries([...(((/const PERKS := \{([^}]*)\}/.exec(dbL) || [])[1]) || '').matchAll(/"(\w+)": "(\w+)"/g)].map((m) => [m[1], m[2]]));
              const saysL = [...(((/const LUFT_SAYS := \{([\s\S]*?)\n\}/.exec(dbL) || [])[1]) || '').matchAll(/\n\t"(\w+)": "([^"]*)"/g)];
              const tagsL = [...((((new RegExp('"' + luftId + '": \\[([\\s\\S]*?)\\n\\t\\]').exec(dbL)) || [])[1]) || '').matchAll(/\n\t\t"([^"]*)"/g)].map((m) => m[1]);
              const mins = (s) => s.split('+').reduce((t, p) => t + p.split('*').reduce((a, b) => a * +b, 1), 0);
              const roundsL = [...(((/const LUFT_ROUNDS := \[([\s\S]*?)\n\]/.exec(dbL) || [])[1]) || '').matchAll(/\{ "at": "(\w+)", "from": ([\d *+]+), "to": ([\d *+]+) \}/g)]
                .map((m) => ({ at: m[1], from: mins(m[2]), to: mins(m[3]) }));
              const fourL = JSON.stringify(['crane', 'maxwell', 'robert', 'sea']);
              const fragAt = +((/const FRAG_AT := (\d+)/.exec(dbL) || [])[1]);
              const luftOff = offOf({
                'the first stray, by your door, asking nothing': luftId !== '' && luftId === strayIds[0] && /^\t\{ "at": HOME_AT \+ Vector2\(/.test(luftRow) && luftName !== ''
                  && new RegExp('"' + luftId + '": \\{ "kind": "free", "n": 0, "say": "[^"]+" \\}').test(dbL),
                'his name off his collar when he comes home (#5)': /if DogBook\.TAG_LINES\.has\(id\):\s*\n\t\tCollarTag\.open\(get_tree\(\)\.current_scene, id\)\s*\n\telif u != null:/.test(fnGd(sdL, 'interact'))
                  && /_lines = \(DogBook\.TAG_LINES\.get\(dog, \[\]\) as Array\)\.duplicate\(\)\s*\n\tGameState\.story\.told\["tag:" \+ dog\] = 1/.test(fnGd(tgL, '_ready'))
                  && /if homes\(\)\.has\(DogBook\.LUFT\) and not GameState\.story\.told\.has\("tag:" \+ DogBook\.LUFT\):\s*\n\t\tCollarTag\.open/.test(fnGd(skL, 'interact'))
                  && /if not GameState\.dogs\.have\(id\):\s*\n\t\t\tout\.append\(\{ "a": "Stray",/.test(fnGd(jnL, '_kennel_rows')),
                /* ⚠ ONLY HUMANS TALK: what you see of a dog starts with its name; the words are his */
                'only humans talk': tagsL.length >= 1 && saysL.length === 4
                  && tagsL.concat(saysL.map((m) => m[2])).every((s) => s.startsWith(luftName + ' ') || s.startsWith(luftName + ':'))
                  && /return "%s has been following %s around\.  %s" % \[DogBook\.name_of\(id\),/.test(fnGd(dpL, 'sniff')),
                /* ⚠ THE ENDS, NEVER THE HOURS: inside a day, one place at a time */
                'his day, where he named it': JSON.stringify(roundsL.map((r) => r.at).sort()) === fourL
                  && roundsL.every((r, i) => r.from < r.to && r.to <= 24 * 60 && (i === 0 || roundsL[i - 1].to <= r.from))
                  && JSON.stringify(saysL.map((m) => m[1]).sort()) === fourL
                  && /for at in spots:\s*\n\t\tvar r := LuftRound\.new\(\)/.test(fnGd(twL, '_furnish_luft'))
                  && ['"crane": CRANE_AT + ', '"maxwell": (MAXWELL_DOCK + ', 'if GameState.town.boat_done() else CAMP_AT + '].every((s) => fnGd(twL, '_furnish_luft').includes(s))
                  && /luft\.at = "robert"\s*\n\tluft\.position = rob\.position \+ Vector2\(/.test(acL),
                'one dog, his doorway empty while he is out': /if not GameState\.dogs\.found\.has\(DogBook\.LUFT\) or StrayKennel\.asleep\(DogBook\.LUFT\):\s*\n\t\treturn ""/.test(fnGd(lrL, 'now'))
                  && /if m >= from and m < to:\s*\n\t\t\treturn str\(row\["at"\]\)/.test(fnGd(lrL, 'now')) && /var here := now\(\) == at/.test(fnGd(lrL, '_look'))
                  && /if _in\.has\(id\) or \(id == DogBook\.LUFT and _out\):\s*\n\t\t\tcontinue/.test(fnGd(skL, '_draw')),
                'never at an empty chair: Robert\'s one roll': /if str\(row\["at"\]\) == "robert" and TownNPC\.rolled_away\("Robert", TownNPC\.AWAY_CHANCE\):\s*\n\t\t\tcontinue/.test(fnGd(lrL, 'now'))
                  && /_away = rolled_away\(who, away_chance\)/.test(npL) && /@export var away_chance: float = AWAY_CHANCE\b/.test(npL)
                  && /rng\.seed = hash\("%s\|%d" % \[who_, GameState\.day_no\(\)\]\)/.test(fnGd(npL, 'rolled_away')) && !/rob\.away_chance/.test(acL)
                  && GD_ALL.filter((f) => f.endsWith('.gd') && f !== 'npc.gd' && /\bforced_in\b/.test(readRaw.call(fs, GDF(f), 'utf8'))).length === 0,
                'a fact a day, free (#2)': /if not found\.has\(id\) or str\(sniffed\.get\(id, ""\)\) == GameState\.today\(\):\s*\n\t\treturn false/.test(fnGd(dpL, 'fact_ready'))
                  && /var line := GameState\.people\.learn\(GameState\.board\.key_at\(i\)\)/.test(fnGd(dpL, 'sniff')) && !/\bore\b|spend|buy_scout/.test(fnGd(dpL, 'sniff'))
                  && /if GameState\.dogs\.fact_ready\(id\):\s*\n\t\t\treturn "fact"/.test(fnGd(skL, 'news'))
                  && /var said := GameState\.dogs\.sniff\(id\.substr\(5\)\)/.test(fnGd(skL, '_on_chose')),
                'a dog leads you back to where you found it (#3)': /var at: Vector2 = CheckerTown\.STRAYS\[i\]\["at"\] \+ Vector2\(/.test(fnGd(skL, 'lead'))
                  && /TownFade\.cross\(from,/.test(fnGd(skL, 'lead')) && /if i < 0 or not GameState\.dogs\.found\.has\(dog\):\s*\n\t\treturn/.test(fnGd(skL, 'lead'))
                  && /CheckerTown\.region_of\(CheckerTown\.STRAYS\[i\]\["at"\]\) != CheckerTown\.region/.test(fnGd(skL, '_leads')),
                'a shovel every floor (#4)': perksL[luftBreed] === 'shovel'
                  && /return str\(PERK_OF\.get\(id, PERKS\.get\(breed\(id\)\.to_lower\(\), ""\)\)\)/.test(fnGd(dbL, 'perk'))
                  && /if GameState\.dogs\.have\(id\) and DogBook\.perk\(id\) != "":/.test(fnGd(rd('mine_table.gd'), '_partners')),
                'the fragment, on the website (#6)': /if not OS\.has_feature\("web"\) or dug\(\) < DogBook\.FRAG_AT:\s*\n\t\treturn false/.test(fnGd(hoL, 'frag_waiting'))
                  && /window\.parent\.TOWN_DUG;return f&&f\(false\)/.test(fnGd(hoL, 'frag_waiting')) && /window\.parent\.TOWN_DUG;return f&&f\(true\)/.test(fnGd(hoL, 'frag_dig'))
                  && /window\.TOWN_DUG = function \(mint\) \{/.test(pageL) && /if \(PJCCFrag\.mint\('luft'\)\) \{\s*\n\s*PJCCFrag\.celebrate\('luft', /.test(pageL)
                  && /\{ id: 'luft',\s+flag: 'frag_luft',/.test(frL) && fragAt >= 1 && fragAt <= strayIds.length,
                'a piece of one page each, his to write (#7)': (((/const PIECES := \[([\s\S]*?)\n\]/.exec(dbL) || [])[1]) || '').split('\n').filter((l) => /^\t"/.test(l)).length === strayIds.length
                  && /static func dug\(\) -> int:\s*\n\treturn StrayKennel\.homes\(\)\.size\(\)/.test(hoL)
                  && /for i in mini\(dug\(\), DogBook\.PIECES\.size\(\)\):/.test(fnGd(hoL, '_on_chose'))
                  && /if dug\(\) >= DogBook\.PIECES\.size\(\):\s*\n\t\t\t\tlines\.append\(DogBook\.PAGE_WHOLE\)/.test(fnGd(hoL, '_on_chose')),
                'six home, the CEO\'s Tower, at the town\'s table (#8)': /for id in STRAYS:\s*\n\t\tif not GameState\.dogs\.found\.has\(id\):\s*\n\t\t\treturn false\n\treturn true/.test(fnGd(dbL, 'tower_open'))
                  && /"key": "", [^}]*"tower": floor_i \}/.test(fnGd(chL, 'sit_tower')) && /if not GameState\.body\.spend\(cost\):/.test(fnGd(chL, 'sit_tower'))
                  && /if pending\.has\("tower"\):[\s\S]*?\n\t\tif won:\s*\n\t\t\tGameState\.dogs\.tower_won\(fl\)\s*\n\t\treturn -1/.test(fnGd(chL, 'table_done'))
                  && /if floor_i != tower:\s*\n\t\treturn\n\ttower \+= 1/.test(fnGd(dpL, 'tower_won')) && /GameState\.board\.check_town_unlocks\(\)/.test(fnGd(dpL, 'tower_won'))
                  && /return maxi\(GameState\.site_score\(GAME\), GameState\.dogs\.tower\)/.test(fnGd(swL, 'climbed'))
                  && /tower = int\(errand\.get\("tower", -1\)\)/.test(ctT)
                  && /if tower >= 0:\s*\n\t\treturn int\(Stairwell\.FLOORS\[clampi\(tower, 0, Stairwell\.FLOORS\.size\(\) - 1\)\]\["elo"\]\)/.test(ctF('_seat_elo'))
                  && /var s = seat\(q\.key\) \|\| \(!q\.key && \+q\.elo > 0 \? \{ elo: \+q\.elo \} : null\);/.test(ttJ)
                  && /"\/games\/the-gauntlet\/": \["The Gauntlet", "the-gauntlet"\]/.test(rd('state_worlds.gd')),
                'the dog you bring sits by your name (#9)': /\nfunc _paint_taken\(\) -> void:\n\t_paint_your_dog\(\)/.test(ctT)
                  && /if dog == "":\s*\n\t\treturn/.test(ctF('_paint_your_dog')) && /_dog_prop = TownDog\.baked\(dog\)/.test(ctF('_paint_your_dog'))
                  && /TownDog\.paint_sitting\(_taken, "", at, sc, false, 10\.0, DogBook\.coat_of\(dog\)\)/.test(ctF('_paint_your_dog')),
                'a collar is a color and nothing else (#10)': /if not DogBook\.COLLARS\.has\(c\) or collars\.has\(c\) or not GameState\.money\.spend_ore\(DogBook\.COLLAR_ORE\):\s*\n\t\treturn false/.test(fnGd(dpL, 'buy_collar'))
                  && /if not found\.has\(id\) or \(c != "" and not collars\.has\(c\)\):\s*\n\t\treturn/.test(fnGd(dpL, 'put_on'))
                  && /return w if collars\.has\(w\) else ""/.test(fnGd(dpL, 'wearing'))
                  && /if c\.size\(\) == 4 and COLLARS\.has\(w\):\s*\n\t\tc\[2\] = COLLARS\[w\]\[1\]/.test(fnGd(dbL, 'coat_of'))
                  && /\{ DogBook\.COLLAR_MATERIAL: DogBook\.COLLARS\[w\]\[1\] \} if DogBook\.COLLARS\.has\(w\) else \{\}/.test(fnGd(dgL, 'baked'))
                  && /var nm := src\.resource_name\.to_lower\(\)\.get_slice\("\.", 0\)/.test(pmL) && /const COLLAR_MATERIAL := "[a-z]+"/.test(dbL)
                  && !/COLLARS|wearing\(/.test(rd('mine_table.gd') + rd('table_brain.gd') + rd('state_ladder.gd') + rd('state_challenge.gd')),
                'the pack\'s rating, never yours (#1)': /sum \+= float\(of\(str\(id\)\)\["rating"\]\) \* float\(g\)/.test(fnGd(dpL, 'pack_rating'))
                  && !/ladder/.test(fnGd(dpL, 'pack_rating') + fnGd(dpL, 'pack_games')) && /separate from your rating/.test(fnGd(jnL, '_kennel_rows'))
                  /* ⚠ RAW: the gate reads game_state.gd as every part of GameState */
                  && GD_ALL.filter((f) => f.endsWith('.gd') && /\bpack_rating\(/.test(readRaw.call(fs, GDF(f), 'utf8'))).sort().join() === 'journal.gd,state_dogs.gd',
                'what goes up in this window goes on its map': /GameState\.dogs\.came_home\.connect\(_came_home\)/.test(fnGd(twL, '_furnish_kennel'))
                  && /if n is DogHole and not TownMap\.places\.any\(/.test(fnGd(twL, '_came_home')) && /TownMap\.places\.append\(/.test(fnGd(twL, '_came_home'))
                  && /TownMap\.spots\.append\(n\.position\)/.test(fnGd(twL, '_came_home')),
                'saved, pushed, merged, on the site too': /"collars": collars, "wear": wear, "sniffed": sniffed, "tower": tower \}/.test(fnGd(dpL, 'to_save'))
                  && ['collars', 'wear', 'sniffed', 'tower'].every((k) => new RegExp('\\n\\t' + k + ' = ').test(fnGd(dpL, 'from_save'))
                    && new RegExp('"' + k + '"').test(fnGd(dpL, 'merge')) && new RegExp('"' + k + '": ').test(fixL))
                  && /if not wear\.has\(id\):\s*\n\t\t\twear\[id\] = str\(tw\[id\]\)/.test(fnGd(dpL, 'merge'))
                  && /collars: Object\.keys\(cl\), wear: wr, sniffed: sn,\s*\n\s*tower: Math\.max\(\+ld\.tower \|\| 0, \+rdg\.tower \|\| 0\)/.test(pfJ),
                'case': /strayready:stray_square:1;dogfound:stray_square:0;[^"]*strayhome:stray_square;[^"]*tagis:stray_square;[^"]*tagpress;tagis:none;/.test(bcCase('luft'))
                  && /pick:Red;[^"]*collaris:stray_square:red;gseq:money\.ore=15;/.test(bcCase('luftcollar'))
                  && /facts:[^;]+;newsat:460,470:fact;[^"]*pick:has something for you;/.test(bcCase('luftfact'))
                  && /pick:Back to the north;[^"]*region:north;/.test(bcCase('luftlead'))
                  && /forcein:Robert;/.test(bcCase('luftrounds')) && ['crane', 'sea', 'maxwell', 'robert'].every((a) => new RegExp('luftis:' + a + ';[^"]*luftsaid:' + a + ';').test(bcCase('luftrounds')))
                  && /holeis:6:1;[^"]*pick:Go down the tunnel;[^"]*sceneis:res:\/\/rooms\/stairwell\.tscn;[^"]*tableend:won;[^"]*gseq:dogs\.tower=1;gseq:ladder\.rating=400;/.test(bcCase('lufthole'))
                  && /tableend:lost;[^"]*gseq:dogs\.tower=3;squareis:the-gauntlet:0;[^"]*tableend:won;[^"]*gseq:dogs\.tower=4;squareis:the-gauntlet:1;/.test(bcCase('towersq'))
                  && /packis:420:3;[^"]*jrows:separate from your rating;[^"]*dogbring:stray_square;[^"]*tabledog:1;/.test(bcCase('luftpack'))
                  && /minepartner:stray_square;[^"]*mineperk:shovel;[^"]*mineis:shovels:1;minefloor:2;mineis:shovels:2/.test(bcCase('luftmine')),
                'suite': ['luft', 'luftcollar', 'luftfact', 'luftlead', 'luftrounds', 'lufthole', 'towersq', 'luftpack', 'luftmine'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT)),
              });
              ok(luftOff.length === 0,
                '⭐⭐ LUFT, AND WHAT BRINGING THEM HOME GETS YOU  (his 12-27: "go with the starred dachshund picks … do numbers 2, 3, 4, 5, 6, 7 (it could be a placeholder for now), 8 (opens up the CEO\'s Tower), 9, 10"; #1 "honest version"): the first stray sits by your door and comes home the first time you walk up, and you read his name off his collar; he barks at the crane, the sea and Maxwell and sits at Robert\'s feet, each in its hours, never at an empty chair; a dog at home has a fact for you a day, free, and leads you back to where you found it; a dachshund brings a shovel a floor; every stray home digs his hole deeper and turns up a piece of a page (his to write), then the P&JCC fragment on the website, then, with all six, the way into the CEO\'s Tower, whose floors are the Gauntlet\'s at the town\'s table; the dog you bring sits by your name; a collar is a color and nothing else; the pack\'s rating is never yours (probed: the doorstep and the tag, the collars, a fact, a lead, his day, the hole to the tower and a floor won, Wes\'s square off the fourth, the pack and the table, Luft\'s shovel in the Sand Mine)',
                luftOff.length ? 'off: ' + luftOff.join(' · ') : 'Luft and the ten');
            }
            /* ⭐ WHOEVER SITS ACROSS, THE ROOM'S LIGHT AND THEIR ANSWER, ON THE SITE TOO (his 11-10: "yes on the website port") */
            const b3J = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-board3d.js'), 'utf8');
            const jsN = (n) => +((new RegExp('var [^;]*\\b' + n + ' = ([\\d.]+)').exec(b3J) || [])[1]);
            const gdN = (src, n) => +((new RegExp('const ' + n + ' := ([\\d.]+)').exec(src) || [])[1]);
            const pfS = path.join(ROOT, 'assets/models/people_front.png'), pfG = path.join(GD, 'art/people_front.png');
            const portOff = offOf({
              'a dog across is the dog': /if is_dog\(\):\s*\n\t\tmaterial = null/.test(fnGd(tsT, 'sit')) && /return TownDog\.is_animal\(who\)/.test(fnGd(tsT, 'is_dog'))
                && /TownDog\.paint_front\(self, who, at, q \* DOG_UP \/ TownDog\.SIT_TALL, [^\n]*\n\t\tears, false\)/.test(fnGd(tsT, '_draw_dog')),
              'the game\'s numbers': [['SEAT_TALL', tsT, 'TALL'], ['SEAT_BACK', tsT, 'BACK'], ['SEAT_WAIST', tsT, 'WAIST'], ['DOG_UP', tsT, 'DOG_UP'], ['LEAN', tsT, 'LEAN'],
                ['MOOD_FULL', ctT, 'MOOD_FULL'], ['MOOD_RATE', ctT, 'MOOD_RATE'], ['MOOD_GLOW', ctT, 'MOOD_GLOW'], ['MOOD_LAMP', b3T, 'MOOD_LAMP'], ['SWING', tjT, 'SWING'],
                ['KING_AT', tjT, 'KING_AT']].every(([j, src, g2]) => Number.isFinite(jsN(j)) && jsN(j) === gdN(src, g2)),
              'his answers, the same on both': ['frown', 'smile'].every((k) => {
                const a = (new RegExp(k + ': \\[([^\\]]*)\\]').exec(b3J) || [])[1], b = (new RegExp('"' + k + '": \\[([^\\]]*)\\]').exec(tsT) || [])[1];
                return !!a && !!b && a.replace(/\s/g, '') === b.replace(/\s/g, '');
              }),
              'the game\'s own picture': fs.existsSync(pfS) && fs.existsSync(pfG) && fs.readFileSync(pfS).equals(fs.readFileSync(pfG)),
              'every room says who': ['games/park-tables/index.html', 'assets/games/pjcc_duel.html', 'assets/games/pjcc_gauntlet.html', 'assets/games/pjcc_pirc.html', 'assets/games/pjcc_marchland.html']
                .every((f) => /\bseat: function \(\) \{/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))),
              'played in Chrome': /Maxwell sits across the board, dressed as the town dresses him/.test(fs.readFileSync(path.join(ROOT, 'tests/board3d.check.js'), 'utf8'))
                && /the Duel: the duelist you face sits across the board/.test(fs.readFileSync(path.join(ROOT, 'tests/rooms3d.check.js'), 'utf8')),
              'case': /seatis:Milo;seatdog:1;/.test(bcCase('tabledog')) && /seatis:Maxwell;seatdog:0/.test(bcCase('tabledog')) && /^[^#\n]*\btabledog\b/m.test(suiteT),
            });
            ok(portOff.length === 0,
              '⭐⭐ WHOEVER SITS ACROSS, THE ROOM\'S LIGHT AND THEIR ANSWER ARE ON THE SITE\'S 3D BOARD TOO  (his 11-10: "yes on the website port"): each chess room says who sits across (the bench seat, the duelist, the floor\'s champion, the Pirc\'s teacher, Maxwell over Red) and the lens draws them dressed as the town dresses them, off the game\'s own picture, or the dog itself; the light follows who is winning, and they lean in and answer your move, with the game\'s numbers and his placeholder answers on both; and in the game a dog across the board is the dog now, never a person in its colors (probed: Milo across, then Maxwell; played in Chrome in all five rooms)',
              portOff.length ? 'off: ' + portOff.join(' · ') : 'the same numbers, picture and answers');
            /* ⭐⭐ CHESSWILD: CAMPAIGN COMES INTO THE GAME (his 11-10, #1 "Campaign comes into the game") */
            const cgT = (f) => (fs.existsSync(path.join(GD, f)) ? fs.readFileSync(path.join(GD, f), 'utf8').replace(/\r\n/g, '\n') : '');
            const crT = rd('campaign_rules.gd'), caiT = rd('campaign_ai.gd'), cbT = rd('battle_table.gd'), ctbT = rd('campaign_table.gd');
            const cpT = rd('state_campaign.gd'), gsC = rd('game_state.gd'), poC = rd('portal.gd'), znC = rd('zone.gd'), chC = rd('state_challenge.gd');
            const genC = require(path.join(GD, 'tests/gen_campaign.js'));
            let bookFresh = false;
            try { bookFresh = genC.build(fs.readFileSync(path.join(ROOT, 'assets/data/marchland.json'), 'utf8'),
              fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_marchland.html'), 'utf8')) === rd('campaign_book.gd'); } catch (e) { bookFresh = false; }
            /* the Daily the probe plays is the one the site's own page deals for that date */
            let dailyMatch = false;
            try {
              const cvm = require(path.join(ROOT, 'tests/campaign-vm.js')).load();
              const dm = /campdate:(\d{4}-\d\d-\d\d);[^"]*campis:ownstr:(\w+);campis:rankstr:([\d,]+)/.exec(bcCase('campdaily'));
              const ds = dm && cvm.dailyStart(dm[1]);
              dailyMatch = !!ds && ds.own.join('') === dm[2] && ds.ranks.join(',') === dm[3];
            } catch (e) { dailyMatch = false; }
            const campOff = offOf({
              'the site\'s numbers and words': bookFresh,
              'held to the page, case for case': /campaign_corpus\.js/.test(cgT('tests/campaign.sh')) && /require\(path\.join\(SITE, 'tests\/campaign-vm\.js'\)\)\.load\(\{ random: pageRandom \}\)/.test(cgT('tests/campaign_corpus.js'))
                && /CA DONE fails=%d of %d/.test(cgT('tests/campaign_rules_test.gd')) && /^[^#\n]*\bcampaign\b/m.test(suiteT) && /"\$S\/campaign\.sh"/.test(suiteT),
              // ⭐ the web build's search, a slice of each frame (his 01-01, "look at the lag"): the rules test holds it to the
              // whole search, row for row, and its frames under a slice each
              'the web build searches a slice of each frame': /static func best_move_sliced\(host: Node, /.test(caiT) && /const SLICE_MS := 6\b/.test(caiT)
                && /if bool\(run\.timed\) else -1/.test(fnGd(caiT, '_deadline'))
                && /await _sliced\(rows\)/.test(fnGd(cgT('tests/campaign_rules_test.gd'), '_main'))
                && /int\(gaps\.most\) < 20000/.test(fnGd(cgT('tests/campaign_rules_test.gd'), '_sliced')),
              /* ⭐ open with no Assembly (his 11-11), and AT THE TABLE EVERYWHERE (his 11-11: "make it so I can play campaign in
                 checker town? website and PC version"): the website's town and the desktop program run the web build,
                 which has no threads, so its engine thinks a slice of each frame there (01-01, "look at the lag") */
              'the ring on his floor sits you at it, on the website and the PC alike': /"marchland": \{ "name": "ChessWild: Campaign", "url": "\/games\/campaign\/", "table": "campaign", "web": true \}/.test(poC)
                && /return not OS\.has_feature\("web"\) or bool\(GAMES\[game\]\.get\("web", false\)\)/.test(fnGd(poC, '_at_table'))
                && !/static func desktop\(\)/.test(rd('state_worlds.gd'))
                && /var on_frame := OS\.has_feature\("web"\)/.test(cbT)
                && /if on_frame:\s*\n\t\t_sliced \+= 1\n\t\tCampaignAI\.best_move_sliced\(self, at, int\(L\.get\("thinkMs", 180\)\)[^\n]*\n[^\n]*_answered_sliced\.bind\(_sliced\)\)/.test(fnGd(cbT, '_their_turn'))
                && /if n == _sliced and thinking and phase == PLAY and result == "":\n\t\t_answered\(found\)/.test(fnGd(cbT, '_answered_sliced'))
                && /battleset:on_frame:true;tableuntil:moves:1:900/.test(bcCase('campweb')) && /^[^#\n]*\bcampweb\b/m.test(suiteT)
                && /"campaign":\s*\n\t\t\tCampaignTable\.open\(self, errand\)/.test(znC) && /"campaign": "Maxwell"/.test(chC),
              'the battle is the page\'s': /^class_name BattleTable\nextends ChessTable/m.test(cbT)
                && /left\[mover\] = minf\(float\(_turn_start\[mover\]\), float\(left\[mover\]\) \+ CB\.MOVE_DELAY \* 1000\.0\)/.test(fnGd(cbT, '_apply'))
                && /if r in \["checkmate", "stalemate", "material", "fifty"\]:/.test(fnGd(cbT, '_end_by_rules'))
                && /"draw-flag" if _lone_king\(other\) else \("time-att" if \(turn == "w"\) == att_white else "time-def"\)/.test(fnGd(cbT, '_process'))
                && /_reveal = CB\.REVEAL_MS \/ 1000\.0/.test(fnGd(cbT, '_start')) && /CampaignAI\.best_move\(at,/.test(fnGd(cbT, '_their_turn'))
                && /if not S\.has\("eg"\) and white == att_white and _result\(_make\(S, q\), 0\) == "stalemate":/.test(fnGd(cbT, '_try')),
              'what is left marches in, as the site rules': /var moved := _share\(a_ranks - 1, float\(k\.a\)\)/.test(crT) && /static func kept_share/.test(crT)
                && /CampaignRules\.kept_share\(p\.board, board, a_col, hand\)/.test(fnGd(ctbT, '_on_battle_end')),
              'Maxwell, his file, his words': /var foe := R\.general_of\(dfd if p\.player_attacks else att\)/.test(fnGd(ctbT, '_start_battle'))
                && /"who": "" if two else str\(foe\["who"\]\)/.test(fnGd(ctbT, '_start_battle')) && /file_campaign\(g, won\)/.test(fnGd(ctbT, '_campaign_over'))
                && /static func observe_file/.test(crT) && /CampaignRules\.line_for\(/.test(ctbT),
              'saved, one slot a mode': /const CampaignPart := preload\("res:\/\/core\/state\/state_campaign\.gd"\)/.test(gsC) && /"campaign": campaign\.to_save\(\)/.test(gsC)
                && /campaign\.from_save\(/.test(gsC) && /const MODES := \["solo", "daily", "two", "three", "four"\]/.test(cpT)
                && /"campaign": \{"saves"/.test(cgT('tests/savefix.py')),
              'the Daily the site deals': dailyMatch,
              'played': ['campaign', 'campdaily', 'camptwo', 'campdefend', 'campring'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /SEQ="told;min:600;day:100;scene:res:\/\/rooms\/maxwell\.tscn;wait:40;useat:-250,90;wait:30;campis:screen:home/.test(bcCase('campring'))
                && /camptap:3;wait:6;campis:screen:roll;camppress:tobattle;wait:4;camppress:tobattle;wait:30;seatis:Maxwell;campend:won-mate/.test(bcCase('campaign'))
                && /campis:own:3:m;campis:ranks:3:5/.test(bcCase('campaign'))
                && /campis:mxlen:0/.test(bcCase('camptwo')) && /campend:time-att;wait:6;tablebtn:close;wait:20;campuntil:phase:deploy:1800;campis:own:5:m/.test(bcCase('campdefend')),
            });
            ok(campOff.length === 0,
              '⭐⭐ CHESSWILD: CAMPAIGN COMES INTO THE GAME  (his 11-10, #1 "Campaign comes into the game"): the ring on Maxwell\'s floor sits you at his table off the web (the site\'s page on it), ten holdings and the dice that muster an army; a battle is fought at the town\'s own table, the 3D board and Maxwell across it, on the page\'s clocks (fifteen seconds, a second back a move), the page\'s flag rule and the page\'s own engine; what is left marches in, his file and his words, your dog, the Daily, two players and the first campaign; every rule held to the site\'s page case for case (tests/campaign.sh), every number and word the site\'s (gen_campaign.js), one save slot a mode (probed: a round and a battle, his turn, getting up and back; the first campaign won; the Daily the site deals; two players; a defense held)',
              campOff.length ? 'off: ' + campOff.join(' · ') : 'the page, rule for rule');

            /* ⭐⭐ HIS PICKS 6, 7, 9, 10 (11-10: "Let's do 6, 7, 9, 10"), IN THE GAME: a war of three or four, your Assembly's
               generals, the war replayed and framed in your house, and the map on sand with the dice thrown on it */
            const sdGd = rd('sand_table.gd'), sdJs = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-sandtable.js'), 'utf8');
            const hmWar = rd('home.gd'), coRows = cgT('tests/campaign_corpus.js');
            /* the sand table's numbers, the site's and the game's, one by one */
            const SAND_NUMS = ['U', 'TILT', 'FOV', 'EDGE', 'MESA', 'MESA_BIG', 'MESA_H', 'PAWN', 'SHOW', 'BADGE', 'NAME_W', 'NAME_H', 'ROOK', 'DIE', 'THROW', 'SEE', 'LINGER'];
            const sandOff = SAND_NUMS.filter((k) => {
              /* ⚠ the site declares some in a comma list (var MESA = 0.95, MESA_BIG = 0.78) */
              const a = new RegExp('(?:var |, )' + k + ' = (-?[\\d.]+)').exec(sdJs), b = new RegExp('const ' + k + ' := (-?[\\d.]+)').exec(sdGd);
              return !a || !b || +a[1] !== +b[1];
            });
            const facesJ = (/var FACES = (\[\[[^;]*\]\]);/.exec(sdJs) || [])[1], facesG = (/const FACES := (\[\[[^\n]*\]\])/.exec(sdGd) || [])[1];
            const bandJ = ((/var BAND = \[([^\]]*)\]/.exec(sdJs) || [])[1] || '').match(/[0-9a-f]{6}/g), bandG = ((/const BAND := \[([^\n]*)\]/.exec(sdGd) || [])[1] || '').match(/[0-9a-f]{6}/g);
            const warOff = offOf({
              'a war of three or four, held to the page': /func clash\(from: int, to: int\) -> Dictionary:/.test(crT) && /static func war_of\(mode: String\)/.test(crT)
                && /"k": rand\(\) if war else 0\.0/.test(fnGd(crT, 'rival_plan')) && /var need := int\(war_of\(str\(g\.mode\)\)\["win"\]\)/.test(fnGd(crT, 'campaign_over'))
                && /func _their_turn\(side := ""\) -> void:/.test(ctbT) && /var nx := R\.next_side\(was\) if R\.multi\(\) else ""/.test(fnGd(ctbT, '_after_turn'))
                && /var P := R\.clash\(int\(s\.from\), int\(s\.to\)\)/.test(fnGd(ctbT, '_pump')) && ['war_start', 'war_plan', 'clash', 'over'].every((r) => coRows.indexOf('rows.' + r + '.push') >= 0),
              'your Assembly\'s generals, held to the page': /func give_order\(name: String, at := -1\) -> bool:/.test(crT) && /func muster_generals\(names: Array\) -> Array:/.test(crT)
                && /out\.append\(GameState\.board\.holder_at\(int\(slot\)\)\)/.test(fnGd(ctbT, '_assembly_names')) && /R\.orders_expire\(\)/.test(fnGd(ctbT, '_reset_turn'))
                && ['orders', 'hold'].every((r) => coRows.indexOf('rows.' + r + '.push') >= 0),
              'the war replayed, and framed in your house': /func war_end\(won: Variant\) -> Dictionary:/.test(crT) && /static func better_war\(/.test(crT)
                && /func keep_best\(w: Dictionary\) -> bool:/.test(cpT) && /"best": best/.test(cpT) && /CampaignRules\.better_war\(w, best\)/.test(fnGd(cpT, 'merge'))
                && /_play_war\(GameState\.campaign\.best, HOUSE\)/.test(ctbT) && /class WarFrame extends Interactable:/.test(hmWar)
                && /GameState\.challenge\.lesson_wanted\.emit\(\{ "who": "Maxwell", "lesson": "campaign", "war": true \}\)/.test(hmWar)
                && coRows.indexOf('rows.better.push') >= 0,
              'the sand table, the site\'s numbers': sandOff.length === 0 && !!facesJ && facesJ === facesG && !!bandJ && !!bandG && bandJ.join() === bandG.join()
                && /static func able\(\) -> bool:/.test(sdGd) && /_sand\.throw_dice\(_sand_throw\(P, _side_col\(att\), _side_col\(dfd\)\), done\)/.test(fnGd(ctbT, '_throw'))
                && !/throw_dice/.test(fnGd(ctbT, '_begin_battle')),
              'played': ['campfour', 'campthree', 'campgens', 'campwar', 'campsand'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /campuntil:phase:deploy:3600;campis:round:2;campis:turns:4;campis:held:4/.test(bcCase('campfour'))
                && /campgen:Matsu;campis:screen:map;camptap:5;campis:ranks:5:6;campis:used:Matsu/.test(bcCase('campgens'))
                && /campover:true;campis:screen:result;camphas:best:won in;camppress:watch;campis:screen:war/.test(bcCase('campwar'))
                && /scene:res:\/\/rooms\/home\.tscn;wait:40;shot:house_war;useat:-140,-226;wait:30;campis:screen:war/.test(bcCase('campwar'))
                && /camptap:3;campis:throwing:false;campis:screen:roll;[^"]*campuntil:roll:5:600;campis:roll:5/.test(bcCase('campsand')),
            });
            ok(warOff.length === 0,
              '⭐⭐ HIS PICKS 6, 7, 9, 10 IN THE GAME  (his 11-10: "Let\'s do 6, 7, 9, 10"): a war of three or four round the table, two machines\' battle decided at once at the measured odds, hold ten and it is yours; everyone whose square you have won gives an order a campaign, one a round; every war plays back, your best framed in your house and pressed there; and the map on sand, his pawns as troops and the dice thrown on it, on the site\'s own numbers (probed: a war of four round the table, a war of three dealt, Matsu\'s order, a war won and watched and its frame pressed at home, the sand table and its throw)',
              warOff.length ? 'off: ' + warOff.join(' · ') + (sandOff.length ? '  [sand: ' + sandOff.join(' ') + ']' : '') : 'the page, rule for rule, and the table on its numbers');
            /* ⭐⭐ HIS #8 (11-11, "Go with option B"): places that fight their own chess. Their numbers ride the book (bookFresh). */
            const drT = rd('campaign_drops.gd'), ctabT = rd('chess_table.gd');
            const ruleOff = offOf({
              'the rules, held to the page': /static func drops_of\(S: Dictionary, near: bool\) -> Array:/.test(drT)
                && /static func result\(S: Dictionary, rep := 0\) -> String:\s*\n\tif S\.has\("eg"\) and queened\(S\) != "":/.test(drT)
                && /var rule := rule_at\(to\)/.test(fnGd(crT, 'muster_battle')) && /var a_caps := caps_on\(rule, caps_for\(/.test(fnGd(crT, 'muster_battle'))
                && /if rule == "pieces":\s*\n\t\tcaps\["p"\] = 0/.test(fnGd(crT, 'caps_on'))
                && /a_bud = maxi\(1, a_bud - int\(B\.DR_EDGE\)\)/.test(fnGd(crT, 'muster_battle')) && /a_bud = maxi\(1, a_bud - int\(B\.PC_EDGE\)\)/.test(fnGd(crT, 'muster_battle'))
                && /"AT SEA  ·  pieces against pieces"/.test(fnGd(ctbT, '_pos_verdict'))
                && /var T: Dictionary = B\.CLASHES\.get\(str\(P\.rule\), B\.CLASH\)/.test(fnGd(crT, 'clash'))
                && /CampaignDrops\.make\(S, m\)/.test(fnGd(caiT, 'negamax')) && /CampaignDrops\.drops_of\(S, true\)/.test(fnGd(caiT, 'ordered'))
                && ['rules', 'rplay', 'rengine'].every((r) => coRows.indexOf('rows.' + r + '.push') >= 0),
              'the table plays them': /return CampaignDrops\.make\(s0, m\)/.test(fnGd(cbT, '_make')) && /return CampaignDrops\.result\(s0, rep\)/.test(fnGd(cbT, '_result'))
                && /if _no_moves\(S\):/.test(fnGd(ctabT, '_landed')) && /if mv\.has\("drop"\):\s*\n\t+_drop_moved\(mv\)/.test(fnGd(cbT, '_process'))
                && /\(k != null and k\.keycode == KEY_H\) or Pad\.hit\(event, Pad\.TOP\)/.test(fnGd(cbT, '_take'))
                && /_battle_over\("won-queen" if r == "queen-w" else "lost-queen"\)/.test(fnGd(cbT, '_end_by_rules'))
                && /"rule": rule,/.test(fnGd(ctbT, '_start_battle')) && /"won-queen":/.test(fnGd(ctbT, '_on_battle_end'))
                && /var rl := R\.rule_at\(id\)/.test(fnGd(ctbT, '_paint_map')),
              /* his 11-11: "keep it real subtle … more decorative than functional" */
              'the Sand Mines go dark, and only the picture does': /var live: bool = phase == PLAY and result == "" and _reveal <= 0\.0 and not TableFX\.calm\(\)/.test(fnGd(cbT, '_dark_step'))
                && /_murk\.modulate\.a = a \* _dark_peak/.test(fnGd(cbT, '_dark_step')) && !/queue_redraw|_redraw\(\)/.test(fnGd(cbT, '_dark_step'))
                && /_murk\.mouse_filter = Control\.MOUSE_FILTER_IGNORE/.test(cbT) && /var D: Dictionary = CB\.DARK/.test(fnGd(cbT, '_dark_step')),
              'played': ['campdrops', 'campflats', 'campsea', 'campdark', 'campdarkcalm'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /battleis:rule:dark;battleis:darks:0;battleuntil:darks:1:900/.test(bcCase('campdark'))
                && /gs:motion_on=false;[^"]*battleis:rule:dark;[^"]*wait:500;battleis:darks:0/.test(bcCase('campdarkcalm'))
                && /camphas:poslow:at sea;[^"]*battleis:rule:pieces;battleis:pawns:0/.test(bcCase('campsea'))
                && /battlehand:w:n:1;battlehand:w:p:2;handpress:n;battleis:dsel:n;key:h:6;battleis:dsel:p;[^"]*tablepress:d3;battleis:sq:d3:N/.test(bcCase('campdrops'))
                && /battleis:rule:endgame;battleis:eg:true;battleis:queens:0;[^"]*tablemove:a7a8;wait:20;tableis:result:won-queen/.test(bcCase('campflats')),
            });
            ok(ruleOff.length === 0,
              '⭐⭐ HIS #8 IN THE GAME  (his 11-11: "Go with option B", then "the sea board pieces only"): Endgame Flats, Shogi Island and Sea-Board fight their own chess as the site rules them — an endgame on half the points with no queen mustered, won by the first pawn to make one; a take into the hand and dropped back on an empty square, by a tap, H or a pad\'s top button; a battle at sea with no pawn mustered, the roll screen saying so; the Sand Mines\' light failing now and then, a picture alone and never with motion reduced; none in the first campaign; each with its own measured odds when two machines meet (probed: a knight dropped, the hand cycled and let go; a pawn queened on the Flats and the ground taken; Sea-Board fought with no pawns; the mines gone dark, and not with motion reduced)',
              ruleOff.length ? 'off: ' + ruleOff.join(' · ') : 'the page, rule for rule, at the table');
            /* ⭐ HIS #9 (11-16, "Earned keepsakes"): a won war banks its honor on the account, from the page and the town alike */
            const mlT = fs.readFileSync(path.join(ROOT, 'assets/games/pjcc_marchland.html'), 'utf8');
            const kLine = (/function keepsakeLine\(labels\) \{[\s\S]*?\n\}/.exec(mlT) || [''])[0];
            const keepOff = offOf({
              'the town banks it through the site, on the web only': /if not OS\.has_feature\("web"\) or w\.is_empty\(\):/.test(fnGd(cpT, 'bank_war'))
                && /labels: P\.bankWar\(w\)/.test(fnGd(cpT, 'bank_war')) && /"won": w\.get\("won"\), "mode": w\.get\("mode", ""\), "diff": w\.get\("diff", ""\), "sides": w\.get\("sides", \[\]\)/.test(fnGd(cpT, 'bank_war')),
              'a war that ends banks, and an old best war on opening': /_keep_text = _keepsake_line\(GameState\.campaign\.bank_war\(_war\)\)/.test(fnGd(ctbT, '_campaign_over'))
                && /GameState\.campaign\.bank_war\(GameState\.campaign\.best\)/.test(fnGd(ctbT, '_ready'))
                && /keepsakeLine\(window\.PJCC && PJCC\.bankWar \? PJCC\.bankWar\(war\) : \[\]\)/.test(mlT) && /PJCC\.ready\.then\(function \(\) \{ PJCC\.bankWar\(loadBest\(\)\); \}\)/.test(mlT),
              'in the page\'s words': ['New keepsake', 'Sign in to claim ', 'Claim ', ' in your Collection.'].every((w) => kLine.indexOf(w) >= 0 && fnGd(ctbT, '_keepsake_line').indexOf(w) >= 0)
                && /y = _text\("keep", _keep_text, x, y, w, 13\.0, 1\)/.test(ctbT),
            });
            ok(keepOff.length === 0,
              '⭐ HIS #9 IN THE GAME  (his 11-16: "Do number nine and ten"): a won war at Maxwell\'s table banks its honor on the account through the site, as the page does, and names the keepsake it opened in the page\'s words',
              keepOff.length ? 'off: ' + keepOff.join(' · ') : 'the page and the table bank alike');
            /* ⭐ HIS #10 (11-16, "The town remembers your wars"): one last-war record, written by the page and the town alike, read
               by the front door's wire, the town's paper and Maxwell. ⚠ MECHANISM ONLY: the words are his. */
            const ppT = rd('paper.gd'), mxT = rd('maxwell.gd'), npT = rd('npc.gd'), stownT = rd('state_town.gd');
            const mxLines = fs.readFileSync(path.join(GD, 'people/lines/maxwell.txt'), 'utf8');
            const newsOff = offOf({
              'the town notes it, and reads the newer of its own and the site\'s': /if \(P && P\.noteWar\) P\.noteWar\(w\)/.test(fnGd(cpT, 'note_war'))
                && /not str\(w\.get\("mode", ""\)\) in \["solo", "three", "four"\]/.test(fnGd(cpT, 'note_war'))
                && /P\.lastWar \? P\.lastWar\(\)/.test(fnGd(cpT, 'last_war')) && /int\(d\.get\("at", 0\)\) > int\(out\.get\("at", 0\)\)/.test(fnGd(cpT, 'last_war'))
                && /"last": last, "told": told/.test(fnGd(cpT, 'to_save')) && /GameState\.campaign\.note_war\(_war\)/.test(fnGd(ctbT, '_campaign_over'))
                && /if \(war && window\.PJCC && PJCC\.noteWar\) PJCC\.noteWar\(war\);/.test(mlT),
              'the paper prints it once a paper has not seen it': /"war": int\(GameState\.campaign\.last_war\(\)\.get\("at", 0\)\)/.test(fnGd(stownT, '_paper_state'))
                && /int\(w\.get\("at", 0\)\) <= int\(GameState\.town\.paper_was\(\)\.get\("war", 0\)\)/.test(fnGd(ppT, '_war')),
              'Maxwell brings it up once, in his own file\'s words': /var r := remembers\(\)/.test(fnGd(npT, 'interact'))
                && /if at <= 0 or at <= GameState\.campaign\.told:/.test(fnGd(mxT, 'remembers')) && /GameState\.campaign\.told = at/.test(fnGd(mxT, 'remembers'))
                && ['war_won', 'war_lost', 'gens_won', 'gens_lost'].every((h) => new RegExp('^\\[' + h + '\\]\\s*\\n[^\\[#\\s]', 'm').test(mxLines.replace(/\r/g, ''))),
              'played': /^[^#\n]*\bcampnews\b/m.test(suiteT) && /paperwar:0;campopen;[^"]*campover:true;[^"]*paperwar:1;paperseen;paperwar:0;[^"]*use:Maxwell;mxwar:1;[^"]*use:Maxwell;mxwar:0/.test(bcCase('campnews')),
            });
            ok(newsOff.length === 0,
              '⭐ HIS #10 IN THE GAME  (his 11-16: "Do number nine and ten"): the war that ended is noted by the page and the town alike; the paper prints it until a paper has seen it, and Maxwell brings it up once',
              newsOff.length ? 'off: ' + newsOff.join(' · ') : 'one record, three readers');
            /* ⭐ HIS #7 (11-16, "Sea lanes"): a front across the water, once a round. The corpus holds the rules to the page (sea
               rows, and every plan the machine makes); this holds the table and the sand to it. */
            const sandGd = rd('sand_table.gd');
            const seaOff = offOf({
              'the rules, the page\'s': /^const LANES := \[\[4,7\]\]/m.test(rd('campaign_book.gd'))
                && /for j in fronts\(id\):/.test(fnGd(crT, 'fogged')) && /for to in fronts\(from\):/.test(fnGd(crT, 'rival_plan'))
                && /if c\.sea and \(sailed or c\.siege\):/.test(fnGd(crT, 'rival_plan')) && /g\.sailed = false/.test(fnGd(crT, 'orders_expire'))
                && /return "sailed" if bool\(g\.get\("sailed", false\)\) else "sea"/.test(fnGd(crT, 'strike_of'))
                && /"lanes": B\.LANES/.test(fnGd(crT, 'map_of')) && coRows.indexOf('rows.sea.push') >= 0,
              'the table strikes across it once, and draws it': /elif R\.strike_of\(_sel, id\) == "sailed":/.test(fnGd(ctbT, '_tap'))
                && /if R\.strike_of\(_sel, id\) == "sea":\s*\n\t+g\.sailed = true/.test(fnGd(ctbT, '_tap'))
                && /for e in R\.lanes:/.test(fnGd(ctbT, '_paint_map')) && /"lanes": sea/.test(ctbT)
                && /for q in view\.get\("lanes", \[\]\):/.test(fnGd(sandGd, '_build')),
              'played': /^[^#\n]*\bcamplane\b/m.test(suiteT) && /camptap:7;camphas:say:Across the water[^"]*camptap:4;[^"]*campis:sailed:true;[^"]*camphas:say:One strike across the water a round/.test(bcCase('camplane')),
            });
            ok(seaOff.length === 0,
              '⭐ HIS #7 IN THE GAME  (his 11-16: "Then work on seven"): Sea-Board and Shogi Island strike each other across the water, once a round, as the page plays it, on the flat map and the sand',
              seaOff.length ? 'off: ' + seaOff.join(' · ') : 'the page, rule for rule, at the table and on the sand');
            /* ⭐ HIS #5 (11-16, "the generals with personality"): each general plays the map his own way and says so. The corpus
               holds every plan to the page (war_plan and rival rows, dug included); this holds the table's words to it. */
            const styleOff = offOf({
              'the plan, the page\'s': /^const STYLES := \{"openings":/m.test(rd('campaign_book.gd')) && /^const STYLE_OF := /m.test(rd('campaign_book.gd'))
                && /var opening: bool = opens > 0 and cut_off\(to\)/.test(fnGd(crT, 'rival_plan')) && /elif i < guard:/.test(fnGd(crT, 'rival_plan'))
                && /var base := int\(L\["maxAttacks"\]\) if plain else maxi\(1, int\(L\["maxAttacks"\]\) \+ int\(St\.cap\)\)/.test(fnGd(crT, 'rival_plan'))
                && /plan\["dug"\] = true/.test(fnGd(crT, 'rival_plan')) && /got\["dug"\] = plan\.dug/.test(fs.readFileSync(path.join(GD, 'tests/campaign_rules_test.gd'), 'utf8')),
              'the table says it where his way shows': /"k": "dig" if bool\(plan\.get\("dug", false\)\) and CampaignRules\.has_line\("dig", gw\) else "turn"/.test(fnGd(ctbT, '_their_turn'))
                && /"how": str\(a\.get\("how", ""\)\)/.test(fnGd(ctbT, '_their_turn'))
                && /how if how != "" and CampaignRules\.has_line\(how, /.test(fnGd(ctbT, '_pump')),
            });
            ok(styleOff.length === 0,
              '⭐ HIS #5 IN THE GAME  (his 11-16: "the generals with personality"): Maxwell goes for what is cut off, Vince rushes, Wes digs in, plan for plan as the page plays them, and each says so',
              styleOff.length ? 'off: ' + styleOff.join(' · ') : 'the page\'s generals, at the table');
            /* ⭐ HIS #2 (11-16, "Scenarios with stars"): the page's set pieces at Maxwell's table. The corpus holds each dealt
               start and every checklist to the page (scen rows); this holds the run, the stars kept and their glyphs. */
            const scenOff = offOf({
              'the rules, the page\'s': /^const SCENARIOS := \[\{"id":"ground"/m.test(rd('campaign_book.gd')) && coRows.indexOf('rows.scen.push') >= 0
                && /if str\(sc\["kind"\]\) == "take" and str\(g\.own\[at\]\) == "m" and int\(g\.get\("scen_took", 0\)\) == 0:/.test(fnGd(crT, 'scen_over'))
                && /"fog": sc\.is_empty\(\) and bool\(opts\.get\("fog", true\)\)/.test(fnGd(crT, 'new_campaign')),
              'the table runs one to its last round, and keeps your best': /if mode == "scenario":\s*\n\t+var o: Variant = R\.scen_over\(false\)/.test(fnGd(ctbT, '_check_over'))
                && /if mode == "scenario" and int\(R\.g\.round\) >= int\(CampaignRules\.scen_of\(str\(R\.g\.scen\)\)\["rounds"\]\):/.test(fnGd(ctbT, '_start_your_turn'))
                && /var best := GameState\.campaign\.bank_stars\(str\(sc\["id"\]\), n\)/.test(fnGd(ctbT, '_campaign_over'))
                && /or mode == "scenario":/.test(fnGd(ctbT, '_save')) && /"scenario"\]/.test(fnGd(cpT, 'file_campaign'))
                && /P\.bankStars\(id, n\)/.test(fnGd(cpT, 'bank_stars')) && /"stars": stars/.test(fnGd(cpT, 'to_save')),
              'its stars are drawn by a font that has them': /return Speech\.mixed_font\(\)/.test(fnGd(ctbT, '_star_font'))
                && /\(_btns\["sc%d" % i\] as Button\)\.add_theme_font_override\("font", _star_font\(\)\)/.test(fnGd(ctbT, '_scen_layout')),
              'played': /^[^#\n]*\bcampscen\b/m.test(suiteT) && /camppress:scens;campis:screen:scen;[^"]*campset:own:3:m;campcheck;[^"]*campis:scen_took:1;campset:round:3;campturn;campis:screen:result;[^"]*campis:stars:blitz:3/.test(bcCase('campscen')),
            });
            ok(scenOff.length === 0,
              '⭐ HIS #2 IN THE GAME  (his 11-16: "Do number 2 as well"): the page\'s four scenarios at Maxwell\'s table, dealt as the page deals them, run to their last round, starred by the page\'s checklist and kept',
              scenOff.length ? 'off: ' + scenOff.join(' · ') : 'the page\'s set pieces, at the table');
            /* ⭐ HIS 11-17 ("the dice don't seem important enough"): the castle that delivers, the vanguard, time following the
               armies. The corpus holds every muster's board, dInfo and clocks to the page; this holds the screen and the battle. */
            const diceOff = offOf({
              'the muster, the page\'s': /^const CLOCK_MIN := \d+/m.test(rd('campaign_book.gd')) && /^const VAN_RANK := 5/m.test(rd('campaign_book.gd'))
                && /var a_moved := apply_attacker_pos\(board, "w" if att_white else "b", a_pos, rule\)/.test(fnGd(crT, 'muster_battle'))
                && /var d_info := apply_defender_pos\(board, "b" if att_white else "w", d_pos, rule\)/.test(fnGd(crT, 'muster_battle'))
                && /var clocks := battle_clocks\(material\(board,/.test(fnGd(crT, 'muster_battle'))
                && /elif rule != "pieces":\s*\n\t+out\.given \+= 1/.test(fnGd(crT, 'apply_defender_pos'))
                && /clear_file\(b, side, g_sq\)/.test(fnGd(crT, 'apply_defender_pos')) && !/push_pawns/.test(crT) && !/flats/.test(fnGd(ctbT, '_pos_verdict'))
                && /clocks: P\.clocks/.test(coRows) && /"clocks": P\.clocks \}/.test(fs.readFileSync(path.join(GD, 'tests/campaign_rules_test.gd'), 'utf8'))
                && /rows\.pos\.push\(/.test(coRows),
              'the words are the board\'s, CASTLED! large and gold, the defender\'s (his 11-23)': /if bool\(p\.d_info\.castled\):\s*\n\t+return CASTLED \+ SEP \+ _castle_words\(p\.d_info, ""\)/.test(fnGd(ctbT, '_pos_verdict'))
                && /_castled_at = Vector2\(dx \+ half \* 0\.5, y \+ _castled_px \* 0\.65\)/.test(fnGd(ctbT, '_roll_layout'))
                && !/three pawns"|TUCKS IN|FULL CASTLE/.test(fnGd(ctbT, '_pos_verdict'))
                && /_art\.draw_string\(bf, at, CASTLED, HORIZONTAL_ALIGNMENT_LEFT, -1, bs, GOLD/.test(fnGd(ctbT, '_paint_roll'))
                && /var bs := int\(_castled_px \* sc\)/.test(fnGd(ctbT, '_paint_roll')) && /^const CASTLED_PX := 24\.0/m.test(ctbT)
                && /\.rollrow \.vline\.castled > b \{ font-size: 24px;/.test(mlT),
              'the dice spin on the roll screen': /_art\.draw_set_transform\(rect\.get_center\(\)[^\n]*turn \* TAU \* 2\.0/.test(fnGd(ctbT, '_paint_roll'))
                && /^const ROLL_BEAT := 0\.64/m.test(ctbT) && !/randi\(\)/.test(fnGd(ctbT, '_paint_roll')),
              'the battle runs on the clocks the armies bought': /"clocks": p\.clocks,/.test(fnGd(ctbT, '_start_battle'))
                && /var att_s := float\(ck\.get\("att", CB\.CLOCK_ATT\)\)/.test(fnGd(cbT, '_start'))
                && /time %ds to %ds/.test(fnGd(ctbT, '_roll_layout')),
              'played': /^[^#\n]*\bcampcastled\b/m.test(suiteT) && /campremuster:castled;[^"]*campuntil:roll:5:900;campis:castled:true;[^"]*camphas:pos:\| CASTLED!;campis:posside:def;camphas:tally:time ;camppress:tobattle;[^"]*battleis:bought:true/.test(bcCase('campcastled')),
            });
            ok(diceOff.length === 0,
              '⭐ HIS 11-17 IN THE GAME  ("the dice don\'t seem important enough"): a 7 or better always castles and an 8 brings the rook and three pawns, the attacker\'s pawns start halfway up with a vanguard the die gives, thirty seconds shared by the armies, the dice spinning on the roll screen and CASTLED! lit in large gold letters',
              diceOff.length ? 'off: ' + diceOff.join(' · ') : 'the page\'s muster and its words, at the table');
            /* ⭐ HIS 11-18: his pawn bows in defeat (pieces3d/P.glb, rigged, from Desktop/Blender_Laptop), and the defender's mate
               takes prisoners and reads ROUTED! (his #2, #7). The corpus holds the prisoners to the page; this holds the rest. */
            const b3Txt = rd('board3d.gd'), ctTxt = rd('chess_table.gd'), gp3 = fs.readFileSync(path.join(GD, 'tests/gen_pieces3d.js'), 'utf8');
            const pawnGlb = path.join(GD, 'pieces3d', 'P.glb');
            const pawnBuf = fs.existsSync(pawnGlb) ? fs.readFileSync(pawnGlb) : null;
            const pawnJ = pawnBuf ? JSON.parse(pawnBuf.slice(20, 20 + pawnBuf.readUInt32LE(12)).toString()) : {};
            const bowOff = offOf({
              'his pawn, rigged, bowing': (pawnJ.skins || []).length === 1 && (pawnJ.animations || []).length === 1
                && fs.existsSync(pawnGlb + '.import') && !fs.existsSync(path.join(GD, 'pieces3d', 'wP.glb'))
                && /const LAPTOP = process\.env\.LAPTOP_DIR \|\| 'C:\/Users\/Nate\/Desktop\/Blender_Laptop';/.test(gp3)
                /* ⛑ his saves ship only once he OKs them, by name (11-25: "I made a queen but don't add it yet"; 11-27 Queen3,
                   "it's ready"; 11-30 King6, "for the whole site"; 12-02 "King7 at 1.65 and Queen") */
                && /const APPROVED = \{ P: 'pawn4', B: 'bishop2', N: 'knight3', R: 'rook1', Q: 'Queen4', K: 'King7' \};/.test(gp3)
                && /const f = APPROVED\[L\] \? path\.join\(LAPTOP, APPROVED\[L\] \+ '\.blend'\) : null;/.test(gp3)
                && /turn: TURN\[L\] \|\| 0/.test(gp3) && /const TURN = \{ P: -90, N: 90 \};/.test(gp3),
              /* ⭐ HIS 11-24: his bishop and knight, made as his pawn is, one file for both sides in the board's two materials */
              'his bishop and knight, one each for both sides': ['B', 'N'].every((L) => fs.existsSync(path.join(GD, 'pieces3d', L + '.glb.import')))
                && !['wB', 'bB', 'wN', 'bN'].some((c) => fs.existsSync(path.join(GD, 'pieces3d', c + '.glb')))
                && /const WORD = \{ K: 'king', Q: 'queen', B: 'bishop', N: 'knight', R: 'rook', P: 'pawn' \};/.test(gp3)
                && /_skins\[color\] = lit\(\(LIGHT if color == "w" else DARK\)\.linear_to_srgb\(\), 0\.5\)/.test(fnGd(b3Txt, '_skin'))
                && /m\.cull_mode = BaseMaterial3D\.CULL_DISABLED/.test(fnGd(b3Txt, 'lit')),
              /* ⭐ HIS 11-24 SIZE REVIEW ("now is a good time to set a standard"): the pieces keep their detail levels (without them
                 the 3D board measured 0.7 ms a frame slower) but not the shadow copies (no cost, measured); a prop drawn once
                 into a picture keeps neither; the 2D pieces are stored at 256px here (drawn ≤ ~157px at 1080p) */
              'his size review': (() => {
                const imp = (f) => (fs.existsSync(path.join(GD, f + '.import')) ? fs.readFileSync(path.join(GD, f + '.import'), 'utf8') : '');
                const has = (f, k, v) => new RegExp('^' + k + '=' + v + '$', 'm').test(imp(f));
                return fs.readdirSync(path.join(GD, 'pieces3d')).filter((f) => f.endsWith('.glb'))
                  .every((f) => has('pieces3d/' + f, 'meshes/generate_lods', 'true') && has('pieces3d/' + f, 'meshes/create_shadow_meshes', 'false'))
                  && ['art/checker.glb', 'art/fridge.glb', 'art/rug.glb'].every((f) => has(f, 'meshes/generate_lods', 'false') && has(f, 'meshes/create_shadow_meshes', 'false'))
                  && fs.readdirSync(path.join(GD, 'pieces')).filter((f) => f.endsWith('.png'))
                    .every((f) => has('pieces/' + f, 'process/size_limit', '256') && has('pieces/' + f, 'mipmaps/generate', 'true'))
                  /* …and the two sheets baked off nate.glb are stored lossy (his "yes on 5", seen side by side): 226 → 81 KB, 47 → 19 KB */
                  && ['art/people_idle.png', 'art/people_front.png'].every((f) => has(f, 'compress/mode', '1'));
              })(),
              'the board bows the side that lost': /func bow\(color: String, calm := false\) -> void:/.test(b3Txt)
                && /ap\.play\(ap\.get_animation_list\(\)\[0\]\)/.test(fnGd(b3Txt, 'bow')) && /ap\.stop\(\)/.test(fnGd(b3Txt, 'unbow'))
                && /_bow_t -= dt/.test(fnGd(b3Txt, 'step'))
                && /_b3\.bow\("b" if res == "1-0" else \("w" if res == "0-1" else ""\), TableFX\.calm\(\)\)/.test(fnGd(ctTxt, '_end'))
                && /_b3\.unbow\(\)/.test(fnGd(ctTxt, '_start')) && /_b3\.bow\(lost, TableFX\.calm\(\)\)/.test(fnGd(cbT, '_battle_over')),
              'prisoners and ROUTED!': /var taken := int\(ceil\(\(a_ranks - 1\) \/ 2\.0\)\) if bool\(k\.get\("mated", false\)\) else 0/.test(fnGd(crT, '_resolve_ground'))
                && /if routed:\s*\n\t+word = "ROUTED!"\s*\n\t+cls = "routed"/.test(fnGd(ctbT, '_on_battle_end'))
                && /"mated": routed/.test(fnGd(ctbT, '_on_battle_end'))
                && /rl\.add_theme_color_override\("font_color", ROUTED_GOLD\)/.test(fnGd(cbT, '_layout')),
              'played': ['tablebow', 'tablewin', 'camprouted'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /tablebtn:resign;tablebtn:resign;wait:10;tableis:bowed:w/.test(bcCase('tablebow'))
                && /tablemove:a1a8;wait:12;tableis:result:1-0;tableis:bowed:b/.test(bcCase('tablewin'))
                && /campend:won-mate;wait:12;battleis:card:ROUTED!;tableis:bowed:b;[^"]*campis:prisoners:true/.test(bcCase('camprouted')),
            });
            ok(bowOff.length === 0,
              '⭐ HIS 11-18 IN THE GAME  (his "a good pawn that can also bow in defeat", and "let\'s do 2 and 7"): his rigged pawn from the laptop folder is every board\'s pawn and the side that lost bows, at the tables and in a Campaign battle; a defender who mates the attacker takes half that marched prisoner and the card reads ROUTED! in gold',
              bowOff.length ? 'off: ' + bowOff.join(' · ') : 'his pawn, bowing, and the defender\'s mate rewarded');
            /* ⭐ HIS 11-18 (part 2): NUMBER OF OPPONENTS — six generals to pick, their ways at the map and their pace at the board,
               the Flats fifteen each. The corpus holds who commands which side, every general's plan and every pause to the
               page (rows foe, fplan, pause); this holds the book, the table, the battle, the save and the news to it. */
            const mjFoes = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/marchland.json'), 'utf8'));
            const bookF = rd('campaign_book.gd'), stCamp = rd('state_campaign.gd'), paperF = rd('paper.gd'), mxF = rd('maxwell.gd');
            const crTest = fs.readFileSync(path.join(GD, 'tests/campaign_rules_test.gd'), 'utf8');
            const foesOff = offOf({
              'the six, their ways and their pace, the page\'s': bookF.indexOf('const FOES := ' + JSON.stringify(mjFoes.foes)) >= 0
                && bookF.indexOf('const TEMPO := ' + JSON.stringify(mjFoes.battle.tempo.ways)) >= 0
                && new RegExp('^const ADAPT_BY := ' + mjFoes.styles.adaptBy + '$', 'm').test(bookF)
                && new RegExp('^const EG_SCALE := ' + Number(mjFoes.rules.egScale).toFixed(2) + '$', 'm').test(bookF)
                && mjFoes.foes.length === 6 && mjFoes.foes.map((f) => f.word).join() === 'Strategic,Aggressive,Defensive,Adaptive,Cunning,Relentless',
              'whoever you pick commands, seat by seat': /func who_of\(side: String, w: Dictionary = \{\}\) -> String:/.test(crT)
                && /var f := foe_of\(who_of\(s\)\)/.test(fnGd(crT, 'general_of')) && /across\.append\(who_of\(str\(s\)\)\)/.test(fnGd(crT, 'muster_generals'))
                && /else seat_foes\(mode\),/.test(fnGd(crT, 'new_campaign')) && /"foes": \(g\.get\("foes", \[\]\) as Array\)\.duplicate\(\)/.test(fnGd(crT, 'war_begin'))
                && !/CampaignRules\.general_of\(/.test(ctbT) && /R\.who_of\(str\(t\.s\), w\)/.test(fnGd(ctbT, '_war_frames')),
              'each their own way at the map': /var way := adapt_of\(side\) if style_of\(side\) == "adapt" else style_of\(side\)/.test(fnGd(crT, 'rival_plan'))
                && /if St\.has\("few"\) and \(g\.sides as Array\)\.size\(\) < 4:/.test(fnGd(crT, 'rival_plan'))
                && /var parts: bool = splits > 0 and splits_off\(to\)/.test(fnGd(crT, 'rival_plan'))
                && /who_of\("t"\) == str\(B\.RIVAL\["who"\]\)/.test(fnGd(crT, 'rival_plan'))
                && /return "rush" if mine <= most - int\(B\.ADAPT_BY\)/.test(fnGd(crT, 'adapt_of')),
              'the Flats fifteen each': /if rule == "endgame":\s*\n\t+return \{ "att": int\(B\.CLOCK_ATT\) \* k, "def": int\(B\.CLOCK_DEF\) \* k \}/.test(fnGd(crT, 'battle_clocks'))
                && /var clocks := battle_clocks\(material\(board, "w" if att_white else "b"\), material\(board, "b" if att_white else "w"\), rule, clock_scale\(\)\)/.test(fnGd(crT, 'muster_battle')),
              'a person\'s pace at the board': /static func ai_pause\(way: String, level: String, left: float, yours: float, r: Array\) -> float:/.test(crT)
                && /_hold_ms = 1000\.0 \* CampaignRules\.ai_pause\(_way, _diff, float\(left\[S\.turn\]\) \/ 1000\.0, _yours,/.test(fnGd(cbT, '_their_turn'))
                && /var budget := mini\(int\(L\.get\("paceMs", 1500\)\), int\(_hold_ms\)\)/.test(fnGd(cbT, '_their_turn'))
                && /_yours = maxf\(0\.0, \(float\(_turn_start\[mover\]\) - float\(left\[mover\]\)\) \/ 1000\.0\)/.test(fnGd(cbT, '_apply'))
                && /"way": R\.style_of\(dfd if p\.player_attacks else att\), "diff": str\(R\.g\.diff\),/.test(fnGd(ctbT, '_start_battle')),
              'their own screen, and Begin is for that many': /enum \{ HOME, HOW, MAP, ROLL, RESULT, PASS, ORDERS, WAR, SCEN, FOES, CHAPTER \}/.test(ctbT)
                && /"Number of opponents  ·  %d" % p\.size\(\)/.test(fnGd(ctbT, '_home_layout')) && /_start_mode\(_foes_mode\(\)\)/.test(fnGd(ctbT, '_press'))
                && /var o := GameState\.campaign\.saved\(_foes_mode\(\)\)/.test(fnGd(ctbT, '_press'))
                && !/"Three players"|"Four players"/.test(ctbT) && /"Three at most\. Tap one to let them go\."/.test(fnGd(ctbT, '_pick_foe'))
                && /if m in \["solo", "three", "four"\]:\s*\n\t+opts\["foes"\] = _picked\(\)/.test(fnGd(ctbT, '_start_mode'))
                && /"foes": foes/.test(fnGd(stCamp, 'to_save')),
              'his file is about him, and the news names who you fought': /str\(f\[0\]\) != str\(CampaignRules\.B\.RIVAL\["who"\]\)/.test(fnGd(stCamp, 'file_campaign'))
                && /"foes": \(w\.get\("foes", \[\]\) as Array\)\.duplicate\(\)/.test(fnGd(stCamp, 'note_war'))
                && /"won": "\{you\} took the whole map from \{foe\}/.test(paperF) && /\.replace\("\{foe\}", /.test(fnGd(paperF, 'war_words'))
                && /if not f\.is_empty\(\) and not f\.has\(who\):/.test(fnGd(mxF, 'remembers')),
              'held to the page': /rows\.foe\.push\(/.test(coRows) && /rows\.fplan\.push\(/.test(coRows) && /rows\.pause\.push\(/.test(coRows)
                && /for c in rows\.get\("foe", \[\]\):/.test(crTest) && /for c in rows\.get\("fplan", \[\]\):/.test(crTest)
                && /for c in rows\.get\("pause", \[\]\):/.test(crTest),
              'played': /^[^#\n]*\bcampfoes\b/m.test(suiteT)
                && /campfoe:Vince;campis:btnoff:foeback:false;campfoe:Wes;campfoe:Maxwell;campis:picked:Vince,Wes,Maxwell;campfoe:Auston;campis:picked:Vince,Wes,Maxwell;/.test(bcCase('campfoes'))
                && /camppress:go;campis:mode:four;campis:foes:Wes,Auston,Puzzle Champ;/.test(bcCase('campfoes'))
                && /seatis:Vince;tableis:_way:rush;tableis:_diff:medium;/.test(bcCase('campfoes')),
            });
            ok(foesOff.length === 0,
              '⭐ HIS 11-18 IN THE GAME  ("put number of players on a second screen and call it number of opponents… Think of like six of them"): Number of Opponents at Maxwell\'s table, six generals a face and a word each, picked into Red, Blue and Violet, each playing the map their own way and thinking at the board at their own pace; the Flats fifteen each; his file and the town\'s news about whoever you fought',
              foesOff.length ? 'off: ' + foesOff.join(' · ') : 'the page\'s generals, picked, at the table');
            /* ⭐ HIS 11-18 (part 3): THE ODDS BAR. The corpus holds every number to the page (rows odds); this holds the screen. */
            const oddsOff = offOf({
              'the page\'s odds, off the measured tables': /static func odds_of\(p: Dictionary\) -> float:/.test(crT)
                && /var at := \(float\(gap\) - float\(T\.lo\) - \(float\(T\.bin\) - 1\.0\) \/ 2\.0\) \/ float\(T\.bin\)/.test(fnGd(crT, 'odds_of'))
                && /return clampf\(lo \+ \(hi - lo\) \* \(at - float\(k\)\), 0\.01, 0\.99\)/.test(fnGd(crT, 'odds_of')),
              'on the roll screen once the dice land, swinging from even as the page\'s': /_odds_box = Rect2\(x, y, w, ODDS_H \* k\)/.test(fnGd(ctbT, '_roll_layout'))
                && /var oa := roundi\(CampaignRules\.odds_of\(p\) \* 100\.0\)/.test(fnGd(ctbT, '_paint_roll'))
                && /var share := lerpf\(0\.5, float\(oa\) \/ 100\.0, 1\.0 - pow\(1\.0 - ot, 3\.0\)\)/.test(fnGd(ctbT, '_paint_roll'))
                && /^const ODDS_SWING := 0\.7/m.test(ctbT) && /\.obar i \{[^}]*transition: width \.7s/.test(mlT)
                && /_odds_t = 0\.0/.test(fnGd(ctbT, '_finish_roll')) && /_odds_t = -1\.0/.test(fnGd(ctbT, '_begin_battle')),
              'held to the page': /rows\.odds\.push\(/.test(coRows) && /for c in rows\.get\("odds", \[\]\):/.test(crTest),
              'played': /campis:oddsshown:false;camppress:tobattle;wait:4;campis:oddsshown:true;/.test(bcCase('campfoes')),
            });
            ok(oddsOff.length === 0,
              '⭐ HIS 11-18 IN THE GAME  ("There should be a chance-to-succeed bar, like an eval bar, after the dice is rolled so it is more clear who has the advantage"): once the dice land at Maxwell\'s table, the attacker\'s chance from the left in its color, the defender\'s from the right, off the page\'s measured odds, swinging from even',
              oddsOff.length ? 'off: ' + oddsOff.join(' · ') : 'the page\'s odds, at the table');
            /* ⭐ HIS 11-18 (part 4): THE ROLL, PIECE BY PIECE, AND HOW EACH SIDE STANDS. The corpus holds the boards, the pairing and
               the ratings to the page (rows rollb); this holds the screen and its timings to the page's. */
            const mjS = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/marchland.json'), 'utf8'));
            const crTest2 = fs.readFileSync(path.join(GD, 'tests/campaign_rules_test.gd'), 'utf8');
            const rollOff = offOf({
              'the page\'s boards, pairing and ratings': /static func roll_boards\(p: Dictionary\) -> Array:/.test(crT)
                && /static func board_moves\(a: PackedStringArray, b: PackedStringArray\) -> Dictionary:/.test(crT)
                && /static func stand_of\(p: Dictionary, att: bool, stage: String\) -> Dictionary:/.test(crT) && /static func pos_score\(/.test(crT)
                && rd('campaign_book.gd').indexOf('const STAND := ' + JSON.stringify(mjS.stand)) >= 0,
              'a side at a time, as each die lands': /if _roll == 1:\s*\n\t+_rb_to\(0\)\s*\n\t+_set_stand\(true, "mat", _rb\[0\]\)/.test(ctbT)
                && /if _roll == 2:\s*\n\t+_verdict\[0\] = _mat_verdict\(\)\s*\n\t+_rb_to\(1\)\s*\n\t+_set_stand\(false, "mat", _rb\[1\]\)/.test(ctbT)
                && /if _roll == 3:\s*\n\t+_rb_to\(2\)\s*\n\t+_set_stand\(true, "pos", _rb\[2\]\)/.test(ctbT)
                && /_rb_to\(3, not natural\)/.test(fnGd(ctbT, '_finish_roll')) && /_rb = CampaignRules\.roll_boards\(pend\)/.test(fnGd(ctbT, '_begin_battle')),
              'the board never moves: every line keeps its room from the first die': /\(_labels\["vmat"\] as Label\)\.visible = _roll >= 2/.test(fnGd(ctbT, '_roll_layout'))
                && /\(_labels\["vposa"\] as Label\)\.visible = _roll >= 3/.test(fnGd(ctbT, '_roll_layout'))
                && /\(_labels\["vposd"\] as Label\)\.visible = _roll >= 4/.test(fnGd(ctbT, '_roll_layout')) && /y \+= ODDS_H \* k \+ 8\.0 \* k/.test(fnGd(ctbT, '_roll_layout'))
                && /\.vline\.pending \{ visibility: hidden; \}/.test(mlT) && /\.odds\.on \{ visibility: visible; \}/.test(mlT),
              'its motion, the page\'s': /^const RB_SLIDE := 0\.38/m.test(ctbT) && /#pmen \.pc \{ transition-duration: \.38s; \}/.test(mlT)
                && /^const RB_DROP := 0\.3\b/m.test(ctbT) && /animation: pdrop \.3s/.test(mlT) && /^const RB_STAGGER := 0\.04/m.test(ctbT) && /\(n \* 40\) \+ 'ms'/.test(mlT)
                && /^const RB_FADE := 0\.26/m.test(ctbT) && /animation: pleave \.26s/.test(mlT)
                && /^const STAND_SETTLE := 0\.9/m.test(ctbT) && /transition: color \.9s ease;/.test(mlT),
              'held to the page': /rows\.rollb\.push\(/.test(coRows) && /for c in rows\.get\("rollb", \[\]\):/.test(crTest2),
              'played': ['camproll', 'camprollphone'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /campis:shown:0\+0;campmark;campuntil:roll:1:600;[^"]*campis:shownside:att;[^"]*campis:shownside:both;campsame;[^"]*campis:shownfinal:true;[^"]*campsame/.test(bcCase('camproll')),
            });
            ok(rollOff.length === 0,
              '⭐ HIS 11-18 IN THE GAME  ("after each dice roll, the pieces get put on the board. One side at a time ... a progressively-green-text message ... for the attacker ... Do the same for the defender"): at Maxwell\'s table the board is up from the first die, each side\'s men go on as its dice land, and each side\'s line under its name settles from gray to green, the page\'s boards, ratings and timings',
              rollOff.length ? 'off: ' + rollOff.join(' · ') : 'the page\'s roll, piece by piece, at the table');
            /* ⭐ HIS 11-18: WHAT COMES TO YOU IN THE MEDITATION SPACE. His numbers, his words' file, the Journal's next step. */
            const spT = rd('space.gd'), jrT2 = rd('journal.gd');
            const medPath = path.join(GD, 'people/lines/meditation.txt');
            const medT = fs.existsSync(medPath) ? fs.readFileSync(medPath, 'utf8').replace(/\r/g, '') : '';
            const museOff = offOf({
              'his numbers': /^const MUSE_GAPS := \[30\.0, 30\.0, 25\.0, 21\.0, 18\.0, 16\.0\]/m.test(spT) && /^const MUSE_JITTER := 2\.0/m.test(spT)
                && /^const MUSE_LAST := 15\.0/m.test(spT) && /^const MUSE_LAST_JITTER := 4\.0/m.test(spT)
                && /return float\(MUSE_GAPS\[n\]\) \+ \(r \* 2\.0 - 1\.0\) \* MUSE_JITTER/.test(fnGd(spT, 'muse_gap')),
              'a calm thought, then an idea, in turn, his words in their own file': ['calm', 'next', 'assembly', 'campaign_stars', 'dogs']
                .every((h) => new RegExp('^\\[' + h + '\\]\\s*\\n[^\\[#\\s]', 'm').test(medT)) && /if _muse_n % 2 == 1:/.test(fnGd(spT, '_muse_next'))
                && /Lines\.list\("meditation", "calm"\)/.test(fnGd(spT, '_muse_next')),
              'an idea is only ever true, the Journal\'s next step first': /var nx := TownJournal\._next_step\(\)/.test(fnGd(spT, 'ideas'))
                && /static func _next_step\(\) -> String:/.test(jrT2) && /if have > 0 and have < all:/.test(fnGd(spT, 'ideas')),
              'still under the Journal or a conversation, and still for reduced motion': /if _muse == null or _leaving or _in_cover\(\):/.test(fnGd(spT, '_muse_step'))
                && /if TableFX\.calm\(\):/.test(fnGd(spT, '_muse_step')),
              'played': /^[^#\n]*\bspacemuse\b/m.test(suiteT)
                && /musegap:0:0\.5:30\.00;[^"]*musegap:6:0:11\.00;[^"]*musenow;museis:n:1;[^"]*musehas:When you land: ;musejournal;[^"]*journal;musehold/.test(bcCase('spacemuse')),
            });
            ok(museOff.length === 0,
              '⭐ HIS 11-18 IN THE GAME  ("in the meditation space ... add positive messages after 30 seconds, then after 30 more seconds, then again after 25 more seconds, then again after 21 seconds ... until 15 seconds, then randomize the time delay by 4 seconds"): a calm thought and then an idea from the Journal, in turn, on his schedule, give or take 2 seconds and then 4',
              museOff.length ? 'off: ' + museOff.join(' · ') : 'his schedule, his words, the Journal\'s ideas');
            /* ⭐ HIS 11-19: PLAY, TWO PLAYERS OFF THE MENU, MAXWELL LET GO. The page and the table, held to each other. */
            const bookT = rd('campaign_book.gd');
            const playOff = offOf({
              'Play, in the page\'s gold, and the pad lands on it': /"Play  ·  round %d%s  ·  %d of %d held"/.test(fnGd(ctbT, '_home_layout'))
                && /_btn\("go", "Tap again to start over" if _armed == "go" else "Play",/.test(fnGd(ctbT, '_home_layout')) && /_primary\(_btns\["go"\], play == _btns\["go"\]/.test(fnGd(ctbT, '_home_layout'))
                && /_focus = maxi\(0, _home_focus\(\)\.find\(_play_btn\(\)\)\)/.test(fnGd(ctbT, '_show'))
                && /r\.textContent = 'Play · round '/.test(mlT) && /g\.textContent = 'Play';/.test(mlT),
              'the pad\'s place lit once the buttons are placed': /var list := _home_focus\(\)\s*\n\tif _focus > 0 and _focus < list\.size\(\):/.test(fnGd(ctbT, '_home_layout'))
                && !/focus\.find\(_btns\[/.test(fnGd(ctbT, '_home_layout')),
              'Two players off the menu, the mode whole': !/_btn\("two"/.test(fnGd(ctbT, '_home_layout')) && !/"Two players/.test(ctbT) && !/"two"/.test(fnGd(ctbT, '_home_focus'))
                && !/id="two"/.test(mlT) && !/<b>Two players:<\/b>/.test(mlT) && !/Two players:/.test(bookT)
                && /if not o\.is_empty\(\) and \(m == "two" or \(m == "daily"/.test(fnGd(ctbT, '_start_mode')),
              'Maxwell can be let go; Done waits for one; none is never kept': /if at >= 0:\s*\n\t+_foes_pick\.remove_at\(at\)/.test(fnGd(ctbT, '_pick_foe'))
                && /if not _foes_pick\.is_empty\(\):\s*\n\t+GameState\.campaign\.foes = _foes_pick\.duplicate\(\)/.test(fnGd(ctbT, '_pick_foe'))
                && /\(_btns\["foeback"\] as Button\)\.disabled = p\.is_empty\(\)/.test(fnGd(ctbT, '_foes_layout'))
                && /"foeback":\s*\n\t+if _foes_pick\.is_empty\(\):\s*\n\t+return/.test(fnGd(ctbT, '_press'))
                && /if \(at >= 0\) picked\.splice\(at, 1\);/.test(mlT) && /if \(picked\.length\) \{ try \{ localStorage\.setItem\(FOES_KEY/.test(mlT)
                && /\$\('foe-done'\)\.disabled = !n;/.test(mlT),
              'played': /campfoe:Maxwell;campis:picked:;campis:label:foesay:Pick at least one\.;campis:btnoff:foeback:true;campis:kept:Maxwell;/.test(bcCase('campfoes'))
                && /campis:btn:go:Play;campis:btn:two:;campis:homefocus:go;campis:gold:go:true;/.test(bcCase('campfoes'))
                && /camphas:btn:resume:Play  ·  round 2  ·  ;campis:homefocus:resume;campis:gold:resume:true;campis:gold:go:false;/.test(bcCase('campaign'))
                && /campis:btn:two:;campmode:two;campis:mode:two;/.test(bcCase('camptwo')),
            });
            ok(playOff.length === 0,
              '⭐ HIS 11-19 IN THE GAME  ("The number of players on the bottom right should be removed, and there should be a PLAY button. You should be able to unselect Maxwell in the opponent select stage as well"): at Maxwell\'s table Play wears the page\'s gold and the pad lands on it, Two players is off the menu, and Maxwell alone can be let go while Done waits for somebody',
              playOff.length ? 'off: ' + playOff.join(' · ') : 'the page\'s Play and opponents, at the table');
            /* ⭐ HIS 11-19 (part 2): THE FIRST CAMPAIGN GONE, RESIGN ON THE MAP, THE MENU'S RESETS, THE HOW CUT */
            const spT3 = rd('space.gd'), medT3 = fs.readFileSync(path.join(GD, 'people/lines/meditation.txt'), 'utf8');
            const bookT3 = rd('campaign_book.gd');
            const part2Off = offOf({
              'the first campaign gone, at the table and everywhere it reached': !/mode == "first"|^\t\t"first":\s*$|_teach|first_plan|first_done|B\.FIRST|teach_/m.test(ctbT)
                && !/first_plan|B\.FIRST|mode == "first"|use_mode\("first"/.test(crT) && !/first_done/.test(cpT) && !/const FIRST :=|teach_/.test(bookT3)
                && !/campaign_first/.test(spT3 + medT3) && !/\bcampfirst\b/.test(suiteT) && !/First campaign/.test(bookT3)
                && !/id="first"|FIRST_MAP|teachNow|firstPlan/.test(mlT),
              'Resign on the map, your own turn, asked twice; R and Y too': /if g\.phase != "theirs":\s*\n\t\trow\.append\(\["resign", \("Sure\?" if _armed == "resign" else "Resign"\)/.test(fnGd(ctbT, '_map_layout'))
                && /"resign":\s*\n\t+if str\(R\.g\.get\("phase", ""\)\) == "theirs" or not bool\(R\.g\.get\("started", false\)\):\s*\n\t+return\s*\n\t+if _armed != "resign":/.test(fnGd(ctbT, '_press'))
                && /elif \(k != null and k\.keycode == KEY_R\) or Pad\.hit\(event, Pad\.TOP\):\s*\n\t+_press\("resign"\)/.test(fnGd(ctbT, '_take'))
                && /_campaign_over\(null if mode == "daily" else \(str\(R\.g\.side\) != "m" if mode == "two" else false\)\)/.test(fnGd(ctbT, '_resign'))
                && /if mode == "daily" and quit:\s*\n\t\tv = "DAILY %s  ·  RESIGNED" % str\(g\.day\)\s*\n\t\trs = "Nothing filed: your best today stands\."/.test(fnGd(ctbT, '_campaign_over'))
                && /\$\('map-resign'\)\.hidden = p === 'theirs';/.test(mlT) && /campaignOver\(G\.mode === 'daily' \? null : G\.mode === 'two' \? G\.side !== 'm' : false\);/.test(mlT),
              'the resets, beside what they clear, only when there is something to clear': /_btn\("rgame", "Sure\?" if _armed == "rgame" else "Reset", Vector2\(x \+ w - rw, y\)/.test(fnGd(ctbT, '_home_layout'))
                && /if on_d:\s*\n\t\t_btn\("rdaily",/.test(fnGd(ctbT, '_home_layout')) && /if games > 0:/.test(fnGd(ctbT, '_home_layout')) && /if not _opts_usual\(\):/.test(fnGd(ctbT, '_home_layout'))
                && /"rgame":\s*\n\t+GameState\.campaign\.drop\(_foes_mode\(\)\)\s*\n\t+"rdaily":\s*\n\t+GameState\.campaign\.drop\("daily"\)\s*\n\t+"rfile":\s*\n\t+GameState\.campaign\.file = \{\}/.test(fnGd(ctbT, '_reset'))
                && /return level == "medium" and GameState\.campaign\.fog and GameState\.campaign\.cards and GameState\.campaign\.dog == "" and/.test(fnGd(ctbT, '_opts_usual'))
                && /\$\('reset-game'\)\.hidden = !o;/.test(mlT) && /\$\('reset-daily'\)\.hidden = !\(d && d\.day === today\);/.test(mlT) && /\$\('opts-row'\)\.hidden = optsUsual\(\);/.test(mlT),
              'the How, cut to five lines (his 11-23), and the game\'s is the page\'s': /<b>5\. Fog of War:<\/b> you see enemy troops only where they border your holdings\./.test(mlT)
                && /const HOW := "1\. Take every holding\.\\n2\. Your round: deploy, attack up to three times, fortify\.\\n3\. Dice buy both armies; a game of chess decides each battle\.\\n4\. Run out of time and you lose the battle\.\\n5\. Fog of War: you see enemy troops only where they border your holdings\."/.test(bookT3)
                && /"fognote", "Fog hides enemy troops beyond your borders\." if GameState\.campaign\.fog else "No fog: every army is in view\."/.test(fnGd(ctbT, '_home_layout')),
              'played': ['campresign', 'campresets', 'campresetsphone'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /camppress:resign;campis:btn:resign:Sure\?;campis:screen:map;campis:saved:solo:true;[^"]*camppress:resign;campis:screen:result;campis:label:verdict:THE CAMPAIGN IS LOST;campis:label:rsay:You resigned in round 1\.;campis:saved:solo:false;campis:file:lost:1;/.test(bcCase('campresign'))
                && /campset:phase:theirs;campis:btn:resign:;/.test(bcCase('campresign')) && /key:r:6;campis:btn:resign:Sure\?;key:r:6;campis:screen:result;/.test(bcCase('campresign'))
                && /joy:y;camphas:btn:resign:Sure\?;joy:y;campis:screen:result;camphas:label:verdict:RESIGNED;/.test(bcCase('campresign'))
                && /campis:btn:rgame:Reset;campis:btn:rdaily:Reset;campis:btn:rfile:Reset;campis:btn:ropts:Reset;[^"]*campis:homefits:true;/.test(bcCase('campresets'))
                && /camppress:rgame;campis:btn:rgame:Sure\?;campis:saved:solo:true;camppress:rgame;campis:saved:solo:false;/.test(bcCase('campresets'))
                && /campis:homefits:true/.test(bcCase('campresetsphone')),
            });
            ok(part2Off.length === 0,
              '⭐ HIS 11-19 (PART 2) IN THE GAME  ("Take out First Campaign completely ... Make sure there is a way to resign the game on the map screen, and applicable resets on the menu screen"): no first campaign anywhere it reached; Resign in the map\'s row on your own turn, asked twice (R, Y); a Reset to the right of a game in progress, today\'s Daily, Maxwell\'s file and the options, each only when there is something to reset',
              part2Off.length ? 'off: ' + part2Off.join(' · ') : 'the page\'s Resign and resets, at the table');
            /* ⭐ HIS 11-20: A COLOR A WORD ON THE ROLL ("keep Good Position in green, put Fair in yellow, etc."), AND THE
               CLOSE-UPS HALVED ("the zoom-in effect is way too strong: scale it back by 50%") */
            const mjC = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/marchland.json'), 'utf8'));
            const ctT20 = rd('chess_table.gd'), b3js = fs.readFileSync(path.join(ROOT, 'assets/js/pjcc-board3d.js'), 'utf8');
            const cutsOf = (src, q) => ['capture', 'check', 'mate'].map((k) => {
              const m = new RegExp(q + k + q + ': \\{ ' + q + 'secs' + q + ': [\\d.]+, ' + q + 'zoom' + q + ': ([\\d.]+), ' + q + 'push' + q + ': ([\\d.]+),').exec(src);
              return m ? Number(m[1]) + '/' + Number(m[2]) : '?'; }).join(' ');
            const c20Off = offOf({
              'the page\'s five colors, one a word': JSON.stringify(mjC.stand.cols) === '[[255,107,94],[255,157,77],[255,214,106],[107,255,184],[61,255,122]]'
                && rd('campaign_book.gd').indexOf('const STAND := ' + JSON.stringify(mjC.stand)) >= 0
                && /var c: Array = B\.STAND\["cols"\]\[CampaignRules\.stand_band\(float\(st\.score\)\)\]/.test(fnGd(ctbT, '_stand_col'))
                && /return mini\(n - 1, int\(floor\(score \* n\)\)\)/.test(fnGd(crT, 'stand_band')) && /B\.STAND\["words"\]\[stand_band\(score\)\]/.test(fnGd(crT, 'stand_of')),
              'every close-up half as far, half again (11-23) and a third less (11-24), the page\'s and the table\'s alike': cutsOf(ctT20, '"') === '1.025125/1.05234375 1.03685/1.0879375 1.067/1.125625'
                && cutsOf(b3js, '') === cutsOf(ctT20, '"'),
            });
            ok(c20Off.length === 0,
              '⭐ HIS 11-20 IN THE GAME  ("keep Good Position in green, put Fair in yellow, etc." · "the zoom-in effect is way too strong: scale it back by 50%"): each side\'s line on the roll in its word\'s color, the page\'s five; every close-up at the table half as far as it came, as on the site',
              c20Off.length ? 'off: ' + c20Off.join(' · ') : cutsOf(ctT20, '"'));
            /* ⭐ HIS 11-23: THE MAP GETS ITS HEIGHT, AND EACH SIDE'S DICE KEEP THEIR OWN WORDS */
            const map23Off = offOf({
              'a wide window gives the map its height, the words and buttons in a column beside it': /var wide := s\.x > s\.y \* 1\.2/.test(fnGd(ctbT, '_map_layout'))
                && /_box = Rect2\(x0, \(s\.y - mw \* aspect\) \* 0\.5, mw, mw \* aspect\)/.test(fnGd(ctbT, '_map_layout'))
                && /_btn\("endturn", label, Vector2\(tx, s\.y - m - bh\)/.test(fnGd(ctbT, '_map_layout')) && /clampf\(_box\.size\.x \* \(0\.05 if R\.land\.size\(\) > 10 else 0\.06\), 12\.0, 30\.0 \* _k\)/.test(fnGd(ctbT, '_node_r')),
              'each side\'s position under its own dice, the page\'s': /func _pos_verdict\(att: bool\) -> String:/.test(ctbT) && /var dx := x \+ half \+ 12\.0 \* k/.test(fnGd(ctbT, '_roll_layout'))
                && /\[\['v-pos-a', a, ''\], \['v-pos-d', d, maths/.test(mlT),
              'played': /^[^#\n]*\bcampmapwide\b/m.test(suiteT) && /campopen;camppress:go;wait:10;campis:maptall:9;[^\n]*campis:maptall:9;shot:camp_map_wide_four/.test(bcCase('campmapwide'))
                && /camphas:pos:\| CASTLED!;campis:posside:def;/.test(bcCase('campcastled')),
            });
            ok(map23Off.length === 0,
              '⭐ HIS 11-23 IN THE GAME  ("Space out the territories clearer" · "make the dice effects like Castle! Stay on the defender\'s side of the screen"): at Maxwell\'s table a wide window gives the map nine tenths of its height with the words beside it, its holdings no bigger, so further apart; each side\'s position under its own dice, CASTLED! over the defender\'s',
              map23Off.length ? 'off: ' + map23Off.join(' · ') : 'the map tall, the castle on its side');
            /* ⭐ HIS 11-23 PICKS OF THE TEN ("For campaign, let's do number 2, 3, 4, and 7"): a rule said the first time it
               matters, once; Length · 8 rounds; the roll's bed, the drum, the fanfare — each the page's, at Maxwell's table */
            const mj23 = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/marchland.json'), 'utf8'));
            const auT = rd('town_audio.gd'), book23 = rd('campaign_book.gd');
            const ten23Off = offOf({
              '#2 the page\'s tips, word for word and in its order': mj23.tips.length >= 10 && book23.indexOf('const TIPS := ' + JSON.stringify(mj23.tips)) >= 0
                && /var TIPS = \[\n  \['march', /.test(mlT),
              '#2 said at each of your phases and back from a battle you attacked, filed once a machine': /R\.g\.phase = p\n\t_tip_moment\(\)/.test(fnGd(ctbT, '_set_phase'))
                && /_tip_hold = true[\s\S]*?_tip_hold = false\n\t\t_tip_moment\(\(R\.g\.get\("troops", \{\}\) as Dictionary\)\.has\("march"\)\)/.test(fnGd(ctbT, '_continue_on'))
                && /if not GameState\.campaign\.tips\.has\(id\) and _tip_fits\(id, str\(g\.side\), took == true\):/.test(fnGd(ctbT, '_tip_moment'))
                && /"tips": tips \}/.test(cpT) && /"tipsagain":\n\t\t\tGameState\.campaign\.tips = \[\]/.test(fnGd(ctbT, '_press')),
              /* ⭐ and 4 rounds as well (his 11-25: "offer a 4 round campaign as well"): Length steps Full → 8 → 4 → Full */
              '#4 Length · 8 rounds or 4, the page\'s list': JSON.stringify(mj23.lengths) === '[0,8,4]' && /const LENGTHS := \[0,8,4\]/.test(book23)
                && /var ls: Array = B\.LENGTHS\n\t+GameState\.campaign\.length = int\(ls\[\(ls\.find\(GameState\.campaign\.length\) \+ 1\) % ls\.size\(\)\]\)/.test(ctbT)
                && /if int\(R\.g\.get\("limit", 0\)\) > 0 and int\(R\.g\.round\) >= int\(R\.g\.limit\):\n\t\t_campaign_over\(R\.short_won\(\)\)/.test(fnGd(ctbT, '_start_your_turn'))
                && /rs = R\.short_say\(\) if time_up else/.test(fnGd(ctbT, '_campaign_over'))
                && /or int\(w\.get\("limit", 0\)\) > 0:/.test(fnGd(crT, 'better_war')) && /"limit": int\(w\.get\("limit", 0\)\) \}/.test(fnGd(cpT, 'bank_war'))
                && /_btn\("len", "Length  ·  "/.test(fnGd(ctbT, '_home_layout')) && /<button id="opt-len" aria-pressed="false">Length · Full<\/button>/.test(mlT),
              '#7 the roll\'s bed in with the roll and out when it settles, the screen goes or the table shuts': /au\.under\(true\)\n\t\tau\.table\("roll"\)/.test(fnGd(ctbT, '_begin_battle'))
                && /au\.under\(false\)/.test(fnGd(ctbT, '_finish_roll')) && /if s != ROLL:[\s\S]*?au\.under\(false\)/.test(fnGd(ctbT, '_show'))
                && /au\.under\(false\)/.test(fnGd(ctbT, '_shut')) && /_under\.stop\(\)/.test(fnGd(auT, '_on_sound_changed')),
              '#7 the page\'s tick, lock and castle on the roll, the drum as the clock starts, the fanfare for a holding taken': /au\.table\("castle"\)/.test(fnGd(ctbT, '_finish_roll'))
                && /au\.table\("drum"\)/.test(fnGd(cbT, '_go_live')) && /if bool\(_card\.get\("took", false\)\):\n\t+au\.table\("fanfare"\)/.test(fnGd(cbT, '_battle_over'))
                && /"took": attacker_won and not broke and bool\(p\.player_attacks\)/.test(ctbT)
                && /else if \(k === 'drum'\) \{ thump\(t, 1\); thump\(t \+ 0\.3, 0\.7\); \}/.test(mlT) && /for nt in \[\[523\.0, 0\.0, 0\.11, 1\.0\], \[523\.0, 0\.13, 0\.11, 1\.0\], \[784\.0, 0\.26, 0\.6, 1\.0\], \[659\.0, 0\.26, 0\.6, 0\.6\]\]:/.test(auT)
                && /brass\(523, t, 0\.11, 1\); brass\(523, t \+ 0\.13, 0\.11, 1\); brass\(784, t \+ 0\.26, 0\.6, 1\); brass\(659, t \+ 0\.26, 0\.6, 0\.6\);/.test(mlT)
                && /var BED_HZ = \[\[73\.6, 'sine', 1\], \[78, 'sine', 0\.7\], \[147\.2, 'triangle', 0\.3\]\];/.test(mlT)
                && /const UNDER_HZ := \[\[73\.6, 1\.0, 0\.0\], \[78\.0, 0\.7, 0\.0\], \[147\.2, 0\.3, 1\.0\]\]/.test(auT),
              'played': ['camptips', 'campshort', 'campsound'].every((c) => new RegExp('^[^#\\n]*\\b' + c + '\\b', 'm').test(suiteT))
                && /camppress:go;campis:screen:map;campis:tip:card;[^"]*campphase:attack;campis:tip:fog;campphase:attack;campis:tip:fog;[^"]*camppress:tipsagain;campis:tipsseen:;/.test(bcCase('camptips'))
                && /camppress:len;campis:btn:len:Length  ·  8 rounds;[^"]*campcall:_start_your_turn;campis:screen:result;campis:verdict:THE CAMPAIGN IS YOURS;camphas:rsay:Round 8 was the last;camphas:rsay:you hold 6 of 10, Maxwell 4\.;campis:best:none;[^"]*campis:btn:len:Length  ·  4 rounds;camppress:go;campis:limit:4;[^"]*camphas:rsay:Round 4 was the last;[^"]*campis:btn:len:Length  ·  Full"/.test(bcCase('campshort'))
                && /campis:under:true;campis:sound:roll;[^"]*campis:under:false;[^"]*campis:sound:drum;campend:won-mate;wait:6;campis:sound:fanfare;/.test(bcCase('campsound')),
            });
            ok(ten23Off.length === 0,
              '⭐ HIS 11-23 PICKS IN THE GAME  ("For campaign, let\'s do number 2, 3, 4, and 7"): at Maxwell\'s table each rule says itself once, the page\'s words, and How says them again; Length · 8 rounds ends on the count; the roll has its bed, ticks and castle, a battle its drum, a holding taken its fanfare',
              ten23Off.length ? 'off: ' + ten23Off.join(' · ') : 'tips, length and sound, the page\'s');
            /* ⭐ HIS 11-23, "Then do 8, 9, and 10": #8 MAXWELL'S STORY — the set pieces are its chapters, in order, his word
               before each and after it, and the next chapter from the result */
            const storyOff = offOf({
              'the page\'s six chapters in its order, and his words for each': mj23.scenarios.map((x) => x.id).join() === 'ground,blitz,flats,across,last-stand,storm'
                && Object.keys(mj23.story).join() === 'ground,blitz,flats,across,last-stand,storm' && book23.indexOf('const STORY := ' + JSON.stringify(mj23.story)) >= 0
                && /var STORY_SAY = \{/.test(mlT),
              'a chapter opens its own page, Begin plays it': /"sc0", "sc1", "sc2", "sc3", "sc4", "sc5":\n\t\t\t_chapter = int\(id\.substr\(2\)\)\n\t\t\t_show\(CHAPTER\)/.test(fnGd(ctbT, '_press'))
                && /"chgo":\n\t\t\t_start_scenario\(_chapter\)/.test(fnGd(ctbT, '_press')) && /b\.addEventListener\('click', function \(\) \{ openChapter\(sc\.id\); \}\);/.test(mlT)
                && /\$\('ch-go'\)\.addEventListener\('click', function \(\) \{ startScenario\(chapterId\); \}\);/.test(mlT),
              'his word after it, and the next chapter after a star (this one again without)': /mx = str\(\(B\.STORY\.get\(str\(sc\["id"\]\), \{\}\) as Dictionary\)\.get\("won" if n > 0 else "lost", ""\)\)/.test(fnGd(ctbT, '_campaign_over'))
                && /_next_ch = \(_chapter \+ 1 if _chapter \+ 1 < B\.SCENARIOS\.size\(\) else -1\) if n > 0 else _chapter/.test(fnGd(ctbT, '_campaign_over'))
                && /\$\('next-ch'\)\.dataset\.id = n \? \(next \? next\.id : ''\) : sc\.id;/.test(mlT),
              'played': /^[^#\n]*\bcampstory\b/m.test(suiteT)
                && /camppress:sc0;campis:screen:chapter;campis:label:chnum:CHAPTER 1 OF 6;[^"]*camppress:chgo;campis:screen:map;campis:mode:scenario;[^"]*campis:verdict:FIRST GROUND  ★★☆;camphas:label:rmx:Fine\. You can take a park\.;camphas:btn:nextch:Blitz;[^"]*camppress:nextch;campis:screen:chapter;campis:label:chnum:CHAPTER 2 OF 6;/.test(bcCase('campstory')),
            });
            ok(storyOff.length === 0,
              '⭐ HIS #8 IN THE GAME  ("Then do 8, 9, and 10"): at Maxwell\'s table the set pieces are his story, six chapters in the page\'s order, each opening on his face and his word, and the result says his word after it and opens the next chapter',
              storyOff.length ? 'off: ' + storyOff.join(' · ') : 'six chapters, his words between them');
            /* ⭐ #9 EASY'S GENTLER CLOCK: every number of a battle's clocks times EASY_CLOCK on Easy, the page's and the port's alike */
            const easyOff = offOf({
              'the page\'s factor, in the book': mj23.balance.easyClock === 2 && /const EASY_CLOCK := 2\n/.test(book23)
                && /function clockScale\(\) \{ return G && G\.diff === 'easy' \? EASY_CLOCK : 1; \}/.test(mlT),
              'the port shares it out the page\'s way': /static func battle_clocks\(am: int, dm: int, rule := "", k := 1\) -> Dictionary:/.test(crT)
                && /att = maxi\(int\(B\.CLOCK_MIN\) \* k, mini\(pool - int\(B\.CLOCK_MIN\) \* k, att\)\)/.test(fnGd(crT, 'battle_clocks'))
                && /rule, clock_scale\(\)\)/.test(fnGd(crT, 'muster_battle')) && /return B\.EASY_CLOCK if str\(g\.get\("diff", ""\)\) == "easy" else 1/.test(fnGd(crT, 'clock_scale')),
              'the corpus deals Easy\'s battles too': /const k = i % 4 === 3 \? camp\.EASY_CLOCK : 1;/.test(gdTxt('tests/campaign_corpus.js'))
                && /str\(c\.rule\), int\(c\.get\("k", 1\)\)\)/.test(gdTxt('tests/campaign_rules_test.gd')),
            });
            ok(easyOff.length === 0,
              '⭐ HIS #9 IN THE GAME  ("Then do 8, 9, and 10"): an Easy battle at Maxwell\'s table runs on twice the clock, shared out by the armies the page\'s way',
              easyOff.length ? 'off: ' + easyOff.join(' · ') : 'Easy ×' + mj23.balance.easyClock);
          }
        }

        /* ══ THE TEN WAYS, HIS PICKS (2026-10-26) ══ His: "let's do 1, 2, 4, 5 (each character their own narrator), 6, 7
           …, 8, 9, and 10 … Also, fix number 4 on the skeptic list regarding touch support." */
        {
          const padW = rd('pad.gd'), tpW = rd('touch_pad.gd'), homeW = rd('home.gd'), linW = rd('lines.gd');
          const npcW = rd('npc.gd'), beatW = rd('beat.gd'), uiW = rd('town_ui.gd'), stW = rd('story.gd'), znW = rd('zone.gd');
          const papRaw = rd('paper.gd');
          /* ── 9, and the skeptic's 4: the hints follow the hand in use ── */
          const inW = fnGd(padW, '_input');
          ok(/var touching := false/.test(padW) && /var hand_known := false/.test(padW)
             && /if event is InputEventScreenTouch or event is InputEventScreenDrag:\s*\n\s*finger = 1/.test(inW)
             && /event\.device != InputEvent\.DEVICE_ID_EMULATION/.test(inW)
             && /if finger != 0 and \(not hand_known or touching != \(finger == 1\)\):\s*\n\s*hand_known = true\s*\n\s*touching = finger == 1\s*\n\s*changed\.emit\(\)/.test(inW)
             && /if Pad\.hand_known:\s*\n\s*return Pad\.touching/.test(fnGd(tpW, 'probably_touch')),
            '⭐ the hints follow the hand in use  (his #9, the skeptic\'s #4): a PC with a touchscreen being typed on is a keyboard, and a finger is a finger the moment it touches',
            'the device\'s own guess stands only until anything is pressed; a mouse Godot copied from a finger is the finger');
          ok(/return _seen_touch and not \(Pad\.hand_known and not Pad\.touching\)/.test(fnGd(tpW, '_shown'))
             && /if not _shown\(\):\s*\n\s*return/.test(fnGd(tpW, '_paint')) && /return _shown\(\)/.test(fnGd(tpW, 'seen_touch'))
             && /Pad\.changed\.connect\(func\(\) -> void: _draw\.queue_redraw\(\)\)/.test(tpW),
            '…and the thumb pad goes away when the keys take over, and comes back with the next touch');
          ok(/if GameState\.body\.gear == "skates":\s*\n\s*say\("They roll on the roads and the trail\. Grass, dirt and gravel hold them back\."/.test(homeW),
            '⭐ where the skates go on, one line says where they roll  (his #9)');
          /* ── 4: the town says your name ── */
          ok(/own\[i\] = own\[i\]\.replace\("\{you\}", you\)/.test(fnGd(linW, 'list'))
             && /return str\(TownPlayerModel\.PLAYABLE\.get\(GameState\.character, "you"\)\)/.test(fnGd(linW, 'you_name'))
             && /if first_today and not animal:\s*\n\s*_greeted = "%s, %s\. %s" % \[TownClock\.greeting\(\), Lines\.you_name\(\), _greeted\]/.test(npcW),
            '⭐ the town says your name  (his #4): the first talk of the day opens "Morning, Player X.", and {you} in any line is whoever you play',
            '⚠ ONLY HUMANS TALK: a dog says nobody\'s name');
          ok(/news\.append\("%s took %s: %s\." % \[you,/.test(papRaw) && /news\.append\("%s beat the CEO\." % you\)/.test(papRaw),
            '…and the paper names you for what you took');
          /* ── 5: each character their own narrator ── */
          ok(/var mine = \(beat\.get\("by", \{\}\) as Dictionary\)\.get\(GameState\.character, null\)/.test(fnGd(beatW, 'play'))
             && /b\._lines = \(\(mine if mine is Array else beat\.get\("lines", \[\]\)\) as Array\)\.duplicate\(\)/.test(fnGd(beatW, 'play'))
             && (beatW.match(/u\.say\([^\n]*, null, Lines\.you_name\(\)\)/g) || []).length === 2
             && /`by` gives any one of them their own words/.test(stW),
            '⭐ each character is their own narrator  (his #5): a beat can carry anybody\'s own words (`by`), and whoever you play is named over every line of it');
          ok(/func say\(text: String, seconds: float = 3\.4, from: Node2D = null, by: String = ""\) -> void:/.test(uiW)
             && /var told: bool = look == SAY and _by != "" and not _bubbled/.test(fnGd(uiW, '_layout'))
             && /_who\.visible = \(look == TALK or told\) and not _bubbled/.test(fnGd(uiW, '_layout'))
             && /h = \(66\.0 if k <= 1\.4 else 96\.0\) \* k \+ \(18\.0 \* k if told else 0\.0\)/.test(fnGd(uiW, '_layout')),
            '…in the bottom box as a person\'s name is, the box made taller for it');
          ok(/if is_instance_valid\(_beat\):\s*\n\s*_beat\.done\.connect\(_report_challenge\.bind\(who, won, slot, learned\), CONNECT_ONE_SHOT\)\s*\n\s*return/.test(fnGd(znW, '_report_challenge')),
            '⚠⚠ …and a win\'s report waits for the beat it set off: the first square\'s beat and "You beat Maxwell." land in one breath, and the report took the beat\'s first line out of the box before anybody read it',
            'found by the narrator probe, 10-26');
          /* ── 2: the road from start to finish, on one page ── */
          const jrW = rd('journal.gd');
          ok(/const TABS := \["Story", /.test(jrW) && /STORY_TAB: return _story_rows\(\)/.test(fnGd(jrW, '_rows'))
             && /out\.append\(\{ "mark": "·", "a": "Next", "b": _next_step\(\), "lit": true \}\)/.test(fnGd(jrW, '_story_rows'))
             && /if not GameState\.story\.found\("princess"\):\s*\n\s*return "Find Princess, north of the Assembly\."/.test(fnGd(jrW, '_next_step')),
            '⭐ the Journal opens on the story  (his #2): what has happened so far, and the next step by name');
          ok(/if GameState\.story\.dogs_play:\s*\n\s*out\.append\(\{ "mark": "✓", "a": "The secret"/.test(fnGd(jrW, '_story_rows'))
             && /if _met\(GameState\.board\.holder_at\(slot\), key, slot\):\s*\n\s*return "%s, %s" % \[GameState\.board\.holder_at\(slot\), where\]\s*\n\s*return "somebody " \+ where/.test(fnGd(jrW, '_found_at')),
            '⚠⚠ …and it keeps the town\'s mysteries: the secret is a row only once found, and the next step names a person only once you have met them  (his 09-03: "it should be a mystery")',
            'it names the place: "somebody at the camp"');
          /* ── 1: a finish ── */
          const hlW = rd('hall.gd'), crW = rd('credits_roll.gd'), gsW = rd('game_state.gd'), phW = rd('photo.gd');
          ok(/func interact\(player: Node\) -> void:\s*\n\t\tif not GameState\.challenge\.ceo_beaten:\s*\n\t\t\treturn\s*\n\t\tGameState\.story\.credits_due = true\s*\n\t\tGameState\.story\.tell\("end:door"\)\s*\n(?:\t\t#[^\n]*\n)?\t\tCheckerTown\.region = CheckerTown\.region_of\(arrive_at\)\s*\n\t\tsuper\(player\)/.test(hlW)
             && /_far\.scene_path = "res:\/\/town\/town\.tscn"/.test(hlW)
             && /_far\.visible = GameState\.challenge\.ceo_beaten\s*\n\s*_far\.monitoring = GameState\.challenge\.ceo_beaten/.test(fnGd(hlW, '_refresh')),
            '⭐ a finish  (his #1): the CEO beaten, the far door at the back of the Assembly opens and walks you out into the town',
            '⚠ the window is set to where you come out, or the town puts you back in the square  (found by the finish probe)');
          ok(/if GameState\.story\.credits_due:\s*\n\s*GameState\.story\.credits_due = false\s*\n\s*CreditsRoll\.open\(self\)/.test(znW)
             && /var credits_due := false/.test(gsW) && !/"credits_due"/.test(gsW)
             && /func finished\(\) -> bool:\s*\n\treturn told\.has\("end:door"\)/.test(gsW)
             && /add_to_group\("town_cover"\)/.test(crW) && /TownZone\.uncovered\(\)/.test(fnGd(crW, '_close'))
             && /\["The town stays open\.", /.test(crW),
            '…under the credits, once: it is kept that you went (`told`, a union), and the roll is a cover that hands the feet back',
            '⚠ credits_due is NOT saved: a save made at the door would play them on every load');
          {
            /* ⭐ HIS (2026-10-27): "Credit only McPuppy Studios." */
            const named = [...fnGd(crW, '_lines').matchAll(/\["([^"]*)", \d+/g)].map((m) => m[1]).filter((t) => t !== '');
            ok(JSON.stringify(named) === JSON.stringify(['CHECKER TOWN', 'McPuppy Studios', 'The town stays open.']),
              '⭐ …and the roll credits McPuppy Studios and nobody else  (his, 10-27): the title over it and the line under it are not credits',
              named.join(' | '));
          }
          {
            /* ⭐ THE LATER AREAS  (his, 2026-10-27: "block off the later areas of the game (your best discretion)") */
            const wdW = rd('state_worlds.gd'), drW = rd('door.gd'), ptW = rd('portal.gd'), cgW = rd('city_gate.gd'),
              mxW = rd('maxwell.gd'), sbW = rd('state_board.gd'), stW = rd('state_town.gd');
            const laterRows = [...((/const LATER := \{([\s\S]*?)\n\}/.exec(wdW) || [])[1] || '').matchAll(/^\t"([^"]+)": \["[^"]+", "([\w-]*)"\],/gm)];
            const laterAt = laterRows.map((m) => m[1]), laterGames = laterRows.map((m) => m[2]).filter((g) => g !== '');
            ok(/const BUILDING := "Building\. Not open to visitors\."/.test(wdW)
               && JSON.stringify(laterAt) === JSON.stringify(['/games/chess-city/', '/games/campaign/', '/games/murphys-law/', 'res://rooms/secret.tscn', '/games/the-gauntlet/'])
               && JSON.stringify(laterGames) === JSON.stringify(['siege-waves', 'murphys-law', 'the-gauntlet'])
               && /if where == "":\s*\n\t\treturn false\s*\n\tvar at := where\.get_slice\("\?", 0\)\s*\n\treturn LATER\.has\(at\)/.test(fnGd(wdW, 'later'))
               && !/LATER_GAMES/.test(wdW + sbW + rd('journal.gd')),
              '⭐ the later areas  (his 10-27): ONE list of what is still being built and the square each one holds, and his words for it  ("Building. Not open to visitors.")',
              laterAt.join(' ') + ' · ' + laterGames.join(' '));
            /* ⚠ THE SITE'S SHUT PAGES ARE LATER IN THE GAME, NOT THE REVERSE: a live game can be later in the town (the
               Gauntlet has no door yet, his 10-28), and a page behind the site's lock is never a door the town opens. */
            const page = (g) => path.join(ROOT, 'games', g, 'index.html');
            const shutPages = fs.readdirSync(path.join(ROOT, 'games')).filter((g) => fs.existsSync(page(g))
              && /class="proto-shut"/.test(fs.readFileSync(page(g), 'utf8')));
            const offWords = shutPages.filter((g) => !/<p class="proto-shut">Building\. Not open to visitors\.<\/p>/.test(fs.readFileSync(page(g), 'utf8')));
            const gameAll = GD_ALL.filter((f) => f.endsWith('.gd')).map((f) => rd(f)).join('\n');
            /* ⚠ DUEL MODE'S IS ASKED AT THE DOOR (knight.gd duel_open): the same key its page asks for, so it opens nothing shut */
            const knL = rd('knight.gd'), asksKey = /var open := duel_open\(\)/.test(fnGd(knL, '_rows')) && /pjcc\.proto\.key/.test(fnGd(knL, 'duel_open'))
              && (gameAll.match(/"\/games\/duel\//g) || []).length === 1;
            const opened = shutPages.filter((g) => g !== 'checker-town' && gameAll.includes('"/games/' + g + '/')
              && !laterAt.includes('/games/' + g + '/') && !(g === 'duel' && asksKey));
            ok(shutPages.length >= 5 && offWords.length === 0 && opened.length === 0,
              '…and every page the site keeps shut says the same words, and is a later area wherever the game names it: the game never opens a door the site keeps shut',
              offWords.concat(opened).join(' ') || shutPages.join(' '));
            ok(/^\t# [^\n]*\n\tif GameState\.worlds\.later\(scene_path if scene_path != "" else url\):\s*\n\t\tsay\(GameState\.worlds\.BUILDING\)\s*\n\t\treturn\s*\n\tif energy_cost > 0/m.test(fnGd(drW, 'interact'))
               && /url = GameState\.town\.CHESS_CITY_URL/.test(cgW) && /_secret\.scene_path = "res:\/\/rooms\/secret\.tscn"/.test(hlW)
               && /"marchland": \{ "name": "ChessWild: Campaign", "url": "\/games\/campaign\/"/.test(ptW),
              '⛑ …every door asks it before it spends or opens anything: the west gate past the CEO, the camp\'s ring, the room behind the west wall',
              'a door that took your energy and then refused would charge you to read a sign');
            ok(/if GameState\.worlds\.later\(url\):\s*\n\t\tsay\(GameState\.worlds\.BUILDING, [\d.]+\)\s*\n\t\treturn\s*\n\tif dark\(\):/.test(fnGd(ptW, 'interact'))
               && /if GameState\.worlds\.later\(url\) and not _at_table\(\):\s*\n\t\treturn "%s  —  %s" % \[title, GameState\.worlds\.BUILDING\]\s*\n\tif dark\(\):/.test(fnGd(ptW, '_line'))
               && /elif GameState\.worlds\.later\(url\):\s*\n\t\trelabel\("The road west, to Chess City  —  %s" % GameState\.worlds\.BUILDING\)/.test(fnGd(cgW, '_relabel')),
              '…and says so before you press: the camp\'s ring ahead of its half-the-Assembly price, the gate on its label');
            ok(/^\treturn -size\.y \* 0\.5$/m.test(fnGd(cgW, 'speech_top')),
              '⚠ the gate speaks from its opening: from over its sign the line was off the top of the west window, and nothing it said ever showed',
              'found by the later probe: "Barred from the other side" never once reached the screen');
            ok(/if GameState\.worlds\.later\(GameState\.town\.CHESS_CITY_URL\):\s*\n\t\t\trows\.append\(\{ "id": "sail", "on": false,/.test(fnGd(mxW, 'menu'))
               && /^\tif GameState\.worlds\.later\(CHESS_CITY_URL\):\s*\n\t\treturn\s*\n\tboat\["sailed"\] = 1/m.test(fnGd(stW, 'sail')),
              '…the finished boat stays at the dock: Maxwell\'s row is gray and says why, and sail() refuses on its own');
            const rosterN = (sbW.match(/^\t\{ "p": "[prnbqk]", +"who":/gm) || []).length;
            const strays = laterGames.filter((g) => !new RegExp('"un": \\["' + g + '", \\d+\\]').test(sbW));
            ok(/if \(str\(r\.get\("key", ""\)\) != "" or r\.has\("un"\)\) and not later\(i\):/.test(fnGd(sbW, 'claimable'))
               && /return r\.has\("un"\) and GameState\.worlds\.later_game\(str\(\(r\["un"\] as Array\)\[0\]\)\)/.test(fnGd(sbW, 'later'))
               && /if game == "":\s*\n\t\treturn false[\s\S]*?for v in LATER\.values\(\):\s*\n\t\tif str\(\(v as Array\)\[1\]\) == game:\s*\n\t\t\treturn true\s*\n\treturn false/.test(fnGd(wdW, 'later_game'))
               && /for i in claimable\(\):/.test(fnGd(sbW, 'army_full')) && strays.length === 0 && rosterN === 16,
              '⛑⛑ …and a square won only in one of them is not asked of you yet: the CEO waits on the other ' + (rosterN - laterGames.length),
              strays.length ? 'not a square\'s game: ' + strays.join(' ') : 'a square nobody can win would lock the far chair for good');
            ok(/if GameState\.board\.later\(i\):\s*\n\t\t\tcontinue/.test(fnGd(jrW, '_next_step'))
               && /elif GameState\.board\.later\(i\):\s*\n\t\t\trow\["b"\] = GameState\.worlds\.BUILDING/.test(fnGd(jrW, '_board_rows')),
              '…the Journal never sends you to one, and its board says Building on those squares');
            ok(/^  later\) SEQ=/m.test(rd('tests/cases.sh')) && /\blater\b/.test((/CASES="\$\{\*:-([^}]*)\}"/.exec(rd('tests/suite.sh')) || [])[1] || ''),
              '…and the probe walks into every one of them  (cases.sh later, in the suite)');
          }
          ok(/for w in _crowd:\s*\n\s*w\.stand\(GameState\.challenge\.ceo_beaten\)/.test(fnGd(hlW, '_refresh'))
             && /_feet\.set_deferred\("disabled", not on\)/.test(hlW) && /_build = TownPeople\.dress\(self, who, key\)\["build"\]/.test(hlW)
             && /if THEIR_BACK\[f\] == "k" and GameState\.challenge\.ceo_beaten:/.test(fnGd(hlW, '_draw_theirs'))
             && /"down": str\(back\[f\]\) == "k" and GameState\.challenge\.ceo_beaten/.test(phW),
            '…the town stands along the walls, each in their own clothes, and his king lies down, in the room and in the photo',
            '⚠ a hidden body still blocks, and drawn on the room\'s own canvas all ten wore your clothes');
          ok(/return "The town is yours\." if GameState\.story\.finished\(\) else "Walk through the far door, at the back of the Assembly\."/.test(fnGd(jrW, '_next_step'))
             && /"a": "The far door"/.test(fnGd(jrW, '_story_rows')),
            '…and the Journal\'s next step says where the door is until you have gone through it');
          /* ── 7: the dogs know who you are ── */
          const pmW = rd('player_model.gd');
          const playable = [...((/const PLAYABLE := \{([\s\S]*?)\}/.exec(pmW) || [0, ''])[1]).matchAll(/"(\w+)":/g)].map((m) => m[1]);
          const DOGS3 = ['Princess', 'Milo', 'Argus'];
          const hiMiss = [];
          for (const d of DOGS3) {
            for (const id of playable) {
              const rows = words(d)['hello_' + id] || [];
              if (rows.length !== 1 || !rows[0].startsWith(d + ' ')) hiMiss.push(d + '/' + id);
            }
            for (const h of Object.keys(words(d))) if (h.startsWith('hello_') && !playable.includes(h.slice(6))) hiMiss.push(d + ' [' + h + '] is for nobody');
          }
          ok(playable.join(' ') === 'nate natalie' && hiMiss.length === 0
             && /if first_today and animal:\s*\n\s*_greeted = Lines\.one\(who, "hello_" \+ GameState\.character, _greeted\)/.test(npcW),
            '⭐ the dogs know who you are  (his #7): the first time each sees you in a day, its own trick for each of the two you can play, and none for anybody else',
            hiMiss.join(' ') || '6 rows, every one what the dog DOES, starting with its name');
          /* ── 6: one signature each ── */
          /* his: "One signature each, cosmetic only. A celebration pose, an idle and one item per character, shown on
             the cards and the title screen. Poses need no Blender (the bench press already bends the rig); your clips
             replace them." */
          const sigM = /const SIGNATURE := \{([\s\S]*?)\n\}/.exec(pmW);
          const sigs = sigM ? [...sigM[1].matchAll(/"(\w+)": \{ "item": "(\w+)", "idle": "(\w+)", "win": "(\w+)" \}/g)]
            .map((m) => ({ who: m[1], item: m[2], idle: m[3], win: m[4] })) : [];
          const posesM = /const POSES := \{([\s\S]*?)\n\}/.exec(pmW);
          const V3 = 'Vector3\\((-?[\\d.]+), (-?[\\d.]+), (-?[\\d.]+)\\)';
          const poses = posesM ? Object.fromEntries([...posesM[1].matchAll(new RegExp('"(\\w+)": \\[' + V3 + ', ' + V3, 'g'))]
            .map((m) => [m[1], [[+m[2], +m[3], +m[4]], [+m[5], +m[6], +m[7]]]])) : {};
          const itemsM = /const ITEMS := \{([\s\S]*?)\n\}/.exec(pmW);
          const items = itemsM ? [...itemsM[1].matchAll(/^\t"(\w+)": \["([\w.]+)"/gm)].map((m) => [m[1], m[2]]) : [];
          const sigBad = playable.filter((id) => {
            const g = sigs.find((x) => x.who === id);
            return !g || !items.some(([k]) => k === g.item) || !poses[g.idle] || !(poses[g.win] || g.win === 'clip');
          });
          const spare = Object.keys(poses).filter((k) => !sigs.some((g) => g.idle === k || g.win === k))
            .concat(items.filter(([k]) => !sigs.some((g) => g.item === k)).map(([k]) => k));
          ok(sigs.map((g) => g.who).join(' ') === playable.join(' ') && sigBad.length === 0 && spare.length === 0
             && new Set(sigs.map((g) => g.item)).size === sigs.length
             && items.every(([, b]) => ['Head', 'Spine.2', 'Hand.L', 'Hand.R'].includes(b)),
            '⭐ one signature each  (his #6): a thing to carry, a way to stand and a celebration for each of the two, no two holding the same thing, and no pose or thing left over for nobody',
            sigBad.join(' ') || (spare.length ? 'for nobody: ' + spare.join(' ') : sigs.map((g) => g.who + ' ' + g.item).join(', ')));
          const tooFar = Object.entries(poses).filter(([, lr]) => lr.some((v) => Math.hypot(v[0], v[1], v[2]) > 0.245)).map(([k]) => k);
          ok(Object.keys(poses).length >= 3 && tooFar.length === 0,
            '⚠ …every pose inside the reach of his short arms  (0.24 of his height: past it is an arm held straight at nothing)',
            tooFar.join(' ') || Object.keys(poses).length + ' poses');
          const csW6 = rd('character_select.gd'), prbW = rd('tests/probe.gd');
          const castStep = (prbW.split('\t\t\t"cast":')[1] || '').split('\n\t\t\t"')[0];
          ok(/add_child\(body\)\s*\n\s*body\.sign\(str\(_ids\[i\]\)\)/.test(fnGd(csW6, '_ready')) && /body\.sign_win\(\)/.test(fnGd(csW6, '_choose'))
             && /body\.sign\(who\)/.test(castStep)
             && !/\.sign\(|sign_win\(/.test(rd('player.gd') + rd('people_sheet.gd') + rd('npc.gd') + rd('lift.gd')),
            '…shown on the cards, where the one you pick celebrates their own way, and in the title screen\'s cast  (and nowhere else: cosmetic only)');
          ok(/and \(str\(w\)\.contains\("_"\) or not _signed_clip\(short\)\)/.test(fnGd(pmW, '_match_clip'))
             && /_match_clip\(\[who \+ "_idle"\], ""\)/.test(fnGd(pmW, 'sign')) && /_match_clip\(\[_who \+ "_win"\], ""\)/.test(fnGd(pmW, 'sign_win'))
             && /if own != "" or str\(_sign\.get\("win", ""\)\) == "clip":/.test(fnGd(pmW, 'sign_win')),
            '⭐ …and a clip of his replaces a pose: "<who>_win" or "<who>_idle" plays instead, and is never taken as everybody\'s',
            'Nate\'s celebration is already his own Wave');
          /* ── 8: New Game and the saves ── */
          /* his: "New Game and a second save. Continue / New Game on the title screen, so a finished run can start
             over with someone else first."  and 10-27: "Can each account have up to 3 saves?" */
          const gsS = rd('game_state.gd'), jrS8 = rd('journal.gd');
          ok(/const SAVE_COUNT := 3/.test(gsS) && /return SAVE_PATH if n <= 1 else "user:\/\/town%d\.json" % n/.test(fnGd(gsS, 'path_of'))
             && /return path_of\(save_slot\) \+ ext/.test(fnGd(gsS, '_path'))
             && !/SAVE_(PATH|TMP|BAK)\b/.test(fnGd(gsS, 'save_state') + fnGd(gsS, 'load_state')),
            '⭐ three saves  (his #8, and 10-27): Save 1 is the file it always was, Saves 2 and 3 their own, and all three are written and read the same way',
            'an old save is Save 1, untouched');
          const pushS = fnGd(gsS, 'push_to_site'), pullS = fnGd(gsS, 'pull_from_site');
          ok(!/save_slot != 1/.test(gsS) && /P\.mergeTown\(JSON\.parse\(t\), slot\)/.test(pushS) && /% \[JSON\.stringify\(payload\), save_slot\]/.test(pushS)
             && /P\.townState\(%d\)/.test(pullS) && /""" % save_slot, true\)/.test(pullS)
             && /_pulls_left = 15\s*\n/.test(fnGd(gsS, '_ready')) && /_pulls_left = 15\s*\n/.test(fnGd(gsS, 'use_save'))
             && /var TOWN_SAVES = 3;/.test(PROF) && /var data = \{\};\s*data\[townField\(slot\)\] = merged;/.test(PROF)
             && /for \(var ts = 1; ts <= TOWN_SAVES; ts\+\+\) \{\s*if \(tw && tw\.data && tw\.data\[townField\(ts\)\]\) townMerge\(tw\.data\[townField\(ts\)\], ts\);/.test(PROF),
            '⭐⭐ …and every one is kept with the account, each in a field of its own  (data.town, town2, town3), pushed and pulled by its number',
            '⚠ saveScore merges `data`, so writing one save leaves the other two where they were');
          const useFn = fnGd(gsS, 'use_save');
          ok(/var theirs_run := int\(d\.get\("run", 0\)\)\s*\n\tif theirs_run < run_began:\s*\n\t\treturn\s*\n\tif theirs_run > run_began:\s*\n\t\t_take_their_run\(d\)\s*\n\t\treturn/.test(fnGd(gsS, 'merge_in'))
             && /"run": run_began/.test(fnGd(gsS, 'save_state')) && /run_began = int\(d\.get\("run", 0\)\)/.test(fnGd(gsS, 'load_state'))
             && /"run": run_began \}\)/.test(pushS)
             && /var lr = \+local\.run \|\| 0, rr = \+remote\.run \|\| 0;\s*if \(rr < lr\) return local;[^\n]*\s*if \(rr > lr\) local = \{\};[^\n]*\s*local\.run = rr;/.test(fn(PROF, 'townMerge'))
             && /_reset_parts\(\)\s*\n\trun_began = int\(d\.get\("run", 0\)\)\s*\n\tmerge_in\(d\)/.test(fnGd(gsS, '_take_their_run')),
            '⛑⛑ …a run carries when it began: two copies of one run merge as they always have, and a LATER run replaces the earlier whole, in the game and on the site',
            'without it the union hands a New Game straight back the run it began over');
          ok(/func new_game\(\) -> void:\s*\n\tuse_save\(new_game_slot\(\), true\)/.test(gsS)
             && /for n in range\(1, SAVE_COUNT \+ 1\):\s*\n\t\tif n != save_slot and save_summary\(n\)\.is_empty\(\):\s*\n\t\t\treturn n\s*\n\treturn save_slot/.test(fnGd(gsS, 'new_game_slot'))
             && /d = _site_town\(n\)/.test(fnGd(gsS, 'save_summary'))
             && /run_began = 0\s*\n\tload_state\(\)\s*\n\tif fresh:\s*\n\t\trun_began = int\(Time\.get_unix_time_from_system\(\)\)/.test(useFn)
             && useFn.indexOf('run_began = int(Time') < useFn.lastIndexOf('save_state()'),
            '⛑⛑ …a New Game goes in the first save with no run in it, on this device or the account, and stamps its run and writes it at once',
            'a save begun on the phone is not an empty save on the desk');
          ok(useFn.indexOf('save_state()') < useFn.indexOf('save_slot = clampi(n, 1, SAVE_COUNT)')
             && /_reset_parts\(\)/.test(useFn) && /load_state\(\)/.test(useFn) && /NateHome\.forget\(\)/.test(useFn)
             && /CheckerTown\.region = "square"/.test(useFn) && /CharacterSelect\.asked = false/.test(useFn)
             && /sound_on = bool\(keep\[0\]\)/.test(useFn) && /get_tree\(\)\.change_scene_to_file\("res:\/\/rooms\/home\.tscn"\)/.test(useFn)
             && /var fresh: Object = \(part\.get_script\(\) as Script\)\.new\(\)/.test(fnGd(gsS, '_reset_parts'))
             && /if int\(prop\["usage"\]\) & PROPERTY_USAGE_SCRIPT_VARIABLE:/.test(fnGd(gsS, '_reset_parts')),
            '…switching writes the run you leave, then reads the other in its place: every part back to its own defaults, the house\'s mess forgotten, the cards up',
            'the mute and the clock stay as they are: they are the device\'s');
          ok(/save_slot = _read_slot\(\)/.test(fnGd(gsS, '_ready')) && /"user:\/\/saves\.json"/.test(gsS)
             && /if _program_new_game\(\):\s*\n\t\tsave_slot = new_game_slot\(\)\s*\n\t\t_write_slot\(\)\s*\n\t\t_wipe\(save_slot\)\s*\n\t\tload_state\(\)\s*\n\t\trun_began = int\(Time\.get_unix_time_from_system\(\)\)\s*\n\t\tsave_state\(\)/.test(fnGd(gsS, '_ready'))
             && /\(window\.townNewGame === true\) \? \(\(window\.townNewGame = false\), 1\) : 0/.test(fnGd(gsS, '_program_new_game'))
             && /program\.wait_time = 0\.25/.test(fnGd(gsS, '_ready'))
             && /window\.townSaves = %s;/.test(fnGd(gsS, '_publish_saves')) && /_publish_saves\(\)/.test(fnGd(gsS, '_tick'))
             && /_publish_saves\(\)/.test(useFn) && !/save_summary|_publish_saves/.test(fnGd(gsS, '_follow_program_saves')),
            '…which save is in play is the device\'s, New Game on the desktop program\'s title begins one before the first room is drawn, and the title is told which saves hold a run',
            '⚠ told on the 2s tick and on a switch, not the quarter second: it reads the other two saves off the disk and the site');
          ok(/for n in range\(1, GameState\.SAVE_COUNT \+ 1\):\s*\n\t\tvar which := n\s*\n\t\t_save_btns\.append\(_button\("Save %d" % n, func\(\) -> void: _play_save\(which\)\)\)/.test(jrS8)
             && /_save_btns\.append\(_button\("New Game", func\(\) -> void: _new_game\(\)\)\)/.test(jrS8)
             && /var over := GameState\.new_game_slot\(\) == GameState\.save_slot\s*\n\tif over and not _armed:\s*\n\t\t_armed = true\s*\n\t\t_save_btns\[_save_btns\.size\(\) - 1\]\.text = "Yes, start Save %d over" % GameState\.save_slot\s*\n\t\treturn/.test(fnGd(jrS8, '_new_game'))
             && /var sm := GameState\.save_summary\(n\)/.test(fnGd(jrS8, '_story_rows')) && /"lit": n == GameState\.save_slot/.test(fnGd(jrS8, '_story_rows')),
            '⭐ …in the Journal\'s story tab: all three saves and what is in each, and New Game, which asks first only when there is no save to spare');
          const casesS = rd('tests/cases.sh');
          ok(/rm -f [^\n]*"\$SAVE\/town2\.json"[^\n]*"\$SAVE\/town3\.json"[^\n]*"\$SAVE\/saves\.json"/.test(casesS),
            '⚠ …and every probe run starts from no save of any kind  (a Save 2 left behind walked into the next case)');
        }

        /* ⭐ THE LINES ARE FREE, IN THE WHOLE GAME (his 12-15 for the trial: "you can still move the character and you
           don't have to click off of them"; his 12-16 yes for the rest): no cover, no press, each line up for a while. */
        const btCode = bt.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
        ok(!/town_cover|_unhandled_input|take_accept|is_action_pressed|TownZone\.uncovered/.test(btCode),
          '⭐ a story beat never covers the screen and never waits for a press: you walk while it talks',
          'a cover stops the feet, and a press to go on is a click he asked to be rid of');
        ok(/return clampf\(1\.5 \+ 0\.06 \* float\(line\.length\(\)\), 3\.0, 7\.0\)/.test(fnGd(bt, '_read'))
          && /_left -= delta\s*\n\tif _left <= 0\.0:\s*\n\t\t_next\(\)/.test(fnGd(bt, '_process')),
          '…each line is up 3 to 7 s by its length, then the next one comes by itself');
        ok(/if u != null and u\.is_talking\(\):\s*\n\t\treturn/.test(fnGd(bt, '_process')),
          '⚠ …and it waits under a conversation instead of losing its line',
          'TownUI.say() refuses while a menu is open: the line would be skipped unread');
        ok(/if _lines\.is_empty\(\) or u == null or u\.is_talking\(\):\s*\n\t\t_finish\(\)/.test(bt),
          '⚠⚠ an unwritten row, a missing box and an open menu all END the beat instead of hanging it',
          'TownUI.say() refuses while a menu is open — a beat started there narrates nothing, forever');

        /* ⚠ THE RUNNER. Two live moments plus the room it loads in — anything else waits. */
        ok(/GameState\.story\.dogs_discovered\.connect\(_story\)/.test(znS)
          && /GameState\.board\.army_changed\.connect\(func\(_n: int\) -> void: _story\(\)\)/.test(znS)
          && /dogs_discovered\.emit\(\)/.test(gsS),
          'a beat can come due in the room you are standing in, not only on the next load');
        ok(/_ui\.is_talking\(\)/.test(fnGd(znS, '_story')),
          '⚠ …and it never starts over a conversation');

        /* ⭐ EARNED, SO IT UNIONS. The five places. */
        ok(/var told: Dictionary = \{\}/.test(gsS) && /"told": story\.told/.test(fnGd(gsS, 'save_state'))
          && /told = d\.get\("told", \{\}\)/.test(fnGd(gsS, 'load_state'))
          && /"told": story\.told/.test(fnGd(gsS, 'push_to_site'))
          && /for k in \(d\.get\("told", \{\}\) as Dictionary\)/.test(fnGd(gsS, 'merge_in'))
          && /local\.told = union\(local\.told, remote\.told\)/.test(PROF),
          '⭐ a beat that has played is EARNED — saved, loaded, pushed, merged, and unioned on the site',
          'the cold open would otherwise open a second time on the second device');

        /* ⛑⛑ THE SAY BOX GROWS TO ITS LINE. Narration is longer than anything that had come
           through this box, and on a 320-wide render the fourth wrapped row sat off the
           bottom of the screen. MEASURED both ways: the Label wanted 289 where
           get_multiline_string_size() said 210 — that call counts font_size per row and
           carries neither the font's line height nor line_spacing. */
        {
          const ui = rd('town_ui.gd'), lay = fnGd(ui, '_layout');
          ok(/_line\.size\.y = 0\.0\s*\n\s*var grow: float = maxf\(0\.0, _line\.size\.y - line_h\)/.test(lay)
            && /h = minf\(h \+ grow, vp\.y - 24\.0 \* k\)/.test(lay) && /line_h \+= grow/.test(lay),
            '⛑⛑ the say box is sized by the LABEL, which clamps up to its own wrapped content',
            'a typed height put the last row of a four-line beat below the bottom of the screen');
          /* ⚠ the comment above the fix NAMES the call it replaced — strip comments first. */
          ok(!/get_multiline_string_size/.test(ui.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')),
            '⚠⚠ …and never by get_multiline_string_size()  (it came back 79 units short and the row was still off-screen)');
          ok(/var grow: float = maxf\(0\.0,/.test(lay),
            '⚠ GROWTH ONLY — every line that already fit is laid out at exactly the numbers it had');
        }

        /* ══ 41 · THE TOWN DROPPED A FRAME IN TWENTY, AND IT WAS THE PEOPLE (2026-09-26) ══
           His: the web build was "a bit laggy" outside the home, smoother inside it. Every
           human wears a live 3D SubViewport with its own World3D; the town ran SEVEN of them
           every frame and his checker runs one — exactly the room boundary he described.
           MEASURED in Chrome on his own GPU, clock pinned to 12:30, each arm run twice:
             every frame (shipped)  p95 33.30  p99 33.40   51-55 fps
             every 2nd frame        p95 16.80  p99 33.30   59 fps    <- tail survives
             every 3rd frame        p95 16.80  p99 16.80   59-60 fps <- clean
             every NPC model gone   p95 16.80  p99 16.80   60 fps    <- the ceiling it matches
           ⚠⚠ THE MEDIAN IS 16.70 IN EVERY ARM. "Is it 60fps?" answers YES on a game that
           judders, so a FEEL complaint is read off p95/p99 and never off the average. */
        {
          const npcG = rd('npc.gd'), pm2 = rd('player_model.gd'), sheet = rd('people_sheet.gd');
          const plr = rd('player.gd');
          const proc = fnGd(npcG, '_process');
          const bare = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
          /* ⭐⭐ THE ANSWER WAS NOT A THROTTLE. Rendering each person one frame in three fixed
             the numbers and spoilt the walk — his: "the characters look a bit off now". So the
             3D left the NPCs entirely: one rig, photographed once, then freed.
             Re-measured on his GPU with the sheet in: p95 16.80  p99 16.80  60 fps,
             viewports_total=1 — the ceiling, and the 1 is the player. */
          ok(!/SubViewport/.test(bare(npcG)),
            '⛑⛑ an NPC carries NO SubViewport at all — they draw off TownPeople\'s baked sheet',
            'seven live render passes was the whole defect; making each one cheaper measured at nothing');
          ok(/const FACINGS := 16/.test(sheet),
            '⚠ sixteen facings — eight was rendered at 79px and the 0-to-45 jump is plainly stepped');
          ok(/const IDLES := 4/.test(sheet) && /walking: bool = slot >= IDLES/.test(sheet),
            '⚠⚠ …and the idle is its own bank, because frame 0 of a WALK clip is mid-stride');
          ok(/_filled \+= 1/.test(sheet) && /return _filled > 0/.test(fnGd(sheet, 'ready_to_draw')),
            '⛑⛑ "ready" counts cells that EXIST, not the array size',
            'resize() fills with nulls, so the sheet would report ready and draw bare shadows');
          ok(/_rig\.queue_free\(\)/.test(sheet) && /_rig = null/.test(sheet),
            '⭐ the rig is freed once it has been photographed — nothing 3D is left but the player');
          ok(/static var _cells: Array = \[\]/.test(sheet),
            '⚠ the cells are STATIC, so the town bakes once a SESSION and not once a room');
          ok(/queue_redraw\(\)/.test(sheet) && /_filled == 1/.test(sheet),
            '⚠⚠ …and the first cell repaints everybody, because nothing repaints a CanvasItem on its own');
          ok(/var now := TownPeople\.cell_id\(_facing, _phase01, _walking\)/.test(proc)
            && /if now != _cell_was:/.test(proc),
            '⚠ a person repaints only when their CELL changes, not every frame  (npc.gd is explicit about that cost)');
          /* ⛑⛑ THE ONE THING THAT BREAKS A SHARED SHEET. */
          {
            const tinters = GD_LIST.filter((f) => f.endsWith('.gd'))
              .filter((f) => /\.apply_tint\(/.test(bare(rd(f))));
            /* ⚠ lift.gd tints HIM: his own body, on the bench */
            ok(tinters.length >= 1 && tinters.every((f) => f === 'player.gd' || f === 'lift.gd') && tinters.includes('player.gd'),
              '⛑⛑ NOBODY BUT THE PLAYER IS TINTED — one painted NPC and a shared sheet is wrong for everyone',
              tinters.join(' ') || 'nobody');
          }
          /* ⚠⚠ THE TWO DIALS THAT LOOK LIKE THE FIX AND ARE NOT. Both measured at NO CHANGE:
             it is the NUMBER of render passes, not the cost of one. Do not "optimize" these. */
          ok(/msaa_3d = Viewport\.MSAA_4X/.test(pm2) && /const SUPERSAMPLE := 3\.0/.test(pm2),
            '⚠⚠ …and HIS look dials are untouched — MSAA off and supersample 2.0 both measured at NO change',
            'making each viewport cheaper does nothing; rendering fewer of them is the whole fix');
          /* ⭐ THE PLAYER KEEPS HIS OWN LIVE RIG. He is tinted and he is the one you look at. */
          ok(/UPDATE_ALWAYS/.test(plr) && /TownPlayerModel\.make\(0, TownPlayerModel\.TILT, GameState\.character\)/.test(plr),
            '⭐ …and YOUR own model is still live at 60  (his checker runs one and measured clean)');
        }

        /* ══ 42 · TRUNKS ARE SOLID, AND SO IS THE DOG'S WORLD (2026-09-26) ════════════════
           His: *"make it so I can't walk through trees, and that princess can't walk through
           water or trees or houses either"*. */
        {
          const twnT = rd('town.gd'), dogT = rd('dog.gd'), seaT = rd('season_art.gd');
          /* ⚠⚠ THE TRUNK, NOT THE CROWN. The note that used to sit here said a solid tree is a
             fence — true of the 34*k canopy, false of a 12*k trunk. */
          ok(/const TRUNK_R := 9\.0/.test(twnT) && /c\.radius = TRUNK_R \* k/.test(twnT)
            && /func _scale\(\) -> float:/.test(twnT),
            '⛑ a tree is solid at its TRUNK, off the same seed its drawing uses',
            'two copies of that hash would drift and the collider would stop matching the bark');
          ok(!/var k := 0\.84 \+ float\(h % 42\) \* 0\.008/.test(twnT),
            '⚠⚠ …and the scale is NOT computed twice  (one seed, two readers)');
          ok(/c\.radius = 11\.0/.test(seaT) && /StaticBody2D\.new\(\)/.test(seaT),
            '…and December\'s fir has one too');
          /* ⭐⭐ THE OLD WORRY, MEASURED. A trunk you cannot pass is fine; a ROW of them is a
             fence. Every pair has to leave more room than a player plus two trunks. */
          {
            const blk = twnT.slice(twnT.indexOf('func _furnish_trees'), twnT.indexOf('# ══ A TREE'));
            const pts = [...blk.matchAll(/Vector2\((-?[\d.]+), (-?[\d.]+)\)/g)]
              .map((m) => [parseFloat(m[1]), parseFloat(m[2])]);
            let worst = Infinity, pair = '';
            for (let i = 0; i < pts.length; i++) {
              for (let j = i + 1; j < pts.length; j++) {
                const dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1];
                const d = Math.hypot(dx, dy);
                if (d < worst) { worst = d; pair = pts[i] + ' / ' + pts[j]; }
              }
            }
            /* player radius 15 + two trunks at 9*1.18 worst case = ~36 of hard clearance. */
            ok(pts.length >= 16 && worst > 60,
              '⭐⭐ …and no two trunks stand close enough to fence anything',
              pts.length + ' trees, tightest pair ' + worst.toFixed(0) + ' apart  [' + pair + ']');
          }
          /* ⛑⛑ SHE IS AN Area2D AND MOVES BY ASSIGNMENT — there is no move_and_slide in dog.gd,
             so the step is tested against the space before it is taken. */
          /* ⛑⛑ THE CHECK MOVED TO npc.gd ON 2026-09-28 and these four assertions moved with it.
             It was written here for Princess, which is exactly why the PEOPLE walked through
             trunks for two days. Section 44 owns the move; this still owns HER use of it. */
          const npcT = rd('npc.gd');
          ok(/func _blocked\(at: Vector2\) -> bool:/.test(npcT)
            && /func _step_toward\(want: Vector2\) -> Vector2:/.test(npcT)
            && /_step_toward\(global_position \+ to \/ d \* step\)/.test(fnGd(dogT, '_walk_to')),
            '⛑ Princess tests every step against the physics space  (water, trunks, houses, fences)');
          ok(/q\.exclude = \[\(_body\.get_parent\(\) as StaticBody2D\)\.get_rid\(\)\]/.test(npcT),
            '⛑⛑ …and a SOLID walker excludes its own body, or every query hits itself and the check does nothing',
            'Milo, Argus and every solid person carry a StaticBody2D; Princess does not');
          ok(/if _blocked\(global_position\):\s*\n\t\tglobal_position = want/.test(npcT),
            '⚠⚠ …and anybody already inside something can still walk out  [[down-never-stuck]]');
          ok(/var ax := Vector2\(want\.x, global_position\.y\)/.test(npcT)
            && /var ay := Vector2\(global_position\.x, want\.y\)/.test(npcT),
            '⚠ …and she SLIDES round a trunk rather than stopping dead against it');
          ok(/_gait \+= \(global_position - was\)\.length\(\)/.test(fnGd(dogT, '_walk_to')),
            '⚠ …and her bob counts what she MOVED, so a pinned dog does not trot on the spot');
        }

        /* ══ 43 · THE MAP IS FIVE WINDOWS (2026-09-27) ═══════════════════════════════════
           His: *"let's have the road cut to a new window… Like the way Pokemon works… We need
           to improve performance significantly if we are going to add MORE things."*
           `town.gd` is ONE CanvasItem so Godot culls nothing it draws — measured 3,262 render
           objects for the whole map. Per window now: square 2,320 · north 1,347 · east 1,309 ·
           south 1,508 · west 662. */
        {
          const twn = rd('town.gd');
          const num = (re, src) => { const m = re.exec(src); return m ? m.slice(1).map(Number) : null; };
          /* Pull the rects straight out of region_rect() and rebuild the partition here.
             ⚠ THE WINDOWS ARE region_of()'s OWN LIST, read off it: a sixth (the woods, 2026-10-23) is checked like the rest. */
          const rects = {};
          const ORDER = ((/for r in \[([^\]]*)\]:/.exec(fnGd(twn, 'region_of')) || [0, ''])[1].match(/"(\w+)"/g) || []).map((q) => q.slice(1, -1));
          for (const key of ORDER) {
            const m = new RegExp('"' + key + '":\\s*\\n\\s*return Rect2\\(([-\\d.]+), ([-\\d.]+), ([-\\d.]+), ([-\\d.]+)\\)').exec(twn);
            if (m) rects[key] = m.slice(1, 5).map(Number);
          }
          /* ⚠ THE SQUARE IS THE FALL-THROUGH: the LAST `return Rect2` in region_rect(), after
             the match block. Sliced from the function, never grepped out of the whole file. */
          {
            const fn = fnGd(twn, 'region_rect');
            const all = [...fn.matchAll(/return Rect2\((-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+)\)/g)];
            const last = all[all.length - 1];
            if (last) rects.square = last.slice(1, 5).map(Number);
          }
          ok(ORDER.length >= 5 && Object.keys(rects).length === ORDER.length + 1, ORDER.length + 1 + ' windows, read out of region_of() and region_rect()',
            Object.keys(rects).join(' '));
          const inR = (r, p) => r && p[0] >= r[0] && p[0] <= r[0] + r[2] && p[1] >= r[1] && p[1] <= r[1] + r[3];
          const regionOf = (p) => ORDER.find((k) => inR(rects[k], p)) || 'square';

          /* ⛑⛑ THE ORPHAN. Written first as three standalone y/x tests, which filed the house
             at (-700, 690) "south" and left it outside the south rect — in no window at all. */
          const marks = {};
          for (const m of twn.matchAll(/^const ([A-Z_]+_AT) := Vector2\((-?[\d.]+), (-?[\d.]+)\)/gm)) {
            marks[m[1]] = [Number(m[2]), Number(m[3])];
          }
          const lost = Object.keys(marks).filter((k) => !inR(rects[regionOf(marks[k])], marks[k]));
          ok(Object.keys(marks).length >= 8 && lost.length === 0,
            '⛑⛑ every landmark is filed in a window whose rect actually CONTAINS it',
            lost.length ? 'UNREACHABLE: ' + lost.join(' ')
                        : Object.keys(marks).length + ' landmarks, none orphaned');

          /* ⚠⚠ A SEAM HAS TO STAND IN BOTH WINDOWS IT JOINS, or you cross at a wall. */
          {
            const blk = twn.slice(twn.indexOf('const SEAMS :='), twn.indexOf('func _furnish_seams'));
            let bad = [], n = 0;
            let cur = null;
            const seams = [];
            for (const line of blk.split('\n')) {
              const h = /^\t"([a-z]+)": \[/.exec(line);
              if (h) { cur = h[1]; continue; }
              /* ⚠ NON-GREEDY, AND OFF THE KEY NAMES. `.*Vector2\(` swallowed as far as it could
                 and captured the "size" as the bar's position — every seam then read as being
                 outside both windows, which looked exactly like a real partition bug. */
              const m = /"to": "([a-z]+)", "at": Vector2\((-?[\d.]+), (-?[\d.]+)\), "size": Vector2\((-?[\d.]+), (-?[\d.]+)\), "land": Vector2\((-?[\d.]+), (-?[\d.]+)\)/.exec(line);
              if (!m || !cur) continue;
              n++;
              const bar = [Number(m[2]), Number(m[3])], land = [Number(m[6]), Number(m[7])];
              seams.push({ from: cur, to: m[1], at: bar, size: [Number(m[4]), Number(m[5])] });
              if (!inR(rects[cur], bar) || !inR(rects[m[1]], bar)) bad.push(cur + '->' + m[1] + ' bar');
              if (!inR(rects[m[1]], land)) bad.push(cur + '->' + m[1] + ' landing');
            }
            ok(n >= 10 && bad.length === 0,
              '⚠⚠ …and every seam stands in BOTH windows, and lands inside the one it opens',
              bad.length ? bad.join(', ') : n + ' seams checked');

            /* ⛑⛑ AND IT HAS TO BE REACHABLE FROM THE CLAMP — 2026-09-28, his: *"I can't access
               the next frame south"*. Standing in both windows says the door is in the wall; this
               says it OPENS. `_keep_inside` stops a body `radius + 2` inside world_bounds, and
               TownDoor fires while a body of `radius` reaches the mat shrunk by ARM_INSET — so the
               mouth spans `at ± (size/2 - 9 + 15)` and the clamp line has to land inside it.
               ⚠⚠ MEASURED, NOT READ: the south seam sat 140 units short of its own wall and he
               walked out of his front door, straight down, and stopped against nothing. West and
               east were 4 units short of the same thing and nobody had found them. */
            const REACH = 15 + 2, MOUTH = 15 - 9;
            const shut = [];
            for (const s of seams) {
              const r = rects[s.from], a = s.at, z = s.size;
              /* ⚠ A SEAM OUT OF A WINDOW region_of() DOES NOT LIST is a seam nobody can stand at: red, never a crash */
              if (!r) { shut.push(s.from + '->' + s.to + ' leaves a window region_of() does not list'); continue; }
              const d = [[a[0] - r[0], 'L'], [r[0] + r[2] - a[0], 'R'],
                         [a[1] - r[1], 'T'], [r[1] + r[3] - a[1], 'B']];
              d.sort((x, y) => x[0] - y[0]);
              const side = d[0][1], vert = side === 'L' || side === 'R';
              const wall = side === 'L' ? r[0] : side === 'R' ? r[0] + r[2]
                         : side === 'T' ? r[1] : r[1] + r[3];
              const clamp = wall + ((side === 'L' || side === 'T') ? REACH : -REACH);
              const half = (vert ? z[0] : z[1]) / 2 + MOUTH;
              const off = Math.abs(clamp - (vert ? a[0] : a[1]));
              if (off > half) shut.push(s.from + '->' + s.to + ' short by ' + (off - half).toFixed(0));
            }
            ok(seams.length >= 10 && shut.length === 0,
              '⛑⛑ …and a body pressed against the wall is STILL on the seam\'s mat',
              shut.length ? 'CANNOT CROSS: ' + shut.join(', ')
                          : seams.length + ' seams, every mouth reaches the clamp');
          }
          /* ⛑⛑ THE BUG THAT MADE THE FIRST SEAM DO NOTHING AT ALL. */
          ok(/scene_path = "res:\/\/town\/town\.tscn"/.test(twn.slice(twn.indexOf('class TownSeam'))),
            '⛑⛑ a seam carries a scene_path even though interact() ignores it',
            'TownDoor._physics_process early-returns on an empty one, so it never arms or fires');
          ok(/GameState\.reentry\.erase\("res:\/\/town\/town\.tscn"\)/.test(twn),
            '⚠⚠ …and it erases the door note, because all five windows are ONE scene file');
          /* ⚠⚠ ORDER: capture the minimap, then cull, then add the seams. */
          const fur = fnGd(twn, '_furnish');
          ok(fur.indexOf('TownMap.capture') < fur.indexOf('_cull_to_region()')
            && fur.indexOf('_cull_to_region()') < fur.indexOf('_furnish_seams()'),
            '⛑⛑ the journal map is captured BEFORE the cull, and the seams are added AFTER it',
            'captured after, the map loses three quarters of the town; culled after, every seam is thrown away');
          ok(/world_bounds = region_rect\(region\)/.test(twn),
            '⚠ the walls are the window\'s, not the whole map\'s');
          /* ⛑⛑ AND THE SOLID THINGS ARE NOT THE WINDOW'S. One positionless StaticBody2D carries
             every water rect and every fenced corner, so `_cull_to_region` filed the lot by (0,0)
             — the square, where not one of them can be reached — and deleted them in the windows
             that DRAW them. Measured 2026-09-28 with a shape query: the sea was walkable in the
             south window and both fenced corners were open in the north. */
          ok(/func _furnish_walls[\s\S]{0,600}?add_to_group\("town_everywhere"\)/.test(twn),
            '⛑⛑ …and the water and the fences opt OUT of it, because a wall is the MAP\'s',
            'filed by position they all land in the square and the sea becomes walkable');
        }

        /* ══ 44. NOBODY WALKS THROUGH BARK ══════════════════════════════════════════════════
           2026-09-28. The trunks went solid on 09-26 but only the PLAYER and Princess were ever
           stopped by them: a person's `patrol` and Milo's `_pace` both moved by assigning a
           position outright, and the check they needed was sitting on TownDog three functions
           away from one of them. It lives on TownNPC now and a walker inherits it by walking.
           Verified in the engine, square window, 16 assertions: a person and a dog each driven
           into real geometry for 900 frames, 0 frames left standing inside anything, both still
           able to slide round it. Five mutants armed, five killed — including one that shrank
           the walker's own probe circle, which SURVIVED until the probe stopped asking the code
           under test to mark its own homework. */
        {
          const npcW = rd('npc.gd'), dogW = rd('dog.gd');
          const bareW = (src) => src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
          ok(/func _blocked\(at: Vector2\) -> bool:/.test(npcW)
            && /func _step_toward\(want: Vector2\) -> Vector2:/.test(npcW),
            '⛑⛑ TownNPC owns the collision check, so every walker in town inherits it',
            'it used to live on TownDog, which is why the people walked through trees');
          ok(!/func _blocked\(/.test(bareW(dogW)) && !/func _step_toward\(/.test(bareW(dogW)),
            '…and TownDog no longer carries a second copy of it  [[one-fix-every-instance]]');
          /* ⚠⚠ THE PROBE IS NOT THE BODY. A dog fits through gaps a person does not. */
          ok(/func _foot_r\(\) -> float:\s*\n\s*return FOOT_R/.test(npcW),
            '⚠ a person probes with their own footprint');
          ok(/func _foot_r\(\) -> float:\s*\n\s*return PAW_R/.test(dogW)
            && /const PAW_R := 9\.0/.test(dogW),
            '…and a dog overrides it narrower  (9 against 14), so she is not a short human');
          /* ⛑⛑ THE TWO GAITS THAT DID NOT CALL IT. Both are a position assignment away from
             being the bug again, and neither has a test that would notice by looking. */
          const patW = fnGd(npcW, '_process');
          ok(/_step_toward\(_base \+ patrol/.test(patW)
            && !/position = _base \+ patrol/.test(bareW(patW)),
            '⛑⛑ a person\'s patrol STEPS, it does not assign a position',
            'assigning it walks them through trunks, fences, houses and each other');
          const paceW = fnGd(dogW, '_pace');
          ok(/_gait \+= _step_toward\(/.test(paceW)
            && !/global_position = _to|global_position = to/.test(bareW(paceW)),
            '⛑⛑ …and Milo\'s pace does too — the one gait in dog.gd that never checked');
          /* ⚠⚠ A GAIT PACED OFF THE STEP REQUESTED skates on the spot against a wall. */
          ok(/-> Vector2:/.test(fnGd(npcW, '_step_toward'))
            && /return global_position - was/.test(fnGd(npcW, '_step_toward')),
            '⚠⚠ _step_toward returns how far they ACTUALLY got, not how far they asked',
            'paced off the request, the legs run while the body is against a tree');
          ok(/_gait \+= \(global_position - was\)\.length\(\)/.test(fnGd(dogW, '_walk_to')),
            '…and _walk_to still measures the same way it always did');
        }

        /* ══ 45. A CROSSING LOOKS LIKE ONE ══════════════════════════════════════════════════
           2026-09-28. The five windows landed working and arrived HARD — you walked onto a seam
           and the town was instantly a different town, which reads as a stutter rather than a
           journey. fade.gd is the quarter second that fixes it: the window you leave fades to
           black and dies black, the one you arrive in is born black and clears.
           ⚠⚠ IT IS TWO NODES BECAUSE change_scene_to_file FREES THE SCENE. Nothing can live
           across the swap, so both ends are opaque at the hand-over and the seam is invisible. */
        {
          const fd = rd('fade.gd'), twF = rd('town.gd');
          ok(/class_name TownFade/.test(fd) && /extends CanvasLayer/.test(fd),
            '⭐ a seam crossing goes dark first  (fade.gd)');
          ok(/const OVER_ALL := 200/.test(fd),
            '⚠⚠ …on a layer above everything  (the highest else in the game is photo.gd at 108)');
          /* ⛑⛑ A SEAM FIRES EVERY PHYSICS FRAME YOU STAND ON IT, and change_scene_to_file does
             not swap until idle — so the ~10 ticks inside the fade would each queue another. */
          ok(/static func busy\(\) -> bool:/.test(fd) && /if busy\(\):\s*\n\s*return/.test(fd),
            '⛑⛑ …and a second crossing cannot start while one is running');
          ok(/_busy_us/.test(fd) && /Time\.get_ticks_usec\(\) - _busy_us < BUSY_US/.test(fd),
            '⚠ …a TIMESTAMP not a flag, so a fade that never hands over unblocks itself',
            'a stuck bool would wedge every future crossing shut  [[down-never-stuck]]');
          ok(/then\.call\(\)/.test(fnGd(fd, 'cross')),
            '⚠⚠ …and it still crosses if it cannot fade  (a transition may not eat the journey)');
          ok(/add_to_group\("town_cover"\)/.test(fd),
            '⚠ the feet stop while it goes dark, through the town\'s existing cover');
          /* ⚠⚠ uncovered() STARTS A 150ms WINDOW IN WHICH covered() IS STILL TRUE. The fade IN
             never covered anybody, so ringing it there freezes the feet on arrival. */
          /* ⚠ COMMENTS STRIPPED FIRST. The note explaining why this call must NOT be here says
             its name, and a regex reading the raw function cannot tell a warning from a bug. */
          const doneF = fnGd(fd, '_done').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
          ok(!/TownZone\.uncovered\(\)/.test(doneF),
            '⛑⛑ …and the fade IN never calls uncovered(), which would freeze the feet it frees');
          ok(/TownFade\.landing\(self\)/.test(fnGd(twF, '_after_ready')),
            '…and the window you arrive in clears from black');
          ok(/if not _landed/.test(fnGd(fd, 'landing')),
            '⚠ …only when a SEAM put you there — a save or a house door opens on the town');
          /* ⚠⚠ NOTHING IS DECIDED UNTIL THE SCREEN IS BLACK. Setting the region up front would
             leave the statics describing a window that is not on screen for a fifth of a second. */
          const seamF = twF.slice(twF.indexOf('class TownSeam'));
          ok(/TownFade\.cross\(self, func\(\) -> void:/.test(seamF)
            && seamF.indexOf('TownFade.cross') < seamF.indexOf('CheckerTown.region = to_region'),
            '⛑⛑ the seam decides nothing until the fade has finished',
            'region set before the swap describes a window nobody is looking at yet');
        }

        /* ══ 46. THE TOWNSFOLK SHIP AS A PICTURE ════════════════════════════════════════════
           2026-09-28. Baking the idle bank at load cost 64 GPU readbacks and kept a whole rig
           alive while they happened. MEASURED, desktop GPU, same scene both ways:
             baking (as shipped 09-27)   first cell frame 9, all 64 at frame 513  (8.5 seconds)
             loading the atlas           first cell frame 1, all 64 at frame 1
           For 8.5 seconds every NPC was falling back to a cell of the wrong facing. The atlas
           costs 245 KB of PNG (2048x512, 19.7% of it figure) and +229 KB on a 977 KB pck —
           about 2% of what a player actually downloads, against a 37.7 MB engine.
           ⚠⚠ THE BAKE IS THE FALLBACK, NOT DEAD CODE. Proved by deleting the atlas: the town
           still fills with people, off ImageTextures instead of AtlasTextures. */
        {
          const sh = rd('people_sheet.gd');
          ok(/const SHEET := "res:\/\/art\/people_idle\.png"/.test(sh)
            && fs.existsSync(GDF('people_idle.png')),
            '⭐ the idle bank ships as one atlas instead of 64 readbacks at load');
          ok(fs.existsSync(GDF('people_idle.png.import')),
            '⚠ …and its .import rides along, or the export has a PNG nothing can load');
          const rdy = fnGd(sh, '_ready');
          ok(/if _load_sheet\(\):\s*\n\s*return/.test(rdy) && /_bake_all\(\)/.test(rdy),
            '⛑⛑ …and a missing or stale atlas BAKES instead, rather than emptying the town',
            'generated art must never be the only way to have a body  [[down-never-stuck]]');
          /* ⚠⚠ THE LAYOUT IS A CONTRACT SHARED WITH THE GENERATOR. Slice it differently from
             the way it was baked and everybody has a body, a shadow and the wrong face. */
          const ld = fnGd(sh, '_load_sheet');
          ok(/var slot := f \* IDLES \+ i/.test(ld),
            '⚠⚠ …sliced with the same arithmetic it was baked with  (slot = facing * IDLES + idle)');
          ok(/tex\.get_width\(\) != want_w \|\| tex\.get_height\(\) != want_h/.test(ld)
            || /tex\.get_width\(\) != want_w or tex\.get_height\(\) != want_h/.test(ld),
            '⚠ …and a sheet of the wrong SIZE is refused, not sliced into garbage');
          ok(/AtlasTexture/.test(ld) && /at\.atlas = tex/.test(ld),
            '⭐ …as 64 AtlasTextures into ONE image, so there is one texture in memory');
          ok(/static func filled\(\) -> int:/.test(sh),
            '⚠ filled() counts CELLS, not the array\'s size  (resize fills it with nulls)');
        }

        /* ══ 47. PRINCESS WAITS OUTSIDE THE ASSEMBLY ════════════════════════════════════════
           2026-09-28, his: *"can you have her wait outside the assembly for me?"* — chosen over
           making her a fixture and over teaching a follower to cross a seam. She is a NORTH
           character now: she stands at her post until you come up the road, heels while you are
           there, and is back at the post next time you climb it. Nothing about her was deleted.

           ⛑⛑ THE BUG THIS CLOSES IS A DOG WALKING OFF THE PAINTED MAP. A dog has no seam to
           walk through, and both of her destinations are in other windows — the home door is in
           the square, the dock is in the south. Measured with the guard reverted: at curfew she
           walks 893 units OUTSIDE the north window and ends on HOME_AT at (-246, 433), in full
           view, across a thousand units of unfurnished sand.
           ⚠⚠ NOTHING IN dog.gd CHANGED. Vector2.ZERO already meant exactly this in both places:
           an empty door_home skips the walk and steps her out where she stands, and an empty
           `water` is the first thing _water_night() tests. The fix is withholding a destination
           she cannot reach, not teaching her a new behavior.
           Verified in the engine over a full day of the clock: 14 assertions, midday through
           curfew and back to morning, sampling her position EVERY frame — 0 units outside the
           window at any point. Mutant armed and killed. */
        {
          const twP = rd('town.gd');
          const gk = fnGd(twP, '_furnish_gatekeepers');
          ok(/dog\.position = HALL_AT \+ Vector2\(210\.0, 120\.0\)/.test(gk),
            '⭐ Princess waits outside the Assembly  (his pick, 2026-09-28)');
          /* ⚠⚠ ASKED PER WINDOW, NOT HARD-CODED TO THE NORTH — move her and the door returns. */
          ok(/if region_of\(wet\) == region:\s*\n\s*dog\.water = wet/.test(gk),
            '⛑⛑ …and the dock is only given to her if it is in THIS window',
            'the dock is in the south: unguarded she walks out of the north to reach it');
          ok(/if region_of\(HOME_AT\) == region:\s*\n\s*dog\.door_home = HOME_AT/.test(gk),
            '⛑⛑ …and so is the home door  (it is in the square)',
            'measured unguarded: 893 units outside the window, ending on HOME_AT');
          /* ⚠ THE SENTINELS town.gd IS RELYING ON. If either stops meaning "nowhere", the
             guard above silently becomes a dog with no home and no water instead of a dog
             who stays put — and both read the same from the outside on a quiet afternoon. */
          const dogP = rd('dog.gd');
          ok(/if water == Vector2\.ZERO or not TownClock\.is_dark\(\):/.test(fnGd(dogP, '_water_night')),
            '⚠⚠ …and an empty `water` still means no water night');
          ok(/door_home != Vector2\.ZERO and not _walk_to\(door_home/.test(fnGd(dogP, '_process')),
            '⚠⚠ …and an empty door_home still means "step out where you stand"');
          ok(/if door_home != Vector2\.ZERO:\s*\n\s*global_position = door_home/.test(fnGd(dogP, '_step_in')),
            '⚠ …and coming back on duty does not teleport her to a door in another window  (an empty door_home is nowhere)');
          /* ⚠ SHE IS STILL THE COMPANION. The whole point of his pick over the other two. */
          ok(/"companion": true/.test(dogP),
            '⭐ …and she is still a companion — she heels while you are up there');
        }

        /* ⚠⚠ CANON, RULED 2026-08-14: nobody tells her and nobody knows. The beat lines are
           the easiest place in the project to break it, because they are narration. */
        ok(!/tilt|planet|\bBill\b|queen/i.test(st.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')),
          '⚠⚠ no beat explains what Princess is doing  [[private/_pjcc/notes.md — WHO KNOWS]]');
      }
      }
    } else {
      ok(false, 'the Godot project is missing from ' + GD);
    }
    /* ══ THE TRIAL (his 12-15: "a trial version of checker town. You can only be in the Checker House. Once you leave,
       trial run is over. can be used inifitely") ══ The front door's "i" opens it (test:style). */
    {
      const fmT = (/^---\n([\s\S]*?)\n---\n/.exec(TRIAL_SRC) || ['', ''])[1];
      ok(/^permalink: \/games\/checker-house\/$/m.test(fmT) && /^sitemap: false$/m.test(fmT) && /^noindex: true$/m.test(fmT)
          && !/^locked:/m.test(fmT) && !/pjcc\.proto\.key|pjcc\.nrun\.clean|id="proto-gate"/.test(TRIAL_SRC),
        'the trial is a page of its own, open to anyone: no gate, out of the sitemap and out of search',
        TRIAL_SRC ? '' : 'games/checker-house/index.html is missing');
      const gsT = (() => { try { return fs.readFileSync(path.join(GD, 'core/game_state.gd'), 'utf8'); } catch (e) { return ''; } })();
      const said = (/postMessage\('([^']+)'/.exec(gsT) || [])[1];
      ok(!!said && TRIAL_SRC.includes("if (d === '" + said + "') over();"),
        '…and the page listens for the very word the game posts when you leave the house', said || 'the game posts nothing');
      const tp = await browser.newPage();
      const built = [];
      const hits0 = FILE_HITS.length;
      try {
        await tp.goto('http://localhost:' + PORT + '/ch/', { waitUntil: 'load', timeout: 20000 });
        for (let round = 0; round < 3; round++) {
          await tp.click('#ct-load');
          await tp.waitForSelector('iframe', { timeout: 5000 });
          const f = await tp.evaluate(() => { const x = document.querySelector('iframe'); return { src: x.getAttribute('src'), sb: x.getAttribute('sandbox') }; });
          await tp.evaluate(() => window.postMessage('ct-trial-over', '*'));
          await new Promise((r) => setTimeout(r, 200));
          f.still = await tp.evaluate(() => !!document.querySelector('iframe') && !document.querySelector('.ct-over'));
          await tp.evaluate(() => document.querySelector('iframe').contentWindow.postMessage('go', '*'));
          await tp.waitForSelector('.ct-over', { timeout: 5000 }).catch(() => null);
          f.end = await tp.evaluate(() => ({ frames: document.querySelectorAll('iframe').length,
            said: ((document.querySelector('.ct-over') || {}).textContent || '').trim() !== '',
            again: !!document.querySelector('#ct-stage #ct-load'), focused: (document.activeElement || {}).id || '',
            list: !!document.querySelector('#ct-stage #ct-list') }));
          if (f.end.list) { await tp.click('#ct-list'); await new Promise((r) => setTimeout(r, 150)); f.listed = await tp.evaluate(() => (document.activeElement || {}).id || ''); }
          built.push(f);
        }
      } catch (e) {
        built.push({ error: String(e && e.message || e) });
      } finally { await tp.close(); }
      const shut = (f) => f && /^\/assets\/games\/checker-town\/index\.html\?trial=1$/.test(f.src || '') && typeof f.sb === 'string'
        && /\ballow-scripts\b/.test(f.sb) && !/allow-same-origin|allow-top-navigation|allow-popups/.test(f.sb);
      ok(built.length === 3 && built.every(shut),
        '⛑ the trial plays the real build, told ?trial=1, in a frame sandboxed to its scripts: no same origin (the account, the site\'s storage and every save stay out of reach), no navigating the page, no popups',
        JSON.stringify(built.map((f) => f.error || f.src + ' [' + f.sb + ']')));
      ok(built.length === 3 && built.every((f) => f.still), '…a word from anywhere but its own frame ends nothing');
      ok(built.length === 3 && built.every((f) => f.end && f.end.frames === 0 && f.end.said && f.end.again && f.end.focused === 'ct-load'),
        '…its own frame\'s word does: the frame is gone, the page says so and offers it again, focused, three times running',
        JSON.stringify(built.map((f) => f.end || f.error)));
      ok(built.length === 3 && built.every((f) => f.end && f.end.list && f.listed === 'gd-email')
          && /join\.textContent = 'Join the mailing list';/.test(TRIAL_SRC)
          && /id="gd-email"/.test(fs.readFileSync(path.join(ROOT, '_layouts/game.html'), 'utf8')),
        '\u2b50 …and the end is a door (his 12-16, #7): beside Play again, the mailing list, which takes you to the layout\'s own field under the game',
        JSON.stringify(built.map((f) => (f.end ? f.end.list : 'no end') + '/' + (f.listed || ''))));
      const got = FILE_HITS.slice(hits0);
      ok(got.length === 2 && got.includes('index.wasm') && got.includes('index.pck'),
        '\u2b50 the page fetches the engine and the game once for three plays  (his 12-16, #1: a sandboxed frame has no cache, and every Play again was 13 MB)',
        JSON.stringify(got));
      const whT = (() => { try { return fs.readFileSync(path.join(GD, 'web_head.html'), 'utf8'); } catch (e) { return ''; } })();
      ok(/if \(!frame \|\| e\.source !== frame\.contentWindow\) return;/.test(TRIAL_SRC)
          && /if \(d && d\.ct === 'file\?' && FILES\.hasOwnProperty\(d\.name\)\) \{ give\(e\.source, d\.name\); return; \}/.test(TRIAL_SRC)
          && /if \(!\/\[\?&\]trial=1\(\?:&\|\$\)\/\.test\(location\.search\) \|\| self\.origin !== 'null' \|\| window\.parent === window\) return;/.test(whT)
          && /if \(e\.source !== window\.parent \|\| e\.origin !== home \|\| !d \|\| d\.ct !== 'file'/.test(whT),
        '\u26d1 …handed to its own frame alone, and taken by the game only in a sandbox, only from the site\'s own page  (unsandboxed, a stranger framing it could hand it code that runs as the site)');
      ok(/animation: ct-tick 1s steps\(12\) infinite;/.test(whT) && /if \(\/\[\?&\]trial=1\(\?:&\|\$\)\/\.test\(location\.search\)\) soon\(sub\);/.test(whT)
          && /sub\.textContent = 'Setting up the town\. The first visit takes a few seconds\.';/.test(whT),
        '\u2b50 the loading screen keeps moving through the browser\'s busy seconds (a ring that ticks 12 times a second), and the trial says what the wait is  (his 12-16, #2)');
      /* ⭐ HIS 12-16 IN THE GAME: no Journal, four things to try, one game of chess, a look outside */
      const rdT = (f) => { try { return fs.readFileSync(path.join(GD, f), 'utf8'); } catch (e) { return ''; } };
      const zT = rdT('core/zone.gd'), tcT = rdT('ui/trial_card.gd'), ctT = rdT('ui/chess_table.gd');
      ok(/if GameState\.trial:\s*_journal\.process_mode = Node\.PROCESS_MODE_DISABLED\s*_card = TrialCard\.new\(\)\s*_hud\.add_child\(_card\)\s*else:\s*_hud\.add_child\(_journal_tab\(\)\)/.test(fnGd(zT, '_build_hud'))
          && /return _finger\(\) and not GameState\.trial/.test(fnGd(ctT, '_map_on')) && /if GameState\.trial and keys\.text\.ends_with\(" map"\):/.test(ctT),
        '\u2b50 no Journal in the trial (his 12-16: "hiding the journal entirely ( it\'s too much; we need to pare it down)"): no tab, J and M open nothing, no Map at its table');
      const tries = ((/const TRIAL_TRIES := \[([^\]]*)\]/.exec(gsT) || [])[1] || '').replace(/[" ]/g, '');
      const card = [...tcT.matchAll(/^\t\["(\w+)", "[^"]+"\],$/gm)].map((m) => m[1]).join(',');
      ok(card === 'lamp,dream,meditate,chess' && tries === card && /GameState\.trial_mark\("lamp"\)/.test(rdT('rooms/home.gd'))
          && /trial_mark\("dream" if here\.scene_file_path == TRIAL_ALSO\[0\] else "meditate"\)/.test(fnGd(gsT, '_trial_watch'))
          && /challenge\.challenge_resolved\.connect\(_trial_game\)/.test(gsT) && /trial_mark\("chess"\)/.test(fnGd(gsT, '_trial_game'))
          && /draw_polyline\(tick, GOLD/.test(tcT),
        '\u2b50 what to try stands in its corner, each thing ticked as it is done: the lamp, the dream, the meditation and a game  (his 12-16, #6; the tick is drawn: the web font has no \u2713)', card);
      ok(/if GameState\.trial:\s*return "one game in the trial" if GameState\.trial_played else ""/.test(fnGd(rdT('core/state/state_ladder.gd'), 'rating_short'))
          && /trial_played = true/.test(fnGd(gsT, '_trial_game')),
        '\u2b50 one game of chess in the trial (his 12-16, #5): Milo or Argus at any rating, then every seat says so');
      ok(/const TRIAL_OUTSIDE := "res:\/\/town\/town\.tscn"/.test(gsT) && /const OUTSIDE_SECS := 3\.0/.test(gsT)
          && /get_tree\(\)\.create_timer\(OUTSIDE_SECS \+ TownFade\.IN\)\.timeout\.connect\(_trial_over\.bind\(true\)\)/.test(fnGd(gsT, '_trial_watch'))
          && /out\.scene_path = "res:\/\/town\/town\.tscn"/.test(rdT('rooms/checker_room.gd')),
        '\u2b50 walking out shows the town for 3 s, then its black fades in  (his 12-16, #8); the house\'s own door is the way there');
    }
    /* ⭐ HIS 12-16: "the movement is real choppy", and the tables' first open froze. Measured on his PC: Select a Character
       46 fps → 60; the 3D board's first frame 1.4 s → 0.6 s, the sand table's 1.2 s → 0.9 s; only shadow edges moved. */
    {
      const rdG = (f) => { try { return fs.readFileSync(path.join(GD, f), 'utf8'); } catch (e) { return ''; } };
      const b3G = rdG('ui/board3d.gd'), sdG = rdG('ui/sand_table.gd'), plG = rdG('player/player.gd'), csG = rdG('ui/character_select.gd');
      ok((b3G.match(/StandardMaterial3D\.new\(\)/g) || []).length === 2 && /StandardMaterial3D\.new\(\)/.test(fnGd(b3G, 'lit'))
          && /StandardMaterial3D\.new\(\)/.test(fnGd(b3G, 'mark_mat')) && !/StandardMaterial3D\.new\(\)/.test(sdG)
          && /return Board3D\.lit\(col, rough\)/.test(fnGd(sdG, '_flat'))
          && /key\.directional_shadow_mode = DirectionalLight3D\.SHADOW_ORTHOGONAL/.test(b3G) && /_key\.directional_shadow_mode = DirectionalLight3D\.SHADOW_ORTHOGONAL/.test(sdG),
        '\u26d1 every material on both 3D tables is one of two recipes (Board3D.lit, Board3D.mark_mat), lit by one shadow split  (each new one is a shader compiled while the table freezes)');
      ok(/if n is CharacterSelect or n is TownTable:\s*return SubViewport\.UPDATE_DISABLED/.test(fnGd(plG, '_rig_mode'))
          && /const SETTLE := 0\.5/.test(csG) && /body\.render_target_update_mode = \(SubViewport\.UPDATE_ALWAYS if _t - _lit_t\[i\] < SETTLE\s*else SubViewport\.UPDATE_DISABLED\)/.test(csG),
        '\u26d1 his picture rests under the cards and the tables, and a card\'s portrait rests half a second after it was lit  (three 3D passes a frame ran Select a Character at 46 fps on his PC)');
    }
    /* ⛑ THE REAL BUILD ON THE REAL TRIAL PAGE, ITS FRAME 0 WIDE FOR 400 ms WHILE THE FIRST LINE IS UP (12-15: aspect
       "expand" divided by zero and the house was never drawn again). Drawn = colors on a 16x10 grid over the middle, each
       channel to 32 levels: a room measured 48-51, the pick 30, a gray world or a box over everything 1. */
    {
      REAL_TRIAL = true;
      const nap = (ms) => new Promise((r) => setTimeout(r, ms));
      const gl = await puppeteer.launch({ executablePath: exe, headless: 'new',
        args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
      const said = [];
      let up = false, colors = -1, hits1 = 0;
      try {
        const zp = await gl.newPage();
        await zp.setViewport({ width: 1280, height: 900 });
        zp.on('console', (m) => said.push(m.text()));
        // ⛑ GODOT'S STOCK WEB ENGINE COMPILES 4 CATCH-ALL PROGRAMS (no DISABLE_LIGHT* define) PER 3D MATERIAL SETUP THE
        // MOMENT IT EXISTS, ~2.3 s EACH ON WINDOWS (12-16); the game's own (godot_web/) compiles only what is drawn.
        // Counted inside the game's own frame.
        await zp.evaluateOnNewDocument(() => {
          if (typeof WebGL2RenderingContext === 'undefined') return;
          const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap();
          const ss = P.shaderSource, at = P.attachShader, gp = P.getProgramParameter;
          P.shaderSource = function (s, t) { src.set(s, t); return ss.call(this, s, t); };
          P.attachShader = function (p, s) { if (!att.has(p)) att.set(p, []); att.get(p).push(s); return at.call(this, p, s); };
          P.getProgramParameter = function (p, q) {
            if (q === this.LINK_STATUS && !p.__ct) {
              p.__ct = 1;
              const all = (att.get(p) || []).map((s) => src.get(s) || '').join('\n');
              if (all.includes('scene_data')) console.log(/^#define DISABLE_LIGHT/m.test(all) ? 'CT drawn' : 'CT catch-all');
            }
            return gp.call(this, p, q);
          };
        });
        hits1 = FILE_HITS.length;
        await zp.goto('http://localhost:' + PORT + '/ch/', { waitUntil: 'load', timeout: 20000 });
        await zp.click('#ct-load');
        for (let i = 0; i < 240 && !up; i++) {
          const f = zp.frames().find((x) => x !== zp.mainFrame() && /checker-town\/index\.html/.test(x.url()));
          up = !!f && await f.evaluate(() => !!document.querySelector('canvas') && !document.getElementById('status')).catch(() => false);
          if (!up) await nap(250);
        }
        if (up) {
          await nap(2500);
          await zp.keyboard.press('Enter');
          await nap(3000);
          await zp.evaluate(() => new Promise((done) => {
            const f = document.querySelector('iframe'), was = f.style.width;
            f.style.width = '0px';
            setTimeout(() => { f.style.width = was; done(); }, 400);
          }));
          await nap(2500);
          const box = await zp.$eval('iframe', (f) => { const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
          // ⚠ captureBeyondViewport false: puppeteer's default resizes the page to shoot it, and that made the frame 0 wide
          const png = await zp.screenshot({ clip: box, captureBeyondViewport: false, encoding: 'base64' });
          colors = await zp.evaluate(async (src) => {
            const img = new Image();
            await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = src; });
            const c = document.createElement('canvas');
            c.width = img.width; c.height = img.height;
            const g = c.getContext('2d');
            g.drawImage(img, 0, 0);
            const seen = new Set();
            for (let i = 0; i < 16; i++) for (let j = 0; j < 10; j++) {
              const d = g.getImageData(Math.round(img.width * (0.1 + 0.8 * i / 15)), Math.round(img.height * (0.15 + 0.6 * j / 9)), 1, 1).data;
              seen.add((d[0] >> 3) + ',' + (d[1] >> 3) + ',' + (d[2] >> 3));
            }
            return seen.size;
          }, 'data:image/png;base64,' + png);
        }
      } catch (e) {
        said.push('THREW ' + (e && e.message || e));
      } finally { await gl.close(); REAL_TRIAL = false; }
      const refused = said.filter((t) => /isfinite|THREW/.test(t));
      ok(up && refused.length === 0 && colors >= 12,
        '⛑ the real build on the trial page lives through its frame going 0 wide: no size the engine refused, and the room still drawn',
        JSON.stringify({ up, refused: refused.length, colors, first: (refused[0] || '').slice(0, 120) }));
      const realGot = FILE_HITS.slice(hits1);
      ok(up && realGot.length === 2 && realGot.every((h) => !/ from /.test(h)),
        '\u2b50 …and the real build plays off the page\'s own fetch: its frame asks the network for neither file  (his 12-16, #1)',
        JSON.stringify(realGot));
      const catchAll = said.filter((t) => t === 'CT catch-all').length, drawn = said.filter((t) => t === 'CT drawn').length;
      ok(up && catchAll === 0 && drawn >= 1 && drawn <= 2,
        '⛑ the trial\'s house compiles only the 3D shaders it draws (the game\'s own web engine, godot_web/: Godot\'s stock one was 17 s to a first visit on Windows, ours 7.5), and those for one material setup (TownPlayerModel.lean_material)',
        catchAll + ' catch-all and ' + drawn + ' drawn 3D programs');
    }
  } finally {
    await browser.close();
    server.close();
  }

  process.exit(report('CHECKER TOWN — the seam the site answers through', results, []) ? 0 : 1);
})();
