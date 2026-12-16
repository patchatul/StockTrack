/**
 * Turns a parsed statement into review rows, works out each row's status against
 * what's already in the portfolio, and saves the approved rows (with undo).
 */
import { api } from '../../api'
import type { HoldingDetail } from '../../types'
import { addDays } from '../dates'
import { computePosition } from '../positions'
import type { ParsedStatement } from './fidelity'

export interface PositionRow {
  key: string
  symbol: string
  description: string
  quantity: number
  price: number
  costBasis: number | null
  confident: boolean
  selected: boolean
}
export interface TradeRow {
  key: string
  date: string
  side: 'buy' | 'sell'
  symbol: string
  description: string
  quantity: number
  price: number
  fees: number
  confident: boolean
  reinvestment: boolean
  selected: boolean
}

export type PositionStatus = 'new' | 'match' | 'differs' | 'unsupported'
export type TradeStatus = 'new' | 'duplicate' | 'unsupported' | 'invalid'

let k = 0
const key = () => `r${++k}`

export function toRows(s: ParsedStatement): { positions: PositionRow[]; trades: TradeRow[] } {
  return {
    positions: s.positions.map((p) => ({ key: key(), symbol: p.symbol, description: p.description, quantity: p.quantity, price: p.price, costBasis: p.costBasis, confident: p.confident, selected: true })),
    trades: s.trades.map((t) => ({ key: key(), date: t.date, side: t.side, symbol: t.symbol, description: t.description, quantity: t.quantity, price: t.price, fees: t.fees, confident: t.confident, reinvestment: t.reinvestment, selected: true })),
  }
}

export const blankTrade = (date: string): TradeRow => ({ key: key(), date, side: 'buy', symbol: '', description: '', quantity: 0, price: 0, fees: 0, confident: false, reinvestment: false, selected: true })

const sameTrade = (h: HoldingDetail, t: TradeRow) =>
  h.transactions.some((x) => x.side === t.side && x.tradeDate === t.date && Math.abs(x.shares - t.quantity) < 1e-6 && Math.abs(x.price - t.price) < 0.01)

export function tradeStatus(t: TradeRow, holdings: HoldingDetail[], supported: Set<string>): TradeStatus {
  if (!t.symbol || !(t.quantity > 0) || !(t.price >= 0) || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return 'invalid'
  if (!supported.has(t.symbol)) return 'unsupported'
  const h = holdings.find((x) => x.symbol === t.symbol)
  return h && sameTrade(h, t) ? 'duplicate' : 'new'
}

export function positionStatus(p: PositionRow, holdings: HoldingDetail[], supported: Set<string>): { status: PositionStatus; appShares: number | null } {
  if (!supported.has(p.symbol)) return { status: 'unsupported', appShares: null }
  const h = holdings.find((x) => x.symbol === p.symbol)
  if (!h) return { status: 'new', appShares: null }
  const shares = computePosition(h.transactions).shares
  return { status: Math.abs(shares - p.quantity) < 1e-4 ? 'match' : 'differs', appShares: shares }
}

/** Shares the app will show for each symbol after this import, to compare with the statement. */
export function sharesAfterImport(positions: PositionRow[], trades: TradeRow[], holdings: HoldingDetail[], supported: Set<string>) {
  const out: { symbol: string; after: number; statement: number }[] = []
  for (const p of positions) {
    const st = positionStatus(p, holdings, supported).status
    if (st === 'unsupported') continue
    const h = holdings.find((x) => x.symbol === p.symbol)
    const chosen = trades.filter((t) => t.selected && t.symbol === p.symbol && tradeStatus(t, holdings, supported) === 'new')
    const net = chosen.reduce((a, t) => a + (t.side === 'buy' ? t.quantity : -t.quantity), 0)
    let after: number
    if (h) after = computePosition(h.transactions).shares + net
    else after = p.selected ? Math.max(p.quantity, net) : net
    out.push({ symbol: p.symbol, after, statement: p.quantity })
  }
  return out
}

export interface ImportResult {
  createdHoldingIds: string[]
  createdTxnIds: string[]
  error?: string
}

/**
 * Saves the selected rows. For a new holding, an opening balance covers the shares that the
 * statement shows but the imported trades don't explain (statement qty − net imported trades).
 */
export async function approveImport(opts: {
  portfolioId: string
  periodStart: string | null
  periodEnd: string | null
  positions: PositionRow[]
  trades: TradeRow[]
  holdings: HoldingDetail[]
  supported: Set<string>
}): Promise<ImportResult> {
  const { portfolioId, positions, trades, holdings, supported } = opts
  const res: ImportResult = { createdHoldingIds: [], createdTxnIds: [] }
  const chosenTrades = trades.filter((t) => t.selected && tradeStatus(t, holdings, supported) === 'new').sort((a, b) => a.date.localeCompare(b.date))
  const idFor = new Map(holdings.map((h) => [h.symbol, h.id]))
  const firstTradeDate = (sym: string) => chosenTrades.find((t) => t.symbol === sym)?.date
  const fallbackDate = opts.periodEnd ?? new Date().toISOString().slice(0, 10)
  try {
    for (const p of positions) {
      if (!p.selected || positionStatus(p, holdings, supported).status !== 'new') continue
      const net = chosenTrades.filter((t) => t.symbol === p.symbol).reduce((a, t) => a + (t.side === 'buy' ? t.quantity : -t.quantity), 0)
      const opening = Math.round((p.quantity - net) * 1e6) / 1e6
      const first = firstTradeDate(p.symbol)
      const date = first ? addDays(first, -1) : opts.periodStart ?? fallbackDate
      const avg = p.costBasis && p.quantity > 0 ? p.costBasis / p.quantity : p.price
      const h = await api.addHolding({ portfolioId, symbol: p.symbol, tag: 'hold', categoryIds: [], avgPrice: Math.round(avg * 1e4) / 1e4, shares: opening > 0 ? opening : 0, date })
      res.createdHoldingIds.push(h.id)
      idFor.set(p.symbol, h.id)
    }
    for (const t of chosenTrades) {
      let hid = idFor.get(t.symbol)
      if (!hid) {
        const h = await api.addHolding({ portfolioId, symbol: t.symbol, tag: 'hold', categoryIds: [], avgPrice: 0, shares: 0, date: t.date })
        res.createdHoldingIds.push(h.id)
        idFor.set(t.symbol, h.id)
        hid = h.id
      }
      const tx = await api.addTransaction(hid, { side: t.side, tradeDate: t.date, shares: t.quantity, price: t.price, fees: t.fees, note: t.reinvestment ? 'Dividend reinvestment (statement import)' : 'Statement import' })
      res.createdTxnIds.push(tx.id)
    }
  } catch (e) {
    res.error = e instanceof Error ? e.message : 'Import failed'
  }
  return res
}

export async function undoImport(r: ImportResult) {
  const created = new Set(r.createdHoldingIds)
  for (const id of [...r.createdTxnIds].reverse()) await api.deleteTransaction(id).catch(() => {})
  for (const id of created) await api.deleteHolding(id).catch(() => {})
}
