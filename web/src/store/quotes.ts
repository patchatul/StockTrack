import { create } from 'zustand'
import type { Quote } from '../types'
import { initialQuote, nextTick } from '../mock/marketSim'

/**
 * Latest price per symbol. Today the prices come from the simulator; in M5 this
 * store is fed by the FastAPI WebSocket (/ws/quotes) with the same shape.
 */
interface QuoteState {
  quotes: Record<string, Quote>
  ensure: (symbols: string[]) => void
  tick: () => void
}

export const useQuotes = create<QuoteState>()((set, get) => ({
  quotes: {},
  ensure: (symbols) => {
    const missing = symbols.filter((s) => !get().quotes[s])
    if (!missing.length) return
    const next = { ...get().quotes }
    for (const s of missing) next[s] = initialQuote(s)
    set({ quotes: next })
  },
  tick: () => {
    const next: Record<string, Quote> = {}
    for (const [s, q] of Object.entries(get().quotes)) next[s] = q.live && Math.random() < 0.45 ? nextTick(q) : q
    set({ quotes: next })
  },
}))
