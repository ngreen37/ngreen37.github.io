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
           server takes only what happened: its own FEN, a legal move, a result the game shows, a flag by its own turn
     ⛑ the shop (docs/shop-lock-setup.md): only the server changes what a player owns; its catalog, deeds, bands and
       ownership are the page's, and the Gambit's wheel, payouts and memories are the-gambit/index.html's to the last bit */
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
const SHOP = () => blockAfter('docs/shop-lock-setup.md', '## Step 1');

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

// the altar's own math: the-gambit/index.html's script booted bare, a hook handing back its insides (as gambit.check.js)
function bootAltar(store) {
  const G = read('the-gambit/index.html'), OPEN = '<script>\n(function () {', CLOSE = '  boot();\n})();';
  if (G.indexOf(OPEN) < 0 || G.indexOf(CLOSE) < 0) throw new Error('the altar script changed shape');
  const body = G.slice(G.indexOf(OPEN) + '<script>\n'.length, G.indexOf(CLOSE) + CLOSE.length).replace(CLOSE,
    '  __out.push({ TIERS: TIERS, weights: weights, multAt: multAt, loadKarma: loadKarma, karmaScore: karmaScore,\n'
    + '    courage: function (cr, offer, coll, best) { credits = cr; offerCredits = offer; selColl = coll; bestVal = best || 0; return courage(); } });\n})();');
  const el = () => new Proxy({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, dataset: {} }, {
    get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^(onclick|innerHTML|textContent|hidden|value|max|disabled)$/.test(k) ? t[k] : (() => {}))),
    set: (t, k, v) => { t[k] = v; return true; } });
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const out = [];
  new Function('document', 'localStorage', 'window', 'PJCC', 'performance', '__out', body)(
    { getElementById: el, createElement: el, querySelectorAll: () => [], addEventListener() {} }, ls,
    { PJCC: { enabled: false }, matchMedia: () => ({ matches: false }), localStorage: ls }, { enabled: false }, { now: () => Date.now() }, out);
  if (out.length !== 1) throw new Error('the altar script changed shape');
  return out[0];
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
  await sys('insert into auth.users (id) values ' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((n) => "('" + U(n) + "')").join(', '));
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
  // …and the hole the shop closes: what a player owns was theirs to write
  await as(U(1), `update profiles set companion = '{"owned": ["sp-crown"], "avatar": "sp-crown", "owned_titles": ["legend"]}' where id = $1`, [U(1)]);
  ok(((await sys('select companion from profiles where id = $1', [U(1)]))[0].companion.owned || [])[0] === 'sp-crown',
    'without the shop, a player writes the Crown into their own lists, and wears it');
  await sys("update profiles set companion = '{}' where id = $1", [U(1)]);
  try {
    await db.exec(SHOP());
    const first = (await sys("select at from shop_meta where k = 'installed'"))[0].at;
    await db.exec(SHOP());
    const again = (await sys("select at from shop_meta where k = 'installed'"))[0].at;
    ok(new Date(again).getTime() === new Date(first).getTime(), 'the shop runs, and runs again, keeping the time it first ran');
  }
  catch (e) { ok(false, 'the shop runs, and runs again', e.message); process.exit(1); }
  // ⚠ every doc AFTER the lock and the shop, as Nate would re-run one: either run last would put back what they undid
  for (const [name, get] of DOCS) {
    try { await db.exec(get()); } catch (e) { ok(false, name + ' runs again', e.message); process.exit(1); }
  }
  ok(true, 'after the lock and the shop, all ' + DOCS.length + ' blocks run again');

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

  console.log('\n── THE SHOP: THE SERVER\'S CATALOG IS THE PAGE\'S ─────────\n');
  const PS = bootClient({});
  const LIST = { avatar: 'owned', title: 'owned_titles', theme: 'owned_themes' };
  const holds = (c, p) => Array.isArray((c || {})[LIST[p.kind]]) && c[LIST[p.kind]].indexOf(p.key) >= 0;
  const CAT = await sys('select kind, key, source, value, rule from collectables');
  const pageCat = PS.catalogue(null, []).map((c) => [c.kind, c.key, c.source, c.value].join(' ')).sort();
  const dbCat = CAT.map((c) => [c.kind, c.key, c.source, c.value].join(' ')).sort();
  const catApart = pageCat.filter((x) => dbCat.indexOf(x) < 0).concat(dbCat.filter((x) => pageCat.indexOf(x) < 0));
  ok(!catApart.length && dbCat.length === pageCat.length, 'the server\'s catalog is the page\'s, row for row  [' + dbCat.length + ' pieces]',
    catApart.join(' | ') || undefined);
  // the deeds: random scores, every earned piece, the page's earnedMet against the rule the server reads
  await as(U(14), "insert into profiles (id, codename) values ($1, 'November')", [U(14)]);
  const RULE = {};
  CAT.filter((r) => r.source === 'earned').forEach((r) => { RULE[r.kind + ':' + r.key] = r.rule; });
  const BESTS = { 'the-gauntlet': [0, 9, 10, 11], 'fork-in-the-road': [0, 24, 25, 999, 1000], 'campaign-war': [0, 1, 2, 3],
    'notation-run': [0, 5], 'sand-mine-depths': [0, 99, 100], 'tower-defense': [0, 3], 'blitz': [0, 7] };
  let deedApart = null, deeds = 0, earned = 0;
  for (let i = 0; i < 160 && !deedApart; i++) {
    const stats = [];
    for (const [g, b] of Object.entries(BESTS)) {
      if (rand() < 0.3) continue;
      stats.push({ game: g, best_score: b[Math.floor(rand() * b.length)], plays: [0, 1, 4, 12, 30][Math.floor(rand() * 5)] });
    }
    await sys('delete from game_stats where user_id = $1', [U(14)]);
    for (const s of stats) await sys('insert into game_stats (user_id, game, best_score, plays) values ($1, $2, $3, $4)', [U(14), s.game, s.best_score, s.plays]);
    for (const e of PS.EARNED) {
      const page = PS.earnedMet(e, null, stats), server = (await sys('select pjcc_met($1, $2) as m', [U(14), RULE[e.kind + ':' + e.key]]))[0].m;
      deeds++; if (page) earned++;
      if (page !== server) { deedApart = e.key + ' with ' + JSON.stringify(stats) + ': page ' + page + ' · server ' + server; break; }
    }
  }
  ok(!deedApart && earned > 0 && earned < deeds, 'for random scores the server\'s deed and the page\'s agree on every earned piece  ['
    + deeds + ' checked, ' + earned + ' earned]', deedApart || undefined);
  // what you own: random lists, with made-up, retired, free and earned keys, doubles, and lists that aren't
  const KEYS = { avatar: ['human-1', 'made-up'], title: ['finder', 'rookie', 'made-up'], theme: ['default', 'made-up'] };
  CAT.forEach((r) => KEYS[r.kind].push(r.key));
  const pick = (arr) => { const o = arr.filter(() => rand() < 0.15); if (o.length && rand() < 0.2) o.push(o[0]); return o; };
  let ownApart = null, owns = 0;
  for (let i = 0; i < 250 && !ownApart; i++) {
    const c = { owned: pick(KEYS.avatar), owned_titles: pick(KEYS.title), owned_themes: pick(KEYS.theme) };
    if (i % 25 === 0) c.owned = { 'sp-fox': true };
    if (i % 25 === 1) c.owned_titles = 'legend';
    const page = PS.ownedCollectables({ companion: c }).map((x) => [x.kind, x.key, x.value, !!x.vault].join(' ')).sort();
    const server = (await sys('select kind, key, worth, vault from pjcc_owned($1::jsonb)', [JSON.stringify(c)]))
      .map((x) => [x.kind, x.key, x.worth, x.vault].join(' ')).sort();
    owns += server.length;
    if (page.join('|') !== server.join('|')) ownApart = JSON.stringify(c) + ': page ' + page.join(', ') + ' · server ' + server.join(', ');
  }
  ok(!ownApart && owns > 100, 'for random lists the server counts as yours what the page does: no made-up, retired, free or earned key  ['
    + owns + ' pieces]', ownApart || undefined);
  const bands = await sys('select v, pjcc_tier(v, false) as a, pjcc_tier(v, true) as b, pjcc_stake(pjcc_tier(v, false)) as sa, '
    + 'pjcc_stake(pjcc_tier(v, true)) as sb from generate_series(0, 1600) v');
  const bandApart = bands.filter((r) => r.a !== PS.rarity(r.v, false).tier || r.b !== PS.rarity(r.v, true).tier
    || r.sa !== PS.rarity(r.v, false).stake || r.sb !== PS.rarity(r.v, true).stake);
  ok(!bandApart.length, 'every value 0-1600 sits in the page\'s band and stakes the page\'s credits, vault or not',
    bandApart.slice(0, 3).map((r) => r.v).join(' ') || undefined);

  console.log('\n── WHAT YOU OWN: ONLY THE SERVER CHANGES IT ──────────────\n');
  const comp = async (n) => (await sys('select companion from profiles where id = $1', [U(n)]))[0].companion;
  await sys(`update profiles set credits = 0, companion = '{"owned": ["pc-knight"], "avatar": "pc-knight", "look": {"hat": "cap"}}' where id = $1`, [U(14)]);
  await as(U(14), `update profiles set companion = '{"owned": ["pc-knight", "sp-crown"], "owned_titles": ["legend"], "owned_themes": ["midnight"],
    "avatar": "sp-crown", "title": "legend", "theme": "midnight", "look": {"hat": "crown"}}', updated_at = now() where id = $1`, [U(14)]);
  let cc = await comp(14);
  ok(JSON.stringify(cc.owned) === '["pc-knight"]' && !cc.owned_titles && !cc.owned_themes, '⛑ a player\'s own write adds nothing to what they own',
    JSON.stringify(cc));
  ok(cc.avatar === 'pc-knight' && !('title' in cc) && !('theme' in cc), '…and what they don\'t own comes off, back to what they wore',
    JSON.stringify([cc.avatar, cc.title, cc.theme]));
  ok(cc.look && cc.look.hat === 'crown', '…while the rest of the look saves as it always did');
  await sys(`update profiles set companion = companion || '{"owned": ["pc-knight", "pc-bishop"]}' where id = $1`, [U(14)]);
  await as(U(14), `update profiles set companion = '{"owned": ["pc-knight"], "avatar": "pc-bishop", "look": {"hat": "crown"}, "pet": "dog"}' where id = $1`, [U(14)]);
  cc = await comp(14);
  ok(JSON.stringify(cc.owned) === '["pc-knight","pc-bishop"]' && cc.avatar === 'pc-bishop' && cc.pet === 'dog',
    '⛑ a tab opened before a purchase saves, and the server\'s lists stay', JSON.stringify(cc));
  ok(!(await refused(U(14), `update profiles set companion = companion || '{"avatar": "human-3"}' where id = $1`, [U(14)]))
    && (await comp(14)).avatar === 'human-3', 'a free face is always yours to wear');
  ok(!(await refused(U(14), "update profiles set companion = '[1, 2]' where id = $1", [U(14)]))
    && JSON.stringify((await comp(14)).owned) === '["pc-knight","pc-bishop"]', 'a companion that isn\'t an object saves as one, the lists kept');

  console.log('\n── BUYING, SELLING BACK, CLAIMING ────────────────────────\n');
  const door = (n, fn, kind, key) => val(U(n), 'select ' + fn + '($1, $2)', [kind, key]);
  await sys("update profiles set credits = 100, credits_day = null, credits_day_net = 0, companion = '{}' where id = $1", [U(14)]);
  const b1 = Object(await door(14, 'buy_item', 'avatar', 'pc-knight'));
  cc = await comp(14);
  ok(b1.credits === 40 && await credits(U(14)) === 40 && JSON.stringify(cc.owned) === '["pc-knight"]' && cc.avatar === 'pc-knight',
    'a purchase costs the catalog\'s price, and the piece is yours and worn  [100 → 40]', JSON.stringify(b1));
  ok(String(await door(14, 'buy_item', 'avatar', 'pc-knight')).indexOf('Already yours') > 0, 'the same piece twice is refused');
  const sold = [];
  for (const [k, key] of [['avatar', 'vt-comet'], ['avatar', 'ea-laurel'], ['title', 'made-up'], ['theme', 'default']]) {
    if (String(await door(14, 'buy_item', k, key)).indexOf('not for sale') < 0) sold.push(key);
  }
  ok(!sold.length, 'the vault, the earned, a made-up key and a free theme are not for sale', sold.join(', ') || undefined);
  ok(String(await door(14, 'buy_item', 'title', 'legend')).indexOf('Not enough') > 0 && await credits(U(14)) === 40
    && !(await comp(14)).owned_titles, 'a piece you can\'t afford stays in the shop, and your credits stay yours');
  await sys('update profiles set credits = 1000 where id = $1', [U(14)]);
  await door(14, 'buy_item', 'title', 'legend'); await door(14, 'buy_item', 'theme', 'jade'); await door(14, 'buy_item', 'avatar', 'sp-otter');
  cc = await comp(14);
  ok(cc.title === 'legend' && cc.theme === 'jade' && cc.avatar === 'sp-otter' && await credits(U(14)) === 1000 - 540 - 110 - 165,
    'a title and a theme are bought and worn the same way  [1000 → 185]');
  const s1 = Object(await door(14, 'sell_item', 'avatar', 'sp-otter'));
  cc = await comp(14);
  ok(s1.paid === 41 && await credits(U(14)) === 226 && JSON.stringify(cc.owned) === '["pc-knight"]' && cc.avatar === 'human-1',
    'selling back pays a quarter, floored, and takes it off you  [165 → 41]', JSON.stringify(s1));
  await sys(`update profiles set companion = companion || '{"owned": ["pc-knight", "vt-comet", "ea-laurel"], "owned_titles": ["legend", "made-up"]}' where id = $1`, [U(14)]);
  const kept = [];
  for (const [k, key] of [['avatar', 'vt-comet'], ['avatar', 'ea-laurel'], ['title', 'made-up'], ['avatar', 'sp-crown']]) {
    if (String(await door(14, 'sell_item', k, key)).indexOf('not for sale') < 0) kept.push(key);
  }
  ok(!kept.length, 'the vault, the earned, a made-up key and a piece you don\'t hold don\'t sell', kept.join(', ') || undefined);
  await sys("update profiles set credits_day = (now() at time zone 'utc')::date, credits_day_net = 1990 where id = $1", [U(14)]);
  ok(String(await door(14, 'sell_item', 'avatar', 'pc-knight')).indexOf('one day pays') > 0 && holds(await comp(14), { kind: 'avatar', key: 'pc-knight' }),
    '⛑ a sale past the day\'s 2,000 is refused, and the piece stays yours');
  await sys('update profiles set credits_day_net = 1980 where id = $1', [U(14)]);
  const c14 = await credits(U(14));
  await door(14, 'sell_item', 'avatar', 'pc-knight');
  ok(String(await val(U(14), 'select add_credits(6)')).indexOf('one day pays') > 0 && await val(U(14), 'select add_credits(5)') === c14 + 15 + 5,
    'the shop and add_credits share one day: a sale of 15 at 1,980 leaves 5');
  await sys('delete from game_stats where user_id = $1', [U(14)]);
  ok(String(await door(14, 'claim_earned', 'avatar', 'ea-medal')).indexOf('Not earned') > 0, 'an earned piece without its deed is refused');
  await sys("insert into game_stats (user_id, game, best_score, plays) values ($1, 'campaign-war', 3, 1)", [U(14)]);
  const cl = Object(await door(14, 'claim_earned', 'avatar', 'ea-medal'));
  ok(cl.companion && holds(await comp(14), { kind: 'avatar', key: 'ea-medal' }) && (await comp(14)).avatar !== 'ea-medal',
    'with its deed on the server, it\'s claimed (not worn)', JSON.stringify(cl));
  ok(String(await door(14, 'claim_earned', 'avatar', 'ea-medal')).indexOf('Already claimed') > 0
    && String(await door(14, 'claim_earned', 'avatar', 'pc-rook')).indexOf('not an earned') > 0, '…once, and a shop piece is never claimed');

  console.log('\n── THE GAMBIT: THE SERVER ROLLS THE PAGE\'S WHEEL ────────\n');
  const A = bootAltar({});
  const grid = [];
  // ⚠ 150: past the ledger's 100, the only place the lift's 0.09 cap binds
  for (let i = 0; i <= 100; i++) for (const k of [0, 1, 10, 37, 99, 100, 150]) grid.push([i / 100, k]);
  for (let i = 0; i < 300; i++) grid.push([rand(), Math.floor(rand() * 101)]);
  const wheel = await sys('select c, k, pjcc_wheel(c, k) as w, array[pjcc_mult(1, c), pjcc_mult(2, c), pjcc_mult(3, c), pjcc_mult(4, c), '
    + 'pjcc_mult(5, c), pjcc_mult(6, c)] as m from unnest($1::float8[], $2::int[]) as g(c, k)', [grid.map((g) => g[0]), grid.map((g) => g[1])]);
  let wheelApart = null;
  for (const r of wheel) {
    const pw = A.weights(r.c, r.k), pm = A.TIERS.map((t) => A.multAt(t, r.c));
    if (pw.some((x, i) => x !== r.w[i]) || pm.some((x, i) => x !== r.m[i])) {
      wheelApart = 'courage ' + r.c + ' karma ' + r.k + ': page ' + pw + ' / ' + pm + ' · server ' + r.w + ' / ' + r.m; break;
    }
  }
  ok(!wheelApart && wheel.length === grid.length, 'the six weights and the six payouts are the page\'s to the last bit  [' + wheel.length
    + ' courage × karma]', wheelApart || undefined);
  const KK = 'pjcc.gambit.karma.v1', T = Date.now(), kstore = {}, AK = bootAltar(kstore);
  const pageKarma = (led, at) => {
    kstore[KK] = JSON.stringify({ v: 1, ledger: led, lost: 0, total: led.length });
    const real = Date.now; Date.now = () => at || T;
    try { const k = AK.loadKarma(); return { at: k.ledger.map((e) => e.at).join(), lost: k.lost, karma: AK.karmaScore(k) }; }
    finally { Date.now = real; }
  };
  let agedApart = null, aged = 0;
  for (let i = 0; i < 120 && !agedApart; i++) {
    const led = [];
    for (let j = 0, n = Math.floor(rand() * 31); j < n; j++) {
      led.push({ at: T - Math.floor(rand() * 20 * 864e5), weight: 3 + Math.floor(rand() * 28), cred: Math.floor(rand() * 300), kind: null, key: null });
    }
    const p = pageKarma(led), r = (await sys('select kept, lost, karma from pjcc_ledger($1::jsonb, $2)', [JSON.stringify(led), T]))[0];
    aged += led.length;
    if (p.at !== r.kept.map((e) => e.at).join() || p.lost !== r.lost || p.karma !== r.karma) {
      agedApart = 'ledger ' + i + ': page ' + [p.lost, p.karma] + ' · server ' + [r.lost, r.karma];
    }
  }
  ok(!agedApart, 'a ledger fades, sorts, keeps its 24 and sums to karma as the page\'s does  [' + aged + ' memories, 120 ledgers]', agedApart || undefined);

  // 400 random altars: credits, pieces, memories; each offering checked against the page's own numbers
  await as(U(15), "insert into profiles (id, codename) values ($1, 'Oscar')", [U(15)]);
  await sys('insert into shop_state (user_id) values ($1)', [U(15)]);
  const PIECES = CAT.filter((r) => r.source !== 'earned'), TIER_AT = { gone: 0, half: 1, even: 2, trickle: 3, good: 4, great: 5 };
  await sys('select setseed(0.2026)');
  let offApart = null, offers = 0, boons = 0, homes = 0, remembered = 0;
  for (let i = 0; i < 400 && !offApart; i++) {
    const have = Math.floor(rand() * 400), c0 = { owned: [], owned_titles: [], owned_themes: [] }, led = [];
    PIECES.filter(() => rand() < 0.12).forEach((p) => c0[LIST[p.kind]].push(p.key));
    for (let j = 0, n = Math.floor(rand() * 8); j < n; j++) {
      const p = rand() < 0.5 ? PIECES[Math.floor(rand() * PIECES.length)] : null;
      led.push({ at: T - j - Math.floor(rand() * 10 * 864e5), weight: 3 + Math.floor(rand() * 28), cred: Math.floor(rand() * 200),
        kind: p ? p.kind : null, key: p ? p.key : null });
    }
    const mine = PS.ownedCollectables({ companion: c0 });
    const lay = mine.length && rand() < 0.6 ? mine[Math.floor(rand() * mine.length)] : null;
    const give = lay && rand() < 0.4 ? 0 : Math.floor(rand() * (have + 1));
    if (!lay && !give) continue;
    await sys('update profiles set credits = $2, credits_day = null, credits_day_net = 0, companion = $3::jsonb where id = $1', [U(15), have, JSON.stringify(c0)]);
    await sys('update shop_state set gambit_day = null, gambit_count = 0, gambit_last = null, gambit_ledger = $2::jsonb, gambit_lost = 0, '
      + 'gambit_total = 0 where user_id = $1', [U(15), JSON.stringify(led)]);
    const r = Object(await val(U(15), 'select gambit_offer($1, $2, $3)', [give, lay ? lay.kind : null, lay ? lay.key : null]));
    if (typeof r.tier !== 'string') { offApart = 'offer ' + i + ' refused: ' + String(r); break; }
    offers++;
    const after = (await sys('select credits, companion from profiles where id = $1', [U(15)]))[0];
    const st = (await sys('select gambit_ledger, gambit_count, gambit_total from shop_state where user_id = $1', [U(15)]))[0];
    const pc = A.courage(have, give, lay, mine.reduce((m, x) => Math.max(m, x.value), 0)), ov = give + (lay ? lay.band.stake : 0);
    const pm = A.multAt(A.TIERS[TIER_AT[r.tier]], pc), base = pm > 0 ? Math.max(1, Math.round(ov * pm)) : 0;
    const same = (a, b) => !!a && !!b && a.kind === b.kind && a.key === b.key;
    const why = [];
    if (r.courage !== pc) why.push('courage ' + r.courage + ' · page ' + pc);
    if (r.staked !== ov || r.mult !== pm) why.push('staked ' + r.staked + ' × ' + r.mult + ' · page ' + ov + ' × ' + pm);
    if (r.reward !== base + r.repay) why.push('reward ' + r.reward + ' · page ' + base + ' + ' + r.repay);
    if (after.credits !== have - give + r.reward || r.credits !== after.credits) why.push('credits ' + have + ' - ' + give + ' + ' + r.reward + ' → ' + after.credits);
    if (lay && holds(after.companion, lay) && !(r.homed && r.homed.back && same(r.homed, lay)) && !same(r.boon, lay)) why.push('kept the piece laid');
    if (r.boon) {
      boons++;
      const b = CAT.filter((x) => x.kind === r.boon.kind && x.key === r.boon.key)[0];
      if (!b || b.source === 'earned' || PS.rarity(b.value, b.source === 'vault').tier > (lay ? Math.min(6, lay.band.tier + 1) : 3)
        || (b.source === 'vault' && !lay) || pm <= 1 || (holds(c0, b) && !same(b, lay)) || !holds(after.companion, b)) why.push('boon ' + JSON.stringify(r.boon));
    }
    if (r.homed) {
      homes++;
      if (pm < 1 || (r.homed.back && (!holds(after.companion, r.homed) || (holds(c0, r.homed) && !same(r.homed, lay))))
        || (!r.homed.back && r.repay !== Math.max(1, Math.min(r.homed.cred || 1, Math.round(ov * 0.5))))) why.push('homed ' + JSON.stringify(r.homed) + ' repay ' + r.repay);
    }
    if (r.reward === 0) {
      remembered++;
      const m = st.gambit_ledger[0];
      if (!m || m.weight !== Math.max(3, Math.min(30, Math.round(ov * 0.12))) || m.cred !== give || (m.key || null) !== (lay ? lay.key : null)
        || st.gambit_total !== 1) why.push('memory ' + JSON.stringify(m));
    } else if (st.gambit_total !== 0) why.push('remembered a return');
    if (st.gambit_ledger.length > 24 || st.gambit_count !== 1 || r.left !== 2) why.push('state ' + [st.gambit_ledger.length, st.gambit_count, r.left]);
    if (why.length) offApart = 'offer ' + i + ' (' + r.tier + '): ' + why.join('; ');
  }
  ok(!offApart && offers > 300, 'every offering pays what the page would: courage, stake, multiple, reward, credits, the piece, the boon, the memory  ['
    + offers + ' offerings · ' + boons + ' boons · ' + homes + ' homecomings · ' + remembered + ' remembered]', offApart || undefined);

  // the odds, rolled: thousands of offerings land where the page's wheel says (χ², 5 degrees of freedom, p < 0.001 fails)
  await sys("select set_config('request.jwt.claim.sub', $1, false)", [U(15)]);
  await sys('create temp table t_rolls (tier text, mult float8, boon jsonb, homed jsonb)');
  const rollMany = async (n, cr, give, lay, c, ledger) => {
    await sys('truncate t_rolls');
    await sys(`create or replace function pg_temp.t_roll(n int, cr int, give int, k text, key text, c jsonb, led jsonb) returns void language plpgsql as $$
      declare i int; r jsonb;
      begin
        for i in 1..n loop
          update shop_state set gambit_day = null, gambit_count = 0, gambit_last = null, gambit_ledger = led where user_id = auth.uid();
          update profiles set credits = cr, credits_day = null, credits_day_net = 0, companion = c where id = auth.uid();
          r := gambit_offer(give, k, key);
          insert into t_rolls values (r ->> 'tier', (r ->> 'mult')::float8, r -> 'boon', r -> 'homed');
        end loop;
      end $$`);
    await sys('select pg_temp.t_roll($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)', [n, cr, give, lay ? lay.kind : null, lay ? lay.key : null,
      JSON.stringify(c), JSON.stringify(ledger)]);
    return sys('select * from t_rolls');
  };
  const chi = (rolls, c, karma) => {
    const w = A.weights(c, karma), sum = w.reduce((a, b) => a + b, 0), n = rolls.length;
    return A.TIERS.reduce((x, t, i) => {
      const seen = rolls.filter((r) => r.tier === t.key).length, want = n * w[i] / sum;
      return x + (seen - want) * (seen - want) / want;
    }, 0);
  };
  const z = (k, n, p) => (k - n * p) / Math.sqrt(n * p * (1 - p));
  await sys('select setseed(0.31)');
  const r1 = await rollMany(3000, 1000, 100, null, {}, []);
  const x1 = chi(r1, 0.1, 0);
  ok(x1 < 20.5, 'credits alone (100 of 1000): 3,000 rolls land on the page\'s odds  [χ² ' + x1.toFixed(1) + ']');
  const lion = PS.ownedCollectables({ companion: { owned: ['sp-lion', 'sp-crown'] } }).filter((x) => x.key === 'sp-lion')[0];
  const r2 = await rollMany(3000, 0, 0, lion, { owned: ['sp-lion', 'sp-crown'] }, []);
  const catOf = (b) => CAT.filter((x) => x.kind === b.kind && x.key === b.key)[0], c2 = A.courage(0, 0, lion, 1400);
  const gains2 = r2.filter((r) => r.mult > 1), boons2 = r2.filter((r) => r.boon), vault2 = boons2.filter((r) => catOf(r.boon).source === 'vault');
  const x2 = chi(r2, c2, 0), zb = z(boons2.length, gains2.length, Math.min(0.26, 0.16 + 0.10 * c2)), zv = z(vault2.length, boons2.length, 0.22);
  const tooHigh = boons2.filter((r) => { const b = catOf(r.boon); return PS.rarity(b.value, b.source === 'vault').tier > 5; });
  ok(x2 < 20.5 && Math.abs(zb) < 4 && Math.abs(zv) < 4 && !tooHigh.length && boons2.length === gains2.filter((r) => r.boon).length,
    'the Lion laid (courage 0.72): the page\'s odds, a boon on 23% of gains, from the vault 22% of the time, never past the band above  [χ² '
    + x2.toFixed(1) + ' · ' + boons2.length + ' boons of ' + gains2.length + ' gains · ' + vault2.length + ' from the vault]',
    'z ' + zb.toFixed(1) + ' / ' + zv.toFixed(1) + (tooHigh.length ? ' · past the band: ' + tooHigh.length : ''));
  // ⚠ a vault piece cheap enough for credits alone (none is today), so the rule that keeps the vault for pieces can fail
  await sys("insert into collectables (kind, key, source, value) values ('avatar', 'vt-test-cheap', 'vault', 100)");
  const r5 = await rollMany(2500, 1000, 1000, null, {}, []);
  await sys("delete from collectables where key = 'vt-test-cheap'");
  const gains5 = r5.filter((r) => r.mult > 1), boons5 = r5.filter((r) => r.boon), x5 = chi(r5, 1, 0), z5 = z(boons5.length, gains5.length, 0.06);
  const off5 = boons5.filter((r) => { const b = catOf(r.boon); return !b || b.source !== 'shop' || PS.rarity(b.value, false).tier > 3 || !(r.mult > 1); });
  ok(x5 < 20.5 && Math.abs(z5) < 4 && !off5.length, 'credits alone, all in: the page\'s odds, and a boon on 6% of gains, from the shop only, Rare at most  [χ² '
    + x5.toFixed(1) + ' · ' + boons5.length + ' of ' + gains5.length + ']', 'z ' + z5.toFixed(1) + (off5.length ? ' · out of bounds: ' + off5.length : ''));
  const bright = [];
  for (let j = 0; j < 10; j++) bright.push({ at: T - j, weight: 30, cred: 50, kind: null, key: null });
  const r3 = await rollMany(2500, 1000, 100, null, {}, bright);
  const wins3 = r3.filter((r) => r.mult >= 1), homed3 = r3.filter((r) => r.homed), x3 = chi(r3, 0.1, 100), zh = z(homed3.length, wins3.length, 0.07);
  ok(x3 < 20.5 && Math.abs(zh) < 4 && homed3.every((r) => r.mult >= 1), 'karma 100: the page\'s lifted odds, and an old sacrifice home on 7% of the wins  [χ² '
    + x3.toFixed(1) + ' · ' + homed3.length + ' of ' + wins3.length + ']', 'z ' + zh.toFixed(1));

  console.log('\n── THE GAMBIT: THREE A DAY, A REST, ONLY WHAT\'S YOURS ───\n');
  await as(U(16), "insert into profiles (id, codename) values ($1, 'Papa')", [U(16)]);
  await sys(`update profiles set credits = 100, companion = '{"owned": ["sp-fox", "ea-laurel", "made-up"], "owned_titles": ["legend"]}' where id = $1`, [U(16)]);
  const offer = (n, give, kind, key) => val(U(n), 'select gambit_offer($1, $2, $3)', [give, kind || null, key || null]);
  ok(String(await offer(16, 0)).indexOf('Lay something down') > 0 && String(await offer(16, 101)).indexOf('Not enough credits') > 0,
    'nothing laid down, or more credits than you have, is refused');
  const laid = [];
  for (const [k, key] of [['avatar', 'sp-crown'], ['avatar', 'ea-laurel'], ['avatar', 'made-up'], ['avatar', 'human-1']]) {
    if (String(await offer(16, 0, k, key)).indexOf('not yours') < 0) laid.push(key);
  }
  ok(!laid.length, 'a piece you don\'t hold, an earned one, a made-up key and a free face are not yours to lay down', laid.join(', ') || undefined);
  const rest = () => sys("update shop_state set gambit_last = now() - interval '46 seconds' where user_id = $1", [U(16)]);
  const o1 = Object(await offer(16, 1));
  ok(o1.left === 2 && String(await offer(16, 1)).indexOf('The altar rests') > 0, 'an offering is taken, and the altar rests 45 seconds after it');
  await rest(); await offer(16, 1); await rest();
  const o3 = Object(await offer(16, 1));
  await rest();
  ok(o3.left === 0 && String(await offer(16, 1)).indexOf('taken three') > 0, 'three in a day, then no more');
  const day16 = (await sys('select gambit_day from shop_state where user_id = $1', [U(16)]))[0].gambit_day;
  const st16 = Object(await val(U(16), 'select gambit_state()'));
  ok(st16.left === 0 && st16.reopens === new Date(day16).getTime() + 864e5 && st16.can_import === false,
    '…and the state says when it opens: a day after the first', JSON.stringify([st16.left, st16.reopens, day16]));
  await sys("update shop_state set gambit_day = gambit_day - interval '24 hours 1 second' where user_id = $1", [U(16)]);
  ok(Object(await offer(16, 1)).left === 2, '…a day after the first, three more');

  console.log('\n── A BROWSER\'S MEMORIES COME WITH IT, ONCE ──────────────\n');
  await as(U(17), "insert into profiles (id, codename) values ($1, 'Quebec')", [U(17)]);
  const t17 = Date.now(), mem = (d, w, cred, kind, key) => ({ at: t17 - Math.round(d * 864e5), weight: w, cred: cred, kind: kind, key: key, label: '<b>', glyph: 'x' });
  const brought = [mem(1, 12, 40, null, null), mem(2, 30, 0, 'avatar', 'vt-comet'), mem(3, 1000, 99999, null, null),
    mem(3.5, -5, -7, 'avatar', 'made-up'), mem(4, 10, 5, 'avatar', 'ea-laurel'), { at: t17 + 864e5, weight: 30, cred: 5 },
    'not a memory', { at: 'yesterday', weight: 9 }, { weight: 9 }, mem(30, 20, 5, null, null)];
  const im1 = Object(await val(U(17), 'select gambit_import($1::jsonb, 2, 7)', [JSON.stringify(brought)]));
  const want17 = [[0, 12, 40, null], [1, 30, 0, 'vt-comet'], [2, 30, 2000, null], [3, 3, 0, null], [4, 10, 5, null]]
    .map(([i, w, cred, key]) => [brought[i].at, w, cred, key].join(' ')).sort();
  const got17 = (await sys('select gambit_ledger from shop_state where user_id = $1', [U(17)]))[0].gambit_ledger;
  ok(im1.imported === true && JSON.stringify(got17.map((e) => [e.at, e.weight, e.cred, e.key].join(' ')).sort()) === JSON.stringify(want17)
    && got17.every((e) => Object.keys(e).sort().join() === 'at,cred,key,kind,weight'),
    '⛑ a browser\'s memories land checked: worth 3-30, credits 0-2,000, a piece only from the shop or the vault, nothing dated ahead, nothing but the five fields',
    JSON.stringify(got17));
  ok(im1.lost === 3 && im1.total === 7 && im1.karma === pageKarma(got17, im1.now).karma && im1.can_import === true,
    '…the long-faded one counted as lost, and the karma the page would give them  [' + im1.karma + ']', JSON.stringify([im1.lost, im1.total, im1.karma]));
  const more = [];
  for (let j = 0; j < 30; j++) more.push(mem(0.1 + j * 0.01, 3 + j, 1, null, null));
  const im2 = Object(await val(U(17), 'select gambit_import($1::jsonb, 0, 0)', [JSON.stringify(more.concat([brought[0]]))]));
  ok(im2.imported === true && im2.ledger.length === 24 && im2.lost === 3 + 11, '…a second browser\'s merge in, the same memory once, and the 24 worth most stay  [35 → 24]',
    JSON.stringify([im2.ledger.length, im2.lost]));
  await sys('update profiles set credits = 50 where id = $1', [U(17)]);
  await val(U(17), 'select gambit_offer(5, null, null)');
  const before17 = (await sys('select gambit_ledger, gambit_lost, gambit_total from shop_state where user_id = $1', [U(17)]))[0];
  const im3 = Object(await val(U(17), 'select gambit_import($1::jsonb, 9, 9)', [JSON.stringify([mem(0.05, 30, 9, null, null)])]));
  const after17 = (await sys('select gambit_ledger, gambit_lost, gambit_total from shop_state where user_id = $1', [U(17)]))[0];
  ok(im3.imported === false && JSON.stringify(after17) === JSON.stringify(before17), '⛑ after the first offering here, no more come in');
  await as(U(19), "insert into profiles (id, codename) values ($1, 'Sierra')", [U(19)]);
  await sys("update shop_meta set at = now() - interval '3 days' where k = 'installed'");
  const im4 = Object(await val(U(19), 'select gambit_import($1::jsonb, 0, 0)', [JSON.stringify([mem(2, 30, 2000, 'avatar', 'vt-comet'), mem(4, 20, 10, null, null)])]));
  await sys("update shop_meta set at = now() where k = 'installed'");
  ok(im4.imported === true && im4.ledger.length === 1 && im4.ledger[0].at === mem(4).at && im4.ledger[0].cred === 10,
    '⛑ only memories from before the shop\'s SQL ran: a made-up one must be dated back past it, and fades as a real one would',
    JSON.stringify(im4.ledger));

  console.log('\n── THE TOWN\'S EXCHANGE: 100 CREDITS A DAY FROM ITS ORE ──\n');
  await as(U(18), "insert into profiles (id, codename) values ($1, 'Romeo')", [U(18)]);
  let tx;
  for (let j = 0; j < 100; j++) tx = await val(U(18), 'select town_exchange(1)');
  ok(tx === 100 && String(await val(U(18), 'select town_exchange(1)')).indexOf('paid out 100') > 0, 'the town\'s ore brings a credit a trade, 100 a day  [0 → 100]');
  ok(await val(U(18), 'select town_exchange(-1)') === 99 && String(await val(U(18), 'select town_exchange(2)')).indexOf('One credit') > 0
    && String(await val(U(18), 'select town_exchange(null)')).indexOf('One credit') > 0, '…a credit buys ore back, one a trade either way');
  await sys("update shop_state set town_day = now() - interval '25 hours' where user_id = $1", [U(18)]);
  ok(await val(U(18), 'select town_exchange(1)') === 100, '…and a day later it pays again');
  await sys("update profiles set credits_day = (now() at time zone 'utc')::date, credits_day_net = 2000 where id = $1", [U(18)]);
  ok(String(await val(U(18), 'select town_exchange(1)')).indexOf('one day pays') > 0, '…inside the same 2,000 a day as every other door');
  await sys('update profiles set credits = 0 where id = $1', [U(18)]);
  ok(String(await val(U(18), 'select town_exchange(-1)')).indexOf('Not enough') > 0, 'no credits, no ore');

  console.log('\n── WHO MAY CALL WHAT ─────────────────────────────────────\n');
  const denied = async (uid, sql) => ((await refused(uid, sql)) || '').indexOf('42501') === 0;
  const stateOpen = [];
  for (const q of ['select * from shop_state', "insert into shop_state (user_id) values ('" + U(1) + "')", 'update shop_state set town_in = 0', 'delete from shop_state']) {
    if (!(await denied(U(15), q))) stateOpen.push(q.split(' ')[0]);
  }
  ok(!stateOpen.length, 'the altar\'s and the exchange\'s counters: no player reads or writes them but through the functions', stateOpen.join(', ') || undefined);
  const catOpen = [];
  for (const q of ["insert into collectables values ('avatar', 'mine', 'shop', 0, null)", 'update collectables set value = 0', 'delete from collectables']) {
    if (!(await denied(U(15), q))) catOpen.push(q.split(' ')[0]);
  }
  ok(!catOpen.length && (await as(null, 'select count(*)::int as n from collectables')).rows[0].n === 63,
    'the catalog is anyone\'s to read and nobody\'s to change', catOpen.join(', ') || undefined);
  const HELPERS = ["pjcc_credit('" + U(15) + "', 5)", "pjcc_owned('{}')", "pjcc_state('" + U(15) + "')", "pjcc_met('" + U(15) + "', 'plays:0')",
    "pjcc_ledger('[]', 0)", 'pjcc_wheel(0.5, 0)', 'pjcc_mult(6, 0)', "pjcc_give('{}', 'avatar', 'sp-crown')", "pjcc_drop('{}', 'avatar', 'x')",
    "pjcc_items('{}', 'avatar')", "pjcc_list('avatar')", 'pjcc_tier(1, false)', 'pjcc_stake(1)'];
  const openHelpers = [];
  for (const h of HELPERS) if (!(await denied(U(15), 'select ' + h))) openHelpers.push(h.split('(')[0]);
  ok(!openHelpers.length, 'no player calls a helper  [' + HELPERS.length + ' closed]', 'open: ' + openHelpers.join(', '));
  ok(!(await refused(U(15), "select pjcc_wearable('{}', 'avatar', 'human-1')")), '…but the one the lock calls as the player');
  const DOORS = ["buy_item('avatar', 'pc-knight')", "sell_item('avatar', 'pc-knight')", "claim_earned('avatar', 'ea-medal')", 'gambit_state()',
    "gambit_import('[]', 0, 0)", 'gambit_offer(1, null, null)', 'town_exchange(1)'];
  const anonOpen = [];
  for (const f of DOORS) if (!(await denied(null, 'select ' + f))) anonOpen.push(f.split('(')[0]);
  ok(!anonOpen.length, 'a signed-out visitor calls none of the ' + DOORS.length + ' doors', 'open: ' + anonOpen.join(', '));
  const shopChk = await sys(blockAfter('docs/shop-lock-setup.md', '## Step 2'));
  ok(shopChk.length === 1 && Object.values(shopChk[0]).every((v) => v === true), 'the shop doc\'s own Step 2 check reads all true', JSON.stringify(shopChk[0]));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  await db.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
