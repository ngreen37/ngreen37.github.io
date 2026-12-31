# The Park Tables — matchmaking setup (Nate-gated, ~5 minutes)

The Park Tables (`/games/park-tables/`) is player-vs-player correspondence chess — and
"Challenge McPuppy" games against you.

**"The server" means your Supabase project**, the database every account lives in. Its functions run
on Supabase's computers, not in a player's browser: a player can call one, but can't change what it does.

**Already set up? Run Step 1 again, all of it** (12-31: three rated games a day between the
same two players move ratings; 12-30: the server referees every move and every result).
Every block here is safe to run again: what is already there stays as it is, and live games
are untouched.

**The trust model:** the server decides WHO may act (your seat, your turn, one claim per open
table) and WHAT happened. Every move goes through its own copy of the site's chess engine
(`pt_replay`), which keeps the board; a result counts only if the position, a resignation or
the clock says so. The anon key can't go around any of it.

**The PJCC Rating (v2):** every operative starts at **250**. Rated finished games move both
players by Elo (K=32, floor 100) — beat someone rated far above you and you take more
points; the expected result costs almost nothing. The math runs **server-side only**
(`settle_park_rating`, granted to nobody), triggered once per match by `finish_match` /
`claim_timeout`; a voided or unrated game never touches ratings. In any 24 hours, three
rated games between the same two players move ratings; a fourth is played but rates nothing,
so two accounts can't trade wins for points. Casual tables are the no-rating option. Ratings
have no credit value, so there is still no economy to attack — the worst a farmer can
inflate is a number next to their own codename.

**Time controls (v2):** per-move clocks — none (casual pace), 1 day, or 3 days per
move. (The SQL allow-list below still accepts **3600** and is unchanged; the 1-hour rung was
taken out of the UI on 2026-08-20 — an hour a move is not fast on a board that polls every
four seconds, and offering it as the quick option was the only place the site said so. Any
table already on 3600 keeps working.) A flag only falls when the OPPONENT claims it (`claim_timeout`), like correspondence
sites: if nobody claims, the game simply waits. The clock starts when the seat fills.

## Step 1 — run this in Supabase → SQL Editor

