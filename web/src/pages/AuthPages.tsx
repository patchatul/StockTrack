import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Eye, EyeOff, MailCheck, TrendingUp } from 'lucide-react'
import type { AuthError } from '@supabase/supabase-js'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { fieldErrors, loginSchema, signupSchema } from '../lib/schemas'
import { useAuth } from '../store/auth'
import { Button, Field, TextInput } from '../components/ui'

function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary">
            <TrendingUp size={22} className="text-white" />
          </span>
          <span className="text-2xl font-bold tracking-wider text-white">StockTrack</span>
        </div>
        <div className="rounded-2xl border border-line bg-deep p-6">
          <h1 className="text-lg font-bold text-white">{title}</h1>
          <p className="mb-5 text-sm text-muted">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  )
}

/** Password input with a show/hide toggle. */
export function PasswordInput({ id, value, onChange, invalid, autoComplete, autoFocus }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean; autoComplete: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <TextInput
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        invalid={invalid}
        autoFocus={autoFocus}
        className="pr-10"
      />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-white">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  )
}

/** Friendly, non-revealing messages for Supabase Auth errors. */
export function authMessage(e: AuthError | Error | null | unknown): string {
  const code = (e as AuthError | null)?.code
  switch (code) {
    case 'invalid_credentials':
      return 'Email or password is incorrect.'
    case 'email_not_confirmed':
      return 'Please verify your email first. Check your inbox for the link.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts. Please wait a few minutes and try again.'
    case 'weak_password':
      return 'That password is too weak or has appeared in a data breach. Choose a different one.'
    case 'same_password':
      return 'The new password must be different from the old one.'
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Sign in instead.'
  }
  return (e as Error)?.message || 'Something went wrong. Please try again.'
}

const origin = () => window.location.origin

