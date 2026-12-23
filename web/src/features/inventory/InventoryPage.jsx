import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { resizeImage } from '../../shared/image'

const CURRENCY = '$'
const STATUSES = ['available', 'low', 'out', 'damaged']
const TONE = { available: 'success', low: 'warning', out: 'secondary', damaged: 'danger' }
const KPI_GRADIENTS = {
  primary: 'linear-gradient(135deg, #6b5ce7 0%, #3b82f6 100%)',
  success: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
  info: 'linear-gradient(135deg, #ec4899 0%, #fb7185 100%)',
  warning: 'linear-gradient(135deg, #f97316 0%, #facc15 100%)',
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const money = n => `${CURRENCY}${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const blank = () => ({ name: '', category: '', unit: '', price: '', quantity: 0, qty_in: 0, qty_out: 0, qty_new: 0, purchase_date: '', status: 'available', note: '', image: '' })
const needsRestock = i => ['low', 'out'].includes(i.status) || Number(i.remaining) <= 0

function Thumb({ src, height = 165, fit = 'contain' }) {
  if (src) {
    return (
      <div className="inv-thumb-wrap d-flex align-items-center justify-content-center bg-body-tertiary" style={{ height }}>
        <img
          src={src}
          alt=""
          className="inv-thumb-img"
          style={{ height: '100%', width: '100%', objectFit: fit }}
        />
      </div>
    )
  }
  return (
    <div className="d-flex align-items-center justify-content-center bg-body-tertiary text-muted" style={{ height }}>
      <i className="bi bi-image fs-1 opacity-50" />
    </div>
  )
}

function StatusBadge({ value }) {
  const tone = TONE[value] || 'secondary'
  return (
    <span className={`badge rounded-pill bg-${tone}-subtle text-${tone}-emphasis border border-${tone}-subtle px-2 py-1`}>
      <i className="bi bi-circle-fill me-1" style={{ fontSize: '0.45rem', verticalAlign: 'middle' }} />
      {tr(value)}
    </span>
  )
}

function Stock({ item }) {
  const total = Number(item.total_qty)
  const left = Math.max(0, Number(item.remaining))
  const pct = total ? Math.min(100, (left / total) * 100) : 0
  const barTone = left === 0 ? 'danger' : pct < 25 ? 'warning' : 'success'
  return (
    <div>
      <div className="d-flex justify-content-between align-items-center small mb-1">
        <span className="text-muted">{tr('Remaining')}</span>
        <span className="fw-semibold">
          {left} <span className="text-muted fw-normal">/ {total}</span>
        </span>
      </div>
      <div className="progress rounded-pill bg-body-tertiary" style={{ height: 7 }}>
        <div
          className={`progress-bar rounded-pill bg-${barTone}`}
          style={{ width: `${pct}%`, transition: 'width 0.3s ease' }}
        />
      </div>
    </div>
  )
}

function Modal({ title, onClose, children, large }) {
  return (
    <>
      <div className="modal-backdrop fade show" />
      <div
        className="modal fade show d-block"
        tabIndex="-1"
        role="dialog"
        onMouseDown={e => e.target === e.currentTarget && onClose()}
      >
        <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${large ? 'modal-lg' : ''}`}>
          <div className="modal-content border-0 shadow-lg rounded-4">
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

