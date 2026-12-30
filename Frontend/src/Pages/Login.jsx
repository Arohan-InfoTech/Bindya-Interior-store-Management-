import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import styles from '../Styles/createaccount.module.css'
import { resolveApiBaseUrl } from '../api'

const API_BASE_URL = resolveApiBaseUrl()
const LOGIN_URL = `${API_BASE_URL}/api/users/login`

const Login = () => {
  const navigate = useNavigate()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setErrorMessage('')

    const formData = new FormData(event.currentTarget)
    const UserName = String(formData.get('username') || '').trim()
    const Password = String(formData.get('password') || '')

    setIsSubmitting(true)
    try {
      const response = await fetch(LOGIN_URL, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ UserName, Password }),
      })
      const responseText = await response.text()
      let payload = {}

      if (responseText) {
        try {
          payload = JSON.parse(responseText)
        } catch {
          throw new Error('The backend returned an invalid response.')
        }
      }

      if (!response.ok) {
        throw new Error(payload.message || `Sign in failed (${response.status}).`)
      }

      navigate('/dashboard', { replace: true })
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Sign in failed. Please try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <p className={styles.brandName}>BINDYA INTERIORS</p>
        <h1 className={styles.title} id="login-title">Welcome back</h1>
        <p className={styles.description}>Sign in to continue to your store workspace.</p>

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="Enter your username"
              maxLength={50}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              required
            />
          </div>

          {errorMessage && (
            <p className={styles.errorMessage} role="alert">{errorMessage}</p>
          )}

          <button className={styles.submitButton} type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in...' : 'Sign in'}
            <span aria-hidden="true">→</span>
          </button>
        </form>

        <p className={styles.signInPrompt}>
          Don't have an account? <Link to="/create-account">Create account</Link>
        </p>
      </section>
    </main>
  )
}

export default Login
