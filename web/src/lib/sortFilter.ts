import type { SortKey } from '../store/settings'
import type { HoldingRowData } from '../hooks/usePortfolio'

export const SORT_OPTIONS: { group: string; items: { key: SortKey; label: string }[] }[] = [
  {
    group: 'Sort',
    items: [
      { key: 'top-gainer', label: 'Top Gainer' },
      { key: 'top-loser', label: 'Top Loser' },
      { key: 'oldest', label: 'Oldest' },
      { key: 'newest', label: 'Newest' },
      { key: 'self-priority', label: 'Self Priority' },
    ],
  },
  {
    group: 'Tag first',
    items: [
      { key: 'tag-buy', label: 'Buy' },
      { key: 'tag-hold', label: 'Hold' },
      { key: 'tag-sell', label: 'Sell' },
    ],
  },
  {
    group: 'Type first',
    items: [
      { key: 'type-etf', label: 'ETF' },
      { key: 'type-stock', label: 'Individual' },
      { key: 'type-mutual', label: 'Mutual Fund' },
    ],
  },
]

const firstDate = (r: HoldingRowData) => r.m.firstTradeDate ?? r.holding.createdAt.slice(0, 10)
const byValue = (a: HoldingRowData, b: HoldingRowData) => b.m.marketValue - a.m.marketValue
const groupFirst = (rows: HoldingRowData[], pred: (r: HoldingRowData) => boolean) =>
  [...rows.filter(pred).sort(byValue), ...rows.filter((r) => !pred(r)).sort(byValue)]

/** Same behavior as the prototype's Sort & Filter menu, plus search and category filter. */
export function sortAndFilter(rows: HoldingRowData[], sort: SortKey, categoryId: string | null, search = ''): HoldingRowData[] {
  const q = search.trim().toUpperCase()
  const r = rows.filter(
    (x) =>
      (!categoryId || x.holding.categoryIds.includes(categoryId)) &&
      (!q || x.holding.symbol.includes(q) || x.holding.security.name.toUpperCase().includes(q)),
  )
  switch (sort) {
    case 'top-gainer':
      return [...r].sort((a, b) => b.m.unrealized - a.m.unrealized)
    case 'top-loser':
      return [...r].sort((a, b) => a.m.unrealized - b.m.unrealized)
    case 'oldest':
      return [...r].sort((a, b) => firstDate(a).localeCompare(firstDate(b)))
    case 'newest':
      return [...r].sort((a, b) => firstDate(b).localeCompare(firstDate(a)))
    case 'self-priority':
      return [...r].sort(byValue)
    case 'tag-buy':
    case 'tag-hold':
    case 'tag-sell': {
      const tag = sort.slice(4)
      return groupFirst(r, (x) => x.holding.tag === tag)
    }
    case 'type-etf':
      return groupFirst(r, (x) => x.holding.security.assetType === 'etf')
    case 'type-stock':
      return groupFirst(r, (x) => x.holding.security.assetType === 'stock')
    case 'type-mutual':
      return groupFirst(r, (x) => x.holding.security.assetType === 'mutual_fund')
  }
  return r
}
