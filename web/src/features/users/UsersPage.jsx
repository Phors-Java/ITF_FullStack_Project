import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function UsersPage({ me }) {
  const [users, setUsers] = useState([])
  const [error, setError] = useState('')

  const load = () => api('/users').then(setUsers).catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  async function toggle(u) {
    if (!window.confirm(`Turn ${u.is_active ? 'OFF' : 'ON'} ${u.name}?`)) return
    setError('')
    try {
      await api(`/users/${u.id}/active`, { method: 'PATCH', body: JSON.stringify({ is_active: !u.is_active }) })
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="mt-4">
      <h5>Users</h5>
      {error && <div className="alert alert-danger">{error}</div>}
      <table className="table table-hover align-middle">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {users.map(u => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.roles.map(r => r.name).join(', ')}</td>
              <td><span className={`badge ${u.is_active ? 'bg-success' : 'bg-secondary'}`}>{u.is_active ? 'ON' : 'OFF'}</span></td>
              <td>
                {u.id !== me.id && (
                  <button className={`btn btn-sm ${u.is_active ? 'btn-outline-danger' : 'btn-outline-success'}`} onClick={() => toggle(u)}>
                    {u.is_active ? 'Turn OFF' : 'Turn ON'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}