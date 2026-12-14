if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

$routes = Get-Content "backend/routes/api.php" -Raw
if (-not $routes.Contains("v1/password")) {
    $routes += @'

Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::patch('v1/password', function (\Illuminate\Http\Request $r) {
        $data = $r->validate([
            'current_password' => 'required|current_password:sanctum',
            'password' => 'required|string|min:8|confirmed|different:current_password',
        ]);
        $user = $r->user();
        $user->forceFill(['password' => \Illuminate\Support\Facades\Hash::make($data['password'])])->save();
        $user->tokens()->where('id', '!=', $user->currentAccessToken()->id)->delete();
        \App\Models\AuditLog::record('password_changed', $user->id);
        return ['message' => 'Password changed'];
    });

    Route::patch('v1/users/{user}/password', function (\Illuminate\Http\Request $r, \App\Models\User $user) {
        abort_unless($r->user()->hasRole('admin'), 403);
        abort_if($user->is($r->user()), 422, 'Use Change password for your own account');
        $data = $r->validate(['password' => 'required|string|min:8']);
        $user->forceFill(['password' => \Illuminate\Support\Facades\Hash::make($data['password'])])->save();
        $user->tokens()->delete();
        \App\Models\AuditLog::record('password_reset', $r->user()->id, $user);
        return ['message' => 'Password reset'];
    })->whereNumber('user');
});
'@
    Save-File "backend/routes/api.php" $routes
}

Save-File "web/src/features/settings/SettingsPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function SettingsPage({ user }) {
  const admin = user.roles?.some(r => r.name === 'admin')
  const [own, setOwn] = useState({ current_password: '', password: '', password_confirmation: '' })
  const [reset, setReset] = useState({ id: '', password: '' })
  const [users, setUsers] = useState([])
  const [message, setMessage] = useState('')
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')

  useEffect(() => { if (admin) api('/users').then(setUsers).catch(e => setMessage(e.message)) }, [])

  function toggleTheme() {
    const theme = dark ? 'light' : 'dark'
    localStorage.setItem('theme', theme)
    document.documentElement.setAttribute('data-bs-theme', theme)
    setDark(!dark)
  }

  async function send(e, path, body, done) {
    e.preventDefault()
    setMessage('')
    try {
      const res = await api(path, { method: 'PATCH', body: JSON.stringify(body) })
      setMessage(res.message)
      done()
    } catch (err) {
      setMessage(err.message)
    }
  }

  const field = (label, value, onChange) => (
    <input className="form-control mb-2" type="password" placeholder={label} required value={value} onChange={e => onChange(e.target.value)} />
  )

  return (
    <div className="mt-4" style={{ maxWidth: 420 }}>
      {message && <div className="alert alert-info">{message}</div>}
      <button className="btn btn-outline-secondary mb-4" onClick={toggleTheme}>{dark ? 'Light mode' : 'Dark mode'}</button>

      <form onSubmit={e => send(e, '/password', own, () => setOwn({ current_password: '', password: '', password_confirmation: '' }))}>
        <h5>Change password</h5>
        {field('Current password', own.current_password, v => setOwn({ ...own, current_password: v }))}
        {field('New password (min 8)', own.password, v => setOwn({ ...own, password: v }))}
        {field('Confirm new password', own.password_confirmation, v => setOwn({ ...own, password_confirmation: v }))}
        <button className="btn btn-primary">Change</button>
      </form>

      {admin && (
        <form className="mt-4" onSubmit={e => send(e, `/users/${reset.id}/password`, { password: reset.password }, () => setReset({ id: '', password: '' }))}>
          <h5>Reset user password</h5>
          <select className="form-select mb-2" required value={reset.id} onChange={e => setReset({ ...reset, id: e.target.value })}>
            <option value="" disabled>Select user</option>
            {users.filter(u => u.id !== user.id).map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select>
          {field('New password (min 8)', reset.password, v => setReset({ ...reset, password: v }))}
          <button className="btn btn-warning">Reset</button>
        </form>
      )}
    </div>
  )
}
'@

$app = Get-Content "web/src/App.jsx" -Raw
if (-not $app.Contains("SettingsPage")) {
    $app = "import SettingsPage from './features/settings/SettingsPage'`r`n" + $app
    $app = $app -replace "(const tabs = [^\r\n]+)", "`$1`r`n  tabs.push('Settings')"
    $app = $app.Replace("{tab === 'Users' &&", "{tab === 'Settings' && <SettingsPage user={user} />}`r`n      {tab === 'Users' &&")
    Save-File "web/src/App.jsx" $app
}

$main = Get-Content "web/src/main.jsx" -Raw
if (-not $main.Contains("data-bs-theme")) {
    $main = $main.Replace("createRoot(", "document.documentElement.setAttribute('data-bs-theme', localStorage.getItem('theme') || 'light')`r`n`r`ncreateRoot(")
    Save-File "web/src/main.jsx" $main
}