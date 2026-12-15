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