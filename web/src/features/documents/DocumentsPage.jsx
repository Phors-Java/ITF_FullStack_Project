import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { getToken, clearToken } from '../../shared/auth'
import { tr } from '../../shared/i18n'

const ALLOWED = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png', 'webp']
const IMAGES = ['jpg', 'jpeg', 'png', 'webp']
const MAX_BYTES = 5 * 1024 * 1024
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')

const KPI_GRADIENTS = {
  g1: 'linear-gradient(135deg, #6b5ce7 0%, #3b82f6 100%)',
  g2: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
  g3: 'linear-gradient(135deg, #f97316 0%, #facc15 100%)',
  g4: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
}

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const extOf = name => String(name || '').split('.').pop().toLowerCase()
const hasFile = r => Number(r.has_attachment) === 1
const statusText = s => tr(s === 'done' ? 'Done' : 'Not done')
const sizeText = n => {
  const v = Number(n || 0)
  return v >= 1048576 ? `${(v / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1024))} KB`
}
const fileIcon = ext => ({
  pdf: 'file-earmark-pdf text-danger', doc: 'file-earmark-word text-primary', docx: 'file-earmark-word text-primary',
  xls: 'file-earmark-excel text-success', xlsx: 'file-earmark-excel text-success',
}[ext] || 'file-earmark-image text-info')

const headers = () => ({ Accept: 'application/json', Authorization: `Bearer ${getToken()}` })

function failure(res, data) {
  if (res.status === 401) { clearToken(); window.location.reload() }
  const first = data?.errors ? Object.values(data.errors)[0]?.[0] : ''
  return new Error(first || data?.message || 'Request failed')
}

