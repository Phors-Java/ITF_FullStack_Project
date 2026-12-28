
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

const current = () => window.location.hash.replace(/^#\/?/, '') || 'dashboard'

/* Language Flag Component */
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

export default function App() {
  const [user, setUser] = useState(null)
  const [route, setRoute] = useState(current())
  const [loading, setLoading] = useState(!!getToken())
  const [menu, setMenu] = useState(false)
  const [account, setAccount] = useState(false)
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')

  useEffect(() => {
    const sync = () => setDark(localStorage.getItem('theme') === 'dark')
    window.addEventListener('themechange', sync)
    return () => window.removeEventListener('themechange', sync)
  }, [])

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

  // Keep the face for the "Welcome back" login screen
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

  function toggleTheme() {
    const theme = dark ? 'light' : 'dark'
    localStorage.setItem('theme', theme)
    document.documentElement.setAttribute('data-bs-theme', theme)
    setDark(!dark)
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

  return (
    <div className="app-shell">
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
                  className={`side-link ${active.id === m.id ? 'active' : ''}`}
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
        <div className="app-backdrop" onClick={() => setMenu(false)} />
      )}

      <div className="app-content">
        <header className="app-topbar">
          <button
            className="btn btn-outline-secondary d-lg-none"
            onClick={() => setMenu(true)}
            aria-label="Menu"
          >
            <i className="bi bi-list" />
          </button>

          <h5 className="mb-0 me-auto">{tr(active.label)}</h5>

          {/* Language Dropdown */}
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
              {/* Khmer */}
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

              {/* English */}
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

          {/* Theme Toggle */}
          <button
            className="btn btn-outline-secondary"
            onClick={toggleTheme}
            title={tr(dark ? 'Light mode' : 'Dark mode')}
          >
            <i className={`bi bi-${dark ? 'sun' : 'moon-stars'}`} />
          </button>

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

          {/* Account */}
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
                    <div className="fw-semibold text-truncate">{user.name}</div>
                    <div className="small text-muted text-truncate">{user.email}</div>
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

        <main className="app-main" key={active.id}>
          {active.render(props)}
        </main>

        <Footer />
      </div>
    </div>
  )
}
