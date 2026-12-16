import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { AlertTriangle, CheckCircle2, FileText, FileUp, Loader2, Lock, Plus, ShieldCheck, Undo2, X, XCircle } from 'lucide-react'
import { api } from '../api'
import { usePortfolio } from '../hooks/usePortfolio'
import { fmtDate, todayISO } from '../lib/dates'
import { fmtMoney, fmtShares } from '../lib/format'
import { parseStatement, type ParsedStatement } from '../lib/statement/fidelity'
import { PdfError, extractLines, readPdfBytes } from '../lib/statement/pdfText'
import {
  approveImport,
  blankTrade,
  positionStatus,
  sharesAfterImport,
  toRows,
  tradeStatus,
  undoImport,
  type ImportResult,
  type PositionRow,
  type PositionStatus,
  type TradeRow,
  type TradeStatus,
} from '../lib/statement/review'
import { Button, Card, SectionLabel, TextInput, inputClass } from '../components/ui'

type Stage =
  | { name: 'upload'; error?: string }
  | { name: 'reading'; fileName: string }
  | { name: 'password'; fileName: string; bytes: Uint8Array; error?: string }
  | { name: 'review'; fileName: string; parsed: ParsedStatement }
  | { name: 'done'; result: ImportResult; counts: { holdings: number; trades: number } }
  | { name: 'undone' }

/* ------------------------------------ upload ------------------------------------ */

function Dropzone({ onFile, error }: { onFile: (f: File) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Choose a statement PDF"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const f = e.dataTransfer.files[0]
          if (f) onFile(f)
        }}
        className={clsx(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition-colors focus-visible:outline-2 focus-visible:outline-white',
          over ? 'border-gain bg-card' : 'border-line hover:bg-surface',
        )}
      >
        <FileUp size={30} className="text-white" />
        <p className="font-semibold text-white">Drop a Fidelity statement PDF here</p>
        <p className="text-sm text-muted">or click to choose a file · up to 10 MB</p>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
            e.target.value = ''
          }}
        />
      </div>
      {error && (
        <p role="alert" className="flex items-center gap-2 text-sm text-loss">
          <XCircle size={16} /> {error}
        </p>
      )}
      <p className="flex items-start gap-2 text-xs text-muted">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-white" />
        The PDF is read on this device. It is never uploaded or saved, and only the last 4 digits of your account number are shown.
      </p>
    </div>
  )
}

/* ------------------------------------ review ------------------------------------ */

const P_BADGE: Record<PositionStatus, [string, string]> = {
  new: ['New', 'bg-[#003d0a] text-gain border-[#00881a]'],
  match: ['Matches', 'bg-card text-soft border-line'],
  differs: ['Differs', 'bg-[#3a2a00] text-[#ffb74d] border-[#7a5a00]'],
  unsupported: ['Unsupported', 'bg-card text-muted border-line/60'],
}
const T_BADGE: Record<TradeStatus, [string, string]> = {
  new: ['New', 'bg-[#003d0a] text-gain border-[#00881a]'],
  duplicate: ['Duplicate', 'bg-card text-muted border-line/60'],
  unsupported: ['Unsupported', 'bg-card text-muted border-line/60'],
  invalid: ['Fix me', 'bg-loss-bg text-loss border-[#7a1a1a]'],
}
const Badge = ({ v }: { v: [string, string] }) => <span className={clsx('whitespace-nowrap rounded border px-1.5 py-px text-[10px] font-bold uppercase tracking-wider', v[1])}>{v[0]}</span>

const cell = clsx(inputClass, 'px-2 py-1 text-xs tnum')
const lowConf = 'border-[#7a5a00] bg-[#1f1800]'

function NumCell({ value, onChange, label, low, width = 'w-24' }: { value: number | null; onChange: (n: number) => void; label: string; low?: boolean; width?: string }) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => setText(value === null ? '' : String(value)), [value])
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const n = Number(text.replace(/[$,]/g, ''))
        if (Number.isFinite(n)) onChange(n)
        else setText(value === null ? '' : String(value))
      }}
      className={clsx(cell, width, low && lowConf)}
    />
  )
}

