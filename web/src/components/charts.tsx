import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Area, AreaChart, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtDate, rangeStart, type PortfolioRange, type TickerRange } from '../lib/dates'
import { fmtMoney, fmtPct, fmtShares } from '../lib/format'
import type { PerfPoint, PortfolioPoint, TradeEvent } from '../lib/positions'
import { useSettings } from '../store/settings'
import { Skeleton } from './ui'

/** Series colors, validated for CVD + contrast on the dark surface (dataviz validator). */
export const SERIES = { mine: '#2aa86b', market: '#4a8fe0' }
const AXIS = { stroke: 'transparent', tick: { fill: '#9ba39d', fontSize: 11 }, tickLine: false }
const GRID = <CartesianGrid stroke="#005810" strokeOpacity={0.35} vertical={false} />

export function RangeTabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; short?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" aria-label="Time range" className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx('rounded-md px-2.5 py-1 text-xs font-semibold transition-colors', value === o.value ? 'bg-primary text-white' : 'text-muted hover:bg-card hover:text-white')}
        >
          {o.short ? (
            <>
              <span className="sm:hidden">{o.short}</span>
              <span className="hidden sm:inline">{o.label}</span>
            </>
          ) : (
            o.label
          )}
        </button>
      ))}
    </div>
  )
}

