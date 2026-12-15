import { tr } from '../i18n'
import { useEffect, useState } from 'react'
import { api } from '../api/client'

export default function CrudPage({ resource, title, fields, canEdit, canDelete }) {
  const empty = Object.fromEntries(fields.map(f => [f.name, '']))
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(empty)
  const [id, setId] = useState(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  const load = () => api(`/data/${resource}`).then(setRows).catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  const reset = () => { setForm(empty); setId(null) }

  async function submit(e) {
    e.preventDefault()
    setError('')
    const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === '' ? null : v]))
    try {
      await api(`/data/${resource}${id ? '/' + id : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) })
      reset()
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function remove(rowId) {
    if (!window.confirm('Delete this record? Its history is removed too.')) return
    try {
      await api(`/data/${resource}/${rowId}`, { method: 'DELETE' })
      reset()
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  function edit(row) {
    setId(row.id)
    setForm(Object.fromEntries(fields.map(f => {
      const v = String(row[f.name] ?? '')
      return [f.name, f.type === 'datetime-local' ? v.replace(' ', 'T').slice(0, 16) : v]
    })))
  }

  const shown = rows.filter(r => fields.some(f => String(r[f.name] ?? '').toLowerCase().includes(search.toLowerCase())))

  function exportCsv() {
    const cell = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`
    const lines = [fields.map(f => f.label), ...shown.map(r => fields.map(f => r[f.name]))].map(l => l.map(cell).join(','))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' }))
    a.download = `${resource}.csv`
    a.click()
  }

  return (
    <div className="mt-4">
      <h5>{tr(title)}</h5>
      {error && <div className="alert alert-danger">{error}</div>}
      {canEdit && (
        <form onSubmit={submit} className="row g-2 mb-3">
          {fields.map(f => (
            <div className="col-md-3" key={f.name}>
              <label className="form-label small mb-0">{tr(f.label)}</label>
              {f.options ? (
                <select className="form-select" required value={form[f.name]} onChange={e => setForm({ ...form, [f.name]: e.target.value })}>
                  <option value="" disabled>Select</option>
                  {f.options.map(o => <option key={o}>{o}</option>)}
                </select>
              ) : (
                <input className="form-control" type={f.type || 'text'} step={f.step} min="0" required={f.name !== 'note'} value={form[f.name]} onChange={e => setForm({ ...form, [f.name]: e.target.value })} />
              )}
            </div>
          ))}
          <div className="col-12">
            <button className="btn btn-primary me-2">{tr(id ? 'Save' : 'Add')}</button>
            {id && <button type="button" className="btn btn-secondary" onClick={reset}>{tr('Cancel')}</button>}
          </div>
        </form>
      )}
      <div className="d-flex gap-2 mb-2">
        <input className="form-control" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} />
        <button className="btn btn-outline-secondary text-nowrap" onClick={exportCsv}>{tr('Export CSV')}</button>
      </div>
      <div className="table-responsive">
        <table className="table table-sm">
          <thead><tr>{fields.map(f => <th key={f.name}>{tr(f.label)}</th>)}<th></th></tr></thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id}>
                {fields.map(f => <td key={f.name}>{r[f.name]}</td>)}
                <td>{canEdit && <button className="btn btn-sm btn-outline-primary" onClick={() => edit(r)}>{tr('Edit')}</button>}{canDelete && <button className="btn btn-sm btn-outline-danger ms-1" onClick={() => remove(r.id)}>{tr('Delete')}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}