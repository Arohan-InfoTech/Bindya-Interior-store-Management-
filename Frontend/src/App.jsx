import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Navbar from './Components/Navbar'
import Navbar2 from './Components/Navbar2'
import Billing from './Pages/Billing'
import Dashboard from './Pages/Dashboard'
import Purchase from './Pages/Purchase'
import Quotation from './Pages/Quotation'
import Stock from './Pages/Stock'
import styles from './Styles/dashboard.module.css'

const Workspace = () => {
  return (
    <div className={styles.dashboard}>
      <Navbar />
      <div className={styles.content}>
        <Navbar2 />
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="quotations" element={<Quotation />} />
          <Route path="stock" element={<Stock />} />
          <Route path="billing" element={<Billing />} />
          <Route path="purchase-status" element={<Purchase />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </div>
    </div>
  )
}

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Navigate to="/dashboard" replace />} />
      <Route path="/create-account" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard/*" element={<Workspace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  </BrowserRouter>
)

export default App
