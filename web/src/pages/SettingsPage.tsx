import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check, LogOut, Pencil, Plus, Trash2, X } from 'lucide-react'
import { resetMockData } from '../api/mockApi'
import { usingMockData } from '../api'
import { deleteMyAccount } from '../api/httpApi'
import { supabase } from '../lib/supabase'
import { PasswordInput, authMessage } from './AuthPages'
import { useCategories, useCategoryMutations, usePortfolioMutations, usePortfolios } from '../hooks/queries'
import { useAuth } from '../store/auth'
import { useSettings } from '../store/settings'
import { Button, Card, ConfirmDialog, Field, IconButton, SectionLabel, TextInput } from '../components/ui'

const COLORS = ['#4fc3f7', '#69f0ae', '#ffb74d', '#ce93d8', '#ff8a80', '#fff176', '#a1887f', '#90a4ae']

function InlineEdit({ value, onSave, onCancel }: { value: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(value)
  return (
    <form
      className="flex flex-1 items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) onSave(v.trim())
      }}
    >
      <TextInput aria-label="Name" value={v} onChange={(e) => setV(e.target.value)} autoFocus className="py-1" maxLength={40} />
      <IconButton label="Save" type="submit">
        <Check size={15} />
      </IconButton>
      <IconButton label="Cancel" type="button" onClick={onCancel}>
        <X size={15} />
      </IconButton>
    </form>
  )
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-sm text-white">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 accent-[#00881a]" />
    </label>
  )
}

