# The shop on the server

Run Step 1 once in Supabase → SQL Editor, after `docs/rating-lock-setup.md`. Safe to run again. Then Step 2's check.

**"The server" means your Supabase project**, the database every account lives in. Its functions run
on Supabase's computers, not in a player's browser: a player can call one, but can't change what it does.

**What it changes:** what you own, and the credits it turns into, move only through server functions:

| | function | what the server checks |
|---|---|---|
| buying | `buy_item` | the price is the server's, and you have the credits |
| selling back | `sell_item` | it's yours, and a shop piece: the vault and the earned are never for sale |
| claiming an earned piece | `claim_earned` | the deed, from your scores on the server |
| the Gambit | `gambit_offer` | the server rolls the wheel; the 3 a day, the rest and the memories live on the server |
| the town's exchange | `town_exchange` | one credit a trade; at most 100 a day come in from the town's ore |

**What you own stays yours.** Nothing is taken away. From now on only these functions add or remove a piece, and you
wear only what you own.

**The altar's memories come with you.** They lived in each browser. The first time a player opens the altar after this,
their browser's memories move to the server, until their first offering there.

**The site doesn't wait for it.** It works before and after; until this runs, it uses the old way.

**Three things players will notice:**
- the altar's 3 a day count from the first offering, not from midnight;
- the altar remembers on every device, not one browser;
- a title or theme the shop no longer lists isn't sold back or laid on the altar (only The Finder, from the hidden
  boards, is one).

**What it can't stop yet:** game payouts and scores still come from the browser, up to the daily limit. Stage 2 of
`private/docs/verified-economy.md` closes that; earned pieces are only as sure as those scores until then.

## Step 1 — run this in Supabase → SQL Editor

