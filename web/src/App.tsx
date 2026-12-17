import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router'
import { AppShell } from './components/AppShell'
import { EmptyState } from './components/ui'
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage } from './pages/AuthPages'
import { HoldingsPage } from './pages/HoldingsPage'
import { ImportPage } from './pages/ImportPage'
import { PortfolioPage } from './pages/PortfolioPage'
import { SettingsPage } from './pages/SettingsPage'
import { TickerPage } from './pages/TickerPage'
import { isSessionValid, useAuth } from './store/auth'

function PublicOnly({ children }: { children: React.ReactNode }) {
  const user = useAuth((s) => s.user)
  const ready = useAuth((s) => s.ready)
  if (!ready) return null
  return isSessionValid(user) ? <Navigate to="/" replace /> : <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
        <Route path="/signup" element={<PublicOnly><SignupPage /></PublicOnly>} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<AppShell />}>
          <Route index element={<PortfolioPage />} />
          <Route path="holdings" element={<HoldingsPage />} />
          <Route path="stock/:symbol" element={<TickerPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<EmptyState title="Page not found" action={<Link to="/" className="text-white underline">Go to portfolio</Link>} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
