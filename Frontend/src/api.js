export const resolveApiBaseUrl = () => {
  if (typeof window === 'undefined') return ''

  const hostname = window.location.hostname
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return 'http://127.0.0.1:3000'
  }

  // Ignore stale cross-origin VITE_API_URL values on Render. The static service
  // proxies /api/* to the backend, so browser requests stay same-origin.
  if (hostname.endsWith('.onrender.com')) return ''

  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim()
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '')

  // Use same-origin API requests on Render. render.yaml rewrites /api/*
  // to the backend service, avoiding browser CORS and cross-site cookies.
  return ''
}