
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import UsersPage from './UsersPage'
import './UserAdmin.css'

const empty = {
  name: '',
  email: '',
  password: '',
  role: '',
}

export default function UserAdmin({ me }) {
  const [data, setData] = useState({ roles: [], permissions: [] })
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(empty)
  const [change, setChange] = useState({ id: '', role: '' })
  const [version, setVersion] = useState(0)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [permissionBusy, setPermissionBusy] = useState('')

  const load = async () => {
    try {
      const [r, u] = await Promise.all([
        api('/roles'),
        api('/users'),
      ])

      setData(r)
      setUsers(u)
      setMessage('')
    } catch (e) {
      setMessage(e.message || 'Unable to load user administration data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function send(path, method, body) {
    if (saving) return false

    setMessage('')
    setSaving(true)

    try {
      await api(path, {
        method,
        body: JSON.stringify(body),
      })

      await load()
      setVersion(v => v + 1)
      setMessage(tr('Saved successfully'))
      return true
    } catch (e) {
      setMessage(e.message || 'Operation failed')
      return false
    } finally {
      setSaving(false)
    }
  }

  function updateForm(name, value) {
    setForm(prev => ({ ...prev, [name]: value }))
  }

  function updateChange(name, value) {
    setChange(prev => ({ ...prev, [name]: value }))
  }

  const roleSelect = (value, onChange, id) => (
    <select
      id={id}
      className="form-select ua-input"
      required
      value={value}
      onChange={e => onChange(e.target.value)}
    >
      <option value="" disabled>{tr('Select Role')}</option>
      {data.roles.map(r => (
        <option key={r.id} value={r.name}>
          {r.name}
        </option>
      ))}
    </select>
  )

  async function toggle(role, permission) {
    if (permissionBusy) return

    const names = role.permissions.map(p => p.name)
    const next = names.includes(permission)
      ? names.filter(n => n !== permission)
      : [...names, permission]

    const key = `${role.id}:${permission}`
    setPermissionBusy(key)
    setMessage('')

    try {
      await api(`/roles/${role.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: next }),
      })

      await load()
      setVersion(v => v + 1)
      setMessage(tr('Permissions updated successfully'))
    } catch (e) {
      setMessage(e.message || 'Unable to update permissions')
    } finally {
      setPermissionBusy('')
    }
  }

  const permissionCount = role =>
    role.permissions?.length || 0

  return (
    <div className="user-admin-page">

      {/* Header */}
      <header className="ua-header">
        <div className="ua-header-content">
          <div className="ua-eyebrow">
            <i className="bi bi-shield-lock-fill" />
            {tr('SYSTEM ADMINISTRATION')}
          </div>

          <h2>{tr('User & Role Management')}</h2>

          <p>
            {tr('Manage accounts, assign roles and control system permissions.')}
          </p>
        </div>

        <button
          type="button"
          className="ua-refresh-btn"
          onClick={load}
          disabled={loading || saving || !!permissionBusy}
        >
          <i className={`bi bi-arrow-clockwise ${loading ? 'ua-spin' : ''}`} />
          {tr('Refresh')}
        </button>
      </header>

      {/* Message */}
      {message && (
        <div className="ua-message" role="status">
          <i className="bi bi-info-circle-fill" />
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Close message"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>
      )}

      {/* Overview */}
      <div className="ua-overview">
        <div className="ua-overview-card">
          <div className="ua-overview-icon blue">
            <i className="bi bi-people-fill" />
          </div>
          <div>
            <span>{tr('Total Users')}</span>
            <strong>{users.length}</strong>
          </div>
        </div>

        <div className="ua-overview-card">
          <div className="ua-overview-icon violet">
            <i className="bi bi-shield-check" />
          </div>
          <div>
            <span>{tr('System Roles')}</span>
            <strong>{data.roles.length}</strong>
          </div>
        </div>

        <div className="ua-overview-card">
          <div className="ua-overview-icon green">
            <i className="bi bi-key-fill" />
          </div>
          <div>
            <span>{tr('Available Permissions')}</span>
            <strong>{data.permissions.length}</strong>
          </div>
        </div>
      </div>

      {/* Create User */}
      <section className="ua-panel">
        <div className="ua-panel-heading">
          <div className="ua-heading-icon blue">
            <i className="bi bi-person-plus-fill" />
          </div>

          <div>
            <h5>{tr('Create New User')}</h5>
            <p>{tr('Register a new account and assign an initial role.')}</p>
          </div>
        </div>

        <form
          className="ua-create-form"
          onSubmit={async e => {
            e.preventDefault()

            if (await send('/users', 'POST', form)) {
              setForm(empty)
            }
          }}
        >
          <div className="ua-field">
            <label htmlFor="ua-name">{tr('Full Name')}</label>
            <div className="ua-input-wrap">
              <i className="bi bi-person" />
              <input
                id="ua-name"
                className="form-control ua-input"
                type="text"
                placeholder={tr('Enter full name')}
                required
                maxLength={255}
                value={form.name}
                onChange={e => updateForm('name', e.target.value)}
              />
            </div>
          </div>

          <div className="ua-field">
            <label htmlFor="ua-email">{tr('Email Address')}</label>
            <div className="ua-input-wrap">
              <i className="bi bi-envelope" />
              <input
                id="ua-email"
                className="form-control ua-input"
                type="email"
                placeholder={tr('Enter email address')}
                required
                value={form.email}
                onChange={e => updateForm('email', e.target.value)}
              />
            </div>
          </div>

          <div className="ua-field">
            <label htmlFor="ua-password">{tr('Password')}</label>
            <div className="ua-input-wrap">
              <i className="bi bi-lock" />
              <input
                id="ua-password"
                className="form-control ua-input"
                type="password"
                placeholder={tr('Minimum 8 characters')}
                minLength={8}
                required
                value={form.password}
                onChange={e => updateForm('password', e.target.value)}
              />
            </div>
          </div>

          <div className="ua-field">
            <label htmlFor="ua-role">{tr('Assign Role')}</label>
            {roleSelect(
              form.role,
              role => updateForm('role', role),
              'ua-role'
            )}
          </div>

          <div className="ua-form-action">
            <button
              type="submit"
              className="ua-primary-btn"
              disabled={saving || loading || data.roles.length === 0}
            >
              {saving ? (
                <span className="ua-button-spinner" />
              ) : (
                <i className="bi bi-plus-lg" />
              )}
              {saving ? tr('Saving...') : tr('Create User')}
            </button>
          </div>
        </form>
      </section>

      {/* Change Role */}
      <section className="ua-panel">
        <div className="ua-panel-heading">
          <div className="ua-heading-icon violet">
            <i className="bi bi-person-gear" />
          </div>

          <div>
            <h5>{tr('Change User Role')}</h5>
            <p>{tr('Update the assigned role of an existing account.')}</p>
          </div>
        </div>

        <form
          className="ua-change-form"
          onSubmit={e => {
            e.preventDefault()
            send(`/users/${change.id}/role`, 'PATCH', {
              role: change.role,
            })
          }}
        >
          <div className="ua-field ua-user-select">
            <label htmlFor="ua-change-user">{tr('Select User')}</label>
            <select
              id="ua-change-user"
              className="form-select ua-input"
              required
              value={change.id}
              onChange={e => {
                const selected = users.find(
                  u => String(u.id) === e.target.value
                )

                setChange({
                  id: e.target.value,
                  role: selected?.roles?.[0]?.name || '',
                })
              }}
            >
              <option value="" disabled>{tr('Choose an account')}</option>
              {users
                .filter(u => u.id !== me?.id)
                .map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
            </select>
          </div>

          <div className="ua-field ua-role-select">
            <label htmlFor="ua-change-role">{tr('New Role')}</label>
            {roleSelect(
              change.role,
              role => updateChange('role', role),
              'ua-change-role'
            )}
          </div>

          <div className="ua-form-action">
            <button
              type="submit"
              className="ua-secondary-btn"
              disabled={saving || !change.id || !change.role}
            >
              <i className="bi bi-arrow-repeat" />
              {tr('Update Role')}
            </button>
          </div>
        </form>
      </section>

      {/* User List */}
      <section className="ua-users-section">
        <div className="ua-section-title">
          <div>
            <span className="ua-section-label">{tr('ACCOUNT DIRECTORY')}</span>
            <h4>{tr('User Accounts')}</h4>
            <p>{tr('Manage account status and review assigned roles.')}</p>
          </div>
        </div>

        <UsersPage key={version} me={me} />
      </section>

      {/* Role Permissions */}
      <section className="ua-panel ua-permissions-panel">
        <div className="ua-panel-heading">
          <div className="ua-heading-icon green">
            <i className="bi bi-shield-lock-fill" />
          </div>

          <div>
            <h5>{tr('Role Permissions')}</h5>
            <p>{tr('Choose which permissions are available to each role.')}</p>
          </div>
        </div>

        {loading ? (
          <div className="ua-loading">
            <span className="ua-loader" />
            <p>{tr('Loading roles and permissions...')}</p>
          </div>
        ) : (
          <div className="ua-permissions-grid">
            {data.roles
              .filter(role => role.name !== 'admin')
              .map(role => (
                <div className="ua-role-card" key={role.id}>
                  <div className="ua-role-card-header">
                    <div className="ua-role-avatar">
                      <i className="bi bi-shield-check" />
                    </div>

                    <div className="ua-role-info">
                      <h6>{role.name}</h6>
                      <span>
                        {permissionCount(role)} {tr('permissions enabled')}
                      </span>
                    </div>

                    <span className="ua-role-lock">
                      <i className="bi bi-sliders" />
                    </span>
                  </div>

                  <div className="ua-permission-list">
                    {data.permissions.map(permission => {
                      const checked = role.permissions.some(
                        p => p.name === permission
                      )

                      const busy =
                        permissionBusy === `${role.id}:${permission}`

                      return (
                        <label
                          className={`ua-permission-item ${checked ? 'checked' : ''}`}
                          key={permission}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!!permissionBusy || saving}
                            onChange={() => toggle(role, permission)}
                          />

                          <span className="ua-custom-check">
                            {checked && <i className="bi bi-check-lg" />}
                          </span>

                          <span className="ua-permission-name">
                            {permission}
                          </span>

                          {busy && (
                            <span className="ua-permission-spinner" />
                          )}
                        </label>
                      )
                    })}
                  </div>
                </div>
              ))}

            {data.roles.filter(role => role.name !== 'admin').length === 0 && (
              <div className="ua-no-roles">
                <i className="bi bi-shield-x" />
                <p>{tr('No configurable roles available.')}</p>
              </div>
            )}
          </div>
        )}

        <div className="ua-security-note">
          <i className="bi bi-info-circle-fill" />
          <span>
            {tr('The admin role is excluded from this permission editor to protect system administration access.')}
          </span>
        </div>
      </section>

    </div>
  )
}
