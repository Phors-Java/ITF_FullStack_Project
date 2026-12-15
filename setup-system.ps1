if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}
function Swap($code, $old, $new) {
    if (-not $code.Contains($old)) { Write-Warning "Not found: $old" }
    $code.Replace($old, $new)
}

Save-File "backend/database/migrations/2030_01_08_000000_create_settings_table.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('settings', function (Blueprint $t) {
            $t->string('key')->primary();
            $t->longText('value')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('settings');
    }
};
'@

Save-File "backend/app/Modules/Backup/Services/BackupService.php" @'
<?php

namespace App\Modules\Backup\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

class BackupService
{
    private static function client(string $tool)
    {
        $db = config('database.connections.mysql');
        $xampp = "C:\\xampp\\mysql\\bin\\$tool.exe";
        $process = Process::env([
            'MYSQL_PWD' => (string) $db['password'],
            'SystemRoot' => getenv('SystemRoot') ?: 'C:\Windows',
        ])->timeout(300);
        $args = [file_exists($xampp) ? $xampp : $tool, '--host=' . $db['host'], '--port=' . $db['port'], '--user=' . $db['username']];

        return [$process, $args, $db['database']];
    }

    public static function run(?int $userId = null): string
    {
        File::ensureDirectoryExists(storage_path('app/backups'));
        $name = 'backup_' . now('Asia/Phnom_Penh')->format('Ymd_His') . '.sql';
        $path = storage_path("app/backups/$name");
        [$process, $args, $database] = self::client('mysqldump');

        $result = $process->run([...$args, '--single-transaction', '--result-file=' . $path, $database]);
        if ($result->failed()) {
            File::delete($path);
            throw new \RuntimeException('Backup failed: ' . $result->errorOutput());
        }
        AuditLog::record('backup_created', $userId, null, null, ['file' => $name]);

        return $name;
    }

    private static function import(string $path): void
    {
        Artisan::call('db:wipe', ['--force' => true]);
        [$process, $args, $database] = self::client('mysql');
        $result = $process->input(File::get($path))->run([...$args, $database]);
        if ($result->failed()) {
            throw new \RuntimeException($result->errorOutput());
        }
    }

    public static function restore(string $name, int $userId): string
    {
        set_time_limit(600);
        $safety = self::run($userId);
        try {
            self::import(storage_path("app/backups/$name"));
        } catch (\Throwable $e) {
            self::import(storage_path("app/backups/$safety"));
            throw new \RuntimeException('Restore failed, previous data kept: ' . $e->getMessage());
        }
        Artisan::call('migrate', ['--force' => true]);
        AuditLog::record('backup_restored', $userId, null, null, ['file' => $name, 'safety_copy' => $safety]);

        return $safety;
    }
}
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/branding")) {
    $routes += @'

