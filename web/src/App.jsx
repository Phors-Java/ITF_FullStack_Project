import BrandingForm from './features/settings/BrandingForm'
import { Brand } from './shared/theme/branding'
import InspectionPage from './features/inspection/InspectionPage'
import AuditPage from './features/audit/AuditPage'
import UserAdmin from './features/users/UserAdmin'
import { tr, lang, switchLang } from './shared/i18n'
import Reminders from './features/events/Reminders'
import SettingsPage from './features/settings/SettingsPage'
import BackupPage from './features/backup/BackupPage'
import ReportsPage from './features/reports/ReportsPage'
import { useEffect, useState } from 'react'
import Login from './features/auth/Login'
import UsersPage from './features/users/UsersPage'
import RepairsPage from './features/repairs/RepairsPage'
import CrudPage from './shared/components/CrudPage'
import { api } from './shared/api/client'

const n = (name, label, step) => ({ name, label, type: 'number', step })
const qty = [n('qty_total', 'Total'), n('qty_broken', 'Broken'), { name: 'note', label: 'Note' }]
const pages = {
  Calendar: { resource: 'events', fields: [{ name: 'title', label: 'Title' }, { name: 'event_date', label: 'Event date', type: 'date' }, { name: 'due_date', label: 'Poster deadline', type: 'date' }, { name: 'status', label: 'Status', options: ['planned', 'designing', 'done'] }, { name: 'note', label: 'Note' }] },
  Equipment: { resource: 'equipment', fields: [{ name: 'floor', label: 'Floor' }, { name: 'name', label: 'Equipment' }, n('qty_total', 'Total'), n('qty_repairable', 'Repairable'), n('qty_broken', 'Unrepairable'), { name: 'note', label: 'Note' }] },
  Labs: { resource: 'labs', fields: [{ name: 'lab', label: 'Lab', options: ['LAB1', 'LAB2'] }, { name: 'item', label: 'Item', options: ['student_pc', 'teacher_pc', 'chair'] }, ...qty] },
  Speed: { resource: 'speed', fields: [{ name: 'floor', label: 'Floor' }, n('download_mbps', 'Download Mbps', '0.01'), n('upload_mbps', 'Upload Mbps', '0.01'), n('ping_ms', 'Ping ms'), { name: 'measured_at', label: 'Measured at', type: 'datetime-local' }, { name: 'note', label: 'Note' }] },
}

export default function App() {
  const [user, setUser] = useState(null)
  const [tab, setTab] = useState('Repairs')
  const [loading, setLoading] = useState(!!localStorage.getItem('token'))
  const me = () => api('/auth/me').then(setUser)

  useEffect(() => {
    if (localStorage.getItem('token')) me().catch(() => {}).finally(() => setLoading(false))
  }, [])

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    localStorage.removeItem('token')
    setUser(null)
    setTab('Repairs')
  }

  if (loading) return <p className="text-center mt-5">Loading...</p>
  if (!user) return <Login onLogin={me} />

  const has = role => user.roles?.some(r => r.name === role)
  const tabs = ['Repairs', 'Reports', ...Object.keys(pages), ...(has('admin') ? ['Users', 'Backups', 'Audit'] : [])]
  tabs.push('Inspection', 'Settings')

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div><Brand /><div className="text-muted">{tr('Welcome')}, {user.name}</div></div>
        <div><button className="btn btn-outline-secondary me-2" onClick={switchLang}>{lang === 'km' ? 'EN' : 'KM'}</button><button className="btn btn-outline-danger" onClick={logout}>{tr('Sign out')}</button></div>
      </div>
      <Reminders tab={tab} />
      <ul className="nav nav-tabs">
        {tabs.map(t => (
          <li className="nav-item" key={t}>
            <button className={`nav-link ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{tr(t)}</button>
          </li>
        ))}
      </ul>
      {tab === 'Repairs' && <RepairsPage user={user} />}
      {tab === 'Reports' && <ReportsPage />}
      {tab === 'Backups' && <BackupPage />}
      {tab === 'Settings' && <SettingsPage user={user} />}
      {tab === 'Audit' && <AuditPage />}
      {tab === 'Inspection' && <InspectionPage user={user} />}
      {tab === 'Settings' && has('admin') && <BrandingForm />}
      {tab === 'Users' && <UserAdmin me={user} />}
      {pages[tab] && <CrudPage key={tab} title={tab} canEdit={has('admin') || has('technician')} canDelete={has('admin')} {...pages[tab]} />}
    </div>
  )
}