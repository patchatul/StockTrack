import { useState } from 'react'
import clsx from 'clsx'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { HoldingDetail, Side, Transaction } from '../types'
import { ApiError } from '../api'
import { useTransactionMutations } from '../hooks/queries'
import { fmtDate, todayISO } from '../lib/dates'
import { fmtShares } from '../lib/format'
import { sortTxns } from '../lib/positions'
import { fieldErrors, tradeSchema } from '../lib/schemas'
import { Button, ConfirmDialog, Field, IconButton, Money, Segmented, TextInput } from './ui'

function TradeForm({ holding, editing, defaultPrice, onDone }: { holding: HoldingDetail; editing: Transaction | null; defaultPrice: number; onDone: () => void }) {
  const { add, update } = useTransactionMutations()
  const [side, setSide] = useState<Side>(editing?.side ?? 'buy')
  const [tradeDate, setDate] = useState(editing?.tradeDate ?? todayISO())
  const [price, setPrice] = useState(editing ? String(editing.price) : defaultPrice.toFixed(2))
  const [shares, setShares] = useState(editing ? String(editing.shares) : '')
  const [fees, setFees] = useState(editing?.fees ? String(editing.fees) : '')
  const [note, setNote] = useState(editing?.note ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const busy = add.isPending || update.isPending

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = tradeSchema.safeParse({ tradeDate, price, shares, fees })
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    const input = { side, note: note.trim(), ...parsed.data }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, input })
      else await add.mutateAsync({ holdingId: holding.id, input })
      onDone()
    } catch (err) {
      setErrors({ [err instanceof ApiError && err.field ? err.field : '_']: err instanceof Error ? err.message : 'Could not save' })
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3 rounded-xl border border-line bg-page p-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{editing ? 'Edit Entry' : 'New Entry'}</p>
      <Field label="Action">
        {() => (
          <Segmented<Side>
            label="Action"
            value={side}
            onChange={setSide}
            options={[
              { value: 'buy', label: 'Bought', className: 'bg-[#003d0a] text-gain' },
              { value: 'sell', label: 'Sold', className: 'bg-loss-bg text-loss' },
            ]}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Date" error={errors.tradeDate}>
          {(id) => <TextInput id={id} type="date" max={todayISO()} value={tradeDate} onChange={(e) => setDate(e.target.value)} invalid={!!errors.tradeDate} />}
        </Field>
        <Field label="Price ($)" error={errors.price}>
          {(id) => <TextInput id={id} inputMode="decimal" placeholder="0.00" value={price} onChange={(e) => setPrice(e.target.value)} invalid={!!errors.price} />}
        </Field>
        <Field label="Shares" error={errors.shares}>
          {(id) => <TextInput id={id} inputMode="decimal" placeholder="0" value={shares} onChange={(e) => setShares(e.target.value)} invalid={!!errors.shares} autoFocus />}
        </Field>
        <Field label="Fees" error={errors.fees}>
          {(id) => <TextInput id={id} inputMode="decimal" placeholder="0.00" value={fees} onChange={(e) => setFees(e.target.value)} invalid={!!errors.fees} />}
        </Field>
      </div>
      <Field label="Note (optional)">{(id) => <TextInput id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      {errors._ && <p role="alert" className="text-xs text-loss">{errors._}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={busy}>
          Save
        </Button>
        <Button type="button" variant="ghost" className="flex-1" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/** Prototype "Investment History" + "New Entry", with edit and delete. */
export function TransactionPanel({ holding, currentPrice }: { holding: HoldingDetail; currentPrice: number }) {
  const { remove } = useTransactionMutations()
  const [mode, setMode] = useState<'idle' | 'new' | Transaction>('idle')
  const [toDelete, setToDelete] = useState<Transaction | null>(null)
  const [delError, setDelError] = useState('')
  const txns = sortTxns(holding.transactions).reverse()

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-white">Investment History</p>
        {mode === 'idle' && (
          <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => setMode('new')}>
            <Plus size={14} /> New Entry
          </Button>
        )}
      </div>
      {mode !== 'idle' && <TradeForm key={mode === 'new' ? 'new' : mode.id} holding={holding} editing={mode === 'new' ? null : mode} defaultPrice={currentPrice} onDone={() => setMode('idle')} />}
      {delError && <p role="alert" className="text-xs text-loss">{delError}</p>}
      {txns.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">No trades yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {txns.map((t) => (
            <li key={t.id} className="group flex items-center gap-2 rounded-lg border border-line/40 bg-page px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="tnum text-sm text-white">
                  <span className={clsx('font-bold', t.side === 'buy' ? 'text-gain' : 'text-loss')}>{t.side === 'buy' ? '▲ Bought' : '▼ Sold'}</span> {fmtShares(t.shares)} @ <Money value={t.price} />
                </p>
                <p className="tnum truncate text-[11px] text-muted">
                  {fmtDate(t.tradeDate)} · <Money value={t.shares * t.price} />
                  {t.isOpeningBalance && ' · Opening balance'}
                  {t.note && !t.isOpeningBalance && ` · ${t.note}`}
                </p>
              </div>
              <div className="flex shrink-0 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                <IconButton label="Edit trade" className="size-7" onClick={() => setMode(t)}>
                  <Pencil size={13} />
                </IconButton>
                <IconButton label="Delete trade" className="size-7 hover:text-loss" onClick={() => { setDelError(''); setToDelete(t) }}>
                  <Trash2 size={13} />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!toDelete}
        title="Delete this trade?"
        body={toDelete && <>{toDelete.side === 'buy' ? 'Bought' : 'Sold'} {fmtShares(toDelete.shares)} shares on {fmtDate(toDelete.tradeDate)}. Your average cost and P&L will be recalculated.</>}
        confirmLabel="Delete trade"
        busy={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(toDelete!.id)
          } catch (e) {
            setDelError(e instanceof Error ? e.message : 'Could not delete')
          }
          setToDelete(null)
        }}
      />
    </div>
  )
}
