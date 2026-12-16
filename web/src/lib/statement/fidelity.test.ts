import { describe, expect, it } from 'vitest'
import { parseNum, parseStatement } from './fidelity'

const LINES = [
  'Fidelity INVESTMENTS',
  'INVESTMENT REPORT November 1, 2026 - November 30, 2026',
  'Account Number: Z12-345678 JANE DOE - INDIVIDUAL',
  'Ending Account Value $16,919.91',
  'Holdings',
  'Description Beginning Market Value Quantity Price Per Unit Ending Market Value Total Cost Basis Unrealized Gain/Loss',
  'APPLE INC (AAPL) $4,600.00 25.000 $189.30 $4,732.50 $4,137.50 $595.00',
  'ALPHABET INC CAP STK CL A (GOOGL) unavailable 6.000 $178.20 $1,069.20 $1,020.00 $49.20',
  'FIDELITY GOVERNMENT MONEY MARKET (SPAXX) $500.00 812.450 $1.0000 $812.45 not applicable',
  'Securities Bought & Sold',
  '11/12 ALPHABET INC CAP STK CL A 02079K305 You Bought 4.000 $170.00000 -$680.00',
  '11/20 ALPHABET INC CAP STK CL A 02079K305 You Bought 2.000 $170.00000 -$344.95',
  '11/25 APPLE INC (AAPL) You Sold -5.000 $190.00 $949.90',
  '11/14 APPLE INC 037833100 Dividend Received - - $6.25',
]

describe('parseStatement (Fidelity)', () => {
  const s = parseStatement(LINES)
  it('reads the header and masks the account number', () => {
    expect(s.broker).toBe('fidelity')
    expect(s.periodStart).toBe('2026-11-01')
    expect(s.periodEnd).toBe('2026-11-30')
    expect(s.accountMask).toBe('••••5678')
    expect(JSON.stringify(s)).not.toContain('345678')
    expect(s.endingValue).toBeCloseTo(16919.91)
  })
  it('reads holdings with or without a beginning-value column', () => {
    expect(s.positions.map((p) => [p.symbol, p.quantity, p.price, p.costBasis])).toEqual([
      ['AAPL', 25, 189.3, 4137.5],
      ['GOOGL', 6, 178.2, 1020],
      ['SPAXX', 812.45, 1, null],
    ])
  })
  it('reads trades, maps CUSIP rows to tickers by name, and works out fees', () => {
    expect(s.trades.map((t) => [t.date, t.side, t.symbol, t.quantity, t.price, t.fees])).toEqual([
      ['2026-11-12', 'buy', 'GOOGL', 4, 170, 0],
      ['2026-11-20', 'buy', 'GOOGL', 2, 170, 4.95],
      ['2026-11-25', 'sell', 'AAPL', 5, 190, 0.1],
    ])
    expect(s.trades.every((t) => t.confident)).toBe(true)
  })
  it('reads dividends', () => {
    expect(s.dividends).toEqual([{ date: '2026-11-14', symbol: 'AAPL', description: 'APPLE INC', amount: 6.25 }])
  })
  it('warns when nothing is found', () => {
    expect(parseStatement(['hello world 123']).warnings.length).toBeGreaterThan(0)
  })
  it('parses money formats', () => {
    expect(parseNum('-$1,234.50')).toBe(-1234.5)
    expect(parseNum('($12.00)')).toBe(-12)
  })
})
