
import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { api } from '../../shared/api/client'

export default function RepairAdminPage() {
  const [faculties, setFaculties] = useState([])
  const [offices, setOffices] = useState([])
  const [newFaculty, setNewFaculty] = useState('')
  const [newOffice, setNewOffice] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const publicUrl = 'https://itf-full-stack-project.vercel.app/#/repair-request'

  useEffect(() => {
    api('/public/repairs/options')
      .then(data => {
        setFaculties(data.faculties || [])
        setOffices(data.offices || [])
      })
      .catch(err => {
        setError(err?.message || 'មិនអាចទាញយកទិន្នន័យបានទេ។')
      })
      .finally(() => setLoading(false))
  }, [])

  function addFaculty() {
    const value = newFaculty.trim()
    if (!value) return
    if (faculties.some(item => item.toLowerCase() === value.toLowerCase())) {
      setError('Faculty នេះមានរួចហើយ។')
      return
    }
    setFaculties(current => [...current, value])
    setNewFaculty('')
    setError('')
    setMessage('')
  }

  function addOffice() {
    const value = newOffice.trim()
    if (!value) return
    if (offices.some(item => item.toLowerCase() === value.toLowerCase())) {
      setError('Office នេះមានរួចហើយ។')
      return
    }
    setOffices(current => [...current, value])
    setNewOffice('')
    setError('')
    setMessage('')
  }

 async function saveOptions() {
  setSaving(true)
  setError('')
  setMessage('')

  try {
    await api('/repairs/options', {
      method: 'PUT',
      body: JSON.stringify({
        faculties,
        offices,
      }),
    })

    setMessage('រក្សាទុក Faculty និង Office បានជោគជ័យ។')
  } catch (err) {
    setError(err?.message || 'រក្សាទុកមិនបានជោគជ័យទេ។')
  } finally {
    setSaving(false)
  }
}

  function downloadQr() {
    const svg = document.querySelector('#repair-qr svg')
    if (!svg) return

    const source = new XMLSerializer().serializeToString(svg)
    const blob = new Blob(
      ['<?xml version="1.0" standalone="no"?>\r\n', source],
      { type: 'image/svg+xml;charset=utf-8' }
    )
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'MSM-Repair-Request-QR.svg'
    link.click()
    URL.revokeObjectURL(url)
  }

  function printQr() {
    window.print()
  }

  if (loading) {
    return <div className="container py-5 text-center">កំពុងផ្ទុក...</div>
  }

  return (
    <div className="container-fluid py-4 repair-admin-page">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 no-print">
        <div>
          <h3 className="fw-bold mb-1">Repair QR & Settings</h3>
          <p className="text-muted mb-0">គ្រប់គ្រង Faculty, Office និង QR Code</p>
        </div>
        <button
          className="btn btn-outline-secondary"
          onClick={() => { window.location.hash = '#/dashboard' }}
        >
          <i className="bi bi-arrow-left me-1" /> ត្រឡប់ទៅ Dashboard
        </button>
      </div>

      {error && <div className="alert alert-danger no-print">{error}</div>}
      {message && <div className="alert alert-success no-print">{message}</div>}

      <div className="row g-4">
        <div className="col-12 col-xl-7 no-print">
          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body p-3 p-md-4">
              <h5 className="fw-bold mb-3">គ្រប់គ្រង Faculty</h5>

              <div className="input-group mb-3">
                <input
                  className="form-control"
                  value={newFaculty}
                  onChange={e => setNewFaculty(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addFaculty()}
                  placeholder="បញ្ចូល Faculty ថ្មី ឧ. FET"
                  maxLength={100}
                />
                <button className="btn btn-primary" onClick={addFaculty}>
                  <i className="bi bi-plus-lg me-1" /> Add
                </button>
              </div>

              <div className="d-flex flex-wrap gap-2">
                {faculties.map(item => (
                  <span key={item} className="badge text-bg-light border p-2 fs-6">
                    {item}
                    <button
                      type="button"
                      className="btn-close ms-2"
                      style={{ fontSize: 10 }}
                      aria-label={`Remove ${item}`}
                      onClick={() => setFaculties(current => current.filter(x => x !== item))}
                    />
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body p-3 p-md-4">
              <h5 className="fw-bold mb-3">គ្រប់គ្រង Office</h5>

              <div className="input-group mb-3">
                <input
                  className="form-control"
                  value={newOffice}
                  onChange={e => setNewOffice(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addOffice()}
                  placeholder="បញ្ចូល Office ថ្មី"
                  maxLength={100}
                />
                <button className="btn btn-primary" onClick={addOffice}>
                  <i className="bi bi-plus-lg me-1" /> Add
                </button>
              </div>

              <div className="d-flex flex-wrap gap-2">
                {offices.map(item => (
                  <span key={item} className="badge text-bg-light border p-2 fs-6">
                    {item}
                    <button
                      type="button"
                      className="btn-close ms-2"
                      style={{ fontSize: 10 }}
                      aria-label={`Remove ${item}`}
                      onClick={() => setOffices(current => current.filter(x => x !== item))}
                    />
                  </span>
                ))}
              </div>
            </div>
          </div>

          <button
            className="btn btn-success"
            onClick={saveOptions}
            disabled={saving || faculties.length === 0 || offices.length === 0}
          >
            <i className="bi bi-save me-2" />
            {saving ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក Faculty និង Office'}
          </button>
        </div>

        <div className="col-12 col-xl-5">
          <div className="card border-0 shadow-sm">
            <div className="card-body p-4 text-center">
              <h5 className="fw-bold mb-2">Public Repair Request QR</h5>
              <p className="text-muted small">
                ស្កេន QR Code ដើម្បីបើកទម្រង់ស្នើសុំជួសជុល
              </p>

              <div id="repair-qr" className="d-inline-block bg-white p-3 border rounded">
                <QRCodeSVG
                  value={publicUrl}
                  size={240}
                  level="H"
                  includeMargin
                />
              </div>

              <div className="small text-break text-muted mt-3">{publicUrl}</div>

              <div className="d-flex flex-wrap justify-content-center gap-2 mt-3 no-print">
                <button className="btn btn-primary" onClick={downloadQr}>
                  <i className="bi bi-download me-1" /> Download QR
                </button>
                <button className="btn btn-outline-primary" onClick={printQr}>
                  <i className="bi bi-printer me-1" /> Print QR
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #repair-qr, #repair-qr * { visibility: visible !important; }
          #repair-qr {
            position: absolute;
            left: 50%;
            top: 80px;
            transform: translateX(-50%);
            border: 0 !important;
          }
        }
      `}
      </style>
    </div>
  )
}
