import { useEffect, useMemo } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { usePortfolio } from '../hooks/usePortfolio'
import { marketStatus } from '../lib/dates'
import { isSessionValid, useAuth } from '../store/auth'
import { useQuotes } from '../store/quotes'
import { useSettings } from '../store/settings'
import { AddHoldingModal } from './AddHoldingModal'
import { BottomTabs } from './BottomTabs'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/** Live price loop. M5 replaces this with the /ws/quotes WebSocket. */
function useLiveQuotes(symbols: string[]) {
  const ensure = useQuotes((s) => s.ensure)
  const tick = useQuotes((s) => s.tick)
  const simulateWhenClosed = useSettings((s) => s.simulateWhenClosed)
  const key = symbols.join(',')
  useEffect(() => ensure(key ? key.split(",") : []), [key, ensure])
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && (simulateWhenClosed || marketStatus() === 'open')) tick()
    }, 2000)
    return () => clearInterval(t)
  }, [tick, simulateWhenClosed])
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
