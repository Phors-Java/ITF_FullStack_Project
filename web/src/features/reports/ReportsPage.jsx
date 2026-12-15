import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { branding } from '../../shared/theme/branding'

const categories = [
  { id: 'equipment', label: 'Equipment', perm: 'assets.view', filters: ['floor', 'q'] },
  { id: 'inspections', label: 'Inspections', perm: 'assets.view', filters: ['from', 'to', 'floor'] },
  { id: 'labs', label: 'Labs', perm: 'labs.view', filters: ['lab'] },
  { id: 'repairs', label: 'Repairs', perm: 'repairs.view', filters: ['from', 'to', 'requester_type', 'status', 'q'] },
  { id: 'speed', label: 'Speed', perm: 'speed_logs.view', filters: ['floor', 'from', 'to'] },
  { id: 'events', label: 'Calendar events', perm: 'events.view', filters: ['from', 'to', 'status', 'q'] },
]
const statuses = { repairs: ['pending', 'completed'], events: ['planned', 'designing', 'done'] }

export default function ReportsPage({ user }) {
  const available = categories.filter(c => user.is_admin || user.permissions.includes(c.perm))
  const [category, setCategory] = useState(available[0]?.id)
  const [form, setForm] = useState({})
  const [applied, setApplied] = useState({})
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const current = available.find(c => c.id === category)

  useEffect(() => {
    if (!category) return
    setError('')
    const params = new URLSearchParams(Object.fromEntries(Object.entries(applied).filter(([, v]) => v)))
    api(`/report/${category}?${params}`).then(setData).catch(e => { setData(null); setError(e.message) })
  }, [category, applied])

  if (!current) return <div className="alert alert-warning">{tr('No data')}</div>

  const pick = id => { setCategory(id); setForm({}); setApplied({}) }
  const set = (key, value) => setForm({ ...form, [key]: value })

  const select = (key, label, options) => (
    <div className="col-md-3" key={key}>
      <label className="form-label small mb-0">{tr(label)}</label>
      <select className="form-select" value={form[key] || ''} onChange={e => set(key, e.target.value)}>
        <option value="">{tr('All')}</option>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </div>
  )
  const field = key => {
    if (key === 'from' || key === 'to') return (
      <div className="col-md-3" key={key}>
        <label className="form-label small mb-0">{tr(key === 'from' ? 'From' : 'To')}</label>
        <input className="form-control" type="date" value={form[key] || ''} onChange={e => set(key, e.target.value)} />
      </div>
    )
    if (key === 'q') return (
      <div className="col-md-3" key={key}>
        <label className="form-label small mb-0">{tr('Search')}</label>
        <input className="form-control" value={form.q || ''} onChange={e => set('q', e.target.value)} />
      </div>
    )
    if (key === 'floor') return select('floor', 'Floor', data?.options.floors || [])
    if (key === 'lab') return select('lab', 'Lab', ['LAB1', 'LAB2'])
    if (key === 'requester_type') return select('requester_type', 'Requester', ['staff', 'lecturer', 'student'])
    if (key === 'status') return select('status', 'Status', statuses[category] || [])
    return null
  }

  const total = key => (data?.rows || []).reduce((n, r) => n + Number(r[key] || 0), 0)

  function exportCsv() {
    const cell = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`
    const lines = [data.columns.map(c => tr(c.label)), ...data.rows.map(r => data.columns.map(c => r[c.key]))].map(l => l.map(cell).join(','))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' }))
    a.download = `report_${category}.csv`
    a.click()
  }

  return (
    <div>
      <div className="d-print-none">
        <ul className="nav nav-pills mb-3">
          {available.map(c => (
            <li className="nav-item" key={c.id}>
              <button className={`nav-link ${c.id === category ? 'active' : ''}`} style={c.id === category ? { background: 'var(--brand)' } : {}} onClick={() => pick(c.id)}>{tr(c.label)}</button>
            </li>
          ))}
        </ul>
        <form className="row g-2 mb-3" onSubmit={e => { e.preventDefault(); setApplied(form) }}>
          {current.filters.map(field)}
          <div className="col-md-3 d-flex align-items-end gap-2">
            <button className="btn btn-primary">{tr('Apply')}</button>
            <button type="button" className="btn btn-outline-secondary" disabled={!data} onClick={exportCsv}>{tr('Export CSV')}</button>
            <button type="button" className="btn btn-outline-secondary" onClick={() => window.print()}>{tr('Print')}</button>
          </div>
        </form>
        {error && <div className="alert alert-danger">{error}</div>}
      </div>

      {data && (
        <div id="report-print">
          <h5>{branding.name} · {tr(current.label)}</h5>
          <div className="text-muted small mb-2">{new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Phnom_Penh' })}</div>
          {data.rows.length === 0 ? <p className="text-muted">{tr('No data')}</p> : (
            <div className="table-responsive">
              <table className="table table-sm table-bordered align-middle">
                <thead><tr>{data.columns.map(c => <th key={c.key}>{tr(c.label)}</th>)}</tr></thead>
                <tbody>
                  {data.rows.map((r, i) => <tr key={i}>{data.columns.map(c => <td key={c.key}>{['status', 'type'].includes(c.key) ? tr(r[c.key]) : r[c.key]}</td>)}</tr>)}
                  {data.columns.some(c => c.sum) && (
                    <tr className="fw-bold">{data.columns.map((c, i) => <td key={c.key}>{c.sum ? total(c.key) : i === 0 ? tr('Total') : ''}</td>)}</tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}