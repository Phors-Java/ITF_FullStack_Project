if (-not (Test-Path "web/package.json")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}
function Swap($code, $old, $new) {
    if (-not $code.Contains($old)) { Write-Warning "Not found: $old" }
    $code.Replace($old, $new)
}

Push-Location web
npm install bootstrap-icons
Pop-Location

Save-File "web/src/shared/format.js" @'
// Server times without a zone are UTC; show them in Cambodia time.
export const when = v => {
  if (!v) return ''
  const s = String(v)
  const d = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? new Date(s.replace(' ', 'T') + 'Z') : new Date(s)
  return d.toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh' })
}

export const daysUntil = (date, today) => Math.round((new Date(date) - new Date(today)) / 864e5)
'@

Save-File "web/src/shared/theme/layout.css" @'
:root { --brand: #0d6efd; }
.app-shell { display: flex; min-height: 100vh; }
.app-sidebar { width: 250px; flex-shrink: 0; position: sticky; top: 0; height: 100vh; overflow-y: auto; background: var(--bs-tertiary-bg); border-right: 1px solid var(--bs-border-color); }
.side-heading { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--bs-secondary-color); padding: .5rem .9rem .25rem; }
.side-link { display: flex; align-items: center; gap: .65rem; padding: .55rem .9rem; border-radius: .6rem; color: var(--bs-body-color); text-decoration: none; }
.side-link:hover { background: var(--bs-secondary-bg); }
.side-link.active { background: var(--brand); color: #fff; }
.app-content { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.app-topbar { position: sticky; top: 0; z-index: 1020; display: flex; align-items: center; gap: .75rem; padding: .6rem 1.25rem; background: var(--bs-body-bg); border-bottom: 1px solid var(--bs-border-color); }
.app-main { padding: 1.5rem; max-width: 1400px; width: 100%; }
.avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--brand); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 600; border: 0; }
.app-backdrop { display: none; }
@media (max-width: 991px) {
  .app-sidebar { position: fixed; left: -260px; z-index: 1040; transition: left .2s; }
  .app-sidebar.open { left: 0; }
  .app-backdrop { display: block; position: fixed; inset: 0; background: rgba(0, 0, 0, .4); z-index: 1030; }
}
@media print {
  .app-sidebar, .app-topbar, .app-backdrop { display: none !important; }
  .app-main { padding: 0 !important; max-width: 100% !important; }
}
'@

Save-File "web/src/features/dashboard/DashboardPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when, daysUntil } from '../../shared/format'

