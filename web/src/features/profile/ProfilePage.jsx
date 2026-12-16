import { useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when } from '../../shared/format'
import { resizeImage } from '../../shared/image'
import Avatar from '../../shared/components/Avatar'

export default function ProfilePage({ user, refresh }) {
  const [name, setName] = useState(user.name)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(work, done) {
    setMessage('')
    setBusy(true)
    try {
      await work()
      await refresh()
      setMessage(done)
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const save = e => { e.preventDefault(); run(() => api('/profile', { method: 'PATCH', body: JSON.stringify({ name }) }), tr('Profile updated')) }

  function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    run(async () => {
      const image = await resizeImage(file, 256, true)
      await api('/profile/avatar', { method: 'PUT', body: JSON.stringify({ image }) })
    }, tr('Photo updated'))
  }

  const remove = () => run(() => api('/profile/avatar', { method: 'DELETE' }), tr('Photo removed'))

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm border-0 text-center p-4">
          <div className="mx-auto mb-3"><Avatar src={user.avatar} name={user.name} size={120} /></div>
          <h5 className="mb-1">{user.name}</h5>
          <div className="text-muted">{user.email}</div>
          <div className="mt-2">{user.roles.map(r => <span key={r.id} className="badge text-bg-primary me-1">{r.name}</span>)}</div>
          <div className="d-flex gap-2 justify-content-center mt-3">
            <label className={`btn btn-sm btn-outline-primary mb-0 ${busy ? 'disabled' : ''}`}>
              <i className="bi bi-camera" /> {tr('Change photo')}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} disabled={busy} />
            </label>
            {user.avatar && <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={remove}><i className="bi bi-trash" /> {tr('Remove photo')}</button>}
          </div>
        </div>
      </div>
      <div className="col-lg-8">
        <div className="card shadow-sm border-0 p-4 mb-4">
          {message && <div className="alert alert-info">{message}</div>}
          <form onSubmit={save} className="row g-2 align-items-end">
            <div className="col-md-8">
              <label className="form-label small mb-0">{tr('Name')}</label>
              <input className="form-control" required maxLength="255" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="col-md-4"><button className="btn btn-primary w-100" disabled={busy}>{tr('Save')}</button></div>
          </form>
          <dl className="row mt-4 mb-0">
            <dt className="col-sm-4">{tr('Email')}</dt><dd className="col-sm-8">{user.email}</dd>
            <dt className="col-sm-4">{tr('Member since')}</dt><dd className="col-sm-8">{when(user.created_at)}</dd>
            <dt className="col-sm-4">{tr('Last login')}</dt><dd className="col-sm-8">{user.last_login ? when(user.last_login) : tr('Never')}</dd>
          </dl>
        </div>
        <div className="card shadow-sm border-0 p-4">
          <h6>{tr('Permissions')}</h6>
          <div>{user.permissions.map(p => <span key={p} className="badge text-bg-secondary me-1 mb-1">{p}</span>)}</div>
        </div>
      </div>
    </div>
  )
}