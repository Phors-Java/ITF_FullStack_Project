import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'

const empty = { requester_type: 'staff', requester_name: '', gender: '', department: '', faculty: '', academic_year: '', room: '', item_name: '', issue: '', received_at: '' }

export default function RepairsPage({ user }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(empty)
  const [id, setId] = useState(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const canEdit = user.roles?.some(r => ['admin', 'technician'].includes(r.name))
  const student = form.requester_type === 'student'

  const load = () => api('/repairs').then(setRows).catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  async function send(path, method, body) {
    setError('')
    try {
      await api(path, { method, body: body && JSON.stringify(body) })
      await load()
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }

  const reset = () => { setForm(empty); setId(null) }
  const edit = t => {
    setId(t.id)
    setForm(Object.fromEntries(Object.keys(empty).map(k => [k, t[k] ?? ''])))
    window.scrollTo(0, 0)
  }

  async function submit(e) {
    e.preventDefault()
    const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v || null]))
    if (await send(id ? `/repairs/${id}` : '/repairs', id ? 'PUT' : 'POST', body)) reset()
  }

  const input = (name, label, type = 'text', required = false) => (
    <div className="col-md-3">
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} required={required} value={form[name]} onChange={e => setForm({ ...form, [name]: e.target.value })} />
    </div>
  )
  const select = (name, label, options) => (
    <div className="col-md-3">
      <label className="form-label small mb-0">{tr(label)}</label>
      <select className="form-select" required value={form[name]} onChange={e => setForm({ ...form, [name]: e.target.value })}>
        <option value="" disabled>-</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )

  const shown = rows.filter(t => Object.values(t).join(' ').toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="mt-4">
      <h5>{tr('Repair Tickets')}</h5>
      {error && <div className="alert alert-danger">{error}</div>}
      {canEdit && (
        <form onSubmit={submit} className="row g-2 mb-3">
          {select('requester_type', 'Requester', ['staff', 'lecturer', 'student'])}
          {input('requester_name', 'Name', 'text', true)}
          {student && select('gender', 'Gender', ['male', 'female'])}
          {form.requester_type === 'staff' && input('department', 'Department / Office')}
          {form.requester_type !== 'staff' && input('faculty', 'Faculty', 'text', student)}
          {student && input('academic_year', 'Academic year', 'text', true)}
          {input('room', 'Room')}
          {input('item_name', 'Item / Computer', 'text', true)}
          {input('issue', 'Issue', 'text', true)}
          {input('received_at', student ? 'Date brought in' : 'Repair date', 'date', true)}
          <div className="col-12">
            <button className="btn btn-primary me-2">{tr(id ? 'Save' : 'Add ticket')}</button>
            {id && <button type="button" className="btn btn-secondary" onClick={reset}>{tr('Cancel')}</button>}
          </div>
        </form>
      )}
      <input className="form-control mb-2" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} />
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead><tr>{['#', 'Type', 'Name', 'Item', 'Issue', 'Date in', 'Status', 'Returned', ''].map(h => <th key={h}>{tr(h)}</th>)}</tr></thead>
          <tbody>
            {shown.map(t => (
              <tr key={t.id}>
                <td>{t.id}</td><td>{t.requester_type}</td><td>{t.requester_name}</td><td>{t.item_name}</td><td>{t.issue}</td><td>{t.received_at}</td>
                <td><span className={`badge ${t.status === 'completed' ? 'bg-success' : 'bg-warning text-dark'}`}>{t.status}</span></td>
                <td>{t.returned_at || '-'}</td>
                <td className="text-nowrap">
                  {canEdit && <button className="btn btn-sm btn-outline-secondary me-1" onClick={() => edit(t)}>{tr('Edit')}</button>}
                  {user.roles?.some(r => r.name === 'admin') && <button className="btn btn-sm btn-outline-danger me-1" onClick={() => window.confirm('Delete this ticket?') && send(`/repairs/${t.id}`, 'DELETE')}>{tr('Delete')}</button>}
                  {canEdit && t.status === 'pending' && <button className="btn btn-sm btn-outline-success" onClick={() => send(`/repairs/${t.id}/complete`, 'PATCH')}>{tr('Complete')}</button>}
                  {canEdit && t.status === 'completed' && !t.returned_at && t.requester_type === 'student' && <button className="btn btn-sm btn-outline-primary" onClick={() => send(`/repairs/${t.id}/return`, 'PATCH')}>{tr('Returned')}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}