if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

$routes = Get-Content "backend/routes/api.php" -Raw
if (-not $routes.Contains("v1/reports")) {
    $routes += @'

Route::get('v1/reports', function (\Illuminate\Http\Request $r) {
    foreach (['repairs', 'assets', 'labs', 'speed_logs'] as $m) {
        abort_unless($r->user()->hasPermission("$m.view"), 403);
    }
    $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date']);
    $db = fn ($table) => \Illuminate\Support\Facades\DB::table($table);
    $period = fn ($q, $column) => $q
        ->when($r->query('from'), fn ($q, $d) => $q->whereDate($column, '>=', $d))
        ->when($r->query('to'), fn ($q, $d) => $q->whereDate($column, '<=', $d));
    $sum = 'SUM(qty_total) total, SUM(qty_broken) broken, SUM(qty_total - qty_broken) working';

    return [
        'Equipment by floor' => $db('equipment')->selectRaw("floor, name, $sum")->groupBy('floor', 'name')->orderBy('floor')->get(),
        'Lab status' => $db('lab_items')->selectRaw("lab, item, $sum")->groupBy('lab', 'item')->orderBy('lab')->get(),
        'Repairs' => $period($db('repair_tickets'), 'received_at')->selectRaw('requester_type, status, COUNT(*) total')->groupBy('requester_type', 'status')->get(),
        'Internet speed (average)' => $period($db('speed_logs'), 'measured_at')->selectRaw('floor, COUNT(*) tests, ROUND(AVG(download_mbps), 2) download, ROUND(AVG(upload_mbps), 2) upload, ROUND(AVG(ping_ms)) ping')->groupBy('floor')->get(),
    ];
})->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class]);
'@
    Save-File "backend/routes/api.php" $routes
}

Save-File "web/src/features/reports/ReportsPage.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function ReportsPage() {
  const [range, setRange] = useState({ from: '', to: '' })
  const [data, setData] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    api('/reports?' + new URLSearchParams(range)).then(setData).catch(e => setError(e.message))
  }, [range])

  return (
    <div className="mt-4">
      {error && <div className="alert alert-danger">{error}</div>}
      <div className="d-flex gap-2 mb-3 d-print-none">
        {['from', 'to'].map(k => (
          <input key={k} type="date" className="form-control" aria-label={k} value={range[k]} onChange={e => setRange({ ...range, [k]: e.target.value })} />
        ))}
        <button className="btn btn-outline-secondary" onClick={() => window.print()}>Print</button>
      </div>
      <p className="small text-muted">Date filter applies to repairs and speed only.</p>
      {Object.entries(data).map(([title, rows]) => (
        <div key={title} className="mb-4">
          <h5>{title}</h5>
          {rows.length === 0 ? <p className="text-muted">No data</p> : (
            <table className="table table-sm table-bordered">
              <thead><tr>{Object.keys(rows[0]).map(k => <th key={k}>{k}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i}>{Object.values(r).map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  )
}
'@

$app = Get-Content "web/src/App.jsx" -Raw
if (-not $app.Contains("ReportsPage")) {
    $app = "import ReportsPage from './features/reports/ReportsPage'`r`n" + $app
    $app = $app.Replace("const tabs = ['Repairs', ", "const tabs = ['Repairs', 'Reports', ")
    $app = $app.Replace("{tab === 'Users' &&", "{tab === 'Reports' && <ReportsPage />}`r`n      {tab === 'Users' &&")
    Save-File "web/src/App.jsx" $app
}