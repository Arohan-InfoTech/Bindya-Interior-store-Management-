import { useState } from 'react'
import { Link } from 'react-router-dom'
import styles from '../Styles/createaccount.module.css'
import { resolveApiBaseUrl } from '../api'

const API_BASE_URL = resolveApiBaseUrl()
const REGISTER_URL = `${API_BASE_URL}/api/users/register`

const requestRegistration = async (username, password) => {
  const response = await fetch(REGISTER_URL, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ UserName: username, Password: password }),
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
    throw new Error(payload.message || `The request failed (${response.status}).`)
  }

  return payload
}

const CreateAccount = () => {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFeedback(null)

    const form = event.currentTarget
    const formData = new FormData(form)
    const username = String(formData.get('username') || '').trim()
    const password = String(formData.get('password') || '')

    setIsSubmitting(true)
    try {
      await requestRegistration(username, password)
      form.reset()
      setFeedback({ type: 'success', message: 'Account created successfully.' })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Account creation failed. Please try again.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="create-account-title">
        <p className={styles.brandName}>BINDYA INTERIORS</p>
        <h1 className={styles.title} id="create-account-title">Create your account</h1>
        <p className={styles.description}>
          Set up your sign-in details to get started.
        </p>

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.field}>
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="Choose a username"
              maxLength={50}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="Create a password"
              minLength={8}
              required
            />
            <span className={styles.hint}>Choose a password you have not used elsewhere.</span>
          </div>

          {feedback && (
            <p
              className={feedback.type === 'error' ? styles.errorMessage : styles.successMessage}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              {feedback.message}
            </p>
          )}

          <button className={styles.submitButton} type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account...' : 'Create account'}
            <span aria-hidden="true">→</span>
          </button>
        </form>

        <p className={styles.signInPrompt}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  )
}

export default CreateAccount
