if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

# ---------- backend ----------
Save-File "backend/database/migrations/2030_01_10_000000_create_user_avatars.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_avatars', function (Blueprint $t) {
            $t->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $t->longText('image');
            $t->timestamp('updated_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_avatars');
    }
};
'@

Save-File "backend/app/Modules/Auth/Controllers/AuthController.php" @'
<?php

namespace App\Modules\Auth\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
            'remember' => 'sometimes|boolean',
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password) || ! $user->is_active) {
            AuditLog::record('login_failed', $user?->id, null, null, ['email' => $data['email']]);

            return response()->json(['message' => 'Invalid login'], 401);
        }

        AuditLog::record('login', $user->id);
        // Clients that do not send "remember" (the mobile app) keep a 30-day token.
        $expires = $request->boolean('remember', true) ? now()->addDays(30) : now()->addHours(12);

        return ['token' => $user->createToken('api', ['*'], $expires)->plainTextToken, 'user' => $user];
    }

    public function logout(Request $request)
    {
        AuditLog::record('logout', $request->user()->id);
        $request->user()->currentAccessToken()->delete();

        return ['message' => 'Logged out'];
    }
}
'@

Save-File "backend/app/Modules/Users/Controllers/ProfileController.php" @'
<?php

namespace App\Modules\Users\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Permission;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ProfileController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();
        $isAdmin = $user->hasRole('admin');
        $permissions = $isAdmin
            ? Permission::orderBy('name')->pluck('name')
            : DB::table('permissions as p')
                ->join('permission_role as pr', 'pr.permission_id', '=', 'p.id')
                ->join('role_user as ru', 'ru.role_id', '=', 'pr.role_id')
                ->where('ru.user_id', $user->id)->distinct()->orderBy('p.name')->pluck('p.name');

        $login = DB::table('audit_logs')->where('user_id', $user->id)->where('action', 'login')
            ->orderByDesc('id')->skip(1)->limit(1)->value('created_at');

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'created_at' => $user->created_at,
            'roles' => $user->roles()->get(['roles.id', 'roles.name']),
            'permissions' => $permissions,
            'is_admin' => $isAdmin,
            'avatar' => DB::table('user_avatars')->where('user_id', $user->id)->value('image'),
            'last_login' => $login ? Carbon::parse($login)->toIso8601String() : null,
        ];
    }

    public function update(Request $request)
    {
        $data = $request->validate(['name' => 'required|string|max:255']);
        $old = ['name' => $request->user()->name];
        $request->user()->forceFill($data)->save();
        AuditLog::record('profile_updated', $request->user()->id, $request->user(), $old, $data);

        return ['message' => 'Profile updated'];
    }
}
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/profile/avatar")) {
    $routes += @'

Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::put('v1/profile/avatar', function (\Illuminate\Http\Request $r) {
        $data = $r->validate(['image' => ['required', 'string', 'max:400000', 'regex:#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#']]);
        $binary = base64_decode(substr($data['image'], strpos($data['image'], ',') + 1), true);
        $info = $binary ? @getimagesizefromstring($binary) : false;
        abort_unless($info && in_array($info['mime'], ['image/png', 'image/jpeg', 'image/webp'], true), 422, 'Invalid image');
        \Illuminate\Support\Facades\DB::table('user_avatars')->updateOrInsert(['user_id' => $r->user()->id], ['image' => $data['image'], 'updated_at' => now()]);
        \App\Models\AuditLog::record('avatar_updated', $r->user()->id);
        return ['message' => 'Saved'];
    });

    Route::delete('v1/profile/avatar', function (\Illuminate\Http\Request $r) {
        \Illuminate\Support\Facades\DB::table('user_avatars')->where('user_id', $r->user()->id)->delete();
        \App\Models\AuditLog::record('avatar_removed', $r->user()->id);
        return ['message' => 'Removed'];
    });
});
'@
    Save-File "backend/routes/api.php" $routes
}