```sql
-- ═══ The Park Tables: tables + config ═══════════════════════════════════════
create table if not exists public.matches (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  white        uuid not null references auth.users(id) on delete cascade,
  black        uuid references auth.users(id) on delete cascade,
  white_name   text not null,
  black_name   text,
  vs_creator   boolean not null default false,
  moves        text not null default '',   -- space-separated UCI: e2e4 e7e5 a7a8q
  fen          text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  status       text not null default 'open' check (status in ('open','active','done')),
  result       text,                        -- '1-0' | '0-1' | '1/2-1/2'
  win_reason   text,
  last_move_at timestamptz,
  emote_w      smallint, emote_w_at timestamptz,
  emote_b      smallint, emote_b_at timestamptz
);
create index if not exists matches_status_idx on public.matches (status, vs_creator);
create index if not exists matches_white_idx  on public.matches (white);
create index if not exists matches_black_idx  on public.matches (black);

-- who the Creator is (claim target for "Challenge McPuppy" tables)
create table if not exists public.match_config ( creator_id uuid primary key );

-- ═══ v2: PJCC Ratings + time controls ═══════════════════════════════════════
alter table public.matches add column if not exists rated        boolean not null default true;
alter table public.matches add column if not exists control_secs integer;         -- null = casual pace
alter table public.matches add column if not exists rating_w     integer;         -- snapshots for display
alter table public.matches add column if not exists rating_b     integer;
alter table public.matches add column if not exists delta_w      integer;         -- set once by the settle
alter table public.matches add column if not exists delta_b      integer;
alter table public.matches add column if not exists settled_at   timestamptz;
alter table public.matches add column if not exists pair_capped  boolean not null default false;   -- played, rated nothing

-- every operative starts at 250
alter table public.profiles add column if not exists pjcc_rating integer not null default 250;
alter table public.profiles add column if not exists rated_games integer not null default 0;

alter table public.matches      enable row level security;
alter table public.match_config enable row level security;

-- signed-in players can READ everything (browsing open tables + watching games);
-- ALL writes go through the functions below — there are no insert/update policies.
drop policy if exists "matches readable"      on public.matches;
drop policy if exists "match config readable" on public.match_config;
create policy "matches readable"      on public.matches      for select to authenticated using (true);
create policy "match config readable" on public.match_config for select to authenticated using (true);

-- ═══ the rating settle — granted to NOBODY; only the definer functions below
--     may reach it. Runs exactly once per match (delta_w is the latch). ══════
create or replace function public.settle_park_rating(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype; ra int; rb int; ea numeric; sa numeric; k int := 32; da int; n int;
begin
  select * into m from matches where id = p_id for update;
  if m.id is null or m.status <> 'done' or not m.rated or m.black is null
     or m.result not in ('1-0','0-1','1/2-1/2')
     or coalesce(m.win_reason,'') = 'voided'
     or m.delta_w is not null then return; end if;
  -- ⚠ both players' rows first, in one order: two of a pair's games settling at once would each miss the other
  perform 1 from profiles where id in (m.white, m.black) order by id for update;
  -- ⚠ three rated games a day between the same two players move ratings: past that, two accounts trade wins for points
  select count(*) into n from matches
   where id <> m.id and settled_at > now() - interval '24 hours' and not pair_capped
     and ((white = m.white and black = m.black) or (white = m.black and black = m.white));
  if n >= 3 then
    update matches set delta_w = 0, delta_b = 0, pair_capped = true, settled_at = now() where id = p_id;
    return;
  end if;
  select pjcc_rating into ra from profiles where id = m.white;
  select pjcc_rating into rb from profiles where id = m.black;
  if ra is null or rb is null then return; end if;
  ea := 1.0 / (1.0 + power(10.0, (rb - ra) / 400.0));   -- white's expected score
  sa := case m.result when '1-0' then 1.0 when '0-1' then 0.0 else 0.5 end;
  da := round(k * (sa - ea));                            -- black's delta is exactly -da
  update profiles set pjcc_rating = greatest(100, pjcc_rating + da),
    rated_games = rated_games + 1 where id = m.white;
  update profiles set pjcc_rating = greatest(100, pjcc_rating - da),
    rated_games = rated_games + 1 where id = m.black;
  update matches set delta_w = da, delta_b = -da, settled_at = now() where id = p_id;
end $$;
revoke all on function public.settle_park_rating(uuid) from public, anon, authenticated;

-- ═══ THE REFEREE: assets/js/pjcc-chess.js in SQL, move for move ═══════════════════════
-- ⚠ test:sql runs it beside the page's engine: perft, every legal move and FEN along random games, every result.
-- A board is text[64]: square i = rank*8 + file at b[i+1], rank 0 the 8th rank, '.' empty, white UPPERCASE.
-- Castling rights are a string in the order K Q k q ('' when none); ep is a square or -1.
create or replace function public.pt_name(i int) returns text language sql immutable as $$
  select chr(97 + i % 8) || (8 - i / 8)::text $$;
create or replace function public.pt_sq(n text) returns int language sql immutable as $$
  select (8 - substr(n, 2, 1)::int) * 8 + ascii(substr(n, 1, 1)) - 97 $$;

create or replace function public.pt_board(p_fen text) returns text[] language plpgsql immutable as $$
declare b text[] := array_fill('.'::text, array[64]); rws text[] := string_to_array(split_part(btrim(p_fen), ' ', 1), '/');
        r int; f int; i int; ch text; rw text;
begin
  for r in 0..7 loop
    f := 0; rw := coalesce(rws[r + 1], '');
    for i in 1..length(rw) loop
      ch := substr(rw, i, 1);
      if ch ~ '^[1-8]$' then f := f + ch::int; elsif f < 8 then b[r * 8 + f + 1] := ch; f := f + 1; end if;
    end loop;
  end loop;
  return b;
end $$;

create or replace function public.pt_attacked(b text[], sq int, by_ text) returns boolean language plpgsql immutable as $$
declare r int := sq / 8; f int := sq % 8; nr int; nf int; i int; d text; w boolean := by_ = 'w';
        kn int[] := '{-2,-1,-2,1,-1,-2,-1,2,1,-2,1,2,2,-1,2,1}'; kg int[] := '{-1,-1,-1,0,-1,1,0,-1,0,1,1,-1,1,0,1,1}';
        dg int[] := '{-1,-1,-1,1,1,-1,1,1}'; og int[] := '{-1,0,1,0,0,-1,0,1}';
        n_ text := case when w then 'N' else 'n' end; k_ text := case when w then 'K' else 'k' end;
        p_ text := case when w then 'P' else 'p' end; b_ text := case when w then 'B' else 'b' end;
        r_ text := case when w then 'R' else 'r' end; q_ text := case when w then 'Q' else 'q' end;
begin
  for i in 0..7 loop
    nr := r + kn[2 * i + 1]; nf := f + kn[2 * i + 2];
    if nr between 0 and 7 and nf between 0 and 7 and b[nr * 8 + nf + 1] = n_ then return true; end if;
    nr := r + kg[2 * i + 1]; nf := f + kg[2 * i + 2];
    if nr between 0 and 7 and nf between 0 and 7 and b[nr * 8 + nf + 1] = k_ then return true; end if;
  end loop;
  nr := r + case when w then 1 else -1 end;
  if nr between 0 and 7 then
    if f > 0 and b[nr * 8 + f] = p_ then return true; end if;
    if f < 7 and b[nr * 8 + f + 2] = p_ then return true; end if;
  end if;
  for i in 0..3 loop
    nr := r + dg[2 * i + 1]; nf := f + dg[2 * i + 2];
    while nr between 0 and 7 and nf between 0 and 7 loop
      d := b[nr * 8 + nf + 1];
      if d <> '.' then if d = b_ or d = q_ then return true; end if; exit; end if;
      nr := nr + dg[2 * i + 1]; nf := nf + dg[2 * i + 2];
    end loop;
    nr := r + og[2 * i + 1]; nf := f + og[2 * i + 2];
    while nr between 0 and 7 and nf between 0 and 7 loop
      d := b[nr * 8 + nf + 1];
      if d <> '.' then if d = r_ or d = q_ then return true; end if; exit; end if;
      nr := nr + og[2 * i + 1]; nf := nf + og[2 * i + 2];
    end loop;
  end loop;
  return false;
end $$;

create or replace function public.pt_in_check(b text[], color text) returns boolean language plpgsql immutable as $$
declare ks int := array_position(b, case when color = 'w' then 'K' else 'k' end);
begin
  return ks is not null and pt_attacked(b, ks - 1, case when color = 'w' then 'b' else 'w' end);
end $$;

-- every move the side to move's pieces make, before asking whether it leaves its king in check; only_sq >= 0: that square's
create or replace function public.pt_pseudo(b text[], turn text, cast_ text, ep int, only_sq int)
returns text[] language plpgsql immutable as $$
declare o text[] := '{}'; w boolean := turn = 'w'; lo int := case when only_sq >= 0 then only_sq else 0 end;
        hi int := case when only_sq >= 0 then only_sq else 63 end;
        i int; j int; p text; pl text; r int; f int; nr int; nf int; ni int; t text; fr text; dirs int[]; dir int;
        kn int[] := '{-2,-1,-2,1,-1,-2,-1,2,1,-2,1,2,2,-1,2,1}'; kg int[] := '{-1,-1,-1,0,-1,1,0,-1,0,1,1,-1,1,0,1,1}';
        en text := case when w then 'b' else 'w' end;
begin
  for i in lo..hi loop
    p := b[i + 1];
    if p = '.' or (ascii(p) < 97) <> w then continue; end if;
    pl := lower(p); r := i / 8; f := i % 8; fr := pt_name(i);
    if pl = 'p' then
      dir := case when w then -1 else 1 end; nr := r + dir;
      if nr between 0 and 7 and b[nr * 8 + f + 1] = '.' then
        if nr = (case when w then 0 else 7 end) then
          o := o || array[fr || pt_name(nr * 8 + f) || 'q', fr || pt_name(nr * 8 + f) || 'r', fr || pt_name(nr * 8 + f) || 'b', fr || pt_name(nr * 8 + f) || 'n'];
        else o := o || (fr || pt_name(nr * 8 + f)); end if;
        if r = (case when w then 6 else 1 end) and b[(r + 2 * dir) * 8 + f + 1] = '.' then o := o || (fr || pt_name((r + 2 * dir) * 8 + f)); end if;
      end if;
      for j in -1..1 by 2 loop
        nf := f + j;
        if nr < 0 or nr > 7 or nf < 0 or nf > 7 then continue; end if;
        ni := nr * 8 + nf; t := b[ni + 1];
        if t <> '.' and (ascii(t) < 97) <> w then
          if nr = (case when w then 0 else 7 end) then
            o := o || array[fr || pt_name(ni) || 'q', fr || pt_name(ni) || 'r', fr || pt_name(ni) || 'b', fr || pt_name(ni) || 'n'];
          else o := o || (fr || pt_name(ni)); end if;
        elsif ni = ep then o := o || (fr || pt_name(ni));
        end if;
      end loop;
    elsif pl = 'n' or pl = 'k' then
      dirs := case when pl = 'n' then kn else kg end;
      for j in 0..7 loop
        nr := r + dirs[2 * j + 1]; nf := f + dirs[2 * j + 2];
        if nr < 0 or nr > 7 or nf < 0 or nf > 7 then continue; end if;
        t := b[nr * 8 + nf + 1];
        if t = '.' or (ascii(t) < 97) <> w then o := o || (fr || pt_name(nr * 8 + nf)); end if;
      end loop;
      if pl = 'k' and w and i = 60 then
        if position('K' in cast_) > 0 and b[62] = '.' and b[63] = '.' and not pt_attacked(b, 60, en) and not pt_attacked(b, 61, en)
           and not pt_attacked(b, 62, en) then o := o || 'e1g1'::text; end if;
        if position('Q' in cast_) > 0 and b[60] = '.' and b[59] = '.' and b[58] = '.' and not pt_attacked(b, 60, en)
           and not pt_attacked(b, 59, en) and not pt_attacked(b, 58, en) then o := o || 'e1c1'::text; end if;
      elsif pl = 'k' and not w and i = 4 then
        if position('k' in cast_) > 0 and b[6] = '.' and b[7] = '.' and not pt_attacked(b, 4, en) and not pt_attacked(b, 5, en)
           and not pt_attacked(b, 6, en) then o := o || 'e8g8'::text; end if;
        if position('q' in cast_) > 0 and b[4] = '.' and b[3] = '.' and b[2] = '.' and not pt_attacked(b, 4, en)
           and not pt_attacked(b, 3, en) and not pt_attacked(b, 2, en) then o := o || 'e8c8'::text; end if;
      end if;
    else
      dirs := case pl when 'b' then '{-1,-1,-1,1,1,-1,1,1}'::int[] when 'r' then '{-1,0,1,0,0,-1,0,1}'::int[]
              else '{-1,-1,-1,1,1,-1,1,1,-1,0,1,0,0,-1,0,1}'::int[] end;
      for j in 0..(array_length(dirs, 1) / 2 - 1) loop
        nr := r + dirs[2 * j + 1]; nf := f + dirs[2 * j + 2];
        while nr between 0 and 7 and nf between 0 and 7 loop
          t := b[nr * 8 + nf + 1];
          if t = '.' then o := o || (fr || pt_name(nr * 8 + nf));
          else
            if (ascii(t) < 97) <> w then o := o || (fr || pt_name(nr * 8 + nf)); end if;
            exit;
          end if;
          nr := nr + dirs[2 * j + 1]; nf := nf + dirs[2 * j + 2];
        end loop;
      end loop;
    end if;
  end loop;
  return o;
end $$;

-- the board after a move (no rights, no clocks): what the check test needs
create or replace function public.pt_board_after(b text[], turn text, m text) returns text[] language plpgsql immutable as $$
declare fr int := pt_sq(substr(m, 1, 2)); t int := pt_sq(substr(m, 3, 2)); pr text := substr(m, 5, 1);
        piece text := b[fr + 1]; pl text := lower(piece); dir int := case when turn = 'w' then -1 else 1 end; nb text[] := b;
begin
  nb[fr + 1] := '.';
  if pl = 'p' and fr % 8 <> t % 8 and b[t + 1] = '.' then nb[(t / 8 - dir) * 8 + t % 8 + 1] := '.'; end if;
  nb[t + 1] := case when pr <> '' then (case when turn = 'w' then upper(pr) else pr end) else piece end;
  if pl = 'k' and abs(t % 8 - fr % 8) = 2 then
    if t = 62 then nb[62] := nb[64]; nb[64] := '.';
    elsif t = 58 then nb[60] := nb[57]; nb[57] := '.';
    elsif t = 6 then nb[6] := nb[8]; nb[8] := '.';
    elsif t = 2 then nb[4] := nb[1]; nb[1] := '.';
    end if;
  end if;
  return nb;
end $$;

create or replace function public.pt_make(b text[], turn text, cast_ text, ep int, half int, full_ int, m text,
  out nb text[], out nturn text, out ncast text, out nep int, out nhalf int, out nfull int)
language plpgsql immutable as $$
declare fr int := pt_sq(substr(m, 1, 2)); t int := pt_sq(substr(m, 3, 2)); pl text := lower(b[fr + 1]);
        w boolean := turn = 'w'; dir int := case when w then -1 else 1 end;
        cap boolean := b[t + 1] <> '.' or (pl = 'p' and fr % 8 <> t % 8);
        ck boolean := position('K' in cast_) > 0; cq boolean := position('Q' in cast_) > 0;
        bk boolean := position('k' in cast_) > 0; bq boolean := position('q' in cast_) > 0;
begin
  nb := pt_board_after(b, turn, m);
  if pl = 'k' then if w then ck := false; cq := false; else bk := false; bq := false; end if; end if;
  if fr = 56 or t = 56 then cq := false; end if;
  if fr = 63 or t = 63 then ck := false; end if;
  if fr = 0 or t = 0 then bq := false; end if;
  if fr = 7 or t = 7 then bk := false; end if;
  ncast := case when ck then 'K' else '' end || case when cq then 'Q' else '' end || case when bk then 'k' else '' end || case when bq then 'q' else '' end;
  nep := case when pl = 'p' and abs(t / 8 - fr / 8) = 2 then (fr / 8 + dir) * 8 + fr % 8 else -1 end;
  nhalf := case when pl = 'p' or cap then 0 else half + 1 end;
  nfull := full_ + case when w then 0 else 1 end;
  nturn := case when w then 'b' else 'w' end;
end $$;

create or replace function public.pt_fen(b text[], turn text, cast_ text, ep int, half int, full_ int)
returns text language plpgsql immutable as $$
declare rws text[] := '{}'; rw text; e int; r int; f int; p text;
begin
  for r in 0..7 loop
    rw := ''; e := 0;
    for f in 0..7 loop
      p := b[r * 8 + f + 1];
      if p = '.' then e := e + 1; else if e > 0 then rw := rw || e; e := 0; end if; rw := rw || p; end if;
    end loop;
    if e > 0 then rw := rw || e; end if;
    rws := rws || rw;
  end loop;
  return array_to_string(rws, '/') || ' ' || turn || ' ' || coalesce(nullif(cast_, ''), '-') || ' '
    || case when ep >= 0 then pt_name(ep) else '-' end || ' ' || half || ' ' || full_;
end $$;

create or replace function public.pt_legal(b text[], turn text, cast_ text, ep int) returns text[] language plpgsql immutable as $$
declare o text[] := '{}'; m text;
begin
  foreach m in array pt_pseudo(b, turn, cast_, ep, -1) loop
    if not pt_in_check(pt_board_after(b, turn, m), turn) then o := o || m; end if;
  end loop;
  return o;
end $$;

create or replace function public.pt_has_legal(b text[], turn text, cast_ text, ep int) returns boolean language plpgsql immutable as $$
declare i int; p text; m text;
begin
  for i in 0..63 loop
    p := b[i + 1];
    if p = '.' or (ascii(p) < 97) <> (turn = 'w') then continue; end if;
    foreach m in array pt_pseudo(b, turn, cast_, ep, i) loop
      if not pt_in_check(pt_board_after(b, turn, m), turn) then return true; end if;
    end loop;
  end loop;
  return false;
end $$;

-- the repetition key: board, turn, rights, and the ep square only while a pawn can legally take there
create or replace function public.pt_key(b text[], turn text, cast_ text, ep int) returns text language plpgsql immutable as $$
declare v_ep int := -1; fr_r int; ff int; fs int; df int; m text;
begin
  if ep >= 0 and b[ep + 1] = '.' then
    fr_r := ep / 8 + case when turn = 'w' then 1 else -1 end;
    foreach df in array array[-1, 1] loop
      ff := ep % 8 + df;
      if fr_r between 0 and 7 and ff between 0 and 7 and b[fr_r * 8 + ff + 1] = (case when turn = 'w' then 'P' else 'p' end) then
        fs := fr_r * 8 + ff; m := pt_name(fs) || pt_name(ep);
        if m = any(pt_pseudo(b, turn, cast_, ep, fs)) and not pt_in_check(pt_board_after(b, turn, m), turn) then v_ep := ep; exit; end if;
      end if;
    end loop;
  end if;
  return array_to_string(b, '') || '|' || turn || '|' || cast_ || '|' || v_ep;
end $$;

create or replace function public.pt_insufficient(b text[]) returns boolean language plpgsql immutable as $$
declare i int; p text; n int := 0; p1 text; p2 text; c1 int; c2 int;
begin
  for i in 0..63 loop
    p := lower(b[i + 1]);
    if p in ('p', 'r', 'q') then return false; end if;
    if p in ('b', 'n') then
      n := n + 1;
      if n = 1 then p1 := p; c1 := (i / 8 + i % 8) % 2; elsif n = 2 then p2 := p; c2 := (i / 8 + i % 8) % 2; end if;
    end if;
  end loop;
  return n <= 1 or (n = 2 and p1 = 'b' and p2 = 'b' and c1 = c2);
end $$;

-- one move as the page reads it (PJCCChess.findMove): the legal move it names, a bare promotion as a queen; null if none
create or replace function public.pt_resolve(b text[], turn text, cast_ text, ep int, u text) returns text language plpgsql immutable as $$
declare ps text[] := pt_pseudo(b, turn, cast_, ep, pt_sq(substr(u, 1, 2))); m text;
begin
  if u = any(ps) then m := u; elsif length(u) = 4 and (u || 'q') = any(ps) then m := u || 'q'; else return null; end if;
  if pt_in_check(pt_board_after(b, turn, m), turn) then return null; end if;
  return m;
end $$;

-- a game from the start, as PJCCMatch.replayGame reads it: valid, the FEN, whose turn, and the result if it is over
create or replace function public.pt_replay(p_moves text, out fen text, out turn text, out valid boolean, out result text, out plies int)
language plpgsql immutable as $$
declare b text[] := pt_board('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'); t text := 'w'; c text := 'KQkq'; e int := -1;
        h int := 0; fu int := 1; u text; m text; keys text[]; k text; reps int;
begin
  keys := array[pt_key(b, t, c, e)]; valid := true; plies := 0;
  if btrim(coalesce(p_moves, '')) <> '' then
    foreach u in array regexp_split_to_array(btrim(p_moves), '\s+') loop
      if u !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then valid := false; exit; end if;
      m := pt_resolve(b, t, c, e, u);
      if m is null then valid := false; exit; end if;
      select x.nb, x.nturn, x.ncast, x.nep, x.nhalf, x.nfull into b, t, c, e, h, fu from pt_make(b, t, c, e, h, fu, m) x;
      plies := plies + 1;
      keys := keys || pt_key(b, t, c, e);
    end loop;
  end if;
  fen := pt_fen(b, t, c, e, h, fu); turn := t;
  if not valid then return; end if;
  k := keys[array_length(keys, 1)];
  select count(*) into reps from unnest(keys) x where x = k;
  if not pt_has_legal(b, t, c, e) then result := case when pt_in_check(b, t) then 'checkmate' else 'stalemate' end;
  elsif pt_insufficient(b) then result := 'material';
  elsif h >= 100 then result := 'fifty';
  elsif reps >= 3 then result := 'threefold';
  end if;
end $$;

-- ═══ the moves of the game ══════════════════════════════════════════════════
-- (drop the v1 one-arg version so the new defaulted signature is unambiguous;
--  old cached clients calling with just p_vs_creator still work via defaults)
drop function if exists public.create_match(boolean);
create or replace function public.create_match(p_vs_creator boolean, p_rated boolean default true, p_control_secs integer default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_name text; v_open int; v_id uuid;
begin
  select codename into v_name from profiles where id = auth.uid();
  if v_name is null then raise exception 'claim a codename first'; end if;
  if p_control_secs is not null and p_control_secs not in (3600, 86400, 259200)
    then raise exception 'no such clock'; end if;
  select count(*) into v_open from matches
    where (white = auth.uid() or black = auth.uid()) and status <> 'done';
  if v_open >= 6 then raise exception 'you already have six tables going'; end if;
  insert into matches (white, white_name, vs_creator, rated, control_secs, rating_w)
    values (auth.uid(), v_name, p_vs_creator, coalesce(p_rated, true), p_control_secs,
            (select pjcc_rating from profiles where id = auth.uid()))
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.claim_match(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype; v_name text; v_creator uuid;
begin
  select * into m from matches where id = p_id for update;
  if m.id is null or m.status <> 'open' or m.black is not null then raise exception 'table taken'; end if;
  if m.white = auth.uid() then raise exception 'that is your own table'; end if;
  if m.vs_creator then
    select creator_id into v_creator from match_config limit 1;
    if v_creator is null or auth.uid() <> v_creator then raise exception 'reserved for the Creator'; end if;
  end if;
  select codename into v_name from profiles where id = auth.uid();
  if v_name is null then raise exception 'claim a codename first'; end if;
  -- last_move_at = now(): the clock starts the moment the seat fills (and emotes
  -- bumping updated_at can never reset a clock that hasn't started).
  update matches set black = auth.uid(), black_name = v_name, status = 'active',
    rating_b = (select pjcc_rating from profiles where id = auth.uid()),
    last_move_at = now(), updated_at = now() where id = p_id;
end $$;

create or replace function public.play_move(p_id uuid, p_uci text, p_fen text)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype; g record; nx record;
begin
  select * into m from matches where id = p_id for update;
  if m.id is null or m.status <> 'active' then raise exception 'no live game here'; end if;
  select * into g from pt_replay(m.moves);
  if not g.valid then raise exception 'this game record is damaged'; end if;
  if g.result is not null then raise exception 'this game is over'; end if;
  if not ((g.turn = 'w' and m.white = auth.uid()) or (g.turn = 'b' and m.black = auth.uid())) then raise exception 'not your turn'; end if;
  if p_uci is null or p_uci !~ '^[a-h][1-8][a-h][1-8][qrbn]?$' then raise exception 'bad move'; end if;
  select * into nx from pt_replay(trim(m.moves || ' ' || p_uci));
  if not nx.valid then raise exception 'illegal move'; end if;
  -- ⚠ the FEN is the server's, never p_fen: the page's FEN once decided whose turn it was
  update matches set moves = trim(moves || ' ' || p_uci), fen = nx.fen,
    last_move_at = now(), updated_at = now() where id = p_id;
end $$;

-- ⚠ a result is accepted only as the page makes it: your own resignation, an empty table taken down, a record the
--   referee cannot replay voided, or the position's own result. 'time' is claim_timeout's alone.
create or replace function public.finish_match(p_id uuid, p_result text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype; g record; v_me uuid := auth.uid(); v_ok boolean;
begin
  select * into m from matches where id = p_id for update;
  if m.id is null or m.status = 'done' then raise exception 'already closed'; end if;
  -- NOT `auth.uid() not in (m.white, m.black)`: with an unclaimed seat m.black is NULL,
  -- and `x NOT IN (a, NULL)` evaluates to NULL — the guard would silently pass and any
  -- stranger could close open tables. Spell it out.
  if v_me <> m.white and (m.black is null or v_me <> m.black)
    then raise exception 'not your table'; end if;
  if p_result not in ('1-0','0-1','1/2-1/2') then raise exception 'bad result'; end if;
  if p_reason = 'resignation' then
    v_ok := p_result = case when v_me = m.white then '0-1' else '1-0' end;
  elsif p_reason = 'withdrawn' then
    v_ok := p_result = '1/2-1/2' and (m.black is null or m.black = m.white);
  else
    select * into g from pt_replay(m.moves);
    if p_reason = 'voided' then v_ok := p_result = '1/2-1/2' and not g.valid;
    else v_ok := g.valid and g.result = p_reason and p_result = case when g.result <> 'checkmate' then '1/2-1/2'
                 when g.turn = 'w' then '0-1' else '1-0' end;
    end if;
  end if;
  if not coalesce(v_ok, false) then raise exception 'that is not how this game ended'; end if;
  update matches set status = 'done', result = p_result,
    win_reason = left(coalesce(p_reason,''), 24), updated_at = now() where id = p_id;
  perform settle_park_rating(p_id);
end $$;

-- flag-fall by claim, correspondence style: only the player NOT on move may call
-- it, only on a clocked table, and only after the full per-move allowance passed.
create or replace function public.claim_timeout(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype; g record; v_theirs boolean; v_since timestamptz;
begin
  select * into m from matches where id = p_id for update;
  if m.id is null or m.status <> 'active' then raise exception 'no live game here'; end if;
  if auth.uid() <> m.white and (m.black is null or auth.uid() <> m.black)
    then raise exception 'not your table'; end if;
  if m.control_secs is null then raise exception 'this table has no clock'; end if;
  select * into g from pt_replay(m.moves);
  if not g.valid or g.result is not null then raise exception 'this game is over'; end if;
  v_theirs := (g.turn = 'w' and m.black = auth.uid()) or (g.turn = 'b' and m.white = auth.uid());
  if not v_theirs then raise exception 'it is your move'; end if;
  v_since := coalesce(m.last_move_at, m.updated_at);
  if now() < v_since + make_interval(secs => m.control_secs)
    then raise exception 'their clock has not run out'; end if;
  update matches set status = 'done',
    result = case when m.white = auth.uid() then '1-0' else '0-1' end,
    win_reason = 'time', updated_at = now() where id = p_id;
  perform settle_park_rating(p_id);
end $$;

create or replace function public.send_emote(p_id uuid, p_code smallint)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype;
begin
  if p_code < 0 or p_code > 3 then raise exception 'no such phrase'; end if;
  select * into m from matches where id = p_id for update;
  if m.id is null then raise exception 'no table'; end if;
  if auth.uid() = m.white then
    update matches set emote_w = p_code, emote_w_at = now(), updated_at = now() where id = p_id;
  elsif auth.uid() = m.black then
    update matches set emote_b = p_code, emote_b_at = now(), updated_at = now() where id = p_id;
  else raise exception 'not your table'; end if;
end $$;

revoke all on function public.create_match(boolean, boolean, integer) from public, anon;
revoke all on function public.claim_match(uuid)              from public, anon;
revoke all on function public.play_move(uuid, text, text)    from public, anon;
revoke all on function public.finish_match(uuid, text, text) from public, anon;
revoke all on function public.claim_timeout(uuid)            from public, anon;
revoke all on function public.send_emote(uuid, smallint)     from public, anon;
grant execute on function public.create_match(boolean, boolean, integer) to authenticated;
grant execute on function public.claim_match(uuid)              to authenticated;
grant execute on function public.play_move(uuid, text, text)    to authenticated;
grant execute on function public.finish_match(uuid, text, text) to authenticated;
grant execute on function public.claim_timeout(uuid)            to authenticated;
grant execute on function public.send_emote(uuid, smallint)     to authenticated;
-- the referee answers only the functions above, never a browser: a replay costs the server real work
revoke all on function public.pt_name(int) from public, anon, authenticated;
revoke all on function public.pt_sq(text) from public, anon, authenticated;
revoke all on function public.pt_board(text) from public, anon, authenticated;
revoke all on function public.pt_attacked(text[], int, text) from public, anon, authenticated;
revoke all on function public.pt_in_check(text[], text) from public, anon, authenticated;
revoke all on function public.pt_pseudo(text[], text, text, int, int) from public, anon, authenticated;
revoke all on function public.pt_board_after(text[], text, text) from public, anon, authenticated;
revoke all on function public.pt_make(text[], text, text, int, int, int, text) from public, anon, authenticated;
revoke all on function public.pt_fen(text[], text, text, int, int, int) from public, anon, authenticated;
revoke all on function public.pt_legal(text[], text, text, int) from public, anon, authenticated;
revoke all on function public.pt_has_legal(text[], text, text, int) from public, anon, authenticated;
revoke all on function public.pt_key(text[], text, text, int) from public, anon, authenticated;
revoke all on function public.pt_insufficient(text[]) from public, anon, authenticated;
revoke all on function public.pt_resolve(text[], text, text, int, text) from public, anon, authenticated;
revoke all on function public.pt_replay(text) from public, anon, authenticated;
```

