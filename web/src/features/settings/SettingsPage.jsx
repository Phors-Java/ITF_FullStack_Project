import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../shared/api/client'
import { when } from '../../shared/format'
import { tr, lang, switchLang } from '../../shared/i18n'
import { branding, loadBranding } from '../../shared/theme/branding'
import { currentTheme, setTheme } from '../../shared/theme/mode'

const FONTS_KM = ['Siemreap', 'Battambang', 'Kantumruy Pro', 'Noto Sans Khmer']
const FONTS_LATIN = ['Segoe UI', 'Arial', 'Times New Roman']
const PRESETS = ['#0d6efd', '#6366f1', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#059669', '#0891b2']
const DEFAULTS = { name: 'Campus IT', color: '#0d6efd', khmer_font: 'Siemreap', latin_font: 'Segoe UI', gradient: '0', logo: '' }
const HEX = /^#[0-9a-fA-F]{6}$/
const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]
const PIXELS_PER_SECOND = { slow: 45, normal: 80, fast: 130 }
const UNIT_KEYS = ['it_office', 'it_faculty']
const UNIT_NAME = { it_office: 'IT Technical Office', it_faculty: 'Faculty of IT' }
const BRAND = 'linear-gradient(135deg, var(--brand), #7c3aed)'

function Section({ icon, title, tone, adminOnly, className = 'col-lg-6', children }) {
  return (
    <div className={className}>
      <div className={`card panel-card ${tone} h-100`}>
        <div className="card-body">
          <div className="d-flex align-items-center gap-2 mb-3">
            <span className="rounded-3 d-inline-flex align-items-center justify-content-center text-white flex-shrink-0" style={{ width: 36, height: 36, background: BRAND }}><i className={`bi bi-${icon}`} /></span>
            <h6 className="mb-0 me-auto">{tr(title)}</h6>
            {adminOnly && <span className="badge text-bg-warning"><i className="bi bi-shield-lock" /> {tr('Admin only')}</span>}
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}

const Note = ({ note }) => (note ? <div className={`alert alert-${note.type} py-2`}>{note.text}</div> : null)

function PasswordInput({ value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false)
  return (
    <div className="input-group mb-2">
      <input className="form-control" type={show ? 'text' : 'password'} required value={value} placeholder={placeholder} autoComplete={autoComplete} onChange={e => onChange(e.target.value)} />
      <button type="button" className="btn btn-outline-secondary" onClick={() => setShow(!show)} aria-label={tr(show ? 'Hide password' : 'Show password')}><i className={`bi bi-${show ? 'eye-slash' : 'eye'}`} /></button>
    </div>
  )
}

const strength = p => {
  let s = 0
  if (p.length >= 8) s += 1
  if (p.length >= 12) s += 1
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s += 1
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s += 1
  return s
}
const STRENGTH = [['Too short', 'danger'], ['Weak', 'danger'], ['Fair', 'warning'], ['Good', 'info'], ['Strong', 'success']]

function device(ua = '') {
  const browser = ua.includes('Edg/') ? 'Edge' : ua.includes('OPR/') ? 'Opera' : ua.includes('Firefox/') ? 'Firefox' : ua.includes('Chrome/') ? 'Chrome' : ua.includes('Safari/') ? 'Safari' : ''
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  return [browser, os].filter(Boolean).join(' / ') || '-'
}

/* ---------- Account ---------- */

function PreferencesCard() {
  const [dark, setDark] = useState(currentTheme() === 'dark')
  useEffect(() => {
    const sync = () => setDark(currentTheme() === 'dark')
    window.addEventListener('themechange', sync)
    return () => window.removeEventListener('themechange', sync)
  }, [])
  return (
    <Section icon="sliders" title="Preferences" tone="p1">
      <div className="form-check form-switch fs-5 mb-3">
        <input className="form-check-input" type="checkbox" role="switch" id="dark-switch" checked={dark} onChange={e => { setTheme(e.target.checked ? 'dark' : 'light'); setDark(e.target.checked) }} />
        <label className="form-check-label" htmlFor="dark-switch"><i className={`bi bi-${dark ? 'moon-stars' : 'sun'} me-1`} />{tr('Dark mode')}</label>
      </div>
      <div className="small text-muted mb-1">{tr('Language')}</div>
      <div className="btn-group">
        {[['km', '\u1781\u17D2\u1798\u17C2\u179A'], ['en', 'English']].map(([code, label]) => (
          <button key={code} className="btn btn-outline-secondary" style={lang === code ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}} onClick={() => lang !== code && switchLang()}>{label}</button>
        ))}
      </div>
    </Section>
  )
}

