/**
 * Talks to the FastAPI backend (SPEC §8). Every request carries the user's Supabase
 * access token; the server checks it and Row Level Security limits it to their data.
 */
import type { Bar, Category, HoldingDetail, Portfolio, Quote, Security, Transaction } from '../types'
import { supabase } from '../lib/supabase'
import { ApiError, type Api, type Intraday } from './types'
import { trackSlow } from '../store/server'

const BASE = `${String(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api/v1`

async function req<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError('Your session has expired. Please sign in again.')
  // Free hosting sleeps when idle: retry safe requests while the server wakes up (~30-60 s).
  const retryable = method === 'GET' || method === 'DELETE'
  const attempt = () =>
    fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  const res = await trackSlow(
    (async (): Promise<Response | null> => {
      let last: Response | null = null
      for (let i = 0; i < (retryable ? 5 : 1); i++) {
        try {
          last = await attempt()
          if (!retryable || ![502, 503, 504].includes(last.status)) return last
        } catch {
          last = null
        }
        if (i < (retryable ? 4 : 0)) await new Promise((r) => setTimeout(r, 4000))
      }
      return last
    })(),
  )
  if (!res) throw new ApiError("Can't reach the StockTrack server. It may be starting up, so please try again in a moment.")
  if (res.status === 204) return undefined as T
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    const e = json?.error as { message?: string; field?: string } | undefined
    if (res.status === 401) await supabase.auth.refreshSession().catch(() => {})
    throw new ApiError(e?.message ?? `Request failed (${res.status})`, e?.field)
  }
  return json as T
}

const enc = encodeURIComponent

export const httpApi: Api = {
  listPortfolios: () => req<Portfolio[]>('GET', '/portfolios'),
  createPortfolio: (name) => req<Portfolio>('POST', '/portfolios', { name }),
  renamePortfolio: (id, name) => req<void>('PATCH', `/portfolios/${enc(id)}`, { name }),
  deletePortfolio: (id) => req<void>('DELETE', `/portfolios/${enc(id)}`),

  listHoldings: (portfolioId) => req<HoldingDetail[]>('GET', `/portfolios/${enc(portfolioId)}/holdings`),
  addHolding: ({ portfolioId, ...body }) => req<HoldingDetail>('POST', `/portfolios/${enc(portfolioId)}/holdings`, body),
  updateHolding: (id, patch) => req<void>('PATCH', `/holdings/${enc(id)}`, patch),
  deleteHolding: (id) => req<void>('DELETE', `/holdings/${enc(id)}`),

  addTransaction: (holdingId, input) => req<Transaction>('POST', `/holdings/${enc(holdingId)}/transactions`, input),
  updateTransaction: (id, input) => req<void>('PATCH', `/transactions/${enc(id)}`, input),
  deleteTransaction: (id) => req<void>('DELETE', `/transactions/${enc(id)}`),

  listCategories: () => req<Category[]>('GET', '/categories'),
  createCategory: (name, color) => req<Category>('POST', '/categories', { name, color }),
  updateCategory: (id, patch) => req<void>('PATCH', `/categories/${enc(id)}`, patch),
  deleteCategory: (id) => req<void>('DELETE', `/categories/${enc(id)}`),

  searchSecurities: (q) => req<Security[]>('GET', `/market/search?q=${enc(q)}`),
  async getSecurity(symbol) {
    try {
      return await req<Security>('GET', `/market/securities/${enc(symbol)}`)
    } catch (e) {
      if (e instanceof ApiError && /unknown ticker|not found/i.test(e.message)) return null
      throw e
    }
  },
  // Real market data (M4): Finnhub / Tiingo / Yahoo via the backend.
  getDailyBars: (symbol) => req<Bar[]>('GET', `/market/bars/${enc(symbol)}`),
  getQuotes: (symbols) => (symbols.length ? req<Quote[]>('GET', `/market/quotes?symbols=${enc(symbols.join(','))}`) : Promise.resolve([])),
  getIntraday: (symbol) => req<Intraday>('GET', `/market/intraday/${enc(symbol)}`),
}

/** Permanently deletes the signed-in account and all its data. */
export const deleteMyAccount = () => req<void>('DELETE', '/me')
