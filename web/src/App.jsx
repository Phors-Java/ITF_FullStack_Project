
import Footer from './shared/components/Footer'
import { useEffect, useState } from 'react'
import Login from './features/auth/Login'
import NotificationBell from './features/notifications/NotificationBell'
import Avatar from './shared/components/Avatar'
import { api } from './shared/api/client'
import { getToken, clearToken } from './shared/auth'
import { tr, lang } from './shared/i18n'
import { Brand } from './shared/theme/branding'
import { modules } from './shared/modules'
import PublicRepairPage from './features/repairs/PublicRepairPage'
import RepairAdminPage from './features/repairs/RepairAdminPage'
import './App.css'

const current = () => window.location.hash.replace(/^#\/?/, '') || 'dashboard'

const getThemeMode = () => {
  const saved = localStorage.getItem('theme')
  return ['auto', 'light', 'dark'].includes(saved) ? saved : 'auto'
}

const getSystemDark = () =>
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false

// =========================================================
// SIDEBAR COLOR PALETTES
// =========================================================

const SIDEBAR_BACKGROUND_COLORS = [
  { name: 'White', value: '#ffffff' },
  { name: 'Light Gray', value: '#f8fafc' },
  { name: 'Soft Blue', value: '#eff6ff' },
  { name: 'Soft Indigo', value: '#eef2ff' },
  { name: 'Navy', value: '#0f172a' },
  { name: 'Dark Slate', value: '#1e293b' },
  { name: 'Blue', value: '#1e3a8a' },
  { name: 'Green', value: '#064e3b' },
  { name: 'Gray', value: '#3f3f46' },
  { name: 'Slate', value: '#334155' },
]

const SIDEBAR_HOVER_COLORS = [
  { name: 'Blue', value: '#eff6ff' },
  { name: 'Indigo', value: '#eef2ff' },
  { name: 'Purple', value: '#f5f3ff' },
  { name: 'Cyan', value: '#ecfeff' },
  { name: 'Teal', value: '#f0fdfa' },
  { name: 'Green', value: '#f0fdf4' },
  { name: 'Rose', value: '#fff1f2' },
  { name: 'Pink', value: '#fdf2f8' },
  { name: 'Orange', value: '#fff7ed' },
  { name: 'Slate', value: '#f1f5f9' },
]

const SIDEBAR_ACTIVE_COLORS = [
  { name: 'Blue', value: '#0d6efd' },
  { name: 'Indigo', value: '#4f46e5' },
  { name: 'Purple', value: '#7c3aed' },
  { name: 'Cyan', value: '#0891b2' },
  { name: 'Teal', value: '#0f766e' },
  { name: 'Green', value: '#15803d' },
  { name: 'Rose', value: '#e11d48' },
  { name: 'Pink', value: '#db2777' },
  { name: 'Orange', value: '#ea580c' },
  { name: 'Slate', value: '#334155' },
]

const getSavedColor = (key, defaultColor) =>
  localStorage.getItem(key) || defaultColor

// Determine readable text color for light/dark sidebar backgrounds.
const getContrastColor = hex => {
  const clean = hex.replace('#', '')
  const full = clean.length === 3
    ? clean.split('').map(char => char + char).join('')
    : clean

  const red = parseInt(full.substring(0, 2), 16)
  const green = parseInt(full.substring(2, 4), 16)
  const blue = parseInt(full.substring(4, 6), 16)

  const [r, g, b] = [red, green, blue].map(value => {
    const channel = value / 255
    return channel <= 0.04045
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4)
  })

  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b

  return luminance > 0.45 ? '#1e293b' : '#f8fafc'
}

function LanguageFlag({ code }) {
  const flags = {
    km: 'https://flagcdn.com/w40/kh.png',
    en: 'https://flagcdn.com/w40/gb.png',
  }

  return (
    <img
      className="language-flag"
      src={flags[code]}
      alt={code === 'km' ? 'Cambodia flag' : 'United Kingdom flag'}
      loading="eager"
    />
  )
}

function ThemeIcon({ mode, dark }) {
  if (mode === 'auto') return <i className="bi bi-display" />

  return dark
    ? <i className="bi bi-moon-stars-fill" />
    : <i className="bi bi-sun-fill" />
}

