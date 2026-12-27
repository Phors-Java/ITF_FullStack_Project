import { useEffect, useMemo, useState } from 'react'
import { api, apiBlob } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import './RepairsPage.css'

const defaultFaculties = ['FIT', 'FFL', 'FM']

const defaultOffices = [
  'រដ្ឋបាល', 'ផ្តល់ព័ត៌មាន', 'សិក្សា', 'ហិរញ្ញវត្ថុ',
  'បណ្ណាល័យ', 'បច្ចេកទេស', 'សន្តិសុខ', 'ឡាយកាហ្វេ',
]

const empty = {
  requester_type: 'staff',
  requester_name: '',
  gender: '',
  department: '',
  faculty: '',
  academic_year: '',
  room: '',
  item_name: '',
  issue: '',
  received_at: '',
}

const statusLabels = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
  returned: 'Returned',
}

const typeLabels = {
  lecturer: 'Lecturer',
  staff: 'Staff',
  student: 'Student',
}

const monthOptions = [
  ['01', 'January'], ['02', 'February'], ['03', 'March'],
  ['04', 'April'], ['05', 'May'], ['06', 'June'],
  ['07', 'July'], ['08', 'August'], ['09', 'September'],
  ['10', 'October'], ['11', 'November'], ['12', 'December'],
]

const columnDefinitions = [
  { key: 'id', label: '#' },
  { key: 'type', label: 'Type' },
  { key: 'requester', label: 'Requester' },
  { key: 'facultyOffice', label: 'Faculty / Office' },
  { key: 'room', label: 'Room' },
  { key: 'item', label: 'Item' },
  { key: 'issue', label: 'Issue' },
  { key: 'academicYear', label: 'Academic Year' },
  { key: 'photo', label: 'Photo' },
  { key: 'received', label: 'Date Received' },
  { key: 'completed', label: 'Completed Date' },
  { key: 'returned', label: 'Returned Date' },
  { key: 'status', label: 'Status' },
]

const defaultColumns = [
  'id', 'type', 'requester', 'item', 'issue', 'photo', 'received', 'status', 'returned',
]

function ticketStatus(ticket) {
  // Compatibility with older records where returned_at was set but status stayed completed.
  if (ticket?.status === 'returned' || ticket?.returned_at) return 'returned'
  return ticket?.status || 'pending'
}

