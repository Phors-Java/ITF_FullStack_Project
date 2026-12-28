
import { useEffect, useRef, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when } from '../../shared/format'
import './NotificationBell.css'

const eq = d => `${d.floor} · ${d.name}`
const lab = d => `${d.lab} · ${d.item}`
const ev = d => `${d.title} (${tr('Due')} ${d.due_date})`

const kinds = {
  event_created: ['New calendar event', 'calendar-plus', 'primary', ev],
  event_updated: ['Calendar event updated', 'calendar-check', 'primary', ev],
  deadline: [
    'Deadline soon',
    'alarm',
    'warning',
    d => `${d.title} · ${d.days === 0 ? tr('Today') : `${d.days} ${tr('days')}`}`,
  ],
  deadline_overdue: [
    'Deadline overdue',
    'exclamation-triangle',
    'danger',
    d => `${d.title} (${d.due_date})`,
  ],
  inventory_added: ['New equipment added', 'box-seam', 'success', eq],
  inventory_updated: ['Inventory updated', 'pencil-square', 'secondary', eq],
  inventory_inspected: ['Equipment inspected', 'clipboard-check', 'info', eq],
  inventory_broken: [
    'Equipment broken',
    'x-octagon',
    'danger',
    d => `${eq(d)} · +${d.increase}`,
  ],
  lab_added: ['New lab item', 'pc-display', 'success', lab],
  lab_updated: ['Lab updated', 'pencil-square', 'secondary', lab],
  lab_broken: [
    'Lab item broken',
    'x-octagon',
    'danger',
    d => `${lab(d)} · +${d.increase}`,
  ],
}

const toneClass = {
  primary: 'notification-tone-primary',
  warning: 'notification-tone-warning',
  danger: 'notification-tone-danger',
  success: 'notification-tone-success',
  secondary: 'notification-tone-secondary',
  info: 'notification-tone-info',
}

export default function NotificationBell() {
  const [data, setData] = useState({ unread: 0, items: [] })
  const [open, setOpen] = useState(false)
  const [marking, setMarking] = useState(false)
  const box = useRef(null)

  const load = async () => {
    try {
      const result = await api('/notifications')
      setData({
        unread: Number(result?.unread || 0),
        items: Array.isArray(result?.items) ? result.items : [],
      })
    } catch {
      // Keep existing notification data when the request fails.
    }
  }

  useEffect(() => {
    load()

    const timer = setInterval(load, 60000)

    const close = e => {
      if (box.current && !box.current.contains(e.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', close)

    return () => {
      clearInterval(timer)
      document.removeEventListener('mousedown', close)
    }
  }, [])

  async function markRead() {
    if (marking || data.unread <= 0) return

    setMarking(true)

    try {
      await api('/notifications/read', { method: 'POST' })
      await load()
    } catch {
      // Keep the current state if marking notifications fails.
    } finally {
      setMarking(false)
    }
  }

  function toggleOpen() {
    const next = !open
    setOpen(next)

    if (next) load()
  }

  return (
    <div className="notification-bell-wrap" ref={box}>
      <button
        type="button"
        className={`notification-bell-button ${open ? 'is-open' : ''}`}
        onClick={toggleOpen}
        aria-label={tr('Notifications')}
        aria-expanded={open}
        title={tr('Notifications')}
      >
        <i className="bi bi-bell-fill" />

        {data.unread > 0 && (
          <span className="notification-badge">
            {data.unread > 99 ? '99+' : data.unread}
          </span>
        )}

        <span className="notification-bell-ping" />
      </button>

      {open && (
        <div className="notification-dropdown">
          <div className="notification-header">
            <div className="notification-header-title">
              <div className="notification-header-icon">
                <i className="bi bi-bell-fill" />
              </div>

              <div>
                <strong>{tr('Notifications')}</strong>
                <small>
                  {data.unread} {tr('unread notifications')}
                </small>
              </div>
            </div>

            {data.unread > 0 && (
              <button
                type="button"
                className="notification-mark-button"
                onClick={markRead}
                disabled={marking}
              >
                <i className="bi bi-check2-all" />
                {marking ? tr('Loading...') : tr('Mark all read')}
              </button>
            )}
          </div>

          <div className="notification-list">
            {data.items.length === 0 ? (
              <div className="notification-empty">
                <div className="notification-empty-icon">
                  <i className="bi bi-bell-slash" />
                </div>
                <strong>{tr('No notifications')}</strong>
                <span>You're all caught up.</span>
              </div>
            ) : (
              data.items.map(n => {
                const [
                  label,
                  icon,
                  tone,
                  detail,
                ] = kinds[n.type] || [
                  n.type,
                  'bell',
                  'secondary',
                  () => '',
                ]

                const toneName =
                  toneClass[tone] || toneClass.secondary

                return (
                  <div
                    key={n.id}
                    className={`notification-item ${n.unread ? 'is-unread' : 'is-read'}`}
                  >
                    <div className={`notification-item-icon ${toneName}`}>
                      <i className={`bi bi-${icon}`} />
                    </div>

                    <div className="notification-item-content">
                      <div className="notification-item-heading">
                        <strong>{tr(label)}</strong>

                        {n.unread && (
                          <span className="notification-unread-dot" />
                        )}
                      </div>

                      <div className="notification-item-detail">
                        {detail(n.data || {})}
                      </div>

                      <div className="notification-item-meta">
                        {n.data?.actor && (
                          <span>
                            <i className="bi bi-person" />
                            {tr('by')} {n.data.actor}
                          </span>
                        )}

                        <span>
                          <i className="bi bi-clock" />
                          {when(n.at)}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div className="notification-footer">
            <span>
              <i className="bi bi-shield-check" />
              MSM Notification Center
            </span>

            <span>{data.items.length} {tr('notifications')}</span>
          </div>
        </div>
      )}
    </div>
  )
}
