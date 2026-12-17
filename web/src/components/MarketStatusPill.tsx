import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { marketStatus, type MarketStatus } from '../lib/dates'
import { useQuotes } from '../store/quotes'

const LABEL: Record<MarketStatus, string> = { open: 'Market open', pre: 'Pre-market', after: 'After hours', closed: 'Market closed' }

export function useMarketStatus() {
  const [s, setS] = useState(marketStatus())
  useEffect(() => {
    const t = setInterval(() => setS(marketStatus()), 30_000)
    return () => clearInterval(t)
  }, [])
  return s
}

export function MarketStatusPill({ className }: { className?: string }) {
  const s = useMarketStatus()
  const stream = useQuotes((q) => q.streamStatus)
  const live = s === 'open' && stream === 'live'
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full border border-line/70 px-2 py-0.5 text-[11px] font-medium text-soft', className)}>
      <span className={clsx('size-1.5 rounded-full', s === 'open' ? 'animate-pulse bg-gain' : s === 'closed' ? 'bg-muted' : 'bg-[#ffb74d]')} />
      {LABEL[s]}
      {live && <span className="font-semibold text-gain" title="Prices are streaming live">· Live</span>}
      {s === 'open' && (stream === 'reconnecting' || stream === 'connecting') && <span className="text-muted">· connecting…</span>}
    </span>
  )
}