Route::get('v1/branding', fn () => \Illuminate\Support\Facades\DB::table('settings')->pluck('value', 'key'));

Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::post('v1/branding', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        $data = $r->validate([
            'name' => 'required|string|max:60',
            'color' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'khmer_font' => 'required|in:Siemreap,Battambang,Kantumruy Pro,Noto Sans Khmer',
            'latin_font' => 'required|in:Segoe UI,Arial,Times New Roman',
            'gradient' => 'required|boolean',
            'logo' => ['nullable', 'string', 'max:1400000', 'regex:#^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$#'],
        ]);
        if (empty($data['logo'])) unset($data['logo']);
        foreach ($data as $key => $value) {
            \Illuminate\Support\Facades\DB::table('settings')->updateOrInsert(['key' => $key], ['value' => (string) $value]);
        }
        \App\Models\AuditLog::record('branding_updated', $r->user()->id, null, null, collect($data)->except('logo')->all());
        return ['message' => 'Saved'];
    });

    Route::delete('v1/data/{resource}/{id}', function (\Illuminate\Http\Request $r, string $resource, int $id) use ($admin) {
        $admin($r);
        $table = ['equipment' => 'equipment', 'labs' => 'lab_items', 'speed' => 'speed_logs', 'events' => 'events'][$resource] ?? abort(404);
        $old = \Illuminate\Support\Facades\DB::table($table)->find($id);
        abort_unless($old, 404);
        \Illuminate\Support\Facades\DB::table($table)->where('id', $id)->delete();
        \App\Models\AuditLog::record("{$resource}_deleted", $r->user()->id, null, (array) $old);
        return ['message' => 'Deleted'];
    })->whereNumber('id');

    Route::delete('v1/repairs/{ticket}', function (\Illuminate\Http\Request $r, \App\Modules\Repairs\Models\RepairTicket $ticket) use ($admin) {
        $admin($r);
        \App\Models\AuditLog::record('repair_deleted', $r->user()->id, $ticket, $ticket->toArray());
        $ticket->delete();
        return ['message' => 'Deleted'];
    });

    Route::delete('v1/backups/{name}', function (\Illuminate\Http\Request $r, string $name) use ($admin) {
        $admin($r);
        $path = storage_path("app/backups/$name");
        abort_unless(is_file($path), 404);
        unlink($path);
        \App\Models\AuditLog::record('backup_deleted', $r->user()->id, null, ['file' => $name]);
        return ['message' => 'Deleted'];
    })->where('name', 'backup_[0-9_]+\.sql');

    Route::post('v1/backups/{name}/restore', function (\Illuminate\Http\Request $r, string $name) use ($admin) {
        $admin($r);
        $r->validate(['password' => 'required|current_password:sanctum']);
        abort_unless(is_file(storage_path("app/backups/$name")), 404);
        return ['safety' => \App\Modules\Backup\Services\BackupService::restore($name, $r->user()->id)];
    })->where('name', 'backup_[0-9_]+\.sql')->middleware('throttle:5,1');
});
'@
    Save-File "backend/routes/api.php" $routes
}

Save-File "web/src/shared/theme/branding.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../api/client'

export let branding = { name: 'Campus IT', color: '#0d6efd', khmer_font: 'Siemreap', latin_font: 'Segoe UI', gradient: '0' }

function apply() {
  const { name, color: c, khmer_font: km, latin_font: latin, gradient } = branding
  const link = document.getElementById('brand-font') || document.head.appendChild(Object.assign(document.createElement('link'), { id: 'brand-font', rel: 'stylesheet' }))
  link.href = `https://fonts.googleapis.com/css2?family=${km.replaceAll(' ', '+')}&display=swap`
  const style = document.getElementById('brand-style') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'brand-style' }))
  const button = ['bg', 'border-color', 'hover-bg', 'hover-border-color', 'active-bg', 'active-border-color', 'disabled-bg', 'disabled-border-color'].map(k => `--bs-btn-${k}:${c}`).join(';')
  style.textContent = `:root{--bs-body-font-family:'${latin}','${km}',sans-serif}
.btn-primary{${button}} .btn-primary:hover{filter:brightness(.9)}
.nav-tabs .nav-link{color:${c}} .nav-tabs .nav-link.active{border-top:3px solid ${c}}
${gradient === '1' ? `body{background-image:linear-gradient(180deg,${c}40,transparent 320px);background-repeat:no-repeat}` : ''}`
  document.title = name
  window.dispatchEvent(new Event('branding'))
}

export async function loadBranding() {
  try { branding = { ...branding, ...(await api('/branding')) } } catch { /* keep defaults */ }
  apply()
}

export function Brand() {
  const [b, setB] = useState(branding)
  useEffect(() => {
    const update = () => setB(branding)
    window.addEventListener('branding', update)
    update()
    return () => window.removeEventListener('branding', update)
  }, [])
  return (
    <div className="d-flex align-items-center gap-2">
      {b.logo && <img src={b.logo} alt="" style={{ height: 48 }} />}
      <h4 className="mb-0">{b.name}</h4>
    </div>
  )
}
'@

Save-File "web/src/features/settings/BrandingForm.jsx" @'
import { useState } from 'react'
import { api } from '../../shared/api/client'
import { branding, loadBranding } from '../../shared/theme/branding'

