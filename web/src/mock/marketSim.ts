/**
 * Fake market data so the UI works before the backend exists.
 * Replaced by Finnhub (live) + Tiingo (history) through FastAPI in M4/M5.
 */
import type { Bar, Quote } from '../types'
import { lastTradingDayBefore, marketStatus, todayISO, tradingDays } from '../lib/dates'
import { gaussian, hashString, mulberry32 } from '../lib/random'
import { PROTOTYPE_POSITIONS, UNIVERSE_MAP } from './universe'

const HISTORY_START = '2021-01-04'
const round2 = (n: number) => Math.round(n * 100) / 100
const cache = new Map<string, Bar[]>()

function walkBackward(rand: () => number, endPrice: number, n: number, dvol: number): number[] {
  const p = new Array<number>(n)
  p[n - 1] = endPrice
  for (let i = n - 2; i >= 0; i--) p[i] = p[i + 1] * Math.exp(-(gaussian(rand) * dvol + 0.0003))
  return p
}

/** Random path from a to b over n points (Brownian bridge in log space). */
function bridge(rand: () => number, a: number, b: number, n: number, dvol: number): number[] {
  if (n <= 1) return [b]
  const w = [0]
  for (let i = 1; i < n; i++) w.push(w[i - 1] + gaussian(rand) * dvol)
  const la = Math.log(a)
  const lb = Math.log(b)
  return w.map((wi, i) => {
    const t = i / (n - 1)
    return Math.exp(la + t * (lb - la) + wi - t * w[n - 1])
  })
}

export function getDailyBars(symbol: string): Bar[] {
  const hit = cache.get(symbol)
  if (hit) return hit
  const sec = UNIVERSE_MAP.get(symbol)
  if (!sec) return []
  const days = tradingDays(HISTORY_START, lastTradingDayBefore(todayISO()))
  const n = days.length
  let prices: number[]
  if (sec.assetType === 'money_market') {
    prices = days.map(() => 1)
  } else {
    const rand = mulberry32(hashString(symbol))
    const dvol = sec.vol / Math.sqrt(252)
    const anchor = PROTOTYPE_POSITIONS.find((p) => p.symbol === symbol)
    const ai = anchor ? days.findIndex((d) => d >= anchor.addedAt) : -1
    if (anchor && ai >= 0) {
      const head = walkBackward(rand, anchor.avgPrice, ai + 1, dvol)
      const tail = bridge(rand, anchor.avgPrice, sec.price, n - ai, dvol)
      prices = head.slice(0, ai).concat(tail)
    } else {
      prices = walkBackward(rand, sec.price, n, dvol)
    }
  }
  const bars = days.map((date, i) => ({ date, close: round2(prices[i]) }))
  cache.set(symbol, bars)
  return bars
}

export function initialQuote(symbol: string): Quote {
  const sec = UNIVERSE_MAP.get(symbol)
  const bars = getDailyBars(symbol)
  const last = bars[bars.length - 1]?.close ?? 0
  if (!sec || sec.assetType === 'mutual_fund' || sec.assetType === 'money_market') {
    // One NAV per day: the "price" is the latest NAV, change is vs the NAV before it.
    return { symbol, price: last, prevClose: bars[bars.length - 2]?.close ?? last, ts: Date.now(), live: false }
  }
  const rand = mulberry32(hashString(symbol + todayISO()))
  const dvol = sec.vol / Math.sqrt(252)
  return { symbol, price: round2(last * Math.exp(gaussian(rand) * dvol * 0.7)), prevClose: last, ts: Date.now(), live: true }
}

export function nextTick(q: Quote): Quote {
  const sec = UNIVERSE_MAP.get(q.symbol)
  if (!q.live || !sec) return q
  const dvol = sec.vol / Math.sqrt(252)
  const price = Math.max(0.01, round2(q.price * Math.exp(gaussian(Math.random) * dvol * 0.06)))
  return { ...q, price, ts: Date.now() }
}

/** Intraday 5-minute points for the 1D chart, from previous close to the current price. */
export function intradaySeries(symbol: string, prevClose: number, price: number): { time: string; price: number }[] {
  const status = marketStatus()
  let steps = 78
  if (status === 'open') {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())
    const mins = Number(parts.find((p) => p.type === 'hour')?.value) * 60 + Number(parts.find((p) => p.type === 'minute')?.value)
    steps = Math.max(1, Math.floor((mins - 570) / 5))
  }
  const sec = UNIVERSE_MAP.get(symbol)
  const dvol = (sec?.vol ?? 0.2) / Math.sqrt(252 * 78)
  const path = bridge(mulberry32(hashString(symbol + todayISO() + 'intra')), prevClose, price, steps + 1, dvol)
  return path.map((p, i) => {
    const m = 570 + i * 5
    const h = Math.floor(m / 60)
    return { time: `${h > 12 ? h - 12 : h}:${String(m % 60).padStart(2, '0')}`, price: round2(p) }
  })
}