# ---------- web helpers ----------
Save-File "web/src/shared/auth.js" @'
const KEY = 'token'

export const getToken = () => localStorage.getItem(KEY) || sessionStorage.getItem(KEY)

export function clearToken() {
  localStorage.removeItem(KEY)
  sessionStorage.removeItem(KEY)
}

// remember = true keeps the login after the browser closes; false ends it with the tab/browser.
export function setToken(token, remember) {
  clearToken()
  ;(remember ? localStorage : sessionStorage).setItem(KEY, token)
}

export const savedEmail = () => localStorage.getItem('remember_email') || ''

export function forgetFace() {
  ['remember_email', 'remember_name', 'remember_avatar'].forEach(k => localStorage.removeItem(k))
}
'@

Save-File "web/src/shared/image.js" @'
// Shrinks a picture in the browser and returns a small JPEG data URL.
export function resizeImage(file, max = 480, square = false) {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return reject(new Error('Use a PNG, JPG or WEBP image'))
    if (file.size > 8000000) return reject(new Error('Image must be under 8 MB'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const side = Math.min(img.width, img.height)
      const sw = square ? side : img.width
      const sh = square ? side : img.height
      const sx = square ? (img.width - side) / 2 : 0
      const sy = square ? (img.height - side) / 2 : 0
      const scale = Math.min(1, max / Math.max(sw, sh))
      const w = Math.round(sw * scale)
      const h = Math.round(sh * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Cannot read this image')) }
    img.src = url
  })
}
'@

Save-File "web/src/shared/components/Avatar.jsx" @'
export default function Avatar({ src, name = '', size = 36 }) {
  const style = { width: size, height: size, fontSize: size * 0.42 }
  if (src) return <img src={src} alt={name} className="avatar" style={{ ...style, objectFit: 'cover' }} />
  return <span className="avatar" style={style}>{name?.[0]?.toUpperCase()}</span>
}
'@

# use the helper everywhere a token was read from localStorage
$p = "web/src/shared/api/client.js"
$c = Read-File $p
if (-not $c.Contains("getToken")) {
    $c = $c.Replace("localStorage.getItem('token')", "getToken()").Replace("localStorage.removeItem('token')", "clearToken()")
    Save-File $p "import { getToken, clearToken } from './auth'`r`n$c"
}
$p = "web/src/features/backup/BackupPage.jsx"
$c = Read-File $p
if (-not $c.Contains("getToken")) {
    $c = $c.Replace("localStorage.getItem('token')", "getToken()")
    Save-File $p "import { getToken } from '../../shared/auth'`r`n$c"
}

# ---------- login screen ----------
Save-File "web/src/features/auth/login.css" @'
.login-bg {
  min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 1.5rem;
  position: relative; overflow: hidden; color: #fff;
  background: linear-gradient(120deg, #0b1020, color-mix(in srgb, var(--brand) 55%, #0b1020), #1b1464, #0b1020);
  background-size: 400% 400%; animation: loginShift 18s ease infinite;
}
.login-blob { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .55; animation: loginFloat 14s ease-in-out infinite; }
.login-blob.b1 { width: 380px; height: 380px; background: var(--brand); top: -90px; left: -90px; }
.login-blob.b2 { width: 320px; height: 320px; background: #7c3aed; bottom: -90px; right: -60px; animation-delay: -4s; }
.login-blob.b3 { width: 240px; height: 240px; background: #06b6d4; top: 55%; left: 58%; animation-delay: -8s; }
.login-tools { position: absolute; top: 1rem; right: 1rem; z-index: 2; }
.login-card {
  position: relative; z-index: 1; width: 100%; max-width: 410px; padding: 2rem; border-radius: 1.25rem;
  background: rgba(255, 255, 255, .1); border: 1px solid rgba(255, 255, 255, .25);
  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 20px 60px rgba(0, 0, 0, .35); animation: loginRise .6s ease both;
}
.login-card .form-control { background: rgba(255, 255, 255, .12); border: 1px solid rgba(255, 255, 255, .25); color: #fff; }
.login-card .form-control::placeholder { color: rgba(255, 255, 255, .6); }
.login-card .form-control:focus { background: rgba(255, 255, 255, .18); border-color: #fff; box-shadow: 0 0 0 .2rem rgba(255, 255, 255, .15); }
.login-card .input-group-text { background: rgba(255, 255, 255, .12); border: 1px solid rgba(255, 255, 255, .25); color: #fff; }
.login-card .btn-eye { border: 1px solid rgba(255, 255, 255, .25); background: rgba(255, 255, 255, .12); color: #fff; }
.login-card .form-check-input { background-color: rgba(255, 255, 255, .15); border-color: rgba(255, 255, 255, .5); }
.login-card .form-check-input:checked { background-color: var(--brand); border-color: #fff; }
.login-btn {
  border: 0; color: #fff; font-weight: 600; padding: .7rem; border-radius: .75rem;
  background: linear-gradient(135deg, var(--brand), #7c3aed); transition: transform .15s, box-shadow .15s;
}
.login-btn:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(0, 0, 0, .35); color: #fff; }
.login-btn:disabled { opacity: .7; }
@keyframes loginShift { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
@keyframes loginFloat { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(40px, -30px) scale(1.12); } }
@keyframes loginRise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .login-bg, .login-blob, .login-card { animation: none; } }
'@

Save-File "web/src/features/auth/Login.jsx" @'
import { useState } from 'react'
import { api } from '../../shared/api/client'
import { setToken, savedEmail, forgetFace } from '../../shared/auth'
import { tr, lang, switchLang } from '../../shared/i18n'
import { Brand } from '../../shared/theme/branding'
import Avatar from '../../shared/components/Avatar'
import './login.css'

export default function Login({ onLogin }) {
  const remembered = savedEmail()
  const [email, setEmail] = useState(remembered)
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(!!remembered)
  const [caps, setCaps] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [face, setFace] = useState(remembered ? { name: localStorage.getItem('remember_name'), image: localStorage.getItem('remember_avatar') } : null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password, remember }) })
      setToken(data.token, remember)
      if (remember) localStorage.setItem('remember_email', email.trim())
      else forgetFace()
      await onLogin()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  function notYou() {
    forgetFace()
    setFace(null)
    setEmail('')
    setRemember(false)
  }

  return (
    <div className="login-bg" data-bs-theme="dark">
      <div className="login-blob b1" /><div className="login-blob b2" /><div className="login-blob b3" />
      <div className="login-tools"><button type="button" className="btn btn-sm btn-outline-light" onClick={switchLang}>{lang === 'km' ? 'EN' : 'KM'}</button></div>

      <form className="login-card" onSubmit={submit}>
        <div className="d-flex justify-content-center mb-3"><Brand /></div>

        {face?.name ? (
          <div className="text-center mb-3">
            <Avatar src={face.image} name={face.name} size={84} />
            <div className="mt-2 fw-semibold">{tr('Welcome back')}, {face.name}</div>
            <button type="button" className="btn btn-link btn-sm text-white-50 p-0" onClick={notYou}>{tr('Not you?')}</button>
          </div>
        ) : (
          <p className="text-center text-white-50 mb-4">{tr('Sign in to continue')}</p>
        )}

        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        <div className="input-group mb-3">
          <span className="input-group-text"><i className="bi bi-envelope" /></span>
          <input className="form-control" type="email" required autoComplete="username" placeholder={tr('Email')} value={email} onChange={e => setEmail(e.target.value)} />
        </div>

        <div className="input-group mb-1">
          <span className="input-group-text"><i className="bi bi-lock" /></span>
          <input className="form-control" type={show ? 'text' : 'password'} required autoComplete="current-password" placeholder={tr('Password')}
            value={password} onChange={e => setPassword(e.target.value)} onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} />
          <button type="button" className="btn btn-eye" onClick={() => setShow(!show)} aria-label={tr(show ? 'Hide password' : 'Show password')} title={tr(show ? 'Hide password' : 'Show password')}>
            <i className={`bi bi-${show ? 'eye-slash' : 'eye'}`} />
          </button>
        </div>
        <div className="small text-warning mb-2" style={{ minHeight: 20 }}>{caps && <><i className="bi bi-capslock" /> {tr('Caps Lock is on')}</>}</div>

        <label className="form-check mb-3">
          <input className="form-check-input" type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
          <span className="form-check-label">{tr('Remember me')}</span>
        </label>

        <button className="btn login-btn w-100" disabled={busy}>
          {busy ? <><span className="spinner-border spinner-border-sm me-2" />{tr('Signing in...')}</> : tr('Sign in')}
        </button>
      </form>
    </div>
  )
}
'@

# ---------- profile page ----------
Save-File "web/src/features/profile/ProfilePage.jsx" @'
import { useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { when } from '../../shared/format'
import { resizeImage } from '../../shared/image'
import Avatar from '../../shared/components/Avatar'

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

  const save = e => { e.preventDefault(); run(() => api('/profile', { method: 'PATCH', body: JSON.stringify({ name }) }), tr('Profile updated')) }

  function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    run(async () => {
      const image = await resizeImage(file, 256, true)
      await api('/profile/avatar', { method: 'PUT', body: JSON.stringify({ image }) })
    }, tr('Photo updated'))
  }

  const remove = () => run(() => api('/profile/avatar', { method: 'DELETE' }), tr('Photo removed'))

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm border-0 text-center p-4">
          <div className="mx-auto mb-3"><Avatar src={user.avatar} name={user.name} size={120} /></div>
          <h5 className="mb-1">{user.name}</h5>
          <div className="text-muted">{user.email}</div>
          <div className="mt-2">{user.roles.map(r => <span key={r.id} className="badge text-bg-primary me-1">{r.name}</span>)}</div>
          <div className="d-flex gap-2 justify-content-center mt-3">
            <label className={`btn btn-sm btn-outline-primary mb-0 ${busy ? 'disabled' : ''}`}>
              <i className="bi bi-camera" /> {tr('Change photo')}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} disabled={busy} />
            </label>
            {user.avatar && <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={remove}><i className="bi bi-trash" /> {tr('Remove photo')}</button>}
          </div>
        </div>
      </div>
      <div className="col-lg-8">
        <div className="card shadow-sm border-0 p-4 mb-4">
          {message && <div className="alert alert-info">{message}</div>}
          <form onSubmit={save} className="row g-2 align-items-end">
            <div className="col-md-8">
              <label className="form-label small mb-0">{tr('Name')}</label>
              <input className="form-control" required maxLength="255" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="col-md-4"><button className="btn btn-primary w-100" disabled={busy}>{tr('Save')}</button></div>
          </form>
          <dl className="row mt-4 mb-0">
            <dt className="col-sm-4">{tr('Email')}</dt><dd className="col-sm-8">{user.email}</dd>
            <dt className="col-sm-4">{tr('Member since')}</dt><dd className="col-sm-8">{when(user.created_at)}</dd>
            <dt className="col-sm-4">{tr('Last login')}</dt><dd className="col-sm-8">{user.last_login ? when(user.last_login) : tr('Never')}</dd>
          </dl>
        </div>
        <div className="card shadow-sm border-0 p-4">
          <h6>{tr('Permissions')}</h6>
          <div>{user.permissions.map(p => <span key={p} className="badge text-bg-secondary me-1 mb-1">{p}</span>)}</div>
        </div>
      </div>
    </div>
  )
}
'@

# ---------- app shell ----------
Save-File "web/src/App.jsx" @'
import { useEffect, useState } from 'react'
import Login from './features/auth/Login'
import NotificationBell from './features/notifications/NotificationBell'
import Avatar from './shared/components/Avatar'
import { api } from './shared/api/client'
import { getToken, clearToken } from './shared/auth'
import { tr, lang, switchLang } from './shared/i18n'
import { Brand } from './shared/theme/branding'
import { modules } from './shared/modules'

const current = () => window.location.hash.replace(/^#\/?/, '') || 'dashboard'

export default function App() {
  const [user, setUser] = useState(null)
  const [route, setRoute] = useState(current())
  const [loading, setLoading] = useState(!!getToken())
  const [menu, setMenu] = useState(false)
  const [account, setAccount] = useState(false)
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')

  const load = () => api('/profile').then(setUser)

  useEffect(() => {
    if (getToken()) load().catch(() => {}).finally(() => setLoading(false))
    const onHash = () => { setRoute(current()); setAccount(false) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // keep the face for the "Welcome back" login screen (only when "Remember me" was ticked)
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

  if (loading) return <p className="text-center mt-5">Loading...</p>
  if (!user) return <Login onLogin={load} />

  const allowed = m => user.is_admin || (!m.admin && (!m.perm || user.permissions.includes(m.perm)))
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
        <div className="p-3 border-bottom"><Brand /></div>
        <nav className="p-2">
          {groups.map(g => (
            <div key={g} className="mb-2">
              <div className="side-heading">{tr(g)}</div>
              {visible.filter(m => m.group === g && !m.hidden).map(m => (
                <a key={m.id} href={`#/${m.id}`} className={`side-link ${active.id === m.id ? 'active' : ''}`} onClick={() => setMenu(false)}>
                  <i className={`bi bi-${m.icon}`} /> <span>{tr(m.label)}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {menu && <div className="app-backdrop" onClick={() => setMenu(false)} />}

      <div className="app-content">
        <header className="app-topbar">
          <button className="btn btn-outline-secondary d-lg-none" onClick={() => setMenu(true)} aria-label="Menu"><i className="bi bi-list" /></button>
          <h5 className="mb-0 me-auto">{tr(active.label)}</h5>
          <button className="btn btn-outline-secondary" onClick={switchLang}>{lang === 'km' ? 'EN' : 'KM'}</button>
          <button className="btn btn-outline-secondary" onClick={toggleTheme} title={tr(dark ? 'Light mode' : 'Dark mode')}><i className={`bi bi-${dark ? 'sun' : 'moon-stars'}`} /></button>
          <NotificationBell />
          <div className="position-relative">
            <button className="p-0 border-0 bg-transparent rounded-circle" onClick={() => setAccount(!account)} aria-label={tr('Profile')}>
              <Avatar src={user.avatar} name={user.name} size={38} />
            </button>
            {account && (
              <div className="card shadow position-absolute end-0 mt-2" style={{ width: 240, zIndex: 1050 }}>
                <div className="p-3 border-bottom d-flex align-items-center gap-2">
                  <Avatar src={user.avatar} name={user.name} size={46} />
                  <div className="text-truncate">
                    <div className="fw-semibold text-truncate">{user.name}</div>
                    <div className="small text-muted text-truncate">{user.email}</div>
                  </div>
                </div>
                <a className="side-link m-1" href="#/profile" onClick={() => setAccount(false)}><i className="bi bi-person-circle" /> {tr('Profile')}</a>
                <button className="side-link m-1 text-danger border-0 bg-transparent" onClick={logout}><i className="bi bi-box-arrow-right" /> {tr('Sign out')}</button>
              </div>
            )}
          </div>
        </header>
        <main className="app-main" key={active.id}>{active.render(props)}</main>
      </div>
    </div>
  )
}
'@

Push-Location backend
php artisan migrate
Pop-Location