function PasswordCard() {
  const empty = { current_password: '', password: '', password_confirmation: '' }
  const [f, setF] = useState(empty)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const score = strength(f.password)
  const [label, tone] = STRENGTH[score]
  const mismatch = f.password_confirmation !== '' && f.password !== f.password_confirmation
  const ready = f.current_password && f.password.length >= 8 && f.password === f.password_confirmation && f.password !== f.current_password

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      await api('/password', { method: 'PATCH', body: JSON.stringify(f) })
      setNote({ type: 'success', text: tr('Password changed') })
      setF(empty)
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section icon="key" title="Change password" tone="p2">
      <form onSubmit={submit}>
        <Note note={note} />
        <PasswordInput value={f.current_password} onChange={v => set('current_password', v)} placeholder={tr('Current password')} autoComplete="current-password" />
        <PasswordInput value={f.password} onChange={v => set('password', v)} placeholder={tr('New password (min 8)')} autoComplete="new-password" />
        {f.password && (
          <div className="mb-2">
            <div className="progress" style={{ height: 6 }}><div className={`progress-bar bg-${tone}`} style={{ width: `${(score / 4) * 100}%` }} /></div>
            <div className={`small text-${tone}`}>{tr(label)}</div>
          </div>
        )}
        <PasswordInput value={f.password_confirmation} onChange={v => set('password_confirmation', v)} placeholder={tr('Confirm new password')} autoComplete="new-password" />
        {mismatch && <div className="small text-danger mb-2">{tr('Passwords do not match')}</div>}
        <button className="btn btn-primary" disabled={busy || !ready}>{tr('Change password')}</button>
      </form>
    </Section>
  )
}

