
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import Reminders from './Reminders'
import './CalendarPage.css'
import momentkh from '@thyrith/momentkh'

// =========================================
// DATE HELPERS
// =========================================

const pad = value => String(value).padStart(2, '0')

const dateKey = date =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const parseDate = value => {
  if (!value) return null

  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number)

  if (!year || !month || !day) return null

  return new Date(year, month - 1, day)
}

const formatDate = value => {
  const date = parseDate(value)

  return date
    ? date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—'
}

const formatGregorianDate = value => formatDate(value)

// =========================================
// KHMER LUNAR CALENDAR
// =========================================

const formatKhmerDate = value => {
  const date = parseDate(value)
  if (!date) return '—'

  try {
    const lunar = momentkh.fromDate(date)
    return momentkh.format(lunar)
  } catch (error) {
    console.error('Khmer calendar error:', error)
    return 'មិនអាចបង្ហាញកាលបរិច្ឆេទខ្មែរ'
  }
}

const formatKhmerLunarShort = value => {
  const date = parseDate(value)
  if (!date) return ''

  try {
    const lunar = momentkh.fromDate(date)
    return momentkh.format(lunar, 'dN ខែm')
  } catch (error) {
    console.error('Khmer lunar date error:', error)
    return ''
  }
}

// =========================================
// REMINDER HELPER
// =========================================

const isReminderEnabled = value => {
  if (value === undefined || value === null) return true

  return value === true || value === 1 || value === '1'
}

// =========================================
// CALENDAR HELPERS
// =========================================

const addDays = (date, amount) => {
  const result = new Date(date)
  result.setDate(result.getDate() + amount)
  return result
}

const startOfWeek = date => {
  const result = new Date(date)
  const day = result.getDay()

  result.setDate(result.getDate() - (day === 0 ? 6 : day - 1))
  result.setHours(0, 0, 0, 0)

  return result
}

const emptyEvent = () => {
  const today = dateKey(new Date())

  return {
    title: '',
    event_date: today,
    due_date: today,
    status: 'planned',
    note: '',
    priority: 'medium',
    assigned_staff_id: '',
    reminder_enabled: true,
  }
}

// =========================================
// STATUS HELPERS
// =========================================

const statusLabel = status => ({
  planned: 'Planned',
  designing: 'Designing',
  done: 'Completed',
}[status] || status || 'Planned')

const statusClass = status => ({
  planned: 'planned',
  designing: 'designing',
  done: 'done',
}[status] || 'planned')

// =========================================
// PRIORITY HELPERS
// =========================================

const priorityLabel = priority => ({
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
}[priority] || 'Medium')

const priorityClass = priority => ({
  low: 'low',
  medium: 'medium',
  high: 'high',
  urgent: 'urgent',
}[priority] || 'medium')

// =========================================
// CALENDAR PAGE
// =========================================