const tickDate = (long: boolean) => (d: string) => (d.includes(':') ? d : fmtDate(d, long ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' }))

function TooltipBox({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-line bg-page/95 px-3 py-2 text-xs shadow-xl">{children}</div>
}

/* ------------------------------ Portfolio P&L ------------------------------ */

export const PORTFOLIO_RANGES: { value: PortfolioRange; label: string; short: string }[] = [
  { value: '1W', label: 'Last Week', short: '1W' },
  { value: '1M', label: 'Last Month', short: '1M' },
  { value: '3M', label: 'Last 3M', short: '3M' },
  { value: 'YTD', label: 'YTD', short: 'YTD' },
  { value: 'ALL', label: 'All Time', short: 'ALL' },
]

export function PortfolioChart({ series, loading }: { series: PortfolioPoint[]; loading: boolean }) {
  const [range, setRange] = useState<PortfolioRange>('3M')
  const [metric, setMetric] = useState<'pnl' | 'value'>('pnl')
  const hidden = useSettings((s) => s.privacyMode)
  const data = useMemo(() => {
    const start = rangeStart(range)
    return start ? series.filter((p) => p.date >= start) : series
  }, [series, range])
  const first = data[0]?.[metric] ?? 0
  const last = data[data.length - 1]?.[metric] ?? 0
  const change = last - first
  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted">{metric === 'pnl' ? 'Portfolio P&L' : 'Portfolio Value'}</p>
            <button onClick={() => setMetric(metric === 'pnl' ? 'value' : 'pnl')} className="text-[11px] text-soft underline decoration-dotted hover:text-white">
              show {metric === 'pnl' ? 'value' : 'P&L'}
            </button>
          </div>
          <p className="tnum text-2xl font-bold text-white">{hidden ? '$•••••' : fmtMoney(last, { signed: metric === 'pnl' })}</p>
          <p className={clsx('tnum text-xs font-semibold', change >= 0 ? 'text-gain' : 'text-loss')}>
            {change >= 0 ? '▲' : '▼'} {hidden ? '•••' : fmtMoney(change, { signed: true })} {PORTFOLIO_RANGES.find((r) => r.value === range)!.label.toLowerCase()}
          </p>
        </div>
        <RangeTabs value={range} options={PORTFOLIO_RANGES} onChange={setRange} />
      </div>
      <div className="min-h-56 flex-1" aria-label={`Portfolio ${metric} chart`} role="img">
        {loading ? (
          <Skeleton className="h-full" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="pfGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES.mine} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={SERIES.mine} stopOpacity={0} />
                </linearGradient>
              </defs>
              {GRID}
              <XAxis dataKey="date" {...AXIS} minTickGap={48} tickFormatter={tickDate(range === 'ALL')} />
              <YAxis {...AXIS} width={hidden ? 8 : 64} tick={hidden ? false : AXIS.tick} tickFormatter={(v: number) => fmtMoney(v, { compact: true }).replace('.00', '')} domain={['auto', 'auto']} />
              {metric === 'pnl' && <ReferenceLine y={0} stroke="#9ba39d" strokeOpacity={0.4} strokeDasharray="4 4" />}
              <Tooltip
                cursor={{ stroke: '#9ba39d', strokeOpacity: 0.5 }}
                content={(p: any) =>
                  p.active && p.payload?.length ? (
                    <TooltipBox>
                      <p className="mb-1 text-muted">{fmtDate(p.payload[0].payload.date)}</p>
                      <p className="tnum text-white">Value {hidden ? '•••' : fmtMoney(p.payload[0].payload.value)}</p>
                      <p className="tnum text-white">P&L {hidden ? '•••' : fmtMoney(p.payload[0].payload.pnl, { signed: true })}</p>
                    </TooltipBox>
                  ) : null
                }
              />
              <Area type="monotone" dataKey={metric} stroke={SERIES.mine} strokeWidth={2} fill="url(#pfGrad)" dot={false} activeDot={{ r: 4, fill: SERIES.mine, stroke: '#0a1a0c', strokeWidth: 2 }} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}

/* ------------------------- Ticker: My Performance vs Market ------------------------- */

export const TICKER_RANGES: { value: TickerRange; label: string }[] = ['1D', '1W', '1M', '3M', '1Y', 'ALL'].map((v) => ({ value: v as TickerRange, label: v }))

const Triangle = ({ cx, cy, up }: { cx?: number; cy?: number; up: boolean }) =>
  cx === undefined || cy === undefined ? null : (
    <path
      d={up ? `M${cx},${cy - 7} L${cx + 6},${cy + 4} L${cx - 6},${cy + 4} Z` : `M${cx},${cy + 7} L${cx + 6},${cy - 4} L${cx - 6},${cy - 4} Z`}
      fill={up ? '#69f0ae' : '#ff6b6b'}
      stroke="#0a1a0c"
      strokeWidth={2}
    />
  )

export function PerformanceChart({
  points,
  events,
  intraday,
  prevClose,
  loading,
}: {
  points: PerfPoint[]
  events: TradeEvent[]
  intraday: { time: string; price: number }[]
  prevClose: number
  loading: boolean
}) {
  const [range, setRange] = useState<TickerRange>('1Y')
  const data = useMemo(() => {
    const start = rangeStart(range)
    return start ? points.filter((p) => p.date >= start) : points
  }, [points, range])
  const visibleEvents = useMemo(() => {
    const dates = new Set(data.map((d) => d.date))
    return events.filter((e) => dates.has(e.date))
  }, [data, events])
  const byDate = useMemo(() => {
    const m = new Map<string, TradeEvent[]>()
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e])
    return m
  }, [events])
  const last = data[data.length - 1]

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-white">
            {range === '1D' ? 'Today' : 'My Performance vs Market'}
            {range !== '1D' && (
              <>
                <span className="ml-2 hidden text-xs font-normal text-muted sm:inline">Hover on chart to see buy/sell events</span>
                <span className="ml-2 text-xs font-normal text-muted sm:hidden">Tap the chart for buy/sell events</span>
              </>
            )}
          </p>
          {range !== '1D' && (
            <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-soft">
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded" style={{ background: SERIES.mine }} /> My Performance {last && <b className="tnum text-white">{fmtPct(last.myPerf)}</b>}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded" style={{ background: SERIES.market }} /> Market {last && <b className="tnum text-white">{fmtPct(last.market)}</b>}
              </span>
              <span className="flex items-center gap-2 text-muted">
                <span className="text-[#69f0ae]">▲</span>Bought <span className="text-loss">▼</span>Sold
              </span>
            </div>
          )}
        </div>
        <RangeTabs value={range} options={TICKER_RANGES} onChange={setRange} />
      </div>
      <div className="min-h-64 flex-1" role="img" aria-label={range === '1D' ? 'Intraday price chart' : 'My performance versus market price chart, percent since first buy'}>
        {loading ? (
          <Skeleton className="h-full" />
        ) : range === '1D' && intraday.length === 0 ? (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">
            No intraday prices. Mutual funds and money market funds price once a day, after the market closes.
          </p>
        ) : range === '1D' ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={intraday} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="dayGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES.market} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={SERIES.market} stopOpacity={0} />
                </linearGradient>
              </defs>
              {GRID}
              <XAxis dataKey="time" {...AXIS} minTickGap={40} />
              <YAxis {...AXIS} width={56} domain={['auto', 'auto']} tickFormatter={(v: number) => `$${v.toFixed(v < 10 ? 2 : 0)}`} />
              <ReferenceLine y={prevClose} stroke="#9ba39d" strokeOpacity={0.5} strokeDasharray="4 4" label={{ value: 'Prev close', fill: '#9ba39d', fontSize: 10, position: 'insideTopLeft' }} />
              <Tooltip
                cursor={{ stroke: '#9ba39d', strokeOpacity: 0.5 }}
                content={(p: any) =>
                  p.active && p.payload?.length ? (
                    <TooltipBox>
                      <p className="text-muted">{p.payload[0].payload.time} ET</p>
                      <p className="tnum text-white">{fmtMoney(p.payload[0].payload.price)}</p>
                    </TooltipBox>
                  ) : null
                }
              />
              <Area type="monotone" dataKey="price" stroke={SERIES.market} strokeWidth={2} fill="url(#dayGrad)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        ) : data.length < 2 ? (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">
            {points.length === 0 ? 'Add a trade to see your performance.' : points.length < 2 ? 'Not enough history yet. The chart fills in after the next trading day.' : 'No data in this range. Try a longer one.'}
          </p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 6, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="myGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={SERIES.mine} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={SERIES.mine} stopOpacity={0} />
                </linearGradient>
              </defs>
              {GRID}
              <XAxis dataKey="date" {...AXIS} minTickGap={48} tickFormatter={tickDate(range === 'ALL' || range === '1Y')} />
              <YAxis {...AXIS} width={52} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} domain={['auto', 'auto']} />
              <ReferenceLine y={0} stroke="#9ba39d" strokeOpacity={0.4} strokeDasharray="4 4" />
              <Tooltip
                cursor={{ stroke: '#9ba39d', strokeOpacity: 0.5 }}
                content={(p: any) => {
                  if (!p.active || !p.payload?.length) return null
                  const pt = p.payload[0].payload as PerfPoint
                  const ev = byDate.get(pt.date) ?? []
                  return (
                    <TooltipBox>
                      <p className="mb-1 text-muted">{fmtDate(pt.date)}</p>
                      <p className="tnum flex items-center gap-1.5 text-white">
                        <span className="h-0.5 w-3 rounded" style={{ background: SERIES.mine }} /> My Performance {fmtPct(pt.myPerf)}
                      </p>
                      <p className="tnum flex items-center gap-1.5 text-white">
                        <span className="h-0.5 w-3 rounded" style={{ background: SERIES.market }} /> Market {fmtPct(pt.market)}
                      </p>
                      {ev.map((e, i) => (
                        <p key={i} className={clsx('tnum mt-1 font-semibold', e.side === 'buy' ? 'text-gain' : 'text-loss')}>
                          {e.side === 'buy' ? '▲ Bought' : '▼ Sold'} {fmtShares(e.shares)} @ {fmtMoney(e.price)}
                        </p>
                      ))}
                    </TooltipBox>
                  )
                }}
              />
              <Line type="monotone" dataKey="market" name="Market" stroke={SERIES.market} strokeWidth={2} dot={false} activeDot={{ r: 4, fill: SERIES.market, stroke: '#0a1a0c', strokeWidth: 2 }} isAnimationActive={false} />
              <Area type="monotone" dataKey="myPerf" name="My Performance" stroke={SERIES.mine} strokeWidth={2} fill="url(#myGrad)" dot={false} activeDot={{ r: 4, fill: SERIES.mine, stroke: '#0a1a0c', strokeWidth: 2 }} isAnimationActive={false} />
              {visibleEvents.map((e, i) => {
                const pt = data.find((d) => d.date === e.date)
                return pt ? <ReferenceDot key={i} x={e.date} y={pt.myPerf} r={6} shape={(s: any) => <Triangle cx={s.cx} cy={s.cy} up={e.side === 'buy'} />} /> : null
              })}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}

