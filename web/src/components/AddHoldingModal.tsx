import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import type { Security, Tag } from '../types'
import { TYPE_LABEL } from '../types'
import { ApiError, api } from '../api'
import { useHoldingMutations } from '../hooks/queries'
import { usePortfolio } from '../hooks/usePortfolio'
import { todayISO } from '../lib/dates'
import { addHoldingSchema, fieldErrors } from '../lib/schemas'
import { useQuotes } from '../store/quotes'
import { useUi } from '../store/settings'
import { CategoryPicker } from './CategoryPicker'
import { SymbolSearch } from './SymbolSearch'
import { TagPicker } from './TagPicker'
import { Button, Field, Modal, TextInput } from './ui'

/** The prototype's "Add New Stock" form = quick add (SPEC D6). */
export function AddHoldingModal() {
  const { addOpen, addSymbol, closeAdd } = useUi()
  const { portfolio } = usePortfolio()
  const { add } = useHoldingMutations()
  const ensure = useQuotes((s) => s.ensure)
  const quotes = useQuotes((s) => s.quotes)
  const nav = useNavigate()

  const [security, setSecurity] = useState<Security | null>(null)
  const [avgPrice, setAvgPrice] = useState('')
  const [shares, setShares] = useState('')
  const [date, setDate] = useState(todayISO())
  const [tag, setTag] = useState<Tag>('hold')
  const [categoryIds, setCategoryIds] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!addOpen) return
    setSecurity(null)
    if (addSymbol) api.getSecurity(addSymbol).then((s) => s && setSecurity(s))
    setAvgPrice('')
    setShares('')
    setDate(todayISO())
    setTag('hold')
    setCategoryIds([])
    setErrors({})
  }, [addOpen, addSymbol])

  useEffect(() => {
    if (security) ensure([security.symbol])
  }, [security, ensure])
  const current = security ? quotes[security.symbol]?.price : undefined

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = addHoldingSchema.safeParse({ symbol: security?.symbol ?? '', avgPrice, shares, date })
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    if (!portfolio) return
    try {
      const h = await add.mutateAsync({ portfolioId: portfolio.id, tag, categoryIds, ...parsed.data })
      closeAdd()
      nav(`/stock/${encodeURIComponent(h.symbol)}`)
    } catch (err) {
      setErrors({ [err instanceof ApiError && err.field ? err.field : '_']: err instanceof Error ? err.message : 'Could not add stock' })
    }
  }

  return (
    <Modal open={addOpen} onClose={closeAdd} title="Add New Stock">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Ticker Symbol" error={errors.symbol} hint={security?.name ? `${security.name} · ${TYPE_LABEL[security.assetType]}` : 'US stocks, ETFs and mutual funds'}>
          {(id) => <SymbolSearch id={id} value={security} onSelect={setSecurity} invalid={!!errors.symbol} autoFocus />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Average Price" error={errors.avgPrice}>
            {(id) => <TextInput id={id} inputMode="decimal" placeholder={current ? current.toFixed(2) : '$0.00'} value={avgPrice} onChange={(e) => setAvgPrice(e.target.value)} invalid={!!errors.avgPrice} />}
          </Field>
          <Field label="Shares Owned" error={errors.shares}>
            {(id) => <TextInput id={id} inputMode="decimal" placeholder="0" value={shares} onChange={(e) => setShares(e.target.value)} invalid={!!errors.shares} />}
          </Field>
        </div>
        {current !== undefined && !avgPrice && (
          <button type="button" onClick={() => setAvgPrice(current.toFixed(2))} className="-mt-2 self-start text-xs text-white underline">
            Use current price ${current.toFixed(2)}
          </button>
        )}
        <Field label="Bought on (approx.)" error={errors.date ?? errors.tradeDate} hint="Used as the date of this opening balance. You can add exact trades later.">
          {(id) => <TextInput id={id} type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label="Tag (your plan)">{() => <TagPicker value={tag} onChange={setTag} />}</Field>
        <Field label="Categories">{() => <CategoryPicker value={categoryIds} onChange={setCategoryIds} />}</Field>
        {errors._ && <p role="alert" className="text-sm text-loss">{errors._}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={closeAdd}>
            Cancel
          </Button>
          <Button type="submit" disabled={add.isPending}>
            {add.isPending ? 'Adding…' : 'Add Stock'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
