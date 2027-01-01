export const resolveApiBaseUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim()
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '').replace(/\/api$/, '')

  if (typeof window === 'undefined') return ''

  const hostname = window.location.hostname
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return 'http://127.0.0.1:3000'
  }

  if (hostname.endsWith('.onrender.com')) {
    return 'https://bindya-interior-store-management.onrender.com'
  }

  return ''
}

export const requestApi = async (url, options = {}) => {
  const attempts = 3

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { credentials: 'include', ...options })
      const responseText = await response.text()
      let payload = {}

      if (responseText) {
        try {
          payload = JSON.parse(responseText)
        } catch {
          throw new Error('The backend returned an invalid response.')
        }
      }

      if ([502, 503, 504].includes(response.status) && attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt))
        continue
      }

      if (!response.ok) {
        throw new Error(payload.message || `The request failed (${response.status}).`)
      }

      return payload
    } catch (error) {
      if (attempt === attempts) {
        throw new Error(
          error instanceof Error && error.message
            ? error.message
            : 'Unable to connect to the backend.'
        )
      }

      await new Promise((resolve) => setTimeout(resolve, 800 * attempt))
    }
  }
}