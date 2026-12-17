import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Eye, EyeOff, LogOut, Settings, TrendingUp } from 'lucide-react'
import type { Totals } from '../hooks/usePortfolio'
import type { Portfolio } from '../types'
import { initials } from '../lib/format'
import { useAuth } from '../store/auth'
import { useSettings } from '../store/settings'
import { MarketStatusPill } from './MarketStatusPill'
import { IconButton, Money, PnL } from './ui'

function AvatarMenu() {
  const user = useAuth((s) => s.user)
  const signOut = useAuth((s) => s.signOut)
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', f)
    return () => document.removeEventListener('mousedown', f)
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <button
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-white"
      >
        {initials(user?.email ?? '?')}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-line bg-deep p-1.5 shadow-2xl">
          <p className="truncate px-2.5 py-2 text-xs text-muted">{user?.email}</p>
          <Link role="menuitem" to="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-soft hover:bg-card hover:text-white">
            <Settings size={15} /> Settings
          </Link>
          <button
            role="menuitem"
            onClick={async () => {
              await signOut()
              nav('/login')
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm text-soft hover:bg-card hover:text-white"
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

export function TopBar({ totals, portfolio, portfolios }: { totals: Totals; portfolio?: Portfolio; portfolios: Portfolio[] }) {
  const { privacyMode, set } = useSettings()
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-line bg-page px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-4">
      <Link to="/" className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary">
          <TrendingUp size={18} className="text-white" />
        </span>
        <span className="hidden text-lg font-bold tracking-wider text-white sm:inline">StockTrack</span>
      </Link>
      {portfolios.length > 1 && (
        <select
          aria-label="Portfolio"
          value={portfolio?.id ?? ''}
          onChange={(e) => set({ portfolioId: e.target.value })}
          className="max-w-36 rounded-lg border border-line bg-page px-2 py-1 text-xs text-soft focus:border-gain focus:outline-none sm:max-w-none"
        >
          {portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <MarketStatusPill className="hidden md:inline-flex" />
      <div className="ml-auto flex items-center gap-3 sm:gap-6">
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-widest text-muted">Total Portfolio</p>
          <Money value={totals.marketValue} className="text-sm font-bold text-white sm:text-base" />
        </div>
        <div className="hidden text-right sm:block">
          <p className="text-[10px] uppercase tracking-widest text-muted">All-time P&L</p>
          <PnL value={totals.allTime} className="text-sm font-bold" />
        </div>
        <IconButton label={privacyMode ? 'Show amounts' : 'Hide amounts'} onClick={() => set({ privacyMode: !privacyMode })}>
          {privacyMode ? <EyeOff size={17} /> : <Eye size={17} />}
        </IconButton>
        <AvatarMenu />
      </div>
    </header>
  )
}
