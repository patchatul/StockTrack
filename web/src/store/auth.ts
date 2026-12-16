import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { SESSION_DAYS } from '../lib/localAuth'

/**
 * The signed-in session. Holds only the account id, email and an expiry:
 * never the password or its hash. Passwords are checked in lib/localAuth.ts.
 */
export interface Session {
  userId: string
  email: string
  expiresAt: number
}

interface AuthState {
  user: Session | null
  signIn: (u: { id: string; email: string }) => void
  signOut: () => void
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      signIn: (u) => set({ user: { userId: u.id, email: u.email, expiresAt: Date.now() + SESSION_DAYS * 86_400_000 } }),
      signOut: () => set({ user: null }),
    }),
    {
      name: 'stocktrack:session',
      version: 2,
      partialize: (s) => ({ user: s.user }),
      migrate: () => ({ user: null }), // drop old demo sessions
      onRehydrateStorage: () => (state) => {
        if (state?.user && state.user.expiresAt < Date.now()) state.signOut()
      },
    },
  ),
)

export const isSessionValid = (u: Session | null): u is Session => !!u && u.expiresAt > Date.now()
