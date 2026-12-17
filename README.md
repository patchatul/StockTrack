# StockTrack

A personal stock-portfolio tracker for web and mobile. Track US stocks, ETFs and mutual funds with real market prices, buy/sell history, and charts that compare personal returns with the market.

<img src="doc/newLogInPage.png" alt="StockTrack dashboard" width="800">

Design prototype (mock data): [Figma](https://deep-dress-20663150.figma.site/)

## Features

- **Portfolios:** add, edit and delete holdings, use several portfolios, and record every buy and sell.
- **Organize:** tag each holding Buy / Hold / Sell, add your own color-coded categories, and sort or filter the list.
- **Real prices:** live quotes for stocks and ETFs, daily NAV for mutual funds, and money-market funds as cash.
- **Charts:**
  - Portfolio P&L over time.
  - A per-ticker **My Performance vs Market** chart with buy/sell markers.
  - A 1-day intraday chart.
- **Position summary:** shares, average cost, cost basis, unrealized and realized P&L, and day change.
- **Benchmark comparison:** see what the same money would have earned in the S&P 500 (SPY), Nasdaq-100 (QQQ) or the total US market (VTI).
- **Watchlist:** follow tickers you don't own, with live prices and price charts.
- **Fidelity PDF import:** the statement is read in your browser and nothing is saved until you approve the review screen. You can undo an import.
- **Secure accounts:** email and password sign-in with verification, password reset and account deletion.
- **Mobile:** responsive layout, installable as an app on your phone (PWA).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand, Recharts |
| Backend | Python 3.12, FastAPI, asyncpg |
| Database & auth | Supabase (PostgreSQL with Row Level Security, Supabase Auth) |
| Market data | Finnhub (quotes, search), Tiingo (daily history), Yahoo Finance (fallback) |

## Architecture

```
 Web app / PWA (React)
      │  HTTPS + Supabase access token
      ▼
 FastAPI backend ──────────► Finnhub · Tiingo · Yahoo
      │  SQL as the signed-in user (RLS enforced)
      ▼
 Supabase: Postgres + Auth
```

Every API request is checked against the user's Supabase access token, and every query runs as that user. Row Level Security therefore limits each account to its own data, even inside the backend.

<details>
<summary><b>Target architecture</b> (live streaming, scheduler)</summary>

```
 ┌─────────────── Clients ───────────────┐
 │  Web (React+TS+Tailwind, Vite)         │
 │  iPhone / Android: installable PWA     │
 └───────┬───────────────────┬───────────┘
         │ HTTPS (REST, JWT) │ WSS (live quotes)
         ▼                   ▼
 ┌──────────────────────────────────────────┐        ┌──────────────────────┐
 │  FastAPI (Python 3.12)                   │◄──────►│ Free market data     │
 │  • REST API (portfolios, txns, metrics)  │  REST  │ (Finnhub / yfinance /│
 │  • /ws quote gateway (fan-out)           │  + WS  │  Tiingo / Alpaca)    │
 │  • Quote ingester worker (1 upstream WS) │        └──────────────────────┘
 │  • Scheduler: EOD bars, snapshots        │
 │  • PDF statement parser (pdfplumber)     │
 └──────┬──────────────────┬────────────────┘
        │ SQL (asyncpg)    │ pub/sub + cache
        ▼                  ▼
 ┌──────────────────┐  ┌───────────┐
 │ Supabase         │  │ Redis     │
 │ • Postgres + RLS │  │ (Upstash) │
 │ • Auth (email/pw)│  └───────────┘
 │ • Storage (PDFs) │   Redis is optional: one process keeps quotes in memory
 └──────────────────┘
```
</details>

## Project structure

```
apps/
├── web/                 React frontend
├── backend/             FastAPI service (see backend/README.md)
├── supabase/migrations/ Database schema, RLS policies, triggers
└── doc/                 App Screenshots
```

## Getting started

**Prerequisites:** Node.js 20+, Python 3.12+, a free [Supabase](https://supabase.com) project, and free API keys from [Finnhub](https://finnhub.io) and [Tiingo](https://www.tiingo.com). The keys are optional: Yahoo Finance is used without them.

1. **Database:** run the files in `supabase/migrations/` in order (`0001_init.sql`, `0002_watchlist.sql`) in the Supabase SQL Editor.
2. **Backend:**
   ```bash
   cd backend
   python -m venv .venv
   .venv\Scripts\pip install -r requirements-dev.txt   # Windows (macOS/Linux: .venv/bin/pip)
   cp .env.example .env                                # fill in the values
   .venv\Scripts\uvicorn app.main:app --reload --port 8000
   ```
3. **Frontend:**
   ```bash
   cd web
   npm install
   cp .env.example .env.local                          # fill in the values
   npm run dev                                         # http://localhost:5173
   ```

### Environment variables

| File | Variable | Notes |
|---|---|---|
| `web/.env.local` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Public values, safe in the browser |
| | `VITE_API_URL` | Backend URL; leave empty for in-browser demo mode |
| `backend/.env` | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL` | `DATABASE_URL` is the Supabase session pooler URI |
| | `SUPABASE_SECRET_KEY` | Optional; enables account deletion. **Keep private.** |
| | `FINNHUB_API_KEY`, `TIINGO_API_KEY` | Optional market-data keys |

`.env` files are git-ignored. Never commit secret keys or the database password.

## Testing

```bash
cd web && npm test                           # P&L math, sorting, statement parser
cd backend && .venv\Scripts\python -m pytest # positions, auth, API, market helpers
```

## Security

- Supabase Auth handles passwords and email verification; the app never stores passwords.
- Row Level Security is on for every table, and access tokens are verified against Supabase's public keys.
- The backend restricts which origins may call it, rate-limits requests, and never returns database error details.
- The production build sets a strict Content Security Policy.
- Statement PDFs are read in the browser and never uploaded. Only the last 4 digits of the account number are shown.


## Disclaimer

For personal use. Market data comes from free tiers of third-party providers and may be delayed or inaccurate. Nothing here is investment advice.
