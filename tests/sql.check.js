/* sql.check.js — npm run test:sql (in npm test). The setup docs' SQL run for real, in PGlite (Postgres compiled to
   WASM), in the order Nate ran them, then ALL run again; then players act on it through the roles Supabase gives them.
   Nothing leaves the machine.
     ⛑ #1 a player writes only their name and their look: credits, both ratings and every puzzle number are the server's
     ⛑ add_credits nets at most 2,000 a day, what the day spent coming back first (the altar), and spending stops at zero;
       gifts, referrals and the Park Tables settle still work
     ⛑ settle_puzzle is PJCC.settlePuzzle to the digit, over a thousand random solves
     ⛑ a retried settle counts once; an import lands once, capped, and never lowers anything
     ⛑ re-running any doc after the lock keeps the lock (12-30: supabase-setup.sql would have put the uncapped add_credits back) */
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
  await sys('insert into auth.users (id) values ' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => "('" + U(n) + "')").join(', '));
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
  // four solvers through the real function: a random walk, a climber, one who falls to the floor, one who wins to the ceiling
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
    { uid: U(7), name: 'Golf', n: 200, start: [2550, 60, 30], pr: () => 1800 + Math.floor(rand() * 1200), s: () => 1 }
  ];
  let steps = 0, apart = null, low = 9999, high = 0;
  for (const sv of solvers) {
    await as(sv.uid, "insert into profiles (id, codename) values ($1, $2)", [sv.uid, sv.name]);
    const store = {};
    if (sv.start) {
      await sys('update profiles set puzzle_rating = $2, puzzle_solved = $3, puzzle_clean = $4 where id = $1', [sv.uid].concat(sv.start));
      store['pjcc.puzzle.rating.v1'] = JSON.stringify({ rating: sv.start[0], solved: sv.start[1], clean: sv.start[2], cleanSeeded: true });
    }
    const P = bootClient(store);
    for (let i = 0; i < sv.n && !apart; i++) {
      const pr = sv.pr(), s = sv.s();
      P.settlePuzzle(pr, s);
      const c = P.puzzleRating();
      const r = Object(await val(sv.uid, 'select settle_puzzle($1, $2, $3)', [pr, s, sv.name + i]));
      steps++;
      low = Math.min(low, r.rating); high = Math.max(high, r.rating);
      if (r.rating !== c.rating || r.solved !== c.solved || r.clean !== c.clean) {
        apart = sv.name + ' #' + i + ' puzzle ' + pr + ' score ' + s + ': page ' + [c.rating, c.solved, c.clean] + ' · server ' + [r.rating, r.solved, r.clean];
      }
    }
  }
  ok(!apart, 'the page and the server agree on every one of ' + steps + ' solves (rating, solved, clean)', apart || undefined);
  ok(low === 300 && high === 2600, '…down to the floor and up to the ceiling, and no further  [' + low + ' · ' + high + ']');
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

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await db.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
