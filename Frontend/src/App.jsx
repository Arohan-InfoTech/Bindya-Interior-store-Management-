import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Navbar from './Components/Navbar'
import Navbar2 from './Components/Navbar2'
import Billing from './Pages/Billing'
import CreateAccount from './Pages/CreateAccount'
import Dashboard from './Pages/Dashboard'
import Login from './Pages/Login'
import Purchase from './Pages/Purchase'
import Quotation from './Pages/Quotation'
import Stock from './Pages/Stock'
import styles from './Styles/dashboard.module.css'
import { resolveApiBaseUrl } from './api'

const API_BASE_URL = resolveApiBaseUrl()

const AuthenticatedWorkspace = () => {
  const [authStatus, setAuthStatus] = useState('checking')
  const [currentUser, setCurrentUser] = useState(null)

  useEffect(() => {
    let active = true

    fetch(`${API_BASE_URL}/api/users/me`, { credentials: 'include' })
      .then(async (response) => {
        if (response.status === 401) {
          if (active) setAuthStatus('signed-out')
          return
        }
        if (!response.ok) {
          throw new Error(`Could not verify session (${response.status}).`)
        }
        const user = await response.json()
        if (!user || typeof user.role !== 'string') {
          throw new Error('The server returned an invalid session.')
        }
        if (active) {
          setCurrentUser(user)
          setAuthStatus('authenticated')
        }
      })
      .catch(() => {
        if (active) setAuthStatus('unavailable')
      })

    return () => {
      active = false
    }
  }, [])

  if (authStatus === 'checking') {
    return <main className={styles.authStatus}>Checking your session...</main>
  }
  if (authStatus === 'signed-out') {
    return <Navigate to="/login" replace />
  }
  if (authStatus === 'unavailable') {
    return (
      <main className={styles.authStatus} role="alert">
        Could not reach the server to verify your sign-in. Please refresh and try again.
      </main>
    )
  }

  return (
    <div className={styles.dashboard}>
      <Navbar />
      <div className={styles.content}>
        <Navbar2 currentUser={currentUser} />
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="quotations" element={<Quotation />} />
          <Route path="stock" element={<Stock />} />
          <Route path="billing" element={<Billing />} />
          <Route path="purchase-status" element={<Purchase />} />
          <Route path="create-account" element={<CreateAccount />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </div>
    </div>
  )
}

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/create-account" element={<CreateAccount />} />
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/dashboard/*" element={<AuthenticatedWorkspace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  </BrowserRouter>
)

export default App
