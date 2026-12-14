import RepairsPage from './features/repairs/RepairsPage'
import UsersPage from './features/users/UsersPage'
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
  if (!user) return <Login onLogin={() => api('/auth/me').then(setUser)} />

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center">
        <h4>Welcome, {user.name}</h4>
        <button className="btn btn-outline-danger" onClick={logout}>Sign out</button>
      </div>
      <RepairsPage user={user} />
      {user.roles?.some(r => r.name === 'admin') && <UsersPage me={user} />}
    </div>
  )
}