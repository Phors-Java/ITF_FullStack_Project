import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr, lang } from '../../shared/i18n'
import { UNITS, dayLine, monthLabel, signDateToday, suggestionLines } from './sentences'

const UNIT_KEYS = ['it_office', 'it_faculty']
const UNIT_NAME = { it_office: 'IT Technical Office', it_faculty: 'Faculty of IT' }
const LISTS = [['activities', 'Activities', 'p2'], ['challenges', 'Challenges', 'p3'], ['next_plans', 'Next plans', 'p1'], ['requests', 'Requests', 'p4']]

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const nextMonth = m => {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}
const monthEnd = m => {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)
}
const shiftMonth = (m, delta) => {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
const weekday = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === 'km' ? 'km-KH' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
const clean = list => list.map(s => String(s || '').trim()).filter(Boolean)

const blank = (unit, month, defaults) => ({
  submit_month: nextMonth(month),
  manager_name: defaults?.manager_name || '',
  phone: defaults?.phone || '',
  activities: [], challenges: [], next_plans: [], requests: [],
  lunar_date: '', sign_date: '',
  signer_title: defaults?.signer_title || UNITS[unit].signer,
  signer_name: defaults?.signer_name || '',
  status: 'draft',
})

const fromReport = r => ({
  submit_month: r.submit_month,
  manager_name: r.manager_name || '',
  phone: r.phone || '',
  activities: r.activities || [], challenges: r.challenges || [], next_plans: r.next_plans || [], requests: r.requests || [],
  lunar_date: r.lunar_date || '', sign_date: r.sign_date || '',
  signer_title: r.signer_title || '', signer_name: r.signer_name || '',
  status: r.status || 'draft',
})

function StatusBadge({ value }) {
  return <span className={`badge ${value === 'final' ? 'text-bg-success' : 'text-bg-warning'}`}>{tr(value === 'final' ? 'Final' : 'Draft')}</span>
}

function ListEditor({ title, tone, items, onChange, disabled, extra }) {
  const set = (i, v) => onChange(items.map((x, j) => (j === i ? v : x)))
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= items.length) return
    const next = [...items]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div className={`card panel-card ${tone} mb-3`}>
      <div className="card-body">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
          <h6 className="mb-0 me-auto">{tr(title)}</h6>
          {extra}
        </div>
        {items.length === 0 && <div className="text-muted small mb-3">{tr('Empty = none')}</div>}
        {items.map((text, i) => (
          <div className="d-flex gap-2 mb-2" key={i}>
            <span className="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0 text-white mt-1" style={{ width: 28, height: 28, fontSize: 13, background: 'var(--brand)' }}>{i + 1}</span>
            <textarea className="form-control" rows="2" maxLength="1000" disabled={disabled} value={text} onChange={e => set(i, e.target.value)} />
            {!disabled && (
              <div className="btn-group-vertical btn-group-sm">
                <button type="button" className="btn btn-outline-secondary" title={tr('Move up')} onClick={() => move(i, -1)}><i className="bi bi-chevron-up" /></button>
                <button type="button" className="btn btn-outline-secondary" title={tr('Move down')} onClick={() => move(i, 1)}><i className="bi bi-chevron-down" /></button>
                <button type="button" className="btn btn-outline-danger" title={tr('Delete')} onClick={() => onChange(items.filter((_, j) => j !== i))}><i className="bi bi-x-lg" /></button>
              </div>
            )}
          </div>
        ))}
        {!disabled && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => onChange([...items, ''])}><i className="bi bi-plus-lg" /> {tr('Add line')}</button>}
      </div>
    </div>
  )
}

