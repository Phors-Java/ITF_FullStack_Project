
import { getToken } from '../../shared/auth'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import './BackupPage.css'

const formatSize = value => {
  const kb = Number(value || 0)
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} GB`
  if (kb >= 1024) return `${(kb / 1024).toFixed(2)} MB`
  return `${kb.toLocaleString()} KB`
}

const formatDate = value => {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function StatCard({ label, value, detail, icon, tone }) {
  return (
    <div className={`backup-stat ${tone}`}>
      <div className="backup-stat-content">
        <div className="backup-stat-icon">
          <i className={`bi ${icon}`} />
        </div>
        <div className="backup-stat-info">
          <div className="backup-stat-label">{label}</div>
          <div className="backup-stat-value">{value}</div>
          <div className="backup-stat-detail">{detail}</div>
        </div>
      </div>
      <span className="backup-stat-decoration" />
    </div>
  )
}

export default function BackupPage() {
  const [rows, setRows] = useState([])
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('error')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState('')
  const [password, setPassword] = useState('')
  const [downloading, setDownloading] = useState('')

  const load = async () => {
    try {
      const data = await api('/backups')
      setRows(Array.isArray(data) ? data : [])
      return true
    } catch (e) {
      setMessage(e.message || 'Unable to load backups')
      setMessageType('error')
      return false
    }
  }

  useEffect(() => {
    load()
  }, [])

  const totalSize = useMemo(
    () => rows.reduce((sum, row) => sum + Number(row.size_kb || 0), 0),
    [rows]
  )

  const largestBackup = useMemo(
    () => rows.reduce(
      (largest, row) =>
        Number(row.size_kb || 0) > Number(largest?.size_kb || 0)
          ? row
          : largest,
      null
    ),
    [rows]
  )

  async function act(work, successMessage = '') {
    setBusy(true)
    setMessage('')
    try {
      await work()
      await load()
      if (successMessage) {
        setMessage(successMessage)
        setMessageType('success')
      }
    } catch (e) {
      setMessage(e.message || 'Operation failed')
      setMessageType('error')
    } finally {
      setBusy(false)
    }
  }

  function restore(e) {
    e.preventDefault()

    if (!target || !password) return

    act(async () => {
      const res = await api(`/backups/${encodeURIComponent(target)}/restore`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      })

      setTarget('')
      setPassword('')

      window.alert(
        `Restore completed successfully.\nSafety backup: ${res.safety || 'Created'}`
      )

      window.location.reload()
    })
  }

  async function download(name) {
    setDownloading(name)
    setMessage('')

    try {
      const res = await fetch(
        `/api/v1/backups/${encodeURIComponent(name)}`,
        {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${getToken()}`,
          },
        }
      )

      if (!res.ok) {
        let errorMessage = 'Download failed'
        try {
          const data = await res.json()
          errorMessage = data.message || errorMessage
        } catch {
          // Response was not JSON.
        }
        throw new Error(errorMessage)
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')

      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()

      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage(`Downloaded ${name}`)
      setMessageType('success')
    } catch (e) {
      setMessage(e.message || 'Download failed')
      setMessageType('error')
    } finally {
      setDownloading('')
    }
  }

  function removeBackup(name) {
    const confirmed = window.confirm(
      `Delete backup "${name}"?\n\nThis action cannot be undone.`
    )

    if (!confirmed) return

    act(
      () => api(`/backups/${encodeURIComponent(name)}`, { method: 'DELETE' }),
      'Backup deleted successfully.'
    )
  }

  return (
    <div className="backup-page">
      <header className="backup-header">
        <div className="backup-header-content">
          <div className="backup-eyebrow">
            <i className="bi bi-shield-lock me-2" />
            DATA PROTECTION & RECOVERY
          </div>
          <h2>Backup & Restore</h2>
          <p>Protect your system data and manage database backup files.</p>
        </div>

        <div className="backup-header-actions">
          <button
            className="backup-create-button"
            disabled={busy}
            onClick={() =>
              act(
                () => api('/backups', { method: 'POST' }),
                'Backup created successfully.'
              )
            }
          >
            {busy
              ? <span className="spinner-border spinner-border-sm" />
              : <i className="bi bi-cloud-arrow-up-fill" />}
            {busy ? 'Working...' : 'Create Backup'}
          </button>
        </div>

        <span className="backup-header-orb backup-orb-one" />
        <span className="backup-header-orb backup-orb-two" />
      </header>

      {message && (
        <div className={`backup-message ${messageType}`}>
          <i className={`bi ${messageType === 'success' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'}`} />
          <span>{message}</span>
          <button onClick={() => setMessage('')} aria-label="Dismiss">×</button>
        </div>
      )}

      <section className="backup-stats">
        <StatCard
          label="Total Backups"
          value={rows.length.toLocaleString()}
          detail="Available backup files"
          icon="bi-database-check"
          tone="blue"
        />
        <StatCard
          label="Total Storage"
          value={formatSize(totalSize)}
          detail="Combined backup size"
          icon="bi-hdd-stack"
          tone="violet"
        />
        <StatCard
          label="Largest Backup"
          value={largestBackup ? formatSize(largestBackup.size_kb) : '0 KB'}
          detail={largestBackup?.name || 'No backup available'}
          icon="bi-archive"
          tone="green"
        />
      </section>

      {target && (
        <section className="backup-restore-panel">
          <div className="backup-restore-heading">
            <div className="backup-restore-icon">
              <i className="bi bi-arrow-counterclockwise" />
            </div>
            <div>
              <h5>Confirm Database Restore</h5>
              <p>Review the selected backup before continuing.</p>
            </div>
          </div>

          <div className="backup-warning">
            <i className="bi bi-exclamation-triangle-fill" />
            <div>
              <strong>Warning: This action replaces current data.</strong>
              <span>
                A safety backup of the data before restoration will be saved by the server.
              </span>
            </div>
          </div>

          <div className="backup-selected-file">
            <i className="bi bi-file-earmark-zip" />
            <div>
              <small>Selected backup file</small>
              <strong>{target}</strong>
            </div>
          </div>

          <form onSubmit={restore}>
            <label htmlFor="backup-restore-password">Confirm your account password</label>
            <div className="backup-password-wrap">
              <i className="bi bi-lock" />
              <input
                id="backup-restore-password"
                type="password"
                placeholder="Enter your password"
                required
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>

            <div className="backup-restore-actions">
              <button className="backup-restore-button" disabled={busy}>
                {busy
                  ? <span className="spinner-border spinner-border-sm" />
                  : <i className="bi bi-arrow-counterclockwise" />}
                Restore Database
              </button>
              <button
                type="button"
                className="backup-cancel-button"
                disabled={busy}
                onClick={() => {
                  setTarget('')
                  setPassword('')
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="backup-history-panel">
        <div className="backup-history-header">
          <div className="backup-section-heading">
            <div className="backup-section-icon">
              <i className="bi bi-clock-history" />
            </div>
            <div>
              <h5>Backup History</h5>
              <p>Download, restore or remove existing backup files.</p>
            </div>
          </div>

          <div className="backup-record-count">
            <i className="bi bi-database me-2" />
            {rows.length} files
          </div>
        </div>

        <div className="backup-table-wrap">
          <table className="backup-table">
            <thead>
              <tr>
                <th>Backup File</th>
                <th>File Size</th>
                <th>Size (KB)</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>

            <tbody>
              {rows.map(row => (
                <tr key={row.name}>
                  <td>
                    <div className="backup-file-cell">
                      <div className="backup-file-icon">
                        <i className="bi bi-file-earmark-zip-fill" />
                      </div>
                      <div>
                        <strong>{row.name}</strong>
                        <small>Database backup</small>
                      </div>
                    </div>
                  </td>

                  <td className="backup-size-cell">
                    {formatSize(row.size_kb)}
                  </td>

                  <td className="backup-kb-cell">
                    {Number(row.size_kb || 0).toLocaleString()} KB
                  </td>

                  <td>
                    <div className="backup-row-actions">
                      <button
                        className="backup-action-button download"
                        disabled={Boolean(downloading) || busy}
                        onClick={() => download(row.name)}
                        title="Download backup"
                      >
                        {downloading === row.name
                          ? <span className="spinner-border spinner-border-sm" />
                          : <i className="bi bi-download" />}
                        <span>Download</span>
                      </button>

                      <button
                        className="backup-action-button restore"
                        disabled={busy || Boolean(downloading)}
                        onClick={() => {
                          setTarget(row.name)
                          setPassword('')
                          setMessage('')
                          document.getElementById('backup-restore-password')?.focus()
                        }}
                        title="Restore backup"
                      >
                        <i className="bi bi-arrow-counterclockwise" />
                        <span>Restore</span>
                      </button>

                      <button
                        className="backup-action-button delete"
                        disabled={busy || Boolean(downloading)}
                        onClick={() => removeBackup(row.name)}
                        title="Delete backup"
                      >
                        <i className="bi bi-trash3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {rows.length === 0 && (
                <tr>
                  <td colSpan="4">
                    <div className="backup-empty">
                      <div className="backup-empty-icon">
                        <i className="bi bi-cloud-slash" />
                      </div>
                      <strong>No backup files found</strong>
                      <span>Create your first backup to protect your data.</span>
                      <button
                        disabled={busy}
                        onClick={() =>
                          act(
                            () => api('/backups', { method: 'POST' }),
                            'Backup created successfully.'
                          )
                        }
                      >
                        <i className="bi bi-plus-lg me-2" />
                        Create First Backup
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="backup-history-footer">
          <span>
            <i className="bi bi-info-circle me-2" />
            Always keep a recent backup before making major system changes.
          </span>
          <button
            disabled={busy}
            onClick={load}
            title="Refresh backup list"
          >
            <i className="bi bi-arrow-clockwise me-1" />
            Refresh
          </button>
        </footer>
      </section>
    </div>
  )
}
