import clsx from 'clsx'
import { Link } from 'react-router'
import { useCategories } from '../hooks/queries'

export function CategoryPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const cats = useCategories().data ?? []
  if (!cats.length)
    return (
      <p className="text-xs text-muted">
        No categories yet. <Link to="/settings" className="text-white underline">Create one in Settings</Link>.
      </p>
    )
  return (
    <div className="flex flex-wrap gap-1.5">
      {cats.map((c) => {
        const on = value.includes(c.id)
        return (
          <button
            type="button"
            key={c.id}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}
            className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-gain bg-[#003d0a] text-white' : 'border-line text-muted hover:text-white')}
          >
            <span className="size-2 rounded-full" style={{ background: c.color }} />
            {c.name}
          </button>
        )
      })}
    </div>
  )
}
