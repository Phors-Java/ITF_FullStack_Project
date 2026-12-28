
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import './AuditPage.css'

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
  if (
    action === 'branding_updated' ||
    action === 'footer_updated' ||
    action === 'monthly_defaults_updated'
  ) return 'primary'
  if (action.includes('created') || action.includes('updated')) return 'success'
  if (action === 'logout') return 'secondary'
  return 'info'
}

const formatTime = value => value
  ? new Date(value).toLocaleString('en-GB', {
      timeZone: 'Asia/Phnom_Penh',
      dateStyle: 'medium',
      timeStyle: 'short',
    })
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

function StatCard({ label, value, icon, tone }) {
  return (
    <div className="audit-stat">
      <div className="audit-stat-content">
        <div className="audit-stat-icon">
          <i className={`bi ${icon}`} />
        </div>
        <div className="audit-stat-info">
          <div className="audit-stat-label">{label}</div>
          <div className="audit-stat-value">
            {Number(value || 0).toLocaleString()}
          </div>
        </div>
      </div>
      <span className="audit-stat-decoration" />
    </div>
  )
}

function DetailModal({ row, onClose }) {
  const copy = async value => {
    try {
      await navigator.clipboard.writeText(pretty(value))
    } catch {
      // Clipboard permission may be unavailable in some browsers.
    }
  }

  return (
    <>
      <div className="audit-modal-backdrop" onClick={onClose} />
      <div className="audit-modal-layer" role="dialog" aria-modal="true" aria-labelledby="audit-detail-title">
        <div className="audit-modal">
          <div className="audit-modal-header">
            <div>
              <div className="audit-modal-eyebrow">
                <i className="bi bi-shield-check me-2" />
                SYSTEM AUDIT RECORD
              </div>
              <h5 id="audit-detail-title">Audit Details</h5>
              <div className="audit-modal-subtitle">
                {row.action} <span>·</span> {formatTime(row.created_at)}
              </div>
            </div>
            <button className="audit-icon-button" onClick={onClose} aria-label="Close">
              <i className="bi bi-x-lg" />
            </button>
          </div>

          <div className="audit-modal-body">
            <div className="audit-detail-grid">
              <section className="audit-detail-box">
                <div className="audit-detail-heading">
                  <span><i className="bi bi-arrow-left-circle me-2" />Old Values</span>
                  <button onClick={() => copy(row.old_values)}>
                    <i className="bi bi-copy me-1" />Copy JSON
                  </button>
                </div>
                <pre>{pretty(row.old_values)}</pre>
              </section>

              <section className="audit-detail-box">
                <div className="audit-detail-heading">
                  <span><i className="bi bi-arrow-right-circle me-2" />New Values</span>
                  <button onClick={() => copy(row.new_values)}>
                    <i className="bi bi-copy me-1" />Copy JSON
                  </button>
                </div>
                <pre>{pretty(row.new_values)}</pre>
              </section>
            </div>

            <div className="audit-metadata">
              <div className="audit-metadata-item">
                <span><i className="bi bi-pc-display me-2" />Device / Browser</span>
                <strong>{deviceInfo(row.user_agent)}</strong>
                <small>{row.user_agent || 'Unknown user agent'}</small>
              </div>
              <div className="audit-metadata-item">
                <span><i className="bi bi-globe me-2" />IP Address</span>
                <strong className="font-monospace">{row.ip || '-'}</strong>
              </div>
              <div className="audit-metadata-item">
                <span><i className="bi bi-person me-2" />User</span>
                <strong>{row.user_name || (row.user_id ? `User #${row.user_id}` : 'System')}</strong>
              </div>
              <div className="audit-metadata-item">
                <span><i className="bi bi-clock me-2" />Recorded At</span>
                <strong>{formatTime(row.created_at)}</strong>
              </div>
            </div>
          </div>

          <div className="audit-modal-footer">
            <button className="audit-button audit-button-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </>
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
      .then(data => {
        if (!controller.signal.aborted) setResult(data)
      })
      .catch(e => {
        if (!controller.signal.aborted && e.name !== 'AbortError') {
          setError(e.message || 'Unable to load audit logs')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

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
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      })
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
      const columns = [
        'id',
        'created_at',
        'user_name',
        'action',
        'target_type',
        'target_id',
        'old_values',
        'new_values',
        'ip',
        'user_agent',
      ]

      const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`

      const lines = [
        columns.join(','),
        ...(data.data || []).map(row => columns.map(key => {
          const value = row[key]
          return quote(
            typeof value === 'object' && value !== null
              ? JSON.stringify(value)
              : value
          )
        }).join(',')),
      ]

      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
        type: 'text/csv;charset=utf-8',
      })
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

  const clearFilters = () => {
    setSearch('')
    setAction('')
    setFrom('')
    setTo('')
    setPage(1)
  }

  return (
    <div className="audit-page">
      <header className="audit-header">
        <div className="audit-header-content">
          <div className="audit-eyebrow">
            <i className="bi bi-shield-lock me-2" />
            SECURITY & SYSTEM MONITORING
          </div>
          <h2>Audit Activity</h2>
          <p>Monitor user activity, security events and system changes.</p>
        </div>

        <div className="audit-header-actions">
          <button className="audit-export-button audit-export-csv" onClick={exportCsv}>
            <i className="bi bi-filetype-csv" />
            Export CSV
          </button>
          <button className="audit-export-button audit-export-json" onClick={exportJson}>
            <i className="bi bi-filetype-json" />
            Export JSON
          </button>
        </div>
        <span className="audit-header-orb audit-header-orb-one" />
        <span className="audit-header-orb audit-header-orb-two" />
      </header>

      {error && (
        <div className="audit-error">
          <i className="bi bi-exclamation-triangle-fill" />
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss">×</button>
        </div>
      )}

      <section className="audit-stats">
        <StatCard
          label="Total Logs Today"
          value={summary.today}
          icon="bi-activity"
          tone="blue"
        />
        <StatCard
          label="Login Failed Today"
          value={summary.login_failed}
          icon="bi-shield-exclamation"
          tone="red"
        />
        <StatCard
          label="Settings Changes Today"
          value={summary.settings_changes}
          icon="bi-sliders"
          tone="violet"
        />
        <StatCard
          label="Work Logs / Reports Today"
          value={summary.work_logs_reports}
          icon="bi-journal-check"
          tone="green"
        />
      </section>

      <section className="audit-filter-panel">
        <div className="audit-section-heading">
          <div className="audit-section-icon">
            <i className="bi bi-funnel" />
          </div>
          <div>
            <h5>Filter Activity</h5>
            <p>Find audit records by user, action or date range.</p>
          </div>
        </div>

        <div className="audit-filter-grid">
          <div className="audit-field audit-search-field">
            <label>Search User / IP / Keyword</label>
            <div className="audit-input-wrap">
              <i className="bi bi-search" />
              <input
                type="search"
                placeholder="Name, IP, action, target..."
                value={search}
                onChange={e => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
              />
            </div>
          </div>

          <div className="audit-field">
            <label>Action</label>
            <select
              value={action}
              onChange={e => {
                setAction(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All Actions</option>
              {ACTIONS.map(item => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </div>

          <div className="audit-field">
            <label>From</label>
            <input
              type="date"
              value={from}
              onChange={e => {
                setFrom(e.target.value)
                setPage(1)
              }}
            />
          </div>

          <div className="audit-field">
            <label>To</label>
            <input
              type="date"
              value={to}
              onChange={e => {
                setTo(e.target.value)
                setPage(1)
              }}
            />
          </div>

          <button className="audit-clear-button" onClick={clearFilters} title="Clear filters">
            <i className="bi bi-arrow-counterclockwise" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      <section className="audit-history-panel">
        <div className="audit-history-header">
          <div className="audit-section-heading">
            <div className="audit-section-icon history">
              <i className="bi bi-clock-history" />
            </div>
            <div>
              <h5>Activity History</h5>
              <p>Detailed record of user and system activity.</p>
            </div>
          </div>

          <div className="audit-record-count">
            <i className="bi bi-database me-2" />
            {Number(result.total || 0).toLocaleString()} records
          </div>
        </div>

        <div className="audit-table-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>User</th>
                <th>Action</th>
                <th>Target</th>
                <th>Old Values</th>
                <th>New Values</th>
                <th>IP Address</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan="8">
                    <div className="audit-table-state">
                      <span className="spinner-border spinner-border-sm" />
                      Loading audit logs...
                    </div>
                  </td>
                </tr>
              )}

              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan="8">
                    <div className="audit-table-state empty">
                      <i className="bi bi-inbox" />
                      <strong>No audit records found</strong>
                      <span>Try changing your search or filters.</span>
                    </div>
                  </td>
                </tr>
              )}

              {!loading && rows.map(row => (
                <tr key={row.id}>
                  <td className="audit-time-cell">
                    <i className="bi bi-clock me-1" />
                    {formatTime(row.created_at)}
                  </td>

                  <td>
                    <div className="audit-user-cell">
                      <span className="audit-user-avatar">
                        <i className="bi bi-person-fill" />
                      </span>
                      <span>
                        <strong>{row.user_name || (row.user_id ? `User #${row.user_id}` : 'System')}</strong>
                        <small>{row.user_id ? `ID: ${row.user_id}` : 'System event'}</small>
                      </span>
                    </div>
                  </td>

                  <td>
                    <span className={`audit-action-badge ${actionColor(row.action)}`}>
                      {row.action}
                    </span>
                  </td>

                  <td className="audit-target-cell">
                    {row.target_type
                      ? <><strong>{row.target_type}</strong><small>#{row.target_id}</small></>
                      : '-'}
                  </td>

                  <td className="audit-value-cell">
                    <div title={pretty(row.old_values)}>{shortValue(row.old_values)}</div>
                    {row.old_values && (
                      <button onClick={() => setSelected(row)}>View Diff</button>
                    )}
                  </td>

                  <td className="audit-value-cell">
                    <div title={pretty(row.new_values)}>{shortValue(row.new_values)}</div>
                    {row.new_values && (
                      <button onClick={() => setSelected(row)}>View Diff</button>
                    )}
                  </td>

                  <td className="audit-ip-cell">{row.ip || '-'}</td>

                  <td className="audit-device-cell">
                    <span>{deviceInfo(row.user_agent)}</span>
                    {row.user_agent && (
                      <button onClick={() => setSelected(row)}>Details</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="audit-pagination">
          <span>
            Showing page <strong>{result.current_page || page}</strong> of{' '}
            <strong>{result.last_page || 1}</strong>
          </span>

          <div className="audit-pagination-actions">
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage(p => p - 1)}
            >
              <i className="bi bi-chevron-left" /> Previous
            </button>
            <button
              disabled={page >= (result.last_page || 1) || loading}
              onClick={() => setPage(p => p + 1)}
            >
              Next <i className="bi bi-chevron-right" />
            </button>
          </div>
        </footer>
      </section>

      {selected && (
        <DetailModal row={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  )
}
