import { create } from 'zustand'
import type { Session as SbSession } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

/**
 * Signed-in user, mirrored from Supabase Auth. Supabase stores and refreshes
 * the tokens itself; this store never sees or keeps the password.
 */
export interface Session {
  userId: string
  email: string
}

interface AuthState {
  user: Session | null
  /** false until Supabase has told us whether there is a session */
  ready: boolean
  /** true after opening a password-reset link */
  recovery: boolean
  signOut: () => Promise<void>
}

export const useAuth = create<AuthState>()(() => ({
  user: null,
  ready: false,
  recovery: false,
  signOut: async () => {
    await supabase.auth.signOut()
  },
}))

const fromSession = (s: SbSession | null): Session | null => (s ? { userId: s.user.id, email: s.user.email ?? '' } : null)

let started = false
export function initAuth() {
  if (started) return
  started = true
  supabase.auth.getSession().then(({ data }) => useAuth.setState({ user: fromSession(data.session), ready: true }))
  supabase.auth.onAuthStateChange((event, session) => {
    useAuth.setState({ user: fromSession(session), ready: true, ...(event === 'PASSWORD_RECOVERY' ? { recovery: true } : {}) })
  })
}

export const isSessionValid = (u: Session | null): u is Session => !!u
