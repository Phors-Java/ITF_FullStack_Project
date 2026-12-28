import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import './Reminders.css'

export default function Reminders({ tab }) {
  const [due, setDue] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    const loadReminders = async () => {
      setLoading(true)

      try {
        const limit = new Date(Date.now() + 3 * 864e5)
          .toLocaleDateString('en-CA')

        const rows = await api('/data/events')

        if (!active) return

        const reminders = rows
          .filter(event =>
            event.status !== 'done' &&
            event.due_date &&
            event.due_date <= limit
          )
          .sort((a, b) =>
            String(a.due_date).localeCompare(String(b.due_date))
          )

        setDue(reminders)
      } catch {
        if (active) setDue([])
      } finally {
        if (active) setLoading(false)
      }
    }

    loadReminders()

    return () => {
      active = false
    }
  }, [tab])

  if (loading || !due.length) return null

  const today = new Date().toLocaleDateString('en-CA')

  const overdue = due.filter(event => event.due_date < today)
  const upcoming = due.filter(event => event.due_date >= today)

  const formatDate = date => {
    if (!date) return '—'

    return new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  }

  const getDaysLeft = date => {
    const start = new Date(`${today}T00:00:00`)
    const end = new Date(`${date}T00:00:00`)

    return Math.round((end - start) / 864e5)
  }

  return (
    <section className="reminders-container">
      <div className="reminders-header">
        <div className="reminders-heading">
          <div className="reminders-icon">
            <i className="bi bi-bell-fill" />
          </div>

          <div>
            <h5>Deadline Reminders</h5>
            <p>Tasks that need your attention</p>
          </div>
        </div>

        <div className="reminders-count">
          <span>{due.length}</span>
          <small>{due.length === 1 ? 'Reminder' : 'Reminders'}</small>
        </div>
      </div>

      <div className="reminders-summary">
        {overdue.length > 0 && (
          <div className="reminder-summary-item overdue">
            <i className="bi bi-exclamation-circle-fill" />
            <span>{overdue.length} Overdue</span>
          </div>
        )}

        {upcoming.length > 0 && (
          <div className="reminder-summary-item upcoming">
            <i className="bi bi-clock-fill" />
            <span>{upcoming.length} Upcoming</span>
          </div>
        )}
      </div>

      <div className="reminders-list">
        {due.map(event => {
          const isOverdue = event.due_date < today
          const daysLeft = getDaysLeft(event.due_date)

          return (
            <div
              className={`reminder-item ${isOverdue ? 'is-overdue' : 'is-upcoming'}`}
              key={event.id}
            >
              <div className="reminder-item-icon">
                <i className={`bi ${
                  isOverdue
                    ? 'bi-exclamation-triangle-fill'
                    : 'bi-calendar-event-fill'
                }`} />
              </div>

              <div className="reminder-item-content">
                <strong>{event.title || 'Untitled task'}</strong>

                <div className="reminder-item-date">
                  <i className="bi bi-calendar3" />
                  <span>{formatDate(event.due_date)}</span>
                </div>
              </div>

              <div className={`reminder-status ${isOverdue ? 'overdue' : 'upcoming'}`}>
                {isOverdue
                  ? `${Math.abs(daysLeft)} day${Math.abs(daysLeft) !== 1 ? 's' : ''} overdue`
                  : daysLeft === 0
                    ? 'Due today'
                    : daysLeft === 1
                      ? 'Due tomorrow'
                      : `${daysLeft} days left`
                }
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}