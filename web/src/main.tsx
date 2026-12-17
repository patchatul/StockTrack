import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter' // self-hosted: no requests to third-party font servers
import App from './App'
import { setMockUser } from './api/mockApi'
import { usingMockData } from './api'

// With the backend on, data lives in Supabase. Remove leftovers from the browser-only
// versions: demo portfolios and the old local-account password hashes.
if (!usingMockData) {
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('stocktrack:db:v1') || k === 'stocktrack:users:v1' || k === 'stocktrack:login-attempts:v1') localStorage.removeItem(k)
  }
}
import { initAuth, isSessionValid, useAuth } from './store/auth'
import './index.css'

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } })

// Load the signed-in account's data, and drop every cached query when the account changes
// so one account's data can never show up for another.
const syncUser = () => {
  const u = useAuth.getState().user
  // Demo mode only: load this account's in-browser data
  if (usingMockData) setMockUser(isSessionValid(u) ? u.userId : null)
  queryClient.clear()
}
initAuth()
syncUser()
let lastId = useAuth.getState().user?.userId
useAuth.subscribe((s) => {
  if (s.user?.userId === lastId) return
  lastId = s.user?.userId
  syncUser()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