function ResendLink({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'sent' | 'error'>('idle')
  return (
    <button
      type="button"
      disabled={state === 'sent'}
      onClick={async () => {
        const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${origin()}/login` } })
        setState(error ? 'error' : 'sent')
      }}
      className="text-left text-xs text-white underline disabled:no-underline disabled:opacity-70"
    >
      {state === 'sent' ? 'Verification email sent again.' : state === 'error' ? 'Could not resend. Try again in a minute.' : 'Resend verification email'}
    </button>
  )
}

export function LoginPage() {
  const nav = useNavigate()
  const params = new URLSearchParams(useLocation().search)
  const next = params.get('next') || '/'
  const linkError = params.get('error_description')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [unverified, setUnverified] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your portfolio">
      {linkError && <p role="alert" className="mb-4 rounded-lg border border-[#7a5a00] bg-[#1f1800] p-3 text-xs text-[#ffb74d]">{linkError}. If you already verified your email, just sign in.</p>}
      <form
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = loginSchema.safeParse({ email, password })
          if (!r.success) return setErrors(fieldErrors(r.error))
          setBusy(true)
          setErrors({})
          setUnverified(false)
          const { error } = await supabase.auth.signInWithPassword({ email: r.data.email, password: r.data.password })
          setBusy(false)
          setPassword('')
          if (error) {
            setUnverified(error.code === 'email_not_confirmed')
            return setErrors({ _: authMessage(error) })
          }
          // Only allow redirects inside this app.
          nav(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true })
        }}
      >
        <Field label="Email" error={errors.email}>
          {(id) => <TextInput id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!errors.email} autoFocus />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(id) => <PasswordInput id={id} autoComplete="current-password" value={password} onChange={setPassword} invalid={!!errors.password} />}
        </Field>
        {errors._ && (
          <div role="alert" className="flex flex-col gap-1 text-sm text-loss">
            {errors._}
            {unverified && <ResendLink email={email} />}
          </div>
        )}
        <div className="-mt-2 text-right">
          <Link to="/forgot-password" className="text-xs text-soft hover:text-white">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
        <p className="text-center text-sm text-muted">
          New here? <Link to="/signup" className="font-semibold text-white underline">Create an account</Link>
        </p>
      </form>
    </AuthCard>
  )
}

export function SignupPage() {
  const nav = useNavigate()
  const [v, setV] = useState({ email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const upd = (k: keyof typeof v) => (val: string) => setV((s) => ({ ...s, [k]: val }))

  if (sentTo)
    return (
      <AuthCard title="Check your email" subtitle="One more step">
        <div className="flex flex-col gap-3 text-sm text-soft">
          <MailCheck size={28} className="text-white" />
          <p>
            We sent a verification link to <b className="text-white">{sentTo}</b>. Open it on this device to finish creating your account.
          </p>
          <p className="text-xs text-muted">Not there after a few minutes? Check spam, or resend it.</p>
          <ResendLink email={sentTo} />
          <Link to="/login" className="mt-2 text-white underline">
            Back to sign in
          </Link>
        </div>
      </AuthCard>
    )

  return (
    <AuthCard title="Create your account" subtitle="Track your portfolio on web and phone">
      <form
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = signupSchema.safeParse(v)
          if (!r.success) return setErrors(fieldErrors(r.error))
          setBusy(true)
          setErrors({})
          const { data, error } = await supabase.auth.signUp({ email: r.data.email, password: r.data.password, options: { emailRedirectTo: `${origin()}/login` } })
          setBusy(false)
          if (error) return setErrors({ _: authMessage(error) })
          setV({ email: '', password: '', confirm: '' })
          if (data.session) nav('/', { replace: true })
          else setSentTo(r.data.email)
        }}
      >
        <Field label="Email" error={errors.email}>
          {(id) => <TextInput id={id} type="email" autoComplete="username" value={v.email} onChange={(e) => upd('email')(e.target.value)} invalid={!!errors.email} autoFocus />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 10 characters. Uppercase, lowercase, and number recommended.">
          {(id) => <PasswordInput id={id} autoComplete="new-password" value={v.password} onChange={upd('password')} invalid={!!errors.password} />}
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          {(id) => <PasswordInput id={id} autoComplete="new-password" value={v.confirm} onChange={upd('confirm')} invalid={!!errors.confirm} />}
        </Field>
        {errors._ && <p role="alert" className="text-sm text-loss">{errors._}</p>}
        <Button type="submit" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
        <p className="text-center text-sm text-muted">
          Have an account? <Link to="/login" className="font-semibold text-white underline">Sign in</Link>
        </p>
      </form>
    </AuthCard>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <AuthCard title="Reset your password" subtitle="We'll email you a reset link">
      {sent ? (
        // Same message whether or not the account exists (SPEC §9).
        <p className="text-sm text-soft">If an account exists for {email}, a reset link is on its way. It expires in 1 hour.</p>
      ) : (
        <form
          method="post"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!z.email().safeParse(email).success) return setError('Enter a valid email')
            setBusy(true)
            const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${origin()}/reset-password` })
            setBusy(false)
            if (err && err.code?.startsWith('over_')) return setError(authMessage(err))
            setSent(true)
          }}
        >
          <Field label="Email" error={error}>
            {(id) => <TextInput id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!error} autoFocus />}
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        <Link to="/login" className="text-soft hover:text-white">Back to sign in</Link>
      </p>
    </AuthCard>
  )
}

/** Opened from the reset email: Supabase signs the user in for recovery, then they choose a new password. */
export function ResetPasswordPage() {
  const { user, ready } = useAuth()
  const nav = useNavigate()
  const [v, setV] = useState({ password: '', confirm: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!ready) return null
  if (!user)
    return (
      <AuthCard title="Link expired" subtitle="This reset link is invalid or has already been used">
        <Link to="/forgot-password" className="block rounded-lg bg-primary px-3 py-2 text-center text-sm font-semibold text-white hover:bg-primary-hover">
          Send a new link
        </Link>
      </AuthCard>
    )
  return (
    <AuthCard title="Choose a new password" subtitle={user.email}>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (v.password.length < 10) return setError('Use at least 10 characters')
          if (v.password !== v.confirm) return setError('Passwords do not match')
          setBusy(true)
          const { error: err } = await supabase.auth.updateUser({ password: v.password })
          setBusy(false)
          if (err) return setError(authMessage(err))
          setV({ password: '', confirm: '' })
          useAuth.setState({ recovery: false })
          nav('/', { replace: true })
        }}
      >
        <input type="email" autoComplete="username" value={user.email} readOnly hidden />
        <Field label="New password" hint="At least 10 characters">
          {(id) => <PasswordInput id={id} autoComplete="new-password" value={v.password} onChange={(x) => setV((s) => ({ ...s, password: x }))} autoFocus />}
        </Field>
        <Field label="Confirm new password">{(id) => <PasswordInput id={id} autoComplete="new-password" value={v.confirm} onChange={(x) => setV((s) => ({ ...s, confirm: x }))} />}</Field>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save new password'}
        </Button>
      </form>
    </AuthCard>
  )
}
