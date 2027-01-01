export const resolveApiBaseUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim()
  const normalizedConfiguredUrl = configuredUrl
    .replace(/\/+$/, '')
    .replace(/\/api$/, '')

  if (
    normalizedConfiguredUrl === 'https://bindya-interior-store-management.onrender.com'
  ) {
    return 'https://bindya-interior-store-management-backend-9mam.onrender.com'
  }

  return normalizedConfiguredUrl ||
    'https://bindya-interior-store-management-backend-9mam.onrender.com'
}

export const isServerUnavailable = (error) => {
  const message = error instanceof Error
    ? error.message
    : String(error || '')

  return /\b(502|503|504)\b|fetch failed|failed to fetch|unable to connect|networkerror|server unavailable/i.test(message)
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
      if (attempt < attempts && (
        isServerUnavailable(error) ||
        /err_failed|network/i.test(error instanceof Error ? error.message : '')
      )) {
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt))
        continue
      }

      throw new Error(
        error instanceof Error && error.message
          ? error.message
          : 'Unable to connect to the backend.'
      )
    }
  }
}