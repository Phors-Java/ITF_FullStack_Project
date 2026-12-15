import { useState } from 'react'
import { api } from '../../shared/api/client'
import { branding, loadBranding } from '../../shared/theme/branding'

export default function BrandingForm() {
  const [form, setForm] = useState({ ...branding, logo: '' })
  const [message, setMessage] = useState('')
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }))

  function pickLogo(e) {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 1000000) return setMessage('Logo must be under 1 MB')
    const reader = new FileReader()
    reader.onload = () => set('logo', reader.result)
    reader.readAsDataURL(file)
  }

  async function submit(e) {
    e.preventDefault()
    try {
      await api('/branding', { method: 'POST', body: JSON.stringify({ ...form, gradient: form.gradient === '1' }) })
      await loadBranding()
      setMessage('Saved')
    } catch (err) {
      setMessage(err.message)
    }
  }

  const select = (key, label, options) => (
    <label className="d-block mb-2">{label}
      <select className="form-select" value={form[key]} onChange={e => set(key, e.target.value)}>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </label>
  )

  return (
    <form onSubmit={submit} className="mt-4" style={{ maxWidth: 420 }}>
      <h5>System appearance</h5>
      {message && <div className="alert alert-info">{message}</div>}
      <label className="d-block mb-2">System name
        <input className="form-control" required maxLength="60" value={form.name} onChange={e => set('name', e.target.value)} />
      </label>
      <label className="d-block mb-2">Logo (PNG or JPG)
        <input className="form-control" type="file" accept="image/png,image/jpeg" onChange={pickLogo} />
      </label>
      <label className="d-block mb-2">Theme color
        <input className="form-control form-control-color" type="color" value={form.color} onChange={e => set('color', e.target.value)} />
      </label>
      {select('khmer_font', 'Khmer font', ['Siemreap', 'Battambang', 'Kantumruy Pro', 'Noto Sans Khmer'])}
      {select('latin_font', 'Latin font', ['Segoe UI', 'Arial', 'Times New Roman'])}
      <label className="form-check mb-3">
        <input className="form-check-input" type="checkbox" checked={form.gradient === '1'} onChange={e => set('gradient', e.target.checked ? '1' : '0')} />
        <span className="form-check-label">Gradient background</span>
      </label>
      <button className="btn btn-primary">Save appearance</button>
    </form>
  )
}