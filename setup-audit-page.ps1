if (-not (Test-Path "web/package.json")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "web/src/features/audit/AuditPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function AuditPage() {
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({ data: [], last_page: 1 })
  const [names, setNames] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    api('/users').then(u => setNames(Object.fromEntries(u.map(x => [x.id, x.name])))).catch(e => setError(e.message))
  }, [])
  useEffect(() => {
    api(`/audit-logs?page=${page}`).then(setResult).catch(e => setError(e.message))
  }, [page])

  const time = v => new Date(v).toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh' })
  const json = v => (v ? JSON.stringify(v) : '-')

  return (
    <div className="mt-4">
      {error && <div className="alert alert-danger">{error}</div>}
      <div className="table-responsive">
        <table className="table table-sm">
          <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Target</th><th>Old</th><th>New</th><th>IP</th><th>Device</th></tr></thead>
          <tbody>
            {result.data.map(l => (
              <tr key={l.id}>
                <td className="text-nowrap">{time(l.created_at)}</td>
                <td>{names[l.user_id] || '-'}</td>
                <td>{l.action}</td>
                <td>{l.target_type ? `${l.target_type} #${l.target_id}` : '-'}</td>
                <td className="small text-break">{json(l.old_values)}</td>
                <td className="small text-break">{json(l.new_values)}</td>
                <td>{l.ip}</td>
                <td className="small text-truncate" style={{ maxWidth: 160 }} title={l.user_agent}>{l.user_agent}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn btn-outline-secondary me-2" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <button className="btn btn-outline-secondary me-2" disabled={page >= result.last_page} onClick={() => setPage(page + 1)}>Next</button>
      <span className="text-muted">Page {page} of {result.last_page}</span>
    </div>
  )
}
'@

$app = Get-Content "web/src/App.jsx" -Raw
if (-not $app.Contains("AuditPage")) {
    $app = "import AuditPage from './features/audit/AuditPage'`r`n" + $app
    $app = $app.Replace("['Users', 'Backups']", "['Users', 'Backups', 'Audit']")
    $app = $app.Replace("{tab === 'Users' &&", "{tab === 'Audit' && <AuditPage />}`r`n      {tab === 'Users' &&")
    Save-File "web/src/App.jsx" $app
}