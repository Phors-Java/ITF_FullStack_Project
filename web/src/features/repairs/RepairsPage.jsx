import { tr } from '../../shared/i18n'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

const empty = { requester_type: 'staff', requester_name: '', gender: '', department: '', faculty: '', academic_year: '', room: '', item_name: '', issue: '', received_at: '' }

export default function RepairsPage({ user }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(empty)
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

  async function submit(e) {
    e.preventDefault()
    const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v || null]))
    if (await send('/repairs', 'POST', body)) setForm(empty)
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
        <option value="" disabled>Select</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  )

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
          <div className="col-12"><button className="btn btn-primary">{tr('Add ticket')}</button></div>
        </form>
      )}
      <div className="table-responsive">
        <table className="table table-sm align-middle">
          <thead><tr><th>#</th><th>{tr('Type')}</th><th>{tr('Name')}</th><th>{tr('Item')}</th><th>{tr('Issue')}</th><th>{tr('Date in')}</th><th>{tr('Status')}</th><th>{tr('Returned')}</th><th></th></tr></thead>
          <tbody>
            {rows.map(t => (
              <tr key={t.id}>
                <td>{t.id}</td><td>{t.requester_type}</td><td>{t.requester_name}</td><td>{t.item_name}</td><td>{t.issue}</td><td>{t.received_at}</td>
                <td><span className={`badge ${t.status === 'completed' ? 'bg-success' : 'bg-warning text-dark'}`}>{t.status}</span></td>
                <td>{t.returned_at || '-'}</td>
                <td>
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