function SessionsCard() {
  const [data, setData] = useState(null)
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api('/sessions').then(setData).catch(e => setNote({ type: 'danger', text: e.message })), [])
  useEffect(() => { load() }, [load])

  async function run(work, done) {
    setBusy(true)
    setNote(null)
    try {
      const res = await work()
      setNote({ type: 'success', text: done(res) })
      await load()
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  const others = data ? data.tokens.filter(t => !t.current).length : 0

  return (
    <Section icon="laptop" title="Signed-in devices" tone="p3" className="col-12">
      <Note note={note} />
      {!data ? <div className="text-center"><div className="spinner-border spinner-border-sm" /></div> : (
        <div className="row g-3">
          <div className="col-lg-7">
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-2">
                <thead><tr><th>{tr('Signed in')}</th><th>{tr('Last used')}</th><th>{tr('Expires')}</th><th></th></tr></thead>
                <tbody>
                  {data.tokens.map(t => (
                    <tr key={t.id}>
                      <td className="text-nowrap">{when(t.created_at)}</td>
                      <td className="text-nowrap">{t.last_used_at ? when(t.last_used_at) : '-'}</td>
                      <td className="text-nowrap">{t.expires_at ? when(t.expires_at) : '-'}</td>
                      <td className="text-end text-nowrap">
                        {t.current
                          ? <span className="badge text-bg-success">{tr('This device')}</span>
                          : <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => window.confirm(tr('Sign out this device?')) && run(() => api(`/sessions/${t.id}`, { method: 'DELETE' }), () => tr('Device signed out'))}>{tr('Sign out')}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn btn-outline-danger btn-sm" disabled={busy || others === 0} onClick={() => window.confirm(tr('Sign out of all other devices?')) && run(() => api('/sessions/revoke-others', { method: 'POST' }), r => `${tr('Devices signed out')}: ${r.revoked}`)}>
              <i className="bi bi-box-arrow-right" /> {tr('Sign out of all other devices')} ({others})
            </button>
          </div>
          <div className="col-lg-5">
            <div className="small text-muted mb-1">{tr('Recent sign-ins')}</div>
            {data.logins.length === 0 ? <div className="text-muted small">{tr('No data')}</div> : data.logins.map((l, i) => (
              <div className="small border-bottom py-1" key={i}>
                <div>{when(l.created_at)}</div>
                <div className="text-muted">{device(l.user_agent)} &middot; {l.ip || '-'}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  )
}

/* ---------- Appearance ---------- */

function BrandPreview({ form, logo, footer }) {
  return (
    <div className="border rounded-3 overflow-hidden" style={{ fontFamily: `'${form.latin_font}', '${form.khmer_font}', sans-serif` }}>
      <div className="d-flex" style={{ minHeight: 210 }}>
        <div className="p-2 flex-shrink-0" style={{ width: 110, background: 'var(--bs-tertiary-bg)', borderRight: '1px solid var(--bs-border-color)' }}>
          <div className="d-flex align-items-center gap-1 mb-2" style={{ minHeight: 22 }}>
            {logo ? <img src={logo} alt="" style={{ height: 22, maxWidth: 28, objectFit: 'contain' }} /> : <span className="rounded flex-shrink-0" style={{ width: 16, height: 16, background: form.color }} />}
            <small className="fw-bold text-truncate">{form.name || '-'}</small>
          </div>
          {['Dashboard', 'Repairs', 'Reports'].map((x, i) => (
            <div key={x} className="rounded small px-2 py-1 mb-1 text-truncate" style={i === 0 ? { background: form.color, color: '#fff' } : {}}>{tr(x)}</div>
          ))}
        </div>
        <div className="flex-grow-1 p-2" style={form.gradient === '1' ? { backgroundImage: `linear-gradient(180deg, ${form.color}40, transparent 140px)` } : {}}>
          <div className="small fw-semibold mb-2">{tr('Dashboard')}</div>
          <div className="d-flex gap-2 mb-2">
            <div className="rounded-3 flex-fill" style={{ height: 46, background: `linear-gradient(135deg, ${form.color}, #7c3aed)` }} />
            <div className="rounded-3 flex-fill" style={{ height: 46, background: 'linear-gradient(135deg, #059669, #34d399)' }} />
          </div>
          <div className="rounded-3 border mb-2" style={{ height: 40 }} />
          <span className="btn btn-sm text-white" style={{ background: form.color, borderColor: form.color }}>{tr('Save')}</span>
        </div>
      </div>
      <div className="small text-white px-2 py-1 text-truncate" style={{ background: `linear-gradient(90deg, ${form.color}, #4c1d95)` }}>{footer || '\u00a0'}</div>
    </div>
  )
}

function AppearanceTab() {
  const [form, setForm] = useState({ ...DEFAULTS, ...branding })
  const [hex, setHex] = useState(form.color)
  const [pending, setPending] = useState('')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }))
  const logo = pending || branding.logo || ''

  useEffect(() => {
    const link = document.getElementById('preview-font') || document.head.appendChild(Object.assign(document.createElement('link'), { id: 'preview-font', rel: 'stylesheet' }))
    link.href = `https://fonts.googleapis.com/css2?family=${form.khmer_font.replaceAll(' ', '+')}&display=swap`
  }, [form.khmer_font])

  const pickColor = c => { set('color', c); setHex(c) }
  const typeHex = v => { setHex(v); if (HEX.test(v)) set('color', v) }

  function pickLogo(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) return setNote({ type: 'danger', text: tr('Use a PNG or JPG image') })
    if (file.size > 1000000) return setNote({ type: 'danger', text: tr('Logo must be under 1 MB') })
    const reader = new FileReader()
    reader.onload = () => { setPending(reader.result); setNote(null) }
    reader.readAsDataURL(file)
  }

  async function removeLogo() {
    if (pending) return setPending('')
    if (!window.confirm(tr('Remove the logo?'))) return
    try {
      await api('/branding/logo', { method: 'DELETE' })
      branding.logo = ''
      await loadBranding()
      setNote({ type: 'success', text: tr('Logo removed') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    }
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      await api('/branding', { method: 'POST', body: JSON.stringify({ name: form.name, color: form.color, khmer_font: form.khmer_font, latin_font: form.latin_font, gradient: form.gradient === '1', logo: pending || null }) })
      await loadBranding()
      setPending('')
      setNote({ type: 'success', text: tr('Appearance saved') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  async function reset() {
    if (!window.confirm(tr('Reset the appearance to default?'))) return
    try {
      await api('/branding/reset', { method: 'POST' })
      Object.assign(branding, DEFAULTS)
      await loadBranding()
      setForm({ ...DEFAULTS })
      setHex(DEFAULTS.color)
      setPending('')
      setNote({ type: 'success', text: tr('Appearance reset') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    }
  }

  return (
    <div className="row g-3">
      <Section icon="palette" title="Appearance" tone="p5" adminOnly>
        <form onSubmit={save}>
          <Note note={note} />
          <label className="form-label small mb-1">{tr('System name')}</label>
          <input className="form-control mb-3" required maxLength="60" value={form.name} onChange={e => set('name', e.target.value)} />

          <label className="form-label small mb-1">{tr('Logo')}</label>
          <div className="d-flex align-items-center gap-3 mb-3">
            <div className="rounded-3 border d-flex align-items-center justify-content-center bg-body-tertiary" style={{ width: 72, height: 72, overflow: 'hidden' }}>
              {logo ? <img src={logo} alt="" style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <i className="bi bi-image fs-3 text-muted" />}
            </div>
            <div>
              <label className="btn btn-sm btn-outline-primary mb-1"><i className="bi bi-upload" /> {tr('Choose image')}<input type="file" accept="image/png,image/jpeg" hidden onChange={pickLogo} /></label>
              {logo && <div><button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={removeLogo}>{tr('Remove logo')}</button></div>}
              <div className="form-text">{tr('PNG or JPG, under 1 MB')}</div>
            </div>
          </div>

          <label className="form-label small mb-1">{tr('Theme color')}</label>
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            {PRESETS.map(c => (
              <button type="button" key={c} aria-label={c} className="rounded-circle border-0" onClick={() => pickColor(c)}
                style={{ width: 28, height: 28, background: c, outline: form.color.toLowerCase() === c ? '3px solid var(--bs-body-color)' : 'none', outlineOffset: 2 }} />
            ))}
            <input className="form-control form-control-color" type="color" aria-label={tr('Theme color')} value={form.color} onChange={e => pickColor(e.target.value)} />
            <input className={`form-control ${HEX.test(hex) ? '' : 'is-invalid'}`} style={{ width: 110 }} maxLength="7" value={hex} onChange={e => typeHex(e.target.value)} />
          </div>

          <div className="row g-2 mb-3">
            <div className="col-md-6">
              <label className="form-label small mb-1">{tr('Khmer font')}</label>
              <select className="form-select" value={form.khmer_font} onChange={e => set('khmer_font', e.target.value)}>{FONTS_KM.map(f => <option key={f}>{f}</option>)}</select>
            </div>
            <div className="col-md-6">
              <label className="form-label small mb-1">{tr('Latin font')}</label>
              <select className="form-select" value={form.latin_font} onChange={e => set('latin_font', e.target.value)}>{FONTS_LATIN.map(f => <option key={f}>{f}</option>)}</select>
            </div>
          </div>

          <div className="form-check form-switch mb-3">
            <input className="form-check-input" type="checkbox" role="switch" id="gradient-switch" checked={form.gradient === '1'} onChange={e => set('gradient', e.target.checked ? '1' : '0')} />
            <label className="form-check-label" htmlFor="gradient-switch">{tr('Gradient background')}</label>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || !HEX.test(hex)}><i className="bi bi-save" /> {tr('Save appearance')}</button>
            <button type="button" className="btn btn-outline-secondary" onClick={reset}><i className="bi bi-arrow-counterclockwise" /> {tr('Reset to default')}</button>
          </div>
        </form>
      </Section>

      <Section icon="eye" title="Live preview" tone="p4">
        <BrandPreview form={form} logo={logo} footer={branding.footer_enabled !== '0' ? branding.footer_text : ''} />
        <div className="form-text mt-2">{tr('The preview changes as you edit. Nothing is applied until you save.')}</div>
      </Section>
    </div>
  )
}

/* ---------- Footer ---------- */

function FooterTab() {
  const [text, setText] = useState(branding.footer_text || '')
  const [enabled, setEnabled] = useState(branding.footer_enabled !== '0')
  const [speed, setSpeed] = useState(branding.footer_speed || 'normal')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(30)
  const first = useRef(null)
  const shown = text.trim()

  useEffect(() => {
    if (first.current) setSeconds(Math.max(8, first.current.offsetWidth / PIXELS_PER_SECOND[speed]))
  }, [text, speed, enabled])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      await api('/footer', { method: 'POST', body: JSON.stringify({ text, enabled, speed }) })
      await loadBranding()
      setNote({ type: 'success', text: tr('Footer saved') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="row g-3">
      <Section icon="card-text" title="Footer" tone="p3" adminOnly className="col-12">
        <div className="mb-3">
          <div className="small text-muted mb-1">{tr('Live preview')}</div>
          <div className="rounded-3 text-white overflow-hidden" style={{ background: 'linear-gradient(90deg, var(--brand), #4c1d95)', opacity: enabled && shown ? 1 : 0.45 }}>
            {enabled && shown ? (
              <div className="marquee">
                <div className="marquee-track" style={{ '--dur': `${seconds}s` }}>
                  <span className="marquee-item" ref={first}>{shown}</span>
                  <span className="marquee-item" aria-hidden="true">{shown}</span>
                </div>
              </div>
            ) : <div className="px-3 py-2 small">{tr('The footer is hidden')}</div>}
          </div>
        </div>
        <form onSubmit={save} style={{ maxWidth: 640 }}>
          <Note note={note} />
          <div className="form-check form-switch mb-3">
            <input className="form-check-input" type="checkbox" role="switch" id="footer-switch" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
            <label className="form-check-label" htmlFor="footer-switch">{tr('Show footer')}</label>
          </div>
          <label className="form-label small mb-1">{tr('Footer text')}</label>
          <textarea className="form-control" rows="3" maxLength="300" value={text} onChange={e => setText(e.target.value)} />
          <div className="d-flex justify-content-between small text-muted mb-2"><span>{tr('Leave empty to hide the footer')}</span><span>{text.length}/300</span></div>
          {text.includes('\\') && <div className="small text-warning mb-2"><i className="bi bi-exclamation-triangle" /> {tr('The text contains a backslash. Is it a typo?')}</div>}
          <div className="small text-muted mb-1">{tr('Scroll speed')}</div>
          <div className="btn-group mb-3">
            {SPEEDS.map(([value, label]) => (
              <button type="button" key={value} className="btn btn-outline-secondary" style={speed === value ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}} onClick={() => setSpeed(value)}>{tr(label)}</button>
            ))}
          </div>
          <div><button className="btn btn-primary" disabled={busy}><i className="bi bi-save" /> {tr('Save footer')}</button></div>
        </form>
      </Section>
    </div>
  )
}

/* ---------- Admin tools ---------- */

function ResetPasswordCard({ me }) {
  const [users, setUsers] = useState([])
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api('/users').then(setUsers).catch(e => setNote({ type: 'danger', text: e.message })) }, [])

  async function submit(e) {
    e.preventDefault()
    if (!window.confirm(tr('Reset this password? The user will be signed out everywhere.'))) return
    setBusy(true)
    setNote(null)
    try {
      await api(`/users/${id}/password`, { method: 'PATCH', body: JSON.stringify({ password }) })
      setNote({ type: 'success', text: tr('Password reset') })
      setPassword('')
      setId('')
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section icon="person-lock" title="Reset user password" tone="p6" adminOnly>
      <form onSubmit={submit}>
        <Note note={note} />
        <select className="form-select mb-2" required value={id} onChange={e => setId(e.target.value)}>
          <option value="" disabled>{tr('Select user')}</option>
          {users.filter(u => u.id !== me.id).map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
        </select>
        <PasswordInput value={password} onChange={setPassword} placeholder={tr('New password (min 8)')} autoComplete="new-password" />
        <button className="btn btn-warning" disabled={busy || !id || password.length < 8}>{tr('Reset')}</button>
      </form>
    </Section>
  )
}

function DefaultsCard() {
  const [all, setAll] = useState(null)
  const [unit, setUnit] = useState('it_office')
  const [f, setF] = useState({ manager_name: '', phone: '', signer_title: '', signer_name: '' })
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { api('/settings/report-defaults').then(setAll).catch(e => setNote({ type: 'danger', text: e.message })) }, [])
  useEffect(() => {
    const row = all?.[unit] || {}
    setF({ manager_name: row.manager_name || '', phone: row.phone || '', signer_title: row.signer_title || '', signer_name: row.signer_name || '' })
  }, [all, unit])
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      const saved = await api(`/settings/report-defaults/${unit}`, { method: 'PUT', body: JSON.stringify(f) })
      setAll(prev => ({ ...prev, [unit]: saved }))
      setNote({ type: 'success', text: tr('Defaults saved') })
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section icon="file-earmark-text" title="Report defaults" tone="p1" adminOnly>
      <div className="btn-group mb-3">
        {UNIT_KEYS.map(u => (
          <button type="button" key={u} className="btn btn-outline-secondary btn-sm" style={unit === u ? { background: 'var(--brand)', borderColor: 'var(--brand)', color: '#fff' } : {}} onClick={() => setUnit(u)}>{tr(UNIT_NAME[u])}</button>
        ))}
      </div>
      <form onSubmit={save}>
        <Note note={note} />
        <div className="row g-2">
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Manager')}</label><input className="form-control" maxLength="150" value={f.manager_name} onChange={e => set('manager_name', e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Phone')}</label><input className="form-control" maxLength="30" value={f.phone} onChange={e => set('phone', e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Signer title')}</label><textarea className="form-control" rows="2" maxLength="150" value={f.signer_title} onChange={e => set('signer_title', e.target.value)} /></div>
          <div className="col-md-6"><label className="form-label small mb-1">{tr('Signer name')}</label><input className="form-control" maxLength="150" value={f.signer_name} onChange={e => set('signer_name', e.target.value)} /></div>
        </div>
        <div className="form-text my-2">{tr('Used to fill each new monthly report.')}</div>
        <button className="btn btn-primary" disabled={busy || !all}>{tr('Save defaults')}</button>
      </form>
    </Section>
  )
}

function SystemCard() {
  const [s, setS] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => api('/system').then(r => { setS(r); setError('') }).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  const unsafe = s && s.debug && s.environment === 'production'
  const row = (label, value) => <tr key={label}><th className="fw-normal text-muted" style={{ width: '45%' }}>{tr(label)}</th><td>{value}</td></tr>

  return (
    <Section icon="hdd-stack" title="System information" tone="p4" adminOnly>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      {!s ? <div className="text-center"><div className="spinner-border spinner-border-sm" /></div> : (
        <>
          {unsafe && <div className="alert alert-danger py-2"><i className="bi bi-exclamation-octagon" /> {tr('Debug mode is ON in production. Set APP_DEBUG=false.')}</div>}
          <table className="table table-sm mb-2"><tbody>
            {row('Application', s.app)}
            {row('Environment', <span className={`badge text-bg-${s.environment === 'production' ? 'success' : 'secondary'}`}>{s.environment}</span>)}
            {row('Debug mode', <span className={`badge text-bg-${s.debug ? 'danger' : 'success'}`}>{s.debug ? 'ON' : 'OFF'}</span>)}
            {row('Database', <span className={`badge text-bg-${s.database ? 'success' : 'danger'}`}>{tr(s.database ? 'Connected' : 'Error')}</span>)}
            {row('Laravel', s.laravel)}
            {row('PHP', s.php)}
            {row('Server time', when(s.server_time))}
            {row('Free disk space', s.disk_free_mb == null ? '-' : `${(s.disk_free_mb / 1024).toFixed(1)} GB`)}
          </tbody></table>
        </>
      )}
      <button className="btn btn-sm btn-outline-secondary" onClick={load}><i className="bi bi-arrow-clockwise" /> {tr('Refresh')}</button>
    </Section>
  )
}

const FILE_MARK = 'campus-it-settings'

function TransferCard() {
  const [note, setNote] = useState(null)
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)

  async function exportFile() {
    setNote(null)
    try {
      let defaults = {}
      try { defaults = await api('/settings/report-defaults') } catch { /* optional */ }
      const data = {
        app: FILE_MARK, version: 1,
        branding: { name: branding.name, color: branding.color, khmer_font: branding.khmer_font, latin_font: branding.latin_font, gradient: branding.gradient, logo: branding.logo || '' },
        footer: { text: branding.footer_text || '', enabled: branding.footer_enabled !== '0', speed: branding.footer_speed || 'normal' },
        report_defaults: defaults,
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `settings_${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch (err) {
      setNote({ type: 'danger', text: err.message })
    }
  }

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    setPending(null)
    if (!file) return
    setNote(null)
    if (file.size > 2000000) return setNote({ type: 'danger', text: tr('File is too large') })
    try {
      const data = JSON.parse(await file.text())
      if (!data || data.app !== FILE_MARK || typeof data.branding !== 'object') throw new Error('bad')
      setPending({ name: file.name, data })
    } catch {
      setNote({ type: 'danger', text: tr('This is not a valid settings file') })
    }
  }

  async function apply() {
    const { branding: b, footer: f, report_defaults: d } = pending.data
    setBusy(true)
    setNote(null)
    const errors = []
    const step = async work => { try { await work() } catch (err) { errors.push(err.message) } }
    await step(() => api('/branding', { method: 'POST', body: JSON.stringify({ name: String(b.name || ''), color: String(b.color || ''), khmer_font: String(b.khmer_font || ''), latin_font: String(b.latin_font || ''), gradient: b.gradient === '1' || b.gradient === true, logo: b.logo || null }) }))
    if (f) await step(() => api('/footer', { method: 'POST', body: JSON.stringify({ text: String(f.text || ''), enabled: f.enabled !== false, speed: String(f.speed || 'normal') }) }))
    for (const unit of UNIT_KEYS) {
      const row = d?.[unit]
      if (row && typeof row === 'object') await step(() => api(`/settings/report-defaults/${unit}`, { method: 'PUT', body: JSON.stringify({ manager_name: row.manager_name || null, phone: row.phone || null, signer_title: row.signer_title || null, signer_name: row.signer_name || null }) }))
    }
    await loadBranding()
    setBusy(false)
    setPending(null)
    setNote(errors.length ? { type: 'warning', text: `${tr('Some settings were not applied')}: ${errors.join('; ')}` } : { type: 'success', text: tr('Settings imported') })
  }

  return (
    <Section icon="arrow-left-right" title="Export / Import settings" tone="p2" adminOnly>
      <Note note={note} />
      <p className="small text-muted">{tr('Save the appearance, footer and report defaults to a file before a demo or a server move.')}</p>
      <div className="d-flex flex-wrap gap-2 mb-2">
        <button className="btn btn-outline-primary" onClick={exportFile}><i className="bi bi-download" /> {tr('Export settings')}</button>
        <label className="btn btn-outline-secondary mb-0"><i className="bi bi-upload" /> {tr('Import settings')}<input type="file" accept=".json,application/json" hidden onChange={pick} /></label>
      </div>
      {pending && (
        <div className="alert alert-warning py-2 mb-0">
          <div className="mb-2">{pending.name}: {tr('This will replace the current appearance, footer and report defaults.')}</div>
          <button className="btn btn-sm btn-warning me-2" disabled={busy} onClick={apply}>{tr('Apply imported settings')}</button>
          <button className="btn btn-sm btn-secondary" onClick={() => setPending(null)}>{tr('Cancel')}</button>
        </div>
      )}
    </Section>
  )
}

/* ---------- page ---------- */

export default function SettingsPage({ user }) {
  const admin = user.is_admin
  const tabs = [['account', 'Account', 'person-gear'], ...(admin ? [['appearance', 'Appearance', 'palette'], ['footer', 'Footer', 'card-text'], ['admin', 'Admin tools', 'shield-lock']] : [])]
  const [tab, setTab] = useState('account')

  return (
    <div>
      <ul className="nav nav-pills gap-1 mb-3">
        {tabs.map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => setTab(id)}><i className={`bi bi-${icon}`} /> {tr(label)}</button>
          </li>
        ))}
      </ul>

      {tab === 'account' && (
        <div className="row g-3">
          <PreferencesCard />
          <PasswordCard />
          <SessionsCard />
        </div>
      )}
      {admin && tab === 'appearance' && <AppearanceTab />}
      {admin && tab === 'footer' && <FooterTab />}
      {admin && tab === 'admin' && (
        <div className="row g-3">
          <ResetPasswordCard me={user} />
          <DefaultsCard />
          <SystemCard />
          <TransferCard />
        </div>
      )}
    </div>
  )
}