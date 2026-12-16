import { useMemo } from 'react'
import type { HoldingDetail } from '../types'
import { computePosition, withQuote, type Metrics } from '../lib/positions'
import { useQuotes } from '../store/quotes'
import { useSettings } from '../store/settings'
import { useHoldings, usePortfolios } from './queries'

export interface HoldingRowData {
  holding: HoldingDetail
  m: Metrics
  live: boolean
}

export interface Totals {
  marketValue: number
  costBasis: number
  unrealized: number
  realized: number
  allTime: number
  dayChange: number
  dayChangePct: number
}

/** Current portfolio + live metrics for every holding. */
export function usePortfolio() {
  const portfolios = usePortfolios()
  const stored = useSettings((s) => s.portfolioId)
  const list = portfolios.data ?? []
  const portfolio = list.find((p) => p.id === stored) ?? list.find((p) => p.isDefault) ?? list[0]
  const holdings = useHoldings(portfolio?.id)
  const quotes = useQuotes((s) => s.quotes)

  const rows: HoldingRowData[] = useMemo(
    () =>
      (holdings.data ?? []).map((h) => {
        const q = quotes[h.symbol]
        return { holding: h, m: withQuote(computePosition(h.transactions), q), live: q?.live ?? false }
      }),
    [holdings.data, quotes],
  )

  const totals: Totals = useMemo(() => {
    const t = rows.reduce(
      (a, { m }) => ({
        marketValue: a.marketValue + m.marketValue,
        costBasis: a.costBasis + m.costBasis,
        unrealized: a.unrealized + m.unrealized,
        realized: a.realized + m.realized,
        dayChange: a.dayChange + m.dayChange,
      }),
      { marketValue: 0, costBasis: 0, unrealized: 0, realized: 0, dayChange: 0 },
    )
    const prev = t.marketValue - t.dayChange
    return { ...t, allTime: t.unrealized + t.realized, dayChangePct: prev > 0 ? t.dayChange / prev : 0 }
  }, [rows])

  return {
    portfolio,
    portfolios: list,
    rows,
    totals,
    isLoading: portfolios.isLoading || holdings.isLoading,
    error: portfolios.error ?? holdings.error,
  }
}