## Step 2 — tell it who you are

Find your user id (SQL Editor):

```sql
select id, email from auth.users order by created_at limit 5;
```

Then (replace with YOUR id — the account whose codename is Mr. McPuppy):

```sql
insert into public.match_config (creator_id) values ('893bf6fe-4fe1-43b1-a272-50717d5a02f0')
  on conflict (creator_id) do nothing;
```

## Step 3 — play a table (your flow)

Sign in on `/games/park-tables/` with your own account. Any visitor who taps **Challenge
McPuppy** creates a table only you can claim; they show under **Waiting for the Creator**
on your screen. Claim one, play a move whenever — it's correspondence, a move a day is
plenty, and that's the charm: *the Creator plays back.*

## v3 (2026-12-10, the booth 2026-12-12) — a challenger says yes to a video, and a player sends one

Run once in the SQL Editor (all of it: it is one step, and every statement is safe to run again). Until it runs the room
offers neither: the video box shows only on a match row that has `recap_ok`, and "Send it to the booth" only once
`BOOTH_ON` in `assets/js/pjcc-match.js` is switched on, after the `booth_games` table answers (before it, every ask for the
table is a 404 in the visitor's console).

- **A challenger says yes (his 12-10, #4).** The challenger ticks **He can make a video of this game** on their game; you
  see "✓ They said yes to a video of this game." on yours. It never touches `updated_at`, so ticking it does not reorder
  anyone's finished games. Once you take it for the booth (`recap_made`) their yes stands: they were told "any time before
  it's made".
- **A player sends one (his 12-12, #8).** After a game against a regular, a signed-in player can send it to the booth. Their
  codename and the game, nothing else: no email, no account id leaves the server. Three a day, ten waiting at most, and the
  same game twice is one game. They can withdraw it until you take it.
- **Your inbox (#3 and #8).** Signed in as the Creator, the lobby lists both under **For the Booth**: **Make a Short**
  takes it (no one can withdraw it after) and saves its PGN; **Pass** sends a sent game back unmade. Then
  `npm run wc -- --booth "<the .pgn>"` files it in `Videos/ChessWild/Booth/<day> W vs B/` for its lines, and
  `npm run wc -- --booth "<that folder>" --video --post <day>` renders the Short.

```sql
-- ═══ #4 · the challenger's yes, and the latch once it is made ═══════════════════
alter table public.matches add column if not exists recap_ok   boolean not null default false;
alter table public.matches add column if not exists recap_made boolean not null default false;

create or replace function public.set_recap_ok(p_id uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
declare m matches%rowtype;
begin
  select * into m from matches where id = p_id for update;
  if m.id is null or not m.vs_creator or m.white is distinct from auth.uid()
     or coalesce(m.win_reason, '') = 'withdrawn' then raise exception 'not your challenge'; end if;
  if m.recap_made then raise exception 'the video is already made'; end if;
  update matches set recap_ok = coalesce(p_ok, false) where id = p_id;
end $$;

-- ═══ #8 · a game a player sends to the booth ═════════════════════════════════════
create table if not exists public.booth_games (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  sender      uuid not null references auth.users(id) on delete cascade,
  sender_name text not null,
  bot         text not null,                                  -- the regular's key: argus, robert …
  pc          text not null check (pc in ('w','b')),          -- the side the sender played
  moves       text not null,                                  -- space-separated UCI, from the start
  result      text not null check (result in ('1-0','0-1','1/2-1/2')),
  reason      text,
  status      text not null default 'sent' check (status in ('sent','withdrawn','made','passed')),
  decided_at  timestamptz
);
create unique index if not exists booth_games_once on public.booth_games (sender, md5(moves));
alter table public.booth_games enable row level security;
-- a signed-out visitor's ask is answered (no rows) rather than refused: the room offers the booth to them too
grant select on public.booth_games to anon, authenticated;
-- the sender sees their own, the Creator sees them all; every write goes through the functions below
drop policy if exists "booth games: the sender and the Creator" on public.booth_games;
create policy "booth games: the sender and the Creator" on public.booth_games for select to authenticated
  using (sender = auth.uid() or auth.uid() = (select creator_id from match_config limit 1));

create or replace function public.send_to_booth(p_bot text, p_pc text, p_moves text, p_result text, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_name text; v_id uuid; v_n int; v_day int; v_wait int;
begin
  select codename into v_name from profiles where id = auth.uid();
  if v_name is null then raise exception 'claim a codename first'; end if;
  if p_bot !~ '^[a-z]{2,16}$' then raise exception 'no such seat'; end if;
  if p_pc not in ('w','b') then raise exception 'bad side'; end if;
  if p_result not in ('1-0','0-1','1/2-1/2') then raise exception 'bad result'; end if;
  -- ⚠ counted, not bounded: a regex bound tops out at 255
  if p_moves !~ '^[a-h][1-8][a-h][1-8][qrbn]?( [a-h][1-8][a-h][1-8][qrbn]?)*$' then raise exception 'bad moves'; end if;
  v_n := array_length(string_to_array(p_moves, ' '), 1);
  if v_n < 10 or v_n > 600 then raise exception 'too short or too long for the booth'; end if;
  -- the same game twice is one game; sent again after a withdraw, it is back
  select id into v_id from booth_games where sender = auth.uid() and md5(moves) = md5(p_moves);
  if v_id is not null then
    update booth_games set status = 'sent', decided_at = null where id = v_id and status = 'withdrawn';
    return v_id;
  end if;
  select count(*) into v_day from booth_games where sender = auth.uid() and created_at > now() - interval '1 day';
  if v_day >= 3 then raise exception 'three a day: send another tomorrow'; end if;
  select count(*) into v_wait from booth_games where sender = auth.uid() and status = 'sent';
  if v_wait >= 10 then raise exception 'ten of yours are waiting already'; end if;
  insert into booth_games (sender, sender_name, bot, pc, moves, result, reason)
    values (auth.uid(), v_name, p_bot, p_pc, p_moves, p_result, left(coalesce(p_reason, ''), 24))
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.withdraw_booth(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update booth_games set status = 'withdrawn', decided_at = now()
    where id = p_id and sender = auth.uid() and status = 'sent';
  if not found then raise exception 'not yours, or he has it already'; end if;
end $$;

-- ═══ #3 + #8 · the Creator takes one for a Short, or passes ═════════════════════
create or replace function public.booth_take(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_creator uuid;
begin
  select creator_id into v_creator from match_config limit 1;
  if v_creator is null or auth.uid() is distinct from v_creator then raise exception 'the Creator''s to take'; end if;
  if p_kind = 'challenge' then
    update matches set recap_made = true where id = p_id and vs_creator and recap_ok and not recap_made
      and status = 'done' and coalesce(win_reason, '') not in ('withdrawn', 'voided');
  elsif p_kind = 'sent' then
    update booth_games set status = 'made', decided_at = now() where id = p_id and status = 'sent';
  else raise exception 'no such kind'; end if;
  if not found then raise exception 'not waiting for the booth'; end if;
end $$;

create or replace function public.booth_pass(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_creator uuid;
begin
  select creator_id into v_creator from match_config limit 1;
  if v_creator is null or auth.uid() is distinct from v_creator then raise exception 'the Creator''s to pass'; end if;
  update booth_games set status = 'passed', decided_at = now() where id = p_id and status = 'sent';
  if not found then raise exception 'not waiting for the booth'; end if;
end $$;

revoke all on function public.set_recap_ok(uuid, boolean) from public, anon;
revoke all on function public.send_to_booth(text, text, text, text, text) from public, anon;
revoke all on function public.withdraw_booth(uuid) from public, anon;
revoke all on function public.booth_take(text, uuid) from public, anon;
revoke all on function public.booth_pass(uuid) from public, anon;
grant execute on function public.set_recap_ok(uuid, boolean) to authenticated;
grant execute on function public.send_to_booth(text, text, text, text, text) to authenticated;
grant execute on function public.withdraw_booth(uuid) to authenticated;
grant execute on function public.booth_take(text, uuid) to authenticated;
grant execute on function public.booth_pass(uuid) to authenticated;
```

## v1 limits, on purpose

Polling (~4s), not websockets — feels live enough, zero new infrastructure. Promotion is
always a queen. No clocks, no draw offers (a stalemate/threefold ends it automatically; the
Resign button covers the rest). No credits for wins — no economy to cheat. All parked in
FUTURE-IDEAS as Park Tables v2.
