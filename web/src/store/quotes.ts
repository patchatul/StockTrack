import { create } from 'zustand'
import type { Quote } from '../types'
import { api, usingMockData } from '../api'
import { initialQuote, nextTick } from '../mock/marketSim'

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
}))