export default function App() {
  const [user, setUser] = useState(null)
  const [route, setRoute] = useState(current())
  const [loading, setLoading] = useState(!!getToken())
  const [menu, setMenu] = useState(false)
  const [account, setAccount] = useState(false)

  const [themeMode, setThemeMode] = useState(getThemeMode)
  const [systemDark, setSystemDark] = useState(getSystemDark)

  const [sidebarHidden, setSidebarHidden] = useState(
    () => localStorage.getItem('msm_sidebar_hidden') === 'true'
  )

  // Independent Sidebar color settings.
  const [sidebarBackground, setSidebarBackground] = useState(
    () => getSavedColor('msm_sidebar_background', '#f8fafc')
  )

  const [sidebarHover, setSidebarHover] = useState(
    () => getSavedColor('msm_sidebar_hover', '#eff6ff')
  )

  const [sidebarActive, setSidebarActive] = useState(
    () => getSavedColor(
      'msm_sidebar_active',
      localStorage.getItem('msm_sidebar_color') || '#0d6efd'
    )
  )

  const dark = themeMode === 'auto' ? systemDark : themeMode === 'dark'

  // =========================================================
  // APPLY LIGHT / DARK / AUTO THEME
  // =========================================================

  useEffect(() => {
    const effectiveTheme = dark ? 'dark' : 'light'

    document.documentElement.setAttribute('data-bs-theme', effectiveTheme)
    document.documentElement.setAttribute('data-theme-mode', themeMode)

    window.dispatchEvent(new Event('themechange'))
  }, [themeMode, dark])

  // Follow Windows / Browser theme in Auto mode.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const onSystemThemeChange = event => {
      setSystemDark(event.matches)
    }

    media.addEventListener?.('change', onSystemThemeChange)

    return () => {
      media.removeEventListener?.('change', onSystemThemeChange)
    }
  }, [])

  // Sync theme changes from Settings or other components.
  useEffect(() => {
    const syncTheme = () => {
      const nextMode = getThemeMode()
      setThemeMode(nextMode)
      setSystemDark(getSystemDark())
    }

    window.addEventListener('themechange', syncTheme)

    return () => {
      window.removeEventListener('themechange', syncTheme)
    }
  }, [])

  // =========================================================
  // APPLY INDEPENDENT SIDEBAR COLORS
  // =========================================================

  useEffect(() => {
    const root = document.documentElement
    const sidebarText = getContrastColor(sidebarBackground)

    root.style.setProperty(
      '--msm-sidebar-background',
      sidebarBackground
    )

    root.style.setProperty(
      '--msm-sidebar-hover',
      sidebarHover
    )

    root.style.setProperty(
      '--msm-sidebar-active',
      `${sidebarActive}40`
    )

    root.style.setProperty(
      '--msm-sidebar-brand',
      sidebarActive
    )

    root.style.setProperty(
      '--msm-sidebar-active-color',
      sidebarActive
    )

    root.style.setProperty(
      '--msm-sidebar-text',
      sidebarText
    )

    root.style.setProperty(
      '--msm-sidebar-muted',
      sidebarText === '#f8fafc'
        ? 'rgba(248,250,252,.68)'
        : 'rgba(30,41,59,.65)'
    )

    localStorage.setItem('msm_sidebar_background', sidebarBackground)
    localStorage.setItem('msm_sidebar_hover', sidebarHover)
    localStorage.setItem('msm_sidebar_active', sidebarActive)

    // Keep compatibility with the previous sidebar color setting.
    localStorage.setItem('msm_sidebar_color', sidebarActive)
  }, [sidebarBackground, sidebarHover, sidebarActive])

  // Persist Sidebar visibility.
  useEffect(() => {
    localStorage.setItem('msm_sidebar_hidden', String(sidebarHidden))
  }, [sidebarHidden])

  // =========================================================
  // SETTINGS FUNCTIONS
  // =========================================================

  function changeTheme(nextTheme) {
    if (!['auto', 'light', 'dark'].includes(nextTheme)) return

    localStorage.setItem('theme', nextTheme)
    setThemeMode(nextTheme)
    setSystemDark(getSystemDark())
  }

  function toggleSidebar() {
    setSidebarHidden(current => !current)
    setMenu(false)
  }

  function changeSidebarBackground(color) {
    setSidebarBackground(color)
  }

  function changeSidebarHover(color) {
    setSidebarHover(color)
  }

  function changeSidebarActive(color) {
    setSidebarActive(color)
  }

  function resetSidebarColors() {
    setSidebarBackground('#f8fafc')
    setSidebarHover('#eff6ff')
    setSidebarActive('#0d6efd')
  }

  // =========================================================
  // AUTHENTICATION / ROUTING
  // =========================================================

  const load = () => api('/profile').then(setUser)

  useEffect(() => {
    if (getToken()) {
      load().catch(() => {}).finally(() => setLoading(false))
    }

    const onHash = () => {
      setRoute(current())
      setAccount(false)
    }

    window.addEventListener('hashchange', onHash)

    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Keep remembered account details for Welcome Back screen.
  useEffect(() => {
    if (user && localStorage.getItem('remember_email') === user.email) {
      localStorage.setItem('remember_name', user.name)
      localStorage.setItem('remember_avatar', user.avatar || '')
    }
  }, [user])

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    clearToken()
    setUser(null)
    window.location.hash = ''
  }

  function changeLanguage(nextLang) {
    if (nextLang === lang) return

    localStorage.setItem('lang', nextLang)
    window.location.reload()
  }

  if (route === 'repair-request') return <PublicRepairPage />

  if (loading) return <p className="text-center mt-5">Loading...</p>

  if (!user) return <Login onLogin={load} />

  if (route === 'repair-settings') return <RepairAdminPage />

  const allowed = m =>
    user.is_admin || (!m.admin && (!m.perm || user.permissions.includes(m.perm)))

  const visible = modules.filter(allowed)
  const active = visible.find(m => m.id === route) || visible[0]
  const groups = [...new Set(visible.filter(m => !m.hidden).map(m => m.group))]

  const props = {
    user,
    refresh: load,
    canEdit: user.roles.some(r => ['admin', 'technician'].includes(r.name)),
    canDelete: user.is_admin,
  }

  const themeOptions = [
    {
      value: 'auto',
      label: 'Auto',
      description: 'Follow system appearance',
      icon: 'display',
    },
    {
      value: 'light',
      label: 'Light',
      description: 'Always use light appearance',
      icon: 'sun-fill',
    },
    {
      value: 'dark',
      label: 'Dark',
      description: 'Always use dark appearance',
      icon: 'moon-stars-fill',
    },
  ]

  const currentTheme = themeOptions.find(option => option.value === themeMode)

  return (
    <div className={`app-shell ${sidebarHidden ? 'sidebar-hidden' : ''} ${menu ? 'mobile-menu-open' : ''}`}>
      {/* =====================================================
          SIDEBAR
      ====================================================== */}

      <aside className={`app-sidebar ${menu ? 'open' : ''}`}>
        <div className="p-3 border-bottom">
          <Brand />
        </div>

        <nav className="p-2">
          {groups.map(g => (
            <div key={g} className="mb-2">
              <div className="side-heading">{tr(g)}</div>

              {visible.filter(m => m.group === g && !m.hidden).map(m => (
                <a
                  key={m.id}
                  href={`#/${m.id}`}
                  className={`side-link ${active?.id === m.id ? 'active' : ''}`}
                  onClick={() => setMenu(false)}
                >
                  <i className={`bi bi-${m.icon}`} />
                  <span>{tr(m.label)}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {menu && (
        <div
          className="app-backdrop"
          onClick={() => setMenu(false)}
        />
      )}

      {/* =====================================================
          MAIN CONTENT
      ====================================================== */}

      <div className="app-content">
        <header className="app-topbar">

          {/* Mobile Sidebar Button */}
          <button
            className="btn btn-outline-secondary d-lg-none"
            onClick={() => setMenu(true)}
            aria-label="Open menu"
            title="Open sidebar"
          >
            <i className="bi bi-list" />
          </button>

          {/* Desktop Sidebar Show Button */}
          {sidebarHidden && (
            <button
              type="button"
              className="sidebar-restore-button d-none d-lg-inline-flex"
              onClick={toggleSidebar}
              title="Show Sidebar"
              aria-label="Show Sidebar"
            >
              <i className="bi bi-layout-sidebar-inset" />
            </button>
          )}

          <h5 className="mb-0 me-auto">
            {tr(active?.label || 'Dashboard')}
          </h5>

          {/* =================================================
              LANGUAGE DROPDOWN
          ================================================== */}

          <div className="dropdown language-dropdown">
            <button
              type="button"
              className="language-switch"
              data-bs-toggle="dropdown"
              aria-expanded="false"
              aria-label="Select language"
            >
              <LanguageFlag code={lang === 'km' ? 'km' : 'en'} />

              <span className="language-current">
                {lang === 'km' ? 'ខ្មែរ' : 'English'}
              </span>

              <i className="bi bi-chevron-down language-chevron" />
            </button>

            <ul className="dropdown-menu dropdown-menu-end language-menu">
              <li>
                <button
                  type="button"
                  className={`dropdown-item ${lang === 'km' ? 'active' : ''}`}
                  onClick={() => changeLanguage('km')}
                >
                  <LanguageFlag code="km" />

                  <span className="language-option-text">
                    <strong>ខ្មែរ</strong>
                    <small>Khmer</small>
                  </span>

                  {lang === 'km' && (
                    <i className="bi bi-check-circle-fill language-check" />
                  )}
                </button>
              </li>

              <li>
                <button
                  type="button"
                  className={`dropdown-item ${lang === 'en' ? 'active' : ''}`}
                  onClick={() => changeLanguage('en')}
                >
                  <LanguageFlag code="en" />

                  <span className="language-option-text">
                    <strong>English</strong>
                    <small>United Kingdom</small>
                  </span>

                  {lang === 'en' && (
                    <i className="bi bi-check-circle-fill language-check" />
                  )}
                </button>
              </li>
            </ul>
          </div>

          {/* =================================================
              THEME DROPDOWN
          ================================================== */}

          <div className="dropdown theme-dropdown">
            <button
              type="button"
              className="theme-switch"
              data-bs-toggle="dropdown"
              aria-expanded="false"
              aria-label="Choose appearance"
              title="Appearance"
            >
              <span className="theme-switch-icon">
                <ThemeIcon mode={themeMode} dark={dark} />
              </span>

              <span className="theme-switch-label">
                {currentTheme?.label}
              </span>

              <i className="bi bi-chevron-down theme-chevron" />
            </button>

            <ul className="dropdown-menu dropdown-menu-end theme-menu">
              <li className="theme-menu-heading">
                <span className="theme-menu-title">Appearance</span>
                <span className="theme-menu-subtitle">
                  Customize how MSM looks
                </span>
              </li>

              {themeOptions.map(option => (
                <li key={option.value}>
                  <button
                    type="button"
                    className={`dropdown-item theme-option ${themeMode === option.value ? 'active' : ''}`}
                    onClick={() => changeTheme(option.value)}
                    aria-pressed={themeMode === option.value}
                  >
                    <span className="theme-option-icon">
                      <i className={`bi bi-${option.icon}`} />
                    </span>

                    <span className="theme-option-text">
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </span>

                    {themeMode === option.value && (
                      <i className="bi bi-check-circle-fill theme-check" />
                    )}
                  </button>
                </li>
              ))}

              <li>
                <div className="theme-menu-footer">
                  <i className="bi bi-circle-half" />
                  <span>
                    Current: {dark ? 'Dark appearance' : 'Light appearance'}
                  </span>
                </div>
              </li>
            </ul>
          </div>

          {/* =================================================
              SIDEBAR SETTINGS DROPDOWN
          ================================================== */}

          <div className="dropdown sidebar-settings-dropdown">
            <button
              type="button"
              className="sidebar-settings-button"
              data-bs-toggle="dropdown"
              aria-expanded="false"
              aria-label="Sidebar settings"
              title="Sidebar settings"
            >
              <i className="bi bi-layout-sidebar" />
              <span className="d-none d-xl-inline">Sidebar</span>
              <i className="bi bi-chevron-down sidebar-settings-chevron" />
            </button>

            <div className="dropdown-menu dropdown-menu-end sidebar-settings-menu">

              {/* Settings Heading */}
              <div className="sidebar-settings-heading">
                <div className="sidebar-settings-heading-icon">
                  <i className="bi bi-sliders" />
                </div>

                <div>
                  <strong>Sidebar Settings</strong>
                  <small>Customize your navigation</small>
                </div>
              </div>

              {/* Show / Hide Sidebar */}
              <div className="sidebar-settings-section">
                <button
                  type="button"
                  className="sidebar-visibility-option"
                  onClick={toggleSidebar}
                >
                  <span className="sidebar-settings-option-icon">
                    <i className={`bi ${sidebarHidden ? 'bi-layout-sidebar-inset' : 'bi-layout-sidebar-inset-reverse'}`} />
                  </span>

                  <span className="sidebar-settings-option-text">
                    <strong>
                      {sidebarHidden ? 'Show Sidebar' : 'Hide Sidebar'}
                    </strong>

                    <small>
                      {sidebarHidden
                        ? 'Display navigation panel'
                        : 'Hide navigation panel'}
                    </small>
                  </span>

                  <i className={`bi ${sidebarHidden ? 'bi-toggle-on' : 'bi-toggle-off'} sidebar-toggle-icon`} />
                </button>
              </div>

              {/* =============================================
                  1. SIDEBAR BACKGROUND COLOR
              ============================================== */}

              <div className="sidebar-settings-section">
                <div className="sidebar-color-heading">
                  <span>
                    <i className="bi bi-paint-bucket me-2" />
                    Sidebar Background
                  </span>

                  <span className="sidebar-color-preview"
                    style={{ backgroundColor: sidebarBackground }}
                  />
                </div>

                <div className="sidebar-color-palette">
                  {SIDEBAR_BACKGROUND_COLORS.map(color => (
                    <button
                      key={color.value}
                      type="button"
                      className={`sidebar-color-swatch ${sidebarBackground === color.value ? 'selected' : ''}`}
                      style={{ '--swatch-color': color.value }}
                      onClick={() => changeSidebarBackground(color.value)}
                      title={color.name}
                      aria-label={`Set sidebar background to ${color.name}`}
                      aria-pressed={sidebarBackground === color.value}
                    >
                      {sidebarBackground === color.value && (
                        <i className="bi bi-check-lg" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* =============================================
                  2. SIDEBAR HOVER COLOR
              ============================================== */}

              <div className="sidebar-settings-section">
                <div className="sidebar-color-heading">
                  <span>
                    <i className="bi bi-cursor-fill me-2" />
                    Sidebar Hover Color
                  </span>

                  <span className="sidebar-color-preview"
                    style={{ backgroundColor: sidebarHover }}
                  />
                </div>

                <div className="sidebar-color-palette">
                  {SIDEBAR_HOVER_COLORS.map(color => (
                    <button
                      key={color.value}
                      type="button"
                      className={`sidebar-color-swatch ${sidebarHover === color.value ? 'selected' : ''}`}
                      style={{ '--swatch-color': color.value }}
                      onClick={() => changeSidebarHover(color.value)}
                      title={color.name}
                      aria-label={`Set sidebar hover color to ${color.name}`}
                      aria-pressed={sidebarHover === color.value}
                    >
                      {sidebarHover === color.value && (
                        <i className="bi bi-check-lg" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* =============================================
                  3. SIDEBAR ACTIVE COLOR
              ============================================== */}

              <div className="sidebar-settings-section">
                <div className="sidebar-color-heading">
                  <span>
                    <i className="bi bi-check-circle-fill me-2" />
                    Sidebar Active Color
                  </span>

                  <span className="sidebar-color-preview"
                    style={{ backgroundColor: sidebarActive }}
                  />
                </div>

                <div className="sidebar-color-palette">
                  {SIDEBAR_ACTIVE_COLORS.map(color => (
                    <button
                      key={color.value}
                      type="button"
                      className={`sidebar-color-swatch ${sidebarActive === color.value ? 'selected' : ''}`}
                      style={{ '--swatch-color': color.value }}
                      onClick={() => changeSidebarActive(color.value)}
                      title={color.name}
                      aria-label={`Set sidebar active color to ${color.name}`}
                      aria-pressed={sidebarActive === color.value}
                    >
                      {sidebarActive === color.value && (
                        <i className="bi bi-check-lg" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* RESET ALL COLORS */}
              <div className="sidebar-settings-section">
                <button
                  type="button"
                  className="sidebar-reset-color"
                  onClick={resetSidebarColors}
                >
                  <i className="bi bi-arrow-counterclockwise" />
                  Reset All Colors
                </button>
              </div>

            </div>
          </div>

          <NotificationBell />

          {/* Repair QR */}
          {user.is_admin && (
            <button
              className="btn btn-outline-primary"
              onClick={() => {
                window.location.hash = '#/repair-settings'
              }}
              title="Repair QR & Settings"
            >
              <i className="bi bi-qr-code me-1" />
              <span className="d-none d-md-inline">Repair QR</span>
            </button>
          )}

          {/* =================================================
              ACCOUNT
          ================================================== */}

          <div className="position-relative">
            <button
              className="p-0 border-0 bg-transparent rounded-circle"
              onClick={() => setAccount(!account)}
              aria-label={tr('Profile')}
            >
              <Avatar src={user.avatar} name={user.name} size={38} />
            </button>

            {account && (
              <div
                className="card shadow position-absolute end-0 mt-2"
                style={{ width: 240, zIndex: 1050 }}
              >
                <div className="p-3 border-bottom d-flex align-items-center gap-2">
                  <Avatar src={user.avatar} name={user.name} size={46} />

                  <div className="text-truncate">
                    <div className="fw-semibold text-truncate">
                      {user.name}
                    </div>

                    <div className="small text-muted text-truncate">
                      {user.email}
                    </div>
                  </div>
                </div>

                <a
                  className="side-link m-1"
                  href="#/profile"
                  onClick={() => setAccount(false)}
                >
                  <i className="bi bi-person-circle" /> {tr('Profile')}
                </a>

                <button
                  className="side-link m-1 text-danger border-0 bg-transparent"
                  onClick={logout}
                >
                  <i className="bi bi-box-arrow-right" /> {tr('Sign out')}
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="app-main" key={active?.id || route}>
          {active?.render(props)}
        </main>

        <Footer />
      </div>
    </div>
  )
}
