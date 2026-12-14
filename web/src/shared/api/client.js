export async function api(path, options = {}) {
  const token = localStorage.getItem('token')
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
      localStorage.removeItem('token')
      window.location.reload()
    }
    throw new Error(data.message || 'Request failed')
  }
  return data
}