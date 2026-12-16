/**
 * Reads holdings, trades and dividends from the text of a Fidelity statement.
 * Fidelity's layout varies by year and account type, so every row gets a
 * confidence score and the user reviews everything before it is saved.
 */

export interface ParsedPosition {
  symbol: string
  description: string
  quantity: number
  price: number
  marketValue: number
  costBasis: number | null
  confident: boolean
}

export interface ParsedTrade {
  date: string // YYYY-MM-DD
  side: 'buy' | 'sell'
  symbol: string
  description: string
  quantity: number
  price: number
  fees: number
  amount: number
  confident: boolean
  reinvestment: boolean
}

export interface ParsedDividend {
  date: string
  symbol: string
  description: string
  amount: number
}

export interface ParsedStatement {
  broker: 'fidelity' | 'unknown'
  accountMask: string | null
  periodStart: string | null
  periodEnd: string | null
  endingValue: number | null
  positions: ParsedPosition[]
  trades: ParsedTrade[]
  dividends: ParsedDividend[]
  warnings: string[]
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const NUM = /\(?-?\$?\d[\d,]*(?:\.\d+)?\)?/g
const pad = (n: number) => String(n).padStart(2, '0')

export function parseNum(s: string): number {
  const neg = s.includes('-') || (s.startsWith('(') && s.endsWith(')'))
  const n = Number(s.replace(/[^\d.]/g, ''))
  return neg ? -n : n
}

const numbersIn = (s: string) => (s.match(NUM) ?? []).map(parseNum).filter((n) => Number.isFinite(n))
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 0.002)

function monthDate(m: string, d: string, y: string) {
  const mi = MONTHS.indexOf(m.toLowerCase())
  return mi < 0 ? null : `${y}-${pad(mi + 1)}-${pad(Number(d))}`
}

function findPeriod(text: string): { start: string | null; end: string | null } {
  const long = text.match(/([A-Z][a-z]+)\s+(\d{1,2}),?\s+(\d{4})\s*[-–]\s*([A-Z][a-z]+)\s+(\d{1,2}),?\s+(\d{4})/)
  if (long) return { start: monthDate(long[1], long[2], long[3]), end: monthDate(long[4], long[5], long[6]) }
  const short = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (short) return { start: `${short[3]}-${pad(+short[1])}-${pad(+short[2])}`, end: `${short[6]}-${pad(+short[4])}-${pad(+short[5])}` }
  return { start: null, end: null }
}

