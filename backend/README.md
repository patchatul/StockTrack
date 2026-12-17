# StockTrack API (FastAPI)

Stores portfolios, holdings, trades and categories in Supabase Postgres.
Every request is checked against the user's Supabase sign-in token and runs
as that user, so Row Level Security limits it to their own rows.

## Setup (once)
```bash
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt     # Windows
cp .env.example .env    # then fill in DATABASE_URL (and SUPABASE_SECRET_KEY for account deletion)
```

## Run
```bash
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```
- Health check: http://localhost:8000/health
- API docs: http://localhost:8000/docs

## Test
```bash
.venv\Scripts\python -m pytest -q
```

## Endpoints (`/api/v1`)
| | |
|---|---|
| `GET/POST /portfolios`, `PATCH/DELETE /portfolios/{id}` | Portfolios |
| `GET/POST /portfolios/{id}/holdings`, `PATCH/DELETE /holdings/{id}` | Holdings (quick add = opening-balance trade) |
| `POST /holdings/{id}/transactions`, `PATCH/DELETE /transactions/{id}` | Bought/Sold trades (oversell is rejected) |
| `GET/POST /categories`, `PATCH/DELETE /categories/{id}` | Categories |
| `GET /market/search?q=`, `GET /market/securities/{symbol}` | Ticker lookup |
| `GET /me`, `DELETE /me` | Account (delete needs `SUPABASE_SECRET_KEY`) |