function dateParts(value) {
  if (!value) return null
  const text = String(value).slice(0, 10)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (match) {
    return { value: text, year: match[1], month: match[2], day: match[3] }
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  const year = String(parsed.getFullYear())
  const month = String(parsed.getMonth() + 1).padStart(2, '0')
  const day = String(parsed.getDate()).padStart(2, '0')
  return { value: `${year}-${month}-${day}`, year, month, day }
}

export default function RepairsPage({ user }) {
  const [rows, setRows] = useState([])
  const [faculties, setFaculties] = useState(defaultFaculties)
  const [offices, setOffices] = useState(defaultOffices)
  const [form, setForm] = useState(empty)
  const [id, setId] = useState(null)
  const [showFormModal, setShowFormModal] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState('')
  const [photoUrls, setPhotoUrls] = useState({})
  const [loading, setLoading] = useState(false)
  const [loadingRows, setLoadingRows] = useState(true)
  const [actionLoadingId, setActionLoadingId] = useState(null)

  const [activeTab, setActiveTab] = useState('all')
  const [viewMode, setViewMode] = useState('table')
  const [selectedStatus, setSelectedStatus] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [yearFilter, setYearFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('all')
  const [quarterFilter, setQuarterFilter] = useState('all')
  const [semesterFilter, setSemesterFilter] = useState('all')
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [visibleColumns, setVisibleColumns] = useState(defaultColumns)

  const canEdit = user?.roles?.some(role =>
    ['admin', 'technician'].includes(role.name)
  )
  const isAdmin = user?.roles?.some(role => role.name === 'admin')
  const student = form.requester_type === 'student'

  async function load() {
    setLoadingRows(true)
    try {
      const data = await api('/repairs')
      setRows(Array.isArray(data) ? data : [])
      setError('')
    } catch (e) {
      setError(e?.message || 'Unable to load repair tickets.')
    } finally {
      setLoadingRows(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (!showFormModal) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !loading) reset()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showFormModal, loading])

  // Load Faculty and Office options maintained by Repair QR & Settings.
  useEffect(() => {
    let active = true

    api('/public/repairs/options')
      .then(data => {
        if (!active) return
        setFaculties(Array.isArray(data?.faculties) ? data.faculties : defaultFaculties)
        setOffices(Array.isArray(data?.offices) ? data.offices : defaultOffices)
        setOptionsError('')
      })
      .catch(() => {
        if (!active) return
        setOptionsError('Faculty / Office options could not be loaded. Default options are shown.')
      })

    return () => { active = false }
  }, [])

  // Load protected repair photos using the authenticated API.
  useEffect(() => {
    let active = true
    const objectUrls = []

    async function loadPhotos() {
      const tickets = rows.filter(ticket => ticket.image_path)
      const results = await Promise.all(
        tickets.map(async ticket => {
          try {
            const blob = await apiBlob(`/repairs/${ticket.id}/photo`)
            const url = URL.createObjectURL(blob)
            objectUrls.push(url)
            return [ticket.id, url]
          } catch {
            return [ticket.id, '']
          }
        })
      )

      if (active) {
        setPhotoUrls(Object.fromEntries(results))
      } else {
        objectUrls.forEach(url => URL.revokeObjectURL(url))
      }
    }

    if (rows.length) loadPhotos()
    else setPhotoUrls({})

    return () => {
      active = false
      objectUrls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [rows])

  function reset() {
    if (preview && preview.startsWith('blob:')) URL.revokeObjectURL(preview)
    setForm(empty)
    setId(null)
    setPhoto(null)
    setPreview('')
    setError('')
    setSuccess('')
    setShowFormModal(false)
  }

  function openCreateModal() {
    if (preview && preview.startsWith('blob:')) URL.revokeObjectURL(preview)
    setForm({ ...empty })
    setId(null)
    setPhoto(null)
    setPreview('')
    setError('')
    setSuccess('')
    setShowFormModal(true)
  }

  function edit(ticket) {
    setError('')
    setSuccess('')
    if (preview && preview.startsWith('blob:')) URL.revokeObjectURL(preview)
    setId(ticket.id)
    setForm(
      Object.fromEntries(
        Object.keys(empty).map(key => [key, ticket[key] ?? ''])
      )
    )
    setPhoto(null)
    setPreview(photoUrls[ticket.id] || '')
    setShowFormModal(true)
  }

  function choosePhoto(file) {
    setError('')
    if (preview && preview.startsWith('blob:')) URL.revokeObjectURL(preview)

    if (!file) {
      setPhoto(null)
      setPreview(id ? photoUrls[id] || '' : '')
      return
    }

    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) {
      setError('Please select JPG, PNG or WEBP image.')
      setPhoto(null)
      setPreview(id ? photoUrls[id] || '' : '')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image size must not exceed 5MB.')
      setPhoto(null)
      setPreview(id ? photoUrls[id] || '' : '')
      return
    }

    setPhoto(file)
    setPreview(URL.createObjectURL(file))
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)
    const editing = Boolean(id)

    try {
      const body = new FormData()
      Object.entries(form).forEach(([key, value]) => body.append(key, value ?? ''))
      if (photo) body.append('photo', photo)
      if (id) body.append('_method', 'PUT')

      await api(id ? `/repairs/${id}` : '/repairs', {
        method: 'POST',
        body,
      })

      reset()
      setSuccess(editing ? 'Repair ticket updated successfully.' : 'New repair ticket created successfully.')
      await load()
    } catch (e) {
      setError(e?.message || 'Unable to save repair ticket.')
    } finally {
      setLoading(false)
    }
  }

  async function send(path, method, ticketId) {
    setError('')
    setActionLoadingId(ticketId ?? null)
    try {
      await api(path, { method })
      await load()
      return true
    } catch (e) {
      setError(e?.message || 'Unable to update repair status.')
      return false
    } finally {
      setActionLoadingId(null)
    }
  }

  function changeRequesterType(value) {
    setForm(current => ({
      ...current,
      requester_type: value,
      gender: value === 'student' ? current.gender : '',
      academic_year: value === 'student' ? current.academic_year : '',
      department: value === 'staff' ? current.department : '',
      faculty: value === 'staff' ? '' : current.faculty,
    }))
  }

  const input = (name, label, type = 'text', required = false, icon = 'bi-pencil', span = 4, placeholder = '') => (
    <div className={`repair-form-field repair-col-${span}`}>
      <label className="repair-field-label" htmlFor={`repair-${name}`}>
        <span className="repair-field-icon"><i className={`bi ${icon}`} /></span>
        <span>{tr(label)}</span>
        {required && <span className="repair-required-mark">*</span>}
      </label>
      <input
        id={`repair-${name}`}
        className="form-control repair-field-control"
        type={type}
        required={required}
        value={form[name]}
        placeholder={placeholder || tr(`Enter ${label.toLowerCase()}`)}
        onChange={e => setForm(current => ({ ...current, [name]: e.target.value }))}
      />
    </div>
  )

  const select = (name, label, options, required = true, icon = 'bi-chevron-down', span = 4, onValueChange = null) => (
    <div className={`repair-form-field repair-col-${span}`}>
      <label className="repair-field-label" htmlFor={`repair-${name}`}>
        <span className="repair-field-icon"><i className={`bi ${icon}`} /></span>
        <span>{tr(label)}</span>
        {required && <span className="repair-required-mark">*</span>}
      </label>
      <select
        id={`repair-${name}`}
        className="form-select repair-field-control"
        required={required}
        value={form[name]}
        onChange={e => onValueChange ? onValueChange(e.target.value) : setForm(current => ({ ...current, [name]: e.target.value }))}
      >
        <option value="">{tr('Select an option')}</option>
        {options.map(option => (
          <option key={option} value={option}>
            {tr(typeLabels[option] || option)}
          </option>
        ))}
      </select>
    </div>
  )

  const textarea = (name, label, required = false, icon = 'bi-chat-left-text', span = 12, rowsCount = 3, placeholder = '') => (
    <div className={`repair-form-field repair-col-${span}`}>
      <label className="repair-field-label" htmlFor={`repair-${name}`}>
        <span className="repair-field-icon"><i className={`bi ${icon}`} /></span>
        <span>{tr(label)}</span>
        {required && <span className="repair-required-mark">*</span>}
      </label>
      <textarea
        id={`repair-${name}`}
        className="form-control repair-field-control repair-field-textarea"
        rows={rowsCount}
        required={required}
        value={form[name]}
        placeholder={placeholder || tr(`Enter ${label.toLowerCase()}`)}
        onChange={e => setForm(current => ({ ...current, [name]: e.target.value }))}
      />
    </div>
  )

  const availableYears = useMemo(() => {
    const years = rows
      .map(ticket => dateParts(ticket.received_at)?.year)
      .filter(Boolean)
    return [...new Set(years)].sort((a, b) => b.localeCompare(a))
  }, [rows])

  const periodRows = useMemo(() => {
    return rows.filter(ticket => {
      if (activeTab !== 'all' && ticket.requester_type !== activeTab) return false

      const date = dateParts(ticket.received_at)
      if (dateFrom && (!date || date.value < dateFrom)) return false
      if (dateTo && (!date || date.value > dateTo)) return false
      if (yearFilter !== 'all' && (!date || date.year !== yearFilter)) return false
      if (monthFilter !== 'all' && (!date || date.month !== monthFilter)) return false

      if (quarterFilter !== 'all') {
        const quarter = date ? String(Math.ceil(Number(date.month) / 3)) : ''
        if (quarter !== quarterFilter) return false
      }

      if (semesterFilter !== 'all') {
        const semester = date && Number(date.month) <= 6 ? '1' : date ? '2' : ''
        if (semester !== semesterFilter) return false
      }

      return true
    })
  }, [rows, activeTab, dateFrom, dateTo, yearFilter, monthFilter, quarterFilter, semesterFilter])

  const summary = useMemo(() => ({
    total: periodRows.length,
    pending: periodRows.filter(ticket => ticketStatus(ticket) === 'pending').length,
    in_progress: periodRows.filter(ticket => ticketStatus(ticket) === 'in_progress').length,
    completed: periodRows.filter(ticket => ticketStatus(ticket) === 'completed').length,
    returned: periodRows.filter(ticket => ticketStatus(ticket) === 'returned').length,
  }), [periodRows])

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase()
    return periodRows.filter(ticket => {
      const status = ticketStatus(ticket)
      if (selectedStatus !== 'all' && status !== selectedStatus) return false
      if (!query) return true
      return [
        ticket.id,
        ticket.requester_type,
        ticket.requester_name,
        ticket.faculty,
        ticket.department,
        ticket.room,
        ticket.item_name,
        ticket.issue,
        ticket.academic_year,
        status,
        ticket.received_at,
      ].join(' ').toLowerCase().includes(query)
    })
  }, [periodRows, search, selectedStatus])

  const tabCounts = useMemo(() => ({
    all: rows.length,
    lecturer: rows.filter(ticket => ticket.requester_type === 'lecturer').length,
    staff: rows.filter(ticket => ticket.requester_type === 'staff').length,
    student: rows.filter(ticket => ticket.requester_type === 'student').length,
  }), [rows])

  function resetFilters() {
    setSearch('')
    setSelectedStatus('all')
    setDateFrom('')
    setDateTo('')
    setYearFilter('all')
    setMonthFilter('all')
    setQuarterFilter('all')
    setSemesterFilter('all')
  }

  function toggleColumn(key) {
    setVisibleColumns(current => current.includes(key)
      ? current.filter(item => item !== key)
      : [...current, key]
    )
  }

  function renderColumn(ticket, key) {
    const status = ticketStatus(ticket)
    switch (key) {
      case 'id': return <span className="repair-ticket-id">#{ticket.id}</span>
      case 'type': return <span className={`repair-type-pill ${ticket.requester_type || ''}`}>{tr(typeLabels[ticket.requester_type] || ticket.requester_type || '-')}</span>
      case 'requester': return <span className="repair-requester-name">{ticket.requester_name || '-'}</span>
      case 'facultyOffice': return ticket.requester_type === 'staff' ? (ticket.department || '-') : (ticket.faculty || '-')
      case 'room': return ticket.room || '-'
      case 'item': return ticket.item_name || '-'
      case 'issue': return <span className="repair-issue-cell">{ticket.issue || '-'}</span>
      case 'academicYear': return ticket.academic_year || '-'
      case 'photo': return photoUrls[ticket.id] ? (
        <a href={photoUrls[ticket.id]} target="_blank" rel="noreferrer" aria-label={tr('Open repair photo')}>
          <img src={photoUrls[ticket.id]} alt="Repair" className="repair-photo-thumb" />
        </a>
      ) : <span className="text-muted">-</span>
      case 'received': return <span className="text-nowrap">{ticket.received_at || '-'}</span>
      case 'completed': return <span className="text-nowrap">{ticket.completed_at || '-'}</span>
      case 'returned': return <span className="text-nowrap">{ticket.returned_at || '-'}</span>
      case 'status': return (
        <span className={`repair-status ${status}`}>
          <span className="repair-status-dot" />
          {tr(statusLabels[status] || status)}
        </span>
      )
      default: return '-'
    }
  }

  function renderActions(ticket) {
    const status = ticketStatus(ticket)
    const isBusy = actionLoadingId === ticket.id
    return (
      <div className="repair-actions">
        {canEdit && (
          <button type="button" className="btn btn-sm repair-action-btn repair-action-edit" onClick={() => edit(ticket)} disabled={isBusy}>
            <i className="bi bi-pencil-square me-1" />{tr('Edit')}
          </button>
        )}
        {canEdit && status === 'pending' && (
          <button type="button" className="btn btn-sm repair-action-btn repair-action-start" onClick={() => send(`/repairs/${ticket.id}/start`, 'PATCH', ticket.id)} disabled={isBusy}>
            <i className="bi bi-play-fill me-1" />{isBusy ? tr('Please wait...') : tr('Start')}
          </button>
        )}
        {canEdit && status === 'in_progress' && (
          <button type="button" className="btn btn-sm repair-action-btn repair-action-complete" onClick={() => send(`/repairs/${ticket.id}/complete`, 'PATCH', ticket.id)} disabled={isBusy}>
            <i className="bi bi-check2-circle me-1" />{isBusy ? tr('Please wait...') : tr('Complete')}
          </button>
        )}
        {canEdit && status === 'completed' && !ticket.returned_at && (
          <button type="button" className="btn btn-sm repair-action-btn repair-action-return" onClick={() => send(`/repairs/${ticket.id}/return`, 'PATCH', ticket.id)} disabled={isBusy}>
            <i className="bi bi-box-arrow-up-right me-1" />{isBusy ? tr('Please wait...') : tr('Returned')}
          </button>
        )}
        {isAdmin && (
          <button type="button" className="btn btn-sm repair-action-btn repair-action-delete" onClick={() => window.confirm(tr('Delete this ticket?')) && send(`/repairs/${ticket.id}`, 'DELETE', ticket.id)} disabled={isBusy}>
            <i className="bi bi-trash3 me-1" />{tr('Delete')}
          </button>
        )}
      </div>
    )
  }

  const tabs = [
    { key: 'all', label: 'All' },
    { key: 'lecturer', label: 'Lecturer' },
    { key: 'staff', label: 'Staff' },
    { key: 'student', label: 'Student' },
  ]

  const cards = [
    { key: 'all', label: 'Total Repairs', value: summary.total, icon: 'bi-collection', tone: 'total' },
    { key: 'pending', label: 'Pending', value: summary.pending, icon: 'bi-hourglass-split', tone: 'pending' },
    { key: 'in_progress', label: 'In Progress', value: summary.in_progress, icon: 'bi-tools', tone: 'progress' },
    { key: 'completed', label: 'Completed', value: summary.completed, icon: 'bi-check2-circle', tone: 'completed' },
    { key: 'returned', label: 'Returned', value: summary.returned, icon: 'bi-box-arrow-up-right', tone: 'returned' },
  ]

  return (
    <div className="repairs-page container-fluid mt-4">
      <div className="repair-header repair-hero">
        <div>
          <span className="repair-eyebrow">MSM · IT SERVICE MANAGEMENT</span>
          <h3 className="repair-page-title">{tr('Repair Management')}</h3>
          <p className="repair-page-subtitle">{tr('Manage repair requests, progress and returned items')}</p>
        </div>
        <div className="repair-hero-actions">
          <div className="repair-header-count">
            <span className="repair-count-label">{tr('Filtered Tickets')}</span>
            <strong>{shown.length}</strong>
          </div>
          {canEdit && (
            <button type="button" className="btn repair-add-ticket-btn" onClick={openCreateModal}>
              <i className="bi bi-plus-circle me-2" />{tr('Add New Repair')}
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-danger repair-alert" role="alert">{error}</div>}

      {success && <div className="alert alert-success repair-alert" role="status">
        <i className="bi bi-check-circle-fill me-2" />{tr(success)}
      </div>}

      {optionsError && <div className="alert alert-warning repair-alert" role="status">
        <i className="bi bi-info-circle-fill me-2" />{tr(optionsError)}
      </div>}

      {canEdit && showFormModal && (
        <div
          className="repair-modal-overlay"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !loading) reset()
          }}
        >
          <div className="repair-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="repair-modal-title">
            <form onSubmit={submit} className={`repair-form repair-modal-form ${id ? 'repair-form-editing' : ''}`}>
              <div className="repair-form-header">
                <div className="repair-form-title-wrap">
                  <div className="repair-form-main-icon"><i className={`bi ${id ? 'bi-pencil-square' : 'bi-clipboard2-plus'}`} /></div>
                  <div>
                    <span className="repair-section-kicker">{id ? tr('UPDATE REPAIR RECORD') : tr('CREATE NEW REQUEST')}</span>
                    <h5 className="repair-form-title" id="repair-modal-title">{id ? tr('Edit Repair Ticket') : tr('Add New Repair Ticket')}</h5>
                    <p className="repair-form-subtitle">{tr('Enter requester and equipment details to create a repair record.')}</p>
                  </div>
                </div>
                <div className="repair-form-header-meta">
                  {id && <span className="repair-edit-id">#{id}</span>}
                  <span className="repair-form-required-note"><span>*</span> {tr('Required fields')}</span>
                  <button type="button" className="repair-modal-close" onClick={reset} disabled={loading} aria-label={tr('Close form')}>
                    <i className="bi bi-x-lg" />
                  </button>
                </div>
              </div>

              <div className="repair-form-body repair-modal-scroll-body">
                <section className="repair-form-section">
                  <div className="repair-form-section-title">
                    <span className="repair-form-step">01</span>
                    <div>
                      <h6>{tr('Requester Information')}</h6>
                      <p>{tr('Choose the requester category and enter their details.')}</p>
                    </div>
                  </div>
                  <div className="repair-form-grid">
                    {select('requester_type', 'Requester Type', ['staff', 'lecturer', 'student'], true, 'bi-people', 4, changeRequesterType)}
                    {input('requester_name', 'Requester Name', 'text', true, 'bi-person', 8, 'Enter full name')}

                    {student && select('gender', 'Gender', ['male', 'female'], true, 'bi-gender-ambiguous', 4)}
                    {form.requester_type === 'staff' && select(
                      'department', 'Office / Department',
                      form.department && !offices.includes(form.department) ? [form.department, ...offices] : offices,
                      true, 'bi-building', 4
                    )}
                    {form.requester_type !== 'staff' && select(
                      'faculty', 'Faculty',
                      form.faculty && !faculties.includes(form.faculty) ? [form.faculty, ...faculties] : faculties,
                      true, 'bi-mortarboard', 4
                    )}
                    {student && input('academic_year', 'Academic Year', 'text', true, 'bi-calendar-week', 4, 'e.g. Year 4')}
                    {input('room', 'Room / Location', 'text', false, 'bi-geo-alt', 4, 'Enter room number')}
                  </div>
                </section>

                <section className="repair-form-section">
                  <div className="repair-form-section-title">
                    <span className="repair-form-step">02</span>
                    <div>
                      <h6>{tr('Equipment & Repair Details')}</h6>
                      <p>{tr('Describe the item that needs attention and the reported issue.')}</p>
                    </div>
                  </div>
                  <div className="repair-form-grid">
                    {input('item_name', 'Equipment / Item Name', 'text', true, 'bi-pc-display', 6, 'e.g. Desktop computer')}
                    {input('received_at', 'Date Received', 'date', true, 'bi-calendar-event', 6)}
                    {textarea('issue', 'Problem Description', true, 'bi-chat-left-text', 12, 4, 'Describe the problem in detail...')}
                  </div>
                </section>

                <section className="repair-form-section repair-photo-section">
                  <div className="repair-form-section-title">
                    <span className="repair-form-step">03</span>
                    <div>
                      <h6>{tr('Problem Photo')}</h6>
                      <p>{tr('Attach a photo to help the technician understand the problem. This field is optional.')}</p>
                    </div>
                  </div>

                  <div className="repair-upload-layout">
                    <label className="repair-upload-zone" htmlFor="repair-photo-upload">
                      <span className="repair-upload-icon"><i className="bi bi-cloud-arrow-up" /></span>
                      <span className="repair-upload-copy">
                        <strong>{tr('Choose a photo to upload')}</strong>
                        <small>{tr('JPG, PNG or WEBP · Maximum 5MB')}</small>
                      </span>
                      <span className="repair-upload-button"><i className="bi bi-folder2-open me-1" />{tr('Browse Files')}</span>
                      <input
                        id="repair-photo-upload"
                        className="repair-upload-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={e => choosePhoto(e.target.files?.[0])}
                      />
                    </label>

                    {preview && (
                      <div className="repair-photo-preview-card">
                        <img src={preview} alt="Repair preview" className="repair-photo-preview" />
                        <div className="repair-photo-file-info">
                          <strong>{photo?.name || tr('Current repair photo')}</strong>
                          <small>{photo ? tr('New photo selected') : tr('Existing photo')}</small>
                        </div>
                        {photo && (
                          <button type="button" className="repair-photo-clear" onClick={() => choosePhoto(null)} aria-label={tr('Cancel selected photo')}>
                            <i className="bi bi-x-lg" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </section>
                {error && <div className="alert alert-danger repair-modal-inline-error" role="alert">{tr(error)}</div>}
              </div>

              <div className="repair-form-footer">
                <div className="repair-form-footer-note">
                  <i className="bi bi-shield-check me-2" />
                  {tr('Please check the information before saving this repair ticket.')}
                </div>
                <div className="repair-form-footer-actions">
                  <button type="button" className="btn repair-btn-light" onClick={reset} disabled={loading}>{tr('Cancel')}</button>
                  <button className="btn repair-btn-primary repair-submit-btn" disabled={loading} type="submit">
                    <i className={`bi ${loading ? 'bi-arrow-repeat repair-spin' : id ? 'bi-check2-circle' : 'bi-plus-circle'} me-2`} />
                    {loading ? tr('Saving...') : tr(id ? 'Save Changes' : 'Create Repair Ticket')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <section className="repair-management-panel">
        <div className="repair-section-heading repair-dashboard-heading">
          <div>
            <span className="repair-section-kicker">{tr('OVERVIEW')}</span>
            <h5 className="fw-bold mb-0">{tr('Repair Overview')}</h5>
          </div>
          <span className="repair-period-note">{tr('Counts follow selected requester tab and date filters')}</span>
        </div>

        <div className="repair-tabs" role="tablist" aria-label={tr('Filter by requester type')}>
          {tabs.map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className={`repair-tab ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => { setActiveTab(tab.key); setSelectedStatus('all') }}
            >
              <span>{tr(tab.label)}</span>
              <span className="repair-tab-count">{tabCounts[tab.key]}</span>
            </button>
          ))}
        </div>

        <div className="repair-summary-grid">
          {cards.map(card => (
            <button
              key={card.key}
              type="button"
              className={`repair-summary-card ${card.tone} ${selectedStatus === card.key || (card.key === 'all' && selectedStatus === 'all') ? 'selected' : ''}`}
              onClick={() => setSelectedStatus(card.key)}
              aria-pressed={selectedStatus === card.key || (card.key === 'all' && selectedStatus === 'all')}
            >
              <span className="repair-summary-icon"><i className={`bi ${card.icon}`} /></span>
              <span className="repair-summary-copy">
                <span className="repair-summary-label">{tr(card.label)}</span>
                <strong>{card.value}</strong>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="repair-filter-panel">
        <div className="repair-filter-heading">
          <div>
            <span className="repair-section-kicker">{tr('FIND RECORDS')}</span>
            <h6 className="fw-bold mb-0">{tr('Search & Filters')}</h6>
          </div>
          <button type="button" className="btn repair-btn-light repair-reset-btn" onClick={resetFilters}>
            <i className="bi bi-arrow-counterclockwise me-1" />{tr('Reset Filters')}
          </button>
        </div>

        <div className="repair-filter-grid">
          <div className="repair-filter-search">
            <label className="form-label small">{tr('Search')}</label>
            <div className="repair-search-wrap">
              <i className="bi bi-search" aria-hidden="true" />
              <input className="form-control repair-search" placeholder={tr('Search ticket, requester, item, issue...')} value={search} onChange={e => setSearch(e.target.value)} />
              {search && <button type="button" className="repair-clear-search" onClick={() => setSearch('')} aria-label={tr('Clear search')}><i className="bi bi-x-lg" /></button>}
            </div>
          </div>
          <div><label className="form-label small">{tr('Date From')}</label><input className="form-control" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></div>
          <div><label className="form-label small">{tr('Date To')}</label><input className="form-control" type="date" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} /></div>
          <div><label className="form-label small">{tr('Year')}</label><select className="form-select" value={yearFilter} onChange={e => setYearFilter(e.target.value)}><option value="all">{tr('All Years')}</option>{availableYears.map(year => <option key={year} value={year}>{year}</option>)}</select></div>
          <div><label className="form-label small">{tr('Month')}</label><select className="form-select" value={monthFilter} onChange={e => setMonthFilter(e.target.value)}><option value="all">{tr('All Months')}</option>{monthOptions.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}</select></div>
          <div><label className="form-label small">{tr('Quarter')}</label><select className="form-select" value={quarterFilter} onChange={e => setQuarterFilter(e.target.value)}><option value="all">{tr('All Quarters')}</option><option value="1">Q1 (Jan–Mar)</option><option value="2">Q2 (Apr–Jun)</option><option value="3">Q3 (Jul–Sep)</option><option value="4">Q4 (Oct–Dec)</option></select></div>
          <div><label className="form-label small">{tr('Semester')}</label><select className="form-select" value={semesterFilter} onChange={e => setSemesterFilter(e.target.value)}><option value="all">{tr('All Semesters')}</option><option value="1">{tr('Semester 1 (Jan–Jun)')}</option><option value="2">{tr('Semester 2 (Jul–Dec)')}</option></select></div>
        </div>
      </section>

      <div className="repair-list-toolbar">
        <div>
          <span className="repair-section-kicker">{tr('REPAIR RECORDS')}</span>
          <h5 className="fw-bold mb-0">{tr('Repair Tickets')} <span className="repair-result-count">{shown.length}</span></h5>
        </div>
        <div className="repair-toolbar-actions">
          <div className="repair-view-toggle" role="group" aria-label={tr('Change view')}>
            <button type="button" className={viewMode === 'table' ? 'active' : ''} onClick={() => setViewMode('table')}><i className="bi bi-list-ul me-1" />{tr('Table')}</button>
            <button type="button" className={viewMode === 'cards' ? 'active' : ''} onClick={() => setViewMode('cards')}><i className="bi bi-grid me-1" />{tr('Cards')}</button>
          </div>
          {viewMode === 'table' && (
            <div className="repair-column-control">
              <button type="button" className="btn repair-btn-light" onClick={() => setColumnsOpen(open => !open)} aria-expanded={columnsOpen}>
                <i className="bi bi-layout-three-columns me-1" />{tr('Columns')} <i className={`bi ${columnsOpen ? 'bi-chevron-up' : 'bi-chevron-down'} ms-1`} />
              </button>
              {columnsOpen && (
                <div className="repair-column-menu">
                  <div className="repair-column-menu-header">
                    <strong>{tr('Choose Columns')}</strong>
                    <button type="button" onClick={() => setVisibleColumns(columnDefinitions.map(column => column.key))}>{tr('Show All')}</button>
                  </div>
                  {columnDefinitions.map(column => (
                    <label key={column.key} className="repair-column-option">
                      <input type="checkbox" checked={visibleColumns.includes(column.key)} onChange={() => toggleColumn(column.key)} />
                      <span>{tr(column.label)}</span>
                    </label>
                  ))}
                  <button type="button" className="repair-column-done" onClick={() => setColumnsOpen(false)}>{tr('Done')}</button>
                </div>
              )}
            </div>
          )}
          <button type="button" className="btn repair-btn-light" onClick={load} disabled={loadingRows}>
            <i className={`bi ${loadingRows ? 'bi-arrow-repeat' : 'bi-arrow-clockwise'} me-1`} />{tr('Refresh')}
          </button>
        </div>
      </div>

      {loadingRows ? (
        <div className="repair-empty-state"><span className="spinner-border spinner-border-sm me-2" />{tr('Loading repair tickets...')}</div>
      ) : viewMode === 'table' ? (
        <div className="repair-table-wrap">
          <table className="table table-sm repair-table align-middle">
            <thead><tr>{columnDefinitions.filter(column => visibleColumns.includes(column.key)).map(column => <th key={column.key}>{tr(column.label)}</th>)}<th>{tr('Actions')}</th></tr></thead>
            <tbody>
              {shown.map(ticket => (
                <tr key={ticket.id}>
                  {columnDefinitions.filter(column => visibleColumns.includes(column.key)).map(column => <td key={column.key}>{renderColumn(ticket, column.key)}</td>)}
                  <td>{renderActions(ticket)}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={Math.max(1, visibleColumns.length + 1)} className="text-center text-muted py-5"><i className="bi bi-inbox repair-empty-icon d-block mb-2" />{tr('No repair tickets found')}</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="repair-card-grid">
          {shown.map(ticket => {
            const status = ticketStatus(ticket)
            return (
              <article className="repair-ticket-card" key={ticket.id}>
                <div className="repair-ticket-card-top">
                  <span className="repair-ticket-id">#{ticket.id}</span>
                  <span className={`repair-status ${status}`}><span className="repair-status-dot" />{tr(statusLabels[status] || status)}</span>
                </div>
                {photoUrls[ticket.id] && <img src={photoUrls[ticket.id]} alt="Repair" className="repair-card-photo" />}
                <div className="repair-card-requester">
                  <span className={`repair-type-pill ${ticket.requester_type || ''}`}>{tr(typeLabels[ticket.requester_type] || ticket.requester_type || '-')}</span>
                  <h6>{ticket.requester_name || '-'}</h6>
                </div>
                <div className="repair-card-item">{ticket.item_name || '-'}</div>
                <p className="repair-card-issue">{ticket.issue || '-'}</p>
                <div className="repair-card-meta">
                  <span><i className="bi bi-geo-alt me-1" />{ticket.requester_type === 'staff' ? (ticket.department || '-') : (ticket.faculty || '-')}</span>
                  <span><i className="bi bi-calendar3 me-1" />{ticket.received_at || '-'}</span>
                  {ticket.room && <span><i className="bi bi-door-open me-1" />{ticket.room}</span>}
                </div>
                <div className="repair-card-actions">{renderActions(ticket)}</div>
              </article>
            )
          })}
          {shown.length === 0 && <div className="repair-empty-state">{tr('No repair tickets found')}</div>}
        </div>
      )}

      <div className="repair-table-footer">
        <span>{tr('Showing')} {shown.length} {tr('of')} {periodRows.length} {tr('filtered tickets')} · {tr('All records')} {rows.length}</span>
        <span>{tr('Workflow')}: Pending → In Progress → Completed → Returned</span>
      </div>
    </div>
  )
}