export default function CalendarPage({
  user,
  canEdit = false,
  canDelete = false,
}) {
  const [events, setEvents] = useState([])
  const [staff, setStaff] = useState([])
  const [staffError, setStaffError] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)

  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [view, setView] = useState('month')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  const [modal, setModal] = useState('')
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [form, setForm] = useState(emptyEvent)

  const today = dateKey(new Date())

  // =========================================
  // LOAD EVENTS
  // =========================================

  const loadEvents = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await api('/data/events/')

      const rows = Array.isArray(response)
        ? response
        : Array.isArray(response?.data)
          ? response.data
          : []

      setEvents(rows)
    } catch (err) {
      setError(err?.message || 'Unable to load calendar events.')
    } finally {
      setLoading(false)
    }
  }, [])

  // =========================================
  // LOAD STAFF
  // =========================================

  const loadStaff = useCallback(async () => {
    try {
      const response = await api('/staff/')

      const rows = Array.isArray(response)
        ? response
        : Array.isArray(response?.data)
          ? response.data
          : []

      setStaff(rows)
      setStaffError('')
    } catch (err) {
      setStaff([])
      setStaffError(
        err?.message || 'Unable to load staff. Check staff.view permission.'
      )
    }
  }, [])

  useEffect(() => {
    loadEvents()
    loadStaff()
  }, [loadEvents, loadStaff])

  // =========================================
  // STAFF NAME
  // =========================================

  const getStaffName = staffId => {
    if (!staffId) return 'Unassigned'

    const member = staff.find(
      item => Number(item.id) === Number(staffId)
    )

    return member?.name || `Staff #${staffId}`
  }

  // =========================================
  // FILTER EVENTS
  // =========================================

  const filteredEvents = useMemo(() => {
    const keyword = search.trim().toLowerCase()

    return events
      .filter(event => {
        const matchesSearch =
          !keyword ||
          String(event.title || '').toLowerCase().includes(keyword) ||
          String(event.note || '').toLowerCase().includes(keyword)

        const matchesStatus =
          statusFilter === 'all' || event.status === statusFilter

        return matchesSearch && matchesStatus
      })
      .sort((a, b) =>
        String(a.event_date || '').localeCompare(
          String(b.event_date || '')
        )
      )
  }, [events, search, statusFilter])

  const visibleEvents = filteredEvents

  // =========================================
  // COMPLETED EVENTS
  // =========================================

  const completedEvents = useMemo(
    () => events
      .filter(event => event.status === 'done')
      .sort((a, b) =>
        String(a.event_date || '').localeCompare(
          String(b.event_date || '')
        )
      ),
    [events]
  )

  // =========================================
  // EXPORT COMPLETED EVENTS TO EXCEL
  // =========================================

  const exportCompletedEvents = async () => {
    if (!completedEvents.length) {
      setError('No completed events available to export.')
      return
    }

    setExporting(true)
    setError('')

    try {
      // Load ExcelJS only when user clicks Export.
      const module = await import('exceljs')
      const ExcelJS = module.default || module

      const workbook = new ExcelJS.Workbook()

      workbook.creator = 'MSM Workspace'
      workbook.subject = 'Completed Calendar Events'
      workbook.title = 'MSM Completed Events'
      workbook.created = new Date()

      const worksheet = workbook.addWorksheet('Completed Events', {
        views: [{ state: 'frozen', ySplit: 1 }],
      })

      worksheet.columns = [
        { header: 'No.', key: 'no', width: 8 },
        { header: 'Event Title', key: 'title', width: 32 },
        { header: 'Event Date', key: 'eventDate', width: 18 },
        { header: 'Khmer Lunar Date', key: 'khmerDate', width: 48 },
        { header: 'Deadline', key: 'deadline', width: 18 },
        { header: 'Status', key: 'status', width: 16 },
        { header: 'Priority', key: 'priority', width: 14 },
        { header: 'Assigned Staff', key: 'staff', width: 25 },
        { header: 'Reminder', key: 'reminder', width: 14 },
        { header: 'Note', key: 'note', width: 40 },
      ]

      completedEvents.forEach((event, index) => {
        worksheet.addRow({
          no: index + 1,
          title: event.title || '',
          eventDate: formatGregorianDate(event.event_date),
          khmerDate: formatKhmerDate(event.event_date),
          deadline: formatGregorianDate(event.due_date),
          status: 'Completed',
          priority: priorityLabel(event.priority),
          staff: getStaffName(event.assigned_staff_id),
          reminder: isReminderEnabled(event.reminder_enabled)
            ? 'Enabled'
            : 'Disabled',
          note: event.note || '',
        })
      })

      // Header styling
      const header = worksheet.getRow(1)
      header.height = 28
      header.font = {
        bold: true,
        color: { argb: 'FFFFFFFF' },
        size: 11,
      }
      header.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF2563EB' },
      }
      header.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      }

      // Data styling
      worksheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1) {
          row.height = 25
          row.alignment = {
            vertical: 'middle',
            wrapText: true,
          }

          row.eachCell(cell => {
            cell.border = {
              bottom: {
                style: 'thin',
                color: { argb: 'FFE2E8F0' },
              },
            }
          })
        }
      })

      // Completed status column
      worksheet.getColumn('status').eachCell((cell, rowNumber) => {
        if (rowNumber > 1) {
          cell.font = {
            bold: true,
            color: { argb: 'FF15803D' },
          }
        }
      })

      worksheet.autoFilter = {
        from: 'A1',
        to: 'J1',
      }

      const buffer = await workbook.xlsx.writeBuffer()

      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })

      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = `MSM-Completed-Events-${today}.xlsx`

      document.body.appendChild(link)
      link.click()
      link.remove()

      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Excel export error:', err)
      setError(err?.message || 'Unable to export completed events.')
    } finally {
      setExporting(false)
    }
  }

  // =========================================
  // DASHBOARD STATISTICS
  // =========================================

  const stats = useMemo(() => {
    const monthPrefix = today.slice(0, 7)

    return {
      total: events.length,
      planned: events.filter(event => event.status === 'planned').length,
      designing: events.filter(event => event.status === 'designing').length,
      completed: completedEvents.length,
      thisMonth: events.filter(event =>
        String(event.event_date || '').startsWith(monthPrefix)
      ).length,
    }
  }, [events, today, completedEvents])

  // =========================================
  // CREATE EVENT
  // =========================================

  const openCreate = () => {
    setForm(emptyEvent())
    setSelectedEvent(null)
    setError('')
    setModal('form')
  }

  // =========================================
  // EDIT EVENT
  // =========================================

  const openEdit = event => {
    setSelectedEvent(event)

    setForm({
      title: event.title || '',
      event_date: String(event.event_date || '').slice(0, 10),
      due_date: String(event.due_date || '').slice(0, 10),
      status: event.status || 'planned',
      note: event.note || '',
      priority: event.priority || 'medium',
      assigned_staff_id: event.assigned_staff_id
        ? String(event.assigned_staff_id)
        : '',
      reminder_enabled: isReminderEnabled(event.reminder_enabled),
    })

    setError('')
    setModal('form')
  }

  // =========================================
  // EVENT DETAILS
  // =========================================

  const openDetails = event => {
    setSelectedEvent(event)
    setModal('details')
  }

  // =========================================
  // CLOSE MODAL
  // =========================================

  const closeModal = () => {
    if (saving) return

    setModal('')
    setSelectedEvent(null)
  }

  // =========================================
  // FORM UPDATE
  // =========================================

  const updateForm = (key, value) => {
    setForm(previous => ({
      ...previous,
      [key]: value,
    }))
  }

  // =========================================
  // SAVE EVENT
  // =========================================

  const saveEvent = async event => {
    event.preventDefault()

    if (!form.title.trim()) {
      setError('Please enter an event title.')
      return
    }

    if (!form.event_date || !form.due_date) {
      setError('Please select both event date and deadline.')
      return
    }

    if (form.due_date < form.event_date) {
      setError('Deadline cannot be earlier than the event date.')
      return
    }

    const payload = {
      title: form.title.trim(),
      event_date: form.event_date,
      due_date: form.due_date,
      status: form.status,
      note: form.note.trim() || null,
      priority: form.priority || 'medium',
      assigned_staff_id: form.assigned_staff_id
        ? Number(form.assigned_staff_id)
        : null,
      reminder_enabled: isReminderEnabled(form.reminder_enabled),
    }

    setSaving(true)
    setError('')

    try {
      if (selectedEvent?.id) {
        await api(`/data/events/${selectedEvent.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      } else {
        await api('/data/events/', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }

      setModal('')
      setSelectedEvent(null)

      await loadEvents()
    } catch (err) {
      setError(err?.message || 'Unable to save event.')
    } finally {
      setSaving(false)
    }
  }

  // =========================================
  // DELETE EVENT
  // =========================================

  const deleteEvent = async event => {
    if (!event?.id) return

    const confirmed = window.confirm(
      `Delete "${event.title}"? This action cannot be undone.`
    )

    if (!confirmed) return

    setError('')

    try {
      await api(`/data/events/${event.id}`, {
        method: 'DELETE',
      })

      setModal('')
      setSelectedEvent(null)

      await loadEvents()
    } catch (err) {
      setError(err?.message || 'Unable to delete event.')
    }
  }

  // =========================================
  // NAVIGATION
  // =========================================

  const changeDate = direction => {
    const next = new Date(currentDate)

    if (view === 'month') {
      next.setMonth(next.getMonth() + direction)
    } else if (view === 'week') {
      next.setDate(next.getDate() + direction * 7)
    } else {
      next.setDate(next.getDate() + direction)
    }

    setCurrentDate(next)
  }

  const goToday = () => setCurrentDate(new Date())

  const monthLabel = currentDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })

  const rangeLabel = useMemo(() => {
    if (view === 'month') return monthLabel

    if (view === 'day') {
      return currentDate.toLocaleDateString('en-US', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    }

    const start = view === 'week'
      ? startOfWeek(currentDate)
      : currentDate

    const end = view === 'week'
      ? addDays(start, 6)
      : currentDate

    return `${formatDate(dateKey(start))} – ${formatDate(dateKey(end))}`
  }, [currentDate, view, monthLabel])

  // =========================================
  // EVENTS FOR DATE
  // =========================================

  const eventsForDate = date =>
    visibleEvents.filter(event =>
      String(event.event_date || '').slice(0, 10) === dateKey(date)
    )

  // =========================================
  // EVENT ITEM
  // =========================================

  const renderEvent = event => (
    <button
      type="button"
      className={`calendar-event ${statusClass(event.status)}`}
      key={event.id}
      onClick={() => openDetails(event)}
      title={`${event.title} — ${statusLabel(event.status)} — ${priorityLabel(event.priority)}`}
    >
      <span className="calendar-event-dot" />
      <span className="calendar-event-title">{event.title}</span>
      <span className={`calendar-priority-mark ${priorityClass(event.priority)}`} />
    </button>
  )

  // =========================================
  // MONTH VIEW
  // =========================================

  const renderMonth = () => {
    const year = currentDate.getFullYear()
    const month = currentDate.getMonth()

    const firstDay = new Date(year, month, 1)
    const offset = (firstDay.getDay() + 6) % 7

    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7

    return (
      <div className="calendar-month">
        <div className="calendar-weekdays">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
            <div key={day}>{day}</div>
          ))}
        </div>

        <div className="calendar-month-grid">
          {Array.from({ length: cellCount }, (_, index) => {
            const dayNumber = index - offset + 1
            const date = new Date(year, month, dayNumber)

            const key = dateKey(date)
            const isCurrentMonth = date.getMonth() === month
            const dayEvents = eventsForDate(date)

            return (
              <div
                className={[
                  'calendar-day-cell',
                  !isCurrentMonth ? 'outside-month' : '',
                  key === today ? 'is-today' : '',
                ].join(' ')}
                key={key}
              >
                <button
                  type="button"
                  className="calendar-day-number"
                  onClick={() => {
                    setCurrentDate(date)
                    setView('day')
                  }}
                  title={formatKhmerDate(key)}
                >
                  {date.getDate()}
                </button>

                <small className="calendar-khmer-day">
                  {formatKhmerLunarShort(key)}
                </small>

                <div className="calendar-day-events">
                  {dayEvents.slice(0, 3).map(renderEvent)}

                  {dayEvents.length > 3 && (
                    <button
                      type="button"
                      className="calendar-more-events"
                      onClick={() => {
                        setCurrentDate(date)
                        setView('day')
                      }}
                    >
                      +{dayEvents.length - 3} more
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // =========================================
  // WEEK VIEW
  // =========================================

  const renderWeek = () => {
    const start = startOfWeek(currentDate)

    return (
      <div className="calendar-week-grid">
        {Array.from({ length: 7 }, (_, index) => {
          const date = addDays(start, index)
          const key = dateKey(date)

          return (
            <div
              className={`calendar-week-column ${key === today ? 'is-today' : ''}`}
              key={key}
            >
              <button
                type="button"
                className="calendar-week-heading"
                onClick={() => {
                  setCurrentDate(date)
                  setView('day')
                }}
              >
                <span>
                  {date.toLocaleDateString('en-US', {
                    weekday: 'short',
                  })}
                </span>

                <strong>{date.getDate()}</strong>

                <small className="calendar-khmer-day">
                  {formatKhmerLunarShort(key)}
                </small>
              </button>

              <div className="calendar-week-events">
                {eventsForDate(date).map(renderEvent)}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  // =========================================
  // DAY VIEW
  // =========================================

  const renderDay = () => {
    const dayEvents = eventsForDate(currentDate)

    return (
      <div className="calendar-day-view">
        <div className="calendar-day-view-heading">
          <span>
            {currentDate.toLocaleDateString('en-US', {
              weekday: 'long',
            })}
          </span>

          <strong>{formatGregorianDate(dateKey(currentDate))}</strong>

          <small className="calendar-khmer-date">
            {formatKhmerDate(dateKey(currentDate))}
          </small>
        </div>

        {dayEvents.length ? (
          <div className="calendar-agenda-list">
            {dayEvents.map(event => (
              <button
                type="button"
                className="calendar-agenda-item"
                key={event.id}
                onClick={() => openDetails(event)}
              >
                <span className={`calendar-agenda-indicator ${statusClass(event.status)}`} />

                <span className="calendar-agenda-main">
                  <strong>{event.title}</strong>

                  <small>
                    Deadline: {formatDate(event.due_date)}
                    {' · '}
                    {getStaffName(event.assigned_staff_id)}
                  </small>
                </span>

                <span className={`calendar-priority-badge ${priorityClass(event.priority)}`}>
                  {priorityLabel(event.priority)}
                </span>

                <span className={`calendar-status-badge ${statusClass(event.status)}`}>
                  {statusLabel(event.status)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="calendar-empty">
            <i className="bi bi-calendar2-check" />
            <strong>No events on this day</strong>
            <span>Select another date or create a new event.</span>
          </div>
        )}
      </div>
    )
  }

  // =========================================
  // AGENDA VIEW
  // =========================================

  const renderAgenda = () => {
    if (!visibleEvents.length) {
      return (
        <div className="calendar-empty">
          <i className="bi bi-calendar2-check" />
          <strong>No events found</strong>
          <span>Try changing your search or filter.</span>
        </div>
      )
    }

    return (
      <div className="calendar-agenda-list">
        {visibleEvents.map(event => (
          <button
            type="button"
            className="calendar-agenda-item"
            key={event.id}
            onClick={() => openDetails(event)}
          >
            <span className={`calendar-agenda-indicator ${statusClass(event.status)}`} />

            <span className="calendar-agenda-date">
              <strong>
                {parseDate(event.event_date)?.getDate() || '—'}
              </strong>

              <small>
                {parseDate(event.event_date)?.toLocaleDateString('en-US', {
                  month: 'short',
                }) || ''}
              </small>

              <small className="calendar-khmer-day">
                {formatKhmerLunarShort(event.event_date)}
              </small>
            </span>

            <span className="calendar-agenda-main">
              <strong>{event.title}</strong>

              <small>
                Event: {formatDate(event.event_date)}
                {' · '}
                Deadline: {formatDate(event.due_date)}
                {' · '}
                Staff: {getStaffName(event.assigned_staff_id)}
              </small>
            </span>

            <span className={`calendar-priority-badge ${priorityClass(event.priority)}`}>
              {priorityLabel(event.priority)}
            </span>

            <span className={`calendar-status-badge ${statusClass(event.status)}`}>
              {statusLabel(event.status)}
            </span>
          </button>
        ))}
      </div>
    )
  }

  // =========================================
  // MAIN RENDER
  // =========================================

  return (
    <section className="calendar-page">

      {/* HEADER */}

      <div className="calendar-page-header">
        <div>
          <div className="calendar-page-eyebrow">
            <i className="bi bi-calendar3" />
            MSM WORKSPACE
          </div>

          <h2>Calendar</h2>

          <p>Manage events, schedules and deadlines in one place.</p>
        </div>

        <div className="calendar-header-actions">
          <button
            type="button"
            className="calendar-secondary-button"
            onClick={exportCompletedEvents}
            disabled={exporting || completedEvents.length === 0}
            title="Export completed events to Excel"
          >
            <i className="bi bi-file-earmark-excel" />
            {exporting ? 'Exporting...' : 'Export Completed'}
            {!exporting && (
              <span className="calendar-export-count">
                {completedEvents.length}
              </span>
            )}
          </button>

          {canEdit && (
            <button
              type="button"
              className="calendar-primary-button"
              onClick={openCreate}
            >
              <i className="bi bi-plus-lg" />
              Add Event
            </button>
          )}
        </div>
      </div>

      {/* ERROR */}

      {error && (
        <div className="calendar-alert" role="alert">
          <i className="bi bi-exclamation-triangle-fill" />
          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Close"
          >
            ×
          </button>
        </div>
      )}

      {/* STATISTICS */}

      <div className="calendar-stats">
        <div className="calendar-stat-card">
          <span className="calendar-stat-icon blue">
            <i className="bi bi-calendar2-week" />
          </span>
          <div>
            <small>Total Events</small>
            <strong>{stats.total}</strong>
          </div>
        </div>

        <div className="calendar-stat-card">
          <span className="calendar-stat-icon amber">
            <i className="bi bi-clock-history" />
          </span>
          <div>
            <small>Planned</small>
            <strong>{stats.planned}</strong>
          </div>
        </div>

        <div className="calendar-stat-card">
          <span className="calendar-stat-icon purple">
            <i className="bi bi-pencil-square" />
          </span>
          <div>
            <small>Designing</small>
            <strong>{stats.designing}</strong>
          </div>
        </div>

        <div className="calendar-stat-card">
          <span className="calendar-stat-icon green">
            <i className="bi bi-check2-circle" />
          </span>
          <div>
            <small>Completed</small>
            <strong>{stats.completed}</strong>
          </div>
        </div>

        <div className="calendar-stat-card">
          <span className="calendar-stat-icon cyan">
            <i className="bi bi-calendar-month" />
          </span>
          <div>
            <small>This Month</small>
            <strong>{stats.thisMonth}</strong>
          </div>
        </div>
      </div>

      {/* REMINDERS */}

      <Reminders tab="calendar" />

      {/* CALENDAR WORKSPACE */}

      <div className="calendar-workspace">
        <div className="calendar-toolbar">
          <div className="calendar-toolbar-navigation">
            <button
              type="button"
              className="calendar-icon-button"
              onClick={() => changeDate(-1)}
              aria-label="Previous"
            >
              <i className="bi bi-chevron-left" />
            </button>

            <button
              type="button"
              className="calendar-today-button"
              onClick={goToday}
            >
              Today
            </button>

            <button
              type="button"
              className="calendar-icon-button"
              onClick={() => changeDate(1)}
              aria-label="Next"
            >
              <i className="bi bi-chevron-right" />
            </button>

            <h3>{rangeLabel}</h3>
          </div>

          <div className="calendar-toolbar-controls">
            <label className="calendar-search">
              <i className="bi bi-search" />

              <input
                type="search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search events..."
              />
            </label>

            <select
              className="calendar-filter"
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All Status</option>
              <option value="planned">Planned</option>
              <option value="designing">Designing</option>
              <option value="done">Completed</option>
            </select>

            <div className="calendar-view-switch">
              {['month', 'week', 'day', 'agenda'].map(item => (
                <button
                  type="button"
                  key={item}
                  className={view === item ? 'active' : ''}
                  onClick={() => setView(item)}
                >
                  {item.charAt(0).toUpperCase() + item.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* CALENDAR CONTENT */}

        {loading ? (
          <div className="calendar-loading">
            <span className="spinner-border spinner-border-sm" />
            Loading calendar...
          </div>
        ) : (
          <div className="calendar-view-content">
            {view === 'month' && renderMonth()}
            {view === 'week' && renderWeek()}
            {view === 'day' && renderDay()}
            {view === 'agenda' && renderAgenda()}
          </div>
        )}

        {/* LEGEND */}

        <div className="calendar-legend">
          <span><i className="planned" /> Planned</span>
          <span><i className="designing" /> Designing</span>
          <span><i className="done" /> Completed</span>
        </div>
      </div>

      {/* EVENT MODAL */}

      {modal && (
        <div
          className="calendar-modal-backdrop"
          onMouseDown={event => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div
            className="calendar-modal"
            role="dialog"
            aria-modal="true"
          >
            <div className="calendar-modal-header">
              <div>
                <small>
                  {modal === 'details'
                    ? 'EVENT DETAILS'
                    : selectedEvent
                      ? 'UPDATE EVENT'
                      : 'NEW EVENT'}
                </small>

                <h3>
                  {modal === 'details'
                    ? 'Event Information'
                    : selectedEvent
                      ? 'Edit Event'
                      : 'Create Event'}
                </h3>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            {/* CREATE / EDIT FORM */}

            {modal === 'form' ? (
              <form
                onSubmit={saveEvent}
                className="calendar-event-form"
              >
                <label>
                  Event Title <span>*</span>

                  <input
                    type="text"
                    maxLength={255}
                    value={form.title}
                    onChange={event =>
                      updateForm('title', event.target.value)
                    }
                    placeholder="Enter event title"
                    required
                  />
                </label>

                <div className="calendar-form-grid">
                  <label>
                    Event Date <span>*</span>

                    <input
                      type="date"
                      value={form.event_date}
                      onChange={event =>
                        updateForm('event_date', event.target.value)
                      }
                      required
                    />

                    {form.event_date && (
                      <small className="calendar-khmer-date">
                        {formatKhmerDate(form.event_date)}
                      </small>
                    )}
                  </label>

                  <label>
                    Deadline <span>*</span>

                    <input
                      type="date"
                      value={form.due_date}
                      onChange={event =>
                        updateForm('due_date', event.target.value)
                      }
                      required
                    />

                    {form.due_date && (
                      <small className="calendar-khmer-date">
                        {formatKhmerDate(form.due_date)}
                      </small>
                    )}
                  </label>
                </div>

                <div className="calendar-form-grid">
                  <label>
                    Status

                    <select
                      value={form.status}
                      onChange={event =>
                        updateForm('status', event.target.value)
                      }
                    >
                      <option value="planned">Planned</option>
                      <option value="designing">Designing</option>
                      <option value="done">Completed</option>
                    </select>
                  </label>

                  <label>
                    Priority

                    <select
                      value={form.priority}
                      onChange={event =>
                        updateForm('priority', event.target.value)
                      }
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </label>
                </div>

                <label>
                  Assign Staff

                  <select
                    value={form.assigned_staff_id}
                    onChange={event =>
                      updateForm('assigned_staff_id', event.target.value)
                    }
                  >
                    <option value="">Unassigned</option>

                    {staff.map(member => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                        {member.position ? ` — ${member.position}` : ''}
                      </option>
                    ))}
                  </select>

                  {staffError && (
                    <small className="calendar-field-hint">
                      {staffError}
                    </small>
                  )}
                </label>

                <label className="calendar-reminder-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(form.reminder_enabled)}
                    onChange={event =>
                      updateForm('reminder_enabled', event.target.checked)
                    }
                  />

                  <span>
                    <strong>Enable Reminder</strong>
                    <small>Allow reminders for this event.</small>
                  </span>
                </label>

                <label>
                  Note

                  <textarea
                    rows={4}
                    maxLength={255}
                    value={form.note}
                    onChange={event =>
                      updateForm('note', event.target.value)
                    }
                    placeholder="Additional information..."
                  />
                </label>

                <div className="calendar-modal-actions">
                  <button
                    type="button"
                    className="calendar-secondary-button"
                    onClick={closeModal}
                    disabled={saving}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="calendar-primary-button"
                    disabled={saving}
                  >
                    {saving
                      ? 'Saving...'
                      : selectedEvent
                        ? 'Save Changes'
                        : 'Create Event'}
                  </button>
                </div>
              </form>
            ) : selectedEvent && (
              /* EVENT DETAILS */

              <div className="calendar-event-details">
                <div className="calendar-detail-title">
                  <span className={`calendar-agenda-indicator ${statusClass(selectedEvent.status)}`} />
                  <h4>{selectedEvent.title}</h4>
                </div>

                <div className="calendar-detail-row">
                  <span>Event Date</span>

                  <strong>
                    {formatGregorianDate(selectedEvent.event_date)}
                    <small className="calendar-khmer-date">
                      {formatKhmerDate(selectedEvent.event_date)}
                    </small>
                  </strong>
                </div>

                <div className="calendar-detail-row">
                  <span>Deadline</span>

                  <strong>
                    {formatGregorianDate(selectedEvent.due_date)}
                    <small className="calendar-khmer-date">
                      {formatKhmerDate(selectedEvent.due_date)}
                    </small>
                  </strong>
                </div>

                <div className="calendar-detail-row">
                  <span>Status</span>

                  <strong className={`calendar-status-badge ${statusClass(selectedEvent.status)}`}>
                    {statusLabel(selectedEvent.status)}
                  </strong>
                </div>

                <div className="calendar-detail-row">
                  <span>Priority</span>

                  <strong className={`calendar-priority-badge ${priorityClass(selectedEvent.priority)}`}>
                    {priorityLabel(selectedEvent.priority)}
                  </strong>
                </div>

                <div className="calendar-detail-row">
                  <span>Assigned Staff</span>
                  <strong>{getStaffName(selectedEvent.assigned_staff_id)}</strong>
                </div>

                <div className="calendar-detail-row">
                  <span>Reminder</span>

                  <strong>
                    {isReminderEnabled(selectedEvent.reminder_enabled)
                      ? 'Enabled'
                      : 'Disabled'}
                  </strong>
                </div>

                <div className="calendar-detail-note">
                  <span>Note</span>
                  <p>{selectedEvent.note || 'No additional notes.'}</p>
                </div>

                <div className="calendar-modal-actions">
                  {canDelete && (
                    <button
                      type="button"
                      className="calendar-danger-button"
                      onClick={() => deleteEvent(selectedEvent)}
                    >
                      <i className="bi bi-trash" /> Delete
                    </button>
                  )}

                  <span className="calendar-actions-spacer" />

                  <button
                    type="button"
                    className="calendar-secondary-button"
                    onClick={closeModal}
                  >
                    Close
                  </button>

                  {canEdit && (
                    <button
                      type="button"
                      className="calendar-primary-button"
                      onClick={() => openEdit(selectedEvent)}
                    >
                      <i className="bi bi-pencil" /> Edit
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
