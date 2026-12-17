/**
 * Browser side of WS /api/v1/ws/quotes (SPEC §5.3).
 * - Sends the Supabase access token as the first message (never in the URL).
 * - Reconnects with backoff; on token expiry (close 4401) reconnects with a fresh token.
 * - Re-subscribes the current symbols after every reconnect.
 */
import { supabase } from './supabase'

export type StreamStatus = 'off' | 'connecting' | 'live' | 'waiting' | 'reconnecting' | 'unavailable'
export interface Tick {
  symbol: string
  price: number
  ts: number
}

const wsUrl = () => `${String(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '').replace(/^http/, 'ws')}/api/v1/ws/quotes`

export class QuoteStream {
  private ws: WebSocket | null = null
  private symbols = new Set<string>()
  private retry = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private running = false

  constructor(
    private onTicks: (t: Tick[]) => void,
    private onStatus: (s: StreamStatus) => void,
  ) {}

  start() {
    if (this.running) return
    this.running = true
    this.connect()
  }

  stop() {
    this.running = false
    clearTimeout(this.timer)
    this.ws?.close(1000)
    this.ws = null
    this.onStatus('off')
  }

  setSymbols(next: string[]) {
    const want = new Set(next)
    const add = [...want].filter((s) => !this.symbols.has(s))
    const remove = [...this.symbols].filter((s) => !want.has(s))
    this.symbols = want
    if (this.ws?.readyState === WebSocket.OPEN) {
      if (add.length) this.ws.send(JSON.stringify({ type: 'subscribe', symbols: add }))
      if (remove.length) this.ws.send(JSON.stringify({ type: 'unsubscribe', symbols: remove }))
    }
  }

  private async connect() {
    if (!this.running) return
    this.onStatus(this.retry ? 'reconnecting' : 'connecting')
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token || !this.running) return this.scheduleReconnect()
    const ws = new WebSocket(wsUrl())
    this.ws = ws
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }))
      if (this.symbols.size) ws.send(JSON.stringify({ type: 'subscribe', symbols: [...this.symbols] }))
    }
    ws.onmessage = (e) => {
      let msg: { type?: string; status?: StreamStatus; data?: Tick[] }
      try {
        msg = JSON.parse(e.data)
      } catch {
        return
      }
      if (msg.type === 'status' && msg.status) {
        this.retry = 0
        this.onStatus(msg.status)
      } else if (msg.type === 'quotes' && Array.isArray(msg.data)) {
        this.onTicks(msg.data)
      }
    }
    ws.onclose = (e) => {
      if (this.ws !== ws) return
      this.ws = null
      if (!this.running) return
      if (e.code === 4403 || e.code === 4429) {
        this.onStatus('unavailable')
        this.running = false
        return
      }
      if (e.code === 4401) this.retry = 0 // token expired: reconnect right away with a fresh one
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect() {
    if (!this.running) return
    const delay = Math.min(30_000, 1000 * 2 ** this.retry) + Math.random() * 500
    this.retry += 1
    this.onStatus('reconnecting')
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.connect(), delay)
  }
}
