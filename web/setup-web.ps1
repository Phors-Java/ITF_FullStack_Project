if (-not (Test-Path "package.json")) { Write-Error "Run inside web"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

npm install
npm install bootstrap

Save-File "vite.config.js" @'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
})
'@

Save-File "src/shared/api/client.js" @'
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
'@

Save-File "src/features/auth/Login.jsx" @'
import { useState } from 'react'
import { api } from '../../shared/api/client'

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
      localStorage.setItem('token', data.token)
      onLogin(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card shadow-sm mx-auto mt-5 p-4" style={{ maxWidth: 380 }}>
      <h4 className="mb-3">Campus IT Login</h4>
      {error && <div className="alert alert-danger">{error}</div>}
      <input className="form-control mb-2" type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
      <input className="form-control mb-3" type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
    </form>
  )
}
'@

Save-File "src/App.jsx" @'
import { useEffect, useState } from 'react'
import Login from './features/auth/Login'
import { api } from './shared/api/client'

export default function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!localStorage.getItem('token'))

  useEffect(() => {
    if (!localStorage.getItem('token')) return
    api('/auth/me').then(setUser).catch(() => {}).finally(() => setLoading(false))
  }, [])

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    localStorage.removeItem('token')
    setUser(null)
  }

  if (loading) return <p className="text-center mt-5">Loading...</p>
  if (!user) return <Login onLogin={setUser} />

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center">
        <h4>Welcome, {user.name}</h4>
        <button className="btn btn-outline-danger" onClick={logout}>Sign out</button>
      </div>
    </div>
  )
}
'@

Save-File "src/main.jsx" @'
import { createRoot } from 'react-dom/client'
import 'bootstrap/dist/css/bootstrap.min.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)
'@