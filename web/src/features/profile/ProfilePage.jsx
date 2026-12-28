import { useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when } from '../../shared/format'
import { resizeImage } from '../../shared/image'
import Avatar from '../../shared/components/Avatar'
import './ProfilePage.css'

export default function ProfilePage({ user, refresh }) {
  const [name, setName] = useState(user.name)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(work, done) {
    setMessage('')
    setBusy(true)

    try {
      await work()
      await refresh()
      setMessage(done)
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const save = e => {
    e.preventDefault()

    run(
      () => api('/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),
      tr('Profile updated')
    )
  }

  function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''

    if (!file) return

    run(async () => {
      const image = await resizeImage(file, 256, true)

      await api('/profile/avatar', {
        method: 'PUT',
        body: JSON.stringify({ image }),
      })
    }, tr('Photo updated'))
  }

  const remove = () => {
    run(
      () => api('/profile/avatar', { method: 'DELETE' }),
      tr('Photo removed')
    )
  }

  const roles = user.roles || []
  const permissions = user.permissions || []

  return (
    <div className="profile-page">

      {/* Page Heading */}
      <div className="profile-heading">
        <div>
          <div className="profile-eyebrow">
            <i className="bi bi-person-circle" />
            ACCOUNT SETTINGS
          </div>

          <h2>{tr('My Profile')}</h2>

          <p>{tr('Manage your personal information and account settings')}</p>
        </div>

        <div className="profile-heading-icon">
          <i className="bi bi-person-gear" />
        </div>
      </div>

      {message && (
        <div className="profile-message">
          <i className="bi bi-info-circle-fill" />
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Close"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>
      )}

      <div className="row g-4">

        {/* Profile Card */}
        <div className="col-xl-4 col-lg-5">
          <div className="profile-glass-card profile-user-card">

            <div className="profile-cover">
              <div className="profile-cover-decoration profile-cover-decoration-one" />
              <div className="profile-cover-decoration profile-cover-decoration-two" />

              <span className="profile-cover-label">
                <i className="bi bi-shield-check" />
                ACCOUNT PROFILE
              </span>
            </div>

            <div className="profile-user-content">

              <div className="profile-avatar-wrapper">
                <Avatar
                  src={user.avatar}
                  name={user.name}
                  size={120}
                />

                <span className="profile-avatar-status" />
              </div>

              <h4>{user.name}</h4>
              <p className="profile-user-email">{user.email}</p>

              <div className="profile-role-list">
                {roles.length > 0 ? (
                  roles.map(role => (
                    <span className="profile-role-badge" key={role.id}>
                      <i className="bi bi-patch-check-fill" />
                      {role.name}
                    </span>
                  ))
                ) : (
                  <span className="profile-role-badge">
                    {tr('No role assigned')}
                  </span>
                )}
              </div>

              <div className="profile-avatar-actions">
                <label
                  className={`profile-btn profile-btn-primary ${busy ? 'is-disabled' : ''}`}
                >
                  <i className="bi bi-camera-fill" />
                  {tr('Change photo')}

                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={pick}
                    disabled={busy}
                  />
                </label>

                {user.avatar && (
                  <button
                    type="button"
                    className="profile-btn profile-btn-danger"
                    disabled={busy}
                    onClick={remove}
                  >
                    <i className="bi bi-trash3" />
                    {tr('Remove photo')}
                  </button>
                )}
              </div>

              <div className="profile-user-footer">
                <i className="bi bi-lock-fill" />
                {tr('Your account information is protected')}
              </div>

            </div>
          </div>
        </div>

        {/* Account Information */}
        <div className="col-xl-8 col-lg-7">

          <div className="profile-glass-card profile-info-card">

            <div className="profile-card-heading">
              <div className="profile-card-heading-icon">
                <i className="bi bi-person-vcard-fill" />
              </div>

              <div>
                <h5>{tr('Personal Information')}</h5>
                <p>{tr('Update your account details')}</p>
              </div>
            </div>

            <form onSubmit={save}>
              <div className="profile-form-grid">

                <div className="profile-form-field">
                  <label>{tr('Name')}</label>

                  <div className="profile-input-wrapper">
                    <i className="bi bi-person" />

                    <input
                      type="text"
                      required
                      maxLength="255"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder={tr('Enter your name')}
                    />
                  </div>
                </div>

                <div className="profile-form-field">
                  <label>{tr('Email')}</label>

                  <div className="profile-input-wrapper profile-input-readonly">
                    <i className="bi bi-envelope" />

                    <input
                      type="email"
                      value={user.email || ''}
                      readOnly
                    />

                    <i className="bi bi-lock-fill profile-input-lock" />
                  </div>
                </div>

              </div>

              <div className="profile-form-actions">
                <span className="profile-form-hint">
                  <i className="bi bi-info-circle" />
                  {tr('Keep your profile information up to date')}
                </span>

                <button
                  type="submit"
                  className="profile-save-btn"
                  disabled={busy || !name.trim()}
                >
                  {busy ? (
                    <>
                      <span className="spinner-border spinner-border-sm" />
                      {tr('Saving...')}
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check2-circle" />
                      {tr('Save Changes')}
                    </>
                  )}
                </button>
              </div>
            </form>

            <div className="profile-divider" />

            {/* Account Activity */}
            <div className="profile-card-heading profile-activity-heading">
              <div className="profile-card-heading-icon profile-icon-violet">
                <i className="bi bi-clock-history" />
              </div>

              <div>
                <h5>{tr('Account Activity')}</h5>
                <p>{tr('Your account information and activity')}</p>
              </div>
            </div>

            <div className="profile-activity-grid">

              <div className="profile-activity-item">
                <div className="profile-activity-icon profile-activity-blue">
                  <i className="bi bi-calendar-check" />
                </div>

                <div>
                  <span>{tr('Member since')}</span>
                  <strong>
                    {user.created_at ? when(user.created_at) : '—'}
                  </strong>
                </div>
              </div>

              <div className="profile-activity-item">
                <div className="profile-activity-icon profile-activity-green">
                  <i className="bi bi-box-arrow-in-right" />
                </div>

                <div>
                  <span>{tr('Last login')}</span>
                  <strong>
                    {user.last_login ? when(user.last_login) : tr('Never')}
                  </strong>
                </div>
              </div>

            </div>
          </div>

          {/* Permissions */}
          <div className="profile-glass-card profile-permissions-card">

            <div className="profile-card-heading">
              <div className="profile-card-heading-icon profile-icon-orange">
                <i className="bi bi-shield-lock-fill" />
              </div>

              <div>
                <h5>{tr('Permissions')}</h5>
                <p>{tr('Your assigned system access permissions')}</p>
              </div>

              <span className="profile-permission-count">
                {permissions.length}
              </span>
            </div>

            {permissions.length > 0 ? (
              <div className="profile-permission-list">
                {permissions.map(permission => (
                  <span className="profile-permission-badge" key={permission}>
                    <i className="bi bi-check-circle-fill" />
                    {permission}
                  </span>
                ))}
              </div>
            ) : (
              <div className="profile-empty-permissions">
                <i className="bi bi-shield-exclamation" />
                <span>{tr('No permissions assigned')}</span>
              </div>
            )}

            <div className="profile-permission-footer">
              <i className="bi bi-info-circle" />
              {tr('Contact your administrator to change your permissions')}
            </div>

          </div>

        </div>
      </div>
    </div>
  )
}
