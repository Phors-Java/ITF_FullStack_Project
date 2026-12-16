import { useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { branding, loadBranding } from '../../shared/theme/branding'

const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]

export default function FooterForm() {
  const [text, setText] = useState(branding.footer_text || '')
  const [enabled, setEnabled] = useState(branding.footer_enabled !== '0')
  const [speed, setSpeed] = useState(branding.footer_speed || 'normal')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      await api('/footer', { method: 'POST', body: JSON.stringify({ text, enabled, speed }) })
      await loadBranding()
      setMessage(tr('Footer saved'))
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4" style={{ maxWidth: 520 }}>
      <h5>{tr('Footer')}</h5>
      {message && <div className="alert alert-info">{message}</div>}
      <label className="form-check mb-2">
        <input className="form-check-input" type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
        <span className="form-check-label">{tr('Show footer')}</span>
      </label>
      <label className="d-block mb-1">{tr('Footer text')}</label>
      <textarea className="form-control" rows="3" maxLength="300" value={text} onChange={e => setText(e.target.value)} />
      <div className="d-flex justify-content-between small text-muted mb-3">
        <span>{tr('Leave empty to hide the footer')}</span><span>{text.length}/300</span>
      </div>
      <label className="d-block mb-3">{tr('Scroll speed')}
        <select className="form-select" value={speed} onChange={e => setSpeed(e.target.value)}>
          {SPEEDS.map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
        </select>
      </label>
      <button className="btn btn-primary" disabled={busy}>{tr('Save footer')}</button>
    </form>
  )
}