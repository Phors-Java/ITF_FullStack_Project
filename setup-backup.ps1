if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "backend/app/Modules/Backup/Services/BackupService.php" @'
<?php

namespace App\Modules\Backup\Services;

use App\Models\AuditLog;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

class BackupService
{
    public static function run(?int $userId = null): string
    {
        $db = config('database.connections.mysql');
        $xampp = 'C:\xampp\mysql\bin\mysqldump.exe';
        File::ensureDirectoryExists(storage_path('app/backups'));
        $name = 'backup_' . now('Asia/Phnom_Penh')->format('Ymd_His') . '.sql';
        $path = storage_path("app/backups/$name");

        $result = Process::env([
            'MYSQL_PWD' => (string) $db['password'],
            'SystemRoot' => getenv('SystemRoot') ?: 'C:\Windows',
        ])->timeout(300)->run([
            file_exists($xampp) ? $xampp : 'mysqldump',
            '--host=' . $db['host'], '--port=' . $db['port'], '--user=' . $db['username'],
            '--single-transaction', '--result-file=' . $path, $db['database'],
        ]);

        if ($result->failed()) {
            File::delete($path);
            throw new \RuntimeException('Backup failed: ' . $result->errorOutput());
        }
        AuditLog::record('backup_created', $userId, null, null, ['file' => $name]);

        return $name;
    }
}
'@

$routes = Get-Content "backend/routes/api.php" -Raw
if (-not $routes.Contains("v1/backups")) {
    $routes += @'

Route::prefix('v1/backups')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::get('/', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        return collect(glob(storage_path('app/backups/*.sql')))->sortDesc()->values()
            ->map(fn ($f) => ['name' => basename($f), 'size_kb' => round(filesize($f) / 1024, 1)]);
    });
    Route::post('/', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        return ['name' => \App\Modules\Backup\Services\BackupService::run($r->user()->id)];
    });
    Route::get('{name}', function (\Illuminate\Http\Request $r, string $name) use ($admin) {
        $admin($r);
        $path = storage_path("app/backups/$name");
        abort_unless(is_file($path), 404);
        \App\Models\AuditLog::record('backup_downloaded', $r->user()->id, null, null, ['file' => $name]);
        return response()->download($path);
    })->where('name', 'backup_[0-9_]+\.sql');
});
'@
    Save-File "backend/routes/api.php" $routes
}

$console = Get-Content "backend/routes/console.php" -Raw
if (-not $console.Contains("backup:run")) {
    $console += @'

\Illuminate\Support\Facades\Artisan::command('backup:run', function () {
    $this->info(\App\Modules\Backup\Services\BackupService::run());
});
\Illuminate\Support\Facades\Schedule::command('backup:run')->dailyAt('12:00')->timezone('Asia/Phnom_Penh');
'@
    Save-File "backend/routes/console.php" $console
}

Save-File "web/src/features/backup/BackupPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function BackupPage() {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => api('/backups').then(setRows).catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  async function create() {
    setBusy(true)
    setError('')
    try {
      await api('/backups', { method: 'POST' })
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function download(name) {
    const res = await fetch(`/api/v1/backups/${name}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` } })
    if (!res.ok) return setError('Download failed')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await res.blob())
    a.download = name
    a.click()
  }

  return (
    <div className="mt-4">
      {error && <div className="alert alert-danger">{error}</div>}
      <button className="btn btn-primary mb-3" onClick={create} disabled={busy}>{busy ? 'Backing up...' : 'Backup now'}</button>
      <table className="table table-sm">
        <thead><tr><th>File</th><th>Size (KB)</th><th></th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.name}>
              <td>{r.name}</td><td>{r.size_kb}</td>
              <td><button className="btn btn-sm btn-outline-primary" onClick={() => download(r.name)}>Download</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
'@

$app = Get-Content "web/src/App.jsx" -Raw
if (-not $app.Contains("BackupPage")) {
    $app = "import BackupPage from './features/backup/BackupPage'`r`n" + $app
    $app = $app.Replace("['Users']", "['Users', 'Backups']")
    $app = $app.Replace("{tab === 'Users' &&", "{tab === 'Backups' && <BackupPage />}`r`n      {tab === 'Users' &&")
    Save-File "web/src/App.jsx" $app
}