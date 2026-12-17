import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type SortKey =
  | 'top-gainer' | 'top-loser' | 'oldest' | 'newest' | 'self-priority'
  | 'tag-buy' | 'tag-hold' | 'tag-sell'
  | 'type-etf' | 'type-stock' | 'type-mutual'

interface SettingsState {
  portfolioId: string | null
  sidebarCollapsed: boolean
  sortKey: SortKey
  categoryFilter: string | null
  privacyMode: boolean
  simulateWhenClosed: boolean
  /** Stream live prices over WebSocket while the market is open */
  liveStreaming: boolean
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
