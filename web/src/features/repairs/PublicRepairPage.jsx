
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

const initialForm = {
  requester_type: 'student',
  requester_name: '',
  gender: '',
  faculty: '',
  department: '',
  academic_year: '',
  room: '',
  item_name: '',
  issue: '',
}

export default function PublicRepairPage() {
  const [form, setForm] = useState(initialForm)
  const [faculties, setFaculties] = useState([])
  const [offices, setOffices] = useState([])
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(null)

  useEffect(() => {
    let active = true

    api('/public/repairs/options')
      .then(data => {
        if (!active) return
        setFaculties(data.faculties || [])
        setOffices(data.offices || [])
      })
      .catch(() => {
        if (active) setError('មិនអាចទាញយក Faculty និង Office បានទេ។ សូមព្យាយាមម្ដងទៀត។')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!photo) {
      setPreview('')
      return
    }

    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  function changeType(type) {
    setForm(current => ({
      ...current,
      requester_type: type,
      gender: '',
      faculty: '',
      department: '',
      academic_year: '',
    }))
    setError('')
  }

  function update(field, value) {
    setForm(current => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess(null)

    if (form.requester_type === 'student' && !form.gender) {
      setError('សូមជ្រើសរើសភេទ។')
      return
    }

    if (form.requester_type === 'student' && !form.academic_year.trim()) {
      setError('សូមបញ្ចូលឆ្នាំសិក្សា។')
      return
    }

    const data = new FormData()

    Object.entries(form).forEach(([key, value]) => {
      if (value !== '') data.append(key, value)
    })

    if (photo) data.append('photo', photo)

    setSending(true)

    try {
      const result = await api('/public/repairs', {
        method: 'POST',
        body: data,
      })

      setSuccess(result)
      setForm(initialForm)
      setPhoto(null)
    } catch (err) {
      const message =
        err?.data?.message ||
        err?.message ||
        'មិនអាចផ្ញើសំណើបានទេ។ សូមព្យាយាមម្ដងទៀត។'

      setError(message)
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return <div className="container py-5 text-center">កំពុងផ្ទុកទិន្នន័យ...</div>
  }

  return (
    <div className="container py-4" style={{ maxWidth: 760 }}>
      <div className="card border-0 shadow-sm">
        <div className="card-body p-3 p-md-4">
          <div className="text-center mb-4">
            <h3 className="fw-bold mb-2">សំណើសុំជួសជុលសម្ភារៈ</h3>
            <p className="text-muted mb-0">
              Repair Request Form
            </p>
            <p className="small text-muted mt-2">
              សូមបំពេញព័ត៌មានខាងក្រោមឱ្យបានត្រឹមត្រូវ។
            </p>
          </div>

          {success ? (
            <div className="text-center py-4">
              <div className="text-success mb-3">
                <i className="bi bi-check-circle-fill" style={{ fontSize: 52 }} />
              </div>
              <h4 className="fw-bold text-success">ផ្ញើសំណើបានជោគជ័យ!</h4>
              <p className="mb-2">សំណើរបស់អ្នកត្រូវបានទទួលរួចរាល់។</p>
              <p className="text-muted">
                លេខសំណើ៖ <strong>#{success.ticket_id}</strong>
              </p>
              <button
                className="btn btn-primary mt-2"
                onClick={() => setSuccess(null)}
              >
                បង្កើតសំណើថ្មី
              </button>
            </div>
          ) : (
            <form onSubmit={submit}>
              {error && (
                <div className="alert alert-danger" role="alert">
                  {error}
                </div>
              )}

              <div className="mb-3">
                <label className="form-label fw-semibold">ប្រភេទអ្នកស្នើសុំ *</label>
                <div className="row g-2">
                  {[
                    ['student', 'និស្សិត'],
                    ['lecturer', 'សាស្ត្រាចារ្យ'],
                    ['staff', 'បុគ្គលិក'],
                  ].map(([value, label]) => (
                    <div className="col-4" key={value}>
                      <button
                        type="button"
                        className={`btn w-100 ${
                          form.requester_type === value
                            ? 'btn-primary'
                            : 'btn-outline-primary'
                        }`}
                        onClick={() => changeType(value)}
                      >
                        {label}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">ឈ្មោះអ្នកស្នើសុំ *</label>
                <input
                  className="form-control"
                  value={form.requester_name}
                  onChange={e => update('requester_name', e.target.value)}
                  maxLength={255}
                  required
                />
              </div>

              {form.requester_type === 'student' && (
                <>
                  <div className="mb-3">
                    <label className="form-label fw-semibold">ភេទ *</label>
                    <select
                      className="form-select"
                      value={form.gender}
                      onChange={e => update('gender', e.target.value)}
                      required
                    >
                      <option value="">-- ជ្រើសរើសភេទ --</option>
                      <option value="male">ប្រុស</option>
                      <option value="female">ស្រី</option>
                    </select>
                  </div>

                  <div className="mb-3">
                    <label className="form-label fw-semibold">ឆ្នាំសិក្សា *</label>
                    <input
                      className="form-control"
                      value={form.academic_year}
                      onChange={e => update('academic_year', e.target.value)}
                      placeholder="ឧ. ឆ្នាំទី១"
                      maxLength={50}
                      required
                    />
                  </div>
                </>
              )}

              {form.requester_type === 'student' || form.requester_type === 'lecturer' ? (
                <div className="mb-3">
                  <label className="form-label fw-semibold">មហាវិទ្យាល័យ (Faculty) *</label>
                  <select
                    className="form-select"
                    value={form.faculty}
                    onChange={e => update('faculty', e.target.value)}
                    required
                  >
                    <option value="">-- ជ្រើសរើស Faculty --</option>
                    {faculties.map(item => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="mb-3">
                  <label className="form-label fw-semibold">ការិយាល័យ (Office) *</label>
                  <select
                    className="form-select"
                    value={form.department}
                    onChange={e => update('department', e.target.value)}
                    required
                  >
                    <option value="">-- ជ្រើសរើស Office --</option>
                    {offices.map(item => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="mb-3">
                <label className="form-label fw-semibold">បន្ទប់ / ទីតាំង</label>
                <input
                  className="form-control"
                  value={form.room}
                  onChange={e => update('room', e.target.value)}
                  placeholder="ឧ. បន្ទប់ A203"
                  maxLength={100}
                />
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">ឈ្មោះសម្ភារៈដែលខូច *</label>
                <input
                  className="form-control"
                  value={form.item_name}
                  onChange={e => update('item_name', e.target.value)}
                  placeholder="ឧ. Computer, Printer, Projector..."
                  maxLength={255}
                  required
                />
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">ពិពណ៌នាបញ្ហា *</label>
                <textarea
                  className="form-control"
                  rows={4}
                  value={form.issue}
                  onChange={e => update('issue', e.target.value)}
                  placeholder="សូមរៀបរាប់អំពីបញ្ហាដែលកើតឡើង..."
                  maxLength={5000}
                  required
                />
              </div>

              <div className="mb-4">
                <label className="form-label fw-semibold">រូបភាព (មិនចាំបាច់)</label>
                <input
                  className="form-control"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={e => setPhoto(e.target.files?.[0] || null)}
                />
                <div className="form-text">អនុញ្ញាត JPG, PNG, WEBP ទំហំអតិបរមា 5MB។</div>
                {preview && (
                  <img
                    src={preview}
                    alt="Repair preview"
                    className="img-thumbnail mt-2"
                    style={{ maxHeight: 220, maxWidth: '100%' }}
                  />
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary w-100 py-2"
                disabled={sending}
              >
                {sending ? 'កំពុងផ្ញើ...' : 'ផ្ញើសំណើជួសជុល'}
              </button>
            </form>
          )}
        </div>
      </div>
      <p className="text-center text-muted small mt-3">
        MSM · Repair Request
      </p>
    </div>
  )
}
