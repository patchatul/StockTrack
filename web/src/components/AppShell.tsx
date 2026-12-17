import { useEffect, useMemo, useRef } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { usingMockData } from '../api'
import { usePortfolio } from '../hooks/usePortfolio'
import { marketStatus } from '../lib/dates'
import { isSessionValid, useAuth } from '../store/auth'
import { useQuotes } from '../store/quotes'
import { useSettings } from '../store/settings'
import { useServer } from '../store/server'
import { QuoteStream } from '../lib/quoteStream'
import { useMarketStatus } from './MarketStatusPill'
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

/**
 * Live streaming (M5): while the market is open and the setting is on, prices arrive
 * over a WebSocket within about a second. Polling above stays on as a safety net.
 */
function useQuoteStream(enabled: boolean) {
  const status = useMarketStatus()
  const liveStreaming = useSettings((s) => s.liveStreaming)
  const symbols = useQuotes((s) => Object.keys(s.quotes).filter((k) => s.quotes[k].live).sort().join(','))
  const stream = useRef<QuoteStream | null>(null)
  const on = enabled && !usingMockData && liveStreaming && status === 'open'
  useEffect(() => {
    if (!on) return
    const s = new QuoteStream(useQuotes.getState().applyTicks, useQuotes.getState().setStreamStatus)
    stream.current = s
    s.start()
    return () => {
      s.stop()
      stream.current = null
    }
  }, [on])
  useEffect(() => {
    stream.current?.setSymbols(symbols ? symbols.split(',') : [])
  }, [symbols, on])
}

function WakingBanner() {
  const waking = useServer((s) => s.waking)
  if (!waking) return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-line bg-deep px-3 py-1.5 text-xs text-soft">
      <span className="size-1.5 animate-pulse rounded-full bg-[#ffb74d]" />
      Waking up the server… Free hosting sleeps when idle, so this can take up to a minute.
    </div>
  )
}

export function AppShell() {
  const user = useAuth((s) => s.user)
  const ready = useAuth((s) => s.ready)
  const loc = useLocation()
  const { rows, totals, portfolio, portfolios, isLoading } = usePortfolio()
  const symbols = useMemo(() => rows.map((r) => r.holding.symbol), [rows])
  useLiveQuotes(symbols)
  useQuoteStream(isSessionValid(user))

  if (!ready) return <div className="flex h-dvh items-center justify-center text-sm text-muted">Loading…</div>
  if (!isSessionValid(user)) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return (
    <div className="flex h-dvh flex-col">
      <TopBar totals={totals} portfolio={portfolio} portfolios={portfolios} />
      <WakingBanner />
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
