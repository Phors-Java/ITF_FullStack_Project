import { useEffect, useState } from 'react'
import { api } from '../api/client'

export let branding = { name: 'Campus IT', color: '#0d6efd', khmer_font: 'Siemreap', latin_font: 'Segoe UI', gradient: '0' }

function apply() {
  const { name, color: c, khmer_font: km, latin_font: latin, gradient } = branding
  const link = document.getElementById('brand-font') || document.head.appendChild(Object.assign(document.createElement('link'), { id: 'brand-font', rel: 'stylesheet' }))
  link.href = `https://fonts.googleapis.com/css2?family=${km.replaceAll(' ', '+')}&display=swap`
  const style = document.getElementById('brand-style') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'brand-style' }))
  const button = ['bg', 'border-color', 'hover-bg', 'hover-border-color', 'active-bg', 'active-border-color', 'disabled-bg', 'disabled-border-color'].map(k => `--bs-btn-${k}:${c}`).join(';')
  style.textContent = `:root{--brand:${c};--bs-body-font-family:'${latin}','${km}',sans-serif}
.btn-primary{${button}} .btn-primary:hover{filter:brightness(.9)}
.nav-tabs .nav-link{color:${c}} .nav-tabs .nav-link.active{border-top:3px solid ${c}}
${gradient === '1' ? `body{background-image:linear-gradient(180deg,${c}40,transparent 320px);background-repeat:no-repeat}` : ''}`
  document.title = name
  window.dispatchEvent(new Event('branding'))
}

export async function loadBranding() {
  try { branding = { ...branding, ...(await api('/branding')) } } catch { /* keep defaults */ }
  apply()
}

export function Brand() {
  const [b, setB] = useState(branding)
  useEffect(() => {
    const update = () => setB(branding)
    window.addEventListener('branding', update)
    update()
    return () => window.removeEventListener('branding', update)
  }, [])
  return (
    <div className="d-flex align-items-center gap-2">
      {b.logo && <img src={b.logo} alt="" style={{ height: 48 }} />}
      <h4 className="mb-0">{b.name}</h4>
    </div>
  )
}