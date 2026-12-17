import { describe, expect, it } from 'vitest'
import type { Transaction } from '../types'
import { computePosition, findOversell, performanceSeries, portfolioSeries, withQuote } from './positions'

let n = 0
const t = (side: 'buy' | 'sell', tradeDate: string, shares: number, price: number, fees = 0): Transaction => ({
  id: `t${++n}`, holdingId: 'h', side, tradeDate, shares, price, fees, note: '', isOpeningBalance: false, createdAt: `2020-01-01T00:00:0${n % 10}Z`,
})

describe('computePosition (average cost)', () => {
  it('averages buys and includes fees in cost', () => {
    const p = computePosition([t('buy', '2024-01-02', 10, 100, 5), t('buy', '2024-02-01', 10, 120)])
    expect(p.shares).toBe(20)
    expect(p.costBasis).toBeCloseTo(2205)
    expect(p.avgCost).toBeCloseTo(110.25)
  })

  it('sells realize P&L without changing avg cost', () => {
    const p = computePosition([t('buy', '2024-01-02', 10, 100), t('sell', '2024-03-01', 4, 150, 1)])
    expect(p.shares).toBe(6)
    expect(p.avgCost).toBeCloseTo(100)
    expect(p.realized).toBeCloseTo(4 * 50 - 1)
    expect(p.costBasis).toBeCloseTo(600)
  })

  it('applies trades in date order regardless of input order', () => {
    const p = computePosition([t('sell', '2024-03-01', 5, 50), t('buy', '2024-01-02', 5, 40)])
    expect(p.shares).toBe(0)
    expect(p.realized).toBeCloseTo(50)
    expect(p.costBasis).toBe(0)
  })

  it('respects upTo', () => {
    const p = computePosition([t('buy', '2024-01-02', 5, 40), t('buy', '2024-05-02', 5, 60)], '2024-02-01')
    expect(p.shares).toBe(5)
  })
})

describe('findOversell', () => {
  it('flags a sell larger than holdings at that date', () => {
    expect(findOversell([t('buy', '2024-02-01', 5, 10), t('sell', '2024-01-15', 3, 10)])).toBe('2024-01-15')
    expect(findOversell([t('buy', '2024-01-01', 5, 10), t('sell', '2024-01-15', 5, 10)])).toBeNull()
  })
  it('treats same-day buy then sell as valid', () => {
    expect(findOversell([t('sell', '2024-01-01', 5, 11), t('buy', '2024-01-01', 5, 10)])).toBeNull()
  })
})

describe('withQuote', () => {
  it('computes market value, unrealized and day change', () => {
    const m = withQuote(computePosition([t('buy', '2024-01-02', 10, 100)]), { price: 110, prevClose: 105 })
    expect(m.marketValue).toBe(1100)
    expect(m.unrealized).toBeCloseTo(100)
    expect(m.unrealizedPct).toBeCloseTo(0.1)
    expect(m.dayChange).toBeCloseTo(50)
    expect(m.dayChangePct).toBeCloseTo(110 / 105 - 1)
  })
})

describe('performanceSeries', () => {
  const bars = [
    { date: '2024-01-01', close: 100 },
    { date: '2024-01-02', close: 110 },
    { date: '2024-01-03', close: 120 },
  ]
  it('market and my perf start at 0 and track since first buy', () => {
    const { points, events } = performanceSeries([t('buy', '2024-01-01', 1, 100)], bars)
    expect(points.map((p) => p.market)).toEqual([0, expect.closeTo(0.1), expect.closeTo(0.2)])
    expect(points[2].myPerf).toBeCloseTo(0.2)
    expect(events).toHaveLength(1)
  })
  it('a well-timed sell beats the market', () => {
    const { points } = performanceSeries([t('buy', '2024-01-01', 2, 100), t('sell', '2024-01-02', 1, 110)], [...bars.slice(0, 2), { date: '2024-01-03', close: 90 }])
    // value 90 + proceeds 110 - cost 200 = 0 → 0%; market = -10%
    expect(points[2].myPerf).toBeCloseTo(0)
    expect(points[2].market).toBeCloseTo(-0.1)
  })
})

describe('portfolioSeries', () => {
  it('sums value and P&L across holdings and adds a live point for today', () => {
    const s = portfolioSeries(
      [
        { txns: [t('buy', '2024-01-01', 1, 100)], bars: [{ date: '2024-01-01', close: 100 }, { date: '2024-01-02', close: 110 }], livePrice: 120 },
        { txns: [t('buy', '2024-01-02', 2, 50)], bars: [{ date: '2024-01-01', close: 50 }, { date: '2024-01-02', close: 50 }], livePrice: 55 },
      ],
      '2024-01-03',
    )
    expect(s.map((p) => p.date)).toEqual(['2024-01-01', '2024-01-02', '2024-01-03'])
    expect(s[1].value).toBeCloseTo(210)
    expect(s[2].pnl).toBeCloseTo(20 + 10)
  })
})

import { benchmarkSeries } from './positions'

describe('benchmarkSeries (same cash into the benchmark)', () => {
  const bench = [
    { date: '2024-01-01', close: 100 },
    { date: '2024-01-02', close: 110 },
    { date: '2024-01-03', close: 121 },
  ]
  const dates = ['2024-01-01', '2024-01-02', '2024-01-03']

  it('invests each buy at that day’s benchmark close', () => {
    const s = benchmarkSeries([t('buy', '2024-01-01', 10, 50)], bench, dates) // $500 → 5 units
    expect(s.map((p) => p.value)).toEqual([500, 550, expect.closeTo(605)])
    expect(s[2].pnl).toBeCloseTo(105)
  })

  it('takes sells back out of the benchmark and counts them as returned cash', () => {
    const s = benchmarkSeries([t('buy', '2024-01-01', 10, 50), t('sell', '2024-01-02', 5, 66)], bench, dates)
    // day 2: 5 units = $550, withdraw $330 → 2 units left; day 3: 2 × 121 = 242
    expect(s[2].value).toBeCloseTo(242)
    expect(s[2].pnl).toBeCloseTo(242 + 330 - 500)
  })

  it('never withdraws more than the benchmark holds', () => {
    const s = benchmarkSeries([t('buy', '2024-01-01', 1, 100), t('sell', '2024-01-02', 1, 500)], bench, dates)
    expect(s[1].value).toBeCloseTo(0)
    expect(s[1].pnl).toBeCloseTo(110 - 100)
  })

  it('uses a live price for today', () => {
    const s = benchmarkSeries([t('buy', '2024-01-01', 1, 100)], bench, [...dates, '2024-01-04'], { date: '2024-01-04', price: 130 })
    expect(s[3].value).toBeCloseTo(130)
  })
})
