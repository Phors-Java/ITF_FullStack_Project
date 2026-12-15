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