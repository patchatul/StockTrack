-- =====================================================================
-- StockTrack: initial schema (SPEC.md §7 Database, §9 Security)
-- Run once in Supabase → SQL Editor → New query → paste → Run.
--
-- Security model:
--   * Every user-owned table has Row Level Security (RLS): a signed-in user
--     can only read/write rows whose user_id is their own id.
--   * Child rows are tied to parents with (id, user_id) foreign keys, so a
--     user can't attach their rows to someone else's portfolio or holding.
--   * securities / price_bars are shared reference data: read-only for
--     signed-in users; only the backend (secret key) can write them.
--   * The anon (signed-out) role gets no access to user data at all.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text check (char_length(display_name) <= 80),
  cost_method   text not null default 'average' check (cost_method in ('average', 'fifo')),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Portfolios (e.g. "Fidelity Individual", "Roth IRA")
-- ---------------------------------------------------------------------
create table public.portfolios (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (id, user_id)
);
create index portfolios_user_id_idx on public.portfolios (user_id);
-- At most one default portfolio per user
create unique index portfolios_one_default_idx on public.portfolios (user_id) where is_default;

-- ---------------------------------------------------------------------
-- Securities (shared US ticker reference data, written by the backend)
-- ---------------------------------------------------------------------
create table public.securities (
  symbol      text primary key check (symbol ~ '^[A-Z0-9.\-]{1,10}$'),
  name        text not null,
  asset_type  text not null check (asset_type in ('stock', 'etf', 'mutual_fund', 'money_market', 'other')),
  exchange    text,
  currency    char(3) not null default 'USD',
  sector      text,
  logo_url    text,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Holdings (a ticker inside a portfolio)
-- ---------------------------------------------------------------------
create table public.holdings (
  id            uuid primary key default gen_random_uuid(),
  portfolio_id  uuid not null,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  symbol        text not null references public.securities (symbol),
  tag           text not null default 'hold' check (tag in ('buy', 'hold', 'sell')),  -- "Tag" = your plan
  notes         text not null default '' check (char_length(notes) <= 2000),
  target_price  numeric(18, 6) check (target_price > 0),
  sort_order    int,
  created_at    timestamptz not null default now(),
  unique (portfolio_id, symbol),
  unique (id, user_id),
  foreign key (portfolio_id, user_id) references public.portfolios (id, user_id) on delete cascade
);
create index holdings_user_id_idx on public.holdings (user_id);

-- ---------------------------------------------------------------------
-- Transactions: Bought/Sold trades, the source of truth for positions
-- ---------------------------------------------------------------------
create table public.transactions (
  id                  uuid primary key default gen_random_uuid(),
  holding_id          uuid not null,
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  side                text not null check (side in ('buy', 'sell')),
  trade_date          date not null,
  shares              numeric(20, 8) not null check (shares > 0),
  price               numeric(18, 6) not null check (price >= 0),
  fees                numeric(18, 6) not null default 0 check (fees >= 0),
  note                text not null default '' check (char_length(note) <= 500),
  is_opening_balance  boolean not null default false,
  import_id           uuid,  -- statement import batch (table added with M7)
  created_at          timestamptz not null default now(),
  foreign key (holding_id, user_id) references public.holdings (id, user_id) on delete cascade
);
create index transactions_holding_date_idx on public.transactions (holding_id, trade_date);
create index transactions_user_id_idx on public.transactions (user_id);

-- ---------------------------------------------------------------------
-- Categories (user-defined, e.g. "Tech", "Dividend")
-- ---------------------------------------------------------------------
create table public.categories (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name     text not null check (char_length(btrim(name)) between 1 and 30),
  color    text not null default '#4fc3f7' check (color ~ '^#[0-9a-fA-F]{6}$'),
  unique (user_id, name),
  unique (id, user_id)
);

create table public.holding_categories (
  holding_id   uuid not null,
  category_id  uuid not null,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (holding_id, category_id),
  foreign key (holding_id, user_id) references public.holdings (id, user_id) on delete cascade,
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade
);
create index holding_categories_category_idx on public.holding_categories (category_id);
create index holding_categories_user_idx on public.holding_categories (user_id);

-- ---------------------------------------------------------------------
-- Cached daily prices (shared, written by the backend's nightly job)
-- ---------------------------------------------------------------------
create table public.price_bars (
  symbol  text not null references public.securities (symbol) on delete cascade,
  day     date not null,
  open    numeric(18, 6),
  high    numeric(18, 6),
  low     numeric(18, 6),
  close   numeric(18, 6) not null,
  volume  bigint,
  primary key (symbol, day)
);

-- ---------------------------------------------------------------------
-- Nightly portfolio value history (for the Portfolio P&L chart)
-- ---------------------------------------------------------------------
create table public.portfolio_snapshots (
  portfolio_id  uuid not null,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day           date not null,
  market_value  numeric(20, 6) not null,
  cost_basis    numeric(20, 6) not null,
  realized_pnl  numeric(20, 6) not null default 0,
  primary key (portfolio_id, day),
  foreign key (portfolio_id, user_id) references public.portfolios (id, user_id) on delete cascade
);
create index portfolio_snapshots_user_idx on public.portfolio_snapshots (user_id);

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.profiles            enable row level security;
alter table public.portfolios          enable row level security;
alter table public.securities          enable row level security;
alter table public.holdings            enable row level security;
alter table public.transactions        enable row level security;
alter table public.categories          enable row level security;
alter table public.holding_categories  enable row level security;
alter table public.price_bars          enable row level security;
alter table public.portfolio_snapshots enable row level security;

-- Signed-out visitors get nothing from user tables (defense in depth on top of RLS)
revoke all on public.profiles, public.portfolios, public.holdings, public.transactions,
  public.categories, public.holding_categories, public.portfolio_snapshots from anon;

-- Profiles: read and update your own; created by the trigger below, deleted with the user
create policy "Own profile: read" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Own profile: update" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Owned tables: full access to your own rows only
create policy "Own rows" on public.portfolios
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.holdings
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.transactions
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.categories
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.holding_categories
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.portfolio_snapshots
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Shared market data: read-only for signed-in users. No write policies, so only
-- the backend's secret key (which bypasses RLS) can insert or update.
create policy "Signed-in users can read" on public.securities
  for select to authenticated using (true);
create policy "Signed-in users can read" on public.price_bars
  for select to authenticated using (true);

-- =====================================================================
-- New user → profile + default portfolio
-- =====================================================================
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.portfolios (user_id, name, is_default) values (new.id, 'My Portfolio', true);
  return new;
end;
$$;

-- Only the trigger should run this function
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================================
-- Starter US securities (the backend adds the rest from Finnhub in M4)
-- =====================================================================
insert into public.securities (symbol, name, asset_type, exchange) values
  ('VOO', 'Vanguard S&P 500 ETF', 'etf', 'NYSE Arca'),
  ('SPY', 'SPDR S&P 500 ETF', 'etf', 'NYSE Arca'),
  ('QQQ', 'Invesco QQQ Trust', 'etf', 'NASDAQ'),
  ('VTI', 'Vanguard Total Stock Market ETF', 'etf', 'NYSE Arca'),
  ('SCHD', 'Schwab U.S. Dividend Equity ETF', 'etf', 'NYSE Arca'),
  ('VXUS', 'Vanguard Total International Stock ETF', 'etf', 'NASDAQ'),
  ('BND', 'Vanguard Total Bond Market ETF', 'etf', 'NASDAQ'),
  ('IWM', 'iShares Russell 2000 ETF', 'etf', 'NYSE Arca'),
  ('AAPL', 'Apple Inc.', 'stock', 'NASDAQ'),
  ('MSFT', 'Microsoft Corp.', 'stock', 'NASDAQ'),
  ('NVDA', 'NVIDIA Corp.', 'stock', 'NASDAQ'),
  ('AMZN', 'Amazon.com Inc.', 'stock', 'NASDAQ'),
  ('GOOGL', 'Alphabet Inc. Class A', 'stock', 'NASDAQ'),
  ('META', 'Meta Platforms Inc.', 'stock', 'NASDAQ'),
  ('TSLA', 'Tesla Inc.', 'stock', 'NASDAQ'),
  ('OPEN', 'Opendoor Technologies', 'stock', 'NASDAQ'),
  ('BRK.B', 'Berkshire Hathaway Inc. Class B', 'stock', 'NYSE'),
  ('JPM', 'JPMorgan Chase & Co.', 'stock', 'NYSE'),
  ('V', 'Visa Inc.', 'stock', 'NYSE'),
  ('KO', 'Coca-Cola Co.', 'stock', 'NYSE'),
  ('COST', 'Costco Wholesale Corp.', 'stock', 'NASDAQ'),
  ('FXAIX', 'Fidelity 500 Index Fund', 'mutual_fund', 'Mutual Fund'),
  ('FSKAX', 'Fidelity Total Market Index Fund', 'mutual_fund', 'Mutual Fund'),
  ('FTIHX', 'Fidelity Total International Index Fund', 'mutual_fund', 'Mutual Fund'),
  ('FXNAX', 'Fidelity U.S. Bond Index Fund', 'mutual_fund', 'Mutual Fund'),
  ('SPAXX', 'Fidelity Government Money Market Fund', 'money_market', 'Money Market'),
  ('FDRXX', 'Fidelity Government Cash Reserves', 'money_market', 'Money Market')
on conflict (symbol) do nothing;
