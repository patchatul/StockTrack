import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Eye, EyeOff, TrendingUp } from 'lucide-react'
import { AuthError, registerUser, verifyUser } from '../lib/localAuth'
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

const errText = (e: unknown) => (e instanceof AuthError ? e.message : 'Something went wrong. Please try again.')

export function LoginPage() {
  const signIn = useAuth((s) => s.signIn)
  const nav = useNavigate()
  const next = new URLSearchParams(useLocation().search).get('next') || '/'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  return (
    <AuthCard title="Welcome back" subtitle="Sign in to your portfolio">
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
          try {
            const u = await verifyUser(r.data.email, r.data.password)
            setPassword('')
            signIn(u)
            // Only allow redirects inside this app.
            nav(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true })
          } catch (err) {
            setPassword('')
            setErrors({ _: errText(err) })
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="Email" error={errors.email}>
          {(id) => <TextInput id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!errors.email} autoFocus />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(id) => <PasswordInput id={id} autoComplete="current-password" value={password} onChange={setPassword} invalid={!!errors.password} />}
        </Field>
        {errors._ && <p role="alert" className="text-sm text-loss">{errors._}</p>}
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
  const signIn = useAuth((s) => s.signIn)
  const nav = useNavigate()
  const [v, setV] = useState({ email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const upd = (k: keyof typeof v) => (val: string) => setV((s) => ({ ...s, [k]: val }))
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
          try {
            const u = await registerUser(r.data.email, r.data.password)
            setV({ email: '', password: '', confirm: '' })
            signIn(u)
            nav('/', { replace: true })
          } catch (err) {
            setErrors({ _: errText(err) })
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="Email" error={errors.email}>
          {(id) => <TextInput id={id} type="email" autoComplete="username" value={v.email} onChange={(e) => upd('email')(e.target.value)} invalid={!!errors.email} autoFocus />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 10 characters.">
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
  return (
    <AuthCard title="Forgot your password?" subtitle="Local accounts can't be recovered">
      <div className="flex flex-col gap-3 text-sm text-soft">
        <p>Your password isn't stored anywhere, not even on this device, so it can't be shown or emailed to you.</p>
        <p>Email password reset arrives with the Supabase backend (milestone M2). Until then, you can create a new account on this device.</p>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        <Link to="/signup" className="rounded-lg bg-primary px-3 py-2 text-center text-sm font-semibold text-white hover:bg-primary-hover">
          Create a new account
        </Link>
        <Link to="/login" className="text-center text-sm text-soft hover:text-white">
          Back to sign in
        </Link>
      </div>
    </AuthCard>
  )
}
