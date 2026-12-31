/* sql.check.js — npm run test:sql (in npm test). The setup docs' SQL run for real, in PGlite (Postgres compiled to
   WASM), in the order Nate ran them, then ALL run again; then players act on it through the roles Supabase gives them.
   Nothing leaves the machine.
     ⛑ #1 a player writes only their name and their look: credits, both ratings and every puzzle number are the server's
     ⛑ add_credits nets at most 2,000 a day, what the day spent coming back first (the altar), and spending stops at zero;
       gifts, referrals and the Park Tables settle still work
     ⛑ settle_puzzle is PJCC.settlePuzzle to the digit, over a thousand random solves
     ⛑ a retried settle counts once; an import lands once, capped, and never lowers anything
     ⛑ re-running any doc after the lock keeps the lock (12-30: supabase-setup.sql would have put the uncapped add_credits back)
     ⛑ #59 the Park Tables referee is PJCCChess move for move (perft, every position of random games, every ending), and the
           server takes only what happened: its own FEN, a legal move, a result the game shows, a flag by its own turn */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function ok(cond, what, why) {
  if (cond) { pass++; console.log('  ✓ ' + what); return; }
  fail++;
  console.log('  ✗ ' + what + (why !== undefined ? '   ' + why : ''));
}

// the first ```sql block after a heading
function blockAfter(file, heading) {
  const md = read(file), i = md.indexOf(heading);
  if (i < 0) throw new Error(file + ': no heading "' + heading + '"');
  const m = md.slice(i).match(/```sql\n([\s\S]*?)```/);
  if (!m) throw new Error(file + ': no sql under "' + heading + '"');
  return m[1];
}
// the order the live database got them; the lock last
const DOCS = [
  ['docs/supabase-setup.sql', () => read('docs/supabase-setup.sql')],
  ['docs/username-moderation-setup.sql', () => read('docs/username-moderation-setup.sql')],
  ['docs/park-tables-setup.md Step 1', () => blockAfter('docs/park-tables-setup.md', '## Step 1')],
  ['docs/park-tables-setup.md Step 2', () => blockAfter('docs/park-tables-setup.md', 'Then (replace with YOUR id')],
  ['docs/park-tables-setup.md v3', () => blockAfter('docs/park-tables-setup.md', '## v3')],
  ['docs/credit-gifts-setup.md', () => blockAfter('docs/credit-gifts-setup.md', '## Run it')],
  ['docs/follows-setup.md', () => blockAfter('docs/follows-setup.md', '## Run it')],
  ['docs/puzzle-reports-setup.md', () => blockAfter('docs/puzzle-reports-setup.md', '## Step 1')],
  ['docs/rating-lock-setup.md', () => blockAfter('docs/rating-lock-setup.md', '## Step 1')]
];

