import { useState } from 'react'
import { NavLink } from 'react-router'
import clsx from 'clsx'
import { Eye, X } from 'lucide-react'
import type { HoldingRowData } from '../hooks/usePortfolio'
import { useWatchlist, useWatchlistMutations } from '../hooks/queries'
import { fmtPct } from '../lib/format'
import { useQuotes } from '../store/quotes'
import { useSettings } from '../store/settings'
import type { WatchItem } from '../types'
import { HoldingsList } from './HoldingsList'
import { SymbolSearch } from './SymbolSearch'
import { EmptyState, LivePrice, Skeleton } from './ui'

/** Sidebar / Holdings tab: switch between your holdings and your watchlist. */
export function StockLists({ rows, isLoading }: { rows: HoldingRowData[]; isLoading: boolean }) {
  const tab = useSettings((s) => s.listTab)
  const set = useSettings((s) => s.set)
  const watch = useWatchlist()
  const tabClass = (on: boolean) =>
    clsx('-mb-px whitespace-nowrap border-b-2 pb-1.5 text-sm font-bold tracking-wide transition-colors', on ? 'border-white text-white' : 'border-transparent text-muted hover:text-white')
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div role="tablist" aria-label="Lists" className="flex gap-4 border-b border-line/50 px-1">
        <button role="tab" aria-selected={tab === 'stocks'} onClick={() => set({ listTab: 'stocks' })} className={tabClass(tab === 'stocks')}>
          My Stocks ({rows.length})
        </button>
        <button role="tab" aria-selected={tab === 'watchlist'} onClick={() => set({ listTab: 'watchlist' })} className={tabClass(tab === 'watchlist')}>
          Watchlist ({watch.data?.length ?? 0})
        </button>
      </div>
      {tab === 'stocks' ? <HoldingsList rows={rows} isLoading={isLoading} /> : <WatchlistList items={watch.data ?? []} loading={watch.isLoading} />}
    </div>
  )
}

function WatchRow({ item }: { item: WatchItem }) {
  const q = useQuotes((s) => s.quotes[item.symbol])
  const { remove } = useWatchlistMutations()
  const day = q ? q.price / q.prevClose - 1 : 0
  return (
    <NavLink
      to={`/stock/${encodeURIComponent(item.symbol)}`}
      className={({ isActive }) =>
        clsx('group flex items-center gap-2 rounded-lg border px-3 py-2.5 transition-colors', isActive ? 'border-primary bg-[#003d0a]' : 'border-line/50 bg-deep hover:border-line hover:bg-[#0b1a0e]')
      }
    >
      <div className="min-w-0 flex-1">
        <p className="font-bold text-white">{item.symbol}</p>
        <p className="truncate text-xs text-muted">{item.security.name}</p>
      </div>
      <div className="text-right text-sm">
        {q ? <LivePrice value={q.price} className="font-semibold text-white" /> : <Skeleton className="h-4 w-14" />}
        {q && <p className={clsx('tnum text-[11px]', day >= 0 ? 'text-gain' : 'text-loss')}>{fmtPct(day)}</p>}
      </div>
      <button
        aria-label={`Remove ${item.symbol} from watchlist`}
        title="Remove from watchlist"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          remove.mutate(item.symbol)
        }}
        className="rounded p-1 text-muted opacity-100 hover:text-loss lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
      >
        <X size={14} />
      </button>
    </NavLink>
  )
}

function WatchlistList({ items, loading }: { items: WatchItem[]; loading: boolean }) {
  const { add } = useWatchlistMutations()
  const [error, setError] = useState('')
  const [resetKey, setResetKey] = useState(0)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <SymbolSearch
        key={resetKey}
        id="watch-search"
        value={null}
        onSelect={async (s) => {
          if (!s) return
          setError('')
          try {
            await add.mutateAsync(s.symbol)
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not add')
          }
          setResetKey((k) => k + 1)
        }}
      />
      {error && <p role="alert" className="px-1 text-xs text-loss">{error}</p>}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1 pb-2">
        {loading ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14 shrink-0" />)
        ) : items.length === 0 ? (
          <EmptyState icon={<Eye size={22} />} title="Nothing on your watchlist">
            Follow tickers you don't own yet. Search above to add one.
          </EmptyState>
        ) : (
          items.map((w) => <WatchRow key={w.id} item={w} />)
        )}
      </div>
    </div>
  )
}