function ItemForm({ item, categories, onClose, onSaved }) {
  const [f, setF] = useState(item ? {
    name: item.name, category: item.category, unit: item.unit || '', price: item.price, quantity: item.quantity, qty_in: item.qty_in,
    qty_out: item.qty_out, qty_new: item.qty_new, purchase_date: item.purchase_date || '', status: item.status, note: item.note || '', image: item.image || '',
  } : blank())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const total = Number(f.quantity || 0) + Number(f.qty_in || 0)
  const left = total - Number(f.qty_out || 0)

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try { set('image', await resizeImage(file, 480)) } catch (err) { setError(err.message) }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = {
      ...f,
      price: Number(f.price || 0), quantity: Number(f.quantity || 0), qty_in: Number(f.qty_in || 0),
      qty_out: Number(f.qty_out || 0), qty_new: item ? Number(f.qty_new || 0) : Number(f.quantity || 0),
      unit: f.unit || null, purchase_date: f.purchase_date || null, note: f.note || null, image: f.image || null,
    }
    try {
      await api(item ? `/inventory/${item.id}` : '/inventory', { method: item ? 'PUT' : 'POST', body: JSON.stringify(body) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const text = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small fw-medium mb-1">{tr(label)}</label>
      <input className="form-control" type={type} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit item' : 'Add item')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body pt-2">
          {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}
          <div className="row g-3">
            {text('name', 'Item name', 'text', { required: true, maxLength: 150 })}
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('Category')}</label>
              <input className="form-control" list="inv-categories" required maxLength="80" value={f.category} onChange={e => set('category', e.target.value)} />
              <datalist id="inv-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
            </div>
            {text('unit', 'Unit', 'text', { maxLength: 30, placeholder: 'pcs, box, roll' })}
            {text('price', `${tr('Price')} (${CURRENCY})`, 'number', { min: 0, step: '0.01', required: true })}
            {text('quantity', 'Quantity', 'number', { min: 0, required: true })}
            {item && text('qty_in', 'Stock in', 'number', { min: 0, required: true })}
            {item && text('qty_out', 'Issued', 'number', { min: 0, required: true })}
            {item && text('qty_new', 'Newly purchased', 'number', { min: 0, required: true })}
            {text('purchase_date', 'Purchase date', 'date')}
            <div className="col-md-6">
              <label className="form-label small fw-medium mb-1">{tr('Status')}</label>
              <select className="form-select" value={f.status} onChange={e => set('status', e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{tr(s)}</option>)}
              </select>
            </div>
            {text('note', 'Note', 'text', { maxLength: 255 })}
            <div className="col-12">
              <div className="rounded-3 border p-2 px-3 d-flex flex-wrap gap-3 small bg-body-tertiary">
                <span>{tr('Total (auto)')}: <strong>{total}</strong></span>
                <span className={left < 0 ? 'text-danger' : ''}>{tr('Remaining (auto)')}: <strong>{left}</strong></span>
                <span>{tr('Total value')}: <strong className="text-primary">{money(total * Number(f.price || 0))}</strong></span>
              </div>
            </div>
            <div className="col-12 d-flex align-items-center gap-3">
              <div className="border rounded-3 overflow-hidden" style={{ width: 112 }}>
                <Thumb src={f.image} height={88} fit="cover" />
              </div>
              <div>
                <label className="btn btn-sm btn-outline-primary mb-1 rounded-pill px-3">
                  <i className="bi bi-image me-1" /> {tr('Choose image')}
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
                </label>
                {f.image && (
                  <div>
                    <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => set('image', '')}>
                      {tr('Remove image')}
                    </button>
                  </div>
                )}
              </div>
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

function MoveForm({ item, mode, onClose, onSaved }) {
  const [quantity, setQuantity] = useState(1)
  const [date, setDate] = useState(today())
  const [price, setPrice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = { type: mode, quantity: Number(quantity) }
    if (mode === 'in') {
      body.purchase_date = date
      if (price !== '') body.price = Number(price)
    }
    try {
      await api(`/inventory/${item.id}/move`, { method: 'POST', body: JSON.stringify(body) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`${tr(mode === 'in' ? 'Add stock' : 'Take out')}: ${item.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body pt-2">
          {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}
          <div className="rounded-3 bg-body-tertiary border px-3 py-2 small mb-3 d-flex justify-content-between">
            <span className="text-muted">{tr('Remaining')}</span>
            <strong>{item.remaining}</strong>
          </div>
          <label className="form-label small fw-medium mb-1">{tr(mode === 'in' ? 'Quantity to add' : 'Quantity to take out')}</label>
          <input
            className="form-control mb-3"
            type="number"
            min="1"
            max={mode === 'out' ? Math.max(1, item.remaining) : undefined}
            required
            value={quantity}
            onChange={e => setQuantity(e.target.value)}
          />
          {mode === 'in' && (
            <div className="row g-2">
              <div className="col-6">
                <label className="form-label small fw-medium mb-1">{tr('Purchase date')}</label>
                <input className="form-control" type="date" required value={date} onChange={e => setDate(e.target.value)} />
              </div>
              <div className="col-6">
                <label className="form-label small fw-medium mb-1">{`${tr('Price')} (${CURRENCY})`}</label>
                <input className="form-control" type="number" min="0" step="0.01" placeholder={String(item.price)} value={price} onChange={e => setPrice(e.target.value)} />
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer border-top-0 pt-2">
          <button type="button" className="btn btn-outline-secondary rounded-pill px-3" onClick={onClose}>{tr('Cancel')}</button>
          <button className={`btn btn-${mode === 'in' ? 'success' : 'warning'} rounded-pill px-4`} disabled={busy}>{tr('Confirm')}</button>
        </div>
      </form>
    </Modal>
  )
}

function Details({ item, onClose, onEdit, canEdit }) {
  const rows = [
    ['Category', item.category], ['Unit', item.unit || '-'], ['Quantity', item.quantity], ['Stock in', item.qty_in], ['Issued', item.qty_out],
    ['Total quantity', item.total_qty], ['Remaining', item.remaining], ['Newly purchased', item.qty_new], ['Purchase date', item.purchase_date || '-'],
    ['Price', money(item.price)], ['Total value', money(item.total_value)], ['Note', item.note || '-'],
  ]
  const lastMove = item.updated_at || item.last_moved_at || item.purchase_date
  return (
    <Modal title={tr('Item details')} onClose={onClose} large>
      <div className="modal-body pt-2">
        <div className="row g-4">
          <div className="col-md-5">
            <div className="rounded-4 overflow-hidden border">
              <Thumb src={item.image} height={260} fit="contain" />
            </div>
          </div>
          <div className="col-md-7">
            <h5 className="fw-bold mb-2">{item.name}</h5>
            <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
              <StatusBadge value={item.status} />
              <span className="badge rounded-pill bg-body-tertiary text-body border">{item.category}</span>
              {needsRestock(item) && (
                <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle">
                  Need restock
                </span>
              )}
            </div>
            <Stock item={item} />
            {lastMove && (
              <div className="rounded-3 bg-body-tertiary border px-3 py-2 small mt-3 text-muted">
                <i className="bi bi-clock-history me-1" />
                Last update: <strong className="text-body">{String(lastMove)}</strong>
                {item.updated_by_name ? ` · ${item.updated_by_name}` : ''}
              </div>
            )}
            <dl className="row small mt-3 mb-0 g-1">
              {rows.map(([k, v]) => (
                <Fragment key={k}>
                  <dt className="col-5 text-muted fw-medium">{tr(k)}</dt>
                  <dd className="col-7 mb-1 fw-semibold">{v}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        </div>
      </div>
      <div className="modal-footer border-top-0 pt-2">
        {canEdit && (
          <button className="btn btn-outline-primary rounded-pill px-3" onClick={onEdit}>
            <i className="bi bi-pencil-square me-1" /> {tr('Edit')}
          </button>
        )}
        <button className="btn btn-secondary rounded-pill px-4" onClick={onClose}>{tr('Close')}</button>
      </div>
    </Modal>
  )
}

async function exportExcel(rows) {
  const mod = await import('exceljs')
  const ExcelJS = mod.default || mod
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('IT Inventory')
  ws.columns = [
    { header: 'Name', key: 'name', width: 30 }, { header: 'Category', key: 'category', width: 18 }, { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Quantity', key: 'quantity', width: 10 }, { header: 'Stock in', key: 'qty_in', width: 10 }, { header: 'Issued', key: 'qty_out', width: 10 },
    { header: 'Total quantity', key: 'total_qty', width: 14 }, { header: 'Remaining', key: 'remaining', width: 12 }, { header: 'Newly purchased', key: 'qty_new', width: 16 },
    { header: 'Purchase date', key: 'purchase_date', width: 14 }, { header: 'Status', key: 'status', width: 12 },
    { header: `Price (${CURRENCY})`, key: 'price', width: 12 }, { header: `Total value (${CURRENCY})`, key: 'total_value', width: 16 }, { header: 'Note', key: 'note', width: 30 },
  ]
  rows.forEach(r => ws.addRow({ ...r, price: Number(r.price), total_value: Number(r.total_value), quantity: Number(r.quantity), qty_in: Number(r.qty_in), qty_out: Number(r.qty_out), total_qty: Number(r.total_qty), remaining: Number(r.remaining), qty_new: Number(r.qty_new) }))
  const total = ws.addRow({ name: 'Total', remaining: rows.reduce((n, r) => n + Number(r.remaining), 0), total_value: rows.reduce((n, r) => n + Number(r.total_value), 0) })
  total.font = { bold: true }
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } }
  ws.getColumn('price').numFmt = '#,##0.00'
  ws.getColumn('total_value').numFmt = '#,##0.00'
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  const buffer = await wb.xlsx.writeBuffer()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  a.download = `it_inventory_${today()}.xlsx`
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function InventoryPage({ user }) {
  const can = p => user?.is_admin || user?.permissions?.includes(p)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('name')
  const [restockOnly, setRestockOnly] = useState(false)
  const [view, setView] = useState(localStorage.getItem('inventory_view') || 'cards')
  const [modal, setModal] = useState(null)

  const load = () => api('/inventory').then(setItems).catch(e => setError(e.message)).finally(() => setLoading(false))
  useEffect(() => { load() }, [])
  const changeView = v => { setView(v); localStorage.setItem('inventory_view', v) }
  const saved = () => { setModal(null); load() }
  const hasFilters = Boolean(search || category || status || restockOnly)
  const clearFilters = () => { setSearch(''); setCategory(''); setStatus(''); setRestockOnly(false) }

  const categories = useMemo(() => [...new Set(items.map(i => i.category))].sort(), [items])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = items.filter(i =>
      (!category || i.category === category) &&
      (!status || i.status === status) &&
      (!restockOnly || needsRestock(i)) &&
      (!q || [i.name, i.category, i.unit, i.note].join(' ').toLowerCase().includes(q))
    )
    const order = {
      name: (a, b) => a.name.localeCompare(b.name),
      remaining: (a, b) => Number(a.remaining) - Number(b.remaining),
      value: (a, b) => Number(b.total_value) - Number(a.total_value),
      date: (a, b) => String(b.purchase_date || '').localeCompare(String(a.purchase_date || '')),
    }[sort]
    return [...list].sort(order)
  }, [items, search, category, status, restockOnly, sort])

  async function remove(item) {
    if (!window.confirm(`${tr('Delete this item?')} ${item.name}`)) return
    try {
      await api(`/inventory/${item.id}`, { method: 'DELETE' })
      setModal(null)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const restockCount = useMemo(() => items.filter(needsRestock).length, [items])

  const stats = [
    { key: 'items', label: 'Items', value: shown.length, icon: 'box-seam', tone: 'primary', clickable: false },
    { key: 'remaining', label: 'Remaining', value: shown.reduce((n, i) => n + Number(i.remaining), 0), icon: 'stack', tone: 'success', clickable: false },
    { key: 'value', label: 'Stock value', value: money(shown.reduce((n, i) => n + Number(i.total_value), 0)), icon: 'cash-coin', tone: 'info', clickable: false },
    { key: 'restock', label: 'Need restock', value: restockCount, icon: 'exclamation-triangle', tone: 'warning', clickable: true },
  ]

  const actions = item => (
    <div className="d-flex flex-wrap gap-1">
      <button className="btn btn-sm btn-outline-primary rounded-2" title={tr('View')} onClick={() => setModal({ type: 'view', item })}>
        <i className="bi bi-eye" />
      </button>
      {can('inventory.update') && (
        <button className="btn btn-sm btn-outline-secondary rounded-2" title={tr('Edit')} onClick={() => setModal({ type: 'form', item })}>
          <i className="bi bi-pencil-square" />
        </button>
      )}
      {can('inventory.update') && (
        <button className="btn btn-sm btn-outline-success rounded-2" title={tr('Add stock')} onClick={() => setModal({ type: 'move', item, mode: 'in' })}>
          <i className="bi bi-box-arrow-in-down" />
        </button>
      )}
      {can('inventory.update') && (
        <button className="btn btn-sm btn-outline-warning rounded-2" title={tr('Take out')} onClick={() => setModal({ type: 'move', item, mode: 'out' })}>
          <i className="bi bi-box-arrow-up" />
        </button>
      )}
      {user?.is_admin && (
        <button className="btn btn-sm btn-outline-danger rounded-2 ms-auto" title={tr('Delete')} onClick={() => remove(item)}>
          <i className="bi bi-trash" />
        </button>
      )}
    </div>
  )

  return (
    <div style={{ paddingBottom: 88 }}>
      <style>{`
        .inv-glass-shell {
          position: relative;
          border-radius: 22px;
          padding: 16px;
          background: color-mix(in srgb, var(--bs-body-bg) 78%, transparent);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 14px 36px rgba(2, 6, 23, 0.24);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }
        .inv-kpi-card {
          position: relative;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.28);
          border-radius: 20px;
          color: #fff;
          min-height: 132px;
          box-shadow: 0 12px 28px rgba(15, 23, 42, 0.28);
          transition: transform 0.18s ease, box-shadow 0.18s ease;
        }
        .inv-kpi-card::before,
        .inv-kpi-card::after {
          content: "";
          position: absolute;
          border-radius: 50%;
          pointer-events: none;
          backdrop-filter: blur(4px);
        }
        .inv-kpi-card::before {
          width: 148px;
          height: 148px;
          right: -36px;
          top: -42px;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.06) 72%);
          border: 1px solid rgba(255, 255, 255, 0.22);
        }
        .inv-kpi-card::after {
          width: 104px;
          height: 104px;
          right: 28px;
          bottom: -48px;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.03) 75%);
          border: 1px solid rgba(255, 255, 255, 0.16);
        }
        .inv-kpi-glass-sheen {
          position: absolute;
          inset: 0;
          background: linear-gradient(160deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.04) 48%, rgba(15, 23, 42, 0.14) 100%);
          pointer-events: none;
        }
        .inv-kpi-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 18px 34px rgba(15, 23, 42, 0.36);
        }
        .inv-kpi-clickable {
          cursor: pointer;
        }
        .inv-kpi-active {
          outline: 3px solid rgba(255, 255, 255, 0.92);
          outline-offset: -3px;
        }
        .inv-glass-panel {
          border-radius: 18px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          background: color-mix(in srgb, var(--bs-body-bg) 82%, transparent);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
        }
        .inv-item-card {
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 18px;
          overflow: hidden;
          background: color-mix(in srgb, var(--bs-body-bg) 86%, transparent);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
        }
        .inv-item-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 12px 26px rgba(2, 6, 23, 0.22) !important;
          border-color: var(--bs-primary-border-subtle);
        }
        .inv-thumb-wrap {
          overflow: hidden;
        }
        .inv-thumb-img {
          transition: transform 0.25s ease;
        }
        .inv-item-card:hover .inv-thumb-img {
          transform: scale(1.04);
        }
      `}</style>

      <div className="inv-glass-shell">
        {/* Header */}
        <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
          <div className="me-auto">
            <div className="d-flex align-items-center gap-2">
              <h4 className="fw-bold mb-0">{tr('IT Inventory')}</h4>
              {restockOnly && (
                <button
                  type="button"
                  className="badge rounded-pill text-bg-warning border-0 px-2 py-1"
                  onClick={() => setRestockOnly(false)}
                  title="Click to show all items"
                >
                  Need restock ×
                </button>
              )}
            </div>
            <div className="text-muted small">{shown.length} {tr('Items')}</div>
          </div>
          <div className="btn-group">
            <button className={`btn btn-outline-secondary ${view === 'cards' ? 'active' : ''}`} onClick={() => changeView('cards')} title={tr('Cards')}>
              <i className="bi bi-grid-3x3-gap" />
            </button>
            <button className={`btn btn-outline-secondary ${view === 'table' ? 'active' : ''}`} onClick={() => changeView('table')} title={tr('Table')}>
              <i className="bi bi-list-ul" />
            </button>
          </div>
          <button className="btn btn-outline-success rounded-3" disabled={!shown.length} onClick={() => exportExcel(shown).catch(e => setError(e.message))}>
            <i className="bi bi-file-earmark-excel me-1" /> {tr('Export Excel')}
          </button>
          {can('inventory.create') && (
            <button className="btn btn-primary rounded-3 px-3" onClick={() => setModal({ type: 'form', item: null })}>
              <i className="bi bi-plus-lg me-1" /> {tr('Add item')}
            </button>
          )}
        </div>

        {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}

        {/* KPI Cards */}
        <div className="row g-3 mb-3">
          {stats.map(s => {
            const isActive = s.clickable && restockOnly
            return (
              <div className="col-6 col-xl-3" key={s.key}>
                <div
                  className={`inv-kpi-card p-3 p-md-4 d-flex flex-column justify-content-between ${s.clickable ? 'inv-kpi-clickable' : ''} ${isActive ? 'inv-kpi-active' : ''}`}
                  style={{ background: KPI_GRADIENTS[s.tone] || KPI_GRADIENTS.primary }}
                  onClick={s.clickable ? () => setRestockOnly(prev => !prev) : undefined}
                  role={s.clickable ? 'button' : undefined}
                  tabIndex={s.clickable ? 0 : undefined}
                  onKeyDown={s.clickable ? e => (e.key === 'Enter' || e.key === ' ') && setRestockOnly(prev => !prev) : undefined}
                >
                  <span className="inv-kpi-glass-sheen" />
                  <div className="position-relative" style={{ zIndex: 1 }}>
                    <i className={`bi bi-${s.icon} fs-3`} />
                  </div>
                  <div className="position-relative mt-3" style={{ zIndex: 1 }}>
                    <div className="fs-2 fw-bold lh-1">{s.value}</div>
                    <div className="small mt-1" style={{ opacity: 0.94 }}>
                      {tr(s.label)}
                      {s.clickable && (
                        <span className="ms-2 badge rounded-pill bg-dark bg-opacity-25 text-white fw-normal">
                          {isActive ? 'ON' : 'Filter'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Filter Toolbar */}
        <div className="card inv-glass-panel shadow-sm mb-3">
          <div className="card-body py-2 px-3">
            <div className="row g-2 align-items-center">
              <div className="col-lg-4">
                <div className="input-group">
                  <span className="input-group-text bg-transparent border-end-0">
                    <i className="bi bi-search text-muted" />
                  </span>
                  <input
                    className="form-control border-start-0"
                    placeholder={tr('Search')}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="col-6 col-lg-3">
                <select className="form-select" value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="">{tr('All categories')}</option>
                  {categories.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="col-6 col-lg-2">
                <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                  <option value="">{tr('All status')}</option>
                  {STATUSES.map(s => <option key={s} value={s}>{tr(s)}</option>)}
                </select>
              </div>
              <div className="col-12 col-lg-3 d-flex gap-2">
                <select className="form-select" value={sort} onChange={e => setSort(e.target.value)} aria-label={tr('Sort by')}>
                  <option value="name">{tr('Sort by')}: {tr('Name')}</option>
                  <option value="remaining">{tr('Sort by')}: {tr('Remaining')}</option>
                  <option value="value">{tr('Sort by')}: {tr('Total value')}</option>
                  <option value="date">{tr('Sort by')}: {tr('Purchase date')}</option>
                </select>
                {hasFilters && (
                  <button className="btn btn-outline-secondary" title="Clear filters" onClick={clearFilters}>
                    <i className="bi bi-x-lg" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="text-center text-muted py-5"><div className="spinner-border" /></div>
        ) : shown.length === 0 ? (
          <div className="card inv-glass-panel text-center text-muted py-5">
            <div>
              <i className="bi bi-inbox fs-1 opacity-50" />
              <div className="mt-2">{tr('No data')}</div>
              {hasFilters && (
                <button type="button" className="btn btn-sm btn-outline-primary rounded-pill mt-2" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </div>
        ) : view === 'cards' ? (
          <div className="row g-3">
            {shown.map(i => (
              <div className="col-sm-6 col-lg-4 col-xxl-3" key={i.id}>
                <div className="card inv-item-card h-100 shadow-sm">
                  <div className="position-relative border-bottom">
                    <Thumb src={i.image} height={175} fit="contain" />
                    <span className="position-absolute top-0 end-0 m-2">
                      <StatusBadge value={i.status} />
                    </span>
                  </div>
                  <div className="card-body d-flex flex-column gap-2 p-3">
                    <div>
                      <div className="fw-bold text-truncate" title={i.name}>{i.name}</div>
                      <span className="badge rounded-pill bg-body-tertiary text-body border mt-1 fw-normal">
                        {i.category}
                      </span>
                    </div>
                    <Stock item={i} />
                    <div className="border-top pt-2 mt-1 d-flex flex-column gap-1 small">
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">{tr('Price')}</span>
                        <span>{money(i.price)}</span>
                      </div>
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">{tr('Total value')}</span>
                        <strong className="text-primary">{money(i.total_value)}</strong>
                      </div>
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">{tr('Latest purchase')}</span>
                        <span className="text-end">{i.purchase_date ? `${i.purchase_date} (+${i.qty_new})` : '-'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="card-footer bg-transparent border-top-0 pt-0 px-3 pb-3">
                    {actions(i)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="card inv-glass-panel shadow-sm overflow-hidden">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th style={{ width: 64 }}></th>
                    <th>{tr('Name')}</th>
                    <th>{tr('Category')}</th>
                    <th>{tr('Quantity')}</th>
                    <th>{tr('Stock in')}</th>
                    <th>{tr('Issued')}</th>
                    <th>{tr('Remaining')}</th>
                    <th>{tr('Newly purchased')}</th>
                    <th>{tr('Purchase date')}</th>
                    <th>{tr('Status')}</th>
                    <th>{tr('Price')}</th>
                    <th>{tr('Total value')}</th>
                    <th className="text-end"></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(i => (
                    <tr key={i.id}>
                      <td>
                        <div className="rounded-2 overflow-hidden border" style={{ width: 46, height: 46 }}>
                          <Thumb src={i.image} height={46} fit="cover" />
                        </div>
                      </td>
                      <td className="fw-semibold">{i.name}</td>
                      <td>
                        <span className="badge rounded-pill bg-body-tertiary text-body border fw-normal">{i.category}</span>
                      </td>
                      <td>{i.quantity}</td>
                      <td>{i.qty_in}</td>
                      <td>{i.qty_out}</td>
                      <td><strong>{i.remaining}</strong></td>
                      <td>{i.qty_new}</td>
                      <td className="text-nowrap">{i.purchase_date || '-'}</td>
                      <td><StatusBadge value={i.status} /></td>
                      <td className="text-nowrap">{money(i.price)}</td>
                      <td className="text-nowrap fw-semibold text-primary">{money(i.total_value)}</td>
                      <td className="text-nowrap text-end">{actions(i)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {modal?.type === 'form' && <ItemForm item={modal.item} categories={categories} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === 'move' && <MoveForm item={modal.item} mode={modal.mode} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === 'view' && <Details item={modal.item} canEdit={can('inventory.update')} onClose={() => setModal(null)} onEdit={() => setModal({ type: 'form', item: modal.item })} />}
    </div>
  )
}