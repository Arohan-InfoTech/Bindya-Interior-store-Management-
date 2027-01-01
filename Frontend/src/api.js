export const resolveApiBaseUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim()
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '').replace(/\/api$/, '')
  return ''
}

export const isServerUnavailable = (error) =>
  error instanceof Error &&
  /server unavailable|timed out|unable to connect|network|failed to fetch/i.test(error.message)

export const requestApi = async (url, options = {}) => {
  const method = String(options.method || 'GET').toUpperCase()
  const isGet = method === 'GET'
  const attempts = isGet ? 3 : 1
  const timeoutMs = 12000

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetch(url, {
        credentials: 'include',
        ...options,
        signal: controller.signal,
      })
      clearTimeout(timeout)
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
        if ([502, 503, 504].includes(response.status)) {
          throw new Error('Server unavailable, please retry.')
        }
        throw new Error(payload.message || `The request failed (${response.status}).`)
      }

      return payload
    } catch (error) {
      clearTimeout(timeout)
      const isNetworkFailure =
        error?.name === 'AbortError' ||
        error instanceof TypeError ||
        /server unavailable|failed to fetch|network/i.test(error?.message || '')

      if (isGet && isNetworkFailure && attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt))
        continue
      }

      if (isNetworkFailure) throw new Error('Server unavailable, please retry.')
      if (error instanceof Error && /server unavailable/i.test(error.message)) throw error
      throw new Error(
        error instanceof Error && error.message
          ? error.message
          : 'Unable to connect to the backend.'
      )
    }
  }
}