// what Supabase gives every project before any doc runs
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;`;

// the client's own math, signed out: pjcc-profile.js in a bare scope, as ladders.check.js boots it
function bootClient(store) {
  const SRC = read('assets/js/pjcc-profile.js');
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const win = { localStorage, location: { search: '', origin: 'https://chesswild.com' } };
  const doc = { createElement: () => ({ setAttribute() {}, appendChild() {}, style: {} }),
    head: { appendChild() {} }, body: { appendChild() {} },
    getElementById: () => null, querySelectorAll: () => [], addEventListener() {} };
  new Function('window', 'document', 'localStorage', 'URLSearchParams', 'navigator', SRC)
    (win, doc, localStorage, URLSearchParams, { userAgent: 'node' });
  return win.PJCC;
}

const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { unaccent } = await import('@electric-sql/pglite/contrib/unaccent');
  const db = new PGlite({ extensions: { unaccent } });
  await db.exec(SUPABASE);

  async function as(uid, sql, params) {
    await db.exec(uid ? 'set role authenticated' : 'set role anon');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid || '']);
    try { return await db.query(sql, params || []); }
    finally { await db.exec('reset role'); }
  }
  async function refused(uid, sql, params) {
    try { await as(uid, sql, params); return null; } catch (e) { return (e.code || '') + ' ' + e.message; }
  }
  // the first value of the first row, or 'ERR …': a check whose call throws fails by its own name, not the run
  async function val(uid, sql, params) {
    try { const row = (await as(uid, sql, params)).rows[0]; return row ? Object.values(row)[0] : undefined; }
    catch (e) { return 'ERR ' + (e.code || '') + ' ' + e.message; }
  }
  const sys = async (sql, params) => (await db.query(sql, params || [])).rows;

  console.log('\n── THE SETUP DOCS, RUN FOR REAL ──────────────────────────\n');
  await sys('insert into auth.users (id) values ' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((n) => "('" + U(n) + "')").join(', '));
  // the live database: every doc but the lock, and two players already on it
  for (const [name, get] of DOCS.slice(0, -1)) {
    try { await db.exec(get()); } catch (e) { ok(false, name + ' runs', e.message); process.exit(1); }
  }
  ok(true, 'the ' + (DOCS.length - 1) + ' blocks already on the live database run');
  // …and the add_credits it still has: the first supabase-setup.sql's, uncapped
  await db.exec(`create or replace function add_credits(amount int) returns int language sql security definer set search_path = public as $$
    update profiles set credits = credits + amount, updated_at = now() where id = auth.uid() returning credits; $$;`);
  await as(U(1), "insert into profiles (id, codename) values ($1, 'Alpha')", [U(1)]);
  await as(U(2), "insert into profiles (id, codename) values ($1, 'Bravo')", [U(2)]);
  ok(!(await refused(U(1), 'update profiles set credits = 999999, pjcc_rating = 2400 where id = $1', [U(1)]))
    && await val(U(1), 'select add_credits(1000000)') === 1999999,
    'without the lock, a player types their own credits and rating, or adds a million (item 1)');
  await sys('update profiles set credits = 0, pjcc_rating = 250 where id = $1', [U(1)]);
  try { await db.exec(DOCS[DOCS.length - 1][1]()); await db.exec(DOCS[DOCS.length - 1][1]()); ok(true, 'the lock runs, and runs again'); }
  catch (e) { ok(false, 'the lock runs, and runs again', e.message); process.exit(1); }
  // ⚠ the others AFTER the lock, as Nate would re-run one: run last, the lock would put back whatever they undid
  for (const [name, get] of DOCS.slice(0, -1)) {
    try { await db.exec(get()); } catch (e) { ok(false, name + ' runs again', e.message); process.exit(1); }
  }
  ok(true, 'after the lock, the other ' + (DOCS.length - 1) + ' blocks run again');

  console.log('\n── #1 A PLAYER WRITES ONLY THEIR NAME AND THEIR LOOK ─────\n');
  const cols = (await sys("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' order by 1"))
    .map((r) => r.column_name);
  const MINE = ['codename', 'companion', 'updated_at'];
  const open = [];
  for (const c of cols.filter((c) => MINE.indexOf(c) < 0)) {
    const r = await refused(U(1), 'update profiles set ' + c + ' = ' + c + ' where id = $1', [U(1)]);
    if (!r || r.indexOf('42501') !== 0) open.push(c);
  }
  ok(open.length === 0, 'every column but ' + MINE.join(', ') + ' is the server\'s  [' + (cols.length - MINE.length) + ' locked]',
    open.length ? 'still writable: ' + open.join(', ') : undefined);
  ok(!(await refused(U(1), "update profiles set companion = '{\"look\":{}}', updated_at = now() where id = $1", [U(1)])),
    '…and the look is still the player\'s own');
  ok(!(await refused(U(1), "update profiles set codename = 'Alpha' where id = $1", [U(1)])), '…and so is the codename');
  ok((await refused(U(3), "insert into profiles (id, codename, credits) values ($1, 'Charlie', 100000)", [U(3)]) || '').indexOf('42501') === 0,
    'a new player cannot be born rich');
  ok(!(await refused(U(3), "insert into profiles (id, codename) values ($1, 'Charlie') returning *", [U(3)])),
    '…and signs up exactly as the site does it (id + codename, then reads the row back)');
  const chk = await sys(blockAfter('docs/rating-lock-setup.md', '## Step 2'));
  ok(chk.length === 1 && Object.values(chk[0]).every((v) => v === true), 'the doc\'s own Step 2 check reads all true', JSON.stringify(chk[0]));

  console.log('\n── CREDITS: A DAY NETS AT MOST 2,000 ─────────────────────\n');
  const credits = async (uid) => (await sys('select credits from profiles where id = $1', [uid]))[0].credits;
  const pay = (n) => val(U(1), 'select add_credits($1)', [n]);
  ok(await pay(5) === 5, 'a game pays: +5');
  ok(await pay(1600) === 1605, 'a big payout lands in one call  [1605]', await credits(U(1)));
  ok(String(await pay(396)).indexOf('one day pays') > 0, 'a day pays at most 2,000');
  ok(await pay(395) === 2000, '…to the credit');
  await sys("update profiles set credits_day = credits_day - 1 where id = $1", [U(1)]);
  let got = await pay(7);
  ok(got === 2007, 'and the next day pays again', got);
  ok(await pay(-7) === 2000, 'spending is not capped');
  // the altar pays up to 2.7 times an offering: counted gross, a big offering's win is refused and the offering lost
  got = [await pay(-1000), await pay(2680)];
  ok(got[0] === 1000 && got[1] === 3680, '⛑ what a day spends comes back first: an altar offering of 1,000, then its 2,680 win', String(got));
  got = [await pay(321), await pay(320)];
  ok(String(got[0]).indexOf('one day pays') > 0 && got[1] === 4000, '…and the day still nets at most 2,000  [4000]', String(got));
  ok(String(await pay(-4001)).indexOf('Not enough') >= 0, 'spending stops at zero');
  ok(await pay(0) === 4000, 'zero reads the balance');
  ok(String(await val(null, 'select add_credits(5)')).indexOf('ERR 42501') === 0, 'a signed-out visitor cannot call it');
  const before2 = await credits(U(2));
  const g = await val(U(1), "select gift_credits('Bravo', 5)");
  ok(await credits(U(2)) === before2 + 5, 'a gift still moves credits between players', JSON.stringify(g));
  ok(await val(U(3), "select redeem_referral('Alpha')") === 'ok', 'a referral still pays');
  ok((await refused(U(3), 'update profiles set referred_by = null where id = $1', [U(3)]) || '').indexOf('42501') === 0,
    '…and cannot be reset to pay again');

  console.log('\n── THE PUZZLE RATING: THE SERVER\'S MATH IS THE PAGE\'S ────\n');
  // ⚠ 10^x is the one step that is not plain IEEE arithmetic: V8 and each Postgres build bring their own pow(), and
  //   they differ in the last bit at a few exponents (PGlite: 4 of 3,001). So prove a bit can't move a rating: every
  //   (rating, puzzle) a settle can meet, every K and score, with the server's pow one bit low, exact and one bit high.
  const bits = new Float64Array(1), word = new BigInt64Array(bits.buffer);
  const nudge = (x, n) => { bits[0] = x; word[0] += BigInt(n); return bits[0]; };
  const pgPow = new Map((await sys('select d, power(10::float8, d / 400::float8) as p from generate_series(-2500, 400) d'))
    .map((r) => [r.d, r.p]));
  let proved = 0, moved = null;
  const SETTLE_K = [40, 24, 16], SETTLE_S = [0, 0.25, 0.5, 0.6, 1];
  for (let d = -2500; d <= 400 && !moved; d++) {
    const js = Math.pow(10, d / 400), pg = [nudge(pgPow.get(d), -1), pgPow.get(d), nudge(pgPow.get(d), 1)];
    for (let rating = Math.max(300, 100 - d); rating <= Math.min(2600, 2200 - d) && !moved; rating++) {
      for (const k of SETTLE_K) for (const s of SETTLE_S) {
        const page = Math.max(300, Math.min(2600, Math.round(rating + k * (s - 1 / (1 + js)))));
        for (const p of pg) {
          const server = Math.max(300, Math.min(2600, Math.floor(rating + k * (s - 1 / (1 + p)) + 0.5)));
          if (server !== page) { moved = 'rating ' + rating + ' puzzle ' + (rating + d) + ' K ' + k + ' score ' + s; break; }
          proved++;
        }
      }
    }
  }
  ok(!moved && proved > 1e6, 'no settle rounds differently with the server\'s pow() a bit off  [' + proved.toLocaleString('en-US') + ' checked]', moved || undefined);
  // four solvers through the real function: a random walk, a climber, one who falls to the floor, one who wins at the ceiling
  let seed = 20261230;
  const rand = () => {   // mulberry32
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const SCORES = [0, 1, 1, 0.5, 0.6, 0.25];
  const solvers = [
    { uid: U(4), name: 'Delta', n: 300, pr: () => 50 + Math.floor(rand() * 2950), s: () => SCORES[Math.floor(rand() * SCORES.length)] },
    { uid: U(5), name: 'Echo', n: 280, pr: () => 1500 + Math.floor(rand() * 1500), s: () => (rand() < 0.95 ? 1 : 0) },
    { uid: U(6), name: 'Foxtrot', n: 250, pr: () => 100 + Math.floor(rand() * 500), s: () => (rand() < 0.9 ? 0 : rand()) },
    { uid: U(7), name: 'Golf', n: 200, start: [2600, 60, 30], pr: () => 1800 + Math.floor(rand() * 1200), s: () => 1 }
  ];
  let steps = 0, apart = null, low = 9999, high = 0, frozen = 0;
  for (const sv of solvers) {
    await as(sv.uid, "insert into profiles (id, codename) values ($1, $2)", [sv.uid, sv.name]);
    const store = {};
    if (sv.start) {
      await sys('update profiles set puzzle_rating = $2, puzzle_solved = $3, puzzle_clean = $4 where id = $1', [sv.uid].concat(sv.start));
      store['pjcc.puzzle.rating.v1'] = JSON.stringify({ rating: sv.start[0], solved: sv.start[1], clean: sv.start[2], cleanSeeded: true });
    }
    const P = bootClient(store);
    for (let i = 0; i < sv.n && !apart; i++) {
      if (i && i % 60 === 0) {   // a new day on both: of every 60, 50 move the rating
        await sys("update profiles set puzzle_day = puzzle_day - interval '25 hours' where id = $1", [sv.uid]);
        const st = JSON.parse(store['pjcc.puzzle.rating.v1']);
        st.day -= 25 * 3600e3; store['pjcc.puzzle.rating.v1'] = JSON.stringify(st);
      }
      const pr = sv.pr(), s = sv.s();
      const m = P.settlePuzzle(pr, s);
      const c = P.puzzleRating();
      const r = Object(await val(sv.uid, 'select settle_puzzle($1, $2, $3)', [pr, s, sv.name + i]));
      steps++;
      if (r.rated === false) frozen++;
      low = Math.min(low, r.rating); high = Math.max(high, r.rating);
      if (r.rating !== c.rating || r.solved !== c.solved || r.clean !== c.clean || (r.counted && r.rated !== m.rated)) {
        apart = sv.name + ' #' + i + ' puzzle ' + pr + ' score ' + s + ': page ' + [c.rating, c.solved, c.clean] + ' · server ' + [r.rating, r.solved, r.clean];
      }
    }
  }
  ok(!apart && frozen > 0, 'the page and the server agree on every one of ' + steps + ' solves (rating, solved, clean, and the '
    + frozen + ' past a day\'s 50)', apart || undefined);
  // ⚠ no settle reaches 2600 since a puzzle counts at most 1700 (a win there rounds to +0), so Golf STARTS on it
  ok(low === 300 && high === 2600, '…down to the floor, and at the ceiling  [' + low + ' · ' + high + ']');
  // a settle exactly on a half (K 16 × 1/32): Math.round goes up, Postgres' round() to the even neighbor
  await as(U(8), "insert into profiles (id, codename) values ($1, 'Hotel')", [U(8)]);
  await sys('update profiles set puzzle_rating = 1000, puzzle_solved = 60, puzzle_clean = 30 where id = $1', [U(8)]);
  const half = bootClient({ 'pjcc.puzzle.rating.v1': JSON.stringify({ rating: 1000, solved: 60, clean: 30, cleanSeeded: true }) })
    .settlePuzzle(1000, 0.53125).rating;
  const halfS = Object(await val(U(8), "select settle_puzzle(1000, 0.53125, 'half')")).rating;
  ok(half === 1001 && halfS === 1001, 'a settle on exactly a half rounds up on both  [page ' + half + ' · server ' + halfS + ']');
  await sys("update profiles set puzzle_rating = 700, puzzle_solved = 0, puzzle_clean = 0, puzzle_recent = '{}' where id = $1", [U(8)]);

  const settle = (uid, p, s, id) => val(uid, 'select settle_puzzle($1, $2, $3)', [p, s, id]).then(Object);
  const first = await settle(U(4), 900, 1, 'retry'), dup = await settle(U(4), 900, 1, 'retry');
  ok(first.counted === true && dup.counted === false && dup.rating === first.rating && dup.solved === first.solved,
    'a retried settle (same id) counts nothing', JSON.stringify(dup));
  const ring = (await sys('select cardinality(puzzle_recent) as n from profiles where id = $1', [U(4)]))[0].n;
  ok(ring === 64, 'the retry memory keeps the last 64  [' + ring + ']');
  ok((await settle(U(4), 90, 1, 'tiny')).counted === false, 'a puzzle under 100 counts nothing');
  await sys('update profiles set puzzle_hour = now(), puzzle_hour_count = 300 where id = $1', [U(4)]);
  ok(String(await val(U(4), "select settle_puzzle(900, 1, 'hour')")).indexOf('one hour counts') > 0, 'an hour counts at most 300');
  await sys("update profiles set puzzle_hour = now() - interval '61 minutes' where id = $1", [U(4)]);
  const fresh = await settle(U(4), 900, 1, 'hour2');
  const cnt = (await sys('select puzzle_hour_count as n from profiles where id = $1', [U(4)]))[0].n;
  ok(fresh.counted === true && cnt === 1, '…and the next hour starts again at one', cnt);
  ok(String(await val(U(4), 'update profiles set puzzle_rating = 2600 where id = $1', [U(4)])).indexOf('ERR 42501') === 0,
    'nobody types a puzzle rating');
  ok(String(await val(null, "select settle_puzzle(900, 1, 'x')")).indexOf('ERR 42501') === 0, 'a signed-out visitor cannot settle');

  console.log('\n── A CLAIMED SOLVE PAYS NO MORE THAN A REAL ONE ─────────\n');
  await as(U(10), "insert into profiles (id, codename) values ($1, 'Juliet')", [U(10)]);
  const juliet = (rating, n, day) => sys('update profiles set puzzle_rating = $2, puzzle_solved = 60, puzzle_clean = 30, puzzle_day = '
    + day + ', puzzle_day_count = $3 where id = $1', [U(10), rating, n]);
  const browserAt = (rating, n, day) => bootClient({ 'pjcc.puzzle.rating.v1':
    JSON.stringify({ rating: rating, solved: 60, clean: 30, cleanSeeded: true, day: day, dayN: n }) });
  await juliet(1500, 0, 'null');
  const claimed = await settle(U(10), 3000, 1, 'j1');
  await juliet(1500, 0, 'null');
  const hardest = await settle(U(10), 1700, 1, 'j2');
  const claimedPage = browserAt(1500, 0, 0).settlePuzzle(3000, 1).after;
  ok(claimed.rating === 1512 && hardest.rating === 1512 && claimedPage === 1512,
    'a puzzle counts as at most 1700, the hardest the room makes  [3000 claimed: server ' + claimed.rating + ' · page ' + claimedPage + ']');
  await juliet(1500, 49, 'now()');
  const fiftieth = await settle(U(10), 1500, 1, 'j3'), past = await settle(U(10), 1500, 1, 'j4');
  // ⚠ an hour back: a day that starts now cannot tell "a day after the first" from "a day after now"
  const t0 = Date.now() - 3600e3, day = browserAt(1500, 49, t0), m50 = day.settlePuzzle(1500, 1), m51 = day.settlePuzzle(1500, 1);
  ok(fiftieth.rated === true && fiftieth.rating === 1508 && m50.rated === true && m50.after === 1508,
    'the day\'s 50th puzzle still moves the rating  [server ' + fiftieth.rating + ' · page ' + m50.after + ']');
  ok(past.rated === false && [past.rating, past.solved, past.clean].join() === '1508,62,32'
    && m51.rated === false && m51.delta === 0 && [m51.after, m51.solved, m51.clean].join() === '1508,62,32',
    '⛑ the 51st counts as played and moves nothing, on both  [server ' + [past.rating, past.solved, past.clean] + ' · page '
    + [m51.after, m51.solved, m51.clean] + ']');
  ok(Math.abs(m51.reopens - (t0 + 864e5)) < 5e3, '…and the page knows when it moves again: a day after the first');
  await sys("update profiles set puzzle_day = now() - interval '25 hours' where id = $1", [U(10)]);
  const nextDay = await settle(U(10), 1508, 1, 'j5');
  const nextPage = browserAt(1508, 50, t0 - 25 * 3600e3).settlePuzzle(1508, 1);
  ok(nextDay.rated === true && nextDay.rating === 1516 && nextDay.day_count === 1 && Math.abs(Date.parse(nextDay.day_start) - Date.now()) < 6e4
    && nextPage.rated === true && nextPage.after === 1516,
    '…and a day later it moves again, from a new day  [server ' + nextDay.rating + ', ' + nextDay.day_count + ' today · page ' + nextPage.after + ']');

  console.log('\n── A BROWSER\'S HISTORY LANDS ONCE ───────────────────────\n');
  const bring = (uid, r, s, c) => val(uid, 'select import_puzzle_progress($1, $2, $3)', [r, s, c]).then(Object);
  const im = await bring(U(8), 2600, 9000, 9999);
  ok(im.imported && im.rating === 1640 && im.solved === 5000 && im.clean === 5000,
    'an import is capped: rating 1640, solved 5000, clean no higher than solved', JSON.stringify(im));
  const again = await bring(U(8), 1700, 9000, 1);
  ok(again.imported === false && again.rating === 1640, 'a second import is refused', JSON.stringify(again));
  await as(U(9), "insert into profiles (id, codename) values ($1, 'India')", [U(9)]);
  await settle(U(9), 1400, 1, 'i1');
  const before9 = (await sys('select puzzle_rating as r from profiles where id = $1', [U(9)]))[0].r;
  const lower = await bring(U(9), 500, 0, 0);
  ok(lower.imported && lower.rating === before9 && lower.solved === 1, 'an import never lowers anything', JSON.stringify(lower));
  ok(String(await val(null, 'select import_puzzle_progress(1000, 1, 1)')).indexOf('ERR 42501') === 0, 'a signed-out visitor cannot import');

  console.log('\n── THE PARK TABLES STILL SETTLE ──────────────────────────\n');
  const id = await val(U(1), 'select create_match(false, true, null)');
  await val(U(2), 'select claim_match($1)', [id]);
  await val(U(1), "select play_move($1, 'e2e4', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')", [id]);
  await val(U(2), "select finish_match($1, '1-0', 'resignation')", [id]);
  const pr2 = (await sys('select pjcc_rating as a, (select pjcc_rating from profiles where id = $2) as b from profiles where id = $1', [U(1), U(2)]))[0];
  ok(pr2.a === 266 && pr2.b === 234, 'a rated game moves both ratings through the server  [266 · 234]', JSON.stringify(pr2));

  console.log('\n── THE PARK TABLES REFEREE IS THE PAGE\'S ENGINE ──────────\n');
  const C = require(path.join(ROOT, 'assets/js/pjcc-chess.js'));
  const MW = { PJCCChess: C };
  new Function('window', read('assets/js/pjcc-match.js'))(MW);
  const replay = MW.PJCCMatch.replayGame;
  const uci = (m) => C.nameFromSq(m.from) + C.nameFromSq(m.to) + (m.promo ? m.promo.toLowerCase() : '');
  // test-only: a FEN as the referee's state, perft, and the state + legal moves at every ply of a game
  await db.exec(`
    create function pt_t_state(fen text, out b text[], out t text, out c text, out e int) language sql immutable as $$
      select pt_board(fen), split_part(fen, ' ', 2),
        concat(case when strpos(split_part(fen, ' ', 3), 'K') > 0 then 'K' end, case when strpos(split_part(fen, ' ', 3), 'Q') > 0 then 'Q' end,
               case when strpos(split_part(fen, ' ', 3), 'k') > 0 then 'k' end, case when strpos(split_part(fen, ' ', 3), 'q') > 0 then 'q' end),
        case when split_part(fen, ' ', 4) in ('', '-') then -1 else pt_sq(split_part(fen, ' ', 4)) end $$;
    create function pt_t_perft(b text[], t text, c text, e int, d int) returns bigint language plpgsql as $$
    declare n bigint := 0; m text; x record; ms text[] := pt_legal(b, t, c, e);
    begin
      if d <= 1 then return coalesce(array_length(ms, 1), 0); end if;
      foreach m in array ms loop
        select * into x from pt_make(b, t, c, e, 0, 1, m);
        n := n + pt_t_perft(x.nb, x.nturn, x.ncast, x.nep, d - 1);
      end loop;
      return n;
    end $$;
    create function pt_t_walk(p_moves text[]) returns table (ply int, fen text, legal text) language plpgsql as $$
    declare b text[] := pt_board('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'); t text := 'w'; c text := 'KQkq'; e int := -1;
            h int := 0; fu int := 1; i int; x record; n int := coalesce(array_length(p_moves, 1), 0);
    begin
      for i in 0..n loop
        ply := i; fen := pt_fen(b, t, c, e, h, fu);
        legal := array_to_string(array(select u from unnest(pt_legal(b, t, c, e)) u order by u collate "C"), ' ');
        return next;
        exit when i = n;
        select * into x from pt_make(b, t, c, e, h, fu, p_moves[i + 1]);
        b := x.nb; t := x.nturn; c := x.ncast; e := x.nep; h := x.nhalf; fu := x.nfull;
      end loop;
    end $$;`);

  const PERFT = [
    ['the start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 3, 8902],
    ['Kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 2, 2039],
    ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 3, 2812],
    ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 2, 264],
    ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 2, 1486]
  ];
  for (const [name, fen, d, want] of PERFT) {
    const sq = Number((await sys('select pt_t_perft(s.b, s.t, s.c, s.e, $2) as n from pt_t_state($1) s', [fen, d]))[0].n);
    const js = C.perft(C.parseFEN(fen), d);
    ok(sq === want && js === want, 'perft ' + name + ', depth ' + d + ': the referee and the page both count ' + want, 'referee ' + sq + ' · page ' + js);
  }

  // random games, played by the page's engine to their end; the referee walks each one
  const games = [];
  for (let gi = 0; gi < 12; gi++) {
    let S = C.parseFEN(C.START_FEN), result = null;
    const moves = [], fens = [C.toFEN(S)], legal = [], reps = {};
    reps[C.posKey(S)] = 1;
    for (let ply = 0; ; ply++) {
      const L = C.legalMoves(S);
      legal.push(L.map(uci).sort().join(' '));
      result = C.gameResult(S, reps[C.posKey(S)]);
      if (result || ply === 400) break;
      const m = L[Math.floor(rand() * L.length)];
      moves.push(uci(m)); S = C.makeMove(S, m); fens.push(C.toFEN(S));
      const k = C.posKey(S); reps[k] = (reps[k] || 0) + 1;
    }
    games.push({ moves, fens, legal, result });
  }
  // and the endings a random game seldom reaches, as the page reads them
  const MADE = [
    ['checkmate', 'f2f3 e7e5 g2g4 d8h4'],
    ['stalemate', 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'],
    ['threefold', 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'],
    ['threefold, an en-passant square no pawn can use', 'e2e4 g8f6 g1f3 f6g8 f3g1 g8f6 g1f3 f6g8 f3g1'],
    ['a bare promotion, read as a queen', 'a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 b8c6 b7a8'],
    ['a promotion to a knight', 'a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 b8c6 b7a8n'],
    ['castling', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1'],
    ['invalid: castling through a bishop', 'g1f3 g8f6 e1g1'],
    ['invalid: castling across an attacked square', 'e2e4 b7b6 g2g3 c8a6 f1g2 e7e6 g1f3 d7d6 e1g1'],
    ['invalid: a pawn three squares', 'e2e5'],
    ['invalid: a promotion letter on a pawn push', 'e2e4q'],
    ['invalid: a king into check', 'e2e4 f7f5 e1e2 f5e4 e2e3 d7d5 e3e4'],
    ['invalid: not a move', 'e2e4 hello']
  ];
  let walked = 0, walkApart = null;
  for (const [gi, g] of games.entries()) {
    const rows = (await sys('select ply, fen, legal from pt_t_walk($1)', [g.moves]));
    for (const r of rows) {
      walked++;
      if (r.fen !== g.fens[r.ply] || r.legal !== g.legal[r.ply]) {
        walkApart = 'game ' + gi + ' ply ' + r.ply + (r.fen !== g.fens[r.ply] ? ': FEN ' + r.fen + ' vs ' + g.fens[r.ply]
          : ': moves [' + r.legal + '] vs [' + g.legal[r.ply] + ']');
        break;
      }
    }
    if (walkApart) break;
  }
  ok(!walkApart && walked > 1000, 'every position of ' + games.length + ' random games: the same legal moves and the same FEN  [' + walked + ' positions]', walkApart || undefined);
  let endApart = null;
  const seen = new Set();
  for (const [name, moves] of games.map((g, i) => ['random game ' + i, g.moves.join(' ')]).concat(MADE)) {
    const js = replay(moves), r = (await sys('select * from pt_replay($1)', [moves]))[0];
    if (js.valid) seen.add(js.result);
    const same = r.valid === js.valid && (!js.valid || (r.result === (js.result || null) && r.fen === C.toFEN(js.S) && r.turn === js.S.turn));
    if (!same && !endApart) endApart = name + ': page ' + [js.valid, js.result, js.valid && C.toFEN(js.S)] + ' · referee ' + [r.valid, r.result, r.fen];
  }
  ok(!endApart, 'every game ends the same for both: valid or not, the result, the final FEN  [' + (games.length + MADE.length) + ' games]', endApart || undefined);
  const ENDS = ['checkmate', 'stalemate', 'material', 'fifty', 'threefold'];
  ok(ENDS.every((x) => seen.has(x)), '…and between them every ending the page knows: ' + ENDS.filter((x) => seen.has(x)).join(', '),
    'missing ' + ENDS.filter((x) => !seen.has(x)).join(', '));
  const MATERIAL = ['8/8/8/4k3/8/8/8/4K3 w - - 0 1', '8/8/8/4k3/8/8/8/4KN2 w - - 0 1', '8/8/8/4k3/8/8/8/4KB2 w - - 0 1',
    '8/8/2b5/4k3/8/8/8/4KB2 w - - 0 1', '8/8/3b4/4k3/8/8/8/4KB2 w - - 0 1', '8/8/8/4k3/8/8/8/3NKN2 w - - 0 1',
    '8/8/8/4k3/8/8/8/3BKN2 w - - 0 1', '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1'];
  const matApart = [];
  for (const fen of MATERIAL) {
    const r = (await sys('select pt_insufficient(pt_board($1)) as x', [fen]))[0].x;
    if (r !== C.insufficientMaterial(C.parseFEN(fen))) matApart.push(fen.split(' ')[0]);
  }
  ok(!matApart.length, 'the referee and the page agree which material cannot mate  [' + MATERIAL.length + ' boards]', matApart.join(' | ') || undefined);
  ok(String(await val(U(1), "select (pt_replay('e2e4')).valid")).indexOf('ERR 42501') === 0, 'a player cannot call the referee itself');

  console.log('\n── THE PARK TABLES: ONLY WHAT HAPPENED COUNTS ────────────\n');
  const mv = (uid, id, u, fen) => val(uid, 'select play_move($1, $2, $3)', [id, u, fen || '8/8/8/8/8/8/8/K6k w - - 0 1']);
  const fin = (uid, id, r, why) => val(uid, 'select finish_match($1, $2, $3)', [id, r, why]);
  const row = async (id) => (await sys('select * from matches where id = $1', [id]))[0];
  const isErr = (x, what) => String(x).indexOf('ERR') === 0 && (!what || String(x).indexOf(what) > 0);
  const t1 = await val(U(1), 'select create_match(false, true, null)');
  await val(U(2), 'select claim_match($1)', [t1]);
  // the old play_move took whose turn it was from the page's FEN: this one says white moves again
  await mv(U(1), t1, 'f2f3', 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 1');
  ok((await row(t1)).fen === 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1', '⛑ the board after a move is the referee\'s FEN, never the page\'s');
  ok(isErr(await mv(U(1), t1, 'g2g4'), 'not your turn'), '⛑ …so a FEN that says "white again" buys no second move');
  ok(isErr(await mv(U(2), t1, 'e7e4'), 'illegal move') && isErr(await mv(U(2), t1, 'e7e5q'), 'illegal move'), '⛑ an illegal move is refused');
  const lies = [[U(1), '1-0', 'checkmate'], [U(2), '1/2-1/2', 'stalemate'], [U(1), '1-0', 'resignation'], [U(1), '1/2-1/2', 'withdrawn'],
    [U(1), '1/2-1/2', 'voided'], [U(2), '0-1', 'time'], [U(2), '0-1', 'threefold'], [U(2), '0-1', '']];
  const believed = [];
  for (const [uid, r, why] of lies) if (!isErr(await fin(uid, t1, r, why), 'not how')) believed.push(r + ' ' + (why || '(none)'));
  ok(!believed.length && (await row(t1)).status === 'active', '⛑ a result the game does not show is refused  [' + lies.length + ' tried]', 'believed: ' + believed.join(', '));
  await mv(U(2), t1, 'e7e5'); await mv(U(1), t1, 'g2g4'); await mv(U(2), t1, 'd8h4');
  ok(isErr(await mv(U(1), t1, 'a2a3'), 'over'), 'after mate, no more moves');
  ok(isErr(await fin(U(1), t1, '1-0', 'checkmate'), 'not how'), '…and the mate is not the mated player\'s win');
  const before = (await sys('select pjcc_rating as r from profiles where id = $1 or id = $2 order by id', [U(1), U(2)])).map((x) => x.r);
  ok(!isErr(await fin(U(2), t1, '0-1', 'checkmate')), 'the real result is accepted');
  const after = (await sys('select pjcc_rating as r from profiles where id = $1 or id = $2 order by id', [U(1), U(2)])).map((x) => x.r);
  ok(after[0] < before[0] && after[0] + after[1] === before[0] + before[1], '…and settles the ratings  [' + before.join(' · ') + ' → ' + after.join(' · ') + ']');

  const t2 = await val(U(1), 'select create_match(false, true, null)');
  await val(U(2), 'select claim_match($1)', [t2]);
  ok(!isErr(await fin(U(2), t2, '1-0', 'resignation')) && (await row(t2)).result === '1-0', 'a player resigns their own game');
  const t3 = await val(U(1), 'select create_match(false, true, null)');
  ok(isErr(await fin(U(2), t3, '1/2-1/2', 'withdrawn'), 'not your table') && !isErr(await fin(U(1), t3, '1/2-1/2', 'withdrawn')),
    'a table nobody claimed is taken down by its own player only');
  // a record from before the referee, with a move the engine refuses
  const t4 = (await sys("insert into matches (white, black, white_name, black_name, status, moves) values ($1, $2, 'Alpha', 'Bravo', 'active', 'e2e4 e7e4') returning id",
    [U(1), U(2)]))[0].id;
  const r4 = (await sys('select pjcc_rating as r from profiles where id = $1', [U(1)]))[0].r;
  ok(isErr(await mv(U(2), t4, 'd7d5'), 'damaged') && !isErr(await fin(U(1), t4, '1/2-1/2', 'voided')), 'a damaged record takes no move, and is voided');
  ok((await sys('select pjcc_rating as r from profiles where id = $1', [U(1)]))[0].r === r4, '…and moves nobody\'s rating');
  const t5 = await val(U(1), 'select create_match(false, true, 86400)');
  await val(U(2), 'select claim_match($1)', [t5]);
  await mv(U(1), t5, 'e2e4');
  // a row whose FEN says white is to move, from before the referee wrote it: black is
  await sys("update matches set last_move_at = now() - interval '2 days', fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1' where id = $1", [t5]);
  ok(isErr(await mv(U(1), t5, 'd2d4'), 'not your turn'), 'whose move it is comes from the moves, not the FEN in the row');
  ok(isErr(await val(U(2), 'select claim_timeout($1)', [t5]), 'your move') && !isErr(await val(U(1), 'select claim_timeout($1)', [t5]))
    && (await row(t5)).result === '1-0', 'a flag falls by the referee\'s turn, not the FEN in the row');
  const t6 = await val(U(1), 'select create_match(false, false, null)');
  await val(U(2), 'select claim_match($1)', [t6]);
  const dance = 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'.split(' ');
  for (const [i, u] of dance.entries()) await mv(i % 2 ? U(2) : U(1), t6, u);
  ok((await row(t6)).moves === dance.join(' ') && isErr(await mv(U(1), t6, 'e2e4'), 'over'),
    'after a threefold, no more moves, though the board still has them');
  ok(!isErr(await fin(U(1), t6, '1/2-1/2', 'threefold')) && (await row(t6)).result === '1/2-1/2', '…and the draw is taken as a threefold');

  console.log('\n── TWO ACCOUNTS: THREE RATED GAMES A DAY MOVE RATINGS ────\n');
  for (const [n, name] of [[11, 'Kilo'], [12, 'Lima'], [13, 'Mike']]) await as(U(n), 'insert into profiles (id, codename) values ($1, $2)', [U(n), name]);
  const standing = async (n) => (await sys('select pjcc_rating as r, rated_games as g from profiles where id = $1', [U(n)]))[0];
  const game = async (w, b, rated) => {   // w's table; b sits down and resigns
    const t = await val(U(w), 'select create_match(false, ' + (rated !== false) + ', null)');
    await val(U(b), 'select claim_match($1)', [t]);
    await fin(U(b), t, '1-0', 'resignation');
    return row(t);
  };
  const g3 = [await game(11, 12), await game(11, 12), await game(12, 11)];
  const kilo3 = await standing(11);
  const g4 = await game(11, 12);
  const kilo4 = await standing(11);
  ok(g3.every((g) => g.delta_w && !g.pair_capped) && kilo3.g === 3,
    'three rated games between the same two players move both ratings, either color  [' + g3.map((g) => g.delta_w).join(' ') + ']');
  ok(g4.delta_w === 0 && g4.delta_b === 0 && g4.pair_capped === true && kilo4.r === kilo3.r && kilo4.g === 3,
    '⛑ a fourth in 24 hours is played and rates nothing  [' + kilo3.r + ' → ' + kilo4.r + ']', JSON.stringify([g4.delta_w, g4.pair_capped]));
  const other = await game(11, 13);
  ok(other.delta_w > 0 && !other.pair_capped, '…while a game with someone else still counts', JSON.stringify([other.delta_w]));
  await game(11, 12); await game(12, 11);   // a fifth and a sixth, rated nothing too
  await sys("update matches set settled_at = settled_at - interval '25 hours' where settled_at is not null and not pair_capped");
  const later = [await game(12, 11), await game(11, 12, false), await game(11, 12), await game(12, 11)];
  ok([later[0], later[2], later[3]].every((g) => g.delta_w && !g.pair_capped) && later[1].delta_w === null && !later[1].pair_capped,
    '…a day after the three that counted, the pair counts again: games rated nothing hold nothing back, and a casual one uses none  ['
    + later.map((g) => g.delta_w).join(' ') + ']');

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await db.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
