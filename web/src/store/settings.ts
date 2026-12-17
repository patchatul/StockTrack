import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type SortKey =
  | 'top-gainer' | 'top-loser' | 'oldest' | 'newest' | 'self-priority'
  | 'tag-buy' | 'tag-hold' | 'tag-sell'
  | 'type-etf' | 'type-stock' | 'type-mutual'

export type Benchmark = 'none' | 'SPY' | 'QQQ' | 'VTI'
export const BENCHMARKS: { value: Benchmark; label: string }[] = [
  { value: 'none', label: 'No comparison' },
  { value: 'SPY', label: 'S&P 500 (SPY)' },
  { value: 'QQQ', label: 'Nasdaq-100 (QQQ)' },
  { value: 'VTI', label: 'Total US market (VTI)' },
]

interface SettingsState {
  portfolioId: string | null
  sidebarCollapsed: boolean
  sortKey: SortKey
  categoryFilter: string | null
  privacyMode: boolean
  simulateWhenClosed: boolean
  /** Stream live prices over WebSocket while the market is open */
  liveStreaming: boolean
  /** Benchmark line on the Portfolio P&L chart */
  benchmark: Benchmark
  /** Sidebar list: your holdings or your watchlist */
  listTab: 'stocks' | 'watchlist'
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      portfolioId: null,
      sidebarCollapsed: false,
      sortKey: 'self-priority',
      categoryFilter: null,
      privacyMode: false,
      simulateWhenClosed: true,
      liveStreaming: true,
      benchmark: 'SPY',
      listTab: 'stocks',
      set: (patch) => set(patch),
    }),
    { name: 'stocktrack:settings' },
  ),
)

/** Short-lived UI state (not persisted). */
interface UiState {
  addOpen: boolean
  addSymbol: string
  openAdd: (symbol?: string) => void
  closeAdd: () => void
}
export const useUi = create<UiState>()((set) => ({
  addOpen: false,
  addSymbol: '',
  openAdd: (symbol = '') => set({ addOpen: true, addSymbol: symbol }),
  closeAdd: () => set({ addOpen: false, addSymbol: '' }),
}))
