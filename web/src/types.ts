export type AssetType = 'stock' | 'etf' | 'mutual_fund' | 'money_market' | 'other'
/** The user's plan for a stock (prototype "Tag"). Not a trade. */
export type Tag = 'buy' | 'hold' | 'sell'
/** A trade that actually happened. Shown as "Bought" / "Sold" in the UI. */
export type Side = 'buy' | 'sell'

export interface Security {
  symbol: string
  name: string
  assetType: AssetType
  exchange: string
}

export interface Portfolio {
  id: string
  name: string
  isDefault: boolean
  createdAt: string
}

export interface Holding {
  id: string
  portfolioId: string
  symbol: string
  tag: Tag
  categoryIds: string[]
  notes: string
  targetPrice: number | null
  createdAt: string
}

export interface Transaction {
  id: string
  holdingId: string
  side: Side
  tradeDate: string // YYYY-MM-DD
  shares: number
  price: number
  fees: number
  note: string
  isOpeningBalance: boolean
  createdAt: string
}

export interface Category {
  id: string
  name: string
  color: string
}

export interface HoldingDetail extends Holding {
  security: Security
  transactions: Transaction[]
}

export interface WatchItem {
  id: string
  symbol: string
  createdAt: string
  security: Security
}

export interface Bar {
  date: string
  close: number
}

export interface Quote {
  symbol: string
  price: number
  prevClose: number
  ts: number
  /** false for mutual funds / money market (one NAV per day) */
  live: boolean
  /** For mutual funds: the date of the NAV (YYYY-MM-DD) */
  asOf?: string
}

export const TAG_LABEL: Record<Tag, string> = { buy: 'Buy', hold: 'Hold', sell: 'Sell' }
export const TYPE_LABEL: Record<AssetType, string> = {
  stock: 'Stock',
  etf: 'ETF',
  mutual_fund: 'Mutual Fund',
  money_market: 'Money Market',
  other: 'Other',
}
