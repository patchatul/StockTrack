import { HoldingsList } from '../components/HoldingsList'
import { ErrorState } from '../components/ui'
import { usePortfolio } from '../hooks/usePortfolio'

/** Phone "Holdings" tab: the sidebar list, full screen. */
export function HoldingsPage() {
  const { rows, isLoading, error } = usePortfolio()
  if (error) return <ErrorState error={error} />
  return (
    <div className="flex h-full flex-col gap-3 p-3 sm:p-4">
      <h1 className="text-lg font-bold text-white">
        My Stocks <span className="text-sm font-normal text-muted">{rows.length}</span>
      </h1>
      <HoldingsList rows={rows} isLoading={isLoading} />
    </div>
  )
}
