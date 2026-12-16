import { describe, expect, it } from 'vitest'
import type { HoldingRowData } from '../hooks/usePortfolio'
import { sortAndFilter } from './sortFilter'

const row = (symbol: string, unrealized: number, marketValue: number, tag: 'buy' | 'hold' | 'sell', type: 'stock' | 'etf' | 'mutual_fund', first: string, cats: string[] = []) =>
  ({
    holding: { symbol, tag, categoryIds: cats, createdAt: first, security: { symbol, name: `${symbol} Inc`, assetType: type } },
    m: { unrealized, marketValue, firstTradeDate: first },
  }) as unknown as HoldingRowData

const rows = [
  row('AAA', 50, 1000, 'hold', 'stock', '2023-01-01', ['c1']),
  row('BBB', -20, 3000, 'sell', 'etf', '2022-01-01'),
  row('CCC', 300, 500, 'buy', 'mutual_fund', '2024-01-01', ['c1']),
]
const syms = (r: HoldingRowData[]) => r.map((x) => x.holding.symbol)

describe('sortAndFilter', () => {
  it('sorts like the prototype', () => {
    expect(syms(sortAndFilter(rows, 'top-gainer', null))).toEqual(['CCC', 'AAA', 'BBB'])
    expect(syms(sortAndFilter(rows, 'top-loser', null))).toEqual(['BBB', 'AAA', 'CCC'])
    expect(syms(sortAndFilter(rows, 'oldest', null))).toEqual(['BBB', 'AAA', 'CCC'])
    expect(syms(sortAndFilter(rows, 'newest', null))).toEqual(['CCC', 'AAA', 'BBB'])
    expect(syms(sortAndFilter(rows, 'self-priority', null))).toEqual(['BBB', 'AAA', 'CCC'])
  })
  it('puts a tag or type first', () => {
    expect(syms(sortAndFilter(rows, 'tag-buy', null))[0]).toBe('CCC')
    expect(syms(sortAndFilter(rows, 'type-etf', null))[0]).toBe('BBB')
  })
  it('filters by category and search', () => {
    expect(syms(sortAndFilter(rows, 'self-priority', 'c1'))).toEqual(['AAA', 'CCC'])
    expect(syms(sortAndFilter(rows, 'self-priority', null, 'bb'))).toEqual(['BBB'])
  })
})
