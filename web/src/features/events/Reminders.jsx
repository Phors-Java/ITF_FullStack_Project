
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import './Reminders.css'

// Format local date as YYYY-MM-DD.
const getLocalDateKey = date => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

// Add days using local calendar dates.
const addDays = (date, days) => {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return getLocalDateKey(result)
}

export default function Reminders({ tab }) {
  const [due, setDue] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    const loadReminders = async () => {
      setLoading(true)
      setError('')

      try {
        const rows = await api('/data/events')

        if (!active) return

        // Support both Array and Laravel { data: [] } responses.
        const events = Array.isArray(rows)
          ? rows
          : Array.isArray(rows?.data)
            ? rows.data
            : []

        const today = getLocalDateKey(new Date())
        const limit = addDays(new Date(), 3)

        const reminders = events
          .filter(event => {
            if (!event || event.status === 'done' || !event.due_date) {
              return false
            }

            const dueDate = String(event.due_date).slice(0, 10)

            return dueDate <= limit
          })
          .sort((a, b) =>
            String(a.due_date).localeCompare(String(b.due_date))
          )

        setDue(reminders)
      } catch (err) {
        if (active) {
          setDue([])
          setError(err?.message || 'Unable to load deadline reminders.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadReminders()

    return () => {
      active = false
    }
  }, [tab])

  const today = getLocalDateKey(new Date())

  const overdue = due.filter(event =>
    String(event.due_date).slice(0, 10) < today
  )

  const upcoming = due.filter(event =>
    String(event.due_date).slice(0, 10) >= today
  )

  const formatDate = date => {
    if (!date) return '—'

    const dateKey = String(date).slice(0, 10)
    const [year, month, day] = dateKey.split('-').map(Number)

    if (!year || !month || !day) return '—'

    return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  }

  const getDaysLeft = date => {
    const dateKey = String(date).slice(0, 10)
    const [year, month, day] = dateKey.split('-').map(Number)

    if (!year || !month || !day) return 0

    const start = new Date(`${today}T00:00:00`)
    const end = new Date(year, month - 1, day)

    return Math.round((end - start) / 86400000)
  }

  return (
    <section className="reminders-container">

      {/* Header */}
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

        {!loading && !error && (
          <div className="reminders-count">
            <span>{due.length}</span>
            <small>
              {due.length === 1 ? 'Reminder' : 'Reminders'}
            </small>
          </div>
        )}
      </div>

      {/* Loading */}
      {loading && (
        <div className="reminders-message">
          <div className="spinner-border spinner-border-sm" role="status" />
          <span>Loading reminders...</span>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="reminders-message reminders-error">
          <i className="bi bi-exclamation-triangle-fill" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && due.length === 0 && (
        <div className="reminders-empty">
          <i className="bi bi-calendar-check" />
          <strong>No upcoming deadlines</strong>
          <span>You are all caught up for now.</span>
        </div>
      )}

      {/* Reminder Content */}
      {!loading && !error && due.length > 0 && (
        <>
          {/* Summary */}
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

          {/* Reminder List */}
          <div className="reminders-list">
            {due.map(event => {
              const isOverdue =
                String(event.due_date).slice(0, 10) < today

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
                    <strong>
                      {event.title || 'Untitled task'}
                    </strong>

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
        </>
      )}
    </section>
  )
}
