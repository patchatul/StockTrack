import { useEffect, useId, useState } from 'react'
import clsx from 'clsx'
import type { Security } from '../types'
import { TYPE_LABEL } from '../types'
import { useSecuritySearch } from '../hooks/queries'
import { inputClass } from './ui'

/** Ticker autocomplete limited to US securities (SPEC §5.2). */
export function SymbolSearch({ id, value, onSelect, invalid, autoFocus }: { id: string; value: Security | null; onSelect: (s: Security | null) => void; invalid?: boolean; autoFocus?: boolean }) {
  const [text, setText] = useState(value?.symbol ?? '')
  const [debounced, setDebounced] = useState(text)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listId = useId()
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 150)
    return () => clearTimeout(t)
  }, [text])
  useEffect(() => setText(value?.symbol ?? ''), [value?.symbol])
  const results = useSecuritySearch(debounced).data ?? []
  const pick = (s: Security) => {
    onSelect(s)
    setText(s.symbol)
    setOpen(false)
  }
  return (
    <div className="relative">
      <input
        id={id}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoFocus={autoFocus}
        autoComplete="off"
        placeholder="e.g. AAPL or Apple"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          setActive(0)
          if (value) onSelect(null)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!results.length) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(results.length - 1, a + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(0, a - 1))
          } else if (e.key === 'Enter' && open) {
            e.preventDefault()
            pick(results[active])
          }
        }}
        className={clsx(inputClass, 'uppercase placeholder:normal-case')}
      />
      {open && results.length > 0 && !value && (
        <ul id={listId} role="listbox" className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-2xl">
          {results.map((s, i) => (
            <li
              key={s.symbol}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(s)
              }}
              onMouseEnter={() => setActive(i)}
              className={clsx('flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm', i === active ? 'bg-card text-white' : 'text-soft')}
            >
              <span className="min-w-0">
                <span className="font-bold text-white">{s.symbol}</span> <span className="truncate text-muted">{s.name}</span>
              </span>
              <span className="shrink-0 text-[10px] text-muted">{TYPE_LABEL[s.assetType]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
