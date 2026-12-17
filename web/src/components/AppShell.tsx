import { useEffect, useMemo } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { usingMockData } from '../api'
import { usePortfolio } from '../hooks/usePortfolio'
import { marketStatus } from '../lib/dates'
import { isSessionValid, useAuth } from '../store/auth'
import { useQuotes } from '../store/quotes'
import { useSettings } from '../store/settings'
import { AddHoldingModal } from './AddHoldingModal'
import { BottomTabs } from './BottomTabs'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/**
 * Keeps prices fresh. Backend mode: polls real quotes every 10 min while the market is
 * open (every hour otherwise) and only while the tab is visible. M5 swaps this for a WebSocket.
 * Demo mode: moves simulated prices every 2 s.
 */
function useLiveQuotes(symbols: string[]) {
  const ensure = useQuotes((s) => s.ensure)
  const tick = useQuotes((s) => s.tick)
  const refresh = useQuotes((s) => s.refresh)
  const simulateWhenClosed = useSettings((s) => s.simulateWhenClosed)
  const key = symbols.join(',')
  useEffect(() => ensure(key ? key.split(',') : []), [key, ensure])
  useEffect(() => {
    if (usingMockData) {
      const t = setInterval(() => {
        if (document.visibilityState === 'visible' && (simulateWhenClosed || marketStatus() === 'open')) tick()
      }, 2000)
      return () => clearInterval(t)
    }
    let timer: ReturnType<typeof setTimeout>
    const loop = () => {
      const open = marketStatus() === 'open'
      timer = setTimeout(async () => {
        if (document.visibilityState === 'visible') await refresh()
        loop()
      }, open ? 10 * 60_000 : 60 * 60_000)
    }
    loop()
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [tick, refresh, simulateWhenClosed])
}

export function AppShell() {
  const user = useAuth((s) => s.user)
  const ready = useAuth((s) => s.ready)
  const loc = useLocation()
  const { rows, totals, portfolio, portfolios, isLoading } = usePortfolio()
  const symbols = useMemo(() => rows.map((r) => r.holding.symbol), [rows])
  useLiveQuotes(symbols)

  if (!ready) return <div className="flex h-dvh items-center justify-center text-sm text-muted">Loading…</div>
  if (!isSessionValid(user)) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return (
    <div className="flex h-dvh flex-col">
      <TopBar totals={totals} portfolio={portfolio} portfolios={portfolios} />
      <div className="flex min-h-0 flex-1">
        <Sidebar rows={rows} isLoading={isLoading} />
        {/* Bottom padding = height of the phone tab bar (plus the iPhone home-indicator area) */}
        <main className="min-w-0 flex-1 overflow-y-auto pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
          <Outlet />
        </main>
      </div>
      <BottomTabs />
      <AddHoldingModal />
    </div>
  )
}
