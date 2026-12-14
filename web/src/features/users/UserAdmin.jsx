import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import UsersPage from './UsersPage'

const empty = { name: '', email: '', password: '', role: '' }

export default function UserAdmin({ me }) {
  const [data, setData] = useState({ roles: [], permissions: [] })
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(empty)
  const [change, setChange] = useState({ id: '', role: '' })
  const [version, setVersion] = useState(0)
  const [message, setMessage] = useState('')

  const load = () => Promise.all([api('/roles'), api('/users')])
    .then(([r, u]) => { setData(r); setUsers(u) })
    .catch(e => setMessage(e.message))
  useEffect(() => { load() }, [])

  async function send(path, method, body) {
    setMessage('')
    try {
      await api(path, { method, body: JSON.stringify(body) })
      await load()
      setVersion(v => v + 1)
      setMessage('Saved')
      return true
    } catch (e) {
      setMessage(e.message)
      return false
    }
  }

  const input = (name, type, label) => (
    <div className="col-md-3">
      <input className="form-control" type={type} placeholder={label} required value={form[name]} onChange={e => setForm({ ...form, [name]: e.target.value })} />
    </div>
  )
  const roleSelect = (value, onChange) => (
    <select className="form-select" required value={value} onChange={e => onChange(e.target.value)}>
      <option value="" disabled>Role</option>
      {data.roles.map(r => <option key={r.id}>{r.name}</option>)}
    </select>
  )

  function toggle(role, permission) {
    const names = role.permissions.map(p => p.name)
    const next = names.includes(permission) ? names.filter(n => n !== permission) : [...names, permission]
    send(`/roles/${role.id}/permissions`, 'PUT', { permissions: next })
  }

  return (
    <div className="mt-4">
      {message && <div className="alert alert-info">{message}</div>}

      <h5>New user</h5>
      <form className="row g-2" onSubmit={async e => { e.preventDefault(); if (await send('/users', 'POST', form)) setForm(empty) }}>
        {input('name', 'text', 'Name')}
        {input('email', 'email', 'Email')}
        {input('password', 'password', 'Password (min 8)')}
        <div className="col-md-2">{roleSelect(form.role, role => setForm({ ...form, role }))}</div>
        <div className="col-md-1"><button className="btn btn-primary">Add</button></div>
      </form>

      <h5 className="mt-4">Change role</h5>
      <form className="row g-2" onSubmit={e => { e.preventDefault(); send(`/users/${change.id}/role`, 'PATCH', { role: change.role }) }}>
        <div className="col-md-4">
          <select className="form-select" required value={change.id} onChange={e => setChange({ ...change, id: e.target.value })}>
            <option value="" disabled>User</option>
            {users.filter(u => u.id !== me.id).map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select>
        </div>
        <div className="col-md-3">{roleSelect(change.role, role => setChange({ ...change, role }))}</div>
        <div className="col-md-2"><button className="btn btn-outline-primary">Change</button></div>
      </form>

      <UsersPage key={version} me={me} />

      <h5 className="mt-4">Role permissions</h5>
      <div className="row">
        {data.roles.filter(r => r.name !== 'admin').map(role => (
          <div className="col-md-4" key={role.id}>
            <h6>{role.name}</h6>
            {data.permissions.map(p => (
              <label className="form-check d-block" key={p}>
                <input className="form-check-input" type="checkbox" checked={role.permissions.some(x => x.name === p)} onChange={() => toggle(role, p)} />
                <span className="form-check-label">{p}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}