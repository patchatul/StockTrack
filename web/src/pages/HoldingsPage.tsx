import { StockLists } from '../components/StockLists'
import { ErrorState } from '../components/ui'
import { usePortfolio } from '../hooks/usePortfolio'

/** Phone "Holdings" tab: My Stocks / Watchlist, full screen. */
export function HoldingsPage() {
  const { rows, isLoading, error } = usePortfolio()
  if (error) return <ErrorState error={error} />
  return (
    <div className="flex h-full flex-col gap-3 p-3 sm:p-4">
      <StockLists rows={rows} isLoading={isLoading} />
    </div>
  )
}