function Stat({ icon, label, value, tone }) {
  return (
    <div className="col-6 col-xl-3">
      <div className="card h-100 shadow-sm border-0">
        <div className="card-body d-flex align-items-center gap-3">
          <div className={`rounded-3 p-3 bg-${tone}-subtle text-${tone}-emphasis fs-4`}><i className={`bi bi-${icon}`} /></div>
          <div>
            <div className="fs-3 fw-semibold lh-1">{value}</div>
            <div className="text-muted small mt-1">{tr(label)}</div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Panel({ title, children, className = 'col-lg-6' }) {
  return (
    <div className={className}>
      <div className="card h-100 shadow-sm border-0">
        <div className="card-body">
          <h6 className="mb-3">{tr(title)}</h6>
          {children}
        </div>
      </div>
    </div>
  )
}

function Bar({ total, broken }) {
  const b = total ? (broken / total) * 100 : 0
  return (
    <div className="progress" style={{ height: 8 }}>
      <div className="progress-bar bg-success" style={{ width: `${100 - b}%` }} />
      <div className="progress-bar bg-danger" style={{ width: `${b}%` }} />
    </div>
  )
}

export default function DashboardPage({ user }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => { api('/dashboard').then(setD).catch(e => setError(e.message)) }, [])

  if (error) return <div className="alert alert-danger">{error}</div>
  if (!d) return <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>

  const group = (type, status) => d.repairs.by_group
    .filter(r => r.requester_type === type && r.status === status)
    .reduce((n, r) => n + Number(r.total), 0)

  return (
    <div>
      <div className="mb-4">
        <h4 className="mb-1">{tr('Welcome back')}, {user.name}</h4>
        <div className="text-muted small">{tr('Last login')}: {user.last_login ? when(user.last_login) : tr('Never')}</div>
      </div>

      <div className="row g-3 mb-3">
        <Stat icon="box-seam" tone="primary" label="Total equipment" value={d.equipment.total} />
        <Stat icon="check-circle" tone="success" label="Working" value={d.equipment.working} />
        <Stat icon="tools" tone="warning" label="Pending repairs" value={d.repairs.pending} />
        <Stat icon="hourglass-split" tone="info" label="Awaiting pickup" value={d.repairs.awaiting_pickup} />
      </div>

      <div className="row g-3">
        <Panel title="Equipment by floor">
          {d.floors.map(f => (
            <div key={f.floor} className="mb-2">
              <div className="d-flex justify-content-between small"><span>{f.floor}</span><span className="text-muted">{f.total - f.broken}/{f.total}</span></div>
              <Bar total={Number(f.total)} broken={Number(f.broken)} />
            </div>
          ))}
        </Panel>

        <Panel title="Lab status">
          {d.labs.map((l, i) => (
            <div key={i} className="mb-2">
              <div className="d-flex justify-content-between small"><span>{l.lab} · {l.item}</span><span className="text-muted">{l.total - l.broken}/{l.total}</span></div>
              <Bar total={Number(l.total)} broken={Number(l.broken)} />
            </div>
          ))}
        </Panel>

        <Panel title="Repairs by group">
          <table className="table table-sm mb-0">
            <thead><tr><th></th><th>{tr('Pending')}</th><th>{tr('Completed')}</th></tr></thead>
            <tbody>
              {['staff', 'lecturer', 'student'].map(g => (
                <tr key={g}><td>{tr(g[0].toUpperCase() + g.slice(1))}</td><td>{group(g, 'pending')}</td><td>{group(g, 'completed')}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="Internet speed">
          {d.speed.length === 0 ? <div className="text-muted">{tr('No data')}</div> : (
            <table className="table table-sm mb-0">
              <thead><tr><th>{tr('Floor')}</th><th>{tr('Download')}</th><th>{tr('Upload')}</th><th>{tr('Ping')}</th></tr></thead>
              <tbody>{d.speed.map(s => <tr key={s.floor}><td>{s.floor}</td><td>{s.download_mbps}</td><td>{s.upload_mbps}</td><td>{s.ping_ms}</td></tr>)}</tbody>
            </table>
          )}
        </Panel>

        <Panel title="Upcoming deadlines">
          {d.deadlines.length === 0 ? <div className="text-muted">{tr('No upcoming deadlines')}</div> : d.deadlines.map((e, i) => {
            const days = daysUntil(e.due_date, d.today)
            const tone = days < 0 ? 'danger' : days <= 3 ? 'warning' : 'secondary'
            return (
              <div key={i} className="d-flex justify-content-between align-items-center mb-2">
                <span>{e.title}</span>
                <span className={`badge text-bg-${tone}`}>{days < 0 ? tr('Deadline overdue') : days === 0 ? tr('Today') : `${days} ${tr('days')}`}</span>
              </div>
            )
          })}
        </Panel>

        {user.is_admin && (
          <Panel title="Recent activity">
            {d.activity.map((a, i) => (
              <div key={i} className="d-flex justify-content-between small mb-1">
                <span>{a.action} <span className="text-muted">· {a.user || '-'}</span></span>
                <span className="text-muted">{when(a.created_at)}</span>
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  )
}
'@

Save-File "web/src/features/notifications/NotificationBell.jsx" @'
import { useEffect, useRef, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when } from '../../shared/format'

const eq = d => `${d.floor} · ${d.name}`
const lab = d => `${d.lab} · ${d.item}`
const ev = d => `${d.title} (${tr('Due')} ${d.due_date})`

const kinds = {
  event_created: ['New calendar event', 'calendar-plus', 'primary', ev],
  event_updated: ['Calendar event updated', 'calendar-check', 'primary', ev],
  deadline: ['Deadline soon', 'alarm', 'warning', d => `${d.title} · ${d.days === 0 ? tr('Today') : `${d.days} ${tr('days')}`}`],
  deadline_overdue: ['Deadline overdue', 'exclamation-triangle', 'danger', d => `${d.title} (${d.due_date})`],
  inventory_added: ['New equipment added', 'box-seam', 'success', eq],
  inventory_updated: ['Inventory updated', 'pencil-square', 'secondary', eq],
  inventory_inspected: ['Equipment inspected', 'clipboard-check', 'info', eq],
  inventory_broken: ['Equipment broken', 'x-octagon', 'danger', d => `${eq(d)} · +${d.increase}`],
  lab_added: ['New lab item', 'pc-display', 'success', lab],
  lab_updated: ['Lab updated', 'pencil-square', 'secondary', lab],
  lab_broken: ['Lab item broken', 'x-octagon', 'danger', d => `${lab(d)} · +${d.increase}`],
}

export default function NotificationBell() {
  const [data, setData] = useState({ unread: 0, items: [] })
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  const load = () => api('/notifications').then(setData).catch(() => {})

  useEffect(() => {
    load()
    const timer = setInterval(load, 60000)
    const close = e => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => { clearInterval(timer); document.removeEventListener('mousedown', close) }
  }, [])

  async function markRead() {
    await api('/notifications/read', { method: 'POST' }).catch(() => {})
    load()
  }

  return (
    <div className="position-relative" ref={box}>
      <button className="btn btn-outline-secondary position-relative" onClick={() => { setOpen(!open); if (!open) load() }} aria-label={tr('Notifications')}>
        <i className="bi bi-bell" />
        {data.unread > 0 && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">{data.unread}</span>}
      </button>
      {open && (
        <div className="card shadow position-absolute end-0 mt-2" style={{ width: 360, maxWidth: '90vw', zIndex: 1050 }}>
          <div className="card-header d-flex justify-content-between align-items-center">
            <strong>{tr('Notifications')}</strong>
            {data.unread > 0 && <button className="btn btn-sm btn-link p-0" onClick={markRead}>{tr('Mark all read')}</button>}
          </div>
          <div style={{ maxHeight: 420, overflowY: 'auto' }}>
            {data.items.length === 0 && <div className="p-3 text-muted">{tr('No notifications')}</div>}
            {data.items.map(n => {
              const [label, icon, tone, detail] = kinds[n.type] || [n.type, 'bell', 'secondary', () => '']
              return (
                <div key={n.id} className={`d-flex gap-2 p-2 border-bottom ${n.unread ? 'bg-body-tertiary' : ''}`}>
                  <i className={`bi bi-${icon} text-${tone} fs-5`} />
                  <div className="small">
                    <div className="fw-semibold">{tr(label)}</div>
                    <div>{detail(n.data)}</div>
                    <div className="text-muted">{n.data.actor ? `${tr('by')} ${n.data.actor} · ` : ''}{when(n.at)}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
'@

Save-File "web/src/features/profile/ProfilePage.jsx" @'
import { useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when } from '../../shared/format'

export default function ProfilePage({ user, refresh }) {
  const [name, setName] = useState(user.name)
  const [message, setMessage] = useState('')

  async function save(e) {
    e.preventDefault()
    setMessage('')
    try {
      await api('/profile', { method: 'PATCH', body: JSON.stringify({ name }) })
      await refresh()
      setMessage(tr('Profile updated'))
    } catch (err) {
      setMessage(err.message)
    }
  }

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm border-0 text-center p-4">
          <div className="avatar mx-auto mb-3" style={{ width: 84, height: 84, fontSize: 34 }}>{user.name?.[0]?.toUpperCase()}</div>
          <h5 className="mb-1">{user.name}</h5>
          <div className="text-muted">{user.email}</div>
          <div className="mt-2">{user.roles.map(r => <span key={r.id} className="badge text-bg-primary me-1">{r.name}</span>)}</div>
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
            <div className="col-md-4"><button className="btn btn-primary w-100">{tr('Save')}</button></div>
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
'@

Save-File "web/src/features/reports/ReportsPage.jsx" @'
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
                  {data.rows.map((r, i) => <tr key={i}>{data.columns.map(c => <td key={c.key}>{r[c.key]}</td>)}</tr>)}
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
'@

Save-File "web/src/shared/modules.jsx" @'
import DashboardPage from '../features/dashboard/DashboardPage'
import RepairsPage from '../features/repairs/RepairsPage'
import InspectionPage from '../features/inspection/InspectionPage'
import ReportsPage from '../features/reports/ReportsPage'
import UserAdmin from '../features/users/UserAdmin'
import AuditPage from '../features/audit/AuditPage'
import BackupPage from '../features/backup/BackupPage'
import SettingsPage from '../features/settings/SettingsPage'
import BrandingForm from '../features/settings/BrandingForm'
import ProfilePage from '../features/profile/ProfilePage'
import CrudPage from './components/CrudPage'

const num = (name, label, step) => ({ name, label, type: 'number', step })
const note = { name: 'note', label: 'Note' }

const equipmentFields = [{ name: 'floor', label: 'Floor' }, { name: 'name', label: 'Equipment' }, num('qty_total', 'Total'), num('qty_repairable', 'Repairable'), num('qty_broken', 'Unrepairable'), note]
const labFields = [{ name: 'lab', label: 'Lab', options: ['LAB1', 'LAB2'] }, { name: 'item', label: 'Item', options: ['student_pc', 'teacher_pc', 'chair'] }, num('qty_total', 'Total'), num('qty_broken', 'Broken'), note]
const speedFields = [{ name: 'floor', label: 'Floor' }, num('download_mbps', 'Download Mbps', '0.01'), num('upload_mbps', 'Upload Mbps', '0.01'), num('ping_ms', 'Ping ms'), { name: 'measured_at', label: 'Measured at', type: 'datetime-local' }, note]
const eventFields = [{ name: 'title', label: 'Title' }, { name: 'event_date', label: 'Event date', type: 'date' }, { name: 'due_date', label: 'Poster deadline', type: 'date' }, { name: 'status', label: 'Status', options: ['planned', 'designing', 'done'] }, note]

const crud = (resource, title, fields) => p => (
  <CrudPage resource={resource} title={title} fields={fields} canEdit={p.canEdit} canDelete={p.canDelete} />
)

// To add a module, add ONE entry here:
//   id: URL name (#/id)   label / icon: sidebar (icons: https://icons.getbootstrap.com)
//   group: sidebar heading   perm: needed permission   admin: true = admins only
//   render: (props) => page, props = { user, canEdit, canDelete, refresh }
export const modules = [
  { id: 'dashboard', label: 'Dashboard', icon: 'speedometer2', group: 'Main', render: p => <DashboardPage {...p} /> },
  { id: 'repairs', label: 'Repairs', icon: 'tools', group: 'Operations', perm: 'repairs.view', render: p => <RepairsPage user={p.user} /> },
  { id: 'equipment', label: 'Equipment', icon: 'hdd-network', group: 'Operations', perm: 'assets.view', render: crud('equipment', 'Equipment', equipmentFields) },
  { id: 'inspection', label: 'Inspection', icon: 'clipboard-check', group: 'Operations', perm: 'assets.view', render: p => <InspectionPage user={p.user} /> },
  { id: 'labs', label: 'Labs', icon: 'pc-display', group: 'Operations', perm: 'labs.view', render: crud('labs', 'Labs', labFields) },
  { id: 'speed', label: 'Speed', icon: 'wifi', group: 'Operations', perm: 'speed_logs.view', render: crud('speed', 'Speed', speedFields) },
  { id: 'calendar', label: 'Calendar', icon: 'calendar-event', group: 'Operations', perm: 'events.view', render: crud('events', 'Calendar', eventFields) },
  { id: 'reports', label: 'Reports', icon: 'bar-chart-line', group: 'Operations', render: p => <ReportsPage user={p.user} /> },
  { id: 'users', label: 'Users', icon: 'people', group: 'Admin', admin: true, render: p => <UserAdmin me={p.user} /> },
  { id: 'audit', label: 'Audit', icon: 'journal-text', group: 'Admin', admin: true, render: () => <AuditPage /> },
  { id: 'backups', label: 'Backups', icon: 'database', group: 'Admin', admin: true, render: () => <BackupPage /> },
  { id: 'settings', label: 'Settings', icon: 'gear', group: 'System', render: p => (<><SettingsPage user={p.user} />{p.user.is_admin && <BrandingForm />}</>) },
  { id: 'profile', label: 'Profile', icon: 'person-circle', group: 'System', hidden: true, render: p => <ProfilePage user={p.user} refresh={p.refresh} /> },
]
'@

Save-File "web/src/App.jsx" @'
import { useEffect, useState } from 'react'
import Login from './features/auth/Login'
import NotificationBell from './features/notifications/NotificationBell'
import { api } from './shared/api/client'
import { tr, lang, switchLang } from './shared/i18n'
import { Brand } from './shared/theme/branding'
import { modules } from './shared/modules'

const current = () => window.location.hash.replace(/^#\/?/, '') || 'dashboard'

export default function App() {
  const [user, setUser] = useState(null)
  const [route, setRoute] = useState(current())
  const [loading, setLoading] = useState(!!localStorage.getItem('token'))
  const [menu, setMenu] = useState(false)
  const [account, setAccount] = useState(false)
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')

  const load = () => api('/profile').then(setUser)

  useEffect(() => {
    if (localStorage.getItem('token')) load().catch(() => {}).finally(() => setLoading(false))
    const onHash = () => { setRoute(current()); setAccount(false) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    localStorage.removeItem('token')
    setUser(null)
    window.location.hash = ''
  }

  function toggleTheme() {
    const theme = dark ? 'light' : 'dark'
    localStorage.setItem('theme', theme)
    document.documentElement.setAttribute('data-bs-theme', theme)
    setDark(!dark)
  }

  if (loading) return <p className="text-center mt-5">Loading...</p>
  if (!user) return <Login onLogin={load} />

  const allowed = m => user.is_admin || (!m.admin && (!m.perm || user.permissions.includes(m.perm)))
  const visible = modules.filter(allowed)
  const active = visible.find(m => m.id === route) || visible[0]
  const groups = [...new Set(visible.filter(m => !m.hidden).map(m => m.group))]
  const props = {
    user,
    refresh: load,
    canEdit: user.roles.some(r => ['admin', 'technician'].includes(r.name)),
    canDelete: user.is_admin,
  }

  return (
    <div className="app-shell">
      <aside className={`app-sidebar ${menu ? 'open' : ''}`}>
        <div className="p-3 border-bottom"><Brand /></div>
        <nav className="p-2">
          {groups.map(g => (
            <div key={g} className="mb-2">
              <div className="side-heading">{tr(g)}</div>
              {visible.filter(m => m.group === g && !m.hidden).map(m => (
                <a key={m.id} href={`#/${m.id}`} className={`side-link ${active.id === m.id ? 'active' : ''}`} onClick={() => setMenu(false)}>
                  <i className={`bi bi-${m.icon}`} /> <span>{tr(m.label)}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {menu && <div className="app-backdrop" onClick={() => setMenu(false)} />}

      <div className="app-content">
        <header className="app-topbar">
          <button className="btn btn-outline-secondary d-lg-none" onClick={() => setMenu(true)} aria-label="Menu"><i className="bi bi-list" /></button>
          <h5 className="mb-0 me-auto">{tr(active.label)}</h5>
          <button className="btn btn-outline-secondary" onClick={switchLang}>{lang === 'km' ? 'EN' : 'KM'}</button>
          <button className="btn btn-outline-secondary" onClick={toggleTheme} title={tr(dark ? 'Light mode' : 'Dark mode')}><i className={`bi bi-${dark ? 'sun' : 'moon-stars'}`} /></button>
          <NotificationBell />
          <div className="position-relative">
            <button className="avatar" onClick={() => setAccount(!account)} aria-label={tr('Profile')}>{user.name?.[0]?.toUpperCase()}</button>
            {account && (
              <div className="card shadow position-absolute end-0 mt-2" style={{ width: 220, zIndex: 1050 }}>
                <div className="p-3 border-bottom">
                  <div className="fw-semibold">{user.name}</div>
                  <div className="small text-muted">{user.email}</div>
                </div>
                <a className="side-link m-1" href="#/profile" onClick={() => setAccount(false)}><i className="bi bi-person-circle" /> {tr('Profile')}</a>
                <button className="side-link m-1 text-danger border-0 bg-transparent" onClick={logout}><i className="bi bi-box-arrow-right" /> {tr('Sign out')}</button>
              </div>
            )}
          </div>
        </header>
        <main className="app-main" key={active.id}>{active.render(props)}</main>
      </div>
    </div>
  )
}
'@

$p = "web/src/main.jsx"
$c = Read-File $p
if (-not $c.Contains("layout.css")) {
    $c = Swap $c "import App from" "import 'bootstrap-icons/font/bootstrap-icons.css'`r`nimport './shared/theme/layout.css'`r`nimport App from"
    Save-File $p $c
}

$p = "web/src/shared/theme/branding.jsx"
$c = Read-File $p
if (-not $c.Contains("--brand:")) {
    $c = Swap $c ':root{--bs-body-font-family:' ':root{--brand:${c};--bs-body-font-family:'
    Save-File $p $c
}