/** Only the last 4 characters are ever kept. */
function findAccountMask(text: string): string | null {
  const m = text.match(/Account\s*(?:Number|No\.?|#)?\s*:?\s*([A-Z]?\d{2,3}[- ]?\d{4,6}|[A-Z0-9]{6,12})\b/i)
  return m ? `••••${m[1].replace(/[^A-Z0-9]/gi, '').slice(-4)}` : null
}

/** Statement dates like 11/12 get their year from the statement period. */
function toISODate(md: string, periodEnd: string | null): string | null {
  const parts = md.split('/').map(Number)
  if (parts.length < 2 || !parts[0] || !parts[1]) return null
  let year = parts[2] ? (parts[2] < 100 ? 2000 + parts[2] : parts[2]) : Number((periodEnd ?? new Date().toISOString()).slice(0, 4))
  if (!parts[2] && periodEnd && parts[0] > Number(periodEnd.slice(5, 7))) year -= 1
  return `${year}-${pad(parts[0])}-${pad(parts[1])}`
}

function parsePositions(lines: string[]): ParsedPosition[] {
  const out: ParsedPosition[] = []
  for (const line of lines) {
    const m = line.match(/^(.*?)\(([A-Z][A-Z0-9.]{0,5})\)\s+(.*)$/)
    if (!m) continue
    const nums = numbersIn(m[3])
    // Find quantity × price ≈ value among consecutive numbers (works with or without a "beginning value" column).
    for (let i = 0; i + 2 < nums.length; i++) {
      const [q, p, v] = [nums[i], nums[i + 1], nums[i + 2]]
      if (q > 0 && p > 0 && close(q * p, v)) {
        const next = nums[i + 3]
        const costBasis = next !== undefined && next > 0 ? next : null
        out.push({ symbol: m[2], description: m[1].trim(), quantity: q, price: p, marketValue: v, costBasis, confident: true })
        break
      }
    }
  }
  return out
}

function symbolFor(line: string, positions: ParsedPosition[]): { symbol: string; description: string } {
  const paren = line.match(/\(([A-Z][A-Z0-9.]{0,5})\)/)
  if (paren) return { symbol: paren[1], description: '' }
  const upper = line.toUpperCase()
  // Fidelity activity often shows a CUSIP instead of a ticker: match the security name to a holding.
  for (const p of positions) {
    const words = p.description.toUpperCase().split(/\s+/).slice(0, 3).join(' ')
    if (words.length >= 4 && upper.includes(words)) return { symbol: p.symbol, description: p.description }
  }
  return { symbol: '', description: '' }
}

function parseTrades(lines: string[], positions: ParsedPosition[], periodEnd: string | null): ParsedTrade[] {
  const out: ParsedTrade[] = []
  for (const line of lines) {
    const m = line.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+(.*?)\b(You Bought|You Sold|Reinvestment|Bought|Sold)\b(.*)$/i)
    if (!m) continue
    const date = toISODate(m[1], periodEnd)
    const nums = numbersIn(m[4])
    if (!date || nums.length < 2) continue
    const action = m[3].toLowerCase()
    const side: 'buy' | 'sell' = action.includes('sold') ? 'sell' : 'buy'
    const quantity = Math.abs(nums[0])
    const price = Math.abs(nums[1])
    const amount = Math.abs(nums[nums.length - 1])
    const gross = quantity * price
    const diff = side === 'buy' ? amount - gross : gross - amount
    const fees = nums.length >= 3 && diff > 0.004 && diff < gross * 0.05 ? Math.round(diff * 100) / 100 : 0
    const { symbol, description } = symbolFor(line, positions)
    out.push({
      date, side, symbol, description: description || m[2].replace(/\b[0-9A-Z]{9}\b/, '').trim(),
      quantity, price, fees, amount,
      confident: !!symbol && quantity > 0 && (nums.length < 3 || close(gross + (side === 'buy' ? fees : -fees), amount)),
      reinvestment: action === 'reinvestment',
    })
  }
  return out
}

function parseDividends(lines: string[], positions: ParsedPosition[], periodEnd: string | null): ParsedDividend[] {
  const out: ParsedDividend[] = []
  for (const line of lines) {
    const m = line.match(/^(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+(.*?)\b(Dividend Received|Qualified Dividend|Interest Earned)\b(.*)$/i)
    if (!m) continue
    const date = toISODate(m[1], periodEnd)
    const nums = numbersIn(m[4])
    if (!date || !nums.length) continue
    out.push({ date, symbol: symbolFor(line, positions).symbol, description: m[2].replace(/\b[0-9A-Z]{9}\b/, '').trim(), amount: Math.abs(nums[nums.length - 1]) })
  }
  return out
}

export function parseStatement(lines: string[]): ParsedStatement {
  const text = lines.join('\n')
  const warnings: string[] = []
  const broker = /fidelity/i.test(text) ? 'fidelity' : 'unknown'
  if (broker === 'unknown') warnings.push("This doesn't look like a Fidelity statement. Check every row carefully.")
  const { start, end } = findPeriod(text)
  if (!end) warnings.push('Could not find the statement period. Dates may need fixing.')
  const ev = text.match(/Ending (?:Account|Portfolio|Market)?\s*Value\s*\$?([\d,]+\.\d{2})/i)
  const positions = parsePositions(lines)
  const trades = parseTrades(lines, positions, end)
  const dividends = parseDividends(lines, positions, end)
  if (!positions.length && !trades.length) warnings.push('No holdings or trades were found. You can add rows by hand below.')
  return { broker, accountMask: findAccountMask(text), periodStart: start, periodEnd: end, endingValue: ev ? parseNum(ev[1]) : null, positions, trades, dividends, warnings }
}
