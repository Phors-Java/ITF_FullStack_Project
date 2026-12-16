import { getToken, clearToken } from '../auth'
export async function api(path, options = {}) {
  const token = getToken()
  const res = await fetch('/api/v1' + path, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && token) {
      clearToken()
      window.location.reload()
    }
    throw new Error(data.message || 'Request failed')
  }
  return data
}