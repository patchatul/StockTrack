import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type AddHoldingInput, type HoldingPatch, type TransactionInput } from '../api'

export const usePortfolios = () => useQuery({ queryKey: ['portfolios'], queryFn: api.listPortfolios })
export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: api.listCategories })
export const useHoldings = (portfolioId: string | undefined) =>
  useQuery({ queryKey: ['holdings', portfolioId], queryFn: () => api.listHoldings(portfolioId!), enabled: !!portfolioId })
// Daily closes only change once a day: refetch at most hourly.
export const useBars = (symbol: string | undefined) =>
  useQuery({ queryKey: ['bars', symbol], queryFn: () => api.getDailyBars(symbol!), enabled: !!symbol, staleTime: 60 * 60_000 })
export const useBarsMany = (symbols: string[]) =>
  useQueries({ queries: symbols.map((s) => ({ queryKey: ['bars', s], queryFn: () => api.getDailyBars(s), staleTime: 60 * 60_000 })) })
export const useIntraday = (symbol: string | undefined, enabled: boolean) =>
  useQuery({ queryKey: ['intraday', symbol], queryFn: () => api.getIntraday(symbol!), enabled: !!symbol && enabled, staleTime: 60_000, refetchInterval: 60_000 })
export const useSecuritySearch = (q: string) =>
  useQuery({ queryKey: ['search', q], queryFn: () => api.searchSecurities(q), enabled: q.trim().length > 0, staleTime: 60_000 })
export const useSecurity = (symbol: string | undefined) =>
  useQuery({ queryKey: ['security', symbol], queryFn: () => api.getSecurity(symbol!), enabled: !!symbol, staleTime: Infinity })

function useInvalidate() {
  const qc = useQueryClient()
  return (...keys: string[]) => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

export const useWatchlist = () => useQuery({ queryKey: ['watchlist'], queryFn: api.listWatchlist })

export function useWatchlistMutations() {
  const inv = useInvalidate()
  return {
    add: useMutation({ mutationFn: (symbol: string) => api.addToWatchlist(symbol), onSuccess: () => inv('watchlist') }),
    remove: useMutation({ mutationFn: (symbol: string) => api.removeFromWatchlist(symbol), onSuccess: () => inv('watchlist') }),
  }
}

export function useHoldingMutations() {
  const inv = useInvalidate()
  return {
    add: useMutation({ mutationFn: (i: AddHoldingInput) => api.addHolding(i), onSuccess: () => inv('holdings') }),
    update: useMutation({ mutationFn: ({ id, patch }: { id: string; patch: HoldingPatch }) => api.updateHolding(id, patch), onSuccess: () => inv('holdings') }),
    remove: useMutation({ mutationFn: (id: string) => api.deleteHolding(id), onSuccess: () => inv('holdings') }),
  }
}

export function useTransactionMutations() {
  const inv = useInvalidate()
  return {
    add: useMutation({ mutationFn: ({ holdingId, input }: { holdingId: string; input: TransactionInput }) => api.addTransaction(holdingId, input), onSuccess: () => inv('holdings') }),
    update: useMutation({ mutationFn: ({ id, input }: { id: string; input: TransactionInput }) => api.updateTransaction(id, input), onSuccess: () => inv('holdings') }),
    remove: useMutation({ mutationFn: (id: string) => api.deleteTransaction(id), onSuccess: () => inv('holdings') }),
  }
}

export function useCategoryMutations() {
  const inv = useInvalidate()
  return {
    create: useMutation({ mutationFn: ({ name, color }: { name: string; color: string }) => api.createCategory(name, color), onSuccess: () => inv('categories') }),
    update: useMutation({ mutationFn: ({ id, patch }: { id: string; patch: { name?: string; color?: string } }) => api.updateCategory(id, patch), onSuccess: () => inv('categories') }),
    remove: useMutation({ mutationFn: (id: string) => api.deleteCategory(id), onSuccess: () => inv('categories', 'holdings') }),
  }
}

export function usePortfolioMutations() {
  const inv = useInvalidate()
  return {
    create: useMutation({ mutationFn: (name: string) => api.createPortfolio(name), onSuccess: () => inv('portfolios') }),
    rename: useMutation({ mutationFn: ({ id, name }: { id: string; name: string }) => api.renamePortfolio(id, name), onSuccess: () => inv('portfolios') }),
    remove: useMutation({ mutationFn: (id: string) => api.deletePortfolio(id), onSuccess: () => inv('portfolios', 'holdings') }),
  }
}
