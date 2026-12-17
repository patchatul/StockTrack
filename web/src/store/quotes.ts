import { create } from 'zustand'
import type { Quote } from '../types'
import { api, usingMockData } from '../api'
import { initialQuote, nextTick } from '../mock/marketSim'
import type { StreamStatus, Tick } from '../lib/quoteStream'

/**
 * Latest price per symbol.
 * - Backend mode: real quotes from /market/quotes, refreshed by polling (WebSocket in M5).
 * - Demo mode: simulated prices.
 */
interface QuoteState {
  quotes: Record<string, Quote>
  /** Make sure these symbols have a quote (fetches the missing ones). */
  ensure: (symbols: string[]) => void
  /** Re-fetch quotes for every symbol we're tracking. */
  refresh: () => Promise<void>
  /** Demo mode only: move simulated prices. */
  tick: () => void
  /** Live trades from the WebSocket stream (price only; previous close stays). */
  applyTicks: (ticks: Tick[]) => void
  streamStatus: StreamStatus
  setStreamStatus: (s: StreamStatus) => void
}

const pending = new Set<string>()

async function fetchQuotes(symbols: string[]): Promise<Quote[]> {
  if (!symbols.length) return []
  try {
    return await api.getQuotes(symbols)
  } catch {
    return [] // keep the last known prices if the server is briefly unavailable
  }
}

export const useQuotes = create<QuoteState>()((set, get) => ({
  quotes: {},
  ensure: (symbols) => {
    const missing = symbols.filter((s) => s && !get().quotes[s] && !pending.has(s))
    if (!missing.length) return
    if (usingMockData) {
      const next = { ...get().quotes }
      for (const s of missing) next[s] = initialQuote(s)
      return set({ quotes: next })
    }
    missing.forEach((s) => pending.add(s))
    fetchQuotes(missing).then((qs) => {
      missing.forEach((s) => pending.delete(s))
      if (qs.length) set({ quotes: { ...get().quotes, ...Object.fromEntries(qs.map((q) => [q.symbol, q])) } })
    })
  },
  refresh: async () => {
    if (usingMockData) return
    const qs = await fetchQuotes(Object.keys(get().quotes))
    if (qs.length) set({ quotes: { ...get().quotes, ...Object.fromEntries(qs.map((q) => [q.symbol, q])) } })
  },
  tick: () => {
    if (!usingMockData) return
    const next: Record<string, Quote> = {}
    for (const [s, q] of Object.entries(get().quotes)) next[s] = q.live && Math.random() < 0.45 ? nextTick(q) : q
    set({ quotes: next })
  },
  applyTicks: (ticks) => {
    const cur = get().quotes
    let changed = false
    const next = { ...cur }
    for (const t of ticks) {
      const q = cur[t.symbol]
      if (q && t.price > 0 && t.ts >= (q.ts ?? 0) - 60_000 && t.price !== q.price) {
        next[t.symbol] = { ...q, price: t.price, ts: t.ts }
        changed = true
      }
    }
    if (changed) set({ quotes: next })
  },
  streamStatus: 'off',
  setStreamStatus: (s) => set({ streamStatus: s }),
}))
