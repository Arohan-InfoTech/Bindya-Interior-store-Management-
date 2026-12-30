export const resolveApiBaseUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim()
  if (configuredUrl) return configuredUrl.replace(/\/+$/, '')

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