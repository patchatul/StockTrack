import { useMemo } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { usePortfolio } from '../hooks/usePortfolio'
import { useBarsMany, useCategories } from '../hooks/queries'
import { portfolioSeries } from '../lib/positions'
import { todayISO } from '../lib/dates'
import { fmtPct } from '../lib/format'
import { TYPE_LABEL, type AssetType } from '../types'
import { PortfolioChart } from '../components/charts'
import { HoldingsList } from '../components/HoldingsList'
import { Card, ErrorState, Money, PnL, SectionLabel, Skeleton } from '../components/ui'

function Stat({ label, children, loading }: { label: string; children: React.ReactNode; loading: boolean }) {
  return (
    <div className="rounded-xl border border-line/60 bg-deep p-3">
      <p className="text-[10px] uppercase tracking-widest text-muted">{label}</p>
      <div className="mt-1 text-base font-bold text-white sm:text-lg">{loading ? <Skeleton className="h-6 w-24" /> : children}</div>
    </div>
  )
}

function AllocationBars({ items }: { items: { key: string; label: string; value: number; color: string }[] }) {
  const total = items.reduce((a, b) => a + b.value, 0)
  if (!total) return <p className="text-sm text-muted">Nothing to show yet.</p>
  return (
    <ul className="flex flex-col gap-2.5">
      {items
        .filter((i) => i.value > 0)
        .sort((a, b) => b.value - a.value)
        .map((i) => (
          <li key={i.key}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="flex items-center gap-1.5 text-soft">
                <span className="size-2 rounded-sm" style={{ background: i.color }} />
                {i.label}
              </span>
              <span className="tnum text-white">
                {fmtPct(i.value / total, { signed: false })} · <Money value={i.value} compact />
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-card">
              <div className="h-full rounded-full" style={{ width: `${(i.value / total) * 100}%`, background: i.color }} />
            </div>
          </li>
        ))}
    </ul>
  )
}

const TYPE_COLOR: Record<AssetType, string> = { stock: '#4a8fe0', etf: '#2aa86b', mutual_fund: '#c98a2e', money_market: '#8a8f8b', other: '#a070c8' }

export function PortfolioPage() {
  const { rows, totals, isLoading, error } = usePortfolio()
  const cats = useCategories().data ?? []
  const symbols = useMemo(() => rows.map((r) => r.holding.symbol), [rows])
  const bars = useBarsMany(symbols)
  const barsLoading = bars.some((b) => b.isLoading)
  const barData = bars.map((b) => b.data)

  const series = useMemo(() => {
    if (barsLoading) return []
    return portfolioSeries(
      rows.map((r, i) => ({ txns: r.holding.transactions, bars: barData[i] ?? [], livePrice: r.m.price })),
      todayISO(),
    )
  }, [rows, barsLoading])

  const byType = useMemo(() => {
    const m = new Map<AssetType, number>()
    for (const r of rows) m.set(r.holding.security.assetType, (m.get(r.holding.security.assetType) ?? 0) + r.m.marketValue)
    return [...m].map(([k, v]) => ({ key: k, label: TYPE_LABEL[k], value: v, color: TYPE_COLOR[k] }))
  }, [rows])
  const byCategory = useMemo(
    () => cats.map((c) => ({ key: c.id, label: c.name, color: c.color, value: rows.filter((r) => r.holding.categoryIds.includes(c.id)).reduce((a, r) => a + r.m.marketValue, 0) })),
    [rows, cats],
  )
  const movers = useMemo(() => [...rows].filter((r) => r.m.shares > 0).sort((a, b) => Math.abs(b.m.dayChangePct) - Math.abs(a.m.dayChangePct)).slice(0, 5), [rows])

  if (error) return <ErrorState error={error} />
  return (
    <div className="flex flex-col gap-4 p-3 sm:p-4">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        <Stat label="Market Value" loading={isLoading}>
          <Money value={totals.marketValue} />
        </Stat>
        <Stat label="Cost Basis" loading={isLoading}>
          <Money value={totals.costBasis} />
        </Stat>
        <Stat label="Day Change" loading={isLoading}>
          <PnL value={totals.dayChange} pct={totals.dayChangePct} className="text-sm sm:text-base" />
        </Stat>
        <Stat label="Unrealized P&L" loading={isLoading}>
          <PnL value={totals.unrealized} pct={totals.costBasis ? totals.unrealized / totals.costBasis : 0} className="text-sm sm:text-base" />
        </Stat>
        <Stat label="Realized P&L" loading={isLoading}>
          <PnL value={totals.realized} className="text-sm sm:text-base" />
        </Stat>
      </div>

      <Card chart className="h-[22rem] sm:h-[26rem]">
        <PortfolioChart series={series} loading={isLoading || barsLoading} />
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <SectionLabel className="mb-3">Today's movers</SectionLabel>
          {movers.length === 0 ? (
            <p className="text-sm text-muted">No open positions.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {movers.map((r) => (
                <li key={r.holding.id}>
                  <Link to={`/stock/${encodeURIComponent(r.holding.symbol)}`} className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-card">
                    <span className="font-semibold text-white">{r.holding.symbol}</span>
                    <span className={clsx('tnum text-sm font-semibold', r.m.dayChangePct >= 0 ? 'text-gain' : 'text-loss')}>
                      {r.m.dayChangePct >= 0 ? '▲' : '▼'} {fmtPct(r.m.dayChangePct)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <SectionLabel className="mb-3">Allocation by type</SectionLabel>
          <AllocationBars items={byType} />
        </Card>
        <Card>
          <SectionLabel className="mb-3">Allocation by category</SectionLabel>
          <AllocationBars items={byCategory} />
        </Card>
      </div>

      {/* Phones: holdings list lives on the dashboard too (sidebar is hidden) */}
      <Card className="lg:hidden">
        <SectionLabel className="mb-3">My Stocks</SectionLabel>
        <div className="flex max-h-[32rem] flex-col">
          <HoldingsList rows={rows} isLoading={isLoading} />
        </div>
      </Card>
    </div>
  )
}
