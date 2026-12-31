# The rating lock — Supabase setup (Nate-gated, ~2 minutes)

Run Step 1 once in Supabase → SQL Editor. Safe to run again.

**"The server" means your Supabase project**, the database every account lives in. Its functions run
on Supabase's computers, not in a player's browser: a player can call one, but can't change what it does.

**Already ran it? Run Step 1 again, all of it** (12-31: 50 puzzles a day move the puzzle rating, and none counts
above 1700, the room's hardest).

**What it changes:** a player can no longer write their own credits, Park Tables rating or puzzle numbers.
Each one moves only through a server function:

| Number | Moves through | Limit |
|---|---|---|
| credits | `add_credits` | a day adds at most 2,000 more than it spends; spending stops at 0 |
| Park Tables rating | `settle_park_rating` | only a result the server's referee checks (run Step 1 of `docs/park-tables-setup.md` again) |
| puzzle rating | `settle_puzzle` (new) | the browser says solved or missed, the server does the math; 50 puzzles a day move it, none counts above 1700 (the room's hardest), 300 an hour count |
| a browser's puzzle history | `import_puzzle_progress` (new) | once per account, up to 1640 |

**Order doesn't matter.** The site works before and after: until this runs it writes the puzzle numbers the old
way, and after, it asks the server.

**What it can't stop:** a player claiming solves they didn't make, though no faster or higher than a player who
solves every puzzle right (50 a day, none above 1700); credits from games they didn't really play, up to the daily
limit. No site can stop an engine solving a puzzle; only games played on the server would close the credits.

## Step 1 — run this in Supabase → SQL Editor

```sql
-- ═══ 1. a player writes only their name and their look ════════════════════════════════
-- ⚠ RLS limits WHICH ROW a player changes, not which columns: without this, a player types their own credits and ratings.
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, codename) on public.profiles to authenticated;
grant update (codename, companion, updated_at) on public.profiles to authenticated;

-- ═══ 2. credits: still one call, now capped ═══════════════════════════════════════════
alter table public.profiles add column if not exists credits_day     date;
alter table public.profiles add column if not exists credits_day_net integer not null default 0;

create or replace function public.add_credits(amount int)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_day date := (now() at time zone 'utc')::date;
        v_have int; v_on date; v_net int; v_out int;
begin
  if me is null or amount is null then return null; end if;
  select coalesce(credits, 0), credits_day, credits_day_net into v_have, v_on, v_net
    from profiles where id = me for update;
  if not found then return null; end if;
  if amount = 0 then return v_have; end if;
  if v_on is distinct from v_day then v_net := 0; end if;
  if amount < 0 and v_have + amount < 0 then raise exception 'Not enough credits.'; end if;
  -- ⚠ the day counts NET, spending included: counted gross, the altar's win on a big offering is refused and the
  --   offering lost (it pays up to 2.7 times what was laid down)
  if amount > 0 and v_net + amount > 2000 then raise exception 'That is the most credits one day pays. Try again tomorrow.'; end if;
  update profiles set credits = v_have + amount, credits_day = v_day, credits_day_net = v_net + amount,
    updated_at = now() where id = me returning credits into v_out;
  return v_out;
end $$;
revoke all on function public.add_credits(int) from public, anon;
grant execute on function public.add_credits(int) to authenticated;

-- ═══ 3. the puzzle rating: the browser says solved or missed, the server does the math ═══
-- ⚠ the same math as PJCC.settlePuzzle() in assets/js/pjcc-profile.js, to the digit: test:sql runs the two side by side.
alter table public.profiles add column if not exists puzzle_hour       timestamptz;
alter table public.profiles add column if not exists puzzle_hour_count integer not null default 0;
alter table public.profiles add column if not exists puzzle_recent     text[]  not null default '{}';
alter table public.profiles add column if not exists puzzle_imported   boolean not null default false;
alter table public.profiles add column if not exists puzzle_day        timestamptz;
alter table public.profiles add column if not exists puzzle_day_count  integer not null default 0;

create or replace function public.settle_puzzle(p_puzzle integer, p_score double precision, p_id text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v profiles%rowtype; pr int; s double precision; k int; e double precision;
        v_rating int; v_solved int; v_clean int; v_recent text[]; v_rated boolean;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into v from profiles where id = me for update;
  if not found then raise exception 'no profile'; end if;
  -- a retry whose first answer was lost on the way back counts nothing
  if p_puzzle is null or p_puzzle < 100 or p_id = any(v.puzzle_recent) then
    return json_build_object('rating', v.puzzle_rating, 'solved', v.puzzle_solved, 'clean', v.puzzle_clean, 'counted', false);
  end if;
  if v.puzzle_hour is null or v.puzzle_hour < now() - interval '1 hour' then
    v.puzzle_hour := now(); v.puzzle_hour_count := 0;
  end if;
  if v.puzzle_hour_count >= 300 then raise exception 'That is the most puzzles one hour counts.'; end if;
  -- ⚠ 50 a day move the rating: past that, a script of claimed wins climbs faster than any player could
  if v.puzzle_day is null or v.puzzle_day < now() - interval '24 hours' then
    v.puzzle_day := now(); v.puzzle_day_count := 0;
  end if;
  v_rated := v.puzzle_day_count < 50;
  s := greatest(0, least(1, coalesce(p_score, 1)));
  -- ⚠ a puzzle counts as at most 1700, the hardest the room makes (test:profile measures it), and at most 400 above
  --   you: past those, a claimed win pays more than any real one
  pr := least(p_puzzle, 1700, v.puzzle_rating + 400);
  k := case when v.puzzle_solved < 10 then 40 when v.puzzle_solved < 50 then 24 else 16 end;
  e := 1 / (1 + power(10::float8, (pr - v.puzzle_rating) / 400::float8));
  v_rating := v.puzzle_rating;
  -- floor(x + 0.5) is JavaScript's Math.round; Postgres' round() differs on halves
  if v_rated then v_rating := greatest(300, least(2600, floor(v.puzzle_rating + k * (s - e) + 0.5)::int)); end if;
  v_solved := v.puzzle_solved + 1;
  v_clean := least(v_solved, v.puzzle_clean + (case when s >= 1 then 1 else 0 end));
  v_recent := v.puzzle_recent;
  if p_id is not null then
    v_recent := array_append(v_recent, p_id);
    v_recent := v_recent[greatest(1, cardinality(v_recent) - 63):];
  end if;
  update profiles set puzzle_rating = v_rating, puzzle_solved = v_solved, puzzle_clean = v_clean,
    puzzle_hour = v.puzzle_hour, puzzle_hour_count = v.puzzle_hour_count + 1, puzzle_recent = v_recent,
    puzzle_day = v.puzzle_day, puzzle_day_count = v.puzzle_day_count + (case when v_rated then 1 else 0 end)
    where id = me;
  return json_build_object('rating', v_rating, 'solved', v_solved, 'clean', v_clean, 'counted', true, 'k', k,
    'rated', v_rated, 'day_start', v.puzzle_day, 'day_count', v.puzzle_day_count + (case when v_rated then 1 else 0 end));
end $$;

-- a browser's history reaches the account once; 1640 is the room's top level, so no import lands above it
create or replace function public.import_puzzle_progress(p_rating integer, p_solved integer, p_clean integer)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v profiles%rowtype; v_rating int; v_solved int; v_clean int;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into v from profiles where id = me for update;
  if not found then raise exception 'no profile'; end if;
  if v.puzzle_imported then
    return json_build_object('imported', false, 'rating', v.puzzle_rating, 'solved', v.puzzle_solved, 'clean', v.puzzle_clean);
  end if;
  v_rating := greatest(v.puzzle_rating, least(1640, coalesce(p_rating, 0)));
  v_solved := greatest(v.puzzle_solved, least(5000, coalesce(p_solved, 0)));
  v_clean  := greatest(v.puzzle_clean, least(v_solved, coalesce(p_clean, 0)));
  update profiles set puzzle_rating = v_rating, puzzle_solved = v_solved, puzzle_clean = v_clean,
    puzzle_imported = true where id = me;
  return json_build_object('imported', true, 'rating', v_rating, 'solved', v_solved, 'clean', v_clean);
end $$;

revoke all on function public.settle_puzzle(integer, double precision, text) from public, anon;
revoke all on function public.import_puzzle_progress(integer, integer, integer) from public, anon;
grant execute on function public.settle_puzzle(integer, double precision, text) to authenticated;
grant execute on function public.import_puzzle_progress(integer, integer, integer) to authenticated;
```

## Step 2 — check it took

```sql
select not has_column_privilege('authenticated', 'public.profiles', 'credits', 'UPDATE')       as credits_locked,
       not has_column_privilege('authenticated', 'public.profiles', 'pjcc_rating', 'UPDATE')   as rating_locked,
       not has_column_privilege('authenticated', 'public.profiles', 'puzzle_rating', 'UPDATE') as puzzle_locked,
       has_column_privilege('authenticated', 'public.profiles', 'companion', 'UPDATE')         as look_still_theirs;
-- all four: true
```

Then solve one puzzle signed in, and `puzzle_hour_count` and `puzzle_day_count` on your row each go up by one.
