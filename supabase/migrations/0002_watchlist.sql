-- =====================================================================
-- StockTrack: watchlist (tickers you follow but don't own)
-- Run once in Supabase → SQL Editor, after 0001_init.sql.
-- =====================================================================
create table public.watchlist (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol      text not null references public.securities (symbol),
  created_at  timestamptz not null default now(),
  unique (user_id, symbol)
);

alter table public.watchlist enable row level security;
revoke all on public.watchlist from anon;

create policy "Own rows" on public.watchlist
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
