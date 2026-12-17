import type { Bar, Category, HoldingDetail, Portfolio, Quote, Security, Side, Tag, Transaction, WatchItem } from '../types'

export class ApiError extends Error {
  constructor(message: string, public field?: string) {
    super(message)
  }
}

export interface AddHoldingInput {
  portfolioId: string
  symbol: string
  tag: Tag
  categoryIds: string[]
  /** Quick add (SPEC D6): saved as one opening-balance trade */
  avgPrice: number
  shares: number
  date: string
}

export interface HoldingPatch {
  tag?: Tag
  categoryIds?: string[]
  notes?: string
  targetPrice?: number | null
}

export interface TransactionInput {
  side: Side
  tradeDate: string
  shares: number
  price: number
  fees: number
  note: string
}

/**
 * Everything the UI needs from the backend. The mock implementation runs in the
 * browser; M3 swaps in a FastAPI client with the same shape (SPEC §8).
 */
export interface Api {
  listPortfolios(): Promise<Portfolio[]>
  createPortfolio(name: string): Promise<Portfolio>
  renamePortfolio(id: string, name: string): Promise<void>
  deletePortfolio(id: string): Promise<void>

  listHoldings(portfolioId: string): Promise<HoldingDetail[]>
  addHolding(input: AddHoldingInput): Promise<HoldingDetail>
  updateHolding(id: string, patch: HoldingPatch): Promise<void>
  deleteHolding(id: string): Promise<void>

  addTransaction(holdingId: string, input: TransactionInput): Promise<Transaction>
  updateTransaction(id: string, input: TransactionInput): Promise<void>
  deleteTransaction(id: string): Promise<void>

  listCategories(): Promise<Category[]>
  createCategory(name: string, color: string): Promise<Category>
  updateCategory(id: string, patch: { name?: string; color?: string }): Promise<void>
  deleteCategory(id: string): Promise<void>

  listWatchlist(): Promise<WatchItem[]>
  addToWatchlist(symbol: string): Promise<WatchItem>
  removeFromWatchlist(symbol: string): Promise<void>

  searchSecurities(query: string): Promise<Security[]>
  getSecurity(symbol: string): Promise<Security | null>
  getDailyBars(symbol: string): Promise<Bar[]>
  /** Latest price + previous close per symbol */
  getQuotes(symbols: string[]): Promise<Quote[]>
  /** Today's 5-minute prices for the 1D chart */
  getIntraday(symbol: string): Promise<Intraday>
}

export interface Intraday {
  prevClose: number | null
  points: { time: string; price: number }[]
}
