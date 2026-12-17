import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import clsx from 'clsx'
import { ArrowLeft, Eye, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { useBars, useCategories, useHoldingMutations, useIntraday, useSecurity, useWatchlist, useWatchlistMutations } from '../hooks/queries'
import { usePortfolio } from '../hooks/usePortfolio'
import { performanceSeries } from '../lib/positions'
import { fmtDate, todayISO } from '../lib/dates'
import { fmtPct, fmtShares } from '../lib/format'
import { useQuotes } from '../store/quotes'
import { useUi } from '../store/settings'
import { PerformanceChart } from '../components/charts'
import { EditHoldingModal } from '../components/EditHoldingModal'
import { TransactionPanel } from '../components/TransactionPanel'
import { Button, Card, CategoryChip, EmptyState, ErrorState, LivePrice, Money, PnL, SectionLabel, Skeleton, TagBadge, TypeBadge } from '../components/ui'

function StatCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line/60 bg-deep p-3">
      <p className="text-[10px] uppercase tracking-widest text-muted">{label}</p>
      <div className="mt-1 text-base font-bold text-white sm:text-lg">{children}</div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className="tnum font-semibold text-white">{children}</span>
    </div>
  )
}

export function TickerPage() {
  const symbol = decodeURIComponent(useParams().symbol ?? '').toUpperCase()
  const navigate = useNavigate()
  const location = useLocation()
  const { rows, isLoading, error } = usePortfolio()
  const row = rows.find((r) => r.holding.symbol === symbol)
  const security = useSecurity(symbol)
  const bars = useBars(symbol)
  const cats = useCategories().data ?? []
  const ensure = useQuotes((s) => s.ensure)
  const quote = useQuotes((s) => s.quotes[symbol])
  const openAdd = useUi((s) => s.openAdd)
  const [editOpen, setEditOpen] = useState(false)
  const { remove: removeHolding } = useHoldingMutations()

  useEffect(() => ensure([symbol]), [symbol, ensure])

  const perf = useMemo(
    () => (row && bars.data ? performanceSeries(row.holding.transactions, bars.data, quote ? { date: todayISO(), price: quote.price } : undefined) : { points: [], events: [] }),
    [row, bars.data, quote],
  )
  // Tickers you don't own: price change only (watchlist, search results)
  const marketPoints = useMemo(() => {
    if (row || !bars.data?.length) return []
    const rows = quote && quote.live && bars.data[bars.data.length - 1].date < todayISO() ? [...bars.data, { date: todayISO(), close: quote.price }] : bars.data
    const base = rows[0].close
    return rows.map((b) => ({ date: b.date, market: b.close / base - 1, myPerf: 0 }))
  }, [row, bars.data, quote])
  const watchlist = useWatchlist()
  const watchM = useWatchlistMutations()
  const watching = (watchlist.data ?? []).some((w) => w.symbol === symbol)
  const isNavSym = security.data?.assetType === 'mutual_fund' || security.data?.assetType === 'money_market'
  const intradayQ = useIntraday(symbol, !!security.data && !isNavSym)
  const intraday = useMemo(() => {
    const pts = intradayQ.data?.points ?? []
    // Append the latest quote so the 1D line ends at the live price.
    if (quote && pts.length && quote.live) return [...pts.slice(0, -1), { ...pts[pts.length - 1], price: quote.price }]
    return pts
  }, [intradayQ.data, quote])

  if (error) return <ErrorState error={error} />
  if (isLoading || security.isLoading)
    return (
      <div className="flex flex-col gap-4 p-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-24" />
        <Skeleton className="h-80" />
      </div>
    )
  if (!security.data) return <EmptyState title={`We couldn't find "${symbol}"`}>Only US stocks, ETFs and mutual funds are supported.</EmptyState>

  const sec = security.data
  const m = row?.m
  const price = quote?.price ?? bars.data?.at(-1)?.close ?? 0
  const dayPct = quote ? quote.price / quote.prevClose - 1 : 0
  const isNav = sec.assetType === 'mutual_fund' || sec.assetType === 'money_market'

  return (
    <div className="grid gap-4 p-3 sm:p-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* Header: ticker and price share one line on every screen size */}
        <div>
          {/* Goes back to where you came from (e.g. Holdings); falls back to the dashboard on a fresh page load */}
          <button
            type="button"
            onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/'))}
            className="mb-3 inline-flex items-center gap-1 rounded-lg border border-muted/80 px-3 py-1.5 text-sm font-medium text-soft transition-colors hover:border-white hover:text-white lg:hidden"
          >
            <ArrowLeft size={18} /> Back
          </button>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h1 className="text-xl font-bold tracking-wide text-white sm:text-2xl">{sec.symbol}</h1>
                <TypeBadge type={sec.assetType} />
                {row && <TagBadge tag={row.holding.tag} />}
              </div>
              <p className="truncate text-xs text-muted sm:text-sm">
                {sec.name} · {sec.exchange}
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-2 sm:gap-3">
              <div className="text-right">
                <LivePrice value={price} className="text-xl font-bold text-white sm:text-3xl" />
                <p className={clsx('tnum whitespace-nowrap text-[11px] font-semibold sm:text-sm', dayPct >= 0 ? 'text-gain' : 'text-loss')}>
                  {dayPct >= 0 ? '▲' : '▼'} {quote && <Money value={quote.price - quote.prevClose} signed />} ({fmtPct(dayPct)})
                  <span className="hidden sm:inline"> {isNav ? `NAV as of ${fmtDate(quote?.asOf ?? bars.data?.at(-1)?.date ?? todayISO(), { month: 'short', day: 'numeric' })}` : 'today'}</span>
                </p>
              </div>
              {!row && (
                <Button
                  variant="outline"
                  className={clsx('px-2 sm:px-3', watching && 'border-gain text-white')}
                  disabled={watchM.add.isPending || watchM.remove.isPending}
                  onClick={() => (watching ? watchM.remove.mutate(sec.symbol) : watchM.add.mutate(sec.symbol))}
                  aria-pressed={watching}
                  aria-label={watching ? `Stop watching ${sec.symbol}` : `Add ${sec.symbol} to watchlist`}
                >
                  <Eye size={14} className={watching ? 'text-gain' : ''} /> <span className="hidden sm:inline">{watching ? 'Watching' : 'Watch'}</span>
                </Button>
              )}
              {row && (
                <Button variant="outline" className="px-2 sm:px-3" onClick={() => setEditOpen(true)} aria-label={`Edit ${sec.symbol}`}>
                  <Pencil size={14} /> <span className="hidden sm:inline">Edit</span>
                </Button>
              )}
            </div>
          </div>
          {row && row.holding.categoryIds.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {row.holding.categoryIds.map((id) => {
                const c = cats.find((x) => x.id === id)
                return c ? <CategoryChip key={id} name={c.name} color={c.color} /> : null
              })}
            </div>
          )}
        </div>

        {!row ? (
          <>
            <Card chart className="h-[24rem] sm:h-[28rem]">
              <PerformanceChart marketOnly points={marketPoints} events={[]} intraday={intraday} prevClose={quote?.prevClose ?? price} loading={bars.isLoading} />
            </Card>
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-soft">
                You don't own <b className="text-white">{sec.symbol}</b> in this portfolio{watching ? ' · it’s on your watchlist' : ''}.
              </p>
              <Button onClick={() => openAdd(sec.symbol)}>
                <Plus size={14} /> Add {sec.symbol}
              </Button>
            </Card>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
              <StatCard label="Current Price">
                <LivePrice value={m!.price} />
              </StatCard>
              <StatCard label="My Avg Price">
                <Money value={m!.avgCost} />
              </StatCard>
              <StatCard label="Investment">
                <Money value={m!.costBasis} />
              </StatCard>
              <StatCard label="Total Gain / Loss">
                <PnL value={m!.unrealized} pct={m!.unrealizedPct} money={true} className="text-sm sm:text-base" />
              </StatCard>
            </div>
            <Card chart className="h-96 sm:h-112">
              <PerformanceChart points={perf.points} events={perf.events} intraday={intraday} prevClose={quote?.prevClose ?? price} loading={bars.isLoading} />
            </Card>
            {row.holding.transactions.length === 0 && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#7a5a00] bg-[#1f1800] p-4">
                <p className="text-sm text-[#ffd27a]">
                  <b>{sec.symbol}</b> has no trades, so you own 0 shares. Add a trade in Investment History, or remove it from your portfolio.
                </p>
                <Button
                  variant="danger"
                  disabled={removeHolding.isPending}
                  onClick={async () => {
                    await removeHolding.mutateAsync(row.holding.id)
                    navigate('/')
                  }}
                >
                  <Trash2 size={14} /> Remove {sec.symbol}
                </Button>
              </div>
            )}
            {row.holding.notes && (
              <Card>
                <SectionLabel className="mb-2">Notes</SectionLabel>
                <p className="whitespace-pre-wrap text-sm text-soft">{row.holding.notes}</p>
              </Card>
            )}
          </>
        )}
      </div>

      {row && m && (
        <div className="flex flex-col gap-4">
          <Card>
            <SectionLabel className="mb-2">Position Summary</SectionLabel>
            <div className="divide-y divide-line/40">
              <Row label="Shares Owned">{fmtShares(m.shares)}</Row>
              <Row label="Market Value">
                <Money value={m.marketValue} />
              </Row>
              <Row label="Cost Basis">
                <Money value={m.costBasis} />
              </Row>
              <Row label="Return">
                <PnL value={m.unrealized} pct={m.unrealizedPct} />
              </Row>
              <Row label="Realized P&L">
                <PnL value={m.realized} />
              </Row>
              <Row label="Day Change">
                <PnL value={m.dayChange} />
              </Row>
              {row.holding.targetPrice && (
                <Row label="Target price">
                  <span className="inline-flex items-center gap-1">
                    <Target size={13} className="text-muted" />
                    <Money value={row.holding.targetPrice} /> <span className="text-xs text-muted">({fmtPct(row.holding.targetPrice / m.price - 1)} away)</span>
                  </span>
                </Row>
              )}
            </div>
          </Card>
          <Card>
            <TransactionPanel holding={row.holding} currentPrice={m.price} />
          </Card>
        </div>
      )}
      {row && <EditHoldingModal holding={row.holding} open={editOpen} onClose={() => setEditOpen(false)} />}
    </div>
  )
}
