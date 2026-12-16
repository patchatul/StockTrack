import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import clsx from 'clsx'
import { X } from 'lucide-react'
import type { AssetType, Tag } from '../types'
import { TAG_LABEL, TYPE_LABEL } from '../types'
import { fmtMoney, fmtPct } from '../lib/format'
import { useSettings } from '../store/settings'

/** Boxes are near-black green; pass `chart` for chart boxes, which keep the lighter green. */
export function Card({ className, children, chart }: { className?: string; children: ReactNode; chart?: boolean }) {
  return <section className={clsx('rounded-2xl border border-line/60 p-4', chart ? 'bg-surface' : 'bg-deep', className)}>{children}</section>
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx('text-[11px] font-semibold uppercase tracking-widest text-muted', className)}>{children}</p>
}

type Variant = 'primary' | 'ghost' | 'outline' | 'danger'
export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...p}
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gain disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-primary text-white hover:bg-primary-hover',
        variant === 'ghost' && 'text-soft hover:bg-card hover:text-white',
        variant === 'outline' && 'border border-line text-soft hover:bg-card hover:text-white',
        variant === 'danger' && 'bg-loss-bg text-loss hover:bg-[#5a0000]',
        className,
      )}
    />
  )
}

export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...p}
      className={clsx(
        'inline-flex size-8 items-center justify-center rounded-lg text-soft transition-colors hover:bg-card hover:text-white',
        'focus-visible:outline-2 focus-visible:outline-gain',
        className,
      )}
    />
  )
}

export const inputClass =
  'w-full rounded-lg border border-line bg-page px-3 py-2 text-sm text-white placeholder:text-muted/70 focus:border-gain focus:outline-none aria-[invalid=true]:border-loss'

export function Field({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {error ? <p className="text-xs text-loss">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

export function TextInput({ invalid, ...p }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...p} aria-invalid={invalid || undefined} className={clsx(inputClass, p.className)} />
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; className?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg border border-line bg-page p-1">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors',
            value === o.value ? (o.className ?? 'bg-primary text-white') : 'text-muted hover:text-white',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

const TAG_STYLE: Record<Tag, string> = {
  buy: 'bg-[#003d0a] text-gain border-[#00881a]',
  hold: 'bg-[#0d2a3a] text-[#4fc3f7] border-[#1f5f80]',
  sell: 'bg-loss-bg text-loss border-[#7a1a1a]',
}
export function TagBadge({ tag, className }: { tag: Tag; className?: string }) {
  return <span className={clsx('rounded border px-1.5 py-px text-[10px] font-bold uppercase tracking-wider', TAG_STYLE[tag], className)}>{TAG_LABEL[tag]}</span>
}

export function TypeBadge({ type }: { type: AssetType }) {
  return <span className="rounded border border-line/70 px-1.5 py-px text-[10px] font-semibold text-soft">{TYPE_LABEL[type]}</span>
}

export function CategoryChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[10px] font-medium text-soft">
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      {name}
    </span>
  )
}

export function Money({ value, signed, compact, className }: { value: number; signed?: boolean; compact?: boolean; className?: string }) {
  const hidden = useSettings((s) => s.privacyMode)
  return <span className={clsx('tnum', className)}>{hidden ? '$•••••' : fmtMoney(value, { signed, compact })}</span>
}

/** Colored gain/loss with an arrow, so meaning never relies on color alone. */
export function PnL({ value, pct, className, money = true }: { value: number; pct?: number; className?: string; money?: boolean }) {
  const up = value >= 0
  return (
    <span className={clsx('tnum inline-flex flex-wrap items-center gap-x-1', up ? 'text-gain' : 'text-loss', className)}>
      <span aria-hidden>{up ? '▲' : '▼'}</span>
      {money && <Money value={value} signed />}
      {pct !== undefined && <span className={money ? 'opacity-80' : ''}>{money ? `(${fmtPct(pct)})` : fmtPct(pct)}</span>}
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-lg bg-card', className)} />
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="mb-1 text-muted">{icon}</div>}
      <p className="font-semibold text-white">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ErrorState({ error }: { error: unknown }) {
  return (
    <div role="alert" className="m-4 rounded-xl border border-[#7a1a1a] bg-[#1a0000] p-4 text-sm text-loss">
      Something went wrong: {error instanceof Error ? error.message : String(error)}
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
        if (!f.length) return
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    setTimeout(() => {
      const el = panel.current
      if (!el || el.contains(document.activeElement)) return
      ;(el.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea') ?? el.querySelector<HTMLElement>('button'))?.focus()
    }, 0)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx('max-h-[calc(100dvh-2rem)] w-full overflow-y-auto overscroll-contain rounded-2xl border border-line bg-deep p-5 shadow-2xl', wide ? 'sm:max-w-xl' : 'sm:max-w-md')}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold text-white">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onCancel, busy }: { open: boolean; title: string; body: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <div className="text-sm text-soft">{body}</div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

/** Price that flashes green/red for 600 ms when it changes. */
export function LivePrice({ value, className }: { value: number; className?: string }) {
  const prev = useRef(value)
  const [flash, setFlash] = useState<'' | 'flash-up' | 'flash-down'>('')
  useEffect(() => {
    if (value === prev.current) return
    setFlash(value > prev.current ? 'flash-up' : 'flash-down')
    prev.current = value
    const t = setTimeout(() => setFlash(''), 600)
    return () => clearTimeout(t)
  }, [value])
  return <Money value={value} className={clsx('rounded px-0.5', flash, className)} />
}