function ChangePasswordForm({ email }: { email: string }) {
  const [open, setOpen] = useState(false)
  const [v, setV] = useState({ current: '', next: '', confirm: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!open)
    return (
      <Button variant="ghost" className="mt-3 px-0 text-xs" onClick={() => { setOpen(true); setMsg(null) }}>
        Change password
      </Button>
    )
  return (
    <form
      method="post"
      noValidate
      className="mt-4 flex flex-col gap-3 border-t border-line/40 pt-4"
      onSubmit={async (e) => {
        e.preventDefault()
        if (v.next.length < 10) return setMsg({ ok: false, text: 'New password must be at least 10 characters.' })
        if (v.next !== v.confirm) return setMsg({ ok: false, text: 'New passwords do not match.' })
        setBusy(true)
        try {
          // Confirm the current password first (this also makes the session "recent",
          // which Supabase's Secure password change setting requires).
          const check = await supabase.auth.signInWithPassword({ email, password: v.current })
          if (check.error) throw new Error(check.error.code === 'invalid_credentials' ? 'Current password is incorrect.' : authMessage(check.error))
          const { error } = await supabase.auth.updateUser({ password: v.next })
          if (error) throw new Error(authMessage(error))
          setV({ current: '', next: '', confirm: '' })
          setOpen(false)
          setMsg({ ok: true, text: 'Password changed.' })
        } catch (err) {
          setV((s) => ({ ...s, current: '' }))
          setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not change password.' })
        } finally {
          setBusy(false)
        }
      }}
    >
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <Field label="Current password">{(id) => <PasswordInput id={id} autoComplete="current-password" value={v.current} onChange={(x) => setV((s) => ({ ...s, current: x }))} autoFocus />}</Field>
      <Field label="New password" hint="At least 10 characters">{(id) => <PasswordInput id={id} autoComplete="new-password" value={v.next} onChange={(x) => setV((s) => ({ ...s, next: x }))} />}</Field>
      <Field label="Confirm new password">{(id) => <PasswordInput id={id} autoComplete="new-password" value={v.confirm} onChange={(x) => setV((s) => ({ ...s, confirm: x }))} />}</Field>
      {msg && <p role="alert" className={msg.ok ? 'text-sm text-gain' : 'text-sm text-loss'}>{msg.text}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</Button>
        <Button type="button" variant="ghost" onClick={() => { setOpen(false); setV({ current: '', next: '', confirm: '' }); setMsg(null) }}>Cancel</Button>
      </div>
    </form>
  )
}

function DeleteAccount({ email, onDeleted }: { email: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  if (!open)
    return (
      <Button variant="ghost" className="mt-1 px-0 text-xs text-loss hover:text-loss" onClick={() => setOpen(true)}>
        Delete account
      </Button>
    )
  if (usingMockData)
    return (
      <div className="mt-4 rounded-xl border border-[#7a1a1a] bg-[#1a0000] p-4 text-sm text-soft">
        <p>Deleting an account needs the backend. Set VITE_API_URL and run it, or delete the user in Supabase → Authentication → Users.</p>
        <Button variant="ghost" className="mt-2 px-0 text-xs" onClick={() => setOpen(false)}>Close</Button>
      </div>
    )
  return (
    <form
      method="post"
      noValidate
      className="mt-4 flex flex-col gap-3 rounded-xl border border-[#7a1a1a] bg-[#1a0000] p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setErr('')
        try {
          // Re-check the password before doing something permanent.
          const check = await supabase.auth.signInWithPassword({ email, password: pw })
          if (check.error) throw new Error(check.error.code === 'invalid_credentials' ? 'Password is incorrect.' : authMessage(check.error))
          await deleteMyAccount()
          onDeleted()
        } catch (x) {
          setPw('')
          setErr(x instanceof Error ? x.message : 'Could not delete account.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <p className="text-sm text-soft">This permanently deletes your account and all its portfolios, stocks and trades. Enter your password to confirm.</p>
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <Field label="Password" error={err}>{(id) => <PasswordInput id={id} autoComplete="current-password" value={pw} onChange={setPw} invalid={!!err} autoFocus />}</Field>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={busy || !pw}>{busy ? 'Deleting…' : 'Delete my account'}</Button>
        <Button type="button" variant="ghost" onClick={() => { setOpen(false); setPw(''); setErr('') }}>Cancel</Button>
      </div>
    </form>
  )
}

export function SettingsPage() {
  const { user, signOut } = useAuth()
  const settings = useSettings()
  const portfolios = usePortfolios().data ?? []
  const cats = useCategories().data ?? []
  const pm = usePortfolioMutations()
  const cm = useCategoryMutations()
  const qc = useQueryClient()
  const nav = useNavigate()
  const [editing, setEditing] = useState<string | null>(null)
  const [newPortfolio, setNewPortfolio] = useState('')
  const [newCat, setNewCat] = useState('')
  const [newColor, setNewColor] = useState(COLORS[0])
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState<null | { title: string; body: string; label: string; run: () => Promise<unknown> | void }>(null)

  const guard = async (fn: () => Promise<unknown>) => {
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong')
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 p-3 sm:p-4">
      <h1 className="text-xl font-bold text-white">Settings</h1>
      {err && <p role="alert" className="rounded-lg bg-[#1a0000] p-3 text-sm text-loss">{err}</p>}

      <Card>
        <SectionLabel className="mb-3">Account</SectionLabel>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-white">{user?.email}</p>
            <p className="text-xs text-muted">Signed in with Supabase. Your password is stored by Supabase as a one-way hash; this app never keeps it.</p>
          </div>
          <Button variant="outline" className="shrink-0 whitespace-nowrap" onClick={async () => { await signOut(); nav("/login") }}>
            <LogOut size={14} /> Sign out
          </Button>
        </div>
        <ChangePasswordForm email={user?.email ?? ''} />
        <DeleteAccount email={user?.email ?? ''} onDeleted={async () => { await signOut(); nav('/signup') }} />
      </Card>

      <Card>
        <SectionLabel className="mb-3">Portfolios</SectionLabel>
        <ul className="flex flex-col gap-1">
          {portfolios.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-lg border border-line/40 bg-page px-3 py-2">
              {editing === p.id ? (
                <InlineEdit value={p.name} onCancel={() => setEditing(null)} onSave={(name) => guard(async () => { await pm.rename.mutateAsync({ id: p.id, name }); setEditing(null) })} />
              ) : (
                <>
                  <span className="flex-1 text-sm text-white">
                    {p.name} {p.isDefault && <span className="text-xs text-muted">(default)</span>}
                  </span>
                  <IconButton label={`Rename ${p.name}`} onClick={() => setEditing(p.id)}>
                    <Pencil size={14} />
                  </IconButton>
                  {!p.isDefault && (
                    <IconButton
                      label={`Delete ${p.name}`}
                      className="hover:text-loss"
                      onClick={() => setConfirm({ title: `Delete ${p.name}?`, body: 'All stocks and trades in this portfolio will be deleted.', label: 'Delete portfolio', run: () => guard(() => pm.remove.mutateAsync(p.id)) })}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!newPortfolio.trim()) return
            guard(async () => {
              const p = await pm.create.mutateAsync(newPortfolio)
              setNewPortfolio('')
              settings.set({ portfolioId: p.id })
            })
          }}
        >
          <TextInput aria-label="New portfolio name" placeholder="e.g. Roth IRA" value={newPortfolio} onChange={(e) => setNewPortfolio(e.target.value)} maxLength={40} />
          <Button type="submit" variant="outline">
            <Plus size={14} /> Add
          </Button>
        </form>
      </Card>

      <Card>
        <SectionLabel className="mb-3">Categories</SectionLabel>
        <ul className="flex flex-col gap-1">
          {cats.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-lg border border-line/40 bg-page px-3 py-2">
              <input type="color" aria-label={`Color for ${c.name}`} value={c.color} onChange={(e) => cm.update.mutate({ id: c.id, patch: { color: e.target.value } })} className="size-5 cursor-pointer rounded border-0 bg-transparent p-0" />
              {editing === c.id ? (
                <InlineEdit value={c.name} onCancel={() => setEditing(null)} onSave={(name) => guard(async () => { await cm.update.mutateAsync({ id: c.id, patch: { name } }); setEditing(null) })} />
              ) : (
                <>
                  <span className="flex-1 text-sm text-white">{c.name}</span>
                  <IconButton label={`Rename ${c.name}`} onClick={() => setEditing(c.id)}>
                    <Pencil size={14} />
                  </IconButton>
                  <IconButton
                    label={`Delete ${c.name}`}
                    className="hover:text-loss"
                    onClick={() => setConfirm({ title: `Delete "${c.name}"?`, body: 'The category is removed from all stocks. Stocks themselves are kept.', label: 'Delete category', run: () => guard(() => cm.remove.mutateAsync(c.id)) })}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </>
              )}
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!newCat.trim()) return
            guard(async () => {
              await cm.create.mutateAsync({ name: newCat, color: newColor })
              setNewCat('')
              setNewColor(COLORS[(COLORS.indexOf(newColor) + 1) % COLORS.length])
            })
          }}
        >
          <input type="color" aria-label="New category color" value={newColor} onChange={(e) => setNewColor(e.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent p-0" />
          <div className="min-w-40 flex-1">
            <TextInput aria-label="New category name" placeholder="e.g. Dividend, Long-term" value={newCat} onChange={(e) => setNewCat(e.target.value)} maxLength={30} />
          </div>
          <Button type="submit" variant="outline">
            <Plus size={14} /> Add
          </Button>
        </form>
      </Card>

      <Card>
        <SectionLabel className="mb-1">Preferences</SectionLabel>
        <div className="divide-y divide-line/40">
          {!usingMockData && (
            <Toggle
              label="Live price streaming"
              hint="While the market is open, prices update within seconds. Off: prices refresh every 10 minutes."
              checked={settings.liveStreaming}
              onChange={(v) => settings.set({ liveStreaming: v })}
            />
          )}
          <Toggle label="Privacy mode" hint="Hide dollar amounts (percentages stay visible)" checked={settings.privacyMode} onChange={(v) => settings.set({ privacyMode: v })} />
          {usingMockData && (
            <Toggle label="Demo: move prices when the market is closed" hint="Simulated prices only. Real quotes stop outside 9:30–4:00 ET." checked={settings.simulateWhenClosed} onChange={(v) => settings.set({ simulateWhenClosed: v })} />
          )}
        </div>
      </Card>

      {usingMockData && (
      <Card>
        <SectionLabel className="mb-2">Your data</SectionLabel>
        <p className="mb-3 text-sm text-muted">Saved in this browser for this account only, until the backend is connected. Start empty to enter your real holdings, or reload the prototype's sample portfolio.</p>
        <div className="flex flex-wrap gap-2">
          {(['empty', 'sample'] as const).map((mode) => (
            <Button
              key={mode}
              variant={mode === 'empty' ? 'danger' : 'outline'}
              onClick={() =>
                setConfirm({
                  title: mode === 'empty' ? 'Start with an empty portfolio?' : 'Load sample data?',
                  body: 'All stocks, trades, portfolios and categories for this account will be replaced. This cannot be undone.',
                  label: mode === 'empty' ? 'Erase and start empty' : 'Replace with sample data',
                  run: async () => {
                    resetMockData(mode)
                    settings.set({ portfolioId: null, categoryFilter: null })
                    await qc.invalidateQueries()
                    nav('/')
                  },
                })
              }
            >
              {mode === 'empty' ? 'Start empty' : 'Load sample data'}
            </Button>
          ))}
        </div>
      </Card>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirmLabel={confirm?.label ?? 'Confirm'}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          await confirm?.run()
          setConfirm(null)
        }}
      />
    </div>
  )
}
