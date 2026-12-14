import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function BackupPage() {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => api('/backups').then(setRows).catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  async function create() {
    setBusy(true)
    setError('')
    try {
      await api('/backups', { method: 'POST' })
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function download(name) {
    const res = await fetch(`/api/v1/backups/${name}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` } })
    if (!res.ok) return setError('Download failed')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await res.blob())
    a.download = name
    a.click()
  }

  return (
    <div className="mt-4">
      {error && <div className="alert alert-danger">{error}</div>}
      <button className="btn btn-primary mb-3" onClick={create} disabled={busy}>{busy ? 'Backing up...' : 'Backup now'}</button>
      <table className="table table-sm">
        <thead><tr><th>File</th><th>Size (KB)</th><th></th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.name}>
              <td>{r.name}</td><td>{r.size_kb}</td>
              <td><button className="btn btn-sm btn-outline-primary" onClick={() => download(r.name)}>Download</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}