import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Trash2 } from 'lucide-react'
import type { HoldingDetail, Tag } from '../types'
import { useHoldingMutations } from '../hooks/queries'
import { CategoryPicker } from './CategoryPicker'
import { TagPicker } from './TagPicker'
import { Button, ConfirmDialog, Field, Modal, TextInput, inputClass } from './ui'

export function EditHoldingModal({ holding, open, onClose }: { holding: HoldingDetail; open: boolean; onClose: () => void }) {
  const { update, remove } = useHoldingMutations()
  const nav = useNavigate()
  const [tag, setTag] = useState<Tag>(holding.tag)
  const [categoryIds, setCategoryIds] = useState(holding.categoryIds)
  const [target, setTarget] = useState(holding.targetPrice?.toString() ?? '')
  const [notes, setNotes] = useState(holding.notes)
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!open) return
    setTag(holding.tag)
    setCategoryIds(holding.categoryIds)
    setTarget(holding.targetPrice?.toString() ?? '')
    setNotes(holding.notes)
    setErr('')
  }, [open, holding])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const t = target.trim() === '' ? null : Number(target.replace(/[$,]/g, ''))
    if (t !== null && !(t > 0)) return setErr('Target price must be more than 0')
    await update.mutateAsync({ id: holding.id, patch: { tag, categoryIds, notes: notes.trim(), targetPrice: t } })
    onClose()
  }

  return (
    <>
      <Modal open={open && !confirm} onClose={onClose} title={`Edit ${holding.symbol}`}>
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <Field label="Tag (your plan)">{() => <TagPicker value={tag} onChange={setTag} />}</Field>
          <Field label="Categories">{() => <CategoryPicker value={categoryIds} onChange={setCategoryIds} />}</Field>
          <Field label="Target price (optional)" error={err}>
            {(id) => <TextInput id={id} inputMode="decimal" placeholder="$0.00" value={target} onChange={(e) => setTarget(e.target.value)} invalid={!!err} />}
          </Field>
          <Field label="Notes / thesis">
            {(id) => <textarea id={id} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} placeholder="Why you own it, when you'd sell…" />}
          </Field>
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button type="button" variant="danger" onClick={() => setConfirm(true)}>
              <Trash2 size={14} /> Delete
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={update.isPending}>
                Save
              </Button>
            </div>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirm}
        title={`Delete ${holding.symbol}?`}
        body={<>This removes {holding.symbol} and all {holding.transactions.length} of its trades from this portfolio. This can't be undone.</>}
        confirmLabel="Delete stock"
        busy={remove.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          await remove.mutateAsync(holding.id)
          setConfirm(false)
          onClose()
          nav('/')
        }}
      />
    </>
  )
}
