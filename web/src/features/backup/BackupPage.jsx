import { getToken } from '../../shared/auth'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function BackupPage() {
  const [rows, setRows] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState('')
  const [password, setPassword] = useState('')

  const load = () => api('/backups').then(setRows).catch(e => setMessage(e.message))
  useEffect(() => { load() }, [])

  async function act(work) {
    setBusy(true)
    setMessage('')
    try {
      await work()
      await load()
    } catch (e) {
      setMessage(e.message)
    } finally {
      setBusy(false)
    }
  }

  function restore(e) {
    e.preventDefault()
    act(async () => {
      const res = await api(`/backups/${target}/restore`, { method: 'POST', body: JSON.stringify({ password }) })
      window.alert(`Restored. Data before restore was saved as ${res.safety}`)
      window.location.reload()
    })
  }

  async function download(name) {
    const res = await fetch(`/api/v1/backups/${name}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${getToken()}` } })
    if (!res.ok) return setMessage('Download failed')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await res.blob())
    a.download = name
    a.click()
  }

  return (
    <div className="mt-4">
      {message && <div className="alert alert-danger">{message}</div>}
      <button className="btn btn-primary mb-3" disabled={busy} onClick={() => act(() => api('/backups', { method: 'POST' }))}>{busy ? 'Working...' : 'Backup now'}</button>
      {target && (
        <form onSubmit={restore} className="alert alert-warning">
          <p>Restore <strong>{target}</strong>? All current data will be replaced.</p>
          <input className="form-control mb-2" type="password" placeholder="Your password" required value={password} onChange={e => setPassword(e.target.value)} />
          <button className="btn btn-danger me-2" disabled={busy}>Restore now</button>
          <button type="button" className="btn btn-secondary" onClick={() => setTarget('')}>Cancel</button>
        </form>
      )}
      <table className="table table-sm align-middle">
        <thead><tr><th>File</th><th>Size (KB)</th><th></th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.name}>
              <td>{r.name}</td><td>{r.size_kb}</td>
              <td className="text-end">
                <button className="btn btn-sm btn-outline-primary me-1" onClick={() => download(r.name)}>Download</button>
                <button className="btn btn-sm btn-outline-warning me-1" disabled={busy} onClick={() => { setTarget(r.name); setPassword('') }}>Restore</button>
                <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => window.confirm(`Delete ${r.name}?`) && act(() => api(`/backups/${r.name}`, { method: 'DELETE' }))}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}