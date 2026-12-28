
import { useEffect, useState } from 'react'
import { api } from '../api/client'

export let branding = {
  name: 'Campus IT',
  color: '#0d6efd',
  khmer_font: 'Siemreap',
  latin_font: 'Segoe UI',
  gradient: '0',
}

function apply() {
  const {
    name,
    color: c,
    khmer_font: km,
    latin_font: latin,
    gradient,
  } = branding

  const link =
    document.getElementById('brand-font') ||
    document.head.appendChild(
      Object.assign(document.createElement('link'), {
        id: 'brand-font',
        rel: 'stylesheet',
      })
    )

  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(km).replaceAll('%20', '+')}&display=swap`

  const style =
    document.getElementById('brand-style') ||
    document.head.appendChild(
      Object.assign(document.createElement('style'), {
        id: 'brand-style',
      })
    )

  const button = [
    'bg',
    'border-color',
    'hover-bg',
    'hover-border-color',
    'active-bg',
    'active-border-color',
    'disabled-bg',
    'disabled-border-color',
  ]
    .map(k => `--bs-btn-${k}:${c}`)
    .join(';')

  style.textContent = `
    :root {
      --brand: ${c};
      --brand-rgb: ${hexToRgb(c)};

      --sidebar-brand: ${c};
      --sidebar-hover-bg: ${hexToRgba(c, 0.12)};
      --sidebar-hover-border: ${hexToRgba(c, 0.25)};
      --sidebar-active-start: ${c};
      --sidebar-active-end: ${gradient === '1' ? '#764ba2' : c};

      --bs-body-font-family: '${latin}', '${km}', sans-serif;
    }

    .btn-primary {
      ${button}
    }

    .btn-primary:hover {
      filter: brightness(.9);
    }

    .nav-tabs .nav-link {
      color: ${c};
    }

    .nav-tabs .nav-link.active {
      border-top: 3px solid ${c};
    }

    .app-sidebar .side-link:hover {
      color: ${c};
      background: var(--sidebar-hover-bg);
      border-color: var(--sidebar-hover-border);
    }

    .app-sidebar .side-link:hover i,
    .app-sidebar .side-link:hover svg {
      color: ${c};
    }

    .app-sidebar .side-link.active,
    .app-sidebar .side-link[aria-current="page"] {
      color: #fff;
      background: linear-gradient(
        135deg,
        var(--sidebar-active-start),
        var(--sidebar-active-end)
      );
    }

    .app-sidebar .side-link.active i,
    .app-sidebar .side-link.active svg,
    .app-sidebar .side-link[aria-current="page"] i,
    .app-sidebar .side-link[aria-current="page"] svg {
      color: #fff;
    }

    ${gradient === '1'
      ? `body {
          background-image: linear-gradient(180deg, ${hexToRgba(c, 0.25)}, transparent 320px);
          background-repeat: no-repeat;
        }`
      : `body {
          background-image: none;
        }`
    }
  `

  document.title = name
  window.dispatchEvent(new Event('branding'))
}

function hexToRgb(hex) {
  const value = String(hex || '#0d6efd').replace('#', '')
  const normalized = value.length === 3
    ? value.split('').map(x => x + x).join('')
    : value

  const number = parseInt(normalized, 16)

  if (!Number.isFinite(number)) return '13, 110, 253'

  return `${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}`
}

function hexToRgba(hex, alpha) {
  return `rgba(${hexToRgb(hex)}, ${alpha})`
}

export async function loadBranding() {
  try {
    branding = {
      ...branding,
      ...(await api('/branding')),
    }
  } catch {
    // Keep default branding
  }

  apply()
}

export function Brand() {
  const [b, setB] = useState(branding)

  useEffect(() => {
    const update = () => setB({ ...branding })

    window.addEventListener('branding', update)
    update()

    return () => window.removeEventListener('branding', update)
  }, [])

  return (
    <div className="d-flex align-items-center gap-2">
      {b.logo && (
        <img
          src={b.logo}
          alt=""
          style={{ height: 48 }}
        />
      )}
      <h4 className="mb-0">{b.name}</h4>
    </div>
  )
}
