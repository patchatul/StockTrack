import type { Bar, Quote, Transaction } from '../types'

/** Trades in the order they are applied: by date, buys before sells on the same day. */
export function sortTxns(txns: Transaction[]): Transaction[] {
  return [...txns].sort(
    (a, b) =>
      a.tradeDate.localeCompare(b.tradeDate) ||
      (a.side === b.side ? 0 : a.side === 'buy' ? -1 : 1) ||
      a.createdAt.localeCompare(b.createdAt),
  )
}

export interface Position {
  shares: number
  avgCost: number
  costBasis: number
  /** Total money put in through buys (incl. fees) */
  totalBought: number
  /** Total money received from sells (after fees) */
  totalSold: number
  realized: number
  firstTradeDate: string | null
}

const EPS = 1e-9

/** Average-cost method (SPEC §2.2). Sells don't change avg cost; they realize P&L. */
export function computePosition(txns: Transaction[], upTo?: string): Position {
  let shares = 0
  let cost = 0
  let realized = 0
  let totalBought = 0
  let totalSold = 0
  let firstTradeDate: string | null = null
  for (const t of sortTxns(txns)) {
    if (upTo && t.tradeDate > upTo) break
    firstTradeDate ??= t.tradeDate
    if (t.side === 'buy') {
      shares += t.shares
      cost += t.shares * t.price + t.fees
      totalBought += t.shares * t.price + t.fees
    } else {
      const avg = shares > EPS ? cost / shares : 0
      realized += (t.price - avg) * t.shares - t.fees
      totalSold += t.shares * t.price - t.fees
      cost -= avg * t.shares
      shares -= t.shares
      if (shares < EPS) {
        shares = 0
        cost = 0
      }
    }
  }
  return {
    shares,
    avgCost: shares > EPS ? cost / shares : 0,
    costBasis: cost,
    totalBought,
    totalSold,
    realized,
    firstTradeDate,
  }
}

/** Returns the first date on which shares would go negative, or null if the history is valid. */
export function findOversell(txns: Transaction[]): string | null {
  let shares = 0
  for (const t of sortTxns(txns)) {
    shares += t.side === 'buy' ? t.shares : -t.shares
    if (shares < -1e-6) return t.tradeDate
  }
  return null
}

export interface Metrics extends Position {
  price: number
  prevClose: number
  marketValue: number
  unrealized: number
  unrealizedPct: number
  totalReturn: number
  dayChange: number
  dayChangePct: number
}

export function withQuote(pos: Position, quote: Pick<Quote, 'price' | 'prevClose'> | undefined): Metrics {
  const price = quote?.price ?? pos.avgCost
  const prevClose = quote?.prevClose ?? price
  const marketValue = pos.shares * price
  const unrealized = marketValue - pos.costBasis
  return {
    ...pos,
    price,
    prevClose,
    marketValue,
    unrealized,
    unrealizedPct: pos.costBasis > 0 ? unrealized / pos.costBasis : 0,
    totalReturn: unrealized + pos.realized,
    dayChange: (price - prevClose) * pos.shares,
    dayChangePct: prevClose > 0 ? price / prevClose - 1 : 0,
  }
}

export interface PerfPoint {
  date: string
  market: number
  myPerf: number
}
export interface TradeEvent {
  date: string
  side: 'buy' | 'sell'
  shares: number
  price: number
}

/**
 * "My Performance vs Market" (SPEC §2.2), both as % since the first buy:
 *  market = close / close(first buy day) - 1
 *  myPerf = (position value + sell proceeds - buy cost) / buy cost
 */
