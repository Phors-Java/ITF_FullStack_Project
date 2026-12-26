
import { useEffect, useState } from 'react'
import { api, apiBlob } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import './RepairsPage.css'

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

export default function RepairsPage({ user }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(empty)
  const [id, setId] = useState(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState('')
  const [photoUrls, setPhotoUrls] = useState({})
  const [loading, setLoading] = useState(false)

  const canEdit = user.roles?.some(r =>
    ['admin', 'technician'].includes(r.name)
  )
  const isAdmin = user.roles?.some(r => r.name === 'admin')
  const student = form.requester_type === 'student'

  const load = async () => {
    try {
      const data = await api('/repairs')
      setRows(data)
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Load protected repair photos using the authenticated API.
  useEffect(() => {
    let active = true
    const objectUrls = []

    async function loadPhotos() {
      const tickets = rows.filter(t => t.image_path)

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
        setPhotoUrls(previous => ({
          ...previous,
          ...Object.fromEntries(results),
        }))
      } else {
        objectUrls.forEach(url => URL.revokeObjectURL(url))
      }
    }

    loadPhotos()

    return () => {
      active = false
      objectUrls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [rows])

  function reset() {
    setForm(empty)
    setId(null)
    setPhoto(null)
    setPreview('')
  }

  function edit(ticket) {
    setId(ticket.id)

    setForm(
      Object.fromEntries(
        Object.keys(empty).map(key => [key, ticket[key] ?? ''])
      )
    )

    setPhoto(null)
    setPreview(photoUrls[ticket.id] || '')
    window.scrollTo(0, 0)
  }

  function choosePhoto(file) {
    setError('')

    if (!file) {
      setPhoto(null)
      setPreview(id ? photoUrls[id] || '' : '')
      return
    }

    const allowed = ['image/jpeg', 'image/png', 'image/webp']

    if (!allowed.includes(file.type)) {
      setError('Please select JPG, PNG or WEBP image.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image size must not exceed 5MB.')
      return
    }

    setPhoto(file)
    setPreview(URL.createObjectURL(file))
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const body = new FormData()

      Object.entries(form).forEach(([key, value]) => {
        body.append(key, value || '')
      })

      if (photo) {
        body.append('photo', photo)
      }

      if (id) {
        body.append('_method', 'PUT')
      }

      await api(id ? `/repairs/${id}` : '/repairs', {
        method: 'POST',
        body,
      })

      reset()
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function send(path, method) {
    setError('')

    try {
      await api(path, { method })
      await load()
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }

  const input = (name, label, type = 'text', required = false) => (
    <div className="col-md-3">
      <label className="form-label small mb-1">{tr(label)}</label>
      <input
        className="form-control"
        type={type}
        required={required}
        value={form[name]}
        onChange={e =>
          setForm({ ...form, [name]: e.target.value })
        }
      />
    </div>
  )

  const select = (name, label, options) => (
    <div className="col-md-3">
      <label className="form-label small mb-1">{tr(label)}</label>
      <select
        className="form-select"
        required
        value={form[name]}
        onChange={e =>
          setForm({ ...form, [name]: e.target.value })
        }
      >
        <option value="" disabled>-</option>
        {options.map(option => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  )

  const shown = rows.filter(ticket =>
    Object.values(ticket)
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  return (
    <div className="repairs-page mt-4">
      <div className="repair-header">
        <h5 className="mb-0">{tr('Repair Tickets')}</h5>
        <span className="text-muted small">
          {shown.length} {tr('Tickets')}
        </span>
      </div>

      {error && (
        <div className="alert alert-danger">
          {error}
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={submit}
          className="repair-form row g-2"
        >
          {select('requester_type', 'Requester', [
            'staff',
            'lecturer',
            'student',
          ])}

          {input('requester_name', 'Name', 'text', true)}

          {student &&
            select('gender', 'Gender', ['male', 'female'])}

          {form.requester_type === 'staff' &&
            input('department', 'Department / Office')}

          {form.requester_type !== 'staff' &&
            input('faculty', 'Faculty', 'text', student)}

          {student &&
            input('academic_year', 'Academic year', 'text', true)}

          {input('room', 'Room')}

          {input('item_name', 'Item / Computer', 'text', true)}

          {input('issue', 'Issue', 'text', true)}

          {input(
            'received_at',
            student ? 'Date brought in' : 'Repair date',
            'date',
            true
          )}

          <div className="col-md-6">
            <label className="form-label small mb-1">
              {tr('Problem Photo')}
            </label>

            <input
              className="form-control"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e => choosePhoto(e.target.files?.[0])}
            />

            <small className="text-muted">
              JPG, PNG, WEBP · Maximum 5MB
            </small>

            {preview && (
              <div className="mt-2">
                <img
                  src={preview}
                  alt="Repair preview"
                  className="repair-photo-preview"
                />
              </div>
            )}
          </div>

          <div className="col-12 mt-3">
            <button
              className="btn btn-primary me-2"
              disabled={loading}
              type="submit"
            >
              {loading
                ? tr('Saving...')
                : tr(id ? 'Save' : 'Add ticket')}
            </button>

            {id && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={reset}
              >
                {tr('Cancel')}
              </button>
            )}
          </div>
        </form>
      )}

      <input
        className="form-control repair-search"
        placeholder={tr('Search')}
        value={search}
        onChange={e => setSearch(e.target.value)}
      />

      <div className="repair-table-wrap">
        <table className="table table-sm repair-table">
          <thead>
            <tr>
              {[
                '#',
                'Type',
                'Name',
                'Item',
                'Issue',
                'Photo',
                'Date in',
                'Status',
                'Returned',
                '',
              ].map(header => (
                <th key={header}>{tr(header)}</th>
              ))}
            </tr>
          </thead>

          <tbody>
            {shown.map(ticket => (
              <tr key={ticket.id}>
                <td>{ticket.id}</td>
                <td>{ticket.requester_type}</td>
                <td>{ticket.requester_name}</td>
                <td>{ticket.item_name}</td>
                <td>{ticket.issue}</td>

                <td>
                  {photoUrls[ticket.id] ? (
                    <a
                      href={photoUrls[ticket.id]}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img
                        src={photoUrls[ticket.id]}
                        alt="Repair"
                        className="repair-photo-thumb"
                      />
                    </a>
                  ) : (
                    '-'
                  )}
                </td>

                <td>{ticket.received_at}</td>

                <td>
                  <span
                    className={`repair-status ${
                      ticket.status === 'completed'
                        ? 'completed'
                        : 'pending'
                    }`}
                  >
                    {ticket.status}
                  </span>
                </td>

                <td>{ticket.returned_at || '-'}</td>

                <td>
                  <div className="repair-actions">
                    {canEdit && (
                      <button
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => edit(ticket)}
                      >
                        {tr('Edit')}
                      </button>
                    )}

                    {isAdmin && (
                      <button
                        className="btn btn-sm btn-outline-danger"
                        onClick={() =>
                          window.confirm('Delete this ticket?') &&
                          send(`/repairs/${ticket.id}`, 'DELETE')
                        }
                      >
                        {tr('Delete')}
                      </button>
                    )}

                    {canEdit && ticket.status === 'pending' && (
                      <button
                        className="btn btn-sm btn-outline-success"
                        onClick={() =>
                          send(
                            `/repairs/${ticket.id}/complete`,
                            'PATCH'
                          )
                        }
                      >
                        {tr('Complete')}
                      </button>
                    )}

                    {canEdit &&
                      ticket.status === 'completed' &&
                      !ticket.returned_at &&
                      ticket.requester_type === 'student' && (
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() =>
                            send(
                              `/repairs/${ticket.id}/return`,
                              'PATCH'
                            )
                          }
                        >
                          {tr('Returned')}
                        </button>
                      )}
                  </div>
                </td>
              </tr>
            ))}

            {shown.length === 0 && (
              <tr>
                <td colSpan="10" className="text-center text-muted py-4">
                  {tr('No repair tickets found')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
