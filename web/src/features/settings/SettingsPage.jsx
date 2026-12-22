
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

const COLORS = [
  '#0d6efd', '#2563eb', '#4f46e5', '#0f766e',
  '#16a34a', '#7c3aed', '#dc2626', '#1e293b',
]

const KHMER_FONTS = [
  'Kantumruy Pro',
  'Battambang',
  'Siemreap',
  'Noto Sans Khmer',
]

const LATIN_FONTS = [
  'Segoe UI',
  'Arial',
  'Times New Roman',
]

const SPEEDS = [
  { value: 'slow', label: 'យឺត (Slow)', duration: '32s' },
  { value: 'normal', label: 'មធ្យម (Normal)', duration: '20s' },
  { value: 'fast', label: 'លឿន (Fast)', duration: '12s' },
]

const EMPTY_UNIT = {
  report_header: '',
  manager_name: '',
  phone: '',
  signer_title: '',
  signer_name: '',
}

const INITIAL_DEFAULTS = {
  it_office: { ...EMPTY_UNIT },
  it_faculty: { ...EMPTY_UNIT },
}

function Panel({ children, className = '' }) {
  return <section className={`st-panel ${className}`}>{children}</section>
}

function PanelTitle({ icon, title, description }) {
  return (
    <div className="st-panel-title">
      <div className="st-panel-icon">{icon}</div>
      <div>
        <h5>{title}</h5>
        {description && <p>{description}</p>}
      </div>
    </div>
  )
}

function Field({ label, children, hint }) {
  return (
    <div className="st-field">
      <label>{label}</label>
      {children}
      {hint && <small>{hint}</small>}
    </div>
  )
}

function SaveButton({ busy, children }) {
  return (
    <button className="st-save" type="submit" disabled={busy}>
      {busy ? (
        <>
          <span className="st-spinner" />
          កំពុងរក្សាទុក...
        </>
      ) : (
        <>
          <span>✓</span>
          {children}
        </>
      )}
    </button>
  )
}

