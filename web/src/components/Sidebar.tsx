import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useSettings } from '../store/settings'
import type { HoldingRowData } from '../hooks/usePortfolio'
import { HoldingsList } from './HoldingsList'

export function Sidebar({ rows, isLoading }: { rows: HoldingRowData[]; isLoading: boolean }) {
  const collapsed = useSettings((s) => s.sidebarCollapsed)
  const set = useSettings((s) => s.set)
  return (
    <aside className="relative hidden shrink-0 border-r border-line bg-page lg:flex" style={{ width: collapsed ? 16 : 300, transition: 'width 0.3s' }}>
      <button
        onClick={() => set({ sidebarCollapsed: !collapsed })}
        aria-label={collapsed ? 'Expand My Stocks' : 'Collapse My Stocks'}
        className="absolute -right-3 top-4 z-20 flex size-6 items-center justify-center rounded-full border border-line bg-page text-soft hover:text-white"
      >
        {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>
      <div className={clsx('flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-3', collapsed && 'invisible')}>
        <div className="flex items-center px-1">
          <span className="whitespace-nowrap text-sm font-bold tracking-wide text-white">My Stocks</span>
         
          <span className="text-sm font-bold text-white"> ({rows.length})</span>
        </div>
        <HoldingsList rows={rows} isLoading={isLoading} />
      </div>
    </aside>
  )
}
