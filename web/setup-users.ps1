if (-not (Test-Path "package.json")) { Write-Error "Run inside web"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

# /auth/me must return roles
$routes = Get-Content "../backend/routes/api.php" -Raw
if (-not $routes.Contains("user()->load('roles')")) {
    Save-File "../backend/routes/api.php" $routes.Replace('=> $r->user());', '=> $r->user()->load(''roles''));')
}

Save-File "src/features/users/UsersPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function UsersPage({ me }) {
  const [users, setUsers] = useState([])
  const [error, setError] = useState('')

  const load = () => api('/users').then(setUsers).catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  async function toggle(u) {
    if (!window.confirm(`Turn ${u.is_active ? 'OFF' : 'ON'} ${u.name}?`)) return
    setError('')
    try {
      await api(`/users/${u.id}/active`, { method: 'PATCH', body: JSON.stringify({ is_active: !u.is_active }) })
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="mt-4">
      <h5>Users</h5>
      {error && <div className="alert alert-danger">{error}</div>}
      <table className="table table-hover align-middle">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {users.map(u => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.roles.map(r => r.name).join(', ')}</td>
              <td><span className={`badge ${u.is_active ? 'bg-success' : 'bg-secondary'}`}>{u.is_active ? 'ON' : 'OFF'}</span></td>
              <td>
                {u.id !== me.id && (
                  <button className={`btn btn-sm ${u.is_active ? 'btn-outline-danger' : 'btn-outline-success'}`} onClick={() => toggle(u)}>
                    {u.is_active ? 'Turn OFF' : 'Turn ON'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
'@

$app = Get-Content "src/App.jsx" -Raw
if (-not $app.Contains("UsersPage")) {
    $app = "import UsersPage from './features/users/UsersPage'`r`n" + $app
    $app = $app.Replace("<Login onLogin={setUser} />", "<Login onLogin={() => api('/auth/me').then(setUser)} />")
    $app = $app.Replace("Sign out</button>`r`n      </div>", "Sign out</button>`r`n      </div>`r`n      {user.roles?.some(r => r.name === 'admin') && <UsersPage me={user} />}")
    if (-not $app.Contains("<UsersPage")) {
        $app = $app -replace "(Sign out</button>\s*</div>)", "`$1`r`n      {user.roles?.some(r => r.name === 'admin') && <UsersPage me={user} />}"
    }
    Save-File "src/App.jsx" $app
}