export default function SettingsPage({ user }) {
  const isAdmin = Boolean(
    user?.roles?.some(role => role.name === 'admin') ||
    user?.role === 'admin'
  )

  const [activeTab, setActiveTab] = useState('security')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState({ type: '', text: '' })

  // Security
  const [password, setPassword] = useState({
    current_password: '',
    password: '',
    password_confirmation: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [users, setUsers] = useState([])
  const [reset, setReset] = useState({ id: '', password: '' })

  // Appearance
  const [dark, setDark] = useState(
    localStorage.getItem('theme') === 'dark'
  )
  const [appearance, setAppearance] = useState({
    name: 'ITF SYSTEM',
    color: '#0d6efd',
    khmer_font: 'Kantumruy Pro',
    latin_font: 'Segoe UI',
    gradient: true,
    logo: '',
  })
  const [logoPreview, setLogoPreview] = useState('')

  // Footer
  const [footer, setFooter] = useState({
    text: '',
    enabled: true,
    speed: 'normal',
  })

  // Monthly defaults
  const [defaults, setDefaults] = useState(INITIAL_DEFAULTS)

  const tabs = [
    { id: 'security', icon: '🔐', label: 'សុវត្ថិភាព', en: 'Security' },
    { id: 'appearance', icon: '🎨', label: 'រូបរាងប្រព័ន្ធ', en: 'Appearance' },
    { id: 'footer', icon: '📢', label: 'បាតទំព័រ', en: 'Footer Ticker' },
    { id: 'report', icon: '📄', label: 'លំនាំដើមរបាយការណ៍', en: 'Report Defaults' },
  ]

  function notify(type, text) {
    setNotice({ type, text })
    window.clearTimeout(notify.timer)
    notify.timer = window.setTimeout(() => {
      setNotice({ type: '', text: '' })
    }, 4500)
  }

  function updateAppearance(key, value) {
    setAppearance(prev => ({ ...prev, [key]: value }))
  }

  function updateFooter(key, value) {
    setFooter(prev => ({ ...prev, [key]: value }))
  }

  function updateReport(unit, key, value) {
    setDefaults(prev => ({
      ...prev,
      [unit]: {
        ...prev[unit],
        [key]: value,
      },
    }))
  }

  // Load saved settings
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-bs-theme',
      dark ? 'dark' : 'light'
    )

    api('/branding')
      .then(result => {
        const settings = result?.settings || result || {}

        const savedColor = settings.color || '#0d6efd'
        const savedLogo = settings.logo || ''

        setAppearance({
          name: settings.name || 'ITF SYSTEM',
          color: savedColor,
          khmer_font: settings.khmer_font || 'Kantumruy Pro',
          latin_font: settings.latin_font || 'Segoe UI',
          gradient:
            settings.gradient === true ||
            settings.gradient === '1' ||
            settings.gradient === 'true',
          logo: savedLogo,
        })

        setLogoPreview(savedLogo)
        document.documentElement.style.setProperty('--brand', savedColor)

        setFooter({
          text: settings.footer_text || '',
          enabled:
            settings.footer_enabled === true ||
            settings.footer_enabled === '1',
          speed: settings.footer_speed || 'normal',
        })
      })
      .catch(() => {
        // Use default appearance if settings cannot be loaded.
      })

    if (isAdmin) {
      api('/monthly/defaults')
        .then(result => {
          if (result?.defaults) {
            setDefaults(prev => ({
              it_office: {
                ...prev.it_office,
                ...result.defaults.it_office,
              },
              it_faculty: {
                ...prev.it_faculty,
                ...result.defaults.it_faculty,
              },
            }))
          }
        })
        .catch(() => {
          notify('danger', 'មិនអាចទាញយកលំនាំដើមរបាយការណ៍បានទេ។')
        })

      api('/users')
        .then(result => {
          setUsers(Array.isArray(result) ? result : result?.data || result?.users || [])
        })
        .catch(() => {
          // User list may not be accessible.
        })
    }
  }, [isAdmin, dark])

  // Apply theme immediately
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-bs-theme',
      dark ? 'dark' : 'light'
    )
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  // Security: change own password
  async function savePassword(e) {
    e.preventDefault()

    if (password.password.length < 8) {
      notify('danger', 'ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច 8 តួអក្សរ។')
      return
    }

    if (password.password !== password.password_confirmation) {
      notify('danger', 'ពាក្យសម្ងាត់ថ្មី និងការបញ្ជាក់មិនដូចគ្នាទេ។')
      return
    }

    setBusy('password')

    try {
      const result = await api('/password', {
        method: 'PATCH',
        body: JSON.stringify(password),
      })

      setPassword({
        current_password: '',
        password: '',
        password_confirmation: '',
      })

      notify('success', result?.message || 'ប្តូរពាក្យសម្ងាត់បានជោគជ័យ។')
    } catch (error) {
      notify('danger', error.message || 'មិនអាចប្តូរពាក្យសម្ងាត់បានទេ។')
    } finally {
      setBusy('')
    }
  }

  // Security: admin reset user password
  async function saveResetPassword(e) {
    e.preventDefault()

    if (!reset.id) {
      notify('danger', 'សូមជ្រើសរើសអ្នកប្រើប្រាស់ជាមុនសិន។')
      return
    }

    if (reset.password.length < 8) {
      notify('danger', 'ពាក្យសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច 8 តួអក្សរ។')
      return
    }

    setBusy('reset')

    try {
      const result = await api(`/users/${reset.id}/password`, {
        method: 'PATCH',
        body: JSON.stringify({ password: reset.password }),
      })

      setReset({ id: '', password: '' })
      notify('success', result?.message || 'បានកំណត់ពាក្យសម្ងាត់ថ្មីជោគជ័យ។')
    } catch (error) {
      notify('danger', error.message || 'បរាជ័យក្នុងការ Reset ពាក្យសម្ងាត់។')
    } finally {
      setBusy('')
    }
  }

  // Appearance: select logo
  function handleLogoChange(e) {
    const file = e.target.files?.[0]
    if (!file) return

    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      notify('danger', 'សូមជ្រើសរើសរូបភាព PNG ឬ JPG ប៉ុណ្ណោះ។')
      e.target.value = ''
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      const dataUrl = String(reader.result || '')

      if (dataUrl.length > 1400000) {
        notify('danger', 'ទំហំ Logo ធំពេក។ សូមជ្រើសរើសរូបភាពតូចជាងនេះ។')
        return
      }

      setLogoPreview(dataUrl)
      updateAppearance('logo', dataUrl)
    }

    reader.onerror = () => {
      notify('danger', 'មិនអាចអានរូបភាពនេះបានទេ។')
    }

    reader.readAsDataURL(file)
  }

  function removeLogo() {
    setLogoPreview('')
    updateAppearance('logo', '')
  }

  // Appearance: save branding
  async function saveAppearance(e) {
    e.preventDefault()

    if (!/^#[0-9a-fA-F]{6}$/.test(appearance.color)) {
      notify('danger', 'សូមបញ្ចូលលេខកូដពណ៌ Hex ឱ្យបានត្រឹមត្រូវ។')
      return
    }

    setBusy('appearance')

    try {
      const payload = {
        name: appearance.name,
        color: appearance.color,
        khmer_font: appearance.khmer_font,
        latin_font: appearance.latin_font,
        gradient: appearance.gradient,
        logo: appearance.logo || '',
      }

      const result = await api('/branding', {
        method: 'POST',
        body: JSON.stringify(payload),
      })

      document.documentElement.style.setProperty('--brand', appearance.color)

      notify('success', result?.message || 'រក្សាទុករូបរាងប្រព័ន្ធបានជោគជ័យ។')
    } catch (error) {
      notify('danger', error.message || 'មិនអាចរក្សាទុករូបរាងប្រព័ន្ធបានទេ។')
    } finally {
      setBusy('')
    }
  }

  // Footer: save ticker
  async function saveFooter(e) {
    e.preventDefault()
    setBusy('footer')

    try {
      const result = await api('/footer', {
        method: 'POST',
        body: JSON.stringify({
          text: footer.text,
          enabled: footer.enabled,
          speed: footer.speed,
        }),
      })

      notify('success', result?.message || 'រក្សាទុកបាតទំព័របានជោគជ័យ។')
    } catch (error) {
      notify('danger', error.message || 'មិនអាចរក្សាទុកបាតទំព័របានទេ។')
    } finally {
      setBusy('')
    }
  }

  // Monthly report defaults: save
  async function saveDefaults(e) {
    e.preventDefault()
    setBusy('report')

    try {
      const result = await api('/monthly/defaults', {
        method: 'PUT',
        body: JSON.stringify({ defaults }),
      })

      notify('success', result?.message || 'រក្សាទុកលំនាំដើមរបាយការណ៍បានជោគជ័យ។')
    } catch (error) {
      notify('danger', error.message || 'មិនអាចរក្សាទុកលំនាំដើមរបាយការណ៍បានទេ។')
    } finally {
      setBusy('')
    }
  }

  const selectedSpeed =
    SPEEDS.find(item => item.value === footer.speed)?.duration || '20s'

  const previewBackground = appearance.gradient
    ? `linear-gradient(115deg, ${appearance.color}, #172554)`
    : appearance.color

  return (
    <div className="settings-modern">
      <style>{`
        .settings-modern {
          --st-brand: ${appearance.color};
          --st-ink: #172554;
          --st-muted: #64748b;
          --st-line: #e7edf5;
          --st-bg: #f3f7fd;
          min-height: 100%;
          padding: 28px;
          color: #172033;
          background:
            radial-gradient(ellipse at 10% 0%, rgba(59,130,246,.12), transparent 38%),
            linear-gradient(135deg, #f6f9ff 0%, #edf4ff 100%);
          font-family: "Kantumruy Pro", "Segoe UI", sans-serif;
        }
        .st-heading {
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:16px;
          margin-bottom:22px;
        }
        .st-heading h2 {
          margin:0;
          font-size:25px;
          font-weight:800;
          letter-spacing:-.4px;
          color:#172554;
        }
        .st-heading p {
          margin:5px 0 0;
          color:#64748b;
          font-size:13px;
        }
        .st-heading-icon {
          width:48px;
          height:48px;
          border-radius:15px;
          display:grid;
          place-items:center;
          background:#fff;
          color:var(--st-brand);
          font-size:23px;
          box-shadow:0 8px 24px rgba(30,64,175,.10);
          border:1px solid #e5edfa;
        }
        .st-tabs {
          display:flex;
          flex-wrap:wrap;
          gap:8px;
          padding:9px;
          margin-bottom:20px;
          background:rgba(255,255,255,.9);
          border:1px solid #e6edf7;
          border-radius:17px;
          box-shadow:0 8px 28px rgba(30,64,175,.06);
        }
        .st-tab {
          display:flex;
          align-items:center;
          justify-content:center;
          gap:9px;
          padding:11px 17px;
          border:1px solid transparent;
          border-radius:12px;
          background:transparent;
          color:#64748b;
          font-size:14px;
          font-weight:700;
          transition:.2s ease;
        }
        .st-tab:hover {
          color:#1e40af;
          background:#f1f6ff;
        }
        .st-tab.active {
          color:white;
          background:var(--st-brand);
          box-shadow:0 6px 16px rgba(37,99,235,.22);
        }
        .st-tab-icon { font-size:17px; }
        .st-alert {
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
          padding:12px 16px;
          margin-bottom:17px;
          border-radius:12px;
          font-size:13px;
          font-weight:600;
        }
        .st-alert.success { background:#eafaf1; color:#166534; border:1px solid #bbf7d0; }
        .st-alert.danger { background:#fff1f2; color:#be123c; border:1px solid #fecdd3; }
        .st-alert.warning { background:#fff7ed; color:#9a3412; border:1px solid #fed7aa; }
        .st-alert button {
          border:0;
          background:transparent;
          color:inherit;
          font-size:20px;
        }
        .st-grid {
          display:grid;
          grid-template-columns:repeat(2,minmax(0,1fr));
          gap:18px;
          align-items:stretch;
        }
        .st-panel {
          min-width:0;
          padding:23px;
          background:#fff;
          border:1px solid rgba(226,232,240,.9);
          border-radius:18px;
          box-shadow:0 8px 28px rgba(30,64,175,.055);
        }
        .st-panel-title {
          display:flex;
          align-items:center;
          gap:12px;
          margin-bottom:19px;
        }
        .st-panel-icon {
          width:42px;
          height:42px;
          flex-shrink:0;
          display:grid;
          place-items:center;
          border-radius:13px;
          background:#eff6ff;
          font-size:19px;
        }
        .st-panel-title h5 {
          margin:0;
          font-size:16px;
          font-weight:800;
          color:#172554;
        }
        .st-panel-title p {
          margin:3px 0 0;
          font-size:12px;
          color:#94a3b8;
        }
        .st-field { margin-bottom:16px; min-width:0; }
        .st-field label {
          display:block;
          margin-bottom:7px;
          color:#334155;
          font-size:13px;
          font-weight:700;
        }
        .st-field small {
          display:block;
          margin-top:6px;
          color:#94a3b8;
          font-size:11px;
        }
        .st-input {
          width:100%;
          min-height:43px;
          padding:10px 12px;
          color:#1e293b;
          background:#fbfdff;
          border:1px solid #dce5f0;
          border-radius:10px;
          outline:none;
          font-size:13px;
          transition:.18s ease;
        }
        .st-input:focus {
          background:#fff;
          border-color:var(--st-brand);
          box-shadow:0 0 0 3px color-mix(in srgb, var(--st-brand) 13%, transparent);
        }
        .st-textarea { min-height:88px; resize:vertical; }
        .st-save {
          min-height:42px;
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap:9px;
          padding:10px 18px;
          border:0;
          border-radius:11px;
          background:var(--st-brand);
          color:#fff;
          font-size:13px;
          font-weight:700;
          box-shadow:0 5px 13px rgba(37,99,235,.17);
          transition:.2s ease;
        }
        .st-save:hover:not(:disabled) {
          filter:brightness(.94);
          transform:translateY(-1px);
        }
        .st-save:disabled { opacity:.65; cursor:not-allowed; }
        .st-spinner {
          width:14px;
          height:14px;
          border:2px solid rgba(255,255,255,.4);
          border-top-color:#fff;
          border-radius:50%;
          animation:st-spin .7s linear infinite;
        }
        @keyframes st-spin { to { transform:rotate(360deg); } }
        .st-switch-row {
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:15px;
          padding:13px 14px;
          margin-bottom:17px;
          border:1px solid #e7edf5;
          border-radius:12px;
          background:#f8fbff;
        }
        .st-switch-row strong { display:block; font-size:13px; color:#1e293b; }
        .st-switch-row small { color:#94a3b8; font-size:11px; }
        .st-switch {
          width:42px;
          height:23px;
          accent-color:var(--st-brand);
          cursor:pointer;
        }
        .st-colors {
          display:flex;
          align-items:center;
          flex-wrap:wrap;
          gap:9px;
        }
        .st-swatch {
          width:29px;
          height:29px;
          border:2px solid #fff;
          border-radius:9px;
          outline:1px solid transparent;
          cursor:pointer;
          transition:.15s ease;
        }
        .st-swatch:hover { transform:scale(1.1); }
        .st-swatch.selected { outline:2px solid #172554; outline-offset:2px; }
        .st-color-picker {
          width:43px;
          height:39px;
          padding:3px;
          border:1px solid #dce5f0;
          border-radius:9px;
          background:#fff;
          cursor:pointer;
        }
        .st-logo-row {
          display:flex;
          align-items:center;
          gap:14px;
          flex-wrap:wrap;
        }
        .st-logo-preview {
          width:62px;
          height:62px;
          flex-shrink:0;
          display:grid;
          place-items:center;
          overflow:hidden;
          border:1px dashed #cbd5e1;
          border-radius:14px;
          background:#f8fafc;
          color:#94a3b8;
          font-size:12px;
        }
        .st-logo-preview img { width:100%; height:100%; object-fit:contain; }
        .st-preview {
          overflow:hidden;
          border:1px solid #e2e8f0;
          border-radius:15px;
          background:#fff;
          box-shadow:0 8px 22px rgba(15,23,42,.06);
        }
        .st-preview-header {
          min-height:55px;
          display:flex;
          align-items:center;
          gap:10px;
          padding:12px 16px;
          color:#fff;
          font-weight:800;
          font-size:13px;
        }
        .st-preview-logo {
          width:29px;
          height:29px;
          display:grid;
          place-items:center;
          overflow:hidden;
          border-radius:50%;
          background:#fff;
          color:#1e40af;
          font-size:10px;
        }
        .st-preview-logo img { width:100%; height:100%; object-fit:contain; }
        .st-preview-body { display:grid; grid-template-columns:78px 1fr; min-height:135px; }
        .st-preview-sidebar {
          padding:14px 9px;
          background:#f1f5f9;
          color:#475569;
          font-size:10px;
          line-height:2.3;
        }
        .st-preview-content { padding:15px; font-size:12px; }
        .st-preview-footer {
          padding:9px 12px;
          color:#fff;
          font-size:10px;
          text-align:center;
        }
        .st-ticker {
          overflow:hidden;
          white-space:nowrap;
          padding:12px;
          border-radius:10px;
          background:var(--st-brand);
          color:#fff;
          font-size:13px;
        }
        .st-ticker span {
          display:inline-block;
          min-width:max-content;
          padding-left:100%;
          animation:st-marquee linear infinite;
        }
        @keyframes st-marquee {
          from { transform:translateX(0); }
          to { transform:translateX(-100%); }
        }
        .st-unit-heading {
          display:flex;
          align-items:center;
          gap:10px;
          padding-bottom:13px;
          margin-bottom:17px;
          border-bottom:1px solid #edf2f7;
        }
        .st-unit-number {
          width:30px;
          height:30px;
          display:grid;
          place-items:center;
          border-radius:9px;
          background:#eff6ff;
          color:#1d4ed8;
          font-size:13px;
          font-weight:800;
        }
        .st-unit-heading h5 { margin:0; font-size:15px; font-weight:800; color:#172554; }
        .st-admin-tag {
          padding:5px 9px;
          border-radius:20px;
          background:#fff7ed;
          color:#c2410c;
          font-size:10px;
          font-weight:800;
        }
        .st-two-fields {
          display:grid;
          grid-template-columns:1fr 1fr;
          gap:12px;
        }
        .st-bottom-save {
          position:sticky;
          bottom:12px;
          z-index:5;
          display:flex;
          justify-content:flex-end;
          padding:12px;
          margin-top:16px;
          border:1px solid #e6edf7;
          border-radius:14px;
          background:rgba(255,255,255,.92);
          box-shadow:0 8px 25px rgba(30,64,175,.10);
          backdrop-filter:blur(10px);
        }
        @media (max-width:900px) {
          .settings-modern { padding:20px; }
          .st-grid { grid-template-columns:1fr; }
        }
        @media (max-width:600px) {
          .settings-modern { padding:13px; }
          .st-heading h2 { font-size:20px; }
          .st-tabs { display:grid; grid-template-columns:1fr 1fr; }
          .st-tab { padding:10px 7px; font-size:12px; }
          .st-panel { padding:17px; }
          .st-two-fields { grid-template-columns:1fr; gap:0; }
          .st-heading-icon { width:41px; height:41px; }
        }
      `}</style>

      {/* Page heading */}
      <div className="st-heading">
        <div>
          <h2>ការកំណត់ប្រព័ន្ធ (Settings)</h2>
          <p>
            គ្រប់គ្រងសុវត្ថិភាព រូបរាងប្រព័ន្ធ បាតទំព័រ និងរបាយការណ៍ប្រចាំខែ
          </p>
        </div>
        <div className="st-heading-icon">⚙️</div>
      </div>

      {/* Notice */}
      {notice.text && (
        <div className={`st-alert ${notice.type}`} role="alert">
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice({ type: '', text: '' })}>
            ×
          </button>
        </div>
      )}

      {/* Tabs */}
      <nav className="st-tabs">
        {tabs
          .filter(tab => isAdmin || tab.id === 'security')
          .map(tab => (
            <button
              type="button"
              key={tab.id}
              className={`st-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="st-tab-icon">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
      </nav>

      {/* SECURITY */}
      {activeTab === 'security' && (
        <div className="st-grid">
          <Panel>
            <PanelTitle
              icon="🔑"
              title="ប្តូរពាក្យសម្ងាត់ផ្ទាល់ខ្លួន"
              description="Change your account password"
            />

            <form onSubmit={savePassword}>
              <Field label="ពាក្យសម្ងាត់បច្ចុប្បន្ន">
                <input
                  className="st-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password.current_password}
                  onChange={e => setPassword(p => ({ ...p, current_password: e.target.value }))}
                  placeholder="បញ្ចូលពាក្យសម្ងាត់បច្ចុប្បន្ន"
                  required
                />
              </Field>

              <Field label="ពាក្យសម្ងាត់ថ្មី">
                <input
                  className="st-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password.password}
                  onChange={e => setPassword(p => ({ ...p, password: e.target.value }))}
                  placeholder="បញ្ចូលពាក្យសម្ងាត់ថ្មី"
                  minLength={8}
                  required
                />
              </Field>

              <Field label="បញ្ជាក់ពាក្យសម្ងាត់ថ្មី">
                <input
                  className="st-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password.password_confirmation}
                  onChange={e => setPassword(p => ({ ...p, password_confirmation: e.target.value }))}
                  placeholder="បញ្ចូលពាក្យសម្ងាត់ថ្មីម្តងទៀត"
                  required
                />
              </Field>

              <label className="d-flex align-items-center gap-2 mb-3 small">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={e => setShowPassword(e.target.checked)}
                />
                បង្ហាញពាក្យសម្ងាត់
              </label>

              <SaveButton busy={busy === 'password'}>
                ប្តូរពាក្យសម្ងាត់
              </SaveButton>
            </form>
          </Panel>

          {isAdmin && (
            <Panel>
              <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                <PanelTitle
                  icon="🛡️"
                  title="Reset ពាក្យសម្ងាត់អ្នកប្រើប្រាស់"
                  description="Admin user password reset"
                />
                <span className="st-admin-tag">ADMIN ONLY</span>
              </div>

              <form onSubmit={saveResetPassword}>
                <Field label="ជ្រើសរើសអ្នកប្រើប្រាស់">
                  <select
                    className="st-input"
                    value={reset.id}
                    onChange={e => setReset(p => ({ ...p, id: e.target.value }))}
                    required
                  >
                    <option value="">-- ជ្រើសរើសអ្នកប្រើប្រាស់ --</option>
                    {users.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.email})
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="ពាក្យសម្ងាត់ថ្មី">
                  <input
                    className="st-input"
                    type="password"
                    minLength={8}
                    value={reset.password}
                    onChange={e => setReset(p => ({ ...p, password: e.target.value }))}
                    placeholder="បញ្ចូលពាក្យសម្ងាត់ថ្មី"
                    required
                  />
                </Field>

                <div className="small text-muted mb-3">
                  ផ្នែកនេះអនុញ្ញាតតែ Admin ប៉ុណ្ណោះ។
                </div>

                <button
                  className="st-save"
                  type="submit"
                  disabled={busy === 'reset'}
                >
                  {busy === 'reset' ? 'កំពុងកំណត់...' : '🔒 Reset ពាក្យសម្ងាត់'}
                </button>
              </form>
            </Panel>
          )}
        </div>
      )}

      {/* APPEARANCE */}
      {activeTab === 'appearance' && isAdmin && (
        <div className="st-grid">
          <Panel>
            <PanelTitle
              icon="🎨"
              title="រូបរាង និងម៉ាកប្រព័ន្ធ"
              description="Appearance & Branding"
            />

            <form onSubmit={saveAppearance}>
              <div className="st-switch-row">
                <div>
                  <strong>Dark Mode</strong>
                  <small>ប្តូររូបរាងប្រព័ន្ធងងឹត / ភ្លឺ</small>
                </div>
                <input
                  className="st-switch"
                  type="checkbox"
                  checked={dark}
                  onChange={e => setDark(e.target.checked)}
                />
              </div>

              <Field label="ឈ្មោះប្រព័ន្ធ (System Name)">
                <input
                  className="st-input"
                  value={appearance.name}
                  onChange={e => updateAppearance('name', e.target.value)}
                  maxLength={60}
                  required
                />
              </Field>

              <Field label="Logo ប្រព័ន្ធ (PNG / JPG)">
                <div className="st-logo-row">
                  <div className="st-logo-preview">
                    {logoPreview ? (
                      <img src={logoPreview} alt="Logo preview" />
                    ) : (
                      'LOGO'
                    )}
                  </div>
                  <div className="flex-grow-1">
                    <input
                      className="st-input"
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={handleLogoChange}
                    />
                    <small>ទំហំរូបភាពត្រូវស្ថិតក្នុងកម្រិតដែលប្រព័ន្ធអនុញ្ញាត។</small>
                    {logoPreview && (
                      <button
                        type="button"
                        className="btn btn-link text-danger p-0 mt-1 small"
                        onClick={removeLogo}
                      >
                        លុប Logo ចេញ
                      </button>
                    )}
                  </div>
                </div>
              </Field>

              <Field label="ពណ៌ប្រព័ន្ធ (Theme Color)">
                <div className="st-colors mb-3">
                  {COLORS.map(color => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Select ${color}`}
                      className={`st-swatch ${appearance.color.toLowerCase() === color ? 'selected' : ''}`}
                      style={{ background: color }}
                      onClick={() => updateAppearance('color', color)}
                    />
                  ))}
                </div>

                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <input
                    className="st-color-picker"
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(appearance.color) ? appearance.color : '#0d6efd'}
                    onChange={e => updateAppearance('color', e.target.value)}
                  />
                  <input
                    className="st-input"
                    style={{ maxWidth: 140 }}
                    value={appearance.color}
                    onChange={e => updateAppearance('color', e.target.value)}
                    placeholder="#0d6efd"
                    maxLength={7}
                  />
                </div>
              </Field>

              <div className="st-two-fields">
                <Field label="ពុម្ពអក្សរខ្មែរ">
                  <select
                    className="st-input"
                    value={appearance.khmer_font}
                    onChange={e => updateAppearance('khmer_font', e.target.value)}
                  >
                    {KHMER_FONTS.map(font => (
                      <option key={font} value={font}>{font}</option>
                    ))}
                  </select>
                </Field>

                <Field label="ពុម្ពអក្សរឡាតាំង">
                  <select
                    className="st-input"
                    value={appearance.latin_font}
                    onChange={e => updateAppearance('latin_font', e.target.value)}
                  >
                    {LATIN_FONTS.map(font => (
                      <option key={font} value={font}>{font}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="st-switch-row">
                <div>
                  <strong>Gradient Background</strong>
                  <small>ប្រើពណ៌ Gradient នៅ Header Preview</small>
                </div>
                <input
                  className="st-switch"
                  type="checkbox"
                  checked={appearance.gradient}
                  onChange={e => updateAppearance('gradient', e.target.checked)}
                />
              </div>

              <SaveButton busy={busy === 'appearance'}>
                រក្សាទុករូបរាងប្រព័ន្ធ
              </SaveButton>
            </form>
          </Panel>

          <Panel>
            <PanelTitle
              icon="👁️"
              title="មើលគំរូផ្ទាល់"
              description="Live appearance preview"
            />

            <div
              className="st-preview"
              style={{
                fontFamily: `"${appearance.khmer_font}", "${appearance.latin_font}", sans-serif`,
                background: dark ? '#0f172a' : '#fff',
                color: dark ? '#f8fafc' : '#172033',
              }}
            >
              <div
                className="st-preview-header"
                style={{ background: previewBackground }}
              >
                <div className="st-preview-logo">
                  {logoPreview ? (
                    <img src={logoPreview} alt="" />
                  ) : (
                    'IT'
                  )}
                </div>
                {appearance.name || 'ITF SYSTEM'}
              </div>

              <div className="st-preview-body">
                <div className="st-preview-sidebar">
                  <div>▰ Dashboard</div>
                  <div>▰ Users</div>
                  <div>▰ Reports</div>
                  <div>▰ Settings</div>
                </div>
                <div className="st-preview-content">
                  <strong>សួស្តី! នេះជាគំរូប្រព័ន្ធ</strong>
                  <p className="mt-2 mb-3 opacity-75">
                    Khmer: {appearance.khmer_font}
                    <br />
                    Latin: {appearance.latin_font}
                  </p>
                  <span
                    className="badge rounded-pill px-3 py-2"
                    style={{ background: appearance.color, color: '#fff' }}
                  >
                    ប៊ូតុងគំរូ
                  </span>
                </div>
              </div>

              <div
                className="st-preview-footer"
                style={{ background: appearance.color }}
              >
                ITF SYSTEM · Footer Preview
              </div>
            </div>

            <div className="mt-4 p-3 rounded-3" style={{ background: '#f8fafc' }}>
              <div className="small fw-bold text-dark mb-2">ព័ត៌មាន Theme</div>
              <div className="small text-muted">
                ពណ៌៖ {appearance.color}
                <br />
                របៀប៖ {dark ? 'Dark Mode' : 'Light Mode'}
                <br />
                Gradient៖ {appearance.gradient ? 'Enabled' : 'Disabled'}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* FOOTER */}
      {activeTab === 'footer' && isAdmin && (
        <div className="st-grid">
          <Panel>
            <PanelTitle
              icon="📢"
              title="ការកំណត់បាតទំព័រ"
              description="Footer Ticker Settings"
            />

            <form onSubmit={saveFooter}>
              <div className="st-switch-row">
                <div>
                  <strong>បង្ហាញ Footer Ticker</strong>
                  <small>បើក ឬបិទអត្ថបទរត់នៅបាតទំព័រ</small>
                </div>
                <input
                  className="st-switch"
                  type="checkbox"
                  checked={footer.enabled}
                  onChange={e => updateFooter('enabled', e.target.checked)}
                />
              </div>

              <Field
                label="អត្ថបទបាតទំព័រ"
                hint={`${footer.text.length}/300 តួអក្សរ`}
              >
                <textarea
                  className="st-input st-textarea"
                  rows={4}
                  maxLength={300}
                  value={footer.text}
                  onChange={e => updateFooter('text', e.target.value)}
                  placeholder="បញ្ចូលលេខទូរស័ព្ទ ឬសេចក្តីជូនដំណឹង..."
                />
              </Field>

              <Field label="ល្បឿនរត់ (Ticker Speed)">
                <select
                  className="st-input"
                  value={footer.speed}
                  onChange={e => updateFooter('speed', e.target.value)}
                >
                  {SPEEDS.map(speed => (
                    <option key={speed.value} value={speed.value}>
                      {speed.label}
                    </option>
                  ))}
                </select>
              </Field>

              <SaveButton busy={busy === 'footer'}>
                រក្សាទុកបាតទំព័រ
              </SaveButton>
            </form>
          </Panel>

          <Panel>
            <PanelTitle
              icon="📺"
              title="មើលគំរូ Footer"
              description="Live ticker preview"
            />

            {footer.enabled && footer.text.trim() ? (
              <div
                className="st-ticker"
                style={{ background: appearance.color }}
              >
                <span style={{ animationDuration: selectedSpeed }}>
                  {footer.text}
                </span>
              </div>
            ) : (
              <div className="p-4 rounded-3 text-center small text-muted" style={{ background: '#f8fafc' }}>
                Footer ត្រូវបានបិទ ឬមិនទាន់មានអត្ថបទ។
              </div>
            )}

            <div className="mt-4 p-3 rounded-3" style={{ background: '#f8fafc' }}>
              <div className="small fw-bold mb-2">ស្ថានភាព Footer</div>
              <div className="d-flex justify-content-between small mb-2">
                <span className="text-muted">បង្ហាញ Footer</span>
                <strong>{footer.enabled ? 'បើក' : 'បិទ'}</strong>
              </div>
              <div className="d-flex justify-content-between small">
                <span className="text-muted">ល្បឿន</span>
                <strong>{SPEEDS.find(s => s.value === footer.speed)?.label}</strong>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* MONTHLY REPORT DEFAULTS */}
      {activeTab === 'report' && isAdmin && (
        <form onSubmit={saveDefaults}>
          <div className="st-grid">
            <Panel>
              <div className="st-unit-heading">
                <span className="st-unit-number">01</span>
                <div>
                  <h5>ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា</h5>
                  <small className="text-muted">IT Technical Office</small>
                </div>
              </div>

              <Field label="ក្បាលរបាយការណ៍">
                <textarea
                  className="st-input st-textarea"
                  rows={3}
                  value={defaults.it_office.report_header}
                  onChange={e => updateReport('it_office', 'report_header', e.target.value)}
                  placeholder="បញ្ចូលក្បាលរបាយការណ៍..."
                />
              </Field>

              <Field label="ឈ្មោះអ្នកគ្រប់គ្រង">
                <input
                  className="st-input"
                  value={defaults.it_office.manager_name}
                  onChange={e => updateReport('it_office', 'manager_name', e.target.value)}
                  placeholder="ឈ្មោះអ្នកគ្រប់គ្រង"
                />
              </Field>

              <Field label="លេខទូរស័ព្ទ">
                <input
                  className="st-input"
                  value={defaults.it_office.phone}
                  onChange={e => updateReport('it_office', 'phone', e.target.value)}
                  placeholder="លេខទូរស័ព្ទ"
                />
              </Field>

              <Field label="តួនាទីអ្នកចុះហត្ថលេខា">
                <textarea
                  className="st-input st-textarea"
                  rows={2}
                  value={defaults.it_office.signer_title}
                  onChange={e => updateReport('it_office', 'signer_title', e.target.value)}
                  placeholder="តួនាទីអ្នកចុះហត្ថលេខា"
                />
              </Field>

              <Field label="ឈ្មោះអ្នកចុះហត្ថលេខា">
                <input
                  className="st-input"
                  value={defaults.it_office.signer_name}
                  onChange={e => updateReport('it_office', 'signer_name', e.target.value)}
                  placeholder="ឈ្មោះអ្នកចុះហត្ថលេខា"
                />
              </Field>
            </Panel>

            <Panel>
              <div className="st-unit-heading">
                <span className="st-unit-number">02</span>
                <div>
                  <h5>មហាវិទ្យាល័យព័ត៌មានវិទ្យា</h5>
                  <small className="text-muted">Faculty of Information Technology</small>
                </div>
              </div>

              <Field label="ក្បាលរបាយការណ៍">
                <textarea
                  className="st-input st-textarea"
                  rows={3}
                  value={defaults.it_faculty.report_header}
                  onChange={e => updateReport('it_faculty', 'report_header', e.target.value)}
                  placeholder="បញ្ចូលក្បាលរបាយការណ៍..."
                />
              </Field>

              <Field label="ឈ្មោះអ្នកគ្រប់គ្រង">
                <input
                  className="st-input"
                  value={defaults.it_faculty.manager_name}
                  onChange={e => updateReport('it_faculty', 'manager_name', e.target.value)}
                  placeholder="ឈ្មោះអ្នកគ្រប់គ្រង"
                />
              </Field>

              <Field label="លេខទូរស័ព្ទ">
                <input
                  className="st-input"
                  value={defaults.it_faculty.phone}
                  onChange={e => updateReport('it_faculty', 'phone', e.target.value)}
                  placeholder="លេខទូរស័ព្ទ"
                />
              </Field>

              <Field label="តួនាទីអ្នកចុះហត្ថលេខា">
                <textarea
                  className="st-input st-textarea"
                  rows={2}
                  value={defaults.it_faculty.signer_title}
                  onChange={e => updateReport('it_faculty', 'signer_title', e.target.value)}
                  placeholder="តួនាទីអ្នកចុះហត្ថលេខា"
                />
              </Field>

              <Field label="ឈ្មោះអ្នកចុះហត្ថលេខា">
                <input
                  className="st-input"
                  value={defaults.it_faculty.signer_name}
                  onChange={e => updateReport('it_faculty', 'signer_name', e.target.value)}
                  placeholder="ឈ្មោះអ្នកចុះហត្ថលេខា"
                />
              </Field>
            </Panel>
          </div>

          <div className="st-bottom-save">
            <SaveButton busy={busy === 'report'}>
              រក្សាទុកលំនាំដើមរបាយការណ៍
            </SaveButton>
          </div>
        </form>
      )}
    </div>
  )
}
