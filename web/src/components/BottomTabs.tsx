import { NavLink } from 'react-router'
import clsx from 'clsx'
import { FileUp, LayoutDashboard, List, Plus, Settings } from 'lucide-react'
import { useUi } from '../store/settings'

const tab = ({ isActive }: { isActive: boolean }) =>
  clsx('flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[10px] font-medium', isActive ? 'text-gain' : 'text-muted')

/** Phone navigation (SPEC §4.3): replaces the sidebar below the lg breakpoint. */
export function BottomTabs() {
  const openAdd = useUi((s) => s.openAdd)
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex items-end border-t border-line/60 bg-surface/95 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <NavLink to="/" end className={tab}>
        <LayoutDashboard size={20} /> Portfolio
      </NavLink>
      <NavLink to="/holdings" className={tab}>
        <List size={20} /> Holdings
      </NavLink>
      <button onClick={() => openAdd()} className="flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-medium text-muted" aria-label="Add stock">
        <span className="-mt-5 flex size-12 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-black/50">
          <Plus size={22} />
        </span>
        Add
      </button>
      <NavLink to="/import" className={tab}>
        <FileUp size={20} /> Import
      </NavLink>
      <NavLink to="/settings" className={tab}>
        <Settings size={20} /> Settings
      </NavLink>
    </nav>
  )
}