export function performanceSeries(
  txns: Transaction[],
  bars: Bar[],
  live?: { date: string; price: number },
): { points: PerfPoint[]; events: TradeEvent[] } {
  const sorted = sortTxns(txns)
  if (!sorted.length || !bars.length) return { points: [], events: [] }
  const series = live && live.date > bars[bars.length - 1].date ? [...bars, { date: live.date, close: live.price }] : bars
  const first = sorted[0].tradeDate
  const startIdx = series.findIndex((b) => b.date >= first)
  if (startIdx < 0) return { points: [], events: [] }
  const base = series[startIdx].close
  let i = 0
  let shares = 0
  let bought = 0
  let sold = 0
  const points: PerfPoint[] = []
  for (let k = startIdx; k < series.length; k++) {
    const b = series[k]
    while (i < sorted.length && sorted[i].tradeDate <= b.date) {
      const t = sorted[i++]
      if (t.side === 'buy') {
        shares += t.shares
        bought += t.shares * t.price + t.fees
      } else {
        shares -= t.shares
        sold += t.shares * t.price - t.fees
      }
    }
    points.push({
      date: b.date,
      market: b.close / base - 1,
      myPerf: bought > 0 ? (shares * b.close + sold - bought) / bought : 0,
    })
  }
  // Snap each trade to the first chart date on/after it so markers land on the line.
  const events: TradeEvent[] = sorted.map((t) => ({
    date: points.find((p) => p.date >= t.tradeDate)?.date ?? t.tradeDate,
    side: t.side,
    shares: t.shares,
    price: t.price,
  }))
  return { points, events }
}

export interface PortfolioPoint {
  date: string
  value: number
  pnl: number
}

/** Daily portfolio value and total P&L (unrealized + realized) across holdings. */
export function portfolioSeries(
  items: { txns: Transaction[]; bars: Bar[]; livePrice?: number }[],
  today: string,
): PortfolioPoint[] {
  const dates = new Set<string>()
  for (const it of items) for (const b of it.bars) dates.add(b.date)
  dates.add(today)
  const allDates = [...dates].sort()
  const totals = new Map<string, { value: number; pnl: number; active: boolean }>()
  for (const d of allDates) totals.set(d, { value: 0, pnl: 0, active: false })

  for (const it of items) {
    const sorted = sortTxns(it.txns)
    if (!sorted.length) continue
    const closes = new Map(it.bars.map((b) => [b.date, b.close]))
    if (it.livePrice !== undefined) closes.set(today, it.livePrice)
    let i = 0
    let shares = 0
    let bought = 0
    let sold = 0
    let lastClose = 0
    for (const d of allDates) {
      lastClose = closes.get(d) ?? lastClose
      while (i < sorted.length && sorted[i].tradeDate <= d) {
        const t = sorted[i++]
        if (t.side === 'buy') {
          shares += t.shares
          bought += t.shares * t.price + t.fees
        } else {
          shares -= t.shares
          sold += t.shares * t.price - t.fees
        }
      }
      if (bought === 0) continue
      const tot = totals.get(d)!
      tot.value += shares * lastClose
      tot.pnl += shares * lastClose + sold - bought
      tot.active = true
    }
  }
  return allDates.filter((d) => totals.get(d)!.active).map((d) => ({ date: d, value: totals.get(d)!.value, pnl: totals.get(d)!.pnl }))
}

export interface BenchPoint {
  date: string
  value: number
  pnl: number
}

/**
 * "What if every dollar had gone into the benchmark instead?" (money-weighted comparison)
 * Each buy invests the same cash into the benchmark at that day's close; each sell takes the
 * same cash back out (never more than the benchmark position is worth).
 * Returns one point per date in `dates`, aligned with portfolioSeries().
 */
export function benchmarkSeries(txns: Transaction[], bench: Bar[], dates: string[], live?: { date: string; price: number }): BenchPoint[] {
  if (!bench.length || !dates.length) return []
  const closes = new Map(bench.map((b) => [b.date, b.close]))
  if (live) closes.set(live.date, live.price)
  const sorted = sortTxns(txns)
  const firstClose = bench[0].close
  let i = 0
  let units = 0
  let invested = 0
  let withdrawn = 0
  let last = firstClose
  // Benchmark closes on or before each trade date (weekends/holidays use the prior close).
  const allDates = [...new Set([...dates, ...sorted.map((t) => t.tradeDate)])].sort()
  const out = new Map<string, BenchPoint>()
  for (const d of allDates) {
    last = closes.get(d) ?? last
    while (i < sorted.length && sorted[i].tradeDate <= d) {
      const t = sorted[i++]
      if (t.side === 'buy') {
        const cash = t.shares * t.price + t.fees
        units += cash / last
        invested += cash
      } else {
        const cash = Math.min(t.shares * t.price - t.fees, units * last)
        if (cash > 0) {
          units -= cash / last
          withdrawn += cash
        }
      }
    }
    out.set(d, { date: d, value: units * last, pnl: units * last + withdrawn - invested })
  }
  return dates.map((d) => out.get(d)!)
}