function Review({ fileName, parsed, onDiscard, onSaved }: { fileName: string; parsed: ParsedStatement; onDiscard: () => void; onSaved: (r: ImportResult, counts: { holdings: number; trades: number }) => void }) {
  const { portfolio, portfolios, rows: holdingRows, totals } = usePortfolio()
  const holdings = useMemo(() => holdingRows.map((r) => r.holding), [holdingRows])
  const [targetId, setTargetId] = useState(portfolio?.id ?? '')
  const [tab, setTab] = useState<'holdings' | 'activity' | 'dividends'>('holdings')
  const initial = useMemo(() => toRows(parsed), [parsed])
  const [positions, setPositions] = useState<PositionRow[]>(initial.positions)
  const [trades, setTrades] = useState<TradeRow[]>(initial.trades)
  const [supported, setSupported] = useState<Set<string> | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const qc = useQueryClient()

  // Which tickers we can price (US securities known to the market-data API).
  const symbols = useMemo(() => [...new Set([...positions.map((p) => p.symbol), ...trades.map((t) => t.symbol)].filter(Boolean))].sort().join(','), [positions, trades])
  useEffect(() => {
    let live = true
    Promise.all(symbols.split(',').filter(Boolean).map(async (s) => ((await api.getSecurity(s)) ? s : null))).then((ok) => live && setSupported(new Set(ok.filter((x): x is string => !!x))))
    return () => {
      live = false
    }
  }, [symbols])

  // Default: untick duplicates, unsupported and invalid trades once statuses are known.
  const defaulted = useRef(false)
  useEffect(() => {
    if (!supported || defaulted.current || !portfolio) return
    defaulted.current = true
    setTrades((ts) => ts.map((t) => ({ ...t, selected: tradeStatus(t, holdings, supported) === 'new' })))
    setPositions((ps) => ps.map((p) => ({ ...p, selected: positionStatus(p, holdings, supported).status === 'new' })))
  }, [supported, holdings, portfolio])

  if (!supported || !portfolio)
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-muted">
        <Loader2 size={16} className="animate-spin" /> Checking tickers…
      </p>
    )

  const pStatus = (p: PositionRow) => positionStatus(p, holdings, supported)
  const tStatus = (t: TradeRow) => tradeStatus(t, holdings, supported)
  const updP = (key: string, patch: Partial<PositionRow>) => setPositions((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  const updT = (key: string, patch: Partial<TradeRow>) => setTrades((ts) => ts.map((t) => (t.key === key ? { ...t, ...patch } : t)))
  const nPos = positions.filter((p) => p.selected && pStatus(p).status === 'new').length
  const nTrades = trades.filter((t) => t.selected && tStatus(t) === 'new').length
  const recon = sharesAfterImport(positions, trades, holdings, supported)
  const sameTarget = targetId === portfolio.id

  const approve = async () => {
    setSaving(true)
    setError('')
    const result = await approveImport({ portfolioId: targetId, periodStart: parsed.periodStart, periodEnd: parsed.periodEnd, positions, trades, holdings: sameTarget ? holdings : [], supported })
    await qc.invalidateQueries({ queryKey: ['holdings'] })
    setSaving(false)
    if (result.error) {
      await undoImport(result)
      await qc.invalidateQueries({ queryKey: ['holdings'] })
      setError(`Nothing was saved: ${result.error}`)
      return
    }
    onSaved(result, { holdings: result.createdHoldingIds.length, trades: result.createdTxnIds.length })
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <FileText size={22} className="mt-0.5 shrink-0 text-white" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{fileName}</p>
              <p className="text-sm text-muted">
                {parsed.broker === 'fidelity' ? 'Fidelity' : 'Unknown broker'}
                {parsed.accountMask && ` · Account ${parsed.accountMask}`}
                {parsed.periodStart && parsed.periodEnd && ` · ${fmtDate(parsed.periodStart)} – ${fmtDate(parsed.periodEnd)}`}
              </p>
              {parsed.endingValue !== null && (
                <p className="mt-1 text-xs text-muted">
                  Statement ending value <span className="tnum text-white">{fmtMoney(parsed.endingValue)}</span> · StockTrack today <span className="tnum text-white">{fmtMoney(totals.marketValue)}</span>
                </p>
              )}
            </div>
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Import into
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className={clsx(inputClass, 'py-1.5')}>
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!sameTarget && <p className="mt-3 text-xs text-[#ffb74d]">Matching and duplicate checks use the portfolio that's open now. Switch to it in the top bar to compare against it.</p>}
        {parsed.warnings.map((w) => (
          <p key={w} className="mt-3 flex items-center gap-2 text-sm text-[#ffb74d]">
            <AlertTriangle size={15} className="shrink-0" /> {w}
          </p>
        ))}
      </Card>

      {/* Reconciliation */}
      {recon.length > 0 && (
        <Card>
          <SectionLabel className="mb-2">Check: shares after import vs statement</SectionLabel>
          <ul className="flex flex-wrap gap-2">
            {recon.map((r) => {
              const ok = Math.abs(r.after - r.statement) < 1e-4
              return (
                <li key={r.symbol} className={clsx('flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs', ok ? 'border-line text-soft' : 'border-[#7a5a00] text-[#ffb74d]')}>
                  {ok ? <CheckCircle2 size={13} className="text-gain" /> : <AlertTriangle size={13} />}
                  <b className="text-white">{r.symbol}</b> <span className="tnum">{fmtShares(r.after)}</span> vs <span className="tnum">{fmtShares(r.statement)}</span>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {/* Tabs */}
      <Card className="p-0">
        <div role="tablist" className="flex gap-1 border-b border-line/50 px-3 pt-3">
          {(
            [
              ['holdings', `Holdings (${positions.length})`],
              ['activity', `Activity (${trades.length})`],
              ['dividends', `Dividends (${parsed.dividends.length})`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={clsx('-mb-px border-b-2 px-3 py-2 text-sm font-semibold', tab === k ? 'border-white text-white' : 'border-transparent text-muted hover:text-white')}>
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto p-3">
          {tab === 'holdings' && (
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="text-muted">
                <tr>
                  <th className="w-8 p-2" />
                  <th className="p-2">Status</th>
                  <th className="p-2">Symbol</th>
                  <th className="p-2">Quantity</th>
                  <th className="p-2">Price</th>
                  <th className="p-2">Cost basis</th>
                  <th className="p-2">Note</th>
                </tr>
              </thead>
              <tbody>
                {positions.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-sm text-muted">No holdings found in this statement.</td>
                  </tr>
                )}
                {positions.map((p) => {
                  const { status, appShares } = pStatus(p)
                  const canSelect = status === 'new'
                  return (
                    <tr key={p.key} className="border-t border-line/30 align-middle">
                      <td className="p-2">
                        <input type="checkbox" aria-label={`Import ${p.symbol}`} disabled={!canSelect} checked={canSelect && p.selected} onChange={(e) => updP(p.key, { selected: e.target.checked })} className="size-4 accent-[#00881a]" />
                      </td>
                      <td className="p-2"><Badge v={P_BADGE[status]} /></td>
                      <td className="p-2">
                        <p className="font-bold text-white">{p.symbol}</p>
                        <p className="max-w-48 truncate text-[11px] text-muted">{p.description}</p>
                      </td>
                      <td className="p-2"><NumCell label={`${p.symbol} quantity`} value={p.quantity} onChange={(n) => updP(p.key, { quantity: n })} low={!p.confident} /></td>
                      <td className="tnum p-2 text-soft">{fmtMoney(p.price)}</td>
                      <td className="p-2"><NumCell label={`${p.symbol} cost basis`} value={p.costBasis} onChange={(n) => updP(p.key, { costBasis: n > 0 ? n : null })} low={p.costBasis === null && status === 'new'} /></td>
                      <td className="p-2 text-[11px] text-muted">
                        {status === 'new' && (p.costBasis === null ? 'No cost basis on statement: statement price used as average cost' : `Avg cost ${fmtMoney(p.costBasis / p.quantity)}`)}
                        {status === 'match' && 'Already matches your shares'}
                        {status === 'differs' && <span className="text-[#ffb74d]">You have {fmtShares(appShares ?? 0)}. Import the missing trades or fix them on the stock page.</span>}
                        {status === 'unsupported' && 'Not a supported US ticker yet'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          {tab === 'activity' && (
            <>
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="w-8 p-2" />
                    <th className="p-2">Status</th>
                    <th className="p-2">Date</th>
                    <th className="p-2">Action</th>
                    <th className="p-2">Symbol</th>
                    <th className="p-2">Shares</th>
                    <th className="p-2">Price</th>
                    <th className="p-2">Fees</th>
                    <th className="w-8 p-2" />
                  </tr>
                </thead>
                <tbody>
                  {trades.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-sm text-muted">No buys or sells found. Add one below if the statement has some.</td>
                    </tr>
                  )}
                  {trades.map((t) => {
                    const st = tStatus(t)
                    return (
                      <tr key={t.key} className="border-t border-line/30 align-middle">
                        <td className="p-2">
                          <input type="checkbox" aria-label="Import this trade" disabled={st !== 'new'} checked={st === 'new' && t.selected} onChange={(e) => updT(t.key, { selected: e.target.checked })} className="size-4 accent-[#00881a]" />
                        </td>
                        <td className="p-2"><Badge v={T_BADGE[st]} /></td>
                        <td className="p-2">
                          <input type="date" aria-label="Trade date" max={todayISO()} value={t.date} onChange={(e) => updT(t.key, { date: e.target.value })} className={clsx(cell, 'w-34')} />
                        </td>
                        <td className="p-2">
                          <select aria-label="Action" value={t.side} onChange={(e) => updT(t.key, { side: e.target.value as 'buy' | 'sell' })} className={clsx(cell, 'w-24')}>
                            <option value="buy">Bought</option>
                            <option value="sell">Sold</option>
                          </select>
                        </td>
                        <td className="p-2">
                          <input aria-label="Symbol" value={t.symbol} onChange={(e) => updT(t.key, { symbol: e.target.value.toUpperCase().trim() })} placeholder="AAPL" className={clsx(cell, 'w-20 uppercase', !t.symbol && lowConf)} />
                          {t.description && <p className="mt-0.5 max-w-40 truncate text-[10px] text-muted">{t.description}</p>}
                        </td>
                        <td className="p-2"><NumCell label="Shares" value={t.quantity} onChange={(n) => updT(t.key, { quantity: Math.abs(n) })} low={!t.confident} width="w-20" /></td>
                        <td className="p-2"><NumCell label="Price" value={t.price} onChange={(n) => updT(t.key, { price: Math.abs(n) })} low={!t.confident} width="w-24" /></td>
                        <td className="p-2"><NumCell label="Fees" value={t.fees} onChange={(n) => updT(t.key, { fees: Math.abs(n) })} width="w-20" /></td>
                        <td className="p-2">
                          <button aria-label="Remove row" onClick={() => setTrades((ts) => ts.filter((x) => x.key !== t.key))} className="rounded p-1 text-muted hover:text-loss">
                            <X size={14} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <Button variant="outline" className="mt-3 text-xs" onClick={() => setTrades((ts) => [...ts, blankTrade(parsed.periodEnd ?? todayISO())])}>
                <Plus size={14} /> Add a trade row
              </Button>
            </>
          )}

          {tab === 'dividends' && (
            <div>
              <p className="mb-3 text-xs text-muted">Shown for checking only. Dividend tracking arrives in a later version; reinvestments are already imported as buys.</p>
              {parsed.dividends.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted">No dividends found.</p>
              ) : (
                <table className="w-full min-w-[480px] text-left text-xs">
                  <thead className="text-muted">
                    <tr>
                      <th className="p-2">Date</th>
                      <th className="p-2">Symbol</th>
                      <th className="p-2">Description</th>
                      <th className="p-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.dividends.map((d, i) => (
                      <tr key={i} className="border-t border-line/30 text-soft">
                        <td className="p-2">{fmtDate(d.date)}</td>
                        <td className="p-2 font-bold text-white">{d.symbol || '—'}</td>
                        <td className="p-2">{d.description}</td>
                        <td className="tnum p-2 text-right">{fmtMoney(d.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Approve bar */}
      <div className="sticky bottom-20 z-30 rounded-2xl border border-line bg-page/95 px-4 py-3 shadow-2xl shadow-black backdrop-blur lg:bottom-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-soft">
            {nPos + nTrades === 0 ? 'Nothing selected to import.' : <>Will add <b className="text-white">{nPos}</b> new holding{nPos === 1 ? '' : 's'} and <b className="text-white">{nTrades}</b> trade{nTrades === 1 ? '' : 's'}.</>}
            {error && <span role="alert" className="ml-2 text-loss">{error}</span>}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onDiscard} disabled={saving}>
              Discard
            </Button>
            <Button onClick={approve} disabled={saving || nPos + nTrades === 0}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Approve & Import
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------ page ------------------------------------ */

export function ImportPage() {
  const [stage, setStage] = useState<Stage>({ name: 'upload' })
  const [pw, setPw] = useState('')
  const qc = useQueryClient()

  const read = useCallback(async (fileName: string, bytes: Uint8Array, password?: string) => {
    setStage({ name: 'reading', fileName })
    try {
      const lines = await extractLines(bytes, password)
      setPw('')
      setStage({ name: 'review', fileName, parsed: parseStatement(lines) })
    } catch (e) {
      if (e instanceof PdfError && (e.code === 'password' || e.code === 'bad-password')) setStage({ name: 'password', fileName, bytes, error: e.code === 'bad-password' ? e.message : undefined })
      else setStage({ name: 'upload', error: e instanceof Error ? e.message : 'Could not read that file.' })
    }
  }, [])

  const onFile = async (f: File) => {
    try {
      await read(f.name, await readPdfBytes(f))
    } catch (e) {
      setStage({ name: 'upload', error: e instanceof Error ? e.message : 'Could not read that file.' })
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-white">Import statement</h1>
        <p className="text-sm text-muted">Read holdings and trades from a Fidelity statement. Nothing is saved until you approve it.</p>
      </div>

      {stage.name === 'upload' && (
        <Card>
          <Dropzone onFile={onFile} error={stage.error} />
        </Card>
      )}

      {stage.name === 'reading' && (
        <Card>
          <p className="flex items-center gap-2 p-6 text-sm text-soft">
            <Loader2 size={18} className="animate-spin" /> Reading {stage.fileName}…
          </p>
        </Card>
      )}

      {stage.name === 'password' && (
        <Card>
          <form
            method="post"
            className="flex max-w-sm flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              read(stage.fileName, stage.bytes, pw)
            }}
          >
            <p className="flex items-center gap-2 font-semibold text-white">
              <Lock size={16} /> {stage.fileName} is password-protected
            </p>
            <p className="text-xs text-muted">The password is only used to open the file here and is not saved.</p>
            <TextInput type="password" aria-label="PDF password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} invalid={!!stage.error} autoFocus />
            {stage.error && <p className="text-xs text-loss">{stage.error}</p>}
            <div className="flex gap-2">
              <Button type="submit">Open</Button>
              <Button type="button" variant="ghost" onClick={() => { setPw(''); setStage({ name: 'upload' }) }}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {stage.name === 'review' && (
        <Review
          fileName={stage.fileName}
          parsed={stage.parsed}
          onDiscard={() => setStage({ name: 'upload' })}
          onSaved={(result, counts) => setStage({ name: 'done', result, counts })}
        />
      )}

      {stage.name === 'done' && (
        <Card>
          <div className="flex flex-col items-start gap-3">
            <p className="flex items-center gap-2 text-lg font-bold text-white">
              <CheckCircle2 className="text-gain" /> Import complete
            </p>
            <p className="text-sm text-soft">
              Added {stage.counts.holdings} new holding{stage.counts.holdings === 1 ? '' : 's'} and {stage.counts.trades} trade{stage.counts.trades === 1 ? '' : 's'}.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary-hover">
                View portfolio
              </Link>
              <Button
                variant="outline"
                onClick={async () => {
                  await undoImport(stage.result)
                  await qc.invalidateQueries({ queryKey: ['holdings'] })
                  setStage({ name: 'undone' })
                }}
              >
                <Undo2 size={14} /> Undo this import
              </Button>
              <Button variant="ghost" onClick={() => setStage({ name: 'upload' })}>
                Import another
              </Button>
            </div>
          </div>
        </Card>
      )}

      {stage.name === 'undone' && (
        <Card>
          <p className="mb-3 text-sm text-soft">The import was undone. Everything it added has been removed.</p>
          <Button variant="outline" onClick={() => setStage({ name: 'upload' })}>
            Import a statement
          </Button>
        </Card>
      )}
    </div>
  )
}
