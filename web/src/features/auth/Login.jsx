import { useState } from 'react'
import { api } from '../../shared/api/client'
import { setToken, savedEmail, forgetFace } from '../../shared/auth'
import { tr, lang, switchLang } from '../../shared/i18n'
import { Brand } from '../../shared/theme/branding'
import Avatar from '../../shared/components/Avatar'
import './login.css'

export default function Login({ onLogin }) {
  const remembered = savedEmail()
  const [email, setEmail] = useState(remembered)
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(!!remembered)
  const [caps, setCaps] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [face, setFace] = useState(remembered ? { name: localStorage.getItem('remember_name'), image: localStorage.getItem('remember_avatar') } : null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password, remember }) })
      setToken(data.token, remember)
      if (remember) localStorage.setItem('remember_email', email.trim())
      else forgetFace()
      await onLogin()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  function notYou() {
    forgetFace()
    setFace(null)
    setEmail('')
    setRemember(false)
  }

  return (
    <div className="login-bg" data-bs-theme="dark">
      <div className="login-blob b1" /><div className="login-blob b2" /><div className="login-blob b3" />
      <div className="login-tools"><button type="button" className="btn btn-sm btn-outline-light" onClick={switchLang}>{lang === 'km' ? 'EN' : 'KM'}</button></div>

      <form className="login-card" onSubmit={submit}>
        <div className="d-flex justify-content-center mb-3"><Brand /></div>

        {face?.name ? (
          <div className="text-center mb-3">
            <Avatar src={face.image} name={face.name} size={84} />
            <div className="mt-2 fw-semibold">{tr('Welcome back')}, {face.name}</div>
            <button type="button" className="btn btn-link btn-sm text-white-50 p-0" onClick={notYou}>{tr('Not you?')}</button>
          </div>
        ) : (
          <p className="text-center text-white-50 mb-4">{tr('Sign in to continue')}</p>
        )}

        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        <div className="input-group mb-3">
          <span className="input-group-text"><i className="bi bi-envelope" /></span>
          <input className="form-control" type="email" required autoComplete="username" placeholder={tr('Email')} value={email} onChange={e => setEmail(e.target.value)} />
        </div>

        <div className="input-group mb-1">
          <span className="input-group-text"><i className="bi bi-lock" /></span>
          <input className="form-control" type={show ? 'text' : 'password'} required autoComplete="current-password" placeholder={tr('Password')}
            value={password} onChange={e => setPassword(e.target.value)} onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} />
          <button type="button" className="btn btn-eye" onClick={() => setShow(!show)} aria-label={tr(show ? 'Hide password' : 'Show password')} title={tr(show ? 'Hide password' : 'Show password')}>
            <i className={`bi bi-${show ? 'eye-slash' : 'eye'}`} />
          </button>
        </div>
        <div className="small text-warning mb-2" style={{ minHeight: 20 }}>{caps && <><i className="bi bi-capslock" /> {tr('Caps Lock is on')}</>}</div>

        <label className="form-check mb-3">
          <input className="form-check-input" type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          <span className="form-check-label">{tr('Remember me')}</span>
        </label>

        <button className="btn login-btn w-100" disabled={busy}>
          {busy ? <><span className="spinner-border spinner-border-sm me-2" />{tr('Signing in...')}</> : tr('Sign in')}
        </button>
      </form>
    </div>
  )
}