```sql
-- ═══ 1. the catalog: every collectable, where it comes from, what it is worth ═══
-- ⚠ pjcc-profile.js's lists, row for row: test:sql fails the day the two differ
create table if not exists public.collectables (
  kind   text    not null check (kind in ('avatar', 'title', 'theme')),
  key    text    not null,
  source text    not null check (source in ('shop', 'vault', 'earned')),
  value  integer not null check (value >= 0),
  rule   text,
  primary key (kind, key));
alter table public.collectables enable row level security;
drop policy if exists "collectables readable" on public.collectables;
create policy "collectables readable" on public.collectables for select using (true);
revoke all on public.collectables from anon, authenticated;
grant select on public.collectables to anon, authenticated;
-- the whole list every run, so a piece taken off the site stops selling here too
delete from public.collectables;
insert into public.collectables (kind, key, source, value, rule) values
  ('avatar', 'pc-knight', 'shop', 60, null),
  ('avatar', 'pc-bishop', 'shop', 60, null),
  ('avatar', 'pc-rook', 'shop', 100, null),
  ('avatar', 'pc-queen', 'shop', 190, null),
  ('avatar', 'pc-king', 'shop', 320, null),
  ('avatar', 'sp-fox', 'shop', 210, null),
  ('avatar', 'sp-owl', 'shop', 210, null),
  ('avatar', 'sp-wolf', 'shop', 250, null),
  ('avatar', 'sp-eagle', 'shop', 250, null),
  ('avatar', 'sp-dragon', 'shop', 400, null),
  ('avatar', 'sp-tiger', 'shop', 330, null),
  ('avatar', 'sp-orca', 'shop', 360, null),
  ('avatar', 'sp-raven', 'shop', 440, null),
  ('avatar', 'sp-lion', 'shop', 510, null),
  ('avatar', 'sp-ghost', 'shop', 580, null),
  ('avatar', 'sp-robot', 'shop', 660, null),
  ('avatar', 'sp-kraken', 'shop', 770, null),
  ('avatar', 'sp-unicorn', 'shop', 920, null),
  ('avatar', 'sp-phoenix', 'shop', 1100, null),
  ('avatar', 'sp-crown', 'shop', 1400, null),
  ('avatar', 'sp-bear', 'shop', 150, null),
  ('avatar', 'sp-otter', 'shop', 165, null),
  ('avatar', 'sp-stag', 'shop', 265, null),
  ('avatar', 'sp-octopus', 'shop', 375, null),
  ('avatar', 'sp-shark', 'shop', 490, null),
  ('avatar', 'sp-tortoise', 'shop', 620, null),
  ('avatar', 'sp-bat', 'shop', 810, null),
  ('avatar', 'sp-moon', 'shop', 1000, null),
  ('title', 'curator', 'shop', 150, null),
  ('title', 'legend', 'shop', 540, null),
  ('title', 'sharp', 'shop', 230, null),
  ('title', 'archivist', 'shop', 260, null),
  ('title', 'patient', 'shop', 400, null),
  ('theme', 'jade', 'shop', 110, null),
  ('theme', 'crimson', 'shop', 110, null),
  ('theme', 'sakura', 'shop', 190, null),
  ('theme', 'maple', 'shop', 250, null),
  ('theme', 'mono', 'shop', 190, null),
  ('theme', 'tide', 'shop', 330, null),
  ('theme', 'sandmine', 'shop', 440, null),
  ('theme', 'city', 'shop', 680, null),
  ('theme', 'midnight', 'shop', 840, null),
  ('avatar', 'vt-comet', 'vault', 760, null),
  ('avatar', 'vt-candle', 'vault', 580, null),
  ('avatar', 'vt-mask', 'vault', 640, null),
  ('title', 'letgo', 'vault', 580, null),
  ('title', 'openhand', 'vault', 430, null),
  ('theme', 'ember', 'vault', 520, null),
  ('theme', 'hollow', 'vault', 400, null),
  ('avatar', 'vt-hourglass', 'vault', 700, null),
  ('avatar', 'vt-anchor', 'vault', 550, null),
  ('avatar', 'vt-thread', 'vault', 610, null),
  ('title', 'remembered', 'vault', 670, null),
  ('theme', 'nothing', 'vault', 490, null),
  ('theme', 'sixdays', 'vault', 460, null),
  ('avatar', 'ea-laurel', 'earned', 820, 'best:the-gauntlet:10'),
  ('avatar', 'ea-scope', 'earned', 580, 'best:fork-in-the-road:25'),
  ('avatar', 'ea-compass', 'earned', 460, 'played:notation-run,sand-mine-depths,fork-in-the-road,tower-defense'),
  ('theme', 'ledger', 'earned', 350, 'plays:50'),
  ('title', 'citizen', 'earned', 1050, 'best:fork-in-the-road:1000'),
  ('avatar', 'ea-banner', 'earned', 460, 'best:campaign-war:1'),
  ('title', 'general', 'earned', 700, 'best:campaign-war:2'),
  ('avatar', 'ea-medal', 'earned', 980, 'best:campaign-war:3');

-- ═══ 2. the altar's and the exchange's counters: the server's to write, read only through its functions ═══
alter table public.profiles add column if not exists credits_day     date;
alter table public.profiles add column if not exists credits_day_net integer not null default 0;
create table if not exists public.shop_state (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  gambit_day    timestamptz,                 -- the first offering of these 24 hours
  gambit_count  integer not null default 0,
  gambit_last   timestamptz,
  gambit_ledger jsonb   not null default '[]',
  gambit_lost   integer not null default 0,
  gambit_total  integer not null default 0,
  town_day      timestamptz,
  town_in       integer not null default 0);
alter table public.shop_state enable row level security;
revoke all on public.shop_state from public, anon, authenticated;
-- ⚠ when this first ran: the altar takes a browser's memories only from before it, so a made-up one must be dated
--   back past it, and fades as a real one would
create table if not exists public.shop_meta (k text primary key, at timestamptz not null default now());
alter table public.shop_meta enable row level security;
revoke all on public.shop_meta from public, anon, authenticated;
insert into public.shop_meta (k) values ('installed') on conflict do nothing;

-- ═══ 3. helpers ═══
create or replace function public.pjcc_list(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'avatar' then 'owned' when 'title' then 'owned_titles' when 'theme' then 'owned_themes' end
$$;
-- ⚠ a list that isn't a list is empty: jsonb's ? finds a key in an object, and anyone could write one before this ran
create or replace function public.pjcc_items(c jsonb, p_kind text) returns jsonb language sql immutable as $$
  select case when jsonb_typeof(c -> public.pjcc_list(p_kind)) = 'array' then c -> public.pjcc_list(p_kind) else '[]'::jsonb end
$$;

-- the rarity band, 1-6: a vault piece sits one band up (pjcc-profile.js rarityOf)
create or replace function public.pjcc_tier(p_value integer, p_vault boolean) returns integer language sql immutable as $$
  select least(6, (case when p_value >= 960 then 6 when p_value >= 640 then 5 when p_value >= 430 then 4
                        when p_value >= 230 then 3 when p_value >= 110 then 2 else 1 end)
                  + (case when p_vault then 1 else 0 end))
$$;
create or replace function public.pjcc_stake(p_tier integer) returns integer language sql immutable as $$
  select (array[10, 18, 30, 45, 65, 90])[greatest(1, least(6, p_tier))]
$$;

-- what the altar and the Quartermaster count as yours: the shop's and the vault's pieces in your lists
-- ⚠ only the catalog's: a made-up key in a list would sell for 5 credits, as many times as it was written
create or replace function public.pjcc_owned(c jsonb)
returns table (kind text, key text, worth integer, vault boolean)
language sql stable security definer set search_path = public as $$
  select cat.kind, cat.key, cat.value, cat.source = 'vault'
    from collectables cat
   where cat.source in ('shop', 'vault') and public.pjcc_items(c, cat.kind) ? cat.key
$$;

-- a piece out of your lists, and off you if you wore it
create or replace function public.pjcc_drop(c jsonb, p_kind text, p_key text) returns jsonb language sql immutable as $$
  select jsonb_set(c, array[public.pjcc_list(p_kind)],
           coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(public.pjcc_items(c, p_kind)) with ordinality a(e, n)
                      where e <> to_jsonb(p_key)), '[]'::jsonb))
         || case when c ->> p_kind is distinct from p_key then '{}'::jsonb
                 when p_kind = 'avatar' then '{"avatar": "human-1"}'::jsonb
                 when p_kind = 'theme' then '{"theme": "default"}'::jsonb
                 else '{"title": null}'::jsonb end
$$;
create or replace function public.pjcc_give(c jsonb, p_kind text, p_key text) returns jsonb language sql immutable as $$
  select case when public.pjcc_items(c, p_kind) ? p_key then c
              else jsonb_set(c, array[public.pjcc_list(p_kind)], public.pjcc_items(c, p_kind) || to_jsonb(p_key)) end
$$;

-- the one way this doc moves credits: add_credits' own day, counted net, spending included
create or replace function public.pjcc_credit(p_user uuid, p_amount integer) returns integer
language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'utc')::date; v_have int; v_on date; v_net int; v_out int;
begin
  select coalesce(credits, 0), credits_day, credits_day_net into v_have, v_on, v_net from profiles where id = p_user for update;
  if not found then raise exception 'No profile.'; end if;
  if v_on is distinct from v_day then v_net := 0; end if;
  if p_amount < 0 and v_have + p_amount < 0 then raise exception 'Not enough credits.'; end if;
  if p_amount > 0 and v_net + p_amount > 2000 then raise exception 'That is the most credits one day pays. Try again tomorrow.'; end if;
  update profiles set credits = v_have + p_amount, credits_day = v_day, credits_day_net = v_net + p_amount, updated_at = now()
   where id = p_user returning credits into v_out;
  return v_out;
end $$;

-- may this be worn? a catalog piece only if it's in your lists; anything else (a free face, a free title) always
create or replace function public.pjcc_wearable(c jsonb, p_kind text, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_key is null
      or not exists (select 1 from collectables where kind = p_kind and key = p_key)
      or public.pjcc_items(c, p_kind) ? p_key
$$;

-- your counters, made on first use and locked for this call (⚠ lock the profile first: every function here does)
create or replace function public.pjcc_state(p_user uuid) returns public.shop_state
language plpgsql security definer set search_path = public as $$
declare s shop_state;
begin
  insert into shop_state (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into s from shop_state where user_id = p_user for update;
  return s;
end $$;

-- the memories at a moment (the-gambit/index.html loadKarma): each halves every six days and is gone below 0.18;
-- the 24 worth most are kept, brightest first; and how many fell away, and the karma they sum to, 0-100
create or replace function public.pjcc_ledger(p_ledger jsonb, p_now bigint, out kept jsonb, out lost integer, out karma integer)
language plpgsql immutable as $$
declare e jsonb; ew float8;
begin
  kept := '[]'; lost := 0;
  for e in select x from jsonb_array_elements(case when jsonb_typeof(p_ledger) = 'array' then p_ledger else '[]' end) x loop
    ew := power(0.5::float8, greatest(0, (p_now - coalesce((e ->> 'at')::bigint, p_now)) / 86400000.0::float8) / 6);
    if ew >= 0.18 then kept := kept || jsonb_build_array(e || jsonb_build_object('w', ew)); else lost := lost + 1; end if;
  end loop;
  select coalesce(jsonb_agg(x order by coalesce((x ->> 'weight')::float8, 3) * (x ->> 'w')::float8 desc, n), '[]') into kept
    from jsonb_array_elements(kept) with ordinality a(x, n);
  if jsonb_array_length(kept) > 24 then
    lost := lost + jsonb_array_length(kept) - 24;
    select jsonb_agg(x order by n) into kept from jsonb_array_elements(kept) with ordinality a(x, n) where n <= 24;
  end if;
  select greatest(0, least(100, floor(coalesce(sum(coalesce((x ->> 'weight')::float8, 3) * (x ->> 'w')::float8), 0) + 0.5)))::int
    into karma from jsonb_array_elements(kept) x;
end $$;

-- the wheel's six weights (weights()): courage reshapes it, karma moves a little off "gone"
create or replace function public.pjcc_wheel(p_c float8, p_karma integer) returns float8[] language sql immutable as $$
  select array[greatest(0.06, 0.545 - 0.055 * p_c - l), 0.250 - 0.020 * p_c, 0.130 - 0.015 * p_c,
               0.055 + 0.040 * p_c, 0.017 + 0.030 * p_c + l / 2, 0.003 + 0.020 * p_c + l / 2]
    from (select least(0.09, coalesce(p_karma, 0) * 0.0009::float8) as l) x
$$;
-- what an outcome pays (multAt): the gain above 1x shrinks to a third at all-in
create or replace function public.pjcc_mult(p_t integer, p_c float8) returns float8 language sql immutable as $$
  select (array[0, 0.5, 1, 1 + 0.15 * s, 1 + 0.40 * s, 1 + 1.20 * s]::float8[])[p_t]
    from (select 1 - 0.667 * greatest(0, least(1, p_c)) as s) x
$$;

-- an earned piece's deed, read from the scores the server holds: best:<game>:<n>, plays:<n>, played:<game,game,...>
create or replace function public.pjcc_met(p_user uuid, p_rule text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare part text[] := string_to_array(p_rule, ':');
begin
  if part[1] = 'best' then
    return coalesce((select best_score from game_stats where user_id = p_user and game = part[2]), 0) >= part[3]::int;
  elsif part[1] = 'plays' then
    return coalesce((select sum(plays) from game_stats where user_id = p_user), 0) >= part[2]::int;
  elsif part[1] = 'played' then
    return not exists (select 1 from unnest(string_to_array(part[2], ',')) g(game)
                        where not exists (select 1 from game_stats s where s.user_id = p_user and s.game = g.game and s.plays > 0));
  end if;
  return false;
end $$;

-- ⚠ all but pjcc_wearable: the lock's trigger runs as the player, and a closed helper would fail every save
revoke all on function public.pjcc_list(text) from public, anon, authenticated;
revoke all on function public.pjcc_items(jsonb, text) from public, anon, authenticated;
revoke all on function public.pjcc_tier(integer, boolean) from public, anon, authenticated;
revoke all on function public.pjcc_stake(integer) from public, anon, authenticated;
revoke all on function public.pjcc_owned(jsonb) from public, anon, authenticated;
revoke all on function public.pjcc_drop(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.pjcc_give(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.pjcc_credit(uuid, integer) from public, anon, authenticated;
revoke all on function public.pjcc_state(uuid) from public, anon, authenticated;
revoke all on function public.pjcc_ledger(jsonb, bigint) from public, anon, authenticated;
revoke all on function public.pjcc_wheel(float8, integer) from public, anon, authenticated;
revoke all on function public.pjcc_mult(integer, float8) from public, anon, authenticated;
revoke all on function public.pjcc_met(uuid, text) from public, anon, authenticated;

-- ═══ 4. what you own: only this doc's functions change the lists, and you wear only what you own ═══
create or replace function public.profiles_keep_owned() returns trigger
language plpgsql set search_path = public as $$
declare o jsonb := '{}'; c jsonb; k text;
begin
  -- the server's functions run as their owner; a player's own write runs as a player
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'UPDATE' and jsonb_typeof(old.companion) = 'object' then o := old.companion; end if;
  c := (case when jsonb_typeof(new.companion) = 'object' then new.companion else '{}'::jsonb end)
       - 'owned' - 'owned_titles' - 'owned_themes';
  -- ⚠ the server's lists back, whatever the page sent: a tab that missed a purchase would write it away
  foreach k in array array['owned', 'owned_titles', 'owned_themes'] loop
    if o ? k then c := c || jsonb_build_object(k, o -> k); end if;
  end loop;
  -- ⚠ a piece you don't own falls back to what you wore, never an error: one stale tab would fail every save
  foreach k in array array['avatar', 'title', 'theme'] loop
    if not public.pjcc_wearable(c, k, c ->> k) then
      c := case when o ? k and public.pjcc_wearable(c, k, o ->> k) then c || jsonb_build_object(k, o -> k) else c - k end;
    end if;
  end loop;
  new.companion := c;
  return new;
end $$;
drop trigger if exists profiles_keep_owned on public.profiles;
create trigger profiles_keep_owned before insert or update on public.profiles
  for each row execute function public.profiles_keep_owned();

-- ═══ 5. buying, selling back, claiming ═══
create or replace function public.buy_item(p_kind text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_price int; c jsonb; v_left int;
begin
  if me is null then raise exception 'not signed in'; end if;
  select value into v_price from collectables where kind = p_kind and key = p_key and source = 'shop';
  if v_price is null then raise exception 'That is not for sale.'; end if;
  select case when jsonb_typeof(companion) = 'object' then companion else '{}'::jsonb end into c
    from profiles where id = me for update;
  if not found then raise exception 'No profile.'; end if;
  if public.pjcc_items(c, p_kind) ? p_key then raise exception 'Already yours.'; end if;
  v_left := public.pjcc_credit(me, -v_price);
  c := public.pjcc_give(c, p_kind, p_key) || jsonb_build_object(p_kind, p_key);   -- bought and worn, as the shop always did
  update profiles set companion = c, updated_at = now() where id = me;
  return jsonb_build_object('credits', v_left, 'companion', c);
end $$;

create or replace function public.sell_item(p_kind text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c jsonb; v_worth int; v_vault boolean; v_paid int; v_left int;
begin
  if me is null then raise exception 'not signed in'; end if;
  select case when jsonb_typeof(companion) = 'object' then companion else '{}'::jsonb end into c
    from profiles where id = me for update;
  if not found then raise exception 'No profile.'; end if;
  select o.worth, o.vault into v_worth, v_vault from public.pjcc_owned(c) o where o.kind = p_kind and o.key = p_key;
  v_paid := case when v_vault then 0 else floor(coalesce(v_worth, 0) * 0.25) end;   -- PJCC.SELL_RATE, floored
  if v_paid < 1 then raise exception 'That one is not for sale.'; end if;
  c := public.pjcc_drop(c, p_kind, p_key);
  -- ⚠ the piece goes only if the pay does: past the day's limit the sale is refused, the piece kept
  v_left := public.pjcc_credit(me, v_paid);
  update profiles set companion = c, updated_at = now() where id = me;
  return jsonb_build_object('paid', v_paid, 'credits', v_left, 'companion', c);
end $$;

create or replace function public.claim_earned(p_kind text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_rule text; c jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  select rule into v_rule from collectables where kind = p_kind and key = p_key and source = 'earned';
  if v_rule is null then raise exception 'That is not an earned piece.'; end if;
  select case when jsonb_typeof(companion) = 'object' then companion else '{}'::jsonb end into c
    from profiles where id = me for update;
  if not found then raise exception 'No profile.'; end if;
  if public.pjcc_items(c, p_kind) ? p_key then raise exception 'Already claimed.'; end if;
  if not public.pjcc_met(me, v_rule) then raise exception 'Not earned yet.'; end if;
  c := public.pjcc_give(c, p_kind, p_key);
  update profiles set companion = c, updated_at = now() where id = me;
  return jsonb_build_object('companion', c);
end $$;

-- ═══ 6. the Gambit: the server rolls (the-gambit/index.html shows the odds; test:sql holds the two together) ═══
-- the altar as you'd find it now: your memories aged, your karma, what's left of the 3 and when they come back
create or replace function public.gambit_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); s shop_state; l record; now_ms bigint := floor(extract(epoch from now()) * 1000)::bigint;
        v_open boolean;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into s from shop_state where user_id = me;
  select * into l from public.pjcc_ledger(s.gambit_ledger, now_ms);
  v_open := s.gambit_day is null or s.gambit_day < now() - interval '24 hours';
  return jsonb_build_object(
    'ledger', (select coalesce(jsonb_agg(x - 'w' order by n), '[]') from jsonb_array_elements(l.kept) with ordinality a(x, n)),
    'lost', coalesce(s.gambit_lost, 0) + l.lost, 'total', coalesce(s.gambit_total, 0), 'karma', l.karma,
    'left', case when v_open then 3 else greatest(0, 3 - s.gambit_count) end,
    'reopens', case when v_open then null else floor(extract(epoch from s.gambit_day + interval '24 hours') * 1000)::bigint end,
    'last', coalesce(floor(extract(epoch from s.gambit_last) * 1000)::bigint, 0), 'now', now_ms,
    'can_import', s.gambit_day is null);
end $$;

-- ⚠ the browser's memories, taken until your first offering here (they lived where anyone could write one): the 24
--   worth most, each worth 3-30, none dated ahead, a piece only if the catalog sells or keeps it, else it comes home as credits
create or replace function public.gambit_import(p_ledger jsonb, p_lost integer, p_total integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s shop_state; now_ms bigint := floor(extract(epoch from now()) * 1000)::bigint;
        v_since bigint := floor(extract(epoch from least(now(), coalesce((select at from shop_meta where k = 'installed'), now()))) * 1000)::bigint;
        e jsonb; got jsonb := '[]'; l record; v_at numeric; v_kind text; v_key text;
begin
  if me is null then raise exception 'not signed in'; end if;
  perform 1 from profiles where id = me for update;
  if not found then raise exception 'No profile.'; end if;
  s := public.pjcc_state(me);
  if s.gambit_day is not null then return jsonb_build_object('imported', false) || public.gambit_state(); end if;
  for e in select x from jsonb_array_elements(case when jsonb_typeof(p_ledger) = 'array' then p_ledger else '[]' end) x limit 48 loop
    continue when jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e -> 'at') is distinct from 'number';
    v_at := floor((e ->> 'at')::numeric);
    continue when v_at > v_since or v_at < 0;
    continue when exists (select 1 from jsonb_array_elements(s.gambit_ledger || got) y where (y ->> 'at')::numeric = v_at);
    v_kind := e ->> 'kind'; v_key := e ->> 'key';
    if not exists (select 1 from collectables where kind = v_kind and key = v_key and source in ('shop', 'vault')) then
      v_kind := null; v_key := null;
    end if;
    got := got || jsonb_build_array(jsonb_build_object('at', v_at::bigint,
      'weight', greatest(3, least(30, coalesce(case when jsonb_typeof(e -> 'weight') = 'number' then round((e ->> 'weight')::numeric) end, 3)))::int,
      'cred', greatest(0, least(2000, coalesce(case when jsonb_typeof(e -> 'cred') = 'number' then floor((e ->> 'cred')::numeric) end, 0)))::int,
      'kind', v_kind, 'key', v_key));
  end loop;
  select * into l from public.pjcc_ledger(s.gambit_ledger || got, now_ms);
  update shop_state set
      gambit_ledger = (select coalesce(jsonb_agg(x - 'w' order by n), '[]') from jsonb_array_elements(l.kept) with ordinality a(x, n)),
      gambit_lost = least(100000, gambit_lost + l.lost + greatest(0, least(100000, coalesce(p_lost, 0)))),
      gambit_total = least(100000, gambit_total + greatest(0, least(100000, coalesce(p_total, 0))))
   where user_id = me;
  return jsonb_build_object('imported', true) || public.gambit_state();
end $$;

create or replace function public.gambit_offer(p_credits integer, p_kind text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s shop_state; c jsonb; now_ms bigint := floor(extract(epoch from now()) * 1000)::bigint;
        v_have int; v_worth int; v_vault boolean; v_tier int := 0; v_best int; ov int; cf float8; iv float8 := 0;
        cour float8; l record; w float8[]; tot float8 := 0; r float8; i int; t int := 1; mult float8; reward int;
        repay int := 0; kept jsonb; e jsonb; lost int; homed jsonb; homed_back boolean := false; boon jsonb;
        chance float8; v_ceil int; want_vault boolean; v_left int; v_day timestamptz; v_count int;
begin
  if me is null then raise exception 'not signed in'; end if;
  select coalesce(credits, 0), case when jsonb_typeof(companion) = 'object' then companion else '{}'::jsonb end
    into v_have, c from profiles where id = me for update;
  if not found then raise exception 'No profile.'; end if;
  s := public.pjcc_state(me);
  -- three offerings in the 24 hours from the first, and the altar rests 45 seconds between them
  v_day := s.gambit_day; v_count := s.gambit_count;
  if v_day is null or v_day < now() - interval '24 hours' then v_day := now(); v_count := 0; end if;
  if v_count >= 3 then raise exception 'The altar has taken three today.'; end if;
  if s.gambit_last > now() - interval '45 seconds' then raise exception 'The altar rests.'; end if;
  p_credits := coalesce(p_credits, 0);
  if p_credits < 0 or p_credits > v_have then raise exception 'Not enough credits.'; end if;
  if p_key is not null then
    select o.worth, o.vault into v_worth, v_vault from public.pjcc_owned(c) o where o.kind = p_kind and o.key = p_key;
    if v_worth is null then raise exception 'That piece is not yours to lay down.'; end if;
    v_tier := public.pjcc_tier(v_worth, v_vault);
  end if;
  ov := p_credits + case when p_key is null then 0 else public.pjcc_stake(v_tier) end;
  if ov <= 0 then raise exception 'Lay something down.'; end if;
  -- courage (courage()): what you gave against what you have; your best piece counts as near all-in, whatever its band
  cf := case when v_have > 0 then p_credits::float8 / v_have else 0 end;
  if p_key is not null then
    iv := 0.30::float8 + (v_tier - 1) * 0.14::float8;
    select max(o.worth) into v_best from public.pjcc_owned(c) o;
    if v_best > 0 and v_worth >= v_best then iv := greatest(iv, 0.95); end if;
  end if;
  cour := greatest(0, least(1, greatest(cf, iv)));
  select * into l from public.pjcc_ledger(s.gambit_ledger, now_ms);
  kept := l.kept; lost := l.lost;
  w := public.pjcc_wheel(cour, l.karma);
  for i in 1..6 loop tot := tot + w[i]; end loop;
  r := random() * tot;
  for i in 1..6 loop r := r - w[i]; if r <= 0 then t := i; exit; end if; end loop;
  mult := public.pjcc_mult(t, cour);
  -- the offering goes first
  if p_credits > 0 then perform public.pjcc_credit(me, -p_credits); end if;
  if p_key is not null then c := public.pjcc_drop(c, p_kind, p_key); end if;
  reward := case when mult > 0 then greatest(1, floor(ov * mult + 0.5))::int else 0 end;
  -- an old sacrifice comes home: a roll, weighted to the brightest memory; the piece itself if you don't hold it
  if mult >= 1 and jsonb_array_length(kept) > 0 and random() < least(0.07, 0.012::float8 + l.karma * 0.0006::float8) then
    select sum((x ->> 'w')::float8) into tot from jsonb_array_elements(kept) x;
    r := random() * tot;
    for e in select x from jsonb_array_elements(kept) with ordinality a(x, n) order by n loop
      homed := e; r := r - (e ->> 'w')::float8; exit when r <= 0;
    end loop;
    if homed ->> 'key' is not null and not exists (select 1 from public.pjcc_owned(c) o
                                                    where o.kind = homed ->> 'kind' and o.key = homed ->> 'key') then
      c := public.pjcc_give(c, homed ->> 'kind', homed ->> 'key'); homed_back := true;
    else
      repay := greatest(1, least(coalesce((homed ->> 'cred')::int, 1), floor(ov * 0.5 + 0.5)::int));
      reward := reward + repay;
    end if;
    select coalesce(jsonb_agg(x order by n), '[]') into kept from jsonb_array_elements(kept) with ordinality a(x, n)
     where (x ->> 'at') is distinct from (homed ->> 'at');
  end if;
  if reward > 0 then
    -- what comes back: only above even; a piece on the altar draws at most one band above it, credits alone the shop only
    chance := case when mult <= 1 then 0 when p_key is not null then least(0.26, 0.16 + 0.10 * cour)
                   when cour >= 0.85 then 0.06 else 0 end;
    if random() < chance then
      v_ceil := case when p_key is not null then least(6, v_tier + 1) else 3 end;
      want_vault := p_key is not null and random() < 0.22;
      with pool as (select cat.kind, cat.key, cat.source from collectables cat
                     where cat.source in ('shop', 'vault') and public.pjcc_tier(cat.value, cat.source = 'vault') <= v_ceil
                       and not (public.pjcc_items(c, cat.kind) ? cat.key))
      select jsonb_build_object('kind', pool.kind, 'key', pool.key) into boon from pool
       where pool.source = case when want_vault and exists (select 1 from pool q where q.source = 'vault') then 'vault'
                                when exists (select 1 from pool q where q.source = 'shop') then 'shop' else 'vault' end
       order by random() limit 1;
      if boon is not null then c := public.pjcc_give(c, boon ->> 'kind', boon ->> 'key'); end if;
    end if;
    v_left := public.pjcc_credit(me, reward);
  else
    -- only what came back with nothing is remembered: worth its offering, clamped 3-30, fading from today
    kept := jsonb_build_array(jsonb_build_object('at', now_ms, 'weight', greatest(3, least(30, floor(ov * 0.12::float8 + 0.5)))::int,
              'cred', p_credits, 'kind', case when p_key is null then null else p_kind end, 'key', p_key, 'w', 1)) || kept;
    if jsonb_array_length(kept) > 24 then
      lost := lost + jsonb_array_length(kept) - 24;
      select jsonb_agg(x order by n) into kept from jsonb_array_elements(kept) with ordinality a(x, n) where n <= 24;
    end if;
    s.gambit_total := s.gambit_total + 1;
    select coalesce(credits, 0) into v_left from profiles where id = me;
  end if;
  update shop_state set gambit_day = v_day, gambit_count = v_count + 1, gambit_last = now(),
      gambit_ledger = (select coalesce(jsonb_agg(x - 'w' order by n), '[]') from jsonb_array_elements(kept) with ordinality a(x, n)),
      gambit_lost = s.gambit_lost + lost, gambit_total = s.gambit_total
   where user_id = me;
  update profiles set companion = c, updated_at = now() where id = me;
  return jsonb_build_object('tier', (array['gone', 'half', 'even', 'trickle', 'good', 'great'])[t], 'mult', mult,
      'reward', reward, 'repay', repay, 'boon', boon, 'staked', ov, 'courage', cour, 'credits', v_left, 'companion', c,
      'homed', case when homed is null then null else (homed - 'w') || jsonb_build_object('back', homed_back) end)
    || public.gambit_state();
end $$;

-- ═══ 7. the town's exchange: its ore for these credits, one a trade ═══
-- ⚠ the ore is the town's word (its save is on the player's machine): at most 100 credits a day come in from it
create or replace function public.town_exchange(p_dir integer) returns integer
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s shop_state;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_dir is null or p_dir not in (1, -1) then raise exception 'One credit a trade.'; end if;
  perform 1 from profiles where id = me for update;
  if not found then raise exception 'No profile.'; end if;
  if p_dir = -1 then return public.pjcc_credit(me, -1); end if;
  s := public.pjcc_state(me);
  if s.town_day is null or s.town_day < now() - interval '24 hours' then s.town_day := now(); s.town_in := 0; end if;
  if s.town_in >= 100 then raise exception 'The exchange has paid out 100 today.'; end if;
  update shop_state set town_day = s.town_day, town_in = s.town_in + 1 where user_id = me;
  return public.pjcc_credit(me, 1);
end $$;

revoke all on function public.buy_item(text, text) from public, anon;
revoke all on function public.sell_item(text, text) from public, anon;
revoke all on function public.claim_earned(text, text) from public, anon;
revoke all on function public.gambit_state() from public, anon;
revoke all on function public.gambit_import(jsonb, integer, integer) from public, anon;
revoke all on function public.gambit_offer(integer, text, text) from public, anon;
revoke all on function public.town_exchange(integer) from public, anon;
grant execute on function public.buy_item(text, text) to authenticated;
grant execute on function public.sell_item(text, text) to authenticated;
grant execute on function public.claim_earned(text, text) to authenticated;
grant execute on function public.gambit_state() to authenticated;
grant execute on function public.gambit_import(jsonb, integer, integer) to authenticated;
grant execute on function public.gambit_offer(integer, text, text) to authenticated;
grant execute on function public.town_exchange(integer) to authenticated;
```

## Step 2 — check it took

```sql
select (select count(*) from public.collectables) = 63 as catalog,
       exists (select 1 from pg_trigger where tgname = 'profiles_keep_owned') as lock,
       not has_function_privilege('authenticated', 'public.pjcc_credit(uuid, integer)', 'execute') as closed,
       not has_table_privilege('authenticated', 'public.shop_state', 'select') as private;
-- all four: true
```

Then buy something cheap signed in: your credits drop by its price, and it's on you.
