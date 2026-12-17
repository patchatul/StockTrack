import type { Category, Holding, Portfolio, Transaction } from '../types'
import { getDailyBars } from './marketSim'
import { PROTOTYPE_POSITIONS } from './universe'

export interface MockDB {
  version: 1
  portfolios: Portfolio[]
  holdings: Holding[]
  transactions: Transaction[]
  categories: Category[]
  watchlist?: { id: string; symbol: string; createdAt: string }[]
}

export function emptyDb(): MockDB {
  return { version: 1, portfolios: [{ id: 'p_default', name: 'My Portfolio', isDefault: true, createdAt: new Date().toISOString() }], holdings: [], transactions: [], categories: [] }
}

/** Builds demo data from the Figma prototype's holdings, with a realistic trade history. */
export function buildSeed(): MockDB {
  const now = new Date().toISOString()
  const portfolios: Portfolio[] = [{ id: 'p_default', name: 'Fidelity Individual', isDefault: true, createdAt: now }]
  const categories: Category[] = [
    { id: 'c_tech', name: 'Tech', color: '#4fc3f7' },
    { id: 'c_index', name: 'Index Funds', color: '#69f0ae' },
    { id: 'c_spec', name: 'Speculative', color: '#ffb74d' },
  ]
  const catFor: Record<string, string[]> = {
    AAPL: ['c_tech'], MSFT: ['c_tech'], NVDA: ['c_tech'], AMZN: ['c_tech'],
    VOO: ['c_index'], SPY: ['c_index'], QQQ: ['c_index', 'c_tech'], FXAIX: ['c_index'],
    TSLA: ['c_spec'], OPEN: ['c_spec'],
  }
  const holdings: Holding[] = []
  const transactions: Transaction[] = []
  let n = 0
  const tx = (holdingId: string, side: 'buy' | 'sell', tradeDate: string, shares: number, price: number): Transaction => ({
    id: `t_seed_${++n}`, holdingId, side, tradeDate, shares, price, fees: 0, note: '', isOpeningBalance: false, createdAt: now,
  })

  for (const p of PROTOTYPE_POSITIONS) {
    const id = `h_${p.symbol.toLowerCase()}`
    holdings.push({ id, portfolioId: 'p_default', symbol: p.symbol, tag: p.tag, categoryIds: catFor[p.symbol] ?? [], notes: '', targetPrice: null, createdAt: p.addedAt })
    const bars = getDailyBars(p.symbol)
    const i0 = Math.max(0, bars.findIndex((b) => b.date >= p.addedAt))
    const at = (offset: number) => bars[Math.min(bars.length - 2, i0 + offset)]
    const first = Math.ceil(p.shares * 0.6)
    transactions.push(tx(id, 'buy', at(0).date, first, at(0).close))
    if (p.shares - first > 0) transactions.push(tx(id, 'buy', at(90).date, p.shares - first, at(90).close))
    if (['MSFT', 'NVDA', 'TSLA', 'AMZN'].includes(p.symbol)) {
      const k = Math.max(1, Math.round(p.shares * 0.2))
      transactions.push(tx(id, 'buy', at(170).date, k, at(170).close))
      transactions.push(tx(id, 'sell', at(260).date, k, at(260).close))
    }
  }
  return { version: 1, portfolios, holdings, transactions, categories }
}