export default function BrandingForm() {
  const [form, setForm] = useState({ ...branding, logo: '' })
  const [message, setMessage] = useState('')
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }))

  function pickLogo(e) {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 1000000) return setMessage('Logo must be under 1 MB')
    const reader = new FileReader()
    reader.onload = () => set('logo', reader.result)
    reader.readAsDataURL(file)
  }

  async function submit(e) {
    e.preventDefault()
    try {
      await api('/branding', { method: 'POST', body: JSON.stringify({ ...form, gradient: form.gradient === '1' }) })
      await loadBranding()
      setMessage('Saved')
    } catch (err) {
      setMessage(err.message)
    }
  }

  const select = (key, label, options) => (
    <label className="d-block mb-2">{label}
      <select className="form-select" value={form[key]} onChange={e => set(key, e.target.value)}>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </label>
  )

  return (
    <form onSubmit={submit} className="mt-4" style={{ maxWidth: 420 }}>
      <h5>System appearance</h5>
      {message && <div className="alert alert-info">{message}</div>}
      <label className="d-block mb-2">System name
        <input className="form-control" required maxLength="60" value={form.name} onChange={e => set('name', e.target.value)} />
      </label>
      <label className="d-block mb-2">Logo (PNG or JPG)
        <input className="form-control" type="file" accept="image/png,image/jpeg" onChange={pickLogo} />
      </label>
      <label className="d-block mb-2">Theme color
        <input className="form-control form-control-color" type="color" value={form.color} onChange={e => set('color', e.target.value)} />
      </label>
      {select('khmer_font', 'Khmer font', ['Siemreap', 'Battambang', 'Kantumruy Pro', 'Noto Sans Khmer'])}
      {select('latin_font', 'Latin font', ['Segoe UI', 'Arial', 'Times New Roman'])}
      <label className="form-check mb-3">
        <input className="form-check-input" type="checkbox" checked={form.gradient === '1'} onChange={e => set('gradient', e.target.checked ? '1' : '0')} />
        <span className="form-check-label">Gradient background</span>
      </label>
      <button className="btn btn-primary">Save appearance</button>
    </form>
  )
}
'@

Save-File "web/src/features/backup/BackupPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function BackupPage() {
  const [rows, setRows] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState('')
  const [password, setPassword] = useState('')

  const load = () => api('/backups').then(setRows).catch(e => setMessage(e.message))
  useEffect(() => { load() }, [])

  async function act(work) {
    setBusy(true)
    setMessage('')
    try {
      await work()
      await load()
    } catch (e) {
      setMessage(e.message)
    } finally {
      setBusy(false)
    }
  }

  function restore(e) {
    e.preventDefault()
    act(async () => {
      const res = await api(`/backups/${target}/restore`, { method: 'POST', body: JSON.stringify({ password }) })
      window.alert(`Restored. Data before restore was saved as ${res.safety}`)
      window.location.reload()
    })
  }

  async function download(name) {
    const res = await fetch(`/api/v1/backups/${name}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` } })
    if (!res.ok) return setMessage('Download failed')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await res.blob())
    a.download = name
    a.click()
  }

  return (
    <div className="mt-4">
      {message && <div className="alert alert-danger">{message}</div>}
      <button className="btn btn-primary mb-3" disabled={busy} onClick={() => act(() => api('/backups', { method: 'POST' }))}>{busy ? 'Working...' : 'Backup now'}</button>
      {target && (
        <form onSubmit={restore} className="alert alert-warning">
          <p>Restore <strong>{target}</strong>? All current data will be replaced.</p>
          <input className="form-control mb-2" type="password" placeholder="Your password" required value={password} onChange={e => setPassword(e.target.value)} />
          <button className="btn btn-danger me-2" disabled={busy}>Restore now</button>
          <button type="button" className="btn btn-secondary" onClick={() => setTarget('')}>Cancel</button>
        </form>
      )}
      <table className="table table-sm align-middle">
        <thead><tr><th>File</th><th>Size (KB)</th><th></th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.name}>
              <td>{r.name}</td><td>{r.size_kb}</td>
              <td className="text-end">
                <button className="btn btn-sm btn-outline-primary me-1" onClick={() => download(r.name)}>Download</button>
                <button className="btn btn-sm btn-outline-warning me-1" disabled={busy} onClick={() => { setTarget(r.name); setPassword('') }}>Restore</button>
                <button className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => window.confirm(`Delete ${r.name}?`) && act(() => api(`/backups/${r.name}`, { method: 'DELETE' }))}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
