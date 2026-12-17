import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { getToken, clearToken } from '../../shared/auth'
import { tr } from '../../shared/i18n'

const ALLOWED = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png', 'webp']
const IMAGES = ['jpg', 'jpeg', 'png', 'webp']
const MAX_BYTES = 5 * 1024 * 1024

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
  const res = await fetch(`/api/v1${path}`, { method: 'POST', headers: headers(), body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw failure(res, data)
  return data
}

async function fetchFile(id) {
  const res = await fetch(`/api/v1/documents/in/${id}/file`, { headers: headers() })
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
          <div className="modal-content">
            <div className="modal-header"><h5 className="modal-title">{title}</h5><button type="button" className="btn-close" onClick={onClose} aria-label={tr('Close')} /></div>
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
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} required value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit document' : 'Add incoming')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="row g-2">
            <div className="col-12"><label className="form-label small mb-0">{tr('Document name')}</label>
              <input className="form-control" required maxLength="200" value={f.document_name} onChange={e => set('document_name', e.target.value)} /></div>
            {input('bringer_name', 'Brought by', 'text', { maxLength: 150 })}
            {input('phone', 'Phone', 'tel', { maxLength: 20, placeholder: '012 345 678' })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Position')}</label>
              <input className="form-control" list="doc-positions" required maxLength="100" value={f.position} onChange={e => set('position', e.target.value)} />
              <datalist id="doc-positions">{positions.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('From office')}</label>
              <input className="form-control" list="doc-offices" required maxLength="150" value={f.from_office} onChange={e => set('from_office', e.target.value)} />
              <datalist id="doc-offices">{offices.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            {input('received_date', 'Date received', 'date', { max: todayStr() })}
            <div className="col-12">
              <label className="form-label small mb-1">{tr('Attachment')}</label>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <label className="btn btn-sm btn-outline-primary mb-0"><i className="bi bi-paperclip" /> {tr('Choose file')}
                  <input type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={pick} />
                </label>
                {file && <span className="small"><i className={`bi bi-${fileIcon(extOf(file.name))}`} /> {file.name} ({sizeText(file.size)}) <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setFile(null)}>{tr('Remove file')}</button></span>}
                {oldFile && <span className="small"><i className={`bi bi-${fileIcon(extOf(item.attachment_name))}`} /> {item.attachment_name} ({sizeText(item.attachment_size)}) <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setRemoveOld(true)}>{tr('Remove file')}</button></span>}
              </div>
              <div className="form-text">{tr('Allowed files')}</div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{tr('Save')}</button>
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
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit document' : 'Add outgoing')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="row g-2">
            <div className="col-12"><label className="form-label small mb-0">{tr('Document name')}</label>
              <input className="form-control" required maxLength="200" value={f.document_name} onChange={e => set('document_name', e.target.value)} /></div>
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Category')}</label>
              <select className="form-select" value={f.category} onChange={e => set('category', e.target.value)}>
                <option value="office">{tr('office')}</option><option value="faculty">{tr('faculty')}</option>
              </select>
            </div>
            {input('recipient', 'Recipient', 'text', { required: true, maxLength: 150 })}
            {input('phone', 'Phone', 'tel', { maxLength: 20, placeholder: '012 345 678' })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Sent to office')}</label>
              <input className="form-control" list="doc-sent-to" required maxLength="150" value={f.sent_to} onChange={e => set('sent_to', e.target.value)} />
              <datalist id="doc-sent-to">{offices.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            {input('sent_date', 'Date sent', 'date', { required: true, max: todayStr() })}
            {input('received_date', 'Date of receipt', 'date', { min: f.sent_date || undefined, max: todayStr() })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Status')}</label>
              <select className="form-select" value={f.status} onChange={e => set('status', e.target.value)}>
                <option value="pending">{tr('Not done')}</option><option value="done">{tr('Done')}</option>
              </select>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{tr('Save')}</button>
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
      {image && url && <img src={url} alt={item.attachment_name} className="img-fluid rounded border mb-2" style={{ maxHeight: 280, cursor: 'zoom-in' }} onClick={() => onZoom(url)} />}
      <div className="d-flex align-items-center gap-2">
        <i className={`bi bi-${fileIcon(ext)} fs-4`} />
        <div className="small text-break">{item.attachment_name}<div className="text-muted">{sizeText(item.attachment_size)}</div></div>
        <button className="btn btn-sm btn-outline-primary ms-auto text-nowrap" onClick={() => fetchFile(item.id).then(b => saveBlob(b, item.attachment_name)).catch(e => setError(e.message))}>
          <i className="bi bi-download" /> {tr('Download file')}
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
      <div className="modal-body">
        <dl className="row small mb-3">
          {rows.map(([k, v]) => <Fragment key={k}><dt className="col-sm-4">{tr(k)}</dt><dd className="col-sm-8">{v}</dd></Fragment>)}
        </dl>
        {kind === 'in' && (hasFile(item) ? <Attachment item={item} onZoom={onZoom} /> : <div className="text-muted small"><i className="bi bi-paperclip" /> {tr('No attachment')}</div>)}
      </div>
      <div className="modal-footer">
        {canEdit && <button className="btn btn-outline-primary" onClick={onEdit}><i className="bi bi-pencil-square" /> {tr('Edit')}</button>}
        <button className="btn btn-secondary" onClick={onClose}>{tr('Close')}</button>
      </div>
    </Modal>
  )
}

export default function DocumentsPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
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
    .then(([i, o]) => setData({ in: i, out: o }))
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

  const month = todayStr().slice(0, 7)
  const stats = tab === 'in'
    ? [['Total', shown.length, 'inbox', 'g1'], ['This month', shown.filter(r => String(r.received_date).startsWith(month)).length, 'calendar-event', 'g4'], ['With attachment', shown.filter(hasFile).length, 'paperclip', 'g2']]
    : [['Total', shown.length, 'send', 'g1'], ['Done', shown.filter(r => r.status === 'done').length, 'check2-circle', 'g2'], ['Not done', shown.filter(r => r.status !== 'done').length, 'hourglass-split', 'g3']]

  const actions = r => (
    <div className="btn-group btn-group-sm">
      <button className="btn btn-outline-primary" title={tr('View')} onClick={() => setModal({ type: 'view', item: r })}><i className="bi bi-eye" /></button>
      {can('documents.update') && <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setModal({ type: 'form', item: r })}><i className="bi bi-pencil-square" /></button>}
      {tab === 'out' && r.status !== 'done' && can('documents.update') && <button className="btn btn-outline-success" title={tr('Mark done')} onClick={() => markDone(r)}><i className="bi bi-check2-circle" /></button>}
      {user.is_admin && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => remove(r)}><i className="bi bi-trash" /></button>}
    </div>
  )

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <h4 className="mb-0 me-auto">{tr('Documents')}</h4>
        {can('documents.create') && <button className="btn btn-primary" onClick={() => setModal({ type: 'form', item: null })}><i className="bi bi-plus-lg" /> {tr(tab === 'in' ? 'Add incoming' : 'Add outgoing')}</button>}
      </div>

      <ul className="nav nav-pills mb-3">
        {[['in', 'Incoming documents', 'box-arrow-in-down'], ['out', 'Outgoing documents', 'box-arrow-up']].map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => changeTab(id)}>
              <i className={`bi bi-${icon}`} /> {tr(label)} <span className="badge text-bg-light ms-1">{data[id].length}</span>
            </button>
          </li>
        ))}
      </ul>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-3">
        {stats.map(([label, value, icon, tone]) => (
          <div className="col-12 col-md-4" key={label}>
            <div className={`gcard ${tone} p-3 h-100`}>
              <i className={`bi bi-${icon} gicon`} />
              <div className="fs-3 fw-semibold lh-1 mt-2">{value}</div>
              <div className="small opacity-75 mt-1">{tr(label)}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="row g-2 mb-3">
        <div className="col-lg-3"><div className="input-group"><span className="input-group-text"><i className="bi bi-search" /></span><input className="form-control" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} /></div></div>
        <div className="col-6 col-lg-2"><input className="form-control" type="date" aria-label={tr('From')} value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div className="col-6 col-lg-2"><input className="form-control" type="date" aria-label={tr('To')} value={to} onChange={e => setTo(e.target.value)} /></div>
        {tab === 'out' && (
          <>
            <div className="col-6 col-lg-2"><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="">{tr('All types')}</option><option value="office">{tr('office')}</option><option value="faculty">{tr('faculty')}</option></select></div>
            <div className="col-6 col-lg-2"><select className="form-select" value={status} onChange={e => setStatus(e.target.value)}><option value="">{tr('All status')}</option><option value="done">{tr('Done')}</option><option value="pending">{tr('Not done')}</option></select></div>
          </>
        )}
        <div className="col-12 col-lg-auto ms-lg-auto">
          <select className="form-select" value={sort} onChange={e => setSort(e.target.value)} aria-label={tr('Sort by')}>
            <option value="new">{tr('Newest first')}</option><option value="old">{tr('Oldest first')}</option><option value="name">{tr('Sort by')}: {tr('Name')}</option>
          </select>
        </div>
      </div>

      {loading ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>
        : shown.length === 0 ? <div className="text-center text-muted py-5"><i className="bi bi-folder2-open fs-1" /><div>{tr('No data')}</div></div>
        : tab === 'in' ? (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead><tr><th>{tr('Date received')}</th><th>{tr('Document name')}</th><th>{tr('Brought by')}</th><th>{tr('Position')}</th><th>{tr('Phone')}</th><th>{tr('From office')}</th><th></th><th></th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td className="text-nowrap">{r.received_date}</td><td>{r.document_name}</td><td>{r.bringer_name}</td><td>{r.position}</td><td>{r.phone}</td><td>{r.from_office}</td>
                    <td>{hasFile(r) && <i className={`bi bi-${fileIcon(extOf(r.attachment_name))}`} title={r.attachment_name} />}</td>
                    <td className="text-nowrap">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead><tr><th>{tr('Date sent')}</th><th>{tr('Document name')}</th><th>{tr('Category')}</th><th>{tr('Recipient')}</th><th>{tr('Phone')}</th><th>{tr('Sent to office')}</th><th>{tr('Date of receipt')}</th><th>{tr('Status')}</th><th></th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td className="text-nowrap">{r.sent_date}</td><td>{r.document_name}</td>
                    <td><span className={`badge text-bg-${r.category === 'faculty' ? 'info' : 'secondary'}`}>{tr(r.category)}</span></td>
                    <td>{r.recipient}</td><td>{r.phone || '-'}</td><td>{r.sent_to}</td><td>{r.received_date || '-'}</td>
                    <td><span className={`badge ${r.status === 'done' ? 'text-bg-success' : 'text-bg-warning'}`}>{statusText(r.status)}</span></td>
                    <td className="text-nowrap">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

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