async function sendForm(path, body) {
  const res = await fetch(`${API_BASE_URL}/api/v1${path}`, { method: 'POST', headers: headers(), body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw failure(res, data)
  return data
}

async function fetchFile(id) {
  const res = await fetch(`${API_BASE_URL}/api/v1/documents/in/${id}/file`, { headers: headers() })
  if (!res.ok) throw failure(res, {})
  return res.blob()
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function Modal({ title, onClose, children, large }) {
  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" tabIndex="-1" role="dialog" onMouseDown={e => e.target === e.currentTarget && onClose()}>
        <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${large ? 'modal-lg' : ''}`}>
          <div className="modal-content border-0 shadow-lg rounded-4 doc-glass-panel">
            <div className="modal-header border-bottom-0 pb-2">
              <h5 className="modal-title fw-bold">{title}</h5>
              <button type="button" className="btn-close" onClick={onClose} aria-label={tr('Close')} />
            </div>
            {children}
          </div>
        </div>
      </div>
    </>
  )
}

function InForm({ item, offices, positions, onClose, onSaved }) {
  const [f, setF] = useState(item
    ? { bringer_name: item.bringer_name, phone: item.phone || '', position: item.position || '', received_date: item.received_date || '', from_office: item.from_office || '', document_name: item.document_name || '' }
    : { bringer_name: '', phone: '', position: '', received_date: todayStr(), from_office: '', document_name: '' })
  const [file, setFile] = useState(null)
  const [removeOld, setRemoveOld] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const oldFile = item && hasFile(item) && !removeOld && !file

  function pick(e) {
    const chosen = e.target.files[0]
    e.target.value = ''
    if (!chosen) return
    if (!ALLOWED.includes(extOf(chosen.name))) return setError('This file type is not allowed')
    if (chosen.size > MAX_BYTES) return setError('File must be under 5 MB')
    setError('')
    setFile(chosen)
    setRemoveOld(false)
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = new FormData()
    Object.entries(f).forEach(([k, v]) => body.append(k, String(v).trim()))
    if (file) body.append('attachment', file)
    if (removeOld) body.append('remove_attachment', '1')
    try {
      await sendForm(item ? `/documents/in/${item.id}` : '/documents/in', body)
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small fw-medium mb-1">{tr(label)}</label>
      <input className="form-control" type={type} required value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit document' : 'Add incoming')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body pt-2">
          {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}
          <div className="row g-3">
            <div className="col-12">
              <label className="form-label small fw-medium mb-1">{tr('Document name')}</label>
              <input className="form-control" required maxLength="200" value={f.document_name} onChange={e => set('document_name', e.target.value)} />
            </div>
            {input('bringer_name', 'Brought by', 'text', { maxLength: 150 })}
            {input('phone', 'Phone', 'tel', { maxLength: 20, placeholder: '012 345 678' })}
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('Position')}</label>
              <input className="form-control" list="doc-positions" required maxLength="100" value={f.position} onChange={e => set('position', e.target.value)} />
              <datalist id="doc-positions">{positions.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('From office')}</label>
              <input className="form-control" list="doc-offices" required maxLength="150" value={f.from_office} onChange={e => set('from_office', e.target.value)} />
              <datalist id="doc-offices">{offices.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            {input('received_date', 'Date received', 'date', { max: todayStr() })}
            <div className="col-12">
              <label className="form-label small fw-medium mb-1">{tr('Attachment')}</label>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <label className="btn btn-sm btn-outline-primary rounded-pill px-3 mb-0">
                  <i className="bi bi-paperclip me-1" /> {tr('Choose file')}
                  <input type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={pick} />
                </label>
                {file && (
                  <span className="small">
                    <i className={`bi bi-${fileIcon(extOf(file.name))}`} /> {file.name} ({sizeText(file.size)}){' '}
                    <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setFile(null)}>{tr('Remove file')}</button>
                  </span>
                )}
                {oldFile && (
                  <span className="small">
                    <i className={`bi bi-${fileIcon(extOf(item.attachment_name))}`} /> {item.attachment_name} ({sizeText(item.attachment_size)}){' '}
                    <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setRemoveOld(true)}>{tr('Remove file')}</button>
                  </span>
                )}
              </div>
              <div className="form-text">{tr('Allowed files')}</div>
            </div>
          </div>
        </div>
        <div className="modal-footer border-top-0 pt-2">
          <button type="button" className="btn btn-outline-secondary rounded-pill px-3" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary rounded-pill px-4" disabled={busy}>{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

function OutForm({ item, offices, onClose, onSaved }) {
  const [f, setF] = useState(item
    ? { document_name: item.document_name || '', category: item.category || 'office', recipient: item.recipient || '', phone: item.phone || '', sent_to: item.sent_to || '', sent_date: item.sent_date || '', received_date: item.received_date || '', status: item.status || 'pending' }
    : { document_name: '', category: 'office', recipient: '', phone: '', sent_to: '', sent_date: todayStr(), received_date: '', status: 'pending' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim() === '' ? null : String(v).trim()]))
    try {
      await api(item ? `/documents/out/${item.id}` : '/documents/out', { method: 'POST', body: JSON.stringify(body) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small fw-medium mb-1">{tr(label)}</label>
      <input className="form-control" type={type} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit document' : 'Add outgoing')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body pt-2">
          {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}
          <div className="row g-3">
            <div className="col-12">
              <label className="form-label small fw-medium mb-1">{tr('Document name')}</label>
              <input className="form-control" required maxLength="200" value={f.document_name} onChange={e => set('document_name', e.target.value)} />
            </div>
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('Category')}</label>
              <select className="form-select" value={f.category} onChange={e => set('category', e.target.value)}>
                <option value="office">{tr('office')}</option><option value="faculty">{tr('faculty')}</option>
              </select>
            </div>
            {input('recipient', 'Recipient', 'text', { required: true, maxLength: 150 })}
            {input('phone', 'Phone', 'tel', { maxLength: 20, placeholder: '012 345 678' })}
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('Sent to office')}</label>
              <input className="form-control" list="doc-sent-to" required maxLength="150" value={f.sent_to} onChange={e => set('sent_to', e.target.value)} />
              <datalist id="doc-sent-to">{offices.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            {input('sent_date', 'Date sent', 'date', { required: true, max: todayStr() })}
            {input('received_date', 'Date of receipt', 'date', { min: f.sent_date || undefined, max: todayStr() })}
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('Status')}</label>
              <select className="form-select" value={f.status} onChange={e => set('status', e.target.value)}>
                <option value="pending">{tr('Not done')}</option><option value="done">{tr('Done')}</option>
              </select>
            </div>
          </div>
        </div>
        <div className="modal-footer border-top-0 pt-2">
          <button type="button" className="btn btn-outline-secondary rounded-pill px-3" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary rounded-pill px-4" disabled={busy}>{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

function Attachment({ item, onZoom }) {
  const ext = extOf(item.attachment_name)
  const image = IMAGES.includes(ext)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!image) return undefined
    let alive = true
    let made = ''
    fetchFile(item.id).then(blob => { if (alive) { made = URL.createObjectURL(blob); setUrl(made) } }).catch(e => setError(e.message))
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [item.id, image])

  return (
    <div>
      {error && <div className="alert alert-danger py-1 small">{error}</div>}
      {image && url && (
        <img
          src={url}
          alt={item.attachment_name}
          className="img-fluid rounded-3 border mb-2"
          style={{ maxHeight: 280, cursor: 'zoom-in' }}
          onClick={() => onZoom(url)}
        />
      )}
      <div className="d-flex align-items-center gap-2 rounded-3 border bg-body-tertiary p-2 px-3">
        <i className={`bi bi-${fileIcon(ext)} fs-4`} />
        <div className="small text-break">
          <div className="fw-medium">{item.attachment_name}</div>
          <div className="text-muted">{sizeText(item.attachment_size)}</div>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-outline-primary rounded-pill ms-auto text-nowrap"
          onClick={() => fetchFile(item.id).then(b => saveBlob(b, item.attachment_name)).catch(e => setError(e.message))}
        >
          <i className="bi bi-download me-1" /> {tr('Download file')}
        </button>
      </div>
    </div>
  )
}

function Details({ kind, item, canEdit, onClose, onEdit, onZoom }) {
  const rows = kind === 'in'
    ? [['Document name', item.document_name], ['Brought by', item.bringer_name], ['Position', item.position], ['Phone', item.phone ? <a href={`tel:${item.phone.replace(/\s+/g, '')}`}>{item.phone}</a> : '-'], ['From office', item.from_office], ['Date received', item.received_date]]
    : [['Document name', item.document_name], ['Category', tr(item.category)], ['Recipient', item.recipient], ['Phone', item.phone ? <a href={`tel:${item.phone.replace(/\s+/g, '')}`}>{item.phone}</a> : '-'], ['Sent to office', item.sent_to], ['Date sent', item.sent_date], ['Date of receipt', item.received_date || '-'], ['Status', statusText(item.status)]]
  return (
    <Modal title={tr('Document details')} onClose={onClose} large>
      <div className="modal-body pt-2">
        <dl className="row small mb-3 g-2">
          {rows.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="col-sm-4 text-muted fw-medium">{tr(k)}</dt>
              <dd className="col-sm-8 fw-semibold mb-0">{v}</dd>
            </Fragment>
          ))}
        </dl>
        {kind === 'in' && (hasFile(item)
          ? <Attachment item={item} onZoom={onZoom} />
          : <div className="text-muted small"><i className="bi bi-paperclip me-1" /> {tr('No attachment')}</div>)}
      </div>
      <div className="modal-footer border-top-0 pt-2">
        {canEdit && (
          <button type="button" className="btn btn-outline-primary rounded-pill px-3" onClick={onEdit}>
            <i className="bi bi-pencil-square me-1" /> {tr('Edit')}
          </button>
        )}
        <button type="button" className="btn btn-secondary rounded-pill px-4" onClick={onClose}>{tr('Close')}</button>
      </div>
    </Modal>
  )
}

export default function DocumentsPage({ user }) {
  const can = p => Boolean(user?.is_admin || user?.permissions?.includes(p))
  const [tab, setTab] = useState(localStorage.getItem('documents_tab') === 'out' ? 'out' : 'in')
  const [data, setData] = useState({ in: [], out: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('new')
  const [modal, setModal] = useState(null)
  const [zoom, setZoom] = useState(null)

  const load = () => Promise.all([api('/documents/in'), api('/documents/out')])
    .then(([i, o]) => setData({ in: Array.isArray(i) ? i : i?.data || [], out: Array.isArray(o) ? o : o?.data || [] }))
    .catch(e => setError(e.message))
    .finally(() => setLoading(false))
  useEffect(() => { load() }, [])

  function changeTab(next) {
    setTab(next)
    localStorage.setItem('documents_tab', next)
    setSearch(''); setFrom(''); setTo(''); setCategory(''); setStatus(''); setSort('new')
  }
  const saved = () => { setModal(null); load() }

  const items = data[tab]
  const dateKey = tab === 'in' ? 'received_date' : 'sent_date'
  const offices = useMemo(() => [...new Set([...data.in.map(r => r.from_office), ...data.out.map(r => r.sent_to)].filter(Boolean))].sort(), [data])
  const positions = useMemo(() => [...new Set(data.in.map(r => r.position).filter(Boolean))].sort(), [data])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const text = r => (tab === 'in'
      ? [r.document_name, r.bringer_name, r.position, r.phone, r.from_office, r.attachment_name]
      : [r.document_name, r.recipient, r.phone, r.sent_to]).join(' ').toLowerCase()
    const list = items.filter(r => (!from || r[dateKey] >= from) && (!to || r[dateKey] <= to)
      && (tab === 'in' || ((!category || r.category === category) && (!status || r.status === status)))
      && (!q || text(r).includes(q)))
    const order = {
      new: (a, b) => String(b[dateKey]).localeCompare(String(a[dateKey])) || b.id - a.id,
      old: (a, b) => String(a[dateKey]).localeCompare(String(b[dateKey])) || a.id - b.id,
      name: (a, b) => a.document_name.localeCompare(b.document_name),
    }[sort]
    return [...list].sort(order)
  }, [items, tab, dateKey, search, from, to, category, status, sort])

  async function run(work) {
    setError('')
    try { await work(); await load() } catch (e) { setError(e.message) }
  }
  const remove = r => window.confirm(`${tr('Delete this document?')} ${r.document_name}`) && run(() => api(`/documents/${tab}/${r.id}`, { method: 'DELETE' }))
  const markDone = r => run(() => api(`/documents/out/${r.id}/done`, { method: 'PATCH' }))

  const hasFilters = Boolean(search || from || to || category || status)
  const clearFilters = () => { setSearch(''); setFrom(''); setTo(''); setCategory(''); setStatus('') }

  const month = todayStr().slice(0, 7)
  const stats = tab === 'in'
    ? [
        { key: 'all', label: 'Total', value: shown.length, icon: 'inbox', tone: 'g1', filterVal: '' },
        { key: 'month', label: 'This month', value: shown.filter(r => String(r.received_date).startsWith(month)).length, icon: 'calendar-event', tone: 'g4', filterVal: '' },
        { key: 'file', label: 'With attachment', value: shown.filter(hasFile).length, icon: 'paperclip', tone: 'g2', filterVal: '' },
      ]
    : [
        { key: 'all', label: 'Total', value: shown.length, icon: 'send', tone: 'g1', filterVal: '' },
        { key: 'done', label: 'Done', value: shown.filter(r => r.status === 'done').length, icon: 'check2-circle', tone: 'g2', filterVal: 'done' },
        { key: 'pending', label: 'Not done', value: shown.filter(r => r.status !== 'done').length, icon: 'hourglass-split', tone: 'g3', filterVal: 'pending' },
      ]

  const actions = r => (
    <div className="d-inline-flex gap-1">
      <button type="button" className="btn btn-sm btn-outline-primary rounded-2" title={tr('View')} onClick={() => setModal({ type: 'view', item: r })}><i className="bi bi-eye" /></button>
      {can('documents.update') && <button type="button" className="btn btn-sm btn-outline-secondary rounded-2" title={tr('Edit')} onClick={() => setModal({ type: 'form', item: r })}><i className="bi bi-pencil-square" /></button>}
      {tab === 'out' && r.status !== 'done' && can('documents.update') && <button type="button" className="btn btn-sm btn-outline-success rounded-2" title={tr('Mark done')} onClick={() => markDone(r)}><i className="bi bi-check2-circle" /></button>}
      {user?.is_admin && <button type="button" className="btn btn-sm btn-outline-danger rounded-2" title={tr('Delete')} onClick={() => remove(r)}><i className="bi bi-trash" /></button>}
    </div>
  )

  return (
    <div style={{ paddingBottom: 88 }}>
      <style>{`
        .doc-glass-shell {
          position: relative;
          border-radius: 22px;
          padding: 18px;
          background: color-mix(in srgb, var(--bs-body-bg) 78%, transparent);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 14px 36px rgba(2, 6, 23, 0.24);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }
        .doc-kpi-card {
          position: relative;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.28);
          border-radius: 20px;
          color: #fff;
          min-height: 132px;
          box-shadow: 0 12px 28px rgba(15, 23, 42, 0.28);
          transition: transform 0.18s ease, box-shadow 0.18s ease;
        }
        .doc-kpi-card::before,
        .doc-kpi-card::after {
          content: "";
          position: absolute;
          border-radius: 50%;
          pointer-events: none;
        }
        .doc-kpi-card::before {
          width: 150px;
          height: 150px;
          right: -38px;
          top: -44px;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.06) 72%);
          border: 1px solid rgba(255, 255, 255, 0.22);
        }
        .doc-kpi-card::after {
          width: 106px;
          height: 106px;
          right: 28px;
          bottom: -50px;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.03) 75%);
          border: 1px solid rgba(255, 255, 255, 0.16);
        }
        .doc-kpi-sheen {
          position: absolute;
          inset: 0;
          background: linear-gradient(160deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.04) 48%, rgba(15, 23, 42, 0.14) 100%);
          pointer-events: none;
        }
        .doc-kpi-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 18px 34px rgba(15, 23, 42, 0.36);
        }
        .doc-kpi-clickable { cursor: pointer; }
        .doc-kpi-active {
          outline: 3px solid rgba(255, 255, 255, 0.92);
          outline-offset: -3px;
        }
        .doc-glass-panel {
          border-radius: 18px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          background: color-mix(in srgb, var(--bs-body-bg) 84%, transparent);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
        }
      `}</style>

      <div className="doc-glass-shell">
        <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
          <h4 className="fw-bold mb-0 me-auto">{tr('Documents')}</h4>
          {can('documents.create') && (
            <button type="button" className="btn btn-primary rounded-3 px-3" onClick={() => setModal({ type: 'form', item: null })}>
              <i className="bi bi-plus-lg me-1" /> {tr(tab === 'in' ? 'Add incoming' : 'Add outgoing')}
            </button>
          )}
        </div>

        <ul className="nav nav-pills gap-2 mb-3">
          {[['in', 'Incoming documents', 'box-arrow-in-down'], ['out', 'Outgoing documents', 'box-arrow-up']].map(([id, label, icon]) => (
            <li className="nav-item" key={id}>
              <button
                type="button"
                className={`nav-link rounded-3 ${tab === id ? 'active' : 'border text-body'}`}
                style={tab === id ? { background: 'var(--brand)' } : {}}
                onClick={() => changeTab(id)}
              >
                <i className={`bi bi-${icon} me-1`} /> {tr(label)}{' '}
                <span className={`badge rounded-pill ms-1 ${tab === id ? 'bg-dark bg-opacity-25 text-white' : 'bg-body-tertiary text-body border'}`}>
                  {data[id].length}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}

        <div className="row g-3 mb-3">
          {stats.map(s => {
            const clickable = tab === 'out' && s.filterVal !== ''
            const active = clickable && status === s.filterVal
            return (
              <div className="col-12 col-md-4" key={s.key}>
                <div
                  className={`doc-kpi-card p-3 p-md-4 d-flex flex-column justify-content-between ${clickable ? 'doc-kpi-clickable' : ''} ${active ? 'doc-kpi-active' : ''}`}
                  style={{ background: KPI_GRADIENTS[s.tone] || KPI_GRADIENTS.g1 }}
                  role={clickable ? 'button' : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={clickable ? () => setStatus(prev => (prev === s.filterVal ? '' : s.filterVal)) : undefined}
                  onKeyDown={clickable ? e => (e.key === 'Enter' || e.key === ' ') && setStatus(prev => (prev === s.filterVal ? '' : s.filterVal)) : undefined}
                >
                  <span className="doc-kpi-sheen" />
                  <div className="position-relative" style={{ zIndex: 1 }}>
                    <i className={`bi bi-${s.icon} fs-3`} />
                  </div>
                  <div className="position-relative mt-3" style={{ zIndex: 1 }}>
                    <div className="fs-2 fw-bold lh-1">{s.value}</div>
                    <div className="small mt-1" style={{ opacity: 0.94 }}>
                      {tr(s.label)}
                      {clickable && (
                        <span className="ms-2 badge rounded-pill bg-dark bg-opacity-25 text-white fw-normal">
                          {active ? 'ON' : 'Filter'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="card doc-glass-panel shadow-sm mb-3">
          <div className="card-body py-2 px-3">
            <div className="row g-2 align-items-center">
              <div className="col-lg-3">
                <div className="input-group">
                  <span className="input-group-text bg-transparent border-end-0"><i className="bi bi-search text-muted" /></span>
                  <input className="form-control border-start-0" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} />
                </div>
              </div>
              <div className="col-6 col-lg-2"><input className="form-control" type="date" aria-label={tr('From')} value={from} onChange={e => setFrom(e.target.value)} /></div>
              <div className="col-6 col-lg-2"><input className="form-control" type="date" aria-label={tr('To')} value={to} onChange={e => setTo(e.target.value)} /></div>
              {tab === 'out' && (
                <>
                  <div className="col-6 col-lg-2">
                    <select className="form-select" value={category} onChange={e => setCategory(e.target.value)}>
                      <option value="">{tr('All types')}</option>
                      <option value="office">{tr('office')}</option>
                      <option value="faculty">{tr('faculty')}</option>
                    </select>
                  </div>
                  <div className="col-6 col-lg-2">
                    <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                      <option value="">{tr('All status')}</option>
                      <option value="done">{tr('Done')}</option>
                      <option value="pending">{tr('Not done')}</option>
                    </select>
                  </div>
                </>
              )}
              <div className={`col-12 ${tab === 'out' ? 'col-lg-1' : 'col-lg-3'} d-flex gap-2 justify-content-lg-end`}>
                <select className="form-select" value={sort} onChange={e => setSort(e.target.value)} aria-label={tr('Sort by')}>
                  <option value="new">{tr('Newest first')}</option>
                  <option value="old">{tr('Oldest first')}</option>
                  <option value="name">{tr('Sort by')}: {tr('Name')}</option>
                </select>
                {hasFilters && (
                  <button type="button" className="btn btn-outline-secondary" title="Clear filters" onClick={clearFilters}>
                    <i className="bi bi-x-lg" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>
        ) : shown.length === 0 ? (
          <div className="card doc-glass-panel text-center text-muted py-5">
            <div>
              <i className="bi bi-folder2-open fs-1 opacity-50" />
              <div className="mt-2">{tr('No data')}</div>
              {hasFilters && (
                <button type="button" className="btn btn-sm btn-outline-primary rounded-pill mt-2" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </div>
        ) : tab === 'in' ? (
          <div className="card doc-glass-panel shadow-sm overflow-hidden">
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>{tr('Date received')}</th><th>{tr('Document name')}</th><th>{tr('Brought by')}</th><th>{tr('Position')}</th><th>{tr('Phone')}</th><th>{tr('From office')}</th><th></th><th className="text-end"></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(r => (
                    <tr key={r.id}>
                      <td className="text-nowrap">{r.received_date}</td>
                      <td className="fw-medium">{r.document_name}</td>
                      <td>{r.bringer_name}</td>
                      <td><span className="badge rounded-pill bg-body-tertiary text-body border fw-normal">{r.position}</span></td>
                      <td>{r.phone}</td>
                      <td>{r.from_office}</td>
                      <td>{hasFile(r) && <i className={`bi bi-${fileIcon(extOf(r.attachment_name))}`} title={r.attachment_name} />}</td>
                      <td className="text-nowrap text-end">{actions(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="card doc-glass-panel shadow-sm overflow-hidden">
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>{tr('Date sent')}</th><th>{tr('Document name')}</th><th>{tr('Category')}</th><th>{tr('Recipient')}</th><th>{tr('Phone')}</th><th>{tr('Sent to office')}</th><th>{tr('Date of receipt')}</th><th>{tr('Status')}</th><th className="text-end"></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(r => {
                    const tone = r.category === 'faculty' ? 'info' : 'secondary'
                    const stTone = r.status === 'done' ? 'success' : 'warning'
                    return (
                      <tr key={r.id}>
                        <td className="text-nowrap">{r.sent_date}</td>
                        <td className="fw-medium">{r.document_name}</td>
                        <td><span className={`badge rounded-pill bg-${tone}-subtle text-${tone}-emphasis border border-${tone}-subtle`}>{tr(r.category)}</span></td>
                        <td>{r.recipient}</td>
                        <td>{r.phone || '-'}</td>
                        <td>{r.sent_to}</td>
                        <td>{r.received_date || '-'}</td>
                        <td><span className={`badge rounded-pill bg-${stTone}-subtle text-${stTone}-emphasis border border-${stTone}-subtle`}>{statusText(r.status)}</span></td>
                        <td className="text-nowrap text-end">{actions(r)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {modal?.type === 'form' && (tab === 'in'
        ? <InForm item={modal.item} offices={offices} positions={positions} onClose={() => setModal(null)} onSaved={saved} />
        : <OutForm item={modal.item} offices={offices} onClose={() => setModal(null)} onSaved={saved} />)}
      {modal?.type === 'view' && <Details kind={tab} item={modal.item} canEdit={can('documents.update')} onClose={() => setModal(null)} onEdit={() => setModal({ type: 'form', item: modal.item })} onZoom={setZoom} />}

      {zoom && (
        <div className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center" style={{ background: 'rgba(0,0,0,.85)', zIndex: 2000, cursor: 'zoom-out' }} onClick={() => setZoom(null)}>
          <img src={zoom} alt="" style={{ maxWidth: '92vw', maxHeight: '92vh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  )
}