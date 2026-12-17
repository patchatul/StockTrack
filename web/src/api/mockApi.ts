import type { HoldingDetail, Security, Transaction } from '../types'
import { findOversell } from '../lib/positions'
import { fmtDate } from '../lib/dates'
import { randomId } from '../lib/random'
import { getDailyBars, initialQuote, intradaySeries } from '../mock/marketSim'
import { buildSeed, emptyDb, type MockDB } from '../mock/seed'
import { UNIVERSE, UNIVERSE_MAP } from '../mock/universe'
import { ApiError, type Api, type TransactionInput } from './types'

/** Each local account has its own data under its own key. */
const keyFor = (userId: string) => `stocktrack:db:v1:${userId}`
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms))
const uid = (p: string) => `${p}_${randomId(5)}`

let userId: string | null = null
let db: MockDB | null = null

// Remove storage left by the earlier demo build (shared data, unverified login).
localStorage.removeItem('stocktrack:db:v1')
localStorage.removeItem('stocktrack:auth')

/** Called whenever the signed-in account changes. */
export function setMockUser(id: string | null) {
  if (id === userId) return
  userId = id
  db = id ? load(id) : null
}

function load(id: string): MockDB {
  try {
    const raw = localStorage.getItem(keyFor(id))
    if (raw) {
      const parsed = JSON.parse(raw) as MockDB
      if (parsed.version === 1) return parsed
    }
  } catch {
    /* fall through to seed */
  }
  const seed = buildSeed()
  localStorage.setItem(keyFor(id), JSON.stringify(seed))
  return seed
}

function D(): MockDB {
  if (!db) throw new ApiError('Not signed in')
  return db
}

function save() {
  if (userId && db) localStorage.setItem(keyFor(userId), JSON.stringify(db))
}

/** Replace this account's data with the sample portfolio, or with nothing. */
export function resetMockData(mode: 'sample' | 'empty') {
  if (!userId) return
  db = mode === 'sample' ? buildSeed() : emptyDb()
  save()
}

const toSecurity = (symbol: string): Security => {
  const s = UNIVERSE_MAP.get(symbol)
  return s
    ? { symbol: s.symbol, name: s.name, assetType: s.assetType, exchange: s.exchange }
    : { symbol, name: symbol, assetType: 'other', exchange: '' }
}

function detail(id: string): HoldingDetail {
  const h = D().holdings.find((x) => x.id === id)
  if (!h) throw new ApiError('Holding not found')
  return { ...h, security: toSecurity(h.symbol), transactions: D().transactions.filter((t) => t.holdingId === id) }
}

function validateTxn(input: TransactionInput) {
  if (!(input.shares > 0)) throw new ApiError('Shares must be more than 0', 'shares')
  if (!(input.price >= 0)) throw new ApiError('Price cannot be negative', 'price')
  if (!(input.fees >= 0)) throw new ApiError('Fees cannot be negative', 'fees')
  if (input.tradeDate > new Date().toISOString().slice(0, 10)) throw new ApiError('Date cannot be in the future', 'tradeDate')
}

function checkHistory(txns: Transaction[]) {
  const bad = findOversell(txns)
  if (bad) throw new ApiError(`This would sell more shares than you own on ${fmtDate(bad)}.`, 'shares')
}

