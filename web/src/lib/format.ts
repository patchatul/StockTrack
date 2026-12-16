const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 })
const num = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })

export function fmtMoney(v: number, opts: { signed?: boolean; compact?: boolean } = {}): string {
  const s = (opts.compact && Math.abs(v) >= 100_000 ? usdCompact : usd).format(Math.abs(v))
  if (v < 0 && Math.abs(v) >= 0.005) return `-${s}`
  if (opts.signed && v >= 0.005) return `+${s}`
  return s
}

export function fmtPct(v: number, opts: { signed?: boolean } = { signed: true }): string {
  if (!Number.isFinite(v)) return '—'
  const s = `${Math.abs(v * 100).toFixed(2)}%`
  if (v < 0 && Math.abs(v) >= 0.00005) return `-${s}`
  if (opts.signed && v >= 0.00005) return `+${s}`
  return s
}

export const fmtShares = (v: number) => num.format(v)

export function initials(email: string): string {
  const name = email.split('@')[0] ?? ''
  const parts = name.split(/[._-]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase()
}