'@

# Delete buttons: tables
$p = "web/src/shared/components/CrudPage.jsx"
$c = Read-File $p
if (-not $c.Contains("canDelete")) {
    $c = Swap $c 'fields, canEdit })' 'fields, canEdit, canDelete })'
    $fn = @'
async function remove(rowId) {
    if (!window.confirm('Delete this record? Its history is removed too.')) return
    try {
      await api(`/data/${resource}/${rowId}`, { method: 'DELETE' })
      reset()
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  function edit(row) {
'@
    $c = Swap $c 'function edit(row) {' $fn
    $btn = @'
{tr('Edit')}</button>}{canDelete && <button className="btn btn-sm btn-outline-danger ms-1" onClick={() => remove(r.id)}>{tr('Delete')}</button>}</td>
'@
    $c = Swap $c '{tr(''Edit'')}</button>}</td>' $btn.Trim()
    Save-File $p $c
}

# Delete button: repairs
$p = "web/src/features/repairs/RepairsPage.jsx"
$c = Read-File $p
if (-not $c.Contains("'DELETE'")) {
    $btn = @'
{tr('Edit')}</button>}
                  {user.roles?.some(r => r.name === 'admin') && <button className="btn btn-sm btn-outline-danger me-1" onClick={() => window.confirm('Delete this ticket?') && send(`/repairs/${t.id}`, 'DELETE')}>{tr('Delete')}</button>}
'@
    $c = Swap $c '{tr(''Edit'')}</button>}' $btn.Trim()
    Save-File $p $c
}

$p = "web/src/shared/i18n/index.js"
$c = Read-File $p
if (-not $c.Contains("'Delete'")) {
    $km = -join [char[]](0x179B, 0x17BB, 0x1794)
    Save-File $p (Swap $c "'Search':" "'Delete': '$km', 'Search':")
}

$p = "web/src/App.jsx"
$c = Read-File $p
if (-not $c.Contains("BrandingForm")) {
    $c = Swap $c 'canEdit={has(''admin'') || has(''technician'')}' 'canEdit={has(''admin'') || has(''technician'')} canDelete={has(''admin'')}'
    $c = Swap $c '<h4>{tr(''Welcome'')}, {user.name}</h4>' '<div><Brand /><div className="text-muted">{tr(''Welcome'')}, {user.name}</div></div>'
    $c = Swap $c '{tab === ''Users'' &&' "{tab === 'Settings' && has('admin') && <BrandingForm />}`r`n      {tab === 'Users' &&"
    Save-File $p "import BrandingForm from './features/settings/BrandingForm'`r`nimport { Brand } from './shared/theme/branding'`r`n$c"
}

$p = "web/src/features/auth/Login.jsx"
$c = Read-File $p
if (-not $c.Contains("Brand")) {
    $c = Swap $c '<h4 className="mb-3">Campus IT Login</h4>' '<div className="mb-3"><Brand /></div>'
    Save-File $p "import { Brand } from '../../shared/theme/branding'`r`n$c"
}

$p = "web/src/main.jsx"
$c = Read-File $p
if (-not $c.Contains("loadBranding")) {
    $c = Swap $c 'createRoot(' "loadBranding()`r`n`r`ncreateRoot("
    Save-File $p "import { loadBranding } from './shared/theme/branding'`r`n$c"
}

Push-Location backend
php artisan migrate
Pop-Location