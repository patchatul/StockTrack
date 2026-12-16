const pad = (n: number) => String(n).padStart(2, '0')

export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const todayISO = () => toISO(new Date())

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export const isWeekday = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6

/** Weekdays between start and end inclusive (US holidays ignored in mock data). */
export function tradingDays(startISO: string, endISO: string): string[] {
  const out: string[] = []
  const d = parseISO(startISO)
  const end = parseISO(endISO)
  while (d <= end) {
    if (isWeekday(d)) out.push(toISO(d))
    d.setDate(d.getDate() + 1)
  }
  return out
}

/** Last weekday strictly before the given date. */
export function lastTradingDayBefore(iso: string): string {
  let d = addDays(iso, -1)
  while (!isWeekday(parseISO(d))) d = addDays(d, -1)
  return d
}

export type MarketStatus = 'open' | 'pre' | 'after' | 'closed'

/** US market status from New York time (holidays not handled yet). */
export function marketStatus(now = new Date()): MarketStatus {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const wd = get('weekday')
  if (wd === 'Sat' || wd === 'Sun') return 'closed'
  const mins = Number(get('hour')) * 60 + Number(get('minute'))
  if (mins >= 570 && mins < 960) return 'open'
  if (mins >= 240 && mins < 570) return 'pre'
  if (mins >= 960 && mins < 1200) return 'after'
  return 'closed'
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) {
  return parseISO(iso).toLocaleDateString('en-US', opts)
}

export type PortfolioRange = '1W' | '1M' | '3M' | 'YTD' | 'ALL'
export type TickerRange = '1D' | '1W' | '1M' | '3M' | '1Y' | 'ALL'

/** First date (inclusive) for a range, or null for ALL. */
export function rangeStart(range: PortfolioRange | TickerRange, today = todayISO()): string | null {
  const d = parseISO(today)
  switch (range) {
    case '1D':
      return today
    case '1W':
      d.setDate(d.getDate() - 7)
      break
    case '1M':
      d.setMonth(d.getMonth() - 1)
      break
    case '3M':
      d.setMonth(d.getMonth() - 3)
      break
    case '1Y':
      d.setFullYear(d.getFullYear() - 1)
      break
    case 'YTD':
      return `${d.getFullYear()}-01-01`
    case 'ALL':
      return null
  }
  return toISO(d)
}
