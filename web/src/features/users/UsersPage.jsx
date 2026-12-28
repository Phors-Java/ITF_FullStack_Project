
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import './UsersPage.css'

export default function UsersPage({ me }) {
  const [users, setUsers] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  async function load() {
    setError('')
    try {
      const data = await api('/users')
      setUsers(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(e.message || 'Unable to load users')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function toggle(u) {
    if (busyId !== null) return

    const action = u.is_active ? 'OFF' : 'ON'

    if (!window.confirm(`Turn ${action} ${u.name}?`)) return

    setError('')
    setBusyId(u.id)

    try {
      await api(`/users/${u.id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({
          is_active: !u.is_active,
        }),
      })

      await load()
    } catch (e) {
      setError(e.message || 'Unable to update user status')
    } finally {
      setBusyId(null)
    }
  }

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter(u => u.is_active).length,
    inactive: users.filter(u => !u.is_active).length,
    roles: new Set(users.flatMap(u => (u.roles || []).map(r => r.name))).size,
  }), [users])

  const filteredUsers = useMemo(() => {
    const keyword = search.trim().toLowerCase()

    return users.filter(u => {
      const matchesSearch =
        !keyword ||
        [u.name, u.email, ...(u.roles || []).map(r => r.name)]
          .filter(Boolean)
          .some(value => String(value).toLowerCase().includes(keyword))

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && u.is_active) ||
        (statusFilter === 'inactive' && !u.is_active)

      return matchesSearch && matchesStatus
    })
  }, [users, search, statusFilter])

  return (
    <div className="users-page">
      <div className="users-page-header">
        <div>
          <div className="users-eyebrow">
            <i className="bi bi-shield-lock-fill" />
            {tr('ADMINISTRATION')}
          </div>

          <h2>{tr('User Management')}</h2>

          <p>{tr('Manage system accounts, roles and account access.')}</p>
        </div>

        <button
          type="button"
          className="users-refresh-btn"
          onClick={load}
          disabled={loading}
        >
          <i className={`bi bi-arrow-clockwise ${loading ? 'users-spinning' : ''}`} />
          {tr('Refresh')}
        </button>
      </div>

      {error && (
        <div className="users-error">
          <i className="bi bi-exclamation-triangle-fill" />
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <i className="bi bi-x-lg" />
          </button>
        </div>
      )}

      <div className="users-stats-grid">
        <div className="users-stat-card users-stat-total">
          <div className="users-stat-icon">
            <i className="bi bi-people-fill" />
          </div>
          <div className="users-stat-info">
            <span>{tr('Total Users')}</span>
            <strong>{stats.total}</strong>
          </div>
          <i className="bi bi-people users-stat-watermark" />
        </div>

        <div className="users-stat-card users-stat-active">
          <div className="users-stat-icon">
            <i className="bi bi-person-check-fill" />
          </div>
          <div className="users-stat-info">
            <span>{tr('Active Accounts')}</span>
            <strong>{stats.active}</strong>
          </div>
          <i className="bi bi-check-circle users-stat-watermark" />
        </div>

        <div className="users-stat-card users-stat-inactive">
          <div className="users-stat-icon">
            <i className="bi bi-person-x-fill" />
          </div>
          <div className="users-stat-info">
            <span>{tr('Inactive Accounts')}</span>
            <strong>{stats.inactive}</strong>
          </div>
          <i className="bi bi-slash-circle users-stat-watermark" />
        </div>

        <div className="users-stat-card users-stat-roles">
          <div className="users-stat-icon">
            <i className="bi bi-shield-check" />
          </div>
          <div className="users-stat-info">
            <span>{tr('Different Roles')}</span>
            <strong>{stats.roles}</strong>
          </div>
          <i className="bi bi-shield users-stat-watermark" />
        </div>
      </div>

      <section className="users-panel">
        <div className="users-panel-header">
          <div>
            <h5>
              <i className="bi bi-person-lines-fill" />
              {tr('System Users')}
            </h5>
            <p>{tr('View and manage registered accounts.')}</p>
          </div>

          <span className="users-count-badge">
            {filteredUsers.length} {tr('Users')}
          </span>
        </div>

        <div className="users-toolbar">
          <div className="users-search">
            <i className="bi bi-search" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={tr('Search name, email or role...')}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <i className="bi bi-x-circle-fill" />
              </button>
            )}
          </div>

          <div className="users-filter">
            <i className="bi bi-funnel" />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              aria-label="Filter account status"
            >
              <option value="all">{tr('All Status')}</option>
              <option value="active">{tr('Active')}</option>
              <option value="inactive">{tr('Inactive')}</option>
            </select>
          </div>
        </div>

        <div className="users-table-wrap">
          <table className="users-table">
            <thead>
              <tr>
                <th>{tr('User')}</th>
                <th>{tr('Email Address')}</th>
                <th>{tr('Role')}</th>
                <th>{tr('Account Status')}</th>
                <th className="users-action-heading">{tr('Action')}</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="5">
                    <div className="users-empty">
                      <span className="users-loader" />
                      <p>{tr('Loading users...')}</p>
                    </div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="5">
                    <div className="users-empty">
                      <i className="bi bi-people" />
                      <strong>{tr('No users found')}</strong>
                      <p>{tr('Try changing your search or filter.')}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map(u => {
                  const isMe = u.id === me?.id
                  const isBusy = busyId === u.id

                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="users-identity">
                          <div className="users-avatar">
                            {(u.name || '?').trim().charAt(0).toUpperCase()}
                          </div>
                          <div className="users-identity-info">
                            <strong>{u.name}</strong>
                            {isMe && (
                              <span className="users-you-badge">
                                {tr('You')}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="users-email">
                          <i className="bi bi-envelope" />
                          {u.email}
                        </span>
                      </td>

                      <td>
                        <div className="users-role-list">
                          {(u.roles || []).length > 0 ? (
                            u.roles.map(r => (
                              <span className="users-role-badge" key={r.id}>
                                <i className="bi bi-shield-check" />
                                {r.name}
                              </span>
                            ))
                          ) : (
                            <span className="users-no-role">
                              {tr('No role')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <span className={`users-status ${u.is_active ? 'is-active' : 'is-inactive'}`}>
                          <span />
                          {u.is_active ? tr('Active') : tr('Inactive')}
                        </span>
                      </td>

                      <td className="users-action-cell">
                        {isMe ? (
                          <span className="users-protected">
                            <i className="bi bi-lock-fill" />
                            {tr('Protected')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`users-toggle-btn ${u.is_active ? 'turn-off' : 'turn-on'}`}
                            onClick={() => toggle(u)}
                            disabled={busyId !== null}
                          >
                            {isBusy ? (
                              <span className="users-button-loader" />
                            ) : (
                              <i className={`bi ${u.is_active ? 'bi-person-x' : 'bi-person-check'}`} />
                            )}
                            {isBusy
                              ? tr('Updating...')
                              : u.is_active
                                ? tr('Turn OFF')
                                : tr('Turn ON')}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="users-panel-footer">
          <span>
            {tr('Showing')} <strong>{filteredUsers.length}</strong> {tr('of')}{' '}
            <strong>{users.length}</strong> {tr('users')}
          </span>

          <span>
            <i className="bi bi-shield-lock" />
            {tr('Your own account is protected.')}
          </span>
        </div>
      </section>
    </div>
  )
}
