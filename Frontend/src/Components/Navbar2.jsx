import { useState } from 'react'
import styles from '../Styles/navbar2.module.css'
import { useNavigate } from 'react-router-dom'
import { resolveApiBaseUrl } from '../api'

const API_BASE_URL = resolveApiBaseUrl()

const Navbar2 = ({ currentUser }) => {
  const navigate = useNavigate()
  const [logoutError, setLogoutError] = useState('')

  const handleLogout = async () => {
    setLogoutError('')
    try {
      const response = await fetch(`${API_BASE_URL}/api/users/logout`, {
        method: 'POST',
        credentials: 'include',
      })
      if (!response.ok) {
        throw new Error(`Sign out failed (${response.status}).`)
      }
      navigate('/login', { replace: true })
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : 'Sign out failed. Please try again.',
      )
    }
  }

  return (
    <header className={styles.navbar2}>
      <div className={styles.brand}>
        <span className={styles.brandMark} aria-hidden="true">B</span>
        <div className={styles.brandDetails}>
          <span className={styles.brandCaption}>STORE MANAGEMENT</span>
          <span className={styles.Brandname}>Bindya Interiors</span>
        </div>
      </div>
      <div className={styles.accountActions}>
        <button
            className={styles.createUserButton}
            type="button"
            title="Create user account"
            aria-label="Create user account"
            onClick={() => navigate('/dashboard/create-account')}
          >
            <span aria-hidden="true">+</span>
            <span>Create user account</span>
          </button>
        <div className={styles.loggedinuser} aria-label="Signed in user">
          <span className={styles.userAvatar} aria-hidden="true">
            {currentUser?.UserName?.charAt(0).toUpperCase() || 'U'}
          </span>
          <span className={styles.userDetails}>
            <span className={styles.userName}>{currentUser?.UserName || 'Signed in user'}</span>
            <span className={styles.userRole}>
              {currentUser?.role === 'admin' ? 'Administrator' : 'Store account'}
            </span>
          </span>
        </div>
        <button className={styles.logoutButton} type="button" onClick={handleLogout}>
          Sign out
        </button>
        {logoutError && <span className={styles.logoutError} role="alert">{logoutError}</span>}
      </div>
    </header>
  )
}

export default Navbar2