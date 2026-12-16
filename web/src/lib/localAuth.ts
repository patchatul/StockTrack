/**
 * Local (this-device-only) email + password accounts, used until Supabase Auth (M2).
 *
 * What is stored in localStorage:
 *   - email, a random 16-byte salt, and PBKDF2-SHA256 (600,000 iterations) of the password.
 *   - NEVER the password itself, in any form that can be reversed.
 * The password only exists in memory while a form is being submitted, is never logged,
 * and is never sent over the network.
 */

const USERS_KEY = 'stocktrack:users:v1'
const ATTEMPTS_KEY = 'stocktrack:login-attempts:v1'
export const PBKDF2_ITERATIONS = 600_000 // OWASP 2023+ recommendation for PBKDF2-HMAC-SHA256
export const SESSION_DAYS = 7
const MAX_ATTEMPTS = 5

export interface StoredUser {
  id: string
  email: string
  salt: string
  hash: string
  iterations: number
  createdAt: string
}

export class AuthError extends Error {}

const enc = new TextEncoder()
const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const normEmail = (e: string) => e.trim().toLowerCase()

/** Random hex id. Uses getRandomValues, which also works on plain-http LAN addresses. */
export function randomId(bytes = 16): string {
  const a = new Uint8Array(bytes)
  crypto.getRandomValues(a)
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('')
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle
  if (!s) throw new AuthError('Secure sign-in needs a secure address (https:// or localhost). Open the app that way and try again.')
  return s
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await subtle().importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256)
  return new Uint8Array(bits)
}

/** Compares every byte so the time taken doesn't reveal where a mismatch is. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
const users = () => readJSON<Record<string, StoredUser>>(USERS_KEY, {})
const saveUsers = (u: Record<string, StoredUser>) => localStorage.setItem(USERS_KEY, JSON.stringify(u))

/* ----------------------------- failed-attempt lockout ----------------------------- */

type Attempts = Record<string, { count: number; lockedUntil: number }>

function checkLock(email: string) {
  const a = readJSON<Attempts>(ATTEMPTS_KEY, {})[email]
  if (a && a.lockedUntil > Date.now()) {
    const secs = Math.ceil((a.lockedUntil - Date.now()) / 1000)
    throw new AuthError(`Too many failed attempts. Try again in ${secs < 60 ? `${secs} seconds` : `${Math.ceil(secs / 60)} minutes`}.`)
  }
}

function recordFailure(email: string) {
  const all = readJSON<Attempts>(ATTEMPTS_KEY, {})
  const count = (all[email]?.count ?? 0) + 1
  // After 5 failures: lock 30 s, then 1 min, 2 min, … up to 15 min.
  const lockMs = count >= MAX_ATTEMPTS ? Math.min(30_000 * 2 ** (count - MAX_ATTEMPTS), 15 * 60_000) : 0
  all[email] = { count, lockedUntil: lockMs ? Date.now() + lockMs : 0 }
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(all))
}

function clearFailures(email: string) {
  const all = readJSON<Attempts>(ATTEMPTS_KEY, {})
  delete all[email]
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(all))
}

/* ------------------------------------ public API ------------------------------------ */

export interface AuthUser {
  id: string
  email: string
}

export async function registerUser(emailIn: string, password: string): Promise<AuthUser> {
  const email = normEmail(emailIn)
  const all = users()
  if (all[email]) throw new AuthError('An account with this email already exists on this device. Sign in instead.')
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const hash = await derive(password, salt, PBKDF2_ITERATIONS)
  const user: StoredUser = { id: randomId(), email, salt: toB64(salt), hash: toB64(hash), iterations: PBKDF2_ITERATIONS, createdAt: new Date().toISOString() }
  saveUsers({ ...all, [email]: user })
  return { id: user.id, email }
}

const GENERIC = 'Email or password is incorrect.'
const DUMMY_SALT = new Uint8Array(16)

export async function verifyUser(emailIn: string, password: string): Promise<AuthUser> {
  const email = normEmail(emailIn)
  checkLock(email)
  const u = users()[email]
  // Unknown email still does the full hash so both cases take the same time and give the same message.
  const hash = await derive(password, u ? fromB64(u.salt) : DUMMY_SALT, u?.iterations ?? PBKDF2_ITERATIONS)
  if (!u || !sameBytes(hash, fromB64(u.hash))) {
    recordFailure(email)
    throw new AuthError(GENERIC)
  }
  clearFailures(email)
  return { id: u.id, email }
}

export async function changePassword(emailIn: string, current: string, next: string): Promise<void> {
  const email = normEmail(emailIn)
  await verifyUser(email, current).catch(() => {
    throw new AuthError('Current password is incorrect.')
  })
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const hash = await derive(next, salt, PBKDF2_ITERATIONS)
  const all = users()
  all[email] = { ...all[email], salt: toB64(salt), hash: toB64(hash), iterations: PBKDF2_ITERATIONS }
  saveUsers(all)
}

/** Deletes the account and everything stored for it on this device. Requires the password. */
export async function deleteAccount(emailIn: string, password: string): Promise<void> {
  const email = normEmail(emailIn)
  const u = await verifyUser(email, password).catch(() => {
    throw new AuthError('Password is incorrect.')
  })
  const all = users()
  delete all[email]
  saveUsers(all)
  clearFailures(email)
  localStorage.removeItem(`stocktrack:db:v1:${u.id}`)
}
