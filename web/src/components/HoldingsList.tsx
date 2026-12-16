import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router'
import clsx from 'clsx'
import { Check, FileUp, Plus, Search, SlidersHorizontal } from 'lucide-react'
import type { HoldingRowData } from '../hooks/usePortfolio'
import { useCategories } from '../hooks/queries'
import { SORT_OPTIONS, sortAndFilter } from '../lib/sortFilter'
import { fmtPct } from '../lib/format'
import { useSettings, useUi } from '../store/settings'
import { Button, EmptyState, IconButton, LivePrice, Money, Skeleton, TagBadge, inputClass } from './ui'

export function SortFilterMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { sortKey, categoryFilter, set } = useSettings()
  const cats = useCategories().data ?? []
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const active = categoryFilter !== null
  return (
    <div className="relative" ref={ref}>
      <IconButton label="Sort & Filter" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={clsx(active && 'bg-card text-white')}>
        <SlidersHorizontal size={16} />
      </IconButton>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 max-h-[min(70vh,calc(100dvh-11rem))] w-60 overflow-y-auto overscroll-contain rounded-xl border border-line bg-deep p-2 shadow-2xl">
          <p className="px-2 pb-1 pt-1 text-sm font-bold text-white">Sort & Filter</p>
          {SORT_OPTIONS.map((g) => (
            <div key={g.group} className="py-1">
              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted">{g.group}</p>
              {g.items.map((it) => (
                <button
                  key={it.key}
                  role="menuitemradio"
                  aria-checked={sortKey === it.key}
                  onClick={() => set({ sortKey: it.key })}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-soft hover:bg-card hover:text-white"
                >
                  {it.label}
                  {sortKey === it.key && <Check size={14} className="text-gain" />}
                </button>
              ))}
            </div>
          ))}
          <div className="border-t border-line/50 py-1">
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted">Category</p>
            {[{ id: null as string | null, name: 'All', color: 'transparent' }, ...cats].map((c) => (
              <button
                key={c.id ?? 'all'}
                role="menuitemradio"
                aria-checked={categoryFilter === c.id}
                onClick={() => set({ categoryFilter: c.id })}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-soft hover:bg-card hover:text-white"
              >
                <span className="flex items-center gap-2">
                  {c.id && <span className="size-2 rounded-full" style={{ background: c.color }} />}
                  {c.name}
                </span>
                {categoryFilter === c.id && <Check size={14} className="text-gain" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** The sidebar "+" button: add a stock by hand, or import a statement PDF. */
export function AddMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const openAdd = useUi((s) => s.openAdd)
  const nav = useNavigate()
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const item = 'flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-card'
  return (
    <div className="relative" ref={ref}>
      <IconButton label="Add" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="bg-primary text-white hover:bg-primary-hover">
        <Plus size={16} />
      </IconButton>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-60 rounded-xl border border-line bg-deep p-1.5 shadow-2xl">
          <button role="menuitem" className={item} onClick={() => { setOpen(false); openAdd() }}>
            <Plus size={16} className="mt-0.5 shrink-0 text-white" />
            <span>
              <span className="block text-sm font-semibold text-white">Add stock</span>
              <span className="block text-xs text-muted">Ticker, average price and shares</span>
            </span>
          </button>
          <button role="menuitem" className={item} onClick={() => { setOpen(false); nav('/import') }}>
            <FileUp size={16} className="mt-0.5 shrink-0 text-white" />
            <span>
              <span className="block text-sm font-semibold text-white">Import PDF</span>
              <span className="block text-xs text-muted">Read a Fidelity statement</span>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}

export function HoldingRow({ row }: { row: HoldingRowData }) {
  const { holding: h, m } = row
  const closed = m.shares === 0
  return (
    <NavLink
      to={`/stock/${encodeURIComponent(h.symbol)}`}
      className={({ isActive }) =>
        clsx(
          'block rounded-lg border px-3 py-2.5 transition-colors',
          isActive ? 'border-primary bg-[#003d0a]' : 'border-line/50 bg-deep hover:border-line hover:bg-[#0b1a0e]',
        )
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-bold text-white">{h.symbol}</span>
          <TagBadge tag={h.tag} />
        </div>
        <div className="flex items-baseline gap-1.5 text-sm">
          <LivePrice value={m.price} className="font-semibold text-white" />
          <span className={clsx('tnum text-[11px]', m.dayChangePct >= 0 ? 'text-gain' : 'text-loss')}>{fmtPct(m.dayChangePct)}</span>
        </div>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-muted">{h.security.name}</span>
        {closed ? (
          <span className="shrink-0 text-muted">Closed</span>
        ) : (
          <span className={clsx('tnum shrink-0 font-semibold', m.unrealized >= 0 ? 'text-gain' : 'text-loss')}>
            <Money value={m.unrealized} signed /> <span className="opacity-80">{fmtPct(m.unrealizedPct)}</span>
          </span>
        )}
      </div>
    </NavLink>
  )
}

export function HoldingsList({ rows, isLoading }: { rows: HoldingRowData[]; isLoading: boolean }) {
  const [search, setSearch] = useState('')
  const { sortKey, categoryFilter } = useSettings()
  const openAdd = useUi((s) => s.openAdd)
  const visible = sortAndFilter(rows, sortKey, categoryFilter, search)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1">
        <div className="relative flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input aria-label="Search holdings" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" className={clsx(inputClass, 'py-1.5 pl-8')} />
        </div>
        <SortFilterMenu />
        <AddMenu />
      </div>
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1 pb-2">
        {isLoading ? (
          Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 shrink-0" />)
        ) : rows.length === 0 ? (
          <EmptyState title="No stocks yet" action={<Button onClick={() => openAdd()}><Plus size={14} /> Add your first stock</Button>}>
            Add a stock with its average price and shares, or import a Fidelity statement later.
          </EmptyState>
        ) : visible.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted">No holdings match.</p>
        ) : (
          visible.map((r) => <HoldingRow key={r.holding.id} row={r} />)
        )}
      </div>
    </div>
  )
}