function LogsPanel({ unit, month, logs, canCreate, canUpdate, reload }) {
  const first = `${month}-01`
  const last = monthEnd(month)
  const today = todayStr()
  const defaultDate = today >= first && today <= last ? today : first
  const [date, setDate] = useState(defaultDate)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { setDate(defaultDate) }, [defaultDate])

  const groups = useMemo(() => {
    const map = new Map()
    logs.forEach(l => {
      if (!map.has(l.log_date)) map.set(l.log_date, [])
      map.get(l.log_date).push(l)
    })
    return [...map]
  }, [logs])

  async function run(work) {
    setBusy(true)
    setError('')
    try {
      await work()
      await reload()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(e) {
    e.preventDefault()
    if (!text.trim() || busy) return
    if (await run(() => api('/monthly/logs', { method: 'POST', body: JSON.stringify({ unit, log_date: date, description: text }) }))) setText('')
  }

  async function saveEdit() {
    if (await run(() => api(`/monthly/logs/${editing.id}`, { method: 'PUT', body: JSON.stringify({ unit, log_date: editing.log_date, description: editing.description }) }))) setEditing(null)
  }

  const remove = l => window.confirm(`${tr('Delete this entry?')} ${l.description}`) && run(() => api(`/monthly/logs/${l.id}`, { method: 'DELETE' }))

  const stats = [
    ['Entries', logs.length, 'journal-text', 'g1', 'fs-3'],
    ['Days with entries', groups.length, 'calendar-check', 'g4', 'fs-3'],
    ['Last entry', logs.length ? logs[logs.length - 1].log_date : '-', 'clock-history', 'g2', 'fs-5'],
  ]

  return (
    <div>
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-3">
        {stats.map(([label, value, icon, tone, size]) => (
          <div className="col-12 col-md-4" key={label}>
            <div className={`gcard ${tone} p-3 h-100`}>
              <i className={`bi bi-${icon} gicon`} />
              <div className={`${size} fw-semibold lh-1 mt-2`}>{value}</div>
              <div className="small opacity-75 mt-1">{tr(label)}</div>
            </div>
          </div>
        ))}
      </div>

      {canCreate && (
        <form onSubmit={add} className="card border-0 shadow-sm mb-4" style={{ boxShadow: 'inset 4px 0 0 var(--brand), 0 .125rem .25rem rgba(0,0,0,.075)' }}>
          <div className="card-body">
            <div className="d-flex align-items-center gap-2 mb-3">
              <i className="bi bi-pencil-square" style={{ color: 'var(--brand)' }} />
              <h6 className="mb-0">{tr('New entry')}</h6>
              <span className="ms-auto small text-muted d-none d-md-inline">{tr('Ctrl+Enter to add')}</span>
            </div>
            <div className="row g-3">
              <div className="col-md-4 col-lg-3 col-xl-2">
                <label className="form-label small text-muted mb-1">{tr('Date')}</label>
                <input className="form-control" type="date" required min={first} max={today < last ? today : last} value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div className="col-md-8 col-lg-9 col-xl-10">
                <label className="form-label small text-muted mb-1">{tr('What was done')}</label>
                <textarea className="form-control" rows="3" required maxLength="500" value={text} onChange={e => setText(e.target.value)}
                  onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') add(e) }} />
                <div className="d-flex align-items-center mt-2">
                  <span className="small text-muted me-auto">{text.length}/500</span>
                  <button className="btn btn-primary px-4" disabled={busy || !text.trim()}><i className="bi bi-plus-lg" /> {tr('Add entry')}</button>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {groups.length === 0 ? (
        <div className="text-center text-muted py-5">
          <i className="bi bi-journal-text" style={{ fontSize: '3rem', opacity: 0.5 }} />
          <div className="mt-2">{tr('No entries this month')}</div>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {groups.map(([d, items]) => (
            <div className="d-flex gap-3" key={d}>
              <div className="flex-shrink-0 text-center text-white rounded-3 shadow-sm align-self-start py-2" style={{ width: 66, background: 'linear-gradient(135deg, var(--brand), #7c3aed)' }}>
                <div className="fs-4 fw-bold lh-1">{Number(d.slice(8, 10))}</div>
                <div className="small opacity-75">{weekday(d)}</div>
              </div>
              <div className="flex-grow-1 d-flex flex-column gap-2" style={{ minWidth: 0 }}>
                {items.map(l => (editing?.id === l.id ? (
                  <div className="rounded-3 border p-3 bg-body" key={l.id} style={{ borderColor: 'var(--brand)' }}>
                    <div className="row g-2">
                      <div className="col-md-4 col-lg-3">
                        <input className="form-control form-control-sm" type="date" min={first} max={last} value={editing.log_date} onChange={e => setEditing({ ...editing, log_date: e.target.value })} />
                      </div>
                      <div className="col-12">
                        <textarea className="form-control" rows="3" maxLength="500" value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} />
                      </div>
                    </div>
                    <div className="d-flex gap-2 justify-content-end mt-2">
                      <button className="btn btn-sm btn-secondary" onClick={() => setEditing(null)}><i className="bi bi-x-lg" /> {tr('Cancel')}</button>
                      <button className="btn btn-sm btn-primary" disabled={busy} onClick={saveEdit}><i className="bi bi-check-lg" /> {tr('Save')}</button>
                    </div>
                  </div>
                ) : (
                  <div className="d-flex align-items-start gap-3 rounded-3 border p-3 bg-body-tertiary" key={l.id}>
                    <div className="flex-grow-1" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{l.description}</div>
                    {canUpdate && (
                      <div className="btn-group btn-group-sm flex-shrink-0">
                        <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setEditing({ id: l.id, log_date: l.log_date, description: l.description })}><i className="bi bi-pencil-square" /></button>
                        <button className="btn btn-outline-danger" title={tr('Delete')} disabled={busy} onClick={() => remove(l)}><i className="bi bi-trash" /></button>
                      </div>
                    )}
                  </div>
                )))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function HistoryPanel({ items, onOpen, canDelete, onDelete }) {
  if (items.length === 0) return <div className="text-center text-muted py-5"><i className="bi bi-folder2-open fs-1" /><div>{tr('No data')}</div></div>
  return (
    <div className="table-responsive">
      <table className="table table-sm table-hover align-middle">
        <thead><tr><th>{tr('Work month')}</th><th>{tr('Unit')}</th><th>{tr('Submission month')}</th><th>{tr('Status')}</th><th>{tr('Last updated')}</th><th></th></tr></thead>
        <tbody>
          {items.map(r => (
            <tr key={r.id}>
              <td>{r.report_month}</td><td>{tr(UNIT_NAME[r.unit] || r.unit)}</td><td>{r.submit_month}</td><td><StatusBadge value={r.status} /></td>
              <td className="text-nowrap">{String(r.updated_at || '').slice(0, 16)}</td>
              <td className="text-nowrap">
                <div className="btn-group btn-group-sm">
                  <button className="btn btn-outline-primary" onClick={() => onOpen(r)}><i className="bi bi-box-arrow-up-right" /> {tr('Open')}</button>
                  {canDelete && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => onDelete(r)}><i className="bi bi-trash" /></button>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function MonthlyPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
  const [unit, setUnit] = useState('it_office')
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [tab, setTab] = useState('logs')
  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [logs, setLogs] = useState([])
  const [suggest, setSuggest] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [withDate, setWithDate] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadLogs = useCallback(async (u, m) => setLogs(await api(`/monthly/logs?unit=${u}&month=${m}`)), [])
  const loadHistory = useCallback(() => api('/monthly/reports').then(setHistory).catch(() => {}), [])

  const load = useCallback(async (u, m) => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const [l, r, s, preset] = await Promise.all([
        api(`/monthly/logs?unit=${u}&month=${m}`),
        api(`/monthly/reports/${u}/${m}`),
        u === 'it_office' ? api(`/monthly/suggestions?month=${m}`) : Promise.resolve(null),
        api('/settings/report-defaults').catch(() => ({})),
      ])
      setLogs(l)
      setSuggest(s)
      setSaved(r.report)
      if (r.report) {
        setForm(fromReport(r.report))
        setDirty(false)
      } else {
        const saved = preset?.[u]
        const f = blank(u, m, saved && Object.values(saved).some(Boolean) ? saved : r.defaults)
        f.activities = l.map(x => dayLine(x.log_date, x.description, true))
        setForm(f)
        setDirty(f.activities.length > 0)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(unit, month) }, [unit, month, load])
  useEffect(() => { loadHistory() }, [loadHistory])

  const guard = go => { if (!dirty || window.confirm(tr('Discard unsaved changes?'))) go() }
  const update = (key, value) => { setForm(f => ({ ...f, [key]: value })); setDirty(true) }

  const canCreate = can('monthly.create')
  const canUpdate = can('monthly.update')
  const locked = !!saved && saved.status === 'final' && !user.is_admin
  const readOnly = locked || (saved ? !canUpdate : !canCreate)
  const lines = useMemo(() => (suggest ? suggestionLines(suggest) : []), [suggest])

  const addToActivities = texts => {
    const fresh = texts.filter(t => !form.activities.includes(t))
    if (fresh.length) update('activities', [...form.activities, ...fresh])
    setMessage(`+${fresh.length}`)
  }
  const pull = () => addToActivities(logs.map(l => dayLine(l.log_date, l.description, withDate)))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const body = { ...form, activities: clean(form.activities), challenges: clean(form.challenges), next_plans: clean(form.next_plans), requests: clean(form.requests) }
      const r = await api(`/monthly/reports/${unit}/${month}`, { method: 'PUT', body: JSON.stringify(body) })
      setSaved(r)
      setForm(fromReport(r))
      setDirty(false)
      setMessage(tr('Report saved'))
      loadHistory()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function exportWord() {
    setBusy(true)
    setError('')
    try {
      const { toBlob } = await import('./reportDocx')
      const u = UNITS[unit]
      const blob = await toBlob({
        monthLabel: monthLabel(month), submitLabel: monthLabel(form.submit_month || nextMonth(month)),
        unitLabel: u.label, unitName: u.name, managerName: form.manager_name, phone: form.phone,
        activities: form.activities, challenges: form.challenges, nextPlans: form.next_plans, requests: form.requests,
        lunarDate: form.lunar_date, signDate: form.sign_date, signerTitle: form.signer_title, signerName: form.signer_name,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `monthly_report_${unit}_${month}.docx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const openReport = r => guard(() => { setUnit(r.unit); setMonth(r.report_month); setTab('report') })
  const removeReport = r => {
    if (!window.confirm(tr('Delete this report?'))) return
    api(`/monthly/reports/${r.id}`, { method: 'DELETE' }).then(() => { loadHistory(); if (r.unit === unit && r.report_month === month) load(unit, month) }).catch(e => setError(e.message))
  }

  const field = (key, label, type = 'text', extra = {}, col = 'col-md-6') => (
    <div className={col}>
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} disabled={readOnly} value={form[key]} onChange={e => update(key, e.target.value)} {...extra} />
    </div>
  )

  return (
    <div>
      <div className="card border-0 shadow-sm mb-3" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--brand) 16%, var(--bs-body-bg)), var(--bs-body-bg) 70%)' }}>
        <div className="card-body d-flex flex-wrap align-items-center gap-3">
          <div className="rounded-3 d-flex align-items-center justify-content-center text-white flex-shrink-0" style={{ width: 52, height: 52, background: 'linear-gradient(135deg, var(--brand), #7c3aed)' }}>
            <i className="bi bi-file-earmark-text fs-3" />
          </div>
          <div className="me-auto">
            <h4 className="mb-0">{tr('Monthly reports')}</h4>
            <div className="text-muted small">{tr(UNIT_NAME[unit])} &middot; {monthLabel(month)}</div>
          </div>
          <div className="btn-group">
            {UNIT_KEYS.map(u => (
              <button key={u} className="btn btn-outline-secondary" style={unit === u ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}}
                onClick={() => unit !== u && guard(() => setUnit(u))}>
                <i className={`bi bi-${u === 'it_office' ? 'pc-display' : 'mortarboard'} me-1`} />{tr(UNIT_NAME[u])}
              </button>
            ))}
          </div>
          <div className="input-group" style={{ width: 'auto' }}>
            <button className="btn btn-outline-secondary" title={tr('Previous month')} onClick={() => guard(() => setMonth(shiftMonth(month, -1)))}><i className="bi bi-chevron-left" /></button>
            <input className="form-control" style={{ maxWidth: 190 }} type="month" aria-label={tr('Work month')} value={month} onChange={e => e.target.value && guard(() => setMonth(e.target.value))} />
            <button className="btn btn-outline-secondary" title={tr('Next month')} onClick={() => guard(() => setMonth(shiftMonth(month, 1)))}><i className="bi bi-chevron-right" /></button>
          </div>
        </div>
      </div>

      <ul className="nav nav-pills gap-1 mb-3">
        {[['logs', 'Daily log', 'journal-text'], ['report', 'Monthly report', 'file-earmark-text'], ['history', 'History', 'clock-history']].map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => setTab(id)}>
              <i className={`bi bi-${icon}`} /> {tr(label)}
              {id === 'logs' && <span className="badge text-bg-light ms-1">{logs.length}</span>}
              {id === 'report' && saved && <span className={`badge ms-1 ${saved.status === 'final' ? 'text-bg-success' : 'text-bg-warning'}`}>{tr(saved.status === 'final' ? 'Final' : 'Draft')}</span>}
            </button>
          </li>
        ))}
      </ul>

      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-info py-2">{message}</div>}

      {loading || !form ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div> : (
        <>
          {tab === 'logs' && <LogsPanel unit={unit} month={month} logs={logs} canCreate={canCreate} canUpdate={canUpdate} reload={() => loadLogs(unit, month)} />}

          {tab === 'history' && <HistoryPanel items={history} onOpen={openReport} canDelete={user.is_admin} onDelete={removeReport} />}

          {tab === 'report' && (
            <form onSubmit={save}>
              {locked && <div className="alert alert-warning py-2"><i className="bi bi-lock" /> {tr('This report is final')}</div>}
              {!saved && <div className="alert alert-secondary py-2">{tr('Not saved yet')}</div>}

              <div className="card panel-card p6 mb-3">
                <div className="card-body row g-2">
                  <div className="col-12 fw-semibold">{tr(UNIT_NAME[unit])} &middot; {monthLabel(month)}</div>
                  {field('manager_name', 'Manager', 'text', { required: true, maxLength: 150 })}
                  {field('phone', 'Phone', 'tel', { maxLength: 30 })}
                  {field('submit_month', 'Submission month', 'month', { required: true })}
                  <div className="col-md-6">
                    <label className="form-label small mb-0">{tr('Status')}</label>
                    <select className="form-select" disabled={readOnly} value={form.status} onChange={e => update('status', e.target.value)}>
                      <option value="draft">{tr('Draft')}</option><option value="final">{tr('Final')}</option>
                    </select>
                  </div>
                </div>
              </div>

              {!readOnly && lines.length > 0 && (
                <div className="card panel-card p4 mb-3">
                  <div className="card-body">
                    <div className="d-flex align-items-center mb-2">
                      <h6 className="mb-0 me-auto"><i className="bi bi-lightbulb" /> {tr('Suggestions from the system')}</h6>
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => addToActivities(lines)}>{tr('Add all')}</button>
                    </div>
                    {lines.map(t => (
                      <div className="d-flex align-items-start gap-2 mb-1" key={t}>
                        <button type="button" className="btn btn-sm btn-outline-secondary py-0" disabled={form.activities.includes(t)} onClick={() => addToActivities([t])}><i className="bi bi-plus-lg" /></button>
                        <span className="small">{t}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {LISTS.map(([key, label, tone]) => (
                <ListEditor key={key} title={label} tone={tone} items={form[key]} disabled={readOnly} onChange={v => update(key, v)}
                  extra={key === 'activities' && !readOnly && (
                    <>
                      <label className="form-check mb-0 small"><input className="form-check-input" type="checkbox" checked={withDate} onChange={e => setWithDate(e.target.checked)} /><span className="form-check-label">{tr('Add the date to each line')}</span></label>
                      <button type="button" className="btn btn-sm btn-outline-primary" disabled={logs.length === 0} onClick={pull}><i className="bi bi-arrow-down-circle" /> {tr('Pull from daily log')} ({logs.length})</button>
                    </>
                  )} />
              ))}

              <div className="card panel-card p5 mb-3">
                <div className="card-body row g-2">
                  {field('lunar_date', 'Lunar date', 'text', { maxLength: 200 }, 'col-12')}
                  <div className="col-md-8">
                    <label className="form-label small mb-0">{tr('Sign date')}</label>
                    <div className="input-group">
                      <input className="form-control" maxLength="200" disabled={readOnly} value={form.sign_date} onChange={e => update('sign_date', e.target.value)} />
                      {!readOnly && <button type="button" className="btn btn-outline-secondary" onClick={() => update('sign_date', signDateToday())}>{tr('Today')}</button>}
                    </div>
                  </div>
                  <div className="col-md-4" />
                  <div className="col-md-6">
                    <label className="form-label small mb-0">{tr('Signer title')}</label>
                    <textarea className="form-control" rows="2" maxLength="150" disabled={readOnly} value={form.signer_title} onChange={e => update('signer_title', e.target.value)} />
                  </div>
                  {field('signer_name', 'Signer name', 'text', { maxLength: 150 })}
                </div>
              </div>

              <div className="d-flex flex-wrap gap-2 align-items-center">
                {!readOnly && <button className="btn btn-primary" disabled={busy}><i className="bi bi-save" /> {tr('Save report')}</button>}
                <button type="button" className="btn btn-outline-success" disabled={busy} onClick={exportWord}><i className="bi bi-file-earmark-word" /> {tr('Export Word')}</button>
                {dirty && <span className="badge text-bg-warning">{tr('Unsaved changes')}</span>}
              </div>
            </form>
          )}
        </>
      )}
    </div>
  )
}