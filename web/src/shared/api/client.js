
import { getToken, clearToken } from '../auth'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')

export async function api(path, options = {}) {
  const token = getToken()
  const isFormData = options.body instanceof FormData

  const headers = {
    Accept: 'application/json',
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }

  const res = await fetch(`${API_BASE_URL}/api/v1${path}`, {
    ...options,
    headers,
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

// Fetch image/file with authentication token
export async function apiBlob(path) {
  const token = getToken()

  const res = await fetch(`${API_BASE_URL}/api/v1${path}`, {
    headers: {
      Accept: '*/*',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!res.ok) {
    if (res.status === 401 && token) {
      clearToken()
      window.location.reload()
    }

    throw new Error('Unable to load repair photo')
  }

  return res.blob()
}
