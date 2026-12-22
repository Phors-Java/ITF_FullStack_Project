
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'

const ACTIONS = [
  'login',
  'login_failed',
  'logout',
  'branding_updated',
  'footer_updated',
  'monthly_defaults_updated',
  'work_log_created',
  'monthly_report_created',
  'monthly_report_updated',
  'monthly_report_deleted',
]

const actionColor = action => {
  if (action === 'login_failed') return 'danger'
  if (action === 'branding_updated' || action === 'footer_updated' || action === 'monthly_defaults_updated') return 'primary'
  if (action.includes('created') || action.includes('updated')) return 'success'
  if (action === 'logout') return 'secondary'
  return 'info'
}

const formatTime = value => value
  ? new Date(value).toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh' })
  : '-'

const pretty = value => {
  if (value == null) return '-'
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const shortValue = value => {
  if (value == null) return '-'
  if (typeof value !== 'object') return String(value)
  const entries = Object.entries(value)
  if (!entries.length) return '-'
  return entries.slice(0, 2).map(([key, val]) => {
    const display = typeof val === 'object' && val !== null
      ? JSON.stringify(val)
      : String(val ?? '')
    return `${key}: ${display.length > 42 ? `${display.slice(0, 42)}…` : display}`
  }).join(' · ')
}

const deviceInfo = agent => {
  const ua = agent || ''
  let device = 'Unknown device'
  let browser = 'Unknown browser'

  if (/iPhone/i.test(ua)) device = 'iPhone'
  else if (/iPad/i.test(ua)) device = 'iPad'
  else if (/Android/i.test(ua)) device = 'Android'
  else if (/Windows/i.test(ua)) device = 'Windows'
  else if (/Mac OS/i.test(ua)) device = 'Mac'
  else if (/Linux/i.test(ua)) device = 'Linux'

  if (/Edg\//i.test(ua)) browser = 'Edge'
  else if (/Chrome\//i.test(ua)) browser = 'Chrome'
  else if (/Firefox\//i.test(ua)) browser = 'Firefox'
  else if (/Safari\//i.test(ua)) browser = 'Safari'

  return `${device} · ${browser}`
}

function StatCard({ label, value, icon, color }) {
  return (
    <div className="col-6 col-xl-3">
      <div className="card border-0 shadow-sm h-100">
        <div className="card-body d-flex align-items-center gap-3">
          <div
            className={`rounded-3 bg-${color}-subtle text-${color} d-flex align-items-center justify-content-center`}
            style={{ width: 46, height: 46, fontSize: 21 }}
          >
            <i className={`bi ${icon}`} />
          </div>
          <div className="min-w-0">
            <div className="small text-muted">{label}</div>
            <div className="fs-4 fw-bold">{Number(value || 0).toLocaleString()}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function AuditPage() {
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({
    data: [],
    current_page: 1,
    last_page: 1,
    total: 0,
    summary: {},
  })
  const [search, setSearch] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ page: String(page) })

    if (search.trim()) params.set('search', search.trim())
    if (action) params.set('action', action)
    if (from) params.set('from', from)
    if (to) params.set('to', to)

    setLoading(true)
    setError('')

    api(`/audit-logs?${params.toString()}`, { signal: controller.signal })
      .then(setResult)
      .catch(e => {
        if (e.name !== 'AbortError') setError(e.message || 'Unable to load audit logs')
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [page, search, action, from, to])

  const rows = result.data || []
  const summary = result.summary || {}

  const exportUrl = useMemo(() => {
    const params = new URLSearchParams()
    if (search.trim()) params.set('search', search.trim())
    if (action) params.set('action', action)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    return params.toString()
  }, [search, action, from, to])

  const exportJson = async () => {
    try {
      const data = await api(`/audit-logs?${exportUrl}${exportUrl ? '&' : ''}export=json`)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e.message || 'JSON export failed')
    }
  }

  const exportCsv = async () => {
    try {
      const data = await api(`/audit-logs?${exportUrl}${exportUrl ? '&' : ''}export=json`)
      const columns = ['id', 'created_at', 'user_name', 'action', 'target_type', 'target_id', 'old_values', 'new_values', 'ip', 'user_agent']
      const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`
      const lines = [
        columns.join(','),
        ...(data.data || []).map(row => columns.map(key => {
          const value = row[key]
          return quote(typeof value === 'object' && value !== null ? JSON.stringify(value) : value)
        }).join(',')),
      ]
      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e.message || 'CSV export failed')
    }
  }

  return (
    <div className="container-fluid mt-4 pb-5" style={{ paddingBottom: 84 }}>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h3 className="fw-bold mb-1">Audit Activity</h3>
          <div className="text-muted small">Monitor user activity and system changes</div>
        </div>
        <div className="d-flex gap-2 flex-wrap">
          <button className="btn btn-outline-primary" onClick={exportCsv}>
            <i className="bi bi-filetype-csv me-2" />Export CSV
          </button>
          <button className="btn btn-outline-secondary" onClick={exportJson}>
            <i className="bi bi-filetype-json me-2" />Export JSON
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-4">
        <StatCard label="Total Logs Today" value={summary.today} icon="bi-activity" color="primary" />
        <StatCard label="Login Failed Today" value={summary.login_failed} icon="bi-shield-exclamation" color="danger" />
        <StatCard label="Settings Changes Today" value={summary.settings_changes} icon="bi-sliders" color="info" />
        <StatCard label="Work Logs / Reports Today" value={summary.work_logs_reports} icon="bi-journal-check" color="success" />
      </div>

      <div className="card border-0 shadow-sm mb-3">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-12 col-lg-4">
              <label className="form-label small fw-semibold">Search User / IP / Keyword</label>
              <div className="input-group">
                <span className="input-group-text"><i className="bi bi-search" /></span>
                <input
                  className="form-control"
                  placeholder="Name, IP, action, target..."
                  value={search}
                  onChange={e => { setSearch(e.target.value); setPage(1) }}
                />
              </div>
            </div>
            <div className="col-12 col-md-4 col-lg-3">
              <label className="form-label small fw-semibold">Action</label>
              <select className="form-select" value={action} onChange={e => { setAction(e.target.value); setPage(1) }}>
                <option value="">All Actions</option>
                {ACTIONS.map(item => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              <label className="form-label small fw-semibold">From</label>
              <input type="date" className="form-control" value={from} onChange={e => { setFrom(e.target.value); setPage(1) }} />
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              <label className="form-label small fw-semibold">To</label>
              <input type="date" className="form-control" value={to} onChange={e => { setTo(e.target.value); setPage(1) }} />
            </div>
            <div className="col-12 col-lg-1">
              <button
                className="btn btn-light border w-100"
                title="Clear filters"
                onClick={() => { setSearch(''); setAction(''); setFrom(''); setTo(''); setPage(1) }}
              >
                <i className="bi bi-arrow-counterclockwise" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="card border-0 shadow-sm">
        <div className="card-header bg-body d-flex flex-wrap justify-content-between align-items-center gap-2 py-3">
          <div className="fw-semibold"><i className="bi bi-clock-history me-2" />Activity History</div>
          <span className="badge text-bg-light border">{Number(result.total || 0).toLocaleString()} records</span>
        </div>

        <div className="table-responsive">
          <table className="table table-hover table-sm align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th className="text-nowrap">Time</th>
                <th>User</th>
                <th>Action</th>
                <th>Target</th>
                <th>Old Values</th>
                <th>New Values</th>
                <th>IP</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan="8" className="text-center py-5 text-muted"><span className="spinner-border spinner-border-sm me-2" />Loading audit logs...</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan="8" className="text-center py-5 text-muted">No audit records found.</td></tr>}
              {!loading && rows.map(row => (
                <tr key={row.id}>
                  <td className="text-nowrap small">{formatTime(row.created_at)}</td>
                  <td className="fw-semibold text-nowrap">{row.user_name || (row.user_id ? `User #${row.user_id}` : 'System')}</td>
                  <td><span className={`badge text-bg-${actionColor(row.action)}`}>{row.action}</span></td>
                  <td className="small text-nowrap">{row.target_type ? `${row.target_type} #${row.target_id}` : '-'}</td>
                  <td style={{ minWidth: 150, maxWidth: 220 }}>
                    <div className="small text-muted text-truncate" title={pretty(row.old_values)}>{shortValue(row.old_values)}</div>
                    {row.old_values && <button className="btn btn-link btn-sm p-0" onClick={() => setSelected(row)}>View Diff</button>}
                  </td>
                  <td style={{ minWidth: 150, maxWidth: 220 }}>
                    <div className="small text-truncate" title={pretty(row.new_values)}>{shortValue(row.new_values)}</div>
                    {row.new_values && <button className="btn btn-link btn-sm p-0" onClick={() => setSelected(row)}>View Diff</button>}
                  </td>
                  <td className="small font-monospace text-nowrap">{row.ip || '-'}</td>
                  <td style={{ minWidth: 150, maxWidth: 190 }}>
                    <span className="small text-nowrap" title={row.user_agent || ''}>{deviceInfo(row.user_agent)}</span>
                    {row.user_agent && <div><button className="btn btn-link btn-sm p-0" onClick={() => setSelected(row)}>Details</button></div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card-footer bg-body d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span className="small text-muted">Page {result.current_page || page} of {result.last_page || 1}</span>
          <div className="btn-group">
            <button className="btn btn-outline-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button>
            <button className="btn btn-outline-secondary btn-sm" disabled={page >= (result.last_page || 1) || loading} onClick={() => setPage(p => p + 1)}>Next</button>
          </div>
        </div>
      </div>

      {selected && (
        <>
          <div className="modal-backdrop show" onClick={() => setSelected(null)} />
          <div className="modal d-block" tabIndex="-1" role="dialog" aria-modal="true">
            <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
              <div className="modal-content border-0 shadow">
                <div className="modal-header">
                  <div>
                    <h5 className="modal-title fw-bold">Audit Details</h5>
                    <div className="small text-muted">{selected.action} · {formatTime(selected.created_at)}</div>
                  </div>
                  <button className="btn-close" onClick={() => setSelected(null)} />
                </div>
                <div className="modal-body">
                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <div className="small text-muted">Old Values</div>
                      <pre className="bg-body-tertiary rounded p-3 small text-wrap" style={{ maxHeight: 280, overflow: 'auto' }}>{pretty(selected.old_values)}</pre>
                      <button className="btn btn-sm btn-outline-secondary" onClick={() => navigator.clipboard?.writeText(pretty(selected.old_values))}>Copy Old JSON</button>
                    </div>
                    <div className="col-md-6">
                      <div className="small text-muted">New Values</div>
                      <pre className="bg-body-tertiary rounded p-3 small text-wrap" style={{ maxHeight: 280, overflow: 'auto' }}>{pretty(selected.new_values)}</pre>
                      <button className="btn btn-sm btn-outline-secondary" onClick={() => navigator.clipboard?.writeText(pretty(selected.new_values))}>Copy New JSON</button>
                    </div>
                  </div>
                  <hr />
                  <div className="small fw-semibold mb-1">Device / Browser</div>
                  <div className="mb-3">{selected.user_agent || 'Unknown'}</div>
                  <div className="small fw-semibold mb-1">IP Address</div>
                  <div className="font-monospace">{selected.ip || '-'}</div>
                </div>
                <div className="modal-footer">
                  <button className="btn btn-secondary" onClick={() => setSelected(null)}>Close</button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