export const mockApi: Api = {
  async listPortfolios() {
    await wait()
    return [...D().portfolios]
  },
  async createPortfolio(name) {
    await wait()
    const p = { id: uid('p'), name: name.trim(), isDefault: false, createdAt: new Date().toISOString() }
    D().portfolios.push(p)
    save()
    return p
  },
  async renamePortfolio(id, name) {
    await wait()
    const p = D().portfolios.find((x) => x.id === id)
    if (p) p.name = name.trim()
    save()
  },
  async deletePortfolio(id) {
    await wait()
    const p = D().portfolios.find((x) => x.id === id)
    if (!p) return
    if (p.isDefault) throw new ApiError('The default portfolio cannot be deleted')
    const hIds = new Set(D().holdings.filter((h) => h.portfolioId === id).map((h) => h.id))
    D().transactions = D().transactions.filter((t) => !hIds.has(t.holdingId))
    D().holdings = D().holdings.filter((h) => h.portfolioId !== id)
    D().portfolios = D().portfolios.filter((x) => x.id !== id)
    save()
  },

  async listHoldings(portfolioId) {
    await wait()
    return D().holdings.filter((h) => h.portfolioId === portfolioId).map((h) => detail(h.id))
  },
  async addHolding(input) {
    await wait()
    const symbol = input.symbol.trim().toUpperCase()
    if (!UNIVERSE_MAP.has(symbol)) throw new ApiError('Unknown US ticker', 'symbol')
    if (D().holdings.some((h) => h.portfolioId === input.portfolioId && h.symbol === symbol))
      throw new ApiError(`${symbol} is already in this portfolio. Add a trade to it instead.`, 'symbol')
    const now = new Date().toISOString()
    const h = { id: uid('h'), portfolioId: input.portfolioId, symbol, tag: input.tag, categoryIds: input.categoryIds, notes: '', targetPrice: null, createdAt: now }
    if (input.shares > 0) {
      const t = { side: 'buy' as const, tradeDate: input.date, shares: input.shares, price: input.avgPrice, fees: 0, note: 'Quick add' }
      validateTxn(t)
      D().transactions.push({ ...t, id: uid('t'), holdingId: h.id, isOpeningBalance: true, createdAt: now })
    }
    D().holdings.push(h)
    save()
    return detail(h.id)
  },
  async updateHolding(id, patch) {
    await wait()
    const h = D().holdings.find((x) => x.id === id)
    if (!h) throw new ApiError('Holding not found')
    Object.assign(h, patch)
    save()
  },
  async deleteHolding(id) {
    await wait()
    D().holdings = D().holdings.filter((h) => h.id !== id)
    D().transactions = D().transactions.filter((t) => t.holdingId !== id)
    save()
  },

  async addTransaction(holdingId, input) {
    await wait()
    validateTxn(input)
    const t: Transaction = { ...input, id: uid('t'), holdingId, isOpeningBalance: false, createdAt: new Date().toISOString() }
    checkHistory([...D().transactions.filter((x) => x.holdingId === holdingId), t])
    D().transactions.push(t)
    save()
    return t
  },
  async updateTransaction(id, input) {
    await wait()
    validateTxn(input)
    const t = D().transactions.find((x) => x.id === id)
    if (!t) throw new ApiError('Trade not found')
    const next = { ...t, ...input }
    checkHistory(D().transactions.filter((x) => x.holdingId === t.holdingId).map((x) => (x.id === id ? next : x)))
    Object.assign(t, input)
    save()
  },
  async deleteTransaction(id) {
    await wait()
    const t = D().transactions.find((x) => x.id === id)
    if (!t) return
    checkHistory(D().transactions.filter((x) => x.holdingId === t.holdingId && x.id !== id))
    D().transactions = D().transactions.filter((x) => x.id !== id)
    save()
  },

  async listCategories() {
    await wait()
    return [...D().categories]
  },
  async createCategory(name, color) {
    await wait()
    if (D().categories.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) throw new ApiError('A category with that name exists', 'name')
    const c = { id: uid('c'), name: name.trim(), color }
    D().categories.push(c)
    save()
    return c
  },
  async updateCategory(id, patch) {
    await wait()
    const c = D().categories.find((x) => x.id === id)
    if (c) Object.assign(c, patch)
    save()
  },
  async deleteCategory(id) {
    await wait()
    D().categories = D().categories.filter((c) => c.id !== id)
    for (const h of D().holdings) h.categoryIds = h.categoryIds.filter((c) => c !== id)
    save()
  },

  async listWatchlist() {
    await wait()
    return (D().watchlist ?? []).map((w) => ({ ...w, security: toSecurity(w.symbol) }))
  },
  async addToWatchlist(symbol) {
    await wait()
    const s = symbol.trim().toUpperCase()
    if (!UNIVERSE_MAP.has(s)) throw new ApiError('Unknown US ticker', 'symbol')
    const list = (D().watchlist ??= [])
    if (list.some((w) => w.symbol === s)) throw new ApiError(`${s} is already on your watchlist.`, 'symbol')
    const w = { id: uid('w'), symbol: s, createdAt: new Date().toISOString() }
    list.push(w)
    save()
    return { ...w, security: toSecurity(s) }
  },
  async removeFromWatchlist(symbol) {
    await wait()
    D().watchlist = (D().watchlist ?? []).filter((w) => w.symbol !== symbol)
    save()
  },

  async searchSecurities(query) {
    await wait(60)
    const q = query.trim().toUpperCase()
    if (!q) return []
    const starts = UNIVERSE.filter((s) => s.symbol.startsWith(q))
    const contains = UNIVERSE.filter((s) => !s.symbol.startsWith(q) && s.name.toUpperCase().includes(q))
    return [...starts, ...contains].slice(0, 8).map((s) => toSecurity(s.symbol))
  },
  async getSecurity(symbol) {
    await wait(40)
    return UNIVERSE_MAP.has(symbol) ? toSecurity(symbol) : null
  },
  async getDailyBars(symbol) {
    await wait(80)
    return getDailyBars(symbol)
  },
  async getQuotes(symbols) {
    await wait(40)
    return symbols.filter((s) => UNIVERSE_MAP.has(s)).map(initialQuote)
  },
  async getIntraday(symbol) {
    await wait(40)
    const q = initialQuote(symbol)
    return { prevClose: q.prevClose, points: intradaySeries(symbol, q.prevClose, q.price) }
  },
}
