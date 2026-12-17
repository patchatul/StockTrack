import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY. Copy apps/web/.env.example to .env.local and fill them in.')
}
if (key.startsWith('sb_secret_') || /service_role/.test(key)) {
  throw new Error('A Supabase SECRET key was put in the website config. Use the publishable key, and rotate the secret key in Supabase now.')
}

/** Browser client: publishable key only. Uses PKCE for email links. */
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})
